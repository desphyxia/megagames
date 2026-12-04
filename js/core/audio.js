'use strict';
// All sound is synthesised with WebAudio: effects, engine loops and a small
// chiptune sequencer for music. No audio files.

const Settings = {
  music: 0.6, sfx: 0.8, rumble: true,
  load() {
    try { Object.assign(this, JSON.parse(localStorage.getItem('megagames.settings') || '{}')); } catch (e) { /* ignore */ }
  },
  save() {
    try { localStorage.setItem('megagames.settings', JSON.stringify({ music: this.music, sfx: this.sfx, rumble: this.rumble })); } catch (e) { /* ignore */ }
  },
};
Settings.load();

const NOTE_IDX = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
function noteFreq(n) {
  const m = /^([A-G][#b]?)(\d)$/.exec(n);
  if (!m) return 0;
  const semi = NOTE_IDX[m[1]] + (parseInt(m[2], 10) + 1) * 12; // MIDI number
  return 440 * Math.pow(2, (semi - 69) / 12);
}

const Sound = {
  ctx: null, master: null, sfxBus: null, musicBus: null, noise: null,
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.8;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(c.destination);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = Settings.sfx; this.sfxBus.connect(this.master);
    this.musicBus = c.createGain(); this.musicBus.gain.value = Settings.music * 0.55; this.musicBus.connect(this.master);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
  },
  unlock() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  },
  ok() { return !!this.ctx && this.ctx.state === 'running'; },
  applySettings() {
    if (!this.ctx) return;
    this.sfxBus.gain.value = Settings.sfx;
    this.musicBus.gain.value = Settings.music * 0.55;
  },
  env(g, t0, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dec);
  },
  tone(freq, type, vol, dur, endFreq, delay, bus) {
    if (!this.ok()) return;
    const c = this.ctx, t = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    this.env(g, t, 0.004, vol, dur);
    o.connect(g); g.connect(bus || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  },
  noiseHit(dur, freq, vol, type, delay, endFreq) {
    if (!this.ok()) return;
    const c = this.ctx, t = c.currentTime + (delay || 0);
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type || 'highpass'; f.frequency.setValueAtTime(freq, t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = c.createGain(); this.env(g, t, 0.003, vol, dur);
    s.connect(f); f.connect(g); g.connect(this.sfxBus);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },
  // ---- effect presets shared by the games ----
  blip(hi) { this.tone(hi ? 988 : 740, 'square', 0.08, 0.07); },
  select() { this.tone(660, 'square', 0.08, 0.06); this.tone(990, 'square', 0.08, 0.1, null, 0.06); },
  back() { this.tone(500, 'square', 0.07, 0.08, 300); },
  jump() { this.tone(320, 'square', 0.1, 0.16, 760); },
  coin() { this.tone(988, 'square', 0.08, 0.06); this.tone(1319, 'square', 0.08, 0.22, null, 0.06); },
  powerup() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 'square', 0.07, 0.09, null, i * 0.06)); },
  hit(p) { p = p === undefined ? 0.6 : p; this.tone(180, 'sine', 0.3 + p * 0.4, 0.12, 50); this.noiseHit(0.08, 1200, 0.2 + p * 0.3); },
  punch(p) { this.tone(120, 'sine', 0.5 + p * 0.4, 0.14, 40); this.noiseHit(0.1, 600, 0.3 + p * 0.4, 'lowpass'); },
  thud() { this.tone(90, 'sine', 0.5, 0.18, 40); this.noiseHit(0.12, 300, 0.3, 'lowpass'); },
  kick(p) { this.tone(150, 'sine', 0.3 + 0.5 * p, 0.13, 45); this.noiseHit(0.04, 2500, 0.12 + p * 0.2); },
  explode(p) {
    p = p === undefined ? 1 : p;
    this.noiseHit(0.5 + p * 0.5, 1800, 0.5 * p + 0.2, 'lowpass', 0, 80);
    this.tone(70, 'sine', 0.6 * p, 0.5, 25);
  },
  shoot() { this.noiseHit(0.08, 3000, 0.2); this.tone(600, 'square', 0.06, 0.08, 200); },
  laser() { this.tone(1400, 'sawtooth', 0.07, 0.18, 200); },
  zap() { this.tone(200, 'sawtooth', 0.1, 0.25, 1600); },
  whoosh() { this.noiseHit(0.3, 400, 0.25, 'bandpass', 0, 3000); },
  bounce(v) { this.tone(110 + v * 4, 'sine', Math.min(0.3, 0.05 + v / 60), 0.08, 50); },
  whistle(n, long) {
    if (!this.ok()) return;
    const c = this.ctx;
    n = n || 1;
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + i * 0.42, dur = long && i === n - 1 ? 0.9 : 0.28;
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 2950;
      const lfo = c.createOscillator(); lfo.frequency.value = 38;
      const lg = c.createGain(); lg.gain.value = 180;
      lfo.connect(lg); lg.connect(o.frequency);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
      g.gain.setValueAtTime(0.14, t + dur - 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.sfxBus);
      o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
    }
  },
  bell(n) {
    for (let i = 0; i < (n || 1); i++) {
      [1, 2.76, 5.4].forEach((m, k) => this.tone(820 * m, 'sine', 0.22 / (k + 1), 0.9, null, i * 0.35));
    }
  },
  roar(freq, peak, hold, fall) {
    if (!this.ok()) return;
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.5;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.25);
    g.gain.setTargetAtTime(0.0001, t + hold, fall);
    s.connect(f); f.connect(g); g.connect(this.sfxBus);
    s.start(t); s.stop(t + hold + fall * 5);
  },
  cheer() { this.roar(1100, 0.6, 1.4, 1.0); },
  ooh() { this.roar(480, 0.3, 0.5, 0.5); },
  fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 'square', 0.08, i === 5 ? 0.5 : 0.12, null, i * 0.12)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 'triangle', 0.12, 0.25, null, i * 0.2)); },

  // Continuous sounds (engines, crowd, wind). Returns {set(freq, vol), stop()}.
  loop(kind) {
    if (!this.ctx) return { set() {}, stop() {} };
    const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0; g.connect(this.sfxBus);
    let src, f = null;
    if (kind === 'noise' || kind === 'crowd') {
      src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
      f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.6;
      src.connect(f); f.connect(g);
    } else {
      src = c.createOscillator(); src.type = kind || 'sawtooth'; src.frequency.value = 80;
      f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
      src.connect(f); f.connect(g);
    }
    src.start();
    let stopped = false;
    return {
      set(freq, vol) {
        if (stopped) return;
        const t = c.currentTime;
        if (src.frequency) src.frequency.setTargetAtTime(freq, t, 0.05);
        else f.frequency.setTargetAtTime(freq, t, 0.1);
        g.gain.setTargetAtTime(vol, t, 0.08);
      },
      stop() {
        if (stopped) return; stopped = true;
        g.gain.setTargetAtTime(0, c.currentTime, 0.05);
        try { src.stop(c.currentTime + 0.3); } catch (e) { /* ignore */ }
      },
    };
  },
};

