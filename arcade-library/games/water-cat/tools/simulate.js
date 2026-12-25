/* 用自动玩家模拟 10 关难度，帮助校准数值。运行：node tools/simulate.js [每关局数] */
'use strict';

const path = require('node:path');
const Core = require(path.join(__dirname, '..', 'game-core.js'));

const W = Core.WORLD;
const DT = 1 / 120;

// 调整数值时可通过环境变量临时覆盖所有关卡参数，例如：
// SIM_OVERRIDE='{"aim":1,"aimRadius":20,"cloneMin":10,"cloneMax":28,"drift":0}' node tools/simulate.js 10
if (process.env.SIM_OVERRIDE) {
  try {
    const override = JSON.parse(process.env.SIM_OVERRIDE);
    for (const cfg of Core.LEVELS) Object.assign(cfg, override);
  } catch (err) {
    console.error('SIM_OVERRIDE 不是合法 JSON:', err.message);
    process.exit(2);
  }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function predictBalloonX(balloon) {
  let x = balloon.x;
  let drift = balloon.drift;
  let remaining = Math.max(0, balloon.life - balloon.age);
  while (remaining > 1e-9 && drift !== 0) {
    if (drift > 0) {
      const toWall = (W.W - 48 - x) / drift;
      if (toWall >= remaining) {
        x += drift * remaining;
        remaining = 0;
      } else {
        x = W.W - 48;
        remaining -= toWall;
        drift = -drift;
      }
    } else {
      const toWall = (x - 48) / -drift;
      if (toWall >= remaining) {
        x += drift * remaining;
        remaining = 0;
      } else {
        x = 48;
        remaining -= toWall;
        drift = -drift;
      }
    }
  }
  return x;
}

function buildThreats(state, includeFloating) {
  const cfg = state.levelConfig;
  const catRect = Core.getCatRect(state.cat.x, state.levelIndex);
  const catTop = catRect.y;
  const catBottom = catRect.y + catRect.h;
  const threats = [];
  for (const b of state.balloons) {
    const hitRadius = Math.max(10, b.radius - 2);
    let x;
    let tEnter;
    let tExit;
    if (b.state === 'falling') {
      x = b.x;
      tEnter = (catTop - hitRadius - b.y) / cfg.fallSpeed;
      tExit = (catBottom + hitRadius - b.y) / cfg.fallSpeed;
    } else if (includeFloating) {
      x = predictBalloonX(b);
      const remaining = Math.max(0, b.life - b.age);
      tEnter = remaining + (catTop - hitRadius - b.y) / cfg.fallSpeed;
      tExit = remaining + (catBottom + hitRadius - b.y) / cfg.fallSpeed;
    } else {
      continue;
    }
    threats.push({ x, halfWidth: catRect.w / 2 + hitRadius + 4, tEnter, tExit });
  }
  return threats;
}

function botTarget(state, threats, step, offsetX) {
  const catX = state.cat.x;
  let best = catX;
  let bestScore = -Infinity;
  for (let raw = W.CAT_MIN_X; raw <= W.CAT_MAX_X + 0.01; raw += step) {
    const cx = Math.max(W.CAT_MIN_X, Math.min(W.CAT_MAX_X, raw + offsetX));
    const travel = Math.abs(cx - catX) / W.CAT_SPEED;
    let nextDanger = Infinity;
    let arrivingDuringDanger = false;
    for (const t of threats) {
      if (Math.abs(cx - t.x) > t.halfWidth) continue;
      if (travel >= t.tEnter && travel <= t.tExit) {
        arrivingDuringDanger = true;
        break;
      }
      if (t.tEnter > travel) nextDanger = Math.min(nextDanger, t.tEnter - travel);
      else if (t.tExit > travel) {
        arrivingDuringDanger = true;
        break;
      }
    }
    let safety = arrivingDuringDanger ? -1 : nextDanger === Infinity ? 4 : Math.min(nextDanger, 4);
    let score = safety - travel * 0.18;
    if (arrivingDuringDanger) score = -10 - travel;
    if (score > bestScore + 1e-9) {
      bestScore = score;
      best = cx;
    }
  }
  return best;
}

function runLevel(levelIndex, seed, botMode) {
  const state = Core.createState();
  state.rng = mulberry32(seed);
  Core.startRun(state);
  for (let i = 0; i < levelIndex; i += 1) Core.nextLevel(state);
  state.events = [];

  const expert = botMode === 'expert';
  const botEnabled = botMode !== 'idle';
  let target = state.cat.x;
  let offsetX = 0;
  let peak = 0;
  let time = 0;
  let result = null;
  let redirectAt = 0;
  let threatSignature = '';

  while (time < 180) {
    let input = { left: false, right: false, pointerX: null };
    if (botEnabled) {
      const threats = buildThreats(state, expert);
      const signature = threats.map((t) => `${t.x.toFixed(0)}:${t.tEnter.toFixed(2)}`).join('|');
      if (signature !== threatSignature || time >= redirectAt) {
        threatSignature = signature;
        if (!expert) offsetX = (state.rng() * 2 - 1) * 26;
        target = botTarget(state, threats, expert ? 16 : 28, offsetX);
        redirectAt = time + (expert ? 0.15 : 0.28);
      }
      input.pointerX = target;
    }
    Core.update(state, DT, input);
    time += DT;
    peak = Math.max(peak, state.balloons.length);
    const events = Core.drainEvents(state);
    for (const ev of events) {
      if (ev.type === 'win') result = { type: 'win', coins: ev.coins };
      if (ev.type === 'fail') result = { type: 'fail', coins: state.coins };
    }
    if (result) break;
  }
  return {
    result: result || { type: 'timeout', coins: state.coins },
    coins: state.coins,
    hits: state.stats.hits,
    landed: state.stats.landed,
    blocked: state.stats.blocked,
    spawned: state.totalSpawned,
    time,
    peak
  };
}

function summarize(runs) {
  const n = runs.length;
  const wins = runs.filter((r) => r.result.type === 'win').length;
  const avg = (pick) => runs.reduce((sum, r) => sum + pick(r), 0) / n;
  const winTimes = runs.filter((r) => r.result.type === 'win').map((r) => r.time);
  return {
    winRate: (wins / n * 100).toFixed(1) + '%',
    avgHits: avg((r) => r.hits).toFixed(2),
    avgTime: (winTimes.length ? winTimes.reduce((a, b) => a + b, 0) / winTimes.length : avg((r) => r.time)).toFixed(1) + 's',
    avgSpawned: avg((r) => r.spawned).toFixed(0),
    peak: Math.max(...runs.map((r) => r.peak))
  };
}

function main() {
  const runsPerLevel = Math.max(1, Number(process.argv[2] || 20));
  const rows = [];
  for (let i = 0; i < Core.LEVELS.length; i += 1) {
    const modes = { expert: [], casual: [], idle: [] };
    for (let k = 0; k < runsPerLevel; k += 1) {
      for (const mode of Object.keys(modes)) {
        modes[mode].push(runLevel(i, 1000 + i * 1000 + k, mode));
      }
    }
    const cfg = Core.LEVELS[i];
    const expert = summarize(modes.expert);
    const casual = summarize(modes.casual);
    const idle = summarize(modes.idle);
    rows.push({
      lv: i + 1,
      name: cfg.name,
      gap: cfg.spawnGap,
      gen: cfg.maxGen,
      speed: cfg.fallSpeed,
      aim: cfg.aim,
      expert: expert.winRate,
      eHits: expert.avgHits,
      eTime: expert.avgTime,
      casual: casual.winRate,
      cHits: casual.avgHits,
      cTime: casual.avgTime,
      idle: idle.winRate,
      iHits: idle.avgHits,
      iTime: idle.avgTime,
      peak: expert.peak
    });
  }
  console.table(rows);
  for (const mode of ['expert', 'casual', 'idle']) {
    let completed = 0;
    let levelsCleared = 0;
    let totalHits = 0;
    for (let k = 0; k < runsPerLevel; k += 1) {
      let cleared = 0;
      let hits = 0;
      for (let i = 0; i < Core.LEVELS.length; i += 1) {
        const r = runLevel(i, 50000 + k * 100 + i, mode);
        hits += r.hits;
        if (r.result.type !== 'win') break;
        cleared += 1;
      }
      if (cleared === Core.LEVELS.length) completed += 1;
      levelsCleared += cleared;
      totalHits += hits;
    }
    console.log(`[${mode}] 10 关连打通关率: ${(completed / runsPerLevel * 100).toFixed(1)}%  平均通关层数: ${(levelsCleared / runsPerLevel).toFixed(2)}/10`);
  }
}

main();
