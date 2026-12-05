'use strict';
// =====================================================================
//  STACK SIEGE: a falling-block battle for up to 4 boards (2 humans + CPUs).
//  Line clears send garbage; cleared lines also seed special blocks that you
//  collect and fire at opponents (add line, nuke, switch, quake, darkness...).
// =====================================================================
(function () {
  const COLS = 10, ROWS = 22, HIDDEN = 2;
  const COLORS = [null, '#29e3ff', '#ffd52a', '#c454ff', '#4cff6a', '#ff4a5a', '#3a6dff', '#ff9b2a', '#8a8f9e'];
  // pieces: I O T S Z J L, state-0 cells in their SRS box
  const PIECES = {
    I: { c: 1, n: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
    O: { c: 2, n: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    T: { c: 3, n: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
    S: { c: 4, n: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    Z: { c: 5, n: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
    J: { c: 6, n: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
    L: { c: 7, n: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
  };
  const KINDS = 'IOTSZJL';
  function rotCells(p, r) {
    let cells = p.cells.map((c) => c.slice());
    if (p.n === 2) return cells;
    for (let i = 0; i < r; i++) cells = cells.map(([x, y]) => [p.n - 1 - y, x]);
    return cells;
  }
  const SHAPES = {};
  for (const k of KINDS) SHAPES[k] = [0, 1, 2, 3].map((r) => rotCells(PIECES[k], r));
  // SRS kicks (y down). key "from>to"
  const KICK_JLSTZ = {
    '0>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]], '1>0': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '1>2': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]], '2>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '2>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]], '3>2': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '3>0': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]], '0>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  };
  const KICK_I = {
    '0>1': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]], '1>0': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    '1>2': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]], '2>1': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    '2>3': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]], '3>2': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    '3>0': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]], '0>3': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  };
  // Specials (TetriNET style plus a few new ones)
  const SPECIALS = [
    { k: 'A', name: 'ADD LINE', col: '#ff5a5a', bad: true },
    { k: 'C', name: 'CLEAR LINE', col: '#5aff8a', bad: false },
    { k: 'N', name: 'NUKE', col: '#ffe25c', bad: false },
    { k: 'R', name: 'RANDOM CLEAR', col: '#ff9b2a', bad: true },
    { k: 'S', name: 'SWITCH', col: '#c454ff', bad: true },
    { k: 'B', name: 'CLEAR SPECIALS', col: '#8a8f9e', bad: true },
    { k: 'G', name: 'GRAVITY', col: '#3a9dff', bad: false },
    { k: 'Q', name: 'QUAKE', col: '#ff4ab0', bad: true },
    { k: 'O', name: 'BLOCK BOMB', col: '#ff6a00', bad: true },
    { k: 'D', name: 'DARKNESS', col: '#444', bad: true },
    { k: 'M', name: 'MIRROR', col: '#29e3ff', bad: true },
    { k: 'H', name: 'HASTE', col: '#ff2a2a', bad: true },
  ];
  const SPW = [10, 7, 2, 7, 3, 4, 6, 6, 4, 5, 5, 5]; // spawn weights
  const SP_BASE = 20; // cell value of first special

  const SONG = {
    bpm: 140,
    tracks: [
      { wave: 'square', vol: 0.06, notes: 'E5 - B4 C5 D5 - C5 B4 A4 - A4 C5 E5 - D5 C5 B4 - - C5 D5 - E5 - C5 - A4 - A4 - . . . D5 - - F5 A5 - G5 F5 E5 - - C5 E5 - D5 C5 B4 - B4 C5 D5 - E5 - C5 - A4 - A4 - . .' },
      { wave: 'triangle', vol: 0.15, notes: 'E2 E3 E2 E3 E2 E3 E2 E3 A2 A3 A2 A3 A2 A3 A2 A3 G#2 G#3 G#2 G#3 E2 E3 E2 E3 A2 A3 A2 A3 A2 A3 B2 C3 D3 D2 D3 D2 D3 D2 D3 D2 C3 C2 C3 C2 C3 C2 C3 C2 B2 B1 B2 B1 E2 E3 E2 E3 A2 A3 A2 A3 A2 A2 A2 A2' },
      { wave: 'drum', vol: 0.1, notes: 'k . h . s . h . k k h . s . h h' },
    ],
  };

  function emptyField() { return Array.from({ length: ROWS }, () => new Array(COLS).fill(0)); }

  class Board {
    constructor(game, idx, ctrl, opts) {
      this.game = game; this.idx = idx; this.ctrl = ctrl; // ctrl: {dev, human, name, color, team}
      this.field = emptyField();
      this.bag = []; this.queue = [];
      this.hold = null; this.holdUsed = false;
      this.alive = true; this.place = 0;
      this.inv = []; this.target = -1;
      this.garbage = []; // {n, hole, t}
      this.lines = 0; this.sent = 0; this.combo = -1; this.b2b = false;
      this.fallT = 0; this.lockT = 0; this.lockMoves = 0;
      this.das = 0; this.dasDir = 0; this.arr = 0;
      this.dark = 0; this.haste = 0; this.shakeT = 0; this.flash = [];
      this.clearAnim = 0; this.msg = null; this.msgT = 0;
      this.ai = ctrl.human ? null : { plan: null, t: 0, level: opts.cpu, spT: rand(2, 5) };
      for (let i = 0; i < 6; i++) this.queue.push(this.nextKind());
      this.spawn();
    }
    nextKind() {
      if (!this.bag.length) this.bag = shuffle(KINDS.split(''));
      return this.bag.pop();
    }
    spawn(kind) {
      const k = kind || this.queue.shift();
      if (!kind) this.queue.push(this.nextKind());
      this.p = { k, r: 0, x: k === 'O' ? 4 : 3, y: 1 };
      this.lockT = 0; this.lockMoves = 0; this.fallT = 0; this.lastRot = false;
      if (this.collide(this.p.x, this.p.y, this.p.r)) { this.p.y -= 1; if (this.collide(this.p.x, this.p.y, this.p.r)) this.die(); }
      if (this.ai) this.ai.plan = null;
    }
    cells(x, y, r, k) { return SHAPES[k || this.p.k][r].map(([cx, cy]) => [x + cx, y + cy]); }
    collide(x, y, r, k) {
      for (const [cx, cy] of this.cells(x, y, r, k)) {
        if (cx < 0 || cx >= COLS || cy >= ROWS) return true;
        if (cy >= 0 && this.field[cy][cx]) return true;
      }
      return false;
    }
    move(dx) {
      if (!this.collide(this.p.x + dx, this.p.y, this.p.r)) {
        this.p.x += dx; this.touchLock(); this.lastRot = false;
        Sound.tone(220, 'square', 0.025, 0.03);
        return true;
      }
      return false;
    }
    rotate(dir) {
      const p = this.p;
      if (p.k === 'O') return;
      const to = (p.r + dir + 4) % 4;
      const kicks = (p.k === 'I' ? KICK_I : KICK_JLSTZ)[p.r + '>' + to];
      for (const [kx, ky] of kicks) {
        // tables are y-up; flip
        if (!this.collide(p.x + kx, p.y - ky, to)) {
          p.x += kx; p.y -= ky; p.r = to; this.touchLock(); this.lastRot = true;
          Sound.tone(440, 'square', 0.04, 0.04);
          return true;
        }
      }
      return false;
    }
    rotate180() { if (!this.rotate(1)) return; if (!this.rotate(1)) this.rotate(-1); }
    touchLock() { if (this.onGround() && this.lockMoves < 15) { this.lockT = 0; this.lockMoves++; } }
    onGround() { return this.collide(this.p.x, this.p.y + 1, this.p.r); }
    ghostY() { let y = this.p.y; while (!this.collide(this.p.x, y + 1, this.p.r)) y++; return y; }
    hardDrop() {
      const gy = this.ghostY();
      const d = gy - this.p.y;
      this.p.y = gy;
      if (d > 0) this.lastRot = false;
      for (const [cx, cy] of this.cells(this.p.x, gy, this.p.r)) this.flash.push({ x: cx, y: cy, t: 0.2 });
      this.lock(true);
    }
    doHold() {
      if (this.holdUsed) return;
      const k = this.p.k;
      if (this.hold) { const h = this.hold; this.hold = k; this.spawn(h); }
      else { this.hold = k; this.spawn(); }
      this.holdUsed = true;
      Sound.blip();
    }
    isTSpin() {
      if (this.p.k !== 'T' || !this.lastRot) return false;
      const { x, y } = this.p;
      let n = 0;
      for (const [cx, cy] of [[0, 0], [2, 0], [0, 2], [2, 2]]) {
        const fx = x + cx, fy = y + cy;
        if (fx < 0 || fx >= COLS || fy >= ROWS || (fy >= 0 && this.field[fy][fx])) n++;
      }
      return n >= 3;
    }
    lock(hard) {
      const tspin = this.isTSpin();
      let above = true;
      for (const [cx, cy] of this.cells(this.p.x, this.p.y, this.p.r)) {
        if (cy >= 0) { this.field[cy][cx] = PIECES[this.p.k].c; if (cy >= HIDDEN) above = false; }
      }
      Sound.tone(hard ? 140 : 180, 'sine', 0.18, 0.08, 60);
      if (hard) this.shakeT = 0.12;
      const full = [];
      for (let y = 0; y < ROWS; y++) if (this.field[y].every((c) => c)) full.push(y);
      const n = full.length;
      if (n) {
        // collect specials from the cleared rows
        for (const y of full) for (const c of this.field[y]) if (c >= SP_BASE && this.inv.length < 18) this.inv.push(c - SP_BASE);
        for (const y of full) {
          this.game.lineBurst(this, y);
          this.field.splice(y, 1); this.field.unshift(new Array(COLS).fill(0));
        }
        this.lines += n;
        this.combo++;
        // attack
        let atk = tspin ? [0, 2, 4, 6][n] : [0, 0, 1, 2, 4][n];
        const hardClear = n === 4 || tspin;
        if (hardClear && this.b2b) atk += 1;
        this.b2b = hardClear;
        atk += [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5][Math.min(11, this.combo)] || 0;
        if (this.field.every((r) => r.every((c) => !c))) atk += 6; // perfect clear
        const label = tspin ? `T-SPIN ${['', 'SINGLE', 'DOUBLE', 'TRIPLE'][n]}` : n === 4 ? 'QUAD!' : n === 3 ? 'TRIPLE' : n === 2 ? 'DOUBLE' : '';
        if (label) this.say(label + (this.combo > 1 ? `  x${this.combo}` : ''), n === 4 || tspin ? '#ffe25c' : '#fff');
        else if (this.combo > 1) this.say(`COMBO x${this.combo}`, '#9ff');
        // cancel incoming first
        while (atk > 0 && this.garbage.length) {
          const g = this.garbage[0], c = Math.min(g.n, atk);
          g.n -= c; atk -= c;
          if (g.n <= 0) this.garbage.shift();
        }
        if (atk > 0) this.game.attack(this, atk);
        Sound.tone(523 + n * 120, 'square', 0.1, 0.12); Sound.tone(784 + n * 120, 'square', 0.08, 0.2, null, 0.08);
        if (n === 4 || tspin) Sound.noiseHit(0.3, 900, 0.3, 'bandpass', 0, 4000);
        if (this.game.opts.specials === 'On') this.seedSpecials(n);
      } else {
        this.combo = -1;
        this.takeGarbage();
      }
      this.holdUsed = false;
      if (above) { this.die(); return; }
      this.spawn();
    }
    seedSpecials(n) {
      const filled = [];
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (this.field[y][x] && this.field[y][x] < SP_BASE) filled.push([x, y]);
      for (let i = 0; i < n && filled.length; i++) {
        const j = randi(0, filled.length - 1), [x, y] = filled.splice(j, 1)[0];
        let r = Math.random() * SPW.reduce((a, b) => a + b, 0), s = 0;
        while (r > SPW[s]) { r -= SPW[s]; s++; }
        this.field[y][x] = SP_BASE + s;
      }
    }
    takeGarbage() {
      let total = 0;
      while (this.garbage.length && this.garbage[0].t <= 0 && total < 8) {
        const g = this.garbage[0];
        const take = Math.min(g.n, 8 - total);
        for (let i = 0; i < take; i++) this.addLine(g.hole);
        total += take; g.n -= take;
        if (g.n <= 0) this.garbage.shift();
      }
      if (total) { this.shakeT = 0.3; Sound.thud(); this.game.env.rumble(this.ctrl.pidx, 0.5, 0.5, 120); }
    }
    addLine(hole) {
      const top = this.field.shift();
      if (top.some((c) => c)) this.topOut = true;
      const row = new Array(COLS).fill(8);
      row[hole === undefined ? randi(0, COLS - 1) : hole] = 0;
      this.field.push(row);
      if (this.p && this.collide(this.p.x, this.p.y, this.p.r)) this.p.y--;
    }
    stackHeight() {
      for (let y = 0; y < ROWS; y++) if (this.field[y].some((c) => c)) return ROWS - y;
      return 0;
    }
    die() {
      if (!this.alive) return;
      this.alive = false;
      this.game.onDeath(this);
    }
    say(str, col) { this.msg = { str, col }; this.msgT = 1.4; }

    // ---- per-tick ----
    update(dt) {
      if (!this.alive) return;
      this.msgT = Math.max(0, this.msgT - dt);
      this.dark = Math.max(0, this.dark - dt);
      this.haste = Math.max(0, this.haste - dt);
      this.shakeT = Math.max(0, this.shakeT - dt);
      for (const f of this.flash) f.t -= dt;
      this.flash = this.flash.filter((f) => f.t > 0);
      for (const g of this.garbage) g.t -= dt;
      if (this.topOut) { this.topOut = false; this.die(); return; }
      const c = this.ctrl.human ? this.ctrl.dev.ctl : this.aiControl(dt);
      if (!c) return;
      // movement with DAS / ARR
      const dir = c.mx < -0.5 ? -1 : c.mx > 0.5 ? 1 : 0;
      if (dir !== this.dasDir) { this.dasDir = dir; this.das = 0; this.arr = 0; if (dir) this.move(dir); }
      else if (dir) {
        this.das += dt;
        if (this.das > 0.15) { this.arr += dt; while (this.arr > 0.033) { this.arr -= 0.033; if (!this.move(dir)) break; } }
      }
      if (c.pressed.A) this.rotate(1);
      if (c.pressed.B) this.rotate(-1);
      if (c.pressed.R1 || c.pressed.L2) this.doHold();
      if (c.pressed.L1) this.game.cycleTarget(this);
      if (c.pressed.X) this.game.useSpecial(this, false);
      if (c.pressed.Y) this.game.useSpecial(this, true);
      if (!this.p) return;
      const hardDrop = c.pressed.UP || (c.pressed.R2 && this.ctrl.human);
      if (hardDrop) { this.hardDrop(); return; }
      // gravity
      const soft = c.my > 0.5;
      let interval = this.game.gravity;
      if (this.haste > 0) interval /= 4;
      if (soft) interval = Math.min(interval, 0.03);
      this.fallT += dt;
      while (this.fallT >= interval) {
        this.fallT -= interval;
        if (!this.collide(this.p.x, this.p.y + 1, this.p.r)) { this.p.y++; this.lastRot = false; }
        else break;
      }
      if (this.onGround()) {
        this.lockT += dt;
        if (this.lockT > 0.5 || this.lockMoves >= 15) this.lock(false);
      } else this.lockT = 0;
    }

    // ---- CPU ----
    evalField(f) {
      let agg = 0, holes = 0, bump = 0, prevH = -1, maxH = 0, wells = 0;
      const hs = [];
      for (let x = 0; x < COLS; x++) {
        let h = 0, seen = false;
        for (let y = 0; y < ROWS; y++) {
          if (f[y][x]) { if (!seen) { h = ROWS - y; seen = true; } }
          else if (seen) holes++;
        }
        hs.push(h); agg += h; maxH = Math.max(maxH, h);
        if (prevH >= 0) bump += Math.abs(h - prevH);
        prevH = h;
      }
      for (let x = 0; x < COLS; x++) {
        const l = x > 0 ? hs[x - 1] : 99, r = x < COLS - 1 ? hs[x + 1] : 99;
        const d = Math.min(l, r) - hs[x];
        if (d > 2) wells += d - 2;
      }
      return { agg, holes, bump, maxH, wells };
    }
    bestPlacement(k) {
      let best = null;
      const rots = k === 'O' ? 1 : (k === 'I' || k === 'S' || k === 'Z') ? 2 : 4;
      for (let r = 0; r < rots; r++) {
        for (let x = -2; x < COLS; x++) {
          if (this.collide(x, 0, r, k) && this.collide(x, 1, r, k)) continue;
          let y = 0; if (this.collide(x, y, r, k)) y = 1;
          while (!this.collide(x, y + 1, r, k)) y++;
          const f = this.field.map((row) => row.slice());
          let bad = false;
          for (const [cx, cy] of SHAPES[k][r]) { const yy = y + cy; if (yy < 0) { bad = true; break; } f[yy][x + cx] = 1; }
          if (bad) continue;
          let lines = 0;
          for (let yy = ROWS - 1; yy >= 0; yy--) if (f[yy].every((c) => c)) { f.splice(yy, 1); lines++; }
          while (f.length < ROWS) f.unshift(new Array(COLS).fill(0));
          const e = this.evalField(f);
          const danger = e.maxH > 14 ? 1 : 0;
          let s = -0.51 * e.agg - 0.36 * e.holes * 2 - 0.18 * e.bump - 0.3 * e.wells;
          s += lines * (lines === 4 ? 2.5 : danger ? 1.2 : lines >= 2 ? 0.9 : 0.5);
          s -= danger * e.maxH * 0.6;
          if (!best || s > best.s) best = { s, x, r, k };
        }
      }
      return best;
    }
    aiControl(dt) {
      const ai = this.ai, lv = ai.level;
      const speed = lv === 'Easy' ? 0.22 : lv === 'Normal' ? 0.11 : lv === 'Hard' ? 0.055 : 0.03;
      if (!ai.plan) {
        let pl = this.bestPlacement(this.p.k);
        if (!this.holdUsed && lv !== 'Easy') {
          const hk = this.hold || this.queue[0];
          const alt = this.bestPlacement(hk);
          if (alt && pl && alt.s > pl.s + 0.5) pl = Object.assign(alt, { hold: true });
        }
        if (lv === 'Easy' && pl && Math.random() < 0.25) pl.x += randi(-1, 1);
        ai.plan = pl || { x: this.p.x, r: 0 };
        ai.t = speed * 2;
      }
      const v = this.game.cpuPads[this.idx];
      ai.t -= dt;
      const btn = {};
      if (ai.t <= 0) {
        ai.t = speed;
        const pl = ai.plan;
        if (pl.hold && !this.holdUsed) { btn.R1 = true; pl.hold = false; }
        else if (this.p.r !== pl.r) btn.A = true;
        else if (this.p.x !== pl.x) { if (!this.move(this.p.x < pl.x ? 1 : -1)) btn.UP = true; }
        else btn.UP = true;
      }
      // specials
      ai.spT -= dt;
      if (ai.spT <= 0 && this.inv.length) {
        ai.spT = rand(1.5, 4);
        const s = SPECIALS[this.inv[0]];
        const h = this.stackHeight();
        if (s.bad) btn.X = true;
        else if (s.k === 'N' && h < 12) this.inv.push(this.inv.shift());
        else if (s.k === 'G' || s.k === 'C' || s.k === 'N') btn.Y = true;
        else btn.X = true;
      }
      v.set(0, 0, btn);
      return v.ctl;
    }
  }

  class Game {
    constructor(env) {
      this.env = env; this.opts = env.opts;
      this.parts = new Particles(); this.shots = []; this.feed = [];
      this.cpuPads = [];
      this.wins = [0, 0, 0, 0];
      this.round = 0;
      this.banner = new Banner();
      this.newRound();
    }
    newRound() {
      const o = this.opts, env = this.env;
      const ctrls = env.players.map((p, i) => ({ dev: p.dev, human: true, name: p.name, color: p.color, pidx: i, team: i }));
      let cpus = o.cpus;
      if (ctrls.length === 1 && cpus === 0) cpus = 1;
      for (let i = 0; i < cpus; i++) ctrls.push({ human: false, name: 'CPU' + (i + 1), color: ['#ff4f7b', '#7dff5a', '#c454ff'][i], team: 0 });
      if (o.teams === 'Humans vs CPUs' && ctrls.some((c) => !c.human)) ctrls.forEach((c) => { c.team = c.human ? 0 : 1; });
      else ctrls.forEach((c, i) => { c.team = i; });
      this.boards = ctrls.map((c, i) => new Board(this, i, c, o));
      this.cpuPads = this.boards.map(() => new VirtualPad());
      this.boards.forEach((b) => this.cycleTarget(b, true));
      this.time = 0; this.gravity = 0.8; this.over = false; this.overT = 0;
      this.countdown = 3; this.banner.show('3', '#fff', 1);
      this.layout();
      this.shots = [];
    }
    layout() {
      const n = this.boards.length;
      const humans = this.boards.filter((b) => b.ctrl.human), cpus = this.boards.filter((b) => !b.ctrl.human);
      const VIS = ROWS - HIDDEN;
      // small boards centred in [L, R] around height cy, shrunk to fit
      const row = (list, L, R, maxCs, cy) => {
        const k = list.length; if (!k) return;
        const extra = (cs) => 52 + cs * 1.3, gap = 18; // garbage meter, next piece, spacing
        let cs = maxCs;
        while (cs > 8 && k * (cs * COLS + extra(cs)) + (k - 1) * gap > R - L) cs--;
        const gw = cs * COLS + extra(cs), tot = k * gw + (k - 1) * gap;
        list.forEach((b, i) => { b.cs = cs; b.ox = Math.round((L + R - tot) / 2 + 14 + i * (gw + gap)); b.oy = Math.round(cy - cs * VIS / 2 + 10); b.big = false; });
      };
      if (n <= 2) {
        this.boards.forEach((b, i) => { b.cs = 29; b.ox = i === 0 ? 210 : 770; b.oy = 60; b.big = true; });
      } else if (humans.length === 2) {
        // players at the sides (hold on the left, next on the right), CPUs in the middle
        const cs = cpus.length > 1 ? 24 : 26;
        humans[0].cs = cs; humans[0].ox = 100; humans[0].oy = 90; humans[0].big = true;
        humans[1].cs = cs; humans[1].ox = W - 100 - cs * COLS - 40; humans[1].oy = 90; humans[1].big = true;
        row(cpus, 100 + cs * COLS + 14 + 40 + cs * 1.8 + 10, humans[1].ox - 96, 17, 90 + cs * VIS / 2);
      } else {
        // one human, 2-3 CPUs
        humans[0].cs = 28; humans[0].ox = 120; humans[0].oy = 70; humans[0].big = true;
        row(cpus, 120 + 28 * COLS + 14 + 40 + 28 * 1.8 + 10, W - 10, 19, 70 + 28 * VIS / 2);
      }
    }
    cycleTarget(b, init) {
      const alive = this.boards.filter((o) => o !== b && o.alive && (o.ctrl.team !== b.ctrl.team));
      if (!alive.length) { b.target = -1; return; }
      const i = alive.findIndex((o) => o.idx === b.target);
      b.target = alive[(i + 1) % alive.length].idx;
      if (!init) Sound.blip();
    }
    targetOf(b) {
      let t = this.boards[b.target];
      if (!t || !t.alive || t.ctrl.team === b.ctrl.team) { this.cycleTarget(b, true); t = this.boards[b.target]; }
      return t && t.alive ? t : null;
    }
    attack(from, n) {
      const t = this.targetOf(from);
      if (!t) return;
      from.sent += n;
      const hole = randi(0, COLS - 1);
      t.garbage.push({ n, hole, t: 0.8 });
      this.shots.push({ from: this.center(from), to: this.center(t), t: 0, n, col: from.ctrl.color });
      Sound.zap();
    }
    center(b) { return { x: b.ox + b.cs * COLS / 2, y: b.oy + b.cs * (ROWS - HIDDEN) / 2 }; }
    lineBurst(b, y) {
      for (let x = 0; x < COLS; x++) {
        const c = b.field[y][x];
        const col = c >= SP_BASE ? SPECIALS[c - SP_BASE].col : COLORS[c] || '#fff';
        const px = b.ox + (x + 0.5) * b.cs, py = b.oy + (y - HIDDEN + 0.5) * b.cs;
        for (let i = 0; i < 3; i++) this.parts.add(px, py, rand(-200, 200), rand(-300, 50), rand(0.4, 0.9), col, b.cs * 0.35, { grav: 900 });
      }
    }
    useSpecial(b, self) {
      if (!b.inv.length || this.opts.specials !== 'On') return;
      const s = SPECIALS[b.inv.shift()];
      const t = self ? b : this.targetOf(b);
      if (!t) return;
      this.applySpecial(s, b, t);
      this.feed.unshift({ str: `${b.ctrl.name} ➜ ${t === b ? 'self' : t.ctrl.name}: ${s.name}`, col: s.col, t: 4 });
      if (this.feed.length > 5) this.feed.pop();
      this.shots.push({ from: this.center(b), to: this.center(t), t: 0, n: 0, col: s.col, sp: s.k });
    }
    applySpecial(s, from, t) {
      const f = t.field;
      switch (s.k) {
        case 'A': t.addLine(); Sound.thud(); break;
        case 'C': f.pop(); f.unshift(new Array(COLS).fill(0)); Sound.coin(); break;
        case 'N': t.field = emptyField(); t.garbage = []; Sound.explode(0.8); break;
        case 'R': for (let i = 0; i < 10; i++) { const y = randi(HIDDEN, ROWS - 1), x = randi(0, COLS - 1); f[y][x] = 0; } Sound.noiseHit(0.3, 2000, 0.3); break;
        case 'S': { const tmp = from.field; from.field = t.field; t.field = tmp; for (const b of [from, t]) { for (let i = 0; i < 6 && b.stackHeight() > 14; i++) { b.field.shift(); b.field.push(new Array(COLS).fill(0)); } } Sound.whoosh(); break; }
        case 'B': for (const row of f) for (let x = 0; x < COLS; x++) if (row[x] >= SP_BASE) row[x] = 8; t.inv = []; Sound.back(); break;
        case 'G': for (let x = 0; x < COLS; x++) { const col = []; for (let y = 0; y < ROWS; y++) if (f[y][x]) col.push(f[y][x]); for (let y = 0; y < ROWS; y++) f[y][x] = 0; for (let i = 0; i < col.length; i++) f[ROWS - col.length + i][x] = col[i]; } Sound.powerup(); break;
        case 'Q': for (let y = 0; y < ROWS; y++) { const sh = randi(-1, 1) * (Math.random() < 0.5 ? 1 : 2); if (sh) { const r = f[y]; f[y] = r.map((_, x) => r[(x - sh + COLS * 2) % COLS]); } } t.shakeT = 0.8; Sound.explode(0.4); break;
        case 'O': {
          const bombs = [];
          for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (f[y][x] === SP_BASE + 8) bombs.push([x, y]);
          if (!bombs.length) { for (let i = 0; i < 3; i++) bombs.push([randi(0, COLS - 1), randi(ROWS - 8, ROWS - 1)]); }
          for (const [bx, by] of bombs) {
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const x = bx + dx, y = by + dy;
              if (x < 0 || x >= COLS || y < 0 || y >= ROWS) continue;
              const v = f[y][x]; f[y][x] = 0;
              if (v && y > 4) { const ny = randi(HIDDEN + 2, y), nx = randi(0, COLS - 1); if (!f[ny][nx]) f[ny][nx] = 8; }
            }
            const px = t.ox + (bx + 0.5) * t.cs, py = t.oy + (by - HIDDEN + 0.5) * t.cs;
            this.parts.burst(px, py, 20, ['#ff6a00', '#ffe25c', '#fff'], 300, 0.6, 6);
          }
          t.shakeT = 0.5; Sound.explode(0.7); break;
        }
        case 'D': t.dark = 8; Sound.tone(200, 'sine', 0.2, 0.6, 60); break;
        case 'M': for (const row of f) row.reverse(); Sound.whoosh(); break;
        case 'H': t.haste = 8; Sound.tone(800, 'sawtooth', 0.08, 0.4, 1600); break;
      }
      if (t.p && t.collide(t.p.x, t.p.y, t.p.r)) { let k = 0; while (t.collide(t.p.x, t.p.y, t.p.r) && k++ < 6) t.p.y--; }
      this.env.rumble(t.ctrl.pidx, 0.6, 0.3, 200);
    }
    onDeath(b) {
      const alive = this.boards.filter((o) => o.alive);
      b.place = alive.length + 1;
      Sound.lose();
      this.env.rumble(b.ctrl.pidx, 1, 1, 500);
      for (let y = HIDDEN; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (b.field[y][x]) b.field[y][x] = 8;
      this.parts.burst(b.ox + b.cs * 5, b.oy + b.cs * 10, 60, ['#888', '#fff', b.ctrl.color], 500, 1.2, 8, { grav: 600 });
      for (const o of this.boards) if (o.target === b.idx) this.cycleTarget(o, true);
      const teams = new Set(alive.map((o) => o.ctrl.team));
      if (teams.size <= 1 && !this.over) {
        this.over = true; this.overT = 0;
        const w = alive[0];
        if (w) {
          for (const o of this.boards) if (o.ctrl.team === w.ctrl.team) this.wins[o.idx]++;
          this.banner.show(this.opts.teams === 'Humans vs CPUs' ? (w.ctrl.human ? 'HUMANS WIN' : 'CPUS WIN') : w.ctrl.name + ' WINS', w.ctrl.color, 2.5, 80);
        }
        Sound.fanfare();
      }
    }
    update(dt) {
      this.banner.update(dt);
      this.parts.update(dt);
      for (const f of this.feed) f.t -= dt;
      this.feed = this.feed.filter((f) => f.t > 0);
      for (const s of this.shots) s.t += dt * 1.6;
      for (const s of this.shots) if (s.t >= 1 && !s.hit) { s.hit = true; this.parts.burst(s.to.x, s.to.y, 18, s.col, 260, 0.5, 6); }
      this.shots = this.shots.filter((s) => s.t < 1.2);
      if (this.countdown > 0) {
        const before = Math.ceil(this.countdown);
        this.countdown -= dt;
        const after = Math.ceil(this.countdown);
        if (after !== before) { if (after > 0) { this.banner.show(String(after), '#fff', 1); Sound.blip(); } else { this.banner.show('GO!', '#ffe25c', 0.8); Sound.select(); } }
        return;
      }
      if (this.over) {
        this.overT += dt;
        if (this.overT > 3 && !this.finished) {
          const need = this.opts.rounds;
          const champ = this.boards.find((b) => this.wins[b.idx] >= need);
          if (champ) {
            this.finished = true;
            const lines = this.boards.map((b) => `${b.ctrl.name}: ${this.wins[b.idx]} rounds · ${b.lines} lines · ${b.sent} sent`);
            this.env.over({ title: (this.opts.teams === 'Humans vs CPUs' ? (champ.ctrl.human ? 'HUMANS' : 'CPUS') : champ.ctrl.name) + ' WIN!', color: champ.ctrl.color, lines });
          } else { this.round++; this.newRound(); }
        }
        return;
      }
      this.time += dt;
      this.gravity = Math.max(0.06, 0.8 * Math.pow(0.88, Math.floor(this.time / 20)));
      for (const b of this.boards) b.update(dt);
    }
    // ---- drawing ----
    cell(g, x, y, s, col, alpha) {
      g.globalAlpha = alpha === undefined ? 1 : alpha;
      g.fillStyle = col; g.fillRect(x, y, s, s);
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x, y, s, s * 0.18); g.fillRect(x, y, s * 0.18, s);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x, y + s * 0.82, s, s * 0.18); g.fillRect(x + s * 0.82, y, s * 0.18, s);
      g.globalAlpha = 1;
    }
    special(g, x, y, s, k) {
      const sp = SPECIALS[k];
      g.fillStyle = sp.col; g.fillRect(x, y, s, s);
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x + 1.5, y + 1.5, s - 3, s - 3);
      text(g, sp.k, x + s / 2, y + s / 2 + 1, s * 0.7, '#fff', 'center', { head: true, lw: 3 });
    }
    mini(g, k, x, y, s, a) {
      const cells = SHAPES[k][0], n = PIECES[k].n;
      const ox = x - (k === 'I' ? 2 : n / 2) * s, oy = y - (k === 'I' ? 1.5 : 1) * s;
      for (const [cx, cy] of cells) this.cell(g, ox + cx * s, oy + cy * s, s, COLORS[PIECES[k].c], a);
    }
    drawBoard(g, b) {
      const s = b.cs, bw = COLS * s, bh = (ROWS - HIDDEN) * s;
      g.save();
      if (b.shakeT > 0) g.translate(rand(-5, 5) * b.shakeT * 3, rand(-5, 5) * b.shakeT * 3);
      const ox = b.ox, oy = b.oy;
      // frame
      const danger = b.alive && b.stackHeight() > 15;
      g.fillStyle = 'rgba(5,5,20,0.88)'; g.fillRect(ox - 4, oy - 4, bw + 8, bh + 8);
      g.strokeStyle = danger ? `rgba(255,40,40,${0.6 + 0.4 * Math.sin(this.time * 12)})` : b.ctrl.color; g.lineWidth = 4;
      g.strokeRect(ox - 4, oy - 4, bw + 8, bh + 8);
      g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 1;
      for (let x = 1; x < COLS; x++) { g.beginPath(); g.moveTo(ox + x * s, oy); g.lineTo(ox + x * s, oy + bh); g.stroke(); }
      for (let y = 1; y < ROWS - HIDDEN; y++) { g.beginPath(); g.moveTo(ox, oy + y * s); g.lineTo(ox + bw, oy + y * s); g.stroke(); }
      for (let y = HIDDEN; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const c = b.field[y][x];
        if (!c) continue;
        const px = ox + x * s, py = oy + (y - HIDDEN) * s;
        if (c >= SP_BASE) this.special(g, px, py, s, c - SP_BASE); else this.cell(g, px, py, s, COLORS[c]);
      }
      if (b.alive && b.p && this.countdown <= 0) {
        const gy = b.ghostY();
        for (const [cx, cy] of b.cells(b.p.x, gy, b.p.r)) if (cy >= HIDDEN) { g.strokeStyle = COLORS[PIECES[b.p.k].c]; g.globalAlpha = 0.5; g.lineWidth = 2; g.strokeRect(ox + cx * s + 2, oy + (cy - HIDDEN) * s + 2, s - 4, s - 4); g.globalAlpha = 1; }
        if (b.dark > 0) { g.fillStyle = `rgba(0,0,0,${Math.min(0.94, b.dark)})`; g.fillRect(ox, oy, bw, bh); }
        for (const [cx, cy] of b.cells(b.p.x, b.p.y, b.p.r)) if (cy >= HIDDEN) this.cell(g, ox + cx * s, oy + (cy - HIDDEN) * s, s, COLORS[PIECES[b.p.k].c]);
      } else if (b.dark > 0) { g.fillStyle = 'rgba(0,0,0,0.9)'; g.fillRect(ox, oy, bw, bh); }
      for (const f of b.flash) { g.fillStyle = `rgba(255,255,255,${f.t * 3})`; g.fillRect(ox + f.x * s, oy + (f.y - HIDDEN) * s, s, s); }
      // incoming garbage meter
      let inc = 0; for (const gg of b.garbage) inc += gg.n;
      if (inc) { g.fillStyle = b.garbage.some((x) => x.t <= 0) ? '#ff3030' : '#ffaa30'; const h = Math.min(bh, inc * s); g.fillRect(ox - 12, oy + bh - h, 6, h); }
      // side panel
      const sx = ox + bw + 14;
      if (b.big) {
        text(g, 'NEXT', sx, oy + 10, 16, '#aaa');
        for (let i = 0; i < 5; i++) this.mini(g, b.queue[i], sx + 40, oy + 50 + i * s * 2.4, i === 0 ? s * 0.8 : s * 0.55);
        text(g, 'HOLD', ox - 90, oy + 10, 16, '#aaa');
        if (b.hold) this.mini(g, b.hold, ox - 52, oy + 55, s * 0.7);
      } else {
        this.mini(g, b.queue[0], sx + 22, oy + 30, s * 0.6);
      }
      // name, wins
      text(g, b.ctrl.name, ox, oy - 22, b.big ? 26 : 18, b.ctrl.color, 'left', { head: true });
      let stars = ''; for (let i = 0; i < this.wins[b.idx]; i++) stars += '★';
      text(g, stars, ox + bw, oy - 22, b.big ? 22 : 16, '#ffe25c', 'right');
      // specials inventory
      if (this.opts.specials === 'On') {
        const is = b.big ? 22 : 14;
        for (let i = 0; i < Math.min(b.inv.length, b.big ? 12 : 9); i++) this.special(g, ox + i * (is + 2), oy + bh + 10, is, b.inv[i]);
        if (b.big && b.inv.length) text(g, SPECIALS[b.inv[0]].name, ox, oy + bh + 46, 16, SPECIALS[b.inv[0]].col);
        if (b.big) {
          const t = this.boards[b.target];
          if (t && t.alive) text(g, '➜ ' + t.ctrl.name, ox + bw, oy + bh + 46, 16, t.ctrl.color, 'right');
        }
      }
      if (b.haste > 0) text(g, 'HASTE ' + Math.ceil(b.haste), ox + bw / 2, oy + 20, 18, '#ff5050', 'center');
      if (b.msgT > 0 && b.msg) { g.globalAlpha = Math.min(1, b.msgT * 2); text(g, b.msg.str, ox + bw / 2, oy + bh * 0.35 - (1.4 - b.msgT) * 30, b.big ? 30 : 18, b.msg.col, 'center', { head: true }); g.globalAlpha = 1; }
      if (!b.alive) {
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(ox, oy, bw, bh);
        text(g, b.place ? ['', '1st', '2nd', '3rd', '4th'][b.place] || 'OUT' : 'OUT', ox + bw / 2, oy + bh / 2, b.big ? 50 : 30, '#ff5050', 'center', { head: true });
      }
      g.restore();
    }
    draw(g) {
      // background
      const grd = g.createLinearGradient(0, 0, W, H);
      grd.addColorStop(0, '#0a0f2e'); grd.addColorStop(1, '#2b0a3a');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 12; i++) {
        const k = KINDS[i % 7], y = ((this.time * 30 + i * 97) % (H + 100)) - 60, x = (i * 113) % W;
        this.mini(g, k, x, y, 24, 0.1);
      }
      for (const b of this.boards) this.drawBoard(g, b);
      for (const s of this.shots) {
        const t = Math.min(1, s.t), x = lerp(s.from.x, s.to.x, t), y = lerp(s.from.y, s.to.y, t) - Math.sin(t * Math.PI) * 160;
        g.fillStyle = s.col; g.beginPath(); g.arc(x, y, s.sp ? 14 : 6 + s.n * 2, 0, TAU); g.fill();
        if (s.sp) text(g, s.sp, x, y, 16, '#fff', 'center', { head: true });
        this.parts.add(x, y, rand(-30, 30), rand(-30, 30), 0.3, s.col, 6);
      }
      this.parts.draw(g);
      // feed
      let y = 690;
      for (const f of this.feed) { g.globalAlpha = Math.min(1, f.t); text(g, f.str, W / 2, y, 18, f.col, 'center'); y -= 24; g.globalAlpha = 1; }
      text(g, `ROUND ${this.round + 1}`, W / 2, 26, 20, '#cbb8ff', 'center', { head: true });
      this.banner.draw(g);
    }
  }

  Hub.register({
    id: 'blocks', title: 'Stack Siege', players: '1-2P + CPUs', color: '#140a3a', accent: '#29e3ff',
    tagline: 'Falling-block battle royale: garbage attacks and 12 sabotage specials.',
    desc: 'Clear lines to bury your rivals in garbage. Cleared lines also seed lettered special blocks: collect them and fire nukes, quakes, darkness, mirror flips and board switches at your opponents. Up to four boards at once.',
    options: [
      { key: 'cpus', label: 'CPU boards', values: [0, 1, 2], def: 1 },
      { key: 'cpu', label: 'CPU skill', values: ['Easy', 'Normal', 'Hard', 'Brutal'], def: 1 },
      { key: 'teams', label: 'Teams', values: ['Free for all', 'Humans vs CPUs'] },
      { key: 'specials', label: 'Specials', values: ['On', 'Off'] },
      { key: 'rounds', label: 'Rounds to win', values: [1, 2, 3, 5], def: 2 },
    ],
    help: [['LS', 'Move / soft drop (down) / hard drop (up)'], ['A', 'Rotate clockwise'], ['B', 'Rotate anticlockwise'], ['R1', 'Hold piece'], ['R2', 'Hard drop'], ['X', 'Fire special at target'], ['Y', 'Use special on yourself'], ['L1', 'Change target']],
    song: SONG,
    icon(g, w, h, t) {
      const s = 18, cols = ['#29e3ff', '#ffd52a', '#c454ff', '#4cff6a', '#ff4a5a', '#3a6dff', '#ff9b2a'];
      for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) {
        if ((x * 7 + y * 3) % 5 === 0) continue;
        g.fillStyle = cols[(x + y * 2) % 7]; g.fillRect(w / 2 - 80 + x * s, h - 20 - (y + 1) * s, s - 2, s - 2);
      }
      const y = ((t * 60) % 80) - 10;
      g.fillStyle = '#c454ff'; [[0, 0], [-1, 1], [0, 1], [1, 1]].forEach(([x, yy]) => g.fillRect(w / 2 + x * s, y + yy * s, s - 2, s - 2));
      text(g, 'N', w - 30, 30, 22, '#ffe25c', 'center', { head: true });
    },
    create(env) { return new Game(env); },
  });
})();
