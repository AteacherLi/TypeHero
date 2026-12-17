/* 打字跑酷。Simulation state is independent of the DOM and renderer. */
'use strict';
(function (root) {
  const DEFAULT_WORDS = ['sun', 'bird', 'tree', 'book', 'rain', 'school', 'green', 'water'];
  const isLiteGraphics = () => (root.window?.classroomConfig ?? root.classroomConfig)?.graphicsQuality === 'lite';
  const DEFAULT_ZH_WORDS = ['春天', '小鸟', '树林', '读书', '雨水', '学校', '绿色', '河水'];
  const ACTIONS = ['left', 'right', 'jump'];
  const ACTION_LABELS = { left: '向左变道', right: '向右变道', jump: '跳跃' };
  const JUMP_DURATION = 1.3;
  const JUMP_LEAD = JUMP_DURATION / 2;
  const TRACK_LENGTH = 60;
  const ACCELERATION = .065, WARMUP = 8, MAX_SPEED = 9;
  const speedAt = (base, elapsed) => Math.min(MAX_SPEED, base + Math.max(0, elapsed - WARMUP) * ACCELERATION);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  function normalizeWords(source, fallback) {
    const words = Array.isArray(source) ? source : [];
    const clean = [...new Set(words.map(item => String(typeof item === 'string' ? item : item?.word || '').trim()).filter(word => word && !/^[a-z]$/i.test(word)))];
    return clean.length ? clean : fallback.slice();
  }
  class WordRunnerCore {
    constructor(options = {}) {
      this.rng = typeof options.rng === 'function' ? options.rng : Math.random;
      this.mode = options.mode === 'en' ? 'en' : 'zh';
      this.words = normalizeWords(options.words, this.mode === 'zh' ? DEFAULT_ZH_WORDS : DEFAULT_WORDS);
      this.duration = null; // Endless run. Only losing all lives ends the session.
      this.maxLives = Math.max(1, Number(options.lives) || 3);
      this.spawnLimit = Math.max(2, Number(options.spawnLimit) || 18);
      this.baseSpeed = clamp(Number(options.baseSpeed) || 2.8, 2, MAX_SPEED);
      this.firstSpawn = Math.max(0, Number(options.firstSpawn) || 0);
      this.reset();
    }
    reset() {
      this.status = 'ready'; this.endReason = '';
      this.elapsed = 0; this.distance = 0; this.speed = this.baseSpeed;
      this.playerLane = 1; this.lives = this.maxLives;
      this.combo = 0; this.bestCombo = 0; this.chars = 0; this.errors = 0; this.completed = 0;
      this.coins = 0; this.shield = 0; this.magnetUntil = 0;
      this.jumpUntil = 0; this.jumpAt = -JUMP_DURATION; this.jumpQueued = false;
      this.objects = []; this.nextId = 1; this.rowIndex = 0; this.nextRowAt = this.baseSpeed * (7.5 + this.firstSpawn);
      this.wordIndex = Math.floor(clamp(this.rng(), 0, 0.999999) * this.words.length);
      this.commandVersion = 0; this.commands = {}; this.events = [];
      this.lastAction = { type: 'run', at: 0, fromLane: 1, toLane: 1 };
      this.laneAction = { ...this.lastAction };
      this.lastPickup = null; this.lastCoinAt = null; this.lastImpact = null;
      this.errorByTarget = new Map();
      ACTIONS.forEach(action => this.nextCommand(action));
    }
    nextCommand(action) {
      const others = ACTIONS.filter(key => key !== action).map(key => this.commands[key]?.word);
      let word;
      const clashes = candidate => others.some(other => other && (candidate.startsWith(other) || other.startsWith(candidate)));
      // An automatically submitted word must never be a prefix of another card.
      for (let i = 0; i < this.words.length; i++) {
        word = this.words[this.wordIndex];
        this.wordIndex = (this.wordIndex + 1) % this.words.length;
        if (!clashes(word)) break;
      }
      if (clashes(word)) word = (this.mode === 'zh' ? DEFAULT_ZH_WORDS : DEFAULT_WORDS).find(item => !clashes(item));
      this.commands[action] = { id: ++this.commandVersion, action, word, hint: ACTION_LABELS[action] };
    }
    start() {
      this.reset(); this.status = 'running';
      this.fillTrack();
      this.emit('start'); return this.snapshot();
    }
    stop() {
      this.jumpQueued = false;
      if (this.status === 'running') this.status = 'stopped';
      return this.snapshot();
    }
    emit(type, data = {}) {
      if (this.events.length >= 256) this.events.shift();
      this.events.push({ type, ...data });
    }
    drainEvents() { const events = this.events; this.events = []; return events; }
    spawn(overrides = {}) {
      if (this.status !== 'running' || this.objects.length >= this.spawnLimit) return null;
      const kind = ['coin', 'shield', 'magnet', 'obstacle'].includes(overrides.kind) ? overrides.kind : 'obstacle';
      const object = {
        id: this.nextId++, kind,
        lane: Number.isInteger(overrides.lane) ? clamp(overrides.lane, 0, 2) : Math.floor(clamp(this.rng(), 0, 0.999999) * 3),
        z: Number.isFinite(overrides.z) ? overrides.z : 0.02,
        action: kind === 'obstacle' ? (overrides.action === 'lane' ? 'lane' : 'jump') : kind,
        cleared: false,
      };
      this.objects.push(object); this.emit('spawn', { object }); return object;
    }
    fillTrack() {
      // Queue by world distance, including the opening stretch. Each obstacle has
      // one clear reward lane; the trail reaches the runner before the obstacle.
      while (this.nextRowAt - this.distance <= TRACK_LENGTH && this.objects.length + 2 <= this.spawnLimit) {
        const row = this.rowIndex++, ahead = this.nextRowAt - this.distance;
        const z = 1 - ahead / TRACK_LENGTH;
        const lane = row === 0 ? 1 : Math.floor(clamp(this.rng(), 0, .999999) * 3);
        const safe = row === 0 ? 0 : (lane + (this.rng() < .5 ? 1 : 2)) % 3;
        const action = row >= 3 && (row % 4 === 3 || this.rng() > .72) ? 'lane' : 'jump';
        const reward = row % 6 === 2 ? 'shield' : row % 6 === 4 ? 'magnet' : 'coin';
        this.spawn({ lane, action, z });
        this.spawn({ lane: safe, kind: reward, z: z + 2 / TRACK_LENGTH });
        if (reward === 'coin') this.spawn({ lane: safe, kind: 'coin', z: z + 5 / TRACK_LENGTH });
        const arrival = this.elapsed + ahead / this.speed;
        const pace = speedAt(this.baseSpeed, arrival);
        this.nextRowAt += Math.max(17, pace * clamp(6.35 - arrival * .024, 4.1, 6.1));
      }
    }
    getTarget() { return this.commands.jump; }
    noteTyping(targetId, totalErrors) {
      if (this.status !== 'running' || !Object.values(this.commands).some(command => command.id === targetId)) return;
      const value = Math.max(0, Number(totalErrors) || 0);
      const delta = Math.max(0, value - (this.errorByTarget.get(targetId) || 0));
      this.errorByTarget.set(targetId, value);
      if (delta) this.noteError(delta);
    }
    noteError(count = 1) {
      if (this.status !== 'running') return;
      this.errors += Math.max(1, Number(count) || 1); this.combo = 0;
      this.emit('error', { errors: this.errors });
    }
    // Predict the crossing through the warmup, acceleration and capped-speed phases.
    secondsTo(distance) {
      const cruise = Math.min(distance / this.speed, Math.max(0, WARMUP - this.elapsed));
      const remaining = distance - cruise * this.speed;
      const peak = Math.sqrt(this.speed ** 2 + 2 * ACCELERATION * remaining);
      if (peak <= MAX_SPEED) return cruise + 2 * remaining / (this.speed + peak);
      const ramp = (MAX_SPEED - this.speed) / ACCELERATION;
      return cruise + ramp + (remaining - ramp * (this.speed + MAX_SPEED) / 2) / MAX_SPEED;
    }
    jumpPlan() {
      if (!this.jumpQueued) return null;
      let next = null;
      for (const object of this.objects) {
        if (object.kind !== 'obstacle' || object.lane !== this.playerLane || object.z >= 1) continue;
        if (!next || object.z > next.z) next = object;
      }
      // A crate blocks the approach. Keep the charge until it passes or the player changes lanes.
      const seconds = next?.action === 'jump' ? Math.max(0, this.secondsTo((1 - next.z) * TRACK_LENGTH) - JUMP_LEAD) : null;
      return { targetId: next?.id ?? null, highBox: next?.action === 'lane', seconds };
    }
    tryTakeoff() {
      if (!this.jumpQueued || this.jumpPlan().seconds !== 0) return;
      this.jumpQueued = false; this.jumpAt = this.elapsed; this.jumpUntil = this.elapsed + JUMP_DURATION;
      this.lastAction = { type: 'jump', at: this.elapsed, fromLane: this.playerLane, toLane: this.playerLane };
      this.emit('takeoff');
    }
    performAction(action, typedWord) {
      if (this.status !== 'running' || !ACTIONS.includes(action)) return null;
      const command = this.commands[action];
      if (typedWord !== command.word) return null;
      const fromLane = this.playerLane;
      const toLane = clamp(fromLane + (action === 'left' ? -1 : action === 'right' ? 1 : 0), 0, 2);
      if (action !== 'jump' && fromLane === toLane) { this.emit('blocked', { action }); return null; }
      if (action === 'jump' && (this.jumpQueued || this.elapsed < this.jumpUntil)) {
        this.emit('blocked', { action, queued: this.jumpQueued }); return null;
      }
      const cancelled = this.jumpQueued;
      this.playerLane = toLane;
      this.jumpQueued = action === 'jump';
      if (!this.jumpQueued) {
        this.lastAction = { type: 'lane', at: this.elapsed, fromLane, toLane };
        this.laneAction = { ...this.lastAction };
      }
      this.completed += 1;
      this.chars += Array.from(typedWord).length; this.combo += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.errorByTarget.delete(command.id); this.nextCommand(action);
      const result = { ...command, fromLane, toLane, typed: true };
      this.emit('clear', { object: result, combo: this.combo, cancelled });
      this.tryTakeoff();
      return result;
    }
    resolveTarget(targetId, typedWord) {
      const command = Object.values(this.commands).find(item => item.id === targetId);
      return command ? this.performAction(command.action, typedWord) : null;
    }
    submit(value) {
      const text = String(value || '').trim();
      const command = Object.values(this.commands).find(item => item.word === text);
      if (command) return this.performAction(command.action, command.word);
      this.noteError(Math.max(1, Array.from(text).length)); return null;
    }
    missObject(object) {
      const index = this.objects.indexOf(object);
      if (index < 0) return;
      this.objects.splice(index, 1);
      const sameLane = object.lane === this.playerLane;
      const magneticCoin = object.kind === 'coin' && (object.magnetFlight || this.elapsed < this.magnetUntil);
      if (object.kind !== 'obstacle') {
        if (!sameLane && !magneticCoin) return;
        if (object.kind === 'coin') { this.coins += 1; this.lastCoinAt = this.elapsed; }
        if (object.kind === 'shield') this.shield = 1;
        if (object.kind === 'magnet') this.magnetUntil = this.elapsed + 8;
        this.lastPickup = { kind: object.kind, at: this.elapsed, lane: this.playerLane };
        this.emit('pickup', { object, coins: this.coins }); return;
      }
      const jumpAge = this.elapsed - this.jumpAt;
      const jumpingOver = object.action === 'jump' && jumpAge >= 0.12 && jumpAge <= JUMP_DURATION - 0.12;
      if (!sameLane || jumpingOver) { this.emit('passed', { object }); return; }
      this.lastImpact = { type: this.shield ? 'shield' : 'hit', at: this.elapsed, lane: this.playerLane };
      if (this.shield) { this.shield = 0; this.emit('shield', { object }); }
      else { this.lives = Math.max(0, this.lives - 1); this.combo = 0; this.emit('hit', { object, lives: this.lives }); }
    }
    finish(reason) {
      if (this.status !== 'running') return;
      this.jumpQueued = false;
      this.status = 'finished'; this.endReason = reason || (this.lives > 0 ? 'stopped' : 'lives');
      this.emit('finish', { reason: this.endReason, success: this.lives > 0 });
    }
    update(deltaSeconds) {
      if (this.status !== 'running') return this.snapshot();
      const dt = clamp(Number(deltaSeconds) || 0, 0, 0.25);
      this.elapsed += dt;
      // Eight seconds to settle in, then an even ramp independent of typing combo.
      this.speed = speedAt(this.baseSpeed, this.elapsed);
      this.distance += this.speed * dt;
      for (const object of [...this.objects]) {
        object.z += this.speed / TRACK_LENGTH * dt;
        if (object.kind === 'coin' && !object.magnetFlight && this.elapsed < this.magnetUntil && object.z >= .72) {
          object.magnetFlight = { at: this.elapsed, duration: .42, lane: object.lane, z: Math.min(object.z, .96) };
        }
        if (object.magnetFlight) {
          if (this.elapsed - object.magnetFlight.at >= object.magnetFlight.duration) this.missObject(object);
        } else if (object.z >= 1) this.missObject(object);
        if (this.lives <= 0) break;
      }
      if (this.lives <= 0) this.finish('lives');
      else { this.fillTrack(); this.tryTakeoff(); }
      return this.snapshot();
    }
    stats() {
      const attempts = this.chars + this.errors;
      return {
        cpm: Math.round(this.chars / Math.max(1 / 60, this.elapsed / 60)), acc: attempts ? this.chars / attempts * 100 : 100,
        chars: this.chars, errors: this.errors, elapsed: this.elapsed, distance: Math.round(this.distance),
        combo: this.combo, bestCombo: this.bestCombo, completed: this.completed, coins: this.coins, mode: this.mode,
      };
    }
    snapshot() {
      const stats = this.stats();
      return {
        ...stats, status: this.status, endReason: this.endReason, duration: this.duration,
        distance: this.distance, speed: this.speed, playerLane: this.playerLane, lives: this.lives, maxLives: this.maxLives,
        shield: this.shield, magnetRemaining: Math.max(0, this.magnetUntil - this.elapsed),
        jumpAt: this.jumpAt, jumpDuration: JUMP_DURATION, lastPickup: this.lastPickup && { ...this.lastPickup },
        pendingJump: this.jumpPlan(), lastImpact: this.lastImpact && { ...this.lastImpact }, lastCoinAt: this.lastCoinAt,
        target: { ...this.getTarget() }, commands: Object.values(this.commands).map(item => ({ ...item })),
        objects: this.objects.map(object => ({ ...object, ...(object.magnetFlight ? { magnetFlight: { ...object.magnetFlight } } : {}) })), lastAction: { ...this.lastAction }, laneAction: { ...this.laneAction }, stats,
      };
    }
  }
  root.WordRunnerCore = WordRunnerCore;
  root.WORD_RUNNER_WORDS = DEFAULT_WORDS;
  if (typeof module !== 'undefined' && module.exports) module.exports = { WordRunnerCore, DEFAULT_WORDS, DEFAULT_ZH_WORDS };
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  let runnerCore = null, runnerWorld = null, runnerUi = null;
  let runnerLite = false, nextDraw = 0;
  let runnerFrame = 0, runnerLastFrame = null, runnerRecorded = false, runnerIdentity = null, runnerLastMilestone = 0, milestoneTimer = 0;
  let lifecycleObserver = null, selectedMode = 'zh', composing = false, lastComposition = null;
  let lastCommandVersion = -1, audioContext = null, soundEnabled = true;
  let leaderboardTimer = 0, leaderboardMode = null, leaderboardIdentity = null;
  function accountIdentity() {
    if (typeof studentAccount !== 'undefined' && studentAccount) return 'student:' + studentAccount.id;
    if (typeof guestMode !== 'undefined' && guestMode) return 'guest';
    return null;
  }
  const gameOpen = () => root.isGameOpen?.('defense') !== false;
  const el = id => document.getElementById(id);
  function sessionValid() {
    if (!runnerCore) return false;
    if (!gameOpen()) {
      stopDefense(); runnerUi.play.classList.add('hidden'); runnerUi.result.classList.add('hidden'); runnerUi.intro.classList.remove('hidden'); runnerUi.intro.inert = false;
      root.toast?.('老师已关闭打字跑酷，本局已结束。'); return false;
    }
    if (document.body.dataset.screen !== 'defense' || runnerUi?.screen.classList.contains('hidden') || !runnerIdentity || runnerIdentity !== accountIdentity()) { stopDefense(); return false; }
    return true;
  }
  function focusRunnerInput() {
    if (runnerCore?.status === 'running' && sessionValid() && !document.hidden) runnerUi.input.focus({ preventScroll: true });
  }
  function unlockAudio() {
    if (!soundEnabled || root.isSoundEnabled?.() === false) return;
    try {
      const Context = root.AudioContext || root.webkitAudioContext;
      if (!Context) return;
      if (!audioContext) audioContext = new Context();
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    } catch { soundEnabled = false; }
  }
  function playSound(type) {
    if (!soundEnabled || root.isSoundEnabled?.() === false || !audioContext || audioContext.state !== 'running') return;
    const tones = { jump: [320, 600], lane: [220, 310], coin: [988, 1319, 1976], pickup: [660, 990], hit: [145, 70], shield: [440, 220], error: [140], finish: [392, 494, 587] };
    try {
      (tones[type] || tones.lane).forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator(), gain = audioContext.createGain();
        const time = audioContext.currentTime + index * 0.065;
        oscillator.type = type === 'hit' ? 'triangle' : 'sine'; oscillator.frequency.setValueAtTime(frequency, time);
        gain.gain.setValueAtTime(0.0001, time); gain.gain.exponentialRampToValueAtTime(0.055, time + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
        oscillator.connect(gain); gain.connect(audioContext.destination);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
        oscillator.start(time); oscillator.stop(time + 0.15);
      });
    } catch { /* Audio is optional when the browser suspends its context. */ }
  }
  function createMarkup(screen) {
    screen.classList.add('word-runner-screen');
    screen.innerHTML = `
      <div class="wr-intro" id="runner-intro">
        <h1><img id="runner-logo" class="wr-logo" src="assets/lobby/panda-defense.svg" alt="">词语跑酷</h1>
        <p>无限跑酷 · 林间车站 · 生命耗尽结束</p>
        <div class="wr-modes" role="group" aria-label="选择跑酷语言"><button type="button" data-runner-mode="zh" aria-pressed="true">汉字跑酷</button><button type="button" data-runner-mode="en" aria-pressed="false">单词跑酷</button></div>
        <div class="wr-intro-actions"><button class="btn primary big" id="runner-start" type="button">开始跑酷 →</button>
          <button class="btn ghost" id="runner-tutorial" type="button">玩法教程</button><button class="btn ghost" id="runner-exchange" type="button" onclick="openCoinExchange('runner')">金币换积分</button></div>
        <section class="wr-leaderboard" aria-labelledby="runner-board-title"><h2 id="runner-board-title">汉字跑酷个人榜</h2><ol id="runner-board"></ol><p id="runner-board-status" role="status"></p></section>
      </div>
      <div class="wr-play hidden" id="runner-play">
        <div class="wr-stage" id="runner-stage">
          <canvas id="runner-world" aria-label="三轨道跑酷场景" aria-describedby="runner-status"></canvas>
          <span class="wr-sr-only" id="runner-status"></span>
          <span class="wr-milestone" id="runner-milestone" role="status" aria-live="polite"></span>
          <span class="wr-feedback" id="runner-feedback" aria-live="polite"></span>
          <button class="wr-sound" id="runner-sound" type="button" aria-label="跑酷音效" aria-pressed="true">♪</button>
        </div>
        <div class="wr-typing-panel">
          <span class="wr-pending-jump" id="runner-pending-jump" role="status" aria-live="polite"></span>
          <p class="wr-jump-help">↥ 输入跳跃词语蓄能一次，遇低栏自动跳跃。高箱需换道，换道会取消蓄能。</p>
          <div class="wr-commands" id="runner-commands" aria-label="动作卡"></div>
          <div class="wr-entry"><input id="runner-input" class="wr-input" aria-describedby="runner-commands" aria-label="汉字跑酷输入区" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40">
          </div>
        </div>
      </div>
      <div class="wr-result hidden" id="runner-result" role="dialog" aria-modal="true" aria-labelledby="runner-result-title"><div class="wr-result-card">
        <h2 id="runner-result-title">跑完全程</h2><p id="runner-result-copy"></p>
        <div class="wr-result-stats"><span><b id="runner-result-distance">0</b><small>距离（米）</small></span><span><b id="runner-result-cpm">0</b><small>字 / 分</small></span><span><b id="runner-result-acc">100%</b><small>正确率</small></span><span><b id="runner-result-combo">0</b><small>最高连击</small></span></div>
        <section class="wr-leaderboard" aria-labelledby="runner-result-board-title"><h3 id="runner-result-board-title">个人榜</h3><ol id="runner-result-board"></ol><p id="runner-result-board-status" role="status"></p></section>
        <div class="wr-result-actions"><button id="runner-restart" type="button" class="btn primary">再跑一局 →</button><button id="runner-back" type="button" class="btn ghost">选择模式</button><button id="runner-home" type="button" class="btn ghost">回到大厅</button></div>
      </div></div>`;
  }
  function modeLabel(mode) { return mode === 'en' ? '单词跑酷' : '汉字跑酷'; }
  function selectMode(mode) {
    if (runnerCore?.status === 'running') return;
    selectedMode = mode === 'en' ? 'en' : 'zh'; root.LearningContent?.setMode?.(selectedMode);
    runnerUi.screen.querySelectorAll('[data-runner-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.runnerMode === selectedMode)));
    el('runner-tutorial').hidden = typeof root.openTutorial !== 'function';
    root.refreshCoinExchangeButtons?.();
    refreshLeaderboard();
  }
  function getWords() {
    try { return normalizeWords(root.LearningContent?.words?.(selectedMode, { maxLength: 5 }), selectedMode === 'zh' ? DEFAULT_ZH_WORDS : DEFAULT_WORDS); }
    catch { return (selectedMode === 'zh' ? DEFAULT_ZH_WORDS : DEFAULT_WORDS).slice(); }
  }
  function localLeaderboard() {
    const history = typeof records !== 'undefined' && Array.isArray(records) ? records : [];
    return history.filter(record => record.type === 'defense' && (record.mode || 'en') === selectedMode)
      .map(record => ({ name: '我', distance: Number(record.distance) || 0, acc: Number(record.acc) || 0, cpm: Number(record.cpm) || 0 }))
      .sort((a, b) => b.distance - a.distance || b.acc - a.acc || b.cpm - a.cpm).slice(0, 5);
  }
  function renderLeaderboard(rows, scope, status = '') {
    if (!runnerUi) return;
    for (const prefix of ['runner', 'runner-result']) {
      el(prefix + '-board-title').textContent = `${modeLabel(selectedMode)}${scope}`;
      const board = el(prefix + '-board'); board.replaceChildren();
      for (const row of rows.slice(0, 5)) {
        const item = document.createElement('li'), name = document.createElement('span'), score = document.createElement('span');
        name.textContent = `${row.rank ? row.rank + '. ' : ''}${String(row.name || '同学').slice(0, 30)}${row.me ? '（我）' : ''}`;
        score.textContent = `${Math.round(Number(row.distance) || 0)} m · ${Math.round(Number(row.acc) || 0)}% · ${Number(row.cpm) || 0} 字/分`;
        item.classList.toggle('is-me', !!row.me); item.append(name, score); board.append(item);
      }
      el(prefix + '-board-status').textContent = status || (rows.length ? '按跑酷距离排序' : '还没有成绩，跑完一局来上榜。');
    }
  }
  function refreshLeaderboard() {
    clearTimeout(leaderboardTimer); leaderboardMode = null;
    renderLeaderboard(localLeaderboard(), '个人榜');
    if (!accountIdentity()?.startsWith('student:') || typeof root.send !== 'function') return;
    leaderboardMode = selectedMode; leaderboardIdentity = accountIdentity();
    root.send({ type: 'runner_leaderboard', mode: selectedMode });
    leaderboardTimer = setTimeout(() => {
      if (leaderboardMode !== selectedMode) return;
      renderLeaderboard(localLeaderboard(), '个人榜', '课堂榜暂时不可用，显示个人历史成绩。'); leaderboardMode = null;
    }, 5000);
  }
  function handleRunnerMessage(message) {
    if (message?.type !== 'runner_leaderboard') return false;
    if (message.mode !== selectedMode || leaderboardMode !== message.mode || !Array.isArray(message.rows) || leaderboardIdentity !== accountIdentity() || !accountIdentity()?.startsWith('student:')) return true;
    clearTimeout(leaderboardTimer); leaderboardMode = null;
    renderLeaderboard(message.rows, message.scope === '班级榜' ? '班级榜' : '课堂榜'); return true;
  }
  function initWordRunner() {
    const screen = el('screen-defense');
    if (!screen) return;
    if (!document.querySelector('link[href="word-runner.css"],link[data-word-runner-style]')) {
      const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'word-runner.css'; link.dataset.wordRunnerStyle = 'true'; document.head.append(link);
    }
    if (!root.RunnerWorldRenderer && !document.querySelector('script[data-word-runner-world]')) {
      const script = document.createElement('script'); script.src = 'runner-world.js'; script.dataset.wordRunnerWorld = 'true'; document.head.append(script);
    }
    if (runnerUi) return runnerUi;
    createMarkup(screen); screen.dataset.wordRunnerReady = 'true';
    runnerUi = {
      screen, intro: el('runner-intro'), play: el('runner-play'), result: el('runner-result'),
      input: el('runner-input'), commands: el('runner-commands'),
      feedback: el('runner-feedback'), status: el('runner-status'), stage: el('runner-stage'),
    };
    el('runner-logo').onerror = event => { event.currentTarget.hidden = true; };
    el('runner-tutorial').onclick = () => window.openTutorial('defense');
    el('runner-start').onclick = startDefense; el('runner-restart').onclick = startDefense;
    el('runner-back').onclick = enterDefense; el('runner-home').onclick = () => root.navigateTo?.('home');
    screen.querySelectorAll('[data-runner-mode]').forEach(button => { button.onclick = () => selectMode(button.dataset.runnerMode); });
    el('runner-stage').onclick = event => { if (!event.target.closest('button')) focusRunnerInput(); };
    el('runner-sound').onclick = () => {
      soundEnabled = !soundEnabled;
      el('runner-sound').textContent = soundEnabled ? '♪' : '×';
      el('runner-sound').setAttribute('aria-pressed', String(soundEnabled)); unlockAudio(); focusRunnerInput();
    };
    runnerUi.input.addEventListener('compositionstart', () => { composing = true; lastComposition = null; });
    runnerUi.input.addEventListener('blur', () => { composing = false; lastComposition = null; });
    runnerUi.input.addEventListener('compositionend', event => {
      composing = false;
      const committed = event.data || runnerUi.input.value;
      processInput(false);
      lastComposition = { committed, retained: runnerUi.input.value, at: performance.now() };
    });
    runnerUi.input.addEventListener('input', event => {
      if (composing || event.isComposing) return;
      if (lastComposition && performance.now() - lastComposition.at < 120) {
        const duplicate = runnerUi.input.value === lastComposition.retained || (!lastComposition.retained && runnerUi.input.value === lastComposition.committed);
        if (duplicate) { runnerUi.input.value = lastComposition.retained; lastComposition = null; return; }
      }
      lastComposition = null;
      if (['insertFromPaste', 'insertFromDrop'].includes(event.inputType)) { runnerUi.input.value = ''; return; }
      processInput(false);
    });
    for (const type of ['paste', 'drop']) runnerUi.input.addEventListener(type, event => { event.preventDefault(); setFeedback('请手动输入', 'warning'); });
    runnerUi.input.addEventListener('keydown', event => {
      if (event.isComposing || composing || event.keyCode === 229 || event.repeat) return;
      if (event.key === 'Enter') { event.preventDefault(); processInput(true); }
    });
    runnerUi.result.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); enterDefense(); }
      if (event.key === 'Tab') {
        const first = el('runner-restart'), last = el('runner-home');
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    });
    if (!lifecycleObserver && typeof MutationObserver === 'function') {
      lifecycleObserver = new MutationObserver(() => { if (runnerCore) sessionValid(); });
      lifecycleObserver.observe(document.body, { attributes: true, attributeFilter: ['data-screen'] });
      lifecycleObserver.observe(screen, { attributes: true, attributeFilter: ['class'] });
    }
    selectMode(root.LearningContent?.mode?.()); return runnerUi;
  }
  function setFeedback(message, type = '') {
    runnerUi.feedback.textContent = message; runnerUi.feedback.className = 'wr-feedback ' + type;
    clearTimeout(setFeedback.timer);
    setFeedback.timer = setTimeout(() => { if (runnerUi) runnerUi.feedback.textContent = ''; }, type === 'milestone' ? 2400 : 1100);
  }
  function setMilestone(distance){
    const badge=el('runner-milestone');if(!badge)return;
    badge.textContent='✦ '+distance.toLocaleString('zh-CN')+' 米里程碑 ✦';
    badge.classList.remove('is-visible');void badge.offsetWidth;badge.classList.add('is-visible');
    clearTimeout(milestoneTimer);milestoneTimer=setTimeout(()=>badge.classList.remove('is-visible'),2600);
  }
  function renderCommands() {
    if (!runnerCore || lastCommandVersion === runnerCore.commandVersion) return;
    lastCommandVersion = runnerCore.commandVersion; runnerUi.commands.replaceChildren();
    for (const [index, command] of Object.values(runnerCore.commands).entries()) {
      const card = document.createElement('div'), graphic = document.createElement('span');
      const label = document.createElement('span'), word = document.createElement('strong');
      card.className = 'wr-command'; card.dataset.action = command.action;
      graphic.className = 'wr-command-graphic'; graphic.textContent = ['←', '→', '↥'][index]; graphic.setAttribute('aria-hidden', 'true');
      label.textContent = ACTION_LABELS[command.action]; word.textContent = command.word;
      card.append(graphic, label, word); runnerUi.commands.append(card);
    }
  }
  function updateInputFeedback(value = '') {
    for (const card of runnerUi.commands.children) {
      const command = runnerCore.commands[card.dataset.action];
      const matching = value && command.word.startsWith(value);
      card.classList.toggle('is-matching', !!matching);
      const blocked = card.dataset.action === 'left' && runnerCore.playerLane === 0 || card.dataset.action === 'right' && runnerCore.playerLane === 2;
      card.classList.toggle('is-edge', blocked);
      card.querySelector('span:not(.wr-command-graphic)').textContent = blocked ? (command.action === 'left' ? '左侧边缘' : '右侧边缘') : ACTION_LABELS[command.action];
    }
  }
  function processInput(submit) {
    if (!runnerCore || runnerCore.status !== 'running' || !sessionValid()) return;
    if (runnerWorld?.mode === 'loading') { runnerUi.input.value = ''; return; }
    const value = runnerUi.input.value.trim();
    if (!value) { updateInputFeedback(); return; }
    unlockAudio();
    const commands = Object.values(runnerCore.commands), exact = commands.find(command => command.word === value);
    if (exact || submit) {
      const completed = runnerCore.submit(value);
      runnerUi.input.value = '';
      if (completed?.typed) root.progressScoreSession?.('defense', runnerCore.chars);
      renderCommands(); updateInputFeedback(); processEvents(); updateHud(runnerCore.snapshot()); return;
    }
    const matches = commands.some(command => command.word.startsWith(value));

    updateInputFeedback(value);
    if (!matches) {
      runnerCore.noteError(1); runnerUi.input.value = ''; processEvents(); updateHud(runnerCore.snapshot()); updateInputFeedback();
    }
  }
  function updateHud(snapshot) {
    const seconds = Math.floor(snapshot.elapsed);
    const text = `生命 ${snapshot.lives}，金币 ${snapshot.coins}，已跑 ${seconds} 秒，${Math.round(snapshot.distance)} 米，连击 ${snapshot.combo}，正确率 ${Math.round(snapshot.acc)}%` +
      (snapshot.shield ? '，护盾' : '') + (snapshot.magnetRemaining > 0 ? `，磁铁 ${Math.ceil(snapshot.magnetRemaining)} 秒` : '');
    if (runnerUi.status.textContent !== text) runnerUi.status.textContent = text;
    const pending = el('runner-pending-jump'), plan = snapshot.pendingJump;
    const hint = !plan ? '' : plan.highBox ? '↥ 跳跃已蓄能 · 高箱请换道' :
      plan.seconds == null ? '↥ 跳跃已蓄能 · 等待低栏' : `↥ 跳跃已蓄能 · 待跳 ${(Math.ceil(plan.seconds * 10) / 10).toFixed(1)} 秒`;
    if (pending.textContent !== hint) pending.textContent = hint;
    const jumpCard = runnerUi.commands.querySelector('[data-action="jump"]');
    jumpCard?.classList.toggle('is-charged', !!plan);
    if (jumpCard) {
      jumpCard.querySelector('span:not(.wr-command-graphic)').textContent = plan ? '跳跃已蓄能 · 换道取消' : '跳跃 · 输入蓄能';
      jumpCard.setAttribute('aria-label', plan ? '跳跃已蓄能，换道取消' : '输入跳跃词语蓄能');
    }
    pending.classList.toggle('is-ready', plan?.seconds != null && plan.seconds <= 1);
    const impactAge = snapshot.lastImpact ? snapshot.elapsed - snapshot.lastImpact.at : 10;
    runnerUi.stage.classList.toggle('is-hit-flash', snapshot.lastImpact?.type === 'hit' && impactAge >= 0 && impactAge < .25);
    runnerUi.stage.classList.toggle('is-shield-break', snapshot.lastImpact?.type === 'shield' && impactAge >= 0 && impactAge < .48);
  }
  function processEvents() {
    for (const event of runnerCore?.drainEvents() || []) {
      if (event.type === 'clear') {
        if (event.object.action === 'jump') setFeedback('↥ 跳跃已蓄能，遇低栏自动跳，换道取消', 'success');
        else { setFeedback(ACTION_LABELS[event.object.action] + (event.cancelled ? ' · 已取消待跳' : '！'), 'success'); playSound('lane'); }
        const card = runnerUi.commands.querySelector(`[data-action="${event.object.action}"]`);
        if (card) card.classList.add('is-success');
      }
      if (event.type === 'takeoff') { setFeedback('自动起跳！', 'success'); playSound('jump'); }
      if (event.type === 'hit') { setFeedback('生命 −1', 'danger'); playSound('hit'); }
      if (event.type === 'shield') { setFeedback('护盾破碎，抵挡一次碰撞', 'success'); playSound('shield'); }
      if (event.type === 'error') { setFeedback('词语不匹配', 'warning'); playSound('error'); }
      if (event.type === 'blocked') setFeedback(event.queued ? '已有一次待跳' : event.action === 'jump' ? '请等落地' : '已到边缘', 'warning');
      if (event.type === 'pickup') { setFeedback(event.object.kind === 'coin' ? '金币 +1' : event.object.kind === 'shield' ? '获得护盾' : '磁铁 8 秒', 'success'); playSound(event.object.kind === 'coin' ? 'coin' : 'pickup'); }
    }
  }
  function ensureWorld() {
    if (!runnerWorld && root.RunnerWorldRenderer) {
      runnerWorld = new root.RunnerWorldRenderer(el('runner-world'), runnerLite);
    }
  }
  function renderFrame(now) {
    if (!runnerCore || !sessionValid()) return;
    if (document.hidden) { runnerLastFrame = null; nextDraw = 0; runnerFrame = requestAnimationFrame(renderFrame); return; }
    ensureWorld();
    // Don't spend a pupil's opening reaction window loading the village meshes.
    const loading = runnerWorld?.mode === 'loading';
    const dt = runnerLastFrame !== null && !loading ? Math.min(0.08, (now - runnerLastFrame) / 1000) : 0;
    runnerLastFrame = now;
    const snapshot = runnerCore.update(dt);
    // Advance physics, collisions and audio on every tick. Only pace the drawing.
    const flat = runnerWorld?.mode === '2d';
    if(!flat&&snapshot.status==='running'){
      const milestone=Math.floor(snapshot.distance/1000);
      if(milestone>runnerLastMilestone){runnerLastMilestone=milestone;setMilestone(milestone*1000);playSound('finish');}
    }
    if (!flat || now + .5 >= nextDraw || snapshot.status === 'finished') {
      if (flat) {
        const period = 1000 / 30;
        nextDraw = !nextDraw || now - nextDraw >= period ? now + period : nextDraw + period;
      }
      runnerWorld?.render(snapshot, now);
      updateHud(snapshot);
      runnerUi.play.classList.toggle('is-loading', loading);
    }
    processEvents();
    if (snapshot.status === 'finished') { finishDefense(); return; }
    runnerFrame = requestAnimationFrame(renderFrame);
  }
  function startDefense() {
    if (!gameOpen()) { stopDefense(); return; }
    unlockAudio();
    root.requireStudent?.(() => { if (gameOpen() && accountIdentity()) { root.showScreen?.('defense'); beginRun(); } });
  }
  function beginRun() {
    initWordRunner(); if (!runnerUi) return; stopDefense(); runnerIdentity = accountIdentity();
    runnerUi.intro.classList.add('hidden'); runnerUi.result.classList.add('hidden'); runnerUi.play.classList.remove('hidden');
    document.body.classList.add('runner-active');
    runnerUi.input.disabled = false; runnerUi.input.value = ''; runnerUi.input.setAttribute('aria-label', `${modeLabel(selectedMode)}输入区`);
    runnerUi.input.placeholder = selectedMode === 'zh' ? '输入动作卡词语' : 'Type a word';
    runnerUi.play.classList.remove('is-paused', 'is-loading'); runnerUi.play.inert = false; runnerUi.intro.inert = true;
    root.beginScoreSession?.('defense'); runnerCore = new WordRunnerCore({ words: getWords(), mode: selectedMode });
    runnerCore.start(); runnerRecorded = false; runnerLastFrame = null; nextDraw = 0; lastCommandVersion = -1;runnerLastMilestone=0;
    runnerLite = isLiteGraphics();
    ensureWorld();
    runnerWorld?.resize(); renderCommands(); updateInputFeedback(); updateHud(runnerCore.snapshot());
    focusRunnerInput(); runnerFrame = requestAnimationFrame(renderFrame);
  }
  function finishDefense() {
    if (!runnerCore || runnerRecorded || !sessionValid()) return;
    runnerRecorded = true; cancelAnimationFrame(runnerFrame); runnerFrame = 0;
    runnerUi.input.disabled = true; runnerUi.input.blur();
    const stats = runnerCore.stats();
    if (stats.chars > 0) root.addRecord?.({ type: 'defense', mode: selectedMode, title: modeLabel(selectedMode), cpm: stats.cpm, acc: stats.acc, chars: stats.chars, durationMs: Math.round(stats.elapsed * 1000), distance: stats.distance, coins: stats.coins, bestCombo: stats.bestCombo });
    el('runner-result-title').textContent = '本次旅程结束';
    el('runner-result-copy').textContent = `完成 ${stats.completed} 次动作，收集 ${stats.coins} 枚金币。${stats.chars ? `正确输入 ${stats.chars} 字。` : '本局没有完成词语输入，成绩未计入。'}`;
    el('runner-result-distance').textContent = stats.distance; el('runner-result-cpm').textContent = stats.cpm;
    el('runner-result-acc').textContent = `${Math.round(stats.acc)}%`; el('runner-result-combo').textContent = stats.bestCombo;
    runnerUi.result.classList.remove('hidden'); runnerUi.play.inert = true; playSound('finish'); refreshLeaderboard();
    el('runner-restart').focus({ preventScroll: true });
  }
  function stopDefense() {
    document.body.classList.remove('runner-active');
    cancelAnimationFrame(runnerFrame); runnerFrame = 0; clearTimeout(setFeedback.timer);clearTimeout(milestoneTimer);
    clearTimeout(leaderboardTimer); leaderboardMode = null; leaderboardIdentity = null;
    if (runnerWorld) {
      // A WebGL fallback may already have replaced the original canvas.
      const canvas = runnerWorld.canvas;
      runnerWorld.destroy();
      runnerWorld = null;
      const fresh = canvas.cloneNode(false);
      delete fresh.dataset.renderer;
      fresh.removeAttribute('width');
      fresh.removeAttribute('height');
      canvas.replaceWith(fresh);
    }
    if (runnerUi) {
      el('runner-pending-jump').textContent = '';el('runner-milestone').textContent='';el('runner-milestone').classList.remove('is-visible');
      runnerUi.stage.classList.remove('is-hit-flash', 'is-shield-break');
      runnerUi.feedback.textContent = ''; runnerUi.input.disabled = true; runnerUi.input.value = ''; runnerUi.input.blur();
    }
    runnerCore?.stop(); runnerCore = null; runnerIdentity = null; runnerLastFrame = null; nextDraw = 0; composing = false; lastComposition = null;
  }
  function enterDefense() {
    if (!gameOpen()) return;
    root.requireStudent?.(() => {
      if (!gameOpen() || !accountIdentity()) return;
      initWordRunner(); root.showScreen?.('defense'); if (!runnerUi) return; stopDefense();
      runnerUi.intro.classList.remove('hidden'); runnerUi.intro.inert = false; runnerUi.play.classList.add('hidden'); runnerUi.play.inert = false; runnerUi.result.classList.add('hidden');
      selectMode(root.LearningContent?.mode?.() || selectedMode); el('runner-start').focus({ preventScroll: true });
    });
  }
  root.initWordRunner = initWordRunner; root.enterDefense = enterDefense; root.startDefense = startDefense; root.stopDefense = stopDefense;
  root.handleRunnerMessage = handleRunnerMessage;
  root.WordRunner = { init: initWordRunner, enter: enterDefense, start: startDefense, stop: stopDefense, getCore: () => runnerCore, getRendererStats:()=>runnerWorld?.stats?.()||null, refreshSchoolIdentity:()=>runnerWorld?.refreshIdentity?.(), refreshLeaderboard };
  document.addEventListener('visibilitychange', () => { runnerLastFrame = null; nextDraw = 0; if (runnerCore) sessionValid(); });
  root.addEventListener('game-sound-change', event => {
    if (event.detail?.enabled === false) audioContext?.suspend?.().catch(() => {});
    else unlockAudio();
  });
  root.addEventListener('pagehide', stopDefense);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initWordRunner, { once: true }); else initWordRunner();
})(typeof globalThis !== 'undefined' ? globalThis : this);
