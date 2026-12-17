/* Game-facing HUD. No score is inferred from renderer objects. */
let gameHUDTimer=0,streak=0,gear=0,lastPosition=0,lastError=0,feedbackTimer=0;
window.raceIsRunning=()=>!!race?.startAt&&!race.settled;
const LIVE_GAMES={race:{title:'打字赛车',subtitle:'',mission:'跑完规定圈数，先冲线的车手获胜。',theme:'daylight'},moba:{title:'推塔对战',subtitle:'日光群岛',mission:'攻破敌方核心。',theme:'daylight'}};
function beginGameExperience(game){
  endGameExperience();const info=LIVE_GAMES[game];document.body.dataset.game=game;document.body.dataset.gameTheme=info.theme;
  $('live-title').textContent=info.title;$('live-mission').textContent=info.mission;
  $('live-connection').textContent=race?.online?'联机对战':'单人挑战';$('live-gear').textContent='1';$('live-streak').textContent='0';$('live-rank').textContent='01';
  const mapName=window.Race3D?.trackNames?.[race?.map||0]||'原野环道';
  $('live-subtitle').textContent=info.subtitle||mapName;
  document.querySelector('.world-caption>b').textContent=mapName;
  $('game-feedback').textContent='';$('race-input-footer').textContent=game==='race'?'打对起步 · 连对 4 字升档 · 打错降档':'打对字可攒技能能量。';
  streak=0;gear=0;lastPosition=0;lastError=0;
  const board=$('live-leaderboard');board.replaceChildren();
  gameHUDTimer=setInterval(updateGameExperience,120);updateGameExperience();
}
function endGameExperience(){clearInterval(gameHUDTimer);gameHUDTimer=0;clearTimeout(feedbackTimer);if($('game-feedback'))$('game-feedback').textContent='';document.body.classList.remove('typing-error','typing-boost');}
function updateGameExperience(){
  if(!race)return;
  const pos=race.pos||0,errors=race.errors||0;
  if(pos<lastPosition)lastPosition=0;
  if(race.game==='race'){
    const me=race.players.get(myId);
    if(!me)return;
    const changed=pos>lastPosition||errors>lastError;
    if(pos>lastPosition){
      streak+=pos-lastPosition;
      if(me.gear>gear)showGameFeedback(me.gear===1?'发车！':'升至 '+me.gear+' 档','boost');
    }
    if(errors>lastError){
      streak=0;
      showGameFeedback(me.gear?'降至 '+me.gear+' 档':me.velocity?'刹车！':'打对起步','error');
    }
    if(changed||gear!==me.gear)window.Race3D?.setDrive(me.gear,pos>lastPosition&&errors===lastError);
    gear=me.gear;lastPosition=pos;lastError=errors;
    const put=(id,text)=>{const el=$(id);if(el.textContent!==String(text))el.textContent=text;};
    put('live-gear',gear);put('live-streak',streak);
    put('live-lap',race.myFinished?'已跑完 '+race.laps+' 圈':'第 '+race.lap+' / '+race.laps+' 圈');
    put('live-speed',Math.round(me.velocity*3.6)+' km/h');
    put('shift-label',race.myFinished?'已冲线':gear===RaceEngine.MAX_GEAR?'最高档':gear?'再对 '+(RaceEngine.STEPS-me.charge)+' 字':me.velocity?'刹车中':'打对起步');
    put('live-mission',race.myFinished?'已冲线 · 等待结算':!gear?(pos?'打对下一个字重新起步':'打对第一个字发车'):race.lap===race.laps?'最后一圈 · 冲向终点':'距下一圈 '+Math.ceil(RaceEngine.LAP-me.distance%RaceEngine.LAP)+' 米');
    updateTypingProgress(me.finished?100:Math.min(99,Math.floor(me.distance/race.length*100)),100);
    const rows=[...race.players.values()].sort(race.online?(a,b)=>a.rank-b.rank:RaceEngine.order);
    if(!race.online)race.rank=rows.indexOf(me)+1;
    renderLiveBoard(rows);
  }else if(errors>lastError){
    lastError=errors;showGameFeedback('打错了，请重输当前字符','error');
  }
  const elapsed=race.game==='moba'?(window.MobaArena?.getState()?.time||0)*1000:race.startAt?Math.max(0,Date.now()-race.startAt):0;$('live-clock').textContent=String(Math.floor(elapsed/60000)).padStart(2,'0')+':'+String(Math.floor(elapsed/1000)%60).padStart(2,'0');
  if(race.game==='moba'){$('live-streak').textContent=window.MobaArena?.getState()?.typed||0;}
  $('live-total').textContent=race.totalPlayers||race.players?.size||1;
}
/* Only the leaders and my own row get DOM nodes, so 1000-player rooms stay light. */
function renderLiveBoard(ordered){
  const board=$('live-leaderboard'),mine=ordered.findIndex(p=>p.id===myId),picks=ordered.slice(0,6).map((p,i)=>[p,i]);
  if(mine>=6)picks.push([ordered[mine],mine]);
  const old=new Map([...board.children].map(x=>[x.dataset.player,x])),keep=new Set();
  picks.forEach(([p,i],order)=>{
    const key=String(p.id);let row=old.get(key);
    if(!row){
      row=document.createElement('div');row.className='live-racer'+(p.id===myId?' is-me':'');row.dataset.player=key;
      const cell=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;};
      const rail=cell('i','racer-rail','');rail.append(document.createElement('i'));
      row.append(cell('b','racer-position',''),cell('span','racer-name',p.id===myId?'你 · '+p.name:p.name),cell('em','racer-progress',''),rail);board.append(row);
    }
    keep.add(key);row.style.order=order;
    const percent=p.finished?100:Math.min(99,Math.floor(p.distance/race.length*100));
    row.querySelector('.racer-position').textContent=String(p.rank||i+1).padStart(2,'0');row.querySelector('.racer-progress').textContent=percent+'%';row.querySelector('.racer-rail>i').style.width=percent+'%';
  });
  for(const [key,row] of old)if(!keep.has(key))row.remove();
  if(mine>=0)$('live-rank').textContent=String(race.rank||mine+1).padStart(2,'0');
}
function showGameFeedback(message,kind){$('game-feedback').textContent=message;$('game-feedback').dataset.kind=kind;document.body.classList.toggle('typing-error',kind==='error');document.body.classList.toggle('typing-boost',kind==='boost');clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>{$('game-feedback').textContent='';document.body.classList.remove('typing-error','typing-boost');},900);}
function toggleGameFullscreen(){if(document.fullscreenElement)document.exitFullscreen?.();else document.documentElement.requestFullscreen?.().catch(()=>toast('当前窗口暂不支持全屏。'));}
function renderGameResult(){
  updateGameExperience();endGameExperience();const icon=$('result-emblem');icon.textContent=resultsContext==='moba'?'✦':'★';
  $('res-again').focus();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&race)updateGameExperience();});

/* Race finish feedback + live spectator HUD loader (window.RaceFinish) */
(function(){if(window.RaceFinish||document.getElementById('rf-js'))return;var s=document.createElement('script');s.id='rf-js';s.src='race-finish.js';s.async=true;document.head.appendChild(s);})();