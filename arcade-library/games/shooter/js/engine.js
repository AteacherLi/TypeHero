/* ============================================================
 *  暗域突击 · 原生 WebGL 渲染引擎
 *  无任何第三方依赖：矩阵、几何构建、着色器、粒子特效、天气
 * ============================================================ */
(function (global) {
  'use strict';

  const MAP_DATA = global.MAP_DATA;
  const PI = Math.PI;

  /* ============================================================
   *  一、小工具
   * ============================================================ */
  function C(hex) {
    if (Array.isArray(hex)) return hex.slice();
    return MAP_DATA.hexToRgb(hex || '#808080');
  }
  function sh(c, f) { return [c[0] * f, c[1] * f, c[2] * f]; }
  function mix(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function v3norm(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  function v3cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function v3dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function v3sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }

  /* ============================================================
   *  二、矩阵（列主序 Float32Array）
   * ============================================================ */
  const M4 = {
    identity: function (out) {
      out = out || new Float32Array(16);
      out[0] = 1; out[1] = 0; out[2] = 0; out[3] = 0;
      out[4] = 0; out[5] = 1; out[6] = 0; out[7] = 0;
      out[8] = 0; out[9] = 0; out[10] = 1; out[11] = 0;
      out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
      return out;
    },
    multiply: function (out, a, b) {
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
          out[c * 4 + r] =
            a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
            a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        }
      }
      return out;
    },
    perspective: function (out, fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2);
      out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
      out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
      out[8] = 0; out[9] = 0; out[10] = (far + near) / (near - far); out[11] = -1;
      out[12] = 0; out[13] = 0; out[14] = (2 * far * near) / (near - far); out[15] = 0;
      return out;
    },
    lookAt: function (out, eye, center, up) {
      const z = v3norm(v3sub(eye, center));
      const x = v3norm(v3cross(up, z));
      const y = v3cross(z, x);
      out[0] = x[0]; out[1] = y[0]; out[2] = z[0]; out[3] = 0;
      out[4] = x[1]; out[5] = y[1]; out[6] = z[1]; out[7] = 0;
      out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
      out[12] = -v3dot(x, eye); out[13] = -v3dot(y, eye); out[14] = -v3dot(z, eye); out[15] = 1;
      return out;
    },
    translate: function (out, x, y, z) {
      M4.identity(out);
      out[12] = x; out[13] = y; out[14] = z;
      return out;
    },
    rotX: function (out, a) {
      const c = Math.cos(a), s = Math.sin(a);
      M4.identity(out);
      out[5] = c; out[6] = s; out[9] = -s; out[10] = c;
      return out;
    },
    rotY: function (out, a) {
      const c = Math.cos(a), s = Math.sin(a);
      M4.identity(out);
      out[0] = c; out[2] = -s; out[8] = s; out[10] = c;
      return out;
    },
    rotZ: function (out, a) {
      const c = Math.cos(a), s = Math.sin(a);
      M4.identity(out);
      out[0] = c; out[1] = s; out[4] = -s; out[5] = c;
      return out;
    },
    scale: function (out, x, y, z) {
      M4.identity(out);
      out[0] = x; out[5] = y; out[10] = z;
      return out;
    },
    /** 平移 * Ry * Rz * 缩放，用于敌人模型 */
    model: function (out, tx, ty, tz, ry, rz, sx, sy, sz) {
      const cy = Math.cos(ry), sy_ = Math.sin(ry), cz = Math.cos(rz || 0), sz_ = Math.sin(rz || 0);
      const r00 = cy * cz, r01 = -cy * sz_, r02 = sy_;
      const r10 = sz_, r11 = cz, r12 = 0;
      const r20 = -sy_ * cz, r21 = sy_ * sz_, r22 = cy;
      out[0] = r00 * sx; out[1] = r10 * sx; out[2] = r20 * sx; out[3] = 0;
      out[4] = r01 * sy; out[5] = r11 * sy; out[6] = r21 * sy; out[7] = 0;
      out[8] = r02 * sz; out[9] = r12 * sz; out[10] = r22 * sz; out[11] = 0;
      out[12] = tx; out[13] = ty; out[14] = tz; out[15] = 1;
      return out;
    },
    /** 简易 TRS：T * Ry * Rx * Rz，用于武器视图模型 */
    weapon: function (out, tx, ty, tz, rx, ry, rz, s) {
      const a = M4.translate(_wT, tx, ty, tz);
      const b = M4.rotY(_wA, ry || 0);
      const c = M4.rotX(_wB, rx || 0);
      const d = M4.rotZ(_wC, rz || 0);
      M4.multiply(_wD, b, c);
      M4.multiply(_wE, _wD, d);
      M4.multiply(_wF, a, _wE);
      if (s !== undefined && s !== 1) {
        const sc = M4.scale(_wG, s, s, s);
        M4.multiply(out, _wF, sc);
      } else {
        out.set(_wF);
      }
      return out;
    }
  };
  const _wT = new Float32Array(16), _wA = new Float32Array(16), _wB = new Float32Array(16),
    _wC = new Float32Array(16), _wD = new Float32Array(16), _wE = new Float32Array(16),
    _wF = new Float32Array(16), _wG = new Float32Array(16);

  /* ============================================================
   *  三、网格构建器
   * ============================================================ */
  const BOX_FACES = [
    { n: [1, 0, 0], v: [[0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5]] },
    { n: [-1, 0, 0], v: [[-0.5, -0.5, 0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 1, 0], v: [[-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, -1, 0], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5]] },
    { n: [0, 0, 1], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 0, -1], v: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] }
  ];

  class MeshBuilder {
    constructor() {
      this.pos = []; this.nor = []; this.col = []; this.glow = []; this.idx = [];
    }
    get vertexCount() { return this.pos.length / 3; }
    _v(x, y, z, nx, ny, nz, c, g) {
      this.pos.push(x, y, z);
      this.nor.push(nx, ny, nz);
      this.col.push(c[0], c[1], c[2]);
      this.glow.push(g || 0);
    }
    _quad(a, b, c, d) {
      const i = this.vertexCount;
      this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    _quadAt(p0, p1, p2, p3, n, c, g) {
      const i = this.vertexCount;
      this._v(p0[0], p0[1], p0[2], n[0], n[1], n[2], c, g);
      this._v(p1[0], p1[1], p1[2], n[0], n[1], n[2], c, g);
      this._v(p2[0], p2[1], p2[2], n[0], n[1], n[2], c, g);
      this._v(p3[0], p3[1], p3[2], n[0], n[1], n[2], c, g);
      this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    addBox(cx, cy, cz, sx, sy, sz, color, glow) {
      for (let f = 0; f < 6; f++) {
        const face = BOX_FACES[f];
        for (let k = 0; k < 4; k++) {
          const v = face.v[k];
          this._v(cx + v[0] * sx, cy + v[1] * sy, cz + v[2] * sz, face.n[0], face.n[1], face.n[2], color, glow);
        }
        const i = this.vertexCount - 4;
        this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
      }
    }
    addBoxRot(cx, cy, cz, sx, sy, sz, color, glow, rx, ry, rz) {
      rx = rx || 0; ry = ry || 0; rz = rz || 0;
      const crx = Math.cos(rx), srx = Math.sin(rx), cry = Math.cos(ry), sry = Math.sin(ry),
        crz = Math.cos(rz), srz = Math.sin(rz);
      const rot = function (x, y, z) {
        const x1 = x * crz - y * srz, y1 = x * srz + y * crz, z1 = z;
        const x2 = x1, y2 = y1 * crx - z1 * srx, z2 = y1 * srx + z1 * crx;
        return [x2 * cry + z2 * sry, y2, -x2 * sry + z2 * cry];
      };
      for (let f = 0; f < 6; f++) {
        const face = BOX_FACES[f];
        const n = rot(face.n[0], face.n[1], face.n[2]);
        for (let k = 0; k < 4; k++) {
          const v = face.v[k];
          const p = rot(v[0] * sx, v[1] * sy, v[2] * sz);
          this._v(cx + p[0], cy + p[1], cz + p[2], n[0], n[1], n[2], color, glow);
        }
        const i = this.vertexCount - 4;
        this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
      }
    }
    addQuadY(cx, y, cz, sx, sz, color, glow) {
      const hx = sx / 2, hz = sz / 2;
      const i = this.vertexCount;
      this._v(cx - hx, y, cz - hz, 0, 1, 0, color, glow);
      this._v(cx + hx, y, cz - hz, 0, 1, 0, color, glow);
      this._v(cx + hx, y, cz + hz, 0, 1, 0, color, glow);
      this._v(cx - hx, y, cz + hz, 0, 1, 0, color, glow);
      this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    addDisc(cx, y, cz, r, color, glow, segs, yScale) {
      segs = segs || 20;
      const ys = yScale === undefined ? 1 : yScale;
      const center = this.vertexCount;
      this._v(cx, y, cz, 0, 1, 0, color, glow);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * PI * 2;
        this._v(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r * ys, 0, 1, 0, color, glow);
      }
      for (let i = 0; i < segs; i++) {
        const a = center + 1 + i, b = center + 1 + ((i + 1) % segs);
        this.idx.push(center, a, b);
      }
    }
    addRing(cx, y, cz, rInner, rOuter, color, glow, segs) {
      segs = segs || 36;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * PI * 2, a1 = ((i + 1) / segs) * PI * 2;
        const p0 = [cx + Math.cos(a0) * rInner, y, cz + Math.sin(a0) * rInner];
        const p1 = [cx + Math.cos(a0) * rOuter, y, cz + Math.sin(a0) * rOuter];
        const p2 = [cx + Math.cos(a1) * rOuter, y, cz + Math.sin(a1) * rOuter];
        const p3 = [cx + Math.cos(a1) * rInner, y, cz + Math.sin(a1) * rInner];
        this._quadAt(p0, p1, p2, p3, [0, 1, 0], color, glow);
      }
    }
    addCylinder(cx, yBase, cz, rBottom, rTop, height, segs, color, glow, capColor, capGlow) {
      segs = segs || 8;
      const nY = rBottom - rTop;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * PI * 2, a1 = ((i + 1) / segs) * PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        let nl = Math.hypot(c0 * height, nY, s0 * height) || 1;
        const n0x = c0 * height / nl, n0y = nY / nl, n0z = s0 * height / nl;
        nl = Math.hypot(c1 * height, nY, s1 * height) || 1;
        const n1x = c1 * height / nl, n1y = nY / nl, n1z = s1 * height / nl;
        const base = this.vertexCount;
        this._v(cx + c0 * rBottom, yBase, cz + s0 * rBottom, n0x, n0y, n0z, color, glow);
        this._v(cx + c1 * rBottom, yBase, cz + s1 * rBottom, n1x, n1y, n1z, color, glow);
        this._v(cx + c1 * rTop, yBase + height, cz + s1 * rTop, n1x, n1y, n1z, color, glow);
        this._v(cx + c0 * rTop, yBase + height, cz + s0 * rTop, n0x, n0y, n0z, color, glow);
        this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      const cc = capColor || color, cg = capGlow === undefined ? (glow || 0) : capGlow;
      if (rTop > 0.001) {
        const center = this.vertexCount;
        this._v(cx, yBase + height, cz, 0, 1, 0, cc, cg);
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * PI * 2;
          this._v(cx + Math.cos(a) * rTop, yBase + height, cz + Math.sin(a) * rTop, 0, 1, 0, cc, cg);
        }
        for (let i = 0; i < segs; i++) this.idx.push(center, center + 1 + i, center + 1 + ((i + 1) % segs));
      }
      if (rBottom > 0.001) {
        const center = this.vertexCount;
        this._v(cx, yBase, cz, 0, -1, 0, cc, cg);
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * PI * 2;
          this._v(cx + Math.cos(a) * rBottom, yBase, cz + Math.sin(a) * rBottom, 0, -1, 0, cc, cg);
        }
        for (let i = 0; i < segs; i++) this.idx.push(center, center + 1 + ((i + 1) % segs), center + 1 + i);
      }
    }
    addSphere(cx, cy, cz, rx, ry, rz, segs, rings, color, glow) {
      segs = segs || 10; rings = rings || 6;
      const base = this.vertexCount;
      for (let i = 0; i <= rings; i++) {
        const lat = -PI / 2 + (i / rings) * PI;
        const cl = Math.cos(lat), sl = Math.sin(lat);
        for (let j = 0; j <= segs; j++) {
          const lon = (j / segs) * PI * 2;
          const dx = Math.cos(lon) * cl, dy = sl, dz = Math.sin(lon) * cl;
          let nx = dx / rx, ny = dy / ry, nz = dz / rz;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl; ny /= nl; nz /= nl;
          this._v(cx + dx * rx, cy + dy * ry, cz + dz * rz, nx, ny, nz, color, glow);
        }
      }
      for (let i = 0; i < rings; i++) {
        for (let j = 0; j < segs; j++) {
          const a = base + i * (segs + 1) + j;
          const b = a + 1;
          const c = a + segs + 1;
          const d = c + 1;
          this.idx.push(a, c, b, b, c, d);
        }
      }
    }
  }

  /* ============================================================
   *  四、地图场景构建
   * ============================================================ */
  const TILE = {
    W: { hx: 1.5, hz: 1.5, h: 2.8 },
    B: { hx: 1.5, hz: 1.5, h: 5.6 },
    C: { hx: 1.0, hz: 1.0, h: 1.35 },
    L: { hx: 1.22, hz: 0.46, h: 0.9 },
    P: { hx: 0.62, hz: 0.62, h: 4.0 },
    T: { hx: 0.45, hz: 0.45, h: 2.4 },
    R: { hx: 0.98, hz: 0.98, h: 1.35 },
    X: { hx: 1.38, hz: 1.38, h: 2.5 },
    M: { hx: 1.5, hz: 1.5, h: 3.6 },
    S: { hx: 1.5, hz: 1.5, h: 3.0 }
  };

  function windowStrips(B, x, z, T, P, style) {
    let levels, w, h, glow, inset = 1.495;
    if (style === 'tower' || style === 'station' || style === 'throne') {
      levels = [1.5, 3.0, 4.5]; w = 1.45; h = 0.46; glow = 0.95;
    } else if (style === 'temple') {
      levels = [2.0, 3.8]; w = 0.9; h = 0.5; glow = 0.55; inset = 1.11;
    } else if (style === 'adobe') {
      levels = [2.5, 4.3]; w = 0.7; h = 0.62; glow = 0.12;
    } else if (style === 'bunker') {
      levels = [2.0, 4.1]; w = 1.5; h = 0.28; glow = 0.35;
    } else {
      levels = [2.1, 4.0]; w = 1.15; h = 0.46; glow = 0.38;
    }
    for (let l = 0; l < levels.length; l++) {
      const y = levels[l];
      B.addBox(x + inset, y, z, 0.05, h, w, P.window, glow);
      B.addBox(x - inset, y, z, 0.05, h, w, P.window, glow);
      B.addBox(x, y, z + inset, w, h, 0.05, P.window, glow);
      B.addBox(x, y, z - inset, w, h, 0.05, P.window, glow);
    }
  }

  function drawWall(B, x, z, T, P) {
    const h = TILE.W.h, style = T.wallStyle;
    B.addBox(x, h / 2, z, 2.96, h, 2.96, P.wall, style === 'ice' ? 0.08 : 0.0);
    B.addBox(x, 0.16, z, 3.02, 0.32, 3.02, sh(P.wall, 0.68), 0);
    B.addBox(x, h + 0.09, z, 3.04, 0.18, 3.04, P.wallTop, 0);
    if (style === 'tech' || style === 'obsidian' || style === 'ice') {
      B.addBox(x, h - 0.38, z, 3.0, 0.08, 3.0, style === 'ice' ? P.glow : P.accent, 0.9);
    } else {
      B.addBox(x, h * 0.55, z, 2.99, 0.09, 2.99, sh(P.wall, 0.8), 0);
    }
    if (style === 'brick' || style === 'stone' || style === 'ruin' || style === 'dungeon') {
      B.addBox(x + 1.49, 1.55, z, 0.035, 0.42, 1.25, sh(P.wall, 1.16), 0);
      B.addBox(x, 1.55, z + 1.49, 1.25, 0.42, 0.035, sh(P.wall, 1.16), 0);
    }
    if (style === 'dungeon') {
      B.addBox(x, h + 0.42, z, 0.45, 0.48, 0.45, P.accent2, 1.2);
    }
  }

  function drawBuilding(B, x, z, T, P) {
    const style = T.buildingStyle;
    const H = TILE.B.h;
    if (style === 'temple') {
      B.addBox(x, 0.22, z, 3.02, 0.44, 3.02, P.wallTop, 0);
      B.addBox(x, 2.5, z, 2.2, 4.55, 2.2, P.building, 0.04);
      for (let sx = -1; sx <= 1; sx += 2) {
        for (let sz = -1; sz <= 1; sz += 2) {
          B.addBox(x + sx * 1.22, 2.7, z + sz * 1.22, 0.46, 5.3, 0.46, P.pillar, 0);
          B.addBox(x + sx * 1.22, 0.5, z + sz * 1.22, 0.62, 0.5, 0.62, P.accent, 0.15);
        }
      }
      B.addBox(x, 5.42, z, 3.06, 0.3, 3.06, P.roof, 0.05);
      B.addCylinder(x, 5.57, z, 2.25, 0.05, 1.55, 4, P.roof, 0.08, P.accent, 0.5);
      B.addBox(x, 7.05, z, 0.22, 0.55, 0.22, P.accent, 1.0);
      windowStrips(B, x, z, T, P, style);
      return;
    }
    if (style === 'throne') {
      B.addBox(x, 0.2, z, 3.02, 0.4, 3.02, sh(P.wall, 0.8), 0);
      B.addBox(x, 2.8, z, 2.35, 5.6, 2.35, P.building, 0.04);
      for (let sx = -1; sx <= 1; sx += 2) {
        for (let sz = -1; sz <= 1; sz += 2) {
          B.addBox(x + sx * 1.09, 3.2, z + sz * 1.09, 0.44, 6.4, 0.44, sh(P.building, 1.25), 0);
          B.addCylinder(x + sx * 1.09, 6.4, z + sz * 1.09, 0.34, 0.03, 1.25, 4, P.wallTop, 0.05);
        }
      }
      B.addBox(x, 3.0, z + 1.185, 0.16, 3.4, 0.05, P.accent2, 1.1);
      B.addBox(x, 3.0, z - 1.185, 0.16, 3.4, 0.05, P.accent2, 1.1);
      B.addBox(x, 5.2, z, 2.45, 0.28, 2.45, P.wallTop, 0.05);
      B.addBox(x, 5.95, z, 0.3, 1.0, 0.3, P.accent, 1.2);
      return;
    }
    // 通用主体
    B.addBox(x, 0.18, z, 3.04, 0.36, 3.04, sh(P.wall, 0.68), 0);
    B.addBox(x, H / 2, z, 2.98, H, 2.98, P.building, style === 'station' ? 0.04 : 0);
    windowStrips(B, x, z, T, P, style);

    if (style === 'tower') {
      B.addBox(x, H + 0.15, z, 3.06, 0.3, 3.06, P.roof, 0);
      B.addBox(x, H + 0.38, z, 2.5, 0.16, 2.5, P.accent, 1.0);
      B.addBox(x + 0.7, H + 1.1, z - 0.6, 0.1, 1.5, 0.1, P.metal, 0);
      B.addBox(x + 0.7, H + 1.9, z - 0.6, 0.2, 0.2, 0.2, P.accent2, 1.3);
      B.addBox(x - 1.36, 3.0, z - 0.3, 0.14, 2.8, 0.6, P.accent, 1.1);
    } else if (style === 'station') {
      B.addBox(x, H + 0.14, z, 3.04, 0.28, 3.04, P.roof, 0);
      B.addBox(x, H + 0.32, z, 2.7, 0.1, 2.7, P.glow, 1.1);
      B.addCylinder(x + 0.5, H + 0.38, z - 0.5, 0.35, 0.28, 0.6, 8, P.metal, 0.05);
      B.addCylinder(x - 0.6, H + 0.38, z + 0.4, 0.18, 0.12, 0.9, 6, P.pillar, 0.05);
    } else if (style === 'bunker') {
      B.addBox(x, H + 0.2, z, 3.1, 0.4, 3.1, P.roof, 0);
      for (let sx = -1; sx <= 1; sx += 2) {
        B.addBox(x + sx * 1.35, H + 0.48, z, 0.22, 0.35, 2.9, P.wallTop, 0);
        B.addBox(x, H + 0.48, z + sx * 1.35, 2.9, 0.35, 0.22, P.wallTop, 0);
      }
      B.addBox(x, H - 0.55, z, 3.0, 0.12, 3.0, P.accent, 0.8);
    } else if (style === 'adobe') {
      B.addBox(x, H + 0.13, z, 3.06, 0.26, 3.06, P.roof, 0);
      B.addBox(x - 0.6, H + 0.55, z + 0.5, 1.2, 0.6, 1.2, sh(P.building, 1.08), 0);
      B.addBox(x + 0.75, H + 0.7, z - 0.55, 0.16, 1.2, 0.16, P.metal, 0);
      B.addBox(x + 0.75, H + 1.35, z - 0.55, 0.34, 0.12, 0.34, P.accent2, 1.0);
      B.addBox(x + 1.49, 1.0, z, 0.04, 1.6, 1.0, sh(P.roof, 0.8), 0);
      B.addBox(x - 1.49, 1.0, z, 0.04, 1.6, 1.0, sh(P.roof, 0.8), 0);
    } else if (style === 'factory') {
      B.addBox(x, H + 0.16, z, 3.06, 0.32, 3.06, P.roof, 0);
      B.addCylinder(x - 0.7, H + 0.3, z - 0.6, 0.34, 0.28, 1.5, 8, P.metal, 0.03);
      B.addCylinder(x - 0.7, H + 1.8, z - 0.6, 0.36, 0.36, 0.16, 8, P.accent, 1.0);
      B.addBox(x + 0.7, H + 0.55, z + 0.5, 0.9, 0.8, 0.9, P.metal, 0);
      B.addBox(x + 0.7, H + 1.0, z + 0.5, 1.0, 0.12, 1.0, P.accent, 0.8);
      B.addBox(x, 4.7, z + 1.5, 2.3, 0.14, 0.06, P.rust || P.accent, 0.5);
    } else if (style === 'warehouse') {
      B.addBox(x, H + 0.17, z, 3.06, 0.34, 3.06, P.roof, 0);
      B.addBox(x, H + 0.52, z + 1.25, 2.6, 0.5, 0.25, P.wallTop, 0);
      B.addBox(x, H + 0.52, z - 1.25, 2.6, 0.5, 0.25, P.wallTop, 0);
      B.addBox(x, 1.2, z + 1.495, 1.5, 2.2, 0.05, P.metal, 0.02);
      B.addBox(x, 2.35, z + 1.5, 1.56, 0.12, 0.07, P.accent, 0.9);
    } else if (style === 'arena') {
      B.addBox(x, H + 0.15, z, 3.06, 0.3, 3.06, P.roof, 0);
      for (let sx = -1; sx <= 1; sx += 2) {
        B.addBox(x + sx * 1.1, H + 0.45, z, 0.55, 0.45, 0.35, P.wall, 0);
        B.addBox(x, H + 0.45, z + sx * 1.1, 0.35, 0.45, 0.55, P.wall, 0);
      }
      B.addBox(x + 1.5, 3.6, z, 0.05, 2.1, 0.9, P.accent2, 0.45);
      B.addBox(x - 1.5, 3.6, z, 0.05, 2.1, 0.9, P.accent2, 0.45);
      B.addBox(x, 3.6, z + 1.5, 0.9, 2.1, 0.05, P.accent, 0.45);
    } else if (style === 'obsidian') {
      B.addBox(x, H + 0.16, z, 3.06, 0.32, 3.06, P.roof, 0);
      B.addBox(x, 3.0, z, 3.02, 0.1, 3.02, P.accent, 0.9);
      for (let sx = -1; sx <= 1; sx += 2) {
        B.addCylinder(x + sx * 1.05, H + 0.28, z - 0.8, 0.38, 0.02, 1.1 + (sx + 1) * 0.35, 4, P.wallTop, 0.05);
      }
    } else if (style === 'block') {
      B.addBox(x, H + 0.15, z, 3.06, 0.3, 3.06, P.roof, 0);
      B.addBox(x - 0.7, H + 0.48, z + 0.6, 1.1, 0.4, 1.1, P.metal, 0);
      B.addBox(x + 0.8, H + 0.85, z - 0.5, 0.12, 1.1, 0.12, P.metal, 0);
      B.addBox(x + 0.8, H + 1.45, z - 0.5, 0.24, 0.18, 0.24, P.accent, 1.1);
    } else {
      B.addBox(x, H + 0.14, z, 3.06, 0.28, 3.06, P.roof, 0);
      B.addBox(x - 0.65, H + 0.5, z, 1.1, 0.45, 1.0, sh(P.roof, 1.3), 0);
    }
  }

  function drawCrate(B, x, z, T, P, rng) {
    const style = T.crateStyle;
    if (style === 'crystal') {
      B.addCylinder(x, 0, z, 0.92, 0.78, 0.3, 7, P.rock, 0.02);
      const cols = [P.accent, P.accent2, P.glow, mix(P.accent, P.glow, 0.5)];
      const heights = [1.55, 1.25, 1.75, 1.05];
      for (let i = 0; i < 4; i++) {
        const a = i * (PI / 2) + 0.45 + rng() * 0.4;
        const r = i === 0 ? 0 : 0.36;
        const cxp = x + Math.cos(a) * r, czp = z + Math.sin(a) * r;
        const hh = heights[i] + rng() * 0.2;
        B.addCylinder(cxp, 0.25, czp, 0.34 + (i === 0 ? 0.12 : 0), 0.03, hh, 5, cols[i % cols.length], 0.75 + 0.12 * i);
      }
      return;
    }
    if (style === 'tech') {
      B.addBox(x, 0.1, z, 2.02, 0.2, 2.02, P.metal, 0);
      B.addBox(x, 0.78, z, 1.9, 1.2, 1.9, P.crate, 0.03);
      B.addBox(x, 1.43, z, 1.94, 0.12, 1.94, P.crateTop, 0.05);
      B.addBox(x, 0.98, z, 1.96, 0.08, 1.96, P.accent, 0.95);
      B.addBox(x, 0.2, z, 1.6, 0.06, 1.6, P.accent, 0.7);
      B.addBox(x, 0.82, z + 0.96, 0.7, 0.5, 0.03, P.glow, 0.8);
      B.addBox(x, 0.82, z - 0.96, 0.7, 0.5, 0.03, P.glow, 0.8);
      return;
    }
    const size = 1.78, h = 1.35;
    B.addBox(x, h / 2, z, size, h, size, P.crate, 0);
    B.addBox(x, 0.08, z, size + 0.08, 0.16, size + 0.08, P.metal, 0);
    B.addBox(x, h - 0.08, z, size + 0.08, 0.16, size + 0.08, P.crateTop, 0);
    B.addBox(x, h / 2, z, size + 0.05, 0.15, size + 0.05, P.crateTop, 0);
    B.addBox(x - size / 2 - 0.01, h / 2, z, 0.06, h, 0.2, P.crateTop, 0);
    B.addBox(x + size / 2 + 0.01, h / 2, z, 0.06, h, 0.2, P.crateTop, 0);
    B.addBox(x, h / 2, z + size / 2 + 0.01, 0.2, h, 0.06, P.crateTop, 0);
    B.addBox(x, h / 2, z - size / 2 - 0.01, 0.2, h, 0.06, P.crateTop, 0);
  }

  function drawBarrier(B, x, z, T, P) {
    const style = T.barrierStyle;
    if (style === 'sandbag') {
      const cols = [P.barrier, sh(P.barrier, 0.88), sh(P.barrier, 1.1)];
      for (let i = -1; i <= 1; i++) {
        B.addBox(x + i * 0.82, 0.37, z, 0.8, 0.74, 0.86, cols[(i + 1) % 3], 0);
      }
      for (let i = -1; i <= 1; i += 2) {
        B.addBox(x + i * 0.43, 0.83, z + 0.05, 0.8, 0.18, 0.8, sh(P.barrier, 1.16), 0);
      }
      return;
    }
    if (style === 'marble') {
      B.addBox(x, 0.1, z, 2.5, 0.2, 0.72, P.accent, 0.15);
      B.addBox(x, 0.5, z, 2.4, 0.72, 0.56, P.barrier, 0.02);
      B.addBox(x, 0.9, z, 2.5, 0.13, 0.68, P.wallTop, 0.03);
      B.addBox(x, 0.52, z + 0.29, 1.5, 0.2, 0.03, P.accent, 0.55);
      B.addBox(x, 0.52, z - 0.29, 1.5, 0.2, 0.03, P.accent, 0.55);
      return;
    }
    if (style === 'tech') {
      B.addBox(x, 0.08, z, 2.5, 0.16, 0.7, P.metal, 0);
      B.addBox(x, 0.5, z, 2.42, 0.74, 0.54, P.barrier, 0.02);
      B.addBox(x, 0.9, z, 2.46, 0.1, 0.64, P.accent, 1.0);
      B.addBox(x, 0.48, z + 0.28, 1.7, 0.18, 0.035, P.glow, 0.85);
      B.addBox(x, 0.48, z - 0.28, 1.7, 0.18, 0.035, P.glow, 0.85);
      return;
    }
    // concrete
    B.addBox(x, 0.1, z, 2.5, 0.2, 0.66, sh(P.barrier, 0.75), 0);
    B.addBox(x, 0.5, z, 2.42, 0.68, 0.5, P.barrier, 0);
    B.addBox(x, 0.9, z, 2.5, 0.14, 0.62, P.wallTop, 0);
    B.addBox(x - 0.7, 0.52, z + 0.255, 0.7, 0.16, 0.035, P.accent, 0.45);
    B.addBox(x + 0.7, 0.52, z - 0.255, 0.7, 0.16, 0.035, P.accent, 0.45);
  }

  function drawPillar(B, x, z, T, P) {
    B.addBox(x, 0.2, z, 1.3, 0.4, 1.3, sh(P.pillar, 0.78), 0);
    B.addBox(x, 0.44, z, 1.08, 0.12, 1.08, P.wallTop, 0);
    B.addCylinder(x, 0.5, z, 0.5, 0.45, 3.0, 10, P.pillar, T.wallStyle === 'marble' ? 0.02 : 0);
    if (T.wallStyle === 'tech' || T.wallStyle === 'obsidian') {
      B.addCylinder(x, 2.75, z, 0.53, 0.53, 0.14, 10, P.glow, 0.95);
      B.addCylinder(x, 1.1, z, 0.52, 0.52, 0.08, 10, P.accent, 0.8);
    } else {
      B.addCylinder(x, 3.25, z, 0.5, 0.5, 0.12, 10, sh(P.pillar, 0.86), 0);
    }
    B.addBox(x, 3.66, z, 1.18, 0.22, 1.18, P.wallTop, 0);
    B.addBox(x, 3.87, z, 1.34, 0.26, 1.34, P.pillar, 0);
  }

  function drawTree(B, x, z, T, P, rng) {
    const style = T.treeStyle;
    if (style === 'pine') {
      B.addCylinder(x, 0, z, 0.24, 0.16, 1.7, 6, P.trunk, 0);
      B.addCylinder(x, 1.15, z, 1.35, 0.03, 1.55, 7, P.leaf, 0.03);
      B.addCylinder(x, 2.2, z, 1.05, 0.03, 1.5, 7, sh(P.leaf, 1.14), 0.03);
      B.addCylinder(x, 3.15, z, 0.76, 0.02, 1.35, 7, sh(P.leaf, 1.28), 0.04);
      B.addCylinder(x, 3.45, z, 0.38, 0.02, 0.8, 6, P.wallTop, 0.15);
      return;
    }
    if (style === 'palm') {
      B.addCylinder(x, 0, z, 0.26, 0.17, 3.3, 7, P.trunk, 0);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * PI * 2 + 0.3;
        const len = 2.0 + (i % 2) * 0.35;
        const ox = Math.cos(a) * (len * 0.46), oz = -Math.sin(a) * (len * 0.46);
        B.addBoxRot(x + ox, 3.55 - (i % 2) * 0.12, z + oz, len, 0.08, 0.38, i % 2 ? P.leaf : sh(P.leaf, 1.15), 0, 0, a, -0.3);
      }
      B.addSphere(x, 3.42, z, 0.42, 0.38, 0.42, 7, 4, sh(P.leaf, 0.9), 0);
      B.addSphere(x, 3.35, z, 0.2, 0.18, 0.2, 6, 3, P.accent, 0.2);
      return;
    }
    if (style === 'dead') {
      B.addCylinder(x, 0, z, 0.26, 0.17, 2.7, 6, P.trunk, 0);
      const angs = [0.4, 1.9, 3.4, 4.9];
      for (let i = 0; i < 4; i++) {
        const a = angs[i];
        const tilt = i % 2 ? 0.85 : -0.75;
        const len = 1.25 + (i % 2) * 0.3;
        B.addBoxRot(x + Math.cos(a) * len * 0.42, 2.55 + (i % 2) * 0.35, z - Math.sin(a) * len * 0.42,
          len, 0.13, 0.13, P.trunk, 0, 0, a, tilt);
      }
      B.addBoxRot(x, 3.25, z, 0.14, 1.0, 0.14, P.trunk, 0, 0, 0.6, 0.25);
      return;
    }
    if (style === 'crystal') {
      B.addCylinder(x, 0, z, 0.72, 0.58, 0.28, 7, P.rock, 0.02);
      const cols = [P.glow, P.accent, P.accent2, mix(P.accent, P.wallTop, 0.35)];
      for (let i = 0; i < 4; i++) {
        const a = i * 1.6 + 0.4;
        const r = i === 0 ? 0 : 0.35;
        const hh = i === 0 ? 2.25 : 1.25 + rng() * 0.5;
        B.addCylinder(x + Math.cos(a) * r, 0.22, z + Math.sin(a) * r, 0.3 + (i === 0 ? 0.13 : 0), 0.025, hh, 5, cols[i], i === 0 ? 0.95 : 0.7);
      }
      return;
    }
    if (style === 'gold') {
      B.addCylinder(x, 0, z, 0.28, 0.2, 2.8, 7, P.trunk, 0.03);
      B.addSphere(x, 3.35, z, 1.22, 0.98, 1.22, 9, 5, P.leaf, 0.28);
      B.addSphere(x + 0.62, 3.0, z - 0.35, 0.78, 0.62, 0.78, 7, 4, sh(P.leaf, 1.15), 0.32);
      B.addSphere(x - 0.58, 3.15, z + 0.42, 0.72, 0.6, 0.72, 7, 4, sh(P.leaf, 1.25), 0.36);
      B.addSphere(x + 0.1, 4.1, z + 0.1, 0.28, 0.28, 0.28, 6, 3, P.wallTop, 1.0);
      return;
    }
    // leafy
    B.addCylinder(x, 0, z, 0.28, 0.2, 2.65, 7, P.trunk, 0);
    B.addSphere(x, 3.35, z, 1.28, 1.02, 1.28, 9, 5, P.leaf, 0);
    B.addSphere(x + 0.62, 2.95, z - 0.35, 0.8, 0.64, 0.8, 7, 4, sh(P.leaf, 1.16), 0);
    B.addSphere(x - 0.58, 3.08, z + 0.42, 0.74, 0.6, 0.74, 7, 4, sh(P.leaf, 0.84), 0);
    B.addSphere(x + 0.05, 4.02, z + 0.12, 0.56, 0.46, 0.56, 7, 4, sh(P.leaf, 1.28), 0);
  }

  function drawRock(B, x, z, T, P, rng) {
    B.addSphere(x, 0.54, z, 1.04, 0.82, 0.98, 8, 5, P.rock, 0.01);
    B.addSphere(x + 0.62, 0.34, z + 0.32, 0.56, 0.48, 0.58, 7, 4, sh(P.rock, 1.14), 0.01);
    B.addSphere(x - 0.55, 0.3, z - 0.35, 0.48, 0.4, 0.52, 7, 4, sh(P.rock, 0.86), 0.01);
    if (rng() > 0.45) B.addSphere(x - 0.15, 1.1, z + 0.25, 0.32, 0.26, 0.32, 6, 3, sh(P.rock, 1.25), 0.02);
  }

  function drawContainer(B, x, z, T, P) {
    const W = 2.74, H = 2.45, D = 2.74;
    B.addBox(x, 0.09, z, W + 0.08, 0.18, D + 0.08, sh(P.metal, 0.7), 0);
    B.addBox(x, H / 2 + 0.18, z, W, H, D, P.container, 0.01);
    B.addBox(x, H + 0.09, z, W + 0.08, 0.18, D + 0.08, sh(P.container, 0.72), 0);
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        B.addBox(x + sx * (W / 2 - 0.07), H / 2 + 0.18, z + sz * (D / 2 - 0.07), 0.18, H + 0.14, 0.18, sh(P.metal, 0.75), 0);
      }
    }
    for (let i = -2; i <= 2; i++) {
      const off = i * 0.5;
      B.addBox(x + (W / 2 + 0.02), H / 2 + 0.18, z + off, 0.06, H - 0.3, 0.1, sh(P.container, 0.82), 0);
      B.addBox(x - (W / 2 + 0.02), H / 2 + 0.18, z + off, 0.06, H - 0.3, 0.1, sh(P.container, 0.82), 0);
      B.addBox(x + off, H / 2 + 0.18, z + (D / 2 + 0.02), 0.1, H - 0.3, 0.06, sh(P.container, 0.82), 0);
      B.addBox(x + off, H / 2 + 0.18, z - (D / 2 + 0.02), 0.1, H - 0.3, 0.06, sh(P.container, 0.82), 0);
    }
    B.addBox(x, 1.45, z + (D / 2 + 0.045), 0.86, 0.56, 0.05, P.accent, 0.55);
    B.addBox(x, 1.45, z - (D / 2 + 0.045), 0.86, 0.56, 0.05, P.accent, 0.55);
  }

  function drawMetal(B, x, z, T, P) {
    const H = TILE.M.h;
    B.addBox(x, H / 2, z, 2.96, H, 2.96, P.metal, 0.02);
    B.addBox(x, 0.2, z, 3.02, 0.4, 3.02, sh(P.metal, 0.62), 0);
    B.addBox(x, H + 0.1, z, 3.04, 0.2, 3.04, P.wallTop, 0);
    B.addBox(x, H * 0.52, z, 2.99, 0.14, 2.99, sh(P.accent, 0.8), 0.5);
    B.addBox(x, H * 0.78, z, 3.0, 0.09, 3.0, P.accent, 0.85);
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        B.addBox(x + sx * 1.34, H / 2, z + sz * 1.34, 0.26, H, 0.26, P.wallTop, 0);
      }
    }
    B.addBox(x + 1.48, 1.7, z, 0.05, 0.55, 1.5, P.window, 0.35);
    B.addBox(x - 1.48, 1.7, z, 0.05, 0.55, 1.5, P.window, 0.35);
    B.addBox(x, 1.7, z + 1.48, 1.5, 0.55, 0.05, P.window, 0.35);
    B.addBox(x, 1.7, z - 1.48, 1.5, 0.55, 0.05, P.window, 0.35);
  }

  /* ---------- 远景 ---------- */
  function addBackdrop(B, T, P, rng) {
    const style = T.backdrop;
    const R = MAP_DATA.HALF;
    const TAU = PI * 2;

    if (style === 'mountains' || style === 'mountainsSnow') {
      const snow = style === 'mountainsSnow';
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU + (rng() - 0.5) * 0.22;
        const r = 60 + rng() * 28;
        const baseR = 16 + rng() * 13, h = 22 + rng() * 26;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        const col = sh(mix(P.groundB, P.wall, 0.22 + rng() * 0.2), 0.74);
        B.addCylinder(cx, -2, cz, baseR, 0.4, h, 7, col, 0);
        if (snow) {
          B.addCylinder(cx, -2 + h * 0.66, cz, baseR * 0.34, 0.35, h * 0.34, 7, P.wallTop, 0.05);
        } else {
          B.addCylinder(cx, -2 + h * 0.72, cz, baseR * 0.28, 0.3, h * 0.28, 7, sh(col, 1.35), 0);
        }
      }
      return;
    }
    if (style === 'dunes') {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + rng() * 0.3;
        const r = 50 + rng() * 26;
        const col = mix(P.groundA, P.groundB, rng());
        B.addSphere(Math.cos(a) * r, -2 + rng() * 2, Math.sin(a) * r, 20 + rng() * 14, 5 + rng() * 5, 15 + rng() * 10, 10, 4, col, 0.02);
      }
      return;
    }
    if (style === 'forest') {
      for (let i = 0; i < 72; i++) {
        const a = rng() * TAU, r = 40 + rng() * 34;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        const s = 0.8 + rng() * 0.9;
        B.addCylinder(cx, -1, cz, 0.4 * s, 0.25 * s, 4.5 * s, 5, P.trunk, 0);
        B.addSphere(cx, 4.8 * s, cz, 2.4 * s, 1.8 * s, 2.4 * s, 7, 4, sh(P.leaf, 0.7 + rng() * 0.35), 0.02);
        B.addSphere(cx + 1.2 * s, 3.8 * s, cz - 0.6 * s, 1.4 * s, 1.1 * s, 1.4 * s, 6, 3, sh(P.leaf, 0.65 + rng() * 0.3), 0.02);
      }
      return;
    }
    if (style === 'factory') {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + rng() * 0.4, r = 48 + rng() * 26;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        const h = 20 + rng() * 18, rad = 2.2 + rng() * 1.6;
        B.addCylinder(cx, -2, cz, rad, rad * 0.62, h, 9, sh(P.metal, 0.85), 0.02);
        B.addCylinder(cx, h - 2.2, cz, rad * 0.7, rad * 0.7, 0.6, 9, P.accent, 0.9);
        B.addCylinder(cx, h - 1.6, cz, rad * 0.58, rad * 0.6, 1.6, 9, sh(P.metal, 0.6), 0);
      }
      for (let i = 0; i < 6; i++) {
        const a = rng() * TAU, r = 42 + rng() * 16;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r, h = 7 + rng() * 4, rad = 6 + rng() * 3;
        B.addCylinder(cx, -1, cz, rad, rad, h, 10, sh(P.wall, 0.82), 0.02);
        B.addCylinder(cx, h - 1, cz, rad * 0.9, 2, h * 0.34, 10, sh(P.metal, 0.9), 0.02);
      }
      return;
    }
    if (style === 'skyline') {
      for (let i = 0; i < 34; i++) {
        const a = (i / 34) * TAU + rng() * 0.13, r = 52 + rng() * 34;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        const w = 8 + rng() * 8, d = 8 + rng() * 8, h = 20 + rng() * 38;
        const base = sh(P.building, 0.55 + rng() * 0.35);
        B.addBox(cx, h / 2 - 1, cz, w, h, d, base, 0.04);
        B.addBox(cx, h - 0.6, cz, w * 0.7, 0.5, d * 0.7, P.roof, 0.03);
        const rows = 3 + Math.floor(rng() * 4);
        for (let k = 0; k < rows; k++) {
          const y = 4 + (k / rows) * (h - 8);
          const col = (i + k) % 3 === 0 ? P.accent : P.window;
          B.addBox(cx, y, cz + d / 2 + 0.05, w * 0.55, 0.5, 0.08, col, 0.85);
          B.addBox(cx + w / 2 + 0.05, y, cz, 0.08, 0.5, d * 0.5, col, 0.7);
        }
        if (i % 5 === 0) B.addCylinder(cx, h, cz, 0.4, 0.12, 7 + rng() * 6, 5, P.metal, 0.05);
      }
      return;
    }
    if (style === 'ruins') {
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU + rng() * 0.25, r = 42 + rng() * 22;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        const col = mix(P.pillar, P.wall, rng());
        const h = 6 + rng() * 13, rad = 1.2 + rng() * 1.1;
        B.addCylinder(cx, -1, cz, rad, rad * 0.9, h, 9, col, 0);
        B.addBox(cx, h - 0.6, cz, rad * 2.6, 0.7, rad * 2.6, sh(col, 0.86), 0);
        if (i % 3 === 0) B.addBox(cx, h + 0.3, cz, rad * 1.4, 0.8, rad * 1.4, P.accent, 0.45);
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.5, r = 46, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        const col = mix(P.wall, P.pillar, 0.4);
        B.addBox(cx - 2.6, 5.5, cz, 2.2, 12, 2.2, col, 0);
        B.addBox(cx + 2.6, 5.5, cz, 2.2, 12, 2.2, col, 0);
        B.addBox(cx, 12.2, cz, 8.2, 1.8, 2.4, sh(col, 0.9), 0);
      }
      return;
    }
    if (style === 'volcano') {
      const vx = 28, vz = -72;
      B.addCylinder(vx, -3, vz, 46, 6.5, 44, 12, sh(P.rock, 0.85), 0.02);
      B.addCylinder(vx + 8, -3, vz + 9, 24, 3, 20, 10, sh(P.rock, 0.72), 0.03);
      B.addDisc(vx, 41.2, vz, 6.2, P.hazard, 1.5, 22);
      B.addCylinder(vx, 41, vz, 5.2, 1.2, 4, 8, P.hazard, 1.3);
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        B.addBoxRot(vx - 2 - t * 8, 38 - t * 34, vz + 5 + t * 17, 2.8 + t * 2.2, 0.45, 2.2 + t * 2.4, P.hazard, 1.15, 0, 0.35 + t * 0.25, -0.25);
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.4, r = 58 + rng() * 20;
        B.addCylinder(Math.cos(a) * r, -2, Math.sin(a) * r, 16 + rng() * 8, 0.5, 14 + rng() * 14, 7, sh(P.rock, 0.62), 0);
      }
      return;
    }
    if (style === 'harbor') {
      const water = mix(P.hazard, P.accent2, 0.38);
      const ext = R + 55, inner = R + 0.9, w = ext - inner, mid = (ext + inner) / 2, y = 0.11;
      B.addQuadY(0, y, -(mid + 0.0), ext * 2, w, water, 0.22);
      B.addQuadY(0, y, mid, ext * 2, w, water, 0.22);
      B.addQuadY(-(mid + 0.0), y, 0, w, ext * 2, water, 0.22);
      B.addQuadY(mid, y, 0, w, ext * 2, water, 0.22);
      for (let i = 0; i < 12; i++) {
        const x = -ext + 8 + i * 9.5;
        B.addQuadY(x, y + 0.02, -(inner + 3 + (i % 3) * 4), 4.5, 0.35, mix(water, P.wallTop, 0.55), 0.3);
        B.addQuadY(x, y + 0.02, inner + 4 + ((i + 1) % 3) * 4, 4.5, 0.35, mix(water, P.wallTop, 0.55), 0.3);
      }
      for (let i = 0; i < 4; i++) {
        const cx = i % 2 ? 44 : -44, cz = i < 2 ? -40 : 40;
        for (let sx = -1; sx <= 1; sx += 2) {
          B.addBox(cx + sx * 2.4, 8, cz, 1.0, 18, 1.0, P.accent, 0.05);
          B.addBox(cx + sx * 2.4, 0.6, cz, 3.2, 0.8, 3.2, P.metal, 0);
        }
        B.addBoxRot(cx, 17, cz, 25, 1.1, 1.3, P.accent, 0.08, 0, 0, 0.16);
        B.addBox(cx + 8, 10, cz, 0.16, 9.5, 0.16, P.metal, 0);
        B.addBox(cx + 8, 5.4, cz, 3.0, 1.6, 3.0, P.container, 0.02);
        B.addBox(cx - 9, 19, cz, 1.4, 1.6, 2.6, P.window, 0.7);
      }
      for (let i = 0; i < 18; i++) {
        const a = rng() * TAU, r = 39 + rng() * 14;
        const w = 6 + Math.floor(rng() * 4), d = 3.4, h = 3.6 + Math.floor(rng() * 3) * 1.8;
        B.addBox(Math.cos(a) * r, h / 2 + 0.1, Math.sin(a) * r, w, h, d, mix(P.container, P.metal, rng() * 0.6), 0.02);
      }
      return;
    }
    if (style === 'catacomb') {
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU + rng() * 0.2, r = 43 + rng() * 22;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        const h = 12 + rng() * 16, rad = 2 + rng() * 1.6;
        const col = mix(P.wall, P.rock, rng());
        B.addBox(cx, h / 2 - 1, cz, rad * 2.2, h, rad * 2.2, col, 0);
        B.addBox(cx, h + 0.3, cz, rad * 2.8, 0.9, rad * 2.8, sh(col, 1.2), 0);
        if (i % 2 === 0) B.addBox(cx, h + 1.1, cz, 0.8, 0.9, 0.8, P.accent2, 1.2);
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.4, r = 48, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        B.addBoxRot(cx, 13, cz, 15, 2.2, 2.2, sh(P.wall, 0.9), 0, 0, -(a + PI / 2), 0);
        B.addBoxRot(cx, 17.5, cz, 15, 1.0, 2.6, P.wallTop, 0, 0, -(a + PI / 2), 0);
      }
      return;
    }
    if (style === 'clouds') {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + rng() * 0.3, r = 56 + rng() * 32;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = 5 + rng() * 14;
        const col = mix(P.cloudColor || [1, 1, 1], P.wallTop, 0.2 + rng() * 0.3);
        for (let k = 0; k < 5; k++) {
          const ox = (rng() - 0.5) * 22, oz = (rng() - 0.5) * 22;
          B.addSphere(cx + ox, cy + (rng() - 0.3) * 4, cz + oz, 8 + rng() * 9, 4 + rng() * 3.5, 8 + rng() * 8, 8, 4, col, 0.16);
        }
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.3, r = 48 + rng() * 14;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        B.addCylinder(cx, -18, cz, 0.6, 11 + rng() * 3, 15, 7, sh(P.rock, 0.9), 0.02);
        B.addDisc(cx, -2.8, cz, 10.5, P.groundA, 0.05, 16);
        B.addBox(cx, 0.2, cz, 2.2, 6, 2.2, P.pillar, 0.04);
        B.addBox(cx, 3.5, cz, 3.2, 0.5, 3.2, P.accent, 0.5);
      }
      return;
    }
    if (style === 'space') {
      B.addSphere(42, 32, -92, 21, 21, 21, 18, 11, [0.18, 0.29, 0.5], 0.3);
      B.addSphere(39, 37, -84, 5, 2.2, 1.6, 9, 5, [0.5, 0.36, 0.25], 0.15);
      B.addSphere(-52, 24, 66, 7, 7, 7, 12, 7, [0.46, 0.48, 0.55], 0.25);
      B.addSphere(-52, 24, 66, 2.2, 2.2, 2.2, 8, 4, [0.3, 0.32, 0.4], 0.1);
      for (let i = 0; i < 20; i++) {
        const a = rng() * TAU, r = 40 + rng() * 36, y = 8 + rng() * 26;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        const w = 2 + rng() * 7;
        B.addBoxRot(cx, y, cz, w, 0.35 + rng() * 0.5, 1 + rng() * 2, mix(P.metal, P.accent2, rng() * 0.5), 0.1, 0, rng() * 3, rng() * 0.6 - 0.3);
        if (i % 3 === 0) B.addBox(cx, y, cz, 0.2, 0.2, 0.2, P.accent, 1.5);
      }
      return;
    }
    if (style === 'colosseum' || style === 'castle') {
      if (style === 'colosseum') {
        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * TAU, r = 50;
          const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
          const broken = i % 7 === 3 || i % 7 === 4;
          const h = broken ? 9 + rng() * 2 : 13 + rng() * 3;
          const ry = -(a + PI / 2);
          B.addBoxRot(cx, h / 2 - 1, cz, 13.2, h, 1.8, sh(P.wall, 0.78 + rng() * 0.12), 0, 0, ry, 0);
          if (!broken) B.addBoxRot(cx, h + 0.2, cz, 13.6, 0.9, 2.3, P.wallTop, 0, 0, ry, 0);
          if (i % 2 === 0) B.addBoxRot(cx, h * 0.62, cz, 2.4, h * 0.35, 2.05, sh(P.roof, 0.75), 0, 0, ry, 0);
        }
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + 0.25, r = 52;
          const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
          B.addBox(cx, 9.5, cz, 4.2, 21, 4.2, sh(P.wall, 0.9), 0);
          B.addCylinder(cx, 20, cz, 3.4, 0.2, 4.2, 4, P.roof, 0.03);
          B.addBox(cx, 24.5, cz, 0.25, 2.0, 0.25, P.accent, 1.2);
        }
        return;
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + 0.2, r = 55 + rng() * 14;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        const w = 9 + rng() * 4, h = 22 + rng() * 16;
        B.addBox(cx, h / 2 - 1, cz, w, h, w, sh(P.metal, 0.72 + rng() * 0.15), 0.02);
        B.addCylinder(cx, h - 1, cz, w * 0.78, 0.2, w * 0.9, 4, sh(P.roof, 0.85), 0.03);
        B.addBox(cx, h * 0.7, cz + w / 2 + 0.05, w * 0.28, 1.1, 0.08, P.accent, 0.9);
        B.addBox(cx, h + w * 0.65, cz, 0.2, 2.4, 0.2, P.accent, 1.2);
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU, r = 48;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        B.addBoxRot(cx, 3.2, cz, 20, 7, 2.4, sh(P.wall, 0.7), 0, 0, -(a + PI / 2), 0);
        B.addBoxRot(cx, 7.0, cz, 20.4, 0.7, 2.8, P.wallTop, 0, 0, -(a + PI / 2), 0);
      }
      return;
    }
    if (style === 'crystals') {
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * TAU + rng() * 0.3, r = 43 + rng() * 44;
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        const h = 12 + rng() * 28, rad = 1.8 + rng() * 3.8;
        const bright = i % 3 === 0;
        const col = bright ? mix(P.glow, P.accent2, rng() * 0.5) : mix(P.wallTop, P.accent, rng() * 0.35);
        B.addCylinder(cx, -3, cz, rad, 0.05, h, 5, col, bright ? 0.85 : 0.12);
        if (i % 4 === 0) {
          B.addCylinder(cx + 3, -3, cz + 2, rad * 0.6, 0.04, h * 0.55, 5, mix(P.glow, P.accent, 0.3), 0.75);
        }
      }
      for (let i = 0; i < 10; i++) {
        const a = rng() * TAU, r = 40 + rng() * 25, y = 10 + rng() * 20;
        B.addSphere(Math.cos(a) * r, y, Math.sin(a) * r, 2 + rng() * 3, 1.2 + rng() * 1.8, 2 + rng() * 3, 5, 3, sh(P.rock, 0.85), 0.25);
      }
      return;
    }
  }

  function makeEnv(map) {
    const T = map.theme;
    return {
      skyTop: C(T.skyTop), skyHorizon: C(T.skyHorizon), skyBottom: C(T.skyBottom),
      sunColor: C(T.sunColor), sunDir: v3norm(T.sunDir), ambient: C(T.ambient),
      fogColor: C(T.fogColor), fogDensity: T.fogDensity,
      cloudColor: C(T.cloudColor || '#ffffff'), cloudOpacity: T.cloudOpacity || 0,
      stars: T.stars || 0, sunStrength: T.sunStrength === undefined ? 1 : T.sunStrength,
      weather: T.weather || 'none', weatherColor: C(T.weatherColor || '#ffffff')
    };
  }

  /**
   * 构建整张地图
   * @returns {{mesh:Object, env:Object, solids:Array, map:Object}}
   */
  function buildMapScene(map, renderer) {
    const T = map.theme;
    const B = new MeshBuilder();
    const solids = [];
    const rng = makeRng(hashStr(map.id) + 1337);
    const half = MAP_DATA.HALF, CELL = MAP_DATA.CELL;
    const P = {};
    ['wall', 'wallTop', 'accent', 'accent2', 'crate', 'crateTop', 'building', 'roof', 'window',
      'leaf', 'trunk', 'rock', 'metal', 'container', 'glow', 'pillar', 'barrier', 'hazard',
      'groundA', 'groundB', 'hazardColor'].forEach(function (k) {
        if (T[k]) P[k] = C(T[k]);
      });
    if (!P.hazard) P.hazard = C(T.hazard || '#ff5a2a');
    P.cloudColor = T.cloudColor ? C(T.cloudColor) : [1, 1, 1];

    /* ---------- 地面 ---------- */
    const baseCol = sh(mix(P.groundB, C(T.fogColor), 0.25), 0.8);
    B.addQuadY(0, -0.14, 0, 320, 320, baseCol, 0);
    const ext = half + 31;
    const nTiles = Math.ceil((ext * 2) / CELL);
    for (let iz = 0; iz < nTiles; iz++) {
      for (let ix = 0; ix < nTiles; ix++) {
        const x = -ext + (ix + 0.5) * CELL;
        const z = -ext + (iz + 0.5) * CELL;
        const n = (Math.sin(ix * 12.9898 + iz * 78.233) * 43758.5453) % 1;
        const r = Math.abs(n);
        let col = mix(P.groundB, P.groundA, 0.3 + r * 0.55);
        const chk = ((ix + iz) & 1) ? 0.035 : -0.025;
        col = sh(col, 1 + chk);
        const inside = Math.abs(x) <= half + 0.3 && Math.abs(z) <= half + 0.3;
        if (!inside) col = sh(col, 0.72);
        B.addQuadY(x, 0, z, CELL, CELL, col, 0);
      }
    }

    /* ---------- 边界围墙 ---------- */
    const borderH = 3.0, bOff = half + 0.38;
    B.addBox(0, borderH / 2, -bOff, half * 2 + 1.8, borderH, 0.76, P.wall, 0);
    B.addBox(0, borderH / 2, bOff, half * 2 + 1.8, borderH, 0.76, P.wall, 0);
    B.addBox(-bOff, borderH / 2, 0, 0.76, borderH, half * 2 + 1.8, P.wall, 0);
    B.addBox(bOff, borderH / 2, 0, 0.76, borderH, half * 2 + 1.8, P.wall, 0);
    B.addBox(0, borderH + 0.1, -bOff, half * 2 + 2.1, 0.22, 1.0, P.wallTop, 0);
    B.addBox(0, borderH + 0.1, bOff, half * 2 + 2.1, 0.22, 1.0, P.wallTop, 0);
    B.addBox(-bOff, borderH + 0.1, 0, 1.0, 0.22, half * 2 + 2.1, P.wallTop, 0);
    B.addBox(bOff, borderH + 0.1, 0, 1.0, 0.22, half * 2 + 2.1, P.wallTop, 0);
    for (let i = -2; i <= 2; i++) {
      const t = i * (half / 2.4);
      for (let s = -1; s <= 1; s += 2) {
        B.addBox(t, (borderH + 0.9) / 2, s * (half + 0.25), 1.1, borderH + 0.9, 1.1, sh(P.wallTop, 0.82), 0);
        B.addBox(s * (half + 0.25), (borderH + 0.9) / 2, t, 1.1, borderH + 0.9, 1.1, sh(P.wallTop, 0.82), 0);
        B.addBox(t, borderH + 1.1, s * (half + 0.25), 0.48, 0.48, 0.48, P.glow, 1.35);
        B.addBox(s * (half + 0.25), borderH + 1.1, t, 0.48, 0.48, 0.48, P.glow, 1.35);
      }
    }
    // 子弹/视线会撞到的边界
    solids.push({ minX: -half - 3, maxX: half + 3, minZ: -half - 1.2, maxZ: -half + 0.02, top: 3.4, kind: 'border' });
    solids.push({ minX: -half - 3, maxX: half + 3, minZ: half - 0.02, maxZ: half + 1.2, top: 3.4, kind: 'border' });
    solids.push({ minX: -half - 1.2, maxX: -half + 0.02, minZ: -half - 3, maxZ: half + 3, top: 3.4, kind: 'border' });
    solids.push({ minX: half - 0.02, maxX: half + 1.2, minZ: -half - 3, maxZ: half + 3, top: 3.4, kind: 'border' });

    /* ---------- 地图像素 ---------- */
    for (let gz = 0; gz < MAP_DATA.SIZE; gz++) {
      for (let gx = 0; gx < MAP_DATA.SIZE; gx++) {
        const ch = map.grid[gz][gx];
        const w = MAP_DATA.cellToWorld(gx, gz);
        const x = w.x, z = w.z;
        if (ch === '.' || ch === 'S') continue;
        if (ch === '^' || ch === '~') {
          B.addQuadY(x, 0.035, z, CELL, CELL, sh(P.hazard, 0.42), 0.25);
          B.addQuadY(x, 0.055, z, 2.25, 2.25, P.hazard, 1.0);
          B.addQuadY(x, 0.065, z, 1.3, 1.3, sh(P.hazard, 1.25), 1.35);
          solids.push({ hazard: true, minX: x - CELL / 2, maxX: x + CELL / 2, minZ: z - CELL / 2, maxZ: z + CELL / 2, top: 0.1, kind: 'hazard' });
          continue;
        }
        if (ch === 'W') drawWall(B, x, z, T, P);
        else if (ch === 'B') drawBuilding(B, x, z, T, P);
        else if (ch === 'C') drawCrate(B, x, z, T, P, rng);
        else if (ch === 'L') drawBarrier(B, x, z, T, P);
        else if (ch === 'P') drawPillar(B, x, z, T, P);
        else if (ch === 'T') drawTree(B, x, z, T, P, rng);
        else if (ch === 'R') drawRock(B, x, z, T, P, rng);
        else if (ch === 'X') drawContainer(B, x, z, T, P);
        else if (ch === 'M') drawMetal(B, x, z, T, P);
        else if (ch === 'S') drawWall(B, x, z, T, P);
        const d = TILE[ch];
        if (d) solids.push({ minX: x - d.hx, maxX: x + d.hx, minZ: z - d.hz, maxZ: z + d.hz, top: d.h, kind: ch });
      }
    }

    /* ---------- 地图中央徽记 ---------- */
    if (T.emblem) {
      const ec = C(T.emblem);
      B.addRing(0, 0.03, 0, 2.05, 2.42, ec, 0.75, 44);
      B.addRing(0, 0.03, 0, 0.42, 0.62, ec, 0.9, 24);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * (PI * 2) + PI / 4;
        B.addBoxRot(Math.cos(a) * 1.38, 0.035, Math.sin(a) * 1.38, 0.85, 0.025, 0.22, ec, 0.65, 0, -a, 0);
      }
    }

    /* ---------- 远景 ---------- */
    addBackdrop(B, T, P, rng);

    const mesh = renderer.createMesh(B);
    return { mesh: mesh, env: makeEnv(map), solids: solids, map: map, mapId: map.id };
  }

  /* ============================================================
   *  五、特效批次
   * ============================================================ */
  const MAX_QUADS = 4200;

  class FXBatch {
    constructor(renderer) {
      this.r = renderer;
      this.camera = null;
      this.groups = {
        alphaRound: this._group(), alphaRect: this._group(),
        addRound: this._group(), addRect: this._group()
      };
      this.total = 0;
    }
    _group() { return { pos: [], col: [], uv: [], count: 0 }; }
    reset(camera) {
      this.camera = camera;
      for (const k in this.groups) {
        const g = this.groups[k];
        g.pos.length = 0; g.col.length = 0; g.uv.length = 0; g.count = 0;
      }
      this.total = 0;
    }
    _push(group, pts, color, alpha) {
      if (this.total >= MAX_QUADS) return;
      const g = this.groups[group];
      for (let i = 0; i < 4; i++) {
        g.pos.push(pts[i][0], pts[i][1], pts[i][2]);
        g.col.push(color[0], color[1], color[2], alpha);
      }
      g.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      g.count++;
      this.total++;
    }
    /** 圆形/圆形广告牌粒子 */
    particle(x, y, z, size, color, alpha, additive) {
      const cam = this.camera;
      if (!cam) return;
      const h = size * 0.5;
      const r = cam.right, u = cam.up;
      const pts = [
        [x - r[0] * h - u[0] * h, y - r[1] * h - u[1] * h, z - r[2] * h - u[2] * h],
        [x + r[0] * h - u[0] * h, y + r[1] * h - u[1] * h, z + r[2] * h - u[2] * h],
        [x + r[0] * h + u[0] * h, y + r[1] * h + u[1] * h, z + r[2] * h + u[2] * h],
        [x - r[0] * h + u[0] * h, y - r[1] * h + u[1] * h, z - r[2] * h + u[2] * h]
      ];
      this._push(additive ? 'addRound' : 'alphaRound', pts, color, alpha);
    }
    /** 射线/弹道（相机朝向的细长四边形），additive */
    tracer(x1, y1, z1, x2, y2, z2, width, color, alpha) {
      const cam = this.camera;
      if (!cam) return;
      const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
      let sx = dy * cam.forward[2] - dz * cam.forward[1];
      let sy = dz * cam.forward[0] - dx * cam.forward[2];
      let sz = dx * cam.forward[1] - dy * cam.forward[0];
      let l = Math.hypot(sx, sy, sz);
      if (l < 1e-5) { sx = cam.right[0]; sy = cam.right[1]; sz = cam.right[2]; l = 1; }
      const hw = width * 0.5 / l;
      sx *= hw; sy *= hw; sz *= hw;
      const pts = [
        [x1 - sx, y1 - sy, z1 - sz], [x2 - sx, y2 - sy, z2 - sz],
        [x2 + sx, y2 + sy, z2 + sz], [x1 + sx, y1 + sy, z1 + sz]
      ];
      this._push('addRect', pts, color, alpha);
    }
    /** 血条 */
    bar(x, y, z, w, h, ratio, fillColor, bgColor, alpha) {
      const cam = this.camera;
      if (!cam) return;
      ratio = Math.max(0, Math.min(1, ratio));
      const r = cam.right, u = cam.up;
      const mk = function (x0, x1) {
        return [
          [x + r[0] * x0 - u[0] * h / 2, y + r[1] * x0 - u[1] * h / 2, z + r[2] * x0 - u[2] * h / 2],
          [x + r[0] * x1 - u[0] * h / 2, y + r[1] * x1 - u[1] * h / 2, z + r[2] * x1 - u[2] * h / 2],
          [x + r[0] * x1 + u[0] * h / 2, y + r[1] * x1 + u[1] * h / 2, z + r[2] * x1 + u[2] * h / 2],
          [x + r[0] * x0 + u[0] * h / 2, y + r[1] * x0 + u[1] * h / 2, z + r[2] * x0 + u[2] * h / 2]
        ];
      };
      this._push('alphaRect', mk(-w / 2, w / 2), bgColor, alpha * 0.72);
      if (ratio > 0.001) this._push('alphaRect', mk(-w / 2, -w / 2 + w * ratio), fillColor, alpha);
    }
  }

  /* ============================================================
   *  六、天气
   * ============================================================ */
  class Weather {
    constructor(env) {
      this.type = env.weather || 'none';
      this.color = env.weatherColor || [1, 1, 1];
      this.parts = [];
      this.time = 0;
      this.ready = false;
      const rng = makeRng(99173);
      const countMap = { snow: 260, rain: 240, embers: 90, dust: 110, leaves: 70, sparks: 80 };
      const n = countMap[this.type] || 0;
      for (let i = 0; i < n; i++) {
        this.parts.push({
          x: (rng() - 0.5) * 56, y: rng() * 16, z: (rng() - 0.5) * 56,
          vx: 0, vy: 0, vz: 0, phase: rng() * 6.283, size: 0.06 + rng() * 0.08, k: rng()
        });
      }
    }
    update(dt, camPos, fx) {
      if (!this.parts.length) return;
      this.time += dt;
      const type = this.type, col = this.color;
      const B = 26;
      for (let i = 0; i < this.parts.length; i++) {
        const p = this.parts[i];
        if (type === 'snow') {
          p.x += Math.sin(this.time * 0.7 + p.phase) * 0.35 * dt + 0.45 * dt;
          p.y -= (1.1 + p.k * 1.2) * dt;
          p.z += Math.cos(this.time * 0.5 + p.phase) * 0.25 * dt;
          if (p.y < 0.05) { p.y = 14 + Math.random() * 3; p.x = camPos[0] + (Math.random() - 0.5) * B * 2; p.z = camPos[2] + (Math.random() - 0.5) * B * 2; }
          this._wrap(p, camPos, B);
          fx.particle(p.x, p.y, p.z, 0.075 + p.k * 0.07, col, 0.62 + p.k * 0.3, false);
        } else if (type === 'rain') {
          p.x += 2.6 * dt; p.y -= (24 + p.k * 9) * dt; p.z += 0.6 * dt;
          if (p.y < 0.05) { p.y = 14 + Math.random() * 5; p.x = camPos[0] + (Math.random() - 0.5) * B * 2; p.z = camPos[2] + (Math.random() - 0.5) * B * 2; }
          this._wrap(p, camPos, B);
          fx.tracer(p.x, p.y, p.z, p.x - 0.11, p.y + 1.25 + p.k * 0.4, p.z - 0.025, 0.032, col, 0.22 + p.k * 0.15);
        } else if (type === 'embers') {
          p.x += Math.sin(this.time * 0.8 + p.phase) * 0.5 * dt + 0.25 * dt;
          p.y += (0.45 + p.k * 0.9) * dt;
          p.z += Math.cos(this.time * 0.6 + p.phase) * 0.45 * dt;
          if (p.y > 13) { p.y = 0.2 + Math.random() * 1.5; p.x = camPos[0] + (Math.random() - 0.5) * B * 2; p.z = camPos[2] + (Math.random() - 0.5) * B * 2; }
          this._wrap(p, camPos, B);
          const flick = 0.6 + 0.4 * Math.abs(Math.sin(this.time * 3 + p.phase));
          fx.particle(p.x, p.y, p.z, 0.07 + p.k * 0.1, col, flick, true);
        } else if (type === 'leaves') {
          p.x += (Math.sin(this.time * 0.9 + p.phase) * 0.9 + 0.5) * dt;
          p.y -= (0.45 + p.k * 0.4) * dt;
          p.z += Math.cos(this.time * 0.7 + p.phase) * 0.6 * dt;
          if (p.y < 0.05) { p.y = 10 + Math.random() * 4; p.x = camPos[0] + (Math.random() - 0.5) * B * 2; p.z = camPos[2] + (Math.random() - 0.5) * B * 2; }
          this._wrap(p, camPos, B);
          fx.particle(p.x, p.y, p.z, 0.13 + p.k * 0.1, col, 0.72, false);
        } else if (type === 'sparks') {
          p.x += Math.sin(this.time * 0.4 + p.phase) * 0.3 * dt;
          p.y += (0.18 + p.k * 0.25) * dt;
          p.z += Math.cos(this.time * 0.33 + p.phase) * 0.3 * dt;
          if (p.y > 14) p.y = 0.3;
          this._wrap(p, camPos, B);
          fx.particle(p.x, p.y, p.z, 0.055 + p.k * 0.06, col, 0.45 + 0.45 * Math.abs(Math.sin(this.time * 2 + p.phase)), true);
        } else { // dust
          p.x += (0.35 + Math.sin(p.phase) * 0.2) * dt;
          p.y += Math.sin(this.time * 0.4 + p.phase) * 0.1 * dt;
          p.z += (0.2 + Math.cos(p.phase) * 0.25) * dt;
          this._wrap(p, camPos, B);
          fx.particle(p.x, p.y, p.z, 0.045 + p.k * 0.06, col, 0.24 + p.k * 0.2, false);
        }
      }
    }
    _wrap(p, camPos, B) {
      if (p.x < camPos[0] - B) p.x += B * 2; else if (p.x > camPos[0] + B) p.x -= B * 2;
      if (p.z < camPos[2] - B) p.z += B * 2; else if (p.z > camPos[2] + B) p.z -= B * 2;
      if (p.y > 22) p.y = 0.3;
    }
  }

  /* ============================================================
   *  七、WebGL 渲染器
   * ============================================================ */
  const VS_WORLD = [
    'attribute vec3 aPos;',
    'attribute vec3 aNormal;',
    'attribute vec3 aColor;',
    'attribute float aGlow;',
    'uniform mat4 uModel;',
    'uniform mat4 uView;',
    'uniform mat4 uProj;',
    'varying vec3 vNormal;',
    'varying vec3 vColor;',
    'varying vec3 vWorld;',
    'varying float vGlow;',
    'void main(){',
    '  vec4 w = uModel * vec4(aPos, 1.0);',
    '  vWorld = w.xyz;',
    '  vNormal = vec3(dot(aNormal, uModel[0].xyz), dot(aNormal, uModel[1].xyz), dot(aNormal, uModel[2].xyz));',
    '  vColor = aColor;',
    '  vGlow = aGlow;',
    '  gl_Position = uProj * uView * w;',
    '}'
  ].join('\n');

  const FS_WORLD = [
    'precision highp float;',
    'varying vec3 vNormal;',
    'varying vec3 vColor;',
    'varying vec3 vWorld;',
    'varying float vGlow;',
    'uniform vec3 uSunDir;',
    'uniform vec3 uSunColor;',
    'uniform vec3 uAmbient;',
    'uniform vec3 uFogColor;',
    'uniform vec3 uCamera;',
    'uniform vec3 uTint;',
    'uniform float uFogDensity;',
    'uniform float uEmissive;',
    'float hash31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }',
    'void main(){',
    '  vec3 n = normalize(vNormal);',
    '  float diff = max(dot(n, uSunDir), 0.0);',
    '  float hemi = 0.5 + 0.5 * n.y;',
    '  vec3 light = uAmbient * (0.58 + 0.42 * hemi) + uSunColor * diff;',
    '  float grain = hash31(floor(vWorld * 2.2));',
    '  vec3 base = vColor * uTint * (0.92 + 0.16 * grain);',
    '  vec3 col = base * light + base * (vGlow * uEmissive);',
    '  float dist = distance(vWorld, uCamera);',
    '  float fog = 1.0 - exp(-dist * uFogDensity);',
    '  col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  const VS_SKY = [
    'attribute vec2 aPos;',
    'varying vec2 vNdc;',
    'void main(){ vNdc = aPos; gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n');

  const FS_SKY = [
    'precision highp float;',
    'varying vec2 vNdc;',
    'uniform vec3 uForward; uniform vec3 uRight; uniform vec3 uUp;',
    'uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom;',
    'uniform vec3 uSunColor; uniform vec3 uSunDir; uniform vec3 uCloudColor;',
    'uniform float uAspect; uniform float uTanHalf; uniform float uStars;',
    'uniform float uCloudOpacity; uniform float uSunStrength; uniform float uTime;',
    'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float hash31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }',
    'float noise2(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
    'float fbm(vec2 p){ float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++){ v += a * noise2(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return v; }',
    'void main(){',
    '  vec3 dir = normalize(uForward + uRight * (vNdc.x * uAspect * uTanHalf) + uUp * (vNdc.y * uTanHalf));',
    '  float h = dir.y;',
    '  vec3 col;',
    '  if (h >= 0.0) col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.48));',
    '  else col = mix(uHorizon, uBottom, pow(clamp(-h * 2.2, 0.0, 1.0), 0.62));',
    '  float sd = max(dot(dir, normalize(uSunDir)), 0.0);',
    '  col += uSunColor * (pow(sd, 800.0) * 4.0 + pow(sd, 32.0) * 0.28) * uSunStrength;',
    '  if (uCloudOpacity > 0.001) {',
    '    vec2 cuv = vec2(atan(dir.x, dir.z) * 1.7, dir.y * 5.5);',
    '    float cl = fbm(cuv * 1.25 + vec2(uTime * 0.011, 0.0));',
    '    cl = smoothstep(0.47, 0.8, cl) * smoothstep(0.0, 0.11, dir.y) * (1.0 - smoothstep(0.42, 0.85, dir.y));',
    '    col = mix(col, uCloudColor, cl * uCloudOpacity);',
    '  }',
    '  if (uStars > 0.001 && dir.y > -0.04) {',
    '    vec3 sp = dir * 230.0; vec3 cell = floor(sp); vec3 f = fract(sp) - 0.5;',
    '    float rnd = hash31(cell + 7.0);',
    '    float star = smoothstep(0.991, 1.0, rnd) * smoothstep(0.34, 0.0, length(f));',
    '    float tw = 0.72 + 0.28 * sin(uTime * 2.2 + rnd * 120.0);',
    '    col += vec3(0.86, 0.92, 1.0) * star * uStars * tw;',
    '  }',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  const VS_FX = [
    'attribute vec3 aPos; attribute vec4 aColor; attribute vec2 aUV;',
    'uniform mat4 uViewProj;',
    'varying vec4 vColor; varying vec2 vUV;',
    'void main(){ vColor = aColor; vUV = aUV; gl_Position = uViewProj * vec4(aPos, 1.0); }'
  ].join('\n');
  const FS_FX = [
    'precision mediump float;',
    'varying vec4 vColor; varying vec2 vUV;',
    'uniform float uRound;',
    'void main(){ if (uRound > 0.5 && distance(vUV, vec2(0.5)) > 0.5) discard; gl_FragColor = vColor; }'
  ].join('\n');

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      const opts = { antialias: true, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance' };
      const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('当前浏览器不支持 WebGL，请使用新版 Chrome / Edge / Firefox。');
      this.gl = gl;
      this.width = 1; this.height = 1; this.dpr = 1;
      this.camera = null; this.env = null;
      this.view = new Float32Array(16);
      this.proj = new Float32Array(16);
      this.viewProj = new Float32Array(16);
      this.weaponProj = new Float32Array(16);
      this.identity = M4.identity();
      this._initShaders();
      this._initFX();
      this.fx = new FXBatch(this);
      this.resize();
    }

    _compile(type, src) {
      const gl = this.gl, sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error('着色器编译失败: ' + log);
      }
      return sh;
    }
    _program(vsSrc, fsSrc, attribs, uniforms) {
      const gl = this.gl;
      const vs = this._compile(gl.VERTEX_SHADER, vsSrc);
      const fs = this._compile(gl.FRAGMENT_SHADER, fsSrc);
      const p = gl.createProgram();
      gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error('着色器链接失败: ' + gl.getProgramInfoLog(p));
      }
      gl.deleteShader(vs); gl.deleteShader(fs);
      const obj = { program: p, a: {}, u: {} };
      attribs.forEach(function (n) { obj.a[n] = gl.getAttribLocation(p, n); });
      uniforms.forEach(function (n) { obj.u[n] = gl.getUniformLocation(p, n); });
      return obj;
    }

    _initShaders() {
      this.worldProg = this._program(VS_WORLD, FS_WORLD,
        ['aPos', 'aNormal', 'aColor', 'aGlow'],
        ['uModel', 'uView', 'uProj', 'uSunDir', 'uSunColor', 'uAmbient', 'uFogColor', 'uCamera', 'uTint', 'uFogDensity', 'uEmissive']);
      this.skyProg = this._program(VS_SKY, FS_SKY, ['aPos'],
        ['uForward', 'uRight', 'uUp', 'uTop', 'uHorizon', 'uBottom', 'uSunColor', 'uSunDir',
          'uCloudColor', 'uAspect', 'uTanHalf', 'uStars', 'uCloudOpacity', 'uSunStrength', 'uTime']);
      this.fxProg = this._program(VS_FX, FS_FX, ['aPos', 'aColor', 'aUV'], ['uViewProj', 'uRound']);
      const gl = this.gl;
      this.skyBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    }

    _initFX() {
      const gl = this.gl;
      this.fxPos = gl.createBuffer(); this.fxCol = gl.createBuffer(); this.fxUv = gl.createBuffer();
      this.fxIdx = gl.createBuffer();
      const idx = new Uint16Array(MAX_QUADS * 6);
      for (let q = 0; q < MAX_QUADS; q++) {
        const o = q * 6, v = q * 4;
        idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2;
        idx[o + 3] = v; idx[o + 4] = v + 2; idx[o + 5] = v + 3;
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.fxIdx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    }

    resize() {
      const c = this.canvas;
      const w = Math.max(1, c.clientWidth || global.innerWidth || 1);
      const h = Math.max(1, c.clientHeight || global.innerHeight || 1);
      const dpr = Math.min(global.devicePixelRatio || 1, 1.75);
      this.dpr = dpr;
      this.width = Math.floor(w * dpr);
      this.height = Math.floor(h * dpr);
      if (c.width !== this.width) c.width = this.width;
      if (c.height !== this.height) c.height = this.height;
    }

    createMesh(builder) {
      const gl = this.gl;
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const stride = 10;
      const data = new Float32Array(builder.vertexCount * stride);
      for (let i = 0, p = 0; i < builder.vertexCount; i++) {
        data[p++] = builder.pos[i * 3]; data[p++] = builder.pos[i * 3 + 1]; data[p++] = builder.pos[i * 3 + 2];
        data[p++] = builder.nor[i * 3]; data[p++] = builder.nor[i * 3 + 1]; data[p++] = builder.nor[i * 3 + 2];
        data[p++] = builder.col[i * 3]; data[p++] = builder.col[i * 3 + 1]; data[p++] = builder.col[i * 3 + 2];
        data[p++] = builder.glow[i];
      }
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(builder.idx), gl.STATIC_DRAW);
      return { vbo: vbo, ibo: ibo, count: builder.idx.length, verts: builder.vertexCount };
    }

    deleteMesh(mesh) {
      if (!mesh) return;
      const gl = this.gl;
      if (mesh.vbo) gl.deleteBuffer(mesh.vbo);
      if (mesh.ibo) gl.deleteBuffer(mesh.ibo);
    }

    _setAttribs(prog, enabled) {
      const gl = this.gl;
      const all = ['aPos', 'aNormal', 'aColor', 'aGlow'];
      for (let i = 0; i < 4; i++) {
        if (enabled.indexOf(i) >= 0) gl.enableVertexAttribArray(i); else gl.disableVertexAttribArray(i);
      }
    }

    _bindAndDrawMesh(prog, mesh) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 24);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 40, 36);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    beginFrame(camera, env, time) {
      const gl = this.gl;
      this.camera = camera; this.env = env;
      this.resize();
      gl.viewport(0, 0, this.width, this.height);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.clearColor(env.fogColor[0], env.fogColor[1], env.fogColor[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const aspect = this.width / this.height;
      const eye = camera.pos, target = [
        camera.pos[0] + camera.forward[0], camera.pos[1] + camera.forward[1], camera.pos[2] + camera.forward[2]
      ];
      M4.lookAt(this.view, eye, target, [0, 1, 0]);
      M4.perspective(this.proj, camera.fov, aspect, 0.08, 320);
      M4.multiply(this.viewProj, this.proj, this.view);
      M4.perspective(this.weaponProj, 50 * PI / 180, aspect, 0.02, 10);

      // 天空
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this.skyProg.program);
      this._setAttribs(this.skyProg, [0]);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const u = this.skyProg.u;
      gl.uniform3fv(u.uForward, camera.forward); gl.uniform3fv(u.uRight, camera.right); gl.uniform3fv(u.uUp, camera.up);
      gl.uniform3fv(u.uTop, env.skyTop); gl.uniform3fv(u.uHorizon, env.skyHorizon); gl.uniform3fv(u.uBottom, env.skyBottom);
      gl.uniform3fv(u.uSunColor, env.sunColor); gl.uniform3fv(u.uSunDir, env.sunDir); gl.uniform3fv(u.uCloudColor, env.cloudColor);
      gl.uniform1f(u.uAspect, aspect);
      gl.uniform1f(u.uTanHalf, Math.tan(camera.fov / 2));
      gl.uniform1f(u.uStars, env.stars);
      gl.uniform1f(u.uCloudOpacity, env.cloudOpacity);
      gl.uniform1f(u.uSunStrength, env.sunStrength);
      gl.uniform1f(u.uTime, time || 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      this.beginWorld();
    }

    beginWorld() {
      const gl = this.gl, cam = this.camera, env = this.env;
      const p = this.worldProg;
      gl.useProgram(p.program);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      const u = p.u;
      gl.uniformMatrix4fv(u.uView, false, this.view);
      gl.uniformMatrix4fv(u.uProj, false, this.proj);
      gl.uniform3fv(u.uSunDir, env.sunDir);
      gl.uniform3fv(u.uSunColor, env.sunColor);
      gl.uniform3fv(u.uAmbient, env.ambient);
      gl.uniform3fv(u.uFogColor, env.fogColor);
      gl.uniform3fv(u.uCamera, cam.pos);
      gl.uniform1f(u.uFogDensity, env.fogDensity);
      gl.uniform1f(u.uEmissive, 1.85);
      gl.uniform3f(u.uTint, 1, 1, 1);
      gl.uniformMatrix4fv(u.uModel, false, this.identity);
    }

    /** 绘制一个世界网格；调用前须处于 beginWorld 状态 */
    drawMesh(mesh, model, opts) {
      const gl = this.gl, p = this.worldProg, u = p.u;
      opts = opts || {};
      gl.uniformMatrix4fv(u.uModel, false, model || this.identity);
      gl.uniform3fv(u.uTint, opts.tint || [1, 1, 1]);
      gl.uniform1f(u.uFogDensity, opts.fog === undefined ? this.env.fogDensity : opts.fog);
      gl.uniform1f(u.uEmissive, opts.emissive === undefined ? 1.85 : opts.emissive);
      this._setAttribs(p, [0, 1, 2, 3]);
      this._bindAndDrawMesh(p, mesh);
    }

    drawWorld(mesh) {
      this.drawMesh(mesh, this.identity, { fog: this.env.fogDensity, emissive: 1.85, tint: [1, 1, 1] });
    }

    drawWeapon(mesh, model, env, tint) {
      const gl = this.gl, p = this.worldProg, u = p.u;
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(p.program);
      gl.uniformMatrix4fv(u.uView, false, this.identity);
      gl.uniformMatrix4fv(u.uProj, false, this.weaponProj);
      gl.uniformMatrix4fv(u.uModel, false, model);
      gl.uniform3f(u.uCamera, 0, 0, 0);
      gl.uniform1f(u.uFogDensity, 0);
      gl.uniform1f(u.uEmissive, 1.25);
      gl.uniform3fv(u.uTint, tint || [1, 1, 1]);
      this._setAttribs(p, [0, 1, 2, 3]);
      this._bindAndDrawMesh(p, mesh);
    }

    drawFX() {
      const gl = this.gl, p = this.fxProg, u = p.u, fx = this.fx;
      if (!fx.total) return;
      gl.useProgram(p.program);
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      this._setAttribs(p, [0, 1, 2]);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.fxIdx);
      const defs = [
        { key: 'alphaRound', additive: false, round: 1 },
        { key: 'alphaRect', additive: false, round: 0 },
        { key: 'addRound', additive: true, round: 1 },
        { key: 'addRect', additive: true, round: 0 }
      ];
      for (let d = 0; d < defs.length; d++) {
        const def = defs[d], g = fx.groups[def.key];
        if (!g.count) continue;
        gl.blendFunc(gl.SRC_ALPHA, def.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(u.uRound, def.round);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.fxPos);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.pos), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.fxCol);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.col), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.fxUv);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.uv), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
        gl.drawElements(gl.TRIANGLES, g.count * 6, gl.UNSIGNED_SHORT, 0);
      }
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }

    /* ---------- 视图模型网格 ---------- */
    createViewModelMeshes() {
      const out = {};

      // 1. 突击步枪
      {
        const b = new MeshBuilder();
        const body = C('#2b3342'), dark = C('#171b24'), accent = C('#ff7a2f'), steel = C('#5c6a7e'), grip = C('#3a2c24');
        b.addBox(0, 0, -0.16, 0.085, 0.11, 0.36, body, 0.02);
        b.addBox(0, 0.058, -0.12, 0.07, 0.028, 0.24, steel, 0.02);
        b.addBox(0, 0.075, -0.32, 0.036, 0.035, 0.38, steel, 0.02);
        b.addBox(0, 0.076, -0.52, 0.05, 0.055, 0.1, accent, 0.15);
        b.addBox(0, 0.075, -0.05, 0.045, 0.075, 0.16, dark, 0);
        b.addBox(0, 0.079, -0.075, 0.036, 0.032, 0.085, C('#35e0ff'), 0.55);
        b.addBox(0, -0.1, -0.05, 0.045, 0.15, 0.075, body, 0);
        b.addBox(0, -0.17, -0.075, 0.04, 0.12, 0.06, grip, 0);
        b.addBoxRot(0, -0.065, -0.27, 0.05, 0.17, 0.07, C('#222833'), 0, 0.18, 0, 0);
        b.addBox(0, 0.02, -0.04, 0.07, 0.035, 0.07, accent, 0.35);
        b.addBox(0.028, 0.067, 0.03, 0.02, 0.03, 0.05, steel, 0);
        b.addBox(-0.028, 0.067, 0.03, 0.02, 0.03, 0.05, steel, 0);
        b.addBox(0, 0.02, 0.055, 0.07, 0.08, 0.04, dark, 0);
        out.rifle = this.createMesh(b);
      }

      // 2. 霰弹枪
      {
        const b = new MeshBuilder();
        const body = C('#3a2a22'), dark = C('#1b1512'), accent = C('#ff9a3a'), steel = C('#69717d'), wood = C('#6e4a2c');
        b.addBox(0, 0, -0.15, 0.09, 0.1, 0.34, body, 0.02);
        b.addBox(0, -0.015, -0.35, 0.055, 0.06, 0.46, steel, 0.03);
        b.addBox(0, 0.045, -0.38, 0.06, 0.05, 0.34, steel, 0.03);
        b.addBox(0, 0.045, -0.56, 0.075, 0.065, 0.06, accent, 0.25);
        b.addBox(0, -0.075, -0.34, 0.06, 0.075, 0.26, wood, 0);
        b.addBox(0, -0.075, -0.34, 0.068, 0.022, 0.2, dark, 0);
        b.addBox(0, -0.03, 0.03, 0.085, 0.105, 0.19, wood, 0);
        b.addBox(0, -0.032, 0.03, 0.092, 0.03, 0.16, accent, 0.35);
        b.addBox(0, -0.1, -0.05, 0.045, 0.1, 0.06, dark, 0);
        b.addBoxRot(0, -0.085, -0.16, 0.05, 0.13, 0.065, wood, 0, 0.12, 0, 0);
        b.addBox(0, 0.05, 0.07, 0.045, 0.035, 0.04, accent, 0.9);
        out.shotgun = this.createMesh(b);
      }

      // 3. 狙击枪
      {
        const b = new MeshBuilder();
        const body = C('#1e2a2e'), dark = C('#10161a'), accent = C('#45e6d0'), steel = C('#5e6f76'), grip = C('#2e2a24');
        b.addBox(0, 0, -0.16, 0.075, 0.1, 0.36, body, 0.02);
        b.addBox(0, 0.075, -0.38, 0.04, 0.04, 0.62, steel, 0.02);
        b.addBox(0, 0.078, -0.7, 0.06, 0.058, 0.1, dark, 0);
        b.addBox(0, 0.078, -0.755, 0.045, 0.045, 0.025, accent, 0.25);
        b.addBox(0, 0.13, -0.2, 0.055, 0.055, 0.24, C('#232f36'), 0);
        b.addBox(0, 0.13, -0.33, 0.07, 0.07, 0.055, C('#121a20'), 0);
        b.addBox(0.03, 0.132, -0.36, 0.018, 0.07, 0.03, accent, 1.0);
        b.addBox(0, 0.132, -0.075, 0.046, 0.05, 0.04, C('#121a20'), 0);
        b.addBox(0, -0.1, -0.05, 0.045, 0.16, 0.07, body, 0);
        b.addBox(0, -0.17, -0.075, 0.04, 0.12, 0.06, grip, 0);
        b.addBoxRot(0, -0.06, -0.28, 0.045, 0.15, 0.065, C('#182126'), 0, 0.2, 0, 0);
        b.addBox(0, 0.03, 0.045, 0.075, 0.09, 0.16, body, 0);
        b.addBox(0, 0.035, 0.045, 0.082, 0.028, 0.13, accent, 0.35);
        b.addBox(0.022, 0.083, 0.03, 0.02, 0.03, 0.05, steel, 0);
        b.addBox(-0.022, 0.083, 0.03, 0.02, 0.03, 0.05, steel, 0);
        b.addBox(0, 0.0, -0.62, 0.018, 0.12, 0.018, C('#232f36'), 0);
        out.sniper = this.createMesh(b);
      }
      return out;
    }
  }

  /* ============================================================
   *  导出
   * ============================================================ */
  global.Engine = {
    M4: M4, MeshBuilder: MeshBuilder, Renderer: Renderer, FXBatch: FXBatch, Weather: Weather,
    buildMapScene: buildMapScene, makeEnv: makeEnv, TILE: TILE,
    C: C, sh: sh, mix: mix, v3norm: v3norm, v3cross: v3cross, v3dot: v3dot, v3sub: v3sub,
    hashStr: hashStr, makeRng: makeRng
  };
})(window);
