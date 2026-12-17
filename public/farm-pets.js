import * as THREE from 'three';
import {mergeParts} from './farm-geometry.js';

const coats={dog:0xdc8736,cat:0xffb840,rabbit:0xfff8ed,fox:0xe45422,panda:0xfff8ed,duck:0xffd22f,dragon:0xffb329};
const ink=0x281f2b,cream=0xfff2d9,pink=0xff9397,orange=0xff7826;
const sphere=new THREE.SphereGeometry(1,10,7),point=new THREE.ConeGeometry(1,2,7);
const fur=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9});

// One draw per independently moving part, shared material across species.
export function model(type){
  const coat=coats[type],panda=type==='panda',duck=type==='duck',bunny=type==='rabbit';
  const root=new THREE.Group(),parts=[],wings=[],dragon=type==='dragon';
  function part(color,x,y,z,w,h=w,d=w,rx=0,rz=0,geometry=sphere){
    const matrix=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,0,rz));
    matrix.scale(new THREE.Vector3(w,h,d)).setPosition(x,y,z);
    parts.push({geometry,color:new THREE.Color(color),matrix});
  }
  function join(parent,x=0,y=0,z=0){
    const mesh=new THREE.Mesh(mergeParts(parts,{colors:true}),fur);
    parts.length=0;mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }
  const width=panda?.56:.46;
  part(coat,0,.61,0,width,duck?.47:.5,.63);
  part(cream,0,.56,.35,width*.8,.39,.31);
  if(panda)part(ink,0,.82,.23,.56,.37,.42);
  if(duck)for(const s of [-1,1])part(0xffb324,s*.4,.66,-.08,.15,.24,.4,.3);
  if(type==='cat')for(const z of [-.36,-.12,.12])part(0xb65021,0,1.08-z*z,z,.23,.06,.055);
  part(type==='fox'?0x23947e:0xce333c,0,.94,.32,.45,.11,.41);
  part(0xffc030,0,.87,.72,.095);
  const body=join(root);
  if(dragon){
    const shape=new THREE.Shape();
    shape.moveTo(0,0);shape.lineTo(.32,.58);shape.lineTo(.99,.82);
    shape.quadraticCurveTo(.78,.57,.92,.27);
    shape.quadraticCurveTo(.61,.43,.55,.02);
    shape.quadraticCurveTo(.29,.19,0,0);
    const wing=new THREE.ExtrudeGeometry(shape,{depth:.055,bevelEnabled:false});
    part(0x147978,0,0,0,1,1,1,0,0,wing);
    part(0xffb944,.31,.33,.065,.085,.36,.052,0,-.43,point);
    part(coat,.62,.68,.026,.41,.066,.075,0,.34);
    const right=join(body,.29,.84,-.22),left=right.clone();
    left.position.x=-.29;left.scale.x=-1;body.add(left);wings.push(left,right);
  }
  part(coat,0,0,0,panda?.64:.57,.53,.51);
  for(const s of [-1,1]){
    if(panda){
      part(ink,s*.43,.39,-.05,.225);
      part(ink,s*.245,.05,.441,.16,.205,.07,0,-s*.5);
    }else if(bunny){
      part(coat,s*.24,.65,0,.155,.51,.14,-.16,-s*.17);
      part(pink,s*.24,.68,.092,.084,.4,.068,-.16,-s*.17);
    }else if(dragon){
      part(0xfff2c0,s*.32,.5,-.12,.135,.36,.14,-.43,-s*.26,point);
      part(coat,s*.51,.17,-.12,.14,.28,.12,-.38,-s*.9,point);
      part(ink,s*.102,-.09,.642,.034,.043,.02);
    }else if(!duck){
      const h=type==='fox'?.37:.27;
      part(type==='fox'?ink:coat,s*.35,.43,0,.236,h,.2,0,-s*.29,point);
      part(type==='dog'?0x803822:pink,s*.35,.445,.083,.145,h*.67,.16,0,-s*.29,point);
      if(type==='cat')for(const y of [-.12,-.02])part(ink,s*.48,y,.37,.2,.013,.013,0,s*y);
      if(type==='dog')part(cream,s*.22,.21,.42,.085,.04,.045);
    }
    if(!duck&&!dragon)part(cream,s*.134,-.145,.402,type==='fox'?.31:.22,.162,.168,0,s*.17);
    part(duck?pink:0xf48b75,s*.363,-.092,.373,.082,.048,.045);
  }
  if(duck){
    part(orange,0,-.111,.523,.245,.095,.24);
    part(0xffb324,.05,.503,-.05,.09,.164,.089,-.45,-.35);
  }else if(dragon){
    part(0xffe3a4,0,-.152,.455,.315,.178,.2);
    part(0xf06030,0,.49,.16,.11,.17,.1,-.34,0,point);
  }else part(bunny||type==='cat'?pink:ink,0,-.067,.572,.09,.068,.072);
  const head=join(body,0,1.3,.39);
  for(const s of [-1,1]){
    part(ink,s*.225,0,.47,.077,.103,.062);
    part(0xffffff,s*.225-.015,.035,.53,.026);
  }
  const eyes=join(head,0,.047,0);
  if(dragon){
    part(coat,0,.08,-.4,.21,.62,.21,-1.39,0,point);
    for(let i=0;i<3;i++)part(0xffba40,0,.28,-.13-i*.23,.085,.13,.095,-.52,0,point);
    part(0xff8136,0,.25,-.93,.115,.21,.12,-.76,0,point);
  }else if(type==='fox'){
    part(coat,0,.22,-.33,.24,.25,.52,.55);
    part(cream,0,.47,-.73,.18,.175,.26,.55);
  }else if(type==='cat'){
    part(coat,0,.32,-.12,.105,.45,.1,-.28);
    part(0xa0451e,0,.71,-.21,.115,.16,.11);
  }else if(type==='dog'){
    part(coat,0,.21,-.16,.165,.325,.16,-.55);
    part(cream,0,.46,-.1,.17,.154,.16);
  }else part(coat,0,.06,-.1,.19);
  const tail=join(body,0,.68,-.47);
  const legs=[];
  for(const side of [-1,1]){
    for(const end of duck?[0]:[-1,1]){
      const color=duck?orange:panda||type==='fox'?ink:coat;
      part(color,side*.24,-.145,.33*end,.138,.21,.14);
      part(panda||duck?color:cream,side*.24,-.29,.33*end+.05,.15,.11,bunny||duck?.25:.17);
    }
    legs.push(join(root,0,.4,0));
  }
  return {root,body,head,eyes,tail,legs,wings};
}

