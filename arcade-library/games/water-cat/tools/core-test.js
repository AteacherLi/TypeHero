/* 核心规则单元测试（纯 Node，不依赖浏览器）。运行：node tools/core-test.js */
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const Core = require(path.join(__dirname, '..', 'game-core.js'));
const W = Core.WORLD;
const DT = 1 / 240;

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

function newRun(levelIndex, seed) {
  const state = Core.createState();
  state.rng = mulberry32(seed);
  Core.startRun(state);
  for (let i = 0; i < levelIndex; i += 1) Core.nextLevel(state);
  state.events = [];
  return state;
}

function step(state, seconds, onEvents) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i += 1) {
    Core.update(state, DT, { left: false, right: false, pointerX: null });
    const events = Core.drainEvents(state);
    if (events.length && onEvents) onEvents(events);
  }
}

function falling(id, x, y, radius) {
  return {
    id: id,
    x: x,
    y: y,
    gen: 0,
    radius: radius || 25,
    state: 'falling',
    age: 1,
    life: 1,
    cloneTimer: WORLD_CLONE,
    drift: 0,
    baseShade: 1,
    shade: 1,
    seed: 0,
    dead: false
  };
}
const WORLD_CLONE = Core.WORLD.CLONE_INTERVAL;

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('PASS  ' + name);
  } catch (err) {
    console.error('FAIL  ' + name);
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

test('共有 10 关，每关参数完整', function () {
  assert.equal(Core.LEVELS.length, 10);
  const names = new Set();
  for (const level of Core.LEVELS) {
    assert.ok(level.name && !names.has(level.name));
    names.add(level.name);
    assert.ok(level.sources >= 2);
    assert.ok(level.maxGen >= 1 && level.maxGen <= 2);
    assert.ok(level.fallSpeed > 0 && level.floatTime > 0 && level.childLife > 0 && level.spawnGap > 0);
    assert.ok(level.aim >= 0 && level.aim <= 1);
  }
  assert.equal(Core.WORLD.MAX_HP, 5);
  assert.equal(Core.WORLD.CLONE_INTERVAL, 0.5);
  assert.equal(Core.WORLD.INVULN > 0.5 && Core.WORLD.INVULN < 1.5, true);
});

test('水球每 0.5 秒克隆一次，并从深变浅后坠落', function () {
  const state = newRun(0, 101);
  const cfg = state.levelConfig;
  state.sourcesRemaining = 1;
  state.spawnTimer = 0;
  state.lastSourceX = -9999;
  let spawnAt = null;
  const cloneRel = [];
  const dropRel = [];
  const rootClones = [];
  step(state, 8, function (events) {
    for (const ev of events) {
      if (ev.type === 'spawn') spawnAt = state.time;
      if (ev.type === 'clone') {
        cloneRel.push(Number((state.time - spawnAt).toFixed(3)));
        const parent = state.balloons.find((b) => b.id === ev.parentId) || state.balloons.find((b) => b.x === ev.x && b.gen === ev.gen);
        const child = state.balloons.find((b) => b.id === ev.childId) || state.balloons.find((b) => b.gen === ev.childGen && b.x === ev.childX);
        if (parent && child) {
          assert.equal(child.gen, parent.gen + 1);
          assert.ok(child.baseShade >= parent.shade - 1e-9, '分身起始颜色不应比母体更深');
          assert.ok(child.radius < parent.radius, '分身应该更小');
          if (child.gen === 1) {
            rootClones.push({ time: state.time - spawnAt, childLife: child.life });
            assert.ok(Math.abs((state.time - spawnAt) - Math.round((state.time - spawnAt) / 0.5) * 0.5) < 0.02, '第一代分身应每 0.5 秒出现');
          }
        }
      }
      if (ev.type === 'drop') {
        dropRel.push(Number((state.time - spawnAt).toFixed(3)));
        const balloon = state.balloons.find((b) => b.id === ev.id);
        if (balloon) assert.equal(balloon.shade, 1, '坠落时颜色应已变为最浅');
      }
    }
  });
  // 进化：第一代分身由母体每 0.5 秒产生一次；母体 life=floatTime
  const expectedClones = Math.floor((cfg.floatTime - 1e-9) / 0.5);
  assert.equal(cloneRel.length, expectedClones, '母体在寿命内每 0.5 秒克隆一次');
  assert.ok(rootClones.length === expectedClones);
  assert.ok(rootClones.every((c) => c.childLife === cfg.childLife));
  for (let i = 0; i < rootClones.length; i += 1) {
    assert.ok(Math.abs(rootClones[i].time - (i + 1) * 0.5) < 0.02, '第一次克隆应在出生后 0.5 秒');
  }
  // 母体坠落时间
  assert.ok(dropRel.some((t) => Math.abs(t - cfg.floatTime) < 0.02), '母体在 floatTime 时坠落');
  // 第一代分身在 childLife 后坠落
  assert.ok(dropRel.length === expectedClones + 1, '母体 + 每个分身各坠落一次');
  // 颜色单调变浅：色值只会增加并在寿命结束时到 1
  const all = state.balloons.concat();
  assert.equal(all.length, 0, '所有水球最终落地/命中后被清除');
  const probe = newRun(0, 202);
  probe.sourcesRemaining = 1;
  probe.spawnTimer = 0;
  let lastShade = -1;
  for (let i = 0; i < 800; i += 1) {
    Core.update(probe, 1 / 120, {});
    Core.drainEvents(probe);
    if (probe.balloons.length) {
      for (const b of probe.balloons) {
        if (b.state === 'floating') {
          if (lastShade >= 0) assert.ok(b.shade + 1e-9 >= b.baseShade);
        }
      }
      const root = probe.balloons.find((b) => b.gen === 0);
      if (root) {
        if (root.shade > lastShade) lastShade = root.shade;
      }
    } else if (lastShade > 0) {
      break;
    }
  }
  assert.ok(lastShade > 0.9, '水球颜色会一路变浅');
});

test('第 3 关起出现第二代克隆，最大代数受限', function () {
  const state = newRun(2, 303);
  const cfg = state.levelConfig;
  state.sourcesRemaining = 1;
  state.spawnTimer = 0;
  let maxGenSeen = 0;
  let totalClones = 0;
  step(state, 9, function (events) {
    for (const ev of events) {
      if (ev.type === 'clone') {
        totalClones += 1;
        maxGenSeen = Math.max(maxGenSeen, ev.childGen);
        assert.ok(ev.childGen <= cfg.maxGen, '克隆代数不超过本关上限');
      }
    }
  });
  assert.equal(cfg.maxGen, 2);
  assert.equal(maxGenSeen, 2);
  // 母体4个分身 + 4个分身各1个后代 = 8 次克隆
  assert.equal(totalClones, 8);
  assert.equal(state.balloons.length, 0);
  assert.equal(state.totalSpawned, 9);
});

test('被水球砸中扣 1 血，短暂无敌期间只挡下水球不扣血', function () {
  const state = newRun(0, 404);
  state.spawnTimer = 999;
  state.sourcesRemaining = 1;
  state.finish = null;
  state.balloons = [];
  state.cat.x = 480;
  state.cat.vx = 0;
  state.invuln = 0;
  state.hp = 5;
  state.balloons.push(falling(1, 480, 468));
  Core.update(state, 1 / 60, {});
  let events = Core.drainEvents(state);
  assert.equal(state.hp, 4);
  assert.equal(state.stats.hits, 1);
  assert.ok(state.invuln > 0);
  assert.ok(events.some((e) => e.type === 'hit' && e.hp === 4));
  // 无敌期间再被砸中
  state.balloons.push(falling(2, 480, 468));
  Core.update(state, 1 / 60, {});
  events = Core.drainEvents(state);
  assert.equal(state.hp, 4);
  assert.equal(state.stats.blocked, 1);
  assert.ok(events.some((e) => e.type === 'block'));
  // 等无敌结束后再被砸中，继续扣血
  step(state, 1.1, function () {});
  state.balloons.push(falling(3, state.cat.x, 468));
  Core.update(state, 1 / 60, {});
  Core.drainEvents(state);
  assert.equal(state.hp, 3);
  assert.equal(state.stats.hits, 2);
});

test('落空的水球 +10 分，过关奖励 = 100 + 剩余血量×20，并按血量评星', function () {
  const state = newRun(0, 505);
  state.spawnTimer = 999;
  state.sourcesRemaining = 0;
  state.finish = null;
  state.balloons = [];
  state.hp = 4;
  state.cat.x = 100;
  state.balloons.push(falling(1, 800, 540));
  Core.update(state, 1 / 60, {});
  let events = Core.drainEvents(state);
  assert.ok(events.some((e) => e.type === 'ground'));
  assert.equal(state.score, W.DODGE_SCORE);
  assert.equal(state.stats.dodges, 1);
  // 最后一颗落地后进入过关倒计时，再等 0.55 秒结算
  step(state, 0.7, function () {});
  assert.equal(state.mode, 'levelclear');
  assert.equal(state.score, W.DODGE_SCORE + W.CLEAR_BONUS + 4 * W.HP_BONUS);
  assert.equal(state.levelSummary.stars, 2);
  assert.equal(state.levelSummary.isFinal, false);
  assert.equal(state.levelSummary.levelDodges, 1);
  assert.equal(state.stats.levelsCleared, 1);
  assert.equal(state.hp, 4);
  // 进入下一关：分数保留、血量回满
  assert.equal(Core.nextLevel(state), true);
  assert.equal(state.levelIndex, 1);
  assert.equal(state.hp, 5);
  assert.equal(state.score, W.DODGE_SCORE + W.CLEAR_BONUS + 4 * W.HP_BONUS);
  assert.equal(state.levelStart.score, state.score);
});

test('血量归零进入失败；重试本关会恢复血量与关卡起始分数', function () {
  const state = newRun(0, 606);
  state.spawnTimer = 999;
  state.sourcesRemaining = 1;
  state.finish = null;
  state.balloons = [];
  state.cat.x = 480;
  state.hp = 1;
  state.invuln = 0;
  state.score = 0;
  // 先获得一次落空分数
  state.balloons.push(falling(1, 100, 540));
  step(state, 0.2, function () {});
  assert.equal(state.score, 10);
  state.balloons.push(falling(2, 480, 468));
  Core.update(state, 1 / 60, {});
  Core.drainEvents(state);
  assert.equal(state.hp, 0);
  assert.equal(state.finish && state.finish.type, 'gameover');
  let events = [];
  step(state, 1.0, function (evs) { events = events.concat(evs); });
  assert.equal(state.mode, 'gameover');
  assert.ok(events.some((e) => e.type === 'gameover'));
  // 直接注入一些分数，然后重试，应恢复到本关开始时的 0 分
  state.score = 50;
  assert.equal(Core.retryLevel(state), true);
  assert.equal(state.mode, 'playing');
  assert.equal(state.levelIndex, 0);
  assert.equal(state.hp, 5);
  assert.equal(state.score, 0);
  assert.equal(state.stats.hits, 0);
  assert.equal(state.finish, null);
});

test('每关按真实水球流程自然打完，且水球总数符合设计', function () {
  const expectedTotals = [18, 24, 27, 36, 48, 48, 52, 52, 52, 65];
  for (let level = 0; level < Core.LEVELS.length; level += 1) {
    const state = newRun(level, 7000 + level);
    let done = false;
    let totalSteps = 0;
    while (totalSteps < 60 * 40) {
      // 测试用“不死猫”，让整关完整跑完
      state.hp = 5;
      Core.update(state, 1 / 60, {});
      totalSteps += 1;
      const events = Core.drainEvents(state);
      for (const ev of events) {
        if (ev.type === 'levelclear') done = true;
      }
      if (done) break;
    }
    assert.ok(done, '第 ' + (level + 1) + ' 关应该在 40 秒内通关');
    assert.equal(state.mode, level === Core.LEVELS.length - 1 ? 'victory' : 'levelclear');
    assert.equal(state.totalSpawned, expectedTotals[level], '第 ' + (level + 1) + ' 关水球总数');
    assert.equal(state.balloons.length, 0);
    assert.equal(state.levelSummary.levelDodges + state.levelSummary.levelHits + state.levelSummary.levelBlocked, expectedTotals[level]);
    assert.equal(state.stats.levelsCleared, 1);
    // 所有水平：奖励与星数
    assert.equal(state.levelSummary.bonus, 100 + 5 * 20);
    assert.equal(state.levelSummary.stars, 3);
  }
});

test('第 10 关通关会进入胜利模式', function () {
  const state = newRun(9, 808);
  state.spawnTimer = 999;
  state.sourcesRemaining = 0;
  state.finish = null;
  state.balloons = [];
  state.stats.levelsCleared = 9;
  let events = [];
  step(state, 0.8, function (evs) { events = events.concat(evs); });
  assert.equal(state.mode, 'victory');
  const clear = events.find((e) => e.type === 'levelclear');
  assert.ok(clear && clear.isFinal === true);
  assert.equal(state.stats.levelsCleared, 10);
  assert.equal(Core.nextLevel(state), false);
});

test('cats 只在屏幕下方横向移动，边界正确', function () {
  const state = newRun(0, 909);
  state.spawnTimer = 999;
  state.sourcesRemaining = 1;
  state.finish = null;
  state.balloons = [];
  step(state, 0.05, function () {});
  const y = W.FLOOR_Y;
  for (let i = 0; i < 120; i += 1) {
    Core.update(state, 1 / 60, { left: true, right: false, pointerX: null });
    Core.drainEvents(state);
    assert.ok(state.cat.x >= W.CAT_MIN_X - 1e-9 && state.cat.x <= W.CAT_MAX_X + 1e-9);
  }
  assert.ok(Math.abs(state.cat.x - W.CAT_MIN_X) < 0.01);
  for (let i = 0; i < 240; i += 1) {
    Core.update(state, 1 / 60, { left: false, right: true, pointerX: null });
    Core.drainEvents(state);
  }
  assert.ok(Math.abs(state.cat.x - W.CAT_MAX_X) < 0.01);
  assert.equal(state.cat.y, undefined, '小猫只有横向坐标');
  assert.equal(W.FLOOR_Y, y);
});

if (process.exitCode) {
  console.error('存在失败的测试');
} else {
  console.log('\n全部 ' + passed + ' 项核心规则测试通过');
}
