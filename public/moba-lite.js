import { createIsoScene, getIsoSceneStats } from './moba-lite-scene.mjs';
import { mountBattleHUD } from './battle-hud.mjs';
import { ITEMS } from './battle-rules.mjs';
import { createBattle, LEVELS, MISSIONS, lessonEnds, SKILLS, applySiegeSnapshot, createFieldPlayback, recordPose, samplePose } from './battle-simulation.mjs';
import { createBattleAudio } from './battle-audio.mjs';

// Compact Canvas2D presentation layer. Simulation, skills, purchases and snapshots remain authoritative in battle-simulation.
const MobaArena = (() => {
  let root, canvas, ctx, renderScene, sim, remote, playback, callbacks={}, raf=0, last=0, lastPaint=0, observer, ended=false, audio, accumulator=0;
  let hud, effects=[], seenEvents=new Set(),attacks=new Map(),hits=new Map(),motion=new Map(),cpuSamples=[],frameSamples=[],drawSamples=[],lastDrawCpu=0,lastDrawFrame=0;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const palette={blue:'#34c9ff',red:'#ff685e',green:'#5ae0ad',gold:'#ffd477'};
  function init(container,level,opts={}){
    stop();root=container;callbacks=opts;remote=opts.remote?{...opts.remote,tracks:new Map()}:null;sim=createBattle(remote?1:(typeof level==='object'?level:{level}));playback=createFieldPlayback();ended=false;last=lastPaint=0;accumulator=0;effects=[];seenEvents.clear();attacks.clear();hits.clear();motion.clear();cpuSamples=[];frameSamples=[];drawSamples=[];
    root.querySelectorAll('canvas,.moba-lite-hud,.daylight-battle-ui,.battle-vignette,[aria-label=战场视角]').forEach(n=>n.remove());canvas=document.createElement('canvas');canvas.className='moba-lite-canvas';canvas.setAttribute('aria-label','Canvas2D 推塔战场');canvas.style.cssText='display:block;width:100%;height:100%;touch-action:none;outline:none';root.append(canvas);ctx=canvas.getContext('2d',{alpha:false});
    root.dataset.mobaRenderer='canvas2d';
    renderScene=createIsoScene(Number(typeof level==='object'?level.level:level)||1,!!remote);
    if(remote){
      remote.selfServerAt=remote.self?.serverNow??-Infinity;
      remote.team=remote.field?.self?.team||remote.self?.team||remote.team;
      if(remote.map?.structures)remote.map={...remote.map,structures:remote.map.structures.map(t=>({...t}))};
    }
    observer=new ResizeObserver(resize);observer.observe(root);audio=createBattleAudio(window);audio.start();hud=mountBattleHUD({remote,audio,command,drawHUD:updateHud,reduced:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches});updateHud();
    canvas.tabIndex=0;canvas.addEventListener('keydown',e=>{if(['q','w','r','b'].includes(e.key.toLowerCase())){const msg=command(e.key.toLowerCase());if(msg)window.toast?.(msg,1100);}});
    if(!remote)for(const tower of sim.state.towers)tower.x=tower.side==='blue'?-4:4;
    if(remote?.world?.buildings)applySiegeSnapshot(sim.state,remote.world,remote.self,remote.team);if(remote?.field)syncField(remote.field);
    resize();raf=requestAnimationFrame(tick);
  }
  function resize(){if(!canvas||!root)return;const ratio=Math.min(window.devicePixelRatio||1,1.25),w=root.clientWidth||960,h=root.clientHeight||540;canvas.width=Math.min(1440,Math.round(w*ratio));canvas.height=Math.min(900,Math.round(h*ratio));ctx=canvas.getContext('2d',{alpha:false});draw(0);}
  function combatEvent(event,time){
    if(['strike','tower','bolt','heal','ultimate','skillHit'].includes(event.type)){const source=event.source??event.from?.id;if(source!=null)attacks.set(String(source),time);}
    if(event.target!=null&&event.type!=='destroy')hits.set(String(event.target),time);
    if(event.type==='destroy'&&['unit','hero'].includes(event.kind))effects.push({type:'death',side:event.victimSide||(event.side==='blue'?'red':'blue'),x:event.to?.x??event.x??0,z:event.to?.z??event.z??sim.state.heroZ,age:0,life:.56,heavy:false});
  }
  function sampleMotion(time,shownFrame){
    const positions=new Map(),put=(id,x,z)=>{if(id==null)return;id=String(id);const before=motion.get(id),dt=before?Math.max(.001,time-before.time):.05,speed=before?Math.hypot(x-before.x,z-before.z)/dt:0;positions.set(id,Math.min(1,speed/2.8));motion.set(id,{x,z,time});};
    if(remote){const shown=shownFrame||{self:null,entities:[]};put(shown.self?.id,shown.self?.x??-1,shown.self?.z??sim.state.heroZ);for(const entity of shown.entities)put(entity.id,entity.x,entity.z);}
    else{put('hero',-1,sim.state.heroZ);put('foe',2,sim.state.foeZ);for(const unit of sim.state.units)put(unit.id,unit.x,unit.z);}
    for(const id of motion.keys())if(!positions.has(id))motion.delete(id);
    return positions;
  }
  function draw(){
    if(!ctx||!sim)return;
    const drawStart=performance.now();
    const {width:w,height:h}=canvas;
    effects=effects.filter(e=>e.age<e.life);
    const time=remote?performance.now()/1000:sim.state.time;
    const shown=remote?sampleRemoteField():null;
    for(const [id,at]of attacks)if(time-at>.6)attacks.delete(id);
    for(const [id,at]of hits)if(time-at>.48)hits.delete(id);
    renderScene(ctx,sim.state,remote,shown,callbacks.playerName,effects,{time,attacks,hits,positions:sampleMotion(time,shown)});
    paintHud(sim.state,w,h,Math.min(w/960,h/540));
    lastDrawCpu=performance.now()-drawStart;
  }
  function paintHud(s,w,h,r){
    const remoteTeam=remote?.team||'blue';
    const leftPct=remote?clamp((s.myCorePct??Math.round(s.blueCore.hp/s.blueCore.maxHP*100))/100,0,1):clamp(s.blueCore.hp/s.blueCore.maxHP,0,1);
    const rightPct=remote?clamp((s.enemyCorePct??Math.round(s.redCore.hp/s.redCore.maxHP*100))/100,0,1):clamp(s.redCore.hp/s.redCore.maxHP,0,1);
    const leftName=remote?.team==='red'?'赤砂之城':'晨光之城',rightName=remote?.team==='red'?'晨光之城':'赤砂之城';
    const side=(x,name,pct,isBlue)=>{
      const width=350*r,y=16*r,height=78*r;
      const rounded=(x0,y0,bw,bh,rad)=>{ctx.beginPath();ctx.moveTo(x0+rad,y0);ctx.arcTo(x0+bw,y0,x0+bw,y0+bh,rad);ctx.arcTo(x0+bw,y0+bh,x0,y0+bh,rad);ctx.arcTo(x0,y0+bh,x0,y0,rad);ctx.arcTo(x0,y0,x0+bw,y0,rad);ctx.closePath();};
      ctx.save();ctx.shadowColor='#091a2b66';ctx.shadowBlur=10*r;ctx.shadowOffsetY=3*r;rounded(x,y,width,height,13*r);ctx.fillStyle=isBlue?'#f5fcf3':'#fff6ef';ctx.fill();ctx.shadowColor='transparent';ctx.lineWidth=2*r;ctx.strokeStyle=isBlue?'#8ba987':'#c58b7d';ctx.stroke();ctx.restore();
      ctx.fillStyle=isBlue?'#507552':'#a9544d';ctx.beginPath();ctx.arc(x+24*r,y+25*r,8*r,0,Math.PI*2);ctx.fill();ctx.fillStyle=isBlue?'#e6d28f':'#f1d09a';ctx.beginPath();ctx.arc(x+24*r,y+25*r,3*r,0,Math.PI*2);ctx.fill();
      ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle=isBlue?'#294a39':'#754139';ctx.font=`800 ${17*r}px "Microsoft YaHei",sans-serif`;ctx.fillText(name,x+41*r,y+26*r,215*r);
      ctx.textAlign='right';ctx.fillStyle=isBlue?'#466e4c':'#a45c50';ctx.font=`800 ${17*r}px Consolas,monospace`;ctx.fillText(Math.round(pct*100)+'%',x+width-16*r,y+26*r,68*r);
      const bx=x+15*r,by=y+49*r,bw=width-30*r,bh=15*r;rounded(bx,by,bw,bh,9*r);ctx.fillStyle=isBlue?'#d8e5ce':'#ecd2c7';ctx.fill();ctx.strokeStyle=isBlue?'#a6bb96':'#d3a69a';ctx.lineWidth=1*r;ctx.stroke();
      const fw=Math.max(0,(bw-4*r)*clamp(pct,0,1));if(fw>1){rounded(bx+2*r,by+2*r,fw,Math.max(2,bh-4*r),7*r);const grad=ctx.createLinearGradient(0,by,0,by+bh);grad.addColorStop(0,isBlue?'#92c17a':'#e89475');grad.addColorStop(.55,isBlue?'#638f57':'#ca6a59');grad.addColorStop(1,isBlue?'#456f45':'#a84d49');ctx.fillStyle=grad;ctx.fill();ctx.fillStyle='#ffffff5a';rounded(bx+4*r,by+3*r,Math.max(0,fw-4*r),Math.max(1,bh*.25),4*r);ctx.fill();}
    };
    side(18*r,leftName,leftPct,true);side(w-368*r,rightName,rightPct,false);
    const remaining=getState().remaining;ctx.textAlign='center';ctx.fillStyle='#fff';ctx.font=`800 ${19*r}px system-ui`;ctx.fillText(remote?'联机战场':`第 ${Math.max(1,s.wave)} 波兵线`,w/2,34*r);ctx.font=`600 ${13*r}px Consolas,monospace`;ctx.fillText(String(Math.floor(remaining/60)).padStart(2,'0')+':'+String(Math.floor(remaining%60)).padStart(2,'0'),w/2,57*r);ctx.textAlign='left';
    if(s.hp<=0){ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 18px system-ui';ctx.fillText('复活倒计时 '+Math.ceil(s.respawn)+' 秒',w/2,h-25);ctx.textAlign='left';}
    if(s.ended){ctx.fillStyle='rgba(6,13,19,.7)';ctx.fillRect(0,0,w,h);ctx.textAlign='center';ctx.fillStyle='#fff';ctx.font=`800 ${38*r}px system-ui`;ctx.fillText(s.win===null?'时间到':s.win?'胜利！':'战败',w/2,h/2);ctx.textAlign='left';}
  }
  function tick(ts){const tickStart=performance.now();raf=requestAnimationFrame(tick);const elapsed=last?clamp((ts-last)/1000,0,.25):.016;last=ts;if(!remote&&!sim.state.paused&&!sim.state.ended){accumulator+=elapsed;while(accumulator>=1/60){sim.step(1/60);accumulator-=1/60;}}for(const e of effects)e.age+=elapsed;processEvents();if(!sim)return;if(ts-lastPaint>=1000/30){draw(ts);updateHud();lastDrawFrame=lastPaint?ts-lastPaint:1000/30;drawSamples.push(lastDrawFrame);if(drawSamples.length>180)drawSamples.shift();lastPaint=ts;}cpuSamples.push(performance.now()-tickStart);frameSamples.push(elapsed*1000);if(cpuSamples.length>180)cpuSamples.shift();if(frameSamples.length>180)frameSamples.shift();}
  function processEvents(){if(!sim)return;for(const e of sim.drainEvents()){if(e.type==='end')continue;combatEvent(e,sim.state.time);const sound={strike:'strike',tower:'tower',bolt:'bolt',skillHit:'impact',heal:'heal',ultimate:'ultimate',destroy:e.kind==='core'?'collapse':'break',gold:'coin',purchase:'purchase',level:'level',support:'heal'}[e.type];if(sound)audio?.play(sound,.78,0,e.side==='blue');if(['strike','bolt','heal','ultimate','destroy','doctrine'].includes(e.type)){const to=e.to||e;effects.push({x:to.x||0,z:to.z??sim.state.heroZ,age:0,life:e.type==='destroy'?.8:.42,radius:e.type==='ultimate'?15:4,color:e.type==='heal'?'#5effbd':e.side==='red'?palette.red:palette.blue});if(effects.length>90)effects.shift();}}if(!remote&&sim.state.ended)finishBattle(sim.state.win);}
  function start(){if(!remote)sim?.start();last=0;accumulator=0;}
  function hit(acc,wordEnd){if(!remote)sim?.hit(acc,wordEnd);}
  function chooseSupport(key){return !remote&&sim?.chooseSupport(key);}
  function command(key){if(!sim)return '当前没有战斗';if(key==='b'){audio?.play('shop',.9,0,true);callbacks.onShop?.();return '打开商店';}if(remote){if(['q','w','r'].includes(key)||Object.hasOwn(ITEMS,key)){window.siegeSkill?.(key);return '';}return '请选择技能或商店装备';}return sim.command(key);}
  function pause(value){if(!remote)sim?.pause(value);last=0;accumulator=0;}
  function finishBattle(win,notify=true){if(!sim||ended)return;ended=true;if(sim){sim.state.ended=true;sim.state.win=win;}if(window.isSoundEnabled?.()!==false)window.playTone?.(win===null?'finish':win?'victory':'defeat');if(notify)callbacks.onEnd?.(win);}
  function getState(){const s=sim?.snapshot();if(!s)return null;if(remote){s.levelName='推塔对战 · 联机';s.remaining=Math.max(0,Math.ceil((remote.world?.durationMs??s.duration*1000)/1000-s.time));const elapsed=Math.max(0,(performance.now()-(remote.selfAt||performance.now()))/1000);s.cd=Object.fromEntries(Object.entries(remote.self?.cd||{q:0,w:0,r:0}).map(([key,time])=>[key,Math.max(0,time-elapsed)]));if(remote.field?.cores){const own=remote.team,enemy=own==='blue'?'red':'blue';s.myCorePct=Math.round(remote.field.cores[own]/9);s.enemyCorePct=Math.round(remote.field.cores[enemy]/9);}}return s;}
  function syncSelf(me,at){if(at<remote.selfServerAt)return;remote.self=me;remote.selfAt=performance.now();remote.selfServerAt=at;const s=sim.state;s.hp=me.hp??s.hp;s.maxHP=me.maxHP??s.maxHP;s.energy=me.energy??0;s.gold=me.gold??0;s.typed=me.chars??0;s.items={sword:false,boots:false,shield:false,...me.items};s.heroLevel=me.level??1;}
  function syncField(field){if(!remote||!field?.self||ended)return;const {at,self}=field;if(!Number.isFinite(at)||(remote.field&&at<remote.field.at))return;playback.push(at,performance.now());remote.field=field;remote.team=self.team;if(field.map)remote.map={...remote.map,...field.map};syncSelf(self,self.serverNow??at);const s=sim.state;s.heroX=self.x;s.heroZ=self.z;s.time=Math.max(0,(at-(remote.world?.startAt??at))/1000);s.paused=at<(remote.world?.startAt??at);s.respawn=Math.max(0,((self.respawnAt||0)-at)/1000);
    const own=String(self.id),visibleIds=new Set([own]);
    const hero=remote.tracks.get(own)||{track:[]};
    recordPose(hero.track,at,self.x,self.z,self.yaw||0,hero.dead&&self.hp>0);
    hero.dead=self.hp<=0;
    remote.tracks.set(own,hero);
    for(const [id,side,x,z,hp,maxHP,yaw,type,,,name] of field.entities||[]){
      const key=String(id);
      if(key===own||hp<=0)continue;
      visibleIds.add(key);
      const entry=remote.tracks.get(key)||{track:[]};
      Object.assign(entry,{hp,maxHP,side:side===0?'blue':'red',kind:type===1?'unit':'hero',name});
      recordPose(entry.track,at,x,z,yaw||0);
      remote.tracks.set(key,entry);
    }
    for(const key of remote.tracks.keys())if(!visibleIds.has(key))remote.tracks.delete(key);
    remote.map??={};
    if(field.map?.structures)remote.map.structures=field.map.structures.map(t=>({...t}));
    const buildings=remote.map.structures??=[];
    buildings.forEach((t,i)=>{t.hp=field.buildingHP?.[i]??t.hp;});
    for(const [id,side,x,z,hp,maxHP,kind] of field.structures||[]){
      const t=buildings.find(o=>o.id===id);
      const data={id,x,z,hp,maxHP,kind,side:side===0?'blue':'red'};
      if(t)Object.assign(t,data);else buildings.push(data);
    }
    if(field.cores){s.blueCore.hp=field.cores.blue;s.redCore.hp=field.cores.red;s.blueCore.maxHP=s.redCore.maxHP=900;}
    for(const e of field.events||[]){const key=e.id??`${at}:${e.type}:${e.source}`;if(at-e.at>850||seenEvents.has(key))continue;seenEvents.add(key);combatEvent(e,performance.now()/1000);const sound={strike:'strike',tower:'tower',bolt:'bolt',skillHit:'impact',heal:'heal',ultimate:'ultimate',destroy:e.kind==='core'?'collapse':'break',gold:'coin',purchase:'purchase',level:'level'}[e.type];if(sound)audio?.play(sound,.78,0,e.side===self.team);effects.push({x:e.x??e.to?.x??0,z:e.z??e.to?.z??self.z,age:0,life:.5,radius:e.type==='ultimate'?15:4,color:e.side===1?palette.red:palette.blue});}while(seenEvents.size>512)seenEvents.delete(seenEvents.values().next().value);if(effects.length>90)effects.splice(0,effects.length-90);
  }
  function sampleRemoteField(){const at=playback.time(performance.now()),pose={};let self=null;const entities=[];for(const [id,entry]of remote.tracks){const value=samplePose(entry.track,at,pose);if(!value)continue;const p={id,x:value.x,z:value.z};if(id===String(remote.self?.id)){self=p;continue;}entities.push({...p,name:entry.name,kind:entry.kind,side:entry.side,hp:entry.hp,maxHP:entry.maxHP});}if(!self&&remote.self)self={id:remote.self.id,x:remote.self.x,z:remote.self.z};return {self,entities};}
  function syncRemote(world,self){if(!remote||!world||ended)return;if(!remote.world||world.serverNow>=remote.world.serverNow)remote.world=world;if(self&&self.serverNow>=remote.selfServerAt)syncSelf(self,self.serverNow);if(!remote.field&&remote.world?.buildings)applySiegeSnapshot(sim.state,remote.world,remote.self,remote.team||'blue');}
  function stop(){hud?.dispose();hud=null;if(raf)cancelAnimationFrame(raf);raf=0;observer?.disconnect();observer=null;audio?.stop();audio=null;renderScene=null;canvas?.remove();canvas=null;ctx=null;sim=null;remote=null;playback=null;effects.length=0;seenEvents.clear();attacks.clear();hits.clear();motion.clear();ended=false;}
  function updateHud(){if(sim)hud?.paint(getState());}
  function stats(){
    if(!canvas)return null;
    const cpu=[...cpuSamples].sort((a,b)=>a-b),frame=[...frameSamples].sort((a,b)=>a-b),w=canvas.width,h=canvas.height;
    const draws=[...drawSamples].sort((a,b)=>a-b),percentile=(values,p)=>values.length?values[Math.max(0,Math.ceil(values.length*p)-1)]:0;
    return {mode:remote?'online':'solo',quality:'low-2d',renderer:'Canvas2D',width:w,height:h,pixelRatio:canvas.clientWidth?w/canvas.clientWidth:null,canvasMB:+(w*h*4/1048576).toFixed(2),rafFps:frame.length?+(1000/(frame.reduce((a,b)=>a+b,0)/frame.length)).toFixed(1):0,drawFps:draws.length?+(1000/(draws.reduce((a,b)=>a+b,0)/draws.length)).toFixed(1):0,cpuTickMs:{avg:+(cpu.reduce((a,b)=>a+b,0)/Math.max(1,cpu.length)).toFixed(2),p95:+percentile(cpu,.95).toFixed(2),max:+(cpu.at(-1)||0).toFixed(2)},lastCanvasDrawMs:+lastDrawCpu.toFixed(2),drawCallsEstimate:getIsoSceneStats().visibleEntities,terrain:getIsoSceneStats()};
  }
  return {init,start,hit,chooseSupport,ITEMS,MISSIONS,lessonEnds,command,pause,stop,syncRemote,syncField,getState,stats,LEVELS,finishBattle,getCharacterRig:()=>null,setAppearance:()=>false,equip:()=>false};
})();
export {MobaArena};


