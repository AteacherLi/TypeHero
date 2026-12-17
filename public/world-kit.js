import * as THREE from 'three';

// Sunlit village kit: every asset is generated here, fits a 1 x 1 lot and is merged into one matte and one glossy mesh.
const cache=new Map(),shapes=new Map();
const MATTE=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86,metalness:.02,side:THREE.DoubleSide});
const GLOSS=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.24,metalness:.38});
const shape=(key,make)=>{if(!shapes.has(key))shapes.set(key,make());return shapes.get(key);};
const box=(w,h,d)=>shape('b'+[w,h,d],()=>new THREE.BoxGeometry(w,h,d));
const cyl=(rt,rb,h,n=18)=>shape('c'+[rt,rb,h,n],()=>new THREE.CylinderGeometry(rt,rb,h,n));
const ball=r=>shape('s'+r,()=>new THREE.SphereGeometry(r,16,12));
const rbox=(w,h,d,r=.012)=>shape('r'+[w,h,d,r],()=>{
  const g=new THREE.BoxGeometry(w,h,d,3,3,3),p=g.attributes.position,n=g.attributes.normal,half=[w/2,h/2,d/2],bevel=Math.min(r,w*.45,h*.45,d*.45);
  for(let i=0;i<p.count;i++){
    const v=[p.getX(i),p.getY(i),p.getZ(i)].map((c,a)=>Math.abs(c)<half[a]*.9?Math.sign(c)*(half[a]-bevel):c);
    const inner=v.map((c,a)=>Math.max(-half[a]+bevel,Math.min(half[a]-bevel,c))),out=new THREE.Vector3(v[0]-inner[0],v[1]-inner[1],v[2]-inner[2]).normalize();
    p.setXYZ(i,inner[0]+out.x*bevel,inner[1]+out.y*bevel,inner[2]+out.z*bevel);n.setXYZ(i,out.x,out.y,out.z);
  }
  return g;
});
const leafShape=()=>shape('leaf',()=>{const T=[0,.35,.72,1],W=[0,.38,.28,0],pos=[],idx=[];T.forEach((t,i)=>{const z=.2*t*t,w=W[i];pos.push(-w,t,z-.05*w,0,t,z+.045,w,t,z-.05*w);});for(let i=0;i<3;i++){const a=i*3,c=a+3;idx.push(a,c,a+1,a+1,c,c+1,a+1,c+1,a+2,a+2,c+1,c+2);}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;});

