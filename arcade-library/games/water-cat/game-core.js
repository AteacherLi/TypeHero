/*
 * 方块猫 · 水球大作战 —— 核心玩法模块
 * 不依赖 DOM / Canvas，可在浏览器（window.CatCore）与 Node（module.exports）中运行。
 *
 * 规则概要：
 *  - 每关起始 3 枚金币。
 *  - 水球落空 +1 金币；砸中小猫 -1 金币（并有短暂无敌，避免瞬间连续扣币）。
 *  - 金币小于 1（即 0）本关失败；金币大于 50（即达到 51）本关过关。
 *  - 母水球持续不断出现，每个水球每 0.5 秒克隆一次，形状从深变浅，最浅时竖直坠落。
 *  - 小猫每关按等级放大，碰撞体积同步放大。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CatCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var WORLD = Object.freeze({
    W: 960,
    H: 640,
    FLOOR_Y: 562,
    CAT_HALF_W: 32,
    CAT_HIT_TOP: 72,
    CAT_HIT_H: 62,
    CAT_BASE_SCALE: 0.86,
    CAT_SCALE_STEP: 0.035,
    CAT_MIN_X: 56,
    CAT_MAX_X: 904,
    CAT_SPEED: 440,
    CAT_ACCEL: 5200,
    CAT_BRAKE: 7600,
    START_COINS: 3,
    WIN_COINS: 51,
    COIN_GAIN: 1,
    COIN_LOSS: 1,
    INVULN: 1.05,
    CLONE_INTERVAL: 0.5,
    MAX_BALLOONS: 48,
    SPAWN_DELAY: 1.3,
    WIN_DELAY: 0.75,
    FAIL_DELAY: 0.95
  });

  /*
   * 关卡数值说明
   *  - spawnGap：母水球出现的间隔（秒），持续生成直到过关或失败
   *  - floatTime：母水球从出现到变浅坠落的时间（秒）
   *  - childLife：分身水球从出现到坠落的时间（秒）
   *  - maxGen：最大克隆代数（1 = 母球和第一代分身，2 = 再多一代分身）
   *  - fallSpeed：坠落速度（像素/秒）
   *  - drift：漂浮时的横向漂移速度（像素/秒）
   *  - spread：克隆时的横向散布倍率
   *  - aim：母球“追着猫”出现在小猫上方附近的概率（0~1）
   *
   * 每个母球家族的水球数都是固定的：
   *   maxGen=1 时 = 1 + 母球寿命内的 0.5 秒次数；
   *   maxGen=2 时 = 母球 + 第一代 + 第一代各自再克隆出的第二代。
   * 第一代及以前每秒 0.5 秒克隆一次；到达 maxGen 后不再克隆。
   */
  var LEVELS = [
    { name: '初次溅水', spawnGap: 2.55, floatTime: 2.72, childLife: 1.00, maxGen: 1, fallSpeed: 250, drift: 2.0, spread: 0.90, aim: 1, aimRadius: 22, cloneMin: 12, cloneMax: 30 },
    { name: '微风细雨', spawnGap: 2.30, floatTime: 2.62, childLife: 1.00, maxGen: 1, fallSpeed: 270, drift: 2.5, spread: 0.95, aim: 1, aimRadius: 21, cloneMin: 12, cloneMax: 30 },
    { name: '水花四溅', spawnGap: 2.25, floatTime: 2.48, childLife: 0.92, maxGen: 2, fallSpeed: 290, drift: 3.0, spread: 0.90, aim: 1, aimRadius: 20, cloneMin: 11, cloneMax: 28 },
    { name: '半秒分身', spawnGap: 2.10, floatTime: 2.48, childLife: 0.92, maxGen: 2, fallSpeed: 308, drift: 3.5, spread: 0.95, aim: 1, aimRadius: 19, cloneMin: 11, cloneMax: 28 },
    { name: '连环水球', spawnGap: 2.50, floatTime: 2.62, childLife: 1.12, maxGen: 2, fallSpeed: 325, drift: 4.0, spread: 0.90, aim: 1, aimRadius: 18, cloneMin: 10, cloneMax: 27 },
    { name: '层层叠叠', spawnGap: 2.35, floatTime: 2.52, childLife: 1.12, maxGen: 2, fallSpeed: 342, drift: 4.5, spread: 0.95, aim: 1, aimRadius: 18, cloneMin: 10, cloneMax: 27 },
    { name: '左右夹击', spawnGap: 2.20, floatTime: 2.42, childLife: 1.12, maxGen: 2, fallSpeed: 360, drift: 5.0, spread: 1.00, aim: 1, aimRadius: 16, cloneMin: 9, cloneMax: 26 },
    { name: '倾盆大雨', spawnGap: 2.05, floatTime: 2.32, childLife: 1.12, maxGen: 2, fallSpeed: 378, drift: 5.5, spread: 1.05, aim: 1, aimRadius: 16, cloneMin: 9, cloneMax: 26 },
    { name: '水球风暴', spawnGap: 1.95, floatTime: 2.22, childLife: 1.02, maxGen: 2, fallSpeed: 396, drift: 6.0, spread: 1.05, aim: 1, aimRadius: 14, cloneMin: 8, cloneMax: 25 },
    { name: '暴雨终章', spawnGap: 1.80, floatTime: 2.12, childLife: 1.02, maxGen: 2, fallSpeed: 416, drift: 6.5, spread: 1.10, aim: 1, aimRadius: 14, cloneMin: 8, cloneMax: 25 }
  ];

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function moveToward(current, target, maxDelta) {
    if (current < target) return Math.min(current + maxDelta, target);
    if (current > target) return Math.max(current - maxDelta, target);
    return target;
  }

  function randomRange(state, min, max) {
    return min + (max - min) * state.rng();
  }

  function radiusForGen(gen) {
    return Math.max(18.5, 25 - 2.5 * gen);
  }

  function catScaleForLevel(levelIndex) {
    var index = clamp(levelIndex || 0, 0, LEVELS.length - 1);
    return WORLD.CAT_BASE_SCALE + WORLD.CAT_SCALE_STEP * index;
  }

  function emptyStats() {
    return { landed: 0, hits: 0, blocked: 0, levelsCleared: 0 };
  }

  function copyStats(stats) {
    return {
      landed: stats.landed,
      hits: stats.hits,
      blocked: stats.blocked,
      levelsCleared: stats.levelsCleared
    };
  }

  function getCatRect(catX, levelIndex) {
    var scale = catScaleForLevel(levelIndex);
    return {
      x: catX - WORLD.CAT_HALF_W * scale,
      y: WORLD.FLOOR_Y - WORLD.CAT_HIT_TOP * scale,
      w: WORLD.CAT_HALF_W * 2 * scale,
      h: WORLD.CAT_HIT_H * scale
    };
  }

  function circleIntersectsRect(cx, cy, radius, rect) {
    var nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    var ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    var dx = cx - nx;
    var dy = cy - ny;
    return dx * dx + dy * dy <= radius * radius;
  }

  function createState() {
    return {
      mode: 'menu',
      levelIndex: 0,
      levelConfig: LEVELS[0],
      coins: WORLD.START_COINS,
      balloons: [],
      spawnTimer: 0,
      sourceIndex: 0,
      lastSourceX: -999,
      cat: { x: WORLD.W / 2, vx: 0 },
      invuln: 0,
      finish: null,
      events: [],
      time: 0,
      levelTime: 0,
      rng: Math.random,
      stats: emptyStats(),
      levelStart: null,
      levelSummary: null,
      nextId: 1,
      totalSpawned: 0
    };
  }

  function loadLevel(state, index) {
    var cfg = LEVELS[index];
    state.levelIndex = index;
    state.levelConfig = cfg;
    state.mode = 'playing';
    state.coins = WORLD.START_COINS;
    state.balloons = [];
    state.spawnTimer = WORLD.SPAWN_DELAY;
    state.sourceIndex = 0;
    state.lastSourceX = -999;
    state.levelTime = 0;
    state.totalSpawned = 0;
    state.invuln = 0;
    state.finish = null;
    state.cat.x = WORLD.W / 2;
    state.cat.vx = 0;
    state.levelStart = { stats: copyStats(state.stats) };
    state.levelSummary = null;
  }

  function startRun(state) {
    state.stats = emptyStats();
    loadLevel(state, 0);
  }

  function nextLevel(state) {
    if (state.levelIndex >= LEVELS.length - 1) return false;
    loadLevel(state, state.levelIndex + 1);
    return true;
  }

  function retryLevel(state) {
    if (!state.levelStart) return false;
    state.stats = copyStats(state.levelStart.stats);
    loadLevel(state, state.levelIndex);
    return true;
  }

  function updateCat(state, dt, input) {
    var cat = state.cat;
    var desired = 0;
    if (!state.finish && input) {
      if (typeof input.pointerX === 'number' && isFinite(input.pointerX)) {
        var dx = input.pointerX - cat.x;
        if (Math.abs(dx) < 2.5) desired = 0;
        else desired = clamp(dx * 16, -WORLD.CAT_SPEED, WORLD.CAT_SPEED);
      } else {
        var dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        desired = dir * WORLD.CAT_SPEED;
      }
    }
    var accel = desired === 0 ? WORLD.CAT_BRAKE : WORLD.CAT_ACCEL;
    cat.vx = moveToward(cat.vx, desired, accel * dt);
    cat.x += cat.vx * dt;
    if (cat.x < WORLD.CAT_MIN_X) {
      cat.x = WORLD.CAT_MIN_X;
      if (cat.vx < 0) cat.vx = 0;
    } else if (cat.x > WORLD.CAT_MAX_X) {
      cat.x = WORLD.CAT_MAX_X;
      if (cat.vx > 0) cat.vx = 0;
    }
  }

  function spawnSource(state) {
    var cfg = state.levelConfig;
    var x;
    var aimed = state.rng() < cfg.aim;
    if (aimed) {
      x = clamp(state.cat.x + randomRange(state, -cfg.aimRadius, cfg.aimRadius), 112, WORLD.W - 112);
    } else {
      x = randomRange(state, 112, WORLD.W - 112);
      for (var tries = 0; tries < 6 && Math.abs(x - state.lastSourceX) < 170; tries += 1) {
        x = randomRange(state, 112, WORLD.W - 112);
      }
    }
    var y = randomRange(state, 86, 198);
    var dir = state.rng() < 0.5 ? -1 : 1;
    var balloon = {
      id: state.nextId,
      x: x,
      y: y,
      gen: 0,
      radius: radiusForGen(0),
      state: 'floating',
      age: 0,
      life: cfg.floatTime,
      cloneTimer: WORLD.CLONE_INTERVAL,
      drift: dir * cfg.drift * randomRange(state, 0.8, 1.2),
      baseShade: 0,
      shade: 0,
      seed: state.rng() * Math.PI * 2,
      dead: false
    };
    state.nextId += 1;
    state.totalSpawned += 1;
    state.balloons.push(balloon);
    state.sourceIndex += 1;
    state.lastSourceX = x;
    state.events.push({ type: 'spawn', x: x, y: y, gen: 0, radius: balloon.radius });
  }

  function spawnClone(state, parent) {
    var cfg = state.levelConfig;
    var sign = state.rng() < 0.5 ? -1 : 1;
    var spread = randomRange(state, cfg.cloneMin, cfg.cloneMax) * cfg.spread;
    var childX = clamp(parent.x + sign * spread, 54, WORLD.W - 54);
    if (Math.abs(childX - parent.x) < 34) {
      childX = clamp(parent.x - sign * spread, 54, WORLD.W - 54);
      sign = -sign;
    }
    var childY = clamp(parent.y + randomRange(state, -26, 24), 80, 244);
    var childGen = parent.gen + 1;
    var childBase = Math.min(1, parent.shade + 0.05);
    var child = {
      id: state.nextId,
      x: childX,
      y: childY,
      gen: childGen,
      radius: radiusForGen(childGen),
      state: 'floating',
      age: 0,
      life: cfg.childLife,
      cloneTimer: WORLD.CLONE_INTERVAL,
      drift: sign * cfg.drift * randomRange(state, 0.75, 1.15),
      baseShade: childBase,
      shade: childBase,
      seed: state.rng() * Math.PI * 2,
      dead: false
    };
    state.nextId += 1;
    state.totalSpawned += 1;
    state.balloons.push(child);
    state.events.push({
      type: 'clone',
      parentId: parent.id,
      childId: child.id,
      x: parent.x,
      y: parent.y,
      radius: parent.radius,
      gen: parent.gen,
      childX: child.x,
      childY: child.y,
      childGen: childGen,
      childRadius: child.radius
    });
  }

  function dropBalloon(state, balloon) {
    balloon.age = balloon.life;
    balloon.shade = 1;
    balloon.state = 'falling';
    state.events.push({
      type: 'drop',
      x: balloon.x,
      y: balloon.y,
      gen: balloon.gen,
      radius: balloon.radius,
      id: balloon.id
    });
  }

  function completeFinish(state) {
    var finish = state.finish;
    state.finish = null;
    if (!finish) return;

    if (finish.type === 'fail') {
      state.mode = 'defeat';
      state.events.push({
        type: 'fail',
        levelIndex: state.levelIndex,
        coins: state.coins,
        levelLanded: state.stats.landed - state.levelStart.stats.landed,
        levelHits: state.stats.hits - state.levelStart.stats.hits
      });
      return;
    }

    var isFinal = state.levelIndex === LEVELS.length - 1;
    state.stats.levelsCleared += 1;
    state.mode = 'victory';
    var summary = {
      type: 'win',
      levelIndex: state.levelIndex,
      isFinal: isFinal,
      coins: state.coins,
      levelLanded: state.stats.landed - state.levelStart.stats.landed,
      levelHits: state.stats.hits - state.levelStart.stats.hits,
      levelBlocked: state.stats.blocked - state.levelStart.stats.blocked
    };
    state.levelSummary = summary;
    state.events.push(summary);
  }

  function update(state, delta, input) {
    if (!(delta > 0)) return;
    var dt = Math.min(delta, 0.05);
    state.time += dt;
    if (state.mode !== 'playing') return;

    updateCat(state, dt, input || null);
    state.invuln = Math.max(0, state.invuln - dt);

    if (state.finish) {
      state.finish.timer -= dt;
      if (state.finish.timer <= 0) completeFinish(state);
      return;
    }

    var cfg = state.levelConfig;
    state.levelTime += dt;

    // 母水球持续出场，直到本关分出胜负
    state.spawnTimer -= dt;
    while (state.spawnTimer <= 0) {
      spawnSource(state);
      state.spawnTimer += cfg.spawnGap;
    }

    var catRect = getCatRect(state.cat.x, state.levelIndex);
    var floorY = WORLD.FLOOR_Y;

    // 注意：克隆会往数组末尾追加新水球，因此这里使用动态长度遍历
    for (var i = 0; i < state.balloons.length; i += 1) {
      var b = state.balloons[i];
      if (b.dead) continue;

      if (b.state === 'floating') {
        b.age += dt;
        if (b.age >= b.life) {
          dropBalloon(state, b);
          continue;
        }
        var progress = b.age / b.life;
        b.shade = b.baseShade + (1 - b.baseShade) * progress;

        if (b.drift) {
          b.x += b.drift * dt;
          if (b.x < 48) {
            b.x = 48;
            b.drift = Math.abs(b.drift);
          } else if (b.x > WORLD.W - 48) {
            b.x = WORLD.W - 48;
            b.drift = -Math.abs(b.drift);
          }
        }

        // 每 0.5 秒克隆一次；达到最大代数后不再克隆
        if (b.gen < cfg.maxGen) {
          b.cloneTimer -= dt;
          while (b.cloneTimer <= 0 && b.gen < cfg.maxGen) {
            if (state.balloons.length < WORLD.MAX_BALLOONS) spawnClone(state, b);
            b.cloneTimer += WORLD.CLONE_INTERVAL;
          }
        }
      } else if (b.state === 'falling') {
        b.y += cfg.fallSpeed * dt;
        b.shade = 1;
        var hitRadius = Math.max(10, b.radius - 2);

        if (circleIntersectsRect(b.x, b.y, hitRadius, catRect)) {
          if (state.invuln > 0) {
            b.dead = true;
            state.stats.blocked += 1;
            state.events.push({ type: 'block', x: b.x, y: b.y, gen: b.gen, radius: b.radius });
          } else {
            b.dead = true;
            state.coins = Math.max(0, state.coins - WORLD.COIN_LOSS);
            state.stats.hits += 1;
            state.invuln = WORLD.INVULN;
            state.events.push({
              type: 'hit',
              x: b.x,
              y: b.y,
              gen: b.gen,
              radius: b.radius,
              coins: state.coins,
              catX: state.cat.x
            });
            if (state.coins < 1) {
              state.finish = { type: 'fail', timer: WORLD.FAIL_DELAY };
              break;
            }
          }
        } else if (b.y + b.radius >= floorY + 4) {
          b.dead = true;
          state.coins += WORLD.COIN_GAIN;
          state.stats.landed += 1;
          state.events.push({
            type: 'ground',
            x: b.x,
            gen: b.gen,
            radius: b.radius,
            coins: state.coins
          });
          if (state.coins >= WORLD.WIN_COINS) {
            state.finish = { type: 'win', timer: WORLD.WIN_DELAY };
            break;
          }
        }
      }
    }

    if (state.balloons.some(function (balloon) { return balloon.dead; })) {
      state.balloons = state.balloons.filter(function (balloon) { return !balloon.dead; });
    }

  }

  function drainEvents(state) {
    if (!state.events.length) return [];
    var events = state.events;
    state.events = [];
    return events;
  }

  return {
    WORLD: WORLD,
    LEVELS: LEVELS,
    createState: createState,
    startRun: startRun,
    nextLevel: nextLevel,
    retryLevel: retryLevel,
    update: update,
    drainEvents: drainEvents,
    getCatRect: getCatRect,
    catScaleForLevel: catScaleForLevel,
    radiusForGen: radiusForGen
  };
});
