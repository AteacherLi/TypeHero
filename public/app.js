/* ================= TypeHero 前端 ================= */
'use strict';
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c])); }
const $ = (id) => document.getElementById(id);
function toast(msg, ms = 2400) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  $('toast-wrap').appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
  $('screen-' + name).classList.remove('hidden');
  if (name === 'lobby') refreshLobbyUI();
  window.onScreenChanged?.(name);
}

/* ---------- 连接 ---------- */
let ws = null, myId = null, myName = '玩家';
let online = 0, lobbyRooms = [], battleEnabled = true;
let curRoom = null, race = null, contentSummaryList = [], pendingSolo = null;
const GAME_NAMES = { race: '打字赛车', moba: '推塔对战' };
const MOBA_TOKENS = [];

const sceneLoads=new Map();
const activeScenes={};
function sceneQuality(){return window.classroomConfig?.graphicsQuality==='lite'?'lite':'standard';}
window.getGamePerformanceStats=()=>({tower:window.MobaArena?.stats?.()||null,runner:window.WordRunner?.getRendererStats?.()||null});
function sceneReady(game){
  const kind=game==='race'?'race':'moba';
  return activeScenes[kind]===sceneQuality()&&!!window[kind==='race'?'Race3D':'MobaArena'];
}
async function loadScene(game,preload=false){
  if(game==='farm')return import('./farm-world.js');
  const kind=game==='race'?'race':'moba',quality=sceneQuality(),key=kind+'-'+quality;
  if(!sceneLoads.has(key)){
    const file=kind==='race'?(quality==='lite'?'./race-lite.js':'./race3d.js'):(quality==='lite'?'./moba-lite.js':'./moba.js');
    const promise=import(file).catch(error=>{sceneLoads.delete(key);throw error;});
    sceneLoads.set(key,promise);
  }
  const module=await sceneLoads.get(key),name=kind==='race'?'Race3D':'MobaArena';
  // Imports may finish after a teacher changes quality. Bind only the latest choice.
  if(preload)return module;
  if(quality!==sceneQuality())return loadScene(game);
  if(activeScenes[kind]&&activeScenes[kind]!==quality&&race&&!race.settled)return module;
  if(activeScenes[kind]!==quality){
    window[name]?.stop?.();
    if(kind==='race'&&window[name])$('r3d')?.querySelectorAll('canvas').forEach(el=>el.remove());
    window[name]=module[name];
    activeScenes[kind]=quality;
  }
  return module;
}
function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => { $('conn-dot').className = 'dot on'; if ($('connection-label')) $('connection-label').textContent = '课堂已连接'; };
  ws.onclose = e => { window.accountDisconnected?.(e.currentTarget);window.ArcadeNet?.stop?.(); $('conn-dot').className = 'dot off'; if ($('connection-label')) $('connection-label').textContent = '正在重连'; pendingSolo = null; if (race?.online || curRoom) { exitOnlineRoom(); toast('连接已中断，正在重连；请重新加入房间。', 5000); } setTimeout(connect, 1500); };
  const socket=ws;
  // Keep round messages in order when a player joins a match before the renderer is ready.
  let loading=null;
  socket.onmessage = e=>{
    if(socket!==ws)return;
    const m=JSON.parse(e.data);
    if(loading){loading.push(m);return;}
    dispatch(m);
  };
  function dispatch(m){
    if(curRoom && (m.type==='race_start'&&!sceneReady('race') || m.type==='siege_start'&&!sceneReady('moba'))&&curRoom?.id===m.roomId){
      const roomId=m.roomId, queue=loading=[m], started=Date.now();
      loadScene(m.type==='race_start'?'race':'siege').then(()=>{
        loading=null;
        if(socket!==ws||socket.readyState!==1)return;
        if(curRoom?.id!==roomId){for(const next of queue.slice(1))if(!/^(race_|siege_|progress)/.test(next.type))dispatch(next);return;}
        if(m.type==='race_start')m.countdown=Math.max(0,(m.countdown??3000)-(Date.now()-started));
        for(const next of queue)dispatch(next);
      },()=>{
        loading=null;
        if(socket!==ws)return;
        if(curRoom?.id===roomId)leaveRoom();
        toast('场景加载失败，请重新加入房间。');
        for(const next of queue.slice(1))if(!/^(race_|siege_|progress)/.test(next.type))dispatch(next);
      });
      return;
    }
    window.CupBoard?.receive(m);
    if(m.type==='account_renamed'&&studentAccount?.id===m.user.id){
      studentAccount=m.user;myName=m.user.name;$('my-name').textContent=myName;$('profile-initial').textContent=myName[0];
      updateAccountChip();return;
    }
    if(window.handleRunnerMessage?.(m))return;
    if(window.handleClassroomMessage?.(m))return;
    if(window.handleFarmSocialMessage?.(m))return;
    if (window.handleAccountMessage?.(m)) return;
    if (m.type === 'race_start' || m.type === 'siege_start') {
      if (m.roomId !== curRoom?.id) return;
      curRoom.status = 'countdown'; curRoom.round = m.round;
    }
    if (window.handleSiegeMessage?.(m)) return;
    if (window.handleArcadeMessage?.(m)) return;
    switch (m.type) {
      case 'welcome':
        window.lastWelcome=m;window.accountWelcome?.(m);
        if(m.classroomConfig)window.setClassroomConfig?.(m.classroomConfig);
        myId = m.id; myName = m.name; $('my-name').textContent = myName;
        online = m.online; battleEnabled = m.battleEnabled !== false;
        if (m.content) contentSummaryList = m.content;
        applyBattleUI(); updateOnlineUI();
        window.restoreProfile?.();
        break;
      case 'content': contentSummaryList = m.content; break;
      case 'game_locked':toast(m.msg||'老师暂未开放这个玩法');break;
      case 'result_rejected':toast(m.msg||'成绩未通过校验');break;
      case 'text':
        if (pendingSolo) { const fn = pendingSolo; pendingSolo = null; fn(m.text); }
        else if (race && race.pendingText) { const fn = race.pendingText; race.pendingText = null; fn(m.text); }
        break;
      case 'lobby':
        online = m.online; lobbyRooms = m.rooms; battleEnabled = m.battleEnabled !== false;
        updateOnlineUI(); applyBattleUI();
        if (!$('screen-lobby').classList.contains('hidden')) refreshLobbyUI();
        break;
      case 'joined':
        curRoom = {id:m.roomId, players:[], status:'joining'};
        $('chat-log').replaceChildren(); $('chat-input').value = '';
        // Large rooms coalesce state updates. Never expose the previous room's controls.
        $('rm-title').textContent = '正在加入…'; $('rm-count').textContent = $('rm-status').textContent = '';
        $('rm-players').replaceChildren(); window.RoomUI?.clear();
        for (const id of ['host-tools','btn-start','rm-large-note']) $(id).classList.add('hidden');
        $('btn-ready').disabled = true; showScreen('room'); break;
      case 'room_players':
        if (curRoom?.id === m.roomId && curRoom.round === m.round) window.RoomUI?.setPlayersPage(m);
        break;
      case 'room_reset':
        if (curRoom?.id !== m.roomId) break;
        curRoom.status = 'waiting'; quitRace(); toast(m.msg); break;
      case 'room_kicked': case 'room_closed':
        if (curRoom && (!m.roomId || m.roomId === curRoom.id)) { exitOnlineRoom(); toast(m.msg || '老师关闭了当前房间'); }
        break;
      case 'room':
        if (curRoom?.id === m.room.id) { curRoom = m.room; renderRoom();window.prepareRoomScene?.(curRoom.game); }
        break;
      case 'race_start': startOnlineRace(m); break;
      case 'race_board': updateOnlineRaceBoard(m); break;
      case 'race_end': finishOnlineRace(m); break;
      case 'chat': addChat(m.from, m.text); break;
      case 'toast': toast(m.msg, m.long ? 6000 : 2400); break;
      case 'lobby_state': online = m.online; lobbyRooms = m.rooms; updateOnlineUI(); refreshLobbyUI(); break;
    }
  };
}
function send(obj) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(obj)); return true; } toast('正在连接课堂服务，请稍后重试。'); return false; }
function updateOnlineUI() {
  $('online-count').textContent = `在线 ${online} 人`;
  $('l-online').textContent = online;
  $('l-rooms').textContent = lobbyRooms.length;
}
function applyBattleUI() {
  $('battle-notice').classList.toggle('hidden', battleEnabled);
  $('battle-notice').textContent = '对战模式当前已关闭（由老师端控制），暂不能创建或加入房间。';
  $('btn-create').disabled = !battleEnabled;
  if($('confirm-create'))$('confirm-create').disabled=!battleEnabled;
  if (curRoom) $('btn-start').disabled = !battleEnabled || !!curRoom.blocked;
}
function promptRename() { openProfile(); }

