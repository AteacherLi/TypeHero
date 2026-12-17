let sharedSiege=null,siegeFlushTimer=0;
function enterSharedSiege(){setupPlayMode='online';$('seg-play-mode').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.v==='online'));enterSetup('moba');}
function handleSiegeMessage(message){
  if(message.type==='siege_start'){
    clearInterval(siegeFlushTimer);const nextSiege={roomId:message.roomId,team:message.team,challengeId:message.challengeId,seq:message.seq,text:message.text,pos:0,pending:'',inflight:false,typed:message.self?.chars||0,errors:message.self?.errors||0,self:message.self,state:message.state};
    startMobaRace(message.text.slice(message.pos||0),{...message,remote:{team:message.team,world:message.state,self:message.self,field:message.field,map:message.map}});sharedSiege=nextSiege;race.errorBase=sharedSiege.errors;MobaArena.syncRemote(message.state,message.self);if(message.field)MobaArena.syncField?.(message.field);startSiegeMovement();
    $('live-title').textContent='推塔对战';$('live-subtitle').textContent='联机对战';$('live-connection').textContent=message.teamName+' · 千人联机';
    siegeFlushTimer=setInterval(flushSiegeInput,160);return true;
  }
  if(message.type==='siege_field'){if(sharedSiege){sharedSiege.field=message;sharedSiege.self=message.self;MobaArena.syncField?.(message);}return true;}
  if(message.type==='siege_state'){if(sharedSiege){sharedSiege.state=message.state;MobaArena.syncRemote(message.state,sharedSiege.self);$('legion-status').textContent='同场 '+(message.state.counts.blue+message.state.counts.red)+' 人 · 剩余 '+message.state.remaining+' 秒';}return true;}
  if(message.type==='siege_ack'){
    if(!sharedSiege)return true;sharedSiege.inflight=false;
    if(message.resync){sharedSiege.pending='';sharedSiege.typed=message.resync.self?.chars??sharedSiege.typed;sharedSiege.seq=message.resync.seq;sharedSiege.challengeId=message.resync.challengeId;race.text=message.resync.text.slice(message.resync.pos||0);race.pos=0;race.errorBase=sharedSiege.errors;beginMobaInput();toast('题目已同步，请继续输入剩余内容。');return true;}
    if(message.error){sharedSiege.sentLength=0;sharedSiege.retryAt=Date.now()+1200;toast(message.error);return true;}
    sharedSiege.pending=sharedSiege.pending.slice(sharedSiege.sentLength||0);sharedSiege.sentLength=0;
    if(message.self){sharedSiege.self=message.self;MobaArena.syncRemote(sharedSiege.state,message.self);}
    if(message.challenge){sharedSiege.seq=message.challenge.seq;if(message.challenge.challengeId!==sharedSiege.challengeId){sharedSiege.challengeId=message.challenge.challengeId;sharedSiege.pending='';sharedSiege.text=message.challenge.text;race.text=message.challenge.text;race.pos=0;race.errorBase=sharedSiege.errors;beginMobaInput();}}
    return true;
  }
  if(message.type==='siege_skill_result'){if(sharedSiege&&message.self){sharedSiege.self=message.self;MobaArena.syncRemote(sharedSiege.state,message.self);if(message.field)MobaArena.syncField?.(message.field);}toast(message.msg);return true;}
  if(message.type==='siege_cancel'){stopSharedSiege();quitRace();toast(message.msg);return true;}
  if(message.type==='siege_end'){
    if(!sharedSiege||!race||race.settled)return true;MobaArena.syncRemote(message.state,sharedSiege.self);MobaArena.finishBattle?.(message.state.winner==='draw'?null:!!message.me?.win,false);stopSiegeMovement();$('moba-shop').classList.add('hidden');race.settled=true;race.state?.dispose?.();race.timers.forEach(clearInterval);MobaArena.stop();clearInterval(siegeFlushTimer);endGameExperience();
    const me=message.me;resultsContext='room';$('res-title').textContent=message.state.winner==='draw'?'军团战 · 双方平局':me?.win?'军团获胜':'本场落败';$('res-my').textContent='正确输入 '+(me?.chars||0)+' 字 · '+(me?.cpm||0)+' 字/分 · '+(me?.kills||0)+' 次击杀 · '+(me?.deaths||0)+' 次阵亡';
    $('res-body').replaceChildren();for(const [index,p]of message.leaders.entries()){const tr=document.createElement('tr');for(const text of [index+1,p.name,p.score+' 贡献','—','—','—']){const td=document.createElement('td');td.textContent=text;tr.append(td);}$('res-body').append(tr);}
    if(me?.chars)addRecord({type:'siege',online:true,title:'推塔对战 · 联机',cpm:me.cpm,acc:me.acc,chars:me.chars,win:me.win});refreshCloudSave();$('res-again').textContent='回到房间';$('modal-results').classList.remove('hidden');renderGameResult();return true;
  }
  return false;
}
function siegeCorrect(stats,ch){if(!sharedSiege||!race)return;sharedSiege.pending+=ch;sharedSiege.typed++;}
function siegeStats(stats){if(sharedSiege)sharedSiege.errors=(race.errorBase||0)+stats.errors;}
function flushSiegeInput(){
  if(sharedSiege?.inflight&&Date.now()-sharedSiege.sentAt>3500)sharedSiege.inflight=false;
  if(!sharedSiege||sharedSiege.inflight||!sharedSiege.pending||!race||race.settled||Date.now()<(sharedSiege.retryAt||0)||ws?.readyState!==1)return;
  const text=sharedSiege.pending.slice(0,64);sharedSiege.sentLength=text.length;sharedSiege.inflight=true;sharedSiege.sentAt=Date.now();
  send({type:'siege_input',challengeId:sharedSiege.challengeId,seq:sharedSiege.seq,text,errors:sharedSiege.errors});
}
function siegeSkill(key){
  if(!sharedSiege||!race||race.settled||ws?.readyState!==1)return false;
  if(!['q','w','r'].includes(key)&&!Object.hasOwn(MobaArena.ITEMS,key))return false;
  send({type:'siege_skill',key});return true;
}
let siegeMoveTimer=0;const siegeMoveKeys=new Set();let siegeMoveSent='';
function siegeMoveVector(){if(!sharedSiege)return {x:0,z:0};const dir=sharedSiege.team==='blue'?1:-1;return {x:(siegeMoveKeys.has('ArrowRight')?1:0)-(siegeMoveKeys.has('ArrowLeft')?1:0),z:(siegeMoveKeys.has('ArrowUp')?dir:0)-(siegeMoveKeys.has('ArrowDown')?dir:0)};}
function sendSiegeMove(force=false){if(!sharedSiege||!race||race.settled)return;const v=siegeMoveVector(),key=v.x+','+v.z;if(!force&&key===siegeMoveSent)return;siegeMoveSent=key;send({type:'siege_move',...v});}
function onSiegeMovementKey(event){if(!sharedSiege||!race||race.settled||document.body.dataset.screen!=='race'||document.body.dataset.game!=='moba'||!event.key.startsWith('Arrow'))return;event.preventDefault();if(event.type==='keydown')siegeMoveKeys.add(event.key);else siegeMoveKeys.delete(event.key);sendSiegeMove();}
function startSiegeMovement(){stopSiegeMovement();siegeMoveKeys.clear();siegeMoveSent='';document.addEventListener('keydown',onSiegeMovementKey);document.addEventListener('keyup',onSiegeMovementKey);window.addEventListener('blur',stopSiegeMovement);siegeMoveTimer=setInterval(()=>{if(siegeMoveKeys.size)sendSiegeMove(true);},120);}
function stopSiegeMovement(){document.removeEventListener('keydown',onSiegeMovementKey);document.removeEventListener('keyup',onSiegeMovementKey);window.removeEventListener('blur',stopSiegeMovement);if(siegeMoveTimer)clearInterval(siegeMoveTimer);siegeMoveTimer=0;siegeMoveKeys.clear();siegeMoveSent='';if(sharedSiege&&ws?.readyState===1)send({type:'siege_move',x:0,z:0});}
function stopSharedSiege(){stopSiegeMovement();clearInterval(siegeFlushTimer);siegeFlushTimer=0;sharedSiege=null;}