export function createFarmPet(scene,ground){
  const cache=new Map(),anchor=new THREE.Vector3(),center=new THREE.Vector3();
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(.77,18),new THREE.MeshBasicMaterial({
    color:0x382916,transparent:true,opacity:.25,depthWrite:false
  }));
  shadow.rotation.x=-Math.PI/2;shadow.visible=false;scene.add(shadow);
  // The patrol follows the grass strip between the beds and the south fence.
  const state={type:null,action:'巡逻',age:0,route:0,attention:0,rest:0,heading:.68};
  let rig;
  function select(type){
    if(!Object.hasOwn(coats,type))type=null;
    if(state.type===type)return false;
    if(rig)rig.root.removeFromParent();
    Object.assign(state,{type,action:'巡逻',age:0,route:0,attention:0,rest:0,heading:.68});
    shadow.visible=!!type;
    rig=null;
    if(type){
      if(!cache.has(type))cache.set(type,model(type));
      rig=cache.get(type);scene.add(rig.root);update(0,true);
    }
    return true;
  }
  function greet(guard=false){
    if(!rig)return;
    state.attention=2.5;state.action=guard?'护院':'撒欢';
    state.age=0;
  }
  function update(dt,calm){
    if(!rig)return;
    const {root,body,head,eyes,tail,legs}=rig;
    const s=state;
    if(calm)dt=0;
    s.age+=dt;
    s.attention=Math.max(0,s.attention-dt);
    const cycle=s.age%26;
    if(!s.attention)s.action=cycle<9||cycle>=13&&cycle<21?'巡逻':cycle<13?'玩耍':'睡觉';
    const walk=s.action==='巡逻',sleep=s.action==='睡觉',play=s.action==='玩耍'||s.action==='撒欢';
    if(walk)s.route+=dt*.285;
    const t=s.route,pace=s.age*(s.type==='duck'?11:8),step=walk&&!calm?Math.sin(pace):0;
    const target=walk?Math.atan2(6.35*Math.cos(t),.39*Math.cos(2*t)):.68;
    s.heading+=Math.atan2(Math.sin(target-s.heading),Math.cos(target-s.heading))*(1-Math.exp(-dt*9));
    s.rest+=((sleep?1:0)-s.rest)*(1-Math.exp(-dt*6));
    const rest=s.rest,phase=(s.age*1.65)%1;
    const jump=play&&!calm?2.15*phase*(1-phase):0;
    root.position.set(6.35*Math.sin(t),ground+jump+Math.abs(step)*(s.type==='rabbit'?.21:.05),9.62+.195*Math.sin(2*t));
    root.rotation.y=s.heading;
    shadow.position.set(root.position.x,ground+.025,root.position.z);
    shadow.scale.setScalar(1-jump*.44);
    body.position.y=-rest*.145+Math.sin(s.age*3)*.014;
    body.rotation.z=step*(s.type==='duck'?.17:.046);
    head.position.y=1.3-.61*rest;
    head.position.z=.39+.27*rest;
    head.rotation.set(-.32+.65*rest-.6*jump,.25*Math.sin(s.age*2),rest*.26+Math.sin(3*s.age)*(play?.3:.056));
    eyes.scale.y=rest>.65||s.age%3.6>3.46?.095:1;
    tail.rotation.y=Math.sin(s.age*(play?14:7))*(1-rest)*(play?.97:.42);
    tail.rotation.x=-rest*.56;
    rig.wings.forEach((wing,i)=>{
      const side=i?1:-1;
      wing.rotation.y=side*(.45+rest*.93);
      wing.rotation.z=side*(Math.sin(s.age*(play?14:5))*(play?.56:.15)*(1-rest)-rest*.45);
    });
    for(let i=0;i<2;i++){
      const leg=legs[i],stride=step*(i?1:-1);
      leg.rotation.x=(s.type==='duck'?.55:.29)*stride;
      leg.position.y=.4+Math.abs(stride)*.078-.22*rest;
      leg.scale.y=1-.55*rest;
    }
    center.copy(root.position);center.y+=.94-.42*rest;
    anchor.copy(center);anchor.y+=s.type==='rabbit'||s.type==='dragon'?1.65:1.23;
  }
  return {select,update,greet,state,anchor,center};
}