/* ---------- 虚拟键盘 ---------- */
const KB_ROWS = [
  [['`','f-lp'],['1','f-lp'],['2','f-lr'],['3','f-lm'],['4','f-li'],['5','f-li'],['6','f-ri'],['7','f-ri'],['8','f-rm'],['9','f-rr'],['0','f-rp'],['-','f-rp'],['=','f-rp']],
  [['q','f-lp'],['w','f-lr'],['e','f-lm'],['r','f-li'],['t','f-li'],['y','f-ri'],['u','f-ri'],['i','f-rm'],['o','f-rr'],['p','f-rp'],['[','f-rp'],[']','f-rp']],
  [['a','f-lp'],['s','f-lr'],['d','f-lm'],['f','f-li'],['g','f-li'],['h','f-ri'],['j','f-ri'],['k','f-rm'],['l','f-rr'],[';','f-rp'],["'",'f-rp']],
  [['z','f-lp'],['x','f-lr'],['c','f-lm'],['v','f-li'],['b','f-li'],['n','f-ri'],['m','f-ri'],[',','f-rm'],['.','f-rr'],['/','f-rp']],
  [[' ','f-lp','space']],
];
function buildKeyboard(container) {
  container.innerHTML = '';
  for (const row of KB_ROWS) {
    const r = document.createElement('div'); r.className = 'kb-row';
    for (const [ch, finger, extra] of row) {
      const k = document.createElement('div');
      k.className = 'key ' + finger + (extra ? ' ' + extra : '');
      k.dataset.key = ch;
      k.textContent = ch === ' ' ? 'Space' : ch;
      r.appendChild(k);
    }
    container.appendChild(r);
  }
}
function highlightKey(container, ch) {
  container.querySelectorAll('.key').forEach(k => k.classList.remove('next'));
  if (!ch) return;
  const key = [...container.querySelectorAll('.key')].find(k => k.dataset.key === ch.toLowerCase());
  if (key) key.classList.add('next');
}

/* ---------- 打字引擎 ----------
   · 输入法组字期间不碰输入框，compositionend 后统一提交
   · 中文字符用 ruby 显示拼音
   · 禁止复制粘贴；1.5 秒内 5 次错键 => 锁定 5 秒
*/
function getPinyins(text) {
  if (!/[\u4e00-\u9fa5]/.test(text) || !window.pinyinPro) return null;
  try { return pinyinPro.pinyin(text, { type: 'array', toneType: 'symbol' }); }
  catch { return null; }
}
function focusInput(inputEl) { inputEl.value = ''; inputEl.focus(); }

/* ---------- 练习 ---------- */
const LESSONS = [
  { name: '一年级词语', desc: '从短词开始，认识汉字与基础单词', gen: () => LearningContent.text(LearningContent.mode(), { grade: 1, count: 14, maxLength: 5 }) },
  { name: '二年级词语', desc: '练习课文中的常用词语', gen: () => LearningContent.text(LearningContent.mode(), { grade: 2, count: 14, maxLength: 6 }) },
  { name: '三年级词语', desc: '观察自然与校园生活', gen: () => LearningContent.text(LearningContent.mode(), { grade: 3, count: 14 }) },
  { name: '四年级词语', desc: '积累描写景物与人物的词语', gen: () => LearningContent.text(LearningContent.mode(), { grade: 4, count: 16 }) },
  { name: '五年级词语', desc: '在熟悉的课文中扩展词汇', gen: () => LearningContent.text(LearningContent.mode(), { grade: 5, count: 18 }) },
  { name: '六年级词语', desc: '练习高年级课文词汇', gen: () => LearningContent.text(LearningContent.mode(), { grade: 6, count: 20 }) },
  { name: '混合复习', desc: '复习各年级已学词语', gen: () => LearningContent.text(LearningContent.mode(), { count: 24 }) },
  { name: '词语耐力练习', desc: '保持准确，完成一组连贯输入', gen: () => LearningContent.text(LearningContent.mode(), { count: 32 }) },
];
function lessonAllowed(i){return Number.isInteger(i)&&i>=0&&i<LESSONS.length&&(i>=6||LearningContent.allowedGrades().includes(i+1));}
function nextLesson(i){const n=LESSONS.findIndex((_,k)=>k>i&&lessonAllowed(k));return n<0?i:n;}
function genWords(count) { return LearningContent.text('en', { count }); }

