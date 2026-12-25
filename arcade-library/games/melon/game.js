(function () {
  'use strict';

  // =====================================================================
  //  DOM
  // =====================================================================
  const $ = (id) => document.getElementById(id);
  const canvas = $('gl');
  const scoreValueEl = $('scoreValue');
  const bestValueEl = $('bestValue');
  const nextFruitEl = $('nextFruit');
  const nextNameEl = $('nextName');
  const evoListEl = $('evoList');
  const overlayEl = $('overlay');
  const overlayKickerEl = $('overlayKicker');
  const overlayTitleEl = $('overlayTitle');
  const overlayTextEl = $('overlayText');
  const overlayChainEl = $('overlayChain');
  const overlayNoteEl = $('overlayNote');
  const startBtn = $('startBtn');
  const startBtnText = $('startBtnText');
  const restartBtn = $('restartBtn');
  const soundBtn = $('soundBtn');
  const rotateLeftBtn = $('rotateLeftBtn');
  const rotateRightBtn = $('rotateRightBtn');
  const dangerToastEl = $('dangerToast');
  const floatersEl = $('floaters');
  const webglErrorEl = $('webglError');

  // =====================================================================
  //  Constants
  // =====================================================================
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;

  const TANK = {
    half: 3.4,
    height: 7.6,
    danger: 6.05,
    spawnY: 8.25,
  };

  const FIXED_DT = 1 / 120;
  const GRAVITY = -20.5;
  const MAX_PARTICLES = 700;
  const BEST_KEY = 'suika3d_best_v1';
  const MUTE_KEY = 'suika3d_muted_v1';

  const FOV = 33 * DEG;
  const CAM_BASE_DIST = 6.42 / Math.tan(FOV / 2);
  const CAM_TARGET_Y = 3.8;
  const CAM_BASE_PITCH = 0.58;

  // Merge chain: grape -> strawberry -> orange -> apple -> pomelo -> watermelon
  const FRUITS = [
    {
      id: 'grape',
      name: '葡萄',
      radius: 0.38,
      pattern: 1,
      colorA: [0.3, 0.1, 0.62],
      colorB: [0.68, 0.42, 0.98],
      gloss: 95,
      score: 0,
      iconSize: 58,
      leaf: false,
      shape: [1, 1, 1],
    },
    {
      id: 'strawberry',
      name: '草莓',
      radius: 0.5,
      pattern: 2,
      colorA: [0.62, 0.035, 0.1],
      colorB: [1.0, 0.4, 0.47],
      gloss: 62,
      score: 2,
      iconSize: 64,
      leaf: true,
      shape: [0.94, 1.05, 0.94],
    },
    {
      id: 'orange',
      name: '橙子',
      radius: 0.63,
      pattern: 3,
      colorA: [0.88, 0.31, 0.035],
      colorB: [1.0, 0.68, 0.3],
      gloss: 44,
      score: 4,
      iconSize: 70,
      leaf: true,
      shape: [1, 1, 1],
    },
    {
      id: 'apple',
      name: '苹果',
      radius: 0.79,
      pattern: 4,
      colorA: [0.7, 0.055, 0.08],
      colorB: [1.0, 0.36, 0.34],
      gloss: 78,
      score: 8,
      iconSize: 76,
      leaf: true,
      shape: [1.03, 0.94, 1.03],
    },
    {
      id: 'pomelo',
      name: '柚子',
      radius: 0.97,
      pattern: 5,
      colorA: [0.58, 0.63, 0.2],
      colorB: [0.89, 0.91, 0.55],
      gloss: 34,
      score: 16,
      iconSize: 82,
      leaf: true,
      shape: [0.97, 1.04, 0.97],
    },
    {
      id: 'watermelon',
      name: '西瓜',
      radius: 1.2,
      pattern: 6,
      colorA: [0.035, 0.24, 0.11],
      colorB: [0.26, 0.72, 0.35],
      gloss: 56,
      score: 32,
      iconSize: 90,
      leaf: true,
      shape: [1.03, 0.96, 1.03],
    },
  ];

  // =====================================================================
  //  Small math helpers
  // =====================================================================
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);

  function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4];
      const b1 = b[c * 4 + 1];
      const b2 = b[c * 4 + 2];
      const b3 = b[c * 4 + 3];
      out[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function trsMatrix(px, py, pz, sx, sy, sz) {
    return new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, px, py, pz, 1]);
  }

  function quatTRS(q, px, py, pz, sx, sy, sz) {
    const x = q[0];
    const y = q[1];
    const z = q[2];
    const w = q[3];
    const x2 = x + x;
    const y2 = y + y;
    const z2 = z + z;
    const xx = x * x2;
    const xy = x * y2;
    const xz = x * z2;
    const yy = y * y2;
    const yz = y * z2;
    const zz = z * z2;
    const wx = w * x2;
    const wy = w * y2;
    const wz = w * z2;
    return new Float32Array([
      (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
      (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
      (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
      px, py, pz, 1,
    ]);
  }

  function normalMatrixFromMat4(m) {
    const sx2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2];
    const sy2 = m[4] * m[4] + m[5] * m[5] + m[6] * m[6];
    const sz2 = m[8] * m[8] + m[9] * m[9] + m[10] * m[10];
    return new Float32Array([
      m[0] / sx2, m[1] / sx2, m[2] / sx2,
      m[4] / sy2, m[5] / sy2, m[6] / sy2,
      m[8] / sz2, m[9] / sz2, m[10] / sz2,
    ]);
  }

  function mat4Perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  }

  function mat4LookAt(eye, target, up) {
    let zx = eye[0] - target[0];
    let zy = eye[1] - target[1];
    let zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len;
    zy /= len;
    zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len;
    xy /= len;
    xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1,
    ]);
  }

  function quatIdentity() {
    return [0, 0, 0, 1];
  }

  function quatFromAxis(ax, ay, az, angle) {
    const h = angle / 2;
    const s = Math.sin(h);
    return [ax * s, ay * s, az * s, Math.cos(h)];
  }

  function quatMultiply(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
  }

  function quatNormalize(q) {
    const len = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    q[0] /= len;
    q[1] /= len;
    q[2] /= len;
    q[3] /= len;
    return q;
  }

  function quatRandom() {
    const u1 = Math.random();
    const u2 = Math.random();
    const u3 = Math.random();
    const s1 = Math.sqrt(1 - u1);
    const s2 = Math.sqrt(u1);
    return [
      s1 * Math.sin(TAU * u2),
      s1 * Math.cos(TAU * u2),
      s2 * Math.sin(TAU * u3),
      s2 * Math.cos(TAU * u3),
    ];
  }

  function integrateQuat(q, wx, wy, wz, dt) {
    const hx = wx * 0.5 * dt;
    const hy = wy * 0.5 * dt;
    const hz = wz * 0.5 * dt;
    const x = q[0];
    const y = q[1];
    const z = q[2];
    const w = q[3];
    q[0] = x + (hx * w + hy * z - hz * y);
    q[1] = y + (hy * w + hz * x - hx * z);
    q[2] = z + (hz * w + hx * y - hy * x);
    q[3] = w - (hx * x + hy * y + hz * z);
    return quatNormalize(q);
  }

  // =====================================================================
  //  Fruit accessory definitions
  // =====================================================================
  function leafStyle(colorA, colorB, gloss) {
    return { pattern: 7, colorA, colorB, gloss, spec: 0.55, alpha: 1 };
  }

  function stemStyle(colorA, colorB) {
    return { pattern: 8, colorA, colorB, gloss: 22, spec: 0.3, alpha: 1 };
  }

  const LEAF_GREEN = [0.1, 0.43, 0.2];
  const LEAF_LIGHT = [0.42, 0.77, 0.32];
  const BROWN_A = [0.28, 0.16, 0.07];
  const BROWN_B = [0.5, 0.32, 0.15];

  function buildAccessories() {
    const parts = {};
    const qY = (a) => quatFromAxis(0, 1, 0, a);
    const qZ = (a) => quatFromAxis(0, 0, 1, a);
    const leafQ = (yaw, tilt) => quatMultiply(qY(yaw), qZ(tilt));
    const leafS = (x, y, z) => [x, y, z];

    // Grape: tiny stem and a small leaf
    parts.grape = [
      {
        q: quatIdentity(), p: [0, 1.0, 0], s: [0.065, 0.16, 0.065],
        style: stemStyle([0.32, 0.24, 0.11], [0.48, 0.4, 0.2]),
      },
      {
        q: leafQ(-0.35, 0.55), p: [0.1, 1.03, 0.0], s: leafS(0.25, 0.05, 0.115),
        style: leafStyle(LEAF_GREEN, LEAF_LIGHT, 28),
      },
    ];

    // Strawberry: five-leaf green calyx + little stem
    const berry = [];
    for (let k = 0; k < 5; k++) {
      const angle = (k / 5) * TAU + 0.32;
      const r = 0.18;
      berry.push({
        q: quatMultiply(qY(-angle), qZ(-0.34)),
        p: [Math.cos(angle) * r, 0.972 - (k % 2) * 0.012, Math.sin(angle) * r],
        s: leafS(0.29, 0.045, 0.115),
        style: leafStyle([0.09, 0.4, 0.18], [0.4, 0.74, 0.3], 30),
      });
    }
    berry.push({
      q: quatIdentity(), p: [0, 1.01, 0], s: [0.06, 0.14, 0.06],
      style: stemStyle([0.16, 0.4, 0.18], [0.3, 0.58, 0.27]),
    });
    parts.strawberry = berry;

    // Orange: short stem and glossy leaf
    parts.orange = [
      {
        q: quatIdentity(), p: [0, 0.99, 0], s: [0.055, 0.14, 0.055],
        style: stemStyle([0.24, 0.34, 0.12], [0.4, 0.5, 0.2]),
      },
      {
        q: leafQ(0.18, 0.5), p: [0.1, 1.025, 0], s: leafS(0.27, 0.058, 0.125),
        style: leafStyle(LEAF_GREEN, LEAF_LIGHT, 26),
      },
    ];

    // Apple: curved brown stem and a big leaf
    parts.apple = [
      {
        q: qZ(0.1), p: [0.01, 1.035, 0], s: [0.06, 0.21, 0.06],
        style: stemStyle(BROWN_A, BROWN_B),
      },
      {
        q: leafQ(-0.22, 0.62), p: [0.1, 1.075, 0.01], s: leafS(0.31, 0.062, 0.135),
        style: leafStyle([0.11, 0.45, 0.2], [0.45, 0.8, 0.34], 30),
      },
    ];

    // Pomelo: stubby stem and thick leaf
    parts.pomelo = [
      {
        q: quatIdentity(), p: [0, 0.99, 0], s: [0.065, 0.13, 0.065],
        style: stemStyle([0.26, 0.34, 0.12], [0.42, 0.5, 0.2]),
      },
      {
        q: leafQ(0.25, 0.52), p: [0.12, 1.015, -0.01], s: leafS(0.33, 0.066, 0.15),
        style: leafStyle(LEAF_GREEN, LEAF_LIGHT, 24),
      },
    ];

    // Watermelon: curly stem
    parts.watermelon = [
      {
        q: qZ(-0.32), p: [0.015, 1.0, 0], s: [0.075, 0.17, 0.075],
        style: stemStyle([0.23, 0.34, 0.11], [0.4, 0.5, 0.2]),
      },
    ];

    return parts;
  }

  const ACCESSORIES = buildAccessories();

  // =====================================================================
  //  Audio (small synthesized sound effects, no external assets)
  // =====================================================================
  const audio = {
    ctx: null,
    master: null,
    muted: false,
  };

  function loadMuted() {
    try {
      return window.localStorage.getItem(MUTE_KEY) === '1';
    } catch (err) {
      return false;
    }
  }

  function saveMuted(value) {
    try {
      window.localStorage.setItem(MUTE_KEY, value ? '1' : '0');
    } catch (err) {
      /* ignore */
    }
  }

  function ensureAudio() {
    if (audio.muted) return;
    if (!audio.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        audio.ctx = new AC();
        audio.master = audio.ctx.createGain();
        audio.master.gain.value = 0.55;
        audio.master.connect(audio.ctx.destination);
      } catch (err) {
        audio.ctx = null;
        audio.master = null;
        return;
      }
    }
    if (audio.ctx.state === 'suspended') {
      audio.ctx.resume().catch(() => {});
    }
  }

  function tone(freq, duration, opts) {
    if (audio.muted || !audio.ctx || !audio.master) return;
    const o = opts || {};
    const now = audio.ctx.currentTime + (o.delay || 0);
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (o.to) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), now + duration);
    }
    const peak = o.gain || 0.12;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  function sfxDrop() {
    tone(310, 0.09, { type: 'sine', gain: 0.055, to: 470 });
  }

  function sfxLand(strength) {
    const g = clamp(strength || 0.2, 0.04, 0.16);
    tone(120, 0.12, { type: 'sine', gain: g, to: 68 });
    tone(210, 0.06, { type: 'triangle', gain: g * 0.4, to: 140 });
  }

  function sfxMerge(newType) {
    const base = [0, 660, 590, 520, 455, 395, 330][newType] || 420;
    tone(base, 0.15, { type: 'triangle', gain: 0.13, to: base * 1.5 });
    tone(base * 2, 0.2, { type: 'sine', gain: 0.06, to: base * 2.55, delay: 0.055 });
    if (newType >= 5) {
      tone(base * 0.5, 0.36, { type: 'sine', gain: 0.15, to: base * 0.75, delay: 0.02 });
      tone(base * 1.5, 0.4, { type: 'sine', gain: 0.065, to: base * 2.2, delay: 0.12 });
    }
  }

  function sfxExplosion() {
    tone(130, 0.42, { type: 'sine', gain: 0.22, to: 44 });
    tone(240, 0.26, { type: 'triangle', gain: 0.11, to: 80, delay: 0.01 });
    tone(720, 0.3, { type: 'sine', gain: 0.08, to: 1400, delay: 0.08 });
    tone(980, 0.32, { type: 'sine', gain: 0.055, to: 1800, delay: 0.16 });
  }

  function sfxStart() {
    tone(392, 0.14, { type: 'triangle', gain: 0.1 });
    tone(523, 0.15, { type: 'triangle', gain: 0.1, delay: 0.09 });
    tone(659, 0.24, { type: 'triangle', gain: 0.11, delay: 0.18 });
  }

  function sfxGameOver() {
    const seq = [440, 370, 311, 247];
    seq.forEach((f, i) => {
      tone(f, 0.3, { type: 'triangle', gain: 0.11, delay: i * 0.17, to: f * 0.97 });
    });
    tone(123, 0.7, { type: 'sine', gain: 0.12, delay: 0.2, to: 80 });
  }

  // =====================================================================
  //  Game state
  // =====================================================================
  const G = {
    state: 'ready', // ready | playing | over
    score: 0,
    best: 0,
    beatBest: false,
    nextType: 0,
    fruits: [],
    particles: [],
    pendingMerges: [],
    cooldown: 0,
    overTimer: 0,
    hadWatermelon: false,
    shake: 0,
    time: 0,
    aim: { x: 0, z: 0 },
    pointer: {
      x: 0,
      y: 0,
      inside: false,
      down: false,
      pointerId: null,
      orbit: false,
      orbitX: 0,
      orbitY: 0,
    },
    dangerShown: false,
  };
  let fruitIdCounter = 0;

  const cam = {
    yaw: 0,
    pitch: CAM_BASE_PITCH,
    yawTarget: 0,
    pitchTarget: CAM_BASE_PITCH,
  };

  function loadBest() {
    try {
      const raw = window.localStorage.getItem(BEST_KEY);
      const n = raw ? parseInt(raw, 10) : 0;
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch (err) {
      return 0;
    }
  }

  function saveBest(value) {
    try {
      window.localStorage.setItem(BEST_KEY, String(value));
    } catch (err) {
      /* ignore */
    }
  }

  // =====================================================================
  //  WebGL setup
  // =====================================================================
  let gl = null;
  let mainProg = null;
  let shadowProg = null;
  let particleProg = null;
  let mainU = null;
  let shadowU = null;
  let particleU = null;
  let sphereHi = null;
  let sphereLo = null;
  let boxMesh = null;
  let shadowQuad = null;
  let ringMesh = null;
  let particleVao = null;
  let particleBuf = null;
  let particleData = new Float32Array(MAX_PARTICLES * 8);
  let particleCount = 0;

  let cssW = 1;
  let cssH = 1;
  let pixelRatio = 1;

  let eye = [0, 15, 20];
  let target = [0, CAM_TARGET_Y, 0];
  let camForward = [0, -0.55, -0.83];
  let camRight = [1, 0, 0];
  let camUp = [0, 0.83, -0.55];
  let camAspect = 1;
  let viewProj = new Float32Array(16);

  const MAIN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormalMat;
out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec3 vLocal;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(uNormalMat * aNormal);
  vLocal = aPos;
  gl_Position = uViewProj * wp;
}`;

  const MAIN_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vWorldNormal;
in vec3 vLocal;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uCamPos;
uniform float uGloss;
uniform float uSpec;
uniform float uAlpha;
uniform float uPattern;
uniform float uTankHalf;
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

float fbm3(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * noise3(p);
    p = p * 2.03 + vec3(11.7, 7.3, 3.1);
    a *= 0.5;
  }
  return s;
}

void main() {
  vec3 p = normalize(vLocal);
  int pat = int(uPattern + 0.5);
  vec3 base = uColorA;

  if (pat == 0) {
    base = mix(uColorA, uColorB, smoothstep(-0.9, 0.9, p.y));
  } else if (pat == 1) {
    // Grape: glossy purple, cloudy bloom
    float n = fbm3(p * 3.2 + 7.0);
    float t = clamp(0.28 + 0.55 * (p.y * 0.5 + 0.5) + (n - 0.5) * 0.75, 0.0, 1.0);
    base = mix(uColorA, uColorB, t);
    float dots = smoothstep(0.6, 0.78, noise3(p * 8.0 + 2.0));
    base *= 0.93 + 0.12 * dots;
  } else if (pat == 2) {
    // Strawberry: red body with pale seeds
    float n = fbm3(p * 3.5 + 13.0);
    float t = clamp(0.24 + 0.6 * (p.y * 0.5 + 0.5) + (n - 0.5) * 0.38, 0.0, 1.0);
    base = mix(uColorA, uColorB, t);
    float lon = atan(p.z, p.x);
    float lat = asin(clamp(p.y, -0.999, 0.999));
    vec2 g = vec2(lon * 3.3, lat * 5.3);
    vec2 cell = floor(g);
    vec2 gf = fract(g) - 0.5;
    vec2 jitter = vec2(hash21(cell + 1.3), hash21(cell + 5.7)) - 0.5;
    float d = length((gf - jitter * 0.42) * vec2(1.0, 0.82));
    float seed = smoothstep(0.16, 0.055, d) * smoothstep(0.14, 0.42, cos(lat));
    base = mix(base, vec3(1.0, 0.85, 0.4), seed * 0.9);
    base = mix(base, vec3(1.0, 0.56, 0.54), smoothstep(0.4, 0.95, p.y) * 0.25);
  } else if (pat == 3) {
    // Orange: warm citrus pores
    float n = fbm3(p * 4.6 + 21.0);
    float t = clamp(0.36 + 0.36 * p.y + 0.58 * (n - 0.5), 0.0, 1.0);
    base = mix(uColorA, uColorB, t);
    float pores = pow(noise3(p * 25.0), 2.0);
    base *= 0.9 + 0.2 * pores;
    base = mix(base, base * vec3(1.06, 0.93, 0.8), smoothstep(0.0, -0.9, p.y) * 0.55);
  } else if (pat == 4) {
    // Apple: streaky red with golden blush
    float n = fbm3(p * 2.7 + 31.0);
    float lon = atan(p.z, p.x);
    float streak = 0.5 + 0.5 * sin(lon * 5.0 + p.y * 2.0 + n * 3.0);
    float t = clamp(0.28 + 0.43 * (p.y * 0.5 + 0.5) + 0.3 * (n - 0.5) + 0.12 * streak, 0.0, 1.0);
    base = mix(uColorA, uColorB, t);
    float blush = smoothstep(0.54, 0.92, noise3(p * 1.7 + vec3(9.0, 2.0, 2.0)));
    base = mix(base, vec3(0.99, 0.72, 0.3), blush * 0.24);
  } else if (pat == 5) {
    // Pomelo: pale yellow-green with pores and a soft blush
    float n = fbm3(p * 4.2 + 41.0);
    float t = clamp(0.3 + 0.4 * p.y + 0.56 * (n - 0.5), 0.0, 1.0);
    base = mix(uColorA, uColorB, t);
    float pores = pow(noise3(p * 24.0 + 3.0), 2.0);
    base *= 0.93 + 0.14 * pores;
    float blush = smoothstep(0.55, 0.95, noise3(p * 1.4 + vec3(3.0)));
    base = mix(base, vec3(0.94, 0.84, 0.45), blush * 0.24);
  } else if (pat == 6) {
    // Watermelon: wavy dark/light green stripes
    float lon = atan(p.z, p.x);
    float wobble = 0.35 * sin(p.y * 3.4 + p.x * 1.7);
    float stripe = sin(lon * 7.0 + wobble * 2.2 + p.y * 0.35);
    float s = smoothstep(-0.12, 0.45, stripe);
    base = mix(uColorA, uColorB, s * 0.93);
    float fine = 0.93 + 0.07 * sin(lon * 46.0 + p.y * 5.0);
    float n = fbm3(p * 3.0 + 51.0);
    base *= fine * (0.9 + 0.2 * n);
  } else if (pat == 7) {
    // Leaf
    float n = fbm3(p * 3.0 + 61.0);
    float t = clamp(0.34 + 0.46 * p.y + 0.22 * (n - 0.5), 0.0, 1.0);
    base = mix(uColorA, uColorB, t);
    float vein = smoothstep(0.09, 0.0, abs(p.x)) * 0.35 + smoothstep(0.07, 0.0, abs(p.z - 0.22 * p.x)) * 0.2;
    base = mix(base, uColorB * 1.1 + 0.06, clamp(vein, 0.0, 0.55));
  } else if (pat == 8) {
    // Stem
    float ribs = 0.5 + 0.5 * sin(p.x * 15.0 + p.z * 12.0);
    base = mix(uColorA, uColorB, clamp(ribs * 0.5 + 0.25 + p.y * 0.2, 0.0, 1.0));
  } else if (pat == 9) {
    // Checkered tray floor
    float cx = step(0.5, fract(vWorldPos.x * 1.12 + 0.03));
    float cz = step(0.5, fract(vWorldPos.z * 1.12 + 0.03));
    base = mix(uColorA, uColorB, abs(cx - cz));
    float edgeDist = min(uTankHalf - abs(vWorldPos.x), uTankHalf - abs(vWorldPos.z));
    base *= mix(0.84, 1.0, smoothstep(0.0, 0.55, edgeDist));
    base *= 0.96 + 0.04 * noise3(vWorldPos * 5.0);
  }

  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L1 = normalize(vec3(-0.42, 0.86, 0.35));
  vec3 L2 = normalize(vec3(0.62, 0.3, 0.5));

  float diff = max(dot(N, L1), 0.0);
  float wrap = max((dot(N, L1) + 0.32) / 1.32, 0.0);
  float diff2 = max(dot(N, L2), 0.0);
  vec3 H = normalize(L1 + V);
  float spec = pow(max(dot(N, H), 0.0), max(uGloss, 1.0)) * (0.3 + 0.7 * max(dot(N, L1), 0.0));
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);

  vec3 col = base * (vec3(0.4) + vec3(1.02, 0.96, 0.86) * wrap * 0.74 + vec3(0.2, 0.25, 0.3) * diff2);
  col += vec3(1.0, 0.97, 0.9) * spec * 0.9 * uSpec;
  col += vec3(0.72, 0.9, 1.0) * rim * 0.18 * uSpec + base * rim * 0.14;
  col = pow(clamp(col, 0.0, 1.0), vec3(0.92));
  outColor = vec4(col, uAlpha);
}`;

  const SHADOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uModel;
