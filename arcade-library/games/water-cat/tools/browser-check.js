/* 真实浏览器端到端检查：新金币规则、皮肤奖励、自动流转与多界面。
 * 运行：node tools/browser-check.js
 */
'use strict';

const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

function loadWebSocketModule() {
  const candidates = ['ws'];
  if (process.env.DSH_NODE_EXECUTABLE) {
    candidates.push(path.join(path.dirname(process.env.DSH_NODE_EXECUTABLE), 'node_modules', 'ws'));
  }
  for (const candidate of candidates) {
    try {
      const mod = require(candidate);
      if (mod && typeof mod === 'function') return { module: mod, kind: 'ws' };
      if (mod && typeof mod.WebSocket === 'function') return { module: mod.WebSocket, kind: 'ws' };
    } catch (err) { /* 尝试下一个 */ }
  }
  if (typeof globalThis.WebSocket === 'function') return { module: globalThis.WebSocket, kind: 'native' };
  throw new Error('找不到可用的 WebSocket 实现');
}
const WS = loadWebSocketModule();

const BROWSER_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Users\\admin\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean);
const browserPath = BROWSER_CANDIDATES.find((candidate) => fs.existsSync(candidate));
if (!browserPath) {
  console.error('找不到 Chrome 或 Edge 浏览器');
  process.exit(2);
}

const PORT = 9333 + Math.floor(Math.random() * 200);
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'catwater-e2e-'));
const browserLog = path.join(profileDir, 'chrome.log');
const logFd = fs.openSync(browserLog, 'a');
const pageUrl = pathToFileURL(path.join(ROOT, 'index.html')).href;
const browser = spawn(browserPath, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--disable-crash-reporter',
  '--disable-breakpad',
  '--disable-extensions',
  '--disable-background-networking',
  '--no-first-run',
  '--no-default-browser-check',
  '--hide-scrollbars',
  '--window-size=1440,900',
  '--remote-debugging-port=' + PORT,
  '--user-data-dir=' + profileDir,
  pageUrl
], { stdio: ['ignore', logFd, logFd] });

let exitCode = 1;
let ws = null;
const wsKind = WS.kind;
let seq = 0;
const pending = new Map();
const problems = [];
const failures = [];
let injectId = 90000;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function check(condition, label, detail) {
  if (condition) {
    console.log('PASS  ' + label);
  } else {
    failures.push(label);
    console.log('FAIL  ' + label + (detail !== undefined ? '  -> ' + JSON.stringify(detail) : ''));
  }
}

async function findPageTarget() {
  const started = Date.now();
  while (Date.now() - started < 20000) {
    try {
      const res = await fetch('http://127.0.0.1:' + PORT + '/json/list');
      if (res.ok) {
        const list = await res.json();
        const page = list.find((item) => item.type === 'page');
        if (page) return page;
      }
    } catch (err) { /* 等待浏览器启动 */ }
    await wait(250);
  }
  throw new Error('无法连接 Chrome DevTools');
}

function send(method, params) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('CDP 命令超时: ' + method));
    }, 20000);
    pending.set(id, { resolve, reject, method, timer });
    try {
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    } catch (err) {
      pending.delete(id);
      clearTimeout(timer);
      reject(err);
    }
  });
}

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true
  });
  if (res.exceptionDetails) {
    const detail = res.exceptionDetails.exception && (res.exceptionDetails.exception.description || res.exceptionDetails.exception.value);
    throw new Error('页面脚本异常: ' + (detail || res.exceptionDetails.text) + '\n表达式: ' + expression);
  }
  return res.result ? res.result.value : undefined;
}

async function screenshot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const file = path.join(SHOTS, name);
  fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
  console.log('SHOT  ' + file);
}

async function clickAction(action) {
  return evaluate('(() => { const btn = document.querySelector(\'[data-action="' + action + '"]\'); if (!btn) return false; btn.click(); return true; })()');
}

async function clickSkin(id) {
  return evaluate('(() => { const btn = document.querySelector(\'button[data-skin="' + id + '"]\'); if (!btn || btn.disabled) return false; btn.click(); return true; })()');
}

async function keyEvent(type, code, key, vk) {
  await send('Input.dispatchKeyEvent', {
    type,
    code,
    key,
    windowsVirtualKeyCode: vk,
    nativeVirtualKeyCode: vk
  });
}

async function pressKey(code, key, vk) {
  await keyEvent('keyDown', code, key, vk);
  await keyEvent('keyUp', code, key, vk);
}

async function waitForPhase(expected, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const phase = await evaluate('window.__catGame.phase');
    if (phase === expected) return true;
    await wait(100);
  }
  return false;
}

async function waitForApp() {
  const started = Date.now();
  while (Date.now() - started < 10000) {
    try {
      const ready = await evaluate('!!(window.__catGame && window.__catGame.state)');
      if (ready) return;
    } catch (err) { /* 页面可能仍在加载 */ }
    await wait(100);
  }
  throw new Error('window.__catGame 未就绪');
}

async function setViewport(width, height, mobile) {
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: mobile || false,
    screenWidth: width,
    screenHeight: height
  });
}

async function reloadAndWait() {
  await send('Page.reload', { ignoreCache: true });
  await wait(250);
  await waitForApp();
  await wait(350);
}