function builder(seed){
  const matte=[],gloss=[];let s=seed;
  const rand=()=>(s=(s*16807)%2147483647)/2147483647;
  function add(geometry,color,p,r=[0,0,0],size=[1,1,1],shine=false){
    const g=geometry.index?geometry.toNonIndexed():geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p),new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),new THREE.Vector3(...size)));
    const count=g.attributes.position.count,col=new Float32Array(count*3),c=new THREE.Color(color).multiplyScalar(.93+rand()*.14);
    for(let i=0;i<count;i++)c.toArray(col,i*3);
    (shine?gloss:matte).push([g.attributes.position.array,g.attributes.normal.array,col]);
  }
  function finish(){
    return [[matte,MATTE],[gloss,GLOSS]].filter(([list])=>list.length).map(([list,material])=>{
      const geometry=new THREE.BufferGeometry(),total=list.reduce((sum,e)=>sum+e[0].length,0);
      ['position','normal','color'].forEach((name,k)=>{const data=new Float32Array(total);let at=0;for(const e of list){data.set(e[k],at);at+=e[k].length;}geometry.setAttribute(name,new THREE.BufferAttribute(data,3));});
      geometry.computeBoundingSphere();return {geometry,material};
    });
  }
  return {add,finish,rand};
}
function leaves(b,x,y,z,radius,count,size,colors){
  for(let i=0;i<count;i++){
    const a=b.rand()*6.283,u=b.rand()*2-1,d=radius*(.45+.55*b.rand()),q=Math.sqrt(1-u*u);
    b.add(leafShape(),colors[i%colors.length],[x+Math.cos(a)*q*d,y+u*d*.8,z+Math.sin(a)*q*d],[b.rand()*2-1,b.rand()*6.283,b.rand()*2-1],[size,size,size]);
  }
}
function limb(b,from,to,r0,r1,color){
  const a=new THREE.Vector3(...from),dir=new THREE.Vector3(...to).sub(a),len=dir.length(),e=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.clone().normalize()));
  a.addScaledVector(dir,.5);b.add(cyl(r1,r0,len,10),color,[a.x,a.y,a.z],[e.x,e.y,e.z]);
}
function tree(b,x,z,h){const dk=[0x3d6b3a,0x477a3f,0x52853f],md=[0x5b8f47,0x699c4d,0x76a752],lt=[0x86b45c,0x95bf64,0xa3c76d],wood=0x7a5a3d,bark=0x6b4d34,lean=(b.rand()-.5)*.1*h;b.add(cyl(h*.03,h*.075,h*.07,12),bark,[x,h*.035,z]);let ox=x,oz=z,oy=h*.05;for(let i=0;i<5;i++){const t=(i+1)/5,nx=x+lean*t*t,nz=z+lean*.4*t,ny=h*.56*t;limb(b,[ox,oy,oz],[nx,ny,nz],h*(.058-.03*(i/5)),h*(.058-.03*t),i%2?wood:bark);ox=nx;oz=nz;oy=ny;}const tx=ox,tz=oz;for(let i=0;i<7;i++){const a=i*2.399+b.rand()*.4,f=.38+.035*i,u=f/.56,sx=x+lean*u*u,sz=z+lean*.4*u,rr=h*(.15+.09*b.rand()+.012*i),ex=sx+Math.cos(a)*rr,ey=h*(.58+.04*i+.05*b.rand()),ez=sz+Math.sin(a)*rr;limb(b,[sx,h*f,sz],[ex,ey,ez],h*.02,h*.01,wood);for(let k=0;k<2;k++){const a2=a+(k?.7:-.7),r2=rr*.45,x2=ex+Math.cos(a2)*r2,z2=ez+Math.sin(a2)*r2,y2=ey+h*.07;limb(b,[ex,ey,ez],[x2,y2,z2],h*.01,h*.005,wood);leaves(b,x2,y2,z2,h*.12,26,h*.065,y2>h*.78?lt:md);}leaves(b,ex,ey+h*.03,ez,h*.15,34,h*.07,ey>h*.75?md.concat(lt):dk.concat(md));}[[.7,.22,dk.concat(md),70],[.82,.2,md,70],[.93,.13,lt,50]].forEach(([y,r,c,n])=>leaves(b,tx,h*y,tz,h*r,n,h*.07,c));}
function bush(b,x,z,r){leaves(b,x,.05+r*.7,z,r,70,r*.55,[0x5d8d46,0x739f4f,0x87ad5a]);}
function blooms(b,x,y,z,spread,count){
  for(let i=0;i<count;i++){const px=x+(b.rand()-.5)*spread,pz=z+(b.rand()-.5)*.035;b.add(cyl(.002,.002,.035,5),0x5b8540,[px,y+.017,pz]);b.add(ball(.009),[0xf2a0b4,0xf6d35b,0xfff6e8,0xe56b55][i%4],[px,y+.037,pz],[0,0,0],[1,.7,1]);}
}
function pane(b,x,y,z,a,shutter){
  const at=(lx,ly,lz)=>[x+lx*Math.cos(a)+lz*Math.sin(a),y+ly,z-lx*Math.sin(a)+lz*Math.cos(a)],turn=[0,a,0];
  b.add(rbox(.12,.14,.022,.005),0xfff4dc,at(0,0,.004),turn);
  b.add(box(.094,.114,.006),0x8fc4d4,at(0,0,.017),turn,[1,1,1],true);
  b.add(box(.008,.114,.008),0xfff4dc,at(0,0,.022),turn);b.add(box(.094,.008,.008),0xfff4dc,at(0,.008,.022),turn);
  b.add(rbox(.15,.018,.045,.006),0xd9c7a2,at(0,-.08,.018),turn);
  for(const side of [-1,1]){b.add(rbox(.04,.138,.012,.004),shutter,at(side*.084,0,.01),turn);for(let k=0;k<6;k++)b.add(box(.032,.006,.006),shutter,at(side*.084,-.05+k*.02,.019),turn);}
}
function roof(b,w,d,base,rise,cz,color,wall){
  const tri=new THREE.Shape();tri.moveTo(-w/2,0);tri.lineTo(w/2,0);tri.lineTo(0,rise);tri.closePath();
  const gable=new THREE.ExtrudeGeometry(tri,{depth:d,bevelEnabled:false});gable.translate(0,0,-d/2);b.add(gable,wall,[0,base,cz]);
  const ex=w/2+.06,ey=base-.06*rise/(w/2),top=base+rise+.012,angle=Math.atan2(top-ey,ex),len=Math.hypot(ex,top-ey),deep=d+.1,rows=9,cols=Math.round(deep/.045),cw=deep/cols;
  for(const side of [-1,1]){
    b.add(box(len,.012,deep),0x7b5a42,[side*ex/2,(ey+top)/2-.008,cz],[0,0,-side*angle]);
    for(let i=0;i<rows;i++){const t=(i+.5)/rows;for(let j=0;j<cols;j++)b.add(box(len/rows*1.18,.011,cw*.9),color,[side*ex*(1-t),ey+(top-ey)*t+.004,cz-deep/2+(j+.5)*cw],[0,0,-side*(angle-.07)]);}
    for(const end of [-1,1])b.add(box(len,.028,.014),0xf4e6c6,[side*ex/2,(ey+top)/2-.004,cz+end*deep/2],[0,0,-side*angle]);
    b.add(cyl(.011,.011,deep,10),0x8c9a99,[side*ex,ey-.008,cz],[Math.PI/2,0,0],[1,1,1],true);
  }
  b.add(cyl(.022,.022,deep+.02,12),color,[0,top+.008,cz],[Math.PI/2,0,0]);
}
function house(kind){
  const style={
    'building-small-a':{seed:11,wall:0xf6e4bd,roof:0xbd5f43,trim:0x7d5639,shutter:0x4f8b78,w:.6,d:.48,h:.42},
    'building-small-b':{seed:23,wall:0xd5e0c2,roof:0x526f78,trim:0xf7ecd2,shutter:0xb9614a,w:.64,d:.46,h:.4},
    'building-garage':{seed:37,wall:0xe8c6a0,roof:0x97503c,trim:0x6b5743,shutter:0x41718a,w:.72,d:.5,h:.31}
  }[kind];
  const b=builder(style.seed),{w,d,h,wall,trim,shutter}=style,cz=-.08,front=cz+d/2,base=.05+h,garage=kind==='building-garage';
  b.add(rbox(.98,.04,.98,.014),0x91ad68,[0,.02,0]);
  for(let i=0;i<8;i++)for(let j=0;j<3;j++)b.add(rbox(.108,.016,.074,.006),0xd8c9a8,[-.41+i*.117+(j%2)*.012,.044,front+.08+j*.082]);
  for(let i=0;i<12;i++)b.add(rbox(.077,.03,.035,.008),0xb9b09c,[-.45+i*.082,.052,.47]);
  b.add(rbox(w,h,d),wall,[0,.05+h/2,cz]);
  for(const side of [-1,1])for(let i=0;i<9;i++){b.add(rbox(.07,.035,.022,.006),0xc4b89e,[-w/2+.035+i*(w-.07)/8,.07,cz+side*(d/2+.006)]);}
  for(const x of [-w/2,w/2])for(const z of [-d/2,d/2])b.add(rbox(.032,h,.032,.006),trim,[x,.05+h/2,cz+z]);
  b.add(rbox(w+.025,.022,d+.025,.005),trim,[0,base-.012,cz]);
  if(!garage)b.add(rbox(w+.016,.016,d+.016,.004),trim,[0,.05+h*.52,cz]);
  roof(b,w,d,base,garage?.19:.25,cz,style.roof,wall);b.add(rbox(w+.024,.05,d+.024,.008),0xb9ad96,[0,.075,cz]);for(const sd of [-1,1])for(let i=0;i<10;i++){const zz=cz-d/2+.02+i*(d-.04)/9;b.add(rbox(.05,.012,.014,.004),trim,[sd*(w/2+.05),base-.012,zz],[0,0,sd*.12]);b.add(rbox(.02,.026,.016,.004),trim,[sd*(w/2+.018),base-.03,zz]);}if(kind==='building-small-a'){b.add(rbox(.27,.014,.15,.004),style.roof,[0,.292,front+.08],[.14,0,0]);b.add(rbox(.27,.01,.012,.003),trim,[0,.283,front+.15],[.14,0,0]);for(const px of [-.115,.115])b.add(cyl(.007,.008,.24,10),trim,[px,.17,front+.14]);b.add(rbox(.26,.02,.1,.005),0xcabd9f,[0,.06,front+.11]);}
  if(garage){
    b.add(rbox(.36,.235,.02,.006),trim,[-.09,.165,front+.004]);
    for(let k=0;k<9;k++)b.add(rbox(.32,.022,.014,.005),shutter,[-.09,.067+k*.0238,front+.018],[0,0,0],[1,1,1],true);
    pane(b,.23,.19,front,0,0x6f8f86);
    for(const x of [.3,.39]){b.add(cyl(.036,.036,.09,16),0x9b6b42,[x,.095,front+.11]);for(const y of [.072,.118])b.add(cyl(.038,.038,.008,16),0x4f5654,[x,y,front+.11],[0,0,0],[1,1,1],true);}
    for(let k=0;k<3;k++)b.add(shape('tyre',()=>new THREE.TorusGeometry(.038,.016,10,22)),0x34383a,[-.38,.07+k*.031,front+.12],[Math.PI/2,0,0]);
  }else{
    b.add(rbox(.13,.205,.022,.006),trim,[0,.152,front+.004]);b.add(rbox(.1,.18,.018,.005),shutter,[0,.142,front+.016]);
    b.add(ball(.008),0xe0b64f,[.028,.14,front+.03],[0,0,0],[1,1,1],true);b.add(rbox(.17,.022,.07,.006),0xcabd9f,[0,.052,front+.036]);
    for(const x of [-w*.31,w*.31]){pane(b,x,.165,front,0,shutter);pane(b,x,.05+h*.75,front,0,shutter);b.add(rbox(.13,.032,.04,.008),0x8a5f40,[x,.068,front+.028]);blooms(b,x,.075,front+.03,.11,9);}
    pane(b,0,.05+h*.75,front,0,shutter);
  }
  for(const side of [-1,1])for(const z of [-.11,.11])for(const y of garage?[.2]:[.165,.05+h*.75])pane(b,side*w/2,y,cz+z,side*Math.PI/2,shutter);
  for(const x of [-w*.24,w*.24])pane(b,x,garage?.2:.05+h*.7,cz-d/2,Math.PI,shutter);
  b.add(rbox(.078,.21,.078,.008),0xb77a5c,[w*.24,base+.19,cz-.08]);
  for(let k=0;k<6;k++)b.add(box(.081,.004,.081),0xe3cfae,[w*.24,base+.13+k*.028,cz-.08]);
  b.add(rbox(.1,.02,.1,.006),0xd8c9a8,[w*.24,base+.305,cz-.08]);b.add(cyl(.018,.022,.04,12),0x9a5540,[w*.24,base+.335,cz-.08]);
  if(kind==='building-small-b'){
    for(let i=0;i<10;i++){const x=-.27+i*.06;b.add(rbox(.059,.012,.12,.004),i%2?0xfff1d6:0xc9604a,[x,.292,front+.055],[.42,0,0]);b.add(ball(.029),i%2?0xfff1d6:0xc9604a,[x,.264,front+.11],[0,0,0],[1,.55,.25]);}
  }
  b.add(cyl(.006,.008,.27,10),0x46534e,[.42,.175,.35],[0,0,0],[1,1,1],true);b.add(rbox(.04,.05,.04,.008),0xffdf8a,[.42,.33,.35],[0,0,0],[1,1,1],true);b.add(cyl(.004,.034,.022,12),0x46534e,[.42,.366,.35]);
  for(let i=0;i<13;i++){const z=-.45+i*.06;for(const x of [-.46,.46]){b.add(rbox(.014,.095,.022,.005),0xf2e4c2,[x,.085,z]);}}
  for(let i=0;i<15;i++)b.add(rbox(.022,.095,.014,.005),0xf2e4c2,[-.43+i*.0614,.085,-.46]);
  for(const y of [.07,.11]){for(const x of [-.46,.46])b.add(box(.01,.012,.74),0xe5d3ac,[x,y,-.09]);b.add(box(.9,.012,.01),0xe5d3ac,[0,y,-.46]);}
  bush(b,-.39,-.33,.065);bush(b,.39,-.3,.075);bush(b,-.4,.12,.05);bush(b,.4,.14,.045);
  return b.finish();
}
function grove(tall){
  const b=builder(tall?71:53);
  b.add(rbox(.99,.035,.99,.012),0x8fad63,[0,.018,0]);
  const spots=tall?[[-.24,-.2,.88],[.24,-.12,.72],[-.05,.24,.62]]:[[-.2,-.14,.6],[.23,.1,.5]];
  for(const [x,z,h] of spots)tree(b,x,z,h);
  for(let i=0;i<260;i++)b.add(leafShape(),[0x7fa650,0x94b860,0x6b9446][i%3],[(b.rand()-.5)*.94,.034,(b.rand()-.5)*.94],[(b.rand()-.5)*.7,b.rand()*6.283,(b.rand()-.5)*.7],[.014,.04+b.rand()*.025,.014]);
  for(let i=0;i<7;i++)b.add(ball(.035),0xbdb7a6,[(b.rand()-.5)*.8,.04,(b.rand()-.5)*.8],[b.rand(),b.rand()*6,0],[1,.55,.75]);
  bush(b,.34,-.34,.08);bush(b,-.34,.3,.07);blooms(b,.05,.035,.4,.3,14);blooms(b,-.36,.035,-.4,.18,8);
  return b.finish();
}
const MAKERS={'building-small-a':()=>house('building-small-a'),'building-small-b':()=>house('building-small-b'),'building-garage':()=>house('building-garage'),'grass-trees':()=>grove(false),'grass-trees-tall':()=>grove(true)};
export async function loadVillageKit(){
  return {place(parent,name,x,y,z,size=1,rotation=0){
    if(!MAKERS[name])return null;
    if(!cache.has(name))cache.set(name,MAKERS[name]());
    const model=new THREE.Group();model.name=name;
    for(const {geometry,material} of cache.get(name)){const part=new THREE.Mesh(geometry,material);part.castShadow=true;part.receiveShadow=true;part.userData.sharedKit=true;model.add(part);}
    model.position.set(x,y,z);model.scale.setScalar(size);model.rotation.y=rotation;parent.add(model);return model;
  }};
}
export const WORLD_COLORS={cream:0xfff3d8,jade:0x388b79,sage:0x91ad79,leaf:0x679562,soil:0x92705a,clay:0xd78b68,stone:0xe4ceaa,water:0x7fbeb6};
export function sunnyLights(scene,size=35){
  scene.add(new THREE.HemisphereLight(0xfff9e7,0x91aa82,2.5));
  const sun=new THREE.DirectionalLight(0xfff1d2,3);sun.position.set(-20,35,18);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-size,right:size,top:size,bottom:-size,near:1,far:150});sun.shadow.normalBias=.045;sun.shadow.bias=-.0002;scene.add(sun);return sun;
}
