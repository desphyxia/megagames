'use strict';
// Heat Index Overhead: a top-down open-world crime sandbox in a late-90s
// arcade style. Port Solace, 2041: privatised AI police (HALO Security),
// live-streamed getaways, a seeded city of six districts on a bay.
// Everything is drawn in code. The city's ground is baked lazily into 512px
// tiles (an LRU cache), buildings get a cheap pseudo-3D look (roofs offset by
// parallax, walls batched per colour), and an adaptive quality governor trims
// traffic, people, particles and lights when frames run long.
(() => {
  // ------------------------------------------------------------------ world constants
  const BP = 640;            // block pitch (road centre to road centre)
  const NB = 18;             // blocks per side
  const WORLD = BP * NB;     // 11520 px
  const RH = 64;             // road half width (2 lanes each way)
  const SWW = 24;            // sidewalk width
  const TS = 512;            // ground tile size
  const GC = 32, GN = WORLD / GC; // surface grid
  const SC = 320, SCN = WORLD / SC; // static collider grid
  const EC = 256, ECN = Math.ceil(WORLD / EC); // entity grid
  const NN = NB + 1;         // lattice nodes per side
  const PAR = 0.00062;       // building parallax per unit of height
  const S_WATER = 0, S_ROAD = 1, S_WALK = 2, S_GRASS = 3, S_SAND = 4, S_DECK = 5, S_SOLID = 6, S_YARD = 7;
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const SAVE_KEY = 'megagames.heat2d.save';

  const DISTRICTS = [
    { key: 'glass', name: 'Glasswater', ground: '#8f99a3', walk: '#b8c0c8', curb: '#e2e7ec', walls: ['#55779a', '#45678a', '#7890a8', '#3a5470', '#8aa4bc'], roofs: ['#c4d4e4', '#a6bed6', '#8ea8c2', '#d8e4ee'], hmin: 110, hmax: 300, col: '#6fb6ff' },
    { key: 'neon', name: 'Neon Mile', ground: '#4c4858', walk: '#86809a', curb: '#c4bcd4', walls: ['#5a3a70', '#40305c', '#702e5c', '#2e406c'], roofs: ['#4a3a5c', '#3c3050', '#5a3454', '#30405a'], hmin: 45, hmax: 120, col: '#ff4fd8' },
    { key: 'salt', name: 'Saltline', ground: '#e2cf9c', walk: '#efe4c8', curb: '#fff6e2', walls: ['#e89c78', '#74c4bc', '#eccc6c', '#e47898', '#9cc4ec'], roofs: ['#fbefe2', '#f4d8c4', '#d6efe8', '#fff0bc'], hmin: 24, hmax: 80, col: '#ffd060' },
    { key: 'iron', name: 'Ironyard', ground: '#77715f', walk: '#99937f', curb: '#b8b2a2', walls: ['#6a5848', '#485a5a', '#7a4838', '#58606e'], roofs: ['#8a8e90', '#6c7a7a', '#9a7a62', '#78849a'], hmin: 26, hmax: 60, col: '#ff8a3a' },
    { key: 'verd', name: 'Verdant Heights', ground: '#6a9c56', walk: '#cec8b2', curb: '#ebe6d6', walls: ['#e8dcc0', '#d6c6a6', '#f0e8d8', '#c6b696'], roofs: ['#c0603a', '#a8503a', '#cf7a4a', '#8a5a4a'], hmin: 20, hmax: 44, col: '#7ddc6a' },
    { key: 'old', name: 'Old Quarter', ground: '#839e68', walk: '#bcb6a6', curb: '#dad6ca', walls: ['#b07a5a', '#9a6a4a', '#c09070', '#8a7a6a', '#a8886a'], roofs: ['#7a5a4a', '#6a6a72', '#8a4a3a', '#5a5a5c', '#946a52'], hmin: 18, hmax: 50, col: '#c8a070' },
  ];
  const D_GLASS = 0, D_NEON = 1, D_SALT = 2, D_IRON = 3, D_VERD = 4, D_OLD = 5;
  // all wall colours in one palette: building.wall indexes it; each has 2 shades
  const WALLPAL = [];
  const wallIndex = (c) => { let i = WALLPAL.indexOf(c); if (i < 0) { i = WALLPAL.length; WALLPAL.push(c); } return i; };
  const WALLSH = []; // [i*2] side walls (darker), [i*2+1] front/back walls
  function wallShades() { WALLSH.length = 0; for (const c of WALLPAL) { WALLSH.push(shade(c, -0.32), shade(c, -0.12)); } }

  // ------------------------------------------------------------------ vehicles
  const VT = {
    compact: { name: 'Compact', shape: 'car', len: 36, wid: 19, maxV: 500, acc: 420, grip: 8.5, turn: 2.8, mass: 1, hp: 80, cols: ['#d8443c', '#3c7cd8', '#e8e2d0', '#5a9a4a', '#9a5ac8', '#e89a3c', '#5ac8c8'] },
    muscle: { name: 'Muscle', shape: 'car', len: 44, wid: 21, maxV: 640, acc: 560, grip: 7.2, turn: 2.55, mass: 1.3, hp: 110, nitro: true, stripe: true, cols: ['#c8202c', '#202428', '#ff8a10', '#2050c8', '#f0d020'] },
    super: { name: 'EV Supercar', shape: 'super', len: 44, wid: 21, maxV: 760, acc: 660, grip: 9.6, turn: 2.95, mass: 1.1, hp: 90, nitro: true, cols: ['#ffd23a', '#f04060', '#30e0c0', '#ffffff', '#8a5aff'] },
    van: { name: 'Van', shape: 'van', len: 50, wid: 24, maxV: 450, acc: 340, grip: 7.2, turn: 2.2, mass: 1.9, hp: 150, cols: ['#e8e8e8', '#4a7ab0', '#b0b0a0', '#6aa05a', '#d0a040'] },
    bike: { name: 'Motorbike', shape: 'bike', len: 30, wid: 11, maxV: 650, acc: 640, grip: 10.5, turn: 3.5, mass: 0.5, hp: 50, bike: true, cols: ['#e83030', '#2a2a2a', '#30a0ff', '#f0f0f0', '#ff9a20'] },
    taxi: { name: 'Taxi', shape: 'car', len: 40, wid: 20, maxV: 540, acc: 450, grip: 8.4, turn: 2.7, mass: 1.15, hp: 100, taxi: true, cols: ['#ffc820'] },
    cruiser: { name: 'HALO Cruiser', shape: 'cop', len: 44, wid: 21, maxV: 690, acc: 600, grip: 9.2, turn: 2.75, mass: 1.45, hp: 130, nitro: true, cop: true, cols: ['#e8eef4'] },
    hover: { name: 'Hover-bike', shape: 'hover', len: 34, wid: 16, maxV: 840, acc: 720, grip: 5.5, turn: 3.4, mass: 0.6, hp: 70, nitro: true, hover: true, bike: true, cols: ['#2ad4ff', '#ff4fd8'] },
    truck: { name: 'Container Truck', shape: 'truck', len: 80, wid: 26, maxV: 430, acc: 270, grip: 6.5, turn: 1.85, mass: 3.4, hp: 260, cols: ['#d06030', '#3070b0', '#40a060', '#c0a030'] },
    armor: { name: 'HALO Armoured Truck', shape: 'armor', len: 58, wid: 28, maxV: 560, acc: 430, grip: 8.4, turn: 2.1, mass: 3.6, hp: 420, cop: true, cols: ['#3a4452'] },
  };
  const TRAFFIC_TYPES = ['compact', 'compact', 'compact', 'compact', 'van', 'van', 'taxi', 'taxi', 'muscle', 'super', 'bike', 'compact'];

  // ------------------------------------------------------------------ weapons
  const WEAPONS = [
    { id: 'fist', name: 'Fists', melee: true },
    { id: 'stun', name: 'Stun Pistol', rate: 0.3, spd: 950, dmg: 22, spread: 0.03, pellets: 1, range: 0.75, give: 30, col: '#7ff0ff', stun: true },
    { id: 'smg', name: 'SMG', rate: 0.085, spd: 1050, dmg: 8, spread: 0.09, pellets: 1, range: 0.6, give: 120, col: '#ffe070' },
    { id: 'shotgun', name: 'Shotgun', rate: 0.72, spd: 900, dmg: 9, spread: 0.32, pellets: 7, range: 0.38, give: 16, col: '#ffb060' },
    { id: 'sticky', name: 'Sticky Charge', rate: 0.6, throw: true, give: 4, col: '#ff5050' },
    { id: 'emp', name: 'EMP Grenade', rate: 0.7, throw: true, give: 3, col: '#60d0ff' },
  ];
  const W_FIST = 0, W_STUN = 1, W_SMG = 2, W_SHOT = 3, W_STICKY = 4, W_EMP = 5;

  // ------------------------------------------------------------------ radio (original tunes)
  const rp = (s, n) => Array(n).fill(s).join(' ');
  const STATIONS = [
    {
      name: 'SOLACE FM 99.2', tag: 'synth-pop for sunsets', song: {
        bpm: 108,
        tracks: [
          { wave: 'square', vol: 0.045, notes: 'E5 - - . C5 - D5 - E5 - - . G5 - E5 - F5 - - . E5 - C5 - A4 - - . . . C5 - E5 - - . G5 - - . C6 - B5 - G5 - E5 - D5 - - - B4 - - . G4 - A4 - B4 - - .' },
          { wave: 'square', vol: 0.022, notes: rp('A4 C5 E5 C5', 4) + ' ' + rp('F4 A4 C5 A4', 4) + ' ' + rp('C5 E5 G5 E5', 4) + ' ' + rp('G4 B4 D5 B4', 4) },
          { wave: 'triangle', vol: 0.15, notes: 'A2 . A2 A3 . A2 . A2 A2 . A2 A3 . A2 G2 . F2 . F2 F3 . F2 . F2 F2 . F2 F3 . F2 E2 . C3 . C3 C4 . C3 . C3 C3 . C3 C4 . C3 B2 . G2 . G2 G3 . G2 . G2 G2 . G2 G3 . G2 A2 .' },
          { wave: 'drum', vol: 0.1, notes: 'k . h . s . h . k k h . s . h h' },
        ],
      },
    },
    {
      name: 'IRONWAVE 91.4', tag: 'dock-yard rock', song: {
        bpm: 140,
        tracks: [
          { wave: 'square', vol: 0.05, notes: 'E4 . G4 . A4 . E4 G4 . A4 B4 . A4 G4 E4 . D4 . E4 . G4 . D4 E4 . G4 A4 . G4 E4 D4 .' },
          { wave: 'sawtooth', vol: 0.06, notes: 'E2 E2 E3 E2 E2 E2 E3 E2 G2 G2 G3 G2 A2 A2 B2 B2 D2 D2 D3 D2 D2 D2 D3 D2 E2 E2 E3 E2 B1 B1 D2 D2' },
          { wave: 'drum', vol: 0.12, notes: 'k . h . s . h k k . h k s . h .' },
        ],
      },
    },
    {
      name: 'NEON BOUNCE 104', tag: 'all-night arcade dance', song: {
        bpm: 124,
        tracks: [
          { wave: 'square', vol: 0.04, notes: 'G5 . Eb5 . C5 . Eb5 . G5 . . Ab5 G5 . Eb5 . Ab5 . Eb5 . C5 . Eb5 . Ab5 . . Bb5 Ab5 . Eb5 . G5 . Eb5 . Bb4 . Eb5 . G5 . . Bb5 G5 . F5 . F5 . D5 . Bb4 . D5 . F5 - - - . . . .' },
          { wave: 'triangle', vol: 0.16, notes: '. . C3 C3 . . C3 . . . C3 C3 . . G2 . . . Ab2 Ab2 . . Ab2 . . . Ab2 Ab2 . . Eb2 . . . Eb3 Eb3 . . Eb3 . . . Eb3 Eb3 . . Bb2 . . . Bb2 Bb2 . . Bb2 . . . Bb2 Bb2 . . F2 .' },
          { wave: 'drum', vol: 0.11, notes: 'k . h . k . h . k . h . k . h .' },
          { wave: 'drum', vol: 0.08, notes: '. . . . s . . . . . . . s . . h' },
        ],
      },
    },
    {
      name: 'TIDE LO-FI 87.7', tag: 'beats to escape to', song: {
        bpm: 80,
        tracks: [
          { wave: 'triangle', vol: 0.1, vib: true, notes: 'A4 - - C5 - - E5 - - - . . D5 - C5 - B4 - - - G4 - - - . . . . . . . . A4 - - F4 - - D5 - - - C5 - A4 - - - G4 - - - E4 - - - . . . . . . . .' },
          { wave: 'sine', vol: 0.16, notes: 'F2 - - - . . A2 . F2 - - - . . C3 . E2 - - - . . G2 . E2 - - - . . B2 . D2 - - - . . F2 . D2 - - - . . A2 . C2 - - - . . E2 . C2 - - - . . G2 .' },
          { wave: 'drum', vol: 0.09, notes: 'k . . . s . . k . k . . s . . h' },
        ],
      },
    },
  ];
  const FOOT_SONG = {
    bpm: 96,
    tracks: [
      { wave: 'triangle', vol: 0.12, notes: 'D3 . . D3 . . A2 . C3 . . C3 . . G2 . Bb2 . . Bb2 . . F2 . A2 . . A2 . E2 . G2 .' },
      { wave: 'square', vol: 0.025, notes: 'D5 . F5 . A5 . . . C5 . E5 . G5 . . . Bb4 . D5 . F5 . . . A4 . C#5 . E5 . . .' },
      { wave: 'drum', vol: 0.07, notes: 'k . h . . . h . k . h . . . h h' },
    ],
  };

  // ------------------------------------------------------------------ names & chat
  const CHAT_USERS = ['bytebandit', 'nana_nitro', 'skidmark_sam', 'pixelpelican', 'drone_hater', 'solace_sid', 'turbo_tess', 'lowkey_lou', 'glitchgoblin', 'chillwave_cat', 'mod_marty', 'beachbum99', 'crane_stan_acct', 'saltline_sue', 'neon_ned', 'gridlock_gus', 'kit_fanclub', 'vanlife_val', 'axolotl_ace', 'quiet_quinn'];
  const CHAT_COLS = ['#7fe3ff', '#ffb37f', '#b4ff7f', '#ff8fd0', '#ffe47f', '#c0a8ff', '#7fffc8'];
  const CHAT = {
    near: ['HOW did that not hit', 'inches!!', 'my heart rate rn', 'threading the needle', 'that bumper was SO close', 'paint transfer: zero', 'near miss counter going brrr'],
    drift: ['SIDEWAYS', 'tyre budget: gone', 'drift queen energy', 'smoke show!!', 'the angle on that', 'clip that drift'],
    jump: ['SEND IT', 'airtime!!', 'is that car flying', 'clip it clip it', 'gravity is a suggestion', 'stick the landing!!'],
    crash: ['oof', 'insurance hates this stream', 'F', 'that will buff out', 'crumple zone tested', 'bonk'],
    heat: ['HALO is mad lol', 'drones incoming', 'run run run', 'chat this is so illegal', 'the flames!!', 'sirens = content'],
    boom: ['KABOOM', 'fireworks!!', 'rip that car', 'cartoon physics', 'that was a whole budget'],
    escape: ['they lost you!! GG', 'ghosted HALO', 'smooth getaway', 'HALO in shambles', 'too easy'],
    caught: ['noooo', 'detained speedrun', 'pay the fine lol', 'HALO wins this round', 'L'],
    idle: ['do a flip', 'is the stream frozen?', 'first', 'hi from Saltline', 'lurking', 'lo-fi radio pls', 'where is Kit', 'scenic drive arc'],
    hack: ['Kit is cooking', 'hacker voice: I am in', 'lights go brrr', 'firewall? never heard of her', 'beep boop'],
    mission: ['Mama Lux never misses', 'new job new chaos', 'heist arc LETS GO', 'lore drop'],
    crane: ['Crane is a fraud', 'HALO fail compilation', 'unsubscribed from Crane', 'billionaire speedrun to zero'],
    money: ['tipped $5: buy a seatbelt', 'tipped $2: for the tyres', 'tipped $10: more drones pls', 'tipped $1: gas money'],
    stunt: ['STUNT JUMP!!', 'certified sendable', 'that ramp had it coming'],
  };

  // ------------------------------------------------------------------ sprite factory
  const SPR = new Map();
  function spr(key, w, h, fn) {
    let c = SPR.get(key);
    if (!c) { c = makeCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h))); fn(c.getContext('2d'), c.width, c.height); SPR.set(key, c); }
    return c;
  }
  function radial(c, x, y, r, stops) {
    const gr = c.createRadialGradient(x, y, 0, x, y, r);
    for (const [o, col] of stops) gr.addColorStop(o, col);
    return gr;
  }
  function wheelsRect(c, hl, hw, tw) {
    const tx = hl * 0.6;
    c.fillStyle = '#121212';
    c.fillRect(tx - tw / 2, -hw - 1.5, tw, 3.5); c.fillRect(tx - tw / 2, hw - 2, tw, 3.5);
    c.fillRect(-tx - tw / 2, -hw - 1.5, tw, 3.5); c.fillRect(-tx - tw / 2, hw - 2, tw, 3.5);
  }
  function drawVeh(c, T, col, wreck) {
    const hl = T.len / 2, hw = T.wid / 2, dark = shade(col, -0.5), lite = shade(col, 0.3);
    const glass = wreck ? '#151515' : '#1d3048', glass2 = wreck ? '#202020' : '#3a5878';
    const head = wreck ? '#333' : '#fff6c0', tail = wreck ? '#333' : '#ff3030';
    c.lineJoin = 'round';
    switch (T.shape) {
      case 'bike': case 'hover': {
        if (T.shape === 'bike') {
          c.fillStyle = '#111'; rrect(c, hl - 10, -2.5, 10, 5, 2); c.fill(); rrect(c, -hl, -2.5, 10, 5, 2); c.fill();
          c.fillStyle = dark; rrect(c, -hl + 6, -hw + 1, T.len - 12, T.wid - 2, 4); c.fill();
          c.fillStyle = col; rrect(c, -hl + 8, -hw + 2.5, T.len - 17, T.wid - 5, 3); c.fill();
          c.fillStyle = '#ccc'; c.fillRect(hl - 11, -hw - 1, 2, T.wid + 2); // handlebar
        } else {
          c.fillStyle = wreck ? '#222' : 'rgba(42,212,255,0.55)'; rrect(c, -hl, -hw, T.len, T.wid, 7); c.fill();
          c.fillStyle = dark; c.beginPath(); c.moveTo(hl, 0); c.lineTo(-hl + 4, -hw + 2); c.lineTo(-hl + 8, 0); c.lineTo(-hl + 4, hw - 2); c.closePath(); c.fill();
          c.fillStyle = col; c.beginPath(); c.moveTo(hl - 3, 0); c.lineTo(-hl + 8, -hw + 4); c.lineTo(-hl + 11, 0); c.lineTo(-hl + 8, hw - 4); c.closePath(); c.fill();
          c.fillStyle = wreck ? '#333' : '#e8fbff'; c.fillRect(-hl + 2, -hw + 1, 4, 3); c.fillRect(-hl + 2, hw - 4, 4, 3);
        }
        // rider
        c.fillStyle = '#2a2a33'; c.beginPath(); c.ellipse(-2, 0, 5, 6.5, 0, 0, TAU); c.fill();
        c.fillStyle = wreck ? '#333' : '#111'; c.beginPath(); c.arc(1, 0, 4, 0, TAU); c.fill();
        c.fillStyle = wreck ? '#333' : '#e8e8e8'; c.fillRect(2.5, -2, 1.5, 4);
        c.fillStyle = head; c.fillRect(hl - 2, -1.5, 2, 3);
        return;
      }
      case 'truck': {
        wheelsRect(c, hl, hw, 9);
        c.fillStyle = '#121212'; c.fillRect(-hl * 0.15 - 4, -hw - 1.5, 8, 3.5); c.fillRect(-hl * 0.15 - 4, hw - 2, 8, 3.5);
        // container
        c.fillStyle = dark; c.fillRect(-hl, -hw, T.len - 20, T.wid);
        c.fillStyle = col; c.fillRect(-hl + 1.5, -hw + 1.5, T.len - 23, T.wid - 3);
        c.fillStyle = shade(col, -0.18); for (let x = -hl + 6; x < hl - 24; x += 6) c.fillRect(x, -hw + 2, 2, T.wid - 4);
        // cab
        c.fillStyle = '#d8d8d0'; rrect(c, hl - 19, -hw + 1, 19, T.wid - 2, 4); c.fill();
        c.fillStyle = glass; c.fillRect(hl - 7, -hw + 3, 4, T.wid - 6);
        c.fillStyle = head; c.fillRect(hl - 2, -hw + 3, 2, 3); c.fillRect(hl - 2, hw - 6, 2, 3);
        c.fillStyle = tail; c.fillRect(-hl, -hw + 1, 2, 3); c.fillRect(-hl, hw - 4, 2, 3);
        return;
      }
      case 'armor': {
        wheelsRect(c, hl, hw, 10);
        c.fillStyle = '#15181c'; rrect(c, -hl, -hw, T.len, T.wid, 5); c.fill();
        c.fillStyle = col; rrect(c, -hl + 2, -hw + 2, T.len - 4, T.wid - 4, 4); c.fill();
        c.fillStyle = shade(col, 0.15); c.fillRect(-hl + 6, -hw + 5, T.len - 22, T.wid - 10);
        c.fillStyle = wreck ? '#333' : '#2ad4ff'; c.fillRect(-hl + 3, -hw + 2, T.len - 6, 2); c.fillRect(-hl + 3, hw - 4, T.len - 6, 2);
        c.fillStyle = glass; c.fillRect(hl - 13, -hw + 5, 5, T.wid - 10);
        c.strokeStyle = wreck ? '#333' : '#2ad4ff'; c.lineWidth = 2; c.beginPath(); c.arc(-6, 0, 6, 0, TAU); c.stroke();
        c.fillStyle = wreck ? '#333' : '#ff3050'; c.fillRect(hl - 18, -hw + 3, 3, 4); c.fillStyle = wreck ? '#333' : '#3070ff'; c.fillRect(hl - 18, hw - 7, 3, 4);
        c.fillStyle = head; c.fillRect(hl - 2, -hw + 3, 2, 4); c.fillRect(hl - 2, hw - 7, 2, 4);
        return;
      }
      case 'van': {
        wheelsRect(c, hl, hw, 8);
        c.fillStyle = dark; rrect(c, -hl, -hw, T.len, T.wid, 4); c.fill();
        c.fillStyle = col; rrect(c, -hl + 1.5, -hw + 1.5, T.len - 3, T.wid - 3, 3.5); c.fill();
        c.fillStyle = glass; rrect(c, hl - 12, -hw + 3, 6, T.wid - 6, 2); c.fill();
        c.fillStyle = lite; c.fillRect(-hl + 5, -hw + 4, T.len - 20, T.wid - 8);
        c.fillStyle = shade(col, -0.1); for (let x = -hl + 9; x < hl - 16; x += 8) c.fillRect(x, -hw + 4, 1.5, T.wid - 8);
        c.fillStyle = head; c.fillRect(hl - 2, -hw + 2, 2, 4); c.fillRect(hl - 2, hw - 6, 2, 4);
        c.fillStyle = tail; c.fillRect(-hl, -hw + 2, 2, 4); c.fillRect(-hl, hw - 6, 2, 4);
        return;
      }
      default: {
        const isSuper = T.shape === 'super', isCop = T.shape === 'cop';
        wheelsRect(c, hl, hw, isSuper ? 9 : 8);
        const r = isSuper ? 8 : 6;
        c.fillStyle = dark; rrect(c, -hl, -hw, T.len, T.wid, r); c.fill();
        c.fillStyle = isCop && !wreck ? '#1c2026' : col; rrect(c, -hl + 1.5, -hw + 1.5, T.len - 3, T.wid - 3, r - 1); c.fill();
        if (isCop && !wreck) { c.fillStyle = col; c.fillRect(-hl * 0.55, -hw + 1.5, T.len * 0.72, T.wid - 3); }
        // windshield, roof, rear window
        const wf = isSuper ? hl * 0.42 : hl * 0.36, wr = isSuper ? -hl * 0.35 : -hl * 0.48;
        c.fillStyle = glass; c.beginPath();
        c.moveTo(wf + 7, -hw + 3); c.lineTo(wf + 7, hw - 3); c.lineTo(wf, hw - 4); c.lineTo(wf, -hw + 4); c.closePath(); c.fill();
        c.fillStyle = glass2; rrect(c, wr, -hw + 3.5, wf - wr, T.wid - 7, 3); c.fill();
        c.fillStyle = isCop && !wreck ? '#f4f8fc' : lite; rrect(c, wr + 3, -hw + 4.5, wf - wr - 6, T.wid - 9, 2.5); c.fill();
        c.fillStyle = glass; c.fillRect(wr - 4, -hw + 4, 4, T.wid - 8);
        if (T.stripe && !wreck) { c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(-hl + 2, -2.5, T.len - 4, 1.8); c.fillRect(-hl + 2, 0.7, T.len - 4, 1.8); }
        if (isSuper) { c.fillStyle = dark; c.fillRect(-hl + 1, -hw + 1, 4, T.wid - 2); c.fillStyle = wreck ? '#333' : '#7fffe8'; c.fillRect(hl - 3, -hw + 3, 2, T.wid - 6); }
        if (T.taxi && !wreck) {
          c.fillStyle = '#222'; for (let k = 0; k < 6; k++) c.fillRect(-hl + 4 + k * 5.5, (k % 2 ? hw - 3.5 : -hw + 1.5), 3, 2);
          c.fillStyle = '#fff'; c.fillRect(-3, -4, 6, 8); c.fillStyle = '#e03030'; c.fillRect(-2, -3, 4, 6);
        }
        if (isCop) {
          if (!wreck) {
            c.fillStyle = '#2ad4ff'; c.fillRect(-hl + 3, -hw + 1.5, T.len - 8, 1.6); c.fillRect(-hl + 3, hw - 3.1, T.len - 8, 1.6);
            c.strokeStyle = '#2ad4ff'; c.lineWidth = 1.5; c.beginPath(); c.arc(hl * 0.62, 0, 3.2, 0, TAU); c.stroke();
          }
          c.fillStyle = wreck ? '#333' : '#ff2a44'; c.fillRect(-3, -hw + 3, 4, hw - 3);
          c.fillStyle = wreck ? '#333' : '#2a6aff'; c.fillRect(-3, 0, 4, hw - 3);
        }
        c.fillStyle = head; c.fillRect(hl - 2.5, -hw + 2.5, 2.5, 3.5); c.fillRect(hl - 2.5, hw - 6, 2.5, 3.5);
        c.fillStyle = tail; c.fillRect(-hl, -hw + 2.5, 2, 3.5); c.fillRect(-hl, hw - 6, 2, 3.5);
      }
    }
  }
  function vehSprite(type, col, wreck) {
    const T = VT[type];
    return spr('v' + type + col + (wreck ? 'w' : ''), T.len + 8, T.wid + 8, (c, w, h) => { c.translate(w / 2, h / 2); drawVeh(c, T, wreck ? '#3a3430' : col, wreck); });
  }
  function vehShadow(type) {
    const T = VT[type];
    return spr('vs' + type, T.len + 14, T.wid + 14, (c, w, h) => {
      c.translate(w / 2, h / 2);
      c.fillStyle = 'rgba(0,0,0,0.16)'; rrect(c, -T.len / 2 - 3, -T.wid / 2 - 3, T.len + 6, T.wid + 6, 9); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.2)'; rrect(c, -T.len / 2, -T.wid / 2, T.len, T.wid, 6); c.fill();
    });
  }

  // people: looks and frames (0 stand, 1/2 walk, 3 down, 4 sitting dizzy, 5 swim)
  const SKINS = ['#f2c7a0', '#d9a27a', '#a8724c', '#7a4e30', '#ffd9b8'];
  const HAIRS = ['#2a1e18', '#6a4020', '#d8b060', '#1a1a1a', '#a03020', '#e0e0e0', '#ff5a8a'];
  const SHIRTS = ['#e84a4a', '#4a8ae8', '#f0d040', '#50b860', '#e8e8e8', '#a050d0', '#f08030', '#30c0c0', '#ff70b0', '#606878'];
  const PANTS = ['#2a3448', '#4a3a2a', '#3a3a3a', '#6a6a7a', '#1e2a5a'];
  const LOOKS = [];
  function makeLook(o) { const l = Object.assign({ id: LOOKS.length, shirt: '#888', skin: SKINS[0], hair: HAIRS[0], pants: PANTS[0] }, o); LOOKS.push(l); return l; }
  for (let i = 0; i < 16; i++) makeLook({ shirt: SHIRTS[i % SHIRTS.length], skin: SKINS[(i * 3) % SKINS.length], hair: HAIRS[(i * 5) % 6], pants: PANTS[(i * 2) % PANTS.length], bald: i % 7 === 3 });
  const NCIV = LOOKS.length;
  const LOOK_COP = makeLook({ shirt: '#dfe6ee', skin: '#d9a27a', hair: '#2a2a2a', pants: '#2e3846', helmet: '#c8d2dc', visor: '#2ad4ff' });
  const LOOK_JUNO = makeLook({ shirt: '#2ad4ff', skin: '#f2c7a0', hair: '#ff5a8a', pants: '#20243a', jacket: true });
  const LOOK_KIT = makeLook({ shirt: '#ffb020', skin: '#8a5a3a', hair: '#1a1a1a', pants: '#3a3046', headset: true });
  const LOOK_CRANE = makeLook({ shirt: '#f4f4f8', skin: '#f2c7a0', hair: '#c8ccd4', pants: '#f4f4f8' });
  const LOOK_COURIER = makeLook({ shirt: '#2ad4ff', skin: '#d9a27a', hair: '#1a1a1a', pants: '#2e3846', helmet: '#2a2a2a' });
  function pedSprite(look, fr) {
    return spr('p' + look.id + '_' + fr, 30, 30, (c, w, h) => {
      c.translate(w / 2, h / 2);
      if (fr === 3) { // lying down, head towards +x
        c.fillStyle = look.pants; c.fillRect(-13, -3.5, 8, 3); c.fillRect(-13, 0.5, 8, 3);
        c.fillStyle = look.shirt; rrect(c, -6, -5, 12, 10, 4); c.fill();
        c.fillStyle = look.skin; c.fillRect(-2, -9, 3, 4); c.fillRect(-2, 5, 3, 4);
        c.fillStyle = look.skin; c.beginPath(); c.arc(9, 0, 4, 0, TAU); c.fill();
        c.fillStyle = look.helmet || look.hair; c.beginPath(); c.arc(10.5, 0, 3.4, -1.3, 1.3); c.fill();
        return;
      }
      if (fr === 5) { // swimming
        c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 9, 0, TAU); c.stroke();
        c.fillStyle = look.skin; c.fillRect(2, -8, 5, 2.5); c.fillRect(2, 5.5, 5, 2.5);
        c.fillStyle = look.skin; c.beginPath(); c.arc(2, 0, 4, 0, TAU); c.fill();
        c.fillStyle = look.helmet || look.hair; c.beginPath(); c.arc(0.5, 0, 3.6, Math.PI * 0.5, Math.PI * 1.5); c.fill();
        return;
      }
      if (fr === 4) { c.fillStyle = look.pants; c.fillRect(0, -4, 8, 3); c.fillRect(0, 1, 8, 3); }
      else {
        c.fillStyle = look.pants;
        const a = fr === 1 ? 5 : fr === 2 ? -5 : 0;
        c.fillRect(-2 + a, -4.5, 5, 3); c.fillRect(-2 - a, 1.5, 5, 3);
      }
      c.fillStyle = shade(look.shirt, -0.35); c.beginPath(); c.ellipse(-0.5, 0, 5, 8, 0, 0, TAU); c.fill();
      c.fillStyle = look.shirt; c.beginPath(); c.ellipse(-0.5, 0, 4, 7, 0, 0, TAU); c.fill();
      if (look.jacket) { c.fillStyle = '#1c2a3a'; c.fillRect(-1.5, -1, 3, 2); }
      c.fillStyle = look.skin; c.beginPath(); c.arc(fr === 1 ? -3 : 3, -7, 2, 0, TAU); c.arc(fr === 1 ? 3 : -3, 7, 2, 0, TAU); c.fill();
      c.fillStyle = look.skin; c.beginPath(); c.arc(1, 0, 4, 0, TAU); c.fill();
      if (look.helmet) { c.fillStyle = look.helmet; c.beginPath(); c.arc(0.5, 0, 4.4, 0, TAU); c.fill(); if (look.visor) { c.fillStyle = look.visor; c.fillRect(2.5, -3, 2.2, 6); } }
      else if (!look.bald) { c.fillStyle = look.hair; c.beginPath(); c.arc(-0.2, 0, 4, Math.PI * 0.45, Math.PI * 1.55); c.fill(); if (look.hair === '#ff5a8a') { c.beginPath(); c.arc(-1, 0, 4.6, Math.PI * 0.6, Math.PI * 1.4); c.fill(); } }
      if (look.headset) { c.fillStyle = '#2ad4ff'; c.fillRect(-0.5, -5, 2.5, 2); c.fillRect(-0.5, 3, 2.5, 2); c.fillRect(0, -4, 1, 8); }
      if (fr === 4) { c.fillStyle = '#ffe040'; for (let k = 0; k < 3; k++) { const a2 = k / 3 * TAU; c.fillRect(1 + Math.cos(a2) * 8 - 1.5, Math.sin(a2) * 8 - 1.5, 3, 3); } }
    });
  }

  // light and effect sprites
  function glowSprite(col, r) {
    return spr('g' + col + r, r * 2, r * 2, (c, w) => { c.fillStyle = radial(c, w / 2, w / 2, w / 2, [[0, col], [0.35, col.replace(/[\d.]+\)$/, (m) => (parseFloat(m) * 0.45) + ')')], [1, 'rgba(0,0,0,0)']]); c.fillRect(0, 0, w, w); });
  }
  const GLOW_LAMP = () => glowSprite('rgba(255,214,150,0.55)', 64);
  const GLOW_WHITE = () => glowSprite('rgba(255,255,255,0.9)', 32);
  const GLOW_RED = () => glowSprite('rgba(255,40,70,0.9)', 32);
  const GLOW_BLUE = () => glowSprite('rgba(40,110,255,0.9)', 32);
  const GLOW_FIRE = () => glowSprite('rgba(255,150,40,0.85)', 48);
  function headlightSprite() {
    return spr('headl', 160, 90, (c, w, h) => {
      c.fillStyle = radial(c, 0, h / 2, w, [[0, 'rgba(255,240,190,0.55)'], [0.6, 'rgba(255,230,170,0.18)'], [1, 'rgba(255,220,150,0)']]);
      c.beginPath(); c.moveTo(0, h / 2 - 8); c.lineTo(w, 0); c.lineTo(w, h); c.lineTo(0, h / 2 + 8); c.closePath(); c.fill();
    });
  }
  function puffSprite(col) {
    return spr('puff' + col, 32, 32, (c, w) => { c.fillStyle = radial(c, 16, 16, 16, [[0, col], [0.6, col], [1, 'rgba(0,0,0,0)']]); c.beginPath(); c.arc(16, 16, 16, 0, TAU); c.fill(); });
  }
  function flameIcon(on) {
    return spr('flame' + on, 26, 32, (c, w, h) => {
      const f = (s, col) => {
        c.fillStyle = col; c.beginPath();
        c.moveTo(w / 2, h * (1 - s) + 1);
        c.bezierCurveTo(w / 2 + w * 0.48 * s, h * (1 - s * 0.55), w / 2 + w * 0.46 * s, h - 2, w / 2, h - 2);
        c.bezierCurveTo(w / 2 - w * 0.46 * s, h - 2, w / 2 - w * 0.5 * s, h * (1 - s * 0.45), w / 2 - w * 0.08, h * (1 - s * 0.72));
        c.quadraticCurveTo(w / 2 - w * 0.02, h * (1 - s * 0.8), w / 2, h * (1 - s) + 1);
        c.fill();
      };
      if (on) { f(1, '#c0200a'); f(0.92, '#ff5a1a'); f(0.65, '#ffb020'); f(0.38, '#fff0a0'); }
      else { f(1, 'rgba(0,0,0,0.5)'); f(0.9, 'rgba(255,255,255,0.18)'); }
    });
  }
  function ringSprite(col) {
    return spr('ring' + col, 100, 100, (c) => {
      c.fillStyle = col; c.globalAlpha = 0.22; c.beginPath(); c.arc(50, 50, 44, 0, TAU); c.fill();
      c.globalAlpha = 1; c.lineWidth = 7; c.strokeStyle = col; c.beginPath(); c.arc(50, 50, 44, 0, TAU); c.stroke();
      c.lineWidth = 2; c.strokeStyle = '#fff'; c.beginPath(); c.arc(50, 50, 39, 0, TAU); c.stroke();
    });
  }
  function arrowSprite(col) {
    return spr('arrow' + col, 40, 40, (c) => {
      c.translate(20, 20);
      c.fillStyle = 'rgba(0,0,0,0.6)'; c.beginPath(); c.moveTo(17, 0); c.lineTo(-11, -13); c.lineTo(-5, 0); c.lineTo(-11, 13); c.closePath(); c.fill();
      c.fillStyle = col; c.beginPath(); c.moveTo(14, 0); c.lineTo(-9, -10); c.lineTo(-4, 0); c.lineTo(-9, 10); c.closePath(); c.fill();
    });
  }
  // Map / marker icons, 36px
  function iconSprite(kind) {
    return spr('ic' + kind, 36, 36, (c) => {
      c.translate(18, 18);
      const disc = (col) => { c.fillStyle = '#111'; c.beginPath(); c.arc(0, 0, 16, 0, TAU); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(0, 0, 13.5, 0, TAU); c.fill(); };
      const letter = (s, col) => { c.fillStyle = col || '#fff'; c.font = `bold 18px ${HEAD_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 0, 1); };
      switch (kind) {
        case 'lux': disc('#b040e0'); letter('L'); break;
        case 'race': disc('#fff'); c.fillStyle = '#111'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) c.fillRect(-10 + i * 5, -10 + j * 5, 5, 5); break;
        case 'deliver': disc('#40b060'); c.fillStyle = '#d8a860'; c.fillRect(-8, -7, 16, 14); c.fillStyle = '#8a6030'; c.fillRect(-8, -1, 16, 2); c.fillRect(-1, -7, 2, 14); break;
        case 'taxi': disc('#ffc820'); letter('T', '#222'); break;
        case 'paint': disc('#ff4fa0'); c.fillStyle = '#fff'; c.fillRect(-5, -4, 10, 12); c.fillStyle = '#444'; c.fillRect(-3, -9, 6, 5); c.fillStyle = '#2ad4ff'; c.fillRect(-5, 0, 10, 3); break;
        case 'shard': c.fillStyle = '#111'; c.beginPath(); c.moveTo(0, -16); c.lineTo(12, 0); c.lineTo(0, 16); c.lineTo(-12, 0); c.fill(); c.fillStyle = '#7ffcff'; c.beginPath(); c.moveTo(0, -12); c.lineTo(8.5, 0); c.lineTo(0, 12); c.lineTo(-8.5, 0); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -12); c.lineTo(3, -2); c.lineTo(-5, 0); c.fill(); break;
        case 'jump': disc('#ff8a20'); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-10, 7); c.lineTo(9, 7); c.lineTo(9, -6); c.closePath(); c.fill(); break;
        case 'heart': disc('#fff'); c.fillStyle = '#ff3050'; c.beginPath(); c.moveTo(0, 9); c.bezierCurveTo(-14, -1, -6, -12, 0, -4); c.bezierCurveTo(6, -12, 14, -1, 0, 9); c.fill(); break;
        case 'relay': disc('#2ad4ff'); c.fillStyle = '#123'; c.fillRect(-6, -2, 12, 9); c.fillRect(-1, -10, 2, 8); c.fillStyle = '#ff3050'; c.beginPath(); c.arc(0, -10, 3, 0, TAU); c.fill(); break;
        case 'target': disc('#ff3050'); c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, 7, 0, TAU); c.moveTo(-11, 0); c.lineTo(11, 0); c.moveTo(0, -11); c.lineTo(0, 11); c.stroke(); break;
        case 'goal': disc('#ffe040'); c.fillStyle = '#222'; c.beginPath(); c.moveTo(0, -9); c.lineTo(3, -3); c.lineTo(9, -2); c.lineTo(4, 3); c.lineTo(6, 9); c.lineTo(0, 6); c.lineTo(-6, 9); c.lineTo(-4, 3); c.lineTo(-9, -2); c.lineTo(-3, -3); c.closePath(); c.fill(); break;
        case 'cash': disc('#40c060'); letter('$'); break;
        case 'safe': disc('#5060ff'); letter('H'); break;
        case 'car': disc('#ffe040'); c.fillStyle = '#222'; rrect(c, -9, -5, 18, 10, 3); c.fill(); c.fillStyle = '#9cf'; c.fillRect(1, -3, 4, 6); break;
        default: { // weapon pickups: 'w1'..'w5'
          const wi = parseInt(kind.slice(1), 10) || 1, W2 = WEAPONS[wi];
          disc(W2 ? W2.col : '#fff');
          c.fillStyle = '#222';
          if (wi === W_STICKY) { c.beginPath(); c.arc(0, 1, 7, 0, TAU); c.fill(); c.fillStyle = '#ff3050'; c.fillRect(-2, -9, 4, 5); }
          else if (wi === W_EMP) { c.beginPath(); c.arc(0, 1, 7, 0, TAU); c.fill(); c.strokeStyle = '#7ff0ff'; c.lineWidth = 2; c.beginPath(); c.moveTo(-3, -2); c.lineTo(1, 1); c.lineTo(-1, 3); c.lineTo(3, 6); c.stroke(); }
          else { c.fillRect(-9, -4, wi === W_SHOT ? 20 : 15, 5); c.fillRect(-9, -2, 5, 10); if (wi === W_SMG) c.fillRect(-1, 0, 3, 8); }
        }
      }
    });
  }
  // Character portraits for phone messages (72px)
  function portrait(who) {
    return spr('por' + who, 72, 72, (c) => {
      const bg = { lux: '#4a1a5a', kit: '#1a3a4a', juno: '#1a2a4a', crane: '#2a3440', halo: '#0a2030' }[who] || '#222';
      c.fillStyle = bg; rrect(c, 0, 0, 72, 72, 12); c.fill();
      c.save(); rrect(c, 0, 0, 72, 72, 12); c.clip();
      const face = (skin, x, y, r) => { c.fillStyle = skin; c.beginPath(); c.ellipse(x, y, r, r * 1.12, 0, 0, TAU); c.fill(); };
      if (who === 'halo') {
        c.strokeStyle = '#2ad4ff'; c.lineWidth = 6; c.beginPath(); c.arc(36, 36, 20, 0, TAU); c.stroke();
        c.fillStyle = '#2ad4ff'; c.beginPath(); c.arc(36, 36, 7, 0, TAU); c.fill();
      } else {
        c.fillStyle = { lux: '#d040a0', kit: '#ffb020', juno: '#2ad4ff', crane: '#f4f4f8' }[who];
        c.beginPath(); c.ellipse(36, 80, 30, 22, 0, 0, TAU); c.fill(); // shoulders
        const skin = { lux: '#8a5a3a', kit: '#8a5a3a', juno: '#f2c7a0', crane: '#f2c7a0' }[who];
        if (who === 'lux') { c.fillStyle = '#c060ff'; c.beginPath(); c.arc(36, 16, 13, 0, TAU); c.fill(); c.beginPath(); c.ellipse(36, 30, 19, 16, 0, Math.PI, TAU); c.fill(); }
        if (who === 'juno') { c.fillStyle = '#ff5a8a'; c.beginPath(); c.ellipse(36, 34, 20, 21, 0, 0, TAU); c.fill(); }
        face(skin, 36, 38, 14);
        if (who === 'lux') { c.fillStyle = '#111'; c.fillRect(24, 33, 10, 6); c.fillRect(38, 33, 10, 6); c.fillRect(33, 34, 6, 2); c.fillStyle = '#ffd040'; c.beginPath(); c.arc(22, 44, 3, 0, TAU); c.arc(50, 44, 3, 0, TAU); c.fill(); c.fillStyle = '#c02060'; c.fillRect(31, 46, 10, 3); }
        if (who === 'kit') { c.fillStyle = '#ff8a20'; c.beginPath(); c.ellipse(36, 28, 16, 10, 0, Math.PI, TAU); c.fill(); c.fillRect(20, 26, 32, 4); c.fillStyle = '#2ad4ff'; c.fillRect(18, 34, 5, 10); c.fillRect(49, 34, 5, 10); c.fillStyle = '#111'; c.fillRect(29, 36, 4, 4); c.fillRect(39, 36, 4, 4); c.fillRect(31, 46, 10, 2); }
        if (who === 'juno') { c.fillStyle = '#ff5a8a'; c.beginPath(); c.ellipse(36, 27, 15, 7, 0, Math.PI, TAU); c.fill(); c.fillStyle = '#111'; c.fillRect(29, 36, 4, 4); c.fillRect(39, 36, 4, 4); c.fillStyle = '#c04040'; c.fillRect(32, 46, 8, 2); c.fillStyle = '#2ad4ff'; c.fillRect(22, 32, 28, 3); }
        if (who === 'crane') { c.fillStyle = '#c8ccd4'; c.beginPath(); c.ellipse(38, 26, 16, 9, -0.2, Math.PI, TAU); c.fill(); c.fillStyle = '#111'; c.fillRect(29, 37, 5, 2); c.fillRect(39, 37, 5, 2); c.strokeStyle = '#111'; c.lineWidth = 2; c.beginPath(); c.arc(36, 43, 6, 0.2, Math.PI - 0.2); c.stroke(); c.fillStyle = '#2ad4ff'; c.fillRect(33, 58, 6, 14); }
      }
      c.restore();
    });
  }
  // cached HUD panels (a rounded panel is one image copy instead of path work)
  function panelImg(w, h, fill, stroke) {
    return spr('pan' + w + 'x' + h + fill + stroke, w, h, (c) => { panel(c, 1.5, 1.5, w - 3, h - 3, fill || 'rgba(8,10,24,0.78)', stroke === undefined ? false : stroke); });
  }
  // Rain streak texture
  function rainSprite() {
    return spr('rain', 256, 256, (c) => {
      const r = seeded(77);
      c.strokeStyle = 'rgba(200,220,255,0.35)'; c.lineWidth = 1.2; c.beginPath();
      for (let i = 0; i < 70; i++) { const x = r() * 256, y = r() * 256, l = 10 + r() * 14; c.moveTo(x, y); c.lineTo(x - l * 0.3, y + l); }
      c.stroke();
    });
  }

  // ------------------------------------------------------------------ the city
  // A lattice of roads (BP apart) with blocks between them. Blocks are water
  // (the bay, the harbour channel, a reservoir) or land with a district and a
  // kind (towers, strip, hotels, yard...). Some inner roads are removed to make
  // superblocks; every lattice line segment that stays is a 4-lane road.
  const CENTERS = [[D_VERD, 6, 1.5], [D_VERD, 2.5, 2.8], [D_OLD, 2.4, 7.6], [D_OLD, 3, 12.2], [D_GLASS, 6.4, 6.3], [D_GLASS, 7.4, 8.6], [D_NEON, 10.3, 6.4], [D_NEON, 9.6, 11], [D_SALT, 6, 14.8], [D_SALT, 2.2, 14.9], [D_SALT, 10, 14.6]];
  const LANDMARKS = {
    spire: [6, 6], plaza: [6, 7], dome: [10, 6], lux: [2, 7], manor: [7, 2], reservoir: [3, 2],
    garage1: [4, 5], garage2: [9, 10], garage3: [14, 10], paint1: [3, 11], paint2: [10, 8], paint3: [14, 6],
    clinic: [8, 14], warehouse: [4, 14], yard1: [14, 4], yard2: [15, 4], yard3: [15, 8], safe: [15, 12], arcade: [9, 6],
  };

  class City {
    constructor(seed) {
      const r = this.r = seeded(seed);
      this.blocks = []; this.nodes = []; this.edges = [];
      this.buildings = []; this.covers = []; this.lamps = []; this.signs = [];
      this.parkSpots = []; this.ramps = []; this.shards = []; this.pickupSpots = []; this.cranes = [];
      this.spots = {};
      // ---- blocks: water and districts
      for (let by = 0; by < NB; by++) for (let bx = 0; bx < NB; bx++) {
        const water = this.isWaterBlock(bx, by);
        this.blocks.push({ i: by * NB + bx, bx, by, water, sea: water, kind: water ? 'sea' : 'land', dist: D_OLD, beach: false,
          x0: bx * BP + RH, y0: by * BP + RH, x1: (bx + 1) * BP - RH, y1: (by + 1) * BP - RH, props: [], deco: [], blds: [], lampIdx: [], walkable: false });
      }
      for (const b of this.blocks) {
        if (b.water) continue;
        if (b.bx >= 13) { b.dist = D_IRON; continue; }
        if (b.by === 16) { b.dist = D_SALT; b.beach = true; b.kind = 'beach'; continue; }
        let best = 1e9;
        for (const [d, cx, cy] of CENTERS) {
          const dd = (b.bx + 0.5 - cx) ** 2 + (b.by + 0.5 - cy) ** 2 + r() * 2.2;
          if (dd < best) { best = dd; b.dist = d; }
        }
      }
      const L = (k) => this.blk(LANDMARKS[k][0], LANDMARKS[k][1]);
      { const rb = L('reservoir'); rb.water = true; rb.sea = false; rb.kind = 'reservoir'; rb.dist = D_VERD; }
      L('spire').dist = D_GLASS; L('plaza').dist = D_GLASS; L('dome').dist = D_NEON; L('arcade').dist = D_NEON; L('lux').dist = D_OLD; L('manor').dist = D_VERD;
      L('warehouse').dist = D_SALT; L('clinic').dist = D_SALT; L('paint2').dist = D_NEON; L('garage2').dist = D_NEON;
      // ---- lattice nodes and edges
      for (let j = 0; j <= NB; j++) for (let i = 0; i <= NB; i++) this.nodes.push({ id: j * NN + i, i, j, x: i * BP, y: j * BP, e: [-1, -1, -1, -1], deg: 0, light: false, ph: r() * 10, flipT: 0 });
      const BRIDGES = [5, 9, 13];
      const land = (b) => b && !b.water;
      const okEdge = (A, B2, bridge) => {
        if (bridge) return true;
        if (!land(A) && !land(B2)) return false;
        if (A && A.beach && (!B2 || B2.beach || B2.water)) return false;
        if (B2 && B2.beach && (!A || A.beach || A.water)) return false;
        return true;
      };
      for (let j = 0; j <= NB; j++) for (let i = 0; i <= NB; i++) {
        if (i < NB) { // horizontal edge (i,j)-(i+1,j): blocks above/below
          const A = this.blk(i, j - 1), B2 = this.blk(i, j), bridge = i === 12 && BRIDGES.includes(j);
          if (okEdge(A, B2, bridge)) this.addEdge(this.node(i, j), this.node(i + 1, j), 1, A, B2, bridge);
        }
        if (j < NB) { // vertical edge (i,j)-(i,j+1): blocks left/right
          const A = this.blk(i - 1, j), B2 = this.blk(i, j);
          if (okEdge(A, B2, false)) this.addEdge(this.node(i, j), this.node(i, j + 1), 2, A, B2, false);
        }
      }
      // ---- superblocks: remove some inner roads between 4-way junctions
      const PROB = [0.07, 0.12, 0.18, 0.3, 0.42, 0.16];
      const cand = this.edges.filter((e) => !e.bridge && land(e.sa) && land(e.sb) && !e.sa.beach && !e.sb.beach);
      for (let k = cand.length - 1; k > 0; k--) { const m = Math.floor(r() * (k + 1)); [cand[k], cand[m]] = [cand[m], cand[k]]; }
      const keep = new Set();
      for (const k of Object.keys(LANDMARKS)) keep.add(L(k));
      for (const e of cand) {
        const A = this.nodes[e.a], B2 = this.nodes[e.b];
        if (A.deg < 4 || B2.deg < 4) continue;
        if (keep.has(e.sa) || keep.has(e.sb)) continue;
        if (r() > Math.max(PROB[e.sa.dist], PROB[e.sb.dist])) continue;
        this.cutEdge(e);
        if (!this.connected()) this.uncutEdge(e);
      }
      this.edges = this.edges.filter((e) => !e.dead);
      this.edges.forEach((e, k) => { e.id = k; });
      for (const n of this.nodes) { n.e = [-1, -1, -1, -1]; n.deg = 0; }
      for (const e of this.edges) { const A = this.nodes[e.a], B2 = this.nodes[e.b], d = e.h ? 1 : 2; A.e[d] = e.id; B2.e[(d + 2) % 4] = e.id; A.deg++; B2.deg++; }
      for (const n of this.nodes) n.light = n.deg >= 3;
      // waterfront and fast roads
      for (const e of this.edges) {
        const wa = e.sa && e.sa.water || !e.sa, wb = e.sb && e.sb.water || !e.sb;
        e.wfA = !e.bridge && wa; e.wfB = !e.bridge && wb;
        e.fast = e.bridge || ((e.wfA || e.wfB) && !(e.sa && e.sa.kind === 'reservoir') && !(e.sb && e.sb.kind === 'reservoir')) || (e.h && this.nodes[e.a].j === 16 && this.nodes[e.a].i <= 12);
        const da = e.sa && !e.sa.water ? e.sa.dist : -1, db = e.sb && !e.sb.water ? e.sb.dist : -1;
        e.dist = da >= 0 ? da : db >= 0 ? db : D_IRON;
      }
      // ---- block regions (extend over removed roads)
      for (const b of this.blocks) {
        if (b.water) continue;
        const nTL = this.node(b.bx, b.by), nBR = this.node(b.bx + 1, b.by + 1);
        if (nTL.e[1] < 0) b.y0 = b.by * BP;           // top edge missing
        if (nBR.e[3] < 0) b.y1 = (b.by + 1) * BP;     // bottom
        if (nTL.e[2] < 0) b.x0 = b.bx * BP;           // left
        if (nBR.e[0] < 0) b.x1 = (b.bx + 1) * BP;     // right
      }
      // ---- static collision grid, surface grid
      this.scg = []; for (let k = 0; k < SCN * SCN; k++) this.scg.push([]);
      this.surf = new Uint8Array(GN * GN);
      this.distGrid = new Uint8Array(GN * GN);
      // ---- block contents
      this.kinds(r);
      for (const b of this.blocks) this.fillBlock(b, r);
      this.landmarks(r);
      this.barriers();
      this.rasterize();
      this.places(r);
      this.makeMinimap();
      this.tiles = new Map(); this.tileOrder = []; this.tileFree = [];
      this.waterTile = null;
      wallShades();
    }
    isWaterBlock(bx, by) {
      if (bx <= 0 || by <= 0 || bx >= NB - 1 || by >= NB - 1) return true;
      if (bx === 12) return true;
      if (bx >= 13 && (by <= 2 || by >= 15)) return true;
      if ((bx === 1 && by === 1) || (bx === 11 && by === 1) || (bx === 16 && by === 3) || (bx === 16 && by === 14)) return true;
      return false;
    }
    blk(bx, by) { return bx < 0 || by < 0 || bx >= NB || by >= NB ? null : this.blocks[by * NB + bx]; }
    blockAt(x, y) { return this.blk(Math.floor(x / BP), Math.floor(y / BP)); }
    node(i, j) { return this.nodes[j * NN + i]; }
    addEdge(A, B2, d, sa, sb, bridge) {
      const id = this.edges.length;
      const e = { id, a: A.id, b: B2.id, h: d === 1, sa, sb, bridge, cover: false, dead: false };
      if (e.h) { e.x0 = A.x + RH; e.x1 = B2.x - RH; e.y0 = A.y - RH; e.y1 = A.y + RH; }
      else { e.x0 = A.x - RH; e.x1 = A.x + RH; e.y0 = A.y + RH; e.y1 = B2.y - RH; }
      this.edges.push(e);
      A.e[d] = id; B2.e[(d + 2) % 4] = id; A.deg++; B2.deg++;
    }
    cutEdge(e) { const A = this.nodes[e.a], B2 = this.nodes[e.b], d = e.h ? 1 : 2; A.e[d] = -1; B2.e[(d + 2) % 4] = -1; A.deg--; B2.deg--; e.dead = true; }
    uncutEdge(e) { const A = this.nodes[e.a], B2 = this.nodes[e.b], d = e.h ? 1 : 2; A.e[d] = e.id; B2.e[(d + 2) % 4] = e.id; A.deg++; B2.deg++; e.dead = false; }
    connected() {
      let start = -1, total = 0;
      for (const n of this.nodes) if (n.deg > 0) { total++; if (start < 0) start = n.id; }
      const seen = new Uint8Array(this.nodes.length), st = [start]; seen[start] = 1; let cnt = 0;
      while (st.length) {
        const n = this.nodes[st.pop()]; cnt++;
        for (let d = 0; d < 4; d++) {
          const eid = n.e[d]; if (eid < 0) continue;
          const e = this.edges[eid], o = e.a === n.id ? e.b : e.a;
          if (!seen[o]) { seen[o] = 1; st.push(o); }
        }
      }
      return cnt === total;
    }
    nextNode(n, d) { const eid = n.e[d]; if (eid < 0) return null; const e = this.edges[eid]; return this.nodes[e.a === n.id ? e.b : e.a]; }

    // ---- choose what each block is
    kinds(r) {
      const L = (k) => this.blk(LANDMARKS[k][0], LANDMARKS[k][1]);
      for (const b of this.blocks) {
        if (b.water || b.beach) continue;
        const x = r();
        switch (b.dist) {
          case D_GLASS: b.kind = x < 0.13 ? 'plaza' : x < 0.19 ? 'park' : 'towers'; break;
          case D_NEON: b.kind = x < 0.1 ? 'lot' : x < 0.15 ? 'plaza' : 'strip'; break;
          case D_SALT: b.kind = x < 0.16 ? 'park' : x < 0.26 ? 'lot' : 'hotels'; break;
          case D_IRON: b.kind = x < 0.42 ? 'yard' : x < 0.9 ? 'warehouses' : 'lot'; break;
          case D_VERD: b.kind = x < 0.28 ? 'park' : 'villas'; break;
          default: b.kind = x < 0.18 ? 'park' : x < 0.28 ? 'lot' : 'houses';
        }
      }
      for (const k of ['spire', 'plaza', 'dome', 'lux', 'manor', 'garage1', 'garage2', 'garage3', 'paint1', 'paint2', 'paint3', 'clinic', 'warehouse', 'yard1', 'yard2', 'yard3', 'safe', 'arcade']) {
        const b = L(k); b.kind = k.replace(/\d$/, ''); b.landmark = k;
      }
      L('yard1').kind = L('yard2').kind = L('yard3').kind = 'yard';
      L('arcade').kind = 'strip';
    }
    addBld(b, x0, y0, x1, y1, h, style, o) {
      const D = DISTRICTS[b.dist], r = this.r;
      const bl = Object.assign({ id: this.buildings.length, x0, y0, x1, y1, h, style, dist: b.dist, bi: b.i,
        wall: wallIndex(o && o.wallCol || r.pick(D.walls)), roof: o && o.roofCol || r.pick(D.roofs), solid: true, cover: false, seed: Math.floor(r() * 1e6) }, o || {});
      this.buildings.push(bl); b.blds.push(bl);
      return bl;
    }
    prop(b, k, x, y, solidR, extra) { const p = Object.assign({ k, x, y, r: solidR || 0, s: 1 }, extra || {}); b.props.push(p); return p; }
    deco(b, k, x0, y0, x1, y1, extra) { const d = Object.assign({ k, x0, y0, x1, y1 }, extra || {}); b.deco.push(d); return d; }

    // ---- fill a block with buildings, props and ground details
    fillBlock(b, r) {
      if (b.water) {
        if (b.kind === 'reservoir') { b.deco.push({ k: 'dam', x0: b.bx * BP, y0: b.by * BP, x1: (b.bx + 1) * BP, y1: (b.by + 1) * BP }); }
        return;
      }
      const ix0 = b.x0 + SWW, iy0 = b.y0 + SWW, ix1 = b.x1 - SWW, iy1 = b.y1 - SWW, iw = ix1 - ix0, ih = iy1 - iy0;
      const D = DISTRICTS[b.dist];
      b.walkable = !b.beach;
      // sidewalk lamps (and palms in sunny districts)
      if (!b.beach) {
        const palms = b.dist === D_SALT || b.dist === D_NEON || (b.dist === D_VERD && b.kind !== 'park');
        const side = (ax, ay, bx2, by2) => {
          const len = Math.hypot(bx2 - ax, by2 - ay), n = Math.max(1, Math.round(len / 170));
          for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n, x = lerp(ax, bx2, t), y = lerp(ay, by2, t);
            if (k % 2 === 0) { const p = this.prop(b, 'lamp', x, y, 0); this.lamps.push(p); }
            else if (palms) this.prop(b, 'palm', x, y, 0, { s: 0.8 + r() * 0.4, rot: r() * TAU });
            else if (r() < 0.3) this.prop(b, r() < 0.5 ? 'bin' : 'hydrant', x, y, 0);
          }
        };
        const m = 8;
        side(b.x0 + 40, b.y0 + m, b.x1 - 40, b.y0 + m); side(b.x0 + 40, b.y1 - m, b.x1 - 40, b.y1 - m);
        side(b.x0 + m, b.y0 + 40, b.x0 + m, b.y1 - 40); side(b.x1 - m, b.y0 + 40, b.x1 - m, b.y1 - 40);
      }
      const D2 = DISTRICTS[b.dist];
      const towersIn = (x0, y0, x1, y1, hmin, hmax) => {
        const w = x1 - x0, h = y1 - y0;
        const bl = this.addBld(b, x0, y0, x1, y1, Math.round(r.range(hmin, hmax)), 'glass');
        bl.heli = r() < 0.3 && w > 150 && h > 150;
        return bl;
      };
      switch (b.kind) {
        case 'beach': {
          b.ground = '#ead69c';
          for (let k = 0; k < 14; k++) {
            const x = r.range(b.x0 + 40, b.x1 - 40), y = r.range(b.y0 + 60, b.y1 - 140);
            if (r() < 0.5) this.prop(b, 'umbrella', x, y, 0, { col: r.pick(['#ff5a5a', '#5ab0ff', '#ffd040', '#5affb0', '#ff8ad8']) });
            else this.deco(b, 'towel', x - 10, y - 5, x + 10, y + 5, { col: r.pick(['#ff5a5a', '#5ab0ff', '#ffd040', '#fff']) });
          }
          for (let k = 0; k < 5; k++) this.prop(b, 'palm', r.range(b.x0 + 30, b.x1 - 30), r.range(b.y0 + 20, b.y0 + 60), 0, { s: 1 + r() * 0.3, rot: r() * TAU });
          break;
        }
        case 'towers': {
          b.ground = '#a7aeb6';
          const p = r();
          if (p < 0.45) { const mg = r.range(26, 60); towersIn(ix0 + mg, iy0 + mg, ix1 - mg, iy1 - mg, 170, 300); }
          else if (p < 0.85) {
            const gap = 46;
            if (iw >= ih) { const mid = ix0 + iw * r.range(0.4, 0.6); towersIn(ix0 + 16, iy0 + 20, mid - gap / 2, iy1 - 20, 110, 260); towersIn(mid + gap / 2, iy0 + 20, ix1 - 16, iy1 - 20, 110, 260); }
            else { const mid = iy0 + ih * r.range(0.4, 0.6); towersIn(ix0 + 20, iy0 + 16, ix1 - 20, mid - gap / 2, 110, 260); towersIn(ix0 + 20, mid + gap / 2, ix1 - 20, iy1 - 16, 110, 260); }
          } else {
            const mx = ix0 + iw / 2, my = iy0 + ih / 2, g2 = 18;
            towersIn(ix0 + 14, iy0 + 14, mx - g2, my - g2, 100, 200); towersIn(mx + g2, iy0 + 14, ix1 - 14, my - g2, 100, 200);
            towersIn(ix0 + 14, my + g2, mx - g2, iy1 - 14, 100, 200); towersIn(mx + g2, my + g2, ix1 - 14, iy1 - 14, 100, 200);
          }
          for (let k = 0; k < 4; k++) { const x = r() < 0.5 ? ix0 + 8 : ix1 - 8, y = r.range(iy0 + 20, iy1 - 20); this.prop(b, 'planter', x, y, 0); }
          break;
        }
        case 'strip': case 'arcade': {
          b.ground = '#5a5468';
          const cols = iw > 520 ? 3 : 2, rows = ih > 520 ? 3 : 2, cw = iw / cols, rh = ih / rows;
          for (let cx = 0; cx < cols; cx++) for (let cy = 0; cy < rows; cy++) {
            const x0 = ix0 + cx * cw + 5, y0 = iy0 + cy * rh + 5, x1 = x0 + cw - 10, y1 = y0 + rh - 10;
            if (r() < 0.12) { this.deco(b, 'lotpave', x0, y0, x1, y1); this.parkSpot(b, (x0 + x1) / 2, (y0 + y1) / 2, r() < 0.5 ? 0 : Math.PI / 2); continue; }
            const bl = this.addBld(b, x0, y0, x1, y1, Math.round(r.range(D2.hmin, D2.hmax)), 'neon');
            bl.neon = r.pick(['#ff4fd8', '#2ad4ff', '#ffe040', '#7dff5a', '#ff7a2a', '#b070ff']);
            this.signs.push(bl);
          }
          break;
        }
        case 'hotels': {
          b.ground = '#efe2c0';
          if (r() < 0.5) {
            const mid = ix0 + iw * 0.5;
            this.addBld(b, ix0 + 12, iy0 + 12, mid - 30, iy1 - 12, Math.round(r.range(40, 80)), 'resort', { pool: r() < 0.5 });
            this.addBld(b, mid + 30, iy0 + 12, ix1 - 12, iy1 - 12, Math.round(r.range(30, 70)), 'resort', { pool: r() < 0.5 });
            this.deco(b, 'pool', mid - 22, iy0 + ih * 0.3, mid + 22, iy0 + ih * 0.7);
          } else {
            this.addBld(b, ix0 + 20, iy0 + 20, ix1 - 20, iy0 + ih * 0.55, Math.round(r.range(50, 80)), 'resort', { pool: true });
            this.deco(b, 'pool', ix0 + iw * 0.25, iy0 + ih * 0.66, ix0 + iw * 0.75, iy1 - 30);
            for (let k = 0; k < 4; k++) this.prop(b, 'umbrella', ix0 + iw * (0.2 + k * 0.2), iy1 - 18, 0, { col: r.pick(['#ff5a5a', '#5ab0ff', '#ffd040']) });
          }
          break;
        }
        case 'warehouses': case 'yard': {
          b.ground = '#8a8474';
          if (b.kind === 'warehouses') {
            if (r() < 0.5) this.addBld(b, ix0 + 16, iy0 + 16, ix1 - 16, iy0 + ih * 0.6, Math.round(r.range(30, 52)), 'metal');
            else { this.addBld(b, ix0 + 16, iy0 + 16, ix0 + iw * 0.46, iy1 - 16, Math.round(r.range(28, 50)), 'metal'); this.addBld(b, ix0 + iw * 0.56, iy0 + 16, ix1 - 16, iy0 + ih * 0.55, Math.round(r.range(28, 50)), 'metal'); }
          }
          // containers
          const y0 = b.kind === 'yard' ? iy0 + 24 : iy0 + ih * 0.66, cl = 66, cwid = 26;
          for (let y = y0; y + cwid < iy1 - 16; y += cwid + 34) {
            for (let x = ix0 + 20; x + cl < ix1 - 16; x += cl + 10) {
              if (b.kind === 'warehouses' && x > ix0 + iw * 0.5 && y < iy0 + ih * 0.6) continue;
              if (r() < 0.22) continue;
              const stack = 1 + Math.floor(r() * 3);
              this.addBld(b, x, y, x + cl, y + cwid, 15 * stack, 'container', { roofCol: r.pick(['#c84830', '#3060a8', '#30905a', '#c8a030', '#d07030', '#6a4aa0']), wallCol: '#5a4a3a' });
            }
          }
          if (b.kind === 'yard') this.cranes.push({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, ang: r() < 0.5 ? 0 : Math.PI / 2, len: 420, ph: r() * TAU });
          break;
        }
        case 'villas': {
          b.ground = '#6aa456';
          const mx = ix0 + iw / 2, my = iy0 + ih / 2;
          for (const [x0, y0, x1, y1] of [[ix0, iy0, mx, my], [mx, iy0, ix1, my], [ix0, my, mx, iy1], [mx, my, ix1, iy1]]) {
            if (r() < 0.12) { this.prop(b, 'tree', (x0 + x1) / 2, (y0 + y1) / 2, 14, { s: 1.3 }); continue; }
            const w = x1 - x0, h = y1 - y0;
            this.deco(b, 'hedge', x0 + 6, y0 + 6, x1 - 6, y1 - 6);
            this.addBld(b, x0 + w * 0.18, y0 + h * 0.18, x0 + w * 0.62, y0 + h * 0.5, Math.round(r.range(24, 40)), 'tile', { ridge: true });
            this.addBld(b, x0 + w * 0.18, y0 + h * 0.5, x0 + w * 0.42, y0 + h * 0.72, Math.round(r.range(20, 30)), 'tile', { ridge: true });
            this.deco(b, 'pool', x0 + w * 0.55, y0 + h * 0.58, x0 + w * 0.84, y0 + h * 0.8);
            this.prop(b, 'tree', x0 + w * 0.8, y0 + h * 0.25, 12);
          }
          break;
        }
        case 'houses': {
          b.ground = '#7a9a5e';
          const n = iw > 520 ? 4 : 3, m = ih > 520 ? 4 : 3, cw = iw / n, ch = ih / m;
          for (let a = 0; a < n; a++) for (let c = 0; c < m; c++) {
            if (a > 0 && a < n - 1 && c > 0 && c < m - 1) { if (r() < 0.6) this.prop(b, 'tree', ix0 + (a + 0.5) * cw, iy0 + (c + 0.5) * ch, 13); continue; }
            const x0 = ix0 + a * cw, y0 = iy0 + c * ch;
            if (r() < 0.15) { this.prop(b, 'tree', x0 + cw / 2, y0 + ch / 2, 13); continue; }
            this.addBld(b, x0 + cw * 0.14, y0 + ch * 0.14, x0 + cw * 0.86, y0 + ch * 0.76, Math.round(r.range(16, 34)), 'shingle', { ridge: true });
          }
          break;
        }
        case 'lot': {
          b.ground = '#55585e';
          this.deco(b, 'lotpave', ix0, iy0, ix1, iy1);
          for (let y = iy0 + 40; y < iy1 - 40; y += 90) for (let x = ix0 + 30; x < ix1 - 20; x += 34) {
            this.deco(b, 'stall', x, y - 26, x + 26, y + 26);
            if (r() < 0.3) this.parkSpot(b, x + 13, y, Math.PI / 2 * (r() < 0.5 ? 1 : -1));
          }
          this.addBld(b, ix1 - 70, iy1 - 54, ix1 - 14, iy1 - 14, 18, 'kiosk', { roofCol: '#e8e0d0' });
          break;
        }
        case 'park': {
          b.ground = '#5e9e4e';
          this.deco(b, 'path', ix0 + iw / 2 - 14, iy0, ix0 + iw / 2 + 14, iy1);
          this.deco(b, 'path', ix0, iy0 + ih / 2 - 14, ix1, iy0 + ih / 2 + 14);
          if (r() < 0.5) { this.deco(b, 'pond', ix0 + iw * 0.6, iy0 + ih * 0.12, ix0 + iw * 0.9, iy0 + ih * 0.4); }
          else this.prop(b, 'fountain', ix0 + iw / 2, iy0 + ih / 2, 34);
          for (let k = 0; k < 16; k++) {
            const x = r.range(ix0 + 20, ix1 - 20), y = r.range(iy0 + 20, iy1 - 20);
            if (Math.abs(x - (ix0 + iw / 2)) < 40 || Math.abs(y - (iy0 + ih / 2)) < 40) continue;
            this.prop(b, b.dist === D_SALT ? 'palm' : 'tree', x, y, 13, { s: 0.9 + r() * 0.5, rot: r() * TAU });
          }
          this.prop(b, 'bench', ix0 + iw / 2 + 30, iy0 + ih * 0.3, 0); this.prop(b, 'bench', ix0 + iw * 0.3, iy0 + ih / 2 + 30, 0);
          break;
        }
        case 'plaza': {
          b.ground = '#c9c4ba';
          this.deco(b, 'pave', ix0, iy0, ix1, iy1);
          this.prop(b, 'fountain', ix0 + iw / 2, iy0 + ih / 2, 44, { big: true });
          for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; this.prop(b, 'planter', ix0 + iw / 2 + Math.cos(a) * 150, iy0 + ih / 2 + Math.sin(a) * 150, 0); }
          this.holo = this.holo || [];
          this.holo.push({ x: ix0 + iw / 2, y: iy0 + 50, w: 160 });
          break;
        }
        case 'garage': {
          b.ground = '#6a6c70';
          const x0 = ix0 + 10, y0 = iy0 + 10, x1 = ix1 - 10, y1 = iy1 - 10, t = 10, gap = 110;
          const cy = (y0 + y1) / 2;
          // walls with entrances on the left and right
          this.wallRect(b, x0, y0, x1, y0 + t); this.wallRect(b, x0, y1 - t, x1, y1);
          this.wallRect(b, x0, y0, x0 + t, cy - gap / 2); this.wallRect(b, x0, cy + gap / 2, x0 + t, y1);
          this.wallRect(b, x1 - t, y0, x1, cy - gap / 2); this.wallRect(b, x1 - t, cy + gap / 2, x1, y1);
          this.deco(b, 'lotpave', x0, y0, x1, y1);
          for (let x = x0 + 30; x < x1 - 40; x += 34) { this.deco(b, 'stall', x, y0 + 14, x + 26, y0 + 66); this.deco(b, 'stall', x, y1 - 66, x + 26, y1 - 14); if (r() < 0.35) this.parkSpot(b, x + 13, y0 + 40, Math.PI / 2); if (r() < 0.35) this.parkSpot(b, x + 13, y1 - 40, -Math.PI / 2); }
          const bl = this.addBld(b, x0, y0, x1, y1, 30, 'garage', { solid: false, cover: true, roofCol: '#9a9ca0', wallCol: '#6a6c70' });
          this.covers.push(bl);
          this.prop(b, 'sign', (x0 + x1) / 2, y0 - 10, 0, { text: 'PARK' });
          break;
        }
        case 'paint': {
          b.ground = DISTRICTS[b.dist].ground;
          // the shop: an open-fronted garage on the left side facing the road
          const sx0 = b.x0 + 6, sy0 = (b.y0 + b.y1) / 2 - 60, sx1 = sx0 + 170, sy1 = sy0 + 120, t = 10;
          this.wallRect(b, sx0 + 40, sy0, sx1, sy0 + t); this.wallRect(b, sx0 + 40, sy1 - t, sx1, sy1); this.wallRect(b, sx1 - t, sy0, sx1, sy1);
          const bl = this.addBld(b, sx0 + 40, sy0, sx1, sy1, 28, 'paint', { solid: false, cover: true, roofCol: '#ff4fa0', wallCol: '#5a2a4a' });
          this.covers.push(bl);
          this.deco(b, 'lotpave', sx0, sy0, sx1, sy1);
          b.shop = { x: sx0 + 100, y: (sy0 + sy1) / 2, x0: sx0 + 40, y0: sy0 + t, x1: sx1 - t, y1: sy1 - t };
          // the rest: district buildings
          const style = b.dist === D_IRON ? 'metal' : b.dist === D_NEON ? 'neon' : 'shingle';
          this.addBld(b, sx1 + 30, iy0 + 20, ix1 - 20, iy0 + ih * 0.45, Math.round(r.range(24, 60)), style);
          this.addBld(b, sx1 + 30, iy0 + ih * 0.55, ix1 - 20, iy1 - 20, Math.round(r.range(24, 60)), style);
          break;
        }
        case 'spire': {
          b.ground = '#b4bcc4';
          this.deco(b, 'pave', ix0, iy0, ix1, iy1);
          const c = (ix0 + ix1) / 2, s = 120;
          const bl = this.addBld(b, c - s, iy0 + ih / 2 - s, c + s, iy0 + ih / 2 + s, 380, 'spire', { roofCol: '#e8f0f8', wallCol: '#3a5a7a' });
          bl.name = 'HALO Spire';
          this.spots.spire = { x: c, y: iy1 - 20, bld: bl };
          for (let k = 0; k < 6; k++) this.prop(b, 'planter', ix0 + 30 + k * (iw - 60) / 5, iy1 - 10, 0);
          break;
        }
        case 'dome': {
          b.ground = '#3a3448';
          this.deco(b, 'pave', ix0, iy0, ix1, iy1, { col: '#4a4058' });
          const bl = this.addBld(b, ix0 + 60, iy0 + 60, ix1 - 60, iy1 - 60, 70, 'dome', { roofCol: '#ff4fd8', wallCol: '#4a2a5a' });
          bl.neon = '#ff4fd8'; this.signs.push(bl);
          this.spots.dome = { x: (ix0 + ix1) / 2, y: iy1 - 20 };
          break;
        }
        case 'lux': {
          b.ground = '#5a4a60';
          const bl = this.addBld(b, ix0 + 20, iy0 + 20, ix1 - 160, iy1 - 140, 46, 'lux', { roofCol: '#7a3a9a', wallCol: '#4a2a5a' });
          bl.neon = '#c060ff'; this.signs.push(bl);
          // her garage (open on the right/road side)
          const gx0 = ix1 - 150, gy0 = iy1 - 200, gx1 = b.x1 - 4, gy1 = iy1 - 20, t = 10;
          this.wallRect(b, gx0, gy0, gx1 - 40, gy0 + t); this.wallRect(b, gx0, gy1 - t, gx1 - 40, gy1); this.wallRect(b, gx0, gy0, gx0 + t, gy1);
          const gb = this.addBld(b, gx0, gy0, gx1 - 40, gy1, 26, 'paint', { solid: false, cover: true, roofCol: '#9a50c0', wallCol: '#4a2a5a', label: 'LUX' });
          this.covers.push(gb);
          this.deco(b, 'lotpave', gx0, gy0, gx1, gy1);
          this.spots.luxGarage = { x: gx0 + 70, y: (gy0 + gy1) / 2 };
          this.spots.lux = { x: (ix0 + ix1 - 140) / 2, y: iy1 - 30 };
          break;
        }
        case 'manor': {
          b.ground = '#5aa04a';
          this.deco(b, 'hedge', ix0 + 4, iy0 + 4, ix1 - 4, iy1 - 4);
          const bl = this.addBld(b, ix0 + 90, iy0 + 70, ix1 - 90, iy0 + 250, 60, 'manor', { roofCol: '#e8e4dc', wallCol: '#c8c0b0', heli: true });
          bl.name = 'Crane Manor';
          this.deco(b, 'pool', ix0 + 140, iy0 + 290, ix1 - 140, iy0 + 360);
          this.deco(b, 'path', ix0 + iw / 2 - 20, iy0 + 250, ix0 + iw / 2 + 20, iy1);
          for (let k = 0; k < 6; k++) this.prop(b, 'tree', ix0 + 40 + (k % 2) * (iw - 80), iy0 + 80 + Math.floor(k / 2) * 140, 13, { s: 1.2 });
          this.spots.manor = { x: ix0 + iw / 2, y: iy1 - 30 };
          break;
        }
        case 'clinic': {
          b.ground = '#e8e4da';
          this.addBld(b, ix0 + 30, iy0 + 30, ix1 - 30, iy0 + ih * 0.55, 50, 'clinic', { roofCol: '#f4f4f4', wallCol: '#c8d0d8' });
          this.deco(b, 'lotpave', ix0 + 20, iy0 + ih * 0.62, ix1 - 20, iy1 - 10);
          this.spots.clinic = { x: (ix0 + ix1) / 2, y: iy1 - 40 };
          break;
        }
        case 'warehouse': {
          b.ground = '#d8c8a0';
          const wx0 = ix0 + 20, wy0 = iy0 + 20, wx1 = ix1 - 20, wy1 = iy0 + ih * 0.58, t = 10;
          // open-fronted warehouse: door on the bottom side
          this.wallRect(b, wx0, wy0, wx1, wy0 + t); this.wallRect(b, wx0, wy0, wx0 + t, wy1); this.wallRect(b, wx1 - t, wy0, wx1, wy1);
          this.wallRect(b, wx0, wy1 - t, wx0 + (wx1 - wx0) * 0.3, wy1); this.wallRect(b, wx1 - (wx1 - wx0) * 0.3, wy1 - t, wx1, wy1);
          const bl = this.addBld(b, wx0, wy0, wx1, wy1, 40, 'metal', { solid: false, cover: true, roofCol: '#b07a5a', wallCol: '#7a5a4a' });
          this.covers.push(bl);
          this.deco(b, 'lotpave', wx0, wy0, wx1, iy1 - 10);
          this.spots.warehouse = { x: (wx0 + wx1) / 2, y: (wy0 + wy1) / 2 };
          break;
        }
        case 'safe': {
          b.ground = '#8a8474';
          this.addBld(b, ix0 + 30, iy0 + 30, ix0 + iw * 0.6, iy0 + ih * 0.5, 34, 'metal', { roofCol: '#5060a0' });
          this.deco(b, 'lotpave', ix0 + 20, iy0 + ih * 0.55, ix1 - 20, iy1 - 20);
          this.spots.safe = { x: (ix0 + ix1) / 2, y: iy1 - 60 };
          break;
        }
      }
    }
    wallRect(b, x0, y0, x1, y1) { this.addStatic({ t: 0, x0, y0, x1, y1, h: 30, low: false }); b.deco.push({ k: 'wall', x0, y0, x1, y1 }); }
    parkSpot(b, x, y, ang) { this.parkSpots.push({ x, y, ang, bi: b.i, dist: b.dist, used: false }); }
    addStatic(o) {
      const cx0 = clamp(Math.floor((o.t ? o.x - o.r : o.x0) / SC), 0, SCN - 1), cx1 = clamp(Math.floor((o.t ? o.x + o.r : o.x1) / SC), 0, SCN - 1);
      const cy0 = clamp(Math.floor((o.t ? o.y - o.r : o.y0) / SC), 0, SCN - 1), cy1 = clamp(Math.floor((o.t ? o.y + o.r : o.y1) / SC), 0, SCN - 1);
      for (let x = cx0; x <= cx1; x++) for (let y = cy0; y <= cy1; y++) this.scg[y * SCN + x].push(o);
    }
    // ---- landmark extras: piers, the wheel, ramps, tunnels
    landmarks(r) {
      // piers into the bay from Saltline beach
      this.piers = [];
      const pier = (bx, len, ramp) => {
        const x0 = bx * BP + 230, x1 = x0 + 150, y0 = 17 * BP - 30, y1 = 17 * BP + len;
        const p = { x0, y0, x1, y1 };
        this.piers.push(p);
        this.addStatic({ t: 0, x0: x0 - 8, y0: 17 * BP + 10, x1: x0, y1, h: 10, low: true });
        this.addStatic({ t: 0, x0: x1, y0: 17 * BP + 10, x1: x1 + 8, y1, h: 10, low: true });
        if (!ramp) this.addStatic({ t: 0, x0: x0 - 8, y0: y1, x1: x1 + 8, y1: y1 + 8, h: 10, low: true });
        return p;
      };
      const p1 = pier(6, 420, false);
      this.wheel = { x: (p1.x0 + p1.x1) / 2, y: p1.y1 - 110, r: 100 };
      this.addStatic({ t: 1, x: this.wheel.x, y: this.wheel.y, r: 26 });
      const p2 = pier(9, 520, true);
      this.ramps.push({ x: (p2.x0 + p2.x1) / 2, y: p2.y1 - 40, dx: 0, dy: 1, w: 70, l: 50, stunt: 0, name: 'Pier Plunge' });
      // tunnels: plaza decks over two Glasswater roads
      const tun = this.edges.filter((e) => e.dist === D_GLASS && !e.wfA && !e.wfB && !e.bridge);
      for (let k = 0; k < 2 && tun.length; k++) {
        const e = tun.splice(Math.floor(r() * tun.length), 1)[0];
        e.cover = true;
        const bl = e.h ? { x0: e.x0 + 140, x1: e.x1 - 140, y0: e.y0 - 30, y1: e.y1 + 30 } : { x0: e.x0 - 30, x1: e.x1 + 30, y0: e.y0 + 140, y1: e.y1 - 140 };
        const b = this.blockAt((e.x0 + e.x1) / 2 - (e.h ? 0 : 80), (e.y0 + e.y1) / 2 - (e.h ? 80 : 0)) || this.blocks[0];
        const o = this.addBld(b, bl.x0, bl.y0, bl.x1, bl.y1, 34, 'deck', { solid: false, cover: true, roofCol: '#b8c0a8', wallCol: '#6a7068' });
        this.covers.push(o);
      }
      // ramps: across the channel, the reservoir, and on city streets
      const wf = (i, j) => { // ramp on the waterfront road x=i*BP pointing east, at the middle of block row j
        const x = i * BP + 30, y = j * BP + BP / 2;
        return { x, y, dx: 1, dy: 0, w: 70, l: 46 };
      };
      this.ramps.push(Object.assign(wf(12, 7), { stunt: 1, name: 'Channel Hop', gap: true }));
      this.ramps.push(Object.assign(wf(12, 11), { stunt: 2, name: 'Harbour Leap', gap: true }));
      { const rb = this.blk(3, 2); this.ramps.push({ x: rb.bx * BP + 30, y: rb.by * BP + BP / 2 + 30, dx: 1, dy: 0, w: 70, l: 46, stunt: 3, name: 'Reservoir Run', gap: true }); }
      this.ramps.push({ x: 4 * BP + 200, y: 16 * BP + 300, dx: 1, dy: 0, w: 60, l: 46, stunt: 4, name: 'Dune Buggy' });
      this.ramps.push({ x: 8 * BP + 300, y: 16 * BP + 360, dx: -1, dy: 0, w: 60, l: 46, stunt: 5, name: 'Sandcastle Smasher' });
      // city street ramps: middle of a few long straight edges, in the outer lane
      const streets = this.edges.filter((e) => !e.bridge && !e.cover && !e.fast && (e.dist === D_OLD || e.dist === D_NEON || e.dist === D_IRON));
      for (let k = 0; k < 3 && streets.length; k++) {
        const e = streets.splice(Math.floor(r() * streets.length), 1)[0];
        const cx = (e.x0 + e.x1) / 2, cy = (e.y0 + e.y1) / 2;
        this.ramps.push(e.h ? { x: cx, y: cy + 32, dx: 1, dy: 0, w: 56, l: 46, stunt: 6 + k, name: ['Alley Oop', 'Rooftop Dreams', 'Forklift Flight'][k] } : { x: cx - 32, y: cy, dx: 0, dy: 1, w: 56, l: 46, stunt: 6 + k, name: ['Alley Oop', 'Rooftop Dreams', 'Forklift Flight'][k] });
      }
    }
    // railings where roads meet water (with gaps for jump ramps), and on bridges
    barriers() {
      const T = 6;
      this.rails = [];
      for (const e of this.edges) {
        const A = this.nodes[e.a], B2 = this.nodes[e.b];
        const sides = [];
        if (e.bridge) sides.push(0, 1); else { if (e.wfA) sides.push(0); if (e.wfB) sides.push(1); }
        for (const s of sides) {
          let r;
          if (e.h) {
            const waterDir = s === 0 ? 0 : 2;
            const ext0 = !e.bridge && A.e[waterDir] < 0 ? RH : 0, ext1 = !e.bridge && B2.e[waterDir] < 0 ? RH : 0;
            r = s === 0 ? { x0: e.x0 - ext0, x1: e.x1 + ext1, y0: e.y0, y1: e.y0 + T } : { x0: e.x0 - ext0, x1: e.x1 + ext1, y0: e.y1 - T, y1: e.y1 };
          } else {
            const waterDir = s === 0 ? 3 : 1;
            const ext0 = A.e[waterDir] < 0 ? RH : 0, ext1 = B2.e[waterDir] < 0 ? RH : 0;
            r = s === 0 ? { x0: e.x0, x1: e.x0 + T, y0: e.y0 - ext0, y1: e.y1 + ext1 } : { x0: e.x1 - T, x1: e.x1, y0: e.y0 - ext0, y1: e.y1 + ext1 };
          }
          // gaps for ramps
          const parts = [r];
          for (const rp2 of this.ramps) {
            if (!rp2.gap) continue;
            for (let k = parts.length - 1; k >= 0; k--) {
              const q = parts[k];
              if (e.h) continue;
              if (rp2.x > q.x0 - 80 && rp2.x < q.x1 + 80 && rp2.y > q.y0 && rp2.y < q.y1) {
                parts.splice(k, 1, { x0: q.x0, x1: q.x1, y0: q.y0, y1: rp2.y - rp2.w / 2 - 6 }, { x0: q.x0, x1: q.x1, y0: rp2.y + rp2.w / 2 + 6, y1: q.y1 });
              }
            }
          }
          for (const q of parts) { const o = { t: 0, x0: q.x0, y0: q.y0, x1: q.x1, y1: q.y1, h: 8, low: true, rail: true }; this.addStatic(o); this.rails.push(o); }
        }
      }
    }
    // ---- surface grid
    fillGrid(x0, y0, x1, y1, v) {
      const c0 = clamp(Math.ceil(x0 / GC - 0.5), 0, GN - 1), c1 = clamp(Math.floor(x1 / GC - 0.5), 0, GN - 1);
      const r0 = clamp(Math.ceil(y0 / GC - 0.5), 0, GN - 1), r1 = clamp(Math.floor(y1 / GC - 0.5), 0, GN - 1);
      for (let y = r0; y <= r1; y++) for (let x = c0; x <= c1; x++) this.surf[y * GN + x] = v;
    }
    rasterize() {
      for (const b of this.blocks) {
        const X0 = b.bx * BP, Y0 = b.by * BP;
        this.fillGrid(X0, Y0, X0 + BP, Y0 + BP, b.water ? S_WATER : S_WALK);
        const c0 = X0 / GC, r0 = Y0 / GC, n = BP / GC;
        for (let y = r0; y < r0 + n; y++) for (let x = c0; x < c0 + n; x++) this.distGrid[y * GN + x] = b.water ? 255 : b.dist;
      }
      for (const e of this.edges) this.fillGrid(e.x0, e.y0, e.x1, e.y1, e.bridge ? S_DECK : S_ROAD);
      for (const n of this.nodes) if (n.deg > 0) this.fillGrid(n.x - RH, n.y - RH, n.x + RH, n.y + RH, S_ROAD);
      for (const b of this.blocks) {
        if (b.water) continue;
        const ins = b.beach ? 0 : SWW;
        const v = b.beach ? S_SAND : b.kind === 'park' || b.kind === 'villas' || b.kind === 'manor' || b.kind === 'houses' ? S_GRASS : b.kind === 'yard' || b.kind === 'warehouses' ? S_YARD : S_WALK;
        this.fillGrid(b.x0, b.y0, b.x1, b.y1, b.beach ? S_SAND : S_WALK);
        this.fillGrid(b.x0 + ins, b.y0 + ins, b.x1 - ins, b.y1 - ins, v);
        for (const d of b.deco) if (d.k === 'path' || d.k === 'pave' || d.k === 'lotpave') this.fillGrid(d.x0, d.y0, d.x1, d.y1, S_WALK);
        for (const d of b.deco) if (d.k === 'pond') this.fillGrid(d.x0, d.y0, d.x1, d.y1, S_WATER);
      }
      for (const p of this.piers) this.fillGrid(p.x0, p.y0, p.x1, p.y1, S_DECK);
      for (const bl of this.buildings) {
        if (bl.solid) { this.fillGrid(bl.x0, bl.y0, bl.x1, bl.y1, S_SOLID); this.addStatic({ t: 0, x0: bl.x0, y0: bl.y0, x1: bl.x1, y1: bl.y1, h: bl.h, b: bl }); }
      }
      for (const b of this.blocks) for (const p of b.props) if (p.r > 0) this.addStatic({ t: 1, x: p.x, y: p.y, r: p.r, h: 20 });
      for (const cr of this.cranes) {
        const ca = Math.cos(cr.ang), sa = Math.sin(cr.ang);
        for (const s of [-1, 1]) for (const q of [-1, 1]) this.addStatic({ t: 1, x: cr.x + ca * s * 60 - sa * q * 40, y: cr.y + sa * s * 60 + ca * q * 40, r: 8, h: 200 });
      }
    }
    surfAt(x, y) {
      const cx = Math.floor(x / GC), cy = Math.floor(y / GC);
      if (cx < 0 || cy < 0 || cx >= GN || cy >= GN) return S_WATER;
      return this.surf[cy * GN + cx];
    }
    distAt(x, y) {
      const cx = clamp(Math.floor(x / GC), 0, GN - 1), cy = clamp(Math.floor(y / GC), 0, GN - 1);
      return this.distGrid[cy * GN + cx];
    }
    // Line of sight at street level (buildings block it)
    los(x0, y0, x1, y1) {
      const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy), n = Math.ceil(d / 24);
      for (let k = 1; k < n; k++) {
        const t = k / n;
        if (this.surfAt(x0 + dx * t, y0 + dy * t) === S_SOLID) return false;
      }
      return true;
    }
    covered(x, y) {
      for (const c of this.covers) if (x > c.x0 && x < c.x1 && y > c.y0 && y < c.y1) return c;
      return null;
    }
    // Push a circle out of static colliders. Returns the number of contacts
    // and fills out.nx/ny (summed normal) and out.depth.
    collide(x, y, r, z, out) {
      out.n = 0; out.nx = 0; out.ny = 0; out.px = x; out.py = y; out.hit = null;
      const cx0 = clamp(Math.floor((x - r) / SC), 0, SCN - 1), cx1 = clamp(Math.floor((x + r) / SC), 0, SCN - 1);
      const cy0 = clamp(Math.floor((y - r) / SC), 0, SCN - 1), cy1 = clamp(Math.floor((y + r) / SC), 0, SCN - 1);
      let px = x, py = y;
      for (let gx = cx0; gx <= cx1; gx++) for (let gy = cy0; gy <= cy1; gy++) {
        const L = this.scg[gy * SCN + gx];
        for (let k = 0; k < L.length; k++) {
          const o = L[k];
          if (z > (o.h || 20)) continue;
          if (o.t === 0) {
            if (px + r <= o.x0 || px - r >= o.x1 || py + r <= o.y0 || py - r >= o.y1) continue;
            const qx = clamp(px, o.x0, o.x1), qy = clamp(py, o.y0, o.y1);
            let dx = px - qx, dy = py - qy, d = Math.hypot(dx, dy);
            if (d >= r) continue;
            if (d < 0.001) { // centre inside: push out along the shallowest axis
              const l = px - o.x0, rr = o.x1 - px, t = py - o.y0, bt = o.y1 - py, m = Math.min(l, rr, t, bt);
              if (m === l) { dx = -1; dy = 0; d = -l; } else if (m === rr) { dx = 1; dy = 0; d = -rr; } else if (m === t) { dx = 0; dy = -1; d = -t; } else { dx = 0; dy = 1; d = -bt; }
              px += dx * (r - d); py += dy * (r - d); out.nx += dx; out.ny += dy;
            } else { const nx = dx / d, ny = dy / d; px += nx * (r - d); py += ny * (r - d); out.nx += nx; out.ny += ny; }
            out.n++; out.hit = o;
          } else {
            const dx = px - o.x, dy = py - o.y, rr = r + o.r, d2 = dx * dx + dy * dy;
            if (d2 >= rr * rr || d2 < 1e-6) continue;
            const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
            px = o.x + nx * rr; py = o.y + ny * rr; out.nx += nx; out.ny += ny; out.n++; out.hit = o;
          }
        }
      }
      out.px = px; out.py = py;
      if (out.n) { const l = Math.hypot(out.nx, out.ny) || 1; out.nx /= l; out.ny /= l; }
      return out.n;
    }
    nearestNode(x, y) {
      let best = null, bd = 1e18;
      const i0 = Math.round(x / BP), j0 = Math.round(y / BP);
      for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
        if (i < 0 || j < 0 || i > NB || j > NB) continue;
        const n = this.node(i, j); if (n.deg === 0) continue;
        const d = (n.x - x) ** 2 + (n.y - y) ** 2;
        if (d < bd) { bd = d; best = n; }
      }
      if (!best) for (const n of this.nodes) { if (n.deg === 0) continue; const d = (n.x - x) ** 2 + (n.y - y) ** 2; if (d < bd) { bd = d; best = n; } }
      return best;
    }
    // the road edge (and lane side) a point lies on, or null
    edgeAt(x, y) {
      const i = Math.round(x / BP), j = Math.round(y / BP);
      const nx = i * BP, ny = j * BP;
      if (Math.abs(y - ny) <= RH) { // on a horizontal road line
        const ii = Math.floor(x / BP);
        const n = this.node(clamp(ii, 0, NB), clamp(j, 0, NB));
        if (n && n.e[1] >= 0) { const e = this.edges[n.e[1]]; if (x >= e.x0 - RH && x <= e.x1 + RH) return e; }
      }
      if (Math.abs(x - nx) <= RH) {
        const jj = Math.floor(y / BP);
        const n = this.node(clamp(i, 0, NB), clamp(jj, 0, NB));
        if (n && n.e[2] >= 0) { const e = this.edges[n.e[2]]; if (y >= e.y0 - RH && y <= e.y1 + RH) return e; }
      }
      return null;
    }
    // Random walkable ground point inside a block (for collectibles etc.)
    freeSpot(b, r, onlyWalk) {
      for (let k = 0; k < 40; k++) {
        const x = r.range(b.x0 + 10, b.x1 - 10), y = r.range(b.y0 + 10, b.y1 - 10), s = this.surfAt(x, y);
        if (s === S_SOLID || s === S_WATER || s === S_ROAD) continue;
        if (onlyWalk && s !== S_WALK) continue;
        let ok = true;
        for (const bl of b.blds) if (x > bl.x0 - 20 && x < bl.x1 + 20 && y > bl.y0 - 20 && y < bl.y1 + 20) { ok = false; break; }
        if (ok) return { x, y };
      }
      return null;
    }
    places(r) {
      const land = this.blocks.filter((b) => !b.water);
      // data shards: spread over districts
      const order = land.slice();
      for (let k = order.length - 1; k > 0; k--) { const m = Math.floor(r() * (k + 1)); [order[k], order[m]] = [order[m], order[k]]; }
      for (const b of order) {
        if (this.shards.length >= 30) break;
        if (this.shards.some((s) => Math.hypot(s.x - (b.x0 + b.x1) / 2, s.y - (b.y0 + b.y1) / 2) < 1000)) continue;
        const p = this.freeSpot(b, r); if (p) this.shards.push({ id: this.shards.length, x: p.x, y: p.y });
      }
      for (let k = 0; this.shards.length < 30 && k < 200; k++) { const b = r.pick(land), p = this.freeSpot(b, r); if (p) this.shards.push({ id: this.shards.length, x: p.x, y: p.y }); }
      // the end of the pleasure pier gets one
      if (this.piers[0]) this.shards[29] = { id: 29, x: this.piers[0].x0 + 30, y: this.piers[0].y1 - 30 };
      // weapon and health pickups
      const wFor = [ [W_STUN, W_SMG], [W_SMG, W_EMP], [W_STUN, W_SHOT], [W_SHOT, W_STICKY], [W_STUN, W_EMP], [W_STUN, W_SMG] ];
      for (const b of order) {
        if (this.pickupSpots.length >= 34) break;
        if (this.pickupSpots.some((s) => Math.hypot(s.x - (b.x0 + b.x1) / 2, s.y - (b.y0 + b.y1) / 2) < 900)) continue;
        const p = this.freeSpot(b, r, true); if (!p) continue;
        const w = r() < 0.25 ? 'heart' : r.pick(wFor[b.dist]);
        this.pickupSpots.push({ x: p.x, y: p.y, w });
      }
      // paint shops and respawn points
      this.shops = this.blocks.filter((b) => b.shop).map((b) => b.shop);
      this.spots.respawn = [this.spots.lux, this.spots.clinic, this.spots.safe].filter(Boolean);
      // mission bits
      const sideOf = (b, k) => ({ x: lerp(b.x0, b.x1, 0.2 + 0.6 * ((k * 0.37) % 1)), y: b.y1 - 12 });
      const g1 = this.blocks.filter((b) => b.dist === D_GLASS && b.kind === 'towers'), n1 = this.blocks.filter((b) => b.dist === D_NEON && b.kind === 'strip');
      this.spots.relays = [sideOf(r.pick(g1), 1), sideOf(r.pick(n1), 2), sideOf(g1[(g1.length / 2) | 0] || g1[0], 3)];
      const sp = this.spots.spire;
      this.spots.panels = [{ x: sp.x - 90, y: sp.y - 4 }, { x: sp.x + 90, y: sp.y - 4 }];
      const mb = this.blk(LANDMARKS.manor[0], LANDMARKS.manor[1]);
      this.spots.uplinks = [{ x: mb.x0 + 30, y: mb.y0 + 40 }, { x: mb.x1 - 30, y: mb.y0 + 40 }, { x: mb.x0 + 60, y: mb.y1 - 40 }];
      const pz = this.blk(LANDMARKS.plaza[0], LANDMARKS.plaza[1]);
      this.spots.plazaCar = { x: pz.x0 + 70, y: (pz.y0 + pz.y1) / 2, ang: Math.PI / 2 };
      const y1 = this.blk(LANDMARKS.yard1[0], LANDMARKS.yard1[1]);
      this.spots.truck = { x: y1.x0 - 32, y: (y1.y0 + y1.y1) / 2, ang: Math.PI / 2 };
      this.spots.ironGate = { x: y1.x0 - 32, y: y1.y1 - 20 };
      this.spots.boardwalk = { x: 3 * BP + 200, y: 16 * BP + 32 };
      this.spots.neonWater = { x: 12 * BP - 90, y: 6 * BP + 300 };
      this.spots.depots = [{ x: this.blk(5, 12).x0 + 40, y: this.blk(5, 12).y1 - 20 }, { x: this.blk(14, 12).x0 + 40, y: this.blk(14, 12).y0 + 20 }];
      this.spots.races = [this.node(2, 10), this.node(8, 3), this.node(14, 5)].map((n) => ({ x: n.x + 90, y: n.y + 90, node: n }));
      this.races = this.spots.races.map((s, k) => this.makeRoute(s.node, r, 22 + k * 4));
    }
    // A race route: a walk along the road graph that keeps turning and never revisits
    makeRoute(start, r, len) {
      const pts = [start], seen = new Set([start.id]);
      let n = start, dir = 1;
      for (let k = 0; k < len; k++) {
        const opts = [];
        for (let d = 0; d < 4; d++) {
          if (d === (dir + 2) % 4) continue;
          const o = this.nextNode(n, d); if (!o || seen.has(o.id)) continue;
          opts.push({ d, o, w: d === dir ? 2 : 1 });
        }
        if (!opts.length) break;
        let tot = 0; for (const o of opts) tot += o.w;
        let x = r() * tot, ch = opts[0];
        for (const o of opts) { x -= o.w; if (x <= 0) { ch = o; break; } }
        dir = ch.d; n = ch.o; seen.add(n.id); pts.push(n);
      }
      const cps = [];
      for (let k = 2; k < pts.length; k += 2) cps.push({ x: pts[k].x, y: pts[k].y });
      if ((pts.length - 1) % 2) cps.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y });
      return { start: { x: start.x, y: start.y }, cps, nodes: pts };
    }

    // ---- minimap image (1px = 32 world px, from the surface grid)
    makeMinimap() {
      const cv = this.mm = makeCanvas(GN, GN), g = cv.getContext('2d');
      const img = g.createImageData(GN, GN), d = img.data;
      const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
      const C = { [S_WATER]: hex('#1c4f84'), [S_ROAD]: hex('#c9ccd2'), [S_DECK]: hex('#d8c8a8'), [S_GRASS]: hex('#4f8a42'), [S_SAND]: hex('#e6d090'), [S_YARD]: hex('#7a7464') };
      const distC = DISTRICTS.map((D) => hex(shade(D.ground, -0.15))), bldC = DISTRICTS.map((D) => hex(shade(D.col, -0.35)));
      for (let k = 0; k < GN * GN; k++) {
        const s = this.surf[k], di = this.distGrid[k];
        let c = C[s];
        if (s === S_WALK) c = di < 6 ? distC[di] : C[S_YARD];
        if (s === S_SOLID) c = di < 6 ? bldC[di] : C[S_YARD];
        d[k * 4] = c[0]; d[k * 4 + 1] = c[1]; d[k * 4 + 2] = c[2]; d[k * 4 + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }

    // ------------------------------------------------------------------ ground tiles
    // Tiles are baked on demand into an LRU cache; a tile of pure sea shares
    // one canvas. Skid marks and scorch marks are drawn straight into tiles.
    tile(tx, ty, allowBake) {
      const key = ty * 64 + tx;
      let t = this.tiles.get(key);
      if (t) { t.used = this.frame; return t.cv; }
      if (!allowBake) return null;
      const X0 = tx * TS, Y0 = ty * TS;
      if (this.allWater(X0, Y0)) {
        if (!this.waterTile) { this.waterTile = makeCanvas(TS, TS); this.bake(this.waterTile, 0, 0, true); }
        this.tiles.set(key, { cv: this.waterTile, used: this.frame, shared: true });
        return this.waterTile;
      }
      let cv = null;
      if (this.tiles.size >= this.maxTiles) { // evict the least recently used
        let oldK = -1, oldU = 1e15;
        for (const [k, v] of this.tiles) if (!v.shared && v.used < oldU) { oldU = v.used; oldK = k; }
        if (oldK >= 0 && oldU < this.frame) { cv = this.tiles.get(oldK).cv; this.tiles.delete(oldK); }
      }
      if (!cv) cv = makeCanvas(TS, TS);
      this.bake(cv, tx, ty, false);
      this.tiles.set(key, { cv, used: this.frame, shared: false });
      this.bakes++;
      return cv;
    }
    allWater(X0, Y0) {
      for (let y = Y0; y < Y0 + TS; y += GC) for (let x = X0; x < X0 + TS; x += GC) if (this.surfAt(x + 16, y + 16) !== S_WATER) return false;
      return true;
    }
    // draw onto a baked tile (skid marks etc.), if it is in the cache
    decal(x, y, fn) {
      const tx = Math.floor(x / TS), ty = Math.floor(y / TS), t = this.tiles.get(ty * 64 + tx);
      if (!t || t.shared) return;
      const g = t.cv.getContext('2d');
      g.setTransform(1, 0, 0, 1, -tx * TS, -ty * TS);
      fn(g);
    }
    bake(cv, tx, ty, water) {
      const g = cv.getContext('2d');
      const X0 = tx * TS, Y0 = ty * TS, X1 = X0 + TS, Y1 = Y0 + TS;
      g.setTransform(1, 0, 0, 1, -X0, -Y0);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#1f5f96'; g.fillRect(X0, Y0, TS, TS);
      const wr = seeded(tx * 131 + ty * 977 + 5);
      g.fillStyle = 'rgba(160,210,255,0.22)';
      for (let k = 0; k < 26; k++) { const x = X0 + wr() * TS, y = Y0 + wr() * TS; g.fillRect(x, y, 14 + wr() * 18, 2); }
      if (water) return;
      const m = 96;
      const bx0 = clamp(Math.floor((X0 - m) / BP), 0, NB - 1), bx1 = clamp(Math.floor((X1 + m) / BP), 0, NB - 1);
      const by0 = clamp(Math.floor((Y0 - m) / BP), 0, NB - 1), by1 = clamp(Math.floor((Y1 + m) / BP), 0, NB - 1);
      const ov = (x0, y0, x1, y1, mm) => x1 > X0 - mm && x0 < X1 + mm && y1 > Y0 - mm && y0 < Y1 + mm;
      // 1. land base per block cell
      for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) {
        const b = this.blk(bx, by);
        if (b.water) { if (b.kind === 'reservoir') { g.fillStyle = '#2a7aa0'; g.fillRect(bx * BP, by * BP, BP, BP); } continue; }
        g.fillStyle = b.beach ? '#e8d49a' : DISTRICTS[b.dist].ground; g.fillRect(bx * BP, by * BP, BP, BP);
      }
      // piers
      for (const p of this.piers) if (ov(p.x0, p.y0, p.x1, p.y1, 10)) {
        g.fillStyle = '#7a5838'; g.fillRect(p.x0 - 8, p.y0, p.x1 - p.x0 + 16, p.y1 - p.y0 + 8);
        g.fillStyle = '#a8805a'; g.fillRect(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0);
        g.fillStyle = '#8a6440'; for (let y = p.y0 + 6; y < p.y1; y += 12) g.fillRect(p.x0, y, p.x1 - p.x0, 2);
      }
      // 2. roads
      const i0 = clamp(Math.floor(X0 / BP) - 1, 0, NB), i1 = clamp(Math.floor(X1 / BP) + 1, 0, NB);
      const j0 = clamp(Math.floor(Y0 / BP) - 1, 0, NB), j1 = clamp(Math.floor(Y1 / BP) + 1, 0, NB);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const n = this.node(i, j);
        for (const d of [1, 2]) { const eid = n.e[d]; if (eid >= 0) { const e = this.edges[eid]; if (ov(e.x0, e.y0, e.x1, e.y1, 8)) this.drawEdge(g, e); } }
      }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const n = this.node(i, j);
        if (n.deg > 0 && ov(n.x - RH, n.y - RH, n.x + RH, n.y + RH, 8)) this.drawNode(g, n);
      }
      // 3. block contents
      for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) { const b = this.blk(bx, by); if (!b.water) this.drawBlock(g, b); else if (b.kind === 'reservoir') this.drawReservoir(g, b); }
      // ramps
      for (const rp2 of this.ramps) if (ov(rp2.x - 60, rp2.y - 60, rp2.x + 60, rp2.y + 60, 0)) this.drawRamp(g, rp2);
      // 4. props on top (canopies spill over roads)
      for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) {
        const b = this.blk(bx, by);
        for (const p of b.props) if (ov(p.x - 40, p.y - 40, p.x + 40, p.y + 40, 0)) this.drawProp(g, p);
      }
      // rails
      g.fillStyle = '#d8d4c8';
      for (const q of this.rails) if (ov(q.x0, q.y0, q.x1, q.y1, 4)) { g.fillRect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0); }
      g.fillStyle = '#8a867a';
      for (const q of this.rails) if (ov(q.x0, q.y0, q.x1, q.y1, 4)) { if (q.x1 - q.x0 > q.y1 - q.y0) for (let x = q.x0; x < q.x1; x += 24) g.fillRect(x, q.y0, 3, q.y1 - q.y0); else for (let y = q.y0; y < q.y1; y += 24) g.fillRect(q.x0, y, q.x1 - q.x0, 3); }
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    drawEdge(g, e) {
      const fast = e.fast, w = e.x1 - e.x0, h = e.y1 - e.y0;
      g.fillStyle = e.bridge ? '#5c5a58' : e.cover ? '#2c2e33' : fast ? '#34373e' : '#3d4047'; g.fillRect(e.x0, e.y0, w, h);
      const H = e.h, cx = (e.x0 + e.x1) / 2, cy = (e.y0 + e.y1) / 2;
      const along = (off, thick, col, dash, gap) => {
        g.fillStyle = col;
        if (H) { const y = cy + off - thick / 2; if (!dash) g.fillRect(e.x0, y, w, thick); else for (let x = e.x0 + 10; x < e.x1 - 10; x += dash + gap) g.fillRect(x, y, Math.min(dash, e.x1 - 10 - x), thick); }
        else { const x = cx + off - thick / 2; if (!dash) g.fillRect(x, e.y0, thick, h); else for (let y = e.y0 + 10; y < e.y1 - 10; y += dash + gap) g.fillRect(x, y, thick, Math.min(dash, e.y1 - 10 - y)); }
      };
      // wear and patches
      const wr = seeded(e.id * 71 + 3);
      g.fillStyle = 'rgba(0,0,0,0.12)';
      for (let k = 0; k < 4; k++) { const t = wr(); if (H) g.fillRect(e.x0 + t * (w - 60), cy - 50 + wr() * 80, 30 + wr() * 40, 10 + wr() * 16); else g.fillRect(cx - 50 + wr() * 80, e.y0 + t * (h - 60), 10 + wr() * 16, 30 + wr() * 40); }
      if (e.bridge) { g.fillStyle = '#4a4846'; for (let k = e.x0 + 40; k < e.x1; k += 80) g.fillRect(k, e.y0, 3, h); }
      along(-3, 2.5, '#f0c020'); along(3, 2.5, '#f0c020');
      along(-32, 2, 'rgba(255,255,255,0.75)', 22, 22); along(32, 2, 'rgba(255,255,255,0.75)', 22, 22);
      if (fast) { along(-58, 2.5, '#f0c020'); along(58, 2.5, '#f0c020'); }
      // manholes
      g.fillStyle = '#2c2e33';
      if (wr() < 0.6) { if (H) g.fillRect(e.x0 + w * wr(), cy + 14, 9, 9); else g.fillRect(cx + 14, e.y0 + h * wr(), 9, 9); }
      // stop lines and zebra crossings at light junctions
      const A = this.nodes[e.a], B2 = this.nodes[e.b];
      for (const [N, end] of [[A, 0], [B2, 1]]) {
        if (!N.light) continue;
        g.fillStyle = 'rgba(255,255,255,0.85)';
        if (H) {
          const x = end ? e.x1 - 22 : e.x0 + 2;
          for (let y = e.y0 + 6; y < e.y1 - 6; y += 12) g.fillRect(x, y, 20, 6);
          // stop line on the incoming half (right-hand traffic)
          if (end) g.fillRect(e.x1 - 30, cy, 4, RH - 2); else g.fillRect(e.x0 + 26, e.y0 + 2, 4, RH - 2);
        } else {
          const y = end ? e.y1 - 22 : e.y0 + 2;
          for (let x = e.x0 + 6; x < e.x1 - 6; x += 12) g.fillRect(x, y, 6, 20);
          if (end) g.fillRect(e.x0 + 2, e.y1 - 30, RH - 2, 4); else g.fillRect(cx, e.y0 + 26, RH - 2, 4);
        }
      }
    }
    drawNode(g, n) {
      g.fillStyle = '#3d4047'; g.fillRect(n.x - RH, n.y - RH, RH * 2, RH * 2);
      g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(n.x - RH + 10, n.y - RH + 10, RH * 2 - 20, RH * 2 - 20);
      if (n.light) { // signal poles at the corners
        g.fillStyle = '#222';
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.fillRect(n.x + sx * (RH + 6) - 4, n.y + sy * (RH + 6) - 4, 8, 8);
      }
    }
    drawRamp(g, rp2) {
      g.save(); g.translate(rp2.x, rp2.y); g.rotate(Math.atan2(rp2.dy, rp2.dx));
      const l = rp2.l, w = rp2.w;
      g.fillStyle = '#5a4a30'; g.fillRect(-l / 2 - 2, -w / 2 - 2, l + 4, w + 4);
      const gr = g.createLinearGradient(-l / 2, 0, l / 2, 0); gr.addColorStop(0, '#8a6a3a'); gr.addColorStop(1, '#f0c878');
      g.fillStyle = gr; g.fillRect(-l / 2, -w / 2, l, w);
      g.fillStyle = '#ffd020'; for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(-8, k * w / 3.5 - 8); g.lineTo(8, k * w / 3.5); g.lineTo(-8, k * w / 3.5 + 8); g.fill(); }
      g.fillStyle = '#222'; for (let k = 0; k < 4; k++) g.fillRect(l / 2 - 4, -w / 2 + k * w / 4, 4, w / 8);
      g.restore();
    }
    drawReservoir(g, b) {
      g.fillStyle = '#c8c2b0'; g.fillRect(b.bx * BP + RH, b.by * BP + RH, BP - RH * 2, 10);
      g.fillStyle = 'rgba(255,255,255,0.15)';
      const wr = seeded(b.i * 13);
      for (let k = 0; k < 20; k++) g.fillRect(b.bx * BP + RH + wr() * (BP - 2 * RH), b.by * BP + RH + wr() * (BP - 2 * RH), 16, 2);
    }
    drawBlock(g, b) {
      const D = DISTRICTS[b.dist];
      if (b.beach) {
        g.fillStyle = '#ead69c'; g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
        g.fillStyle = '#d8c080'; for (let k = 0; k < 30; k++) { const wr = seeded(b.i * 31 + k); g.fillRect(b.x0 + wr() * (b.x1 - b.x0), b.y0 + wr() * (b.y1 - b.y0 - 60), 6, 3); }
        g.fillStyle = '#c8b070'; g.fillRect(b.x0, b.y1 - 70, b.x1 - b.x0, 40);
        g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(b.x0, b.y1 - 6, b.x1 - b.x0, 10);
        g.fillStyle = 'rgba(255,255,255,0.35)'; for (let x = b.x0; x < b.x1; x += 40) g.fillRect(x, b.y1 + 8 + ((x / 40) % 3) * 4, 26, 3);
        // the boardwalk planks along the top
        g.fillStyle = '#a8805a'; g.fillRect(b.x0, b.y0, b.x1 - b.x0, 26);
        g.fillStyle = '#8a6440'; for (let x = b.x0; x < b.x1; x += 10) g.fillRect(x, b.y0, 2, 26);
        for (const d of b.deco) this.drawDeco(g, d, b);
        return;
      }
      // sidewalk + curb
      g.fillStyle = D.curb; g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      g.fillStyle = D.walk; g.fillRect(b.x0 + 3, b.y0 + 3, b.x1 - b.x0 - 6, b.y1 - b.y0 - 6);
      g.fillStyle = 'rgba(0,0,0,0.07)';
      for (let x = b.x0 + 24; x < b.x1; x += 24) { g.fillRect(x, b.y0 + 3, 1, SWW - 3); g.fillRect(x, b.y1 - SWW, 1, SWW - 3); }
      for (let y = b.y0 + 24; y < b.y1; y += 24) { g.fillRect(b.x0 + 3, y, SWW - 3, 1); g.fillRect(b.x1 - SWW, y, SWW - 3, 1); }
      // interior ground
      const ix0 = b.x0 + SWW, iy0 = b.y0 + SWW, iw = b.x1 - b.x0 - 2 * SWW, ih = b.y1 - b.y0 - 2 * SWW;
      g.fillStyle = b.ground || D.ground; g.fillRect(ix0, iy0, iw, ih);
      if (b.kind === 'park' || b.kind === 'villas' || b.kind === 'houses' || b.kind === 'manor') {
        const wr = seeded(b.i * 7 + 1);
        g.fillStyle = 'rgba(0,0,0,0.06)'; for (let k = 0; k < 40; k++) g.fillRect(ix0 + wr() * iw, iy0 + wr() * ih, 10 + wr() * 18, 4 + wr() * 6);
        g.fillStyle = 'rgba(255,255,255,0.06)'; for (let k = 0; k < 30; k++) g.fillRect(ix0 + wr() * iw, iy0 + wr() * ih, 8 + wr() * 10, 3);
      }
      if (b.kind === 'yard' || b.kind === 'warehouses') {
        g.fillStyle = 'rgba(0,0,0,0.1)'; for (let x = ix0; x < ix0 + iw; x += 80) g.fillRect(x, iy0, 2, ih);
        g.fillStyle = '#e0c030'; for (let y = iy0 + 10; y < iy0 + ih; y += 60) g.fillRect(ix0 + 4, y, iw - 8, 2);
      }
      for (const d of b.deco) this.drawDeco(g, d, b);
      // building footprints and cast shadows (sun from the north-west)
      for (const bl of b.blds) {
        if (bl.cover && bl.style === 'deck') continue;
        const s = Math.min(46, bl.h * 0.16 + 4);
        g.fillStyle = 'rgba(0,0,0,0.26)';
        g.beginPath(); g.moveTo(bl.x1, bl.y0); g.lineTo(bl.x1 + s, bl.y0 + s); g.lineTo(bl.x1 + s, bl.y1 + s); g.lineTo(bl.x0 + s, bl.y1 + s); g.lineTo(bl.x0, bl.y1); g.lineTo(bl.x1, bl.y1); g.closePath(); g.fill();
        if (!bl.cover) { g.fillStyle = WALLSH.length ? WALLSH[bl.wall * 2] : '#444'; g.fillRect(bl.x0, bl.y0, bl.x1 - bl.x0, bl.y1 - bl.y0); }
      }
    }
    drawDeco(g, d, b) {
      const w = d.x1 - d.x0, h = d.y1 - d.y0;
      switch (d.k) {
        case 'pool': g.fillStyle = '#e8e8e0'; g.fillRect(d.x0 - 4, d.y0 - 4, w + 8, h + 8); g.fillStyle = '#3ab0e0'; g.fillRect(d.x0, d.y0, w, h); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(d.x0 + 4, d.y0 + 4, w * 0.5, 3); g.fillRect(d.x0 + w * 0.3, d.y0 + h * 0.6, w * 0.4, 2); break;
        case 'pond': g.fillStyle = '#4a7a3a'; g.beginPath(); g.ellipse(d.x0 + w / 2, d.y0 + h / 2, w / 2 + 6, h / 2 + 6, 0, 0, TAU); g.fill(); g.fillStyle = '#3a90b8'; g.beginPath(); g.ellipse(d.x0 + w / 2, d.y0 + h / 2, w / 2, h / 2, 0, 0, TAU); g.fill(); break;
        case 'hedge': g.strokeStyle = '#3a7a30'; g.lineWidth = 7; g.strokeRect(d.x0, d.y0, w, h); break;
        case 'path': g.fillStyle = '#d8ccaa'; g.fillRect(d.x0, d.y0, w, h); break;
        case 'pave': g.fillStyle = d.col || '#d6d0c4'; g.fillRect(d.x0, d.y0, w, h); g.fillStyle = 'rgba(0,0,0,0.07)'; for (let x = d.x0; x < d.x1; x += 32) g.fillRect(x, d.y0, 1.5, h); for (let y = d.y0; y < d.y1; y += 32) g.fillRect(d.x0, y, w, 1.5); break;
        case 'lotpave': g.fillStyle = '#505359'; g.fillRect(d.x0, d.y0, w, h); break;
        case 'stall': g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(d.x0, d.y0, 2, h); g.fillRect(d.x1 - 2, d.y0, 2, h); break;
        case 'towel': g.fillStyle = d.col; g.fillRect(d.x0, d.y0, w, h); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(d.x0, d.y0 + h / 2 - 1, w, 2); break;
        case 'wall': g.fillStyle = '#5a5a5e'; g.fillRect(d.x0, d.y0, w, h); g.fillStyle = '#7a7a80'; g.fillRect(d.x0 + 1, d.y0 + 1, w - 2, Math.min(3, h - 2)); break;
        case 'dam': break;
      }
      void b;
    }
    drawProp(g, p) {
      const x = p.x, y = p.y, s = p.s || 1;
      switch (p.k) {
        case 'lamp': g.fillStyle = '#2a2a2e'; g.fillRect(x - 3, y - 3, 6, 6); g.fillStyle = '#fff6d0'; g.fillRect(x - 1.5, y - 1.5, 3, 3); break;
        case 'palm': {
          g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.arc(x + 10 * s, y + 12 * s, 17 * s, 0, TAU); g.fill();
          g.fillStyle = '#2f8a3a';
          for (let k = 0; k < 6; k++) { const a = (p.rot || 0) + k / 6 * TAU; g.beginPath(); g.ellipse(x + Math.cos(a) * 10 * s, y + Math.sin(a) * 10 * s, 12 * s, 4.5 * s, a, 0, TAU); g.fill(); }
          g.fillStyle = '#4fb050'; for (let k = 0; k < 6; k++) { const a = (p.rot || 0) + k / 6 * TAU + 0.2; g.beginPath(); g.ellipse(x + Math.cos(a) * 7 * s, y + Math.sin(a) * 7 * s, 7 * s, 2.5 * s, a, 0, TAU); g.fill(); }
          g.fillStyle = '#8a6a3a'; g.beginPath(); g.arc(x, y, 3.5 * s, 0, TAU); g.fill();
          break;
        }
        case 'tree': {
          g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.arc(x + 9 * s, y + 10 * s, 22 * s, 0, TAU); g.fill();
          g.fillStyle = '#2f6a2a'; g.beginPath(); g.arc(x, y, 22 * s, 0, TAU); g.fill();
          g.fillStyle = '#3f8a36'; g.beginPath(); g.arc(x - 5 * s, y - 5 * s, 15 * s, 0, TAU); g.fill();
          g.fillStyle = '#5aa64a'; g.beginPath(); g.arc(x - 8 * s, y - 8 * s, 7 * s, 0, TAU); g.fill();
          break;
        }
        case 'bin': g.fillStyle = '#3a5a3a'; g.fillRect(x - 5, y - 5, 10, 10); g.fillStyle = '#2a3a2a'; g.fillRect(x - 3, y - 3, 6, 6); break;
        case 'hydrant': g.fillStyle = '#d83030'; g.beginPath(); g.arc(x, y, 4.5, 0, TAU); g.fill(); g.fillStyle = '#ffd0d0'; g.fillRect(x - 1, y - 1, 2, 2); break;
        case 'planter': g.fillStyle = '#8a8a8a'; g.fillRect(x - 12, y - 12, 24, 24); g.fillStyle = '#3f8a36'; g.beginPath(); g.arc(x, y, 10, 0, TAU); g.fill(); g.fillStyle = '#ff7ab0'; g.fillRect(x - 3, y - 4, 4, 4); g.fillRect(x + 3, y + 2, 4, 4); break;
        case 'bench': g.fillStyle = '#7a5a3a'; g.fillRect(x - 16, y - 5, 32, 10); g.fillStyle = '#5a3a2a'; g.fillRect(x - 16, y - 5, 32, 3); break;
        case 'umbrella': g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.arc(x + 6, y + 6, 16, 0, TAU); g.fill(); g.fillStyle = p.col; g.beginPath(); g.arc(x, y, 16, 0, TAU); g.fill(); g.fillStyle = '#fff'; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x, y); g.arc(x, y, 16, k / 4 * TAU, k / 4 * TAU + 0.6); g.fill(); } break;
        case 'fountain': {
          const R = p.big ? 52 : 38;
          g.fillStyle = '#b8b4a8'; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill();
          g.fillStyle = '#4ab0e0'; g.beginPath(); g.arc(x, y, R - 7, 0, TAU); g.fill();
          g.fillStyle = '#d8d4c8'; g.beginPath(); g.arc(x, y, R * 0.3, 0, TAU); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(x, y, R * 0.18, 0, TAU); g.fill();
          break;
        }
        case 'sign': g.fillStyle = '#2a6aff'; g.fillRect(x - 30, y - 9, 60, 18); g.fillStyle = '#fff'; g.font = `bold 13px ${HEAD_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.text, x, y + 1); break;
      }
    }
  }
  let CITY = null;
  function getCity() { if (!CITY) CITY = new City(2041); return CITY; }

  // ------------------------------------------------------------------ pools
  // Fixed-size pools: no allocation per frame in the hot loops.
  class Parts {
    constructor(n) { this.a = []; for (let i = 0; i < n; i++) this.a.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 4, grow: 0, col: '#fff', k: 0, z: 0 }); this.head = 0; this.cap = n; }
    add(x, y, vx, vy, life, col, size, k, grow) {
      const p = this.a[this.head]; this.head = (this.head + 1) % this.cap;
      p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.col = col; p.size = size; p.k = k || 0; p.grow = grow || 0;
      return p;
    }
    burst(x, y, n, col, spd, life, size, k) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = spd * (0.3 + Math.random() * 0.7); this.add(x, y, Math.cos(a) * s, Math.sin(a) * s, life * (0.5 + Math.random() * 0.5), col, size, k); } }
    update(dt) {
      for (let i = 0; i < this.a.length; i++) {
        const p = this.a[i]; if (p.life <= 0) continue;
        p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
        const k = 1 - 2.2 * dt; p.vx *= k; p.vy *= k; p.size += p.grow * dt;
      }
    }
    clear() { for (const p of this.a) p.life = 0; }
  }

  let VID = 1;
  class Veh {
    constructor(type, col, x, y, ang) {
      const T = this.T = VT[type];
      this.id = VID++; this.type = type; this.col = col || T.cols[0];
      this.x = x; this.y = y; this.ang = ang; this.vx = 0; this.vy = 0; this.spin = 0; this.z = 0; this.vz = 0;
      this.hl = T.len / 2; this.hw = T.wid / 2; this.cr = Math.min(this.hw + 1, this.hl);
      this.hp = this.maxHp = T.hp; this.mode = 'free'; this.ai = null; this.driver = null; this.pass = null; this.npc = false;
      this.ctl = { steer: 0, gas: 0, brake: 0, hb: false, nitro: false };
      this.nitro = 1; this.nitroOn = false; this.engineOffT = 0; this.burnT = 0; this.sinkT = 0; this.airT = 0; this.drift = 0; this.wheelie = 0;
      this.siren = false; this.alarmT = 0; this.honkT = 0; this.stuckT = 0; this.revT = 0; this.goal = null; this.recoverT = 0;
      this.lane = null; this.v = 0; this.cruise = 260; this.blockT = 0; this.dead = false; this.wreckT = 0; this.tag = null; this.seenT = 0;
      this.lastHitBy = null; this.stickies = 0; this.idx = 0; this.nearCd = 0; this.empT = 0; this.flash = 0; this.parked = false; this.copKind = T.cop ? 'cop' : null;
    }
    get speed() { return Math.hypot(this.vx, this.vy); }
    get fwd() { return this.vx * Math.cos(this.ang) + this.vy * Math.sin(this.ang); }
    occupied() { return !!(this.driver || this.pass); }
    hasPlayer() { return (this.driver && this.driver.isPlayer) || (this.pass && this.pass.isPlayer); }
  }
  let PID = 1;
  class Ped {
    constructor(look, x, y, kind) {
      this.id = PID++; this.look = look; this.x = x; this.y = y; this.ang = Math.random() * TAU; this.vx = 0; this.vy = 0; this.z = 0; this.vz = 0; this.spin = 0;
      this.kind = kind; this.state = 'walk'; this.t = 0; this.anim = Math.random(); this.hp = 30; this.stunT = 0; this.dead = false; this.alpha = 1;
      this.walk = null; this.fleeX = 0; this.fleeY = 0; this.pl = null; this.hidden = false; this.idx = 0; this.speed = 45 + Math.random() * 20; this.fireT = 1 + Math.random(); this.tag = null; this.car = null; this.fare = false;
    }
  }

  // ------------------------------------------------------------------ the game
  class Game {
    constructor(env) {
      this.env = env; this.opts = env.opts || {};
      this.mode = this.opts.mode || 'Story';
      if ((this.mode === 'Heat Run') && env.players.length < 2) this.mode = 'Free Roam';
      const C = this.city = getCity();
      C.maxTiles = 44; C.frame = 0; C.bakes = 0;
      this.t = 0; this.frame = 0; this.tod = { Cycle: 16.5, Day: 12.5, Sunset: 18.6, Night: 23 }[this.opts.time || 'Cycle'] || 16.5;
      this.rain = this.opts.weather === 'Rain' || (this.opts.weather === 'Random' && Math.random() < 0.3); this.rainT = 60 + Math.random() * 120; this.rainA = this.rain ? 1 : 0;
      this.density = { Low: 0.55, Normal: 1, High: 1.4 }[this.opts.traffic || 'Normal'] || 1;
      this.copAggro = { Chill: 0.6, Normal: 1, Relentless: 1.5 }[this.opts.police || 'Normal'] || 1;
      this.steerMode = this.opts.steer || 'Point';
      this.save = loadSave();
      this.vehs = []; this.peds = []; this.parts = new Parts(320); this.smoke = new Parts(140);
      this.bul = []; for (let i = 0; i < 90; i++) this.bul.push({ x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, life: 0, dmg: 0, owner: null, cop: false, stun: false, col: '#fff' });
      this.bulHead = 0;
      this.throws = []; this.booms = []; this.drones = []; this.gunship = null; this.roadblocks = []; this.drops = [];
      this.pickups = C.pickupSpots.map((p) => ({ x: p.x, y: p.y, w: p.w, t: 0 }));
      this.q = 3; this.ft = 16.7; this.longF = 0; this.allF = 0; this.govT = 0; this.goodT = 0; this.lastDraw = 0; this.jsMs = 0; this.stats = {};
      this.gridV = new Int32Array(ECN * ECN).fill(-1); this.nextV = new Int32Array(512); this.gridP = new Int32Array(ECN * ECN).fill(-1); this.nextP = new Int32Array(512);
      this.tmpA = []; this.tmpB = []; this.tmpC = []; this.col = { n: 0, nx: 0, ny: 0, px: 0, py: 0, hit: null };
      this.flow = new Int32Array(C.nodes.length); this.flowD = new Float32Array(C.nodes.length); this.flowT = 0; this.flowFor = null;
      this.spawnT = 0; this.msgs = []; this.msg = null; this.banners = []; this.chatT = 3;
      this.mission = null; this.act = null; this.over = false; this.radioIdx = this.save.radio || 0; this.radioOn = true;
      this.missionsOn = this.mode === 'Story';
      this.sideOn = this.mode === 'Story' || this.mode === 'Free Roam';
      // teams: shared stream/heat/cash in co-op, separate in versus
      const shared = this.mode === 'Story' || this.mode === 'Free Roam';
      const mkTeam = (i) => ({ i, heat: 0, seenT: 99, lastX: 0, lastY: 0, searching: false, coolT: 0, viewers: 120, views: 0, peak: 120, cash: shared ? this.save.cash : 500, gainT: 0, chat: [], chatTick: 0, tgt: null });
      this.teams = shared ? [mkTeam(0)] : env.players.map((p, i) => mkTeam(i));
      this.players = env.players.map((ep, i) => new Player(this, ep, i, this.teams[shared ? 0 : i]));
      // sounds
      this.eng = this.players.map(() => Sound.loop('sawtooth'));
      this.sirenL = Sound.loop('square'); this.rainL = Sound.loop('noise'); this.rotorL = Sound.loop('noise');
      this.placeStart();
      this.splitK = this.players.length > 1 ? 1 : 0; this.shared = false;
      this.setRadio(true);
      this.modeInit();
      // pre-bake the tiles around the start
      for (const p of this.players) this.prebake(p.x, p.y, 1100);
    }
    destroy() { for (const e of this.eng) e.stop(); this.sirenL.stop(); this.rainL.stop(); this.rotorL.stop(); this.writeSave(); }
    onPause(p) { if (p) { for (const e of this.eng) e.set(40, 0); this.sirenL.set(600, 0); this.rainL.set(1000, 0); this.rotorL.set(200, 0); } }
    prebake(x, y, r) { const C = this.city; for (let tx = Math.floor((x - r) / TS); tx <= Math.floor((x + r) / TS); tx++) for (let ty = Math.floor((y - r) / TS); ty <= Math.floor((y + r) / TS); ty++) if (tx >= 0 && ty >= 0 && tx < WORLD / TS && ty < WORLD / TS) C.tile(tx, ty, true); }

    // ---------------------------------------------------------------- entity helpers
    addVeh(type, col, x, y, ang) { const v = new Veh(type, col || pick(VT[type].cols), x, y, ang || 0); this.vehs.push(v); return v; }
    addPed(look, x, y, kind) { const p = new Ped(look, x, y, kind); this.peds.push(p); return p; }
    // put a traffic car on a lane: edge e, travelling from node A in dir d
    laneOn(v, A, d, off, s) {
      const C = this.city, B = C.nextNode(A, d);
      if (!B) return false;
      const L = v.lane || (v.lane = {});
      L.A = A; L.B = B; L.d = d; L.off = off; L.s = s; L.inJ = false; L.u = 0; L.len = BP - 2 * RH;
      const dx = DIRS[d][0], dy = DIRS[d][1], nx = -dy, ny = dx;
      L.sx = A.x + dx * RH + nx * off; L.sy = A.y + dy * RH + ny * off; L.dx = dx; L.dy = dy;
      L.fast = C.edges[A.e[d]].fast;
      v.mode = 'lane'; v.x = L.sx + dx * s; v.y = L.sy + dy * s; v.ang = Math.atan2(dy, dx);
      return true;
    }
    planTurn(v) {
      const C = this.city, L = v.lane, B = L.B, d = L.d;
      let tot = 0; const o = this.tmpC; o.length = 0;
      for (let d2 = 0; d2 < 4; d2++) { if (B.e[d2] < 0 || d2 === (d + 2) % 4) continue; o.push(d2); tot += d2 === d ? 2 : 1; }
      let d2 = (d + 2) % 4;
      if (o.length) { let x = Math.random() * tot; for (const k of o) { x -= k === d ? 2 : 1; if (x <= 0) { d2 = k; break; } } }
      if (v.route) { const want = v.route(v, B); if (want >= 0 && B.e[want] >= 0) d2 = want; }
      const off2 = d2 === d ? L.off : ((d2 - d + 4) % 4 === 1 ? 48 : 16);
      const dx = DIRS[d][0], dy = DIRS[d][1], nx = -dy, ny = dx;
      const ex = DIRS[d2][0], ey = DIRS[d2][1], mx = -ey, my = ex;
      L.ex = B.x - dx * RH + nx * L.off; L.ey = B.y - dy * RH + ny * L.off;
      L.fx = B.x + ex * RH + mx * off2; L.fy = B.y + ey * RH + my * off2;
      if (d2 === d) { L.cx = (L.ex + L.fx) / 2; L.cy = (L.ey + L.fy) / 2; }
      else if (d2 === (d + 2) % 4) { L.cx = B.x + dx * RH * 1.4; L.cy = B.y + dy * RH * 1.4; }
      else { L.cx = B.x + nx * L.off + mx * off2; L.cy = B.y + ny * L.off + my * off2; }
      L.jl = (Math.hypot(L.fx - L.ex, L.fy - L.ey) + Math.hypot(L.cx - L.ex, L.cy - L.ey) + Math.hypot(L.fx - L.cx, L.fy - L.cy)) / 2;
      L.d2 = d2; L.off2 = off2; L.inJ = true; L.u = 0;
    }
    lightState(n, horiz) {
      const ph = (this.t + n.ph) % 12;
      if (horiz) return ph < 5 ? 0 : ph < 6 ? 1 : 2;
      return ph < 6 ? 2 : ph < 11 ? 0 : 1;
    }

    // ---------------------------------------------------------------- spatial grid
    buildGrid() {
      this.gridV.fill(-1); this.gridP.fill(-1);
      if (this.nextV.length < this.vehs.length) this.nextV = new Int32Array(this.vehs.length * 2);
      if (this.nextP.length < this.peds.length) this.nextP = new Int32Array(this.peds.length * 2);
      for (let i = 0; i < this.vehs.length; i++) {
        const v = this.vehs[i]; v.idx = i;
        const c = clamp(Math.floor(v.y / EC), 0, ECN - 1) * ECN + clamp(Math.floor(v.x / EC), 0, ECN - 1);
        this.nextV[i] = this.gridV[c]; this.gridV[c] = i;
      }
      for (let i = 0; i < this.peds.length; i++) {
        const p = this.peds[i]; p.idx = i;
        if (p.hidden) continue;
        const c = clamp(Math.floor(p.y / EC), 0, ECN - 1) * ECN + clamp(Math.floor(p.x / EC), 0, ECN - 1);
        this.nextP[i] = this.gridP[c]; this.gridP[c] = i;
      }
    }
    // fills out[] with vehicles (or peds) within r of (x,y); returns count
    nearV(x, y, r, out) {
      out.length = 0;
      const c0 = clamp(Math.floor((x - r) / EC), 0, ECN - 1), c1 = clamp(Math.floor((x + r) / EC), 0, ECN - 1);
      const r0 = clamp(Math.floor((y - r) / EC), 0, ECN - 1), r1 = clamp(Math.floor((y + r) / EC), 0, ECN - 1);
      for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
        for (let i = this.gridV[cy * ECN + cx]; i >= 0; i = this.nextV[i]) { const v = this.vehs[i]; if (Math.abs(v.x - x) < r && Math.abs(v.y - y) < r) out.push(v); }
      }
      return out.length;
    }
    nearP(x, y, r, out) {
      out.length = 0;
      const c0 = clamp(Math.floor((x - r) / EC), 0, ECN - 1), c1 = clamp(Math.floor((x + r) / EC), 0, ECN - 1);
      const r0 = clamp(Math.floor((y - r) / EC), 0, ECN - 1), r1 = clamp(Math.floor((y + r) / EC), 0, ECN - 1);
      for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
        for (let i = this.gridP[cy * ECN + cx]; i >= 0; i = this.nextP[i]) { const p = this.peds[i]; if (Math.abs(p.x - x) < r && Math.abs(p.y - y) < r) out.push(p); }
      }
      return out.length;
    }

    // ---------------------------------------------------------------- vehicle physics
    vehPhys(v, dt) {
      const T = v.T, k = v.ctl, C = this.city;
      if (v.engineOffT > 0 || v.empT > 0) { v.engineOffT -= dt; v.empT -= dt; k.gas = 0; k.nitro = false; if (Math.random() < 0.2) this.parts.add(v.x, v.y, rand(-20, 20), rand(-20, 20), 0.3, '#7ff0ff', 3); }
      if (v.hp <= 0 && v.burnT <= 0) { k.gas = 0; k.nitro = false; }
      const air = v.z > 0;
      const s = air ? S_ROAD : C.surfAt(v.x, v.y);
      let maxV = T.maxV, grip = T.grip, accel = T.acc;
      if (!air && !T.hover) {
        if (s === S_GRASS) { maxV *= 0.72; grip *= 0.72; } else if (s === S_SAND) { maxV *= 0.58; grip *= 0.55; accel *= 0.7; }
        if (this.rainA > 0.5) grip *= 0.84;
      }
      if (v.hp < v.maxHp * 0.25) maxV *= 0.8;
      if (k.nitro && T.nitro && v.nitro > 0.02 && !air) { v.nitroOn = true; v.nitro -= dt * 0.4; maxV *= 1.32; accel *= 1.9; }
      else { v.nitroOn = false; if (T.nitro) v.nitro = Math.min(1, v.nitro + dt * 0.06); }
      const ca = Math.cos(v.ang), sa = Math.sin(v.ang);
      let fwd = v.vx * ca + v.vy * sa, lat = -v.vx * sa + v.vy * ca;
      const rate = T.turn * clamp(Math.abs(fwd) / 140, 0, 1) * (k.hb ? 1.4 : 1) * (fwd < -5 ? -1 : 1) * (air ? 0.2 : 1);
      v.spin *= Math.exp(-4 * dt);
      v.ang += (k.steer * rate + v.spin) * dt;
      if (!air) {
        if (k.gas > 0 && fwd < maxV) fwd += accel * k.gas * dt * (1 - 0.45 * clamp(fwd / maxV, 0, 1));
        if (k.brake > 0) { if (fwd > 30) fwd -= 1000 * k.brake * dt; else if (fwd > -maxV * 0.38) fwd -= accel * 0.65 * k.brake * dt; }
        if (fwd > maxV) fwd = lerp(fwd, maxV, 1 - Math.exp(-2 * dt));
        fwd *= Math.exp(-(k.gas || k.brake ? 0.12 : 0.65) * dt);
        if (k.hb) { fwd *= Math.exp(-0.8 * dt); lat *= Math.exp(-grip * 0.14 * dt); }
        else lat *= Math.exp(-grip * (T.hover ? 0.5 : 1) * dt);
        if (s === S_WATER && !T.hover) { fwd *= Math.exp(-3 * dt); lat *= Math.exp(-3 * dt); }
      }
      const c2 = Math.cos(v.ang), s2 = Math.sin(v.ang);
      v.vx = c2 * fwd - s2 * lat; v.vy = s2 * fwd + c2 * lat;
      v.x += v.vx * dt; v.y += v.vy * dt;
      v.latV = lat; v.fwdV = fwd;
      // airtime
      if (v.z > 0 || v.vz > 0) {
        v.vz -= 880 * dt; v.z += v.vz * dt; v.airT += dt;
        if (v.z <= 0) { v.z = 0; v.vz = 0; this.land(v); }
      }
      // water
      if (!air && s === S_WATER && !T.hover) {
        v.sinkT += dt;
        if (Math.random() < 0.5) this.parts.add(v.x + rand(-15, 15), v.y + rand(-15, 15), rand(-40, 40), rand(-40, 40), 0.5, 'rgba(220,240,255,0.8)', 5);
        if (v.sinkT > 1.1) this.sinkVeh(v);
      } else v.sinkT = 0;
      if (v.x < 40) { v.x = 40; v.vx = Math.abs(v.vx); } if (v.y < 40) { v.y = 40; v.vy = Math.abs(v.vy); }
      if (v.x > WORLD - 40) { v.x = WORLD - 40; v.vx = -Math.abs(v.vx); } if (v.y > WORLD - 40) { v.y = WORLD - 40; v.vy = -Math.abs(v.vy); }
      this.vehStatic(v);
    }
    vehStatic(v) {
      const C = this.city, o = this.col, ca = Math.cos(v.ang), sa = Math.sin(v.ang), off = v.hl - v.cr;
      for (let k = -1; k <= 1; k += 2) {
        if (off < 2 && k > 0) break;
        const cx = v.x + ca * off * k, cy = v.y + sa * off * k;
        if (!C.collide(cx, cy, v.cr, v.z, o)) continue;
        v.x += o.px - cx; v.y += o.py - cy;
        const vn = v.vx * o.nx + v.vy * o.ny;
        if (vn < 0) {
          v.vx -= 1.3 * vn * o.nx; v.vy -= 1.3 * vn * o.ny;
          v.vx *= 0.92; v.vy *= 0.92;
          const cross = (cx - v.x) * o.ny - (cy - v.y) * o.nx;
          v.spin += clamp(cross * vn * 0.0006, -4, 4);
          if (vn < -150) this.crash(v, -vn, cx - o.nx * v.cr, cy - o.ny * v.cr, null);
        }
      }
    }
    // impact on a vehicle: damage, sparks, sound, rumble
    crash(v, imp, x, y, other) {
      const dmg = (imp - 140) * 0.09 / Math.sqrt(v.T.mass);
      this.damage(v, dmg, other && other.driver && other.driver.isPlayer ? other.driver : null);
      this.parts.burst(x, y, Math.min(8, 2 + imp / 120 | 0), imp > 400 ? '#ffd060' : '#ddd', 140, 0.35, 3);
      const pl = v.driver && v.driver.isPlayer ? v.driver : null;
      if (pl || (other && other.hasPlayer())) {
        const near = this.nearestPlayerDist(x, y);
        if (near < 700) { if (imp > 380) Sound.thud(); else Sound.hit(Math.min(1, imp / 600)); }
      }
      if (pl) { this.env.rumble(pl.i, Math.min(1, imp / 500), 0.4, 140); if (imp > 420) { this.shakeP(pl, Math.min(10, imp / 80)); if (Math.random() < 0.5) this.chat(pl.team, 'crash'); this.clout(pl, 60, '', 0); } }
    }
    damage(v, dmg, by) {
      if (dmg <= 0 || v.hp <= -999) return;
      const was = v.hp;
      v.hp -= dmg;
      if (by) v.lastHitBy = by;
      if (v.hp <= 0 && was > 0) { v.burnT = 2.6; v.hp = 0; }
      if (v.T.cop && by && was > 0) this.crime(by, v.hp <= 0 ? 0.8 : 0.15, v.x, v.y, true);
    }
    land(v) {
      const pl = v.driver && v.driver.isPlayer ? v.driver : null;
      if (v.airT > 0.3) { this.smoke.burst(v.x, v.y, 6, 'rgba(200,190,170,0.6)', 80, 0.5, 14, 1); if (pl || this.nearestPlayerDist(v.x, v.y) < 500) Sound.thud(); }
      if (pl) {
        this.env.rumble(pl.i, 0.5, 0.4, 160);
        const s = this.city.surfAt(v.x, v.y);
        if (v.airT > 0.45 && s !== S_WATER) {
          const amt = Math.round(v.airT * v.airT * 900);
          this.clout(pl, amt, `AIRTIME ${v.airT.toFixed(1)}s`, 1, 'jump');
          if (v.stuntRamp != null && v.airT > 0.7) this.stuntDone(pl, v.stuntRamp);
        }
      }
      v.airT = 0; v.stuntRamp = null;
    }
    sinkVeh(v) {
      this.parts.burst(v.x, v.y, 18, 'rgba(220,240,255,0.9)', 160, 0.7, 6);
      if (this.nearestPlayerDist(v.x, v.y) < 800) Sound.noiseHit(0.5, 600, 0.4, 'lowpass');
      for (const who of [v.driver, v.pass]) if (who && who.isPlayer) this.ejectPlayer(who, true);
      v.driver = v.pass = null; v.dead = true;
    }
    // ramps launch cars into the air
    ramps(v) {
      if (v.z > 0) return;
      for (const r of this.city.ramps) {
        const dx = v.x - r.x, dy = v.y - r.y;
        if (dx * dx + dy * dy > 4000) continue;
        const a = dx * r.dx + dy * r.dy, b = -dx * r.dy + dy * r.dx;
        if (Math.abs(a) > r.l / 2 || Math.abs(b) > r.w / 2) continue;
        const sp = v.vx * r.dx + v.vy * r.dy;
        if (sp < 140) continue;
        v.vz = 150 + sp * 0.44; v.z = 1; v.airT = 0; v.stuntRamp = r.stunt;
        if (v.hasPlayer()) Sound.whoosh();
      }
    }
    // car-to-car collisions (pairs from the grid) and near misses
    vehPairs() {
      const V = this.vehs, out = this.tmpA;
      for (let i = 0; i < V.length; i++) {
        const a = V[i];
        if (a.dead) continue;
        this.nearV(a.x, a.y, 90, out);
        for (let n = 0; n < out.length; n++) {
          const b = out[n];
          if (b.idx <= a.idx || b.dead) continue;
          if (a.mode === 'lane' && b.mode === 'lane') continue;
          if (Math.abs(a.z - b.z) > 18) continue;
          this.pair(a, b);
        }
      }
    }
    pair(a, b) {
      const ca = Math.cos(a.ang), sa = Math.sin(a.ang), cb = Math.cos(b.ang), sb = Math.sin(b.ang);
      const oa = a.hl - a.cr, ob = b.hl - b.cr;
      let best = 1e9, bax = 0, bay = 0, bbx = 0, bby = 0;
      for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) {
        const ax = a.x + ca * oa * i, ay = a.y + sa * oa * i, bx = b.x + cb * ob * j, by = b.y + sb * ob * j;
        const d = Math.hypot(bx - ax, by - ay) - a.cr - b.cr;
        if (d < best) { best = d; bax = ax; bay = ay; bbx = bx; bby = by; }
      }
      if (best >= 0) {
        // near miss: a player car slipping past fast
        if (best < 14) for (const [p, o] of [[a, b], [b, a]]) {
          const pl = p.driver && p.driver.isPlayer ? p.driver : null;
          if (!pl || p.nearCd > 0 || o.mode === 'park' || o.hp <= 0) continue;
          const rv = Math.hypot(p.vx - o.vx, p.vy - o.vy);
          if (rv > 300 && p.speed > 300) { p.nearCd = 1.1; this.clout(pl, 220 + Math.round(rv / 4), 'NEAR MISS', 1, 'near'); }
        }
        return;
      }
      for (const v of [a, b]) if (v.mode === 'lane' || v.mode === 'park') this.toFree(v);
      let nx = bbx - bax, ny = bby - bay; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
      const ov = -best, ma = a.T.mass * (a.mode === 'wreck' ? 1.5 : 1), mb = b.T.mass * (b.mode === 'wreck' ? 1.5 : 1), mt = ma + mb;
      a.x -= nx * ov * mb / mt; a.y -= ny * ov * mb / mt; b.x += nx * ov * ma / mt; b.y += ny * ov * ma / mt;
      const rv = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rv > 0) {
        const imp = 1.35 * rv / mt;
        a.vx -= imp * mb * nx; a.vy -= imp * mb * ny; b.vx += imp * ma * nx; b.vy += imp * ma * ny;
        const crA = (bax - a.x) * ny - (bay - a.y) * nx, crB = (bbx - b.x) * ny - (bby - b.y) * nx;
        a.spin -= clamp(crA * imp * mb * 0.0009, -5, 5); b.spin += clamp(crB * imp * ma * 0.0009, -5, 5);
        if (rv > 130) {
          const x = (bax + bbx) / 2, y = (bay + bby) / 2;
          this.crash(a, rv * mb / mt * 2, x, y, b); this.crash(b, rv * ma / mt * 2, x, y, a);
          for (const [p, o] of [[a, b], [b, a]]) {
            const pl = p.driver && p.driver.isPlayer ? p.driver : null;
            if (pl && o.T.cop && o.driver && rv > 200) { this.crime(pl, 0.25, x, y, true); }
            if (pl && !o.T.cop && o.driver && !o.driver.isPlayer && rv > 250) this.crime(pl, 0.1, x, y, false);
            if (o.ai === 'traffic' && o.driver && !o.driver.isPlayer && rv > 150) o.honkT = 0.5;
          }
        }
      }
    }
    toFree(v) {
      if (v.mode === 'lane') { const L = v.lane; v.vx = Math.cos(v.ang) * v.v; v.vy = Math.sin(v.ang) * v.v; void L; }
      v.mode = v.hp <= 0 ? 'wreck' : 'free'; v.recoverT = 2.5 + Math.random() * 2; v.ctl.gas = 0; v.ctl.brake = 0; v.ctl.steer = 0; v.ctl.hb = false;
    }

    // ---------------------------------------------------------------- traffic AI
    laneStep(v, dt) {
      const L = v.lane;
      let vt = (L.fast ? 340 : 255) * v.cruise / 260;
      if (v.empT > 0 || v.engineOffT > 0) { v.empT -= dt; v.engineOffT -= dt; vt = 0; }
      if (!L.inJ) {
        const rem = L.len - L.s;
        if (L.B.light && rem < 140) {
          const st = this.lightState(L.B, L.d % 2 === 1);
          if (st === 2 || (st === 1 && rem > 50)) vt = Math.min(vt, Math.sqrt(2 * 520 * Math.max(0, rem - 10)));
        }
      }
      // look ahead for cars and people in our lane
      const fx = Math.cos(v.ang), fy = Math.sin(v.ang), look = 70 + v.v * 0.45;
      const out = this.tmpB;
      this.nearV(v.x + fx * look * 0.5, v.y + fy * look * 0.5, look * 0.5 + 30, out);
      let gap = 1e9;
      for (let i = 0; i < out.length; i++) {
        const o = out[i]; if (o === v || o.dead) continue;
        const dx = o.x - v.x, dy = o.y - v.y, al = dx * fx + dy * fy;
        if (al <= 0 || al > look) continue;
        const lt = Math.abs(-dx * fy + dy * fx);
        if (lt > v.hw + o.hw + 4) continue;
        const g = al - v.hl - o.hl;
        if (g < gap) gap = g;
      }
      this.nearP(v.x + fx * 50, v.y + fy * 50, 60, out);
      for (let i = 0; i < out.length; i++) {
        const o = out[i]; if (o.hidden || o.state === 'fade') continue;
        const dx = o.x - v.x, dy = o.y - v.y, al = dx * fx + dy * fy;
        if (al <= 0 || al > 90) continue;
        if (Math.abs(-dx * fy + dy * fx) > v.hw + 8) continue;
        const g = al - v.hl - 8; if (g < gap) gap = g;
        if (o.pl && v.honkT <= 0 && Math.random() < 0.02) v.honkT = 0.4;
      }
      if (gap < 1e8) vt = Math.min(vt, Math.max(0, (gap - 8) * 3));
      if (L.inJ && v.blockT > 2.5) vt = Math.max(vt, 60); // never deadlock inside a junction
      v.v = vt > v.v ? Math.min(vt, v.v + 280 * dt) : Math.max(vt, v.v - 900 * dt);
      if (v.v < 5 && vt < 5) v.blockT += dt; else v.blockT = Math.max(0, v.blockT - dt);
      // move
      if (!L.inJ) {
        L.s += v.v * dt;
        if (L.s >= L.len) { const over = L.s - L.len; this.planTurn(v); L.u = over / L.jl; }
        else { v.x = L.sx + L.dx * L.s; v.y = L.sy + L.dy * L.s; v.ang = Math.atan2(L.dy, L.dx); }
      }
      if (L.inJ) {
        L.u += v.v * dt / L.jl;
        if (L.u >= 1) {
          const over = (L.u - 1) * L.jl;
          if (!this.laneOn(v, L.B, L.d2, L.off2, over)) { this.toFree(v); return; }
        } else {
          const u = L.u, iu = 1 - u;
          v.x = iu * iu * L.ex + 2 * iu * u * L.cx + u * u * L.fx; v.y = iu * iu * L.ey + 2 * iu * u * L.cy + u * u * L.fy;
          const tx = 2 * iu * (L.cx - L.ex) + 2 * u * (L.fx - L.cx), ty = 2 * iu * (L.cy - L.ey) + 2 * u * (L.fy - L.cy);
          v.ang = Math.atan2(ty, tx);
        }
      }
      v.vx = Math.cos(v.ang) * v.v; v.vy = Math.sin(v.ang) * v.v;
      if (v.honkT > 0) { v.honkT -= dt; if (v.honkT <= 0 && this.nearestPlayerDist(v.x, v.y) < 400) this.horn(0.05); }
    }
    // a traffic car knocked off its lane tries to get back on
    recover(v, dt) {
      const k = v.ctl;
      v.recoverT -= dt;
      k.gas = 0; k.brake = 0; k.steer = 0; k.hb = false; k.nitro = false;
      if (v.recoverT > 0 || v.hp <= v.maxHp * 0.15) { k.brake = v.speed > 10 ? 0.6 : 0; return; }
      const e = this.city.edgeAt(v.x, v.y);
      if (!e) { k.brake = 0.5; v.recoverT = 1; return; }
      // which way along the road are we facing?
      const ax = e.h ? 1 : 0, ay = e.h ? 0 : 1, dot = Math.cos(v.ang) * ax + Math.sin(v.ang) * ay;
      const d = e.h ? (dot >= 0 ? 1 : 3) : (dot >= 0 ? 2 : 0);
      const dx = DIRS[d][0], dy = DIRS[d][1], nx = -dy, ny = dx;
      const cx = e.h ? v.x : (e.x0 + e.x1) / 2, cy = e.h ? (e.y0 + e.y1) / 2 : v.y;
      const tx = cx + dx * 60 + nx * 48, ty = cy + dy * 60 + ny * 48;
      const want = Math.atan2(ty - v.y, tx - v.x), diff = angDiff(v.ang, want);
      k.steer = clamp(diff * 2, -1, 1); k.gas = Math.abs(diff) < 1.4 ? 0.45 : 0.15;
      const lat = (v.x - cx) * nx + (v.y - cy) * ny;
      const angOk = Math.abs(angDiff(v.ang, Math.atan2(dy, dx))) < 0.25;
      if (angOk && Math.abs(lat - 48) < 14) {
        const A = this.city.nodes[d === 1 || d === 2 ? e.a : e.b];
        const s = (v.x - (A.x + dx * RH)) * dx + (v.y - (A.y + dy * RH)) * dy;
        if (s > 0 && s < BP - 2 * RH - 20) { v.v = Math.max(0, v.fwd); this.laneOn(v, A, d, 48, s); v.mode = 'lane'; }
      }
      v.stuckT = v.speed < 15 ? v.stuckT + dt : 0;
      if (v.stuckT > 3) { v.recoverT = 1.5; v.stuckT = 0; k.brake = 1; }
    }
    // generic "drive towards a point" for HALO, racers and couriers
    driveTo(v, tx, ty, want, dt) {
      const k = v.ctl;
      const dx = tx - v.x, dy = ty - v.y, dist = Math.hypot(dx, dy);
      const wa = Math.atan2(dy, dx), diff = angDiff(v.ang, wa), sp = v.speed;
      k.hb = false; k.nitro = false;
      if (v.revT > 0) { v.revT -= dt; k.gas = 0; k.brake = 1; k.steer = -Math.sign(diff || 1); return; }
      k.steer = clamp(diff * 2.4, -1, 1);
      k.gas = Math.abs(diff) > 1.8 ? 0.4 : 1; k.brake = 0;
      if (sp > want) { k.gas = 0; if (sp > want + 80) k.brake = 0.4; }
      if (Math.abs(diff) > 1.2 && sp > 260) { k.gas = 0; k.brake = 0.5; }
      if (Math.abs(diff) > 0.7 && Math.abs(diff) < 1.5 && sp > 300 && v.T.grip > 8) k.hb = Math.random() < 0.3;
      if (dist < 40) k.gas = 0;
      if (sp < 30 && k.gas > 0 && v.engineOffT <= 0 && v.empT <= 0) v.stuckT += dt; else v.stuckT = Math.max(0, v.stuckT - dt);
      if (v.stuckT > 0.9) { v.stuckT = 0; v.revT = 0.8; }
    }

    // ---------------------------------------------------------------- pedestrians
    ringPos(p, out) {
      const b = p.walk.b, x0 = b.x0 + 11, y0 = b.y0 + 11, w = b.x1 - b.x0 - 22, h = b.y1 - b.y0 - 22, P = 2 * (w + h);
      let s = ((p.walk.p % P) + P) % P;
      if (s < w) { out.x = x0 + s; out.y = y0; out.a = 0; }
      else if ((s -= w) < h) { out.x = x0 + w; out.y = y0 + s; out.a = Math.PI / 2; }
      else if ((s -= h) < w) { out.x = x0 + w - s; out.y = y0 + h; out.a = Math.PI; }
      else { s -= w; out.x = x0; out.y = y0 + h - s; out.a = -Math.PI / 2; }
      if (p.walk.dir < 0) out.a += Math.PI;
      return P;
    }
    ringProject(b, x, y) {
      const x0 = b.x0 + 11, y0 = b.y0 + 11, x1 = b.x1 - 11, y1 = b.y1 - 11, w = x1 - x0, h = y1 - y0;
      const cx = clamp(x, x0, x1), cy = clamp(y, y0, y1);
      const dl = cx - x0, dr = x1 - cx, dt = cy - y0, db = y1 - cy, m = Math.min(dl, dr, dt, db);
      if (m === dt) return cx - x0;
      if (m === dr) return w + (cy - y0);
      if (m === db) return w + h + (x1 - cx);
      return 2 * w + h + (y1 - cy);
    }
    pedStep(p, dt) {
      p.t += dt;
      if (p.stunT > 0) p.stunT -= dt;
      switch (p.state) {
        case 'walk': {
          if (!p.walk) { p.state = 'flee'; p.t = 0; break; }
          p.walk.p += p.walk.dir * p.speed * dt;
          const o = this.tmpPos || (this.tmpPos = { x: 0, y: 0, a: 0 });
          this.ringPos(p, o);
          p.vx = (o.x - p.x) / dt; p.vy = (o.y - p.y) / dt;
          if (Math.abs(p.vx) > 400 || Math.abs(p.vy) > 400) { p.vx = p.vy = 0; }
          p.x = o.x; p.y = o.y; p.ang = o.a; p.anim += dt * p.speed / 18;
          if (Math.random() < dt * 0.05) p.walk.dir *= -1;
          if (p.fare) { p.anim = 0; p.walk.p -= p.walk.dir * p.speed * dt; }
          break;
        }
        case 'return': {
          const o = this.tmpPos || (this.tmpPos = { x: 0, y: 0, a: 0 });
          this.ringPos(p, o);
          const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy);
          if (d < 6) { p.state = 'walk'; break; }
          p.ang = Math.atan2(dy, dx); p.vx = dx / d * 70; p.vy = dy / d * 70; this.pedMove(p, dt); p.anim += dt * 4;
          if (p.t > 8) { p.state = 'walk'; }
          break;
        }
        case 'flee': {
          const dx = p.x - p.fleeX, dy = p.y - p.fleeY, d = Math.hypot(dx, dy) || 1;
          const sp = 150;
          p.vx = lerp(p.vx, dx / d * sp, 0.1); p.vy = lerp(p.vy, dy / d * sp, 0.1);
          p.ang = Math.atan2(p.vy, p.vx); this.pedMove(p, dt); p.anim += dt * 9;
          if (p.t > 3.5) {
            const b = this.city.blockAt(p.x, p.y);
            if (b && b.walkable && p.kind === 'civ') { p.walk = { b, p: this.ringProject(b, p.x, p.y), dir: Math.random() < 0.5 ? 1 : -1 }; p.state = 'return'; p.t = 0; }
            else if (p.t > 6) { p.state = 'fade'; p.t = 0; }
          }
          break;
        }
        case 'down': {
          p.vz -= 900 * dt; p.z += p.vz * dt;
          if (p.z <= 0) { p.z = 0; p.vz = 0; p.vx *= Math.exp(-6 * dt); p.vy *= Math.exp(-6 * dt); p.spin *= Math.exp(-6 * dt); }
          p.ang += p.spin * dt; this.pedMove(p, dt);
          if (p.t > 1.5 && p.z <= 0) { p.state = 'dizzy'; p.t = 0; }
          break;
        }
        case 'dizzy': {
          p.vx = p.vy = 0;
          if (p.t > 1.6) {
            p.t = 0;
            if (p.kind === 'cop') p.state = 'chase';
            else if (p.kind === 'civ' || p.kind === 'npc') { p.state = 'flee'; p.fleeX = p.x + rand(-5, 5); p.fleeY = p.y + rand(-5, 5); }
            else p.state = 'stand';
          }
          break;
        }
        case 'fade': p.alpha -= dt * 1.5; if (p.alpha <= 0) p.dead = true; p.vx *= 0.9; p.vy *= 0.9; this.pedMove(p, dt); break;
        case 'chase': this.copFoot(p, dt); break;
        case 'stand': p.vx = p.vy = 0; break;
        case 'swim': break;
      }
    }
    pedMove(p, dt) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (this.city.collide(p.x, p.y, 7, p.z, this.col)) {
        p.x = this.col.px; p.y = this.col.py;
        const vn = p.vx * this.col.nx + p.vy * this.col.ny;
        if (vn < 0) { p.vx -= vn * this.col.nx * 1.2; p.vy -= vn * this.col.ny * 1.2; }
      }
    }
    // a person hit hard: tumble, sit up dizzy, run off
    knock(p, vx, vy, by) {
      if (p.state === 'down' || p.dead || p.hidden) return false;
      if (p.pl) return this.playerHit(p.pl, 18, vx, vy, by);
      p.state = 'down'; p.t = 0; p.vx = vx * 0.7; p.vy = vy * 0.7; p.vz = 160 + Math.hypot(vx, vy) * 0.25; p.z = 1; p.spin = rand(-12, 12);
      p.fare = false;
      if (this.nearestPlayerDist(p.x, p.y) < 600) { Sound.punch(0.5); this.parts.burst(p.x, p.y, 5, '#ffe040', 90, 0.4, 3); }
      if (by && by.isPlayer) {
        this.crime(by, p.kind === 'cop' ? 0.45 : 0.3, p.x, p.y, p.kind === 'cop');
        this.scare(p.x, p.y, 240);
        if (Math.random() < 0.3) this.chat(by.team, 'crash');
      }
      return true;
    }
    scare(x, y, r) {
      const out = this.tmpB;
      this.nearP(x, y, r, out);
      for (let i = 0; i < out.length; i++) {
        const p = out[i];
        if (p.kind !== 'civ' || p.state === 'down' || p.state === 'dizzy' || p.state === 'fade') continue;
        if (p.state !== 'flee') { p.state = 'flee'; p.t = 0; p.vx = p.vy = 0; }
        p.fleeX = x; p.fleeY = y; p.fare = false;
      }
    }
    // cars hit people
    pedCars() {
      const out = this.tmpA;
      for (const p of this.peds) {
        if (p.hidden || p.dead || p.state === 'fade' || p.z > 20) continue;
        this.nearV(p.x, p.y, 50, out);
        for (let i = 0; i < out.length; i++) {
          const v = out[i];
          if (v.z > 14) continue;
          const ca = Math.cos(v.ang), sa = Math.sin(v.ang), dx = p.x - v.x, dy = p.y - v.y;
          const al = dx * ca + dy * sa, lt = -dx * sa + dy * ca;
          if (Math.abs(al) > v.hl + 5 || Math.abs(lt) > v.hw + 5) continue;
          const sp = v.speed;
          if (sp > 95 && p.state !== 'down' && p.state !== 'dizzy') {
            const by = v.driver && v.driver.isPlayer ? v.driver : null;
            if (p.pl && v.driver === p.pl) continue;
            this.knock(p, v.vx + -sa * Math.sign(lt) * 80, v.vy + ca * Math.sign(lt) * 80, by);
            if (by) this.clout(by, 40, '', 0);
          } else if (p.state !== 'down') { // shove aside
            const push = (v.hw + 6 - Math.abs(lt)) * Math.sign(lt || 1);
            p.x += -sa * push; p.y += ca * push;
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------ players
  class Player {
    constructor(g, ep, i, team) {
      this.g = g; this.ep = ep; this.i = i; this.team = team; this.isPlayer = true;
      this.name = i ? 'Kit' : 'Juno'; this.col = ep.color || P_COLORS[i]; this.look = i ? LOOK_KIT : LOOK_JUNO;
      this.ped = g.addPed(this.look, 0, 0, 'player'); this.ped.pl = this; this.ped.state = 'stand';
      this.car = null; this.seat = 0;
      this.ammo = [Infinity, 36, 0, 0, 1, 1]; this.w = W_STUN;
      this.hp = 100; this.fireCd = 0; this.hackCd = 0; this.spoofCd = 0; this.stunT = 0; this.knockT = 0; this.rollT = 0; this.rollCd = 0; this.punchT = 0; this.hurtT = 9; this.exitT = 0;
      this.state = 'ok'; this.stateT = 0; this.aimA = 0; this.aimOn = false; this.cam = { x: 0, y: 0, z: 0.85, tz: 0.85 }; this.shk = 0; this.shx = 0; this.shy = 0;
      this.bans = []; this.phone = false; this.boxT = 0; this.hackTgt = null; this.radioT = 0; this.zap = null; this.role = null; this.drift = 0; this.wheelie = 0; this.lastShop = 0; this.helpT = 0;
    }
    get ctl() { return this.ep.dev.ctl; }
    get x() { return this.car ? this.car.x : this.ped.x; }
    get y() { return this.car ? this.car.y : this.ped.y; }
    get vx() { return this.car ? this.car.vx : this.ped.vx; }
    get vy() { return this.car ? this.car.vy : this.ped.vy; }
    get active() { return this.state === 'ok'; }
  }
  const fmtK = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1000 ? (n / 1000).toFixed(n >= 1e5 ? 0 : 1) + 'k' : String(Math.round(n)));
  const fmtCash = (n) => '$' + Math.round(n).toLocaleString('en-US');

  function loadSave() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch (e) { s = {}; }
    return Object.assign({ cash: 500, mission: 0, shards: [], jumps: [], races: [], hover: false, radio: 0, best: 0, deliveries: 0, fares: 0 }, s);
  }

  Object.assign(Game.prototype, {
    writeSave() {
      const s = this.save;
      if (this.mode === 'Story' || this.mode === 'Free Roam') s.cash = Math.max(0, Math.round(this.teams[0].cash));
      s.radio = this.radioIdx;
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (e) { /* storage is optional */ }
    },
    nearestPlayerDist(x, y) { let d = 1e9; for (const p of this.players) { const q = Math.hypot(p.x - x, p.y - y); if (q < d) d = q; } return d; },
    nearestPlayer(x, y, team) {
      let best = null, d = 1e9;
      for (const p of this.players) { if (team && p.team !== team) continue; if (!p.active) continue; const q = Math.hypot(p.x - x, p.y - y); if (q < d) { d = q; best = p; } }
      return best;
    },
    inView(x, y, m) {
      const R = this.viewRects; if (!R) return false;
      for (let i = 0; i < R.length; i++) { const r = R[i]; if (x > r.x0 - m && x < r.x1 + m && y > r.y0 - m && y < r.y1 + m) return true; }
      return false;
    },
    shakeP(pl, m) { pl.shk = Math.max(pl.shk, m); },
    ban(pl, str, col, t, size) {
      const L = pl ? [pl] : this.players;
      for (const p of L) { p.bans.unshift({ str, col: col || '#fff', t: t || 1.6, max: t || 1.6, size: size || 34 }); if (p.bans.length > 3) p.bans.length = 3; }
    },
    say(who, textStr, t) { this.msgs.push({ who, text: textStr, t: t || 5.5 }); },
    horn(v) { Sound.tone(392, 'square', v || 0.07, 0.22); Sound.tone(330, 'square', (v || 0.07) * 0.8, 0.22); },

    // ---------------------------------------------------------------- start positions
    placeStart() {
      const C = this.city, S = C.spots;
      const at = this.mode === 'Free Roam' ? { x: C.spots.plazaCar.x + 160, y: C.spots.plazaCar.y } : S.lux;
      this.players.forEach((p, i) => { p.ped.x = at.x + 100 + i * 40; p.ped.y = at.y + 20; p.ped.ang = -Math.PI / 2; });
      if (this.mode !== 'Heat Run') {
        const e = C.edgeAt(at.x, at.y + 80) || C.edgeAt(at.x, at.y + 60);
        const v = this.addVeh(this.mode === 'Story' ? 'compact' : 'muscle', null, at.x + 40, at.y + 92, 0);
        v.mode = 'park'; v.npc = false; void e;
        if (this.players.length > 1) { const v2 = this.addVeh(this.mode === 'Clout Battle' ? 'super' : 'bike', null, at.x - 50, at.y + 92, 0); v2.mode = 'park'; }
        if (this.save.hover && S.luxGarage) { const h = this.addVeh('hover', null, S.luxGarage.x, S.luxGarage.y, Math.PI); h.mode = 'park'; h.keep = true; }
      }
      for (const p of this.players) { p.cam.x = p.x; p.cam.y = p.y; }
    },

    // ---------------------------------------------------------------- main update
    update(dt) {
      const t0 = performance.now();
      if (this.over) { this.parts.update(dt); this.smoke.update(dt); return; }
      this.t += dt; this.frame++;
      if (this.opts.time === 'Cycle' || !this.opts.time) this.tod = (this.tod + dt * 24 / 480) % 24;
      if (this.opts.weather === 'Random' || !this.opts.weather) { this.rainT -= dt; if (this.rainT <= 0) { this.rain = !this.rain; this.rainT = this.rain ? rand(60, 120) : rand(120, 240); } }
      this.rainA = approach(this.rainA, this.rain ? 1 : 0, dt * 0.2);
      this.compact(this.vehs); this.compact(this.peds); this.buildGrid();
      for (const p of this.players) this.playerUpdate(p, dt);
      for (let i = 0; i < this.vehs.length; i++) this.vehUpdate(this.vehs[i], dt);
      this.buildGrid();
      this.vehPairs();
      this.pedCars();
      for (let i = 0; i < this.peds.length; i++) { const p = this.peds[i]; if (!p.pl && !p.hidden && !p.dead) this.pedStep(p, dt); }
      for (const p of this.players) this.playerPost(p, dt);
      this.bullets(dt); this.throwUpdate(dt); this.boomUpdate(dt);
      this.heatUpdate(dt); this.dispatch(dt); this.droneUpdate(dt); this.gunshipUpdate(dt); this.roadblockUpdate(dt);
      this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 0.25; this.populate(); }
      this.missionUpdate(dt);
      this.streamUpdate(dt);
      this.soundUpdate(dt);
      this.camUpdate(dt);
      this.parts.update(dt); this.smoke.update(dt);
      if (this.msg) { this.msg.t -= dt; if (this.msg.t <= 0) this.msg = null; }
      if (!this.msg && this.msgs.length) { this.msg = this.msgs.shift(); Sound.tone(1320, 'sine', 0.06, 0.08); Sound.tone(1760, 'sine', 0.06, 0.1, null, 0.1); }
      this.jsU = performance.now() - t0;
    },
    compact(a) { let j = 0; for (let i = 0; i < a.length; i++) { const e = a[i]; if (!e.dead) a[j++] = e; else if (e.spot) e.spot.used = null; } a.length = j; },

    vehUpdate(v, dt) {
      if (v.dead) return;
      if (v.nearCd > 0) v.nearCd -= dt;
      if (v.mode === 'lane') { this.laneStep(v, dt); this.vehFx(v, dt); return; }
      const drv = v.driver;
      if (drv && !drv.isPlayer) {
        if (v.ai === 'traffic') this.recover(v, dt);
        else if (v.ai === 'cop') this.copDrive(v, dt);
        else if (v.ai === 'racer') this.racerDrive(v, dt);
        else if (v.ai === 'courier') this.courierDrive(v, dt);
        else if (v.ai === 'leave') { if (!v.goal) v.goal = this.city.nearestNode(v.x + rand(-1500, 1500), v.y + rand(-1500, 1500)); this.driveTo(v, v.goal.x, v.goal.y, 300, dt); if (Math.hypot(v.goal.x - v.x, v.goal.y - v.y) < 80) v.goal = null; }
      } else if (!drv) { const k = v.ctl; k.gas = 0; k.steer = 0; k.nitro = false; k.hb = false; k.brake = v.speed > 5 ? 0.3 : 0; }
      if (v.mode === 'park' && v.speed < 1 && !drv) { this.vehFx(v, dt); return; }
      if (v.mode === 'park' && (drv || v.speed > 1)) v.mode = v.hp <= 0 ? 'wreck' : 'free';
      this.vehPhys(v, dt);
      this.ramps(v);
      this.rbCollide(v);
      this.vehFx(v, dt);
    },
    // smoke, fire and the cartoon explosion
    vehFx(v, dt) {
      if (v.mode === 'wreck' && v.burnT <= 0) { v.wreckT += dt; if (Math.random() < dt * 2) this.smoke.add(v.x, v.y, rand(-10, 10), rand(-30, -10), 1.4, 'rgba(60,60,60,0.5)', 10, 1, 14); return; }
      const f = v.hp / v.maxHp;
      if (f < 0.5 && Math.random() < (f < 0.25 ? 0.5 : 0.25) * (this.q + 1) / 4) {
        const ca = Math.cos(v.ang), sa = Math.sin(v.ang);
        this.smoke.add(v.x + ca * v.hl * 0.6, v.y + sa * v.hl * 0.6, rand(-15, 15) - v.vx * 0.2, rand(-35, -10) - v.vy * 0.2, 1.1, f < 0.25 ? 'rgba(40,40,40,0.55)' : 'rgba(170,170,170,0.45)', 8, 1, 16);
      }
      if (v.burnT > 0) {
        v.burnT -= dt;
        if (Math.random() < 0.7) this.smoke.add(v.x + rand(-8, 8), v.y + rand(-8, 8), rand(-20, 20), rand(-50, -20), 0.6, 'rgba(255,140,40,0.85)', 9, 2, 10);
        if (v.burnT <= 0) this.explodeVeh(v);
      }
      if (v.alarmT > 0) v.alarmT -= dt;
    },
    explodeVeh(v) {
      v.hp = -1e4; v.mode = 'wreck'; v.burnT = 0; v.vz = 220; v.z = 1; v.spin += rand(-4, 4);
      const by = v.lastHitBy;
      this.boom(v.x, v.y, 120, 60, by, v);
      for (const who of [v.driver, v.pass]) if (who && who.isPlayer) { this.ejectPlayer(who, false); this.playerHit(who, 35, rand(-200, 200), rand(-200, 200), null); }
      if (v.driver && !v.driver.isPlayer) { const p = this.addPed(LOOKS[randi(0, NCIV - 1)], v.x + 20, v.y, v.T.cop ? 'cop' : 'civ'); if (v.T.cop) p.look = LOOK_COP; this.knock(p, rand(-200, 200), rand(-200, 200), null); }
      v.driver = null; v.pass = null; v.siren = false; v.ai = null;
      if (by && by.isPlayer) { this.clout(by, v.T.cop ? 1500 : 700, v.T.cop ? 'HALO WRECKED' : 'KABOOM', 1, 'boom'); }
    },
    boom(x, y, r, dmg, by, src) {
      this.booms.push({ x, y, t: 0, r });
      const q = this.q;
      for (let k = 0; k < 6 + q * 3; k++) { const a = Math.random() * TAU, s = rand(20, 130); this.smoke.add(x, y, Math.cos(a) * s, Math.sin(a) * s, rand(0.5, 1), pick(['rgba(255,200,60,0.95)', 'rgba(255,120,30,0.9)', 'rgba(255,240,180,0.9)']), rand(12, 20), 2, 20); }
      for (let k = 0; k < 4 + q * 2; k++) { const a = Math.random() * TAU, s = rand(20, 80); this.smoke.add(x, y, Math.cos(a) * s, Math.sin(a) * s, rand(1.2, 2), 'rgba(50,50,50,0.6)', rand(14, 22), 1, 18); }
      this.parts.burst(x, y, 10 + q * 3, ['#ffd060', '#fff', '#ff8030'][randi(0, 2)], 320, 0.6, 4);
      const nd = this.nearestPlayerDist(x, y);
      if (nd < 1200) { Sound.explode(clamp(1.2 - nd / 1000, 0.3, 1)); for (const p of this.players) { const d = Math.hypot(p.x - x, p.y - y); if (d < 700) { this.shakeP(p, 12 * (1 - d / 700)); this.env.rumble(p.i, 0.9 * (1 - d / 700), 0.7, 300); } } }
      this.city.decal(x, y, (g) => { g.fillStyle = 'rgba(20,16,12,0.35)'; g.beginPath(); g.arc(x, y, r * 0.45, 0, TAU); g.fill(); g.fillStyle = 'rgba(20,16,12,0.3)'; g.beginPath(); g.arc(x + 8, y - 6, r * 0.28, 0, TAU); g.fill(); });
      const out = this.tmpB;
      this.nearV(x, y, r + 40, out);
      for (let i = 0; i < out.length; i++) {
        const v = out[i]; if (v === src || v.dead) continue;
        const d = Math.hypot(v.x - x, v.y - y); if (d > r + v.hl) continue;
        const f = 1 - clamp(d / (r + v.hl), 0, 1);
        if (v.mode === 'lane' || v.mode === 'park') this.toFree(v);
        const nx = (v.x - x) / (d || 1), ny = (v.y - y) / (d || 1);
        v.vx += nx * 500 * f / v.T.mass; v.vy += ny * 500 * f / v.T.mass; v.spin += rand(-5, 5) * f;
        if (v.T.mass < 2) { v.vz = Math.max(v.vz, 260 * f); v.z = Math.max(v.z, 1); }
        this.damage(v, dmg * f * 1.6, by);
      }
      this.nearP(x, y, r + 30, out);
      for (let i = 0; i < out.length; i++) {
        const p = out[i]; if (p.hidden) continue;
        const d = Math.hypot(p.x - x, p.y - y); if (d > r + 20) continue;
        const nx = (p.x - x) / (d || 1), ny = (p.y - y) / (d || 1);
        if (p.pl) this.playerHit(p.pl, 45 * (1 - d / (r + 20)), nx * 400, ny * 400, by);
        else this.knock(p, nx * 400, ny * 400, by);
      }
      for (const dr of this.drones) if (Math.hypot(dr.x - x, dr.y - y) < r) { dr.hp -= dmg; dr.lastBy = by; }
      if (this.gunship && Math.hypot(this.gunship.x - x, this.gunship.y - y) < r + 60 && this.gunship.h < 180) this.hurtGunship(dmg * 2, by);
      this.scare(x, y, 500);
      if (by && by.isPlayer) this.crime(by, 0.3, x, y, false);
    },

    // ---------------------------------------------------------------- player control
    playerUpdate(p, dt) {
      const c = p.ctl;
      for (const b of p.bans) b.t -= dt;
      while (p.bans.length && p.bans[p.bans.length - 1].t <= 0) p.bans.pop();
      if (p.shk > 0) { p.shk = Math.max(0, p.shk - dt * 20); p.shx = rand(-1, 1) * p.shk; p.shy = rand(-1, 1) * p.shk; } else { p.shx = p.shy = 0; }
      p.fireCd -= dt; p.hackCd -= dt; p.spoofCd -= dt; p.hurtT += dt; p.exitT -= dt; p.radioT -= dt; p.rollCd -= dt; p.helpT += dt;
      if (p.zap) { p.zap.t -= dt; if (p.zap.t <= 0) p.zap = null; }
      if (p.state !== 'ok') {
        p.stateT -= dt; p.ped.vx *= 0.9; p.ped.vy *= 0.9;
        if (p.stateT <= 0) this.respawn(p);
        return;
      }
      if (p.hurtT > 5 && p.hp < 100) p.hp = Math.min(100, p.hp + dt * 4);
      if (this.dpad(p, 'UP') || c.pressed.SELECT) { p.phone = !p.phone; Sound.blip(p.phone); }
      if (p.role === 'cop' && this.mode !== 'Heat Run') p.role = null;
      this.hackFind(p);
      if (c.pressed.L1) this.hack(p);
      if (p.car) this.carCtl(p, dt); else this.footCtl(p, dt);
      if (c.pressed.R1) this.nextWeapon(p);
    },
    // D-pad functions only on real pads (keyboard arrows/WASD are the D-pad too); keyboard: Tab/Backspace = phone
    dpad(p, b) { const d = p.ep.dev; return d.type !== 'kb' && !!d.ctl.pressed[b]; },
    nextWeapon(p) {
      for (let k = 1; k <= WEAPONS.length; k++) { const w = (p.w + k) % WEAPONS.length; if (p.ammo[w] > 0) { p.w = w; break; } }
      Sound.blip(true);
      this.ban(p, WEAPONS[p.w].name.toUpperCase() + (p.w ? '  ' + p.ammo[p.w] : ''), WEAPONS[p.w].col || '#fff', 0.9, 26);
    },
    footCtl(p, dt) {
      const c = p.ctl, ped = p.ped, C = this.city;
      ped.hidden = false;
      const swim = C.surfAt(ped.x, ped.y) === S_WATER;
      if (p.knockT > 0) { p.knockT -= dt; ped.vz -= 900 * dt; ped.z = Math.max(0, ped.z + ped.vz * dt); if (ped.z <= 0) ped.vz = 0; ped.vx *= Math.exp(-4 * dt); ped.vy *= Math.exp(-4 * dt); ped.ang += ped.spin * dt; ped.spin *= 0.95; this.pedMove(ped, dt); ped.state = p.knockT > 0.4 ? 'down' : 'dizzy'; return; }
      if (p.stunT > 0) { p.stunT -= dt; ped.vx *= 0.8; ped.vy *= 0.8; ped.state = 'dizzy'; this.pedMove(ped, dt); return; }
      ped.state = swim ? 'swim' : 'stand';
      const mx = c.mx, my = c.my, mag = Math.min(1, Math.hypot(mx, my));
      let sp = swim ? 70 : c.held.A ? 225 : 135;
      if (p.rollT > 0) { p.rollT -= dt; sp = 340; }
      else if (c.pressed.B && !swim && p.rollCd <= 0) { p.rollT = 0.32; p.rollCd = 0.6; Sound.whoosh(); if (mag < 0.2) { ped.vx = Math.cos(ped.ang) * 340; ped.vy = Math.sin(ped.ang) * 340; } }
      if (p.rollT > 0 && mag < 0.2) { /* keep rolling */ }
      else if (mag > 0.15) { ped.vx = lerp(ped.vx, mx / Math.max(mag, 1e-3) * mag * sp, 0.3); ped.vy = lerp(ped.vy, my / Math.max(mag, 1e-3) * mag * sp, 0.3); }
      else { ped.vx *= 0.7; ped.vy *= 0.7; }
      const moving = Math.hypot(ped.vx, ped.vy) > 20;
      if (moving) ped.anim += dt * Math.hypot(ped.vx, ped.vy) / 16;
      // aim: right stick, else facing; snap to nearby threats
      const ra = Math.hypot(c.rx, c.ry);
      p.aimOn = ra > 0.3;
      let aim = p.aimOn ? Math.atan2(c.ry, c.rx) : (moving ? Math.atan2(ped.vy, ped.vx) : ped.ang);
      aim = this.assist(p, ped.x, ped.y, aim, p.aimOn ? 0.22 : 0.45);
      p.aimA = aim;
      ped.ang = (p.aimOn || c.held.R2) ? aim : (moving ? Math.atan2(ped.vy, ped.vx) : ped.ang);
      this.pedMove(ped, dt);
      this.pushOutOfCars(ped);
      if (!swim) {
        if (c.held.R2 && p.fireCd <= 0) { if (WEAPONS[p.w].melee || p.ammo[p.w] <= 0) this.punch(p); else this.fireWeapon(p, ped.x, ped.y, aim, false); }
        if (c.pressed.X) this.punch(p);
      }
      if (c.pressed.Y) this.tryEnter(p);
      if (this.dpad(p, 'DOWN')) { Sound.tone(2400, 'sine', 0.08, 0.3, 2600); this.scare(ped.x, ped.y, 120); p.whistleT = 2; }
      if (p.whistleT > 0) p.whistleT -= dt;
    },
    pushOutOfCars(ped) {
      const out = this.tmpA;
      this.nearV(ped.x, ped.y, 50, out);
      for (let i = 0; i < out.length; i++) {
        const v = out[i]; if (v.z > 12) continue;
        const ca = Math.cos(v.ang), sa = Math.sin(v.ang), dx = ped.x - v.x, dy = ped.y - v.y;
        const al = dx * ca + dy * sa, lt = -dx * sa + dy * ca, ex = v.hl + 7 - Math.abs(al), ey = v.hw + 7 - Math.abs(lt);
        if (ex <= 0 || ey <= 0) continue;
        if (ex < ey) { ped.x += ca * ex * Math.sign(al || 1); ped.y += sa * ex * Math.sign(al || 1); }
        else { ped.x += -sa * ey * Math.sign(lt || 1); ped.y += ca * ey * Math.sign(lt || 1); }
      }
    },
    // nudge the aim towards the nearest threat within a cone
    assist(p, x, y, aim, cone) {
      let best = aim, bd = 1e9;
      const consider = (tx, ty, w) => {
        const d = Math.hypot(tx - x, ty - y); if (d > 460 || d < 8) return;
        const a = Math.atan2(ty - y, tx - x), df = Math.abs(angDiff(aim, a));
        if (df > cone) return;
        const s = d * (1 + df * 2) / w; if (s < bd) { bd = s; best = a; }
      };
      const out = this.tmpC;
      this.nearP(x, y, 460, out);
      for (let i = 0; i < out.length; i++) { const q = out[i]; if (q.kind === 'cop' && q.state === 'chase') consider(q.x, q.y, 1.2); }
      this.nearV(x, y, 460, out);
      for (let i = 0; i < out.length; i++) { const v = out[i]; if (v === p.car || v.hp <= 0) continue; if ((v.T.cop && v.driver) || v.tag === 'target') consider(v.x, v.y, 1); else if (p.role === 'cop' && v.hasPlayer()) consider(v.x, v.y, 1.3); }
      for (const dr of this.drones) consider(dr.x, dr.y, 1.4);
      if (this.gunship) consider(this.gunship.x, this.gunship.y, 1.5);
      for (const o of this.players) if (o !== p && o.team !== p.team && o.active && !o.car) consider(o.x, o.y, 1.2);
      return best;
    },
    punch(p) {
      if (p.fireCd > 0) return;
      p.fireCd = 0.38; p.punchT = 0.18;
      const ped = p.ped, fx = Math.cos(ped.ang), fy = Math.sin(ped.ang), hx = ped.x + fx * 18, hy = ped.y + fy * 18;
      Sound.tone(220, 'sine', 0.08, 0.06);
      const out = this.tmpA;
      this.nearP(hx, hy, 24, out);
      for (let i = 0; i < out.length; i++) { const q = out[i]; if (q === ped || q.hidden) continue; if (Math.hypot(q.x - hx, q.y - hy) < 20) { if (q.pl) { if (q.pl.team !== p.team) this.playerHit(q.pl, 10, fx * 250, fy * 250, p); } else this.knock(q, fx * 260, fy * 260, p); } }
      this.nearV(hx, hy, 40, out);
      for (let i = 0; i < out.length; i++) { const v = out[i]; if (Math.hypot(v.x - hx, v.y - hy) < v.hl + 4) { this.damage(v, 3, p); this.parts.burst(hx, hy, 3, '#fff', 80, 0.2, 3); Sound.thud(); break; } }
    },
    fireWeapon(p, x, y, ang, fromCar) {
      const W2 = WEAPONS[p.w];
      p.fireCd = W2.rate * (fromCar ? 1.15 : 1);
      if (W2.throw) {
        p.ammo[p.w]--;
        const dist = p.aimOn ? 300 : 230;
        const sp = fromCar && p.car ? p.car.speed * 0.5 : 0;
        this.throws.push({ x, y, z: 12, vx: Math.cos(ang) * (dist / 0.8) + (fromCar ? p.car.vx * 0.5 : 0), vy: Math.sin(ang) * (dist / 0.8) + (fromCar ? p.car.vy * 0.5 : 0), vz: 330, k: p.w, t: p.w === W_STICKY ? 2.4 : 1.5, by: p, stuck: null, sx: 0, sy: 0, fromCar: fromCar ? p.car : null });
        void sp; Sound.whoosh();
      } else {
        p.ammo[p.w]--;
        for (let k = 0; k < W2.pellets; k++) {
          const a = ang + rand(-W2.spread, W2.spread), s = W2.spd * rand(0.9, 1.05);
          this.shoot(x + Math.cos(ang) * 14, y + Math.sin(ang) * 14, Math.cos(a) * s + (fromCar ? p.car.vx : 0), Math.sin(a) * s + (fromCar ? p.car.vy : 0), W2.range, W2.dmg, p, false, !!W2.stun, W2.col);
        }
        if (p.w === W_SHOT) Sound.noiseHit(0.18, 600, 0.35, 'lowpass'); else if (p.w === W_SMG) Sound.noiseHit(0.05, 2500, 0.16); else Sound.tone(900, 'square', 0.06, 0.08, 300);
        this.parts.add(x + Math.cos(ang) * 16, y + Math.sin(ang) * 16, 0, 0, 0.06, '#fff8c0', 7);
        this.scare(x, y, 400);
        this.crime(p, 0.04, x, y, false);
      }
      if (p.ammo[p.w] <= 0) { this.nextWeapon(p); }
    },
    shoot(x, y, vx, vy, life, dmg, owner, cop, stun, col) {
      const b = this.bul[this.bulHead]; this.bulHead = (this.bulHead + 1) % this.bul.length;
      b.x = b.px = x; b.y = b.py = y; b.vx = vx; b.vy = vy; b.life = life; b.dmg = dmg; b.owner = owner; b.cop = cop; b.stun = stun; b.col = col;
    },
    carCtl(p, dt) {
      const c = p.ctl, v = p.car, k = v.ctl;
      p.ped.x = v.x; p.ped.y = v.y; p.ped.hidden = true;
      if (v.dead) { p.car = null; return; }
      const drive = v.driver === p;
      if (drive) {
        k.gas = c.held.R2 ? 1 : 0; k.brake = c.held.L2 ? 1 : 0;
        const mag = Math.hypot(c.mx, c.my);
        if (this.steerMode === 'Classic') k.steer = c.mx;
        else if (mag > 0.35) {
          const want = Math.atan2(c.my, c.mx), f = v.fwd;
          if (f < -15 || (k.brake && f < 40)) k.steer = -clamp(angDiff(v.ang + Math.PI, want) * 2.6, -1, 1);
          else k.steer = clamp(angDiff(v.ang, want) * 2.6, -1, 1);
          // pushing the stick gives gas in point mode if R2/L2 are not used
          if (!c.held.R2 && !c.held.L2 && this.opts.autogas === 'On') k.gas = mag;
        } else k.steer = 0;
        k.hb = !!c.held.A; k.nitro = !!c.held.B;
        if (v.T.bike && !v.T.hover && c.held.A && c.held.R2 && v.speed > 150) { k.hb = false; v.wheelie = Math.min(1, v.wheelie + dt * 3); } else v.wheelie = Math.max(0, v.wheelie - dt * 4);
        if (k.nitro && v.T.nitro && v.nitro > 0.05 && Math.random() < 0.6) this.parts.add(v.x - Math.cos(v.ang) * v.hl, v.y - Math.sin(v.ang) * v.hl, -v.vx * 0.3 + rand(-30, 30), -v.vy * 0.3 + rand(-30, 30), 0.25, pick(['#7ff0ff', '#fff', '#2ad4ff']), 6);
        if (this.dpad(p, 'DOWN')) { this.horn(); this.scare(v.x, v.y, 150); if (v.T.cop) v.siren = !v.siren; }
        if (this.dpad(p, 'LEFT') || this.dpad(p, 'RIGHT')) this.radioStep(p, c.pressed.RIGHT ? 1 : -1);
        // stunts: drifts and wheelies
        const lat = Math.abs(v.latV || 0);
        if (lat > 95 && v.speed > 230 && v.z <= 0) {
          p.drift += dt;
          if (this.q > 0 && Math.random() < 0.8) {
            const ca = Math.cos(v.ang), sa = Math.sin(v.ang), bx = v.x - ca * v.hl * 0.7, by = v.y - sa * v.hl * 0.7;
            this.city.decal(bx, by, (g) => { g.fillStyle = 'rgba(15,15,18,0.22)'; g.fillRect(bx - sa * v.hw - 2, by + ca * v.hw - 2, 4, 4); g.fillRect(bx + sa * v.hw - 2, by - ca * v.hw - 2, 4, 4); });
            if (Math.random() < 0.3) this.smoke.add(bx, by, rand(-20, 20), rand(-20, 20), 0.8, 'rgba(230,230,230,0.35)', 8, 1, 18);
          }
        } else if (p.drift > 0) {
          if (p.drift > 0.7) this.clout(p, Math.round(p.drift * p.drift * 260), `DRIFT ${p.drift.toFixed(1)}s`, 1, 'drift');
          p.drift = 0;
        }
        if (v.wheelie > 0.8) { p.wheelieT = (p.wheelieT || 0) + dt; } else if (p.wheelieT > 0) { if (p.wheelieT > 1) this.clout(p, Math.round(p.wheelieT * 300), `WHEELIE ${p.wheelieT.toFixed(1)}s`, 1, 'drift'); p.wheelieT = 0; }
      }
      // drive-by (□), or the passenger's free aim
      const ra = Math.hypot(c.rx, c.ry);
      p.aimOn = ra > 0.3 || (!drive && Math.hypot(c.mx, c.my) > 0.3);
      let aim = ra > 0.3 ? Math.atan2(c.ry, c.rx) : (!drive && Math.hypot(c.mx, c.my) > 0.3) ? Math.atan2(c.my, c.mx) : v.ang;
      aim = this.assist(p, v.x, v.y, aim, 0.35);
      p.aimA = aim;
      const fire = c.held.X || (!drive && c.held.R2);
      if (fire && p.fireCd <= 0 && !WEAPONS[p.w].melee && p.ammo[p.w] > 0) {
        const W2 = WEAPONS[p.w];
        if (!W2.throw || true) this.fireWeapon(p, v.x + Math.cos(aim) * (v.hw + 4), v.y + Math.sin(aim) * (v.hw + 4), aim, true);
      } else if (fire && p.fireCd <= 0 && (WEAPONS[p.w].melee || p.ammo[p.w] <= 0)) { p.fireCd = 0.5; if (p.ammo[W_SMG] > 0) p.w = W_SMG; else if (p.ammo[W_STUN] > 0) p.w = W_STUN; }
      if (c.pressed.Y) this.exitCar(p);
    },
    tryEnter(p) {
      const ped = p.ped, out = this.tmpA;
      this.nearV(ped.x, ped.y, 80, out);
      let best = null, bd = 1e9;
      for (let i = 0; i < out.length; i++) {
        const v = out[i];
        if (v.dead || v.mode === 'wreck' || v.burnT > 0 || v.z > 5 || v.sinkT > 0) continue;
        const d = Math.hypot(v.x - ped.x, v.y - ped.y) - v.hl;
        if (d > 30) continue;
        if (v.driver && v.driver.isPlayer && (v.pass || v.T.bike || v.driver.team !== p.team)) continue;
        if (d < bd) { bd = d; best = v; }
      }
      if (!best) return;
      const v = best;
      if (v.driver && v.driver.isPlayer) { v.pass = p; p.car = v; p.seat = 1; ped.hidden = true; Sound.tone(500, 'square', 0.06, 0.06); this.ban(p, 'RIDING SHOTGUN: □ / R2 to shoot', p.col, 2, 24); this.setRadio(); return; }
      if (v.driver && !v.driver.isPlayer) { // carjack
        const out2 = this.addPed(v.T.cop ? LOOK_COP : LOOKS[randi(0, NCIV - 1)], v.x - Math.sin(v.ang) * (v.hw + 12), v.y + Math.cos(v.ang) * (v.hw + 12), v.T.cop ? 'cop' : 'civ');
        out2.state = 'down'; out2.t = 0; out2.vx = -Math.sin(v.ang) * 120; out2.vy = Math.cos(v.ang) * 120; out2.vz = 100; out2.z = 1; out2.spin = 6;
        this.crime(p, v.T.cop ? 1.2 : 0.35, v.x, v.y, v.T.cop);
        if (Math.random() < 0.5) this.chat(p.team, 'heat');
        if (v.pass && !v.pass.isPlayer) v.pass = null;
      } else if (v.mode === 'park' && v.T.cop) this.crime(p, 0.8, v.x, v.y, false);
      if (v.mode === 'lane') { v.mode = 'free'; v.vx = Math.cos(v.ang) * v.v * 0.3; v.vy = Math.sin(v.ang) * v.v * 0.3; }
      if (v.mode === 'park' && !v.keep && Math.random() < 0.25 && v.T.cop === undefined) { v.alarmT = 3; Sound.tone(1200, 'square', 0.05, 0.4); this.crime(p, 0.12, v.x, v.y, false); }
      v.driver = p; v.ai = null; v.mode = 'free'; v.npc = false; v.siren = false; v.chase = null; v.tag = v.tag === 'target' ? 'target' : v.tag; v.spot && (v.spot.used = null); v.spot = null;
      p.car = v; p.seat = 0; ped.hidden = true; p.drift = 0;
      Sound.tone(300, 'square', 0.06, 0.08); Sound.tone(420, 'square', 0.06, 0.08, null, 0.08);
      this.ban(p, v.T.name.toUpperCase(), '#fff', 1.2, 28);
      this.setRadio();
      if (p.helpT > 0 && !this.save.carHelp) { this.save.carHelp = 1; this.ban(p, 'R2 gas  L2 brake  ✕ handbrake  ○ nitro', '#9ff', 4, 22); }
    },
    exitCar(p) {
      const v = p.car; if (!v) return;
      const fast = v.speed > 200 && v.driver === p;
      this.ejectPlayer(p, false);
      if (fast) { p.knockT = 0.9; p.ped.vx = v.vx * 0.6; p.ped.vy = v.vy * 0.6; p.ped.vz = 140; p.ped.z = 1; p.ped.spin = 10; Sound.punch(0.4); this.clout(p, 300, 'BAIL OUT', 1, 'crash'); }
    },
    // leave the vehicle (also when it explodes or sinks)
    ejectPlayer(p, swim) {
      const v = p.car; if (!v) return;
      const ped = p.ped, C = this.city;
      let ok = false;
      for (const s of [-1, 1]) {
        const x = v.x + -Math.sin(v.ang) * s * (v.hw + 12), y = v.y + Math.cos(v.ang) * s * (v.hw + 12);
        const su = C.surfAt(x, y);
        if (su !== S_SOLID && (swim || su !== S_WATER)) { ped.x = x; ped.y = y; ok = true; break; }
      }
      if (!ok) { ped.x = v.x; ped.y = v.y; }
      ped.hidden = false; ped.vx = 0; ped.vy = 0; ped.z = 0; ped.ang = v.ang;
      if (v.driver === p) { v.driver = null; if (v.pass && v.pass.isPlayer) { const q = v.pass; v.pass = null; v.driver = q; q.seat = 0; this.ban(q, 'YOU ARE DRIVING', q.col, 1.2, 24); } }
      if (v.pass === p) v.pass = null;
      p.car = null; p.exitT = 0.6; p.drift = 0;
      this.setRadio();
    },
    playerHit(p, dmg, vx, vy, by, stun) {
      if (p.state !== 'ok' || p.rollT > 0) return false;
      if (p.car) { this.damage(p.car, dmg * 0.6, by); return true; }
      p.hp -= dmg; p.hurtT = 0;
      this.env.rumble(p.i, 0.6, 0.5, 180); this.shakeP(p, 4);
      if (stun) p.stunT = Math.max(p.stunT, 0.8);
      if (Math.hypot(vx, vy) > 150) { p.knockT = 0.9; p.ped.vx = vx * 0.7; p.ped.vy = vy * 0.7; p.ped.vz = 150; p.ped.z = 1; p.ped.spin = rand(-10, 10); }
      if (p.hp <= 0) { p.hp = 0; this.down(p, 'ko'); }
      return true;
    },
    // knocked out or detained
    down(p, why) {
      if (p.state !== 'ok') return;
      if (p.car) this.ejectPlayer(p, false);
      p.state = why; p.stateT = 3.2; p.ped.state = why === 'ko' ? 'down' : 'dizzy';
      this.ban(p, why === 'ko' ? 'KNOCKED OUT' : 'DETAINED BY HALO', why === 'ko' ? '#ff6060' : '#2ad4ff', 3, 52);
      Sound.lose(); this.chat(p.team, 'caught');
      if (this.mode === 'Heat Run' && p.role === 'run') { this.heatRunCaught(p, why); return; }
      if (this.mode === 'Clout Battle') { p.team.viewers *= 0.6; }
    },
    respawn(p) {
      const team = p.team, mates = this.players.filter((q) => q.team === team && q !== p && q.active);
      const C = this.city;
      if (mates.length) { const m = mates[0]; p.ped.x = m.x + 30; p.ped.y = m.y + 30; if (C.surfAt(p.ped.x, p.ped.y) === S_SOLID || C.surfAt(p.ped.x, p.ped.y) === S_WATER) { p.ped.x = m.x; p.ped.y = m.y; } }
      else {
        let best = C.spots.respawn[0], bd = 1e9;
        for (const s of C.spots.respawn) { const d = Math.hypot(s.x - p.x, s.y - p.y); if (d < bd) { bd = d; best = s; } }
        p.ped.x = best.x; p.ped.y = best.y;
        const lost = Math.round(team.cash * 0.1);
        if (this.mode === 'Story' || this.mode === 'Free Roam') { team.cash -= lost; if (lost > 0) this.ban(p, `-${fmtCash(lost)} (fees)`, '#ff8080', 2.5, 30); }
        this.clearHeat(team, false);
        if (this.mission && this.mission.team === team) this.failMission(p.state === 'ko' ? 'You were knocked out.' : 'HALO detained you.');
      }
      p.state = 'ok'; p.hp = 100; p.stunT = 0; p.knockT = 0; p.ped.hidden = false; p.ped.state = 'stand'; p.ped.z = 0; p.boxT = 0;
      p.cam.x = p.x; p.cam.y = p.y;
      this.prebake(p.x, p.y, 900);
    },
    // after moving: detention checks, pickups, shops, boxes
    playerPost(p, dt) {
      if (p.state !== 'ok') return;
      const C = this.city;
      if (!p.car) {
        const ped = p.ped;
        // pickups
        for (const k of this.pickups) {
          if (k.t > 0) { k.t -= dt * 0; continue; }
          if (Math.abs(k.x - ped.x) < 22 && Math.abs(k.y - ped.y) < 22) this.takePickup(p, k);
        }
        for (const d of this.drops) if (!d.dead && Math.abs(d.x - ped.x) < 24 && Math.abs(d.y - ped.y) < 24) { d.dead = true; if (d.fn) d.fn(p); }
      }
      for (const k of this.pickups) if (k.t > 0) k.t -= dt / Math.max(1, this.players.length);
      // shards
      if (this.sideOn) for (const s of C.shards) {
        if (this.save.shards.includes(s.id)) continue;
        if (Math.abs(s.x - p.x) < 30 && Math.abs(s.y - p.y) < 30) {
          this.save.shards.push(s.id); this.writeSave();
          Sound.powerup(); this.pay(p, 250, null);
          this.ban(p, `DATA SHARD ${this.save.shards.length}/30`, '#7ffcff', 2.4, 40);
          this.clout(p, 400, '', 0, 'hack');
          if (this.save.shards.length === 30) this.say('kit', 'All 30 data shards! I decrypted them: Crane\'s lunch orders. Riveting. Here is $10,000 anyway.'), this.pay(p, 10000, 'SHARD BONUS');
        }
      }
      // paint & plate
      if (p.car && p.car.driver === p) for (const s of C.shops) {
        if (p.car.x > s.x0 && p.car.x < s.x1 && p.car.y > s.y0 && p.car.y < s.y1 && this.t - p.lastShop > 6) {
          p.lastShop = this.t;
          const cost = p.team.heat >= 1 ? 250 + Math.floor(p.team.heat) * 150 : 100;
          if (p.team.cash < cost && this.mode !== 'Heat Run') { this.ban(p, `RESPRAY: ${fmtCash(cost)} — not enough cash`, '#ff8080', 2.5, 26); continue; }
          if (this.mode !== 'Heat Run') p.team.cash -= cost;
          const T = p.car.T; let col = pick(T.cols); if (T.cols.length > 1) while (col === p.car.col) col = pick(T.cols); else col = shade(T.cols[0], rand(-0.25, 0.1));
          p.car.col = col; p.car.hp = p.car.maxHp; p.car.burnT = 0;
          const had = p.team.heat >= 1;
          this.clearHeat(p.team, true);
          Sound.powerup(); this.ban(p, had ? 'PAINT & PLATE: HEAT CLEARED' : 'PAINT & PLATE: FRESH COAT', '#ff4fa0', 2.6, 34);
          this.parts.burst(p.car.x, p.car.y, 24, ['#ff4fa0', '#2ad4ff', '#ffe040'][randi(0, 2)], 160, 0.6, 5);
        }
      }
      // boxed in by HALO
      let box = false;
      if (p.car && p.car.speed < 35 && p.team.heat >= 1) {
        const out = this.tmpA; this.nearV(p.car.x, p.car.y, 90, out);
        let n = 0; for (let i = 0; i < out.length; i++) { const v = out[i]; if (v !== p.car && v.T.cop && v.driver && !v.driver.isPlayer && Math.hypot(v.x - p.car.x, v.y - p.car.y) < p.car.hl + v.hl + 18) n++; }
        box = n >= 1;
      }
      if (!p.car && p.team.heat >= 1 && (p.stunT > 0 || p.knockT > 0)) {
        const out = this.tmpA; this.nearP(p.ped.x, p.ped.y, 30, out);
        for (let i = 0; i < out.length; i++) if (out[i].kind === 'cop' && out[i].state === 'chase') box = true;
      }
      if (this.mode === 'Heat Run' && p.role === 'run') box = box || this.heatRunBox(p);
      p.boxT = box ? p.boxT + dt : Math.max(0, p.boxT - dt * 2);
      if (p.boxT > 2.4) this.down(p, 'detained');
    },
    takePickup(p, k) {
      if (k.w === 'heart') { if (p.hp >= 100) return; p.hp = 100; Sound.powerup(); this.ban(p, 'FIRST AID', '#ff6080', 1.2, 30); }
      else { const W2 = WEAPONS[k.w]; p.ammo[k.w] = Math.min(p.ammo[k.w] + W2.give, W2.give * 4); p.w = k.w; Sound.coin(); this.ban(p, `${W2.name.toUpperCase()}  +${W2.give}`, W2.col, 1.4, 30); }
      k.t = 45;
    },
    pay(p, amt, why) {
      const team = p.team, mult = this.cashMult(team), v = Math.round(amt * mult);
      team.cash += v;
      if (why) this.ban(p, `+${fmtCash(v)}  ${why}` + (mult > 1.05 ? `  (x${mult.toFixed(1)} viewers)` : ''), '#7dff7a', 2.6, 30);
      if (Math.random() < 0.3) this.chat(team, 'money');
      return v;
    },
    cashMult(team) { return 1 + Math.min(2, team.viewers / 15000); },

    // ---------------------------------------------------------------- stream (clout) and chat
    clout(p, amt, label, show, chatKind) {
      if (!p || !p.team) return;
      const team = p.team, mult = 1 + Math.floor(team.heat) * 0.25;
      const v = Math.round(amt * mult);
      team.viewers += v; team.views += v; team.gainT = 0;
      if (team.viewers > team.peak) team.peak = team.viewers;
      if (label && show) this.ban(p, `+${fmtK(v)} ${label}`, '#ffe040', 1.4, 30);
      if (chatKind && Math.random() < 0.55) this.chat(team, chatKind);
    },
    chat(team, kind) {
      const L = CHAT[kind]; if (!L) return;
      const u = pick(CHAT_USERS);
      team.chat.unshift({ u, c: CHAT_COLS[CHAT_USERS.indexOf(u) % CHAT_COLS.length], m: pick(L), t: 0 });
      if (team.chat.length > 4) team.chat.length = 4;
    },
    streamUpdate(dt) {
      for (const team of this.teams) {
        team.gainT += dt;
        for (const c of team.chat) c.t += dt;
        const base = 120 + this.save.mission * 90;
        if (team.heat >= 1 && team.seenT < 3) { const g = dt * (10 + Math.floor(team.heat) * 22); team.viewers += g; team.views += g; }
        else if (team.gainT > 4) team.viewers = Math.max(base, team.viewers - (team.viewers - base) * dt * 0.035);
        if (team.viewers > team.peak) team.peak = team.viewers;
        team.chatTick -= dt;
        if (team.chatTick <= 0) { team.chatTick = rand(5, 9); this.chat(team, team.heat >= 1 ? (Math.random() < 0.5 ? 'heat' : 'idle') : (Math.random() < 0.15 ? 'crane' : 'idle')); }
      }
    },

    // ---------------------------------------------------------------- bullets & thrown things
    bullets(dt) {
      const C = this.city, out = this.tmpA;
      for (let i = 0; i < this.bul.length; i++) {
        const b = this.bul[i]; if (b.life <= 0) continue;
        b.life -= dt; b.px = b.x; b.py = b.y; b.x += b.vx * dt; b.y += b.vy * dt;
        if (C.surfAt(b.x, b.y) === S_SOLID) { b.life = 0; this.parts.add(b.x, b.y, 0, 0, 0.12, '#fff', 5); continue; }
        // people
        this.nearP(b.x, b.y, 14, out);
        let hit = false;
        for (let k = 0; k < out.length && !hit; k++) {
          const q = out[k]; if (q.hidden || q.state === 'down' || q.state === 'fade') continue;
          if (q.pl && (q.pl === b.owner || (b.owner && b.owner.isPlayer && q.pl.team === b.owner.team))) continue;
          if (b.cop && q.kind === 'cop') continue;
          if (Math.abs(q.x - b.x) < 9 && Math.abs(q.y - b.y) < 9) {
            hit = true;
            if (q.pl) this.playerHit(q.pl, b.dmg, b.vx * 0.05, b.vy * 0.05, b.owner, b.stun || b.cop);
            else this.knock(q, b.vx * 0.25, b.vy * 0.25, b.owner && b.owner.isPlayer ? b.owner : null);
          }
        }
        // vehicles
        if (!hit) {
          this.nearV(b.x, b.y, 40, out);
          for (let k = 0; k < out.length && !hit; k++) {
            const v = out[k];
            if (b.owner && b.owner.isPlayer && b.owner.car === v) continue;
            if (b.cop && v.T.cop && !v.hasPlayer()) continue;
            if (b.owner && b.owner.isPlayer && v.hasPlayer() && (v.driver === b.owner || v.pass === b.owner || (v.driver && v.driver.team === b.owner.team))) continue;
            const ca = Math.cos(v.ang), sa = Math.sin(v.ang), dx = b.x - v.x, dy = b.y - v.y;
            if (Math.abs(dx * ca + dy * sa) < v.hl && Math.abs(-dx * sa + dy * ca) < v.hw) {
              hit = true;
              if (v.mode === 'lane') this.toFree(v);
              this.damage(v, b.dmg * (b.stun ? 0.4 : 1), b.owner && b.owner.isPlayer ? b.owner : null);
              this.parts.add(b.x, b.y, rand(-60, 60), rand(-60, 60), 0.2, '#ffd060', 3);
              if (b.owner && b.owner.isPlayer && v.driver && !v.driver.isPlayer && v.ai === 'traffic') { v.recoverT = 0; this.scare(v.x, v.y, 100); }
            }
          }
        }
        if (!hit && b.owner && b.owner.isPlayer) {
          for (const dr of this.drones) if (Math.abs(dr.x - b.x) < 22 && Math.abs(dr.y - b.y) < 22) { dr.hp -= b.dmg; dr.lastBy = b.owner; hit = true; this.parts.add(b.x, b.y, 0, 0, 0.15, '#7ff0ff', 6); break; }
          const gs = this.gunship;
          if (!hit && gs && Math.abs(gs.x - b.x) < 60 && Math.abs(gs.y - b.y) < 60) { hit = true; this.hurtGunship(b.dmg, b.owner); this.parts.add(b.x, b.y, 0, 0, 0.15, '#fff', 6); }
        }
        if (hit) b.life = 0;
      }
    },
    throwUpdate(dt) {
      const out = this.tmpA;
      for (const th of this.throws) {
        th.t -= dt;
        if (th.stuck) { th.x = th.stuck.x + th.sx; th.y = th.stuck.y + th.sy; if (th.stuck.dead) th.stuck = null; }
        else {
          th.vz -= 900 * dt; th.z += th.vz * dt;
          if (th.z <= 0) { th.z = 0; th.vz = Math.abs(th.vz) * 0.35; th.vx *= 0.6; th.vy *= 0.6; if (th.vz < 40) th.vz = 0; }
          th.x += th.vx * dt; th.y += th.vy * dt;
          if (this.city.collide(th.x, th.y, 4, th.z, this.col)) { th.x = this.col.px; th.y = this.col.py; th.vx *= -0.4; th.vy *= -0.4; }
          if (th.k === W_STICKY) {
            this.nearV(th.x, th.y, 40, out);
            for (let i = 0; i < out.length; i++) { const v = out[i]; if (v === th.fromCar || th.z > 30) continue; if (Math.hypot(v.x - th.x, v.y - th.y) < v.hl) { th.stuck = v; th.sx = th.x - v.x; th.sy = th.y - v.y; Sound.tone(300, 'square', 0.06, 0.05); break; } }
          }
        }
        if (th.t <= 0) {
          th.dead = true;
          if (th.k === W_STICKY) this.boom(th.x, th.y, 130, 95, th.by, null);
          else this.emp(th.x, th.y, 190, th.by);
        }
      }
      let j = 0; for (const th of this.throws) if (!th.dead) this.throws[j++] = th; this.throws.length = j;
    },
    emp(x, y, r, by) {
      this.booms.push({ x, y, t: 0, r, emp: true });
      Sound.zap(); Sound.tone(120, 'sawtooth', 0.15, 0.5, 40);
      this.parts.burst(x, y, 20, '#7ff0ff', 300, 0.5, 3);
      const out = this.tmpA;
      this.nearV(x, y, r, out);
      for (let i = 0; i < out.length; i++) { const v = out[i]; if (v.hasPlayer() && v.driver && v.driver.team === (by && by.team)) continue; if (v.mode === 'lane') this.toFree(v); v.empT = 5; v.siren = false; }
      this.nearP(x, y, r, out);
      for (let i = 0; i < out.length; i++) { const p = out[i]; if (p.kind === 'cop' && p.state === 'chase') { p.state = 'dizzy'; p.t = -2; } }
      for (const dr of this.drones) if (Math.hypot(dr.x - x, dr.y - y) < r + 60) { dr.blindT = 8; dr.hp -= 15; dr.lastBy = by; }
      const gs = this.gunship;
      if (gs && Math.hypot(gs.x - x, gs.y - y) < r + 120) { gs.stunT = 6; this.ban(by, 'GUNSHIP STUNNED: HACK IT (L1)!', '#7ff0ff', 2.5, 30); }
      if (by && by.isPlayer) this.crime(by, 0.2, x, y, false);
    },
    boomUpdate(dt) { for (const b of this.booms) b.t += dt; let j = 0; for (const b of this.booms) if (b.t < 0.6) this.booms[j++] = b; this.booms.length = j; },

    // ---------------------------------------------------------------- hacking (L1)
    hackFind(p) {
      if (this.frame % 6 !== p.i) return;
      const x = p.x, y = p.y;
      let best = null, bd = 1e9;
      const cand = (kind, o, tx, ty, range, pri) => { const d = Math.hypot(tx - x, ty - y); if (d > range) return; const s = d - pri * 1000; if (s < bd) { bd = s; best = { kind, o, x: tx, y: ty }; } };
      if (this.mission && this.mission.hackables) for (const h of this.mission.hackables) if (!h.done) cand('mission', h, h.x, h.y, 170, 5);
      const gs = this.gunship; if (gs && gs.stunT > 0) cand('gunship', gs, gs.x, gs.y, 420, 4);
      for (const dr of this.drones) if (dr.blindT <= 0) cand('drone', dr, dr.x, dr.y, 330, 3);
      for (const rb of this.roadblocks) if (!rb.popped) cand('roadblock', rb, rb.x, rb.y, 330, 2);
      const out = this.tmpC; this.nearV(x, y, 240, out);
      for (let i = 0; i < out.length; i++) {
        const v = out[i]; if (v === p.car || v.hp <= 0 || v.engineOffT > 0) continue;
        if (v.driver && v.driver.isPlayer) { if (v.driver.team !== p.team) cand('car', v, v.x, v.y, 240, 1.5); continue; }
        if (!v.driver) continue;
        cand('car', v, v.x, v.y, 240, v.T.cop ? 1.2 : v.tag === 'target' ? 1.3 : 0.5);
      }
      const n = this.city.nearestNode(x, y);
      if (n && n.light) cand('light', n, n.x, n.y, 230, 0);
      p.hackTgt = best;
    },
    hack(p) {
      if (p.hackCd > 0) { Sound.back(); return; }
      const h = p.hackTgt;
      if (!h) {
        if (p.team.heat >= 1 && p.spoofCd <= 0 && p.role !== 'cop') {
          p.spoofCd = 45; p.hackCd = 3;
          p.team.heat = Math.floor(p.team.heat) - 0.01; if (p.team.heat < 1) this.clearHeat(p.team, true);
          Sound.zap(); this.ban(p, 'SIGNAL SPOOFED: -1 HEAT', '#7ff0ff', 2, 32); this.chat(p.team, 'hack');
          this.say('kit', 'Spoofed your stream location. HALO is chasing a pizza scooter now. Give me 45 seconds to do it again.', 4);
        } else { Sound.back(); this.ban(p, p.spoofCd > 0 && p.team.heat >= 1 ? `SPOOF RECHARGING ${Math.ceil(p.spoofCd)}s` : 'NOTHING TO HACK', '#aaa', 1, 24); }
        return;
      }
      p.hackCd = 4.5; p.zap = { x: h.x, y: h.y, t: 0.35 };
      Sound.zap(); this.parts.burst(h.x, h.y, 12, '#7ff0ff', 160, 0.4, 3);
      if (Math.random() < 0.6) this.chat(p.team, 'hack');
      switch (h.kind) {
        case 'mission': h.o.done = true; this.ban(p, 'HACKED', '#7ff0ff', 1.2, 34); if (this.mission && this.mission.onHack) this.mission.onHack(h.o, p); break;
        case 'gunship': this.hurtGunship(220, p); this.ban(p, 'GUNSHIP SYSTEMS FRIED', '#7ff0ff', 1.6, 32); break;
        case 'drone': h.o.blindT = 8; this.ban(p, 'DRONE BLINDED', '#7ff0ff', 1.2, 30); break;
        case 'roadblock': this.popRoadblock(h.o); this.ban(p, 'ROADBLOCK POPPED', '#7ff0ff', 1.2, 30); break;
        case 'car': { const v = h.o; if (v.mode === 'lane') this.toFree(v); v.engineOffT = v.hasPlayer() ? 2.5 : 6; v.siren = false; this.ban(p, 'ENGINE KILLED', '#7ff0ff', 1.2, 30); if (v.T.cop) this.clout(p, 300, '', 0); break; }
        case 'light': h.o.ph = (h.o.ph + 6) % 12; this.ban(p, 'LIGHTS FLIPPED', '#7ff0ff', 1, 28); break;
      }
    },

    // ---------------------------------------------------------------- heat
    crime(p, amt, x, y, certain) {
      if (!p || !p.isPlayer || p.state !== 'ok') return;
      if (p.role === 'cop') return;
      const team = p.team;
      if (this.mission && this.mission.noHeat) return;
      let seen = certain || team.heat >= 1;
      if (!seen) {
        const out = this.tmpC; this.nearV(x, y, 600, out);
        for (let i = 0; i < out.length && !seen; i++) { const v = out[i]; if (v.T.cop && v.driver && !v.driver.isPlayer && this.city.los(v.x, v.y, x, y)) seen = true; }
        this.nearP(x, y, 450, out);
        for (let i = 0; i < out.length && !seen; i++) { const q = out[i]; if (q.kind === 'cop' && q.state !== 'down' && this.city.los(q.x, q.y, x, y)) seen = true; }
        if (!seen) { team.tips = (team.tips || 0) + amt; if (team.tips > 1.2) { team.tips = 0; seen = true; } }
      }
      if (!seen) return;
      const before = Math.floor(team.heat);
      team.heat = Math.min(5.99, Math.max(team.heat, 0.999) + amt * this.copAggro * 0.7);
      team.seenT = 0; team.lastX = x; team.lastY = y; team.coolT = 0;
      const after = Math.floor(team.heat);
      if (after > before) this.heatUp(team, after);
    },
    heatUp(team, lvl) {
      const msg = ['', 'HEAT 1: HALO PATROLS', 'HEAT 2: SIRENS', 'HEAT 3: DRONES UP', 'HEAT 4: ROADBLOCKS', 'HEAT 5: GUNSHIP'][lvl];
      for (const p of this.players) if (p.team === team) { this.ban(p, msg, '#ff6a2a', 2, 38); this.env.rumble(p.i, 0.5, 0.5, 200); }
      Sound.tone(880, 'square', 0.07, 0.12); Sound.tone(660, 'square', 0.07, 0.18, null, 0.13);
      this.chat(team, 'heat');
      if (lvl === 5 && Math.random() < 0.7) this.say('crane', 'This is Silas Crane. My gunship is live-streaming your arrest. In 4K. Smile!', 4.5);
      else if (lvl === 3 && !team.droneTold) { team.droneTold = true; this.say('kit', 'Drones up! Break line of sight: tunnels, car parks, Paint & Plate. Or hack one with L1.', 5); }
    },
    clearHeat(team, escaped) {
      const had = team.heat >= 1;
      team.heat = 0; team.searching = false; team.coolT = 0; team.seenT = 99;
      for (const v of this.vehs) if (v.chase === team) { v.chase = null; v.ai = 'leave'; v.siren = false; v.goal = null; }
      for (const p of this.peds) if (p.kind === 'cop' && p.chase === team) { p.state = 'fade'; }
      for (const d of this.drones) if (d.team === team) d.leave = true;
      if (this.gunship && this.gunship.team === team) this.gunship.leave = true;
      for (const rb of this.roadblocks) rb.old = true;
      if (had && escaped) {
        for (const p of this.players) if (p.team === team) { this.ban(p, 'HEAT LOST', '#7dff7a', 2, 44); this.clout(p, 800, 'ESCAPED', 0, 'escape'); }
        Sound.fanfare();
      }
    },
    heatUpdate(dt) {
      const C = this.city;
      for (const team of this.teams) {
        if (team.heat < 1) { team.heat = 0; continue; }
        const lvl = Math.floor(team.heat);
        team.seenT += dt;
        // who can see a team member?
        if (this.frame % 5 === 0) {
          for (const p of this.players) {
            if (p.team !== team || !p.active) continue;
            const x = p.x, y = p.y, cov = C.covered(x, y);
            let seen = false;
            const out = this.tmpC; this.nearV(x, y, 620, out);
            for (let i = 0; i < out.length && !seen; i++) { const v = out[i]; if (v.T.cop && v.driver && !v.driver.isPlayer && v.empT <= 0 && (!cov || Math.hypot(v.x - x, v.y - y) < 160) && C.los(v.x, v.y, x, y)) seen = true; }
            if (!seen) { this.nearP(x, y, 420, out); for (let i = 0; i < out.length && !seen; i++) { const q = out[i]; if (q.kind === 'cop' && q.state === 'chase' && C.los(q.x, q.y, x, y)) seen = true; } }
            if (!seen && !cov) for (const d of this.drones) { if (d.blindT > 0) continue; if (Math.hypot(d.sx - x, d.sy - y) < d.sr) { seen = true; d.lock = 1; } }
            if (!seen && !cov && this.gunship && this.gunship.stunT <= 0 && Math.hypot(this.gunship.x - x, this.gunship.y - y) < 700) seen = true;
            if (this.mode === 'Heat Run' && p.role === 'run') { for (const o of this.players) if (o.role === 'cop' && Math.hypot(o.x - x, o.y - y) < 520 && C.los(o.x, o.y, x, y)) seen = true; }
            if (seen) { team.seenT = 0; team.lastX = x; team.lastY = y; team.tgt = p; }
          }
        }
        team.searching = team.seenT > 3.5;
        if (team.searching) {
          const R = this.searchR(team);
          let out = true;
          for (const p of this.players) if (p.team === team && p.active && Math.hypot(p.x - team.lastX, p.y - team.lastY) < R) out = false;
          team.coolT += dt * (out ? 1 : 0.18);
          if (team.coolT > 3 + lvl * 1.6) {
            team.coolT = 0;
            if (this.mode === 'Heat Run' && team.lockHeat) { team.heat = Math.max(team.heat, team.lockHeat); continue; }
            if (this.mission && this.mission.minHeat && lvl <= this.mission.minHeat) continue;
            team.heat = lvl - 0.01;
            if (team.heat < 1) this.clearHeat(team, true);
            else for (const p of this.players) if (p.team === team) this.ban(p, `HEAT ${Math.floor(team.heat)}`, '#ffb060', 1.4, 30);
          }
        } else team.coolT = Math.max(0, team.coolT - dt);
      }
    },
    searchR(team) { return 520 + Math.floor(team.heat) * 130; },
    // spawn and steer HALO units for each wanted team
    dispatch(dt) {
      const C = this.city;
      this.dispT = (this.dispT || 0) - dt;
      for (const team of this.teams) {
        if (team.heat < 1) continue;
        const lvl = Math.floor(team.heat);
        // flow field towards the last known position
        team.flowT = (team.flowT || 0) - dt;
        if (team.flowT <= 0) { team.flowT = 0.6; this.buildFlow(team); }
        if (this.dispT > 0) continue;
        let cars = 0, armor = 0;
        for (const v of this.vehs) if (v.chase === team && !v.dead && v.hp > 0) { if (v.type === 'armor') armor++; else cars++; }
        const want = Math.round([0, 2, 3, 4, 5, 6][lvl] * this.copAggro * (0.7 + this.q * 0.1));
        const tgt = team.tgt && team.tgt.active ? team.tgt : this.nearestPlayer(team.lastX, team.lastY, team);
        if (!tgt) continue;
        // patrol cars nearby join in
        for (const v of this.vehs) if (v.T.cop && v.mode === 'lane' && !v.chase && Math.hypot(v.x - tgt.x, v.y - tgt.y) < 900) { this.toFree(v); v.ai = 'cop'; v.chase = team; v.siren = true; cars++; }
        if (cars < want) { const v = this.spawnCop(tgt, 'cruiser'); if (v) { v.chase = team; this.dispT = 1.1; } }
        else if (lvl >= 4 && armor < 1) { const v = this.spawnCop(tgt, 'armor'); if (v) { v.chase = team; this.dispT = 1.5; } }
        let dr = 0; for (const d of this.drones) if (d.team === team && !d.leave) dr++;
        if (dr < [0, 0, 0, 1, 2, 2][lvl]) { const a = Math.random() * TAU; this.drones.push({ x: tgt.x + Math.cos(a) * 1100, y: tgt.y + Math.sin(a) * 1100, vx: 0, vy: 0, ang: 0, team, blindT: 0, hp: 40, sweep: Math.random() * TAU, sx: 0, sy: 0, sr: 95, lock: 0, leave: false, lastBy: null }); }
        if (lvl >= 5 && !this.gunship && !(team.gunCd > this.t)) this.spawnGunship(team, tgt, 600);
        if (lvl >= 4 && this.opts.police !== 'Chill') this.maybeRoadblock(team, tgt);
      }
    },
    spawnCop(tgt, type) {
      const C = this.city;
      for (let k = 0; k < 8; k++) {
        const a = Math.random() * TAU, r = rand(850, 1300);
        const n = C.nearestNode(tgt.x + Math.cos(a) * r, tgt.y + Math.sin(a) * r);
        if (!n || this.nearestPlayerDist(n.x, n.y) < 700 || this.inView(n.x, n.y, 80)) continue;
        const ds = []; for (let d = 0; d < 4; d++) if (n.e[d] >= 0) ds.push(d);
        if (!ds.length) continue;
        const d = pick(ds), v = this.addVeh(type, null, n.x, n.y, 0);
        this.laneOn(v, n, d, 48, 40); v.mode = 'free'; v.vx = Math.cos(v.ang) * 200; v.vy = Math.sin(v.ang) * 200;
        v.driver = { isPlayer: false }; v.npc = true; v.ai = 'cop'; v.siren = true;
        return v;
      }
      return null;
    },
    buildFlow(team) {
      const C = this.city, N = C.nodes, F = team.flow || (team.flow = new Int32Array(N.length));
      F.fill(-1);
      const tn = C.nearestNode(team.lastX, team.lastY);
      if (!tn) return;
      const q = this.flowQ || (this.flowQ = new Int32Array(N.length));
      let h = 0, t = 0; q[t++] = tn.id; F[tn.id] = tn.id;
      while (h < t) {
        const n = N[q[h++]];
        for (let d = 0; d < 4; d++) { const o = C.nextNode(n, d); if (o && F[o.id] < 0) { F[o.id] = n.id; q[t++] = o.id; } }
      }
    },
    copDrive(v, dt) {
      const team = v.chase, C = this.city;
      if (!team || team.heat < 1) { v.ai = 'leave'; v.siren = false; return; }
      const p = team.tgt && team.tgt.active ? team.tgt : this.nearestPlayer(v.x, v.y, team);
      const seen = team.seenT < 1.2 && p;
      let tx = seen ? p.x + p.vx * 0.35 : team.lastX, ty = seen ? p.y + p.vy * 0.35 : team.lastY;
      const dist = Math.hypot(tx - v.x, ty - v.y);
      const want = 620 * Math.min(1.2, this.copAggro) * (v.type === 'armor' ? 0.85 : 1);
      if (dist < 520 && (this.frame + v.id) % 4 === 0) v.losOk = C.los(v.x, v.y, tx, ty);
      if (dist < 520 && v.losOk) {
        if (p && !p.car && dist < 120) { // stop and send officers
          v.ctl.gas = 0; v.ctl.brake = 1; v.ctl.steer = 0; v.ctl.hb = false;
          if (!v.deployed && v.speed < 60) { v.deployed = true; for (let k = 0; k < (v.type === 'armor' ? 3 : 2); k++) { const o = this.addPed(LOOK_COP, v.x - Math.sin(v.ang) * (v.hw + 10) * (k ? -1 : 1), v.y + Math.cos(v.ang) * (v.hw + 10) * (k ? -1 : 1), 'cop'); o.state = 'chase'; o.chase = team; o.speed = 150; } }
          return;
        }
        this.driveTo(v, tx, ty, want, dt);
        return;
      }
      if (!team.flow) return;
      if (!v.goal || Math.hypot(v.goal.x - v.x, v.goal.y - v.y) < 75) {
        const from = v.goal || C.nearestNode(v.x, v.y);
        const nx = team.flow[from.id];
        v.goal = nx >= 0 && nx !== from.id ? C.nodes[nx] : (Math.hypot(from.x - v.x, from.y - v.y) > 75 ? from : null);
        if (!v.goal) { this.driveTo(v, tx, ty, want * 0.7, dt); return; }
      }
      this.driveTo(v, v.goal.x, v.goal.y, want, dt);
      if ((this.frame + v.id) % 60 === 0 && Math.hypot(v.goal.x - v.x, v.goal.y - v.y) > BP * 1.3) v.goal = null;
    },
    copFoot(p, dt) {
      const team = p.chase || this.teams[0];
      if (!team || team.heat < 1) { if (p.t > 2) { p.state = 'fade'; p.t = 0; } return; }
      const tgt = this.nearestPlayer(p.x, p.y, team);
      if (!tgt) return;
      const dx = tgt.x - p.x, dy = tgt.y - p.y, d = Math.hypot(dx, dy);
      if (d > 1100 && !this.inView(p.x, p.y, 40)) { p.dead = true; return; }
      p.ang = Math.atan2(dy, dx);
      const sp = d > 40 ? p.speed : 0;
      p.vx = dx / (d || 1) * sp; p.vy = dy / (d || 1) * sp;
      this.pedMove(p, dt); p.anim += dt * 8;
      p.fireT -= dt;
      if (p.fireT <= 0 && d < 300 && (this.frame + p.id) % 3 === 0 && this.city.los(p.x, p.y, tgt.x, tgt.y)) {
        p.fireT = rand(1.1, 1.8) / this.copAggro;
        const a = p.ang + rand(-0.1, 0.1);
        this.shoot(p.x + Math.cos(a) * 10, p.y + Math.sin(a) * 10, Math.cos(a) * 620, Math.sin(a) * 620, 0.6, 8, null, true, true, '#7ff0ff');
        if (this.nearestPlayerDist(p.x, p.y) < 700) Sound.tone(1500, 'square', 0.04, 0.08, 600);
      }
    },
    droneUpdate(dt) {
      for (const d of this.drones) {
        const team = d.team;
        if (d.blindT > 0) d.blindT -= dt;
        if (d.hp <= 0) { d.dead = true; this.boom(d.x, d.y, 50, 10, null, null); if (d.lastBy && d.lastBy.isPlayer) this.clout(d.lastBy, 900, 'DRONE DOWN', 1, 'boom'); continue; }
        if (d.leave || team.heat < 3) d.leave = true;
        let tx, ty;
        if (d.leave) { tx = d.x + Math.cos(d.sweep) * 2000; ty = d.y + Math.sin(d.sweep) * 2000; if (this.nearestPlayerDist(d.x, d.y) > 1600) d.dead = true; }
        else if (team.seenT < 1.5 && team.tgt) { tx = team.tgt.x + team.tgt.vx * 0.3; ty = team.tgt.y + team.tgt.vy * 0.3; }
        else { d.sweep += dt * 0.6; const R = this.searchR(team) * 0.55; tx = team.lastX + Math.cos(d.sweep) * R; ty = team.lastY + Math.sin(d.sweep * 1.3) * R; }
        if (d.blindT > 0) { tx = d.x + Math.cos(this.t * 3 + d.sweep) * 100; ty = d.y + Math.sin(this.t * 2.6) * 100; }
        const dx = tx - d.x, dy = ty - d.y, dd = Math.hypot(dx, dy) || 1, sp = Math.min(390, dd * 1.5);
        d.vx = lerp(d.vx, dx / dd * sp, 1 - Math.exp(-2 * dt)); d.vy = lerp(d.vy, dy / dd * sp, 1 - Math.exp(-2 * dt));
        d.x += d.vx * dt; d.y += d.vy * dt;
        d.ang = Math.atan2(d.vy, d.vx);
        const look = Math.min(70, Math.hypot(d.vx, d.vy) * 0.25);
        d.sx = d.x + Math.cos(d.ang) * look; d.sy = d.y + Math.sin(d.ang) * look;
        d.sr = d.blindT > 0 ? 0 : 95;
        if (d.lock > 0) d.lock -= dt;
      }
      let j = 0; for (const d of this.drones) if (!d.dead) this.drones[j++] = d; this.drones.length = j;
    },
    spawnGunship(team, tgt, hp) {
      const a = Math.random() * TAU;
      this.gunship = { x: tgt.x + Math.cos(a) * 1300, y: tgt.y + Math.sin(a) * 1300, vx: 0, vy: 0, ang: 0, orb: a, team, hp, maxHp: hp, fireT: 3, burst: 0, lockT: 0, lx: 0, ly: 0, stunT: 0, h: 240, leave: false, lastBy: null };
      this.say('halo', 'HALO GUNSHIP DEPLOYED. Citizens are advised to enjoy the show.', 4);
    },
    hurtGunship(dmg, by) {
      const g = this.gunship; if (!g || g.hp <= 0) return;
      g.hp -= dmg; g.lastBy = by;
      if (g.hp <= 0) {
        this.boom(g.x, g.y, 160, 40, null, null); this.boom(g.x + 40, g.y - 30, 120, 20, null, null);
        for (let k = 0; k < 20; k++) this.parts.add(g.x, g.y, rand(-300, 300), rand(-300, 300), 1.2, '#555', 7);
        if (by && by.isPlayer) this.clout(by, 6000, 'GUNSHIP DOWN', 1, 'boom');
        this.chat(g.team, 'crane');
        g.team.gunCd = this.t + 50;
        this.gunship = null;
        if (this.mission && this.mission.onGunship) this.mission.onGunship(by);
      }
    },
    gunshipUpdate(dt) {
      const g = this.gunship; if (!g) return;
      const team = g.team;
      if (team.heat < 5 && !(this.mission && this.mission.boss)) g.leave = true;
      const tgt = team.tgt && team.tgt.active ? team.tgt : this.nearestPlayer(g.x, g.y, team);
      if (g.stunT > 0) { g.stunT -= dt; g.h = approach(g.h, 110, dt * 120); g.vx *= 0.97; g.vy *= 0.97; g.x += g.vx * dt; g.y += g.vy * dt; if (Math.random() < 0.3) this.parts.add(g.x + rand(-30, 30), g.y + rand(-30, 30), 0, 0, 0.2, '#7ff0ff', 4); return; }
      g.h = approach(g.h, 240, dt * 60);
      let tx, ty;
      if (g.leave || !tgt) { tx = g.x + 3000; ty = g.y - 3000; if (this.nearestPlayerDist(g.x, g.y) > 2000) { this.gunship = null; return; } }
      else { g.orb += dt * 0.35; const ax = team.seenT < 2 ? tgt.x : team.lastX, ay = team.seenT < 2 ? tgt.y : team.lastY; tx = ax + Math.cos(g.orb) * 380; ty = ay + Math.sin(g.orb) * 380; }
      const dx = tx - g.x, dy = ty - g.y, d = Math.hypot(dx, dy) || 1, sp = Math.min(480, d * 1.2);
      g.vx = lerp(g.vx, dx / d * sp, 1 - Math.exp(-1.2 * dt)); g.vy = lerp(g.vy, dy / d * sp, 1 - Math.exp(-1.2 * dt));
      g.x += g.vx * dt; g.y += g.vy * dt;
      if (tgt) g.ang = Math.atan2(tgt.y - g.y, tgt.x - g.x);
      if (g.leave || !tgt) return;
      g.fireT -= dt;
      if (g.lockT > 0) {
        g.lockT -= dt;
        if (g.lockT <= 0) g.burst = 8;
      } else if (g.burst > 0) {
        g.bT = (g.bT || 0) - dt;
        if (g.bT <= 0) {
          g.bT = 0.09; g.burst--;
          const a = Math.atan2(g.ly - g.y, g.lx - g.x) + rand(-0.06, 0.06), dist = Math.hypot(g.lx - g.y, g.ly - g.y);
          void dist;
          this.shoot(g.x, g.y, Math.cos(a) * 900, Math.sin(a) * 900, Math.hypot(g.lx - g.x, g.ly - g.y) / 900 + 0.2, 7, null, true, false, '#ff5070');
          if (this.nearestPlayerDist(g.x, g.y) < 900) Sound.tone(300, 'sawtooth', 0.05, 0.08, 120);
        }
      } else if (g.fireT <= 0 && team.seenT < 1.5) {
        g.fireT = 3.6 / this.copAggro; g.lockT = 1.0; g.lx = tgt.x + tgt.vx * 0.9; g.ly = tgt.y + tgt.vy * 0.9;
        Sound.tone(1800, 'square', 0.05, 0.6, 2200);
      }
    },
    maybeRoadblock(team, tgt) {
      if (this.t < (team.rbT || 0)) return;
      team.rbT = this.t + 10;
      for (const rb of this.roadblocks) if (!rb.old && Math.hypot(rb.x - tgt.x, rb.y - tgt.y) < 2200) return;
      // a road ahead of where the target is heading
      const sp = Math.hypot(tgt.vx, tgt.vy);
      const hx = tgt.x + (sp > 50 ? tgt.vx / sp : 0) * 1000, hy = tgt.y + (sp > 50 ? tgt.vy / sp : 0) * 1000;
      const e = this.city.edgeAt(hx, hy) || this.city.edgeAt(this.city.nearestNode(hx, hy).x + 200, this.city.nearestNode(hx, hy).y);
      if (!e || e.cover) return;
      const x = (e.x0 + e.x1) / 2, y = (e.y0 + e.y1) / 2;
      if (this.inView(x, y, 60) || this.nearestPlayerDist(x, y) < 600) return;
      this.addRoadblock(e, team);
    },
    addRoadblock(e, team) {
      const x = (e.x0 + e.x1) / 2, y = (e.y0 + e.y1) / 2, rb = { x, y, h: e.h, bars: [], cars: [], popped: false, old: false, team };
      const nx = e.h ? 0 : 1, ny = e.h ? 1 : 0;
      for (const s of [-1, 1]) {
        const v = this.addVeh('cruiser', null, x + nx * s * 44, y + ny * s * 44, e.h ? Math.PI / 2 + s * 0.35 : s * 0.35);
        v.mode = 'park'; v.siren = true; v.tag = 'rb'; v.keep = true; rb.cars.push(v);
      }
      for (const s of [-1, 1]) { const cx = x + nx * s * 12, cy = y + ny * s * 12; rb.bars.push(e.h ? { x0: cx - 5, x1: cx + 5, y0: cy - 12, y1: cy + 12 } : { x0: cx - 12, x1: cx + 12, y0: cy - 5, y1: cy + 5 }); }
      this.roadblocks.push(rb);
      return rb;
    },
    popRoadblock(rb) { rb.popped = true; rb.bars.length = 0; for (const v of rb.cars) { v.siren = false; v.keep = false; } this.parts.burst(rb.x, rb.y, 20, '#7ff0ff', 200, 0.5, 4); },
    roadblockUpdate() {
      for (const rb of this.roadblocks) {
        if ((rb.old || rb.popped) && this.nearestPlayerDist(rb.x, rb.y) > 1600 && !this.inView(rb.x, rb.y, 100)) { rb.dead = true; for (const v of rb.cars) if (!v.driver) v.dead = true; }
      }
      let j = 0; for (const rb of this.roadblocks) if (!rb.dead) this.roadblocks[j++] = rb; this.roadblocks.length = j;
    },
    rbCollide(v) {
      if (!this.roadblocks.length || v.z > 8) return;
      for (const rb of this.roadblocks) {
        if (Math.abs(rb.x - v.x) > 120 || Math.abs(rb.y - v.y) > 120) continue;
        for (const q of rb.bars) {
          const qx = clamp(v.x, q.x0, q.x1), qy = clamp(v.y, q.y0, q.y1), dx = v.x - qx, dy = v.y - qy, d = Math.hypot(dx, dy);
          if (d < v.cr + 2) {
            if (v.speed > 380 && v.T.mass >= 1.3) { rb.bars.splice(rb.bars.indexOf(q), 1); this.parts.burst(qx, qy, 10, '#ff8030', 200, 0.4, 4); Sound.thud(); this.damage(v, 12, null); return; }
            const nx = d > 0.01 ? dx / d : -Math.cos(v.ang), ny = d > 0.01 ? dy / d : -Math.sin(v.ang);
            v.x = qx + nx * (v.cr + 2); v.y = qy + ny * (v.cr + 2);
            const vn = v.vx * nx + v.vy * ny; if (vn < 0) { v.vx -= 1.4 * vn * nx; v.vy -= 1.4 * vn * ny; if (vn < -150) this.crash(v, -vn, qx, qy, null); }
          }
        }
      }
    },

    // ---------------------------------------------------------------- city life: traffic, people, parked cars
    populate() {
      const C = this.city, q = this.q;
      const np = this.players.length;
      const trafficWant = Math.round((12 + q * 5) * this.density * (np > 1 ? 1.35 : 1));
      const pedWant = Math.round((14 + q * 7) * this.density * (np > 1 ? 1.35 : 1));
      let traffic = 0, peds = 0;
      // despawn far things
      for (const v of this.vehs) {
        if (v.dead) continue;
        if (v.hasPlayer() || v.keep || v.tag === 'target' || v.tag === 'mission') continue;
        const d = this.nearestPlayerDist(v.x, v.y);
        if (v.ai === 'traffic' && v.driver) traffic++;
        const far = v.mode === 'wreck' ? 1300 : v.ai === 'cop' && v.chase ? 2600 : 1750;
        if (d > far && !this.inView(v.x, v.y, 120)) v.dead = true;
        else if (v.ai === 'traffic' && v.blockT > 6 && !this.inView(v.x, v.y, 60)) v.dead = true;
      }
      for (const p of this.peds) {
        if (p.dead || p.pl) continue;
        if (p.kind === 'civ') peds++;
        if (p.tag) continue;
        if (this.nearestPlayerDist(p.x, p.y) > 1500 && !this.inView(p.x, p.y, 60)) p.dead = true;
      }
      // spawn traffic on a road near someone, out of view
      for (let n = 0; n < 2 && traffic < trafficWant; n++) {
        const pl = this.players[randi(0, np - 1)];
        const a = Math.random() * TAU, r = rand(650, 1350);
        const node = C.nearestNode(pl.x + Math.cos(a) * r + pl.vx * 0.8, pl.y + Math.sin(a) * r + pl.vy * 0.8);
        if (!node) continue;
        const ds = []; for (let d = 0; d < 4; d++) if (node.e[d] >= 0) ds.push(d);
        if (!ds.length) continue;
        const d = pick(ds), s = rand(20, 420), off = Math.random() < 0.5 ? 16 : 48;
        const dx = DIRS[d][0], dy = DIRS[d][1];
        const x = node.x + dx * (RH + s) - dy * off, y = node.y + dy * (RH + s) + dx * off;
        if (this.inView(x, y, 80) || this.nearestPlayerDist(x, y) < 500) continue;
        const out = this.tmpA; this.nearV(x, y, 70, out); if (out.length) continue;
        const cop = Math.random() < 0.08;
        const type = cop ? 'cruiser' : pick(TRAFFIC_TYPES);
        const v = this.addVeh(type, null, x, y, 0);
        this.laneOn(v, node, d, off, s);
        v.driver = { isPlayer: false }; v.npc = true; v.ai = 'traffic'; v.cruise = rand(220, 290) * (type === 'bike' || type === 'super' ? 1.15 : 1); v.v = v.cruise * 0.7;
        traffic++;
      }
      // people on sidewalks
      for (let n = 0; n < 2 && peds < pedWant; n++) {
        const pl = this.players[randi(0, np - 1)];
        const a = Math.random() * TAU, r = rand(450, 1100);
        const b = C.blockAt(pl.x + Math.cos(a) * r, pl.y + Math.sin(a) * r);
        if (!b || !b.walkable) continue;
        const p = this.addPed(LOOKS[randi(0, NCIV - 1)], 0, 0, 'civ');
        p.walk = { b, p: Math.random() * 2000, dir: Math.random() < 0.5 ? 1 : -1 };
        const o = this.tmpPos || (this.tmpPos = { x: 0, y: 0, a: 0 }); this.ringPos(p, o); p.x = o.x; p.y = o.y;
        if (this.inView(p.x, p.y, 40)) { p.dead = true; continue; }
        peds++;
      }
      // parked cars around the players
      if (this.frame % 2 === 0) for (const s of C.parkSpots) {
        const d = this.nearestPlayerDist(s.x, s.y);
        if (s.used) continue;
        if (d < 1300 && d > 500 && !this.inView(s.x, s.y, 50)) {
          const r = Math.random();
          const type = r < 0.06 ? 'super' : r < 0.14 ? 'muscle' : r < 0.22 ? 'bike' : r < 0.35 ? 'van' : r < 0.4 && s.dist === D_IRON ? 'truck' : 'compact';
          if (type === 'truck' && s.dist !== D_IRON) continue;
          const v = this.addVeh(type, null, s.x, s.y, s.ang); v.mode = 'park'; v.spot = s; s.used = v;
        }
      }
    },

    // ---------------------------------------------------------------- radio & sound
    radioStep(p, dir) {
      this.radioIdx = (this.radioIdx + dir + STATIONS.length + 1) % (STATIONS.length + 1);
      this.setRadio(true);
      for (const q of this.players) q.radioT = 2.5;
      Sound.blip(true);
    },
    setRadio(force) {
      const inCar = this.players.some((p) => p.car);
      const want = inCar ? (this.radioIdx < STATIONS.length ? STATIONS[this.radioIdx].song : null) : FOOT_SONG;
      if (want !== this.curSong || force) { this.curSong = want; if (want) Music.play(want); else Music.stop(); }
    },
    soundUpdate() {
      const paused = typeof Hub !== 'undefined' && Hub.paused;
      this.players.forEach((p, i) => {
        const e = this.eng[i];
        if (paused || !p.car || p.car.driver !== p) { e.set(40, 0); return; }
        const v = p.car, s = Math.abs(v.fwd) / v.T.maxV;
        e.set(38 + s * (v.T.bike ? 170 : 120) + (v.ctl.gas ? 12 : 0) + (v.nitroOn ? 30 : 0), v.engineOffT > 0 || v.empT > 0 ? 0 : 0.022 + s * 0.018);
      });
      let sd = 1e9;
      for (const v of this.vehs) if (v.siren && v.mode !== 'wreck') { const d = this.nearestPlayerDist(v.x, v.y); if (d < sd) sd = d; }
      this.sirenL.set(760 + 260 * Math.sin(this.t * 5.5), paused || sd > 1100 ? 0 : 0.03 * (1 - sd / 1100));
      this.rainL.set(1500, paused ? 0 : this.rainA * 0.05);
      let rd = 1e9; if (this.gunship) rd = this.nearestPlayerDist(this.gunship.x, this.gunship.y);
      for (const d of this.drones) rd = Math.min(rd, this.nearestPlayerDist(d.x, d.y) * 1.8);
      this.rotorL.set(this.gunship ? 160 + 30 * Math.sin(this.t * 30) : 900, paused || rd > 1200 ? 0 : 0.1 * (1 - rd / 1200));
    },
  });

  // ------------------------------------------------------------------ story missions (from Mama Lux)
  const MISSIONS = [
    {
      name: 'Test Drive', at: (S) => S.lux, pay: 3000,
      intro: ['lux', 'Juno, baby! A collector wants Crane\'s brand-new EV supercar. It is parked at Glasswater Plaza. Bring it to my garage. Scratch it and I scratch you.'],
      outro: ['lux', 'Ooh, still smells like billionaire. The collector is thrilled. Here is your cut.'],
      start(g, m) { const s = g.city.spots.plazaCar; m.car = g.addVeh('super', '#ffd23a', s.x, s.y, s.ang); m.car.mode = 'park'; m.car.tag = 'target'; m.car.keep = true; },
      step(g, m) {
        const car = m.car, C = g.city;
        if (car.dead || car.hp <= 0) return g.failMission('The supercar is toast.');
        const drv = car.driver && car.driver.isPlayer ? car.driver : null;
        if (m.stage === 0) { g.objective('Steal the EV supercar at Glasswater Plaza', car.x, car.y, 'car'); if (drv) { m.stage = 1; g.crime(drv, 1.6, car.x, car.y, true); g.say('kit', 'Car alarm pinged HALO. Classic. Lose them or don\'t, just get it to Lux.', 4); } }
        else { const s = C.spots.luxGarage; g.objective(drv ? `Deliver it to Mama Lux's garage  (car ${Math.round(car.hp / car.maxHp * 100)}%)` : 'Get back in the supercar', drv ? s.x : car.x, drv ? s.y : car.y, drv ? 'goal' : 'car');
          if (drv && Math.hypot(car.x - s.x, car.y - s.y) < 90 && car.speed < 160) { m.bonus = Math.round(1500 * car.hp / car.maxHp); return g.completeMission(drv); } }
      },
    },
    {
      name: 'Viral', at: (S) => S.dome, pay: 2500,
      intro: ['kit', 'Juno, your stream is flat. I tipped off HALO. Get 6,000 viewers in one chase: drift, jump, near-miss, make it art.'],
      outro: ['kit', 'Trending number one! Crane\'s PR team is crying. Lux sends cash.'],
      start(g, m, p) { g.crime(p, 2, p.x, p.y, true); m.team.viewers = Math.min(m.team.viewers, 400); },
      step(g, m, p) {
        const team = m.team;
        if (m.stage === 0) {
          g.objective(`Reach 6,000 live viewers in this chase: ${fmtK(team.viewers)}`, null, null, null, team.viewers / 6000);
          if (team.heat < 1) return g.failMission('The chase went cold before you went viral.');
          if (team.viewers >= 6000) { m.stage = 1; g.ban(null, 'VIRAL!', '#ff4fd8', 2.5, 60); Sound.cheer(); }
        } else { g.objective('Now lose the heat', null, null, null); if (team.heat < 1) return g.completeMission(p); }
      },
    },
    {
      name: 'Dock Job', at: (S) => S.ironGate, pay: 4000,
      intro: ['lux', 'A container of HALO drone parts is sitting in Ironyard. Take the truck, bring it to my warehouse on Saltline. Big rig, big money.'],
      outro: ['lux', 'Drone parts! My nephew is going to build a robot that does my nails. Good work.'],
      start(g, m) { const s = g.city.spots.truck; m.car = g.addVeh('truck', '#3070b0', s.x, s.y, s.ang); m.car.mode = 'park'; m.car.tag = 'target'; m.car.keep = true; },
      step(g, m) {
        const car = m.car;
        if (car.dead || car.hp <= 0) return g.failMission('The container truck is wrecked.');
        const drv = car.driver && car.driver.isPlayer ? car.driver : null;
        if (m.stage === 0) { g.objective('Steal the container truck in Ironyard', car.x, car.y, 'car'); if (drv) { m.stage = 1; g.crime(drv, 2, car.x, car.y, true); } }
        else { const s = g.city.spots.warehouse; g.objective(drv ? 'Drive it into the Saltline warehouse' : 'Get back in the truck', drv ? s.x : car.x, drv ? s.y : car.y, drv ? 'goal' : 'car'); if (drv && Math.hypot(car.x - s.x, car.y - s.y) < 110 && car.speed < 160) return g.completeMission(drv); }
      },
    },
    {
      name: 'Blackout', at: (S) => ({ x: S.relays[0].x, y: S.relays[0].y + 30 }), pay: 4500,
      intro: ['kit', 'HALO relays watch the whole grid. Get close and hack three of them with L1. They will notice. Then shake them off.'],
      outro: ['kit', 'Three relays down. HALO\'s map of the city now has a big blank patch shaped like my face.'],
      start(g, m) { m.hackables = g.city.spots.relays.map((r) => ({ x: r.x, y: r.y, done: false, relay: true })); m.onHack = (h, p) => { g.crime(p, 1.1, h.x, h.y, true); g.boom(h.x, h.y, 30, 0, null, null); }; },
      step(g, m, p) {
        const left = m.hackables.filter((h) => !h.done);
        if (left.length) { let b = left[0], bd = 1e9; for (const h of left) { const d = Math.hypot(h.x - p.x, h.y - p.y); if (d < bd) { bd = d; b = h; } } g.objective(`Hack the HALO relays (L1 up close): ${3 - left.length}/3`, b.x, b.y, 'relay'); }
        else { g.objective('Lose the heat', null, null, null); if (m.team.heat < 1) return g.completeMission(p); }
      },
    },
    {
      name: 'Boardwalk Pursuit', at: (S) => S.boardwalk, pay: 5000,
      intro: ['lux', 'A HALO courier is carrying Crane\'s backup drives along the boardwalk right now. Stop that bike, grab the drives, bring them to me.'],
      outro: ['lux', 'Backup drives! Crane keeps his passwords in a file called passwords. Bless him.'],
      start(g, m) {
        const s = g.city.spots.boardwalk, n = g.city.nearestNode(s.x + 400, s.y);
        const v = m.car = g.addVeh('bike', '#2ad4ff', n.x, n.y, 0); v.tag = 'target'; v.keep = true; v.hp = v.maxHp = 70;
        g.laneOn(v, n, n.e[1] >= 0 ? 1 : n.e[3] >= 0 ? 3 : 0, 48, 60); v.mode = 'free'; v.driver = { isPlayer: false, look: LOOK_COURIER }; v.ai = 'courier'; v.npc = true;
      },
      step(g, m, p) {
        const v = m.car;
        if (m.stage === 0) {
          g.objective('Stop the HALO courier (ram it or shoot it)', v.x, v.y, 'target', v.hp / v.maxHp);
          if (g.nearestPlayerDist(v.x, v.y) > 2200) return g.failMission('The courier got away.');
          if (v.hp <= 0 || v.dead || (v.driver && v.driver.isPlayer)) {
            m.stage = 1; v.ai = null; v.tag = null;
            if (v.driver && !v.driver.isPlayer) { const q = g.addPed(LOOK_COURIER, v.x + 20, v.y, 'civ'); g.knock(q, rand(-200, 200), rand(-200, 200), null); v.driver = null; }
            m.pkg = { x: v.x + 30, y: v.y + 30, icon: 'deliver', fn: (pl) => { m.stage = 2; Sound.coin(); g.ban(pl, 'GOT THE DRIVES', '#ffe040', 1.6, 34); } };
            g.drops.push(m.pkg); g.crime(p, 1, v.x, v.y, true);
          }
        } else if (m.stage === 1) { if (!m.pkg) { m.stage = 0; return; } g.objective('Grab the drives (on foot)', m.pkg.x, m.pkg.y, 'deliver'); }
        else { const s = g.city.spots.lux; g.objective('Bring the drives to Mama Lux', s.x, s.y, 'goal'); if (g.anyAt(s.x, s.y, 80, m.team)) return g.completeMission(p); }
      },
    },
    {
      name: 'Penthouse', at: (S) => ({ x: S.spire.x, y: S.spire.y + 70 }), pay: 8000,
      intro: ['lux', 'Crane\'s penthouse safe. Kit loops the cameras, you walk in the front door like you own the place. Then run like you don\'t.'],
      outro: ['lux', 'The safe had his gala guest list. And his diary. "Dear diary, everyone loves me." Ha!'],
      start(g, m) { m.t = 0; },
      step(g, m, p, dt) {
        const S = g.city.spots;
        if (m.stage === 0) { g.objective('Walk into the HALO Spire lobby (on foot)', S.spire.x, S.spire.y, 'goal'); const q = g.players.find((pl) => pl.team === m.team && !pl.car && Math.hypot(pl.x - S.spire.x, pl.y - S.spire.y) < 45); if (q) { m.stage = 1; m.t = 45; m.hackables = S.panels.map((h) => ({ x: h.x, y: h.y, done: false })); g.crime(q, 1, q.x, q.y, true); for (let k = 0; k < 3; k++) { const c = g.addPed(LOOK_COP, S.spire.x + rand(-120, 120), S.spire.y + 60, 'cop'); c.state = 'chase'; c.chase = m.team; c.speed = 120; } g.say('kit', 'Lobby guards! Hack both security panels before the lockdown, 45 seconds.', 4); } }
        else if (m.stage === 1) { if (!m.hackables) { m.t = 45; m.hackables = S.panels.map((h) => ({ x: h.x, y: h.y, done: false })); } m.t -= dt; const left = m.hackables.filter((h) => !h.done); const h = left[0]; g.objective(`Hack the security panels: ${2 - left.length}/2   ${Math.ceil(m.t)}s`, h ? h.x : S.spire.x, h ? h.y : S.spire.y, 'relay'); if (m.t <= 0) return g.failMission('Lockdown! The vault sealed.'); if (!left.length) { m.stage = 2; g.say('kit', 'Panels down. Elevator is yours. Grab the safe contents in the lobby vault.', 3.5); } }
        else if (m.stage === 2) { g.objective('Grab the loot in the lobby (on foot)', S.spire.x, S.spire.y, 'cash'); const q = g.players.find((pl) => pl.team === m.team && !pl.car && Math.hypot(pl.x - S.spire.x, pl.y - S.spire.y) < 45); if (q) { m.stage = 3; Sound.powerup(); g.ban(q, 'GOT THE SAFE!', '#ffe040', 2, 44); m.team.heat = Math.max(m.team.heat, 1); g.crime(q, 2.2, q.x, q.y, true); } }
        else { g.objective('Escape and lose the heat', null, null, null); if (m.team.heat < 1) return g.completeMission(p); }
      },
    },
    {
      name: 'Bridge Out', at: (S) => S.neonWater, pay: 10000,
      intro: ['lux', 'HALO has locked the island down looking for that safe. Roadblocks on every bridge. Get to my Ironyard safehouse. Or, you know, jump.'],
      outro: ['kit', 'You made it across! I left you a present in Lux\'s garage: a hover-bike. It floats on water. Yes, really.'],
      start(g, m, p) {
        g.crime(p, 4, p.x, p.y, true); m.minHeat = 4;
        for (const e of g.city.edges) if (e.bridge) { const rb = g.addRoadblock(e, m.team); rb.mission = true; }
      },
      step(g, m, p) {
        const S = g.city.spots;
        if (m.stage === 0) { g.objective('Reach the Ironyard safehouse on the harbour island', S.safe.x, S.safe.y, 'safe'); if (g.anyAt(S.safe.x, S.safe.y, 120, m.team)) { m.stage = 1; m.minHeat = 0; g.ban(null, 'SAFEHOUSE REACHED', '#7dff7a', 2, 40); } }
        else { g.objective('Lose the heat', null, null, null); if (m.team.heat < 1) { g.save.hover = true; return g.completeMission(p); } }
      },
    },
    {
      name: 'Crane\'s Gala', at: (S) => S.manor, pay: 25000,
      intro: ['lux', 'Crane\'s gala, tonight, live on every screen in Port Solace. Hack his three uplinks and let the whole city see who he is. Then survive him.'],
      outro: ['lux', 'Silas Crane, parachuting into the reservoir on a billion streams. Port Solace is ours, baby. Drinks are on me.'],
      start(g, m) {
        const S = g.city.spots;
        m.hackables = S.uplinks.map((u) => ({ x: u.x, y: u.y, done: false }));
        m.onHack = (h, p) => { g.crime(p, 1.2, h.x, h.y, true); if (m.team.heat < 3) m.team.heat = 3.01; };
        for (let k = 0; k < 5; k++) { const c = g.addPed(LOOK_COP, S.manor.x + rand(-200, 200), S.manor.y - rand(40, 200), 'cop'); c.state = 'stand'; c.chase = m.team; c.speed = 130; c.guard = true; }
      },
      step(g, m, p) {
        const S = g.city.spots;
        for (const c of g.peds) if (c.guard && c.state === 'stand' && m.team.heat >= 1) c.state = 'chase';
        if (m.stage === 0) {
          const left = m.hackables.filter((h) => !h.done), h = left[0];
          g.objective(`Hack Crane's gala uplinks: ${3 - left.length}/3`, h ? h.x : S.manor.x, h ? h.y : S.manor.y, 'relay');
          if (!left.length) {
            m.stage = 1; m.boss = true; m.minHeat = 5; m.team.heat = 5.5; g.heatUp(m.team, 5);
            g.say('crane', 'You think chat loves you? Chat loves ME. Gunship, make this a spectacle!', 5);
            if (g.gunship) g.gunship = null;
            g.spawnGunship(m.team, p, 1400);
            for (let k = 0; k < 4; k++) { const a = k / 4 * TAU; const x = S.manor.x + Math.cos(a) * 160, y = S.manor.y - 120 + Math.sin(a) * 100; g.drops.push({ x, y, icon: 'w' + (k % 2 ? W_EMP : W_STICKY), respawn: true, fn: (pl) => { const w = k % 2 ? W_EMP : W_STICKY; pl.ammo[w] += WEAPONS[w].give; pl.w = w; Sound.coin(); g.ban(pl, WEAPONS[w].name.toUpperCase(), WEAPONS[w].col, 1.3, 30); } }); }
            g.say('kit', 'EMP stuns the gunship, then hack it with L1! Sticky charges and the SMG work too. Crates by the manor.', 5);
          }
        } else if (m.stage === 1) {
          const gs = g.gunship;
          if (!gs || gs.team !== m.team) g.spawnGunship(m.team, p, 900);
          else g.objective('Take down Crane\'s gunship', gs.x, gs.y, 'target', gs.hp / gs.maxHp);
        }
      },
      onGunship(g, m, by) { m.minHeat = 0; m.boss = false; g.completeMission(by || g.players[0]); },
    },
  ];

  Object.assign(Game.prototype, {
    modeInit() {
      const C = this.city, S = C.spots;
      this.obj = null; this.markers = [];
      this.mStarts = MISSIONS.map((M, i) => { const s = M.at(S); return { x: s.x, y: s.y, icon: 'lux', col: '#c060ff', kind: 'mission', i, r: 46, label: M.name }; });
      this.raceMk = S.races.map((s, i) => ({ x: s.x, y: s.y, icon: 'race', col: '#ffffff', kind: 'race', i, r: 56, label: 'Street race' }));
      this.depotMk = S.depots.map((s, i) => ({ x: s.x, y: s.y, icon: 'deliver', col: '#40c060', kind: 'depot', i, r: 46, label: 'Deliveries' }));
      this.shopMk = C.shops.map((s) => ({ x: s.x, y: s.y, icon: 'paint', col: '#ff4fa0', kind: 'shop', r: 0, label: 'Paint & Plate' }));
      if (this.mode === 'Story') {
        if (this.save.mission === 0) {
          this.say('lux', 'Juno! Port Solace missed its favourite getaway streamer. I have work for you. Look for my purple L.', 5.5);
          this.say('kit', 'Stream is live, chat is watching. Stunts = viewers, viewers = cash. Press ▲ for the phone and map.', 5.5);
        } else if (this.save.mission < MISSIONS.length) this.say('lux', `Welcome back, sugar. Next job: "${MISSIONS[this.save.mission].name}". Follow the purple L.`, 4.5);
        else this.say('lux', 'Story is done, but Port Solace never sleeps. Races, deliveries, jumps and 30 data shards are still out there.', 5);
      } else if (this.mode === 'Free Roam') {
        this.say('kit', 'Free roam! Races (flags), deliveries (boxes), taxi fares (any taxi, ▼), stunt jumps and data shards. Have fun.', 5.5);
      } else if (this.mode === 'Clout Battle') {
        this.cbT = (this.opts.minutes || 3) * 60;
        this.cbGoal = 25000 * (this.opts.minutes || 3) / 3;
        for (const p of this.players) { p.ammo[W_SMG] = 60; p.ammo[W_STICKY] = 2; }
        this.say('kit', this.players.length > 1 ? `CLOUT BATTLE: most views in ${this.opts.minutes || 3} minutes wins. Crash, jump, drift, get chased.` : `CLOUT ATTACK: reach ${fmtK(this.cbGoal)} views in ${this.opts.minutes || 3} minutes.`, 5);
      } else if (this.mode === 'Heat Run') this.hrInit();
    },
    objective(text, x, y, icon, prog) { const o = this.obj || (this.obj = {}); o.text = text; o.x = x; o.y = y; o.icon = icon; o.prog = prog; o.has = x != null; },
    anyAt(x, y, r, team) { for (const p of this.players) if ((!team || p.team === team) && p.active && Math.hypot(p.x - x, p.y - y) < r) return p; return null; },
    startMission(i, p) {
      const M = MISSIONS[i];
      const m = this.mission = { i, def: M, team: p.team, stage: 0, t: 0, hackables: null, minHeat: 0, boss: false };
      m.onGunship = M.onGunship ? (by) => M.onGunship(this, m, by) : null;
      this.ban(null, `MISSION ${i + 1}: ${M.name.toUpperCase()}`, '#c060ff', 3, 46);
      this.msgs.length = 0; this.msg = null;
      this.say(M.intro[0], M.intro[1], 6.5);
      Sound.fanfare();
      M.start(this, m, p);
      this.chat(p.team, 'mission');
    },
    completeMission(p) {
      const m = this.mission; if (!m) return;
      const M = m.def;
      this.mission = null; this.obj = null;
      this.pay(p, M.pay + (m.bonus || 0), M.name.toUpperCase());
      this.clout(p, 3000, '', 0, 'mission');
      this.ban(null, 'MISSION COMPLETE', '#ffe040', 3, 56);
      this.msgs.length = 0; this.msg = null;
      Sound.fanfare(); Sound.cheer();
      this.say(M.outro[0], M.outro[1], 6);
      this.save.mission = Math.max(this.save.mission, m.i + 1);
      if (m.car && !m.car.dead) { m.car.tag = null; m.car.keep = false; }
      for (const rb of this.roadblocks) if (rb.mission) rb.old = true;
      this.writeSave();
      if (m.i === MISSIONS.length - 1) {
        this.ban(null, 'PORT SOLACE IS YOURS', '#ff4fd8', 5, 50);
        this.say('juno', 'Peak viewers, zero fines, one very wet billionaire. Thanks for watching, chat. Same time tomorrow?', 6);
        this.say('kit', 'THE END (for now). Keep roaming: races, jumps, shards and Paint & Plate are still open.', 6);
      }
    },
    failMission(reason) {
      const m = this.mission; if (!m) return;
      this.mission = null; this.obj = null;
      this.ban(null, 'MISSION FAILED', '#ff5050', 3, 52);
      this.msgs.length = 0; this.msg = null;
      this.say('lux', reason + ' Come back to the L when you are ready, sugar.', 4.5);
      Sound.lose();
      if (m.car && !m.car.dead) { m.car.tag = null; m.car.keep = false; if (m.car.ai === 'courier') { m.car.ai = 'leave'; } }
      for (const rb of this.roadblocks) if (rb.mission) rb.old = true;
    },
    stuntDone(p, id) {
      const r = this.city.ramps.find((q) => q.stunt === id); if (!r) return;
      if (!this.sideOn) { this.clout(p, 600, 'STUNT JUMP', 1, 'stunt'); return; }
      if (this.save.jumps.includes(id)) { this.clout(p, 400, 'STUNT JUMP', 1, 'stunt'); return; }
      this.save.jumps.push(id); this.writeSave();
      this.pay(p, 750, `STUNT JUMP: ${r.name} (${this.save.jumps.length}/${this.city.ramps.length})`);
      this.clout(p, 1500, '', 0, 'stunt'); Sound.cheer();
    },

    // ---------------------------------------------------------------- per-tick mission / activity driver
    missionUpdate(dt) {
      const P0 = this.players.find((p) => p.active) || this.players[0];
      if (this.mode === 'Heat Run') { this.hrUpdate(dt); this.buildMarkers(); return; }
      if (this.mode === 'Clout Battle') { this.cbUpdate(dt); }
      if (this.mission) {
        const m = this.mission, p = this.players.find((q) => q.team === m.team && q.active) || P0;
        m.t += dt;
        if (m.minHeat && m.team.heat < m.minHeat) m.team.heat = m.minHeat + 0.01;
        try { m.def.step(this, m, p, dt); } catch (e) { console.warn('mission step', e); this.failMission('The job fell apart.'); }
      } else if (this.act) this.actUpdate(dt);
      else this.obj = null;
      // drops (mission items, crates)
      for (const d of this.drops) if (d.dead && d.respawn && !d.hold) { d.dead = false; d.rt = 20; d.hold = true; }
      for (const d of this.drops) if (d.hold) { d.rt -= dt; d.dead = true; if (d.rt <= 0) { d.hold = false; d.dead = false; } }
      let j = 0; for (const d of this.drops) if (!d.dead || d.hold) this.drops[j++] = d; this.drops.length = j;
      this.buildMarkers();
      // walk / drive into a marker
      if (!this.mission && !this.act) for (const mk of this.markers) {
        if (!mk.r) continue;
        const p = this.anyAt(mk.x, mk.y, mk.r);
        if (!p) { if (!this.anyAt(mk.x, mk.y, mk.r + 30)) mk.armed = true; continue; }
        if (!mk.armed) continue;
        if (p.car && p.car.speed > 260) continue;
        if (mk.kind === 'mission') { this.startMission(mk.i, p); break; }
        if (mk.kind === 'race') { if (!p.car || p.car.driver !== p) { if (!p.raceHint || this.t - p.raceHint > 4) { p.raceHint = this.t; this.ban(p, 'STREET RACE: bring a car', '#fff', 1.6, 28); } continue; } this.startRace(mk.i, p); break; }
        if (mk.kind === 'depot') { this.startDelivery(p); break; }
      }
      // taxi fares
      if (this.sideOn && !this.mission && !this.act) for (const p of this.players) if (p.car && p.car.driver === p && p.car.type === 'taxi' && (this.dpad(p, 'DOWN') || (p.ep.dev.type === 'kb' && p.ctl.pressed.SELECT && (p.phone = false, true)))) { this.act = { kind: 'taxi', p, n: 0, fare: null, dest: null, t: 0, leaveT: 0 }; this.ban(p, 'TAXI: ON DUTY', '#ffc820', 1.8, 36); break; }
    },
    buildMarkers() {
      const M = this.markers; M.length = 0;
      if (this.mode === 'Heat Run') { if (this.hr && this.hr.ex) M.push(this.hr.ex); return; }
      if (this.mission || this.act) { for (const s of this.shopMk) M.push(s); return; }
      if (this.missionsOn && this.save.mission < MISSIONS.length) M.push(this.mStarts[this.save.mission]);
      if (this.sideOn) { for (const r of this.raceMk) M.push(r); for (const d of this.depotMk) M.push(d); }
      for (const s of this.shopMk) M.push(s);
    },

    // ---------------------------------------------------------------- side activities
    startRace(i, p) {
      const C = this.city, R = C.races[i];
      const n0 = R.nodes[0], n1 = R.nodes[1];
      const ang = Math.atan2(n1.y - n0.y, n1.x - n0.x), ca = Math.cos(ang), sa = Math.sin(ang);
      const car = p.car;
      car.x = n0.x + ca * 30; car.y = n0.y + sa * 30; car.ang = ang; car.vx = car.vy = 0; car.spin = 0;
      const racers = [];
      const types = ['super', 'muscle', 'super'];
      for (let k = 0; k < 3; k++) {
        const side = k === 1 ? 0 : (k === 0 ? 1 : -1), back = k === 1 ? 60 : 0;
        const v = this.addVeh(types[k], null, car.x - ca * back - sa * side * 34 * (k === 1 ? 0 : 1) + (k === 1 ? -sa * 34 : 0), car.y - sa * back + ca * side * 34 + (k === 1 ? ca * 34 : 0), ang);
        v.driver = { isPlayer: false }; v.npc = true; v.ai = 'racer'; v.tag = 'mission'; v.keep = true; v.cp = 0; v.ni = 1; v.hp = v.maxHp = 400; v.skill = rand(0.82, 0.95) * (this.opts.police === 'Relentless' ? 1.05 : 1);
        racers.push(v);
      }
      this.act = { kind: 'race', i, p, R, cp: 0, racers, t: -3, done: 0, place: 0 };
      this.ban(null, 'STREET RACE', '#fff', 2, 46);
      Sound.blip();
    },
    racerDrive(v, dt) {
      const a = this.act;
      if (!a || a.kind !== 'race') { v.ai = 'leave'; v.keep = false; v.tag = null; return; }
      if (a.t < 0) { v.ctl.gas = 0; v.ctl.brake = 1; v.vx = v.vy = 0; return; }
      const cps = a.R.cps, N = a.R.nodes;
      if (v.ni == null) v.ni = 1;
      if (v.cp >= cps.length) { this.driveTo(v, v.x + Math.cos(v.ang) * 200, v.y + Math.sin(v.ang) * 200, 120, dt); return; }
      const c = cps[v.cp];
      if (Math.hypot(c.x - v.x, c.y - v.y) < 140) { v.cp++; if (v.cp >= cps.length) { a.done++; return; } }
      let n = N[Math.min(v.ni, N.length - 1)];
      if (Math.hypot(n.x - v.x, n.y - v.y) < 95 && v.ni < N.length - 1) { v.ni++; n = N[v.ni]; }
      let want = v.T.maxV * v.skill;
      const nn = N[v.ni + 1], d = Math.hypot(n.x - v.x, n.y - v.y);
      if (nn) { const turn = Math.abs(angDiff(Math.atan2(n.y - v.y, n.x - v.x), Math.atan2(nn.y - n.y, nn.x - n.x))); if (turn > 0.6 && d < 320) want = Math.min(want, 230 + d * 0.9); }
      this.driveTo(v, n.x, n.y, want, dt);
    },
    courierDrive(v, dt) {
      const C = this.city;
      const pl = this.nearestPlayer(v.x, v.y);
      if (!v.goal || Math.hypot(v.goal.x - v.x, v.goal.y - v.y) < 70) {
        const from = v.goal || C.nearestNode(v.x, v.y);
        let best = null, bd = -1;
        for (let d = 0; d < 4; d++) {
          const o = C.nextNode(from, d); if (!o || (v.prevGoal && o.id === v.prevGoal.id)) continue;
          const s = (pl ? Math.hypot(o.x - pl.x, o.y - pl.y) : 0) + Math.random() * 300;
          if (s > bd) { bd = s; best = o; }
        }
        v.prevGoal = from; v.goal = best || from;
      }
      const d = pl ? Math.hypot(pl.x - v.x, pl.y - v.y) : 999;
      this.driveTo(v, v.goal.x, v.goal.y, d < 300 ? 600 : d > 900 ? 380 : 520, dt);
    },
    startDelivery(p) {
      this.act = { kind: 'delivery', p, n: 0, dest: null, t: 0 };
      this.nextDelivery();
      this.ban(null, 'QUICK CRATE DELIVERIES', '#40c060', 2, 40);
      this.say('kit', 'Quick Crate: five parcels, five addresses, the clock is ticking. Do not crash, they are "fragile".', 4);
    },
    randomDest(x, y, dmin, dmax) {
      const C = this.city;
      for (let k = 0; k < 60; k++) {
        const a = Math.random() * TAU, r = rand(dmin, dmax), b = C.blockAt(x + Math.cos(a) * r, y + Math.sin(a) * r);
        if (!b || !b.walkable) continue;
        const side = randi(0, 3), t = rand(0.25, 0.75);
        const px = side === 0 || side === 2 ? lerp(b.x0, b.x1, t) : side === 1 ? b.x1 - 12 : b.x0 + 12, py = side === 1 || side === 3 ? lerp(b.y0, b.y1, t) : side === 0 ? b.y0 + 12 : b.y1 - 12;
        if (C.surfAt(px, py) !== S_WALK) continue;
        return { x: px, y: py };
      }
      return { x: C.spots.lux.x, y: C.spots.lux.y };
    },
    nextDelivery() {
      const a = this.act, p = a.p;
      a.dest = this.randomDest(p.x, p.y, 1300, 3000);
      a.t = Math.hypot(a.dest.x - p.x, a.dest.y - p.y) / 300 + 14;
      a.dmg = p.car ? p.car.hp : 0;
    },
    actUpdate(dt) {
      const a = this.act, p = a.p;
      if (!p.active) { this.endAct('Activity over.'); return; }
      if (a.kind === 'race') {
        a.t += dt;
        if (a.t < 0) {
          if (p.car) { p.car.vx = p.car.vy = 0; p.car.ctl.gas = 0; }
          const n = Math.ceil(-a.t); if (n !== a.lastN) { a.lastN = n; Sound.blip(); this.ban(null, String(n), '#ffe040', 0.8, 90); }
          this.objective('Get ready...', a.R.cps[0].x, a.R.cps[0].y, 'race');
          return;
        }
        if (a.lastN !== 0) { a.lastN = 0; Sound.bell(1); this.ban(null, 'GO!', '#7dff7a', 0.8, 90); }
        const cps = a.R.cps, c = cps[a.cp];
        this.objective(`Race: checkpoint ${a.cp + 1}/${cps.length}   ${a.t.toFixed(1)}s`, c.x, c.y, 'race');
        if (Math.hypot(c.x - p.x, c.y - p.y) < 115) {
          a.cp++; Sound.coin();
          if (a.cp >= cps.length) {
            const place = a.done + 1;
            const prize = [2500, 1200, 600, 0][place - 1];
            this.ban(p, `${['1ST', '2ND', '3RD', '4TH'][place - 1]} PLACE`, place === 1 ? '#ffe040' : '#fff', 3, 56);
            if (prize) this.pay(p, prize, 'RACE PRIZE');
            this.clout(p, [2500, 1200, 500, 100][place - 1], '', 0, place === 1 ? 'escape' : 'crash');
            if (place === 1 && !this.save.races.includes(a.i)) { this.save.races.push(a.i); this.writeSave(); }
            this.endAct(null);
            return;
          }
        }
        if (!p.car) { a.outT = (a.outT || 0) + dt; if (a.outT > 8) this.endAct('Race abandoned.'); } else a.outT = 0;
        if (a.t > 240) this.endAct('Out of time.');
      } else if (a.kind === 'delivery') {
        a.t -= dt;
        this.objective(`Delivery ${a.n + 1}/5: ${Math.ceil(a.t)}s`, a.dest.x, a.dest.y, 'deliver');
        if (a.t <= 0) { this.endAct('Too slow! The customer left a one-star review.'); return; }
        if (Math.hypot(a.dest.x - p.x, a.dest.y - p.y) < 70) {
          a.n++; this.pay(p, 300 + a.n * 150 + Math.round(a.t * 10), `DELIVERED ${a.n}/5`); Sound.coin();
          this.save.deliveries++;
          if (a.n >= 5) { this.pay(p, 1500, 'ALL PARCELS DELIVERED'); this.endAct(null); return; }
          this.nextDelivery();
        }
      } else if (a.kind === 'taxi') {
        const car = p.car;
        if (!car || car.type !== 'taxi') { a.leaveT += dt; if (a.leaveT > 5) { this.endAct('Off duty.'); return; } } else a.leaveT = 0;
        if (!a.fare) {
          const C = this.city, d = this.randomDest(p.x, p.y, 300, 750);
          const q = this.addPed(LOOKS[randi(0, NCIV - 1)], d.x, d.y, 'npc'); q.state = 'stand'; q.tag = 'fare'; q.ang = 0; a.fare = q; a.dest = null; void C;
        }
        const q = a.fare;
        if (!a.dest) {
          if (q.dead || q.state === 'down' || q.state === 'flee') { a.fare = null; return; }
          this.objective('Taxi: pick up the fare (stop next to them)', q.x, q.y, 'taxi');
          q.ang += dt * 4;
          if (car && Math.hypot(q.x - car.x, q.y - car.y) < 70 && car.speed < 70) {
            q.hidden = true; q.x = car.x; q.y = car.y;
            a.dest = this.randomDest(p.x, p.y, 1000, 2800); a.t = Math.hypot(a.dest.x - p.x, a.dest.y - p.y) / 280 + 12; a.dist = Math.hypot(a.dest.x - p.x, a.dest.y - p.y);
            Sound.coin(); this.ban(p, 'FARE ON BOARD', '#ffc820', 1.4, 30);
          }
        } else {
          a.t -= dt; if (car) { q.x = car.x; q.y = car.y; }
          this.objective(`Taxi: drop off the fare   ${Math.max(0, Math.ceil(a.t))}s`, a.dest.x, a.dest.y, 'taxi');
          if (car && Math.hypot(a.dest.x - car.x, a.dest.y - car.y) < 80 && car.speed < 120) {
            a.n++; this.save.fares++;
            this.pay(p, 150 + Math.round(a.dist / 8) + (a.t > 0 ? Math.round(a.t * 15) : 0), a.t > 0 ? 'FARE + TIP' : 'FARE (no tip)');
            q.hidden = false; q.x = car.x + 30; q.y = car.y; q.state = 'flee'; q.t = 2; q.fleeX = car.x; q.fleeY = car.y; q.tag = null; q.kind = 'civ';
            a.fare = null;
          }
        }
      }
    },
    endAct(msg) {
      const a = this.act; if (!a) return;
      if (a.racers) for (const v of a.racers) { v.keep = false; v.tag = null; v.ai = 'leave'; }
      if (a.fare && !a.fare.dead) { a.fare.hidden = false; a.fare.tag = null; a.fare.state = 'flee'; a.fare.kind = 'civ'; }
      this.act = null; this.obj = null;
      if (msg) this.ban(a.p, msg, '#ffb060', 2.4, 28);
    },

    // ---------------------------------------------------------------- Clout Battle
    cbUpdate(dt) {
      this.cbT -= dt;
      if (this.cbT <= 0 && !this.over) {
        this.over = true;
        const T = this.teams.slice().sort((a, b) => b.views - a.views);
        if (this.players.length > 1) {
          const w = this.players[T[0].i];
          this.env.over({ title: `${w.name.toUpperCase()} WINS THE CLOUT BATTLE`, color: w.col, lines: T.map((t, k) => `${k + 1}. ${this.players[t.i].name}: ${fmtK(t.views)} views (peak ${fmtK(t.peak)} live)`) });
        } else {
          const t = this.teams[0], ok = t.views >= this.cbGoal;
          this.env.over({ title: ok ? 'STREAM GOAL SMASHED!' : 'STREAM ENDED', color: ok ? '#ffe040' : '#ff8080', lines: [`Total views: ${fmtK(t.views)}  (goal ${fmtK(this.cbGoal)})`, `Peak live viewers: ${fmtK(t.peak)}`, `Cash earned: ${fmtCash(t.cash - 500)}`] });
        }
        Sound.cheer();
      }
    },

    // ---------------------------------------------------------------- Heat Run (2P versus)
    hrInit() {
      this.hr = { round: 0, res: [], state: 'setup', t: 0 };
      this.hrSetup();
    },
    hrSetup() {
      const hr = this.hr, C = this.city;
      const run = this.players[hr.round % 2], cop = this.players[(hr.round + 1) % 2];
      run.role = 'run'; cop.role = 'cop';
      for (const p of this.players) { if (p.car) this.ejectPlayer(p, false); p.hp = 100; p.state = 'ok'; p.stunT = 0; p.knockT = 0; p.boxT = 0; }
      for (const v of this.vehs) if (!v.dead && (v.tag === 'hr' || v.chase)) v.dead = true;
      for (const t of this.teams) this.clearHeat(t, false);
      // start somewhere, extraction far away
      const starts = [C.node(3, 4), C.node(9, 13), C.node(6, 9), C.node(14, 6)];
      const s = starts[(hr.round + randi(0, 3)) % starts.length];
      let ex = null, bd = 0;
      for (let k = 0; k < 40; k++) { const n = C.nodes[randi(0, C.nodes.length - 1)]; if (n.deg < 2) continue; const d = Math.hypot(n.x - s.x, n.y - s.y); if (d > 3800 && d < 6200 && d > bd) { bd = d; ex = n; } }
      ex = ex || C.node(15, 12);
      hr.ex = { x: ex.x, y: ex.y, icon: 'goal', col: '#7dff7a', kind: 'extract', r: 90, label: 'Extraction' };
      const d0 = s.e[1] >= 0 ? 1 : s.e[2] >= 0 ? 2 : s.e[3] >= 0 ? 3 : 0;
      const rv = this.addVeh('muscle', '#ff8a10', s.x, s.y, 0); this.laneOn(rv, s, d0, 32, 160); rv.mode = 'free'; rv.tag = 'hr'; rv.keep = true; rv.driver = run; run.car = rv; run.seat = 0; run.ped.hidden = true;
      const cv = this.addVeh('cruiser', null, s.x, s.y, 0); this.laneOn(cv, s, d0, 32, 20); cv.mode = 'free'; cv.tag = 'hr'; cv.keep = true; cv.driver = cop; cv.siren = true; cop.car = cv; cop.seat = 0; cop.ped.hidden = true;
      cv.x -= Math.cos(cv.ang) * 0; rv.x += 0;
      run.team.lockHeat = 2; run.team.heat = 2.5; run.team.seenT = 0; run.team.lastX = rv.x; run.team.lastY = rv.y; run.team.tgt = run;
      for (const p of this.players) { p.cam.x = p.x; p.cam.y = p.y; }
      hr.state = 'count'; hr.t = 3; hr.time = 0;
      this.ban(run, 'YOU ARE THE RUNNER: reach the extraction!', run.col, 3, 30);
      this.ban(cop, 'YOU ARE HALO: stop the runner! L1 kills their engine', '#2ad4ff', 3, 28);
      this.prebake(s.x, s.y, 1000);
      this.setRadio(true);
    },
    hrUpdate(dt) {
      const hr = this.hr; if (!hr) return;
      const run = this.players[hr.round % 2], cop = this.players[(hr.round + 1) % 2];
      if (hr.state === 'count') {
        hr.t -= dt;
        for (const p of this.players) if (p.car) { p.car.vx = p.car.vy = 0; }
        const n = Math.ceil(hr.t); if (n !== hr.lastN) { hr.lastN = n; if (n > 0) { Sound.blip(); this.ban(null, String(n), '#ffe040', 0.8, 90); } }
        if (hr.t <= 0) { hr.state = 'run'; Sound.bell(1); this.ban(null, 'GO!', '#7dff7a', 0.8, 90); }
        this.objective(`Round ${hr.round + 1}/2`, hr.ex.x, hr.ex.y, 'goal');
        return;
      }
      if (hr.state === 'run') {
        hr.time += dt;
        const left = 150 - hr.time;
        this.objective(`${run.name}: reach the extraction   ${Math.ceil(left)}s`, hr.ex.x, hr.ex.y, 'goal');
        run.team.heat = clamp(run.team.heat, 2.01, 3.99);
        if (Math.hypot(run.x - hr.ex.x, run.y - hr.ex.y) < 100) this.hrEnd(true, run, cop);
        else if (left <= 0) this.hrEnd(false, run, cop, 'Time up');
      } else if (hr.state === 'end') {
        hr.t -= dt;
        if (hr.t <= 0) {
          hr.round++;
          if (hr.round >= 2) {
            this.over = true;
            const [a, b] = hr.res, P = this.players;
            let win;
            if (a.esc && !b.esc) win = P[0]; else if (b.esc && !a.esc) win = P[1]; else if (a.esc && b.esc) win = a.time <= b.time ? P[0] : P[1]; else win = null;
            this.env.over({ title: win ? `${win.name.toUpperCase()} WINS THE HEAT RUN` : 'HALO WINS BOTH ROUNDS', color: win ? win.col : '#2ad4ff', lines: hr.res.map((r, k) => `Round ${k + 1}: ${P[k].name} ${r.esc ? `escaped in ${r.time.toFixed(1)}s` : `was stopped (${r.why})`}`) });
            return;
          }
          this.hrSetup();
        }
      }
    },
    hrEnd(esc, run, cop, why) {
      const hr = this.hr; if (hr.state !== 'run') return;
      hr.res.push({ esc, time: hr.time, why: why || '' });
      hr.state = 'end'; hr.t = 4;
      this.ban(null, esc ? `${run.name.toUpperCase()} ESCAPED!` : `${cop.name.toUpperCase()} STOPPED THE RUN`, esc ? run.col : '#2ad4ff', 4, 48);
      Sound.fanfare();
      run.team.lockHeat = 0;
    },
    heatRunCaught(p, why) { const hr = this.hr; if (!hr || hr.state !== 'run') return; this.hrEnd(false, p, this.players.find((q) => q !== p), why === 'ko' ? 'knocked out' : 'detained'); p.stateT = 3.5; },
    heatRunBox(p) {
      const cop = this.players.find((q) => q.role === 'cop'); if (!cop || !cop.active || this.hr.state !== 'run') return false;
      const d = Math.hypot(cop.x - p.x, cop.y - p.y);
      if (p.car) return p.car.speed < 45 && d < (p.car.hl + (cop.car ? cop.car.hl : 10) + 22);
      return d < 30;
    },
  });

  // ------------------------------------------------------------------ rendering
  // Roofs are cached per building (half resolution, LRU); walls are quads
  // batched by colour into one path each; lights are additive sprites.
  const ROOFS = new Map();
  const ROOF_MAX = 160;
  const RGBA = new Map();
  function rgba(hex, a) {
    const k = hex + a; let s = RGBA.get(k);
    if (!s) { const n = parseInt(hex.slice(1), 16); s = `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; RGBA.set(k, s); }
    return s;
  }
  function nightAmt(t) {
    if (t >= 7 && t <= 17.6) return 0;
    if (t > 17.6 && t < 20.2) return (t - 17.6) / 2.6;
    if (t >= 5 && t < 7) return 1 - (t - 5) / 2;
    return 1;
  }
  function duskAmt(t) { const d = Math.abs(t - 18.4); if (d < 1.8) return 1 - d / 1.8; const e = Math.abs(t - 6.2); return e < 1.2 ? (1 - e / 1.2) * 0.5 : 0; }

  function roofDetail(c, bl, w, h) {
    const r = seeded(bl.seed || 1), col = bl.roof, dk = shade(col, -0.2), lt = shade(col, 0.16), mn = Math.min(w, h);
    const border = (b, cc) => { c.fillStyle = cc; c.fillRect(0, 0, w, b); c.fillRect(0, h - b, w, b); c.fillRect(0, 0, b, h); c.fillRect(w - b, 0, b, h); };
    const boxes = (n, cc) => { for (let k = 0; k < n; k++) { const bw = 10 + r() * 22, bh = 10 + r() * 18, x = 10 + r() * Math.max(1, w - bw - 20), y = 10 + r() * Math.max(1, h - bh - 20); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x + 3, y + 3, bw, bh); c.fillStyle = cc; c.fillRect(x, y, bw, bh); c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(x, y, bw, 3); } };
    const pad = (x, y, rad) => { c.fillStyle = '#3a3f46'; c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill(); c.strokeStyle = '#ffd040'; c.lineWidth = Math.max(2, rad * 0.08); c.beginPath(); c.arc(x, y, rad * 0.82, 0, TAU); c.stroke(); c.fillStyle = '#fff'; const s2 = rad * 0.4; c.fillRect(x - s2, y - s2, s2 * 0.3, s2 * 2); c.fillRect(x + s2 * 0.7, y - s2, s2 * 0.3, s2 * 2); c.fillRect(x - s2, y - s2 * 0.15, s2 * 2, s2 * 0.3); };
    const stripes = (step, cc, vert) => { c.fillStyle = cc; if (vert) for (let x = step / 2; x < w; x += step) c.fillRect(x, 0, step * 0.35, h); else for (let y = step / 2; y < h; y += step) c.fillRect(0, y, w, step * 0.35); };
    c.fillStyle = col; c.fillRect(0, 0, w, h);
    switch (bl.style) {
      case 'glass':
        c.fillStyle = lt; c.fillRect(w * 0.2, h * 0.2, w * 0.6, h * 0.6);
        c.fillStyle = col; c.fillRect(w * 0.24, h * 0.24, w * 0.52, h * 0.52);
        border(Math.max(5, mn * 0.05), dk);
        if (bl.heli) pad(w / 2, h / 2, mn * 0.3); else boxes(3 + (r() * 3 | 0), '#aab4be');
        break;
      case 'neon':
        border(5, dk); boxes(2 + (r() * 3 | 0), '#6a6478');
        if (bl.neon) { c.fillStyle = bl.neon; c.fillRect(3, 3, w - 6, 4); c.fillRect(3, h - 7, w - 6, 4); }
        break;
      case 'resort':
        border(6, '#ffffff'); stripes(18, 'rgba(0,0,0,0.05)', w > h);
        if (bl.pool) { c.fillStyle = '#e8e8e0'; c.fillRect(w * 0.3 - 4, h * 0.3 - 4, w * 0.4 + 8, h * 0.4 + 8); c.fillStyle = '#3ab0e0'; c.fillRect(w * 0.3, h * 0.3, w * 0.4, h * 0.4); c.fillStyle = 'rgba(255,255,255,0.4)'; c.fillRect(w * 0.33, h * 0.34, w * 0.2, 3); }
        else boxes(2, '#e0e4e8');
        break;
      case 'metal': case 'garage':
        stripes(10, dk, w < h); border(4, shade(col, -0.35));
        c.fillStyle = 'rgba(200,230,255,0.45)'; for (let k = 1; k < 4; k++) if (w > h) c.fillRect(w * k / 4 - 8, h * 0.25, 16, h * 0.5); else c.fillRect(w * 0.25, h * k / 4 - 8, w * 0.5, 16);
        break;
      case 'container':
        stripes(5, dk, w < h); border(2, shade(col, -0.4));
        break;
      case 'tile': case 'shingle': {
        const horiz = w >= h;
        c.fillStyle = dk; if (horiz) c.fillRect(0, h / 2, w, h / 2); else c.fillRect(w / 2, 0, w / 2, h);
        c.fillStyle = 'rgba(0,0,0,0.12)'; if (horiz) for (let y = 6; y < h; y += 8) c.fillRect(0, y, w, 2); else for (let x = 6; x < w; x += 8) c.fillRect(x, 0, 2, h);
        c.fillStyle = lt; if (horiz) c.fillRect(0, h / 2 - 2, w, 4); else c.fillRect(w / 2 - 2, 0, 4, h);
        if (r() < 0.5) { c.fillStyle = '#8a6a5a'; c.fillRect(w * 0.7, h * 0.15, 8, 10); }
        border(2, shade(col, -0.4));
        break;
      }
      case 'kiosk': for (let x = 0; x < w; x += 12) { c.fillStyle = (x / 12) % 2 ? '#e04848' : '#fff'; c.fillRect(x, 0, 12, h); } border(2, '#933'); break;
      case 'paint': {
        border(6, dk);
        c.fillStyle = '#fff'; c.font = `bold ${Math.round(mn * 0.26)}px ${HEAD_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(bl.label || 'P&P', w / 2, h / 2 + 2);
        c.fillStyle = '#2ad4ff'; c.fillRect(w * 0.15, h * 0.78, w * 0.7, 5);
        break;
      }
      case 'spire': {
        c.fillStyle = dk; c.fillRect(w * 0.12, h * 0.12, w * 0.76, h * 0.76);
        c.fillStyle = lt; c.fillRect(w * 0.24, h * 0.24, w * 0.52, h * 0.52);
        c.strokeStyle = '#2ad4ff'; c.lineWidth = mn * 0.06; c.beginPath(); c.arc(w / 2, h / 2, mn * 0.19, 0, TAU); c.stroke();
        c.fillStyle = '#2ad4ff'; c.beginPath(); c.arc(w / 2, h / 2, mn * 0.06, 0, TAU); c.fill();
        break;
      }
      case 'dome': {
        for (let k = 0; k < 5; k++) { c.fillStyle = shade(col, -0.3 + k * 0.1); c.beginPath(); c.ellipse(w / 2, h / 2, w / 2 * (1 - k * 0.17), h / 2 * (1 - k * 0.17), 0, 0, TAU); c.fill(); }
        c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.ellipse(w / 2, h / 2, w * 0.42, h * 0.42, 0, 0, TAU); c.stroke();
        break;
      }
      case 'lux': {
        border(7, '#ffd040');
        c.fillStyle = '#ffd040'; c.font = `bold ${Math.round(mn * 0.4)}px ${HEAD_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('LUX', w / 2, h / 2 + 3);
        break;
      }
      case 'manor': border(6, '#cfc8b8'); c.fillStyle = shade(col, -0.08); c.fillRect(0, h / 2, w, h / 2); pad(w * 0.8, h * 0.5, mn * 0.28); break;
      case 'clinic': border(6, '#c8d0d8'); c.fillStyle = '#e83040'; c.fillRect(w / 2 - mn * 0.08, h / 2 - mn * 0.25, mn * 0.16, mn * 0.5); c.fillRect(w / 2 - mn * 0.25, h / 2 - mn * 0.08, mn * 0.5, mn * 0.16); break;
      case 'deck': {
        border(5, dk); c.fillStyle = 'rgba(255,255,255,0.5)';
        if (w > h) for (let x = 20; x < w - 10; x += 40) c.fillRect(x, h / 2 - 1.5, 20, 3); else for (let y = 20; y < h - 10; y += 40) c.fillRect(w / 2 - 1.5, y, 3, 20);
        c.fillStyle = '#5a8a46'; for (let k = 0; k < 6; k++) { const x = r() * w, y = r() * h; c.beginPath(); c.arc(x, y, 7, 0, TAU); c.fill(); }
        break;
      }
      default: border(4, dk); boxes(2, '#9aa0a6');
    }
  }
  function roofCanvas(bl) {
    const w = bl.x1 - bl.x0, h = bl.y1 - bl.y0;
    const sc = Math.min(0.5, 300 / Math.max(w, h));
    const cw = Math.max(2, Math.ceil(w * sc)), ch = Math.max(2, Math.ceil(h * sc));
    const cv = makeCanvas(cw, ch), c = cv.getContext('2d');
    c.scale(cw / w, ch / h);
    roofDetail(c, bl, w, h);
    return cv;
  }
  const shadowSpr = () => spr('pshadow', 20, 14, (c) => { c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.ellipse(10, 7, 9, 6, 0, 0, TAU); c.fill(); });
  const blobSpr = () => spr('blob', 64, 64, (c) => { c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(32, 32, 30, 30, 0, 0, TAU); c.fill(); });
  const droneSpr = () => spr('drone', 48, 48, (c) => {
    c.translate(24, 24); c.strokeStyle = '#2a3038'; c.lineWidth = 4; c.beginPath(); c.moveTo(-15, -15); c.lineTo(15, 15); c.moveTo(15, -15); c.lineTo(-15, 15); c.stroke();
    c.fillStyle = 'rgba(210,225,240,0.45)'; for (const [x, y] of [[-15, -15], [15, -15], [-15, 15], [15, 15]]) { c.beginPath(); c.arc(x, y, 8, 0, TAU); c.fill(); }
    c.fillStyle = '#e8eef4'; rrect(c, -9, -7, 18, 14, 5); c.fill(); c.fillStyle = '#2ad4ff'; c.fillRect(3, -3, 6, 6);
  });
  const gunSpr = () => spr('gunship', 160, 110, (c) => {
    c.translate(80, 55);
    c.fillStyle = '#2a323c'; c.fillRect(-74, -5, 60, 10); c.fillRect(-78, -16, 8, 32);
    c.fillStyle = '#3a4656'; c.fillRect(-14, -40, 18, 80);
    c.fillStyle = '#20262e'; c.fillRect(-16, -44, 22, 10); c.fillRect(-16, 34, 22, 10);
    c.fillStyle = '#46546a'; c.beginPath(); c.ellipse(4, 0, 40, 22, 0, 0, TAU); c.fill();
    c.fillStyle = '#e8eef4'; c.fillRect(-20, -3, 40, 6);
    c.fillStyle = '#2ad4ff'; c.beginPath(); c.ellipse(30, 0, 13, 13, 0, -1.2, 1.2); c.fill();
    c.fillStyle = '#ff3050'; c.fillRect(-6, -18, 6, 4); c.fillStyle = '#2a6aff'; c.fillRect(-6, 14, 6, 4);
  });
  const rotorSpr = () => spr('rotor', 150, 150, (c) => {
    c.translate(75, 75); c.fillStyle = 'rgba(40,46,56,0.18)'; c.beginPath(); c.arc(0, 0, 72, 0, TAU); c.fill();
    c.fillStyle = 'rgba(30,34,40,0.8)'; for (let k = 0; k < 4; k++) { c.rotate(Math.PI / 2); c.fillRect(0, -3, 72, 6); }
    c.fillStyle = '#111'; c.beginPath(); c.arc(0, 0, 6, 0, TAU); c.fill();
  });
  const reticleSpr = (col) => spr('ret' + col, 56, 56, (c) => {
    c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 6;
    const br = () => { c.beginPath(); for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { c.moveTo(28 + sx * 24, 28 + sy * 12); c.lineTo(28 + sx * 24, 28 + sy * 24); c.lineTo(28 + sx * 12, 28 + sy * 24); } c.stroke(); };
    br(); c.strokeStyle = col; c.lineWidth = 3; br();
  });
  const aimSpr = (col) => spr('aim' + col, 24, 24, (c) => {
    c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 4; c.beginPath(); c.arc(12, 12, 7, 0, TAU); c.stroke();
    c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.arc(12, 12, 7, 0, TAU); c.moveTo(12, 1); c.lineTo(12, 6); c.moveTo(12, 18); c.lineTo(12, 23); c.moveTo(1, 12); c.lineTo(6, 12); c.moveTo(18, 12); c.lineTo(23, 12); c.stroke();
  });
  const holoSpr = () => spr('holo', 200, 80, (c) => {
    c.fillStyle = 'rgba(42,212,255,0.18)'; c.fillRect(0, 0, 200, 80);
    c.strokeStyle = 'rgba(42,212,255,0.9)'; c.lineWidth = 3; c.strokeRect(2, 2, 196, 76);
    c.fillStyle = 'rgba(42,212,255,0.35)'; for (let y = 6; y < 80; y += 6) c.fillRect(0, y, 200, 1);
    c.strokeStyle = '#7ff0ff'; c.lineWidth = 6; c.beginPath(); c.arc(40, 40, 20, 0, TAU); c.stroke();
    c.fillStyle = '#e8fbff'; c.font = `bold 30px ${HEAD_FONT}`; c.textBaseline = 'middle'; c.fillText('HALO', 72, 32);
    c.font = `bold 11px ${BODY_FONT}`; c.fillText('STAY SAFE. STAY SEEN.', 72, 60);
  });
  const sirenSpr = () => spr('sirenbar', 6, 14, (c) => { c.fillStyle = '#ff2848'; c.fillRect(0, 0, 6, 7); c.fillStyle = '#2860ff'; c.fillRect(0, 7, 6, 7); });
  const sirenSpr2 = () => spr('sirenbar2', 6, 14, (c) => { c.fillStyle = '#2860ff'; c.fillRect(0, 0, 6, 7); c.fillStyle = '#ff2848'; c.fillRect(0, 7, 6, 7); });
  const fistIcon = () => spr('icfist', 36, 36, (c) => { c.fillStyle = '#111'; c.beginPath(); c.arc(18, 18, 16, 0, TAU); c.fill(); c.fillStyle = '#ddd'; c.beginPath(); c.arc(18, 18, 13.5, 0, TAU); c.fill(); c.fillStyle = '#d9a27a'; rrect(c, 10, 11, 16, 14, 4); c.fill(); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(14, 11, 1.5, 7); c.fillRect(18, 11, 1.5, 7); c.fillRect(22, 11, 1.5, 7); });
  const WHO = { lux: 'MAMA LUX', kit: 'KIT OKORO', juno: 'JUNO VANCE', crane: 'SILAS CRANE', halo: 'HALO DISPATCH' };
  const WHO_COL = { lux: '#d080ff', kit: '#ffb020', juno: '#2ad4ff', crane: '#f4f4f8', halo: '#2ad4ff' };

  Object.assign(Game.prototype, {
    // ---------------------------------------------------------------- cameras
    camUpdate(dt) {
      const P = this.players, two = P.length > 1;
      for (const p of P) {
        const c = p.cam, v = p.car, sp = v ? v.speed : 0;
        let bz = v ? lerp(0.92, 0.6, clamp((sp - 120) / 620, 0, 1)) : 1.02;
        if (v && (v.type === 'truck' || v.type === 'armor')) bz *= 0.9;
        c.bz = c.bz === undefined ? bz : c.bz + (bz - c.bz) * (1 - Math.exp(-1.5 * dt));
        c.tz = two && !this.shared ? c.bz * 0.82 : c.bz;
        c.z += (c.tz - c.z) * (1 - Math.exp(-2.5 * dt));
        const look = v ? 0.45 : 0.18;
        const tx = p.x + clamp(p.vx * look, -380, 380), ty = p.y + clamp(p.vy * look, -230, 230);
        if (Math.abs(tx - c.x) > 1400 || Math.abs(ty - c.y) > 1400) { c.x = tx; c.y = ty; }
        const k = 1 - Math.exp(-5 * dt);
        c.x += (tx - c.x) * k; c.y += (ty - c.y) * k;
      }
      if (two) {
        const a = P[0], b = P[1], dx = Math.abs(a.cam.x - b.cam.x), dy = Math.abs(a.cam.y - b.cam.y);
        const s = this.scam || (this.scam = { x: a.x, y: a.y, z: 0.8, tz: 0.8 });
        const fit = Math.min(W / (dx + 560), H / (dy + 360));
        if (this.opts.screen === 'Split') this.shared = false;
        else if (this.shared) { if (fit < 0.52) this.shared = false; }
        else if (fit > 0.68 && a.state === 'ok' && b.state === 'ok') { this.shared = true; s.x = (a.cam.x + b.cam.x) / 2; s.y = (a.cam.y + b.cam.y) / 2; s.z = Math.min(a.cam.z, b.cam.z) / 0.82; }
        const mx = (a.cam.x + b.cam.x) / 2, my = (a.cam.y + b.cam.y) / 2, k = 1 - Math.exp(-6 * dt);
        s.x += (mx - s.x) * k; s.y += (my - s.y) * k;
        s.tz = clamp(Math.min(fit, (a.cam.bz + b.cam.bz) / 2), 0.5, 1.02);
        s.z += (s.tz - s.z) * (1 - Math.exp(-3 * dt));
      }
    },
    setupViews() {
      const P = this.players;
      if (!this.views) {
        const mk = () => ({ x: 0, y: 0, w: W, h: H, cam: null, pls: [], cx: 0, cy: 0, Z: 1, ox: 0, oy: 0, x0: 0, y0: 0, x1: 0, y1: 0, cov: [null, null], clip: false });
        this.views = [mk(), mk()]; this.vlist = []; this.viewRects = [];
        this.hudR = [{ x: 0, y: 0, w: W / 2, h: H }, { x: W / 2, y: 0, w: W / 2, h: H }, { x: 0, y: 0, w: W, h: H }];
      }
      const L = this.vlist; L.length = 0;
      const A = this.views[0], B = this.views[1];
      if (P.length === 1 || this.shared) {
        A.x = 0; A.y = 0; A.w = W; A.h = H; A.cam = P.length === 1 ? P[0].cam : this.scam; A.clip = false;
        A.pls.length = 0; for (const p of P) A.pls.push(p);
        L.push(A);
      } else {
        A.x = 0; A.y = 0; A.w = W / 2; A.h = H; A.cam = P[0].cam; A.clip = true; A.pls.length = 0; A.pls.push(P[0]);
        B.x = W / 2; B.y = 0; B.w = W / 2; B.h = H; B.cam = P[1].cam; B.clip = true; B.pls.length = 0; B.pls.push(P[1]);
        L.push(A, B);
      }
      const R = this.viewRects; R.length = 0;
      for (const V of L) {
        const c = V.cam, Z = c.z; let shx = 0, shy = 0;
        for (const p of V.pls) { shx += p.shx; shy += p.shy; }
        V.Z = Z; V.cx = c.x + shx / Z; V.cy = c.y + shy / Z; V.ox = V.x + V.w / 2; V.oy = V.y + V.h / 2;
        V.x0 = V.cx - V.w / 2 / Z; V.x1 = V.cx + V.w / 2 / Z; V.y0 = V.cy - V.h / 2 / Z; V.y1 = V.cy + V.h / 2 / Z;
        V.cov[0] = V.pls[0] ? this.city.covered(V.pls[0].x, V.pls[0].y) : null; V.cov[1] = V.pls[1] ? this.city.covered(V.pls[1].x, V.pls[1].y) : null;
        R.push(V);
      }
      return L;
    },
    wt(g, V) { g.setTransform(V.Z, 0, 0, V.Z, V.ox - V.cx * V.Z, V.oy - V.cy * V.Z); },
    st(g, V, x, y, ang, k) { const c = Math.cos(ang) * k * V.Z, s = Math.sin(ang) * k * V.Z; g.setTransform(c, s, -s, c, (x - V.cx) * V.Z + V.ox, (y - V.cy) * V.Z + V.oy); },
    sx(V, x) { return (x - V.cx) * V.Z + V.ox; },
    sy(V, y) { return (y - V.cy) * V.Z + V.oy; },
    vis(V, x, y, m) { return x > V.x0 - m && x < V.x1 + m && y > V.y0 - m && y < V.y1 + m; },

    // ---------------------------------------------------------------- frame
    govern(d) {
      // adaptive quality: drop detail when frames run long, restore slowly
      if (this.ft > 19.5) { this.longF += d; this.goodT = 0; if (this.longF > 1500 && this.q > 0) { this.q--; this.longF = 0; } }
      else { this.longF = Math.max(0, this.longF - d * 0.5); if (this.ft < 17.4) { this.goodT += d; if (this.goodT > 9000 && this.q < 3) { this.q++; this.goodT = 0; } } }
    },
    draw(g) {
      const t0 = performance.now();
      if (this.lastDraw) { const d = t0 - this.lastDraw; if (d < 250) { this.ft += (d - this.ft) * 0.06; this.govern(d); } }
      this.lastDraw = t0;
      const C = this.city;
      C.frame++; this.bakeBudget = 1; this.roofBudget = this.q >= 2 ? 4 : 2;
      const V = this.setupViews();
      for (const v of V) this.drawView(g, v);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
      if (V.length === 2) { g.fillStyle = '#05060c'; g.fillRect(W / 2 - 2, 0, 4, H); }
      const P = this.players;
      for (let i = 0; i < P.length; i++) this.drawHud(g, P[i], this.hudR[P.length > 1 ? i : 2], P.length > 1);
      this.drawTop(g);
      if (this.bakeBudget > 0) this.prefetch();
      const js = performance.now() - t0;
      this.drawMs = this.drawMs === undefined ? js : this.drawMs * 0.9 + js * 0.1;
      this.jsMs = this.drawMs + (this.jsU || 0);
      const S = this.stats; S.q = this.q; S.ft = this.ft; S.draw = this.drawMs; S.upd = this.jsU; S.tiles = C.tiles.size; S.bakes = C.bakes; S.roofs = ROOFS.size; S.vehs = this.vehs.length; S.peds = this.peds.length;
    },
    // bake one tile ahead of where the camera is heading
    prefetch() {
      const C = this.city, NT = WORLD / TS;
      for (const p of this.players) {
        const x = p.cam.x + p.vx * 1.3, y = p.cam.y + p.vy * 1.3;
        const tx0 = Math.floor(x / TS), ty0 = Math.floor(y / TS);
        for (let r = 0; r <= 2; r++) for (let ty = ty0 - r; ty <= ty0 + r; ty++) for (let tx = tx0 - r; tx <= tx0 + r; tx++) {
          if (tx < 0 || ty < 0 || tx >= NT || ty >= NT) continue;
          if (!C.tile(tx, ty, false)) { if (C.tiles.size >= C.maxTiles && r > 1) return; C.tile(tx, ty, true); return; }
        }
      }
    },

    drawView(g, V) {
      const C = this.city, Z = V.Z, q = this.q, t = this.t;
      g.save();
      if (V.clip) { g.beginPath(); g.rect(V.x, V.y, V.w, V.h); g.clip(); }
      this.wt(g, V);
      // ---- ground tiles
      const NT = WORLD / TS;
      if (V.x0 < 0 || V.y0 < 0 || V.x1 > WORLD || V.y1 > WORLD) { g.fillStyle = '#1f5f96'; g.fillRect(V.x0 - 2, V.y0 - 2, V.x1 - V.x0 + 4, V.y1 - V.y0 + 4); }
      const tx0 = Math.max(0, Math.floor(V.x0 / TS)), tx1 = Math.min(NT - 1, Math.floor(V.x1 / TS));
      const ty0 = Math.max(0, Math.floor(V.y0 / TS)), ty1 = Math.min(NT - 1, Math.floor(V.y1 / TS));
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        let cv = C.tile(tx, ty, false);
        if (!cv && this.bakeBudget > 0) { this.bakeBudget--; cv = C.tile(tx, ty, true); }
        if (cv) g.drawImage(cv, tx * TS, ty * TS, TS + 0.75, TS + 0.75);
        else { const b = C.blockAt(tx * TS + TS / 2, ty * TS + TS / 2); g.fillStyle = !b || b.water ? '#1f5f96' : DISTRICTS[b.dist].ground; g.fillRect(tx * TS, ty * TS, TS + 0.75, TS + 0.75); }
      }
      // ---- traffic lights
      this.drawLights(g, V);
      // ---- ground markers
      const pulse = 0.85 + 0.15 * Math.sin(t * 5);
      for (const mk of this.markers) {
        if (!mk.r || !this.vis(V, mk.x, mk.y, mk.r)) continue;
        const R = mk.r * pulse; g.globalAlpha = 0.85; g.drawImage(ringSprite(mk.col), mk.x - R, mk.y - R, R * 2, R * 2);
      }
      const ob = this.obj;
      if (ob && ob.has && this.vis(V, ob.x, ob.y, 80)) { const R = 52 * pulse; g.globalAlpha = 0.85; g.drawImage(ringSprite('#ffe040'), ob.x - R, ob.y - R, R * 2, R * 2); }
      g.globalAlpha = 1;
      // ---- roadblocks
      for (const rb of this.roadblocks) {
        if (!this.vis(V, rb.x, rb.y, 80)) continue;
        for (const b of rb.bars) { g.fillStyle = '#ff7a20'; g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); g.fillStyle = '#fff'; if (b.x1 - b.x0 > b.y1 - b.y0) g.fillRect((b.x0 + b.x1) / 2 - 3, b.y0, 6, b.y1 - b.y0); else g.fillRect(b.x0, (b.y0 + b.y1) / 2 - 3, b.x1 - b.x0, 6); }
      }
      // ---- drone spotlights on the ground
      for (const d of this.drones) {
        if (d.sr <= 0 || !this.vis(V, d.sx, d.sy, d.sr)) continue;
        g.fillStyle = d.lock > 0 ? 'rgba(255,60,60,0.28)' : 'rgba(255,255,210,0.22)';
        g.beginPath(); g.arc(d.sx, d.sy, d.sr, 0, TAU); g.fill();
      }
      // ---- pickups, drops, shards
      const bob = Math.sin(t * 4) * 3;
      for (const k of this.pickups) {
        if (k.t > 0 || !this.vis(V, k.x, k.y, 30)) continue;
        g.drawImage(iconSprite(k.w === 'heart' ? 'heart' : 'w' + k.w), k.x - 13, k.y - 13 + bob, 26, 26);
      }
      for (const d of this.drops) { if (d.dead || !this.vis(V, d.x, d.y, 30)) continue; g.drawImage(iconSprite(d.icon), d.x - 15, d.y - 15 + bob, 30, 30); }
      if (this.sideOn) {
        for (const s of C.shards) { if (!this.vis(V, s.x, s.y, 30) || this.save.shards.includes(s.id)) continue; g.drawImage(iconSprite('shard'), s.x - 14, s.y - 14 + bob, 28, 28); }
        for (const r of C.ramps) { if (r.stunt == null || !this.vis(V, r.x, r.y, 60) || this.save.jumps.includes(r.stunt)) continue; g.globalAlpha = 0.8; g.drawImage(iconSprite('jump'), r.x - r.dx * 50 - 12, r.y - r.dy * 50 - 12, 24, 24); g.globalAlpha = 1; }
      }
      // ---- people
      this.drawPeds(g, V);
      // ---- vehicles on the ground
      this.drawVehs(g, V, false);
      // ---- shots, thrown charges, sparks, smoke
      this.drawShots(g, V);
      this.wt(g, V);
      this.drawParts(g, V);
      // ---- shadows of things in the air
      if (this.gunship && this.vis(V, this.gunship.x, this.gunship.y, 200)) { const gs = this.gunship; g.globalAlpha = 0.5; g.drawImage(blobSpr(), gs.x + 30 - 60, gs.y + 40 - 30, 120, 60); g.globalAlpha = 1; }
      for (const d of this.drones) if (this.vis(V, d.x, d.y, 60)) g.drawImage(shadowSpr(), d.x + 14, d.y + 18, 26, 18);
      // ---- buildings: walls (batched) and roofs, low then high
      this.drawBuildings(g, V);
      // ---- tall props, things in the air
      this.wt(g, V);
      this.drawTall(g, V);
      this.drawVehs(g, V, true);
      this.drawAir(g, V);
      // ---- explosions
      this.wt(g, V);
      for (const b of this.booms) {
        if (!this.vis(V, b.x, b.y, b.r)) continue;
        const f = b.t / 0.6, R = b.r * (0.4 + f * 0.9);
        g.globalAlpha = (1 - f) * 0.9; g.drawImage(ringSprite(b.emp ? '#7ff0ff' : '#ffd060'), b.x - R, b.y - R, R * 2, R * 2);
      }
      g.globalAlpha = 1;
      // ---- night, lights, rain
      this.drawSky(g, V);
      // ---- world UI (screen space)
      g.setTransform(1, 0, 0, 1, 0, 0);
      this.drawWorldUI(g, V);
      g.restore();
    },

    drawLights(g, V) {
      const C = this.city;
      const i0 = clamp(Math.floor(V.x0 / BP), 0, NB), i1 = clamp(Math.ceil(V.x1 / BP), 0, NB), j0 = clamp(Math.floor(V.y0 / BP), 0, NB), j1 = clamp(Math.ceil(V.y1 / BP), 0, NB);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const n = C.node(i, j); if (!n.light) continue;
        const h = this.lightState(n, true), v = this.lightState(n, false);
        const ch = h === 0 ? '#3cff6a' : h === 1 ? '#ffc020' : '#ff3040', cv = v === 0 ? '#3cff6a' : v === 1 ? '#ffc020' : '#ff3040';
        g.fillStyle = '#16181c'; g.fillRect(n.x - RH - 9, n.y - RH - 9, 12, 12); g.fillRect(n.x + RH - 3, n.y + RH - 3, 12, 12); g.fillRect(n.x + RH - 3, n.y - RH - 9, 12, 12); g.fillRect(n.x - RH - 9, n.y + RH - 3, 12, 12);
        g.fillStyle = ch; g.fillRect(n.x - RH - 7, n.y + RH - 1, 8, 8); g.fillRect(n.x + RH - 1, n.y - RH - 7, 8, 8);
        g.fillStyle = cv; g.fillRect(n.x - RH - 7, n.y - RH - 7, 8, 8); g.fillRect(n.x + RH - 1, n.y + RH - 1, 8, 8);
      }
    },

    drawPeds(g, V) {
      const q = this.q;
      if (q >= 2) {
        const sh = shadowSpr();
        for (const p of this.peds) { if (p.hidden || p.dead || !this.vis(V, p.x, p.y, 20)) continue; g.drawImage(sh, p.x - 8 + 2 + p.z * 0.2, p.y - 5 + 3 + p.z * 0.3, 16, 11); }
      }
      for (const p of this.peds) {
        if (p.hidden || p.dead || !this.vis(V, p.x, p.y, 20)) continue;
        let fr = 0;
        const st = p.state;
        if (st === 'down') fr = 3; else if (st === 'dizzy') fr = 4; else if (st === 'swim') fr = 5;
        else { const sp = Math.abs(p.vx) + Math.abs(p.vy); if (sp > 15) { const k = Math.floor(p.anim) & 3; fr = k === 0 ? 1 : k === 2 ? 2 : 0; } }
        let ang = p.ang;
        if (p.pl && p.pl.rollT > 0) ang += p.pl.rollT * 30;
        const s = 1 + p.z * 0.004;
        if (p.alpha < 1) g.globalAlpha = Math.max(0, p.alpha);
        this.st(g, V, p.x, p.y - p.z * 0.25, ang, s);
        g.drawImage(pedSprite(p.look, fr), -15, -15);
        if (p.pl && p.pl.punchT > 0) { g.fillStyle = p.look.skin; g.fillRect(9, -2, 7, 5); }
        if (p.alpha < 1) g.globalAlpha = 1;
      }
    },

    drawVehs(g, V, air) {
      const K = PAR * V.Z / 0.85, night = nightAmt(this.tod), blink = (this.t * 6 | 0) & 1;
      for (const v of this.vehs) {
        if (v.dead || (v.z > 2) !== air) continue;
        if (!this.vis(V, v.x, v.y, 60)) continue;
        const wreck = v.mode === 'wreck';
        const T = v.T, spr2 = vehSprite(v.type, v.col, wreck), w = spr2.width, h = spr2.height;
        const hz = T.hover ? 5 + Math.sin(this.t * 4 + v.id) * 1.5 : 0;
        const z = v.z + hz, s = 1 + z * K;
        const x = V.cx + (v.x - V.cx) * s, y = V.cy + (v.y - V.cy) * s;
        // shadow
        if (this.q >= 1 || air) { const sh = vehShadow(v.type); this.st(g, V, v.x + 3 + z * 0.3, v.y + 4 + z * 0.45, v.ang, 1); g.drawImage(sh, -sh.width / 2, -sh.height / 2); }
        const sc = s * (air ? 1 + v.z * 0.0025 : 1);
        this.st(g, V, x, y, v.ang, sc);
        if (v.wheelie > 0.1) { g.translate(v.wheelie * 3, 0); g.scale(1 + v.wheelie * 0.12, 1); }
        g.drawImage(spr2, -w / 2, -h / 2);
        if (v.siren && !wreck) { const sb = blink ? sirenSpr() : sirenSpr2(); g.drawImage(sb, -5, -7); }
        if (T.taxi && !wreck) { g.fillStyle = this.act && this.act.kind === 'taxi' && this.act.p.car === v ? '#7dff7a' : '#fff6a0'; g.fillRect(-4, -3, 6, 6); }
        if (v.flash > 0) { v.flash -= 1 / 60; }
        if (v.engineOffT > 0 || v.empT > 0) { g.globalAlpha = 0.5 + 0.3 * blink; g.fillStyle = '#7ff0ff'; g.fillRect(-v.hl, -v.hw, v.hl * 2, v.hw * 2); g.globalAlpha = 1; }
        void night;
      }
    },

    drawShots(g, V) {
      this.wt(g, V);
      // bullets: one stroke per colour
      const cols = this.bcols || (this.bcols = []); cols.length = 0;
      for (const b of this.bul) if (b.life > 0 && cols.indexOf(b.col) < 0) cols.push(b.col);
      g.lineWidth = 3; g.lineCap = 'round';
      for (const col of cols) {
        g.strokeStyle = col; g.beginPath();
        for (const b of this.bul) { if (b.life <= 0 || b.col !== col || !this.vis(V, b.x, b.y, 40)) continue; g.moveTo(b.x - b.vx * 0.024, b.y - b.vy * 0.024); g.lineTo(b.x, b.y); }
        g.stroke();
      }
      g.lineCap = 'butt';
      for (const th of this.throws) {
        if (!this.vis(V, th.x, th.y, 30)) continue;
        g.drawImage(shadowSpr(), th.x - 6, th.y - 3, 12, 8);
        const y = th.y - th.z * 0.35, s = 5 + th.z * 0.02;
        g.fillStyle = '#222'; g.fillRect(th.x - s, y - s, s * 2, s * 2);
        g.fillStyle = th.k === W_STICKY ? ((this.t * (th.t < 0.8 ? 16 : 6) | 0) & 1 ? '#ff3050' : '#ffd0d0') : '#7ff0ff';
        g.fillRect(th.x - s * 0.5, y - s * 0.5, s, s);
      }
    },

    drawParts(g, V) {
      const P = this.parts.a, q = this.q;
      for (let i = 0; i < P.length; i++) {
        const p = P[i]; if (p.life <= 0) continue;
        if (q < 1 && (i & 1)) continue;
        if (!this.vis(V, p.x, p.y, 20)) continue;
        g.globalAlpha = clamp(p.life / p.max * 1.5, 0, 1); g.fillStyle = p.col;
        g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      const S = this.smoke.a;
      for (let pass = 1; pass <= 2; pass++) {
        if (pass === 2) g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < S.length; i++) {
          const p = S[i]; if (p.life <= 0 || p.k !== pass) continue;
          if (q < 2 && (i & 1) && pass === 1) continue;
          if (!this.vis(V, p.x, p.y, 40)) continue;
          g.globalAlpha = clamp(p.life / p.max, 0, 1) * (pass === 2 ? 0.9 : 1);
          const r = p.size; g.drawImage(puffSprite(p.col), p.x - r, p.y - r, r * 2, r * 2);
        }
      }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    },

    drawBuildings(g, V) {
      const C = this.city, cx = V.cx, cy = V.cy, K = PAR * V.Z / 0.85, q = this.q;
      const lo = this.visLo || (this.visLo = []), hi = this.visHi || (this.visHi = []);
      lo.length = 0; hi.length = 0;
      const m = 260;
      const bx0 = clamp(Math.floor((V.x0 - m) / BP), 0, NB - 1), bx1 = clamp(Math.floor((V.x1 + m) / BP), 0, NB - 1);
      const by0 = clamp(Math.floor((V.y0 - m) / BP), 0, NB - 1), by1 = clamp(Math.floor((V.y1 + m) / BP), 0, NB - 1);
      for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) {
        const b = C.blk(bx, by);
        for (const bl of b.blds) {
          const s = 1 + bl.h * K;
          const rx0 = cx + (bl.x0 - cx) * s, rx1 = cx + (bl.x1 - cx) * s, ry0 = cy + (bl.y0 - cy) * s, ry1 = cy + (bl.y1 - cy) * s;
          if (Math.max(bl.x1, rx1) < V.x0 || Math.min(bl.x0, rx0) > V.x1 || Math.max(bl.y1, ry1) < V.y0 || Math.min(bl.y0, ry0) > V.y1) continue;
          bl.rx0 = rx0; bl.rx1 = rx1; bl.ry0 = ry0; bl.ry1 = ry1;
          (bl.h < 70 ? lo : hi).push(bl);
        }
      }
      if (hi.length > 1) hi.sort((a, b) => a.h - b.h);
      this.nVis = lo.length + hi.length;
      this.wallPass(g, lo, V, q);
      this.roofPass(g, lo, V);
      this.wallPass(g, hi, V, q);
      this.roofPass(g, hi, V);
    },
    wallPass(g, list, V, q) {
      if (!list.length) return;
      const cx = V.cx, cy = V.cy;
      const B = this.wallB || (this.wallB = []), used = this.wallU || (this.wallU = []);
      used.length = 0;
      const win = this.winB || (this.winB = []); win.length = 0;
      const push = (si, a, b, c, d, e, f, h, i) => { let arr = B[si]; if (!arr) arr = B[si] = []; if (!arr.length) used.push(si); arr.push(a, b, c, d, e, f, h, i); };
      const night = nightAmt(this.tod) > 0.3;
      for (const bl of list) {
        if (bl.cover) continue;
        const side = bl.wall * 2, front = side + 1;
        const { x0, y0, x1, y1, rx0, rx1, ry0, ry1 } = bl;
        let n = 0;
        if (bl.h >= 50 && q >= 2) n = Math.min(5, Math.floor(bl.h / 34));
        if (cx > x1) { push(side, x1, y0, x1, y1, rx1, ry1, rx1, ry0); if (n) this.winQuads(win, x1, y0, x1, y1, rx1, ry0, rx1, ry1, n); }
        else if (cx < x0) { push(side, x0, y0, x0, y1, rx0, ry1, rx0, ry0); if (n) this.winQuads(win, x0, y0, x0, y1, rx0, ry0, rx0, ry1, n); }
        if (cy > y1) { push(front, x0, y1, x1, y1, rx1, ry1, rx0, ry1); if (n) this.winQuads(win, x0, y1, x1, y1, rx0, ry1, rx1, ry1, n); }
        else if (cy < y0) { push(side, x0, y0, x1, y0, rx1, ry0, rx0, ry0); if (n) this.winQuads(win, x0, y0, x1, y0, rx0, ry0, rx1, ry0, n); }
      }
      for (const si of used) {
        const a = B[si]; g.fillStyle = WALLSH[si]; g.beginPath();
        for (let k = 0; k < a.length; k += 8) { g.moveTo(a[k], a[k + 1]); g.lineTo(a[k + 2], a[k + 3]); g.lineTo(a[k + 4], a[k + 5]); g.lineTo(a[k + 6], a[k + 7]); g.closePath(); }
        g.fill(); a.length = 0;
      }
      if (win.length) {
        g.fillStyle = night ? 'rgba(255,214,130,0.55)' : 'rgba(210,235,255,0.2)'; g.beginPath();
        for (let k = 0; k < win.length; k += 8) { g.moveTo(win[k], win[k + 1]); g.lineTo(win[k + 2], win[k + 3]); g.lineTo(win[k + 4], win[k + 5]); g.lineTo(win[k + 6], win[k + 7]); g.closePath(); }
        g.fill();
      }
    },
    // window bands on a wall: base edge (a,b) -> roof edge (ra,rb)
    winQuads(out, ax, ay, bx, by, rax, ray, rbx, rby, n) {
      for (let f = 1; f <= n; f++) {
        const t0 = f / (n + 1) - 0.06, t1 = t0 + 0.07;
        out.push(lerp(ax, rax, t0), lerp(ay, ray, t0), lerp(bx, rbx, t0), lerp(by, rby, t0), lerp(bx, rbx, t1), lerp(by, rby, t1), lerp(ax, rax, t1), lerp(ay, ray, t1));
      }
    },
    roofPass(g, list, V) {
      const C = this.city, f = C.frame;
      for (const bl of list) {
        let e = ROOFS.get(bl.id);
        if (!e && this.roofBudget > 0) {
          this.roofBudget--;
          if (ROOFS.size >= ROOF_MAX) { let ok = -1, ou = 1e15; for (const [k, v] of ROOFS) if (v.used < ou) { ou = v.used; ok = k; } if (ok >= 0) ROOFS.delete(ok); }
          e = { cv: roofCanvas(bl), used: f }; ROOFS.set(bl.id, e);
        }
        const under = bl.cover && (V.cov[0] === bl || V.cov[1] === bl);
        if (under) g.globalAlpha = 0.25;
        else if (bl.cover) g.globalAlpha = 0.92;
        if (e) { e.used = f; g.drawImage(e.cv, bl.rx0, bl.ry0, bl.rx1 - bl.rx0, bl.ry1 - bl.ry0); }
        else { g.fillStyle = bl.roof; g.fillRect(bl.rx0, bl.ry0, bl.rx1 - bl.rx0, bl.ry1 - bl.ry0); }
        if (bl.cover) g.globalAlpha = 1;
      }
    },

    drawTall(g, V) {
      const C = this.city, K = PAR * V.Z / 0.85, t = this.t;
      // container cranes
      for (const cr of C.cranes) {
        if (!this.vis(V, cr.x, cr.y, cr.len)) continue;
        const s = 1 + 170 * K, x = V.cx + (cr.x - V.cx) * s, y = V.cy + (cr.y - V.cy) * s, a = cr.ang + Math.sin(t * 0.12 + cr.ph) * 0.5;
        this.st(g, V, cr.x + 60, cr.y + 80, a, 1); g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(-cr.len * 0.3, -8, cr.len, 16);
        this.st(g, V, x, y, a, s);
        g.fillStyle = '#e8b020'; g.fillRect(-cr.len * 0.3, -8, cr.len, 16);
        g.fillStyle = '#b08010'; for (let k = -cr.len * 0.3; k < cr.len * 0.7; k += 26) g.fillRect(k, -8, 4, 16);
        g.fillStyle = '#5a5a60'; g.fillRect(-cr.len * 0.3, -14, 50, 28);
        g.fillStyle = '#e8e8e8'; g.fillRect(-8, -12, 22, 24);
        const tr = cr.len * (0.35 + 0.25 * Math.sin(t * 0.2 + cr.ph)); g.fillStyle = '#333'; g.fillRect(tr, -6, 12, 12);
      }
      // the wheel on the boardwalk
      const wh = C.wheel;
      if (wh && this.vis(V, wh.x, wh.y, wh.r + 60)) {
        const s = 1 + 60 * K, x = V.cx + (wh.x - V.cx) * s, y = V.cy + (wh.y - V.cy) * s;
        this.st(g, V, x, y, t * 0.15, s);
        g.strokeStyle = '#e8e8f0'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, wh.r, 0, TAU);
        for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; g.moveTo(0, 0); g.lineTo(Math.cos(a) * wh.r, Math.sin(a) * wh.r); }
        g.stroke();
        for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; g.fillStyle = ['#ff4fd8', '#2ad4ff', '#ffe040', '#7dff5a'][k & 3]; g.fillRect(Math.cos(a) * wh.r - 7, Math.sin(a) * wh.r - 7, 14, 14); }
        g.fillStyle = '#444'; g.fillRect(-10, -10, 20, 20);
      }
      // HALO holograms
      if (C.holo) for (const h of C.holo) {
        if (!this.vis(V, h.x, h.y, 200)) continue;
        const s = 1 + 150 * K, x = V.cx + (h.x - V.cx) * s, y = V.cy + (h.y - V.cy) * s;
        this.wt(g, V); g.globalAlpha = 0.6 + 0.25 * Math.sin(t * 9) * Math.sin(t * 2.3);
        g.drawImage(holoSpr(), x - 100 * s, y - 40 * s, 200 * s, 80 * s); g.globalAlpha = 1;
      }
    },

    drawAir(g, V) {
      const K = PAR * V.Z / 0.85, t = this.t;
      for (const d of this.drones) {
        if (!this.vis(V, d.x, d.y, 80)) continue;
        const s = 1 + 130 * K, x = V.cx + (d.x - V.cx) * s, y = V.cy + (d.y - V.cy) * s;
        if (d.sr > 0 && this.q >= 2) { this.wt(g, V); g.fillStyle = d.lock > 0 ? 'rgba(255,80,80,0.12)' : 'rgba(255,255,220,0.1)'; g.beginPath(); g.moveTo(x - 6, y); g.lineTo(d.sx - d.sr * 0.7, d.sy); g.lineTo(d.sx + d.sr * 0.7, d.sy); g.lineTo(x + 6, y); g.closePath(); g.fill(); }
        this.st(g, V, x, y, d.ang + (d.blindT > 0 ? t * 8 : 0), s);
        g.drawImage(droneSpr(), -24, -24);
        g.fillStyle = (t * 4 | 0) & 1 ? '#ff2848' : '#2860ff'; g.fillRect(-3, -3, 6, 6);
      }
      const gs = this.gunship;
      if (gs && this.vis(V, gs.x, gs.y, 220)) {
        const s = 1 + gs.h * K * 0.9, x = V.cx + (gs.x - V.cx) * s, y = V.cy + (gs.y - V.cy) * s;
        this.st(g, V, x, y, gs.ang, s);
        g.drawImage(gunSpr(), -80, -55);
        if (gs.stunT > 0 && ((t * 10) | 0) & 1) { g.globalAlpha = 0.5; g.fillStyle = '#7ff0ff'; g.fillRect(-40, -22, 80, 44); g.globalAlpha = 1; }
        this.st(g, V, x + Math.cos(gs.ang) * 4, y + Math.sin(gs.ang) * 4, t * (gs.stunT > 0 ? 4 : 24), s);
        g.drawImage(rotorSpr(), -75, -75);
        if (gs.lockT > 0) {
          this.wt(g, V);
          const R = 30 + gs.lockT * 50; g.globalAlpha = 0.9;
          g.drawImage(reticleSpr('#ff3050'), gs.lx - R, gs.ly - R, R * 2, R * 2);
          g.strokeStyle = 'rgba(255,48,80,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(gs.lx, gs.ly); g.stroke();
          g.globalAlpha = 1;
        }
      }
    },

    drawSky(g, V) {
      const night = nightAmt(this.tod), dusk = duskAmt(this.tod), rain = this.rainA;
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (dusk > 0.02) { g.fillStyle = `rgba(255,110,40,${(dusk * 0.16).toFixed(3)})`; g.fillRect(V.x, V.y, V.w, V.h); }
      const dark = night * 0.5 + rain * 0.1;
      if (dark > 0.02) { g.fillStyle = `rgba(8,12,40,${dark.toFixed(3)})`; g.fillRect(V.x, V.y, V.w, V.h); }
      if (night > 0.2) this.drawGlow(g, V, night);
      if (rain > 0.05) {
        // rain: short screen-space streaks (cheap fill area, one colour)
        g.setTransform(1, 0, 0, 1, 0, 0);
        const R = this.rainP || (this.rainP = (() => { const r = seeded(7), a = new Float32Array(160 * 3); for (let k = 0; k < a.length; k += 3) { a[k] = r(); a[k + 1] = r(); a[k + 2] = 0.7 + r() * 0.6; } return a; })());
        const n = Math.round((40 + this.q * 20) * rain * (this.vlist.length > 1 ? 0.8 : 1)) * 3, t = this.t, sx = V.cx * V.Z * 0.35, sy = V.cy * V.Z * 0.35;
        g.fillStyle = 'rgba(200,220,255,0.42)';
        for (let k = 0; k < n; k += 3) {
          const x = V.x + ((R[k] * V.w - sx + t * 40) % V.w + V.w) % V.w, y = V.y + ((R[k + 1] * V.h - sy + t * 1100 * R[k + 2]) % V.h + V.h) % V.h;
          g.fillRect(x, y, 2, 22 * R[k + 2]);
        }
      }
    },
    drawGlow(g, V, night) {
      const C = this.city, q = this.q, t = this.t;
      this.wt(g, V);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = Math.min(1, night * 1.3);
      // street lamps
      const lamp = GLOW_LAMP();
      const bx0 = clamp(Math.floor(V.x0 / BP), 0, NB - 1), bx1 = clamp(Math.floor(V.x1 / BP), 0, NB - 1);
      const by0 = clamp(Math.floor(V.y0 / BP), 0, NB - 1), by1 = clamp(Math.floor(V.y1 / BP), 0, NB - 1);
      let n = 0;
      for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) {
        const b = C.blk(bx, by);
        for (const p of b.props) {
          if (p.k !== 'lamp' || !this.vis(V, p.x, p.y, 70)) continue;
          if (q < 2 && (n++ & 1)) continue;
          g.drawImage(lamp, p.x - 46, p.y - 46, 92, 92);
        }
        // neon roofs
        for (const bl of b.blds) {
          if (!bl.neon || bl.rx0 === undefined || !this.vis(V, (bl.x0 + bl.x1) / 2, (bl.y0 + bl.y1) / 2, 200)) continue;
          const w = bl.rx1 - bl.rx0, h = bl.ry1 - bl.ry0, R = Math.max(w, h) * 0.75;
          g.drawImage(glowSprite(rgba(bl.neon, 0.5), 48), (bl.rx0 + bl.rx1) / 2 - R, (bl.ry0 + bl.ry1) / 2 - R, R * 2, R * 2);
        }
      }
      // vehicles: headlights, sirens, fire
      const hl = headlightSprite(), blink = (t * 6 | 0) & 1;
      for (const v of this.vehs) {
        if (v.dead || !this.vis(V, v.x, v.y, 160)) continue;
        if (v.burnT > 0) { const R = 60 + Math.sin(t * 20 + v.id) * 8; g.drawImage(GLOW_FIRE(), v.x - R, v.y - R, R * 2, R * 2); }
        if (v.siren && v.mode !== 'wreck') { g.drawImage(blink ? GLOW_RED() : GLOW_BLUE(), v.x - 40, v.y - 40, 80, 80); }
        if ((v.driver || v.mode === 'lane') && v.hp > 0 && v.mode !== 'wreck' && v.engineOffT <= 0 && v.empT <= 0) {
          this.st(g, V, v.x, v.y, v.ang, v.T.bike ? 0.6 : 1); g.drawImage(hl, v.hl - 6, -45);
          this.wt(g, V);
        }
      }
      for (const b of this.booms) { const R = b.r * 2 * (1 - b.t / 0.6); if (R > 1) g.drawImage(b.emp ? GLOW_BLUE() : GLOW_FIRE(), b.x - R, b.y - R, R * 2, R * 2); }
      g.globalAlpha = Math.min(1, night) * 0.45;
      for (const d of this.drones) if (d.sr > 0) g.drawImage(GLOW_WHITE(), d.sx - d.sr, d.sy - d.sr, d.sr * 2, d.sr * 2);
      for (const p of this.players) if (!p.car && p.active && this.vis(V, p.x, p.y, 60)) g.drawImage(GLOW_LAMP(), p.x - 40, p.y - 40, 80, 80);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    },

    // ---------------------------------------------------------------- world-space UI
    drawWorldUI(g, V) {
      const t = this.t, bob = Math.sin(t * 4) * 4;
      // markers' icons
      for (const mk of this.markers) {
        if (!this.vis(V, mk.x, mk.y, 40)) continue;
        const x = this.sx(V, mk.x), y = this.sy(V, mk.y);
        g.drawImage(iconSprite(mk.icon), x - 18, y - 46 + bob);
        if (mk.label && mk.kind !== 'shop' && this.anyNear(V, mk.x, mk.y, 260)) text(g, mk.label, x, y - 62 + bob, 15, '#fff', 'center');
      }
      // mission hackables and targets
      const m = this.mission;
      if (m && m.hackables) for (const h of m.hackables) { if (h.done || !this.vis(V, h.x, h.y, 40)) continue; const x = this.sx(V, h.x), y = this.sy(V, h.y); g.drawImage(reticleSpr('#7ff0ff'), x - 28, y - 28); g.drawImage(iconSprite('relay'), x - 14, y - 44 + bob, 28, 28); }
      for (const v of this.vehs) if (v.tag === 'target' && !v.dead && this.vis(V, v.x, v.y, 40)) g.drawImage(iconSprite(v.driver && v.driver.isPlayer ? 'goal' : 'target'), this.sx(V, v.x) - 13, this.sy(V, v.y) - 44 + bob, 26, 26);
      const a = this.act;
      if (a && a.kind === 'taxi' && a.fare && !a.dest && this.vis(V, a.fare.x, a.fare.y, 40)) g.drawImage(iconSprite('taxi'), this.sx(V, a.fare.x) - 13, this.sy(V, a.fare.y) - 40 + bob, 26, 26);
      if (a && a.racers) for (const r of a.racers) if (!r.dead && this.vis(V, r.x, r.y, 30)) { g.fillStyle = '#ff4fd8'; g.fillRect(this.sx(V, r.x) - 3, this.sy(V, r.y) - 26, 6, 6); }
      // search area
      for (const team of this.teams) {
        if (!team.searching || team.heat < 1) continue;
        if (!V.pls.some((p) => p.team === team)) continue;
        const R = this.searchR(team) * V.Z;
        g.strokeStyle = (t * 3 | 0) & 1 ? 'rgba(255,140,40,0.55)' : 'rgba(255,60,60,0.4)'; g.lineWidth = 4;
        g.beginPath(); g.arc(this.sx(V, team.lastX), this.sy(V, team.lastY), R, 0, TAU); g.stroke();
      }
      // players: ring, aim, hack target
      for (const p of this.players) {
        if (!this.vis(V, p.x, p.y, 80)) continue;
        const x = this.sx(V, p.x), y = this.sy(V, p.y), R = (p.car ? p.car.hl + 8 : 15) * V.Z;
        g.globalAlpha = p.state === 'ok' ? 0.75 : 0.35; g.drawImage(ringSprite(p.col), x - R, y - R, R * 2, R * 2); g.globalAlpha = 1;
        if (this.players.length > 1) text(g, p.i ? 'P2' : 'P1', x, y - R - 12, 14, p.col, 'center');
        if (!V.pls.includes(p) || p.state !== 'ok') continue;
        if (p.aimOn && (!p.car || p.car.driver !== p || p.ctl.held.X)) { const ax = x + Math.cos(p.aimA) * 120 * V.Z, ay = y + Math.sin(p.aimA) * 120 * V.Z; g.drawImage(aimSpr(p.col), ax - 12, ay - 12); }
        const h = p.hackTgt;
        if (h) {
          const ht = h.kind === 'drone' ? 130 : h.kind === 'gunship' ? h.o.h * 0.9 : 0, k = 1 + ht * PAR * V.Z / 0.85;
          const hx = this.sx(V, V.cx + (h.o.x - V.cx) * k), hy = this.sy(V, V.cy + (h.o.y - V.cy) * k), ready = p.hackCd <= 0;
          const big = h.kind !== 'light' && !(h.kind === 'car' && !h.o.T.cop && h.o.tag !== 'target' && !h.o.hasPlayer());
          g.globalAlpha = ready ? (big ? 1 : 0.45) : 0.3;
          const s = (big ? 1 : 0.6) * (1 + Math.sin(t * 6) * 0.08); g.drawImage(reticleSpr('#7ff0ff'), hx - 28 * s, hy - 28 * s, 56 * s, 56 * s);
          if (ready && big) text(g, 'L1 HACK', hx, hy + 38, 13, '#7ff0ff', 'center');
          g.globalAlpha = 1;
        }
        if (p.zap) { g.strokeStyle = '#7ff0ff'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(this.sx(V, p.zap.x), this.sy(V, p.zap.y)); g.stroke(); }
      }
      // objective: icon on target or arrow at the edge
      const ob = this.obj;
      if (ob && ob.has) {
        const x = this.sx(V, ob.x), y = this.sy(V, ob.y);
        const m2 = 46;
        if (x > V.x + m2 && x < V.x + V.w - m2 && y > V.y + m2 && y < V.y + V.h - m2) g.drawImage(iconSprite(ob.icon || 'goal'), x - 18, y - 50 + bob);
        else {
          const ox = V.ox, oy = V.oy, ang = Math.atan2(y - oy, x - ox);
          const kx = (V.w / 2 - m2) / Math.max(1e-3, Math.abs(Math.cos(ang))), ky = (V.h / 2 - m2) / Math.max(1e-3, Math.abs(Math.sin(ang))), k = Math.min(kx, ky);
          const ex = ox + Math.cos(ang) * k, ey = oy + Math.sin(ang) * k;
          g.setTransform(Math.cos(ang), Math.sin(ang), -Math.sin(ang), Math.cos(ang), ex, ey); g.drawImage(arrowSprite('#ffe040'), -4, -20);
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.drawImage(iconSprite(ob.icon || 'goal'), ex - Math.cos(ang) * 30 - 15, ey - Math.sin(ang) * 30 - 15, 30, 30);
          const P0 = V.pls[0]; if (P0) { const d = Math.hypot(ob.x - P0.x, ob.y - P0.y); text(g, d > 1000 ? (d / 1000).toFixed(1) + 'km' : Math.round(d / 10) * 10 + 'm', ex - Math.cos(ang) * 30, ey - Math.sin(ang) * 30 + 24, 13, '#ffe040', 'center'); }
        }
      }
    },
    anyNear(V, x, y, r) { for (const p of V.pls) if (Math.abs(p.x - x) < r && Math.abs(p.y - y) < r) return true; return false; },

    // ---------------------------------------------------------------- HUD
    drawHud(g, p, R, split) {
      const team = p.team, x0 = R.x, y0 = R.y, w = R.w, h = R.h, small = split;
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
      if (p.phone) { this.drawPhone(g, p, R, split); return; }
      // cash and stream
      text(g, fmtCash(team.cash), x0 + 18, y0 + 26, small ? 24 : 30, '#7dff7a', 'left', { head: true });
      g.drawImage(panelImg(small ? 184 : 214, 30, 'rgba(8,10,24,0.72)', false), x0 + 12, y0 + 46);
      g.fillStyle = (this.t * 2 | 0) & 1 ? '#ff3050' : '#a01830'; g.fillRect(x0 + 24, y0 + 56, 10, 10);
      text(g, 'LIVE', x0 + 40, y0 + 61, 14, '#ff6070', 'left', { head: true });
      g.font = `bold 17px ${BODY_FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      g.fillText(fmtK(team.viewers), x0 + 86, y0 + 62);
      const mult = this.cashMult(team);
      if (mult > 1.05) { g.fillStyle = '#ffe040'; g.fillText('x' + mult.toFixed(1) + ' $', x0 + (small ? 138 : 150), y0 + 62); }
      // heat flames (or the HALO badge for the chaser in Heat Run)
      const fx = x0 + w - 16 - 5 * 28;
      if (p.role === 'cop') { text(g, 'YOU ARE HALO', x0 + w - 18, y0 + 26, 20, '#2ad4ff', 'right', { head: true }); }
      else {
        const lvl = Math.floor(team.heat), flash = team.searching && ((this.t * 3 | 0) & 1);
        for (let i = 0; i < 5; i++) { if (flash && i < lvl) g.globalAlpha = 0.45; g.drawImage(flameIcon(i < lvl), fx + i * 28, y0 + 10); g.globalAlpha = 1; }
        if (team.searching) text(g, 'SEARCHING', x0 + w - 18, y0 + 52, 13, '#ffb060', 'right');
      }
      // chat ticker
      this.drawChat(g, team, x0 + w - (small ? 252 : 290), y0 + (team.searching ? 66 : 54), small ? 3 : 4);
      // objective
      if (this.obj && this.obj.text) {
        const oy = y0 + (small ? 150 : 26);
        const tw = Math.min(w - 40, small ? 600 : 620);
        g.fillStyle = 'rgba(8,10,24,0.62)'; g.fillRect(x0 + (w - tw) / 2, oy - 17, tw, 34);
        text(g, this.obj.text, x0 + w / 2, oy, small ? 15 : 18, '#ffe9a0', 'center');
        if (this.obj.prog != null) { const pw = tw - 20; g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(x0 + (w - pw) / 2, oy + 13, pw, 4); g.fillStyle = '#ffe040'; g.fillRect(x0 + (w - pw) / 2, oy + 13, pw * clamp(this.obj.prog, 0, 1), 4); }
      }
      // radio popup
      if (p.radioT > 0 && p.car) {
        const st = this.radioIdx < STATIONS.length ? STATIONS[this.radioIdx] : null;
        g.globalAlpha = clamp(p.radioT * 2, 0, 1);
        const ry = y0 + (small ? 196 : 76);
        g.drawImage(panelImg(300, 48, 'rgba(8,10,24,0.8)', 'rgba(255,255,255,0.25)'), x0 + w / 2 - 150, ry);
        text(g, st ? '♫ ' + st.name : 'RADIO OFF', x0 + w / 2, ry + 18, 17, '#fff', 'center', { head: true });
        if (st) text(g, st.tag, x0 + w / 2, ry + 36, 12, '#9cf', 'center');
        g.globalAlpha = 1;
      }
      // banners
      let by = y0 + h * 0.3;
      for (const b of p.bans) {
        g.globalAlpha = clamp(b.t * 3, 0, 1);
        const sz = small ? Math.min(b.size, 40) : b.size;
        text(g, b.str, x0 + w / 2, by, sz, b.col, 'center', { head: sz >= 30 });
        by += sz * 1.15;
      }
      g.globalAlpha = 1;
      // busted meter
      if (p.boxT > 0.05 && p.state === 'ok') {
        const bw = 240, bx = x0 + w / 2 - bw / 2, byy = y0 + h * 0.62;
        g.fillStyle = 'rgba(8,10,24,0.8)'; g.fillRect(bx - 4, byy - 4, bw + 8, 22);
        g.fillStyle = '#2ad4ff'; g.fillRect(bx, byy, bw * clamp(p.boxT / 2.4, 0, 1), 14);
        text(g, 'BOXED IN! MOVE!', x0 + w / 2, byy - 16, 18, '#7ff0ff', 'center', { head: true });
      }
      // minimap
      const S = small ? 150 : 186;
      this.drawMini(g, p, x0 + 16, y0 + h - S - 16, S);
      // vehicle / health / weapon box
      this.drawStatus(g, p, x0 + w - (small ? 200 : 232) - 14, y0 + h - 108, small ? 200 : 232);
      // phone message
      this.drawMsg(g, R, split);
      // knocked out / detained
      if (p.state !== 'ok') {
        g.fillStyle = p.state === 'ko' ? 'rgba(80,0,0,0.25)' : 'rgba(0,40,80,0.3)'; g.fillRect(x0, y0, w, h);
        if (this.mode !== 'Heat Run') text(g, `Back in ${Math.max(0, Math.ceil(p.stateT))}...`, x0 + w / 2, y0 + h * 0.5, 22, '#fff', 'center');
      }
    },
    drawChat(g, team, x, y, n) {
      const nw = this.nameW || (this.nameW = new Map());
      for (let i = 0; i < Math.min(n, team.chat.length); i++) {
        const c = team.chat[i];
        const a = clamp(1 - (c.t - 7) / 2, 0, 1) * clamp(c.t * 4, 0, 1); if (a <= 0) continue;
        g.globalAlpha = a;
        const yy = y + i * 21;
        let w = nw.get(c.u); if (w === undefined) { g.font = `bold 13px ${BODY_FONT}`; w = g.measureText(c.u).width; nw.set(c.u, w); }
        text(g, c.u, x, yy, 13, c.c, 'left');
        text(g, c.m, x + w + 8, yy, 13, '#fff', 'left', { weight: 'normal' });
      }
      g.globalAlpha = 1;
    },
    drawStatus(g, p, x, y, w) {
      g.drawImage(panelImg(w, 94, 'rgba(8,10,24,0.72)', false), x, y);
      const W2 = WEAPONS[p.w];
      g.drawImage(p.w === W_FIST ? fistIcon() : iconSprite('w' + p.w), x + 8, y + 8);
      text(g, W2.name, x + 50, y + 18, 14, W2.col || '#fff', 'left');
      if (p.w) { g.font = `bold 15px ${BODY_FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(String(p.ammo[p.w]), x + 50, y + 36); }
      // L1 status
      const team = p.team;
      if (p.hackCd > 0) { g.fillStyle = 'rgba(127,240,255,0.25)'; g.fillRect(x + w - 74, y - 12, 64, 7); g.fillStyle = '#7ff0ff'; g.fillRect(x + w - 74, y - 12, 64 * (1 - p.hackCd / 4.5), 7); text(g, 'L1', x + w - 88, y - 9, 11, '#7ff0ff', 'center'); }
      else if (team.heat >= 1 && !p.hackTgt && p.role !== 'cop') text(g, p.spoofCd > 0 ? `L1 SPOOF ${Math.ceil(p.spoofCd)}s` : 'L1: SPOOF A HEAT LEVEL', x + w - 6, y - 10, 13, p.spoofCd > 0 ? '#8ab' : '#7ff0ff', 'right');
      const v = p.car;
      if (v) {
        const kmh = Math.round(Math.abs(v.fwd) * 0.36);
        g.font = `bold 30px ${HEAD_FONT}`; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(String(kmh), x + w - 46, y + 50);
        text(g, 'km/h', x + w - 10, y + 54, 12, '#aaa', 'right');
        const hp = clamp(v.hp / v.maxHp, 0, 1);
        g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x + 10, y + 64, w - 20, 8); g.fillStyle = hp > 0.5 ? '#7dff7a' : hp > 0.25 ? '#ffc020' : '#ff4040'; g.fillRect(x + 10, y + 64, (w - 20) * hp, 8);
        if (v.T.nitro) { g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x + 10, y + 78, w - 20, 6); g.fillStyle = v.nitroOn ? '#ffffff' : '#2ad4ff'; g.fillRect(x + 10, y + 78, (w - 20) * v.nitro, 6); }
        else text(g, v.T.name, x + 10, y + 82, 11, '#aaa', 'left');
      } else {
        const hp = clamp(p.hp / 100, 0, 1);
        text(g, 'HEALTH', x + 10, y + 58, 11, '#aaa', 'left');
        g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x + 10, y + 68, w - 20, 10); g.fillStyle = hp > 0.5 ? '#ff6080' : '#ff3040'; g.fillRect(x + 10, y + 68, (w - 20) * hp, 10);
      }
    },
    drawMini(g, p, x, y, S) {
      const C = this.city, span = S * 14, sc = S / span;
      const cx = p.x, cy = p.y, wx0 = cx - span / 2, wy0 = cy - span / 2;
      const team = p.team;
      const hot = team.heat >= 1 && p.role !== 'cop';
      g.fillStyle = hot ? ((this.t * 3 | 0) & 1 ? '#ff3050' : '#2860ff') : 'rgba(255,255,255,0.35)';
      g.fillRect(x - 4, y - 4, S + 8, S + 8);
      g.fillStyle = '#1c4f84'; g.fillRect(x, y, S, S);
      const sx0 = wx0 / GC, sy0 = wy0 / GC, sw = span / GC;
      const a0 = Math.max(0, sx0), b0 = Math.max(0, sy0), a1 = Math.min(GN, sx0 + sw), b1 = Math.min(GN, sy0 + sw);
      if (a1 > a0 && b1 > b0) g.drawImage(C.mm, a0, b0, a1 - a0, b1 - b0, x + (a0 - sx0) * GC * sc, y + (b0 - sy0) * GC * sc, (a1 - a0) * GC * sc, (b1 - b0) * GC * sc);
      const mx = (wx) => x + (wx - wx0) * sc, my = (wy) => y + (wy - wy0) * sc;
      const inside = (X, Y) => X > x + 2 && X < x + S - 2 && Y > y + 2 && Y < y + S - 2;
      // search area
      if (team.searching && team.heat >= 1) { g.strokeStyle = 'rgba(255,140,40,0.9)'; g.lineWidth = 2; g.beginPath(); g.arc(mx(team.lastX), my(team.lastY), this.searchR(team) * sc, 0, TAU); g.stroke(); }
      // HALO units
      const blink = (this.t * 4 | 0) & 1;
      for (const v of this.vehs) {
        if (!v.T.cop || v.dead || !v.driver || v.driver.isPlayer) continue;
        const X = mx(v.x), Y = my(v.y); if (!inside(X, Y)) continue;
        g.fillStyle = v.chase ? (blink ? '#ff3050' : '#2860ff') : '#9ab'; g.fillRect(X - 3, Y - 3, 6, 6);
      }
      for (const d of this.drones) { const X = mx(d.x), Y = my(d.y); if (inside(X, Y)) { g.fillStyle = '#ff8040'; g.fillRect(X - 2, Y - 2, 4, 4); } }
      if (this.gunship) { const X = mx(this.gunship.x), Y = my(this.gunship.y); if (inside(X, Y)) { g.fillStyle = '#ff3050'; g.fillRect(X - 5, Y - 5, 10, 10); } }
      for (const v of this.vehs) if (v.tag === 'target' && !v.dead) { const X = clamp(mx(v.x), x + 6, x + S - 6), Y = clamp(my(v.y), y + 6, y + S - 6); g.drawImage(iconSprite('target'), X - 8, Y - 8, 16, 16); }
      // markers
      for (const mk of this.markers) {
        let X = mx(mk.x), Y = my(mk.y);
        const edge = mk.kind === 'mission' || mk.kind === 'extract';
        if (!inside(X, Y)) { if (!edge) continue; X = clamp(X, x + 8, x + S - 8); Y = clamp(Y, y + 8, y + S - 8); }
        g.drawImage(iconSprite(mk.icon), X - 9, Y - 9, 18, 18);
      }
      const ob = this.obj;
      if (ob && ob.has) { const X = clamp(mx(ob.x), x + 8, x + S - 8), Y = clamp(my(ob.y), y + 8, y + S - 8); g.drawImage(iconSprite(ob.icon || 'goal'), X - 10, Y - 10, 20, 20); }
      // players
      for (const o of this.players) {
        const X = clamp(mx(o.x), x + 6, x + S - 6), Y = clamp(my(o.y), y + 6, y + S - 6);
        const a = o.car ? o.car.ang : o.ped.ang;
        g.setTransform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), X, Y); g.drawImage(arrowSprite(o.col), -11, -11, 22, 22);
        g.setTransform(1, 0, 0, 1, 0, 0);
      }
    },
    drawMsg(g, R, split) {
      const m = this.msg; if (!m) return;
      const w = split ? R.w - 30 : 660, h = 96;
      const key = 'L' + w;
      if (!m[key]) {
        g.font = `bold 16px ${BODY_FONT}`;
        const words = m.text.split(' '), lines = []; let cur = '';
        for (const wd of words) { const tst = cur ? cur + ' ' + wd : wd; if (g.measureText(tst).width > w - 110 && cur) { lines.push(cur); cur = wd; } else cur = tst; }
        if (cur) lines.push(cur);
        m[key] = lines.slice(0, 3);
      }
      const x = R.x + (R.w - w) / 2, y = split ? R.y + R.h - 140 - h - 30 : R.y + R.h - h - 14;
      g.globalAlpha = clamp(m.t * 3, 0, 1);
      g.drawImage(panelImg(w, h, 'rgba(10,8,26,0.88)', WHO_COL[m.who] || '#fff'), x, y);
      g.drawImage(portrait(m.who), x + 12, y + 12);
      text(g, WHO[m.who] || m.who, x + 96, y + 18, 14, WHO_COL[m.who] || '#fff', 'left', { head: true });
      const L = m[key];
      for (let i = 0; i < L.length; i++) text(g, L[i], x + 96, y + 40 + i * 20, 16, '#fff', 'left', { outline: false });
      g.globalAlpha = 1;
    },
    drawPhone(g, p, R, split) {
      const C = this.city;
      g.fillStyle = 'rgba(5,8,20,0.82)'; g.fillRect(R.x, R.y, R.w, R.h);
      const S = split ? Math.min(R.w - 40, 420) : 580;
      const mx0 = split ? R.x + (R.w - S) / 2 : R.x + 50, my0 = split ? R.y + 50 : R.y + (R.h - S) / 2 + 10;
      text(g, 'PORT SOLACE', mx0, my0 - 22, 20, '#fff', 'left', { head: true });
      const hh = Math.floor(this.tod), mm = Math.floor((this.tod - hh) * 60);
      text(g, `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}  ${this.rain ? 'RAIN' : 'CLEAR'}`, mx0 + S, my0 - 22, 15, '#9cf', 'right');
      g.fillStyle = '#fff'; g.fillRect(mx0 - 3, my0 - 3, S + 6, S + 6);
      g.drawImage(C.mm, mx0, my0, S, S);
      const sc = S / WORLD, X = (x) => mx0 + x * sc, Y = (y) => my0 + y * sc;
      const seen = this.distSeen || (this.distSeen = new Set()); seen.clear();
      for (const [d, cx, cy] of CENTERS) { if (seen.has(d)) continue; seen.add(d); text(g, DISTRICTS[d].name.toUpperCase(), X(cx * BP), Y(cy * BP), split ? 11 : 13, DISTRICTS[d].col, 'center', { head: true }); }
      if (this.sideOn) {
        g.fillStyle = '#7ffcff'; for (const s of C.shards) if (!this.save.shards.includes(s.id)) g.fillRect(X(s.x) - 2, Y(s.y) - 2, 4, 4);
        g.fillStyle = '#ff8a20'; for (const r of C.ramps) if (r.stunt != null && !this.save.jumps.includes(r.stunt)) g.fillRect(X(r.x) - 2.5, Y(r.y) - 2.5, 5, 5);
      }
      for (const mk of this.markers) g.drawImage(iconSprite(mk.icon), X(mk.x) - 10, Y(mk.y) - 10, 20, 20);
      if (this.obj && this.obj.has) g.drawImage(iconSprite(this.obj.icon || 'goal'), X(this.obj.x) - 12, Y(this.obj.y) - 12, 24, 24);
      for (const o of this.players) { const a = o.car ? o.car.ang : o.ped.ang; g.setTransform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), X(o.x), Y(o.y)); g.drawImage(arrowSprite(o.col), -12, -12, 24, 24); g.setTransform(1, 0, 0, 1, 0, 0); }
      // stats
      const sx = split ? R.x + 30 : R.x + 680, sy = split ? my0 + S + 26 : R.y + 90, lh = split ? 36 : 44, fs = split ? 15 : 19;
      const s = this.save, lines = [];
      if (this.mode === 'Story') lines.push(['STORY', s.mission >= MISSIONS.length ? 'COMPLETE!' : `${s.mission}/${MISSIONS.length}  next: ${MISSIONS[s.mission].name}`]);
      lines.push(['MODE', this.mode]);
      lines.push(['CASH', fmtCash(p.team.cash)]);
      lines.push(['PEAK VIEWERS', fmtK(p.team.peak)]);
      if (this.sideOn) {
        lines.push(['DATA SHARDS', `${s.shards.length}/30`]);
        lines.push(['STUNT JUMPS', `${s.jumps.length}/${C.ramps.filter((r) => r.stunt != null).length}`]);
        lines.push(['RACES WON', `${s.races.length}/${C.races.length}`]);
        lines.push(['DELIVERIES / FARES', `${s.deliveries} / ${s.fares}`]);
      }
      lines.push(['RADIO', this.radioIdx < STATIONS.length ? STATIONS[this.radioIdx].name : 'OFF']);
      if (!split) text(g, 'PHONE', sx, sy - 40, 26, '#ff4fd8', 'left', { head: true });
      for (let i = 0; i < lines.length; i++) {
        const col = split ? (i % 2) : 0, row = split ? (i >> 1) : i;
        const xx = sx + col * (R.w / 2 - 10), yy = sy + row * lh;
        text(g, lines[i][0], xx, yy, fs - 4, '#9cf', 'left');
        text(g, lines[i][1], xx, yy + (split ? 0 : 0) + fs * 0.85, fs - (split ? 3 : 0), '#fff', 'left', { outline: false });
        if (!split) { /* spacing handled by lh */ }
      }
      text(g, p.ep.dev.type === 'kb' ? 'Tab / Backspace: close phone' : '▲ close phone', split ? R.x + R.w / 2 : sx, R.y + R.h - 16, 14, '#aaa', split ? 'center' : 'left');
    },
    drawTop(g) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (this.mode === 'Clout Battle' && this.cbT != null) {
        const s = Math.max(0, Math.ceil(this.cbT)), str = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        const two = this.players.length > 1, y = two ? H / 2 - 150 : 66;
        if (two) g.drawImage(panelImg(250, 50, 'rgba(8,10,24,0.85)', 'rgba(255,255,255,0.3)'), W / 2 - 125, y - 25);
        text(g, str, W / 2, y, 30, s < 20 ? '#ff6060' : '#fff', 'center', { head: true });
        if (two) { const T = this.teams; text(g, fmtK(T[0].views), W / 2 - 52, y, 20, this.players[0].col, 'right', { head: true }); text(g, fmtK(T[1].views), W / 2 + 52, y, 20, this.players[1].col, 'left', { head: true }); }
        else text(g, `${fmtK(this.teams[0].views)} / ${fmtK(this.cbGoal)} views`, W / 2, y + 28, 16, '#ffe040', 'center');
      }
      if (this.opts.fps === 'On') {
        g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(W / 2 - 150, H - 26, 300, 22);
        g.font = `bold 13px ${BODY_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#9f9';
        g.fillText(`${(1000 / this.ft).toFixed(0)} fps  q${this.q}  js ${this.jsMs.toFixed(1)}ms  v${this.vehs.length} p${this.peds.length}`, W / 2, H - 15);
      }
    },
  });

  // ------------------------------------------------------------------ registration
  Hub.register({
    id: 'heat2d', title: 'Heat Index Overhead', players: '1-2P', color: '#1a1030', accent: '#ff4fd8',
    tagline: 'Port Solace, 2041. Steal the car, stream the chase, lose the heat.',
    desc: 'A top-down open-world getaway sandbox. Port Solace is run by HALO Security, a private AI police force owned by billionaire Silas Crane. Juno Vance streams her heists live: drifts, jumps and near-misses pull in viewers, and viewers multiply your cash. Raise the heat from patrol cars to drones, roadblocks and Crane\'s own gunship, then hack, respray or outdrive your way out. Eight story jobs for Mama Lux, street races, deliveries, taxi fares, stunt jumps, 30 data shards and four radio stations, solo or in two-player co-op and versus.',
    options: [
      { key: 'mode', label: 'Mode', values: ['Story', 'Free Roam', 'Clout Battle', 'Heat Run'], labels: ['Story (co-op)', 'Free Roam', 'Clout Battle', 'Heat Run (2P versus)'] },
      { key: 'minutes', label: 'Battle length', values: [3, 5, 8], labels: ['3 minutes', '5 minutes', '8 minutes'], when: (n, o) => o.mode === 'Clout Battle' },
      { key: 'traffic', label: 'Traffic', values: ['Normal', 'High', 'Low'] },
      { key: 'police', label: 'HALO', values: ['Normal', 'Relentless', 'Chill'] },
      { key: 'time', label: 'Time of day', values: ['Cycle', 'Day', 'Sunset', 'Night'] },
      { key: 'weather', label: 'Weather', values: ['Random', 'Clear', 'Rain'] },
      { key: 'steer', label: 'Steering', values: ['Point', 'Classic'], labels: ['Point the stick', 'Classic (turn left/right)'] },
      { key: 'autogas', label: 'Auto-gas', values: ['Off', 'On'] },
      { key: 'screen', label: 'Two-player view', values: ['Auto', 'Split'], labels: ['Shared when close', 'Always split'], when: (n) => n >= 2 },
      { key: 'fps', label: 'FPS counter', values: ['Off', 'On'] },
    ],
    help: [
      ['LS', 'Move / steer · right stick aims'],
      ['R2', 'Gas · fire'],
      ['L2', 'Brake / reverse'],
      ['Y', 'Steal a car · get in / out'],
      ['A', 'Handbrake · sprint'],
      ['B', 'Nitro · dodge roll'],
      ['X', 'Drive-by shoot · punch'],
      ['L1', 'Hack drones, cars, lights · spoof heat'],
      ['R1', 'Next weapon'],
      ['DPAD', '◀▶ radio · ▲ phone & map · ▼ horn / taxi duty'],
    ],
    song: STATIONS[0].song,
    icon(g, w, h, t) {
      g.fillStyle = '#4c4858'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#3d4047'; g.fillRect(0, h * 0.42, w, h * 0.22); g.fillRect(w * 0.38, 0, w * 0.2, h);
      g.fillStyle = '#f0c020'; g.fillRect(0, h * 0.53 - 2, w, 4); g.fillRect(w * 0.48 - 2, 0, 4, h);
      const bld = (x, y, bw, bh, k, wall, roof) => {
        const cx = w / 2, cy = h / 2, s = 1 + k;
        const rx = cx + (x - cx) * s, ry = cy + (y - cy) * s;
        g.fillStyle = wall; g.fillRect(Math.min(x, rx), Math.min(y, ry), bw + Math.abs(rx - x), bh + Math.abs(ry - y));
        g.fillStyle = roof; g.fillRect(rx, ry, bw * s, bh * s);
      };
      bld(w * 0.04, h * 0.05, w * 0.28, h * 0.3, 0.18, '#40305c', '#5a3a70');
      bld(w * 0.64, h * 0.06, w * 0.3, h * 0.28, 0.3, '#3a5470', '#a6bed6');
      bld(w * 0.05, h * 0.7, w * 0.27, h * 0.26, 0.12, '#702e5c', '#4a3a5c');
      bld(w * 0.66, h * 0.72, w * 0.28, h * 0.24, 0.1, '#6a5848', '#8a8e90');
      const x = ((t * 0.35) % 1.4 - 0.2) * w, y = h * 0.585;
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x - 20, y - 6, 48, 22);
      g.fillStyle = '#ffd23a'; g.fillRect(x - 24, y - 10, 46, 22); g.fillStyle = '#1d3048'; g.fillRect(x + 4, y - 7, 9, 16);
      const cx2 = x - 90; g.fillStyle = '#e8eef4'; g.fillRect(cx2 - 24, y - 10, 46, 22);
      g.fillStyle = (t * 6 | 0) & 1 ? '#ff2848' : '#2860ff'; g.fillRect(cx2 - 4, y - 8, 7, 18);
      for (let i = 0; i < 5; i++) { const f = flameIcon(i < 3); g.drawImage(f, w - 18 - (5 - i) * 22, 8, 20, 25); }
    },
    create(env) { return new Game(env); },
  });
})();
