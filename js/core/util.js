'use strict';
// Shared helpers: math, random numbers, drawing, particles.
const W = 1280, H = 720; // every game draws in this logical size

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sign = (v) => (v < 0 ? -1 : v > 0 ? 1 : 0);
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const TAU = Math.PI * 2;
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const approach = (v, target, step) => (v < target ? Math.min(v + step, target) : Math.max(v - step, target));
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const smooth = (t) => t * t * (3 - 2 * t);

// Seeded RNG (mulberry32), for levels that must be the same every time
function seeded(seed) {
  let s = seed >>> 0;
  const f = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + f() * (b - a);
  f.int = (a, b) => Math.floor(a + f() * (b - a + 1));
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}

const HEAD_FONT = '"Arial Black", "Arial Bold", Impact, sans-serif';
const BODY_FONT = '"Trebuchet MS", "Segoe UI", Verdana, Arial, sans-serif';
const P_COLORS = ['#2ad4ff', '#ffb020', '#ff4f7b', '#7dff5a'];
const P_NAMES = ['P1', 'P2', 'CPU', 'CPU'];

// Text with an outline, the main way the games print things.
// Outlined text is drawn once into a small image and reused (an LRU cache), as
// stroking every glyph's outline each frame is slow on TV graphics chips.
const TEXT_CACHE = new Map();
const TEXT_CACHE_MAX = 400;
let textScratch = null;
function text(g, str, x, y, size, color, align, opts) {
  opts = opts || {};
  str = String(str);
  const font = `${opts.weight || 'bold'} ${size}px ${opts.font || (opts.head ? HEAD_FONT : BODY_FONT)}`;
  align = align || 'left';
  const base = opts.base || 'middle';
  g.font = font; g.textAlign = align; g.textBaseline = base;
  color = color || '#fff';
  if (opts.outline === false || !str.trim()) { g.fillStyle = color; g.fillText(str, x, y); return; }
  const lw = opts.lw || Math.max(2, size / 6), stroke = opts.stroke || 'rgba(0,0,0,0.85)';
  // render at a higher resolution if this is drawn scaled up
  const m = g.getTransform(), sc = Math.hypot(m.a, m.b), res = sc <= 1.05 ? 1 : sc <= 1.6 ? 1.5 : 2;
  const key = font + '\u0001' + str + '\u0001' + color + '\u0001' + align + base + lw + stroke + res;
  let e = TEXT_CACHE.get(key);
  if (e) { TEXT_CACHE.delete(key); TEXT_CACHE.set(key, e); } else {
    if (!textScratch) textScratch = makeCanvas(4, 4).getContext('2d');
    const t = textScratch;
    t.font = font; t.textAlign = align; t.textBaseline = base;
    const mt = t.measureText(str), pad = Math.ceil(lw / 2) + 2;
    const L = Math.ceil(mt.actualBoundingBoxLeft) + pad, R = Math.ceil(mt.actualBoundingBoxRight) + pad;
    const A = Math.ceil(mt.actualBoundingBoxAscent) + pad, D = Math.ceil(mt.actualBoundingBoxDescent) + pad;
    const cv = makeCanvas(Math.max(1, Math.ceil((L + R) * res)), Math.max(1, Math.ceil((A + D) * res)));
    const c = cv.getContext('2d');
    c.scale(res, res);
    c.font = font; c.textAlign = align; c.textBaseline = base;
    c.lineJoin = 'round'; c.lineWidth = lw; c.strokeStyle = stroke; c.strokeText(str, L, A);
    c.fillStyle = color; c.fillText(str, L, A);
    e = { cv, L, A, w: cv.width / res, h: cv.height / res };
    TEXT_CACHE.set(key, e);
    if (TEXT_CACHE.size > TEXT_CACHE_MAX) TEXT_CACHE.delete(TEXT_CACHE.keys().next().value);
  }
  let dx = x - e.L, dy = y - e.A;
  // unscaled, unrotated: snap to whole pixels so the image stays crisp
  if (m.a === 1 && m.b === 0 && m.c === 0 && m.d === 1) { dx = Math.round(dx + m.e) - m.e; dy = Math.round(dy + m.f) - m.f; }
  g.drawImage(e.cv, dx, dy, e.w, e.h);
}

function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function panel(g, x, y, w, h, fill, stroke) {
  rrect(g, x, y, w, h, Math.min(16, h / 4));
  g.fillStyle = fill || 'rgba(8,10,24,0.82)';
  g.fill();
  if (stroke !== false) { g.lineWidth = 3; g.strokeStyle = stroke || 'rgba(255,255,255,0.25)'; g.stroke(); }
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Shade a #rrggbb colour: f < 0 darker, f > 0 lighter
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
  const t = f < 0 ? 0 : 255, p = Math.abs(f);
  r = Math.round((t - r) * p) + r; gg = Math.round((t - gg) * p) + gg; b = Math.round((t - b) * p) + b;
  return '#' + ((1 << 24) + (r << 16) + (gg << 8) + b).toString(16).slice(1);
}

