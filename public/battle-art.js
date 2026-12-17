/* Sunlit Kingdoms — original ivory, jade and terracotta art direction. */
import * as THREE from 'three';
import {bindHumanoid} from './battle-character.js';
export {getHumanoidRig,setHumanoidAppearance,equipHumanoidSlot,HUMANOID_RIG_VERSION,HUMANOID_SLOTS} from './battle-character.js';
export const PALETTE={blue:0x258e94,red:0xde795c,ivory:0xfff0cf,stone:0xe4cda6,gold:0xd7ad59,leaf:0x83b889};
export const seeded=(seed=83)=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
const mats=new Map(),geos=new Map();
function mat(color,options={}){const {physical,...rest}=options,key=color+JSON.stringify(options);if(!mats.has(key))mats.set(key,new (physical?THREE.MeshPhysicalMaterial:THREE.MeshStandardMaterial)({color,roughness:.83,metalness:.02,...rest}));return mats.get(key);}
function geo(key,factory){if(!geos.has(key))geos.set(key,factory());return geos.get(key);}
function mesh(parent,g,color,x=0,y=0,z=0,options={}){const m=new THREE.Mesh(g,mat(color,options));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function box(p,w,h,d,c,x,y,z,o){return mesh(p,geo(['box',w,h,d].join(),()=>new THREE.BoxGeometry(w,h,d)),c,x,y,z,o);}
function cyl(p,rt,rb,h,n,c,x,y,z,o){const seg=Math.max(24,n||12);return mesh(p,geo(['cyl',rt,rb,h,seg].join(),()=>new THREE.CylinderGeometry(rt,rb,h,seg,1)),c,x,y,z,o);}
function orb(p,r,c,x,y,z){return mesh(p,geo('orb'+r,()=>new THREE.SphereGeometry(r,28,18)),c,x,y,z);}
function cone(p,r,h,n,c,x,y,z){const seg=Math.max(24,n||8);return mesh(p,geo(['cone',r,h,seg].join(),()=>new THREE.ConeGeometry(r,h,seg,2)),c,x,y,z);}
function curveTube(parent,points,r,color){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));return mesh(parent,new THREE.TubeGeometry(curve,24,r,6,false),color);}
function disk(p,r,c,x,y,z,o){const m=mesh(p,geo('disk'+r,()=>new THREE.CircleGeometry(r,32)),c,x,y,z,o);m.rotation.x=-Math.PI/2;return m;}
export function disposeArt(scene){const geometries=new Set(),materials=new Set();scene?.traverse(o=>{if(o.isLight)o.shadow?.dispose();if(o.isInstancedMesh)o.dispose();if(o.isSkinnedMesh&&o.skeleton)o.skeleton.dispose();if(o.geometry)geometries.add(o.geometry);for(const m of [].concat(o.material||[]))materials.add(m);});geometries.forEach(g=>g.dispose());materials.forEach(m=>{m.map?.dispose();m.dispose();});mats.clear();geos.clear();}
function roof(p,r,h,color,x,y,z){const cap=cone(p,r,h,6,color,x,y,z);const rim=cyl(p,r*1.04,r*1.04,.3,12,PALETTE.gold,x,y-h/2,z);return cap;}
// Stone citadel and watchtower: masonry is baked once into shared per-material geometries.
const SBOX=()=>geo('s:box',()=>new THREE.BoxGeometry(1,1,1));
const SCYL=(rt,rb,h,n,open)=>geo('s:cyl:'+[rt,rb,h,n,open?1:0].join(),()=>new THREE.CylinderGeometry(rt,rb,h,n,1,!!open));
const SCYZ=(r,h,n)=>geo('s:cyz:'+[r,h,n].join(),()=>{const g=new THREE.CylinderGeometry(r,r,h,n,1);g.rotateX(Math.PI/2);return g;});
const SSPH=(r,w,h)=>geo('s:sph:'+[r,w,h].join(),()=>new THREE.SphereGeometry(r,w,h));
const STOR=(R,t,rs,ts)=>geo('s:tor:'+[R,t,rs,ts].join(),()=>new THREE.TorusGeometry(R,t,rs,ts));
const SCON=(r,h,n)=>geo('s:con:'+[r,h,n].join(),()=>new THREE.ConeGeometry(r,h,n,1));
const polar=(r,a)=>[Math.sin(a)*r,Math.cos(a)*r];
function baker(){
  const slots={},M=new THREE.Matrix4(),Q=new THREE.Quaternion(),E=new THREE.Euler(),P=new THREE.Vector3(),S=new THREE.Vector3(),C=new THREE.Color();
  return {
    add(slot,src,color,x,y,z,o={}){
      E.set(o.rx||0,o.ry||0,o.rz||0);Q.setFromEuler(E);P.set(x,y,z);S.set(o.sx??1,o.sy??1,o.sz??1);M.compose(P,Q,S);
      const g=src.index?src.toNonIndexed():src.clone();g.applyMatrix4(M);if(o.flat)g.computeVertexNormals();
      const s=slots[slot]||(slots[slot]={p:[],n:[],u:[],c:[]}),pa=g.attributes.position,na=g.attributes.normal,ua=g.attributes.uv;
      C.set(color);if(o.k)C.multiplyScalar(o.k);
      for(let i=0;i<pa.count;i++){s.p.push(pa.getX(i),pa.getY(i),pa.getZ(i));s.n.push(na.getX(i),na.getY(i),na.getZ(i));s.u.push(ua.getX(i),ua.getY(i));s.c.push(C.r,C.g,C.b);}
      g.dispose();
    },
    build(slot){const s=slots[slot],g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(s.p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(s.n,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(s.u,2));g.setAttribute('color',new THREE.Float32BufferAttribute(s.c,3));g.computeBoundingSphere();return g;}
  };
}
function ashRect(b,hw,hd,y0,rows,ch,th,cols,rng,mortar){
  b.add('stone',SBOX(),mortar,0,y0+rows*ch/2,0,{sx:2*hw-.24,sy:rows*ch,sz:2*hd-.24});
  for(let k=0;k<rows;k++){
    const y=y0+(k+.5)*ch,col=cols[k%cols.length],odd=k%2;
    const run=(len,place)=>{const n=Math.max(2,Math.round(len/1.3)),bw=len/n,e=[];if(odd){e.push(0);for(let i=0;i<n;i++)e.push((i+.5)*bw);e.push(len);}else for(let i=0;i<=n;i++)e.push(i*bw);for(let i=0;i<e.length-1;i++){const w=e[i+1]-e[i];if(w>.25)place((e[i]+e[i+1])/2-len/2,w*.95);}};
    for(const s of [-1,1]){
      run(2*hw,(u,w)=>b.add('stone',SBOX(),col,u,y,s*(hd-th/2),{sx:w,sy:ch*.94,sz:th,k:.9+rng()*.2}));
      run(2*hd-2*th,(u,w)=>b.add('stone',SBOX(),col,s*(hw-th/2),y,u,{sx:th,sy:ch*.94,sz:w,k:.9+rng()*.2}));
    }
  }
}
function ashRing(b,r,y0,rows,ch,th,cols,rng,mortar,cx=0,cz=0,batter=0){
  const n=Math.max(10,Math.round(Math.PI*2*r/1.25));
  b.add('stone',SCYL(r-.14,r-.14+rows*batter,rows*ch,16,true),mortar,cx,y0+rows*ch/2,cz);
  for(let k=0;k<rows;k++){
    const rr=r+(rows-1-k)*batter,off=k%2?.5:0,col=cols[k%cols.length];
    for(let i=0;i<n;i++){const a=(i+off)/n*Math.PI*2,[px,pz]=polar(rr-th/2,a);b.add('stone',SBOX(),col,cx+px,y0+(k+.5)*ch,cz+pz,{ry:a,sx:Math.PI*2*rr/n*.93,sy:ch*.94,sz:th,k:.9+rng()*.2});}
  }
}
function merlonsRing(b,cx,cz,r,y,n,w,h,d,col,rng){
  for(let i=0;i<n;i++){const a=i/n*Math.PI*2,[px,pz]=polar(r,a);b.add('stone',SBOX(),col,cx+px,y+h/2,cz+pz,{ry:a,sx:w,sy:h,sz:d,k:.92+rng()*.14});b.add('trim',SBOX(),0xd9bd7b,cx+px,y+h+.04,cz+pz,{ry:a,sx:w*1.12,sy:.08,sz:d*1.12});}
}
function merlonsRect(b,hw,hd,y,pitch,w,h,d,col,rng){
  const put=(x,z,sx,sz)=>{b.add('stone',SBOX(),col,x,y+h/2,z,{sx,sy:h,sz,k:.92+rng()*.14});b.add('trim',SBOX(),0xd9bd7b,x,y+h+.04,z,{sx:sx*1.12,sy:.08,sz:sz*1.12});};
  for(let x=-hw+w/2;x<=hw-w/2+.01;x+=pitch)for(const s of [-1,1])put(x,s*(hd-d/2),w,d);
  for(let z=-hd+d+.5;z<=hd-d-.5+.01;z+=pitch)for(const s of [-1,1])put(s*(hw-d/2),z,d,w);
}
function tiles(b,cx,y0,cz,rows,h,r0,r1,n,rot,rng,flat){
  const L=t=>r0+(r1-r0)*t;
  for(let i=0;i<rows;i++)b.add('team',SCYL(Math.max(.04,L((i+1)/rows)-.09),L(i/rows),h,n,true),0xffffff,cx,y0+(i+.5)*h,cz,{ry:rot,flat,k:.78+(i%2)*.2+rng()*.1});
}
function tube(b,slot,pts,r,col,seg,rad){
  const v=pts.map(q=>new THREE.Vector3(...q)),curve=v.length>2?new THREE.CatmullRomCurve3(v):new THREE.LineCurve3(v[0],v[1]),g=new THREE.TubeGeometry(curve,seg,r,rad,false);
  b.add(slot,g,col,0,0,0);g.dispose();
}
function slit(b,cx,cz,a,r,yc,w,h){
  const [px,pz]=polar(r,a),[gx,gz]=polar(r+.05,a);
  b.add('stone',SBOX(),0x3f362b,cx+px,yc,cz+pz,{ry:a,sx:w+.2,sy:h+.22,sz:.1});
  b.add('glow',SBOX(),0xffe0a0,cx+gx,yc,cz+gz,{ry:a,sx:w,sy:h,sz:.05});
}
function windowArch(b,cx,y,cz,ry,w,h){
  const c=Math.cos(ry),s=Math.sin(ry),put=(slot,src,col,lx,ly,lz,o)=>b.add(slot,src,col,cx+lx*c+lz*s,y+ly,cz-lx*s+lz*c,{...o,ry});
  put('stone',SBOX(),0x3f362b,0,h/2,.04,{sx:w+.14,sy:h+.14,sz:.1});
  put('glow',SBOX(),0xffe2a0,0,h/2,.1,{sx:w,sy:h,sz:.04});
  put('stone',SBOX(),0x3f362b,0,h/2,.13,{sx:.06,sy:h,sz:.05});
  put('trim',SBOX(),0xd7ad59,0,-.08,.16,{sx:w+.5,sy:.12,sz:.34});
  put('stone',SBOX(),0xf0e1c0,0,h+.14,.1,{sx:w+.5,sy:.24,sz:.28});
}
function gemGeo(key,pts,seg){return geo(key,()=>{const g=new THREE.LatheGeometry(pts.map(q=>new THREE.Vector2(q[0],q[1])),seg),p=g.attributes.position;
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(x,z)+y*.14,r=Math.hypot(x,z);p.setXYZ(i,Math.sin(a)*r,y,Math.cos(a)*r);}
  g.computeVertexNormals();return g;});}
