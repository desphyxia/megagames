'use strict';
// Unified input: gamepads (Gamepad API, "standard" mapping), pads forwarded by the
// Android TV app, and two keyboard layouts for testing on a PC.
// Button names follow PlayStation positions:
//   A = Cross (bottom), B = Circle (right), X = Square (left), Y = Triangle (top)
const BTNS = ['A', 'B', 'X', 'Y', 'L1', 'R1', 'L2', 'R2', 'SELECT', 'START', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT'];

const KB1 = {
  UP: ['KeyW'], DOWN: ['KeyS'], LEFT: ['KeyA'], RIGHT: ['KeyD'],
  A: ['Space', 'KeyF'], X: ['KeyG'], B: ['KeyR'], Y: ['KeyT'], L1: ['KeyQ'], R1: ['KeyE'],
  L2: ['KeyZ'], R2: ['ShiftLeft'], START: ['Escape', 'Digit1'], SELECT: ['Tab'],
  RUP: ['KeyI'], RDOWN: ['KeyK'], RLEFT: ['KeyJ'], RRIGHT: ['KeyL'],
};
const KB2 = {
  UP: ['ArrowUp'], DOWN: ['ArrowDown'], LEFT: ['ArrowLeft'], RIGHT: ['ArrowRight'],
  A: ['Numpad1', 'Comma'], X: ['Numpad2', 'Period'], B: ['Numpad3', 'Slash'], Y: ['Numpad5', 'Semicolon'],
  L1: ['Numpad4', 'BracketLeft'], R1: ['Numpad6', 'BracketRight'], L2: ['Numpad7'], R2: ['ShiftRight', 'Numpad0'],
  START: ['Enter', 'NumpadEnter'], SELECT: ['Backspace'],
  RUP: ['Numpad8'], RDOWN: ['NumpadDecimal'], RLEFT: ['Numpad9'], RRIGHT: ['NumpadAdd'],
};

function prettyPadName(id) {
  if (/054c|playstation|dualshock|dualsense|wireless controller/i.test(id)) return 'PS Controller';
  if (/xbox|xinput|045e|28de|steam/i.test(id)) return 'Controller';
  return 'Gamepad';
}

const DEAD = 0.2;
function deadzone(x, y) {
  const m = Math.hypot(x, y);
  if (m < DEAD) return [0, 0];
  const k = Math.min(1, (m - DEAD) / (1 - DEAD)) / m;
  return [x * k, y * k];
}

class Device {
  constructor(id, type, map, index) {
    this.id = id; this.type = type; this.map = map; this.index = index;
    this.cur = {}; this.prev = {};
    this.connected = type === 'kb';
    this.name = type === 'kb' ? (id === 'kb1' ? 'Keyboard WASD' : 'Keyboard Arrows') : 'Gamepad';
    this.rep = {}; this.navEdge = {};
    this.ctl = { mx: 0, my: 0, sx: 0, sy: 0, rx: 0, ry: 0, held: {}, pressed: {}, released: {} };
    this.anyPressed = false;
    this.lastUsed = 0;
  }
  finish(dt, mx, my, sx, sy, rx, ry) {
    const c = this.ctl;
    c.mx = mx; c.my = my; c.sx = sx; c.sy = sy; c.rx = rx; c.ry = ry;
    c.held = this.cur; c.pressed = {}; c.released = {};
    let any = false;
    for (const b of BTNS) {
      if (this.cur[b] && !this.prev[b]) { c.pressed[b] = true; any = true; }
      if (!this.cur[b] && this.prev[b]) c.released[b] = true;
    }
    this.anyPressed = any;
    if (any || Math.abs(mx) > 0.5 || Math.abs(my) > 0.5) this.lastUsed = performance.now();
    const dirs = {
      UP: this.cur.UP || sy < -0.6, DOWN: this.cur.DOWN || sy > 0.6,
      LEFT: this.cur.LEFT || sx < -0.6, RIGHT: this.cur.RIGHT || sx > 0.6,
    };
    for (const k in dirs) {
      this.navEdge[k] = false;
      if (dirs[k]) {
        if (!this.rep[k]) { this.navEdge[k] = true; this.rep[k] = 0.38; }
        else { this.rep[k] -= dt; if (this.rep[k] <= 0) { this.navEdge[k] = true; this.rep[k] = 0.11; } }
      } else this.rep[k] = 0;
    }
  }
  readPad(gp, dt) {
    this.prev = this.cur;
    const B = gp.buttons, ax = gp.axes;
    const pr = (i) => !!(B[i] && (B[i].pressed || B[i].value > 0.5));
    // Firefox/Linux sometimes exposes a raw DualShock 4 layout
    const m = (gp.mapping !== 'standard' && /054c/i.test(gp.id)) ? { A: 1, B: 2, X: 0, Y: 3 } : { A: 0, B: 1, X: 2, Y: 3 };
    const cur = {
      A: pr(m.A), B: pr(m.B), X: pr(m.X), Y: pr(m.Y), L1: pr(4), R1: pr(5), L2: pr(6), R2: pr(7),
      SELECT: pr(8), START: pr(9), L3: pr(10), R3: pr(11), UP: pr(12), DOWN: pr(13), LEFT: pr(14), RIGHT: pr(15),
    };
    const [sx, sy] = deadzone(ax[0] || 0, ax[1] || 0);
    const [rx, ry] = deadzone(ax[2] || 0, ax[3] || 0);
    let mx = sx, my = sy;
    if (cur.LEFT || cur.RIGHT || cur.UP || cur.DOWN) {
      mx = (cur.RIGHT ? 1 : 0) - (cur.LEFT ? 1 : 0);
      my = (cur.DOWN ? 1 : 0) - (cur.UP ? 1 : 0);
      const l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
    }
    this.cur = cur;
    this.name = prettyPadName(gp.id);
    this.finish(dt, mx, my, sx, sy, rx, ry);
  }
  readKeys(keys, dt) {
    this.prev = this.cur;
    const m = this.map, k = (a) => !!a && a.some((c) => keys.has(c));
    const cur = {};
    for (const b of BTNS) cur[b] = k(m[b]);
    let x = (cur.RIGHT ? 1 : 0) - (cur.LEFT ? 1 : 0), y = (cur.DOWN ? 1 : 0) - (cur.UP ? 1 : 0);
    const l = Math.hypot(x, y); if (l) { x /= l; y /= l; }
    const rx = (k(m.RRIGHT) ? 1 : 0) - (k(m.RLEFT) ? 1 : 0), ry = (k(m.RDOWN) ? 1 : 0) - (k(m.RUP) ? 1 : 0);
    this.cur = cur;
    this.finish(dt, x, y, x, y, rx, ry);
  }
  clear() { this.prev = this.cur; this.cur = {}; this.finish(0, 0, 0, 0, 0, 0, 0); }
  rumble(strong, weak, ms) {
    if (this.type !== 'gp' || !Settings.rumble) return;
    if (this.forwarded) { // Android TV app
      try { if (window.megaTv && window.megaTv.rumble) window.megaTv.rumble(this.index, ms, Math.max(strong, weak)); } catch (e) { /* optional */ }
      return;
    }
    try {
      const gp = navigator.getGamepads()[this.index];
      const a = gp && gp.vibrationActuator;
      if (a && a.playEffect) a.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
    } catch (e) { /* rumble is optional */ }
  }
}

// A controller driven by code (CPU players use the same interface as humans)
class VirtualPad {
  constructor() {
    this.type = 'cpu'; this.name = 'CPU'; this.connected = true;
    this.ctl = { mx: 0, my: 0, sx: 0, sy: 0, rx: 0, ry: 0, held: {}, pressed: {}, released: {} };
    this.navEdge = {};
    this.want = {};
  }
  // Call once per tick after setting want/move
  set(mx, my, buttons) {
    const c = this.ctl, prev = c.held;
    c.mx = c.sx = mx; c.my = c.sy = my;
    const held = {}; c.pressed = {}; c.released = {};
    for (const b of BTNS) {
      held[b] = !!(buttons && buttons[b]);
      if (held[b] && !prev[b]) c.pressed[b] = true;
      if (!held[b] && prev[b]) c.released[b] = true;
    }
    c.held = held;
  }
  rumble() {}
}

// Controllers forwarded by the Android TV app (tv/). The TV's browser view
// doesn't pass controllers to the page, so the app sends each button and stick
// change here as window.megaPad.native(pad, kind, index, value), using the
// browser's "standard gamepad" numbering. kind: 'b' button, 'a' axis, 'c' connected.
function makeForwardedPad(i) {
  return {
    id: 'TV controller', index: i, connected: true, mapping: 'standard',
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0],
  };
}

