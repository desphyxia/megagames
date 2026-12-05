'use strict';
// =====================================================================
//  SLAPSHOT SHOWDOWN: arcade ice hockey.
//  Body types (heavy / medium / light), slapshots, one-timers, dekes,
//  bone-crunching checks, fights that send the loser to the box, and
//  optional mayhem: a rampaging ice resurfacer and multi-puck chaos.
// =====================================================================
(function () {
  const L = 1600, WD = 640, CR = 150; // rink and corner radius
  const TOP = 104, YS = 0.9;
  const RINK_PAD = 100; // margin around the baked rink image
  const GOAL_X = 120, GW = 46, GD = 34; // goal line distance, half-width of mouth, depth
  const BODY = {
    heavy: { spd: 175, acc: 420, mass: 1.6, shot: 1.15, size: 1.25, label: 'Heavy' },
    medium: { spd: 205, acc: 520, mass: 1.1, shot: 1, size: 1.05, label: 'Medium' },
    light: { spd: 240, acc: 640, mass: 0.75, shot: 0.85, size: 0.9, label: 'Light' },
  };
  // Goalie reach around its body (rink px): pads/body, glove/blocker, full stretch
  const GK_BODY = 20, GK_GLOVE = 27, GK_REACH = 35, GK_HOLD = 3; // GK_HOLD: seconds a human goalie may hold the puck
  const LINEUPS = { Balanced: ['heavy', 'medium', 'medium', 'light'], Power: ['heavy', 'heavy', 'medium', 'medium'], Speed: ['medium', 'light', 'light', 'light'], Chaos: null };
  const TEAMS = [
    { name: 'Polar Bears', short: 'PB', a: '#f0f4ff', b: '#2050c0', c: '#ffd400' },
    { name: 'Lava Dogs', short: 'LD', a: '#e03020', b: '#202020', c: '#ffb000' },
    { name: 'Neon Owls', short: 'NO', a: '#9a40ff', b: '#30ffd0', c: '#fff' },
    { name: 'Moose Patrol', short: 'MP', a: '#2a7a3a', b: '#e8d8a0', c: '#7a4a20' },
    { name: 'Steel Sharks', short: 'SS', a: '#7088a0', b: '#10202e', c: '#30c0ff' },
    { name: 'Sun Kings', short: 'SK', a: '#ffc020', b: '#d02060', c: '#fff' },
  ];
  const SONG = {
    bpm: 136,
    tracks: [
      { wave: 'square', vol: 0.05, notes: 'C5 . C5 . G4 . C5 . E5 . D5 C5 D5 . . . C5 . C5 . G4 . C5 . F5 . E5 D5 E5 . . . A4 . A4 . F4 . A4 . C5 . B4 A4 B4 . G4 . C5 . E5 . G5 . E5 . D5 . . . C5 - - - . . . .' },
      { wave: 'triangle', vol: 0.15, notes: 'C3 . G2 . C3 . G2 . C3 . G2 . G2 . B2 . F2 . C3 . F2 . C3 . F2 . G2 . B2 . A2 . E2 . A2 . E2 . F2 . C3 . F2 . C3 . G2 . D3 . G2 . B2 . C3 . G2 . C3 . . .' },
      { wave: 'drum', vol: 0.11, notes: 'k . h k s . h . k h k . s . h h' },
    ],
  };

  // Keep a point inside the rounded rink; returns the wall normal if it hit
  function rinkClamp(o, r) {
    const lo = r, hiX = L - r, hiY = WD - r;
    let nx = 0, ny = 0;
    const cx = o.x < CR ? CR : o.x > L - CR ? L - CR : null;
    const cy = o.y < CR ? CR : o.y > WD - CR ? WD - CR : null;
    if (cx !== null && cy !== null) {
      const dx = o.x - cx, dy = o.y - cy, d = Math.hypot(dx, dy), lim = CR - r;
      if (d > lim) { nx = dx / d; ny = dy / d; o.x = cx + nx * lim; o.y = cy + ny * lim; return { nx: -nx, ny: -ny }; }
      return null;
    }
    if (o.x < lo) { o.x = lo; nx = 1; } else if (o.x > hiX) { o.x = hiX; nx = -1; }
    if (o.y < lo) { o.y = lo; ny = 1; } else if (o.y > hiY) { o.y = hiY; ny = -1; }
    return nx || ny ? { nx, ny } : null;
  }

  class Skater {
    constructor(team, i, body) {
      this.team = team; this.i = i; this.body = body; this.B = BODY[body];
      this.goalie = i === 0;
      this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.fx = team.dir; this.fy = 0;
      this.down = 0; this.check = 0; this.deke = 0; this.wind = 0; this.cd = 0; this.anim = 0; this.boxT = 0; this.boost = 1;
      this.num = [30, 4, 19, 88, 9][i];
      this.hold = 0; this.checks = 0; this.angry = 0;
    }
    get mass() { return this.goalie ? 2 : this.B.mass; }
  }

  class Team {
    constructor(def, side, lineup) {
      this.def = def; this.side = side; this.dir = side === 0 ? 1 : -1; this.score = 0; this.shots = 0;
      const lu = lineup || [0, 1, 2, 3].map(() => pick(['heavy', 'medium', 'light']));
      this.sk = [new Skater(this, 0, 'heavy')].concat(lu.map((b, i) => new Skater(this, i + 1, b)));
      this.humans = [];
    }
    get ownGoal() { return this.dir > 0 ? GOAL_X : L - GOAL_X; }
    get oppGoal() { return this.dir > 0 ? L - GOAL_X : GOAL_X; }
    onIce() { return this.sk.filter((s) => s.boxT <= 0); }
  }

  class Game {
    constructor(env) {
      this.env = env; this.opts = env.opts;
      this.parts = new Particles(); this.shake = new Shake(); this.banner = new Banner();
      const d0 = TEAMS.find((t) => t.name === this.opts.team1) || TEAMS[0];
      let d1 = TEAMS.find((t) => t.name === this.opts.team2) || TEAMS[1];
      if (d1 === d0) d1 = TEAMS[(TEAMS.indexOf(d0) + 1) % TEAMS.length];
      const lu = LINEUPS[this.opts.lineup];
      this.teams = [new Team(d0, 0, lu), new Team(d1, 1, lu)];
      const P = env.players;
      if (P.length >= 2 && this.opts.mode === 'Co-op vs CPU') this.teams[0].humans = P.map((p, i) => ({ dev: p.dev, pidx: i, color: p.color }));
      else { this.teams[0].humans = [{ dev: P[0].dev, pidx: 0, color: P[0].color }]; if (P[1]) this.teams[1].humans = [{ dev: P[1].dev, pidx: 1, color: P[1].color }]; }
      this.lvl = { Rookie: 0.5, Pro: 0.75, 'All-Star': 1 }[this.opts.cpu];
      this.pucks = [this.newPuck()];
      this.period = 1; this.periodLen = this.opts.period * 60; this.clock = 0;
      this.camX = L / 2 - W / 2;
      this.zam = null; this.mayhemT = 25;
      this.log = [];
      this.faceoff(L / 2, WD / 2);
      this.state = 'intro'; this.stateT = 2.2;
      this.banner.show(`${d0.short}  vs  ${d1.short}`, '#fff', 2, 90);
      this.crowd = null;
    }
    destroy() { if (this.crowd) this.crowd.stop(); }
    newPuck(x, y) { return { x: x || L / 2, y: y || WD / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: null, last: null, shooter: null, kickT: 0, shot: false, trail: [] }; }
    all() { return this.teams[0].onIce().concat(this.teams[1].onIce()); }
    human(s) { for (const h of s.team.humans) if (h.p === s) return h; return null; }
    faceoff(x, y) {
      this.pucks = [this.newPuck(x, y)];
      this.pucks[0].drop = 0.8; this.pucks[0].z = 40;
      for (const t of this.teams) {
        const on = t.onIce();
        on.forEach((s, k) => {
          s.vx = s.vy = 0; s.down = 0; s.wind = 0; s.check = 0; s.hold = 0; s.fx = t.dir; s.fy = 0;
          if (s.goalie) { s.x = t.ownGoal + t.dir * 20; s.y = WD / 2; s.dive = s.rec = s.fly = s.dcd = 0; s.px = x; s.py = y; s.thP = null; return; }
          const slots = [[-24, 0], [-120, -110], [-120, 110], [-220, 0]];
          const [dx, dy] = slots[(k - 1) % 4];
          s.x = clamp(x + t.dir * dx, 60, L - 60); s.y = clamp(y + dy, 60, WD - 60);
        });
        for (const h of t.humans) { h.p = null; h.gm = null; h.latch = null; }
        for (const h of t.humans) h.p = on.find((s) => !s.goalie && !t.humans.some((o) => o !== h && o.p === s)) || on[1];
      }
      this.state = 'faceoff'; this.stateT = 0.9;
    }

    // ---------------- puck actions ----------------
    release(s, p, vx, vy, vz, shot) {
      p.owner = null; p.vx = vx; p.vy = vy; p.vz = vz || 0; p.kickT = 0.2; p.last = s.team; p.shooter = s; p.shot = !!shot; p.swT = null;
      s.cd = 0.25;
    }
    pass(s, p, target) {
      const tx = target.x + target.vx * 0.3, ty = target.y + target.vy * 0.3;
      const d = dist(p.x, p.y, tx, ty), a = Math.atan2(ty - p.y, tx - p.x);
      const sp = clamp(d * 1.5 + 260, 380, 900);
      this.release(s, p, Math.cos(a) * sp, Math.sin(a) * sp, 0, false);
      p.passTo = target; p.passT = 1.2;
      Sound.tone(500, 'triangle', 0.15, 0.06);
      const h = this.human(s);
      if (h && !this.human(target) && !target.goalie) { h.p = target; h.gm = null; }
    }
    shoot(s, p, power, aim, label) {
      const t = s.team, gx = t.oppGoal + t.dir * 8;
      const ty = WD / 2 + aim * (GW - 8) + rand(-1, 1) * (1 - power) * 30;
      const a = Math.atan2(ty - p.y, gx - p.x);
      const sp = (500 + power * 800) * s.B.shot;
      this.release(s, p, Math.cos(a) * sp, Math.sin(a) * sp, power > 0.6 ? rand(30, 120) : rand(0, 40), true);
      t.shots++;
      Sound.noiseHit(0.08, 2000 + power * 2000, 0.3 + power * 0.4); Sound.tone(160, 'sine', 0.3, 0.1, 60);
      if (label) this.banner.show(label, '#ffe25c', 0.9, 54);
      if (power > 0.8) this.shake.add(3, 0.15);
    }
    pickMate(s, dx, dy) {
      let best = null, bs = -1e9;
      for (const m of s.team.onIce()) {
        if (m === s || m.down > 0) continue;
        const ex = m.x - s.x, ey = m.y - s.y, d = Math.hypot(ex, ey);
        if (d < 40) continue;
        let sc = (dx || dy) ? (ex * dx + ey * dy) / d * 300 - d * 0.2 : ex * s.team.dir * 0.5 - d * 0.3;
        if (m.goalie) sc -= 400;
        for (const o of this.teams[1 - s.team.side].onIce()) {
          const tt = clamp(((o.x - s.x) * ex + (o.y - s.y) * ey) / (d * d), 0, 1);
          if (dist(s.x + ex * tt, s.y + ey * tt, o.x, o.y) < 28) sc -= 150;
        }
        if (sc > bs) { bs = sc; best = m; }
      }
      return best;
    }
    puckOf(s) { return this.pucks.find((p) => p.owner === s); }
    knock(s, by, force) {
      if (s.down > 0 || s.deke > 0) return;
      s.down = 0.9 + force * 0.4; s.wind = 0; s.hold = 0;
      const a = Math.atan2(s.y - by.y, s.x - by.x);
      s.vx = Math.cos(a) * 200 * force; s.vy = Math.sin(a) * 200 * force;
      const p = this.puckOf(s);
      if (p) { p.owner = null; p.vx = s.vx * 1.4 + rand(-80, 80); p.vy = s.vy * 1.4 + rand(-80, 80); p.kickT = 0.2; p.shooter = s; }
      Sound.thud(); Sound.ooh();
      this.shake.add(4 + force * 4, 0.2);
      this.parts.burst(s.x, this.wy(s.y, 10), 14, ['#fff', '#cdf'], 150, 0.5, 4);
      const h = this.human(s); if (h) this.env.rumble(h.pidx, 0.8, 0.6, 220);
      // grudges lead to fights
      if (this.opts.fights === 'On' && by.team && !s.goalie && !by.goalie && this.state === 'play') {
        s.angry += force; by.angry += 0.3;
        if (s.angry > 2.2 && Math.random() < 0.6) this.startFight(s, by);
      }
    }
    startFight(a, b) {
      a.angry = b.angry = 0;
      this.fight = { a: { s: a, hp: 100, block: false, punch: 0, cd: 0, hurt: 0 }, b: { s: b, hp: 100, block: false, punch: 0, cd: 0, hurt: 0 }, t: 0 };
      this.state = 'fight';
      for (const p of this.pucks) p.owner = null;
      this.banner.show('FIGHT!', '#ff4040', 1.2, 100);
      Sound.cheer(); Sound.bell(1);
    }

    // ---------------- update ----------------
    update(dt) {
      this.parts.update(dt); this.shake.update(dt); this.banner.update(dt);
      if (!this.crowd && Sound.ok()) this.crowd = Sound.loop('crowd');
      if (this.crowd) this.crowd.set(700, this.state === 'fight' ? 0.25 : 0.09);
      this.stateT -= dt;
      for (const t of this.teams) for (const s of t.sk) if (s.boxT > 0 && this.state === 'play') { s.boxT -= dt; if (s.boxT <= 0) { s.x = L / 2; s.y = 20; s.vx = 0; s.vy = 60; this.banner.show(`${t.def.short} back to full strength`, t.def.a, 1, 34); } }
      switch (this.state) {
        case 'intro': if (this.stateT <= 0) this.state = 'faceoff'; this.cam(dt); return;
        case 'goal': this.celebrate(dt); if (this.stateT <= 0) { if (this.ot) { this.endGame(); return; } this.faceoff(L / 2, WD / 2); } this.cam(dt); return;
        case 'intermission': if (this.stateT <= 0) { this.period++; for (const t of this.teams) t.dir = -t.dir; this.faceoff(L / 2, WD / 2); Sound.whistle(1); } return;
        case 'fight': this.updFight(dt); return;
        case 'over': return;
        case 'faceoff': if (this.stateT <= 0) { this.state = 'play'; Sound.whistle(1); } this.cam(dt); return;
      }
      this.clock += dt;
      if (this.clock >= this.periodLen && !this.ot) {
        const tied = this.teams[0].score === this.teams[1].score;
        if (this.period < 3) { this.state = 'intermission'; this.stateT = 2.5; this.clock = 0; this.banner.show(`END OF PERIOD ${this.period}`, '#fff', 2.5, 70); Sound.whistle(2, true); return; }
        if (tied && this.opts.ot === 'Sudden death') { this.ot = true; this.banner.show('OVERTIME: NEXT GOAL WINS', '#ffe25c', 2.5, 50); Sound.whistle(1); }
        else { this.endGame(); return; }
      }
      this.mayhem(dt);
      this.switching();
      for (const s of this.all()) this.updSkater(s, dt);
      this.collide();
      for (const p of this.pucks) this.updPuck(p, dt);
      this.cam(dt);
    }
    cam(dt) {
      let tx = 0, n = 0;
      for (const p of this.pucks) { tx += p.x; n++; }
      tx /= n || 1;
      this.camX = lerp(this.camX, clamp(tx - W / 2, -40, L - W + 40), Math.min(1, dt * 4));
    }
    switching() {
      const p0 = this.pucks[0];
      for (const t of this.teams) for (const h of t.humans) {
        const c = h.dev.ctl;
        // ----- the goalie -----
        const gk = t.sk[0], gp = this.puckOf(gk);
        if (h.p === gk) {
          if (gp) { if (h.gm === 'shot') h.gm = 'auto'; continue; } // keep it while it holds the puck
          const th = this.gThreat(gk);
          h.gT = th ? 0 : (h.gT || 0) + 1 / 60;
          const manual = c.pressed.L1 || c.pressed.L2 || c.pressed.A;
          if (manual || h.gm === 'auto' || (h.gm === 'shot' && h.gT > 0.3)) { this.toSkater(h, t, h.gm === 'shot' ? h.prev : null); if (manual) Sound.blip(); }
          continue;
        }
        if (!t.humans.some((o) => o !== h && o.p === gk)) {
          const duty = this.gDuty(t) === h;
          if (duty && gp && gk.down <= 0) { this.toGoalie(h, gk, 'auto'); continue; }
          if (duty && this.gShotComing(gk)) { this.toGoalie(h, gk, 'shot'); continue; }
          if (c.pressed.L2) { this.toGoalie(h, gk, 'manual'); Sound.blip(); continue; }
        }
        const carrier = this.pucks.find((p) => p.owner && p.owner.team === t);
        if (carrier && !this.human(carrier.owner) && !carrier.owner.goalie) { h.p = carrier.owner; continue; }
        const man = c.pressed.L1 || (!carrier && c.pressed.A);
        let target = this.pucks.reduce((a, p) => (!a || dist(h.p.x, h.p.y, p.x, p.y) < dist(h.p.x, h.p.y, a.x, a.y) ? p : a), null) || p0;
        if (man || (!carrier && dist(h.p.x, h.p.y, target.x, target.y) > 300)) {
          let best = null, bd = 1e9;
          for (const s of t.onIce()) {
            if (s.goalie || (man && s === h.p) || t.humans.some((o) => o !== h && o.p === s)) continue;
            const d = dist(s.x, s.y, target.x, target.y);
            if (d < bd) { bd = d; best = s; }
          }
          if (best && (man || bd < dist(h.p.x, h.p.y, target.x, target.y) - 120)) { h.p = best; if (man) Sound.blip(); }
        }
      }
    }
    // Human control of the goalie: taken automatically when it has the puck or a
    // shot comes in (then handed back), or by hand with L2.
    toGoalie(h, gk, mode) {
      h.prev = h.p; h.p = gk; h.gm = mode; h.gT = 0;
      // a stick still held from skating must not drag the goalie off its angle
      const c = h.dev.ctl, m = Math.hypot(c.mx, c.my);
      h.latch = m > 0.3 ? { x: c.mx / m, y: c.my / m } : null;
    }
    toSkater(h, t, prefer, x, y) {
      const free = (s) => s && !s.goalie && s.boxT <= 0 && !t.humans.some((o) => o !== h && o.p === s);
      if (x === undefined) { const p = this.pucks.reduce((a, q) => (!a || dist(t.ownGoal, WD / 2, q.x, q.y) < dist(t.ownGoal, WD / 2, a.x, a.y) ? q : a), null); x = p.x; y = p.y; }
      let best = free(prefer) && prefer.down <= 0 ? prefer : null, bd = 1e9;
      if (!best) for (const s of t.onIce()) { const d = dist(s.x, s.y, x, y); if (free(s) && d < bd) { bd = d; best = s; } }
      if (best) { h.p = best; h.gm = null; }
    }
    // the human who looks after the goalie: the one whose player is nearest our net
    gDuty(t) {
      let best = null, bd = 1e9;
      for (const h of t.humans) { const d = h.p ? dist(h.p.x, h.p.y, t.ownGoal, WD / 2) : 0; if (d < bd) { bd = d; best = h; } }
      return best;
    }
    gShotComing(gk) {
      const th = this.gThreat(gk);
      if (!th || !th.p.shot || th.p.swT === gk.team || th.tg < 0.15) return false;
      th.p.swT = gk.team;
      return true;
    }
    updSkater(s, dt) {
      const t = s.team;
      s.cd -= dt; s.deke = Math.max(0, s.deke - dt); s.angry = Math.max(0, s.angry - dt * 0.1);
      s.boost = Math.min(1, s.boost + dt * 0.15);
      if (s.down > 0) { s.down -= dt; s.dive = s.rec = s.fly = 0; this.glide(s, dt, 0.97); return; }
      if (s.goalie) { this.updGoalie(s, dt); return; }
      if (s.check > 0) {
        s.check -= dt; this.glide(s, dt, 0.995);
        for (const o of this.teams[1 - t.side].onIce()) {
          if (o.down > 0 || dist(o.x, o.y, s.x, s.y) > 26 * (s.B.size + o.B.size) / 2) continue;
          const sp = Math.hypot(s.vx, s.vy);
          const force = sp / 260 * s.mass / o.mass;
          if (o.goalie) continue; // goalies can't be checked
          if (force > 0.6) this.knock(o, s, Math.min(1.5, force));
          else { o.vx += s.vx * 0.4; o.vy += s.vy * 0.4; const p = this.puckOf(o); if (p && Math.random() < 0.5) { p.owner = null; p.vx = s.vx; p.vy = s.vy; p.kickT = 0.15; Sound.thud(); } }
          s.check = 0; s.vx *= 0.4; s.vy *= 0.4;
          break;
        }
        return;
      }
      const h = this.human(s);
      let mx = 0, my = 0, burst = false;
      if (h) {
        const c = h.dev.ctl; mx = c.mx; my = c.my; burst = c.held.R1 || c.held.R2;
        this.humanAct(s, h, c, dt);
      } else { const m = this.ai(s, dt); mx = m.x; my = m.y; burst = m.burst; }
      const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
      let top = s.B.spd;
      if (burst && s.boost > 0.05 && ml > 0.3) { top *= 1.3; s.boost = Math.max(0, s.boost - dt * 0.5); }
      if (s.wind > 0) top *= 0.45;
      if (this.puckOf(s)) top *= 0.93;
      // ice: accelerate toward the stick direction, glide otherwise
      const acc = s.B.acc;
      const tvx = mx * top, tvy = my * top;
      const dvx = tvx - s.vx, dvy = tvy - s.vy, dl = Math.hypot(dvx, dvy);
      if (ml > 0.1 && dl > 0) { const k = Math.min(dl, acc * dt); s.vx += dvx / dl * k; s.vy += dvy / dl * k; }
      else { s.vx *= 1 - 1.2 * dt; s.vy *= 1 - 1.2 * dt; }
      if (ml > 0.2) { s.fx = mx / ml; s.fy = my / ml; }
      this.glide(s, dt, 1);
      // puck pickup
      for (const p of this.pucks) {
        if (p.owner || p.z > 14 || (p.shooter === s && p.kickT > 0) || s.cd > 0) continue;
        const reach = 20 * s.B.size;
        if (dist(s.x + s.fx * 10, s.y + s.fy * 10, p.x, p.y) < reach) {
          const sp = Math.hypot(p.vx, p.vy);
          if (sp > 950 && Math.random() < 0.7) { p.vx *= 0.5; p.vy *= 0.5; continue; }
          if (this.puckOf(s)) continue;
          p.owner = s; p.last = t; p.shot = false; p.passTo = null;
          if (h) h.p = s;
        }
      }
      const p = this.puckOf(s);
      if (p) {
        const off = 18 * s.B.size;
        p.x = lerp(p.x, s.x + s.fx * off, Math.min(1, dt * 20)); p.y = lerp(p.y, s.y + s.fy * off + 3, Math.min(1, dt * 20));
        p.vx = s.vx; p.vy = s.vy; p.z = 0;
      }
    }
    glide(s, dt, damp) {
      s.vx *= damp; s.vy *= damp;
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.anim += Math.hypot(s.vx, s.vy) * dt * 0.05;
      const hit = rinkClamp(s, 16);
      if (hit) { const vn = s.vx * hit.nx + s.vy * hit.ny; if (vn < 0) { s.vx -= hit.nx * vn * 1.4; s.vy -= hit.ny * vn * 1.4; if (vn < -200) { Sound.thud(); if (s.check > 0 || vn < -300) s.down = Math.max(s.down, 0.5); } } }
      // nets are solid
      for (const t of this.teams) this.netPush(s, t.ownGoal, t.dir, s.goalie && t === s.team ? 10 : 18);
    }
    netPush(o, gx, dir, r) {
      // the net occupies x in [gx - dir*GD, gx], y in [WD/2-GW, WD/2+GW]
      const x0 = Math.min(gx, gx - dir * GD), x1 = Math.max(gx, gx - dir * GD), y0 = WD / 2 - GW - 4, y1 = WD / 2 + GW + 4;
      const cx = clamp(o.x, x0, x1), cy = clamp(o.y, y0, y1);
      const dx = o.x - cx, dy = o.y - cy, d = Math.hypot(dx, dy);
      if (d < r && d > 0) { o.x = cx + dx / d * r; o.y = cy + dy / d * r; const vn = o.vx * dx / d + o.vy * dy / d; if (vn < 0) { o.vx -= dx / d * vn * 1.5; o.vy -= dy / d * vn * 1.5; } return true; }
      if (d === 0) { o.x = dir > 0 ? x0 - r : x1 + r; }
      return false;
    }
    humanAct(s, h, c, dt) {
      const p = this.puckOf(s), t = s.team;
      if (p) {
        if (c.held.X) { s.wind = Math.min(1, s.wind + dt * 1.5); }
        if (c.released.X && s.wind > 0) { const pw = s.wind; s.wind = 0; this.shoot(s, p, 0.25 + pw * 0.75, clamp(c.my * 1.2, -1, 1), pw > 0.9 ? 'SLAPSHOT!' : null); return; }
        if (c.pressed.A) { const m = this.pickMate(s, c.mx, c.my); if (m) this.pass(s, p, m); return; }
        if ((c.pressed.B || c.pressed.Y) && s.cd <= 0) { s.deke = 0.45; s.cd = 0.6; const a = Math.atan2(s.fy, s.fx) + (Math.random() < 0.5 ? 1 : -1) * 1.2; s.vx += Math.cos(a) * 140; s.vy += Math.sin(a) * 140; Sound.whoosh(); this.banner.show('DEKE!', '#9ff', 0.5, 36); return; }
      } else {
        s.wind = 0;
        // one-timer: shoot a pass that is arriving
        if (c.pressed.X) {
          const inc = this.pucks.find((q) => !q.owner && q.last === t && dist(q.x, q.y, s.x, s.y) < 55);
          if (inc && s.cd <= 0) { this.shoot(s, inc, 1, clamp(c.my * 1.2, -1, 1), 'ONE-TIMER!'); Sound.zap(); return; }
          if (s.cd <= 0) { s.check = 0.25; const a = Math.atan2(s.fy, s.fx); s.vx = Math.cos(a) * 330; s.vy = Math.sin(a) * 330; s.cd = 0.8; Sound.whoosh(); }
        }
        if (c.pressed.B && s.cd <= 0) { s.check = 0.25; const a = Math.atan2(s.fy, s.fx); s.vx = Math.cos(a) * 330 + s.vx * 0.2; s.vy = Math.sin(a) * 330 + s.vy * 0.2; s.cd = 0.7; Sound.whoosh(); }
      }
    }
    // ---------------- goalies ----------------
    // Every goalie plays the angle by itself; a human only nudges it with the
    // stick, dives with ○, and picks where the puck goes once it is covered.
    gSkill(t) { return t.humans.length ? 0.85 : this.lvl; }
    gPuck(s) {
      const gx = s.team.ownGoal;
      let best = this.pucks[0], bd = 1e9;
      for (const q of this.pucks) { const d = dist(q.x, q.y, gx, WD / 2); if (d < bd) { bd = d; best = q; } }
      return best;
    }
    // Where to stand: on the arc between the puck and the middle of the net,
    // further out (cutting the angle) when the puck is far away
    gSpot(s, px, py) {
      const t = s.team, gx = t.ownGoal, dir = t.dir;
      const ex = (px - gx) * dir, ey = py - WD / 2;
      if (ex < 4) return { x: gx + dir * 10, y: WD / 2 + (ey < 0 ? -1 : 1) * Math.min(GW - 14, Math.abs(ey)) }; // hug the post
      const a = clamp(Math.atan2(ey, ex), -1.3, 1.3), r = clamp(16 + (Math.hypot(ex, ey) - 60) * 0.05, 16, 34);
      return { x: gx + dir * Math.cos(a) * r, y: WD / 2 + Math.sin(a) * r };
    }
    // An opposing puck heading at our net: when it arrives and where its line passes the goalie
    gThreat(s) {
      const t = s.team, dir = t.dir, gx = t.ownGoal;
      let best = null;
      for (const p of this.pucks) {
        if (p.owner || p.last === t || p.drop > 0) continue;
        const sp = Math.hypot(p.vx, p.vy);
        if (sp < 250 || p.vx * dir > -80) continue;
        const tg = (gx - p.x) / p.vx;
        const yy = p.y + p.vy * tg - WD / 2;
        if (tg <= 0 || tg > 1.3 || Math.abs(yy) > GW + 26) continue;
        const u = ((s.x - p.x) * p.vx + (s.y - p.y) * p.vy) / (sp * sp);
        if (u <= 0) continue;
        if (!best || tg < best.tg) best = { p, tg, u, on: Math.abs(yy) < GW - 4, a: Math.atan2(p.vy, p.vx), cx: p.x + p.vx * u, cy: p.y + p.vy * u };
      }
      return best;
    }
    gDive(s, dx, dy) {
      const l = Math.hypot(dx, dy) || 1;
      s.dvx = dx / l; s.dvy = dy / l; s.dive = 0.35; s.dcd = 1.1; s.fly = 0;
      s.vx = s.dvx * 300; s.vy = s.dvy * 300;
      Sound.whoosh();
    }
    gGain(s, p) {
      p.owner = s; p.shot = false; p.passTo = null; p.last = s.team; p.vx = p.vy = p.vz = 0; p.z = 0;
      s.hold = s.team.humans.length ? GK_HOLD : rand(0.5, 0.9);
      s.dive = s.fly = 0; s.aimX = s.team.dir; s.aimY = 0; s.aimT = 0;
    }
    updGoalie(s, dt) {
      const t = s.team, dir = t.dir, gx = t.ownGoal, q = this.gSkill(t);
      const h = this.human(s), c = h ? h.dev.ctl : null;
      s.dcd = Math.max(0, (s.dcd || 0) - dt); s.wind = 0;
      // flat out on the ice after a dive, then getting back up
      if (s.dive > 0) { s.dive -= dt; if (s.dive <= 0) s.rec = 0.3; this.glide(s, dt, 0.93); return; }
      if (s.rec > 0) { s.rec -= dt; this.glide(s, dt, 0.82); return; }
      if (s.fly > 0) s.fly -= dt;
      const own = this.puckOf(s);
      if (own) { this.gHold(s, own, h, c, dt); return; }
      const p = this.gPuck(s);
      // read the play with a little lag, so quick passes across the crease beat it;
      // once a shot is on its way the goalie is set and only reacts to the shot
      const th = this.gThreat(s);
      const k = Math.min(1, dt * (6 + 8 * q));
      if (s.px === undefined) { s.px = p.x; s.py = p.y; }
      if (!th) { s.px = lerp(s.px, p.x, k); s.py = lerp(s.py, p.y, k); }
      const spot = this.gSpot(s, s.px, s.py);
      let tx = spot.x, ty = spot.y, spd = 170 + 110 * q;
      // a shot: after a short reaction, shuffle across onto its line
      if (th) {
        if (s.thP !== th.p || Math.abs(angDiff(s.thA, th.a)) > 0.12) { s.thP = th.p; s.thA = th.a; s.react = 0.24 - 0.1 * q; s.roll = false; }
        s.react -= dt;
        if (s.react <= 0) {
          tx = th.cx; ty = th.cy; spd *= 0.3; // a quick shuffle, not a full slide
          const need = dist(s.x, s.y, th.cx, th.cy);
          if (!h && !s.roll && th.on && s.dcd <= 0 && need > GK_REACH - 4 && need < 80 && th.u > 0.04 && need / spd > th.u) {
            s.roll = true;
            if (Math.random() < 0.1 + 0.25 * q) { this.gDive(s, th.cx - s.x, th.cy - s.y); return; }
          }
        }
      } else s.thP = null;
      if (h) {
        // the stick nudges (or, held, overrides) the automatic position
        let mx = c.mx, my = c.my, m = Math.hypot(mx, my);
        if (h.latch) { if (m < 0.3 || (mx * h.latch.x + my * h.latch.y) / m < 0.7) h.latch = null; else m = 0; }
        if (m > 0.25) { const n = (m - 0.25) / 0.75 * 75 / m; tx += mx * n; ty += my * n; spd = Math.max(spd, 290); }
        if (c.pressed.B && s.dcd <= 0) {
          if (m > 0.35) { this.gDive(s, mx, my); return; }
          s.fly = 0.6; s.dcd = 0.7; Sound.thud(); // butterfly
        }
      }
      // stay around the crease (a human may roam a bit further)
      const far = h ? 170 : 90, wide = h ? 130 : 80;
      tx = gx + dir * clamp((tx - gx) * dir, 8, far); ty = clamp(ty, WD / 2 - wide, WD / 2 + wide);
      if (s.fly > 0) spd *= 0.45;
      // snappy moves that settle on the spot instead of sliding past it
      let vx = (tx - s.x) * 9, vy = (ty - s.y) * 9;
      const vl = Math.hypot(vx, vy); if (vl > spd) { vx *= spd / vl; vy *= spd / vl; }
      const ax = vx - s.vx, ay = vy - s.vy, al = Math.hypot(ax, ay), acc = 2600 * dt;
      if (al > acc) { s.vx += ax / al * acc; s.vy += ay / al * acc; } else { s.vx = vx; s.vy = vy; }
      const fx = p.x - s.x, fy = p.y - s.y, fl = Math.hypot(fx, fy);
      if (fl > 1) { s.fx = fx / fl; s.fy = fy / fl; }
      this.glide(s, dt, 1);
      // cover a loose puck in reach
      if (s.cd > 0) return;
      for (const pk of this.pucks) {
        if (pk.owner || pk.z > 14 || pk.drop > 0 || (pk.shooter === s && pk.kickT > 0)) continue;
        if (Math.hypot(pk.vx, pk.vy) > (pk.last === t ? 650 : 200) || dist(s.x, s.y, pk.x, pk.y) > 30) continue;
        this.gGain(s, pk);
        if (h) h.gm = h.gm || 'auto';
        break;
      }
    }
    // Holding the puck: a human aims with the stick, ✕ passes, □ clears; the CPU
    // (or the hold timer running out) passes to the most open teammate.
    gHold(s, p, h, c, dt) {
      const t = s.team, dir = t.dir;
      s.hold -= dt;
      this.glide(s, dt, 0.85);
      if (!h && s.hold > 0.9) s.hold = 0.9;
      let ax = s.aimX === undefined ? dir : s.aimX, ay = s.aimY || 0;
      if (h) {
        // aim with the stick; a just-released stick keeps its aim for a moment
        const m = Math.hypot(c.mx, c.my);
        s.aimT = (s.aimT || 0) - dt;
        if (m > 0.3) { ax = c.mx / m; ay = c.my / m; s.aimT = 0.25; } else if (s.aimT <= 0) { ax = dir; ay = 0; }
        // never back into our own net: aiming backwards becomes a pass along the goal line
        if (ax * dir < 0) { if (Math.abs(ay) > 0.2) { ax = 0; ay = sign(ay); } else { ax = dir; ay = 0; } }
        s.aimX = ax; s.aimY = ay;
      }
      s.fx = ax; s.fy = ay;
      p.x = s.x + ax * 16; p.y = s.y + ay * 16 + 3; p.vx = p.vy = 0; p.z = 0;
      if (h) {
        s.aimMate = this.gConeMate(s, ax, ay);
        if (c.pressed.A) { this.gPassDir(s, p, h, ax, ay, s.aimMate); return; }
        if (c.pressed.X) { this.gClear(s, p, h, ax, ay); return; }
      }
      if (s.hold > 0) return;
      const b = this.gBest(s);
      if (b && (b.lane > 28 || s.hold < -1.2 || h)) { this.pass(s, p, b.m); if (h && !this.human(b.m)) { h.p = b.m; h.gm = null; } return; }
      if (s.hold < -1.2 || h) {
        // nobody open: fire it up the boards on the emptier side
        let up = 0, dn = 0;
        for (const o of this.teams[1 - t.side].onIce()) { if (o.y < WD / 2) up++; else dn++; }
        this.gClear(s, p, h, dir * 0.83, (up < dn ? -1 : 1) * 0.56);
      }
    }
    // Pass options from the goalie: lane = room in the passing lane, space = room around the receiver
    gLanes(s) {
      const t = s.team, opp = this.teams[1 - t.side].onIce(), res = [];
      for (const m of t.onIce()) {
        if (m === s || m.goalie || m.down > 0) continue;
        const tx = m.x + m.vx * 0.3, ty = m.y + m.vy * 0.3, ex = tx - s.x, ey = ty - s.y, d = Math.hypot(ex, ey);
        if (d < 50) continue;
        let lane = 999, space = 999;
        for (const o of opp) {
          const u = clamp(((o.x - s.x) * ex + (o.y - s.y) * ey) / (d * d), 0, 1);
          lane = Math.min(lane, dist(s.x + ex * u, s.y + ey * u, o.x, o.y));
          space = Math.min(space, dist(o.x, o.y, tx, ty));
        }
        res.push({ m, d, ux: ex / d, uy: ey / d, lane, sc: Math.min(lane, 90) * 2 + Math.min(space, 160) + (m.x - s.x) * t.dir * 0.25 - Math.max(0, d - 450) * 0.5 });
      }
      return res;
    }
    gBest(s) { let b = null; for (const o of this.gLanes(s)) if (!b || o.sc > b.sc) b = o; return b; }
    // aim assist: the teammate inside a ~35° cone around the stick direction
    gConeMate(s, ax, ay) {
      let b = null, bs = -1e9;
      for (const o of this.gLanes(s)) {
        const cs = o.ux * ax + o.uy * ay;
        if (cs < 0.82) continue;
        const sc = cs * 400 - o.d * 0.25 + Math.min(o.lane, 60);
        if (sc > bs) { bs = sc; b = o.m; }
      }
      return b;
    }
    gPassDir(s, p, h, ax, ay, m) {
      if (m) { this.pass(s, p, m); if (!this.human(m)) { h.p = m; h.gm = null; } return; }
      // nobody that way: put it into open ice for the nearest teammate to skate onto
      const tx = clamp(s.x + ax * 320, 60, L - 60), ty = clamp(s.y + ay * 320, 40, WD - 40);
      this.release(s, p, ax * 600, ay * 600, 0, false);
      Sound.tone(500, 'triangle', 0.15, 0.06);
      this.toSkater(h, s.team, null, tx, ty);
    }
    gClear(s, p, h, ax, ay) {
      const dir = s.team.dir;
      if (ax * dir < 0.35) { ax = dir * 0.35; ay = (ay < 0 ? -1 : 1) * 0.94; }
      const l = Math.hypot(ax, ay); ax /= l; ay /= l;
      this.release(s, p, ax * 1100, ay * 1100, 170, false);
      Sound.noiseHit(0.08, 3000, 0.4); Sound.whoosh();
      if (h) this.toSkater(h, s.team, null, s.x + ax * 520, s.y + ay * 520);
    }
    // Swept puck-vs-goalie test along this tick's whole puck path (no tunnelling).
    // A shot through the body/pads is all but always stopped, the glove/blocker
    // zone usually, a full stretch sometimes.
    gBlock(p, x0, y0) {
      const mx = p.x - x0, my = p.y - y0, l2 = mx * mx + my * my;
      if (l2 < 1 || p.z > 42) return false;
      const sp = Math.hypot(p.vx, p.vy);
      if (sp < 200) return false;
      for (const t of this.teams) {
        const s = t.sk[0];
        if (s.boxT > 0 || s.down > 0 || p.last === t || p.vx * t.dir > 0) continue;
        // its shape: the body, stretched out along a dive
        const ext = s.dive > 0 || s.rec > 0 ? 26 : 0;
        let best = 1e9, bu = 0;
        for (let k = 0; k <= (ext ? 2 : 0); k++) {
          const cx = s.x + (s.dvx || 0) * ext * k / 2, cy = s.y + (s.dvy || 0) * ext * k / 2;
          const u = ((cx - x0) * mx + (cy - y0) * my) / l2;
          if (u < 0 || u >= 1) continue;
          const d = Math.hypot(x0 + mx * u - cx, y0 + my * u - cy);
          if (d < best) { best = d; bu = u; }
        }
        if (best > GK_REACH) continue;
        const q = this.gSkill(t), slap = sp > 1150, body = GK_BODY + (s.fly > 0 ? 5 : 0) + (ext ? 2 : 0);
        let P;
        if (!p.shot) P = best < body + 4 ? 1 : 0; // passes and dump-ins: only the body stops them
        else if (best <= body) P = ext ? 0.96 : slap ? 0.985 : 0.995;
        else if (best <= GK_GLOVE) P = (ext ? 0.75 : 0.93 + 0.05 * q) - Math.max(0, sp - 1000) / 8000;
        else P = 0.15 + 0.35 * q - Math.max(0, sp - 700) / 2500;
        if (Math.random() >= P) continue;
        this.gSave(s, p, x0 + mx * bu, y0 + my * bu, sp, best, slap);
        return true;
      }
      return false;
    }
    gSave(s, p, hx, hy, sp, d, slap) {
      const t = s.team, q = this.gSkill(t), wasShot = p.shot;
      p.x = hx - p.vx / sp * 3; p.y = hy - p.vy / sp * 3;
      p.shot = false; p.last = t; p.passTo = null;
      const catchP = s.dive > 0 || s.rec > 0 ? 0.45 : slap ? 0.45 + 0.25 * q : 0.7 + 0.25 * q;
      if (d <= GK_GLOVE && !this.puckOf(s) && Math.random() < catchP) { this.gGain(s, p); Sound.thud(); }
      else {
        // controlled rebound, mostly out to the side; now and then into the slot
        const side = Math.abs(hy - s.y) > 4 ? sign(hy - s.y) : (Math.random() < 0.5 ? -1 : 1);
        const a = Math.random() < 0.08 + 0.2 * (1 - q) ? rand(0.1, 0.45) : rand(0.7, 1.3), rs = clamp(sp * 0.3, 220, 420);
        p.vx = t.dir * Math.cos(a) * rs; p.vy = side * Math.sin(a) * rs; p.vz = rand(20, 90);
        p.shooter = s; p.kickT = 0.35;
        Sound.punch(0.5);
      }
      if (wasShot) { t.saves = (t.saves || 0) + 1; this.banner.show('SAVE!', '#fff', 0.6, 40); }
      this.parts.burst(p.x, this.wy(p.y, 6), 10, '#dff', 100, 0.4, 3);
    }
    ai(s, dt) {
      const t = s.team, opp = this.teams[1 - t.side];
      const lvl = t.humans.length ? 0.8 : this.lvl;
      const out = { x: 0, y: 0, burst: false };
      const go = (x, y) => { const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy); if (d > 8) { const k = Math.min(1, d / 50); out.x = dx / d * k; out.y = dy / d * k; } return d; };
      const own = this.puckOf(s);
      if (own) {
        const gx = t.oppGoal, gy = WD / 2;
        const dG = Math.abs(gx - s.x);
        let near = 1e9; for (const o of opp.onIce()) near = Math.min(near, dist(o.x, o.y, s.x, s.y));
        s.ait = (s.ait || 0) - dt;
        if (s.wind > 0) { s.wind += dt * 1.5; if (s.wind > s.windTo) { const w = s.wind; s.wind = 0; this.shoot(s, own, Math.min(1, 0.3 + w * 0.7), this.cpuAim(s, lvl), w > 0.9 ? 'SLAPSHOT!' : null); } return out; }
        const inFront = (s.x - gx) * t.dir < -20;
        if (dG < 420 && inFront && Math.abs(s.y - gy) < 200 && (s.ait <= 0 || near < 60)) {
          const dn = dist(s.x, s.y, gx, gy);
          // a teammate in a better spot: feed it across for a one-timer
          if (dn > 200 && near > 50 && Math.random() < 0.2 + 0.25 * lvl) { const m = this.slotMate(s, dn); if (m) { this.pass(s, own, m); return out; } }
          if (dn < 240 || near < 50 || Math.random() < 0.25) {
            if (near > 110 && Math.random() < 0.5) { s.wind = 0.01; s.windTo = rand(0.4, 1); }
            else this.shoot(s, own, rand(0.4, 0.8), this.cpuAim(s, lvl));
            return out;
          }
          s.ait = rand(0.25, 0.6); // not a good look yet: keep driving in
        }
        if (near < 60 && s.ait <= 0 && Math.random() < 0.06 + 0.06 * lvl) { const m = this.pickMate(s, t.dir, 0); if (m) { this.pass(s, own, m); return out; } }
        if (near < 45 && s.cd <= 0 && Math.random() < 0.03 * lvl) { s.deke = 0.45; s.cd = 0.8; s.vy += rand(-1, 1) * 160; }
        let ax = gx - t.dir * 60 - s.x, ay = gy - s.y;
        if (!inFront) ay = (s.y < gy ? -1 : 1) * 200; // go around the net
        const l = Math.hypot(ax, ay); ax /= l; ay /= l;
        for (const o of opp.onIce()) { const d = dist(o.x, o.y, s.x, s.y); if (d < 100 && (o.x - s.x) * t.dir > 0) ay += (s.y - o.y) / d * 1.3; }
        out.x = ax; out.y = ay; out.burst = dG > 500;
        if (s.ait <= 0) s.ait = rand(0.4, 1);
        return out;
      }
      const loose = this.pucks.filter((p) => !p.owner || (p.owner.team !== t && !p.owner.goalie));
      // chaser
      let chaser = null, cd = 1e9, cp = null;
      for (const q of t.onIce()) {
        if (q.goalie || this.human(q) || q.down > 0) continue;
        for (const p of loose) { const d = dist(q.x, q.y, p.x, p.y); if (d < cd) { cd = d; chaser = q; cp = p; } }
      }
      if (chaser === s && cp) {
        const tx = cp.x + cp.vx * 0.25, ty = cp.y + cp.vy * 0.25;
        const d = go(tx, ty); out.burst = d > 100;
        if (cp.owner && s.cd <= 0) {
          const dc = dist(s.x, s.y, cp.owner.x, cp.owner.y);
          if (dc < 70 && Math.random() < 0.05 * lvl + 0.01) { s.check = 0.25; const a = Math.atan2(cp.owner.y - s.y, cp.owner.x - s.x); s.vx = Math.cos(a) * 330; s.vy = Math.sin(a) * 330; s.cd = 1 - lvl * 0.4; }
        }
        // one-timer on a pass arriving
        if (!cp.owner && cp.last === t && cd < 45 && Math.abs(t.oppGoal - s.x) < 450 && s.cd <= 0 && Math.random() < 0.4) this.shoot(s, cp, 1, this.cpuAim(s, lvl), 'ONE-TIMER!');
        return out;
      }
      // positions
      const attacking = this.pucks.some((p) => p.owner && p.owner.team === t);
      const ref = this.pucks[0];
      const prog = clamp(((ref.x - t.ownGoal) * t.dir) / (L - 2 * GOAL_X), 0, 1);
      const lane = [0, 0.25, 0.75, 0.4, 0.6][s.i] * WD;
      const depth = [0, 0.25, 0.25, 0.55, 0.6][s.i] + (attacking ? 0.2 : -0.05);
      const fx = clamp(depth + (prog - 0.5) * 0.55, 0.05, 0.92);
      go(t.ownGoal + t.dir * fx * (L - 2 * GOAL_X), lerp(lane, ref.y, 0.25));
      return out;
    }
    // CPU shooters pick the side of the net the goalie is not covering (or the far side)
    cpuAim(s, lvl) {
      if (Math.random() > 0.15 + 0.3 * lvl) return rand(-1, 1);
      const g = this.teams[1 - s.team.side].sk[0], off = g.y - WD / 2;
      const side = Math.abs(off) > 4 ? -sign(off) : (s.y < WD / 2 ? 1 : -1);
      return side * rand(0.7, 1);
    }
    // an open teammate closer to the net than the puck carrier
    slotMate(s, dn) {
      const t = s.team, gx = t.oppGoal;
      for (const m of t.onIce()) {
        if (m === s || m.goalie || m.down > 0 || this.human(m)) continue;
        const dm = dist(m.x, m.y, gx, WD / 2), d = dist(s.x, s.y, m.x, m.y);
        if (dm > 330 || dm > dn - 60 || d < 80) continue;
        let open = true;
        for (const o of this.teams[1 - t.side].onIce()) {
          const u = clamp(((o.x - s.x) * (m.x - s.x) + (o.y - s.y) * (m.y - s.y)) / (d * d), 0, 1);
          if (dist(s.x + (m.x - s.x) * u, s.y + (m.y - s.y) * u, o.x, o.y) < 30) { open = false; break; }
        }
        if (open) return m;
      }
      return null;
    }
    collide() {
      const ss = this.all();
      for (let i = 0; i < ss.length; i++) for (let j = i + 1; j < ss.length; j++) {
        const a = ss[i], b = ss[j];
        const r = 15 * (a.B.size + b.B.size);
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d > 0 && d < r) {
          const nx = dx / d, ny = dy / d, push = (r - d);
          const ma = a.mass, mb = b.mass;
          a.x -= nx * push * mb / (ma + mb); a.y -= ny * push * mb / (ma + mb);
          b.x += nx * push * ma / (ma + mb); b.y += ny * push * ma / (ma + mb);
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv < 0) { const imp = -rv * 0.8; a.vx -= nx * imp * mb / (ma + mb); a.vy -= ny * imp * mb / (ma + mb); b.vx += nx * imp * ma / (ma + mb); b.vy += ny * imp * ma / (ma + mb); }
        }
      }
    }
    updPuck(p, dt) {
      p.kickT -= dt; if (p.passT) p.passT -= dt;
      if (p.drop > 0) { p.drop -= dt; p.z = Math.max(0, p.drop * 50); if (p.drop <= 0) Sound.tone(200, 'sine', 0.2, 0.05); return; }
      if (p.owner) return;
      const x0 = p.x, y0 = p.y;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 700 * dt;
      if (this.gBlock(p, x0, y0)) return;
      if (p.z < 0) { p.z = 0; p.vz = p.vz < -80 ? -p.vz * 0.3 : 0; }
      const f = p.z > 0 ? 0.999 : Math.max(0, 1 - 0.35 * dt);
      p.vx *= f; p.vy *= f;
      const hit = rinkClamp(p, 5);
      if (hit) { const vn = p.vx * hit.nx + p.vy * hit.ny; if (vn < 0) { p.vx -= hit.nx * vn * 1.75; p.vy -= hit.ny * vn * 1.75; if (vn < -150) Sound.thud(); p.shot = false; } }
      // goal check & net collision
      for (const t of this.teams) {
        const gx = t.ownGoal, dir = t.dir;
        const inside = (p.x - gx) * dir < 0 && (p.x - gx) * dir > -GD && Math.abs(p.y - WD / 2) < GW && p.z < 40;
        if (inside && !p.scored) {
          // came in through the mouth?
          const prevX = p.x - p.vx * dt;
          if ((prevX - gx) * dir >= -2) { this.goal(1 - t.side, p); return; }
        }
        const mouth = Math.abs(p.y - WD / 2) < GW - 1 && (p.x - gx) * dir > -1 && p.z < 40;
        if (!mouth && this.netPush(p, gx, dir, 5)) { p.shot = false; Sound.tone(300, 'triangle', 0.1, 0.1); }
        // posts
        for (const py of [WD / 2 - GW, WD / 2 + GW]) {
          const d = dist(p.x, p.y, gx, py);
          if (d < 7) { const nx = (p.x - gx) / d, ny = (p.y - py) / d; const vn = p.vx * nx + p.vy * ny; if (vn < 0) { p.vx -= nx * vn * 1.8; p.vy -= ny * vn * 1.8; Sound.tone(1200, 'triangle', 0.2, 0.4); Sound.ooh(); } }
        }
      }
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > 600) p.trail.push({ x: p.x, y: p.y, z: p.z, t: 0.2 });
      for (const tr of p.trail) tr.t -= dt;
      p.trail = p.trail.filter((tr) => tr.t > 0);
    }
    goal(side, p) {
      const st = this.teams[side];
      p.scored = true;
      st.score++;
      const sc = p.shooter && p.shooter.team === st ? p.shooter : null;
      this.log.push(`${st.def.short} P${this.period}${sc ? ' #' + sc.num : ''}`);
      this.state = 'goal'; this.stateT = 3; this.lastSide = side;
      this.banner.show('GOAL!', st.def.a, 2.6, 130);
      Sound.cheer(); Sound.fanfare();
      Sound.tone(110, 'sawtooth', 0.25, 1.4); // goal horn
      Sound.tone(147, 'sawtooth', 0.2, 1.4);
      this.shake.add(10, 0.6);
      for (const h of st.humans) this.env.rumble(h.pidx, 0.8, 0.8, 400);
      for (let i = 0; i < 70; i++) this.parts.add(p.x, this.wy(p.y, 0), rand(-300, 300), rand(-500, -100), rand(1, 2.5), pick([st.def.a, st.def.b, '#fff']), 6, { grav: 400 });
      p.vx *= 0.1; p.vy *= 0.1;
    }
    celebrate(dt) {
      for (const p of this.pucks) { p.vx *= 0.9; p.vy *= 0.9; }
      for (const s of this.all()) { s.vx *= 0.97; s.vy *= 0.97; s.x += s.vx * dt; s.y += s.vy * dt; rinkClamp(s, 16); if (s.team.side === this.lastSide) s.jump = Math.abs(Math.sin(this.stateT * 7 + s.i)) * 10; }
      if (this.stateT <= 0.05) for (const s of this.all()) s.jump = 0;
    }
    updFight(dt) {
      const F = this.fight;
      F.t += dt;
      for (const [me, foe] of [[F.a, F.b], [F.b, F.a]]) {
        me.cd -= dt; me.punch = Math.max(0, me.punch - dt); me.hurt = Math.max(0, me.hurt - dt);
        const h = this.human(me.s) || me.s.team.humans[0];
        let punch = false, upper = false;
        if (h) { const c = h.dev.ctl; me.block = !!(c.held.B || c.held.L1 || c.my > 0.5); punch = c.pressed.X || c.pressed.A; upper = c.pressed.Y; }
        else { me.block = Math.sin(F.t * 3 + me.s.i) > 0.6 && foe.punch <= 0; punch = Math.random() < 0.06 * (0.6 + this.lvl * 0.6); upper = Math.random() < 0.01; }
        if (me.cd <= 0 && !me.block && (punch || upper)) {
          me.cd = upper ? 0.6 : 0.22; me.punch = 0.15; me.up = upper;
          const dmg = (upper ? 15 : 6) * me.s.B.mass;
          if (foe.block && !upper) { foe.hp -= dmg * 0.15; Sound.thud(); }
          else { foe.hp -= dmg; foe.hurt = 0.2; Sound.punch(upper ? 1 : 0.5); this.shake.add(upper ? 8 : 3, 0.15); const fh = this.human(foe.s) || foe.s.team.humans[0]; if (fh) this.env.rumble(fh.pidx, 0.7, 0.7, 120); }
        }
      }
      const loser = F.a.hp <= 0 ? F.a : F.b.hp <= 0 ? F.b : null;
      if (loser || F.t > 20) {
        const L2 = loser || (F.a.hp < F.b.hp ? F.a : F.b);
        const W2 = L2 === F.a ? F.b : F.a;
        L2.s.boxT = 20; L2.s.down = 0;
        const st = L2.s.team;
        for (const h of st.humans) if (h.p === L2.s) h.p = st.onIce().find((x) => !x.goalie) || st.sk[1];
        this.banner.show(`${W2.s.team.def.short} WINS THE FIGHT — POWER PLAY!`, W2.s.team.def.a, 2, 40);
        Sound.bell(2); Sound.cheer();
        const fx = clamp(this.pucks[0].x, 300, L - 300);
        this.faceoff(fx, WD / 2);
        this.state = 'faceoff'; this.stateT = 2;
        this.fight = null;
      }
    }
    mayhem(dt) {
      if (this.opts.mayhem !== 'On') return;
      this.mayhemT -= dt;
      if (this.mayhemT <= 0) {
        this.mayhemT = rand(25, 40);
        if (Math.random() < 0.5 && !this.zam) {
          const dir = Math.random() < 0.5 ? 1 : -1;
          this.zam = { x: dir > 0 ? -100 : L + 100, y: rand(100, WD - 100), dir, t: 0 };
          this.banner.show('ICE MACHINE ON THE LOOSE!', '#ffe25c', 1.5, 44);
          Sound.tone(80, 'sawtooth', 0.15, 1.5, 60);
        } else if (this.pucks.length === 1) {
          const p = this.pucks[0];
          const q = this.newPuck(p.x, p.y); q.vx = rand(-300, 300); q.vy = rand(-300, 300); q.z = 30; q.vz = 100;
          this.pucks.push(q);
          this.banner.show('MULTI-PUCK!', '#ff40c0', 1.5, 60);
          Sound.powerup();
          this.multiT = 20;
        }
      }
      if (this.multiT) { this.multiT -= dt; if (this.multiT <= 0) { this.multiT = 0; this.pucks = [this.pucks.find((p) => p.owner) || this.pucks[0]]; } }
      const z = this.zam;
      if (z) {
        z.x += z.dir * 160 * dt; z.y += Math.sin(z.t * 0.8) * 40 * dt; z.t += dt;
        for (const s of this.all()) if (Math.abs(s.x - z.x) < 60 && Math.abs(s.y - z.y) < 34) { if (s.down <= 0) this.knock(s, { x: z.x, y: z.y }, 1.2); }
        for (const p of this.pucks) if (!p.owner && Math.abs(p.x - z.x) < 60 && Math.abs(p.y - z.y) < 34) { p.vx = z.dir * 500; p.vy = rand(-200, 200); }
        if (z.x < -200 || z.x > L + 200) this.zam = null;
      }
    }
    endGame() {
      this.state = 'over';
      Sound.whistle(3, true);
      const [a, b] = this.teams;
      const win = a.score > b.score ? a : b.score > a.score ? b : null;
      this.env.over({ title: win ? win.def.name + ' WIN!' : 'TIE GAME', color: win ? win.def.a : '#fff', lines: [`${a.def.name} ${a.score} - ${b.score} ${b.def.name}`, `Shots: ${a.shots} - ${b.shots}`].concat(this.log.length ? ['Goals: ' + this.log.join(', ')] : []) });
      Sound.cheer();
    }

    // ---------------- drawing ----------------
    wy(y, z) { return TOP + y * YS - (z || 0); }
    sx(x) { return x - this.camX + this.shake.x; }
    sy(y, z) { return TOP + y * YS - (z || 0) + this.shake.y; }
    rinkPath(g, inset) {
      const x0 = this.sx(inset), x1 = this.sx(L - inset), y0 = this.sy(inset), y1 = this.sy(WD - inset), r = CR - inset;
      g.beginPath();
      g.moveTo(x0 + r, y0); g.lineTo(x1 - r, y0);
      g.ellipse(x1 - r, y0 + r * YS, r, r * YS, 0, -Math.PI / 2, 0);
      g.lineTo(x1, y1 - r * YS);
      g.ellipse(x1 - r, y1 - r * YS, r, r * YS, 0, 0, Math.PI / 2);
      g.lineTo(x0 + r, y1);
      g.ellipse(x0 + r, y1 - r * YS, r, r * YS, 0, Math.PI / 2, Math.PI);
      g.lineTo(x0, y0 + r * YS);
      g.ellipse(x0 + r, y0 + r * YS, r, r * YS, 0, Math.PI, Math.PI * 1.5);
      g.closePath();
    }
    drawRink(g) {
      g.fillStyle = '#101018'; g.fillRect(0, 0, W, H);
      // crowd
      for (let i = 0; i < 110; i++) {
        const x = ((i * 31) - this.camX * 0.7) % (W + 40); const xx = x < -20 ? x + W + 40 : x;
        const y = 22 + (i % 5) * 15 + (this.state === 'goal' || this.state === 'fight' ? -Math.abs(Math.sin(this.stateT * 9 + i)) * 6 : 0);
        g.fillStyle = [this.teams[0].def.a, this.teams[1].def.a, '#888', '#aaa', '#666'][i % 5]; g.fillRect(xx, y, 9, 9);
      }
      // the rink itself is painted once (bakeRink) and scrolled
      if (!this.rinkCv) this.rinkCv = this.bakeRink();
      g.drawImage(this.rinkCv, Math.round(this.sx(-RINK_PAD)), Math.round(this.shake.y));
      // penalty boxes
      for (const t of this.teams) {
        const inBox = t.sk.filter((s) => s.boxT > 0);
        if (inBox.length) text(g, `${t.def.short} PENALTY ${Math.ceil(inBox[0].boxT)}s`, this.sx(t.side === 0 ? L / 2 - 160 : L / 2 + 160), this.sy(-24), 14, t.def.a, 'center');
      }
    }
    bakeRink() {
      const c = makeCanvas(L + RINK_PAD * 2, H), g = c.getContext('2d');
      const keep = [this.camX, this.shake.x, this.shake.y];
      this.camX = -RINK_PAD; this.shake.x = 0; this.shake.y = 0;
      // boards
      g.fillStyle = '#f4f4f4'; this.rinkPath(g, -14); g.fill();
      g.fillStyle = '#c02030'; this.rinkPath(g, -6); g.fill();
      // ice
      const grd = g.createLinearGradient(0, TOP, 0, TOP + WD * YS);
      grd.addColorStop(0, '#e8f4ff'); grd.addColorStop(1, '#d4e8fa');
      g.fillStyle = grd; this.rinkPath(g, 0); g.fill();
      g.save(); this.rinkPath(g, 0); g.clip();
      // scratches
      g.strokeStyle = 'rgba(160,190,220,0.25)'; g.lineWidth = 1;
      for (let i = 0; i < 40; i++) { const x = this.sx((i * 173) % L), y = this.sy((i * 97) % WD); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 40, y + 6); g.stroke(); }
      // lines
      g.fillStyle = '#d02030'; g.fillRect(this.sx(L / 2) - 4, this.sy(0), 8, WD * YS);
      g.fillStyle = '#2050c0'; g.fillRect(this.sx(L * 0.34) - 5, this.sy(0), 10, WD * YS); g.fillRect(this.sx(L * 0.66) - 5, this.sy(0), 10, WD * YS);
      g.fillStyle = '#d02030'; g.fillRect(this.sx(GOAL_X) - 1.5, this.sy(0), 3, WD * YS); g.fillRect(this.sx(L - GOAL_X) - 1.5, this.sy(0), 3, WD * YS);
      g.strokeStyle = '#2050c0'; g.lineWidth = 3;
      g.beginPath(); g.ellipse(this.sx(L / 2), this.sy(WD / 2), 80, 80 * YS, 0, 0, TAU); g.stroke();
      g.strokeStyle = '#d02030';
      for (const fx of [0.2, 0.8]) for (const fy of [0.28, 0.72]) { g.beginPath(); g.ellipse(this.sx(L * fx), this.sy(WD * fy), 70, 70 * YS, 0, 0, TAU); g.stroke(); g.fillStyle = '#d02030'; g.beginPath(); g.arc(this.sx(L * fx), this.sy(WD * fy), 5, 0, TAU); g.fill(); }
      // creases
      for (const [gx, d] of [[GOAL_X, 1], [L - GOAL_X, -1]]) {
        g.fillStyle = 'rgba(80,140,255,0.35)';
        g.beginPath(); g.ellipse(this.sx(gx), this.sy(WD / 2), 70, 70 * YS, 0, d > 0 ? -Math.PI / 2 : Math.PI / 2, d > 0 ? Math.PI / 2 : Math.PI * 1.5); g.fill();
      }
      text(g, 'MEGA', this.sx(L / 2), this.sy(WD / 2), 60, 'rgba(32,80,192,0.25)', 'center', { head: true, outline: false });
      g.restore();
      // ads on the boards
      const ads = ['SLAPSHOT', 'MEGA GAMES', 'ICE COLD', 'ZAMBONI-ISH', 'HAT TRICK'];
      for (let i = 0; i < 12; i++) { const ax = this.sx(220 + i * 110); text(g, ads[i % 5], ax, this.sy(-10), 11, '#2050c0', 'center', { outline: false, head: true }); }
      [this.camX, this.shake.x, this.shake.y] = keep;
      return c;
    }
    drawNet(g, gx, dir, front) {
      const xa = this.sx(gx), xb = this.sx(gx - dir * GD);
      const ya = this.sy(WD / 2 - GW), yb = this.sy(WD / 2 + GW), hgt = 40;
      if (!front) {
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.beginPath(); g.moveTo(xa, ya - hgt); g.lineTo(xb, ya - hgt * 0.5); g.lineTo(xb, yb - hgt * 0.5); g.lineTo(xa, yb - hgt); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(120,120,120,0.6)'; g.lineWidth = 1;
        for (let i = 0; i <= 6; i++) { const y = lerp(ya, yb, i / 6); g.beginPath(); g.moveTo(xa, y - hgt); g.lineTo(xb, y - hgt * 0.5); g.lineTo(xb, y); g.stroke(); }
      } else {
        g.strokeStyle = '#e02020'; g.lineWidth = 5;
        g.beginPath(); g.moveTo(xa, ya); g.lineTo(xa, ya - hgt); g.lineTo(xa, yb - hgt); g.lineTo(xa, yb); g.stroke();
        g.beginPath(); g.moveTo(xa, yb - hgt); g.lineTo(xb, yb - hgt * 0.5); g.lineTo(xb, yb); g.stroke();
      }
    }
    drawSkater(g, s) {
      const D = s.team.def, x = this.sx(s.x), y = this.sy(s.y) - (s.jump || 0);
      if (x < -60 || x > W + 60) return;
      const sc = s.B.size * (s.goalie ? 1.25 : 1) * 1.15;
      const h = this.human(s);
      g.save(); g.translate(x, y);
      g.fillStyle = 'rgba(0,0,40,0.18)'; g.beginPath(); g.ellipse(0, 0, 16 * sc, 6 * sc, 0, 0, TAU); g.fill();
      g.scale(sc, sc);
      const f = s.fx < 0 ? -1 : 1;
      if (s.down > 0) {
        g.fillStyle = D.a; g.fillRect(-16, -12, 22, 12);
        g.fillStyle = D.b; g.fillRect(6, -10, 10, 8);
        g.fillStyle = D.c; g.beginPath(); g.arc(-18, -8, 7, 0, TAU); g.fill();
        for (let i = 0; i < 3; i++) { const a = this.clock * 6 + i * 2.1; text(g, '★', -14 + Math.cos(a) * 10, -24 + Math.sin(a) * 4, 9, '#ffe25c', 'center', { outline: false }); }
        g.restore(); return;
      }
      if (s.goalie && (s.dive > 0 || s.rec > 0)) {
        // sprawled out along the dive
        g.rotate(Math.atan2((s.dvy || 0) * YS, s.dvx === undefined ? 1 : s.dvx));
        g.fillStyle = '#fff'; g.fillRect(-16, -9, 16, 8);
        g.fillStyle = D.b; g.fillRect(-4, -11, 10, 10);
        g.fillStyle = D.c; rrect(g, 4, -15, 18, 14, 4); g.fill();
        g.fillStyle = '#eee'; g.beginPath(); g.arc(26, -8, 6, 0, TAU); g.fill();
        g.fillStyle = D.c; g.fillRect(31, -15, 9, 9);
        g.restore();
        this.drawMark(g, s, h, x, y, sc * 0.5);
        return;
      }
      const stride = Math.sin(s.anim * 2.5) * 5;
      // skates
      g.fillStyle = '#222'; g.fillRect(-8 + stride, -3, 9, 3); g.fillRect(0 - stride, -3, 9, 3);
      g.fillStyle = '#ccc'; g.fillRect(-9 + stride, -1, 11, 1.5); g.fillRect(-1 - stride, -1, 11, 1.5);
      // legs + pants
      g.fillStyle = D.b; g.fillRect(-7, -16, 14, 13);
      // body
      const bw = s.body === 'heavy' ? 22 : s.body === 'light' ? 15 : 18;
      g.fillStyle = s.goalie ? D.c : D.a; rrect(g, -bw / 2, -34, bw, 20, 5); g.fill();
      g.fillStyle = D.b; g.fillRect(-bw / 2, -22, bw, 3);
      text(g, String(s.num), 0, -27, 8, D.b, 'center', { outline: false, head: true });
      // head + helmet
      g.fillStyle = '#f1c27d'; g.beginPath(); g.arc(f * 1, -40, 6, 0, TAU); g.fill();
      g.fillStyle = s.goalie ? '#eee' : D.b; g.beginPath(); g.arc(f * 1, -42, 6.5, Math.PI, TAU); g.fill();
      if (s.goalie) { g.strokeStyle = '#666'; g.lineWidth = 1; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(f * 1 + i * 2.5, -42); g.lineTo(f * 1 + i * 2.5, -35); g.stroke(); } }
      // stick
      const wind = s.wind > 0 ? s.wind : 0;
      g.strokeStyle = '#6a4a2a'; g.lineWidth = 2.5;
      const sa = -0.4 - wind * 1.6;
      const hx = f * 8, hy = -26, ex = hx + f * Math.cos(sa) * 22, ey = hy - Math.sin(sa) * 22;
      g.beginPath(); g.moveTo(hx, hy); g.lineTo(ex, ey); g.lineTo(ex + f * 7, ey); g.stroke();
      if (s.goalie) {
        g.fillStyle = D.c; g.fillRect(-f * 12 - 4, -30, 8, 10); g.fillStyle = '#fff';
        if (s.fly > 0) { g.fillRect(-21, -8, 18, 8); g.fillRect(3, -8, 18, 8); } // butterfly: pads flat on the ice
        else { g.fillRect(-12, -14, 9, 13); g.fillRect(3, -14, 9, 13); }
      }
      if (s.deke > 0) { g.strokeStyle = 'rgba(150,255,255,0.7)'; g.lineWidth = 2; g.beginPath(); g.arc(0, -20, 26, 0, TAU); g.stroke(); }
      g.restore();
      this.drawMark(g, s, h, x, y, sc);
    }
    drawMark(g, s, h, x, y, sc) {
      if (h) {
        g.fillStyle = h.color;
        g.beginPath(); g.moveTo(x, y - 56 * sc); g.lineTo(x - 7, y - 68 * sc); g.lineTo(x + 7, y - 68 * sc); g.fill();
        if (s.wind > 0) { g.fillStyle = '#000'; g.fillRect(x - 20, y + 8, 40, 6); g.fillStyle = s.wind > 0.9 ? '#f40' : '#ff0'; g.fillRect(x - 20, y + 8, 40 * s.wind, 6); }
        if (s.boost < 0.99) { g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(x - 15, y + 16, 30, 3); g.fillStyle = '#6cf'; g.fillRect(x - 15, y + 16, 30 * s.boost, 3); }
      }
    }
    // A human goalie holding the puck: aim arrow, the teammate it will go to, hold timer
    drawGoalieUI(g) {
      for (const t of this.teams) {
        const s = t.sk[0], h = this.human(s);
        if (!h || !this.puckOf(s)) continue;
        const x = this.sx(s.x), y = this.sy(s.y);
        let ux = s.aimX === undefined ? t.dir : s.aimX, uy = (s.aimY || 0) * YS;
        const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
        g.strokeStyle = h.color; g.fillStyle = h.color; g.lineWidth = 4;
        const x1 = x + ux * 84, y1 = y + uy * 84;
        g.beginPath(); g.moveTo(x + ux * 26, y + uy * 26); g.lineTo(x1, y1); g.stroke();
        g.beginPath(); g.moveTo(x1 + ux * 14, y1 + uy * 14); g.lineTo(x1 - uy * 9, y1 + ux * 9); g.lineTo(x1 + uy * 9, y1 - ux * 9); g.fill();
        const m = s.aimMate;
        if (m && m.boxT <= 0) { g.lineWidth = 3; g.beginPath(); g.ellipse(this.sx(m.x), this.sy(m.y), 22, 9, 0, 0, TAU); g.stroke(); }
        const fr = clamp(s.hold / GK_HOLD, 0, 1);
        g.strokeStyle = fr < 0.35 ? '#ff5040' : '#ffe25c'; g.lineWidth = 4;
        g.beginPath(); g.arc(x, y - 45, 36, -Math.PI / 2, -Math.PI / 2 + TAU * fr); g.stroke();
        text(g, '✕ pass   □ clear', x, y + 26, 14, '#fff', 'center');
      }
    }
    drawPuck(g, p) {
      for (const tr of p.trail) { g.globalAlpha = tr.t * 3; g.fillStyle = '#88a'; g.beginPath(); g.ellipse(this.sx(tr.x), this.sy(tr.y, tr.z), 5, 3, 0, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      const x = this.sx(p.x), y = this.sy(p.y);
      if (p.z > 0) { g.fillStyle = 'rgba(0,0,40,0.25)'; g.beginPath(); g.ellipse(x, y, 6, 3, 0, 0, TAU); g.fill(); }
      g.fillStyle = '#111'; g.beginPath(); g.ellipse(x, y - p.z - 2, 6, 3.5, 0, 0, TAU); g.fill();
      g.fillStyle = '#444'; g.fillRect(x - 6, y - p.z - 3, 12, 1.5);
    }
    drawZam(g) {
      const z = this.zam; if (!z) return;
      const x = this.sx(z.x), y = this.sy(z.y);
      g.save(); g.translate(x, y); g.scale(z.dir, 1);
      g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(-60, -6, 120, 12);
      g.fillStyle = '#2a80e0'; rrect(g, -60, -50, 120, 46, 8); g.fill();
      g.fillStyle = '#fff'; g.fillRect(-60, -24, 120, 6);
      g.fillStyle = '#9cf'; g.fillRect(10, -70, 40, 24);
      g.fillStyle = '#222'; g.beginPath(); g.arc(-38, -4, 10, 0, TAU); g.arc(38, -4, 10, 0, TAU); g.fill();
      g.fillStyle = '#f1c27d'; g.beginPath(); g.arc(28, -60, 7, 0, TAU); g.fill();
      text(g, 'ICE-O-MATIC', 0, -36, 11, '#fff', 'center', { outline: false, head: true });
      g.restore();
      this.parts.add(z.x - z.dir * 60, this.wy(z.y, 10), -z.dir * 30, rand(-20, 20), 0.6, '#fff', 5);
    }
    drawFight(g) {
      const F = this.fight;
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, W, H);
      text(g, 'FIGHT!', W / 2, 100, 60, '#ff4040', 'center', { head: true });
      const draw = (f, x, dir) => {
        const D = f.s.team.def, sz = 2.6 * f.s.B.size;
        g.save(); g.translate(x, 470); g.scale(dir * sz, sz);
        const pb = f.punch > 0;
        if (f.hurt > 0) g.translate(-10, 0);
        g.fillStyle = D.b; g.fillRect(-14, -40, 28, 40);
        g.fillStyle = D.a; rrect(g, -20, -100, 40, 62, 8); g.fill();
        g.fillStyle = '#f1c27d'; g.beginPath(); g.arc(0, -118, 18, 0, TAU); g.fill();
        g.fillStyle = '#000'; g.fillRect(6, -124, 4, 5);
        g.fillStyle = '#f1c27d';
        if (f.block) { g.beginPath(); g.arc(20, -118, 11, 0, TAU); g.arc(24, -98, 11, 0, TAU); g.fill(); }
        else if (pb) { g.beginPath(); g.arc(f.up ? 44 : 58, f.up ? -130 : -110, 12, 0, TAU); g.fill(); }
        else { g.beginPath(); g.arc(22, -96, 11, 0, TAU); g.arc(10, -82, 11, 0, TAU); g.fill(); }
        if (f.hurt > 0) text(g, '!', 0, -150, 20, '#ff0', 'center');
        g.restore();
        g.fillStyle = '#300'; g.fillRect(x - 120, 560, 240, 18);
        g.fillStyle = D.a; g.fillRect(x - 120, 560, 240 * clamp(f.hp / 100, 0, 1), 18);
        text(g, `${D.short} #${f.s.num}`, x, 600, 22, '#fff', 'center');
      };
      draw(F.a, W / 2 - 110, F.a.s.team.side === 0 ? 1 : -1);
      draw(F.b, W / 2 + 110, F.b.s.team.side === 0 ? 1 : -1);
      text(g, '□/✕ punch   △ uppercut   ○ block', W / 2, 650, 22, '#ffe25c', 'center');
    }
    drawHud(g) {
      const [a, b] = this.teams;
      const left = a.dir > 0 ? a : b, right = left === a ? b : a;
      panel(g, W / 2 - 250, 6, 500, 62, 'rgba(0,0,0,0.9)');
      text(g, left.def.short, W / 2 - 230, 36, 30, left.def.a, 'left', { head: true });
      text(g, right.def.short, W / 2 + 230, 36, 30, right.def.a, 'right', { head: true });
      text(g, `${left.score} - ${right.score}`, W / 2, 28, 34, '#fff', 'center', { head: true });
      const tm = Math.max(0, this.periodLen - this.clock), mm = Math.floor(tm / 60), ss = Math.floor(tm % 60);
      text(g, this.ot ? 'OVERTIME' : `P${this.period}  ${mm}:${String(ss).padStart(2, '0')}`, W / 2, 54, 16, '#ffe25c', 'center');
      // radar
      const rw = 240, rh = 96, rx = W / 2 - rw / 2, ry = H - rh - 8;
      g.fillStyle = 'rgba(0,0,40,0.5)'; rrect(g, rx, ry, rw, rh, 20); g.fill();
      for (const s of this.all()) { g.fillStyle = s.team.def.a; g.fillRect(rx + s.x / L * rw - 2, ry + s.y / WD * rh - 2, 5, 5); }
      for (const p of this.pucks) { g.fillStyle = '#000'; g.fillRect(rx + p.x / L * rw - 2, ry + p.y / WD * rh - 2, 4, 4); }
    }
    draw(g) {
      this.drawRink(g);
      this.drawNet(g, GOAL_X, 1, false); this.drawNet(g, L - GOAL_X, -1, false);
      const objs = this.all().map((s) => ({ y: s.y, s }));
      for (const p of this.pucks) objs.push({ y: p.y + 2, p });
      if (this.zam) objs.push({ y: this.zam.y, z: true });
      objs.sort((u, v) => u.y - v.y);
      for (const o of objs) { if (o.s) this.drawSkater(g, o.s); else if (o.p) this.drawPuck(g, o.p); else this.drawZam(g); }
      this.drawGoalieUI(g);
      this.drawNet(g, GOAL_X, 1, true); this.drawNet(g, L - GOAL_X, -1, true);
      this.parts.draw(g, this.camX - this.shake.x, -this.shake.y, 1);
      this.drawHud(g);
      if (this.fight) this.drawFight(g);
      this.banner.draw(g, W / 2, H / 2 - 40);
      if (this.state === 'intro') {
        const [a, b] = this.teams;
        text(g, a.def.name, W / 2 - 40, H / 2 + 50, 34, a.def.a, 'right', { head: true });
        text(g, b.def.name, W / 2 + 40, H / 2 + 50, 34, b.def.a, 'left', { head: true });
        text(g, `Lineup: ${this.opts.lineup}`, W / 2, H / 2 + 100, 22, '#fff', 'center');
      }
    }
  }

  Hub.register({
    id: 'hockey', title: 'Slapshot Showdown', players: '1-2P', color: '#1a3a6a', accent: '#9fe0ff',
    tagline: 'Arcade ice hockey: body types, one-timers, big hits and fights.',
    desc: 'Four skaters and a goalie a side on slippery ice. Heavy, medium and light skaters play differently. Wind up slapshots, fire one-timers off a pass, deke past defenders and lay out big checks. Goalies play the angle on their own: you take yours over when a shot comes in (or with L2) to nudge it and dive, and whenever it covers the puck, to aim a pass or clear it up ice. Push someone too far and the gloves come off: win the fight and your team gets a power play. Mayhem mode adds a runaway ice machine and multi-puck chaos.',
    options: [
      { key: 'mode', label: 'Mode', values: ['Versus', 'Co-op vs CPU'], when: (n) => n >= 2 },
      { key: 'team1', label: 'P1 team', values: TEAMS.map((t) => t.name), def: 0 },
      { key: 'team2', label: 'P2 / CPU team', values: TEAMS.map((t) => t.name), def: 1 },
      { key: 'lineup', label: 'Lineups', values: Object.keys(LINEUPS) },
      { key: 'period', label: 'Period length', values: [1, 2, 3, 5], labels: ['1 min', '2 min', '3 min', '5 min'], def: 1 },
      { key: 'cpu', label: 'CPU skill', values: ['Rookie', 'Pro', 'All-Star'], def: 1 },
      { key: 'fights', label: 'Fights', values: ['On', 'Off'] },
      { key: 'mayhem', label: 'Mayhem', values: ['On', 'Off'] },
      { key: 'ot', label: 'If tied', values: ['Sudden death', 'Tie'] },
    ],
    help: [['LS', 'Skate  ·  R1 speed burst'], ['A', 'Pass (aim with stick) / switch player'], ['X', 'Shoot: tap wrist, hold slap · one-timer on a pass'], ['B', 'Body check  ·  △ or ○ with the puck: deke'], ['L1', 'Switch player  ·  L2 take / leave your goalie'], ['Goalie', 'Plays the angle · LS nudge, ○ dive'], ['G + puck', 'Covers it: LS aim, ✕ pass, □ clear up ice'], ['Fights', '□ punch, △ uppercut, ○ block']],
    song: SONG,
    icon(g, w, h, t) {
      g.fillStyle = '#dcecfa'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#d02030'; g.fillRect(w / 2 - 3, 0, 6, h);
      g.fillStyle = '#2050c0'; g.fillRect(w * 0.25, 0, 6, h); g.fillRect(w * 0.75, 0, 6, h);
      const x = w * 0.2 + ((t * 120) % (w * 0.7));
      g.fillStyle = '#111'; g.beginPath(); g.ellipse(x, h * 0.55, 8, 4, 0, 0, TAU); g.fill();
      g.strokeStyle = '#999'; g.lineWidth = 2; for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(x - i * 12, h * 0.55); g.lineTo(x - i * 12 - 8, h * 0.55); g.stroke(); }
      g.strokeStyle = '#e02020'; g.lineWidth = 4; g.strokeRect(w - 40, h * 0.4, 20, 40);
    },
    create(env) { return new Game(env); },
  });
})();
