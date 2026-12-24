/* Deterministic gameplay, independent of Three.js and DOM. */
import { DEFAULT_BATTLE_MS, ITEMS, buyEquipment, typingEnergy, incomingDamage, cooldownSeconds } from './battle-rules.mjs';
export const LEVELS=[
  {name:'第一关 · 暮星渡口',tower:72,core:130,enemy:65,ai:.65,spawn:12},
  {name:'第二关 · 碧林防线',tower:105,core:190,enemy:95,ai:.9,spawn:10},
  {name:'第三关 · 赤枫高地',tower:145,core:255,enemy:130,ai:1.15,spawn:9}
];
export const SKILLS=Object.freeze({q:Object.freeze({name:'远程攻击',cost:20,cooldown:4}),w:Object.freeze({name:'恢复生命',cost:25,cooldown:9}),r:Object.freeze({name:'范围攻击',cost:60,cooldown:18})});
export const MAP_COORDS=Object.freeze({blueCore:-82,blueTowerRear:-60,blueTowerFront:-30,redTowerFront:30,redTowerRear:60,redCore:82,heroSpawn:-65,blueWaveSpawn:-64,redWaveSpawn:64,foeSpawn:70});
// Siege snapshots own buildings and contributions; unit health is optional until the server simulates units.
export function applySiegeSnapshot(state,world,self={},own='blue'){
  const enemy=own==='blue'?'red':'blue',friendly=world.buildings[own],hostile=world.buildings[enemy];
  state.blueCore.hp=friendly[2];state.blueCore.maxHP=200;state.redCore.hp=hostile[2];state.redCore.maxHP=200;
  state.towers.forEach((tower,i)=>{const index=i<2?1-i:i-2;tower.maxHP=[100,140][index];tower.hp=(i<2?friendly:hostile)[index];});
  state.time=Math.max(0,(world.serverNow-world.startAt)/1000);state.paused=world.serverNow<world.startAt;state.ended=!!world.ended;state.win=world.ended?world.winner===own:null;
  state.startAt=world.startAt;state.energy=self.energy??0;state.typed=self.chars??0;state.gold=self.gold??0;state.goldEarned=self.goldEarned??0;state.items={sword:false,boots:false,shield:false,...self.items};state.boots=!!state.items.boots;state.heroLevel=self.level??1;
  state.maxHP=self.maxHP??140;state.hp=Math.max(0,Math.min(state.maxHP,self.hp??state.maxHP));state.respawn=self.respawn??0;
  state.enemyMaxHP=self.foeMaxHP??100;state.foeHP=Math.max(0,Math.min(state.enemyMaxHP,self.foeHP??state.enemyMaxHP));
  state.heroHealthKnown=self.hp!=null;state.foeHealthKnown=self.foeHP!=null;
  const front=side=>state.towers.filter(t=>t.side===side&&t.hp>0).sort((a,b)=>side==='red'?a.z-b.z:b.z-a.z)[0]||(side==='red'?state.redCore:state.blueCore);
  // The representative wave advances continuously rather than wrapping past either core.
  const blueGoal=Math.min(front('red').z-10,MAP_COORDS.blueWaveSpawn+state.time*2.6),redGoal=Math.max(front('blue').z+10,MAP_COORDS.redWaveSpawn-state.time*2.6);
  state.heroZ=Math.min(front('red').z-14,blueGoal-5);state.foeZ=Math.max(front('blue').z+14,redGoal+5);
  if(Number.isFinite(self.x))state.heroX=self.x;if(Number.isFinite(self.z))state.heroZ=self.z;
  if(Number.isFinite(self.yaw))state.heroYaw=self.yaw;
  state.formationFront={blue:blueGoal,red:redGoal};state.units=[];
  return state;
}
// Play authoritative field positions on a single monotonic timeline. Do not feed
// chat/typing acknowledgements or periodic team summaries into this clock.
export function createFieldPlayback(delay=220){
  let latest=-Infinity,origin,targetOffset,lastFrame,cursor=-Infinity;
  function push(at,now){
    if(!Number.isFinite(at)||at<=latest)return false;
    const offset=at-now;
    if(at-latest>800||Math.abs(offset-origin)>800){origin=targetOffset=offset;lastFrame=now;cursor=at-delay;}
    else targetOffset+=(offset-targetOffset)*.12;
    latest=at;
    return true;
  }
  function time(now){
    // Hold at the last known position during a stall, never predict through a wall.
    if(origin===undefined)return 0;
    // Slew clock corrections across frames, not in one jump on packet arrival.
    const elapsed=Math.max(0,now-lastFrame);lastFrame=now;
    const correction=(targetOffset-origin)*(1-Math.exp(-elapsed/350));
    origin+=Math.max(-elapsed*.035,Math.min(elapsed*.035,correction));
    cursor=Math.max(cursor,Math.min(latest,now+origin-delay));
    return cursor;
  }
  return {push,time};
}
export function recordPose(track,at,x,z,yaw=0,reset=false){
  const previous=track.at(-1);
  if(previous&&at<previous.at)return;
  if(previous&&(reset||at-previous.at>800||Math.hypot(x-previous.x,z-previous.z)>12))track.length=0;
  else if(previous?.at===at)track.pop();
  track.push({at,x,z,yaw});
  if(track.length>20)track.shift();
}
export function samplePose(track,at,out={}){
  while(track.length>1&&track[1].at<=at)track.shift();
  const [a,b]=track;
  if(!a)return null;
  if(!b||at<=a.at){out.x=a.x;out.z=a.z;out.yaw=a.yaw;return out;}
  const t=(at-a.at)/(b.at-a.at),turn=b.yaw-a.yaw;
  out.x=a.x+(b.x-a.x)*t;out.z=a.z+(b.z-a.z)*t;
  out.yaw=a.yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*t;
  return out;
}

