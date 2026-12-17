'use strict';
const PROFILE_KEY = 'typing-arena.profile.v2';
const RECORDS_KEY = 'typing-arena.records.v2';
function readSaved(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function saveLocal(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
let records = readSaved(RECORDS_KEY, []);
if (!Array.isArray(records)) records = [];
records = records.filter(r => r && Number.isFinite(r.cpm) && Number.isFinite(r.acc) && Number.isFinite(r.at));
let playerProfile = readSaved(PROFILE_KEY, {});
let lastFocus = null, soundEnabled = readSaved('typing-arena.sound', true) !== false, audioContext, activeScoreSession = null;
function beginScoreSession(type){const id=window.crypto?.randomUUID?.()||Date.now()+'-'+Math.random();activeScoreSession={id,type,position:0,sent:0,lastSent:0};if(ws?.readyState===1)send({type:'score_start',sessionId:id,gameType:type});return id;}
function progressScoreSession(type,position,flush=false){const session=activeScoreSession;if(!session||session.type!==type||ws?.readyState!==1)return;session.position=Math.max(session.position,Math.max(0,Math.floor(Number(position)||0)));const now=Date.now();if(flush||session.position-session.sent>=3||now-session.lastSent>=180){send({type:'score_progress',sessionId:session.id,position:session.position});session.sent=session.position;session.lastSent=now;}}
function localDay(date = new Date()) { return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-'); }
function addRecord(record) {
  records.unshift({ ...record, at: Date.now() }); records = records.slice(0, 200);
  if (!(typeof studentAccount!=='undefined' && (studentAccount||guestMode)) && !saveLocal(RECORDS_KEY, records)) toast('浏览器暂时无法保存，本次成绩仍可查看。');
  updateHomeProgress();
  if (!record.online && ws?.readyState === 1) { const session=record.sessionId?{id:record.sessionId}:activeScoreSession;if(activeScoreSession?.id===session?.id)progressScoreSession(activeScoreSession.type,activeScoreSession.position,true);send({...record,sessionId:session?.id,type:'report_result',resultType:record.type,eventId:(window.crypto?.randomUUID?.() || Date.now()+'-'+Math.random())});if(activeScoreSession?.id===session?.id)activeScoreSession=null; }
}
function updateHomeProgress() {
  window.drawSchool?.();
  const today = records.filter(r => localDay(new Date(r.at)) === localDay()).length;
  $('daily-done').textContent = Math.min(today, 3);
  $('daily-ring').style.setProperty('--progress', Math.min(100, today / 3 * 100) + '%');
  $('daily-message').textContent = today >= 3 ? '今日目标已完成' : today ? '还差 ' + (3 - today) + ' 次' : '今日还未完成练习';
  $('best-cpm').textContent = records.length ? Math.max(...records.map(r => r.cpm)) : '—';
  $('best-acc').textContent = records.length ? Math.max(...records.map(r => Math.round(r.acc))) + '%' : '—';
}
function renderRecords() {
  window.renderStudentProgress?.(typeof cloudSave==='undefined'?null:cloudSave);
  const count = records.length, best = count ? Math.max(...records.map(r => r.cpm)) : 0;
  const chars = records.reduce((sum, r) => sum + (r.chars || 0), 0);
  $('records-summary').innerHTML = '<div class="record-stat">练习与比赛<b>' + count + '</b><small>次完成记录</small></div><div class="record-stat">最快速度<b>' + best + '</b><small>字 / 分钟</small></div><div class="record-stat">累计正确输入<b>' + chars + '</b><small>个正确字符</small></div>';
  const list = $('records-list'); list.replaceChildren();
  if (!count) { list.innerHTML = '<div class="empty-tip">还没有成绩。<br>完成练习或比赛后，成绩会显示在这里。<br><button class="btn primary" style="margin-top:20px" onclick="enterPractice()">开始词语训练 →</button></div>'; return; }
  for (const r of records.slice(0, 50)) {
    const row = document.createElement('article'); row.className = 'record-entry';
    const details = document.createElement('div'), title = document.createElement('h4'), time = document.createElement('p');
    title.textContent = r.title; time.textContent = new Date(r.at).toLocaleString('zh-CN') + ' · ' + (r.chars || 0) + ' 个字符';
    details.append(title, time);
    const score = document.createElement('div'); score.className = 'record-score';
    score.textContent = r.cpm + ' 字/分'; const accuracy = document.createElement('small');
    accuracy.textContent = '正确率 ' + Math.round(r.acc) + '%'; score.append(accuracy);
    row.append(details, score); list.append(row);
  }
}
function exportRecords() {
  if (!records.length) { toast('还没有可导出的成绩。'); return; }
  const csvCell = value => '"' + String(value).replace(/"/g, '""') + '"';
  const data = [['日期', '项目', '速度(字/分)', '正确率(%)', '正确字符数'], ...records.map(r => [new Date(r.at).toLocaleString('zh-CN'), r.title, r.cpm, Math.round(r.acc), r.chars || 0])];
  const blob = new Blob([String.fromCharCode(65279) + data.map(row => row.map(csvCell).join(',')).join(String.fromCharCode(13,10))], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'TypeHero 打字英雄-成长记录.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function onScreenChanged(name) {
  closeHelp();
  if(name!=='arcade')window.ArcadeNet?.stop?.();
  window.FarmWorld?.setVisible(name==='farm');
  if(name==='arcade')window.ArcadeNet?.open?.();
  const section = ['lobby','room'].includes(name)?'lobby':name==='records'?'records':name==='arcade'?'arcade':'home';
  document.querySelectorAll('[data-nav]').forEach(el => { el.classList.toggle('active', el.dataset.nav === section); el.setAttribute('aria-current', el.dataset.nav === section ? 'page' : 'false'); });
  $('page-title').textContent = { home:'打字英雄', practice:'词语训练', lobby:'联机对战', records:'我的成长', setup:'比赛设置', race:'比赛进行中', room:'对战房间',farm:'打字农场',defense:'词语跑酷',arcade:'熊猫网吧' }[name];
  document.body.dataset.screen = name;
  if(name!=='lobby')hideCreateRoom();
  if(name!=='farm'&&typeof farmTimer!=='undefined')clearInterval(farmTimer);
  window.updateDesktop?.();
  if(name!=='farm')window.cancelFarmTask?.();if(name!=='defense')window.stopDefense?.();
  if (name === 'records') renderRecords();
  if (name !== 'setup') pendingSolo = null;
  if (name === 'home') updateHomeProgress();
  if(!['setup','race','room','lobby'].includes(name))markChosenGame(name);
  if (name!=='race') window.scrollTo({ top: 0 });
}
function onClassroomConfigChanged(config){
  window.drawSchool?.();refreshMission();
  window.WordRunner?.refreshSchoolIdentity?.();
  window.updateDesktop?.();
  if(document.body.dataset.screen==='practice'&&config.games?.practice!==false){
    if(practice&&activePracticeLesson>=0&&!lessonAllowed(activePracticeLesson)){practice.dispose?.();practice=null;activePracticeLesson=-1;}
    if(!practice)enterPractice();
  }
  if(document.body.dataset.screen==='setup')updateSetupPreview(setupGame);
  const disabled=game=>config.games?.[game]===false;
  const activeGame=race?.game||(document.body.dataset.screen==='practice'?'practice':document.body.dataset.screen==='farm'?'farm':document.body.dataset.screen==='defense'?'defense':null);
  const roomGame=curRoom?(curRoom.game==='siege'?'moba':'race'):null;
  if(!(activeGame&&disabled(activeGame))&&!(roomGame&&disabled(roomGame)))return;
  if(race)quitRace();if(curRoom){send({type:'leave_room'});curRoom=null;}
  practice?.dispose?.();practice=null;window.stopArcade?.();showScreen('home');toast('老师已关闭这个玩法，请选择其他练习。');
}
function chooseGame(game){
  if(window.isGameOpen?.(game)===false){toast('老师暂未开放这个玩法。');return;}
  if(race)quitRace();if(curRoom){send({type:'leave_room'});curRoom=null;}
  practice?.dispose?.();practice=null;window.stopArcade?.();markChosenGame(game);
  if(game==='race'||game==='moba')enterSetup(game);else if(game==='practice')enterPractice();else if(game==='farm')enterFarm();else if(game==='defense')enterDefense();
}
function markChosenGame(game){document.querySelectorAll('[data-play]').forEach(b=>{b.classList.toggle('active',b.dataset.play===game);b.setAttribute('aria-pressed',String(b.dataset.play===game));});}
function navigateTo(name) {
  if (race) { toast('已退出本场挑战。'); quitRace(); }
  if(curRoom){if(name==='lobby'&&document.body.dataset.screen==='room')return;send({type:'leave_room',roomId:curRoom.id});curRoom=null;window.RoomUI?.clear();}
  if (practice) { practice.dispose?.(); practice = null; }
  if (name === 'practice') enterPractice(); else if (name === 'lobby') enterLobby(); else showScreen(name);
}
function filterGames(category) {
  document.querySelectorAll('[data-filter]').forEach(b => { b.classList.toggle('active', b.dataset.filter === category); b.setAttribute('aria-pressed', String(b.dataset.filter === category)); });
  document.querySelectorAll('.game-card').forEach(c => c.classList.toggle('hidden', category !== 'all' && !c.dataset.category.split(' ').includes(category)));
}
function openDialog(id) { lastFocus = document.activeElement; $(id).classList.remove('hidden'); $(id).querySelector('input,button')?.focus(); }
function closeDialog(id) { $(id).classList.add('hidden'); if (lastFocus?.isConnected) lastFocus.focus(); }
function openGameTutorial(game){window.openTutorial?.(game||setupGame);}
function closeHelp() { document.querySelector('.inline-lesson')?.remove(); }
function openProfile() {openStudentLogin();}
function closeProfile() { closeDialog('profile-modal'); }
function saveProfile(event) {
  event.preventDefault(); const name = $('profile-name').value.trim().slice(0, 12);
  if (!name) { $('profile-name').focus(); return; }
  myName = name; playerProfile.name = name; saveLocal(PROFILE_KEY, playerProfile);
  $('my-name').textContent = name; $('profile-initial').textContent = name[0]; send({ type:'rename', name }); closeProfile(); toast('昵称已保存。');
}
function restoreProfile() {
  if(typeof guestMode!=='undefined'&&(guestMode||guestPending||studentAccount))return;
  if (typeof playerProfile.name === 'string' && playerProfile.name.trim()) {
    myName = playerProfile.name.slice(0, 12); $('my-name').textContent = myName; send({ type:'rename', name:myName });
  }
  $('profile-initial').textContent = myName[0] || '玩';
}
const SETUP_INFO = {
  race:{ title:'打字赛车', desc:'打对第一个字发车，跑完规定圈数，先冲线的车手获胜。', tip:'停打保持车速，打错降档，降到 0 档刹停。' },
  moba:{ title:'推塔对战', desc:'英雄自动行进作战，逐步攻破防御塔和核心。', tip:'输入词语积攒技能能量，点击技能释放。' }
};
function updateSetupPreview(game) { const info = SETUP_INFO[game]; $('setup-art').src=game==='race'?roomPreview('race',setupMap):setupPlayMode==='solo'?'assets/art/grove-'+setupLevel+'.jpg':roomPreview('siege'); $('setup-art').alt=game==='race'?'赛道预览：'+(['原野环道','翡翠海岸','赤陶峡谷'][setupMap]):setupPlayMode==='solo'?$('seg-level').querySelector('.on').textContent:'日光群岛推塔战场'; $('setup-title').textContent = game==='race'?['原野环道','翡翠海岸','赤陶峡谷'][setupMap]:'日光群岛'; $('setup-description').textContent = info.desc; $('setup-tip').textContent = info.tip;
  $('match-title').textContent=info.title;
  $('mission-line').hidden=game!=='moba'||setupPlayMode!=='solo';
  if(game==='moba'&&setupPlayMode==='solo'){
    $('setup-title').textContent=activeChapter().name||$('setup-art').alt;
    $('setup-description').textContent='每打对 1 个词就有援军，第 3 个词还能选奖励。';
    $('setup-tip').textContent='';
  }
}
function updateTypingProgress(pos, total) { const percent = Math.min(100, Math.round(pos / Math.max(1, total) * 100)); $('race-progress-fill').style.width = percent + '%'; $('race-progress-label').textContent = percent + '%'; }
function completePractice(i, stats) {
  addRecord({ type:'practice', lesson:i, title:LESSONS[i].name, cpm:stats.cpm, acc:stats.acc, chars:stats.correct??stats.pos, durationMs:stats.elapsed });
  $('practice-complete-stats').textContent = '第 ' + (i + 1) + ' 课 · ' + LESSONS[i].name + '，' + stats.cpm + ' 字/分，正确率 ' + Math.round(stats.acc) + '%。';
  $('practice-next').textContent = nextLesson(i)===i ? '再练一次 →' : '继续下一课 →';
  $('practice-complete').dataset.lesson = i; openDialog('practice-complete');
}
function finishPractice(next) { const i = +$('practice-complete').dataset.lesson; closeDialog('practice-complete'); if (next) startLesson(nextLesson(i)); else backToLessons(); }
window.beginScoreSession=beginScoreSession;window.progressScoreSession=progressScoreSession;
function useMobaSkill(token) { if(race?.shared){if(['q','w','r'].includes(token))siegeSkill(token);return;} if (!race || !moba || !race.startAt) return; const message = MobaArena.command(token); if (message) toast(message, 1400); updateMobaHUD(); if ($('moba-shop').classList.contains('hidden')) focusInput($('r-input')); }
function updateSoundButton() {
  const button = $('sound-toggle');
  if (!button) return;
  const label = soundEnabled ? '关闭音效' : '开启音效';
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(soundEnabled));
  button.title = label;
  button.style.color = soundEnabled ? 'var(--accent)' : '';
}
function toggleSound() {
  soundEnabled = !soundEnabled;
  saveLocal('typing-arena.sound', soundEnabled);
  window.dispatchEvent(new CustomEvent('game-sound-change', { detail: { enabled: soundEnabled } }));
  updateSoundButton();
  if (soundEnabled) playTone('finish');
  toast(soundEnabled ? '音效已开启' : '音效已关闭', 1200);
}
window.isSoundEnabled = () => soundEnabled;
const soundLastPlayed = new Map();
const gameSfxFiles={water:'water.wav',fertilize:'fertilize.wav',harvest:'harvest.wav',plant:'plant.wav',purchase:'coin.wav',sell:'coin.wav',coin:'coin.wav',shop:'shop.wav',success:'success.wav',finish:'success.wav',victory:'success.wav'};
const gameSfxPools=new Map();
function playGameSfx(kind){
  const file=gameSfxFiles[kind];if(!file||!soundEnabled)return false;
  try{
    let pool=gameSfxPools.get(kind);
    if(!pool){pool=Array.from({length:3},()=>{const audio=new Audio('assets/audio/farm/'+file);audio.preload='auto';audio.volume=kind==='water'?.78:.68;return audio;});gameSfxPools.set(kind,pool);}
    let audio=pool.find(item=>item.paused||item.ended);
    if(!audio){audio=pool[0];audio.pause();}
    audio.currentTime=0;const pending=audio.play();pending?.catch(()=>{});return true;
  }catch{return false;}
}
window.addEventListener('game-sound-change',event=>{if(event.detail?.enabled===false)for(const pool of gameSfxPools.values())for(const audio of pool){audio.pause();audio.currentTime=0;}});
function playTone(kind = 'key') {
  if (!soundEnabled) return;
  if(playGameSfx(kind))return;
  const nowMs = performance.now();
  const minimumGap = ['attack', 'hit'].includes(kind) ? 90 : kind === 'key' ? 32 : 70;
  if (nowMs - (soundLastPlayed.get(kind) ?? -Infinity) < minimumGap) return;
  soundLastPlayed.set(kind, nowMs);
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    audioContext.resume();
    const sounds = {
      key: [490, 650, .045, 'sine', .018],
      hit: [190, 55, .13, 'triangle', .065],
      attack: [360, 90, .11, 'sawtooth', .025],
      skill: [280, 1100, .29, 'triangle', .05],
      heal: [520, 1040, .36, 'sine', .05],
      ultimate: [130, 1200, .6, 'sawtooth', .035],
      jump: [240, 720, .18, 'sine', .04],
      lane: [420, 590, .09, 'triangle', .03],
      coin: [1000, 1500, .13, 'sine', .04],
      shield: [430, 860, .3, 'sine', .04],
      hurt: [220, 65, .25, 'sawtooth', .035],
      defeat: [300, 80, .65, 'triangle', .05],
      finish: [660, 990, .26, 'sine', .04],
      victory: [660, 1320, .6, 'triangle', .045],
    };
    const [frequency, target, duration, wave, volume] = sounds[kind] || sounds.skill;
    const time = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, time);
    oscillator.frequency.exponentialRampToValueAtTime(target, time + duration);
    gain.gain.setValueAtTime(.001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + .008);
    gain.gain.exponentialRampToValueAtTime(.001, time + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(time);
    oscillator.stop(time + duration + .02);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  } catch {
    // A later user gesture can resume audio when a browser blocks autoplay.
  }
}
updateSoundButton();
document.addEventListener('keydown', event => {
  const modal = [...document.querySelectorAll('.modal:not(.hidden)')].at(-1);
  if (!modal) return;
  if (event.isComposing || event.keyCode===229) return;
  if (event.key === 'Escape') { if (modal.id === 'help-modal') closeHelp(); if (modal.id === 'profile-modal') closeProfile(); if (modal.id === 'moba-shop') closeShop(); if (modal.id === 'student-login-modal' && !guestPending) { accountPendingAction=null; closeDialog(modal.id); } }
  if (event.key === 'Tab') {
    const items = [...modal.querySelectorAll('button,input,select,textarea,a,[tabindex="0"]')].filter(el => !el.disabled && el.offsetParent !== null);
    const first = items[0], last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }
});
for (const id of ['profile-modal']) $(id).addEventListener('click', e => { if (e.target === $(id)) closeDialog(id); });
document.querySelectorAll('.moba-skills span').forEach((span) => {
  const token=span.dataset.skillKey||'b',button=document.createElement('button');button.innerHTML=span.innerHTML;button.dataset.skill=token;button.onclick=()=>useMobaSkill(token);button.title=token==='b'?'打开装备商店':('点击释放技能 · '+token.toUpperCase()+' 不作为打字快捷键');span.replaceWith(button);
});
updateHomeProgress(); onScreenChanged('home');