async function snapshot() {
  return evaluate(`(() => {
    const g = window.__catGame;
    const s = g.state;
    const overlay = document.getElementById('overlay');
    const panel = overlay.querySelector('.panel');
    const ov = overlay.getBoundingClientRect();
    const pr = panel ? panel.getBoundingClientRect() : null;
    const chip = overlay.querySelector('.panel-kicker');
    return {
      phase: g.phase, mode: s.mode, levelIndex: s.levelIndex, coins: s.coins,
      landed: s.stats.landed, hits: s.stats.hits, blocked: s.stats.blocked,
      levelsCleared: s.stats.levelsCleared, totalSpawned: s.totalSpawned,
      overlayHidden: overlay.hidden, overlayClass: overlay.className,
      overlayPosition: getComputedStyle(overlay).position,
      panelInside: pr ? (pr.top >= ov.top - 1 && pr.bottom <= ov.bottom + 1 && pr.left >= ov.left - 1 && pr.right <= ov.right + 1) : null,
      overlayScrollable: overlay.scrollHeight > overlay.clientHeight + 1,
      kicker: chip ? chip.textContent : null,
      equipped: g.equippedSkin, unlocked: g.unlockedSkins,
      primary: document.activeElement ? document.activeElement.getAttribute('data-action') : null,
      hudCoins: document.getElementById('hudCoins').textContent,
      hudLevel: document.getElementById('hudLevel').textContent,
      hudLevelName: document.getElementById('hudLevelName').textContent,
      hudAria: document.getElementById('coinsGroup').getAttribute('aria-label'),
      meterNow: document.getElementById('coinMeter').getAttribute('aria-valuenow'),
      meterWidth: document.getElementById('coinMeterFill').style.width,
      balloons: s.balloons.length, invuln: Number(s.invuln.toFixed(3)),
      finished: s.finish ? s.finish.type : null,
      autoRemaining: Number((g.autoRemaining || 0).toFixed(2)),
      introRemaining: Number((g.introRemaining || 0).toFixed(2)),
      stateTime: Number(s.time.toFixed(3)),
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      scrollHeight: document.documentElement.scrollHeight, innerHeight: window.innerHeight
    };
  })()`);
}

async function stopSpawns(extra) {
  await evaluate(`(() => {
    const s = window.__catGame.state;
    s.spawnTimer = 9999;
    s.balloons = [];
    s.finish = null;
    s.invuln = 0;
    s.cat.x = 480;
    s.cat.vx = 0;
    ${extra || ''}
  })()`);
}

async function injectGround(x) {
  injectId += 1;
  await evaluate(`(() => {
    const s = window.__catGame.state;
    s.balloons.push({ id: ${injectId}, x: ${x}, y: 540, gen: 0, radius: 25, state: 'falling', age: 1, life: 1, cloneTimer: 0.5, drift: 0, baseShade: 1, shade: 1, seed: 0, dead: false });
  })()`);
}

async function injectCatHit() {
  injectId += 1;
  await evaluate(`(() => {
    const s = window.__catGame.state;
    s.balloons.push({ id: ${injectId}, x: s.cat.x, y: 486, gen: 0, radius: 25, state: 'falling', age: 1, life: 1, cloneTimer: 0.5, drift: 0, baseShade: 1, shade: 1, seed: 0, dead: false });
  })()`);
}