let practice = null;
let activePracticeLesson = -1;
function enterPractice() {
  if(window.isGameOpen?.('practice')===false){toast('老师暂未开放指法训练。');return;}
  if (window.requireStudent && !studentAccount && !guestMode) { requireStudent(enterPractice); return; }
  practice?.dispose?.(); practice = null;
  activePracticeLesson = -1;
  showScreen('practice');
  $('practice-language').querySelectorAll('button').forEach(button => button.classList.toggle('on', button.dataset.v === LearningContent.mode()));
  $('lesson-list').classList.remove('hidden');
  $('practice-area').classList.add('hidden');
  const list = $('lesson-list'); list.innerHTML = '';
  let foundNext=false;
  renderVocabularyBrowser(true);
  LESSONS.forEach((l, i) => {
    if(!lessonAllowed(i))return;
    const c = document.createElement('div');
    c.className = 'lesson-card';
    c.innerHTML = `<div class="no">第 ${i + 1} 课</div><h3>${l.name}</h3><p>${l.desc}</p>`;
    c.tabIndex = 0; c.setAttribute('role', 'button');
    c.onclick = () => startLesson(i);
    c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startLesson(i); } };
    const saved = typeof records !== 'undefined' ? records.filter(r => r.type === 'practice' && r.lesson === i) : [];
    const lessonSave=typeof cloudSave!=='undefined'?cloudSave?.lessons?.[i]:null;
    if (saved.length||lessonSave) { const result = document.createElement('span'); result.className = 'lesson-result'; result.textContent = '已完成 · 最佳 ' + Math.max(lessonSave?.bestCPM||0,...saved.map(r => r.cpm)) + ' 字/分'; c.append(result); }
    if(!saved.length&&!lessonSave&&!foundNext){
      c.classList.add('lesson-next');c.setAttribute('aria-label','下一课 · '+l.name);
      foundNext=true;
    }
    c.dataset.lesson=i;list.appendChild(c);
  });
  window.paintPrizes?.();
}
function backToLessons() {
  practice?.dispose?.();
  practice = null; enterPractice();
}
function startLesson(i) {
  if(!lessonAllowed(i)){enterPractice();return;}
  if(window.isGameOpen?.('practice')===false){toast('老师暂未开放指法训练。');return;}
  practice?.dispose?.();
  activePracticeLesson = i;
  const l = LESSONS[i];let text=l.gen();
  // Short Chinese lessons still need enough actual characters to meet the reward threshold.
  if(text && text.replace(/\s/g,'').length<30)text+=' '+l.gen();
  window.beginScoreSession?.('practice');
  $('lesson-list').classList.add('hidden');
  $('practice-area').classList.remove('hidden');
  buildKeyboard($('kbd-p'));
  practice = attachTyping($('p-input'), $('p-text'), {
    text, keyboard: $('kbd-p'),
    onCorrect: (s) => window.progressScoreSession?.('practice',s.correct),
    onChange: (s) => {
      $('p-cpm').textContent = s.cpm;
      $('p-acc').textContent = Math.round(s.acc) + '%';
      $('p-prog').textContent = Math.round(s.pos / text.length * 100) + '%';
      $('p-err').textContent = s.errors;
    },
    onFinish: (s) => completePractice(i, s),
  });
  $('p-hint').textContent = `第 ${i + 1} 课 · ${l.name} —— 跟着光标输入`;
  $('p-cpm').textContent = 0; $('p-acc').textContent = '100%'; $('p-prog').textContent = '0%'; $('p-err').textContent = 0;
  focusInput($('p-input'));
  $('p-text').onclick = () => focusInput($('p-input'));
}

/* ---------- 设置 ---------- */
let setupKind = LearningContent.mode(), setupBots = 4, setupMap = 0, setupGame = 'race', setupLevel = 1,setupPlayMode='solo';
function bindSeg(id, cb) {
  $(id).querySelectorAll('button').forEach(b => b.onclick = () => {
    $(id).querySelectorAll('button').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); cb(b.dataset.v);
  });
}
bindSeg('seg-kind', value => { setupKind = LearningContent.setMode(value);refreshMission(); });
bindSeg('practice-language', value => { LearningContent.setMode(value); enterPractice(); });
bindSeg('seg-bots', v => setupBots = +v);
let soloLaps=3, roomLaps=3;
bindSeg('seg-laps',v=>soloLaps=+v);
bindSeg('seg-laps2',v=>roomLaps=+v);
bindSeg('seg-map', v => {setupMap=+v;window.updateSetupPreview?.(setupGame);});
bindSeg('seg-game', v => applyGameUI(v));
bindSeg('seg-level', v => {setupLevel=+v;refreshMission();window.updateSetupPreview?.(setupGame);});
const mobaWorkshop=$('moba-workshop');
function activeChapter(){return window.classroomConfig?.chapters?.[setupLevel-1]||{};}
function refreshMission(){
  const mission=(window.MobaArena?.MISSIONS||[{goal:4,brief:'越过渡口'},{goal:7,brief:'每两波出现重甲兵'},{goal:10,brief:'敌军加入远程兵和重甲兵'}])[setupLevel-1],part=activeChapter();
  const source=part[setupKind]?' · 老师指定的词语':'';
  $('mission-line').textContent=mission.brief+'。打对 '+mission.goal+' 个词，拆掉两座塔，再攻破敌方核心。'+source;
}
window.addEventListener('load',refreshMission);
const allyChoice=$('ally-choice');
function pickAlly(key){
  if(!allyChoice.open||!MobaArena.chooseSupport(key))return;
  allyChoice.close();
  MobaArena.pause(false);
  race.state.active=true;
  focusInput($('r-input'));
  updateMobaHUD();
}
allyChoice.addEventListener('click',e=>pickAlly(e.target.closest('[data-ally]')?.dataset.ally));
allyChoice.addEventListener('cancel',e=>e.preventDefault());
allyChoice.addEventListener('keydown',e=>{
  if(!e.repeat&&!e.isComposing&&/^[123]$/.test(e.key)){
    e.preventDefault();
    pickAlly(['march','spring','spark'][Number(e.key)-1]);
  }
});
function requestSupport(session){
  // Finish composition and any lesson rollover before taking focus.
  queueMicrotask(()=>{
    if(race!==session||session.settled||allyChoice.open||MobaArena.getState().support)return;
    MobaArena.pause(true);
    session.state.active=false;
    allyChoice.showModal();
  });
}
bindSeg('seg-play-mode',v=>{setupPlayMode=v;applyGameUI(setupGame);});
bindSeg('seg-game2', v=>{crGame=v;updateRoomOptions()});
bindSeg('seg-map2', v=>{crMap=+v;updateRoomOptions()});
bindSeg('seg-max', v=>crMax=+v);
bindSeg('seg-kind2', v=>crKind=LearningContent.setMode(v));
bindSeg('seg-cr-bots', v=>crBots[crGame]=v==='1');
function applyGameUI(g) {
  setupGame = g;
  window.updateSetupPreview?.(g);
  $('laps-row').classList.toggle('hidden',g!=='race');
  $('map-row').classList.toggle('hidden', g !== 'race');
  $('level-row').classList.toggle('hidden',g!=='moba'||setupPlayMode==='online');
  refreshMission();
  mobaWorkshop.classList.toggle('hidden',g!=='moba'||setupPlayMode==='online');
  $('seg-bots').closest('.form-row').classList.toggle('hidden',g==='moba'||setupPlayMode==='online');
  $('online-mode-hint').textContent='最多 1000 人同场';
  $('setup-start').lastChild.textContent=setupPlayMode==='online'?'创建联机房间':'开始挑战';
  window.markChosenGame?.(g);
}
function enterSetup(game) {
  setupKind = LearningContent.mode();
  $('seg-kind').querySelectorAll('button').forEach(button => button.classList.toggle('on', button.dataset.v === setupKind));
  if(game&&window.isGameOpen?.(game)===false){toast('老师暂未开放这个玩法。');return;}
  if (game) {
    applyGameUI(game);
    $('seg-game').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === game));
  }
  showScreen('setup');
}
async function startConfiguredGame(){
  if(setupPlayMode==='solo'){
    const button=$('setup-start');button.disabled=true;
    const game=setupGame;
    try{await loadScene(game);if(document.body.dataset.screen==='setup'&&setupGame===game&&setupPlayMode==='solo')startSoloRace();}
    catch(error){console.error('游戏模块载入失败',error);toast('游戏资源尚未完整载入，请刷新重试。',5000);}
    finally{button.disabled=false;}return;
  }
  requireStudent(()=>{enterLobby();crGame=setupGame==='moba'?'siege':'race';roomLaps=soloLaps;crMap=setupMap;crKind=setupKind;crMax=8;showCreateRoom();
    for(const [id,value]of [['seg-game2',crGame],['seg-map2',crMap],['seg-laps2',roomLaps],['seg-kind2',crKind],['seg-max',crMax]])$(id).querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.v===String(value)));
    updateRoomOptions();});
}
const BOT_POOL = ['疾风少年','键盘侠','指尖飞舞','小钢炮','闪电手','夜色玫瑰','码字机器'];
function startSoloRace() {
  if(window.isGameOpen?.(setupGame)===false){toast('老师暂未开放这个玩法。');return;}
  if (window.requireStudent && !studentAccount && !guestMode) { requireStudent(startSoloRace); return; }
  if (!ws || ws.readyState !== 1) { toast('课堂服务尚未连接，请稍后重试。'); return; }
  if (pendingSolo) return;
  const lesson=setupGame==='moba'?activeChapter()[setupKind]:'';
  if(lesson){startMobaRace(lesson,null,true);return;}
  const watchdog = setTimeout(() => { if (pendingSolo) { pendingSolo = null; toast('题目加载超时，请重试。'); } }, 6000);
  // 从共享词语资料库抽题
  pendingSolo = (text) => {
    clearTimeout(watchdog);
    const players = new Map();
    players.set(myId, { id: myId, name: myName, bot: false, pos: 0, errors: 0, finished: false, cpm: 0 });
    const used = new Set();
    for (let i = 0; i < setupBots; i++) {
      let n; do { n = BOT_POOL[Math.floor(Math.random() * BOT_POOL.length)]; } while (used.has(n)); used.add(n);
      players.set('solo_bot_' + i, { id: 'solo_bot_' + i, name: n, bot: true, pos: 0, errors: 0, finished: false, cpm: 0, speed: 25 + Math.random() * 45, wobble: 0.75 + Math.random() * 0.5 });
    }
    if (setupGame === 'moba') startMobaRace(text);
    else startRaceSession({ text, players, online: false, map: setupMap, game: setupGame });
  };
  send({ type: 'get_text', kind: setupKind,game:setupGame });
}

