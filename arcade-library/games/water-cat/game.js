/*
 * 方块猫 · 水球大作战 —— 界面、渲染、交互与音效
 * 依赖 game-core.js 暴露的 window.CatCore
 */
(function () {
  'use strict';

  const Core = window.CatCore;
  const canvas = document.getElementById('game');
  const overlay = document.getElementById('overlay');

  function showFatal(message) {
    if (!overlay) return;
    overlay.hidden = false;
    overlay.className = 'overlay mode-menu';
    overlay.innerHTML =
      '<div class="panel"><div class="panel-kicker">加载失败</div><h2>游戏没能启动</h2>' +
      '<p class="panel-lead">' + message + '</p></div>';
  }

  if (!Core || !canvas || !overlay) {
    showFatal('缺少游戏核心脚本或页面元素，请确认 game-core.js 与 index.html 在同一个文件夹中，然后刷新页面。');
    return;
  }

  const ctx = canvas.getContext ? canvas.getContext('2d') : null;
  if (!ctx) {
    showFatal('当前浏览器不支持 Canvas 2D，请换用新版 Chrome、Edge、Firefox 或 Safari。');
    return;
  }

  /* ---------- 页面元素 ---------- */

  const playfield = document.getElementById('playfield');
  const banner = document.getElementById('banner');
  const hudLevel = document.getElementById('hudLevel');
  const hudLevelName = document.getElementById('hudLevelName');
  const hudCoins = document.getElementById('hudCoins');
  const coinsGroup = document.getElementById('coinsGroup');
  const coinMeterFill = document.getElementById('coinMeterFill');
  const coinMeter = document.getElementById('coinMeter');
  const soundBtn = document.getElementById('soundBtn');
  const pauseBtn = document.getElementById('pauseBtn');
  const touchLeft = document.getElementById('touchLeft');
  const touchRight = document.getElementById('touchRight');

  /* ---------- 常量 ---------- */

  const W = Core.WORLD.W;
  const H = Core.WORLD.H;
  const FLOOR_Y = Core.WORLD.FLOOR_Y;
  const LEVELS = Core.LEVELS;
  const TAU = Math.PI * 2;
  const STORE_SOUND = 'catwater.sound.v1';
  const STORE_SKINS = 'catwater.skins.v1';
  const REDUCED_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const INTRO_TIME = 2.8;
  const VICTORY_AUTO_TIME = 3.4;
  const FAILURE_AUTO_TIME = 3.0;

  const THEMES = [
    { skyTop: '#b9e3ff', skyBottom: '#eefaff', sun: '#ffe6a1', hillFar: '#b7dfcb', hillNear: '#93d3ad', grassTop: '#8ed198', grassBottom: '#68b67a', path: '#f7ead2', pathEdge: '#e0c8a3' },
    { skyTop: '#c8f3ea', skyBottom: '#f5fdfa', sun: '#fff0b5', hillFar: '#a9e0cf', hillNear: '#86d0ba', grassTop: '#84cfa4', grassBottom: '#5eb184', path: '#f5ecd8', pathEdge: '#dcc9a9' },
    { skyTop: '#ffdac9', skyBottom: '#fff4ec', sun: '#fff1c9', hillFar: '#f3cbb9', hillNear: '#e8b49f', grassTop: '#a5d2a1', grassBottom: '#79b27d', path: '#fff1de', pathEdge: '#e8cfb4' },
    { skyTop: '#a9dcff', skyBottom: '#e7f6ff', sun: '#ffe9a8', hillFar: '#a8d4e7', hillNear: '#86c4dc', grassTop: '#8ed2b4', grassBottom: '#63ad91', path: '#f8efdc', pathEdge: '#dfd0b7' },
    { skyTop: '#d0eeff', skyBottom: '#fffbe7', sun: '#ffdf7d', hillFar: '#cfe6b5', hillNear: '#b3d699', grassTop: '#a8d690', grassBottom: '#7eb46e', path: '#fff2d1', pathEdge: '#e9d4a9' },
    { skyTop: '#a9e4f5', skyBottom: '#eafcff', sun: '#fff0b8', hillFar: '#9fd6da', hillNear: '#7dc4cb', grassTop: '#8dd0b0', grassBottom: '#62ad8f', path: '#f2eddc', pathEdge: '#d3cbb9' },
    { skyTop: '#ffcfc8', skyBottom: '#fff2ef', sun: '#ffe9b0', hillFar: '#f0c8c0', hillNear: '#e5aba2', grassTop: '#a6d3ac', grassBottom: '#7ab28a', path: '#fff0e0', pathEdge: '#e7cab8' },
    { skyTop: '#cdd9ee', skyBottom: '#f1f6fc', sun: '#ffecc0', hillFar: '#c2d1e0', hillNear: '#aabfd3', grassTop: '#9acbb5', grassBottom: '#73a891', path: '#f2ecdf', pathEdge: '#d8cebd' },
    { skyTop: '#e0d5ff', skyBottom: '#f8f3ff', sun: '#ffe6b5', hillFar: '#d7c8ee', hillNear: '#c3b1e0', grassTop: '#a3d1b5', grassBottom: '#79ae93', path: '#faf0de', pathEdge: '#e2ceb9' },
    { skyTop: '#ffe1c2', skyBottom: '#fff8ee', sun: '#ffd978', hillFar: '#f2d1b8', hillNear: '#e6bda1', grassTop: '#a6d59b', grassBottom: '#7bb373', path: '#fff0d8', pathEdge: '#e6cba7' }
  ];

  // 水球颜色：从深海军蓝一路变浅到浅冰蓝
  const BALLOON_STOPS = [
    [0.00, [30, 58, 138]],
    [0.25, [37, 99, 235]],
    [0.50, [56, 189, 248]],
    [0.78, [125, 211, 252]],
    [1.00, [198, 238, 255]]
  ];

  const SPLASH_COLORS = [[125, 211, 252], [186, 230, 253], [255, 255, 255], [56, 189, 248]];
  const HIT_COLORS = [[125, 211, 252], [255, 255, 255], [255, 122, 145], [96, 165, 250]];
  const CONFETTI_COLORS = [[255, 122, 89], [255, 207, 92], [46, 127, 242], [47, 179, 122], [255, 179, 199], [255, 255, 255]];

  const CAT = {
    outline: '#5b3a2e',
    orange: '#f4ad68',
    stripe: '#da8644',
    cream: '#fff2dd',
    pink: '#f58a9b',
    cheek: 'rgba(255, 122, 145, 0.42)',
    earInner: '#ffb9c2',
    eye: '#3b2a24',
    mouth: '#6b4634'
  };

  const COIN_SVG =
    '<svg class="coin-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<circle cx="12" cy="12" r="10" fill="#ffcf4a" stroke="#c98b12" stroke-width="2"/>' +
    '<circle cx="12" cy="12" r="6.4" fill="#ffe28a" stroke="#d99a12" stroke-width="1.6"/>' +
    '<path d="M12 8.2l1.15 2.35 2.6.38-1.9 1.84.45 2.6L12 14.1l-2.3 1.27.45-2.6-1.9-1.84 2.6-.38z" fill="#d98a12"/>' +
    '</svg>';

  const DIZZY_CAT_SVG =
    '<svg viewBox="0 0 80 80" aria-hidden="true" focusable="false">' +
    '<path d="M16 30 12 9l19 11h18L68 9l-4 21v25a10 10 0 0 1-10 10H26a10 10 0 0 1-10-10z" fill="#f4ad68" stroke="#5b3a2e" stroke-width="4" stroke-linejoin="round"/>' +
    '<path d="M28 38l7 7M35 38l-7 7M45 38l7 7M52 38l-7 7" stroke="#3b2a24" stroke-width="3.2" stroke-linecap="round"/>' +
    '<path d="M40 52l-5 3 5 3 5-3z" fill="#f47f8f"/>' +
    '<path d="M34 63q6 5 12 0" fill="none" stroke="#5b3a2e" stroke-width="3" stroke-linecap="round"/>' +
    '<path d="M62 14c6 2 8 8 8 13-4-2-8-5-8-13z" fill="#9edcff" stroke="#5b8fb0" stroke-width="2" stroke-linejoin="round"/>' +
    '</svg>';

  const REWARDS = [
    { id: 'bow', name: '蝴蝶结', desc: '把可爱系在耳朵上', level: 1 },
    { id: 'strawhat', name: '草帽', desc: '田园风小农夫', level: 2 },
    { id: 'glasses', name: '圆框眼镜', desc: '斯文的小博士', level: 3 },
    { id: 'scarf', name: '红围巾', desc: '暖呼呼的冒险家', level: 4 },
    { id: 'headphones', name: '音乐耳机', desc: '自带出场 BGM', level: 5 },
    { id: 'star', name: '星星发卡', desc: '闪闪发光的小明星', level: 6 },
    { id: 'cape', name: '小披风', desc: '方块猫超级英雄', level: 7 },
    { id: 'crown', name: '小皇冠', desc: '水球雨的国王', level: 8 },
    { id: 'bunny', name: '兔耳头箍', desc: '蹦蹦跳跳最可爱', level: 9 },
    { id: 'halo', name: '彩虹光环', desc: '传说中的满级猫猫', level: 10 }
  ];

  const SKIN_ICONS = {
    none:
      '<path d="M11 15 9 5l9 6h12l9-6-2 10" fill="#f4ad68" stroke="#5b3a2e" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<rect x="7" y="12" width="34" height="28" rx="8" fill="#f4ad68" stroke="#5b3a2e" stroke-width="2.6"/>' +
      '<rect x="16" y="22" width="5" height="6" rx="1.6" fill="#3b2a24"/><rect x="27" y="22" width="5" height="6" rx="1.6" fill="#3b2a24"/>' +
      '<path d="M24 29l-3 2 3 2 3-2z" fill="#f47f8f"/><path d="M21 35q3 2.4 6 0" fill="none" stroke="#5b3a2e" stroke-width="2" stroke-linecap="round"/>',
    bow:
      '<path d="M22 24 9 15v18z" fill="#ff7d9c" stroke="#5b3a2e" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M26 24 39 15v18z" fill="#ff7d9c" stroke="#5b3a2e" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<rect x="19" y="18.5" width="10" height="11" rx="4" fill="#ffd0dc" stroke="#5b3a2e" stroke-width="2.6"/>',
    strawhat:
      '<ellipse cx="24" cy="32" rx="19" ry="6" fill="#f2ce7a" stroke="#5b3a2e" stroke-width="2.6"/>' +
      '<path d="M14 31 16 15h16l2 16z" fill="#f7d98c" stroke="#5b3a2e" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M15 26h18" stroke="#ff8d7a" stroke-width="4" stroke-linecap="round"/>',
    glasses:
      '<circle cx="16.5" cy="24" r="7.5" fill="rgba(191,230,255,.55)" stroke="#3b3a55" stroke-width="2.8"/>' +
      '<circle cx="31.5" cy="24" r="7.5" fill="rgba(191,230,255,.55)" stroke="#3b3a55" stroke-width="2.8"/>' +
      '<path d="M9 23 5 20M39 23l4-3" stroke="#3b3a55" stroke-width="2.8" stroke-linecap="round" fill="none"/>',
    scarf:
      '<path d="M9 21c8 5 22 5 30 0v8c-8 5-22 5-30 0z" fill="#e9585a" stroke="#5b3a2e" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M31 26c2 5 3 10 2 15l7 1c0-6-1-11-3-15z" fill="#e9585a" stroke="#5b3a2e" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M34 42v4M37 42l1 4" stroke="#5b3a2e" stroke-width="2" stroke-linecap="round"/>',
    headphones:
      '<path d="M11 27v-4a13 13 0 0 1 26 0v4" fill="none" stroke="#4f7fe8" stroke-width="5" stroke-linecap="round"/>' +
      '<rect x="7" y="24" width="9" height="15" rx="4.5" fill="#7aa2f7" stroke="#5b3a2e" stroke-width="2.6"/>' +
      '<rect x="32" y="24" width="9" height="15" rx="4.5" fill="#7aa2f7" stroke="#5b3a2e" stroke-width="2.6"/>',
    star:
      '<path d="M24 6l4.8 10 11 1.6-8 7.7 1.9 10.9L24 31l-9.7 5.2 1.9-10.9-8-7.7 11-1.6z" fill="#ffd24a" stroke="#5b3a2e" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<circle cx="37" cy="10" r="2.2" fill="#fff4b8"/>',
    cape:
      '<path d="M15 13c8 3 13 3 19 0 4 7 8 13 8 24-8-4-15-3-21 2-4-8-5-17-6-26z" fill="#e85d75" stroke="#5b3a2e" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M17 15c6 3 11 3 16 0" fill="none" stroke="#ffd0d8" stroke-width="2" stroke-linecap="round"/>',
    crown:
      '<path d="M10 34 7 15l10 8 7-12 7 12 10-8-3 19z" fill="#ffd24a" stroke="#5b3a2e" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<rect x="10" y="32" width="28" height="6" rx="3" fill="#ffbf3c" stroke="#5b3a2e" stroke-width="2.6"/>' +
      '<circle cx="24" cy="22" r="3" fill="#ff6f8d"/><circle cx="14" cy="24" r="2" fill="#7cc9ff"/><circle cx="34" cy="24" r="2" fill="#7cc9ff"/>',
    bunny:
      '<rect x="13" y="4" width="9" height="26" rx="4.5" fill="#fffaf2" stroke="#5b3a2e" stroke-width="2.6" transform="rotate(-8 17 17)"/>' +
      '<rect x="26" y="4" width="9" height="26" rx="4.5" fill="#fffaf2" stroke="#5b3a2e" stroke-width="2.6" transform="rotate(8 31 17)"/>' +
      '<rect x="16" y="8" width="3.5" height="16" rx="1.8" fill="#ffb9c2" transform="rotate(-8 17 17)"/>' +
      '<rect x="29" y="8" width="3.5" height="16" rx="1.8" fill="#ffb9c2" transform="rotate(8 31 17)"/>' +
      '<path d="M11 34c8-5 18-5 26 0" fill="none" stroke="#5b3a2e" stroke-width="2.6" stroke-linecap="round"/>',
    halo:
      '<ellipse cx="24" cy="20" rx="15" ry="5.5" fill="none" stroke="#ffcf4a" stroke-width="4.5"/>' +
      '<ellipse cx="24" cy="20" rx="19" ry="8" fill="none" stroke="#ffe9a3" stroke-width="1.8" opacity=".8"/>' +
      '<path d="M10 30c4-3 8-3 12 0M26 30c4-3 8-3 12 0" stroke="#ff9cb5" stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".7"/>'
  };

  const CLOUDS = [
    { x: 70, y: 86, s: 0.95, speed: 6, phase: 0.2 },
    { x: 360, y: 160, s: 0.62, speed: 4.5, phase: 1.4 },
    { x: 640, y: 70, s: 0.78, speed: 7, phase: 2.2 },
    { x: 885, y: 235, s: 0.58, speed: 4, phase: 0.8 },
    { x: 230, y: 305, s: 0.46, speed: 5, phase: 3.1 },
    { x: 740, y: 340, s: 0.52, speed: 5.5, phase: 4.0 }
  ];

  const FLOWERS = [
    { x: 58, y: 624, c: '#ff9b8a' }, { x: 150, y: 628, c: '#ffd166' }, { x: 246, y: 622, c: '#ffffff' },
    { x: 342, y: 627, c: '#ffb3c7' }, { x: 454, y: 623, c: '#ffd166' }, { x: 548, y: 628, c: '#ff9b8a' },
    { x: 648, y: 622, c: '#ffffff' }, { x: 742, y: 627, c: '#ffb3c7' }, { x: 836, y: 623, c: '#ffd166' },
    { x: 918, y: 627, c: '#ff9b8a' }
  ];

  const AMBIENT_BALLOONS = [
    { x: 130, r: 27, shade: 0.25, speed: 34, offset: 0, sway: 24, freq: 0.55, phase: 0.3 },
    { x: 330, r: 20, shade: 0.48, speed: 28, offset: 190, sway: 20, freq: 0.70, phase: 1.2 },
    { x: 670, r: 25, shade: 0.38, speed: 31, offset: 360, sway: 22, freq: 0.60, phase: 2.1 },
    { x: 845, r: 19, shade: 0.60, speed: 26, offset: 520, sway: 18, freq: 0.75, phase: 0.8 }
  ];

  /* ---------- 小工具 ---------- */

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function randomBetween(min, max) {
    return min + (max - min) * Math.random();
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function readStore(key) {
    try { return window.localStorage.getItem(key); } catch (err) { return null; }
  }

  function writeStore(key, value) {
    try { window.localStorage.setItem(key, value); } catch (err) { /* 忽略隐私模式或 file:// 下的存储限制 */ }
  }

  function retriggerClass(el, className) {
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
  }

  function hexToRgb(hex) {
    const value = parseInt(hex.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }

  function mixColor(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }

  function lighten(color, t) {
    return mixColor(color, [255, 255, 255], t);
  }

  function darken(color, t) {
    return mixColor(color, [0, 0, 0], t);
  }

  function rgba(color, alpha) {
    return 'rgba(' + color[0] + ',' + color[1] + ',' + color[2] + ',' + alpha + ')';
  }

  function rgb(color) {
    return 'rgb(' + color[0] + ',' + color[1] + ',' + color[2] + ')';
  }

  function shadeColor(t) {
    const s = clamp(t, 0, 1);
    for (let i = 1; i < BALLOON_STOPS.length; i += 1) {
      const a = BALLOON_STOPS[i - 1];
      const b = BALLOON_STOPS[i];
      if (s <= b[0]) {
        const local = (s - a[0]) / (b[0] - a[0]);
        return mixColor(a[1], b[1], local);
      }
    }
    return BALLOON_STOPS[BALLOON_STOPS.length - 1][1];
  }

  function skinIconSvg(id, extraClass) {
    const cls = 'skin-svg' + (extraClass ? ' ' + extraClass : '');
    return '<svg class="' + cls + '" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      (SKIN_ICONS[id] || SKIN_ICONS.none) + '</svg>';
  }

  /* ---------- 音效与存储 ---------- */

  let soundEnabled = readStore(STORE_SOUND) !== 'off';

  function loadSkins() {
    const fallback = { unlocked: [], equipped: 'none' };
    try {
      const raw = readStore(STORE_SKINS);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      const valid = new Set(REWARDS.map(function (r) { return r.id; }));
      const unlocked = Array.isArray(parsed.unlocked)
        ? parsed.unlocked.filter(function (id) { return valid.has(id); })
        : [];
      const unique = Array.from(new Set(unlocked));
      const equipped = parsed.equipped === 'none' || unique.indexOf(parsed.equipped) !== -1 ? parsed.equipped : 'none';
      return { unlocked: unique, equipped: equipped || 'none' };
    } catch (err) {
      return fallback;
    }
  }

  function saveSkins() {
    writeStore(STORE_SKINS, JSON.stringify(skinState));
  }

  let skinState = loadSkins();

  function skinIsUnlocked(id) {
    return id === 'none' || skinState.unlocked.indexOf(id) !== -1;
  }

  function selectSkin(id) {
    if (!skinIsUnlocked(id)) return false;
    skinState.equipped = id;
    saveSkins();
    return true;
  }

  function unlockReward(levelIndex) {
    const reward = REWARDS[levelIndex];
    if (!reward) return null;
    const valid = new Set(REWARDS.map(function (r) { return r.id; }));
    const isNew = skinState.unlocked.indexOf(reward.id) === -1;
    if (isNew) skinState.unlocked.push(reward.id);
    skinState.unlocked = Array.from(new Set(skinState.unlocked.filter(function (id) { return valid.has(id); })));
    skinState.equipped = reward.id;
    saveSkins();
    return { reward: reward, isNew: isNew };
  }

  function unlockAllSkins() {
    skinState.unlocked = REWARDS.map(function (r) { return r.id; });
    skinState.equipped = 'halo';
    saveSkins();
  }

  const Sfx = (function () {
    let actx = null;
    let master = null;
    let noiseBuf = null;
    let enabled = true;
    const throttles = { clone: 0, drop: 0, splash: 0, block: 0, coin: 0 };

    function ensure() {
      if (!enabled) return;
      if (!actx) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) return;
        try {
          actx = new AudioCtor();
          master = actx.createGain();
          master.gain.value = 0.55;
          master.connect(actx.destination);
          const length = Math.floor(actx.sampleRate * 0.4);
          noiseBuf = actx.createBuffer(1, length, actx.sampleRate);
          const data = noiseBuf.getChannelData(0);
          for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
        } catch (err) {
          actx = null;
          master = null;
          noiseBuf = null;
          return;
        }
      }
      if (actx.state === 'suspended') {
        try {
          const resumed = actx.resume();
          if (resumed && typeof resumed.catch === 'function') resumed.catch(function () {});
        } catch (err) { /* 忽略 */ }
      }
    }

    function ok() {
      return enabled && !!actx && actx.state !== 'closed';
    }

    function tone(freq, toFreq, duration, type, gain, delay) {
      if (!ok()) return;
      const t0 = actx.currentTime + (delay || 0);
      const osc = actx.createOscillator();
      const g = actx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, freq), t0);
      if (toFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, toFreq), t0 + duration);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + duration + 0.03);
    }

    function noise(duration, gain, freq, q, delay) {
      if (!ok() || !noiseBuf) return;
      const t0 = actx.currentTime + (delay || 0);
      const src = actx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = actx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq, t0);
      filter.Q.value = q || 0.8;
      const g = actx.createGain();
      g.gain.setValueAtTime(Math.max(0.0002, gain), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      src.connect(filter);
      filter.connect(g);
      g.connect(master);
      src.start(t0);
      src.stop(t0 + duration + 0.02);
    }

    function throttled(name, ms) {
      const now = performance.now();
      if (now - throttles[name] < ms) return false;
      throttles[name] = now;
      return true;
    }

    return {
      setEnabled: function (value) { enabled = !!value; },
      isEnabled: function () { return enabled; },
      unlock: function () { if (enabled) ensure(); },
      click: function () { tone(520, 700, 0.06, 'triangle', 0.035); },
      clone: function () {
        if (!throttled('clone', 55)) return;
        tone(680, 940, 0.07, 'sine', 0.03);
      },
      drop: function () {
        if (!throttled('drop', 70)) return;
        tone(390, 200, 0.16, 'sine', 0.03);
      },
      ground: function () {
        if (!throttled('splash', 45)) return;
        noise(0.22, 0.04, 1200, 0.9);
        tone(190, 95, 0.12, 'sine', 0.028);
      },
      coin: function () {
        if (!throttled('coin', 45)) return;
        tone(880, 1320, 0.07, 'triangle', 0.028);
      },
      block: function () {
        if (!throttled('block', 60)) return;
        noise(0.12, 0.025, 1500, 1);
        tone(420, 260, 0.08, 'sine', 0.02);
      },
      hit: function () {
        noise(0.3, 0.085, 520, 0.8);
        tone(230, 70, 0.28, 'sawtooth', 0.045);
        tone(120, 60, 0.3, 'square', 0.022, 0.02);
      },
      ready: function () {
        tone(440, 520, 0.16, 'sine', 0.028);
        tone(660, 660, 0.18, 'sine', 0.026, 0.16);
      },
      start: function () {
        tone(523.25, 659.25, 0.12, 'triangle', 0.035);
        tone(783.99, 1046.5, 0.16, 'triangle', 0.035, 0.11);
      },
      levelclear: function () {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        notes.forEach(function (freq, i) { tone(freq, null, 0.24, 'triangle', 0.05, i * 0.09); });
      },
      reward: function () {
        const notes = [1318.5, 1568, 2093];
        notes.forEach(function (freq, i) { tone(freq, null, 0.2, 'sine', 0.035, i * 0.08); });
      },
      fail: function () {
        const notes = [392, 329.6, 261.6];
        notes.forEach(function (freq, i) { tone(freq, freq * 0.92, 0.28, 'triangle', 0.045, i * 0.12); });
      }
    };
  })();

  Sfx.setEnabled(soundEnabled);

  /* ---------- 运行状态 ---------- */

  let state = Core.createState();
  let appPhase = 'menu'; // menu | intro | playing | paused | victory | failure | ending
  let visualTime = 0;
  let lastFrame = performance.now();
  let walkPhase = 0;
  let catHurt = 0;
  let hurtFlash = 0;
  let shake = 0;
  let catKO = false;
  let introTotal = INTRO_TIME;
  let introRemaining = 0;
  let autoTotal = 0;
  let autoRemaining = 0;

  const fx = { rings: [], particles: [], texts: [] };
  const hudCache = { levelIndex: -1, coins: -1 };
  let headerCache = '';

  const keyState = { left: false, right: false };
  const touchState = { left: false, right: false };
  const dragState = { active: false, pointerId: null, x: null };

  /* ---------- 覆盖层与面板 ---------- */

  function showOverlay(html, mode) {
    overlay.className = 'overlay' + (mode ? ' mode-' + mode : '');
    overlay.innerHTML = html;
    overlay.hidden = false;
    overlay.scrollTop = 0;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    hideBanner();
    requestAnimationFrame(function () {
      if (overlay.hidden) return;
      const primary = overlay.querySelector('[data-primary]');
      if (primary) {
        try { primary.focus({ preventScroll: true }); } catch (err) { primary.focus(); }
      }
    });
  }

  function hideOverlay() {
    const active = document.activeElement;
    if (active && overlay.contains(active)) active.blur();
    overlay.hidden = true;
    overlay.innerHTML = '';
    overlay.className = 'overlay';
    overlay.removeAttribute('role');
    overlay.removeAttribute('aria-modal');
  }

  function confettiHtml(count) {
    let html = '';
    for (let i = 0; i < count; i += 1) {
      const left = randomBetween(2, 98).toFixed(1);
      const size = randomBetween(5, 10).toFixed(1);
      const color = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      const duration = randomBetween(2.4, 4.4).toFixed(2);
      const delay = randomBetween(0, 1.3).toFixed(2);
      const rotate = randomBetween(-120, 120).toFixed(0);
      html += '<i class="confetti-piece" style="--x:' + left + '%;--s:' + size + 'px;--c:rgb(' +
        color[0] + ',' + color[1] + ',' + color[2] + ');--d:' + duration + 's;--delay:' + delay + 's;--r:' + rotate + 'deg"></i>';
    }
    return html;
  }

  function rainHtml(count) {
    let html = '';
    for (let i = 0; i < count; i += 1) {
      const left = randomBetween(1, 99).toFixed(1);
      const height = randomBetween(16, 34).toFixed(1);
      const duration = randomBetween(0.8, 1.6).toFixed(2);
      const delay = randomBetween(0, 1.2).toFixed(2);
      html += '<i class="rain-drop" style="--x:' + left + '%;--h:' + height + 'px;--d:' + duration + 's;--delay:' + delay + 's"></i>';
    }
    return html;
  }

  function skinPickerHtml() {
    const unlockedCount = skinState.unlocked.length;
    let buttons = '';
    buttons += '<button type="button" class="skin-btn' + (skinState.equipped === 'none' ? ' is-selected' : '') +
      '" data-skin="none" title="经典造型" aria-label="经典造型" aria-pressed="' + (skinState.equipped === 'none') + '">' +
      skinIconSvg('none') + '<span>经典</span></button>';
    for (const reward of REWARDS) {
      const unlocked = skinState.unlocked.indexOf(reward.id) !== -1;
      const selected = skinState.equipped === reward.id;
      const title = unlocked ? '换上' + reward.name : '通过第 ' + reward.level + ' 关解锁';
      const label = unlocked ? reward.name : '第' + reward.level + '关';
      buttons += '<button type="button" class="skin-btn' + (selected ? ' is-selected' : '') + (unlocked ? '' : ' is-locked') +
        '" data-skin="' + reward.id + '"' + (unlocked ? '' : ' disabled') +
        ' title="' + title + '" aria-label="' + title + '" aria-pressed="' + selected + '">' +
        skinIconSvg(reward.id) + '<span>' + label + '</span></button>';
    }
    return '<div class="skin-picker">' +
      '<div class="skin-picker-head"><span>猫咪皮肤</span><span>已解锁 ' + unlockedCount + ' / ' + REWARDS.length + '</span></div>' +
      '<div class="skin-row" role="group" aria-label="选择猫咪皮肤">' + buttons + '</div>' +
      '</div>';
  }

  function showMenu() {
    const unlockedCount = skinState.unlocked.length;
    showOverlay(
      '<div class="menu-deco" aria-hidden="true">' +
        '<span class="deco-coin deco-coin-a">' + COIN_SVG + '</span>' +
        '<span class="deco-coin deco-coin-b">' + COIN_SVG + '</span>' +
        '<span class="deco-balloon deco-balloon-a"></span>' +
        '<span class="deco-balloon deco-balloon-b"></span>' +
      '</div>' +
      '<div class="panel menu-panel" role="document">' +
        '<div class="panel-kicker">10 关水球挑战</div>' +
        '<h2 class="menu-title"><span class="bob">方块猫</span><span class="accent"> · </span><span class="bob bob-delay">水球大作战</span></h2>' +
        '<p class="panel-lead">帮方块小猫躲过 10 关水球雨：水球落地 <b>+1 金币</b>，砸中猫咪 <b>−1 金币</b>。金币归零就要重来，攒到 51 枚过关，还能解锁猫咪皮肤！</p>' +
        '<ul class="rules">' +
          '<li class="rule"><span class="rule-num" aria-hidden="true">1</span><div class="rule-text"><b>左右移动</b><span>← → / A D，或按住屏幕左右拖动</span></div></li>' +
          '<li class="rule"><span class="rule-num" aria-hidden="true">2</span><div class="rule-text"><b>半秒克隆</b><span>每个水球每 0.5 秒克隆一次，颜色由深变浅</span></div></li>' +
          '<li class="rule"><span class="rule-num" aria-hidden="true">3</span><div class="rule-text"><b>金币规则</b><span>落空 +1，砸中 −1；归零失败，先到 51 枚过关</span></div></li>' +
        '</ul>' +
        '<div class="panel-meta menu-extra">' +
          '<span class="meta-pill">起始金币 <b>3</b></span>' +
          '<span class="meta-pill">过关目标 <b>51</b> 枚</span>' +
          '<span class="meta-pill">每关奖励 <b>皮肤</b></span>' +
        '</div>' +
        skinPickerHtml() +
        '<div class="panel-actions">' +
          '<button type="button" class="btn btn-primary btn-wide" data-action="start" data-primary>开始游戏</button>' +
        '</div>' +
      '</div>',
      'menu'
    );
  }

  function showIntroPanel() {
    const idx = state.levelIndex;
    const cfg = LEVELS[idx];
    const scale = Core.catScaleForLevel(idx).toFixed(2);
    const unlockedCount = skinState.unlocked.length;
    const equippedReward = REWARDS.find(function (r) { return r.id === skinState.equipped; });
    showOverlay(
      '<div class="panel intro-panel" role="document">' +
        '<div class="intro-topline">' +
          '<span class="panel-kicker">' + (idx === LEVELS.length - 1 ? '最终关 · 10 / 10' : '第 ' + (idx + 1) + ' 关 / 共 10 关') + '</span>' +
          '<span class="intro-size">猫咪体型 第 ' + (idx + 1) + ' 阶' + (idx > 0 ? ' <b>↑</b>' : '') + '</span>' +
        '</div>' +
        '<h2 class="intro-title">' + escapeHtml(cfg.name) + '</h2>' +
        '<p class="intro-lead">金币从 <b>3</b> 枚开始：水球落空 <b>+1</b>，砸中猫咪 <b>−1</b>；先攒到 <b>51</b> 枚就过关！</p>' +
        '<div class="intro-chips">' +
          '<span class="intro-chip"><span class="chip-coin">' + COIN_SVG + '</span>起始金币 <b>3</b></span>' +
          '<span class="intro-chip">过关目标 <b>51</b></span>' +
          '<span class="intro-chip">金币归零 <b class="danger">失败</b></span>' +
        '</div>' +
        '<div class="intro-cat-row">' +
          '<span class="intro-cat-label">当前造型</span>' +
          '<span class="intro-cat-value">' + (equippedReward ? escapeHtml(equippedReward.name) : '经典') +
            ' · 体型 ×' + scale + ' · 皮肤 ' + unlockedCount + ' / ' + REWARDS.length + '</span>' +
        '</div>' +
        '<div class="intro-wait"><span class="wait-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>关卡准备中，马上开始</span></div>' +
        '<div class="auto-bar" aria-hidden="true"><span id="introBar"></span></div>' +
        '<div class="panel-actions">' +
          '<button type="button" class="btn btn-primary btn-wide" data-action="skip-intro" data-primary>立即开始</button>' +
        '</div>' +
        '<p class="panel-note">小提示：母水球会出现在小猫上方附近，记得提前挪开；每通一关都有新的猫咪皮肤奖励。</p>' +
      '</div>',
      'intro'
    );
  }

  function showVictoryPanel(ev, rewardInfo) {
    const idx = ev.levelIndex;
    const reward = rewardInfo ? rewardInfo.reward : REWARDS[idx];
    const nextLabel = ev.isFinal ? '查看通关结果' : '立即进入第 ' + (idx + 2) + ' 关';
    const hint = ev.isFinal
      ? '即将进入通关终点界面…'
      : '即将自动进入第 ' + (idx + 2) + ' 关的开始等待界面…';
    showOverlay(
      '<div class="fx-layer" aria-hidden="true">' + confettiHtml(30) + '</div>' +
      '<div class="panel win-panel" role="document">' +
        '<div class="panel-kicker">第 ' + (idx + 1) + ' 关完成 · ' + escapeHtml(LEVELS[idx].name) + '</div>' +
        '<h2 class="win-title"><span class="pop">过关！</span></h2>' +
        '<p class="panel-lead mobile-optional">金币攒到 <b>' + ev.coins + '</b> 枚，目标达成！方块猫离大猫猫又近了一步。</p>' +
        '<div class="reward-reveal">' +
          '<span class="reward-shine" aria-hidden="true"></span>' +
          '<div class="reward-icon">' + skinIconSvg(reward.id, 'reward-svg') + '</div>' +
          '<div class="reward-copy">' +
            '<div class="reward-label">' + (rewardInfo && rewardInfo.isNew ? '新皮肤奖励 · 已自动换上' : '皮肤奖励 · 已自动换上') + '</div>' +
            '<div class="reward-name">' + escapeHtml(reward.name) + '</div>' +
            '<div class="reward-desc">' + escapeHtml(reward.desc) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="win-chips">' +
          '<span class="win-chip">本关落地 <b>' + ev.levelLanded + '</b></span>' +
          '<span class="win-chip">被砸中 <b>' + ev.levelHits + '</b></span>' +
          '<span class="win-chip">当前金币 <b>' + ev.coins + '</b></span>' +
        '</div>' +
        '<p class="auto-hint">' + hint + '</p>' +
        '<div class="auto-bar" aria-hidden="true"><span id="autoBar"></span></div>' +
        '<div class="panel-actions">' +
          '<button type="button" class="btn btn-primary" data-action="skip-win" data-primary>' + nextLabel + '</button>' +
          '<button type="button" class="btn btn-secondary" data-action="home">回到主页</button>' +
        '</div>' +
      '</div>',
      'victory'
    );
  }

  function showFailurePanel(ev) {
    const idx = ev.levelIndex;
    showOverlay(
      '<div class="fx-layer" aria-hidden="true">' + rainHtml(18) + '</div>' +
      '<div class="panel fail-panel" role="document">' +
        '<div class="panel-kicker">第 ' + (idx + 1) + ' 关 · 金币耗尽</div>' +
        '<h2 class="fail-title">金币掉到 0 啦…</h2>' +
        '<p class="panel-lead mobile-optional">水球把最后一枚金币也撞掉了。没关系，方块猫马上重新挑战本关！</p>' +
        '<div class="fail-scene" aria-hidden="true">' +
          '<span class="dizzy-cat">' + DIZZY_CAT_SVG + '</span>' +
          '<span class="fail-coin">' + COIN_SVG + '</span>' +
        '</div>' +
        '<p class="auto-hint">即将自动回到本关的开始等待界面，金币会重新回到 3 枚…</p>' +
        '<div class="auto-bar" aria-hidden="true"><span id="autoBar"></span></div>' +
        '<div class="panel-actions">' +
          '<button type="button" class="btn btn-primary" data-action="skip-fail" data-primary>立即重试</button>' +
          '<button type="button" class="btn btn-secondary" data-action="home">回到主页</button>' +
        '</div>' +
      '</div>',
      'failure'
    );
  }

  function showEndingPanel() {
    const shelf = REWARDS.map(function (r) {
      return '<span class="shelf-item" title="' + r.name + '">' + skinIconSvg(r.id) + '<span>' + r.name + '</span></span>';
    }).join('');
    showOverlay(
      '<div class="fx-layer" aria-hidden="true">' + confettiHtml(42) + '</div>' +
      '<div class="panel ending-panel" role="document">' +
        '<div class="panel-kicker">10 / 10 全部通关</div>' +
        '<h2 class="ending-title"><span class="pop">金币满满，通关啦！</span></h2>' +
        '<p class="panel-lead mobile-optional">方块猫从 3 枚金币出发，闯过了 10 关水球雨，长成了最大号的猫猫，还集齐了全部 10 个皮肤！</p>' +
        '<div class="ending-shelf" aria-label="已解锁的猫咪皮肤">' + shelf + '</div>' +
        '<div class="stat-grid">' +
          '<div class="stat-card"><span>通关关卡</span><b>10 / 10</b></div>' +
          '<div class="stat-card"><span>落地收集</span><b>' + state.stats.landed + '</b></div>' +
          '<div class="stat-card"><span>被砸中</span><b>' + state.stats.hits + ' 次</b></div>' +
          '<div class="stat-card"><span>解锁皮肤</span><b>' + skinState.unlocked.length + ' / ' + REWARDS.length + '</b></div>' +
        '</div>' +
        '<div class="panel-actions">' +
          '<button type="button" class="btn btn-primary" data-action="again" data-primary>再玩一次</button>' +
          '<button type="button" class="btn btn-secondary" data-action="home">回到主页</button>' +
        '</div>' +
      '</div>',
      'ending'
    );
  }

  function showPausePanel() {
    showOverlay(
      '<div class="panel" role="document">' +
        '<div class="panel-kicker">游戏暂停</div>' +
        '<h2>先喘口气～</h2>' +
        '<p class="panel-lead">第 ' + (state.levelIndex + 1) + ' 关 · ' + escapeHtml(LEVELS[state.levelIndex].name) +
          ' · 当前金币 ' + state.coins + ' 枚 · 目标 51 枚</p>' +
        '<div class="panel-actions">' +
          '<button type="button" class="btn btn-primary" data-action="resume" data-primary>继续游戏</button>' +
          '<button type="button" class="btn btn-secondary" data-action="restart-level">重新开始本关</button>' +
          '<button type="button" class="btn btn-secondary" data-action="home">回到主页</button>' +
        '</div>' +
        '<p class="panel-note">按 <span class="inline-key">P</span> 或 <span class="inline-key">Esc</span> 也可以继续。重新开始本关会回到本关的开始等待界面。</p>' +
      '</div>',
      'pause'
    );
  }

  /* ---------- 游戏流程 ---------- */

  function resetFx() {
    fx.rings.length = 0;
    fx.particles.length = 0;
    fx.texts.length = 0;
  }

  function clearInputs() {
    if (dragState.pointerId !== null) {
      try { canvas.releasePointerCapture(dragState.pointerId); } catch (err) { /* 忽略未捕获的指针 */ }
    }
    keyState.left = false;
    keyState.right = false;
    touchState.left = false;
    touchState.right = false;
    dragState.active = false;
    dragState.pointerId = null;
    dragState.x = null;
    touchLeft.classList.remove('is-active');
    touchRight.classList.remove('is-active');
  }

  function hideBanner() {
    banner.classList.remove('show');
    banner.classList.remove('is-short');
    banner.innerHTML = '';
  }

  function flashCue(kicker, title, short) {
    banner.innerHTML = '<span class="banner-kicker">' + escapeHtml(kicker) + '</span><span class="banner-title">' + escapeHtml(title) + '</span>';
    banner.classList.remove('show');
    banner.classList.remove('is-short');
    void banner.offsetWidth;
    banner.classList.add('show');
    if (short) banner.classList.add('is-short');
  }

  function resetTransient() {
    clearInputs();
    resetFx();
    catHurt = 0;
    hurtFlash = 0;
    shake = 0;
    catKO = false;
    walkPhase = 0;
  }

  function beginIntroView() {
    resetTransient();
    appPhase = 'intro';
    introTotal = INTRO_TIME;
    introRemaining = INTRO_TIME;
    autoTotal = 0;
    autoRemaining = 0;
    showIntroPanel();
    syncHud(true);
    syncHeaderButtons(true);
    Sfx.ready();
  }

  function startGame() {
    Core.startRun(state);
    beginIntroView();
  }

  function finishIntro() {
    if (appPhase !== 'intro') return;
    appPhase = 'playing';
    introRemaining = 0;
    hideOverlay();
    flashCue('金币目标 > 50', '开始！', true);
    Sfx.start();
    syncHud(true);
    syncHeaderButtons(true);
  }

  function onWin(ev) {
    clearInputs();
    const rewardInfo = unlockReward(ev.levelIndex);
    spawnCelebration(ev);
    catKO = false;
    appPhase = 'victory';
    autoTotal = VICTORY_AUTO_TIME;
    autoRemaining = autoTotal;
    Sfx.levelclear();
    Sfx.reward();
    syncHud(true);
    showVictoryPanel(ev, rewardInfo);
    syncHeaderButtons(true);
  }

  function advanceAfterWin() {
    if (appPhase !== 'victory') return;
    if (state.levelIndex >= LEVELS.length - 1) {
      appPhase = 'ending';
      autoRemaining = 0;
      Sfx.levelclear();
      showEndingPanel();
      syncHeaderButtons(true);
      return;
    }
    Core.nextLevel(state);
    beginIntroView();
  }

  function onFail(ev) {
    clearInputs();
    catKO = true;
    catHurt = Math.max(catHurt, 1.2);
    appPhase = 'failure';
    autoTotal = FAILURE_AUTO_TIME;
    autoRemaining = autoTotal;
    Sfx.fail();
    syncHud(true);
    showFailurePanel(ev);
    syncHeaderButtons(true);
  }

  function restartAfterFail() {
    if (appPhase !== 'failure') return;
    Core.retryLevel(state);
    beginIntroView();
  }

  function goHome() {
    resetTransient();
    state = Core.createState();
    appPhase = 'menu';
    introRemaining = 0;
    autoRemaining = 0;
    hideBanner();
    syncHud(true);
    showMenu();
    syncHeaderButtons(true);
  }

  function pauseGame() {
    if (appPhase !== 'playing' || state.finish) return;
    appPhase = 'paused';
    clearInputs();
    showPausePanel();
    syncHeaderButtons(true);
  }

  function resumeGame() {
    if (appPhase !== 'paused') return;
    appPhase = 'playing';
    hideOverlay();
    syncHeaderButtons(true);
  }

  function togglePause() {
    if (appPhase === 'playing') pauseGame();
    else if (appPhase === 'paused') resumeGame();
  }

  function restartFromPause() {
    if (appPhase !== 'paused') return;
    Core.retryLevel(state);
    beginIntroView();
  }

  // 调试辅助：直接跳到指定关卡（不影响正常流程；也用于自动化测试）
  function jumpToLevel(index) {
    const target = Math.max(0, Math.min(LEVELS.length - 1, Math.floor(index)));
    state = Core.createState();
    Core.startRun(state);
    for (let i = 0; i < target; i += 1) Core.nextLevel(state);
    state.events = [];
    beginIntroView();
  }

  function selectSkinFromMenu(id) {
    if (!selectSkin(id)) return;
    showMenu();
    requestAnimationFrame(function () {
      const selected = overlay.querySelector('button[data-skin="' + id + '"]');
      if (selected && !overlay.hidden) {
        try { selected.focus({ preventScroll: true }); } catch (err) { selected.focus(); }
      }
    });
  }

  /* ---------- HUD 与顶部按钮 ---------- */

  function pulseCoins(kind) {
    coinsGroup.classList.remove('is-up', 'is-down');
    void coinsGroup.offsetWidth;
    coinsGroup.classList.add(kind === 'up' ? 'is-up' : 'is-down');
  }

  function syncHud(force) {
    const cfg = LEVELS[state.levelIndex];
    if (force || hudCache.levelIndex !== state.levelIndex) {
      hudLevel.textContent = (state.levelIndex + 1) + ' / ' + LEVELS.length;
      hudLevelName.textContent = cfg.name;
      hudCache.levelIndex = state.levelIndex;
    }
    const coins = state.coins;
    if (force || hudCache.coins !== coins) {
      hudCoins.textContent = String(coins);
      const pct = clamp(coins / Core.WORLD.WIN_COINS, 0, 1) * 100;
      if (coinMeterFill) coinMeterFill.style.width = pct.toFixed(1) + '%';
      if (coinMeter) coinMeter.setAttribute('aria-valuenow', String(coins));
      coinsGroup.setAttribute('aria-label', '当前金币 ' + coins + ' 枚，过关目标超过 50 枚');
      hudCache.coins = coins;
    }
  }

  function syncHeaderButtons(force) {
    const key = appPhase + '|' + (state.finish ? state.finish.type : '') + '|' + (soundEnabled ? '1' : '0');
    if (!force && key === headerCache) return;
    headerCache = key;

    const paused = appPhase === 'paused';
    const canPause = appPhase === 'playing' && !state.finish;
    pauseBtn.disabled = !(paused || canPause);
    pauseBtn.classList.toggle('show-play', paused);
    pauseBtn.setAttribute('aria-label', paused ? '继续游戏' : '暂停游戏');
    pauseBtn.title = paused ? '继续游戏 (P)' : '暂停游戏 (P)';

    soundBtn.classList.toggle('is-muted', !soundEnabled);
    soundBtn.setAttribute('aria-pressed', String(soundEnabled));
    soundBtn.setAttribute('aria-label', soundEnabled ? '关闭音效' : '开启音效');
    soundBtn.title = soundEnabled ? '音效：开' : '音效：关';
  }

  function handleEvents(events) {
    for (const ev of events) {
      if (ev.type === 'clone') {
        addRing({ x: ev.x, y: ev.y, r0: ev.radius + 3, r1: ev.radius + 38, life: 0.32, color: [255, 255, 255], thickness: 3, alpha: 0.85 });
        Sfx.clone();
      } else if (ev.type === 'drop') {
        addRing({ x: ev.x, y: ev.y, r0: ev.radius, r1: ev.radius + 16, life: 0.24, color: [125, 211, 252], thickness: 3, alpha: 0.75 });
        Sfx.drop();
      } else if (ev.type === 'ground') {
        addSplash(ev.x, ev.radius);
        addText('+1', ev.x, FLOOR_Y - 28, '#b9780b', 28);
        pulseCoins('up');
        Sfx.ground();
        Sfx.coin();
      } else if (ev.type === 'hit') {
        addHitBurst(ev);
        catHurt = Math.max(catHurt, 0.95);
        hurtFlash = 1;
        if (!REDUCED_MOTION) shake = Math.max(shake, 9);
        pulseCoins('down');
        Sfx.hit();
      } else if (ev.type === 'block') {
        addBlockBurst(ev);
        Sfx.block();
      } else if (ev.type === 'win') {
        onWin(ev);
      } else if (ev.type === 'fail') {
        onFail(ev);
      }
    }
  }

  /* ---------- 粒子与特效 ---------- */

  function addRing(opts) {
    fx.rings.push({
      x: opts.x,
      y: opts.y,
      r0: opts.r0,
      r1: opts.r1,
      life: opts.life,
      maxLife: opts.life,
      color: opts.color,
      thickness: opts.thickness || 3,
      squash: opts.squash || 1,
      alpha: opts.alpha == null ? 1 : opts.alpha
    });
  }

  function addText(text, x, y, color, size) {
    fx.texts.push({ text: text, x: x, y: y, vy: -70, life: 0.8, maxLife: 0.8, color: color, size: size || 36 });
  }

  function spawnSquares(x, y, count, colors, minSpeed, maxSpeed, minSize, maxSize, lifeMin, lifeMax, gravity, spreadX, spreadY) {
    for (let i = 0; i < count; i += 1) {
      const angle = -Math.PI / 2 + randomBetween(-1.15, 1.15);
      const speed = randomBetween(minSpeed, maxSpeed);
      const life = randomBetween(lifeMin, lifeMax);
      fx.particles.push({
        x: x + randomBetween(-spreadX, spreadX),
        y: y + randomBetween(-spreadY, spreadY),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        g: gravity,
        size: randomBetween(minSize, maxSize),
        color: colors[Math.floor(Math.random() * colors.length)],
        life: life,
        maxLife: life,
        rot: randomBetween(0, TAU),
        vr: randomBetween(-8, 8),
        groundY: FLOOR_Y + randomBetween(0, 12)
      });
    }
    if (fx.particles.length > 360) fx.particles.splice(0, fx.particles.length - 360);
  }

  function addSplash(x, radius) {
    addRing({ x: x, y: FLOOR_Y + 3, r0: radius * 0.6, r1: radius * 2.5, life: 0.42, color: [255, 255, 255], thickness: 4, squash: 0.3 });
    spawnSquares(x, FLOOR_Y - 1, REDUCED_MOTION ? 5 : 10, SPLASH_COLORS, 120, 300, 3, 6.5, 0.35, 0.72, 900, radius * 0.55, 2);
  }

  function addHitBurst(ev) {
    addRing({ x: ev.x, y: ev.y, r0: ev.radius, r1: ev.radius + 40, life: 0.28, color: [255, 255, 255], thickness: 3.5 });
    addRing({ x: ev.catX, y: FLOOR_Y - 48, r0: 22, r1: 74, life: 0.32, color: [255, 92, 115], thickness: 5, squash: 0.8 });
    spawnSquares(ev.catX, FLOOR_Y - 64, REDUCED_MOTION ? 7 : 16, HIT_COLORS, 150, 380, 3.5, 7.5, 0.45, 0.85, 1000, 26, 16);
    addText('-1', ev.catX, FLOOR_Y - 112, '#ff3b57', 40);
  }

  function addBlockBurst(ev) {
    addRing({ x: ev.x, y: ev.y, r0: ev.radius * 0.7, r1: ev.radius + 22, life: 0.22, color: [255, 255, 255], thickness: 2.5, alpha: 0.8 });
    spawnSquares(ev.x, ev.y, REDUCED_MOTION ? 3 : 6, SPLASH_COLORS, 80, 200, 2.5, 5, 0.25, 0.45, 800, 12, 12);
  }

  function spawnCelebration(ev) {
    addRing({ x: state.cat.x, y: FLOOR_Y - 46, r0: 30, r1: ev.isFinal ? 150 : 100, life: 0.55, color: [255, 255, 255], thickness: 5, squash: 0.6, alpha: 0.9 });
    spawnSquares(state.cat.x, FLOOR_Y - 86, REDUCED_MOTION ? 8 : 28, CONFETTI_COLORS, 160, 430, 4, 8.5, 0.6, 1.15, 820, 40, 22);
  }

  function updateFx(dt) {
    for (let i = fx.rings.length - 1; i >= 0; i -= 1) {
      fx.rings[i].life -= dt;
      if (fx.rings[i].life <= 0) fx.rings.splice(i, 1);
    }
    for (let i = fx.particles.length - 1; i >= 0; i -= 1) {
      const p = fx.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        fx.particles.splice(i, 1);
        continue;
      }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.y > p.groundY) {
        p.y = p.groundY;
        p.vy *= -0.32;
        p.vx *= 0.62;
        p.vr *= 0.6;
      }
    }
    for (let i = fx.texts.length - 1; i >= 0; i -= 1) {
      const ft = fx.texts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      if (ft.life <= 0) fx.texts.splice(i, 1);
    }
  }

  function updateAutoBar(id, fraction) {
    const el = document.getElementById(id);
    if (el) el.style.width = (clamp(fraction, 0, 1) * 100).toFixed(1) + '%';
  }

  /* ---------- 输入 ---------- */

  function currentInput() {
    return {
      left: keyState.left || touchState.left,
      right: keyState.right || touchState.right,
      pointerX: dragState.active ? dragState.x : null
    };
  }

  function pointerWorldX(event) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return W / 2;
    return clamp((event.clientX - rect.left) / rect.width * W, 0, W);
  }

  function onCanvasPointerDown(event) {
    if (appPhase !== 'playing') return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    Sfx.unlock();
    dragState.active = true;
    dragState.pointerId = event.pointerId;
    dragState.x = pointerWorldX(event);
    try { canvas.setPointerCapture(event.pointerId); } catch (err) { /* 忽略 */ }
  }

  function onCanvasPointerMove(event) {
    if (!dragState.active || event.pointerId !== dragState.pointerId) return;
    event.preventDefault();
    dragState.x = pointerWorldX(event);
  }

  function endCanvasDrag(event) {
    if (event && event.pointerId !== undefined && dragState.pointerId !== null && event.pointerId !== dragState.pointerId) return;
    dragState.active = false;
    dragState.pointerId = null;
    dragState.x = null;
  }

  function bindHoldButton(el, which) {
    function down(event) {
      if (appPhase !== 'playing') return;
      event.preventDefault();
      Sfx.unlock();
      touchState[which] = true;
      el.classList.add('is-active');
      try { el.setPointerCapture(event.pointerId); } catch (err) { /* 忽略 */ }
    }
    function up() {
      touchState[which] = false;
      el.classList.remove('is-active');
    }
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', function (event) { event.preventDefault(); });
  }

  function activeElementIsControl() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  function onKeyDown(event) {
    if (isTypingTarget(event.target)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const code = event.code;

    if (code === 'KeyP' || code === 'Escape') {
      if (appPhase === 'playing' || appPhase === 'paused') {
        event.preventDefault();
        if (!event.repeat) {
          Sfx.unlock();
          Sfx.click();
          togglePause();
        }
      }
      return;
    }

    if (code === 'ArrowLeft' || code === 'KeyA') {
      keyState.left = true;
      if (appPhase === 'playing') event.preventDefault();
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      keyState.right = true;
      if (appPhase === 'playing') event.preventDefault();
    } else if (code === 'Space' && appPhase === 'playing' && !activeElementIsControl()) {
      event.preventDefault();
    }
  }

  function onKeyUp(event) {
    const code = event.code;
    if (code === 'ArrowLeft' || code === 'KeyA') keyState.left = false;
    else if (code === 'ArrowRight' || code === 'KeyD') keyState.right = false;
  }

  function bindInputs() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    canvas.addEventListener('pointermove', onCanvasPointerMove);
    canvas.addEventListener('pointerup', endCanvasDrag);
    canvas.addEventListener('pointercancel', endCanvasDrag);
    canvas.addEventListener('lostpointercapture', endCanvasDrag);
    canvas.addEventListener('contextmenu', function (event) { event.preventDefault(); });

    bindHoldButton(touchLeft, 'left');
    bindHoldButton(touchRight, 'right');

    overlay.addEventListener('click', function (event) {
      const target = event.target;
      if (!target || !target.closest) return;

      const skinButton = target.closest('button[data-skin]');
      if (skinButton && !skinButton.disabled) {
        Sfx.unlock();
        Sfx.click();
        if (appPhase === 'menu') selectSkinFromMenu(skinButton.getAttribute('data-skin'));
        return;
      }

      const button = target.closest('button[data-action]');
      if (!button || !overlay.contains(button)) return;
      Sfx.unlock();
      Sfx.click();
      const action = button.getAttribute('data-action');
      if (action === 'start') {
        if (appPhase === 'menu') startGame();
      } else if (action === 'skip-intro') {
        finishIntro();
      } else if (action === 'skip-win') {
        advanceAfterWin();
      } else if (action === 'skip-fail') {
        restartAfterFail();
      } else if (action === 'resume') {
        resumeGame();
      } else if (action === 'restart-level') {
        restartFromPause();
      } else if (action === 'home') {
        goHome();
      } else if (action === 'again') {
        if (appPhase === 'ending') startGame();
      }
    });

    overlay.addEventListener('keydown', function (event) {
      if (event.key !== 'Tab') return;
      const focusable = overlay.querySelectorAll('button:not(:disabled)');
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    soundBtn.addEventListener('click', function () {
      soundEnabled = !soundEnabled;
      Sfx.setEnabled(soundEnabled);
      writeStore(STORE_SOUND, soundEnabled ? 'on' : 'off');
      if (soundEnabled) {
        Sfx.unlock();
        Sfx.click();
      }
      syncHeaderButtons(true);
    });

    pauseBtn.addEventListener('click', function () {
      if (pauseBtn.disabled) return;
      Sfx.unlock();
      Sfx.click();
      togglePause();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && appPhase === 'playing' && !state.finish) pauseGame();
    });
  }

  /* ---------- Canvas 尺寸 ---------- */

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(2, Math.round(rect.width * dpr));
    const height = Math.max(2, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  /* ---------- 绘制：背景 ---------- */

  function roundedRectPath(x, y, w, h, radius) {
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function drawCloud(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(255,255,255,.84)';
    roundedRectPath(-72, -12, 144, 32, 16); ctx.fill();
    roundedRectPath(-46, -38, 62, 46, 20); ctx.fill();
    roundedRectPath(-2, -50, 54, 52, 22); ctx.fill();
    roundedRectPath(42, -15, 56, 32, 16); ctx.fill();
    ctx.fillStyle = 'rgba(190,223,246,.28)';
    roundedRectPath(-64, 8, 126, 11, 5.5); ctx.fill();
    ctx.restore();
  }

  function drawBackground(t, theme) {
    const sky = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const sunRgb = hexToRgb(theme.sun);
    const sunX = 812;
    const sunY = 128 + Math.sin(t * 0.3) * 4;
    const glow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 160);
    glow.addColorStop(0, rgba(sunRgb, 0.55));
    glow.addColorStop(0.45, rgba(sunRgb, 0.22));
    glow.addColorStop(1, rgba(sunRgb, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 160, 0, TAU);
    ctx.fill();
    ctx.fillStyle = theme.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 43, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath();
    ctx.arc(sunX - 13, sunY - 13, 10, 0, TAU);
    ctx.fill();

    for (const cloud of CLOUDS) {
      const x = ((cloud.x + t * cloud.speed) % (W + 300)) - 150;
      drawCloud(x, cloud.y + Math.sin(t * 0.35 + cloud.phase) * 4, cloud.s);
    }

    // 远处山丘
    ctx.fillStyle = theme.hillFar;
    ctx.beginPath();
    ctx.moveTo(-20, FLOOR_Y);
    ctx.quadraticCurveTo(150, 430, 370, 512);
    ctx.quadraticCurveTo(570, 576, 760, 482);
    ctx.quadraticCurveTo(890, 430, 990, 522);
    ctx.lineTo(990, FLOOR_Y + 6);
    ctx.lineTo(-20, FLOOR_Y + 6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = theme.hillNear;
    ctx.beginPath();
    ctx.moveTo(-20, FLOOR_Y);
    ctx.quadraticCurveTo(210, 472, 460, 528);
    ctx.quadraticCurveTo(680, 580, 860, 510);
    ctx.quadraticCurveTo(930, 488, 990, 524);
    ctx.lineTo(990, FLOOR_Y + 6);
    ctx.lineTo(-20, FLOOR_Y + 6);
    ctx.closePath();
    ctx.fill();

    // 前景草地
    const grass = ctx.createLinearGradient(0, FLOOR_Y, 0, H);
    grass.addColorStop(0, theme.grassTop);
    grass.addColorStop(0.55, theme.grassBottom);
    grass.addColorStop(1, theme.grassBottom);
    ctx.fillStyle = grass;
    ctx.fillRect(0, FLOOR_Y - 2, W, H - FLOOR_Y + 4);

    // 小猫脚下的浅色小路
    ctx.fillStyle = theme.path;
    ctx.fillRect(0, FLOOR_Y - 2, W, 54);
    ctx.fillStyle = 'rgba(255,255,255,.38)';
    ctx.fillRect(0, FLOOR_Y - 2, W, 3);
    const edgeRgb = hexToRgb(theme.pathEdge);
    ctx.fillStyle = rgba(edgeRgb, 0.65);
    ctx.fillRect(0, FLOOR_Y + 50, W, 4);
    ctx.strokeStyle = rgba(edgeRgb, 0.4);
    ctx.lineWidth = 2;
    for (let x = 46; x < W + 60; x += 104) {
      ctx.beginPath();
      ctx.moveTo(x, FLOOR_Y + 5);
      ctx.lineTo(x - 16, FLOOR_Y + 50);
      ctx.stroke();
    }

    // 方块小花
    for (const flower of FLOWERS) {
      const sway = Math.sin(t * 1.3 + flower.x * 0.045) * 1.2;
      ctx.strokeStyle = 'rgba(46,110,72,.5)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(flower.x, Math.min(H - 1, flower.y + 11));
      ctx.lineTo(flower.x + sway, flower.y + 3);
      ctx.stroke();
      const fx0 = flower.x + sway;
      ctx.fillStyle = flower.c;
      roundedRectPath(fx0 - 4.4, flower.y - 4.4, 4, 4, 1.2); ctx.fill();
      roundedRectPath(fx0 + 0.4, flower.y - 4.4, 4, 4, 1.2); ctx.fill();
      roundedRectPath(fx0 - 4.4, flower.y + 0.4, 4, 4, 1.2); ctx.fill();
      roundedRectPath(fx0 + 0.4, flower.y + 0.4, 4, 4, 1.2); ctx.fill();
      ctx.fillStyle = '#ffd35c';
      roundedRectPath(fx0 - 1.7, flower.y - 1.7, 3.4, 3.4, 1.2); ctx.fill();
    }
  }

  /* ---------- 绘制：水球 ---------- */

  function paintBalloonBody(r, base) {
    const dark = darken(base, 0.38);
    const knotFill = darken(base, 0.12);

    // 顶部扎口与两片小“耳朵”
    ctx.fillStyle = rgb(knotFill);
    ctx.strokeStyle = rgb(dark);
    ctx.lineWidth = Math.max(2.2, r * 0.105);
    ctx.lineJoin = 'round';
    roundedRectPath(-5.5, -r - 10, 11, 13, 4);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4, -r - 9);
    ctx.lineTo(-11, -r - 16);
    ctx.lineTo(-4, -r - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, -r - 9);
    ctx.lineTo(11, -r - 16);
    ctx.lineTo(4, -r - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 球体
    const gradient = ctx.createRadialGradient(-r * 0.36, -r * 0.4, r * 0.08, 0, 0, r * 1.08);
    gradient.addColorStop(0, rgb(lighten(base, 0.62)));
    gradient.addColorStop(0.46, rgb(mixColor(base, lighten(base, 0.25), 0.32)));
    gradient.addColorStop(1, rgb(darken(base, 0.18)));
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.17)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.68, r * 1.2, r * 0.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.36, -r * 0.38, r * 0.25, r * 0.14, -0.55, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath();
    ctx.arc(r * 0.28, -r * 0.48, r * 0.075, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    ctx.beginPath();
    ctx.arc(-r * 0.56, r * 0.12, r * 0.05, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.strokeStyle = rgb(dark);
    ctx.lineWidth = Math.max(2.4, r * 0.115);
    ctx.stroke();
  }

  function drawBalloonGauge(x, y, radius, progress, t) {
    const ringRadius = radius + 6.5;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = 'rgba(255,255,255,.52)';
    ctx.beginPath();
    ctx.arc(x, y, ringRadius, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(23,49,95,.46)';
    ctx.beginPath();
    ctx.arc(x, y, ringRadius, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.001, Math.min(1, progress)));
    ctx.stroke();
    ctx.restore();

    if (progress > 0.8) {
      const bx = x + radius * 0.94;
      const by = y - radius * 0.94;
      const alpha = 0.82 + 0.18 * Math.sin(t * 13 + x * 0.03);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#17315f';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(bx, by, 9.5, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 14px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', bx, by + 1);
      ctx.restore();
    }
  }

  function drawBalloon(balloon, t) {
    const base = shadeColor(balloon.shade);
    const floating = balloon.state === 'floating';
    const radius = balloon.radius;
    let x = balloon.x;
    let y = balloon.y;
    let rot = 0;
    let scale = 1;
    let progress = 1;

    if (floating) {
      progress = clamp(balloon.age / balloon.life, 0, 1);
      const jitter = progress > 0.78 ? Math.min(1, (progress - 0.78) / 0.22) : 0;
      y += Math.sin(balloon.age * 2.3 + balloon.seed) * 2.6 + Math.sin(balloon.age * 31 + balloon.seed) * 1.3 * jitter;
      rot = Math.sin(balloon.age * 1.8 + balloon.seed) * 0.065 + Math.sin(balloon.age * 29 + balloon.seed) * 0.03 * jitter;
      if (balloon.age < 0.16) {
        const pop = balloon.age / 0.16;
        scale = (0.55 + 0.45 * pop) * (1 + 0.18 * Math.sin(pop * Math.PI));
      }
    } else {
      // 坠落拖尾
      const trail = ctx.createLinearGradient(0, y - 78, 0, y - radius * 0.15);
      trail.addColorStop(0, rgba(base, 0));
      trail.addColorStop(1, rgba(base, 0.26));
      ctx.fillStyle = trail;
      roundedRectPath(x - radius * 0.46, y - 78, radius * 0.92, 74, radius * 0.46);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    paintBalloonBody(radius, base);
    ctx.restore();

    if (floating) drawBalloonGauge(x, y, radius, progress, t);
  }

  function drawLandingHints(t) {
    if (!state.balloons.length) return;
    ctx.save();
    for (const balloon of state.balloons) {
      if (balloon.state !== 'falling') continue;
      const radius = balloon.radius;
      ctx.beginPath();
      ctx.ellipse(balloon.x, FLOOR_Y + 2, radius * 1.08, 6.6, 0, 0, TAU);
      ctx.fillStyle = 'rgba(56,189,248,.16)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(23,49,95,.22)';
      ctx.stroke();

      const startY = balloon.y + radius + 6;
      const endY = FLOOR_Y - 5;
      if (startY < endY) {
        ctx.setLineDash([5, 10]);
        ctx.lineDashOffset = -((t * 48) % 15);
        ctx.beginPath();
        ctx.moveTo(balloon.x, startY);
        ctx.lineTo(balloon.x, endY);
        ctx.strokeStyle = 'rgba(23,49,95,.2)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  function drawAmbientBalloons(t) {
    for (const ambient of AMBIENT_BALLOONS) {
      const y = ((t * ambient.speed + ambient.offset) % (H + 140)) - 70;
      const x = ambient.x + Math.sin(t * ambient.freq + ambient.phase) * ambient.sway;
      const base = shadeColor(ambient.shade);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 0.8 + ambient.phase) * 0.08);
      paintBalloonBody(ambient.r, base);
      ctx.restore();
    }
  }

  /* ---------- 绘制：猫咪皮肤装饰 ---------- */

  function starPath(cx, cy, outer, inner, points) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i += 1) {
      const radius = i % 2 === 0 ? outer : inner;
      const angle = -Math.PI / 2 + i * Math.PI / points;
      const px = cx + Math.cos(angle) * radius;
      const py = cy + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawSkinBehind(t, dir, speedRatio) {
    if (skinState.equipped !== 'cape') return;
    const flap = Math.sin(t * 5.5 + speedRatio * 2) * 5;
    const swing = dir * 8;
    ctx.save();
    ctx.fillStyle = '#e85d75';
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 3.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-34 + swing, -58);
    ctx.quadraticCurveTo(-54 + swing, -32, -52 + swing - flap, 6);
    ctx.quadraticCurveTo(-28 + swing, 20, 4, 16);
    ctx.quadraticCurveTo(34, 20, 52 + swing + flap, 6);
    ctx.quadraticCurveTo(54 + swing, -32, 34 + swing, -58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-24 + swing, -44);
    ctx.quadraticCurveTo(-36 + swing, -24, -35 + swing - flap * 0.7, -2);
    ctx.quadraticCurveTo(-18 + swing, 6, 0, 4);
    ctx.quadraticCurveTo(18 + swing, 6, 35 + swing - flap * 0.7, -2);
    ctx.quadraticCurveTo(36 + swing, -24, 24 + swing, -44);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,208,216,.35)';
    ctx.fill();
    ctx.restore();
  }

  function drawSkinFront(t, dir, speedRatio, walking) {
    const skin = skinState.equipped;
    if (!skin || skin === 'none' || skin === 'cape') return;
    const wiggle = Math.sin(t * 3.2) * 0.05;
    const bob = Math.sin(t * 2.6) * 1.2;

    if (skin === 'bow') {
      ctx.save();
      ctx.translate(28, -76 + bob);
      ctx.rotate(wiggle);
      ctx.fillStyle = '#ff7d9c';
      ctx.strokeStyle = CAT.outline;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-2, 0); ctx.lineTo(-18, -9); ctx.lineTo(-18, 9); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(2, 0); ctx.lineTo(18, -9); ctx.lineTo(18, 9); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd0dc';
      roundedRectPath(-5, -6, 10, 12, 4);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    } else if (skin === 'strawhat') {
      ctx.save();
      ctx.translate(0, bob * 0.6);
      ctx.fillStyle = '#f2ce7a';
      ctx.strokeStyle = CAT.outline;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.ellipse(0, -80, 50, 12, 0, 0, TAU);
      ctx.fill(); ctx.stroke();
      roundedRectPath(-27, -108, 54, 30, 8);
      ctx.fillStyle = '#f7d98c';
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,88,36,.28)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-18, -100); ctx.lineTo(-10, -84);
      ctx.moveTo(-6, -103); ctx.lineTo(2, -84);
      ctx.moveTo(8, -103); ctx.lineTo(15, -84);
      ctx.stroke();
      ctx.fillStyle = '#ff8d7a';
      ctx.strokeStyle = CAT.outline;
      ctx.lineWidth = 2.6;
      roundedRectPath(-27, -87, 54, 8, 4);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    } else if (skin === 'glasses') {
      ctx.save();
      ctx.fillStyle = 'rgba(191,230,255,.3)';
      ctx.strokeStyle = '#33324a';
      ctx.lineWidth = 3.2;
      roundedRectPath(-29, -63, 24, 20, 8);
      ctx.fill(); ctx.stroke();
      roundedRectPath(5, -63, 24, 20, 8);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-5, -55);
      ctx.quadraticCurveTo(0, -59, 5, -55);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-29, -55); ctx.lineTo(-41, -59);
      ctx.moveTo(29, -55); ctx.lineTo(41, -59);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-24, -59); ctx.lineTo(-19, -53);
      ctx.moveTo(10, -59); ctx.lineTo(15, -53);
      ctx.stroke();
      ctx.restore();
    } else if (skin === 'scarf') {
      const sway = Math.sin(t * 4) * (0.12 + speedRatio * 0.18);
      ctx.save();
      ctx.fillStyle = '#e9585a';
      ctx.strokeStyle = CAT.outline;
      ctx.lineWidth = 3.2;
      ctx.lineJoin = 'round';
      roundedRectPath(-42, -29, 84, 18, 9);
      ctx.fill(); ctx.stroke();
      ctx.save();
      ctx.translate(24, -14);
      ctx.rotate(sway);
      roundedRectPath(-2, 0, 16, 34, 6);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 34); ctx.lineTo(0, 42);
      ctx.moveTo(6, 34); ctx.lineTo(6, 42);
      ctx.moveTo(12, 34); ctx.lineTo(12, 42);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,.32)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-32, -22); ctx.quadraticCurveTo(0, -15, 32, -22);
      ctx.stroke();
      ctx.restore();
    } else if (skin === 'headphones') {
      ctx.save();
      ctx.strokeStyle = CAT.outline;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-43, -60);
      ctx.quadraticCurveTo(0, -114, 43, -60);
      ctx.stroke();
      ctx.strokeStyle = '#6c8ff5';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-43, -60);
      ctx.quadraticCurveTo(0, -114, 43, -60);
      ctx.stroke();
      ctx.fillStyle = '#7aa2f7';
      ctx.strokeStyle = CAT.outline;
      ctx.lineWidth = 3.4;
      roundedRectPath(-51, -70, 16, 28, 8);
      ctx.fill(); ctx.stroke();
      roundedRectPath(35, -70, 16, 28, 8);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd0dc';
      roundedRectPath(-47, -63, 5, 13, 2.5); ctx.fill();
      roundedRectPath(42, -63, 5, 13, 2.5); ctx.fill();
      ctx.restore();
    } else if (skin === 'star') {
      ctx.save();
      ctx.translate(-31, -63 + bob);
      ctx.rotate(-0.18 + wiggle);
      ctx.fillStyle = '#ffd24a';
      ctx.strokeStyle = CAT.outline;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      starPath(0, 0, 13, 5.8, 5);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.beginPath();
      ctx.arc(-3.5, -3.5, 2, 0, TAU);
      ctx.fill();
      ctx.restore();
    } else if (skin === 'crown') {
      ctx.save();
      ctx.translate(0, bob * 0.8);
      ctx.fillStyle = '#ffd24a';
      ctx.strokeStyle = CAT.outline;
      ctx.lineWidth = 3.4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-25, -86);
      ctx.lineTo(-27, -108);
      ctx.lineTo(-12, -97);
      ctx.lineTo(0, -114);
      ctx.lineTo(12, -97);
      ctx.lineTo(27, -108);
      ctx.lineTo(25, -86);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      roundedRectPath(-25, -89, 50, 10, 4);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff6f8d';
      ctx.beginPath(); ctx.arc(0, -92, 3.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7cc9ff';
      ctx.beginPath(); ctx.arc(-15, -93, 2.2, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(15, -93, 2.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff7c7';
      ctx.beginPath(); ctx.arc(0, -114, 3, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-27, -108, 2.4, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(27, -108, 2.4, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.restore();
    } else if (skin === 'bunny') {
      ctx.save();
      ctx.translate(0, bob * 0.7);
      ctx.fillStyle = '#fffaf2';
      ctx.strokeStyle = CAT.outline;
      ctx.lineWidth = 3.6;
      ctx.lineJoin = 'round';
      ctx.save();
      ctx.translate(-18, -86);
      ctx.rotate(-0.12 + wiggle * 0.5);
      roundedRectPath(-10, -44, 20, 48, 10);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffb9c2';
      roundedRectPath(-4.5, -36, 9, 29, 4.5);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.fillStyle = '#fffaf2';
      ctx.strokeStyle = CAT.outline;
      ctx.translate(18, -86);
      ctx.rotate(0.1 - wiggle * 0.5);
      roundedRectPath(-10, -44, 20, 48, 10);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffb9c2';
      roundedRectPath(-4.5, -36, 9, 29, 4.5);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = CAT.outline;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-31, -78);
      ctx.quadraticCurveTo(0, -92, 31, -78);
      ctx.stroke();
      ctx.restore();
    } else if (skin === 'halo') {
      ctx.save();
      ctx.translate(0, -108 + bob);
      const pulse = 1 + Math.sin(t * 3.2) * 0.04;
      ctx.scale(pulse, pulse);
      ctx.save();
      ctx.shadowColor = 'rgba(255,207,74,.75)';
      ctx.shadowBlur = 14;
      ctx.strokeStyle = '#ffcf4a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 30, 8.5, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,244,184,.9)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 37, 12, 0, 0.15, Math.PI - 0.15);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,156,181,.8)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 6, 0, 0.1, Math.PI - 0.1);
      ctx.stroke();
      ctx.fillStyle = '#7cc9ff';
      ctx.beginPath(); ctx.arc(-38, -2, 2.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd24a';
      ctx.beginPath(); ctx.arc(38, -2, 2.6, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  /* ---------- 绘制：方块小猫 ---------- */

  function drawCat(t) {
    const cx = state.cat.x;
    const baseY = FLOOR_Y;
    const catScale = Core.catScaleForLevel(state.levelIndex);
    const speedRatio = Math.min(1, Math.abs(state.cat.vx) / Core.WORLD.CAT_SPEED);
    const walking = speedRatio > 0.08;
    const hurt = catHurt > 0 || catKO;
    const happy = !hurt && (appPhase === 'victory' || appPhase === 'ending');
    const dir = clamp(state.cat.vx / Core.WORLD.CAT_SPEED, -1, 1);

    // 影子
    ctx.save();
    ctx.fillStyle = 'rgba(64,47,30,.16)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 3, 46 * catScale, 8.5 * catScale, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, baseY);
    if (state.invuln > 0 && appPhase === 'playing') {
      ctx.globalAlpha = (Math.floor(t * 22) % 2 === 0) ? 0.45 : 1;
    }
    ctx.rotate(dir * 0.07);
    ctx.scale(catScale, catScale);

    let bobY;
    if (walking) bobY = -Math.abs(Math.sin(walkPhase)) * 2.2;
    else bobY = Math.sin(t * 2.4) * 1.4;
    ctx.translate(0, bobY);

    if (catHurt > 0) {
      const squish = Math.sin(Math.min(1, catHurt / 0.95) * Math.PI) * 0.055;
      ctx.scale(1 + squish, 1 - squish);
    }

    // 尾巴（在身体后面）
    const tailSwing = Math.sin(t * (walking ? 8 : 2.2) + walkPhase * 0.45) * (0.22 + speedRatio * 0.2);
    ctx.save();
    ctx.translate(30, -25);
    ctx.rotate(-0.1 + tailSwing);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.moveTo(4, 6);
    ctx.quadraticCurveTo(29, 4, 27, -22);
    ctx.stroke();
    ctx.strokeStyle = CAT.orange;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(4, 6);
    ctx.quadraticCurveTo(29, 4, 27, -22);
    ctx.stroke();
    ctx.save();
    ctx.translate(27, -22);
    ctx.rotate(0.2);
    roundedRectPath(-7.5, -7.5, 15, 15, 5);
    ctx.fillStyle = CAT.stripe;
    ctx.fill();
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    // 披风在身体后面
    drawSkinBehind(t, dir, speedRatio);

    // 耳朵
    ctx.fillStyle = CAT.orange;
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-38, -56);
    ctx.lineTo(-35, -86);
    ctx.lineTo(-10, -66);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(38, -56);
    ctx.lineTo(35, -86);
    ctx.lineTo(10, -66);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = CAT.earInner;
    ctx.beginPath();
    ctx.moveTo(-32, -62);
    ctx.lineTo(-31.5, -78);
    ctx.lineTo(-19, -67);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(32, -62);
    ctx.lineTo(31.5, -78);
    ctx.lineTo(19, -67);
    ctx.closePath();
    ctx.fill();

    // 方形身体
    roundedRectPath(-40, -72, 80, 66, 18);
    ctx.fillStyle = CAT.orange;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = CAT.stripe;
    roundedRectPath(-17, -74, 9, 15, 3.5); ctx.fill();
    roundedRectPath(-4, -74, 9, 15, 3.5); ctx.fill();
    roundedRectPath(9, -74, 9, 15, 3.5); ctx.fill();
    roundedRectPath(-44, -58, 17, 7, 3.5); ctx.fill();
    roundedRectPath(-44, -46, 13, 6, 3); ctx.fill();
    roundedRectPath(27, -58, 17, 7, 3.5); ctx.fill();
    roundedRectPath(31, -46, 13, 6, 3); ctx.fill();
    ctx.fillStyle = CAT.cream;
    roundedRectPath(-22, -46, 44, 32, 15);
    ctx.fill();
    ctx.restore();

    roundedRectPath(-40, -72, 80, 66, 18);
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 4;
    ctx.stroke();

    // 眼睛与表情
    const eyeShift = dir * 2.2;
    const blink = !hurt && !happy && ((t + 0.6) % 3.8) < 0.11;

    if (hurt) {
      ctx.strokeStyle = CAT.eye;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      [-16, 16].forEach(function (ex) {
        ctx.beginPath();
        ctx.moveTo(ex - 5 + eyeShift * 0.4, -60);
        ctx.lineTo(ex + 5 + eyeShift * 0.4, -50);
        ctx.moveTo(ex + 5 + eyeShift * 0.4, -60);
        ctx.lineTo(ex - 5 + eyeShift * 0.4, -50);
        ctx.stroke();
      });
    } else if (happy) {
      ctx.strokeStyle = CAT.eye;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      [-16, 16].forEach(function (ex) {
        ctx.beginPath();
        ctx.moveTo(ex - 5, -54);
        ctx.quadraticCurveTo(ex, -62, ex + 5, -54);
        ctx.stroke();
      });
    } else if (blink) {
      ctx.strokeStyle = CAT.eye;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      [-16, 16].forEach(function (ex) {
        ctx.beginPath();
        ctx.moveTo(ex - 5 + eyeShift * 0.5, -55);
        ctx.lineTo(ex + 5 + eyeShift * 0.5, -55);
        ctx.stroke();
      });
    } else {
      ctx.fillStyle = CAT.eye;
      roundedRectPath(-21 + eyeShift, -61, 10, 13, 5); ctx.fill();
      roundedRectPath(11 + eyeShift, -61, 10, 13, 5); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      roundedRectPath(-19 + eyeShift, -59, 3.2, 3.6, 1.5); ctx.fill();
      roundedRectPath(13 + eyeShift, -59, 3.2, 3.6, 1.5); ctx.fill();
    }

    // 鼻子
    ctx.fillStyle = CAT.pink;
    ctx.beginPath();
    ctx.moveTo(0, -42);
    ctx.lineTo(-4.5, -47);
    ctx.lineTo(4.5, -47);
    ctx.closePath();
    ctx.fill();

    // 嘴
    ctx.strokeStyle = CAT.mouth;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    if (hurt) {
      ctx.beginPath();
      ctx.moveTo(-5, -35);
      ctx.quadraticCurveTo(0, -38, 5, -35);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -41);
      ctx.lineTo(0, -38);
      ctx.moveTo(0, -38);
      ctx.quadraticCurveTo(-3.5, -34, -7.5, -37);
      ctx.moveTo(0, -38);
      ctx.quadraticCurveTo(3.5, -34, 7.5, -37);
      ctx.stroke();
    }

    // 腮红与胡须
    ctx.fillStyle = CAT.cheek;
    roundedRectPath(-32, -41, 9, 5, 2.5); ctx.fill();
    roundedRectPath(23, -41, 9, 5, 2.5); ctx.fill();

    ctx.strokeStyle = 'rgba(91,58,46,.52)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-33, -41);
    ctx.lineTo(-47, -44);
    ctx.moveTo(-33, -35);
    ctx.lineTo(-46, -33);
    ctx.moveTo(33, -41);
    ctx.lineTo(47, -44);
    ctx.moveTo(33, -35);
    ctx.lineTo(46, -33);
    ctx.stroke();

    // 小爪子
    const liftLeft = walking ? Math.max(0, Math.sin(walkPhase)) * 2.8 : 0;
    const liftRight = walking ? Math.max(0, -Math.sin(walkPhase)) * 2.8 : 0;
    ctx.fillStyle = CAT.cream;
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 3.4;
    roundedRectPath(-27, -9 - liftLeft, 18, 10, 4);
    ctx.fill();
    ctx.stroke();
    roundedRectPath(9, -9 - liftRight, 18, 10, 4);
    ctx.fill();
    ctx.stroke();

    // 皮肤装饰画在最上层
    drawSkinFront(t, dir, speedRatio, walking);

    ctx.restore();
  }

  /* ---------- 绘制：主画面 ---------- */

  function drawRings() {
    for (const ring of fx.rings) {
      const lifeT = Math.max(0, ring.life / ring.maxLife);
      const p = 1 - lifeT;
      const radius = ring.r0 + (ring.r1 - ring.r0) * (1 - Math.pow(1 - p, 2));
      ctx.save();
      ctx.globalAlpha = Math.min(1, lifeT * 1.5) * ring.alpha;
      ctx.strokeStyle = rgb(ring.color);
      ctx.lineWidth = ring.thickness * Math.max(0.35, lifeT);
      ctx.beginPath();
      ctx.ellipse(ring.x, ring.y, Math.max(0.1, radius), Math.max(0.1, radius * ring.squash), 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of fx.particles) {
      const alpha = Math.min(1, (p.life / p.maxLife) * 2.1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = rgb(p.color);
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    }
  }

  function drawFloatTexts() {
    for (const ft of fx.texts) {
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 2.2);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '900 ' + ft.size + 'px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(5, ft.size * 0.18);
      ctx.strokeStyle = 'rgba(255,255,255,.92)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  function render(t) {
    if (canvas.width < 2 || canvas.height < 2) return;
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const theme = THEMES[state.levelIndex % THEMES.length];
    drawBackground(t, theme);
    if (appPhase === 'menu' || appPhase === 'intro') drawAmbientBalloons(t);
    drawLandingHints(t);

    let shakeX = 0;
    let shakeY = 0;
    if (shake > 0.05) {
      shakeX = (Math.random() * 2 - 1) * shake;
      shakeY = (Math.random() * 2 - 1) * shake * 0.7;
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);
    for (const balloon of state.balloons) {
      if (balloon.state === 'floating') drawBalloon(balloon, t);
    }
    drawCat(t);
    for (const balloon of state.balloons) {
      if (balloon.state === 'falling') drawBalloon(balloon, t);
    }
    drawRings();
    drawParticles();
    drawFloatTexts();
    ctx.restore();

    if (hurtFlash > 0) {
      ctx.fillStyle = 'rgba(255,70,95,' + Math.min(0.2, hurtFlash * 0.16) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  /* ---------- 主循环 ---------- */

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;

    if (appPhase !== 'paused') visualTime += dt;

    if (appPhase === 'playing') {
      Core.update(state, dt, currentInput());
      walkPhase += Math.min(1, Math.abs(state.cat.vx) / Core.WORLD.CAT_SPEED) * dt * 16;
      const events = Core.drainEvents(state);
      if (events.length) handleEvents(events);
      catHurt = Math.max(0, catHurt - dt);
      hurtFlash = Math.max(0, hurtFlash - dt * 3.2);
      shake = Math.max(0, shake - dt * 32);
      syncHud(false);
    } else {
      catHurt = Math.max(0, catHurt - dt);
      hurtFlash = Math.max(0, hurtFlash - dt * 3.2);
      shake = Math.max(0, shake - dt * 32);
    }

    if (appPhase === 'intro') {
      introRemaining -= dt;
      updateAutoBar('introBar', 1 - introRemaining / introTotal);
      if (introRemaining <= 0) finishIntro();
    } else if (appPhase === 'victory' || appPhase === 'failure') {
      autoRemaining -= dt;
      updateAutoBar('autoBar', 1 - autoRemaining / autoTotal);
      if (autoRemaining <= 0) {
        if (appPhase === 'victory') advanceAfterWin();
        else restartAfterFail();
      }
    }

    if (appPhase !== 'paused') updateFx(dt);
    syncHeaderButtons(false);
    render(visualTime);
    requestAnimationFrame(frame);
  }

  /* ---------- 初始化 ---------- */

  function init() {
    bindInputs();
    syncHud(true);
    syncHeaderButtons(true);
    resizeCanvas();
    if (window.ResizeObserver) {
      const observer = new ResizeObserver(function () { resizeCanvas(); });
      observer.observe(playfield);
    }
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', resizeCanvas);
    showMenu();
    requestAnimationFrame(frame);
  }

  // 供自动化测试与调试使用
  window.__catGame = {
    get state() { return state; },
    get phase() { return appPhase; },
    get equippedSkin() { return skinState.equipped; },
    get unlockedSkins() { return skinState.unlocked.slice(); },
    get soundEnabled() { return soundEnabled; },
    get introRemaining() { return introRemaining; },
    get autoRemaining() { return autoRemaining; },
    startGame: startGame,
    finishIntro: finishIntro,
    advanceAfterWin: advanceAfterWin,
    restartAfterFail: restartAfterFail,
    pauseGame: pauseGame,
    resumeGame: resumeGame,
    togglePause: togglePause,
    restartFromPause: restartFromPause,
    goHome: goHome,
    jumpToLevel: jumpToLevel,
    debugSelectSkin: function (id) {
      if (!selectSkin(id)) return false;
      if (appPhase === 'menu') selectSkinFromMenu(id);
      return true;
    },
    debugUnlockAllSkins: function () {
      unlockAllSkins();
      if (appPhase === 'menu') showMenu();
    },
    syncHud: function () { syncHud(true); }
  };

  init();
})();