async function main() {
  const target = await findPageTarget();
  ws = new WS.module(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    if (wsKind === 'ws') {
      ws.once('open', resolve);
      ws.once('error', reject);
    } else {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    }
  });
  const handleCdpMessage = (rawText) => {
    let msg;
    try { msg = JSON.parse(rawText); } catch (err) { return; }
    if (msg.id && pending.has(msg.id)) {
      const item = pending.get(msg.id);
      pending.delete(msg.id);
      clearTimeout(item.timer);
      if (msg.error) item.reject(new Error(item.method + ': ' + msg.error.message));
      else item.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const details = msg.params.exceptionDetails;
      const text = details.exception && (details.exception.description || details.exception.value);
      problems.push('未捕获异常: ' + (text || details.text));
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      problems.push('console.error: ' + msg.params.args.map((a) => a.value || a.description || '').join(' '));
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      const entry = msg.params.entry;
      if (!/favicon/.test(entry.url || '')) problems.push('浏览器日志错误: ' + entry.text + ' ' + (entry.url || ''));
    }
  };
  if (wsKind === 'ws') {
    ws.on('message', (data) => handleCdpMessage(typeof data === 'string' ? data : data.toString()));
  } else {
    ws.addEventListener('message', (event) => {
      const data = event.data;
      if (typeof data === 'string') handleCdpMessage(data);
      else if (data && typeof data.text === 'function') data.text().then(handleCdpMessage).catch(() => {});
      else handleCdpMessage(String(data));
    });
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.bringToFront');
  await setViewport(1440, 900, false);
  await reloadAndWait();

  /* ---------- 1. 开始界面 ---------- */
  let info = await snapshot();
  const menuInfo = await evaluate(`(() => {
    const overlay = document.getElementById('overlay');
    const panel = document.querySelector('.menu-panel');
    const ov = overlay.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    return {
      menu: !!panel, mode: overlay.className, title: panel.querySelector('h2') ? panel.querySelector('h2').textContent.replace(/\\s+/g, '') : '',
      skins: document.querySelectorAll('.skin-btn').length, lockedSkins: document.querySelectorAll('.skin-btn.is-locked').length,
      selectedSkin: document.querySelector('.skin-btn.is-selected') ? document.querySelector('.skin-btn.is-selected').getAttribute('data-skin') : null,
      skinHead: document.querySelector('.skin-picker-head') ? document.querySelector('.skin-picker-head').textContent.replace(/\\s+/g, ' ') : '',
      starts: document.querySelectorAll('[data-action="start"]').length,
      deco: document.querySelectorAll('.menu-deco .deco-coin, .menu-deco .deco-balloon').length,
      panelInside: pr.top >= ov.top - 1 && pr.bottom <= ov.bottom + 1,
      canvas: [document.getElementById('game').width, document.getElementById('game').height]
    };
  })()`);
  console.log('menuInfo', JSON.stringify(menuInfo));
  check(info.phase === 'menu' && info.overlayClass.indexOf('mode-menu') !== -1, '初始进入独立的开始界面');
  check(menuInfo.menu && /方块猫/.test(menuInfo.title) && menuInfo.starts === 1, '开始界面标题与开始按钮存在');
  check(info.hudLevel === '1 / 10' && info.coins === 3 && info.hudCoins === '3' && info.meterNow === '3', 'HUD 初始显示第 1 关、3 枚金币');
  check(menuInfo.skins === 11 && menuInfo.lockedSkins === 10 && menuInfo.selectedSkin === 'none', '皮肤栏包含经典与 10 款待解锁皮肤');
  check(menuInfo.deco >= 2 && menuInfo.panelInside && !info.overflowX && info.primary === 'start', '开始界面装饰动画元素、面板与焦点正常');
  check(menuInfo.canvas[0] > 100 && menuInfo.canvas[1] > 100, 'Canvas 已按 DPR 初始化');
  await screenshot('desktop-menu.png');

  /* ---------- 2. 点击开始 → 关卡等待界面 → 自动开始 ---------- */
  check(await clickAction('start'), '点击开始游戏');
  await wait(350);
  info = await snapshot();
  const introInfo = await evaluate(`(() => {
    const panel = document.querySelector('.intro-panel');
    return { title: panel.querySelector('.intro-title') ? panel.querySelector('.intro-title').textContent.trim() : '',
      top: panel.querySelector('.intro-size') ? panel.querySelector('.intro-size').textContent.replace(/\\s+/g, ' ').trim() : '',
      lead: panel.querySelector('.intro-lead') ? panel.querySelector('.intro-lead').textContent.replace(/\\s+/g, ' ').trim() : '',
      chips: panel.querySelectorAll('.intro-chip').length,
      bar: !!document.getElementById('introBar'),
      startTime: window.__catGame.state.time };
  })()`);
  console.log('introInfo', JSON.stringify(introInfo));
  check(info.phase === 'intro' && info.overlayClass.indexOf('mode-intro') !== -1 && info.overlayHidden === false, '开始后先进入关卡开始等待界面');
  check(info.levelIndex === 0 && info.hudLevel === '1 / 10' && info.coins === 3 && info.hudCoins === '3', '等待界面阶段关卡与金币已初始化');
  check(introInfo.title === '初次溅水' && introInfo.chips === 3 && introInfo.bar, '等待界面显示关卡名、金币规则与倒计时进度条');
  check(introInfo.startTime === 0 && info.primary === 'skip-intro', '等待期间游戏未开始，可点“立即开始”跳过');
  await screenshot('desktop-intro.png');
  let auto = await waitForPhase('playing', 4500);
  await wait(180);
  info = await snapshot();
  check(auto && info.overlayHidden === true, '等待结束后自动进入游戏（无需点击）');
  check(info.primary !== 'skip-intro' && info.hudCoins === '3', '进入游戏后隐藏等待界面');
  check(/开始/.test(await evaluate('document.getElementById("banner").textContent')), '进入游戏时出现“开始！”动画提示');

  /* ---------- 3. 键盘与指针移动 ---------- */
  const x0 = await evaluate('window.__catGame.state.cat.x');
  await keyEvent('keyDown', 'ArrowLeft', 'ArrowLeft', 37);
  await wait(420);
  await keyEvent('keyUp', 'ArrowLeft', 'ArrowLeft', 37);
  await wait(80);
  const x1 = await evaluate('window.__catGame.state.cat.x');
  check(x1 < x0 - 80, '按住 ← 小猫向左移动', { before: x0, after: x1 });
  await keyEvent('keyDown', 'ArrowRight', 'ArrowRight', 39);
  await wait(320);
  await keyEvent('keyUp', 'ArrowRight', 'ArrowRight', 39);
  await wait(80);
  const x2 = await evaluate('window.__catGame.state.cat.x');
  check(x2 > x1 + 60, '按住 → 小猫向右移动', { before: x1, after: x2 });
  const rect = await evaluate('(() => { const r = document.getElementById("game").getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()');
  const dragClientX = rect.left + rect.width * (760 / 960);
  const dragClientY = rect.top + rect.height * 0.72;
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dragClientX, y: dragClientY, button: 'left', buttons: 1, clickCount: 1 });
  await wait(1100);
  const x3 = await evaluate('window.__catGame.state.cat.x');
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragClientX, y: dragClientY, button: 'left', buttons: 0, clickCount: 1 });
  await wait(80);
  check(Math.abs(x3 - 760) < 45, '按住屏幕让小猫追向指针位置', { target: 760, after: x3 });

  /* ---------- 4. 水球克隆与颜色变化 ---------- */
  let cloneInfo = null;
  for (let i = 0; i < 35; i += 1) {
    await wait(120);
    cloneInfo = await evaluate(`(() => {
      const s = window.__catGame.state;
      return { phase: window.__catGame.phase, count: s.balloons.length, gens: s.balloons.map(b => b.gen),
        shades: s.balloons.map(b => Number(b.shade.toFixed(3))), states: s.balloons.map(b => b.state), coins: s.coins };
    })()`);
    if (cloneInfo.count > 0 && cloneInfo.gens.some((g) => g >= 1)) break;
  }
  console.log('cloneInfo', JSON.stringify(cloneInfo));
  check(cloneInfo.phase === 'playing' && cloneInfo.count > 0 && cloneInfo.gens.some((g) => g >= 1), '水球会持续克隆出分身');
  check(cloneInfo.shades.some((v) => v > 0.02) && cloneInfo.shades.every((v) => v >= 0 && v <= 1), '水球颜色由深向浅推进');

  /* ---------- 5. 金币规则：落地 +1、砸中 -1、无敌挡下 ---------- */
  await stopSpawns('s.coins = 3;');
  await wait(120);
  let before = await snapshot();
  check(before.hudCoins === '3' && before.meterNow === '3', '测试前 HUD 金币为 3');
  await injectGround(150);
  await wait(260);
  let coinInfo = await snapshot();
  check(coinInfo.coins === 4 && coinInfo.hudCoins === '4' && coinInfo.landed === before.landed + 1, '水球落空消失 → 金币 +1，HUD 同步', coinInfo);
  check(Number(coinInfo.meterNow) === 4 && parseFloat(coinInfo.meterWidth) > parseFloat(before.meterWidth), '金币进度条同步增长');
  check(await evaluate('document.getElementById("coinsGroup").classList.contains("is-up")'), '金币增加时 HUD 播放向上弹跳动画');
  await injectCatHit();
  await wait(260);
  coinInfo = await snapshot();
  check(coinInfo.coins === 3 && coinInfo.hudCoins === '3' && coinInfo.hits === before.hits + 1, '水球砸中小猫 → 金币 -1，HUD 同步', coinInfo);
  check(coinInfo.invuln > 0, '受击后进入短暂无敌');
  check(await evaluate('document.getElementById("coinsGroup").classList.contains("is-down")'), '金币减少时 HUD 播放抖动动画');
  const afterHit = coinInfo;
  await injectCatHit();
  await wait(180);
  coinInfo = await snapshot();
  check(coinInfo.coins === 3 && coinInfo.blocked === afterHit.blocked + 1 && coinInfo.hits === afterHit.hits, '无敌期间的水球被挡下：不扣金币也不加分', coinInfo);

  /* ---------- 6. 暂停与继续 ---------- */
  await pressKey('KeyP', 'p', 80);
  await wait(200);
  info = await snapshot();
  check(info.phase === 'paused' && info.overlayClass.indexOf('mode-pause') !== -1 && info.overlayHidden === false, '按 P 进入独立暂停界面');
  check(info.primary === 'resume', '暂停面板聚焦继续按钮');
  const pausedTime = info.stateTime;
  await wait(320);
  const pausedAfter = await evaluate('Number(window.__catGame.state.time.toFixed(3))');
  check(Math.abs(pausedAfter - pausedTime) < 0.001, '暂停期间游戏时间不流逝');
  await pressKey('KeyP', 'p', 80);
  await wait(200);
  info = await snapshot();
  check(info.phase === 'playing' && info.overlayHidden === true && info.stateTime > pausedAfter, '再按 P 继续游戏');

  /* ---------- 7. 失败界面、自动重开本关 ---------- */
  await stopSpawns('s.coins = 1;');
  await wait(120);
  await injectCatHit();
  await wait(260);
  const zeroInfo = await snapshot();
  check(zeroInfo.coins === 0 && zeroInfo.finished === 'fail', '金币降到 0 触发失败倒计时', zeroInfo);
  auto = await waitForPhase('failure', 2600);
  await wait(120);
  info = await snapshot();
  const failDom = await evaluate(`(() => {
    const overlay = document.getElementById('overlay');
    return { kicker: overlay.querySelector('.panel-kicker') ? overlay.querySelector('.panel-kicker').textContent : '',
      title: overlay.querySelector('.fail-title') ? overlay.querySelector('.fail-title').textContent : '',
      rain: overlay.querySelectorAll('.rain-drop').length, dizzy: !!overlay.querySelector('.dizzy-cat'),
      coin: !!overlay.querySelector('.fail-coin'), bar: !!document.getElementById('autoBar'),
      primaryText: overlay.querySelector('[data-primary]') ? overlay.querySelector('[data-primary]').textContent : '',
      hint: overlay.querySelector('.auto-hint') ? overlay.querySelector('.auto-hint').textContent : '' };
  })()`);
  console.log('failDom', JSON.stringify(failDom));
  check(auto && info.phase === 'failure' && info.overlayClass.indexOf('mode-failure') !== -1, '金币小于 1 进入独立的失败界面');
  check(/金币耗尽/.test(failDom.kicker) && /0/.test(failDom.title) && failDom.primaryText === '立即重试', '失败界面文案与重试按钮正确');
  check(failDom.rain > 0 && failDom.dizzy && failDom.coin && failDom.bar && /自动回到本关/.test(failDom.hint), '失败界面带雨滴/晕猫/金币动画与自动重启提示');
  await screenshot('desktop-failure.png');
  auto = await waitForPhase('intro', 5000);
  await wait(150);
  info = await snapshot();
  const restartDom = await evaluate(`(() => {
    const panel = document.querySelector('.intro-panel');
    return { title: panel && panel.querySelector('.intro-title') ? panel.querySelector('.intro-title').textContent : '',
      mode: document.getElementById('overlay').className };
  })()`);
  check(auto && info.phase === 'intro' && info.levelIndex === 0, '失败后自动回到本关的开始等待界面', info);
  check(info.coins === 3 && info.hudCoins === '3' && info.hits === 0 && info.landed === 0 && restartDom.title === '初次溅水', '重开本关后金币回到 3，关卡统计恢复', info);
  check(await clickAction('skip-intro'), '点击“立即开始”跳过等待');
  await wait(250);
  info = await snapshot();
  check(info.phase === 'playing' && info.overlayHidden === true, '跳过等待后进入游戏');

  /* ---------- 8. 过关界面：奖励皮肤、自动进入下一关等待界面 ---------- */
  await stopSpawns('s.coins = 50;');
  await wait(120);
  const scaleInfo = await evaluate(`(() => {
    const C = window.CatCore;
    return { s0: C.catScaleForLevel(0), s1: C.catScaleForLevel(1), s9: C.catScaleForLevel(9),
      w0: C.getCatRect(480, 0).w, w1: C.getCatRect(480, 1).w, w9: C.getCatRect(480, 9).w };
  })()`);
  await injectGround(150);
  await wait(280);
  const winReady = await snapshot();
  check(winReady.coins === 51 && winReady.finished === 'win', '金币超过 50（达到 51）触发过关倒计时', winReady);
  auto = await waitForPhase('victory', 2600);
  await wait(150);
  info = await snapshot();
  const winDom = await evaluate(`(() => {
    const overlay = document.getElementById('overlay');
    return { kicker: overlay.querySelector('.panel-kicker') ? overlay.querySelector('.panel-kicker').textContent : '',
      title: overlay.querySelector('.win-title') ? overlay.querySelector('.win-title').textContent.trim() : '',
      reward: overlay.querySelector('.reward-name') ? overlay.querySelector('.reward-name').textContent.trim() : '',
      rewardLabel: overlay.querySelector('.reward-label') ? overlay.querySelector('.reward-label').textContent.trim() : '',
      rewardSvg: !!overlay.querySelector('.reward-icon svg'), chips: overlay.querySelectorAll('.win-chip').length,
      confetti: overlay.querySelectorAll('.confetti-piece').length, bar: !!document.getElementById('autoBar'),
      hint: overlay.querySelector('.auto-hint') ? overlay.querySelector('.auto-hint').textContent : '',
      primaryText: overlay.querySelector('[data-primary]') ? overlay.querySelector('[data-primary]').textContent : '' };
  })()`);
  console.log('winDom', JSON.stringify(winDom));
  check(auto && info.phase === 'victory' && info.overlayClass.indexOf('mode-victory') !== -1, '金币 >50 后进入独立的过关界面');
  check(winDom.reward === '蝴蝶结' && winDom.rewardSvg && /新皮肤奖励/.test(winDom.rewardLabel), '过关界面展示第 1 关皮肤奖励“蝴蝶结”');
  check(info.equipped === 'bow' && info.unlocked.indexOf('bow') !== -1 && info.unlocked.length === 1, '皮肤奖励自动解锁并换上', info);
  check(winDom.confetti > 0 && winDom.bar && /自动进入第 2 关/.test(winDom.hint) && /立即进入第 2 关/.test(winDom.primaryText), '过关界面带彩带动画并提示自动进入下一关等待界面');
  check(Number(info.meterNow) === 51 && parseFloat(info.meterWidth) > 99, '金币达到 51，HUD 进度条满格');
  check(scaleInfo.s1 > scaleInfo.s0 && scaleInfo.s9 > scaleInfo.s1 && scaleInfo.w1 > scaleInfo.w0 && scaleInfo.w9 > scaleInfo.w1, '小猫体型与碰撞体积随关卡递增', scaleInfo);
  await screenshot('desktop-victory.png');
  auto = await waitForPhase('intro', 5200);
  await wait(150);
  info = await snapshot();
  const nextIntroDom = await evaluate(`(() => {
    const panel = document.querySelector('.intro-panel');
    return { title: panel.querySelector('.intro-title') ? panel.querySelector('.intro-title').textContent.trim() : '',
      size: panel.querySelector('.intro-size') ? panel.querySelector('.intro-size').textContent.replace(/\\s+/g, ' ').trim() : '',
      catValue: panel.querySelector('.intro-cat-value') ? panel.querySelector('.intro-cat-value').textContent.trim() : '',
      kicker: panel.querySelector('.panel-kicker') ? panel.querySelector('.panel-kicker').textContent : '' };
  })()`);
  console.log('nextIntroDom', JSON.stringify(nextIntroDom));
  check(auto && info.phase === 'intro' && info.levelIndex === 1 && info.overlayClass.indexOf('mode-intro') !== -1, '过关后自动进入第 2 关的开始等待界面');
  check(info.coins === 3 && info.hudLevel === '2 / 10' && nextIntroDom.title === '微风细雨' && /第 2 关/.test(nextIntroDom.kicker), '下一关等待界面重置金币并更新关卡信息', info);
  check(/第 2 阶/.test(nextIntroDom.size) && /蝴蝶结/.test(nextIntroDom.catValue) && info.equipped === 'bow', '下一关等待界面显示猫咪变大并可预览新皮肤', nextIntroDom);
  await screenshot('desktop-intro2.png');
  check(await clickAction('skip-intro'), '第 2 关点击立即开始');
  await wait(250);
  info = await snapshot();
  check(info.phase === 'playing' && info.hudLevel === '2 / 10' && info.coins === 3 && info.hudCoins === '3' && info.equipped === 'bow', '进入第 2 关游戏，金币重置为 3，皮肤保留');

  /* ---------- 9. 最终关：通关终点界面 ---------- */
  await evaluate('window.__catGame.debugUnlockAllSkins()');
  await wait(100);
  info = await snapshot();
  check(info.unlocked.length === 10 && info.equipped === 'halo', '调试解锁全部皮肤（用于检查终点界面）');
  await evaluate('window.__catGame.jumpToLevel(9)');
  await wait(250);
  info = await snapshot();
  const finalIntroDom = await evaluate(`(() => {
    const panel = document.querySelector('.intro-panel');
    return { kicker: panel.querySelector('.panel-kicker') ? panel.querySelector('.panel-kicker').textContent : '',
      title: panel.querySelector('.intro-title') ? panel.querySelector('.intro-title').textContent.trim() : '',
      size: panel.querySelector('.intro-size') ? panel.querySelector('.intro-size').textContent.replace(/\\s+/g, ' ').trim() : '' };
  })()`);
  check(info.phase === 'intro' && info.levelIndex === 9 && finalIntroDom.title === '暴雨终章' && /最终关/.test(finalIntroDom.kicker) && /第 10 阶/.test(finalIntroDom.size), '最终关等待界面信息正确', finalIntroDom);
  check(await clickAction('skip-intro'), '最终关点击立即开始');
  await wait(250);
  info = await snapshot();
  check(info.phase === 'playing' && info.hudLevel === '10 / 10', '进入第 10 关游戏');
  await wait(2800);
  info = await snapshot();
  check(info.phase === 'playing' && info.totalSpawned > 0, '第 10 关正常生成并克隆水球');
  await screenshot('desktop-play.png');
  await stopSpawns('s.coins = 50;');
  await wait(120);
  await injectGround(150);
  auto = await waitForPhase('victory', 2600);
  await wait(120);
  info = await snapshot();
  const finalWinDom = await evaluate(`(() => {
    const overlay = document.getElementById('overlay');
    return { kicker: overlay.querySelector('.panel-kicker') ? overlay.querySelector('.panel-kicker').textContent : '',
      reward: overlay.querySelector('.reward-name') ? overlay.querySelector('.reward-name').textContent.trim() : '',
      primaryText: overlay.querySelector('[data-primary]') ? overlay.querySelector('[data-primary]').textContent : '' };
  })()`);
  check(auto && info.phase === 'victory' && /第 10 关完成/.test(finalWinDom.kicker) && finalWinDom.reward === '彩虹光环', '第 10 关过关界面展示最终皮肤奖励', finalWinDom);
  check(finalWinDom.primaryText === '查看通关结果', '最终关过关按钮为“查看通关结果”');
  auto = await waitForPhase('ending', 5200);
  await wait(150);
  info = await snapshot();
  const endingDom = await evaluate(`(() => {
    const overlay = document.getElementById('overlay');
    return { kicker: overlay.querySelector('.panel-kicker') ? overlay.querySelector('.panel-kicker').textContent : '',
      title: overlay.querySelector('.ending-title') ? overlay.querySelector('.ending-title').textContent.trim() : '',
      shelf: overlay.querySelectorAll('.ending-shelf .shelf-item').length,
      confetti: overlay.querySelectorAll('.confetti-piece').length,
      stats: overlay.querySelector('.stat-grid') ? overlay.querySelector('.stat-grid').textContent.replace(/\\s+/g, ' ').trim() : '',
      primaryText: overlay.querySelector('[data-primary]') ? overlay.querySelector('[data-primary]').textContent : '' };
  })()`);
  console.log('endingDom', JSON.stringify(endingDom));
  check(auto && info.phase === 'ending' && info.overlayClass.indexOf('mode-ending') !== -1, '第 10 关过关后自动进入独立的通关终点界面');
  check(/10 \/ 10 全部通关/.test(endingDom.kicker) && endingDom.shelf === 10 && endingDom.confetti > 0 && endingDom.primaryText === '再玩一次', '终点界面展示 10 款皮肤、彩带动画与再玩一次按钮', endingDom);
  check(/解锁皮肤\s*10 \/ 10/.test(endingDom.stats), '终点界面统计显示解锁 10/10 皮肤', endingDom.stats);
  await screenshot('desktop-ending.png');

  /* ---------- 10. 再玩一次 → 等待界面；回主页选皮肤 ---------- */
  check(await clickAction('again'), '终点界面点击再玩一次');
  await wait(280);
  info = await snapshot();
  check(info.phase === 'intro' && info.levelIndex === 0 && info.coins === 3 && info.hits === 0 && info.landed === 0 && info.levelsCleared === 0 && info.overlayClass.indexOf('mode-intro') !== -1, '再玩一次回到第 1 关等待界面并重置本局统计', info);
  check(info.unlocked.length === 10 && info.equipped === 'halo', '再玩一次保留已解锁皮肤');
  check(await clickAction('skip-intro'), '再玩一次后跳过等待');
  await wait(220);
  await pressKey('KeyP', 'p', 80);
  await wait(180);
  check(await clickAction('home'), '暂停面板返回主页');
  await wait(220);
  info = await snapshot();
  const skinMenu = await evaluate(`(() => {
    const row = document.querySelector('.skin-row');
    return { picker: !!row, buttons: document.querySelectorAll('.skin-btn').length, locked: document.querySelectorAll('.skin-btn.is-locked').length,
      selected: document.querySelector('.skin-btn.is-selected') ? document.querySelector('.skin-btn.is-selected').getAttribute('data-skin') : null,
      head: document.querySelector('.skin-picker-head') ? document.querySelector('.skin-picker-head').textContent.replace(/\\s+/g, ' ') : '',
      scrollW: row ? row.scrollWidth : 0, clientW: row ? row.clientWidth : 0 };
  })()`);
  console.log('skinMenu', JSON.stringify(skinMenu));
  check(info.phase === 'menu' && info.overlayClass.indexOf('mode-menu') !== -1 && skinMenu.picker, '回到独立开始界面，显示皮肤选择器');
  check(skinMenu.buttons === 11 && skinMenu.locked === 0 && /已解锁 10 \/ 10/.test(skinMenu.head) && skinMenu.selected === 'halo', '皮肤选择器显示 10/10 已解锁、当前选中彩虹光环');
  check(await clickSkin('crown'), '在开始界面点击皮肤“小皇冠”');
  await wait(220);
  info = await snapshot();
  const selectedAfter = await evaluate('document.querySelector(".skin-btn.is-selected") ? document.querySelector(".skin-btn.is-selected").getAttribute("data-skin") : null');
  check(info.equipped === 'crown' && selectedAfter === 'crown', '切换皮肤成功并更新选择状态', { equipped: info.equipped, selected: selectedAfter });
  await screenshot('desktop-menu.png');

  /* ---------- 11. 1280×720 笔记本视口 ---------- */
  await setViewport(1280, 720, false);
  await reloadAndWait();
  const laptop = await evaluate(`(() => {
    const overlay = document.getElementById('overlay');
    const panel = document.querySelector('.menu-panel');
    const ov = overlay.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    const footer = document.querySelector('.site-footer').getBoundingClientRect();
    return {
      innerWidth: window.innerWidth, innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight,
      panelInside: pr.top >= ov.top - 1 && pr.bottom <= ov.bottom + 1,
      overlayScrollable: overlay.scrollHeight > overlay.clientHeight + 1,
      overlayHeight: overlay.clientHeight, panelHeight: Math.round(pr.height), footerBottom: Math.round(footer.bottom),
      equipped: window.__catGame.equippedSkin, unlocked: window.__catGame.unlockedSkins.length,
      selected: document.querySelector('.skin-btn.is-selected') ? document.querySelector('.skin-btn.is-selected').getAttribute('data-skin') : null
    };
  })()`);
  console.log('laptop', JSON.stringify(laptop));
  check(laptop.scrollWidth <= laptop.innerWidth + 1 && laptop.scrollHeight <= laptop.innerHeight + 1, '1280×720 视口无滚动条', laptop);
  check(laptop.panelInside && !laptop.overlayScrollable && laptop.footerBottom <= laptop.innerHeight + 1, '1280×720 下开始界面无需滚动即可完整显示', laptop);
  check(laptop.equipped === 'crown' && laptop.unlocked === 10 && laptop.selected === 'crown', '刷新后仍保留已解锁皮肤与当前选择');
  await screenshot('desktop-720.png');

  /* ---------- 12. 手机 390×844：触屏、等待界面、过关界面 ---------- */
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await setViewport(390, 844, true);
  await reloadAndWait();
  info = await snapshot();
  const mobileMenu = await evaluate(`(() => {
    const overlay = document.getElementById('overlay');
    const panel = document.querySelector('.menu-panel');
    const ov = overlay.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    const touch = document.querySelector('.touch-controls');
    return { position: getComputedStyle(overlay).position, overlayHeight: overlay.clientHeight, panelHeight: Math.round(pr.height),
      panelInside: pr.top >= ov.top - 1 && pr.bottom <= ov.bottom + 1, overlayScrollable: overlay.scrollHeight > overlay.clientHeight + 1,
      touchDisplay: getComputedStyle(touch).display, coarse: matchMedia('(pointer: coarse)').matches,
      skins: document.querySelectorAll('.skin-btn').length, selected: document.querySelector('.skin-btn.is-selected') ? document.querySelector('.skin-btn.is-selected').getAttribute('data-skin') : null };
  })()`);
  console.log('mobileMenu', JSON.stringify(mobileMenu));
  check(info.phase === 'menu' && mobileMenu.position === 'fixed' && mobileMenu.overlayHeight === 844, '手机端开始界面改为全屏固定遮罩');
  check(mobileMenu.panelInside && !mobileMenu.overlayScrollable && !info.overflowX, '手机端开始界面完整显示且无横向溢出', mobileMenu);
  check(mobileMenu.touchDisplay === 'flex' && mobileMenu.coarse, '触屏设备显示左右移动按钮');
  check(mobileMenu.skins === 11 && mobileMenu.selected === 'crown', '手机端开始界面显示皮肤选择器并保留选择');
  await screenshot('mobile-menu.png');
  check(await clickAction('start'), '手机端点击开始游戏');
  await wait(320);
  info = await snapshot();
  const mobileIntro = await evaluate(`(() => {
    const overlay = document.getElementById('overlay');
    const panel = document.querySelector('.intro-panel');
    const ov = overlay.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    return { panelInside: pr.top >= ov.top - 1 && pr.bottom <= ov.bottom + 1,
      overlayScrollable: overlay.scrollHeight > overlay.clientHeight + 1,
      overlayHeight: overlay.clientHeight, panelHeight: Math.round(pr.height), title: panel.querySelector('.intro-title') ? panel.querySelector('.intro-title').textContent.trim() : '' };
  })()`);
  check(info.phase === 'intro' && mobileIntro.title === '初次溅水' && mobileIntro.panelInside && !mobileIntro.overlayScrollable, '手机端关卡等待界面完整显示', mobileIntro);
  await screenshot('mobile-intro.png');
  check(await clickAction('skip-intro'), '手机端点击立即开始');
  await wait(250);
  info = await snapshot();
  const mobilePlayInfo = await evaluate(`(() => {
    const touch = document.querySelector('.touch-controls');
    return { touchDisplay: getComputedStyle(touch).display, gameStarted: window.__catGame.phase === 'playing' };
  })()`);
  check(mobilePlayInfo.gameStarted && mobilePlayInfo.touchDisplay === 'flex', '手机端进入游戏并显示触屏按钮');
  const mobileRect = await evaluate('(() => { const r = document.getElementById("game").getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()');
  const tx = mobileRect.left + mobileRect.width * 0.18;
  const ty = mobileRect.top + mobileRect.height * 0.72;
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
  await wait(900);
  const touchX1 = await evaluate('window.__catGame.state.cat.x');
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: mobileRect.left + mobileRect.width * 0.80, y: ty, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
  await wait(1250);
  const touchX2 = await evaluate('window.__catGame.state.cat.x');
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check(touchX1 < 430, '触摸屏幕左侧，小猫向左移动', { catX: touchX1 });
  check(touchX2 > 600, '手指拖到右侧，小猫追向右侧', { catX: touchX2 });
  const btnInfo = await evaluate('(() => { const b = document.getElementById("touchLeft").getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()');
  const catBeforeBtn = await evaluate('window.__catGame.state.cat.x');
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: btnInfo.x, y: btnInfo.y, id: 2, radiusX: 4, radiusY: 4, force: 1 }] });
  await wait(420);
  const catAfterBtn = await evaluate('window.__catGame.state.cat.x');
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check(catAfterBtn < catBeforeBtn - 70, '按住触屏向左按钮能让小猫左移', { before: catBeforeBtn, after: catAfterBtn });

  await evaluate('window.__catGame.jumpToLevel(4)');
  await wait(250);
  check(await clickAction('skip-intro'), '手机端跳到第 5 关并立即开始');
  await wait(3300);
  await screenshot('mobile-play.png');
  await stopSpawns('s.coins = 50;');
  await wait(120);
  await injectGround(150);
  auto = await waitForPhase('victory', 2600);
  await wait(140);
  info = await snapshot();
  const mobileWin = await evaluate(`(() => {
    const overlay = document.getElementById('overlay');
    const panel = overlay.querySelector('.win-panel');
    const ov = overlay.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    return { panelInside: pr.top >= ov.top - 1 && pr.bottom <= ov.bottom + 1, overlayScrollable: overlay.scrollHeight > overlay.clientHeight + 1,
      reward: panel.querySelector('.reward-name') ? panel.querySelector('.reward-name').textContent.trim() : '',
      overlayHeight: overlay.clientHeight, panelHeight: Math.round(pr.height) };
  })()`);
  console.log('mobileWin', JSON.stringify(mobileWin));
  check(auto && info.phase === 'victory' && info.overlayClass.indexOf('mode-victory') !== -1, '手机端金币超过 50 后进入过关界面');
  check(mobileWin.panelInside && !mobileWin.overlayScrollable && mobileWin.reward.length > 0, '手机端过关奖励界面完整显示', mobileWin);
  await screenshot('mobile-victory.png');

  /* ---------- 13. 320px 窄屏 ---------- */
  await setViewport(320, 700, true);
  await reloadAndWait();
  const narrow = await evaluate(`(() => {
    const overlay = document.getElementById('overlay');
    const panel = document.querySelector('.menu-panel');
    const ov = overlay.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    return { innerWidth: window.innerWidth, scrollWidth: document.documentElement.scrollWidth,
      overlayScrollable: overlay.scrollHeight > overlay.clientHeight + 1, overlayHeight: overlay.clientHeight,
      panelHeight: Math.round(pr.height), panelWidth: Math.round(pr.width),
      panelInside: pr.top >= ov.top - 1 && pr.bottom <= ov.bottom + 1 && pr.left >= -1 && pr.right <= window.innerWidth + 1 };
  })()`);
  console.log('narrow', JSON.stringify(narrow));
  check(narrow.scrollWidth <= narrow.innerWidth + 1 && narrow.panelInside, '320px 窄屏无横向溢出，开始面板在屏幕内');
  check(!narrow.overlayScrollable, '320px 窄屏开始界面无需滚动即可完整显示', narrow);
  await screenshot('mobile-320-menu.png');

  console.log('\n--- problems (' + problems.length + ') ---');
  for (const p of problems) console.log(p);
  check(problems.length === 0, '运行期间无未捕获异常 / console.error / 浏览器错误');
  console.log('\n--- failures (' + failures.length + ') ---');
  for (const f of failures) console.log('- ' + f);
  exitCode = failures.length === 0 ? 0 : 1;
}

async function cleanup() {
  try {
    if (ws) {
      try { ws.close(); } catch (err) {}
    }
  } catch (err) {}
  if (exitCode !== 0) {
    try {
      const text = fs.readFileSync(browserLog, 'utf8');
      console.error('--- browser log (tail) ---');
      console.error(text.split(/\r?\n/).slice(-25).join('\n'));
    } catch (err) {}
  }
  try {
    spawnSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], { stdio: 'ignore', timeout: 8000 });
  } catch (err) {}
  try { fs.closeSync(logFd); } catch (err) {}
  try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (err) {}
}

(async () => {
  try {
    await main();
  } catch (err) {
    console.error('TEST ERROR:', err && err.stack ? err.stack : err);
    exitCode = 1;
    try {
      console.error('--- problems collected so far ---');
      for (const p of problems) console.error(p);
    } catch (e) {}
  } finally {
    await cleanup();
    process.exit(exitCode);
  }
})();
