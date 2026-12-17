import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MobaArena } from '../public/moba-lite.js';
import { drawKnightPose } from '../public/moba-lite-scene.mjs';
import { createBattle, MAP_COORDS, applySiegeSnapshot } from '../public/battle-simulation.mjs';

const source=fs.readFileSync(new URL('../public/moba-lite.js',import.meta.url),'utf8');
assert(!source.includes("from 'three'"));
assert(!source.includes('WebGLRenderer'));
assert.match(source,/getContext\('2d'/);
assert.match(source,/ts-lastPaint>=1000\/30/);
assert.match(source,/Math\.min\(window\.devicePixelRatio\|\|1,1\.25\)/);
const original=fs.readFileSync(new URL('../public/moba.js',import.meta.url),'utf8');
assert.match(original,/export \{MobaArena\};/);
assert.doesNotMatch(original,/window\.MobaArena\s*=/);
assert.equal(typeof MobaArena.init,'function');
assert.equal(typeof MobaArena.syncField,'function');
assert.equal(typeof MobaArena.syncRemote,'function');
assert.deepEqual(Object.keys(MobaArena.ITEMS).length > 0,true);

const poseNoop=()=>{},gradient={addColorStop:poseNoop};
const poseContext=new Proxy({globalAlpha:1,createLinearGradient:()=>gradient,createRadialGradient:()=>gradient},
  {get:(target,key)=>target[key]??poseNoop});
const idlePose=drawKnightPose(poseContext,{x:100,y:100,size:61,side:'blue',time:.2});
const marchPose=drawKnightPose(poseContext,{x:100,y:100,size:61,side:'blue',time:.2,locomotion:1});
const swingPose=drawKnightPose(poseContext,{x:100,y:100,size:61,side:'blue',time:.2,attack:.5});
const hitPose=drawKnightPose(poseContext,{x:100,y:100,size:61,side:'red',time:.2,hit:.1});
const deathPose=drawKnightPose(poseContext,{x:100,y:100,size:61,side:'red',time:.2,dead:.25});
assert(Math.abs(marchPose.stride)>Math.abs(idlePose.stride));
assert(swingPose.attack>0&&Math.abs(hitPose.hit)>0&&deathPose.fall>0,'lite humanoids animate gait, full attack, damage recoil and death/fade poses');

const solo=createBattle(1);
solo.start();
assert.equal(solo.state.heroZ,MAP_COORDS.heroSpawn);
for(let i=0;i<20;i++)solo.step(.05);
solo.hit(100,false);
assert.equal(solo.state.typed,1);
solo.state.energy=100;
assert.equal(solo.command('q'),'继续随兵线推进，目标暂不在射程内');
solo.state.heroZ=20;
solo.state.units=[{id:'target',side:'red',x:0,z:24,hp:100,maxHP:100,kind:'unit',attackAt:0}];
assert.equal(solo.command('q'),'光矢命中');

const online=createBattle(1).state;
const world={serverNow:10000,startAt:1000,counts:{blue:3,red:2},totals:{blue:3,red:2},buildings:{blue:[72,72,180],red:[72,72,130]},ended:false};
applySiegeSnapshot(online,world,{id:'self',team:'blue',x:0,z:-50,hp:120,maxHP:140,chars:4,energy:20,gold:44},'blue');
assert.equal(online.hp,120);
assert.equal(online.heroZ,-50);
assert.equal(online.formationFront.blue<=online.formationFront.red,true);
console.log('PASS moba-lite exports Canvas2D-only facade and complete sprite-independent humanoid action poses');
console.log('PASS solo skill path, authoritative simulation reuse, and online snapshot application');

assert.doesNotMatch(source,/pointermove|setPointerCapture|拖动画面旋转|camera-controls/);
const noop=()=>{},labels=[];
let frame,created=0,paints=0;
globalThis.window={addEventListener:noop,removeEventListener:noop};
globalThis.requestAnimationFrame=cb=>{frame=cb;return 1;};
globalThis.cancelAnimationFrame=noop;
globalThis.ResizeObserver=class {observe(){} disconnect(){}};
globalThis.document={
  querySelector:()=>null,querySelectorAll:()=>[],getElementById:()=>null,
  createElement(tag){
    assert.equal(tag,'canvas');created++;
    const canvas={style:{},setAttribute:noop,addEventListener:noop,remove:noop};
    const gradient=()=>({addColorStop:noop});
    const ctx=new Proxy({canvas,createLinearGradient:gradient,createRadialGradient:gradient,
      measureText:t=>({width:t.length*14}),fillText:t=>labels.push(t),
      drawImage:img=>{if(img.width>canvas.width)paints++;}
    },{get:(o,k)=>o[k]??noop});
    canvas.getContext=type=>{assert.equal(type,'2d');return ctx;};
    return canvas;
  }
};
const root={clientWidth:960,clientHeight:540,dataset:{},querySelectorAll:()=>[],append:noop};
let finishes=0;
const onEnd=()=>finishes++;
for(const level of [1,2,3]){
  labels.length=0;
  MobaArena.init(root,level,{playerName:'单人测试',onEnd});
  assert(labels.includes('单人测试'));
  MobaArena.finishBattle(true);MobaArena.finishBattle(false);
  MobaArena.stop();
}
assert.equal(finishes,3);
const field=at=>({at,self:{id:'me',name:'自己',team:'red',x:0,z:310,hp:100,maxHP:140,serverNow:at},
  entities:[['a',0,25,307,80,100,0,0,0,0,'远方队员'],['b',1,4,310,30,40,0,1]],
  cores:{blue:900,red:810},events:[]});
MobaArena.init(root,1,{onEnd,remote:{world,field:field(10000),map:{lanes:5,halfLength:400,structures:[]}}});
const before=created,initial=paints;
labels.length=0;
for(const at of [10000,10050,10100])MobaArena.syncField(field(at));
MobaArena.syncField({...field(9900),entities:[]});
frame(20);assert.equal(paints,initial);
frame(40);assert.equal(paints,initial+1);
assert.equal(created,before);
assert(labels.includes('自己')&&labels.includes('远方队员'));
assert.equal(MobaArena.getState().myCorePct,90);
assert(labels.includes('赤砂之城')&&labels.includes('晨光之城')&&labels.includes('90%')&&labels.includes('100%'),'local red-side city bars show the matching local/enemy core health');
labels.length=0;
MobaArena.syncField({...field(10200),entities:[]});frame(80);
assert(!labels.includes('远方队员'));
MobaArena.finishBattle(null,false);MobaArena.finishBattle(true);
assert.equal(finishes,3);
const liteStats=MobaArena.stats();
assert.equal(liteStats.renderer,'Canvas2D');assert.equal(liteStats.quality,'low-2d');assert(liteStats.canvasMB>0&&liteStats.terrain.terrainBuilds>0);
assert.equal(liteStats.mode,'online');
MobaArena.stop();
console.log('PASS fixed camera, names, terrain reuse, frame cap, repeated and stale fields, silent settlement');
