'use strict';
// Crackpot Rally: top-down wacky racing. Eight original racers, each with three
// gadgets of their own, paid for with cogs collected on the track. Drift for
// mini-turbos, launch off ramps, sneak through shortcuts. Modes: Race, Cup
// (four tracks with points) and Showdown (shared screen: fall behind the
// leader and you are out of the round).
(() => {
  const CAR_R = 20, CAR_S = 1.25;
  const RACERS = [
    { name: 'Prof. Sprocket', car: 'Steam-O-Tron', c: '#c08040', t: 'steam', spd: 3, acc: 4, hnd: 3, wt: 3, g: [['glove', 'Punch Glove'], ['oil', 'Grease Slick'], ['boost', 'Full Steam']] },
    { name: 'Granny Thunder', car: 'Rocking Rocket', c: '#ff6fa8', t: 'rocker', spd: 4, acc: 3, hnd: 3, wt: 2, g: [['missile', 'Knitting Needles'], ['mine', 'Grumpy Cat'], ['boost', 'Afterburner Nap']] },
    { name: 'Baron Bluster', car: 'Sky Bluster', c: '#4a7aff', t: 'plane', spd: 4, acc: 3, hnd: 4, wt: 2, g: [['tornado', 'Prop Gust'], ['smoke', 'Smoke Screen'], ['fly', 'Take Off!']] },
    { name: 'Mudslide Moe', car: 'Mud Mauler', c: '#6aa020', t: 'truck', spd: 3, acc: 3, hnd: 2, wt: 5, g: [['pie', 'Mud Pie'], ['mine', 'Boulder Drop'], ['rampage', 'Stampede']] },
    { name: 'Dina Mite', car: 'Kaboom Cart', c: '#ff3a2a', t: 'cart', spd: 4, acc: 4, hnd: 3, wt: 3, g: [['missile', 'Dynamite Toss'], ['mine', 'Landmine'], ['anvil', 'Big Bang']] },
    { name: 'Count Cruise', car: 'Midnight Cruiser', c: '#3a3550', t: 'hearse', spd: 5, acc: 2, hnd: 3, wt: 4, g: [['magnet', 'Bat Swarm'], ['smoke', 'Graveyard Fog'], ['ghost', 'Phantom Ride']] },
    { name: 'Chef Gusto', car: 'Gusto Grill', c: '#ffd23a', t: 'foodtruck', spd: 3, acc: 3, hnd: 3, wt: 4, g: [['pie', 'Pizza Toss'], ['oil', 'Olive Oil'], ['shield', 'Pan Shield']] },
    { name: 'Sparky & Spokes', car: 'Twin Turbo', c: '#2ad4ff', t: 'bike', spd: 3, acc: 5, hnd: 5, wt: 1, g: [['shrink', 'Shrink Ray'], ['oil', 'Banana Peels'], ['warp', 'Warp Pedal']] },
  ];
  const COST = [1, 2, 3];

  const TRACKS = [
    {
      name: 'Gearbox Gulch',
      th: { ground: '#d9944a', dots: '#c07a38', road: '#6a5a50', curb: ['#ffffff', '#d03020'], dirt: '#a86a38', pit: '#2a1408', pitRim: '#5a3018', deco: ['rock', 'cactus', 'rock', 'skull'] },
      w: 190,
      pts: [[600, 1900], [600, 1000], [850, 550], [1500, 450], [1900, 660], [2300, 520], [3000, 500], [3250, 900], [2950, 1350], [2300, 1350], [2100, 1750], [2650, 1900], [2700, 2250], [1500, 2300], [1100, 1900], [850, 2250]],
      feats: [['cogs', 0.03], ['boost', 0.1, 0], ['ramp', 0.17, 1], ['cogs', 0.26], ['mud', 0.33, -1], ['boulder', 0.43], ['cogs', 0.5], ['boost', 0.58, 1], ['ramp', 0.7, 1], ['cogs', 0.78], ['mud', 0.86, 1], ['cogs', 0.93]],
      cuts: [{ a: 0.355, b: 0.47, via: [2050, 1150], w: 120, feats: [['ramp', 0.3, 1]] }],
      pits: [[1900, 1100, 120], [1250, 1250, 160]],
    },
    {
      name: 'Spookywood Swamp',
      th: { ground: '#2e4a2a', dots: '#26402a', road: '#4a4048', curb: ['#c0a0ff', '#402060'], dirt: '#5a4a30', pit: '#1a3a30', pitRim: '#2a5a40', deco: ['deadtree', 'deadtree', 'grave', 'pumpkin'], fog: true },
      w: 180,
      pts: [[700, 700], [1600, 500], [2600, 600], [3200, 1000], [3100, 1700], [2500, 1900], [2100, 1500], [1600, 1500], [1300, 2000], [700, 2100], [400, 1500]],
      feats: [['cogs', 0.04], ['boost', 0.12, -1], ['mud', 0.2, 1], ['cogs', 0.28], ['ramp', 0.38, 1], ['cogs', 0.46], ['mud', 0.55, -1], ['boulder', 0.62], ['cogs', 0.7], ['boost', 0.78, 1], ['cogs', 0.88]],
      cuts: [{ a: 0.12, b: 0.27, via: [2100, 1000], w: 110, feats: [['ramp', 0.45, 1]] }, { a: 0.72, b: 0.92, via: [1000, 1400], w: 110, feats: [] }],
      pits: [[2100, 1050, 150], [1000, 1450, 130], [1800, 1100, 110]],
    },
    {
      name: 'Frostbite Pass',
      th: { ground: '#e8f0f8', dots: '#d0dceb', road: '#7a8494', curb: ['#ffffff', '#2a6aff'], dirt: '#b8d8f0', pit: '#1a3a6a', pitRim: '#8ab8e0', deco: ['pine', 'pine', 'snowman', 'rock'], iceCut: true },
      w: 185,
      pts: [[500, 1200], [800, 500], [1600, 400], [2000, 900], [2500, 450], [3300, 700], [3300, 1500], [2700, 1600], [2500, 2200], [1700, 2250], [1400, 1700], [900, 2100]],
      feats: [['cogs', 0.03], ['ice', 0.12, 0.05], ['cogs', 0.2], ['ramp', 0.3, 1], ['boost', 0.38, 0], ['cogs', 0.45], ['ice', 0.55, 0.05], ['boulder', 0.63], ['cogs', 0.7], ['mud', 0.78, 1], ['cogs', 0.88], ['boost', 0.94, -1]],
      cuts: [{ a: 0.6, b: 0.8, via: [2200, 1700], w: 140, feats: [], ice: true }],
      pits: [[2150, 1400, 130], [1100, 1300, 140]],
    },
    {
      name: 'Carnival Coast',
      th: { ground: '#f0d890', dots: '#e0c478', road: '#8a6a4a', curb: ['#ffffff', '#ff40a0'], dirt: '#c89a60', pit: '#2a8ad6', pitRim: '#9ad8ff', deco: ['palm', 'palm', 'balloon', 'tent'], planks: true },
      w: 185,
      pts: [[600, 600], [1400, 700], [1700, 400], [2600, 450], [3200, 800], [2900, 1300], [3300, 1800], [2800, 2250], [1900, 2000], [1500, 2300], [700, 2100], [900, 1400]],
      feats: [['cogs', 0.03], ['boost', 0.1, 1], ['cogs', 0.18], ['ramp', 0.26, 1], ['mud', 0.35, -1], ['cogs', 0.42], ['boulder', 0.5], ['ramp', 0.6, 1], ['cogs', 0.68], ['boost', 0.76, -1], ['cogs', 0.85], ['mud', 0.92, 1]],
      cuts: [{ a: 0.34, b: 0.52, via: [2300, 1250], w: 115, feats: [['ramp', 0.25, 1], ['ramp', 0.7, 1]] }],
      pits: [[2250, 1250, 230], [1450, 1450, 170]],
    },
  ];

  const SONG = {
    bpm: 150,
    tracks: [
      { wave: 'square', vol: 0.05, notes: 'C5 . E5 G5 . E5 C5 . D5 . F5 A5 . F5 D5 . E5 . G5 C6 . G5 E5 . D5 C5 B4 A4 G4 . . . C5 . E5 G5 . E5 C5 . F5 . A5 C6 . A5 F5 . G5 . F5 E5 D5 . G4 . C5 - - . . . . .' },
      { wave: 'triangle', vol: 0.14, notes: 'C3 . G2 . C3 . G2 . D3 . A2 . D3 . A2 . E3 . B2 . C3 . G2 . G2 . D3 . G2 . B2 . C3 . G2 . C3 . G2 . F2 . C3 . F2 . C3 . G2 . D3 . G2 . D3 . C3 . G2 . C3 . . .' },
      { wave: 'drum', vol: 0.1, notes: 'k . h s k . h s k . h s k k h s' },
    ],
  };

  // ---------------------------------------------------------------- track
  function catmull(pts, perSeg) {
    const out = [], n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), steps = Math.max(4, Math.round(len / perSeg));
      for (let s = 0; s < steps; s++) {
        const t = s / steps, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    return out;
  }

  const COG_SPRITES = {};

  class Track {
    constructor(def) {
      this.def = def; this.th = def.th; this.w = def.w;
      const c = this.c = catmull(def.pts, 26);
      const N = this.N = c.length;
      this.tan = c.map((p, i) => { const a = c[(i - 1 + N) % N], b = c[(i + 1) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
      this.path = new Path2D();
      c.forEach((p, i) => (i ? this.path.lineTo(p[0], p[1]) : this.path.moveTo(p[0], p[1])));
      this.path.closePath();
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const p of c) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      this.bx0 = x0 - 500; this.by0 = y0 - 500; this.bx1 = x1 + 500; this.by1 = y1 + 500;
      // shortcuts
      this.cuts = (def.cuts || []).map((ct) => {
        const ia = Math.round(ct.a * N) % N, ib = Math.round(ct.b * N) % N;
        const A = c[ia], B = c[ib], V = ct.via, ta = this.tan[ia], tb = this.tan[ib];
        // Catmull-Rom through the main track tangents so both ends join smoothly
        const ctrl = [[A[0] - ta[0] * 160, A[1] - ta[1] * 160], A, V, B, [B[0] + tb[0] * 160, B[1] + tb[1] * 160]];
        const pts = [];
        for (let s = 1; s <= 2; s++) {
          const p0 = ctrl[s - 1], p1 = ctrl[s], p2 = ctrl[s + 1], p3 = ctrl[s + 2];
          const steps = Math.max(4, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 24));
          for (let k = 0; k < steps + (s === 2 ? 1 : 0); k++) {
            const t = k / steps, t2 = t * t, t3 = t2 * t;
            const f = (a, b, cc, d) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
            pts.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
          }
        }
        const n = pts.length - 1;
        const span = (ib - ia + N) % N;
        const path = new Path2D(); pts.forEach((p, i) => (i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1])));
        const tan = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
        return { pts, tan, w: ct.w, ia, ib, span, path, ice: !!ct.ice, prog: (i) => (ia + span * i / n) % N };
      });
      // features
      this.ramps = []; this.gaps = []; this.boosts = []; this.muds = []; this.ices = []; this.cogs = []; this.boulders = [];
      const across = (x, y, tx, ty, w, d) => ({ x, y, tx, ty, w, d });
      const addFeat = (f, P, T, W, prog) => {
        const [type, t0, side] = f;
        let i = Math.round(t0 * (P.length - 1)) % P.length;
        if (type === 'ramp' && P === this.c) {
          // ramps only on straights, so the landing is on the road
          const bendAt = (j) => { const a = T[j % P.length], b = T[(j + 14) % P.length]; return Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])); };
          let best = i, bb = 9;
          for (let k = 0; k < 40; k++) { const v = bendAt(i + k); if (v < bb) { bb = v; best = (i + k) % P.length; } if (v < 0.2) break; }
          i = best;
        }
        const [x, y] = P[i], [tx, ty] = T[i], nx = -ty, ny = tx;
        if (type === 'ramp') {
          this.ramps.push(across(x, y, tx, ty, W, 46));
          if (side) { const j = Math.min(P.length - 1, i + 4); this.gaps.push(across(P[j][0], P[j][1], T[j][0], T[j][1], W + 30, 110)); }
        } else if (type === 'boost') { const o = (side || 0) * W * 0.25; this.boosts.push(across(x + nx * o, y + ny * o, tx, ty, W * 0.4, 70)); }
        else if (type === 'mud') { const o = (side || 0) * W * 0.22; this.muds.push({ x: x + nx * o, y: y + ny * o, r: W * 0.32 }); }
        else if (type === 'ice') { const n2 = Math.round((side || 0.05) * this.N); for (let k = 0; k < n2; k += 3) { const q = P[(i + k) % P.length]; this.ices.push({ x: q[0], y: q[1], r: W * 0.6 }); } }
        else if (type === 'cogs') { for (const o of [-0.28, 0, 0.28]) this.cogs.push({ x: x + nx * o * W, y: y + ny * o * W, t: 0 }); }
        else if (type === 'boulder') this.boulders.push({ cx: x, cy: y, nx, ny, w: W, ph: rand(0, TAU), x, y, r: 30 });
        void prog;
      };
      for (const f of def.feats) addFeat(f, c, this.tan, this.w);
      for (const ct of this.cuts) {
        for (const f of (def.cuts[this.cuts.indexOf(ct)].feats || [])) addFeat(f, ct.pts, ct.tan, ct.w);
        if (ct.ice) for (let k = 2; k < ct.pts.length - 2; k += 2) this.ices.push({ x: ct.pts[k][0], y: ct.pts[k][1], r: ct.w * 0.7 });
      }
      this.pits = def.pits.map(([x, y, r]) => ({ x, y, r })).filter((p) => !this.onAnyRoad(p.x, p.y, p.r - 20));
      // barriers on the outside of sharp turns
      this.barriers = [];
      for (let i = 0; i < N; i += 2) {
        const a = this.tan[(i - 5 + N) % N], b = this.tan[(i + 5) % N];
        const turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
        if (Math.abs(turn) < 0.55) continue;
        const [tx, ty] = this.tan[i], side = -Math.sign(turn);
        const x = c[i][0] + -ty * side * (this.w / 2 + 34), y = c[i][1] + tx * side * (this.w / 2 + 34);
        if (this.onAnyRoad(x, y, 30)) continue;
        this.barriers.push({ x, y, r: 14, k: Math.floor(i / 2) % 2 });
      }
      // scenery
      const r = seeded(def.name.length * 991);
      this.deco = [];
      for (let k = 0, tries = 0; k < 170 && tries < 3000; tries++) {
        const x = r.range(this.bx0, this.bx1), y = r.range(this.by0, this.by1);
        if (this.onAnyRoad(x, y, 70) || this.pits.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + 30)) continue;
        this.deco.push({ x, y, k: r.pick(this.th.deco), s: r.range(0.8, 1.3), r: 18 });
        k++;
      }
      // tiled ground pattern
      const pc = makeCanvas(128, 128), pg = pc.getContext('2d');
      pg.fillStyle = this.th.ground; pg.fillRect(0, 0, 128, 128);
      pg.fillStyle = this.th.dots;
      for (let k = 0; k < 26; k++) { pg.beginPath(); pg.arc(r.range(0, 128), r.range(0, 128), r.range(2, 6), 0, TAU); pg.fill(); }
      this.patCanvas = pc;
      // minimap
      const s = 170 / Math.max(this.bx1 - this.bx0, this.by1 - this.by0);
      this.mm = { s, w: (this.bx1 - this.bx0) * s, h: (this.by1 - this.by0) * s };
      { const cv = this.mm.cv = makeCanvas(Math.ceil(this.mm.w), Math.ceil(this.mm.h)), g = cv.getContext('2d');
        g.scale(s, s); g.translate(-this.bx0, -this.by0); g.lineJoin = 'round';
        g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 40; g.stroke(this.path);
        for (const ct of this.cuts) { g.strokeStyle = 'rgba(255,220,150,0.6)'; g.lineWidth = 28; g.stroke(ct.path); } }
      this.bake();
    }
    // The ground, road and fixed track features are painted once into 512px
    // tiles, so a frame copies a few images instead of stroking the whole track
    // (which is far too slow on a TV). Tiles exist only where there is road.
    bake() {
      const TS = this.TS = 512;
      this.tiles = new Map();
      const need = new Set();
      const mark = (x, y, m) => {
        for (let tx = Math.floor((x - m) / TS); tx <= Math.floor((x + m) / TS); tx++)
          for (let ty = Math.floor((y - m) / TS); ty <= Math.floor((y + m) / TS); ty++) need.add(tx + ',' + ty);
      };
      for (const p of this.c) mark(p[0], p[1], this.w / 2 + 40);
      for (const ct of this.cuts) for (const p of ct.pts) mark(p[0], p[1], ct.w / 2 + 30);
      for (const p of this.pits) mark(p.x, p.y, p.r + 14);
      for (const m of this.muds) mark(m.x, m.y, m.r + 4);
      for (const ic of this.ices) mark(ic.x, ic.y, ic.r + 4);
      for (const key of need) {
        const [tx, ty] = key.split(',').map(Number);
        const cv = makeCanvas(TS + 4, TS + 4), g = cv.getContext('2d');
        g.translate(-tx * TS + 2, -ty * TS + 2);
        g.fillStyle = g.createPattern(this.patCanvas, 'repeat');
        g.fillRect(tx * TS - 2, ty * TS - 2, TS + 4, TS + 4);
        this.drawStatic(g);
        this.tiles.set(key, cv);
      }
    }
    drawTiles(g, x0, y0, x1, y1) {
      const TS = this.TS;
      for (let tx = Math.floor(x0 / TS); tx <= Math.floor(x1 / TS); tx++)
        for (let ty = Math.floor(y0 / TS); ty <= Math.floor(y1 / TS); ty++) {
          const cv = this.tiles.get(tx + ',' + ty);
          // 1px overlap hides seams between tiles when scaled
          if (cv) g.drawImage(cv, 1, 1, TS + 2, TS + 2, tx * TS - 1, ty * TS - 1, TS + 2, TS + 2);
        }
    }
    drawStatic(g) {
      const T = this, th = this.th;
      for (const p of T.pits) {
        g.fillStyle = th.pitRim; g.beginPath(); g.arc(p.x, p.y, p.r + 10, 0, TAU); g.fill();
        g.fillStyle = th.pit; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill();
      }
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const ct of T.cuts) {
        g.strokeStyle = shade(th.dirt, -0.3); g.lineWidth = ct.w + 14; g.stroke(ct.path);
        g.strokeStyle = th.dirt; g.lineWidth = ct.w; g.stroke(ct.path);
      }
      g.lineWidth = T.w + 26; g.strokeStyle = th.curb[0]; g.stroke(T.path);
      g.setLineDash([34, 34]); g.strokeStyle = th.curb[1]; g.stroke(T.path); g.setLineDash([]);
      g.lineWidth = T.w; g.strokeStyle = th.road; g.stroke(T.path);
      if (th.planks) { g.setLineDash([4, 20]); g.lineWidth = T.w - 10; g.strokeStyle = 'rgba(0,0,0,0.15)'; g.stroke(T.path); g.setLineDash([]); }
      g.lineWidth = 4; g.setLineDash([26, 26]); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.stroke(T.path); g.setLineDash([]);
      g.lineCap = 'butt';
      { const [sx, sy] = T.c[0], [tx, ty] = T.tan[0];
        g.save(); g.translate(sx, sy); g.rotate(Math.atan2(ty, tx));
        for (let k = 0; k < 10; k++) for (let m = 0; m < 2; m++) { g.fillStyle = (k + m) % 2 ? '#fff' : '#111'; g.fillRect(-12 + m * 12, -T.w / 2 + k * T.w / 10, 12, T.w / 10); }
        g.restore(); }
      const rectDraw = (r, fn) => { g.save(); g.translate(r.x, r.y); g.rotate(Math.atan2(r.ty, r.tx)); fn(r); g.restore(); };
      for (const ic of T.ices) { g.fillStyle = 'rgba(200,240,255,0.45)'; g.beginPath(); g.arc(ic.x, ic.y, ic.r * 0.8, 0, TAU); g.fill(); }
      for (const gp of T.gaps) rectDraw(gp, (r) => { g.fillStyle = th.pit; g.fillRect(-r.d / 2, -r.w / 2, r.d, r.w); g.fillStyle = th.pitRim; g.fillRect(-r.d / 2, -r.w / 2, 6, r.w); g.fillRect(r.d / 2 - 6, -r.w / 2, 6, r.w); });
      for (const rp of T.ramps) rectDraw(rp, (r) => {
        const gr = g.createLinearGradient(-r.d / 2, 0, r.d / 2, 0); gr.addColorStop(0, '#8a5a2a'); gr.addColorStop(1, '#e0b070');
        g.fillStyle = gr; g.fillRect(-r.d / 2, -r.w / 2, r.d, r.w);
        g.fillStyle = '#ffd020'; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(-10, k * r.w / 6 - 10); g.lineTo(10, k * r.w / 6); g.lineTo(-10, k * r.w / 6 + 10); g.fill(); }
      });
      for (const m of T.muds) { g.fillStyle = '#5a3a1a'; g.beginPath(); g.ellipse(m.x, m.y, m.r, m.r * 0.75, 0.5, 0, TAU); g.fill(); g.fillStyle = '#7a5030'; g.beginPath(); g.ellipse(m.x - 8, m.y - 6, m.r * 0.5, m.r * 0.3, 0.5, 0, TAU); g.fill(); }
    }
    onAnyRoad(x, y, extra) {
      for (const p of this.c) if (Math.hypot(p[0] - x, p[1] - y) < this.w / 2 + extra) return true;
      for (const ct of this.cuts) for (const p of ct.pts) if (Math.hypot(p[0] - x, p[1] - y) < ct.w / 2 + extra) return true;
      return false;
    }
    // nearest point on the main loop near a hint index, plus shortcut check
    locate(x, y, hint, full) {
      const N = this.N, c = this.c;
      let bi = hint, bd = 1e9;
      const range = full ? N : 30;
      for (let k = -range; k <= range; k++) {
        const i = ((hint + k) % N + N) % N, p = c[i];
        const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
        if (d < bd) { bd = d; bi = i; }
        if (full && k >= N / 2) break;
      }
      let res = { idx: bi, d: Math.sqrt(bd), w: this.w, cut: null, tan: this.tan[bi] };
      for (const ct of this.cuts) {
        let ci = -1, cd = 1e9;
        for (let i = 0; i < ct.pts.length; i++) { const p = ct.pts[i]; const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y); if (d < cd) { cd = d; ci = i; } }
        cd = Math.sqrt(cd);
        if (cd < ct.w / 2 && cd < res.d) res = { idx: Math.round(ct.prog(ci)) % N, d: cd, w: ct.w, cut: ct, ci, tan: ct.tan[ci] };
      }
      return res;
    }
  }
  function inRect(px, py, r) {
    const dx = px - r.x, dy = py - r.y, a = dx * r.tx + dy * r.ty, b = -dx * r.ty + dy * r.tx;
    return Math.abs(a) < r.d / 2 && Math.abs(b) < r.w / 2;
  }

  // ---------------------------------------------------------------- cars
  class Car {
    constructor(def, idx) {
      this.def = def; this.idx = idx;
      this.maxV = 500 + def.spd * 22; this.accel = 360 + def.acc * 45; this.turn = 2.4 + def.hnd * 0.22; this.mass = 0.7 + def.wt * 0.25;
      this.ctl = { steer: 0, tx: null, gas: false, brake: false, drift: false, hop: false, g: [false, false, false] };
      this.ai = { off: rand(-0.25, 0.25), cut: Math.random() < 0.6, skill: 0.7, gT: rand(1, 3), look: randi(5, 9) };
      this.banner = new Banner();
    }
    place(x, y, ang, idx) {
      Object.assign(this, {
        x, y, ang, vx: 0, vy: 0, z: 0, vz: 0, idx0: idx, prog: idx, lap: 0, maxProg: 0, finished: false, finishT: 0, place: 1,
        cogs: 0, spinT: 0, splatT: 0, shrinkT: 0, flyT: 0, rampT: 0, ghostT: 0, shieldT: 0, boostT: 0, magT: 0, slowT: 0,
        driftT: 0, drifting: false, mini: 0, trick: 0, tricked: false, fallT: 0, safeIdx: idx, invT: 0, offT: 0, t: 0, out: false, bestLap: 0, lapStart: 0,
        onCut: null, half: false, airT: 0,
      });
    }
    get speed() { return Math.hypot(this.vx, this.vy); }
  }

  class Game {
    constructor(env) {
      this.env = env; this.opts = env.opts;
      this.mode = this.opts.mode || 'Race';
      this.laps = this.opts.laps || 3;
      this.pointSteer = this.opts.steer !== 'Classic';
      const P = env.players;
      const picks = [this.opts.racer1, this.opts.racer2].map((n) => RACERS.findIndex((r) => r.name === n));
      if (picks[0] < 0) picks[0] = 0;
      if (picks[1] < 0 || picks[1] === picks[0]) picks[1] = (picks[0] + 4) % RACERS.length;
      this.cars = [];
      P.forEach((p, i) => { const c = new Car(RACERS[picks[i]], i); c.human = true; c.dev = p.dev; c.pidx = i; c.pcolor = p.color; this.cars.push(c); });
      const maxCars = this.mode === 'Showdown' ? 4 : 6;
      const cpuN = Math.min(this.opts.cpus === undefined ? 5 : this.opts.cpus, maxCars - P.length);
      const rest = shuffle(RACERS.filter((r, i) => !picks.slice(0, P.length).includes(i)));
      const skill = { Easy: 0.45, Medium: 0.72, Hard: 0.95 }[this.opts.skill] || 0.72;
      for (let i = 0; i < Math.max(this.mode === 'Showdown' && P.length === 1 ? 1 : 0, cpuN); i++) { const c = new Car(rest[i], this.cars.length); c.ai.skill = clamp(skill + rand(-0.1, 0.06), 0.2, 1); this.cars.push(c); }
      this.humans = this.cars.filter((c) => c.human);
      this.trackList = this.mode === 'Cup' ? TRACKS.map((t, i) => i) : [Math.max(0, TRACKS.findIndex((t) => t.name === this.opts.track))];
      if (this.opts.track === 'Random' && this.mode !== 'Cup') this.trackList = [randi(0, TRACKS.length - 1)];
      this.cupIdx = 0; this.cupPts = this.cars.map(() => 0);
      this.sdPts = this.cars.map(() => 0); this.sdGoal = this.opts.points || 3;
      this.engines = this.humans.map(() => Sound.loop('square'));
      this.loadTrack(this.trackList[0]);
    }
    destroy() { for (const e of this.engines) e.stop(); }
    onPause(p) { if (p) for (const e of this.engines) e.set(50, 0); }

    loadTrack(i) {
      this.trk = new Track(TRACKS[i]);
      this.pattern = null;
      this.parts = new Particles(); this.shake = new Shake();
      this.projs = []; this.drops = []; this.clouds = []; this.anvils = [];
      this.time = 0; this.raceT = 0; this.finishOrder = [];
      this.state = 'count'; this.stateT = 3.4;
      this.gridCars();
      this.updatePlaces();
      if (this.mode === 'Showdown') this.sdCam = null;
    }
    gridCars(fromIdx, winner) {
      const T = this.trk, N = T.N;
      const order = this.cars.slice();
      if (!winner) order.sort((a, b) => (a.human ? 0.5 : Math.random()) - (b.human ? 0.5 : Math.random()));
      else { order.splice(order.indexOf(winner), 1); order.unshift(winner); }
      order.forEach((c, k) => {
        const row = Math.floor(k / 2), col = k % 2 ? 1 : -1;
        const idx = (((fromIdx || 0) - 2 - row * 3) % N + N) % N, [x, y] = T.c[idx], [tx, ty] = T.tan[idx];
        const keep = { lap: c.lap, bestLap: c.bestLap };
        c.place(x - ty * col * T.w * 0.22, y + tx * col * T.w * 0.22, Math.atan2(ty, tx), idx);
        if (fromIdx !== undefined) { c.lap = keep.lap; c.bestLap = keep.bestLap; }
        c.prog = idx - N; c.safeIdx = idx; // start just behind the line
        if (fromIdx !== undefined) c.prog = fromIdx - 2 - row * 3;
      });
    }

    // ------------------------------------------------------------ update
    update(dt) {
      this.time += dt;
      this.parts.update(dt); this.shake.update(dt);
      for (const c of this.cars) { c.banner.update(dt); c.t += dt; }
      if (this.state === 'count') {
        const b = Math.ceil(this.stateT - 0.4);
        this.stateT -= dt;
        const n = Math.ceil(this.stateT - 0.4);
        if (n !== b && n >= 1) Sound.blip();
        if (this.stateT <= 0.4) { this.state = 'race'; Sound.bell(2); for (const c of this.cars) c.lapStart = 0; }
        this.updateEngines();
        return;
      }
      if (this.state === 'stand') {
        this.stateT -= dt;
        if (this.stateT <= 0 || (this.stateT < 5 && this.humans.some((h) => h.dev.ctl.pressed.A))) { this.cupIdx++; this.loadTrack(this.trackList[this.cupIdx]); }
        return;
      }
      if (this.state === 'sdReset') {
        this.stateT -= dt;
        if (this.stateT <= 0) { const w = this.sdWinner; this.gridCars(w ? w.idx0 : 0, w); for (const c of this.cars) { c.out = false; } this.sdCam = null; this.state = 'count'; this.stateT = 2.4; }
        return;
      }
      this.raceT += dt;
      for (const c of this.cars) {
        if (c.out) continue;
        if (c.human && !c.finished && this.state === 'race') this.humanCtl(c); else this.aiCtl(c, dt);
        this.physics(c, dt);
        this.gadgets(c);
      }
      this.collide();
      this.updateObjects(dt);
      this.updatePlaces();
      if (this.mode === 'Showdown') this.showdown(dt);
      else if (this.state === 'race') {
        for (const h of this.humans) if (h.finished) h.autoT = 1;
        if (this.humans.every((h) => h.finished)) { this.state = 'post'; this.stateT = 3; }
      } else if (this.state === 'post') { this.stateT -= dt; if (this.stateT <= 0) this.finishRace(); }
      this.updateEngines();
    }
    updateEngines() {
      this.humans.forEach((c, i) => {
        const e = this.engines[i]; if (!e) return;
        if (Hub.paused || this.state === 'stand' || c.out || c.fallT > 0) { e.set(50, 0); return; }
        const s = c.speed / c.maxV;
        e.set(45 + s * 110 + (c.boostT > 0 ? 30 : 0), 0.025 + s * 0.02);
      });
    }

    humanCtl(c) {
      const d = c.dev.ctl, k = c.ctl;
      if (this.pointSteer) {
        const m = Math.hypot(d.mx, d.my);
        k.tx = m > 0.35 ? Math.atan2(d.my, d.mx) : null; k.steer = 0;
      } else { k.tx = null; k.steer = d.mx; }
      k.gas = !!d.held.A || (this.opts.auto === 'On' && !d.held.X);
      k.brake = !!d.held.X; k.drift = !!(d.held.R2 || d.held.L2); k.hop = !!d.pressed.L1;
      k.g = [!!d.pressed.B, !!d.pressed.Y, !!d.pressed.R1];
    }

    aiCtl(c, dt) {
      const T = this.trk, k = c.ctl, ai = c.ai, N = T.N;
      const look = Math.round(ai.look * 0.6) + Math.round(c.speed / 120);
      let tx, ty;
      if (c.onCut) {
        const ct = c.onCut, ci = Math.min(ct.pts.length - 1, c.cutI + Math.round(look * 0.8));
        if (ci >= ct.pts.length - 1) { const j = (ct.ib + 2) % N; [tx, ty] = T.c[j]; } else [tx, ty] = ct.pts[ci];
      } else {
        let i = (c.safeIdx + look) % N;
        // take a shortcut?
        for (const ct of T.cuts) {
          const d = (ct.ia - c.safeIdx + N) % N;
          if (d > 0 && d < look + 3 && ai.cut && c.flyT <= 0) { i = -1; [tx, ty] = ct.pts[Math.min(ct.pts.length - 1, 4)]; break; }
        }
        if (i >= 0 && c.offD > T.w * 0.4) { const j = (c.safeIdx + 3) % N; [tx, ty] = T.c[j]; i = -1; }
        if (i >= 0) {
          const [px, py] = T.c[i], [qx, qy] = T.tan[i];
          tx = px - qy * ai.off * T.w * 0.5; ty = py + qx * ai.off * T.w * 0.5;
          // chase cogs a little
          for (const cg of T.cogs) if (cg.t <= 0 && Math.hypot(cg.x - tx, cg.y - ty) < 90 && c.cogs < 6) { tx = cg.x; ty = cg.y; break; }
          for (const m of T.muds) if (Math.hypot(m.x - tx, m.y - ty) < m.r) { tx += (tx - m.x) * 0.8; ty += (ty - m.y) * 0.8; }
          for (const dr of this.drops) if (dr.owner !== c && Math.hypot(dr.x - tx, dr.y - ty) < 50) { tx += -qy * 60; ty += qx * 60; }
        }
      }
      const want = Math.atan2(ty - c.y, tx - c.x), diff = angDiff(c.ang, want);
      k.tx = null; k.steer = clamp(diff * 2.5, -1, 1);
      if (c.splatT > 0) k.steer += Math.sin(c.t * 5) * 0.6;
      k.gas = true;
      k.brake = Math.abs(diff) > 1.2 && c.speed > 230;
      if (!c.onCut) {
        const a = T.tan[c.safeIdx], b2 = T.tan[(c.safeIdx + 9) % N];
        const bend = Math.abs(Math.atan2(a[0] * b2[1] - a[1] * b2[0], a[0] * b2[0] + a[1] * b2[1]));
        if (bend > 0.9 && c.speed > c.maxV * (0.95 - bend * 0.25 + ai.skill * 0.1)) { k.gas = false; if (bend > 1.3) k.brake = true; }
      }
      // unstick: back up when pinned against something
      if (this.state === 'race' && c.speed < 70 && c.fallT <= 0 && c.spinT <= 0) ai.stuckT = (ai.stuckT || 0) + dt; else ai.stuckT = 0;
      if (ai.stuckT > 0.8) { ai.revT = 0.9; ai.stuckT = 0; }
      if (ai.revT > 0) { ai.revT -= dt; k.gas = false; k.brake = true; k.steer = -Math.sign(diff || 1); k.drift = false; k.g = [false, false, false]; return; }
      k.drift = Math.abs(diff) > 0.5 && c.speed > 330 && ai.skill > 0.5;
      k.hop = false; k.g = [false, false, false];
      if (c.human) return; // autopilot after the finish
      ai.gT -= dt;
      if (ai.gT <= 0 && this.state === 'race') {
        ai.gT = rand(0.4, 1.4) / (0.5 + ai.skill);
        const ahead = this.nearestAhead(c, 500), behind = this.nearestBehind(c, 300);
        const g = c.def.g.map((x) => x[0]);
        const wants = (kind) => {
          if (['missile', 'magnet', 'shrink', 'tornado'].includes(kind)) return !!ahead;
          if (['glove', 'pie'].includes(kind)) return ahead && Math.abs(angDiff(c.ang, Math.atan2(ahead.y - c.y, ahead.x - c.x))) < 0.3;
          if (['oil', 'mine', 'smoke'].includes(kind)) return !!behind;
          if (kind === 'anvil') return c.place > 1;
          if (['boost', 'fly', 'warp', 'ghost', 'rampage', 'shield'].includes(kind)) return Math.abs(diff) < 0.3 || kind === 'shield';
          return false;
        };
        for (let s = 2; s >= 0; s--) if (c.cogs >= COST[s] && wants(g[s]) && Math.random() < 0.7) { k.g[s] = true; break; }
      }
    }
    nearestAhead(c, range) {
      let best = null, bd = range;
      for (const o of this.cars) {
        if (o === c || o.out || o.fallT > 0) continue;
        const dp = o.prog - c.prog; if (dp <= 0) continue;
        const d = Math.hypot(o.x - c.x, o.y - c.y);
        if (d < bd) { bd = d; best = o; }
      }
      return best;
    }
    nearestBehind(c, range) {
      for (const o of this.cars) { if (o === c || o.out) continue; if (o.prog < c.prog && Math.hypot(o.x - c.x, o.y - c.y) < range) return o; }
      return null;
    }

    physics(c, dt) {
      const T = this.trk, k = c.ctl;
      for (const key of ['spinT', 'splatT', 'shrinkT', 'flyT', 'rampT', 'ghostT', 'shieldT', 'boostT', 'magT', 'slowT', 'invT']) if (c[key] > 0) c[key] -= dt;
      if (c.fallT > 0) {
        c.fallT -= dt;
        if (c.fallT <= 0) {
          const i = ((c.safeIdx - 3) % T.N + T.N) % T.N, [x, y] = T.c[i], [tx, ty] = T.tan[i];
          c.x = x; c.y = y; c.ang = Math.atan2(ty, tx); c.vx = c.vy = 0; c.z = 0; c.vz = 0; c.invT = 1.5; c.onCut = null;
        }
        return;
      }
      const loc = T.locate(c.x, c.y, c.safeIdx, c.t % 1 < dt);
      const onRoad = loc.d < loc.w / 2 + 6;
      c.offD = Math.max(0, loc.d - loc.w / 2);
      c.onCut = loc.cut; c.cutI = loc.ci;
      // progress (unwrapped)
      const N = T.N;
      {
        let dIdx = loc.idx - ((c.prog % N) + N) % N;
        if (dIdx > N / 2) dIdx -= N; if (dIdx < -N / 2) dIdx += N;
        if (Math.abs(dIdx) < 40 || loc.cut) c.prog += dIdx;
        c.safeIdx = loc.idx;
      }
      // surfaces
      let maxV = c.maxV, grip = 9, accel = c.accel;
      const air = c.z > 0 || c.flyT > 0;
      if (!air) {
        if (!onRoad) { maxV *= 0.55; c.offT += dt; } else c.offT = 0;
        for (const m of T.muds) if (Math.hypot(c.x - m.x, c.y - m.y) < m.r) { maxV *= 0.5; if (Math.random() < 0.3) this.parts.add(c.x, c.y, rand(-60, 60), rand(-60, 60), 0.4, '#5a3a1a', 5); }
        for (const ic of T.ices) if (Math.hypot(c.x - ic.x, c.y - ic.y) < ic.r) { grip = 1.4; break; }
        for (const b of T.boosts) if (inRect(c.x, c.y, b)) { if (c.boostT < 0.8) { c.boostT = 0.9; if (c.human) Sound.zap(); } }
        for (const r of T.ramps) if (inRect(c.x, c.y, r) && c.speed > 180) { c.vz = 220 + c.speed * 0.3; c.z = 1; c.tricked = false; c.trick = 0; c.airT = 0; Sound.whoosh(); }
        for (const gp of T.gaps) if (inRect(c.x, c.y, gp)) this.fall(c);
        for (const pt of T.pits) if (Math.hypot(c.x - pt.x, c.y - pt.y) < pt.r - 10) this.fall(c);
        if (c.fallT > 0) return;
      }
      if (c.boostT > 0) maxV *= 1.4;
      if (c.shrinkT > 0) maxV *= 0.8;
      if (c.rampT > 0) maxV *= 1.12;
      if (c.slowT > 0) maxV *= 0.6;
      if (c.flyT > 0) maxV *= 1.15;
      const fx = Math.cos(c.ang), fy = Math.sin(c.ang);
      let fwd = c.vx * fx + c.vy * fy, lat = -c.vx * fy + c.vy * fx;
      const sp = Math.hypot(c.vx, c.vy);
      // steering
      if (c.spinT > 0) { c.ang += dt * 9; fwd *= Math.exp(-2 * dt); }
      else {
        let steer = k.steer;
        if (k.tx !== null) steer = clamp(angDiff(c.ang, k.tx) * 3, -1, 1);
        const rate = c.turn * clamp(Math.abs(fwd) / 220, 0, 1) * (c.drifting ? 1.35 : 1) * Math.sign(fwd || 1) * (c.z > 0 && c.flyT <= 0 ? 0.45 : 1);
        c.ang += steer * rate * dt;
        // drift and mini-turbo
        if (k.drift && Math.abs(steer) > 0.3 && sp > 260 && !air) {
          if (!c.drifting) { c.drifting = true; c.driftT = 0; c.driftDir = Math.sign(steer); }
          c.driftT += dt; grip = Math.min(grip, 2.2);
          if (Math.random() < 0.5) this.parts.add(c.x - fx * 18, c.y - fy * 18, rand(-30, 30), rand(-30, 30), 0.3, c.driftT > 1.6 ? '#ff9020' : c.driftT > 0.8 ? '#40a0ff' : '#ddd', 4);
        } else if (c.drifting) {
          c.drifting = false;
          if (c.driftT > 1.6) { c.boostT = Math.max(c.boostT, 1.1); this.say(c, 'SUPER TURBO!', '#ff9020'); Sound.zap(); }
          else if (c.driftT > 0.8) { c.boostT = Math.max(c.boostT, 0.6); if (c.human) Sound.zap(); }
        }
      }
      // throttle
      if (c.spinT <= 0) {
        if (k.gas) fwd += accel * dt * (fwd < maxV ? 1 : 0);
        if (k.brake) fwd -= (fwd > 0 ? 900 : 260) * dt;
        if (c.boostT > 0) fwd += accel * 1.5 * dt;
      }
      if (fwd > maxV) fwd = lerp(fwd, maxV, 1 - Math.exp(-3 * dt));
      if (fwd < -200) fwd = -200;
      if (!k.gas && !k.brake) fwd *= Math.exp(-0.8 * dt);
      if (!air) lat *= Math.exp(-grip * dt);
      const nfx = Math.cos(c.ang), nfy = Math.sin(c.ang);
      c.vx = nfx * fwd - nfy * lat; c.vy = nfy * fwd + nfx * lat;
      c.x += c.vx * dt; c.y += c.vy * dt;
      // vertical
      if (c.flyT > 0) { c.z = approach(c.z, 40, dt * 120); if (Math.random() < 0.4) this.parts.add(c.x, c.y, 0, 0, 0.5, 'rgba(255,255,255,0.7)', 7); }
      else if (c.z > 0 || c.vz > 0) {
        c.vz -= 700 * dt; c.z += c.vz * dt; c.airT += dt;
        if (k.hop && !c.tricked && c.airT > 0.05) { c.tricked = true; c.trick = 0.5; this.say(c, 'TRICK!', '#7dff5a'); }
        if (c.z <= 0) {
          c.z = 0; c.vz = 0;
          if (c.tricked) { c.boostT = Math.max(c.boostT, 0.9); Sound.powerup(); }
          if (c.airT > 0.4) { this.parts.burst(c.x, c.y, 10, this.trk.th.dots, 100, 0.4, 5); Sound.thud(); if (c.human) this.env.rumble(c.pidx, 0.4, 0.3, 120); }
          c.tricked = false;
        }
      } else if (k.hop) { c.vz = 140; c.z = 1; c.airT = 0; Sound.jump(); }
      if (c.trick > 0) c.trick -= dt;
      // bounds
      if (c.x < T.bx0) { c.x = T.bx0; c.vx = Math.abs(c.vx) * 0.5; } if (c.x > T.bx1) { c.x = T.bx1; c.vx = -Math.abs(c.vx) * 0.5; }
      if (c.y < T.by0) { c.y = T.by0; c.vy = Math.abs(c.vy) * 0.5; } if (c.y > T.by1) { c.y = T.by1; c.vy = -Math.abs(c.vy) * 0.5; }
      // obstacles
      if (c.z < 20 && c.ghostT <= 0) {
        const obst = (o, rest) => {
          const dx = c.x - o.x, dy = c.y - o.y, d = Math.hypot(dx, dy), rr = o.r + CAR_R * (c.shrinkT > 0 ? 0.6 : 1);
          if (d < rr && d > 0) {
            const nx = dx / d, ny = dy / d; c.x = o.x + nx * rr; c.y = o.y + ny * rr;
            const vn = c.vx * nx + c.vy * ny;
            if (vn < 0) { c.vx -= (1 + rest) * vn * nx; c.vy -= (1 + rest) * vn * ny; if (vn < -150) { Sound.thud(); if (c.human) this.env.rumble(c.pidx, 0.4, 0.4, 100); this.parts.burst(c.x - nx * CAR_R, c.y - ny * CAR_R, 6, '#fff', 120, 0.3, 4); } }
            return true;
          }
          return false;
        };
        for (const b of T.barriers) if (Math.abs(b.x - c.x) < 40 && Math.abs(b.y - c.y) < 40) obst(b, 0.4);
        for (const o of T.deco) if (Math.abs(o.x - c.x) < 40 && Math.abs(o.y - c.y) < 40) obst(o, 0.3);
        for (const bd of T.boulders) if (obst(bd, 0.6) && c.invT <= 0 && c.rampT <= 0) this.hit(c, null, 'spin');
      }
      // laps
      const lap = Math.floor(c.prog / N) + 1;
      if (lap > c.lap) {
        if (c.lap >= 1) { const lt = this.raceT - c.lapStart; if (!c.bestLap || lt < c.bestLap) c.bestLap = lt; }
        c.lap = lap; c.lapStart = this.raceT;
        if (this.mode !== 'Showdown' && c.lap > this.laps && !c.finished) {
          c.finished = true; c.finishT = this.raceT; this.finishOrder.push(c);
          if (c.human) { c.banner.show(ordinal(this.finishOrder.length) + '!', c.pcolor, 3, 90); Sound.fanfare(); }
        } else if (c.human && c.lap === this.laps && this.mode !== 'Showdown') { c.banner.show('FINAL LAP', '#ffe040', 1.4, 64); Sound.bell(1); }
      }
      // cogs
      for (const cg of T.cogs) {
        if (cg.t > 0 || c.z > 30) continue;
        if (Math.hypot(cg.x - c.x, cg.y - c.y) < 30) { cg.t = 5; if (c.cogs < 6) { c.cogs++; if (c.human) Sound.coin(); } }
      }
    }

    fall(c) {
      if (c.fallT > 0 || c.flyT > 0 || c.z > 0) return;
      c.fallT = 1.3; c.vx = c.vy = 0; c.drifting = false;
      this.parts.burst(c.x, c.y, 16, this.trk.th.pitRim, 150, 0.6, 6);
      Sound.lose();
      if (c.human) { this.env.rumble(c.pidx, 0.6, 0.6, 300); c.banner.show('WHOOPS!', '#fff', 1, 70); }
    }
    say(c, msg, col) { if (c.human) c.banner.show(msg, col || '#fff', 0.9, 48); }

    // ------------------------------------------------------------ gadgets
    gadgets(c) {
      if (this.state !== 'race' && this.state !== 'post') return;
      for (let s = 0; s < 3; s++) {
        if (!c.ctl.g[s]) continue;
        if (c.cogs < COST[s]) { if (c.human) Sound.back(); continue; }
        c.cogs -= COST[s];
        this.fire(c, c.def.g[s][0], c.def.g[s][1]);
        break;
      }
    }
    fire(c, kind, name) {
      const fx = Math.cos(c.ang), fy = Math.sin(c.ang);
      this.say(c, name.toUpperCase(), c.def.c);
      const proj = (o) => this.projs.push(Object.assign({ x: c.x + fx * 30, y: c.y + fy * 30, owner: c, life: 3 }, o));
      switch (kind) {
        case 'missile': proj({ k: 'missile', vx: fx * 900 + c.vx * 0.5, vy: fy * 900 + c.vy * 0.5, target: this.nearestAhead(c, 900), life: 3 }); Sound.shoot(); break;
        case 'pie': proj({ k: 'pie', vx: fx * 850 + c.vx * 0.5, vy: fy * 850 + c.vy * 0.5, life: 1.6, col: c.def.t === 'truck' ? '#5a3a1a' : '#ffb040' }); Sound.whoosh(); break;
        case 'tornado': proj({ k: 'tornado', vx: fx * 500, vy: fy * 500, life: 4, prog: c.safeIdx }); Sound.whoosh(); break;
        case 'glove': {
          Sound.punch(0.8);
          this.parts.burst(c.x + fx * 50, c.y + fy * 50, 10, '#ff4040', 150, 0.3, 6);
          for (const o of this.cars) if (o !== c && Math.hypot(o.x - (c.x + fx * 55), o.y - (c.y + fy * 55)) < 60) { this.hit(o, c, 'spin'); o.vx += fx * 400; o.vy += fy * 400; }
          c.glove = 0.3;
          break;
        }
        case 'oil': this.drops.push({ k: 'oil', x: c.x - fx * 40, y: c.y - fy * 40, r: 34, t: 20, owner: c, col: c.def.t === 'bike' ? '#ffe040' : '#1a1a1a' }); Sound.tone(200, 'sine', 0.2, 0.2, 80); break;
        case 'mine': this.drops.push({ k: 'mine', x: c.x - fx * 40, y: c.y - fy * 40, r: 22, t: 25, owner: c, look: c.def.t }); Sound.thud(); break;
        case 'smoke': for (let i = 0; i < 5; i++) this.clouds.push({ x: c.x - fx * (40 + i * 30) + rand(-20, 20), y: c.y - fy * (40 + i * 30) + rand(-20, 20), r: rand(40, 60), t: 6, owner: c, col: c.def.t === 'hearse' ? '#a0e0a0' : '#ccc' }); Sound.whoosh(); break;
        case 'boost': c.boostT = 2; Sound.powerup(); break;
        case 'fly': c.flyT = 2.6; Sound.powerup(); break;
        case 'rampage': c.rampT = 4; Sound.roar(200, 0.4, 0.5, 0.5); break;
        case 'ghost': c.ghostT = 3.5; Sound.zap(); break;
        case 'shield': c.shieldT = 8; Sound.bell(1); break;
        case 'warp': {
          const T = this.trk, i = (c.safeIdx + 18) % T.N, [x, y] = T.c[i], [tx, ty] = T.tan[i];
          this.parts.burst(c.x, c.y, 20, '#9ff', 200, 0.5, 6);
          c.x = x; c.y = y; c.ang = Math.atan2(ty, tx); c.prog += 18; c.safeIdx = i;
          const sp = c.speed; c.vx = tx * sp; c.vy = ty * sp;
          this.parts.burst(c.x, c.y, 20, '#9ff', 200, 0.5, 6); Sound.zap();
          break;
        }
        case 'magnet': {
          const o = this.nearestAhead(c, 1200);
          if (o) { o.magT = 2; o.slowT = 2; o.magBy = c; this.say(o, 'BATS!', '#c080ff'); }
          Sound.zap(); break;
        }
        case 'shrink': {
          const o = this.nearestAhead(c, 1200);
          if (o && o.shieldT <= 0) { o.shrinkT = 6; this.say(o, 'SHRUNK!', '#2ad4ff'); this.parts.burst(o.x, o.y, 14, '#2ad4ff', 120, 0.4, 5); }
          else if (o) { o.shieldT = 0; }
          Sound.laser(); break;
        }
        case 'anvil': {
          const lead = this.order.find((o) => o !== c && !o.out);
          if (lead) this.anvils.push({ target: lead, t: 1.2, owner: c });
          Sound.tone(1200, 'sine', 0.1, 1.2, 300); break;
        }
      }
    }
    hit(o, by, kind) {
      if (o.invT > 0 || o.ghostT > 0 || o.fallT > 0) return false;
      if (o.shieldT > 0) { o.shieldT = 0; Sound.bell(2); this.parts.burst(o.x, o.y, 12, '#fff', 150, 0.4, 5); return false; }
      if (o.rampT > 0 && kind !== 'anvil') return false;
      if (kind === 'spin') { o.spinT = 0.9; o.invT = 1.4; }
      else if (kind === 'splat') { o.splatT = 3; o.slowT = 0.6; o.invT = 0.8; }
      else if (kind === 'squash') { o.spinT = 1.2; o.shrinkT = Math.max(o.shrinkT, 3); o.invT = 2; }
      o.drifting = false;
      Sound.hit(0.7); this.shake.add(4, 0.2);
      if (o.human) this.env.rumble(o.pidx, 0.8, 0.6, 250);
      if (by && by !== o && by.human) Sound.coin();
      return true;
    }

    updateObjects(dt) {
      const T = this.trk;
      for (const cg of T.cogs) if (cg.t > 0) cg.t -= dt;
      for (const b of T.boulders) { const k = Math.sin(this.time * 1.1 + b.ph); b.x = b.cx + b.nx * k * (b.w / 2 + 60); b.y = b.cy + b.ny * k * (b.w / 2 + 60); }
      for (const p of this.projs) {
        p.life -= dt;
        if (p.k === 'missile' && p.target && !p.target.out) {
          const want = Math.atan2(p.target.y - p.y, p.target.x - p.x), cur = Math.atan2(p.vy, p.vx), sp = Math.hypot(p.vx, p.vy);
          const a = cur + clamp(angDiff(cur, want), -4 * dt, 4 * dt);
          p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
          if (Math.random() < 0.7) this.parts.add(p.x, p.y, 0, 0, 0.4, '#aaa', 5);
        }
        if (p.k === 'tornado') {
          p.prog = (p.prog + 1) % T.N;
          const tgt = T.c[(p.prog + 6) % T.N], a = Math.atan2(tgt[1] - p.y, tgt[0] - p.x);
          p.vx = lerp(p.vx, Math.cos(a) * 520, 0.05); p.vy = lerp(p.vy, Math.sin(a) * 520, 0.05);
          if (Math.random() < 0.8) this.parts.add(p.x + rand(-20, 20), p.y + rand(-20, 20), rand(-80, 80), rand(-80, 80), 0.4, 'rgba(220,220,255,0.8)', 5);
        }
        p.x += p.vx * dt; p.y += p.vy * dt;
        for (const o of this.cars) {
          if (o === p.owner || o.out || o.fallT > 0 || p.life <= 0) continue;
          if (Math.hypot(o.x - p.x, o.y - p.y) < (p.k === 'tornado' ? 40 : 28) && o.z < 30) {
            p.life = 0;
            this.hit(o, p.owner, p.k === 'pie' ? 'splat' : 'spin');
            this.parts.burst(p.x, p.y, 16, p.k === 'pie' ? p.col : ['#ff9040', '#fff', '#ffd020'], 160, 0.5, 6);
            if (p.k === 'missile') Sound.explode(0.6);
          }
        }
        if (T.deco.some((d) => Math.abs(d.x - p.x) < d.r && Math.abs(d.y - p.y) < d.r) && p.k !== 'tornado') p.life = 0;
      }
      this.projs = this.projs.filter((p) => p.life > 0);
      for (const d of this.drops) {
        d.t -= dt;
        for (const o of this.cars) {
          if (o.out || o.z > 10 || o.fallT > 0 || d.t <= 0) continue;
          if (o === d.owner && d.t > (d.k === 'mine' ? 24.3 : 19.3)) continue;
          if (Math.hypot(o.x - d.x, o.y - d.y) < d.r + CAR_R * 0.6) {
            if (d.k === 'mine') { d.t = 0; this.hit(o, d.owner, 'spin'); o.vz = 200; o.z = 1; this.parts.burst(d.x, d.y, 22, ['#ff9040', '#fff', '#555'], 220, 0.6, 7); Sound.explode(0.7); }
            else if (this.hit(o, d.owner, 'spin')) d.t = Math.min(d.t, 6);
          }
        }
      }
      this.drops = this.drops.filter((d) => d.t > 0);
      for (const cl of this.clouds) {
        cl.t -= dt;
        for (const o of this.cars) if (o !== cl.owner && !o.out && Math.hypot(o.x - cl.x, o.y - cl.y) < cl.r) { o.slowT = Math.max(o.slowT, 0.3); if (o.human) o.fogT = 0.5; }
      }
      this.clouds = this.clouds.filter((c) => c.t > 0);
      for (const a of this.anvils) {
        a.t -= dt;
        if (a.t <= 0) {
          const o = a.target;
          if (!o.out) { this.hit(o, a.owner, 'squash'); this.parts.burst(o.x, o.y, 24, ['#888', '#fff', '#ffd020'], 200, 0.6, 7); Sound.explode(1); this.shake.add(8, 0.3); }
        }
      }
      this.anvils = this.anvils.filter((a) => a.t > 0);
      for (const c of this.cars) { if (c.fogT > 0) c.fogT -= dt; if (c.glove > 0) c.glove -= dt; }
      for (const c of this.cars) if (c.magT > 0 && c.magBy && Math.random() < 0.5) this.parts.add(c.x + rand(-25, 25), c.y + rand(-25, 25), rand(-60, 60), rand(-60, 60), 0.4, '#402060', 6);
    }

    collide() {
      const C = this.cars;
      for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
        const a = C[i], b = C[j];
        if (a.out || b.out || a.fallT > 0 || b.fallT > 0 || a.ghostT > 0 || b.ghostT > 0 || Math.abs(a.z - b.z) > 20) continue;
        const ra = CAR_R * (a.shrinkT > 0 ? 0.6 : a.rampT > 0 ? 1.4 : 1), rb = CAR_R * (b.shrinkT > 0 ? 0.6 : b.rampT > 0 ? 1.4 : 1);
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d >= ra + rb || d === 0) continue;
        const nx = dx / d, ny = dy / d, ov = ra + rb - d;
        const ma = a.mass * (a.rampT > 0 ? 4 : 1) * (a.shrinkT > 0 ? 0.4 : 1), mb = b.mass * (b.rampT > 0 ? 4 : 1) * (b.shrinkT > 0 ? 0.4 : 1);
        a.x -= nx * ov * mb / (ma + mb); a.y -= ny * ov * mb / (ma + mb); b.x += nx * ov * ma / (ma + mb); b.y += ny * ov * ma / (ma + mb);
        const rv = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rv > 0) {
          const imp = 1.6 * rv / (ma + mb);
          a.vx -= imp * mb * nx; a.vy -= imp * mb * ny; b.vx += imp * ma * nx; b.vy += imp * ma * ny;
          if (rv > 120) { Sound.thud(); for (const c of [a, b]) if (c.human) this.env.rumble(c.pidx, 0.3, 0.3, 80); }
        }
        if (a.rampT > 0 && b.rampT <= 0) this.hit(b, a, 'spin');
        if (b.rampT > 0 && a.rampT <= 0) this.hit(a, b, 'spin');
        if (a.shrinkT > 0 && b.shrinkT <= 0 && b.z >= a.z) this.hit(a, b, 'squash');
        if (b.shrinkT > 0 && a.shrinkT <= 0 && a.z >= b.z) this.hit(b, a, 'squash');
      }
    }

    updatePlaces() {
      const list = this.cars.slice().sort((a, b) => (a.finished && b.finished ? a.finishT - b.finishT : (b.finished - a.finished) || (b.prog - a.prog)));
      list.forEach((c, i) => { c.place = i + 1; });
      this.order = list;
    }

    showdown(dt) {
      if (this.state !== 'race') return;
      const alive = this.cars.filter((c) => !c.out);
      const lead = this.order.find((c) => !c.out);
      const cam = this.sdCam || (this.sdCam = { x: lead.x, y: lead.y });
      cam.x = lerp(cam.x, lead.x + lead.vx * 0.35, 1 - Math.exp(-3 * dt)); cam.y = lerp(cam.y, lead.y + lead.vy * 0.35, 1 - Math.exp(-3 * dt));
      const z = 0.62, hw = W / 2 / z, hh = H / 2 / z;
      for (const c of alive) {
        if (c.fallT > 0) continue;
        if (Math.abs(c.x - cam.x) > hw + 10 || Math.abs(c.y - cam.y) > hh + 10) {
          c.out = true; Sound.lose();
          this.parts.burst(clamp(c.x, cam.x - hw, cam.x + hw), clamp(c.y, cam.y - hh, cam.y + hh), 30, [c.def.c, '#fff'], 300, 0.8, 8);
          if (c.human) this.env.rumble(c.pidx, 0.8, 0.8, 300);
        }
      }
      const left = this.cars.filter((c) => !c.out);
      if (left.length <= 1) {
        const w = left[0] || lead;
        this.sdPts[this.cars.indexOf(w)]++;
        this.sdWinner = w;
        this.say(w, 'ROUND!', '#ffe040');
        Sound.fanfare();
        if (this.sdPts[this.cars.indexOf(w)] >= this.sdGoal) {
          this.state = 'over';
          const order = this.cars.slice().sort((a, b) => this.sdPts[this.cars.indexOf(b)] - this.sdPts[this.cars.indexOf(a)]);
          this.env.over({ title: `${this.nm(w).toUpperCase()} WINS!`, color: w.def.c, lines: order.map((c, i) => `${i + 1}. ${this.nm(c)} — ${this.sdPts[this.cars.indexOf(c)]} rounds`) });
          return;
        }
        w.idx0 = w.safeIdx;
        this.state = 'sdReset'; this.stateT = 2;
        this.roundMsg = `${this.nm(w)} takes the round!`;
      }
    }
    nm(c) { return (c.human ? `P${c.pidx + 1} ` : '') + c.def.name; }

    finishRace() {
      this.updatePlaces();
      const order = this.order;
      if (this.mode === 'Cup') {
        const pts = [10, 7, 5, 3, 2, 1];
        order.forEach((c, i) => { this.cupPts[this.cars.indexOf(c)] += pts[i] || 0; });
        this.lastOrder = order.slice();
        if (this.cupIdx < this.trackList.length - 1) { this.state = 'stand'; this.stateT = 9; Sound.fanfare(); return; }
        const st = this.cars.slice().sort((a, b) => this.cupPts[this.cars.indexOf(b)] - this.cupPts[this.cars.indexOf(a)]);
        this.state = 'over'; Sound.cheer();
        this.env.over({ title: `${this.nm(st[0]).toUpperCase()} WINS THE CUP!`, color: st[0].def.c, lines: st.map((c, i) => `${i + 1}. ${this.nm(c)} — ${this.cupPts[this.cars.indexOf(c)]} pts`) });
        return;
      }
      this.state = 'over'; Sound.cheer();
      this.env.over({ title: `${this.nm(order[0]).toUpperCase()} WINS!`, color: order[0].def.c, lines: order.map((c, i) => `${i + 1}. ${this.nm(c)}  ${c.finished ? fmtT(c.finishT) : '—'}`) });
    }

    // ------------------------------------------------------------ draw
    draw(g) {
      if (!this.pattern) this.pattern = g.createPattern(this.trk.patCanvas, 'repeat');
      if (this.mode === 'Showdown') {
        const lead = this.order.find((c) => !c.out) || this.cars[0];
        const cam = this.sdCam || { x: lead.x, y: lead.y };
        this.view(g, 0, 0, W, H, cam.x, cam.y, 0.62, null);
        this.sdHud(g);
      } else if (this.humans.length === 1) {
        const c = this.humans[0];
        this.view(g, 0, 0, W, H, c.x + c.vx * 0.3, c.y + c.vy * 0.3, 0.95, c);
        this.hud(g, c, 0, 0, W, H);
      } else {
        this.humans.forEach((c, i) => {
          this.view(g, i * W / 2, 0, W / 2, H, c.x + c.vx * 0.25, c.y + c.vy * 0.25, 0.78, c);
          this.hud(g, c, i * W / 2, 0, W / 2, H);
        });
        g.fillStyle = '#000'; g.fillRect(W / 2 - 3, 0, 6, H);
      }
      if (this.state === 'count') {
        const n = Math.ceil(this.stateT - 0.4);
        text(g, n >= 1 ? String(n) : 'GO!', W / 2, H / 2, 150, n >= 1 ? '#ffe040' : '#7dff5a', 'center', { head: true });
        if (this.mode !== 'Showdown' && this.stateT > 2.4) text(g, this.trk.def.name.toUpperCase(), W / 2, H / 2 - 130, 50, '#fff', 'center', { head: true });
      }
      if (this.state === 'sdReset' && this.roundMsg) text(g, this.roundMsg, W / 2, H / 2, 54, '#ffe040', 'center', { head: true });
      if (this.state === 'stand') this.drawStand(g);
    }

    view(g, vx, vy, vw, vh, cx, cy, z, me) {
      const T = this.trk, th = T.th, t = this.time;
      g.save();
      g.beginPath(); g.rect(vx, vy, vw, vh); g.clip();
      g.translate(vx + vw / 2 + this.shake.x, vy + vh / 2 + this.shake.y);
      g.scale(z, z);
      g.translate(-cx, -cy);
      const x0 = cx - vw / 2 / z - 60, x1 = cx + vw / 2 / z + 60, y0 = cy - vh / 2 / z - 60, y1 = cy + vh / 2 / z + 60;
      const vis = (x, y, m) => x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;
      g.fillStyle = this.pattern; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      T.drawTiles(g, x0, y0, x1, y1);
      // pit ripples (the pits themselves are in the tiles)
      g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 3;
      for (const p of T.pits) if (vis(p.x, p.y, p.r)) {
        for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(p.x, p.y, p.r * (0.3 + 0.2 * k) + Math.sin(t * 2 + k) * 6, 0, TAU); g.stroke(); }
      }
      const rectDraw = (r, fn) => { if (!vis(r.x, r.y, r.w)) return; g.save(); g.translate(r.x, r.y); g.rotate(Math.atan2(r.ty, r.tx)); fn(r); g.restore(); };
      for (const b of T.boosts) rectDraw(b, (r) => {
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-r.d / 2, -r.w / 2, r.d, r.w);
        for (let k = 0; k < 3; k++) { g.fillStyle = (Math.floor(t * 8) - k) % 3 === 0 ? '#fff' : '#ff9020'; g.beginPath(); g.moveTo(-r.d / 2 + k * 22, -r.w / 2 + 6); g.lineTo(-r.d / 2 + k * 22 + 18, 0); g.lineTo(-r.d / 2 + k * 22, r.w / 2 - 6); g.lineTo(-r.d / 2 + k * 22 + 8, 0); g.fill(); }
      });
      for (const m of T.muds) if (vis(m.x, m.y, m.r)) { g.fillStyle = '#5a3a1a'; g.beginPath(); g.ellipse(m.x, m.y, m.r, m.r * 0.75, 0.5, 0, TAU); g.fill(); g.fillStyle = '#7a5030'; g.beginPath(); g.ellipse(m.x - 8, m.y - 6, m.r * 0.5, m.r * 0.3, 0.5, 0, TAU); g.fill(); }
      for (const cg of T.cogs) if (cg.t <= 0 && vis(cg.x, cg.y, 20)) this.drawCog(g, cg.x, cg.y, 13, t * 3);
      for (const d of this.drops) if (vis(d.x, d.y, 40)) {
        if (d.k === 'oil') { g.fillStyle = d.col; g.globalAlpha = 0.85; g.beginPath(); g.ellipse(d.x, d.y, d.r, d.r * 0.7, 0.3, 0, TAU); g.fill(); g.globalAlpha = 1; if (d.col === '#ffe040') { g.strokeStyle = '#806000'; g.lineWidth = 3; g.beginPath(); g.arc(d.x, d.y, d.r * 0.5, 0.3, 2.6); g.stroke(); } }
        else { g.fillStyle = '#333'; g.beginPath(); g.arc(d.x, d.y, 14, 0, TAU); g.fill(); g.fillStyle = Math.floor(t * 5) % 2 ? '#ff3020' : '#ffd020'; g.beginPath(); g.arc(d.x, d.y - 4, 5, 0, TAU); g.fill(); if (d.look === 'rocker') { g.fillStyle = '#f80'; g.beginPath(); g.moveTo(d.x - 10, d.y - 10); g.lineTo(d.x - 6, d.y - 20); g.lineTo(d.x - 2, d.y - 10); g.moveTo(d.x + 2, d.y - 10); g.lineTo(d.x + 6, d.y - 20); g.lineTo(d.x + 10, d.y - 10); g.fill(); } }
      }
      // boulders
      for (const b of T.boulders) if (vis(b.x, b.y, 40)) { g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(b.x + 6, b.y + 8, b.r, b.r * 0.7, 0, 0, TAU); g.fill(); g.fillStyle = '#7a6a5a'; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill(); g.strokeStyle = '#4a3a2a'; g.lineWidth = 3; g.beginPath(); g.arc(b.x, b.y, b.r * 0.6, t * 4, t * 4 + 2); g.stroke(); }
      // cars
      const cars = this.cars.filter((c) => !c.out && vis(c.x, c.y, 60)).sort((a, b) => a.z - b.z);
      for (const c of cars) this.drawCar(g, c, c === me);
      for (const p of this.projs) if (vis(p.x, p.y, 40)) this.drawProj(g, p);
      this.parts.draw(g);
      // barriers and scenery on top
      for (const b of T.barriers) if (vis(b.x, b.y, 20)) { g.fillStyle = '#222'; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill(); g.fillStyle = b.k ? '#d03020' : '#fff'; g.beginPath(); g.arc(b.x, b.y, b.r * 0.55, 0, TAU); g.fill(); }
      for (const o of T.deco) if (vis(o.x, o.y, 60)) this.drawDeco(g, o);
      for (const cl of this.clouds) if (vis(cl.x, cl.y, cl.r)) { g.globalAlpha = Math.min(0.8, cl.t / 2); g.fillStyle = cl.col; g.beginPath(); g.arc(cl.x, cl.y, cl.r, 0, TAU); g.fill(); g.globalAlpha = 1; }
      for (const a of this.anvils) { const o = a.target; g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.ellipse(o.x, o.y, 30 * (1.4 - a.t / 1.2 * 0.6), 18, 0, 0, TAU); g.fill(); const hgt = a.t * 500; g.fillStyle = '#555'; g.fillRect(o.x - 24, o.y - hgt - 30, 48, 20); g.fillRect(o.x - 12, o.y - hgt - 14, 24, 14); g.fillStyle = '#777'; g.fillRect(o.x - 30, o.y - hgt - 40, 60, 12); }
      if (th.fog) { g.fillStyle = `rgba(120,90,160,${0.12 + 0.05 * Math.sin(t)})`; g.fillRect(x0, y0, x1 - x0, y1 - y0); }
      g.restore();
      // screen effects for this view
      if (me && me.splatT > 0) {
        g.save(); g.beginPath(); g.rect(vx, vy, vw, vh); g.clip();
        g.globalAlpha = Math.min(1, me.splatT); g.fillStyle = me.splatCol || '#ffb040';
        for (let k = 0; k < 7; k++) { const sx = vx + vw * ((k * 0.37 + 0.1) % 1), sy = vy + vh * ((k * 0.53 + 0.2) % 1); g.beginPath(); g.arc(sx, sy, 70 + (k % 3) * 30, 0, TAU); g.fill(); }
        g.restore(); g.globalAlpha = 1;
      }
      if (me && me.fogT > 0) { g.fillStyle = 'rgba(200,200,200,0.5)'; g.fillRect(vx, vy, vw, vh); }
    }

    // A cog is pre-drawn once per size and then just copied (rotated)
    drawCog(g, x, y, r, a) {
      const key = Math.round(r * 2);
      let cv = COG_SPRITES[key];
      if (!cv) {
        const rr = key / 2, R = Math.ceil(rr * 1.3 + 2), c = (cv = COG_SPRITES[key] = makeCanvas(R * 2, R * 2)).getContext('2d');
        c.translate(R, R);
        c.fillStyle = '#c0c8d0'; c.beginPath();
        for (let i = 0; i < 16; i++) { const q = i % 2 ? rr : rr * 1.3, an = i / 16 * TAU; c.lineTo(Math.cos(an) * q, Math.sin(an) * q); }
        c.closePath(); c.fill(); c.strokeStyle = '#606870'; c.lineWidth = 2; c.stroke();
        c.fillStyle = '#ffd020'; c.beginPath(); c.arc(0, 0, rr * 0.45, 0, TAU); c.fill();
      }
      const R = cv.width / 2;
      if (a) { g.save(); g.translate(x, y); g.rotate(a); g.drawImage(cv, -R, -R); g.restore(); }
      else g.drawImage(cv, x - R, y - R);
    }

    drawProj(g, p) {
      if (p.k === 'missile') {
        g.save(); g.translate(p.x, p.y); g.rotate(Math.atan2(p.vy, p.vx));
        if (p.owner.def.t === 'cart') { g.fillStyle = '#d02020'; g.fillRect(-12, -5, 24, 10); g.fillStyle = '#ffd020'; g.fillRect(12, -1, 6 + Math.random() * 4, 2); }
        else { g.strokeStyle = '#ff6fa8'; g.lineWidth = 3; g.beginPath(); g.moveTo(-14, -3); g.lineTo(14, -1); g.moveTo(-14, 3); g.lineTo(14, 1); g.stroke(); g.fillStyle = '#ff6fa8'; g.beginPath(); g.arc(-12, 0, 6, 0, TAU); g.fill(); }
        g.restore();
      } else if (p.k === 'pie') {
        g.fillStyle = p.col; g.beginPath(); g.arc(p.x, p.y, 11, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x - 3, p.y - 3, 4, 0, TAU); g.fill();
      } else if (p.k === 'tornado') {
        g.strokeStyle = 'rgba(220,220,255,0.9)'; g.lineWidth = 3;
        for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(p.x, p.y - i * 8, 10 + i * 7, 5 + i * 2, 0, this.time * 10 + i, this.time * 10 + i + 4); g.stroke(); }
      }
    }

    drawCar(g, c, me) {
      if (c.fallT > 0) {
        const k = c.fallT / 1.3;
        g.save(); g.translate(c.x, c.y); g.scale(k * CAR_S, k * CAR_S); g.rotate(c.ang + (1 - k) * 6); g.globalAlpha = k;
        this.carBody(g, c); g.restore(); g.globalAlpha = 1; return;
      }
      if (c.invT > 0 && Math.floor(c.t * 20) % 2 === 0 && c.spinT <= 0) return;
      const sc = CAR_S * (c.shrinkT > 0 ? 0.6 : c.rampT > 0 ? 1.4 : 1) * (1 + c.z / 160);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(c.x + 4 + c.z * 0.3, c.y + 6 + c.z * 0.5, 24 * sc, 15 * sc, c.ang, 0, TAU); g.fill();
      g.save(); g.translate(c.x, c.y - c.z * 0.4); g.rotate(c.ang + (c.trick > 0 ? (0.5 - c.trick) * TAU * 2 : 0)); g.scale(sc, sc);
      if (c.ghostT > 0) g.globalAlpha = 0.35;
      if (c.drifting) g.rotate(c.driftDir * 0.2);
      this.carBody(g, c);
      if (c.glove > 0) { g.fillStyle = '#e02020'; g.beginPath(); g.arc(30 + (0.3 - c.glove) * 120, 0, 11, 0, TAU); g.fill(); g.fillStyle = '#888'; g.fillRect(16, -2, (0.3 - c.glove) * 120 + 8, 4); }
      g.restore(); g.globalAlpha = 1;
      if (c.shieldT > 0) { g.strokeStyle = 'rgba(255,230,120,0.8)'; g.lineWidth = 3; g.beginPath(); g.arc(c.x, c.y - c.z * 0.4, 30 * sc, 0, TAU); g.stroke(); }
      if (c.boostT > 0 && Math.random() < 0.8) this.parts.add(c.x - Math.cos(c.ang) * 26, c.y - Math.sin(c.ang) * 26, -c.vx * 0.2 + rand(-30, 30), -c.vy * 0.2 + rand(-30, 30), 0.3, pick(['#ff9020', '#ffd020', '#fff']), 6);
      if (c.human && !me) text(g, `P${c.pidx + 1}`, c.x, c.y - 40 - c.z * 0.4, 16, c.pcolor, 'center', { head: true });
      else if (c.human && me && this.humans.length > 1 === false && this.mode === 'Showdown') text(g, `P${c.pidx + 1}`, c.x, c.y - 40, 16, c.pcolor, 'center', { head: true });
      if (this.mode === 'Showdown' && c.human) text(g, `P${c.pidx + 1}`, c.x, c.y - 40 - c.z * 0.4, 18, c.pcolor, 'center', { head: true });
    }

    // Each racer's vehicle, drawn facing +x
    carBody(g, c) {
      const d = c.def, col = d.c, dark = shade(col, -0.4), t = c.t;
      const wheel = (x, y, r) => { g.fillStyle = '#1a1a1a'; g.fillRect(x - r, y - r * 0.55, r * 2, r * 1.1); };
      const head = (x, y, skin, hat) => {
        g.fillStyle = skin; g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill();
        if (hat) { g.fillStyle = hat; g.beginPath(); g.arc(x - 1, y, 6, Math.PI * 0.5, Math.PI * 1.5); g.fill(); }
      };
      switch (d.t) {
        case 'steam':
          wheel(-14, -13, 7); wheel(-14, 13, 7); wheel(14, -12, 6); wheel(14, 12, 6);
          g.fillStyle = col; rrect(g, -22, -11, 44, 22, 6); g.fill();
          g.fillStyle = '#d0a060'; g.beginPath(); g.arc(10, 0, 9, 0, TAU); g.fill();
          g.fillStyle = '#333'; g.fillRect(14, -4, 8, 8);
          if (Math.random() < 0.3) this.parts.add(c.x + Math.cos(c.ang) * 18, c.y + Math.sin(c.ang) * 18, rand(-20, 20), -40, 0.8, 'rgba(240,240,240,0.7)', 8);
          head(-8, 0, '#ffd8b0', '#555');
          g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(-8, -4, 2, 0, TAU); g.arc(-8, 4, 2, 0, TAU); g.stroke();
          break;
        case 'rocker':
          g.fillStyle = '#8a4a20'; g.fillRect(-24, -12, 40, 3); g.fillRect(-24, 9, 40, 3);
          g.fillStyle = col; rrect(g, -14, -10, 26, 20, 5); g.fill();
          g.fillStyle = '#a0a0a8'; rrect(g, -30, -6, 16, 12, 5); g.fill();
          g.fillStyle = Math.random() < 0.5 ? '#ffd020' : '#ff6020'; g.beginPath(); g.moveTo(-30, -4); g.lineTo(-42 - Math.random() * 8, 0); g.lineTo(-30, 4); g.fill();
          head(0, 0, '#ffe0c8', '#e8e8f0');
          g.fillStyle = '#e8e8f0'; g.beginPath(); g.arc(-4, 0, 5, 0, TAU); g.fill();
          break;
        case 'plane':
          wheel(-10, -10, 5); wheel(-10, 10, 5);
          g.fillStyle = dark; g.fillRect(-4, -30, 14, 60);
          g.fillStyle = col; rrect(g, -24, -8, 46, 16, 7); g.fill();
          g.fillStyle = dark; g.fillRect(-24, -12, 8, 24);
          g.fillStyle = '#ccc'; g.save(); g.translate(24, 0); g.rotate(t * 30); g.fillRect(-2, -14, 4, 28); g.restore();
          head(-6, 0, '#ffd8b0', '#7a4a20');
          g.fillStyle = '#fff'; g.fillRect(-14, -2, 6, 4);
          break;
        case 'truck':
          wheel(-15, -16, 10); wheel(-15, 16, 10); wheel(15, -16, 10); wheel(15, 16, 10);
          g.fillStyle = col; rrect(g, -24, -12, 48, 24, 5); g.fill();
          g.fillStyle = dark; g.fillRect(-20, -10, 22, 20);
          g.fillStyle = '#9fe0ff'; g.fillRect(6, -9, 8, 18);
          head(-2, 0, '#c08060', '#6a3a1a');
          break;
        case 'cart':
          wheel(-13, -12, 6); wheel(-13, 12, 6); wheel(13, -12, 6); wheel(13, 12, 6);
          g.fillStyle = col; rrect(g, -20, -10, 40, 20, 4); g.fill();
          g.fillStyle = '#d02020'; for (let k = 0; k < 3; k++) g.fillRect(-18, -8 + k * 6, 14, 4);
          g.fillStyle = '#ffd020'; g.fillRect(16, -10, 4, 20);
          head(4, 0, '#ffd0a0', '#ffd020');
          break;
        case 'hearse':
          wheel(-16, -12, 6); wheel(-16, 12, 6); wheel(16, -12, 6); wheel(16, 12, 6);
          g.fillStyle = col; rrect(g, -28, -11, 56, 22, 8); g.fill();
          g.fillStyle = '#6a5a8a'; g.fillRect(-24, -8, 26, 16);
          g.fillStyle = '#c0a0ff'; g.fillRect(-20, -1, 18, 2);
          head(10, 0, '#e0e0f0', '#111');
          g.fillStyle = '#a00'; g.fillRect(12, -8, 4, 3);
          break;
        case 'foodtruck':
          wheel(-14, -13, 7); wheel(-14, 13, 7); wheel(14, -13, 7); wheel(14, 13, 7);
          g.fillStyle = col; rrect(g, -24, -13, 48, 26, 4); g.fill();
          for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? '#fff' : '#d02020'; g.fillRect(-22 + k * 8, -15, 8, 5); }
          g.fillStyle = '#fff'; g.beginPath(); g.arc(-6, 0, 8, 0, TAU); g.fill();
          head(12, 0, '#ffd0a0', '#fff');
          break;
        case 'bike':
          wheel(-16, 0, 8); wheel(16, 0, 8);
          g.fillStyle = col; rrect(g, -18, -6, 36, 12, 5); g.fill();
          g.fillStyle = '#ff9020'; g.beginPath(); g.moveTo(-18, -3); g.lineTo(-26 - Math.random() * 6, 0); g.lineTo(-18, 3); g.fill();
          head(-6, 0, '#ffd8b0', '#2ad4ff'); head(8, 0, '#c08a60', '#ff4f7b');
          break;
      }
    }

    drawDeco(g, o) {
      const { x, y, s } = o, t = this.time;
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x + 8, y + 10, 22 * s, 12 * s, 0, 0, TAU); g.fill();
      switch (o.k) {
        case 'rock': g.fillStyle = '#8a6a50'; g.beginPath(); g.arc(x, y, 20 * s, 0, TAU); g.fill(); g.fillStyle = '#a08060'; g.beginPath(); g.arc(x - 5, y - 6, 11 * s, 0, TAU); g.fill(); break;
        case 'cactus': g.fillStyle = '#3a8a3a'; rrect(g, x - 7 * s, y - 34 * s, 14 * s, 38 * s, 7 * s); g.fill(); rrect(g, x - 19 * s, y - 22 * s, 9 * s, 16 * s, 4); g.fill(); rrect(g, x + 10 * s, y - 28 * s, 9 * s, 14 * s, 4); g.fill(); break;
        case 'skull': g.fillStyle = '#f0e8d8'; g.beginPath(); g.arc(x, y - 6, 12 * s, 0, TAU); g.fill(); g.fillStyle = '#333'; g.fillRect(x - 6 * s, y - 9 * s, 4 * s, 4 * s); g.fillRect(x + 2 * s, y - 9 * s, 4 * s, 4 * s); break;
        case 'deadtree': g.strokeStyle = '#3a2a2a'; g.lineWidth = 6 * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 46 * s); g.moveTo(x, y - 26 * s); g.lineTo(x - 18 * s, y - 42 * s); g.moveTo(x, y - 34 * s); g.lineTo(x + 16 * s, y - 50 * s); g.stroke(); break;
        case 'grave': g.fillStyle = '#7a7a8a'; rrect(g, x - 12 * s, y - 28 * s, 24 * s, 30 * s, 10 * s); g.fill(); g.fillStyle = '#5a5a6a'; g.fillRect(x - 6 * s, y - 18 * s, 12 * s, 3 * s); break;
        case 'pumpkin': g.fillStyle = '#ff8a20'; g.beginPath(); g.ellipse(x, y - 8, 16 * s, 12 * s, 0, 0, TAU); g.fill(); g.fillStyle = `rgba(255,230,80,${0.6 + 0.4 * Math.sin(t * 5 + x)})`; g.fillRect(x - 6 * s, y - 12 * s, 4 * s, 4 * s); g.fillRect(x + 2 * s, y - 12 * s, 4 * s, 4 * s); g.fillRect(x - 5 * s, y - 5 * s, 10 * s, 3 * s); break;
        case 'pine': g.fillStyle = '#1e4a3a'; g.beginPath(); g.moveTo(x - 20 * s, y); g.lineTo(x, y - 52 * s); g.lineTo(x + 20 * s, y); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - 8 * s, y - 32 * s); g.lineTo(x, y - 52 * s); g.lineTo(x + 8 * s, y - 32 * s); g.fill(); break;
        case 'snowman': g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y - 8 * s, 14 * s, 0, TAU); g.arc(x, y - 28 * s, 10 * s, 0, TAU); g.fill(); g.fillStyle = '#ff8020'; g.fillRect(x, y - 29 * s, 9 * s, 3 * s); g.fillStyle = '#222'; g.fillRect(x - 7 * s, y - 44 * s, 14 * s, 8 * s); break;
        case 'palm': g.strokeStyle = '#8a5a2a'; g.lineWidth = 6 * s; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 8 * s, y - 25 * s, x + 4 * s, y - 48 * s); g.stroke(); g.fillStyle = '#2a9a3a'; for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + Math.sin(t + x) * 0.1; g.beginPath(); g.ellipse(x + 4 * s + Math.cos(a) * 16 * s, y - 48 * s + Math.sin(a) * 10 * s, 18 * s, 6 * s, a, 0, TAU); g.fill(); } break;
        case 'balloon': g.strokeStyle = '#555'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 40 * s); g.stroke(); g.fillStyle = ['#ff4f7b', '#2ad4ff', '#ffd020'][Math.floor(x) % 3]; g.beginPath(); g.ellipse(x, y - 52 * s + Math.sin(t * 2 + x) * 3, 11 * s, 14 * s, 0, 0, TAU); g.fill(); break;
        case 'tent': g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - 26 * s, y); g.lineTo(x, y - 40 * s); g.lineTo(x + 26 * s, y); g.fill(); g.fillStyle = '#ff4060'; g.beginPath(); g.moveTo(x - 13 * s, y); g.lineTo(x, y - 40 * s); g.lineTo(x + 13 * s, y); g.fill(); break;
      }
    }

    hud(g, c, vx, vy, vw, vh) {
      g.save(); g.translate(vx, vy);
      const k = vw < W ? 0.8 : 1, pad = 16;
      text(g, ordinal(c.place), pad, 44 * k, 64 * k, c.place === 1 ? '#ffe040' : '#fff', 'left', { head: true });
      text(g, `LAP ${clamp(c.lap, 1, this.laps)}/${this.laps}`, pad + 120 * k, 36 * k, 26 * k, '#fff', 'left', { head: true });
      text(g, fmtT(c.finished ? c.finishT : this.raceT), pad + 120 * k, 64 * k, 20 * k, '#cde', 'left', { head: true });
      text(g, `P${c.pidx + 1}`, vw - pad, 30, 26, c.pcolor, 'right', { head: true });
      // gadget bar
      const by = vh - 70 * k - 10, bw = Math.min(vw - 30, 560 * k);
      panel(g, pad - 6, by - 14, bw, 74 * k, 'rgba(10,8,20,0.75)', false);
      for (let i = 0; i < 6; i++) this.drawCog(g, pad + 14 + i * 26 * k, by + 4, 9 * k, c.cogs > i ? this.time : 0), g.globalAlpha = 1;
      g.fillStyle = 'rgba(0,0,0,0.5)';
      for (let i = c.cogs; i < 6; i++) { g.beginPath(); g.arc(pad + 14 + i * 26 * k, by + 4, 12 * k, 0, TAU); g.fill(); }
      const btn = ['B', 'Y', 'R1'];
      for (let s = 0; s < 3; s++) {
        const gx = pad + 6 + s * (bw - 20) / 3, gy = by + 36 * k, ok = c.cogs >= COST[s];
        g.globalAlpha = ok ? 1 : 0.4;
        padGlyph(g, btn[s], gx + 12, gy, 12 * k);
        text(g, k < 1 ? c.def.g[s][1] : `${c.def.g[s][1]} (${COST[s]})`, gx + 26, gy, k < 1 ? 12 : 16, ok ? '#fff' : '#999', 'left', { head: true });
        g.globalAlpha = 1;
      }
      text(g, c.def.name, pad + 175 * k, by + 4, 18 * k, c.def.c, 'left', { head: true });
      // speed
      text(g, `${Math.round(c.speed / 4)} mph`, vw - pad, vh - 30, 26 * k, c.boostT > 0 ? '#ffb040' : '#fff', 'right', { head: true });
      if (c.drifting) text(g, c.driftT > 1.6 ? 'DRIFT ●●' : c.driftT > 0.8 ? 'DRIFT ●' : 'DRIFT', vw / 2, vh - 120, 24, c.driftT > 1.6 ? '#ff9020' : c.driftT > 0.8 ? '#40a0ff' : '#fff', 'center', { head: true });
      // minimap
      const T = this.trk, mm = T.mm, mx = vw - mm.w - pad, my = 50;
      panel(g, mx - 8, my - 8, mm.w + 16, mm.h + 16, 'rgba(10,8,20,0.55)', false);
      g.drawImage(mm.cv, mx, my);
      for (const o of this.cars) {
        if (o.out || o === c) continue;
        g.fillStyle = o.human ? o.pcolor : o.def.c; g.beginPath(); g.arc(mx + (o.x - T.bx0) * mm.s, my + (o.y - T.by0) * mm.s, 4.5, 0, TAU); g.fill();
      }
      g.fillStyle = '#fff'; g.beginPath(); g.arc(mx + (c.x - T.bx0) * mm.s, my + (c.y - T.by0) * mm.s, 7, 0, TAU); g.fill();
      g.fillStyle = c.pcolor; g.beginPath(); g.arc(mx + (c.x - T.bx0) * mm.s, my + (c.y - T.by0) * mm.s, 5, 0, TAU); g.fill();
      c.banner.draw(g, vw / 2, vh * 0.32);
      g.restore();
    }

    sdHud(g) {
      const n = this.cars.length, bw = Math.min(300, W / n);
      this.cars.forEach((c, i) => {
        const x = W / 2 - n * bw / 2 + i * bw;
        panel(g, x + 6, 10, bw - 12, 64, 'rgba(10,8,20,0.8)', c.out ? 'rgba(255,255,255,0.1)' : (c.human ? c.pcolor : c.def.c));
        g.globalAlpha = c.out ? 0.4 : 1;
        text(g, this.nm(c), x + bw / 2, 30, 17, c.human ? c.pcolor : c.def.c, 'center', { head: true });
        for (let k = 0; k < this.sdGoal; k++) { g.fillStyle = k < this.sdPts[i] ? '#ffe040' : 'rgba(255,255,255,0.2)'; g.beginPath(); g.arc(x + bw / 2 + (k - (this.sdGoal - 1) / 2) * 20, 56, 7, 0, TAU); g.fill(); }
        g.globalAlpha = 1;
      });
      for (const c of this.humans) {
        const x = c.pidx === 0 ? 20 : W - 300;
        panel(g, x, H - 64, 280, 50, 'rgba(10,8,20,0.75)', false);
        for (let i = 0; i < 6; i++) { if (c.cogs > i) this.drawCog(g, x + 22 + i * 22, H - 39, 8, this.time); else { g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.arc(x + 22 + i * 22, H - 39, 9, 0, TAU); g.fill(); } }
        text(g, `P${c.pidx + 1}`, x + 160, H - 39, 22, c.pcolor, 'left', { head: true });
        c.banner.draw(g, x + 140, H - 120);
      }
      text(g, 'Stay on screen! Fall behind the leader and you are out.', W / 2, 96, 18, '#fff', 'center');
    }

    drawStand(g) {
      g.fillStyle = 'rgba(0,0,10,0.75)'; g.fillRect(0, 0, W, H);
      text(g, 'CUP STANDINGS', W / 2, 80, 54, '#ffe040', 'center', { head: true });
      text(g, `After ${this.trk.def.name} (${this.cupIdx + 1}/${this.trackList.length})`, W / 2, 130, 26, '#9fe0ff', 'center');
      const st = this.cars.slice().sort((a, b) => this.cupPts[this.cars.indexOf(b)] - this.cupPts[this.cars.indexOf(a)]);
      st.forEach((c, i) => {
        const y = 200 + i * 62;
        panel(g, W / 2 - 360, y - 26, 720, 52, c.human ? 'rgba(40,60,120,0.9)' : 'rgba(10,12,30,0.85)', c.human ? c.pcolor : false);
        text(g, `${i + 1}.`, W / 2 - 330, y, 28, '#fff');
        g.save(); g.translate(W / 2 - 250, y); g.scale(0.9, 0.9); this.carBody(g, c); g.restore();
        text(g, this.nm(c), W / 2 - 205, y, 26, '#fff');
        text(g, String(this.cupPts[this.cars.indexOf(c)]), W / 2 + 320, y, 30, '#ffe040', 'right', { head: true });
      });
      text(g, this.stateT < 5 ? 'Press ✕ to continue' : 'Next race coming up…', W / 2, H - 40, 26, '#fff', 'center');
    }
  }

  function fmtT(t) { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; }
  function ordinal(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }

  Hub.register({
    id: 'rally', title: 'Crackpot Rally', players: '1-2P', color: '#5a2a8a', accent: '#ffd23a',
    tagline: 'Eight crackpot racers, 24 ridiculous gadgets, one finish line.',
    desc: 'A steam car, a rocket-powered rocking chair, a flying biplane-car, a monster truck, a demolition cart, a hearse, a food truck and a rocket tandem bike. Collect cogs to power each racer\'s three gadgets: punch gloves, knitting-needle missiles, smoke screens, shrink rays, anvils from the sky and more. Drift for mini-turbos, trick off ramps, take risky shortcuts, or battle in Showdown where the screen itself is the enemy.',
    options: [
      { key: 'mode', label: 'Mode', values: ['Race', 'Cup', 'Showdown'] },
      { key: 'track', label: 'Track', values: TRACKS.map((t) => t.name).concat(['Random']), when: (n, o) => o.mode !== 'Cup' },
      { key: 'laps', label: 'Laps', values: [3, 5, 2], when: (n, o) => o.mode !== 'Showdown' },
      { key: 'points', label: 'Rounds to win', values: [3, 5], when: (n, o) => o.mode === 'Showdown' },
      { key: 'cpus', label: 'CPU racers', values: [5, 3, 1, 0] },
      { key: 'skill', label: 'CPU skill', values: ['Easy', 'Medium', 'Hard'], def: 1 },
      { key: 'racer1', label: 'P1 racer', values: RACERS.map((r) => r.name), def: 0 },
      { key: 'racer2', label: 'P2 racer', values: RACERS.map((r) => r.name), def: 4, when: (n) => n >= 2 },
      { key: 'steer', label: 'Steering', values: ['Point', 'Classic'], labels: ['Point the stick', 'Classic (turn left/right)'] },
      { key: 'auto', label: 'Auto-gas', values: ['Off', 'On'] },
    ],
    help: [['LS', 'Steer'], ['A', 'Gas'], ['X', 'Brake / reverse'], ['R2', 'Drift (hold through a turn for a mini-turbo)'], ['L1', 'Hop · trick in the air for a boost'], ['B', 'Gadget 1 (1 cog)'], ['Y', 'Gadget 2 (2 cogs)'], ['R1', 'Gadget 3 (3 cogs)']],
    song: SONG,
    icon(g, w, h, t) {
      g.fillStyle = '#d9944a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#fff'; g.lineWidth = 44; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.36, h * 0.3, 0, 0, TAU); g.stroke();
      g.setLineDash([16, 16]); g.strokeStyle = '#d03020'; g.stroke(); g.setLineDash([]);
      g.strokeStyle = '#6a5a50'; g.lineWidth = 36; g.stroke();
      for (let i = 0; i < 3; i++) {
        const a = t * 1.2 + i * 0.5, x = w / 2 + Math.cos(a) * w * 0.36, y = h / 2 + Math.sin(a) * h * 0.3;
        g.save(); g.translate(x, y); g.rotate(a + Math.PI / 2); g.scale(0.7, 0.7);
        g.fillStyle = [RACERS[0].c, RACERS[1].c, RACERS[4].c][i]; rrect(g, -20, -10, 40, 20, 5); g.fill();
        g.fillStyle = '#ffd8b0'; g.beginPath(); g.arc(-2, 0, 6, 0, TAU); g.fill();
        g.restore();
      }
    },
    create(env) { return new Game(env); },
  });
})();
