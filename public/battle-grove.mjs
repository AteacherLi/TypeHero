import * as T from 'three';

// Profiles use |z| so both armies have identical slopes and level tower pads.
// Heights include the existing 1.8 ground baseline. The first bridge keeps
// exactly the profile used by moba.js before height sampling was exported.
const profiles = {
  2: [[0, .6], [16, .6], [26, 1.6], [36, 1.6], [48, 0], [66, 0], [76, .8], [88, .8]],
  3: [[0, 0], [12, 0], [24, 3], [36, 3], [50, 7], [68, 7], [78, 10], [88, 10]]
};

function groveLevel(level) {
  const value = Number(level);
  return [1, 2, 3].includes(value) ? value : 1;
}

export function groveHeight(level = 1, z = 0) {
  const distance = Math.abs(Number.isFinite(z) ? z : 0);
  const profile = profiles[groveLevel(level)];
  if (!profile) return 1.8 + (distance < 9 ? 1.18 * Math.cos(distance * Math.PI / 18) : 0);
  for (let i = 1; i < profile.length; i++) {
    const [end, height] = profile[i];
    const [start, previous] = profile[i - 1];
    if (distance <= end) return 1.8 + previous + (height - previous) * (distance - start) / (end - start);
  }
  return 1.8 + profile.at(-1)[1];
}

const seasons=[
  {sky:0x535085,earth:0x59537a,leaves:[0x7761ae,0xab7bca,0x9674cc,0xde9ad2,0x68579f],river:0x21bcb3,stone:[0xa39aa9,0xb6abba,0xa496b5],bloom:0xffdc84},
  {sky:0x427692,earth:0x417971,leaves:[0x398876,0x53b596,0x8aca95,0xb2d286,0x3c948e],river:0x2899c2,stone:[0x9daaaa,0xacbdb8,0x9fb9bc],bloom:0xffedb3},
  {sky:0x745276,earth:0x7b5260,leaves:[0xca635d,0xf5955f,0xd64663,0xffbc68,0x973e61],river:0x4f8faf,stone:[0xbd9481,0xcbac96,0xb4908c],bloom:0xffbc5a}
];

const soloBackdropCache=new Map();
function soloBackdrop(level){
  if(soloBackdropCache.has(level))return soloBackdropCache.get(level);
  const palette=[
    {sky:['#313f69','#b78db4','#f7bd87'],ridge:['#766389','#544e74','#39485b'],leaf:['#4b655c','#778268','#bd8a70'],glow:'#ffe3a1'},
    {sky:['#376484','#b9d6c9','#f3e3b7'],ridge:['#668f91','#527974','#315c62'],leaf:['#456e55','#7e9860','#b6aa72'],glow:'#fff0ba'},
    {sky:['#593d57','#d28c73','#f3bb7c'],ridge:['#805567','#955951','#4e484d'],leaf:['#73504d','#ae5c4f','#dc985d'],glow:'#ffd587'}
  ][level-1];
  const canvas=document.createElement('canvas');canvas.width=1536;canvas.height=768;
  const c=canvas.getContext('2d');c.scale(1,.75);
  const sky=c.createLinearGradient(0,0,0,1024);sky.addColorStop(0,palette.sky[0]);sky.addColorStop(.53,palette.sky[1]);sky.addColorStop(1,palette.sky[2]);c.fillStyle=sky;c.fillRect(0,0,1536,1024);
  const sun=c.createRadialGradient(1080,270,8,1080,270,275);sun.addColorStop(0,palette.glow+'bd');sun.addColorStop(.3,palette.glow+'52');sun.addColorStop(1,palette.glow+'00');c.fillStyle=sun;c.fillRect(790,0,580,550);
  function ridge(base,amplitude,seed,color){c.beginPath();c.moveTo(0,1024);c.lineTo(0,base);for(let x=0;x<=1536;x+=16){const wave=Math.sin(x*.0051+seed)*.48+Math.sin(x*.0127+seed*2)*.24+Math.sin(x*.0022+seed*3)*.28;c.lineTo(x,base+wave*amplitude);}c.lineTo(1536,1024);c.closePath();c.fillStyle=color;c.fill();}
  ridge(570,180,1.2,palette.ridge[0]);ridge(684,142,3.8,palette.ridge[1]);ridge(790,115,5.4,palette.ridge[2]);
  const mist=c.createLinearGradient(0,580,0,980);mist.addColorStop(0,'#e9f0d900');mist.addColorStop(.55,'#e9f0d930');mist.addColorStop(1,'#e9f0d990');c.fillStyle=mist;c.fillRect(0,560,1536,464);
  let seed=900+level;const rand=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  for(let band=0;band<3;band++){
    const ground=760+band*125,spacing=46-band*5;
    for(let x=-30;x<1600;x+=spacing){const h=(70+rand()*125)*(band===0?.68:1),width=42+rand()*35,baseX=x+rand()*20;c.fillStyle=palette.leaf[band];c.beginPath();c.moveTo(baseX-width*.52,ground);c.lineTo(baseX-width*.52,ground-h*.45);for(let n=0;n<6;n++){const y=ground-h*(.35+n*.105),half=width*(.4-n*.045);c.lineTo(baseX-half,y);c.lineTo(baseX,y-h*(.57+n*.105));c.lineTo(baseX+half,y);}c.lineTo(baseX+width*.52,ground);c.closePath();c.fill();}
  }
  for(let i=0;i<42;i++){const x=rand()*1536,y=540+rand()*360,r=3+rand()*18;c.globalAlpha=.08+rand()*.14;c.fillStyle=i%2?palette.glow:'#eff7dd';c.beginPath();c.ellipse(x,y,r,r*.38,rand()*.8,0,Math.PI*2);c.fill();}c.globalAlpha=1;
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.mapping=T.EquirectangularReflectionMapping;texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter;soloBackdropCache.set(level,texture);return texture;
}