/* ---------- MOBA 闯关 ---------- */
let moba = false;
function startMobaRace(text,networkCfg=null,custom=false) {
  releaseRace();
  moba = true;
  race = { text, custom, online: !!networkCfg,shared:!!networkCfg, game: 'moba', pos: 0, errors: 0, timers: [], startAt: 0 };
  showScreen('race');
  beginGameExperience(race.game);
  $('r-cpm').textContent = '0'; $('r-acc').textContent = '100%'; $('r-rank').textContent = '—'; $('r-total').textContent = '1';
  $('r-text').textContent = '准备好，挑战即将开始…'; updateTypingProgress(0, text.length);
  $('moba-hud').classList.remove('hidden');
  $('moba-arena').classList.remove('hidden');
  $('r3d').classList.add('hidden');

  $('r-map-chip').classList.add('hidden');
  $('r-ghosts').parentElement.classList.add('hidden');
  $('r-game').textContent = GAME_NAMES.moba;
  $('modal-results').classList.add('hidden');
  const {name,pressure,spawn,towerScale}=activeChapter();
  const battleConfig={battleMinutes:window.classroomConfig?.battleMinutes,level:setupLevel,name:name||$('seg-level').querySelector('.on').textContent,doctrine:$('moba-doctrine').value,pressure,spawn,towerScale};
  try { if (!window.MobaArena) throw new Error('not loaded'); MobaArena.init($('moba-arena'), race.shared?setupLevel:battleConfig, { playerName:myName,onShop: openShop, onEnd: showMobaResult,remote:networkCfg?.remote||null }); } catch { quitRace(); toast('3D 场景暂时无法启动，请先进入指法训练。', 6000); return; }
  updateMobaHUD();
  $('legion-status').classList.toggle('hidden',!networkCfg);
  document.body.classList.toggle('shared-battle',!!networkCfg);
  const support=$('moba-hud').querySelector('[data-skill="w"] small');if(support)support.textContent=networkCfg?'修复我方建筑 · 25 能量':'恢复生命 · 25 能量';
  const countdownEnd=networkCfg?networkCfg.startAt:Date.now()+3200;
  let n = Math.max(0,Math.ceil((countdownEnd-Date.now())/1000));
  $('moba-countdown').classList.remove('hidden');
  $('moba-countdown').textContent = n;
  const cd = setInterval(() => {
    n=Math.ceil((countdownEnd-Date.now())/1000);
    if (n > 0) $('moba-countdown').textContent = n;
    else {
      clearInterval(cd); $('moba-countdown').classList.add('hidden');
      if (!race) return; race.startAt = Date.now(); if(!networkCfg&&!custom)window.beginScoreSession?.('moba'); MobaArena.start(); beginMobaInput();
    }
  }, 100);
  race.timers.push(cd);
  const hud = setInterval(updateMobaHUD, 300);
  race.timers.push(hud);
}
function beginMobaInput() {
  if (!race || race.settled || !window.MobaArena) return;
  if(!race.shared){
    const session=race;
    $('live-subtitle').textContent=MobaArena.getState().levelName;
    race.state=attachBattleCards($('r-input'),$('r-text'),session.text,{
      onError(errors){session.errors=errors;updateMobaHUD();},
      onWord(word){
        if(session!==race||race.settled)return;
        for(let i=0;i<word.length;i++)MobaArena.hit(100,i===word.length-1);
        const s=MobaArena.getState();
        session.pos=s.typed;
        if(!session.custom)window.progressScoreSession?.('moba',s.typed);
        if(s.words===3)requestSupport(session);
        updateMobaHUD();
      }
    });
    focusInput($('r-input'));return;
  }
  race.state?.dispose?.();
  updateTypingProgress(0,race.text.replace(/[ \u3000\u00a0]/g,'').length);
  $('r-text').onclick = () => focusInput($('r-input'));
  
  race.state = attachTyping($('r-input'), $('r-text'), {
    text: race.text, startAt: race.startAt, skipSpaces:true,
    onCorrect: (stats,ch)=>window.siegeCorrect?.(stats,ch),
    tokens: MOBA_TOKENS,
    onToken: (token) => {if(race?.shared)window.siegeSkill?.(token);},
    onChange: (s) => {
      race.pos = s.correct; race.errors = (race.errorBase || 0) + s.errors;
      window.siegeStats?.(s);
      const mins = Math.max(1, MobaArena.getState()?.time || 0) / 60;
      const typed = sharedSiege?.typed ?? s.correct;
      $('r-cpm').textContent = Math.round(typed / mins);
      $('r-acc').textContent = Math.round(typed / Math.max(1,typed + race.errors) * 100) + '%';
      updateTypingProgress(s.correct, s.total);
      updateMobaHUD();
    },
    onFinish:()=>window.flushSiegeInput?.(),
  });
  focusInput($('r-input'));
}
function updateMobaHUD() {
  if (!moba || !window.MobaArena) return;
  const s = MobaArena.getState();
  if (!s) return;
  $('m-level').textContent = s.levelName;
  if(s.goal){
    const acc=s.typed+race.errors?Math.round(100*s.typed/(s.typed+race.errors)):100;
    $('r-acc').textContent=acc+'%';$('r-cpm').textContent=Math.round(s.typed*60/Math.max(1,s.time));
    updateTypingProgress(Math.min(s.words,s.goal),s.goal);
    const progress=s.words<s.goal?s.words+'/'+s.goal+' 词后英雄可攻击核心':'英雄已解锁核心攻击';
    $('live-mission').textContent=s.levelName+' · '+progress;
    $('race-input-footer').textContent='完成 '+s.words+' 词　出兵 '+s.reinforcements+'　'+(s.supportName||'打对 3 个词就能选奖励');
  }
  $('m-hero-level').textContent = s.heroLevel;
  $('m-core').textContent = s.enemyCorePct + '%';
  $('m-target').textContent = s.targetName || '前哨塔';
  // The battle renderer owns skill availability and cooldown indicators.
}
function openShop() { if(!race||!moba)return;const s=MobaArena.getState();$('shop-gold-label').textContent=s.gold;$('shop-hp-label').textContent=Math.round(s.hp)+' / '+s.maxHP;$('shop-level-label').textContent=s.heroLevel;$('shop-target-label').textContent=s.targetName||'前哨塔';MobaArena.pause(true);if(race.state)race.state.active=false;openDialog('moba-shop'); }
function closeShop() { closeDialog('moba-shop'); MobaArena.pause(false); if (race?.state) race.state.active = true; focusInput($('r-input')); }
function buyItem(item) {
  const r = MobaArena.command(item);
  toast(r, 1400); updateMobaHUD();const s=MobaArena.getState();$('shop-gold-label').textContent=s.gold;$('shop-hp-label').textContent=Math.round(s.hp)+' / '+s.maxHP;
}
function showMobaResult(win) {
  if (!race || race.settled) return;
  if(allyChoice.open)allyChoice.close();
  race.settled = true; pendingSolo = null;
  resultsContext = 'moba';
  race.state?.dispose?.(); race.timers.forEach(clearInterval);
  const s = MobaArena.getState() || {};
  const elapsed = Math.max(1000, (s.time || 0) * 1000);
  const cpm = Math.round((s.typed || 0) / elapsed * 60000);
  const acc = s.typed + race.errors ? s.typed / (s.typed + race.errors) * 100 : 100;
  if (s.typed > 0&&!race.custom) addRecord({ type:'moba', title:'推塔对战 · ' + (win ? '胜利' : '落败'), cpm, acc, chars:s.typed || 0,win,level:setupLevel,durationMs:elapsed });
  $('moba-shop').classList.add('hidden');
  MobaArena.stop();
  $('res-title').textContent = s.reason==='time'
    ? '时间到 · '+(win===null?'双方平局':win?'我方建筑剩余生命占比更高，获胜':'敌方建筑剩余生命占比更高，落败')
    : win ? '推塔胜利 · 敌方核心已摧毁' : '落败 · 我方核心被摧毁';
  $('res-my').innerHTML = `关卡 <b>${esc(s.levelName || '')}</b> · 等级 <b>${s.heroLevel || 1}</b> · 用时 <b>${s.time || 0}s</b>`;
  if(s.goal)$('res-my').append(document.createElement('br'),
    [s.doctrineName,s.supportName,'完成 '+s.words+' 词','支援 '+s.reinforcements+' 名',race.custom?'自编练习，不计成绩':''].filter(Boolean).join(' · '));
  const body = $('res-body'); body.innerHTML = '';
  const rows = [
    { name: myName, pos: 100 - (s.enemyCorePct ?? 100), total: 100, cpm, acc:Math.round(acc), time:s.time || 0 },
    { name: '敌方英雄', pos: 100 - (s.myCorePct ?? 100), total: 100, cpm: 0, acc: 100, time: null },
  ];
  rows.forEach((r, i) => {
    const tr = document.createElement('tr');
    if (i === 0) tr.className = 'me';
    tr.innerHTML = `<td>${win===null?'—':win ? i + 1 : 2 - i}</td><td>${esc(r.name)}</td><td>${r.pos}/${r.total}</td><td>${r.cpm} 字/分</td><td>${r.acc}%</td><td>${r.time == null ? "—" : r.time + "s"}</td>`;
    body.appendChild(tr);
  });
  $('res-again').textContent = '再挑战一次';
  $('modal-results').classList.remove('hidden');
  window.renderGameResult?.();
}

