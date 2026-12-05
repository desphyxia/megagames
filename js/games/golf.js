'use strict';
// Mayhem Links: real-time PvP golf. Nobody waits for a turn: every golfer
// swings whenever their own ball has stopped. Steer shots in the air, knock
// rival balls off line, and grab item boxes (rockets, freeze rays, cup
// teleports...). Five procedurally built courses with hills, hazards,
// windmills, teleporters and geysers.
(() => {
  const PW = 1280, PH = 640, OY = 40, CS = 4, GW = PW / CS, GH = PH / CS, BR = 7;
  const T = { ROUGH: 0, FAIR: 1, GREEN: 2, SAND: 3, HAZ: 4, ICE: 5, TEE: 6 };
  const SURF = [
    { k: 2.2, c: 70, bz: 0.25, bh: 0.55 }, // rough
    { k: 1.0, c: 30, bz: 0.35, bh: 0.75 }, // fairway
    { k: 0.75, c: 24, bz: 0.3, bh: 0.7 }, // green
    { k: 6, c: 220, bz: 0, bh: 0.12 }, // sand
    { k: 1, c: 30, bz: 0, bh: 0 }, // hazard
    { k: 0.12, c: 6, bz: 0.4, bh: 0.95 }, // ice
    { k: 1.0, c: 30, bz: 0.35, bh: 0.75 }, // tee
  ];
  const CLUBS = [
    { n: 'Driver', v: 1090, loft: 16 * Math.PI / 180, len: 120 },
    { n: 'Iron', v: 700, loft: 28 * Math.PI / 180, len: 95 },
    { n: 'Wedge', v: 490, loft: 52 * Math.PI / 180, len: 70 },
    { n: 'Putter', v: 560, loft: 0, len: 60 },
  ];
  const THEMES = {
    Meadow: { c: ['#3f8a3a', '#5cb84e', '#7ad66a', '#e8d79a', '#2f7fd6', '#a8d8f0', '#6ac85a'], tree: 'oak', ponds: 2, river: 0.4, bunkers: 4, trees: 12, mill: 0.7, bump: 2, wind: 50, grav: 1, hills: 4 },
    Desert: { c: ['#d9b26a', '#8cbf50', '#9fd870', '#f2dfa8', '#3aa0c8', '#a8d8f0', '#8cbf50'], tree: 'cactus', ponds: 1, river: 0, bunkers: 6, trees: 10, mill: 0.2, bump: 1, boost: 2, wind: 70, grav: 1, hills: 5 },
    Glacier: { c: ['#e6eef8', '#a8d8f0', '#bfe8c0', '#ffffff', '#1a3a6a', '#9ad0f0', '#c8e0f0'], tree: 'pine', ponds: 1, river: 0.6, bunkers: 3, trees: 10, mill: 0.3, bump: 1, ice: true, wind: 60, grav: 1, hills: 4, roughK: 3.2 },
    Volcano: { c: ['#4a3a3a', '#6a7a4a', '#8aac5a', '#2a2222', '#ff5a1a', '#a8d8f0', '#7a8a5a'], tree: 'rock', ponds: 1, river: 0.8, bunkers: 3, trees: 9, mill: 0.2, bump: 3, boost: 1, geyser: 3, wind: 40, grav: 1, hills: 5, lava: true },
    Moon: { c: ['#7a7a86', '#9a9aa8', '#c0c0d0', '#5a5a66', '#08080c', '#a8d8f0', '#b0b0c0'], tree: 'antenna', ponds: 2, river: 0, bunkers: 3, trees: 6, mill: 0.3, bump: 4, tele: true, wind: 0, grav: 0.45, hills: 0, craters: 6 },
  };
  const ITEMS = {
    rocket: { n: 'ROCKET', c: '#ff7040', d: 'Next shot: +50% power, ignores wind' },
    magnet: { n: 'MAGNET', c: '#ff3060', d: 'Next shot curls toward the cup' },
    ghost: { n: 'GHOST', c: '#c0e0ff', d: 'Next shot floats over water and through trees' },
    freeze: { n: 'FREEZE', c: '#80e0ff', d: 'Rival balls frozen for 5s' },
    bomb: { n: 'BOMB', c: '#ffd020', d: 'Blast the ball closest to the cup' },
    mega: { n: 'MEGA CUP', c: '#7dff5a', d: 'The cup is huge for you for 12s' },
    shuffle: { n: 'CUP SHUFFLE', c: '#c040ff', d: 'Teleport the cup somewhere else' },
    quake: { n: 'QUAKE', c: '#c08040', d: 'Shake every rival ball' },
  };
  const CPU_NAMES = [['Bogey Bot', '#f0f0f0'], ['Captain Slice', '#ff6a3d'], ['Lady Birdie', '#c07aff'], ['Sir Shank', '#7dff5a']];
  const SONG = {
    bpm: 118,
    tracks: [
      { wave: 'triangle', vol: 0.09, notes: 'G4 . B4 . D5 . B4 . C5 . E5 . D5 - . . G4 . B4 . D5 . G5 . F#5 . E5 . D5 - . . E5 . C5 . A4 . C5 . D5 . B4 . G4 - . . A4 . C5 . F#5 . A5 . G5 - - - . . . .' },
      { wave: 'square', vol: 0.04, notes: 'G2 . D3 . G2 . D3 . C3 . G3 . G2 . D3 . G2 . D3 . G2 . D3 . D3 . A3 . D3 . A3 . C3 . G3 . C3 . G3 . G2 . D3 . G2 . D3 . D3 . A3 . D3 . F#3 . G2 . D3 . G2 . . .' },
      { wave: 'drum', vol: 0.07, notes: 'k . h . s . h . k k h . s . h h' },
    ],
  };

  // ---------------------------------------------------------------- course
  function distSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
    return [Math.hypot(px - ax - dx * t, py - ay - dy * t), t];
  }

  class Hole {
    constructor(themeName, seed, num) {
      const th = this.th = THEMES[themeName]; this.theme = themeName;
      const r = this.r = seeded(seed);
      this.num = num;
      const dir = num % 2 ? -1 : 1;
      const inset = r() < 0.3 ? r.range(300, 480) : r.range(80, 130);
      this.tee = { x: dir > 0 ? inset : PW - inset, y: r.range(140, 500) };
      this.cup = { x: dir > 0 ? PW - r.range(100, 170) : r.range(100, 170), y: r.range(120, 520) };
      this.cup0 = { x: this.cup.x, y: this.cup.y };
      const { tee, cup } = this;
      const c1 = { x: lerp(tee.x, cup.x, 0.33), y: clamp(lerp(tee.y, cup.y, 0.33) + r.range(-220, 220), 90, 550) };
      const c2 = { x: lerp(tee.x, cup.x, 0.66), y: clamp(lerp(tee.y, cup.y, 0.66) + r.range(-220, 220), 90, 550) };
      const path = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40, u = 1 - t;
        path.push({ x: u * u * u * tee.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * cup.x, y: u * u * u * tee.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * cup.y });
      }
      this.path = path;
      let plen = 0; for (let i = 1; i < path.length; i++) plen += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
      this.par = plen < 820 ? 3 : plen < 1130 ? 4 : 5;
      this.at = (t) => path[Math.round(clamp(t, 0, 1) * 40)];
      this.normalAt = (t) => { const i = clamp(Math.round(t * 40), 1, 39), a = path[i - 1], b = path[i + 1], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l }; };
      // hills
      this.bumps = [];
      for (let i = 0; i < th.hills; i++) this.bumps.push({ x: r.range(0, PW), y: r.range(0, PH), r: r.range(110, 240), a: r.range(-30, 30) });
      for (let i = 0; i < (th.craters || 0); i++) {
        const x = r.range(150, PW - 150), y = r.range(80, PH - 80), rr = r.range(50, 100);
        this.bumps.push({ x, y, r: rr, a: -30 }, { x, y, r: rr * 1.5, a: 18 });
      }
      this.bumps.push({ x: cup.x + r.range(-60, 60), y: cup.y + r.range(-60, 60), r: 120, a: r.range(-9, 9) });
      // surfaces
      const grid = this.grid = new Uint8Array(GW * GH);
      const fw = r.range(44, 66), greenR = r.range(70, 95), gw = [r.range(0.8, 1.2), r.range(0, TAU)];
      for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
        const x = gx * CS + 2, y = gy * CS + 2;
        let best = 1e9, bt = 0;
        for (let i = 1; i < path.length; i++) { const [d, t] = distSeg(x, y, path[i - 1].x, path[i - 1].y, path[i].x, path[i].y); if (d < best) { best = d; bt = (i - 1 + t) / 40; } }
        let tt = T.ROUGH;
        if (best < fw * (0.85 + 0.25 * Math.sin(bt * 17 + gw[1])) && bt > 0.04) tt = th.ice && bt < 0.8 ? T.ICE : T.FAIR;
        const dc = Math.hypot(x - cup.x, y - cup.y), ang = Math.atan2(y - cup.y, x - cup.x);
        if (dc < greenR * (1 + 0.15 * Math.sin(ang * 3 * gw[0] + gw[1]))) tt = T.GREEN;
        grid[gy * GW + gx] = tt;
      }
      const blob = (cx, cy, rad, type, keep) => {
        const parts = [[cx, cy, rad]];
        for (let i = 0; i < 3; i++) parts.push([cx + r.range(-rad, rad) * 0.7, cy + r.range(-rad, rad) * 0.7, rad * r.range(0.5, 0.85)]);
        for (const [bx, by, br] of parts) this.fillCircle(bx, by, br, type, keep);
      };
      // water / lava
      if (r() < th.river) {
        const rx = lerp(tee.x, cup.x, r.range(0.35, 0.6)), hw = r.range(18, 30), ph = r.range(0, TAU);
        for (let gy = 0; gy < GH; gy++) {
          const y = gy * CS, cx = rx + Math.sin(y / 90 + ph) * 40;
          for (let gx = Math.max(0, Math.floor((cx - hw) / CS)); gx <= Math.min(GW - 1, Math.floor((cx + hw) / CS)); gx++) grid[gy * GW + gx] = T.HAZ;
        }
      }
      for (let i = 0; i < th.ponds; i++) {
        const t = r.range(0.25, 0.7), p = this.at(t), n = this.normalAt(t), off = r() < 0.5 ? r.range(-30, 30) : r.pick([-1, 1]) * r.range(90, 160);
        blob(p.x + n.x * off, p.y + n.y * off, r.range(40, 75), T.HAZ, [T.GREEN]);
      }
      for (let i = 0; i < th.bunkers; i++) {
        if (i < 2) { const a = r.range(0, TAU); blob(cup.x + Math.cos(a) * (greenR + 18), cup.y + Math.sin(a) * (greenR + 18), r.range(22, 34), T.SAND, [T.HAZ]); }
        else { const t = r.range(0.4, 0.92), p = this.at(t), n = this.normalAt(t), off = r.pick([-1, 1]) * r.range(fw * 0.4, fw + 30); blob(p.x + n.x * off, p.y + n.y * off, r.range(24, 40), T.SAND, [T.HAZ, T.GREEN]); }
      }
      this.fillCircle(tee.x, tee.y, 30, T.TEE);
      this.fillCircle(cup.x, cup.y, 40, T.GREEN);
      this.greenR = greenR;
      // obstacles
      const ok = (x, y, rad, minPath) => {
        if (x < 30 || x > PW - 30 || y < 30 || y > PH - 30) return false;
        if (Math.hypot(x - tee.x, y - tee.y) < 70 + rad || Math.hypot(x - cup.x, y - cup.y) < greenR + rad) return false;
        if (this.typeAt(x, y) === T.HAZ) return false;
        if (minPath) for (const p of path) if (Math.hypot(p.x - x, p.y - y) < minPath) return false;
        return true;
      };
      this.trees = [];
      for (let i = 0, tries = 0; i < th.trees && tries < 400; tries++) {
        const t = r.range(0.1, 0.95), p = this.at(t), n = this.normalAt(t), off = r.pick([-1, 1]) * r.range(fw * 0.7, 260);
        const x = p.x + n.x * off + r.range(-30, 30), y = p.y + n.y * off + r.range(-30, 30), rad = r.range(14, 24);
        if (!ok(x, y, rad, fw * 0.55) || this.trees.some((tr) => Math.hypot(tr.x - x, tr.y - y) < tr.r + rad + 6)) continue;
        this.trees.push({ x, y, r: rad, h: th.tree === 'antenna' ? 90 : 70 });
        i++;
      }
      this.bumpers = [];
      for (let i = 0, tries = 0; i < th.bump && tries < 200; tries++) {
        const t = r.range(0.3, 0.85), p = this.at(t), n = this.normalAt(t), off = r.range(-fw, fw);
        const x = p.x + n.x * off, y = p.y + n.y * off;
        if (!ok(x, y, 20, 0) || this.trees.some((tr) => Math.hypot(tr.x - x, tr.y - y) < 60)) continue;
        this.bumpers.push({ x, y, r: 16, hit: 0 }); i++;
      }
      this.mills = [];
      if (r() < th.mill) {
        const t = r.range(0.45, 0.7), p = this.at(t);
        if (this.typeAt(p.x, p.y) !== T.HAZ) this.mills.push({ x: p.x, y: p.y, len: 62, ang: r.range(0, TAU), spd: r.pick([-1, 1]) * r.range(1, 1.6) });
      }
      this.teles = [];
      if (th.tele) {
        const a = this.at(r.range(0.25, 0.4)), na = this.normalAt(0.3), b = this.at(r.range(0.75, 0.85)), nb = this.normalAt(0.8);
        const s1 = r.pick([-1, 1]) * r.range(80, 140), s2 = r.pick([-1, 1]) * r.range(60, 120);
        const A = { x: clamp(a.x + na.x * s1, 40, PW - 40), y: clamp(a.y + na.y * s1, 40, PH - 40) }, B = { x: clamp(b.x + nb.x * s2, 40, PW - 40), y: clamp(b.y + nb.y * s2, 40, PH - 40) };
        this.fillCircle(A.x, A.y, 22, T.FAIR); this.fillCircle(B.x, B.y, 22, T.FAIR);
        this.teles.push({ a: A, b: B });
      }
      this.geysers = [];
      for (let i = 0; i < (th.geyser || 0); i++) {
        const p = this.at(r.range(0.25, 0.8)), n = this.normalAt(0.5), off = r.range(-40, 40);
        this.geysers.push({ x: p.x + n.x * off, y: p.y + n.y * off, ph: r.range(0, 4), on: false });
      }
      this.pads = [];
      for (let i = 0; i < (th.boost || 0); i++) {
        const t = r.range(0.2, 0.6), p = this.at(t), q = this.at(t + 0.03);
        if (this.typeAt(p.x, p.y) === T.HAZ) continue;
        this.pads.push({ x: p.x, y: p.y, ang: Math.atan2(q.y - p.y, q.x - p.x) });
      }
      this.items = [];
      for (let i = 0, tries = 0; i < 4 && tries < 200; tries++) {
        const t = r.range(0.15, 0.85), p = this.at(t), n = this.normalAt(t), off = r.range(-fw * 1.2, fw * 1.2);
        const x = p.x + n.x * off, y = p.y + n.y * off;
        if (!ok(x, y, 14, 0) || this.items.some((it) => Math.hypot(it.x - x, it.y - y) < 120)) continue;
        this.items.push({ x, y, t: 0 }); i++;
      }
      const wa = r.range(0, TAU), ws = th.wind * r.range(0, 1);
      this.wind = { x: Math.cos(wa) * ws, y: Math.sin(wa) * ws, s: ws };
      // slope field (gradient) on an 8px grid
      this.SG = 8; this.sgw = PW / 8; this.sgh = PH / 8;
      this.gx = new Float32Array(this.sgw * this.sgh); this.gy = new Float32Array(this.sgw * this.sgh);
      for (let j = 0; j < this.sgh; j++) for (let i = 0; i < this.sgw; i++) {
        const x = i * 8 + 4, y = j * 8 + 4;
        let gx = 0, gy = 0;
        for (const b of this.bumps) { const dx = x - b.x, dy = y - b.y, e = b.a * Math.exp(-(dx * dx + dy * dy) / (b.r * b.r)); gx += e * -2 * dx / (b.r * b.r); gy += e * -2 * dy / (b.r * b.r); }
        const flat = smooth(clamp((Math.hypot(x - tee.x, y - tee.y) - 40) / 60, 0, 1));
        this.gx[j * this.sgw + i] = gx * flat; this.gy[j * this.sgw + i] = gy * flat;
      }
      this.render();
    }
    fillCircle(cx, cy, rad, type, keep) {
      for (let gy = Math.max(0, Math.floor((cy - rad) / CS)); gy <= Math.min(GH - 1, Math.floor((cy + rad) / CS)); gy++) {
        for (let gx = Math.max(0, Math.floor((cx - rad) / CS)); gx <= Math.min(GW - 1, Math.floor((cx + rad) / CS)); gx++) {
          if (Math.hypot(gx * CS + 2 - cx, gy * CS + 2 - cy) > rad) continue;
          const i = gy * GW + gx;
          if (keep && keep.includes(this.grid[i])) continue;
          this.grid[i] = type;
        }
      }
    }
    typeAt(x, y) {
      const gx = clamp(Math.floor(x / CS), 0, GW - 1), gy = clamp(Math.floor(y / CS), 0, GH - 1);
      return this.grid[gy * GW + gx];
    }
    grad(x, y) {
      const i = clamp(Math.floor(x / 8), 0, this.sgw - 1), j = clamp(Math.floor(y / 8), 0, this.sgh - 1);
      return [this.gx[j * this.sgw + i], this.gy[j * this.sgw + i]];
    }
    render() {
      const c = makeCanvas(GW, GH), g = c.getContext('2d');
      const img = g.createImageData(GW, GH), d = img.data;
      const cols = this.th.c.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
      const r = seeded(this.num * 977 + 5);
      this.hazSpots = [];
      for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
        const t = this.grid[gy * GW + gx], [sx, sy] = this.grad(gx * CS, gy * CS);
        let f = 1 + clamp((-sx * 0.6 - sy * 0.8) * 2.2, -0.35, 0.35) + (r() - 0.5) * 0.06;
        if (t === T.FAIR || t === T.ICE) f *= Math.floor((gx + gy * 0.3) / 8) % 2 ? 1.05 : 0.96;
        if (t === T.GREEN) f *= Math.floor(gx / 5) % 2 ? 1.03 : 0.98;
        if (t === T.HAZ) { f = 1 + (r() - 0.5) * 0.1; if (r() < 0.02) this.hazSpots.push([gx * CS, gy * CS]); }
        const [cr, cg, cb] = cols[t], o = (gy * GW + gx) * 4;
        d[o] = clamp(cr * f, 0, 255); d[o + 1] = clamp(cg * f, 0, 255); d[o + 2] = clamp(cb * f, 0, 255); d[o + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      const big = makeCanvas(PW, PH), bg = big.getContext('2d');
      bg.imageSmoothingEnabled = true; bg.drawImage(c, 0, 0, PW, PH);
      bg.filter = 'blur(2.5px)'; bg.drawImage(c, 0, 0, PW, PH); bg.filter = 'none';
      // tee box markers
      bg.fillStyle = '#fff'; bg.beginPath(); bg.arc(this.tee.x - 14, this.tee.y, 4, 0, TAU); bg.arc(this.tee.x + 14, this.tee.y, 4, 0, TAU); bg.fill();
      this.img = big;
    }
    moveCup() {
      for (let k = 0; k < 60; k++) {
        const x = rand(120, PW - 120), y = rand(80, PH - 80);
        const t = this.typeAt(x, y);
        if (t === T.HAZ || t === T.SAND) continue;
        if (this.trees.some((tr) => Math.hypot(tr.x - x, tr.y - y) < 50)) continue;
        this.cup.x = x; this.cup.y = y; return;
      }
    }
  }

  // ---------------------------------------------------------------- physics
  // Shared by the real game and the shot previews / CPU planning.
  function stepBall(b, H, dt, time, ev) {
    const G = 900 * H.th.grav;
    if (b.z > 0 || b.vz > 0) {
      b.vz -= G * dt;
      if (!b.noWind) { b.vx += H.wind.x * dt; b.vy += H.wind.y * dt; }
      if (b.magnet) {
        const dx = H.cup.x - b.x, dy = H.cup.y - b.y, l = Math.hypot(dx, dy) || 1;
        if (l < 260) { b.vx += dx / l * 240 * dt; b.vy += dy / l * 240 * dt; }
      }
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.z <= 0) {
        b.z = 0;
        const t = H.typeAt(b.x, b.y);
        if (t === T.HAZ && !b.ghost) return 'haz';
        const s = SURF[t];
        if (b.vz < -70 && s.bz > 0) b.vz = -b.vz * s.bz; else b.vz = 0;
        b.vx *= s.bh; b.vy *= s.bh;
        if (ev) ev.bounce(b, t);
      }
    } else {
      const t = H.typeAt(b.x, b.y);
      if (t === T.HAZ && !b.ghost) return 'haz';
      const s = SURF[t];
      const k = t === T.ROUGH && H.th.roughK ? H.th.roughK : s.k;
      const [gx, gy] = H.grad(b.x, b.y);
      const ax = -gx * G * 0.35, ay = -gy * G * 0.35, slopeA = Math.hypot(ax, ay);
      b.vx += ax * dt; b.vy += ay * dt;
      for (const p of H.pads) if (Math.hypot(b.x - p.x, b.y - p.y) < 22) { b.vx += Math.cos(p.ang) * 1400 * dt; b.vy += Math.sin(p.ang) * 1400 * dt; }
      if (b.magnet) {
        const dx = H.cup.x - b.x, dy = H.cup.y - b.y, l = Math.hypot(dx, dy) || 1;
        if (l < 200) { b.vx += dx / l * 160 * dt; b.vy += dy / l * 160 * dt; }
      }
      let sp = Math.hypot(b.vx, b.vy);
      const ns = Math.max(0, sp * Math.exp(-k * dt) - s.c * dt);
      if (sp > 0) { b.vx *= ns / sp; b.vy *= ns / sp; }
      sp = ns;
      if (sp < 5 && slopeA < 60) { b.vx = 0; b.vy = 0; }
      b.x += b.vx * dt; b.y += b.vy * dt;
    }
    // bounds
    if (b.x < BR) { b.x = BR; b.vx = Math.abs(b.vx) * 0.6; } else if (b.x > PW - BR) { b.x = PW - BR; b.vx = -Math.abs(b.vx) * 0.6; }
    if (b.y < BR) { b.y = BR; b.vy = Math.abs(b.vy) * 0.6; } else if (b.y > PH - BR) { b.y = PH - BR; b.vy = -Math.abs(b.vy) * 0.6; }
    const bounceOff = (nx, ny, rest) => { const vn = b.vx * nx + b.vy * ny; if (vn < 0) { b.vx -= (1 + rest) * vn * nx; b.vy -= (1 + rest) * vn * ny; } };
    if (!b.ghost) for (const tr of H.trees) {
      if (b.z > tr.h) continue;
      const dx = b.x - tr.x, dy = b.y - tr.y, d = Math.hypot(dx, dy);
      if (d < tr.r + BR && d > 0) {
        const nx = dx / d, ny = dy / d; b.x = tr.x + nx * (tr.r + BR); b.y = tr.y + ny * (tr.r + BR);
        bounceOff(nx, ny, 0.45);
        if (b.z > 0) { b.vx *= 0.5; b.vy *= 0.5; }
        if (ev) ev.thud(b);
      }
    }
    if (b.z < 14) for (const bp of H.bumpers) {
      const dx = b.x - bp.x, dy = b.y - bp.y, d = Math.hypot(dx, dy);
      if (d < bp.r + BR && d > 0) {
        const nx = dx / d, ny = dy / d; b.x = bp.x + nx * (bp.r + BR); b.y = bp.y + ny * (bp.r + BR);
        bounceOff(nx, ny, 1);
        const sp = Math.hypot(b.vx, b.vy); if (sp < 380) { b.vx *= 380 / Math.max(1, sp); b.vy *= 380 / Math.max(1, sp); }
        if (ev) ev.bump(b, bp);
      }
    }
    if (b.z < 20) for (const m of H.mills) {
      const ang = m.ang + m.spd * time;
      for (const a of [ang, ang + Math.PI / 2]) {
        const ex = Math.cos(a) * m.len, ey = Math.sin(a) * m.len;
        const [d, t] = distSeg(b.x, b.y, m.x - ex, m.y - ey, m.x + ex, m.y + ey);
        if (d < BR + 4) {
          const px = m.x - ex + 2 * ex * t, py = m.y - ey + 2 * ey * t;
          let nx = b.x - px, ny = b.y - py; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
          b.x = px + nx * (BR + 4); b.y = py + ny * (BR + 4);
          bounceOff(nx, ny, 0.5);
          const arm = (t - 0.5) * 2 * m.len;
          b.vx += -Math.sin(a) * m.spd * arm * 0.9; b.vy += Math.cos(a) * m.spd * arm * 0.9;
          if (ev) ev.thud(b);
        }
      }
    }
    if (b.z < 2) {
      if (b.tpCD > 0) b.tpCD -= dt;
      for (const tp of H.teles) for (const [a, c] of [[tp.a, tp.b], [tp.b, tp.a]]) {
        if (b.tpCD <= 0 && Math.hypot(b.x - a.x, b.y - a.y) < 15) { b.x = c.x; b.y = c.y; b.tpCD = 1.2; if (ev) ev.tele(b); }
      }
      for (const gz of H.geysers) {
        if (gz.on && Math.hypot(b.x - gz.x, b.y - gz.y) < 22) { b.vz = 620; b.vx += rand(-120, 120); b.vy += rand(-120, 120); b.z = 1; if (ev) ev.geyser(b); }
      }
      const cr = b.cupR || 10, dc = Math.hypot(b.x - H.cup.x, b.y - H.cup.y);
      if (dc < cr) {
        const sp = Math.hypot(b.vx, b.vy);
        if (sp < (b.cupR ? 520 : 300)) return 'sunk';
        const a = rand(-0.5, 0.5), c = Math.cos(a), s = Math.sin(a);
        const vx = b.vx * c - b.vy * s, vy = b.vx * s + b.vy * c; b.vx = vx * 0.7; b.vy = vy * 0.7;
        if (ev) ev.lip(b);
      }
    }
    if (b.z === 0 && b.vz === 0 && b.vx === 0 && b.vy === 0) return 'stop';
    return null;
  }

  function launch(b, club, power, aim, H, mods) {
    const c = CLUBS[club];
    let v = c.v * power * Math.sqrt(H.th.grav);
    if (mods && mods.rocket) v *= 1.5;
    const h = Math.cos(c.loft), up = Math.sin(c.loft);
    b.vx = Math.cos(aim) * v * h; b.vy = Math.sin(aim) * v * h; b.vz = v * up; b.z = up > 0 ? 0.5 : 0;
  }
  function lieFactor(t, club) {
    if (club === 3) return 1;
    if (t === T.SAND) return club === 2 ? 0.85 : 0.55;
    if (t === T.ROUGH) return 0.85;
    return 1;
  }

  // ---------------------------------------------------------------- game
  class Game {
    constructor(env) {
      this.env = env; this.opts = env.opts;
      this.mode = this.opts.mode || 'Race';
      this.itemsOn = this.opts.items !== 'Off';
      this.nHoles = this.opts.holes || 6;
      const course = this.opts.course || 'Meadow';
      this.courseList = course === 'Grand Tour' ? Object.keys(THEMES) : [course];
      this.seed = randi(1, 99999);
      this.players = env.players.map((p, i) => this.newPlayer(`P${i + 1}`, p.color, p.dev, i));
      let cpus = this.opts.cpus === undefined ? 1 : this.opts.cpus;
      if (this.players.length === 1 && cpus === 0) cpus = 1;
      cpus = Math.min(cpus, 4 - this.players.length);
      const skill = { Casual: 0.35, Pro: 0.7, Ace: 0.95 }[this.opts.skill] || 0.7;
      for (let i = 0; i < cpus; i++) { const p = this.newPlayer(CPU_NAMES[i][0], CPU_NAMES[i][1], null, -1); p.skill = skill; this.players.push(p); }
      this.parts = new Particles(); this.shake = new Shake(); this.banner = new Banner();
      this.holeIdx = 0; this.time = 0;
      this.card = this.players.map(() => []);
      this.startHole();
    }
    newPlayer(name, color, dev, pidx) {
      return { name, color, dev, pidx, human: !!dev, ball: null, club: 0, aim: 0, charging: false, p: 0, pdir: 1, strokes: 0, total: 0, points: 0, item: null, mods: {}, frozenT: 0, megaT: 0, done: false, rank: 0, ai: null, flyT: 0, dropUsed: false, msg: null, msgT: 0 };
    }
    destroy() {}

    startHole() {
      const theme = this.courseList[this.holeIdx % this.courseList.length];
      this.hole = new Hole(theme, this.seed + this.holeIdx * 7919, this.holeIdx + 1);
      const H = this.hole;
      this.players.forEach((p, i) => {
        const a = (i / this.players.length) * TAU;
        p.ball = { x: H.tee.x + Math.cos(a) * 14, y: H.tee.y + Math.sin(a) * 14, z: 0, vx: 0, vy: 0, vz: 0, moving: false, owner: p, trail: [], tpCD: 0 };
        p.last = { x: p.ball.x, y: p.ball.y };
        p.strokes = 0; p.done = false; p.sunk = false; p.picked = false; p.rank = 0; p.charging = false; p.mods = {}; p.frozenT = 0; p.megaT = 0; p.item = null; p.ai = null;
        p.aim = Math.atan2(H.cup.y - p.ball.y, H.cup.x - p.ball.x);
        p.club = this.suggestClub(p);
      });
      this.sinkCount = 0; this.hurryT = 0; this.holeT = 0;
      this.state = 'intro'; this.stateT = 2.4;
      Sound.whistle(1);
    }

    suggestClub(p) {
      const H = this.hole, b = p.ball, d = Math.hypot(H.cup.x - b.x, H.cup.y - b.y) / Math.max(0.6, H.th.grav === 1 ? 1 : 1);
      const t = H.typeAt(b.x, b.y);
      if (t === T.GREEN || (d < 150 && t !== T.ROUGH && t !== T.SAND)) return 3;
      if (d < 260) return 2;
      if (d < 470) return 1;
      return 0;
    }

    update(dt) {
      this.time += dt;
      this.parts.update(dt); this.shake.update(dt); this.banner.update(dt);
      const H = this.hole;
      for (const gz of H.geysers) gz.on = (this.time + gz.ph) % 4 < 0.7;
      for (const it of H.items) if (it.t > 0) it.t -= dt;
      for (const bp of H.bumpers) if (bp.hit > 0) bp.hit -= dt;
      if (this.state === 'intro') { this.stateT -= dt; if (this.stateT <= 0) { this.state = 'play'; this.banner.show('TEE OFF!', '#fff', 1, 80); Sound.bell(1); } this.simBalls(dt); return; }
      if (this.state === 'scores') {
        this.stateT -= dt;
        const any = this.players.some((p) => p.human && p.dev.ctl.pressed.A);
        if (this.stateT <= 0 || (any && this.stateT < 3.5)) this.nextHole();
        return;
      }
      if (this.state === 'over') return;
      this.holeT += dt;
      for (const p of this.players) {
        if (p.frozenT > 0) p.frozenT -= dt;
        if (p.megaT > 0) p.megaT -= dt;
        if (p.msgT > 0) p.msgT -= dt;
        if (p.done) continue;
        if (p.human) this.humanInput(p, dt); else this.cpuInput(p, dt);
      }
      this.simBalls(dt);
      if (this.sinkCount > 0 && this.mode === 'Race') {
        this.hurryT += dt;
        if (this.hurryT > 20) this.endHole();
      }
      if (this.players.every((p) => p.done) || this.holeT > 180) this.endHole();
    }

    canSwing(p) { return !p.done && !p.ball.moving && p.frozenT <= 0 && this.state === 'play' && !p.ball.splash; }

    humanInput(p, dt) {
      const c = p.dev.ctl, b = p.ball;
      if (this.itemsOn && c.pressed.X && p.item) this.useItem(p);
      if (b.moving && b.z > 0) {
        // aftertouch: curve the shot sideways, or drop it dead
        if (Math.abs(c.mx) > 0.2 && p.flyT < 0.9) {
          p.flyT += dt;
          const sp = Math.hypot(b.vx, b.vy) || 1, nx = -b.vy / sp, ny = b.vx / sp;
          const side = c.mx * Math.sign(Math.cos(Math.atan2(b.vy, b.vx))) || c.mx;
          b.vx += nx * side * 260 * dt; b.vy += ny * side * 260 * dt;
        }
        if (c.pressed.B && !p.dropUsed) { p.dropUsed = true; b.vx *= 0.25; b.vy *= 0.25; b.vz = Math.min(b.vz, -150); Sound.whoosh(); this.say(p, 'DROP!'); }
        return;
      }
      if (!this.canSwing(p)) { p.charging = false; return; }
      // aim: left stick rotates, right stick points
      if (!p.charging) {
        if (Math.hypot(c.rx, c.ry) > 0.5) p.aim = Math.atan2(c.ry, c.rx);
        const sx = c.held.LEFT || c.held.RIGHT ? ((c.held.RIGHT ? 1 : 0) - (c.held.LEFT ? 1 : 0)) * 0.25 : c.sx;
        p.aim += sx * Math.abs(sx) * 2.6 * dt;
        if (c.held.UP || c.held.DOWN) p.aim += ((c.held.DOWN ? 1 : 0) - (c.held.UP ? 1 : 0)) * 0.12 * dt;
        if (c.pressed.L1) { p.club = (p.club + 3) % 4; Sound.blip(); }
        if (c.pressed.R1) { p.club = (p.club + 1) % 4; Sound.blip(); }
        if (c.pressed.Y) { p.aim = Math.atan2(this.hole.cup.y - b.y, this.hole.cup.x - b.x); p.club = this.suggestClub(p); Sound.blip(); }
      }
      if (c.pressed.A) { p.charging = true; p.p = 0; p.pdir = 1; }
      if (p.charging) {
        p.p += p.pdir * dt * 0.95;
        if (p.p >= 1) { p.p = 1; p.pdir = -1; }
        if (p.p <= 0 && p.pdir < 0) { p.charging = false; p.p = 0; }
        if (c.released.A || !c.held.A) { if (p.p > 0.02) this.swing(p, p.p); p.charging = false; }
        if (c.pressed.B) { p.charging = false; Sound.back(); }
      }
    }

    cpuInput(p, dt) {
      const b = p.ball;
      if (!this.canSwing(p)) { p.ai = null; p.charging = false; return; }
      if (!p.ai) {
        p.ai = { wait: rand(0.6, 1.6) * (1.4 - p.skill), cands: null, i: 0, best: null, bestS: 1e9 };
        const H = this.hole, base = Math.atan2(H.cup.y - b.y, H.cup.x - b.x);
        const c = [];
        const t = H.typeAt(b.x, b.y);
        const dist = Math.hypot(H.cup.x - b.x, H.cup.y - b.y);
        for (let club = 0; club < 4; club++) {
          if (club === 3 && (t === T.SAND || (dist > 380 && t !== T.GREEN))) continue;
          if (club === 0 && dist < 240) continue;
          if (club === 1 && dist < 110) continue;
          for (let da = -0.5; da <= 0.51; da += 0.1) for (let pw = 0.15; pw <= 1.001; pw += 0.1) c.push([club, base + da, pw]);
        }
        p.ai.cands = c;
      }
      const ai = p.ai;
      if (ai.i < ai.cands.length) {
        const H = this.hole;
        for (let n = 0; n < 14 && ai.i < ai.cands.length; n++, ai.i++) {
          const [club, aim, pw] = ai.cands[ai.i];
          const fine = !!ai.refined;
          const res = this.simulate(p, club, pw * lieFactor(H.typeAt(b.x, b.y), club), aim, p.skill > 0.6, fine ? 600 : 420, false, fine ? 2 : 1);
          let score = res.end === 'sunk' ? -500 : Math.hypot(res.x - H.cup.x, res.y - H.cup.y);
          if (res.end === 'haz') score += 600;
          const tt = H.typeAt(res.x, res.y);
          if (tt === T.SAND) score += 90; else if (tt === T.ROUGH) score += 30; else if (tt === T.GREEN) score -= 15;
          score += club === 3 ? 0 : 6;
          if (score < ai.bestS) { ai.bestS = score; ai.best = [club, aim, pw]; }
        }
        if (ai.i >= ai.cands.length && !ai.refined && ai.best) {
          // second pass: fine search around the best coarse shot
          ai.refined = true; ai.bestS = 1e9;
          const [cl, a0, p0] = ai.best;
          for (let da = -0.06; da <= 0.061; da += 0.03) for (let dp = -0.06; dp <= 0.061; dp += 0.03) ai.cands.push([cl, a0 + da, clamp(p0 + dp, 0.05, 1)]);
        }
        return;
      }
      ai.wait -= dt;
      if (ai.wait > 0 || !ai.best) return;
      if (this.itemsOn && p.item && ['rocket', 'magnet', 'ghost'].includes(p.item) && ai.bestS > 60) this.useItem(p);
      const err = (1 - p.skill) + 0.15;
      p.club = ai.best[0]; p.aim = ai.best[1] + rand(-1, 1) * err * 0.07;
      const target = clamp(ai.best[2] + rand(-1, 1) * err * 0.07, 0.05, 1);
      if (!p.charging) { p.charging = true; p.p = 0; }
      p.p += dt * 0.95;
      if (p.p >= target) { this.swing(p, target); p.charging = false; p.ai = null; }
    }

    simulate(p, club, power, aim, withWind, steps, firstLanding, sub) {
      sub = sub || 2;
      const H = this.hole, b0 = p.ball;
      const b = { x: b0.x, y: b0.y, z: 0, vx: 0, vy: 0, vz: 0, noWind: !withWind || !!p.mods.rocket, magnet: !!p.mods.magnet, ghost: !!p.mods.ghost, cupR: p.megaT > 0 ? 30 : 0, tpCD: 0 };
      launch(b, club, power, aim, H, p.mods);
      const pts = [];
      let end = null, landed = false;
      for (let i = 0; i < steps; i++) {
        const wasAir = b.z > 0;
        for (let k = 0; k < sub; k++) { end = stepBall(b, H, 1 / (60 * sub), this.time, null); if (end) break; }
        if (i % 3 === 0) pts.push([b.x, b.y, b.z]);
        if (end === 'stop' || end === 'haz' || end === 'sunk') break;
        if (firstLanding && wasAir && b.z === 0) { landed = true; break; }
      }
      return { x: b.x, y: b.y, end, pts, landed };
    }

    swing(p, power) {
      const H = this.hole, b = p.ball;
      const t = H.typeAt(b.x, b.y);
      let pw = power * lieFactor(t, p.club), aim = p.aim;
      let perfect = false;
      if (power > 0.93 && power <= 1 && p.club !== 3) { perfect = true; pw *= 1.05; }
      if (t === T.ROUGH && p.club !== 3) aim += rand(-0.04, 0.04);
      if (t === T.SAND && p.club !== 2) aim += rand(-0.08, 0.08);
      p.last = { x: b.x, y: b.y };
      b.noWind = !!p.mods.rocket; b.magnet = !!p.mods.magnet; b.ghost = !!p.mods.ghost;
      launch(b, p.club, pw, aim, H, p.mods);
      b.rocket = !!p.mods.rocket;
      p.mods = {};
      b.moving = true; p.flyT = 0; p.dropUsed = false;
      p.strokes++;
      Sound.kick(Math.min(1, pw + 0.2));
      if (perfect) { this.say(p, 'PERFECT!'); Sound.coin(); }
      if (p.human) this.env.rumble(p.pidx, 0.3 + pw * 0.4, 0.2, 90);
      if (this.mode === 'Strokes' && p.strokes >= 10 && !p.done) { /* last allowed stroke */ }
    }

    useItem(p) {
      const it = p.item; if (!it) return;
      p.item = null;
      const H = this.hole, rivals = this.players.filter((q) => q !== p && !q.done);
      Sound.powerup();
      this.say(p, ITEMS[it].n + '!');
      switch (it) {
        case 'rocket': case 'magnet': case 'ghost': p.mods[it] = true; break;
        case 'freeze': for (const q of rivals) { q.frozenT = 5; q.charging = false; q.ball.vx *= 0.1; q.ball.vy *= 0.1; } Sound.zap(); break;
        case 'bomb': {
          let tgt = null, bd = 1e9;
          for (const q of rivals) { const d = Math.hypot(q.ball.x - H.cup.x, q.ball.y - H.cup.y); if (d < bd) { bd = d; tgt = q; } }
          if (tgt) {
            const a = rand(0, TAU), b = tgt.ball;
            b.vx = Math.cos(a) * 420; b.vy = Math.sin(a) * 420; b.vz = 380; b.z = 1; b.moving = true;
            this.parts.burst(b.x, b.y + OY, 30, ['#ffd020', '#ff6020', '#fff'], 300, 0.6, 7);
            Sound.explode(0.8); this.shake.add(10, 0.3);
            if (tgt.human) this.env.rumble(tgt.pidx, 1, 1, 300);
          }
          break;
        }
        case 'mega': p.megaT = 12; break;
        case 'shuffle': {
          H.moveCup(); Sound.zap();
          this.parts.burst(H.cup.x, H.cup.y + OY, 30, ['#c040ff', '#fff'], 200, 0.7, 6);
          this.banner.show('THE CUP MOVED!', '#c040ff', 1.4, 64);
          break;
        }
        case 'quake':
          for (const q of rivals) { const b = q.ball; const a = rand(0, TAU); b.vx += Math.cos(a) * 260; b.vy += Math.sin(a) * 260; b.moving = true; }
          this.shake.add(14, 0.6); Sound.explode(0.6);
          break;
      }
    }

    say(p, msg) { p.msg = msg; p.msgT = 1.3; }

    simBalls(dt) {
      const H = this.hole, sub = 3, h = dt / sub;
      const ev = {
        bounce: (b, t) => { if (t === T.SAND) { Sound.thud(); this.parts.burst(b.x, b.y + OY, 8, '#f2dfa8', 80, 0.4, 4); } else Sound.bounce(Math.min(40, Math.abs(b.vz) / 20)); },
        thud: () => Sound.thud(),
        bump: (b, bp) => { bp.hit = 0.2; Sound.tone(880, 'square', 0.08, 0.08, 1320); },
        lip: () => Sound.tone(300, 'triangle', 0.1, 0.1, 200),
        tele: (b) => { Sound.zap(); this.parts.burst(b.x, b.y + OY, 14, '#9ff', 120, 0.4, 5); },
        geyser: (b) => { Sound.whoosh(); this.parts.burst(b.x, b.y + OY, 20, '#fff', 150, 0.6, 6); },
      };
      for (const p of this.players) {
        const b = p.ball;
        if (p.done) continue;
        if (b.splash) { b.splash -= dt; if (b.splash <= 0) { b.splash = 0; b.x = p.last.x; b.y = p.last.y; b.vx = b.vy = b.vz = 0; b.z = 0; b.moving = false; } continue; }
        if (!b.moving) continue;
        b.cupR = p.megaT > 0 ? 30 : 0;
        let res = null;
        for (let k = 0; k < sub; k++) {
          res = stepBall(b, H, h, this.time, ev);
          if (res === 'haz' || res === 'sunk') break;
        }
        if (b.z > 0 || Math.hypot(b.vx, b.vy) > 40) { b.trail.push([b.x, b.y, b.z]); if (b.trail.length > 16) b.trail.shift(); } else if (b.trail.length) b.trail.shift();
        if (b.rocket && b.z > 0) this.parts.add(b.x, b.y + OY - b.z * 0.6, rand(-20, 20), rand(-20, 20), 0.4, pick(['#ff7040', '#ffd020']), 5);
        if (res === 'haz') {
          b.splash = 1; b.moving = false; p.strokes++;
          const lava = H.th.lava;
          this.parts.burst(b.x, b.y + OY, 20, lava ? ['#ff5a1a', '#ffd020'] : ['#9fd4ff', '#fff'], 160, 0.6, 5);
          Sound.noiseHit(0.3, lava ? 600 : 1500, 0.4);
          this.say(p, lava ? 'TOASTED +1' : 'SPLASH +1');
          this.checkCap(p);
          if (p.human) this.env.rumble(p.pidx, 0.5, 0.5, 200);
        } else if (res === 'sunk') this.sink(p);
        else if (res === 'stop') { b.moving = false; b.rocket = false; b.magnet = false; b.ghost = false; if (this.state === 'play' && !p.done) { p.aim = Math.atan2(H.cup.y - b.y, H.cup.x - b.x); p.club = this.suggestClub(p); this.checkCap(p); } }
        // item boxes
        if (this.itemsOn && b.z < 30) for (const it of H.items) {
          if (it.t <= 0 && Math.hypot(b.x - it.x, b.y - it.y) < 20 && !p.item) {
            it.t = 8; const keys = Object.keys(ITEMS); p.item = keys[randi(0, keys.length - 1)];
            Sound.coin(); this.parts.burst(it.x, it.y + OY, 14, ['#fff', '#ffd020'], 140, 0.5, 5);
          }
        }
      }
      // ball vs ball on the ground
      const P = this.players;
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const a = P[i].ball, c = P[j].ball;
        if (P[i].done || P[j].done || a.z > 4 || c.z > 4 || a.splash || c.splash) continue;
        const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
        if (d > 0 && d < BR * 2) {
          const nx = dx / d, ny = dy / d, ov = BR * 2 - d;
          a.x -= nx * ov / 2; a.y -= ny * ov / 2; c.x += nx * ov / 2; c.y += ny * ov / 2;
          const rv = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
          if (rv > 0) {
            a.vx -= rv * nx * 0.95; a.vy -= rv * ny * 0.95; c.vx += rv * nx * 0.95; c.vy += rv * ny * 0.95;
            a.moving = c.moving = true;
            Sound.tone(1200, 'sine', 0.12, 0.05); this.parts.burst(a.x + nx * BR, a.y + ny * BR + OY, 6, '#fff', 100, 0.3, 3);
            if (rv > 200) { this.say(P[i], 'BONK!'); }
          }
        }
      }
    }

    checkCap(p) {
      const cap = this.mode === 'Strokes' ? 10 : 12;
      if (p.strokes >= cap && !p.done) { p.done = true; p.picked = true; p.strokes = cap; p.rank = 99; this.say(p, 'PICKED UP'); }
    }

    sink(p) {
      const H = this.hole;
      p.done = true; p.sunk = true; this.sinkCount++; p.rank = this.sinkCount;
      p.ball.moving = false; p.ball.vx = p.ball.vy = 0;
      const diff = p.strokes - H.par;
      const names = { '-3': 'ALBATROSS!', '-2': 'EAGLE!', '-1': 'BIRDIE!', 0: 'PAR', 1: 'BOGEY', 2: 'DOUBLE BOGEY' };
      const nm = p.strokes === 1 ? 'HOLE IN ONE!!' : (names[diff] || (diff > 0 ? `+${diff}` : 'WOW'));
      this.banner.show(`${p.name}: ${nm}`, p.color, 1.8, p.strokes === 1 ? 72 : 56);
      Sound.coin(); if (diff < 0) Sound.fanfare(); else Sound.bell(1);
      this.parts.burst(H.cup.x, H.cup.y + OY, diff < 0 ? 50 : 24, [p.color, '#fff', '#ffe040'], 260, 0.9, 6);
      if (p.human) this.env.rumble(p.pidx, 0.6, 0.6, 300);
      if (this.mode === 'Race' && this.sinkCount === 1) this.hurryT = 0;
    }

    endHole() {
      if (this.state !== 'play') return;
      const H = this.hole, n = this.players.length;
      // unfinished balls are ranked by distance to the cup
      const left = this.players.filter((p) => !p.sunk).sort((a, b) => Math.hypot(a.ball.x - H.cup.x, a.ball.y - H.cup.y) - Math.hypot(b.ball.x - H.cup.x, b.ball.y - H.cup.y));
      let r = this.players.filter((p) => p.sunk).length;
      for (const p of left) { p.rank = ++r; if (!p.done) p.strokes = Math.max(p.strokes + 2, H.par + 3); }
      const pts = [5, 3, 2, 1];
      this.players.forEach((p, i) => {
        const gain = this.mode === 'Race' ? (p.sunk ? pts[p.rank - 1] || 0 : Math.max(0, (pts[p.rank - 1] || 0) - 2)) : 0;
        p.points += gain; p.total += p.strokes;
        this.card[i].push({ s: p.strokes, pts: gain, par: H.par });
      });
      this.state = 'scores'; this.stateT = 6;
    }
    nextHole() {
      this.holeIdx++;
      if (this.holeIdx >= this.nHoles) return this.finish();
      this.startHole();
    }
    finish() {
      this.state = 'over';
      const order = this.standings();
      const w = order[0];
      Sound.cheer();
      const parT = this.card[0].reduce((a, c) => a + c.par, 0);
      this.env.over({
        title: `${w.name} WINS!`, color: w.color,
        lines: order.map((p, i) => `${i + 1}. ${p.name} — ${this.mode === 'Race' ? p.points + ' pts · ' : ''}${p.total} strokes (${p.total - parT >= 0 ? '+' : ''}${p.total - parT})`),
      });
    }
    standings() {
      return this.players.slice().sort((a, b) => this.mode === 'Race' ? (b.points - a.points) || (a.total - b.total) : (a.total - b.total));
    }

    // ------------------------------------------------------------ draw
    draw(g) {
      const H = this.hole;
      g.fillStyle = '#10141c'; g.fillRect(0, 0, W, H_);
      g.save();
      g.translate(this.shake.x, this.shake.y);
      g.drawImage(H.img, 0, OY);
      g.translate(0, OY);
      this.drawWorld(g);
      g.restore();
      this.parts.draw(g);
      this.drawHud(g);
      this.banner.draw(g, W / 2, H_ * 0.42);
      if (this.state === 'intro') {
        const a = clamp(this.stateT * 2, 0, 1);
        g.globalAlpha = a;
        panel(g, W / 2 - 300, H_ / 2 - 110, 600, 220);
        text(g, `HOLE ${this.holeIdx + 1}`, W / 2, H_ / 2 - 60, 64, '#fff', 'center', { head: true });
        text(g, `${this.hole.theme} · Par ${H.par}`, W / 2, H_ / 2, 34, '#9fe0ff', 'center');
        text(g, H.wind.s > 5 ? `Wind ${Math.round(H.wind.s / 7)} mph` : 'No wind', W / 2, H_ / 2 + 50, 26, '#ddd', 'center');
        g.globalAlpha = 1;
      }
      if (this.state === 'scores') this.drawCard(g);
    }

    drawWorld(g) {
      const H = this.hole, t = this.time;
      // hazard shimmer
      g.fillStyle = H.th.lava ? 'rgba(255,220,60,0.7)' : 'rgba(255,255,255,0.45)';
      for (const [x, y] of H.hazSpots) { const k = Math.sin(t * 3 + x * 0.05 + y * 0.03); if (k > 0.3) g.fillRect(x + Math.sin(t + y) * 3, y, 8 * k, 2); }
      // boost pads
      for (const p of H.pads) {
        g.save(); g.translate(p.x, p.y); g.rotate(p.ang);
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(0, 0, 22, 0, TAU); g.fill();
        for (let i = -1; i <= 1; i++) { g.fillStyle = (Math.floor(t * 8) + i) % 3 === 0 ? '#fff' : '#ffd020'; g.beginPath(); g.moveTo(i * 10 - 4, -10); g.lineTo(i * 10 + 6, 0); g.lineTo(i * 10 - 4, 10); g.lineTo(i * 10, 0); g.fill(); }
        g.restore();
      }
      // teleporters
      for (const tp of H.teles) for (const e of [tp.a, tp.b]) {
        g.strokeStyle = '#80ffff'; g.lineWidth = 3;
        for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(e.x, e.y, 6 + ((t * 20 + i * 6) % 16), 0, TAU); g.globalAlpha = 1 - ((t * 20 + i * 6) % 16) / 16; g.stroke(); }
        g.globalAlpha = 1; g.fillStyle = '#0a2a3a'; g.beginPath(); g.arc(e.x, e.y, 8, 0, TAU); g.fill();
      }
      // geysers
      for (const gz of H.geysers) {
        g.fillStyle = '#2a1a12'; g.beginPath(); g.ellipse(gz.x, gz.y, 16, 10, 0, 0, TAU); g.fill();
        g.fillStyle = gz.on ? '#ffffff' : ((this.time + gz.ph) % 4 > 3.2 ? '#ffb060' : '#5a3a2a'); g.beginPath(); g.ellipse(gz.x, gz.y, 8, 5, 0, 0, TAU); g.fill();
        if (gz.on) { g.globalAlpha = 0.6; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(gz.x, gz.y - 30, 12, 34, 0, 0, TAU); g.fill(); g.globalAlpha = 1; }
      }
      // cup
      const cupR = 10;
      g.fillStyle = '#111'; g.beginPath(); g.ellipse(H.cup.x, H.cup.y, cupR, cupR * 0.8, 0, 0, TAU); g.fill();
      for (const p of this.players) if (p.megaT > 0 && !p.done) { g.strokeStyle = p.color; g.lineWidth = 3; g.setLineDash([6, 6]); g.beginPath(); g.arc(H.cup.x, H.cup.y, 30, t * 2, t * 2 + TAU); g.stroke(); g.setLineDash([]); }
      // items
      if (this.itemsOn) for (const it of H.items) {
        if (it.t > 0) continue;
        const bob = Math.sin(t * 4 + it.x) * 3;
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(it.x, it.y + 8, 11, 5, 0, 0, TAU); g.fill();
        g.save(); g.translate(it.x, it.y - 6 + bob); g.rotate(Math.sin(t * 2) * 0.2);
        g.fillStyle = `hsl(${(t * 120 + it.x) % 360},90%,60%)`; rrect(g, -11, -11, 22, 22, 5); g.fill();
        g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
        text(g, '?', 0, 1, 18, '#fff', 'center', { head: true });
        g.restore();
      }
      // aim guides (under balls)
      for (const p of this.players) if (p.human && this.canSwing(p)) this.drawAim(g, p);
      // balls on the ground + shadows
      for (const p of this.players) {
        const b = p.ball; if (p.done) continue;
        if (b.splash) { g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; g.beginPath(); g.arc(b.x, b.y, 6 + (1 - b.splash) * 20, 0, TAU); g.stroke(); continue; }
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(b.x + b.z * 0.25, b.y + 3 + b.z * 0.15, BR * Math.max(0.5, 1 - b.z / 300), BR * 0.6, 0, 0, TAU); g.fill();
        if (b.z < 60) this.drawBall(g, p);
      }
      // obstacles
      for (const bp of H.bumpers) {
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(bp.x + 4, bp.y + 5, bp.r, 0, TAU); g.fill();
        g.fillStyle = bp.hit > 0 ? '#fff' : '#ff3070'; g.beginPath(); g.arc(bp.x, bp.y, bp.r, 0, TAU); g.fill();
        g.fillStyle = '#ffd0e0'; g.beginPath(); g.arc(bp.x, bp.y, bp.r * 0.5, 0, TAU); g.fill();
      }
      for (const m of H.mills) {
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.arc(m.x + 6, m.y + 8, 14, 0, TAU); g.fill();
        const ang = m.ang + m.spd * t;
        g.strokeStyle = '#7a4a2a'; g.lineWidth = 8; g.lineCap = 'round';
        for (const a of [ang, ang + Math.PI / 2]) { g.beginPath(); g.moveTo(m.x - Math.cos(a) * m.len, m.y - Math.sin(a) * m.len); g.lineTo(m.x + Math.cos(a) * m.len, m.y + Math.sin(a) * m.len); g.stroke(); }
        g.lineCap = 'butt';
        g.fillStyle = '#c03030'; g.beginPath(); g.arc(m.x, m.y, 13, 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(m.x, m.y, 5, 0, TAU); g.fill();
      }
      for (const tr of H.trees) this.drawTree(g, tr);
      // flag
      g.strokeStyle = '#ddd'; g.lineWidth = 3; g.beginPath(); g.moveTo(H.cup.x, H.cup.y); g.lineTo(H.cup.x, H.cup.y - 56); g.stroke();
      const wv = Math.sin(t * 6) * 3, wx = H.wind.s > 5 ? Math.sign(H.wind.x || 1) : 1;
      g.fillStyle = '#ff3030'; g.beginPath(); g.moveTo(H.cup.x, H.cup.y - 56); g.lineTo(H.cup.x + 30 * wx, H.cup.y - 48 + wv); g.lineTo(H.cup.x, H.cup.y - 40); g.fill();
      text(g, String(this.holeIdx + 1), H.cup.x + 11 * wx, H.cup.y - 48, 11, '#fff', 'center', { outline: false });
      // balls in the air (above everything)
      for (const p of this.players) { const b = p.ball; if (!p.done && !b.splash && b.z >= 60) this.drawBall(g, p); }
      // labels
      for (const p of this.players) {
        if (p.done) continue;
        const b = p.ball;
        if (p.frozenT > 0) { g.fillStyle = 'rgba(160,230,255,0.6)'; g.strokeStyle = '#fff'; g.lineWidth = 2; rrect(g, b.x - 13, b.y - 13, 26, 26, 4); g.fill(); g.stroke(); }
        const ly = b.y - b.z * 0.6 - 18;
        text(g, p.human ? p.name : p.name.split(' ')[0], b.x, ly, 14, p.color, 'center', { head: true });
        if (p.msgT > 0) text(g, p.msg, b.x, ly - 22 - (1.3 - p.msgT) * 20, 22, '#fff', 'center', { head: true });
        if (p.charging) this.drawMeter(g, p);
      }
    }

    drawBall(g, p) {
      const b = p.ball, y = b.y - b.z * 0.6, r = BR * (1 + b.z / 400);
      g.strokeStyle = p.color; g.globalAlpha = 0.5; g.lineWidth = 3;
      if (b.trail.length > 1) { g.beginPath(); b.trail.forEach(([x, yy, z], i) => { const Y = yy - z * 0.6; if (i) g.lineTo(x, Y); else g.moveTo(x, Y); }); g.stroke(); }
      g.globalAlpha = 1;
      g.fillStyle = '#fff'; g.beginPath(); g.arc(b.x, y, r, 0, TAU); g.fill();
      g.lineWidth = 3; g.strokeStyle = p.color; g.stroke();
      g.fillStyle = 'rgba(0,0,0,0.15)'; g.beginPath(); g.arc(b.x + 2, y + 2, r * 0.5, 0, TAU); g.fill();
      if (b.ghost) { g.globalAlpha = 0.4; g.fillStyle = '#c0e0ff'; g.beginPath(); g.arc(b.x, y, r * 2, 0, TAU); g.fill(); g.globalAlpha = 1; }
    }

    drawTree(g, tr) {
      const k = this.hole.th.tree;
      g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.ellipse(tr.x + 10, tr.y + 10, tr.r * 1.1, tr.r * 0.8, 0, 0, TAU); g.fill();
      if (k === 'oak' || k === 'pine') {
        const c = k === 'oak' ? ['#1e6a2a', '#2e8a3a', '#4aaa4a'] : ['#1e4a3a', '#2a6a4a', '#ffffff'];
        g.fillStyle = c[0]; g.beginPath(); g.arc(tr.x, tr.y, tr.r, 0, TAU); g.fill();
        g.fillStyle = c[1]; g.beginPath(); g.arc(tr.x - tr.r * 0.2, tr.y - tr.r * 0.2, tr.r * 0.75, 0, TAU); g.fill();
        g.fillStyle = c[2]; g.globalAlpha = k === 'pine' ? 0.8 : 0.6; g.beginPath(); g.arc(tr.x - tr.r * 0.35, tr.y - tr.r * 0.35, tr.r * 0.35, 0, TAU); g.fill(); g.globalAlpha = 1;
      } else if (k === 'cactus') {
        g.fillStyle = '#3a8a3a'; rrect(g, tr.x - 6, tr.y - tr.r * 1.6, 12, tr.r * 1.8, 6); g.fill();
        rrect(g, tr.x - 16, tr.y - tr.r, 8, tr.r * 0.8, 4); g.fill(); rrect(g, tr.x + 8, tr.y - tr.r * 1.2, 8, tr.r * 0.7, 4); g.fill();
        g.fillStyle = '#5aaa5a'; g.fillRect(tr.x - 2, tr.y - tr.r * 1.5, 3, tr.r * 1.6);
      } else if (k === 'rock') {
        g.fillStyle = '#2a2020'; g.beginPath(); g.arc(tr.x, tr.y, tr.r, 0, TAU); g.fill();
        g.fillStyle = '#4a3a36'; g.beginPath(); g.arc(tr.x - 3, tr.y - 4, tr.r * 0.7, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,90,26,0.6)'; g.fillRect(tr.x - tr.r * 0.5, tr.y, tr.r, 2);
      } else {
        g.fillStyle = '#9090a0'; g.beginPath(); g.arc(tr.x, tr.y, tr.r * 0.6, 0, TAU); g.fill();
        g.strokeStyle = '#c0c0d0'; g.lineWidth = 3; g.beginPath(); g.moveTo(tr.x, tr.y); g.lineTo(tr.x, tr.y - tr.r * 2); g.stroke();
        g.fillStyle = Math.floor(this.time * 2) % 2 ? '#ff3030' : '#601010'; g.beginPath(); g.arc(tr.x, tr.y - tr.r * 2, 4, 0, TAU); g.fill();
        g.strokeStyle = '#c0c0d0'; g.beginPath(); g.arc(tr.x, tr.y - tr.r * 1.3, tr.r * 0.6, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      }
    }

    drawAim(g, p) {
      const b = p.ball, c = CLUBS[p.club];
      const pw = p.charging ? Math.max(0.05, p.p) : 1;
      const easy = this.opts.guide !== 'Short';
      const sim = this.simulate(p, p.club, pw * lieFactor(this.hole.typeAt(b.x, b.y), p.club), p.aim, false, p.club === 3 ? (easy ? 160 : 40) : 400, p.club !== 3);
      g.fillStyle = p.color;
      sim.pts.forEach(([x, y, z], i) => { if (i % 2) return; g.globalAlpha = 0.85 - i / sim.pts.length * 0.6; g.beginPath(); g.arc(x, y - z * 0.6, 2.5, 0, TAU); g.fill(); });
      g.globalAlpha = 1;
      if (p.club !== 3 && sim.landed) {
        g.strokeStyle = p.color; g.lineWidth = 2;
        g.beginPath(); g.arc(sim.x, sim.y, 10, 0, TAU); g.stroke();
        g.beginPath(); g.moveTo(sim.x - 14, sim.y); g.lineTo(sim.x + 14, sim.y); g.moveTo(sim.x, sim.y - 14); g.lineTo(sim.x, sim.y + 14); g.stroke();
      }
      // arrow
      const ex = b.x + Math.cos(p.aim) * c.len, ey = b.y + Math.sin(p.aim) * c.len;
      g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(ex, ey); g.stroke();
      g.strokeStyle = p.color; g.lineWidth = 2; g.stroke();
      g.fillStyle = p.color; g.beginPath(); g.moveTo(ex + Math.cos(p.aim) * 10, ey + Math.sin(p.aim) * 10); g.lineTo(ex + Math.cos(p.aim + 2.5) * 10, ey + Math.sin(p.aim + 2.5) * 10); g.lineTo(ex + Math.cos(p.aim - 2.5) * 10, ey + Math.sin(p.aim - 2.5) * 10); g.fill();
      text(g, c.n.toUpperCase(), b.x, b.y + 26, 13, '#fff', 'center', { head: true });
    }

    drawMeter(g, p) {
      const b = p.ball, x = b.x + 22, y = b.y - 50, h = 70;
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x - 3, y - 3, 16, h + 6);
      g.fillStyle = '#7dff5a'; g.fillRect(x, y, 10, h * 0.07);
      const gr = g.createLinearGradient(0, y + h, 0, y); gr.addColorStop(0, '#40c0ff'); gr.addColorStop(0.7, '#ffe040'); gr.addColorStop(1, '#ff4040');
      g.fillStyle = gr; g.fillRect(x, y + h * (1 - p.p), 10, h * p.p);
      g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(x, y, 10, h);
    }

    drawHud(g) {
      const H = this.hole;
      g.fillStyle = 'rgba(8,10,24,0.92)'; g.fillRect(0, 0, W, OY); g.fillRect(0, OY + PH, W, H_ - OY - PH);
      text(g, `HOLE ${this.holeIdx + 1}/${this.nHoles}`, 16, OY / 2, 22, '#fff', 'left', { head: true });
      text(g, `PAR ${H.par}`, 190, OY / 2, 22, '#9fe0ff', 'left', { head: true });
      text(g, `${H.theme.toUpperCase()} · ${this.mode === 'Race' ? 'RACE TO THE CUP' : 'STROKE PLAY'}`, 300, OY / 2, 18, '#aab', 'left', { head: true });
      // wind
      const wx = W - 150;
      text(g, 'WIND', wx, OY / 2, 18, '#aab', 'right', { head: true });
      if (H.wind.s > 5) {
        const a = Math.atan2(H.wind.y, H.wind.x);
        g.save(); g.translate(wx + 30, OY / 2); g.rotate(a);
        g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(-14, 0); g.lineTo(14, 0); g.lineTo(7, -6); g.moveTo(14, 0); g.lineTo(7, 6); g.stroke();
        g.restore();
        text(g, `${Math.round(H.wind.s / 7)} mph`, wx + 52, OY / 2, 18, '#fff', 'left', { head: true });
      } else text(g, 'calm', wx + 20, OY / 2, 18, '#fff', 'left', { head: true });
      if (this.mode === 'Race' && this.sinkCount > 0 && this.state === 'play') text(g, `HURRY! ${Math.ceil(20 - this.hurryT)}`, W / 2 + 200, OY / 2, 22, '#ff6060', 'center', { head: true });
      // players
      const n = this.players.length, bw = W / n, by = OY + PH + (H_ - OY - PH) / 2;
      this.players.forEach((p, i) => {
        const x = i * bw + 16;
        g.fillStyle = p.color; g.beginPath(); g.arc(x + 8, by, 8, 0, TAU); g.fill();
        text(g, p.name, x + 24, by, 18, p.color, 'left', { head: true });
        const nw = g.measureText(p.name).width;
        const st = p.done ? (p.picked ? 'picked up' : `IN · ${p.strokes}`) : (n > 3 ? `${p.strokes}` : `strokes ${p.strokes}`);
        text(g, st, x + 36 + nw, by, 16, '#fff', 'left');
        const tot = this.mode === 'Race' ? `${p.points} pts` : `total ${p.total}`;
        text(g, tot, x + bw - 40, by, 16, '#ffe040', 'right', { head: true });
        if (p.item) { g.fillStyle = ITEMS[p.item].c; rrect(g, x + bw - 36, by - 11, 22, 22, 4); g.fill(); text(g, '□', x + bw - 25, by, 12, '#000', 'center', { outline: false }); }
      });
      // item hint for humans
      for (const p of this.players) if (p.human && p.item && !p.done) {
        const b = p.ball;
        text(g, `□ ${ITEMS[p.item].n}`, b.x, b.y + OY + 44, 13, ITEMS[p.item].c, 'center', { head: true });
      }
    }

    drawCard(g) {
      g.fillStyle = 'rgba(0,0,10,0.8)'; g.fillRect(0, 0, W, H_);
      text(g, 'SCORECARD', W / 2, 70, 54, '#ffe040', 'center', { head: true });
      const nh = this.nHoles, cw = Math.min(70, 760 / nh), x0 = 330, y0 = 140;
      text(g, 'HOLE', 80, y0, 20, '#aab', 'left', { head: true });
      text(g, 'PAR', 80, y0 + 36, 20, '#aab', 'left', { head: true });
      for (let h = 0; h < nh; h++) {
        text(g, String(h + 1), x0 + h * cw + cw / 2, y0, 22, '#fff', 'center', { head: true });
        const c = this.card[0][h];
        if (c) text(g, String(c.par), x0 + h * cw + cw / 2, y0 + 36, 20, '#9fe0ff', 'center');
      }
      text(g, this.mode === 'Race' ? 'PTS' : 'TOT', x0 + nh * cw + 50, y0, 22, '#ffe040', 'center', { head: true });
      this.players.forEach((p, i) => {
        const y = y0 + 90 + i * 60;
        panel(g, 60, y - 24, W - 120, 48, 'rgba(20,24,50,0.9)', p.color);
        text(g, p.name, 80, y, 22, p.color, 'left', { head: true });
        this.card[i].forEach((c, h) => {
          const col = c.s < c.par ? '#7dff5a' : c.s === c.par ? '#fff' : '#ff8080';
          text(g, String(c.s), x0 + h * cw + cw / 2, y, 24, col, 'center', { head: true });
          if (this.mode === 'Race' && c.pts) text(g, '+' + c.pts, x0 + h * cw + cw / 2 + 18, y - 14, 12, '#ffe040', 'center');
        });
        text(g, String(this.mode === 'Race' ? p.points : p.total), x0 + nh * cw + 50, y, 26, '#ffe040', 'center', { head: true });
      });
      text(g, this.holeIdx + 1 >= this.nHoles ? 'Final results next…' : 'Press ✕ for the next hole', W / 2, H_ - 50, 24, '#fff', 'center');
    }
  }
  const H_ = H;

  Hub.register({
    id: 'golf', title: 'Mayhem Links', players: '1-2P', color: '#1e5a2a', accent: '#b6ff7a',
    tagline: 'Real-time PvP golf: no turns, no waiting, lots of chaos.',
    desc: 'Everyone swings at the same time. Race to the cup or play stroke play across meadows, deserts, glaciers, volcanoes and the Moon. Curve your ball mid-flight, drop it dead on the green, knock rival balls off line, and grab item boxes for rockets, freeze rays, bombs, mega cups and cup teleports.',
    options: [
      { key: 'mode', label: 'Scoring', values: ['Race', 'Strokes'], labels: ['Race to the cup', 'Stroke play'] },
      { key: 'course', label: 'Course', values: Object.keys(THEMES).concat(['Grand Tour']) },
      { key: 'holes', label: 'Holes', values: [3, 6, 9], def: 1 },
      { key: 'cpus', label: 'CPU golfers', values: [1, 2, 3, 0] },
      { key: 'skill', label: 'CPU skill', values: ['Casual', 'Pro', 'Ace'], def: 1 },
      { key: 'items', label: 'Item boxes', values: ['On', 'Off'] },
      { key: 'guide', label: 'Putt guide', values: ['Long', 'Short'] },
    ],
    help: [['LS', 'Rotate aim (RS points directly)'], ['L1', 'Change club (R1 next)'], ['A', 'Hold to charge, release to swing (top = PERFECT)'], ['Y', 'Re-aim at the cup'], ['LS', 'In flight: curve the ball'], ['B', 'In flight: drop the ball dead'], ['X', 'Use item']],
    song: SONG,
    icon(g, w, h, t) {
      g.fillStyle = '#3f8a3a'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#7ad66a'; g.beginPath(); g.ellipse(w * 0.72, h * 0.5, w * 0.2, h * 0.3, 0, 0, TAU); g.fill();
      g.fillStyle = '#2f7fd6'; g.beginPath(); g.ellipse(w * 0.4, h * 0.65, w * 0.1, h * 0.15, 0, 0, TAU); g.fill();
      g.fillStyle = '#111'; g.beginPath(); g.arc(w * 0.75, h * 0.5, 5, 0, TAU); g.fill();
      g.strokeStyle = '#eee'; g.lineWidth = 2; g.beginPath(); g.moveTo(w * 0.75, h * 0.5); g.lineTo(w * 0.75, h * 0.2); g.stroke();
      g.fillStyle = '#f33'; g.beginPath(); g.moveTo(w * 0.75, h * 0.2); g.lineTo(w * 0.85, h * 0.25); g.lineTo(w * 0.75, h * 0.3); g.fill();
      const k = (t * 0.5) % 1, x = lerp(w * 0.1, w * 0.7, k), y = h * 0.6 - Math.sin(k * Math.PI) * h * 0.4;
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(x, h * 0.6, 5, 3, 0, 0, TAU); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill(); g.strokeStyle = '#2ad4ff'; g.stroke();
      const x2 = lerp(w * 0.2, w * 0.6, (k + 0.4) % 1);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x2, h * 0.35, 6, 0, TAU); g.fill(); g.strokeStyle = '#ffb020'; g.stroke();
    },
    create(env) { return new Game(env); },
  });
})();
