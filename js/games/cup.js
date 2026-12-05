'use strict';
// =====================================================================
//  STREET CUP FEVER: 5-a-side arcade football in a walled street cage.
//  No fouls: shoulder charges and slides flatten people. Every team has
//  a super shot, pitches change the physics, and items drop onto the pitch.
// =====================================================================
(function () {
  const L = 1700, WD = 620; // pitch size
  const GY0 = WD / 2 - 75, GY1 = WD / 2 + 75, BAR = 62; // goal mouth
  const TOP = 104, YS = 0.94; // screen projection
  const PITCH_PAD = 100; // margin around the baked pitch image
  const SPEED = 150, SPRINT = 215;

  const TEAMS = [
    { name: 'Thunderbolts', short: 'THU', shirt: '#ffd400', shorts: '#111', skin: '#f1c27d', hair: '#222', shot: 'Zigzag', atk: 4, def: 3, spd: 4 },
    { name: 'Volcanos', short: 'VOL', shirt: '#ff4020', shorts: '#ffb000', skin: '#c68642', hair: '#111', shot: 'Fireball', atk: 5, def: 2, spd: 3 },
    { name: 'Glaciers', short: 'GLA', shirt: '#7fe8ff', shorts: '#fff', skin: '#ffdbac', hair: '#eee', shot: 'Freeze', atk: 3, def: 5, spd: 3 },
    { name: 'Cyclones', short: 'CYC', shirt: '#30d060', shorts: '#0a4020', skin: '#e0ac69', hair: '#5a3a1a', shot: 'Tornado', atk: 4, def: 3, spd: 4 },
    { name: 'Phantoms', short: 'PHA', shirt: '#9a40ff', shorts: '#201040', skin: '#ffdbac', hair: '#000', shot: 'Phantom', atk: 4, def: 4, spd: 3 },
    { name: 'Rockets', short: 'ROC', shirt: '#c0c8d8', shorts: '#2040c0', skin: '#8d5524', hair: '#111', shot: 'Rocket', atk: 5, def: 3, spd: 3 },
    { name: 'Jungle Cats', short: 'JUN', shirt: '#ff8a00', shorts: '#111', skin: '#c68642', hair: '#311', shot: 'Banana', atk: 3, def: 3, spd: 5 },
    { name: 'Samurai', short: 'SAM', shirt: '#fff', shorts: '#d01020', skin: '#f1c27d', hair: '#111', shot: 'Blade', atk: 4, def: 4, spd: 4 },
  ];
  const PITCHES = {
    Grass: { col: '#2f9e3a', col2: '#2a8f34', fric: 0.55, bounce: 0.55, grip: 1, line: '#e8ffe8' },
    Dirt: { col: '#b07840', col2: '#a06c38', fric: 0.9, bounce: 0.35, grip: 0.95, line: '#ffe8c0' },
    Ice: { col: '#bfe8ff', col2: '#ace0fa', fric: 0.18, bounce: 0.7, grip: 0.25, line: '#3080c0' },
    Rooftop: { col: '#5a5f6a', col2: '#555a64', fric: 0.45, bounce: 0.75, grip: 1, line: '#ffd400' },
  };
  const ITEMS = [
    { k: 'boots', col: '#ffe25c', label: 'SPEED' },
    { k: 'magnet', col: '#ff4080', label: 'MAGNET' },
    { k: 'giant', col: '#40ff80', label: 'GIANT' },
    { k: 'meter', col: '#40c0ff', label: 'SUPER' },
  ];
  const SONG = {
    bpm: 150,
    tracks: [
      { wave: 'square', vol: 0.055, notes: 'G4 . G4 A4 B4 . D5 . C5 . B4 . A4 . . . G4 . G4 A4 B4 . G5 . F#5 . E5 . D5 . . . E5 . E5 F#5 G5 . E5 . D5 . B4 . A4 . G4 . A4 . B4 . C5 . B4 . A4 . G4 - - - . . . .' },
      { wave: 'triangle', vol: 0.16, notes: 'G2 . G3 . D3 . G3 . C3 . C4 . G2 . G3 . G2 . G3 . D3 . G3 . D3 . D4 . A2 . D3 . E2 . E3 . B2 . E3 . C3 . C4 . D3 . D4 . G2 . G3 . D3 . B2 . G2 . . . . . . .' },
      { wave: 'drum', vol: 0.11, notes: 'k . h . s . h . k . k h s . h .' },
    ],
  };

  class Ball {
    constructor() { this.reset(); }
    reset() { Object.assign(this, { x: L / 2, y: WD / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: null, last: null, kicker: null, kickT: 0, sup: null, spin: 0, trail: [] }); }
  }

  class Player {
    constructor(team, i, role) {
      this.team = team; this.i = i; this.role = role; // role: 'gk' | 'def' | 'mid' | 'fwd'
      this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.fx = team.dir; this.fy = 0;
      this.down = 0; this.slide = 0; this.charge = 0; this.kickCd = 0; this.anim = 0; this.frozen = 0;
      this.stamina = 1; this.giant = 0; this.hold = 0; this.dive = 0; this.num = [1, 4, 6, 8, 10][i];
    }
  }

  class Team {
    constructor(game, side, def) {
      this.g = game; this.side = side; this.def = def; this.dir = side === 0 ? 1 : -1;
      this.score = 0; this.meter = 0.3; this.boots = 0; this.magnet = 0;
      this.players = [new Player(this, 0, 'gk'), new Player(this, 1, 'def'), new Player(this, 2, 'def'), new Player(this, 3, 'mid'), new Player(this, 4, 'fwd')];
      this.humans = []; // {dev, p (controlled player), pidx}
    }
    get goalX() { return this.dir > 0 ? 0 : L; } // own goal
    get oppGoalX() { return this.dir > 0 ? L : 0; }
    home(p, ball, attacking) {
      const base = { gk: 0.03, def: 0.22, mid: 0.42, fwd: 0.6 }[p.role];
      const push = attacking ? 0.16 : 0;
      const bx = (this.dir > 0 ? ball.x : L - ball.x) / L; // ball progress toward the opponents
      let fx = clamp(base + push + (bx - 0.5) * 0.45, 0.03, 0.85);
      if (p.role === 'gk') fx = 0.025;
      const lanes = { 1: 0.28, 2: 0.72, 3: 0.5, 4: 0.5 };
      let fy = p.role === 'gk' ? clamp(ball.y / WD, 0.42, 0.58) : lerp(lanes[p.i], ball.y / WD, 0.3);
      if (p.role === 'fwd') fy = lerp(fy, 0.5, 0.3) + (attacking ? -0.15 : 0);
      if (p.role === 'mid') fy += attacking ? 0.15 : 0;
      return { x: this.dir > 0 ? fx * L : L - fx * L, y: fy * WD };
    }
  }

  class Game {
    constructor(env) {
      this.env = env; this.opts = env.opts;
      this.pitch = PITCHES[this.opts.pitch];
      this.ball = new Ball();
      this.parts = new Particles(); this.shake = new Shake(); this.banner = new Banner();
      const ta = this.opts.team1, tb = this.opts.team2;
      const t0 = TEAMS.find((t) => t.name === ta) || TEAMS[0];
      let t1 = TEAMS.find((t) => t.name === tb) || TEAMS[1];
      if (t1 === t0) t1 = TEAMS[(TEAMS.indexOf(t0) + 1) % TEAMS.length];
      this.teams = [new Team(this, 0, t0), new Team(this, 1, t1)];
      // who controls which team
      const P = env.players;
      if (P.length >= 2 && this.opts.mode === 'Co-op vs CPU') {
        this.teams[0].humans = P.map((p, i) => ({ dev: p.dev, pidx: i, color: p.color }));
      } else {
        this.teams[0].humans = [{ dev: P[0].dev, pidx: 0, color: P[0].color }];
        if (P[1]) this.teams[1].humans = [{ dev: P[1].dev, pidx: 1, color: P[1].color }];
      }
      this.cpuLevel = { Easy: 0.5, Normal: 0.75, Hard: 1 }[this.opts.cpu];
      this.half = 1; this.clock = 0; this.halfLen = this.opts.time * 60 / 2;
      this.camX = L / 2 - W / 2;
      this.items = []; this.itemT = 14; this.supers = [];
      this.crowd = null;
      this.kickoff(0);
      this.state = 'intro'; this.stateT = 2.2;
      this.banner.show(`${t0.short}  vs  ${t1.short}`, '#fff', 2, 80);
      this.goalsLog = [];
    }
    destroy() { if (this.crowd) this.crowd.stop(); }
    all() { return this.teams[0].players.concat(this.teams[1].players); }
    kickoff(side) {
      const b = this.ball; b.reset();
      for (const t of this.teams) {
        t.players.forEach((p) => {
          const h = t.home(p, b, false);
          p.x = t.dir > 0 ? Math.min(h.x, L / 2 - 40) : Math.max(h.x, L / 2 + 40); p.y = h.y;
          p.vx = p.vy = 0; p.down = p.slide = p.charge = 0; p.fx = t.dir; p.hold = 0; p.dive = 0;
        });
      }
      const kt = this.teams[side], k = kt.players[4];
      k.x = L / 2 - kt.dir * 14; k.y = WD / 2;
      kt.players[3].x = L / 2 - kt.dir * 60; kt.players[3].y = WD / 2 + 60;
      for (const t of this.teams) for (const h of t.humans) h.p = t.players[4 - t.humans.indexOf(h)];
      this.state = 'kickoff'; this.stateT = 1.2;
    }
    // ---------------- ball control ----------------
    kick(p, vx, vy, vz, sup) {
      const b = this.ball;
      b.owner = null; b.kicker = p; b.kickT = 0.25; b.last = p.team;
      b.vx = vx; b.vy = vy; b.vz = vz; b.sup = sup || null; b.spin = 0;
      p.kickCd = 0.3;
      Sound.kick(Math.min(1, Math.hypot(vx, vy) / 900));
    }
    passTo(p, mate, lob) {
      const b = this.ball;
      const lead = 0.35;
      const tx = mate.x + mate.vx * lead, ty = mate.y + mate.vy * lead;
      const d = dist(b.x, b.y, tx, ty);
      const a = Math.atan2(ty - b.y, tx - b.x);
      const sp = lob ? clamp(d * 1.05, 220, 650) : clamp(d * 1.6 + 120, 260, 820);
      this.kick(p, Math.cos(a) * sp, Math.sin(a) * sp, lob ? clamp(d * 0.55, 140, 330) : 30);
      p.team.meter = Math.min(1, p.team.meter + 0.03);
      if (this.isHuman(mate) === null) for (const h of p.team.humans) if (h.p === p) { h.p = mate; break; }
    }
    shoot(p, power, aimY, sup) {
      const t = p.team, gx = t.oppGoalX;
      const ty = WD / 2 + aimY * 62 + rand(-1, 1) * (1 - power) * 30;
      const a = Math.atan2(ty - p.y, gx - p.x);
      const sp = 520 + power * 520 + t.def.atk * 20;
      const vz = 60 + power * 170 + rand(0, 60) + (power > 0.9 ? rand(40, 120) : 0);
      if (sup) {
        const S = { Rocket: 1500, Fireball: 1150, Blade: 1200 }[sup] || 1050;
        this.kick(p, Math.cos(a) * S, Math.sin(a) * S, sup === 'Tornado' ? 300 : 40, sup);
        this.ball.supT = 0; this.ball.supBase = { a, S, y0: p.y };
        Sound.zap(); Sound.roar(800, 0.4, 0.6, 0.5);
        this.shake.add(8, 0.4);
        this.banner.show(sup.toUpperCase() + ' SHOT!', t.def.shirt, 1.2, 70);
        if (sup === 'Phantom') {
          this.supers = [-1, 1].map((s) => ({ x: p.x, y: p.y, z: 20, vx: Math.cos(a + s * 0.25) * S, vy: Math.sin(a + s * 0.25) * S, t: 1.4 }));
        }
        t.meter = 0;
      } else this.kick(p, Math.cos(a) * sp, Math.sin(a) * sp, vz);
    }
    isHuman(p) { for (const h of p.team.humans) if (h.p === p) return h; return null; }
    mates(p) { return p.team.players.filter((m) => m !== p); }
    opponents(p) { return this.teams[1 - p.team.side].players; }
    // best teammate in a direction (for passing with the stick)
    pickMate(p, dx, dy) {
      let best = null, bs = -1e9;
      const has = dx || dy;
      for (const m of this.mates(p)) {
        if (m.down > 0) continue;
        const ex = m.x - p.x, ey = m.y - p.y, d = Math.hypot(ex, ey);
        if (d < 30) continue;
        let s;
        if (has) { s = (ex * dx + ey * dy) / d * 300 - d * 0.25; }
        else s = (ex * p.team.dir) * 0.6 - d * 0.35 - (m.role === 'gk' ? 300 : 0);
        // penalty if an opponent is in the lane
        for (const o of this.opponents(p)) {
          const t = clamp(((o.x - p.x) * ex + (o.y - p.y) * ey) / (d * d), 0, 1);
          const cx = p.x + ex * t, cy = p.y + ey * t;
          if (dist(cx, cy, o.x, o.y) < 26) s -= 120;
        }
        if (s > bs) { bs = s; best = m; }
      }
      return best;
    }

    // ---------------- per-tick ----------------
    update(dt) {
      this.parts.update(dt); this.shake.update(dt); this.banner.update(dt);
      if (!this.crowd && Sound.ok()) { this.crowd = Sound.loop('crowd'); }
      if (this.crowd) this.crowd.set(600 + 300 * this.hype(), 0.08 + 0.12 * this.hype());
      this.stateT -= dt;
      const b = this.ball;
      if (this.state === 'intro') { if (this.stateT <= 0) { this.state = 'kickoff'; this.stateT = 0.8; } this.camera(dt); return; }
      if (this.state === 'goal') {
        this.physBall(dt);
        for (const p of this.all()) { p.anim += dt * 6; p.vx *= 0.9; p.vy *= 0.9; p.x += p.vx * dt; p.y += p.vy * dt; }
        this.celebrate(dt);
        if (this.stateT <= 0) this.afterGoal();
        this.camera(dt);
        return;
      }
      if (this.state === 'halftime') {
        if (this.stateT <= 0) { this.half = 2; for (const t of this.teams) t.dir = -t.dir; this.kickoff(1); Sound.whistle(1); }
        return;
      }
      if (this.state === 'full') { this.camera(dt); return; }
      if (this.state === 'kickoff') {
        if (this.stateT <= 0) { this.state = 'play'; Sound.whistle(1); }
        this.camera(dt);
        return;
      }
      // play
      this.clock += dt;
      if (this.clock >= this.halfLen && !(this.half === 2 && this.teams[0].score === this.teams[1].score && this.opts.golden === 'On')) {
        if (this.half === 1) { this.state = 'halftime'; this.stateT = 2.5; this.banner.show('HALF TIME', '#fff', 2.5); Sound.whistle(2, true); return; }
        this.fullTime(); return;
      }
      if (this.half === 2 && this.clock >= this.halfLen && !this.goldenShown) { this.goldenShown = true; this.banner.show('GOLDEN GOAL!', '#ffe25c', 2); Sound.whistle(1); }
      for (const t of this.teams) {
        t.meter = Math.min(1, t.meter + dt * 0.012);
        t.boots = Math.max(0, t.boots - dt); t.magnet = Math.max(0, t.magnet - dt);
      }
      this.updateItems(dt);
      this.autoSwitch();
      for (const p of this.all()) this.updatePlayer(p, dt);
      this.collidePlayers();
      this.physBall(dt);
      this.updateSupers(dt);
      this.checkGoal();
      this.camera(dt);
    }
    hype() { const b = this.ball; const d = Math.min(b.x, L - b.x); return clamp(1 - d / 600, 0, 1); }
    camera(dt) {
      const b = this.ball;
      const tx = clamp(b.x + b.vx * 0.25 - W / 2, -60, L - W + 60);
      this.camX = lerp(this.camX, tx, Math.min(1, dt * 4));
    }
    autoSwitch() {
      const b = this.ball;
      for (const t of this.teams) for (const h of t.humans) {
        const c = h.dev.ctl;
        const others = t.humans.filter((o) => o !== h).map((o) => o.p);
        const hasBall = b.owner && b.owner.team === t;
        if (b.owner && b.owner.team === t && !this.isHuman(b.owner) && b.owner.role !== 'gk') { h.p = b.owner; continue; }
        const manual = c.pressed.L1 || (!hasBall && c.pressed.A);
        if (manual || (!hasBall && !b.owner && dist(h.p.x, h.p.y, b.x, b.y) > 260)) {
          let best = null, bd = 1e9;
          for (const p of t.players) {
            if (p.role === 'gk' || others.includes(p) || (manual && p === h.p)) continue;
            const d = dist(p.x, p.y, b.x, b.y);
            if (d < bd) { bd = d; best = p; }
          }
          if (best && (manual || bd < dist(h.p.x, h.p.y, b.x, b.y) - 120)) { h.p = best; if (manual) Sound.blip(); }
        }
      }
    }
    updatePlayer(p, dt) {
      const b = this.ball, t = p.team, pitch = this.pitch;
      p.kickCd -= dt; p.giant = Math.max(0, p.giant - dt);
      if (p.frozen > 0) { p.frozen -= dt; p.vx = p.vy = 0; return; }
      if (p.down > 0) { p.down -= dt; p.vx *= 0.9; p.vy *= 0.9; p.x += p.vx * dt; p.y += p.vy * dt; this.bound(p); return; }
      if (p.slide > 0) {
        p.slide -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.985; p.vy *= 0.985;
        for (const o of this.opponents(p)) if (o.down <= 0 && dist(o.x, o.y, p.x, p.y) < 22) this.flatten(o, p.vx * 0.5, p.vy * 0.5);
        if (!b.owner && b.z < 12 && dist(b.x, b.y, p.x, p.y) < 20) { b.vx = p.vx * 1.2; b.vy = p.vy * 1.2; b.last = t; }
        this.bound(p); return;
      }
      if (p.charge > 0) {
        p.charge -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
        for (const o of this.opponents(p)) if (o.down <= 0 && dist(o.x, o.y, p.x, p.y) < 24 && (b.owner === o || Math.random() < 0.3)) {
          if (o.role === 'gk' && o.hold > 0 && Math.random() < 0.7) continue;
          this.flatten(o, p.vx * 0.6, p.vy * 0.6);
          t.meter = Math.min(1, t.meter + 0.05);
        }
        this.bound(p); return;
      }
      const h = this.isHuman(p);
      let mx = 0, my = 0, sprint = false;
      if (h) {
        const c = h.dev.ctl;
        mx = c.mx; my = c.my; sprint = c.held.R1 || c.held.R2;
        this.humanActions(p, h, c, dt);
      } else {
        const m = this.ai(p, dt); mx = m.x; my = m.y; sprint = m.sprint;
      }
      if (p.role === 'gk') this.keeper(p, dt);
      if (p.hold > 0) { mx = my = 0; }
      const ml = Math.hypot(mx, my);
      if (ml > 1) { mx /= ml; my /= ml; }
      if (sprint && ml > 0.2 && p.stamina > 0) p.stamina = Math.max(0, p.stamina - dt * 0.4); else p.stamina = Math.min(1, p.stamina + dt * 0.2);
      let sp = (sprint && p.stamina > 0 ? SPRINT : SPEED) * (0.85 + t.def.spd * 0.05) * (t.boots > 0 ? 1.35 : 1) * (p.giant > 0 ? 1.1 : 1);
      if (b.owner === p) sp *= 0.9;
      const grip = pitch.grip * 10;
      p.vx += (mx * sp - p.vx) * Math.min(1, grip * dt);
      p.vy += (my * sp - p.vy) * Math.min(1, grip * dt);
      if (ml > 0.2) { p.fx = mx / Math.max(ml, 0.01); p.fy = my / Math.max(ml, 0.01); }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.anim += Math.hypot(p.vx, p.vy) * dt * 0.06;
      this.bound(p);
      // pick up / dribble
      if (!b.owner && p.kickCd <= 0 && b.z < 18 && dist(p.x, p.y, b.x, b.y) < (p.giant > 0 ? 30 : 18) && !(b.kicker === p && b.kickT > 0)) {
        if (b.sup && p.role !== 'gk') { if (b.sup !== 'Blade') this.flatten(p, b.vx * 0.3, b.vy * 0.3); }
        else if (Math.hypot(b.vx, b.vy) > 700 && p.role !== 'gk' && Math.random() < 0.6) { b.vx *= -0.3; b.vy *= -0.3; b.last = t; Sound.thud(); }
        else if (p.role !== 'gk') { b.owner = p; b.sup = null; b.last = t; if (h) h.p = p; }
      }
      if (b.owner === p) {
        const off = 13 + (p.giant > 0 ? 8 : 0);
        const tx = p.x + p.fx * off, ty = p.y + p.fy * off + 2;
        b.x = lerp(b.x, tx, Math.min(1, dt * 18)); b.y = lerp(b.y, ty, Math.min(1, dt * 18)); b.z = 0;
        b.vx = p.vx; b.vy = p.vy; b.vz = 0;
        b.spin += Math.hypot(p.vx, p.vy) * dt;
      }
    }
    bound(p) { p.x = clamp(p.x, p.role === 'gk' ? -20 : 14, L - (p.role === 'gk' ? -20 : 14)); p.y = clamp(p.y, 12, WD - 12); }
    flatten(o, vx, vy) {
      if (o.down > 0) return;
      o.down = 1.1; o.slide = 0; o.charge = 0; o.hold = 0; o.vx = vx; o.vy = vy;
      const b = this.ball;
      if (b.owner === o) { b.owner = null; b.vx = vx * 0.8 + rand(-40, 40); b.vy = vy * 0.8 + rand(-40, 40); b.vz = 120; b.kickT = 0; b.kicker = o; b.kickT = 0.3; }
      Sound.thud(); Sound.ooh();
      this.parts.burst(o.x, this.wy(o.y, 8), 10, ['#fff', '#ddd'], 120, 0.5, 4);
      this.shake.add(3, 0.15);
      const h = this.isHuman(o); if (h) this.env.rumble(h.pidx, 0.7, 0.5, 200);
    }
    humanActions(p, h, c, dt) {
      const b = this.ball, t = p.team;
      if (b.owner === p) {
        // charge shot while holding square
        if (c.held.X) { h.shotCharge = Math.min(1, (h.shotCharge || 0) + dt * 1.8); }
        if (c.released.X && h.shotCharge !== undefined) { this.shoot(p, h.shotCharge, clamp(c.my * 1.2, -1, 1)); h.shotCharge = undefined; return; }
        if (c.pressed.A) { const m = this.pickMate(p, c.mx, c.my); if (m) this.passTo(p, m, false); return; }
        if (c.pressed.B) { const m = this.pickMate(p, c.mx, c.my); if (m) this.passTo(p, m, true); return; }
        if (c.pressed.Y && t.meter >= 1) { this.shoot(p, 1, clamp(c.my, -1, 1), t.def.shot); return; }
      } else {
        h.shotCharge = undefined;
        // one-touch volley when the ball arrives
        if (!b.owner && dist(p.x, p.y, b.x, b.y) < 40 && b.z < 50 && b.last === t && c.pressed.X) { this.shoot(p, 0.8, clamp(c.my, -1, 1)); return; }
        if (c.pressed.X && p.kickCd <= 0) { // slide
          p.slide = 0.45; const a = Math.atan2(p.fy, p.fx); p.vx = Math.cos(a) * 340; p.vy = Math.sin(a) * 340; p.kickCd = 0.7; Sound.whoosh(); return;
        }
        if (c.pressed.B && p.kickCd <= 0) { // shoulder charge
          p.charge = 0.22; const a = Math.atan2(p.fy, p.fx); p.vx = Math.cos(a) * 330; p.vy = Math.sin(a) * 330; p.kickCd = 0.5; return;
        }
      }
    }
    keeper(p, dt) {
      const b = this.ball, t = p.team;
      if (p.hold > 0) {
        p.hold -= dt;
        b.x = p.x + t.dir * 10; b.y = p.y; b.z = 14; b.vx = b.vy = b.vz = 0; b.owner = null; b.kicker = p; b.kickT = 0.2;
        if (p.hold <= 0) {
          const h = this.isHuman(p);
          const m = this.pickMate(p, h ? h.dev.ctl.mx : 0, h ? h.dev.ctl.my : 0) || t.players[2];
          this.passTo(p, m, true);
        }
        return;
      }
      if (b.owner || b.kicker === p) return;
      // shot coming at our goal?
      const toward = (t.dir > 0 && b.vx < -150) || (t.dir < 0 && b.vx > 150);
      if (!toward) return;
      const d = dist(p.x, p.y, b.x, b.y);
      if (d < 46 && b.z < BAR + 10) {
        const sp = Math.hypot(b.vx, b.vy);
        let save = clamp(1.15 - sp / 1400, 0.15, 0.95) * (0.8 + t.def.def * 0.05);
        if (b.sup) save = b.sup === 'Fireball' || b.sup === 'Rocket' ? 0.12 : 0.25;
        if (b.z > 45) save *= 0.6;
        if (Math.random() < save * 0.06 * 60 * dt + (d < 22 ? save * 0.5 : 0)) {
          if (sp < 650 && !b.sup && Math.random() < 0.7) { p.hold = 1.0; b.sup = null; Sound.thud(); this.parts.burst(b.x, this.wy(b.y, 14), 8, '#fff', 80, 0.4, 3); }
          else { b.vx = -b.vx * 0.4 + rand(-60, 60); b.vy = rand(-300, 300); b.vz = 160; b.sup = null; b.last = t; b.kicker = p; b.kickT = 0.4; Sound.punch(0.6); this.banner.show('SAVE!', '#fff', 0.8, 50); }
        } else if (b.sup && d < 24) { this.flatten(p, b.vx * 0.4, b.vy * 0.4); }
      }
    }
    // ---------------- AI ----------------
    ai(p, dt) {
      const b = this.ball, t = p.team, opp = this.teams[1 - t.side];
      const lvl = t.humans.length ? 0.85 : this.cpuLevel;
      const out = { x: 0, y: 0, sprint: false };
      const go = (x, y, slow) => { const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); if (d > 6) { const k = slow && d < 60 ? d / 60 : 1; out.x = dx / d * k; out.y = dy / d * k; } return d; };
      if (p.role === 'gk') {
        const h = t.home(p, b, false);
        const gy = clamp(b.y, GY0 + 10, GY1 - 10);
        const gx = t.goalX + t.dir * (18 + (Math.abs(b.x - t.goalX) < 350 ? 30 : 10));
        go(gx, lerp(h.y, gy, 0.85), true);
        // come out for loose balls close to goal
        if (!b.owner && Math.abs(b.x - t.goalX) < 170 && Math.abs(b.y - WD / 2) < 160 && b.z < 30) { go(b.x, b.y); out.sprint = true; if (dist(p.x, p.y, b.x, b.y) < 18 && Math.hypot(b.vx, b.vy) < 500) { p.hold = 0.8; Sound.thud(); } }
        return out;
      }
      if (b.owner === p) {
        // attack
        const gx = t.oppGoalX, gy = WD / 2;
        const dGoal = Math.abs(gx - p.x);
        let nearOpp = 1e9;
        for (const o of opp.players) nearOpp = Math.min(nearOpp, dist(o.x, o.y, p.x, p.y));
        p.aiT = (p.aiT || 0) - dt;
        if (t.meter >= 1 && dGoal < 560 && Math.random() < 0.03 * lvl) { this.shoot(p, 1, rand(-0.8, 0.8), t.def.shot); return out; }
        if (dGoal < 380 && Math.abs(p.y - gy) < 220 && (p.aiT <= 0 || nearOpp < 50)) { this.shoot(p, rand(0.5, 1) * lvl + 0.1, rand(-0.9, 0.9)); return out; }
        if (nearOpp < 55 && p.aiT <= 0 && Math.random() < 0.08 * lvl + 0.02) {
          const m = this.pickMate(p, t.dir, 0);
          if (m && (m.x - p.x) * t.dir > -80) { this.passTo(p, m, Math.random() < 0.3); return out; }
        }
        // dribble toward goal, steer away from nearest opponent
        let ax = gx - p.x, ay = gy - p.y;
        const al = Math.hypot(ax, ay); ax /= al; ay /= al;
        for (const o of opp.players) {
          const d = dist(o.x, o.y, p.x, p.y);
          if (d < 90 && (o.x - p.x) * t.dir > -10) { ay += (p.y - o.y) / d * 1.2; }
        }
        out.x = ax; out.y = ay; out.sprint = dGoal > 400;
        if (p.aiT <= 0) p.aiT = rand(0.3, 0.9);
        return out;
      }
      const attacking = b.owner && b.owner.team === t;
      // chaser: closest to the ball (not controlled by a human)
      let chaser = null, cd = 1e9;
      for (const q of t.players) {
        if (q.role === 'gk' || this.isHuman(q) || q.down > 0) continue;
        const d = dist(q.x, q.y, b.x, b.y);
        if (d < cd) { cd = d; chaser = q; }
      }
      const humanChasing = t.humans.some((h) => dist(h.p.x, h.p.y, b.x, b.y) < cd);
      if (!attacking && chaser === p && (!humanChasing || cd < 80)) {
        const tx = b.x + b.vx * 0.2, ty = b.y + b.vy * 0.2;
        const d = go(tx, ty);
        out.sprint = d > 60;
        // tackle the carrier
        if (b.owner && b.owner.team !== t && p.kickCd <= 0) {
          const dc = dist(p.x, p.y, b.owner.x, b.owner.y);
          if (dc < 42 && Math.random() < 0.12 * lvl) { p.charge = 0.22; const a = Math.atan2(b.owner.y - p.y, b.owner.x - p.x); p.vx = Math.cos(a) * 330; p.vy = Math.sin(a) * 330; p.kickCd = 0.9 - lvl * 0.3; }
          else if (dc < 80 && dc > 40 && Math.random() < 0.03 * lvl) { p.slide = 0.45; const a = Math.atan2(b.owner.y + b.owner.vy * 0.2 - p.y, b.owner.x + b.owner.vx * 0.2 - p.x); p.vx = Math.cos(a) * 340; p.vy = Math.sin(a) * 340; p.kickCd = 1.2; }
        }
        // first-time shot on a loose ball near goal
        if (!b.owner && dist(p.x, p.y, b.x, b.y) < 30 && b.z < 40 && b.last === t && Math.abs(t.oppGoalX - p.x) < 320 && p.kickCd <= 0 && Math.random() < 0.3) this.shoot(p, 0.8, rand(-0.8, 0.8));
        return out;
      }
      const h = t.home(p, b, attacking);
      // mark: defenders shade toward the nearest attacker
      if (!attacking && p.role === 'def') {
        let near = null, nd = 1e9;
        for (const o of opp.players) { if (o.role === 'gk') continue; const d = dist(o.x, o.y, h.x, h.y); if (d < nd) { nd = d; near = o; } }
        if (near && nd < 200) { h.x = lerp(h.x, near.x - t.dir * 25, 0.6); h.y = lerp(h.y, near.y, 0.6); }
      }
      go(h.x, h.y, true);
      return out;
    }
    collidePlayers() {
      const ps = this.all();
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i], c = ps[j];
        const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy), r = 16 + (a.giant > 0 ? 10 : 0) + (c.giant > 0 ? 10 : 0);
        if (d > 0 && d < r) {
          const push = (r - d) / 2, nx = dx / d, ny = dy / d;
          a.x -= nx * push; a.y -= ny * push; c.x += nx * push; c.y += ny * push;
          if (a.giant > 0 && a.team !== c.team) this.flatten(c, nx * 200, ny * 200);
          if (c.giant > 0 && a.team !== c.team) this.flatten(a, -nx * 200, -ny * 200);
        }
      }
    }
    physBall(dt) {
      const b = this.ball, pitch = this.pitch;
      b.kickT -= dt;
      if (b.owner) return;
      if (b.sup) this.superMotion(dt);
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.sup !== 'Rocket' && b.sup !== 'Zigzag') b.vz -= 900 * dt;
      if (b.z < 0) {
        b.z = 0;
        if (b.vz < -60) { b.vz = -b.vz * pitch.bounce; Sound.bounce(Math.abs(b.vz) / 60); } else b.vz = 0;
      }
      if (b.z === 0) { const f = Math.max(0, 1 - pitch.fric * dt); b.vx *= f; b.vy *= f; } else { b.vx *= 1 - 0.1 * dt; b.vy *= 1 - 0.1 * dt; }
      b.spin += Math.hypot(b.vx, b.vy) * dt;
      // cage walls
      if (b.y < 4) { b.y = 4; b.vy = Math.abs(b.vy) * 0.7; this.wallHit(); }
      if (b.y > WD - 4) { b.y = WD - 4; b.vy = -Math.abs(b.vy) * 0.7; this.wallHit(); }
      const inMouth = b.y > GY0 && b.y < GY1 && b.z < BAR;
      if (!inMouth) {
        if (b.x < 4) { b.x = 4; b.vx = Math.abs(b.vx) * 0.7; this.wallHit(); if (b.y > GY0 - 6 && b.y < GY1 + 6) this.post(); }
        if (b.x > L - 4) { b.x = L - 4; b.vx = -Math.abs(b.vx) * 0.7; this.wallHit(); if (b.y > GY0 - 6 && b.y < GY1 + 6) this.post(); }
      }
      if (Math.hypot(b.vx, b.vy) > 500 || b.sup) b.trail.push({ x: b.x, y: b.y, z: b.z, t: 0.25 });
      for (const tr of b.trail) tr.t -= dt;
      b.trail = b.trail.filter((tr) => tr.t > 0);
      if (b.trail.length > 30) b.trail.shift();
    }
    wallHit() { const b = this.ball; if (Math.hypot(b.vx, b.vy) > 200) Sound.thud(); if (b.sup) { b.sup = null; } }
    post() { Sound.tone(880, 'triangle', 0.2, 0.5); Sound.ooh(); }
    superMotion(dt) {
      const b = this.ball, s = b.sup, base = b.supBase;
      b.supT += dt;
      const perp = { x: -Math.sin(base.a), y: Math.cos(base.a) };
      const col = { Zigzag: '#ffe25c', Fireball: '#ff6020', Freeze: '#9ff', Tornado: '#6f6', Phantom: '#b8f', Rocket: '#ddd', Banana: '#ff0', Blade: '#fff' }[s];
      for (let i = 0; i < 3; i++) this.parts.add(b.x, this.wy(b.y, b.z + 6), rand(-40, 40), rand(-40, 40), 0.4, col, 6);
      if (s === 'Zigzag') { const k = Math.sign(Math.sin(b.supT * 16)) * 900; b.vx = Math.cos(base.a) * base.S + perp.x * k; b.vy = Math.sin(base.a) * base.S + perp.y * k; b.z = 25 + 10 * Math.sin(b.supT * 16); b.vz = 0; }
      if (s === 'Tornado') { b.vy += Math.cos(b.supT * 14) * 2200 * dt; if (b.supT > 0.35) b.vz -= 1200 * dt; }
      if (s === 'Banana') { const k = Math.sin(b.supT * 3) * 1600 * dt; b.vx += perp.x * k * 2; b.vy += perp.y * k * 2; }
      if (s === 'Freeze') for (const p of this.all()) if (p.team !== b.last && dist(p.x, p.y, b.x, b.y) < 70 && p.frozen <= 0) { p.frozen = 2; Sound.tone(1600, 'sine', 0.1, 0.3, 2400); }
      if (s === 'Rocket') { b.z = 18; b.vz = 0; this.parts.add(b.x, this.wy(b.y, b.z), -b.vx * 0.2, -b.vy * 0.2, 0.3, '#f80', 8); }
      if (s === 'Fireball') { b.z = Math.max(b.z, 10); }
      if (b.supT > 2) b.sup = null;
    }
    updateSupers(dt) {
      for (const s of this.supers) { s.t -= dt; s.x += s.vx * dt; s.y += s.vy * dt; this.parts.add(s.x, this.wy(s.y, 26), 0, 0, 0.3, '#b8f', 8); if (s.y < 0 || s.y > WD) s.vy = -s.vy; }
      this.supers = this.supers.filter((s) => s.t > 0 && s.x > -50 && s.x < L + 50);
    }
    checkGoal() {
      const b = this.ball;
      if (b.y > GY0 && b.y < GY1 && b.z < BAR && (b.x < -2 || b.x > L + 2)) {
        const side = b.x < 0 ? (this.teams[0].dir > 0 ? 1 : 0) : (this.teams[0].dir > 0 ? 0 : 1); // scoring team
        const st = this.teams[side];
        st.score++;
        const scorer = b.kicker && b.kicker.team === st ? b.kicker : null;
        this.goalsLog.push(`${st.def.short} ${Math.floor((this.half - 1) * this.halfLen + this.clock) / 60 | 0}'${scorer ? ' #' + scorer.num : ''}${b.sup ? ' (' + b.sup + ')' : ''}`);
        this.lastScorer = side;
        this.state = 'goal'; this.stateT = 3;
        b.vx *= 0.2; b.vy *= 0.2; b.sup = null;
        this.banner.show('GOAL!', st.def.shirt, 2.6, 130);
        Sound.cheer(); Sound.fanfare();
        this.shake.add(10, 0.6);
        for (const h of st.humans) this.env.rumble(h.pidx, 0.8, 0.8, 400);
        for (let i = 0; i < 80; i++) this.parts.add(b.x, this.wy(b.y, 0), rand(-300, 300), rand(-500, -100), rand(1, 2.5), pick([st.def.shirt, st.def.shorts, '#fff']), 6, { grav: 400 });
        if (this.half === 2 && this.clock >= this.halfLen) { this.stateT = 2.5; this.goldenEnd = true; }
      }
    }
    celebrate(dt) {
      const st = this.teams[this.lastScorer];
      for (const p of st.players) if (p.role !== 'gk') { p.vx += rand(-200, 200) * dt; p.vy += rand(-200, 200) * dt; p.anim += dt * 10; p.jump = Math.abs(Math.sin(this.stateT * 8 + p.i)) * 12; }
      if (Math.random() < 0.3) this.parts.add(this.camX + rand(0, W), -10, rand(-30, 30), rand(80, 160), 3, pick(['#ff0', '#f0f', '#0ff', '#fff', st.def.shirt]), 6);
    }
    afterGoal() {
      for (const p of this.all()) p.jump = 0;
      if (this.goldenEnd) { this.fullTime(); return; }
      this.kickoff(1 - this.lastScorer);
    }
    fullTime() {
      this.state = 'full';
      Sound.whistle(3, true);
      const [a, c] = this.teams;
      const win = a.score > c.score ? a : c.score > a.score ? c : null;
      const lines = [`${a.def.name} ${a.score} - ${c.score} ${c.def.name}`].concat(this.goalsLog.length ? ['Goals: ' + this.goalsLog.join(', ')] : []);
      const humanWin = win && win.humans.length;
      this.env.over({ title: win ? (win.def.name + ' WIN!') : 'DRAW!', color: win ? win.def.shirt : '#fff', lines });
      if (humanWin || !win) Sound.cheer();
    }
    updateItems(dt) {
      if (this.opts.items !== 'On') return;
      this.itemT -= dt;
      if (this.itemT <= 0) { this.itemT = rand(15, 25); this.items.push({ x: rand(250, L - 250), y: rand(80, WD - 80), z: 300, kind: pick(ITEMS), t: 12 }); Sound.tone(1200, 'sine', 0.1, 0.3, 600); }
      for (const it of this.items) {
        it.t -= dt; it.z = Math.max(0, it.z - 300 * dt);
        if (it.z > 0) continue;
        for (const p of this.all()) {
          if (p.down > 0 || dist(p.x, p.y, it.x, it.y) > 22) continue;
          const t = p.team; it.t = 0;
          if (it.kind.k === 'boots') t.boots = 10;
          if (it.kind.k === 'magnet') t.magnet = 8;
          if (it.kind.k === 'giant') p.giant = 9;
          if (it.kind.k === 'meter') t.meter = 1;
          Sound.powerup();
          this.banner.show(`${t.def.short}: ${it.kind.label}!`, it.kind.col, 1.2, 50);
          break;
        }
      }
      this.items = this.items.filter((i) => i.t > 0);
      // magnet: carrier with magnet can't lose the ball to charges
      for (const t of this.teams) if (t.magnet > 0) { const b = this.ball; if (b.owner && b.owner.team === t) b.owner.down = 0; }
    }

    // ---------------- drawing ----------------
    wy(y, z) { return TOP + y * YS - (z || 0); }
    sx(x) { return x - this.camX + this.shake.x; }
    sy(y, z) { return TOP + y * YS - (z || 0) + this.shake.y; }
    drawPitch(g) {
      const P = this.pitch;
      g.fillStyle = '#16161e'; g.fillRect(0, 0, W, H);
      // stands
      const sgrad = g.createLinearGradient(0, 0, 0, TOP);
      sgrad.addColorStop(0, '#20202a'); sgrad.addColorStop(1, '#3a3a48');
      g.fillStyle = sgrad; g.fillRect(0, 0, W, TOP);
      for (let i = 0; i < 90; i++) {
        const x = ((i * 37) - this.camX * 0.6) % (W + 40); const xx = x < -20 ? x + W + 40 : x;
        const y = 30 + (i % 4) * 16 + (this.state === 'goal' ? Math.abs(Math.sin(this.stateT * 10 + i)) * -6 : 0);
        g.fillStyle = ['#e44', '#44e', '#ee4', '#4e4', '#e4e', '#fff'][i % 6]; g.fillRect(xx, y, 10, 10);
        g.fillStyle = '#f1c27d'; g.fillRect(xx + 2, y - 6, 6, 6);
      }
      // the pitch itself is painted once (bakePitch) and scrolled
      if (!this.pitchCv) this.pitchCv = this.bakePitch();
      g.drawImage(this.pitchCv, Math.round(this.sx(-PITCH_PAD)), Math.round(this.shake.y));
    }
    bakePitch() {
      const P = this.pitch, c = makeCanvas(L + PITCH_PAD * 2, H), g = c.getContext('2d');
      const keep = [this.camX, this.shake.x, this.shake.y];
      this.camX = -PITCH_PAD; this.shake.x = 0; this.shake.y = 0;
      const x0 = this.sx(0), x1 = this.sx(L), y0 = this.sy(0), y1 = this.sy(WD);
      for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? P.col : P.col2; g.fillRect(this.sx(i * L / 12), y0, L / 12 + 1, y1 - y0); }
      if (this.opts.pitch === 'Ice') { g.fillStyle = 'rgba(255,255,255,0.25)'; for (let i = 0; i < 20; i++) g.fillRect(this.sx(i * 97 % L), y0 + (i * 53 % 500), 120, 2); }
      g.strokeStyle = P.line; g.lineWidth = 3;
      g.strokeRect(x0, y0, x1 - x0, y1 - y0);
      g.beginPath(); g.moveTo(this.sx(L / 2), y0); g.lineTo(this.sx(L / 2), y1); g.stroke();
      g.beginPath(); g.ellipse(this.sx(L / 2), this.sy(WD / 2), 90, 90 * YS, 0, 0, TAU); g.stroke();
      for (const gx of [0, L]) {
        const d = gx === 0 ? 1 : -1;
        g.strokeRect(Math.min(this.sx(gx), this.sx(gx + d * 200)), this.sy(WD / 2 - 170), 200, 340 * YS);
        g.beginPath(); g.arc(this.sx(gx + d * 150), this.sy(WD / 2), 3, 0, TAU); g.fillStyle = P.line; g.fill();
      }
      // walls
      g.fillStyle = '#c03040'; g.fillRect(x0 - 12, y0 - 26, x1 - x0 + 24, 22);
      const ads = ['MEGA GAMES', 'STREET CUP', 'FEVER COLA', 'SUPER SHOT', 'KICK IT!'];
      for (let i = 0; i < 18; i++) { const ax = this.sx(i * 100 + 50); text(g, ads[i % 5], ax, y0 - 15, 13, '#fff', 'center', { head: true, outline: false }); }
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x0 - 12, y1, x1 - x0 + 24, 10);
      [this.camX, this.shake.x, this.shake.y] = keep;
      return c;
    }
    drawGoal(g, gx, front) {
      const d = gx === 0 ? -1 : 1, depth = 34;
      const xa = this.sx(gx), xb = this.sx(gx + d * depth);
      const ya = this.sy(GY0), yb = this.sy(GY1);
      if (!front) {
        g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(Math.min(xa, xb), ya - BAR, depth, yb - ya);
        g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
        for (let i = 0; i <= 8; i++) { const y = lerp(ya - BAR, yb - BAR, i / 8); g.beginPath(); g.moveTo(xa, y); g.lineTo(xb, y + BAR * 0.6); g.stroke(); }
        g.strokeStyle = '#fff'; g.lineWidth = 5;
        g.beginPath(); g.moveTo(xa, ya); g.lineTo(xa, ya - BAR); g.lineTo(xb, ya - BAR * 0.4); g.stroke();
      } else {
        g.strokeStyle = '#fff'; g.lineWidth = 6;
        g.beginPath(); g.moveTo(xa, yb); g.lineTo(xa, yb - BAR); g.lineTo(xa, ya - BAR); g.stroke();
        g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.4)';
        for (let i = 1; i < 6; i++) { const y = lerp(ya - BAR, yb - BAR, i / 6); g.beginPath(); g.moveTo(xa, y); g.lineTo(xa, y + BAR); g.stroke(); }
        g.beginPath(); g.moveTo(xa, yb - BAR); g.lineTo(xb, yb - BAR * 0.4); g.lineTo(xb, yb); g.stroke();
      }
    }
    drawPlayer(g, p) {
      const t = p.team, D = t.def;
      const x = this.sx(p.x), y = this.sy(p.y);
      const sc = p.giant > 0 ? 2 : 1.25;
      if (x < -60 || x > W + 60) return;
      g.save();
      g.translate(x, y);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(0, 0, 13 * sc, 5 * sc, 0, 0, TAU); g.fill();
      g.scale(sc, sc);
      g.translate(0, -(p.jump || 0));
      const shirt = p.role === 'gk' ? (t.side === 0 ? '#20c0a0' : '#e0e040') : D.shirt;
      const h = this.isHuman(p);
      if (p.down > 0 || p.slide > 0) {
        // lying / sliding
        g.rotate(p.slide > 0 ? -0.2 * sign(p.vx || 1) : 0);
        g.fillStyle = D.shorts; g.fillRect(-14, -8, 10, 7);
        g.fillStyle = shirt; g.fillRect(-4, -9, 14, 9);
        g.fillStyle = D.skin; g.beginPath(); g.arc(14, -6, 7, 0, TAU); g.fill();
        g.fillStyle = D.hair; g.beginPath(); g.arc(15, -9, 5, Math.PI, TAU); g.fill();
        if (p.down > 0) for (let i = 0; i < 3; i++) { const a = this.clock * 6 + i * 2.1; text(g, '★', 14 + Math.cos(a) * 10, -22 + Math.sin(a) * 4, 10, '#ffe25c', 'center', { outline: false }); }
      } else {
        const run = Math.sin(p.anim * 3), f = p.fx < 0 ? -1 : 1;
        // legs
        g.fillStyle = D.skin;
        g.fillRect(-5 + run * 3, -12, 4, 12); g.fillRect(1 - run * 3, -12, 4, 12);
        g.fillStyle = '#111'; g.fillRect(-6 + run * 3, -2, 6, 3); g.fillRect(0 - run * 3, -2, 6, 3);
        g.fillStyle = D.shorts; g.fillRect(-7, -17, 14, 7);
        g.fillStyle = shirt; g.fillRect(-8, -30, 16, 14);
        g.fillStyle = D.skin; g.fillRect(-11, -28 + run * 2, 4, 9); g.fillRect(7, -28 - run * 2, 4, 9);
        text(g, String(p.num), 0, -23, 9, t.side === 0 ? '#000' : '#fff', 'center', { outline: false });
        // big head
        g.fillStyle = D.skin; g.beginPath(); g.arc(0, -40, 10, 0, TAU); g.fill();
        g.fillStyle = D.hair; g.beginPath(); g.arc(-f * 1, -44, 9.5, Math.PI * 1.05, TAU * 0.98); g.fill();
        g.fillStyle = '#000'; g.fillRect(f * 4 - 1, -42, 2.5, 3);
        if (p.frozen > 0) { g.fillStyle = 'rgba(150,230,255,0.6)'; g.fillRect(-13, -52, 26, 52); }
      }
      g.restore();
      if (h) {
        g.fillStyle = h.color;
        g.beginPath(); g.moveTo(x, y - 62 * sc); g.lineTo(x - 7, y - 74 * sc); g.lineTo(x + 7, y - 74 * sc); g.fill();
        if (h.shotCharge !== undefined) { g.fillStyle = '#000'; g.fillRect(x - 20, y + 8, 40, 6); g.fillStyle = '#ff0'; g.fillRect(x - 20, y + 8, 40 * h.shotCharge, 6); }
        if (p.stamina < 0.99) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x - 15, y + 16, 30, 3); g.fillStyle = '#6cf'; g.fillRect(x - 15, y + 16, 30 * p.stamina, 3); }
      }
    }
    drawBall(g) {
      const b = this.ball;
      for (const tr of b.trail) { g.globalAlpha = tr.t * 2; g.fillStyle = b.sup ? '#ff8' : '#fff'; g.beginPath(); g.arc(this.sx(tr.x), this.sy(tr.y, tr.z) - 6, 5, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      const x = this.sx(b.x), y = this.sy(b.y);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(x, y, 7, 3, 0, 0, TAU); g.fill();
      const by = y - b.z - 6;
      if (b.sup === 'Fireball') { g.fillStyle = '#f60'; g.beginPath(); g.arc(x, by, 13, 0, TAU); g.fill(); }
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x, by, 7, 0, TAU); g.fill();
      g.fillStyle = '#222';
      const s = b.spin * 0.1;
      for (let i = 0; i < 3; i++) { const a = s + i * 2.1; g.beginPath(); g.arc(x + Math.cos(a) * 3.5, by + Math.sin(a) * 2.5, 2, 0, TAU); g.fill(); }
      for (const s2 of this.supers) { g.globalAlpha = 0.7; g.fillStyle = '#fff'; g.beginPath(); g.arc(this.sx(s2.x), this.sy(s2.y, s2.z) - 6, 7, 0, TAU); g.fill(); g.globalAlpha = 1; }
    }
    drawHud(g) {
      const [a, c] = this.teams;
      panel(g, W / 2 - 250, 8, 500, 60, 'rgba(0,0,0,0.92)');
      const left = a.dir > 0 ? a : c, right = left === a ? c : a;
      text(g, left.def.short, W / 2 - 230, 38, 30, left.def.shirt, 'left', { head: true });
      text(g, right.def.short, W / 2 + 230, 38, 30, right.def.shirt, 'right', { head: true });
      text(g, `${left.score} - ${right.score}`, W / 2, 30, 34, '#fff', 'center', { head: true });
      const tm = Math.max(0, this.halfLen - this.clock), mm = Math.floor(tm / 60), ss = Math.floor(tm % 60);
      text(g, this.half === 2 && this.clock >= this.halfLen ? 'GOLDEN GOAL' : `${this.half === 1 ? '1st' : '2nd'}  ${mm}:${String(ss).padStart(2, '0')}`, W / 2, 56, 16, '#ffe25c', 'center');
      // super meters
      for (const [t, x, al] of [[left, 20, 'left'], [right, W - 20, 'right']]) {
        const mw = 260, bx = al === 'left' ? x : x - mw;
        g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(bx, H - 34, mw, 18);
        const full = t.meter >= 1;
        g.fillStyle = full ? `hsl(${(this.clock * 400) % 360},100%,60%)` : t.def.shirt;
        g.fillRect(al === 'left' ? bx : bx + mw * (1 - t.meter), H - 34, mw * t.meter, 18);
        text(g, full ? `△ ${t.def.shot.toUpperCase()} SHOT READY` : `${t.def.shot} shot`, al === 'left' ? bx + 6 : bx + mw - 6, H - 25, 14, '#fff', al);
        const fx = [];
        if (t.boots > 0) fx.push('SPEED'); if (t.magnet > 0) fx.push('MAGNET');
        text(g, fx.join(' '), al === 'left' ? bx : bx + mw, H - 50, 16, '#ffe25c', al);
      }
      // radar
      const rw = 220, rh = 80, rx = W / 2 - rw / 2, ry = H - rh - 8;
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(rx, ry, rw, rh);
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1; g.strokeRect(rx, ry, rw, rh);
      for (const p of this.all()) { g.fillStyle = p.team.def.shirt; g.fillRect(rx + p.x / L * rw - 2, ry + p.y / WD * rh - 2, 4, 4); }
      g.fillStyle = '#fff'; g.fillRect(rx + this.ball.x / L * rw - 2, ry + this.ball.y / WD * rh - 2, 5, 5);
    }
    draw(g) {
      this.drawPitch(g);
      this.drawGoal(g, 0, false); this.drawGoal(g, L, false);
      for (const it of this.items) {
        const x = this.sx(it.x), y = this.sy(it.y);
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(x, y, 12, 5, 0, 0, TAU); g.fill();
        const by = y - it.z - 14 - Math.abs(Math.sin(this.clock * 4)) * 6;
        g.fillStyle = it.kind.col; g.beginPath(); g.arc(x, by, 12, 0, TAU); g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
        text(g, it.kind.label[0], x, by + 1, 14, '#000', 'center', { outline: false, head: true });
      }
      const objs = this.all().map((p) => ({ y: p.y, p }));
      objs.push({ y: this.ball.y + 1, ball: true });
      objs.sort((a, c) => a.y - c.y);
      for (const o of objs) { if (o.ball) this.drawBall(g); else this.drawPlayer(g, o.p); }
      this.drawGoal(g, 0, true); this.drawGoal(g, L, true);
      this.parts.draw(g, this.camX - this.shake.x, -this.shake.y, 1);
      this.drawHud(g);
      this.banner.draw(g, W / 2, H / 2 - 40);
      if (this.state === 'intro') {
        const [a, c] = this.teams;
        text(g, a.def.name, W / 2 - 40, H / 2 + 50, 34, a.def.shirt, 'right', { head: true });
        text(g, c.def.name, W / 2 + 40, H / 2 + 50, 34, c.def.shirt, 'left', { head: true });
        text(g, `${this.opts.pitch} pitch`, W / 2, H / 2 + 100, 22, '#fff', 'center');
      }
    }
  }

  const teamNames = TEAMS.map((t) => t.name);
  Hub.register({
    id: 'cup', title: 'Street Cup Fever', players: '1-2P', color: '#1f7a2c', accent: '#ffd400',
    tagline: 'Five-a-side cage football with super shots, flying tackles and no referee.',
    desc: 'Arcade five-a-side in a walled street cage. Nobody blows the whistle: shoulder-charge and slide-tackle anyone in your way. Fill the super meter and unleash your team\'s special shot: Zigzag, Fireball, Freeze, Tornado, Phantom, Rocket, Banana or Blade. Pitches change the physics and items drop from the sky.',
    options: [
      { key: 'mode', label: 'Mode', values: ['Versus', 'Co-op vs CPU'], when: (n) => n >= 2 },
      { key: 'team1', label: 'P1 team', values: teamNames, def: 0 },
      { key: 'team2', label: 'P2 / CPU team', values: teamNames, def: 1 },
      { key: 'pitch', label: 'Pitch', values: Object.keys(PITCHES) },
      { key: 'time', label: 'Match length', values: [2, 4, 6, 10], labels: ['2 min', '4 min', '6 min', '10 min'], def: 1 },
      { key: 'cpu', label: 'CPU skill', values: ['Easy', 'Normal', 'Hard'], def: 1 },
      { key: 'items', label: 'Sky items', values: ['On', 'Off'] },
      { key: 'golden', label: 'Golden goal if tied', values: ['On', 'Off'] },
    ],
    help: [['LS', 'Run'], ['R1', 'Sprint'], ['A', 'Pass (aim with stick) / switch player'], ['X', 'Shoot: hold for power, stick up/down aims  ·  Slide tackle'], ['B', 'Lob pass  ·  Shoulder charge'], ['Y', 'Super shot (meter full)'], ['L1', 'Switch player']],
    song: SONG,
    icon(g, w, h, t) {
      g.fillStyle = '#2f9e3a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#e8ffe8'; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, h / 2, 34, 0, TAU); g.stroke();
      g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
      const x = w / 2 + Math.sin(t * 2) * 80, y = h / 2 - 10 - Math.abs(Math.sin(t * 4)) * 30;
      g.fillStyle = '#ff6020'; for (let i = 0; i < 6; i++) { g.globalAlpha = 0.5 - i * 0.08; g.beginPath(); g.arc(x - Math.cos(t * 2) * i * 10, y, 12 - i, 0, TAU); g.fill(); }
      g.globalAlpha = 1; g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 9, 0, TAU); g.fill();
    },
    create(env) { return new Game(env); },
  });
})();
