'use strict';
// =====================================================================
//  The hub: title screen, player join, game carousel, per-game setup,
//  pause menu, results screen, settings, and the main loop.
//  Games register themselves with Hub.register({...}) (see README).
// =====================================================================
const GAMES = [];
const HUB_SONG = {
  bpm: 118,
  tracks: [
    { wave: 'square', vol: 0.07, notes: 'E5 - G5 - B5 - - . A5 - G5 - E5 - D5 - E5 - - - . . B4 - D5 - E5 - G5 - A5 - G5 - E5 - - - . . . . D5 - E5 - G5 - - . E5 - D5 - B4 - A4 - B4 - - - . . G4 - A4 - B4 - D5 - E5 - D5 - B4 - - - . . . .' },
    { wave: 'triangle', vol: 0.16, notes: 'E3 . E3 E4 . E3 E3 . C3 . C3 C4 . C3 C3 . G2 . G2 G3 . G2 G2 . D3 . D3 D4 . D3 B2 .' },
    { wave: 'drum', vol: 0.12, notes: 'k . h . s . h k k . h . s . h h' },
  ],
};

// What a game holds as a player's controller. It forwards to the real device,
// so the hub can hand a player to another controller mid-game (swap, reconnect)
// even though games keep a reference to it.
class SlotPad {
  constructor(dev) { this.dev = dev; }
  get ctl() { return this.dev.ctl; }
  get navEdge() { return this.dev.navEdge; }
  get name() { return this.dev.name; }
  get type() { return this.dev.type; }
  get index() { return this.dev.index; }
  get connected() { return this.dev.connected; }
  get anyPressed() { return this.dev.anyPressed; }
  get lastUsed() { return this.dev.lastUsed; }
  rumble(s, w, ms) { this.dev.rumble(s, w, ms); }
}
// A name that tells two identical controllers apart
function devLabel(d) { return d.type === 'gp' ? `${d.name} ${d.index + 1}` : d.name; }