const Input = {
  forwarded: [],
  keys: new Set(),
  taps: new Set(), // keys pressed and released between two polls
  devices: new Map(),
  init() {
    addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      this.taps.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Backspace', 'Slash'].includes(e.code)) e.preventDefault();
      Sound.unlock();
      if (e.code === 'F2') toggleFullscreen();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousedown', () => Sound.unlock());
    addEventListener('touchstart', () => Sound.unlock());
    addEventListener('dblclick', () => toggleFullscreen());
    this.devices.set('kb1', new Device('kb1', 'kb', KB1));
    this.devices.set('kb2', new Device('kb2', 'kb', KB2));
  },
  poll(dt) {
    // Once the TV app has sent anything, only its pads count: the browser view
    // may also list the controller, but that copy never sees any presses.
    const gps = this.forwarded.length ? this.forwarded : (navigator.getGamepads ? navigator.getGamepads() : []);
    const seen = new Set();
    for (let i = 0; i < gps.length; i++) {
      const gp = gps[i];
      if (!gp || !gp.connected) continue;
      const id = 'gp' + i;
      seen.add(id);
      let d = this.devices.get(id);
      if (!d) { d = new Device(id, 'gp', null, i); this.devices.set(id, d); }
      d.connected = true;
      d.forwarded = gps === this.forwarded;
      d.readPad(gp, dt);
      if (d.anyPressed) Sound.unlock();
    }
    for (const d of this.devices.values()) {
      if (d.type === 'gp' && !seen.has(d.id)) { d.connected = false; d.clear(); }
    }
    const keys = new Set([...this.keys, ...this.taps]);
    this.taps.clear();
    this.devices.get('kb1').readKeys(keys, dt);
    this.devices.get('kb2').readKeys(keys, dt);
  },
  list() { return [...this.devices.values()]; },
};

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen();
  } catch (e) { /* ignore */ }
}

window.megaPad = {
  native(pad, kind, index, value) {
    const f = Input.forwarded;
    while (f.length <= pad) f.push(null);
    if (!f[pad]) f[pad] = makeForwardedPad(pad);
    const p = f[pad];
    if (kind === 'b') { const b = p.buttons[index]; if (b) { b.pressed = value > 0.5; b.value = value > 0.5 ? 1 : 0; } }
    else if (kind === 'a') p.axes[index] = Math.max(-1, Math.min(1, value));
    else if (kind === 'c') {
      p.connected = value > 0.5;
      if (!p.connected) { p.buttons.forEach((b) => { b.pressed = false; b.value = 0; }); p.axes.fill(0); }
    }
  },
  // The TV remote's Back button: true if the app handled it, false to close the app.
  back() { return typeof Hub !== 'undefined' ? Hub.back() : false; },
  // The TV switched away (Home button, another app): pause.
  pause() { if (typeof Hub !== 'undefined') Hub.autoPause(); },
};
