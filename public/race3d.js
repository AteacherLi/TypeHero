/* ============ 3D 赛车场景（Three.js）============
   - 环形赛道：样条曲线 + 程序化路面网格
   - 车辆沿固定轨迹自动行驶，累计圈数仅在采样赛道坐标时取模
   - 赛车房间最多 1000 人；根据位置渲染附近实体车，其余留在实时排名数据中
   - 相机始终追踪"我"的车
================================================= */
import * as THREE from 'three';
import {loadVillageKit,sunnyLights} from './world-kit.js';

const Race3D = (() => {
  const TRACK_W = 20;          // 路面宽
  const SAMPLES = 600;         // 路面采样数
  const CAR_COLORS = [0xff5252, 0x4d8dff, 0xffd740, 0x69f0ae, 0xff80ab, 0xb388ff, 0xff9e40, 0x40c4ff];

  let renderer = null, scene, camera, curve, raf = null;
  let container = null, miniCtx = null, miniPts = null;
  let cars = new Map();        // 真实玩家: id -> {grp, frac, target, bot}
  let resizeObserver=null,sceneGeneration=0;
  let vGhosts = [];            // 虚影车流: {grp, frac, cps(每秒进度), delay}
  let myId = null, startedAt = 0, trackIndex = 0, driveGear=0, boostUntil=0;

  let lapCount=3,gate,lastMini=0,lastPick=0,lastShadow=0;
  const wrap=f=>f-Math.floor(f);
  function finishBanner(){
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=160;
    const ctx=canvas.getContext('2d'),map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(18,2.8),new THREE.MeshBasicMaterial({map,toneMapped:false}));
    const t=curve.getTangentAt(0);
    mesh.position.copy(curve.getPointAt(0)).addScaledVector(t,-.55).setY(11.7);
    mesh.rotation.y=Math.atan2(-t.x,-t.z);scene.add(mesh);
    let current;
    return final=>{
      if(current===final)return;
      current=final;
      ctx.fillStyle='#173f3b';ctx.fillRect(0,0,1024,160);
      for(const x of [16,752])for(let i=0;i<8;i++)for(let j=0;j<4;j++){
        ctx.fillStyle=(i+j)%2?'#fff9df':'#182d32';ctx.fillRect(x+i*32,16+j*32,32,32);
      }
      ctx.fillStyle=final?'#ffe58a':'#fff9df';ctx.font='900 100px "Microsoft YaHei",sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(final?'终  点':'计  圈',512,82);
      map.needsUpdate=true;
    };
  }

  /* ---------- 三张可选地图 ---------- */
  const TRACKS = [
    {
      name: '原野环道',
      pts: [[0,-95],[75,-85],[115,-30],[95,35],[125,90],[60,115],[-15,100],[-45,125],[-105,95],[-120,20],[-95,-45],[-45,-60]],
      grass: 0x77b25c, sky: 0x9fd4f5, leaf: 0x3e8e4e, mt: 0x6a8f7c, trees: 90, road: 0x3a3f4d,
    },
    {
      name: '翡翠海岸',
      pts: [[0,-110],[90,-95],[130,-35],[110,45],[80,100],[0,120],[-80,105],[-125,55],[-130,-25],[-80,-90]],
      grass: 0x4e9fc4, sky: 0xbfe6f5, leaf: 0x4f9d69, mt: 0x7fa8a0, trees: 45, road: 0x40464f, coast: true,
    },
    {
      name: '赤陶峡谷',
      pts: [[0,-100],[60,-110],[110,-60],[85,-5],[110,55],[55,110],[-20,90],[-70,115],[-120,60],[-100,0],[-115,-60],[-50,-95]],
      grass: 0x9b8464, sky: 0xf1cfa4, leaf: 0x6b7a3a, mt: 0x8a5b3d, trees: 60, road: 0x4a4038,
    },
  ];
  const track = () => TRACKS[trackIndex] || TRACKS[0];
  function disposeTree(root) {
    root.traverse(o=>{if(o.isLight)o.shadow?.dispose();if(o.isInstancedMesh)o.dispose();});
    const geometries = new Set(), materials = new Set();
    root.traverse(object => { if(object.userData.sharedKit)return;if (object.geometry) geometries.add(object.geometry); for (const material of [].concat(object.material || [])) materials.add(material); });
    geometries.forEach(g => g.dispose()); materials.forEach(m => { m.map?.dispose(); m.dispose(); });
  }

  function buildCurve() {
    curve = new THREE.CatmullRomCurve3(
      track().pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', 0.5
    );
    curve.getLength(); // 预计算弧长表，getPointAt 才平滑
  }

  function speckle(){const cv=document.createElement('canvas');cv.width=cv.height=256;const c=cv.getContext('2d');c.fillStyle='#aeaaa3';c.fillRect(0,0,256,256);for(let i=0;i<6000;i++){const g=105+Math.floor(Math.random()*115);c.fillStyle='rgba('+g+','+(g-3)+','+(g-9)+','+(.25+Math.random()*.5)+')';const z=.6+Math.random()*2.2;c.fillRect(Math.random()*256,Math.random()*256,z,z);}for(const u of [.3,.7]){const x0=(u-.12)*256,gr=c.createLinearGradient(x0,0,x0+61,0);gr.addColorStop(0,'rgba(60,56,52,0)');gr.addColorStop(.5,'rgba(60,56,52,.28)');gr.addColorStop(1,'rgba(60,56,52,0)');c.fillStyle=gr;c.fillRect(x0,0,61,256);}c.lineWidth=.8;for(let i=0;i<8;i++){c.strokeStyle='rgba(40,37,34,.4)';c.beginPath();let x=Math.random()*256,y=Math.random()*256;c.moveTo(x,y);for(let k=0;k<5;k++){x+=(Math.random()-.5)*26;y+=6+Math.random()*14;c.lineTo(x,y);}c.stroke();}for(let i=0;i<4;i++){c.fillStyle='rgba(50,47,44,.14)';c.fillRect(Math.random()*220,Math.random()*220,14+Math.random()*30,10+Math.random()*24);}const t=new THREE.CanvasTexture(cv);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;}
  function gravel(){const cv=document.createElement('canvas');cv.width=cv.height=128;const c=cv.getContext('2d');c.fillStyle='#d8d0bb';c.fillRect(0,0,128,128);for(let i=0;i<1400;i++){const g=150+Math.floor(Math.random()*95);c.fillStyle='rgba('+g+','+(g-8)+','+(g-24)+','+(.4+Math.random()*.5)+')';c.fillRect(Math.random()*128,Math.random()*128,1+Math.random()*2.4,1+Math.random()*2);}for(let i=0;i<60;i++){c.fillStyle='rgba(120,108,90,.5)';c.beginPath();c.ellipse(Math.random()*128,Math.random()*128,1.5+Math.random()*2,1+Math.random()*1.4,Math.random()*3,0,6.3);c.fill();}const t=new THREE.CanvasTexture(cv);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;}
  /* 沿曲线生成带状路面网格 */
  function ribbon(width, y, color, offset = 0) {
    const pos = [], idx = [], grpPos = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const t = i / SAMPLES;
      const p = curve.getPointAt(t % 1);
      const tan = curve.getTangentAt(t % 1);
      const n = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      const c = p.clone().addScaledVector(n, offset);
      const l = c.clone().addScaledVector(n, -width / 2);
      const r = c.clone().addScaledVector(n, width / 2);
      pos.push(l.x, y, l.z, r.x, y, r.z);
      if (i < SAMPLES) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const uv=[];for(let i=0;i<=SAMPLES;i++)uv.push(0,i*.2,1,i*.2);geo.setAttribute(`uv`,new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: .82, metalness: .02, side: THREE.DoubleSide }));
  }

  /* ---------- 小车 ---------- */
  const CARG=new Map(),carGeo=(k,fn)=>{if(!CARG.has(k))CARG.set(k,fn());return CARG.get(k);};
  function makeCar(color, ghost = false) {
    const grp=new THREE.Group(),fo=o=>ghost?Math.min(o,.3):o,PI=Math.PI;
    const P=(c,o)=>new THREE.MeshPhysicalMaterial(Object.assign({color:c,transparent:ghost},o)),S=(c,o)=>new THREE.MeshStandardMaterial(Object.assign({color:c,transparent:ghost},o));
    const paint=P(color,{metalness:.55,roughness:.34,clearcoat:1,clearcoatRoughness:.05,opacity:fo(1)}),glass=P(0x2c4650,{metalness:.2,roughness:.05,clearcoat:1,clearcoatRoughness:.02,emissive:0x0a1a20,emissiveIntensity:.5,opacity:fo(.92)});
    const dark=S(0x25292c,{metalness:.35,roughness:.6,opacity:fo(1)}),rubber=S(0x17181a,{roughness:.95,opacity:fo(1),side:THREE.DoubleSide}),alloy=S(0xd8dee0,{metalness:.9,roughness:.2,opacity:fo(1),side:THREE.DoubleSide}),trim=S(0xaab4b8,{metalness:.8,roughness:.3,opacity:fo(1)});
    const tail=S(0xff3b50,{emissive:0xff1f3e,emissiveIntensity:1.5,opacity:fo(1)}),head=S(0xeefcff,{emissive:0xcff6ff,emissiveIntensity:1.5,opacity:fo(1)});
    const add=(g,m,x,y,z,rx,ry,rz)=>{const o=new THREE.Mesh(g,m);o.position.set(x||0,y||0,z||0);if(rx||ry||rz)o.rotation.set(rx||0,ry||0,rz||0);o.castShadow=!ghost;o.receiveShadow=true;grp.add(o);return o;};
    const bx=(w,h,d)=>carGeo('b'+[w,h,d],()=>new THREE.BoxGeometry(w,h,d));
    const ext=(key,build,depth,bevel)=>carGeo(key,()=>{const e=new THREE.ExtrudeGeometry(build(),{depth,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:3,curveSegments:10});e.translate(0,0,-depth/2);e.rotateY(-PI/2);return e;});
    add(ext('body',()=>{const s=new THREE.Shape();s.moveTo(-2.8,.5);s.lineTo(2.75,.5);s.quadraticCurveTo(3.05,.56,3.02,.92);s.quadraticCurveTo(2.98,1.12,2.6,1.2);s.lineTo(1.35,1.36);s.lineTo(-1.5,1.4);s.quadraticCurveTo(-2.4,1.38,-2.9,1.28);s.quadraticCurveTo(-3.08,1.0,-2.95,.76);s.quadraticCurveTo(-2.92,.54,-2.8,.5);return s;},2.3,.2),paint);
    add(ext('cabin',()=>{const s=new THREE.Shape();s.moveTo(-1.4,1.36);s.lineTo(1.3,1.38);s.quadraticCurveTo(.95,1.78,.5,2.1);s.quadraticCurveTo(-.2,2.2,-.85,2.1);s.quadraticCurveTo(-1.2,1.8,-1.4,1.36);return s;},1.7,.08),glass);
    add(ext('roof',()=>{const s=new THREE.Shape();s.moveTo(-.85,2.08);s.quadraticCurveTo(-.2,2.22,.5,2.12);s.lineTo(.5,2.04);s.lineTo(-.85,2.04);s.closePath();return s;},1.6,.07),paint);
    const tireG=carGeo('tire',()=>{const g=new THREE.LatheGeometry([[.36,-.26],[.56,-.27],[.64,-.19],[.66,0],[.64,.19],[.56,.27],[.36,.26]].map(q=>new THREE.Vector2(q[0],q[1])),28);g.rotateZ(PI/2);return g;});
    const rimG=sd=>carGeo('rim'+sd,()=>{const g=new THREE.LatheGeometry([[.001,-.2],[.38,-.2],[.4,-.12],[.4,.12],[.38,.2],[.18,.22],[.1,.25],[.001,.25]].map(q=>new THREE.Vector2(q[0],q[1])),24);g.rotateZ(sd*PI/2);return g;});
    const discG=carGeo('disc',()=>{const g=new THREE.CylinderGeometry(.3,.3,.05,20);g.rotateZ(PI/2);return g;}),hubG=carGeo('hub',()=>{const g=new THREE.CylinderGeometry(.09,.09,.08,10);g.rotateZ(PI/2);return g;}),archG=carGeo('arch',()=>{const g=new THREE.TorusGeometry(.76,.08,8,22,PI);g.rotateY(PI/2);return g;}),tipG=carGeo('tip',()=>{const g=new THREE.CylinderGeometry(.09,.09,.3,10);g.rotateX(PI/2);return g;});
    for(const [x,z] of [[-1.28,-1.85],[1.28,-1.85],[-1.28,1.85],[1.28,1.85]]){const sx=Math.sign(x);add(tireG,rubber,x,.64,z);add(rimG(-sx),alloy,x,.64,z);add(discG,dark,x-sx*.05,.64,z);add(hubG,trim,x+sx*.24,.64,z);for(let i=0;i<5;i++)add(bx(.04,.7,.07),alloy,x+sx*.23,.64,z,i*PI/5,0,0);add(archG,paint,x*1.03,.64,z);}
    for(const sx of [-1,1]){add(bx(.07,1.08,.1),dark,sx*.95,1.74,.9,-.84,0,0);add(bx(.07,.74,.1),dark,sx*.95,1.74,-.15);add(bx(.07,.92,.1),dark,sx*.95,1.73,-1.12,.64,0,0);add(bx(.02,.8,.03),dark,sx*1.36,.95,.9);add(bx(.02,.8,.03),dark,sx*1.36,.95,-.75);add(bx(.02,.03,1.65),dark,sx*1.36,.6,.08);add(bx(.025,.04,.24),trim,sx*1.37,1.2,-.5);add(bx(.02,.025,2.9),trim,sx*1.36,1.5,-.1);add(bx(.06,.1,2.6),dark,sx*1.37,.5,0);add(bx(.22,.14,.14),paint,sx*1.1,1.72,.95);add(bx(.1,.05,.1),dark,sx*1,1.66,.95);add(bx(.62,.24,.14),dark,sx*.9,.98,3.1);add(bx(.5,.13,.04),head,sx*.9,.99,3.19);add(bx(.5,.03,.04),head,sx*.9,.86,3.19);add(bx(.58,.16,.06),tail,sx*.9,1.06,-3.2);add(tipG,trim,sx*.7,.48,-3.3);add(bx(.05,.32,.6),paint,sx*1.25,1.78,-2.9);add(bx(.08,.35,.2),dark,sx*.7,1.62,-2.85);}
    add(bx(1.4,.3,.08),dark,0,.82,3.17);add(bx(1.4,.03,.09),trim,0,.9,3.18);add(bx(2.7,.06,.55),dark,0,.33,3.0);add(bx(2.4,.16,.4),dark,0,.4,-3.15);add(bx(1.2,.04,.05),tail,0,1.1,-3.2);add(bx(2.5,.05,.55),paint,0,1.85,-2.9,.1,0,0);
    const aura = new THREE.Mesh(new THREE.PlaneGeometry(4,7),new THREE.MeshBasicMaterial({color:0x59ddec,transparent:true,opacity:.12,depthWrite:false}));aura.rotation.x=-Math.PI/2;aura.position.y=.11;aura.name='aura';grp.add(aura);
    const exhaust = new THREE.Group();for(const x of [-.7,.7]){const flame=new THREE.Mesh(new THREE.ConeGeometry(.3,2.2,5),new THREE.MeshBasicMaterial({color:0xf3bc64,transparent:true,opacity:.8}));flame.rotation.x=-Math.PI/2;flame.position.set(x,.5,-4.4);exhaust.add(flame);}exhaust.visible=false;grp.add(exhaust);grp.userData.exhaust=exhaust;
    mergeByMaterial(grp);
    return grp;
  }

  /* Merge static parts that share a material: far fewer draw calls per car. */
  function mergeByMaterial(grp){
    const by=new Map(),used=new Set();
    for(const m of grp.children)if(m.isMesh){if(!by.has(m.material))by.set(m.material,[]);by.get(m.material).push(m);}
    for(const [mat,list] of by){
      if(list.length<2)continue;
      const pos=[],nor=[];
      for(const m of list){m.updateMatrix();const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();g.applyMatrix4(m.matrix);for(const v of g.attributes.position.array)pos.push(v);for(const v of g.attributes.normal.array)nor.push(v);g.dispose();used.add(m.geometry);grp.remove(m);}
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
      const mesh=new THREE.Mesh(geo,mat);mesh.castShadow=list[0].castShadow;mesh.receiveShadow=true;grp.add(mesh);
    }
    used.forEach(g=>g.dispose());
  }

  let pointer=null,selectedCar=null;
  const picker=new THREE.Raycaster(),ndc=new THREE.Vector2(),hits=[];
  function makeLabel(text){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;
    const ctx=canvas.getContext('2d'),texture=new THREE.CanvasTexture(canvas);
    texture.colorSpace=THREE.SRGBColorSpace;
    ctx.font='700 46px "Noto Sans SC Variable","Microsoft YaHei",sans-serif';
    const name=Array.from(text).slice(0,10).join('');
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=10;ctx.lineJoin='round';
    ctx.strokeStyle='#1c3942';ctx.fillStyle='#fffbea';
    ctx.strokeText(name,256,47);ctx.fillText(name,256,47);
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
    sprite.scale.set(9.6,1.8,1);sprite.position.y=3.2;sprite.renderOrder=100;return sprite;
  }
  function selectCar(car){
    if(car===selectedCar)return;
    if(selectedCar){
      const {tag,grp}=selectedCar;
      if(tag)tag.visible=false;
      const halo=grp?.getObjectByName('aura');
      if(halo){halo.visible=selectedCar.me;halo.material.opacity=.12;}
    }
    selectedCar=car;
    if(container)container.dataset.hoverCar=car?.id||'';
    if(!car)return;
    if(!car.tag){car.tag=makeLabel((car.me?'我 · ':'')+car.name);car.grp.add(car.tag);}
    car.tag.visible=true;
    const halo=car.grp.getObjectByName('aura');
    if(halo){halo.visible=true;halo.material.opacity=.58;}
  }
  function pickCar(){
    if(!pointer)return;
    picker.setFromCamera(pointer,camera);hits.length=0;
    for(const car of cars.values()){
      if(car.grp.position.distanceToSquared(camera.position)>52*52)continue;
      picker.intersectObjects(car.grp.children,false,hits);
    }
    const hit=hits.find(h=>h.object.isMesh&&h.object.name!=='aura');
    selectCar(hit?cars.get(hit.object.parent.userData.carId):null);
  }

  /* ---------- 场景搭建 ---------- */
  function buildScene() {
    const cfg=track(),generation=++sceneGeneration;
    const palettes=[{sky:0xeeeede,grass:0xaac493,road:0xd0c5ab,edge:0xfaf1d9,accent:0x579b83},{sky:0xdcece3,grass:0xcfcbb0,road:0xd8d5bf,edge:0xfff5d9,accent:0x4e9c94},{sky:0xf1e1c7,grass:0xc8a784,road:0xd8c1a2,edge:0xffeed4,accent:0xc57d5a}];
    const palette=palettes[trackIndex];scene=new THREE.Scene();scene.background=new THREE.Color(palette.sky);scene.fog=new THREE.Fog(palette.sky,160,630);
    camera=new THREE.PerspectiveCamera(58,16/9,.1,1400);sunnyLights(scene,180);
    const matCache=new Map(),pm=c=>{if(!matCache.has(c))matCache.set(c,new THREE.MeshStandardMaterial({color:c,roughness:.86,metalness:.02}));return matCache.get(c);};const add=(g,c,x,y,z)=>{const mesh=new THREE.Mesh(g,pm(c));mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);return mesh;};
    const box=(w,h,d,c,x,y,z)=>add(new THREE.BoxGeometry(w,h,d),c,x,y,z);
    const ground=add(new THREE.PlaneGeometry(1700,1700),trackIndex===1?0x82b9b1:palette.grass,0,-.3,0);ground.rotation.x=-Math.PI/2;ground.castShadow=false;
    if(trackIndex===1){const island=add(new THREE.CylinderGeometry(188,202,3,64),0xd9d0ad,0,-1.6,0);island.receiveShadow=true;}
    const road=ribbon(TRACK_W,.08,palette.road);road.receiveShadow=true;road.material.map=speckle();road.material.roughness=.9;scene.add(road);
    for(const side of [-1,1]){{const sh=ribbon(2,.07,trackIndex===2?0xc3a07e:0xc9c3a8,side*11);sh.material.map=gravel();sh.material.roughness=1;sh.receiveShadow=true;scene.add(sh);}scene.add(ribbon(.3,.12,palette.edge,side*9.7));}
    {const N=400,inst=new THREE.InstancedMesh(new THREE.BoxGeometry(.9,.18,1.8),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.7}),N*2),m4=new THREE.Matrix4(),q=new THREE.Quaternion(),sc=new THREE.Vector3(1,1,1),col=new THREE.Color(),up=new THREE.Vector3(0,1,0);let k=0;for(let i=0;i<N;i++){const f=i/N,p=curve.getPointAt(f),t=curve.getTangentAt(f),n=new THREE.Vector3(-t.z,0,t.x);q.setFromAxisAngle(up,Math.atan2(t.x,t.z));for(const side of [-1,1]){const pos=p.clone().addScaledVector(n,side*10.4);m4.compose(new THREE.Vector3(pos.x,.17,pos.z),q,sc);inst.setMatrixAt(k,m4);inst.setColorAt(k,col.set(i%2?0xe85d4a:0xfff6e0));k++;}}inst.instanceMatrix.needsUpdate=true;inst.instanceColor.needsUpdate=true;inst.receiveShadow=true;inst.frustumCulled=false;scene.add(inst);}
    const markGeo=new THREE.PlaneGeometry(.25,4);markGeo.rotateX(-Math.PI/2);const markMat=new THREE.MeshBasicMaterial({color:0xfffae8});
    {const marks=new THREE.InstancedMesh(markGeo,markMat,130),m4=new THREE.Matrix4(),q=new THREE.Quaternion(),sc=new THREE.Vector3(1,1,1),up=new THREE.Vector3(0,1,0);for(let i=0;i<130;i++){const f=i/130,p=curve.getPointAt(f),t=curve.getTangentAt(f);q.setFromAxisAngle(up,Math.atan2(t.x,t.z));m4.compose(new THREE.Vector3(p.x,.14,p.z),q,sc);marks.setMatrixAt(i,m4);}marks.instanceMatrix.needsUpdate=true;marks.frustumCulled=false;scene.add(marks);}
    const random=(()=>{let seed=390+trackIndex*91;return()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};})();
    const nearPoints=Array.from({length:150},(_,i)=>curve.getPointAt(i/150));
    const near=(x,z,margin=30)=>{for(const p of nearPoints){if((p.x-x)**2+(p.z-z)**2<margin**2)return true;}return false;};
    const mkL=()=>new Map(),Ln=mkL(),Lm=mkL(),M4=new THREE.Matrix4(),V3=new THREE.Vector3(),N3=new THREE.Vector3(),CC=new THREE.Color(),Q4=new THREE.Quaternion(),UP=new THREE.Vector3(0,1,0),ONE=new THREE.Vector3(1,1,1),SC=new THREE.Vector3(),EU=new THREE.Euler();
    const GCC=new Map(),G=(k,fn)=>{if(!GCC.has(k))GCC.set(k,fn());return GCC.get(k);};
    const ico1=G('i1',()=>new THREE.IcosahedronGeometry(1,1)),ico2=G('i2',()=>new THREE.IcosahedronGeometry(1,2)),unitBox=G('ub',()=>new THREE.BoxGeometry(1,1,1)),planeG=G('pl',()=>{const g=new THREE.PlaneGeometry(1.2,1.2);g.rotateX(-Math.PI/2);return g;});
    const frondG=G('frond',()=>{const pos=[],idx=[],n=7;for(let i=0;i<=n;i++){const t=i/n,w=.9*Math.sin(Math.PI*Math.pow(t,.65))+.05,y=-2.2*t*t,z=t*7;pos.push(-w,y+.12,z,0,y-.05,z,w,y+.12,z);}for(let i=0;i<n;i++){const a=i*3,b=a+3;idx.push(a,b,a+1,a+1,b,b+1,a+1,b+1,a+2,a+2,b+1,b+2);}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;});
    function feed(chunks,g0,color,m,ctr,jit,bump){
      const cell=Math.floor(m.elements[12]/80)+','+Math.floor(m.elements[14]/80);
      if(!chunks.has(cell))chunks.set(cell,{p:[],n:[],c:[]});
      const L=chunks.get(cell);
      const g=g0.index?g0.toNonIndexed():g0,p=g.attributes.position,nr=g.attributes.normal,nm=new THREE.Matrix3().getNormalMatrix(m);for(let i=0;i<p.count;i++){const px=p.getX(i),py=p.getY(i),pz=p.getZ(i);V3.set(px,py,pz).applyMatrix4(m);if(ctr){if(bump){const nz=Math.sin(px*7.1+ctr.x)*Math.cos(py*6.3+ctr.z)*.5+Math.sin(pz*8.7+ctr.y*3)*.5;V3.sub(ctr).multiplyScalar(1+bump*nz).add(ctr);}N3.copy(V3).sub(ctr).normalize();N3.y=N3.y*.75+.3;N3.normalize();}else N3.set(nr.getX(i),nr.getY(i),nr.getZ(i)).applyMatrix3(nm).normalize();CC.set(color);const k=1+(jit?Math.sin(V3.x*2.9+V3.z*2.1)*Math.cos(V3.y*3.7+V3.x*1.3)*jit:0)+(ctr?Math.max(-.2,Math.min(.4,(V3.y-ctr.y)*.05)):0);CC.multiplyScalar(k);L.p.push(V3.x,V3.y,V3.z);L.n.push(N3.x,N3.y,N3.z);L.c.push(CC.r,CC.g,CC.b);}}
    function put(L,g,color,x,y,z,rx,ry,rz,sx,sy,sz,ctr,jit,bump){EU.set(rx||0,ry||0,rz||0,'YXZ');Q4.setFromEuler(EU);const a=sx==null?1:sx;M4.compose(V3.set(x,y,z),Q4,SC.set(a,sy==null?a:sy,sz==null?a:sz));feed(L,g,color,M4,ctr?new THREE.Vector3(x,y,z):null,jit,bump);}
    function limb(L,a,b,r0,r1,color){const d=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),len=d.length();if(len<1e-4)return;const q=new THREE.Quaternion().setFromUnitVectors(UP,d.clone().normalize()),m=new THREE.Matrix4().compose(new THREE.Vector3((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2),q,new THREE.Vector3(1,len,1)),g=new THREE.CylinderGeometry(r1,r0,1,7,1);feed(L,g,color,m,null,.08);g.dispose();}
    function frust(L,rt,rb,h,x,y,z,color,ry,jit){const g=new THREE.CylinderGeometry(rt,rb,h,12,1);M4.compose(V3.set(x,y,z),Q4.setFromEuler(EU.set(0,ry||0,0)),ONE);feed(L,g,color,M4,null,jit||.05);g.dispose();}
    function blob(L,x,y,z,r,color,sy){put(L,r>2?ico2:ico1,color,x,y,z,0,random()*6,0,r,r*(sy||.85),r,true,.14,.24);}
    function tree(x,z){const h=7+random()*5,lean=(random()-.5)*.8,bark=[0x7a5a40,0x8a6a4a][Math.floor(random()*2)],gr=[[0x4f8a4a,0x6aa356,0x86b862],[0x5d9455,0x7cae5a,0x9cc46c],[0x6b9a4a,0x8bb55a,0xa9c978]][Math.floor(random()*3)],tx=x+lean*h*.12,tz=z+lean*h*.08;limb(Ln,[x,-.2,z],[x,.6,z],1.1,.85,bark);limb(Ln,[x,.5,z],[x+lean*.4,h*.4,z],.85,.55,bark);limb(Ln,[x+lean*.4,h*.4,z],[tx,h*.78,tz],.55,.34,bark);const nb=4+Math.floor(random()*2);for(let i=0;i<nb;i++){const a=i*(6.283/nb)+random()*.6,r=2.2+random()*1.4,by=h*(.55+random()*.2),ex=tx+Math.cos(a)*r,ey=by+1.6+random()*1.2,ez=tz+Math.sin(a)*r;limb(Ln,[tx,by-.5,tz],[ex,ey,ez],.3,.14,bark);blob(Ln,ex,ey-.3,ez,1.5+random()*.7,gr[0],.8);blob(Ln,ex,ey+.7,ez,1.7+random()*.6,gr[1],.8);blob(Ln,ex+(random()-.5),ey+1.6,ez+(random()-.5),1.2+random()*.5,gr[2],.8);}blob(Ln,tx,h*.9,tz,2.5,gr[1],.85);blob(Ln,tx,h*1.05+.8,tz,2.1,gr[2],.85);}
    function palm(x,z){const h=11+random()*3,bx=(random()-.5)*5,bz=(random()-.5)*5,pts=[];for(let i=0;i<=6;i++){const t=i/6;pts.push([x+bx*t*t,h*t,z+bz*t*t]);}for(let i=0;i<6;i++)limb(Ln,pts[i],pts[i+1],.62-.3*i/6,.62-.3*(i+1)/6,i%2?0x9a7a56:0x8a6c4b);const c=pts[6];for(let k=0;k<10;k++){const a=k*.628+random()*.2;put(Ln,frondG,k%2?0x5a9a58:0x6fae62,c[0],c[1],c[2],-.35,a,0,1+random()*.3,1,1);}for(let k=0;k<3;k++)blob(Ln,c[0]+Math.cos(k*2.1)*.5,c[1]-.5,c[2]+Math.sin(k*2.1)*.5,.38,0x7a5a2a,1);}
    function bush(x,z,sz,cols){for(let i=0;i<4;i++)blob(Ln,x+(random()-.5)*sz*1.4,sz*.55+random()*.3,z+(random()-.5)*sz*1.4,sz*(.7+random()*.4),cols[i%cols.length],.7);}
    function rock(x,z,sz,col){put(Ln,ico1,col,x,sz*.5,z,random(),random()*6,0,sz*1.2,sz*.7,sz,true,.1,.3);}
    function mesa(x,z,sc){const bands=random()<.5?[0xb9774f,0xc98660,0xd39870]:[0xc28a5e,0xd5a077,0xe0b088];let y=0,r=(5.5+random()*4)*sc;const r0=r,n=3+Math.floor(random()*3);for(let i=0;i<n;i++){const hh=(2.6+random()*4)*sc,rt=r*(.8+random()*.12);frust(Ln,rt,r,hh,x+(random()-.5)*.8,y+hh/2,z,bands[i%3],random()*3,.1);y+=hh;r=rt*.97;}frust(Ln,r*.94,r*.98,.5*sc,x,y+.25*sc,z,0xe6c89b,0,.06);for(let k=0;k<5;k++){const a=random()*6.28;rock(x+Math.cos(a)*r0*1.05,z+Math.sin(a)*r0*1.05,1+random()*1.6,bands[1]);}}
    function cactus(x,z){const h=3+random()*2.4,gc=0x5f9a58;limb(Ln,[x,0,z],[x,h,z],.38,.32,gc);blob(Ln,x,h+.05,z,.34,0x6eaa63,1.2);for(const sd of [-1,1]){if(random()<.3)continue;const ay=h*(.35+random()*.25),ax=x+sd*1.1;limb(Ln,[x,ay,z],[ax,ay,z],.22,.22,gc);limb(Ln,[ax,ay,z],[ax,ay+1+random(),z],.22,.2,gc);}}
    function railRun(side,off,step,mode){const len=curve.getLength(),n=Math.floor(len/step);let pp=null;for(let i=0;i<=n;i++){const fr2=(i/n)%1,p=curve.getPointAt(fr2),t=curve.getTangentAt(fr2),x=p.x-t.z*side*off,z=p.z+t.x*side*off,yaw=Math.atan2(t.x,t.z);if(mode===1)put(Lm,unitBox,0xcfd6d8,x,.55,z,0,yaw,0,.16,1.1,.16);else if(mode===0)put(Lm,unitBox,0x8a6240,x,.6,z,0,yaw,0,.2,1.2,.2);else{put(Lm,unitBox,0xc08a62,x,.45,z,0,yaw,0,1.3,.9,step*1.02);put(Lm,unitBox,0xd7a981,x,.95,z,0,yaw,0,1.5,.14,step*1.02);}if(pp&&mode<2){const dx=x-pp[0],dz=z-pp[1],l=Math.hypot(dx,dz),ya=Math.atan2(dx,dz),mx=(x+pp[0])/2,mz=(z+pp[1])/2;if(mode===1){put(Lm,unitBox,0xe9eef0,mx,.78,mz,0,ya,0,.07,.34,l+.1);put(Lm,unitBox,0x8c969a,mx,.6,mz,0,ya,0,.05,.08,l);}else{put(Lm,unitBox,0xa87b4f,mx,.92,mz,0,ya,0,.1,.18,l);put(Lm,unitBox,0x9a6f46,mx,.5,mz,0,ya,0,.1,.18,l);}}pp=[x,z];}}
    {const hc=new THREE.Color(cfg.mt).lerp(new THREE.Color(palette.sky),.3).getHex(),hillG=G('hill',()=>new THREE.IcosahedronGeometry(1,3));for(let i=0;i<18;i++){const a=i/18*6.283+random()*.3,r=250+random()*80,sc=trackIndex===1?[26,9,26]:[55+random()*45,trackIndex===2?30+random()*26:14+random()*16,45+random()*35];put(Ln,hillG,hc,Math.cos(a)*r,trackIndex===1?-1:-3,Math.sin(a)*r,0,random()*3,0,sc[0],sc[1],sc[2],true,.06,.1);}}
    for(let i=0;i<(trackIndex===2?42:100);i++){const x=(random()-.5)*430,z=(random()-.5)*430;if(near(x,z))continue;
      if(trackIndex===1&&Math.hypot(x,z)>177)continue;
      if(trackIndex===2){if(i%3===0)cactus(x,z);else if(i%3===1)mesa(x,z,.8+random()*.7);else rock(x,z,1.5+random()*2.5,[0xb47e5b,0xc5906b,0xd5a57e][i%3]);}
      else if(trackIndex===1&&i%2===0)palm(x,z);else{tree(x,z);if(random()<.6)bush(x+3,z+2,1.2+random(),[0x4f8a4a,0x6aa356,0x86b862]);}}
    {const len=curve.getLength(),n=Math.floor(len/10);for(let i=0;i<n;i++){const fr2=i/n,p=curve.getPointAt(fr2),t=curve.getTangentAt(fr2);for(const side of [-1,1]){if(random()<.35)continue;const off=16+random()*9,x=p.x-t.z*side*off,z=p.z+t.x*side*off;if(trackIndex===0)bush(x,z,1.4+random()*1.2,[0x4a8548,0x62a053,0x7cb15d]);else if(trackIndex===1){if(i%3===0)palm(x,z);else bush(x,z,1+random(),[0x6aa36a,0x8cc080,0xa7ce8d]);}else{if(random()<.5)rock(x,z,.8+random()*1.4,0xc5906b);else cactus(x,z);}}}}
    if(trackIndex===0){railRun(1,15,4.5,0);railRun(-1,15,4.5,0);}else if(trackIndex===1){railRun(1,13.5,4,1);railRun(-1,13.5,4,1);}else{railRun(1,14,2.4,2);railRun(-1,14,2.4,2);}
    if(trackIndex===0){const p=curve.getPointAt(.035),t=curve.getTangentAt(.035),n=new THREE.Vector3(-t.z,0,t.x),yaw=Math.atan2(t.x,t.z);for(const side of [-1,1]){const pos=p.clone().addScaledVector(n,side*30),hx=pos.x+t.x*1.8,hz=pos.z+t.z*1.8;limb(Lm,[pos.x,0,pos.z],[pos.x,26,pos.z],1,.5,0xf4f0e4);put(Lm,unitBox,0xe9e4d6,pos.x,26.4,pos.z,0,yaw,0,1.6,1.5,3.2);put(Lm,ico1,0xf4f0e4,hx,26.4,hz,0,0,0,.8,.8,.8,true);for(let b=0;b<3;b++){const th=b*2.094+side*.4,bl=12;put(Lm,unitBox,0xfaf7ee,hx+Math.sin(th)*n.x*bl/2,26.4+Math.cos(th)*bl/2,hz+Math.sin(th)*n.z*bl/2,0,yaw,th,.6,bl,.15);}}}
    if(trackIndex===1){for(let i=0;i<24;i++)put(Lm,unitBox,i%2?0xa58965:0x9a7f5d,-155+i*1.05,.5,-60,0,0,0,.95,.2,20);for(let i=0;i<6;i++)for(const sd of [-1,1])limb(Lm,[-155+i*4.6,-1.5,-60+sd*9.5],[-155+i*4.6,.4,-60+sd*9.5],.3,.3,0x6b5a40);{const p=curve.getPointAt(.52),t=curve.getTangentAt(.52),lx=p.x-t.z*55,lz=p.z+t.x*55;for(let i=0;i<5;i++)frust(Lm,4.2-(i+1)*.28,4.2-i*.28,5,lx,2.5+i*5,lz,i%2?0xe85d4a:0xfff3d8,0,.04);frust(Lm,3.6,3.6,.5,lx,25.3,lz,0x45524f);frust(Lm,1.5,1.5,2.4,lx,26.8,lz,0xfff1b0);frust(Lm,0,2.2,2,lx,28.9,lz,0xe85d4a);for(let k=0;k<5;k++){const a=k*1.3;rock(lx+Math.cos(a)*5.5,lz+Math.sin(a)*5.5,3+random()*2,0xb9b09c);}}}
    if(trackIndex===2){const p=curve.getPointAt(.045),t=curve.getTangentAt(.045),n=new THREE.Vector3(-t.z,0,t.x);for(const side of [-1,1]){const pos=p.clone().addScaledVector(n,side*38);mesa(pos.x,pos.z,1.5);}}
    for(let i=0;i<5;i++){const p=curve.getPointAt(i/5),t=curve.getTangentAt(i/5),yaw=Math.atan2(t.x,t.z),lc=(lx,lz)=>[p.x+lx*t.z+lz*t.x,p.z-lx*t.x+lz*t.z];
      for(const side of [-1,1]){const a=lc(side*11.5,0),fl=lc(side*9.5,0);frust(Lm,.32,.42,13,a[0],6.5,a[1],0xe8d7b4,0,.04);put(Lm,unitBox,0xcdbd9a,a[0],.35,a[1],0,yaw,0,1.4,.7,1.4);put(Lm,unitBox,palette.accent,fl[0],7.5,fl[1],0,yaw,0,3.5,1.9,.1);put(Lm,unitBox,0xf4ead2,fl[0],6.45,fl[1],0,yaw,0,3.5,.12,.14);}
      if(i===0){const c0=lc(0,0);put(Lm,unitBox,palette.accent,c0[0],13,c0[1],0,yaw,0,24,1,.9);put(Lm,unitBox,0xfff3d8,c0[0],11.6,c0[1],0,yaw,0,9,1.7,.2);for(let c=0;c<16;c++)for(let r=0;r<4;r++){const w=lc(-9+c*1.2,(r-1.5)*1.2);put(Lm,planeG,(c+r)%2?0xfff8e2:0x172931,w[0],.16,w[1],0,yaw,0);}}}
    {const p=curve.getPointAt(.004),t=curve.getTangentAt(.004),n=new THREE.Vector3(-t.z,0,t.x),yaw=Math.atan2(t.x,t.z),cols=[0xe8836b,0xf2b84b,0x7fb3e6,0xb99be8,0x52ae91,0xfff3d8],crowd=new THREE.InstancedMesh(new THREE.CylinderGeometry(.2,.3,.8,8),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.8}),160),heads=new THREE.InstancedMesh(ico1,new THREE.MeshStandardMaterial({color:0xe3b894,roughness:.7}),160),m4=new THREE.Matrix4(),col=new THREE.Color();let k=0;for(const side of [-1,1]){const base=p.clone().addScaledVector(n,side*22);const stand=new THREE.Mesh(new THREE.BoxGeometry(5,3,30),new THREE.MeshStandardMaterial({color:0xe9dcc0,roughness:.85}));stand.position.set(base.x,1.5,base.z);stand.rotation.y=yaw;stand.castShadow=true;stand.receiveShadow=true;scene.add(stand);const roof=new THREE.Mesh(new THREE.BoxGeometry(6.5,.4,31),new THREE.MeshStandardMaterial({color:palette.accent,roughness:.6}));roof.position.set(base.x,7,base.z);roof.rotation.y=yaw;roof.castShadow=true;scene.add(roof);for(const end of [-14,14]){const post=new THREE.Mesh(new THREE.BoxGeometry(.4,4,.4),new THREE.MeshStandardMaterial({color:0xe9dcc0}));const at=base.clone().addScaledVector(t,end);post.position.set(at.x,5,at.z);post.castShadow=true;scene.add(post);}for(let row=0;row!==2;row++)for(let i=0;i!==40;i++){const off=(i-19.5)*.72,lat=side*(row?1.2:-.6);const q=base.clone().addScaledVector(t,off).addScaledVector(n,lat),yy=3.5+row*.6+Math.random()*.1;m4.makeTranslation(q.x,yy,q.z);crowd.setMatrixAt(k,m4);crowd.setColorAt(k,col.set(cols[(i+row+k)%6]));m4.makeScale(.2,.22,.2).setPosition(q.x,yy+.62,q.z);heads.setMatrixAt(k,m4);k++;}}crowd.instanceMatrix.needsUpdate=true;crowd.instanceColor.needsUpdate=true;crowd.frustumCulled=false;heads.instanceMatrix.needsUpdate=true;heads.frustumCulled=false;scene.add(crowd);scene.add(heads);}
    for(const [chunks,mt] of [[Ln,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0,side:THREE.DoubleSide})],[Lm,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.6,metalness:.2})]])for(const L of chunks.values()){if(!L.p.length)continue;const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(L.p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(L.n,3));g.setAttribute('color',new THREE.Float32BufferAttribute(L.c,3));g.computeBoundingSphere();const o=new THREE.Mesh(g,mt);o.castShadow=true;o.receiveShadow=true;scene.add(o);}
    gate=finishBanner();gate(lapCount===1);
    // Freeze scenery, not the racers added later.
    scene.traverse(o=>{if(o.isMesh){o.updateMatrix();o.matrixAutoUpdate=false;}});
    const targetScene=scene;
    loadVillageKit().then(kit=>{if(generation!==sceneGeneration||trackIndex===2)return;for(let i=0;i<8;i++){const p=curve.getPointAt(i/8+.015),t=curve.getTangentAt(i/8+.015),n=new THREE.Vector3(-t.z,0,t.x);kit.place(targetScene,i%2?'building-small-a':'building-garage',p.x+n.x*37,0,p.z+n.z*37,12,Math.atan2(t.x,t.z)+Math.PI);}}).catch(error=>console.warn('Village decoration unavailable',error.message));
    const p0=curve.getPointAt(0),t0=curve.getTangentAt(0);camera.position.copy(p0).addScaledVector(t0,-20).setY(10);camera.lookAt(p0.clone().addScaledVector(t0,14).setY(1));
    if(container){container.dataset.track=String(trackIndex);container.dataset.trackName=cfg.name;}
  }

  /* ---------- 小地图 ---------- */
  function buildMinimap() {
    miniPts = [];
    for (let i = 0; i <= 200; i++) {
      const p = curve.getPointAt(i / 200);
      miniPts.push([p.x, p.z]);
    }
    const xs = miniPts.map(p => p[0]), zs = miniPts.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const pad = 15;
    miniPts = miniPts.map(([x, z]) => [
      pad + (x - minX) / (maxX - minX) * (140 - pad * 2),
      pad + (z - minZ) / (maxZ - minZ) * (140 - pad * 2),
    ]);
  }
  function toMini(x, z) {
    // 与 miniPts 同一套变换（用包围盒缓存）
    if (!toMini.box) {
      const pts = track().pts;
      const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
      toMini.box = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
    }
    const { minX, maxX, minZ, maxZ } = toMini.box;
    const pad = 15;
    return [pad + (x - minX) / (maxX - minX) * (140 - pad * 2), pad + (z - minZ) / (maxZ - minZ) * (140 - pad * 2)];
  }
  function drawMini() {
    if (!miniCtx) return;
    miniCtx.clearRect(0, 0, 140, 140);
    miniCtx.strokeStyle = '#b8b49a';
    miniCtx.lineWidth = 5;
    miniCtx.beginPath();
    miniPts.forEach(([x, z], i) => i ? miniCtx.lineTo(x, z) : miniCtx.moveTo(x, z));
    miniCtx.stroke();
    miniCtx.fillStyle='#25453e';miniCtx.fillRect(miniPts[0][0]-2,miniPts[0][1]-7,4,14);
    const dot = (mx, mz, color, r) => {
      miniCtx.fillStyle = color;
      miniCtx.beginPath();
      miniCtx.arc(mx, mz, r, 0, 7);
      miniCtx.fill();
    };
    for (const g of vGhosts) { const [x, z] = toMini(g.grp.position.x, g.grp.position.z); dot(x, z, 'rgba(255,255,255,0.4)', 1.6); }
    for (const [id, c] of cars) {
      const [x, z] = toMini(c.grp.position.x, c.grp.position.z);
      dot(x, z, id === myId ? '#337f69' : '#cc8d6b', id === myId ? 4 : 2.6);
    }
  }

  /* ---------- 每帧更新 ---------- */
  const tmpV = new THREE.Vector3();
  let lastT = 0;
  function tick(t) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
    lastT = t;

    // 真实玩家车：平滑逼近目标进度
    if (t - lastCull > 250) { lastCull = t; cull(); }
    const meC = cars.get(myId);
    let mx = 0, mz = 0, fx = 0, fz = 1;
    if (meC) { const mf = wrap(meC.frac), q = curve.getPointAt(mf), tn = curve.getTangentAt(mf); mx = q.x - tn.z * (meC.lane || 0); mz = q.z + tn.x * (meC.lane || 0); fx = tn.x; fz = tn.z; }
    for (const c of cars.values()) {
      c.frac += (c.target - c.frac) * Math.min(1, dt * 10);
      placeCar(c.grp, wrap(c.frac), c.lane);
      if (c.grp.userData.exhaust) c.grp.userData.exhaust.visible = c.id === myId && performance.now() < boostUntil;
      if (meC && c !== meC) {
        const dx = c.grp.position.x - mx, dz = c.grp.position.z - mz;
        const along = dx * fx + dz * fz, side = Math.abs(-dx * fz + dz * fx);
        let want = 1;
        if (along > -26 && along < 8 && side < 7) want = 0.22 + Math.min(1, Math.max(0, (side - 3) / 4)) * 0.5;
        fadeCar(c, want, dt);
      }
    }
    // ghost crowd
    const now = performance.now() / 1000;
    for (const g of vGhosts) {
      if (now < g.delay) { g.grp.visible = false; continue; }
      g.grp.visible = true;
      g.frac = Math.min(0.999, g.frac + g.cps * dt);
      placeCar(g.grp, g.frac);
    }

    // 相机追"我"
    const me = cars.get(myId);
    if (me) {
      gate(me.target>=lapCount-1);
      const frac = wrap(me.frac);
      const p = curve.getPointAt(frac);
      const tan = curve.getTangentAt(frac);
      const normal=new THREE.Vector3(-tan.z,0,tan.x);
      tmpV.copy(p).addScaledVector(tan,-20-driveGear*.35).addScaledVector(normal,me.lane||0).setY(10);
      camera.position.copy(tmpV);
      camera.lookAt(p.clone().addScaledVector(tan,14).addScaledVector(normal,(me.lane||0)*.6).setY(1.5));
    }
    if(pointer&&t-lastPick>=50){
      lastPick=t;for(const car of cars.values())car.grp.updateMatrixWorld();
      camera.updateMatrixWorld();pickCar();
    }
    if(t-lastShadow>=32){renderer.shadowMap.needsUpdate=true;lastShadow=t;}
    renderer.render(scene, camera);
    if(t-lastMini>=80){drawMini();lastMini=t;}
  }

  function placeCar(grp, frac, lane=0) {
    const p = curve.getPointAt(frac);
    const tan = curve.getTangentAt(frac);
    const normal=new THREE.Vector3(-tan.z,0,tan.x);
    grp.position.copy(p).addScaledVector(normal,lane).setY(0);
    grp.lookAt(grp.position.clone().add(tan));
  }

  /* ---------- 对外接口 ---------- */
  function init(containerEl,index=trackIndex) {
    stop();container = containerEl;trackIndex=Math.max(0,Math.min(2,Number(index)||0));
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ antialias: true,powerPreference:"high-performance" });
      renderer.domElement.addEventListener('pointermove',e=>{
        const r=renderer.domElement.getBoundingClientRect();
        pointer=ndc.set(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height);
      });
      renderer.domElement.addEventListener('pointerleave',()=>{pointer=null;selectCar(null);});
      renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
      renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;
      renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); stop(); window.toast?.('3D 画面已暂停，请退出后重试。', 5000); });
      buildCurve();
      buildScene();
      scene.userData.trackIndex=trackIndex;
      buildMinimap();
      window.addEventListener('resize', onResize);
    }
    if(scene&&scene.userData.trackIndex!==trackIndex){clearCars();disposeTree(scene);toMini.box=null;buildCurve();buildScene();buildMinimap();}
    scene.userData.trackIndex=trackIndex;resizeObserver?.disconnect();resizeObserver=new ResizeObserver(onResize);resizeObserver.observe(container);
    // 挂载画布（重复调用只会移动节点，不会重复创建）
    container.appendChild(renderer.domElement);
    onResize();
    // 倒计时元素是 r3d 的子节点，确保它保持在最上层
    const cd = document.getElementById('r-countdown');
    if (cd) container.appendChild(cd);
    // 小地图画布
    let mini = document.getElementById('minimap');
    if (!mini) {
      mini = document.createElement('canvas');
      mini.id = 'minimap';
      mini.width = 140; mini.height = 140;
      container.appendChild(mini);
    }
    miniCtx = mini.getContext('2d');
    startedAt = performance.now() / 1000;
    if (!raf) { lastT = 0; raf = requestAnimationFrame(tick); }
  }

  function onResize() {
    if (!renderer || !container) return;
    const w = container.clientWidth || 800, h = container.clientHeight || 400;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function clearCars() {
    selectCar(null);
    for (const c of cars.values()) { scene.remove(c.grp); disposeTree(c.grp); }
    for (const g of vGhosts) { scene.remove(g.grp); disposeTree(g.grp); }
    cars.clear(); roster.clear(); vGhosts = [];
  }

  const MAX_NEAR = 30, ROSTER_COLORS = [0xfa91cd,0xffce79,0xb396f7,0x91e9ba,0x81a9e8,0xf39d91,0xbcd8ed];
  const roster = new Map();   // every racer (data only, up to 1000+)
  let lastCull = 0;
  function dropCar(r) { if(selectedCar===r)selectCar(null);r.tag=null;if (r.grp) { scene.remove(r.grp); disposeTree(r.grp); r.grp = null; r.mats = null; r.alpha = null; } cars.delete(r.id); }
  /* Only the most relevant cars (me + nearest by track distance) own meshes. */
  function cull() {
    if (!scene) return;
    const me = roster.get(myId), mf = me ? me.frac : 0, want = new Set();
    if (me) want.add(me.id);
    if (roster.size <= MAX_NEAR) { for (const id of roster.keys()) want.add(id); }
    else {
      const arr = [...roster.values()].filter(r => r !== me);
      for (const r of arr) r._d = Math.abs(r.frac-mf-Math.round(r.frac-mf)) - (r.grp ? 0.01 : 0);
      arr.sort((a, b) => a._d - b._d);
      for (const r of arr) { if (want.size >= MAX_NEAR) break; want.add(r.id); }
    }
    for (const [id, r] of [...cars]) if (!want.has(id)) dropCar(r);
    let made = 0;
    for (const id of want) {
      const r = roster.get(id);
      if (!r || r.grp) continue;
      if (made++ >= 8) break;
      r.frac = r.target;
      r.grp = makeCar(r.color, false);
      r.grp.userData.carId=r.id;
      scene.add(r.grp);
      placeCar(r.grp, wrap(r.frac), r.lane);
      cars.set(r.id, r); const aura = r.grp.getObjectByName('aura');if(aura)aura.visible=r.me; r.grp.traverse(o => { if (o.isMesh && !r.me) o.castShadow = false; });
    }
    for (const r of roster.values()) if (!r.grp) r.frac = r.target;
  }

  /* players: Map (legacy) or array [{id,name,progress?,bot?}] */
  function setPlayers(players, myId_) {
    if (myId_ != null) myId = myId_;
    const list = players instanceof Map ? [...players.values()] : Array.isArray(players) ? players : []; const own = myId_ == null && list.find(p => p.me); if (own) myId = own.id;
    const seen = new Set();
    let ci = roster.size;
    for (const p of list) {
      seen.add(p.id);
      let r = roster.get(p.id);
      if (!r) {
        const isMe = p.id === myId, k = ci++;
        r = { id: p.id, name: p.name || '', bot: p.bot, me: isMe, color: isMe ? 0x4b9b83 : ROSTER_COLORS[k % 7], lane: isMe ? 0 : [-5.5, 5.5, -5.5, 5.5][k % 4], frac: 0, target: 0, grp: null, alpha: null };
        roster.set(p.id, r);
      } else if (p.name) r.name = p.name;
      if (typeof p.lane === 'number') r.lane = p.lane; if (typeof p.progress === 'number') r.target = Math.max(r.target, Math.min(lapCount, p.progress));
    }
    if (list.length) for (const [id, r] of [...roster]) if (!seen.has(id)) { dropCar(r); roster.delete(id); }
    cull();
  }

  function setProgress(id, frac) {
    const r = roster.get(id);
    if (r) r.target = Math.max(r.target || 0, Math.min(lapCount, frac));
  }

  /* Soft ghosting: cars overlapping or blocking the view of my car fade out. */
  function fadeCar(c, want, dt) {
    const a0 = c.alpha == null ? 1 : c.alpha;
    const a = a0 + (want - a0) * Math.min(1, dt * 8);
    if (c.alpha != null && Math.abs(a - a0) < 0.004) return;
    c.alpha = a;
    if (!c.mats) {
      const set = new Set();
      c.grp.traverse(o => { if(!o.isSprite&&o.name!=='aura')for (const m of [].concat(o.material || [])) set.add(m); });
      c.mats = [...set];
      for (const m of c.mats) { m.userData.o0 = m.opacity; m.userData.t0 = m.transparent; m.userData.d0 = m.depthWrite; }
    }
    const on = a < 0.99;
    for (const m of c.mats) { const tr = on || m.userData.t0; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } m.opacity = m.userData.o0 * (on ? a : 1); m.depthWrite = m.userData.d0; }
  }
  /* 可选视觉车流；比赛入口不生成额外虚影 */
  function setGhostCrowd(n) {
    for (const g of vGhosts) { scene.remove(g.grp); disposeTree(g.grp); }
    vGhosts = [];
    const now = performance.now() / 1000;
    for (let i = 0; i < n; i++) {
      const grp = makeCar(CAR_COLORS[i % CAR_COLORS.length], true);
      scene.add(grp);
      vGhosts.push({
        grp, frac: 0,
        cps: (12 + Math.random() * 45) / 60 / 30,   // 假设 30 字文本 → 每秒推进的进度比例
        delay: now + Math.random() * 8,
      });
    }
  }

  function setTrackLength(chars) {
    lapCount=Math.max(1,chars);gate?.(lapCount===1);
    // 虚影速度按真实文本长度换算
    for (const g of vGhosts) g.cps = (12 + Math.random() * 45) / 60 / Math.max(10, chars);
  }

  /* 切换地图（重建场景，不影响渲染器） */
  function setTrack(index) {
    const i = Math.min(TRACKS.length - 1, Math.max(0, index | 0));
    const changed = i !== trackIndex || !scene;
    trackIndex = i;
    if (!renderer) { buildCurve(); return; }
    if (!changed) return;
    clearCars();
    disposeTree(scene);
    toMini.box = null;
    buildCurve();
    buildScene();
    buildMinimap();scene.userData.trackIndex=trackIndex;
    onResize();
    renderer.render(scene,camera);
  }

  function stop() {
    pointer=null;selectCar(null);
    if (raf) cancelAnimationFrame(raf);
    raf = null;
  }

  function stats(){return {roster:roster.size,cars:cars.size,calls:renderer?renderer.info.render.calls:0,triangles:renderer?renderer.info.render.triangles:0};} function setDrive(gear,correct){driveGear=gear;if(!gear)boostUntil=0;if(correct&&gear>2)boostUntil=performance.now()+500;}
  return { init, stats, setDrive, setPlayers, setProgress, setGhostCrowd, setTrackLength, setTrack, stop, clearCars, trackNames: TRACKS.map(t => t.name) };
})();

export {Race3D};