export function buildGrove(scene,level=1,reduced=false,flatBackdrop=false){
  level=groveLevel(level);
  const p=seasons[level-1]||seasons[0],world=new T.Group(),dummy=new T.Object3D(),color=new T.Color();
  let seed=2148+level;
  const rand=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  const pick=list=>list[Math.floor(rand()*list.length)];
  scene.add(world);scene.background=flatBackdrop?soloBackdrop(level):new T.Color(p.sky);scene.fog=new T.Fog(p.sky,230,445);
  scene.add(new T.HemisphereLight(0xfff2fd,p.earth,1.7));
  const sun=new T.DirectionalLight(0xffedcf,2.5);
  sun.position.set(-52,106,40);sun.castShadow=true;sun.shadow.mapSize.set(flatBackdrop?1024:1536,flatBackdrop?1024:1536);
  Object.assign(sun.shadow.camera,{left:-100,right:100,top:105,bottom:-105,near:1,far:250});
  sun.shadow.normalBias=.055;sun.shadow.bias=-.0003;scene.add(sun);
  const lists=new Map();
  world.name=['','暮星渡口','碧林防线','赤枫高地'][level];
  world.userData.level=level;
  const add=(kind,tint,x,y,z,w,h,d,ry=0,rz=0,rx=0)=>{
    dummy.position.set(x,y,z);dummy.rotation.set(rx,ry,rz);dummy.scale.set(w,h,d);dummy.updateMatrix();
    if(!lists.has(kind))lists.set(kind,[]);
    lists.get(kind).push([dummy.matrix.clone(),tint]);
  };
  const box=(...a)=>add('block',...a);
  if(level===1){
  // Moat, shoulders and continuous fields behind the road.
  add('water',p.river,0,.45,0,550,.95,19);
  for(const side of [-1,1]){
    box(p.earth,0,-1,side*154,550,4.4,290);
    box(0x504454,0,1.19,side*49,21,.35,80);
    for(let i=0;i<19;i++)for(let k=-2;k<=2;k++){
      const z=side*(11.12+i*4.24);
      box(pick(p.stone),k*3.96,1.47,z,3.85,.32,4.13,(rand()-.5)*.031);
      if(rand()<.36)box(0xe6c69c,k*3.96,1.644,z,1.5,.025,.12);
    }
    for(let i=0;i<32;i++)box(i%5===0?0xe2bc78:0x7f6e83,side*10.4,1.57,-87+i*5.6,1,.47,5.4);
    for(let i=0;i<(flatBackdrop?28:110);i++){
      const x=(rand()-.5)*224;if(Math.abs(x)<11)continue;
      add('rock',pick([0x52495d,0x837589,0x6b606f]),x,1.04,side*(8.9+rand()),.8+rand()*1.9,.5+rand(),.7+rand(),rand()*6);
    }
    // Trees along a staggered grid keep the path clear, with silhouettes
    // receding towards the border and a second, lighter layer of foliage.
    const groveRows=flatBackdrop?2:14,groveColumns=flatBackdrop?[-12,-4,4,12]:Array.from({length:27},(_,i)=>i-13);
    for(let i=0;i<groveRows;i++)for(const j of groveColumns){
      const x=side*(21+i*9+rand()*5),z=j*9+rand()*5-2.5;
      if(Math.abs(z)<13||rand()<.12)continue;
      const r=(.7+rand()*.55)*(i===0?.78:1);
      add('trunk',0x513e4d,x,4*r,z,.94*r,8*r,.94*r);
      add('rock',0x38364b,x,1.18,z,5*r,.18,4.3*r,rand()*5);
      const tint=pick(p.leaves);
      for(let n=0;n<4;n++){
        const a=n*2.094+x,dx=n===3?0:Math.cos(a)*2.85*r,dz=n===3?0:Math.sin(a)*2.85*r;
        add('leaf',n===3?pick(p.leaves):tint,x+dx,(n===3?11.8:8)*r,z+dz,4.35*r,4*r,4.35*r,a,.28*rand());
      }
    }
    for(let i=0;i<(flatBackdrop?40:170);i++){
      const z=rand()*180-90,x=side*(12+rand()*13);if(Math.abs(z)<10)continue;
      add('rock',pick(p.leaves),x,1.32,z,.52+rand(),.4+rand()*.7,.7,rand()*5);
      if(i%2)add('light',p.bloom,x,2.2,z,.26,.44,.26);
    }
    for(const z of [-73,-47,-22,-10,10,22,47,73]){
      const x=side*12.3;
      box(0x514458,x,3,z,.65,4,.65);box(0xc29b6a,x,4.8,z,1.7,.3,1.7);
      add('light',0xffd180,x,5.65,z,.8,1.35,.8);
      box(0x484466,x,6.7,z,1.7,.35,1.7,Math.PI*.25);
    }
    for(let i=0;i<16;i++){
      const z=i*1.12-8.4,y=1.5+Math.cos(z*Math.PI/18)*1.18;
      box(0xf1dbaf,side*5.05,y,z,10.02,.58,1.09);
      box(0xa58069,side*10.45,y+.91,z,.55,.42,1.15);
      if(i%3===0){
        box(0xffdfb1,side*10.45,y+.85,z,1,2.4,1);
        add('light',p.bloom,side*10.45,y+2.4,z,.55,.7,.55);
      }
    }
    for(let i=0;i<130;i++){
      add('light',0x9ef7e0,side*(13+rand()*120),.954,rand()*15-7.5,rand()*1.5+.15,.022,.07);
    }
  }
  }else{
    buildLandTerrain(world,level,reduced,p,rand,pick,add,box,flatBackdrop);
  }
  const geo={block:new T.BoxGeometry(),water:new T.BoxGeometry(),rock:new T.DodecahedronGeometry(1),trunk:new T.CylinderGeometry(.6,1,1,6),leaf:new T.IcosahedronGeometry(1,1),light:new T.OctahedronGeometry()};
  for(const [kind,items] of lists){
    const material=kind==='light'?new T.MeshBasicMaterial({toneMapped:false}):new T.MeshStandardMaterial({roughness:kind==='water'?.26:.91,flatShading:true});
    const m=new T.InstancedMesh(geo[kind],material,items.length);
    items.forEach(([matrix,tint],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,color.setHex(tint));});
    m.name='grove:'+kind;m.castShadow=['block','leaf','trunk'].includes(kind);m.receiveShadow=kind!=='light';world.add(m);
  }
  const motes=new T.BufferGeometry(),a=[];
  for(let i=0;i<(flatBackdrop?72:reduced?80:250);i++){
    const z=rand()*175-87;
    a.push((i%2?1:-1)*(12+rand()*38),groveHeight(level,z)+rand()*11,z);
  }
  motes.setAttribute('position',new T.Float32BufferAttribute(a,3));
  const dust=new T.Points(motes,new T.PointsMaterial({color:p.bloom,size:.33,transparent:true,opacity:.85,depthWrite:false,toneMapped:false}));
  world.add(dust);
  return {world,update(t){if(!reduced){dust.position.set(Math.sin(t*.6)*2,Math.sin(t*.8)*.7,Math.cos(t*.55)*1.4);dust.material.opacity=.68+.24*Math.sin(t*1.8);}}};
}