export function inBattleViewport(x,y,width,height){
  return x>=0&&x<=width&&y>=0&&y<=height;
}

export const MAX_ARMY_SIZE=1000;
// The server supplies team sizes. Soldiers are visual formation slots, never gameplay hitboxes.
export function armySlots(counts,own='blue'){
  const count=side=>Math.max(0,Math.min(MAX_ARMY_SIZE,Math.trunc(counts?.[side]||0)));
  const blue=count(own),red=Math.min(MAX_ARMY_SIZE-blue,count(own==='blue'?'red':'blue'));
  const slots=[];
  for(const [side,n] of [['blue',blue],['red',red]]){
    const columns=Math.min(26,Math.max(1,Math.ceil(Math.sqrt(n*1.35))));
    for(let i=0;i<n;i++){
      const row=Math.floor(i/columns),columnsHere=Math.min(columns,n-row*columns);
      slots.push({side,row,rows:Math.ceil(n/columns),x:(i%columns-(columnsHere-1)/2)*2.08,seed:(i*.618033989)%1});
    }
  }
  return slots;
}
export const DOCTRINES=Object.freeze({vanguard:'先锋',guardian:'守护',marksman:'射手'});
export const MISSIONS=[
  {goal:4,brief:'集结援军，越过渡口'},
  {goal:7,brief:'每两波出现重甲兵'},
  {goal:10,brief:'敌军加入远程兵和重甲兵'}
];
export const SUPPORTS={march:'疾行',spring:'回春',spark:'聚能'};
export function lessonEnds(text){
  const ends=new Set();
  for(const m of text.matchAll(/[A-Za-z]+(?:['’-][A-Za-z]+)*|[\u3400-\u9fff]{1,4}|[0-9]+/g))
    ends.add(m.index+m[0].length);
  return ends;
}
export function createBattle(level=1){
  const options=typeof level==='object'&&level!==null?level:null;
  level=Math.max(1,Math.min(3,Math.trunc(Number(options?options.level:level))||1));
  const base=LEVELS[level-1],mission=MISSIONS[level-1];
  const cfg={...base,
    tower:base.tower*Math.max(.65,Math.min(1.5,Number(options?.towerScale)||1)),
    ai:base.ai*Math.max(.6,Math.min(1.6,Number(options?.pressure)||1)),
    spawn:Math.max(6,Math.min(18,Number(options?.spawn)||base.spawn))};
  const doctrine=options?(Object.hasOwn(DOCTRINES,options.doctrine)?options.doctrine:'vanguard'):null;
  const levelName=String(options?.name||'').trim().slice(0,24)||base.name;
  const events=[];let nextId=1,waveAt=0,enemyAttack=0,heroAttack=0;
  const structure=(id,side,z,hp,name,kind='tower')=>({id,side,z,x:0,hp,maxHP:hp,name,kind,alive:true});
  const minutes=Number(options?.battleMinutes);
  const duration=Number.isFinite(minutes)&&minutes>0?minutes*60:DEFAULT_BATTLE_MS/1000;
  const state={time:0,duration,speed:10,paused:true,ended:false,win:null,typed:0,lastTypedAt:-1000,energy:0,gold:40,goldEarned:0,xp:0,heroLevel:1,atk:8,level,deaths:0,respawn:0,boots:false,
    hp:140,maxHP:140,heroZ:MAP_COORDS.heroSpawn,heroInvulnUntil:0,foeHP:cfg.enemy,enemyMaxHP:cfg.enemy,foeZ:MAP_COORDS.foeSpawn,foeRespawn:0,foeInvulnUntil:0,items:{sword:false,boots:false,shield:false},cd:{q:0,w:0,r:0},
    units:[],doctrine,words:0,reinforcements:0,support:null,wave:0,goal:options?mission.goal:0,spawn:cfg.spawn,
    towers:[structure('b0','blue',MAP_COORDS.blueTowerRear,base.tower,'晨光守卫'),structure('b1','blue',MAP_COORDS.blueTowerFront,base.tower,'晨光前哨'),structure('r0','red',MAP_COORDS.redTowerFront,cfg.tower,'前哨塔'),structure('r1','red',MAP_COORDS.redTowerRear,cfg.tower*1.25,'守卫塔')],
    blueCore:structure('bc','blue',MAP_COORDS.blueCore,180,'我方核心','core'),redCore:structure('rc','red',MAP_COORDS.redCore,cfg.core,'敌方核心','core')};
  const emit=(type,data={})=>{events.push({type,...data});if(events.length>150)events.shift();};
  function awardGold(amount){
    state.gold+=amount;state.goldEarned+=amount;
    emit('gold',{source:'hero',x:-1,z:state.heroZ,side:'blue',amount});
  }
  function front(side){const list=state.towers.filter(t=>t.side===side&&t.hp>0).sort((a,b)=>side==='red'?a.z-b.z:b.z-a.z);return list[0]||(side==='red'?state.redCore:state.blueCore);}
  function hurt(target,amount,from){
    if(!target||target.hp<=0||state.ended)return;
    // Challenge goals protect the core from the player's hero until the
    // required typing progress is reached. Allied minions still need to be
    // able to finish their push once they reach the core.
    if(target===state.redCore&&state.words<state.goal&&from?.id==='hero')return;
    const before=target.hp;target.hp=Math.max(0,before-amount);emit(from?.skill?'skillHit':from?.kind==='tower'?'tower':'strike',{from:from||{x:0,z:state.heroZ},to:{x:target.x||0,z:target.z},amount:Math.round(before-target.hp),side:from?.side||'blue',source:from?.id||'hero',target:target.id});
    if(target.hp===0){target.alive=false;emit('destroy',{id:target.id,side:target.side,x:target.x||0,z:target.z,kind:target.kind||'unit'});if(target.side==='red'){awardGold(target.kind==='tower'?35:target.kind==='core'?100:5);state.xp+=3;}}
    if(state.redCore.hp===0||state.blueCore.hp===0){state.ended=true;state.win=state.redCore.hp===0;emit('end',{win:state.win});}
  }
  const foeEntity=()=>({id:'foe',side:'red',x:2,z:state.foeZ,hp:state.foeHP,maxHP:cfg.enemy,kind:'hero'});
  function heroTarget(range=20){
    const targets=state.units.filter(u=>u.side==='red'&&u.hp>0&&Math.abs(u.z-state.heroZ)<range);
    if(state.foeHP>0&&Math.abs(state.foeZ-state.heroZ)<range)targets.push(foeEntity());
    const tower=front('red');if(tower.hp>0&&Math.abs(tower.z-state.heroZ)<range)targets.push(tower);
    return targets.sort((a,b)=>Math.abs(a.z-state.heroZ)-Math.abs(b.z-state.heroZ)||(a.kind==='hero'?-1:1))[0]||null;
  }
  function hurtHero(amount,from){
    if(state.hp<=0||state.time<state.heroInvulnUntil)return false;
    amount=incomingDamage(state,amount);
    state.hp=Math.max(0,state.hp-amount);emit(from?.kind==='tower'?'tower':'strike',{from,to:{x:-1,z:state.heroZ},side:'red',source:from?.id,amount:Math.round(amount),target:'hero'});
    if(state.hp===0){state.deaths++;state.respawn=6;emit('heroDeath',{x:-1,z:state.heroZ,side:'blue',kind:'hero'});return true;}return false;
  }
  function heroDamage(target,amount,from={id:'hero',x:-1,z:state.heroZ,side:'blue'}){
    if(!target)return;
    if(target.id==='foe'){if(state.time<state.foeInvulnUntil)return;state.foeHP=Math.max(0,state.foeHP-amount);emit(from?.skill?'skillHit':'strike',{from,to:{id:'foe',x:2,z:state.foeZ},amount:Math.round(amount),side:'blue',source:from?.id||'hero',target:'foe'});
      if(state.foeHP===0){state.foeRespawn=9;awardGold(20);emit('destroy',{id:'foe',x:2,side:'red',z:state.foeZ,kind:'hero'});}}
    else hurt(target,amount,from);
  }
  function wave(){
    state.wave++;
    for(const side of ['blue','red'])for(let i=0;i<3;i++){
      const hostile=options&&side==='red';
      const role=hostile&&level>=2&&i===0&&state.wave%2===0?'heavy':
        hostile&&level===3&&i===2?'ranged':null;
      const hp=role==='heavy'?54:role==='ranged'?22:30;
      state.units.push({id:'u'+nextId++,side,x:(i-1)*2,role,
        z:side==='blue'?MAP_COORDS.blueWaveSpawn-i*2:MAP_COORDS.redWaveSpawn+i*2,
        hp,maxHP:hp,attackAt:0,kind:'unit'});
    }
    emit('wave');
  }
  function start(){state.paused=false;if(!state.units.length)wave();waveAt=cfg.spawn;}
  function chooseSupport(key){
    if(!options||state.ended||state.words<3||state.support||!Object.hasOwn(SUPPORTS,key))return false;
    state.support=key;
    emit('support',{source:'hero',x:-1,z:state.heroZ,side:'blue'});
    return true;
  }
  function reinforce(){
    state.words++;
    const allies=[],at={x:-1,z:state.heroZ};
    const active=state.units.filter(u=>u.typed&&u.hp>0);
    const guardian=doctrine==='guardian',ranged=doctrine==='marksman';
    if(state.support==='spark')state.energy=Math.min(100,state.energy+5);
    const heal=(guardian?6:0)+(state.support==='spring'?5:0);
    if(heal){
      if(state.hp>0)state.hp=Math.min(state.maxHP,state.hp+heal);
      for(const u of state.units)if(u.side==='blue'&&u.hp>0&&u.hp<u.maxHP&&Math.abs(u.z-at.z)<24){
        u.hp=Math.min(u.maxHP,u.hp+heal);allies.push({x:u.x,z:u.z});
      }
    }
    let to=at;
    if(active.length<6){
      const lane=[-3.6,3.6,-1.8,1.8,-2.7,2.7].find(x=>!active.some(u=>u.x===x));
      const hp=guardian?42:ranged?18:32;
      const z=state.hp>0?Math.min(front('red').z-12,state.heroZ+(ranged?-2:2)):MAP_COORDS.blueWaveSpawn;
      const unit={id:'u'+nextId++,side:'blue',kind:'unit',typed:true,x:lane,z,hp,maxHP:hp,
        role:guardian?'heavy':ranged?'ranged':'runner',attackAt:state.time+.25};
      state.units.push(unit);state.reinforcements++;to={x:lane,z};
    }else state.energy=Math.min(100,state.energy+4);
    emit('doctrine',{doctrine,source:'hero',from:at,to,side:'blue',allies,
      unlocked:state.words===state.goal,overflow:active.length>=6});
  }
  function hit(acc=100,wordEnd=false){
    if(state.paused||state.ended)return;
    state.typed++;state.lastTypedAt=state.time;state.energy=typingEnergy(state,1);
    awardGold(1);
    if(options&&wordEnd)reinforce();
  }
  function command(key){
    if(state.ended)return '本局已结束';
    if(key==='b')return '打开商店';
    if(typeof key==='string'&&Object.hasOwn(ITEMS,key)){
      const result=buyEquipment(state,key);
      if(result==='购买成功'){state.boots=!!state.items.boots;emit('purchase',{item:key});}
      return result;
    }
    if(state.paused)return '继续战斗后使用技能';
    if(state.hp<=0)return '英雄正在复活';
    const skill=Object.hasOwn(SKILLS,key)?SKILLS[key]:null;if(!skill)return '未知技能';if(state.cd[key]>state.time)return '技能冷却中';if(state.energy<skill.cost)return '能量不足';
    if(key==='q'&&!heroTarget(38))return '继续随兵线推进，目标暂不在射程内';
    if(key==='r'&&!heroTarget(42))return '继续随兵线推进，目标暂不在范围内';
    if(key==='w'&&state.hp>=state.maxHP&&!state.units.some(u=>u.side==='blue'&&u.hp>0&&u.hp<u.maxHP&&Math.abs(u.z-state.heroZ)<18))return '英雄与附近兵线生命已满';
    state.energy-=skill.cost;state.cd[key]=state.time+cooldownSeconds(state,skill);
    const from={id:'hero',x:-1,z:state.heroZ,side:'blue',skill:key};
    if(key==='q'){
      const struck=heroTarget(38),dir=struck.z>=state.heroZ?1:-1;
      const pierce=struck.kind!=='tower'&&struck.kind!=='core';
      emit('bolt',{source:'hero',from,to:{x:struck.x,z:struck.z},side:'blue',pierce});
      heroDamage(struck,(36+state.heroLevel*3)*(doctrine==='marksman'?1.35:1),from);
      if(pierce)for(const u of state.units)if(u.id!==struck.id&&u.side==='red'&&u.hp>0&&(u.z-struck.z)*dir>=0&&(u.z-struck.z)*dir<=9)heroDamage(u,18,from);
    }
    if(key==='w'){
      const healed=Math.min(state.maxHP-state.hp,55),allies=[];state.hp+=healed;
      for(const u of state.units)if(u.side==='blue'&&u.hp>0&&u.hp<u.maxHP&&Math.abs(u.z-state.heroZ)<18){
        allies.push({x:u.x,z:u.z});u.hp=Math.min(u.maxHP,u.hp+12);
      }
      emit('heal',{source:'hero',from,to:from,x:-1,z:state.heroZ,side:'blue',amount:healed,allies});
    }
    if(key==='r'){
      const struck=heroTarget(42),radius=doctrine==='marksman'?19:14,targets=state.units.filter(u=>u.side==='red'&&u.hp>0&&Math.abs(u.z-struck.z)<radius);
      if(state.foeHP>0&&Math.abs(state.foeZ-struck.z)<radius)targets.push(foeEntity());
      if(struck.kind==='tower'||struck.kind==='core')targets.push(struck);
      emit('ultimate',{source:'hero',from,to:{x:struck.x,z:struck.z},x:struck.x,z:struck.z,side:'blue',radius});
      for(const u of targets)heroDamage(u,u.id===struck.id?54+state.heroLevel*4:48,from);
    }
    return {q:'光矢命中',w:'晨光复苏',r:'星陨降临'}[key];
  }
  function step(dt){
    if(state.paused||state.ended)return;dt=Math.min(.1,Math.max(0,dt));state.time+=dt;
    if(state.time>=duration-1e-8){
      // Chapters have asymmetric buildings, so compare the fraction still standing.
      const health=(side,core)=>{
        const structures=[core,...state.towers.filter(t=>t.side===side)];
        return structures.reduce((n,t)=>n+t.hp,0)/structures.reduce((n,t)=>n+t.maxHP,0);
      };
      const lead=health('blue',state.blueCore)-health('red',state.redCore);
      state.time=duration;state.ended=true;state.reason='time';
      state.win=Math.abs(lead)<1e-8?null:lead>0;
      emit('end',{win:state.win,reason:'time'});return;
    }
    if(state.xp>=state.heroLevel*24){state.heroLevel++;state.atk+=2;state.maxHP+=12;if(state.hp>0)state.hp=Math.min(state.maxHP,state.hp+22);emit('level');}
    if(state.time>=waveAt){wave();waveAt=state.time+cfg.spawn;}
    const target=front('red');
    const blueFront=state.units.filter(u=>u.side==='blue'&&u.hp>0).reduce((z,u)=>Math.max(z,u.z),-Infinity);
    const approach=(position,goal,speed)=>position+Math.sign(goal-position)*Math.min(Math.abs(goal-position),dt*speed);
    if(state.hp>0){const laneGoal=Math.min(target.z-14,Number.isFinite(blueFront)?blueFront-5:front('blue').z+7);state.heroZ=approach(state.heroZ,laneGoal,3.1*state.speed/10);}
    else {state.respawn-=dt;if(state.respawn<=0){state.hp=state.maxHP;state.heroZ=MAP_COORDS.heroSpawn;state.heroInvulnUntil=state.time+2;emit('respawn');}}
    if(state.hp>0&&state.time>=heroAttack){const enemy=heroTarget(18);if(enemy){heroAttack=state.time+1;heroDamage(enemy,state.atk);}}
    if(state.foeHP>0){const goal=Number.isFinite(blueFront)?blueFront+5:front('blue').z+8;state.foeZ=approach(state.foeZ,goal,2.1*cfg.ai);}
    else {state.foeRespawn-=dt;if(state.foeRespawn<=0){state.foeHP=cfg.enemy;state.foeZ=MAP_COORDS.foeSpawn;state.foeInvulnUntil=state.time+2;}}
    if(state.time>enemyAttack&&state.foeHP>0){enemyAttack=state.time+2.4/cfg.ai;
      const foeTarget=state.hp>0&&Math.abs(state.foeZ-state.heroZ)<17?{id:'hero',hp:state.hp}:state.units.filter(u=>u.side==='blue'&&u.hp>0&&Math.abs(u.z-state.foeZ)<15).sort((a,b)=>Math.abs(a.z-state.foeZ)-Math.abs(b.z-state.foeZ))[0];
      if(foeTarget?.id==='hero')hurtHero(11*cfg.ai,{id:'foe',x:2,z:state.foeZ});
      else if(foeTarget)hurt(foeTarget,8*cfg.ai,{id:'foe',x:2,z:state.foeZ,side:'red'});
      else if(Math.abs(state.foeZ-front('blue').z)<14)hurt(front('blue'),5*cfg.ai,{id:'foe',x:2,z:state.foeZ,side:'red'});}
    for(const unit of state.units){
      if(unit.hp<=0)continue;const enemySide=unit.side==='blue'?'red':'blue';const dir=unit.side==='blue'?1:-1;
      const reach=unit.role==='ranged'?13:6;
      const nearest=state.units.filter(u=>u.side!==unit.side&&u.hp>0&&Math.abs(u.z-unit.z)<reach).sort((a,b)=>Math.abs(a.z-unit.z)-Math.abs(b.z-unit.z))[0];
      const canAttackHero=unit.side==='red'&&state.hp>0&&Math.abs(state.heroZ-unit.z)<reach+1;
      const canAttackFoe=unit.side==='blue'&&state.foeHP>0&&Math.abs(state.foeZ-unit.z)<reach+1;
      const building=front(enemySide),inRange=Math.abs(building.z-unit.z)<(reach===13?15:11),enemy=(canAttackHero?{id:'hero',side:'blue',x:-1,z:state.heroZ,hp:state.hp,kind:'hero'}:canAttackFoe?foeEntity():null)||nearest||(inRange?building:null);
      if(enemy){if(unit.attackAt<=state.time){unit.attackAt=state.time+1.2;const buildingTarget=enemy.kind==='tower'||enemy.kind==='core';
        const power=buildingTarget?(unit.role==='runner'?4:unit.side==='blue'?2:2*cfg.ai):(unit.side==='blue'?3.5:3.4*(.85+cfg.ai*.25));
        if(enemy.id==='hero')hurtHero(power,{id:unit.id,x:unit.x,z:unit.z});
        else if(enemy.id==='foe')heroDamage(enemy,power,{id:unit.id,x:unit.x,z:unit.z,side:unit.side});
        else hurt(enemy,power,{id:unit.id,x:unit.x,z:unit.z,side:unit.side});}}
      else unit.z+=dir*dt*(2.6+(unit.role==='runner'?1:0)+(unit.side==='blue'?(state.support==='march'?.8:0):0));
    }
    state.units=state.units.filter(u=>u.hp>0);
    // Towers protect their lane and can be outlasted by a supported hero.
    for(const t of state.towers){if(t.hp<=0||state.time<(t.attackAt||0))continue;
      const foe=state.units.find(u=>u.side!==t.side&&u.hp>0&&Math.abs(u.z-t.z)<16);
      if(foe){t.attackAt=state.time+1.8;hurt(foe,5,{id:t.id,x:t.x,z:t.z,side:t.side,kind:'tower'});}
      else if(t.side==='red'&&state.hp>0&&Math.abs(state.heroZ-t.z)<17){t.attackAt=state.time+2;hurtHero(4*cfg.ai,{id:t.id,x:t.x,z:t.z,kind:'tower'});}}
  }
  function snapshot(){const target=front('red');return {...state,remaining:Math.max(0,Math.ceil(duration-state.time)),time:Math.round(state.time),levelName,doctrineName:DOCTRINES[doctrine],supportName:SUPPORTS[state.support],enemyCorePct:Math.round(state.redCore.hp/state.redCore.maxHP*100),myCorePct:Math.round(state.blueCore.hp/state.blueCore.maxHP*100),targetName:target.name,targetHP:Math.ceil(target.hp),targetMax:target.maxHP,
    cd:Object.fromEntries(Object.entries(state.cd).map(([k,t])=>[k,Math.max(0,t-state.time)])),dead:state.hp<=0,enemyHP:state.foeHP,heroZ:state.heroZ,boots:state.boots,heroHP:state.hp,maxHP:state.maxHP,enemyMaxHP:cfg.enemy};}
  return {state,start,hit,chooseSupport,command,step,pause:value=>state.paused=value,snapshot,drainEvents:()=>events.splice(0),front};
}