const Hub = {
  screen: 'title', // title | carousel | setup | settings | game
  slots: [null, null], // joined players: { dev }
  sel: 0, setupSel: 0, settingsSel: 0, pauseSel: 0, resultSel: 0,
  game: null, current: null, env: null, paused: false, showHelp: false,
  result: null, t: 0, lastJoin: -1, opts: {}, toast: null, fade: 0,

  register(def) { GAMES.push(def); },

  // ---------- players ----------
  humans() { return this.slots.filter(Boolean); },
  slotOf(dev) { return this.slots.findIndex((s) => s && s.dev === dev); },
  join(dev) {
    if (this.slotOf(dev) >= 0) return false;
    const free = this.slots.findIndex((s) => !s);
    if (free < 0) return false;
    this.slots[free] = { dev };
    this.lastJoin = this.t;
    Sound.select();
    dev.rumble(0.4, 0.4, 120);
    this.say(`P${free + 1} joined (${devLabel(dev)})`);
    return true;
  },
  leave(i) {
    if (!this.slots[i]) return;
    this.slots[i] = null;
    Sound.back();
    this.say(`P${i + 1} left`);
  },
  say(msg) { this.toast = { msg, t: 2.2 }; },
  // Swap which controller drives P1 and P2 (also during a game)
  canSwap() { return !!(this.slots[0] && this.slots[1]); },
  swapControllers() {
    if (!this.canSwap()) return;
    const a = this.slots[0].dev;
    this.slots[0].dev = this.slots[1].dev; this.slots[1].dev = a;
    if (this.env) for (const p of this.env.players) if (p.pad) p.pad.dev = this.slots[p.index].dev;
    this.slots[0].dev.rumble(0.5, 0.5, 140);
    this.slots[1].dev.rumble(0.3, 0.3, 300);
    Sound.select();
    this.say(`P1: ${devLabel(this.slots[0].dev)}   ·   P2: ${devLabel(this.slots[1].dev)}`);
  },

  // Devices that may drive the menus: joined ones, or anything if nobody joined
  menuDevices() {
    const h = this.humans().map((s) => s.dev);
    return h.length ? h : Input.list().filter((d) => d.connected);
  },
  nav(k) { return this.menuDevices().some((d) => d.navEdge[k]); },
  pressed(b) { return this.menuDevices().some((d) => d.ctl.pressed[b]); },

  // ---------- options per game (remembered) ----------
  loadOpts(def) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('megagames.opts.' + def.id) || '{}'); } catch (e) { /* ignore */ }
    const o = {};
    for (const op of def.options || []) {
      const v = saved[op.key];
      o[op.key] = op.values.includes(v) ? v : op.values[op.def || 0];
    }
    return o;
  },
  saveOpts(def, o) { try { localStorage.setItem('megagames.opts.' + def.id, JSON.stringify(o)); } catch (e) { /* ignore */ } },
  visibleOptions(def) {
    const n = this.humans().length || 1;
    return (def.options || []).filter((op) => !op.when || op.when(n, this.opts));
  },

  // ---------- game lifecycle ----------
  startGame(def) {
    this.current = def;
    this.saveOpts(def, this.opts);
    const humans = this.humans();
    if (!humans.length) { // nobody joined: whoever is using the menus becomes P1
      const d = this.menuDevices().sort((a, b) => b.lastUsed - a.lastUsed)[0];
      if (d) this.slots[0] = { dev: d };
    }
    const players = this.humans().map((s) => {
      const i = this.slots.indexOf(s), pad = new SlotPad(s.dev);
      return { dev: pad, pad, index: i, color: P_COLORS[i], name: 'P' + (i + 1), human: true };
    });
    const env = {
      players, humans: players.length, opts: Object.assign({}, this.opts),
      rumble: (i, s, w, ms) => { const p = players[i]; if (p && p.dev) p.dev.rumble(s, w || s, ms || 150); },
      over: (res) => { this.result = Object.assign({ t: 0 }, res); this.resultSel = 0; },
      // A 3D game shows its WebGL canvas directly, under a transparent 2D
      // layer for its HUD and the hub's menus: no per-frame copy of the 3D
      // image into the 2D canvas (that copy can stall a TV's GPU).
      showLayer: (cv) => showLayer(cv),
      exit: () => this.quitGame(),
      restart: () => this.startGame(def),
    };
    this.endGame();
    this.env = env;
    this.result = null; this.paused = false; this.showHelp = false;
    if (!def.song) Music.stop();
    try {
      this.game = def.create(env);
    } catch (e) {
      console.error(e);
      this.game = null; this.say('Could not start: ' + e.message);
      this.screen = 'setup';
      return;
    }
    this.screen = 'game';
    this.fade = 1;
    if (def.song) Music.play(def.song);
  },
  endGame() {
    if (this.game && this.game.destroy) { try { this.game.destroy(); } catch (e) { console.error(e); } }
    this.game = null;
    showLayer(null);
  },
  quitGame() {
    this.endGame();
    this.screen = 'carousel';
    this.result = null; this.paused = false;
    Music.play(HUB_SONG);
  },
  setPaused(p) {
    if (this.result) return;
    this.paused = p; this.pauseSel = 0; this.showHelp = false;
    if (this.game && this.game.onPause) this.game.onPause(p);
    Sound.blip();
  },
  autoPause() { if (this.screen === 'game' && !this.paused && !this.result) this.setPaused(true); },

  // The TV remote's Back button
  back() {
    switch (this.screen) {
      case 'game':
        if (this.result) { this.quitGame(); return true; }
        if (this.showHelp) { this.showHelp = false; return true; }
        this.setPaused(!this.paused); return true;
      case 'setup': case 'settings': this.screen = 'carousel'; Sound.back(); return true;
      case 'carousel': this.screen = 'title'; Sound.back(); return true;
      default: return false;
    }
  },

  // ---------- update ----------
  update(dt) {
    this.t += dt;
    if (this.toast) { this.toast.t -= dt; if (this.toast.t <= 0) this.toast = null; }
    if (this.fade > 0) this.fade = Math.max(0, this.fade - dt * 2.5);
    // drop players whose controller went away (the game pauses)
    this.slots.forEach((s, i) => {
      if (s && s.dev.type === 'gp' && !s.dev.connected) {
        if (this.screen === 'game') { if (!this.paused && !this.result) { this.setPaused(true); this.say(`P${i + 1}'s controller disconnected`); } }
        else this.leave(i);
      }
    });
    // a controller that reconnects under a new number takes over the missing slot
    if (this.screen === 'game') {
      for (const d of Input.list()) {
        if (d.type !== 'gp' || !d.connected || !d.anyPressed || this.slotOf(d) >= 0) continue;
        const i = this.slots.findIndex((s) => s && s.dev.type === 'gp' && !s.dev.connected);
        if (i >= 0) {
          const old = this.slots[i].dev;
          this.slots[i].dev = d;
          if (this.env) for (const p of this.env.players) if (p.pad && p.pad.dev === old) p.pad.dev = d;
          this.say(`P${i + 1} reconnected`);
        }
      }
    }
    switch (this.screen) {
      case 'title': this.updTitle(); break;
      case 'carousel': this.updCarousel(); break;
      case 'setup': this.updSetup(); break;
      case 'settings': this.updSettings(); break;
      case 'game': this.updGame(dt); break;
    }
  },
  updTitle() {
    for (const d of Input.list()) {
      if (!d.connected) continue;
      if (d.ctl.pressed.A || d.ctl.pressed.START) {
        if (this.slotOf(d) < 0) this.join(d);
        else Sound.select();
        this.screen = 'carousel';
        return;
      }
    }
  },
  joinLeaveInput() {
    for (const d of Input.list()) {
      if (!d.connected || d.type === 'cpu') continue;
      const si = this.slotOf(d);
      if (si < 0 && (d.ctl.pressed.A || d.ctl.pressed.START) && this.t - this.lastJoin > 0.2) {
        if (this.join(d)) d.ctl.pressed = {};
      } else if (si >= 0 && d.ctl.pressed.SELECT) this.leave(si);
    }
  },
  updCarousel() {
    this.joinLeaveInput();
    const n = GAMES.length, cols = this.gridCols(), last = Math.floor((n - 1) / cols) * cols;
    if (this.nav('LEFT')) { this.sel = (this.sel + n - 1) % n; Sound.blip(); }
    if (this.nav('RIGHT')) { this.sel = (this.sel + 1) % n; Sound.blip(); }
    if (this.nav('UP')) {
      const c = this.sel % cols;
      if (this.sel >= cols) this.sel -= cols;
      else this.sel = last + c < n ? last + c : last - cols + c; // wrap to the bottom of this column
      Sound.blip();
    }
    if (this.nav('DOWN')) {
      const c = this.sel % cols;
      if (this.sel + cols < n) this.sel += cols;
      else if (this.sel < last) this.sel = n - 1; // the short last row
      else this.sel = c;
      Sound.blip();
    }
    if (this.pressed('A')) {
      const def = GAMES[this.sel];
      this.opts = this.loadOpts(def);
      this.setupSel = this.setupRows(def).play; // start on "Play"
      this.screen = 'setup';
      Sound.select();
    } else if (this.pressed('Y')) { this.screen = 'settings'; this.settingsSel = 0; Sound.select(); }
    else if (this.pressed('B')) { this.screen = 'title'; Sound.back(); }
  },
  // Largest font size (down to 12) at which a line fits in maxW; remembered per string
  fitSize(g, str, size, maxW) {
    const c = this._fit || (this._fit = new Map()), k = size + '|' + maxW + '|' + str;
    let v = c.get(k);
    if (v === undefined) {
      for (v = size; v > 12; v--) { g.font = `bold ${v}px ${BODY_FONT}`; if (g.measureText(str).width <= maxW) break; }
      c.set(k, v);
    }
    return v;
  },
  gridCols() { return GAMES.length > 9 ? 4 : 3; },
  // Setup rows: the options, then "Controllers" (with two players), then PLAY
  setupRows(def) { const ops = this.visibleOptions(def); return { ops, swap: this.canSwap() ? ops.length : -1, play: ops.length + (this.canSwap() ? 1 : 0) }; },
  updSetup() {
    this.joinLeaveInput();
    const def = GAMES[this.sel], R = this.setupRows(def), ops = R.ops;
    const rows = R.play + 1;
    this.setupSel = Math.min(this.setupSel, rows - 1);
    if (this.nav('UP')) { this.setupSel = (this.setupSel + rows - 1) % rows; Sound.blip(); }
    if (this.nav('DOWN')) { this.setupSel = (this.setupSel + 1) % rows; Sound.blip(); }
    const op = ops[this.setupSel];
    if (this.setupSel === R.swap) {
      if (this.nav('LEFT') || this.nav('RIGHT') || this.pressed('A')) this.swapControllers();
      else if (this.pressed('START')) { this.startGame(def); return; }
    } else if (op) {
      const i = op.values.indexOf(this.opts[op.key]);
      if (this.nav('LEFT')) { this.opts[op.key] = op.values[(i + op.values.length - 1) % op.values.length]; Sound.blip(true); }
      if (this.nav('RIGHT') || this.pressed('A')) { this.opts[op.key] = op.values[(i + 1) % op.values.length]; Sound.blip(true); }
    } else if (this.pressed('A') || this.pressed('START')) { this.startGame(def); return; }
    if (op && this.pressed('START')) { this.startGame(def); return; }
    if (this.pressed('B')) { this.screen = 'carousel'; Sound.back(); }
  },
  updSettings() {
    const rows = 4;
    if (this.nav('UP')) { this.settingsSel = (this.settingsSel + rows - 1) % rows; Sound.blip(); }
    if (this.nav('DOWN')) { this.settingsSel = (this.settingsSel + 1) % rows; Sound.blip(); }
    const l = this.nav('LEFT'), r = this.nav('RIGHT') || this.pressed('A');
    if (l || r) {
      const d = r ? 0.1 : -0.1;
      if (this.settingsSel === 0) Settings.music = Math.round(clamp(Settings.music + d, 0, 1) * 10) / 10;
      if (this.settingsSel === 1) Settings.sfx = Math.round(clamp(Settings.sfx + d, 0, 1) * 10) / 10;
      if (this.settingsSel === 2) Settings.rumble = !Settings.rumble;
      if (this.settingsSel === 3 && (this.pressed('A'))) { this.screen = 'carousel'; Sound.back(); }
      Settings.save(); Sound.applySettings(); Sound.blip(true);
      if (this.settingsSel === 2 && Settings.rumble) for (const s of this.humans()) s.dev.rumble(0.6, 0.6, 200);
    }
    if (this.pressed('B') || this.pressed('Y')) { this.screen = 'carousel'; Sound.back(); }
  },
  pauseItems() { return this.canSwap() ? ['Resume', 'Restart', 'Controls', 'Swap controllers', 'Quit to games'] : ['Resume', 'Restart', 'Controls', 'Quit to games']; },
  updGame(dt) {
    const devs = this.humans().map((s) => s.dev);
    const any = (b) => devs.some((d) => d.ctl.pressed[b]);
    if (this.result) {
      this.result.t += dt;
      if (this.game) this.game.update(dt);
      if (this.result.t < 0.8) return;
      const opts = ['Play again', 'Change settings', 'Back to games'];
      if (devs.some((d) => d.navEdge.UP)) { this.resultSel = (this.resultSel + 2) % 3; Sound.blip(); }
      if (devs.some((d) => d.navEdge.DOWN)) { this.resultSel = (this.resultSel + 1) % 3; Sound.blip(); }
      if (any('A') || any('START')) {
        Sound.select();
        if (this.resultSel === 0) this.startGame(this.current);
        else if (this.resultSel === 1) { this.endGame(); this.screen = 'setup'; this.result = null; Music.play(HUB_SONG); }
        else this.quitGame();
      }
      void opts;
      return;
    }
    if (this.paused) {
      if (this.showHelp) { if (any('A') || any('B') || any('START')) { this.showHelp = false; Sound.back(); } return; }
      const items = this.pauseItems(), rows = items.length;
      if (devs.some((d) => d.navEdge.UP)) { this.pauseSel = (this.pauseSel + rows - 1) % rows; Sound.blip(); }
      if (devs.some((d) => d.navEdge.DOWN)) { this.pauseSel = (this.pauseSel + 1) % rows; Sound.blip(); }
      if (any('START') || any('B')) { this.setPaused(false); return; }
      if (any('A')) {
        Sound.select();
        const it = items[this.pauseSel];
        if (it === 'Resume') this.setPaused(false);
        else if (it === 'Restart') this.startGame(this.current);
        else if (it === 'Controls') this.showHelp = true;
        else if (it === 'Swap controllers') this.swapControllers();
        else this.quitGame();
      }
      return;
    }
    if (any('START') && !(this.game && this.game.ownsStart && this.game.ownsStart())) { this.setPaused(true); return; }
    if (this.game) {
      try { this.game.update(dt); } catch (e) { console.error(e); this.say('Error: ' + e.message); this.quitGame(); }
    }
  },

  // ---------- drawing ----------
  draw(g) {
    if (this.screen === 'game') {
      if (this.game) {
        g.save();
        try { this.game.draw(g); } catch (e) { console.error(e); }
        g.restore();
      }
      if (this.paused) this.drawPause(g);
      if (this.result) this.drawResult(g);
    } else {
      this.drawBackdrop(g);
      if (this.screen === 'title') this.drawTitle(g);
      else if (this.screen === 'carousel') this.drawCarousel(g);
      else if (this.screen === 'setup') this.drawSetup(g);
      else if (this.screen === 'settings') this.drawSettings(g);
      if (this.screen !== 'title') this.drawSlots(g);
    }
    if (this.toast) {
      g.globalAlpha = Math.min(1, this.toast.t * 2);
      panel(g, W / 2 - 300, 18, 600, 50);
      text(g, this.toast.msg, W / 2, 43, 24, '#fff', 'center');
      g.globalAlpha = 1;
    }
    if (this.fade > 0) { g.fillStyle = `rgba(0,0,0,${this.fade})`; g.fillRect(0, 0, W, H); }
  },
  drawBackdrop(g) {
    const t = this.t, sy = 330;
    // the static parts are painted once
    if (!this.bg) {
      const c = this.bg = makeCanvas(W, H), b = c.getContext('2d');
      const grad = b.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#120428'); grad.addColorStop(0.55, '#3a0b4f'); grad.addColorStop(1, '#090214');
      b.fillStyle = grad; b.fillRect(0, 0, W, H);
      const sg = b.createLinearGradient(0, sy - 170, 0, sy + 60);
      sg.addColorStop(0, '#ffe25c'); sg.addColorStop(1, '#ff2d7a');
      b.beginPath(); b.arc(W / 2, sy, 170, Math.PI, 0); b.fillStyle = sg; b.globalAlpha = 0.85; b.fill();
      b.globalAlpha = 1;
      b.fillStyle = '#2a0840';
      for (let i = 0; i < 7; i++) { const y = sy - 70 + i * 13; b.fillRect(W / 2 - 180, y, 360, 2 + i * 0.9); }
      b.fillStyle = '#0d0220'; b.fillRect(0, sy, W, H - sy);
      b.strokeStyle = 'rgba(255,60,200,0.55)'; b.lineWidth = 2; b.beginPath();
      for (let i = -16; i <= 16; i++) { b.moveTo(W / 2 + i * 22, sy); b.lineTo(W / 2 + i * 160, H); }
      b.stroke();
    }
    g.drawImage(this.bg, 0, 0);
    // moving floor lines
    g.fillStyle = 'rgba(255,60,200,0.55)';
    const off = (t * 0.6) % 1;
    for (let i = 0; i < 14; i++) {
      const z = (i + 1 - off), y = sy + 380 / z;
      if (y > H) continue;
      g.globalAlpha = clamp(1.5 - z / 10, 0, 1);
      g.fillRect(0, y - 1, W, 2);
    }
    // stars
    g.fillStyle = '#fff';
    for (let i = 0; i < 70; i++) {
      const x = (i * 197.3) % W, y = (i * 83.7) % 300;
      g.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.3 + i));
      g.fillRect(x, y, 2, 2);
    }
    g.globalAlpha = 1;
  },
  drawTitle(g) {
    const t = this.t;
    g.save();
    g.translate(W / 2, 190);
    g.rotate(Math.sin(t * 1.2) * 0.02);
    const s = 1 + Math.sin(t * 2.4) * 0.02;
    g.scale(s, s);
    text(g, 'MEGA', 0, -50, 120, '#ffe25c', 'center', { head: true, lw: 14, stroke: '#3b0060' });
    text(g, 'GAMES', 0, 70, 120, '#ff3fa4', 'center', { head: true, lw: 14, stroke: '#3b0060' });
    g.restore();
    text(g, GAMES.length + ' ambitious couch games for two', W / 2, 330, 30, '#fff', 'center');
    const blink = Math.floor(t * 2) % 2 === 0;
    if (blink) {
      padGlyph(g, 'A', W / 2 - 190, 520, 22);
      text(g, 'Press  ✕  to join', W / 2 + 15, 520, 40, '#fff', 'center', { head: true });
    }
    text(g, 'Pair two PS4 controllers with the TV. Each player presses ✕ to join.', W / 2, 640, 22, '#cbb8ff', 'center');
    // floating icons of the games
    for (let i = 0; i < GAMES.length; i++) {
      const a = t * 0.25 + i / GAMES.length * TAU;
      const x = W / 2 + Math.cos(a) * 540, y = 400 + Math.sin(a) * 70;
      const sc = 0.5 + 0.25 * (Math.sin(a) + 1) / 2;
      g.save(); g.translate(x - 80 * sc, y - 50 * sc); g.scale(sc, sc);
      g.globalAlpha = 0.85;
      this.drawTile(g, GAMES[i], 160, 100, false);
      g.restore();
    }
  },
  drawTile(g, def, w, h, sel) {
    // The icon is drawn into its own small image, refreshed 20 times a second
    // (tiles take turns), and copied: cheaper than re-drawing nine animated
    // icons inside rounded clips every frame.
    const tc = def._tiles || (def._tiles = {}), key = w + 'x' + h;
    let e = tc[key];
    if (!e) e = tc[key] = { cv: makeCanvas(w, h), t: -1 };
    if (e.t < 0 || this.t - e.t > 0.05 || this.t < e.t) {
      const c = e.cv.getContext('2d');
      c.clearRect(0, 0, w, h);
      c.save();
      rrect(c, 0, 0, w, h, 14); c.clip();
      c.fillStyle = def.color || '#333'; c.fillRect(0, 0, w, h);
      try { def.icon && def.icon(c, w, h, this.t); } catch (err) { /* icon art is optional */ }
      c.restore();
      e.t = e.t < 0 ? this.t - Math.random() * 0.05 : this.t;
    }
    g.drawImage(e.cv, 0, 0);
    rrect(g, 0, 0, w, h, 14);
    g.lineWidth = sel ? 6 : 2;
    g.strokeStyle = sel ? '#fff' : 'rgba(255,255,255,0.35)';
    g.stroke();
  },
  drawCarousel(g) {
    text(g, 'CHOOSE A GAME', W / 2, 50, 44, '#ffe25c', 'center', { head: true, lw: 8, stroke: '#3b0060' });
    const cols = this.gridCols(), big = cols === 3;
    const tw = big ? 330 : 276, th = big ? 158 : 156, gx = big ? 30 : 22, gy = big ? 22 : 20;
    const x0 = (W - (cols * tw + (cols - 1) * gx)) / 2, y0 = big ? 96 : 100;
    GAMES.forEach((def, i) => {
      const cx = i % cols, cy = Math.floor(i / cols);
      const sel = i === this.sel;
      const x = x0 + cx * (tw + gx), y = y0 + cy * (th + gy);
      g.save();
      const s = sel ? 1.06 + Math.sin(this.t * 5) * 0.01 : 1;
      g.translate(x + tw / 2, y + th / 2); g.scale(s, s); g.translate(-tw / 2, -th / 2);
      if (sel) { // soft glow (a few wide strokes; a shadow blur is slow on TVs)
        g.strokeStyle = def.accent || '#fff';
        for (let k = 0; k < 3; k++) { g.globalAlpha = 0.12; g.lineWidth = 10 + k * 10; rrect(g, 0, 0, tw, th, 14); g.stroke(); }
        g.globalAlpha = 1;
      }
      this.drawTile(g, def, tw, th, sel);
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(3, th - 44, tw - 6, 41);
      // long titles get a smaller font so they never run into the player count
      const fsz = def._tfs || (def._tfs = {});
      const pl = def.players || '1-2P', pf = big ? 18 : 16;
      let tf = fsz[tw];
      if (!tf) {
        g.font = `bold ${pf}px ${BODY_FONT}`;
        const room = tw - 38 - g.measureText(pl).width;
        tf = 24;
        for (; tf > 13; tf--) { g.font = `bold ${tf}px ${HEAD_FONT}`; if (g.measureText(def.title).width <= room) break; }
        fsz[tw] = tf;
      }
      text(g, def.title, 14, th - 23, tf, '#fff', 'left', { head: true });
      text(g, pl, tw - 12, th - 23, pf, def.accent || '#ffe25c', 'right');
      g.restore();
    });
    const def = GAMES[this.sel];
    text(g, def.tagline || '', W / 2, 650, 24, '#fff', 'center');
    text(g, '✕ select    ○ back    △ settings    SHARE leave', W / 2, 690, 18, '#cbb8ff', 'center');
  },
  drawSetup(g) {
    const def = GAMES[this.sel];
    g.save(); g.translate(60, 70); this.drawTile(g, def, 420, 236, false); g.restore();
    text(g, def.title, 520, 100, 54, '#ffe25c', 'left', { head: true, lw: 8, stroke: '#3b0060' });
    // description, wrapped; the font shrinks until it fits above the options
    const words = (def.desc || '').split(' ');
    let fs = 22, lines;
    for (;;) {
      g.font = `bold ${fs}px ${BODY_FONT}`;
      lines = []; let line = '';
      for (const w of words) {
        const test = line ? line + ' ' + w : w;
        if (g.measureText(test).width > 700 && line) { lines.push(line); line = w; } else line = test;
      }
      if (line) lines.push(line);
      if (lines.length * fs * 1.36 <= 175 || fs <= 15) break;
      fs--;
    }
    lines.forEach((l, i) => text(g, l, 520, 150 + fs * 0.7 + i * fs * 1.36, fs, '#eee'));
    const R = this.setupRows(def), ops = R.ops;
    const x = 60, rw = 560, area = 660 - 340 - 62, nrows = Math.max(1, R.play);
    // rows stay readable on a TV: past ~6 rows the list scrolls instead of shrinking
    const step = Math.max(40, Math.min(48, Math.floor(area / nrows)));
    const vis = Math.min(nrows, Math.floor(area / step));
    const first = clamp(Math.min(this.setupSel, nrows - 1) - (vis >> 1), 0, nrows - vis);
    const rh = step - 6, fz = Math.min(22, rh * 0.62);
    let ry = 340;
    if (first > 0) text(g, '▲', x + rw / 2, 330, 14, '#ffe25c', 'center');
    if (first + vis < nrows) text(g, '▼', x + rw / 2, 340 + vis * step - 3, 14, '#ffe25c', 'center');
    ops.forEach((op, i) => {
      if (i < first || i >= first + vis) return;
      const sel = i === this.setupSel;
      panel(g, x, ry, rw, rh, sel ? 'rgba(255,63,164,0.45)' : 'rgba(8,10,24,0.7)', sel ? '#fff' : false);
      text(g, op.label, x + 18, ry + rh / 2, fz, '#fff');
      const v = this.opts[op.key];
      const lab = op.labels ? op.labels[op.values.indexOf(v)] : String(v);
      text(g, (sel ? '◀ ' : '') + lab + (sel ? ' ▶' : ''), x + rw - 18, ry + rh / 2, fz, sel ? '#ffe25c' : '#9ff', 'right');
      ry += step;
    });
    if (R.swap >= 0 && R.swap >= first && R.swap < first + vis) { // who holds which controller
      const sel = this.setupSel === R.swap;
      panel(g, x, ry, rw, rh, sel ? 'rgba(255,63,164,0.45)' : 'rgba(8,10,24,0.7)', sel ? '#fff' : false);
      text(g, 'Controllers', x + 18, ry + rh / 2, fz, '#fff');
      const lab = sel ? '✕ swap P1 ⇄ P2' : 'P1 ⇄ P2';
      text(g, lab, x + rw - 18, ry + rh / 2, fz, sel ? '#ffe25c' : '#9ff', 'right');
      ry += step;
    }
    const sel = this.setupSel === R.play;
    ry = 340 + vis * step + 6;
    panel(g, x, ry, rw, 56, sel ? '#ff3fa4' : 'rgba(8,10,24,0.7)', sel ? '#fff' : false);
    text(g, 'PLAY', x + rw / 2, ry + 28, 32, '#fff', 'center', { head: true });
    // controls
    panel(g, 660, 340, 560, 300);
    text(g, 'CONTROLS', 680, 365, 22, '#ffe25c', 'left', { head: true });
    let hy = 400;
    for (const [b, what] of def.help || []) {
      if (['A', 'B', 'X', 'Y'].includes(b)) padGlyph(g, b, 696, hy, 13);
      else text(g, BTN_LABEL[b] || b, 680, hy, 16, '#9ff');
      text(g, what, 800, hy, this.fitSize(g, what, 19, 405), '#fff');
      hy += 29;
      if (hy > 630) break;
    }
    const n = this.humans().length;
    text(g, n >= 2 ? '2 players' : n === 1 ? '1 player vs CPU   (P2: press ✕ to join)' : 'Press ✕ to join', W / 2, 690, 20, '#cbb8ff', 'center');
  },
  drawSettings(g) {
    text(g, 'SETTINGS', W / 2, 120, 54, '#ffe25c', 'center', { head: true, lw: 8, stroke: '#3b0060' });
    const rows = [
      ['Music volume', Math.round(Settings.music * 10) + ' / 10'],
      ['Effects volume', Math.round(Settings.sfx * 10) + ' / 10'],
      ['Controller rumble', Settings.rumble ? 'On' : 'Off'],
      ['Done', ''],
    ];
    rows.forEach(([a, b], i) => {
      const sel = i === this.settingsSel, y = 220 + i * 70;
      panel(g, 340, y, 600, 56, sel ? 'rgba(255,63,164,0.45)' : 'rgba(8,10,24,0.7)', sel ? '#fff' : false);
      text(g, a, 370, y + 28, 26, '#fff');
      text(g, b ? (sel ? '◀ ' + b + ' ▶' : b) : '', 910, y + 28, 26, '#ffe25c', 'right');
    });
  },
  drawSlots(g) {
    for (let i = 0; i < 2; i++) {
      const s = this.slots[i], x = i === 0 ? 20 : W - 220, y = 14;
      panel(g, x, y, 200, 40, s ? 'rgba(8,10,24,0.85)' : 'rgba(8,10,24,0.5)', s ? P_COLORS[i] : false);
      text(g, `P${i + 1}`, x + 14, y + 20, 22, P_COLORS[i], 'left', { head: true });
      text(g, s ? devLabel(s.dev) : 'press ✕', x + 56, y + 20, 16, s ? '#fff' : '#999');
    }
  },
  drawPause(g) {
    g.fillStyle = 'rgba(0,0,10,0.7)'; g.fillRect(0, 0, W, H);
    const def = this.current;
    if (this.showHelp) {
      panel(g, 290, 110, 700, 500);
      text(g, def.title + ' — controls', W / 2, 150, 30, '#ffe25c', 'center', { head: true });
      const hl = def.help || [], hs = Math.min(34, Math.floor(370 / Math.max(1, hl.length)));
      let y = 200;
      for (const [b, what] of hl) {
        if (['A', 'B', 'X', 'Y'].includes(b)) padGlyph(g, b, 350, y, 14);
        else text(g, BTN_LABEL[b] || b, 330, y, 18, '#9ff');
        text(g, what, 460, y, this.fitSize(g, what, Math.min(22, hs * 0.68), 510), '#fff');
        y += hs;
      }
      text(g, 'press ✕ to go back', W / 2, 585, 18, '#aaa', 'center');
      return;
    }
    const items = this.pauseItems(), y0 = items.length > 4 ? 250 : 290;
    text(g, 'PAUSED', W / 2, y0 - 90, 70, '#fff', 'center', { head: true, lw: 10 });
    items.forEach((s, i) => {
      const sel = i === this.pauseSel, y = y0 + i * 70;
      panel(g, W / 2 - 200, y, 400, 56, sel ? '#ff3fa4' : 'rgba(8,10,24,0.85)', sel ? '#fff' : false);
      text(g, s, W / 2, y + 28, 28, '#fff', 'center', { head: true });
    });
    if (this.canSwap()) text(g, `P1: ${devLabel(this.slots[0].dev)}     P2: ${devLabel(this.slots[1].dev)}`, W / 2, 660, 20, '#cbb8ff', 'center');
  },
  drawResult(g) {
    const r = this.result, a = clamp(r.t * 2, 0, 1);
    g.fillStyle = `rgba(0,0,10,${0.6 * a})`; g.fillRect(0, 0, W, H);
    g.globalAlpha = a;
    const col = r.color || '#ffe25c';
    const s = 1 + Math.max(0, 0.4 - r.t) * 2;
    const lines = r.lines || [], many = lines.length > 4;
    const ts = Math.min(80, 1150 / Math.max(1, (r.title || 'GAME OVER').length * 0.62));
    g.save(); g.translate(W / 2, many ? 110 : 170); g.scale(s, s);
    text(g, r.title || 'GAME OVER', 0, 0, ts, col, 'center', { head: true, lw: 12 });
    g.restore();
    const step = many ? Math.min(40, 250 / lines.length) : 40;
    let y = many ? 190 : 260;
    for (const l of lines) { text(g, l, W / 2, y, Math.min(28, step * 0.72), '#fff', 'center'); y += step; }
    if (r.t > 0.8) {
      ['Play again', 'Change settings', 'Back to games'].forEach((s2, i) => {
        const sel = i === this.resultSel, yy = 450 + i * 66;
        panel(g, W / 2 - 200, yy, 400, 54, sel ? '#ff3fa4' : 'rgba(8,10,24,0.85)', sel ? '#fff' : false);
        text(g, s2, W / 2, yy + 27, 26, '#fff', 'center', { head: true });
      });
    }
    g.globalAlpha = 1;
  },
};

