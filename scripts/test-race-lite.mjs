import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

class FakeContext {
  constructor(){this.draws=0;this.paths=0;}
  beginPath(){this.paths++;} closePath(){} moveTo(){} lineTo(){} quadraticCurveTo(){} arc(){} ellipse(){}
  fill(){} stroke(){} strokeRect(){} fillRect(){} clearRect(){} drawImage(){this.draws++;}
  save(){} restore(){} translate(){} scale(){} rotate(){} strokeText(){} fillText(){}
  createLinearGradient(){return{addColorStop(){}};}
}
class FakeCanvas {
  constructor(){this.width=300;this.height=150;this.style={};this.dataset={};this.listeners=new Map();this.context=new FakeContext();}
  getContext(){return this.context;}
  addEventListener(name,fn){this.listeners.set(name,fn);}
  removeEventListener(name){this.listeners.delete(name);}
  setAttribute(){}
  getBoundingClientRect(){return{left:0,top:0,width:this.width,height:this.height};}
  remove(){this.removed=true;}
}
class FakeHost extends FakeCanvas {
  constructor(w=800,h=450){super();this.clientWidth=w;this.clientHeight=h;this.children=[];}
  appendChild(node){node.parent=this;this.children.push(node);return node;}
}
let clock=1000;
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>clock}});
const pendingFrames=new Map();
let frameId=0;
globalThis.requestAnimationFrame=callback=>{const id=++frameId;pendingFrames.set(id,callback);return id;};
globalThis.cancelAnimationFrame=id=>pendingFrames.delete(id);
function advanceFrame(timestamp){clock=timestamp;const batch=[...pendingFrames.values()];pendingFrames.clear();for(const callback of batch)callback(timestamp);}
globalThis.ResizeObserver=class{observe(){}disconnect(){this.disconnected=true;}};
let canvasCount=0;
const documentNodes=new Map();
globalThis.document={
  createElement(tag){assert.equal(tag,'canvas');canvasCount++;return new FakeCanvas();},
  getElementById(id){return documentNodes.get(id)||null;}
};
globalThis.window={addEventListener(){},removeEventListener(){}};
const source=await readFile(new URL('../public/race-lite.js',import.meta.url),'utf8');
const {Race3D}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
assert.doesNotMatch(source,/from\s+['"]three|WebGL|window\.Race3D\s*=/i);
assert.deepEqual(Race3D.trackNames,['原野环道','翡翠海岸','赤陶峡谷']);
assert.equal(globalThis.window.Race3D,undefined);
for(const method of ['init','stats','setDrive','setPlayers','setProgress','setGhostCrowd','setTrackLength','setTrack','stop','clearCars'])assert.equal(typeof Race3D[method],'function');

const host=new FakeHost(2200,1100);
Race3D.init(host,1);
assert.equal(host.children.length,2,'canvas and minimap are mounted');
const canvas=host.children[0];
assert(canvas.width<=960&&canvas.height<=540);
assert(canvas.width*canvas.height<=518400);
assert.equal(Race3D.stats().renderer,'canvas2d');
assert.equal(Race3D.stats().fps,30);
assert(canvas.context.draws>0,'landscape is rendered through Canvas2D');

Race3D.setTrackLength(1000);
const players=new Map();
players.set('me',{id:'me',name:'小车手',progress:.24,lane:0});
for(let i=0;i<1000;i++)players.set('r'+i,{id:'r'+i,name:'选手'+i,progress:Math.min(.99,.24+i/1400),lane:(i%5-2)*.5});
Race3D.setPlayers(players,'me');
Race3D.setProgress('me',.31);
Race3D.setDrive(7,true);
Race3D.setGhostCrowd(16);
assert.equal(Race3D.stats().roster,1001);
assert(Race3D.stats().cars<=30,'nearby drawn cars are capped to the original 30-car budget');
assert.equal(Race3D.stats().cars,30);
const before=canvas.context.draws, allocated=canvasCount;
advanceFrame(1016);
assert.equal(canvas.context.draws,before,'frame is skipped before 30fps interval');
advanceFrame(1034);
assert(canvas.context.draws>before,'frame renders once interval elapses');
Race3D.setProgress('me',1.97);
for(let i=1;i<=35;i++)advanceFrame(1034+i*40);
assert.equal(canvasCount,allocated,'track surfaces and props must survive a lap');
Race3D.setTrack(2);
assert(canvasCount>allocated,'new map refreshes the cached surfaces');
assert(Race3D.stats().calls>0,'map switch redraws without a browser engine');
Race3D.clearCars();
assert.equal(Race3D.stats().roster,0);
assert.equal(Race3D.stats().cars,0);
Race3D.stop();
assert.equal(Race3D.stats().roster,0);
assert.equal(canvas.width,0,'stop releases main-canvas backing storage');
assert.equal(host.children[0].removed,true);
assert.equal(host.children[1].removed,true);
assert.equal(pendingFrames.size,0,'stop cancels the animation loop');

console.log('PASS Canvas2D-only API, three distinct maps, 1000-player snapshot culling, 30fps, minimap, and stop cleanup');

