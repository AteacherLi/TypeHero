import * as THREE from 'three';
import {sunnyLights} from './world-kit.js';
import {mergeParts,batchRigid} from './farm-geometry.js';
import {createHoverName,makeAlertGeometry} from './farm-signs.js';
import {createFarmPet} from './farm-pets.js';
import {createFarmOutline} from './farm-outline.js';

// Farm diorama: procedural materials, building hotspots, plot focus and zoom. Coins, growth and saves stay in the account layer.
const FarmWorld=(()=>{
  const NAMES={pasture:'牧草',carrot:'胡萝卜',wheat:'小麦',berry:'草莓'};
  const G=.72,OFFSET=new THREE.Vector3(28,32,35),PAN_R=new THREE.Vector3(35,0,-28).normalize(),PAN_G=new THREE.Vector3(-28,0,-35).normalize();
  const {maxLand:MAX_PLOTS,positions,waterArea}=window.FarmRules;
  let plotCount=0,unlocked=0,watering=false,mapChanged=true,homeScale=1;
  let land=[],halfWidth=0,south=0,plus,waterCan,barBatch,waterBatch,soilDryBatch,soilWetBatch,alertBatches;
  const beds=[],distantCrops=new Map(),waterable=[];
  const HOT={
    mill:{x:10,z:-5.6,h:6.45,name:'风车仓库',hint:'查看收获'},
    shop:{x:-9.4,z:-7,name:'种子工具店',hint:'种子 · 浇水壶 · 肥料',w:5,h:3.6,d:4},
    market:{x:-2.6,z:-8,name:'收购站',hint:'出售作物',w:5.8,h:3.4,d:4},
    bank:{x:4,z:-8.2,name:'农业银行',hint:'存取金币',w:5,h:4,d:4},
    gate:{x:-10,z:10.6,name:'好友农场',hint:'拜访 · 偷菜',w:4,h:4,d:2.6},
    house:{x:-12.2,z:-2.2,name:'农舍',hint:'宠物 · 装扮',w:5,h:3.8,d:4}
  };
  let renderer,scene,camera,container,board,observer,raf=0,lastFrame=0,visible=false,visiting=false,failed=false;
  let zoomLevel=1,zoomGoal=1,focusedPlot=-1,focusedHot='',latestFarm=null,windmill,guardPet;
  let dirty=true,contextLost=false,hovered=null,keyFocus=null,liveStatus,mouse=null,hoverName,renderStats={};
  let viewWidth=0,viewHeight=0,pixelRatio=0;
  const scenery=new THREE.Group(),motion=matchMedia('(prefers-reduced-motion: reduce)');
  const HOME=new THREE.Vector3(-1.2,0,.4),focus=HOME.clone(),focusGoal=HOME.clone(),tmp=new THREE.Vector3(),ndc=new THREE.Vector2(),ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),-G);
  const feedbacks=[],controlsByKey=new Map(),targets=[],hits=[];
  const outline=createFarmOutline(),anchors=new Map();
  const alertGeo=makeAlertGeometry();
  const alertInk=new THREE.MeshBasicMaterial({color:0x69300d,toneMapped:false});
  const alertGold=new THREE.MeshBasicMaterial({color:0xffde3b,toneMapped:false});
  const plotGroups=[],cropGroups=[],rings=[],ripeMarks=[],handlers={},mats=new Map(),geos=new Map(),T={};

  let TM={};
  const clamp=THREE.MathUtils.clamp;
  const waterCountdown=ms=>{const seconds=Math.ceil(Math.max(0,Number(ms)||0)/1000),minutes=Math.floor(seconds/60);return '剩余 '+minutes+'分'+String(seconds%60).padStart(2,'0')+'秒可浇水';};
  const geo=(k,f)=>{if(!geos.has(k))geos.set(k,f());return geos.get(k);};
  const mat=(c,o)=>{const k=c+'|'+JSON.stringify(o||{});if(!mats.has(k))mats.set(k,new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:.8,metalness:.02},o||{})));return mats.get(k);};
  const M=m=>typeof m==='number'?mat(m):m;
  function add(p,g,m,x,y,z){const o=new THREE.Mesh(g,M(m));o.position.set(x||0,y||0,z||0);p.add(o);return o;}
  const box=(p,w,h,d,m,x,y,z)=>add(p,geo('b'+w+'_'+h+'_'+d,()=>new THREE.BoxGeometry(w,h,d)),m,x,y,z);
  const cyl=(p,rt,rb,h,m,x,y,z,n)=>add(p,geo('c'+[rt,rb,h,n||12].join('_'),()=>new THREE.CylinderGeometry(rt,rb,h,n||12)),m,x,y,z);
  function ball(p,r,m,x,y,z,sx,sy,sz){const o=add(p,geo('s'+r,()=>r<.15?new THREE.SphereGeometry(r,6,4):new THREE.SphereGeometry(r,10,7)),m,x,y,z);if(sx)o.scale.set(sx,sy,sz);return o;}
  function rng(seed){let s=Math.abs(Math.floor(seed))%2147483646+1;return()=>(s=s*16807%2147483647)/2147483647;}
  function canvasTex(size,draw,rx,ry){const c=document.createElement('canvas');c.width=c.height=size;draw(c.getContext('2d'),size,rng(size*7+rx*13+3));const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx||1,ry||1);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;}
  function makeTextures(){
    T.grass=canvasTex(256,(g,s,r)=>{g.fillStyle='#8fb468';g.fillRect(0,0,s,s);for(let i=0;i<1500;i++){const h=70+r()*30,l=34+r()*24;g.strokeStyle='hsl('+h+',42%,'+l+'%)';g.lineWidth=1+r()*1.4;const x=r()*s,y=r()*s;g.beginPath();g.moveTo(x,y);g.lineTo(x+(r()-.5)*5,y-3-r()*7);g.stroke();}for(let i=0;i<46;i++){g.fillStyle=['#f6e7a6','#ffffff','#f3b9c4'][i%3];g.beginPath();g.arc(r()*s,r()*s,1.7,0,6.3);g.fill();}},.18,.18);
    T.soil=canvasTex(256,(g,s,r)=>{for(let y=0;y<s;y+=32){const gr=g.createLinearGradient(0,y,0,y+32);gr.addColorStop(0,'#4d3322');gr.addColorStop(.5,'#7b5438');gr.addColorStop(1,'#5a3b28');g.fillStyle=gr;g.fillRect(0,y,s,32);}for(let i=0;i<1000;i++){g.fillStyle='rgba('+(r()<.5?'30,18,10':'150,110,80')+','+(.15+r()*.3)+')';g.fillRect(r()*s,r()*s,1+r()*2.5,1+r()*2);}},1,1);
    T.soilDry=canvasTex(256,(g,s,r)=>{const gr=g.createLinearGradient(0,0,s,s);gr.addColorStop(0,'#d9b56a');gr.addColorStop(.5,'#efcf83');gr.addColorStop(1,'#caa15d');g.fillStyle=gr;g.fillRect(0,0,s,s);for(let i=0;i<900;i++){g.fillStyle='rgba('+(r()<.5?'105,75,35':'255,229,160')+','+(.08+r()*.2)+')';g.fillRect(r()*s,r()*s,1+r()*3,1+r()*2);}for(let i=0;i<38;i++){const x=r()*s,y=r()*s;g.strokeStyle='rgba(121,83,38,.38)';g.lineWidth=1+r()*1.4;g.beginPath();g.moveTo(x,y);g.lineTo(x+(r()-.5)*12,y+3+r()*10);g.lineTo(x+(r()-.5)*20,y+5+r()*15);g.stroke();}},1,1);
    T.wood=canvasTex(128,(g,s,r)=>{g.fillStyle='#b98f5e';g.fillRect(0,0,s,s);for(let i=0;i<46;i++){g.strokeStyle='rgba(80,50,25,'+(.12+r()*.2)+')';g.lineWidth=1;g.beginPath();const y=r()*s;g.moveTo(0,y);g.bezierCurveTo(s*.3,y+(r()-.5)*5,s*.6,y+(r()-.5)*5,s,y+(r()-.5)*4);g.stroke();}g.strokeStyle='rgba(60,35,15,.5)';g.strokeRect(0,0,s,s);},1,1);
    T.roof=canvasTex(128,(g,s,r)=>{g.fillStyle='#a8492f';g.fillRect(0,0,s,s);for(let y=0;y<s;y+=16)for(let x=-((y/16)%2)*16;x<s;x+=32){g.fillStyle='hsl(10,'+(48+r()*10)+'%,'+(38+r()*10)+'%)';g.fillRect(x+1,y+1,30,15);g.strokeStyle='rgba(60,20,10,.4)';g.strokeRect(x+1,y+1,30,15);}},2,1);
    T.stone=canvasTex(128,(g,s,r)=>{g.fillStyle='#bfb7a2';g.fillRect(0,0,s,s);for(let y=0;y<s;y+=21)for(let x=((y/21)%2)*16-16;x<s;x+=32){g.fillStyle='hsl(40,'+(10+r()*10)+'%,'+(70+r()*12)+'%)';g.fillRect(x+1,y+1,30,19);}},1,1);
    T.plaster=canvasTex(128,(g,s,r)=>{g.fillStyle='#f4e8c8';g.fillRect(0,0,s,s);for(let i=0;i<500;i++){g.fillStyle='rgba(120,100,60,'+r()*.08+')';g.fillRect(r()*s,r()*s,2+r()*4,2+r()*4);}},1,1);
  }
  function makeMats(){
    const tm=(map,o)=>new THREE.MeshStandardMaterial(Object.assign({map,roughness:.9},o||{}));
    TM={grass:tm(T.grass),soil:tm(T.soil,{roughness:1}),soilDry:tm(T.soilDry,{roughness:1}),wood:tm(T.wood,{roughness:.75}),roof:tm(T.roof,{roughness:.7}),stone:tm(T.stone),plaster:tm(T.plaster),
      glass:new THREE.MeshStandardMaterial({color:0xaed8e6,roughness:.1,metalness:.2,emissive:0x3a6a80,emissiveIntensity:.25}),
      gold:new THREE.MeshStandardMaterial({color:0xf0c040,roughness:.3,metalness:.7,emissive:0x6a4a00,emissiveIntensity:.25})};
  }
  function island(width,depth,radius,height,material,y){
    const w=width/2,d=depth/2,r=radius,s=new THREE.Shape();s.moveTo(-w+r,-d);s.lineTo(w-r,-d);s.quadraticCurveTo(w,-d,w,-d+r);s.lineTo(w,d-r);s.quadraticCurveTo(w,d,w-r,d);s.lineTo(-w+r,d);s.quadraticCurveTo(-w,d,-w,d-r);s.lineTo(-w,-d+r);s.quadraticCurveTo(-w,-d,-w+r,-d);
    const g=new THREE.ExtrudeGeometry(s,{depth:height,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.3,bevelThickness:.22,curveSegments:6});g.rotateX(-Math.PI/2);const land=add(scene,g,material,0,y,0);land.receiveShadow=true;return land;
  }
  function resizeIsland(){
    let w=15.5,z=13;
    for(let i=0;i<plotCount;i++){
      w=Math.max(w,Math.abs(positions[i].x)+4.3);
      z=Math.max(z,positions[i].z+4.4);
    }
    if(w===halfWidth&&z===south)return;
    halfWidth=w;south=z;
    for(const layer of land){layer.removeFromParent();layer.geometry.dispose();}
    const depth=south+13,mid=(south-13)/2;
    land=[island(2*w,depth,4,1.4,mat(0xa57f58,{roughness:1}),-1.2),
          island(2*w-.4,depth-.5,3.8,.4,TM.grass,.1)];
    for(const layer of land)layer.position.z=mid;
    HOME.set(south===13?-1.2:0,0,mid+.4);
    fitCamera();
  }
  function fitCamera(){
    if(!viewHeight||!halfWidth)return;
    const aspect=viewWidth/viewHeight,base=Math.max(16.5,23/aspect);
    // Project the island's half extents onto the fixed isometric camera axes.
    const d=(south+13)/2;
    const across=halfWidth*PAN_R.x-d*PAN_R.z;
    const up=(-halfWidth*PAN_G.x-d*PAN_G.z)*OFFSET.y/OFFSET.length();
    const half=Math.max(base,(across+2.3)/aspect,up+4.4);
    const previous=homeScale;homeScale=half/base;
    camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;
    if(zoomGoal>1){zoomLevel*=homeScale/previous;zoomGoal*=homeScale/previous;}
    applyCamera();
  }
  function gable(p,w,d,h,m,x,y,z){const s=new THREE.Shape();s.moveTo(-w/2,0);s.lineTo(w/2,0);s.lineTo(0,h);s.closePath();const g=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:false});g.translate(0,0,-d/2);return add(p,g,m,x,y,z);}
  function roof(p,w,d,rh,ov,x,y,z,m){const ang=Math.atan2(rh,w/2),len=Math.hypot(w/2,rh)+ov;for(const s of [-1,1]){const sl=box(p,len,.16,d+ov*1.4,m,x+s*(w/4+ov*.2),y+rh/2+.06,z);sl.rotation.z=-s*ang;}const rg=cyl(p,.1,.1,d+ov*1.4,TM.wood,x,y+rh+.08,z,8);rg.rotation.x=Math.PI/2;}
  function tiles(p,w,d,rh,ov,x,y,z){const ang=Math.atan2(rh,w/2),len=Math.hypot(w/2,rh)+ov,n=6,cols=[0xc25c3d,0xb04e34,0xd0704c];for(const s of [-1,1]){const th=-s*ang,cx=x+s*(w/4+ov*.2),cy=y+rh/2+.06,c=Math.cos(th),sn=Math.sin(th);for(let i=0;i<n;i++){const t=(i+.5)/n*len-len/2,b=box(p,len/n*1.12,.05,d+ov*1.4+(i%2)*.04,mat(cols[i%3],{roughness:.7}),cx+t*c-.1*sn,cy+t*sn+.1*c,z);b.rotation.z=th+.06;}}box(p,.26,.16,d+ov*1.5,mat(0xa8492f,{roughness:.7}),x,y+rh+.12,z);}
  function eaves(p,w,d,ov,x,y,z){const gm=mat(0x8c9a99,{metalness:.5,roughness:.4});for(const s of [-1,1]){const ex=x+s*(w/2+ov*.8);box(p,.14,.18,d+ov*1.5,TM.wood,ex,y-.02,z);cyl(p,.07,.07,d+ov*1.5,gm,ex+s*.1,y-.14,z,10).rotation.x=Math.PI/2;for(let k=0;k<=4;k++)box(p,.1,.1,.1,TM.wood,ex-s*.12,y-.12,z-d/2-ov*.7+k*(d+ov*1.4)/4);}cyl(p,.045,.045,y-.2,gm,x+w/2+ov*.8+.1,y/2-.1,z+d/2+ov*.6,8);}
  function win(p,x,y,z,w,h){box(p,w+.24,h+.24,.1,TM.wood,x,y,z);box(p,w,h,.08,TM.glass,x,y,z+.03);box(p,.05,h,.06,TM.wood,x,y,z+.08);box(p,w,.05,.06,TM.wood,x,y,z+.08);box(p,w+.4,.12,.26,TM.stone,x,y-h/2-.16,z+.1);for(const s of [-1,1])box(p,.28,h+.1,.06,0x4f8f78,x+s*(w/2+.26),y,z+.05);}
  function door(p,x,z,w,h,c){box(p,w+.3,h+.15,.12,TM.wood,x,h/2+.07,z);box(p,w,h,.1,c,x,h/2,z+.04);for(const s of [-1,1])box(p,w*.38,h*.4,.04,mat(0x5c3a22),x+s*w*.23,h*.7,z+.1);ball(p,.06,TM.gold,x+w*.32,h*.5,z+.1);box(p,w+.9,.14,.7,TM.stone,x,.07,z+.4);box(p,w+.6,.12,.45,TM.stone,x,.19,z+.3);}
  function porch(p,x,z,w,y){for(const s of [-1,1]){cyl(p,.09,.11,y,TM.wood,x+s*w/2,y/2,z,10);box(p,.3,.12,.3,TM.stone,x+s*w/2,.06,z);box(p,.5,.1,.1,TM.wood,x+s*w*.4,y-.2,z).rotation.z=s*.7;}box(p,w+.9,.14,1.1,TM.wood,x,y+.05,z-.1);box(p,w+1.1,.1,1.2,mat(0xb04e34,{roughness:.7}),x,y+.22,z-.1).rotation.x=.1;}
  function hut(p,w,d,h,wall,rh,rm){box(p,w+.2,.35,d+.2,TM.stone,0,.17,0);box(p,w,h-.3,d,wall,0,.35+(h-.3)/2,0);for(const sx of [-1,1])for(const sz of [-1,1])box(p,.22,h,.22,TM.wood,sx*w/2,h/2,sz*d/2);box(p,w+.06,.12,d+.06,TM.wood,0,h*.5,0);box(p,w+.04,.14,d+.04,TM.wood,0,h-.05,0);for(let i=1;i<4;i++)box(p,.1,h-.35,.06,TM.wood,-w/2+i*w/4,.35+(h-.35)/2,d/2+.02);gable(p,w,d*.98,rh,wall,0,h,0);roof(p,w,d,rh,.35,0,h,0,rm||TM.roof);tiles(p,w,d,rh,.35,0,h,0);eaves(p,w,d,.35,0,h,0);}
  function awning(p,w,x,y,z,c1,c2){const n=6,sw=w/n;for(let i=0;i<n;i++){box(p,sw,.08,1.3,i%2?c2:c1,x-w/2+sw*(i+.5),y,z).rotation.x=.45;}}
  function blob(r,seed){return geo('blob'+r+'_'+seed,()=>{const g=new THREE.SphereGeometry(r,10,8),p=g.attributes.position,v=new THREE.Vector3();for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const k=1+(Math.sin(v.x*2.3+seed)+Math.cos(v.y*2.9+seed*.7)+Math.sin(v.z*2.1))*.05;p.setXYZ(i,v.x*k,v.y*k*.9,v.z*k);}g.computeVertexNormals();return g;});}
  function tree(x,z,h,fruit,seed){const g=new THREE.Group();g.position.set(x,G-.15,z);scenery.add(g);cyl(g,.15,.3,h*.7,TM.wood,0,h*.35,0,8);const cols=[0x6f9a52,0x7fae5c,0x5f8c4a,0x8cb866,0x78a456];for(let i=0;i<5;i++){const a=i*1.26+seed;add(g,blob(h*(.24+.06*(i%3)),seed+i),mat(cols[i],{roughness:.9}),i?Math.cos(a)*h*.2:0,h*(.78+.1*(i%3)),i?Math.sin(a)*h*.2:0);}if(fruit)for(let i=0;i<7;i++){const a=i*.9+seed;ball(g,.1,0xe0603a,Math.cos(a)*h*.33,h*.82+(i%3)*.22,Math.sin(a)*h*.33);}}
  function fence(x,z,len,axis){const g=new THREE.Group();g.position.set(x,G,z);scenery.add(g);if(axis==='z')g.rotation.y=Math.PI/2;for(let i=0;i<=len;i+=1.5){box(g,.18,1.1,.18,TM.wood,i-len/2,.55,0);box(g,.26,.12,.26,0xe8d6ad,i-len/2,1.14,0);}box(g,len,.14,.1,TM.wood,0,.42,0);box(g,len,.14,.1,TM.wood,0,.85,0);}
  function lamp(x,z){const g=new THREE.Group();g.position.set(x,G,z);scenery.add(g);cyl(g,.06,.08,2.2,0x3d4a40,0,1.1,0,8);ball(g,.2,mat(0xfff0b0,{emissive:0xffcf5a,emissiveIntensity:.9}),0,2.35,0);}
  function lerpColor(a,b,t){return new THREE.Color(a).lerp(new THREE.Color(b),clamp(t,0,1));}
  const CROPM=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8,side:THREE.DoubleSide});
  const CROPG=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.3,metalness:.02});
  const _q=new THREE.Quaternion(),_e=new THREE.Euler(),_v=new THREE.Vector3(),_s=new THREE.Vector3();
  const cropTemplates=new Map(),parts=new Map();
  // Random stem lengths and leaf sizes must not accumulate in the scene-wide cache.
  function part(key,f){if(!parts.has(key))parts.set(key,f());return parts.get(key);}
  const sph=(r,a,b)=>part('sp'+[r,a,b],()=>new THREE.SphereGeometry(r,Math.min(a,7),Math.min(b,5)));
  const cy=(rt,rb,h,n)=>part('cy'+[rt,rb,h,n],()=>new THREE.CylinderGeometry(rt,rb,h,n));
  const co=(r,h,n)=>part('co'+[r,h,n],()=>new THREE.ConeGeometry(r,h,n));
  function Lst(){return {m:[],s:[],random:rng(12345)};}
  function put(L,geometry,color,x,y,z,rx=0,ry=0,rz=0,sx=1,sy=sx,sz=sx,shine=false){
    _q.setFromEuler(_e.set(rx,ry,rz,'YXZ'));
    const matrix=new THREE.Matrix4().compose(_v.set(x,y,z),_q,_s.set(sx,sy,sz));
    const tint=new THREE.Color(color).multiplyScalar(.93+L.random()*.14);
    (shine?L.s:L.m).push({geometry,matrix,color:tint});
  }
  function leafG(len,wid,curl){return part('lf'+[len,wid,curl].join('_'),()=>{const R=4,pos=[],idx=[];for(let j=0;j<=R;j++){const t=j/R,w=wid*Math.sin(Math.PI*Math.pow(t,.7))*(1-t*.25)+.002,y=len*t*Math.cos(curl*t*.6),z=len*t*t*curl*.45;pos.push(-w,y,z-.004,0,y,z+w*.18,w,y,z-.004);}for(let j=0;j<R;j++){const a=j*3;idx.push(a,a+3,a+1,a+1,a+3,a+4,a+1,a+4,a+2,a+2,a+4,a+5);}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;});}
  function clearCrops(grp){
    if(!grp.children.length)return;
    const key=grp.userData.stage,template=cropTemplates.get(key);
    for(const mesh of grp.children)mesh.dispose(); // InstancedMesh instance buffers
    grp.clear();
    if(template && --template.users===0){
      for(const [geometry] of template.layers)geometry.dispose();
      cropTemplates.delete(key);
    }
  }
  function cropCarrot(L,g,r){put(L,sph(.12,10,6),0x6b4a33,0,.02,0,0,0,0,1,.3,1);const n=5+Math.round(g*6),h=.16+g*.36;for(let i=0;i<n;i++){const a=i*2.4+r()*.4,tilt=.25+r()*.45,col=lerpColor(0x66ad48,0x3f8a3a,r()).getHex(),sa=Math.sin(a),ca=Math.cos(a);put(L,leafG(h,.045,.9),col,sa*.02,.05,ca*.02,tilt,a,0,1,1,1);for(let k=1;k<=2;k++){const f=.25+k*.22;put(L,leafG(h*.42,.032,.7),col,sa*(.02+Math.sin(tilt)*h*f*.8),.05+Math.cos(tilt)*h*f*.9,ca*(.02+Math.sin(tilt)*h*f*.8),tilt+.5,a+(k%2?.8:-.8),0,1,1,1);}}if(g>.3){const rr=.045+g*.045,col=lerpColor(0xe9a14a,0xe0731f,g).getHex();put(L,sph(rr,10,7),col,0,.04,0,0,0,0,.8,.7,.8,true);put(L,sph(rr*.5,8,5),0x5f9f3f,0,.075,0,0,0,0,1,.4,1);}}
  function cropWheat(L,g,r){put(L,sph(.12,10,6),0x6b4a33,0,.02,0,0,0,0,1,.3,1);const gold=Math.max(0,Math.min(1,(g-.55)/.4));for(let i=0;i<5;i++){const a=i*1.26+r(),d=.03+r()*.07,x=Math.sin(a)*d,z=Math.cos(a)*d,h=(.2+g*.78)*(.88+r()*.24),sway=(r()-.5)*.16,col=lerpColor(0x7fae48,0xd6b455,gold).getHex(),lc=lerpColor(0x6fa743,0xb5ab50,gold).getHex(),tx=x-Math.sin(sway)*h,ty=Math.cos(sway)*h;put(L,cy(.007,.013,h,5),col,x-Math.sin(sway)*h/2,Math.cos(sway)*h/2,z,0,0,sway,1,1,1);for(let k=0;k<3;k++){const ya=a*2+k*2.1;put(L,leafG(.14+g*.3,.026,1.1),lc,x-Math.sin(sway)*h*(.12+k*.14),h*(.12+k*.14),z,.5+k*.12,ya,0,1,1,1);}if(g>.45){const el=.07+g*.13,m=Math.round(3+g*2),gc=lerpColor(0x9cb64f,0xe2b94c,gold).getHex();for(let p=0;p<m;p++){const y=ty-el+p*el/m;for(const sd of [-1,1])put(L,sph(.016,4,3),gc,tx+sd*.013,y,z+(p%2?.006:-.006),0,0,sd*.25,.9,1.85,.9);}put(L,sph(.016,4,3),gc,tx,ty+.01,z,0,0,0,.8,1.7,.8);if(g>.7)for(let q=0;q<5;q+=2)put(L,co(.003,.13,4),lerpColor(0xc4b55a,0xe8c968,gold).getHex(),tx+(q-2)*.006,ty+.07,z,0,0,(q-2)*.08,1,1,1);}}}
  function cropBerry(L,g,r){put(L,sph(.12,10,6),0x6b4a33,0,.02,0,0,0,0,1,.3,1);put(L,sph(.04,8,6),0x5a8f3f,0,.05,0,0,0,0,1,.7,1);const nL=3+Math.round(g*5);for(let i=0;i<nL;i++){const a=i*2.4+r()*.3,d=.06+g*.12,h=.08+g*.1,sa=Math.sin(a),ca=Math.cos(a),tx=sa*d,tz=ca*d,ty=.05+h;put(L,cy(.004,.006,Math.hypot(d,h),5),0x6b9b4a,tx/2,.05+h/2,tz/2,Math.atan2(d,h),a,0,1,1,1);for(let k=0;k<3;k++)put(L,leafG(.1+g*.06,.06,.5),(i+k)%2?0x4f8f45:0x62a050,tx,ty,tz,1.05,a+(k-1)*.85,0,1,1,1);}if(g>.3&&g<.8)for(let i=0;i<3;i++){const a=i*2.1+1,fx=Math.sin(a)*.12,fz=Math.cos(a)*.12,fy=.12+g*.08;for(let p=0;p<5;p++){const pa=p*1.257;put(L,sph(.018,6,4),0xffffff,fx+Math.sin(pa)*.022,fy,fz+Math.cos(pa)*.022,0,0,0,1,.4,1);}put(L,sph(.012,6,4),0xf3c53a,fx,fy+.005,fz,0,0,0,1,1,1);}if(g>.55){const nb=2+Math.round(g*3),col=g>.92?0xd42c3c:g>.78?0xe5663f:0xc9d47a;for(let i=0;i<nb;i++){const a=i*1.3+.8+r()*.2,d=.13+r()*.06,bx=Math.sin(a)*d,bz=Math.cos(a)*d,by=.06+r()*.03;put(L,sph(.04,10,8),col,bx,by,bz,0,0,0,1,1.25,1,true);for(let k=0;k<4;k++)put(L,leafG(.04,.03,.3),0x3f7f35,bx,by+.045,bz,1.3,k*1.57+i,0,1,1,1);for(let s=0;s<7;s++){const sa=s*.9+i,sy=-.025+(s%3)*.022,rad=Math.sqrt(Math.max(0,.0016-.64*sy*sy))+.002;put(L,sph(.006,3,2),0xf1d16a,bx+Math.sin(sa)*rad,by+sy,bz+Math.cos(sa)*rad,0,0,0,1,1,1);}}}}
  function cropPasture(L,g,r){
    for(let i=0;i<9;i++){
      const a=i*2.4,d=r()*.09,h=.12+g*(.18+r()*.2);
      put(L,leafG(h,.035+g*.025,.65),i%3===0?0x8fbc47:i%2?0x4f963e:0x69ad48,Math.sin(a)*d,.02,Math.cos(a)*d,.12+g*.35,a,0,1,1,1);
    }
  }
  function buildCrops(grp,seed,g){
    const key=grp.userData.stage;
    let template=cropTemplates.get(key);
    if(!template){
      const L=Lst(),grow=seed==='pasture'?cropPasture:seed==='wheat'?cropWheat:seed==='berry'?cropBerry:cropCarrot;
      grow(L,g,rng(seed.length*97));
      const layers=[[mergeParts(L.m,{colors:true}),CROPM]];
      if(L.s.length)layers.push([mergeParts(L.s,{colors:true}),CROPG]);
      parts.clear();
      template={layers,users:0};cropTemplates.set(key,template);
    }
    template.users++;
    const plants=template.layers.map(([geometry,material])=>new THREE.InstancedMesh(geometry,material,16));
    const rr=rng(seed.length*97),matrix=new THREE.Matrix4();
    for(let n=0;n<16;n++){
      const x=(n%4-1.5)*.78+(rr()-.5)*.08,z=(Math.floor(n/4)-1.5)*.78+(rr()-.5)*.08;
      matrix.compose(_v.set(x,.32,z),_q.setFromEuler(_e.set(0,n*1.7,0)),_s.setScalar(.92+rr()*.2));
      for(const mesh of plants)mesh.setMatrixAt(n,matrix);
    }
    for(const mesh of plants){mesh.receiveShadow=true;mesh.computeBoundingSphere();grp.add(mesh);}
  }
  // At overview scale use one low-poly plant mesh per crop and growth band.
  // A close-up only needs detailed leaves and fruit near the camera target.
  function distantCrop(seed,step){
    const band=step>=16?3:step>=10?2:step>=5?1:0;
    const key=seed+band;
    if(distantCrops.has(key))return distantCrops.get(key);
    const L=Lst(),gold=band>=2,leaf=band?0x53983c:0x92cc58;
    if(seed==='pasture'){cropPasture(L,.2+band*.35,rng(317));}else if(seed==='wheat'){
      for(let j=-1;j<=1;j++){
        put(L,cy(.036,.052,.82,4),gold?0xcd9a36:leaf,j*.12,.41,0,0,0,-j*.16);
        put(L,co(.1,.35,5),gold?0xffda69:0xb8d769,j*.2,.92,0,0,0,-j*.16);
      }
    }else{
      for(let j=0;j<4;j++)put(L,co(.14,.59,5),j%2?leaf:0x77b544,0,.23,0,.84,j*1.57);
      if(seed==='berry'&&gold){
        for(let j=-1;j<=1;j++)put(L,sph(.097,5,3),band===3?0xd92739:0xf08253,j*.16,.24,j?.14:-.16);
      }else if(seed==='carrot'&&band)put(L,sph(.13,5,3),0xee7927,0,.062,0);
    }
    const mesh=batch(mergeParts(L.m,{colors:true}),CROPM,MAX_PLOTS*16);
    parts.clear();distantCrops.set(key,mesh);
    return mesh;
  }
  function refreshCrops(){
    for(const mesh of distantCrops.values())mesh.count=0;
    const close=plotCount<=10||(camera.top-camera.bottom)/camera.zoom<23;
    for(let i=0;i<unlocked;i++){
      const grp=cropGroups[i],{stage,seed,g,step}=grp.userData;
      if(!stage)continue;
      const {x,z}=positions[i];
      const detailed=close&&(plotCount<=10||(x-focus.x)**2+(z-focus.z)**2<135);
      grp.visible=detailed;
      if(detailed){
        if(!grp.children.length)buildCrops(grp,seed,g);
        continue;
      }
      const mesh=distantCrop(seed,step),scale=.35+.65*g;
      for(let n=0;n<16;n++){
        instance.makeRotationY(n*1.7).scale(_s.setScalar(scale));
        instance.setPosition(x+(n%4-1.5)*.78,G+.33,z+(Math.floor(n/4)-1.5)*.78);
        mesh.setMatrixAt(mesh.count++,instance);
      }
    }
    for(const mesh of distantCrops.values())if(mesh.count)mesh.instanceMatrix.needsUpdate=true;
  }
  function bedDetail(g){const L=Lst(),r=rng(7);for(let k=0;k<5;k++){const side=k%4,t=(r()-.5)*3.4,o=2.25+r()*.1,x=side<2?t:(side===2?o:-o),z=side<2?(side===0?o:-o):t;put(L,sph(.07+r()*.05,6,4),0xb9b2a0,x,.04,z,r(),r()*6,0,1,.6,.8);}for(let k=0;k<8;k++){const side=k%4,t=(r()-.5)*3.6,o=2.3+r()*.08,x=side<2?t:(side===2?o:-o),z=side<2?(side===0?o:-o):t;for(let b=0;b<3;b++)put(L,leafG(.14+r()*.12,.02,.9),lerpColor(0x6f9f45,0x9cc15a,r()).getHex(),x+(r()-.5)*.08,.02,z+(r()-.5)*.08,.25+r()*.3,r()*6.28,0,1,1,1);}g.add(new THREE.Mesh(mergeParts(L.m,{colors:true}),CROPM));parts.clear();}
  const instance=new THREE.Matrix4();
  function batch(geometry,material,capacity=MAX_PLOTS){
    const mesh=new THREE.InstancedMesh(geometry,material,capacity);
    mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);return mesh;
  }
  function buildBeds(){
    const g=new THREE.Group();
    box(g,3.7,.22,3.7,TM.soil,0,.08,0);bedDetail(g);
    for(let row=0;row<4;row++){const rd=cyl(g,.3,.3,3.4,TM.soil,0,.2,(row-1.5)*.8,14);rd.rotation.z=Math.PI/2;rd.scale.x=.55;}
    for(const s of [-1,1]){box(g,4.1,.34,.2,TM.wood,0,.17,s*1.95);box(g,.2,.34,3.7,TM.wood,s*1.95,.17,0);box(g,.32,.46,.32,0x8a6240,s*1.95,.23,s*1.95);box(g,.32,.46,.32,0x8a6240,-s*1.95,.23,s*1.95);}
    batchRigid(g,false);
    for(const layer of g.children){
      const mesh=batch(layer.geometry,layer.material);
      mesh.receiveShadow=true;
      positions.forEach(({x,z},i)=>mesh.setMatrixAt(i,instance.makeTranslation(x,G,z)));
      beds.push(mesh);
    }
    const soilPlane=geo('farm-soil-plane',()=>new THREE.PlaneGeometry(3.55,3.55));
    soilDryBatch=batch(soilPlane,new THREE.MeshStandardMaterial({map:T.soilDry,roughness:1,side:THREE.DoubleSide}),MAX_PLOTS);
    soilWetBatch=batch(soilPlane,new THREE.MeshStandardMaterial({map:T.soil,roughness:1,side:THREE.DoubleSide}),MAX_PLOTS);
    const frame=new THREE.Group(),gold=new THREE.MeshBasicMaterial({color:0xffc400});
    for(const s of [-1,1]){
      box(frame,4.4,.09,.15,gold,0,.36,s*2.13);
      box(frame,.15,.09,4.12,gold,s*2.13,.36,0);
    }
    batchRigid(frame,false);
    const ringGeo=frame.children[0].geometry;
    const blue=new THREE.MeshBasicMaterial({color:0x37ceff,toneMapped:false});
    waterBatch=batch(ringGeo,blue,16);
    barBatch=batch(new THREE.BoxGeometry(1,.065,.105),TM.gold);
    alertBatches=[batch(alertGeo,alertInk),batch(alertGeo,alertGold)];
    plus=new THREE.Group();
    const border=new THREE.MeshBasicMaterial({color:0x184d32,toneMapped:false});
    const fill=new THREE.MeshBasicMaterial({color:0xfffaad,toneMapped:false});
    add(plus,new THREE.CircleGeometry(.94,32),border,0,0,0);
    add(plus,new THREE.CircleGeometry(.82,32),mat(0x50bb65),0,0,.02);
    box(plus,1.15,.31,.08,fill,0,0,.08);box(plus,.31,1.15,.08,fill,0,0,.09);
    plus.visible=false;scene.add(plus);
    for(const {x,z} of positions){
      const plot=new THREE.Group();plot.position.set(x,G,z);plot.visible=false;
      plot.updateMatrix();plot.matrixAutoUpdate=false;scene.add(plot);plotGroups.push(plot);
      const ring=new THREE.Mesh(ringGeo,gold);ring.visible=false;
      plot.add(ring);rings.push(ring);
      const crops=new THREE.Group();plot.add(crops);cropGroups.push(crops);
      ripeMarks.push({visible:false,y:2.12});
    }
  }
  function hitBox(key,p,w,h,d){
    // The open gate passage needs an invisible hit area.
    const mesh=new THREE.Mesh(geo('hit'+[w,h,d],()=>new THREE.BoxGeometry(w,h,d)),hitMaterial);
    mesh.position.set(p.x,G+h/2,p.z);mesh.updateMatrixWorld();mesh.userData.key=key;
    targets.push(mesh);
  }
  const hitMaterial=new THREE.MeshBasicMaterial({visible:false});
  function registerBuilding(id,g,dynamic=false){
    const mesh=outline.add(id,g,dynamic);targets.push(mesh);
    if(!dynamic){
      const bounds=mesh.geometry.boundingBox;
      const point=bounds.getCenter(new THREE.Vector3());
      point.y=bounds.max.y+(id==='mill'?1.4:.55);anchors.set(id,point);
    }
  }
  function hot(id,fn){
    const h=HOT[id],g=new THREE.Group();g.position.set(h.x,G,h.z);scenery.add(g);fn(g);
    registerBuilding(id,g);
    // The open passage is also a usable entrance.
    if(id==='gate')hitBox(id,h,2.5,2.35,.20);
  }
  function buildShop(g){hut(g,4.2,3,2.1,TM.plaster,1.3);door(g,-1.2,1.5,.95,1.55,0x6e4426);win(g,1.1,1.25,1.5,1.0,.8);awning(g,4.6,0,2.45,1.95,0xd1443a,0xfff1d6);box(g,2.3,.8,.75,TM.wood,.9,.4,2.15);[[0xe8892f,.1],[0xe3c14f,.5],[0xd0455f,.9]].forEach(([c,x])=>box(g,.34,.5,.05,c,x,1.05,2.2));cyl(g,.22,.2,.32,0x5b8fb9,1.65,.96,2.15,14);cyl(g,.04,.05,.4,0x5b8fb9,1.95,1.05,2.15,8).rotation.z=-.9;cyl(g,.03,.03,1.5,0x8a6240,-2.35,.8,1.3,6).rotation.z=.18;box(g,.3,.35,.05,0xb8bec2,-2.2,1.62,1.3).rotation.z=.18;box(g,.9,.5,.7,TM.wood,-2.2,.25,2.05);for(let i=0;i<5;i++)cyl(g,.0,.07,.34,0xee8a2d,-2.5+i*.15,.58,2.05+((i%2)-.5)*.2,6).rotation.z=Math.PI;}
  function buildMarket(g){for(const sx of [-1,1])for(const sz of [-1,1]){cyl(g,.1,.11,2.5,TM.wood,sx*2.5,1.25,sz*1.4,10);box(g,.34,.2,.34,TM.stone,sx*2.5,.1,sz*1.4);}for(const sz of [-1,1])box(g,5.4,.14,.14,TM.wood,0,2.42,sz*1.4);for(const sx of [-1,1])box(g,.14,.14,2.9,TM.wood,sx*2.5,2.42,0);for(let i=0;i<8;i++){const c=i%2?0xfff1d6:0x5f9f55,x=-2.45+i*.7;box(g,.7,.08,1.7,c,x,2.55,.8).rotation.x=.3;box(g,.7,.08,1.7,c,x,2.55,-.8).rotation.x=-.3;}box(g,5.4,.12,.14,TM.wood,0,2.84,0);box(g,4.4,.16,1.2,TM.wood,0,.95,.5);for(const x of [-2,2])box(g,.16,.9,.9,TM.wood,x,.48,.5);for(let i=0;i<4;i++)box(g,4.3,.03,.04,mat(0x6e4a2a),0,.55+i*.1,1.1);for(let i=0;i<4;i++)cyl(g,.0,.09,.38,0xee8a2d,-1.7+i*.13,1.2,.7,6).rotation.z=Math.PI;cyl(g,.12,.12,.8,0xdcb85a,-.5,1.15,.5,8).rotation.z=Math.PI/2;cyl(g,.12,.12,.8,0xcaa84a,-.5,1.15,.75,8).rotation.z=Math.PI/2;box(g,.8,.3,.6,TM.wood,.6,1.2,.5);for(let i=0;i<5;i++)ball(g,.09,mat(0xd8283c,{roughness:.35}),.4+(i%3)*.2,1.4,.4+(i%2)*.2);cyl(g,.18,.22,.12,0x3d4a40,1.7,1.05,.5,12);box(g,.8,.05,.05,0x3d4a40,1.7,1.4,.5);cyl(g,.12,.12,.04,TM.gold,1.35,1.25,.5,14);cyl(g,.12,.12,.04,TM.gold,2.05,1.25,.5,14);ball(g,.4,0xd9c79b,2.2,.4,1.3,1,1.2,1);ball(g,.36,0xcdb988,-2.2,.36,1.2,1,1.2,1);box(g,1.5,1,.1,0x2f4a3a,-1.2,1.7,-1.1);box(g,1.65,1.15,.06,TM.wood,-1.2,1.7,-1.14);}
  function buildBank(g){box(g,4.8,.3,3.4,TM.stone,0,.15,0);for(let i=0;i<3;i++)box(g,2.8-i*.2,.12,.55,TM.stone,0,.06+i*.1,1.75+(2-i)*.0);box(g,3.8,2.2,2.4,TM.stone,0,1.5,-.1);for(const y of [.8,1.3,1.8,2.3])box(g,3.84,.05,2.44,0xe9e1cb,0,y,-.1);for(const x of [-1.5,-.5,.5,1.5]){cyl(g,.17,.19,2.2,0xf7f2e4,x,1.5,1.35,14);box(g,.46,.14,.46,0xf7f2e4,x,.47,1.35);box(g,.46,.14,.46,0xf7f2e4,x,2.62,1.35);}box(g,4.4,.2,2.9,0xf7f2e4,0,2.7,.1);for(let i=0;i<12;i++)box(g,.2,.14,.16,0xf7f2e4,-2.1+i*.38,2.55,1.5);gable(g,4.6,3,.9,TM.stone,0,2.8,0);roof(g,4.4,3,.9,.25,0,2.8,0,mat(0x3f7f78,{roughness:.6}));cyl(g,.4,.4,.1,TM.gold,0,3.3,1.55,20).rotation.x=Math.PI/2;door(g,0,1.12,.85,1.4,0x3c5c50);win(g,-1.2,1.55,1.12,.7,.8);win(g,1.2,1.55,1.12,.7,.8);}
  function buildGate(g){for(const s of [-1,1]){box(g,.5,.3,.5,TM.stone,s*1.45,.15,0);box(g,.34,2.5,.34,TM.wood,s*1.45,1.25,0);box(g,.5,.14,.5,TM.stone,s*1.45,2.55,0);ball(g,.2,mat(0xffe08a,{emissive:0xffc040,emissiveIntensity:.8}),s*1.45,2.85,0);const lf=box(g,1.2,1.6,.1,TM.wood,s*.95,.9,.5);lf.rotation.y=s*.9;for(let k=0;k<3;k++)box(g,.05,1.5,.04,mat(0x5c3d22),s*.95-.3+k*.3,.9,.54).rotation.y=s*.9;}add(g,geo('arch',()=>new THREE.TorusGeometry(1.45,.13,8,24,Math.PI)),TM.wood,0,2.45,0);box(g,2.9,.14,.14,TM.wood,0,2.05,0);box(g,.16,1.1,.16,TM.wood,2.4,.55,.7);box(g,.6,.42,.4,0xc4473d,2.4,1.28,.7);box(g,.05,.3,.05,0xffffff,2.72,1.5,.7);}
  function buildHouse(g){hut(g,4.6,3.4,2.4,TM.plaster,1.6);box(g,.7,1.3,.7,TM.stone,1.4,3.9,-.5);box(g,.9,.14,.9,TM.stone,1.4,4.6,-.5);door(g,-.6,1.7,.9,1.7,0x7a4a2a);porch(g,-.6,2.15,1.5,2.0);for(const x of [1.2,-1.9]){win(g,x,1.35,1.7,.9,.85);box(g,.9,.2,.25,TM.wood,x,.8,1.95);ball(g,.1,0xe58aa6,x-.25,.95,1.97);ball(g,.1,0xf5d56a,x+.05,.95,1.97);ball(g,.1,0xffffff,x+.3,.95,1.97);}}
  function petName(){return window.FarmSocial?.petName?.(guardPet.state.type)||(guardPet.state.type==='dragon'?'翡翠龙':'宠物');}
  function greetPet(guard=false){
    if(!guardPet?.state.type)return;
    guardPet.greet(guard);
    liveStatus.textContent=petName()+(guard?'守住了作物':'开心地蹦了起来');
    if(guard||focusedHot||focusedPlot>=0)clearFocus();
    if(motion.matches){
      window.toast?.(liveStatus.textContent);
      guardPet.state.attention=0;
    }
    invalidate();
  }
  function makeWindmill(){const g=new THREE.Group();g.position.set(10,G,-5.6);scenery.add(g);
    cyl(g,1.6,1.78,.5,TM.stone,0,.25,0,16);cyl(g,1.05,1.5,4.2,TM.plaster,0,2.5,0,16);for(const y of [1.2,2.4,3.6]){const r=1.5-(y-.4)*.107;cyl(g,r+.05,r+.05,.1,TM.wood,0,y,0,16);}cyl(g,1.75,1.75,.14,TM.wood,0,4.6,0,16);add(g,geo('millroof',()=>new THREE.ConeGeometry(1.6,1.8,16)),TM.roof,0,5.45,0);for(let k=0;k<3;k++)cyl(g,1.2-k*.35,1.25-k*.35,.07,mat(0xa8492f,{roughness:.7}),0,4.85+k*.55,0,16);ball(g,.12,TM.gold,0,6.4,0);door(g,0,1.45,.8,1.3,0x7a4a2a);win(g,0,3.4,1.15,.5,.7);
    // Local +Z is the axle. The steps end at 2.20, eaves at 1.75; the bridge
    // rail starts at 3.05. The blades stay in [2.49, 2.68] at every angle.
    const axle=2.55,hubY=4.3;
    cyl(g,.135,.135,axle-1,TM.wood,0,hubY,(1+axle)/2,10).rotation.x=Math.PI/2;
    cyl(g,.27,.27,.28,TM.wood,0,hubY,1.18,12).rotation.x=Math.PI/2;
    windmill=new THREE.Group();windmill.name='farm-rotor';
    windmill.position.copy(g.position).add(new THREE.Vector3(0,hubY,axle));scene.add(windmill);
    cyl(windmill,.26,.26,.38,0xbb9f73,0,0,.02).rotation.x=Math.PI/2;
    ball(windmill,.19,TM.gold,0,0,.21);
    const fabric=new THREE.PlaneGeometry(.55,2.45,4,1),p=fabric.attributes.position;
    for(let i=0;i<p.count;i++)p.setZ(i,.055*Math.cos(p.getX(i)*Math.PI/.55));
    fabric.computeVertexNormals();
    for(let i=0;i<4;i++){
      const sail=new THREE.Group();sail.rotation.z=i*Math.PI/2;windmill.add(sail);
      box(sail,.14,3.16,.12,TM.wood,0,1.77,0);
      box(sail,.09,2.57,.1,TM.wood,.62,1.97,0);
      add(sail,fabric,mat(0xfff5db,{side:THREE.DoubleSide,roughness:.9}),.32,1.97,.07);
      for(let k=0;k<6;k++)box(sail,.69,.05,.08,0xc8b188,.3,.75+k*.49,.026);
    }
    batchRigid(windmill,false);registerBuilding("mill",g);registerBuilding("mill",windmill,true);
  }
  function build(){
    makeTextures();makeMats();
    scene=new THREE.Scene();scene.background=new THREE.Color(0xcfe3e6);camera=new THREE.OrthographicCamera(-20,20,16,-16,.1,240);scene.add(scenery);
    const sun=sunnyLights(scene,22);
    sun.shadow.camera.far=80;sun.shadow.camera.updateProjectionMatrix();
    const sea=new THREE.Mesh(new THREE.PlaneGeometry(600,600),mat(0x8fc3c0,{roughness:.35,metalness:.1}));sea.rotation.x=-Math.PI/2;sea.position.y=-.6;sea.receiveShadow=true;scene.add(sea);

    const sand=mat(0xe6d8b2,{roughness:1});box(scenery,24,.05,2.4,sand,0,G+.02,-1.2);for(const hx of [-9.4,-2.6,4])box(scenery,2,.05,5.6,sand,hx,G+.02,-4.5);box(scenery,2,.05,12,sand,-8.6,G+.02,5.2);
    for(let i=0;i<8;i++){const s=cyl(scenery,.42,.5,.08,0xe9dbba,-9.2+(i%2)*.5,G+.03,2+i*1.1,8);s.rotation.y=i;}
    const creek=new THREE.CatmullRomCurve3([new THREE.Vector3(13,G,-12),new THREE.Vector3(12,G,-5),new THREE.Vector3(11.7,G,2),new THREE.Vector3(12.5,G,7),new THREE.Vector3(9,G,11.7)]);
    const water=new THREE.Mesh(new THREE.TubeGeometry(creek,40,.9,8,false),new THREE.MeshPhysicalMaterial({color:0x6fb3ad,roughness:.1,metalness:.05,clearcoat:1,clearcoatRoughness:.05}));water.scale.y=.12;water.position.y=.02;scene.add(water);
    for(let i=0;i<10;i++)box(scenery,3,.14,.29,TM.wood,11.8,G+.28,-2.5+i*.3);
    for(const z of [-2.5,.2]){box(scenery,3,.1,.1,0xf5e7c5,11.8,G+1,z);for(const x of [10.4,13.1])box(scenery,.1,.75,.1,0xf5e7c5,x,G+.65,z);}
    fence(-2,-11.3,22);fence(-15.2,0,24,'z');fence(1.5,11,18);fence(9.5,6,7,'z');
    [[-13,-9,4.2,1,1],[-13,5,3.6,0,2],[-6,-11,4,0,3],[1,-11,3.2,0,4],[7,-11,3.6,1,5],[-13,9,3.6,1,6],[14,-9,3.8,0,7],[14,6,3.4,1,8]].forEach(t=>tree(t[0],t[1],t[2],!!t[3],t[4]));
    buildBeds();
    hot('shop',buildShop);hot('market',buildMarket);hot('bank',buildBank);hot('gate',buildGate);hot('house',buildHouse);
    makeWindmill();guardPet=createFarmPet(scene,G);lamp(-6.2,-4);lamp(1.2,-4);lamp(6.95,-4.3);lamp(-7,6);
    for(let i=0;i<36;i++){const a=i*2.4,x=-11+Math.sin(a)*1.6,z=-5.2+Math.cos(a*1.3)*1.4+(i%3)*.4;cyl(scenery,.02,.02,.32,0x759969,x,G+.16,z,5);ball(scenery,.09,[0xe8be73,0xe3a486,0xf2e5b6][i%3],x,G+.34,z);}
    box(scenery,2.4,.15,.8,TM.wood,-8,G+.45,4.6);for(const x of [-8.8,-7.2])box(scenery,.15,.45,.6,TM.wood,x,G+.22,4.6);
    makeControls();
    batchRigid(scenery);
    // All remaining moving parts are non-casters. The shadow map is now static.
    geos.clear();
    container.dataset.assets='ready';
  }
  function makeControls(){
    camera.position.copy(OFFSET);camera.lookAt(0,0,0);
    hoverName=createHoverName(invalidate);
    const controls=document.createElement('div');
    controls.setAttribute('role','group');controls.setAttribute('aria-label','农场地块、建筑和宠物');
    controls.style.cssText='position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none';
    liveStatus=document.createElement('span');liveStatus.setAttribute('role','status');controls.append(liveStatus);
    function bind(key,text){
      const button=document.createElement('button');button.type='button';button.textContent=text;
      button.addEventListener('click',()=>activate(key));
      button.addEventListener('focus',()=>{
        mouse=null;hover(null);keyFocus=key;updateClasses();
        const pos=anchors.get(key);tmp.copy(pos).project(camera);
        if(Math.abs(tmp.x)>.77||Math.abs(tmp.y)>.72)focusGoal.copy(pos);
      });
      button.addEventListener('blur',()=>{keyFocus=null;updateClasses();});
      controls.append(button);controlsByKey.set(key,button);
    }
    positions.forEach((p,i)=>{
      bind(i,'空地');anchors.set(i,new THREE.Vector3(p.x,G+1.6,p.z));
      controlsByKey.get(i).hidden=true;
    });
    plus.quaternion.copy(camera.quaternion);
    for(const [key,h]of Object.entries(HOT))bind(key,h.name+'，'+h.hint);
    anchors.set('pet',guardPet.anchor);
    bind('pet','摸摸宠物');controlsByKey.get('pet').hidden=true;
    board.append(controls);
    // Keep the account layer's original action buttons for delegation/fallback.
    const style=document.createElement('style');style.id='farm-world-style';
    style.textContent='#farm-board:not(.farm-fallback) #farm-world[data-ready="true"] ~ #farm-grid{display:none}';
    document.head.append(style);
  }
  function updatePlot(i,p,info,locked,cfg){
    const name=locked?'待开垦':p?NAMES[p.seed]||'作物':'空地';
    const hint=locked?(window.FarmRules?.landPrice?.(cfg,i)??cfg.landPrices?.[i]??0)+' 金币开垦':!p?(visiting?'未播种':'点击播种'):
      info?.ready?(visiting?p.stolen>0?'本茬已被偷取':latestFarm.pet?'宠物守护中':'成熟 · 可偷取':'可收获'):Math.floor(info?.overall||0)+'% · 生长中';
    const cooldown=info?.wet?waterCountdown(info.waterRemainingMs):'';
    const text=!p?name+' · '+hint:[name,'生长 '+(info?.ready?100:Math.floor(info?.overall||0))+'%',info?.ready?hint:cooldown||'可浇水'].join('\n'),button=controlsByKey.get(i);
    if(button.textContent!==text){button.textContent=text;invalidate();}
    const {x,z}=positions[i];
    waterable[i]=!!p&&!info?.ready&&!info?.wet;
    if(waterable[i]){
      const n=3.2*clamp((info?.overall||0)/100,.01,1);
      barBatch.setMatrixAt(barBatch.count++,instance.makeScale(n,1,1).setPosition(x-1.6+n/2,G+.39,z+2));
    }
  }
  const wateringCursor='url("'+new URL('./assets/farm-watering.svg',import.meta.url).href+'") 4 24, crosshair';
  function refreshCursor(){
    if(!renderer)return;
    renderer.domElement.style.cursor=watering&&!visiting?wateringCursor:hovered===null?'':'pointer';
  }
  function setWatering(value){
    watering=!!value&&!visiting;
    if(!waterBatch)return;
    refreshCursor();updateClasses();
  }
  function previewWater(key){
    if(!waterBatch)return;
    waterBatch.count=0;
    if(!watering||!Number.isInteger(key)||!waterable[key])return;
    const tier=latestFarm?.wateringCans>0?latestFarm.wateringCanTier:0;
    for(const i of waterArea(key,unlocked,tier)){
      if(!waterable[i])continue;
      const {x,z}=positions[i];
      waterBatch.setMatrixAt(waterBatch.count++,instance.makeTranslation(x,G+.04,z));
    }
    waterBatch.instanceMatrix.needsUpdate=true;
  }
  function updateClasses(){
    const key=keyFocus??hovered;
    previewWater(key);
    rings.forEach((r,i)=>{
      r.visible=i===key||(!watering&&i===focusedPlot);
      r.scale.setScalar(watering&&waterable[i]?1.055:1);
    });
    if(board){
      board.dataset.focus=focusedPlot>=0?String(focusedPlot):focusedHot;
      board.dataset.hover=key??'';
    }
    invalidate();
  }
  function renderInteraction(){
    const key=keyFocus??hovered;
    const pet=guardPet.state;
    const showPet=key==='pet'||(key===null&&pet.attention>0);
    let title=showPet?petName()+' · '+pet.action:key===null?'':typeof key==='string'?HOT[key].name:controlsByKey.get(key).textContent;
    if(typeof key==='number'){
      if(waterBatch.count&&latestFarm.wateringCans>0)title+='\n浇 '+waterBatch.count+' 格';
      const unit=(camera.top-camera.bottom)/(viewHeight*camera.zoom);
      const marker=ripeMarks[key];
      anchors.get(key).y=G+(marker.visible?marker.y+markerScale*1.5+.55:2.25)+unit*6;
    }
    renderer.render(scene,camera);
    renderStats.calls=renderer.info.render.calls;renderStats.triangles=renderer.info.render.triangles;
    const top=typeof key==='string'&&key!=='pet'?outline.render(renderer,camera,key,viewWidth,viewHeight,1):undefined;
    if(title)hoverName.render(renderer,title,anchors.get(showPet?'pet':key),camera,viewWidth,viewHeight,top);
  }
  function sync(farm,suppliedNow){
    latestFarm=farm;if(!scene||!farm||failed)return;
    const now=Number(suppliedNow)||window.farmClock?.()||Date.now(),cfg=farm._config||window.farmConfig?.()||{};
    const grass=farm.skin===true||farm.skin==='nature'?0xdcf2c8:0xffffff;
    if(TM.grass.color.getHex()!==grass){TM.grass.color.setHex(grass);invalidate();}
    if(guardPet.select(farm.petType||(farm.pet===true||farm.pet==='watcher'?'dog':farm.pet))){
      const button=controlsByKey.get('pet');
      button.hidden=!guardPet.state.type;
      button.textContent='摸摸'+petName();
      if(button.hidden){
        if(keyFocus==='pet')keyFocus=null;
        if(hovered==='pet')hover(null);
      }
      invalidate();
    }
    const oldCount=plotCount;
    unlocked=Number.isInteger(farm.unlockedPlots)?clamp(farm.unlockedPlots,0,MAX_PLOTS):1;
    plotCount=Math.min(MAX_PLOTS,unlocked+(visiting?0:1));
    let changed=mapChanged||oldCount!==plotCount;
    if(changed){
      if(mapChanged||plotCount<oldCount){
        for(const {group,drops} of feedbacks){group.removeFromParent();drops.dispose();}
        feedbacks.length=0;keyFocus=null;mouse=null;hover(null);
      }
      for(let i=0;i<Math.max(oldCount,plotCount);i++){
        controlsByKey.get(i).hidden=i>=plotCount;
        plotGroups[i].visible=i<plotCount;
        if(i>=plotCount){
          clearCrops(cropGroups[i]);cropGroups[i].userData.stage='';
          ripeMarks[i].visible=waterable[i]=false;
        }
      }
      for(const mesh of beds)mesh.count=plotCount;
      resizeIsland();
      if(mapChanged||plotCount<oldCount){
        clearFocus();focus.copy(HOME);zoomLevel=1;applyCamera();
      }else if(zoomGoal===1&&focusedPlot<0&&!focusedHot)focusGoal.copy(HOME);
      mapChanged=false;refreshCursor();updateClasses();
    }
    plus.visible=plotCount>unlocked;
    if(plus.visible){
      const {x,z}=positions[unlocked];plus.position.set(x,G+1.12,z);
    }
    barBatch.count=0;soilDryBatch.count=0;soilWetBatch.count=0;
    for(let i=0;i<plotCount;i++){
      const locked=i>=unlocked,p=locked?null:farm.plots?.[i];
      const info=p&&window.farmStageInfo?window.farmStageInfo(p,now,cfg):null;
      ripeMarks[i].visible=!!info?.ready;
      updatePlot(i,p,info,locked,cfg);
      if(p){const {x,z}=positions[i];instance.makeRotationX(-Math.PI/2);instance.scale(_s.set(1,1,1));instance.setPosition(x,G+.205,z);if(info?.wet)soilWetBatch.setMatrixAt(soilWetBatch.count++,instance);else soilDryBatch.setMatrixAt(soilDryBatch.count++,instance);}
      // The soil edge shows continuous growth; update geometry only every 6%.
      const step=!info?5:info.ready?17:Math.floor(info.overall/6);
      const key=p?`${p.seed}:${step}`:'';
      const grp=cropGroups[i];if(grp.userData.stage===key)continue;
      clearCrops(grp);
      Object.assign(grp.userData,{stage:key,seed:p?.seed,step,g:clamp(step*.06,.03,1)});
      changed=true;
    }
    if(barBatch.count)barBatch.instanceMatrix.needsUpdate=true;
    if(soilDryBatch.count)soilDryBatch.instanceMatrix.needsUpdate=true;if(soilWetBatch.count)soilWetBatch.instanceMatrix.needsUpdate=true;
    if(changed){refreshCrops();updateClasses();}
    else if(watering)previewWater(keyFocus??hovered);
    invalidate();
  }
  function makeCan(){
    // Spout points left in camera space. The rose is the particle emitter.
    const can=new THREE.Group(),teal=0x1689ab,trim=0xffcb55;
    cyl(can,.47,.54,.88,teal,0,0,0,20);
    cyl(can,.5,.5,.085,trim,0,.43,0,20);
    cyl(can,.42,.42,.04,0x184456,0,.46,0,20);
    cyl(can,.55,.55,.08,0x125475,0,-.42,0,20);
    add(can,new THREE.TorusGeometry(.37,.083,6,18),teal,.58,.08,0);
    add(can,new THREE.TorusGeometry(.37,.065,6,18,Math.PI),trim,0,.41,0);
    cyl(can,.078,.14,1.02,teal,-.81,.025,0,10).rotation.z=1.05;
    cyl(can,.23,.085,.22,trim,-1.31,.31,0,12).rotation.z=1.05;
    cyl(can,.215,.215,.05,0x17617b,-1.42,.375,0,12).rotation.z=1.05;
    ball(can,.145,trim,0,0,.49,1,1,.3);
    batchRigid(can,false);
    return can;
  }
  function farmFeedback(index,kind,wateredIndices){
    if(!plotGroups[index]||index>=unlocked||!liveStatus||visiting)return;
    const water=kind==='water',key=water?'water':kind==='harvest'?'harvest':'seed';
    const targets=water?(Array.isArray(wateredIndices)?[...new Set(wateredIndices)].filter(i=>Number.isInteger(i)&&i>=0&&i<unlocked):[index]):[index];
    if(water&&Array.isArray(wateredIndices)&&!targets.length)return;
    const title=water?(targets.length?targets.length+' 格浇水完成':'浇水完成'):key==='harvest'?'收获入仓':'播种完成';
    liveStatus.textContent=title;
    const group=new THREE.Group();plotGroups[index].add(group);
    const particleColor=water?0x93d1e3:kind==='fertilize'?0x9a6739:kind==='harvest'?0xffd46a:0x88c65d;
    const drops=new THREE.InstancedMesh(geo('farmdrop',()=>new THREE.SphereGeometry(.08,6,4)),M(particleColor),20+targets.length*8);
    drops.frustumCulled=false;group.add(drops);
    const splashes=[];
    let can;
    if(water){
      waterCan??=makeCan();can=waterCan.clone();
      group.rotation.y=Math.atan2(OFFSET.x,OFFSET.z);
      group.add(can);
      // The can faces the camera. Transform the confirmed beds into its local space once.
      const inverse=group.quaternion.clone().invert();
      for(const i of targets){
        const point=plotGroups[i].position.clone().sub(plotGroups[index].position).applyQuaternion(inverse);
        splashes.push({x:point.x,z:point.z,delay:.55+point.length()*.012});
      }
    }
    feedbacks.push({group,drops,start:performance.now(),can,splashes,kind});invalidate();
  }
  const dropMatrix=new THREE.Matrix4();
  function updateFeedback(time,calm){
    for(let i=feedbacks.length-1;i>=0;i--){
      const {group,drops,start,can,splashes,kind}=feedbacks[i],age=Math.max(0,(time-start)/1000);
      if(age>1.5){group.removeFromParent();drops.dispose();feedbacks.splice(i,1);continue;}
      drops.visible=!calm;
      if(can){
        const tilt=calm?1:THREE.MathUtils.smoothstep(age,0,.32)*(1-THREE.MathUtils.smoothstep(age,1.05,1.43));
        can.rotation.z=tilt*1.06;
        can.position.set(1.05,3.12+.24*tilt,0);
        can.scale.setScalar(calm?1:Math.min(1,age*8,(1.5-age)*6));
        can.updateMatrix();
        _v.set(-1.45,.39,0).applyMatrix4(can.matrix);
      }
      if(calm)continue;
      drops.count=0;
      for(let n=0;n<20;n++){
        const a=n*2.4,r=.4+(n%5)*.29;
        if(can){
          const elapsed=age-.29-n*.027;
          if(elapsed<0||elapsed>=.66)continue;
          const t=(elapsed%.33)/.33;
          dropMatrix.makeScale(.83,1.65,.83).setPosition(
            _v.x+Math.cos(a)*r*t,_v.y-(_v.y-.38)*t*t,Math.sin(a)*r*t);
        }else{
          const rise=kind==='harvest'?1.35:kind==='fertilize'?.8:.55;
          const spread=age*Math.min(1.25,r*.9);
          const y=.2+Math.sin(Math.min(1,age)*Math.PI)*rise+(kind==='fertilize'?Math.max(0,.4-age*.55):0);
          dropMatrix.makeScale(kind==='harvest'?.7:1,kind==='harvest'?1.2:1,kind==='harvest'?.7:1).setPosition(Math.cos(a)*spread,y,Math.sin(a)*spread);
        }
        drops.setMatrixAt(drops.count++,dropMatrix);
      }
      for(const {x,z,delay} of splashes){
        const t=(age-delay)/.55;
        if(t<0||t>=1)continue;
        const scale=1.45*(1-t*t);
        for(let n=0;n<8;n++){
          const a=n*Math.PI/4,r=.45+t*(1+n%3*.16);
          const y=.46+4*t*(1-t)*(1+n%3*.28);
          dropMatrix.makeScale(scale,scale*1.35,scale).setPosition(x+r*Math.cos(a),y,z+r*Math.sin(a));
          drops.setMatrixAt(drops.count++,dropMatrix);
        }
      }
      drops.instanceMatrix.needsUpdate=true;
    }
  }
  let markerScale=1;
  function updateAlerts(time,calm){
    markerScale=clamp(19*(camera.top-camera.bottom)/(camera.zoom*viewHeight),.44,1.35);
    const [rim,face]=alertBatches;
    rim.count=face.count=0;
    for(let i=0;i<unlocked;i++){
      const mark=ripeMarks[i];if(!mark.visible)continue;
      const {x,z}=positions[i],s=markerScale;
      mark.y=2.12+(calm?0:Math.sin(time*.004+i)*.11);
      _v.set(x,G+mark.y,z);
      rim.setMatrixAt(rim.count++,instance.compose(_v,camera.quaternion,_s.set(1.48*s,1.22*s,s)));
      _v.addScaledVector(cameraAxis,s*.14);
      face.setMatrixAt(face.count++,instance.compose(_v,camera.quaternion,_s.setScalar(s)));
    }
    if(rim.count)rim.instanceMatrix.needsUpdate=face.instanceMatrix.needsUpdate=true;
  }
  const cameraAxis=OFFSET.clone().normalize(),lastDetail=new THREE.Vector3(Infinity,0,0);
  let wasClose=false;
  function applyCamera(){
    camera.position.copy(focus).addScaledVector(OFFSET,1.6);camera.zoom=zoomLevel;
    camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
    outline.invalidate();
    const close=(camera.top-camera.bottom)/camera.zoom<23;
    if(plotCount>10&&(close!==wasClose||(close&&lastDetail.distanceToSquared(focus)>1))){
      wasClose=close;lastDetail.copy(focus);refreshCrops();
    }
    if(mouse)hover(pick(mouse));
  }
  
  function clampFocus(){focusGoal.x=clamp(focusGoal.x,-halfWidth,halfWidth);focusGoal.z=clamp(focusGoal.z,-13,south);}
  function releaseFocus(){if(focusedPlot<0&&!focusedHot)return;focusedPlot=-1;focusedHot='';updateClasses();handlers.focus?.(null);}
  function focusPlot(i){if(!Number.isInteger(i)||i<0||i>=plotCount){clearFocus();return;}focusedPlot=i;focusedHot='';const p=positions[i];focusGoal.set(p.x,.6,p.z).addScaledVector(PAN_G,-2.4);zoomGoal=Math.max(zoomGoal,3*homeScale);updateClasses();handlers.focus?.({plot:i});}
  function focusHotspot(id){const h=HOT[id];if(!h)return;focusedHot=id;focusedPlot=-1;focusGoal.set(h.x,G+h.h*.63,h.z+.55);zoomGoal=Math.max(zoomGoal,1.9*homeScale);updateClasses();handlers.focus?.({hot:id});}
  function clearFocus(){const had=focusedPlot>=0||!!focusedHot;focusedPlot=-1;focusedHot='';focusGoal.copy(HOME);zoomGoal=1;updateClasses();if(had)handlers.focus?.(null);}
  function aim(e){
    const rect=renderer.domElement.getBoundingClientRect();
    if(!rect.width||!rect.height)return false;
    ndc.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
    if(Math.abs(ndc.x)>1||Math.abs(ndc.y)>1)return false;
    ray.setFromCamera(ndc,camera);return true;
  }
  function overPet(){
    if(!guardPet.state.type)return false;
    tmp.copy(guardPet.center).project(camera);
    const unit=(camera.top-camera.bottom)/(viewHeight*camera.zoom);
    const dx=(ndc.x-tmp.x)*viewWidth*.5,dy=(ndc.y-tmp.y)*viewHeight*.5;
    return dx*dx+dy*dy<=Math.max(15,1.06/unit)**2;
  }
  const bedPlane=new THREE.Plane(new THREE.Vector3(0,1,0),-G-.32);
  function pick(e){
    if(!aim(e))return null;
    // Keep the bed centre clickable even when a neighbouring alert overlaps its edge.
    let bed=null;
    if(ray.ray.intersectPlane(bedPlane,tmp)){
      for(let i=0;i<plotCount;i++){
        const {x,z}=positions[i];
        const distance=Math.max(Math.abs(tmp.x-x),Math.abs(tmp.z-z));
        if(distance<=2.12){
          if(distance<.85||watering||i===unlocked)return i;
          bed=i;break;
        }
      }
    }
    if(overPet())return 'pet';
    for(let i=0;i<unlocked;i++){
      const m=ripeMarks[i];if(!m.visible)continue;
      const {x,z}=positions[i];
      tmp.set(x,G+m.y,z).project(camera);
      const dx=(ndc.x-tmp.x)*camera.right/camera.zoom;
      const dy=(ndc.y-tmp.y)*camera.top/camera.zoom;
      if(Math.abs(dx)<.45*markerScale&&dy>-.55*markerScale&&dy<1.25*markerScale)return i;
    }
    if(bed!==null)return bed;
    hits.length=0;ray.intersectObjects(targets,false,hits);
    return hits[0]?.object.userData.key??null;
  }
  function panBy(dx,dy){
    const u=(camera.right-camera.left)/camera.zoom/Math.max(1,viewWidth);
    focusGoal.addScaledVector(PAN_R,-dx*u).addScaledVector(PAN_G,dy*u*OFFSET.length()/OFFSET.y);
    clampFocus();focus.copy(focusGoal);applyCamera();invalidate();
  }
  function hover(key){
    if(hovered===key)return;
    hovered=key;refreshCursor();updateClasses();
  }
  function activate(key){
    if(key===null){if(focusedPlot>=0||focusedHot)clearFocus();return;}
    if(key==='pet'){greetPet();return;}
    if(typeof key==='string'){focusHotspot(key);handlers.hotspot?.(key);return;}
    if(key<0||key>=plotCount)return;
    // The grid handler already focuses this plot and enforces all account rules.
    const button=document.querySelector('#farm-grid [data-plot="'+key+'"]');
    if(button)button.click();else {focusPlot(key);handlers.plot?.(key);}
  }
  function bindInput(){
    const el=renderer.domElement;let down=null;
    el.addEventListener('pointerdown',e=>{
      if(down||e.button!==0||!e.isPrimary)return;
      mouse=null;down={id:e.pointerId,x:e.clientX,y:e.clientY,fx:e.clientX,fy:e.clientY,moved:false};
      try{el.setPointerCapture(e.pointerId);}catch{}
    });
    el.addEventListener('pointermove',e=>{
      if(!e.isPrimary)return;
      if(!down){
        if(keyFocus!==null)controlsByKey.get(keyFocus)?.blur();
        mouse={clientX:e.clientX,clientY:e.clientY};hover(pick(mouse));
        return;
      }
      if(down.id!==e.pointerId)return;
      if(!down.moved&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>6){down.moved=true;hover(null);}
      if(down.moved){
        panBy(e.clientX-down.fx,e.clientY-down.fy);down.fx=e.clientX;down.fy=e.clientY;el.style.cursor='grabbing';
      }
    });
    el.addEventListener('pointerup',e=>{
      if(down?.id!==e.pointerId)return;
      const d=down;down=null;refreshCursor();
      mouse={clientX:e.clientX,clientY:e.clientY};
      const target=pick(e);
      hover(mouse?target:null);
      if(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<=6)activate(target);
    });
    const cancel=e=>{if(down?.id===e.pointerId){down=null;hover(null);refreshCursor();}};
    el.addEventListener('pointercancel',cancel);el.addEventListener('lostpointercapture',cancel);
    el.addEventListener('pointerleave',()=>{mouse=null;if(!down)hover(null);});
    container.addEventListener('wheel',e=>{
      if(!visible||!e.deltaY)return;e.preventDefault();
      const d=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?viewHeight:1),f=Math.exp(-d*.0016);
      zoomGoal=clamp(zoomGoal*f,.8,4.5*homeScale);
      if(f>1&&focusedPlot<0&&!focusedHot&&aim(e)&&ray.ray.intersectPlane(plane,tmp))focusGoal.lerp(tmp,.28);
      if(zoomGoal<1.4)releaseFocus();clampFocus();invalidate();
    },{passive:false});
    el.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;stop();});
    el.addEventListener('webglcontextrestored',()=>{contextLost=false;outline.invalidate();renderer.shadowMap.needsUpdate=true;invalidate();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else invalidate();});
    motion.addEventListener?.('change',invalidate);
  }
  function resize(){
    if(!container||!camera||!renderer)return;
    const w=container.clientWidth,h=container.clientHeight;if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio,1.6,Math.sqrt(2304000/(w*h)));
    if(viewWidth===w&&viewHeight===h&&pixelRatio===ratio)return;
    viewWidth=w;viewHeight=h;pixelRatio=ratio;
    fitCamera();
    renderer.setDrawingBufferSize(w,h,ratio);applyCamera();invalidate();
  }
  function stop(){if(raf)cancelAnimationFrame(raf);raf=0;lastFrame=0;}
  function schedule(){
    if(!raf&&visible&&!document.hidden&&!contextLost&&renderer&&viewWidth)raf=requestAnimationFrame(tick);
  }
  function invalidate(){dirty=true;schedule();}
  function tick(time){
    raf=0;
    if(!visible||contextLost||document.hidden)return;
    const calm=motion.matches,moving=zoomLevel!==zoomGoal||!focus.equals(focusGoal);
    if(!dirty&&!moving&&time-lastFrame<28){schedule();return;}
    const dt=lastFrame?Math.min(.1,(time-lastFrame)/1000):.033;
    lastFrame=time;dirty=false;
    if(moving){
      const k=calm?1:1-Math.exp(-dt*9);
      focus.lerp(focusGoal,k);zoomLevel+=(zoomGoal-zoomLevel)*k;
      if(focus.distanceToSquared(focusGoal)<1e-8)focus.copy(focusGoal);
      if(Math.abs(zoomGoal-zoomLevel)<1e-5)zoomLevel=zoomGoal;
      applyCamera();
    }
    if(!calm){
      windmill.rotation.z+=dt*.16;
      if(focusedPlot>=0&&!watering)rings[focusedPlot].scale.setScalar(1+Math.sin(time*.005)*.02);
    }
    guardPet.update(dt,calm);
    updateFeedback(time,calm);
    outline.updateRotors();
    // Avoid re-testing static buildings when only the pet moves.
    if(mouse&&!moving&&!calm){
      const distance=anchors.get('mill');
      tmp.copy(distance).project(camera);
      const toMillX=Math.abs(tmp.x-ndc.x)*(camera.right-camera.left)/camera.zoom/2;
      if(overPet()||hovered==='pet'||toMillX<7||hovered==='mill'||(typeof hovered==='number'&&ripeMarks[hovered].visible))hover(pick(mouse));
    }
    updateAlerts(time,calm);
    renderInteraction();
    if(!calm||feedbacks.length)schedule();
  }
  function init(){
    if(renderer||failed)return;
    container=document.getElementById('farm-world');if(!container)return;
    board=document.getElementById('farm-board')||container.parentElement;
    try{
      renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
      renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
      renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure=1.05;container.append(renderer.domElement);
      build();observer=new ResizeObserver(resize);observer.observe(container);bindInput();container.dataset.ready='true';
    }catch(error){
      failed=true;stop();renderer?.domElement.remove();renderer?.dispose();renderer=null;
      container.dataset.ready='error';board.classList.add('farm-fallback');
      const note=document.getElementById('farm-world-note');
      if(note)note.textContent='当前设备无法显示 3D，仍可点击地块照料和保存作物。';console.error(error);
    }
  }
  function setVisible(value){
    visible=value;
    if(!visible){mouse=null;keyFocus=null;stop();if(renderer)hover(null);return;}
    init();if(!renderer)return;
    resize();sync(latestFarm||window.currentFarmSave?.()||{});invalidate();
  }
  function debug(){
    const r=renderer?.domElement.getBoundingClientRect();
    return {
      pet:r&&guardPet.state.type?{
        type:guardPet.state.type,action:guardPet.state.action,
        x:r.left+(tmp.copy(guardPet.center).project(camera).x+1)*r.width/2,y:r.top+(1-tmp.y)*r.height/2
      }:null,
      plotCount,unlocked,watering,visiting,points:r?positions.slice(0,plotCount).map(p=>{
        tmp.set(p.x,G+.3,p.z).project(camera);return [r.left+(tmp.x+1)*r.width/2,r.top+(1-tmp.y)*r.height/2];
      }):[],zoomGoal,zoomLevel,focusedPlot,focusedHot,ready:container?.dataset.ready,
      labels:positions.slice(0,plotCount).map((_,i)=>controlsByKey.get(i)?.textContent),hovered,
      harvest:ripeMarks.slice(0,plotCount).map(m=>m.visible),buildings:r?Object.fromEntries(Object.entries(HOT).map(([id,h])=>{
        tmp.set(h.x,G+h.h*.43,h.z).project(camera);return [id,[r.left+(tmp.x+1)*r.width/2,r.top+(1-tmp.y)*r.height/2]];
      })):{},
      calls:renderStats.calls,triangles:renderStats.triangles,geometries:renderer?.info.memory.geometries
    };
  }
  return {
    setVisible,sync,setWatering,farmFeedback,greetPet,on(map){Object.assign(handlers,map);},focusPlot,focusHotspot,clearFocus,
    
    setVisiting(value){
      if(visiting===!!value)return;
      visiting=!!value;mapChanged=true;
      if(visiting)setWatering(false);
    },
    zoom(direction){zoomGoal=clamp(zoomGoal*Math.pow(1.3,direction),.8,4.5*homeScale);if(zoomGoal<1.4)releaseFocus();invalidate();},
    resetView(){clearFocus();},getFocus(){return {plot:focusedPlot,hot:focusedHot};},debug
  };
})();
window.FarmWorld=FarmWorld;
if(document.body.dataset.screen==='farm')FarmWorld.setVisible(true);
