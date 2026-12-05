'use strict';
// Hyperglide: anti-gravity racing on a pseudo-3D track. Split screen for two,
// airbrakes, speed and weapon pads, barrel rolls off jumps, Overdrive rams and
// four modes: Race, Grand Prix, Combat and the endless Zone.
(() => {
  const SEG = 200, RW = 1100, DRAW = 150, DEPTH = 0.8, CURVE = 0.6, CENT = 0.42;
  const SHIP_W = 220, HALF = SHIP_W / RW / 2, G = 7000, K = 3;
  const mod = (a, b) => ((a % b) + b) % b;

  const CLASSES = { Spark: 15000, Nova: 17500, Hyper: 20500, Omega: 24000 };
  const SHIPS = [
    { name: 'Volt Rider', c: '#2ad4ff', t: '#0b3a66', spd: 3, acc: 4, hnd: 4, shd: 3 },
    { name: 'Ember Kestrel', c: '#ff7a20', t: '#3a1406', spd: 5, acc: 3, hnd: 2, shd: 4 },
    { name: 'Nightjar', c: '#9a6cff', t: '#1c0c44', spd: 4, acc: 3, hnd: 5, shd: 2 },
    { name: 'Coral Fang', c: '#ff4f7b', t: '#4a0a20', spd: 4, acc: 5, hnd: 3, shd: 2 },
    { name: 'Mint Arrow', c: '#3dffa0', t: '#0a3a24', spd: 3, acc: 3, hnd: 5, shd: 4 },
    { name: 'Goldline', c: '#ffd040', t: '#4a3400', spd: 5, acc: 2, hnd: 3, shd: 5 },
    { name: 'Frostbyte', c: '#d8f4ff', t: '#284a66', spd: 2, acc: 5, hnd: 4, shd: 4 },
    { name: 'Ruby Comet', c: '#e02040', t: '#2a0408', spd: 4, acc: 4, hnd: 4, shd: 3 },
  ];

  // Sections: [length, curve, hill (x100 units), tags]
  //   S speed pads, W weapon pads, P recharge strip, A arches, T tunnel, J jump
  const TRACKS = [
    {
      name: 'Neon Harbor',
      th: { sky: ['#06021a', '#2a0f5a', '#8a2a8a'], far: 'city', farC: '#1a0a3a', ground: ['#0c1030', '#0f1438'], road: ['#2a2a3c', '#262636'],
        rumble: ['#00e5ff', '#ff2bd6'], lane: 'rgba(120,240,255,0.5)', fog: '#3a1a5a', stars: true, scen: ['tower', 'tower', 'lamp', 'holo'] },
      layout: [[30, 0, 0, 'S'], [50, 2, 0], [30, 0, 8, 'W'], [60, 3, 0, 'A'], [40, 0, -8, 'S'], [50, 4, 0], [30, 0, 0, 'P'], [45, -2, 12],
        [25, 0, -12, 'T'], [60, 3, 0, 'W'], [40, 4, 0], [40, 0, 0, 'S'], [30, -2, 0]],
    },
    {
      name: 'Dune Spire',
      th: { sky: ['#ff8a40', '#ffb070', '#ffe0a0'], far: 'dunes', farC: '#c0703a', ground: ['#d8a060', '#cc9452'], road: ['#5a4a44', '#544540'],
        rumble: ['#ffffff', '#ff6020'], lane: 'rgba(255,240,200,0.6)', fog: '#ffd8a0', sun: '#fff0b0', scen: ['rock', 'spire', 'rock', 'obelisk'] },
      layout: [[30, 0, 0, 'S'], [40, 2, 0], [20, 0, 15, 'J'], [40, 0, 0, 'W'], [50, 4, 0], [40, 0, 10], [40, 3, -10, 'S'], [30, 0, 0, 'P'],
        [20, 0, 20, 'J'], [35, 0, 0], [60, -3, 5, 'A'], [40, 5, -5], [30, 0, 0, 'W'], [40, 2, 0], [30, 0, 0, 'S']],
    },
    {
      name: 'Glacier Run',
      th: { sky: ['#4aa8f0', '#8ad0ff', '#e0f4ff'], far: 'peaks', farC: '#8aa8c8', ground: ['#eef6ff', '#dde9f6'], road: ['#4a5a74', '#46566e'],
        rumble: ['#2a6aff', '#ffffff'], lane: 'rgba(255,255,255,0.7)', fog: '#e8f4ff', scen: ['pine', 'pine', 'crystal'] },
      layout: [[30, 0, 0, 'S'], [50, 2, 10], [40, 3, -10, 'T'], [30, 0, 0, 'W'], [60, -5, 0], [30, 0, 15, 'S'], [30, 0, -15], [50, 4, 0, 'A'],
        [30, 0, 0, 'P'], [50, 3, 20], [40, -2, -20, 'T'], [40, 0, 0, 'W'], [50, 5, 0], [30, 0, 0, 'S']],
    },
    {
      name: 'Orbital Ring',
      th: { sky: ['#000008', '#0a0420', '#2a0a4a'], far: 'space', farC: '#5a2a8a', ground: ['#05010f', '#0a0420'], road: ['#303058', '#2c2c50'],
        rumble: ['#c040ff', '#ffe040'], lane: 'rgba(255,230,80,0.5)', fog: '#1a0a3a', stars: true, grid: true, scen: ['pylon', 'pylon', 'sat'] },
      layout: [[40, 0, 0, 'S'], [80, 1.5, 30], [60, 1.5, -30, 'A'], [40, 0, 0, 'W'], [70, 3, 0, 'S'], [30, 0, 25, 'J'], [40, 0, -10], [60, -2.5, -15],
        [30, 0, 0, 'P'], [70, 2, 20, 'T'], [50, 3, -20, 'W'], [40, 0, 0, 'S']],
    },
    {
      name: 'Rift Jungle',
      th: { sky: ['#2a7a5a', '#6ac090', '#c8f0c0'], far: 'canopy', farC: '#1a5a3a', ground: ['#1f6a2a', '#1a5c24'], road: ['#4a4a46', '#444440'],
        rumble: ['#ffe020', '#202020'], lane: 'rgba(255,240,120,0.5)', fog: '#a0d8a8', scen: ['tree', 'tree', 'fern', 'ruin'] },
      layout: [[30, 0, 0, 'S'], [30, 5, 0], [20, -5, 0], [30, 0, 10, 'W'], [40, 6, -10], [30, 0, 0, 'T'], [35, 6, 0], [20, 0, 12, 'J'], [30, 0, -4],
        [40, 4, 0, 'S'], [30, 0, 0, 'P'], [30, -5, 8], [30, 5, -8, 'A'], [40, 3, 0, 'W'], [30, 0, 0]],
    },
  ];

  const WEAPONS = {
    rockets: { n: 'ROCKETS', c: '#ff7040', abs: 12 }, missile: { n: 'MISSILE', c: '#ff3040', abs: 15 }, mines: { n: 'MINES', c: '#ffd020', abs: 12 },
    plasma: { n: 'PLASMA', c: '#40c0ff', abs: 18 }, quake: { n: 'QUAKE', c: '#c08040', abs: 20 }, shield: { n: 'SHIELD', c: '#60ffe0', abs: 22 },
    turbo: { n: 'TURBO', c: '#40ff60', abs: 15 }, warp: { n: 'GRAV WARP', c: '#c040ff', abs: 18 }, leech: { n: 'LEECH', c: '#ff40a0', abs: 15 },
    hole: { n: 'SINGULARITY', c: '#8040ff', abs: 20 },
  };
  function weaponWeights(q) {
    return { rockets: 3, missile: 2 + 2 * q, mines: 3 - 2 * q, plasma: 1 + q, quake: 0.4 + 2 * q, shield: 2 - q, turbo: 1 + 2 * q, warp: 0.3 + 1.5 * q, leech: 1 + q, hole: 1.5 - 0.5 * q };
  }
  function pickWeighted(w) {
    let tot = 0; for (const k in w) tot += Math.max(0, w[k]);
    let r = Math.random() * tot;
    for (const k in w) { r -= Math.max(0, w[k]); if (r <= 0) return k; }
    return 'rockets';
  }

  const SONG = {
    bpm: 172,
    tracks: [
      { wave: 'sawtooth', vol: 0.03, notes: 'A4 . C5 . E5 . A5 . G5 . E5 . D5 . E5 . A4 . C5 . E5 . A5 . B5 . A5 . G5 . E5 . F4 . A4 . C5 . F5 . E5 . C5 . A4 . C5 . G4 . B4 . D5 . G5 . F#5 . D5 . B4 . D5 .' },
      { wave: 'square', vol: 0.06, notes: 'A2 A2 . A2 A3 . A2 . A2 A2 . A2 G2 . G2 . A2 A2 . A2 A3 . A2 . A2 A2 . A2 C3 . B2 . F2 F2 . F2 F3 . F2 . F2 F2 . F2 E2 . E2 . G2 G2 . G2 G3 . G2 . G2 G2 . G2 B2 . A2 .' },
      { wave: 'drum', vol: 0.12, notes: 'k . h . s . h k . k h . s . h h' },
    ],
  };

  // ---------------------------------------------------------------- track
  function buildTrack(def, mirror, combat) {
    const segs = [];
    const rng = seeded(def.name.length * 7919 + 13);
    let y = 0;
    const push = (curve, yy, tags, k, n) => {
      segs.push({ i: segs.length, curve: mirror ? -curve : curve, y1: y, y2: yy, tags, k, n, pads: [], spr: [], pit: false, arch: false, tunnel: false });
      y = yy;
    };
    for (const sec of def.layout) {
      const [n0, c, h] = sec, tags = sec[3] || '', n = n0 * K;
      const y0 = y, yE = y0 + h * 100, jump = tags.includes('J');
      for (let i = 0; i < n; i++) {
        const t = (i + 1) / n, e = i / n;
        const ce = c * (e < 0.2 ? smooth(e / 0.2) : e > 0.8 ? smooth((1 - e) / 0.2) : 1);
        const yy = jump ? y0 + (yE - y0) * t * t : y0 + (yE - y0) * smooth(t);
        push(ce, yy, tags, i, n);
      }
      if (jump) for (let i = 0; i < 8; i++) push(0, yE + (y0 - yE) * smooth((i + 1) / 8), '', i, 8);
    }
    const N = segs.length, endY = segs[N - 1].y2;
    for (const s of segs) { s.y1 -= endY * s.i / N; s.y2 -= endY * (s.i + 1) / N; }
    // features
    for (const s of segs) {
      const t = s.tags, abs = Math.abs(s.curve);
      if (t.includes('S') && s.k % 14 === 5) s.pads.push({ t: 'S', x: [-0.45, 0, 0.45][Math.floor(s.k / 14) % 3] });
      if (t.includes('W') && (s.k === Math.floor(s.n * 0.3) || s.k === Math.floor(s.n * 0.75))) for (const x of [-0.55, 0, 0.55]) s.pads.push({ t: 'W', x });
      if (!t && abs < 1 && s.i % 70 === 35 && s.i > 30) s.pads.push({ t: 'S', x: rng.range(-0.5, 0.5) });
      if (combat && !t.includes('W') && s.i % 90 === 60) for (const x of [-0.6, -0.2, 0.2, 0.6]) s.pads.push({ t: 'W', x });
      if (t.includes('P')) s.pit = true;
      if (t.includes('A') && s.k % 12 === 0) s.arch = true;
      if (t.includes('T')) { s.tunnel = true; if (s.k % 3 === 0) s.arch = true; }
      if (!s.tunnel && s.i % 4 === 0 && s.i > 4) {
        const side = (s.i / 4) % 2 ? 1 : -1;
        s.spr.push({ k: rng.pick(def.th.scen), x: side * rng.range(1.4, 3.2), v: rng.range(0.7, 1.3) });
        if (rng() < 0.35) s.spr.push({ k: rng.pick(def.th.scen), x: -side * rng.range(2.2, 4.5), v: rng.range(0.7, 1.3) });
      }
      if (abs > 2.5 && s.i % 10 === 0 && !s.tunnel) s.spr.push({ k: 'chev', x: -Math.sign(s.curve) * 1.18, v: Math.sign(s.curve) });
    }
    // minimap outline
    let ang = 0, px = 0, py = 0, csum = 0;
    for (const s of segs) csum += s.curve;
    const ka = Math.abs(csum) > 50 ? TAU / csum : 0.004;
    const pts = [];
    for (const s of segs) { pts.push([px, py]); ang += s.curve * ka; px += Math.cos(ang); py += Math.sin(ang); }
    const ex = px - pts[0][0], ey = py - pts[0][1];
    pts.forEach((p, i) => { p[0] -= ex * i / N; p[1] -= ey * i / N; });
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const sc = 1 / Math.max(x1 - x0, y1 - y0);
    for (const p of pts) { p[0] = (p[0] - (x0 + x1) / 2) * sc; p[1] = (p[1] - (y0 + y1) / 2) * sc; }
    return { segs, N, L: N * SEG, pts, def, th: def.th };
  }

  // Distant scenery strip, drawn once per track
  function farLayer(th, name) {
    const c = makeCanvas(2048, 260), g = c.getContext('2d');
    const r = seeded(name.length * 131 + 7);
    g.fillStyle = th.farC;
    if (th.far === 'city') {
      for (let x = 0; x < 2048;) {
        const w = r.range(40, 110), h = r.range(60, 240);
        g.fillStyle = th.farC; g.fillRect(x, 260 - h, w, h);
        g.fillStyle = r() < 0.5 ? 'rgba(0,229,255,0.5)' : 'rgba(255,43,214,0.5)';
        for (let k = 0; k < 10; k++) g.fillRect(x + r.range(4, w - 8), 260 - r.range(10, h - 10), 4, 3);
        x += w + r.range(0, 12);
      }
    } else if (th.far === 'dunes' || th.far === 'canopy') {
      for (let layer = 0; layer < 2; layer++) {
        g.fillStyle = layer ? th.farC : shade(th.farC, 0.25);
        g.beginPath(); g.moveTo(0, 260);
        for (let x = 0; x <= 2048; x += 16) {
          const k = x / 2048 * TAU;
          const yy = th.far === 'dunes' ? 150 + layer * 40 - 50 * Math.sin(k * 3 + layer) - 25 * Math.sin(k * 7)
            : 170 + layer * 30 - 22 * Math.abs(Math.sin(k * 23 + layer)) - 30 * Math.sin(k * 4);
          g.lineTo(x, yy);
        }
        g.lineTo(2048, 260); g.fill();
      }
    } else if (th.far === 'peaks') {
      for (let layer = 0; layer < 2; layer++) {
        for (let x = -100; x < 2148;) {
          const w = r.range(160, 340), h = r.range(100, 230) - layer * 50;
          g.fillStyle = layer ? th.farC : shade(th.farC, 0.3);
          g.beginPath(); g.moveTo(x, 260); g.lineTo(x + w / 2, 260 - h); g.lineTo(x + w, 260); g.fill();
          g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x + w / 2, 260 - h); g.lineTo(x + w / 2 - w * 0.12, 260 - h * 0.75); g.lineTo(x + w / 2 + w * 0.12, 260 - h * 0.75); g.fill();
          x += w * 0.6;
        }
      }
    } else if (th.far === 'space') {
      g.fillStyle = '#c070ff'; g.beginPath(); g.arc(1400, 120, 90, 0, TAU); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(1430, 110, 90, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,220,120,0.6)'; g.lineWidth = 6; g.beginPath(); g.ellipse(1400, 120, 160, 26, -0.2, 0, TAU); g.stroke();
      g.fillStyle = '#7ac0ff'; g.beginPath(); g.arc(400, 170, 30, 0, TAU); g.fill();
      for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(${r.int(100, 255)},60,200,0.08)`; g.beginPath(); g.arc(r.range(0, 2048), r.range(40, 220), r.range(80, 200), 0, TAU); g.fill(); }
    }
    return c;
  }

  // ---------------------------------------------------------------- art
  function drawShip(g, X, Y, ppu, def, o) {
    const w = SHIP_W * ppu;
    if (w < 3) return;
    g.globalAlpha = 0.35; g.fillStyle = '#000';
    g.beginPath(); g.ellipse(X, Y, w * 0.45, w * 0.07, 0, 0, TAU); g.fill(); g.globalAlpha = 1;
    g.save(); g.translate(X, Y - (o.h + 28) * ppu); g.rotate(o.bank + o.roll);
    if (o.flash) g.globalAlpha = 0.5;
    // fins
    g.fillStyle = def.t;
    g.beginPath(); g.moveTo(-w * 0.42, 0); g.lineTo(-w * 0.36, -w * 0.3); g.lineTo(-w * 0.28, -w * 0.3); g.lineTo(-w * 0.22, -w * 0.05); g.fill();
    g.beginPath(); g.moveTo(w * 0.42, 0); g.lineTo(w * 0.36, -w * 0.3); g.lineTo(w * 0.28, -w * 0.3); g.lineTo(w * 0.22, -w * 0.05); g.fill();
    // body
    g.fillStyle = def.c;
    g.beginPath(); g.moveTo(-w * 0.5, 0); g.lineTo(-w * 0.2, -w * 0.2); g.lineTo(w * 0.2, -w * 0.2); g.lineTo(w * 0.5, 0); g.lineTo(w * 0.32, w * 0.07); g.lineTo(-w * 0.32, w * 0.07); g.closePath(); g.fill();
    g.lineWidth = Math.max(1, w * 0.015); g.strokeStyle = def.t; g.stroke();
    g.fillStyle = def.t; g.fillRect(-w * 0.45, -w * 0.02, w * 0.9, w * 0.03);
    // canopy
    g.fillStyle = '#101830'; g.beginPath(); g.ellipse(0, -w * 0.18, w * 0.12, w * 0.06, 0, Math.PI, TAU); g.fill();
    g.fillStyle = 'rgba(160,220,255,0.6)'; g.beginPath(); g.ellipse(-w * 0.03, -w * 0.205, w * 0.05, w * 0.018, 0, 0, TAU); g.fill();
    // engines
    const hot = o.boost ? 1.7 : 1, fl = 0.85 + Math.random() * 0.3;
    for (const sx of [-0.17, 0.17]) {
      g.fillStyle = '#222'; g.beginPath(); g.arc(sx * w, w * 0.01, w * 0.065, 0, TAU); g.fill();
      g.fillStyle = o.od ? `hsl(${(o.t * 600) % 360},100%,60%)` : (o.boost ? '#9ff' : '#ffb040');
      g.beginPath(); g.arc(sx * w, w * 0.01, w * 0.045 * fl * hot, 0, TAU); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(sx * w, w * 0.01, w * 0.02 * fl * hot, 0, TAU); g.fill();
    }
    if (o.shield) {
      g.globalAlpha = 0.35 + 0.15 * Math.sin(o.t * 20); g.strokeStyle = '#80fff0'; g.lineWidth = Math.max(2, w * 0.03);
      g.fillStyle = 'rgba(100,255,230,0.15)'; g.beginPath(); g.ellipse(0, -w * 0.08, w * 0.6, w * 0.25, 0, 0, TAU); g.fill(); g.stroke();
    }
    if (o.tag && w > 40) { g.globalAlpha = 1; g.rotate(-(o.bank + o.roll)); text(g, o.tag, 0, -w * 0.42, Math.max(12, w * 0.14), o.tagC, 'center', { head: true }); }
    g.restore(); g.globalAlpha = 1;
  }

  function drawSprite(g, k, X, Y, p, v, t, W) {
    switch (k) {
      case 'tower': {
        const w = 520 * p * v, h = 2200 * p * v;
        g.fillStyle = '#151532'; g.fillRect(X - w / 2, Y - h, w, h);
        g.fillStyle = 'rgba(0,229,255,0.7)';
        if (w > 36) for (let yy = 0.1; yy < 0.95; yy += 0.12) for (let xx = 0.15; xx < 0.9; xx += 0.25) if ((yy * 37 + xx * 11 + v * 5) % 1 > 0.45) g.fillRect(X - w / 2 + xx * w, Y - h + yy * h, w * 0.12, h * 0.04);
        g.fillStyle = '#ff2bd6'; g.fillRect(X - w / 2, Y - h, w, Math.max(1, h * 0.015));
        break;
      }
      case 'lamp': {
        const h = 800 * p;
        g.fillStyle = '#556'; g.fillRect(X - 14 * p, Y - h, 28 * p, h);
        g.fillStyle = 'rgba(0,229,255,0.35)'; g.beginPath(); g.arc(X, Y - h, 110 * p, 0, TAU); g.fill();
        g.fillStyle = '#bff'; g.beginPath(); g.arc(X, Y - h, 40 * p, 0, TAU); g.fill();
        break;
      }
      case 'holo': {
        const h = 900 * p, w = 700 * p;
        g.fillStyle = '#333'; g.fillRect(X - 15 * p, Y - h, 30 * p, h);
        g.fillStyle = 'rgba(255,43,214,0.75)'; g.fillRect(X - w / 2, Y - h - 320 * p, w, 320 * p);
        if (w > 30) text(g, v > 1 ? 'HYPER' : 'GLIDE', X, Y - h - 160 * p, 150 * p, '#fff', 'center', { head: true, outline: false });
        break;
      }
      case 'rock': {
        const w = 700 * p * v, h = 420 * p * v;
        g.fillStyle = '#9a5a30'; g.beginPath(); g.moveTo(X - w / 2, Y); g.lineTo(X - w * 0.35, Y - h); g.lineTo(X + w * 0.1, Y - h * 1.1); g.lineTo(X + w / 2, Y - h * 0.4); g.lineTo(X + w / 2, Y); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(X, Y - h * 0.9, w * 0.5, h * 0.9);
        break;
      }
      case 'spire': case 'obelisk': {
        const w = (k === 'spire' ? 380 : 220) * p * v, h = (k === 'spire' ? 2400 : 1500) * p * v;
        g.fillStyle = k === 'spire' ? '#c07a40' : '#e0c890';
        g.beginPath(); g.moveTo(X - w / 2, Y); g.lineTo(X - w * 0.1, Y - h); g.lineTo(X + w * 0.1, Y - h); g.lineTo(X + w / 2, Y); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.moveTo(X, Y); g.lineTo(X + w * 0.1, Y - h); g.lineTo(X + w / 2, Y); g.fill();
        break;
      }
      case 'pine': {
        const w = 500 * p * v, h = 1300 * p * v;
        g.fillStyle = '#4a3020'; g.fillRect(X - w * 0.06, Y - h * 0.2, w * 0.12, h * 0.2);
        for (let i = 0; i < 3; i++) {
          const yb = Y - h * (0.15 + i * 0.25), ww = w * (1 - i * 0.25);
          g.fillStyle = '#1e5a3a'; g.beginPath(); g.moveTo(X - ww / 2, yb); g.lineTo(X, yb - h * 0.4); g.lineTo(X + ww / 2, yb); g.fill();
          g.fillStyle = '#fff'; g.beginPath(); g.moveTo(X - ww * 0.18, yb - h * 0.26); g.lineTo(X, yb - h * 0.4); g.lineTo(X + ww * 0.18, yb - h * 0.26); g.fill();
        }
        break;
      }
      case 'crystal': {
        const w = 420 * p * v, h = 900 * p * v;
        g.fillStyle = 'rgba(140,220,255,0.85)';
        g.beginPath(); g.moveTo(X - w / 2, Y); g.lineTo(X - w * 0.3, Y - h * 0.6); g.lineTo(X, Y - h); g.lineTo(X + w * 0.25, Y - h * 0.5); g.lineTo(X + w / 2, Y); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.moveTo(X - w * 0.1, Y); g.lineTo(X, Y - h); g.lineTo(X + w * 0.05, Y); g.fill();
        break;
      }
      case 'pylon': {
        const h = 1600 * p * v;
        g.fillStyle = '#2a2050'; g.fillRect(X - 40 * p, Y - h, 80 * p, h);
        g.fillStyle = `hsl(${280 + 40 * Math.sin(t * 3 + v * 9)},100%,65%)`;
        for (let i = 1; i < 6; i++) g.fillRect(X - 60 * p, Y - h * i / 6, 120 * p, Math.max(1, 20 * p));
        g.beginPath(); g.arc(X, Y - h, 70 * p, 0, TAU); g.fill();
        break;
      }
      case 'sat': {
        const yy = Y - 1200 * p * v - Math.sin(t + v * 10) * 100 * p, w = 300 * p;
        g.fillStyle = '#88a'; g.fillRect(X - w * 0.3, yy - w * 0.3, w * 0.6, w * 0.6);
        g.fillStyle = '#3a6aff'; g.fillRect(X - w * 1.4, yy - w * 0.2, w * 1, w * 0.4); g.fillRect(X + w * 0.4, yy - w * 0.2, w * 1, w * 0.4);
        break;
      }
      case 'tree': {
        const w = 900 * p * v, h = 1500 * p * v;
        g.fillStyle = '#5a3a20'; g.fillRect(X - w * 0.06, Y - h * 0.6, w * 0.12, h * 0.6);
        g.fillStyle = '#145a28';
        for (const [dx, dy, r] of [[-0.25, 0.65, 0.3], [0.25, 0.68, 0.28], [0, 0.85, 0.34]]) { g.beginPath(); g.arc(X + dx * w, Y - dy * h, r * w, 0, TAU); g.fill(); }
        g.fillStyle = 'rgba(120,220,120,0.25)'; g.beginPath(); g.arc(X - w * 0.1, Y - h * 0.9, w * 0.15, 0, TAU); g.fill();
        break;
      }
      case 'fern': {
        const w = 500 * p * v;
        g.strokeStyle = '#2a8a3a'; g.lineWidth = Math.max(1, 40 * p);
        for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + i * w * 0.15, Y - w * 0.6, X + i * w * 0.3, Y - w * 0.4); g.stroke(); }
        break;
      }
      case 'ruin': {
        const w = 600 * p * v, h = 700 * p * v;
        g.fillStyle = '#8a8a78'; g.fillRect(X - w / 2, Y - h, w * 0.3, h); g.fillRect(X + w * 0.2, Y - h * 0.7, w * 0.3, h * 0.7); g.fillRect(X - w / 2, Y - h, w * 0.9, h * 0.18);
        g.fillStyle = 'rgba(40,120,40,0.6)'; g.fillRect(X - w / 2, Y - h * 0.82, w * 0.3, h * 0.1);
        break;
      }
      case 'chev': {
        const s = 260 * p, h = 300 * p;
        g.fillStyle = '#333'; g.fillRect(X - 10 * p, Y - h, 20 * p, h);
        g.fillStyle = '#ffd020'; g.fillRect(X - s, Y - h - s * 0.9, s * 2, s * 0.9);
        g.fillStyle = '#111'; g.beginPath();
        const d = v, cy = Y - h - s * 0.45;
        for (let i = -1; i <= 1; i++) { const cx = X + i * s * 0.55; g.moveTo(cx - d * s * 0.2, cy - s * 0.3); g.lineTo(cx + d * s * 0.2, cy); g.lineTo(cx - d * s * 0.2, cy + s * 0.3); }
        g.lineWidth = Math.max(1, s * 0.12); g.strokeStyle = '#111'; g.stroke();
        break;
      }
      case 'arch': {
        const h = 900 * p, pw = 90 * p, x0 = X - W * 1.12, x1 = X + W * 1.12;
        g.fillStyle = v ? '#1a1a2a' : '#2a2a40';
        g.fillRect(x0 - pw, Y - h, pw, h); g.fillRect(x1, Y - h, pw, h); g.fillRect(x0 - pw, Y - h - pw, x1 - x0 + pw * 2, pw);
        g.fillStyle = v ? 'rgba(255,200,80,0.85)' : 'rgba(0,229,255,0.85)';
        g.fillRect(x0 - pw * 0.6, Y - h - pw * 0.6, x1 - x0 + pw * 1.2, Math.max(1, pw * 0.2));
        g.fillRect(x0 - pw * 0.55, Y - h, Math.max(1, pw * 0.15), h); g.fillRect(x1 + pw * 0.4, Y - h, Math.max(1, pw * 0.15), h);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- ships
  class Ship {
    constructor(def, idx, human) {
      this.def = def; this.idx = idx; this.human = human;
      this.topMul = 0.94 + def.spd * 0.02; this.accMul = 0.8 + def.acc * 0.08;
      this.steerRate = 1.45 + def.hnd * 0.09; this.dmgMul = 1.35 - def.shd * 0.1;
      this.ctl = { steer: 0, thrust: false, bl: false, br: false, fire: false, absorb: false, special: false, shiftL: false, shiftR: false };
      this.ai = { lane: rand(-0.25, 0.25), wT: rand(0.5, 2), skill: 0.75, padLove: rand(0.4, 1), wob: rand(0, TAU) };
      this.banner = new Banner();
      this.reset(0, 0);
    }
    reset(z, x) {
      Object.assign(this, {
        z, x, y: 0, vy: 0, lastTy: 0, air: false, airT: 0, speed: 0, energy: 100, weapon: null, rollW: 0,
        xv: 0, shiftCD: 0, wallCD: 0, padCD: 0, padT: 0, boostT: 0, shieldT: 0, od: 0, odT: 0, stallT: 0, stunT: 0,
        roll: 0, rollT: 0, rolled: false, bank: 0, hitT: 0, dead: false, out: false, respawnT: 0, flipT: 0, leechT: 0, leechTo: null,
        slip: 0, mineDrop: 0, mineT: 0, lap: 0, lapStart: 0, laps: [], best: 0, finished: false, finishT: 0, place: 1,
        kills: 0, deaths: 0, revT: 0, camX: x * RW * 0.85, camY: null, skyX: 0, shake: 0, zone: 1, alive: 0, autoT: 0, t: 0,
      });
    }
  }

  class Game {
    constructor(env) {
      this.env = env; this.opts = env.opts;
      this.mode = this.opts.mode || 'Race';
      this.gpIdx = 0; this.gpPts = null;
      this.top = CLASSES[this.opts.cls] || CLASSES.Nova;
      this.weaponsOn = this.mode === 'Combat' || (this.opts.weapons !== 'Off' && this.mode !== 'Zone');
      this.lapsN = this.opts.laps || 4;
      const P = env.players;
      const pick = [this.opts.ship1, this.opts.ship2].map((n) => SHIPS.findIndex((s) => s.name === n));
      if (pick[0] < 0) pick[0] = 0;
      if (pick[1] < 0 || pick[1] === pick[0]) pick[1] = (pick[0] + 3) % SHIPS.length;
      const cpuN = this.mode === 'Zone' ? 0 : Math.min(this.opts.cpus === undefined ? 7 : this.opts.cpus, 8 - P.length);
      this.ships = [];
      P.forEach((p, i) => { const s = new Ship(SHIPS[pick[i]], this.ships.length, p); s.dev = p.dev; s.pidx = i; s.pcolor = p.color; this.ships.push(s); });
      const rest = SHIPS.filter((d, i) => !pick.slice(0, P.length).includes(i));
      shuffle(rest);
      const skill = { Rookie: 0.35, Pro: 0.7, Elite: 1 }[this.opts.skill] || 0.7;
      for (let i = 0; i < cpuN; i++) { const s = new Ship(rest[i % rest.length], this.ships.length, null); s.ai.skill = clamp(skill + rand(-0.12, 0.08), 0.1, 1); this.ships.push(s); }
      this.humans = this.ships.filter((s) => s.human);
      this.trackOrder = this.mode === 'Grand Prix' ? TRACKS.map((t, i) => i) : [this.chooseTrack()];
      if (this.mode === 'Grand Prix') this.gpPts = this.ships.map(() => 0);
      this.engines = [];
      this.loadTrack(this.trackOrder[0]);
      this.best = +(localStorage.getItem('megagames.glide.zone') || 0);
    }
    chooseTrack() {
      const i = TRACKS.findIndex((t) => t.name === this.opts.track);
      return i >= 0 ? i : randi(0, TRACKS.length - 1);
    }
    destroy() { for (const e of this.engines) e.stop(); }
    onPause(p) { if (p) for (const e of this.engines) e.set(60, 0); }

    loadTrack(ti) {
      this.trk = buildTrack(TRACKS[ti], this.opts.mirror === 'On', this.mode === 'Combat');
      this.far = farLayer(this.trk.th, this.trk.def.name);
      this.L = this.trk.L; this.segs = this.trk.segs; this.N = this.trk.N;
      this.projs = []; this.mines = []; this.quakes = []; this.holes = []; this.parts = [];
      this.time = 0; this.raceT = 0; this.state = 'intro'; this.stateT = 2.6; this.finishOrder = [];
      this.combatT = 180; this.zoneT = 0; this.zone = 1;
      // grid: humans start mid-pack
      const order = this.ships.slice().sort((a, b) => (a.human ? 0.5 : Math.random()) - (b.human ? 0.5 : Math.random()));
      order.forEach((s, i) => {
        const row = Math.floor(i / 2), col = i % 2 ? 0.38 : -0.38;
        s.reset(-400 - row * 700, col);
        s.ai.lane = rand(-0.25, 0.25);
      });
      for (const s of this.ships) { const ty = this.trackY(s.z); s.y = ty; s.lastTy = ty; s.camY = null; }
      for (const e of this.engines) e.stop();
      this.engines = this.humans.map(() => Sound.loop('sawtooth'));
      this.updatePlaces();
    }

    segAt(z) { return this.segs[Math.floor(mod(z, this.L) / SEG) % this.N]; }
    trackY(z) {
      const p = mod(z, this.L), s = this.segs[Math.floor(p / SEG) % this.N], f = (p % SEG) / SEG;
      return lerp(s.y1, s.y2, f);
    }
    wrapD(d) { const L = this.L; return mod(d + L / 2, L) - L / 2; }

    // ------------------------------------------------------------ update
    update(dt) {
      this.time += dt;
      for (const s of this.ships) { s.banner.update(dt); s.t += dt; }
      if (this.state === 'intro') {
        this.stateT -= dt;
        if (this.stateT <= 0) { this.state = 'count'; this.stateT = 3.4; }
      } else if (this.state === 'count') {
        const before = Math.ceil(this.stateT - 0.4);
        this.stateT -= dt;
        const now = Math.ceil(this.stateT - 0.4);
        if (now !== before && now >= 1) Sound.blip(false);
        for (const s of this.humans) {
          const held = s.dev.ctl.held.A || this.opts.auto === 'On';
          s.revT = held ? s.revT + dt : 0;
        }
        if (this.stateT <= 0.4) this.go();
      } else if (this.state === 'race' || this.state === 'post') {
        this.raceT += dt;
        this.tick(dt);
        if (this.state === 'post') { this.stateT -= dt; if (this.stateT <= 0) this.finishRace(); }
      } else if (this.state === 'stand') {
        this.stateT -= dt;
        if (this.stateT <= 0 || (this.stateT < 4 && this.humans.some((h) => h.dev.ctl.pressed.A))) this.nextGP();
      } else if (this.state === 'over') {
        this.tick(dt);
      }
      this.updateEngines();
    }
    go() {
      this.state = 'race'; this.stateT = 0;
      Sound.bell(2);
      for (const s of this.ships) {
        if (s.human) {
          if (s.revT > 0 && s.revT < 0.55) { s.boostT = 1.6; s.speed = this.top * 0.4; s.banner.show('PERFECT LAUNCH!', '#7dff5a', 1.4, 56); Sound.powerup(); }
          else if (s.revT > 1.8) { s.stallT = 0.9; s.banner.show('ENGINE FLOOD', '#ff5050', 1.2, 56); }
        } else if (Math.random() < s.ai.skill * 0.6) { s.boostT = 1.2; s.speed = this.top * 0.3; }
      }
    }
    updateEngines() {
      this.humans.forEach((s, i) => {
        const e = this.engines[i]; if (!e) return;
        if (Hub.paused || this.state === 'stand' || s.dead) { e.set(60, 0); return; }
        const sp = s.speed / this.top;
        const rev = this.state === 'count' && (s.dev.ctl.held.A || this.opts.auto === 'On') ? 0.6 : 0;
        e.set(50 + Math.max(sp, rev) * 190 + (s.boostT > 0 ? 40 : 0), 0.035 + Math.max(sp, rev) * 0.03);
      });
    }

    tick(dt) {
      const ships = this.ships;
      if (this.mode === 'Zone' && this.state === 'race') {
        this.zoneT += dt;
        if (this.zoneT > 15) {
          this.zoneT = 0; this.zone++;
          for (const s of this.humans) if (!s.out) { s.zone = this.zone; s.banner.show('ZONE ' + this.zone, `hsl(${this.zone * 40},100%,65%)`, 1.2, 70); }
          Sound.zap();
        }
      }
      if (this.mode === 'Combat' && this.state === 'race') {
        this.combatT -= dt;
        if (this.combatT <= 0) { this.state = 'post'; this.stateT = 0.01; }
      }
      for (const s of ships) {
        if (s.dead) {
          s.respawnT -= dt;
          if (s.respawnT <= 0 && !s.out) this.respawn(s);
          continue;
        }
        if (s.out) continue;
        if (s.human && !s.finished && s.autoT <= 0 && this.state === 'race') this.humanCtl(s);
        else this.aiCtl(s, dt);
        this.physics(s, dt);
        this.useItems(s, dt);
      }
      this.collide();
      this.updateProjs(dt);
      this.updateParts(dt);
      this.updatePlaces();
      if (this.state === 'race') this.checkEnd();
    }

    humanCtl(s) {
      const c = s.dev.ctl, k = s.ctl;
      k.steer = c.mx; k.thrust = c.held.A || this.opts.auto === 'On';
      k.bl = !!c.held.L2; k.br = !!c.held.R2;
      k.fire = !!c.pressed.X; k.absorb = !!c.pressed.B; k.special = !!c.pressed.Y;
      k.shiftL = !!c.pressed.L1; k.shiftR = !!c.pressed.R1;
    }

    aiCtl(s, dt) {
      const k = s.ctl, ai = s.ai, segs = this.segs, N = this.N;
      const si = Math.floor(mod(s.z, this.L) / SEG);
      let sum = 0; for (let j = 6; j < 30; j++) sum += segs[(si + j) % N].curve;
      let target = clamp(sum / 24 * 0.13, -0.6, 0.6) + ai.lane + Math.sin(s.t * 0.4 + ai.wob) * 0.1;
      for (let j = 3; j < 24; j++) {
        const sg = segs[(si + j) % N]; let found = false;
        for (const p of sg.pads) {
          if ((p.t === 'S' && ai.padLove > 0.5) || (p.t === 'W' && !s.weapon && this.weaponsOn)) { if (Math.abs(p.x - s.x) < 0.9) { target = p.x; found = true; break; } }
        }
        if (found) break;
      }
      if (s.energy < 45) for (let j = 2; j < 40; j++) if (segs[(si + j) % N].pit) { target = -0.8; break; }
      for (const m of this.mines) { const d = this.wrapD(m.z - s.z); if (d > 0 && d < 3000 && Math.abs(m.x - target) < 0.2) target += m.x > s.x ? -0.3 : 0.3; }
      for (const h of this.holes) { const d = this.wrapD(h.z - s.z); if (d > -300 && d < 3500 && Math.abs(h.x - target) < 0.35) target += h.x > s.x ? -0.45 : 0.45; }
      for (const o of this.ships) {
        if (o === s || o.dead || o.out) continue;
        const d = this.wrapD(o.z - s.z);
        if (d > 0 && d < 1500 && Math.abs(o.x - target) < 0.22 && s.speed > o.speed) target += s.x > o.x ? 0.3 : -0.3;
      }
      target = clamp(target, -0.85, 0.85);
      const seg = segs[si], sp = s.speed / this.top;
      const need = (target - s.x) * 3.2 + (s.air ? 0 : seg.curve * sp * sp * CENT);
      k.steer = clamp(need / s.steerRate, -1, 1);
      k.br = need > s.steerRate * 1.05; k.bl = need < -s.steerRate * 1.05;
      k.thrust = true; k.fire = false; k.absorb = false; k.special = false; k.shiftL = k.shiftR = false;
      if (s.human) return; // autopilot drives but never fires
      ai.wT -= dt;
      if (s.weapon && ai.wT <= 0) {
        ai.wT = rand(0.3, 1.2) / (0.5 + ai.skill);
        const ahead = this.nearest(s, 1, 9000), behind = this.nearest(s, -1, 4000);
        const w = s.weapon;
        let use = false;
        if (s.energy < 30) { k.absorb = true; return; }
        if (w === 'rockets' || w === 'plasma') use = ahead && Math.abs(ahead.x - s.x) < 0.18 && this.wrapD(ahead.z - s.z) < 5000;
        else if (w === 'missile' || w === 'leech' || w === 'warp' || w === 'quake') use = !!ahead;
        else if (w === 'mines' || w === 'hole') use = !!behind || Math.random() < 0.15;
        else if (w === 'shield') use = s.energy < 70 || Math.random() < 0.1;
        else if (w === 'turbo') use = Math.abs(seg.curve) < 1;
        if (use) k.fire = true;
      }
      if (s.od >= 100 && !s.air && Math.random() < 0.02) k.special = true;
    }
    nearest(s, dir, range) {
      let best = null, bd = range;
      for (const o of this.ships) {
        if (o === s || o.dead || o.out) continue;
        const d = this.wrapD(o.z - s.z) * dir;
        if (d > 0 && d < bd) { bd = d; best = o; }
      }
      return best;
    }

    physics(s, dt) {
      const c = s.ctl, seg = this.segAt(s.z), z0 = s.z;
      let top = this.top * s.topMul;
      if (this.mode === 'Zone') top = this.top * (0.72 + 0.075 * this.zone);
      if (!s.human || s.finished) {
        const lead = Math.max(...this.humans.map((h) => h.z));
        const gap = this.humans.length ? s.z - lead : 0;
        top *= (0.88 + 0.1 * s.ai.skill) + (s.human ? 0 : clamp(-gap / 40000, -0.06, 0.06));
      }
      if (s.boostT > 0) top *= 1.3;
      if (s.padT > 0) top *= 1.16;
      if (s.odT > 0) top *= 1.3;
      if (s.slip > 0.5) top *= 1.06;
      if (s.stunT > 0) top *= 0.45;
      for (const key of ['boostT', 'padT', 'odT', 'stunT', 'shiftCD', 'wallCD', 'padCD', 'shieldT', 'stallT', 'hitT', 'flipT', 'autoT']) if (s[key] > 0) s[key] -= dt;
      if (c.thrust && s.stallT <= 0) {
        if (s.speed < top) s.speed += this.top * 0.42 * s.accMul * dt * (1 - 0.65 * s.speed / top);
        else s.speed -= (s.speed - top) * 1.2 * dt;
      } else s.speed = Math.max(0, s.speed - this.top * 0.22 * dt);
      if (c.bl || c.br) s.speed -= s.speed * (c.bl && c.br ? 0.6 : 0.14) * dt;
      const sp = s.speed / this.top;
      let turn = c.steer * s.steerRate * Math.min(1, 0.3 + sp);
      if (c.bl) turn -= 1.35 * Math.min(1, sp + 0.2);
      if (c.br) turn += 1.35 * Math.min(1, sp + 0.2);
      if (s.flipT > 0 && !s.human) turn += Math.sin(s.t * 9) * 1.2;
      if (s.air) turn *= 0.4;
      if (c.shiftL && s.shiftCD <= 0) { s.xv = -2.6; s.shiftCD = 0.6; Sound.whoosh(); }
      if (c.shiftR && s.shiftCD <= 0) { s.xv = 2.6; s.shiftCD = 0.6; Sound.whoosh(); }
      s.x += (turn + s.xv) * dt;
      s.xv *= Math.exp(-9 * dt);
      if (!s.air) s.x -= seg.curve * sp * sp * CENT * dt;
      s.bank = approach(s.bank, clamp(turn * 0.12, -0.3, 0.3), dt * 1.5);
      // walls
      const lim = 1 - HALF * 0.7;
      if (Math.abs(s.x) > lim) {
        const side = Math.sign(s.x);
        s.x = side * lim;
        s.speed -= s.speed * 0.6 * dt;
        if (s.wallCD <= 0) {
          s.wallCD = 0.3; s.speed *= 0.88; s.xv = -side * 0.8;
          this.hurt(s, this.mode === 'Zone' ? 7 + sp * 6 : 2 + sp * 4, null, 'wall');
          this.spark(s.z + 100, s.x + side * HALF, 40, '#ffe080', 12);
          Sound.hit(0.4); if (s.human) this.env.rumble(s.pidx, 0.5, 0.5, 120);
          s.shake = Math.max(s.shake, 6);
        } else if (Math.random() < 0.5) this.spark(s.z + 100, s.x + side * HALF, 40, '#ffe080', 2);
      }
      // vertical
      s.z += s.speed * dt;
      const ty = this.trackY(s.z);
      s.vy -= G * dt; s.y += s.vy * dt;
      if (s.y <= ty) {
        if (s.air && s.airT > 0.3) this.land(s);
        s.y = ty; s.vy = clamp((ty - s.lastTy) / dt, -8000, 8000);
        s.air = false; s.airT = 0;
      } else if (s.y > ty + 6) { s.air = true; s.airT += dt; }
      s.lastTy = ty;
      if (s.rollT > 0) { s.rollT -= dt; s.roll = (1 - s.rollT / 0.6) * TAU; if (s.rollT <= 0) { s.roll = 0; s.rolled = true; } }
      if (c.special) {
        if (s.air && s.airT > 0.12 && s.rollT <= 0 && !s.rolled && s.energy > 12) { s.rollT = 0.6; s.energy -= 8; Sound.whoosh(); }
        else if (!s.air && s.od >= 100) { s.od = 0; s.odT = 4; s.banner.show('OVERDRIVE!', '#ff40ff', 1.2, 64); Sound.powerup(); if (s.human) this.env.rumble(s.pidx, 0.7, 0.7, 300); }
      }
      // pads and recharge
      const a = Math.floor(z0 / SEG), b = Math.floor(s.z / SEG);
      for (let i = a; i <= b; i++) {
        const sg = this.segs[mod(i, this.N)];
        if (s.air) break;
        for (const p of sg.pads) {
          if (Math.abs(p.x - s.x) > 0.16) continue;
          if (p.t === 'S' && s.padCD <= 0) {
            s.padT = 1.3; s.padCD = 0.25; s.speed += this.top * 0.12; s.od = Math.min(100, s.od + 6);
            if (s.human) { Sound.zap(); this.env.rumble(s.pidx, 0.3, 0.2, 80); }
          } else if (p.t === 'W' && !s.weapon && this.weaponsOn) {
            const q = this.ships.length > 1 ? (s.place - 1) / (this.ships.length - 1) : 0.5;
            s.weapon = pickWeighted(weaponWeights(q)); s.rollW = 0.7; s.od = Math.min(100, s.od + 4);
            if (s.human) Sound.coin();
          }
        }
      }
      if (seg.pit && s.x < -0.55 && !s.air && s.energy < 100) {
        s.energy = Math.min(100, s.energy + 26 * dt);
        if (Math.random() < 0.3) this.spark(s.z + 50, s.x, 60, '#60ff90', 1, -1);
      }
      if (s.rollW > 0) s.rollW -= dt;
      // slipstream
      const ah = this.nearest(s, 1, 1600);
      s.slip = ah && Math.abs(ah.x - s.x) < 0.22 && this.wrapD(ah.z - s.z) > 250 ? Math.min(1, s.slip + dt * 1.5) : Math.max(0, s.slip - dt * 2);
      // leech beam
      if (s.leechT > 0) {
        s.leechT -= dt;
        const o = s.leechTo;
        if (!o || o.dead || Math.abs(this.wrapD(o.z - s.z)) > 9000) s.leechT = 0;
        else { const d = Math.min(o.energy, 9 * dt); if (o.shieldT <= 0 && o.odT <= 0) { this.hurt(o, d / o.dmgMul, s, 'leech'); s.energy = Math.min(100, s.energy + d); } }
      }
      // laps
      const lap = Math.floor(s.z / this.L) + 1;
      if (lap > s.lap) {
        if (s.lap >= 1) {
          const lt = this.raceT - s.lapStart;
          s.laps.push(lt);
          if (!s.best || lt < s.best) { s.best = lt; if (s.human && s.laps.length > 1) s.banner.show('BEST LAP ' + fmtT(lt), '#ffe040', 1.4, 48); }
        }
        s.lap = lap; s.lapStart = this.raceT;
        if ((this.mode === 'Race' || this.mode === 'Grand Prix') && s.lap > this.lapsN && !s.finished) {
          s.finished = true; s.finishT = this.raceT; this.finishOrder.push(s);
          if (s.human) { s.banner.show(ordinal(this.finishOrder.length) + ' PLACE', s.pcolor, 3, 72); Sound.fanfare(); }
        } else if (s.human && s.lap === this.lapsN && this.mode !== 'Combat' && this.mode !== 'Zone') { s.banner.show('FINAL LAP', '#ff5050', 1.4, 64); Sound.bell(1); }
      }
      // camera
      const tx = s.x * RW * 0.85;
      s.camX = lerp(s.camX, tx, 1 - Math.exp(-dt * 8));
      s.skyX += seg.curve * s.speed * dt * 0.0009;
      s.shake = Math.max(0, s.shake - dt * 20);
    }

    land(s) {
      if (s.rollT > 0) {
        s.rollT = 0; s.roll = 0; s.speed *= 0.55; this.hurt(s, 10, null, 'wall');
        s.banner.show('BOTCHED ROLL', '#ff6060', 1, 50);
      } else if (s.rolled) {
        s.boostT = 1.8; s.od = Math.min(100, s.od + 18);
        s.banner.show('BARREL ROLL!', '#7dff5a', 1.1, 56); if (s.human) Sound.powerup();
      } else if (s.airT > 0.8) s.shake = 8;
      s.rolled = false;
      this.spark(s.z + 50, s.x, 20, '#ccc', 14);
      if (s.human) this.env.rumble(s.pidx, 0.5, 0.4, 140);
      Sound.thud();
    }

    useItems(s, dt) {
      const c = s.ctl;
      if (s.mineDrop > 0) {
        s.mineT -= dt;
        if (s.mineT <= 0) { s.mineT = 0.12; s.mineDrop--; this.mines.push({ z: mod(s.z - 220, this.L), x: s.x + rand(-0.06, 0.06), owner: s, t: 30 }); }
      }
      if (!s.weapon || s.rollW > 0) return;
      if (c.absorb) {
        s.energy = Math.min(100, s.energy + WEAPONS[s.weapon].abs); s.weapon = null;
        if (s.human) { Sound.powerup(); s.banner.show('+ENERGY', '#60ffb0', 0.8, 44); }
        return;
      }
      if (!c.fire) return;
      const w = s.weapon; s.weapon = null;
      const p = (o) => this.projs.push(Object.assign({ z: s.z + 160, x: s.x, vx: 0, owner: s, life: 1.6, w: 0.05, hit: false }, o));
      switch (w) {
        case 'rockets': for (const k of [-1, 0, 1]) p({ t: 'rocket', x: s.x + k * 0.1, vx: k * 0.06, vz: s.speed + 9000, dmg: 14 }); Sound.shoot(); break;
        case 'missile': p({ t: 'missile', vz: s.speed + 4000, acc: 9000, life: 4, dmg: 24, target: this.nearest(s, 1, 18000) }); Sound.laser(); break;
        case 'plasma': p({ t: 'plasma', vz: s.speed + 15000, life: 1.3, dmg: 38, w: 0.13 }); Sound.zap(); break;
        case 'mines': s.mineDrop = 5; s.mineT = 0; break;
        case 'quake': this.quakes.push({ z: s.z + 100, end: s.z + 70 * SEG, v: s.speed + 7000, owner: s, hits: new Set([s]) }); Sound.explode(0.6); break;
        case 'shield': s.shieldT = 5; Sound.powerup(); break;
        case 'turbo': s.boostT = 2.4; s.speed += this.top * 0.2; Sound.whoosh(); break;
        case 'warp':
          for (const o of this.ships) {
            const d = this.wrapD(o.z - s.z);
            if (o !== s && !o.dead && d > 0 && d < 120 * SEG && o.shieldT <= 0) { o.flipT = 3; o.banner.show('GRAVITY WARP!', '#c040ff', 1.2, 56); if (o.human) this.env.rumble(o.pidx, 0.4, 0.8, 400); }
          }
          Sound.zap(); break;
        case 'leech': s.leechTo = this.nearest(s, 1, 9000); s.leechT = s.leechTo ? 3.2 : 0; Sound.laser(); break;
        case 'hole': this.holes.push({ z: mod(s.z - 400, this.L), x: s.x, t: 14, owner: s, hits: new Set() }); Sound.explode(0.4); break;
      }
      if (s.human) this.env.rumble(s.pidx, 0.3, 0.3, 90);
    }

    hurt(o, dmg, by, kind) {
      if (o.dead || o.out) return false;
      if (o.shieldT > 0 || o.odT > 0) { if (kind !== 'wall') o.hitT = 0.15; return false; }
      o.energy -= dmg * o.dmgMul;
      if (kind !== 'wall' && kind !== 'leech') {
        o.hitT = 0.3; o.speed *= 0.72; o.shake = 10;
        if (o.human) this.env.rumble(o.pidx, 0.9, 0.7, 260);
        if (by && by !== o) by.od = Math.min(100, by.od + 15);
      }
      if (o.energy <= 0) this.destroy(o, by);
      return true;
    }
    destroy(o, by) {
      o.energy = 0; o.dead = true; o.respawnT = 2.4; o.weapon = null; o.speed = 0;
      for (let i = 0; i < 40; i++) this.parts.push({ z: o.z + 50, x: o.x, h: 60, vz: rand(-3000, 3000), vx: rand(-1.2, 1.2), vh: rand(200, 2200), life: rand(0.5, 1.4), max: 1.4, c: pick(['#ffb040', '#ff5020', '#fff', o.def.c]), sz: rand(20, 60) });
      Sound.explode(1);
      if (o.human) { o.banner.show('DESTROYED', '#ff3030', 1.8, 72); this.env.rumble(o.pidx, 1, 1, 600); }
      if (this.mode === 'Combat') { o.deaths++; if (by && by !== o) { by.kills++; if (by.human) by.banner.show('ELIMINATED ' + o.def.name.toUpperCase(), by.pcolor, 1.4, 44); } }
      if (this.mode === 'Zone') { o.out = true; o.zone = this.zone; }
    }
    respawn(o) {
      o.dead = false; o.energy = this.mode === 'Combat' ? 100 : 60; o.x = 0; o.speed = this.top * 0.3; o.shieldT = 2;
      o.y = this.trackY(o.z); o.vy = 0; o.lastTy = o.y; o.air = false;
    }

    collide() {
      const S = this.ships;
      for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
        const a = S[i], b = S[j];
        if (a.dead || b.dead || a.out || b.out) continue;
        const d = this.wrapD(b.z - a.z), dx = b.x - a.x;
        if (Math.abs(d) > 240 || Math.abs(dx) > HALF * 2 || Math.abs(a.y - b.y) > 160) continue;
        const ov = HALF * 2 - Math.abs(dx), sg = dx >= 0 ? 1 : -1;
        a.x -= sg * ov / 2; b.x += sg * ov / 2; a.xv -= sg * 0.7; b.xv += sg * 0.7;
        const back = d > 0 ? a : b, front = d > 0 ? b : a;
        if (Math.abs(dx) < HALF) back.speed = Math.min(back.speed, front.speed * 0.97);
        for (const [x, y] of [[a, b], [b, a]]) if (x.odT > 0 && y.odT <= 0) { this.hurt(y, 30, x, 'ram'); y.vy = 2600; y.air = true; Sound.punch(1); }
        if (a.human || b.human) { Sound.thud(); for (const s of [a, b]) if (s.human) this.env.rumble(s.pidx, 0.4, 0.3, 90); }
        this.spark(a.z + d / 2 + 60, (a.x + b.x) / 2, 50, '#fff', 6);
      }
    }

    updateProjs(dt) {
      const live = (o) => !o.dead && !o.out;
      for (const p of this.projs) {
        p.life -= dt;
        if (p.t === 'missile') {
          p.vz += p.acc * dt;
          if (p.target && live(p.target)) p.x = approach(p.x, p.target.x, dt * 1.6);
        }
        p.z += p.vz * dt; p.x += p.vx * dt;
        if (Math.abs(p.x) > 1.05) p.life = 0;
        if (Math.random() < 0.6) this.parts.push({ z: p.z - 80, x: p.x + rand(-0.01, 0.01), h: 60, vz: 0, vx: 0, vh: 50, life: 0.4, max: 0.4, c: p.t === 'plasma' ? '#80d8ff' : '#ccc', sz: p.t === 'plasma' ? 50 : 26 });
        for (const o of this.ships) {
          if (o === p.owner || !live(o) || p.life <= 0) continue;
          const d = this.wrapD(o.z - p.z);
          if (d > -300 && d < 200 && Math.abs(o.x - p.x) < HALF + p.w) {
            p.life = 0; this.hurt(o, p.dmg, p.owner, p.t);
            this.boom(o.z + 60, o.x, p.t === 'plasma' ? '#80d8ff' : '#ff9040');
          }
        }
      }
      this.projs = this.projs.filter((p) => p.life > 0);
      for (const m of this.mines) {
        m.t -= dt;
        for (const o of this.ships) {
          if (!live(o) || o.air || m.t <= 0) continue;
          if (o === m.owner && m.t > 29) continue;
          if (Math.abs(this.wrapD(o.z - m.z)) < 160 && Math.abs(o.x - m.x) < HALF + 0.05) { m.t = 0; this.hurt(o, 12, m.owner, 'mine'); this.boom(m.z + 40, m.x, '#ffd020'); }
        }
      }
      this.mines = this.mines.filter((m) => m.t > 0);
      for (const q of this.quakes) {
        const z0 = q.z; q.z += q.v * dt;
        for (const o of this.ships) {
          if (!live(o) || q.hits.has(o) || o.air) continue;
          const d0 = this.wrapD(o.z - z0), d1 = this.wrapD(o.z - q.z);
          if (d0 >= -100 && d1 <= 100) { q.hits.add(o); if (this.hurt(o, 24, q.owner, 'quake')) { o.vy = 1800; o.air = true; } }
        }
        if (Math.random() < 0.8) for (let k = 0; k < 3; k++) this.parts.push({ z: q.z, x: rand(-1, 1), h: 0, vz: q.v * 0.3, vx: 0, vh: rand(600, 1400), life: 0.5, max: 0.5, c: '#a07040', sz: 50 });
      }
      this.quakes = this.quakes.filter((q) => q.z < q.end);
      for (const h of this.holes) {
        h.t -= dt;
        for (const o of this.ships) {
          if (!live(o) || o === h.owner && h.t > 12) continue;
          const d = this.wrapD(h.z - o.z);
          if (d > -400 && d < 2400) {
            const k = 1 - Math.abs(d) / 2400;
            o.x = approach(o.x, h.x, dt * 0.9 * k);
            if (Math.abs(d) < 220 && Math.abs(o.x - h.x) < 0.14 && !h.hits.has(o)) { h.hits.add(o); if (this.hurt(o, 20, h.owner, 'hole')) o.stunT = 1; }
          }
        }
      }
      this.holes = this.holes.filter((h) => h.t > 0);
    }
    boom(z, x, c) {
      for (let i = 0; i < 18; i++) this.parts.push({ z, x, h: 60, vz: rand(-2000, 2000), vx: rand(-0.6, 0.6), vh: rand(200, 1500), life: rand(0.3, 0.8), max: 0.8, c: pick([c, '#fff', '#ffe080']), sz: rand(20, 50) });
      Sound.explode(0.5);
    }
    spark(z, x, h, c, n, dir) {
      for (let i = 0; i < n; i++) this.parts.push({ z, x, h, vz: rand(-1500, 500), vx: (dir || rand(-1, 1)) * rand(0, 0.4), vh: rand(100, 900), life: rand(0.2, 0.5), max: 0.5, c, sz: rand(8, 18) });
    }
    updateParts(dt) {
      for (const p of this.parts) { p.life -= dt; p.z += p.vz * dt; p.x += p.vx * dt; p.vh -= 2500 * dt; p.h = Math.max(0, p.h + p.vh * dt); }
      this.parts = this.parts.filter((p) => p.life > 0);
      if (this.parts.length > 500) this.parts.splice(0, this.parts.length - 500);
    }

    updatePlaces() {
      let list;
      if (this.mode === 'Combat') list = this.ships.slice().sort((a, b) => (b.kills - a.kills) || (a.deaths - b.deaths));
      else if (this.mode === 'Zone') list = this.ships.slice().sort((a, b) => (b.out ? b.zone : 999) - (a.out ? a.zone : 999) || b.z - a.z);
      else list = this.ships.slice().sort((a, b) => (a.finished && b.finished ? a.finishT - b.finishT : (b.finished - a.finished) || (b.z - a.z)));
      list.forEach((s, i) => { s.place = i + 1; });
      this.order = list;
    }

    checkEnd() {
      if (this.mode === 'Race' || this.mode === 'Grand Prix') {
        for (const h of this.humans) if (h.finished && h.autoT <= 0) h.autoT = 999;
        if (this.humans.every((h) => h.finished)) { this.state = 'post'; this.stateT = 3.5; }
      } else if (this.mode === 'Combat') {
        const goal = this.opts.kills || 5;
        if (this.ships.some((s) => s.kills >= goal)) { this.state = 'post'; this.stateT = 2.5; }
      } else if (this.mode === 'Zone') {
        if (this.humans.every((h) => h.out)) { this.state = 'post'; this.stateT = 2.5; }
      }
    }

    finishRace() {
      this.updatePlaces();
      const order = this.order;
      if (this.mode === 'Grand Prix') {
        const pts = [10, 8, 6, 5, 4, 3, 2, 1];
        order.forEach((s, i) => { this.gpPts[s.idx] += pts[i] || 0; });
        this.lastOrder = order.slice();
        if (this.gpIdx < this.trackOrder.length - 1) { this.state = 'stand'; this.stateT = 9; Sound.fanfare(); return; }
      }
      this.state = 'over';
      for (const h of this.humans) h.autoT = 999;
      Sound.cheer();
      const name = (s) => (s.human ? `P${s.pidx + 1} ` : '') + s.def.name;
      let res;
      if (this.mode === 'Grand Prix') {
        const st = this.ships.slice().sort((a, b) => this.gpPts[b.idx] - this.gpPts[a.idx]);
        res = { title: (st[0].human ? `P${st[0].pidx + 1} ` : '') + 'CHAMPION: ' + st[0].def.name.toUpperCase(), color: st[0].def.c, lines: st.slice(0, 6).map((s, i) => `${i + 1}. ${name(s)} — ${this.gpPts[s.idx]} pts`) };
      } else if (this.mode === 'Combat') {
        res = { title: name(order[0]).toUpperCase() + ' WINS', color: order[0].def.c, lines: order.slice(0, 6).map((s, i) => `${i + 1}. ${name(s)} — ${s.kills} eliminations`) };
      } else if (this.mode === 'Zone') {
        const zs = this.humans.map((h) => h.zone);
        const top = Math.max(...zs);
        let newBest = false;
        if (top > this.best) { this.best = top; newBest = true; try { localStorage.setItem('megagames.glide.zone', String(top)); } catch (e) { /* ignore */ } }
        const lines = this.humans.map((h) => `P${h.pidx + 1} reached Zone ${h.zone}`);
        lines.push(newBest ? 'NEW RECORD!' : `Best ever: Zone ${this.best}`);
        const w = this.humans.length > 1 ? (zs[0] === zs[1] ? null : this.humans[zs[0] > zs[1] ? 0 : 1]) : this.humans[0];
        res = { title: this.humans.length > 1 ? (w ? `P${w.pidx + 1} SURVIVES LONGEST` : 'DEAD HEAT') : `ZONE ${top}`, color: w ? w.pcolor : '#fff', lines };
      } else {
        res = { title: name(order[0]).toUpperCase() + ' WINS', color: order[0].def.c, lines: order.slice(0, 6).map((s, i) => `${i + 1}. ${name(s)}  ${s.finished ? fmtT(s.finishT) : '—'}${s.best ? '  best ' + fmtT(s.best) : ''}`) };
      }
      this.env.over(res);
    }
    nextGP() {
      this.gpIdx++;
      this.loadTrack(this.trackOrder[this.gpIdx]);
    }

    // ------------------------------------------------------------ draw
    draw(g) {
      const views = this.humans;
      if (views.length === 1) this.renderView(g, views[0], 0, 0, W, H, false);
      else {
        this.renderView(g, views[0], 0, 0, W, H / 2, true);
        this.renderView(g, views[1], 0, H / 2, W, H / 2, true);
        g.fillStyle = '#000'; g.fillRect(0, H / 2 - 3, W, 6);
      }
      if (this.state === 'intro') {
        g.globalAlpha = clamp(this.stateT, 0, 1);
        panel(g, W / 2 - 330, H / 2 - 90, 660, 180);
        text(g, this.trk.def.name.toUpperCase(), W / 2, H / 2 - 30, 60, '#fff', 'center', { head: true });
        const sub = this.mode === 'Grand Prix' ? `Grand Prix · race ${this.gpIdx + 1} of ${this.trackOrder.length}` : this.mode === 'Combat' ? `Combat · first to ${this.opts.kills || 5}` : this.mode === 'Zone' ? 'Zone · survive as long as you can' : `${this.lapsN} laps · ${this.opts.cls || 'Nova'} class`;
        text(g, sub, W / 2, H / 2 + 35, 30, '#9fe0ff', 'center');
        g.globalAlpha = 1;
      }
      if (this.state === 'count') {
        const n = Math.ceil(this.stateT - 0.4);
        const k = (this.stateT - 0.4) % 1;
        text(g, n >= 1 ? String(n) : 'GO!', W / 2, H / 2, 140 + k * 60, n >= 1 ? '#ffe040' : '#7dff5a', 'center', { head: true });
        if (n === 3) text(g, 'Hold ✕ just before GO for a perfect launch', W / 2, H / 2 + 110, 26, '#fff', 'center');
      }
      if (this.state === 'stand') this.drawStandings(g);
    }

    drawStandings(g) {
      g.fillStyle = 'rgba(0,0,10,0.75)'; g.fillRect(0, 0, W, H);
      text(g, 'GRAND PRIX STANDINGS', W / 2, 80, 54, '#ffe040', 'center', { head: true });
      text(g, `After ${this.trk.def.name} (${this.gpIdx + 1}/${this.trackOrder.length})`, W / 2, 130, 26, '#9fe0ff', 'center');
      const st = this.ships.slice().sort((a, b) => this.gpPts[b.idx] - this.gpPts[a.idx]);
      st.forEach((s, i) => {
        const y = 190 + i * 52;
        panel(g, W / 2 - 360, y - 22, 720, 44, s.human ? 'rgba(40,60,120,0.9)' : 'rgba(10,12,30,0.85)', s.human ? s.pcolor : false);
        text(g, `${i + 1}.`, W / 2 - 330, y, 28, '#fff');
        g.fillStyle = s.def.c; g.fillRect(W / 2 - 280, y - 10, 30, 20);
        text(g, (s.human ? `P${s.pidx + 1}  ` : '') + s.def.name, W / 2 - 236, y, 28, '#fff');
        const lastPos = this.lastOrder ? this.lastOrder.indexOf(s) + 1 : 0;
        text(g, lastPos ? ordinal(lastPos) : '', W / 2 + 160, y, 24, '#aaa', 'center');
        text(g, String(this.gpPts[s.idx]), W / 2 + 320, y, 30, '#ffe040', 'right', { head: true });
      });
      text(g, this.stateT < 4 ? 'Press ✕ to continue' : 'Next race coming up…', W / 2, H - 40, 26, '#fff', 'center');
    }

    renderView(g, ship, vx, vy, vw, vh, split) {
      const th = this.trk.th, segs = this.segs, N = this.N, L = this.L;
      const S = vw / 2, hy = vh * (split ? 0.36 : 0.38);
      let camD = split ? 900 : 800, camH = split ? 307 : 525;
      if (this.state === 'intro') { const k = clamp(this.stateT / 2.6, 0, 1); camD += k * k * 2600; camH += k * k * 1400; }
      const sh = ship.shake;
      g.save();
      g.beginPath(); g.rect(vx, vy, vw, vh); g.clip();
      g.translate(vx + rand(-sh, sh), vy + rand(-sh, sh));
      let flip = 0;
      if (ship.flipT > 0) { const t = ship.flipT; flip = t > 2.6 ? (3 - t) / 0.4 : t < 0.4 ? t / 0.4 : 1; g.translate(vw / 2, vh / 2); g.rotate(smooth(flip) * Math.PI); g.translate(-vw / 2, -vh / 2); }
      // sky
      const sk = g.createLinearGradient(0, 0, 0, hy);
      sk.addColorStop(0, th.sky[0]); sk.addColorStop(0.6, th.sky[1]); sk.addColorStop(1, th.sky[2]);
      g.fillStyle = sk; g.fillRect(-40, -40, vw + 80, hy + 42);
      if (th.stars) { g.fillStyle = '#fff'; for (let i = 0; i < 60; i++) { const sx = mod(i * 337 - ship.skyX * 0.3, vw), sy = (i * 151) % Math.max(1, hy - 20); g.globalAlpha = 0.3 + (i % 3) * 0.25; g.fillRect(sx, sy, 2, 2); } g.globalAlpha = 1; }
      if (th.sun) { g.fillStyle = th.sun; g.beginPath(); g.arc(mod(vw * 0.7 - ship.skyX * 0.5, vw + 200) - 100, hy * 0.55, hy * 0.22, 0, TAU); g.fill(); }
      const fh = split ? 110 : 190, fw = this.far.width * fh / this.far.height, off = mod(ship.skyX, fw);
      for (let x = -off; x < vw; x += fw) g.drawImage(this.far, x, hy - fh + 2, fw, fh);
      // project road
      const camZ = mod(ship.z - camD, L);
      const bi = Math.floor(camZ / SEG) % N, base = segs[bi], baseP = (camZ % SEG) / SEG;
      const camX = ship.camX;
      const want = Math.max(ship.y + camH, this.trackY(ship.z - camD) + camH * 0.7, this.trackY(ship.z - camD / 2) + camH * 0.8);
      ship.camY = ship.camY === null ? want : lerp(ship.camY, want, 0.25);
      const camY = ship.camY;
      let x = 0, dx = -base.curve * baseP * CURVE, maxy = vh;
      const pr = [];
      for (let n = 0; n < DRAW; n++) {
        const s = segs[(bi + n) % N];
        const z1 = n * SEG - baseP * SEG, z2 = z1 + SEG;
        const o1 = x, o2 = x + dx; x += dx; dx += s.curve * CURVE;
        const q = { s, n, z1, o1, o2, vis: false, clip: maxy };
        pr.push(q);
        if (z1 <= 20) continue;
        const p1 = DEPTH * S / z1, p2 = DEPTH * S / z2;
        q.p1 = p1; q.p2 = p2;
        q.X1 = vw / 2 + p1 * (o1 - camX); q.Y1 = hy - p1 * (s.y1 - camY); q.W1 = p1 * RW;
        q.X2 = vw / 2 + p2 * (o2 - camX); q.Y2 = hy - p2 * (s.y2 - camY); q.W2 = p2 * RW;
        // only the band not hidden by nearer road is drawn, so bands never overlap
        if (q.Y2 < q.Y1 && q.Y2 < maxy) { q.vis = true; q.bot = Math.min(q.Y1, maxy); maxy = q.Y2; }
      }
      // buckets of things standing on the track
      const bucket = new Array(DRAW);
      const place = (z, xw, h, fn) => {
        const d = mod(z - camZ, L);
        if (d < 40 || d > (DRAW - 1) * SEG) return;
        const n = Math.floor((d + baseP * SEG) / SEG);
        const q = pr[n]; if (!q) return;
        const f = (d + baseP * SEG) / SEG - n;
        const p = DEPTH * S / d;
        const X = vw / 2 + p * (lerp(q.o1, q.o2, f) + xw * RW - camX);
        const Y = hy - p * (lerp(q.s.y1, q.s.y2, f) + h - camY);
        (bucket[n] || (bucket[n] = [])).push({ d, fn: () => fn(X, Y, p) });
      };
      for (const o of this.ships) {
        if (o.dead || (o.out && this.mode === 'Zone')) continue;
        const own = o === ship;
        const h = o.y - this.trackY(o.z);
        place(o.z, o.x, 0, (X, Y, p) => {
          const Yg = Y, Yh = Y - h * p;
          drawShip(g, X, Yg, p, o.def, {
            h: h + Math.sin(o.t * 6 + o.idx) * 6, bank: o.bank, roll: o.roll, t: o.t, boost: o.boostT > 0 || o.padT > 0, od: o.odT > 0, shield: o.shieldT > 0,
            flash: o.hitT > 0 && Math.floor(o.t * 30) % 2 === 0, tag: !own && o.human ? `P${o.pidx + 1}` : '', tagC: o.pcolor,
          });
          if (o.slip > 0.5 && own) { g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { const a = rand(0, TAU), r = rand(80, 200); g.beginPath(); g.moveTo(X + Math.cos(a) * r, Yh - 60 + Math.sin(a) * r * 0.5); g.lineTo(X + Math.cos(a) * r * 1.4, Yh - 60 + Math.sin(a) * r * 0.7); g.stroke(); } }
        });
        if (o.leechT > 0 && o.leechTo) {
          const tz = o.leechTo.z, tx = o.leechTo.x;
          place(o.z, o.x, 60, (X1, Y1) => { place2(tz, tx, X1, Y1); });
        }
      }
      const place2 = (tz, tx, X1, Y1) => {
        const d = mod(tz - camZ, L), p = DEPTH * S / Math.max(40, d);
        const n = Math.min(DRAW - 1, Math.floor((d + baseP * SEG) / SEG)); const q = pr[n]; if (!q) return;
        const X2 = vw / 2 + p * (q.o1 + tx * RW - camX), Y2 = hy - p * (q.s.y1 + 60 - camY);
        g.strokeStyle = `rgba(255,64,160,${0.5 + 0.4 * Math.sin(this.time * 40)})`; g.lineWidth = 6;
        g.beginPath(); g.moveTo(X1, Y1); g.lineTo(X2, Y2); g.stroke();
      };
      for (const p of this.projs) place(p.z, p.x, 60, (X, Y, pp) => {
        const r = (p.t === 'plasma' ? 70 : 34) * pp;
        g.fillStyle = p.t === 'plasma' ? 'rgba(80,200,255,0.5)' : 'rgba(255,140,40,0.5)';
        g.beginPath(); g.arc(X, Y, r * 1.8, 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(X, Y, r * 0.8, 0, TAU); g.fill();
      });
      for (const m of this.mines) place(m.z, m.x, 0, (X, Y, p) => {
        g.fillStyle = '#333'; g.beginPath(); g.ellipse(X, Y, 60 * p, 22 * p, 0, 0, TAU); g.fill();
        g.fillStyle = Math.floor(this.time * 6) % 2 ? '#ff3020' : '#ffd020'; g.beginPath(); g.arc(X, Y - 12 * p, 16 * p, 0, TAU); g.fill();
      });
      for (const h of this.holes) place(h.z, h.x, 150, (X, Y, p) => {
        const r = 150 * p;
        g.fillStyle = 'rgba(128,64,255,0.25)'; g.beginPath(); g.arc(X, Y, r * 2.4, 0, TAU); g.fill();
        g.strokeStyle = '#b080ff'; g.lineWidth = Math.max(1, 12 * p);
        for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(X, Y, r * (1.2 + i * 0.4), this.time * 4 + i, this.time * 4 + i + 3); g.stroke(); }
        g.fillStyle = '#000'; g.beginPath(); g.arc(X, Y, r, 0, TAU); g.fill();
      });
      for (const q of this.quakes) place(q.z, 0, 0, (X, Y, p) => {
        const w = RW * p, h = 260 * p;
        g.fillStyle = 'rgba(150,100,60,0.85)';
        g.beginPath(); g.moveTo(X - w, Y);
        for (let i = 0; i <= 10; i++) g.lineTo(X - w + (2 * w) * i / 10, Y - h * (0.6 + 0.4 * Math.sin(i * 2 + this.time * 20)));
        g.lineTo(X + w, Y); g.fill();
      });
      for (const pt of this.parts) place(pt.z, pt.x, pt.h, (X, Y, p) => {
        g.globalAlpha = Math.min(1, pt.life / pt.max * 1.5); g.fillStyle = pt.c;
        const r = Math.max(1, pt.sz * p); g.fillRect(X - r / 2, Y - r / 2, r, r); g.globalAlpha = 1;
      });
      // road first (batched by colour), then things on the track back to front,
      // each clipped where nearer road (a crest) would have covered it
      const zone = this.mode === 'Zone' ? `hsl(${(this.zone * 40) % 360},100%,60%)` : null;
      this.paintRoad(g, pr, th, vw, zone);
      for (let n = DRAW - 1; n >= 0; n--) {
        const q = pr[n], b = bucket[n];
        const spr = q.p1 && (q.s.spr.length || q.s.arch);
        if (!spr && !b) continue;
        const cut = q.p1 && q.Y1 > q.clip + 1;
        if (cut) { if (q.clip <= 0) continue; g.save(); g.beginPath(); g.rect(-100, -100, vw + 200, q.clip + 100); g.clip(); }
        if (spr) {
          for (const sp of q.s.spr) {
            const X = q.X1 + sp.x * q.W1;
            if (X < -q.W1 * 2 || X > vw + q.W1 * 2) continue;
            drawSprite(g, sp.k, X, q.Y1, q.p1, sp.v, this.time, q.W1);
          }
          if (q.s.arch) drawSprite(g, 'arch', q.X1, q.Y1, q.p1, q.s.tunnel ? 1 : 0, this.time, q.W1);
        }
        if (b) { b.sort((a, c) => c.d - a.d); for (const it of b) it.fn(); }
        if (cut) g.restore();
      }
      if (ship.dead) { g.fillStyle = 'rgba(255,40,20,0.25)'; g.fillRect(0, 0, vw, vh); }
      if (ship.hitT > 0) { g.fillStyle = `rgba(255,0,0,${ship.hitT * 0.6})`; g.fillRect(0, 0, vw, vh); }
      if (ship.boostT > 0 || ship.odT > 0) {
        g.strokeStyle = ship.odT > 0 ? 'rgba(255,120,255,0.5)' : 'rgba(255,255,255,0.35)'; g.lineWidth = 2;
        for (let i = 0; i < 14; i++) { const a = rand(0, TAU), r1 = rand(vh * 0.4, vh * 0.7); g.beginPath(); g.moveTo(vw / 2 + Math.cos(a) * r1 * 1.6, hy + Math.sin(a) * r1); g.lineTo(vw / 2 + Math.cos(a) * r1 * 2.4, hy + Math.sin(a) * r1 * 1.5); g.stroke(); }
      }
      g.restore();
      g.save(); g.translate(vx, vy);
      this.drawHud(g, ship, vw, vh, split, flip);
      g.restore();
    }

    // The visible road bands never overlap, so every quad of one colour goes in
    // one path and one fill (a few dozen draws instead of ~700 per view).
    paintRoad(g, pr, th, vw, zone) {
      if (!th.groundT) th.groundT = th.ground.map((c) => shade(c, -0.5));
      const layers = new Map(), decals = [], fog = [], grid = [];
      let q;
      const add = (c, xa, wa, xb, wb) => {
        const { X1, Y1, W1, X2, Y2, W2, bot } = q;
        let ax = X1 + xa * W1, bx = X1 + wa * W1, y = Y1;
        const cx = X2 + wb * W2, dx = X2 + xb * W2;
        if (bot < Y1) { const t = (Y1 - bot) / (Y1 - Y2); ax += (dx - ax) * t; bx += (cx - bx) * t; y = bot; }
        let L = layers.get(c); if (!L) layers.set(c, (L = []));
        L.push(ax, y, bx, y, cx, Y2, dx, Y2);
      };
      let gc = null, gTop = 0, gBot = 0, fl = -1, fTop = 0, fBot = 0;
      for (let n = 0; n < pr.length; n++) {
        q = pr[n];
        if (!q.vis) continue;
        const s = q.s, alt = Math.floor(s.i / 4) % 2;
        // ground: merge neighbouring bands of the same colour into one rect
        const c = s.tunnel ? th.groundT[alt] : th.ground[alt];
        if (c === gc && Math.abs(gTop - q.bot) < 1.5) gTop = q.Y2;
        else { if (gc) { g.fillStyle = gc; g.fillRect(0, gTop, vw, gBot - gTop + 1); } gc = c; gTop = q.Y2; gBot = q.bot; }
        if (th.grid && alt && n < 90) grid.push(q.Y2, Math.max(1, (q.bot - q.Y2) * 0.15));
        const rc = zone || th.rumble[alt];
        add(rc, -1.1, -1, -1.1, -1); add(rc, 1, 1.1, 1, 1.1);
        add(th.road[alt], -1, 1, -1, 1);
        if (s.pit) add(alt ? 'rgba(60,255,140,0.45)' : 'rgba(60,255,140,0.25)', -1, -0.6, -1, -0.6);
        if (alt && n < 80) { add(th.lane, -0.35, -0.33, -0.35, -0.33); add(th.lane, 0.33, 0.35, 0.33, 0.35); }
        if (s.i < 2) for (let k = 0; k < 8; k++) add((k + s.i) % 2 ? '#fff' : '#111', -1 + k / 4, -1 + (k + 1) / 4, -1 + k / 4, -1 + (k + 1) / 4);
        for (const p of s.pads) {
          const pulse = Math.round((0.6 + 0.4 * Math.sin(this.time * 12 - s.i)) * 10) / 10;
          add(p.t === 'S' ? `rgba(0,230,255,${pulse})` : `rgba(255,150,20,${pulse})`, p.x - 0.13, p.x + 0.13, p.x - 0.13, p.x + 0.13);
          if (q.bot >= q.Y1 - 0.5) decals.push(q, p);
        }
        // distance fog, in a few steps so neighbouring bands merge
        if (n > DRAW * 0.4) {
          const lv = Math.round(Math.pow((n / DRAW - 0.4) / 0.6, 1.2) * 8) / 8;
          if (lv === fl && Math.abs(fTop - q.bot) < 1.5) fTop = q.Y2;
          else { if (fl > 0) fog.push(fl, fTop, fBot); fl = lv; fTop = q.Y2; fBot = q.bot; }
        }
      }
      if (gc) { g.fillStyle = gc; g.fillRect(0, gTop, vw, gBot - gTop + 1); }
      if (fl > 0) fog.push(fl, fTop, fBot);
      if (grid.length) { g.fillStyle = 'rgba(160,80,255,0.35)'; for (let i = 0; i < grid.length; i += 2) g.fillRect(0, grid[i], vw, grid[i + 1]); }
      for (const [c, L] of layers) {
        g.fillStyle = c; g.beginPath();
        for (let i = 0; i < L.length; i += 8) { g.moveTo(L[i], L[i + 1]); g.lineTo(L[i + 2], L[i + 3]); g.lineTo(L[i + 4], L[i + 5]); g.lineTo(L[i + 6], L[i + 7]); g.closePath(); }
        g.fill();
      }
      for (let i = 0; i < decals.length; i += 2) {
        const { X1, Y1, W1, X2, Y2, W2 } = decals[i], p = decals[i + 1];
        if (p.t === 'S') {
          g.strokeStyle = '#003040'; g.lineWidth = Math.max(1, W1 * 0.02); g.beginPath();
          g.moveTo(X1 + (p.x - 0.09) * W1, Y1); g.lineTo(X2 + p.x * W2, Y2); g.lineTo(X1 + (p.x + 0.09) * W1, Y1); g.stroke();
        } else {
          const cx = (X1 + X2) / 2 + p.x * (W1 + W2) / 2, cy = (Y1 + Y2) / 2, r = (W1 + W2) / 2 * 0.06;
          g.fillStyle = '#ffee60'; g.beginPath(); g.moveTo(cx, cy - r * 0.6); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r * 0.6); g.lineTo(cx - r, cy); g.fill();
        }
      }
      if (fog.length) {
        g.fillStyle = th.fog;
        for (let i = 0; i < fog.length; i += 3) { g.globalAlpha = fog[i]; g.fillRect(0, fog[i + 1], vw, fog[i + 2] - fog[i + 1] + 1); }
        g.globalAlpha = 1;
      }
    }

    drawHud(g, s, vw, vh, split, flip) {
      const k = split ? 0.62 : 1, pad = 18 * k + 6;
      // place / laps
      if (this.mode !== 'Zone') {
        text(g, ordinal(s.place), pad, pad + 34 * k, 70 * k, s.place === 1 ? '#ffe040' : '#fff', 'left', { head: true });
        text(g, '/' + this.ships.length, pad + 105 * k, pad + 48 * k, 30 * k, '#ccc', 'left');
      }
      let info;
      if (this.mode === 'Combat') info = `KILLS ${s.kills}/${this.opts.kills || 5}   ${fmtT(Math.max(0, this.combatT))}`;
      else if (this.mode === 'Zone') info = `ZONE ${s.out ? s.zone : this.zone}   best ${this.best}`;
      else info = `LAP ${clamp(s.lap, 1, this.lapsN)}/${this.lapsN}   ${fmtT(s.finished ? s.finishT : this.raceT)}`;
      text(g, info, this.mode === 'Zone' ? pad : pad + 165 * k, pad + 40 * k, 30 * k, '#fff', 'left', { head: true });
      text(g, s.human ? `P${s.pidx + 1}` : '', vw - pad, pad + 20 * k, 30 * k, s.pcolor, 'right', { head: true });
      if (this.mode === 'Race' || this.mode === 'Grand Prix') {
        const cur = s.lap >= 1 && !s.finished ? this.raceT - s.lapStart : 0;
        text(g, `lap ${fmtT(cur)}  best ${s.best ? fmtT(s.best) : '--'}`, vw - pad, pad + 56 * k, 22 * k, '#cde', 'right');
      }
      // energy & overdrive
      const bw = 300 * k, bh = 22 * k, bx = pad, by = vh - pad - bh - 30 * k;
      panel(g, bx - 6, by - 6, bw + 12, bh * 2 + 22 * k, 'rgba(0,0,20,0.6)', false);
      const e = clamp(s.energy / 100, 0, 1);
      g.fillStyle = '#300'; g.fillRect(bx, by, bw, bh);
      g.fillStyle = e > 0.5 ? '#40e0ff' : e > 0.25 ? '#ffc020' : (Math.floor(this.time * 6) % 2 ? '#ff2020' : '#802020');
      g.fillRect(bx, by, bw * e, bh);
      text(g, 'ENERGY', bx + 6, by + bh / 2, 16 * k + 2, '#fff', 'left', { head: true });
      g.fillStyle = '#204'; g.fillRect(bx, by + bh + 6 * k, bw, bh * 0.6);
      g.fillStyle = s.od >= 100 ? `hsl(${(this.time * 400) % 360},100%,60%)` : '#c050ff'; g.fillRect(bx, by + bh + 6 * k, bw * s.od / 100, bh * 0.6);
      if (s.od >= 100 && !split) text(g, '△ OVERDRIVE READY', bx + bw + 16, by + bh + 12, 20, '#ff80ff', 'left', { head: true });
      // speed
      text(g, String(Math.round(s.speed / 30)), vw - pad - 70 * k, vh - pad - 30 * k, 56 * k, s.boostT > 0 || s.padT > 0 ? '#9ff' : '#fff', 'right', { head: true });
      text(g, 'km/h', vw - pad, vh - pad - 22 * k, 20 * k, '#aaa', 'right');
      // weapon slot
      if (this.weaponsOn) {
        const wx = vw - pad - 260 * k, wy = vh - pad - 90 * k, ws = 70 * k;
        panel(g, wx, wy, ws, ws, 'rgba(0,0,20,0.6)', s.weapon ? WEAPONS[s.weapon].c : 'rgba(255,255,255,0.2)');
        if (s.weapon) {
          const name = s.rollW > 0 ? WEAPONS[Object.keys(WEAPONS)[Math.floor(this.time * 20) % 10]].n : WEAPONS[s.weapon].n;
          const col = s.rollW > 0 ? '#fff' : WEAPONS[s.weapon].c;
          g.fillStyle = col; g.beginPath(); g.arc(wx + ws / 2, wy + ws / 2, ws * 0.3, 0, TAU); g.fill();
          text(g, name, wx + ws / 2, wy - 14 * k, 20 * k + 2, col, 'center', { head: true });
          if (!split && s.rollW <= 0) text(g, '□ fire  ○ absorb', wx + ws / 2, wy + ws + 16, 16, '#ccc', 'center');
        }
      }
      // minimap
      const mm = split ? 90 : 150, mx = vw - pad - mm / 2 - 10, my = split ? vh / 2 + 10 : vh / 2 - 20;
      g.globalAlpha = 0.85; g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 3 * k + 1;
      g.beginPath();
      const pts = this.trk.pts;
      for (let i = 0; i < pts.length; i += 6) { const px = mx + pts[i][0] * mm, py = my + pts[i][1] * mm; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
      g.closePath(); g.stroke();
      for (const o of this.ships) {
        if (o.out) continue;
        const pi = Math.floor(mod(o.z, this.L) / SEG) % this.N, p = pts[pi];
        g.fillStyle = o.human ? o.pcolor : o.def.c;
        g.beginPath(); g.arc(mx + p[0] * mm, my + p[1] * mm, o === s ? 6 : (o.human ? 5 : 3.5), 0, TAU); g.fill();
        if (o === s) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
      }
      g.globalAlpha = 1;
      if (s.dead && !s.out) text(g, 'Respawning…', vw / 2, vh * 0.6, 34 * k + 8, '#fff', 'center', { head: true });
      if (s.out) text(g, 'OUT · reached zone ' + s.zone, vw / 2, vh * 0.6, 40 * k + 8, '#ff6060', 'center', { head: true });
      if (s.energy < 25 && !s.dead && this.time % 1 < 0.5) text(g, 'LOW ENERGY · find the green recharge strip', vw / 2, vh * 0.78, 24 * k + 6, '#ff6040', 'center', { head: true });
      if (this.state === 'race' && s.lap === 0 && this.raceT < 3 && !split) text(g, 'L2 / R2 airbrakes for tight corners', vw / 2, vh - 40, 22, '#fff', 'center');
      s.banner.draw(g, vw / 2, vh * 0.3);
      void flip;
    }
  }

  function fmtT(t) {
    const m = Math.floor(t / 60), sec = t - m * 60;
    return `${m}:${sec < 10 ? '0' : ''}${sec.toFixed(2)}`;
  }
  function ordinal(n) { return n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'); }

  Hub.register({
    id: 'glide', title: 'Hyperglide', players: '1-2P', color: '#1a0a3a', accent: '#00e5ff',
    tagline: 'Anti-gravity racing at 700 km/h with weapons and barrel rolls.',
    desc: 'Hover-ships tear around neon cities, desert spires, glaciers, an orbital ring and a jungle rift. Hit cyan pads for speed and orange pads for weapons, or absorb a weapon to refill energy. Airbrake through hairpins, barrel-roll off jumps for a boost, and ram rivals out of the way in Overdrive. Race, Grand Prix, Combat or the endless Zone.',
    options: [
      { key: 'mode', label: 'Mode', values: ['Race', 'Grand Prix', 'Combat', 'Zone'] },
      { key: 'track', label: 'Track', values: TRACKS.map((t) => t.name).concat(['Random']), when: (n, o) => o.mode !== 'Grand Prix' },
      { key: 'laps', label: 'Laps', values: [3, 4, 5, 7], def: 1, when: (n, o) => o.mode === 'Race' || o.mode === 'Grand Prix' },
      { key: 'kills', label: 'Eliminations to win', values: [3, 5, 8], def: 1, when: (n, o) => o.mode === 'Combat' },
      { key: 'cls', label: 'Speed class', values: Object.keys(CLASSES), def: 1, when: (n, o) => o.mode !== 'Zone' },
      { key: 'cpus', label: 'CPU rivals', values: [7, 5, 3, 1, 0], when: (n, o) => o.mode !== 'Zone' },
      { key: 'skill', label: 'CPU skill', values: ['Rookie', 'Pro', 'Elite'], def: 1, when: (n, o) => o.mode !== 'Zone' },
      { key: 'ship1', label: 'P1 ship', values: SHIPS.map((s) => s.name), def: 0 },
      { key: 'ship2', label: 'P2 ship', values: SHIPS.map((s) => s.name), def: 3, when: (n) => n >= 2 },
      { key: 'weapons', label: 'Weapons', values: ['On', 'Off'], when: (n, o) => o.mode === 'Race' || o.mode === 'Grand Prix' },
      { key: 'auto', label: 'Auto-thrust', values: ['Off', 'On'] },
      { key: 'mirror', label: 'Mirror tracks', values: ['Off', 'On'] },
    ],
    help: [['LS', 'Steer'], ['A', 'Thrust'], ['L2', 'Left airbrake (R2 right, both = brake)'], ['L1', 'Side-shift left (R1 right)'], ['X', 'Fire weapon'], ['B', 'Absorb weapon into energy'], ['Y', 'In the air: barrel roll (boost on landing) · on the ground: Overdrive']],
    song: SONG,
    icon(g, w, h, t) {
      const sk = g.createLinearGradient(0, 0, 0, h * 0.45); sk.addColorStop(0, '#06021a'); sk.addColorStop(1, '#8a2a8a');
      g.fillStyle = sk; g.fillRect(0, 0, w, h * 0.45);
      g.fillStyle = '#0c1030'; g.fillRect(0, h * 0.45, w, h * 0.55);
      for (let i = 0; i < 12; i++) {
        const z1 = 1 + i - (t * 4 % 1), z2 = z1 + 1, y1 = h * 0.45 + h * 0.55 * (1 / z1), y2 = h * 0.45 + h * 0.55 * (1 / z2);
        const w1 = w * 0.6 / z1, w2 = w * 0.6 / z2;
        g.fillStyle = i % 2 ? '#00e5ff' : '#ff2bd6';
        g.beginPath(); g.moveTo(w / 2 - w1 * 1.1, y1); g.lineTo(w / 2 + w1 * 1.1, y1); g.lineTo(w / 2 + w2 * 1.1, y2); g.lineTo(w / 2 - w2 * 1.1, y2); g.fill();
        g.fillStyle = '#2a2a3c'; g.beginPath(); g.moveTo(w / 2 - w1, y1); g.lineTo(w / 2 + w1, y1); g.lineTo(w / 2 + w2, y2); g.lineTo(w / 2 - w2, y2); g.fill();
      }
      drawShip(g, w / 2 + Math.sin(t * 2) * w * 0.1, h * 0.86, w / 600, SHIPS[0], { h: 0, bank: Math.cos(t * 2) * 0.15, roll: 0, t, boost: true });
    },
    create(env) { return new Game(env); },
  });
})();