// ---------- main loop ----------
let canvas, ctx2d, hudCanvas = null, hudCtx = null, layerCv = null;
function showLayer(cv) {
  if (cv === layerCv) return;
  if (layerCv && layerCv.parentNode) layerCv.parentNode.removeChild(layerCv);
  layerCv = cv || null;
  if (layerCv) {
    if (!hudCanvas) {
      hudCanvas = document.createElement('canvas');
      hudCanvas.width = W; hudCanvas.height = H;
      hudCtx = hudCanvas.getContext('2d');
      document.body.appendChild(hudCanvas);
    }
    document.body.insertBefore(layerCv, hudCanvas);
    hudCanvas.style.display = 'block';
    canvas.style.display = 'none';
  } else if (hudCanvas) {
    hudCanvas.style.display = 'none';
    canvas.style.display = 'block';
  }
}
const STEP = 1 / 60;
let lastT = 0, acc = 0;
function frame(now) {
  let dt = (now - lastT) / 1000;
  lastT = now;
  if (dt > 0.25) dt = 0.25;
  acc += dt;
  let n = 0;
  // Catch up in fixed steps, so the games keep real time even if the screen
  // draws slower than 60 fps (down to 7.5 fps).
  while (acc >= STEP && n < 8) {
    Input.poll(STEP);
    Hub.update(STEP);
    acc -= STEP; n++;
  }
  if (n === 8) acc = 0;
  const g = layerCv ? hudCtx : ctx2d;
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (layerCv) g.clearRect(0, 0, W, H);
  g.imageSmoothingEnabled = true;
  Hub.draw(g);
  requestAnimationFrame(frame);
}
function boot() {
  canvas = document.getElementById('screen');
  canvas.width = W; canvas.height = H;
  ctx2d = canvas.getContext('2d', { alpha: false });
  Input.init();
  Music.play(HUB_SONG);
  // Debug/test hook: ?play=<id> starts a game straight away
  const q = new URLSearchParams(location.search);
  if (q.get('play')) {
    const i = GAMES.findIndex((d) => d.id === q.get('play'));
    if (i >= 0) {
      Hub.sel = i;
      Hub.slots[0] = { dev: Input.devices.get('kb1') };
      if (q.get('p2')) Hub.slots[1] = { dev: Input.devices.get('kb2') };
      Hub.opts = Hub.loadOpts(GAMES[i]);
      for (const [k, v] of q.entries()) if (k in Hub.opts) { const op = GAMES[i].options.find((o) => o.key === k); Hub.opts[k] = op.values.find((x) => String(x) === v) ?? Hub.opts[k]; }
      Hub.startGame(GAMES[i]);
    }
  }
  lastT = performance.now();
  requestAnimationFrame(frame);
}
addEventListener('load', boot);