uniform mat4 uViewProj;
out vec2 vUv;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vUv = aPos.xz + 0.5;
  gl_Position = uViewProj * wp;
}`;

  const SHADOW_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uAlpha;
uniform vec3 uColor;
out vec4 outColor;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = pow(1.0 - d, 1.7);
  a *= a;
  outColor = vec4(uColor, a * uAlpha);
}`;

  const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aColor;
layout(location = 2) in float aSize;
uniform mat4 uViewProj;
uniform float uPointScale;
out vec4 vColor;
void main() {
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(aSize * uPointScale / max(clip.w, 0.1), 1.0, 90.0);
  vColor = aColor;
}`;

  const PARTICLE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 outColor;
void main() {
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float d = length(pc);
  if (d > 1.0) discard;
  float a = 1.0 - smoothstep(0.62, 1.0, d);
  float light = 0.86 + 0.3 * (-pc.y);
  outColor = vec4(vColor.rgb * light, vColor.a * a);
}`;

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error('Shader compile failed: ' + log);
    }
    return shader;
  }

  function createProgram(vsSource, fsSource, uniformNames) {
    const vs = compileShader(gl.VERTEX_SHADER, vsSource);
    const fs = compileShader(gl.FRAGMENT_SHADER, fsSource);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error('Program link failed: ' + log);
    }
    const uniforms = {};
    uniformNames.forEach((name) => {
      uniforms[name] = gl.getUniformLocation(prog, name);
    });
    return { program: prog, uniforms };
  }

  function createMesh(positions, normals, indices) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normals), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return { vao, indexCount: indices.length };
  }

  function buildSphere(segments, rings) {
    const positions = [];
    const normals = [];
    for (let r = 0; r <= rings; r++) {
      const lat = -Math.PI / 2 + (Math.PI * r) / rings;
      const cy = Math.cos(lat);
      const y = Math.sin(lat);
      for (let s = 0; s <= segments; s++) {
        const lon = (TAU * s) / segments;
        const x = cy * Math.cos(lon);
        const z = cy * Math.sin(lon);
        positions.push(x, y, z);
        normals.push(x, y, z);
      }
    }
    const indices = [];
    const stride = segments + 1;
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segments; s++) {
        const a = r * stride + s;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    return { positions, normals, indices };
  }

  function buildBox() {
    const faces = [
      // +x
      { n: [1, 0, 0], p: [[0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5]] },
      // -x
      { n: [-1, 0, 0], p: [[-0.5, -0.5, 0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5]] },
      // +y
      { n: [0, 1, 0], p: [[-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5]] },
      // -y
      { n: [0, -1, 0], p: [[-0.5, -0.5, 0.5], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5]] },
      // +z
      { n: [0, 0, 1], p: [[0.5, -0.5, 0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5]] },
      // -z
      { n: [0, 0, -1], p: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
    ];
    const positions = [];
    const normals = [];
    const indices = [];
    faces.forEach((face, fi) => {
      face.p.forEach((v) => {
        positions.push(v[0], v[1], v[2]);
        normals.push(face.n[0], face.n[1], face.n[2]);
      });
      const base = fi * 4;
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
    return { positions, normals, indices };
  }

  function buildShadowQuad() {
    const positions = [-0.5, 0, -0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5];
    const normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
    const indices = [0, 2, 1, 1, 2, 3];
    return { positions, normals, indices };
  }

  function buildRing(inner, outer, segments) {
    const positions = [];
    const normals = [];
    const indices = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      positions.push(c * inner, 0, s * inner, c * outer, 0, s * outer);
      normals.push(0, 1, 0, 0, 1, 0);
      if (i < segments) {
        const k = i * 2;
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    return { positions, normals, indices };
  }

  function initGL() {
    gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is not available');

    const main = createProgram(MAIN_VS, MAIN_FS, [
      'uModel', 'uViewProj', 'uNormalMat', 'uColorA', 'uColorB', 'uCamPos',
      'uGloss', 'uSpec', 'uAlpha', 'uPattern', 'uTankHalf',
    ]);
    mainProg = main.program;
    mainU = main.uniforms;

    const shadow = createProgram(SHADOW_VS, SHADOW_FS, ['uModel', 'uViewProj', 'uAlpha', 'uColor']);
    shadowProg = shadow.program;
    shadowU = shadow.uniforms;

    const particle = createProgram(PARTICLE_VS, PARTICLE_FS, ['uViewProj', 'uPointScale']);
    particleProg = particle.program;
    particleU = particle.uniforms;

    const hi = buildSphere(56, 36);
    sphereHi = createMesh(hi.positions, hi.normals, hi.indices);
    const lo = buildSphere(24, 16);
    sphereLo = createMesh(lo.positions, lo.normals, lo.indices);
    const bx = buildBox();
    boxMesh = createMesh(bx.positions, bx.normals, bx.indices);
    const sq = buildShadowQuad();
    shadowQuad = createMesh(sq.positions, sq.normals, sq.indices);
    const rg = buildRing(0.78, 1.0, 72);
    ringMesh = createMesh(rg.positions, rg.normals, rg.indices);

    particleVao = gl.createVertexArray();
    gl.bindVertexArray(particleVao);
    particleBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf);
    gl.bufferData(gl.ARRAY_BUFFER, particleData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);
    gl.bindVertexArray(null);

    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  // =====================================================================
  //  Render helpers
  // =====================================================================
  const STYLES = {
    floor: { pattern: 9, colorA: [1.0, 0.955, 0.865], colorB: [0.965, 0.895, 0.78], gloss: 8, spec: 0.14, alpha: 1 },
    tray: { pattern: 0, colorA: [0.8, 0.51, 0.33], colorB: [0.96, 0.75, 0.54], gloss: 14, spec: 0.3, alpha: 1 },
    trayFoot: { pattern: 0, colorA: [0.68, 0.4, 0.25], colorB: [0.82, 0.55, 0.36], gloss: 10, spec: 0.2, alpha: 1 },
    rim: { pattern: 0, colorA: [1.0, 0.97, 0.9], colorB: [1.0, 0.86, 0.69], gloss: 34, spec: 0.5, alpha: 1 },
    post: { pattern: 0, colorA: [1.0, 0.975, 0.92], colorB: [0.97, 0.86, 0.7], gloss: 28, spec: 0.45, alpha: 1 },
    glass: { pattern: 0, colorA: [0.62, 0.86, 0.98], colorB: [0.9, 0.97, 1.0], gloss: 90, spec: 0.9, alpha: 0.1 },
    danger: { pattern: 0, colorA: [1.0, 0.36, 0.26], colorB: [1.0, 0.2, 0.16], gloss: 26, spec: 0.25, alpha: 0.5 },
    ghostRing: { pattern: 0, colorA: [1.0, 0.48, 0.34], colorB: [1.0, 0.68, 0.46], gloss: 24, spec: 0.2, alpha: 0.8 },
    guide: { pattern: 0, colorA: [1.0, 0.52, 0.38], colorB: [1.0, 0.72, 0.55], gloss: 16, spec: 0.1, alpha: 0.22 },
  };

  function drawStyled(mesh, model, style, alphaOverride) {
    gl.uniformMatrix4fv(mainU.uModel, false, model);
    const normalMat = normalMatrixFromMat4(model);
    gl.uniformMatrix3fv(mainU.uNormalMat, false, normalMat);
    gl.uniform3fv(mainU.uColorA, style.colorA);
    gl.uniform3fv(mainU.uColorB, style.colorB);
    gl.uniform1f(mainU.uGloss, style.gloss);
    gl.uniform1f(mainU.uSpec, style.spec === undefined ? 1 : style.spec);
    gl.uniform1f(mainU.uPattern, style.pattern);
    gl.uniform1f(mainU.uAlpha, alphaOverride === undefined ? style.alpha : alphaOverride);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  function drawBox(cx, cy, cz, sx, sy, sz, style, alphaOverride) {
    drawStyled(boxMesh, trsMatrix(cx, cy, cz, sx, sy, sz), style, alphaOverride);
  }

  function drawFruitBody(type, quat, px, py, pz, radius, alpha, scaleMul, transparentOrder) {
    const def = FRUITS[type];
    const s = radius * (scaleMul === undefined ? 1 : scaleMul);
    const shape = def.shape || [1, 1, 1];
    const bodyMatrix = quatTRS(quat, px, py, pz, s * shape[0], s * shape[1], s * shape[2]);
    const bodyStyle = { pattern: def.pattern, colorA: def.colorA, colorB: def.colorB, gloss: def.gloss, spec: 1, alpha: 1 };
    const parts = ACCESSORIES[def.id];

    const drawParts = () => {
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const local = quatTRS(part.q, part.p[0], part.p[1], part.p[2], part.s[0], part.s[1], part.s[2]);
        drawStyled(sphereLo, mat4Multiply(bodyMatrix, local), part.style, alpha);
      }
    };

    if (transparentOrder) {
      drawParts();
      drawStyled(sphereHi, bodyMatrix, bodyStyle, alpha);
    } else {
      drawStyled(sphereHi, bodyMatrix, bodyStyle, alpha);
      drawParts();
    }
  }

  function drawFruit(f) {
    drawFruitBody(f.type, f.quat, f.pos[0], f.pos[1], f.pos[2], f.r, 1, f.scale, false);
  }

  function renderOpaqueScene() {
    const H = TANK.height;
    const half = TANK.half;
    const floorSize = 2 * (half + 0.36);
    const traySize = 2 * (half + 0.58);
    const postPos = half + 0.02;

    // Tray / floor
    drawBox(0, -0.475, 0, traySize, 0.55, traySize, STYLES.tray);
    drawBox(0, -0.775, 0, traySize - 0.34, 0.1, traySize - 0.34, STYLES.trayFoot);
    drawBox(0, -0.1, 0, floorSize, 0.2, floorSize, STYLES.floor);

    // Corner posts
    const corners = [[-postPos, -postPos], [postPos, -postPos], [-postPos, postPos], [postPos, postPos]];
    corners.forEach((c) => {
      drawBox(c[0], H / 2 + 0.03, c[1], 0.15, H + 0.06, 0.15, STYLES.post);
    });

    // Top rim
    const rimExtent = 2 * (half + 0.18);
    drawBox(0, H + 0.075, -(half + 0.015), rimExtent, 0.14, 0.17, STYLES.rim);
    drawBox(0, H + 0.075, half + 0.015, rimExtent, 0.14, 0.17, STYLES.rim);
    drawBox(-(half + 0.015), H + 0.075, 0, 0.17, 0.14, rimExtent, STYLES.rim);
    drawBox(half + 0.015, H + 0.075, 0, 0.17, 0.14, rimExtent, STYLES.rim);

    // Fruits (opaque, with depth writes)
    for (let i = 0; i < G.fruits.length; i++) {
      const f = G.fruits[i];
      if (f.alive) drawFruit(f);
    }
  }

  function renderShadows() {
    gl.useProgram(shadowProg);
    gl.uniformMatrix4fv(shadowU.uViewProj, false, viewProj);
    gl.uniform3fv(shadowU.uColor, [0.2, 0.13, 0.12]);
    for (let i = 0; i < G.fruits.length; i++) {
      const f = G.fruits[i];
      if (!f.alive) continue;
      const h = Math.max(0, f.pos[1] - f.r);
      const size = f.r * (3.0 - 0.05 * Math.min(h, 6));
      const alpha = 0.37 * clamp(1 - h / 16, 0.22, 1) * clamp(f.scale, 0.5, 1.1);
      const m = trsMatrix(f.pos[0] + h * 0.1, 0.012, f.pos[2] - h * 0.06, size, 1, size);
      gl.uniformMatrix4fv(shadowU.uModel, false, m);
      gl.uniform1f(shadowU.uAlpha, alpha);
      gl.bindVertexArray(shadowQuad.vao);
      gl.drawElements(gl.TRIANGLES, shadowQuad.indexCount, gl.UNSIGNED_SHORT, 0);
    }
  }

  function currentAimForNext() {
    const r = FRUITS[G.nextType].radius;
    return clampAim(G.aim.x, G.aim.z, r);
  }

  function renderAimHelper() {
    if (G.state !== 'playing' || G.cooldown > 0) return;
    const def = FRUITS[G.nextType];
    const r = def.radius;
    const aim = currentAimForNext();
    const pulse = 0.5 + 0.5 * Math.sin(G.time * 5.0);
    const ghostY = TANK.spawnY + Math.sin(G.time * 2.4) * 0.045;

    // Target ring on the floor
    drawStyled(
      ringMesh,
      trsMatrix(aim.x, 0.035, aim.z, r * 0.94, 1, r * 0.94),
      STYLES.ghostRing,
      0.62 + pulse * 0.25
    );

    // Hairline drop guide
    const guideH = Math.max(0.25, ghostY - r - 0.15);
    drawBox(aim.x, 0.05 + guideH / 2, aim.z, 0.026, guideH, 0.026, STYLES.guide, 0.2 + pulse * 0.08);

    // Translucent preview fruit
    drawFruitBody(G.nextType, quatIdentity(), aim.x, ghostY, aim.z, r, 0.66, 1, true);
  }

  function renderGlassAndDanger() {
    const H = TANK.height;
    const half = TANK.half;
    const dangerLevel = clamp(G.overTimer / 2, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(G.time * 9.0);

    // Glass walls (drawn back to front, no depth writes)
    drawBox(0, H / 2, -half, 2 * half + 0.05, H, 0.034, STYLES.glass, 0.085);
    drawBox(-half, H / 2, 0, 0.034, H, 2 * half + 0.05, STYLES.glass, 0.075);
    drawBox(half, H / 2, 0, 0.034, H, 2 * half + 0.05, STYLES.glass, 0.075);
    drawBox(0, H / 2, half, 2 * half + 0.05, H, 0.034, STYLES.glass, 0.06);

    // Danger line around the tank
    const lineAlpha = 0.44 + dangerLevel * 0.34 + dangerLevel * pulse * 0.14;
    const d = TANK.danger;
    const inset = half - 0.035;
    drawBox(0, d, -inset, 2 * half - 0.04, 0.042, 0.026, STYLES.danger, lineAlpha);
    drawBox(0, d, inset, 2 * half - 0.04, 0.042, 0.026, STYLES.danger, lineAlpha);
    drawBox(-inset, d, 0, 0.026, 0.042, 2 * half - 0.04, STYLES.danger, lineAlpha);
    drawBox(inset, d, 0, 0.026, 0.042, 2 * half - 0.04, STYLES.danger, lineAlpha);

    // Glossy sheen strips on the front glass
    const sheen = 0.055 + dangerLevel * 0.02;
    gl.bindVertexArray(null);
    drawBox(-half + 0.65, H * 0.56, half - 0.005, 0.1, H * 0.72, 0.01, STYLES.glass, sheen);
    drawBox(-half + 0.85, H * 0.5, half - 0.005, 0.035, H * 0.62, 0.01, STYLES.glass, sheen * 0.8);
  }

  function renderParticles() {
    if (!G.particles.length) return;
    particleCount = 0;
    const arr = particleData;
    for (let i = 0; i < G.particles.length && particleCount < MAX_PARTICLES; i++) {
      const p = G.particles[i];
      const fade = clamp(p.life / p.maxLife, 0, 1);
      const o = particleCount * 8;
      arr[o] = p.pos[0];
      arr[o + 1] = p.pos[1];
      arr[o + 2] = p.pos[2];
      arr[o + 3] = p.color[0];
      arr[o + 4] = p.color[1];
      arr[o + 5] = p.color[2];
      arr[o + 6] = Math.pow(fade, 0.7) * 0.95;
      arr[o + 7] = p.size;
      particleCount++;
    }
    if (!particleCount) return;

    gl.useProgram(particleProg);
    gl.uniformMatrix4fv(particleU.uViewProj, false, viewProj);
    gl.uniform1f(particleU.uPointScale, canvas.height / (2 * Math.tan(FOV / 2)));
    gl.bindVertexArray(particleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr.subarray(0, particleCount * 8));
    gl.drawArrays(gl.POINTS, 0, particleCount);
  }

  function render() {
    if (!gl) return;
    const dangerLevel = clamp(G.overTimer / 2, 0, 1);

    // A slight red tint on the background when the stack is close to the top.
    if (dangerLevel > 0.01) {
      gl.clearColor(0.28 * dangerLevel * 0.25, 0, 0, 0);
    } else {
      gl.clearColor(0, 0, 0, 0);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    gl.useProgram(mainProg);
    gl.uniformMatrix4fv(mainU.uViewProj, false, viewProj);
    gl.uniform3fv(mainU.uCamPos, eye);
    gl.uniform1f(mainU.uTankHalf, TANK.half);

    // 1) Opaque scene
    renderOpaqueScene();

    // 2) Transparent layers
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    // Soft floor shadows
    renderShadows();

    gl.useProgram(mainProg);
    gl.uniformMatrix4fv(mainU.uViewProj, false, viewProj);
    gl.uniform3fv(mainU.uCamPos, eye);
    gl.uniform1f(mainU.uTankHalf, TANK.half);

    // Target ring, guide line, and translucent preview
    renderAimHelper();

    // Glass, sheen, danger line
    renderGlassAndDanger();

    // Juice droplets on top
    renderParticles();

    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.useProgram(null);
  }

  // =====================================================================
  //  Camera
  // =====================================================================
  function updateCamera(dt) {
    const k = 1 - Math.exp(-dt * 10);
    cam.yaw += (cam.yawTarget - cam.yaw) * k;
    cam.pitch += (cam.pitchTarget - cam.pitch) * k;

    camAspect = cssW / Math.max(cssH, 1);
    const fitDist = (TANK.half + 0.75) / (Math.tan(FOV / 2) * Math.max(camAspect, 0.2));
    const dist = Math.max(CAM_BASE_DIST, fitDist);

    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    let ex = Math.sin(cam.yaw) * cp * dist;
    let ey = CAM_TARGET_Y + sp * dist;
    let ez = Math.cos(cam.yaw) * cp * dist;

    if (G.shake > 0.001) {
      const s = G.shake;
      ex += Math.sin(G.time * 73) * s * 0.24;
      ey += Math.sin(G.time * 91 + 1.3) * s * 0.2;
      ez += Math.cos(G.time * 67 + 0.4) * s * 0.12;
    }

    eye = [ex, ey, ez];
    target = [0, CAM_TARGET_Y, 0];

    let fx = target[0] - eye[0];
    let fy = target[1] - eye[1];
    let fz = target[2] - eye[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    camForward = [fx, fy, fz];

    // right = normalize(cross(forward, worldUp))
    let rx = -fz;
    let ry = 0;
    let rz = fx;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl;
    rz /= rl;
    camRight = [rx, 0, rz];

    // up = cross(right, forward)
    camUp = [
      camRight[1] * camForward[2] - camRight[2] * camForward[1],
      camRight[2] * camForward[0] - camRight[0] * camForward[2],
      camRight[0] * camForward[1] - camRight[1] * camForward[0],
    ];

    const view = mat4LookAt(eye, target, [0, 1, 0]);
    const proj = mat4Perspective(FOV, camAspect, 0.1, 90);
    viewProj = mat4Multiply(proj, view);
  }

  function rotateCamera(delta) {
    cam.yawTarget = clamp(cam.yawTarget + delta, -1.05, 1.05);
  }

  function resetCamera() {
    cam.yawTarget = 0;
    cam.pitchTarget = CAM_BASE_PITCH;
  }

  // =====================================================================
  //  Resize
  // =====================================================================
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * pr));
    const h = Math.max(1, Math.round(rect.height * pr));
    cssW = Math.max(1, rect.width);
    cssH = Math.max(1, rect.height);
    pixelRatio = pr;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
  }

  // =====================================================================
  //  Pointer aiming
  // =====================================================================
  function clampAim(x, z, r) {
    const lim = Math.max(0, TANK.half - r - 0.015);
    return { x: clamp(x, -lim, lim), z: clamp(z, -lim, lim) };
  }

  function rayToFloor(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const tanHalf = Math.tan(FOV / 2);
    const dx = camForward[0] + camRight[0] * nx * tanHalf * camAspect + camUp[0] * ny * tanHalf;
    const dy = camForward[1] + camRight[1] * nx * tanHalf * camAspect + camUp[1] * ny * tanHalf;
    const dz = camForward[2] + camRight[2] * nx * tanHalf * camAspect + camUp[2] * ny * tanHalf;
    if (dy > -0.015) return null;
    const t = (0 - eye[1]) / dy;
    if (t <= 0) return null;
    return { x: eye[0] + dx * t, z: eye[2] + dz * t };
  }

  function updateAimFromPointer(clientX, clientY) {
    const hit = rayToFloor(clientX, clientY);
    if (!hit) return;
    const r = FRUITS[G.nextType].radius;
    const a = clampAim(hit.x, hit.z, r);
    G.aim.x = a.x;
    G.aim.z = a.z;
  }

  function nudgeAim(dx, dz) {
    if (G.state !== 'playing') return;
    const r = FRUITS[G.nextType].radius;
    const a = clampAim(G.aim.x + dx, G.aim.z + dz, r);
    G.aim.x = a.x;
    G.aim.z = a.z;
    G.pointer.inside = false;
  }

  // =====================================================================
  //  Physics
  // =====================================================================
  function pickNextType() {
    const roll = Math.random();
    if (roll < 0.4) return 0;
    if (roll < 0.74) return 1;
    return 2;
  }

  function spawnFruit(type, x, y, z, opts) {
    const o = opts || {};
    const def = FRUITS[type];
    const r = def.radius;
    const f = {
      id: ++fruitIdCounter,
      type,
      r,
      invMass: 1 / (r * r * r),
      pos: [x, y, z],
      vel: o.vel ? [o.vel[0], o.vel[1], o.vel[2]] : [0, 0, 0],
      quat: o.quat || quatRandom(),
      omega: o.omega || [rand(-0.6, 0.6), rand(-0.7, 0.7), rand(-0.6, 0.6)],
      age: 0,
      pop: o.pop === undefined ? 1 : o.pop,
      scale: o.pop === 0 ? 0.58 : 1,
      alive: true,
      mergePending: false,
      grounded: false,
      landCooldown: 0,
    };
    G.fruits.push(f);
    return f;
  }

  function tryDropAt(x, z, ignoreCooldown) {
    if (G.state !== 'playing') return false;
    if (!ignoreCooldown && G.cooldown > 0) return false;
    const type = G.nextType;
    const r = FRUITS[type].radius;
    const a = clampAim(x, z, r);
    G.aim.x = a.x;
    G.aim.z = a.z;
    const f = spawnFruit(type, a.x, TANK.spawnY, a.z, {
      vel: [0, -4.6, 0],
      pop: 1,
    });
    f.landCooldown = 0.35;
    G.cooldown = 0.3;
    G.nextType = pickNextType();
    updateNextUI(true);
    sfxDrop();
    return true;
  }

  function resolveBoundaries(f) {
    const lim = TANK.half - f.r;
    if (f.pos[0] < -lim) {
      f.pos[0] = -lim;
      if (f.vel[0] < 0) f.vel[0] *= -0.16;
    } else if (f.pos[0] > lim) {
      f.pos[0] = lim;
      if (f.vel[0] > 0) f.vel[0] *= -0.16;
    }
    if (f.pos[2] < -lim) {
      f.pos[2] = -lim;
      if (f.vel[2] < 0) f.vel[2] *= -0.16;
    } else if (f.pos[2] > lim) {
      f.pos[2] = lim;
      if (f.vel[2] > 0) f.vel[2] *= -0.16;
    }
    if (f.pos[1] < f.r) {
      f.pos[1] = f.r;
      if (f.vel[1] < 0) {
        if (f.vel[1] < -1.6) {
          const impact = -f.vel[1];
          f.vel[1] = -f.vel[1] * 0.13;
          if (f.landCooldown <= 0 && impact > 3.2) {
            f.landCooldown = 0.25;
            sfxLand(clamp(impact * 0.012, 0.04, 0.14));
          }
        } else {
          f.vel[1] = 0;
        }
      }
    } else if (f.pos[1] > 15) {
      f.pos[1] = 15;
      if (f.vel[1] > 0) f.vel[1] = 0;
    }
  }

  function resolveCollision(a, b, dx, dy, dz, dist, sumR) {
    let nx;
    let ny;
    let nz;
    if (dist < 1e-6) {
      nx = 0;
      ny = 1;
      nz = 0;
      dist = 1;
    } else {
      nx = dx / dist;
      ny = dy / dist;
      nz = dz / dist;
    }

    const invA = a.invMass;
    const invB = b.invMass;
    const invSum = invA + invB;

    const penetration = sumR - dist;
    if (penetration > 0.0006) {
      const corr = ((penetration - 0.0006) * 0.8) / invSum;
      a.pos[0] -= nx * corr * invA;
      a.pos[1] -= ny * corr * invA;
      a.pos[2] -= nz * corr * invA;
      b.pos[0] += nx * corr * invB;
      b.pos[1] += ny * corr * invB;
      b.pos[2] += nz * corr * invB;
    }

    let rvx = b.vel[0] - a.vel[0];
    let rvy = b.vel[1] - a.vel[1];
    let rvz = b.vel[2] - a.vel[2];
    const vn = rvx * nx + rvy * ny + rvz * nz;

    if (vn < 0) {
      const e = vn < -2.2 ? 0.13 : vn < -0.55 ? 0.045 : 0;
      const j = (-(1 + e) * vn) / invSum;

      a.vel[0] -= nx * j * invA;
      a.vel[1] -= ny * j * invA;
      a.vel[2] -= nz * j * invA;
      b.vel[0] += nx * j * invB;
      b.vel[1] += ny * j * invB;
      b.vel[2] += nz * j * invB;

      // Light tangential friction so piles settle instead of sliding forever.
      rvx = b.vel[0] - a.vel[0];
      rvy = b.vel[1] - a.vel[1];
      rvz = b.vel[2] - a.vel[2];
      const vn2 = rvx * nx + rvy * ny + rvz * nz;
      let tx = rvx - vn2 * nx;
      let ty = rvy - vn2 * ny;
      let tz = rvz - vn2 * nz;
      const tl = Math.hypot(tx, ty, tz);
      if (tl > 1e-5) {
        tx /= tl;
        ty /= tl;
        tz /= tl;
        const jt = Math.min(j * 0.16, tl / invSum);
        a.vel[0] += tx * jt * invA;
        a.vel[1] += ty * jt * invA;
        a.vel[2] += tz * jt * invA;
        b.vel[0] -= tx * jt * invB;
        b.vel[1] -= ty * jt * invB;
        b.vel[2] -= tz * jt * invB;
      }

      // A little visual spin from grazing hits.
      const spin = Math.min(4, Math.abs(vn) * 0.08);
      if (spin > 0.05) {
        a.omega[0] += (-nz * spin) * 0.5;
        a.omega[2] += (nx * spin) * 0.5;
        b.omega[0] += (nz * spin) * 0.5;
        b.omega[2] += (-nx * spin) * 0.5;
      }
    }
  }

  function processMerges() {
    if (!G.pendingMerges.length) return;
    const queue = G.pendingMerges.slice();
    G.pendingMerges.length = 0;

    for (let i = 0; i < queue.length; i++) {
      const a = queue[i][0];
      const b = queue[i][1];
      if (!a.alive || !b.alive) continue;
      a.alive = false;
      b.alive = false;
      a.mergePending = false;
      b.mergePending = false;

      const x = (a.pos[0] + b.pos[0]) * 0.5;
      const y = (a.pos[1] + b.pos[1]) * 0.5;
      const z = (a.pos[2] + b.pos[2]) * 0.5;
      const vx = (a.vel[0] + b.vel[0]) * 0.5;
      const vy = (a.vel[1] + b.vel[1]) * 0.5 + 0.75;
      const vz = (a.vel[2] + b.vel[2]) * 0.5;
      const newType = a.type + 1;
      const typeA = a.type;

      if (newType < FRUITS.length) {
        const def = FRUITS[newType];
        const nr = def.radius;
        const lim = TANK.half - nr;
        const nx = clamp(x, -lim, lim);
        const nz = clamp(z, -lim, lim);
        const ny = Math.max(nr, y);
        const merged = spawnFruit(newType, nx, ny, nz, {
          vel: [vx, vy, vz],
          pop: 0,
        });
        merged.landCooldown = 0.2;

        const points = def.score;
        addScore(points);
        if (newType === 5) G.hadWatermelon = true;
        burst(nx, ny, nz, newType, newType >= 5 ? 58 : 24 + newType * 3, newType >= 5 ? 1.35 : 1.0);
        spawnFloater(`+${points}`, `合成 ${def.name}！`, nx, ny + nr * 0.7, nz, newType >= 5);
        sfxMerge(newType);
        if (newType >= 5) {
          G.shake = Math.max(G.shake, 0.42);
        } else if (newType === 4) {
          G.shake = Math.max(G.shake, 0.14);
        }
      } else {
        // Two watermelons pop together for a big bonus!
        const points = FRUITS[5].score * 2;
        addScore(points);
        G.hadWatermelon = true;
        burst(x, Math.max(y, 1.2), z, 5, 120, 1.7);
        burst(x, Math.max(y, 1.2), z, 1, 26, 1.1);
        spawnFloater(`+${points}`, '双西瓜大爆炸！', x, Math.max(y, 1.2) + 1.0, z, true);
        sfxExplosion();
        G.shake = Math.max(G.shake, 0.75);
      }

      // A small bonus visual: the two source fruits vanish immediately.
      if (typeA === 5) G.hadWatermelon = true;
    }

    G.fruits = G.fruits.filter((f) => f.alive);
  }

  function tickPhysics(dt) {
    if (G.state !== 'playing') return;
    if (G.cooldown > 0) G.cooldown = Math.max(0, G.cooldown - dt);

    // Integrate
    for (let i = 0; i < G.fruits.length; i++) {
      const f = G.fruits[i];
      f.age += dt;
      if (f.landCooldown > 0) f.landCooldown -= dt;
      if (f.pop < 1) {
        f.pop = Math.min(1, f.pop + dt / 0.3);
        const t = f.pop - 1;
        const c1 = 1.70158;
        const c3 = c1 + 1;
        f.scale = 0.58 + 0.42 * (1 + c3 * t * t * t + c1 * t * t);
      } else {
        f.scale = 1;
      }

      f.vel[1] += GRAVITY * dt;
      f.pos[0] += f.vel[0] * dt;
      f.pos[1] += f.vel[1] * dt;
      f.pos[2] += f.vel[2] * dt;

      // Rolling/visual spin
      if (f.pos[1] <= f.r + 0.035) {
        const k = 1 - Math.exp(-dt * 9);
        f.omega[0] += (f.vel[2] / f.r - f.omega[0]) * k;
        f.omega[2] += (-f.vel[0] / f.r - f.omega[2]) * k;
        f.omega[1] *= 1 - dt * 2.5;
      } else {
        const d = 1 - dt * 0.18;
        f.omega[0] *= d;
        f.omega[1] *= d;
        f.omega[2] *= d;
      }
      integrateQuat(f.quat, f.omega[0], f.omega[1], f.omega[2], dt);
    }

    // Solve contacts
    const iterations = 7;
    for (let iter = 0; iter < iterations; iter++) {
      const fruits = G.fruits;
      for (let i = 0; i < fruits.length; i++) {
        const f = fruits[i];
        if (f.alive) resolveBoundaries(f);
      }

      for (let i = 0; i < fruits.length; i++) {
        const a = fruits[i];
        if (!a.alive || a.mergePending) continue;
        for (let j = i + 1; j < fruits.length; j++) {
          const b = fruits[j];
          if (!b.alive || b.mergePending) continue;

          const dx = b.pos[0] - a.pos[0];
          const dy = b.pos[1] - a.pos[1];
          const dz = b.pos[2] - a.pos[2];
          const sumR = a.r + b.r;
          const d2 = dx * dx + dy * dy + dz * dz;

          if (a.type === b.type) {
            const mergeLimit = sumR + 0.045;
            if (d2 < mergeLimit * mergeLimit) {
              a.mergePending = true;
              b.mergePending = true;
              G.pendingMerges.push([a, b]);
              continue;
            }
          }

          if (d2 < sumR * sumR) {
            resolveCollision(a, b, dx, dy, dz, Math.sqrt(d2), sumR);
          }
        }
      }
    }

    // Ground friction once per step for touching bodies.
    for (let i = 0; i < G.fruits.length; i++) {
      const f = G.fruits[i];
      if (f.pos[1] <= f.r + 0.012) {
        const fr = 1 - dt * 1.1;
        f.vel[0] *= fr;
        f.vel[2] *= fr;
        if (Math.abs(f.vel[0]) < 0.025) f.vel[0] = 0;
        if (Math.abs(f.vel[2]) < 0.025) f.vel[2] = 0;
        if (Math.abs(f.vel[1]) < 0.15) f.vel[1] = 0;
      }
    }

    processMerges();

    // Over-line timer
    let over = false;
    if (G.state === 'playing') {
      for (let i = 0; i < G.fruits.length; i++) {
        const f = G.fruits[i];
        if (f.age > 1.25 && f.pos[1] + f.r * 0.55 > TANK.danger && f.vel[1] > -4.5) {
          over = true;
          break;
        }
      }
      if (over) {
        G.overTimer += dt;
        if (G.overTimer >= 2.0) {
          endGame();
        }
      } else {
        G.overTimer = Math.max(0, G.overTimer - dt * 1.6);
      }
    }
  }

  // =====================================================================
  //  Particles / floaters
  // =====================================================================
  function burst(x, y, z, type, count, power) {
    const def = FRUITS[type];
    const brighten = (c, amt) => [lerp(c[0], 1, amt), lerp(c[1], 1, amt), lerp(c[2], 1, amt)];
    const colors = [
      brighten(def.colorA, 0.12),
      brighten(def.colorB, 0.06),
      [1.0, 0.96, 0.86],
    ];
    const p = power || 1;

    if (G.particles.length + count > MAX_PARTICLES) {
      G.particles.splice(0, G.particles.length + count - MAX_PARTICLES);
    }

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * TAU;
      const phi = Math.acos(rand(-1, 1));
      const sp = Math.sin(phi);
      const speed = rand(1.6, 5.2) * p;
      const dx = Math.cos(theta) * sp;
      const dy = Math.cos(phi);
      const dz = Math.sin(theta) * sp;
      const color = colors[i % 3];
      const life = rand(0.45, 1.0) * (p > 1.2 ? 1.25 : 1);
      G.particles.push({
        pos: [x + dx * 0.05, y + Math.abs(dy) * 0.05, z + dz * 0.05],
        vel: [dx * speed, Math.abs(dy) * speed + rand(0.8, 2.6) * p, dz * speed],
        life,
        maxLife: life,
        size: rand(0.085, 0.2) * (p > 1.2 ? 1.18 : 1),
        color,
      });
    }
  }

  function updateParticles(dt) {
    const list = G.particles;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      p.vel[1] += GRAVITY * 0.55 * dt;
      const drag = Math.exp(-dt * 0.9);
      p.vel[0] *= drag;
      p.vel[2] *= drag;
      p.pos[0] += p.vel[0] * dt;
      p.pos[1] += p.vel[1] * dt;
      p.pos[2] += p.vel[2] * dt;
      if (p.pos[1] < 0.03) {
        p.pos[1] = 0.03;
        if (p.vel[1] < 0) p.vel[1] *= -0.32;
        p.vel[0] *= 0.7;
        p.vel[2] *= 0.7;
      }
    }
  }

  function projectToScreen(x, y, z) {
    const m = viewProj;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.001) return null;
    const rect = canvas.getBoundingClientRect();
    const nx = cx / cw;
    const ny = cy / cw;
    return {
      x: rect.left + (nx * 0.5 + 0.5) * rect.width,
      y: rect.top + (-ny * 0.5 + 0.5) * rect.height,
    };
  }

  function spawnFloater(mainText, subText, x, y, z, big) {
    const pos = projectToScreen(x, y, z);
    if (!pos) return;
    const el = document.createElement('div');
    el.className = 'floater' + (big ? ' is-big' : '');
    el.style.left = `${Math.round(pos.x)}px`;
    el.style.top = `${Math.round(Math.max(92, Math.min(window.innerHeight - 100, pos.y)))}px`;
    el.innerHTML = `${mainText}<small>${subText}</small>`;
    floatersEl.appendChild(el);
    el.addEventListener('animationend', () => el.remove());
    window.setTimeout(() => {
      if (el.parentNode) el.remove();
    }, 1600);
  }

  // =====================================================================
  //  HUD / UI
  // =====================================================================
  let toastVisible = false;

  function iconHTML(type, size) {
    return `<span class="fruit-icon" data-fruit="${type}" style="--size:${size}px"></span>`;
  }

  function buildStaticUI() {
    const evoSizes = [22, 25, 28, 32, 36, 42];
    evoListEl.innerHTML = FRUITS.map((f, i) => (
      `<li>` +
        iconHTML(i, evoSizes[i]) +
        `<span class="evo-name">${f.name}</span>` +
        `<span class="evo-arrow" aria-hidden="true">→</span>` +
      `</li>`
    )).join('');

    const chainSizes = [26, 30, 34, 38, 42, 48];
    overlayChainEl.innerHTML = FRUITS.map((f, i) => (
      iconHTML(i, chainSizes[i]) +
      (i < FRUITS.length - 1 ? `<span class="chain-arrow" aria-hidden="true">→</span>` : '')
    )).join('');
  }

  function updateNextUI(animate) {
    const def = FRUITS[G.nextType];
    nextFruitEl.dataset.fruit = String(G.nextType);
    nextFruitEl.style.setProperty('--size', def.iconSize + 'px');
    nextNameEl.textContent = def.name;
    if (animate) {
      nextFruitEl.classList.remove('is-swapping');
      // Force a reflow so the pop animation can restart.
      void nextFruitEl.offsetWidth;
      nextFruitEl.classList.add('is-swapping');
    }
  }

  function updateScoreUI(bump) {
    scoreValueEl.textContent = String(G.score);
    bestValueEl.textContent = String(Math.max(G.best, G.score));
    if (bump) {
      scoreValueEl.classList.remove('is-bumped');
      void scoreValueEl.offsetWidth;
      scoreValueEl.classList.add('is-bumped');
    }
  }

  function addScore(points) {
    G.score += points;
    if (G.score > G.best) {
      G.best = G.score;
      G.beatBest = true;
      saveBest(G.best);
    }
    updateScoreUI(true);
  }

  function setOverlay(mode) {
    overlayEl.classList.toggle('is-result', mode === 'gameover');
    overlayEl.classList.remove('is-hidden');
    if (mode === 'gameover') {
      overlayKickerEl.textContent = '本局结束';
      let title;
      if (G.beatBest && G.score > 0) {
        title = '新纪录！果园大丰收';
      } else if (G.hadWatermelon) {
        title = '西瓜滚满了玻璃缸';
      } else {
        title = '差一点就合成大西瓜啦';
      }
      overlayTitleEl.textContent = title;
      overlayTextEl.innerHTML =
        `本局得分 <b>${G.score}</b> 分，最高分 <b>${G.best}</b> 分。<br>` +
        (G.hadWatermelon
          ? '两个大西瓜碰在一起还会大爆炸，下次试试看！'
          : '再来一局，解锁柚子和大西瓜吧！');
      overlayNoteEl.textContent = G.beatBest && G.score > 0
        ? '刷新了最高分，太棒了！'
        : '相同水果相碰升级，两个西瓜相碰还会大爆破';
      startBtnText.textContent = '再来一局';
      overlayChainEl.style.display = 'none';
    } else {
      overlayKickerEl.textContent = '3D · 水果合成';
      overlayTitleEl.textContent = '把果园装进玻璃缸';
      overlayTextEl.innerHTML = '相同的水果碰在一起，就会合成更大一颗。<br>看看你能滚出多大的西瓜！';
      overlayNoteEl.textContent = '玻璃缸里的水果超过红线 2 秒，游戏就结束啦';
      startBtnText.textContent = '开始游戏';
      overlayChainEl.style.display = '';
    }
  }

  function hideOverlay() {
    overlayEl.classList.add('is-hidden');
  }

  function setToast(visible) {
    if (toastVisible === visible) return;
    toastVisible = visible;
    dangerToastEl.classList.toggle('is-visible', visible);
  }

  function updateSoundUI() {
    soundBtn.classList.toggle('is-muted', audio.muted);
    soundBtn.setAttribute('aria-label', audio.muted ? '开启音效' : '关闭音效');
    soundBtn.title = audio.muted ? '开启音效' : '关闭音效';
  }

  function startGame() {
    ensureAudio();
    G.state = 'playing';
    G.score = 0;
    G.beatBest = false;
    G.fruits = [];
    G.particles = [];
    G.pendingMerges = [];
    G.cooldown = 0;
    G.overTimer = 0;
    G.hadWatermelon = false;
    G.shake = 0;
    G.nextType = pickNextType();
    G.aim.x = 0;
    G.aim.z = 0;
    G.pointer.down = false;
    G.pointer.orbit = false;
    G.pointer.pointerId = null;
    canvas.classList.remove('is-orbiting');
    floatersEl.innerHTML = '';
    setToast(false);
    hideOverlay();
    updateNextUI(false);
    updateScoreUI(false);
    sfxStart();
  }

  function endGame() {
    if (G.state !== 'playing') return;
    G.state = 'over';
    G.pointer.down = false;
    G.pointer.orbit = false;
    canvas.classList.remove('is-orbiting');
    setToast(false);
    updateScoreUI(false);
    setOverlay('gameover');
    sfxGameOver();
    G.shake = Math.max(G.shake, 0.3);
  }

  // =====================================================================
  //  Input
  // =====================================================================
  function bindInput() {
    // Aiming / dropping / orbit on the canvas
    canvas.addEventListener('pointerdown', (e) => {
      G.pointer.x = e.clientX;
      G.pointer.y = e.clientY;
      G.pointer.inside = true;

      if (e.button === 2 || e.button === 1) {
        e.preventDefault();
        G.pointer.orbit = true;
        G.pointer.orbitX = e.clientX;
        G.pointer.orbitY = e.clientY;
        canvas.classList.add('is-orbiting');
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (err) { /* ignore */ }
        return;
      }

      if (e.button !== 0) return;
      ensureAudio();
      G.pointer.down = true;
      G.pointer.pointerId = e.pointerId;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) { /* ignore */ }
      if (G.state === 'playing') updateAimFromPointer(e.clientX, e.clientY);
    });

    canvas.addEventListener('pointermove', (e) => {
      G.pointer.x = e.clientX;
      G.pointer.y = e.clientY;
      G.pointer.inside = true;

      if (G.pointer.orbit) {
        const dx = e.clientX - G.pointer.orbitX;
        const dy = e.clientY - G.pointer.orbitY;
        G.pointer.orbitX = e.clientX;
        G.pointer.orbitY = e.clientY;
        cam.yawTarget = clamp(cam.yawTarget - dx * 0.006, -1.05, 1.05);
        cam.pitchTarget = clamp(cam.pitchTarget + dy * 0.0045, 0.36, 1.02);
        return;
      }

      if (G.state === 'playing' && (G.pointer.down || !G.pointer.orbit)) {
        updateAimFromPointer(e.clientX, e.clientY);
      }
    });

    function finishPointer(e, cancelled) {
      if (G.pointer.orbit && (e.button === 2 || e.button === 1)) {
        G.pointer.orbit = false;
        canvas.classList.remove('is-orbiting');
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch (err) { /* ignore */ }
        return;
      }
      if (!G.pointer.down || e.pointerId !== G.pointer.pointerId) return;
      G.pointer.down = false;
      G.pointer.pointerId = null;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch (err) { /* ignore */ }

      if (cancelled) return;
      G.pointer.x = e.clientX;
      G.pointer.y = e.clientY;
      if (G.state === 'playing') {
        updateAimFromPointer(e.clientX, e.clientY);
        tryDropAt(G.aim.x, G.aim.z, false);
      }
    }

    canvas.addEventListener('pointerup', (e) => finishPointer(e, false));
    canvas.addEventListener('pointercancel', (e) => {
      if (G.pointer.orbit) {
        G.pointer.orbit = false;
        canvas.classList.remove('is-orbiting');
      }
      finishPointer(e, true);
    });

    canvas.addEventListener('pointerenter', (e) => {
      G.pointer.inside = true;
      G.pointer.x = e.clientX;
      G.pointer.y = e.clientY;
      if (G.state === 'playing') updateAimFromPointer(e.clientX, e.clientY);
    });

    canvas.addEventListener('pointerleave', () => {
      if (!G.pointer.down && !G.pointer.orbit) G.pointer.inside = false;
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Mouse wheel adjusts camera zoom/pitch subtly (optional convenience).
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      cam.pitchTarget = clamp(cam.pitchTarget + Math.sign(e.deltaY) * 0.03, 0.36, 1.02);
    }, { passive: false });

    // Buttons
    startBtn.addEventListener('click', () => startGame());
    restartBtn.addEventListener('click', () => {
      if (G.state === 'playing') startGame();
    });
    soundBtn.addEventListener('click', () => {
      audio.muted = !audio.muted;
      saveMuted(audio.muted);
      updateSoundUI();
      if (!audio.muted) {
        ensureAudio();
        tone(660, 0.1, { type: 'triangle', gain: 0.08 });
      }
    });
    rotateLeftBtn.addEventListener('click', () => rotateCamera(-0.3));
    rotateRightBtn.addEventListener('click', () => rotateCamera(0.3));

    nextFruitEl.addEventListener('animationend', (e) => {
      if (e.animationName === 'nextPop') nextFruitEl.classList.remove('is-swapping');
    });

    scoreValueEl.addEventListener('animationend', () => scoreValueEl.classList.remove('is-bumped'));
    bestValueEl.addEventListener('animationend', () => bestValueEl.classList.remove('is-bumped'));

    // Keyboard
    window.addEventListener('keydown', (e) => {
      if (e.repeat && (e.code === 'Space' || e.code === 'Enter')) return;

      const key = e.key.toLowerCase();
      if (key === 'q') {
        rotateCamera(-0.3);
        return;
      }
      if (key === 'e') {
        rotateCamera(0.3);
        return;
      }

      if (G.state !== 'playing') return;

      const step = 0.34;
      let handled = true;
      switch (e.code) {
        case 'ArrowLeft':
        case 'KeyA':
          nudgeAim(-step, 0);
          break;
        case 'ArrowRight':
        case 'KeyD':
          nudgeAim(step, 0);
          break;
        case 'ArrowUp':
        case 'KeyW':
          nudgeAim(0, -step);
          break;
        case 'ArrowDown':
        case 'KeyS':
          nudgeAim(0, step);
          break;
        case 'Space':
        case 'Enter':
          tryDropAt(G.aim.x, G.aim.z, false);
          break;
        case 'KeyR':
          resetCamera();
          break;
        default:
          handled = false;
      }
      if (handled) e.preventDefault();
    });

    window.addEventListener('blur', () => {
      G.pointer.down = false;
      G.pointer.orbit = false;
      canvas.classList.remove('is-orbiting');
    });

    window.addEventListener('resize', resize);
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(resize);
      ro.observe(canvas);
    }
  }

  // =====================================================================
  //  Main loop
  // =====================================================================
  let lastFrame = 0;
  let accumulator = 0;

  function frame(now) {
    const rawDt = (now - lastFrame) / 1000;
    lastFrame = now;
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0, 0.08);
    G.time += dt;

    // Idle camera sway on the title screen
    if (G.state === 'ready') {
      cam.yawTarget = Math.sin(G.time * 0.22) * 0.1;
      cam.pitchTarget = CAM_BASE_PITCH + Math.sin(G.time * 0.17) * 0.015;
    }

    G.shake *= Math.exp(-dt * 5.5);
    if (G.shake < 0.002) G.shake = 0;

    updateCamera(dt);

    if (G.state === 'playing') {
      accumulator += dt;
      let steps = 0;
      while (accumulator >= FIXED_DT && steps < 12 && G.state === 'playing') {
        tickPhysics(FIXED_DT);
        accumulator -= FIXED_DT;
        steps++;
      }
      if (steps >= 12) accumulator = 0;
    } else {
      accumulator = 0;
    }

    updateParticles(dt);

    // Over-line warning toast
    setToast(G.state === 'playing' && G.overTimer > 0.55);

    render();
    window.requestAnimationFrame(frame);
  }

  // =====================================================================
  //  Init
  // =====================================================================
  function showWebGLError(err) {
    if (err) console.error(err);
    webglErrorEl.hidden = false;
    overlayEl.classList.add('is-hidden');
  }

  function init() {
    G.best = loadBest();
    audio.muted = loadMuted();

    buildStaticUI();
    bindInput();
    updateSoundUI();
    updateNextUI(false);
    updateScoreUI(false);
    setOverlay('ready');

    try {
      resize();
      initGL();
    } catch (err) {
      showWebGLError(err);
      return;
    }

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      showWebGLError(new Error('WebGL context lost'));
    });

    // One-time audio unlock on the first gesture anywhere in the page.
    const unlock = () => {
      ensureAudio();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    // Small read-only-ish debug/test surface.
    window.__suika = {
      version: '1.0.0',
      getState() {
        return {
          state: G.state,
          score: G.score,
          best: G.best,
          nextType: G.nextType,
          cooldown: G.cooldown,
          overTimer: G.overTimer,
          hadWatermelon: G.hadWatermelon,
          aim: { x: G.aim.x, z: G.aim.z },
          fruits: G.fruits.filter((f) => f.alive).map((f) => ({
            id: f.id,
            type: f.type,
            r: f.r,
            pos: [f.pos[0], f.pos[1], f.pos[2]],
            vel: [f.vel[0], f.vel[1], f.vel[2]],
            age: f.age,
            scale: f.scale,
          })),
        };
      },
      startGame,
      dropAt(x, z, ignoreCooldown) {
        return tryDropAt(x, z, !!ignoreCooldown);
      },
      setNextType(type) {
        if (type >= 0 && type < FRUITS.length) {
          G.nextType = type;
          updateNextUI(true);
        }
      },
      debugSpawn(type, x, y, z, vx, vy, vz) {
        if (G.state !== 'playing') return null;
        if (type < 0 || type >= FRUITS.length) return null;
        const f = spawnFruit(type, x, y, z, {
          vel: [vx || 0, vy || 0, vz || 0],
          pop: 1,
        });
        return f.id;
      },
      debugEndGame() {
        endGame();
      },
      debugAimAt(x, z) {
        const a = clampAim(x, z, FRUITS[G.nextType].radius);
        G.aim.x = a.x;
        G.aim.z = a.z;
      },
      debugStep(seconds) {
        if (G.state !== 'playing') return false;
        const steps = Math.max(1, Math.round((seconds || 0) / FIXED_DT));
        for (let i = 0; i < steps && G.state === 'playing'; i++) {
          tickPhysics(FIXED_DT);
        }
        return true;
      },
      project(x, y, z) {
        return projectToScreen(x, y, z);
      },
      getCamera() {
        return { yaw: cam.yaw, pitch: cam.pitch, eye: eye.slice() };
      },
      getConstants() {
        return { tank: TANK, fruits: FRUITS.map((f) => ({ name: f.name, radius: f.radius })) };
      },
    };

    lastFrame = performance.now();
    window.requestAnimationFrame(frame);
  }

  init();
})();