// Simple particle pool used by most games
class Particles {
  constructor() { this.list = []; }
  add(x, y, vx, vy, life, color, size, opts) {
    if (this.list.length > 900) this.list.shift();
    this.list.push(Object.assign({ x, y, vx, vy, life, max: life, color, size, grav: 0, drag: 0, shape: 'sq', z: 0, vz: 0 }, opts || {}));
  }
  burst(x, y, n, color, speed, life, size, opts) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = speed * (0.3 + Math.random() * 0.7);
      this.add(x, y, Math.cos(a) * s, Math.sin(a) * s, life * (0.5 + Math.random() * 0.5), Array.isArray(color) ? pick(color) : color, size, opts);
    }
  }
  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) { L.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; }
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
  }
  draw(g, ox, oy, scale) {
    ox = ox || 0; oy = oy || 0; scale = scale || 1;
    for (const p of this.list) {
      const a = Math.min(1, p.life / p.max * 1.5);
      g.globalAlpha = a;
      g.fillStyle = p.color;
      const s = p.size * (p.shrink ? p.life / p.max : 1) * scale;
      const x = (p.x - ox) * scale, y = (p.y - oy) * scale;
      if (p.shape === 'c') { g.beginPath(); g.arc(x, y, s / 2, 0, TAU); g.fill(); }
      else g.fillRect(x - s / 2, y - s / 2, s, s);
    }
    g.globalAlpha = 1;
  }
  clear() { this.list.length = 0; }
}

// Screen shake helper
class Shake {
  constructor() { this.t = 0; this.mag = 0; this.x = 0; this.y = 0; }
  add(mag, t) { this.mag = Math.max(this.mag, mag); this.t = Math.max(this.t, t || 0.3); }
  update(dt) {
    if (this.t > 0) {
      this.t -= dt;
      const m = this.mag * Math.min(1, this.t * 4);
      this.x = (Math.random() * 2 - 1) * m; this.y = (Math.random() * 2 - 1) * m;
      if (this.t <= 0) { this.mag = 0; this.x = this.y = 0; }
    }
  }
}

// Countdown / banner messages shown in the middle of the screen
class Banner {
  constructor() { this.items = []; }
  show(str, color, time, size) { this.items = [{ str, color: color || '#fff', t: time || 1.5, max: time || 1.5, size: size || 90 }]; }
  update(dt) { for (const b of this.items) b.t -= dt; this.items = this.items.filter((b) => b.t > 0); }
  draw(g, cx, cy) {
    for (const b of this.items) {
      const age = b.max - b.t, pop = age < 0.15 ? 0.6 + age / 0.15 * 0.4 : 1;
      g.save();
      g.globalAlpha = Math.min(1, b.t * 3);
      g.translate(cx === undefined ? W / 2 : cx, cy === undefined ? H / 2 : cy);
      g.scale(pop, pop);
      text(g, b.str, 0, 0, b.size, b.color, 'center', { head: true, lw: b.size / 7 });
      g.restore();
    }
  }
}

// Draws a PlayStation face button glyph (for on-screen help)
function padGlyph(g, btn, x, y, r) {
  const col = { A: '#7fb4ff', B: '#ff6a6a', X: '#ff8de0', Y: '#53e0b0' }[btn];
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = '#1b1d2a'; g.fill();
  g.lineWidth = 2; g.strokeStyle = '#555a70'; g.stroke();
  g.strokeStyle = col || '#fff'; g.lineWidth = Math.max(2, r / 5);
  const s = r * 0.45;
  g.beginPath();
  if (btn === 'A') { g.moveTo(x - s, y - s); g.lineTo(x + s, y + s); g.moveTo(x + s, y - s); g.lineTo(x - s, y + s); }
  else if (btn === 'B') g.arc(x, y, s, 0, TAU);
  else if (btn === 'X') g.rect(x - s * 0.85, y - s * 0.85, s * 1.7, s * 1.7);
  else if (btn === 'Y') { g.moveTo(x, y - s); g.lineTo(x + s, y + s * 0.75); g.lineTo(x - s, y + s * 0.75); g.closePath(); }
  g.stroke();
  if (!col) text(g, BTN_LABEL[btn] || btn, x, y + 1, r * 0.8, '#fff', 'center', { head: true, outline: false });
  g.restore();
}

// Label for a button name in help text
const BTN_LABEL = { A: '✕', B: '○', X: '□', Y: '△', L1: 'L1', R1: 'R1', L2: 'L2', R2: 'R2', START: 'OPTIONS', LS: 'Left stick', RS: 'Right stick', DPAD: 'D-pad' };