function buildLandTerrain(world,level,reduced,p,rand,pick,add,box,flatBackdrop=false){
  const highland=level===3;
  const height=z=>groveHeight(level,z);
  const landmark=new T.Group();
  landmark.name=highland?'landmark:maple-cliffs':'landmark:ancient-tree-camp';
  world.add(landmark);

  // A shared vertex grid makes slopes continuous, including the shoulders.
  // The lane stays exactly x=-10..10 and z=-88..88, with no scenic obstacles.
  const surface=(name,xs,zs,sample,tint)=>{
    const positions=[],indices=[];
    for(const z of zs)for(const x of xs)positions.push(x,sample(x,z),z);
    for(let row=0;row<zs.length-1;row++)for(let column=0;column<xs.length-1;column++){
      const a=row*xs.length+column,b=a+1,c=a+xs.length,d=c+1;
      indices.push(a,c,b,b,c,d);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color:tint,roughness:.96,flatShading:true}));
    mesh.name=name;mesh.receiveShadow=true;world.add(mesh);
    return mesh;
  };
  const laneZ=Array.from({length:177},(_,i)=>i-88);
  const terrainZ=[-160,...laneZ,160];
  const sideHeight=(x,z)=>highland
    ?height(z)-.12-Math.min(4,Math.max(0,Math.abs(x)-14)*.23)+Math.max(0,Math.abs(x)-50)*.065
    :height(z)-.12+Math.max(0,Math.abs(x)-16)*.018;
  surface('terrain:lane',[-10,0,10],laneZ,(_,z)=>height(z),highland?0xb59a87:0xa7b496);
  for(const side of [-1,1]){
    const shoulderX=highland?[10,14,14+4/.23,50,90,150]:[10,16,22,45,90,150];
    const xs=side<0?shoulderX.map(x=>-x).reverse():shoulderX;
    surface('terrain:shoulder:'+side,xs,terrainZ,sideHeight,p.earth);
  }
  surface('terrain:lane-ends',[-10,10],[-160,-88],(_,z)=>height(z),p.earth);
  surface('terrain:lane-end-north',[-10,10],[88,160],(_,z)=>height(z),p.earth);

  // Paving joints follow every ramp. No transverse geometry crosses the lane.
  for(let z=-87;z<88;z+=2){
    const y=height(z),slope=(height(z+1)-height(z-1))/2;
    for(const x of [-6,0,6]){
      box(highland?0xdec5a0:0xd0d1b0,x,y+.008,z,2.3,.016,.07);
    }
    for(const side of [-1,1]){
      add('block',pick(p.stone),side*10.55,y-.09,z,.9,.28,2.02,0,0,-Math.atan(slope));
    }
  }


  // Keep the framing readable from the follow camera, even at minimum zoom.
  for(const side of [-1,1]){
    if(highland){
      // Tiered basalt retaining walls beside each climb.
      for(let z=-72;z<=72;z+=4){
        const y=height(z),pad=side*12.3;
        const tier=Math.min(3,Math.floor((y-1.8)/2));
        if(tier===0)continue;
        for(let i=0;i<tier;i++){
          box(i%2?0xa46248:0x75404a,pad+side*i*.65,y+.5+i*.86,z,2.4,.95,3.94);
        }
        box(0xe4b77a,pad+side*(tier-1)*.65,y+.55+tier*.86,z,2.65,.42,3.94);
      }
      for(const z of [-38,-19,19,38]){
        const x=side*12.1,y=height(z);
        add('trunk',0x56383a,x,y+4.4,z,.26,9,.26);
        box(0xa32a37,x,y+7.5,z+1.6,.19,2.6,3.2);
        box(0xffcb65,x,y+7.5,z+1.6,.22,1.3,1.3,0,0,.785);
        add('light',0xffc763,x,y+9.2,z,.36,.78,.36);
      }
    }else{
      // Staggered split-log fences, mushrooms and lamps along the forest path.
      for(let z=-71;z<=71;z+=5){
        if(Math.abs(z)<5||Math.abs(z)%25>17)continue;
        const x=side*12.2,y=height(z);
        for(const offset of [-2.27,2.27]){
          add('trunk',0x714832,x,y+1,z+offset,.38,2.55,.38);
          add('rock',0x93bd69,x,y+2.35,z+offset,.57,.27,.54);
        }
        for(const h of [.65,1.52])box(0xb78a58,x,y+h,z,.35,.37,4.6);
        for(let k=0;k<3;k++){
          const mx=x+side*(1.6+k),mz=z+k-1,my=sideHeight(mx,mz),s=k===1?1.18:.78;
          add('trunk',0xf3daa8,mx,my+.63*s,mz,.35*s,1.3*s,.35*s);
          add('rock',k===1?0xdc6138:0xffae51,mx,my+1.22*s,mz,s,.54*s,s);
          add('light',0xffedb3,mx,my+1.74*s,mz,.19,.09,.19);
        }
      }
    }
  }

  const tree=(x,z,scale,ancient=false,ground=sideHeight(x,z))=>{
    const y=ground,trunk=highland?0x654039:0x4b5840;
    add('trunk',trunk,x,y+4*scale,z,scale*(ancient?1.9:.8),8*scale,scale*(ancient?1.9:.8));
    for(let n=0;n<4;n++){
      const angle=n*Math.PI*2/3,offset=n===3?0:2.6*scale;
      add('leaf',pick(p.leaves),x+Math.cos(angle)*offset,y+(n===3?11:8)*scale,z+Math.sin(angle)*offset,4.2*scale,3.5*scale,4.2*scale,angle);
    }
    if(ancient)for(let n=0;n<6;n++){
      const angle=n*Math.PI/3;
      add('rock',0x5c6749,x+Math.cos(angle)*4,y+.7,z+Math.sin(angle)*4,3.8,1,1.1,angle);
    }
  };
  for(const side of [-1,1]){
    const rows=flatBackdrop?2:reduced?7:11;
    const columns=flatBackdrop?[-9,-3,3,9]:Array.from({length:25},(_,i)=>i-12);
    for(let row=0;row<rows;row++)for(const column of columns){
      const x=side*(24+row*9+rand()*4),z=column*10+rand()*4-2;
      const inLandmark=side<0&&Math.abs(z)<23&&Math.abs(x+43)<20;
      if(inLandmark||rand()<(highland?.37:.07))continue;
      tree(x,z,highland?.65+rand()*.4:.8+rand()*.45);
    }
    for(let i=0;i<(flatBackdrop?24:reduced?60:130);i++){
      const x=side*(14+rand()*14),z=rand()*176-88,y=sideHeight(x,z);
      add('rock',pick(highland?p.stone:p.leaves),x,y+.3,z,.7+rand(),.5+rand()*.6,.8+rand(),rand()*6);
    }
  }

  if(!highland){
    // The ancient tree and raised boardwalk sit beside a forest clearing.
    tree(-43,0,2.1,true);
    for(let z=-18;z<=18;z+=1.5){
      const y=sideHeight(-29,z)+1.15;
      box(0x9a8054,-29,y,z,5,.25,1.42);
      for(const x of [-31.5,-26.5]){
        box(0x6c6548,x,y+.65,z,.2,.2,1.6);
        if(z%6===0)box(0x706344,x,y-.1,z,.28,2.1,.28);
      }
    }
    for(let x=-48;x<=-29;x+=1.5){
      const y=sideHeight(x,0)+1.15;
      box(0xa28a5a,x,y,0,1.45,.25,4.8);
    }
    for(const [x,z] of [[35,-42],[-37,43]]){
      const y=sideHeight(x,z);
      box(0x675940,x,y+.25,z,12,.5,11);
      // A pitched canvas roof with both ends open.
      for(const side of [-1,1]){
        box(0xc4c792,x+side*2,y+3.1,z,5,.18,7,0,-side*Math.PI/5);
        for(const end of [-1,1])box(0x685b42,x+side*4,y+1.7,z+end*3,.22,3.4,.22);
      }
      for(let i=0;i<3;i++)box(0x8b7149,x+7,y+.6+i*.8,z-3,1.8,.75,2.2);
      add('light',0xffdf88,x-7,y+1.2,z,.5,1.1,.5);
      box(0x625638,x-7,y+.6,z,.2,1.2,.2);
    }
    const marker=new T.Object3D();marker.name='landmark:ancient-tree';marker.position.set(-43,sideHeight(-43,0),0);landmark.add(marker);
    const walk=new T.Object3D();walk.name='landmark:boardwalk';walk.position.set(-29,sideHeight(-29,0)+1.15,0);landmark.add(walk);
  }else{
    // Terraced cliff masses expose vertical faces beside the continuous ramps.
    for(const side of [-1,1])for(const z of [-82,-60,-30,30,60,82]){
      const top=height(z),x=side*(29+(Math.abs(z)>50?4:0));
      box(0x795a59,x,top/2-1,z,21,top+2,15);
      box(0xc49c7b,x,top+.22,z,22,.45,16);
      for(let i=0;i<3;i++){
        box(i%2?0x936a60:0x664c50,x+side*(i*2-2),top-1-i*1.5,z-7.6,.65,.45,1);
      }
      tree(x,z,1.05,false,top+.445);
    }
    // Broken standing stones mark the central pass without narrowing it.
    for(const side of [-1,1]){
      const x=side*18,y=sideHeight(x,0);
      box(0x9c7b70,x,y+3.2,0,2.6,6.4,3.6,side*.12,side*.06);
      box(0xe2be91,x,y+5.8,0,3.2,.4,4,side*.12);
      add('light',0xffae61,x,y+4.6,-1.84,.5,.8,.15);
    }
    const summit=new T.Object3D();summit.name='landmark:summit';summit.position.set(0,height(82),82);landmark.add(summit);
  }
}