// ---------------------------------------------------------------------------
// Music: a tiny step sequencer. A song is
//   { bpm, steps: 16 per bar (default), tracks: [{ wave, vol, notes, len }] }
// notes: space-separated tokens, one per step: a note ('C4', 'F#5'), '-' to hold
// the previous note, '.' for silence. Drum tracks (wave 'drum') use k / s / h.
// Tracks loop independently, so a 4-bar bass can run under a 8-bar melody.
// ---------------------------------------------------------------------------
const Music = {
  song: null, timer: null, step: 0, nextT: 0, parsed: null, voices: [],
  play(song) {
    if (this.song === song) return;
    this.stop();
    if (!song) return;
    this.song = song;
    this.parsed = song.tracks.map((t) => {
      const tokens = t.notes.trim().split(/\s+/);
      return { t, tokens };
    });
    this.step = 0;
    this.nextT = 0;
    this.timer = setInterval(() => this.pump(), 40);
  },
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null; this.song = null;
  },
  pump() {
    if (!Sound.ok() || !this.song) return;
    const c = Sound.ctx, stepDur = 60 / this.song.bpm / 4;
    if (this.nextT < c.currentTime) this.nextT = c.currentTime + 0.05;
    while (this.nextT < c.currentTime + 0.25) {
      for (const p of this.parsed) {
        const n = p.tokens.length, tok = p.tokens[this.step % n];
        if (tok === '-' || tok === '.') continue;
        // length: count following '-' tokens
        let len = 1;
        while (p.tokens[(this.step + len) % n] === '-' && len < n) len++;
        this.voice(p.t, tok, this.nextT, len * stepDur);
      }
      this.step++;
      this.nextT += stepDur;
    }
  },
  voice(tr, tok, t, dur) {
    const c = Sound.ctx, bus = Sound.musicBus;
    const vol = tr.vol || 0.15;
    if (tr.wave === 'drum') {
      for (const ch of tok) {
        if (ch === 'k') {
          const o = c.createOscillator(), g = c.createGain();
          o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
          Sound.env(g, t, 0.003, vol * 2.2, 0.14); o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.2);
        } else if (ch === 's' || ch === 'h') {
          const s = c.createBufferSource(); s.buffer = Sound.noise;
          const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = ch === 's' ? 1200 : 7000;
          const g = c.createGain(); Sound.env(g, t, 0.002, ch === 's' ? vol * 1.4 : vol * 0.6, ch === 's' ? 0.13 : 0.04);
          s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random()); s.stop(t + 0.2);
        }
      }
      return;
    }
    const f = noteFreq(tok);
    if (!f) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = tr.wave || 'square';
    o.frequency.setValueAtTime(f, t);
    if (tr.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 5.5; lg.gain.value = f * 0.012; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.1); }
    const d = Math.max(0.05, dur * 0.92);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.setValueAtTime(vol, t + d * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + d + 0.02);
  },
};

// Helper to write songs compactly: repeat a pattern string n times
const rep = (s, n) => Array(n).fill(s).join(' ');