function buildCitadelGeos(){
  if(geos.has('ct:stone'))return;
  const b=baker(),rng=seeded(7),GOLD=0xd7ad59,GY=1.65,GZ=3.75;
  for(const [hw,hd,y,h,th,c] of [[8.5,7.8,0,.6,.7,0xb7a684],[7.7,7.1,.6,.55,.65,0xc8b894],[6.9,6.4,1.15,.5,.6,0xd8c8a4]])ashRect(b,hw,hd,y,1,h,th,[c],rng,0xa8987a);
  for(let i=0;i<6;i++)for(let j=0;j<2;j++)b.add('stone',SBOX(),(i+j)%2?0xe9dcc0:0xcfbf9c,-2.5+i,1.68,4.4+j,{sx:.92,sy:.06,sz:.92});
  b.add('stone',SBOX(),0xd3c3a0,0,.15,8.3,{sx:4.8,sy:.3,sz:1});b.add('stone',SBOX(),0xdccdac,0,.875,7.55,{sx:4.1,sy:.55,sz:.9});b.add('stone',SBOX(),0xe3d5b6,0,1.4,6.75,{sx:3.4,sy:.5,sz:.7});
  ashRect(b,4,3.75,GY,5,1,.5,[0xcdbd9a,0xf1e2c1,0xf4e8cb,0xf1e2c1,0xe3cc93],rng,0x9d8e74);
  b.add('stone',SBOX(),0x372e26,0,GY+1.15,GZ+.03,{sx:2.3,sy:2.3,sz:.12});b.add('stone',SCYZ(1.15,.12,20),0x372e26,0,GY+2.3,GZ+.03);
  for(let i=-3;i<=3;i++){const x=i*.33,top=GY+2.3+Math.sqrt(1.15*1.15-x*x)-.06;b.add('trim',SBOX(),GOLD,x,(GY+top)/2,GZ+.1,{sx:.05,sy:top-GY,sz:.05});}
  for(const y of [GY+.9,GY+1.9])b.add('trim',SBOX(),GOLD,0,y,GZ+.11,{sx:2.2,sy:.06,sz:.06});
  for(let i=0;i<=10;i++){const t=i/10*Math.PI;b.add('stone',SBOX(),i===5?0xe2c27a:(i%2?0xf4e6c6:0xdcc79a),Math.cos(t)*1.45,GY+2.3+Math.sin(t)*1.45,GZ+.12,{rz:t+Math.PI/2,sx:.5,sy:i===5?.62:.5,sz:.36});}
  for(const s of [-1,1])for(let j=0;j<3;j++)b.add('stone',SBOX(),j%2?0xf4e6c6:0xdcc79a,s*1.43,GY+.38+j*.77,GZ+.12,{sx:.5,sy:.74,sz:.36});
  b.add('trim',SBOX(),GOLD,0,6.15,GZ+.08,{sx:1.05,sy:.9,sz:.08});b.add('team',SBOX(),0xffffff,0,6.15,GZ+.13,{sx:.85,sy:.72,sz:.06});
  for(const x of [-2.25,2.25])windowArch(b,x,3.7,GZ,0,.7,1.3);
  for(const x of [-2.25,0,2.25])windowArch(b,x,3.7,-GZ,Math.PI,.7,1.3);
  for(const z of [-1.2,1.2]){windowArch(b,4,3.7,z,Math.PI/2,.7,1.3);windowArch(b,-4,3.7,z,-Math.PI/2,.7,1.3);}
  b.add('stone',SBOX(),0xe0c88f,0,6.85,0,{sx:8.9,sy:.4,sz:8.4});b.add('trim',SBOX(),GOLD,0,7.08,0,{sx:9,sy:.08,sz:8.5});
  for(let x=-3.6;x<=3.61;x+=.8)for(const s of [-1,1])b.add('stone',SBOX(),0xcdb784,x,6.5,s*3.97,{sx:.34,sy:.3,sz:.4});
  for(let z=-3.2;z<=3.21;z+=.8)for(const s of [-1,1])b.add('stone',SBOX(),0xcdb784,s*4.2,6.5,z,{sx:.4,sy:.3,sz:.34});
  merlonsRect(b,4.35,4.1,7.12,1.3,.75,.85,.5,0xf0e1c0,rng);
  tiles(b,0,7.12,0,6,.62,4.6,.9,4,Math.PI/4,rng,true);
  for(const sx of [-1,1])for(const sz of [-1,1])tube(b,'trim',[[sx*3.3,7.2,sz*3.3],[0,10.9,0]],.07,GOLD,4,4);
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const cx=sx*4.4,cz=sz*3.4,a0=Math.atan2(sx,sz);
    b.add('stone',SCYL(2,2.15,.5,20),0xcbb893,cx,1.9,cz);
    ashRing(b,1.6,GY,5,1,.45,[0xc9b894,0xf0e1c0,0xf3e6c8,0xf0e1c0,0xe3cc93],rng,0xa09075,cx,cz,.03);
    b.add('stone',SCYL(1.85,1.75,.4,18),0xe0c88f,cx,6.85,cz);
    for(let i=0;i<12;i++){const a=i/12*Math.PI*2,[px,pz]=polar(1.62,a);b.add('stone',SBOX(),0xcdb784,cx+px,6.5,cz+pz,{ry:a,sx:.34,sy:.3,sz:.36});}
    ashRing(b,1.5,7.05,2,.8,.4,[0xf1e2c1,0xe8d6b0],rng,0xa09075,cx,cz);
    b.add('trim',SCYL(2.2,2.05,.18,20),GOLD,cx,8.74,cz);
    tiles(b,cx,8.83,cz,6,.55,2.1,.2,18,0,rng,false);
    b.add('trim',SCYL(.05,.05,2.2,6),GOLD,cx,13.3,cz);b.add('team',SBOX(),0xffffff,cx+.7,13.75,cz,{ry:.15,sx:1.3,sy:.75,sz:.05});
    for(const da of [-.8,0,.8]){slit(b,cx,cz,a0+da,1.7,3.7,.14,.8);slit(b,cx,cz,a0+da,1.7,5.5,.14,.8);}
    for(const da of [-.5,.5])slit(b,cx,cz,a0+da,1.52,7.85,.16,.9);
  }
  ashRing(b,1.45,10.4,3,.75,.4,[0xf1e2c1,0xe8d6b0,0xf1e2c1],rng,0xa09075);
  for(let i=0;i<4;i++)slit(b,0,0,i*Math.PI/2+Math.PI/4,1.47,11.5,.5,1.1);
  b.add('trim',SCYL(2.3,1.85,.35,24),GOLD,0,12.825,0);
  b.add('trim',STOR(2.2,.1,8,40),GOLD,0,13.05,0,{rx:Math.PI/2});
  for(let r=0;r<6;r++){const a=r/6*Math.PI*2,pts=[];for(let i=0;i<=8;i++){const t=i/8,rad=2.2*Math.cos(t*Math.PI/2);pts.push([Math.sin(a)*rad,13+t*5.4,Math.cos(a)*rad]);}tube(b,'trim',pts,.07,GOLD,16,5);}
  b.add('trim',STOR(1.76,.06,6,32),GOLD,0,15.2,0,{rx:Math.PI/2});b.add('trim',STOR(.99,.06,6,24),GOLD,0,16.8,0,{rx:Math.PI/2});
  b.add('trim',SCON(.22,.9,8),GOLD,0,18.85,0);b.add('trim',SSPH(.2,10,8),0xf5d98a,0,19.4,0);
  for(const s of ['stone','trim','glow','team'])geos.set('ct:'+s,b.build(s));
  const rb=baker();rb.add('r',STOR(2.6,.09,12,64),GOLD,0,0,0);
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2;rb.add('r',SSPH(.17,10,8),0xf5d98a,Math.cos(a)*2.6,Math.sin(a)*2.6,0);}
  geos.set('ct:ring',rb.build('r'));
}
function buildTowerGeos(){
  if(geos.has('wt:stone'))return;
  const b=baker(),rng=seeded(19),GOLD=0xd7ad59;
  b.add('stone',SCYL(4,4.2,.7,20),0xb7a684,0,.35,0);
  ashRing(b,3.3,.7,1,.6,.6,[0xc8b894],rng,0xa09075);
  ashRing(b,2.3,1.3,6,.95,.45,[0xc8b693,0xc8b693,0xf1e2c0,0xf4e8cb,0xf1e2c0,0xe2cc94],rng,0xa09075,0,0,.055);
  b.add('stone',SBOX(),0x372e26,0,2.05,2.6,{sx:.95,sy:1.5,sz:.12});b.add('stone',SCYZ(.475,.12,14),0x372e26,0,2.8,2.6);
  for(const s of [-1,1])b.add('stone',SBOX(),0xf0e1c0,s*.62,2.28,2.62,{sx:.24,sy:1.97,sz:.3});
  b.add('stone',SBOX(),0xe3cc93,0,3.38,2.62,{sx:1.7,sy:.22,sz:.32});
  for(let i=0;i<3;i++){const a=i/3*Math.PI*2+.5;slit(b,0,0,a,2.54,2.8,.14,.8);slit(b,0,0,a+Math.PI/3,2.37,6,.14,.8);}
  b.add('trim',SCYL(2.76,2.76,.12,20),GOLD,0,4.4,0);
  tiles(b,0,4.46,0,2,.3,2.68,2.36,20,0,rng,false);
  for(let i=0;i<12;i++){const a=i/12*Math.PI*2,[px,pz]=polar(2.35,a);b.add('stone',SBOX(),0xcdb784,px,6.8,pz,{ry:a,sx:.5,sy:.35,sz:.5});}
  b.add('stone',SCYL(2.7,2.55,.4,20),0xe2cc94,0,7.2,0);
  merlonsRing(b,0,0,2.45,7.4,10,.75,.95,.5,0xf4e8cb,rng);
  b.add('team',SCYL(2,2,.06,16),0xffffff,0,7.43,0,{k:.9});
  b.add('trim',SCYL(.9,1.2,.5,12),GOLD,0,7.65,0);
  for(let r=0;r<4;r++){const a=r/4*Math.PI*2+Math.PI/4,pts=[];for(let i=0;i<=7;i++){const t=i/7,rad=1.7*Math.cos(t*Math.PI/2);pts.push([Math.sin(a)*rad,7.9+t*4.2,Math.cos(a)*rad]);}tube(b,'trim',pts,.06,GOLD,10,4);}
  b.add('trim',SCON(.15,.6,8),GOLD,0,12.4,0);
  for(const s of ['stone','trim','glow','team'])geos.set('wt:'+s,b.build(s));
}
export function makeCitadel(color=PALETTE.blue){
  buildCitadelGeos();
  const g=new THREE.Group();
  mesh(g,geos.get('ct:stone'),0xffffff,0,0,0,{vertexColors:true});
  mesh(g,geos.get('ct:trim'),0xffffff,0,0,0,{vertexColors:true,metalness:.55,roughness:.34});
  mesh(g,geos.get('ct:glow'),0xffffff,0,0,0,{vertexColors:true,emissive:0xffbf6a,emissiveIntensity:.7,roughness:.4});
  mesh(g,geos.get('ct:team'),color,0,0,0,{vertexColors:true,roughness:.62});
  const crystal=mesh(g,gemGeo('ct:gem',[[0,-3.2],[.8,-1.6],[1.5,-.1],[1.1,1.5],[0,3.2]],10),color,0,14.7,0,{physical:true,flatShading:true,side:THREE.DoubleSide,clearcoat:1,clearcoatRoughness:.06,roughness:.12,metalness:.25,emissive:color,emissiveIntensity:.38});
  const ring=mesh(g,geos.get('ct:ring'),0xffffff,0,13.6,0,{vertexColors:true,metalness:.6,roughness:.3});ring.rotation.x=Math.PI/2;
  g.userData.crystal=crystal;g.userData.ring=ring;return g;
}
export function makeWatchtower(color){
  buildTowerGeos();
  const g=new THREE.Group();
  mesh(g,geos.get('wt:stone'),0xffffff,0,0,0,{vertexColors:true});
  mesh(g,geos.get('wt:trim'),0xffffff,0,0,0,{vertexColors:true,metalness:.55,roughness:.34});
  mesh(g,geos.get('wt:glow'),0xffffff,0,0,0,{vertexColors:true,emissive:0xffbf6a,emissiveIntensity:.7,roughness:.4});
  mesh(g,geos.get('wt:team'),color,0,0,0,{vertexColors:true,roughness:.62});
  const gem=mesh(g,gemGeo('wt:gem',[[0,-1.75],[.55,-.9],[1,-.05],[.7,.9],[0,1.75]],8),color,0,9.8,0,{physical:true,flatShading:true,side:THREE.DoubleSide,clearcoat:1,clearcoatRoughness:.08,emissive:color,emissiveIntensity:.35,metalness:.3,roughness:.14});
  g.userData.crystal=gem;return g;
}
function pivot(parent,x,y,z){const p=new THREE.Group();p.position.set(x,y,z);parent.add(p);return p;}
const ease=t=>t*t*(3-2*t),mix=(a,b,t)=>a+(b-a)*t,clamp01=t=>Math.min(1,Math.max(0,t));
const KN_SCUFF=new THREE.Color(0xf2eee0);
const knNoise=(x,y,z)=>{const s=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453;return s-Math.floor(s);};
function knAdd(list,g,color,p,r,s,wear){
  p=p||[0,0,0];r=r||[0,0,0];s=s||[1,1,1];wear=wear||0;
  const c=g.clone();c.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(p[0],p[1],p[2]),new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0],r[1],r[2])),new THREE.Vector3(s[0],s[1],s[2])));
  const pos=c.attributes.position,col=new Float32Array(pos.count*3),base=new THREE.Color(color),t=new THREE.Color();
  for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),n=knNoise(x*3.1,y*3.1,z*3.1);t.copy(base).multiplyScalar(.94+.1*knNoise(Math.round(x*8),Math.round(y*8),Math.round(z*8)));if(wear>0){if(n>.88)t.multiplyScalar(.8);else if(n<.07)t.lerp(KN_SCUFF,.3*wear);}col[i*3]=t.r;col[i*3+1]=t.g;col[i*3+2]=t.b;}
  c.setAttribute('color',new THREE.BufferAttribute(col,3));list.push(c);
}
function knMerge(list){
  let nv=0,ni=0;for(const g of list){nv+=g.attributes.position.count;ni+=g.index?g.index.count:g.attributes.position.count;}
  const pos=new Float32Array(nv*3),nor=new Float32Array(nv*3),col=new Float32Array(nv*3),idx=new Uint32Array(ni);let vo=0,io=0;
  for(const g of list){const p=g.attributes.position,cnt=p.count;pos.set(p.array.subarray(0,cnt*3),vo*3);nor.set(g.attributes.normal.array.subarray(0,cnt*3),vo*3);col.set(g.attributes.color.array.subarray(0,cnt*3),vo*3);
    if(g.index){for(let i=0;i<g.index.count;i++)idx[io++]=g.index.array[i]+vo;}else{for(let i=0;i<cnt;i++)idx[io++]=vo+i;}vo+=cnt;}
  const out=new THREE.BufferGeometry();out.setAttribute('position',new THREE.BufferAttribute(pos,3));out.setAttribute('normal',new THREE.BufferAttribute(nor,3));out.setAttribute('color',new THREE.BufferAttribute(col,3));out.setIndex(new THREE.BufferAttribute(idx,1));out.computeBoundingSphere();return out;
}
const KN_MAT={
  metal:()=>mat(0xffffff,{vertexColors:true,metalness:.62,roughness:.4,side:THREE.DoubleSide}),
  soft:()=>mat(0xffffff,{vertexColors:true,metalness:.02,roughness:.88,side:THREE.DoubleSide})
};
function knBone(parent,key,build,shadow){
  if(!geos.has(key)){const bk={metal:[],soft:[]};build(bk);geos.set(key,{metal:bk.metal.length?knMerge(bk.metal):null,soft:bk.soft.length?knMerge(bk.soft):null});}
  const e=geos.get(key);
  for(const cls of ['metal','soft'])if(e[cls]){const m=new THREE.Mesh(e[cls],KN_MAT[cls]());m.castShadow=!!shadow;m.receiveShadow=true;parent.add(m);}
}
const knLathe=(pts,seg)=>new THREE.LatheGeometry(pts.map(q=>new THREE.Vector2(q[0],q[1])),seg||18);
const knLimb=(r0,r1,len,seg)=>knLathe([[.001,-len-r1*.45],[r1*.72,-len-r1*.3],[r1,-len],[(r0+r1)*.5*1.05,-len*.5],[r0,-r0*.05],[r0*.8,r0*.3],[.001,r0*.42]],seg||12);
const knArc=(rt,rb,h,a0,len,seg)=>new THREE.CylinderGeometry(rt,rb,h,seg||10,1,true,a0,len);
function knPanel(w0,w1,h,nx,ny,bend){
  const pos=[],idx=[];
  for(let j=0;j<=ny;j++){const v=j/ny,w=w0+(w1-w0)*v;for(let i=0;i<=nx;i++){const u=i/nx-.5;pos.push(u*w,-v*h,-bend*u*u*4*(1+v*.4));}}
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1;idx.push(a,c,b,b,c,d);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
function knRibbon(fn,n,w){
  const pos=[],idx=[];
  for(let i=0;i<=n;i++){const t=i/n,a=fn(t),b=fn(Math.min(1,t+.02)),c=fn(Math.max(0,t-.02));let dx=b[0]-c[0],dy=b[1]-c[1];const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;pos.push(a[0]-dy*w/2,a[1]+dx*w/2,a[2],a[0]+dy*w/2,a[1]-dx*w/2,a[2]);}
  for(let i=0;i<n;i++){const k=i*2;idx.push(k,k+1,k+2,k+1,k+3,k+2);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
function knShield(w,h,depth,bevel){
  const s=new THREE.Shape();s.moveTo(-w,h*.5);s.lineTo(w,h*.5);s.lineTo(w,-h*.05);s.quadraticCurveTo(w*.9,-h*.38,0,-h*.55);s.quadraticCurveTo(-w*.9,-h*.38,-w,-h*.05);s.closePath();
  const g=new THREE.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2,curveSegments:10});g.translate(0,0,-depth/2);return g;
}
function knBlade(w,len,t){
  const s=new THREE.Shape();s.moveTo(-w,0);s.lineTo(-w,-len*.86);s.lineTo(0,-len);s.lineTo(w,-len*.86);s.lineTo(w,0);s.closePath();
  const g=new THREE.ExtrudeGeometry(s,{depth:t,bevelEnabled:true,bevelThickness:t*.35,bevelSize:w*.2,bevelSegments:1,curveSegments:2});g.translate(0,0,-t/2);return g;
}
function knLeaf(w,len,t){
  const s=new THREE.Shape();s.moveTo(0,0);s.quadraticCurveTo(w*1.5,-len*.4,0,-len);s.quadraticCurveTo(-w*1.5,-len*.4,0,0);
  const g=new THREE.ExtrudeGeometry(s,{depth:t,bevelEnabled:true,bevelThickness:t*.4,bevelSize:w*.12,bevelSegments:1,curveSegments:10});g.translate(0,0,-t/2);return g;
}
export function makeKnight(color=PALETTE.blue,heavy=false){
  const pivot=(parent,x,y,z)=>{const bone=new THREE.Bone();bone.position.set(x,y,z);parent.add(bone);return bone;};
  const g=new THREE.Group(),body=pivot(g,0,0,0),torso=pivot(body,0,2.35,0),K=color+(heavy?'h':'l'),PI=Math.PI;
  const skin=0xe0b48f,gamb=0xd9c9a0,leather=0x6a4c33,leatherD=0x3a2b21,steel=heavy?0xd2d8d6:0xbcc5c3,steelD=0x8f9b99,trim=0xcaa45a,pants=0x4f6a63,mail=0x75817f,dark=0x25211f;
  const shade=(c,f)=>new THREE.Color(c).multiplyScalar(f).getHex();
  const ring=disk(g,1.7,color,0,.06,0,{transparent:true,opacity:.5,depthWrite:false});ring.castShadow=false;if(heavy)ring.scale.setScalar(1.3);
  knBone(torso,'kn:torso:'+K,bk=>{
    const S=bk.soft,M=bk.metal;
    knAdd(S,knLathe([[.001,-.32],[.56,-.32],[.55,-.15],[.48,.1],[.46,.3],[.56,.85],[.62,1.2],[.5,1.45],[.2,1.56],[.001,1.6]],22),gamb,[0,0,0],[0,0,0],[1,1,.68],.4);
    knAdd(M,knLathe([[.001,.4],[.5,.4],[.53,.6],[.62,.95],[.66,1.2],[.52,1.44],[.001,1.49]],26),steel,[0,0,0],[0,0,0],[1,1,.72],1);
    knAdd(M,new THREE.BoxGeometry(.05,.78,.05),0xeef0ea,[0,.9,.46],[-.1,0,0],[1,1,1],1);
    for(let a=-.9;a<=.91;a+=.3)knAdd(M,new THREE.SphereGeometry(.022,8,6),trim,[Math.sin(a)*.5,.43,.36*Math.cos(a)+.02]);
    knAdd(M,new THREE.CylinderGeometry(.5,.53,.17,22),steel,[0,.18,0],[0,0,0],[1,1,.75],1);
    knAdd(M,new THREE.CylinderGeometry(.53,.56,.17,22),steel,[0,.02,0],[0,0,0],[1,1,.75],1);
    knAdd(M,new THREE.CylinderGeometry(.56,.58,.16,22),steelD,[0,-.14,0],[0,0,0],[1,1,.75],1);
    knAdd(S,new THREE.CylinderGeometry(.51,.51,.13,24),leather,[0,.31,0],[0,0,0],[1,1,.72],.6);
    knAdd(M,new THREE.BoxGeometry(.15,.13,.04),trim,[0,.31,.375],[0,0,0],[1,1,1],.5);
    knAdd(S,new THREE.BoxGeometry(.07,.07,.045),dark,[0,.31,.38]);
    knAdd(S,new THREE.BoxGeometry(.2,.22,.12),leather,[-.36,.08,.33],[0,.5,0],[1,1,1],.6);
    const sl=heavy?1:.6;
    knAdd(S,new THREE.BoxGeometry(.1,sl,.17),leatherD,[.54,.2-sl/2,-.05],[.3,0,-.1],[1,1,1],.6);
    knAdd(M,new THREE.BoxGeometry(.13,.14,.19),trim,[.54,.17,-.02],[.3,0,-.1],[1,1,1],.5);
    knAdd(M,new THREE.BoxGeometry(.12,.1,.18),trim,[.54+(-.1)*.5,.2-sl-.02,-.05-.3*.4],[.3,0,-.1],[1,1,1],.5);
    knAdd(S,knRibbon(t=>{const x=-.5+t,y=1.3-t*.85,r=.5+(y-.4)*.2;return [x,y,.72*Math.sqrt(Math.max(.01,r*r-x*x))+.03];},10,.1),leather,[0,0,0],[0,0,0],[1,1,1],.6);
    knAdd(M,new THREE.CylinderGeometry(.24,.31,.22,20),steel,[0,1.52,0],[0,0,0],[1,1,.9],1);
    knAdd(S,new THREE.CylinderGeometry(.12,.13,.3,12),skin,[0,1.66,0]);
    knAdd(S,knPanel(.42,.46,.62,3,4,.05),color,[0,.3,.47],[0,0,0],[1,1,1],.4);
    knAdd(S,knPanel(.42,.46,.62,3,4,.05),color,[0,.3,-.47],[0,PI,0],[1,1,1],.4);
    knAdd(M,new THREE.BoxGeometry(.46,.05,.03),trim,[0,-.33,.475],[0,0,0],[1,1,1],.4);
    knAdd(M,new THREE.BoxGeometry(.46,.05,.03),trim,[0,-.33,-.475],[0,0,0],[1,1,1],.4);
  },true);
  const head=pivot(torso,0,1.95,0);
  knBone(head,'kn:head:'+K,bk=>{
    const S=bk.soft,M=bk.metal,hs=[.96,1.1,1.05];
    knAdd(S,new THREE.SphereGeometry(.34,20,16),skin,[0,0,0],[0,0,0],[.88,1.06,.95]);
    knAdd(S,new THREE.SphereGeometry(.05,8,6),skin,[0,-.05,.33],[0,0,0],[.8,1,1.2]);
    for(const e of [-.11,.11])knAdd(S,new THREE.SphereGeometry(.028,8,6),dark,[e,.04,.3]);
    knAdd(M,new THREE.SphereGeometry(.405,28,18,PI/2+.62,PI*2-1.24,0,PI*.58),steel,[0,.04,0],[0,0,0],hs,1);
    knAdd(M,new THREE.SphereGeometry(.41,16,8,PI/2-.62,1.24,0,PI*.3),steel,[0,.04,0],[0,0,0],hs,1);
    knAdd(M,new THREE.TorusGeometry(.38,.02,8,30),trim,[0,-.065,0],[PI/2,0,0],[.96,1.05,1],.5);
    knAdd(M,knArc(.37,.3,.34,PI*.34,PI*.38,8),steel,[0,-.2,0],[0,0,0],[.96,1,1.04],1);
    knAdd(M,knArc(.37,.3,.34,-PI*.72,PI*.38,8),steel,[0,-.2,0],[0,0,0],[.96,1,1.04],1);
    knAdd(M,new THREE.BoxGeometry(.055,.42,.035),steel,[0,.1,.345],[0,0,0],[1,1,1],1);
    if(heavy){
      knAdd(M,knArc(.345,.29,.26,-PI*.3,PI*.6,12),steel,[0,-.25,0],[0,0,0],[1,1,1.02],1);
      for(const yy of [-.2,-.27,-.34])knAdd(S,new THREE.BoxGeometry(.2,.018,.02),dark,[0,yy,.325]);
      knAdd(M,new THREE.BoxGeometry(.035,.26,.03),0xeef0ea,[0,-.27,.335],[0,0,0],[1,1,1],1);
      knAdd(M,new THREE.ConeGeometry(.07,.28,8),trim,[0,.82,.05],[0,0,0],[1,1,1],.4);
    }
    knAdd(M,new THREE.CylinderGeometry(.3,.43,.28,20,2),mail,[0,-.3,0],[0,0,0],[1,1,.95],1);
    knAdd(M,new THREE.BoxGeometry(.05,.07,.74),trim,[0,.5,-.02],[0,0,0],[1,1,1],.4);
    knAdd(S,new THREE.SphereGeometry(.2,14,10),color,[0,.55,-.03],[0,0,0],[.28,1,2.2]);
    knAdd(S,knLimb(.08,.025,heavy?.75:.5,10),color,[0,.55,-.32],[.85,0,0],[1,1,.7]);
  },true);
  const legs=[],knees=[],arms=[],elbows=[];
  for(const x of [-.3,.3]){
    const hip=pivot(body,x,2.35,0),knee=pivot(hip,0,-1.2,0);
    knBone(hip,'kn:thigh:'+K,bk=>{
      knAdd(bk.soft,knLimb(.2,.15,1.2,14),pants,[0,0,0],[0,0,0],[1,1,1],.3);
      knAdd(bk.metal,knArc(.215,.172,.66,-PI*.55,PI*1.1,12),steel,[0,-.46,0],[0,0,0],[1,1,1.02],1);
    },true);
    knBone(knee,'kn:shin:'+K,bk=>{
      knAdd(bk.metal,new THREE.SphereGeometry(.15,16,10),steel,[0,-.02,.1],[0,0,0],[1.05,.9,.72],1);
      for(const e of [-1,1])knAdd(bk.metal,new THREE.SphereGeometry(.07,10,8),steelD,[e*.15,-.02,.02]);
      knAdd(bk.soft,knLimb(.15,.105,1.05,12),shade(pants,.85),[0,0,0],[0,0,0],[1,1,1],.3);
      knAdd(bk.metal,knArc(.158,.118,.74,-PI*.6,PI*1.2,12),steel,[0,-.5,0],[0,0,0],[1,1,1],1);
      knAdd(bk.soft,new THREE.CylinderGeometry(.135,.125,.3,14),leather,[0,-.9,0],[0,0,0],[1,1,1],.7);
      knAdd(bk.soft,new THREE.CylinderGeometry(.15,.135,.06,14),leatherD,[0,-.76,0],[0,0,0],[1,1,1],.5);
      knAdd(bk.soft,new THREE.SphereGeometry(.15,14,10),leather,[0,-1.03,.14],[0,0,0],[.95,.62,2],.7);
      knAdd(bk.soft,new THREE.BoxGeometry(.25,.06,.62),leatherD,[0,-1.09,.16]);
      knAdd(bk.metal,new THREE.SphereGeometry(.07,8,6),steelD,[0,-1.04,.38],[0,0,0],[1.1,.7,1],1);
    },true);
    legs.push(hip);knees.push(knee);
  }
  for(const x of [-1,1]){
    const sh=pivot(torso,x*.74,1.4,0),el=pivot(sh,0,-.95,0),side=x<0?'L':'R';
    knBone(sh,'kn:sh:'+K+side,bk=>{
      knAdd(bk.metal,new THREE.SphereGeometry(.33,20,10,0,PI*2,0,PI*.52),color,[x*.05,.1,0],[0,0,-x*.14],[1.15,.75,1.05],.7);
      knAdd(bk.metal,new THREE.SphereGeometry(.3,18,8,0,PI*2,0,PI*.5),steel,[x*.07,-.03,0],[0,0,-x*.18],[1.15,.7,1.05],1);
      knAdd(bk.metal,new THREE.SphereGeometry(.26,16,8,0,PI*2,0,PI*.5),steel,[x*.09,-.15,0],[0,0,-x*.22],[1.15,.7,1.05],1);
      knAdd(bk.soft,knLimb(.165,.135,.95,14),gamb,[0,0,0],[0,0,0],[1,1,1],.4);
      knAdd(bk.metal,knArc(.18,.155,.42,x*PI/2-.95,1.9,10),steel,[0,-.36,0],[0,0,0],[1,1,1],1);
    },false);
    knBone(el,'kn:el:'+K+side,bk=>{
      knAdd(bk.metal,new THREE.SphereGeometry(.125,14,10),steel,[0,0,-.01],[0,0,0],[1,1,.9],1);
      knAdd(bk.metal,new THREE.ConeGeometry(.06,.17,8),steel,[x*.13,0,-.03],[0,0,-x*PI/2],[1,1,1],1);
      knAdd(bk.soft,knLimb(.13,.1,.76,12),heavy?mail:gamb,[0,0,0],[0,0,0],[1,1,1],.5);
      knAdd(bk.metal,knArc(.14,.115,.46,x*PI/4-1.15,2.3,10),steel,[0,-.34,0],[0,0,0],[1,1,1],1);
      knAdd(bk.soft,new THREE.CylinderGeometry(.1,.118,.15,12),leatherD,[0,-.76,0],[0,0,0],[1,1,1],.5);
      knAdd(bk.soft,knLimb(.085,.07,.1,10),leather,[0,-.8,0],[0,0,0],[1,1,1],.6);
      knAdd(bk.soft,new THREE.SphereGeometry(.088,12,8),leather,[0,-.93,.01],[0,0,0],[1,1.05,1.1],.6);
      knAdd(bk.metal,new THREE.BoxGeometry(.13,.03,.07),steelD,[0,-.83,.05],[.2,0,0],[1,1,1],1);
    },false);
    arms.push(sh);elbows.push(el);
  }
  const shield=pivot(elbows[0],-.2,-.5,.32);shield.rotation.y=-.3;shield.scale.setScalar(heavy?1:.8);
  knBone(shield,'kn:shield:'+K,bk=>{
    knAdd(bk.metal,knShield(.44,1.27,.06,.03),steel,[0,0,-.02],[0,0,0],[1,1,1],1);
    knAdd(bk.soft,knShield(.38,1.15,.06,.03),color,[0,0,.04],[0,0,0],[1,1,1],.8);
    knAdd(bk.metal,new THREE.SphereGeometry(.12,16,10,0,PI*2,0,PI*.5),steel,[0,.1,.09],[PI/2,0,0],[1,1,1],1);
    knAdd(bk.soft,new THREE.BoxGeometry(.08,.9,.02),trim,[0,.0,.105],[0,0,0],[1,1,1],.6);
    knAdd(bk.soft,new THREE.BoxGeometry(.6,.08,.02),trim,[0,.22,.105],[0,0,0],[1,1,1],.6);
    for(const sx of [-.36,.36])for(const sy of [.5,.1,-.3])knAdd(bk.metal,new THREE.SphereGeometry(.025,8,6),trim,[sx*(sy<-.2?.6:1),sy,.09]);
    knAdd(bk.soft,new THREE.BoxGeometry(.12,.7,.04),leatherD,[0,0,-.08],[0,0,0],[1,1,1],.4);
  },false);
  const sword=pivot(elbows[1],0,-.95,.1);
  knBone(sword,'kn:weapon:'+K,bk=>{
    const S=bk.soft,M=bk.metal;
    if(heavy){
      knAdd(S,knLimb(.036,.036,.3,8),leatherD,[0,.06,0]);
      knAdd(M,new THREE.SphereGeometry(.075,12,8),trim,[0,.12,0],[0,0,0],[1,.9,1],1);
      knAdd(M,new THREE.BoxGeometry(.62,.07,.1),trim,[0,-.31,0],[0,0,0],[1,1,1],.6);
      for(const e of [-1,1])knAdd(M,new THREE.SphereGeometry(.05,8,6),trim,[e*.31,-.31,0]);
      knAdd(M,knBlade(.075,2.25,.035),0xe9eeec,[0,-.35,0],[0,0,0],[1,1,1],1);
      knAdd(M,new THREE.BoxGeometry(.022,1.55,.05),steelD,[0,-1.2,0],[0,0,0],[1,1,1],1);
    }else{
      knAdd(S,knLimb(.04,.04,3.3,8),0x9a6f3f,[0,.25,0],[0,0,0],[1,1,1],.7);
      knAdd(M,new THREE.CylinderGeometry(.065,.05,.34,10),steelD,[0,-3,0],[0,0,0],[1,1,1],.8);
      knAdd(M,knLeaf(.13,.7,.03),0xe9eeec,[0,-3.12,0],[0,0,0],[1,1,1],1);
      knAdd(M,new THREE.SphereGeometry(.05,8,6),trim,[0,.27,0]);
      knAdd(S,knPanel(.46,.12,.5,4,3,.04),color,[.24,-2.6,0],[0,0,0],[1,1,1],.4);
    }
  },false);
  sword.rotation.x=3.8;
  const cw=heavy?1.1:1,cloak=pivot(torso,0,1.45,-.5),cloakMid=pivot(cloak,0,-.9,0),cloakTail=pivot(cloakMid,0,-.9,0);
  knBone(cloak,'kn:cloak0:'+K,bk=>{knAdd(bk.soft,knPanel(.82*cw,.95*cw,.9,8,4,-.22),color,[0,0,0],[0,0,0],[1,1,1],.4);knAdd(bk.metal,new THREE.SphereGeometry(.06,10,8),trim,[0,.02,.02]);},false);
  knBone(cloakMid,'kn:cloak1:'+K,bk=>{knAdd(bk.soft,knPanel(.95*cw,1.05*cw,.9,8,4,-.26),shade(color,.92),[0,0,0],[0,0,0],[1,1,1],.4);},false);
  knBone(cloakTail,'kn:cloak2:'+K,bk=>{knAdd(bk.soft,knPanel(1.05*cw,1.12*cw,.9,8,4,-.3),shade(color,.84),[0,0,0],[0,0,0],[1,1,1],.5);knAdd(bk.soft,new THREE.BoxGeometry(1.1*cw,.07,.02),trim,[0,-.9,-.02*cw],[0,0,0],[1,1,1],.5);},false);
  g.userData.rig={body,torso,head,legs,knees,arms,elbows,sword,cloak,shield,cloakMid,cloakTail};
  g.userData.limbs=legs;g.userData.sword=sword;g.userData.cloak=cloak;
  bindHumanoid(g,g.userData.rig,color);
  if(heavy)g.scale.setScalar(1.2);return g;
}
/* time: seconds; locomotion: 0 idle to 1 full march; attack: 0 none, then 0..1 progress (windup, strike, recover); seed: phase offset. */
export function animateBattleUnit(model,{time=0,locomotion=0,attack=0,seed=0}={}){
  const r=model&&model.userData.rig;if(!r)return;
  const T=Math.PI*2,A=clamp01(attack),aw=A>0&&A<1?ease(clamp01(A*8))*ease(clamp01((1-A)*8)):0;
  const L=clamp01(locomotion)*(1-aw*.85),ph=time*6.2+seed*T,s=Math.sin(ph),c=Math.cos(ph),idle=Math.sin(time*1.3+seed*T),breath=idle*(1-L);
  let sh=0,el=0,sw=0,tw=0,ln=0;
  if(A>0&&A<1){let e;
    if(A<.35){e=ease(A/.35);sh=mix(0,-2.4,e);el=mix(0,-.6,e);sw=mix(0,2.1,e);tw=mix(0,.35,e);ln=mix(0,-.12,e);}
    else if(A<.6){e=ease((A-.35)/.25);sh=mix(-2.4,-.7,e);el=mix(-.6,-.4,e);sw=mix(2.1,2.5,e);tw=mix(.35,-.4,e);ln=mix(-.12,.3,e);}
    else{e=ease((A-.6)/.4);sh=mix(-.7,0,e);el=mix(-.4,0,e);sw=mix(2.5,0,e);tw=mix(-.4,0,e);ln=mix(.3,0,e);}
  }
  const env=aw>0?Math.sin(A*Math.PI):0,calm=(1-L)*(1-aw);
  r.body.position.set(-c*.045*L+idle*.012*calm,Math.cos(ph*2)*.07*L+breath*.02-env*.2,env*.3);
  r.body.rotation.set(0,-s*.07*L,c*.03*L);
  const f0=Math.pow(Math.max(0,-c),1.3),f1=Math.pow(Math.max(0,c),1.3);
  r.legs[0].rotation.x=s*.58*L+.4*env;r.legs[1].rotation.x=-s*.58*L-.45*env;
  r.knees[0].rotation.x=L*(.08+f0*.95)+.18*env;r.knees[1].rotation.x=L*(.08+f1*.95)+.4*env;
  const a1=s*.42*L+breath*.03,e1=-(.3+.4*L*Math.max(0,-s));
  r.arms[0].rotation.set(mix(-.28-s*.18*L+breath*.02,-.9,aw),0,-.08);r.elbows[0].rotation.x=mix(-(.8+.12*L*Math.max(0,s)),-1,aw);
  r.arms[1].rotation.set(mix(a1,sh,aw),0,.08);r.elbows[1].rotation.x=mix(e1,el,aw);
  r.sword.rotation.set(3.8+sw*aw+breath*.015,0,s*.04*L);
  if(r.shield){r.shield.rotation.z=-s*.03*L;r.shield.rotation.x=1.5*aw;}
  r.torso.rotation.set(.05*L+ln*aw,tw*aw+s*.1*L,c*.035*L);
  r.head.rotation.set(-r.torso.rotation.x*.7+breath*.015,-r.torso.rotation.y*.6+Math.sin(time*.55+seed*T)*.14*calm,-r.torso.rotation.z*.8);
  const flow=.05+L*.2+env*.28+idle*.015*calm;
  r.cloak.rotation.set(flow-r.torso.rotation.x*.3,-r.torso.rotation.y*.3,-s*.035*L);
  if(r.cloakMid)r.cloakMid.rotation.set(.04+L*.16*(.65+.35*Math.sin(ph*2-.9))+env*.2+Math.sin(time*2.1+seed*T)*.02*calm,Math.sin(ph-.8)*.06*L,-Math.sin(ph-.8)*.05*L);
  if(r.cloakTail)r.cloakTail.rotation.set(.03+L*.2*(.6+.4*Math.sin(ph*2-1.8))+env*.18+Math.sin(time*2.6+seed*T+1)*.03*calm,Math.sin(ph-1.5)*.1*L,-Math.sin(ph-1.5)*.08*L);
}
export function animateKnight(model,time,moving=true){animateBattleUnit(model,{time,locomotion:moving?1:0,seed:0});}
function tree(parent,x,z,scale,random,palette){
  const g=new THREE.Group();g.position.set(x,1.2,z);g.scale.setScalar(scale);parent.add(g);
  cyl(g,.5,.85,5.2,7,0xa58b66,0,2.8,0);
  const branch=cyl(g,.25,.42,3.2,6,0xa58b66,1.1,4.5,0);branch.rotation.z=-.65;
  const branch2=cyl(g,.22,.38,3,6,0xa58b66,-.9,4.8,.2);branch2.rotation.z=.6;
  const crowns=[[0,8,0,3.7],[-2.5,6.8,0,3.2],[2.7,7,.3,3.1],[.8,9.9,-.4,2.7]];
  crowns.forEach(([a,b,c,r],i)=>{const canopy=orb(g,r,palette[i%palette.length],a,b,c);canopy.scale.set(1.1,.9,1);});
  disk(g,5.8,0x526c54,0,.08,0,{transparent:true,opacity:.08,depthWrite:false});
  if(random()>.55)for(let i=0;i<3;i++)orb(g,.28,0xf6d186,(random()-.5)*4,7+random()*2,2.3);
}
function shapeIsland(){
  const shape=new THREE.Shape();shape.moveTo(-62,-78);shape.bezierCurveTo(-73,-48,-67,45,-51,75);shape.bezierCurveTo(-36,90,20,91,53,75);shape.bezierCurveTo(71,50,70,-45,59,-76);shape.bezierCurveTo(40,-91,-36,-93,-62,-78);return shape;
}
function flowerPatch(parent,x,z,random){
  for(let i=0;i<7;i++){const px=x+(random()-.5)*5,pz=z+(random()-.5)*5;cyl(parent,.035,.035,.65,4,0x75a673,px,.8,pz);orb(parent,.23,[0xf9df8c,0xfff4db,0xf0ac8a][i%3],px,1.17,pz);}
}
export const BATTLE_BOUNDS=Object.freeze({solo:{unitX:[-10,10],marchX:[-10,10],coreZ:82,spawnZ:64,laneZ:[-87,87]},army:{unitX:[-26,26],marchX:[-30,30],coreZ:82,spawnZ:64,laneZ:[-87,87],riverZ:[-6.5,6.5],bridgeZ:[-9,9],islandX:[-108,108],islandZ:[-87,87]}});
function instanced(parent,g,color,list,shadow=false){
  const m=new THREE.InstancedMesh(g,mat(color),list.length),d=new THREE.Object3D(),c=new THREE.Color();
  list.forEach((it,i)=>{d.position.set(it.x,it.y,it.z);d.rotation.set(it.rx||0,it.ry||0,it.rz||0);if(Array.isArray(it.s))d.scale.set(it.s[0],it.s[1],it.s[2]);else d.scale.setScalar(it.s||1);d.updateMatrix();m.setMatrixAt(i,d.matrix);if(it.color!==undefined)m.setColorAt(i,c.set(it.color));});
  m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;m.castShadow=shadow;m.receiveShadow=true;m.computeBoundingSphere();parent.add(m);return m;
}
/* Online-only wide terrain: march band x=-30..30, three parallel bridges, camps and flank scatter drawn with InstancedMesh. */
function buildArmyTerrain(world){
  const rnd=seeded(913),HW=BATTLE_BOUNDS.army.marchX[1],pave=[0xe6d9ba,0xf0e3c5,0xe8ddc4],leaf=[0x79ac87,0x93bd88,0xa9c699,0x87b9a0],autumn=[0xe4bd7d,0xf0ce94,0xe3c78e];
  const flat={polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1};
  const bandGeo=geo('armyBand',()=>{const g=new THREE.PlaneGeometry(HW*2,76);g.rotateX(-Math.PI/2);return g;});
  const plazaGeo=geo('armyPlaza',()=>{const g=new THREE.PlaneGeometry(HW*2+4,26);g.rotateX(-Math.PI/2);return g;});
  for(const s of [-1,1]){const band=mesh(world,bandGeo,0xd9cfb2,0,1.2,s*46.4,flat);band.castShadow=false;const plaza=mesh(world,plazaGeo,0xe9dfc3,0,1.26,s*73,{polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});plaza.castShadow=false;}
  const kerbs=[],stones=[],decks=[],posts=[],finials=[],piers=[];
  for(const sx of [-1,1])for(const sz of [-1,1])for(let z=10;z<=84;z+=5.8)kerbs.push({x:sx*(HW+.6),y:1.45,z:sz*z,ry:.02*sx});
  instanced(world,geo('armyKerb',()=>new THREE.BoxGeometry(1.2,.45,5.45)),0xc7bb9b,kerbs);
  for(const sx of [-1,1])for(const sz of [-1,1])for(const cx of [14,20.2,26.4])for(let z=10;z<58;z+=4.6)stones.push({x:sx*cx,y:1.5,z:sz*z,ry:(rnd()-.5)*.035,color:pave[Math.floor(rnd()*3)]});
  instanced(world,geo('armyStone',()=>new THREE.BoxGeometry(6,.2,4.3)),0xffffff,stones);
  for(const sx of [-1,1])for(let z=-8;z<=8;z+=1.35)decks.push({x:sx*20.5,y:1.55+Math.cos(z/9*Math.PI/2)*1.1,z});
  instanced(world,geo('armyDeck',()=>new THREE.BoxGeometry(19,.65,1.2)),0xf1e1be,decks,true);
  for(const sx of [-1,1]){const x=sx*(HW+.2);curveTube(world,[[x,3.1,-9],[x,4.1,0],[x,3.1,9]],.32,0xe5cfa1);for(const z of [-9,-6,-3,0,3,6,9]){const y=2.6+Math.cos(z/10*Math.PI/2)*.8;posts.push({x,y,z});finials.push({x,y:y+1.2,z});}}
  instanced(world,geo(['cyl',.22,.3,2.1,8].join(),()=>new THREE.CylinderGeometry(.22,.3,2.1,8)),0xf4e6c8,posts,true);
  instanced(world,geo('orb'+.34,()=>new THREE.IcosahedronGeometry(.34,2)),0xd4b16b,finials);
  for(const x of [-27,-20.5,-14,-5,5,14,20.5,27])for(const z of [-5.5,5.5])piers.push({x,y:-1.3,z});
  instanced(world,geo('armyPier',()=>new THREE.CylinderGeometry(.9,1.05,6.5,10)),0xe8dcbc,piers,true);
  const reeds=[];for(let i=0;i<110;i++){const x=(rnd()*2-1)*96;if(Math.abs(x)<32)continue;const s=.7+rnd()*.9,z=(rnd()<.5?-1:1)*(8.8+rnd()*2.6);reeds.push({x,y:1.12+.7*s,z,s,rz:(rnd()-.5)*.3,color:[0x75a673,0x8fb87d,0x9cc08a][i%3]});}
  instanced(world,geo('armyReed',()=>new THREE.ConeGeometry(.12,1.4,5)),0xffffff,reeds);
  const trunks=[],crowns=[];
  for(let t=0;t<900&&trunks.length<100;t++){const x=(rnd()*2-1)*100,z=(rnd()*2-1)*82;if(Math.abs(x)<34||Math.abs(z)<11)continue;if(Math.abs(z)>56&&Math.abs(x)<58)continue;if(x*x/(98*98)+z*z/(80*80)>1)continue;const s=.65+rnd()*.6,pal=trunks.length%7===0?autumn:leaf,n=trunks.length;trunks.push({x,y:1.2+2.6*s,z,s});[[0,8,0,3.7],[-2.5,6.8,0,3.2],[2.7,7,.3,3.1]].forEach(([a,b,c,r],k)=>crowns.push({x:x+a*s,y:1.2+b*s,z:z+c*s,s:[1.1*r*s,.9*r*s,r*s],color:pal[(k+n)%pal.length]}));}
  instanced(world,geo(['cyl',.5,.85,5.2,7].join(),()=>new THREE.CylinderGeometry(.5,.85,5.2,7)),0xa58b66,trunks);
  instanced(world,geo('armyLeaf',()=>new THREE.IcosahedronGeometry(1,1)),0xffffff,crowns);
  const stems=[],blooms=[],bushes=[],bloomCols=[0xf9df8c,0xfff4db,0xf0ac8a];
  for(let i=0;i<34;i++){const sd=i%2?1:-1,x=sd*(36+rnd()*62),z=(rnd()-.5)*140;if(Math.abs(z)>56&&Math.abs(x)<58)continue;if(x*x/(100*100)+z*z/(82*82)>1)continue;for(let k=0;k<7;k++){const px=x+(rnd()-.5)*5,pz=z+(rnd()-.5)*5;stems.push({x:px,y:1.45,z:pz});blooms.push({x:px,y:1.82,z:pz,color:bloomCols[k%3]});}bushes.push({x:x+2,y:1.7,z,s:[2.2,.9,1.7],color:0x88b58b});}
  instanced(world,geo(['cyl',.035,.035,.65,4].join(),()=>new THREE.CylinderGeometry(.035,.035,.65,4)),0x75a673,stems);
  instanced(world,geo('orb'+.23,()=>new THREE.IcosahedronGeometry(.23,2)),0xffffff,blooms);
  instanced(world,geo('armyLeaf',()=>new THREE.IcosahedronGeometry(1,1)),0xffffff,bushes);
  const rocks=[];for(let i=0;i<64;i++){const a=rnd()*Math.PI*2,rr=.9+rnd()*.1;rocks.push({x:Math.sin(a)*106*rr,y:-.3,z:Math.cos(a)*85*rr,ry:rnd()*6,s:[1+rnd(),.6+rnd()*.9,1+rnd()],color:[0xd3d1bc,0xbcc4b2,0xe8ddc0][i%3]});}
  instanced(world,geo('rocks',()=>new THREE.DodecahedronGeometry(2.2,1)),0xffffff,rocks,true);
  const tentBase=[],tentTop=[];
  for(const s of [-1,1])for(const sx of [-1,1])for(let r=0;r<3;r++)for(let c=0;c<4;c++){const x=sx*(37+c*4.6),z=s*(63+r*5.5);tentBase.push({x,y:1.85,z});tentTop.push({x,y:4,z,ry:rnd()*6,color:s<0?PALETTE.blue:PALETTE.red});}
  instanced(world,geo('armyTentBase',()=>new THREE.CylinderGeometry(2.3,2.3,1.3,8)),0xf3e6c6,tentBase,true);
  instanced(world,geo('armyTentTop',()=>new THREE.ConeGeometry(2.4,3,5)),0xffffff,tentTop,true);
}
export function buildDaylightWorld(scene,{army=false}={}){
  const random=seeded(412);scene.background=new THREE.Color(0xe9f2e9);scene.fog=new THREE.Fog(0xe9f2e9,army?260:190,army?560:420);
  scene.add(new THREE.HemisphereLight(0xfff9e9,0x87aba0,2.4));
  const sun=new THREE.DirectionalLight(0xfff1cf,3.3);sun.position.set(-65,110,50);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-95,right:95,top:95,bottom:-95,near:1,far:250});sun.shadow.normalBias=.07;sun.shadow.bias=-.0003;sun.shadow.radius=3;scene.add(sun);
  const fill=new THREE.DirectionalLight(0xc8ece8,.8);fill.position.set(60,35,-60);scene.add(fill);
  const world=new THREE.Group();scene.add(world);
  const sea=mesh(world,new THREE.PlaneGeometry(1500,1500),0xa8d5cf,0,-4.6,0,{physical:true,clearcoat:.8,clearcoatRoughness:.12,roughness:.18,metalness:.12});sea.rotation.x=-Math.PI/2;sea.receiveShadow=true;
  const shape=shapeIsland(),bank=new THREE.ExtrudeGeometry(shape,{depth:4,bevelEnabled:true,bevelThickness:.6,bevelSize:1.8,bevelSegments:3,steps:1});bank.rotateX(-Math.PI/2);
  const shore=mesh(world,bank,0xe4d4b0,0,-4,0);
  const landGeo=new THREE.ShapeGeometry(shape,48);landGeo.rotateX(-Math.PI/2);const WX=army?1.6:1;if(army){bank.scale(WX,1,1);landGeo.scale(WX,1,1);}
  mesh(world,landGeo,0x9ebd8b,0,1.12,0);
  const grassGeo=new THREE.PlaneGeometry(1,1);
  // Soft grassy clearings keep the lane readable.
  for(let i=0;i<25;i++){const patch=disk(world,3+random()*5,[0xaac59b,0xbdcfa8,0xa1bd92][i%3],(random()-.5)*112*WX,1.16,(random()-.5)*96);patch.scale.set(1.5,.8,1);patch.castShadow=false;}
  const river=mesh(world,new THREE.PlaneGeometry(army?200:120,13),0x62b4b0,0,1.22,0,{physical:true,clearcoat:1,clearcoatRoughness:.08,roughness:.12,metalness:.18});river.rotation.x=-Math.PI/2;river.rotation.z=-.05;
  for(const z of [-7.3,7.3]){const edge=box(world,army?211:131,.25,2.2,0xded3af,0,1.32,z);edge.rotation.y=.05;}
  // Hand laid limestone paving; subtle random widths avoid a grid-like board.
  const roadGeo=new THREE.PlaneGeometry(20,174);roadGeo.rotateX(-Math.PI/2);mesh(world,roadGeo,0xd5caad,0,1.3,0);
  for(let z=-84;z<85;z+=4.6)for(let col=-1;col<=1;col++){const stone=box(world,6.05,.2,4.3,[0xe6d9ba,0xf0e3c5,0xe8ddc4][Math.floor(random()*3)],col*6.3,1.5,z);stone.rotation.y=(random()-.5)*.035;}
  for(const side of [-1,1])for(let z=-84;z<=84;z+=5.8){const border=box(world,1.1,.42,5.45,0xc7bb9b,side*10.2,1.5,z);border.rotation.y=.02;}
  // A raised arched bridge, with balusters and copper finials.
  for(let z=-8;z<=8;z+=1.35){const y=1.55+Math.cos(z/9*Math.PI/2)*1.1;box(world,21,.65,1.2,0xf1e1be,0,y,z);}
  for(const x of [-10.5,10.5]){
    curveTube(world,[[x,3.1,-9],[x,4.1,0],[x,3.1,9]],.32,0xe5cfa1);
    for(const z of [-9,-6,-3,0,3,6,9]){const y=2.6+Math.cos(z/10*Math.PI/2)*.8;cyl(world,.22,.3,2.1,8,0xf4e6c8,x,y,z);orb(world,.34,0xd4b16b,x,y+1.2,z);}
  }
  const leafColors=[0x79ac87,0x93bd88,0xa9c699,0x87b9a0];
  const trees=[[-50,-38],[-43,-42],[-35,-44],[-50,-22],[-39,-25],[-29,-28],[-54,-8],[-44,-6],[-28,-13],[-54,14],[-44,19],[-31,24],[-53,33],[-43,39],[-27,43],[-13,49],[23,-46],[37,-43],[49,-33],[30,-28],[44,-19],[56,-13],[28,-10],[39,12],[53,9],[29,24],[45,27],[57,30],[27,43],[41,42],[55,44]];
  (army?[]:trees).forEach(([x,z],i)=>tree(world,x+random()*3,z+random()*3,.65+random()*.55,random,i%7===0?[0xe4bd7d,0xf0ce94,0xe3c78e]:leafColors));
  const rockGeo=geo('rocks',()=>new THREE.DodecahedronGeometry(2.2,1));
  for(let i=0;i<(army?0:52);i++){const a=random()*Math.PI*2,rr=.9+random()*.1,x=Math.sin(a)*65*rr,z=Math.cos(a)*53*rr;const rock=mesh(world,rockGeo,[0xd3d1bc,0xbcc4b2,0xe8ddc0][i%3],x,-.3,z);rock.scale.set(1+random(),.6+random()*.9,1+random());rock.rotation.y=random()*6;}
  for(let i=0;i<(army?0:22);i++){const side=i%2?1:-1,x=side*(15+random()*38),z=(random()-.5)*92;flowerPatch(world,x,z,random);const bush=orb(world,1.4,0x88b58b,x+2,2,z);bush.scale.set(1.6,.65,1.2);}
  for(const z of [-72,-48,-24,24,48,72])for(const x of army?[-32.5,32.5]:[-13.5,13.5]){cyl(world,.3,.5,3,8,0xd7bc7e,x,3,z);const lantern=box(world,.8,1.2,.8,0xfff0b6,x,4.6,z,{emissive:0xffd57b,emissiveIntensity:.2});roof(world,.75,.7,0x8a9a78,x,5.5,z);}
  // Blue and terracotta cloth banners identify the two camps.
  for(const side of [-1,1])for(const x of army?[-34,34]:[-18,18]){cyl(world,.11,.15,8,8,0xb59965,x,5,side*72);const flag=box(world,3.3,2,.08,side<0?PALETTE.blue:PALETTE.red,x+1.6,8.4,side*72);flag.rotation.y=.18;}
  if(army){
    buildArmyTerrain(world);
    // Identical static lamps, posts and bridge details share draw calls.
    const groups=new Map();
    for(const o of world.children){
      if(!o.isMesh||o.isInstancedMesh||o.material.transparent||o===river)continue;
      const key=[o.geometry.id,o.material.id,o.castShadow,o.receiveShadow].join(':');
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(o);
    }
    for(const parts of groups.values()){
      if(parts.length<3)continue;
      const first=parts[0],batch=new THREE.InstancedMesh(first.geometry,first.material,parts.length);
      batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;
      parts.forEach((o,i)=>{o.updateMatrix();batch.setMatrixAt(i,o.matrix);world.remove(o);});
      world.add(batch);
    }
  }
  const glints=new THREE.Group();world.add(glints);for(let i=0;i<70;i++){const x=(random()-.5)*420,z=(random()-.5)*360;if(Math.abs(x)<72*WX&&Math.abs(z)<62)continue;const glint=mesh(glints,new THREE.PlaneGeometry(1+random()*2,.12),0xe7f6e8,x,-4.4,z,{transparent:true,opacity:.5,depthWrite:false});glint.rotation.x=-Math.PI/2;glint.userData.phase=random()*6;}
  const foam=new THREE.Group();world.add(foam);const FN=army?44:28;for(let i=0;i<FN;i++){const a=i/FN*Math.PI*2,x=Math.sin(a)*70*WX,z=Math.cos(a)*57;const f=box(foam,army?3.4:2.5,.035,.3,0xeaf1d5,x,-3.4,z);f.rotation.y=army?Math.atan2(Math.sin(a)*57,Math.cos(a)*70*WX):-a;f.material=mat(0xeaf1d5,{transparent:true,opacity:.7,depthWrite:false});}
  return {world,glints,water:river,army,bounds:army?BATTLE_BOUNDS.army:BATTLE_BOUNDS.solo,update(time){for(const item of glints.children)item.material.opacity=.32+Math.sin(time*.7+item.userData.phase)*.18;}};
}
