'use strict';
// =====================================================================
//  GLASS JAW: behind-the-back arcade boxing.
//  Circuit: fight ten oddball opponents with readable tells and specials.
//  Versus: two players, split screen, each sees their rival face-on.
//  Spice: hold-to-charge hooks, hype mode, a crowd that throws things,
//  tag-team circuit for two players.
// =====================================================================
(function () {
  // look: skin, hair, style, trunks, gloves, w (width), belly, extra
  const ROSTER = [
    { name: 'Rusty Hinge', from: 'Scrapyard, USA', skin: '#e8b48a', hair: '#8a4a20', style: 'flat', trunks: '#3a6dff', gloves: '#d02020', w: 1, extra: 'bandage',
      hp: 70, pow: 0.7, speed: 0.6, guard: 0.15, pattern: ['jab', 'wait', 'hookR', 'wait', 'wait', 'jab', 'body'], special: null, quote: 'I oiled myself up special for this!' },
    { name: 'Baron Bratwurst', from: 'Sausageburg', skin: '#ffd2b0', hair: '#f0e070', style: 'side', trunks: '#202020', gloves: '#a02020', w: 1.15, extra: 'monocle',
      hp: 85, pow: 0.85, speed: 0.7, guard: 0.3, pattern: ['jab', 'jab', 'wait', 'hookL', 'wait', 'body', 'hookR'], special: 'slam', quote: 'Ze Baron does not lose. Ze Baron merely... postpones winning.' },
    { name: 'Disco Dynamo', from: 'Studio 79', skin: '#8d5524', hair: '#2a1a0a', style: 'afro', trunks: '#ff40c0', gloves: '#ffd400', w: 1, extra: 'shades',
      hp: 90, pow: 0.8, speed: 0.95, guard: 0.35, pattern: ['jab', 'dance', 'hookL', 'hookR', 'wait', 'spin', 'wait'], special: 'spin', quote: 'Feel the groove, baby. Feel it right in your jaw.' },
    { name: 'El Toro Loco', from: 'Pamplona Ring', skin: '#c68642', hair: '#111', style: 'mohawk', trunks: '#d01020', gloves: '#111', w: 1.2, extra: 'horns',
      hp: 105, pow: 1, speed: 0.85, guard: 0.3, pattern: ['jab', 'wait', 'charge', 'wait', 'body', 'hookL', 'charge'], special: 'charge', quote: 'Wave your little red gloves. I dare you.' },
    { name: 'Professor Knuckles', from: 'Uni of Hard Knocks', skin: '#f1c27d', hair: '#ccc', style: 'bald', trunks: '#40603a', gloves: '#6a4a2a', w: 0.95, extra: 'glasses',
      hp: 100, pow: 0.9, speed: 1, guard: 0.55, pattern: ['feint', 'jab', 'hookR', 'feint', 'upper', 'wait', 'jab', 'jab'], special: 'feint', quote: 'I have calculated 47 ways to defeat you. You have calculated zero.' },
    { name: 'Mama Mittens', from: 'Grandma\'s Kitchen', skin: '#ffdbac', hair: '#bbb', style: 'bun', trunks: '#ff80a0', gloves: '#a040ff', w: 1.25, extra: 'pearls',
      hp: 120, pow: 1.1, speed: 0.8, guard: 0.45, pattern: ['body', 'body', 'wait', 'slam', 'jab', 'hookL', 'wait'], special: 'slam', quote: 'Eat your vegetables, sweetie. And this left hook.' },
    { name: 'Sir Cumference', from: 'Round Table', skin: '#ffd2b0', hair: '#c08040', style: 'curly', trunks: '#ffd400', gloves: '#3050c0', w: 1.5, extra: 'crown', belly: true,
      hp: 140, pow: 1.1, speed: 0.75, guard: 0.4, pattern: ['jab', 'belly', 'wait', 'hookR', 'belly', 'upper', 'wait'], special: 'belly', quote: 'My belly has defeated eleven knights and a dragon.' },
    { name: 'Shadow Viper', from: 'Unknown', skin: '#5a3a2a', hair: '#111', style: 'mask', trunks: '#202030', gloves: '#20c060', w: 0.9, extra: 'mask',
      hp: 110, pow: 1, speed: 1.35, guard: 0.6, pattern: ['jab', 'flurry', 'wait', 'hookL', 'feint', 'upper', 'flurry'], special: 'flurry', quote: '...' },
    { name: 'Iron Yeti', from: 'Mount Frostbite', skin: '#e0f0ff', hair: '#fff', style: 'fur', trunks: '#4080c0', gloves: '#8ac0ff', w: 1.6, extra: 'fur',
      hp: 170, pow: 1.35, speed: 0.85, guard: 0.5, pattern: ['jab', 'quake', 'wait', 'hookL', 'hookR', 'quake', 'upper', 'wait'], special: 'quake', quote: 'RRRAAAAWWWRR. (He says hello.)' },
    { name: 'Captain Comet', from: 'The Champion', skin: '#f1c27d', hair: '#ffd400', style: 'quiff', trunks: '#fff', gloves: '#ffd400', w: 1.1, extra: 'belt',
      hp: 160, pow: 1.3, speed: 1.3, guard: 0.65, pattern: ['jab', 'hookL', 'feint', 'meteor', 'wait', 'flurry', 'upper', 'spin', 'meteor'], special: 'meteor', quote: 'Nobody has lasted three rounds with me. Nobody.' },
  ];
  const HUMAN_LOOKS = [
    { name: 'Kid Comet', skin: '#f1c27d', hair: '#222', style: 'flat', trunks: '#2ad4ff', gloves: '#2ad4ff', w: 1 },
    { name: 'Lil Thunder', skin: '#8d5524', hair: '#111', style: 'mohawk', trunks: '#ffb020', gloves: '#ffb020', w: 1 },
  ];
  // attack definitions: windup (s, before speed scaling), dmg, avoid rules
  const ATK = {
    jab: { wind: 0.4, strike: 0.1, rec: 0.35, dmg: 6, high: true, dodge: ['L', 'R', 'D'], block: true },
    body: { wind: 0.5, strike: 0.1, rec: 0.4, dmg: 7, high: false, dodge: ['L', 'R'], block: true },
    hookL: { wind: 0.7, strike: 0.12, rec: 0.6, dmg: 13, high: true, dodge: ['R', 'D'], block: true },
    hookR: { wind: 0.7, strike: 0.12, rec: 0.6, dmg: 13, high: true, dodge: ['L', 'D'], block: true },
    upper: { wind: 0.85, strike: 0.12, rec: 0.75, dmg: 18, high: true, dodge: ['L', 'R'], block: false },
    charge: { wind: 1.1, strike: 0.15, rec: 0.9, dmg: 22, high: true, dodge: ['L', 'R'], block: false },
    belly: { wind: 0.9, strike: 0.15, rec: 0.8, dmg: 16, high: false, dodge: ['L', 'R'], block: false },
    quake: { wind: 1.0, strike: 0.2, rec: 0.9, dmg: 18, high: false, dodge: ['D'], block: false },
    meteor: { wind: 1.0, strike: 0.15, rec: 1.0, dmg: 28, high: true, dodge: ['L', 'R'], block: false },
    slam: { wind: 0.8, strike: 0.15, rec: 0.7, dmg: 15, high: false, dodge: ['L', 'R'], block: true },
    // the player's punches
    pjab: { wind: 0.06, strike: 0.08, rec: 0.16, dmg: 3.2, high: true, dodge: ['L', 'R', 'D'], block: true },
    pbody: { wind: 0.06, strike: 0.08, rec: 0.16, dmg: 2.8, high: false, dodge: ['L', 'R'], block: true },
    phook: { wind: 0.12, strike: 0.1, rec: 0.35, dmg: 8, high: true, dodge: ['L', 'R', 'D'], block: true, heavy: true },
    star: { wind: 0.3, strike: 0.12, rec: 0.45, dmg: 0, high: true, dodge: ['L', 'R'], block: false, star: true },
  };
  const ROUND_TIME = 90; // real seconds per round (shown as 3:00)

  const SONG = {
    bpm: 128,
    tracks: [
      { wave: 'square', vol: 0.06, notes: 'A4 . C5 . E5 . A5 . G5 . E5 . D5 . C5 . A4 . C5 . E5 . G5 . F5 . E5 . D5 . E5 .', vib: true },
      { wave: 'sawtooth', vol: 0.05, notes: 'A2 A2 . A2 . A2 . A2 F2 F2 . F2 . F2 . F2 G2 G2 . G2 . G2 . G2 E2 E2 . E2 . E2 . G#2' },
      { wave: 'drum', vol: 0.12, notes: 'k . h k s . h . k . h k s . h s' },
    ],
  };

  class Fighter {
    constructor(look, stats, human) {
      this.look = look; this.human = human;
      this.maxHp = stats.hp; this.hp = stats.hp; this.pow = stats.pow; this.speed = stats.speed;
      this.hearts = 20; this.stars = 0; this.hype = 0; this.hypeT = 0;
      this.state = 'idle'; this.t = 0; this.atk = null; this.side = null;
      this.dodge = null; this.block = null; this.kd = 0; this.totalKd = 0; this.points = 0;
      this.tired = 0; this.flash = 0; this.shakeT = 0; this.getup = 0; this.hitDir = 0; this.charge = 0;
      this.x = 0; this.anim = 0; this.count = 0;
    }
    busy() { return ['windup', 'strike', 'recover', 'hit', 'stun', 'down', 'dodge'].includes(this.state); }
  }

  class Game {
    constructor(env) {
      this.env = env; this.opts = env.opts;
      this.parts = new Particles(); this.shake = new Shake(); this.banner = new Banner();
      this.versus = this.opts.mode === 'Versus' && env.players.length >= 2;
      this.time = 0; this.round = 1; this.roundT = ROUND_TIME;
      this.throwables = [];
      if (this.versus) {
        const a = ROSTER[ROSTER.findIndex((r) => r.name === this.opts.p1char)] || ROSTER[0];
        const b = ROSTER[ROSTER.findIndex((r) => r.name === this.opts.p2char)] || ROSTER[1];
        this.f = [this.makeHuman(a, 0), this.makeHuman(b, 1)];
        this.f[0].foe = this.f[1]; this.f[1].foe = this.f[0];
        this.state = 'intro'; this.stateT = 3;
        this.banner.show('FIGHT!', '#ffe25c', 1.2);
      } else {
        this.circuitIdx = Math.max(0, ROSTER.findIndex((r) => r.name === this.opts.start));
        this.wins = 0;
        this.setupCircuit();
      }
      this.crowd = null;
    }
    destroy() { if (this.crowd) this.crowd.stop(); }
    makeHuman(char, pi) {
      const p = this.env.players[pi];
      const f = new Fighter(char, { hp: 100, pow: 0.85 + char.pow * 0.25, speed: 0.9 + char.speed * 0.15 }, true);
      f.dev = p.dev; f.pidx = pi; f.color = p.color; f.name = p.name + ' (' + char.name + ')';
      return f;
    }
    setupCircuit() {
      const opp = ROSTER[this.circuitIdx];
      const humans = this.env.players;
      const lookIdx = 0;
      const me = new Fighter(HUMAN_LOOKS[lookIdx], { hp: 100, pow: 1, speed: 1 }, true);
      me.dev = humans[0].dev; me.pidx = 0; me.color = humans[0].color; me.name = humans.length > 1 ? 'Team ' + HUMAN_LOOKS[0].name : HUMAN_LOOKS[0].name;
      const cpu = new Fighter(opp, opp, false);
      cpu.name = opp.name; cpu.ai = { step: 0, wait: 1.2, react: 0, flurry: 0 };
      me.foe = cpu; cpu.foe = me;
      this.f = [me, cpu];
      this.round = 1; this.roundT = ROUND_TIME;
      this.state = 'card'; this.stateT = 4.2;
      this.tagTurn = 0;
    }
    // device controlling human fighter
    devOf(f) {
      if (!f.human) return null;
      if (!this.versus && this.env.players.length > 1) return this.env.players[this.tagTurn % 2].dev;
      return f.dev;
    }

    // ---------------- actions ----------------
    startAttack(f, kind, side) {
      if (f.tired > 0 && f.human) return;
      const a = ATK[kind];
      f.state = 'windup'; f.atk = kind; f.side = side || 'L';
      f.t = a.wind / (f.human ? f.speed : f.speed * (this.opts.difficulty === 'Hard' ? 1.25 : this.opts.difficulty === 'Easy' ? 0.85 : 1));
      f.flash = f.human ? 0 : 0.25;
      if (!f.human && a.wind >= 0.6) Sound.tone(1600, 'sine', 0.08, 0.15, 2400);
    }
    resolve(f) {
      const a = ATK[f.atk], d = f.foe;
      if (d.state === 'down') return;
      let dmg = a.dmg * f.pow;
      if (f.hypeT > 0) dmg *= 1.6;
      if (f.atk === 'star') dmg = 14 + 8 * f.starPower;
      if (f.atk === 'phook') dmg *= 0.8 + f.charge * 0.8;
      // avoided?
      const dodging = d.state === 'dodge' ? d.dodge : null;
      if (dodging && a.dodge.includes(dodging)) {
        this.miss(f, d);
        return;
      }
      // blocked?
      const blocking = d.block && d.state !== 'hit' && d.state !== 'stun' && d.state !== 'windup' && d.state !== 'strike' && d.state !== 'recover';
      if (blocking && a.block && ((a.high && d.block === 'high') || (!a.high && d.block === 'low') || (!d.human && d.block === 'high' && f.atk === 'pjab'))) {
        f.hearts = Math.max(0, f.hearts - (f.human ? 1 : 0));
        d.hp -= dmg * 0.12;
        Sound.thud(); this.spark(d, '#aaa', 6);
        if (f.human && f.hearts <= 0) this.tire(f);
        if (!d.human && !f.human) return;
        if (f.human) { f.state = 'recover'; f.t = 0.25; }
        return;
      }
      // counter bonus: hitting someone who is winding up or recovering
      let counter = false;
      if (d.state === 'windup' && ATK[d.atk].wind >= 0.6 && f.human) counter = true;
      if (d.state === 'recover' && d.whiffed) counter = true;
      if (counter) dmg *= 1.5;
      this.land(f, d, dmg, counter, a);
    }
    miss(f, d) {
      Sound.whoosh();
      f.whiffed = true;
      d.hype = Math.min(1, d.hype + 0.08);
      if (!f.human) { f.t = ATK[f.atk].rec * 1.3; }
      if (d.human) this.say(d, 'DODGED!', '#9ff');
    }
    land(f, d, dmg, counter, a) {
      d.hp -= dmg;
      d.hitDir = f.side === 'L' ? 1 : -1;
      d.shakeT = 0.25;
      const heavy = dmg > 12 || f.atk === 'star';
      if (d.state !== 'down') {
        d.state = counter && !d.human ? 'stun' : 'hit';
        d.t = counter && !d.human ? 1.1 : heavy ? 0.45 : 0.22;
        d.atk = null; d.block = null;
      }
      Sound.punch(Math.min(1, dmg / 20));
      if (heavy) { this.shake.add(dmg * 0.8, 0.3); Sound.ooh(); }
      this.spark(d, counter ? '#ffe25c' : '#fff', counter ? 26 : 12);
      if (f.human) {
        f.hype = Math.min(1, f.hype + (counter ? 0.18 : 0.05));
        f.hearts = Math.min(20, f.hearts + (counter ? 2 : 0));
        if (counter && !this.versus) { f.stars = Math.min(3, f.stars + 1); this.say(f, '★ STAR!', '#ffe25c'); Sound.coin(); }
        if (this.versus && counter) { f.stars = Math.min(3, f.stars + 1); this.say(f, '★ COUNTER!', '#ffe25c'); }
        if (f.hype >= 1 && f.hypeT <= 0) { f.hypeT = 8; f.hype = 0; this.say(f, 'HYPE MODE!', '#ff40c0'); Sound.powerup(); Sound.cheer(); }
      }
      if (d.human) {
        d.hearts = Math.max(0, d.hearts - 3);
        if (!this.versus) d.stars = 0; // getting hit loses your stars, like the classics
        if (d.hearts <= 0) this.tire(d);
        this.env.rumble(d.pidx, Math.min(1, dmg / 15), 0.6, 160);
      }
      f.points += Math.round(dmg * 10);
      if (d.hp <= 0) this.knockdown(d, f);
    }
    tire(f) { f.tired = 3.5; f.hearts = 0; this.say(f, 'TIRED!', '#ff80c0'); }
    spark(d, col, n) {
      const cx = this.viewCenter(d), y = d.human && !this.versus ? 600 : 300;
      this.parts.burst(cx + rand(-30, 30), y + rand(-40, 40), n, [col, '#fff'], 300, 0.4, 7);
    }
    viewCenter(f) { if (!this.versus) return W / 2; return f === this.f[0] ? W * 0.75 : W * 0.25; } // where f's body appears (front view)
    say(f, str, col) { f.msg = { str, col, t: 1.2 }; }
    knockdown(d, by) {
      d.hp = 0; d.state = 'down'; d.t = 0; d.kd++; d.totalKd++; d.count = 0; d.getup = 0;
      d.atk = null; d.block = null;
      by.state = 'idle'; by.points += 500;
      Sound.explode(0.4); Sound.cheer();
      this.shake.add(16, 0.6);
      this.state = 'count'; this.countT = 0; this.countN = 0;
      this.banner.show('DOWN!', '#ff4040', 1.2, 110);
      this.env.rumble(d.pidx, 1, 1, 600);
      // the crowd throws stuff
      for (let i = 0; i < 6; i++) this.throwables.push({ x: rand(100, W - 100), y: H + 20, vx: rand(-80, 80), vy: rand(-700, -500), r: rand(0, TAU), kind: pick(['hat', 'rose', 'cup']), t: 2 });
    }

    // ---------------- update ----------------
    update(dt) {
      this.time += dt;
      this.parts.update(dt); this.shake.update(dt); this.banner.update(dt);
      if (!this.crowd && Sound.ok()) this.crowd = Sound.loop('crowd');
      if (this.crowd) this.crowd.set(700 + (this.state === 'count' ? 600 : 0), this.state === 'count' ? 0.22 : 0.07);
      for (const t of this.throwables) { t.t -= dt; t.vy += 900 * dt; t.x += t.vx * dt; t.y += t.vy * dt; t.r += dt * 5; }
      this.throwables = this.throwables.filter((t) => t.t > 0);
      for (const f of this.f) { if (f.msg) { f.msg.t -= dt; if (f.msg.t <= 0) f.msg = null; } f.anim += dt; f.shakeT = Math.max(0, f.shakeT - dt); f.flash = Math.max(0, f.flash - dt); f.hypeT = Math.max(0, f.hypeT - dt); }
      if (this.afterWin) { this.pendingNext -= dt; if (this.pendingNext <= 0) { const fn = this.afterWin; this.afterWin = null; fn(); } }
      this.stateT -= dt;
      switch (this.state) {
        case 'card': if (this.stateT <= 0 || this.anyPressed('A') && this.stateT < 3) { this.state = 'intro'; this.stateT = 2; this.banner.show('ROUND ' + this.round, '#fff', 1.6); Sound.bell(1); } return;
        case 'intro': if (this.stateT <= 0) { this.state = 'fight'; this.banner.show('FIGHT!', '#ffe25c', 0.8); Sound.bell(1); } return;
        case 'count': this.updCount(dt); return;
        case 'between': if (this.stateT <= 0) this.nextRound(); return;
        case 'done': return;
      }
      // fight
      this.roundT -= dt;
      if (this.roundT <= 0) { this.endRound(); return; }
      for (const f of this.f) this.updFighter(f, dt);
    }
    anyPressed(b) { return this.env.players.some((p) => p.dev.ctl.pressed[b]); }
    updFighter(f, dt) {
      f.tired = Math.max(0, f.tired - dt);
      if (f.tired <= 0 && f.hearts === 0 && f.human) f.hearts = 5;
      if (f.human) this.humanInput(f, dt); else this.cpu(f, dt);
      // timers
      if (f.state === 'idle' || f.state === 'block') return;
      f.t -= dt;
      if (f.t > 0) return;
      switch (f.state) {
        case 'windup': {
          if (f.atk === 'feint') { f.state = 'idle'; f.ai.wait = 0.05; this.startAttack(f, 'jab'); f.t *= 0.5; return; }
          f.state = 'strike'; f.t = ATK[f.atk].strike; f.whiffed = false;
          this.resolve(f);
          if (f.state === 'strike' && !f.human) Sound.whoosh();
          break;
        }
        case 'strike': f.state = 'recover'; f.t = ATK[f.atk].rec * (f.human ? 1 : 1 / f.speed); break;
        case 'recover': f.state = 'idle'; f.atk = null; f.whiffed = false; if (!f.human) this.cpuChain(f); break;
        case 'hit': case 'stun': case 'dodge': f.state = 'idle'; f.dodge = null; break;
      }
    }
    humanInput(f, dt) {
      const dev = this.devOf(f);
      if (!dev) return;
      const c = dev.ctl;
      if (f.state === 'hit' || f.state === 'stun' || f.state === 'down') { f.charge = 0; return; }
      // blocking: hold down
      if (f.state === 'idle' || f.state === 'block') {
        if (c.my > 0.6 || c.held.L2) { f.state = 'block'; f.block = c.my > 0.6 && c.held.L2 ? 'low' : 'high'; if (c.held.L2 && c.my <= 0.6) f.block = 'low'; }
        else if (f.state === 'block') { f.state = 'idle'; f.block = null; }
      }
      if (f.state !== 'idle' && f.state !== 'block') { if (!(f.state === 'recover' && f.t < 0.08)) return; }
      // dodges
      const dl = c.pressed.L1 || (c.mx < -0.7 && f.lastMx >= -0.7);
      const dr = c.pressed.R1 || (c.mx > 0.7 && f.lastMx <= 0.7);
      f.lastMx = c.mx;
      if (dl || dr || c.pressed.A) {
        f.state = 'dodge'; f.dodge = c.pressed.A ? 'D' : dl ? 'L' : 'R'; f.t = 0.42; f.block = null; f.charge = 0;
        Sound.whoosh();
        return;
      }
      if (f.tired > 0) return;
      // star punch
      if (c.pressed.Y && f.stars > 0) {
        f.starPower = f.stars; f.stars = 0;
        this.startAttack(f, 'star', 'R'); f.block = null;
        Sound.zap();
        return;
      }
      // punches: tap = jab/body; hold 0.3s+ = hook
      for (const [btn, side] of [['X', 'L'], ['B', 'R']]) {
        if (c.pressed[btn]) { f.chargeBtn = btn; f.charge = 0; }
        if (f.chargeBtn === btn && c.held[btn]) { f.charge = Math.min(1, f.charge + dt * 1.6); }
        if (f.chargeBtn === btn && c.released[btn]) {
          const up = c.my < -0.4;
          f.block = null;
          if (f.charge > 0.35) this.startAttack(f, 'phook', side);
          else this.startAttack(f, up || this.versus ? (up ? 'pjab' : 'pbody') : 'pbody', side);
          if (!this.versus && up) f.atk = 'pjab';
          f.chargeBtn = null;
          return;
        }
      }
    }
    // ---------------- CPU ----------------
    cpu(f, dt) {
      const ai = f.ai, me = f.foe, look = f.look;
      if (f.state === 'down' || f.state === 'hit' || f.state === 'stun') return;
      // react to incoming punches with blocks / dodges
      if (me.state === 'windup' && (f.state === 'idle' || f.state === 'block') && !ai.reacted) {
        ai.reacted = true;
        const g = look.guard * (this.opts.difficulty === 'Hard' ? 1.2 : this.opts.difficulty === 'Easy' ? 0.6 : 1) * (f.hp < f.maxHp * 0.3 ? 1.3 : 1);
        if (Math.random() < g) {
          const a = ATK[me.atk];
          if (me.atk === 'star') { /* can't block a star */ }
          else if (Math.random() < 0.25 && look.speed > 0.9) { f.state = 'dodge'; f.dodge = me.side === 'L' ? 'R' : 'L'; f.t = 0.35; }
          else { f.state = 'block'; f.block = a.high ? 'high' : 'low'; ai.blockT = rand(0.4, 0.9); }
        }
      }
      if (me.state !== 'windup') ai.reacted = false;
      if (f.state === 'block') { ai.blockT -= dt; if (ai.blockT <= 0) { f.state = 'idle'; f.block = null; } return; }
      if (f.state !== 'idle') return;
      ai.wait -= dt;
      if (ai.wait > 0) return;
      const pat = look.pattern;
      const step = pat[ai.step % pat.length];
      ai.step++;
      if (step === 'wait') { ai.wait = rand(0.5, 1.1) / look.speed; return; }
      if (step === 'dance') { ai.wait = 1.2; this.say(f, 'Shake it!', '#ff40c0'); f.taunt = 1.2; return; }
      if (step === 'flurry') { ai.flurry = 5; this.say(f, 'FLURRY!', '#40ff80'); this.startAttack(f, 'jab', 'L'); f.t *= 0.6; return; }
      if (step === 'spin') { ai.spin = 2; this.startAttack(f, 'hookL', 'L'); this.say(f, 'SPIN!', '#ffd400'); return; }
      if (step === 'slam') { ai.slam = 1; this.startAttack(f, 'slam', 'L'); return; }
      if (step === 'feint') { this.startAttack(f, 'feint', 'R'); f.t = 0.5; f.atk = 'feint'; return; }
      const side = step === 'hookL' ? 'L' : step === 'hookR' ? 'R' : Math.random() < 0.5 ? 'L' : 'R';
      this.startAttack(f, step, side);
      if (['charge', 'belly', 'quake', 'meteor'].includes(step)) {
        const yell = { charge: 'OLÉ!', belly: 'BELLY BOUNCE!', quake: 'GROUND POUND!', meteor: 'COMET STRIKE!' }[step];
        this.say(f, yell, '#ff6040');
        Sound.tone(220, 'sawtooth', 0.12, 0.6, 110);
      }
    }
    cpuChain(f) {
      const ai = f.ai;
      ai.wait = rand(0.2, 0.6) / f.look.speed;
      if (ai.flurry > 1) { ai.flurry--; this.startAttack(f, 'jab', ai.flurry % 2 ? 'L' : 'R'); f.t *= 0.45; return; }
      ai.flurry = 0;
      if (ai.spin > 1) { ai.spin--; this.startAttack(f, 'hookR', 'R'); f.t *= 0.5; return; }
      ai.spin = 0;
      if (ai.slam > 0) { ai.slam--; this.startAttack(f, 'slam', 'R'); f.t *= 0.5; return; }
    }
    // ---------------- knockdowns & rounds ----------------
    updCount(dt) {
      const d = this.f.find((f) => f.state === 'down');
      if (!d) { this.state = 'fight'; return; }
      this.countT += dt;
      if (this.countT > 1.2 + this.countN) {
        this.countN++;
        Sound.tone(300, 'square', 0.1, 0.1);
        this.banner.show(String(this.countN), '#fff', 0.9, 140);
      }
      // getting up
      if (d.human) {
        const dev = this.devOf(d);
        if (dev && (dev.ctl.pressed.A || dev.ctl.pressed.X || dev.ctl.pressed.B || dev.ctl.pressed.Y)) d.getup += 0.065 / (0.5 + d.kd * 0.5);
        if (d.getup >= 1 && this.countN >= 1) this.rise(d);
      } else {
        if (!d.riseAt) d.riseAt = d.kd >= 3 ? 99 : d.kd === 1 ? randi(3, 7) : randi(6, 9) + (d.look.hp > 140 ? -2 : 0);
        if (this.countN >= d.riseAt) this.rise(d);
      }
      if (d.kd >= 3 && this.opts.tko === 'On') { this.ko(d, 'TKO'); return; }
      if (this.countN >= 10) this.ko(d, 'KO');
    }
    rise(d) {
      d.state = 'idle'; d.riseAt = null;
      d.hp = d.maxHp * (d.human ? 0.4 + Math.random() * 0.15 : clamp(0.6 - d.kd * 0.15, 0.2, 0.6));
      d.hearts = d.human ? 12 : d.hearts;
      this.state = 'fight';
      this.banner.show('FIGHT!', '#ffe25c', 0.8);
      Sound.bell(1);
    }
    ko(d, how) {
      this.state = 'done';
      const w = d.foe;
      Sound.bell(3); Sound.cheer();
      this.banner.show(how + '!', '#ff4040', 3, 150);
      this.finishFight(w, how);
    }
    endRound() {
      Sound.bell(2);
      if (this.round >= 3) {
        const [a, b] = this.f;
        const w = a.points + (3 - b.kd) * 0 >= b.points ? a : b;
        this.state = 'done';
        this.banner.show('DECISION', '#fff', 2.5);
        this.finishFight(w, 'decision');
        return;
      }
      this.state = 'between'; this.stateT = 4;
      this.banner.show('END OF ROUND ' + this.round, '#fff', 2.5, 70);
      for (const f of this.f) { f.state = 'idle'; f.atk = null; f.block = null; f.hp = Math.min(f.maxHp, f.hp + f.maxHp * 0.25); f.hearts = 20; f.kd = 0; f.tired = 0; }
    }
    nextRound() {
      this.round++; this.roundT = ROUND_TIME;
      if (!this.versus && this.env.players.length > 1) { this.tagTurn++; this.say(this.f[0], `TAG! P${this.tagTurn % 2 + 1} boxes`, this.env.players[this.tagTurn % 2].color); }
      this.state = 'intro'; this.stateT = 1.8;
      this.banner.show('ROUND ' + this.round, '#fff', 1.6);
      Sound.bell(1);
    }
    finishFight(w, how) {
      if (this.finished) return;
      if (this.versus) {
        this.finished = true;
        this.env.over({ title: w.name.split(' (')[0] + ' WINS!', color: w.color, lines: [`by ${how} in round ${this.round}`, `Points: ${this.f[0].points} - ${this.f[1].points}`, `Knockdowns: ${this.f[1].totalKd} - ${this.f[0].totalKd}`] });
        return;
      }
      const me = this.f[0];
      if (w === me) {
        this.wins++;
        if (this.circuitIdx >= ROSTER.length - 1) {
          this.finished = true;
          this.env.over({ title: 'WORLD CHAMPION!', color: '#ffd400', lines: [`You beat all ${ROSTER.length} fighters!`, `Final fight won by ${how}`] });
          Sound.fanfare();
        } else {
          this.circuitIdx++;
          this.pendingNext = 3.5;
          this.state = 'done';
          this.say(me, 'YOU WIN!', '#ffe25c');
          Sound.fanfare();
          const go = () => { this.setupCircuit(); };
          this.afterWin = go;
        }
      } else {
        this.finished = true;
        this.env.over({ title: 'DEFEATED', color: '#ff5050', lines: [`${ROSTER[this.circuitIdx].name} won by ${how}`, `Fights won: ${this.wins}`, 'Tip: watch for the flash before big punches.'] });
        Sound.lose();
      }
    }

    // ---------------- drawing ----------------
    draw(g) {
      if (this.state === 'card') { this.drawCard(g); return; }
      if (this.versus) {
        for (let i = 0; i < 2; i++) {
          g.save();
          g.beginPath(); g.rect(i * W / 2, 0, W / 2, H); g.clip();
          g.translate(i * W / 2, 0);
          this.drawScene(g, this.f[i], W / 2, i);
          g.restore();
        }
        g.fillStyle = '#000'; g.fillRect(W / 2 - 3, 0, 6, H);
      } else this.drawScene(g, this.f[0], W, 0);
      for (const t of this.throwables) {
        g.save(); g.translate(t.x, t.y); g.rotate(t.r);
        if (t.kind === 'hat') { g.fillStyle = '#333'; g.fillRect(-14, -6, 28, 6); g.fillRect(-8, -18, 16, 12); }
        else if (t.kind === 'rose') { g.fillStyle = '#e02040'; g.beginPath(); g.arc(0, 0, 7, 0, TAU); g.fill(); g.fillStyle = '#2a2'; g.fillRect(-1, 6, 2, 18); }
        else { g.fillStyle = '#fff'; g.fillRect(-6, -9, 12, 18); g.fillStyle = '#e33'; g.fillRect(-6, -4, 12, 5); }
        g.restore();
      }
      this.parts.draw(g);
      this.banner.draw(g, W / 2, H / 2 - 60);
      if (this.state === 'count') {
        const d = this.f.find((f) => f.state === 'down');
        if (d && d.human) {
          const cx = this.versus ? (d === this.f[0] ? W / 4 : W * 0.75) : W / 2;
          text(g, 'MASH BUTTONS TO GET UP!', cx, H - 120, 26, '#fff', 'center', { head: true });
          g.fillStyle = '#000'; g.fillRect(cx - 150, H - 95, 300, 18);
          g.fillStyle = '#ffe25c'; g.fillRect(cx - 150, H - 95, 300 * clamp(d.getup, 0, 1), 18);
        }
      }
    }
    drawCard(g) {
      const opp = ROSTER[this.circuitIdx];
      g.fillStyle = '#0b0b18'; g.fillRect(0, 0, W, H);
      const grd = g.createRadialGradient(W * 0.68, H / 2, 50, W * 0.68, H / 2, 500);
      grd.addColorStop(0, opp.trunks); grd.addColorStop(1, '#0b0b18');
      g.globalAlpha = 0.5; g.fillStyle = grd; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
      const f = this.f[1];
      g.save(); g.translate(W * 0.7, 150); g.scale(0.95, 0.95);
      this.drawFront(g, f, 0, 0, true);
      g.restore();
      text(g, `FIGHT ${this.circuitIdx + 1} / ${ROSTER.length}`, 80, 110, 26, '#aaa', 'left', { head: true });
      text(g, opp.name.toUpperCase(), 80, 180, 64, '#fff', 'left', { head: true, lw: 10 });
      text(g, 'from ' + opp.from, 80, 240, 26, '#ccc');
      const stars = (v) => '★★★★★'.slice(0, Math.round(v * 3.5)).padEnd(5, '☆');
      text(g, 'Power  ' + stars(opp.pow), 80, 300, 24, '#ffe25c');
      text(g, 'Speed  ' + stars(opp.speed), 80, 336, 24, '#ffe25c');
      text(g, 'Guard  ' + stars(opp.guard * 1.6), 80, 372, 24, '#ffe25c');
      text(g, `"${opp.quote}"`, 80, 450, 24, '#fff', 'left', { weight: 'italic bold' });
      if (opp.special) text(g, 'Special: ' + { slam: 'Double Slam', spin: 'Disco Spin', charge: 'Bull Charge (dodge it!)', feint: 'The Feint', belly: 'Belly Bounce (unblockable)', flurry: 'Viper Flurry', quake: 'Ground Pound (duck!)', meteor: 'Comet Strike (dodge it!)' }[opp.special], 80, 500, 22, '#ff8060');
      if (this.env.players.length > 1) text(g, 'Tag team: P1 and P2 take turns each round', 80, 560, 20, '#9ff');
      text(g, 'Press ✕', 80, 640, 26, '#fff', 'left', { head: true });
    }
    drawRing(g, vw, flip) {
      g.fillStyle = '#140c18'; g.fillRect(-20, -20, vw + 40, H + 40);
      // crowd
      const grd = g.createLinearGradient(0, 0, 0, 380);
      grd.addColorStop(0, '#0a0a14'); grd.addColorStop(1, '#2a1a30');
      g.fillStyle = grd; g.fillRect(0, 0, vw, 380);
      for (let i = 0; i < 60; i++) {
        const x = (i * 53) % (vw + 40) - 20, y = 140 + (i * 31) % 160;
        const bob = this.state === 'count' ? Math.abs(Math.sin(this.time * 9 + i)) * 8 : Math.sin(this.time * 2 + i) * 2;
        g.fillStyle = ['#553', '#435', '#355', '#544'][i % 4];
        g.beginPath(); g.arc(x, y - bob, 14, 0, TAU); g.fill();
        g.fillRect(x - 16, y + 10 - bob, 32, 30);
        if ((i * 7 + Math.floor(this.time * 3)) % 23 === 0) { g.fillStyle = '#fff'; g.globalAlpha = 0.8; g.beginPath(); g.arc(x, y - bob, 18, 0, TAU); g.fill(); g.globalAlpha = 1; }
      }
      // lights
      g.fillStyle = 'rgba(255,255,220,0.05)';
      g.beginPath(); g.moveTo(vw / 2 - 60, 0); g.lineTo(vw / 2 + 60, 0); g.lineTo(vw / 2 + 300, H); g.lineTo(vw / 2 - 300, H); g.fill();
      // canvas floor
      g.fillStyle = '#d8d0c0'; g.beginPath(); g.moveTo(vw / 2 - 360, 330); g.lineTo(vw / 2 + 360, 330); g.lineTo(vw / 2 + 900, H); g.lineTo(vw / 2 - 900, H); g.fill();
      g.fillStyle = '#c0b8a8'; g.fillRect(0, 330, vw, 6);
      // back ropes and posts
      g.fillStyle = '#ddd';
      g.fillRect(vw / 2 - 370, 200, 16, 140); g.fillRect(vw / 2 + 354, 200, 16, 140);
      for (let i = 0; i < 3; i++) { g.fillStyle = ['#e33', '#fff', '#33e'][i]; g.fillRect(vw / 2 - 362, 215 + i * 34, 724, 6); }
      text(g, 'MEGA', vw / 2, 420, 60, 'rgba(0,0,0,0.12)', 'center', { head: true, outline: false });
    }
    drawScene(g, me, vw, vi) {
      const foe = me.foe;
      g.save();
      g.translate(this.shake.x, this.shake.y);
      this.drawRing(g, vw);
      g.save();
      g.translate(vw / 2, 0);
      this.drawFront(g, foe, me.state === 'dodge' ? (me.dodge === 'L' ? 70 : me.dodge === 'R' ? -70 : 0) : 0, 0);
      g.restore();
      this.drawBack(g, me, vw / 2);
      g.restore();
      // side ropes in front
      g.fillStyle = 'rgba(200,40,40,0.9)'; g.fillRect(0, 560, 30, 8); g.fillRect(vw - 30, 560, 30, 8);
      this.drawHud(g, me, foe, vw);
      if (me.hypeT > 0) { g.strokeStyle = `hsla(${this.time * 400 % 360},100%,60%,0.7)`; g.lineWidth = 10; g.strokeRect(5, 5, vw - 10, H - 10); }
      if (me.tired > 0) { g.fillStyle = 'rgba(255,128,192,0.12)'; g.fillRect(0, 0, vw, H); }
    }
    // the opponent, face-on
    drawFront(g, f, ox, oy, still) {
      const L = f.look, t = this.time, w = L.w || 1;
      let x = ox, y = oy + 120, rot = 0, sc = 1;
      let lg = { x: -70 * w, y: 170, s: 1 }, rg = { x: 70 * w, y: 170, s: 1 };
      let headX = 0, headY = 0, face = 'normal';
      const bob = still ? 0 : Math.sin(t * (f.tired > 0 ? 2 : 4)) * 5;
      y += bob;
      const st = still ? 'idle' : f.state;
      const k = f.atk ? ATK[f.atk] : null;
      if (st === 'windup' && k) {
        const p = f.side === 'L' ? lg : rg, s = f.side === 'L' ? -1 : 1;
        if (f.atk === 'jab' || f.atk === 'pjab' || f.atk === 'feint') { p.y += 10; p.x += s * 10; }
        else if (f.atk === 'body' || f.atk === 'pbody' || f.atk === 'slam') { p.y += 70; p.x += s * 30; rot = s * 0.05; }
        else if (f.atk.startsWith('hook') || f.atk === 'phook') { p.x += s * 120; p.y -= 30; rot = s * 0.12; x -= s * 20; }
        else if (f.atk === 'upper' || f.atk === 'star' || f.atk === 'meteor') { p.y += 140; y += 40; rot = s * 0.05; }
        else if (f.atk === 'charge') { y += 30; x += Math.sin(t * 40) * 6; lg.y += 30; rg.y += 30; }
        else if (f.atk === 'belly') { rot = Math.sin(t * 30) * 0.05; y -= 10; }
        else if (f.atk === 'quake') { lg.y -= 160; rg.y -= 160; lg.x += 30; rg.x -= 30; y -= 20; }
        face = 'angry';
      }
      if (st === 'strike' && k) {
        const p = f.side === 'L' ? lg : rg;
        if (f.atk === 'quake') { lg.y += 200; rg.y += 200; y += 30; }
        else if (f.atk === 'belly') { y += 40; sc = 1.15; }
        else if (f.atk === 'charge') { sc = 1.3; y += 80; lg.x = -50; rg.x = 50; lg.y = 120; rg.y = 120; lg.s = rg.s = 2; }
        else { p.x = (f.side === 'L' ? -20 : 20); p.y = f.atk === 'body' || f.atk === 'slam' || f.atk === 'pbody' ? 300 : f.atk === 'upper' || f.atk === 'meteor' ? 160 : 220; p.s = 2.3; }
        face = 'angry';
      }
      if (st === 'recover' && f.whiffed) { face = 'oops'; rot = (f.side === 'L' ? -1 : 1) * 0.1; }
      if (st === 'block') { if (f.block === 'high') { lg = { x: -28, y: 70, s: 1.15 }; rg = { x: 28, y: 70, s: 1.15 }; } else { lg = { x: -40, y: 220, s: 1.1 }; rg = { x: 40, y: 220, s: 1.1 }; } }
      if (st === 'dodge') { x += f.dodge === 'L' ? -150 : f.dodge === 'R' ? 150 : 0; rot = f.dodge === 'L' ? -0.25 : f.dodge === 'R' ? 0.25 : 0; if (f.dodge === 'D') y += 110; }
      if (st === 'hit') { headX = f.hitDir * 30; headY = -10; rot = f.hitDir * 0.12; face = 'hurt'; lg.x -= 20; rg.x += 20; }
      if (st === 'stun') { rot = Math.sin(t * 6) * 0.15; face = 'dizzy'; lg.y += 80; rg.y += 80; }
      if (f.taunt > 0 && !still) { f.taunt -= 1 / 60; rot = Math.sin(t * 12) * 0.2; lg.y -= 120; rg.y -= 120; face = 'smug'; }
      if (st === 'down') { this.drawDown(g, f, x, y); return; }
      if (f.shakeT > 0) { x += rand(-6, 6); }
      g.save();
      g.translate(x, y + 330); g.rotate(rot); g.scale(sc, sc); g.translate(0, -330);
      const tint = f.flash > 0 && Math.floor(f.flash * 30) % 2 ? '#fff' : null;
      const skin = tint || L.skin;
      // legs
      g.fillStyle = shade(L.skin, -0.15);
      g.fillRect(-55 * w, 300, 40 * w, 130); g.fillRect(15 * w, 300, 40 * w, 130);
      g.fillStyle = '#222'; g.fillRect(-60 * w, 420, 50 * w, 20); g.fillRect(10 * w, 420, 50 * w, 20);
      // trunks
      g.fillStyle = L.trunks; rrect(g, -80 * w, 240, 160 * w, 90, 14); g.fill();
      g.fillStyle = '#fff'; g.fillRect(-80 * w, 240, 160 * w, 10);
      if (L.extra === 'belt') { g.fillStyle = '#ffd400'; g.fillRect(-85 * w, 238, 170 * w, 26); g.fillStyle = '#d02020'; g.beginPath(); g.arc(0, 251, 16, 0, TAU); g.fill(); }
      // torso
      g.fillStyle = skin;
      rrect(g, -90 * w, 100, 180 * w, 150, 40); g.fill();
      if (L.belly) { g.beginPath(); g.ellipse(0, 210, 100 * w * 0.8, 70, 0, 0, TAU); g.fill(); g.strokeStyle = shade(L.skin, -0.2); g.lineWidth = 3; g.beginPath(); g.arc(0, 225, 5, 0, TAU); g.stroke(); }
      else { g.strokeStyle = shade(L.skin, -0.2); g.lineWidth = 3; g.beginPath(); g.moveTo(0, 130); g.lineTo(0, 230); g.moveTo(-40 * w, 140); g.quadraticCurveTo(-20, 160, 0, 145); g.moveTo(40 * w, 140); g.quadraticCurveTo(20, 160, 0, 145); g.stroke(); }
      if (L.extra === 'fur') { g.fillStyle = '#fff'; for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(-80 * w + i * 12 * w, 104 + (i % 3) * 6, 12, 0, TAU); g.fill(); } }
      if (L.extra === 'pearls') { g.fillStyle = '#fff'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(-40 + i * 10, 110 + Math.sin(i / 8 * Math.PI) * 18, 5, 0, TAU); g.fill(); } }
      // arms (to gloves)
      g.strokeStyle = skin; g.lineWidth = 34 * w; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-80 * w, 120); g.lineTo(lg.x, lg.y); g.stroke();
      g.beginPath(); g.moveTo(80 * w, 120); g.lineTo(rg.x, rg.y); g.stroke();
      // head
      this.drawHead(g, L, headX, 50 + headY, face, tint);
      // gloves (in front when blocking/striking)
      for (const p of [lg, rg]) {
        g.fillStyle = tint || L.gloves;
        g.beginPath(); g.arc(p.x, p.y, 36 * p.s, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.arc(p.x - 10 * p.s, p.y - 12 * p.s, 12 * p.s, 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.fillRect(p.x - 26 * p.s, p.y + 22 * p.s, 52 * p.s, 10 * p.s);
      }
      if (st === 'stun') for (let i = 0; i < 3; i++) { const a = t * 5 + i * 2.1; text(g, '★', headX + Math.cos(a) * 70, -20 + Math.sin(a) * 18, 30, '#ffe25c', 'center'); }
      if (f.flash > 0) { g.fillStyle = '#fff'; g.globalAlpha = f.flash * 4; g.beginPath(); g.arc(headX + 22, 40, 10, 0, TAU); g.fill(); g.globalAlpha = 1; }
      g.restore();
      if (f.msg && !still) { g.globalAlpha = Math.min(1, f.msg.t * 2); text(g, f.msg.str, x, 90, 34, f.msg.col, 'center', { head: true }); g.globalAlpha = 1; }
    }
    drawHead(g, L, hx, hy, face, tint) {
      g.save(); g.translate(hx, hy);
      const skin = tint || L.skin;
      g.fillStyle = skin;
      g.beginPath(); g.ellipse(0, 0, 52, 60, 0, 0, TAU); g.fill();
      // ears
      g.beginPath(); g.arc(-52, 5, 12, 0, TAU); g.arc(52, 5, 12, 0, TAU); g.fill();
      // hair styles
      g.fillStyle = L.hair;
      switch (L.style) {
        case 'flat': g.fillRect(-50, -60, 100, 28); break;
        case 'side': g.beginPath(); g.ellipse(-10, -45, 55, 22, -0.2, 0, TAU); g.fill(); break;
        case 'afro': g.beginPath(); g.arc(0, -40, 72, Math.PI * 0.9, Math.PI * 2.1); g.fill(); for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(-60 + i * 17, -55 - (i % 2) * 10, 22, 0, TAU); g.fill(); } break;
        case 'mohawk': g.fillRect(-10, -100, 20, 60); break;
        case 'bald': g.fillRect(-55, -15, 12, 20); g.fillRect(43, -15, 12, 20); break;
        case 'bun': g.beginPath(); g.arc(0, -70, 24, 0, TAU); g.ellipse(0, -40, 52, 24, 0, Math.PI, TAU); g.fill(); break;
        case 'curly': for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(-48 + i * 16, -50, 15, 0, TAU); g.fill(); } break;
        case 'mask': g.fillStyle = '#202030'; g.beginPath(); g.ellipse(0, -10, 54, 50, 0, Math.PI, TAU); g.fill(); g.fillRect(-54, -14, 108, 28); break;
        case 'fur': g.fillStyle = '#fff'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(-56 + i * 14, -50 + Math.abs(i - 4) * 4, 18, 0, TAU); g.fill(); } break;
        case 'quiff': g.beginPath(); g.moveTo(-50, -35); g.quadraticCurveTo(-30, -110, 60, -80); g.quadraticCurveTo(30, -50, 50, -35); g.fill(); break;
      }
      // face
      const angry = face === 'angry', hurt = face === 'hurt', dizzy = face === 'dizzy';
      g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3;
      if (hurt || dizzy) {
        g.lineWidth = 5;
        for (const ex of [-20, 20]) { g.beginPath(); g.moveTo(ex - 8, -8); g.lineTo(ex + 8, 6); g.moveTo(ex + 8, -8); g.lineTo(ex - 8, 6); g.stroke(); }
      } else {
        for (const ex of [-20, 20]) { g.beginPath(); g.ellipse(ex, 0, 10, 8, 0, 0, TAU); g.fill(); g.fillStyle = '#000'; g.beginPath(); g.arc(ex + (face === 'smug' ? 4 : 0), 1, 4, 0, TAU); g.fill(); g.fillStyle = '#fff'; }
        g.lineWidth = 5; g.beginPath();
        if (angry) { g.moveTo(-32, -22); g.lineTo(-10, -12); g.moveTo(32, -22); g.lineTo(10, -12); }
        else { g.moveTo(-30, -16); g.lineTo(-10, -18); g.moveTo(30, -16); g.lineTo(10, -18); }
        g.stroke();
      }
      if (L.extra === 'shades') { g.fillStyle = '#111'; g.fillRect(-36, -10, 30, 16); g.fillRect(6, -10, 30, 16); g.fillRect(-6, -6, 12, 4); }
      if (L.extra === 'glasses') { g.strokeStyle = '#333'; g.lineWidth = 3; g.strokeRect(-34, -10, 26, 20); g.strokeRect(8, -10, 26, 20); }
      if (L.extra === 'monocle') { g.strokeStyle = '#d0a020'; g.lineWidth = 3; g.beginPath(); g.arc(20, 0, 14, 0, TAU); g.stroke(); g.beginPath(); g.moveTo(34, 4); g.lineTo(40, 50); g.stroke(); }
      if (L.extra === 'bandage') { g.fillStyle = '#f0e0c0'; g.fillRect(14, -32, 30, 10); }
      if (L.extra === 'horns') { g.fillStyle = '#eee'; g.beginPath(); g.moveTo(-45, -40); g.quadraticCurveTo(-90, -60, -80, -100); g.quadraticCurveTo(-70, -60, -35, -50); g.fill(); g.beginPath(); g.moveTo(45, -40); g.quadraticCurveTo(90, -60, 80, -100); g.quadraticCurveTo(70, -60, 35, -50); g.fill(); }
      if (L.extra === 'crown') { g.fillStyle = '#ffd400'; g.beginPath(); g.moveTo(-36, -50); g.lineTo(-36, -85); g.lineTo(-18, -65); g.lineTo(0, -92); g.lineTo(18, -65); g.lineTo(36, -85); g.lineTo(36, -50); g.fill(); }
      // nose and mouth
      g.fillStyle = shade(L.skin, -0.15); g.beginPath(); g.ellipse(0, 14, 9, 7, 0, 0, TAU); g.fill();
      g.strokeStyle = '#300'; g.lineWidth = 4; g.beginPath();
      if (hurt) { g.ellipse(0, 36, 12, 9, 0, 0, TAU); }
      else if (face === 'oops') { g.arc(0, 40, 8, 0, TAU); }
      else if (angry) { g.moveTo(-18, 38); g.lineTo(18, 34); }
      else if (face === 'smug' || face === 'normal') { g.moveTo(-18, 32); g.quadraticCurveTo(0, 44, 20, 30); }
      else g.moveTo(-14, 36), g.lineTo(14, 36);
      g.stroke();
      if (L.style === 'mask') { g.fillStyle = '#20c060'; g.fillRect(-54, -4, 108, 6); }
      if (L.extra === 'monocle' || L.name === 'Baron Bratwurst') { g.fillStyle = L.hair; g.beginPath(); g.ellipse(-16, 26, 20, 6, 0.2, 0, TAU); g.ellipse(16, 26, 20, 6, -0.2, 0, TAU); g.fill(); }
      g.restore();
    }
    drawDown(g, f, x, y) {
      const L = f.look;
      g.save(); g.translate(x, y + 360);
      g.fillStyle = L.skin; rrect(g, -140, -40, 280, 70, 30); g.fill();
      g.fillStyle = L.trunks; g.fillRect(40, -40, 70, 70);
      g.fillStyle = L.gloves; g.beginPath(); g.arc(-150, -20, 30, 0, TAU); g.arc(150, 0, 30, 0, TAU); g.fill();
      g.fillStyle = L.skin; g.beginPath(); g.arc(-110, -40, 46, 0, TAU); g.fill();
      text(g, 'x x', -110, -46, 30, '#000', 'center', { outline: false });
      for (let i = 0; i < 3; i++) { const a = this.time * 5 + i * 2.1; text(g, '★', -110 + Math.cos(a) * 60, -110 + Math.sin(a) * 14, 26, '#ffe25c', 'center'); }
      g.restore();
    }
    // the player's own boxer, seen from behind (see-through so the opponent stays visible)
    drawBack(g, f, cx) {
      const L = f.look;
      let x = cx, y = 520, lgx = -110, lgy = 560, rgx = 110, rgy = 560, ls = 1, rs = 1;
      const st = f.state, bob = Math.sin(this.time * 4) * 4;
      y += bob;
      if (st === 'dodge') { if (f.dodge === 'L') x -= 220; else if (f.dodge === 'R') x += 220; else y += 140; }
      if (st === 'block') { if (f.block === 'high') { lgx = -40; lgy = 440; rgx = 40; rgy = 440; } else { lgx = -50; lgy = 520; rgx = 50; rgy = 520; } }
      if ((st === 'windup' || st === 'strike') && f.atk) {
        const left = f.side === 'L';
        const ext = st === 'strike' ? 1 : 0.3;
        const tx = f.atk === 'phook' ? (left ? 40 : -40) : left ? -30 : 30;
        const ty = f.atk === 'pbody' ? 380 : f.atk === 'star' ? 260 : 300;
        if (left) { lgx = lerp(-110, tx, ext); lgy = lerp(560, ty, ext); ls = lerp(1, 0.6, ext); }
        else { rgx = lerp(110, tx, ext); rgy = lerp(560, ty, ext); rs = lerp(1, 0.6, ext); }
        if (f.atk === 'star' && st === 'windup') { rgy = 640; x += Math.sin(this.time * 50) * 4; }
      }
      if (f.chargeBtn && f.charge > 0.35) { const left = f.chargeBtn === 'X'; if (left) { lgx = -170; lgy = 520; } else { rgx = 170; rgy = 520; } }
      if (st === 'hit') { y += 20; x += f.hitDir * 40; }
      if (st === 'down') { y += 200; }
      g.save();
      g.globalAlpha = 0.82;
      g.translate(x, y);
      if (st === 'hit') g.rotate(f.hitDir * 0.1);
      const skin = f.tired > 0 ? '#ff9fc0' : L.skin;
      // shoulders/back
      g.fillStyle = skin;
      rrect(g, -120, 40, 240, 220, 60); g.fill();
      g.strokeStyle = shade(L.skin, -0.25); g.lineWidth = 3; g.beginPath(); g.moveTo(0, 60); g.lineTo(0, 240); g.stroke();
      g.fillStyle = L.trunks; g.fillRect(-110, 200, 220, 60);
      // head (back)
      g.fillStyle = skin; g.beginPath(); g.ellipse(0, 0, 50, 58, 0, 0, TAU); g.fill();
      g.fillStyle = L.hair; g.beginPath(); g.ellipse(0, -8, 50, 52, 0, Math.PI * 1.0, Math.PI * 2.0); g.fill();
      if (L.style === 'mohawk') g.fillRect(-10, -80, 20, 70); else g.fillRect(-50, -10, 100, 22);
      g.restore();
      // arms + gloves
      g.save(); g.globalAlpha = 0.9;
      g.strokeStyle = skin; g.lineWidth = 40; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x - 100, y + 90); g.lineTo(x + lgx, y - 520 + lgy); g.stroke();
      g.beginPath(); g.moveTo(x + 100, y + 90); g.lineTo(x + rgx, y - 520 + rgy); g.stroke();
      for (const [gx, gy, s] of [[lgx, lgy, ls], [rgx, rgy, rs]]) {
        g.fillStyle = f.hypeT > 0 ? `hsl(${this.time * 400 % 360},100%,60%)` : L.gloves;
        g.beginPath(); g.arc(x + gx, y - 520 + gy, 46 * s, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.arc(x + gx - 12 * s, y - 520 + gy - 14 * s, 14 * s, 0, TAU); g.fill();
      }
      g.restore();
      if (f.msg) { g.globalAlpha = Math.min(1, f.msg.t * 2); text(g, f.msg.str, cx, 420, 32, f.msg.col, 'center', { head: true }); g.globalAlpha = 1; }
    }
    drawHud(g, me, foe, vw) {
      const half = vw < W;
      const bw = half ? 200 : 300;
      g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(0, 0, vw, 74);
      // health bars
      const bar = (x, hp, max, col, label, alignRight) => {
        g.fillStyle = '#300'; g.fillRect(x, 14, bw, 18);
        const w2 = bw * clamp(hp / max, 0, 1);
        g.fillStyle = col; g.fillRect(alignRight ? x + bw - w2 : x, 14, w2, 18);
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x, 14, bw, 18);
        text(g, label, alignRight ? x + bw : x, 50, half ? 15 : 18, '#fff', alignRight ? 'right' : 'left');
      };
      bar(12, me.hp, me.maxHp, me.color || '#2ad4ff', half ? me.name.split(' (')[0] : me.name, false);
      bar(vw - bw - 12, foe.hp, foe.maxHp, '#ff5050', foe.name.split(' (')[0], true);
      // timer + round
      const tm = Math.max(0, this.roundT) * 2, mm = Math.floor(tm / 60), ss = Math.floor(tm % 60);
      text(g, `${mm}:${String(ss).padStart(2, '0')}`, vw / 2, 24, 28, '#fff', 'center', { head: true });
      text(g, `ROUND ${this.round}`, vw / 2, 54, 16, '#ffe25c', 'center');
      // hearts, stars, hype
      text(g, `♥ ${me.hearts}`, 12, 96, 24, me.tired > 0 ? '#ff80c0' : '#ff4060', 'left', { head: true });
      text(g, '★'.repeat(me.stars) + '☆'.repeat(3 - me.stars), 110, 96, 26, '#ffe25c', 'left');
      g.fillStyle = '#222'; g.fillRect(12, 116, 160, 10);
      g.fillStyle = me.hypeT > 0 ? '#ff40c0' : '#c060ff'; g.fillRect(12, 116, 160 * (me.hypeT > 0 ? me.hypeT / 8 : me.hype), 10);
      text(g, me.hypeT > 0 ? 'HYPE!' : 'hype', 180, 121, 13, '#c8f');
      text(g, `${me.points} pts`, vw - 12, 96, 18, '#fff', 'right');
      if (me.chargeBtn && me.charge > 0.1) { g.fillStyle = '#000'; g.fillRect(vw / 2 - 60, H - 40, 120, 12); g.fillStyle = me.charge > 0.35 ? '#ff4040' : '#fff'; g.fillRect(vw / 2 - 60, H - 40, 120 * me.charge, 12); }
    }
  }

  Hub.register({
    id: 'boxing', title: 'Glass Jaw', players: '1-2P', color: '#4a0f14', accent: '#ff5050',
    tagline: 'Behind-the-back boxing: read the tells, dodge, counter, land the star punch.',
    desc: 'Box your way through ten oddball fighters, from rookie Rusty Hinge to champion Captain Comet. Every opponent has a pattern, a tell and a nasty special. Counters earn stars for a devastating star punch, and clean work fills your hype meter. Two players can tag-team the circuit or slug it out in split-screen versus.',
    options: [
      { key: 'mode', label: 'Mode', values: ['Circuit', 'Versus'], when: (n) => n >= 2 },
      { key: 'start', label: 'First opponent', values: ROSTER.map((r) => r.name), when: (n, o) => n < 2 || o.mode === 'Circuit' },
      { key: 'p1char', label: 'P1 boxer', values: ROSTER.map((r) => r.name), def: 3, when: (n, o) => n >= 2 && o.mode === 'Versus' },
      { key: 'p2char', label: 'P2 boxer', values: ROSTER.map((r) => r.name), def: 2, when: (n, o) => n >= 2 && o.mode === 'Versus' },
      { key: 'difficulty', label: 'Difficulty', values: ['Easy', 'Normal', 'Hard'], def: 1 },
      { key: 'tko', label: '3 knockdowns = TKO', values: ['On', 'Off'] },
    ],
    help: [['X', 'Left punch (body) — hold for a hook'], ['B', 'Right punch (body) — hold for a hook'], ['LS', 'Up + punch: to the face'], ['Y', 'Star punch (needs stars)'], ['L1', 'Dodge left (or stick left)'], ['R1', 'Dodge right (or stick right)'], ['A', 'Duck'], ['L2', 'Block (stick down: block)']],
    song: SONG,
    icon(g, w, h, t) {
      g.fillStyle = '#2a0a10'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#c68642'; g.beginPath(); g.ellipse(w / 2, h / 2 + 10, 30, 36, 0, 0, TAU); g.fill();
      g.fillStyle = '#111'; g.fillRect(w / 2 - 5, h / 2 - 40, 10, 22);
      g.fillStyle = '#fff'; g.fillRect(w / 2 - 16, h / 2 + 4, 8, 6); g.fillRect(w / 2 + 8, h / 2 + 4, 8, 6);
      const p = Math.max(0, Math.sin(t * 3));
      g.fillStyle = '#d02020'; g.beginPath(); g.arc(w / 2 - 70 + p * 30, h - 30 - p * 30, 22 + p * 10, 0, TAU); g.fill();
      g.fillStyle = '#2040c0'; g.beginPath(); g.arc(w / 2 + 70, h - 30, 22, 0, TAU); g.fill();
      if (p > 0.9) text(g, 'POW!', w / 2 + 50, 30, 26, '#ffe25c', 'center', { head: true });
    },
    create(env) { return new Game(env); },
  });
})();
