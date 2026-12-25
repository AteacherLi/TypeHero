(() => {
  'use strict';

  // ---------- 基础配置 ----------
  const W = 480;
  const H = 720;
  const LEFT = 18;
  const RIGHT = 462;
  const FLOOR = 702;
  const SPAWN_Y = 74;
  const DANGER_Y = 132;
  const GRAVITY = 1700;
  const STEP = 1 / 120;
  const MAX_DROP_LEVEL = 3;
  const DANGER_LIMIT = 1.8;
  const DROP_COOLDOWN = 0.42;
  const MOVE_SPEED = 330;
  const MAX_SPEED = 2400;

  const ANIMALS = [
    { emoji: '🐣', name: '破壳鸡', r: 18, light: '#FFF7C7', color: '#FFE070', dark: '#F5BE3B' },
    { emoji: '🐤', name: '小黄鸡', r: 23, light: '#FFF3B8', color: '#FFD447', dark: '#F0AC25' },
    { emoji: '🐥', name: '小雏鸡', r: 28, light: '#FFE8A3', color: '#FFC857', dark: '#EE9C2E' },
    { emoji: '🐔', name: '小母鸡', r: 34, light: '#FFD8B5', color: '#FFAB73', dark: '#E8844A' },
    { emoji: '🦆', name: '小鸭子', r: 41, light: '#D9F1FF', color: '#9AD9F8', dark: '#5FB4E1' },
    { emoji: '🐧', name: '小企鹅', r: 49, light: '#E4E9FF', color: '#A9B9FF', dark: '#7389E8' },
    { emoji: '🦉', name: '猫头鹰', r: 58, light: '#FFE1EC', color: '#FFB4D2', dark: '#E88AB2' },
    { emoji: '🦜', name: '小鹦鹉', r: 68, light: '#D6F7EA', color: '#8FE3C3', dark: '#4FC29E' },
    { emoji: '🦢', name: '白天鹅', r: 79, light: '#F0E5FF', color: '#D3BEFF', dark: '#A78BEB' },
    { emoji: '🦚', name: '孔雀', r: 90, light: '#D5FAF8', color: '#7FE8E1', dark: '#3FC3BD' },
    { emoji: '🐉', name: '小神龙', r: 102, light: '#FFDCD2', color: '#FFA08E', dark: '#E8675A' },
  ];
  const MAX_LEVEL = ANIMALS.length - 1;
  // MERGE_SCORE[n]：合成 n 级动物时获得的分数
  const MERGE_SCORE = [0, 10, 20, 30, 50, 80, 120, 180, 260, 360, 500, 700];
  const MAX_MERGE_BONUS = 1000;
  const DROP_WEIGHTS = [0.35, 0.3, 0.22, 0.13];

  // ---------- DOM ----------
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const bestEl = document.getElementById('best');
  const nextBadge = document.getElementById('nextBadge');
  const chainList = document.getElementById('chainList');
  const coach = document.getElementById('coach');
  const overlay = document.getElementById('overlay');
  const finalScoreEl = document.getElementById('finalScore');
  const newRecordEl = document.getElementById('newRecord');
  const restartBtn = document.getElementById('restartBtn');
  const muteBtn = document.getElementById('muteBtn');

  // ---------- 工具 ----------
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const formatNumber = (n) => n.toLocaleString('zh-CN');
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeOutBack = (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };

  function roundedRectPath(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function loadFlag(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value === '1';
    } catch {
      return fallback;
    }
  }

  function saveFlag(key, value) {
    try {
      localStorage.setItem(key, value ? '1' : '0');
    } catch {
      /* 忽略隐私模式下的存储失败 */
    }
  }

  function loadBest() {
    try {
      const value = Number.parseInt(localStorage.getItem('merge-babies-best') || '0', 10);
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch {
      return 0;
    }
  }

  function saveBest() {
    try {
      localStorage.setItem('merge-babies-best', String(best));
    } catch {
      /* 忽略隐私模式下的存储失败 */
    }
  }

  // ---------- 状态 ----------
  let dpr = 1;
  let state = 'playing';
  let balls = [];
  let nextBallId = 1;
  let score = 0;
  let best = loadBest();
  let bestAtStart = best;
  let currentLevel = 0;
  let nextLevel = 0;
  let targetX = W / 2;
  let previewX = W / 2;
  let dropCooldown = 0;
  let dangerTimer = 0;
  let accumulator = 0;
  let lastTime = 0;
  let overAt = 0;
  let coachDismissed = false;
  let pointerActive = false;
  let soundOn = loadFlag('merge-babies-sound', true);

  let particles = [];
  let floaters = [];
  let rings = [];
  const shake = { time: 0, dur: 0, mag: 0 };
  const keys = new Set();

  // ---------- 音效（WebAudio，无外部资源） ----------
  let audioCtx = null;

  function ensureAudio() {
    if (!soundOn) return;
    try {
      if (!audioCtx) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) return;
        audioCtx = new AudioCtor();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    } catch {
      /* 音频不可用时静默降级 */
    }
  }

  function tone(freq, dur, { type = 'sine', vol = 0.04, when = 0, slideTo = null } = {}) {
    if (!soundOn || !audioCtx) return;
    try {
      const t0 = audioCtx.currentTime + when;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.015, dur * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch {
      /* 忽略音频节点创建失败 */
    }
  }

  const MERGE_NOTES = [523.25, 587.33, 659.25, 783.99, 880, 987.77, 1046.5, 1174.66, 1318.51, 1567.98, 1760];

  function playDropSound() {
    tone(520, 0.09, { type: 'sine', vol: 0.028, slideTo: 290 });
  }

  function playMergeSound(level) {
    const note = MERGE_NOTES[Math.min(level, MERGE_NOTES.length - 1)];
    tone(note, 0.17, { type: 'triangle', vol: 0.055 });
    tone(note * 1.5, 0.2, { type: 'sine', vol: 0.035, when: 0.06 });
    if (level >= MAX_LEVEL) {
      tone(note * 2, 0.24, { type: 'triangle', vol: 0.04, when: 0.12 });
    }
  }

  function playGameOverSound() {
    [392, 329.63, 261.63].forEach((freq, i) => {
      tone(freq, 0.26, { type: 'triangle', vol: 0.05, when: i * 0.14 });
    });
  }

  function updateMuteButton() {
    muteBtn.textContent = soundOn ? '🔊' : '🔇';
    const label = soundOn ? '关闭音效' : '开启音效';
    muteBtn.setAttribute('aria-label', label);
    muteBtn.title = label;
    muteBtn.classList.toggle('muted', !soundOn);
  }

  // ---------- 画布 ----------
  function setupCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---------- 游戏逻辑 ----------
  function pickDropLevel() {
    const roll = Math.random();
    let sum = 0;
    for (let i = 0; i < DROP_WEIGHTS.length; i++) {
      sum += DROP_WEIGHTS[i];
      if (roll < sum) return i;
    }
    return MAX_DROP_LEVEL;
  }

  function clampBallX(x, r) {
    return clamp(x, LEFT + r, RIGHT - r);
  }

  function makeBall(level, x, y, vx, vy) {
    const r = ANIMALS[level].r;
    return {
      id: nextBallId++,
      level,
      r,
      mass: r * r,
      x: clampBallX(x, r),
      y,
      vx,
      vy,
      age: 0,
      dead: false,
    };
  }

  function buildChain() {
    const fragment = document.createDocumentFragment();
    ANIMALS.forEach((animal, i) => {
      const li = document.createElement('li');
      li.className = 'chain-item';
      li.title = `${animal.name}（${i + 1} 级）`;
      if (i === MAX_LEVEL) li.classList.add('chain-final');

      const dot = document.createElement('span');
      dot.className = 'chain-dot';
      dot.textContent = animal.emoji;
      dot.style.background = `radial-gradient(circle at 35% 30%, ${animal.light}, ${animal.color} 58%, ${animal.dark})`;
      dot.style.fontSize = `${Math.min(22, 14 + i * 1.1)}px`;

      const name = document.createElement('span');
      name.className = 'chain-name';
      name.textContent = animal.name;

      li.append(dot, name);
      fragment.append(li);
    });
    chainList.append(fragment);
  }

  function updateScoreText() {
    scoreEl.textContent = formatNumber(score);
    bestEl.textContent = formatNumber(best);
  }

  function updateNextBadge(animate = false) {
    const animal = ANIMALS[nextLevel];
    nextBadge.textContent = animal.emoji;
    nextBadge.style.background = `radial-gradient(circle at 35% 30%, ${animal.light}, ${animal.color} 58%, ${animal.dark})`;
    nextBadge.style.fontSize = `${clamp(20 + nextLevel * 1.5, 20, 27)}px`;
    if (animate) {
      nextBadge.classList.remove('bump');
      void nextBadge.offsetWidth;
      nextBadge.classList.add('bump');
    }
  }

  function addScore(points) {
    score += points;
    if (score > best) {
      best = score;
      saveBest();
    }
    updateScoreText();
    if (typeof scoreEl.animate === 'function') {
      scoreEl.animate(
        [{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }],
        { duration: 190, easing: 'ease-out' }
      );
    }
  }

  function startGame() {
    balls = [];
    particles = [];
    floaters = [];
    rings = [];
    nextBallId = 1;
    score = 0;
    bestAtStart = best;
    dangerTimer = 0;
    dropCooldown = 0;
    accumulator = 0;
    shake.time = 0;
    state = 'playing';
    currentLevel = pickDropLevel();
    nextLevel = pickDropLevel();
    targetX = W / 2;
    previewX = W / 2;
    keys.clear();
    pointerActive = false;
    coachDismissed = false;
    coach.classList.remove('hidden');
    overlay.classList.remove('show');
    overlay.setAttribute('aria-hidden', 'true');
    newRecordEl.hidden = true;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    updateScoreText();
    updateNextBadge(false);
  }

  function drop() {
    if (state !== 'playing' || dropCooldown > 0) return;
    ensureAudio();
    const animal = ANIMALS[currentLevel];
    const x = clampBallX(targetX, animal.r);
    balls.push(makeBall(currentLevel, x, SPAWN_Y, 0, 60));
    dropCooldown = DROP_COOLDOWN;
    currentLevel = nextLevel;
    nextLevel = pickDropLevel();
    targetX = clampBallX(targetX, ANIMALS[currentLevel].r);
    updateNextBadge(true);
    if (!coachDismissed) {
      coachDismissed = true;
      coach.classList.add('hidden');
    }
    playDropSound();
  }

  function endGame() {
    if (state !== 'playing') return;
    state = 'over';
    overAt = performance.now();
    finalScoreEl.textContent = formatNumber(score);
    newRecordEl.hidden = !(score > bestAtStart);
    overlay.classList.add('show');
    overlay.setAttribute('aria-hidden', 'false');
    addShake(8, 0.4);
    playGameOverSound();
    window.setTimeout(() => {
      if (state === 'over') {
        try {
          restartBtn.focus({ preventScroll: true });
        } catch {
          /* 忽略旧浏览器的 focus 参数问题 */
        }
      }
    }, 320);
  }

  function updateDanger(dt) {
    let danger = false;
    for (const b of balls) {
      if (b.age > 0.9 && b.y - b.r < DANGER_Y) {
        danger = true;
        break;
      }
    }
    if (danger) dangerTimer = Math.min(dangerTimer + dt, DANGER_LIMIT + 1);
    else dangerTimer = Math.max(0, dangerTimer - dt * 2.2);
    if (dangerTimer >= DANGER_LIMIT) endGame();
  }

  function updateEffects(dt) {
    for (const p of particles) {
      p.life -= dt;
      p.vy += 420 * dt;
      p.vx *= 1 - 1.2 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    particles = particles.filter((p) => p.life > 0);

    for (const f of floaters) {
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= 1 - 1.1 * dt;
    }
    floaters = floaters.filter((f) => f.life > 0);

    for (const ring of rings) ring.life -= dt;
    rings = rings.filter((ring) => ring.life > 0);

    if (shake.time > 0) shake.time = Math.max(0, shake.time - dt);
  }

  function addShake(mag, dur) {
    const current = shake.dur > 0 ? shake.mag * (shake.time / shake.dur) : 0;
    if (mag >= current) {
      shake.mag = mag;
      shake.dur = dur;
      shake.time = dur;
    }
  }

  function burst(x, y, level, count) {
    const animal = ANIMALS[level];
    const palette = [animal.light, animal.color, animal.dark];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 160 + level * 6;
      const life = 0.4 + Math.random() * 0.35;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 45,
        life,
        maxLife: life,
        size: 2.5 + Math.random() * 3.5,
        color: palette[i % palette.length],
      });
    }
  }

  function mergeBalls(a, b) {
    if (a.dead || b.dead) return;
    a.dead = true;
    b.dead = true;

    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;

    if (a.level >= MAX_LEVEL) {
      const points = MAX_MERGE_BONUS;
      addScore(points);
      const animal = ANIMALS[MAX_LEVEL];
      burst(midX, midY, MAX_LEVEL, 30);
      rings.push({
        x: midX,
        y: midY,
        r0: animal.r * 0.5,
        r1: animal.r * 1.9,
        life: 0.55,
        maxLife: 0.55,
        color: animal.color,
        width: 7,
      });
      floaters.push({
        x: midX,
        y: midY - animal.r * 0.35,
        vy: -55,
        life: 1.15,
        text: `神龙降临 +${points}`,
        color: '#d4553f',
        size: 22,
      });
      addShake(10, 0.45);
      playMergeSound(MAX_LEVEL);
      return;
    }

    const level = a.level + 1;
    const info = ANIMALS[level];
    const newX = clampBallX(midX, info.r);
    const newY = Math.min(midY, FLOOR - info.r);
    const newBall = makeBall(
      level,
      newX,
      newY,
      clamp(((a.vx + b.vx) / 2) * 0.45, -250, 250),
      Math.min(((a.vy + b.vy) / 2) * 0.3, 60) - 70
    );
    balls.push(newBall);

    const points = MERGE_SCORE[level] || level * 50;
    addScore(points);

    burst(newX, newY, level, 9 + level);
    rings.push({
      x: newX,
      y: newY,
      r0: info.r * 0.55,
      r1: info.r * 1.45,
      life: 0.36,
      maxLife: 0.36,
      color: info.light,
      width: Math.max(3, info.r * 0.07),
    });
    floaters.push({
      x: newX,
      y: newY - info.r * 0.55,
      vy: -58,
      life: 0.95,
      text: `+${points}`,
      color: info.dark,
      size: Math.max(17, Math.min(28, info.r * 0.48)),
    });
    addShake(2 + level * 0.45, 0.2);
    playMergeSound(level);
  }

  // ---------- 物理 ----------
  function constrainWalls(b) {
    if (b.x - b.r < LEFT) {
      b.x = LEFT + b.r;
      if (b.vx < 0) b.vx = -b.vx * 0.05;
    }
    if (b.x + b.r > RIGHT) {
      b.x = RIGHT - b.r;
      if (b.vx > 0) b.vx = -b.vx * 0.05;
    }
    if (b.y + b.r > FLOOR) {
      b.y = FLOOR - b.r;
      if (b.vy > 0) b.vy = -b.vy * 0.05;
    }
  }

  function resolvePair(a, b) {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const sumR = a.r + b.r;
    const distSq = dx * dx + dy * dy;
    if (distSq >= sumR * sumR) return false;

    let dist = Math.sqrt(distSq);
    if (dist < 0.0001) {
      dx = (Math.random() - 0.5) * 0.02;
      dy = -1;
      dist = 1;
    }

    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = sumR - dist;
    const invA = 1 / a.mass;
    const invB = 1 / b.mass;
    const invSum = invA + invB;

    const correction = (Math.max(overlap - 0.15, 0) * 0.8) / invSum;
    a.x -= nx * correction * invA;
    a.y -= ny * correction * invA;
    b.x += nx * correction * invB;
    b.y += ny * correction * invB;

    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const restitution = a.level === b.level ? 0 : 0.06;
      const impulse = (-(1 + restitution) * vn) / invSum;
      a.vx -= impulse * nx * invA;
      a.vy -= impulse * ny * invA;
      b.vx += impulse * nx * invB;
      b.vy += impulse * ny * invB;

      const tx = -ny;
      const ty = nx;
      const vt = rvx * tx + rvy * ty;
      const friction = (-vt * 0.08) / invSum;
      a.vx -= friction * tx * invA;
      a.vy -= friction * ty * invA;
      b.vx += friction * tx * invB;
      b.vy += friction * ty * invB;
    }
    return true;
  }

  function simStep(dt) {
    for (const b of balls) {
      if (b.dead) continue;
      b.age += dt;
      b.vy += GRAVITY * dt;
      b.vx *= 1 - 0.12 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }

    const candidates = [];
    const queued = new Set();
    const iterations = 5;

    for (let it = 0; it < iterations; it++) {
      for (const b of balls) {
        if (!b.dead) constrainWalls(b);
      }
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        if (a.dead) continue;
        for (let j = i + 1; j < balls.length; j++) {
          const b = balls[j];
          if (b.dead) continue;
          if (resolvePair(a, b) && a.level === b.level && a.age > 0.06 && b.age > 0.06) {
            const key = `${a.id}_${b.id}`;
            if (!queued.has(key)) {
              queued.add(key);
              candidates.push([a, b]);
            }
          }
        }
      }
    }

    for (const b of balls) {
      if (b.dead) continue;
      // 碰撞求解后做最后一次边界约束，避免把动物挤出场地
      constrainWalls(b);
      if (b.y + b.r >= FLOOR - 0.6) b.vx *= 1 - 6 * dt;
      if (b.x - b.r <= LEFT + 0.6 || b.x + b.r >= RIGHT - 0.6) b.vy *= 1 - 1.5 * dt;
      const speedSq = b.vx * b.vx + b.vy * b.vy;
      if (speedSq > MAX_SPEED * MAX_SPEED) {
        const scale = MAX_SPEED / Math.sqrt(speedSq);
        b.vx *= scale;
        b.vy *= scale;
      }
    }

    for (const [a, b] of candidates) {
      if (!a.dead && !b.dead) mergeBalls(a, b);
    }
    balls = balls.filter((b) => !b.dead);

    if (state === 'playing') updateDanger(dt);
  }

  // ---------- 渲染 ----------
  function drawBackground() {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fffaf0');
    bg.addColorStop(0.55, '#ffeed8');
    bg.addColorStop(1, '#ffe3c8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    roundedRectPath(ctx, 0, 0, W, H, 30);
    ctx.clip();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.beginPath();
    ctx.arc(70, 100, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 208, 150, 0.25)';
    ctx.beginPath();
    ctx.arc(438, 640, 150, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 225, 235, 0.3)';
    ctx.beginPath();
    ctx.arc(405, 60, 80, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(202, 150, 100, 0.15)';
    for (let row = 0; row < 13; row++) {
      for (let col = 0; col < 9; col++) {
        const x = 30 + col * 54 + (row % 2 ? 27 : 0);
        const y = 46 + row * 54;
        ctx.beginPath();
        ctx.arc(x, y, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawArena() {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(LEFT, 0, RIGHT - LEFT, FLOOR);

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(183, 130, 88, 0.24)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(LEFT, 0);
    ctx.lineTo(LEFT, FLOOR);
    ctx.lineTo(RIGHT, FLOOR);
    ctx.lineTo(RIGHT, 0);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(LEFT + 3, 0);
    ctx.lineTo(LEFT + 3, FLOOR - 3);
    ctx.lineTo(RIGHT - 3, FLOOR - 3);
    ctx.lineTo(RIGHT - 3, 0);
    ctx.stroke();
    ctx.restore();
  }

  function drawDangerLine(time) {
    const active = state === 'playing' && dangerTimer > 0;
    const ratio = clamp(dangerTimer / DANGER_LIMIT, 0, 1);
    const pulse = active ? Math.sin(time * 10) * 0.07 * (0.4 + ratio) : 0;
    const alpha = clamp(0.4 + ratio * 0.5 + pulse, 0.2, 1);

    ctx.save();
    if (active) {
      const glow = ctx.createLinearGradient(0, 0, 0, DANGER_Y + 34);
      glow.addColorStop(0, `rgba(255, 92, 82, ${0.1 + ratio * 0.14})`);
      glow.addColorStop(1, 'rgba(255, 92, 82, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(LEFT, 0, RIGHT - LEFT, DANGER_Y + 34);
    }

    ctx.strokeStyle = `rgba(235, 82, 74, ${alpha})`;
    ctx.lineWidth = active ? 3 : 2;
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = active ? -time * 38 : 0;
    ctx.beginPath();
    ctx.moveTo(LEFT + 3, DANGER_Y);
    ctx.lineTo(RIGHT - 3, DANGER_Y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = '700 13px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = `rgba(212, 66, 58, ${0.62 + ratio * 0.34})`;
    ctx.fillText('危险线', RIGHT - 10, DANGER_Y - 13);
    ctx.restore();
  }

  function drawGuide(time) {
    if (state !== 'playing') return;
    const r = ANIMALS[currentLevel].r;
    ctx.save();
    ctx.strokeStyle = 'rgba(150, 100, 65, 0.25)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.setLineDash([3, 9]);
    ctx.lineDashOffset = (time * 36) % 12;
    ctx.beginPath();
    ctx.moveTo(previewX, SPAWN_Y + r + 13);
    ctx.lineTo(previewX, FLOOR - 4);
    ctx.stroke();
    ctx.restore();
  }

  function drawAnimalShape(level, x, y, r, scale = 1, alpha = 1) {
    if (scale <= 0.001 || alpha <= 0) return;
    const animal = ANIMALS[level];

    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    const gradient = ctx.createRadialGradient(-r * 0.34, -r * 0.4, r * 0.08, 0, 0, r * 1.06);
    gradient.addColorStop(0, animal.light);
    gradient.addColorStop(0.55, animal.color);
    gradient.addColorStop(1, animal.dark);

    ctx.save();
    ctx.shadowColor = 'rgba(105, 62, 28, 0.3)';
    ctx.shadowBlur = Math.max(6, r * 0.24);
    ctx.shadowOffsetY = Math.max(3, r * 0.11);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.restore();

    ctx.lineWidth = Math.max(1.8, r * 0.055);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.42, r * 0.33, r * 0.18, -0.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fill();

    ctx.font = `${Math.round(r * 1.36)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(animal.emoji, 0, r * 0.04);
    ctx.restore();
  }

  function drawDropper(time) {
    if (state !== 'playing') return;
    const wobble = Math.sin(time * 2.6) * 3;
    const y = SPAWN_Y + wobble;
    const r = ANIMALS[currentLevel].r;
    const dim = dropCooldown > 0 ? 0.5 : 1;

    ctx.save();
    ctx.globalAlpha = dim;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.arc(previewX, y, r + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    drawAnimalShape(currentLevel, previewX, y, r, 1, 1);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(previewX - 7, y - r - 20);
    ctx.lineTo(previewX, y - r - 12);
    ctx.lineTo(previewX + 7, y - r - 20);
    ctx.stroke();
    ctx.restore();
  }

  function drawEffects() {
    for (const ring of rings) {
      if (ring.life <= 0) continue;
      const progress = 1 - ring.life / ring.maxLife;
      const radius = ring.r0 + (ring.r1 - ring.r0) * easeOutCubic(progress);
      ctx.save();
      ctx.globalAlpha = clamp(ring.life / ring.maxLife, 0, 1);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.width * (1 - progress * 0.5);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const f of floaters) {
      const alpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${f.size}px "Nunito", "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  function render(time) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawBackground();

    ctx.save();
    roundedRectPath(ctx, 0, 0, W, H, 30);
    ctx.clip();

    let shakeX = 0;
    let shakeY = 0;
    if (shake.time > 0 && shake.dur > 0) {
      const k = shake.time / shake.dur;
      shakeX = (Math.random() * 2 - 1) * shake.mag * k;
      shakeY = (Math.random() * 2 - 1) * shake.mag * k;
    }
    ctx.translate(shakeX, shakeY);

    drawArena();
    drawDangerLine(time);
    drawGuide(time);

    for (const b of balls) {
      const pop = b.age < 0.24 ? easeOutBack(b.age / 0.24) : 1;
      drawAnimalShape(b.level, b.x, b.y, b.r, pop, 1);
    }

    drawDropper(time);
    drawEffects();
    ctx.restore();
  }

  // ---------- 输入 ----------
  function setTargetFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const x = ((event.clientX - rect.left) / rect.width) * W;
    targetX = clampBallX(x, ANIMALS[currentLevel].r);
  }

  function bindEvents() {
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Space') {
        event.preventDefault();
        if (event.repeat) return;
        ensureAudio();
        if (state === 'over') {
          if (performance.now() - overAt > 350) startGame();
        } else {
          drop();
        }
        return;
      }

      if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
        event.preventDefault();
        keys.add('left');
      } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
        event.preventDefault();
        keys.add('right');
      } else if (event.code === 'KeyR') {
        if (!event.repeat) {
          ensureAudio();
          startGame();
        }
      }
    });

    window.addEventListener('keyup', (event) => {
      if (event.code === 'ArrowLeft' || event.code === 'KeyA') keys.delete('left');
      if (event.code === 'ArrowRight' || event.code === 'KeyD') keys.delete('right');
    });

    window.addEventListener('blur', () => {
      keys.clear();
      pointerActive = false;
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        keys.clear();
        pointerActive = false;
      } else {
        lastTime = performance.now();
        accumulator = 0;
      }
    });

    canvas.addEventListener('pointerdown', (event) => {
      ensureAudio();
      if (state !== 'playing') return;
      pointerActive = true;
      setTargetFromEvent(event);
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        /* 忽略捕获失败 */
      }
    });

    canvas.addEventListener('pointermove', (event) => {
      if (state !== 'playing') return;
      if (event.pointerType === 'mouse' || pointerActive) setTargetFromEvent(event);
    });

    canvas.addEventListener('pointerup', (event) => {
      if (!pointerActive) return;
      pointerActive = false;
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {
        /* 忽略释放失败 */
      }
      if (state === 'playing') {
        setTargetFromEvent(event);
        drop();
      }
    });

    canvas.addEventListener('pointercancel', () => {
      pointerActive = false;
    });

    canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    restartBtn.addEventListener('click', () => {
      ensureAudio();
      startGame();
    });

    muteBtn.addEventListener('click', () => {
      soundOn = !soundOn;
      saveFlag('merge-babies-sound', soundOn);
      updateMuteButton();
      if (soundOn) {
        ensureAudio();
        tone(660, 0.09, { type: 'triangle', vol: 0.04 });
      }
      muteBtn.blur();
    });
  }

  // ---------- 主循环 ----------
  function frame(now) {
    const dt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.05);
    lastTime = now;

    if (state === 'playing') {
      const dir = (keys.has('left') ? -1 : 0) + (keys.has('right') ? 1 : 0);
      if (dir !== 0) {
        targetX = clampBallX(targetX + dir * MOVE_SPEED * dt, ANIMALS[currentLevel].r);
      }
      if (dropCooldown > 0) dropCooldown = Math.max(0, dropCooldown - dt);

      accumulator += dt;
      let steps = 0;
      while (accumulator >= STEP && steps < 8 && state === 'playing') {
        simStep(STEP);
        accumulator -= STEP;
        steps++;
      }
      if (steps >= 8) accumulator = 0;
    }

    previewX += (targetX - previewX) * Math.min(1, dt * 24);
    updateEffects(dt);
    render(now / 1000);
    window.requestAnimationFrame(frame);
  }

  function init() {
    buildChain();
    setupCanvas();
    bindEvents();
    updateMuteButton();
    startGame();
    lastTime = performance.now();
    window.requestAnimationFrame(frame);

    // 仅在地址栏带 ?debug 时暴露调试接口，便于自动化测试
    if (new URLSearchParams(window.location.search).has('debug')) {
      window.__mergeGame = {
        getState: () => ({
          state,
          score,
          best,
          currentLevel,
          nextLevel,
          targetX,
          dangerTimer,
          dropCooldown,
          balls: balls.map((b) => ({
            level: b.level,
            x: b.x,
            y: b.y,
            vx: b.vx,
            vy: b.vy,
            r: b.r,
            age: b.age,
          })),
        }),
        drop,
        startGame,
        setTargetX: (x) => {
          targetX = clampBallX(Number(x) || W / 2, ANIMALS[currentLevel].r);
        },
        forceBall: (level, x, y) => {
          const safeLevel = clamp(Number(level) || 0, 0, MAX_LEVEL);
          balls.push(makeBall(safeLevel, Number(x) || W / 2, Number(y) || 300, 0, 0));
        },
      };
    }
  }

  init();
})();
