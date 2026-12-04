'use strict';
// =====================================================================
//  BURROW BRAWL: real-time worm warfare in fully destructible dirt.
//  Split screen, twin-stick aiming, ninja rope, 20 weapons, crates,
//  deathmatch / tag / king-of-the-hill, three map themes.
// =====================================================================
(function () {
  const MW = 760, MH = 500; // map size in pixels
  const SC = 3; // screen pixels per map pixel
  const GRAV = 320;
  const AIR = 0, DIRT = 1, ROCK = 2, LAVA = 3;

  const THEMES = {
    Caverns: { dirt: [[150, 96, 52], [128, 80, 42], [170, 112, 60]], rock: [[110, 110, 120], [90, 90, 100]], bg: [[40, 24, 14], [32, 20, 12]], sky: false, rockAmt: 0.5, lava: false },
    Glacier: { dirt: [[200, 225, 240], [170, 205, 230], [225, 240, 250]], rock: [[70, 90, 130], [50, 70, 110]], bg: [[14, 26, 48], [10, 20, 40]], sky: false, rockAmt: 0.7, lava: false },
    Volcano: { dirt: [[90, 60, 60], [70, 46, 46], [110, 70, 64]], rock: [[40, 36, 40], [30, 28, 32]], bg: [[30, 10, 10], [22, 8, 8]], sky: false, rockAmt: 0.6, lava: true },
  };

  // ------------------------------------------------------------------
  // Weapons
  // ------------------------------------------------------------------
  const P = (o) => Object.assign({ grav: 1, bounce: -1, life: 5, hitWorm: true, dmg: 0, exp: null, col: '#fff', size: 1 }, o);
  const WEAPONS = [
    { name: 'Shotgun', delay: 0.5, clip: 4, reload: 1.6, fire: (w, a, sp) => { for (let i = 0; i < 7; i++) sp(P({ a: a + rand(-0.14, 0.14), v: rand(420, 520), grav: 0.2, life: 0.6, dmg: 7, col: '#ffe9a0', dig: 1 })); Sound.shoot(); } },
    { name: 'Chaingun', delay: 0.06, clip: 40, reload: 2.2, fire: (w, a, sp) => { sp(P({ a: a + rand(-0.06, 0.06), v: 520, grav: 0.1, life: 0.6, dmg: 4, col: '#ffd060', dig: 1 })); Sound.tone(900, 'square', 0.04, 0.03, 300); } },
    { name: 'Rifle', delay: 0.9, clip: 1, reload: 1.4, fire: (w, a, sp) => { sp(P({ a, v: 900, grav: 0, life: 0.6, dmg: 45, col: '#fff', dig: 2, trail: '#bbb' })); Sound.noiseHit(0.15, 2500, 0.4); } },
    { name: 'Bazooka', delay: 0.6, clip: 1, reload: 1.3, fire: (w, a, sp) => { sp(P({ a, v: 260, grav: 0.15, life: 4, exp: { r: 16, dmg: 32 }, col: '#c0c0c0', size: 2, trail: '#888', thrust: 200 })); Sound.whoosh(); } },
    { name: 'Homing Missile', delay: 1, clip: 1, reload: 2.4, fire: (w, a, sp) => { sp(P({ a, v: 150, grav: 0, life: 5, exp: { r: 14, dmg: 30 }, col: '#ff5050', size: 2, trail: '#f88', homing: 3.2, thrust: 120 })); Sound.whoosh(); } },
    { name: 'Grenade', delay: 0.7, clip: 1, reload: 1.2, fire: (w, a, sp) => { sp(P({ a, v: 230, bounce: 0.5, life: 2.4, hitWorm: false, exp: { r: 20, dmg: 40 }, col: '#4a4', size: 2 })); Sound.tone(300, 'square', 0.05, 0.05); } },
    { name: 'Cluster Bomb', delay: 1, clip: 1, reload: 2.4, fire: (w, a, sp) => { sp(P({ a, v: 220, bounce: 0.4, life: 2.0, hitWorm: false, exp: { r: 14, dmg: 20 }, col: '#d84', size: 2, kids: { n: 9, spec: { v: 160, bounce: 0.4, life: 1.0, hitWorm: true, exp: { r: 9, dmg: 12 }, col: '#fa6', size: 1 } } })); } },
    { name: 'Banana Bomb', delay: 1.2, clip: 1, reload: 3, fire: (w, a, sp) => { sp(P({ a, v: 210, bounce: 0.6, life: 2.5, hitWorm: false, exp: { r: 18, dmg: 26 }, col: '#ff0', size: 3, banana: true, kids: { n: 5, spec: { v: 200, up: true, bounce: 0.5, life: 1.6, hitWorm: false, exp: { r: 16, dmg: 22 }, col: '#ff0', size: 2 } } })); } },
    { name: 'Mini Nuke', delay: 2, clip: 1, reload: 5, fire: (w, a, sp) => { sp(P({ a, v: 180, grav: 0.6, life: 6, exp: { r: 46, dmg: 85 }, col: '#7f7', size: 3, trail: '#5c5' })); Sound.whoosh(); } },
    { name: 'Laser', delay: 0.05, clip: 30, reload: 3, beam: { dmg: 2.4, col: '#ff3060', len: 260 } },
    { name: 'Gauss Gun', delay: 1.2, clip: 1, reload: 2.5, beam: { dmg: 55, col: '#60c0ff', len: 500, pierce: true, dig: 3 } },
    { name: 'Flamer', delay: 0.03, clip: 60, reload: 2.5, fire: (w, a, sp) => { sp(P({ a: a + rand(-0.2, 0.2), v: rand(110, 170), grav: -0.15, life: rand(0.4, 0.7), dmg: 1.2, col: '#ff8a20', size: 2, fire: true, pass: true })); if (Math.random() < 0.2) Sound.noiseHit(0.08, 800, 0.08, 'bandpass'); } },
    { name: 'Napalm', delay: 1, clip: 1, reload: 2.5, fire: (w, a, sp) => { sp(P({ a, v: 220, life: 3, exp: { r: 10, dmg: 10 }, col: '#f60', size: 2, napalm: 20 })); } },
    { name: 'Mine', delay: 0.6, clip: 3, reload: 3, fire: (w, a, sp) => { sp(P({ a, v: 120, bounce: 0.2, life: 40, hitWorm: false, exp: { r: 16, dmg: 45 }, col: '#f33', size: 2, mine: true })); } },
    { name: 'Larpa', delay: 0.9, clip: 1, reload: 2, fire: (w, a, sp) => { sp(P({ a, v: 200, grav: 0, bounce: 1, life: 3, exp: { r: 12, dmg: 18 }, col: '#f0f', size: 2, larpa: true })); } },
    { name: 'Zimm', delay: 0.5, clip: 2, reload: 2, fire: (w, a, sp) => { sp(P({ a, v: 380, grav: 0, bounce: 1, life: 2.5, dmg: 24, col: '#0ff', size: 1, trail: '#088', zimm: true })); Sound.laser(); } },
    { name: 'Grasshopper', delay: 1, clip: 1, reload: 2.5, fire: (w, a, sp) => { sp(P({ a, v: 200, bounce: 0, life: 6, hitWorm: false, exp: { r: 13, dmg: 16 }, col: '#8f4', size: 2, hops: 6 })); } },
    { name: 'Doomsday', delay: 1.6, clip: 1, reload: 4, fire: (w, a, sp) => { for (let i = 0; i < 8; i++) sp(P({ a: a + rand(-0.4, 0.4), v: rand(140, 240), grav: 0.3, life: rand(1.5, 3), exp: { r: 11, dmg: 14 }, col: '#f84', size: 2, trail: '#a52' })); Sound.whoosh(); } },
    { name: 'Dirt Ball', delay: 0.4, clip: 3, reload: 1.5, fire: (w, a, sp) => { sp(P({ a, v: 220, life: 3, hitWorm: true, dmg: 3, col: '#a76', size: 3, dirtball: 14 })); } },
    { name: 'Spikeballs', delay: 0.8, clip: 1, reload: 2.2, fire: (w, a, sp) => { for (let i = 0; i < 6; i++) sp(P({ a: a + rand(-0.5, 0.5), v: rand(120, 240), bounce: 0.6, life: rand(2.5, 4), dmg: 9, col: '#ccc', size: 2, spike: true })); } },
  ];

  const CRATES = [
    { k: 'health', col: '#ff4060', label: '+' },
    { k: 'ammo', col: '#ffd040', label: 'A' },
    { k: 'quad', col: '#a040ff', label: 'Q' },
    { k: 'jet', col: '#40c0ff', label: 'J' },
    { k: 'shield', col: '#40ff80', label: 'S' },
    { k: 'weapon', col: '#ff9020', label: '?' },
  ];

  const SONG = {
    bpm: 132,
    tracks: [
      { wave: 'sawtooth', vol: 0.05, notes: 'D4 . D4 F4 . D4 G4 . D4 . D4 A4 . G4 F4 . D4 . D4 F4 . D4 G4 . A#4 . A4 . G4 . F4 .' },
      { wave: 'triangle', vol: 0.17, notes: 'D2 D2 . D3 D2 . D2 D3 A#1 A#1 . A#2 C2 . C2 C3' },
      { wave: 'drum', vol: 0.12, notes: 'k . . h s . k h k . k h s . h h' },
    ],
  };

  // ------------------------------------------------------------------
  class Terrain {
    constructor(theme) {
      this.theme = THEMES[theme];
      this.mat = new Uint8Array(MW * MH);
      this.canvas = makeCanvas(MW, MH);
      this.ctx = this.canvas.getContext('2d');
      this.img = this.ctx.createImageData(MW, MH);
      this.px = new Uint32Array(this.img.data.buffer);
      this.bg = new Uint32Array(MW * MH);
      this.dirty = null;
      this.generate();
    }
    rgb(c, n) { const v = n || 0; return (255 << 24) | (clamp(c[2] + v, 0, 255) << 16) | (clamp(c[1] + v, 0, 255) << 8) | clamp(c[0] + v, 0, 255); }
    generate() {
      const T = this.theme, r = seeded(randi(1, 1e9));
      // value noise
      const noise = (sc, oct) => {
        const gw = Math.ceil(MW / sc) + 2, gh = Math.ceil(MH / sc) + 2;
        const grid = new Float32Array(gw * gh).map(() => r());
        return (x, y) => {
          const fx = x / sc, fy = y / sc, ix = Math.floor(fx), iy = Math.floor(fy), tx = smooth(fx - ix), ty = smooth(fy - iy);
          const a = grid[iy * gw + ix], b = grid[iy * gw + ix + 1], c = grid[(iy + 1) * gw + ix], d = grid[(iy + 1) * gw + ix + 1];
          return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
        };
      };
      const n1 = noise(60), n2 = noise(22), n3 = noise(8), nr = noise(30);
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
        const i = y * MW + x;
        const v = n1(x, y) * 0.6 + n2(x, y) * 0.3 + n3(x, y) * 0.1;
        const edge = x < 3 || y < 3 || x >= MW - 3 || y >= MH - 3;
        const bgc = T.bg[(x * 7 + y * 13) % T.bg.length];
        this.bg[i] = this.rgb(bgc, Math.floor((n3(x, y) - 0.5) * 16));
        if (edge) { this.mat[i] = ROCK; this.px[i] = this.rgb(T.rock[0]); continue; }
        if (v < 0.38) { this.mat[i] = AIR; this.px[i] = this.bg[i]; continue; }
        const rk = nr(x, y);
        if (rk > 1 - T.rockAmt * 0.32 && v > 0.45) { this.mat[i] = ROCK; this.px[i] = this.rgb(T.rock[(x + y) & 1], Math.floor((n3(x, y) - 0.5) * 50)); }
        else { this.mat[i] = DIRT; this.px[i] = this.rgb(T.dirt[r() < 0.7 ? 0 : r() < 0.5 ? 1 : 2], Math.floor((n2(x, y) - 0.5) * 50 + r() * 12)); }
      }
      if (T.lava) {
        for (let k = 0; k < 4; k++) {
          const cx = randi(60, MW - 60), w = randi(30, 60);
          let fy = MH - 4;
          for (let y = MH - 4; y > 10; y--) if (this.mat[y * MW + cx] === AIR) { fy = y; break; }
          for (let y = fy; y > fy - 6; y--) for (let x = cx - w; x < cx + w; x++) {
            const i = y * MW + x; if (x < 3 || x >= MW - 3) continue;
            if (this.mat[i] === AIR) { this.mat[i] = LAVA; this.px[i] = this.rgb([255, 90 + randi(0, 60), 20]); }
          }
        }
      }
      // a few open chambers so there's somewhere to fight
      for (let k = 0; k < 8; k++) this.carve(randi(40, MW - 40), randi(40, MH - 40), randi(14, 30), true);
      this.dirty = [0, 0, MW, MH];
    }
    at(x, y) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= MW || y >= MH) return ROCK; return this.mat[y * MW + x]; }
    solid(x, y) { const m = this.at(x, y); return m === DIRT || m === ROCK; }
    mark(x0, y0, x1, y1) {
      x0 = clamp(Math.floor(x0), 0, MW); y0 = clamp(Math.floor(y0), 0, MH); x1 = clamp(Math.ceil(x1), 0, MW); y1 = clamp(Math.ceil(y1), 0, MH);
      if (!this.dirty) this.dirty = [x0, y0, x1, y1];
      else { const d = this.dirty; d[0] = Math.min(d[0], x0); d[1] = Math.min(d[1], y0); d[2] = Math.max(d[2], x1); d[3] = Math.max(d[3], y1); }
    }
    carve(cx, cy, r, quiet) {
      let n = 0;
      for (let y = Math.max(1, Math.floor(cy - r)); y <= Math.min(MH - 2, cy + r); y++) for (let x = Math.max(1, Math.floor(cx - r)); x <= Math.min(MW - 2, cx + r); x++) {
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy > r * r) continue;
        const i = y * MW + x;
        if (this.mat[i] === DIRT) { this.mat[i] = AIR; this.px[i] = this.bg[i]; n++; }
        else if (!quiet && this.mat[i] === AIR && dx * dx + dy * dy > (r - 1.5) * (r - 1.5) && Math.random() < 0.5) { this.px[i] = this.bg[i] & 0xff7f7f7f | 0xff000000; }
      }
      this.mark(cx - r, cy - r, cx + r + 1, cy + r + 1);
      return n;
    }
    addDirt(cx, cy, r) {
      const T = this.theme;
      for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        if (x < 3 || y < 3 || x >= MW - 3 || y >= MH - 3) continue;
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy > r * r) continue;
        const i = y * MW + x;
        if (this.mat[i] === AIR) { this.mat[i] = DIRT; this.px[i] = this.rgb(T.dirt[(x + y) % T.dirt.length], randi(-15, 15)); }
      }
      this.mark(cx - r, cy - r, cx + r + 1, cy + r + 1);
    }
    flush() {
      if (!this.dirty) return;
      const [x0, y0, x1, y1] = this.dirty;
      if (x1 > x0 && y1 > y0) this.ctx.putImageData(this.img, 0, 0, x0, y0, x1 - x0, y1 - y0);
      this.dirty = null;
    }
    freeSpot() {
      for (let k = 0; k < 400; k++) {
        const x = randi(20, MW - 20), y = randi(20, MH - 30);
        let ok = true;
        for (let dy = -6; dy <= 6 && ok; dy++) for (let dx = -5; dx <= 5; dx++) if (this.at(x + dx, y + dy) !== AIR) { ok = false; break; }
        if (ok) return { x, y };
      }
      const x = randi(40, MW - 40), y = randi(40, MH - 40);
      this.carve(x, y, 10, true);
      return { x, y };
    }
  }

  // ------------------------------------------------------------------
  class Worm {
    constructor(game, idx, ctrl) {
      this.game = game; this.idx = idx; this.ctrl = ctrl;
      this.col = ctrl.color; this.name = ctrl.name;
      this.lives = game.opts.lives; this.kills = 0; this.deaths = 0; this.score = 0;
      this.loadout();
      this.spawn();
    }
    loadout() {
      const all = WEAPONS.map((_, i) => i);
      const ids = this.game.opts.weapons === 'All 20' ? all : shuffle(all).slice(0, 5);
      this.weps = ids.map((i) => ({ id: i, ammo: WEAPONS[i].clip, cd: 0, rl: 0 }));
      this.wi = 0;
    }
    spawn() {
      const s = this.game.map.freeSpot();
      Object.assign(this, { x: s.x, y: s.y, vx: 0, vy: 0, hp: 100, dead: false, face: 1, aim: -0.3, rope: null, ground: false, respawnT: 0, quad: 0, jet: 0, shield: 0, hurtT: 0, digT: 0, spawnT: 1.5 });
      for (const w of this.weps) { w.ammo = WEAPONS[w.id].clip; w.rl = 0; }
      this.game.parts.burst(this.x, this.y, 20, this.col, 60, 0.6, 1.5);
    }
    get aimAngle() { return this.face > 0 ? this.aim : Math.PI - this.aim; }
    hurt(dmg, by, kx, ky) {
      if (this.dead || this.spawnT > 0) return;
      if (this.shield > 0) dmg *= 0.5;
      if (by && by !== this && by.quad > 0) dmg *= 2;
      this.hp -= dmg; this.hurtT = 0.15;
      this.vx += kx || 0; this.vy += ky || 0;
      if (Math.random() < dmg / 10) this.game.parts.add(this.x, this.y, rand(-60, 60), rand(-80, 0), 0.8, '#c22', 1.5, { grav: GRAV });
      if (this.ctrl.human) this.game.env.rumble(this.ctrl.pidx, Math.min(1, dmg / 30), Math.min(1, dmg / 40), 100);
      if (this.hp <= 0) this.die(by);
    }
    die(by) {
      this.dead = true; this.rope = null; this.deaths++; this.respawnT = 2.5;
      this.game.parts.burst(this.x, this.y, 50, ['#c22', '#911', this.col], 160, 1.2, 2, { grav: GRAV });
      Sound.explode(0.5);
      const G = this.game;
      if (by && by !== this) { by.kills++; G.feed(`${by.name} fragged ${this.name}`, by.col); }
      else G.feed(`${this.name} blew themself up`, this.col);
      if (G.opts.mode === 'Deathmatch') {
        this.lives--;
        if (this.lives <= 0) { this.out = true; G.checkEnd(); }
      } else if (G.opts.mode === 'Tag') {
        if (G.it === this) { G.it = by && by !== this ? by : G.worms.find((w) => w !== this); G.feed(`${G.it.name} is IT!`, '#ffe25c'); Sound.bell(1); }
      }
    }
    update(dt, c) {
      const G = this.game, M = G.map;
      if (this.dead) {
        if (!this.out) { this.respawnT -= dt; if (this.respawnT <= 0) this.spawn(); }
        return;
      }
      this.spawnT = Math.max(0, this.spawnT - dt);
      this.quad = Math.max(0, this.quad - dt); this.jet = Math.max(0, this.jet - dt); this.shield = Math.max(0, this.shield - dt);
      this.hurtT = Math.max(0, this.hurtT - dt); this.digT -= dt;
      // aiming: right stick sets aim directly; otherwise left stick up/down nudges it
      const rm = Math.hypot(c.rx, c.ry);
      if (rm > 0.5) {
        this.face = c.rx < -0.1 ? -1 : c.rx > 0.1 ? 1 : this.face;
        const a = Math.atan2(c.ry, Math.abs(c.rx));
        this.aim = clamp(a, -1.5, 1.4);
      } else if (!this.rope) {
        if (c.my < -0.4) this.aim = Math.max(-1.5, this.aim - 3 * dt * Math.abs(c.my));
        if (c.my > 0.4) this.aim = Math.min(1.4, this.aim + 3 * dt * Math.abs(c.my));
      }
      // walking
      const mx = Math.abs(c.mx) > 0.3 ? sign(c.mx) : 0;
      if (mx && rm <= 0.5) this.face = mx;
      const speed = 62;
      if (this.ground) {
        this.vx = approach(this.vx, mx * speed, 900 * dt);
      } else {
        if (mx) this.vx = approach(this.vx, mx * speed, (this.rope ? 260 : 200) * dt);
      }
      if (c.pressed.A) {
        if (this.rope) { this.rope = null; this.vy -= 40; }
        else if (this.ground) { this.vy = -130; this.ground = false; Sound.tone(260, 'square', 0.05, 0.08, 400); }
      }
      if (this.jet > 0 && c.held.A && !this.ground) { this.vy -= 700 * dt; this.vy = Math.max(this.vy, -150); G.parts.add(this.x, this.y + 4, rand(-20, 20), 80, 0.3, '#8cf', 1.5); }
      // digging
      if ((c.held.B || c.held.L3) && this.digT <= 0) {
        this.digT = 0.12;
        const a = this.aimAngle;
        M.carve(this.x + Math.cos(a) * 5, this.y + Math.sin(a) * 5, 6);
        this.vx += Math.cos(a) * 20;
      }
      // ninja rope
      if (c.pressed.X || c.pressed.L1) {
        if (this.rope) this.rope = null;
        else { const a = this.aimAngle; this.rope = { x: this.x, y: this.y, vx: Math.cos(a) * 520, vy: Math.sin(a) * 520, stuck: false, len: 0 }; Sound.tone(700, 'square', 0.04, 0.05, 1200); }
      }
      if (this.rope) {
        const r = this.rope;
        if (!r.stuck) {
          for (let i = 0; i < 6; i++) {
            r.x += r.vx * dt / 6; r.y += r.vy * dt / 6;
            if (M.solid(r.x, r.y)) { r.stuck = true; r.len = Math.max(8, dist(this.x, this.y, r.x, r.y)); Sound.tone(1200, 'square', 0.04, 0.03); break; }
          }
          if (dist(this.x, this.y, r.x, r.y) > 240) this.rope = null;
        } else {
          if (!M.solid(r.x, r.y)) { this.rope = null; }
          else {
            if (c.my < -0.4) r.len = Math.max(6, r.len - 110 * dt);
            if (c.my > 0.4) r.len = Math.min(220, r.len + 110 * dt);
            const dx = this.x - r.x, dy = this.y - r.y, d = Math.hypot(dx, dy);
            if (d > r.len) {
              const nx = dx / d, ny = dy / d;
              const pull = (d - r.len);
              this.vx -= nx * pull * 18 * dt; this.vy -= ny * pull * 18 * dt;
              const vr = this.vx * nx + this.vy * ny;
              if (vr > 0) { this.vx -= nx * vr * 0.9; this.vy -= ny * vr * 0.9; }
            }
          }
        }
      }
      // weapon switching
      if (c.pressed.Y || c.pressed.R1) { this.wi = (this.wi + 1) % this.weps.length; Sound.blip(); }
      if (c.pressed.L2) { this.wi = (this.wi + this.weps.length - 1) % this.weps.length; Sound.blip(); }
      // firing
      for (const w of this.weps) {
        w.cd -= dt;
        if (w.rl > 0) { w.rl -= dt * (w === this.weps[this.wi] ? 1 : 0.5); if (w.rl <= 0) w.ammo = WEAPONS[w.id].clip; }
      }
      const w = this.weps[this.wi], spec = WEAPONS[w.id];
      if ((c.held.R2 || c.held.R3) && w.cd <= 0 && w.rl <= 0 && w.ammo > 0 && this.spawnT <= 0.5) {
        this.spawnT = 0;
        w.cd = spec.delay; w.ammo--;
        if (w.ammo <= 0) w.rl = spec.reload;
        G.fire(this, spec);
      }
      // physics
      this.vy += GRAV * dt;
      if (this.ground && !mx) this.vx *= Math.max(0, 1 - 12 * dt);
      this.vx = clamp(this.vx, -300, 300); this.vy = clamp(this.vy, -300, 320);
      this.moveBody(dt);
      // lava
      if (M.at(this.x, this.y + 5) === LAVA || M.at(this.x, this.y) === LAVA) { this.hurt(60 * dt, null); this.vy = Math.min(this.vy, -60); if (Math.random() < 0.3) G.parts.add(this.x, this.y + 4, rand(-30, 30), -50, 0.4, '#fa0', 1.5); }
    }
    hits(x, y) { const M = this.game.map; for (let dy = -4; dy <= 4; dy += 2) for (let dx = -2; dx <= 2; dx += 2) if (M.solid(x + dx, y + dy)) return true; return false; }
    moveBody(dt) {
      const M = this.game.map;
      let sx = this.vx * dt, sy = this.vy * dt;
      const steps = Math.ceil(Math.max(Math.abs(sx), Math.abs(sy)) / 0.8) || 1;
      sx /= steps; sy /= steps;
      this.ground = false;
      for (let i = 0; i < steps; i++) {
        if (sx) {
          if (!this.hits(this.x + sx, this.y)) this.x += sx;
          else {
            let climbed = false;
            for (let up = 1; up <= 3; up++) if (!this.hits(this.x + sx, this.y - up)) { this.x += sx; this.y -= up; climbed = true; break; }
            if (!climbed) { this.vx *= -0.2; sx = 0; }
          }
        }
        if (sy) {
          if (!this.hits(this.x, this.y + sy)) this.y += sy;
          else { if (sy > 0) { this.ground = true; if (this.vy > 260) this.hurt((this.vy - 260) * 0.2, null); } this.vy = this.vy > 0 ? 0 : this.vy * -0.1; sy = 0; }
        }
      }
      if (!this.ground && this.hits(this.x, this.y + 1)) this.ground = true;
      this.x = clamp(this.x, 4, MW - 4); this.y = clamp(this.y, 6, MH - 6);
    }
  }

  // ------------------------------------------------------------------
  class Bot {
    constructor(game, worm, skill) { this.g = game; this.w = worm; this.pad = new VirtualPad(); this.t = 0; this.wander = 1; this.skill = skill; this.jumpT = 0; }
    think(dt) {
      const w = this.w, G = this.g, M = G.map;
      const foes = G.worms.filter((o) => o !== w && !o.dead);
      let target = null, best = 1e9;
      for (const o of foes) { const d = dist(w.x, w.y, o.x, o.y); if (d < best) { best = d; target = o; } }
      if (G.opts.mode === 'Tag' && G.it && G.it !== w && !G.it.dead) target = G.it;
      const b = {};
      let mx = 0, rx = 0, ry = 0;
      this.t -= dt; this.jumpT -= dt;
      if (target) {
        const dx = target.x - w.x, dy = target.y - w.y;
        const los = this.los(w.x, w.y - 1, target.x, target.y);
        const runAway = G.opts.mode === 'Tag' && G.it === w;
        mx = runAway ? -sign(dx) : (Math.abs(dx) > 50 || !los ? sign(dx) : (Math.sin(G.time * 0.7 + w.idx) > 0 ? 1 : -1) * 0.6);
        // aim with lead and inaccuracy
        const err = this.skill === 'Easy' ? 0.25 : this.skill === 'Normal' ? 0.12 : 0.05;
        const a = Math.atan2(dy - Math.abs(dx) * 0.08, dx) + Math.sin(G.time * 3 + w.idx) * err;
        rx = Math.cos(a); ry = Math.sin(a);
        if (los && best < 300 && !runAway) b.R2 = true;
        if (!los && best < 120 && Math.random() < 0.02) b.R2 = true;
        // switch weapon now and then
        if (Math.random() < 0.004) b.R1 = true;
        // blocked? dig or jump
        const ahead = M.solid(w.x + sign(mx) * 5, w.y) || M.solid(w.x + sign(mx) * 5, w.y - 3);
        if (ahead) { b.B = true; if (w.ground && this.jumpT <= 0) { b.A = true; this.jumpT = 0.6; } if (!los) { rx = sign(mx) || 1; ry = dy > 20 ? 0.6 : dy < -20 ? -0.6 : 0; } }
        if (dy < -40 && w.ground && this.jumpT <= 0) { b.A = true; this.jumpT = 0.8; }
      }
      if (w.hp < 30 && G.crates.length) { const c = G.crates[0]; mx = sign(c.x - w.x); }
      this.pad.set(mx, 0, b);
      this.pad.ctl.rx = rx; this.pad.ctl.ry = ry;
      return this.pad.ctl;
    }
    los(x0, y0, x1, y1) {
      const d = dist(x0, y0, x1, y1), n = Math.ceil(d / 3);
      for (let i = 1; i < n; i++) if (this.g.map.solid(lerp(x0, x1, i / n), lerp(y0, y1, i / n))) return false;
      return true;
    }
  }

  // ------------------------------------------------------------------
  class Game {
    constructor(env) {
      this.env = env; this.opts = env.opts;
      this.map = new Terrain(this.opts.theme);
      this.parts = new Particles();
      this.proj = []; this.beams = []; this.crates = []; this.msgs = [];
      this.time = 0; this.crateT = 6; this.over = false;
      const ctrls = env.players.map((p, i) => ({ dev: p.dev, human: true, name: p.name, color: p.color, pidx: i }));
      if (ctrls.length < 2) ctrls.push({ human: false, name: 'CPU', color: P_COLORS[2] });
      for (let i = 0; i < this.opts.bots; i++) ctrls.push({ human: false, name: 'BOT' + (i + 1), color: ['#7dff5a', '#c060ff'][i % 2] });
      this.worms = ctrls.map((c, i) => new Worm(this, i, c));
      this.bots = this.worms.filter((w) => !w.ctrl.human).map((w) => new Bot(this, w, this.opts.cpu));
      this.views = this.worms.filter((w) => w.ctrl.human);
      if (this.views.length === 1) this.views.push(this.worms[1]); // 1P: watch the CPU on the right too
      if (this.opts.mode === 'Tag') { this.it = pick(this.worms); this.feed(`${this.it.name} is IT!`, '#ffe25c'); }
      this.goal = this.opts.mode === 'Tag' ? 60 : this.opts.mode === 'King of the Hill' ? 60 : 0;
      if (this.opts.mode === 'King of the Hill') this.newHill();
      this.cams = this.views.map((w) => ({ x: w.x, y: w.y }));
      this.miniCanvas = makeCanvas(MW / 4, MH / 4);
      this.miniT = 0;
      this.shake = new Shake();
    }
    newHill() { const s = this.map.freeSpot(); this.map.carve(s.x, s.y, 22, true); this.hill = { x: s.x, y: s.y, r: 26, t: 25 }; }
    feed(str, col) { this.msgs.unshift({ str, col, t: 4 }); if (this.msgs.length > 4) this.msgs.pop(); }
    spawnProj(owner, x, y, a, spec) {
      const v = spec.v || 200;
      const p = Object.assign({}, spec, { owner, x, y, vx: Math.cos(a) * v + owner.vx * 0.3, vy: Math.sin(a) * v + owner.vy * 0.3, age: 0, dmgMul: owner.quad > 0 ? 2 : 1 });
      if (spec.up) { p.vx = rand(-1, 1) * v * 0.6; p.vy = -v * rand(0.6, 1); }
      this.proj.push(p);
      return p;
    }
    fire(w, spec) {
      const a = w.aimAngle, x = w.x + Math.cos(a) * 6, y = w.y - 1 + Math.sin(a) * 6;
      if (spec.beam) { this.beam(w, x, y, a, spec.beam); return; }
      spec.fire(w, a, (p) => this.spawnProj(w, x, y, p.a, p));
      w.vx -= Math.cos(a) * 8; w.vy -= Math.sin(a) * 8;
    }
    beam(w, x, y, a, b) {
      const M = this.map, dx = Math.cos(a), dy = Math.sin(a);
      let ex = x, ey = y;
      const hitSet = new Set();
      for (let i = 0; i < b.len; i++) {
        ex = x + dx * i; ey = y + dy * i;
        if (M.solid(ex, ey)) { if (b.dig) { M.carve(ex, ey, b.dig); if (i < b.len - 40) continue; } break; }
        for (const o of this.worms) {
          if (o === w || o.dead || hitSet.has(o)) continue;
          if (Math.abs(o.x - ex) < 3 && Math.abs(o.y - ey) < 5) { o.hurt(b.dmg * (w.quad > 0 ? 2 : 1), w, dx * (b.pierce ? 60 : 5), dy * 20); hitSet.add(o); this.parts.burst(ex, ey, 4, b.col, 60, 0.3, 1.5); }
        }
        if (hitSet.size && !b.pierce) break;
      }
      this.beams.push({ x0: x, y0: y, x1: ex, y1: ey, col: b.col, t: b.pierce ? 0.25 : 0.06, w: b.pierce ? 2 : 1 });
      this.parts.add(ex, ey, rand(-30, 30), rand(-30, 30), 0.2, b.col, 1.5);
      if (b.pierce) { Sound.zap(); this.shake.add(4, 0.2); } else if (Math.random() < 0.3) Sound.tone(1800, 'sawtooth', 0.03, 0.04, 900);
    }
    explode(x, y, r, dmg, owner, mul) {
      this.map.carve(x, y, r * 0.8);
      Sound.explode(Math.min(1, r / 30));
      this.parts.burst(x, y, Math.min(50, r * 2), ['#fff', '#ffe25c', '#ff9020', '#ff4020'], r * 6, 0.5, 2.5);
      this.parts.burst(x, y, Math.min(20, r), ['#555', '#777', '#999'], r * 3, 1.2, 3, { drag: 2, grav: -30 });
      for (const w of this.worms) {
        if (w.dead) continue;
        const d = dist(x, y, w.x, w.y);
        if (d < r * 1.3) {
          const f = 1 - d / (r * 1.3);
          const nx = (w.x - x) / (d || 1), ny = (w.y - y) / (d || 1) - 0.5;
          w.hurt(dmg * f * (mul || 1) * (w === owner ? 0.6 : 1), owner, nx * 260 * f, ny * 260 * f);
        }
      }
      for (const v of this.views) { const d = dist(x, y, v.x, v.y); if (d < 200) this.shake.add(r / 4 * (1 - d / 200), 0.3); }
      for (const c of this.crates) if (dist(x, y, c.x, c.y) < r) c.vy -= 120;
    }
    updateProj(dt) {
      const M = this.map;
      for (let i = this.proj.length - 1; i >= 0; i--) {
        const p = this.proj[i];
        p.age += dt; p.life -= dt;
        let dead = false;
        if (p.homing) {
          let t = null, bd = 1e9;
          for (const w of this.worms) if (w !== p.owner && !w.dead) { const d = dist(p.x, p.y, w.x, w.y); if (d < bd) { bd = d; t = w; } }
          if (t && p.age > 0.2) { const a = Math.atan2(p.vy, p.vx), want = Math.atan2(t.y - p.y, t.x - p.x); const na = a + clamp(angDiff(a, want), -p.homing * dt, p.homing * dt); const sp = Math.hypot(p.vx, p.vy); p.vx = Math.cos(na) * sp; p.vy = Math.sin(na) * sp; }
        }
        if (p.thrust) { const sp = Math.hypot(p.vx, p.vy) || 1; const ns = Math.min(380, sp + p.thrust * dt); p.vx *= ns / sp; p.vy *= ns / sp; }
        p.vy += GRAV * p.grav * dt;
        if (p.trail && Math.random() < 0.7) this.parts.add(p.x, p.y, rand(-10, 10), rand(-10, 10), 0.35, p.trail, 1.2);
        if (p.fire) this.parts.add(p.x, p.y, rand(-15, 15), rand(-30, 0), 0.2, pick(['#ff4', '#f80', '#f40']), 1.5);
        if (p.larpa && Math.random() < 0.25) this.proj.push({ owner: p.owner, x: p.x, y: p.y, vx: 0, vy: 0, grav: 0.3, bounce: -1, life: 0.6, hitWorm: true, dmg: 0, exp: { r: 5, dmg: 4 }, col: '#f8f', size: 1, age: 0, dmgMul: p.dmgMul });
        if (p.mine && p.stuck) {
          if (p.age > 1) for (const w of this.worms) if (!w.dead && dist(w.x, w.y, p.x, p.y) < 14) { p.life = 0; }
        } else {
          const n = Math.ceil(Math.max(Math.abs(p.vx), Math.abs(p.vy)) * dt / 1.5) || 1;
          for (let s = 0; s < n && !dead; s++) {
            const ox = p.x, oy = p.y;
            p.x += p.vx * dt / n; p.y += p.vy * dt / n;
            if (M.solid(p.x, p.y) || M.at(p.x, p.y) === LAVA) {
              if (p.dig) { M.carve(p.x, p.y, p.dig); if (p.age > 0.03 && Math.random() < 0.35) dead = true; continue; }
              if (p.pass) { p.vx *= 0.3; p.vy *= 0.3; p.x = ox; p.y = oy; continue; }
              if (p.dirtball) { M.addDirt(ox, oy, p.dirtball); dead = true; Sound.thud(); break; }
              if (p.mine) { p.x = ox; p.y = oy; p.stuck = true; p.vx = p.vy = 0; break; }
              if (p.hops !== undefined) { p.x = ox; p.y = oy; if (p.hops-- <= 0) { p.life = 0; break; } p.vy = -150; p.vx = sign(p.vx || 1) * 70; this.explode(p.x, p.y, 7, 6, p.owner, p.dmgMul); break; }
              if (p.bounce >= 0) {
                p.x = ox; p.y = oy;
                const hx = M.solid(p.x + p.vx * dt / n, oy), hy = M.solid(ox, p.y + p.vy * dt / n);
                if (hx || !hy) p.vx = -p.vx * p.bounce;
                if (hy || !hx) p.vy = -p.vy * p.bounce;
                if (p.bounce < 1) { p.vx *= 0.9; }
                if (Math.abs(p.vy) > 40 && p.size > 1 && !p.zimm) Sound.bounce(Math.abs(p.vy) / 30);
                if (p.zimm) Sound.tone(2000, 'square', 0.02, 0.02);
                break;
              }
              p.x = ox; p.y = oy; dead = true; break;
            }
            if (p.hitWorm && p.age > 0.04) {
              for (const w of this.worms) {
                if (w.dead || (w === p.owner && p.age < 0.25)) continue;
                if (Math.abs(w.x - p.x) < 3.5 && Math.abs(w.y - p.y) < 5) {
                  if (p.dmg) w.hurt(p.dmg * p.dmgMul, p.owner, p.vx * 0.06, p.vy * 0.06);
                  if (!p.pass || !p.fire) dead = true;
                  if (p.fire) { p.life = Math.min(p.life, 0.05); }
                  break;
                }
              }
            }
          }
        }
        if (p.life <= 0) dead = true;
        if (dead) {
          if (p.exp) this.explode(p.x, p.y, p.exp.r, p.exp.dmg, p.owner, p.dmgMul);
          if (p.kids) for (let k = 0; k < p.kids.n; k++) this.spawnProj(p.owner, p.x, p.y - 2, -Math.PI / 2 + rand(-1.3, 1.3), P(p.kids.spec));
          if (p.napalm) for (let k = 0; k < p.napalm; k++) this.proj.push(Object.assign(P({ v: 0, grav: 0.6, life: rand(1.5, 3), dmg: 1.5, col: '#ff6a00', size: 2, fire: true, pass: true }), { owner: p.owner, x: p.x, y: p.y - 2, vx: rand(-90, 90), vy: rand(-150, -20), age: 0.1, dmgMul: p.dmgMul }));
          this.proj.splice(i, 1);
        }
      }
    }
    updateCrates(dt) {
      this.crateT -= dt;
      if (this.crateT <= 0 && this.crates.length < 4) {
        this.crateT = rand(8, 14);
        const s = this.map.freeSpot();
        this.crates.push({ x: s.x, y: s.y, vy: 0, kind: pick(CRATES), t: 0 });
      }
      for (const c of this.crates) {
        c.t += dt;
        c.vy = Math.min(c.vy + GRAV * dt, 200);
        const ny = c.y + c.vy * dt;
        if (this.map.solid(c.x, ny + 4) || this.map.solid(c.x - 3, ny + 4) || this.map.solid(c.x + 3, ny + 4)) c.vy = 0; else c.y = ny;
        for (const w of this.worms) {
          if (w.dead || Math.abs(w.x - c.x) > 7 || Math.abs(w.y - c.y) > 8) continue;
          c.taken = true;
          const k = c.kind.k;
          if (k === 'health') { w.hp = Math.min(100, w.hp + 50); Sound.powerup(); }
          if (k === 'ammo') { for (const x of w.weps) { x.ammo = WEAPONS[x.id].clip; x.rl = 0; } Sound.coin(); }
          if (k === 'quad') { w.quad = 15; Sound.powerup(); }
          if (k === 'jet') { w.jet = 12; Sound.powerup(); }
          if (k === 'shield') { w.shield = 15; Sound.powerup(); }
          if (k === 'weapon') { const id = randi(0, WEAPONS.length - 1); w.weps[w.wi] = { id, ammo: WEAPONS[id].clip, cd: 0, rl: 0 }; Sound.coin(); }
          const label = { health: 'Health +50', ammo: 'Ammo refill', quad: 'QUAD DAMAGE', jet: 'JETPACK (hold ✕)', shield: 'SHIELD', weapon: 'New weapon: ' + WEAPONS[w.weps[w.wi].id].name }[k];
          this.feed(`${w.name}: ${label}`, c.kind.col);
          this.parts.burst(c.x, c.y, 16, c.kind.col, 80, 0.5, 2);
          break;
        }
      }
      this.crates = this.crates.filter((c) => !c.taken);
    }
    checkEnd() {
      if (this.over) return;
      const o = this.opts;
      let winner = null;
      if (o.mode === 'Deathmatch') {
        const alive = this.worms.filter((w) => !w.out);
        if (alive.length <= 1) winner = alive[0] || this.worms[0];
      } else {
        winner = this.worms.find((w) => w.score >= this.goal);
      }
      if (winner) {
        this.over = true;
        Sound.fanfare();
        const lines = this.worms.map((w) => `${w.name}: ${w.kills} kills, ${w.deaths} deaths${o.mode !== 'Deathmatch' ? ', ' + Math.floor(w.score) + 's' : ''}`);
        this.env.over({ title: winner.name + ' WINS!', color: winner.col, lines });
      }
    }
    update(dt) {
      this.time += dt;
      for (let i = 0; i < this.worms.length; i++) {
        const w = this.worms[i];
        let c;
        if (w.ctrl.human) c = w.ctrl.dev.ctl;
        else c = this.bots.find((b) => b.w === w).think(dt);
        if (!this.over) w.update(dt, c);
      }
      this.updateProj(dt);
      this.updateCrates(dt);
      for (const b of this.beams) b.t -= dt;
      this.beams = this.beams.filter((b) => b.t > 0);
      for (const m of this.msgs) m.t -= dt;
      this.msgs = this.msgs.filter((m) => m.t > 0);
      this.parts.update(dt);
      this.shake.update(dt);
      // mode scoring
      const o = this.opts;
      if (!this.over) {
        if (o.mode === 'Tag' && this.it && !this.it.dead) { this.it.score += dt; this.checkEnd(); }
        if (o.mode === 'King of the Hill') {
          const h = this.hill;
          h.t -= dt;
          const inside = this.worms.filter((w) => !w.dead && dist(w.x, w.y, h.x, h.y) < h.r);
          if (inside.length === 1) inside[0].score += dt;
          if (h.t <= 0) { this.newHill(); this.feed('The hill moved!', '#ffe25c'); Sound.bell(1); }
          this.checkEnd();
        }
      }
      // cameras
      this.views.forEach((w, i) => {
        const cam = this.cams[i];
        const tx = w.x + Math.cos(w.aimAngle) * 25, ty = w.y + Math.sin(w.aimAngle) * 15;
        cam.x = lerp(cam.x, tx, Math.min(1, dt * 6)); cam.y = lerp(cam.y, ty, Math.min(1, dt * 6));
      });
    }
    // ---------------- drawing ----------------
    drawView(g, vi, sx, sy, sw, sh) {
      const w = this.views[vi], cam = this.cams[vi];
      const vw = sw / SC, vh = sh / SC;
      let cx = clamp(cam.x - vw / 2, 0, MW - vw), cy = clamp(cam.y - vh / 2, 0, MH - vh);
      cx += this.shake.x / SC; cy += this.shake.y / SC;
      g.save();
      g.beginPath(); g.rect(sx, sy, sw, sh); g.clip();
      g.imageSmoothingEnabled = false;
      g.drawImage(this.map.canvas, Math.floor(cx), Math.floor(cy), Math.ceil(vw), Math.ceil(vh), sx, sy, Math.ceil(vw) * SC, Math.ceil(vh) * SC);
      g.translate(sx - Math.floor(cx) * SC, sy - Math.floor(cy) * SC);
      g.scale(SC, SC);
      // lava glow
      if (this.map.theme.lava) { g.fillStyle = `rgba(255,120,0,${0.05 + 0.03 * Math.sin(this.time * 3)})`; g.fillRect(cx, cy, vw, vh); }
      // hill
      if (this.hill) {
        const h = this.hill;
        g.strokeStyle = `rgba(255,226,92,${0.5 + 0.3 * Math.sin(this.time * 6)})`; g.lineWidth = 1;
        g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.stroke();
        g.fillStyle = 'rgba(255,226,92,0.08)'; g.fill();
      }
      for (const c of this.crates) {
        g.fillStyle = '#6b4a2a'; g.fillRect(c.x - 4, c.y - 4, 8, 8);
        g.fillStyle = c.kind.col; g.fillRect(c.x - 3, c.y - 3, 6, 6);
        g.fillStyle = '#fff'; g.font = 'bold 6px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c.kind.label, c.x, c.y + 0.5);
      }
      for (const p of this.proj) {
        g.fillStyle = p.mine ? (Math.floor(this.time * 4) % 2 ? '#f33' : '#600') : p.banana ? '#ff0' : p.col;
        const s = p.size;
        g.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
      for (const b of this.beams) {
        g.strokeStyle = b.col; g.globalAlpha = Math.min(1, b.t * 10); g.lineWidth = b.w;
        g.beginPath(); g.moveTo(b.x0, b.y0); g.lineTo(b.x1, b.y1); g.stroke();
        g.globalAlpha = 1;
      }
      for (const o of this.worms) this.drawWorm(g, o, o === w);
      this.parts.draw(g);
      g.restore();
      // view HUD
      this.drawHud(g, w, sx, sy, sw, sh);
    }
    drawWorm(g, w, mine) {
      if (w.dead) return;
      if (w.spawnT > 0 && Math.floor(this.time * 12) % 2) return;
      if (w.rope) {
        g.strokeStyle = '#ccc'; g.lineWidth = 0.6;
        g.beginPath(); g.moveTo(w.x, w.y - 1); g.lineTo(w.rope.x, w.rope.y); g.stroke();
        g.fillStyle = '#fff'; g.fillRect(w.rope.x - 1, w.rope.y - 1, 2, 2);
      }
      const f = w.face, bob = w.ground && Math.abs(w.vx) > 5 ? Math.floor(this.time * 10) % 2 : 0;
      const body = w.hurtT > 0 ? '#fff' : w.col;
      if (w.shield > 0) { g.strokeStyle = 'rgba(64,255,128,0.6)'; g.lineWidth = 0.7; g.beginPath(); g.arc(w.x, w.y, 7, 0, TAU); g.stroke(); }
      if (w.quad > 0) { g.fillStyle = 'rgba(160,64,255,0.35)'; g.beginPath(); g.arc(w.x, w.y, 6, 0, TAU); g.fill(); }
      g.fillStyle = shade(w.col, -0.4);
      g.fillRect(w.x - 3, w.y - 1 + bob, 6, 5);
      g.fillStyle = body;
      g.fillRect(w.x - 2.5, w.y - 4, 5, 7);
      g.fillRect(w.x - 3 + f * 1, w.y - 5, 4, 3);
      g.fillStyle = '#fff'; g.fillRect(w.x + f * 1.5 - 0.5, w.y - 4.5, 1.5, 1.5);
      g.fillStyle = '#000'; g.fillRect(w.x + f * 2, w.y - 4, 0.8, 0.8);
      // gun
      const a = w.aimAngle;
      g.strokeStyle = '#999'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(w.x, w.y - 1); g.lineTo(w.x + Math.cos(a) * 5, w.y - 1 + Math.sin(a) * 5); g.stroke();
      if (this.opts.mode === 'Tag' && this.it === w) { g.fillStyle = '#ffe25c'; g.font = 'bold 5px sans-serif'; g.textAlign = 'center'; g.fillText('IT', w.x, w.y - 10); }
      if (mine) {
        const cxh = w.x + Math.cos(a) * 22, cyh = w.y - 1 + Math.sin(a) * 22;
        g.strokeStyle = w.col; g.lineWidth = 0.6;
        g.beginPath(); g.moveTo(cxh - 2, cyh); g.lineTo(cxh + 2, cyh); g.moveTo(cxh, cyh - 2); g.lineTo(cxh, cyh + 2); g.stroke();
      } else {
        // health bar over others
        g.fillStyle = '#000'; g.fillRect(w.x - 5, w.y - 9, 10, 1.4);
        g.fillStyle = w.hp > 50 ? '#4f4' : w.hp > 25 ? '#fd4' : '#f44'; g.fillRect(w.x - 5, w.y - 9, 10 * clamp(w.hp / 100, 0, 1), 1.4);
      }
    }
    drawHud(g, w, sx, sy, sw, sh) {
      const y = sy + sh - 54;
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(sx, y, sw, 54);
      text(g, w.name, sx + 12, y + 16, 20, w.col, 'left', { head: true });
      // health
      g.fillStyle = '#300'; g.fillRect(sx + 70, y + 8, 200, 16);
      g.fillStyle = w.hp > 50 ? '#3e3' : w.hp > 25 ? '#ec3' : '#e33'; g.fillRect(sx + 70, y + 8, 200 * clamp(w.hp / 100, 0, 1), 16);
      text(g, Math.max(0, Math.ceil(w.hp)) + '', sx + 170, y + 16, 14, '#fff', 'center');
      const wep = w.weps[w.wi], spec = WEAPONS[wep.id];
      text(g, spec.name, sx + 12, y + 40, 18, '#fff');
      g.fillStyle = '#222'; g.fillRect(sx + 170, y + 34, 100, 10);
      if (wep.rl > 0) { g.fillStyle = '#f84'; g.fillRect(sx + 170, y + 34, 100 * (1 - wep.rl / spec.reload), 10); }
      else { g.fillStyle = '#ffe25c'; g.fillRect(sx + 170, y + 34, 100 * wep.ammo / spec.clip, 10); }
      // weapon list
      for (let i = 0; i < Math.min(w.weps.length, 20); i++) { g.fillStyle = i === w.wi ? '#fff' : '#555'; g.fillRect(sx + 280 + i * 9, y + 36, 6, 6); }
      const o = this.opts;
      const right = o.mode === 'Deathmatch' ? `Lives ${w.lives}   Kills ${w.kills}` : `${Math.floor(w.score)} / ${this.goal}s   Kills ${w.kills}`;
      text(g, right, sx + sw - 12, y + 16, 18, '#fff', 'right');
      const pw = [];
      if (w.quad > 0) pw.push('QUAD ' + Math.ceil(w.quad)); if (w.jet > 0) pw.push('JET ' + Math.ceil(w.jet)); if (w.shield > 0) pw.push('SHIELD ' + Math.ceil(w.shield));
      text(g, pw.join('  '), sx + sw - 12, y + 40, 16, '#c8f', 'right');
      if (w.dead && !w.out) text(g, 'Respawning ' + Math.ceil(w.respawnT), sx + sw / 2, sy + sh / 2, 34, '#fff', 'center', { head: true });
      if (w.out) text(g, 'OUT', sx + sw / 2, sy + sh / 2, 60, '#f55', 'center', { head: true });
    }
    drawMini(g) {
      this.miniT -= 1;
      const mc = this.miniCanvas, m = mc.getContext('2d');
      if (this.miniT <= 0) { this.miniT = 20; m.imageSmoothingEnabled = true; m.clearRect(0, 0, mc.width, mc.height); m.drawImage(this.map.canvas, 0, 0, mc.width, mc.height); }
      const x = W / 2 - mc.width / 2, y = 6;
      g.globalAlpha = 0.85;
      g.drawImage(mc, x, y);
      g.globalAlpha = 1;
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x, y, mc.width, mc.height);
      for (const w of this.worms) if (!w.dead) { g.fillStyle = w.col; g.fillRect(x + w.x / 4 - 3, y + w.y / 4 - 3, 6, 6); }
      for (const c of this.crates) { g.fillStyle = c.kind.col; g.fillRect(x + c.x / 4 - 2, y + c.y / 4 - 2, 4, 4); }
      if (this.hill) { g.strokeStyle = '#ffe25c'; g.beginPath(); g.arc(x + this.hill.x / 4, y + this.hill.y / 4, 6, 0, TAU); g.stroke(); }
    }
    draw(g) {
      this.map.flush();
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      const half = W / 2 - 3;
      this.drawView(g, 0, 0, 0, half, H);
      this.drawView(g, 1, W / 2 + 3, 0, half, H);
      g.fillStyle = '#111'; g.fillRect(half, 0, 6, H);
      this.drawMini(g);
      let y = 150;
      for (const m of this.msgs) { g.globalAlpha = Math.min(1, m.t); text(g, m.str, W / 2, y, 18, m.col, 'center'); y += 24; }
      g.globalAlpha = 1;
    }
  }

  Hub.register({
    id: 'burrow', title: 'Burrow Brawl', players: '1-2P + bots', color: '#3a2412', accent: '#ff9020',
    tagline: 'Real-time worm warfare in destructible dirt, with a ninja rope and 20 weapons.',
    desc: 'Dig, swing and blast through a fully destructible underground arena in split screen. Twin-stick aiming, a ninja rope, 20 weapons from shotguns to mini nukes, power-up crates, lava, and three modes: Deathmatch, Tag and King of the Hill.',
    options: [
      { key: 'mode', label: 'Mode', values: ['Deathmatch', 'Tag', 'King of the Hill'] },
      { key: 'lives', label: 'Lives', values: [3, 5, 10, 20], def: 1, when: (n, o) => o.mode === 'Deathmatch' },
      { key: 'theme', label: 'Map', values: ['Caverns', 'Glacier', 'Volcano'] },
      { key: 'weapons', label: 'Weapons', values: ['Random 5', 'All 20'] },
      { key: 'bots', label: 'Extra bots', values: [0, 1, 2] },
      { key: 'cpu', label: 'Bot skill', values: ['Easy', 'Normal', 'Hard'], def: 1 },
    ],
    help: [['LS', 'Walk; up/down aims (or rope length)'], ['RS', 'Aim directly'], ['R2', 'Fire'], ['A', 'Jump / let go of rope'], ['X', 'Ninja rope (also L1)'], ['B', 'Dig'], ['Y', 'Next weapon (also R1)'], ['L2', 'Previous weapon']],
    song: SONG,
    icon(g, w, h, t) {
      g.fillStyle = '#96603a'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2a180c';
      g.beginPath(); g.ellipse(w * 0.35, h * 0.55, 60, 34, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(w * 0.7, h * 0.4, 46, 28, 0, 0, TAU); g.fill();
      g.fillRect(w * 0.35, h * 0.45, w * 0.35, 20);
      const bx = w * 0.3, by = h * 0.6;
      g.fillStyle = '#2ad4ff'; g.fillRect(bx, by, 12, 18); g.fillStyle = '#fff'; g.fillRect(bx + 7, by + 3, 4, 4);
      g.strokeStyle = '#ccc'; g.lineWidth = 2; g.beginPath(); g.moveTo(bx + 6, by); g.lineTo(w * 0.6, h * 0.2); g.stroke();
      const ex = w * 0.72, ey = h * 0.45, r = 10 + 6 * Math.abs(Math.sin(t * 3));
      g.fillStyle = '#ffb020'; g.beginPath(); g.arc(ex, ey, r, 0, TAU); g.fill();
      g.fillStyle = '#fff6'; g.beginPath(); g.arc(ex, ey, r * 0.5, 0, TAU); g.fill();
    },
    create(env) { return new Game(env); },
  });
})();