/* ---------- 竞速 ---------- */
function startRaceSession(cfg) {
  const readyAt=Date.now()+(cfg.countdown??3000);
  releaseRace();
  race = { laps:RaceEngine.laps(cfg.laps??soloLaps), text: cfg.text, players: cfg.players, online: cfg.online, map: cfg.map || 0, game: cfg.game || 'race', pos: 0, errors: 0, myFinished: false, startAt: 0, timers: [], totalPlayers:cfg.totalPlayers||cfg.players?.size||1,rank:0 };
  race.length=race.laps*RaceEngine.LAP;
  race.lap=1;
  for(const p of race.players.values())RaceEngine.reset(p,0);
  window.RaceFinish?.reset?.();
  showScreen('race');
  beginGameExperience(race.game);
  $('moba-hud').classList.add('hidden'); $('moba-arena').classList.add('hidden');
  $('r-text').textContent = '准备好，挑战即将开始…'; updateTypingProgress(0, cfg.text.length);
  try {
  $('r-game').textContent = GAME_NAMES[race.game];
  $('r3d').classList.remove('hidden');
  $('r-map-chip').classList.remove('hidden');
  $('r-ghosts').parentElement.classList.add('hidden');
  if (window.Race3D) {
    Race3D.init($('r3d'),race.map);
    Race3D.setTrack(race.map);
    Race3D.clearCars();
    Race3D.setTrackLength(race.laps);
    Race3D.setDrive(0,false);
    Race3D.setPlayers(cfg.players,myId);
    Race3D.setGhostCrowd(0);

    $('r-ghosts').textContent = 0;
    $('r-map').textContent = Race3D.trackNames[race.map] || '自定义赛道';
  } else { throw new Error('Game module not ready'); }
  } catch { quitRace(); toast('3D 场景无法启动，请先进入指法训练。', 5000); return; }
  const countdownEl = $('r-countdown');
  $('r3d').append(countdownEl);
  countdownEl.classList.remove('hidden');
  $('modal-results').classList.add('hidden');
  $('r-cpm').textContent = 0; $('r-acc').textContent = '100%';
  const beginAt = cfg.online?readyAt:Date.now()+3000;
  const cd = setInterval(() => {
    if (!race) return clearInterval(cd);
    const remaining = beginAt - Date.now();
    countdownEl.textContent = Math.max(1, Math.ceil(remaining / 1000));
    if (remaining <= 0) { clearInterval(cd); countdownEl.classList.add('hidden'); beginRaceInput(); }
  }, 80);
  countdownEl.textContent = Math.ceil((cfg.countdown ?? 3000) / 1000);
  race.timers.push(cd);
}
function beginRaceInput() {
  if(!race||race.settled)return;
  const session=race;
  session.startAt=Date.now();
  for(const p of session.players.values())p.at=p.joinedAt=session.startAt;
  if(!session.online)window.beginScoreSession?.('race');
  let page=0;
  function nextPage(){
    if(race!==session||session.settled||session.myFinished)return;
    const base=session.pos,errors=session.errors;
    const words=session.text.split(' ');
    const split=(page++*7)%words.length;
    const text=words.slice(split).concat(words.slice(0,split)).join(' ');
    const english=!/[\u3400-\u9fff]/.test(text);
    session.state=attachTyping($('r-input'),$('r-text'),{
      text:(english&&page>1?' ':'')+text,continuous:true,startAt:session.startAt,
      onChange(s){
        const now=Date.now(),me=session.players.get(myId);
        if(!me||session.settled||session.myFinished)return;
        session.pos=base+s.correct;session.errors=errors+s.errors;
        RaceEngine.input(me,now,session.laps,session.pos,session.errors);
        if(session.online)sendRoomAction('progress',{pos:session.pos,errors:session.errors});
        else window.progressScoreSession?.('race',session.pos);
        updateGameExperience();
      },
      onFinish(){queueMicrotask(nextPage);}
    });
    $('r-text').onclick=()=>focusInput($('r-input'));
    focusInput($('r-input'));
  }
  nextPage();
  session.timers.push(setInterval(()=>driveRace(session),40));
  session.timers.push(setInterval(updateRaceStats,250));
}
function driveRace(session){
  if(session!==race||session.settled)return;
  const now=Date.now(),deadline=session.startAt+RaceEngine.limit(session.laps);
  for(const p of session.players.values()){
    if(!session.online)RaceEngine.tick(p,Math.min(now,deadline),session.laps);
    else if(p.at&&now-(p.snapshotAt||session.startAt)<1500)RaceEngine.advance(p,now,session.laps);
    Race3D.setProgress(p.id,p.distance/RaceEngine.LAP);
  }
  const me=session.players.get(myId);
  if(!me)return;
  const lap=Math.min(session.laps,Math.floor(me.distance/RaceEngine.LAP)+1);
  if(lap>session.lap){
    session.lap=lap;
    showGameFeedback(lap===session.laps?'最后一圈！':'第 '+lap+' 圈','boost');
    window.playTone?.('finish');
  }
  if(!session.online&&me.finished&&!session.myFinished){
    session.myFinished=true;session.myTime=me.finishAt-session.startAt;
    session.state?.dispose();window.playTone?.('finish');
    showGameFeedback('冲线！','boost');checkSoloEnd();
  }
  if(!session.online&&now>=deadline)showSoloResults();
}
function updateOnlineRaceBoard(m){
  if(!race?.online||race.settled||race.game!=='race'||!m.own||
     m.roomId!==curRoom?.id||m.round!==curRoom.round)return;
  const now=Date.now(),own=m.own,previous=race.players;
  race.totalPlayers=m.total;race.rank=own.rank;
  const nearby=m.nearby.map(([id,name,rank,progress,done,velocity,gear])=>
    ({id,name,rank,progress,finished:!!done,velocity,gear}));
  const players=new Map();
  for(const row of [...m.leaders,...nearby,own]){
    const p={...row,at:now,snapshotAt:now,joinedAt:race.startAt||now,
      distance:row.progress*race.length,pos:row.pos||0,errors:row.errors||0};
    if(p.id===myId&&!p.finished){
      RaceEngine.input(p,now,race.laps,race.pos,race.errors);
      const old=previous.get(myId);
      if(old&&old.distance>p.distance&&old.distance-p.distance<2)p.distance=old.distance;
    }
    players.set(p.id,p);
  }
  race.players=players;
  Race3D.setPlayers([...players.values()].map(p=>({id:p.id,name:p.name,progress:p.distance/RaceEngine.LAP})),myId);
  if(own.finished&&!race.myFinished){
    race.myFinished=true;race.myTime=own.time;
    race.state?.dispose();window.playTone?.('finish');
    window.RaceFinish?.finish?.(own);
  }
  if(!own.finished&&(own.pos<race.pos||own.errors<race.errors))
    sendRoomAction('progress',{pos:race.pos,errors:race.errors});
  updateRaceStats();
}
function finishOnlineRace(message){
  if(!race?.online||race.settled)return;
  window.RaceFinish?.reset?.();
  endGameExperience();
  showResults(message.results || message.leaders || []);
  window.refreshCloudSave?.();
}
function updateRaceStats() {
  if(!race?.startAt||!race.players)return;
  const mins=Math.max(1000,race.myTime||(Date.now()-race.startAt))/60000;
  $('r-cpm').textContent=Math.round(race.pos/mins);
  $('r-acc').textContent=Math.round(race.pos+race.errors?race.pos/(race.pos+race.errors)*100:100)+'%';
  $('r-rank').textContent=race.rank||1;
  $('r-total').textContent=race.totalPlayers;
}
function showSoloResults(){
  if(!race||race.online||race.settled)return;
  const results=[...race.players.values()].sort(RaceEngine.order).map(p=>({
    ...p,laps:race.laps,progress:p.distance/race.length,time:p.finished?p.finishAt-race.startAt:null
  }));
  showResults(results);
}
function checkSoloEnd() {
  if (!race || race.online || !race.myFinished || race.endScheduled) return;
  race.endScheduled = true; const session = race;
  const timer = setTimeout(() => { if (race === session) showSoloResults(); }, 900); race.timers.push(timer);
}
function releaseRace() {
  if(allyChoice.open)allyChoice.close();
  $('r-text').onclick=null;
  window.stopSharedSiege?.();document.body.classList.remove('shared-battle');
  pendingSolo = null;
  window.endGameExperience?.();
  if (race) { race.state?.dispose?.(); race.timers.forEach(t => { clearTimeout(t); clearInterval(t); }); }
  race = null;
  if (window.MobaArena) MobaArena.stop();
  moba = false;
  window.Race3D?.stop();
}
function quitRace() {
  if (race?.online) window.RaceFinish?.reset?.();
  releaseRace();
  if (moba && window.MobaArena) MobaArena.stop();
  moba = false;
  $('moba-hud').classList.add('hidden'); $('moba-arena').classList.add('hidden');
  $('moba-countdown').classList.add('hidden'); $('moba-shop').classList.add('hidden');
  if (window.Race3D) Race3D.stop();
  $('modal-results').classList.add('hidden');
  if (curRoom && ['racing','countdown'].includes(curRoom.status)) { send({type:'leave_room',roomId:curRoom.id}); curRoom = null; window.RoomUI?.clear(); }
  if (curRoom) showScreen('room'); else showScreen('home');
}

