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
          if (s.goalie) { s.x = t.ownGoal + t.dir * 20; s.y = WD / 2; return; }
          const slots = [[-24, 0], [-120, -110], [-120, 110], [-220, 0]];
          const [dx, dy] = slots[(k - 1) % 4];
          s.x = clamp(x + t.dir * dx, 60, L - 60); s.y = clamp(y + dy, 60, WD - 60);
        });
        for (const h of t.humans) h.p = on.find((s) => !s.goalie && !t.humans.some((o) => o !== h && o.p === s)) || on[1];
      }
      this.state = 'faceoff'; this.stateT = 0.9;
    }

    // ---------------- puck actions ----------------
    release(s, p, vx, vy, vz, shot) {
      p.owner = null; p.vx = vx; p.vy = vy; p.vz = vz || 0; p.kickT = 0.2; p.last = s.team; p.shooter = s; p.shot = !!shot;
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
      if (h && !this.human(target)) h.p = target;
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
    updSkater(s, dt) {
      const t = s.team;
      s.cd -= dt; s.deke = Math.max(0, s.deke - dt); s.angry = Math.max(0, s.angry - dt * 0.1);
      s.boost = Math.min(1, s.boost + dt * 0.15);
      if (s.down > 0) { s.down -= dt; this.glide(s, dt, 0.97); return; }
      if (s.check > 0) {
        s.check -= dt; this.glide(s, dt, 0.995);
        for (const o of this.teams[1 - t.side].onIce()) {
          if (o.down > 0 || dist(o.x, o.y, s.x, s.y) > 26 * (s.B.size + o.B.size) / 2) continue;
          const sp = Math.hypot(s.vx, s.vy);
          const force = sp / 260 * s.mass / o.mass;
          if (o.goalie && Math.random() < 0.6) continue;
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
      } else if (s.goalie) { const m = this.goalie(s, dt); mx = m.x; my = m.y; }
      else { const m = this.ai(s, dt); mx = m.x; my = m.y; burst = m.burst; }
      if (s.hold > 0) { mx = my = 0; }
      const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
      let top = s.B.spd * (s.goalie ? 0.7 : 1);
      if (burst && s.boost > 0.05 && ml > 0.3) { top *= 1.3; s.boost = Math.max(0, s.boost - dt * 0.5); }
      if (s.wind > 0) top *= 0.45;
      if (this.puckOf(s)) top *= 0.93;
      // ice: accelerate toward the stick direction, glide otherwise
      const acc = s.B.acc * (s.goalie ? 1.6 : 1);
      const tvx = mx * top, tvy = my * top;
      const dvx = tvx - s.vx, dvy = tvy - s.vy, dl = Math.hypot(dvx, dvy);
      if (ml > 0.1 && dl > 0) { const k = Math.min(dl, acc * dt); s.vx += dvx / dl * k; s.vy += dvy / dl * k; }
      else { s.vx *= 1 - 1.2 * dt; s.vy *= 1 - 1.2 * dt; }
      if (ml > 0.2) { s.fx = mx / ml; s.fy = my / ml; }
      this.glide(s, dt, 1);
      // puck pickup
      for (const p of this.pucks) {
        if (p.owner || p.z > 14 || (p.shooter === s && p.kickT > 0) || s.cd > 0) continue;
        const reach = s.goalie ? 30 : 20 * s.B.size;
        if (dist(s.x + s.fx * 10, s.y + s.fy * 10, p.x, p.y) < reach) {
          const sp = Math.hypot(p.vx, p.vy);
          if (s.goalie) { if (p.shot || sp > 200) continue; }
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
      for (const t of this.teams) this.netPush(s, t.ownGoal, t.dir, 18);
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
    goalie(s, dt) {
      const t = s.team, gx = t.ownGoal;
      let p = this.pucks[0], bd = 1e9;
      for (const q of this.pucks) { const d = Math.abs(q.x - gx); if (d < bd) { bd = d; p = q; } }
      const own = this.puckOf(s);
      if (own) {
        s.hold -= dt;
        if (s.hold <= 0) { const m = this.pickMate(s, t.dir, 0) || t.sk[1]; this.pass(s, own, m); }
        return { x: 0, y: 0 };
      }
      // stand on the arc between puck and the middle of the net
      const a = Math.atan2(p.y - WD / 2, (p.x - gx) * t.dir);
      const r = 30;
      let tx = gx + t.dir * Math.cos(clamp(a, -1.2, 1.2)) * r, ty = WD / 2 + Math.sin(clamp(a, -1.2, 1.2)) * r;
      // react to shots
      if (p.shot && !p.owner && (p.vx * t.dir) < -100) {
        const tt = (gx + t.dir * 14 - p.x) / (p.vx || 1);
        if (tt > 0 && tt < 1) { ty = clamp(p.y + p.vy * tt, WD / 2 - GW - 10, WD / 2 + GW + 10); }
        if (dist(s.x, s.y, p.x, p.y) < 36 && p.z < 60) {
          const sp = Math.hypot(p.vx, p.vy);
          const skill = (t.humans.length ? 0.8 : this.lvl) * 0.5 + 0.45;
          const chance = clamp(skill * 1.4 - sp / 1900 - p.z / 200, 0.12, 0.95);
          if (!p.rolled) { p.rolled = true; p.save = Math.random() < chance; }
          if (p.save) {
            if (sp < 700 && Math.random() < 0.6) { p.owner = s; p.shot = false; s.hold = 1; Sound.thud(); this.banner.show('SAVE!', '#fff', 0.6, 40); }
            else { p.vx = -p.vx * 0.35 + t.dir * 60; p.vy = rand(-280, 280); p.shot = false; p.last = t; p.shooter = s; p.kickT = 0.3; Sound.punch(0.5); this.banner.show('SAVE!', '#fff', 0.6, 40); }
            this.parts.burst(p.x, this.wy(p.y, 6), 10, '#dff', 100, 0.4, 3);
          }
        }
      }
      if (!p.shot) p.rolled = false;
      const dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy);
      return d > 3 ? { x: dx / Math.max(d, 25), y: dy / Math.max(d, 25) } : { x: 0, y: 0 };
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
        if (s.wind > 0) { s.wind += dt * 1.5; if (s.wind > s.windTo) { const w = s.wind; s.wind = 0; this.shoot(s, own, Math.min(1, 0.3 + w * 0.7), rand(-1, 1), w > 0.9 ? 'SLAPSHOT!' : null); } return out; }
        const inFront = (s.x - gx) * t.dir < -20;
        if (dG < 420 && inFront && Math.abs(s.y - gy) < 200 && (s.ait <= 0 || near < 60)) {
          if (near > 110 && Math.random() < 0.5) { s.wind = 0.01; s.windTo = rand(0.4, 1); }
          else this.shoot(s, own, rand(0.4, 0.8), rand(-1, 1));
          return out;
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
      const loose = this.pucks.filter((p) => !p.owner || p.owner.team !== t);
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
        if (!cp.owner && cp.last === t && cd < 45 && Math.abs(t.oppGoal - s.x) < 450 && s.cd <= 0 && Math.random() < 0.4) this.shoot(s, cp, 1, rand(-1, 1), 'ONE-TIMER!');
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
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 700 * dt;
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
      if (s.goalie) { g.fillStyle = D.c; g.fillRect(-f * 12 - 4, -30, 8, 10); g.fillStyle = '#fff'; g.fillRect(-12, -14, 9, 13); g.fillRect(3, -14, 9, 13); }
      if (s.deke > 0) { g.strokeStyle = 'rgba(150,255,255,0.7)'; g.lineWidth = 2; g.beginPath(); g.arc(0, -20, 26, 0, TAU); g.stroke(); }
      g.restore();
      if (h) {
        g.fillStyle = h.color;
        g.beginPath(); g.moveTo(x, y - 56 * sc); g.lineTo(x - 7, y - 68 * sc); g.lineTo(x + 7, y - 68 * sc); g.fill();
        if (s.wind > 0) { g.fillStyle = '#000'; g.fillRect(x - 20, y + 8, 40, 6); g.fillStyle = s.wind > 0.9 ? '#f40' : '#ff0'; g.fillRect(x - 20, y + 8, 40 * s.wind, 6); }
        if (s.boost < 0.99) { g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(x - 15, y + 16, 30, 3); g.fillStyle = '#6cf'; g.fillRect(x - 15, y + 16, 30 * s.boost, 3); }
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
    desc: 'Four skaters and a goalie a side on slippery ice. Heavy, medium and light skaters play differently. Wind up slapshots, fire one-timers off a pass, deke past defenders and lay out big checks. Push someone too far and the gloves come off: win the fight and your team gets a power play. Mayhem mode adds a runaway ice machine and multi-puck chaos.',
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
    help: [['LS', 'Skate'], ['R1', 'Speed burst'], ['A', 'Pass (aim with stick) / switch player'], ['X', 'Shoot: tap wrist shot, hold slapshot · one-timer on a pass'], ['B', 'Body check  ·  Deke with the puck'], ['L1', 'Switch player'], ['Y', 'Deke'], ['LS', 'Fights: □ punch, △ uppercut, ○ block']],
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
