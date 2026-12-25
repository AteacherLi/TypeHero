/* ============================================================
 *  暗域突击 · 核心玩法
 *  第一人称移动 / 武器 / 敌人 AI / 波次 / 拾取 / HUD / 菜单
 * ============================================================ */
(function (global) {
  'use strict';

  const MD = global.MAP_DATA;
  const E = global.Engine;
  const MAPS = MD.MAPS;
  const C = E.C, sh = E.sh, mix = E.mix;
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;

  const GRAVITY = 19;
  const STEP_UP = 0.36;
  const PLAYER_RADIUS = 0.42;
  const PLAYER_HEIGHT_STAND = 1.82;
  const PLAYER_HEIGHT_CROUCH = 1.25;
  const BASE_FOV = 76 * DEG;
  const SENS = 0.00215;
  const MAX_PARTICLES = 650;

  /* ============================================================
   *  武器配置
   * ============================================================ */
  const WEAPONS = [
    {
      id: 'rifle', name: '突击步枪', short: '步枪', key: '1',
      mag: 30, reserve: 150, maxReserve: 300,
      damage: 27, pellets: 1, headMult: 2.0, rate: 0.095, auto: true,
      spread: 0.012, adsSpread: 0.0035, moveSpread: 0.008,
      reloadTime: 1.55, range: 140, fov: 52 * DEG, scope: false,
      recoil: 0.0105, gunKick: 0.24, tracerWidth: 0.036, tracerColor: [1.0, 0.78, 0.42],
      hip: { x: 0.235, y: -0.225, z: -0.46, rx: 0.02, ry: -0.045, rz: 0.0 },
      aim: { x: 0.0, y: -0.145, z: -0.37, rx: 0.0, ry: 0.0, rz: 0.0 }
    },
    {
      id: 'shotgun', name: '霰弹枪', short: '霰弹', key: '2',
      mag: 6, reserve: 30, maxReserve: 60,
      damage: 15, pellets: 8, headMult: 1.5, rate: 0.72, auto: false,
      spread: 0.075, adsSpread: 0.050, moveSpread: 0.02,
      reloadTime: 1.95, range: 45, fov: 58 * DEG, scope: false,
      recoil: 0.045, gunKick: 0.95, tracerWidth: 0.026, tracerColor: [1.0, 0.62, 0.3],
      falloff: { start: 8, end: 36, min: 0.35 },
      hip: { x: 0.24, y: -0.23, z: -0.47, rx: 0.02, ry: -0.045, rz: 0.0 },
      aim: { x: 0.13, y: -0.19, z: -0.42, rx: 0.0, ry: -0.02, rz: 0.0 }
    },
    {
      id: 'sniper', name: '狙击枪', short: '狙击', key: '3',
      mag: 5, reserve: 24, maxReserve: 45,
      damage: 135, pellets: 1, headMult: 2.0, rate: 1.15, auto: false,
      spread: 0.040, adsSpread: 0.0006, moveSpread: 0.018,
      reloadTime: 2.15, range: 240, fov: 20 * DEG, scope: true,
      recoil: 0.07, gunKick: 1.25, tracerWidth: 0.06, tracerColor: [0.62, 1.0, 0.95],
      hip: { x: 0.235, y: -0.22, z: -0.46, rx: 0.025, ry: -0.04, rz: 0.0 },
      aim: { x: 0.0, y: -0.145, z: -0.37, rx: 0.0, ry: 0.0, rz: 0.0 }
    }
  ];
  const AMMO_PACK = [45, 8, 5];

  /* ============================================================
   *  敌人配置
   * ============================================================ */
  const ENEMY_TYPES = {
    grunt: {
      name: '突击兵', hp: 50, speed: 2.75, radius: 0.46, scale: 1, eyeH: 1.55,
      damage: 8, fireInterval: 1.45, range: 24, prefDist: 11, strafe: true,
      projSpeed: 19, projRadius: 0.2, spread: 0.055, score: 100,
      projColor: [1.0, 0.42, 0.28], eyeGlow: [1.0, 0.72, 0.28],
      colors: { primary: '#6b2020', secondary: '#31171a', dark: '#101014', accent: '#ff7a45' }
    },
    runner: {
      name: '狂徒', hp: 34, speed: 4.5, radius: 0.4, scale: 0.95, eyeH: 1.55,
      damage: 12, fireInterval: 0.95, range: 1.9, prefDist: 1.25, melee: true, strafe: false,
      projSpeed: 0, projRadius: 0, spread: 0, score: 90,
      projColor: [1.0, 0.62, 0.2], eyeGlow: [1.0, 0.88, 0.5],
      colors: { primary: '#a4511c', secondary: '#3f2710', dark: '#120f0a', accent: '#ffc04d' }
    },
    heavy: {
      name: '重装兵', hp: 150, speed: 1.75, radius: 0.64, scale: 1.28, eyeH: 1.55,
      damage: 15, fireInterval: 1.9, range: 26, prefDist: 13, strafe: true,
      projSpeed: 15, projRadius: 0.32, spread: 0.04, score: 260,
      projColor: [0.82, 0.45, 1.0], eyeGlow: [1.0, 0.35, 0.95],
      colors: { primary: '#4a2a70', secondary: '#211936', dark: '#0d0b13', accent: '#c07cff' }
    },
    sniper: {
      name: '狙击手', hp: 42, speed: 2.35, radius: 0.42, scale: 1, eyeH: 1.6,
      damage: 22, fireInterval: 2.7, range: 46, prefDist: 18, strafe: false,
      projSpeed: 40, projRadius: 0.16, spread: 0.012, score: 160,
      projColor: [0.35, 0.85, 1.0], eyeGlow: [0.45, 0.92, 1.0],
      colors: { primary: '#16425f', secondary: '#0c1c2c', dark: '#070d13', accent: '#4ad4ff' }
    },
    boss: {
      name: '暗影领主', hp: 720, speed: 1.65, radius: 1.0, scale: 1.75, eyeH: 1.55,
      damage: 14, fireInterval: 1.65, range: 40, prefDist: 14, strafe: true,
      projSpeed: 15, projRadius: 0.34, spread: 0, fan: 5, fanSpread: 0.27, score: 1200,
      boss: true, projColor: [1.0, 0.3, 0.62], eyeGlow: [1.0, 0.25, 0.55],
      colors: { primary: '#2a123f', secondary: '#5b2a8a', dark: '#08050e', accent: '#ff4a9a' }
    }
  };

  /* ============================================================
   *  DOM / 应用状态
   * ============================================================ */
  const dom = {};
  const App = {
    renderer: null, scene: null, selected: 0, phase: 'menu', G: null,
    save: { best: {}, muted: false }, testMode: false, time: 0, last: 0,
    previewAngle: 0.7, locked: false, hadLock: false, selftest: false, params: null,
    enemyMeshes: {}, viewModels: {}, pickupMeshes: {}
  };
  let input = { keys: {}, pressed: new Set(), fireHeld: false, firePressed: false, adsHeld: false };
  let G = null;
  const tmpM = new Float32Array(16), tmpM2 = new Float32Array(16), weaponM = new Float32Array(16);

  const $ = function (id) { return document.getElementById(id); };
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t); }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function rgba(hex, a) {
    const c = C(hex);
    return 'rgba(' + Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ',' + a + ')';
  }
  function darkHex(hex, f) {
    const c = sh(C(hex), f);
    return 'rgb(' + Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ')';
  }

  /* ============================================================
   *  存档
   * ============================================================ */
  const SAVE_KEY = 'anyu_fps_save_v1';
  function loadSave() {
    try {
      const raw = global.localStorage.getItem(SAVE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && typeof s === 'object') {
          App.save = { best: s.best && typeof s.best === 'object' ? s.best : {}, muted: !!s.muted };
        }
      }
    } catch (e) { /* localStorage 不可用时忽略 */ }
  }
  function writeSave() {
    try { global.localStorage.setItem(SAVE_KEY, JSON.stringify(App.save)); } catch (e) { /* ignore */ }
  }

  /* ============================================================
   *  地图美术（卡片 / 简报 / 雷达共用一套配色）
   * ============================================================ */
  const CELL_HEX = {
    W: 'wall', B: 'building', C: 'accent', L: 'barrier', P: 'pillar',
    T: 'leaf', R: 'rock', X: 'container', M: 'metal', '^': 'hazard', '~': 'hazard'
  };

  function drawMapArt(canvas, map, big) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height, T = map.theme;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, darkHex(T.skyTop, 0.95));
    bg.addColorStop(0.55, darkHex(T.skyHorizon, 0.55));
    bg.addColorStop(1, darkHex(T.groundB, 0.85));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const pad = big ? 16 : 10;
    const S = Math.floor(Math.min((W - pad * 2) / MD.SIZE, (H - pad * 2) / MD.SIZE) * 2) / 2;
    const ox = Math.round((W - S * MD.SIZE) / 2), oy = Math.round((H - S * MD.SIZE) / 2);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = big ? 26 : 14;
    ctx.fillStyle = darkHex(T.groundB, 0.55);
    ctx.fillRect(ox, oy, S * MD.SIZE, S * MD.SIZE);
    ctx.restore();

    for (let z = 0; z < MD.SIZE; z++) {
      for (let x = 0; x < MD.SIZE; x++) {
        const ch = map.grid[z][x];
        const px = ox + x * S, py = oy + z * S;
        if (ch === '.') {
          ctx.fillStyle = (x + z) % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.07)';
          ctx.fillRect(px, py, S, S);
          continue;
        }
        if (ch === 'S') continue;
        const key = CELL_HEX[ch];
        ctx.fillStyle = rgba(T[key] || '#999999', (ch === '^' || ch === '~') ? 0.95 : 0.92);
        if (ch === 'B' || ch === 'W' || ch === 'M' || ch === 'X') {
          ctx.fillRect(px + 0.5, py + 0.5, S - 1, S - 1);
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.fillRect(px + 1.5, py + 1.5, S - 3, Math.max(1, S * 0.22));
          ctx.fillStyle = rgba(T.roof || T.dark || '#111111', 0.45);
          ctx.fillRect(px + 1.5, py + S * 0.55, S - 3, Math.max(1, S * 0.3));
        } else if (ch === 'P' || ch === 'T' || ch === 'R') {
          ctx.beginPath();
          ctx.arc(px + S / 2, py + S / 2, S * (ch === 'T' ? 0.42 : ch === 'P' ? 0.32 : 0.38), 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.beginPath();
          ctx.arc(px + S * 0.42, py + S * 0.4, S * 0.14, 0, TAU);
          ctx.fill();
        } else {
          ctx.fillRect(px + S * 0.12, py + S * 0.12, S * 0.76, S * 0.76);
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(px + S * 0.12, py + S * 0.12, S * 0.76, Math.max(0.8, S * 0.14));
        }
      }
    }

    // 网格线
    ctx.strokeStyle = 'rgba(0,0,0,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= MD.SIZE; i++) {
      ctx.moveTo(ox + i * S + 0.5, oy); ctx.lineTo(ox + i * S + 0.5, oy + MD.SIZE * S);
      ctx.moveTo(ox, oy + i * S + 0.5); ctx.lineTo(ox + MD.SIZE * S, oy + i * S + 0.5);
    }
    ctx.stroke();

    // 出生点
    if (map.start) {
      const sx = ox + (map.start[0] + 0.5) * S, sy = oy + (map.start[1] + 0.5) * S;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.shadowColor = '#42e8ff';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#42e8ff';
      ctx.beginPath();
      ctx.moveTo(0, -S * 0.44); ctx.lineTo(S * 0.34, S * 0.3); ctx.lineTo(0, S * 0.14); ctx.lineTo(-S * 0.34, S * 0.3);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    // 地图边框
    ctx.strokeStyle = rgba(T.glow || T.accent || '#ffffff', 0.65);
    ctx.lineWidth = big ? 2 : 1.5;
    ctx.strokeRect(ox + 0.5, oy + 0.5, MD.SIZE * S - 1, MD.SIZE * S - 1);

    // 扫描线
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (let y = oy; y < oy + MD.SIZE * S; y += 4) ctx.fillRect(ox, y, MD.SIZE * S, 1);
  }

  function drawMinimap() {
    const canvas = dom.minimap, ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    if (!G) return;
    const map = G.map, T = map.theme;
    const S = W / MD.SIZE;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(7,10,16,0.92)';
    ctx.fillRect(0, 0, W, H);
    for (let z = 0; z < MD.SIZE; z++) {
      for (let x = 0; x < MD.SIZE; x++) {
        const ch = map.grid[z][x];
        const px = x * S, py = z * S;
        if (ch === '.') {
          ctx.fillStyle = rgba(T.groundB, (x + z) % 2 ? 0.55 : 0.42);
          ctx.fillRect(px, py, S, S);
        } else if (ch === '^' || ch === '~') {
          ctx.fillStyle = rgba(T.hazard, 0.95);
          ctx.fillRect(px + 1, py + 1, S - 2, S - 2);
        } else {
          ctx.fillStyle = rgba(T[CELL_HEX[ch]] || '#888888', 0.85);
          const m = ch === 'T' || ch === 'P' || ch === 'R' ? S * 0.22 : 1;
          ctx.fillRect(px + m, py + m, S - m * 2, S - m * 2);
        }
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= MD.SIZE; i++) {
      ctx.moveTo(i * S + 0.5, 0); ctx.lineTo(i * S + 0.5, H);
      ctx.moveTo(0, i * S + 0.5); ctx.lineTo(W, i * S + 0.5);
    }
    ctx.stroke();

    const toPx = function (wx, wz) { return [(wx + MD.HALF) / MD.CELL * S, (wz + MD.HALF) / MD.CELL * S]; };

    // 拾取物
    const pcol = { health: '#47e08b', armor: '#42c8ff', ammo: '#ffc857' };
    for (let i = 0; i < G.pickups.length; i++) {
      const pk = G.pickups[i];
      if (!pk.active) continue;
      const q = toPx(pk.x, pk.z);
      ctx.fillStyle = pcol[pk.type];
      ctx.beginPath(); ctx.arc(q[0], q[1], 2.6, 0, TAU); ctx.fill();
    }

    // 敌人
    const ecol = { grunt: '#ff5a48', runner: '#ffb347', heavy: '#c07cff', sniper: '#4ad4ff', boss: '#ff4a9a' };
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e.alive) continue;
      const q = toPx(e.pos.x, e.pos.z);
      ctx.save();
      if (e.cfg.boss) {
        ctx.shadowColor = ecol.boss; ctx.shadowBlur = 10;
        ctx.fillStyle = ecol.boss;
        ctx.beginPath(); ctx.arc(q[0], q[1], 5, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#ffd0e6'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(q[0], q[1], 7.5, 0, TAU); ctx.stroke();
      } else {
        ctx.fillStyle = ecol[e.type] || '#ff5a48';
        ctx.beginPath(); ctx.arc(q[0], q[1], 2.8, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    // 弹丸
    ctx.fillStyle = 'rgba(255,120,90,0.9)';
    for (let i = 0; i < G.projectiles.length; i++) {
      const pr = G.projectiles[i], q = toPx(pr.x, pr.z);
      ctx.fillRect(q[0] - 1, q[1] - 1, 2, 2);
    }

    // 玩家视野与箭头
    const p = G.player, q = toPx(p.pos.x, p.pos.z);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const ang = Math.atan2(fz, fx);
    ctx.save();
    ctx.translate(q[0], q[1]);
    ctx.rotate(ang);
    const cone = ctx.createLinearGradient(0, 0, 46, 0);
    cone.addColorStop(0, 'rgba(66,232,255,0.30)');
    cone.addColorStop(1, 'rgba(66,232,255,0)');
    ctx.fillStyle = cone;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(48, -22); ctx.lineTo(48, 22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#eafcff';
    ctx.strokeStyle = '#0a1820';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(8, 0); ctx.lineTo(-5, 5.2); ctx.lineTo(-2, 0); ctx.lineTo(-5, -5.2); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  /* ============================================================
   *  敌人 / 拾取物模型
   * ============================================================ */
  function buildEnemyMesh(type) {
    const cfg = ENEMY_TYPES[type], col = cfg.colors;
    const primary = C(col.primary), secondary = C(col.secondary), dark = C(col.dark),
      accent = C(col.accent), eye = cfg.eyeGlow;
    const b = new E.MeshBuilder();
    const isBoss = type === 'boss', isHeavy = type === 'heavy', isRunner = type === 'runner', isSniper = type === 'sniper';

    // 双腿与靴子
    for (let s = -1; s <= 1; s += 2) {
      b.addBox(s * 0.16, 0.43, 0, 0.22, 0.8, 0.25, secondary, 0);
      b.addBox(s * 0.16, 0.31, -0.04, 0.25, 0.22, 0.28, primary, 0);
      b.addBox(s * 0.16, 0.08, -0.04, 0.24, 0.16, 0.36, dark, 0);
    }
    // 躯干、胸甲、腰带
    b.addBox(0, 1.1, 0, 0.58, 0.58, 0.32, primary, 0.02);
    b.addBox(0, 1.18, -0.185, 0.42, 0.36, 0.06, secondary, 0.02);
    b.addBox(0, 0.85, 0, 0.61, 0.12, 0.35, dark, 0);
    b.addBox(0, 1.08, -0.22, 0.12, 0.4, 0.04, accent, 0.65);
    // 肩甲与手臂
    const shW = isBoss || isHeavy ? 0.32 : 0.24;
    for (let s = -1; s <= 1; s += 2) {
      b.addBox(s * 0.43, 1.35, 0, shW, isBoss ? 0.3 : 0.2, 0.36, secondary, 0.02);
      b.addBox(s * 0.42, 1.0, 0.02, 0.17, 0.5, 0.2, primary, 0);
      b.addBox(s * 0.43, 1.38, -0.04, shW * 0.72, 0.08, 0.3, accent, isBoss || isHeavy ? 0.6 : 0.25);
    }
    // 背包
    b.addBox(0, 1.16, 0.25, 0.4, 0.44, 0.18, secondary, 0);
    if (isHeavy || isBoss) {
      b.addBox(0, 1.22, 0.35, 0.2, 0.2, 0.08, accent, 1.0);
      b.addBox(-0.24, 1.3, 0.34, 0.1, 0.3, 0.08, accent, 0.8);
      b.addBox(0.24, 1.3, 0.34, 0.1, 0.3, 0.08, accent, 0.8);
    }
    // 头部
    b.addBox(0, 1.68, 0, 0.34, 0.34, 0.34, dark, 0);
    b.addBox(0, 1.7, -0.18, 0.28, 0.1, 0.04, eye, 1.35);
    b.addBox(0, 1.84, 0, 0.3, 0.06, 0.3, secondary, 0);
    if (isRunner) {
      b.addBoxRot(0, 1.9, 0.02, 0.08, 0.36, 0.08, accent, 0.8, 0, 0, 0.25);
      b.addBoxRot(-0.08, 1.88, 0.02, 0.07, 0.28, 0.07, accent, 0.8, 0, 0, 0.5);
    }
    if (isSniper) {
      b.addBox(0, 1.74, 0.1, 0.4, 0.44, 0.2, secondary, 0);
      b.addBox(0.2, 1.84, 0.06, 0.05, 0.4, 0.05, dark, 0);
      b.addBox(0.2, 2.06, 0.06, 0.1, 0.1, 0.1, accent, 0.9);
    }
    if (isHeavy) {
      b.addBox(0, 1.86, 0.02, 0.44, 0.1, 0.34, secondary, 0);
      b.addBox(0, 1.92, -0.02, 0.22, 0.08, 0.3, accent, 0.35);
    }
    if (isBoss) {
      // 王冠与双角
      b.addCylinder(0, 1.88, 0, 0.24, 0.2, 0.12, 8, accent, 0.75);
      for (let i = -1; i <= 1; i++) b.addCylinder(i * 0.14, 2.0, 0, 0.06, 0.01, 0.28, 4, accent, 1.1);
      b.addBoxRot(-0.24, 2.0, 0.02, 0.13, 0.62, 0.16, secondary, 0.05, 0, 0, 0.55);
      b.addBoxRot(0.24, 2.0, 0.02, 0.13, 0.62, 0.16, secondary, 0.05, 0, 0, -0.55);
      b.addBoxRot(-0.5, 2.26, 0.02, 0.07, 0.3, 0.1, accent, 1.0, 0, 0, 0.35);
      b.addBoxRot(0.5, 2.26, 0.02, 0.07, 0.3, 0.1, accent, 1.0, 0, 0, -0.35);
      // 披风
      b.addBox(0, 0.98, 0.36, 0.92, 1.18, 0.07, secondary, 0.04);
      b.addBox(0, 0.55, 0.39, 0.96, 0.12, 0.08, accent, 0.7);
      b.addSphere(0, 1.24, -0.23, 0.11, 0.11, 0.06, 7, 4, eye, 1.3);
    }

    if (isRunner) {
      // 双刃
      b.addBoxRot(-0.44, 0.98, -0.36, 0.07, 0.82, 0.2, accent, 0.8, 0.55, 0, 0);
      b.addBoxRot(0.44, 0.98, -0.36, 0.07, 0.82, 0.2, accent, 0.8, 0.55, 0, 0);
    } else {
      // 枪械
      const gx = 0.3, gy = 1.05;
      if (isSniper) {
        b.addBox(gx, gy, -0.42, 0.1, 0.13, 0.78, dark, 0);
        b.addBoxRot(gx, gy + 0.015, -0.98, 0.09, 0.09, 0.6, secondary, 0.02, 0, 0, 0);
        b.addBox(gx, gy + 0.15, -0.45, 0.08, 0.08, 0.3, dark, 0);
        b.addBox(gx + 0.045, gy + 0.15, -0.62, 0.025, 0.09, 0.035, accent, 1.1);
        b.addBox(gx, gy + 0.015, -1.16, 0.06, 0.06, 0.16, accent, 0.6);
      } else if (isHeavy || isBoss) {
        const gs = isBoss ? 1.25 : 1.0;
        b.addBox(gx, gy - 0.02, -0.46 * gs, 0.24 * gs, 0.26 * gs, 0.82 * gs, dark, 0);
        b.addBox(gx, gy - 0.02, -0.9 * gs, 0.16 * gs, 0.18 * gs, 0.32 * gs, secondary, 0);
        b.addBox(gx, gy - 0.02, -1.07 * gs, 0.2 * gs, 0.22 * gs, 0.08 * gs, accent, 1.1);
        b.addBox(gx, gy + 0.16, -0.5 * gs, 0.12, 0.08, 0.34, accent, 0.7);
        if (isBoss) b.addSphere(gx, gy - 0.02, -0.42, 0.12, 0.12, 0.12, 7, 4, eye, 1.3);
      } else {
        b.addBox(gx, gy, -0.42, 0.11, 0.15, 0.62, dark, 0);
        b.addBox(gx, gy + 0.02, -0.8, 0.06, 0.06, 0.28, secondary, 0);
        b.addBox(gx, gy + 0.02, -0.95, 0.08, 0.08, 0.06, accent, 0.9);
        b.addBox(gx, gy + 0.12, -0.4, 0.05, 0.06, 0.22, secondary, 0);
      }
    }
    return App.renderer.createMesh(b);
  }

  function buildPickupMesh(type) {
    const b = new E.MeshBuilder();
    const dark = C('#11161f'), metal = C('#3b4759');
    if (type === 'health') {
      const green = C('#47e08b');
      b.addBox(0, 0, 0, 0.52, 0.17, 0.17, green, 1.1);
      b.addBox(0, 0, 0, 0.17, 0.52, 0.17, green, 1.1);
      b.addBox(0, 0, 0, 0.2, 0.2, 0.24, C('#b9ffd8'), 1.0);
      b.addBox(0, 0, 0.26, 0.32, 0.32, 0.1, dark, 0);
    } else if (type === 'armor') {
      const blue = C('#42c8ff'), pale = C('#c9f2ff');
      b.addCylinder(0, -0.26, 0, 0.3, 0.24, 0.52, 6, blue, 1.0, dark, 0.1);
      b.addBox(0, 0.05, -0.26, 0.24, 0.24, 0.05, pale, 1.15);
      b.addBox(0, 0, 0.26, 0.3, 0.3, 0.08, dark, 0);
      b.addBox(0, 0.33, 0, 0.3, 0.06, 0.2, metal, 0);
    } else {
      const yellow = C('#ffc857'), pale = C('#fff1c2');
      b.addBox(0, 0, 0, 0.55, 0.36, 0.36, yellow, 1.0);
      b.addBox(0, 0, 0, 0.57, 0.1, 0.38, dark, 0);
      b.addBox(0, 0.06, -0.19, 0.3, 0.12, 0.03, pale, 1.15);
      b.addBox(-0.12, 0.3, 0, 0.08, 0.22, 0.1, pale, 1.0);
      b.addBox(0.12, 0.3, 0, 0.08, 0.22, 0.1, pale, 1.0);
    }
    return App.renderer.createMesh(b);
  }

  /* ============================================================
   *  寻路与可达性
   * ============================================================ */
  function buildPassability(map) {
    const N = MD.SIZE, passable = [], cost = [];
    for (let z = 0; z < N; z++) {
      passable.push([]); cost.push([]);
      for (let x = 0; x < N; x++) {
        const ch = map.grid[z][x];
        passable[z].push(!MD.isBlockingChar(ch));
        cost[z].push((ch === '^' || ch === '~') ? 5 : 1);
      }
    }
    return { passable: passable, cost: cost };
  }

  function findPath(start, goal, passable, cost) {
    const N = MD.SIZE;
    if (!MD.inBounds(start.x, start.z) || !MD.inBounds(goal.x, goal.z)) return [];
    if (!passable[start.z][start.x] || !passable[goal.z][goal.x]) return [];
    const startI = start.z * N + start.x, goalI = goal.z * N + goal.x;
    if (startI === goalI) return [];
    const total = N * N;
    const g = new Float32Array(total), f = new Float32Array(total), came = new Int16Array(total), closed = new Uint8Array(total);
    for (let i = 0; i < total; i++) { g[i] = Infinity; f[i] = Infinity; came[i] = -1; }
    g[startI] = 0;
    const h = function (x, z) {
      const dx = Math.abs(x - goal.x), dz = Math.abs(z - goal.z);
      return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };
    f[startI] = h(start.x, start.z);
    const open = [startI];
    const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    let found = false;
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (f[open[i]] < f[open[bi]]) bi = i;
      const cur = open[bi];
      open[bi] = open[open.length - 1]; open.pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === goalI) { found = true; break; }
      const cx = cur % N, cz = (cur / N) | 0;
      for (let d = 0; d < 8; d++) {
        const dx = dirs[d][0], dz = dirs[d][1], mul = dirs[d][2];
        const nx = cx + dx, nz = cz + dz;
        if (!MD.inBounds(nx, nz) || !passable[nz][nx]) continue;
        if (dx !== 0 && dz !== 0) {
          if (!passable[cz][nx] || !passable[nz][cx]) continue;
        }
        const ni = nz * N + nx;
        if (closed[ni]) continue;
        const ng = g[cur] + mul * cost[nz][nx];
        if (ng < g[ni]) {
          g[ni] = ng; came[ni] = cur; f[ni] = ng + h(nx, nz);
          open.push(ni);
        }
      }
    }
    if (!found) return [];
    const cells = [];
    let cur = goalI, guard = 0;
    while (cur !== startI && cur >= 0 && guard++ < total * 2) {
      cells.push({ x: cur % N, z: (cur / N) | 0 });
      cur = came[cur];
    }
    if (cur !== startI) return [];
    cells.reverse();
    return cells;
  }

  function connectivityCheck(map) {
    const N = MD.SIZE, pass = buildPassability(map).passable;
    const start = map.start;
    const seen = new Uint8Array(N * N);
    const q = [start[1] * N + start[0]];
    seen[q[0]] = 1;
    let reached = 0, total = 0;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (pass[z][x]) total++;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (q.length) {
      const cur = q.pop(); reached++;
      const cx = cur % N, cz = (cur / N) | 0;
      for (let d = 0; d < 8; d++) {
        const nx = cx + dirs[d][0], nz = cz + dirs[d][1];
        if (!MD.inBounds(nx, nz) || !pass[nz][nx]) continue;
        if (dirs[d][0] !== 0 && dirs[d][1] !== 0 && (!pass[cz][nx] || !pass[nz][cx])) continue;
        const ni = nz * N + nx;
        if (!seen[ni]) { seen[ni] = 1; q.push(ni); }
      }
    }
    return { reached: reached, total: total };
  }

  /* ============================================================
   *  场景管理
   * ============================================================ */
  function ensureScene(index) {
    if (App.scene && App.scene.mapIndex === index) return App.scene;
    const map = MAPS[index];
    const scene = E.buildMapScene(map, App.renderer);
    scene.mapIndex = index;
    scene.weather = new E.Weather(scene.env);
    if (App.scene) App.renderer.deleteMesh(App.scene.mesh);
    App.scene = scene;
    return scene;
  }

  /* ============================================================
   *  菜单
   * ============================================================ */
  function buildCards() {
    dom.mapGrid.innerHTML = '';
    for (let i = 0; i < MAPS.length; i++) {
      const map = MAPS[i];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'map-card';
      card.dataset.index = String(i);
      card.setAttribute('aria-pressed', 'false');
      card.innerHTML =
        '<div class="card-art"><canvas width="360" height="200"></canvas>' +
        '<span class="card-index">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<span class="card-diff" aria-label="难度">' + '★'.repeat(map.difficulty) + '<i>' + '★'.repeat(5 - map.difficulty) + '</i></span>' +
        '<span class="card-done">已通关</span></div>' +
        '<div class="card-info"><div class="card-name">' + map.name + '</div>' +
        '<div class="card-meta"><span>' + map.tag + '</span><em>' + map.enemyCount + ' 敌军 · ' + map.waveCount + ' 波</em></div></div>';
      (function (idx, canv) {
        card.addEventListener('click', function () { selectMap(idx); });
        drawMapArt(canv, map, false);
      })(i, card.querySelector('canvas'));
      dom.mapGrid.appendChild(card);
    }
  }

  function refreshMenuUI() {
    const map = MAPS[App.selected];
    const cards = dom.mapGrid.querySelectorAll('.map-card');
    const doneCount = MAPS.reduce(function (n, m) { return n + (App.save.best[m.id] ? 1 : 0); }, 0);
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i], m = MAPS[i];
      c.classList.toggle('selected', i === App.selected);
      c.classList.toggle('done', !!App.save.best[m.id]);
      c.setAttribute('aria-pressed', i === App.selected ? 'true' : 'false');
    }
    dom.mapProgress.textContent = '已通关 ' + doneCount + ' / ' + MAPS.length;
    dom.bIndex.textContent = String(App.selected + 1).padStart(2, '0');
    dom.bTag.textContent = map.tag;
    dom.bEn.textContent = map.en;
    dom.bName.textContent = map.name;
    dom.bDesc.textContent = map.desc;
    dom.bDiff.innerHTML = '★'.repeat(map.difficulty) + '<i>' + '★'.repeat(5 - map.difficulty) + '</i>';
    dom.bEnemies.textContent = map.enemyCount + ' 名';
    dom.bWaves.textContent = map.waveCount + ' 波';
    dom.bEnemies.parentElement && (dom.bEnemies.parentElement.dataset.value = '');
    const best = App.save.best[map.id];
    dom.bBest.textContent = best ? (best.score + ' 分') : '暂无记录';
    dom.bBest.classList.toggle('has-best', !!best);
    dom.bTip.textContent = map.tip;
    drawMapArt(dom.briefingMap, map, true);
    updateMuteButton();
  }

  function selectMap(index) {
    index = ((index % MAPS.length) + MAPS.length) % MAPS.length;
    App.selected = index;
    ensureScene(index);
    App.scene.weather = new E.Weather(App.scene.env);
    refreshMenuUI();
    const card = dom.mapGrid.querySelector('.map-card[data-index="' + index + '"]');
    if (card && card.scrollIntoView) {
      try { card.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); } catch (e) { /* ignore */ }
    }
  }

  function updateMuteButton() {
    if (!dom.muteBtn) return;
    dom.muteBtn.textContent = App.save.muted ? '🔇 音效关闭' : '🔊 音效开启';
    dom.muteBtn.classList.toggle('off', !!App.save.muted);
  }
  function toggleMute() {
    App.save.muted = !App.save.muted;
    writeSave();
    if (App.audio) App.audio.setMuted(App.save.muted);
    updateMuteButton();
    showToast(App.save.muted ? '音效已关闭' : '音效已开启', 'info');
  }

  /* ---------- 菜单背景粒子 ---------- */
  const MenuFx = {
    parts: [], w: 0, h: 0, ready: false,
    init: function () {
      const c = dom.menuFx;
      this.resize();
      this.parts = [];
      for (let i = 0; i < 80; i++) {
        this.parts.push({
          x: Math.random() * this.w, y: Math.random() * this.h,
          r: 0.6 + Math.random() * 2.0, s: 6 + Math.random() * 22,
          drift: (Math.random() - 0.5) * 10, a: 0.12 + Math.random() * 0.35,
          hue: i % 3, ph: Math.random() * TAU
        });
      }
      this.ready = true;
    },
    resize: function () {
      const c = dom.menuFx;
      c.width = global.innerWidth; c.height = global.innerHeight;
      this.w = c.width; this.h = c.height;
    },
    draw: function (dt) {
      if (!this.ready) return;
      const c = dom.menuFx, ctx = c.getContext('2d');
      if (this.w !== global.innerWidth || this.h !== global.innerHeight) this.resize();
      ctx.clearRect(0, 0, this.w, this.h);
      for (let i = 0; i < this.parts.length; i++) {
        const p = this.parts[i];
        p.y -= p.s * dt;
        p.x += (p.drift + Math.sin(App.time * 0.5 + p.ph) * 6) * dt;
        if (p.y < -10) { p.y = this.h + 10; p.x = Math.random() * this.w; }
        if (p.x < -10) p.x = this.w + 10; else if (p.x > this.w + 10) p.x = -10;
        const col = p.hue === 0 ? '255,140,60' : p.hue === 1 ? '66,232,255' : '255,255,255';
        ctx.fillStyle = 'rgba(' + col + ',' + p.a + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
      }
    }
  };

  /* ============================================================
   *  游戏状态初始化
   * ============================================================ */
  function splitWaves(total, count) {
    const base = Math.floor(total / count);
    const rem = total - base * count;
    const out = [];
    for (let i = 0; i < count; i++) out.push(base + (i >= count - rem ? 1 : 0));
    return out;
  }

  function pickWeighted(mixObj) {
    let total = 0;
    for (const k in mixObj) total += mixObj[k];
    let r = Math.random() * total;
    for (const k in mixObj) {
      r -= mixObj[k];
      if (r <= 0) return k;
    }
    return 'grunt';
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function makePickups(map) {
    const walk = MD.walkableCells(map, false).filter(function (c) {
      return !(c.x === map.start[0] && c.z === map.start[1]);
    });
    const anchors = [
      { x: 3, z: 3, t: 'health' }, { x: 15, z: 15, t: 'health' },
      { x: 15, z: 3, t: 'ammo' }, { x: 3, z: 15, t: 'ammo' },
      { x: 5, z: 9, t: 'armor' }, { x: 13, z: 9, t: 'armor' }
    ];
    const used = new Set();
    const out = [];
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      let best = null, bd = Infinity;
      for (let k = 0; k < walk.length; k++) {
        const c = walk[k], key = c.x + ',' + c.z;
        if (used.has(key)) continue;
        const dx = c.x - a.x, dz = c.z - a.z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = c; }
      }
      if (!best) continue;
      used.add(best.x + ',' + best.z);
      const w = MD.cellToWorld(best.x, best.z);
      out.push({ id: 'pk' + i, type: a.t, x: w.x, z: w.z, active: true, respawnT: 0, temp: false, life: Infinity, rot: Math.random() * TAU, phase: Math.random() * TAU });
    }
    return out;
  }

  function createGame(index) {
    const map = MAPS[index];
    const scene = ensureScene(index);
    scene.weather = new E.Weather(scene.env);
    const startW = MD.cellToWorld(map.start[0], map.start[1]);
    const pass = buildPassability(map);
    const walkNoHazard = MD.walkableCells(map, false);
    const spawnCells = walkNoHazard
      .filter(function (c) { return !(c.x === map.start[0] && c.z === map.start[1]); })
      .map(function (c) { const w = MD.cellToWorld(c.x, c.z); return { x: w.x, z: w.z, cx: c.x, cz: c.z }; });
    const waveCounts = splitWaves(map.enemyCount, map.waveCount);
    const p = {
      pos: { x: startW.x, y: 0, z: startW.z }, vx: 0, vy: 0, vz: 0, grounded: true,
      yaw: Math.atan2(-(0 - startW.x), -(0 - startW.z)), pitch: 0,
      health: 100, maxHealth: 100, armor: 30, maxArmor: 100,
      crouch: false, eyeCur: 1.66, height: PLAYER_HEIGHT_STAND,
      bobPhase: 0, bobAmt: 0, recoilPitch: 0, recoilYaw: 0,
      radius: PLAYER_RADIUS, moveFactor: 0, sprinting: false
    };
    const g = {
      map: map, mapIndex: index, scene: scene, theme: map.theme, half: MD.HALF,
      player: p, passable: pass.passable, moveCost: pass.cost,
      spawnCells: spawnCells, pickups: makePickups(map),
      weapons: WEAPONS.map(function (w) { return { clip: w.mag, reserve: w.reserve, cooldown: 0, reloadT: 0, reloading: false }; }),
      current: 0, switchT: 0, adsAmt: 0, gunKick: 0, reloadAnim: 0,
      enemies: [], projectiles: [], particles: [], tracers: [],
      waveCounts: waveCounts, waveIndex: -1, waveCount: map.waveCount, waveInterT: 0,
      spawnQueue: [], spawnTimer: 0, spawnedTotal: 0, killedTotal: 0, totalEnemies: map.enemyCount,
      startDelay: 1.05, victoryT: -1, dead: false, result: null,
      kills: 0, headshots: 0, shots: 0, hits: 0, score: 0, finalScore: 0, time: 0,
      hpMult: 1 + (map.difficulty - 1) * 0.08, dmgMult: 1 + (map.difficulty - 1) * 0.06,
      spdMult: 1 + (map.difficulty - 1) * 0.025,
      boss: null, hazardTick: 0, stepT: 0, landDip: 0, damageFlash: 0, shake: 0,
      hitMarker: 0, hitKill: false, hitHead: false, uiWeapon: -1, enemyId: 0, startTime: 0,
      feedId: 0, scopeShown: false, waveShown: 0, dbgShots: []
    };
    return g;
  }

  /* ---------- 开始 / 暂停 / 返回 ---------- */
  function startGame(index) {
    if (index === undefined || index === null) index = App.selected;
    index = clamp(index, 0, MAPS.length - 1);
    App.selected = index;
    if (App.audio) App.audio.init();
    G = createGame(index);
    App.G = G;
    App.phase = 'playing';
    App.hadLock = false;
    input = { keys: {}, pressed: new Set(), fireHeld: false, firePressed: false, adsHeld: false };
    dom.menu.classList.add('hidden');
    dom.overlay.classList.add('hidden');
    dom.hud.classList.remove('hidden');
    dom.scope.classList.add('hidden');
    dom.menuFx.classList.add('hidden');
    document.body.classList.add('in-game');
    // 清空击杀播报
    dom.killFeed.innerHTML = '';
    dom.damageVignette.style.opacity = '0';
    dom.hud.classList.remove('critical');
    // HUD 初始化
    dom.hudMapName.textContent = G.map.name;
    dom.hudWave.textContent = '准备阶段';
    dom.hudLeft.textContent = '敌军 ' + G.totalEnemies;
    dom.weaponSlots.innerHTML = '';
    for (let i = 0; i < WEAPONS.length; i++) {
      const slot = document.createElement('div');
      slot.className = 'weapon-slot';
      slot.dataset.i = String(i);
      slot.innerHTML = '<kbd>' + WEAPONS[i].key + '</kbd><span>' + WEAPONS[i].short + '</span>';
      dom.weaponSlots.appendChild(slot);
    }
    G.uiWeapon = -1;
    showBanner('行动开始', G.map.name + ' · 肃清全部敌军');
    if (App.audio) {
      App.audio.startAmbient();
      App.audio.setMuted(App.save.muted);
    }
    updateHUD(0);
    if (!App.testMode) requestLock();
    refreshHUDWeaponSlots();
    if (App.audio) App.audio.wave();
  }

  function requestLock() {
    if (App.testMode) return;
    try {
      const p = App.canvas && App.canvas.requestPointerLock ? App.canvas.requestPointerLock() : null;
      if (p && typeof p.catch === 'function') p.catch(function () { /* 忽略：用户可点击画面重新锁定 */ });
    } catch (e) { /* ignore */ }
  }

  function pauseGame() {
    if (App.phase !== 'playing' || !G) return;
    App.phase = 'paused';
    input.keys = {}; input.fireHeld = false; input.firePressed = false; input.adsHeld = false;
    dom.scope.classList.add('hidden');
    G.scopeShown = false;
    const w = WEAPONS[G.current];
    const alive = G.enemies.filter(function (e) { return e.alive; }).length + G.spawnQueue.length;
    openModal('pause', {
      kicker: 'PAUSED · 行动暂停',
      title: '战斗暂停',
      sub: G.map.name + ' · ' + G.map.en,
      stats: [
        ['当前波次', (G.waveIndex < 0 ? '准备中' : (G.waveIndex + 1) + ' / ' + G.waveCount)],
        ['剩余敌军', String(alive)],
        ['当前得分', String(G.score)]
      ],
      tip: '按 <kbd>Esc</kbd> 或点击「继续战斗」返回战场，继续后鼠标会被锁定。',
      actions: [
        { action: 'resume', label: '继续战斗', cls: 'primary' },
        { action: 'restart', label: '重新开始', cls: 'ghost' },
        { action: 'menu', label: '返回基地', cls: 'ghost' }
      ]
    });
  }

  function resumeGame() {
    if (App.phase !== 'paused') return;
    dom.overlay.classList.add('hidden');
    App.phase = 'playing';
    input.keys = {}; input.fireHeld = false; input.firePressed = false; input.adsHeld = false;
    requestLock();
  }

  function returnToMenu() {
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) { /* ignore */ } }
    App.phase = 'menu';
    App.locked = false; App.hadLock = false;
    G = null; App.G = null;
    dom.hud.classList.add('hidden');
    dom.scope.classList.add('hidden');
    dom.overlay.classList.add('hidden');
    dom.menu.classList.remove('hidden');
    dom.menuFx.classList.remove('hidden');
    document.body.classList.remove('in-game');
    if (App.scene) App.scene.weather = new E.Weather(App.scene.env);
    ensureScene(App.selected);
    refreshMenuUI();
  }

  function restartGame() {
    if (!G) return;
    startGame(G.mapIndex);
  }

  /* ============================================================
   *  粒子与弹道特效
   * ============================================================ */
  function addParticle(o) {
    if (!G) return;
    if (G.particles.length >= MAX_PARTICLES) G.particles.shift();
    G.particles.push(o);
  }

  function burst(x, y, z, count, color, opt) {
    if (!G) return;
    opt = opt || {};
    const sp = opt.speed === undefined ? 3 : opt.speed;
    const life = opt.life === undefined ? 0.5 : opt.life;
    const size = opt.size === undefined ? 0.1 : opt.size;
    const grav = opt.gravity === undefined ? 5 : opt.gravity;
    const add = opt.additive !== false;
    const alpha = opt.alpha === undefined ? 0.9 : opt.alpha;
    const sizeEnd = opt.sizeEnd === undefined ? 0.01 : opt.sizeEnd;
    const drag = opt.drag === undefined ? 0.7 : opt.drag;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const s = sp * (0.35 + Math.random() * 0.75);
      const vy = (Math.random() - (opt.upBias === undefined ? 0.35 : 1 - opt.upBias)) * s + (opt.up || 0);
      const l = life * (0.6 + Math.random() * 0.7);
      addParticle({
        x: x + (Math.random() - 0.5) * (opt.jitter || 0.15), y: y + (Math.random() - 0.5) * (opt.jitter || 0.15),
        z: z + (Math.random() - 0.5) * (opt.jitter || 0.15),
        vx: Math.cos(a) * s * (opt.hSpread === undefined ? 1 : opt.hSpread), vy: vy,
        vz: Math.sin(a) * s * (opt.hSpread === undefined ? 1 : opt.hSpread),
        life: l, maxLife: l, size: size * (0.6 + Math.random() * 0.7), sizeEnd: sizeEnd,
        color: color, alpha: alpha, gravity: grav, drag: drag, additive: add
      });
    }
  }

  function addTracer(x1, y1, z1, x2, y2, z2, width, color, alpha, life) {
    if (!G) return;
    if (G.tracers.length > 140) G.tracers.shift();
    G.tracers.push({ x1: x1, y1: y1, z1: z1, x2: x2, y2: y2, z2: z2, width: width, color: color, alpha: alpha, life: life || 0.07, maxLife: life || 0.07 });
  }

  function updateParticles(dt) {
    if (!G) return;
    const ps = G.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { ps.splice(i, 1); continue; }
      p.vy -= p.gravity * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.02) { p.y = 0.02; p.vy = Math.abs(p.vy) * 0.2; }
    }
    const ts = G.tracers;
    for (let i = ts.length - 1; i >= 0; i--) {
      ts[i].life -= dt;
      if (ts[i].life <= 0) ts.splice(i, 1);
    }
  }

  /* ============================================================
   *  碰撞与射线
   * ============================================================ */
  function raycastWorld(ox, oy, oz, dx, dy, dz, maxDist) {
    let best = maxDist, hit = false;
    const solids = G.scene.solids;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (s.hazard) continue;
      let tmin = 0, tmax = best;
      // X
      if (Math.abs(dx) < 1e-9) { if (ox < s.minX || ox > s.maxX) continue; }
      else {
        let t1 = (s.minX - ox) / dx, t2 = (s.maxX - ox) / dx;
        const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
        if (lo > tmin) tmin = lo; if (hi < tmax) tmax = hi;
        if (tmin > tmax) continue;
      }
      // Z
      if (Math.abs(dz) < 1e-9) { if (oz < s.minZ || oz > s.maxZ) continue; }
      else {
        let t1 = (s.minZ - oz) / dz, t2 = (s.maxZ - oz) / dz;
        const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
        if (lo > tmin) tmin = lo; if (hi < tmax) tmax = hi;
        if (tmin > tmax) continue;
      }
      // Y（所有障碍都从地面起）
      if (Math.abs(dy) < 1e-9) { if (oy < 0 || oy > s.top) continue; }
      else {
        let t1 = (0 - oy) / dy, t2 = (s.top - oy) / dy;
        const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
        if (lo > tmin) tmin = lo; if (hi < tmax) tmax = hi;
        if (tmin > tmax) continue;
      }
      if (tmin >= 0 && tmin < best) { best = tmin; hit = true; }
    }
    if (dy < -1e-6) {
      const tg = -oy / dy;
      if (tg >= 0 && tg < best) { best = tg; hit = true; }
    }
    return { hit: hit, t: best };
  }

  function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
    const mx = ox - cx, my = oy - cy, mz = oz - cz;
    const b = mx * dx + my * dy + mz * dz;
    const c = mx * mx + my * my + mz * mz - r * r;
    const disc = b * b - c;
    if (disc < 0) return -1;
    const t = -b - Math.sqrt(disc);
    return t > 0.0001 ? t : -1;
  }

  function lineOfSight(ox, oy, oz, tx, ty, tz) {
    let dx = tx - ox, dy = ty - oy, dz = tz - oz;
    const dist = Math.hypot(dx, dy, dz) || 1;
    dx /= dist; dy /= dist; dz /= dist;
    const r = raycastWorld(ox, oy, oz, dx, dy, dz, dist);
    return !r.hit || r.t >= dist - 0.08;
  }

  /** 玩家水平移动：逐轴碰撞 */
  function movePlayerAxis(axis, delta) {
    if (!delta) return;
    const p = G.player, solids = G.scene.solids;
    if (axis === 'x') p.pos.x += delta; else p.pos.z += delta;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (s.hazard || s.kind === 'border') continue;
      if (s.top <= p.pos.y + STEP_UP) continue;
      const nx = clamp(p.pos.x, s.minX, s.maxX), nz = clamp(p.pos.z, s.minZ, s.maxZ);
      const dx = p.pos.x - nx, dz = p.pos.z - nz;
      if (dx * dx + dz * dz < p.radius * p.radius - 1e-7) {
        if (axis === 'x') {
          if (delta > 0) p.pos.x = Math.min(p.pos.x, s.minX - p.radius);
          else p.pos.x = Math.max(p.pos.x, s.maxX + p.radius);
        } else {
          if (delta > 0) p.pos.z = Math.min(p.pos.z, s.minZ - p.radius);
          else p.pos.z = Math.max(p.pos.z, s.maxZ + p.radius);
        }
      }
    }
    const lim = G.half - p.radius - 0.06;
    if (axis === 'x') p.pos.x = clamp(p.pos.x, -lim, lim);
    else p.pos.z = clamp(p.pos.z, -lim, lim);
  }

  function findSupport(prevFeet, x, z, radius) {
    let support = 0;
    const solids = G.scene.solids;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (s.hazard || s.kind === 'border') continue;
      if (s.top > prevFeet + STEP_UP + 0.04) continue;
      const nx = clamp(x, s.minX, s.maxX), nz = clamp(z, s.minZ, s.maxZ);
      const dx = x - nx, dz = z - nz;
      if (dx * dx + dz * dz < radius * radius - 1e-6 && s.top > support) support = s.top;
    }
    return support;
  }

  /** 敌人水平移动（不爬越障碍） */
  function moveEnemy(e, dx, dz) {
    if (!dx && !dz) return 0;
    const solids = G.scene.solids, r = e.cfg.radius;
    let moved = 0;
    const ox = e.pos.x, oz = e.pos.z;
    for (let pass = 0; pass < 2; pass++) {
      const ax = pass === 0 ? dx : 0, az = pass === 0 ? 0 : dz;
      if (!ax && !az) continue;
      if (pass === 0) e.pos.x += ax; else e.pos.z += az;
      for (let i = 0; i < solids.length; i++) {
        const s = solids[i];
        if (s.hazard || s.kind === 'border') continue;
        if (s.top <= 0.2) continue;
        const nx = clamp(e.pos.x, s.minX, s.maxX), nz = clamp(e.pos.z, s.minZ, s.maxZ);
        const ddx = e.pos.x - nx, ddz = e.pos.z - nz;
        if (ddx * ddx + ddz * ddz < r * r - 1e-7) {
          if (pass === 0) {
            if (ax > 0) e.pos.x = Math.min(e.pos.x, s.minX - r); else e.pos.x = Math.max(e.pos.x, s.maxX + r);
          } else {
            if (az > 0) e.pos.z = Math.min(e.pos.z, s.minZ - r); else e.pos.z = Math.max(e.pos.z, s.maxZ + r);
          }
        }
      }
    }
    const lim = G.half - r - 0.1;
    e.pos.x = clamp(e.pos.x, -lim, lim); e.pos.z = clamp(e.pos.z, -lim, lim);
    moved = Math.hypot(e.pos.x - ox, e.pos.z - oz);
    return moved;
  }

  /* ============================================================
   *  玩家更新 / 武器
   * ============================================================ */
  function getCamera() {
    const p = G.player;
    const w = WEAPONS[G.current];
    const yaw = p.yaw + p.recoilYaw;
    const pitch = clamp(p.pitch + p.recoilPitch, -1.48, 1.48);
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const forward = [-sy * cp, sp, -cy * cp];
    const right = [cy, 0, -sy];
    const up = [sy * sp, cp, cy * sp];
    const adsE = smooth(G.adsAmt);
    const fov = lerp(BASE_FOV, w.fov, adsE);
    const bobY = Math.sin(p.bobPhase * 2) * 0.032 * p.bobAmt * (1 - G.adsAmt * 0.65);
    const sway = Math.cos(p.bobPhase) * 0.024 * p.bobAmt * (1 - G.adsAmt * 0.7);
    const shx = Math.sin(App.time * 91.0 + 1.3) * G.shake * 0.055 + (Math.random() - 0.5) * G.shake * 0.02;
    const shy = Math.sin(App.time * 78.0) * G.shake * 0.045;
    const pos = [
      p.pos.x + right[0] * (sway + shx),
      p.pos.y + p.eyeCur + bobY - G.landDip * 0.65 + shy,
      p.pos.z + right[2] * (sway + shx)
    ];
    return { pos: pos, forward: forward, right: right, up: up, fov: fov, adsE: adsE };
  }

  function currentSpread(w) {
    const p = G.player;
    let base = lerp(w.spread, w.adsSpread, smooth(G.adsAmt));
    const move = Math.min(1, Math.hypot(p.vx, p.vz) / 7.2);
    base += w.moveSpread * move * (1 - G.adsAmt * 0.55);
    if (!p.grounded) base += w.moveSpread * 1.6;
    if (p.crouch) base *= 0.82;
    return base;
  }

  function startReload() {
    if (!G || G.dead) return;
    const w = WEAPONS[G.current], ws = G.weapons[G.current];
    if (ws.reloading || ws.clip >= w.mag || ws.reserve <= 0 || G.switchT > 0) return;
    ws.reloading = true;
    ws.reloadT = w.reloadTime;
    G.reloadAnim = w.reloadTime;
    if (App.audio) App.audio.reload();
  }

  function selectWeapon(i) {
    if (!G || i === G.current || i < 0 || i >= WEAPONS.length) return;
    G.weapons[G.current].reloading = false;
    G.current = i;
    G.switchT = 0.28;
    G.gunKick = 0;
    input.fireHeld = false; input.firePressed = false;
    refreshHUDWeaponSlots();
  }

  function cycleWeapon(dir) {
    if (!G) return;
    selectWeapon((G.current + (dir || 1) + WEAPONS.length) % WEAPONS.length);
  }

  function refreshHUDWeaponSlots() {
    if (!G || !dom.weaponSlots) return;
    const slots = dom.weaponSlots.querySelectorAll('.weapon-slot');
    for (let i = 0; i < slots.length; i++) slots[i].classList.toggle('active', i === G.current);
    dom.weaponName.textContent = WEAPONS[G.current].name;
  }

  function updatePlayer(dt) {
    const p = G.player, keys = input.keys;
    const w = WEAPONS[G.current], ws = G.weapons[G.current];

    let mf = 0, ms = 0;
    if (keys.KeyW || keys.ArrowUp) mf += 1;
    if (keys.KeyS || keys.ArrowDown) mf -= 1;
    if (keys.KeyD || keys.ArrowRight) ms += 1;
    if (keys.KeyA || keys.ArrowLeft) ms -= 1;
    const il = Math.hypot(mf, ms);
    if (il > 0) { mf /= il; ms /= il; }
    const wantCrouch = !!keys.KeyC;
    p.crouch = wantCrouch;
    const wantSprint = (keys.ShiftLeft || keys.ShiftRight) && mf > 0.1 && !p.crouch && G.adsAmt < 0.35 && !ws.reloading && G.switchT <= 0;
    p.sprinting = wantSprint && p.grounded;
    let speed = 4.9;
    if (p.crouch) speed = 2.9;
    else if (p.sprinting) speed = 7.2;
    speed *= 1 - 0.3 * G.adsAmt;
    if (ws.reloading) speed *= 0.86;

    const yaw = p.yaw;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const wishX = (fx * mf + rx * ms) * speed, wishZ = (fz * mf + rz * ms) * speed;
    const accel = p.grounded ? 13 : 5;
    const k = 1 - Math.exp(-accel * dt);
    p.vx += (wishX - p.vx) * k;
    p.vz += (wishZ - p.vz) * k;

    if (input.pressed.has('Space') && p.grounded && !p.crouch) {
      p.vy = 6.7; p.grounded = false;
      if (App.audio) App.audio.jump();
    }

    // 水平移动
    movePlayerAxis('x', p.vx * dt);
    movePlayerAxis('z', p.vz * dt);

    // 垂直移动与落地
    const prevFeet = p.pos.y;
    p.vy -= GRAVITY * dt;
    let newY = p.pos.y + p.vy * dt;
    const support = findSupport(prevFeet, p.pos.x, p.pos.z, p.radius);
    if (newY <= support + 0.001) {
      if (!p.grounded && p.vy < -3) {
        G.landDip = Math.min(0.2, -p.vy * 0.018);
        if (App.audio) App.audio.land();
      }
      newY = support; p.vy = 0; p.grounded = true;
    } else {
      p.grounded = false;
    }
    p.pos.y = newY;

    // 蹲伏 / 站立过渡
    const targetEye = p.crouch ? 1.08 : 1.66;
    const targetHeight = p.crouch ? PLAYER_HEIGHT_CROUCH : PLAYER_HEIGHT_STAND;
    const ck = 1 - Math.exp(-dt * 14);
    p.eyeCur += (targetEye - p.eyeCur) * ck;
    p.height += (targetHeight - p.height) * ck;

    // 头部晃动
    const hSpeed = Math.hypot(p.vx, p.vz);
    if (p.grounded && hSpeed > 0.6) {
      p.bobAmt = Math.min(1, p.bobAmt + dt * 5);
      p.bobPhase += dt * (4.0 + hSpeed * 1.15) * (p.sprinting ? 1.12 : 1);
    } else {
      p.bobAmt = Math.max(0, p.bobAmt - dt * 6);
    }
    p.moveFactor = clamp(hSpeed / 7.2, 0, 1);

    // 脚步声
    if (p.grounded && hSpeed > 1.2) {
      G.stepT -= dt * (p.crouch ? 0.7 : p.sprinting ? 1.55 : 1.0);
      if (G.stepT <= 0) {
        if (App.audio) App.audio.footstep(p.crouch ? 0.45 : p.sprinting ? 1.3 : 0.85);
        G.stepT = 0.36;
      }
    } else if (G.stepT > 0.15) G.stepT = 0.15;

    G.landDip += (0 - G.landDip) * (1 - Math.exp(-dt * 9));

    // 危险区域灼烧
    const cell = MD.worldToCell(p.pos.x, p.pos.z);
    const ch = MD.charAt(G.map, cell.x, cell.z);
    if ((ch === '^' || ch === '~') && p.pos.y < 0.18) {
      G.hazardTick -= dt;
      if (G.hazardTick <= 0) {
        G.hazardTick = 0.35;
        hurtPlayer(G.theme.hazardDamage * 0.35, { ignoreArmor: true, source: 'hazard' });
      }
    } else {
      G.hazardTick = 0;
    }

    // 后坐力回复
    const rk = 1 - Math.exp(-dt * 7.5);
    p.recoilPitch += (0 - p.recoilPitch) * rk;
    p.recoilYaw += (0 - p.recoilYaw) * rk;
    G.gunKick += (0 - G.gunKick) * (1 - Math.exp(-dt * 10));
    G.shake += (0 - G.shake) * (1 - Math.exp(-dt * 7));
    G.damageFlash = Math.max(0, G.damageFlash - dt * 2.1);
  }

  function updateWeapons(dt) {
    const w = WEAPONS[G.current], ws = G.weapons[G.current];
    const p = G.player;
    if (G.switchT > 0) G.switchT = Math.max(0, G.switchT - dt);
    if (ws.cooldown > 0) ws.cooldown = Math.max(0, ws.cooldown - dt);

    // 开镜
    const canAds = input.adsHeld && G.switchT <= 0.05 && !ws.reloading && !G.dead;
    const target = canAds ? 1 : 0;
    G.adsAmt += (target - G.adsAmt) * (1 - Math.exp(-dt * 15));
    if (G.adsAmt < 0.002) G.adsAmt = 0;

    // 换弹进度
    if (ws.reloading) {
      ws.reloadT -= dt;
      if (ws.reloadT <= 0) {
        const need = w.mag - ws.clip;
        const take = Math.min(need, ws.reserve);
        ws.clip += take; ws.reserve -= take;
        ws.reloading = false; ws.reloadT = 0;
      }
    } else {
      G.reloadAnim = 0;
    }

    // 射击
    if (G.switchT > 0.12) return;
    const wantFire = w.auto ? input.fireHeld : input.firePressed;
    if (!wantFire) return;
    if (input.pressed.has('KeyR') || input.pressed.has('KeyR')) { /* 由按键处理统一调用 */ }
    if (ws.reloading || ws.cooldown > 0) return;
    if (ws.clip <= 0) {
      if (input.firePressed && App.audio) App.audio.empty();
      input.firePressed = false;
      if (ws.reserve > 0) startReload();
      return;
    }
    fireWeapon();
    if (!w.auto) input.firePressed = false;
  }

  function fireWeapon() {
    const w = WEAPONS[G.current], ws = G.weapons[G.current], p = G.player;
    const cam = getCamera();
    const spread = currentSpread(w);
    const muzzle = [
      cam.pos[0] + cam.forward[0] * 0.58 + cam.right[0] * 0.19 - cam.up[0] * 0.14,
      cam.pos[1] + cam.forward[1] * 0.58 + cam.right[1] * 0.19 - cam.up[1] * 0.14,
      cam.pos[2] + cam.forward[2] * 0.58 + cam.right[2] * 0.19 - cam.up[2] * 0.14
    ];
    let hitAny = false, killAny = false, headAny = false;
    const flashColor = [1.0, 0.82, 0.48];

    for (let pi = 0; pi < w.pellets; pi++) {
      const ang = Math.random() * TAU;
      const mag = Math.sqrt(Math.random()) * spread;
      let dx = cam.forward[0] + (cam.right[0] * Math.cos(ang) + cam.up[0] * Math.sin(ang)) * mag;
      let dy = cam.forward[1] + (cam.right[1] * Math.cos(ang) + cam.up[1] * Math.sin(ang)) * mag;
      let dz = cam.forward[2] + (cam.right[2] * Math.cos(ang) + cam.up[2] * Math.sin(ang)) * mag;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;

      const wr = raycastWorld(cam.pos[0], cam.pos[1], cam.pos[2], dx, dy, dz, w.range);
      let bestT = wr.hit ? wr.t : w.range;
      let target = null;
      for (let i = 0; i < G.enemies.length; i++) {
        const e = G.enemies[i];
        if (!e.alive || e.spawnT > 0.2) continue;
        const s = e.cfg.scale;
        const tb = raySphere(cam.pos[0], cam.pos[1], cam.pos[2], dx, dy, dz, e.pos.x, e.y + 1.02 * s, e.pos.z, 0.5 * s);
        const th = raySphere(cam.pos[0], cam.pos[1], cam.pos[2], dx, dy, dz, e.pos.x, e.y + 1.7 * s, e.pos.z, 0.3 * s);
        let t = -1;
        if (tb > 0) t = tb;
        if (th > 0 && (t < 0 || th < t)) t = th;
        if (t > 0 && t < bestT) { bestT = t; target = e; }
      }
      const hx = cam.pos[0] + dx * bestT, hy = cam.pos[1] + dy * bestT, hz = cam.pos[2] + dz * bestT;
      addTracer(muzzle[0], muzzle[1], muzzle[2], hx, hy, hz, w.tracerWidth, w.tracerColor, 0.82, w.id === 'sniper' ? 0.11 : 0.065);

      if (App.params && App.params.has('autotest') && G.dbgShots && G.dbgShots.length < 8) {
        G.dbgShots.push({
          origin: cam.pos.map(function (v) { return Number(v.toFixed(3)); }),
          forward: cam.forward.map(function (v) { return Number(v.toFixed(3)); }),
          dir: [dx, dy, dz].map(function (v) { return Number(v.toFixed(4)); }),
          yaw: Number(p.yaw.toFixed(4)), pitch: Number(p.pitch.toFixed(4)), rec: Number(p.recoilPitch.toFixed(4)),
          wrHit: wr.hit, wrT: wr.hit ? Number(wr.t.toFixed(3)) : null, bestT: Number(bestT.toFixed(3)),
          target: target ? target.type : null, head: target ? (hy > target.y + 1.52 * target.cfg.scale) : false,
          candidates: G.enemies.filter(function (e) { return e.alive; }).slice(0, 4).map(function (e) {
            return { t: e.type, x: Number(e.pos.x.toFixed(2)), z: Number(e.pos.z.toFixed(2)), y: e.y };
          })
        });
      }

      if (target) {
        const head = hy > target.y + 1.52 * target.cfg.scale;
        let dmg = w.damage * (head ? w.headMult : 1);
        if (w.falloff) {
          const f = clamp((bestT - w.falloff.start) / (w.falloff.end - w.falloff.start), 0, 1);
          dmg *= lerp(1, w.falloff.min, f);
        }
        hitAny = true; if (head) headAny = true;
        const primary = C(target.cfg.colors.primary);
        burst(hx, hy, hz, head ? 9 : 5, head ? [1.0, 0.86, 0.4] : mix(primary, [1, 1, 1], 0.35), { speed: 2.6, life: 0.32, size: 0.1, gravity: 4.5, additive: true });
        const killed = damageEnemy(target, dmg, head, w);
        if (killed) killAny = true;
      } else if (wr.hit) {
        const dust = [0.8, 0.76, 0.68];
        burst(hx, hy, hz, 4, dust, { speed: 1.7, life: 0.35, size: 0.075, sizeEnd: 0.02, gravity: 3.5, additive: false, alpha: 0.6, hSpread: 0.8, drag: 1.4 });
        burst(hx, hy, hz, 2, flashColor, { speed: 3.0, life: 0.13, size: 0.05, gravity: 2, additive: true });
      }
    }

    // 枪口焰
    burst(muzzle[0], muzzle[1], muzzle[2], 2, flashColor, { speed: 0.6, life: 0.055, size: w.id === 'shotgun' ? 0.42 : 0.28, sizeEnd: 0.04, gravity: 0, additive: true, alpha: 0.95, jitter: 0.02 });
    if (w.id !== 'shotgun') addTracer(muzzle[0], muzzle[1], muzzle[2], muzzle[0] + cam.forward[0] * 0.55, muzzle[1] + cam.forward[1] * 0.55, muzzle[2] + cam.forward[2] * 0.55, 0.09, flashColor, 0.55, 0.045);

    ws.clip--;
    ws.cooldown = w.rate;
    G.shots++;
    if (hitAny) G.hits++;
    G.gunKick = Math.min(1.7, G.gunKick + w.gunKick);
    p.recoilPitch += w.recoil;
    p.recoilYaw += (Math.random() - 0.5) * w.recoil * 0.9;
    G.shake = Math.min(0.55, G.shake + w.recoil * 0.28);
    if (App.audio) App.audio.shoot(w.id);

    if (hitAny) {
      G.hitMarker = 0.18; G.hitKill = killAny; G.hitHead = headAny;
      triggerHitmarker(killAny, headAny);
      if (App.audio) App.audio.hit(killAny, headAny);
    }
  }

  function damageEnemy(e, dmg, head, weapon) {
    if (!e.alive) return false;
    e.hp -= dmg;
    e.hitFlash = 1;
    e.alerted = true;
    if (e.hp <= 0) {
      killEnemy(e, head, weapon);
      return true;
    }
    return false;
  }

  function killEnemy(e, head, weapon) {
    if (!e.alive) return;
    e.alive = false; e.dying = true; e.deathT = 0.95; e.spawnT = 0;
    G.killedTotal++; G.kills++;
    const pts = Math.round(e.cfg.score * (head ? 1.25 : 1));
    G.score += pts;
    if (head) G.headshots++;
    const cfg = e.cfg;
    const primary = C(cfg.colors.primary), accent = C(cfg.accent);
    const cy = e.cfg.scale * 1.05;
    burst(e.pos.x, e.pos.y + cy, e.pos.z, cfg.boss ? 34 : 16, mix(primary, accent, 0.4), { speed: cfg.boss ? 6.5 : 4.2, life: cfg.boss ? 0.8 : 0.6, size: cfg.boss ? 0.2 : 0.13, gravity: 5.5, additive: true, jitter: cfg.scale * 0.8 });
    burst(e.pos.x, e.pos.y + cy, e.pos.z, 6, [0.22, 0.22, 0.25], { speed: 1.2, life: 0.95, size: 0.38, sizeEnd: 0.8, gravity: -0.4, additive: false, alpha: 0.42, jitter: 0.5, drag: 1.5, up: 1.2 });
    burst(e.pos.x, e.pos.y + cy, e.pos.z, cfg.boss ? 18 : 6, accent, { speed: 5.5, life: 0.45, size: 0.08, gravity: 8, additive: true, jitter: 0.4 });
    G.shake = Math.min(1.0, G.shake + (cfg.boss ? 0.85 : 0.1));
    if (App.audio) App.audio.explosion();
    addFeed((cfg.boss ? '击败首领 ' : '击杀 ') + cfg.name, '+' + pts, cfg.boss ? 'boss' : (head ? 'head' : ''));
    if (cfg.boss) {
      G.boss = null;
      if (App.audio) App.audio.bossRoar();
      addFeed('暗影领主已陨落', '最终波', 'boss');
      // 首领必掉补给
      dropLoot(e, true);
    } else {
      if (Math.random() < (e.type === 'heavy' ? 0.6 : 0.3)) dropLoot(e, false);
    }
    // 清理该敌人的路径/目标
  }

  function dropLoot(e, rich) {
    const p = G.player;
    const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z;
    if (dx * dx + dz * dz < 1.2) return;
    const types = rich ? ['health', 'armor', 'ammo'] : [Math.random() < 0.5 ? 'health' : Math.random() < 0.72 ? 'ammo' : 'armor'];
    for (let i = 0; i < types.length; i++) {
      const off = rich ? (i - 1) * 1.1 : 0;
      G.pickups.push({
        id: 'drop' + (G.enemyId++) + '_' + i, type: types[i], x: clamp(e.pos.x + off, -G.half + 1.2, G.half - 1.2), z: clamp(e.pos.z + (rich ? 0.6 : 0.2), -G.half + 1.2, G.half - 1.2),
        active: true, respawnT: 0, temp: true, life: 26, rot: Math.random() * TAU, phase: Math.random() * TAU, remove: false
      });
    }
  }

  function hurtPlayer(amount, opts) {
    if (!G || G.dead || App.phase !== 'playing') return;
    opts = opts || {};
    const p = G.player;
    let dmg = amount;
    let armorAbsorbed = 0;
    if (!opts.ignoreArmor && p.armor > 0) {
      armorAbsorbed = Math.min(p.armor, dmg * 0.6);
      p.armor -= armorAbsorbed;
      dmg -= armorAbsorbed;
    }
    p.health -= dmg;
    G.damageFlash = Math.min(1.15, G.damageFlash + amount * 0.028 + 0.3);
    G.shake = Math.min(1.0, G.shake + 0.11 + amount * 0.006);
    if (!opts.silent && App.audio) {
      if (armorAbsorbed > 0.5) App.audio.armorHit();
      App.audio.playerHit();
    }
    if (p.health <= 0) {
      p.health = 0;
      finishGame('defeat');
    }
  }

  /* ============================================================
   *  敌人 AI
   * ============================================================ */
  function goalCellForPlayer() {
    const p = G.player;
    const c = MD.worldToCell(p.pos.x, p.pos.z);
    if (MD.inBounds(c.x, c.z) && G.passable[c.z][c.x]) return c;
    for (let r = 1; r <= 3; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const x = c.x + dx, z = c.z + dz;
          if (MD.inBounds(x, z) && G.passable[z][x]) return { x: x, z: z };
        }
      }
    }
    return { x: 9, z: 9 };
  }

  function recomputeEnemyPath(e) {
    const sc = MD.worldToCell(e.pos.x, e.pos.z);
    const gc = goalCellForPlayer();
    if (!MD.inBounds(sc.x, sc.z) || !G.passable[sc.z][sc.x]) {
      // 敌人被推挤到障碍物占用的格子边缘时，先回到最近的可通行格
      const np = nearestPassableCell(sc);
      e.path = [{ x: np.x, z: np.z }].concat(findPath(np, gc, G.passable, G.moveCost));
    } else {
      e.path = findPath(sc, gc, G.passable, G.moveCost);
    }
    e.pathI = 0;
    e.pathT = 0.48 + Math.random() * 0.3;
  }

  function nearestPassableCell(sc) {
    let best = null, bd = Infinity;
    for (let r = 1; r <= 4 && !best; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const x = sc.x + dx, z = sc.z + dz;
          if (MD.inBounds(x, z) && G.passable[z][x]) {
            const d = dx * dx + dz * dz;
            if (d < bd) { bd = d; best = { x: x, z: z }; }
          }
        }
      }
    }
    if (best) return best;
    // 极端情况的兜底：全图扫描
    for (let z = 0; z < MD.SIZE; z++) for (let x = 0; x < MD.SIZE; x++) {
      if (!G.passable[z][x]) continue;
      const dx = x - sc.x, dz = z - sc.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = { x: x, z: z }; }
    }
    return best || { x: 9, z: 9 };
  }

  function pathDirection(e, dt) {
    e.pathT -= dt;
    if (e.pathT <= 0 || !e.path) recomputeEnemyPath(e);
    const path = e.path;
    if (!path || !path.length) return null;
    while (e.pathI < path.length) {
      const c = path[e.pathI], wc = MD.cellToWorld(c.x, c.z);
      const dx = wc.x - e.pos.x, dz = wc.z - e.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.34) { e.pathI++; continue; }
      return { x: dx / d, z: dz / d };
    }
    return null;
  }

  function spawnEnemy(type, sx, sz) {
    const cfg = ENEMY_TYPES[type];
    const p = G.player;
    const dx = p.pos.x - sx, dz = p.pos.z - sz;
    const e = {
      id: G.enemyId++, type: type, cfg: cfg, name: cfg.name,
      pos: { x: sx, z: sz }, y: 0,
      hp: Math.round(cfg.hp * G.hpMult), maxHp: Math.round(cfg.hp * G.hpMult),
      yaw: Math.atan2(-dx, -dz), alive: true, dying: false, deathT: 0, spawnT: cfg.boss ? 1.15 : 0.7,
      fireT: 0.8 + Math.random() * 1.2, hitFlash: 0, path: [], pathI: 0, pathT: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1, strafeT: 1.2 + Math.random() * 1.5,
      walk: Math.random() * TAU, blockT: 0, speedMult: G.spdMult
    };
    G.enemies.push(e);
    G.spawnedTotal++;
    if (cfg.boss) {
      G.boss = e;
      if (App.audio) App.audio.bossRoar();
      showBanner('最终首领 · 暗影领主', '击败他，终结这场征途');
    }
    const col = C(cfg.colors.accent);
    burst(sx, 0.25, sz, cfg.boss ? 26 : 12, col, { speed: 2.6, life: 0.7, size: cfg.boss ? 0.16 : 0.1, gravity: -0.6, additive: true, jitter: 0.9, alpha: 0.9 });
    return e;
  }

  function chooseSpawnCell(boss) {
    const p = G.player;
    let best = [], alt = [], farBest = -1, farList = [];
    for (let i = 0; i < G.spawnCells.length; i++) {
      const c = G.spawnCells[i];
      const dx = c.x - p.pos.x, dz = c.z - p.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > farBest - 0.001) { /* collect far later */ }
      let occupied = false;
      for (let j = 0; j < G.enemies.length; j++) {
        const e = G.enemies[j];
        if (!e.alive) continue;
        const ex = e.pos.x - c.x, ez = e.pos.z - c.z;
        if (ex * ex + ez * ez < (e.cfg.radius + 1.0) * (e.cfg.radius + 1.0)) { occupied = true; break; }
      }
      if (occupied) continue;
      if (d2 > 144) best.push(c);
      else if (d2 > 36) alt.push(c);
      if (d2 > farBest) { farBest = d2; farList = [c]; }
      else if (d2 > farBest - 12) farList.push(c);
    }
    let pool = best.length ? best : alt.length ? alt : farList;
    if (!pool.length) pool = G.spawnCells;
    if (boss) return pool[Math.floor(Math.random() * pool.length)];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function makeWaveQueue(count, waveIdx) {
    const map = G.map;
    const queue = [];
    const normals = [];
    const isLast = waveIdx === G.waveCount - 1;
    let normalCount = count;
    if (map.boss && isLast) normalCount = Math.max(0, count - 1);
    for (let i = 0; i < normalCount; i++) normals.push(pickWeighted(map.mix));
    shuffle(normals);
    if (map.boss && isLast) queue.push('boss');
    for (let i = 0; i < normals.length; i++) queue.push(normals[i]);
    return queue;
  }

  function startWave(idx) {
    if (!G || idx < 0 || idx >= G.waveCount) return;
    G.waveIndex = idx;
    G.spawnQueue = makeWaveQueue(G.waveCounts[idx], idx);
    G.spawnTimer = 0.05;
    G.waveInterT = 2.2;
    const last = idx === G.waveCount - 1;
    const bossWave = !!(G.map.boss && last);
    if (App.audio) App.audio.wave();
    if (bossWave) {
      showBanner('最终波 · 第 ' + (idx + 1) + ' / ' + G.waveCount + ' 波', '暗影领主即将降临');
      if (App.audio) App.audio.bossRoar();
    } else {
      showBanner('第 ' + (idx + 1) + ' / ' + G.waveCount + ' 波', last ? '最后一波 · 肃清残敌' : '敌军增援抵达');
    }
  }

  function updateEnemyFire(e, dt, dist, los, eye, target) {
    const cfg = e.cfg, p = G.player;
    if (e.fireT > 0) return;
    if (cfg.melee) {
      if (dist < 1.95 && los) {
        hurtPlayer(cfg.damage * G.dmgMult, { source: 'melee' });
        e.fireT = cfg.fireInterval * (0.88 + Math.random() * 0.25);
        const a = Math.atan2(e.pos.z - p.pos.z, e.pos.x - p.pos.x);
        burst(e.pos.x + Math.cos(a) * 0.5, 1.1, e.pos.z + Math.sin(a) * 0.5, 6, C(cfg.colors.accent), { speed: 2.2, life: 0.25, size: 0.09, gravity: 2, additive: true });
      }
      return;
    }
    if (!los || dist > cfg.range) return;
    // 开火
    let dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;
    const scale = cfg.scale;
    const ox = e.pos.x + dx * 0.62 * scale, oy = eye[1] + dy * 0.25 * scale, oz = e.pos.z + dz * 0.62 * scale;
    const spawnProj = function (vx, vy, vz) {
      G.projectiles.push({
        x: ox, y: oy, z: oz, vx: vx * cfg.projSpeed, vy: vy * cfg.projSpeed, vz: vz * cfg.projSpeed,
        damage: cfg.damage * G.dmgMult, radius: cfg.projRadius * scale, color: cfg.projColor, life: 4.2, trailT: 0, maxLife: 4.2
      });
    };
    if (cfg.fan) {
      const n = cfg.fan, hs = Math.hypot(dx, dz) || 1;
      const hx = dx / hs, hz = dz / hs;
      for (let i = 0; i < n; i++) {
        const off = (i - (n - 1) / 2) * cfg.fanSpread;
        const cs = Math.cos(off), sn = Math.sin(off);
        const nx = hx * cs - hz * sn, nz = hx * sn + hz * cs;
        const vx = nx * hs, vz = nz * hs, vy = dy;
        spawnProj(vx, vy, vz);
      }
    } else {
      // 垂直方向基向量
      let rx = dz, ry = 0, rz = -dx;
      const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      const upx = ry * dz - rz * dy, upy = rz * dx - rx * dz, upz = rx * dy - ry * dx;
      const sp = cfg.spread || 0.03;
      const sx = (Math.random() - 0.5) * 2 * sp, sy = (Math.random() - 0.5) * 2 * sp;
      dx += rx * sx + upx * sy; dy += ry * sx + upy * sy; dz += rz * sx + upz * sy;
      const nl = Math.hypot(dx, dy, dz) || 1;
      dx /= nl; dy /= nl; dz /= nl;
      spawnProj(dx, dy, dz);
    }
    e.fireT = cfg.fireInterval * (0.82 + Math.random() * 0.36);
    burst(ox, oy, oz, 2, cfg.projColor, { speed: 1.0, life: 0.09, size: 0.24 * scale, sizeEnd: 0.05, gravity: 0, additive: true, alpha: 0.85, jitter: 0.05 });
    addTracer(ox, oy, oz, ox + dx * 0.7, oy + dy * 0.7, oz + dz * 0.7, 0.05 * scale, cfg.projColor, 0.5, 0.06);
    const pd = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
    if (App.audio && pd < 34) App.audio.enemyShoot(e.type);
  }

  function updateEnemy(e, dt) {
    if (!e.alive) {
      if (e.dying) {
        e.deathT -= dt;
        if (e.deathT <= 0) { e.dying = false; e.deathT = 0; }
      }
      return;
    }
    if (e.spawnT > 0) {
      e.spawnT -= dt;
      const p0 = G.player;
      const want = Math.atan2(-(p0.pos.x - e.pos.x), -(p0.pos.z - e.pos.z));
      e.yaw = turnToward(e.yaw, want, dt * 5);
      return;
    }
    e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
    if (e.fireT > 0) e.fireT -= dt;
    const cfg = e.cfg, p = G.player;
    const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const s = cfg.scale;
    const eye = [e.pos.x, e.y + cfg.eyeH * s, e.pos.z];
    const target = [p.pos.x, p.pos.y + (p.crouch ? 0.78 : 1.06), p.pos.z];
    const los = lineOfSight(eye[0], eye[1], eye[2], target[0], target[1], target[2]);

    // 开火 / 近战
    updateEnemyFire(e, dt, dist, los, eye, target);

    let mx = 0, mz = 0, usingPath = false, speed = cfg.speed * e.speedMult, faceMove = false;

    if (cfg.melee) {
      if (los && dist < 6.5) {
        if (dist > 1.3) { mx = dx / dist; mz = dz / dist; }
      } else {
        usingPath = true;
      }
    } else {
      const combatRange = Math.max(cfg.prefDist * 1.9, cfg.range * 0.72);
      if (los && dist <= Math.min(cfg.range, combatRange)) {
        if (cfg.strafe) {
          e.strafeT -= dt;
          if (e.strafeT <= 0) { e.strafeT = 1.2 + Math.random() * 1.8; e.strafeDir = Math.random() < 0.5 ? -1 : 1; }
          mx = (-dz / dist) * e.strafeDir * 0.72;
          mz = (dx / dist) * e.strafeDir * 0.72;
          if (dist < cfg.prefDist * 0.52) { mx -= dx / dist * 0.9; mz -= dz / dist * 0.9; }
          else if (dist > cfg.prefDist * 1.55) { mx += dx / dist * 0.7; mz += dz / dist * 0.7; }
        } else if (dist < cfg.prefDist * 0.42) {
          mx = -dx / dist * 0.6; mz = -dz / dist * 0.6;
        }
      } else {
        usingPath = true;
      }
    }

    if (usingPath) {
      const dir = pathDirection(e, dt);
      if (dir) { mx = dir.x; mz = dir.z; faceMove = true; }
      // 只有看得见玩家且已经足够近时才停止绕路，否则会卡在掩体后面
      if (los && dist < (cfg.melee ? 1.0 : cfg.prefDist * 0.55)) { mx = 0; mz = 0; usingPath = false; }
    }
    const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }

    let moved = 0;
    if (ml > 0.01) {
      moved = moveEnemy(e, mx * speed * dt, mz * speed * dt);
      if (moved < speed * dt * 0.2) {
        e.blockT += dt;
        if (e.blockT > 0.25) { e.blockT = 0; e.pathT = 0; e.strafeDir *= -1; }
      } else e.blockT = 0;
      e.walk += moved * 2.6;
    }

    // 朝向
    let wantYaw = e.yaw;
    if (los || dist < cfg.range * 0.55) {
      wantYaw = Math.atan2(-dx, -dz);
      if (faceMove && (cfg.melee || !los)) wantYaw = Math.atan2(-mx, -mz);
    } else if (faceMove) {
      wantYaw = Math.atan2(-mx, -mz);
    }
    e.yaw = turnToward(e.yaw, wantYaw, dt * (cfg.boss ? 3.2 : 5.2));
  }

  function turnToward(cur, target, maxStep) {
    let d = target - cur;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    if (Math.abs(d) <= maxStep) return target;
    return cur + Math.sign(d) * maxStep;
  }

  function updateEnemies(dt) {
    for (let i = 0; i < G.enemies.length; i++) updateEnemy(G.enemies[i], dt);
    // 分离，避免敌人重叠
    const alive = G.enemies.filter(function (e) { return e.alive && e.spawnT <= 0; });
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i];
      for (let j = i + 1; j < alive.length; j++) {
        const b = alive[j];
        let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz) || 0.001;
        const minD = (a.cfg.radius + b.cfg.radius) * 0.92 + 0.08;
        if (d < minD) {
          const push = (minD - d) * 0.5;
          dx /= d; dz /= d;
          if (!a.cfg.boss) moveEnemy(a, -dx * push, -dz * push);
          if (!b.cfg.boss) moveEnemy(b, dx * push, dz * push);
        }
      }
    }
    // 移除死亡动画结束的敌人
    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      if (!e.alive && !e.dying) G.enemies.splice(i, 1);
    }
  }

  /* ---------- 敌方弹丸 ---------- */
  function updateProjectiles(dt) {
    const p = G.player;
    const chestY = p.pos.y + p.height * 0.58, chestR = 0.46 + p.radius * 0.2;
    const headY = p.pos.y + p.height - 0.24, headR = 0.28;
    for (let i = G.projectiles.length - 1; i >= 0; i--) {
      const pr = G.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) { G.projectiles.splice(i, 1); continue; }
      let dx = pr.vx * dt, dy = pr.vy * dt, dz = pr.vz * dt;
      const step = Math.hypot(dx, dy, dz) || 1;
      const nx = dx / step, ny = dy / step, nz = dz / step;
      const wr = raycastWorld(pr.x, pr.y, pr.z, nx, ny, nz, step);
      let hitEnemy = false;
      // 玩家碰撞：射线与胸/头两个球体
      const tc = raySphere(pr.x, pr.y, pr.z, nx, ny, nz, p.pos.x, chestY, p.pos.z, chestR);
      const th = raySphere(pr.x, pr.y, pr.z, nx, ny, nz, p.pos.x, headY, p.pos.z, headR);
      let tp = -1;
      if (tc > 0) tp = tc;
      if (th > 0 && (tp < 0 || th < tp)) tp = th;
      const wallT = wr.hit ? wr.t : Infinity;
      if (tp > 0 && tp <= step + 0.02 && tp < wallT) {
        const hx = pr.x + nx * tp, hy = pr.y + ny * tp, hz = pr.z + nz * tp;
        burst(hx, hy, hz, 7, pr.color, { speed: 2.6, life: 0.32, size: pr.radius * 2.1, gravity: 3, additive: true, jitter: 0.12 });
        hurtPlayer(pr.damage, { source: 'projectile' });
        G.projectiles.splice(i, 1);
        continue;
      }
      if (wr.hit && wr.t <= step + 0.0001) {
        const hx = pr.x + nx * Math.min(step, wr.t), hy = pr.y + ny * Math.min(step, wr.t), hz = pr.z + nz * Math.min(step, wr.t);
        burst(hx, hy, hz, 5, pr.color, { speed: 2.2, life: 0.3, size: pr.radius * 1.8, gravity: 3, additive: true, jitter: 0.1 });
        G.projectiles.splice(i, 1);
        continue;
      }
      pr.x += dx; pr.y += dy; pr.z += dz;
      if (pr.y < 0.04 || Math.abs(pr.x) > G.half + 3 || Math.abs(pr.z) > G.half + 3) {
        burst(pr.x, Math.max(0.08, pr.y), pr.z, 4, pr.color, { speed: 1.6, life: 0.25, size: pr.radius * 1.7, gravity: 3, additive: true });
        G.projectiles.splice(i, 1);
      }
    }
  }

  /* ---------- 拾取物 ---------- */
  function updatePickups(dt) {
    const p = G.player;
    for (let i = G.pickups.length - 1; i >= 0; i--) {
      const pk = G.pickups[i];
      pk.rot += dt * 1.7;
      if (pk.temp) {
        pk.life -= dt;
        if (pk.life <= 0) { G.pickups.splice(i, 1); continue; }
      }
      if (!pk.active) {
        if (pk.temp) { G.pickups.splice(i, 1); continue; }
        pk.respawnT -= dt;
        if (pk.respawnT <= 0) pk.active = true;
        continue;
      }
      const dx = p.pos.x - pk.x, dz = p.pos.z - pk.z;
      if (dx * dx + dz * dz < 1.3 && p.pos.y < 1.6) {
        if (collectPickup(pk)) {
          pk.active = false;
          if (pk.temp) { pk.remove = true; G.pickups.splice(i, 1); }
          else pk.respawnT = 24;
        }
      }
    }
  }

  function collectPickup(pk) {
    const p = G.player;
    let msg = '';
    if (pk.type === 'health') {
      if (p.health >= p.maxHealth) return false;
      const gain = Math.min(40, p.maxHealth - p.health);
      p.health += gain; msg = '生命 +' + Math.round(gain);
    } else if (pk.type === 'armor') {
      if (p.armor >= p.maxArmor) return false;
      const gain = Math.min(50, p.maxArmor - p.armor);
      p.armor += gain; msg = '护甲 +' + Math.round(gain);
    } else {
      let gained = false;
      for (let i = 0; i < WEAPONS.length; i++) {
        const ws = G.weapons[i], add = AMMO_PACK[i];
        if (ws.reserve < WEAPONS[i].maxReserve) { ws.reserve = Math.min(WEAPONS[i].maxReserve, ws.reserve + add); gained = true; }
      }
      if (!gained) return false;
      msg = '弹药已补充';
    }
    const color = pk.type === 'health' ? [0.28, 0.88, 0.55] : pk.type === 'armor' ? [0.26, 0.78, 1.0] : [1.0, 0.78, 0.34];
    burst(pk.x, 0.85, pk.z, 12, color, { speed: 2.2, life: 0.5, size: 0.1, gravity: 2.5, additive: true });
    showToast(msg, pk.type);
    if (App.audio) App.audio.pickup(pk.type);
    return true;
  }

  /* ---------- 波次 ---------- */
  function updateWaves(dt) {
    if (G.dead) return;
    if (G.waveIndex < 0) {
      G.startDelay -= dt;
      if (G.startDelay <= 0) startWave(0);
      return;
    }
    if (G.spawnQueue.length) {
      G.spawnTimer -= dt;
      if (G.spawnTimer <= 0) {
        const type = G.spawnQueue.shift();
        const c = chooseSpawnCell(type === 'boss');
        spawnEnemy(type, c.x, c.z);
        G.spawnTimer = type === 'boss' ? 0.9 : 0.34;
      }
    }
    const aliveCount = G.enemies.reduce(function (n, e) { return n + (e.alive ? 1 : 0); }, 0);
    const cleared = !G.spawnQueue.length && aliveCount === 0;
    if (cleared) {
      if (G.waveIndex < G.waveCount - 1) {
        G.waveInterT -= dt;
        if (G.waveInterT <= 0) startWave(G.waveIndex + 1);
      } else {
        if (G.victoryT < 0) G.victoryT = 1.35;
        else {
          G.victoryT -= dt;
          if (G.victoryT <= 0) finishGame('victory');
        }
      }
    }
  }

  function updateGame(dt) {
    if (!G || App.phase !== 'playing') return;
    G.time += dt;
    updatePlayer(dt);
    if (App.phase !== 'playing') return;
    updateWeapons(dt);
    if (App.phase !== 'playing') return;
    updateEnemies(dt);
    if (App.phase !== 'playing') return;
    updateProjectiles(dt);
    if (App.phase !== 'playing') return;
    updatePickups(dt);
    updateParticles(dt);
    updateWaves(dt);
    input.pressed.clear();
  }

  /* ============================================================
   *  HUD / 弹窗
   * ============================================================ */
  function showBanner(title, sub) {
    if (!dom.waveBanner) return;
    dom.bannerTitle.textContent = title;
    dom.bannerSub.textContent = sub || '';
    dom.waveBanner.classList.remove('show');
    // 强制重排以重启动画
    void dom.waveBanner.offsetWidth;
    dom.waveBanner.classList.add('show');
    clearTimeout(showBanner._t);
    showBanner._t = setTimeout(function () { dom.waveBanner.classList.remove('show'); }, 2600);
  }

  let toastTimer = 0;
  function showToast(text, kind) {
    if (!dom.toast) return;
    dom.toast.textContent = text;
    dom.toast.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { dom.toast.classList.remove('show'); }, 1700);
  }

  function triggerHitmarker(kill, head) {
    if (!dom.hitmarker) return;
    dom.hitmarker.classList.remove('show', 'kill', 'head');
    void dom.hitmarker.offsetWidth;
    dom.hitmarker.classList.add('show');
    if (kill) dom.hitmarker.classList.add('kill');
    if (head) dom.hitmarker.classList.add('head');
    clearTimeout(triggerHitmarker._t);
    triggerHitmarker._t = setTimeout(function () { dom.hitmarker.classList.remove('show', 'kill', 'head'); }, 190);
  }

  function addFeed(text, pts, cls) {
    if (!dom.killFeed) return;
    const el = document.createElement('div');
    el.className = 'feed-item' + (cls ? ' ' + cls : '');
    el.innerHTML = '<span class="feed-dot"></span><span>' + text + '</span><em>' + pts + '</em>';
    dom.killFeed.prepend(el);
    while (dom.killFeed.children.length > 5) dom.killFeed.lastElementChild.remove();
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 420);
    }, 4200);
  }

  function updateHUD() {
    if (!G) return;
    const p = G.player, w = WEAPONS[G.current], ws = G.weapons[G.current];
    dom.healthNum.textContent = Math.ceil(Math.max(0, p.health));
    dom.healthFill.style.width = clamp(p.health / p.maxHealth * 100, 0, 100) + '%';
    dom.armorNum.textContent = Math.ceil(Math.max(0, p.armor));
    dom.armorFill.style.width = clamp(p.armor / p.maxArmor * 100, 0, 100) + '%';
    dom.healthFill.classList.toggle('low', p.health < p.maxHealth * 0.3);
    dom.hud.classList.toggle('critical', p.health < p.maxHealth * 0.3 && !G.dead && App.phase === 'playing');
    dom.damageVignette.style.opacity = String(clamp(G.damageFlash, 0, 1));

    dom.hudScore.textContent = String(G.score);
    dom.hudTime.textContent = fmtTime(G.time);
    if (G.waveIndex < 0) dom.hudWave.textContent = '准备阶段';
    else dom.hudWave.textContent = '第 ' + (G.waveIndex + 1) + ' / ' + G.waveCount + ' 波';
    dom.hudLeft.textContent = '敌军 ' + Math.max(0, G.totalEnemies - G.killedTotal);
    dom.hudObjective.textContent = G.boss && G.boss.alive ? '击败暗影领主' : (G.killedTotal >= G.totalEnemies && App.phase === 'playing' ? '区域已肃清' : '消灭所有敌人');

    // 首领血条
    if (G.boss && G.boss.alive && G.boss.spawnT <= 0.4) {
      dom.bossBar.classList.remove('hidden');
      dom.bossFill.style.width = clamp(G.boss.hp / G.boss.maxHp * 100, 0, 100) + '%';
    } else {
      dom.bossBar.classList.add('hidden');
    }

    // 弹药与武器
    const scoped = w.scope && G.adsAmt > 0.55 && !ws.reloading && G.switchT <= 0.05 && App.phase === 'playing' && !G.dead;
    G.scopeShown = scoped;
    dom.scope.classList.toggle('hidden', !scoped);
    dom.ammoClip.textContent = String(ws.clip);
    dom.ammoReserve.textContent = String(ws.reserve);
    dom.ammoClip.classList.toggle('low', ws.clip <= Math.ceil(w.mag * 0.25));
    dom.ammoReserve.classList.toggle('empty', ws.reserve <= 0);
    dom.weaponName.textContent = w.name;

    // 换弹条
    if (ws.reloading && App.phase === 'playing') {
      dom.reloadBar.classList.remove('hidden');
      dom.reloadFill.style.width = clamp((1 - ws.reloadT / w.reloadTime) * 100, 0, 100) + '%';
    } else {
      dom.reloadBar.classList.add('hidden');
    }

    // 准星
    const moving = Math.min(1, Math.hypot(p.vx, p.vz) / 7.2);
    let gap = 5 + (currentSpread(w) / 0.075) * 15 + moving * 5 + G.gunKick * 4;
    if (G.adsAmt > 0.4) gap *= lerp(1, 0.6, G.adsAmt);
    gap = clamp(gap, 3, 32);
    dom.crosshair.style.setProperty('--gap', gap.toFixed(1) + 'px');
    dom.crosshair.classList.toggle('scoped', scoped);
    dom.crosshair.classList.toggle('hidden', G.dead || App.phase !== 'playing');
    dom.crosshair.classList.toggle('ads', G.adsAmt > 0.55);
    dom.scope.classList.toggle('visible', scoped);

    drawMinimap();
  }

  function openModal(kind, data) {
    dom.modalKicker.textContent = data.kicker || '';
    dom.modalTitle.textContent = data.title || '';
    dom.modalSub.innerHTML = data.sub || '';
    let statsHtml = '';
    if (data.stats && data.stats.length) {
      statsHtml = '<div class="stats-grid">';
      for (let i = 0; i < data.stats.length; i++) {
        const st = data.stats[i];
        statsHtml += '<div class="stat' + (st[2] ? ' ' + st[2] : '') + '"><span>' + st[0] + '</span><b>' + st[1] + '</b></div>';
      }
      statsHtml += '</div>';
    }
    dom.modalStats.innerHTML = statsHtml;
    dom.modalTip.innerHTML = data.tip || '';
    dom.modalTip.classList.toggle('hidden', !data.tip);
    let actHtml = '';
    for (let i = 0; i < data.actions.length; i++) {
      const a = data.actions[i];
      actHtml += '<button type="button" class="btn ' + (a.cls || 'ghost') + '" data-action="' + a.action + '">' + a.label + '</button>';
    }
    dom.modalActions.innerHTML = actHtml;
    dom.overlay.dataset.kind = kind || '';
    dom.overlay.classList.remove('hidden');
  }

  function onModalClick(ev) {
    const btn = ev.target.closest ? ev.target.closest('button[data-action]') : null;
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'resume') resumeGame();
    else if (action === 'restart') { hideModal(); restartGame(); }
    else if (action === 'next') { hideModal(); startGame(Math.min(MAPS.length - 1, App.G ? App.G.mapIndex + 1 : 0)); }
    else if (action === 'menu') { hideModal(); returnToMenu(); }
  }
  function hideModal() { dom.overlay.classList.add('hidden'); }

  function computeGrade(healthRatio, accuracy, time, map) {
    const par = map.enemyCount * 3.1 + 18;
    const timeFactor = clamp(1 - (time - par) / (par * 1.3), 0, 1);
    const eff = 0.45 * healthRatio + 0.3 * Math.min(1, accuracy / 0.6) + 0.25 * timeFactor;
    return eff >= 0.8 ? 'S' : eff >= 0.64 ? 'A' : eff >= 0.46 ? 'B' : 'C';
  }

  function finishGame(result) {
    if (App.phase !== 'playing' || !G) return;
    const map = G.map, p = G.player;
    App.phase = result;
    G.dead = result === 'defeat';
    G.result = result;
    input.keys = {}; input.fireHeld = false; input.firePressed = false; input.adsHeld = false;
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) { /* ignore */ } }
    App.locked = false; App.hadLock = false;
    dom.scope.classList.add('hidden');
    dom.crosshair.classList.add('hidden');
    G.scopeShown = false;

    const accuracy = G.shots > 0 ? G.hits / G.shots : 0;
    G.finalAccuracy = accuracy;
    if (result === 'victory') {
      const par = map.enemyCount * 3.1 + 18;
      const timeBonus = Math.max(0, Math.round((par - G.time) * 8));
      const healthBonus = Math.round(Math.max(0, p.health) * 3);
      const accuracyBonus = Math.round(Math.min(1, accuracy) * 300);
      const total = G.score + timeBonus + healthBonus + accuracyBonus;
      G.finalScore = total;
      G.score = total;
      const grade = computeGrade(clamp(p.health / p.maxHealth, 0, 1), accuracy, G.time, map);
      G.grade = grade;
      const prev = App.save.best[map.id];
      const isRecord = !prev || total > prev.score;
      if (isRecord) {
        App.save.best[map.id] = { score: total, time: G.time, rating: grade, accuracy: accuracy, kills: G.kills, date: Date.now() };
        writeSave();
      }
      const completed = MAPS.reduce(function (n, m) { return n + (App.save.best[m.id] ? 1 : 0); }, 0);
      const allDone = completed >= MAPS.length;
      let kicker = 'MISSION COMPLETE · ' + map.en;
      if (allDone) kicker = 'CAMPAIGN COMPLETE · 十五张战区全部通关';
      if (App.audio) App.audio.victory();
      openModal('victory', {
        kicker: kicker,
        title: allDone ? '全线胜利' : '任务完成',
        sub: '<b>' + map.name + '</b> 已肃清' + (isRecord ? '<span class="new-record">新纪录</span>' : '') +
          '<span class="breakdown">时间奖励 +' + timeBonus + ' · 生命奖励 +' + healthBonus + ' · 命中奖励 +' + accuracyBonus + '</span>',
        stats: [
          ['用时', fmtTime(G.time)],
          ['击杀', G.kills + ' / ' + map.enemyCount],
          ['命中率', Math.round(accuracy * 100) + '%'],
          ['爆头', String(G.headshots)],
          ['评级', grade, 'grade' + (grade === 'S' ? ' gold' : '')],
          ['总得分', String(total), 'gold']
        ],
        tip: isRecord ? '新的最佳战绩已保存到本地。' : '最佳战绩：' + prev.score + ' 分（' + prev.rating + '）',
        actions: (G.mapIndex < MAPS.length - 1
          ? [{ action: 'next', label: '下一战区 →', cls: 'primary' }, { action: 'restart', label: '再次挑战', cls: 'ghost' }, { action: 'menu', label: '返回基地', cls: 'ghost' }]
          : [{ action: 'menu', label: '返回基地', cls: 'primary' }, { action: 'restart', label: '再次挑战', cls: 'ghost' }])
      });
      refreshMenuUI();
    } else {
      G.finalScore = G.score;
      if (App.audio) App.audio.defeat();
      openModal('defeat', {
        kicker: 'MISSION FAILED · ' + map.en,
        title: '行动失败',
        sub: '<b>' + map.name + '</b> · 你倒在了第 ' + Math.max(1, G.waveIndex + 1) + ' 波',
        stats: [
          ['击杀', String(G.kills)],
          ['生存时间', fmtTime(G.time)],
          ['命中率', Math.round(accuracy * 100) + '%'],
          ['得分', String(G.score)]
        ],
        tip: '提示：' + map.tip,
        actions: [
          { action: 'restart', label: '重整旗鼓', cls: 'primary' },
          { action: 'menu', label: '返回基地', cls: 'ghost' }
        ]
      });
    }
  }

  /* ============================================================
   *  渲染
   * ============================================================ */
  function orbitCamera(angle, radius, height, targetY, fov, tilt) {
    const tx = 0, ty = targetY, tz = 0;
    const pos = [Math.sin(angle) * radius, height + (tilt || 0), Math.cos(angle) * radius];
    let fx = tx - pos[0], fy = ty - pos[1], fz = tz - pos[2];
    const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    const right = [-fz, 0, fx]; // cross(forward, up) 的 xz 分量
    const rl = Math.hypot(right[0], right[2]) || 1; right[0] /= rl; right[2] /= rl;
    const up = [right[1] * fz - right[2] * fy, right[2] * fx - right[0] * fz, right[0] * fy - right[1] * fx];
    return { pos: pos, forward: [fx, fy, fz], right: right, up: up, fov: fov };
  }

  function renderMenu(dt) {
    if (!App.scene) return;
    const cam = orbitCamera(App.previewAngle, 28, 14.5 + Math.sin(App.time * 0.17) * 1.2, 1.6, 55 * DEG, 0);
    const r = App.renderer, scene = App.scene;
    r.beginFrame(cam, scene.env, App.time);
    r.drawWorld(scene.mesh);
    r.fx.reset(cam);
    scene.weather.update(dt, cam.pos, r.fx);
    r.drawFX();
  }

  function weaponMatrix() {
    const w = WEAPONS[G.current], p = G.player, ws = G.weapons[G.current];
    const ads = smooth(G.adsAmt);
    const hip = w.hip, aim = w.aim;
    let x = lerp(hip.x, aim.x, ads);
    let y = lerp(hip.y, aim.y, ads);
    let z = lerp(hip.z, aim.z, ads);
    let rx = lerp(hip.rx, aim.rx, ads);
    let ry = lerp(hip.ry, aim.ry, ads);
    let rz = lerp(hip.rz, aim.rz, ads);
    const bob = p.bobAmt * (1 - ads * 0.78);
    x += Math.sin(p.bobPhase) * 0.008 * bob;
    y += -Math.abs(Math.sin(p.bobPhase)) * 0.007 * bob;
    rz += Math.sin(p.bobPhase) * 0.012 * bob;
    // 换弹动作
    if (ws.reloading) {
      const t = clamp(1 - ws.reloadT / w.reloadTime, 0, 1);
      const bump = Math.sin(t * Math.PI);
      y -= bump * 0.14; z += bump * 0.035; rz += bump * 0.42; rx += bump * 0.22;
    }
    // 切枪动作
    if (G.switchT > 0) {
      const t = clamp(G.switchT / 0.28, 0, 1);
      y -= t * 0.32; z += t * 0.03; rx -= t * 0.55; rz += t * 0.12;
    }
    // 开镜 / 冲刺
    const sprint = (p.sprinting && p.bobAmt > 0.5) ? (1 - ads) : 0;
    if (sprint > 0) { y -= 0.035 * sprint; rz -= 0.08 * sprint; x += 0.015 * sprint; }
    // 枪口上跳
    const kick = G.gunKick;
    y += kick * 0.016; z += kick * 0.055; rx -= kick * 0.075;
    E.M4.weapon(weaponM, x, y, z, rx, ry, rz, 0.94);
    return weaponM;
  }

  function renderGame(dt) {
    if (!G || !App.scene) return;
    const r = App.renderer, scene = App.scene, map = G.map, T = map.theme;
    const cam = getCamera();
    const w = WEAPONS[G.current];
    r.beginFrame(cam, scene.env, App.time);
    r.drawWorld(scene.mesh);

    // 拾取物
    const pcol = { health: [0.28, 0.88, 0.55], armor: [0.26, 0.78, 1.0], ammo: [1.0, 0.78, 0.34] };
    for (let i = 0; i < G.pickups.length; i++) {
      const pk = G.pickups[i];
      if (!pk.active) continue;
      const y = 0.95 + Math.sin(G.time * 2.2 + pk.phase) * 0.1;
      E.M4.model(tmpM, pk.x, y, pk.z, pk.rot, 0, 1, 1, 1);
      r.drawMesh(App.pickupMeshes[pk.type], tmpM, { emissive: 2.1, tint: [1.12, 1.12, 1.12] });
    }

    // 敌人
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e.alive && !e.dying) continue;
      const cfg = e.cfg, s = cfg.scale;
      let scale = s, y = 0, rz = 0, tint = null;
      if (e.alive && e.spawnT > 0) {
        const t = clamp(1 - e.spawnT / (cfg.boss ? 1.15 : 0.7), 0, 1);
        scale = s * Math.max(0.06, easeOut(t));
      }
      if (e.alive) {
        const bob = Math.sin(e.walk * 2) * 0.035;
        y = cfg.boss ? 0.32 + Math.sin(App.time * 1.7) * 0.09 : bob * (e.spawnT > 0 ? 0 : 1);
        if (e.hitFlash > 0.02) tint = [1.35 + e.hitFlash * 0.5, 1.2 + e.hitFlash * 0.2, 1.2 + e.hitFlash * 0.2];
      } else {
        const t = clamp(1 - e.deathT / 0.95, 0, 1);
        const et = easeOut(t);
        rz = -Math.PI / 2 * et;
        y = -0.12 * et - (cfg.boss ? 0.25 * et : 0);
        scale = s;
      }
      E.M4.model(tmpM, e.pos.x, y, e.pos.z, e.yaw, rz, scale, scale, scale);
      r.drawMesh(App.enemyMeshes[e.type], tmpM, { tint: tint, emissive: 1.85 });
    }

    // 特效批次
    r.fx.reset(cam);
    r.fx._game = true;

    // 拾取物光晕
    for (let i = 0; i < G.pickups.length; i++) {
      const pk = G.pickups[i];
      if (!pk.active) continue;
      const c = pcol[pk.type];
      r.fx.particle(pk.x, 0.95 + Math.sin(G.time * 2.2 + pk.phase) * 0.1, pk.z, 0.7 + Math.sin(G.time * 3 + pk.phase) * 0.1, c, 0.22, true);
    }

    // 弹丸
    for (let i = 0; i < G.projectiles.length; i++) {
      const pr = G.projectiles[i];
      const sp = Math.hypot(pr.vx, pr.vy, pr.vz) || 1;
      const trail = Math.min(0.9, 0.055 + pr.radius * 0.12);
      r.fx.tracer(pr.x - pr.vx / sp * trail, pr.y - pr.vy / sp * trail, pr.z - pr.vz / sp * trail, pr.x, pr.y, pr.z, pr.radius * 1.5, pr.color, 0.7);
      r.fx.particle(pr.x, pr.y, pr.z, pr.radius * (3.4 + Math.sin(App.time * 22 + i) * 0.5), pr.color, 0.95, true);
      r.fx.particle(pr.x, pr.y, pr.z, pr.radius * 6.5, pr.color, 0.18, true);
    }

    // 粒子
    for (let i = 0; i < G.particles.length; i++) {
      const pt = G.particles[i];
      const t = 1 - pt.life / pt.maxLife;
      const sz = lerp(pt.size, pt.sizeEnd, t);
      let a = pt.alpha * Math.min(1, pt.life / (pt.maxLife * 0.32));
      if (pt.additive === false) a *= 0.85;
      r.fx.particle(pt.x, pt.y, pt.z, Math.max(0.005, sz), pt.color, clamp(a, 0, 1), pt.additive);
    }

    // 玩家曳光
    for (let i = 0; i < G.tracers.length; i++) {
      const tr = G.tracers[i];
      const a = (tr.life / tr.maxLife) * tr.alpha;
      r.fx.tracer(tr.x1, tr.y1, tr.z1, tr.x2, tr.y2, tr.z2, tr.width * (0.5 + tr.life / tr.maxLife * 0.5), tr.color, a);
    }

    // 敌人血条
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e.alive || e.spawnT > 0.35) continue;
      const dx = e.pos.x - cam.pos[0], dz = e.pos.z - cam.pos[2];
      const dist = Math.hypot(dx, dz);
      if (dist > 34) continue;
      if (!(e.hp < e.maxHp || e.cfg.boss || e.hitFlash > 0.05)) continue;
      const top = e.y + e.cfg.scale * 2.08 + 0.34;
      const ratio = clamp(e.hp / e.maxHp, 0, 1);
      const fc = ratio > 0.5 ? [0.35, 0.9, 0.5] : ratio > 0.25 ? [1.0, 0.75, 0.25] : [1.0, 0.32, 0.28];
      r.fx.bar(e.pos.x, top, e.pos.z, e.cfg.boss ? 1.7 : 0.92, e.cfg.boss ? 0.1 : 0.07, ratio, e.cfg.boss ? [1.0, 0.35, 0.7] : fc, [0.04, 0.05, 0.08], 0.9);
    }

    // 天气
    if (App.phase === 'playing' || App.phase === 'paused') scene.weather.update(App.phase === 'paused' ? 0 : dt, cam.pos, r.fx);
    else scene.weather.update(dt * 0.5, cam.pos, r.fx);

    r.drawFX();

    // 第一人称武器
    const showWeapon = (App.phase === 'playing' || App.phase === 'paused') && !G.dead && !(w.scope && G.adsAmt > 0.5);
    if (showWeapon) {
      const mesh = App.viewModels[w.id];
      if (mesh) r.drawWeapon(mesh, weaponMatrix(), scene.env, [1.12, 1.12, 1.17]);
    }
  }

  /* ============================================================
   *  主循环
   * ============================================================ */
  function frame(now) {
    if (!App.renderer) return;
    let dt = (now - App.last) / 1000;
    App.last = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.05);
    App.time += dt;
    try {
      if (App.phase === 'menu') {
        App.previewAngle += dt * 0.045;
        dom.menuFx.classList.remove('hidden');
        MenuFx.draw(dt);
        renderMenu(dt);
      } else {
        dom.menuFx.classList.add('hidden');
        if (App.phase === 'playing') {
          updateGame(dt);
        }
        renderGame(dt);
        if (App.phase === 'playing' || App.phase === 'paused') updateHUD(dt);
        else if (App.phase === 'victory' || App.phase === 'defeat') updateHUD(dt);
      }
    } catch (err) {
      handleRuntimeError(err);
    }
  }
  function loop(now) {
    global.requestAnimationFrame(loop);
    frame(now);
  }

  let lastRuntimeError = '';
  function handleRuntimeError(err) {
    const msg = String(err && err.stack || err);
    if (msg === lastRuntimeError) return;
    lastRuntimeError = msg;
    if (global.console && global.console.error) global.console.error('[暗域突击] 运行时错误:', err);
    if (dom.testReport) {
      dom.testReport.classList.remove('hidden');
      dom.testReport.textContent = 'RUNTIME ERROR\n' + msg;
      dom.testReport.dataset.result = 'fail';
    }
  }

  /* ============================================================
   *  输入事件
   * ============================================================ */
  function clearInputKeys() {
    input.keys = {}; input.fireHeld = false; input.adsHeld = false; input.firePressed = false; input.pressed.clear();
  }

  function bindEvents() {
    global.addEventListener('resize', function () {
      if (App.renderer) App.renderer.resize();
      if (MenuFx.ready) MenuFx.resize();
    });

    global.addEventListener('keydown', function (e) {
      const code = e.code;
      const isForm = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
      if (isForm) return;
      if (code === 'Space' || code === 'Tab' || code.indexOf('Arrow') === 0) {
        if (App.phase !== 'menu') e.preventDefault();
      }
      if (code === 'KeyM' && !e.repeat) { toggleMute(); return; }
      if (App.phase === 'menu') {
        if (code === 'Enter' && !e.repeat) { e.preventDefault(); startGame(App.selected); }
        return;
      }
      if (App.phase === 'paused') {
        if (code === 'Escape' && !e.repeat) { e.preventDefault(); resumeGame(); }
        return;
      }
      if (App.phase !== 'playing') return;
      if (e.repeat) return;
      input.keys[code] = true;
      input.pressed.add(code);
      if (code === 'KeyR') startReload();
      else if (code === 'Digit1') selectWeapon(0);
      else if (code === 'Digit2') selectWeapon(1);
      else if (code === 'Digit3') selectWeapon(2);
      else if (code === 'KeyQ') cycleWeapon(1);
    });

    global.addEventListener('keyup', function (e) {
      input.keys[e.code] = false;
    });

    document.addEventListener('mousemove', function (e) {
      if (App.phase !== 'playing' || !G || G.dead) return;
      if (!App.testMode && document.pointerLockElement !== App.canvas) return;
      const mx = e.movementX || 0, my = e.movementY || 0;
      if (Math.abs(mx) > 400 || Math.abs(my) > 400) return; // 忽略异常跳变
      const sens = SENS * (G.adsAmt > 0.5 ? 0.62 : 1);
      G.player.yaw -= mx * sens;
      G.player.pitch = clamp(G.player.pitch - my * sens, -1.45, 1.45);
    });

    document.addEventListener('mousedown', function (e) {
      if (App.phase !== 'playing') return;
      if (!App.testMode && document.pointerLockElement !== App.canvas) {
        if (e.target === App.canvas) requestLock();
        return;
      }
      if (e.button === 0) { input.fireHeld = true; input.firePressed = true; }
      else if (e.button === 2) { input.adsHeld = true; }
    });

    document.addEventListener('mouseup', function (e) {
      if (e.button === 0) input.fireHeld = false;
      else if (e.button === 2) input.adsHeld = false;
    });

    document.addEventListener('contextmenu', function (e) {
      if (e.target === App.canvas || (App.phase === 'playing')) e.preventDefault();
    });

    document.addEventListener('wheel', function (e) {
      if (App.phase === 'playing' && G && (App.testMode || document.pointerLockElement === App.canvas)) {
        e.preventDefault();
        cycleWeapon(e.deltaY > 0 ? 1 : -1);
      }
    }, { passive: false });

    document.addEventListener('pointerlockchange', function () {
      const locked = document.pointerLockElement === App.canvas;
      App.locked = locked;
      if (locked) {
        App.hadLock = true;
      } else if (App.phase === 'playing' && App.hadLock && !App.testMode) {
        pauseGame();
      }
    });

    document.addEventListener('pointerlockerror', function () {
      // 浏览器可能因为刚按过 Esc 而暂时拒绝锁定；回到暂停界面，玩家可再次点击继续
      if (App.phase === 'playing' && !App.testMode) {
        setTimeout(function () {
          if (App.phase === 'playing' && !document.pointerLockElement) pauseGame();
        }, 220);
      }
    });

    global.addEventListener('blur', function () {
      if (App.phase === 'playing' && !App.testMode) {
        clearInputKeys();
        pauseGame();
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && App.phase === 'playing' && !App.testMode) {
        clearInputKeys();
        pauseGame();
      }
    });

    dom.startBtn.addEventListener('click', function () { startGame(App.selected); });
    dom.muteBtn.addEventListener('click', toggleMute);
    dom.modalActions.addEventListener('click', onModalClick);
    dom.overlay.addEventListener('mousedown', function (e) {
      if (e.target === dom.overlay) { /* 点击遮罩不关闭，避免误触 */ }
    });
  }

  /* ============================================================
   *  自检
   * ============================================================ */
  function runSelfTest() {
    const errors = [], lines = [];
    try {
      MAPS.forEach(function (m) {
        MD.validateMap(m).forEach(function (e) { errors.push(e); });
        if (m.name.trim() === '') errors.push(m.id + ': 缺少名称');
        const counts = splitWaves(m.enemyCount, m.waveCount);
        const sum = counts.reduce(function (a, b) { return a + b; }, 0);
        if (sum !== m.enemyCount) errors.push(m.id + ': 波次总数 ' + sum + ' != ' + m.enemyCount);
        if (counts.length !== m.waveCount) errors.push(m.id + ': 波次数不匹配');
        if (m.enemyCount < 1) errors.push(m.id + ': 敌人数量为 0');
        if (m.boss && !ENEMY_TYPES.boss) errors.push(m.id + ': 首领配置缺失');
        for (const k in m.mix) {
          if (!ENEMY_TYPES[k] || ENEMY_TYPES[k].boss) errors.push(m.id + ': 无效敌人类型 ' + k);
        }
        const cc = connectivityCheck(m);
        if (cc.reached !== cc.total) errors.push(m.id + ': 有 ' + (cc.total - cc.reached) + ' 个可行走格子不可达');
        const pass = buildPassability(m);
        // 从每个敌人出生格到玩家出生格都能找到路
        const walk = MD.walkableCells(m, false);
        const goal = { x: m.start[0], z: m.start[1] };
        let noPath = 0;
        for (let i = 0; i < walk.length; i++) {
          if (walk[i].x === goal.x && walk[i].z === goal.z) continue;
          if (!findPath(walk[i], goal, pass.passable, pass.cost).length) noPath++;
        }
        if (noPath > 0) errors.push(m.id + ': ' + noPath + ' 个可站立格无法寻路到出生点');
        const far = walk.filter(function (c) {
          const w = MD.cellToWorld(c.x, c.z), ws = MD.cellToWorld(m.start[0], m.start[1]);
          return Math.hypot(w.x - ws.x, w.z - ws.z) >= 12 && !(c.x === m.start[0] && c.z === m.start[1]);
        });
        if (far.length < 4) errors.push(m.id + ': 远距离出生格不足 (' + far.length + ')');
        if (m.grid[m.start[1]][m.start[0]] !== '.') errors.push(m.id + ': 出生点符号不是空地');
        lines.push(m.id + ' cells=' + cc.total + ' farCells=' + far.length + ' waves=' + counts.join('+') + ' enemies=' + m.enemyCount);
      });

      // 构建每张地图场景
      for (let i = 0; i < MAPS.length; i++) {
        const map = MAPS[i];
        try {
          const scene = ensureScene(i);
          if (!scene.mesh || scene.mesh.count < 300) errors.push('场景 ' + map.id + ': 网格异常');
          if (!scene.solids || scene.solids.length < 10) errors.push('场景 ' + map.id + ': 碰撞体异常');
          if (!scene.weather) errors.push('场景 ' + map.id + ': 天气缺失');
          lines.push('scene ' + map.id + ': tris=' + Math.round(scene.mesh.count / 3) + ' verts=' + scene.mesh.verts + ' solids=' + scene.solids.length + ' weather=' + scene.weather.type);
        } catch (e) {
          errors.push('场景 ' + map.id + ' 构建失败: ' + (e && e.message ? e.message : e));
        }
      }
      ensureScene(0);
      App.scene.weather = new E.Weather(App.scene.env);

      // 武器与敌人配置
      WEAPONS.forEach(function (w) {
        if (!w.id || !w.name || !(w.mag > 0) || !(w.damage > 0) || !(w.reserve > 0)) errors.push('武器配置异常: ' + w.id);
        if (!App.viewModels[w.id]) errors.push('武器模型缺失: ' + w.id);
      });
      Object.keys(ENEMY_TYPES).forEach(function (k) {
        if (!App.enemyMeshes[k]) errors.push('敌人模型缺失: ' + k);
        if (!(ENEMY_TYPES[k].hp > 0) || !(ENEMY_TYPES[k].speed > 0)) errors.push('敌人配置异常: ' + k);
      });
      ['health', 'armor', 'ammo'].forEach(function (k) { if (!App.pickupMeshes[k]) errors.push('拾取物模型缺失: ' + k); });
      lines.unshift('maps=' + MAPS.length + ' weapons=' + WEAPONS.length + ' enemyTypes=' + Object.keys(ENEMY_TYPES).length);
    } catch (e) {
      errors.push('自检异常: ' + (e && e.stack ? e.stack : e));
    }
    const report = (errors.length ? 'FAIL' : 'PASS') + '\n' + errors.join('\n') + (errors.length ? '\n---\n' : '\n') + lines.join('\n');
    if (dom.testReport) {
      dom.testReport.textContent = report;
      dom.testReport.dataset.result = errors.length ? 'fail' : 'pass';
    }
    if (global.console) {
      if (errors.length) global.console.error('[自检] ' + report); else global.console.log('[自检] ' + report);
    }
    return { pass: errors.length === 0, errors: errors, lines: lines };
  }

  /* ============================================================
   *  自动化战斗测试（?autotest=地图序号&god=1）
   *  在无头浏览器中模拟一个“自瞄 + 开火”的玩家，快速跑完整张地图，
   *  用来验证刷怪、AI 寻路、射击、波次与胜负流程。正常游戏不会启用。
   * ============================================================ */
  function botThink() {
    if (!G || App.phase !== 'playing') return;
    const p = G.player;
    let best = null, bestD = Infinity;
    const cam = getCamera();
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e.alive || e.spawnT > 0.15) continue;
      const dx = e.pos.x - cam.pos[0], dz = e.pos.z - cam.pos[2];
      const d = dx * dx + dz * dz;
      if (d >= bestD) continue;
      const tx = e.pos.x, ty = e.y + 1.68 * e.cfg.scale, tz = e.pos.z;
      if (!lineOfSight(cam.pos[0], cam.pos[1], cam.pos[2], tx, ty, tz)) continue;
      best = e; bestD = d;
    }
    if (!best) {
      input.fireHeld = false; input.firePressed = false;
      return;
    }
    const tx = best.pos.x, ty = best.y + 1.68 * best.cfg.scale, tz = best.pos.z;
    const dx = tx - cam.pos[0], dy = ty - cam.pos[1], dz = tz - cam.pos[2];
    p.yaw = Math.atan2(-dx, -dz);
    p.pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)) - p.recoilPitch, -1.45, 1.45);
    input.fireHeld = true;
    input.firePressed = true;
  }

  function runCombatAutotest(mapIndex, seconds, godMode) {
    const report = { map: mapIndex, mapName: MAPS[mapIndex] ? MAPS[mapIndex].name : '?', result: 'timeout', steps: 0 };
    try {
      startGame(mapIndex);
      const dt = 1 / 60;
      const maxSteps = Math.min(60 * 600, Math.round((seconds || 90) * 60));
      botThink();
      const t0 = performance.now();
      for (let i = 0; i < maxSteps; i++) {
        if (App.phase !== 'playing') break;
        report.steps = i + 1;
        if (godMode) {
          G.player.health = G.player.maxHealth;
          G.player.armor = G.player.maxArmor;
          G.hazardTick = 0;
        }
        botThink();
        updateGame(dt);
      }
      report.wallMs = Math.round(performance.now() - t0);
      report.result = App.phase;
      report.gameTime = Number(G.time.toFixed(1));
      report.wave = G.waveIndex + 1 + '/' + G.waveCount;
      report.kills = G.kills + '/' + G.totalEnemies;
      report.killedTotal = G.killedTotal;
      report.spawnedTotal = G.spawnedTotal;
      report.aliveEnemies = G.enemies.filter(function (e) { return e.alive; }).length;
      report.queue = G.spawnQueue.length;
      report.shots = G.shots;
      report.hits = G.hits;
      report.accuracy = G.shots ? Number((G.hits / G.shots).toFixed(3)) : 0;
      report.health = Math.ceil(G.player.health);
      report.armor = Math.ceil(G.player.armor);
      report.clip = G.weapons[G.current].clip;
      report.reserve = G.weapons[G.current].reserve;
      report.score = G.score;
      report.dbgShots = G.dbgShots;
      report.runtimeError = lastRuntimeError || null;
      if (App.phase === 'playing') {
        report.enemyPositions = G.enemies.filter(function (e) { return e.alive; }).map(function (e) {
          return { type: e.type, x: Number(e.pos.x.toFixed(1)), z: Number(e.pos.z.toFixed(1)), hp: Math.round(e.hp), spawnT: Number(e.spawnT.toFixed(1)) };
        });
      }
    } catch (e) {
      report.result = 'error';
      report.error = String(e && e.stack ? e.stack : e);
    }
    report.pass = report.result === 'victory' || (godMode && report.result === 'victory');
    if (dom.testReport) {
      dom.testReport.textContent = JSON.stringify(report);
      dom.testReport.dataset.result = report.pass ? 'pass' : 'fail';
    }
    return report;
  }

  /** 用合成的键盘/鼠标事件验证真实输入处理、跳跃、切枪、换弹、开镜、拾取、暂停与返回菜单 */
  function runInputSelfTest() {
    const R = { pass: false };
    try {
      const key = function (type, code) {
        global.dispatchEvent(new KeyboardEvent(type, { code: code, bubbles: true, cancelable: true }));
      };
      const mouse = function (type, button) {
        document.dispatchEvent(new MouseEvent(type, { button: button, bubbles: true, cancelable: true }));
      };
      startGame(0);
      G.startDelay = 99999; // 输入测试期间不刷怪
      const step = function (n) {
        for (let i = 0; i < n; i++) {
          if (App.phase !== 'playing') break;
          updateGame(1 / 60);
          if (G) updateHUD(1 / 60);
        }
      };

      // 1. WASD 移动
      const z0 = G.player.pos.z;
      key('keydown', 'KeyW'); step(45); key('keyup', 'KeyW');
      R.moveForward = Number((z0 - G.player.pos.z).toFixed(2));

      // 2. 跳跃（按一次只跳一次）
      key('keydown', 'Space');
      let maxY = 0;
      for (let i = 0; i < 75; i++) { step(1); maxY = Math.max(maxY, G.player.pos.y); }
      key('keyup', 'Space');
      R.jumpHeight = Number(maxY.toFixed(2));
      R.landedY = Number(G.player.pos.y.toFixed(2));

      // 3. 蹲伏
      key('keydown', 'KeyC'); step(30);
      R.crouchEye = Number(G.player.eyeCur.toFixed(2));
      key('keyup', 'KeyC'); step(25);
      R.standEye = Number(G.player.eyeCur.toFixed(2));

      // 4. 切换武器
      key('keydown', 'Digit2'); key('keyup', 'Digit2'); step(3); R.weaponAfter2 = G.current;
      key('keydown', 'Digit3'); key('keyup', 'Digit3'); step(3); R.weaponAfter3 = G.current;
      key('keydown', 'KeyQ'); key('keyup', 'KeyQ'); step(3); R.weaponAfterQ = G.current;

      // 5. 换弹（回到步枪）
      key('keydown', 'Digit1'); key('keyup', 'Digit1'); step(25);
      G.weapons[0].clip = 4;
      key('keydown', 'KeyR'); key('keyup', 'KeyR'); step(130);
      R.reloadClip = G.weapons[0].clip;
      R.reloadReserve = G.weapons[0].reserve;
      R.reloadDone = !G.weapons[0].reloading;

      // 6. 自动步枪连续射击
      const shots0 = G.shots;
      mouse('mousedown', 0); step(20); mouse('mouseup', 0);
      R.rifleShots = G.shots - shots0;
      R.clipAfterFire = G.weapons[0].clip;

      // 7. 狙击枪开镜
      key('keydown', 'Digit3'); key('keyup', 'Digit3'); step(25);
      mouse('mousedown', 2); step(35);
      R.ads = Number(G.adsAmt.toFixed(2));
      R.scopeVisible = !dom.scope.classList.contains('hidden');
      mouse('mouseup', 2); step(30);
      R.adsAfter = Number(G.adsAmt.toFixed(2));
      R.scopeHidden = dom.scope.classList.contains('hidden');

      // 8. 单发武器：按住不连发，松开再点才再次开火
      const sh0 = G.shots;
      mouse('mousedown', 0); step(72);
      R.sniperHoldShots = G.shots - sh0;
      mouse('mouseup', 0); step(20);
      mouse('mousedown', 0); step(3); mouse('mouseup', 0);
      R.sniperReclickShots = G.shots - sh0;

      // 9. 拾取物
      key('keydown', 'Digit1'); key('keyup', 'Digit1'); step(10);
      G.player.health = 40;
      G.pickups.push({ id: 'test-h', type: 'health', x: G.player.pos.x, z: G.player.pos.z, active: true, respawnT: 0, temp: true, life: 20, rot: 0, phase: 0 });
      step(2);
      R.healthAfterPickup = G.player.health;
      G.player.armor = 10;
      G.pickups.push({ id: 'test-a', type: 'armor', x: G.player.pos.x, z: G.player.pos.z, active: true, respawnT: 0, temp: true, life: 20, rot: 0, phase: 0 });
      step(2);
      R.armorAfterPickup = G.player.armor;

      // 10. 暂停 / 继续 / 返回菜单
      pauseGame();
      R.paused = App.phase === 'paused' && !dom.overlay.classList.contains('hidden');
      resumeGame();
      R.resumed = App.phase === 'playing' && dom.overlay.classList.contains('hidden');
      returnToMenu();
      R.backToMenu = App.phase === 'menu' && !dom.menu.classList.contains('hidden');
      R.runtimeError = lastRuntimeError || null;

      R.pass = R.moveForward > 1.2 && R.jumpHeight > 0.7 && Math.abs(R.landedY) < 0.05 &&
        R.crouchEye < 1.2 && R.standEye > 1.6 &&
        R.weaponAfter2 === 1 && R.weaponAfter3 === 2 && R.weaponAfterQ === 0 &&
        R.reloadClip === 30 && R.reloadReserve === 124 && R.reloadDone &&
        R.rifleShots >= 3 && R.clipAfterFire < 30 &&
        R.ads > 0.85 && R.scopeVisible && R.adsAfter < 0.1 && R.scopeHidden &&
        R.sniperHoldShots === 1 && R.sniperReclickShots === 2 &&
        R.healthAfterPickup === 80 && R.armorAfterPickup === 60 &&
        R.paused && R.resumed && R.backToMenu && !R.runtimeError;
    } catch (e) {
      R.error = String(e && e.stack ? e.stack : e);
      R.pass = false;
    }
    if (dom.testReport) {
      dom.testReport.textContent = JSON.stringify(R);
      dom.testReport.dataset.result = R.pass ? 'pass' : 'fail';
    }
    return R;
  }

  /* ============================================================
   *  初始化
   * ============================================================ */
  function showFatal(err) {
    const el = document.getElementById('fatal');
    if (!el) return;
    el.classList.remove('hidden');
    el.innerHTML = '<div class="fatal-card"><h2>无法启动游戏</h2><p>' + String(err && err.message ? err.message : err) + '</p><p class="fatal-tip">请使用支持 WebGL 的新版 Chrome / Edge / Firefox，并确认已开启硬件加速。</p></div>';
    App.phase = 'fatal';
  }

  function cacheDom() {
    dom.canvas = $('stage');
    dom.menuFx = $('menu-fx');
    dom.menu = $('menu');
    dom.mapGrid = $('map-grid');
    dom.mapProgress = $('map-progress');
    dom.briefingMap = $('briefing-map');
    dom.bTag = $('b-tag'); dom.bEn = $('b-en'); dom.bIndex = $('b-index');
    dom.bName = $('b-name'); dom.bDesc = $('b-desc'); dom.bDiff = $('b-diff');
    dom.bEnemies = $('b-enemies'); dom.bWaves = $('b-waves'); dom.bBest = $('b-best'); dom.bTip = $('b-tip');
    dom.startBtn = $('start-btn');
    dom.muteBtn = $('mute-btn');
    dom.hud = $('hud');
    dom.damageVignette = $('damage-vignette');
    dom.hudMapName = $('hud-map-name');
    dom.hudWave = $('hud-wave');
    dom.hudLeft = $('hud-left');
    dom.hudObjective = $('hud-objective');
    dom.bossBar = $('boss-bar'); dom.bossFill = $('boss-fill');
    dom.waveBanner = $('wave-banner'); dom.bannerTitle = $('banner-title'); dom.bannerSub = $('banner-sub');
    dom.hudScore = $('hud-score'); dom.hudTime = $('hud-time');
    dom.minimap = $('minimap');
    dom.healthNum = $('health-num'); dom.healthFill = $('health-fill');
    dom.armorNum = $('armor-num'); dom.armorFill = $('armor-fill');
    dom.crosshair = $('crosshair'); dom.hitmarker = $('hitmarker');
    dom.reloadBar = $('reload-bar'); dom.reloadFill = $('reload-fill');
    dom.killFeed = $('kill-feed');
    dom.weaponSlots = $('weapon-slots'); dom.weaponName = $('weapon-name');
    dom.ammoClip = $('ammo-clip'); dom.ammoReserve = $('ammo-reserve');
    dom.toast = $('toast'); dom.hudHint = $('hud-hint');
    dom.scope = $('scope');
    dom.overlay = $('overlay');
    dom.modalKicker = $('modal-kicker'); dom.modalTitle = $('modal-title'); dom.modalSub = $('modal-sub');
    dom.modalStats = $('modal-stats'); dom.modalTip = $('modal-tip'); dom.modalActions = $('modal-actions');
    dom.testReport = $('test-report');
  }

  function init() {
    cacheDom();
    App.params = new URLSearchParams(global.location.search);
    App.testMode = App.params.has('test') || App.params.has('autotest') || App.params.has('inputtest');
    App.selftest = App.params.has('selftest');
    loadSave();
    dom.canvas = $('stage');
    App.canvas = dom.canvas;

    App.renderer = new E.Renderer(dom.canvas);
    App.audio = new global.SoundFX();
    App.audio.muted = !!App.save.muted;

    // 模型
    Object.keys(ENEMY_TYPES).forEach(function (k) { App.enemyMeshes[k] = buildEnemyMesh(k); });
    App.viewModels = App.renderer.createViewModelMeshes();
    ['health', 'armor', 'ammo'].forEach(function (k) { App.pickupMeshes[k] = buildPickupMesh(k); });

    buildCards();
    bindEvents();
    MenuFx.init();
    App.last = performance.now();
    // 初始场景（同时作为菜单实时背景）
    ensureScene(0);
    refreshMenuUI();
    App.phase = 'menu';

    // 调试 / 自动化测试接口
    global.__ANYU__ = {
      App: App, MAPS: MAPS, WEAPONS: WEAPONS, ENEMY_TYPES: ENEMY_TYPES,
      startGame: startGame, pauseGame: pauseGame, resumeGame: resumeGame, returnToMenu: returnToMenu,
      finishGame: finishGame, selectMap: selectMap, runSelfTest: runSelfTest,
      hurtPlayer: function (d) { hurtPlayer(d, {}); },
      victory: function () { finishGame('victory'); },
      defeat: function () { finishGame('defeat'); },
      botThink: botThink, runCombatAutotest: runCombatAutotest,
      runInputSelfTest: runInputSelfTest,
      getGame: function () { return G; },
      input: function () { return input; },
      dropPickup: function (type, x, z) {
        if (!G) return;
        G.pickups.push({ id: 'dbg' + Date.now(), type: type, x: x, z: z, active: true, respawnTemp: 0, temp: false, life: Infinity, rot: 0, phase: 0, respawnT: 0 });
      }
    };

    if (App.params.has('sim')) {
      // 自动化测试模式：无头浏览器中 rAF 可能被节流，用定时器驱动固定步长模拟
      setInterval(function () { frame(performance.now()); }, 16);
    } else {
      global.requestAnimationFrame(loop);
    }

    if (App.selftest) {
      const result = runSelfTest();
      global.__ANYU__.selftestResult = result;
    }

    if (App.params.has('autostart')) {
      const idx = clamp(parseInt(App.params.get('autostart'), 10) || 0, 0, MAPS.length - 1);
      const scenario = App.params.get('scenario');
      setTimeout(function () {
        startGame(idx);
        if (scenario === 'victory') setTimeout(function () { global.__ANYU__.victory(); }, 700);
        else if (scenario === 'defeat') setTimeout(function () { global.__ANYU__.defeat(); }, 700);
        else if (scenario === 'pause') setTimeout(function () { pauseGame(); }, 900);
        else if (scenario === 'ads') { selectWeapon(2); input.adsHeld = true; }
        else if (scenario === 'shotgun') { selectWeapon(1); input.adsHeld = true; }
        else if (scenario === 'sniper') { selectWeapon(2); }
      }, 120);
    }
    if (App.params.has('autotest')) {
      const idx = clamp(parseInt(App.params.get('autotest'), 10) || 0, 0, MAPS.length - 1);
      const secs = clamp(parseFloat(App.params.get('atseconds')) || 90, 5, 600);
      const god = App.params.has('god');
      setTimeout(function () {
        global.__ANYU__.autotestReport = runCombatAutotest(idx, secs, god);
      }, 250);
    }
    if (App.params.has('inputtest')) {
      setTimeout(function () {
        global.__ANYU__.inputTestResult = runInputSelfTest();
      }, 250);
    }
    if (App.params.has('debug')) {
      setTimeout(function () {
        try {
          const mesh = App.scene && App.scene.mesh;
          const info = {
            phase: App.phase, appTime: Number(App.time.toFixed(2)), gTime: G ? Number(G.time.toFixed(2)) : null,
            runtimeError: lastRuntimeError || null,
            waveIndex: G ? G.waveIndex : null, enemies: G ? G.enemies.length : null,
            map: App.scene ? App.scene.mapId : null, meshCount: mesh ? mesh.count : null,
            glError: App.renderer.gl.getError(),
            layout: (function () {
              const kg = document.querySelector('.key-guide');
              const br = document.querySelector('.briefing');
              const kr = kg ? kg.getBoundingClientRect() : null, rr = br ? br.getBoundingClientRect() : null;
              return {
                inner: [global.innerWidth, global.innerHeight], dpr: global.devicePixelRatio,
                kgDisplay: kg ? getComputedStyle(kg).display : null,
                kgRect: kr ? [Math.round(kr.left), Math.round(kr.top), Math.round(kr.width), Math.round(kr.height)] : null,
                brRect: rr ? [Math.round(rr.left), Math.round(rr.top), Math.round(rr.width), Math.round(rr.height)] : null
              };
            })(),
            camPos: G ? getCamera().pos : null, camForward: G ? getCamera().forward : null,
            camPosStr: G ? getCamera().pos.map(function (v) { return String(v); }) : null,
            camStr: G ? (function () {
              const pp = G.player, ww = WEAPONS[G.current];
              return {
                posX: String(pp.pos.x), posY: String(pp.pos.y), posZ: String(pp.pos.z), yy: String(pp.yaw),
                eye: String(pp.eyeCur), bobP: String(pp.bobPhase), bobA: String(pp.bobAmt),
                shake: String(G.shake), land: String(G.landDip), ads: String(G.adsAmt)
              };
            })() : null,
            player: G ? { pos: G.player.pos, yaw: G.player.yaw, pitch: G.player.pitch, bobPhase: G.player.bobPhase, eyeCur: G.player.eyeCur, vy: G.player.vy, ads: G.adsAmt, shake: G.shake, bobAmt: G.player.bobAmt, landDip: G.landDip, grounded: G.player.grounded } : null,
            view: Array.from(App.renderer.view).map(function (v) { return Number(v.toFixed(3)); }),
            proj: Array.from(App.renderer.proj).map(function (v) { return Number(v.toFixed(3)); })
          };
          dom.testReport.classList.remove('hidden');
          dom.testReport.textContent = JSON.stringify(info);
        } catch (e) {
          dom.testReport.textContent = 'debug error ' + e;
          dom.testReport.classList.remove('hidden');
        }
      }, 2500);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      try { init(); } catch (e) { showFatal(e); }
    });
  } else {
    try { init(); } catch (e) { showFatal(e); }
  }
})(window);