/* ---------- 结算 ---------- */
let resultsContext = null;
function showResults(results) {
  if (!race || race.settled) return;
  race.settled = true; race.state?.dispose?.(); race.timers.forEach(t => { clearInterval(t); clearTimeout(t); });
  window.Race3D?.stop();
  resultsContext = curRoom ? 'room' : 'solo';
  const me = results.find(r => r.id === myId);
  if(me?.finished&&!race.myFinished){
    window.playTone?.('finish');race.myFinished=true;race.myTime=me.time;
    const local=race.players?.get(myId);
    if(local){local.finished=true;local.distance=race.length;local.velocity=0;}
  }
  const rank = me?.rank ?? (results.findIndex(r => r.id === myId) + 1);
  if (me && me.pos) addRecord({ type:race.game, online:race.online, title:SETUP_INFO[race.game].title + (race.online ? ' · 联机' : ' · 单人'), cpm:me.cpm, acc:me.acc, chars:me.pos,win:rank===1&&!!me.finished,durationMs:race.myTime||0 });
  $('res-title').textContent = rank === 1 ? '比赛结束 · 第 1 名' : `比赛结束 · 第 ${rank} 名`;
  $('res-my').innerHTML = me ? `你的成绩：<b>${me.cpm}</b> 字/分 · 正确率 <b>${Math.round(me.acc)}%</b>` : '';
  const body = $('res-body'); body.innerHTML = '';
  results.forEach((r, i) => {
    const tr = document.createElement('tr');
    if (r.id === myId) tr.className = 'me';
    tr.innerHTML = `<td>${r.rank ?? (i + 1)}</td><td>${esc(r.name)}${r.bot ? '（AI）' : ''}</td>
      <td>${r.laps?(r.finished?r.laps+' 圈 · 完赛':Math.floor(r.progress*100)+'% · 未完赛'):r.pos+'/'+r.total}</td><td>${r.cpm} 字/分</td><td>${Math.round(r.acc)}%</td>
      <td>${r.time ? (r.time / 1000).toFixed(1) + 's' : '-'}</td>`;
    body.appendChild(tr);
  });
  $('res-again').textContent = resultsContext === 'room' ? '回到房间' : '再来一局';
  $('modal-results').classList.remove('hidden');
  window.renderGameResult?.();
}
function closeResults(back) {
  if(curRoom?.cup){curRoom=null;back=true;}
  $('modal-results').classList.add('hidden');
  releaseRace();
  if (moba && window.MobaArena) MobaArena.stop();
  moba = false;
  $('moba-hud').classList.add('hidden'); $('moba-arena').classList.add('hidden'); $('moba-shop').classList.add('hidden');
  if (window.Race3D) Race3D.stop();
  if (back) { if (curRoom) { send({ type: 'leave_room' }); curRoom = null; window.RoomUI?.clear(); } showScreen('home'); }
  else if (resultsContext === 'room') {
    if (curRoom?.status === 'finished' && curRoom.hostId === myId) sendRoomAction('restart_room');
    showScreen(curRoom ? 'room' : 'lobby');
  }
  else if (resultsContext === 'moba') { showScreen('setup'); startConfiguredGame(); }
  else showScreen('setup');
}

