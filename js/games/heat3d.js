'use strict';
// =====================================================================
//  HEAT INDEX — an original open-world crime/sandbox action game in 3D.
//  Port Solace, 2041: privatised AI policing (HALO Security), drones and
//  live-streamed car chases. Juno Vance drives, Kit Okoro hacks, Mama Lux
//  hands out the jobs, Silas Crane owns the cops.
//
//  Rendering: a compact WebGL renderer on an offscreen canvas (one shader,
//  vertex colours, sun + ambient + fog, night emissives, window patterns in
//  the fragment shader). Static city geometry is merged per 128 m chunk
//  (one draw call per visible chunk, plus a near "detail" layer); everything
//  that moves is drawn instanced, one draw call per mesh type. An adaptive
//  quality governor lowers render scale, draw distance and density to hold
//  60 fps on TV chips. The 2D HUD is drawn on top with the hub's canvas.
// =====================================================================
(() => {
  const QS = new URLSearchParams(location.search);
  const DEBUG = QS.has('debug');
  const FORCE_Q = QS.has('quality') ? clamp(parseInt(QS.get('quality'), 10) || 0, 0, 5) : -1;
  const SAVE_KEY = 'megagames.heat3d.save';

  // ------------------------------------------------------------------
  //  Small maths: column-major 4x4 matrices in reused Float32Arrays
  // ------------------------------------------------------------------
  const M4 = {
    create() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
    persp(o, fovy, asp, n, f) {
      const t = 1 / Math.tan(fovy / 2), nf = 1 / (n - f);
      o.fill(0); o[0] = t / asp; o[5] = t; o[10] = (f + n) * nf; o[11] = -1; o[14] = 2 * f * n * nf;
      return o;
    },
    lookAt(o, ex, ey, ez, tx, ty, tz) {
      let zx = ex - tx, zy = ey - ty, zz = ez - tz;
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      // x = up(0,1,0) × z
      let xx = zz, xy = 0, xz = -zx;
      l = Math.hypot(xx, xz) || 1; xx /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
      o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
      o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
      o[12] = -(xx * ex + xy * ey + xz * ez); o[13] = -(yx * ex + yy * ey + yz * ez); o[14] = -(zx * ex + zy * ey + zz * ez); o[15] = 1;
      return o;
    },
    mul(o, a, b) {
      for (let c = 0; c < 4; c++) {
        const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
        o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      return o;
    },
  };
  // frustum planes (6 × [a,b,c,d]) from a view-projection matrix
  function frustum(out, m) {
    const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
    const r0 = r(0), r1 = r(1), r2 = r(2), r3 = r(3);
    const set = (k, s, a) => { for (let i = 0; i < 4; i++) out[k * 4 + i] = r3[i] + s * a[i]; };
    set(0, 1, r0); set(1, -1, r0); set(2, 1, r1); set(3, -1, r1); set(4, 1, r2); set(5, -1, r2);
    return out;
  }
  function boxVisible(P, x0, y0, z0, x1, y1, z1) {
    for (let k = 0; k < 6; k++) {
      const a = P[k * 4], b = P[k * 4 + 1], c = P[k * 4 + 2], d = P[k * 4 + 3];
      if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + d < 0) return false;
    }
    return true;
  }
  const hex3 = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
  const mixc = (a, b, t) => {
    const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t;
    const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t;
    const bb = (a & 255) + ((b & 255) - (a & 255)) * t;
    return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bb);
  };
  const shadec = (c, f) => mixc(c, f < 0 ? 0 : 0xffffff, Math.abs(f));
  const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const fmtMoney = (n) => '$' + Math.floor(n).toLocaleString('en-US');
  const fmtK = (n) => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : n >= 1000 ? (n / 1e3).toFixed(2) + 'k' : String(Math.floor(n));
  const fmtT = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + (r < 10 ? '0' : '') + r; };

  // Materials (vertex colour alpha channel)
  const MAT = {
    PLAIN: 0, WIN: 1, NIGHT: 2, WATER: 3, TINTA: 4, TINTB: 5, GLOW: 6, HEAD: 7, TAIL: 8, SIRA: 9, SIRB: 10,
    GLASS: 11, CURTAIN: 12, EMA: 13, EMB: 14, ROAD: 15,
  };

  // ------------------------------------------------------------------
  //  Geometry builder: interleaved vertices (pos f32×3, normal+part i8×4,
  //  colour+material u8×4 = 20 bytes) and u16 indices.
  // ------------------------------------------------------------------
  class Geo {
    constructor(cap) {
      cap = cap || 1024;
      this.alloc(cap);
      this.idx = new Uint16Array(cap * 2); this.ni = 0; this.nv = 0;
      this.ox = 0; this.oy = 0; this.oz = 0; this.cy = 1; this.sy = 0; this.part = 0;
      this.bounds = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    }
    alloc(cap) {
      const buf = new ArrayBuffer(cap * 20);
      if (this.buf) new Uint8Array(buf).set(new Uint8Array(this.buf, 0, this.nv * 20));
      this.buf = buf; this.cap = cap;
      this.f = new Float32Array(buf); this.i8 = new Int8Array(buf); this.u8 = new Uint8Array(buf);
    }
    xf(x, y, z, yaw) { this.ox = x; this.oy = y; this.oz = z; this.cy = Math.cos(yaw || 0); this.sy = Math.sin(yaw || 0); return this; }
    reset() { this.ox = this.oy = this.oz = 0; this.cy = 1; this.sy = 0; this.part = 0; return this; }
    v(x, y, z, nx, ny, nz, col, m) {
      if (this.nv >= this.cap) this.alloc(this.cap * 2);
      // local -> world: rotate about y by yaw, then translate
      const wx = x * this.cy + z * this.sy + this.ox, wz = -x * this.sy + z * this.cy + this.oz, wy = y + this.oy;
      const rnx = nx * this.cy + nz * this.sy, rnz = -nx * this.sy + nz * this.cy;
      const i = this.nv, fo = i * 5, bo = i * 20;
      this.f[fo] = wx; this.f[fo + 1] = wy; this.f[fo + 2] = wz;
      this.i8[bo + 12] = Math.round(rnx * 127); this.i8[bo + 13] = Math.round(ny * 127); this.i8[bo + 14] = Math.round(rnz * 127); this.i8[bo + 15] = this.part;
      this.u8[bo + 16] = (col >> 16) & 255; this.u8[bo + 17] = (col >> 8) & 255; this.u8[bo + 18] = col & 255; this.u8[bo + 19] = m || 0;
      const B = this.bounds;
      if (wx < B[0]) B[0] = wx; if (wy < B[1]) B[1] = wy; if (wz < B[2]) B[2] = wz;
      if (wx > B[3]) B[3] = wx; if (wy > B[4]) B[4] = wy; if (wz > B[5]) B[5] = wz;
      return this.nv++;
    }
    pushIdx(a, b, c) {
      if (this.ni + 3 > this.idx.length) { const n = new Uint16Array(this.idx.length * 2); n.set(this.idx); this.idx = n; }
      this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
    }
    // quad a,b,c,d (in order around the edge); the winding is fixed to face the normal
    quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, col, m) {
      const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
      const crx = uy * wz - uz * wy, cry = uz * wx - ux * wz, crz = ux * wy - uy * wx;
      const i = this.v(ax, ay, az, nx, ny, nz, col, m), j = this.v(bx, by, bz, nx, ny, nz, col, m);
      const k = this.v(cx, cy, cz, nx, ny, nz, col, m), l = this.v(dx, dy, dz, nx, ny, nz, col, m);
      if (crx * nx + cry * ny + crz * nz >= 0) { this.pushIdx(i, j, k); this.pushIdx(i, k, l); } else { this.pushIdx(i, k, j); this.pushIdx(i, l, k); }
    }
    tri(ax, ay, az, bx, by, bz, cx, cy, cz, col, m, flip) {
      const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (flip) { nx = -nx; ny = -ny; nz = -nz; }
      const i = this.v(ax, ay, az, nx, ny, nz, col, m), j = this.v(bx, by, bz, nx, ny, nz, col, m), k = this.v(cx, cy, cz, nx, ny, nz, col, m);
      if (flip) this.pushIdx(i, k, j); else this.pushIdx(i, j, k);
    }
    // horizontal rectangle at height y
    flat(x0, z0, x1, z1, y, col, m) { this.quad(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1, 0, 1, 0, col, m); }
    // axis-aligned box; o: {top, m, topM, bottom, sides: shade sides}
    box(x0, y0, z0, x1, y1, z1, col, m, o) {
      m = m || 0;
      const top = o && o.top !== undefined ? o.top : col, tm = o && o.topM !== undefined ? o.topM : (m === MAT.WIN || m === MAT.CURTAIN ? 0 : m);
      const sc = o && o.flat ? col : shadec(col, -0.08), sc2 = o && o.flat ? col : shadec(col, -0.16);
      this.quad(x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1, 0, 1, 0, top, tm);
      if (!(o && o.noSides)) {
        this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, col, m);
        this.quad(x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, 0, 0, -1, sc, m);
        this.quad(x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0, 1, 0, 0, sc2, m);
        this.quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0, sc, m);
      }
      if (o && o.bottom) this.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0, sc2, m);
    }
    // centred box helper (local coords)
    cbox(cx, y0, cz, w, h, d, col, m, o) { this.box(cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, col, m, o); }
    // n-sided prism / frustum about the y axis
    cyl(cx, cz, y0, y1, r0, r1, n, col, m, caps) {
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU, am = (a0 + a1) / 2;
        const nx = Math.sin(am), nz = Math.cos(am), sl = (r0 - r1) / Math.max(0.01, y1 - y0);
        const l = Math.hypot(1, sl);
        this.quad(cx + Math.sin(a0) * r0, y0, cz + Math.cos(a0) * r0, cx + Math.sin(a1) * r0, y0, cz + Math.cos(a1) * r0,
          cx + Math.sin(a1) * r1, y1, cz + Math.cos(a1) * r1, cx + Math.sin(a0) * r1, y1, cz + Math.cos(a0) * r1,
          nx / l, sl / l, nz / l, i % 2 ? shadec(col, -0.06) : col, m);
        if (caps !== false && r1 > 0.01) this.tri(cx, y1, cz, cx + Math.sin(a0) * r1, y1, cz + Math.cos(a0) * r1, cx + Math.sin(a1) * r1, y1, cz + Math.cos(a1) * r1, col, m, false);
      }
    }
    // low-poly blob (octahedron-ish diamond), for tree canopies
    blob(cx, cy, cz, rx, ry, col, m, n) {
      n = n || 6;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU;
        const p0x = cx + Math.sin(a0) * rx, p0z = cz + Math.cos(a0) * rx, p1x = cx + Math.sin(a1) * rx, p1z = cz + Math.cos(a1) * rx;
        this.tri(p0x, cy, p0z, p1x, cy, p1z, cx, cy + ry, cz, i % 2 ? col : shadec(col, 0.08), m, false);
        this.tri(p0x, cy, p0z, p1x, cy, p1z, cx, cy - ry * 0.6, cz, shadec(col, -0.18), m, true);
      }
    }
  }

  // ------------------------------------------------------------------
  //  Renderer
  // ------------------------------------------------------------------
  const VS = `
precision highp float;
attribute vec3 a_pos; attribute vec4 a_nrm; attribute vec4 a_col;
attribute vec4 i_a; attribute vec4 i_b; attribute vec4 i_c; attribute vec4 i_d;
uniform mat4 u_vp; uniform vec3 u_eye; uniform vec3 u_sun; uniform vec3 u_sunCol; uniform vec3 u_amb; uniform vec3 u_gnd;
uniform vec2 u_fogR; uniform float u_night; uniform float u_time; uniform float u_amode;
varying vec3 v_col; varying vec3 v_emit; varying vec3 v_wp; varying float v_fog; varying float v_mat; varying float v_a; varying float v_ny;
void main() {
  vec3 p = a_pos; vec3 n = a_nrm.xyz;
  float part = floor(a_nrm.w * 127.0 + 0.5);
  if (part > 0.5) {
    if (part < 4.5) {
      float side = mod(part, 2.0) * 2.0 - 1.0;
      float arm = step(2.5, part);
      float ang = sin(i_b.z) * i_b.w * side * mix(1.0, -0.9, arm);
      float py = mix(0.95, 1.45, arm);
      float s = sin(ang), c = cos(ang);
      vec3 q = p - vec3(0.0, py, 0.0);
      p = vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c) + vec3(0.0, py, 0.0);
      n = vec3(n.x, n.y * c - n.z * s, n.y * s + n.z * c);
    } else if (part < 5.5) {
      float a = u_time * 28.0; float s = sin(a), c = cos(a);
      p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
    } else if (part < 6.5) {
      float a = u_time * 0.25; float s = sin(a), c = cos(a);
      vec3 q = p - vec3(0.0, 22.0, 0.0);
      p = vec3(q.x * c - q.y * s, q.x * s + q.y * c, q.z) + vec3(0.0, 22.0, 0.0);
      n = vec3(n.x * c - n.y * s, n.x * s + n.y * c, n.z);
    }
  }
  p *= i_c.w;
  float cp = cos(i_b.x), sp = sin(i_b.x);
  p = vec3(p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp); n = vec3(n.x, n.y * cp - n.z * sp, n.y * sp + n.z * cp);
  float cr = cos(i_b.y), sr = sin(i_b.y);
  p = vec3(p.x * cr - p.y * sr, p.x * sr + p.y * cr, p.z); n = vec3(n.x * cr - n.y * sr, n.x * sr + n.y * cr, n.z);
  float cy = cos(i_a.w), sy = sin(i_a.w);
  p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy); n = vec3(n.x * cy + n.z * sy, n.y, -n.x * sy + n.z * cy);
  vec3 wp = p + i_a.xyz;
  float m = floor(a_col.a * 255.0 + 0.5);
  vec3 col = a_col.rgb;
  if (m == 4.0) col *= i_c.rgb; else if (m == 5.0) col *= i_d.rgb;
  float dif = max(dot(n, u_sun), 0.0);
  float hemi = n.y * 0.5 + 0.5;
  vec3 light = u_amb * hemi + u_gnd * (1.0 - hemi) + u_sunCol * dif;
  vec3 emit = vec3(0.0);
  if (m == 2.0) { emit = col * u_night * 1.3; }
  else if (m == 6.0) { emit = col * 0.9; light *= 0.3; }
  else if (m == 7.0) { emit = vec3(1.0, 0.96, 0.82) * (0.2 + u_night * 1.1); }
  else if (m == 8.0) { emit = vec3(1.0, 0.08, 0.06) * (0.2 + u_night * 0.5 + i_d.w * 0.8); }
  else if (m == 9.0 || m == 10.0) {
    float ph = step(0.5, fract(u_time * 2.6));
    if (m == 10.0) ph = 1.0 - ph;
    emit = (m == 9.0 ? i_c.rgb : i_d.rgb) * i_d.w * (0.25 + ph * 1.4);
    col *= 0.35;
  }
  else if (m == 13.0) { emit = i_c.rgb; light = vec3(0.0); }
  else if (m == 14.0) { emit = i_d.rgb; light = vec3(0.0); }
  else if (m == 16.0) { emit = col * u_night * 2.0; light = vec3(0.0); }
  v_col = col * light; v_emit = emit; v_wp = wp; v_mat = m; v_ny = n.y;
  float d = length(wp - u_eye);
  v_fog = smoothstep(u_fogR.x, u_fogR.y, d);
  v_a = u_amode > 0.5 ? i_b.z : 1.0;
  gl_Position = u_vp * vec4(wp, 1.0);
}`;
  const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 u_fogC; uniform float u_night; uniform float u_time; uniform float u_wet; uniform vec3 u_skyRef;
uniform vec4 u_hl; uniform vec2 u_hlDir;
varying vec3 v_col; varying vec3 v_emit; varying vec3 v_wp; varying float v_fog; varying float v_mat; varying float v_a; varying float v_ny;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = v_col; vec3 e = v_emit;
  if (v_mat > 15.5) { gl_FragColor = vec4(e * (1.0 - v_fog), 1.0); return; }
  if (v_mat > 0.5 && v_mat < 1.5) {
    vec2 q = vec2(v_wp.x + v_wp.z, v_wp.y - 0.6);
    vec2 f = fract(q / vec2(3.2, 3.6)); vec2 id = floor(q / vec2(3.2, 3.6));
    float win = step(0.2, f.x) * step(f.x, 0.8) * step(0.28, f.y) * step(f.y, 0.86);
    float lit = step(0.52, hash(id));
    c = mix(c, c * 0.35 + u_skyRef * 0.35, win);
    e += win * lit * u_night * vec3(1.0, 0.82, 0.5);
  } else if (v_mat > 11.5 && v_mat < 12.5) {
    vec2 q = vec2(v_wp.x + v_wp.z, v_wp.y);
    vec2 f = fract(q / vec2(2.4, 3.8)); vec2 id = floor(q / vec2(2.4, 3.8));
    float win = step(0.07, f.x) * step(0.14, f.y);
    float lit = step(0.6, hash(id));
    c = mix(c, c * 0.5 + u_skyRef * (0.45 + 0.25 * f.y), win);
    e += win * lit * u_night * vec3(0.75, 0.9, 1.0) * 0.9;
  } else if (v_mat > 2.5 && v_mat < 3.5) {
    float w = sin(v_wp.x * 0.16 + u_time * 1.3) * sin(v_wp.z * 0.13 - u_time) + 0.35 * sin((v_wp.x - v_wp.z) * 0.45 + u_time * 2.1);
    c *= 0.92 + 0.12 * w;
    c += u_skyRef * 0.12 * (1.0 - u_night * 0.6);
  } else if (v_mat > 14.5 && v_mat < 15.5) {
    c *= 1.0 - 0.35 * u_wet;
    c += u_skyRef * 0.12 * u_wet;
  } else if (v_mat > 10.5 && v_mat < 11.5) {
    c = c * 0.6 + u_skyRef * 0.25;
  }
  if (u_hl.w > 0.0 && v_ny > 0.7) {
    vec2 d = v_wp.xz - u_hl.xy;
    float al = dot(d, u_hlDir);
    float lat = abs(d.x * u_hlDir.y - d.y * u_hlDir.x);
    float k = step(0.0, al) * clamp(1.0 - al / 38.0, 0.0, 1.0) * clamp(1.0 - lat / (1.6 + al * 0.4), 0.0, 1.0);
    e += vec3(1.0, 0.92, 0.75) * k * u_hl.w;
  }
  c += e;
  c = mix(c, u_fogC, v_fog);
  gl_FragColor = vec4(c, v_a);
}`;
  const SKY_VS = `
attribute vec2 a_p; varying vec2 v_p;
void main() { v_p = a_p; gl_Position = vec4(a_p, 0.999, 1.0); }`;
  const SKY_FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 u_f; uniform vec3 u_r; uniform vec3 u_u; uniform vec2 u_tan;
uniform vec3 u_zen; uniform vec3 u_hor; uniform vec3 u_fogC; uniform vec3 u_sun; uniform vec3 u_sunC; uniform float u_night; uniform float u_cloud;
varying vec2 v_p;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 d = normalize(u_f + v_p.x * u_tan.x * u_r + v_p.y * u_tan.y * u_u);
  float h = max(d.y, 0.0);
  vec3 c = mix(u_hor, u_zen, pow(h, 0.55));
  float s = max(dot(d, u_sun), 0.0);
  c += u_sunC * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.25);
  if (u_night > 0.01 && d.y > 0.02) {
    vec2 sp = floor(d.xz / (d.y + 0.25) * 160.0);
    float st = step(0.996, hash(sp));
    c += vec3(st) * u_night * 0.9 * (1.0 - u_cloud);
  }
  if (d.y > 0.0) {
    vec2 cp = d.xz / (d.y + 0.08);
    float cl = sin(cp.x * 1.7) * sin(cp.y * 1.3 + 0.6) + sin(cp.x * 0.6 - cp.y * 0.9) * 0.6;
    float k = smoothstep(0.6 - u_cloud * 0.9, 1.4, cl) * smoothstep(0.0, 0.25, d.y);
    c = mix(c, mix(vec3(1.0, 0.97, 0.94), u_hor, 0.35 + u_night * 0.5) * (1.0 - u_night * 0.75) * (1.0 - u_cloud * 0.35), k * 0.7);
  }
  c = mix(u_fogC, c, smoothstep(-0.02, 0.12, d.y));
  gl_FragColor = vec4(c, 1.0);
}`;

  class Renderer {
    constructor(w, h) {
      this.ok = false; this.lost = false;
      this.cv = makeCanvas(w, h);
      const opts = { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false };
      let gl = null;
      try { gl = this.cv.getContext('webgl2', opts); } catch (e) { gl = null; }
      this.gl2 = !!gl;
      if (!gl) { try { gl = this.cv.getContext('webgl', opts) || this.cv.getContext('experimental-webgl', opts); } catch (e) { gl = null; } }
      if (!gl) { this.err = 'WebGL is not available'; return; }
      this.gl = gl;
      if (this.gl2) {
        this.divisor = (l, d) => gl.vertexAttribDivisor(l, d);
        this.drawInst = (n, c) => gl.drawElementsInstanced(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0, c);
      } else {
        const ext = gl.getExtension('ANGLE_instanced_arrays');
        if (!ext) { this.err = 'WebGL instancing is not supported'; return; }
        this.divisor = (l, d) => ext.vertexAttribDivisorANGLE(l, d);
        this.drawInst = (n, c) => ext.drawElementsInstancedANGLE(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0, c);
      }
      this.onLost = (e) => { e.preventDefault(); this.lost = true; };
      this.onRestored = () => { this.lost = false; this.restored = true; };
      this.cv.addEventListener('webglcontextlost', this.onLost);
      this.cv.addEventListener('webglcontextrestored', this.onRestored);
      this.buffers = [];
      this.stats = { draws: 0, tris: 0 };
      if (!this.init()) return;
      this.ok = true;
    }
    init() {
      const gl = this.gl;
      const prog = this.prog = this.program(VS, FS, ['a_pos', 'a_nrm', 'a_col', 'i_a', 'i_b', 'i_c', 'i_d']);
      if (!prog) return false;
      this.U = {};
      for (const n of ['u_vp', 'u_eye', 'u_sun', 'u_sunCol', 'u_amb', 'u_gnd', 'u_fogR', 'u_night', 'u_time', 'u_amode', 'u_fogC', 'u_wet', 'u_skyRef', 'u_hl', 'u_hlDir']) this.U[n] = gl.getUniformLocation(prog, n);
      const sky = this.skyProg = this.program(SKY_VS, SKY_FS, ['a_p']);
      if (!sky) return false;
      this.SU = {};
      for (const n of ['u_f', 'u_r', 'u_u', 'u_tan', 'u_zen', 'u_hor', 'u_fogC', 'u_sun', 'u_sunC', 'u_night', 'u_cloud']) this.SU[n] = gl.getUniformLocation(sky, n);
      this.skyBuf = this.buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]));
      // instance data: one dynamic buffer, regions per mesh
      this.instCap = 6144;
      this.instData = new Float32Array(this.instCap * 16);
      this.instBuf = this.buffer(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);
      for (let l = 3; l <= 6; l++) this.divisor(l, 1);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      gl.clearColor(0.5, 0.6, 0.7, 1);
      return true;
    }
    program(vs, fs, attrs) {
      const gl = this.gl;
      const sh = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { this.err = 'Shader error: ' + gl.getShaderInfoLog(s); console.error(this.err); return null; }
        return s;
      };
      const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
      if (!v || !f) return null;
      const p = gl.createProgram();
      gl.attachShader(p, v); gl.attachShader(p, f);
      attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { this.err = 'Link error: ' + gl.getProgramInfoLog(p); console.error(this.err); return null; }
      gl.deleteShader(v); gl.deleteShader(f);
      (this.progs || (this.progs = [])).push(p);
      return p;
    }
    buffer(target, data, usage) {
      const gl = this.gl, b = gl.createBuffer();
      gl.bindBuffer(target, b);
      gl.bufferData(target, data, usage || gl.STATIC_DRAW);
      this.buffers.push(b);
      return b;
    }
    // upload a Geo as a mesh {vb, ib, n}
    mesh(geo) {
      const gl = this.gl;
      if (!geo.ni) return null;
      const vb = this.buffer(gl.ARRAY_BUFFER, new Uint8Array(geo.buf, 0, geo.nv * 20));
      const ib = this.buffer(gl.ELEMENT_ARRAY_BUFFER, geo.idx.subarray(0, geo.ni));
      return { vb, ib, n: geo.ni, bounds: geo.bounds.slice() };
    }
    freeMesh(m) {
      if (!m) return;
      const gl = this.gl;
      gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib);
      this.buffers = this.buffers.filter((b) => b !== m.vb && b !== m.ib);
    }
    resize(w, h) { if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } }
    bindMesh(m) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vb);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
      gl.vertexAttribPointer(1, 4, gl.BYTE, true, 20, 12);
      gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
    }
    beginFrame() {
      const gl = this.gl;
      this.stats.draws = 0; this.stats.tris = 0;
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, this.cv.width, this.cv.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }
    uploadInstances(nFloats) {
      if (nFloats <= 0) return;
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.instData.subarray(0, nFloats));
    }
    // per view: set viewport, draw the sky, set the scene uniforms
    beginView(vx, vy, vw, vh, cam, env) {
      const gl = this.gl, U = this.U;
      gl.enable(gl.SCISSOR_TEST);
      gl.viewport(vx, vy, vw, vh); gl.scissor(vx, vy, vw, vh);
      // sky
      gl.useProgram(this.skyProg);
      const S = this.SU;
      gl.uniform3fv(S.u_f, cam.fwd); gl.uniform3fv(S.u_r, cam.right); gl.uniform3fv(S.u_u, cam.up);
      gl.uniform2f(S.u_tan, Math.tan(cam.fov / 2) * cam.aspect, Math.tan(cam.fov / 2));
      gl.uniform3fv(S.u_zen, env.zen); gl.uniform3fv(S.u_hor, env.hor); gl.uniform3fv(S.u_fogC, env.fog);
      gl.uniform3fv(S.u_sun, env.sun); gl.uniform3fv(S.u_sunC, env.sunDisk); gl.uniform1f(S.u_night, env.night); gl.uniform1f(S.u_cloud, env.cloud);
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
      gl.enableVertexAttribArray(0);
      for (let l = 1; l <= 6; l++) gl.disableVertexAttribArray(l);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.stats.draws++; this.stats.tris++;
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
      // scene
      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(U.u_vp, false, cam.vp);
      gl.uniform3f(U.u_eye, cam.x, cam.y, cam.z);
      gl.uniform3fv(U.u_sun, env.sun); gl.uniform3fv(U.u_sunCol, env.sunCol); gl.uniform3fv(U.u_amb, env.amb); gl.uniform3fv(U.u_gnd, env.gnd);
      gl.uniform2f(U.u_fogR, env.fogStart, env.fogEnd); gl.uniform1f(U.u_night, env.night); gl.uniform1f(U.u_time, env.time);
      gl.uniform3fv(U.u_fogC, env.fog); gl.uniform1f(U.u_wet, env.wet); gl.uniform3fv(U.u_skyRef, env.skyRef);
      gl.uniform4fv(U.u_hl, cam.hl); gl.uniform2fv(U.u_hlDir, cam.hlDir);
      gl.uniform1f(U.u_amode, 0);
      gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
      this.staticAttribs();
    }
    staticAttribs() {
      const gl = this.gl;
      for (let l = 3; l <= 6; l++) gl.disableVertexAttribArray(l);
      gl.vertexAttrib4f(3, 0, 0, 0, 0); gl.vertexAttrib4f(4, 0, 0, 0, 0); gl.vertexAttrib4f(5, 1, 1, 1, 1); gl.vertexAttrib4f(6, 1, 1, 1, 0);
      this.instMode = false;
    }
    drawStatic(m) {
      if (this.instMode) this.staticAttribs();
      this.bindMesh(m);
      this.gl.drawElements(this.gl.TRIANGLES, m.n, this.gl.UNSIGNED_SHORT, 0);
      this.stats.draws++; this.stats.tris += m.n / 3;
    }
    drawInstanced(m, firstInst, count) {
      if (count <= 0) return;
      const gl = this.gl;
      this.bindMesh(m);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
      if (!this.instMode) { for (let l = 3; l <= 6; l++) gl.enableVertexAttribArray(l); this.instMode = true; }
      const base = firstInst * 64;
      for (let k = 0; k < 4; k++) gl.vertexAttribPointer(3 + k, 4, gl.FLOAT, false, 64, base + k * 16);
      this.drawInst(m.n, count);
      this.stats.draws++; this.stats.tris += m.n / 3 * count;
    }
    blend(on) {
      const gl = this.gl;
      if (on) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.uniform1f(this.U.u_amode, 1); }
      else { gl.disable(gl.BLEND); gl.depthMask(true); gl.uniform1f(this.U.u_amode, 0); }
    }
    additive(on) {
      const gl = this.gl;
      if (on) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); }
      else { gl.disable(gl.BLEND); gl.depthMask(true); }
    }
    destroy() {
      const gl = this.gl;
      if (!gl) return;
      try {
        for (const b of this.buffers) gl.deleteBuffer(b);
        for (const p of this.progs || []) gl.deleteProgram(p);
        const ext = gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
      } catch (e) { /* ignore */ }
      this.cv.removeEventListener('webglcontextlost', this.onLost);
      this.cv.removeEventListener('webglcontextrestored', this.onRestored);
      this.buffers = []; this.ok = false;
    }
  }

  // ------------------------------------------------------------------
  //  Port Solace: the seeded city
  // ------------------------------------------------------------------
  const TS = 4, CELLT = 16, NC = 20, NT = NC * CELLT, WORLD = NT * TS, NN = NC + 1;
  const CHT = 32, NCH = NT / CHT, CHW = CHT * TS;
  const WATER_Y = -0.8;
  const T_WATER = 0, T_ROAD = 1, T_SIDE = 2, T_LOT = 3, T_GRASS = 4, T_SAND = 5, T_PLAZA = 6, T_BRIDGE = 7, T_PIER = 8, T_DOCK = 9;
  // district codes
  const D_WATER = 0, D_GLASS = 1, D_NEON = 2, D_SALT = 3, D_IRON = 4, D_VERD = 5, D_OLD = 6, D_BEACH = 7, D_RES = 8;
  const DISTRICTS = [
    null,
    { name: 'Glasswater', col: '#7fd8ff', mm: '#5c6f86' },
    { name: 'Neon Mile', col: '#ff5ad8', mm: '#6a4f7c' },
    { name: 'Saltline', col: '#ffd27a', mm: '#8a7a5e' },
    { name: 'Ironyard', col: '#ff9a4a', mm: '#6b625a' },
    { name: 'Verdant Heights', col: '#8dff8a', mm: '#4d6e4a' },
    { name: 'Old Quarter', col: '#ffb08a', mm: '#77625c' },
    { name: 'Saltline Beach', col: '#ffe9a0', mm: '#c9b27a' },
  ];
  const DMAP = [
    '~~~~~~~~~~~~~~~~~~~~',
    '~~VVVVVVVVVVV~~~~~~~',
    'BVVVVRRVVVVVV~~~~~~~',
    'BSVVVRRVVVVNN~IIII~~',
    'BSVVVVVVVNNNN~IIII~~',
    'BSGGGGGGNNNNN~IIII~~',
    'BSGGGGGGNNNNN~IIII~~',
    'BSGGGGGGNNNNN~IIII~~',
    'BSSGGGGGNNNNO~IIII~~',
    'BSSGGGGOOONNO~IIII~~',
    'BSSOOOOOOOOOO~IIII~~',
    'BSSOOOOOOOOOO~IIII~~',
    'BSSOOOOOOOOOO~IIII~~',
    'BSOOOOOOOOOOO~~~~~~~',
    'BSOOOOOOOOOOO~~~~~~~',
    '~SOOOOOOOOOOO~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~',
  ];
  const DCODE = { '~': D_WATER, G: D_GLASS, N: D_NEON, S: D_SALT, I: D_IRON, V: D_VERD, O: D_OLD, B: D_BEACH, R: D_RES };
  const BRIDGE_ROWS = [4, 8, 12];
  const BR_X0 = 13 * 64 + 8, BR_X1 = 14 * 64 - 8;
  // prop kinds (smashable, drawn instanced)
  const P_LAMP = 0, P_LIGHT = 1, P_HYDRANT = 2, P_BIN = 3, P_BENCH = 4, P_CONE = 5, P_BARRIER = 6, P_NEWS = 7;

  class City {
    constructor(seed) {
      const R = this.rng = seeded(seed);
      this.cell = new Uint8Array(NC * NC);
      for (let z = 0; z < NC; z++) for (let x = 0; x < NC; x++) this.cell[x + z * NC] = DCODE[DMAP[z][x]];
      this.tt = new Uint8Array(NT * NT);
      this.solid = new Uint8Array(NT * NT);   // 1 building, 2 rail (water edge), 3 pole/tree
      this.top = new Float32Array(NT * NT);   // top of the solid thing
      this.bh = new Uint8Array(NT * NT);      // building height (line of sight, camera)
      this.cover = new Uint8Array(NT * NT);   // roofed: hides from drones
      this.rampAt = new Int16Array(NT * NT).fill(-1);
      this.buildings = []; this.props = []; this.ramps = []; this.places = {}; this.parking = []; this.garages = [];
      this.trees = []; this.extras = []; this.covers = [];
      this.genRoads(R);
      this.genTiles(R);
      this.genBlocks(R);
      this.genStreetProps(R);
      this.genRamps(R);
      this.chunkProps = [];
      for (let i = 0; i < NCH * NCH; i++) this.chunkProps.push([]);
      this.props.forEach((p, i) => { const k = this.chunkOf(p.x, p.z); if (k >= 0) this.chunkProps[k].push(i); });
    }
    cellAt(cx, cz) { return cx < 0 || cz < 0 || cx >= NC || cz >= NC ? D_WATER : this.cell[cx + cz * NC]; }
    isTown(d) { return d !== D_WATER && d !== D_BEACH && d !== D_RES; }
    chunkOf(x, z) { const kx = Math.floor(x / CHW), kz = Math.floor(z / CHW); return kx < 0 || kz < 0 || kx >= NCH || kz >= NCH ? -1 : kx + kz * NCH; }

    // ---------- road graph ----------
    genRoads(R) {
      // edges: list {a, b (node ids), h (horizontal), hw (highway), bridge, cov}
      this.edges = []; this.adj = []; for (let i = 0; i < NN * NN; i++) this.adj.push([]);
      const want = (d1, d2) => {
        const t1 = this.isTown(d1), t2 = this.isTown(d2);
        if (t1 && t2) return 2;
        if (t1 || t2) return 1;
        return 0;
      };
      const cand = [];
      for (let j = 0; j <= NC; j++) for (let i = 0; i < NC; i++) {
        const d1 = this.cellAt(i, j - 1), d2 = this.cellAt(i, j);
        let w = want(d1, d2), br = false;
        if (i === 13 && BRIDGE_ROWS.includes(j)) { w = 1; br = true; }
        if (w) cand.push({ a: i + j * NN, b: i + 1 + j * NN, h: true, kind: w, d1, d2, bridge: br });
      }
      for (let j = 0; j < NC; j++) for (let i = 0; i <= NC; i++) {
        const d1 = this.cellAt(i - 1, j), d2 = this.cellAt(i, j);
        const w = want(d1, d2);
        if (w) cand.push({ a: i + j * NN, b: i + (j + 1) * NN, h: false, kind: w, d1, d2, bridge: false });
      }
      const rem = { [D_VERD]: 0.42, [D_IRON]: 0.3, [D_OLD]: 0.14, [D_SALT]: 0.12, [D_NEON]: 0.06, [D_GLASS]: 0.08 };
      for (const e of cand) {
        e.on = true;
        e.hw = e.kind === 1 && e.d1 !== D_RES && e.d2 !== D_RES && !e.bridge;
        if (e.bridge) e.hw = true;
      }
      const deg = new Int16Array(NN * NN);
      for (const e of cand) { deg[e.a]++; deg[e.b]++; }
      const connected = () => {
        const seen = new Uint8Array(NN * NN); const adj = new Map();
        for (const e of cand) if (e.on) { (adj.get(e.a) || adj.set(e.a, []).get(e.a)).push(e.b); (adj.get(e.b) || adj.set(e.b, []).get(e.b)).push(e.a); }
        const start = adj.keys().next().value; const st = [start]; seen[start] = 1; let n = 1;
        while (st.length) { const v = st.pop(); for (const w of adj.get(v)) if (!seen[w]) { seen[w] = 1; n++; st.push(w); } }
        return n === adj.size;
      };
      const order = cand.filter((e) => e.kind === 2);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      for (const e of order) {
        const p = Math.max(rem[e.d1] || 0, rem[e.d2] || 0);
        if (R() >= p) continue;
        if (deg[e.a] <= 2 || deg[e.b] <= 2) continue;
        e.on = false;
        if (!connected()) { e.on = true; continue; }
        deg[e.a]--; deg[e.b]--;
      }
      for (const e of cand) if (e.on) {
        e.id = this.edges.length;
        const ax = (e.a % NN) * 64, az = Math.floor(e.a / NN) * 64, bx = (e.b % NN) * 64, bz = Math.floor(e.b / NN) * 64;
        Object.assign(e, { ax, az, bx, bz, len: 64 });
        this.edges.push(e);
        this.adj[e.a].push(e); this.adj[e.b].push(e);
      }
      this.nodeDeg = new Uint8Array(NN * NN);
      for (let i = 0; i < NN * NN; i++) this.nodeDeg[i] = this.adj[i].length;
      // traffic lights at big junctions
      this.lights = new Map();
      for (let i = 0; i < NN * NN; i++) {
        if (this.adj[i].length >= 3 && R() < 0.75) this.lights.set(i, { node: i, t: R() * 16, flip: 0 });
      }
    }
    nodeX(n) { return (n % NN) * 64; }
    nodeZ(n) { return Math.floor(n / NN) * 64; }
    other(e, n) { return e.a === n ? e.b : e.a; }
    edgeBetween(a, b) { for (const e of this.adj[a]) if (e.a === b || e.b === b) return e; return null; }
    nearestNode(x, z) {
      const i = clamp(Math.round(x / 64), 0, NC), j = clamp(Math.round(z / 64), 0, NC);
      let best = -1, bd = 1e9;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a > NC || b > NC) continue;
        const n = a + b * NN;
        if (!this.adj[n].length) continue;
        const d = Math.hypot(a * 64 - x, b * 64 - z);
        if (d < bd) { bd = d; best = n; }
      }
      if (best < 0) { // far from roads: scan
        for (let n = 0; n < NN * NN; n++) if (this.adj[n].length) { const d = Math.hypot(this.nodeX(n) - x, this.nodeZ(n) - z); if (d < bd) { bd = d; best = n; } }
      }
      return best;
    }
    // nearest point on any road edge (for spawning/respawning)
    nearestEdge(x, z) {
      let best = null, bd = 1e9, bs = 0;
      const i0 = Math.floor(x / 64), j0 = Math.floor(z / 64);
      for (let dj = -1; dj <= 2; dj++) for (let di = -1; di <= 2; di++) {
        const n = i0 + di + (j0 + dj) * NN;
        if (i0 + di < 0 || j0 + dj < 0 || i0 + di > NC || j0 + dj > NC) continue;
        for (const e of this.adj[n]) {
          const dx = e.bx - e.ax, dz = e.bz - e.az;
          const s = clamp(((x - e.ax) * dx + (z - e.az) * dz) / 4096, 0, 1);
          const d = Math.hypot(e.ax + dx * s - x, e.az + dz * s - z);
          if (d < bd) { bd = d; best = e; bs = s; }
        }
      }
      return best ? { e: best, s: bs, d: bd } : null;
    }
    // BFS path of node ids from a to b
    path(a, b) {
      if (a < 0 || b < 0) return null;
      if (a === b) return [a];
      const prev = new Int32Array(NN * NN).fill(-1); prev[a] = a;
      const q = [a]; let qi = 0;
      while (qi < q.length) {
        const v = q[qi++];
        if (v === b) break;
        for (const e of this.adj[v]) { const w = this.other(e, v); if (prev[w] < 0) { prev[w] = v; q.push(w); } }
      }
      if (prev[b] < 0) return null;
      const out = [b]; let v = b;
      while (v !== a) { v = prev[v]; out.push(v); }
      return out.reverse();
    }

    // ---------- tiles ----------
    T(tx, tz) { return tx < 0 || tz < 0 || tx >= NT || tz >= NT ? -1 : tx + tz * NT; }
    genTiles(R) {
      const tt = this.tt;
      for (let tz = 0; tz < NT; tz++) for (let tx = 0; tx < NT; tx++) {
        const d = this.cell[(tx >> 4) + (tz >> 4) * NC];
        let t = T_WATER;
        if (this.isTown(d)) t = T_LOT;
        else if (d === D_BEACH) { const lx = tx & 15; t = lx < 5 ? T_WATER : lx >= 12 ? T_PIER : T_SAND; }
        tt[tx + tz * NT] = t;
      }
      // piers off the beach
      this.piers = [];
      for (const cz of [4, 8, 12]) {
        const z0 = cz * 16 + 7;
        for (let tz = z0; tz <= z0 + 1; tz++) for (let tx = 0; tx < 5; tx++) tt[tx + tz * NT] = T_PIER;
        this.piers.push({ x: 0, z: z0 * TS + TS, len: 20 });
      }
      // roads
      for (const e of this.edges) {
        const i = e.a % NN, j = Math.floor(e.a / NN);
        if (e.h) {
          for (let tz = 16 * j - 2; tz <= 16 * j + 1; tz++) for (let tx = 16 * i - 2; tx <= 16 * i + 17; tx++) this.setRoad(tx, tz, e);
        } else {
          for (let tx = 16 * i - 2; tx <= 16 * i + 1; tx++) for (let tz = 16 * j - 2; tz <= 16 * j + 17; tz++) this.setRoad(tx, tz, e);
        }
      }
      // sidewalks: town tiles next to a road
      for (let tz = 0; tz < NT; tz++) for (let tx = 0; tx < NT; tx++) {
        const k = tx + tz * NT;
        if (tt[k] !== T_LOT) continue;
        let near = false;
        for (let dz = -1; dz <= 1 && !near; dz++) for (let dx = -1; dx <= 1; dx++) { const n = this.T(tx + dx, tz + dz); if (n >= 0 && (tt[n] === T_ROAD || tt[n] === T_BRIDGE)) { near = true; break; } }
        if (near) tt[k] = T_SIDE;
      }
      // Ironyard yards are concrete docks
      for (let tz = 0; tz < NT; tz++) for (let tx = 0; tx < NT; tx++) {
        const k = tx + tz * NT;
        if (tt[k] === T_LOT && this.cell[(tx >> 4) + (tz >> 4) * NC] === D_IRON) tt[k] = T_DOCK;
      }
    }
    setRoad(tx, tz, e) {
      const k = this.T(tx, tz);
      if (k < 0) return;
      const t = this.tt[k];
      if (e.bridge && (t === T_WATER) && tx * TS >= BR_X0 - 0.1 && tx * TS < BR_X1) this.tt[k] = T_BRIDGE;
      else if (t !== T_BRIDGE) this.tt[k] = T_ROAD;
    }
    finishSolids() {
      // rails along water next to hard ground; tops for collision
      const tt = this.tt;
      for (let tz = 0; tz < NT; tz++) for (let tx = 0; tx < NT; tx++) {
        const k = tx + tz * NT;
        if (tt[k] !== T_WATER) continue;
        let rail = false, h = 0;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = this.T(tx + dx, tz + dz);
          if (n < 0) continue;
          const t = tt[n];
          if (t === T_ROAD || t === T_SIDE || t === T_LOT || t === T_DOCK || t === T_PLAZA || t === T_GRASS || t === T_BRIDGE) {
            rail = true;
            if (t === T_BRIDGE) h = Math.max(h, this.bridgeH((tx + dx) * TS + 2));
          }
        }
        if (rail) { this.solid[k] = 2; this.top[k] = h + 1.1; }
      }
    }
    bridgeH(x) { const t = (x - BR_X0) / (BR_X1 - BR_X0); return t <= 0 || t >= 1 ? 0 : 4.5 * Math.sin(Math.PI * t); }
    tileH(t, x) {
      switch (t) {
        case T_ROAD: return 0;
        case T_BRIDGE: return this.bridgeH(x);
        case T_SAND: return 0.05;
        case T_PIER: return 0.3;
        case T_WATER: return -3;
        default: return 0.12;
      }
    }
    // ground height for physics
    groundH(x, z) {
      const tx = Math.floor(x / TS), tz = Math.floor(z / TS);
      if (tx < 0 || tz < 0 || tx >= NT || tz >= NT) return -3;
      const k = tx + tz * NT;
      const ri = this.rampAt[k];
      let h = this.tileH(this.tt[k], x);
      if (ri >= 0) { const rh = this.rampH(this.ramps[ri], x, z); if (rh > h) h = rh; }
      return h;
    }
    rampH(r, x, z) {
      const dx = x - r.x, dz = z - r.z;
      const al = dx * r.fx + dz * r.fz, lat = dx * r.fz - dz * r.fx;
      if (al < 0 || al > r.len || Math.abs(lat) > r.w / 2) return -9;
      return r.h * al / r.len;
    }
    ttAt(x, z) { const k = this.T(Math.floor(x / TS), Math.floor(z / TS)); return k < 0 ? T_WATER : this.tt[k]; }
    isWater(x, z) { return this.ttAt(x, z) === T_WATER; }
    coveredAt(x, z) { const k = this.T(Math.floor(x / TS), Math.floor(z / TS)); return k >= 0 && this.cover[k] > 0; }
    distAt(x, z) { return this.cellAt(Math.floor(x / 64), Math.floor(z / 64)); }
    // line of sight between two points (buildings only)
    los(x0, y0, z0, x1, y1, z1) {
      const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 3);
      for (let i = 1; i < n; i++) {
        const t = i / n, k = this.T(Math.floor((x0 + (x1 - x0) * t) / TS), Math.floor((z0 + (z1 - z0) * t) / TS));
        if (k >= 0 && this.bh[k] > y0 + (y1 - y0) * t) return false;
      }
      return true;
    }

    // ---------- blocks: buildings, parks, landmarks ----------
    core(cx, cz) { return { x0: cx * 16 + 3, z0: cz * 16 + 3, x1: cx * 16 + 13, z1: cz * 16 + 13 }; } // tiles [x0,x1)
    addBuilding(x0, z0, x1, z1, h, style, col, extra) {
      const b = Object.assign({ x0, z0, x1, z1, h, style, col }, extra || {});
      this.buildings.push(b);
      for (let tz = z0; tz < z1; tz++) for (let tx = x0; tx < x1; tx++) {
        const k = tx + tz * NT;
        this.solid[k] = 1; this.top[k] = h; this.bh[k] = Math.min(255, Math.ceil(h));
      }
      return b;
    }
    tree(x, z, kind, s) {
      const tx = Math.floor(x / TS), tz = Math.floor(z / TS), k = this.T(tx, tz);
      if (k < 0 || this.solid[k]) return;
      const t = this.tt[k];
      if (t === T_ROAD || t === T_WATER || t === T_BRIDGE) return;
      this.trees.push({ x: tx * TS + 2, z: tz * TS + 2, kind, s: s || 1 });
      this.solid[k] = 3; this.top[k] = 6;
    }
    sideOf(cx, cz) {
      // a side of the cell that faces an existing road: N,S,W,E
      const n = (i, j) => i + j * NN;
      const out = [];
      if (this.edgeBetween(n(cx, cz), n(cx + 1, cz))) out.push('N');
      if (this.edgeBetween(n(cx, cz + 1), n(cx + 1, cz + 1))) out.push('S');
      if (this.edgeBetween(n(cx, cz), n(cx, cz + 1))) out.push('W');
      if (this.edgeBetween(n(cx + 1, cz), n(cx + 1, cz + 1))) out.push('E');
      return out;
    }
    // a point on the sidewalk in front of a cell, and on the road beyond it
    front(cx, cz, side) {
      const mx = cx * 64 + 32, mz = cz * 64 + 32;
      const o = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] }[side];
      return { x: mx + o[0] * 22, z: mz + o[1] * 22, rx: mx + o[0] * 34, rz: mz + o[1] * 34, yaw: Math.atan2(o[0], o[1]), side };
    }
    genBlocks(R) {
      const P = this.places;
      // fixed places
      const fixed = {
        '4,6': 'plaza', '5,6': 'halo', '7,13': 'safehouse', '9,2': 'villa', '6,10': 'park', '3,11': 'paint', '10,6': 'paint', '16,9': 'paint',
        '15,5': 'yard', '16,11': 'yard', '11,4': 'relay', '9,6': 'arcade', '5,13': 'park', '2,6': 'parking', '8,11': 'parking', '11,7': 'parking', '15,7': 'depot', '8,3': 'hill', '3,3': 'hill', '11,2': 'hill',
        '7,8': 'garage', '10,9': 'garage', '3,9': 'garage', '12,12': 'garage', '15,3': 'garage', '4,2': 'parking',
      };
      for (let cz = 0; cz < NC; cz++) for (let cx = 0; cx < NC; cx++) {
        const d = this.cellAt(cx, cz);
        if (!this.isTown(d)) continue;
        const key = cx + ',' + cz;
        let kind = fixed[key] || '';
        if (!kind) {
          const r = R();
          if (d === D_GLASS && r < 0.12) kind = 'plaza';
          else if (d === D_OLD && r < 0.12) kind = 'park';
          else if (d === D_VERD && r < 0.15) kind = 'hill';
          else if ((d === D_OLD || d === D_SALT || d === D_NEON) && r > 0.93) kind = 'parking';
        }
        this.block(R, cx, cz, d, kind);
      }
      this.finishSolids();
      // respawn points (clinics) and paint shops
      P.clinics = [P.safehouse, this.front(4, 9, this.sideOf(4, 9)[0] || 'N'), this.front(10, 5, this.sideOf(10, 5)[0] || 'N'), this.front(15, 6, this.sideOf(15, 6)[0] || 'W'), this.front(6, 3, this.sideOf(6, 3)[0] || 'S'), this.front(2, 12, this.sideOf(2, 12)[0] || 'N')].filter((c) => this.ttAt(c.x, c.z) !== T_WATER && this.ttAt(c.rx, c.rz) !== T_WATER);
    }
    block(R, cx, cz, d, kind) {
      const c = this.core(cx, cz), P = this.places;
      const sides = this.sideOf(cx, cz);
      const side = sides.length ? sides[Math.floor(R() * sides.length)] : 'N';
      const fill = (t, x0, z0, x1, z1) => { for (let tz = z0; tz < z1; tz++) for (let tx = x0; tx < x1; tx++) this.tt[tx + tz * NT] = t; };
      const wx = (tx) => tx * TS, B = (x0, z0, x1, z1, h, st, col, ex) => this.addBuilding(c.x0 + x0, c.z0 + z0, c.x0 + x1, c.z0 + z1, h, st, col, ex);
      const ccx = cx * 64 + 32, ccz = cz * 64 + 32;
      const treeRing = (kindT, n) => { for (let i = 0; i < n; i++) this.tree(wx(c.x0) + R() * 40, wx(c.z0) + R() * 40, kindT, 0.8 + R() * 0.5); };
      void wx;
      if (kind === 'plaza') {
        fill(T_PLAZA, c.x0 - 1, c.z0 - 1, c.x1 + 1, c.z1 + 1);
        this.extras.push({ t: 'fountain', x: ccx, z: ccz, holo: true });
        for (let tz = cz * 16 + 6; tz < cz * 16 + 10; tz++) for (let tx = cx * 16 + 6; tx < cx * 16 + 10; tx++) { this.solid[tx + tz * NT] = 3; this.top[tx + tz * NT] = 1; }
        for (const [ox, oz] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) this.tree(ccx + ox, ccz + oz, 1, 1);
        if (!P.plaza) P.plaza = { x: ccx, z: ccz + 12, cx, cz };
        return;
      }
      if (kind === 'park') {
        fill(T_GRASS, c.x0 - 1, c.z0 - 1, c.x1 + 1, c.z1 + 1);
        if (!P.clock) { this.extras.push({ t: 'clock', x: ccx, z: ccz }); this.addBuilding(cx * 16 + 7, cz * 16 + 7, cx * 16 + 9, cz * 16 + 9, 26, 'clock', 0xc9a27a); P.clock = { x: ccx, z: ccz }; }
        else this.extras.push({ t: 'pond', x: ccx, z: ccz });
        treeRing(0, 14);
        return;
      }
      if (kind === 'hill') {
        // a grassy hill with a villa or a radio mast on top (solid scenery)
        fill(T_GRASS, c.x0 - 1, c.z0 - 1, c.x1 + 1, c.z1 + 1);
        const b = B(1, 1, 9, 9, 14, 'hill', 0x5f9a4a);
        b.mast = !P.mast; if (b.mast) P.mast = { x: ccx, z: ccz };
        treeRing(0, 6);
        return;
      }
      if (kind === 'parking') {
        fill(T_LOT, c.x0, c.z0, c.x1, c.z1);
        this.extras.push({ t: 'parkinglot', x0: wx(c.x0), z0: wx(c.z0), x1: wx(c.x1), z1: wx(c.z1) });
        for (let i = 0; i < 6; i++) this.parking.push({ x: wx(c.x0) + 6 + (i % 3) * 14, z: wx(c.z0) + 10 + Math.floor(i / 3) * 20, yaw: Math.floor(i / 3) ? Math.PI : 0, d });
        return;
      }
      if (kind === 'garage') {
        // multi-storey car park: open sides, roofed (lose the drones in here)
        this.covers.push({ x0: wx(c.x0), z0: wx(c.z0), x1: wx(c.x1), z1: wx(c.z1), h: 7 });
        for (let tz = c.z0; tz < c.z1; tz++) for (let tx = c.x0; tx < c.x1; tx++) this.cover[tx + tz * NT] = 1;
        for (const [tx, tz] of [[c.x0 + 2, c.z0 + 2], [c.x1 - 3, c.z0 + 2], [c.x0 + 2, c.z1 - 3], [c.x1 - 3, c.z1 - 3]]) { const k = tx + tz * NT; this.solid[k] = 3; this.top[k] = 8; this.bh[k] = 7; }
        for (let i = 0; i < 3; i++) this.parking.push({ x: wx(c.x0) + 10 + i * 10, z: ccz, yaw: 0, d });
        return;
      }
      const fr = this.front(cx, cz, side);
      if (kind === 'safehouse') {
        B(1, 1, 9, 9, 7, 'garageLux', 0x6a4a5a, { side });
        P.safehouse = Object.assign(fr, { cx, cz, name: "Mama Lux's garage" });
        this.garages.push({ x: fr.x, z: fr.z, kind: 'lux', side });
        treeRing(0, 3);
        return;
      }
      if (kind === 'paint') {
        B(1, 1, 9, 9, 8, 'paintshop', 0x3a3f52, { side });
        (P.paint || (P.paint = [])).push(Object.assign(fr, { cx, cz }));
        this.garages.push({ x: fr.x, z: fr.z, kind: 'paint', side });
        return;
      }
      if (kind === 'halo') {
        B(0, 0, 10, 10, 10, 'podium', 0xdfe6ee);
        B(2, 2, 8, 8, 190, 'halo', 0xe8eef6);
        P.halo = Object.assign(fr, { cx, cz });
        return;
      }
      if (kind === 'villa') {
        fill(T_GRASS, c.x0, c.z0, c.x1, c.z1);
        B(1, 2, 9, 7, 9, 'villa', 0xf4efe6, { big: true });
        this.extras.push({ t: 'pool', x0: wx(c.x0 + 2), z0: wx(c.z0 + 7) + 2, x1: wx(c.x0 + 8), z1: wx(c.z0 + 9) + 2 });
        P.villa = Object.assign(fr, { cx, cz });
        treeRing(1, 6);
        return;
      }
      if (kind === 'yard' || kind === 'depot') {
        B(0, 0, 10, 5, 12, 'warehouse', kind === 'depot' ? 0x4a6a8a : 0x8a4a3a);
        this.containers(R, c.x0 + 1, c.z0 + 6, c.x1 - 1, c.z1);
        if (kind === 'depot') P.depot = Object.assign(this.front(cx, cz, side), { cx, cz });
        else (P.yards || (P.yards = [])).push(Object.assign(this.front(cx, cz, side), { cx, cz }));
        return;
      }
      if (kind === 'relay') {
        B(1, 1, 5, 9, 18, 'neon', 0x3a2a4a, { side });
        B(6, 1, 9, 9, 12, 'neon', 0x2a3a4a, { side });
        return;
      }
      if (kind === 'arcade') {
        B(0, 0, 10, 10, 14, 'arcade', 0x2a1a3a, { side });
        P.arcade = Object.assign(fr, { cx, cz });
        return;
      }
      switch (d) {
        case D_GLASS: {
          const cols = [0x8fb8d8, 0x6aa0c8, 0xa8c4d8, 0x5a8aa8, 0x9ad0d0, 0xb8b8c8];
          if (R() < 0.6) {
            B(0, 0, 10, 10, 9 + R() * 4, 'podium', 0xc8ccd4);
            B(1, 1, 9, 9, 50 + R() * 90, 'tower', cols[Math.floor(R() * cols.length)], { tiers: R() < 0.5, roof: Math.floor(R() * 3) });
          } else {
            B(0, 0, 10, 4, 35 + R() * 50, 'tower', cols[Math.floor(R() * cols.length)], { roof: Math.floor(R() * 3) });
            B(0, 6, 10, 10, 25 + R() * 60, 'tower', cols[Math.floor(R() * cols.length)], { roof: Math.floor(R() * 3) });
            this.tree(ccx - 12, ccz + 2, 1); this.tree(ccx + 12, ccz + 2, 1);
          }
          break;
        }
        case D_NEON: {
          const cols = [0x3a2a4a, 0x2a2a3a, 0x4a2a3a, 0x2a3a4a, 0x3a3a2a];
          const n = 2 + Math.floor(R() * 2), w = 10 / n, along = R() < 0.5;
          for (let i = 0; i < n; i++) {
            const a0 = Math.round(i * w), a1 = Math.round((i + 1) * w) - (i < n - 1 ? 1 : 0);
            const h = 10 + R() * 22;
            if (along) B(a0, 0, a1, 10, h, 'neon', cols[Math.floor(R() * cols.length)], { side, sign: Math.floor(R() * 5) });
            else B(0, a0, 10, a1, h, 'neon', cols[Math.floor(R() * cols.length)], { side, sign: Math.floor(R() * 5) });
          }
          break;
        }
        case D_SALT: {
          const cols = [0xffd6a8, 0xa8e6ff, 0xffb8c8, 0xc8ffd0, 0xfff0a8, 0xffffff];
          for (const [x0, z0, x1, z1] of [[0, 0, 4, 4], [6, 0, 10, 4], [0, 6, 4, 10], [6, 6, 10, 10]]) {
            if (R() < 0.85) B(x0, z0, x1, z1, 5 + R() * 6, 'house', cols[Math.floor(R() * cols.length)], { flat: true });
          }
          for (let i = 0; i < 4; i++) this.tree(ccx + (R() - 0.5) * 8, ccz + (R() - 0.5) * 40, 1, 1);
          break;
        }
        case D_IRON: {
          const cols = [0x8a5a3a, 0x5a6a7a, 0x7a7a6a, 0x6a4a3a, 0x3a5a6a];
          if (R() < 0.6) { B(0, 0, 10, 6, 10 + R() * 5, 'warehouse', cols[Math.floor(R() * cols.length)]); this.containers(R, c.x0 + 1, c.z0 + 7, c.x1 - 1, c.z1); }
          else { this.containers(R, c.x0, c.z0, c.x1, c.z1 - 5); B(0, 6, 10, 10, 9 + R() * 4, 'warehouse', cols[Math.floor(R() * cols.length)]); }
          break;
        }
        case D_VERD: {
          fill(T_GRASS, c.x0, c.z0, c.x1, c.z1);
          const cols = [0xf4efe6, 0xe8e0d0, 0xd8e4e8, 0xf0e0d0];
          if (R() < 0.5) B(2, 2, 8, 8, 6 + R() * 4, 'villa', cols[Math.floor(R() * cols.length)]);
          else { B(0, 1, 4, 5, 6 + R() * 3, 'villa', cols[Math.floor(R() * cols.length)]); B(6, 5, 10, 9, 6 + R() * 3, 'villa', cols[Math.floor(R() * cols.length)]); }
          treeRing(0, 7);
          break;
        }
        case D_OLD: default: {
          const cols = [0xb8664a, 0xc8a078, 0xd8c8a0, 0x9a7a6a, 0xe0b090, 0xa8b8a0, 0xc87860];
          for (const [x0, z0, x1, z1] of [[0, 0, 4, 4], [6, 0, 10, 4], [0, 6, 4, 10], [6, 6, 10, 10]]) {
            if (R() < 0.8) B(x0, z0, x1, z1, 6 + R() * 7, 'house', cols[Math.floor(R() * cols.length)], { gable: R() < 0.6 });
          }
          for (let i = 0; i < 3; i++) this.tree(ccx + (R() - 0.5) * 6, ccz + (R() - 0.5) * 6, 0, 1);
          break;
        }
      }
    }
    containers(R, x0, z0, x1, z1) {
      const cols = [0xc83a2a, 0x2a6ac8, 0x2a9a5a, 0xe8a02a, 0x8a3ac8, 0xd8d8d8];
      for (let tz = z0; tz + 1 < z1; tz += 2) for (let tx = x0; tx + 1 < x1; tx += 3) {
        if (R() < 0.35) continue;
        const h = 2.6 * (1 + Math.floor(R() * 3));
        this.addBuilding(tx, tz, Math.min(x1, tx + 2), tz + 1, h, 'container', cols[Math.floor(R() * cols.length)]);
      }
    }
    // ---------- street furniture ----------
    genStreetProps(R) {
      const props = this.props, tt = this.tt;
      const addP = (kind, x, z, yaw, ex) => { props.push(Object.assign({ kind, x, z, yaw, alive: true, ox: x, oz: z, t: 0 }, ex || {})); };
      for (const e of this.edges) {
        if (e.bridge) continue;
        const dx = (e.bx - e.ax) / 64, dz = (e.bz - e.az) / 64, rx = -dz, rz = dx;
        for (const s of [-1, 1]) {
          for (let k = 0; k < 3; k++) {
            const along = 14 + k * 18 + (e.hw ? 0 : R() * 4);
            const x = e.ax + dx * along + rx * s * 9, z = e.az + dz * along + rz * s * 9;
            const t = this.ttAt(x, z);
            if (t !== T_SIDE && t !== T_PIER && t !== T_SAND) continue;
            if (this.solid[this.T(Math.floor(x / TS), Math.floor(z / TS))]) continue;
            addP(P_LAMP, x, z, Math.atan2(-rx * s, -rz * s));
          }
          if (!e.hw && R() < 0.35) {
            const along = 20 + R() * 24, x = e.ax + dx * along + rx * s * 9.4, z = e.az + dz * along + rz * s * 9.4;
            if (this.ttAt(x, z) === T_SIDE) addP(pick([P_HYDRANT, P_BIN, P_BENCH, P_NEWS]), x, z, Math.atan2(-rx * s, -rz * s));
          }
        }
      }
      // traffic lights at the corners of light-controlled junctions
      for (const [n, L] of this.lights) {
        const x = this.nodeX(n), z = this.nodeZ(n);
        L.props = [];
        for (const [ox, oz, yaw] of [[-9.2, -9.2, 0], [9.2, 9.2, Math.PI]]) {
          if (this.ttAt(x + ox, z + oz) !== T_SIDE) continue;
          L.props.push(props.length);
          addP(P_LIGHT, x + ox, z + oz, yaw, { node: n });
        }
      }
      void tt;
    }
    genRamps(R) {
      // stunt ramps on long straight roads
      const cands = this.edges.filter((e) => !e.bridge && this.nodeDeg[e.a] >= 2);
      const want = [[2, 9], [4, 5], [8, 12], [11, 6], [15, 6], [6, 3], [9, 14], [1, 12], [10, 10]];
      const used = new Set();
      let id = 0;
      for (const [cx, cz] of want) {
        let best = null, bd = 1e9;
        for (const e of cands) {
          if (used.has(e)) continue;
          const mx = (e.ax + e.bx) / 2, mz = (e.az + e.bz) / 2, d = Math.hypot(mx - cx * 64, mz - cz * 64);
          if (d < bd) { bd = d; best = e; }
        }
        if (!best) continue;
        used.add(best);
        const dir = R() < 0.5 ? 1 : -1;
        const dx = (best.bx - best.ax) / 64 * dir, dz = (best.bz - best.az) / 64 * dir;
        const sx = dir > 0 ? best.ax : best.bx, sz = dir > 0 ? best.az : best.bz;
        const rx = -dz, rz = dx;
        const r = { id: id++, x: sx + dx * 22 + rx * 6, z: sz + dz * 22 + rz * 6, fx: dx, fz: dz, len: 9, w: 4.6, h: 2.2, yaw: Math.atan2(dx, dz), edge: best.id };
        r.tx = r.x + dx * 9 + dx * 42; r.tz = r.z + dz * 9 + dz * 42;
        this.ramps.push(r);
        this.markRamp(r);
      }
    }
    markRamp(r) {
      for (let a = 0; a <= r.len; a += 1) for (let l = -r.w / 2; l <= r.w / 2; l += 1) {
        const x = r.x + r.fx * a + r.fz * l, z = r.z + r.fz * a - r.fx * l;
        const k = this.T(Math.floor(x / TS), Math.floor(z / TS));
        if (k >= 0) this.rampAt[k] = this.ramps.indexOf(r);
      }
    }
  }

  // ------------------------------------------------------------------
  //  Chunk geometry: main (ground + buildings), detail (markings, trees,
  //  rails, small stuff; drawn near only) and glow (additive night light)
  // ------------------------------------------------------------------
  const GROUND_COL = {
    [T_ROAD]: 0x3c3f47, [T_SIDE]: 0xb4b0a8, [T_GRASS]: 0x5e9a44, [T_SAND]: 0xe6d29a, [T_PLAZA]: 0xd4ccc0,
    [T_BRIDGE]: 0x45474e, [T_PIER]: 0x9a6c46, [T_DOCK]: 0x8c8b86,
  };
  const LOT_COL = { [D_GLASS]: 0xa8acb4, [D_NEON]: 0x5e5866, [D_SALT]: 0xdccaa4, [D_IRON]: 0x8c8b86, [D_VERD]: 0x6aa050, [D_OLD]: 0x7c9e5e };
  const SIDE_COL = { [D_NEON]: 0x8a8494, [D_GLASS]: 0xc4c4c8, [D_IRON]: 0x9a968e };
  const NEON = [0xff3fa4, 0x2ae8ff, 0xffe03a, 0x7dff5a, 0xb05aff, 0xff7a2a];

  City.prototype.tileColor = function (k, tx, tz) {
    const t = this.tt[k], d = this.cell[(tx >> 4) + (tz >> 4) * NC];
    if (t === T_LOT) return LOT_COL[d] || 0x9a9488;
    if (t === T_SIDE) return SIDE_COL[d] || GROUND_COL[T_SIDE];
    if (t === T_PLAZA) return ((tx >> 1) + (tz >> 1)) & 1 ? 0xd4ccc0 : 0xc4bcb0;
    if (t === T_ROAD) return 0x3c3f47;
    return GROUND_COL[t];
  };
  City.prototype.buildChunk = function (kx, kz) {
    const main = new Geo(8192), det = new Geo(8192), glow = new Geo(512);
    const tx0 = kx * CHT, tz0 = kz * CHT, tx1 = tx0 + CHT, tz1 = tz0 + CHT;
    const X0 = tx0 * TS, Z0 = tz0 * TS, X1 = tx1 * TS, Z1 = tz1 * TS;
    const inC = (x, z) => x >= X0 && x < X1 && z >= Z0 && z < Z1;
    const tt = this.tt;
    const hOf = (k, tx) => {
      if (k < 0) return -2.5;
      const t = tt[k];
      if (t === T_WATER) return -2.5;
      if (t === T_BRIDGE) return null;
      return this.tileH(t, tx * TS);
    };
    // ground runs
    for (let tz = tz0; tz < tz1; tz++) {
      let tx = tx0;
      while (tx < tx1) {
        const k = tx + tz * NT, t = tt[k];
        if (t === T_WATER || t === T_BRIDGE) { tx++; continue; }
        const col = this.tileColor(k, tx, tz);
        let e = tx + 1;
        while (e < tx1 && tt[e + tz * NT] === t && this.tileColor(e + tz * NT, e, tz) === col) e++;
        const y = this.tileH(t, tx * TS);
        main.flat(tx * TS, tz * TS, e * TS, tz * TS + TS, y, col, t === T_ROAD ? MAT.ROAD : 0);
        tx = e;
      }
    }
    // vertical faces between tiles of different height (curbs, sea walls)
    const face = (ax, az, bx, bz, ylo, yhi, nx, nz, col) => main.quad(ax, ylo, az, bx, ylo, bz, bx, yhi, bz, ax, yhi, az, nx, 0, nz, col, 0);
    for (let tz = tz0; tz < tz1; tz++) for (let tx = tx0; tx < tx1; tx++) {
      const k = tx + tz * NT, h = hOf(k, tx);
      const nb = [[1, 0], [0, 1]];
      if (tx === 0) nb.push([-1, 0]);
      if (tz === 0) nb.push([0, -1]);
      for (const [dx, dz] of nb) {
        const n = this.T(tx + dx, tz + dz), hn = hOf(n, tx + dx);
        if (h === null || hn === null || Math.abs(h - hn) < 0.01) continue;
        const hi = Math.max(h, hn), lo = Math.min(h, hn);
        const upper = h > hn ? k : n;
        const ut = upper >= 0 ? tt[upper] : T_WATER;
        const col = lo < -1 ? (ut === T_SAND ? 0xcbb47a : ut === T_PIER ? 0x6a4a30 : 0x8a8680) : 0xcac6be;
        // the face sits on the shared edge, facing the lower side
        const sgn = h > hn ? 1 : -1;
        if (dx === 1) face(tx * TS + TS, tz * TS, tx * TS + TS, tz * TS + TS, lo, hi, sgn, 0, col);
        else if (dx === -1) face(tx * TS, tz * TS, tx * TS, tz * TS + TS, lo, hi, -sgn, 0, col);
        else if (dz === 1) face(tx * TS, tz * TS + TS, tx * TS + TS, tz * TS + TS, lo, hi, 0, sgn, col);
        else face(tx * TS, tz * TS, tx * TS + TS, tz * TS, lo, hi, 0, -sgn, col);
      }
      // pier posts
      if (tt[k] === T_PIER && hOf(this.T(tx, tz + 1), tx) < -1 && (tx & 1) === 0) det.cbox(tx * TS + 1, -2.5, tz * TS + TS - 0.3, 0.4, 2.8, 0.4, 0x5a3a20, 0);
    }
    // bridges: sloped deck, sides, pillars
    for (let tz = tz0; tz < tz1; tz++) for (let tx = tx0; tx < tx1; tx++) {
      const k = tx + tz * NT;
      if (tt[k] !== T_BRIDGE) continue;
      const xa = tx * TS, xb = xa + TS, za = tz * TS, zb = za + TS, ha = this.bridgeH(xa), hb = this.bridgeH(xb);
      const sl = (hb - ha) / TS, nl = Math.hypot(1, sl);
      main.quad(xa, ha, za, xb, hb, za, xb, hb, zb, xa, ha, zb, -sl / nl, 1 / nl, 0, 0x45474e, MAT.ROAD);
      for (const dz of [-1, 1]) {
        const n = this.T(tx, tz + dz);
        if (n >= 0 && tt[n] === T_BRIDGE) continue;
        const zz = dz < 0 ? za : zb;
        main.quad(xa, ha - 1.4, zz, xb, hb - 1.4, zz, xb, hb, zz, xa, ha, zz, 0, 0, dz, 0x9a9aa2, 0);
        main.quad(xa, ha - 1.4, za, xb, hb - 1.4, za, xb, hb - 1.4, zb, xa, ha - 1.4, zb, 0, -1, 0, 0x6a6a72, 0);
        // railing
        const rz = dz < 0 ? za + 0.2 : zb - 0.2;
        det.quad(xa, ha + 0.9, rz - 0.15 * dz, xb, hb + 0.9, rz - 0.15 * dz, xb, hb + 1.1, rz - 0.15 * dz, xa, ha + 1.1, rz - 0.15 * dz, 0, 0, -dz, 0xd8dce4, 0);
        det.quad(xa, ha + 0.9, rz - 0.15 * dz, xb, hb + 0.9, rz - 0.15 * dz, xb, hb + 0.9, rz + 0.15 * dz, xa, ha + 0.9, rz + 0.15 * dz, 0, 1, 0, 0xd8dce4, 0);
        det.cbox(xa + 0.2, ha, rz, 0.25, 1.0, 0.25, 0xc8ccd4, 0);
        if ((tx & 3) === 0) main.cbox(xa + 2, -3, zz - dz * 1.5, 1.6, ha - 1.4 + 3, 1.6, 0x8a8a92, 0);
      }
    }
    // suspension towers on the middle bridge
    for (const j of BRIDGE_ROWS) {
      const zc = j * 64;
      for (const xx of [BR_X0 + 10, BR_X1 - 10]) {
        if (!inC(xx, zc)) continue;
        const h0 = this.bridgeH(xx);
        for (const s of [-1, 1]) main.cbox(xx, h0 - 1, zc + s * 8.6, 1.4, 24, 1.4, 0xd84a3a, 0);
        main.cbox(xx, h0 + 21, zc, 1.4, 1.6, 18.6, 0xd84a3a, 0);
        det.cbox(xx, h0 + 22.8, zc + 8.6, 0.6, 0.6, 0.6, 0xff3030, MAT.NIGHT);
        det.cbox(xx, h0 + 22.8, zc - 8.6, 0.6, 0.6, 0.6, 0xff3030, MAT.NIGHT);
      }
    }
    // road markings
    for (const e of this.edges) {
      const ex0 = Math.min(e.ax, e.bx) - 8, ex1 = Math.max(e.ax, e.bx) + 8, ez0 = Math.min(e.az, e.bz) - 8, ez1 = Math.max(e.az, e.bz) + 8;
      if (ex1 < X0 || ex0 > X1 || ez1 < Z0 || ez0 > Z1) continue;
      const dx = (e.bx - e.ax) / 64, dz = (e.bz - e.az) / 64, rx = -dz, rz = dx;
      const rect = (a0, a1, l0, l1, col) => {
        const am = (a0 + a1) / 2, lm = (l0 + l1) / 2;
        const cx = e.ax + dx * am + rx * lm, cz = e.az + dz * am + rz * lm;
        if (!inC(cx, cz)) return;
        const y = (e.bridge ? this.bridgeH(cx) : 0) + 0.03;
        const p = (a, l) => [e.ax + dx * a + rx * l, e.az + dz * a + rz * l];
        const A = p(a0, l0), B2 = p(a1, l0), C = p(a1, l1), D = p(a0, l1);
        det.quad(A[0], y, A[1], B2[0], y, B2[1], C[0], y, C[1], D[0], y, D[1], 0, 1, 0, col, MAT.ROAD);
      };
      const step = e.bridge ? 2 : 6;
      for (let a = 8; a < 56; a += step) {
        rect(a, a + step, -0.32, -0.17, 0xe8c030); rect(a, a + step, 0.17, 0.32, 0xe8c030);
        if (e.hw) { rect(a, a + step, 7.3, 7.5, 0xe8e8e8); rect(a, a + step, -7.5, -7.3, 0xe8e8e8); }
      }
      for (let a = 9; a < 54; a += 6) { rect(a, a + 3, 3.9, 4.1, 0xe8e8e8); rect(a, a + 3, -4.1, -3.9, 0xe8e8e8); }
      const zebra = (a0) => { for (let l = -7.2; l < 7.2; l += 1.3) rect(a0, a0 + 3, l, l + 0.65, 0xe0e0e0); };
      if (!e.bridge) {
        if (this.nodeDeg[e.a] >= 3) { zebra(8.4); rect(12, 12.5, -7.6, -0.4, 0xf0f0f0); }
        if (this.nodeDeg[e.b] >= 3) { zebra(52.6); rect(51.5, 52, 0.4, 7.6, 0xf0f0f0); }
      }
    }
    // buildings
    for (const b of this.buildings) {
      const cx = (b.x0 + b.x1) / 2 * TS, cz = (b.z0 + b.z1) / 2 * TS;
      if (!inC(cx, cz)) continue;
      this.buildingGeo(main, det, glow, b);
    }
    // roofed car parks
    for (const c of this.covers) {
      const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
      if (!inC(cx, cz)) continue;
      main.box(c.x0, c.h, c.z0, c.x1, c.h + 0.8, c.z1, 0x9a9aa0, 0, { bottom: true });
      main.box(c.x0, c.h + 0.8, c.z0, c.x1, c.h + 1.8, c.z0 + 0.5, 0xb0b0b4, 0);
      main.box(c.x0, c.h + 0.8, c.z1 - 0.5, c.x1, c.h + 1.8, c.z1, 0xb0b0b4, 0);
      for (const [px, pz] of [[c.x0 + 10, c.z0 + 10], [c.x1 - 10, c.z0 + 10], [c.x0 + 10, c.z1 - 10], [c.x1 - 10, c.z1 - 10]]) main.cbox(px, 0, pz, 2, c.h, 2, 0xa8a8ac, 0);
      main.box(c.x0 + 1, c.h - 0.2, c.z0 + 1, c.x1 - 1, c.h, c.z1 - 1, 0xfff0c0, MAT.NIGHT, { noSides: true, bottom: true });
      for (let x = c.x0 + 4; x < c.x1 - 2; x += 5) det.flat(x, c.z0 + 8, x + 0.2, c.z1 - 8, 0.14, 0xe8e8e8, 0);
      det.flat(c.x0, c.z0, c.x1, c.z1, 0.13, 0x55555c, 0);
    }
    // trees
    for (const t of this.trees) {
      if (!inC(t.x, t.z)) continue;
      const s = t.s;
      if (t.kind === 1) { // palm
        det.xf(t.x, this.tileH(this.ttAt(t.x, t.z), t.x), t.z, hash2(t.x, t.z) * TAU);
        let px = 0, py = 0;
        for (let i = 0; i < 4; i++) { const nx = px + 0.35 * s, ny = py + 2.2 * s; det.quad(px - 0.25, py, 0, nx - 0.22, ny, 0, nx + 0.22, ny, 0, px + 0.25, py, 0, 0, 0, 1, 0x8a6a46, 0); det.quad(px + 0.25, py, 0, nx + 0.22, ny, 0, nx - 0.22, ny, 0, px - 0.25, py, 0, 0, 0, -1, 0x7a5a3a, 0); det.quad(0, py, px - 0.25, 0, ny, nx - 0.22, 0, ny, nx + 0.22, 0, py, px + 0.25, 1, 0, 0, 0x7a5a3a, 0); px = nx; py = ny; }
        void px;
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * TAU, cx2 = Math.sin(a), cz2 = Math.cos(a);
          det.tri(1.4 * s, py, 0, 1.4 * s + cx2 * 3.4 * s, py - 1.3 * s, cz2 * 3.4 * s, 1.4 * s + cx2 * 1.4 * s + cz2 * 0.8, py + 0.5, cz2 * 1.4 * s - cx2 * 0.8, i % 2 ? 0x3a9a3a : 0x2e8a34, 0, false);
          det.tri(1.4 * s, py, 0, 1.4 * s + cx2 * 3.4 * s, py - 1.3 * s, cz2 * 3.4 * s, 1.4 * s + cx2 * 1.4 * s + cz2 * 0.8, py + 0.5, cz2 * 1.4 * s - cx2 * 0.8, 0x2a7a2e, 0, true);
        }
        det.reset();
      } else {
        const y0 = this.tileH(this.ttAt(t.x, t.z), t.x);
        det.cyl(t.x, t.z, y0, y0 + 2.4 * s, 0.32, 0.25, 5, 0x6a4a2e, 0, false);
        const g = [0x3e8a3a, 0x4a9a3e, 0x358040, 0x5aa848][Math.floor(hash2(t.x, t.z) * 4)];
        det.blob(t.x, y0 + 3.4 * s, t.z, 2.6 * s, 2.6 * s, g, 0, 7);
      }
    }
    // extras
    for (const x of this.extras) {
      const cx = x.x !== undefined ? x.x : (x.x0 + x.x1) / 2, cz = x.z !== undefined ? x.z : (x.z0 + x.z1) / 2;
      if (!inC(cx, cz)) continue;
      if (x.t === 'fountain') {
        main.cyl(cx, cz, 0.12, 0.9, 7.5, 7.5, 12, 0xd8d0c4, 0);
        main.cyl(cx, cz, 0.12, 0.8, 7.0, 7.0, 12, 0x3a8ab8, MAT.WATER);
        main.cyl(cx, cz, 0.8, 2.2, 1.2, 0.8, 8, 0xd8d0c4, 0);
        if (x.holo) { det.cyl(cx, cz, 2.2, 9, 1.6, 0.2, 4, 0x6af0ff, MAT.GLOW); det.cyl(cx, cz, 9.5, 10.1, 2.6, 2.6, 10, 0x6af0ff, MAT.GLOW, true); }
      } else if (x.t === 'pond') {
        main.cyl(cx, cz, 0.12, 0.2, 9, 9, 10, 0x3a7a9a, MAT.WATER);
      } else if (x.t === 'pool') {
        main.box(x.x0, 0.12, x.z0, x.x1, 0.22, x.z1, 0x3ac0e8, MAT.WATER);
      } else if (x.t === 'parkinglot') {
        main.flat(x.x0, x.z0, x.x1, x.z1, 0.125, 0x4a4c54, MAT.ROAD);
        for (let xx = x.x0 + 2; xx < x.x1; xx += 7) { det.flat(xx, x.z0 + 4, xx + 0.2, x.z0 + 16, 0.14, 0xe8e8e8, 0); det.flat(xx, x.z1 - 16, xx + 0.2, x.z1 - 4, 0.14, 0xe8e8e8, 0); }
      }
    }
    // rails along the water
    for (let tz = tz0; tz < tz1; tz++) for (let tx = tx0; tx < tx1; tx++) {
      const k = tx + tz * NT;
      if (this.solid[k] !== 2) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = this.T(tx + dx, tz + dz);
        if (n < 0) continue;
        const t = tt[n];
        if (t === T_WATER || t === T_SAND || t === T_PIER || t === T_BRIDGE) continue;
        const y = this.tileH(t, 0);
        let ax, az, bx, bz;
        if (dx) { ax = bx = tx * TS + (dx > 0 ? TS - 0.15 : 0.15); az = tz * TS; bz = az + TS; } else { az = bz = tz * TS + (dz > 0 ? TS - 0.15 : 0.15); ax = tx * TS; bx = ax + TS; }
        det.quad(ax, y + 0.7, az, bx, y + 0.7, bz, bx, y + 1.0, bz, ax, y + 1.0, az, -dx, 0, -dz, 0xd8dce4, 0);
        det.quad(ax, y + 0.7, az, bx, y + 0.7, bz, bx, y + 1.0, bz, ax, y + 1.0, az, dx, 0, dz, 0xb8bcc4, 0);
        det.cbox(ax, y, az, 0.2, 0.75, 0.2, 0xa8acb4, 0);
      }
    }
    // lamp light pools (night, additive)
    for (const i of this.chunkProps[kx + kz * NCH]) {
      const p = this.props[i];
      if (p.kind !== P_LAMP) continue;
      const lx = p.x - Math.sin(p.yaw) * 2.6, lz = p.z - Math.cos(p.yaw) * 2.6;
      for (const [r, c] of [[6.5, 0x2a2010], [3.6, 0x2a2010]]) {
        for (let s = 0; s < 8; s++) {
          const a0 = s / 8 * TAU, a1 = (s + 1) / 8 * TAU;
          glow.tri(lx, 0.16, lz, lx + Math.sin(a0) * r, 0.16, lz + Math.cos(a0) * r, lx + Math.sin(a1) * r, 0.16, lz + Math.cos(a1) * r, c, 16, false);
        }
      }
    }
    return { main, det, glow };
  };
  // facade helper: quad slightly in front of a building side
  function facade(g, b, side, a0, a1, y0, y1, col, m, out) {
    const X0 = b.x0 * TS, X1 = b.x1 * TS, Z0 = b.z0 * TS, Z1 = b.z1 * TS, o = out || 0.06;
    if (side === 'N') g.quad(X0 + a0, y0, Z0 - o, X0 + a1, y0, Z0 - o, X0 + a1, y1, Z0 - o, X0 + a0, y1, Z0 - o, 0, 0, -1, col, m);
    else if (side === 'S') g.quad(X0 + a0, y0, Z1 + o, X0 + a1, y0, Z1 + o, X0 + a1, y1, Z1 + o, X0 + a0, y1, Z1 + o, 0, 0, 1, col, m);
    else if (side === 'W') g.quad(X0 - o, y0, Z0 + a0, X0 - o, y0, Z0 + a1, X0 - o, y1, Z0 + a1, X0 - o, y1, Z0 + a0, -1, 0, 0, col, m);
    else g.quad(X1 + o, y0, Z0 + a0, X1 + o, y0, Z0 + a1, X1 + o, y1, Z0 + a1, X1 + o, y1, Z0 + a0, 1, 0, 0, col, m);
  }
  function sideLen(b, side) { return (side === 'N' || side === 'S' ? b.x1 - b.x0 : b.z1 - b.z0) * TS; }
  City.prototype.buildingGeo = function (g, det, glow, b) {
    const X0 = b.x0 * TS, X1 = b.x1 * TS, Z0 = b.z0 * TS, Z1 = b.z1 * TS, h = b.h, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
    const hs = hash2(b.x0 * 7 + b.z1, b.z0 * 13 + b.x1);
    const roofC = shadec(b.col, -0.35);
    switch (b.style) {
      case 'tower': case 'halo': {
        const m = MAT.CURTAIN;
        if (b.tiers) {
          g.box(X0, 0, Z0, X1, h * 0.6, Z1, b.col, m, { top: roofC });
          g.box(X0 + 3, h * 0.6, Z0 + 3, X1 - 3, h * 0.82, Z1 - 3, b.col, m, { top: roofC });
          g.box(X0 + 6, h * 0.82, Z0 + 6, X1 - 6, h, Z1 - 6, b.col, m, { top: roofC });
        } else g.box(X0, 0, Z0, X1, h, Z1, b.col, m, { top: roofC });
        const in3 = b.tiers ? 6 : 0;
        if (b.style === 'halo') {
          g.box(X0 - 0.3, h - 3, Z0 - 0.3, X1 + 0.3, h - 1.5, Z1 + 0.3, 0x6af0ff, MAT.GLOW);
          g.cyl(cx, cz, h, h + 30, 2, 0.3, 6, 0xe8eef6, 0);
          for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; g.cbox(cx + Math.sin(a) * 20, h + 12, cz + Math.cos(a) * 20, 3.6, 1.2, 3.6, 0x6af0ff, MAT.GLOW); }
          det.cbox(cx, h + 30, cz, 1, 1, 1, 0xff3030, MAT.NIGHT);
        } else if (b.roof === 0) {
          g.box(cx - 6, h, cz - 6, cx + 6, h + 0.4, cz + 6, 0x40444c, 0);
          det.box(cx - 3, h + 0.41, cz - 0.6, cx + 3, h + 0.45, cz + 0.6, 0xffe040, MAT.NIGHT, { noSides: true });
        } else if (b.roof === 1) {
          g.cyl(cx + 3, cz + 3, h, h + 14, 0.5, 0.2, 4, 0xb8b8c0, 0);
          det.cbox(cx + 3, h + 14, cz + 3, 0.7, 0.7, 0.7, 0xff3030, MAT.NIGHT);
          g.box(X0 + in3 + 2, h, Z0 + in3 + 2, X0 + in3 + 8, h + 3, Z0 + in3 + 7, 0x8a8e96, 0);
        } else {
          const c = NEON[Math.floor(hs * NEON.length)];
          g.box(X0 + in3 - 0.2, h - 1.2, Z0 + in3 - 0.2, X1 - in3 + 0.2, h - 0.4, Z1 - in3 + 0.2, c, MAT.GLOW, { top: roofC });
        }
        break;
      }
      case 'podium':
        g.box(X0, 0, Z0, X1, h, Z1, b.col, MAT.WIN, { top: 0x8a8e96 });
        g.box(X0 - 1, 3.6, Z0 - 1, X1 + 1, 4.0, Z1 + 1, 0xe8e8ec, 0, { bottom: true });
        break;
      case 'neon': case 'arcade': {
        g.box(X0, 0, Z0, X1, h, Z1, b.col, MAT.WIN, { top: roofC });
        const side = b.side || 'N', L = sideLen(b, side);
        const c1 = NEON[Math.floor(hs * NEON.length)], c2 = NEON[Math.floor(hs * 17) % NEON.length];
        facade(g, b, side, 0.5, L - 0.5, h - 1.4, h - 0.8, c1, MAT.GLOW, 0.1);
        facade(g, b, side, 1, L - 1, 3.4, 3.9, c2, MAT.GLOW, 0.12);
        // big sign panel
        const sw = Math.min(L - 2, 8 + hs * 6), s0 = (L - sw) / 2;
        facade(g, b, side, s0, s0 + sw, 5.5, Math.min(h - 2.5, 5.5 + sw * 0.6), c2, MAT.GLOW, 0.2);
        facade(g, b, side, s0 + 0.6, s0 + sw - 0.6, 6.1, Math.min(h - 2.5, 5.5 + sw * 0.6) - 0.6, shadec(c1, -0.2), MAT.GLOW, 0.25);
        // awning
        facade(det, b, side, 1, L - 1, 0.2, 3.2, 0x1a1a24, 0, 0.08);
        if (b.style === 'arcade') {
          for (let i = 0; i < 6; i++) facade(g, b, side, 2 + i * 6, 6 + i * 6, 6, 12, NEON[i], MAT.GLOW, 0.3);
          facade(g, b, side, 0, L, 12.4, 13.4, 0xffe03a, MAT.GLOW, 0.3);
        }
        // a lit window glow onto the sidewalk at night
        const ss = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] }[side];
        const gx = side === 'N' || side === 'S' ? cx : (side === 'W' ? X0 : X1) + ss[0] * 3, gz = side === 'W' || side === 'E' ? cz : (side === 'N' ? Z0 : Z1) + ss[1] * 3;
        const hw = side === 'N' || side === 'S' ? L / 2 - 1 : 2.5, hd = side === 'N' || side === 'S' ? 2.5 : L / 2 - 1;
        glow.quad(gx - hw, 0.17, gz - hd, gx + hw, 0.17, gz - hd, gx + hw, 0.17, gz + hd, gx - hw, 0.17, gz + hd, 0, 1, 0, shadec(c2, -0.75), 16);
        break;
      }
      case 'house': {
        g.box(X0, 0, Z0, X1, h, Z1, b.col, MAT.WIN, { top: roofC });
        if (b.gable) {
          const rh = 3.2, rc = b.col & 1 ? 0x7a3a2a : 0x5a4a4a;
          g.quad(X0 - 0.5, h, Z0 - 0.5, X1 + 0.5, h, Z0 - 0.5, X1 + 0.5, h + rh, cz, X0 - 0.5, h + rh, cz, 0, 0.8, -0.6, rc, 0);
          g.quad(X0 - 0.5, h, Z1 + 0.5, X1 + 0.5, h, Z1 + 0.5, X1 + 0.5, h + rh, cz, X0 - 0.5, h + rh, cz, 0, 0.8, 0.6, shadec(rc, -0.1), 0);
          g.tri(X0, h, Z0, X0, h, Z1, X0, h + rh, cz, b.col, 0, false);
          g.tri(X1, h, Z0, X1, h, Z1, X1, h + rh, cz, shadec(b.col, -0.12), 0, true);
        } else {
          g.box(X0, h, Z0, X1, h + 0.8, Z0 + 0.4, shadec(b.col, -0.1), 0);
          g.box(X0, h, Z1 - 0.4, X1, h + 0.8, Z1, shadec(b.col, -0.1), 0);
          if (hs < 0.5) det.box(cx - 1.5, h, cz - 1, cx + 1, h + 1.4, cz + 1.5, 0x9a9aa0, 0);
        }
        break;
      }
      case 'villa': {
        g.box(X0, 0, Z0, X1, h * 0.55, Z1, b.col, 0, { top: 0xd8d4cc });
        g.box(X0 + 0.4, h * 0.55, Z0 + 0.4, X1 - 0.4, h - 0.6, Z1 - 0.4, 0x5a8aa0, MAT.GLASS);
        g.box(X0 - 1.5, h - 0.6, Z0 - 1.5, X1 + 1.5, h, Z1 + 1.5, b.col, 0, { bottom: true });
        g.box(X0 + 0.5, 0.5, Z0 - 0.1, X1 - 0.5, 0.8, Z1 + 0.1, 0xfff0c0, MAT.NIGHT, { noSides: false });
        if (b.big) { g.box(X0 + 2, h, Z0 + 2, X0 + 14, h + 4, Z0 + 10, b.col, 0); g.box(X0 + 2.4, h + 0.2, Z0 + 1.9, X0 + 13.6, h + 3.6, Z0 + 2, 0x6af0ff, MAT.GLOW); }
        break;
      }
      case 'warehouse': {
        g.box(X0, 0, Z0, X1, h, Z1, b.col, 0, { top: shadec(b.col, -0.25) });
        g.quad(X0, h, Z0, X1, h, Z0, X1, h + 2.5, cz, X0, h + 2.5, cz, 0, 0.9, -0.4, shadec(b.col, -0.2), 0);
        g.quad(X0, h, Z1, X1, h, Z1, X1, h + 2.5, cz, X0, h + 2.5, cz, 0, 0.9, 0.4, shadec(b.col, -0.28), 0);
        g.tri(X0, h, Z0, X0, h, Z1, X0, h + 2.5, cz, b.col, 0, false);
        g.tri(X1, h, Z0, X1, h, Z1, X1, h + 2.5, cz, shadec(b.col, -0.1), 0, true);
        for (const side of ['N', 'S']) {
          const L = sideLen(b, side);
          for (let a = 3; a + 5 < L; a += 9) facade(g, b, side, a, a + 5, 0, 5.5, 0x3a3a40, 0);
          facade(det, b, side, 1, L - 1, h - 1.2, h - 0.9, 0xffe0a0, MAT.NIGHT, 0.08);
        }
        break;
      }
      case 'container':
        g.box(X0 + 0.15, 0, Z0 + 0.3, X1 - 0.15, h, Z1 - 0.3, b.col, 0, { top: shadec(b.col, 0.1) });
        for (let y = 2.6; y < h - 0.1; y += 2.6) det.box(X0 + 0.1, y - 0.1, Z0 + 0.25, X1 - 0.1, y + 0.05, Z1 - 0.25, shadec(b.col, -0.3), 0);
        break;
      case 'hill': {
        g.cyl(cx, cz, 0, 8, 19, 13, 8, 0x5f9a4a, 0);
        g.cyl(cx, cz, 8, 14, 13, 6, 8, 0x6aa850, 0);
        if (b.mast) {
          g.cyl(cx, cz, 14, 60, 1.6, 0.3, 4, 0xc84a3a, 0);
          for (const y of [30, 45, 60]) det.cbox(cx, 14 + y - 14, cz, 0.9, 0.9, 0.9, 0xff3030, MAT.NIGHT);
        } else {
          for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + hs; det.cyl(cx + Math.sin(a) * 6, cz + Math.cos(a) * 6, 14, 16, 0.3, 0.25, 5, 0x6a4a2e, 0, false); det.blob(cx + Math.sin(a) * 6, 17.5, cz + Math.cos(a) * 6, 2.6, 2.6, 0x3e8a3a, 0, 6); }
        }
        break;
      }
      case 'clock': {
        g.box(X0, 0, Z0, X1, h - 6, Z1, b.col, 0, { top: 0x7a5a4a });
        g.box(X0 - 0.4, h - 6, Z0 - 0.4, X1 + 0.4, h - 1, Z1 + 0.4, shadec(b.col, 0.1), 0);
        for (const s of ['N', 'S', 'W', 'E']) facade(g, b, s, 1.5, 6.5, h - 5.6, h - 1.4, 0xfff4d0, MAT.GLOW, 0.5);
        g.cyl(cx, cz, h - 1, h + 5, 6, 0.2, 4, 0x6a3a2a, 0);
        break;
      }
      case 'garageLux': case 'paintshop': {
        g.box(X0, 0, Z0, X1, h, Z1, b.col, 0, { top: roofC });
        const side = b.side || 'N', L = sideLen(b, side);
        facade(g, b, side, L / 2 - 6, L / 2 + 6, 0, 5, 0x24242a, 0, 0.05);
        if (b.style === 'garageLux') {
          facade(g, b, side, L / 2 - 6.5, L / 2 + 6.5, 5.2, 5.7, 0xff3fa4, MAT.GLOW, 0.1);
          facade(g, b, side, L / 2 - 2, L / 2 + 2, 5.9, 6.8, 0xffd040, MAT.GLOW, 0.1);
        } else {
          for (let i = 0; i < 5; i++) facade(g, b, side, 1 + i * (L - 2) / 5, 1 + (i + 1) * (L - 2) / 5, 5.6, 7.4, NEON[i], MAT.GLOW, 0.1);
        }
        break;
      }
      default:
        g.box(X0, 0, Z0, X1, h, Z1, b.col, MAT.WIN, { top: roofC });
    }
  };
  // the minimap: one pixel per tile, buildings and districts tinted
  City.prototype.minimap = function () {
    const cv = makeCanvas(NT, NT), c = cv.getContext('2d');
    const img = c.createImageData(NT, NT), d = img.data;
    const MMC = { [T_WATER]: 0x1a4a6e, [T_ROAD]: 0xd8d8e0, [T_BRIDGE]: 0xe0e0e8, [T_SIDE]: 0x6a6a76, [T_SAND]: 0xd8c48a, [T_PIER]: 0x9a6c46, [T_GRASS]: 0x3e6a3a, [T_PLAZA]: 0x8a8a96, [T_DOCK]: 0x5e5a56 };
    for (let k = 0; k < NT * NT; k++) {
      const tx = k % NT, tz = (k / NT) | 0, t = this.tt[k], dd = this.cell[(tx >> 4) + (tz >> 4) * NC];
      let col = MMC[t];
      if (t === T_LOT) col = parseInt((DISTRICTS[dd] ? DISTRICTS[dd].mm : '#555555').slice(1), 16);
      if (this.solid[k] === 1) col = shadec(parseInt((DISTRICTS[dd] ? DISTRICTS[dd].mm : '#555555').slice(1), 16), -0.45);
      if (this.cover[k]) col = 0x3a3a52;
      d[k * 4] = (col >> 16) & 255; d[k * 4 + 1] = (col >> 8) & 255; d[k * 4 + 2] = col & 255; d[k * 4 + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    return cv;
  };

  // ------------------------------------------------------------------
  //  Vehicles and the meshes of everything that moves (model space:
  //  forward = +z, up = +y, origin on the ground)
  // ------------------------------------------------------------------
  const VT = {
    compact: { name: 'Pipsqueak', L: 3.9, W: 1.8, maxV: 37, acc: 14, grip: 9.5, mass: 1.0, hp: 100, steer: 2.5, cols: [0xe84a4a, 0x4ab0e8, 0xf0e8d8, 0x7ad04a, 0xf0b030, 0x9a6ad8] },
    muscle: { name: 'Thunderhoof', L: 4.7, W: 2.0, maxV: 48, acc: 19, grip: 8.2, mass: 1.35, hp: 125, steer: 2.2, cols: [0x2a2a30, 0xd83a2a, 0x2a5ad8, 0xe8a020, 0x1a8a5a] },
    super: { name: 'Volta GT', L: 4.5, W: 2.0, maxV: 60, acc: 25, grip: 10.5, mass: 1.2, hp: 110, steer: 2.6, nitro: true, cols: [0xf0c020, 0x20d8c8, 0xe83a8a, 0xf0f0f0, 0x8a3ae8] },
    van: { name: 'Lugbox', L: 5.2, W: 2.2, maxV: 32, acc: 10, grip: 7.5, mass: 2.0, hp: 170, steer: 2.0, cols: [0xf0f0f0, 0x6a8aa8, 0xd8c8a0, 0x4a6a4a] },
    bike: { name: 'Zipline', L: 2.2, W: 0.8, maxV: 52, acc: 22, grip: 11, mass: 0.5, hp: 60, steer: 2.9, bike: true, cols: [0xe8203a, 0x20a8e8, 0xf0d020, 0x2a2a2a] },
    taxi: { name: 'Solace Cab', L: 4.4, W: 1.9, maxV: 40, acc: 15, grip: 9, mass: 1.1, hp: 110, steer: 2.4, cols: [0xffc820] },
    cruiser: { name: 'HALO Cruiser', L: 4.7, W: 2.0, maxV: 54, acc: 21, grip: 10, mass: 1.5, hp: 150, steer: 2.4, nitro: true, cop: true, cols: [0xf4f6fa] },
    hover: { name: 'Wisp Hover-bike', L: 2.6, W: 1.1, maxV: 58, acc: 24, grip: 6.5, mass: 0.6, hp: 80, steer: 3.0, nitro: true, bike: true, hover: true, cols: [0x2ae8ff, 0xff3fa4] },
    hauler: { name: 'Dockmaster Hauler', L: 9.0, W: 2.6, maxV: 30, acc: 8, grip: 6.5, mass: 4.0, hp: 320, steer: 1.6, cols: [0x2a6ac8, 0xd84a2a] },
    armor: { name: 'HALO Bulwark', L: 6.0, W: 2.5, maxV: 42, acc: 15, grip: 8.5, mass: 4.0, hp: 420, steer: 1.9, cop: true, cols: [0x2a2e38] },
  };
  for (const k in VT) VT[k].id = k;

  function carGeo(o) {
    const g = new Geo(512), L = o.L, W = o.W, hw = W / 2, hl = L / 2;
    const r = o.wr || 0.38, by = o.by || 0.3, bh = o.bh || 0.62;
    const body = o.fixed !== undefined ? o.fixed : 0xffffff, bm = o.fixed !== undefined ? 0 : MAT.TINTA;
    // wheels
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.cbox(sx * (hw - 0.17), 0, sz * (hl - (o.wz || 0.85)), 0.34, r * 2, r * 2, 0x1c1c20, 0);
    // lower body (slight wedge nose)
    g.box(-hw, by, -hl, hw, by + bh, hl, body, bm);
    g.box(-hw + 0.05, by - 0.12, -hl - 0.08, hw - 0.05, by + 0.18, -hl + 0.3, 0x2a2a30, 0);
    g.box(-hw + 0.05, by - 0.12, hl - 0.3, hw - 0.05, by + 0.18, hl + 0.08, 0x2a2a30, 0);
    // cabin
    const cz0 = o.cab[0], cz1 = o.cab[1], ch = o.cab[2], ci = o.cab[3] || 0.14, top = by + bh;
    g.box(-hw + ci, top, cz0, hw - ci, top + ch, cz1, 0x6a8ab0, MAT.GLASS, { top: body, topM: bm });
    g.box(-hw + ci - 0.01, top + ch - 0.08, cz0 - 0.01, hw - ci + 0.01, top + ch + 0.02, cz1 + 0.01, body, bm);
    // lights
    g.box(-hw + 0.15, by + bh - 0.28, hl - 0.02, -hw + 0.55, by + bh - 0.1, hl + 0.04, 0xffffff, MAT.HEAD);
    g.box(hw - 0.55, by + bh - 0.28, hl - 0.02, hw - 0.15, by + bh - 0.1, hl + 0.04, 0xffffff, MAT.HEAD);
    g.box(-hw + 0.12, by + bh - 0.26, -hl - 0.04, -hw + 0.5, by + bh - 0.1, -hl + 0.02, 0xff2020, MAT.TAIL);
    g.box(hw - 0.5, by + bh - 0.26, -hl - 0.04, hw - 0.12, by + bh - 0.1, -hl + 0.02, 0xff2020, MAT.TAIL);
    if (o.extra) o.extra(g, { hw, hl, top, ch, cz0, cz1, body, bm, by, bh });
    return g;
  }
  function personGeo(o) {
    const g = new Geo(256);
    const skin = o.skin, hair = o.hair;
    // legs (parts 1, 2) – trousers tinted B
    g.part = 1; g.box(0.03, 0.0, -0.11, 0.25, 0.97, 0.11, 0xffffff, MAT.TINTB); g.box(0.03, 0, -0.12, 0.25, 0.12, 0.17, 0x222226, 0);
    g.part = 2; g.box(-0.25, 0.0, -0.11, -0.03, 0.97, 0.11, 0xffffff, MAT.TINTB); g.box(-0.25, 0, -0.12, -0.03, 0.12, 0.17, 0x222226, 0);
    g.part = 0;
    // torso tinted A
    g.box(-0.29, 0.92, -0.15, 0.29, 1.5, 0.15, 0xffffff, MAT.TINTA);
    // arms (parts 3, 4)
    g.part = 3; g.box(0.29, 0.86, -0.09, 0.45, 1.48, 0.09, 0xffffff, MAT.TINTA); g.box(0.3, 0.74, -0.08, 0.44, 0.88, 0.08, skin, 0);
    g.part = 4; g.box(-0.45, 0.86, -0.09, -0.29, 1.48, 0.09, 0xffffff, MAT.TINTA); g.box(-0.44, 0.74, -0.08, -0.3, 0.88, 0.08, skin, 0);
    g.part = 0;
    // head
    g.box(-0.15, 1.5, -0.15, 0.15, 1.82, 0.15, skin, 0);
    if (o.helmet) {
      g.box(-0.18, 1.62, -0.18, 0.18, 1.88, 0.18, o.helmet, 0);
      g.box(-0.14, 1.62, 0.14, 0.14, 1.72, 0.19, 0x6af0ff, MAT.GLOW);
    } else {
      g.box(-0.16, 1.7, -0.17, 0.16, 1.86, 0.16, hair, 0);
      if (o.cap) g.box(-0.17, 1.78, -0.12, 0.17, 1.86, 0.32, o.cap, 0);
      if (o.visor) g.box(-0.15, 1.64, 0.14, 0.15, 1.7, 0.17, o.visor, MAT.GLOW);
      if (o.long) g.box(-0.16, 1.4, -0.19, 0.16, 1.8, -0.1, hair, 0);
    }
    if (o.vest) g.box(-0.3, 1.05, -0.16, 0.3, 1.4, 0.16, o.vest, 0, { top: o.vest });
    return g;
  }
  function buildMeshGeos() {
    const G = {};
    G.compact = carGeo({ L: 3.9, W: 1.8, cab: [-1.3, 0.7, 0.62], wz: 0.75 });
    G.muscle = carGeo({ L: 4.7, W: 2.0, bh: 0.55, cab: [-1.4, 0.4, 0.5, 0.2], extra: (g, c) => { g.box(-0.5, c.top, 0.6, 0.5, c.top + 0.14, 1.9, 0x1a1a1e, 0); g.box(-c.hw, c.top + 0.25, -c.hl, c.hw, c.top + 0.33, -c.hl + 0.35, c.body, c.bm); } });
    G.super = carGeo({ L: 4.5, W: 2.0, by: 0.22, bh: 0.5, wr: 0.36, cab: [-1.2, 0.5, 0.45, 0.25], extra: (g, c) => { g.box(-c.hw - 0.02, c.by + 0.1, -0.2, c.hw + 0.02, c.by + 0.3, 0.9, 0x1a1a1e, 0); g.box(-c.hw + 0.1, c.top + 0.4, -c.hl + 0.05, c.hw - 0.1, c.top + 0.48, -c.hl + 0.45, 0x1a1a1e, 0); g.box(-0.6, c.top, -c.hl + 0.2, -0.5, c.top + 0.4, -c.hl + 0.3, 0x1a1a1e, 0); g.box(0.5, c.top, -c.hl + 0.2, 0.6, c.top + 0.4, -c.hl + 0.3, 0x1a1a1e, 0); g.box(-c.hw + 0.1, c.by + 0.05, c.hl - 0.04, c.hw - 0.1, c.by + 0.12, c.hl + 0.06, 0x2ae8ff, MAT.GLOW); } });
    G.van = carGeo({ L: 5.2, W: 2.2, bh: 0.9, cab: [-2.5, 1.4, 1.0, 0.06], wz: 1.0, extra: (g, c) => { g.box(-c.hw + 0.04, c.top + 0.15, -2.52, c.hw - 0.04, c.top + 0.95, 1.0, 0xffffff, MAT.TINTA); } });
    G.taxi = carGeo({ L: 4.4, W: 1.9, fixed: 0xffc820, cab: [-1.3, 0.8, 0.6], extra: (g, c) => { g.box(-0.4, c.top + c.ch, -0.4, 0.4, c.top + c.ch + 0.28, 0.1, 0xfff4c0, MAT.GLOW); g.box(-c.hw - 0.01, c.by + 0.2, -1.5, c.hw + 0.01, c.by + 0.35, 1.5, 0x1a1a1e, 0); } });
    G.cruiser = carGeo({ L: 4.7, W: 2.0, fixed: 0xf4f6fa, cab: [-1.4, 0.7, 0.6], extra: (g, c) => {
      g.box(-c.hw - 0.01, c.by, -1.0, c.hw + 0.01, c.by + c.bh + 0.01, 1.2, 0x1a2030, 0, { top: 0x1a2030 });
      g.box(-0.75, c.top + c.ch, -0.45, -0.02, c.top + c.ch + 0.2, 0.05, 0xffffff, MAT.SIRA);
      g.box(0.02, c.top + c.ch, -0.45, 0.75, c.top + c.ch + 0.2, 0.05, 0xffffff, MAT.SIRB);
      g.box(-c.hw - 0.02, c.by + 0.25, 1.3, c.hw + 0.02, c.by + 0.4, 2.0, 0x2ae8ff, MAT.GLOW);
      g.box(-c.hw + 0.1, c.by - 0.1, c.hl, c.hw - 0.1, c.by + 0.35, c.hl + 0.35, 0x2a2a30, 0);
    } });
    G.armor = carGeo({ L: 6.0, W: 2.5, fixed: 0x2a2e38, bh: 1.1, wr: 0.55, cab: [-2.8, 1.8, 0.9, 0.1], wz: 1.1, extra: (g, c) => {
      g.box(-c.hw + 0.1, c.top + 0.2, -2.85, c.hw - 0.1, c.top + 0.92, 1.0, 0x3a404c, 0);
      g.box(-0.6, c.top + c.ch, 1.2, -0.02, c.top + c.ch + 0.2, 1.6, 0xffffff, MAT.SIRA);
      g.box(0.02, c.top + c.ch, 1.2, 0.6, c.top + c.ch + 0.2, 1.6, 0xffffff, MAT.SIRB);
      g.box(-c.hw - 0.02, c.by + 0.5, -2.8, c.hw + 0.02, c.by + 0.65, 2.8, 0x2ae8ff, MAT.GLOW);
      g.box(-c.hw + 0.05, c.by - 0.2, c.hl, c.hw - 0.05, c.by + 0.6, c.hl + 0.5, 0x1a1a1e, 0);
    } });
    G.hauler = carGeo({ L: 9.0, W: 2.6, bh: 1.0, wr: 0.55, cab: [2.2, 4.4, 1.3, 0.1], wz: 1.0, extra: (g, c) => {
      g.box(-c.hw + 0.05, c.top + 0.1, -4.4, c.hw - 0.05, c.top + 2.6, 1.9, 0xffffff, MAT.TINTA);
      for (let z = -4; z < 1.8; z += 0.6) g.box(-c.hw, c.top + 0.2, z, c.hw, c.top + 2.5, z + 0.12, 0xc8c8c8, MAT.TINTA);
      g.box(-c.hw + 0.06, c.top, 2.2, c.hw - 0.06, c.top + 1.4, 4.4, 0xd8d8d8, 0, { top: 0xd8d8d8 });
    } });
    // motorbike & hover-bike
    const bike = new Geo(256);
    bike.cbox(0, 0, 0.75, 0.16, 0.64, 0.64, 0x1c1c20, 0); bike.cbox(0, 0, -0.75, 0.18, 0.64, 0.64, 0x1c1c20, 0);
    bike.box(-0.2, 0.4, -0.7, 0.2, 0.75, 0.8, 0xffffff, MAT.TINTA, { top: 0x222226 });
    bike.box(-0.22, 0.65, 0.2, 0.22, 1.0, 0.8, 0xffffff, MAT.TINTA);
    bike.box(-0.4, 1.0, 0.65, 0.4, 1.06, 0.72, 0x2a2a30, 0);
    bike.box(-0.1, 0.8, 0.8, 0.1, 0.95, 0.86, 0xffffff, MAT.HEAD);
    bike.box(-0.09, 0.62, -0.84, 0.09, 0.72, -0.78, 0xff2020, MAT.TAIL);
    G.bike = bike;
    const hov = new Geo(256);
    hov.box(-0.5, 0.35, -1.2, 0.5, 0.7, 1.3, 0xffffff, MAT.TINTA, { top: 0x26262e });
    hov.box(-0.3, 0.7, 0.3, 0.3, 1.05, 1.2, 0xffffff, MAT.TINTA);
    hov.box(-0.55, 0.2, -1.1, 0.55, 0.32, 1.1, 0x2ae8ff, MAT.GLOW);
    hov.box(-0.45, 1.05, 0.95, 0.45, 1.1, 1.05, 0x2a2a30, 0);
    hov.box(-0.2, 0.5, 1.28, 0.2, 0.65, 1.34, 0xffffff, MAT.HEAD);
    hov.box(-0.3, 0.45, -1.26, 0.3, 0.6, -1.2, 0xff2020, MAT.TAIL);
    G.hover = hov;
    // people
    G.ped0 = personGeo({ skin: 0xf0c8a0, hair: 0x3a2a1a });
    G.ped1 = personGeo({ skin: 0x9a6a4a, hair: 0x1a1a1a, long: true });
    G.ped2 = personGeo({ skin: 0xd8a070, hair: 0xc89a4a });
    G.juno = personGeo({ skin: 0xc8946a, hair: 0x2a1a12, cap: 0xff5a2a, long: true });
    G.kit = personGeo({ skin: 0x6a4a32, hair: 0x101014, visor: 0x2ae8ff });
    G.cop = personGeo({ skin: 0xd8b090, hair: 0x1a1a1a, helmet: 0xf0f2f6, vest: 0x1a2a40 });
    // rider on a bike (seated)
    const rider = new Geo(128);
    rider.box(-0.27, 0.95, -0.35, 0.27, 1.5, -0.05, 0xffffff, MAT.TINTA);
    rider.box(-0.15, 1.5, -0.32, 0.15, 1.8, -0.02, 0xd8b090, 0);
    rider.box(-0.17, 1.62, -0.35, 0.17, 1.86, 0.0, 0xffffff, MAT.TINTB);
    rider.box(-0.42, 1.15, -0.2, -0.26, 1.3, 0.65, 0xffffff, MAT.TINTA); rider.box(0.26, 1.15, -0.2, 0.42, 1.3, 0.65, 0xffffff, MAT.TINTA);
    rider.box(-0.3, 0.7, -0.3, -0.1, 0.95, 0.3, 0x2a2a3a, 0); rider.box(0.1, 0.7, -0.3, 0.3, 0.95, 0.3, 0x2a2a3a, 0);
    G.rider = rider;
    // HALO drone
    const dr = new Geo(256);
    dr.box(-0.5, -0.25, -0.6, 0.5, 0.2, 0.6, 0xe8ecf2, 0);
    dr.box(-0.3, -0.45, -0.2, 0.3, -0.25, 0.3, 0x2a2e38, 0);
    dr.box(-0.14, -0.42, 0.28, 0.14, -0.3, 0.34, 0xffffff, MAT.EMA);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      dr.box(Math.min(0, x) * 1.1, -0.05, z * 0.1 - 0.06, Math.max(0, x) * 1.1, 0.05, z * 0.1 + 0.06, 0x3a3e48, 0);
      dr.xf(x * 1.1, 0.12, z * 0.5, x * z * 0.4);
      dr.box(-0.55, 0, -0.06, 0.55, 0.03, 0.06, 0x1a1a1e, 0); dr.box(-0.06, 0, -0.55, 0.06, 0.03, 0.55, 0x1a1a1e, 0);
      dr.reset();
    }
    dr.box(-0.52, 0.0, -0.62, 0.52, 0.08, -0.58, 0xffffff, MAT.SIRA);
    dr.box(-0.52, 0.0, 0.58, 0.52, 0.08, 0.62, 0xffffff, MAT.SIRB);
    G.drone = dr;
    // HALO gunship
    const gs = new Geo(512);
    gs.box(-1.6, -1.2, -3, 1.6, 1.4, 3.5, 0x2a2e38, 0);
    gs.box(-1.3, -0.6, 3.5, 1.3, 1.0, 5.0, 0x4a7aa0, MAT.GLASS);
    gs.box(-0.5, 0.0, -10, 0.5, 0.9, -3, 0x2a2e38, 0);
    gs.box(-0.1, 0.0, -10.5, 0.1, 3.0, -8.8, 0x2a2e38, 0);
    gs.box(-3.6, -0.6, -0.8, 3.6, -0.3, 0.8, 0x3a3e48, 0);
    for (const s of [-1, 1]) { gs.box(s * 3.2 - 0.5, -1.1, -1.4, s * 3.2 + 0.5, -0.3, 1.8, 0x3a3e48, 0); gs.box(s * 3.2 - 0.3, -0.9, 1.8, s * 3.2 + 0.3, -0.5, 1.9, 0xff4020, MAT.GLOW); }
    gs.box(-1.62, 0.2, -2, 1.62, 0.45, 2.5, 0x2ae8ff, MAT.GLOW);
    gs.box(-0.4, -1.5, 3.0, 0.4, -1.2, 3.6, 0xffffff, MAT.SIRA);
    gs.box(-0.4, 1.4, -0.4, 0.4, 2.0, 0.4, 0x1a1a1e, 0);
    gs.part = 5; gs.xf(0, 2.0, 0); gs.box(-7.5, 0, -0.3, 7.5, 0.12, 0.3, 0x1a1a1e, 0); gs.box(-0.3, 0, -7.5, 0.3, 0.12, 7.5, 0x1a1a1e, 0); gs.reset();
    G.gunship = gs;
    // Ferris wheel (Saltline pier landmark)
    const fw = new Geo(2048);
    fw.part = 6;
    for (let i = 0; i < 20; i++) {
      const a0 = i / 20 * TAU, a1 = (i + 1) / 20 * TAU, R = 18;
      const p0x = Math.sin(a0) * R, p0y = 22 + Math.cos(a0) * R, p1x = Math.sin(a1) * R, p1y = 22 + Math.cos(a1) * R;
      for (const zz of [-1.2, 1.2]) {
        fw.quad(p0x, p0y, zz - 0.2, p1x, p1y, zz - 0.2, p1x, p1y, zz + 0.2, p0x, p0y, zz + 0.2, Math.sin(a0), Math.cos(a0), 0, 0xf0f0f4, 0);
        fw.quad(p0x * 0.97, p0y * 0.97 + 22 * 0.03, zz, p1x * 0.97, p1y * 0.97 + 22 * 0.03, zz, p1x, p1y, zz, p0x, p0y, zz, 0, 0, zz > 0 ? 1 : -1, 0xff3fa4, MAT.NIGHT);
      }
      if (i % 2 === 0) {
        fw.quad(0, 22, -0.1, p0x, p0y, -0.1, p0x, p0y, 0.1, 0, 22, 0.1, Math.cos(a0), -Math.sin(a0), 0, 0xd8d8e0, 0);
        fw.box(p0x - 0.9, p0y - 2.2, -1.0, p0x + 0.9, p0y - 0.4, 1.0, NEON[i / 2 % NEON.length], 0);
      }
    }
    fw.part = 0;
    for (const s of [-1, 1]) for (const zz of [-2.5, 2.5]) fw.quad(s * 9, 0, zz, s * 9 + s * 0.8, 0, zz, 0.4 * s, 22, zz * 0.5, 0, 22, zz * 0.5, 0, 0, zz > 0 ? 1 : -1, 0xd8d8e0, 0);
    fw.box(-0.6, 21.4, -2.6, 0.6, 22.6, 2.6, 0x8a8a92, 0);
    G.ferris = fw;
    // props
    const lamp = new Geo(128);
    lamp.cyl(0, 0, 0, 7.6, 0.14, 0.1, 5, 0x5a5e66, 0, false);
    lamp.box(-0.07, 7.4, 0, 0.07, 7.6, 2.8, 0x5a5e66, 0);
    lamp.box(-0.28, 7.2, 2.2, 0.28, 7.45, 3.0, 0x3a3e46, 0);
    lamp.box(-0.24, 7.15, 2.25, 0.24, 7.2, 2.95, 0xfff2c8, MAT.NIGHT, { bottom: true });
    G.lamp = lamp;
    const tl = new Geo(256);
    tl.cyl(0, 0, 0, 5.2, 0.13, 0.11, 5, 0x3a3e46, 0, false);
    tl.box(-0.25, 3.6, -0.25, 0.25, 4.9, 0.25, 0x22242a, 0);
    for (const zz of [-0.27, 0.27]) { tl.box(-0.12, 4.4, zz - 0.02, 0.12, 4.75, zz + 0.02, 0xffffff, MAT.EMA); }
    for (const xx of [-0.27, 0.27]) { tl.box(xx - 0.02, 3.8, -0.12, xx + 0.02, 4.15, 0.12, 0xffffff, MAT.EMB); }
    G.light = tl;
    const hy = new Geo(64); hy.cyl(0, 0, 0, 0.7, 0.22, 0.18, 6, 0xd83a2a, 0); hy.box(-0.3, 0.4, -0.08, 0.3, 0.52, 0.08, 0xd83a2a, 0); G.hydrant = hy;
    const bin = new Geo(64); bin.box(-0.35, 0, -0.35, 0.35, 1.0, 0.35, 0x2a7a4a, 0, { top: 0x1a5a3a }); G.bin = bin;
    const bench = new Geo(64); bench.box(-1, 0.42, -0.25, 1, 0.5, 0.25, 0x8a5a3a, 0); bench.box(-1, 0.5, -0.3, 1, 0.95, -0.22, 0x8a5a3a, 0); bench.box(-0.95, 0, -0.2, -0.85, 0.42, 0.2, 0x3a3a3e, 0); bench.box(0.85, 0, -0.2, 0.95, 0.42, 0.2, 0x3a3a3e, 0); G.bench = bench;
    const cone = new Geo(64); cone.cyl(0, 0, 0, 0.8, 0.3, 0.05, 6, 0xff7a20, 0); cone.box(-0.32, 0, -0.32, 0.32, 0.06, 0.32, 0xff7a20, 0); G.cone = cone;
    const bar = new Geo(128);
    bar.box(-2.2, 0.6, -0.12, 2.2, 1.1, 0.12, 0xf4f6fa, 0);
    for (let i = 0; i < 4; i++) bar.box(-2.0 + i * 1.1, 0.62, -0.13, -1.55 + i * 1.1, 1.08, 0.13, 0x2ae8ff, MAT.GLOW);
    bar.box(-2.1, 0, -0.3, -1.8, 0.6, 0.3, 0x3a3e48, 0); bar.box(1.8, 0, -0.3, 2.1, 0.6, 0.3, 0x3a3e48, 0);
    G.barrier = bar;
    const news = new Geo(64); news.box(-0.3, 0, -0.25, 0.3, 1.1, 0.25, 0x2a5ad8, 0); news.box(-0.25, 0.7, 0.25, 0.25, 1.0, 0.27, 0xd8e8f8, 0); G.news = news;
    const spikes = new Geo(128); spikes.box(-3.6, 0, -0.3, 3.6, 0.08, 0.3, 0x2a2a30, 0); for (let x = -3.4; x < 3.5; x += 0.5) spikes.cyl(x, 0, 0.08, 0.3, 0.08, 0.0, 4, 0xc8c8d0, 0, false); G.spikes = spikes;
    // pickups
    const crate = new Geo(128); crate.box(-0.5, 0, -0.5, 0.5, 0.8, 0.5, 0x2a2e38, 0); crate.box(-0.52, 0.32, -0.52, 0.52, 0.48, 0.52, 0xffffff, MAT.EMA); G.crate = crate;
    const cash = new Geo(64); cash.box(-0.45, 0, -0.25, 0.45, 0.35, 0.25, 0x3ac85a, 0, { top: 0x7ae88a }); cash.box(-0.46, 0.1, -0.26, 0.46, 0.18, 0.26, 0xffe060, MAT.GLOW); G.cash = cash;
    const heal = new Geo(64); heal.box(-0.4, 0, -0.4, 0.4, 0.7, 0.4, 0xf4f4f8, 0); heal.box(-0.3, 0.25, -0.42, 0.3, 0.45, 0.42, 0xff3040, MAT.GLOW); heal.box(-0.1, 0.05, -0.42, 0.1, 0.65, 0.42, 0xff3040, MAT.GLOW); G.heal = heal;
    const shard = new Geo(64); shard.blob(0, 0.9, 0, 0.45, 0.9, 0xffffff, MAT.EMA, 5); G.shard = shard;
    const pkg = new Geo(64); pkg.box(-0.4, 0, -0.35, 0.4, 0.6, 0.35, 0xb88a5a, 0, { top: 0xc89a6a }); pkg.box(-0.41, 0.25, -0.36, 0.41, 0.35, 0.36, 0xffffff, MAT.EMA); G.pkg = pkg;
    const relay = new Geo(128); relay.box(-0.6, 0, -0.4, 0.6, 1.8, 0.4, 0x3a3e48, 0); relay.box(-0.5, 1.2, 0.41, 0.5, 1.6, 0.43, 0xffffff, MAT.EMA); relay.cyl(0, 0, 1.8, 3.4, 0.06, 0.04, 4, 0x8a8a92, 0, false); relay.box(-0.1, 3.3, -0.1, 0.1, 3.5, 0.1, 0xffffff, MAT.EMA); G.relay = relay;
    // markers, rings, shadows, particles, projectiles, beams
    const mk = new Geo(128); mk.cyl(0, 0, 0, 3, 1, 1, 14, 0xffffff, MAT.EMA, false); G.marker = mk;
    const chev = new Geo(64);
    chev.quad(-0.6, 0.6, 0, 0, 0, 0, 0, 0.35, 0, -0.6, 0.95, 0, 0, 0, 1, 0xffffff, MAT.EMA); chev.quad(0.6, 0.6, 0, 0, 0, 0, 0, 0.35, 0, 0.6, 0.95, 0, 0, 0, 1, 0xffffff, MAT.EMA);
    chev.quad(-0.6, 0.6, 0, 0, 0, 0, 0, 0.35, 0, -0.6, 0.95, 0, 0, 0, -1, 0xffffff, MAT.EMA); chev.quad(0.6, 0.6, 0, 0, 0, 0, 0, 0.35, 0, 0.6, 0.95, 0, 0, 0, -1, 0xffffff, MAT.EMA);
    G.chevron = chev;
    const ring = new Geo(256);
    for (let i = 0; i < 24; i++) { const a0 = i / 24 * TAU, a1 = (i + 1) / 24 * TAU; for (const [r0, r1] of [[0.85, 1]]) ring.quad(Math.sin(a0) * r0, 0, Math.cos(a0) * r0, Math.sin(a1) * r0, 0, Math.cos(a1) * r0, Math.sin(a1) * r1, 0, Math.cos(a1) * r1, Math.sin(a0) * r1, 0, Math.cos(a0) * r1, 0, 1, 0, 0xffffff, MAT.EMA); }
    G.ring = ring;
    const shc = new Geo(32); shc.flat(-1, -1, 1, 1, 0, 0x000000, MAT.EMA); G.shadow = shc;
    const shp = new Geo(64); for (let i = 0; i < 8; i++) { const a0 = i / 8 * TAU, a1 = (i + 1) / 8 * TAU; shp.tri(0, 0, 0, Math.sin(a0), 0, Math.cos(a0), Math.sin(a1), 0, Math.cos(a1), 0x000000, MAT.EMA, false); } G.blob = shp;
    const puff = new Geo(36); puff.box(-0.62, -0.62, -0.62, 0.62, 0.62, 0.62, 0xffffff, MAT.TINTA, { flat: true, bottom: true }); G.puff = puff;
    const fire = new Geo(64); fire.blob(0, 0, 0, 1, 1, 0xffffff, MAT.EMA, 4); G.fire = fire;
    const chip = new Geo(32); chip.box(-0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 0xffffff, MAT.TINTA); G.chip = chip;
    const proj = new Geo(64); proj.box(-0.15, -0.15, -0.15, 0.15, 0.15, 0.15, 0xffffff, MAT.EMA); G.proj = proj;
    const rocket = new Geo(96); rocket.box(-0.15, -0.15, -0.8, 0.15, 0.15, 0.8, 0xd8d8e0, 0); rocket.box(-0.12, -0.12, -1.2, 0.12, 0.12, -0.8, 0xffffff, MAT.EMA); rocket.box(-0.4, -0.02, -0.8, 0.4, 0.02, -0.5, 0x3a3e48, 0); G.rocket = rocket;
    const beam = new Geo(128);
    for (let i = 0; i < 10; i++) { const a0 = i / 10 * TAU, a1 = (i + 1) / 10 * TAU; beam.tri(0, 0, 0, Math.sin(a1) * 0.42, -1, Math.cos(a1) * 0.42, Math.sin(a0) * 0.42, -1, Math.cos(a0) * 0.42, 0xffffff, MAT.EMA, false); }
    G.beam = beam;
    const cone2 = new Geo(64); // headlight beam (night)
    cone2.quad(-0.9, 0.6, 0, 0.9, 0.6, 0, 5, 0.0, 22, -5, 0.0, 22, 0, 1, 0, 0xffffff, MAT.EMA);
    G.hlbeam = cone2;
    return G;
  }
  const PROP_MESH = ['lamp', 'light', 'hydrant', 'bin', 'bench', 'cone', 'barrier', 'news'];
  const PED_MESH = ['ped0', 'ped1', 'ped2'];
  const SHIRTS = [0xe84a4a, 0x4a8ae8, 0xf0d040, 0x5ac85a, 0xf08ac0, 0xf0f0f0, 0x8a5ad8, 0xff8a3a, 0x3ad8c8, 0x2a2a2a];
  const PANTS = [0x2a3a5a, 0x3a3a3e, 0x6a5a4a, 0x1a1a22, 0xc8b88a, 0x4a4a6a];

  // ------------------------------------------------------------------
  //  Entities
  // ------------------------------------------------------------------
  let UID = 1;
  class Vehicle {
    constructor(type, x, z, yaw, color) {
      const T = this.T = VT[type];
      this.type = type; this.id = UID++;
      this.x = x; this.z = z; this.y = 0; this.yaw = yaw;
      this.vx = 0; this.vz = 0; this.vy = 0; this.w = 0; this.gv = 0;
      this.pitch = 0; this.roll = 0; this.spd = 0; this.vf = 0; this.vl = 0;
      this.hp = T.hp; this.color = color === undefined ? T.cols[Math.floor(Math.random() * T.cols.length)] : color;
      this.rgb = hex3(this.color);
      this.driver = null; this.passenger = null; this.ai = null;
      this.inp = { steer: 0, gas: 0, brake: 0, hand: false, nitro: false };
      this.air = 0; this.airT = 0; this.nitroTank = 1; this.nitroOn = false; this.dead = false; this.burn = 0;
      this.engineOff = 0; this.siren = !!T.cop; this.spiked = 0; this.wreckT = 0; this.ground = true; this.inWater = 0;
      this.smokeT = 0; this.brakeLight = 0; this.horn = 0; this.lastHitBy = null; this.flash = 0; this.mission = false;
      this.rad = T.W / 2 + 0.05; this.nc = T.L > 6 ? 3 : T.bike ? 1 : 2;
    }
  }
  class Ped {
    constructor(x, z, kind) {
      this.id = UID++;
      this.x = x; this.z = z; this.y = 0.12; this.yaw = Math.random() * TAU;
      this.vx = 0; this.vz = 0; this.vy = 0; this.spin = 0; this.pitch = 0;
      this.kind = kind || 'civ'; this.mesh = kind === 'cop' ? 'cop' : PED_MESH[Math.floor(Math.random() * 3)];
      this.shirt = hex3(kind === 'cop' ? 0x1a2a40 : pick(SHIRTS)); this.pants = hex3(kind === 'cop' ? 0x22283a : pick(PANTS));
      this.state = 'walk'; this.t = 0; this.phase = Math.random() * 6; this.spd = 1.2 + Math.random() * 0.5;
      this.hp = kind === 'cop' ? 30 : 20; this.fade = 1; this.shootT = 1 + Math.random();
      this.route = null; this.tx = x; this.tz = z;
    }
  }

  // particles: struct-of-arrays pool
  class FX {
    constructor(n) {
      this.n = n; this.count = 0;
      const F = () => new Float32Array(n);
      this.x = F(); this.y = F(); this.z = F(); this.vx = F(); this.vy = F(); this.vz = F();
      this.life = F(); this.max = F(); this.size = F(); this.grow = F(); this.r = F(); this.g = F(); this.b = F(); this.grav = F(); this.rot = F(); this.a = F();
      this.kind = new Uint8Array(n); // 0 puff (blend), 1 fire (blend glow), 2 chip (opaque lit), 3 spark (opaque glow)
    }
    add(kind, x, y, z, vx, vy, vz, life, size, col, grow, grav, alpha) {
      let i = this.count;
      if (i >= this.n) { i = Math.floor(Math.random() * this.n); } else this.count++;
      this.kind[i] = kind; this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
      this.life[i] = life; this.max[i] = life; this.size[i] = size; this.grow[i] = grow || 0; this.grav[i] = grav || 0; this.rot[i] = Math.random() * 6;
      this.r[i] = ((col >> 16) & 255) / 255; this.g[i] = ((col >> 8) & 255) / 255; this.b[i] = (col & 255) / 255; this.a[i] = alpha || 0.8;
    }
    burst(kind, x, y, z, n, spd, life, size, col, up, grav, grow) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, s = spd * (0.3 + Math.random() * 0.7);
        this.add(kind, x, y, z, Math.cos(a) * s, (up || 0) * (0.5 + Math.random()), Math.sin(a) * s, life * (0.6 + Math.random() * 0.4), size * (0.7 + Math.random() * 0.6), Array.isArray(col) ? col[Math.floor(Math.random() * col.length)] : col, grow, grav);
      }
    }
    update(dt) {
      for (let i = this.count - 1; i >= 0; i--) {
        this.life[i] -= dt;
        if (this.life[i] <= 0) { this.copy(--this.count, i); continue; }
        this.vy[i] -= this.grav[i] * dt;
        this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt;
        if (this.kind[i] >= 2 && this.y[i] < 0.1) { this.y[i] = 0.1; this.vy[i] *= -0.3; this.vx[i] *= 0.7; this.vz[i] *= 0.7; }
        if (this.kind[i] < 2) { const k = 1 - dt * 1.2; this.vx[i] *= k; this.vz[i] *= k; }
        this.size[i] += this.grow[i] * dt; this.rot[i] += dt * 3;
      }
    }
    copy(s, d) {
      if (s === d) return;
      for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'life', 'max', 'size', 'grow', 'r', 'g', 'b', 'grav', 'rot', 'a', 'kind']) this[k][d] = this[k][s];
    }
    clear() { this.count = 0; }
  }

  // ------------------------------------------------------------------
  //  The game
  // ------------------------------------------------------------------
  class Game {
    constructor(env) {
      this.env = env; this.opts = env.opts; this.t = 0; this.frame = 0;
      const n = env.players.length;
      this.n2 = n >= 2;
      this.mode = this.n2 ? (env.opts.mode2 || 'Co-op Story') : (env.opts.mode1 || 'Story');
      this.story = this.mode === 'Story' || this.mode === 'Co-op Story';
      this.versus = this.mode === 'Heat Run' || this.mode === 'Clout Battle';
      this.dens = { Normal: 1, Heavy: 1.4, Light: 0.55 }[env.opts.traffic] || 1;
      this.copMul = { Normal: 1, Relaxed: 0.6, Ruthless: 1.4 }[env.opts.cops] || 1;
      this.loadSave();
      if (this.story && env.opts.save === 'New game') this.resetSave();
      this.city = new City(20411);
      this.R = new Renderer(960, 540);
      this.glFail = !this.R.ok;
      this.fx = new FX(700);
      this.vehicles = []; this.peds = []; this.drones = []; this.projectiles = []; this.pickups = []; this.debris = []; this.tracers = []; this.roadblocks = [];
      this.gunship = null; this.popups = [];
      this.vgrid = new Array(80 * 80); this.used = [];
      for (let i = 0; i < this.vgrid.length; i++) this.vgrid[i] = [];
      this.tmpA = []; this.tmpB = [];
      this.shake = [new Shake(), new Shake()];
      this.banner = [new Banner(), new Banner()];
      this.clock = { Morning: 8.5, Noon: 12.5, Sunset: 18.2, Night: 22 }[env.opts.time] || 9;
      this.cycle = env.opts.cycle !== 'Off';
      this.weather = env.opts.weather || 'Clear';
      this.rain = this.weather === 'Rain' ? 1 : 0; this.rainTarget = this.rain; this.weatherT = 60 + Math.random() * 90;
      this.radio = 0; this.radioShow = 0;
      this.governor = { lvl: FORCE_Q >= 0 ? FORCE_Q : n >= 2 ? 2 : 1, ema: 16.7, last: 0, bad: 0, good: 0, backoff: 6, cool: 2, skip: 2 };
      this.debugInfo = { upd: 0, drw: 0 };
      this.minimapImg = this.city.minimap();
      // players
      const P = this.city.places;
      this.players = env.players.map((ep, i) => this.makePlayer(ep, i));
      this.sharedHeat = this.mode === 'Co-op Story' || (!this.n2);
      if (this.sharedHeat && this.n2) this.players[1].heat = this.players[0].heat;
      const start = P.safehouse;
      const ax = Math.cos(start.yaw), az = -Math.sin(start.yaw), ox = Math.sin(start.yaw), oz = Math.cos(start.yaw);
      this.players.forEach((p, i) => {
        p.x = start.x + ax * (7 + i * 2.5) - ox * 2; p.z = start.z + az * (7 + i * 2.5) - oz * 2; p.yaw = start.yaw;
      });
      this.startCar = { x: start.x + ox * 3 + ax * 13, z: start.z + oz * 3 + az * 13, yaw: start.yaw + Math.PI / 2 };
      this.chunks = new Array(NCH * NCH).fill(null);
      if (!this.glFail) this.initGL();
      this.initSystems();
      if (!this.versus) { const s = this.startCar, v = this.addVehicle(this.n2 ? 'muscle' : 'compact', s.x, s.z, s.yaw, 0xff3fa4); v.ai = { kind: 'parked' }; }
      if (this.mode === 'Heat Run') this.startHeatRun();
      else if (this.mode === 'Clout Battle') this.startCloutBattle();
      else this.startRoam();
      Music.stop();
    }
    makePlayer(ep, i) {
      const char = i === 0 ? 'juno' : 'kit';
      return {
        i, ep, char, name: char === 'juno' ? 'Juno' : 'Kit', color: ep.color,
        x: 0, z: 0, y: 0.12, yaw: 0, vx: 0, vz: 0, vy: 0, onGround: true, hp: 100, armor: 0,
        veh: null, seat: null, state: 'foot', downT: 0, phase: 0, anim: 0, pitch: 0, spin: 0,
        ammo: { fists: Infinity, pistol: Infinity, smg: 0, shotgun: 0, sticky: 0, emp: 0 }, w: 1, fireT: 0, punchT: 0, rollT: 0, rollCD: 0,
        heat: { level: 0, pts: 0, seenT: 99, lx: 0, lz: 0, cool: 0, searchR: 0, flash: 0, wipeCD: 0, lock: 0 },
        clout: { v: 120, peak: 120, total: 0, combo: 0, comboT: 0, idle: 0, drift: 0, chat: [], chatT: 2 },
        cam: { yaw: 0, pitch: 0.28, dist: 7, x: 0, y: 5, z: 0, fov: 1.15, orbitT: 9, fwd: new Float32Array(3), right: new Float32Array(3), up: new Float32Array(3), vp: M4.create(), view: M4.create(), proj: M4.create(), planes: new Float32Array(24), aspect: 16 / 9, hl: new Float32Array(4), hlDir: new Float32Array(2), tx: 0, ty: 0, tz: 0, snap: true },
        hackCD: 0, hackFlash: 0, hackTarget: null, lock: null, aim: false, bust: 0, respawnT: 0, msg: null, msgT: 0, phone: null,
        stats: { jumps: 0, near: 0, takedowns: 0, maxAir: 0, distance: 0 }, nearCD: 0, lastVeh: null, tagged: 0, score: 0, invuln: 0,
      };
    }
    get human() { return this.players; }

    // ---------- save ----------
    loadSave() {
      const d = { cash: 500, mission: 0, stunts: [], shards: [], races: {}, hover: false, played: 0 };
      try { this.save = Object.assign(d, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { this.save = d; }
    }
    resetSave() { this.save = { cash: 500, mission: 0, stunts: [], shards: [], races: {}, hover: false, played: 0 }; this.writeSave(); }
    writeSave() { if (!this.story) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) { /* ignore */ } }
    get cash() { return this.save.cash; }
    addCash(n) { this.save.cash = Math.max(0, Math.round(this.save.cash + n)); }

    // ---------- spatial grid of vehicles ----------
    gridBuild() {
      for (const c of this.used) this.vgrid[c].length = 0;
      this.used.length = 0;
      for (const v of this.vehicles) {
        const c = clamp(Math.floor(v.x / 16) + 2, 0, 79) + clamp(Math.floor(v.z / 16) + 2, 0, 79) * 80;
        const cell = this.vgrid[c];
        if (!cell.length) this.used.push(c);
        cell.push(v);
      }
    }
    near(x, z, r, out) {
      out.length = 0;
      const x0 = clamp(Math.floor((x - r) / 16) + 2, 0, 79), x1 = clamp(Math.floor((x + r) / 16) + 2, 0, 79);
      const z0 = clamp(Math.floor((z - r) / 16) + 2, 0, 79), z1 = clamp(Math.floor((z + r) / 16) + 2, 0, 79);
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
        const cell = this.vgrid[cx + cz * 80];
        for (let i = 0; i < cell.length; i++) { const v = cell[i]; if (Math.abs(v.x - x) < r && Math.abs(v.z - z) < r) out.push(v); }
      }
      return out;
    }

    // ---------- vehicle physics ----------
    stepVehicle(v, dt) {
      const C = this.city, T = v.T, inp = v.inp;
      if (v.engineOff > 0) v.engineOff -= dt;
      if (v.spiked > 0) v.spiked -= dt;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = -fz, rz = fx;
      let vf = v.vx * fx + v.vz * fz, vl = v.vx * rx + v.vz * rz;
      const live = !v.dead && v.hp > 0 && v.engineOff <= 0 && v.driver && v.inWater < 0.3;
      v.nitroOn = false;
      if (v.ground) {
        const maxV = T.maxV * (v.spiked > 0 ? 0.45 : 1) * (v.ai && v.ai.kind === 'traffic' ? 0.8 : 1);
        if (live && inp.gas > 0) {
          const lim = maxV * (inp.nitro && T.nitro && v.nitroTank > 0 ? 1.28 : 1);
          if (vf < lim) vf += T.acc * inp.gas * dt * (vf > lim * 0.75 ? clamp((lim - vf) / (lim * 0.25), 0.15, 1) : 1) * (vf < -0.5 ? 2.5 : 1);
        }
        if (live && inp.nitro && T.nitro && v.nitroTank > 0) {
          vf += 16 * dt; v.nitroTank = Math.max(0, v.nitroTank - dt / 3.5); v.nitroOn = true;
        } else if (T.nitro) v.nitroTank = Math.min(1, v.nitroTank + dt / 14);
        if (inp.brake > 0) {
          if (vf > 0.5) vf = Math.max(0, vf - 30 * inp.brake * dt);
          else if (live) vf = Math.max(-13, vf - T.acc * 0.6 * dt);
        }
        if (!(inp.gas > 0) && !(inp.brake > 0)) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (2.2 + Math.abs(vf) * 0.03) * dt);
        if (inp.hand) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 7 * dt);
        vf -= vf * Math.abs(vf) * 0.0006 * dt * 60 * (vf > maxV ? 1 : 0.1);
        // lateral grip (drifts with the handbrake)
        const wet = this.rain > 0.5 ? 0.82 : 1;
        let grip = T.grip * wet * (inp.hand ? 0.16 : 1) * (v.spiked > 0 ? 0.5 : 1);
        if (T.hover) grip *= 0.75;
        vl *= Math.max(0, 1 - grip * dt);
        // steering
        const sp = Math.abs(vf);
        const sf = clamp(sp / 5, 0, 1) * (1 - 0.42 * clamp(sp / T.maxV, 0, 1));
        let wt = -inp.steer * T.steer * sf * (vf < -0.2 ? -1 : 1);
        if (inp.hand && sp > 6) wt *= 1.6;
        v.w = approach(v.w, wt, (inp.hand ? 9 : 14) * dt);
      } else {
        v.w *= Math.max(0, 1 - 1.5 * dt);
        if (v.driver && inp.steer) v.w = approach(v.w, -inp.steer * 1.4, 2 * dt);
      }
      v.yaw += v.w * dt;
      v.vx = fx * vf + rx * vl; v.vz = fz * vf + rz * vl;
      v.vf = vf; v.vl = vl;
      v.x += v.vx * dt; v.z += v.vz * dt;
      // vertical: ramps, bridge humps, curbs, water
      let g = C.groundH(v.x, v.z);
      const wat = g < -1;
      if (T.hover && wat) g = WATER_Y + 0.35;
      if (v.ground) {
        const d = g - v.y;
        const k = C.T(Math.floor(v.x / TS), Math.floor(v.z / TS));
        const smooth = Math.abs(d) < 0.22 && (k < 0 || (C.rampAt[k] < 0 && C.tt[k] !== T_BRIDGE));
        if (smooth) { v.y = g; v.gv = 0; }
        else {
          const pred = v.y + (v.gv - 22 * dt) * dt;
          if (g < pred - 0.03) { v.ground = false; v.vy = v.gv; v.airT = 0; v.y += v.vy * dt; }
          else if (d > 1.0 && C.rampAt[k] >= 0) { // ramp side/back: a wall
            v.x -= v.vx * dt * 1.5; v.z -= v.vz * dt * 1.5; v.vx *= -0.3; v.vz *= -0.3;
          } else { v.gv = clamp(d / dt, -30, 30); v.y = g; }
        }
      } else {
        v.vy -= 22 * dt; v.y += v.vy * dt; v.airT += dt;
        if (v.y <= g) {
          const imp = -v.vy;
          v.y = g; v.ground = true; v.gv = 0; v.vy = 0;
          if (!wat || T.hover) this.onLand(v, imp);
        }
      }
      // water: sink
      if (wat && !T.hover && v.y < 0.2) {
        v.inWater += dt;
        v.vx *= 1 - 2.5 * dt; v.vz *= 1 - 2.5 * dt; v.w *= 0.9;
        if (v.inWater < dt * 1.5) this.splash(v.x, v.z, 30, v);
        v.y = Math.max(-2.4, Math.min(v.y, WATER_Y - v.inWater * 0.6));
        if (v.inWater > 1.6 && !v.dead) { v.dead = true; v.hp = 0; v.wreckT = 8; this.ejectAll(v, true); }
      }
      // body attitude
      const tp = v.ground ? clamp(-v.gv / Math.max(4, Math.abs(vf)), -0.5, 0.5) * Math.sign(vf || 1) : clamp(v.vy * 0.03, -0.5, 0.4);
      v.pitch = approach(v.pitch, tp + (v.ground ? clamp(-(inp.gas - inp.brake) * 0.02, -0.03, 0.03) : 0), dt * 3);
      v.roll = approach(v.roll, v.ground ? clamp(v.w * Math.abs(vf) * 0.006, -0.12, 0.12) * (T.bike ? -3 : 1) : v.roll * 0.98, dt * 2);
      v.spd = Math.hypot(v.vx, v.vz);
      if (inp.brake > 0 && vf > 1) v.brakeLight = 1; else v.brakeLight = 0;
      // damage effects
      if (!v.dead && v.hp <= 0) {
        v.burn += dt;
        if (v.driver && v.driver.ai) this.ejectAll(v, false);
        if (v.burn > 2.6) this.explodeVehicle(v);
      }
      v.smokeT -= dt;
      if (v.smokeT <= 0 && (v.hp < T.hp * 0.5 || v.dead)) {
        v.smokeT = v.dead ? 0.15 : v.hp < T.hp * 0.25 ? 0.07 : 0.14;
        const hx = v.x + fx * T.L * 0.32, hz = v.z + fz * T.L * 0.32;
        const fire = v.hp <= 0 && !v.dead || (v.hp < T.hp * 0.15 && Math.random() < 0.5);
        this.fx.add(0, hx, v.y + 1.1, hz, (Math.random() - 0.5) * 0.6, 2 + Math.random(), (Math.random() - 0.5) * 0.6, 1.4, 0.45, v.hp < T.hp * 0.25 || v.dead ? 0x3a3a3e : 0x9a9a9a, 0.9, 0, 0.42);
        if (fire) this.fx.add(1, hx, v.y + 1.0, hz, (Math.random() - 0.5), 2.5, (Math.random() - 0.5), 0.5, 0.6, pick([0xff8a20, 0xffc030, 0xff4a10]), -0.6);
      }
      if (v.nitroOn && this.frame % 2 === 0) this.fx.add(1, v.x - fx * T.L * 0.55, v.y + 0.45, v.z - fz * T.L * 0.55, -v.vx * 0.1, 0.3, -v.vz * 0.1, 0.25, 0.35, 0x40c0ff, -0.8);
      if (v.ground && Math.abs(vl) > 5 && v.spd > 8 && this.frame % 3 === 0) {
        this.fx.add(0, v.x - fx * T.L * 0.4, v.y + 0.3, v.z - fz * T.L * 0.4, 0, 0.6, 0, 0.9, 0.5, this.rain > 0.5 ? 0xd0e0f0 : 0xd8d8d8, 1.5, 0, 0.45);
      }
    }
    onLand(v, imp) {
      if (imp > 9) {
        this.fx.burst(0, v.x, v.y + 0.3, v.z, 6, 4, 0.7, 0.6, 0xc8c0b0, 1, 0, 1);
        if (imp > 17) v.hp -= (imp - 17) * 3;
        const p = v.driver && v.driver.cam ? v.driver : null;
        if (p) { this.env.rumble(p.i, Math.min(1, imp / 25), 0.3, 160); this.shake[p.i].add(Math.min(6, imp / 4), 0.2); Sound.thud(); }
      }
      const p = v.driver && v.driver.cam ? v.driver : null;
      if (p && v.airT > 0.6) this.stuntLand(p, v);
    }
    // world collisions for a vehicle (buildings, rails, poles, props)
    collideWorld(v) {
      const C = this.city, T = v.T, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), r = v.rad;
      let hit = 0, hnx = 0, hnz = 0;
      for (let c = 0; c < v.nc; c++) {
        const off = v.nc === 1 ? 0 : (c / (v.nc - 1) - 0.5) * (T.L - r * 2);
        const cx = v.x + fx * off, cz = v.z + fz * off;
        const tx0 = Math.floor((cx - r) / TS), tx1 = Math.floor((cx + r) / TS), tz0 = Math.floor((cz - r) / TS), tz1 = Math.floor((cz + r) / TS);
        for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) {
          let s, top;
          if (tx < 0 || tz < 0 || tx >= NT || tz >= NT) { s = 2; top = 1; } else { const k = tx + tz * NT; s = C.solid[k]; top = C.top[k]; }
          if (!s || v.y > top - 0.2) continue;
          if (s === 2 && T.hover) continue;
          let nx, nz, pen;
          if (s === 3) {
            const px = tx * TS + 2, pz = tz * TS + 2, dx = cx - px, dz = cz - pz, d = Math.hypot(dx, dz), rr = r + 0.55;
            if (d >= rr || d < 1e-4) continue;
            nx = dx / d; nz = dz / d; pen = rr - d;
          } else {
            const qx = clamp(cx, tx * TS, tx * TS + TS), qz = clamp(cz, tz * TS, tz * TS + TS);
            let dx = cx - qx, dz = cz - qz, d = Math.hypot(dx, dz);
            if (d >= r) continue;
            if (d < 1e-4) { // centre inside: push out along the smallest axis
              const l = cx - tx * TS, rr2 = tx * TS + TS - cx, u = cz - tz * TS, dd = tz * TS + TS - cz, m = Math.min(l, rr2, u, dd);
              if (m === l) { dx = -1; dz = 0; } else if (m === rr2) { dx = 1; dz = 0; } else if (m === u) { dx = 0; dz = -1; } else { dx = 0; dz = 1; }
              d = 0; nx = dx; nz = dz; pen = r + m;
            } else { nx = dx / d; nz = dz / d; pen = r - d; }
          }
          v.x += nx * pen; v.z += nz * pen;
          const vn = v.vx * nx + v.vz * nz;
          if (vn < 0) {
            v.vx -= 1.3 * vn * nx; v.vz -= 1.3 * vn * nz;
            v.vx *= 0.92; v.vz *= 0.92;
            v.w += (off * (nx * fz - nz * fx)) * vn * 0.05;
            if (-vn > hit) { hit = -vn; hnx = nx; hnz = nz; }
          }
        }
      }
      if (hit > 3) this.crash(v, null, hit, v.x - hnx * r, v.z - hnz * r);
      // props
      if (v.spd > 1.5) {
        const k = C.chunkOf(v.x, v.z);
        if (k >= 0) {
          const L = C.chunkProps[k];
          for (let i = 0; i < L.length; i++) {
            const p = C.props[L[i]];
            if (!p.alive) continue;
            const dx = p.x - v.x, dz = p.z - v.z;
            if (dx * dx + dz * dz > (T.L * 0.5 + 0.8) ** 2) continue;
            const al = dx * fx + dz * fz, lat = dx * -fz + dz * fx;
            if (Math.abs(al) < T.L / 2 + 0.4 && Math.abs(lat) < T.W / 2 + 0.4) this.smashProp(p, v);
          }
        }
      }
    }
    smashProp(p, v) {
      p.alive = false; p.t = 25;
      const sp = v ? v.spd : 8;
      this.debris.push({ mesh: PROP_MESH[p.kind], x: p.x, y: 0.1, z: p.z, vx: (v ? v.vx : 0) * 0.7 + (Math.random() - 0.5) * 4, vy: 3 + sp * 0.25, vz: (v ? v.vz : 0) * 0.7 + (Math.random() - 0.5) * 4, yaw: p.yaw, pitch: 0, roll: 0, sp: (Math.random() - 0.5) * 10, t: 3 });
      this.fx.burst(3, p.x, 1, p.z, 5, 5, 0.5, 0.18, 0xffe080, 4, 15);
      if (v) { v.vx *= 0.93; v.vz *= 0.93; }
      if (p.kind === P_HYDRANT) for (let i = 0; i < 14; i++) this.fx.add(0, p.x, 0.5, p.z, (Math.random() - 0.5) * 2, 6 + Math.random() * 6, (Math.random() - 0.5) * 2, 1.2, 0.4, 0xc8e8ff, 0.5, 9, 0.7);
      if (p.kind === P_BARRIER && v && v.driver && v.driver.cam) this.addClout(v.driver, 600, 'ROADBLOCK SMASH', 'boom');
      const pl = v && v.driver && v.driver.cam ? v.driver : null;
      if (pl) { Sound.hit(0.4); this.addClout(pl, 25, null, null); this.env.rumble(pl.i, 0.3, 0.2, 80); }
    }
    // vehicle vs vehicle
    collideVehicles() {
      const list = this.vehicles, near = this.tmpA;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        this.near(a.x, a.z, 10, near);
        for (let j = 0; j < near.length; j++) {
          const b = near[j];
          if (b.id <= a.id) continue;
          if (Math.abs(a.y - b.y) > 2) continue;
          this.collidePair(a, b);
        }
      }
    }
    collidePair(a, b) {
      const fa = [Math.sin(a.yaw), Math.cos(a.yaw)], fb = [Math.sin(b.yaw), Math.cos(b.yaw)];
      let best = 0, bnx = 0, bnz = 0, bpx = 0, bpz = 0;
      for (let i = 0; i < a.nc; i++) {
        const oa = a.nc === 1 ? 0 : (i / (a.nc - 1) - 0.5) * (a.T.L - a.rad * 2);
        const ax = a.x + fa[0] * oa, az = a.z + fa[1] * oa;
        for (let j = 0; j < b.nc; j++) {
          const ob = b.nc === 1 ? 0 : (j / (b.nc - 1) - 0.5) * (b.T.L - b.rad * 2);
          const bx = b.x + fb[0] * ob, bz = b.z + fb[1] * ob;
          const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), rr = a.rad + b.rad;
          if (d < rr && rr - d > best) { best = rr - d; bnx = d > 1e-4 ? dx / d : 1; bnz = d > 1e-4 ? dz / d : 0; bpx = (ax + bx) / 2; bpz = (az + bz) / 2; }
        }
      }
      if (best <= 0) return;
      const ma = a.T.mass * (a.dead ? 1.5 : 1), mb = b.T.mass * (b.dead ? 1.5 : 1), tot = ma + mb;
      a.x -= bnx * best * mb / tot; a.z -= bnz * best * mb / tot;
      b.x += bnx * best * ma / tot; b.z += bnz * best * ma / tot;
      const rvx = b.vx - a.vx, rvz = b.vz - a.vz, vn = rvx * bnx + rvz * bnz;
      if (vn >= 0) return;
      const j = -(1.35) * vn / (1 / ma + 1 / mb);
      a.vx -= j * bnx / ma; a.vz -= j * bnz / ma; b.vx += j * bnx / mb; b.vz += j * bnz / mb;
      const ra = (bpx - a.x) * bnz - (bpz - a.z) * bnx, rb = (bpx - b.x) * bnz - (bpz - b.z) * bnx;
      a.w -= ra * j * 0.02 / ma; b.w += rb * j * 0.02 / mb;
      if (-vn > 3) this.crash(a, b, -vn, bpx, bpz);
    }
    crash(a, b, imp, x, z) {
      const dmg = Math.max(0, imp - 5) * 1.6;
      if (a) { a.hp -= dmg * (b ? b.T.mass / a.T.mass : 1) * (a.T.cop ? 0.7 : 1); }
      if (b) { b.hp -= dmg * a.T.mass / b.T.mass * (b.T.cop ? 0.7 : 1); }
      if (imp > 7) this.fx.burst(3, x, 0.8, z, Math.min(12, imp / 2) | 0, 6, 0.4, 0.15, 0xffd060, 3, 18);
      if (imp > 12) this.fx.burst(2, x, 0.8, z, 4, 4, 1.2, 0.25, [a.color, b ? b.color : 0x888888], 3, 18);
      for (const v of [a, b]) {
        if (!v) continue;
        const p = v.driver && v.driver.cam ? v.driver : null;
        if (p) {
          this.env.rumble(p.i, Math.min(1, imp / 20), Math.min(1, imp / 15), 120 + imp * 6);
          this.shake[p.i].add(Math.min(8, imp / 3), 0.25);
          if (imp > 6) this.chat(p, 'crash');
        }
        if (v.ai && v.ai.kind === 'traffic' && imp > 6) v.ai.panic = 6;
      }
      const near = this.nearestPlayerDist(x, z);
      if (near < 120) { if (imp > 14) Sound.punch(Math.min(1, imp / 30)); else if (imp > 5) Sound.hit(Math.min(1, imp / 25)); }
      // crimes: a player ramming someone
      for (const [v, o] of [[a, b], [b, a]]) {
        if (!v || !o) continue;
        const p = v.driver && v.driver.cam ? v.driver : null;
        if (!p) continue;
        o.lastHitBy = p;
        if (o.T.cop && !(this.mode === 'Heat Run' && p.role === 'hunter')) { this.crime(p, 8 + imp * 0.6, x, z); if (imp > 8 && this.t - (o.ramT || -9) > 2.5) { o.ramT = this.t; this.addClout(p, 220, 'RAMMED HALO', 'cop'); } }
        else if (o.driver && imp > 9) this.crime(p, 3, x, z);
        if (this.mode === 'Heat Run' && p.role === 'hunter' && o.driver && o.driver.cam && o.driver.role === 'runner') this.tag(o.driver, imp * 3.2);
      }
    }
    explodeVehicle(v) {
      v.dead = true; v.hp = 0; v.burn = 0; v.wreckT = 30;
      v.rgb = [v.rgb[0] * 0.22, v.rgb[1] * 0.2, v.rgb[2] * 0.2];
      v.vy = 7; v.ground = false; v.w += (Math.random() - 0.5) * 4;
      this.explosion(v.x, v.y + 1, v.z, 8, 70, v.lastHitBy, v);
      this.ejectAll(v, true);
      if (v.lastHitBy) {
        const p = v.lastHitBy;
        if (v.T.cop) { this.crime(p, 40, v.x, v.z); this.addClout(p, 1500, 'HALO TAKEDOWN', 'cop'); p.stats.takedowns++; }
        else { this.crime(p, 14, v.x, v.z); this.addClout(p, 500, 'KABOOM', 'boom'); }
      }
      if (Math.random() < 0.5) this.spawnPickup('cash', v.x + 2, v.z + 1, 60 + Math.floor(Math.random() * 120));
    }
    ejectAll(v, hurt) {
      for (const who of [v.driver, v.passenger]) {
        if (!who) continue;
        if (who.cam) this.exitVehicle(who, true, hurt ? 30 : 0);
      }
      if (v.driver && v.driver.ai) {
        v.driver = null;
        const ped = this.spawnPedAt(v.x - Math.cos(v.yaw) * 2, v.z + Math.sin(v.yaw) * 2, v.T.cop ? 'cop' : 'civ');
        if (ped) { if (hurt) this.knock(ped, (Math.random() - 0.5) * 6, 5, (Math.random() - 0.5) * 6, null); else this.flee(ped, v.x, v.z, 8); }
      }
      if (v.ai) v.ai = null;
      v.siren = false;
    }
    splash(x, z, n, v) {
      for (let i = 0; i < n; i++) this.fx.add(0, x + (Math.random() - 0.5) * 3, WATER_Y + 0.2, z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 6, 5 + Math.random() * 7, (Math.random() - 0.5) * 6, 1.2, 0.6, 0xe0f4ff, 0.6, 14, 0.8);
      if (this.nearestPlayerDist(x, z) < 100) Sound.whoosh();
      const p = v && v.driver && v.driver.cam ? v.driver : null;
      if (p) { this.addClout(p, 400, 'SPLASHDOWN', 'splash'); this.banner[p.i].show('SPLASH!', '#7fd8ff', 1.4, 70); }
    }
    explosion(x, y, z, r, dmg, owner, src) {
      this.fx.burst(1, x, y, z, 22, 9, 0.8, 1.6, [0xffd040, 0xff8020, 0xff4010, 0xfff0a0], 6, -3, -1.2);
      this.fx.burst(0, x, y + 1, z, 12, 5, 2.2, 1.6, [0x3a3a3a, 0x5a5a5a, 0x2a2a2a], 4, -1, 1.4);
      this.fx.burst(3, x, y, z, 14, 14, 0.9, 0.2, 0xffe080, 10, 18);
      for (const p of this.players) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < 90) { this.shake[p.i].add(Math.max(2, 14 - d / 6), 0.45); this.env.rumble(p.i, Math.max(0.2, 1 - d / 60), 0.8, 300); }
      }
      if (this.nearestPlayerDist(x, z) < 160) Sound.explode(clamp(1 - this.nearestPlayerDist(x, z) / 160, 0.3, 1));
      const near = this.near(x, z, r, this.tmpB);
      for (const v of near) {
        if (v === src) continue;
        const d = Math.hypot(v.x - x, v.z - z);
        if (d > r) continue;
        const k = 1 - d / r;
        v.hp -= dmg * k; v.lastHitBy = owner || v.lastHitBy;
        v.vx += (v.x - x) / (d + 0.5) * 12 * k; v.vz += (v.z - z) / (d + 0.5) * 12 * k;
        if (k > 0.3) { v.ground = false; v.vy = 6 * k; }
      }
      for (const ped of this.peds) {
        const d = Math.hypot(ped.x - x, ped.z - z);
        if (d < r * 1.2) this.knock(ped, (ped.x - x) / (d + 0.5) * 9, 7, (ped.z - z) / (d + 0.5) * 9, owner);
        else if (d < 50) this.flee(ped, x, z, 8);
      }
      for (const p of this.players) {
        if (p.veh) continue;
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < r * 1.1 && p.invuln <= 0) { this.hurt(p, 45 * (1 - d / (r * 1.1)) + 10); this.knockPlayer(p, (p.x - x) / (d + 0.5) * 9, 7, (p.z - z) / (d + 0.5) * 9); }
      }
      for (const dr of this.drones) { if (Math.hypot(dr.x - x, dr.z - z) < r && Math.abs(dr.y - y) < r) this.damageDrone(dr, dmg, owner); }
      if (this.gunship && Math.hypot(this.gunship.x - x, this.gunship.z - z) < r + 4 && Math.abs(this.gunship.y - y) < r + 4) this.damageGunship(dmg, owner);
      if (owner && owner.cam) { this.crime(owner, 12, x, z); }
    }
    nearestPlayerDist(x, z) { let d = 1e9; for (const p of this.players) d = Math.min(d, Math.hypot(p.x - x, p.z - z)); return d; }
    nearestPlayer(x, z) { let d = 1e9, b = null; for (const p of this.players) { const dd = Math.hypot(p.x - x, p.z - z); if (dd < d) { d = dd; b = p; } } return b; }

    // ---------- road following ----------
    // target point along a 3-node window of the road graph, lane offset `off` to the right
    roadTarget(v, n0, n1, n2, off, look, out) {
      const C = this.city;
      const ax = C.nodeX(n0), az = C.nodeZ(n0), bx = C.nodeX(n1), bz = C.nodeZ(n1);
      const L = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / L, dz = (bz - az) / L;
      const s = (v.x - ax) * dx + (v.z - az) * dz;
      const t = s + look;
      if (t <= L || n2 < 0) {
        const tt = Math.min(t, L + (n2 < 0 ? 0 : 0));
        out.x = ax + dx * tt - dz * off; out.z = az + dz * tt + dx * off;
      } else {
        const cx = C.nodeX(n2), cz = C.nodeZ(n2), L2 = Math.hypot(cx - bx, cz - bz) || 1, ex = (cx - bx) / L2, ez = (cz - bz) / L2;
        const tt = Math.min(t - L, L2);
        out.x = bx + ex * tt - ez * off; out.z = bz + ez * tt + ex * off;
        out.ex = ex; out.ez = ez;
      }
      out.s = s; out.L = L; out.dx = dx; out.dz = dz;
      if (n2 >= 0) { const cx = C.nodeX(n2), cz = C.nodeZ(n2), L2 = Math.hypot(cx - bx, cz - bz) || 1; out.turn = dx * (cx - bx) / L2 + dz * (cz - bz) / L2; out.nx = (cx - bx) / L2; out.nz = (cz - bz) / L2; } else { out.turn = 1; out.nx = dx; out.nz = dz; }
      return out;
    }
    steerTo(v, tx, tz, gain) {
      const want = Math.atan2(tx - v.x, tz - v.z);
      let d = angDiff(v.yaw, want);
      if (v.vf < -1) d = -d;
      return clamp(-d * (gain || 2.2), -1, 1);
    }
    pickNext(from, at) {
      const C = this.city, opts = C.adj[at];
      if (opts.length === 1) return C.other(opts[0], at);
      const fx = C.nodeX(at) - C.nodeX(from), fz = C.nodeZ(at) - C.nodeZ(from);
      let tot = 0; const w = this.tmpW || (this.tmpW = []); w.length = 0;
      for (const e of opts) {
        const o = C.other(e, at);
        if (o === from) { w.push(0); continue; }
        const dot = (fx * (C.nodeX(o) - C.nodeX(at)) + fz * (C.nodeZ(o) - C.nodeZ(at))) / 4096;
        const ww = dot > 0.5 ? 3 : 1;
        w.push(ww); tot += ww;
      }
      let r = Math.random() * tot;
      for (let i = 0; i < opts.length; i++) { r -= w[i]; if (r <= 0 && w[i] > 0) return C.other(opts[i], at); }
      return from;
    }
    lightGreen(node, fromNode) {
      const L = this.city.lights.get(node);
      if (!L) return true;
      const horiz = Math.abs(this.city.nodeZ(node) - this.city.nodeZ(fromNode)) < 1;
      const t = (L.t + L.flip) % 18;
      return horiz ? (t >= 9 && t < 16) : (t < 7);
    }
    // ---------- AI drivers ----------
    aiDrive(v, dt) {
      const a = v.ai, inp = v.inp;
      if (!a || v.dead || v.hp <= 0) { inp.gas = 0; inp.brake = 1; inp.steer = 0; inp.hand = false; return; }
      a.think = (a.think || 0) - dt;
      if (a.kind === 'traffic') this.aiTraffic(v, dt);
      else if (a.kind === 'cop') this.aiCop(v, dt);
      else if (a.kind === 'path') this.aiPath(v, dt);
      else if (a.kind === 'parked' || a.kind === 'block') { inp.gas = 0; inp.brake = 1; inp.steer = 0; }
      // unstick
      if (a.kind !== 'parked' && a.kind !== 'block') {
        if (inp.gas > 0 && v.spd < 0.8 && !a.rev) { a.stuck = (a.stuck || 0) + dt; if (a.stuck > 1.8) { a.rev = 1.3; a.stuck = 0; } } else if (v.spd > 2) a.stuck = 0;
        if (a.rev > 0) { a.rev -= dt; inp.gas = 0; inp.brake = 1; inp.steer = -inp.steer || 0.8; if (a.rev <= 0) a.rev = 0; }
      }
    }
    aiTraffic(v, dt) {
      const a = v.ai, inp = v.inp, C = this.city;
      const tg = this.roadTarget(v, a.from, a.to, a.next, 2 + a.lane * 4, 6 + v.spd * 0.45, this.tgt || (this.tgt = {}));
      if (tg.s > tg.L - 9) {
        const h = Math.atan2(tg.nx, tg.nz);
        if (Math.abs(angDiff(v.yaw, h)) < 0.6 || tg.s > tg.L + 6) { a.from = a.to; a.to = a.next; a.next = this.pickNext(a.from, a.to); }
      }
      const hw = C.edgeBetween(a.from, a.to);
      let target = (hw && hw.hw ? 21 : 14) * a.pace * (a.panic > 0 ? 1.5 : 1);
      const rem = tg.L - tg.s;
      if (tg.turn < 0.5 && rem < 26) target = Math.min(target, 6.5 + rem * 0.35);
      if (a.panic > 0) a.panic -= dt;
      else if (!this.lightGreen(a.to, a.from) && rem > 11 && rem < 34) target = Math.min(target, Math.max(0, (rem - 12.5) * 0.7));
      // traffic ahead
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      const near = this.near(v.x, v.z, 20, this.tmpB);
      for (const o of near) {
        if (o === v) continue;
        const dx = o.x - v.x, dz = o.z - v.z, al = dx * fx + dz * fz, lat = dx * fz - dz * fx;
        if (al <= 0 || al > 20 || Math.abs(lat) > 2.3) continue;
        const gap = al - (v.T.L + o.T.L) / 2;
        target = Math.min(target, gap < 2.5 ? 0 : Math.max(0, o.vf * 0.9 + (gap - 4) * 0.7));
        if (gap < 6 && o.driver && o.driver.cam && o.spd < 1) { a.honk = (a.honk || 0) + dt; }
      }
      for (const p of this.players) {
        if (p.veh) continue;
        const dx = p.x - v.x, dz = p.z - v.z, al = dx * fx + dz * fz, lat = dx * fz - dz * fx;
        if (al > 0 && al < 12 && Math.abs(lat) < 2) target = a.panic > 0 ? target : 0;
      }
      if (this.frame % 4 === v.id % 4) {
        a.pedStop = false;
        for (const p of this.peds) {
          if (p.state === 'down' || p.state === 'air') continue;
          const dx = p.x - v.x, dz = p.z - v.z;
          if (dx * dx + dz * dz > 144) continue;
          const al = dx * fx + dz * fz, lat = dx * fz - dz * fx;
          if (al > 0 && al < 11 && Math.abs(lat) < 2) { a.pedStop = true; break; }
        }
      }
      if (a.pedStop && !(a.panic > 0)) target = 0;
      inp.steer = this.steerTo(v, tg.x, tg.z, 2.4);
      inp.gas = v.vf < target - 0.5 ? 1 : 0;
      inp.brake = v.vf > target + 1.5 ? 1 : 0;
      inp.hand = false; inp.nitro = false;
      if (a.honk > 1.5) { a.honk = 0; if (this.nearestPlayerDist(v.x, v.z) < 30) this.honk(v); }
    }
    honk(v) { Sound.tone(392, 'square', 0.05, 0.25); Sound.tone(330, 'square', 0.05, 0.25); }
    aiPath(v, dt) {
      const a = v.ai, inp = v.inp, P = a.path;
      if (a.i >= P.length - 1) { inp.gas = 0; inp.brake = 1; if (!a.done) { a.done = true; if (a.onDone) a.onDone(v); } return; }
      const n2 = a.i + 2 < P.length ? P[a.i + 2] : -1;
      const tg = this.roadTarget(v, P[a.i], P[a.i + 1], n2, a.off || 2, 8 + v.spd * 0.5, this.tgt || (this.tgt = {}));
      if (tg.s > tg.L - 10) {
        const h = Math.atan2(tg.nx, tg.nz);
        if (n2 < 0 ? tg.s > tg.L - 4 : (Math.abs(angDiff(v.yaw, h)) < 0.6 || tg.s > tg.L + 6)) { a.i++; if (a.onNode) a.onNode(v, P[a.i]); }
      }
      let target = a.speed;
      const rem = tg.L - tg.s;
      if (tg.turn < 0.5 && rem < 40) target = Math.min(target, 11 + rem * 0.55);
      if (n2 < 0) target = Math.min(target, 4 + rem * 0.5);
      inp.steer = this.steerTo(v, tg.x, tg.z, 2.6);
      inp.gas = v.vf < target - 0.5 ? 1 : 0;
      inp.brake = v.vf > target + 2 ? 1 : 0;
      inp.hand = false; inp.nitro = a.nitro && v.vf > 15 && tg.turn > 0.9 && rem > 40;
    }
    aiCop(v, dt) {
      const a = v.ai, inp = v.inp, C = this.city;
      const tp = a.target;
      v.siren = true;
      if (!tp || tp.heat.level <= 0) { // drive off and despawn
        a.kind = 'traffic'; v.siren = false; const nn = C.nearestNode(v.x, v.z); a.from = nn; a.to = this.pickNext(-1, nn); a.next = this.pickNext(nn, a.to); a.lane = 0; a.pace = 1.1; return;
      }
      const tx = tp.veh ? tp.veh.x : tp.x, tz = tp.veh ? tp.veh.z : tp.z;
      const dist = Math.hypot(tx - v.x, tz - v.z);
      if (a.think <= 0) { a.think = 0.4; a.sees = dist < 75 && C.los(v.x, 1.5, v.z, tx, 1.5, tz); }
      if (a.sees || dist < 22) {
        const tvx = tp.veh ? tp.veh.vx : tp.vx, tvz = tp.veh ? tp.veh.vz : tp.vz;
        const lead = Math.min(1.2, dist / 25);
        const ax = tx + tvx * lead, az = tz + tvz * lead;
        inp.steer = this.steerTo(v, ax, az, 2.8);
        const ang = Math.abs(angDiff(v.yaw, Math.atan2(ax - v.x, az - v.z)));
        const tspd = tp.veh ? tp.veh.spd : 0;
        let want = tp.veh ? Math.max(18, tspd + 12) : (dist > 14 ? 22 : 0);
        if (ang > 1.4 && dist < 30) want = 10;
        inp.gas = v.vf < want ? 1 : 0; inp.brake = v.vf > want + 3 ? 1 : 0;
        inp.hand = ang > 1.2 && v.spd > 14;
        inp.nitro = v.T.nitro && dist > 40 && ang < 0.25;
        if (!tp.veh && dist < 16 && v.spd < 4 && !a.deployed && this.peds.length < 70) {
          a.deployed = true;
          for (let k = 0; k < 2; k++) { const c = this.spawnPedAt(v.x + Math.cos(v.yaw) * (k ? 2 : -2), v.z - Math.sin(v.yaw) * (k ? 2 : -2), 'cop'); if (c) { c.state = 'cop'; c.target = tp; } }
        }
        a.path = null;
      } else {
        // path towards the last known position
        if (!a.path || a.repath <= 0) {
          a.repath = 2;
          const h = tp.heat;
          const goal = C.nearestNode(h.seenT < 1 ? tx : h.lx, h.seenT < 1 ? tz : h.lz);
          const st = C.nearestNode(v.x, v.z);
          a.path = C.path(st, goal); a.i = 0;
          if (!a.path || a.path.length < 2) a.path = null;
        }
        a.repath -= dt;
        if (a.path) {
          const P = a.path;
          if (a.i >= P.length - 1) { a.path = null; inp.gas = 0; inp.brake = 1; return; }
          const n2 = a.i + 2 < P.length ? P[a.i + 2] : -1;
          const tg = this.roadTarget(v, P[a.i], P[a.i + 1], n2, 2, 8 + v.spd * 0.5, this.tgt || (this.tgt = {}));
          if (tg.s > tg.L - 10) { const hh = Math.atan2(tg.nx, tg.nz); if (n2 < 0 ? tg.s > tg.L - 6 : (Math.abs(angDiff(v.yaw, hh)) < 0.6 || tg.s > tg.L + 6)) a.i++; }
          // if far from the path, head for the first node
          let tgx = tg.x, tgz = tg.z;
          const lat = Math.abs((v.x - C.nodeX(P[a.i])) * tg.dz - (v.z - C.nodeZ(P[a.i])) * tg.dx);
          if (lat > 14) { tgx = C.nodeX(P[a.i + 1]); tgz = C.nodeZ(P[a.i + 1]); }
          inp.steer = this.steerTo(v, tgx, tgz, 2.6);
          let want = 30;
          const rem = tg.L - tg.s;
          if (tg.turn < 0.5 && rem < 35) want = 10 + rem * 0.5;
          inp.gas = v.vf < want ? 1 : 0; inp.brake = v.vf > want + 3 ? 1 : 0; inp.hand = false; inp.nitro = false;
        } else { inp.gas = 0; inp.brake = 1; }
      }
    }

    // ---------- pedestrians ----------
    pedRoute(p) {
      const cx = clamp(Math.floor(p.x / 64), 0, NC - 1), cz = clamp(Math.floor(p.z / 64), 0, NC - 1);
      p.route = { cx, cz, c: Math.floor(Math.random() * 4), dir: Math.random() < 0.5 ? 1 : -1 };
      this.pedCorner(p);
    }
    pedCorner(p) {
      const r = p.route, x0 = r.cx * 64 + 10, x1 = r.cx * 64 + 54, z0 = r.cz * 64 + 10, z1 = r.cz * 64 + 54;
      const c = ((r.c % 4) + 4) % 4;
      p.tx = c === 0 || c === 3 ? x0 : x1; p.tz = c < 2 ? z0 : z1;
      p.tx += (Math.random() - 0.5) * 1.6; p.tz += (Math.random() - 0.5) * 1.6;
    }
    spawnPedAt(x, z, kind) {
      if (this.peds.length > 110) return null;
      const p = new Ped(x, z, kind);
      if (kind === 'cop') { p.state = 'cop'; } else this.pedRoute(p);
      p.y = this.city.groundH(x, z);
      this.peds.push(p);
      return p;
    }
    flee(p, x, z, t) {
      if (p.state === 'air' || p.state === 'down' || p.state === 'dizzy' || p.state === 'cop') return;
      p.state = 'flee'; p.t = t || 6; p.fx = x; p.fz = z;
      if (Math.random() < 0.08 && this.nearestPlayerDist(p.x, p.z) < 40) Sound.tone(700 + Math.random() * 300, 'triangle', 0.04, 0.2, 1100);
    }
    scare(x, z, r, t) { for (const p of this.peds) { const d = Math.hypot(p.x - x, p.z - z); if (d < r) this.flee(p, x, z, t); } }
    knock(p, vx, vy, vz, by) {
      if (p.state === 'air') return;
      const wasDown = p.state === 'down' || p.state === 'dizzy';
      p.state = 'air'; p.vx = vx; p.vy = vy; p.vz = vz; p.spin = (Math.random() - 0.5) * 14; p.t = 0;
      p.hp -= 10;
      this.fx.burst(3, p.x, p.y + 1, p.z, 6, 4, 0.5, 0.15, 0xffffa0, 3, 10);
      if (by && by.cam && !wasDown) {
        if (p.kind === 'cop') { this.crime(by, 18, p.x, p.z); this.addClout(by, 150, null, 'cop'); }
        else if (!(this.mode === 'Heat Run')) { this.crime(by, 7, p.x, p.z); this.addClout(by, 60, null, 'ped'); }
      }
      if (this.nearestPlayerDist(p.x, p.z) < 60) Sound.tone(500 + Math.random() * 200, 'square', 0.05, 0.12, 900);
    }
    stepPed(p, dt) {
      const C = this.city;
      p.t -= dt;
      if (p.state === 'air') {
        p.vy -= 20 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.pitch += p.spin * dt;
        const g = C.groundH(p.x, p.z);
        if (g < -1) { // fell into the water
          if (p.y < WATER_Y) { this.splash(p.x, p.z, 8); p.fade = 0; p.gone = true; }
        } else if (p.y <= g) { p.y = g; p.state = 'down'; p.t = 2.2; p.vx = p.vz = 0; p.pitch = -Math.PI / 2; }
        this.pedWall(p, true);
        return;
      }
      if (p.state === 'down') { p.pitch = -Math.PI / 2; if (p.t <= 0) { p.state = 'dizzy'; p.t = 1.6; p.pitch = 0; } return; }
      if (p.state === 'dizzy') {
        p.pitch = -0.35; p.yaw += dt * 2;
        if (this.frame % 8 === 0) this.fx.add(3, p.x + Math.sin(this.t * 6) * 0.4, p.y + 1.5, p.z + Math.cos(this.t * 6) * 0.4, 0, 0.3, 0, 0.35, 0.12, 0xfff060);
        if (p.t <= 0) { p.pitch = 0; if (p.kind === 'cop' && p.hp > 0) { p.state = 'cop'; } else if (p.hp <= 0 || Math.random() < 0.5) { p.state = 'leave'; p.t = 1.5; } else this.flee(p, p.x + Math.random() - 0.5, p.z + Math.random() - 0.5, 8); }
        return;
      }
      if (p.state === 'leave') { p.fade = Math.max(0, p.t / 1.5); if (p.t <= 0) p.gone = true; }
      let mx = 0, mz = 0, spd = p.spd;
      if (p.state === 'walk' || p.state === 'leave') {
        const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
        if (d < 1.2) {
          const r = p.route;
          if (r) {
            // maybe cross the road to the neighbouring block
            if (Math.random() < 0.18) {
              const c = ((r.c % 4) + 4) % 4, ox = (c === 0 || c === 3) ? -1 : 1, oz = c < 2 ? -1 : 1;
              const horiz = Math.random() < 0.5, nx = r.cx + (horiz ? ox : 0), nz = r.cz + (horiz ? 0 : oz);
              if (C.isTown(C.cellAt(nx, nz))) { r.cx = nx; r.cz = nz; r.c = horiz ? [1, 0, 3, 2][c] : [3, 2, 1, 0][c]; this.pedCorner(p); return; }
            }
            r.c += r.dir; this.pedCorner(p);
          }
        } else { mx = dx / d; mz = dz / d; }
      } else if (p.state === 'flee') {
        const dx = p.x - p.fx, dz = p.z - p.fz, d = Math.hypot(dx, dz) || 1;
        mx = dx / d; mz = dz / d; spd = 4.6;
        if (p.t <= 0) { p.state = 'walk'; this.pedRoute(p); }
      } else if (p.state === 'cop') {
        const tp = p.target && p.target.heat.level > 0 ? p.target : null;
        if (!tp) { p.state = 'leave'; p.t = 2; return; }
        const tx = tp.veh ? tp.veh.x : tp.x, tz = tp.veh ? tp.veh.z : tp.z;
        const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
        if (d > 120) { p.gone = true; return; }
        if (d > 1.3) { mx = dx / d; mz = dz / d; spd = d > 12 ? 5.2 : 3.4; }
        p.yaw = Math.atan2(dx, dz);
        p.shootT -= dt;
        if (p.shootT <= 0 && d < 22 && d > 3) {
          p.shootT = 1.1 + Math.random() * 0.8;
          if (C.los(p.x, 1.4, p.z, tx, 1.2, tz)) this.copShoot(p.x, 1.4, p.z, tp, 0.45, 5);
        }
      }
      if (mx || mz) {
        p.vx = mx * spd; p.vz = mz * spd;
        p.yaw = Math.atan2(mx, mz);
        p.x += p.vx * dt; p.z += p.vz * dt;
        p.phase += dt * spd * 3.2;
        p.amp = spd > 3 ? 0.9 : 0.5;
        this.pedWall(p, false);
      } else { p.amp = 0; p.vx = p.vz = 0; }
      const g = C.groundH(p.x, p.z);
      p.y = g > -1 ? g : p.y;
    }
    pedWall(p, air) {
      const C = this.city, tx = Math.floor(p.x / TS), tz = Math.floor(p.z / TS), k = C.T(tx, tz);
      if (k < 0) return;
      const s = C.solid[k];
      if ((s === 1 && p.y < C.top[k]) || (!air && (C.tt[k] === T_WATER || s === 2))) {
        // step back out along the larger axis
        const cx = tx * TS + 2, cz = tz * TS + 2, dx = p.x - cx, dz = p.z - cz;
        if (Math.abs(dx) > Math.abs(dz)) p.x = cx + Math.sign(dx) * 2.05; else p.z = cz + Math.sign(dz) * 2.05;
        if (air) { p.vx *= -0.4; p.vz *= -0.4; } else if (p.route && p.state === 'walk') { p.route.dir *= -1; p.route.c += p.route.dir; this.pedCorner(p); }
      }
    }
    // peds and players vs cars
    pedsVsCars() {
      const near = this.tmpA;
      for (const p of this.peds) {
        if (p.state === 'air' && p.vy > 0) continue;
        this.near(p.x, p.z, 6, near);
        for (const v of near) {
          if (Math.abs(v.y - p.y) > 1.8) continue;
          const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dx = p.x - v.x, dz = p.z - v.z;
          const al = dx * fx + dz * fz, lat = dx * fz - dz * fx;
          if (Math.abs(al) > v.T.L / 2 + 0.35 || Math.abs(lat) > v.T.W / 2 + 0.35) continue;
          if (v.spd > 4) {
            this.knock(p, v.vx * 0.8 + Math.sign(lat || 1) * fz * 3, 4 + v.spd * 0.18, v.vz * 0.8 - Math.sign(lat || 1) * fx * 3, v.driver && v.driver.cam ? v.driver : null);
            v.vx *= 0.97; v.vz *= 0.97;
            if (v.driver && v.driver.cam) { this.env.rumble(v.driver.i, 0.3, 0.3, 80); }
          } else {
            const push = (v.T.W / 2 + 0.36 - Math.abs(lat));
            p.x += fz * Math.sign(lat || 1) * push; p.z -= fx * Math.sign(lat || 1) * push;
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------
  //  Weapons, chat, systems
  // ------------------------------------------------------------------
  const WPN = [
    { id: 'fists', name: 'Fists', icon: '#f0c8a0' },
    { id: 'pistol', name: 'Stun Pistol', rate: 0.3, dmg: 14, range: 60, acc: 0.92, icon: '#6af0ff' },
    { id: 'smg', name: 'SMG', rate: 0.085, dmg: 7, range: 48, acc: 0.68, icon: '#ffd040', give: 90 },
    { id: 'shotgun', name: 'Shotgun', rate: 0.85, dmg: 11, pellets: 6, range: 24, acc: 0.85, icon: '#ff8a3a', give: 16 },
    { id: 'sticky', name: 'Sticky Charge', rate: 0.7, thrown: true, icon: '#ff3fa4', give: 4 },
    { id: 'emp', name: 'EMP Grenade', rate: 0.8, thrown: true, icon: '#7fb4ff', give: 3 },
  ];
  const HEAT_PTS = [0, 8, 30, 70, 130, 220];
  const USERS = ['byte_raccoon', 'sk8rgran', 'taco_pilot', 'NeonNoodle', 'xX_drift_Xx', 'quietkettle', 'moth_mom', 'pixelpanda', 'saltlinesam', 'gigaGoose', 'ok_boomerang', 'lilpotato', 'CraneHater41', 'turbo_tortoise', 'kelpcore', 'nightowl.exe', 'MamaLuxFan', 'drone_dodger', 'soggywaffle', 'mx_vortex'];
  const CHAT = {
    jump: ['SHE FLEW', 'airtime!!!', 'gravity is a suggestion', 'clip it clip it', 'NASA hire her', '10/10 landing', 'did the car just fly'],
    near: ['THAT WAS CLOSE', 'paint swap lol', 'missed by a hair', 'my heart', 'threading the needle', 'nope nope nope'],
    drift: ['sideways queen', 'tires: gone', 'smoke show', 'DRIFT KING energy', 'the angle on that'],
    chase: ['HALO is MAD rn', 'sirens = content', 'chat we are so back', 'they never learn', 'how many cops is that', 'run run run'],
    crash: ['oof', 'insurance says no', 'F in chat', 'that one hurt me', 'bonk', 'the car felt that'],
    cop: ['take that HALO', 'Crane is crying', 'cop car go boom', 'privatised THIS', 'refund the drones'],
    boom: ['KABOOM', 'explosions = views', 'cartoon physics ftw', 'that was loud'],
    splash: ['SPLASH', 'swimming lessons??', 'the bay claims another', 'submarine mode'],
    hack: ['Kit is a wizard', 'hackerman', 'ez hack', 'beep boop'],
    escape: ['GONE', 'they lost her!', 'ghost mode', 'too easy', 'HALO.exe stopped working'],
    idle: ['is she ok', 'do something lol', 'snack break?', 'chat is dying', 'scenic route i guess', 'nice weather tho'],
    mission: ['MAMA LUX JOB LETS GO', 'big job incoming', 'here we go'],
    ped: ['sorry random guy', 'he bounced', 'cartoon physics lol'],
    gunship: ['A GUNSHIP??', 'boss fight', 'Crane brought the big toy', 'that is a LOT of HALO'],
  };

  Object.assign(Game.prototype, {
    initSystems() {
      const C = this.city, R = seeded(777);
      // weapon & health pickup spots
      this.spots = [];
      const kinds = ['smg', 'heal', 'shotgun', 'sticky', 'smg', 'emp', 'heal', 'cash'];
      let tries = 0;
      while (this.spots.length < 40 && tries++ < 3000) {
        const x = R() * WORLD, z = R() * WORLD;
        const t = C.ttAt(x, z), k = C.T(Math.floor(x / TS), Math.floor(z / TS));
        if ((t !== T_SIDE && t !== T_PLAZA && t !== T_DOCK) || C.solid[k]) continue;
        this.spots.push({ kind: kinds[this.spots.length % kinds.length], x: Math.floor(x / TS) * TS + 2, z: Math.floor(z / TS) * TS + 2, t: 0 });
      }
      this.shardSpots = [];
      tries = 0;
      while (this.shardSpots.length < 24 && tries++ < 4000) {
        const x = R() * WORLD, z = R() * WORLD;
        const t = C.ttAt(x, z), k = C.T(Math.floor(x / TS), Math.floor(z / TS));
        if (t === T_WATER || t === T_ROAD || C.solid[k]) continue;
        if (this.shardSpots.some((s) => Math.hypot(s.x - x, s.z - z) < 140)) continue;
        this.shardSpots.push({ x: Math.floor(x / TS) * TS + 2, z: Math.floor(z / TS) * TS + 2 });
      }
      this.spawnT = 0; this.policeT = 0; this.rbT = 15;
      this.job = null; this.activity = null; this.phoneQ = [];
      this.initJobs();
    },
    // ---------- spawning ----------
    viewOf(x, z) {
      for (const p of this.players) {
        const c = p.cam, dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
        if (d < 30) return true;
        if (d < this.drawDist() + 20 && (dx * c.fwd[0] + dz * c.fwd[2]) / d > 0.45) return true;
      }
      return false;
    },
    drawDist() { return QLV[this.governor.lvl].draw * (this.n2 ? 0.82 : 1); },
    detDist() { return QLV[this.governor.lvl].det * (this.n2 ? 0.85 : 1); },
    densityK() { return QLV[this.governor.lvl].dens * this.dens; },
    manageSpawns() {
      const C = this.city, pl = this.players, n = pl.length;
      const k = this.densityK();
      const wantCars = Math.round((n > 1 ? 26 : 34) * n * k), wantPeds = Math.round((n > 1 ? 26 : 38) * n * k);
      // despawn far things
      for (const v of this.vehicles) {
        if (v.driver && v.driver.cam || v.passenger || v.mission) continue;
        const d = this.nearestPlayerDist(v.x, v.z);
        if (d > 300 || (v.dead && v.wreckT <= 0 && !this.viewOf(v.x, v.z)) || (v.inWater > 4) || (d > 170 && v.ai && v.ai.stuckLong)) v.gone = true;
      }
      for (const p of this.peds) if (this.nearestPlayerDist(p.x, p.z) > 190 && p.state !== 'cop') p.gone = true;
      let traffic = 0;
      for (const v of this.vehicles) if (v.ai && v.ai.kind === 'traffic' && !v.gone) traffic++;
      // traffic
      for (let tries = 0; tries < 6 && traffic < wantCars; tries++) {
        const p = pl[Math.floor(Math.random() * n)];
        const e = C.edges[Math.floor(Math.random() * C.edges.length)];
        const mx = (e.ax + e.bx) / 2, mz = (e.az + e.bz) / 2, d = Math.hypot(mx - p.x, mz - p.z);
        if (d < 80 || d > 230 || this.viewOf(mx, mz)) continue;
        const fwd = Math.random() < 0.5, from = fwd ? e.a : e.b, to = fwd ? e.b : e.a;
        const lane = Math.random() < 0.5 ? 0 : 1;
        const dx = (C.nodeX(to) - C.nodeX(from)) / 64, dz = (C.nodeZ(to) - C.nodeZ(from)) / 64, off = 2 + lane * 4;
        const x = mx - dz * off, z = mz + dx * off;
        if (this.near(x, z, 8, this.tmpB).length) continue;
        const dd = C.distAt(mx, mz);
        const r = Math.random();
        const type = dd === D_IRON && r < 0.3 ? (r < 0.08 ? 'hauler' : 'van') : r < 0.3 ? 'compact' : r < 0.5 ? 'muscle' : r < 0.62 ? 'taxi' : r < 0.74 ? 'van' : r < 0.84 ? 'bike' : r < (dd === D_GLASS || dd === D_VERD ? 0.97 : 0.9) ? 'super' : 'compact';
        const v = this.addVehicle(type, x, z, Math.atan2(dx, dz));
        v.vx = dx * 10; v.vz = dz * 10;
        v.driver = { ai: true };
        v.ai = { kind: 'traffic', from, to, next: this.pickNext(from, to), lane, pace: 0.85 + Math.random() * 0.3 };
        traffic++;
      }
      // parked cars in lots and car parks
      for (const s of C.parking) {
        const d = this.nearestPlayerDist(s.x, s.z);
        if (s.v && (s.v.gone || !this.vehicles.includes(s.v))) s.v = null;
        if (!s.v && d < 170 && d > 50 && !this.viewOf(s.x, s.z) && Math.random() < 0.5) {
          const r = Math.random();
          const type = r < 0.3 ? 'compact' : r < 0.5 ? 'muscle' : r < 0.65 ? 'super' : r < 0.8 ? 'van' : r < 0.9 ? 'bike' : 'taxi';
          s.v = this.addVehicle(type, s.x, s.z, s.yaw);
          s.v.ai = { kind: 'parked' };
        }
      }
      // pedestrians
      let peds = 0;
      for (const p of this.peds) if (!p.gone && p.kind === 'civ') peds++;
      for (let tries = 0; tries < 8 && peds < wantPeds; tries++) {
        const p = pl[Math.floor(Math.random() * n)];
        const a = Math.random() * TAU, d = 60 + Math.random() * 90;
        const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
        const cx = Math.floor(x / 64), cz = Math.floor(z / 64);
        if (!C.isTown(C.cellAt(cx, cz)) || this.viewOf(x, z)) continue;
        const c = Math.floor(Math.random() * 4);
        const px = cx * 64 + (c === 0 || c === 3 ? 10 : 54), pz = cz * 64 + (c < 2 ? 10 : 54);
        const ped = this.spawnPedAt(px, pz, 'civ');
        if (ped) { ped.route = { cx, cz, c, dir: Math.random() < 0.5 ? 1 : -1 }; ped.route.c += ped.route.dir; this.pedCorner(ped); peds++; }
      }
      // pickups near players
      for (const s of this.spots) {
        if (s.p || s.t > this.t) continue;
        if (this.nearestPlayerDist(s.x, s.z) < 200) s.p = this.spawnPickup(s.kind, s.x, s.z, s.kind === 'cash' ? 150 : 0, s);
      }
      if (this.story || this.mode === 'Free Roam') {
        this.shardSpots.forEach((s, i) => {
          if (s.p || this.save.shards.includes(i)) return;
          if (this.nearestPlayerDist(s.x, s.z) < 160) s.p = this.spawnPickup('shard', s.x, s.z, i, s);
        });
      }
      // props come back when nobody is looking
      for (const pr of C.props) if (!pr.alive && pr.kind !== P_BARRIER && (pr.t -= 0.5) <= 0 && !this.viewOf(pr.x, pr.z)) pr.alive = true;
      this.vehicles = this.vehicles.filter((v) => !v.gone);
      this.peds = this.peds.filter((p) => !p.gone);
    },
    addVehicle(type, x, z, yaw, color) {
      const v = new Vehicle(type, x, z, yaw, color);
      v.y = Math.max(0, this.city.groundH(x, z));
      this.vehicles.push(v);
      return v;
    },
    spawnPickup(kind, x, z, amount, spot) {
      const pk = { kind, x, z, y: this.city.groundH(x, z) + 0.3, amount: amount || 0, spot, t: 0 };
      this.pickups.push(pk);
      return pk;
    },

    // ---------- players ----------
    ctl(p) { return p.ep.dev.ctl; },
    isKb(p) { return p.ep.dev.type === 'kb'; },
    stepPlayer(p, dt) {
      const c = this.ctl(p);
      p.hackCD = Math.max(0, p.hackCD - dt); p.invuln -= dt; p.fireT -= dt; p.punchT -= dt; p.rollCD -= dt;
      if (p.msgT > 0) p.msgT -= dt;
      if (p.state === 'respawn') { p.respawnT -= dt; if (p.respawnT <= 0) this.respawn(p); return; }
      if (this.ended) return;
      if (p.state === 'down') { this.stepDown(p, dt); return; }
      // camera orbit
      const cam = p.cam;
      if (Math.abs(c.rx) > 0.1 || Math.abs(c.ry) > 0.1) { cam.yaw -= c.rx * 2.6 * dt; cam.pitch = clamp(cam.pitch + c.ry * 1.6 * dt, -0.1, 1.1); cam.orbitT = 0; }
      else cam.orbitT += dt;
      // shared buttons
      const kb = this.isKb(p);
      if (c.pressed.R1) this.nextWeapon(p);
      if (c.pressed.L1) this.hack(p);
      if (!kb && c.pressed.UP) this.phone(p);
      if (kb && c.pressed.SELECT) { if (p.veh) this.changeRadio(1, p); else this.phone(p); }
      if (!kb && c.pressed.DOWN) { if (p.veh) this.honk(p.veh); else { Sound.whistle(1); this.scare(p.x, p.z, 25, 3); } }
      if (p.veh) {
        if (!kb && (c.pressed.LEFT || c.pressed.RIGHT) && Math.abs(c.sx) < 0.3) this.changeRadio(c.pressed.RIGHT ? 1 : -1, p);
        if (p.seat === 'd') this.stepDrive(p, dt, c, kb); else this.stepPassenger(p, dt, c);
      } else this.stepFoot(p, dt, c, kb);
      this.updateHackTarget(p);
    },
    stepDrive(p, dt, c, kb) {
      const v = p.veh, inp = v.inp;
      inp.steer = c.sx;
      inp.gas = (c.held.R2 || (kb && c.my < -0.5)) ? 1 : 0;
      inp.brake = (c.held.L2 || (kb && c.my > 0.5)) ? 1 : 0;
      inp.hand = !!c.held.A; inp.nitro = !!c.held.B;
      if (c.held.X) this.driveBy(p);
      if (c.pressed.Y && v.spd < 30) { this.exitVehicle(p); return; }
      p.x = v.x; p.z = v.z; p.y = v.y; p.yaw = v.yaw;
      p.stats.distance += v.spd * dt;
    },
    stepPassenger(p, dt, c) {
      const v = p.veh;
      p.x = v.x; p.z = v.z; p.y = v.y; p.yaw = v.yaw;
      if (c.held.R2 || c.held.X) this.driveBy(p);
      if (c.pressed.Y) this.exitVehicle(p);
    },
    stepFoot(p, dt, c, kb) {
      const C = this.city, cam = p.cam;
      const cy = cam.yaw, fx = Math.sin(cy), fz = Math.cos(cy), rx = -fz, rz = fx;
      let mx = fx * -c.sy + rx * c.sx, mz = fz * -c.sy + rz * c.sx;
      const ml = Math.hypot(mx, mz);
      p.aim = !!c.held.L2;
      if (c.pressed.B && p.rollCD <= 0 && p.onGround) { p.rollT = 0.45; p.rollCD = 0.8; p.invuln = 0.45; Sound.whoosh(); const d = ml > 0.1 ? Math.atan2(mx, mz) : p.yaw; p.rollYaw = d; }
      let spd = 0;
      if (p.rollT > 0) {
        p.rollT -= dt; spd = 9; mx = Math.sin(p.rollYaw); mz = Math.cos(p.rollYaw); p.yaw = p.rollYaw;
        p.pitch = (0.45 - p.rollT) / 0.45 * TAU;
        if (p.rollT <= 0) p.pitch = 0;
      } else if (ml > 0.1) {
        spd = (c.held.A && !p.aim ? 8.2 : 4.6) * Math.min(1, ml);
        mx /= ml; mz /= ml;
        if (!p.aim) p.yaw = p.yaw + angDiff(p.yaw, Math.atan2(mx, mz)) * Math.min(1, dt * 14);
      }
      if (p.aim) p.yaw = cy;
      if (c.pressed.A && p.onGround && p.rollT <= 0) { p.vy = 7; p.onGround = false; Sound.jump(); }
      const tvx = ml > 0.1 || p.rollT > 0 ? mx * spd : 0, tvz = ml > 0.1 || p.rollT > 0 ? mz * spd : 0;
      p.vx = approach(p.vx, tvx, (p.onGround ? 40 : 10) * dt); p.vz = approach(p.vz, tvz, (p.onGround ? 40 : 10) * dt);
      p.x += p.vx * dt; p.z += p.vz * dt;
      // gravity / ground
      const g = C.groundH(p.x, p.z);
      if (!p.onGround) { p.vy -= 20 * dt; p.y += p.vy * dt; if (p.y <= g) { p.y = g; p.onGround = true; p.vy = 0; } }
      else if (g < p.y - 0.4) { p.onGround = false; } else p.y = g;
      this.footWalls(p);
      const sp = Math.hypot(p.vx, p.vz);
      p.phase += dt * sp * 2.8; p.anim = p.onGround ? Math.min(1, sp / 5) * (sp > 6 ? 1.1 : 0.7) : 0.4;
      // actions
      const W = WPN[p.w];
      if (c.pressed.X || (c.held.R2 && W.id === 'fists')) this.punch(p);
      else if (c.held.R2 && W.id !== 'fists') this.fire(p);
      if (c.pressed.Y) this.tryEnter(p);
      // targeting
      if (this.frame % 3 === p.i) p.lock = W.id === 'fists' ? null : this.findTarget(p, p.x, 1.3, p.z, p.aim ? cy : p.yaw, p.aim ? 0.45 : 0.6, W.range || 30, p.aim);
    },
    footWalls(p) {
      const C = this.city, r = 0.35;
      const tx0 = Math.floor((p.x - r) / TS), tx1 = Math.floor((p.x + r) / TS), tz0 = Math.floor((p.z - r) / TS), tz1 = Math.floor((p.z + r) / TS);
      for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) {
        const k = C.T(tx, tz);
        let blocked = k < 0;
        if (k >= 0) {
          const s = C.solid[k];
          blocked = (s === 1 && p.y < C.top[k] - 0.1) || (s === 2 && p.y < C.top[k] - 0.3) || (C.tt[k] === T_WATER && !s && p.y < 0.5);
          if (s === 3) { const dx = p.x - (tx * TS + 2), dz = p.z - (tz * TS + 2), d = Math.hypot(dx, dz); if (d < 0.8 && d > 1e-4) { p.x += dx / d * (0.8 - d); p.z += dz / d * (0.8 - d); } continue; }
          if (C.tt[k] === T_WATER && s === 2 && p.y >= C.top[k] - 0.3) blocked = false;
        }
        if (!blocked) continue;
        const qx = clamp(p.x, tx * TS, tx * TS + TS), qz = clamp(p.z, tz * TS, tz * TS + TS);
        const dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d < 1e-4) { p.x -= p.vx * 0.02; p.z -= p.vz * 0.02; continue; }
        p.x += dx / d * (r - d); p.z += dz / d * (r - d);
      }
      // fell in the water?
      if (C.groundH(p.x, p.z) < -1 && p.y < WATER_Y) { this.splash(p.x, p.z, 10); this.toShore(p); }
    },
    toShore(p) {
      const ne = this.city.nearestEdge(p.x, p.z);
      if (ne) { const e = ne.e; p.x = e.ax + (e.bx - e.ax) * 0.5; p.z = e.az + (e.bz - e.az) * 0.5; p.y = 0; }
      p.vx = p.vz = 0; p.cam.snap = true;
      this.say(p, 'Fished out of the bay. Embarrassing.', 3);
    },
    stepDown(p, dt) {
      const C = this.city;
      p.downT -= dt;
      if (!p.onGround) {
        p.vy -= 20 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.pitch += p.spin * dt;
        const g = C.groundH(p.x, p.z);
        if (p.y <= g && g > -1) { p.y = g; p.onGround = true; p.vx = p.vz = 0; p.pitch = -Math.PI / 2; }
        else if (g < -1 && p.y < WATER_Y) { this.splash(p.x, p.z, 10); this.toShore(p); p.state = 'foot'; p.pitch = 0; return; }
        this.footWalls(p);
      } else if (p.downT <= 0) { p.state = 'foot'; p.pitch = 0; p.invuln = 1; }
      if (p.hp <= 0 && p.state !== 'respawn') this.knockedOut(p);
    },
    knockPlayer(p, vx, vy, vz) {
      if (p.veh || p.invuln > 0 || p.state === 'respawn') return;
      p.state = 'down'; p.onGround = false; p.vx = vx; p.vy = vy; p.vz = vz; p.spin = (Math.random() - 0.5) * 12; p.downT = 1.6;
      this.env.rumble(p.i, 0.8, 0.6, 250); this.shake[p.i].add(6, 0.3);
    },
    hurt(p, dmg) {
      if (p.state === 'respawn' || p.invuln > 0) return;
      p.hp -= dmg;
      p.hitFlash = 0.4;
      this.env.rumble(p.i, Math.min(1, dmg / 30), 0.4, 120);
      if (p.hp <= 0) this.knockedOut(p);
    },
    knockedOut(p) {
      if (p.state === 'respawn') return;
      if (p.veh) this.exitVehicle(p, true, 0);
      p.state = 'respawn'; p.respawnT = 3; p.hp = 0;
      const lose = this.story ? Math.round(this.save.cash * 0.05) : 0;
      if (lose) this.addCash(-lose);
      this.banner[p.i].show('KNOCKED OUT', '#ff5a5a', 2.8, 80);
      this.say(p, lose ? `Clinic bill: ${fmtMoney(lose)}` : 'Back to the clinic...', 3);
      Sound.lose();
      if (this.job) this.failJob('You got knocked out.');
      if (this.mode === 'Heat Run') this.heatRunEvent(p, 'ko');
    },
    busted(p) {
      if (p.state === 'respawn') return;
      if (p.veh) this.exitVehicle(p, false, 0);
      p.state = 'respawn'; p.respawnT = 3; p.bust = 0;
      const lose = this.story ? Math.round(this.save.cash * 0.1) : 0;
      if (lose) this.addCash(-lose);
      this.banner[p.i].show('DETAINED', '#6af0ff', 2.8, 90);
      this.say(p, 'HALO Security thanks you for your cooperation.' + (lose ? ` Fine: ${fmtMoney(lose)}` : ''), 3.5);
      Sound.lose();
      if (this.job) this.failJob('HALO detained you.');
      if (this.mode === 'Heat Run') this.heatRunEvent(p, 'busted');
    },
    respawn(p) {
      const P = this.city.places, cl = P.clinics;
      let best = cl[0], bd = 1e9;
      for (const c of cl) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = c; } }
      p.x = best.x; p.z = best.z; p.y = 0.12; p.vx = p.vz = p.vy = 0; p.hp = 100; p.state = 'foot'; p.pitch = 0; p.invuln = 2; p.onGround = true;
      p.cam.snap = true; p.cam.yaw = best.yaw + Math.PI;
      this.clearHeat(p.heat, false);
      if (this.mode === 'Heat Run') this.heatRunRespawn(p);
    },
    // ---------- vehicles: enter / exit ----------
    tryEnter(p) {
      let best = null, bd = 1e9;
      const near = this.near(p.x, p.z, 8, this.tmpB);
      for (const v of near) {
        if (v.dead || v.hp <= 0 || v.inWater) continue;
        const d = Math.hypot(v.x - p.x, v.z - p.z) - v.T.L / 2;
        if (d < 2.6 && d < bd) { bd = d; best = v; }
      }
      if (!best) return;
      const v = best;
      if (v.driver && v.driver.cam) {
        if (v.passenger || v.T.bike && v.T.hover) return;
        v.passenger = p; p.veh = v; p.seat = 'p'; p.state = 'car'; p.cam.snap = false;
        Sound.select();
        return;
      }
      if (this.mode === 'Heat Run' && p.role === 'hunter' && !v.T.cop) { this.say(p, 'Hunters drive HALO cruisers only.', 2); return; }
      if (v.driver && v.driver.ai) {
        // carjack!
        const ped = this.spawnPedAt(v.x + Math.cos(v.yaw) * 2.2, v.z - Math.sin(v.yaw) * 2.2, v.T.cop ? 'cop' : 'civ');
        if (ped) { this.knock(ped, Math.cos(v.yaw) * 4, 4, -Math.sin(v.yaw) * 4, null); }
        this.crime(p, v.T.cop ? 30 : 6, v.x, v.z);
        this.chat(p, 'chase');
        Sound.punch(0.4);
      } else if (v.T.cop && !(this.mode === 'Heat Run' && p.role === 'hunter')) this.crime(p, 20, v.x, v.z);
      v.driver = p; v.ai = null; v.siren = !!v.T.cop && this.mode === 'Heat Run' && p.role === 'hunter';
      p.veh = v; p.seat = 'd'; p.state = 'car'; p.lastVeh = v;
      Sound.tone(220, 'sawtooth', 0.08, 0.25, 440);
      if (!this.radioOn && Music.song === null) this.changeRadio(0, p);
      if (v.type === 'taxi' && !this.job && !this.activity && this.story) this.startTaxi(p, v);
    },
    exitVehicle(p, forced, dmg) {
      const v = p.veh;
      if (!v) return;
      if (p.seat === 'd') {
        v.driver = null; v.inp.gas = 0; v.inp.brake = 0; v.inp.steer = 0; v.inp.hand = true; v.inp.nitro = false;
        if (v.passenger) { const q = v.passenger; v.passenger = null; v.driver = q; q.seat = 'd'; }
      } else v.passenger = null;
      p.veh = null; p.seat = null; p.state = 'foot';
      const side = p.seat === 'p' ? -1 : 1;
      let ox = Math.cos(v.yaw) * (v.T.W / 2 + 0.9) * side, oz = -Math.sin(v.yaw) * (v.T.W / 2 + 0.9) * side;
      const C = this.city, k = C.T(Math.floor((v.x + ox) / TS), Math.floor((v.z + oz) / TS));
      if (k < 0 || C.solid[k] === 1 || C.tt[k] === T_WATER) { ox = -ox; oz = -oz; }
      p.x = v.x + ox; p.z = v.z + oz; p.y = Math.max(v.y, C.groundH(p.x, p.z)); p.yaw = v.yaw; p.vx = v.vx * 0.3; p.vz = v.vz * 0.3; p.vy = 0; p.onGround = false;
      if (forced) {
        p.state = 'down'; p.downT = 1.4; p.vx = v.vx * 0.5 + ox * 2; p.vz = v.vz * 0.5 + oz * 2; p.vy = 6; p.spin = 8;
        if (dmg) this.hurt(p, dmg);
      }
      if (!this.players.some((q) => q.veh)) this.stopRadio();
    },
    // ---------- weapons ----------
    nextWeapon(p) {
      for (let k = 1; k <= WPN.length; k++) {
        const i = (p.w + k) % WPN.length;
        if (p.ammo[WPN[i].id] > 0) { p.w = i; Sound.blip(true); return; }
      }
    },
    findTarget(p, ox, oy, oz, yaw, cone, range, civs) {
      let best = null, bs = 1e9;
      const fx = Math.sin(yaw), fz = Math.cos(yaw), C = this.city;
      const test = (e, x, y, z, w) => {
        const dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz);
        if (d > range || d < 0.5) return;
        const a = Math.acos(clamp((dx * fx + dz * fz) / d, -1, 1));
        if (a > cone) return;
        const s = a / cone + d / range * 0.6 - (w || 0);
        if (s < bs && C.los(ox, oy, oz, x, y, z)) { bs = s; best = e; }
      };
      for (const ped of this.peds) { if (ped.state === 'air' || ped.state === 'down' || ped.state === 'leave') continue; if (ped.kind === 'cop' || civs) test(ped, ped.x, ped.y + 1.1, ped.z, ped.kind === 'cop' ? 0.3 : 0); }
      for (const v of this.vehicles) { if (v.dead || v === p.veh) continue; if (v.T.cop || v.mission || (civs && v.driver)) test(v, v.x, v.y + 0.8, v.z, v.T.cop ? 0.25 : 0.1); }
      for (const d of this.drones) test(d, d.x, d.y, d.z, 0.4);
      if (this.gunship) test(this.gunship, this.gunship.x, this.gunship.y, this.gunship.z, 0.5);
      return best;
    },
    entPos(e, out) { out.x = e.x; out.y = (e.y || 0) + (e instanceof Ped ? 1.1 : e instanceof Vehicle ? 0.8 : 0); out.z = e.z; return out; },
    fire(p) {
      const W = WPN[p.w];
      if (p.fireT > 0) return;
      if (p.ammo[W.id] <= 0) { this.nextWeapon(p); return; }
      p.fireT = W.rate;
      if (W.id !== 'pistol') p.ammo[W.id]--;
      const yaw = p.aim ? p.cam.yaw : p.yaw;
      if (W.thrown) { this.throwItem(p, W.id, yaw); return; }
      const ox = p.x + Math.sin(yaw) * 0.5, oy = p.y + 1.35, oz = p.z + Math.cos(yaw) * 0.5;
      this.shoot(p, W, ox, oy, oz, yaw, p.lock);
      if (p.ammo[W.id] <= 0) this.nextWeapon(p);
    },
    shoot(p, W, ox, oy, oz, yaw, target) {
      const pellets = W.pellets || 1, tp = this.tmpP || (this.tmpP = {});
      for (let i = 0; i < pellets; i++) {
        let ex, ey, ez, hit = false;
        if (target) {
          this.entPos(target, tp);
          const d = Math.hypot(tp.x - ox, tp.z - oz);
          hit = Math.random() < W.acc * (1 - d / W.range * 0.45);
          const j = hit ? 0.3 : 2.5;
          ex = tp.x + (Math.random() - 0.5) * j; ey = tp.y + (Math.random() - 0.5) * j * 0.5; ez = tp.z + (Math.random() - 0.5) * j;
          if (hit) this.applyHit(target, W.dmg, p);
        } else {
          const a = yaw + (Math.random() - 0.5) * (pellets > 1 ? 0.3 : 0.06);
          let d = W.range;
          for (let s = 2; s < W.range; s += 2) { if (!this.city.los(ox, oy, oz, ox + Math.sin(a) * s, oy, oz + Math.cos(a) * s)) { d = s; break; } }
          ex = ox + Math.sin(a) * d; ey = oy - 0.2; ez = oz + Math.cos(a) * d;
        }
        this.tracers.push({ x0: ox, y0: oy, z0: oz, x1: ex, y1: ey, z1: ez, t: 0.08, col: W.id === 'pistol' ? '#6af0ff' : '#ffe070' });
      }
      this.fx.add(1, ox, oy, oz, 0, 0, 0, 0.06, 0.25, W.id === 'pistol' ? 0x6af0ff : 0xffd040);
      Sound.shoot();
      this.scare(ox, oz, 35, 6);
      if (!(this.mode === 'Heat Run')) this.crime(p, W.id === 'pistol' ? 0.6 : 1.2, ox, oz);
    },
    applyHit(t, dmg, p) {
      if (t instanceof Ped) {
        t.hp -= dmg;
        if (t.hp <= 0 || dmg > 10 || Math.random() < 0.3) this.knock(t, (t.x - p.x) * 0.3, 3, (t.z - p.z) * 0.3, p);
        else this.flee(t, p.x, p.z, 6);
      } else if (t instanceof Vehicle) {
        t.hp -= dmg * 0.7; t.lastHitBy = p;
        this.fx.burst(3, t.x, t.y + 0.8, t.z, 3, 3, 0.3, 0.12, 0xffe080, 2, 10);
        if (t.T.cop) this.crime(p, 2, t.x, t.z);
        if (t.driver && t.driver.ai && t.ai && t.ai.kind === 'traffic') t.ai.panic = 6;
      } else if (t.drone) this.damageDrone(t, dmg, p);
      else if (t.gunship) this.damageGunship(dmg, p);
    },
    punch(p) {
      if (p.punchT > 0) return;
      p.punchT = 0.38; p.punchAnim = 0.25;
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      Sound.whoosh();
      for (const ped of this.peds) {
        const dx = ped.x - p.x, dz = ped.z - p.z, d = Math.hypot(dx, dz);
        if (d < 1.8 && (dx * fx + dz * fz) / (d || 1) > 0.4 && ped.state !== 'air') {
          this.knock(ped, fx * 6, 4, fz * 6, p); Sound.punch(0.6); this.env.rumble(p.i, 0.5, 0.5, 90);
          return;
        }
      }
      for (const q of this.players) {
        if (q === p || q.veh || q.state !== 'foot') continue;
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        if (d < 1.8 && (dx * fx + dz * fz) / (d || 1) > 0.4 && this.versus) { this.knockPlayer(q, fx * 6, 4, fz * 6); this.hurt(q, 8); Sound.punch(0.6); if (this.mode === 'Heat Run' && q.role === 'hunter') this.tag(q, 0); return; }
      }
    },
    driveBy(p) {
      if (p.fireT > 0) return;
      const W = p.ammo.smg > 0 ? WPN[2] : WPN[1];
      p.fireT = W.rate * 1.15;
      if (W.id === 'smg') p.ammo.smg--;
      const v = p.veh;
      const t = this.findTarget(p, v.x, v.y + 1.3, v.z, p.cam.yaw, 1.3, W.range, false);
      const yaw = t ? Math.atan2(t.x - v.x, t.z - v.z) : p.cam.yaw;
      this.shoot(p, W, v.x + Math.sin(yaw) * 1.2, v.y + 1.4, v.z + Math.cos(yaw) * 1.2, yaw, t);
    },
    throwItem(p, kind, yaw) {
      const s = 13;
      this.projectiles.push({ kind, x: p.x + Math.sin(yaw) * 0.6, y: p.y + 1.6, z: p.z + Math.cos(yaw) * 0.6, vx: Math.sin(yaw) * s + p.vx, vy: 6, vz: Math.cos(yaw) * s + p.vz, t: kind === 'sticky' ? 2.6 : 1.6, owner: p, stuck: null });
      Sound.tone(300, 'triangle', 0.08, 0.15, 500);
    },
    copShoot(x, y, z, tp, acc, dmg) {
      const tx = tp.veh ? tp.veh.x : tp.x, ty = (tp.veh ? tp.veh.y : tp.y) + 1, tz = tp.veh ? tp.veh.z : tp.z;
      const hit = Math.random() < acc && tp.invuln <= 0;
      this.tracers.push({ x0: x, y0: y, z0: z, x1: tx + (hit ? 0 : (Math.random() - 0.5) * 4), y1: ty, z1: tz + (hit ? 0 : (Math.random() - 0.5) * 4), t: 0.1, col: '#6af0ff' });
      if (this.nearestPlayerDist(x, z) < 60) Sound.laser();
      if (hit) { if (tp.veh) { tp.veh.hp -= dmg * 0.8; } else this.hurt(tp, dmg); }
    },
    stepProjectiles(dt) {
      const C = this.city;
      for (const pr of this.projectiles) {
        pr.t -= dt;
        if (pr.stuck) { pr.x = pr.stuck.x + pr.sx; pr.y = pr.stuck.y + 1; pr.z = pr.stuck.z + pr.sz; }
        else if (pr.kind === 'rocket') {
          pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.z += pr.vz * dt;
          if (this.frame % 2 === 0) this.fx.add(0, pr.x, pr.y, pr.z, 0, 0.5, 0, 0.8, 0.5, 0x8a8a8a, 1.2, 0, 0.5);
          if (pr.y <= C.groundH(pr.x, pr.z) + 0.3 || pr.t <= 0) { pr.t = 0; this.explosion(pr.x, Math.max(0.5, pr.y), pr.z, 7, 45, null); }
          continue;
        } else {
          pr.vy -= 18 * dt; pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.z += pr.vz * dt;
          const g = C.groundH(pr.x, pr.z), k = C.T(Math.floor(pr.x / TS), Math.floor(pr.z / TS));
          if (k >= 0 && C.solid[k] === 1 && pr.y < C.top[k]) { pr.vx *= -0.3; pr.vz *= -0.3; pr.x += pr.vx * dt * 2; pr.z += pr.vz * dt * 2; }
          if (pr.y <= g + 0.15) { pr.y = g + 0.15; pr.vy *= -0.3; pr.vx *= 0.6; pr.vz *= 0.6; if (pr.kind === 'sticky') { pr.vx = pr.vz = pr.vy = 0; } }
          if (pr.kind === 'sticky' && !pr.stuck) {
            for (const v of this.near(pr.x, pr.z, 3, this.tmpB)) { if (Math.hypot(v.x - pr.x, v.z - pr.z) < v.T.L / 2 + 0.5 && Math.abs(v.y + 0.8 - pr.y) < 1.5) { pr.stuck = v; pr.sx = pr.x - v.x; pr.sz = pr.z - v.z; break; } }
          }
        }
        if (pr.t <= 0) {
          if (pr.kind === 'sticky') this.explosion(pr.x, pr.y, pr.z, 8, 140, pr.owner);
          else if (pr.kind === 'emp') this.emp(pr.x, pr.y, pr.z, 16, pr.owner);
        }
      }
      this.projectiles = this.projectiles.filter((p) => p.t > 0);
    },
    emp(x, y, z, r, owner) {
      this.fx.burst(1, x, y + 0.5, z, 26, 14, 0.5, 0.6, [0x6af0ff, 0x7fb4ff, 0xffffff], 2, 0, 2);
      Sound.zap(); Sound.tone(80, 'sawtooth', 0.2, 0.6, 30);
      for (const v of this.near(x, z, r, this.tmpB)) { v.engineOff = 7; v.siren = false; if (v.T.cop && owner) this.addClout(owner, 120, null, 'hack'); }
      for (const d of this.drones) if (Math.hypot(d.x - x, d.z - z) < r * 1.5) { d.blind = 8; d.hp -= 15; }
      for (const rb of this.roadblocks) if (Math.hypot(rb.x - x, rb.z - z) < r * 1.5) this.popRoadblock(rb, owner);
      if (this.gunship && Math.hypot(this.gunship.x - x, this.gunship.z - z) < r * 3) { this.gunship.stun = 5; this.damageGunship(40, owner); }
      for (const p of this.players) if (Math.hypot(p.x - x, p.z - z) < r) this.shake[p.i].add(3, 0.3);
    },

    // ---------- HEAT ----------
    crime(p, pts, x, z) {
      if (!p || !p.heat || p.state === 'respawn') return;
      if (this.mode === 'Heat Run' && p.role === 'hunter') return;
      const h = p.heat, before = h.level;
      h.pts += pts * this.copMul;
      let lvl = 0;
      for (let i = 1; i <= 5; i++) if (h.pts >= HEAT_PTS[i] * (i === 1 ? 1 : 1)) lvl = i;
      if (lvl > h.level) h.level = Math.min(5, lvl);
      if (h.lock && h.level < h.lock) h.level = h.lock;
      if (h.level > 0) { h.seenT = 0; h.lx = x === undefined ? p.x : x; h.lz = z === undefined ? p.z : z; h.cool = 0; }
      if (h.level > before) this.heatUp(p, h.level);
    },
    heatUp(p, lvl) {
      const who = this.sharedHeat ? this.players : [p];
      for (const q of who) { this.banner[q.i].show('HEAT ' + lvl, lvl >= 4 ? '#ff3a2a' : '#ff9a2a', 1.6, 70); this.env.rumble(q.i, 0.4, 0.2, 200); }
      Sound.tone(880, 'square', 0.06, 0.12); Sound.tone(660, 'square', 0.06, 0.2, null, 0.12);
      if (lvl === 5) this.chat(p, 'gunship');
    },
    setHeat(p, lvl, lock) {
      const h = p.heat;
      h.level = Math.max(h.level, lvl); h.pts = Math.max(h.pts, HEAT_PTS[lvl]); h.seenT = 0; h.lx = p.x; h.lz = p.z; h.cool = 0;
      if (lock !== undefined) h.lock = lock;
      this.heatUp(p, h.level);
    },
    clearHeat(h, escaped) {
      const had = h.level;
      h.level = 0; h.pts = 0; h.cool = 0; h.seenT = 99; h.lock = 0;
      if (escaped && had) {
        for (const p of this.players) if (p.heat === h) { this.banner[p.i].show('HEAT LOST', '#7dff5a', 1.8, 64); this.addClout(p, 400 * had, 'ESCAPED', 'escape'); }
        Sound.powerup();
      }
    },
    heatList() { const s = []; for (const p of this.players) if (!s.includes(p.heat)) s.push(p.heat); return s; },
    hotPlayer(h) {
      let best = null, bd = 1e9;
      for (const p of this.players) if (p.heat === h && p.state !== 'respawn') { const d = Math.hypot(p.x - h.lx, p.z - h.lz); if (d < bd) { bd = d; best = p; } }
      return best;
    },
    updateHeat(dt) {
      for (const h of this.heatList()) {
        if (h.level <= 0) { h.seenNow = false; continue; }
        h.flash += dt;
        const p = this.hotPlayer(h);
        if (!p) continue;
        if (h.seenNow) { h.seenT = 0; h.lx = p.x; h.lz = p.z; h.cool = 0; }
        else h.seenT += dt;
        h.searchR = 60 + h.level * 30;
        if (!h.seenNow && h.seenT > 2.5 && !(h.lock && this.mode !== 'Heat Run' && h.lockHard)) {
          const out = Math.hypot(p.x - h.lx, p.z - h.lz) > h.searchR;
          const cov = this.city.coveredAt(p.x, p.z);
          const rate = (out ? 1 : 0.22) * (cov ? 1.8 : 1);
          h.cool += dt * rate / (5 + h.level * 2.5);
          if (h.cool >= 1) { if (h.lock) { h.cool = 0; h.seenT = 0; } else this.clearHeat(h, true); }
        }
        // slow escalation in a long, visible chase
        if (h.seenNow && p.veh && p.veh.spd > 18 && h.level < 3) h.pts += dt * 0.9;
        let lvl = 0;
        for (let i = 1; i <= 5; i++) if (h.pts >= HEAT_PTS[i]) lvl = i;
        if (lvl > h.level) { h.level = lvl; this.heatUp(p, lvl); }
        h.seenNow = false;
      }
    },
    // who can see whom (cop cars, cop peds, drones, gunship)
    policeVision() {
      const C = this.city;
      for (const p of this.players) {
        const h = p.heat;
        if (h.level <= 0 || p.state === 'respawn') { p.bust = Math.max(0, p.bust - 0.02); continue; }
        const px = p.x, pz = p.z, cov = C.coveredAt(px, pz);
        let seen = false, closeCop = false;
        for (const v of this.vehicles) {
          if (!v.T.cop || !v.ai || v.dead || (v.driver && v.driver.cam)) continue;
          const d = Math.hypot(v.x - px, v.z - pz);
          if (d < 8 && (p.veh ? p.veh.spd < 2.5 : true)) closeCop = true;
          if (!seen && d < 60 && (d < 15 || C.los(v.x, 1.6, v.z, px, 1.4, pz))) seen = true;
        }
        for (const c of this.peds) {
          if (c.kind !== 'cop' || c.state !== 'cop') continue;
          const d = Math.hypot(c.x - px, c.z - pz);
          if (d < (p.veh ? 4 : 2)) closeCop = true;
          if (!seen && d < 35 && C.los(c.x, 1.6, c.z, px, 1.4, pz)) seen = true;
        }
        if (!cov) {
          for (const d of this.drones) if (d.blind <= 0 && Math.hypot(d.x - px, d.z - pz) < 30) { seen = true; d.spot = 1; }
          if (this.gunship && this.gunship.stun <= 0 && Math.hypot(this.gunship.x - px, this.gunship.z - pz) < 90) seen = true;
        }
        if (seen) h.seenNow = true;
        // getting detained
        const still = p.veh ? p.veh.spd < 2.5 : (p.state === 'down' || Math.hypot(p.vx, p.vz) < 2);
        if (closeCop && still) p.bust += 0.0167 * (0.45 + h.level * 0.07);
        else p.bust = Math.max(0, p.bust - 0.0167 * 0.6);
        if (p.bust >= 1) this.busted(p);
      }
    },
    managePolice(dt) {
      const C = this.city;
      this.policeT -= dt;
      for (const h of this.heatList()) {
        const p = this.hotPlayer(h);
        if (!p || h.level <= 0) continue;
        const L = h.level, k = this.copMul * (this.mode === 'Heat Run' ? 0.5 : 1);
        const want = { cars: Math.round([0, 2, 3, 4, 5, 5][L] * k + 0.3), drones: Math.round([0, 0, 0, 2, 3, 3][L] * Math.min(1, k + 0.2)), armor: [0, 0, 0, 0, 1, 2][L] };
        if (this.policeT <= 0) {
          let cars = 0, armor = 0;
          for (const v of this.vehicles) if (v.ai && v.ai.kind === 'cop' && v.ai.target && v.ai.target.heat === h) { if (v.type === 'armor') armor++; else cars++; }
          if (cars < want.cars) this.spawnCop(p, 'cruiser');
          else if (armor < want.armor) this.spawnCop(p, 'armor');
          let drones = 0;
          for (const d of this.drones) if (d.target && d.target.heat === h) drones++;
          if (drones < want.drones) this.spawnDrone(p);
          if (L >= 5 && !this.gunship && this.mode !== 'Heat Run') this.spawnGunship(p);
        }
        if (L >= 4 && this.mode !== 'Heat Run') {
          this.rbT -= dt;
          if (this.rbT <= 0 && this.roadblocks.length < 2) { this.rbT = 22; this.spawnRoadblock(p); }
        }
      }
      if (this.policeT <= 0) this.policeT = 0.6;
      void C;
    },
    spawnNodeNear(p, dmin, dmax) {
      const C = this.city, out = [];
      for (let n = 0; n < NN * NN; n++) {
        if (!C.adj[n].length) continue;
        const x = C.nodeX(n), z = C.nodeZ(n), d = Math.hypot(x - p.x, z - p.z);
        if (d >= dmin && d <= dmax && !this.viewOf(x, z)) out.push(n);
      }
      return out.length ? out[Math.floor(Math.random() * out.length)] : -1;
    },
    spawnCop(p, type) {
      const C = this.city, n = this.spawnNodeNear(p, 110, 200);
      if (n < 0) return;
      const e = C.adj[n][Math.floor(Math.random() * C.adj[n].length)], o = C.other(e, n);
      const dx = (C.nodeX(o) - C.nodeX(n)) / 64, dz = (C.nodeZ(o) - C.nodeZ(n)) / 64;
      const v = this.addVehicle(type, C.nodeX(n) + dx * 14 - dz * 2, C.nodeZ(n) + dz * 14 + dx * 2, Math.atan2(dx, dz));
      v.driver = { ai: true }; v.ai = { kind: 'cop', target: p, repath: 0 };
    },
    spawnDrone(p) {
      const a = Math.random() * TAU;
      this.drones.push({ drone: true, x: p.x + Math.sin(a) * 120, y: 30, z: p.z + Math.cos(a) * 120, yaw: 0, vx: 0, vz: 0, hp: 30, blind: 0, target: p, t: Math.random() * 10, zapT: 3, spot: 0 });
    },
    stepDrones(dt) {
      for (const d of this.drones) {
        d.t += dt; d.blind -= dt; d.spot = Math.max(0, d.spot - dt);
        const p = d.target, h = p ? p.heat : null;
        if (!p || !h || h.level < 3 || d.hp <= 0) {
          d.leave = true; d.y += dt * 8; d.x += d.vx * dt; d.z += d.vz * dt;
          if (d.hp <= 0) { d.y -= dt * 20; }
          continue;
        }
        let gx, gz;
        if (d.blind > 0) { gx = d.x + Math.sin(d.t * 3) * 10; gz = d.z + Math.cos(d.t * 3) * 10; d.yaw += dt * 6; }
        else if (h.seenT < 1.5) { gx = p.x + Math.sin(d.t * 0.7) * 8; gz = p.z + Math.cos(d.t * 0.7) * 8; }
        else { const r = 20 + Math.min(60, h.seenT * 4); gx = h.lx + Math.sin(d.t * 0.5) * r; gz = h.lz + Math.cos(d.t * 0.5) * r; }
        const dx = gx - d.x, dz = gz - d.z, dd = Math.hypot(dx, dz) || 1;
        const sp = Math.min(24, dd * 1.2);
        d.vx = approach(d.vx, dx / dd * sp, 20 * dt); d.vz = approach(d.vz, dz / dd * sp, 20 * dt);
        d.x += d.vx * dt; d.z += d.vz * dt;
        d.y = approach(d.y, 18 + Math.sin(d.t) * 1.5, 6 * dt);
        if (d.blind <= 0) d.yaw = Math.atan2(p.x - d.x, p.z - d.z);
        if (h.level >= 4 && d.blind <= 0 && Math.hypot(p.x - d.x, p.z - d.z) < 26 && !this.city.coveredAt(p.x, p.z)) {
          d.zapT -= dt;
          if (d.zapT <= 0) { d.zapT = 2.2 + Math.random(); this.copShoot(d.x, d.y - 0.5, d.z, p, 0.3, 6); }
        }
      }
      this.drones = this.drones.filter((d) => !(d.leave && (d.y > 70 || d.y < -2)) && d.y > -2);
    },
    damageDrone(d, dmg, by) {
      if (d.hp <= 0) return;
      d.hp -= dmg;
      if (d.hp <= 0) {
        d.leave = true;
        this.fx.burst(1, d.x, d.y, d.z, 10, 6, 0.6, 0.8, [0xffd040, 0xff8020], 2, 4);
        this.fx.burst(2, d.x, d.y, d.z, 6, 5, 2, 0.3, 0xe8ecf2, 2, 18);
        if (this.nearestPlayerDist(d.x, d.z) < 120) Sound.explode(0.4);
        if (by && by.cam) { this.addClout(by, 1200, 'DRONE DOWN', 'cop'); this.crime(by, 15, d.x, d.z); by.stats.takedowns++; }
      }
    },
    spawnGunship(p) {
      const a = Math.random() * TAU;
      this.gunship = { gunship: true, x: p.x + Math.sin(a) * 200, y: 60, z: p.z + Math.cos(a) * 200, yaw: 0, hp: 600, maxHp: 600, t: 0, volleyT: 4, stun: 0, target: p, roll: 0 };
      for (const q of this.players) this.say(q, 'HALO GUNSHIP INBOUND', 3);
      this.chat(p, 'gunship');
    },
    stepGunship(dt) {
      const g = this.gunship;
      if (!g) return;
      g.t += dt; g.stun -= dt;
      const p = g.target, h = p ? p.heat : null;
      if (g.hp <= 0) {
        g.y -= dt * 14; g.yaw += dt * 4; g.x += Math.sin(g.yaw) * dt * 10;
        if (this.frame % 2 === 0) this.fx.add(0, g.x, g.y, g.z, 0, 2, 0, 1.5, 1.4, 0x2a2a2a, 2, 0, 0.6);
        if (g.y < this.city.groundH(g.x, g.z) + 2 || g.y < 1) { this.explosion(g.x, Math.max(1, g.y), g.z, 14, 120, null); this.gunship = null; }
        return;
      }
      if (!p || !h || h.level < 5) { g.y += dt * 10; g.x += Math.sin(g.yaw) * dt * 20; g.z += Math.cos(g.yaw) * dt * 20; if (g.y > 140) this.gunship = null; return; }
      const cx = h.seenT < 2 ? p.x : h.lx, cz = h.seenT < 2 ? p.z : h.lz;
      const ang = g.t * 0.35, gx = cx + Math.sin(ang) * 55, gz = cz + Math.cos(ang) * 55;
      const dx = gx - g.x, dz = gz - g.z, d = Math.hypot(dx, dz) || 1, sp = Math.min(30, d);
      const ovx = (dx / d) * sp, ovz = (dz / d) * sp;
      g.x += ovx * dt; g.z += ovz * dt; g.y = approach(g.y, 42, 8 * dt);
      g.yaw = Math.atan2(p.x - g.x, p.z - g.z);
      g.roll = approach(g.roll, clamp(-ovx * 0.01, -0.3, 0.3), dt);
      g.volleyT -= dt;
      if (g.volleyT <= 0 && g.stun <= 0 && Math.hypot(p.x - g.x, p.z - g.z) < 140) {
        g.volleyT = 5.5;
        const pv = p.veh || p;
        for (let i = 0; i < 4; i++) {
          const tx = p.x + (pv.vx || 0) * (1.6 + i * 0.25) + (Math.random() - 0.5) * 8, tz = p.z + (pv.vz || 0) * (1.6 + i * 0.25) + (Math.random() - 0.5) * 8;
          const T = 1.5 + i * 0.25, sx = g.x, sy = g.y - 2, sz = g.z;
          this.projectiles.push({ kind: 'rocket', x: sx, y: sy, z: sz, vx: (tx - sx) / T, vy: (0.3 - sy) / T, vz: (tz - sz) / T, t: T + 0.1, owner: null });
          this.marks.push({ x: tx, z: tz, t: T, max: T });
        }
        Sound.tone(220, 'sawtooth', 0.1, 0.4, 900);
      }
    },
    damageGunship(dmg, by) {
      const g = this.gunship;
      if (!g || g.hp <= 0) return;
      g.hp -= dmg;
      if (g.hp <= 0) {
        if (by && by.cam) { this.addClout(by, 8000, 'GUNSHIP DOWN!', 'gunship'); by.stats.takedowns++; for (const q of this.players) this.banner[q.i].show('GUNSHIP DOWN!', '#ffd040', 2.5, 76); }
        this.gunshipKilled = true;
      }
    },
    spawnRoadblock(p) {
      const C = this.city, pv = p.veh;
      if (!pv || pv.spd < 6) return;
      const hd = Math.atan2(pv.vx, pv.vz);
      let best = -1, bs = 1e9;
      for (let n = 0; n < NN * NN; n++) {
        if (C.adj[n].length < 2) continue;
        const x = C.nodeX(n), z = C.nodeZ(n), dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
        if (d < 90 || d > 170) continue;
        const a = Math.abs(angDiff(hd, Math.atan2(dx, dz)));
        if (a > 0.5) continue;
        const s = a * 60 + Math.abs(d - 120);
        if (s < bs) { bs = s; best = n; }
      }
      if (best < 0) return;
      // block the edge from which the player will arrive
      let e = null, bd = 1e9;
      for (const ed of C.adj[best]) { const o = C.other(ed, best), d = Math.hypot(C.nodeX(o) - p.x, C.nodeZ(o) - p.z); if (d < bd) { bd = d; e = ed; } }
      if (!e) return;
      const o = C.other(e, best), nx = C.nodeX(best), nz = C.nodeZ(best);
      const dx = (C.nodeX(o) - nx) / 64, dz = (C.nodeZ(o) - nz) / 64;
      const cx = nx + dx * 16, cz = nz + dz * 16, yaw = Math.atan2(dx, dz);
      const rb = { x: cx, z: cz, yaw, cars: [], t: 50, spikes: true };
      for (const s of [-1, 1]) {
        const v = this.addVehicle('cruiser', cx - dz * 4 * s + dx * 3, cz + dx * 4 * s + dz * 3, yaw + Math.PI / 2 * s);
        v.driver = { ai: true }; v.ai = { kind: 'block', target: p }; v.siren = true;
        rb.cars.push(v);
      }
      this.roadblocks.push(rb);
    },
    popRoadblock(rb, by) {
      if (!rb.spikes) return;
      rb.spikes = false;
      for (const v of rb.cars) { v.engineOff = 12; v.siren = false; }
      this.fx.burst(1, rb.x, 0.5, rb.z, 14, 6, 0.4, 0.4, [0x6af0ff, 0xffffff], 2);
      if (by && by.cam) { this.addClout(by, 700, 'ROADBLOCK POPPED', 'hack'); }
    },
    stepRoadblocks(dt) {
      for (const rb of this.roadblocks) {
        rb.t -= dt;
        if (rb.spikes) {
          const fx = Math.sin(rb.yaw), fz = Math.cos(rb.yaw);
          for (const v of this.near(rb.x, rb.z, 6, this.tmpB)) {
            if (v.ai && v.ai.kind === 'block') continue;
            const dx = v.x - rb.x, dz = v.z - rb.z, al = dx * fx + dz * fz, lat = dx * fz - dz * fx;
            if (Math.abs(al) < 1.2 && Math.abs(lat) < 4 && v.spiked <= 0) {
              v.spiked = 12; v.hp -= 10;
              this.fx.burst(3, v.x, 0.4, v.z, 10, 5, 0.4, 0.15, 0xffffff, 2, 10);
              if (v.driver && v.driver.cam) { this.say(v.driver, 'Tyres spiked!', 2); Sound.noiseHit(0.5, 3000, 0.3); }
            }
          }
        }
        if (rb.t <= 0 && this.nearestPlayerDist(rb.x, rb.z) > 80) { rb.gone = true; for (const v of rb.cars) { if (v.ai) { v.ai.kind = 'traffic'; v.gone = !v.driver || !v.driver.cam; } } }
      }
      this.roadblocks = this.roadblocks.filter((r) => !r.gone);
    },

    // ---------- hacking (L1) ----------
    hackTargets(p) {
      const C = this.city, out = this.hackList || (this.hackList = []);
      out.length = 0;
      const R = 34;
      for (const d of this.drones) { const dd = Math.hypot(d.x - p.x, d.z - p.z); if (dd < R + 10 && d.blind <= 0 && d.hp > 0) out.push({ e: d, kind: 'drone', d: dd * 0.6, x: d.x, y: d.y, z: d.z }); }
      for (const rb of this.roadblocks) { const dd = Math.hypot(rb.x - p.x, rb.z - p.z); if (dd < R + 10 && rb.spikes) out.push({ e: rb, kind: 'roadblock', d: dd * 0.7, x: rb.x, y: 1, z: rb.z }); }
      if (this.gunship && this.gunship.hp > 0) { const dd = Math.hypot(this.gunship.x - p.x, this.gunship.z - p.z); if (dd < 70) out.push({ e: this.gunship, kind: 'gunship', d: dd * 0.5, x: this.gunship.x, y: this.gunship.y, z: this.gunship.z }); }
      if (this.job && this.job.hackables) for (const hk of this.job.hackables) { if (hk.done) continue; const dd = Math.hypot(hk.x - p.x, hk.z - p.z); if (dd < R) out.push({ e: hk, kind: 'job', d: dd * 0.3, x: hk.x, y: 2, z: hk.z }); }
      for (const v of this.near(p.x, p.z, R, this.tmpB)) {
        if (v === p.veh || v.dead || !v.driver || v.engineOff > 0) continue;
        if (v.driver.cam && !(this.mode === 'Heat Run')) continue;
        const dd = Math.hypot(v.x - p.x, v.z - p.z);
        if (dd < R) out.push({ e: v, kind: 'car', d: dd * (v.T.cop ? 0.8 : 1.2), x: v.x, y: v.y + 1, z: v.z });
      }
      // traffic light
      let bn = -1, bd = 1e9;
      const i0 = Math.round(p.x / 64), j0 = Math.round(p.z / 64);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const n = (i0 + di) + (j0 + dj) * NN; if (!C.lights.has(n)) continue; const d = Math.hypot(C.nodeX(n) - p.x, C.nodeZ(n) - p.z); if (d < 30 && d < bd) { bd = d; bn = n; } }
      if (bn >= 0) out.push({ e: C.lights.get(bn), kind: 'light', d: bd * 1.4 + 6, x: C.nodeX(bn), y: 5, z: C.nodeZ(bn) });
      out.sort((a, b) => a.d - b.d);
      return out;
    },
    updateHackTarget(p) {
      if (this.frame % 6 !== p.i * 3) return;
      const L = this.hackTargets(p);
      p.hackTarget = L.length ? L[0] : null;
    },
    hack(p) {
      if (p.hackCD > 0) { Sound.blip(); return; }
      const L = this.hackTargets(p), t = L[0];
      const kitBonus = p.char === 'kit' ? 0.6 : 1;
      if (!t) {
        const h = p.heat;
        if (h.level > 0 && h.level <= 2 && h.seenT > 3 && h.wipeCD <= this.t && !h.lock) {
          h.level--; h.pts = HEAT_PTS[h.level]; h.wipeCD = this.t + 45;
          if (h.level === 0) this.clearHeat(h, true);
          this.say(p, 'Kit wiped your file from the HALO cloud!', 3);
          p.hackCD = 6; p.hackFlash = 0.5; Sound.zap(); this.addClout(p, 300, 'FILE WIPED', 'hack');
        } else { this.say(p, h.level > 2 ? 'Too hot to wipe your file. Lose them first!' : 'Nothing to hack in range.', 2); Sound.blip(); }
        return;
      }
      p.hackCD = 7 * kitBonus; p.hackFlash = 0.5;
      Sound.zap();
      this.fx.burst(1, t.x, t.y, t.z, 10, 3, 0.4, 0.3, [0x6af0ff, 0xffffff], 1);
      this.tracers.push({ x0: p.x, y0: p.y + 1.5, z0: p.z, x1: t.x, y1: t.y, z1: t.z, t: 0.25, col: '#6af0ff', zig: true });
      switch (t.kind) {
        case 'drone': t.e.blind = 8; this.say(p, 'Drone blinded!', 2); this.addClout(p, 250, 'DRONE BLINDED', 'hack'); break;
        case 'roadblock': this.popRoadblock(t.e, p); break;
        case 'gunship': t.e.stun = 5; this.say(p, 'Gunship targeting jammed!', 2); this.addClout(p, 400, 'GUNSHIP JAMMED', 'hack'); break;
        case 'job': t.e.done = true; this.say(p, 'Hacked!', 1.5); this.addClout(p, 300, 'HACKED', 'hack'); if (this.job && this.job.onHack) this.job.onHack(t.e, p); break;
        case 'car': t.e.engineOff = t.e.T.cop ? 6 : 5; if (t.e.T.cop) t.e.siren = false; this.say(p, t.e.T.cop ? 'HALO cruiser bricked!' : 'Engine killed!', 1.8); this.addClout(p, t.e.T.cop ? 200 : 60, null, 'hack'); break;
        case 'light': t.e.flip = (t.e.flip + 9) % 18; this.say(p, 'Lights flipped!', 1.5); break;
      }
      this.chat(p, 'hack');
    },

    // ---------- CLOUT ----------
    addClout(p, n, label, chatKind) {
      if (!p || !p.clout) return;
      const c = p.clout;
      if (this.mode === 'Clout Battle' && this.battleOver) return;
      c.combo = Math.min(10, c.combo + (n >= 200 ? 1 : 0)); c.comboT = 4;
      const gain = n * (1 + c.combo * 0.08);
      c.v += gain; c.total += gain; c.peak = Math.max(c.peak, c.v); c.idle = 0;
      if (label) { p.popups = p.popups || []; p.popups.push({ s: '+' + fmtK(gain) + '  ' + label, t: 1.8 }); if (p.popups.length > 4) p.popups.shift(); }
      if (chatKind && Math.random() < (n >= 300 ? 0.9 : 0.35)) this.chat(p, chatKind);
    },
    chat(p, kind) {
      const c = p.clout, L = CHAT[kind];
      if (!L) return;
      c.chat.push({ u: pick(USERS), m: pick(L), t: 7, col: P_COLORS[Math.floor(Math.random() * 4)] });
      if (c.chat.length > 5) c.chat.shift();
    },
    cashMult(p) { return Math.min(5, 1 + p.clout.v / 5000); },
    updateClout(p, dt) {
      const c = p.clout;
      c.comboT -= dt; if (c.comboT <= 0) c.combo = 0;
      c.idle += dt;
      for (const m of c.chat) m.t -= dt;
      while (c.chat.length && c.chat[0].t <= 0) c.chat.shift();
      if (p.popups) { for (const q of p.popups) q.t -= dt; p.popups = p.popups.filter((q) => q.t > 0); }
      c.chatT -= dt;
      if (c.chatT <= 0) { c.chatT = 3 + Math.random() * 4; this.chat(p, p.heat.level > 0 ? 'chase' : c.idle > 8 ? 'idle' : pick(['jump', 'drift', 'near', 'idle'])); }
      if (c.idle > 8) c.v = Math.max(120, c.v * (1 - 0.025 * dt));
      // chase broadcast
      const h = p.heat;
      if (h.level > 0 && h.seenT < 3) { const g = h.level * 18 * dt; c.v += g; c.total += g; c.idle = Math.min(c.idle, 4); }
      c.peak = Math.max(c.peak, c.v);
      // stunts while driving
      const v = p.veh;
      if (v && p.seat === 'd') {
        if (!v.ground && v.airT > 0.35) { const g = 260 * dt * (1 + v.airT); c.v += g; c.total += g; c.idle = 0; if (!v.rampId && v.airT < 0.4) v.takeoff = { x: v.x, z: v.z }; }
        if (v.ground && Math.abs(v.vl) > 4.5 && v.spd > 11) { c.drift += dt; const g = 150 * dt; c.v += g; c.total += g; c.idle = 0; }
        else if (c.drift > 0) { if (c.drift > 1.4) this.addClout(p, Math.round(c.drift * 220), 'DRIFT ' + c.drift.toFixed(1) + 's', 'drift'); c.drift = 0; }
        // near misses
        p.nearCD -= dt;
        if (v.spd > 17 && p.nearCD <= 0 && this.frame % 2 === 0) {
          const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
          for (const o of this.near(v.x, v.z, 8, this.tmpB)) {
            if (o === v || o.dead || (o.nearT || 0) > this.t) continue;
            const dx = o.x - v.x, dz = o.z - v.z, al = dx * fx + dz * fz, lat = Math.abs(dx * fz - dz * fx);
            const gap = lat - (v.T.W + o.T.W) / 2;
            if (Math.abs(al) < (v.T.L + o.T.L) / 2 && gap > 0.05 && gap < 1.3) {
              o.nearT = this.t + 3; p.nearCD = 0.5; p.stats.near++;
              this.addClout(p, 300, 'NEAR MISS', 'near'); Sound.whoosh();
              break;
            }
          }
        }
      }
    },
    stuntLand(p, v) {
      const air = v.airT;
      p.stats.jumps++; p.stats.maxAir = Math.max(p.stats.maxAir, air);
      if (air > 0.6) this.addClout(p, Math.round(300 * Math.pow(air, 1.5)), 'AIR ' + air.toFixed(1) + 's', 'jump');
      if (air > 1.2) this.banner[p.i].show('BIG AIR!', '#ffe25c', 1.2, 64);
      // stunt jump spots
      if (v.rampId !== undefined && v.rampId >= 0) {
        const r = this.city.ramps[v.rampId];
        const d = Math.hypot(v.x - r.x, v.z - r.z);
        if (d > 38 && air > 1.0) {
          const first = !this.save.stunts.includes(r.id);
          if (first && (this.story || this.mode === 'Free Roam')) { this.save.stunts.push(r.id); this.addCash(500 * this.cashMult(p)); this.writeSave(); }
          this.addClout(p, first ? 3000 : 1200, 'STUNT JUMP ' + Math.round(d) + 'm', 'jump');
          this.banner[p.i].show(first ? 'STUNT JUMP!' : 'NICE JUMP', '#ff3fa4', 2, 72);
          Sound.fanfare();
        }
        v.rampId = -1;
      }
    },
    // ---------- pickups ----------
    stepPickups(dt) {
      for (const pk of this.pickups) {
        pk.t += dt;
        for (const p of this.players) {
          if (p.state === 'respawn' || pk.got) continue;
          const d = Math.hypot(p.x - pk.x, p.z - pk.z);
          if (d > (p.veh ? 3.2 : 1.6)) continue;
          if (pk.kind === 'pkg' || pk.kind === 'core') { if (this.job && this.job.onPickup) { pk.got = true; this.job.onPickup(pk, p); } continue; }
          pk.got = true;
          switch (pk.kind) {
            case 'smg': case 'shotgun': case 'sticky': case 'emp': {
              const W = WPN.find((w) => w.id === pk.kind); p.ammo[pk.kind] += W.give; this.say(p, W.name + ' +' + W.give, 1.6); Sound.powerup();
              if (WPN[p.w].id === 'fists' || WPN[p.w].id === 'pistol') p.w = WPN.indexOf(W);
              break;
            }
            case 'heal': p.hp = 100; if (p.veh) p.veh.hp = Math.min(p.veh.T.hp, p.veh.hp + p.veh.T.hp * 0.4); this.say(p, 'Patched up!', 1.4); Sound.coin(); break;
            case 'cash': { const n = Math.round(pk.amount * this.cashMult(p)); this.addCash(n); this.say(p, '+' + fmtMoney(n), 1.4); Sound.coin(); break; }
            case 'shard': {
              if (!this.save.shards.includes(pk.amount)) this.save.shards.push(pk.amount);
              const n = Math.round(250 * this.cashMult(p)); this.addCash(n); this.writeSave();
              this.say(p, `Data shard ${this.save.shards.length}/${this.shardSpots.length}  +${fmtMoney(n)}`, 2.4); this.addClout(p, 400, 'DATA SHARD', null); Sound.powerup();
              break;
            }
          }
          if (pk.spot) { pk.spot.p = null; pk.spot.t = this.t + 45; }
        }
        if (pk.spot && this.nearestPlayerDist(pk.x, pk.z) > 240) { pk.got = true; pk.spot.p = null; }
      }
      this.pickups = this.pickups.filter((p) => !p.got);
    },
    say(p, s, t) { p.msg = s; p.msgT = t || 2; },
  });

  // ------------------------------------------------------------------
  //  Story missions (from Mama Lux), side activities, versus modes
  // ------------------------------------------------------------------
  const MISSIONS = [
    { name: 'Test Drive', reward: 3000, clout: 1500, start: 'safehouse',
      intro: ["Juno, darling. Silas Crane's new Volta GT is parked in Glasswater Plaza like it's a sculpture.", 'Liberate it and bring it to my garage. No scratches. Well, few scratches.'] },
    { name: 'Viral', reward: 4000, clout: 2000, start: 'arcade',
      intro: ['Sponsors want numbers, sweetie. Big ones.', 'Start a chase and get 10,000 people watching before HALO loses interest.'] },
    { name: 'Dock Job', reward: 5000, clout: 2500, start: 'safehouse',
      intro: ['A container in Ironyard has my name on it. Technically it has Crane\'s name on it.', 'Grab the hauler and bring it to the Saltline boardwalk.'] },
    { name: 'Blackout', reward: 6000, clout: 3000, start: 'arcade',
      intro: ['HALO watches Neon Mile through three relay boxes.', 'Kit says hack all three with L1, then vanish. I say do what Kit says.'] },
    { name: 'Boardwalk Pursuit', reward: 6500, clout: 3500, start: 'plaza',
      intro: ['A HALO courier is carrying Crane\'s spare passwords down the Saltline boardwalk.', 'Stop that bike, grab the package, bring it home.'] },
    { name: 'Penthouse', reward: 9000, clout: 4500, start: 'plaza',
      intro: ['Crane keeps a data core in the HALO Tower penthouse.', 'Hack the lobby console, hold the plaza while Kit cracks the vault, then run.'] },
    { name: 'Bridge Out', reward: 10000, clout: 5000, start: 'arcade',
      intro: ['HALO is locking down the island. Every bridge, every drone.', 'Get across to the Ironyard extraction with 4 HEAT on your tail. I left you a present after.'] },
    { name: "Crane's Gala", reward: 25000, clout: 10000, start: 'safehouse',
      intro: ['Silas Crane is throwing a gala at his villa in Verdant Heights, live on every screen.', 'Crash it. Bring down his gunship on stream. Make it the most watched night in Port Solace.'] },
  ];

  Object.assign(Game.prototype, {
    initJobs() {
      const C = this.city, P = C.places;
      this.marks = [];
      this.place = (name) => {
        const p = P[name];
        if (!p) return P.safehouse;
        return p;
      };
      // races: random walks along the road graph
      const R = seeded(4242);
      this.races = [];
      for (const [cx, cz, name] of [[7, 12, 'Old Quarter Loop'], [9, 5, 'Neon Sprint'], [15, 4, 'Harbour Run']]) {
        const start = C.nearestNode(cx * 64, cz * 64);
        const path = [start];
        let prev = -1, cur = start;
        for (let i = 0; i < 14; i++) {
          const opts = C.adj[cur].map((e) => C.other(e, cur)).filter((n) => n !== prev && !path.includes(n));
          if (!opts.length) break;
          // prefer straight
          let nx = opts[Math.floor(R() * opts.length)];
          if (prev >= 0) {
            const dx = C.nodeX(cur) - C.nodeX(prev), dz = C.nodeZ(cur) - C.nodeZ(prev);
            const st = opts.find((n) => (C.nodeX(n) - C.nodeX(cur)) * dx + (C.nodeZ(n) - C.nodeZ(cur)) * dz > 0);
            if (st !== undefined && R() < 0.55) nx = st;
          }
          prev = cur; cur = nx; path.push(cur);
        }
        if (path.length >= 8) this.races.push({ name, path, start, x: C.nodeX(path[0]), z: C.nodeZ(path[0]) });
      }
      this.phoneMsg = null;
    },
    startRoam() {
      if (this.story) {
        if (this.save.mission < MISSIONS.length) this.later(1.5, () => this.callIntro());
        else this.later(1.5, () => this.call(['Port Solace is yours, darling. Go have fun. Races, stunts, shards, fares...']));
      } else this.later(1, () => this.call(['Free roam, sweetie. Races, stunt jumps, deliveries, data shards. HALO is always watching.'], 'Kit'));
      this.timers = this.timers || [];
    },
    later(t, f) { (this.timers || (this.timers = [])).push({ t, f }); },
    call(lines, who) { this.phoneMsg = { who: who || 'Mama Lux', lines, t: 7 + lines.length * 2 }; Sound.tone(1320, 'sine', 0.06, 0.08); Sound.tone(1760, 'sine', 0.06, 0.12, null, 0.12); },
    callIntro() {
      const m = MISSIONS[this.save.mission];
      if (!m) return;
      this.call(['Job ' + (this.save.mission + 1) + ': ' + m.name + '. Come see me — follow the pink marker.']);
    },
    phone(p) {
      if (this.phoneMsg && this.phoneMsg.t > 1) { this.phoneMsg = null; return; }
      if (this.job) this.call([this.job.name + ': ' + this.jobText(), ...(this.job.timer > 0 ? ['Time left: ' + fmtT(this.job.timer)] : [])]);
      else if (this.story && this.save.mission < MISSIONS.length) this.call(MISSIONS[this.save.mission].intro);
      else this.call([`Cash ${fmtMoney(this.cash)} · Shards ${this.save.shards.length}/${this.shardSpots.length} · Stunt jumps ${this.save.stunts.length}/${this.city.ramps.length}`], 'Kit');
    },
    // markers to draw and to show on the minimap
    collectMarkers() {
      const M = this.markers || (this.markers = []);
      M.length = 0;
      const free = !this.job && !this.activity && !this.versus;
      if (free && this.story && this.save.mission < MISSIONS.length) {
        const pl = this.place(MISSIONS[this.save.mission].start);
        M.push({ x: pl.x, z: pl.z, r: 3, col: [1, 0.25, 0.65], kind: 'mission', label: 'L' });
      }
      if (free && (this.story || this.mode === 'Free Roam')) {
        for (const r of this.races) M.push({ x: r.x, z: r.z, r: 5, col: [1, 0.85, 0.2], kind: 'race', label: 'R' });
        const d = this.city.places.depot; if (d) M.push({ x: d.rx, z: d.rz, r: 4, col: [0.4, 0.8, 1], kind: 'depot', label: 'D' });
      }
      if (!this.versus) for (const pt of this.city.places.paint || []) M.push({ x: pt.rx, z: pt.rz, r: 4, col: [0.5, 1, 0.4], kind: 'paint', label: 'P' });
      const o = this.objective();
      if (o) M.push({ x: o.x, z: o.z, r: o.r || 4, col: o.col || [1, 0.85, 0.2], kind: 'obj', label: '!' });
      if (this.activity && this.activity.kind === 'race') {
        const A = this.activity, nx = A.cps[A.cp + 1];
        if (nx) M.push({ x: nx.x, z: nx.z, r: 10, col: [1, 0.6, 0.2], kind: 'cp2' });
      }
      return M;
    },
    objective() {
      if (this.job) { const s = this.job.steps[this.job.i]; if (s && s.at) { const a = s.at(); if (a) return { x: a.x, z: a.z, r: s.r || 5, col: s.col }; } }
      if (this.activity) return this.activity.target ? this.activity.target() : null;
      if (this.hr) return { x: this.hr.ex, z: this.hr.ez, r: 10, col: [0.4, 1, 0.5] };
      return null;
    },
    markerCheck(dt) {
      if (this.versus) return;
      for (const p of this.players) {
        if (p.state === 'respawn') continue;
        // paint & plate
        if (p.veh && p.seat === 'd' && p.heat.level > 0) {
          for (const pt of this.city.places.paint || []) {
            if (Math.hypot(p.x - pt.rx, p.z - pt.rz) < 6) {
              if (p.heat.seenT < 2) { if (this.t > (p.paintMsgT || 0)) { this.say(p, 'Too hot! Lose them, then respray.', 2); p.paintMsgT = this.t + 2; } }
              else if (p.heat.lock) this.say(p, 'HALO has your plates on a live trace. No respray now.', 2);
              else {
                const v = p.veh; const cost = this.story ? 250 : 0;
                v.color = pick(v.T.cols.length > 1 ? v.T.cols : [0x4a4a4a, 0x8a2a2a]); v.rgb = hex3(v.color); v.hp = v.T.hp;
                if (cost) this.addCash(-cost);
                this.clearHeat(p.heat, true);
                this.banner[p.i].show('PAINT & PLATE', '#7dff5a', 1.8, 60); this.say(p, 'Fresh paint, fresh plates' + (cost ? ` (-${fmtMoney(cost)})` : ''), 2.5);
              }
            }
          }
        }
        if (this.job || this.activity) continue;
        if (this.story && this.save.mission < MISSIONS.length) {
          const pl = this.place(MISSIONS[this.save.mission].start);
          if (Math.hypot(p.x - pl.x, p.z - pl.z) < 4.5 && p.heat.level === 0) { this.startMission(this.save.mission); return; }
          if (Math.hypot(p.x - pl.x, p.z - pl.z) < 4.5 && this.t > (p.hotMsgT || 0)) { this.say(p, 'Lose the HEAT before seeing Mama Lux.', 2); p.hotMsgT = this.t + 2; }
        }
        if (this.story || this.mode === 'Free Roam') {
          for (const r of this.races) if (p.veh && p.seat === 'd' && Math.hypot(p.x - r.x, p.z - r.z) < 7 && p.heat.level === 0) { this.startRace(r, p); return; }
          const d = this.city.places.depot;
          if (d && p.veh && p.seat === 'd' && Math.hypot(p.x - d.rx, p.z - d.rz) < 6) { this.startDelivery(p); return; }
        }
      }
    },
    // ---------- job runner ----------
    startMission(i) {
      const m = MISSIONS[i];
      const job = { name: m.name, idx: i, steps: this.missionSteps(i), i: -1, timer: 0, ents: [], hackables: null, def: m };
      this.job = job;
      this.call(m.intro);
      for (const p of this.players) this.banner[p.i].show(m.name.toUpperCase(), '#ff3fa4', 2.4, 72);
      Sound.fanfare();
      for (const p of this.players) this.chat(p, 'mission');
      this.nextStep();
    },
    nextStep() {
      const j = this.job;
      if (!j) return;
      j.i++;
      const s = j.steps[j.i];
      if (!s) { this.passJob(); return; }
      j.timer = s.timer || 0; j.stepT = 0;
      if (s.start) s.start(j);
      if (s.say) for (const p of this.players) this.say(p, s.say, 3);
    },
    jobText() { const s = this.job && this.job.steps[this.job.i]; return s ? (typeof s.text === 'function' ? s.text() : s.text) : ''; },
    updateJob(dt) {
      const j = this.job;
      if (!j) return;
      const s = j.steps[j.i];
      if (!s) return;
      j.stepT += dt;
      if (j.timer > 0) { j.timer -= dt; if (j.timer <= 0) { this.failJob('Out of time!'); return; } }
      if (j.failIf) { const r = j.failIf(); if (r) { this.failJob(r); return; } }
      if (s.fail) { const r = s.fail(); if (r) { this.failJob(r); return; } }
      if (s.done(dt)) this.nextStep();
    },
    passJob() {
      const j = this.job, m = j.def;
      const p0 = this.players[0];
      const cash = Math.round(m.reward * this.cashMult(p0));
      this.addCash(cash);
      for (const p of this.players) { this.addClout(p, m.clout, 'JOB DONE', 'mission'); this.banner[p.i].show('JOB DONE!', '#7dff5a', 2.6, 84); this.say(p, `+${fmtMoney(cash)}  (x${this.cashMult(p0).toFixed(1)} viewers bonus)`, 4); }
      Sound.fanfare();
      this.cleanupJob();
      this.save.mission = Math.max(this.save.mission, j.idx + 1);
      if (j.idx === 6) this.save.hover = true;
      this.writeSave();
      this.job = null;
      if (j.idx === 7) { this.later(3, () => this.finale()); return; }
      if (j.idx === 6) this.later(3, () => { this.call(['Present: a Wisp Hover-bike, parked outside my garage. It floats over water, darling.']); this.spawnHover(); });
      else this.later(5, () => this.callIntro());
    },
    failJob(why) {
      const j = this.job;
      if (!j) return;
      for (const p of this.players) { this.banner[p.i].show('JOB FAILED', '#ff5050', 2.4, 76); this.say(p, why, 3.5); }
      Sound.lose();
      this.cleanupJob();
      this.job = null;
      this.later(3, () => this.call([why + ' Come back to the marker and try again, sweetie.']));
    },
    cleanupJob() {
      const j = this.job;
      for (const e of j.ents) { if (e instanceof Vehicle) e.mission = false; }
      for (const p of this.players) { p.heat.lock = 0; p.heat.lockHard = false; }
      for (const pk of this.pickups) if (pk.kind === 'pkg' || pk.kind === 'core') pk.got = true;
      j.hackables = null;
    },
    finale() {
      const p0 = this.players[0];
      this.ended = true;
      const lines = [
        "Silas Crane's gunship went down live in front of " + fmtK(p0.clout.peak) + ' viewers.',
        'HALO Security stock: down 80%. Mama Lux: very pleased.',
        `Cash ${fmtMoney(this.cash)} · Shards ${this.save.shards.length}/${this.shardSpots.length} · Stunt jumps ${this.save.stunts.length}/${this.city.ramps.length}`,
        'Thanks for playing Heat Index! (Your save continues in free roam.)',
      ];
      this.env.over({ title: 'PORT SOLACE IS YOURS', color: '#ff3fa4', lines });
    },
    spawnHover() {
      const s = this.city.places.safehouse;
      const v = this.addVehicle('hover', s.rx + 4, s.rz, s.yaw); v.ai = { kind: 'parked' }; v.mission = true;
      this.later(120, () => { v.mission = false; });
    },
    // ---------- step builders ----------
    stepGoto(text, at, r, o) {
      o = o || {};
      return Object.assign({ text, at, r: r || 6, done: () => { const a = at(); return this.players.some((p) => p.state !== 'respawn' && Math.hypot(p.x - a.x, p.z - a.z) < (r || 6) && (!o.veh || (p.veh === o.veh() && p.seat === 'd')) && (!o.foot || !p.veh)); } }, o);
    },
    stepEnter(text, vf, o) {
      return Object.assign({ text, at: () => vf(), r: 3, col: [0.3, 0.9, 1], done: () => this.players.some((p) => p.veh === vf() && p.seat === 'd'), fail: () => (vf().dead || vf().hp <= 0 || vf().inWater ? 'The vehicle got wrecked!' : null) }, o || {});
    },
    missionSteps(i) {
      const C = this.city, P = C.places, j = () => this.job;
      const P0 = () => this.players[0];
      const keep = (e) => { e.mission = true; j().ents.push(e); return e; };
      const anyHeat = () => this.players.some((p) => p.heat.level > 0);
      const maxHeat = () => Math.max(...this.players.map((p) => p.heat.level));
      const setAllHeat = (lvl, lock, hard) => { for (const p of this.players) { this.setHeat(p, lvl, lock); p.heat.lockHard = !!hard; } };
      const pierZ = C.piers[1].z;
      switch (i) {
        case 0: {
          let car = null;
          return [
            { text: 'Steal the Volta GT in Glasswater Plaza', start: () => { car = keep(this.addVehicle('super', P.plaza.x, P.plaza.z + 4, Math.PI / 2, 0xf0c020)); car.ai = { kind: 'parked' }; }, at: () => car, r: 3, col: [0.3, 0.9, 1], done: () => this.players.some((p) => p.veh === car), fail: () => (car.dead || car.inWater ? 'The Volta got wrecked!' : null) },
            this.stepGoto('Deliver the Volta to Mama Lux\'s garage', () => ({ x: P.safehouse.rx, z: P.safehouse.rz }), 7, { veh: () => car, timer: 170, fail: () => (car.dead || car.hp <= 0 || car.inWater ? 'The Volta got wrecked!' : null) }),
          ];
        }
        case 1:
          return [
            { text: 'Make some noise: reach 2 HEAT (ram HALO, smash things)', done: () => maxHeat() >= 2 },
            { text: () => (anyHeat() ? 'Get 10,000 viewers during the chase (stunts! near misses!)' : 'The chase died down — get some HEAT again!'), start: () => { for (const p of this.players) p.clout.v = Math.max(p.clout.v, 1500); }, done: () => anyHeat() && this.players.some((p) => p.clout.v >= 10000) },
            { text: 'Now lose the HEAT', done: () => !anyHeat() },
          ];
        case 2: {
          let truck = null;
          const yard = P.yards[0];
          return [
            this.stepGoto('Get to the Ironyard docks', () => ({ x: yard.rx, z: yard.rz }), 14, { start: () => { truck = keep(this.addVehicle('hauler', yard.rx, yard.rz, yard.yaw + Math.PI / 2)); truck.ai = { kind: 'parked' }; } }),
            this.stepEnter('Steal the container hauler', () => truck, { done: () => { const ok = this.players.some((p) => p.veh === truck && p.seat === 'd'); if (ok) setAllHeat(2); return ok; } }),
            this.stepGoto('Haul it to the Saltline boardwalk', () => ({ x: 66, z: pierZ }), 9, { veh: () => truck, timer: 260, fail: () => (truck.dead || truck.hp <= 0 || truck.inWater ? 'The container got wrecked!' : null) }),
          ];
        }
        case 3: {
          const pts = [[9, 4], [11, 6], [10, 8]].map(([cx, cz]) => { const s = C.sideOf(cx, cz); const f = C.front(cx, cz, s[0] || 'N'); return { x: f.x, z: f.z, done: false, relay: true }; });
          return [
            { text: () => `Hack the HALO relays with L1 (${pts.filter((q) => q.done).length}/3)`, timer: 180, start: () => { j().hackables = pts; j().onHack = () => { setAllHeat(Math.min(3, maxHeat() + 1)); }; }, at: () => pts.find((q) => !q.done), r: 3, col: [0.4, 0.9, 1], done: () => pts.every((q) => q.done) },
            { text: 'Blackout! Now lose the HEAT', start: () => { j().hackables = null; setAllHeat(3); }, done: () => !anyHeat() },
          ];
        }
        case 4: {
          let bike = null, pkgP = null, got = false;
          const startZ = 3 * 64 + 20;
          return [
            this.stepGoto('Get to the north end of the Saltline boardwalk', () => ({ x: 64, z: startZ }), 14),
            { text: 'Stop the HALO courier!', start: () => {
              const n0 = C.nearestNode(64, 192), goal = C.nearestNode(16 * 64, 11 * 64);
              const path = C.path(C.nearestNode(64, 256), goal);
              bike = keep(this.addVehicle('bike', 64 + 2, 256 - 20, 0, 0x2ae8ff));
              bike.driver = { ai: true }; bike.ai = { kind: 'path', path: [n0].concat(path), i: 0, speed: 30, off: 2, nitro: false, onDone: () => { if (this.job && this.job.idx === 4) this.failJob('The courier got away!'); } };
              bike.vz = 10; bike.hp = 45;
              this.call(['There! The bike with the blue glow. Knock him off it!'], 'Kit');
            }, at: () => bike, r: 3, col: [1, 0.3, 0.3], done: () => bike.dead || bike.hp <= 0 || !bike.driver },
            { text: 'Grab the package', start: () => { got = false; pkgP = this.spawnPickup('pkg', bike.x + 2, bike.z, 0); j().onPickup = () => { got = true; }; if (bike.driver && bike.driver.ai) this.ejectAll(bike, true); }, at: () => pkgP, r: 2, done: () => got },
            this.stepGoto('Bring the package to Mama Lux\'s garage', () => ({ x: P.safehouse.rx, z: P.safehouse.rz }), 7, { timer: 200 }),
          ];
        }
        case 5: {
          const H = P.halo;
          const con = { x: H.x, z: H.z, done: false };
          let core = null, got = false;
          return [
            this.stepGoto('Get to the HALO Tower lobby', () => ({ x: H.x, z: H.z }), 8),
            { text: 'Hack the lobby console (L1)', start: () => { j().hackables = [con]; j().onHack = () => {}; }, at: () => con, r: 2, col: [0.4, 0.9, 1], done: () => con.done },
            { text: () => `Hold the plaza while Kit cracks the vault: ${Math.ceil(Math.max(0, 35 - j().stepT))}s`, start: () => { j().hackables = null; setAllHeat(3, 3); this.call(['Vault cracking... 35 seconds. HALO is coming, keep them busy!'], 'Kit'); }, done: () => j().stepT >= 35 },
            { text: 'Grab the data core', start: () => { got = false; core = this.spawnPickup('core', H.x, H.z, 0); j().onPickup = () => { got = true; }; }, at: () => core, r: 2, done: () => got },
            { text: 'Lose the HEAT with the core', start: () => { for (const p of this.players) p.heat.lock = 0; setAllHeat(3); }, done: () => !anyHeat() },
          ];
        }
        case 6: {
          const ex = P.yards[1] || P.yards[0];
          return [
            this.stepGoto('Get a fast car and meet Kit at the Neon Mile arcade', () => ({ x: P.arcade.rx, z: P.arcade.rz }), 9),
            this.stepGoto('Escape to the Ironyard extraction with 4 HEAT!', () => ({ x: ex.rx, z: ex.rz }), 10, { timer: 210, start: () => setAllHeat(4, 4, true) }),
          ];
        }
        case 7: {
          const V = P.villa;
          return [
            this.stepGoto("Crash Crane's gala at the Verdant Heights villa", () => ({ x: V.rx, z: V.rz }), 12),
            { text: () => `Take down the HALO gunship! ${this.gunship ? Math.max(0, Math.ceil(this.gunship.hp / this.gunship.maxHp * 100)) + '%' : ''}`, start: () => {
              setAllHeat(5, 5, true);
              for (const p of this.players) { p.ammo.smg += 150; p.ammo.sticky += 4; p.ammo.emp += 3; this.say(p, 'Kit: SMG ammo, Sticky Charges and EMPs dropped in your bag!', 4); }
              this.gunshipKilled = false;
              if (!this.gunship) this.spawnGunship(P0());
              this.call(['Shoot it, sticky it, EMP it. Hack it with L1 to jam its rockets. Chat is going wild!'], 'Kit');
            }, done: () => { if (!this.gunship && !this.gunshipKilled) this.spawnGunship(P0()); return this.gunshipKilled; } },
            { text: 'Escape! Lose the HEAT', start: () => { for (const p of this.players) { p.heat.lock = 0; p.heat.lockHard = false; } setAllHeat(4); }, done: () => !anyHeat() },
          ];
        }
      }
      return [];
    },
    // ---------- side activities ----------
    startRace(r, p) {
      const C = this.city, A = { kind: 'race', r, p, t: -3.5, cp: 0, rivals: [], done: false };
      A.cps = r.path.filter((n, i) => i > 0 && (i % 2 === 0 || i === r.path.length - 1)).map((n) => ({ x: C.nodeX(n), z: C.nodeZ(n) }));
      const v = p.veh;
      const dx = C.nodeX(r.path[1]) - C.nodeX(r.path[0]), dz = C.nodeZ(r.path[1]) - C.nodeZ(r.path[0]), l = Math.hypot(dx, dz), fx = dx / l, fz = dz / l;
      v.x = r.x + fx * 4 - fz * 2; v.z = r.z + fz * 4 + fx * 2; v.yaw = Math.atan2(fx, fz); v.vx = v.vz = 0; v.w = 0;
      for (let k = 0; k < 3; k++) {
        const rv = this.addVehicle(pick(['super', 'muscle', 'super']), r.x + fx * (-4 - k * 7) + fz * (k % 2 ? 2 : -2) * -1, r.z + fz * (-4 - k * 7) - fx * (k % 2 ? 2 : -2) * -1, Math.atan2(fx, fz));
        rv.driver = { ai: true }; rv.mission = true;
        rv.ai = { kind: 'path', path: r.path.slice(), i: 0, speed: 0, off: k % 2 ? 2 : -2, nitro: true, racer: true, onDone: (vv) => { if (!vv.finT) vv.finT = A.t; } };
        rv.skill = 31 + k * 3 + Math.random() * 3;
        A.rivals.push(rv);
      }
      A.target = () => A.cps[A.cp];
      this.activity = A;
      this.banner[p.i].show(r.name.toUpperCase(), '#ffd040', 2, 64);
      Sound.select();
    },
    startDelivery(p) {
      const C = this.city;
      let dest = null;
      for (let k = 0; k < 40 && !dest; k++) {
        const cx = Math.floor(Math.random() * NC), cz = Math.floor(Math.random() * NC);
        if (!C.isTown(C.cellAt(cx, cz))) continue;
        const s = C.sideOf(cx, cz); if (!s.length) continue;
        const f = C.front(cx, cz, s[0]);
        const d = Math.hypot(f.rx - p.x, f.rz - p.z);
        if (d > 280 && d < 700) dest = f;
      }
      if (!dest) return;
      const d = Math.hypot(dest.rx - p.x, dest.rz - p.z);
      const A = { kind: 'delivery', p, dest, timer: Math.round(d / 13 + 25), max: 0 };
      A.max = A.timer;
      A.target = () => ({ x: dest.rx, z: dest.rz, r: 6, col: [0.4, 0.8, 1] });
      this.activity = A;
      this.say(p, 'Express parcel loaded. Deliver it before the timer runs out!', 3);
      Sound.select();
    },
    startTaxi(p, v) {
      const A = { kind: 'taxi', p, v, stage: 0, timer: 0, fare: null, dest: null };
      A.target = () => (A.stage === 0 ? A.fare : A.dest) && { x: (A.stage === 0 ? A.fare : A.dest).x, z: (A.stage === 0 ? A.fare : A.dest).z, r: 5, col: [1, 0.85, 0.2] };
      A.fare = this.randomFront(p, 60, 180);
      if (!A.fare) return;
      this.activity = A;
      this.say(p, 'Taxi shift! Pick up the fare at the yellow marker. (Get out to stop.)', 3);
    },
    randomFront(p, dmin, dmax) {
      const C = this.city;
      for (let k = 0; k < 60; k++) {
        const cx = Math.floor(Math.random() * NC), cz = Math.floor(Math.random() * NC);
        if (!C.isTown(C.cellAt(cx, cz))) continue;
        const s = C.sideOf(cx, cz); if (!s.length) continue;
        const f = C.front(cx, cz, s[Math.floor(Math.random() * s.length)]);
        const d = Math.hypot(f.rx - p.x, f.rz - p.z);
        if (d > dmin && d < dmax) return { x: f.rx, z: f.rz };
      }
      return null;
    },
    updateActivity(dt) {
      const A = this.activity;
      if (!A) return;
      const p = A.p;
      if (p.state === 'respawn') { this.endActivity(false, 'Activity cancelled.'); return; }
      if (A.kind === 'race') {
        A.t += dt;
        const v = p.veh;
        if (A.t < 0) {
          if (v) { v.inp.gas = 0; v.vx = v.vz = 0; }
          for (const rv of A.rivals) { rv.vx = rv.vz = 0; }
          const n = Math.ceil(-A.t);
          if (n !== A.cd) { A.cd = n; this.banner[p.i].show(String(n), '#ffd040', 0.8, 110); Sound.blip(); }
          return;
        }
        if (!A.go) { A.go = true; this.banner[p.i].show('GO!', '#7dff5a', 0.9, 120); Sound.select(); for (const rv of A.rivals) if (rv.ai) rv.ai.speed = rv.skill; }
        if (!v || p.seat !== 'd') { this.endActivity(false, 'You left your car — race over.'); return; }
        const cp = A.cps[A.cp];
        if (Math.hypot(v.x - cp.x, v.z - cp.z) < 13) {
          A.cp++; Sound.coin();
          if (A.cp >= A.cps.length) {
            const pos = 1 + A.rivals.filter((r) => r.finT).length;
            const pay = Math.round([2000, 1000, 500, 0][pos - 1] * this.cashMult(p));
            if (pay) this.addCash(pay);
            const key = A.r.name, best = this.save.races[key];
            if (!best || A.t < best) { this.save.races[key] = A.t; }
            this.writeSave();
            this.addClout(p, [2500, 1200, 600, 200][pos - 1], 'RACE P' + pos, 'jump');
            this.banner[p.i].show(['1ST!', '2ND', '3RD', '4TH'][pos - 1], pos === 1 ? '#ffd040' : '#fff', 2.5, 100);
            this.say(p, `Finished ${fmtT(A.t)}${pay ? '  +' + fmtMoney(pay) : ''}`, 3.5);
            if (pos === 1) Sound.fanfare(); else Sound.lose();
            this.endActivity(true);
          }
        }
        // rubber band rivals a little
        for (const rv of A.rivals) if (rv.ai && rv.ai.kind === 'path') {
          const ahead = rv.ai.i * 2 > (A.cp * 2 + 2);
          rv.ai.speed = rv.skill * (ahead ? 0.92 : 1.08);
        }
      } else if (A.kind === 'delivery') {
        A.timer -= dt;
        if (A.timer <= 0) { this.endActivity(false, 'Too slow, the parcel expired.'); return; }
        if (Math.hypot(p.x - A.dest.rx, p.z - A.dest.rz) < 7) {
          const pay = Math.round((400 + A.timer * 15) * this.cashMult(p));
          this.addCash(pay); this.writeSave();
          this.addClout(p, 500, 'DELIVERED', null); this.banner[p.i].show('DELIVERED', '#7fd8ff', 2, 70); this.say(p, '+' + fmtMoney(pay), 2.5); Sound.coin();
          this.endActivity(true);
        }
      } else if (A.kind === 'taxi') {
        if (p.veh !== A.v) { this.endActivity(false, 'Taxi shift over.'); return; }
        if (A.stage === 0 && Math.hypot(p.x - A.fare.x, p.z - A.fare.z) < 7 && A.v.spd < 6) {
          A.stage = 1; A.dest = this.randomFront(p, 250, 650);
          if (!A.dest) { this.endActivity(false, ''); return; }
          A.timer = Math.round(Math.hypot(A.dest.x - p.x, A.dest.z - p.z) / 12 + 20);
          this.say(p, pick(['To Glasswater, and step on it!', 'Follow that... marker!', 'I\'m late for my own stream!', 'Scenic route? No. Fast route.']), 3);
          Sound.coin();
        } else if (A.stage === 1) {
          A.timer -= dt;
          if (A.timer <= 0) { this.say(p, 'The fare bailed. Rude.', 2.5); A.stage = 0; A.fare = this.randomFront(p, 60, 200); if (!A.fare) this.endActivity(false, ''); return; }
          if (Math.hypot(p.x - A.dest.x, p.z - A.dest.z) < 7 && A.v.spd < 8) {
            const pay = Math.round((150 + A.timer * 8) * this.cashMult(p));
            this.addCash(pay); this.writeSave(); this.say(p, `Fare paid +${fmtMoney(pay)}`, 2.5); Sound.coin(); this.addClout(p, 200, 'FARE', null);
            A.stage = 0; A.fare = this.randomFront(p, 60, 200);
            if (!A.fare) this.endActivity(true);
          }
        }
      }
    },
    endActivity(ok, msg) {
      const A = this.activity;
      if (!A) return;
      if (A.rivals) for (const rv of A.rivals) { rv.mission = false; if (rv.ai) { rv.ai = null; rv.driver = null; } }
      if (msg) this.say(A.p, msg, 2.5);
      this.activity = null;
    },
    activityText() {
      const A = this.activity;
      if (!A) return '';
      if (A.kind === 'race') return A.t < 0 ? A.r.name : `${A.r.name}  ·  checkpoint ${A.cp + 1}/${A.cps.length}  ·  ${fmtT(A.t)}`;
      if (A.kind === 'delivery') return `Deliver the parcel  ·  ${fmtT(A.timer)}`;
      if (A.kind === 'taxi') return A.stage === 0 ? 'Taxi: pick up the fare' : `Taxi: drop off the fare  ·  ${fmtT(A.timer)}`;
      return '';
    },

    // ---------- Heat Run (2P versus) ----------
    startHeatRun() {
      this.hr = { round: 0, wins: [0, 0], t: 0, state: 'play' };
      this.hrRound();
    },
    hrRound() {
      const C = this.city, H = this.hr;
      const run = this.players[H.round % 2], hunt = this.players[(H.round + 1) % 2];
      run.role = 'runner'; hunt.role = 'hunter';
      for (const p of this.players) { if (p.veh) this.exitVehicle(p); this.clearHeat(p.heat, false); p.hp = 100; p.state = 'foot'; p.tagged = 0; p.bust = 0; }
      for (const v of this.vehicles) if (v.mission) { v.mission = false; v.gone = true; }
      for (const v of this.vehicles) if (v.ai && v.ai.kind === 'cop') v.gone = true;
      this.drones.length = 0;
      // start and extraction far apart
      const R = Math.random;
      let s = -1, e = -1;
      for (let k = 0; k < 200; k++) {
        const a = Math.floor(R() * NN * NN), b = Math.floor(R() * NN * NN);
        if (!C.adj[a].length || !C.adj[b].length) continue;
        const d = Math.hypot(C.nodeX(a) - C.nodeX(b), C.nodeZ(a) - C.nodeZ(b));
        if (d > 600 && d < 850) { s = a; e = b; break; }
      }
      if (s < 0) { s = C.nearestNode(300, 700); e = C.nearestNode(1000, 300); }
      const ed = C.adj[s][0], o = C.other(ed, s);
      const dx = (C.nodeX(o) - C.nodeX(s)) / 64, dz = (C.nodeZ(o) - C.nodeZ(s)) / 64;
      const rv = this.addVehicle(pick(['muscle', 'super', 'compact']), C.nodeX(s) + dx * 40 - dz * 2, C.nodeZ(s) + dz * 40 + dx * 2, Math.atan2(dx, dz));
      rv.mission = true;
      const hv = this.addVehicle('cruiser', C.nodeX(s) + dx * 10 - dz * 2, C.nodeZ(s) + dz * 10 + dx * 2, Math.atan2(dx, dz));
      hv.mission = true;
      for (const [p, v] of [[run, rv], [hunt, hv]]) { p.x = v.x; p.z = v.z; this.putIn(p, v); p.cam.snap = true; p.cam.yaw = v.yaw; }
      hv.siren = true; hv.engineOff = 4;
      H.ex = C.nodeX(e); H.ez = C.nodeZ(e); H.t = 150; H.state = 'play';
      this.setHeat(run, 3, 3); run.heat.lockHard = true;
      this.banner[run.i].show('RUN!', '#ff5a2a', 2.5, 100); this.banner[hunt.i].show('HUNT!', '#6af0ff', 2.5, 100);
      this.say(run, 'Reach the green extraction marker!', 4); this.say(hunt, 'Ram the runner until the TAG meter fills! (L1 kills their engine)', 4);
    },
    putIn(p, v) { v.driver = p; v.ai = null; p.veh = v; p.seat = 'd'; p.state = 'car'; },
    tag(p, amt) {
      if (!this.hr || this.hr.state !== 'play' || p.role !== 'runner') return;
      p.tagged = Math.min(100, p.tagged + amt);
      if (p.tagged >= 100) this.hrEnd(this.players.find((q) => q.role === 'hunter'), 'TAGGED!');
    },
    heatRunEvent(p, why) {
      if (!this.hr || this.hr.state !== 'play') return;
      if (p.role === 'runner') this.hrEnd(this.players.find((q) => q.role === 'hunter'), why === 'busted' ? 'DETAINED!' : 'RUNNER DOWN!');
    },
    heatRunRespawn(p) {
      if (!this.hr || p.role !== 'hunter') return;
      const v = this.addVehicle('cruiser', p.x, p.z, p.cam.yaw); v.mission = true; v.siren = true; this.putIn(p, v);
    },
    hrEnd(winner, why) {
      const H = this.hr;
      H.state = 'between'; H.wait = 3.5;
      H.wins[winner.i]++;
      for (const p of this.players) this.banner[p.i].show(why + '  ' + winner.name.toUpperCase() + ' WINS', winner.color, 3, 56);
      Sound.fanfare();
    },
    updateHeatRun(dt) {
      const H = this.hr;
      if (!H) return;
      if (H.state === 'between') {
        H.wait -= dt;
        if (H.wait <= 0) {
          H.round++;
          if (H.round >= 3 || Math.max(...H.wins) >= 2) {
            H.state = 'over';
            const w = H.wins[0] === H.wins[1] ? null : this.players[H.wins[0] > H.wins[1] ? 0 : 1];
            this.ended = true;
            this.env.over({ title: w ? w.name.toUpperCase() + ' WINS HEAT RUN' : 'HEAT RUN DRAW', color: w ? w.color : '#fff', lines: [`${this.players[0].name} ${H.wins[0]} — ${H.wins[1]} ${this.players[1].name}`, `Takedowns: ${this.players[0].stats.takedowns} / ${this.players[1].stats.takedowns}`, `Peak viewers: ${fmtK(this.players[0].clout.peak)} / ${fmtK(this.players[1].clout.peak)}`] });
          } else this.hrRound();
        }
        return;
      }
      if (H.state !== 'play') return;
      H.t -= dt;
      const run = this.players.find((p) => p.role === 'runner'), hunt = this.players.find((p) => p.role === 'hunter');
      if (Math.hypot(run.x - H.ex, run.z - H.ez) < 10) { this.hrEnd(run, 'EXTRACTED!'); return; }
      if (H.t <= 0) { this.hrEnd(hunt, 'TIME UP!'); return; }
      // on-foot tagging
      if (!run.veh && Math.hypot(run.x - hunt.x, run.z - hunt.z) < 3 && run.state !== 'respawn') this.tag(run, 70 * dt);
      // the hunter sees for HALO too
      if (Math.hypot(run.x - hunt.x, run.z - hunt.z) < 70 && this.city.los(hunt.x, 1.5, hunt.z, run.x, 1.5, run.z)) run.heat.seenNow = true;
    },
    // ---------- Clout Battle ----------
    startCloutBattle() {
      this.battle = { t: (parseInt(this.opts.length, 10) || 3) * 60 };
      const s = this.city.places.safehouse;
      this.players.forEach((p, i) => {
        const v = this.addVehicle(i ? 'muscle' : 'super', s.rx + (i ? 6 : -6), s.rz, s.yaw + Math.PI / 2);
        this.putIn(p, v); p.cam.snap = true; p.cam.yaw = v.yaw;
      });
      for (const p of this.players) { this.banner[p.i].show('CLOUT BATTLE', '#ff3fa4', 2.5, 72); this.say(p, 'Most viewers gained wins! Stunts, near misses, chases, explosions.', 5); }
    },
    updateBattle(dt) {
      const B = this.battle;
      if (!B || this.battleOver) return;
      B.t -= dt;
      if (B.t <= 0) {
        this.battleOver = true; this.ended = true;
        const [a, b] = this.players;
        const w = Math.abs(a.clout.total - b.clout.total) < 1 ? null : a.clout.total > b.clout.total ? a : b;
        this.env.over({ title: w ? w.name.toUpperCase() + ' WINS THE STREAM' : 'DEAD HEAT', color: w ? w.color : '#fff', lines: [`Viewers gained: ${fmtK(a.clout.total)} — ${fmtK(b.clout.total)}`, `Peak live: ${fmtK(a.clout.peak)} — ${fmtK(b.clout.peak)}`, `Near misses: ${a.stats.near} — ${b.stats.near}`, `Longest air: ${a.stats.maxAir.toFixed(1)}s — ${b.stats.maxAir.toFixed(1)}s`] });
      }
    },
  });

  // ------------------------------------------------------------------
  //  Quality levels (the adaptive governor walks these)
  // ------------------------------------------------------------------
  const QLV = [
    { s: 1.0, draw: 430, det: 170, dens: 1.0 },
    { s: 0.889, draw: 390, det: 150, dens: 1.0 },
    { s: 0.8, draw: 340, det: 130, dens: 0.9 },
    { s: 0.667, draw: 300, det: 115, dens: 0.85 },
    { s: 0.667, draw: 240, det: 95, dens: 0.7 },
    { s: 0.667, draw: 190, det: 75, dens: 0.55 },
  ];
  const SKY = {
    day: { zen: [0.22, 0.48, 0.86], hor: [0.74, 0.86, 0.95], sun: [1.0, 0.93, 0.8], amb: [0.52, 0.57, 0.68], gnd: [0.34, 0.31, 0.27], ref: [0.58, 0.72, 0.88] },
    dusk: { zen: [0.2, 0.24, 0.52], hor: [1.0, 0.58, 0.36], sun: [1.0, 0.6, 0.36], amb: [0.44, 0.37, 0.46], gnd: [0.26, 0.18, 0.17], ref: [0.95, 0.58, 0.42] },
    night: { zen: [0.02, 0.03, 0.1], hor: [0.11, 0.1, 0.24], sun: [0.2, 0.24, 0.4], amb: [0.16, 0.17, 0.3], gnd: [0.07, 0.06, 0.08], ref: [0.18, 0.17, 0.34] },
  };
  const mix3 = (o, a, b, t) => { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; };
  const STATIONS = [
    { name: 'PULSE 104.1', tag: 'synthwave all night', song: { bpm: 108, tracks: [
      { wave: 'square', vol: 0.045, notes: 'A4 - - C5 - - E5 - D5 - C5 - A4 - - - G4 - - B4 - - D5 - C5 - B4 - G4 - - - F4 - - A4 - - C5 - B4 - A4 - F4 - - - E4 - - G#4 - - B4 - C5 - B4 - G#4 - - -' },
      { wave: 'triangle', vol: 0.15, notes: 'A2 A2 A3 A2 A2 A2 A3 A2 G2 G2 G3 G2 G2 G2 G3 G2 F2 F2 F3 F2 F2 F2 F3 F2 E2 E2 E3 E2 E2 E2 E3 E2' },
      { wave: 'sawtooth', vol: 0.02, notes: 'A3 - - - - - - - G3 - - - - - - - F3 - - - - - - - E3 - - - - - - -' },
      { wave: 'drum', vol: 0.1, notes: 'k . h . s . h . k k h . s . h h' }] } },
    { name: 'SALTLINE SURF 88.7', tag: 'reverb and sunburn', song: { bpm: 158, tracks: [
      { wave: 'square', vol: 0.045, notes: 'E5 E5 D5 E5 . B4 . G4 A4 - B4 - . . . . E5 E5 D5 E5 . G5 . E5 D5 - B4 - . . . . A4 A4 G4 A4 . E5 . C5 B4 - G4 - . . . . B4 B4 A4 B4 . D5 . B4 E5 - - - . . . .' },
      { wave: 'triangle', vol: 0.15, notes: 'E2 . E3 . B2 . E3 . E2 . E3 . B2 . D3 . A2 . A3 . E3 . A3 . B2 . B3 . F#3 . B3 .' },
      { wave: 'drum', vol: 0.1, notes: 'k h s h k k s h' }] } },
    { name: 'IRONYARD BEATS', tag: 'heavy bass, heavy lifting', song: { bpm: 88, tracks: [
      { wave: 'square', vol: 0.05, notes: 'C2 - - . C2 . Eb2 - . G1 - - Bb1 - C2 .' },
      { wave: 'triangle', vol: 0.09, notes: '. . G4 . . Bb4 . . C5 . . Bb4 G4 . . . . . Eb4 . . F4 . . G4 . . . . . . .' },
      { wave: 'drum', vol: 0.13, notes: 'k . . h s . k h . k k h s . h h' }] } },
    { name: 'HALO CALM FM', tag: 'a message from Silas Crane', song: { bpm: 96, tracks: [
      { wave: 'sine', vol: 0.07, notes: 'C5 - E5 - G5 - E5 - F5 - A5 - G5 - - - E5 - G5 - C6 - G5 - F5 - D5 - C5 - - -' },
      { wave: 'triangle', vol: 0.12, notes: 'C3 . G2 . F2 . G2 . A2 . E2 . F2 . G2 .' },
      { wave: 'drum', vol: 0.05, notes: 'h . h . h . h .' }] } },
    { name: 'RADIO OFF', tag: '', song: null },
  ];

  Object.assign(Game.prototype, {
    initGL() {
      const R = this.R, G = buildMeshGeos();
      for (const k in VT) { const g = new Geo(16); const T = VT[k]; g.flat(-T.W / 2 - 0.25, -T.L / 2 - 0.2, T.W / 2 + 0.25, T.L / 2 + 0.2, 0, 0, MAT.EMA); G['sh_' + k] = g; }
      this.meshes = {};
      for (const k in G) this.meshes[k] = R.mesh(G[k]);
      // the sea and distant hills
      const w = new Geo(16); w.flat(-4000, -4000, WORLD + 4000, WORLD + 4000, WATER_Y, 0x1f6a8a, MAT.WATER); this.waterMesh = R.mesh(w);
      const hill = new Geo(1024), Rr = seeded(99);
      for (let i = 0; i < 40; i++) {
        const a0 = i / 40 * TAU, a1 = (i + 1) / 40 * TAU, r = 2600, h0 = 60 + Rr() * 180, cx = WORLD / 2, cz = WORLD / 2;
        const col = mixc(0x4a6a7a, 0x6a8a8a, Rr());
        hill.quad(cx + Math.sin(a0) * r, -2, cz + Math.cos(a0) * r, cx + Math.sin(a1) * r, -2, cz + Math.cos(a1) * r, cx + Math.sin((a0 + a1) / 2) * (r + 300), h0, cz + Math.cos((a0 + a1) / 2) * (r + 300), cx + Math.sin(a0) * (r + 280), h0 * 0.6, cz + Math.cos(a0) * (r + 280), -Math.sin(a0), 0.3, -Math.cos(a0), col, 0);
      }
      this.hillMesh = R.mesh(hill);
      this.chunks = new Array(NCH * NCH).fill(null);
      this.instRanges = {};
      this.visList = []; this.envU = { zen: new Float32Array(3), hor: new Float32Array(3), fog: new Float32Array(3), sun: new Float32Array(3), sunDisk: new Float32Array(3), sunCol: new Float32Array(3), amb: new Float32Array(3), gnd: new Float32Array(3), skyRef: new Float32Array(3), night: 0, cloud: 0, wet: 0, time: 0, fogStart: 100, fogEnd: 400 };
    },
    buildChunkGL(k) {
      const kx = k % NCH, kz = Math.floor(k / NCH);
      const t0 = performance.now();
      const g = this.city.buildChunk(kx, kz);
      const R = this.R;
      const ch = { main: R.mesh(g.main), det: R.mesh(g.det), glow: R.mesh(g.glow), cx: kx * CHW + CHW / 2, cz: kz * CHW + CHW / 2 };
      const b = ch.main ? ch.main.bounds : [kx * CHW, -3, kz * CHW, kx * CHW + CHW, 10, kz * CHW + CHW];
      if (ch.det) { for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], ch.det.bounds[i]); b[i + 3] = Math.max(b[i + 3], ch.det.bounds[i + 3]); } }
      ch.b = b;
      this.chunks[k] = ch;
      this.buildMs = (this.buildMs || 0) + performance.now() - t0;
      return ch;
    },
    restoreGL() {
      // the GL context came back: everything on the GPU is gone, rebuild
      this.R.restored = false;
      this.R.buffers = []; this.R.progs = [];
      if (!this.R.init()) { this.glFail = true; return; }
      this.initGL();
    },

    // ---------- main update ----------
    update(dt) {
      if (this.glFail) return;
      const t0 = performance.now();
      this.t += dt; this.frame++;
      if (this.cycle) this.clock = (this.clock + dt / 45) % 24;
      if (this.weather === 'Changing') { this.weatherT -= dt; if (this.weatherT <= 0) { this.weatherT = 70 + Math.random() * 120; this.rainTarget = this.rainTarget > 0.5 ? 0 : 1; } }
      this.rain = approach(this.rain, this.rainTarget, dt / 8);
      for (const [, L] of this.city.lights) L.t = (L.t + dt) % 18;
      if (this.timers) { for (const tm of this.timers) { tm.t -= dt; if (tm.t <= 0 && !tm.done) { tm.done = true; tm.f(); } } this.timers = this.timers.filter((t) => !t.done); }
      if (this.phoneMsg) { this.phoneMsg.t -= dt; if (this.phoneMsg.t <= 0) this.phoneMsg = null; }
      for (const p of this.players) this.stepPlayer(p, dt);
      for (const v of this.vehicles) if (v.driver && v.driver.ai) this.aiDrive(v, dt); else if (v.ai && v.ai.kind === 'parked') this.aiDrive(v, dt); else if (!v.driver) { v.inp.gas = 0; v.inp.brake = v.spd > 0.5 ? 0.3 : 1; v.inp.steer = 0; v.inp.nitro = false; }
      for (const v of this.vehicles) {
        if (v.ai && v.ai.kind === 'parked' && v.spd < 0.1 && !v.driver) continue;
        this.stepVehicle(v, dt);
        this.collideWorld(v);
        if (v.dead) { v.wreckT -= dt; }
      }
      this.gridBuild();
      this.collideVehicles();
      for (const p of this.peds) this.stepPed(p, dt);
      this.pedsVsCars();
      this.playersVsCars();
      this.policeVision();
      this.updateHeat(dt);
      this.managePolice(dt);
      this.stepDrones(dt);
      this.stepGunship(dt);
      this.stepRoadblocks(dt);
      this.stepProjectiles(dt);
      this.stepPickups(dt);
      this.stepDebris(dt);
      this.fx.update(dt);
      for (const tr of this.tracers) tr.t -= dt;
      if (this.tracers.length) this.tracers = this.tracers.filter((t) => t.t > 0);
      for (const m of this.marks) m.t -= dt;
      if (this.marks.length) this.marks = this.marks.filter((m) => m.t > 0);
      for (const p of this.players) { this.updateClout(p, dt); this.updateCam(p, dt); this.shake[p.i].update(dt); this.banner[p.i].update(dt); if (p.hitFlash > 0) p.hitFlash -= dt; if (p.hackFlash > 0) p.hackFlash -= dt; }
      if (this.sharedHeat && this.n2) { /* one heat object shared */ }
      this.updateJob(dt);
      this.updateActivity(dt);
      this.markerCheck(dt);
      this.updateHeatRun(dt);
      this.updateBattle(dt);
      this.spawnT -= dt;
      if (this.spawnT <= 0) { this.spawnT = 0.5; this.manageSpawns(); }
      if (this.frame % 3 === 0) this.updateAudio();
      if (this.frame % 600 === 0 && this.story) this.writeSave();
      this.debugInfo.upd = this.debugInfo.upd * 0.95 + (performance.now() - t0) * 0.05;
    },
    playersVsCars() {
      for (const p of this.players) {
        if (p.veh || p.state === 'respawn') continue;
        for (const v of this.near(p.x, p.z, 6, this.tmpA)) {
          if (Math.abs(v.y - p.y) > 1.6) continue;
          const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dx = p.x - v.x, dz = p.z - v.z;
          const al = dx * fx + dz * fz, lat = dx * fz - dz * fx;
          if (Math.abs(al) > v.T.L / 2 + 0.35 || Math.abs(lat) > v.T.W / 2 + 0.35) continue;
          if (v.spd > 6 && p.invuln <= 0 && p.state === 'foot') {
            this.hurt(p, Math.min(60, v.spd * 1.4));
            this.knockPlayer(p, v.vx * 0.7, 5 + v.spd * 0.15, v.vz * 0.7);
            if (v.driver && v.driver.cam && this.mode === 'Heat Run' && v.driver.role === 'hunter') this.tag(p, 60);
          } else {
            const push = v.T.W / 2 + 0.36 - Math.abs(lat);
            p.x += fz * Math.sign(lat || 1) * push; p.z -= fx * Math.sign(lat || 1) * push;
          }
        }
      }
    },
    stepDebris(dt) {
      for (const d of this.debris) {
        d.t -= dt; d.vy -= 20 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.pitch += d.sp * dt; d.roll += d.sp * 0.6 * dt;
        if (d.y < 0.1) { d.y = 0.1; d.vy *= -0.3; d.vx *= 0.6; d.vz *= 0.6; d.sp *= 0.6; }
      }
      if (this.debris.length) this.debris = this.debris.filter((d) => d.t > 0);
      // takeoff from ramps (for stunt jump spots)
      for (const p of this.players) {
        const v = p.veh;
        if (!v || p.seat !== 'd') continue;
        const k = this.city.T(Math.floor(v.x / TS), Math.floor(v.z / TS));
        if (v.ground && k >= 0 && this.city.rampAt[k] >= 0) { v.lastRamp = this.city.rampAt[k]; v.lastRampT = this.t; }
        if (!v.ground && v.airT < 0.05) v.rampId = this.t - (v.lastRampT || -9) < 0.4 ? v.lastRamp : -1;
      }
    },

    // ---------- cameras ----------
    updateCam(p, dt) {
      const cam = p.cam, C = this.city;
      let tx, ty, tz, want, dist, pitch0, fov, follow;
      const v = p.veh;
      if (v) {
        tx = v.x; ty = v.y + 1.5 + v.T.L * 0.05; tz = v.z;
        const sp = v.spd;
        want = sp > 4 && v.vf > 0 ? Math.atan2(v.vx, v.vz) : v.yaw;
        if (v.vf < -2) want = v.yaw;
        dist = 6.6 + v.T.L * 0.35 + Math.min(sp, 55) * 0.045;
        pitch0 = 0.22; fov = 1.08 + Math.min(sp, 60) * 0.0055 + (v.nitroOn ? 0.08 : 0);
        follow = 3.5;
      } else {
        tx = p.x; ty = p.y + 1.6; tz = p.z;
        want = p.yaw; dist = p.aim ? 3.0 : 5.4; pitch0 = p.aim ? 0.12 : 0.24; fov = p.aim ? 0.9 : 1.08;
        follow = Math.hypot(p.vx, p.vz) > 1 ? 1.6 : 0;
      }
      if (cam.snap) { cam.yaw = want; cam.pitch = pitch0; }
      if (cam.orbitT > 1.0 && !(p.aim && !v)) {
        cam.yaw += angDiff(cam.yaw, want) * Math.min(1, dt * follow);
        if (cam.orbitT > 1.5) cam.pitch = approach(cam.pitch, pitch0, dt * 0.6);
      }
      cam.fov = cam.snap ? fov : cam.fov + (fov - cam.fov) * Math.min(1, dt * 3);
      const cp = Math.cos(cam.pitch), sp2 = Math.sin(cam.pitch), fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
      if (p.aim && !v) { tx += -fz * 0.75; tz += fx * 0.75; }
      // pull in to avoid walls
      let d = dist;
      for (let s = 1; s <= dist; s += 0.5) {
        const x = tx - fx * s * cp, y = ty + s * sp2, z = tz - fz * s * cp;
        const k = C.T(Math.floor(x / TS), Math.floor(z / TS));
        if (k >= 0 && C.bh[k] > y - 0.3) { d = Math.max(1.4, s - 0.7); break; }
      }
      let ex = tx - fx * d * cp, ey = ty + d * sp2, ez = tz - fz * d * cp;
      if (C.coveredAt(tx, tz)) ey = Math.min(ey, 6.2);
      const g = C.groundH(ex, ez);
      ey = Math.max(ey, Math.max(g, WATER_Y) + 0.6);
      const k = cam.snap ? 1 : 1 - Math.exp(-dt * 14);
      cam.x += (ex - cam.x) * k; cam.y += (ey - cam.y) * k; cam.z += (ez - cam.z) * k;
      cam.tx = tx; cam.ty = ty; cam.tz = tz;
      cam.snap = false;
    },
    camMatrices(p, aspect) {
      const cam = p.cam, sh = this.shake[p.i];
      const ex = cam.x + sh.x * 0.04, ey = cam.y + sh.y * 0.04, ez = cam.z;
      M4.lookAt(cam.view, ex, ey, ez, cam.tx, cam.ty, cam.tz);
      const far = this.drawDist() + 60;
      M4.persp(cam.proj, cam.fov * (aspect > 2.2 ? 0.74 : aspect < 1.2 ? 1.12 : 1), aspect, 0.4, far);
      M4.mul(cam.vp, cam.proj, cam.view);
      frustum(cam.planes, cam.vp);
      cam.aspect = aspect;
      let fx = cam.tx - ex, fy = cam.ty - ey, fz = cam.tz - ez; const l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
      cam.fwd[0] = fx; cam.fwd[1] = fy; cam.fwd[2] = fz;
      let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      cam.right[0] = -rx; cam.right[1] = 0; cam.right[2] = -rz;
      // up = right x fwd
      cam.up[0] = cam.right[1] * fz - cam.right[2] * fy; cam.up[1] = cam.right[2] * fx - cam.right[0] * fz; cam.up[2] = cam.right[0] * fy - cam.right[1] * fx;
      cam.ex = ex; cam.ey = ey; cam.ez = ez;
      // headlight pool for the player's car at night
      const v = p.veh;
      if (v && this.envU.night > 0.25 && !v.dead) {
        const vf = Math.sin(v.yaw), vz = Math.cos(v.yaw);
        cam.hl[0] = v.x + vf * v.T.L * 0.5; cam.hl[1] = v.z + vz * v.T.L * 0.5; cam.hl[2] = 0; cam.hl[3] = this.envU.night * 0.55;
        cam.hlDir[0] = vf; cam.hlDir[1] = vz;
      } else cam.hl[3] = 0;
    },
    computeEnv() {
      const E = this.envU, h = this.clock;
      const a = (h - 6) / 12 * Math.PI, el = Math.sin(a);
      const day = smooth(clamp((el + 0.08) / 0.38, 0, 1));
      const dusk = clamp(1 - Math.abs(el - 0.05) / 0.28, 0, 1);
      const night = 1 - smooth(clamp((el + 0.2) / 0.28, 0, 1));
      const tmp = this.tmp3 || (this.tmp3 = [0, 0, 0]);
      for (const k of ['zen', 'hor', 'sun', 'amb', 'gnd', 'ref']) {
        mix3(tmp, SKY.night[k], SKY.day[k], day);
        mix3(tmp, tmp, SKY.dusk[k], dusk * 0.8);
        const out = k === 'sun' ? E.sunCol : k === 'ref' ? E.skyRef : E[k];
        out[0] = tmp[0]; out[1] = tmp[1]; out[2] = tmp[2];
      }
      const rn = this.rain;
      if (rn > 0) {
        const grey = 0.32 + day * 0.32;
        for (const o of [E.zen, E.hor]) { const m = (o[0] + o[1] + o[2]) / 3; for (let i = 0; i < 3; i++) o[i] = lerp(o[i], grey * (i === 2 ? 1.08 : 1) * (o === E.zen ? 0.85 : 1) + m * 0.1, rn * 0.75); }
        for (let i = 0; i < 3; i++) { E.sunCol[i] *= 1 - rn * 0.65; E.amb[i] *= 1 + rn * 0.1; }
      }
      E.fog.set(E.hor);
      // sun / moon direction
      let sx = Math.cos(a) * 0.75, sy = el, sz = 0.45;
      if (el < -0.05) { sx = -Math.cos(a) * 0.6; sy = 0.55; sz = -0.4; }
      const l = Math.hypot(sx, Math.max(sy, 0.08), sz);
      E.sun[0] = sx / l; E.sun[1] = Math.max(sy, 0.08) / l; E.sun[2] = sz / l;
      const sd = el > -0.05 ? 1 - rn * 0.8 : 0.25;
      E.sunDisk[0] = E.sunCol[0] * sd; E.sunDisk[1] = E.sunCol[1] * sd; E.sunDisk[2] = E.sunCol[2] * sd * (el > -0.05 ? 1 : 1.4);
      E.night = night; E.cloud = clamp(0.25 + rn * 0.75, 0, 1); E.wet = rn; E.time = this.t;
      const dd = this.drawDist();
      E.fogEnd = dd; E.fogStart = dd * (0.42 - rn * 0.15);
      return E;
    },

    // ---------- drawing ----------
    draw(g) {
      if (this.glFail) { this.drawNoGL(g); return; }
      const R = this.R;
      if (R.lost) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); text(g, 'Restoring graphics...', W / 2, H / 2, 32, '#fff', 'center'); return; }
      if (R.restored) { this.restoreGL(); if (this.glFail) return; }
      const now = performance.now();
      this.govern(now);
      const t0 = now;
      const Q = QLV[this.governor.lvl];
      const rw = Math.round(960 * Q.s), rh = Math.round(540 * Q.s);
      R.resize(rw, rh);
      const E = this.computeEnv();
      this.buildMs = 0;
      const views = this.views(rw, rh);
      for (const vw of views) this.camMatrices(vw.p, vw.w / vw.h);
      this.fillInstances(E);
      const t1 = performance.now();
      R.beginFrame();
      R.uploadInstances(this.instFloats);
      for (const vw of views) this.renderView(vw, E);
      const t2 = performance.now();
      // the hub shows the GL canvas itself under the HUD layer when it can
      if (this.env.showLayer) { if (this.layered !== R.cv) { this.env.showLayer(R.cv); this.layered = R.cv; } }
      else { g.imageSmoothingEnabled = true; g.drawImage(R.cv, 0, 0, W, H); }
      const t3 = performance.now();
      for (const vw of views) this.drawHUD(g, vw);
      const t4 = performance.now(), D = this.debugInfo, k = 0.05;
      D.fill = (D.fill || 0) * (1 - k) + (t1 - t0) * k; D.gl = (D.gl || 0) * (1 - k) + (t2 - t1) * k; D.blit = (D.blit || 0) * (1 - k) + (t3 - t2) * k; D.hud = (D.hud || 0) * (1 - k) + (t4 - t3) * k;
      D.drw = D.drw * (1 - k) + (t4 - t0) * k;
      if (this.n2) { g.fillStyle = '#0b0b14'; if (this.splitLR()) g.fillRect(W / 2 - 2, 0, 4, H); else g.fillRect(0, H / 2 - 2, W, 4); }
      if (DEBUG) this.drawDebug(g);
      if (this.buildMs > 6) this.governor.skip = 2;
    },
    splitLR() { return this.opts.split === 'Left / right'; },
    views(rw, rh) {
      const V = this.viewsArr || (this.viewsArr = [{}, {}]);
      if (!this.n2) { Object.assign(V[0], { p: this.players[0], gx: 0, gy: 0, gw: rw, gh: rh, x: 0, y: 0, w: W, h: H, s: 1 }); V.length = 1; return V; }
      V.length = 2;
      const lr = this.splitLR();
      for (let i = 0; i < 2; i++) {
        if (lr) Object.assign(V[i], { p: this.players[i], gx: i * (rw >> 1), gy: 0, gw: rw >> 1, gh: rh, x: i * W / 2, y: 0, w: W / 2, h: H, s: 0.72 });
        else Object.assign(V[i], { p: this.players[i], gx: 0, gy: i ? 0 : rh - (rh >> 1), gw: rw, gh: rh >> 1, x: 0, y: i * H / 2, w: W, h: H / 2, s: 0.72 });
      }
      return V;
    },
    renderView(vw, E) {
      const R = this.R, gl = R.gl, cam = vw.p.cam;
      R.beginView(vw.gx, vw.gy, vw.gw, vw.gh, { fwd: cam.fwd, right: cam.right, up: cam.up, fov: cam.fov, aspect: cam.aspect, vp: cam.vp, x: cam.ex, y: cam.ey, z: cam.ez, hl: cam.hl, hlDir: cam.hlDir }, E);
      // chunks, near to far
      const dd = this.drawDist(), det = this.detDist();
      const vis = this.visList; vis.length = 0;
      let built = 0;
      for (let k = 0; k < NCH * NCH; k++) {
        const cx = (k % NCH) * CHW + CHW / 2, cz = Math.floor(k / NCH) * CHW + CHW / 2;
        const d = Math.hypot(cx - cam.ex, cz - cam.ez) - CHW * 0.7;
        if (d > dd) continue;
        let ch = this.chunks[k];
        if (!ch) {
          if (built >= (d < 120 || this.frame < 3 ? 6 : 1)) continue;
          ch = this.buildChunkGL(k); built++;
        }
        const b = ch.b;
        if (!boxVisible(cam.planes, b[0], b[1], b[2], b[3], b[4], b[5])) continue;
        ch.d = d; vis.push(ch);
      }
      vis.sort((a, b) => a.d - b.d);
      for (const ch of vis) { if (ch.main) R.drawStatic(ch.main); if (ch.det && ch.d < det) R.drawStatic(ch.det); }
      // instanced opaque things
      const I = this.instRanges, M = this.meshes;
      for (const name in I) { const r = I[name]; if (!r.blend && r.n) R.drawInstanced(M[r.mesh], r.start, r.n); }
      R.drawStatic(this.waterMesh);
      // distant hills with their own fog
      gl.uniform2f(R.U.u_fogR, 1800, 6000);
      R.drawStatic(this.hillMesh);
      gl.uniform2f(R.U.u_fogR, E.fogStart, E.fogEnd);
      // night glow (additive)
      if (E.night > 0.05) {
        R.additive(true);
        for (const ch of vis) if (ch.glow && ch.d < det + (this.n2 ? 0 : 40)) R.drawStatic(ch.glow);
        R.additive(false);
      }
      // transparent instanced
      R.blend(true);
      for (const name in I) { const r = I[name]; if (r.blend && r.n) R.drawInstanced(M[r.mesh], r.start, r.n); }
      R.blend(false);
    },
    // fill the instance buffer once per frame (shared by both views)
    fillInstances(E) {
      const D = this.R.instData, cap = this.R.instCap, I = this.instRanges;
      for (const k in I) I[k].n = 0;
      let n = 0, cur = null;
      const begin = (name, mesh, blend) => { cur = I[name] || (I[name] = { start: 0, n: 0, mesh, blend }); cur.start = n; cur.n = 0; cur.mesh = mesh; };
      const push = (x, y, z, yaw, b0, b1, b2, b3, c0, c1, c2, c3, d0, d1, d2, d3) => {
        if (n >= cap) return;
        const o = n * 16;
        D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = yaw; D[o + 4] = b0; D[o + 5] = b1; D[o + 6] = b2; D[o + 7] = b3;
        D[o + 8] = c0; D[o + 9] = c1; D[o + 10] = c2; D[o + 11] = c3; D[o + 12] = d0; D[o + 13] = d1; D[o + 14] = d2; D[o + 15] = d3;
        n++; cur.n++;
      };
      const dd = this.drawDist() + 20, det = this.detDist() + 20;
      const cams = this.players.map((p) => p.cam);
      const inR = (x, z, r) => { for (const c of cams) { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < r * r) return true; } return false; };
      const night = E.night;
      // vehicles by type
      for (const type in VT) {
        begin('v_' + type, type, false);
        for (const v of this.vehicles) {
          if (v.type !== type || !inR(v.x, v.z, dd)) continue;
          const cop = v.T.cop;
          push(v.x, v.y, v.z, v.yaw, -v.pitch, v.roll, 0, 0,
            cop ? 1 : v.rgb[0], cop ? 0.15 : v.rgb[1], cop ? 0.1 : v.rgb[2], 1,
            cop ? 0.15 : 1, cop ? 0.45 : 1, cop ? 1 : 1, cop ? (v.siren && !v.dead ? 1 : 0) : v.brakeLight);
        }
      }
      begin('rider', 'rider', false);
      for (const v of this.vehicles) {
        if (!v.T.bike || !v.driver || !inR(v.x, v.z, dd)) continue;
        const p = v.driver.cam ? v.driver : null;
        const c = p ? hex3(p.char === 'juno' ? 0xff6a2a : 0x8a4ad8) : [0.3, 0.3, 0.35];
        push(v.x, v.y, v.z, v.yaw, -v.pitch, v.roll, 0, 0, c[0], c[1], c[2], 1, 0.15, 0.15, 0.18, 0);
      }
      // people
      for (const mesh of ['ped0', 'ped1', 'ped2', 'cop']) {
        begin('p_' + mesh, mesh, false);
        for (const p of this.peds) {
          if (p.mesh !== mesh || !inR(p.x, p.z, det + 40)) continue;
          push(p.x, p.y, p.z, p.yaw, p.state === 'dizzy' ? 0 : p.pitch, 0, p.phase, p.amp || 0, p.shirt[0], p.shirt[1], p.shirt[2], p.fade, p.pants[0], p.pants[1], p.pants[2], 0);
        }
      }
      for (const ch of ['juno', 'kit']) {
        begin('pl_' + ch, ch, false);
        for (const p of this.players) {
          if (p.char !== ch || p.veh || p.state === 'respawn') continue;
          const punch = p.punchAnim > 0;
          if (punch) p.punchAnim -= 1 / 60;
          const c = ch === 'juno' ? [1, 0.42, 0.16] : [0.54, 0.29, 0.85], d = ch === 'juno' ? [0.16, 0.16, 0.22] : [0.16, 0.22, 0.3];
          push(p.x, p.y, p.z, p.yaw, p.pitch || 0, 0, punch ? 1.57 : p.phase, punch ? 1.6 : p.anim, c[0], c[1], c[2], 1, d[0], d[1], d[2], 0);
        }
      }
      // street props (+ flying debris of the same kind)
      const C = this.city;
      const ks = this.chunkTmp || (this.chunkTmp = []); ks.length = 0;
      for (let k = 0; k < NCH * NCH; k++) { const cx = (k % NCH) * CHW + CHW / 2, cz = Math.floor(k / NCH) * CHW + CHW / 2; if (inR(cx, cz, det + CHW * 0.75)) ks.push(k); }
      for (let kind = 0; kind < PROP_MESH.length; kind++) {
        const mesh = PROP_MESH[kind];
        begin('pr_' + mesh, mesh, false);
        if (!this.cpk) this.cpk = C.chunkProps.map((L) => { const o = PROP_MESH.map(() => []); for (const i of L) o[C.props[i].kind].push(C.props[i]); return o; });
        for (const k of ks) for (const pr of this.cpk[k][kind]) {
          if (!pr.alive || !inR(pr.x, pr.z, det)) continue;
          if (kind === P_LIGHT) {
            const L = C.lights.get(pr.node), t = L ? (L.t + L.flip) % 18 : 0;
            const ns = t < 7 ? [0.2, 1, 0.4] : t < 9 ? [1, 0.8, 0.1] : [1, 0.12, 0.08];
            const ew = t >= 9 && t < 16 ? [0.2, 1, 0.4] : t >= 16 ? [1, 0.8, 0.1] : [1, 0.12, 0.08];
            push(pr.x, 0.12, pr.z, 0, 0, 0, 0, 0, ns[0], ns[1], ns[2], 1, ew[0], ew[1], ew[2], 0);
          } else push(pr.x, 0.12, pr.z, pr.yaw, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0);
        }
        for (const d of this.debris) if (d.mesh === mesh) push(d.x, d.y, d.z, d.yaw, d.pitch, d.roll, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0);
        if (kind === P_BARRIER) for (const rb of this.roadblocks) { const fx = Math.sin(rb.yaw), fz = Math.cos(rb.yaw); push(rb.x - fx * 4, 0.05, rb.z - fz * 4, rb.yaw + Math.PI / 2, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0); }
      }
      begin('spikes', 'spikes', false);
      for (const rb of this.roadblocks) if (rb.spikes) push(rb.x, 0.02, rb.z, rb.yaw + Math.PI / 2, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0);
      // air units
      begin('drone', 'drone', false);
      for (const d of this.drones) push(d.x, d.y, d.z, d.yaw, 0, Math.sin(d.t * 2) * 0.08, 0, 0, d.blind > 0 ? 0.3 : 1, d.blind > 0 ? 0.3 : 0.15, d.blind > 0 ? 1 : 0.1, 1.6, 0.2, 0.5, 1, d.blind > 0 ? 0 : 1);
      begin('gunship', 'gunship', false);
      if (this.gunship) { const gs = this.gunship; push(gs.x, gs.y, gs.z, gs.yaw, 0.12, gs.roll, 0, 0, 1, 0.15, 0.1, 1.5, 0.2, 0.4, 1, 1); }
      begin('ferris', 'ferris', false);
      { const pz = C.piers[1].z; if (inR(14, pz, dd + 60)) push(14, 0.3, pz, Math.PI / 2, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0); }
      // pickups & mission props
      const pkMesh = { smg: 'crate', shotgun: 'crate', sticky: 'crate', emp: 'crate', heal: 'heal', cash: 'cash', shard: 'shard', pkg: 'pkg', core: 'shard' };
      const pkCol = { smg: [1, 0.82, 0.25], shotgun: [1, 0.55, 0.2], sticky: [1, 0.25, 0.65], emp: [0.5, 0.7, 1], shard: [0.3, 1, 0.9], pkg: [1, 0.85, 0.3], core: [1, 0.3, 0.8] };
      for (const m of ['crate', 'heal', 'cash', 'shard', 'pkg']) {
        begin('pk_' + m, m, false);
        for (const pk of this.pickups) {
          if (pkMesh[pk.kind] !== m || !inR(pk.x, pk.z, det)) continue;
          const c = pkCol[pk.kind] || [1, 1, 1];
          push(pk.x, pk.y + Math.sin(pk.t * 3) * 0.15, pk.z, pk.t * 1.5, 0, 0, 0, 0, c[0], c[1], c[2], pk.kind === 'core' ? 1.6 : 1, 1, 1, 1, 0);
        }
      }
      begin('relay', 'relay', false);
      if (this.job && this.job.hackables) for (const hk of this.job.hackables) push(hk.x, 0.12, hk.z, 0, 0, 0, 0, 0, hk.done ? 0.3 : 0.3, hk.done ? 1 : 0.9, hk.done ? 0.4 : 1, 1, 1, 1, 1, 0);
      begin('proj', 'proj', false);
      for (const pr of this.projectiles) if (pr.kind !== 'rocket') { const bl = pr.kind === 'sticky' ? (Math.sin(pr.t * 20) > 0 ? 1 : 0.3) : 1; push(pr.x, pr.y, pr.z, 0, this.t * 5, 0, 0, 0, pr.kind === 'sticky' ? bl : 0.4, pr.kind === 'sticky' ? 0.2 * bl : 0.8, pr.kind === 'sticky' ? 0.5 * bl : 1, 1.2, 1, 1, 1, 0); }
      begin('rocket', 'rocket', false);
      for (const pr of this.projectiles) if (pr.kind === 'rocket') push(pr.x, pr.y, pr.z, Math.atan2(pr.vx, pr.vz), Math.atan2(-pr.vy, Math.hypot(pr.vx, pr.vz)), 0, 0, 0, 1, 0.6, 0.2, 1, 1, 1, 1, 0);
      // particles: opaque chips and sparks
      const F = this.fx;
      begin('chip', 'chip', false);
      for (let i = 0; i < F.count; i++) if (F.kind[i] >= 2 && inR(F.x[i], F.z[i], det)) push(F.x[i], F.y[i], F.z[i], F.rot[i], F.rot[i] * 0.7, 0, 0, 0, F.r[i], F.g[i], F.b[i], F.size[i], 1, 1, 1, 0);
      begin('spark', 'proj', false);
      for (let i = 0; i < F.count; i++) if (F.kind[i] === 3 && inR(F.x[i], F.z[i], det)) push(F.x[i], F.y[i], F.z[i], 0, 0, 0, 0, 0, F.r[i], F.g[i], F.b[i], F.size[i] * 3 * F.life[i] / F.max[i], 1, 1, 1, 0);
      // ---- transparent ----
      begin('sh_ped', 'blob', true);
      for (const p of this.peds) if (inR(p.x, p.z, det)) push(p.x, Math.max(0.15, C.groundH(p.x, p.z) + 0.04), p.z, 0, 0, 0, 0.35 * p.fade, 0, 0, 0, 0, 0.55, 0, 0, 0, 0);
      for (const p of this.players) if (!p.veh && p.state !== 'respawn') push(p.x, Math.max(0.15, C.groundH(p.x, p.z) + 0.04), p.z, 0, 0, 0, 0.4, 0, 0, 0, 0, 0.6, 0, 0, 0, 0);
      for (const type in VT) {
        begin('sh_' + type, 'sh_' + type, true);
        for (const v of this.vehicles) {
          if (v.type !== type || !inR(v.x, v.z, det + 40)) continue;
          const g = C.groundH(v.x, v.z);
          if (g < -1 && !v.T.hover) continue;
          const gy = Math.max(g, WATER_Y) + 0.05, a = 0.42 * clamp(1 - (v.y - gy) / 10, 0, 1);
          push(v.x, gy, v.z, v.yaw, 0, 0, a, 0, 0, 0, 0, 1, 0, 0, 0, 0);
        }
      }
      const marks = this.collectMarkers();
      begin('marker', 'marker', true);
      for (const m of marks) if (inR(m.x, m.z, dd)) push(m.x, Math.max(0, C.groundH(m.x, m.z)), m.z, 0, 0, 0, m.kind === 'cp2' ? 0.15 : 0.32, 0, m.col[0], m.col[1], m.col[2], m.r, 1, 1, 1, 0);
      begin('ring', 'ring', true);
      for (const m of this.marks) push(m.x, Math.max(0.2, C.groundH(m.x, m.z) + 0.2), m.z, 0, 0, 0, 0.5 + 0.5 * Math.sin(this.t * 20), 0, 1, 0.15, 0.1, 7 * (0.4 + 0.6 * m.t / m.max), 1, 1, 1, 0);
      if (this.activity && this.activity.kind === 'race') { const cp = this.activity.cps[this.activity.cp]; if (cp) push(cp.x, 0.3, cp.z, 0, 0, 0, 0.7, 0, 1, 0.85, 0.2, 12, 1, 1, 1, 0); }
      begin('chev', 'chevron', true);
      for (const m of marks) if (m.kind !== 'cp2' && inR(m.x, m.z, dd)) push(m.x, Math.max(0, C.groundH(m.x, m.z)) + m.r * 3 + 2 + Math.sin(this.t * 3) * 0.6, m.z, this.t * 2, 0, 0, 0.95, 0, m.col[0], m.col[1], m.col[2], 2.4, 1, 1, 1, 0);
      begin('beam', 'beam', true);
      for (const d of this.drones) if (d.blind <= 0 && d.hp > 0) push(d.x, d.y - 0.4, d.z, 0, 0, 0, 0.05 + night * 0.09 + (d.spot ? 0.05 : 0), 0, d.spot ? 1 : 0.75, d.spot ? 0.35 : 0.9, d.spot ? 0.3 : 1, d.y, 1, 1, 1, 0);
      begin('hlbeam', 'hlbeam', true);
      if (night > 0.3) for (const v of this.vehicles) {
        if (v.dead || !v.driver || !inR(v.x, v.z, det)) continue;
        const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
        push(v.x + fx * v.T.L / 2, v.y + 0.05, v.z + fz * v.T.L / 2, v.yaw, 0, 0, 0.1 * night, 0, 1, 0.92, 0.7, v.T.bike ? 0.6 : 1, 1, 1, 1, 0);
      }
      begin('puff', 'puff', true);
      for (let i = 0; i < F.count; i++) {
        if (F.kind[i] !== 0 || !inR(F.x[i], F.z[i], dd)) continue;
        let near = 1e9;
        for (const c of cams) { const d = Math.hypot(F.x[i] - c.x, F.y[i] - c.y, F.z[i] - c.z) - F.size[i]; if (d < near) near = d; }
        const a = F.a[i] * Math.min(1, F.life[i] / F.max[i] * 2) * clamp((near - 0.5) / 5, 0, 1);
        if (a > 0.01) push(F.x[i], F.y[i], F.z[i], F.rot[i], F.rot[i] * 0.6, 0, a, 0, F.r[i], F.g[i], F.b[i], F.size[i], 1, 1, 1, 0);
      }
      begin('fire', 'fire', true);
      for (let i = 0; i < F.count; i++) {
        if (F.kind[i] !== 1 || !inR(F.x[i], F.z[i], dd)) continue;
        let near = 1e9;
        for (const c of cams) { const d = Math.hypot(F.x[i] - c.x, F.y[i] - c.y, F.z[i] - c.z) - F.size[i]; if (d < near) near = d; }
        const a = Math.min(1, F.life[i] / F.max[i] * 1.5) * clamp((near - 0.3) / 3, 0, 1);
        if (a > 0.01) push(F.x[i], F.y[i], F.z[i], F.rot[i], F.rot[i], 0, a, 0, F.r[i], F.g[i], F.b[i], Math.max(0.05, F.size[i]), 1, 1, 1, 0);
      }
      this.instFloats = n * 16;
      this.instCount = n;
    },
    drawNoGL(g) {
      g.fillStyle = '#120a1e'; g.fillRect(0, 0, W, H);
      text(g, 'HEAT INDEX', W / 2, 220, 70, '#ff3fa4', 'center', { head: true });
      text(g, 'This device cannot run the 3D renderer (WebGL is not available).', W / 2, 330, 26, '#fff', 'center');
      text(g, 'Try  HEAT INDEX OVERHEAD  instead: the same city, drawn top-down.', W / 2, 380, 26, '#ffe25c', 'center');
      if (this.R && this.R.err) text(g, this.R.err.slice(0, 90), W / 2, 450, 16, '#aaa', 'center');
      text(g, 'Press OPTIONS and choose Quit to go back.', W / 2, 520, 22, '#cbb8ff', 'center');
    },

    // ---------- adaptive quality governor ----------
    govern(now) {
      const G = this.governor;
      const dt = G.last ? now - G.last : 16.7;
      G.last = now;
      if (dt > 250) return; // tab switch / stall
      if (G.skip > 0) { G.skip--; return; }
      G.ema = G.ema * 0.9 + dt * 0.1;
      if (FORCE_Q >= 0) return;
      G.cool -= dt / 1000;
      if (G.ema > 19.5) { G.bad += dt; G.good = 0; } else { G.bad = Math.max(0, G.bad - dt * 0.5); if (G.ema < 17.6) G.good += dt; }
      if (G.bad > 900 && G.cool <= 0 && G.lvl < QLV.length - 1) {
        if (now - (G.raisedAt || -1e9) < 4000) G.backoff = Math.min(90, G.backoff * 2);
        G.lvl++; G.bad = 0; G.good = 0; G.cool = 1.5;
      } else if (G.good > G.backoff * 1000 && G.cool <= 0 && G.lvl > 0) {
        G.lvl--; G.good = 0; G.cool = 2; G.raisedAt = now;
      }
    },
    drawDebug(g) {
      const R = this.R, G = this.governor, Q = QLV[G.lvl];
      const s = [`Q${G.lvl} ${R.cv.width}x${R.cv.height} draw ${Q.draw}m det ${Q.det}m dens ${Q.dens}`, `frame ${G.ema.toFixed(1)}ms  fps ${(1000 / G.ema).toFixed(0)}  calls ${R.stats.draws}  tris ${Math.round(R.stats.tris / 1000)}k  inst ${this.instCount}`, `js upd ${this.debugInfo.upd.toFixed(2)} fill ${this.debugInfo.fill.toFixed(2)} gl ${this.debugInfo.gl.toFixed(2)} blit ${this.debugInfo.blit.toFixed(2)} hud ${this.debugInfo.hud.toFixed(2)}ms  cars ${this.vehicles.length} peds ${this.peds.length} fx ${this.fx.count}  chunks ${this.chunks.filter(Boolean).length}  ${R.gl2 ? 'GL2' : 'GL1'}`];
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(W / 2 - 400, H - 84, 800, 78);
      s.forEach((l, i) => text(g, l, W / 2, H - 70 + i * 24, 16, '#9f9', 'center', { outline: false }));
      this.dbg = { lvl: G.lvl, w: R.cv.width, h: R.cv.height, calls: R.stats.draws, tris: Math.round(R.stats.tris), ema: G.ema, upd: this.debugInfo.upd, drw: this.debugInfo.drw, fill: this.debugInfo.fill, gl: this.debugInfo.gl, blit: this.debugInfo.blit, hud: this.debugInfo.hud, cars: this.vehicles.length, peds: this.peds.length, inst: this.instCount };
    },

    // ---------- HUD ----------
    project(cam, x, y, z, vw, out) {
      const m = cam.vp;
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      out.vis = cw > 0.1;
      const iw = 1 / Math.max(0.1, Math.abs(cw));
      out.x = vw.x + (cx * iw * 0.5 + 0.5) * vw.w; out.y = vw.y + (1 - (cy * iw * 0.5 + 0.5)) * vw.h;
      out.behind = cw <= 0.1;
      return out;
    },
    sprites() {
      if (this.spr) return this.spr;
      const flame = (lit) => {
        const c = makeCanvas(32, 40), g = c.getContext('2d');
        g.beginPath(); g.moveTo(16, 2); g.bezierCurveTo(30, 16, 30, 26, 26, 32); g.quadraticCurveTo(16, 42, 6, 32); g.bezierCurveTo(2, 24, 8, 16, 12, 10); g.quadraticCurveTo(14, 18, 18, 18); g.quadraticCurveTo(20, 10, 16, 2);
        g.fillStyle = lit ? '#ff6a1a' : 'rgba(40,30,40,0.7)'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = lit ? '#fff2a0' : 'rgba(255,255,255,0.35)'; g.stroke();
        if (lit) { g.beginPath(); g.moveTo(16, 18); g.quadraticCurveTo(24, 28, 20, 33); g.quadraticCurveTo(16, 37, 12, 33); g.quadraticCurveTo(10, 28, 16, 18); g.fillStyle = '#ffe040'; g.fill(); }
        return c;
      };
      const vig = makeCanvas(256, 144), vg = vig.getContext('2d');
      const grd = vg.createRadialGradient(128, 72, 40, 128, 72, 150); grd.addColorStop(0, 'rgba(255,0,0,0)'); grd.addColorStop(1, 'rgba(255,20,40,0.85)');
      vg.fillStyle = grd; vg.fillRect(0, 0, 256, 144);
      const lux = makeCanvas(72, 72), lg = lux.getContext('2d');
      lg.fillStyle = '#ff3fa4'; lg.beginPath(); lg.arc(36, 36, 34, 0, TAU); lg.fill();
      lg.fillStyle = '#5a2a1a'; lg.beginPath(); lg.arc(36, 30, 20, Math.PI, 0); lg.fill(); lg.fillRect(16, 30, 40, 22);
      lg.fillStyle = '#c89070'; lg.beginPath(); lg.arc(36, 38, 14, 0, TAU); lg.fill();
      lg.fillStyle = '#1a1a1a'; lg.fillRect(26, 34, 8, 4); lg.fillRect(38, 34, 8, 4); lg.fillStyle = '#d02060'; lg.fillRect(31, 45, 10, 3);
      lg.fillStyle = '#ffd040'; lg.beginPath(); lg.arc(22, 44, 3, 0, TAU); lg.arc(50, 44, 3, 0, TAU); lg.fill();
      const kit = makeCanvas(72, 72), kg = kit.getContext('2d');
      kg.fillStyle = '#2ae8ff'; kg.beginPath(); kg.arc(36, 36, 34, 0, TAU); kg.fill();
      kg.fillStyle = '#6a4a32'; kg.beginPath(); kg.arc(36, 38, 15, 0, TAU); kg.fill();
      kg.fillStyle = '#8a4ad8'; kg.beginPath(); kg.arc(36, 34, 22, Math.PI * 1.05, Math.PI * 1.95); kg.lineTo(58, 50); kg.lineTo(14, 50); kg.fill();
      kg.fillStyle = '#2ae8ff'; kg.fillRect(24, 34, 24, 5);
      this.spr = { on: flame(true), off: flame(false), vig, lux, kit };
      return this.spr;
    },
    drawHUD(g, vw) {
      const p = vw.p, s = vw.s, S = this.sprites();
      g.save();
      g.beginPath(); g.rect(vw.x, vw.y, vw.w, vw.h); g.clip();
      const X = vw.x, Y = vw.y, VW = vw.w, VH = vw.h;
      // rain streaks
      if (this.rain > 0.05) {
        g.strokeStyle = 'rgba(200,220,255,0.35)'; g.lineWidth = 1.5; g.beginPath();
        const n = Math.round(70 * this.rain * (VW * VH) / (W * H));
        for (let i = 0; i < n; i++) {
          const rx = X + ((i * 97.3 + this.t * 300 * (1 + (i % 3) * 0.2)) % VW), ry = Y + ((i * 53.7 + this.t * 900 * (1 + (i % 5) * 0.1)) % VH);
          g.moveTo(rx, ry); g.lineTo(rx - 4, ry + 18);
        }
        g.stroke();
      }
      const cam = p.cam, tp = this.tmpProj || (this.tmpProj = {});
      // tracers
      if (this.tracers.length) {
        g.lineWidth = 2.5 * s + 0.5;
        for (const tr of this.tracers) {
          const a = this.project(cam, tr.x0, tr.y0, tr.z0, vw, {}), b = this.project(cam, tr.x1, tr.y1, tr.z1, vw, tp);
          if (a.behind || b.behind) continue;
          g.strokeStyle = tr.col; g.globalAlpha = Math.min(1, tr.t * 12);
          g.beginPath(); g.moveTo(a.x, a.y);
          if (tr.zig) { for (let k = 1; k < 6; k++) g.lineTo(lerp(a.x, b.x, k / 6) + (Math.random() - 0.5) * 12, lerp(a.y, b.y, k / 6) + (Math.random() - 0.5) * 12); }
          g.lineTo(b.x, b.y); g.stroke();
        }
        g.globalAlpha = 1;
      }
      if (p.state === 'respawn') {
        g.fillStyle = `rgba(0,0,0,${clamp(1 - p.respawnT / 3 + 0.3, 0, 0.85)})`; g.fillRect(X, Y, VW, VH);
      }
      // lock-on and hack target
      if (p.lock && !p.veh) {
        this.entPos(p.lock, tp);
        this.project(cam, tp.x, tp.y, tp.z, vw, tp);
        if (tp.vis) { g.strokeStyle = '#ff4060'; g.lineWidth = 3; const r = 16 * s + 6; g.beginPath(); g.arc(tp.x, tp.y, r, 0, TAU); g.moveTo(tp.x - r - 6, tp.y); g.lineTo(tp.x - r + 6, tp.y); g.moveTo(tp.x + r - 6, tp.y); g.lineTo(tp.x + r + 6, tp.y); g.stroke(); }
      }
      if (p.hackTarget && p.hackCD <= 0) {
        const h = p.hackTarget;
        this.project(cam, h.x, h.y, h.z, vw, tp);
        if (tp.vis) {
          const r = 22 * s + 6, k = r * 0.4; g.strokeStyle = '#6af0ff'; g.lineWidth = 3; g.beginPath();
          for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(tp.x + sx * r, tp.y + sy * (r - k)); g.lineTo(tp.x + sx * r, tp.y + sy * r); g.lineTo(tp.x + sx * (r - k), tp.y + sy * r); }
          g.stroke();
          text(g, 'L1 HACK', tp.x, tp.y - r - 10 * s - 4, 14 * s + 4, '#6af0ff', 'center');
        }
      }
      // objective arrow / distance
      const obj = this.objective();
      if (obj) {
        this.project(cam, obj.x, Math.max(0, this.city.groundH(obj.x, obj.z)) + 4, obj.z, vw, tp);
        const d = Math.hypot(obj.x - p.x, obj.z - p.z);
        const inside = tp.vis && tp.x > X + 40 && tp.x < X + VW - 40 && tp.y > Y + 40 && tp.y < Y + VH - 40;
        if (inside) text(g, Math.round(d) + ' m', tp.x, tp.y - 20, 16 * s + 6, '#ffe25c', 'center');
        else {
          let ang = Math.atan2(obj.x - cam.ex, obj.z - cam.ez) - Math.atan2(cam.fwd[0], cam.fwd[2]);
          const ax = X + VW / 2 - Math.sin(ang) * (VW / 2 - 60), ay = Y + VH / 2 - Math.cos(ang) * (VH / 2 - (Math.cos(ang) < 0 ? 110 * s + 20 : 60));
          g.save(); g.translate(ax, ay); g.rotate(-ang);
          g.fillStyle = '#ffe25c'; g.strokeStyle = '#000'; g.lineWidth = 3;
          g.beginPath(); g.moveTo(0, -20); g.lineTo(14, 8); g.lineTo(0, 2); g.lineTo(-14, 8); g.closePath(); g.stroke(); g.fill();
          g.restore();
          text(g, Math.round(d) + ' m', ax, ay + 24, 15 * s + 4, '#ffe25c', 'center');
        }
      }
      // damage vignette
      if (p.hitFlash > 0) { g.globalAlpha = clamp(p.hitFlash * 1.6, 0, 0.7); g.drawImage(S.vig, X, Y, VW, VH); g.globalAlpha = 1; }
      if (p.hp < 30 && p.state !== 'respawn' && !p.veh) { g.globalAlpha = 0.25 + 0.15 * Math.sin(this.t * 6); g.drawImage(S.vig, X, Y, VW, VH); g.globalAlpha = 1; }
      if (p.hackFlash > 0) { g.fillStyle = `rgba(106,240,255,${p.hackFlash * 0.25})`; g.fillRect(X, Y, VW, VH); }
      // ---- top-left: the stream ----
      g.save(); g.translate(X + 16, Y + 14); g.scale(s, s);
      panel(g, 0, 0, 238, 46, 'rgba(10,8,20,0.78)', false);
      g.fillStyle = (this.t % 1.2) < 0.8 ? '#ff2a4a' : '#7a1a2a'; g.beginPath(); g.arc(20, 23, 8, 0, TAU); g.fill();
      text(g, 'LIVE', 36, 23, 20, '#fff', 'left', { head: true });
      p.dispT = (p.dispT || 0) - 1 / 60;
      if (p.dispT <= 0) { p.dispT = 0.2; p.dispV = fmtK(p.clout.v); p.dispC = p.clout.combo; }
      text(g, p.dispV + ' watching', 92, 23, 20, '#ffe25c', 'left');
      if (p.dispC > 1) text(g, 'x' + (1 + p.dispC * 0.08).toFixed(2), 250, 23, 20, '#ff8ad8', 'left', { head: true });
      // chat
      const chat = p.clout.chat, narrowV = VW < 900;
      const c0 = narrowV ? Math.max(0, chat.length - 3) : 0;
      const cy0 = narrowV ? (VH - 14 - 224 * s - 18) / s - (chat.length - c0 - 1) * 24 - 14 / s : 70;
      for (let i = c0; i < chat.length; i++) {
        const m = chat[i], y = cy0 + (i - c0) * 24;
        g.globalAlpha = Math.min(1, m.t);
        if (m.w === undefined) { g.font = `bold 15px ${BODY_FONT}`; m.w = g.measureText(m.u + ': ').width; }
        text(g, m.u + ':', 4, y, 15, m.col, 'left');
        text(g, m.m, 4 + m.w, y, 15, '#fff', 'left');
      }
      g.globalAlpha = 1;
      g.restore();
      // ---- top-right: cash + heat ----
      g.save(); g.translate(X + VW - 16, Y + 14); g.scale(s, s);
      const h = p.heat;
      if (this.story || this.mode === 'Free Roam') text(g, fmtMoney(this.cash), 0, 20, 30, '#7dff8a', 'right', { head: true });
      const fl = h.level, unseen = fl > 0 && h.seenT > 2.5;
      for (let i = 0; i < 5; i++) {
        const lit = i < fl && (!unseen || (this.t * 3) % 1 < 0.6);
        g.drawImage(lit ? S.on : S.off, -36 * (5 - i) + 2, 42, 30, 38);
      }
      if (fl > 0) {
        text(g, unseen ? 'SEARCHING' : 'SPOTTED', -2, 96, 16, unseen ? '#ffe25c' : '#ff5050', 'right', { head: true });
        if (unseen) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(-176, 108, 174, 8); g.fillStyle = '#7dff5a'; g.fillRect(-176, 108, 174 * clamp(h.cool, 0, 1), 8); }
      }
      if (p.bust > 0.02) {
        text(g, 'DETAINING...', -2, 136, 18, '#6af0ff', 'right', { head: true });
        g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(-176, 148, 174, 10); g.fillStyle = '#6af0ff'; g.fillRect(-176, 148, 174 * clamp(p.bust, 0, 1), 10);
      }
      g.restore();
      // ---- top-centre: objective & timers ----
      const narrow = VW < 900;
      g.save(); g.translate(X + VW / 2, Y + 18 + (narrow ? 50 * s : 0)); g.scale(s, s);
      let line = '', timer = 0;
      if (this.job) { line = this.jobText(); timer = this.job.timer; }
      else if (this.activity) line = this.activityText();
      else if (this.hr) { const H = this.hr; line = p.role === 'runner' ? 'RUN to the green extraction!' : 'HUNT the runner! Ram them to fill TAG'; timer = H.t; }
      else if (this.battle) { line = `CLOUT BATTLE — viewers gained: ${fmtK(this.players[0].clout.total)} vs ${fmtK(this.players[1].clout.total)}`; timer = this.battle.t; }
      if (line) {
        g.font = `bold 20px ${BODY_FONT}`;
        const tw = g.measureText(line).width, maxW = narrow ? VW / s - 40 : VW / s - 560;
        const fs = tw + 40 > maxW ? Math.max(13, Math.floor(20 * (maxW - 40) / tw)) : 20;
        const wv = Math.min(maxW, Math.max(260, tw * fs / 20 + 40));
        panel(g, -wv / 2, 0, wv, 38, 'rgba(10,8,20,0.75)', false);
        text(g, line, 0, 19, fs, '#fff', 'center');
        if (timer > 0) text(g, fmtT(timer), 0, 58, 28, timer < 15 ? '#ff5050' : '#ffe25c', 'center', { head: true });
      }
      if (this.hr) {
        const run = this.players.find((q) => q.role === 'runner');
        text(g, `ROUND ${this.hr.round + 1}/3   ${this.players[0].name} ${this.hr.wins[0]} - ${this.hr.wins[1]} ${this.players[1].name}`, 0, 88, 16, '#ccc', 'center');
        if (run) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(-120, 100, 240, 10); g.fillStyle = '#6af0ff'; g.fillRect(-120, 100, 240 * run.tagged / 100, 10); text(g, 'TAG', -130, 105, 14, '#6af0ff', 'right'); }
      }
      g.restore();
      // ---- bottom-left: minimap ----
      this.drawMinimap(g, p, X + 16 * s + 100 * s, Y + VH - 24 * s - 100 * s, 100 * s);
      // ---- bottom-right: weapon, health, vehicle ----
      g.save(); g.translate(X + VW - 16, Y + VH - 16); g.scale(s, s);
      const Wp = WPN[p.w];
      panel(g, -260, -96, 260, 96, 'rgba(10,8,20,0.75)', false);
      g.fillStyle = Wp.icon; rrect(g, -246, -84, 36, 36, 8); g.fill();
      text(g, Wp.name, -200, -66, 20, '#fff', 'left', { head: true });
      const am = p.ammo[Wp.id];
      text(g, am === Infinity ? '∞' : String(am), -14, -66, 22, '#ffe25c', 'right');
      // health
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(-246, -36, 232, 10);
      g.fillStyle = p.hp > 35 ? '#7dff5a' : '#ff5050'; g.fillRect(-246, -36, 232 * clamp(p.hp / 100, 0, 1), 10);
      if (p.veh) {
        const v = p.veh;
        g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(-246, -20, 232, 8);
        g.fillStyle = v.hp > v.T.hp * 0.25 ? '#ffb020' : '#ff3030'; g.fillRect(-246, -20, 232 * clamp(v.hp / v.T.hp, 0, 1), 8);
        panel(g, -260, -168, 260, 64, 'rgba(10,8,20,0.75)', false);
        text(g, v.T.name, -246, -150, 15, '#9ff', 'left');
        text(g, String(Math.round(v.spd * 3.6)), -64, -134, 36, '#fff', 'right', { head: true });
        text(g, 'km/h', -58, -128, 15, '#aaa', 'left');
        if (v.T.nitro) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(-246, -124, 120, 8); g.fillStyle = v.nitroOn ? '#9fe8ff' : '#40c0ff'; g.fillRect(-246, -124, 120 * v.nitroTank, 8); text(g, 'NITRO', -246, -112, 11, '#40c0ff', 'left'); }
        if (p.seat === 'p') text(g, 'PASSENGER: R2 shoot · L1 hack', -14, -186, 15, '#ffe25c', 'right');
      }
      if (p.hackCD > 0) text(g, 'HACK ' + Math.ceil(p.hackCD), -14, p.veh ? -196 : -112, 15, '#6af0ff', 'right');
      g.restore();
      // radio
      if (this.radioShow > 0 && p.veh) {
        const st = STATIONS[this.radio];
        g.save(); g.translate(X + VW / 2, Y + VH - 70 * s); g.scale(s, s);
        g.globalAlpha = Math.min(1, this.radioShow);
        panel(g, -200, -30, 400, 60, 'rgba(10,8,20,0.8)', '#ff3fa4');
        text(g, st.name, 0, -8, 24, '#ff8ad8', 'center', { head: true });
        if (st.tag) text(g, st.tag, 0, 16, 15, '#ccc', 'center');
        g.restore(); g.globalAlpha = 1;
      }
      // clout popups
      if (p.popups && p.popups.length) {
        g.save(); g.translate(X + VW / 2, Y + VH * 0.66); g.scale(s, s);
        p.popups.forEach((q, i) => { g.globalAlpha = Math.min(1, q.t * 2); text(g, q.s, 0, -i * 30 - (1.8 - q.t) * 12, 24, '#ffe25c', 'center', { head: true }); });
        g.globalAlpha = 1; g.restore();
      }
      // messages
      if (p.msgT > 0 && p.msg) {
        g.save(); g.translate(X + VW / 2, Y + VH * (VW < 900 ? 0.68 : 0.8)); g.scale(s, s);
        g.globalAlpha = Math.min(1, p.msgT * 2);
        text(g, p.msg, 0, 0, 22, '#fff', 'center');
        g.globalAlpha = 1; g.restore();
      }
      // phone call box
      const ph = this.phoneMsg;
      if (ph) {
        const hh0 = 50 + (ph.wrapped ? ph.wrapped.length : ph.lines.length) * 24;
        if (VH < 400) { g.save(); g.translate(X + 16 + 224 * s, Y + VH - 14 - hh0 * s); g.scale(s, s); } else { g.save(); g.translate(X + 16, Y + VH * 0.5 - 30); g.scale(s, s); }
        g.globalAlpha = Math.min(1, ph.t * 2);
        const wv = 560, hh = 40 + (ph.wrapped ? ph.wrapped.length : ph.lines.length) * 22;
        panel(g, 0, 0, wv, hh + 10, 'rgba(20,10,30,0.88)', ph.who === 'Kit' ? '#2ae8ff' : '#ff3fa4');
        g.drawImage(ph.who === 'Kit' ? S.kit : S.lux, 10, 10, 54, 54);
        text(g, ph.who.toUpperCase(), 76, 24, 18, ph.who === 'Kit' ? '#2ae8ff' : '#ff8ad8', 'left', { head: true });
        this.wrapLines(g, ph, 76, 50, wv - 90, 16);
        g.globalAlpha = 1; g.restore();
      }
      this.banner[p.i].draw(g, X + VW / 2, Y + VH * 0.36);
      g.restore();
    },
    wrapLines(g, ph, x, y, w, size) {
      if (!ph.wrapped) {
        // wrap once per message, not every frame
        g.font = `bold ${size}px ${BODY_FONT}`;
        const out = ph.wrapped = [];
        for (const l of ph.lines) {
          const words = l.split(' '); let line = '';
          for (const wd of words) { const t2 = line ? line + ' ' + wd : wd; if (g.measureText(t2).width > w && line) { out.push(line); line = wd; } else line = t2; }
          if (line) out.push(line);
        }
      }
      let yy = y;
      for (const l of ph.wrapped) { text(g, l, x, yy, size, '#fff'); yy += size + 6; }
    },
    drawMinimap(g, p, cx, cy, r) {
      const cam = p.cam, sc = r / 140; // pixels per metre
      const yaw = Math.atan2(cam.fwd[0], cam.fwd[2]);
      g.save();
      g.beginPath(); g.arc(cx, cy, r + 4, 0, TAU); g.fillStyle = 'rgba(10,8,20,0.85)'; g.fill();
      g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.clip();
      g.fillStyle = '#123a5a'; g.fillRect(cx - r, cy - r, r * 2, r * 2);
      g.translate(cx, cy); g.rotate(yaw - Math.PI);
      g.imageSmoothingEnabled = false;
      g.drawImage(this.minimapImg, -p.x * sc, -p.z * sc, WORLD * sc, WORLD * sc);
      g.imageSmoothingEnabled = true;
      // search area
      const h = p.heat;
      if (h.level > 0 && h.seenT > 2.5) { g.strokeStyle = 'rgba(255,200,60,0.8)'; g.lineWidth = 2; g.beginPath(); g.arc((h.lx - p.x) * sc, (h.lz - p.z) * sc, h.searchR * sc, 0, TAU); g.stroke(); }
      const dot = (x, z, col, rr) => { const dx = (x - p.x) * sc, dz = (z - p.z) * sc; if (dx * dx + dz * dz > (r + 10) * (r + 10) / 1) return; g.fillStyle = col; g.fillRect(dx - rr, dz - rr, rr * 2, rr * 2); };
      const blink = (this.t * 4) % 1 < 0.5;
      for (const v of this.vehicles) if (v.T.cop && !v.dead && v.ai) dot(v.x, v.z, blink ? '#ff3030' : '#3060ff', 3);
      for (const d of this.drones) dot(d.x, d.z, '#6af0ff', 3);
      if (this.gunship) dot(this.gunship.x, this.gunship.z, '#ff3030', 5);
      for (const c of this.peds) if (c.kind === 'cop' && c.state === 'cop') dot(c.x, c.z, '#7fb4ff', 2);
      for (const pk of this.pickups) if (pk.kind === 'shard') dot(pk.x, pk.z, '#4dffe0', 2.5);
      for (const q of this.players) if (q !== p) dot(q.x, q.z, q.color, 4);
      g.restore();
      // markers (clamped to the edge)
      const M = this.markers || [];
      const ca = Math.cos(yaw - Math.PI), sa = Math.sin(yaw - Math.PI);
      for (const m of M) {
        if (m.kind === 'cp2') continue;
        let dx = (m.x - p.x) * sc, dz = (m.z - p.z) * sc;
        let rx = dx * ca - dz * sa, ry = dx * sa + dz * ca;
        const l = Math.hypot(rx, ry);
        if (l > r - 8) { rx *= (r - 8) / l; ry *= (r - 8) / l; }
        const col = `rgb(${m.col.map((c) => Math.round(c * 255)).join(',')})`;
        g.fillStyle = col; g.beginPath(); g.arc(cx + rx, cy + ry, m.kind === 'obj' ? 8 : 7, 0, TAU); g.fill();
        g.lineWidth = 2; g.strokeStyle = '#000'; g.stroke();
        if (m.label) text(g, m.label, cx + rx, cy + ry + 1, 11, '#000', 'center', { outline: false });
      }
      // the player arrow (camera-relative)
      const pa = (p.veh ? p.veh.yaw : p.yaw) - yaw;
      g.save(); g.translate(cx, cy); g.rotate(-pa);
      g.fillStyle = p.color; g.strokeStyle = '#000'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -9); g.lineTo(7, 7); g.lineTo(0, 3); g.lineTo(-7, 7); g.closePath(); g.fill(); g.stroke();
      g.restore();
      g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
      const dist = this.city.distAt(p.x, p.z), D = DISTRICTS[dist];
      if (D) text(g, D.name.toUpperCase(), cx, cy + r + 12, 14, D.col, 'center', { head: true });
    },

    // ---------- audio & radio ----------
    changeRadio(dir, p) {
      if (dir === 0 && this.radioPicked === undefined) { this.radio = Math.floor(Math.random() * 4); this.radioPicked = true; }
      else this.radio = (this.radio + dir + STATIONS.length) % STATIONS.length;
      const st = STATIONS[this.radio];
      if (st.song) Music.play(st.song); else Music.stop();
      this.radioOn = !!st.song; this.radioShow = 2.5;
      if (dir) Sound.blip(true);
    },
    stopRadio() { Music.stop(); this.radioOn = false; },
    updateAudio() {
      if (this.radioShow > 0) this.radioShow -= 0.05;
      if (!Sound.ok()) return;
      if (!this.engines) this.engines = this.players.map(() => Sound.loop('sawtooth'));
      if (!this.siren) this.siren = Sound.loop('square');
      this.players.forEach((p, i) => {
        const v = p.veh, e = this.engines[i];
        if (v && p.seat === 'd' && !v.dead) { const r = clamp(v.spd / v.T.maxV, 0, 1.3); e.set(45 + r * 140 + (v.inp.gas ? 20 : 0) + (v.T.bike ? 40 : 0), 0.05 + r * 0.04); }
        else e.set(40, 0);
      });
      let best = 1e9;
      for (const v of this.vehicles) if (v.siren && !v.dead) { const d = this.nearestPlayerDist(v.x, v.z); if (d < best) best = d; }
      if (this.gunship) best = Math.min(best, this.nearestPlayerDist(this.gunship.x, this.gunship.z) * 1.5);
      const wail = 820 + 260 * Math.sin(this.t * 4.2);
      this.siren.set(wail, best < 140 ? 0.035 * (1 - best / 140) : 0);
    },
    onPause(pz) {
      if (pz) { if (this.engines) for (const e of this.engines) e.set(40, 0); if (this.siren) this.siren.set(600, 0); }
    },
    destroy() {
      if (this.engines) for (const e of this.engines) e.stop();
      if (this.siren) this.siren.stop();
      this.engines = null; this.siren = null;
      Music.stop();
      if (this.story) this.writeSave();
      if (this.R) this.R.destroy();
      this.chunks = null;
    },
  });

  // ------------------------------------------------------------------
  //  Registration
  // ------------------------------------------------------------------
  Hub.register({
    id: 'heat3d', title: 'Heat Index', players: '1-2P', color: '#1a0a2e', accent: '#ff3fa4',
    tagline: 'Port Solace, 2041: every car chase is a live stream. Steal the show.',
    desc: 'An open-world crime caper in full 3D. Juno Vance and Kit Okoro steal cars, outrun HALO Security\'s AI police (cruisers, drones, roadblocks, armoured trucks and a gunship) and stream it all for clout. Eight jobs from Mama Lux, street races, stunt jumps, deliveries, taxi fares, data shards, radio stations, day and night, rain. Co-op story, or split-screen Heat Run and Clout Battle.',
    options: [
      { key: 'mode1', label: 'Mode', values: ['Story', 'Free Roam'], when: (n) => n < 2 },
      { key: 'mode2', label: 'Mode', values: ['Co-op Story', 'Free Roam', 'Heat Run', 'Clout Battle'], labels: ['Co-op Story', 'Free Roam', 'Heat Run (versus)', 'Clout Battle (versus)'], when: (n) => n >= 2 },
      { key: 'save', label: 'Story save', values: ['Continue', 'New game'], when: (n, o) => (n < 2 ? o.mode1 === 'Story' : o.mode2 === 'Co-op Story') },
      { key: 'length', label: 'Battle length', values: ['3', '5', '8'], labels: ['3 minutes', '5 minutes', '8 minutes'], when: (n, o) => n >= 2 && o.mode2 === 'Clout Battle' },
      { key: 'time', label: 'Start time', values: ['Morning', 'Noon', 'Sunset', 'Night'], def: 0 },
      { key: 'cycle', label: 'Day/night cycle', values: ['On', 'Off'] },
      { key: 'weather', label: 'Weather', values: ['Changing', 'Clear', 'Rain'] },
      { key: 'traffic', label: 'Traffic & crowds', values: ['Normal', 'Heavy', 'Light'] },
      { key: 'cops', label: 'HALO aggression', values: ['Normal', 'Relaxed', 'Ruthless'] },
      { key: 'split', label: 'Split screen', values: ['Top / bottom', 'Left / right'], when: (n) => n >= 2 },
    ],
    help: [
      ['LS', 'Steer / move (camera-relative on foot)'], ['RS', 'Orbit the camera'],
      ['R2', 'Accelerate · on foot: fire'], ['L2', 'Brake / reverse · on foot: aim'],
      ['A', 'Handbrake drift · on foot: jump (hold to sprint)'], ['B', 'Nitro · on foot: dodge roll'],
      ['X', 'Drive-by fire · on foot: punch'], ['Y', 'Enter / steal / exit a vehicle'],
      ['L1', 'Hack: drones, cars, roadblocks, lights'], ['R1', 'Next weapon'],
      ['DPAD', '←/→ radio · ↑ phone / job info · ↓ horn'],
    ],
    icon(g, w, h, t) {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#2a0a4a'); gr.addColorStop(0.6, '#ff4a7a'); gr.addColorStop(1, '#ffb050');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffe070'; g.beginPath(); g.arc(w * 0.7, h * 0.62, h * 0.22, 0, TAU); g.fill();
      const bl = [[0.02, 0.45, 0.1], [0.12, 0.3, 0.09], [0.22, 0.52, 0.12], [0.36, 0.2, 0.08], [0.45, 0.4, 0.1], [0.56, 0.28, 0.07], [0.64, 0.5, 0.1], [0.76, 0.36, 0.09], [0.86, 0.46, 0.12]];
      for (const [x, y, ww] of bl) {
        g.fillStyle = '#1a0a2e'; g.fillRect(x * w, y * h, ww * w, h);
        g.fillStyle = 'rgba(255,220,120,0.8)';
        for (let yy = y * h + 6; yy < h * 0.78; yy += 9) for (let xx = x * w + 4; xx < (x + ww) * w - 4; xx += 7) if (((xx * 7 + yy * 3) | 0) % 5 < 2) g.fillRect(xx, yy, 3, 4);
      }
      g.fillStyle = '#0a0614'; g.fillRect(0, h * 0.78, w, h * 0.22);
      // a car speeding, with a drone spotlight
      const cx = ((t * 120) % (w + 120)) - 60;
      g.fillStyle = 'rgba(200,240,255,0.25)'; g.beginPath(); g.moveTo(w * 0.5 + Math.sin(t) * 20, h * 0.12); g.lineTo(cx + 30, h * 0.86); g.lineTo(cx - 30, h * 0.86); g.fill();
      g.fillStyle = '#e8ecf2'; g.fillRect(w * 0.5 + Math.sin(t) * 20 - 10, h * 0.1, 20, 6);
      g.fillStyle = '#ff3fa4'; g.fillRect(cx - 22, h * 0.8, 44, 11); g.fillStyle = '#2ae8ff'; g.fillRect(cx - 10, h * 0.76, 20, 6);
      for (let i = 0; i < 3; i++) { g.globalAlpha = 0.9 - i * 0.3; g.drawImage ? null : null; g.fillStyle = (t * 3) % 1 < 0.5 ? '#ff6a1a' : '#ffe040'; g.beginPath(); g.moveTo(14 + i * 22, 22); g.quadraticCurveTo(24 + i * 22, 34, 18 + i * 22, 42); g.quadraticCurveTo(8 + i * 22, 36, 14 + i * 22, 22); g.fill(); }
      g.globalAlpha = 1;
      text(g, 'HEAT INDEX', w / 2, h * 0.5 - 6, Math.round(h * 0.2), '#fff', 'center', { head: true, lw: 5, stroke: '#2a0a4a' });
    },
    create(env) { return new Game(env); },
  });
})();
