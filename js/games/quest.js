'use strict';
// =====================================================================
//  SPROUT QUEST: a fan-sequel-style side-scrolling platformer with all
//  original characters. Pip and Posy cross seven worlds on a world map to
//  win back the Sun Crowns from the Gloom Baron. Power suits, flight,
//  item huts, fortresses with bosses, and SIMULTANEOUS two-player co-op.
//  Spice: carry-over reserve item, giant world, night world, a Coin
//  Battle versus mode.
// =====================================================================
(function () {
  const T = 16, VW = 400, VH = 225, SCALE = W / VW, LH = 18; // tile size, view, level height in tiles
  const GRAV = 980, JUMP_GRAV = 470, MAXFALL = 320;

  // ---------- worlds ----------
  const WORLDS = [
    { name: 'Meadow Hills', sky: ['#7ec8ff', '#c8ecff'], g1: '#6ad040', g2: '#a8682e', g3: '#7a4a20', hill: '#50b048', deco: 'bush', enemyMul: 1 },
    { name: 'Sunbaked Dunes', sky: ['#ffd890', '#fff0c8'], g1: '#f0c060', g2: '#d8a048', g3: '#b07830', hill: '#e0a850', deco: 'cactus', enemyMul: 1.1, sun: true },
    { name: 'Giant Grove', sky: ['#90e0d0', '#d8fff0'], g1: '#40c060', g2: '#806040', g3: '#5a4028', hill: '#30a050', deco: 'mush', enemyMul: 1.1, giant: true },
    { name: 'Coral Coast', sky: ['#60c0ff', '#a0e8ff'], g1: '#ffe0a0', g2: '#e0b070', g3: '#c09050', hill: '#40d0c0', deco: 'palm', enemyMul: 1.2, water: true },
    { name: 'Cloudtop Kingdom', sky: ['#a0b8ff', '#f0f4ff'], g1: '#ffffff', g2: '#d8e0f0', g3: '#b8c4e0', hill: '#e8f0ff', deco: 'cloud', enemyMul: 1.25, sky: true },
    { name: 'Frostbite Peaks', sky: ['#b0d8ff', '#eef8ff'], g1: '#e8f8ff', g2: '#90c8f0', g3: '#6098d0', hill: '#c0e0ff', deco: 'pine', enemyMul: 1.3, ice: true },
    { name: 'Gloom Castle Land', sky: ['#200a30', '#4a1040'], g1: '#704070', g2: '#402040', g3: '#281428', hill: '#3a1a3a', deco: 'spire', enemyMul: 1.4, night: true },
  ];
  const ITEMS = {
    seed: { name: 'Sprout Seed', col: '#ff5050' },
    blossom: { name: 'Fire Blossom', col: '#ff9020' },
    leaf: { name: 'Glider Leaf', col: '#70d040' },
    bell: { name: 'Frost Bell', col: '#60c8ff' },
    shell: { name: 'Shell Suit', col: '#ffd040' },
    star: { name: 'Super Star', col: '#ffe25c' },
    oneup: { name: '1-Up Sprout', col: '#40e070' },
  };

  // ---------- level chunks (14 rows; row 12-13 is the ground) ----------
  // # ground  B brick  ? coin block  P item block  U 1-up block  S hard block  N note block
  // | pipe  = cloud/log platform  L lava  ^ spikes  C cannon  o coin
  // entities: g walker  k snail  f flyer  v snapvine (on pipe)  h hammer thrower  x crusher
  //           m moving platform  F fire bar  s spiny  b bouncer
  const CHUNKS = [
    ['................', '................', '................', '................', '................', '................', '......?B?B......', '................', '................', '..........g.....', '................', '................', '################', '################'],
    ['................', '................', '................', '................', '.......ooo......', '................', '......BPB.......', '................', '................', '...g......g.....', '................', '................', '################', '################'],
    ['..................', '..................', '..................', '..................', '..................', '..........v.......', '..........||......', '..........||......', '....||....||......', '....||....||......', '....||....||...k..', '....||....||......', '##################', '##################'],
    ['................', '................', '................', '................', '.........ooo....', '................', '........====....', '................', '...====.........', '................', '................', '................', '######...#######', '######...#######'],
    ['....................', '....................', '....................', '....................', '....................', '.............S......', '............SS......', '...........SSS......', '..........SSSS......', '.........SSSSS......', '........SSSSSS......', '.......SSSSSSS......', '####################', '####################'],
    ['..................', '..................', '..................', '....ooo...........', '..................', '...B?BB?B.........', '..................', '..................', '..........f.......', '..................', '..............g...', '..................', '###....###########', '###....###########'],
    ['................', '................', '................', '................', '................', '................', '.....N..N.......', '................', '................', '.....k..........', '................', '................', '################', '################'],
    ['..................', '..................', '..................', '.......o.o.o......', '..................', '......m...........', '..................', '..................', '..................', '..................', '..................', '..................', '###............###', '###............###'],
    ['................', '................', '................', '................', '................', '................', '................', '.........h......', '........SSSS....', '................', '................', '................', '################', '################'],
    ['....................', '....................', '....................', '....................', '....................', '....................', '.....???..........v.', '..................||', '..................||', '...........g......||', '.......k..........||', '..................||', '####################', '####################'],
    ['..............', '..............', '..............', '..............', '..............', '..............', '..............', '.......C......', '.......C......', '.......S......', '..........s...', '..............', '##############', '##############'],
    ['......................', '......................', '......................', '......................', '......................', '..........ooo.........', '......................', '.......=======........', '......................', '..f.........M.........', '......................', '......................', '#####..........#######', '#####..........#######'],
    ['................', '................', '................', '................', '................', '................', '....BBUBB.......', '................', '................', '.......b........', '................', '................', '################', '################'],
    ['....................', '....................', '....................', '....................', '....................', '.ooo................', '.SSS................', '..........||........', '.....||...||...g....', '.....||...||........', '.....||...||........', '.....||...||........', '####################', '####################'],
    ['..................', '..................', '..................', '..................', '...............ooo', '..................', '..........SSS.SSS.', '..................', '.....SSS..........', '..................', '..................', '..................', '####..........####', '####^^^^^^^^^^####'],
    ['................', '................', '................', '................', '................', '................', '.....?..?..?....', '................', '................', '................', '..g.g......s....', '................', '################', '################'],
  ];
  const CASTLE = [
    ['KKKKKKKKKKKKKKKK', 'KKKKKKKKKKKKKKKK', '................', '................', '................', '................', '................', '.......F........', '................', '................', '................', '................', 'KKKKKKKKKKKKKKKK', 'KKKKKKKKKKKKKKKK'],
    ['KKKKKKKKKKKKKKKKKK', 'KKKKKKKKKKKKKKKKKK', '..................', '.....x.......x....', '..................', '..................', '..................', '..................', '..................', '..................', '..................', '..................', 'KKKKKKKKKKKKKKKKKK', 'KKKKKKKKKKKKKKKKKK'],
    ['KKKKKKKKKKKKKKKKKK', 'KKKKKKKKKKKKKKKKKK', '..................', '..................', '..................', '..................', '..................', '..........KKK.....', '.....KKK..........', '..................', '..................', '..................', 'KKKK..........KKKK', 'KKKKLLLLLLLLLLKKKK'],
    ['KKKKKKKKKKKKKKKK', 'KKKKKKKKKKKKKKKK', '................', '................', '................', '................', '....P...........', '................', '................', '.........s......', '................', '................', 'KKKKKKKKKKKKKKKK', 'KKKKKKKKKKKKKKKK'],
    ['KKKKKKKKKKKKKKKKKKKK', 'KKKKKKKKKKKKKKKKKKKK', '....................', '....................', '....................', '....................', '......m......m......', '....................', '....................', '....................', '....................', '....................', 'KKK..............KKK', 'KKKLLLLLLLLLLLLLLKKK'],
    ['KKKKKKKKKKKKKK', 'KKKKKKKKKKKKKK', '..............', '..............', '..............', '..............', '..............', '..............', '.......F......', '..............', '..............', '.......^......', 'KKKKKKKKKKKKKK', 'KKKKKKKKKKKKKK'],
  ];
  const TILE = { '#': 1, B: 2, '?': 3, P: 4, S: 6, N: 7, '|': 8, '=': 9, L: 10, '^': 11, C: 12, o: 13, K: 15, U: 19 };
  const SOLID = new Set([1, 2, 3, 4, 5, 6, 7, 8, 12, 15, 19]);

  const SONG_OVER = {
    bpm: 150,
    tracks: [
      { wave: 'square', vol: 0.06, notes: 'C5 . E5 . G5 . E5 . F5 . A5 . G5 - - . E5 . C5 . D5 . F5 . E5 . C5 . D5 - - . C5 . E5 . G5 . C6 . B5 . G5 . A5 . F5 . G5 . E5 . C5 . D5 . B4 . C5 - - .' },
      { wave: 'triangle', vol: 0.16, notes: 'C3 . G3 . C3 . G3 . F3 . C4 . E3 . C4 . A2 . E3 . D3 . A3 . G2 . D3 . G2 . B2 . C3 . G3 . E3 . G3 . F3 . A3 . E3 . C3 . F3 . G3 . G2 . B2 . C3 . G2 . C3 . . .' },
      { wave: 'drum', vol: 0.1, notes: 'k . h . s . h . k k h . s . h .' },
    ],
  };
  const SONG_CASTLE = {
    bpm: 112,
    tracks: [
      { wave: 'square', vol: 0.05, notes: 'A4 . C5 . A4 . D#5 . A4 . D5 . C5 . B4 . A4 . C5 . A4 . E5 . D5 . C5 . B4 . G#4 .' },
      { wave: 'sawtooth', vol: 0.06, notes: 'A2 A2 A2 A2 F2 F2 F2 F2 G2 G2 G2 G2 E2 E2 E2 E2' },
      { wave: 'drum', vol: 0.08, notes: 'k . . . s . . . k . k . s . . h' },
    ],
  };
  const SONG_MAP = {
    bpm: 120,
    tracks: [
      { wave: 'triangle', vol: 0.12, notes: 'G4 . A4 B4 . D5 . B4 C5 . B4 A4 G4 - . . E4 . F#4 G4 . B4 . G4 A4 - - . . . . .' },
      { wave: 'square', vol: 0.04, notes: 'G3 . D4 . G3 . D4 . C4 . E4 . C4 . E4 . A3 . E4 . D4 . F#4 . D4 . A3 . D4 .' },
    ],
  };

  // ======================================================================
  // Level building
  // ======================================================================
  function buildLevel(world, idx, castle, seed, battle) {
    const R = seeded(seed);
    const th = WORLDS[world];
    const cols = [];
    const add = (chunk, fn) => { for (let x = 0; x < chunk[0].length; x++) cols.push(chunk.map((row) => (fn ? fn(row[x]) : row[x]))); };
    const flat = (n, top) => { for (let i = 0; i < n; i++) cols.push(Array.from({ length: 14 }, (_, y) => (y >= 12 ? (castle ? 'K' : '#') : top && y <= 1 ? 'K' : '.'))); };
    flat(castle ? 8 : 10, castle);
    const diff = world + idx * 0.4;
    const n = battle ? 6 : castle ? 6 + Math.floor(world / 2) : 6 + world;
    const pool = castle ? CASTLE : CHUNKS;
    let last = -1;
    for (let i = 0; i < n; i++) {
      let k; do { k = Math.floor(R() * pool.length); } while (k === last && pool.length > 1);
      last = k;
      add(pool[k], (c) => {
        if ('gkfhsbx'.includes(c)) { if (R() > 0.45 + diff * 0.08) return '.'; if (c === 'g' && diff > 4 && R() < 0.3) return R() < 0.5 ? 's' : 'k'; if (battle) return '.'; }
        if (c === 'P' && battle) return '?';
        if (th.sky && c === '#' && R() < 0.0) return '=';
        return c;
      });
      if (!castle && th.sky && R() < 0.5) { for (let j = 0; j < 4; j++) cols.push(Array.from({ length: 14 }, (_, y) => (y === 9 && j > 0 && j < 3 ? '=' : '.'))); }
      flat(castle ? 2 : 3, castle);
    }
    if (castle) {
      // boss room: closed arena
      for (let i = 0; i < 26; i++) cols.push(Array.from({ length: 14 }, (_, y) => (y >= 12 || y <= 1 ? 'K' : (i === 0 && y < 9) ? 'K' : '.')));
      cols[cols.length - 13][10] = 'X';
      for (let i = 0; i < 3; i++) cols.push(Array.from({ length: 14 }, () => 'K'));
    } else if (!battle) {
      flat(4);
      cols[cols.length - 2][9] = 'G';
      flat(16);
    } else {
      flat(6);
    }
    // to tiles (pad LH-14 rows of sky above)
    const w = cols.length, pad = LH - 14;
    const tiles = new Uint8Array(w * LH);
    const ents = [];
    for (let x = 0; x < w; x++) for (let y = 0; y < 14; y++) {
      const c = cols[x][y], ty = y + pad;
      if (TILE[c]) tiles[ty * w + x] = TILE[c];
      else if (c !== '.' && c !== undefined) ents.push({ c, x: x * T, y: ty * T });
      if (castle && y <= 1) for (let yy = 0; yy < pad; yy++) tiles[yy * w + x] = 15;
    }
    // sky coins for fliers
    if (!castle) for (let i = 0; i < 4; i++) { const x0 = 20 + Math.floor(R() * (w - 40)); for (let j = 0; j < 6; j++) tiles[(1 + (j % 2)) * w + x0 + j] = 13; }
    if (battle) for (let i = 0; i < 60; i++) { const x = 2 + Math.floor(R() * (w - 4)), y = 4 + Math.floor(R() * 10); if (!tiles[y * w + x]) tiles[y * w + x] = 13; }
    return { w, h: LH, tiles, ents, castle, world, idx, theme: th };
  }

  // ======================================================================
  // Game
  // ======================================================================
  class Game {
    constructor(env) {
      this.env = env; this.opts = env.opts;
      this.view = makeCanvas(VW, VH);
      this.vg = this.view.getContext('2d');
      this.parts = new Particles();
      this.banner = new Banner();
      this.t = 0;
      this.battle = this.opts.mode === 'Coin Battle' && env.players.length >= 2;
      const saved = this.loadSave();
      if (this.opts.start === 'Continue' && saved && !this.battle) Object.assign(this, saved);
      else { this.world = 0; this.cleared = {}; this.lives = 5; this.inventory = ['seed', 'leaf']; this.cards = []; this.score = 0; this.coins = 0; }
      this.heroes = env.players.map((p, i) => ({ dev: p.dev, pidx: i, color: p.color, name: i === 0 ? 'PIP' : 'POSY', power: (saved && saved.powers && this.opts.start === 'Continue' && saved.powers[i]) || 'small' }));
      if (this.battle) { this.startBattle(); return; }
      this.mapPos = this.mapPos || 0;
      this.state = 'map';
      this.mapSel = 0; this.invOpen = false;
      this.banner.show('WORLD ' + (this.world + 1), '#fff', 2, 60);
      Music.play(SONG_MAP);
    }
    loadSave() { try { return JSON.parse(localStorage.getItem('megagames.quest') || 'null'); } catch (e) { return null; } }
    save() {
      try { localStorage.setItem('megagames.quest', JSON.stringify({ world: this.world, cleared: this.cleared, lives: this.lives, inventory: this.inventory, cards: this.cards, score: this.score, coins: this.coins, mapPos: this.mapPos, powers: this.heroes.map((h) => h.power) })); } catch (e) { /* ignore */ }
    }
    destroy() { Music.stop(); }
    // the world map: a fixed path of nodes per world
    nodes() {
      const w = this.world;
      const kinds = ['start', 'lvl', 'lvl', 'hut', 'lvl', 'lvl', 'castle'];
      const R = seeded(1000 + w * 77);
      return kinds.map((k, i) => ({ k, i, x: 90 + i * 180 + (i % 2 ? 0 : 0), y: 360 + Math.round(Math.sin(i * 1.3 + w) * 150 + R.range(-30, 30)), lvl: k === 'lvl' ? [0, 0, 1, 0, 2, 3, 0][i] : 0 }));
    }
    nodeKey(i) { return this.world + ':' + i; }

    // ---------------- map ----------------
    updMap(dt) {
      const nodes = this.nodes();
      const devs = this.heroes.map((h) => h.dev);
      const nav = (k) => devs.some((d) => d.navEdge && d.navEdge[k]);
      const pr = (b) => devs.some((d) => d.ctl.pressed[b]);
      if (this.invOpen) {
        const n = this.inventory.length;
        if (nav('LEFT')) this.invSel = (this.invSel + n - 1) % Math.max(1, n);
        if (nav('RIGHT')) this.invSel = (this.invSel + 1) % Math.max(1, n);
        if (pr('A') && n) {
          const it = this.inventory.splice(this.invSel, 1)[0];
          if (it === 'oneup') this.lives++;
          else for (const h of this.heroes) h.power = it === 'seed' ? 'big' : it === 'star' ? h.power === 'small' ? 'big' : h.power : it;
          if (it === 'star') this.mapStar = true;
          Sound.powerup(); this.invOpen = false; this.save();
        }
        if (pr('B') || pr('Y')) this.invOpen = false;
        return;
      }
      const cur = nodes[this.mapPos];
      const passable = (i) => i === 0 || this.cleared[this.nodeKey(i)];
      if ((nav('RIGHT') || nav('DOWN')) && this.mapPos < nodes.length - 1 && passable(this.mapPos)) { this.mapPos++; Sound.blip(); }
      if ((nav('LEFT') || nav('UP')) && this.mapPos > 0) { this.mapPos--; Sound.blip(); }
      if (pr('Y')) { this.invOpen = true; this.invSel = 0; Sound.select(); return; }
      if (pr('A') && cur.k !== 'start') {
        if (cur.k === 'hut') { if (!this.cleared[this.nodeKey(cur.i)]) { this.state = 'hut'; this.hutT = 0; this.hutSel = 1; this.hutPick = shuffle(['blossom', 'leaf', 'bell', 'shell', 'star', 'oneup', 'seed']).slice(0, 3); Sound.select(); } return; }
        this.enterLevel(cur);
      }
    }
    updHut(dt) {
      this.hutT += dt;
      const devs = this.heroes.map((h) => h.dev);
      if (devs.some((d) => d.navEdge.LEFT)) { this.hutSel = (this.hutSel + 2) % 3; Sound.blip(); }
      if (devs.some((d) => d.navEdge.RIGHT)) { this.hutSel = (this.hutSel + 1) % 3; Sound.blip(); }
      if (devs.some((d) => d.ctl.pressed.A) && this.hutT > 0.5) {
        const it = this.hutPick[this.hutSel];
        if (this.inventory.length < 8) this.inventory.push(it);
        this.cleared[this.nodeKey(this.mapPos)] = true;
        this.banner.show('Got ' + ITEMS[it].name + '!', ITEMS[it].col, 1.6, 34);
        Sound.powerup();
        this.state = 'map'; this.save();
      }
    }
    // ---------------- levels ----------------
    enterLevel(node) {
      const castle = node.k === 'castle';
      this.node = node;
      this.lv = buildLevel(this.world, node.lvl, castle, 9000 + this.world * 100 + node.i);
      this.setupLevel();
      this.state = 'level';
      this.banner.show(castle ? 'FORTRESS' : `${this.world + 1}-${node.lvl + 1}`, '#fff', 1.4, 60);
      Music.play(castle ? SONG_CASTLE : SONG_OVER);
    }
    setupLevel() {
      const lv = this.lv;
      this.ents = []; this.shots = []; this.items = []; this.plats = []; this.bars = [];
      this.bumps = [];
      this.time = this.battle ? 90 : 300;
      this.camX = 0; this.camY = (LH * T - VH);
      this.goalHit = false; this.clearT = 0; this.boss = null;
      for (const e of lv.ents) this.spawn(e);
      this.players = this.heroes.map((h, i) => this.newPlayer(h, 24 + i * 18, (LH - 7) * T));
      if (this.mapStar) { for (const p of this.players) p.star = 12; this.mapStar = false; }
      this.prepTiles();
    }
    spawn(e) {
      const lv = this.lv, giant = lv.theme.giant && 'gk'.includes(e.c) && Math.random() < 0.5;
      const base = { x: e.x, y: e.y, vx: -30, vy: 0, w: 14, h: 14, alive: true, t: 0, dir: -1, kind: e.c, giantMul: giant ? 2 : 1 };
      switch (e.c) {
        case 'g': this.ents.push(Object.assign(base, { type: 'walker' })); break;
        case 'k': this.ents.push(Object.assign(base, { type: 'snail', h: 18, y: e.y - 4 })); break;
        case 'f': this.ents.push(Object.assign(base, { type: 'flyer', wings: true })); break;
        case 's': this.ents.push(Object.assign(base, { type: 'spiny' })); break;
        case 'b': this.ents.push(Object.assign(base, { type: 'bouncer', vx: -50 })); break;
        case 'h': this.ents.push(Object.assign(base, { type: 'hammer', h: 22, y: e.y - 8, vx: 0, home: e.x })); break;
        case 'v': this.ents.push(Object.assign(base, { type: 'plant', x: e.x + 1, y: e.y + T, baseY: e.y + T, h: 22, vx: 0, phase: Math.random() * 3, fire: lv.world >= 1 })); break;
        case 'x': this.ents.push(Object.assign(base, { type: 'crusher', w: 26, h: 30, vx: 0, homeY: e.y, mode: 'wait' })); break;
        case 'm': this.plats.push({ x: e.x, y: e.y, w: 48, h: 8, x0: e.x, y0: e.y, axis: 'x', range: 64, t: 0, dx: 0, dy: 0 }); break;
        case 'M': this.plats.push({ x: e.x, y: e.y, w: 48, h: 8, x0: e.x, y0: e.y, axis: 'y', range: 56, t: 0, dx: 0, dy: 0 }); break;
        case 'F': this.bars.push({ x: e.x + 8, y: e.y + 8, a: 0, n: 5 + Math.floor(lv.world / 3), sp: 1.6 + lv.world * 0.1 }); this.lv.tiles[(e.y / T) * lv.w + e.x / T] = 6; break;
        case 'G': this.items.push({ type: 'goal', x: e.x, y: e.y - 8, w: 24, h: 24, t: 0 }); break;
        case 'X': this.boss = { type: 'boss', x: e.x, y: e.y - 16, w: 26, h: 30, vx: -50, vy: 0, hp: 3 + Math.floor(this.world / 2), max: 3 + Math.floor(this.world / 2), inv: 0, t: 0, alive: true, mode: 'walk', dir: -1 }; this.ents.push(this.boss); break;
      }
      const last = this.ents[this.ents.length - 1];
      if (last && last.giantMul === 2 && last.x === e.x) { last.w *= 2; last.h *= 2; last.y -= last.h / 2; }
    }
    newPlayer(h, x, y) {
      return { hero: h, x, y, vx: 0, vy: 0, w: 12, h: h.power === 'small' ? 14 : 24, onGround: false, face: 1, pm: 0, fly: 0, inv: 0, star: 0, dead: false, deadT: 0, bubble: false, kick: 0, carry: null, tail: 0, shootCd: 0, duck: false, run: false, slide: false, reserve: null, jumpHeld: false, anim: 0, coins: 0, hitT: 0 };
    }
    // ---------------- tiles ----------------
    tileAt(tx, ty) { const lv = this.lv; if (tx < 0 || tx >= lv.w) return 6; if (ty < 0) return 0; if (ty >= lv.h) return 0; return lv.tiles[ty * lv.w + tx]; }
    setTile(tx, ty, v) { const lv = this.lv; if (tx >= 0 && tx < lv.w && ty >= 0 && ty < lv.h) lv.tiles[ty * lv.w + tx] = v; }
    solidAt(px, py, fromAbove, prevBottom) {
      const tx = Math.floor(px / T), ty = Math.floor(py / T);
      const t = this.tileAt(tx, ty);
      if (SOLID.has(t)) return true;
      if (t === 9 && fromAbove && prevBottom <= ty * T + 1) return true;
      return false;
    }
    // move an AABB body through tiles; returns hit flags
    moveBody(b, dt, opts) {
      opts = opts || {};
      const hit = { l: false, r: false, u: false, d: false, tx: 0, ty: 0 };
      // horizontal
      let nx = b.x + b.vx * dt;
      const ys = [b.y + 1, b.y + b.h / 2, b.y + b.h - 1];
      if (b.vx > 0) { for (const y of ys) if (this.solidAt(nx + b.w, y)) { nx = Math.floor((nx + b.w) / T) * T - b.w - 0.01; hit.r = true; break; } }
      else if (b.vx < 0) { for (const y of ys) if (this.solidAt(nx, y)) { nx = (Math.floor(nx / T) + 1) * T + 0.01; hit.l = true; break; } }
      b.x = nx;
      if (hit.l || hit.r) b.vx = opts.bounceX ? -b.vx : 0;
      // vertical
      const prevBottom = b.y + b.h;
      let ny = b.y + b.vy * dt;
      const xs = [b.x + 2, b.x + b.w / 2, b.x + b.w - 2];
      b.onGround = false;
      if (b.vy >= 0) {
        for (const x of xs) if (this.solidAt(x, ny + b.h, true, prevBottom)) { ny = Math.floor((ny + b.h) / T) * T - b.h; hit.d = true; hit.tx = Math.floor(x / T); hit.ty = Math.floor((ny + b.h + 1) / T); break; }
        if (hit.d) { b.onGround = true; b.vy = 0; }
      } else {
        for (const x of [b.x + b.w / 2, b.x + 2, b.x + b.w - 2]) if (this.solidAt(x, ny)) { hit.u = true; hit.tx = Math.floor(x / T); hit.ty = Math.floor(ny / T); ny = (hit.ty + 1) * T; break; }
        if (hit.u) b.vy = 0;
      }
      b.y = ny;
      // moving platforms
      if (b.vy >= 0) for (const p of this.plats) {
        if (b.x + b.w > p.x && b.x < p.x + p.w && prevBottom <= p.y + 2 && b.y + b.h >= p.y) { b.y = p.y - b.h; b.vy = 0; b.onGround = true; hit.d = true; b.x += p.dx; b.y += p.dy; b.plat = p; }
      }
      return hit;
    }
    bumpTile(tx, ty, p) {
      const t = this.tileAt(tx, ty);
      const big = p && p.hero.power !== 'small';
      if (t === 3 || t === 4 || t === 19) {
        this.setTile(tx, ty, 5);
        this.bumps.push({ tx, ty, t: 0.15 });
        if (t === 3) { this.addCoin(p, tx * T + 8, ty * T - 8, true); }
        else if (t === 19) this.items.push({ type: 'oneup', x: tx * T, y: ty * T - 16, w: 14, h: 14, vx: 40, vy: -60, rise: 0.4 });
        else {
          const kind = !big ? 'seed' : pick(this.lv.theme.ice ? ['bell', 'leaf', 'blossom'] : this.lv.castle ? ['blossom', 'shell', 'bell'] : ['leaf', 'blossom', 'leaf', 'bell', 'shell']);
          this.items.push({ type: kind, x: tx * T + 1, y: ty * T - 14, w: 14, h: 14, vx: kind === 'seed' ? 45 : 0, vy: kind === 'leaf' ? -120 : 0, rise: 0.4 });
          Sound.tone(400, 'square', 0.08, 0.3, 900);
        }
        this.bumpEnemies(tx, ty);
      } else if (t === 2) {
        if (big) { this.setTile(tx, ty, 0); this.breakBlock(tx, ty); this.score += 50; }
        else { this.bumps.push({ tx, ty, t: 0.15 }); Sound.tone(160, 'square', 0.08, 0.05); }
        this.bumpEnemies(tx, ty);
      } else if (t === 7) { this.bumps.push({ tx, ty, t: 0.15 }); Sound.tone(700, 'triangle', 0.1, 0.1); }
      else Sound.tone(140, 'square', 0.06, 0.05);
    }
    breakBlock(tx, ty) {
      Sound.noiseHit(0.15, 1200, 0.3);
      for (let i = 0; i < 4; i++) this.parts.add(tx * T + 8, ty * T + 8, (i % 2 ? 1 : -1) * rand(40, 80), -rand(150, 250), 1, this.lv.castle ? '#888' : '#c06030', 5, { grav: 900 });
    }
    bumpEnemies(tx, ty) { for (const e of this.ents) if (e.alive && Math.abs(e.x + e.w / 2 - (tx * T + 8)) < 14 && Math.abs(e.y + e.h - ty * T) < 4) this.killEnemy(e, 'bump'); }
    addCoin(p, x, y, pop) {
      if (p) { p.coins++; } this.coins++; this.score += 100;
      if (this.coins >= 100 && !this.battle) { this.coins -= 100; this.lives++; Sound.powerup(); }
      Sound.coin();
      if (pop) this.parts.add(x, y, 0, -200, 0.4, '#ffd700', 7, { grav: 700 });
    }
    // ---------------- per tick ----------------
    update(dt) {
      this.t += dt;
      this.banner.update(dt);
      if (this.state === 'map') { this.updMap(dt); return; }
      if (this.state === 'hut') { this.updHut(dt); return; }
      if (this.state === 'ending') { this.endT -= dt; if (this.endT <= 0 && !this.ended) { this.ended = true; this.env.over({ title: 'THE SUN RETURNS!', color: '#ffe25c', lines: ['Pip and Posy recovered all seven Sun Crowns.', `Score ${this.score}`, 'Thanks for playing Sprout Quest!'] }); } return; }
      if (this.state === 'gameover') return;
      if (this.state === 'level' || this.state === 'battle') this.updLevel(dt);
    }
    updLevel(dt) {
      const lv = this.lv;
      this.parts.update(dt);
      for (const b of this.bumps) b.t -= dt;
      this.bumps = this.bumps.filter((b) => b.t > 0);
      if (this.clearT > 0) {
        this.clearT -= dt;
        for (const p of this.players) if (!p.dead) { p.vx = 60; p.face = 1; p.vy += GRAV * dt; this.moveBody(p, dt); p.anim += dt; }
        if (this.clearT <= 0) this.levelDone();
        this.camera(dt);
        return;
      }
      this.time -= dt;
      if (this.time <= 0) {
        if (this.battle) { this.endBattle(); return; }
        for (const p of this.players) if (!p.dead) this.hurt(p, true);
        this.time = 999;
      }
      for (const p of this.plats) {
        p.t += dt;
        const ox = p.x, oy = p.y;
        if (p.axis === 'x') p.x = p.x0 + Math.sin(p.t * 1.2) * p.range; else p.y = p.y0 + Math.sin(p.t * 1.2) * p.range;
        p.dx = p.x - ox; p.dy = p.y - oy;
      }
      for (const b of this.bars) b.a += b.sp * dt;
      for (const p of this.players) this.updPlayer(p, dt);
      if (!this.battle) this.coopRules(dt);
      else this.battleRules(dt);
      for (const e of this.ents) if (e.alive) this.updEnemy(e, dt);
      this.ents = this.ents.filter((e) => e.alive || e.deadT > 0);
      for (const e of this.ents) if (!e.alive) { e.deadT -= dt; e.vy += GRAV * dt; e.y += e.vy * dt; e.x += e.vx * dt; }
      this.updShots(dt);
      this.updItems(dt);
      this.camera(dt);
    }
    camera(dt) {
      const live = this.players.filter((p) => !p.dead && !p.bubble);
      const ps = live.length ? live : this.players;
      let x = 0, y = 0; for (const p of ps) { x += p.x; y += p.y; } x /= ps.length; y /= ps.length;
      const lv = this.lv;
      const tx = clamp(x - VW * 0.4, 0, lv.w * T - VW);
      this.camX = this.boss && this.bossLock ? this.bossLock : Math.max(this.battle ? 0 : 0, lerp(this.camX, tx, Math.min(1, dt * 6)));
      if (this.battle) this.camX = lerp(this.camX, tx, Math.min(1, dt * 4));
      const ty = clamp(y - VH * 0.55, 0, LH * T - VH);
      this.camY = lerp(this.camY, ty, Math.min(1, dt * 4));
      if (this.boss && this.boss.alive && this.camX > this.boss.x - VW + 40 && !this.bossLock) { this.bossLock = Math.min(this.boss.x - VW / 2 - 40, lv.w * T - VW - 3 * T); this.banner.show('GLOOM KNIGHT!', '#ff60ff', 1.5, 50); Sound.tone(110, 'sawtooth', 0.15, 1, 55); }
    }
    ctl(p) { return p.hero.dev.ctl; }
    updPlayer(p, dt) {
      if (p.dead) {
        p.deadT -= dt;
        if (p.deadT > 0) { if (p.deadT < 1.6) { p.vy += GRAV * dt; p.y += p.vy * dt; } return; }
        if (!this.battle && this.players.some((o) => !o.dead && !o.bubble)) { p.dead = false; p.bubble = true; p.hero.power = 'small'; p.h = 14; }
        else if (this.battle) { this.respawn(p); }
        return;
      }
      const c = this.ctl(p);
      if (p.bubble) {
        // float toward a living partner; press ✕ to pop out
        const o = this.players.find((q) => q !== p && !q.dead && !q.bubble);
        if (!o) return;
        p.x = lerp(p.x, o.x, dt * 1.5); p.y = lerp(p.y, o.y - 30, dt * 1.5);
        if (c.pressed.A || dist(p.x, p.y, o.x, o.y) < 20) { p.bubble = false; p.vy = -200; p.inv = 2; Sound.tone(900, 'sine', 0.1, 0.2, 300); }
        return;
      }
      p.inv = Math.max(0, p.inv - dt); p.star = Math.max(0, p.star - dt); p.shootCd -= dt; p.tail = Math.max(0, p.tail - dt); p.kick = Math.max(0, p.kick - dt);
      const pw = p.hero.power;
      const ice = this.lv.theme.ice;
      p.run = c.held.X || c.held.R1 || c.held.B;
      const mx = Math.abs(c.mx) > 0.3 ? sign(c.mx) : 0;
      p.duck = c.my > 0.6 && p.onGround && pw !== 'small';
      p.slide = pw === 'shell' && p.duck && Math.abs(p.vx) > 60;
      const maxSp = p.pm >= 1 ? 185 : p.run ? 145 : 85;
      const acc = (p.onGround ? (ice ? 160 : 380) : 260);
      if (mx && !(p.duck && !p.slide)) {
        if (sign(p.vx) !== mx && p.onGround && Math.abs(p.vx) > 40) p.vx += mx * (ice ? 200 : 650) * dt; // skid
        else p.vx += mx * acc * dt;
        p.face = mx;
        if (Math.abs(p.vx) > maxSp) p.vx = approach(p.vx, mx * maxSp, 400 * dt);
      } else if (p.onGround) p.vx = approach(p.vx, 0, (ice ? 90 : p.slide ? 60 : 420) * dt);
      // P-meter
      if (p.onGround) { if (p.run && Math.abs(p.vx) > 130) p.pm = Math.min(1, p.pm + dt * 0.9); else p.pm = Math.max(0, p.pm - dt * 1.2); }
      if (p.fly > 0) { p.fly -= dt; p.pm = 1; if (p.fly <= 0) p.pm = 0; }
      // jumping
      if (c.pressed.A) {
        if (p.onGround) {
          p.vy = -310 - Math.min(60, Math.abs(p.vx) * 0.25); p.onGround = false; p.jumpHeld = true; Sound.jump();
          if (pw === 'leaf' && p.pm >= 1 && !(p.fly > 0)) p.fly = 4;
          const nt = this.tileAt(Math.floor((p.x + p.w / 2) / T), Math.floor((p.y + p.h + 2) / T));
          if (nt === 7) p.vy = -460;
        } else if (pw === 'leaf') {
          if (p.fly > 0) { p.vy = -170; Sound.tone(600, 'triangle', 0.05, 0.08); }
          else if (p.vy > 0) { p.vy = Math.min(p.vy, 50); p.flutter = 0.25; }
        }
      }
      if (!c.held.A) p.jumpHeld = false;
      if (p.flutter > 0) { p.flutter -= dt; p.vy = Math.min(p.vy, 55); }
      const g = p.vy < 0 && p.jumpHeld ? JUMP_GRAV : GRAV;
      p.vy = Math.min(MAXFALL, p.vy + g * dt);
      // attack button (□): fire / ice / tail
      if (c.pressed.X || c.pressed.B) {
        if ((pw === 'blossom' || pw === 'bell') && p.shootCd <= 0 && this.shots.filter((s) => s.owner === p).length < 2) {
          this.shots.push({ type: pw === 'blossom' ? 'fire' : 'ice', owner: p, x: p.x + (p.face > 0 ? p.w : -6), y: p.y + 6, vx: p.face * 200, vy: 60, w: 7, h: 7, t: 0 });
          p.shootCd = 0.2; Sound.tone(pw === 'blossom' ? 700 : 1100, 'square', 0.06, 0.08, 300);
        } else if (pw === 'leaf' && p.tail <= 0) { p.tail = 0.3; this.tailHit(p); Sound.whoosh(); }
      }
      // reserve item (△)
      if (c.pressed.Y && p.reserve) { this.items.push({ type: p.reserve, x: p.x, y: p.y - 40, w: 14, h: 14, vx: 0, vy: 30, rise: 0, drop: true }); p.reserve = null; Sound.select(); }
      // kicking a carried shell when run is released
      if (p.carry && !p.run) { const e = p.carry; p.carry = null; e.held = false; e.state = 'slide'; e.vx = p.face * 220; e.x = p.x + p.face * 14; e.y = p.y + p.h - e.h; e.kickBy = p; Sound.kick(0.6); }
      // movement
      const oh = p.h;
      p.h = pw === 'small' ? 14 : p.duck ? 16 : 24;
      p.y += oh - p.h;
      const hit = this.moveBody(p, dt);
      if (hit.u) this.bumpTile(hit.tx, hit.ty, p);
      p.anim += Math.abs(p.vx) * dt * 0.08;
      if (p.carry) { p.carry.x = p.x + p.face * 10; p.carry.y = p.y + p.h - p.carry.h - 2; }
      // coins and deadly tiles
      for (let ty = Math.floor(p.y / T); ty <= Math.floor((p.y + p.h - 1) / T); ty++) for (let tx = Math.floor(p.x / T); tx <= Math.floor((p.x + p.w - 1) / T); tx++) {
        const t = this.tileAt(tx, ty);
        if (t === 13) { this.setTile(tx, ty, 0); this.addCoin(p); this.parts.burst(tx * T + 8, ty * T + 8, 4, '#ffd700', 60, 0.3, 3); }
        if ((t === 10 || t === 11) && !this.battle) { if (t === 10) this.die(p); else this.hurt(p); }
        if (t === 10 && this.battle) this.die(p);
      }
      // firebars
      for (const b of this.bars) for (let i = 0; i < b.n; i++) { const fx = b.x + Math.cos(b.a) * i * 8, fy = b.y + Math.sin(b.a) * i * 8; if (fx > p.x - 3 && fx < p.x + p.w + 3 && fy > p.y - 3 && fy < p.y + p.h + 3) this.hurt(p); }
      if (p.y > LH * T + 20) this.die(p);
      if (p.x < this.camX - 4 && !this.battle) { p.x = this.camX - 4; if (p.vx < 0) p.vx = 0; }
      if (this.bossLock && p.x > this.bossLock + VW - p.w) p.x = this.bossLock + VW - p.w;
      if (this.bossLock && p.x < this.bossLock) p.x = this.bossLock;
    }
    tailHit(p) {
      const hx = p.face > 0 ? p.x + p.w : p.x - 14;
      for (const e of this.ents) if (e.alive && e.type !== 'boss' && e.x < hx + 14 && e.x + e.w > hx && e.y < p.y + p.h && e.y + e.h > p.y + p.h - 12) this.killEnemy(e, 'tail', p);
      const tx = Math.floor((hx + 7) / T), ty = Math.floor((p.y + p.h - 6) / T);
      if ([2, 3, 4, 19].includes(this.tileAt(tx, ty))) { const was = p.hero.power; p.hero.power = 'big'; this.bumpTile(tx, ty, p); p.hero.power = was; }
    }
    hurt(p, force) {
      if (p.dead || p.bubble) return;
      if (!force && (p.inv > 0 || p.star > 0 || p.slide)) return;
      const pw = p.hero.power;
      if (this.battle) { const lose = Math.min(p.coins, 5); p.coins -= lose; for (let i = 0; i < lose; i++) this.items.push({ type: 'coin', x: p.x, y: p.y - 10, w: 10, h: 10, vx: rand(-90, 90), vy: -rand(150, 250), t: 0 }); p.inv = 1.5; Sound.hit(0.5); if (pw !== 'small') p.hero.power = pw === 'big' ? 'small' : 'big'; return; }
      if (force || pw === 'small') { this.die(p); return; }
      p.hero.power = pw === 'big' ? 'small' : 'big';
      p.inv = 2; Sound.tone(600, 'square', 0.1, 0.3, 150);
      this.env.rumble(p.hero.pidx, 0.6, 0.6, 200);
    }
    die(p) {
      if (p.dead) return;
      p.dead = true; p.deadT = 2.2; p.vy = -260; p.vx = 0; p.hero.power = 'small'; p.h = 14; p.pm = 0; p.fly = 0;
      if (p.carry) { p.carry.held = false; p.carry = null; }
      Sound.lose();
      this.env.rumble(p.hero.pidx, 1, 1, 400);
      if (!this.battle) {
        this.lives--;
        const others = this.players.filter((o) => o !== p && !o.dead && !o.bubble);
        if (!others.length) { this.failT = 2.4; setTimeoutFrames(this, 2.4, () => this.levelFailed()); }
      }
    }
    coopRules(dt) {
      // players can bounce on each other
      const ps = this.players.filter((p) => !p.dead && !p.bubble);
      if (ps.length === 2) {
        const [a, b] = ps;
        for (const [u, v] of [[a, b], [b, a]]) {
          if (u.vy > 0 && u.x + u.w > v.x && u.x < v.x + v.w && u.y + u.h > v.y && u.y + u.h < v.y + 8) { u.vy = this.ctl(u).held.A ? -360 : -200; Sound.tone(500, 'square', 0.06, 0.08, 800); }
        }
      }
      if (this.pending) { this.pending.t -= dt; if (this.pending.t <= 0) { const f = this.pending.fn; this.pending = null; f(); } }
    }
    // ---------------- enemies ----------------
    updEnemy(e, dt) {
      e.t += dt;
      const lv = this.lv;
      if (e.x < this.camX - 160 || e.x > this.camX + VW + 64) { if (e.type !== 'boss' && e.type !== 'plant' && e.type !== 'crusher') return; }
      if (e.frozen > 0) { e.frozen -= dt; e.vy = Math.min(MAXFALL, e.vy + GRAV * dt); e.vx = 0; this.moveBody(e, dt); this.touchFrozen(e); return; }
      if (e.held) return;
      switch (e.type) {
        case 'walker': case 'spiny': case 'bouncer': case 'flyer': {
          if (e.type === 'flyer' && e.wings && e.onGround && e.t > 0.8) { e.vy = -260; e.t = 0; }
          if (e.type === 'bouncer' && e.onGround) e.vy = -220;
          e.vy = Math.min(MAXFALL, e.vy + GRAV * dt * (e.type === 'flyer' && e.wings ? 0.6 : 1));
          const sp = (e.type === 'bouncer' ? 50 : 32) * lv.theme.enemyMul;
          e.vx = e.dir * sp;
          const h = this.moveBody(e, dt);
          if (h.l) e.dir = 1; if (h.r) e.dir = -1;
          break;
        }
        case 'snail': {
          e.vy = Math.min(MAXFALL, e.vy + GRAV * dt);
          if (e.state === 'shell') { e.vx = 0; e.shellT = (e.shellT || 0) + dt; if (e.shellT > 7) { e.state = null; e.h = 18; e.y -= 4; e.shellT = 0; } }
          else if (e.state === 'slide') { /* keeps vx */ }
          else { e.vx = e.dir * 30 * lv.theme.enemyMul; if (e.onGround && !this.solidAt(e.x + (e.dir > 0 ? e.w + 2 : -2), e.y + e.h + 4) && lv.world > 0) e.dir = -e.dir; }
          const h = this.moveBody(e, dt, { bounceX: e.state === 'slide' });
          if (!e.state) { if (h.l) e.dir = 1; if (h.r) e.dir = -1; }
          if (e.state === 'slide') {
            if (h.l || h.r) { Sound.thud(); const tx = Math.floor((e.x + (e.vx > 0 ? -4 : e.w + 4)) / T), ty = Math.floor((e.y + e.h / 2) / T); if (this.tileAt(tx, ty) === 2 || this.tileAt(tx, ty) === 3 || this.tileAt(tx, ty) === 4) this.bumpTile(tx, ty, { hero: { power: 'big' } }); }
            for (const o of this.ents) if (o !== e && o.alive && o.type !== 'boss' && overlap(e, o)) this.killEnemy(o, 'shell');
          }
          break;
        }
        case 'hammer': {
          e.vy = Math.min(MAXFALL, e.vy + GRAV * dt);
          e.vx = Math.sin(e.t * 1.3) * 30;
          if (e.onGround && Math.random() < 0.006) e.vy = -330;
          const tgt = this.nearest(e);
          if (tgt) e.dir = tgt.x < e.x ? -1 : 1;
          e.throwT = (e.throwT || 1.5) - dt;
          if (e.throwT <= 0 && tgt && Math.abs(tgt.x - e.x) < 220) { e.throwT = rand(0.7, 1.6); this.shots.push({ type: 'hammer', x: e.x + 6, y: e.y - 4, vx: e.dir * rand(50, 110), vy: -280, w: 8, h: 8, t: 0, enemy: true }); }
          this.moveBody(e, dt);
          break;
        }
        case 'plant': {
          const cyc = (e.t + e.phase) % 4;
          const tgt = this.nearest(e);
          const near = tgt && Math.abs(tgt.x - e.x) < 22;
          const up = cyc < 2 ? clamp(cyc / 0.5, 0, 1) * (cyc > 1.5 ? (2 - cyc) / 0.5 : 1) : 0;
          e.y = e.baseY - (near && up < 0.1 ? 0 : up * 24);
          e.hidden = up < 0.1;
          if (e.fire && cyc > 0.9 && cyc < 0.92 && tgt) { const a = Math.atan2(tgt.y - e.y, tgt.x - e.x); this.shots.push({ type: 'pfire', x: e.x + 4, y: e.y + 2, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, w: 7, h: 7, t: 0, enemy: true }); }
          break;
        }
        case 'crusher': {
          const tgt = this.nearest(e);
          if (e.mode === 'wait' && tgt && Math.abs(tgt.x + 6 - (e.x + e.w / 2)) < 26 && tgt.y > e.y) { e.mode = 'fall'; }
          if (e.mode === 'fall') { e.vy = Math.min(420, e.vy + GRAV * 1.4 * dt); const h = this.moveBody(e, dt); if (h.d) { e.mode = 'rest'; e.t = 0; Sound.thud(); this.parts.burst(e.x + e.w / 2, e.y + e.h, 10, '#aaa', 100, 0.4, 4); } }
          if (e.mode === 'rest' && e.t > 1) e.mode = 'rise';
          if (e.mode === 'rise') { e.y -= 40 * dt; if (e.y <= e.homeY) { e.y = e.homeY; e.mode = 'wait'; e.vy = 0; } }
          break;
        }
        case 'boss': this.updBoss(e, dt); break;
      }
      if (e.y > LH * T + 40) e.alive = false;
      // player contact
      for (const p of this.players) {
        if (p.dead || p.bubble || e.hidden || !overlap(p, e)) continue;
        if (e.type === 'snail' && e.state === 'shell') {
          if (p.run && !p.carry && p.hero.power !== 'shell') { p.carry = e; e.held = true; continue; }
          e.state = 'slide'; e.vx = (p.x < e.x ? 1 : -1) * 220; e.kickBy = p; e.shellT = 0; p.kick = 0.2; Sound.kick(0.6); e.x += sign(e.vx) * 4; continue;
        }
        if (p.star > 0 || p.slide) { this.killEnemy(e, 'star', p); continue; }
        const stompable = e.type !== 'spiny' && e.type !== 'plant' && e.type !== 'crusher' && e.type !== 'bouncer';
        if (stompable && p.vy > 0 && p.y + p.h - e.y < 10 + p.vy * dt) {
          p.vy = this.ctl(p).held.A ? -340 : -200;
          this.stomp(e, p);
        } else if (e.type === 'snail' && e.state === 'slide' && e.kickBy === p && e.t < 0.2) { /* just kicked */ }
        else this.hurt(p);
      }
    }
    touchFrozen(e) {
      for (const p of this.players) if (!p.dead && overlap(p, e)) { if (p.vy > 0 && p.y + p.h - e.y < 8) { p.vy = 0; p.y = e.y - p.h; p.onGround = true; } else { this.killEnemy(e, 'shatter', p); } }
    }
    nearest(e) { let best = null, bd = 1e9; for (const p of this.players) { if (p.dead || p.bubble) continue; const d = Math.abs(p.x - e.x); if (d < bd) { bd = d; best = p; } } return best; }
    stomp(e, p) {
      this.score += 100; Sound.tone(300, 'square', 0.1, 0.1, 150);
      if (e.type === 'boss') { this.hitBoss(e, p); return; }
      if (e.type === 'flyer' && e.wings) { e.wings = false; e.type = 'walker'; return; }
      if (e.type === 'snail') { if (e.state === 'slide') { e.state = 'shell'; e.vx = 0; } else { e.state = 'shell'; e.h = 14; e.y += 4; e.shellT = 0; } return; }
      if (e.type === 'hammer' || e.giantMul > 1 && !e.split) {
        if (e.giantMul > 1 && e.type === 'walker') { // giants split in two
          e.alive = false;
          for (const d of [-1, 1]) this.ents.push({ type: 'walker', x: e.x + 8 + d * 6, y: e.y + 12, vx: 0, vy: -150, w: 14, h: 14, alive: true, t: 0, dir: d, giantMul: 1, split: true });
          return;
        }
      }
      e.alive = false; e.squash = true; e.deadT = 0.4; e.vx = 0; e.vy = 0;
    }
    killEnemy(e, how, p) {
      if (!e.alive) return;
      if (e.type === 'boss') { if (how !== 'bump') this.hitBoss(e, p); return; }
      e.alive = false; e.deadT = 1.5; e.vy = -220; e.vx = rand(-40, 40); e.flip = true; e.frozen = 0;
      this.score += 200;
      Sound.kick(0.5);
      this.parts.burst(e.x + e.w / 2, e.y + e.h / 2, 6, '#fff', 80, 0.3, 3);
      if (how === 'shatter') for (let i = 0; i < 6; i++) this.parts.add(e.x + 8, e.y + 8, rand(-100, 100), -rand(100, 200), 0.8, '#bff', 4, { grav: 800 });
    }
    updBoss(b, dt) {
      if (!this.bossLock) { b.vy = Math.min(MAXFALL, b.vy + GRAV * dt); this.moveBody(b, dt); return; }
      b.inv = Math.max(0, b.inv - dt);
      b.vy = Math.min(MAXFALL, b.vy + GRAV * dt);
      const tgt = this.nearest(b);
      const rage = 1 + (b.max - b.hp) * 0.25 + this.world * 0.06;
      b.t += dt;
      if (b.mode === 'walk') {
        b.vx = b.dir * 50 * rage;
        if (b.t > 1.6) { b.t = 0; b.mode = pick(['jump', 'fire', 'walk', 'charge']); if (tgt) b.dir = tgt.x < b.x ? -1 : 1; }
      } else if (b.mode === 'jump') { if (b.onGround) { b.vy = -420; b.vx = b.dir * 90; b.mode = 'air'; } }
      else if (b.mode === 'air') { if (b.onGround && b.t > 0.3) { b.mode = 'walk'; b.t = 0; Sound.thud(); this.shakeT = 0.3; for (const d of [-1, 1]) this.shots.push({ type: 'wave', x: b.x + b.w / 2, y: b.y + b.h - 10, vx: d * 140, vy: 0, w: 10, h: 10, t: 0, enemy: true, ground: true }); } }
      else if (b.mode === 'fire') { b.vx = 0; if (b.t > 0.5 && !b.fired) { b.fired = true; for (let i = 0; i < 2 + Math.floor(this.world / 3); i++) this.shots.push({ type: 'pfire', x: b.x + b.w / 2, y: b.y + 8, vx: b.dir * 120, vy: -60 + i * 60, w: 8, h: 8, t: 0, enemy: true }); Sound.tone(200, 'sawtooth', 0.1, 0.3, 90); } if (b.t > 1.1) { b.mode = 'walk'; b.t = 0; b.fired = false; } }
      else if (b.mode === 'charge') { b.vx = b.dir * 170; if (b.t > 1.2) { b.mode = 'walk'; b.t = 0; } }
      const h = this.moveBody(b, dt);
      if (h.l) b.dir = 1; if (h.r) b.dir = -1;
    }
    hitBoss(b, p) {
      if (b.inv > 0) return;
      b.hp--; b.inv = 1.2; b.vx = -b.dir * 100; b.mode = 'walk'; b.t = 0;
      Sound.punch(1);
      this.parts.burst(b.x + b.w / 2, b.y, 16, ['#ff60ff', '#fff'], 150, 0.6, 5);
      if (b.hp <= 0) {
        b.alive = false; b.deadT = 2; b.vy = -300; b.flip = true;
        Sound.explode(1);
        this.bossLock = 0;
        this.items.push({ type: 'crown', x: b.x + 6, y: b.y - 30, w: 16, h: 16, vx: 0, vy: -100, rise: 0, t: 0 });
        this.banner.show('THE KNIGHT FALLS!', '#ffe25c', 1.8, 50);
      }
    }
    // ---------------- shots ----------------
    updShots(dt) {
      for (const s of this.shots) {
        s.t += dt;
        if (s.type === 'fire' || s.type === 'ice') {
          s.vy = Math.min(300, s.vy + GRAV * dt);
          const h = this.moveBody(s, dt);
          if (h.d) s.vy = -170;
          if (h.l || h.r || s.t > 2) s.dead = true;
          for (const e of this.ents) if (e.alive && !e.hidden && overlap(s, e)) {
            if (s.type === 'ice' && e.type !== 'boss' && e.type !== 'crusher') { e.frozen = 5; Sound.tone(1500, 'sine', 0.1, 0.2, 2500); }
            else if (e.type !== 'crusher') this.killEnemy(e, 'fire', s.owner);
            s.dead = true; break;
          }
          if (this.battle) for (const p of this.players) if (p !== s.owner && !p.dead && overlap(s, p)) { this.hurt(p); s.dead = true; }
          if (s.type === 'fire' && Math.random() < 0.5) this.parts.add(s.x + 3, s.y + 3, 0, 0, 0.2, '#ff8020', 3);
        } else {
          if (s.type === 'hammer') s.vy += GRAV * dt * 0.8;
          if (s.ground) { s.vy = 0; }
          s.x += s.vx * dt; s.y += s.vy * dt;
          if (s.t > 4) s.dead = true;
          for (const p of this.players) if (!p.dead && !p.bubble && overlap(s, p)) { this.hurt(p); if (s.type !== 'wave') s.dead = true; }
        }
      }
      this.shots = this.shots.filter((s) => !s.dead);
    }
    // ---------------- items ----------------
    updItems(dt) {
      for (const it of this.items) {
        it.t = (it.t || 0) + dt;
        if (it.type === 'goal') {
          for (const p of this.players) if (!p.dead && !p.bubble && overlap(p, it) && !this.goalHit) this.hitGoal(it);
          continue;
        }
        if (it.rise > 0) { it.rise -= dt; it.y -= 35 * dt; continue; }
        if (it.type === 'leaf') { it.vy = Math.min(40, it.vy + 300 * dt); it.x += Math.sin(it.t * 4) * 50 * dt; it.y += it.vy * dt; }
        else if (it.type === 'blossom' || it.type === 'bell' || it.type === 'crown') { if (it.drop || it.type === 'crown') { it.vy = Math.min(200, it.vy + GRAV * 0.5 * dt); this.moveBody(it, dt); } }
        else if (it.type === 'star') { it.vx = it.vx || 60; it.vy = Math.min(300, it.vy + GRAV * dt); const h = this.moveBody(it, dt, { bounceX: true }); if (h.d) it.vy = -280; }
        else if (it.type === 'coin') { it.vy = Math.min(300, it.vy + GRAV * dt); const h = this.moveBody(it, dt, { bounceX: true }); if (h.d) it.vx *= 0.8; if (it.t > 6) it.gone = true; }
        else { it.vy = Math.min(300, it.vy + GRAV * dt); const sp = it.vx; const h = this.moveBody(it, dt); if (h.l || h.r) it.vx = -sp; else it.vx = sp || 45; }
        if (it.y > LH * T + 20) it.gone = true;
        for (const p of this.players) {
          if (p.dead || p.bubble || !overlap(p, it) || it.gone) continue;
          if (it.type === 'coin') { if (it.t > 0.4) { it.gone = true; this.addCoin(p); } continue; }
          if (it.type === 'crown') { it.gone = true; this.crownGot(); continue; }
          it.gone = true; this.giveItem(p, it.type);
        }
      }
      this.items = this.items.filter((i) => !i.gone);
    }
    giveItem(p, type) {
      const pw = p.hero.power;
      this.score += 1000;
      if (type === 'oneup') { this.lives++; Sound.powerup(); this.parts.add(p.x, p.y - 10, 0, -40, 1, '#4f4', 6); return; }
      if (type === 'star') { p.star = 10; Sound.powerup(); return; }
      if (type === 'seed') { if (pw === 'small') { p.hero.power = 'big'; Sound.powerup(); } else { p.reserve = 'seed'; Sound.coin(); } return; }
      if (pw !== 'small' && pw !== 'big' && pw !== type) p.reserve = pw;
      p.hero.power = type; Sound.powerup();
      this.parts.burst(p.x + 6, p.y + 10, 14, ITEMS[type].col, 90, 0.5, 4);
    }
    hitGoal(it) {
      this.goalHit = true;
      const cards = ['leaf', 'blossom', 'star'];
      const card = cards[Math.floor(this.t * 6) % 3];
      this.cards.push(card);
      this.banner.show('COURSE CLEAR!', '#fff', 2.2, 60);
      Sound.fanfare();
      this.clearT = 2.6;
      this.score += Math.floor(this.time) * 50;
      it.gone = true;
      if (this.cards.length >= 3) {
        const [a, b, c] = this.cards;
        const bonus = a === b && b === c ? { star: 5, blossom: 3, leaf: 2 }[a] : 1;
        this.lives += bonus;
        this.cardMsg = `${bonus} UP!`;
        this.cards = [];
      }
    }
    crownGot() {
      Sound.fanfare(); Sound.powerup();
      this.banner.show('SUN CROWN RECOVERED!', '#ffe25c', 2.5, 46);
      this.clearT = 3;
    }
    levelDone() {
      this.cleared[this.nodeKey(this.node.i)] = true;
      for (const p of this.players) if (p.dead || p.bubble) p.hero.power = 'small';
      if (this.node.k === 'castle') {
        if (this.world >= WORLDS.length - 1) { this.state = 'ending'; this.endT = 1; Music.play(SONG_MAP); return; }
        this.world++; this.mapPos = 0; this.cleared = {};
        this.banner.show('WORLD ' + (this.world + 1) + ': ' + WORLDS[this.world].name.toUpperCase(), '#fff', 2.5, 40);
      } else this.mapPos = Math.min(this.mapPos + 1, this.nodes().length - 1);
      this.state = 'map';
      this.save();
      Music.play(SONG_MAP);
    }
    levelFailed() {
      if (this.lives <= 0) {
        this.state = 'gameover';
        Sound.lose();
        try { localStorage.removeItem('megagames.quest'); } catch (e) { /* ignore */ }
        this.env.over({ title: 'GAME OVER', color: '#ff5050', lines: [`Reached world ${this.world + 1}: ${WORLDS[this.world].name}`, `Score ${this.score}`] });
        return;
      }
      for (const h of this.heroes) h.power = 'small';
      this.state = 'map';
      this.save();
      Music.play(SONG_MAP);
    }
    // ---------------- coin battle ----------------
    startBattle() {
      this.world = randi(0, 5);
      this.lv = buildLevel(this.world, 0, false, randi(1, 99999), true);
      this.node = { i: 0, k: 'battle' };
      this.setupLevel();
      this.state = 'battle';
      this.banner.show('COIN BATTLE!', '#ffe25c', 1.6, 70);
      Music.play(SONG_OVER);
      this.itemT = 5;
    }
    battleRules(dt) {
      // stomping your rival steals coins
      const [a, b] = this.players;
      for (const [u, v] of [[a, b], [b, a]]) {
        if (u.dead || v.dead || !overlap(u, v)) continue;
        if (u.vy > 0 && u.y + u.h - v.y < 10) { u.vy = -300; this.hurt(v); Sound.punch(0.6); }
        else if (u.star > 0) this.hurt(v);
      }
      this.itemT -= dt;
      if (this.itemT <= 0) {
        this.itemT = rand(6, 10);
        const x = this.camX + rand(40, VW - 40);
        this.items.push({ type: pick(['blossom', 'leaf', 'star', 'bell', 'seed']), x, y: 10, w: 14, h: 14, vx: 0, vy: 0, rise: 0, drop: true });
      }
      // coins rain
      if (Math.random() < dt * 1.5) this.items.push({ type: 'coin', x: this.camX + rand(10, VW - 10), y: 0, w: 10, h: 10, vx: rand(-30, 30), vy: 0, t: 0.5 });
      for (const p of this.players) if (p.x < this.camX - 10) p.x = this.camX - 10;
    }
    respawn(p) { p.dead = false; p.x = this.camX + VW / 2; p.y = 20; p.vy = 0; p.inv = 2; }
    endBattle() {
      this.state = 'gameover';
      const [a, b] = this.players;
      const win = a.coins > b.coins ? a : b.coins > a.coins ? b : null;
      Sound.fanfare();
      this.env.over({ title: win ? win.hero.name + ' WINS!' : 'DRAW!', color: win ? win.hero.color : '#fff', lines: [`PIP ${a.coins} coins  —  POSY ${b.coins} coins`] });
    }

    // ======================================================================
    // Drawing
    // ======================================================================
    prepTiles() {
      const th = this.lv.theme, c = this.lv.castle;
      const mk = (fn) => { const cv = makeCanvas(T, T); fn(cv.getContext('2d')); return cv; };
      const px = (g, x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
      this.tileImg = {
        top: mk((g) => { px(g, 0, 0, 16, 16, c ? '#5a4a5a' : th.g2); px(g, 0, 0, 16, 5, c ? '#7a6a7a' : th.g1); px(g, 0, 5, 16, 1, 'rgba(0,0,0,0.2)'); for (let i = 0; i < 4; i++) px(g, i * 4 + 1, 9 + (i % 2) * 3, 2, 2, th.g3); }),
        fill: mk((g) => { px(g, 0, 0, 16, 16, c ? '#5a4a5a' : th.g2); for (let i = 0; i < 4; i++) px(g, (i * 5) % 14 + 1, (i * 7) % 13 + 1, 2, 2, th.g3); }),
        brick: mk((g) => { px(g, 0, 0, 16, 16, '#b0582a'); px(g, 0, 0, 16, 1, '#e08850'); for (const y of [7, 15]) px(g, 0, y, 16, 1, '#5a2a10'); px(g, 7, 0, 1, 7, '#5a2a10'); px(g, 3, 8, 1, 7, '#5a2a10'); px(g, 12, 8, 1, 7, '#5a2a10'); }),
        used: mk((g) => { px(g, 0, 0, 16, 16, '#8a6a4a'); px(g, 1, 1, 14, 14, '#a8805a'); px(g, 2, 2, 2, 2, '#5a3a20'); px(g, 12, 2, 2, 2, '#5a3a20'); px(g, 2, 12, 2, 2, '#5a3a20'); px(g, 12, 12, 2, 2, '#5a3a20'); }),
        hard: mk((g) => { px(g, 0, 0, 16, 16, '#6a6a7a'); px(g, 1, 1, 14, 14, '#9a9aaa'); px(g, 3, 3, 10, 10, '#7a7a8a'); px(g, 1, 1, 14, 2, '#c0c0d0'); }),
        note: mk((g) => { px(g, 0, 0, 16, 16, '#fff0f8'); px(g, 0, 15, 16, 1, '#a08090'); px(g, 7, 3, 2, 9, '#222'); px(g, 4, 10, 5, 3, '#222'); px(g, 9, 3, 3, 2, '#222'); }),
        semi: mk((g) => { if (th.sky) { px(g, 0, 0, 16, 6, '#fff'); px(g, 0, 6, 16, 2, '#c8d8f0'); } else { px(g, 0, 0, 16, 5, '#c08040'); px(g, 0, 5, 16, 2, '#7a4a20'); px(g, 3, 1, 1, 3, '#7a4a20'); px(g, 11, 1, 1, 3, '#7a4a20'); } }),
        spikes: mk((g) => { px(g, 0, 12, 16, 4, '#888'); g.fillStyle = '#ddd'; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(i * 4, 13); g.lineTo(i * 4 + 2, 3); g.lineTo(i * 4 + 4, 13); g.fill(); } }),
        cannon: mk((g) => { px(g, 0, 0, 16, 16, '#222'); px(g, 2, 2, 12, 12, '#444'); g.fillStyle = '#000'; g.beginPath(); g.arc(8, 8, 4, 0, TAU); g.fill(); }),
        castle: mk((g) => { px(g, 0, 0, 16, 16, '#5a5068'); px(g, 0, 0, 16, 1, '#7a7088'); px(g, 0, 7, 16, 1, '#3a3048'); px(g, 0, 15, 16, 1, '#3a3048'); px(g, 5, 0, 1, 7, '#3a3048'); px(g, 11, 8, 1, 7, '#3a3048'); }),
        q: [0, 1, 2].map((f) => mk((g) => { px(g, 0, 0, 16, 16, '#b07010'); px(g, 1, 1, 14, 14, ['#ffc020', '#ffd850', '#ffe890'][f]); g.fillStyle = '#8a4a00'; g.font = 'bold 12px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 8, 9); })),
      };
    }
    drawTiles(g) {
      const lv = this.lv, I = this.tileImg;
      const x0 = Math.floor(this.camX / T), x1 = Math.ceil((this.camX + VW) / T), y0 = Math.floor(this.camY / T), y1 = Math.ceil((this.camY + VH) / T);
      const qf = Math.floor(this.t * 4) % 4;
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        const t = this.tileAt(tx, ty);
        if (!t) continue;
        let x = tx * T - Math.floor(this.camX), y = ty * T - Math.floor(this.camY);
        const bump = this.bumps.find((b) => b.tx === tx && b.ty === ty);
        if (bump) y -= Math.sin(bump.t / 0.15 * Math.PI) * 5;
        switch (t) {
          case 1: g.drawImage(SOLID.has(this.tileAt(tx, ty - 1)) && this.tileAt(tx, ty - 1) === 1 ? I.fill : I.top, x, y); break;
          case 2: g.drawImage(I.brick, x, y); break;
          case 3: case 4: case 19: g.drawImage(I.q[qf === 3 ? 1 : qf], x, y); break;
          case 5: g.drawImage(I.used, x, y); break;
          case 6: g.drawImage(I.hard, x, y); break;
          case 7: g.drawImage(I.note, x, y); break;
          case 8: this.drawPipe(g, x, y, !this.pipeRight(tx, ty), this.tileAt(tx, ty - 1) !== 8); break;
          case 9: g.drawImage(I.semi, x, y); break;
          case 10: { g.fillStyle = '#ff5010'; g.fillRect(x, y + 3, T, T - 3); g.fillStyle = '#ffd040'; g.fillRect(x, y + 3 + Math.sin(this.t * 4 + tx) * 2, T, 3); break; }
          case 11: g.drawImage(I.spikes, x, y); break;
          case 12: g.drawImage(I.cannon, x, y); break;
          case 13: { const w = Math.abs(Math.cos(this.t * 4 + tx * 0.5)) * 5 + 1; g.fillStyle = '#c08000'; g.fillRect(x + 8 - w - 1, y + 2, w * 2 + 2, 12); g.fillStyle = '#ffd700'; g.fillRect(x + 8 - w, y + 3, w * 2, 10); break; }
          case 15: g.drawImage(I.castle, x, y); break;
        }
      }
    }
    pipeRight(tx, ty) { // is this pipe tile the right half?
      let n = 0; while (this.tileAt(tx - n - 1, ty) === 8) n++;
      return n % 2 === 1;
    }
    drawPipe(g, x, y, left, top) {
      g.fillStyle = '#1a8a2a'; g.fillRect(x, y, T, T);
      g.fillStyle = left ? '#50e060' : '#0a5a1a'; g.fillRect(left ? x + 3 : x + 10, y, 3, T);
      if (top) { g.fillStyle = '#0a5a1a'; g.fillRect(x - (left ? 2 : 0), y, T + 2, 7); g.fillStyle = '#30c040'; g.fillRect(x - (left ? 2 : 0), y + 1, T + 2, 5); }
    }
    drawBg(g) {
      const th = this.lv.theme;
      const grd = g.createLinearGradient(0, 0, 0, VH);
      grd.addColorStop(0, this.lv.castle ? '#1a1020' : th.sky[0]); grd.addColorStop(1, this.lv.castle ? '#301828' : th.sky[1]);
      g.fillStyle = grd; g.fillRect(0, 0, VW, VH);
      if (this.lv.castle) { for (let i = 0; i < 8; i++) { const x = ((i * 70) - this.camX * 0.3) % (VW + 70); g.fillStyle = '#2a1a30'; g.fillRect(x < -30 ? x + VW + 70 : x, 40, 30, 120); } return; }
      if (th.sun) { g.fillStyle = '#fff4a0'; g.beginPath(); g.arc(320 - this.camX * 0.02, 50, 26, 0, TAU); g.fill(); }
      if (th.night) { for (let i = 0; i < 40; i++) { g.fillStyle = '#fff'; g.fillRect((i * 97 - this.camX * 0.05) % VW, (i * 31) % 120, 1, 1); } g.fillStyle = '#ffe'; g.beginPath(); g.arc(340, 40, 14, 0, TAU); g.fill(); }
      // clouds
      g.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 6; i++) { const x = ((i * 110) - this.camX * 0.2) % (VW + 120); const xx = x < -60 ? x + VW + 120 : x; const y = 30 + (i % 3) * 22; g.beginPath(); g.arc(xx, y, 12, 0, TAU); g.arc(xx + 14, y - 5, 14, 0, TAU); g.arc(xx + 28, y, 11, 0, TAU); g.fill(); }
      // hills
      const off = -this.camX * 0.4;
      g.fillStyle = th.hill;
      for (let i = -1; i < 8; i++) { const x = ((i * 120 + off) % (VW + 240) + VW + 240) % (VW + 240) - 120; g.beginPath(); g.ellipse(x, VH - 10 + (LH * T - VH - this.camY) * 0.5, 70, 60 + (i % 3) * 18, 0, Math.PI, TAU); g.fill(); }
      // decoration
      const off2 = -this.camX * 0.7, gy = VH + (LH * T - VH - this.camY) * 0.7 - 30;
      for (let i = 0; i < 10; i++) {
        const x = ((i * 90 + off2) % (VW + 180) + VW + 180) % (VW + 180) - 90;
        g.fillStyle = shade(th.hill, -0.2);
        if (th.deco === 'cactus') { g.fillRect(x, gy - 30, 8, 30); g.fillRect(x - 6, gy - 20, 6, 4); g.fillRect(x - 6, gy - 28, 4, 10); g.fillRect(x + 8, gy - 24, 6, 4); }
        else if (th.deco === 'pine') { g.beginPath(); g.moveTo(x, gy - 40); g.lineTo(x + 14, gy); g.lineTo(x - 14, gy); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x, gy - 40); g.lineTo(x + 5, gy - 26); g.lineTo(x - 5, gy - 26); g.fill(); }
        else if (th.deco === 'palm') { g.fillRect(x, gy - 40, 4, 40); g.beginPath(); g.ellipse(x + 2, gy - 40, 16, 5, 0.3, 0, TAU); g.ellipse(x + 2, gy - 40, 16, 5, -0.3, 0, TAU); g.fill(); }
        else if (th.deco === 'mush') { g.fillRect(x - 3, gy - 30, 6, 30); g.fillStyle = '#e05050'; g.beginPath(); g.ellipse(x, gy - 30, 18, 10, 0, Math.PI, TAU); g.fill(); }
        else if (th.deco === 'spire') { g.fillRect(x - 6, gy - 50, 12, 50); g.beginPath(); g.moveTo(x - 9, gy - 50); g.lineTo(x, gy - 66); g.lineTo(x + 9, gy - 50); g.fill(); }
        else if (th.deco !== 'cloud') { g.beginPath(); g.arc(x, gy, 12, Math.PI, TAU); g.arc(x + 14, gy, 9, Math.PI, TAU); g.fill(); }
      }
    }
    drawHero(g, p) {
      if (p.dead && p.deadT > 2.1) return;
      if (p.inv > 0 && !p.bubble && Math.floor(this.t * 20) % 2) return;
      const x = Math.round(p.x - this.camX), y = Math.round(p.y - this.camY), pw = p.hero.power;
      const pip = p.hero.pidx === 0;
      const main = pip ? '#40c040' : '#ff70b0', dark = pip ? '#207a20' : '#b03a7a';
      const suit = { blossom: '#ff9020', bell: '#60c8ff', shell: '#ffd040', leaf: main }[pw];
      const body = p.star > 0 ? `hsl(${this.t * 900 % 360},100%,60%)` : suit || main;
      g.save();
      g.translate(x + p.w / 2, y + p.h);
      g.scale(p.face, 1);
      if (p.bubble) { g.strokeStyle = 'rgba(200,240,255,0.9)'; g.lineWidth = 1; g.beginPath(); g.arc(0, -8, 12, 0, TAU); g.stroke(); g.fillStyle = 'rgba(200,240,255,0.25)'; g.fill(); }
      if (p.dead) { g.fillStyle = main; g.fillRect(-6, -14, 12, 14); g.fillStyle = '#fff'; g.fillRect(-4, -11, 3, 3); g.fillRect(1, -11, 3, 3); g.restore(); return; }
      const big = pw !== 'small';
      const hgt = big ? (p.duck ? 16 : 24) : 14;
      const walk = p.onGround && Math.abs(p.vx) > 10 ? Math.floor(p.anim * 2) % 2 : 0;
      // feet
      g.fillStyle = '#5a3a1a';
      if (p.onGround) { g.fillRect(-6 + walk * 2, -3, 5, 3); g.fillRect(1 - walk * 2, -3, 5, 3); } else { g.fillRect(-6, -4, 5, 3); g.fillRect(2, -2, 5, 3); }
      if (pw === 'shell') { g.fillStyle = '#c08010'; g.beginPath(); g.ellipse(-3, -hgt * 0.45, 7, hgt * 0.4, 0, 0, TAU); g.fill(); g.fillStyle = '#ffe080'; g.fillRect(-6, -hgt * 0.5, 2, 4); }
      // body: a round sprout
      g.fillStyle = body;
      rrect(g, -6, -hgt + 2, 12, hgt - 4, 5); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(-4, -hgt + 4, 3, hgt - 10);
      // face
      g.fillStyle = '#fff'; g.fillRect(1, -hgt + 5, 4, 4); g.fillStyle = '#000'; g.fillRect(3, -hgt + 6, 2, 3);
      g.fillStyle = '#ffb0a0'; g.fillRect(-1, -hgt + 11, 2, 1);
      // leaf sprout on top (the heroes' signature)
      g.fillStyle = pw === 'leaf' ? '#a0ff60' : dark;
      g.beginPath(); g.ellipse(-1, -hgt, 5, 2.5, -0.5, 0, TAU); g.fill();
      g.fillStyle = dark; g.fillRect(-1, -hgt, 1, 3);
      if (pw === 'blossom') { g.fillStyle = '#ff4060'; g.beginPath(); g.arc(-1, -hgt - 1, 3, 0, TAU); g.fill(); }
      if (pw === 'bell') { g.fillStyle = '#e0f8ff'; g.fillRect(-4, -hgt + 1, 8, 2); }
      // arms
      g.fillStyle = dark;
      if (p.carry) g.fillRect(4, -hgt * 0.5, 5, 3); else g.fillRect(-8 + walk, -hgt * 0.5, 3, 4);
      // tail / wings for leaf
      if (pw === 'leaf') {
        g.fillStyle = '#a0ff60';
        const sw = p.tail > 0 ? Math.sin(p.tail * 40) * 6 : 0;
        g.beginPath(); g.ellipse(-8, -6 + sw, 5, 2, 0.4, 0, TAU); g.fill();
        if (p.fly > 0 || p.flutter > 0) { g.beginPath(); g.ellipse(-4, -hgt + 6, 6, 3, -0.8 + Math.sin(this.t * 30) * 0.5, 0, TAU); g.fill(); }
      }
      g.restore();
      if (this.players.length > 1) { g.fillStyle = p.hero.color; g.font = 'bold 7px sans-serif'; g.textAlign = 'center'; g.fillText(p.hero.pidx === 0 ? 'P1' : 'P2', x + p.w / 2, y - 4); }
    }
    drawEnemy(g, e) {
      const x = Math.round(e.x - this.camX), y = Math.round(e.y - this.camY);
      if (x < -40 || x > VW + 40) return;
      g.save();
      g.translate(x + e.w / 2, y + e.h);
      if (e.flip) g.scale(1, -1), g.translate(0, e.h);
      const s = e.giantMul || 1;
      if (e.frozen > 0) { g.fillStyle = 'rgba(180,240,255,0.85)'; g.fillRect(-e.w / 2 - 1, -e.h - 1, e.w + 2, e.h + 2); }
      const step = Math.floor(e.t * 6) % 2;
      switch (e.type) {
        case 'walker': case 'flyer': {
          // "Mushlet": a grumpy mushroom
          g.scale(s, s);
          if (e.squash) { g.fillStyle = '#a05a2a'; g.fillRect(-7, -4, 14, 4); break; }
          g.fillStyle = '#f0d8b0'; g.fillRect(-4, -7, 8, 7);
          g.fillStyle = '#a05a2a'; g.beginPath(); g.ellipse(0, -8, 8, 6, 0, Math.PI, TAU); g.fill(); g.fillRect(-8, -9, 16, 3);
          g.fillStyle = '#f0d8b0'; g.fillRect(-5, -12, 3, 2); g.fillRect(2, -11, 2, 2);
          g.fillStyle = '#000'; g.fillRect(-3, -6, 2, 2); g.fillRect(1, -6, 2, 2);
          g.fillStyle = '#402010'; g.fillRect(-6 + step, -2, 4, 2); g.fillRect(2 - step, -2, 4, 2);
          if (e.wings) { g.fillStyle = '#fff'; const f = Math.sin(e.t * 20) * 3; g.beginPath(); g.ellipse(-9, -10 + f, 5, 3, 0.5, 0, TAU); g.ellipse(9, -10 + f, 5, 3, -0.5, 0, TAU); g.fill(); }
          break;
        }
        case 'snail': {
          g.scale(s * -e.dir || s, s);
          if (e.state) { g.fillStyle = '#4060d0'; g.beginPath(); g.ellipse(0, -7, 8, 7, 0, 0, TAU); g.fill(); g.strokeStyle = '#a0c0ff'; g.beginPath(); g.arc(0, -7, 4, 0, 5); g.stroke(); break; }
          g.fillStyle = '#c0e060'; g.fillRect(-9, -5, 12, 5); g.fillRect(-11, -12, 4, 8);
          g.fillStyle = '#000'; g.fillRect(-11, -12, 2, 2);
          g.fillStyle = '#4060d0'; g.beginPath(); g.ellipse(2, -10, 8, 8, 0, 0, TAU); g.fill();
          g.strokeStyle = '#a0c0ff'; g.lineWidth = 1.5; g.beginPath(); g.arc(2, -10, 4, 0, 5); g.stroke();
          break;
        }
        case 'spiny': case 'bouncer': {
          g.scale(s, s);
          g.fillStyle = e.type === 'spiny' ? '#e04030' : '#404040'; g.beginPath(); g.arc(0, -7, 7, 0, TAU); g.fill();
          g.fillStyle = '#fff'; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + (e.type === 'bouncer' ? e.t * 6 : 0); g.beginPath(); g.moveTo(Math.cos(a) * 6, -7 + Math.sin(a) * 6); g.lineTo(Math.cos(a) * 10, -7 + Math.sin(a) * 10); g.lineTo(Math.cos(a + 0.3) * 6, -7 + Math.sin(a + 0.3) * 6); g.fill(); }
          g.fillStyle = '#000'; g.fillRect(-3, -9, 2, 2); g.fillRect(2, -9, 2, 2);
          break;
        }
        case 'hammer': {
          g.scale(e.dir, 1);
          g.fillStyle = '#806030'; g.fillRect(-6, -18, 12, 14);
          g.fillStyle = '#f0d8b0'; g.beginPath(); g.arc(0, -18, 6, 0, TAU); g.fill();
          g.fillStyle = '#444'; g.fillRect(-6, -24, 12, 4);
          g.fillStyle = '#000'; g.fillRect(2, -19, 2, 2);
          g.fillStyle = '#5a3a1a'; g.fillRect(-5, -4, 4, 4); g.fillRect(1, -4, 4, 4);
          if (e.throwT < 0.3) { g.fillStyle = '#888'; g.fillRect(4, -28, 6, 4); }
          break;
        }
        case 'plant': {
          if (e.hidden) break;
          g.fillStyle = '#208030'; g.fillRect(-2, -10, 4, 10);
          g.fillStyle = '#e03050'; g.beginPath(); g.arc(0, -16, 7, 0, TAU); g.fill();
          g.fillStyle = '#fff'; for (let i = 0; i < 4; i++) g.fillRect(-5 + i * 3, -16 + (step ? 1 : 0), 2, 2);
          g.fillStyle = '#ffe0e0'; g.fillRect(-4, -20, 2, 2); g.fillRect(2, -21, 2, 2);
          break;
        }
        case 'crusher': {
          g.fillStyle = '#7a8aa0'; g.fillRect(-13, -30, 26, 30);
          g.fillStyle = '#5a6a80'; g.fillRect(-13, -30, 26, 3);
          g.fillStyle = '#fff'; g.fillRect(-8, -22, 5, 5); g.fillRect(3, -22, 5, 5);
          g.fillStyle = '#000'; g.fillRect(-6, -20, 2, 2); g.fillRect(5, -20, 2, 2);
          g.fillStyle = '#000'; g.fillRect(-7, -10, 14, 3);
          g.fillStyle = '#ccc'; for (let i = 0; i < 5; i++) g.fillRect(-13 + i * 6, -1, 3, 3);
          break;
        }
        case 'boss': {
          if (e.inv > 0 && Math.floor(this.t * 20) % 2) break;
          g.scale(e.dir, 1);
          g.fillStyle = '#3a1a4a'; g.fillRect(-12, -26, 24, 22);
          g.fillStyle = '#8040a0'; g.beginPath(); g.arc(0, -26, 10, 0, TAU); g.fill();
          g.fillStyle = '#ff60ff'; g.fillRect(2, -29, 6, 3);
          g.fillStyle = '#c0c0c0'; g.beginPath(); g.moveTo(-8, -34); g.lineTo(-4, -44); g.lineTo(0, -34); g.fill(); g.beginPath(); g.moveTo(0, -34); g.lineTo(4, -44); g.lineTo(8, -34); g.fill();
          g.fillStyle = '#888'; g.fillRect(10, -24, 4, 18);
          g.fillStyle = '#222'; g.fillRect(-10, -4, 8, 4); g.fillRect(2, -4, 8, 4);
          break;
        }
      }
      g.restore();
    }
    drawItem(g, it) {
      const x = Math.round(it.x - this.camX), y = Math.round(it.y - this.camY);
      if (it.type === 'goal') {
        g.fillStyle = '#222'; g.fillRect(x - 2, y - 2, 28, 28);
        const card = ['leaf', 'blossom', 'star'][Math.floor(this.t * 6) % 3];
        g.fillStyle = '#fff'; g.fillRect(x, y, 24, 24);
        this.drawItemIcon(g, card, x + 12, y + 12);
        g.fillStyle = '#fff'; g.font = 'bold 7px sans-serif'; g.textAlign = 'center'; g.fillText('GOAL', x + 12, y - 5);
        return;
      }
      if (it.type === 'coin') { g.fillStyle = '#ffd700'; g.fillRect(x, y, 8, 10); return; }
      this.drawItemIcon(g, it.type, x + 7, y + 7);
    }
    drawItemIcon(g, type, cx, cy) {
      g.save(); g.translate(cx, cy);
      switch (type) {
        case 'seed': g.fillStyle = '#ff5050'; g.beginPath(); g.ellipse(0, 0, 6, 7, 0, 0, TAU); g.fill(); g.fillStyle = '#40c040'; g.beginPath(); g.ellipse(2, -7, 4, 2, -0.4, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.fillRect(-3, -2, 2, 2); break;
        case 'oneup': g.fillStyle = '#40e070'; g.beginPath(); g.ellipse(0, 0, 6, 7, 0, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 6px sans-serif'; g.textAlign = 'center'; g.fillText('1UP', 0, 2); break;
        case 'blossom': for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + this.t; g.fillStyle = '#ff9020'; g.beginPath(); g.arc(Math.cos(a) * 4, Math.sin(a) * 4, 3.5, 0, TAU); g.fill(); } g.fillStyle = '#ffe040'; g.beginPath(); g.arc(0, 0, 3, 0, TAU); g.fill(); break;
        case 'leaf': g.fillStyle = '#70d040'; g.beginPath(); g.ellipse(0, 0, 7, 4, -0.5, 0, TAU); g.fill(); g.strokeStyle = '#307010'; g.beginPath(); g.moveTo(-6, 3); g.lineTo(6, -3); g.stroke(); break;
        case 'bell': g.fillStyle = '#60c8ff'; g.beginPath(); g.moveTo(-6, 4); g.quadraticCurveTo(-5, -7, 0, -7); g.quadraticCurveTo(5, -7, 6, 4); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 5, 2, 0, TAU); g.fill(); break;
        case 'shell': g.fillStyle = '#ffd040'; g.beginPath(); g.ellipse(0, 0, 7, 6, 0, 0, TAU); g.fill(); g.strokeStyle = '#a07000'; g.beginPath(); g.arc(0, 0, 3, 0, 5); g.stroke(); break;
        case 'star': { g.fillStyle = `hsl(${this.t * 600 % 360},100%,60%)`; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 3 : 7, a = i / 10 * TAU - Math.PI / 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); break; }
        case 'crown': g.fillStyle = '#ffd700'; g.beginPath(); g.moveTo(-8, 6); g.lineTo(-8, -4); g.lineTo(-4, 1); g.lineTo(0, -7); g.lineTo(4, 1); g.lineTo(8, -4); g.lineTo(8, 6); g.fill(); g.fillStyle = '#f33'; g.fillRect(-1, 1, 3, 3); break;
      }
      g.restore();
    }
    drawLevel(g) {
      const v = this.vg;
      v.imageSmoothingEnabled = false;
      this.drawBg(v);
      for (const p of this.plats) { v.fillStyle = '#c08040'; v.fillRect(Math.round(p.x - this.camX), Math.round(p.y - this.camY), p.w, p.h); v.fillStyle = '#7a4a20'; v.fillRect(Math.round(p.x - this.camX), Math.round(p.y - this.camY) + 5, p.w, 3); }
      this.drawTiles(v);
      for (const it of this.items) this.drawItem(v, it);
      for (const e of this.ents) this.drawEnemy(v, e);
      for (const b of this.bars) for (let i = 0; i < b.n; i++) { const fx = b.x + Math.cos(b.a) * i * 8 - this.camX, fy = b.y + Math.sin(b.a) * i * 8 - this.camY; v.fillStyle = i % 2 ? '#ffd040' : '#ff6020'; v.beginPath(); v.arc(fx, fy, 4, 0, TAU); v.fill(); }
      for (const s of this.shots) {
        const x = s.x - this.camX, y = s.y - this.camY;
        if (s.type === 'fire' || s.type === 'pfire') { v.fillStyle = '#ff6020'; v.beginPath(); v.arc(x + 3, y + 3, 4, 0, TAU); v.fill(); v.fillStyle = '#ffe040'; v.beginPath(); v.arc(x + 3, y + 3, 2, 0, TAU); v.fill(); }
        else if (s.type === 'ice') { v.fillStyle = '#c0f0ff'; v.beginPath(); v.arc(x + 3, y + 3, 4, 0, TAU); v.fill(); }
        else if (s.type === 'hammer') { v.save(); v.translate(x + 4, y + 4); v.rotate(s.t * 12); v.fillStyle = '#888'; v.fillRect(-4, -2, 8, 4); v.fillStyle = '#6a4a2a'; v.fillRect(-1, 0, 2, 7); v.restore(); }
        else if (s.type === 'wave') { v.fillStyle = 'rgba(255,96,255,0.8)'; v.fillRect(x, y, 10, 10); }
      }
      for (const p of this.players) this.drawHero(v, p);
      v.save(); v.translate(-this.camX, -this.camY); this.parts.draw(v); v.restore();
      if (this.lv.theme.night && !this.lv.castle) {
        v.save();
        v.fillStyle = 'rgba(0,0,20,0.65)';
        v.beginPath(); v.rect(0, 0, VW, VH);
        for (const p of this.players) if (!p.dead) { v.moveTo(p.x - this.camX + 6 + 70, p.y - this.camY); v.arc(p.x - this.camX + 6, p.y - this.camY, 70, 0, TAU, true); }
        v.fill('evenodd');
        v.restore();
      }
      g.imageSmoothingEnabled = false;
      g.drawImage(this.view, 0, 0, W, H);
      g.imageSmoothingEnabled = true;
      // HUD (full resolution)
      g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(0, H - 64, W, 64);
      if (this.battle) {
        const [a, b] = this.players;
        text(g, `PIP  ${a.coins}`, 30, H - 32, 30, a.hero.color, 'left', { head: true });
        text(g, `${b.coins}  POSY`, W - 30, H - 32, 30, b.hero.color, 'right', { head: true });
        text(g, `${Math.ceil(this.time)}`, W / 2, H - 32, 34, '#fff', 'center', { head: true });
      } else {
        text(g, this.lv.castle ? `${this.world + 1}-FORTRESS` : `WORLD ${this.world + 1}-${this.node.lvl + 1}`, 24, H - 44, 20, '#fff', 'left', { head: true });
        text(g, `♥ x${this.lives}   ◎ ${this.coins}   ${String(this.score).padStart(7, '0')}`, 24, H - 18, 20, '#ffe25c');
        text(g, `TIME ${Math.max(0, Math.ceil(this.time))}`, W - 24, H - 44, 20, '#fff', 'right', { head: true });
        // P meters and reserves
        this.players.forEach((p, i) => {
          const x = W / 2 - 200 + i * 230;
          text(g, p.hero.name, x, H - 46, 16, p.hero.color, 'left', { head: true });
          for (let k = 0; k < 6; k++) { g.fillStyle = p.pm * 6 > k ? (k === 5 ? '#ff4040' : '#fff') : '#444'; g.beginPath(); g.moveTo(x + 60 + k * 14, H - 52); g.lineTo(x + 70 + k * 14, H - 46); g.lineTo(x + 60 + k * 14, H - 40); g.fill(); }
          if (p.pm >= 1) text(g, 'P', x + 150, H - 46, 16, Math.floor(this.t * 8) % 2 ? '#ff4040' : '#fff', 'left', { head: true });
          g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x + 172, H - 58, 30, 30);
          if (p.reserve) { g.save(); g.translate(x + 187, H - 43); g.scale(1.8, 1.8); this.drawItemIcon(g, p.reserve, 0, 0); g.restore(); }
          text(g, ITEMS[p.hero.power] ? ITEMS[p.hero.power].name : p.hero.power === 'big' ? 'Big' : 'Small', x, H - 20, 14, '#ccc');
        });
        // cards
        for (let i = 0; i < 3; i++) { g.strokeStyle = '#fff'; g.strokeRect(W - 150 + i * 42, H - 32, 34, 26); if (this.cards[i]) { g.save(); g.translate(W - 133 + i * 42, H - 19); g.scale(1.6, 1.6); this.drawItemIcon(g, this.cards[i], 0, 0); g.restore(); } }
        if (this.boss && this.boss.alive && this.bossLock) { g.fillStyle = '#300'; g.fillRect(W / 2 - 150, 20, 300, 16); g.fillStyle = '#ff60ff'; g.fillRect(W / 2 - 150, 20, 300 * this.boss.hp / this.boss.max, 16); text(g, 'GLOOM KNIGHT', W / 2, 50, 18, '#ff60ff', 'center', { head: true }); }
        if (this.cardMsg && this.clearT > 0) text(g, this.cardMsg, W / 2, H / 2 + 80, 40, '#4f4', 'center', { head: true });
      }
    }
    drawMap(g) {
      const th = WORLDS[this.world];
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, th.sky[0]); grd.addColorStop(1, th.hill);
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      // board
      panel(g, 40, 140, W - 80, 480, shade(th.hill, -0.15), '#000');
      for (let i = 0; i < 40; i++) { g.fillStyle = shade(th.hill, -0.25); const x = 60 + (i * 137) % (W - 140), y = 160 + (i * 71) % 440; g.beginPath(); g.arc(x, y, 8 + (i % 3) * 4, 0, TAU); g.fill(); }
      const nodes = this.nodes();
      g.strokeStyle = '#f8e8c0'; g.lineWidth = 14; g.lineCap = 'round';
      g.beginPath(); nodes.forEach((n, i) => (i ? g.lineTo(n.x, n.y) : g.moveTo(n.x, n.y))); g.stroke();
      g.strokeStyle = '#c0a870'; g.lineWidth = 4; g.setLineDash([8, 10]); g.stroke(); g.setLineDash([]);
      nodes.forEach((n, i) => {
        const done = this.cleared[this.nodeKey(i)];
        if (n.k === 'start') { panel(g, n.x - 34, n.y - 22, 68, 44, '#fff', '#000'); text(g, 'START', n.x, n.y, 16, '#000', 'center', { outline: false, head: true }); }
        else if (n.k === 'lvl') { g.fillStyle = done ? '#ffd040' : '#ff7030'; rrect(g, n.x - 26, n.y - 26, 52, 52, 8); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 3; g.stroke(); text(g, done ? '✓' : String(n.lvl + 1), n.x, n.y + 2, 28, '#fff', 'center', { head: true }); }
        else if (n.k === 'hut') { g.fillStyle = done ? '#aaa' : '#ff60a0'; g.fillRect(n.x - 24, n.y - 10, 48, 34); g.beginPath(); g.moveTo(n.x - 30, n.y - 8); g.lineTo(n.x, n.y - 34); g.lineTo(n.x + 30, n.y - 8); g.fillStyle = done ? '#888' : '#c03070'; g.fill(); text(g, 'ITEM', n.x, n.y + 8, 13, '#fff', 'center', { head: true }); }
        else { g.fillStyle = done ? '#888' : '#4a3a5a'; g.fillRect(n.x - 34, n.y - 40, 68, 66); for (let k = 0; k < 4; k++) g.fillRect(n.x - 34 + k * 20, n.y - 52, 10, 12); g.fillStyle = '#000'; g.fillRect(n.x - 10, n.y, 20, 26); text(g, 'FORT', n.x, n.y - 18, 14, '#ff60ff', 'center', { head: true }); }
      });
      // heroes on the map
      const n = nodes[this.mapPos];
      const bob = Math.abs(Math.sin(this.t * 4)) * 8;
      this.heroes.forEach((h, i) => {
        g.save(); g.translate(n.x - 14 + i * 28, n.y - 40 - bob); g.scale(3, 3);
        const fake = { hero: h, x: 0, y: 0, w: 12, h: h.power === 'small' ? 14 : 24, face: 1, onGround: true, vx: 0, anim: 0, inv: 0, star: 0, dead: false, pm: 0, tail: 0 };
        const cx = this.camX, cy = this.camY; this.camX = 0; this.camY = 0;
        const pl = this.players; this.players = [fake];
        this.drawHero(g, Object.assign(fake, { y: -fake.h, x: -6 }));
        this.players = pl; this.camX = cx; this.camY = cy;
        g.restore();
      });
      text(g, `WORLD ${this.world + 1}: ${th.name.toUpperCase()}`, W / 2, 60, 40, '#fff', 'center', { head: true, lw: 7 });
      text(g, `♥ x${this.lives}    ◎ ${this.coins}    ${String(this.score).padStart(7, '0')}`, W / 2, 105, 22, '#ffe25c', 'center');
      const cur = nodes[this.mapPos];
      const hint = cur.k === 'start' ? 'Move right to the first level' : cur.k === 'hut' ? (this.cleared[this.nodeKey(cur.i)] ? 'Hut emptied' : '✕ enter the item hut') : cur.k === 'castle' ? '✕ storm the fortress' : `✕ play level ${cur.lvl + 1}`;
      text(g, hint + '    △ items (' + this.inventory.length + ')', W / 2, 660, 22, '#fff', 'center');
      text(g, 'Clear a level to open the path beyond it', W / 2, 692, 16, '#ddd', 'center');
      if (this.invOpen) {
        panel(g, 240, 220, 800, 260);
        text(g, 'ITEMS — use one before a level', W / 2, 255, 26, '#ffe25c', 'center', { head: true });
        if (!this.inventory.length) text(g, 'Empty. Visit item huts!', W / 2, 350, 24, '#fff', 'center');
        this.inventory.forEach((it, i) => {
          const x = W / 2 - (this.inventory.length - 1) * 45 + i * 90, y = 350;
          if (i === this.invSel) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(x - 34, y - 34, 68, 68); }
          g.save(); g.translate(x, y); g.scale(4, 4); this.drawItemIcon(g, it, 0, 0); g.restore();
        });
        if (this.inventory.length) text(g, ITEMS[this.inventory[this.invSel]].name + '  (✕ use, ○ close)', W / 2, 440, 22, '#fff', 'center');
      }
    }
    drawHut(g) {
      g.fillStyle = '#3a1a2a'; g.fillRect(0, 0, W, H);
      text(g, 'ITEM HUT', W / 2, 120, 60, '#ff60a0', 'center', { head: true, lw: 8 });
      text(g, 'Pick one chest!', W / 2, 190, 26, '#fff', 'center');
      for (let i = 0; i < 3; i++) {
        const x = W / 2 - 300 + i * 300, y = 380, sel = i === this.hutSel;
        g.fillStyle = sel ? '#ffd040' : '#a06020'; rrect(g, x - 80, y - 60, 160, 120, 10); g.fill();
        g.fillStyle = '#5a3010'; g.fillRect(x - 80, y - 10, 160, 10);
        g.fillStyle = '#ffd700'; g.fillRect(x - 10, y - 20, 20, 24);
        if (sel) { g.strokeStyle = '#fff'; g.lineWidth = 5; rrect(g, x - 86, y - 66, 172, 132, 12); g.stroke(); }
      }
    }
    draw(g) {
      if (this.state === 'map' || this.state === 'ending' || this.state === 'gameover' && !this.lv) this.drawMap(g);
      else if (this.state === 'hut') this.drawHut(g);
      else if (this.lv) this.drawLevel(g);
      this.banner.draw(g, W / 2, H / 2 - 60);
    }
  }
  function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
  function setTimeoutFrames(game, secs, fn) { game.pending = { t: secs, fn }; }

  Hub.register({
    id: 'quest', title: 'Sprout Quest', players: '1-2P co-op', color: '#3a8ae0', accent: '#70d040',
    tagline: 'A seven-world platform adventure with power suits, flight and 2-player co-op.',
    desc: 'Pip and Posy set out across seven worlds to win back the Sun Crowns from the Gloom Baron. Run to charge the P-meter and fly with the Glider Leaf, throw fire and frost, hide in a Shell Suit, raid item huts and storm fortresses. Two players play together at the same time, or face off in Coin Battle.',
    options: [
      { key: 'mode', label: 'Mode', values: ['Adventure', 'Coin Battle'], when: (n) => n >= 2 },
      { key: 'start', label: 'Adventure', values: ['Continue', 'New game'], when: (n, o) => n < 2 || o.mode === 'Adventure' },
    ],
    help: [['LS', 'Move / duck'], ['A', 'Jump (hold for higher); with Leaf: flutter / fly when P is full'], ['X', 'Run (hold) · fire / frost / tail attack'], ['R1', 'Run'], ['Y', 'Drop reserve item  ·  on the map: item menu'], ['LS', 'Run on a shell while holding run: carry it']],
    icon(g, w, h, t) {
      g.fillStyle = '#7ec8ff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#50b048'; g.beginPath(); g.ellipse(w * 0.75, h, 90, 70, 0, Math.PI, TAU); g.fill();
      g.fillStyle = '#6ad040'; g.fillRect(0, h - 28, w, 8); g.fillStyle = '#a8682e'; g.fillRect(0, h - 20, w, 20);
      g.fillStyle = '#ffc020'; g.fillRect(w * 0.45, h * 0.25, 26, 26); text(g, '?', w * 0.45 + 13, h * 0.25 + 14, 20, '#8a4a00', 'center', { outline: false, head: true });
      const y = h - 28 - 34 - Math.abs(Math.sin(t * 3)) * 30;
      g.fillStyle = '#40c040'; rrect(g, w * 0.3, y, 24, 34, 9); g.fill();
      g.fillStyle = '#fff'; g.fillRect(w * 0.3 + 14, y + 8, 6, 6);
      g.fillStyle = '#207a20'; g.beginPath(); g.ellipse(w * 0.3 + 10, y - 2, 10, 4, -0.5, 0, TAU); g.fill();
    },
    create(env) { return new Game(env); },
  });
})();