/* ---------- 大厅 ---------- */
function enterLobby() { if (curRoom) leaveRoom(); else showScreen('lobby'); }
function refreshLobby() { send({ type:'get_lobby' }); }
let lastLobby='';
function refreshLobbyUI() {
  const list = $('room-list');
  const signature=JSON.stringify([lobbyRooms,$('find-room')?.value]);
  if(lastLobby===signature)return;
  lastLobby=signature;
  list.replaceChildren();
  if (!lobbyRooms.length) {
    list.innerHTML = '<div class="empty-tip">暂无房间，创建一个开始比赛<br>一个人也可以创建房间后添加 AI 车手</div>';
    return;
  }
  const filter=$('find-room')?.value?.trim().toLowerCase()||'';
  const matches=lobbyRooms.filter(r=>!filter||r.name.toLowerCase().includes(filter));
  if(!matches.length)list.innerHTML='<div class="empty-tip">没找到这个房间，请检查房间名。</div>';
  for (const r of matches) {
    const card = document.createElement('div');
    card.className = 'room-card';
    const closed = r.locked ? '已锁房' : r.count >= r.max ? '已满员' :
      r.status === 'waiting' || (r.game === 'race' && r.status === 'racing') ? '' : '请等下一局';
    card.setAttribute('aria-disabled', String(!!closed));
    const mapName = r.game==='siege'?'推塔对战 · 日光群岛':['原野环道','翡翠海岸','赤陶峡谷'][r.map] || '赛道';
    card.innerHTML = `<img class="arena-preview" alt="" src="${window.roomPreview?.(r.game,r.map)||''}"><h4>${esc(r.name)}</h4>
      <div class="meta"><span>${r.count}/${r.max} 人 · ${mapName}${r.game==='race'?' · '+r.laps+' 圈':''}</span>
      <span class="status-tag st-${r.status}">${closed || (r.status === 'waiting' ? '等待中' : '中途加入')}</span></div>`;
    card.tabIndex = 0; card.setAttribute('role','button');
    card.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.click(); } };
    card.onclick = () => {
      if (!battleEnabled) { toast('对战模式已被老师关闭'); return; }
      if (closed) { toast(closed); return; }
      const join=()=>send({ type: 'join_room', roomId: r.id }); if(window.requireStudent)requireStudent(join);else join();
    };
    list.appendChild(card);
  }
}
let crMax = 8, crKind = LearningContent.mode(), crBots = {race:false, siege:true}, crMap = 0, crGame = 'race';
function showCreateRoom() {
  $('create-room').classList.remove('hidden');
  $('cr-name').focus({preventScroll:true});
  window.scrollTo(0,0);
   $('seg-kind2').querySelectorAll('button').forEach(button=>button.classList.toggle('on',button.dataset.v===crKind)); updateRoomOptions(); }
