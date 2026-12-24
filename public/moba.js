import * as THREE from 'three';
import { mountBattleHUD } from './battle-hud.mjs';
import { ITEMS } from './battle-rules.mjs';
import {buildDaylightWorld,makeCitadel,makeWatchtower,makeKnight,animateBattleUnit,disposeArt,PALETTE,getHumanoidRig,setHumanoidAppearance,equipHumanoidSlot} from './battle-art.js';
import {createBattle,LEVELS,MISSIONS,lessonEnds,SKILLS,MAP_COORDS,applySiegeSnapshot,createFieldPlayback,recordPose,samplePose} from './battle-simulation.mjs';

import {createWorldBars,createBattleEffects} from './battle-effects.mjs';
import {createBattleAudio} from './battle-audio.mjs';
import {buildGrove,groveHeight} from './battle-grove.mjs';

const MobaArena=(()=>{
  let root,renderer,scene,camera,simulation,environment,raf=0,last=0,observer,onShop,onEnd,endedSent=false;
  let lastShadow=-Infinity,viewportHeight=600,zoomLabel,cpuSamples=[],frameSamples=[];
  const barModels=[];
  let cameraMode='follow',cameraZoom=1.25,cameraControls,cameraYaw,cameraPitch,drag=null,lastFightEvent=0;
  let hero,foe,status,nextHUD=0,remote=null,playback,worldBars,fx,vignette,hurt=0,reduced=false,hud;
  const desired=new THREE.Vector3(),cameraTarget=new THREE.Vector3(),pose={};
  const attacks=new Map(),seenEvents=new Set(),skillSlots=new Map(),towerMeshes=new Map(),units=new Map();
  const audio=createBattleAudio(window);
  // Match the arched bridge rather than stepping the model up at the bank.
  function groundHeight(z){
    if(!remote)return groveHeight(simulation.state.level,z);
    const localZ=z/(environment.world?.scale.z||1);
    return 1.8+(Math.abs(localZ)<9?1.18*Math.cos(localZ*Math.PI/18):0);
  }
  function spatialSound(kind,x,z,local=false){
    const dx=x-hero.position.x,dz=z-hero.position.z,distance=Math.hypot(dx,dz);
    const volume=local?1:Math.max(cameraMode==='map'?.22:0,Math.max(0,1-distance/48)**2);
    const pan=(dx*camera.matrixWorld.elements[0]+dz*camera.matrixWorld.elements[2])/20;
    audio.play(kind,volume,pan,local);
  }
  function releaseUnit(model){const rig=getHumanoidRig(model);if(rig){for(const meshes of Object.values(rig.slots))for(const mesh of meshes)mesh.geometry.dispose();rig.skeleton.dispose();}scene.remove(model);}
  function settle(win,notify=true){if(endedSent)return;endedSent=true;simulation.state.ended=true;simulation.state.win=win;if(window.isSoundEnabled?.()!==false)window.playTone?.(win===null?'finish':win?'victory':'defeat');drawHUD();if(notify)onEnd?.(win);}
  let fitExtent=82, mapZoom=1;
  function ensureBattleStyles(){if(document.querySelector('link[href$="tower-upgrade.css"]'))return;const link=document.createElement('link');link.id='tower-upgrade-style';link.rel='stylesheet';link.href=new URL('./tower-upgrade.css',import.meta.url);document.head.append(link);}
  function init(container,level,callbacks){
    ensureBattleStyles();
    stop();root=container;onShop=callbacks.onShop;onEnd=callbacks.onEnd;endedSent=false;last=0;nextHUD=0;
    if(scene){scene.traverse(node=>{node.userData.fadeMaterial?.dispose();if(node.userData.clearMaterial)node.material=node.userData.clearMaterial;});disposeArt(scene);}
    delete root.dataset.armyCount;towerMeshes.clear();units.clear();attacks.clear();seenEvents.clear();skillSlots.clear();
    hurt=0;drag=null;reduced=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Only solo play uses the lesson objectives and reinforcements.
    const localOptions=typeof level==='object'?level:{level};
    simulation=createBattle(callbacks.remote?1:localOptions);
    remote=callbacks.remote?{...callbacks.remote}:null;
    playback=createFieldPlayback();
    if(remote){remote.selfAt=performance.now();remote.selfServerAt=remote.self?.serverNow??0;}
    scene=new THREE.Scene();
    // Solo chapters use the authored grove diorama: a readable bridge lane,
    // seasonal silhouettes and instanced scenery. Online rooms retain the
    // wide battlefield because their authoritative formation is larger.
    environment=remote?buildDaylightWorld(scene,{army:true}):buildGrove(scene,Number(localOptions.level)||1,reduced,true);
    const halfLength=remote?.field?.map?.halfLength||remote?.map?.halfLength;
    if(halfLength&&environment.world)environment.world.scale.z=halfLength/87;
    // Only freeze scenery, never hero rigs, destructible towers or particles.
    environment.world.traverse(node=>{
      if(node.isMesh){node.updateMatrix();node.matrixAutoUpdate=false;}
    });
    lastShadow=-Infinity;
    if(!renderer){
      renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
      renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();pause(true);window.toast?.('画面已暂停，请退出后重新开始。');});
    }
    camera=new THREE.PerspectiveCamera(52,1,.1,1800);camera.position.set(-38,52,-48);camera.lookAt(0,1.5,0);
    root.querySelectorAll('canvas,.daylight-battle-ui,.battle-vignette,.camera-controls').forEach(el=>el.remove());root.append(renderer.domElement);
    delete root.dataset.cameraMode;cameraMode='follow';cameraZoom=1.25;mapZoom=1;cameraYaw=remote?(remote.team==='red'?Math.PI+1.03:-1.03):1.15;cameraPitch=.78;
    cameraControls=document.createElement('div');cameraControls.className='camera-controls';cameraControls.setAttribute('aria-label','战场视角');cameraControls.innerHTML='<button data-camera="follow">跟随英雄</button><button data-camera="map">全局</button><button data-camera="reset">归位</button><button data-camera="minus" aria-label="缩小战场">−</button><span id="camera-zoom"></span><button data-camera="plus" aria-label="放大战场">＋</button>';
    const zoom=amount=>{if(cameraMode==='map')mapZoom=Math.max(.42,Math.min(2.6,mapZoom+amount));else cameraZoom=Math.max(.7,Math.min(2.6,cameraZoom+amount));resize();};
    cameraControls.addEventListener('click',e=>{const action=e.target.closest('[data-camera]')?.dataset.camera;if(!action)return;if(action==='follow'||action==='map'){cameraMode=action;if(action==='map')mapZoom=1;resize();}else if(action==='reset'){cameraYaw=remote?(remote.team==='red'?Math.PI+1.03:-1.03):1.15;cameraPitch=.78;cameraMode=remote?'follow':'map';mapZoom=1;cameraZoom=1.25;resize();}else zoom(action==='plus'?.18:-.18);});
    zoomLabel=cameraControls.querySelector("#camera-zoom");
    if(remote)root.append(cameraControls);
    cameraControls.addEventListener('click',()=>document.getElementById('r-input')?.focus({preventScroll:true}));
    if(remote){setupOrbit();renderer.domElement.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?.12:-.12);};}
    hero=makeKnight(PALETTE[remote?.team||'blue'],true);
    hero.userData.playerName=remote?null:callbacks.playerName;
    hero.position.set(remote?.self?.x??-1,1.8,remote?.self?.z??MAP_COORDS.heroSpawn);scene.add(hero);
    foe=null;
    if(!remote){
      foe=makeKnight(PALETTE.red,true);foe.rotation.y=Math.PI;scene.add(foe);
      foe.userData.playerName='敌方骑士';
      for(const t of simulation.state.towers)t.x=t.side==='blue'?-4:4;
    }
    for(const t of remote?(remote.map?.structures||[]):soloStructures())structure(t);
    worldBars=createWorldBars(scene,remote?.team);fx=createBattleEffects(scene,spatialSound,reduced,groundHeight);
    vignette=document.createElement('div');vignette.className='battle-vignette';vignette.setAttribute('aria-hidden','true');root.append(vignette);
    status=document.createElement('div');status.className='daylight-battle-ui';status.innerHTML=[
      '<div class="daylight-scoreboard"><div class="camp blue"><span class="camp-sigil">✦</span><div><small>晨光之城</small><strong id="m-mycore-label">100%</strong><i><b id="m-mycore-fill"></b></i></div></div><div class="battle-chapter"><b>日光群岛</b><small id="daylight-wave">第 1 波兵线</small></div><div class="camp red"><div><small>赤砂之城</small><strong id="m-enemycore-label">100%</strong><i><b id="m-enemycore-fill"></b></i></div><span class="camp-sigil">✦</span></div></div>',
      '<div class="siege-objectives" aria-label="进攻目标"><span data-objective="r0"><i>Ⅰ</i>前哨塔</span><em>···</em><span data-objective="r1"><i>Ⅱ</i>守卫塔</span><em>···</em><span data-objective="rc"><i>◆</i>核心</span></div>',
      '<div class="daylight-map-caption"><b>翡翠渡口</b><small>自动推进与战斗 · 打字积累技能能量</small></div>',
      '<div class="respawn-note hidden" id="daylight-respawn"></div>'
    ].join('');root.append(status);
    audio.start();hud=mountBattleHUD({remote,audio,command,drawHUD,reduced,skillSlots});
    if(remote?.world)applySiegeSnapshot(simulation.state,remote.world,remote.self,remote.team);
    if(remote?.field)syncField(remote.field);
    observer?.disconnect();observer=new ResizeObserver(resize);observer.observe(root);
    cpuSamples=[];frameSamples=[];lastShadow=-Infinity;
    updateView(.016);fx.step(0);resize();drawHUD();raf=requestAnimationFrame(tick);
  }
  function resize(){
    if(!root||!renderer||!camera)return;const w=root.clientWidth||1000,h=root.clientHeight||600;const overview=!remote&&cameraMode==='map';
    if(overview&&!camera.isOrthographicCamera)camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,800);
    if(!overview&&!camera.isPerspectiveCamera)camera=new THREE.PerspectiveCamera(52,1,.1,1800);
    camera.aspect=w/h;
    if(overview){
      const half=Math.max(45,103/camera.aspect)/mapZoom;
      Object.assign(camera,{left:-half*camera.aspect,right:half*camera.aspect,top:half,bottom:-half});
      fitExtent=160;
    }else{const map=remote?.field?.map||{halfWidth:75,halfLength:100},bound=Math.hypot(map.halfWidth,map.halfLength),dist=bound/Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))*1.12/mapZoom;fitExtent=dist;}
    viewportHeight=h;camera.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true;renderer.setSize(w,h);updateCamera();camera.updateMatrixWorld();drawWorldBars(0);renderer.render(scene,camera);
  }
  function updateCamera(){
    if(!simulation||!camera)return;
    // The sampled hero pose is already smoothed. Moving the eye and target
    // together keeps pitch, heading and framing invariant across packet arrivals.
    if(cameraMode==='follow'){
      const {x:px,z:pz}=hero.position,distance=32/cameraZoom;
      cameraTarget.set(px,groundHeight(pz)+2.4,pz);
      camera.position.set(-Math.sin(cameraYaw)*Math.cos(cameraPitch)*distance,Math.sin(cameraPitch)*distance,-Math.cos(cameraYaw)*Math.cos(cameraPitch)*distance).add(cameraTarget);
      camera.lookAt(cameraTarget);
      // Keep the followed character clear when a tall structure lies between the camera and the lane.
      const vx=camera.position.x-px,vz=camera.position.z-pz,denom=vx*vx+vz*vz||1;
      const clearSight=(model,radius)=>{
        if(!model)return;
        const dx=model.position.x-px,dz=model.position.z-pz,t=(dx*vx+dz*vz)/denom;
        const blocked=t>0&&t<1.15&&Math.hypot(dx-vx*t,dz-vz*t)<radius;
        if(!!model.userData.occluded===blocked)return;
        model.userData.occluded=blocked;
        model.traverse(node=>{
          if(!node.isMesh)return;
          if(!node.userData.clearMaterial){node.userData.clearMaterial=node.material;node.userData.fadeMaterial=node.material.clone();node.userData.fadeMaterial.transparent=true;node.userData.fadeMaterial.opacity=.12;node.userData.fadeMaterial.depthWrite=false;}
          node.material=blocked?node.userData.fadeMaterial:node.userData.clearMaterial;
        });
      };
      for(const model of towerMeshes.values())clearSight(model,model.userData.life.kind==='core'?10:3.6);
    }else{
      for(const model of towerMeshes.values())if(model.userData.occluded){
        model.userData.occluded=false;model.traverse(node=>{if(node.userData.clearMaterial)node.material=node.userData.clearMaterial;});
      }
      const pitch=Math.max(.65,cameraPitch);
      desired.set(-Math.sin(cameraYaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(cameraYaw)*Math.cos(pitch));
      cameraTarget.set(0,remote?0:simulation.state.level===3?13:9,0);
      camera.position.copy(desired).multiplyScalar(fitExtent).add(cameraTarget);camera.lookAt(cameraTarget);
    }
    if(root.dataset.cameraMode!==cameraMode){
      root.dataset.cameraMode=cameraMode;
      cameraControls.querySelectorAll('[data-camera="follow"],[data-camera="map"]').forEach(b=>b.classList.toggle('active',b.dataset.camera===cameraMode));
    }
    const zoom=zoomLabel,value=Math.round((cameraMode==='map'?mapZoom:cameraZoom)*100)+'%';
    if(zoom.textContent!==value)zoom.textContent=value;
  }
  function damageFeedback(loss,maxHP){
    if(!(loss>0))return;
    hurt=Math.min(1,Math.max(hurt*.68,.27)+loss/Math.max(1,maxHP)*2.1);
    hero.userData.recoil=.16;audio.play('hurt',.88,0,true);
  }
  function consumeEvent(event){
    if(event.type==='gold'){
      fx.emit({...event,x:hero.position.x,z:hero.position.z,y:hero.position.y+7.4},true);
      return;
    }
    if(event.type==='support'){audio.play('level',.9,0,true);return;}
    if(event.type==='level'||event.type==='purchase'){audio.play(event.type,.92,0,true);return;}
    const id=String(event.source),own=remote?String(remote.self?.id):'hero';
    const local=id===own,kind=event.type;
    if(!remote&&event.target==='hero')damageFeedback(event.amount,simulation.state.maxHP);
    if(['strike','bolt','heal','ultimate'].includes(kind)&&event.source!=null){
      attacks.set(id,remote?performance.now()/1000:simulation.state.time);
    }
    const key={bolt:'q',heal:'w',ultimate:'r'}[kind];
    if(key&&local){const slot=skillSlots.get(key);if(slot){slot.classList.remove('skill-cast');void slot.offsetWidth;slot.classList.add('skill-cast');}}
    if(remote&&kind==='destroy'&&!event.victimSide)event={...event,victimSide:event.side==='blue'?'red':'blue'};
    const from=event.from||event,to=event.to||event;
    const near=p=>Math.hypot((p.x??0)-hero.position.x,p.z-hero.position.z)<75;
    if(local||cameraMode==='map'||near(from)||near(to))fx.emit(event,local);
  }
  function processEvents(){
    for(const event of simulation.drainEvents()){
      consumeEvent(event);
      if(event.type==='level')window.toast?.('英雄升级',1200);
    }
    if(!remote&&simulation.state.ended)settle(simulation.state.win);
  }
  function animateUnit(model,time,id,locomotion){
    const elapsed=time-(attacks.get(String(id))??-10);if(elapsed>.47)attacks.delete(String(id));
    if(model.userData.stepSeed===undefined)model.userData.stepSeed=Array.from(id).reduce((n,c)=>(n*31+c.charCodeAt(0))%997,0)/997;
    animateBattleUnit(model,{time,locomotion,attack:elapsed<.47?Math.max(.01,elapsed/.47):0,seed:model.userData.stepSeed});
  }
  function life(model,side,kind,hp,maxHP){
    const data=model.userData,prev=data.life;
    if(prev&&hp<prev.hp)data.recoil=.16;
    if(!prev)data.life={side,kind,hp,maxHP};
    else {prev.hp=hp;prev.maxHP=maxHP;if(hp<=0)prev.shown=undefined;}
    model.visible=hp>0;
  }
  function soloStructures(){const s=simulation.state;return [...s.towers,s.blueCore,s.redCore];}
  function structure(t){
    let model=towerMeshes.get(t.id);
    if(!model){
      model=t.kind==='core'?makeCitadel(PALETTE[t.side]):makeWatchtower(PALETTE[t.side]);
      if(t.kind==='core'&&t.side==='blue')model.rotation.y=Math.PI;
      scene.add(model);towerMeshes.set(t.id,model);
    }
    model.position.set(t.x,remote?1.6:groundHeight(t.z)-.15,t.z);life(model,t.side,t.kind,t.hp,t.maxHP);
    return model;
  }
  function fighter(id,side,kind){
    let model=units.get(id);
    if(!model){
      model=makeKnight(PALETTE[side],kind==='hero');
      model.scale.setScalar(kind==='unit'?(remote ? .62 : .76):.92);
      if(side==='red')model.rotation.y=Math.PI;
      scene.add(model);units.set(id,model);
    }
    return model;
  }
  function prune(seen){
    for(const [id,model] of units)if(!seen.has(id)){releaseUnit(model);units.delete(id);attacks.delete(id);}
  }
  function updateView(dt){
    const s=simulation.state,now=performance.now(),time=remote?now/1000:s.time,at=playback.time(now);
    function move(model,id,x,z){
      const data=model.userData;
      if(data.track){
        samplePose(data.track,at,pose);x=pose.x;z=pose.z;model.rotation.y=pose.yaw;
      }
      const speed=dt?Math.hypot(x-model.position.x,z-model.position.z)/dt:0;
      model.position.set(x,groundHeight(z),z);
      animateUnit(model,time,id,Math.min(1,speed/2.4));
      if(data.recoil>0&&!reduced){
        data.recoil=Math.max(0,data.recoil-dt);
        const body=data.rig?.body;
        if(body)body.rotation.x=-.2*Math.sin(Math.PI*data.recoil/.16);
      }
    }
    if(remote){
      if(!remote.field||!hero.userData.track)return;
      move(hero,String(remote.field.self.id));
      for(const [id,model] of units)move(model,id);
    }else{
      const scale=cameraMode==='map'?1.5:1;
      hero.scale.setScalar(scale);foe.scale.setScalar(scale);
      life(hero,'blue','hero',s.hp,s.maxHP);
      hero.visible=s.hp>0;move(hero,'hero',-1,s.heroZ);
      life(foe,'red','hero',s.foeHP,s.enemyMaxHP);move(foe,'foe',2,s.foeZ);
      for(const t of soloStructures())structure(t);
      const seen=new Set();
      for(const u of s.units){
        const id=String(u.id),model=fighter(id,u.side,'unit');seen.add(id);
        const roleScale=u.role==='heavy'?1.05:u.role==='ranged'?.71:u.typed?.89:.76;
        model.scale.setScalar(roleScale*(cameraMode==='map'?1.33:1));
        life(model,u.side,'unit',u.hp,u.maxHP);
        // Steer around friendly towers rather than crossing their bases.
        let laneX=u.x;
        for(const t of s.towers)if(t.hp>0&&Math.abs(t.z-u.z)<10){
          const side=Math.sign(t.x),weight=.5+.5*Math.cos((t.z-u.z)*Math.PI/10);
          laneX-=side*Math.max(0,laneX*side+.5)*weight;
        }
        move(model,id,laneX,u.z);
      }
      prune(seen);
    }
    for(const model of towerMeshes.values()){
      if(!model.visible)continue;
      const data=model.userData,{crystal,ring}=data;
      if(crystal){crystal.rotation.y=time*.4;crystal.position.y=(ring?14.7:9.8)+Math.sin(time*1.4)*.18;}
      if(ring)ring.rotation.z=time*.14;
      if(data.recoil>0&&!reduced){data.recoil=Math.max(0,data.recoil-dt);model.rotation.z=.022*Math.sin(data.recoil*39);}
    }
    for(const [id,start]of attacks)if(time-start>.47)attacks.delete(id);
  }
  function drawWorldBars(dt){
    camera.updateMatrixWorld();
    barModels.length=0;barModels.push(hero);
    for(const model of units.values())barModels.push(model);
    for(const model of towerMeshes.values())barModels.push(model);
    if(foe)barModels.push(foe);
    worldBars.draw(camera,hero,barModels,dt,cameraMode==='follow',viewportHeight);
  }
  function drawHUD(){
    if(!simulation||!status)return;const s=getState();
    for(const [id,pct]of [['m-mycore-label',s.myCorePct],['m-enemycore-label',s.enemyCorePct]]){const el=document.getElementById(id);if(el)el.textContent=pct+'%';}
    for(const [id,pct]of [['m-mycore-fill',s.myCorePct],['m-enemycore-fill',s.enemyCorePct]]){const el=document.getElementById(id);if(el)el.style.width=pct+'%';}
    for(const el of status.querySelectorAll('[data-objective]')){const target=el.dataset.objective;const entity=target==='rc'?s.redCore:s.towers.find(t=>t.id===target);el.classList.toggle('done',entity.hp<=0);el.classList.toggle('current',simulation.front('red').id===target);}
    document.getElementById('daylight-wave').textContent=remote?'同场 '+((remote.world?.counts?.blue||0)+(remote.world?.counts?.red||0))+' 人 · '+(remote.field?.map?.lanes||1)+' 路战线':'第 '+Math.max(1,s.wave)+' 波兵线';
    if(s.goal){
      status.querySelector('.battle-chapter>b').textContent=s.words<s.goal?s.doctrineName+' · '+s.words+'/'+s.goal+' 词':'进攻'+s.targetName;
      const active=s.units.filter(u=>u.typed&&u.hp>0).length;
      status.querySelector('.daylight-map-caption small').textContent=
        (active===6?'满编，每词 +4 能量':'打词出兵 · 在场 '+active+'/6')+'　'+
        (s.words<s.goal?'再打 '+(s.goal-s.words)+' 词解锁英雄攻击核心':'进攻'+s.targetName)+'　'+(s.supportName||'满 3 词选奖励');
    }
    const note=document.getElementById('daylight-respawn');note.classList.toggle('hidden',!s.dead);if(s.dead)note.textContent='英雄将在 '+Math.ceil(s.respawn)+' 秒后归来';
    hud?.paint(s);
  }
  function tick(time){
    raf=requestAnimationFrame(tick);
    const cpuStart=performance.now();
    const dt=last?Math.min(.05,Math.max(0,(time-last)/1000)):.016;last=time;
    if(!remote&&simulation.state.paused&&!drag&&time-lastShadow<100)return;
    if(!remote)simulation.step(dt);
    processEvents();updateView(dt);updateCamera();environment.update(remote?time/1000:simulation.state.time);
    if(!simulation.state.paused)fx.step(dt);
    if(hurt>0){
      vignette.style.opacity=String(hurt*(reduced?.42:1));hurt*=Math.exp(-dt*6.8);
      if(hurt<.012){hurt=0;vignette.style.opacity='0';}
    }
    if(time>nextHUD){drawHUD();nextHUD=time+100;}
    if(time-lastShadow>=32){
      lastShadow=time;renderer.shadowMap.needsUpdate=true;
    }
    drawWorldBars(dt);renderer.render(scene,camera);
    cpuSamples.push(performance.now()-cpuStart);if(cpuSamples.length>180)cpuSamples.shift();
    frameSamples.push(dt*1000);if(frameSamples.length>180)frameSamples.shift();
  }
  function start(){if(!remote)simulation?.start();last=0;}
  function hit(acc,wordEnd){if(!remote)simulation?.hit(acc,wordEnd);}
  function chooseSupport(key){return !remote&&simulation?.chooseSupport(key);}
  function command(key){
    if(!simulation)return '当前没有战斗';
    if(key==='b'){
      if(simulation.state.paused||simulation.state.ended)return '战斗开始后可购买装备';
      onShop?.();return '打开商店';
    }
    if(remote){
      if(['q','w','r'].includes(key)||Object.hasOwn(ITEMS,key)){
        if(window.siegeSkill?.(key)===false)return '连接断开，请等待重新连接';
        return Object.hasOwn(ITEMS,key)?'正在购买，请等待确认':'';
      }
      return '请选择技能或商店装备';
    }
    const result=simulation.command(key);processEvents();drawHUD();return result;
  }
  function pause(value){if(!remote)simulation?.pause(value);if(value)audio.silence();last=0;}
  function stop(){
    if(raf)cancelAnimationFrame(raf);raf=0;observer?.disconnect();hud?.dispose();worldBars?.dispose?.();audio.stop();
    if(vignette)vignette.style.opacity='0';hurt=0;
  }
  function syncSelf(me,at){
    if(at<remote.selfServerAt)return;
    const s=simulation.state;
    if(remote.hasVitals)damageFeedback(s.hp-me.hp,me.maxHP);
    const earned=(me.goldEarned??0)-(remote.self?.goldEarned??me.goldEarned??0);
    if(earned>0)consumeEvent({type:'gold',amount:earned});
    if(remote.hasVitals&&Object.keys(me.items||{}).some(key=>me.items[key]&&!s.items[key]))audio.play('purchase',.92,0,true);
    remote.hasVitals=true;remote.self=me;remote.selfAt=performance.now();remote.selfServerAt=at;
    s.hp=me.hp;s.maxHP=me.maxHP;s.energy=me.energy??0;s.typed=me.chars??0;s.gold=me.gold??0;
    s.goldEarned=me.goldEarned??0;s.items={sword:false,boots:false,shield:false,...me.items};s.boots=!!s.items.boots;
    s.heroLevel=me.level??1;s.heroHealthKnown=true;s.respawn=Math.max(0,(me.respawnAt||0)-at)/1000;
    life(hero,me.team,'hero',me.hp,me.maxHP);
    hero.visible=me.hp>0;
  }
  function syncField(field){
    if(!remote||!simulation||!field?.self||endedSent)return;
    const {at,self:me}=field;
    if(!Number.isFinite(at)||(remote.field&&at<remote.field.at)||(remote.hasVitals&&remote.field===field))return;
    // A skill result can add events to the same server tick. Ingest those
    // without duplicating poses or restarting the interpolation clock.
    const fresh=playback.push(at,performance.now());
    remote.field=field;remote.team=me.team;
    hero.userData.playerName=me.name;
    if(field.map)remote.map={...remote.map,...field.map};
    const s=simulation.state,startAt=remote.world?.startAt??at;
    syncSelf(me,me.serverNow??at);
    s.heroZ=me.z;s.heroX=me.x;s.heroYaw=me.yaw;s.paused=at<startAt;
    s.time=Math.max(0,(at-startAt)/1000);s.ended=!!remote.world?.ended;
    if(fresh||!hero.userData.track){
      const data=hero.userData;
      recordPose(data.track??=[],at,me.x,me.z,me.yaw,data.wasDead&&me.hp>0);data.wasDead=me.hp<=0;
      const seen=new Set();
      for(const [id,side,x,z,hp,maxHP,yaw,type,,,name] of field.entities||[]){
        const key=String(id);if(key===String(me.id)||hp<=0)continue;
        const team=side===0?'blue':'red',kind=type===1?'unit':'hero',model=fighter(key,team,kind);
        if(kind==='hero')model.userData.playerName=name;
        seen.add(key);recordPose(model.userData.track??=[],at,x,z,yaw);life(model,team,kind,hp,maxHP);
      }
      prune(seen);
    }
    for(const event of field.events||[]){
      if(seenEvents.has(event.id))continue;
      seenEvents.add(event.id);
      if(at-event.at>850)continue;
      consumeEvent(event);
    }
    while(seenEvents.size>512)seenEvents.delete(seenEvents.values().next().value);
    // Large fights can overflow the server's short event window. The building
    // HP transition is still authoritative, even without a matching destroy.
    const destroyed=new Set((field.events||[]).filter(e=>e.type==='destroy').map(e=>e.target));
    function building(t){
      const old=towerMeshes.get(t.id)?.userData.life;
      if(old?.hp>0&&t.hp<=0&&!destroyed.has(t.id))consumeEvent({type:'destroy',...t,victimSide:t.side});
      structure(t);
    }
    if(field.buildingHP)remote.map?.structures?.forEach((t,i)=>building({...t,hp:field.buildingHP[i]??t.hp}));
    for(const [id,side,x,z,hp,maxHP,kind] of field.structures||[])building({id,side:side===0?'blue':'red',x,z,hp,maxHP,kind});
    drawHUD();
  }
  function syncRemote(world,self){
    if(!remote||!simulation||!world||endedSent)return;
    if(!remote.world||world.serverNow>=remote.world.serverNow)remote.world=world;
    const own=remote.team||'blue';
    if(self&&self!==remote.self&&self.serverNow>=remote.selfServerAt)syncSelf(self,self.serverNow);
    if(!remote.field)applySiegeSnapshot(simulation.state,remote.world,remote.self,own);
    // Summary/typing acks may contain newer vitals but never own transforms.
    const camps=status.querySelectorAll('.camp small');
    camps[0].textContent=own==='blue'?'晨光军团（我方）':'赤砂军团（我方）';
    camps[1].textContent=own==='blue'?'赤砂军团':'晨光军团';
    status.querySelector('.daylight-map-caption>small').textContent='方向键移动 · 自动攻击 · 正确打字得金币和能量';
    drawHUD();
  }
  function setupOrbit(){
    const canvas=renderer.domElement;canvas.title='拖动画面旋转，滚轮缩放';
    canvas.onpointerdown=event=>{if(event.button!==0&&event.button!==2)return;drag={id:event.pointerId,x:event.clientX,y:event.clientY};canvas.setPointerCapture(event.pointerId);canvas.classList.add('orbiting');};
    canvas.onpointermove=event=>{if(!drag||event.pointerId!==drag.id)return;cameraYaw-=(event.clientX-drag.x)*.006;cameraPitch=THREE.MathUtils.clamp(cameraPitch+(event.clientY-drag.y)*.004,.15,1.1);drag.x=event.clientX;drag.y=event.clientY;};
    const end=()=>{const pointer=drag?.id;drag=null;if(pointer!==undefined&&canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);canvas.classList.remove('orbiting');};
    canvas.onpointerup=()=>{end();document.getElementById('r-input')?.focus({preventScroll:true});};canvas.onpointercancel=end;canvas.onlostpointercapture=end;canvas.oncontextmenu=event=>event.preventDefault();
  }
  function getState(){const snapshot=simulation?.snapshot();if(snapshot&&remote){snapshot.levelName='推塔对战 · 联机';
    snapshot.duration=(remote.world?.durationMs??snapshot.duration*1000)/1000;
    snapshot.remaining=Math.max(0,Math.ceil(snapshot.duration-simulation.state.time));
    const elapsed=Math.max(0,(performance.now()-remote.selfAt)/1000);snapshot.respawn=Math.max(0,snapshot.respawn-elapsed);if(remote.field?.cores){const own=remote.team,enemy=own==='blue'?'red':'blue';snapshot.myCorePct=Math.round(remote.field.cores[own]/900*100);snapshot.enemyCorePct=Math.round(remote.field.cores[enemy]/900*100);}snapshot.cd=Object.fromEntries(Object.entries(remote.self?.cd||{q:0,w:0,r:0}).map(([key,time])=>[key,Math.max(0,time-elapsed)]));}return snapshot||null;}
  function stats(){
    if(!renderer||!scene)return null;
    const geometries=new Set(),textures=new Set();let meshes=0,instances=0;
    if(scene.background?.isTexture)textures.add(scene.background);
    scene.traverse(object=>{
      if(!object.isMesh)return;meshes++;if(object.isInstancedMesh)instances++;
      if(object.geometry)geometries.add(object.geometry);
      for(const material of [].concat(object.material||[]))if(material)for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
    });
    let geometryBytes=0,textureBytes=0;
    for(const geometry of geometries){for(const attribute of Object.values(geometry.attributes||{}))geometryBytes+=attribute.array?.byteLength||0;if(geometry.index)geometryBytes+=geometry.index.array.byteLength;}
    for(const texture of textures){const image=texture.image||texture.source?.data;const w=image?.width||0,h=image?.height||0;if(w&&h)textureBytes+=w*h*4;}
    const cpu=[...cpuSamples].sort((a,b)=>a-b),frame=[...frameSamples].sort((a,b)=>a-b);
    const percentile=(values,p)=>values.length?values[Math.max(0,Math.ceil(values.length*p)-1)]:0;
    return {mode:remote?'online':'solo',quality:'standard-3d',cameraMode,width:renderer.domElement.width,height:renderer.domElement.height,pixelRatio:renderer.getPixelRatio(),drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,meshes,instancedMeshes:instances,geometries:geometries.size,textures:textures.size,geometryMB:+(geometryBytes/1048576).toFixed(2),textureBaseMB:+(textureBytes/1048576).toFixed(2),rendererGeometries:renderer.info.memory.geometries,rendererTextures:renderer.info.memory.textures,shadowMap:renderer.shadowMap.enabled?1024:0,cpuFrameMs:{avg:+(cpu.reduce((a,b)=>a+b,0)/Math.max(1,cpu.length)).toFixed(2),p95:+percentile(cpu,.95).toFixed(2),max:+(cpu.at(-1)||0).toFixed(2)},rafIntervalMs:{avg:+(frame.reduce((a,b)=>a+b,0)/Math.max(1,frame.length)).toFixed(2),p95:+percentile(frame,.95).toFixed(2)}};
  }
  return {init,start,hit,chooseSupport,ITEMS,MISSIONS,lessonEnds,command,pause,stop,syncRemote,syncField,getState,stats,LEVELS,finishBattle:settle,getCharacterRig:()=>getHumanoidRig(hero),setAppearance:appearance=>setHumanoidAppearance(hero,appearance),equip:(slot,object)=>equipHumanoidSlot(hero,slot,object)};
})();
export {MobaArena};