function updateRoomOptions(){
  if(window.roomPreview){
    $('create-preview').src=window.roomPreview(crGame,crMap);
    $('create-map-name').textContent=crGame==='siege'?'日光群岛':['原野环道','翡翠海岸','赤陶峡谷'][crMap];
    $('create-hint').textContent=(crGame==='siege'?'进房后可以选阵营。':'')+'房主可以锁房、调整补位、开始比赛。';
  }
  const tower=crGame==='siege';$('laps-row2').classList.toggle('hidden',tower);window.markChosenGame?.(tower?'moba':'race');$('seg-map2').closest('.form-row').classList.toggle('hidden',tower);
  for (const b of $('seg-cr-bots').querySelectorAll('button')) b.classList.toggle('on', +b.dataset.v === Number(crBots[crGame]));
  if(!tower&&crMax>1000)crMax=8;
  for(const button of $('seg-max').querySelectorAll('button')){button.classList.toggle('hidden',!tower&&+button.dataset.v>1000);button.classList.toggle('on',+button.dataset.v===crMax);}
}
function hideCreateRoom() { $('create-room').classList.add('hidden'); }
function createRoom() {
  if (window.requireStudent && !studentAccount && !guestMode) { requireStudent(createRoom); return; }
  if (!battleEnabled) { toast('对战模式已被老师关闭'); return; }
  send({ type: 'create_room', name: $('cr-name').value || myName + '的房间', maxPlayers: crMax, textKind: crKind, withBots: crBots[crGame], map: crMap, laps:roomLaps, game: crGame });
  hideCreateRoom();
}

/* ---------- 房间 ---------- */
function sendRoomAction(type, data = {}) {
  if (curRoom && curRoom.status !== 'joining') return send({...data, type, roomId:curRoom.id, round:curRoom.round});
}
function renderRoom() {
  if (!curRoom?.self) return;
  const host = curRoom.hostId === myId, waiting = curRoom.status === 'waiting';
  if(window.roomPreview)$('room-preview').src=window.roomPreview(curRoom.game,curRoom.map);
  $('rm-title').textContent = curRoom.name;
  $('rm-count').textContent = `${curRoom.count}/${curRoom.max}`;
  $('rm-status').textContent = ({waiting:'等待中',countdown:'即将开始',racing:'比赛中',finished:'结算中'})[curRoom.status] + (curRoom.locked ? ' · 已锁房' : '');
  $('host-tools').classList.toggle('hidden', !(host && waiting));
  $('btn-start').classList.toggle('hidden', !(host && waiting));
  $('btn-start').disabled = !battleEnabled || !!curRoom.blocked;
  $('btn-start').textContent = curRoom.round ? '开始下一局' : '开始比赛';
  $('btn-ready').textContent = curRoom.self.ready ? '取消准备' : '准备';
  $('btn-ready').disabled = !waiting;
  $('rm-large-note').classList.toggle('hidden', !curRoom.large);
  $('rm-large-note').textContent = `仅预览前 ${curRoom.players.length} 位，可按姓名或编号查找全部 ${curRoom.count} 位成员。`;
  const [plus,minus] = $('host-tools').querySelectorAll('button');
  plus.textContent = curRoom.game === 'siege' ? '＋ AI 加入人少方' : '＋ AI 车手';
  plus.disabled = curRoom.count >= curRoom.max; minus.disabled = !curRoom.counts.bots;
  if (window.RoomUI) window.RoomUI.render(curRoom,sendRoomAction);
  else $('rm-players').textContent = curRoom.players.map(p => p.name + (p.ready ? ' ✓' : '')).join(' · ');
}
function toggleReady() { if (curRoom?.self) sendRoomAction('ready',{ready:!curRoom.self.ready}); }
function changeBot(delta) { sendRoomAction(delta > 0 ? 'add_bot' : 'remove_bot'); }
function startRoomRace() { if (battleEnabled) sendRoomAction('start'); }
function exitOnlineRoom() {
  curRoom = null; window.RoomUI?.clear();
  if (race?.online) quitRace();
  showScreen('lobby');
}
function leaveRoom() { if (curRoom) send({type:'leave_room',roomId:curRoom.id}); exitOnlineRoom(); }
function addChat(from, text) {
  const log = $('chat-log');
  const d = document.createElement('div');
  d.innerHTML = `<span class="from">${esc(from)}:</span>${esc(text)}`;
  log.appendChild(d); log.scrollTop = log.scrollHeight;
}
function sendChat() {
  const v = $('chat-input').value.trim();
  if (v) { send({ type: 'chat', text: v }); $('chat-input').value = ''; }
}
$('chat-input').addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });

/* ---------- 联机比赛 ---------- */
function startOnlineRace(m) {
  const players = new Map();
  for (const p of (m.players || [])) {
    players.set(p.id, { id: p.id, name: p.name, bot: p.bot, pos: p.pos, errors: 0, finished: false, cpm: 0 });
  }
  startRaceSession({ text:m.text,laps:m.laps, players, online:true, map:m.map || 0, game:m.game || 'race', countdown:m.countdown ?? 3000,totalPlayers:m.totalPlayers||players.size });
}

connect();
showScreen('home');

window.addEventListener('learning-mode-change', () => {
  setupKind = LearningContent.mode();
  crKind = setupKind;
  for (const id of ['seg-kind', 'seg-kind2', 'practice-language']) {
    $(id)?.querySelectorAll('button').forEach(button => button.classList.toggle('on', button.dataset.v === setupKind));
  }
});
/* The lesson browser reads from exactly the same offline data as race, farm and runner. */
function renderVocabularyBrowser(reset = false) {
  const unit=$('vocabulary-unit');if(!unit)return;
  $('vocabulary-scope').textContent='课堂词库 · '+LearningContent.allowedGrades().join('、')+' 年级';
  unit.onchange=()=>renderVocabularyBrowser();
  const lessons=LearningContent.lessons(LearningContent.mode());
  if (reset || !unit.options.length) {
    unit.replaceChildren(...lessons.map((row, index) => new Option(row.grade+' 年级 · '+row.unit, String(index))));
  }
  const row = lessons[Number(unit.value) || 0];
  if (!row) return;
  const source = LearningContent.sources[row.bookId];
  $('vocabulary-preview').replaceChildren(...row.words.map(word => {
    const badge = document.createElement('span'); badge.textContent = word; return badge;
  }));
  $('vocabulary-source').textContent = `${source.title} · PDF 第 ${row.pages} 页 · 教材选词`;
  const stats = LearningContent.stats();
  $('vocabulary-browser').querySelector('summary').textContent = `课文词语资料库 · ${stats.zh} 个汉字词语 / ${stats.en} 个英语单词`;
}
window.addEventListener('learning-mode-change', () => renderVocabularyBrowser(true));
renderVocabularyBrowser(true);
