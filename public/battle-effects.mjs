import * as THREE from 'three';

const TAU=2*Math.PI,rand=(lo,hi)=>lo+(hi-lo)*Math.random();
const teamColor=side=>side==='red'?0xff6047:0x39cfff;
const UP=new THREE.Vector3(0,1,0);
function batch(scene,name,geometry,material,capacity){
  const mesh=new THREE.InstancedMesh(geometry,material,capacity),color=new THREE.Color();
  mesh.name=name;mesh.count=0;mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(mesh);
  function put(dummy,tint){
    if(mesh.count>=capacity)return;
    dummy.updateMatrix();mesh.setMatrixAt(mesh.count,dummy.matrix);
    mesh.setColorAt(mesh.count++,color.setHex(tint));
  }
  function flush(){
    mesh.visible=mesh.count>0;
    if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;}
  }
  return {mesh,put,flush};
}

// Only filled geometry: no card, empty rail, texture or projected DOM. Both
// the coloured sliver and its upper bevel participate in the scene depth test.
export function createWorldBars(scene,ownSide='blue'){
  const bars=batch(scene,'battle:health',new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({toneMapped:false,fog:false}),192);
  const dummy=new THREE.Object3D(),right=new THREE.Vector3(),up=new THREE.Vector3();
  // Screen-facing labels stay legible in both the overview and chase cameras.
  // A limited sprite pool is reused when a different group enters sight.
  const depthPoint=new THREE.Vector3(),tags=[],projected=new THREE.Vector3(),anchor=new THREE.Vector3();
  function tagAt(i,label,own){
    if(!tags[i]){
      const canvas=document.createElement('canvas');canvas.width=320;canvas.height=48;
      const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map,depthTest:false,depthWrite:false,toneMapped:false,fog:false}));
      sprite.renderOrder=912;sprite.frustumCulled=false;scene.add(sprite);
      tags[i]={sprite,canvas,map};
    }
    const tag=tags[i];
    if(tag.label!==label||tag.own!==own){
      const c=tag.canvas.getContext('2d');c.clearRect(0,0,320,48);
      c.font='bold 30px "Microsoft YaHei",sans-serif';c.textAlign='center';c.textBaseline='middle';
      c.lineJoin='round';c.strokeStyle='#152534';c.lineWidth=7;c.strokeText(label,160,24,300);
      c.fillStyle=own?'#ffe986':'#fff';c.fillText(label,160,24,300);
      tag.map.needsUpdate=true;tag.label=label;tag.own=own;
    }
    return tag.sprite;
  }
  bars.mesh.material.depthTest=false;bars.mesh.material.depthWrite=false;bars.mesh.renderOrder=911;
  function draw(camera,hero,models,dt,follow,height=600){
    let used=0;
    const occupied=[];
    for(const t of tags)t.sprite.visible=false;
    bars.mesh.count=0;
    right.set(1,0,0).applyQuaternion(camera.quaternion);up.set(0,1,0).applyQuaternion(camera.quaternion);
    dummy.quaternion.copy(camera.quaternion);
    for(const model of models){
      const life=model.userData.life;
      if(!life||!model.visible||life.hp<=0)continue;
      const {kind,side,hp,maxHP}=life,small=kind==='unit',building=kind==='tower'||kind==='core';
      const p=model.position;
      if(kind==='hero'){
        if(used>=14||model!==hero&&follow&&p.distanceToSquared(hero.position)>50**2)continue;
        anchor.copy(p);anchor.y+=model.scale.y*5.4+.65;
        projected.copy(anchor).project(camera);
        if(Math.abs(projected.x)>1||Math.abs(projected.y)>1||Math.abs(projected.z)>1)continue;
        const pixel=2*(camera.isOrthographicCamera?1:Math.abs(depthPoint.copy(anchor).applyMatrix4(camera.matrixWorldInverse).z))/(height*camera.projectionMatrix.elements[5]);
        const x=projected.x*camera.aspect*height/2;
        let y=projected.y*height/2;
        while(occupied.some(v=>Math.abs(x-v.x)<95&&Math.abs(y-v.y)<28))y+=29;
        if(y>height/2-25&&model!==hero)continue;
        occupied.push({x,y});
        anchor.addScaledVector(up,(y-projected.y*height/2)*pixel);
        const tag=tagAt(used++,model.userData.playerName||(model===hero?'我':'骑士'),model===hero);
        tag.visible=true;tag.position.copy(anchor).addScaledVector(up,14*pixel);tag.scale.set(160*pixel,24*pixel,1);
        const pct=THREE.MathUtils.clamp(hp/Math.max(1,maxHP),0,1);
        life.shown=THREE.MathUtils.lerp(life.shown??pct,pct,1-Math.exp(-dt*20));
        dummy.position.copy(anchor);dummy.scale.set(68*pixel,6*pixel,pixel);bars.put(dummy,0x243a48);
        dummy.position.addScaledVector(right,-33*pixel*(1-life.shown));dummy.scale.set(66*pixel*life.shown,4*pixel,pixel);
        bars.put(dummy,model===hero?0x51fb91:side===ownSide?0x50c7ff:0xff6255);
        continue;
      }
      if(!follow||model.userData.occluded)continue;
      if(p.distanceToSquared(hero.position)>(building?55:36)**2||p.distanceToSquared(camera.position)>(building?82:62)**2)continue;
      const ratio=THREE.MathUtils.clamp(hp/Math.max(1,maxHP),0,1);
      life.shown=THREE.MathUtils.lerp(life.shown??ratio,ratio,1-Math.exp(-dt*18));
      const width=building?4.9:small?1.85:3.2,h=small?.16:.225,w=width*Math.max(.025,life.shown);
      dummy.position.copy(p);dummy.position.y+=building?(kind==='core'?20.3:13.35):5.2*model.scale.y+.5;
      dummy.position.addScaledVector(right,(w-width)*.5);dummy.scale.set(w,h,.065);
      bars.put(dummy,side!==ownSide?0xe63d34:0x00a577);
      dummy.position.addScaledVector(up,h*.61);dummy.scale.y=h*.22;
      bars.put(dummy,side!==ownSide?0xffb17e:0x94ffd4);
    }
    bars.flush();
  }
  return {draw,dispose(){for(const t of tags){scene.remove(t.sprite);t.map.dispose();t.sprite.material.dispose();}tags.length=0;}};
}

export function createBattleEffects(scene,listen,reduced=false,floor=()=>1.8){
  const stone=batch(scene,'battle:debris',new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.88}),160);
  const light=batch(scene,'battle:shards',new THREE.OctahedronGeometry(1),new THREE.MeshBasicMaterial({toneMapped:false}),420);
  const wave=batch(scene,'battle:rings',new THREE.RingGeometry(.93,1,48),new THREE.MeshBasicMaterial({side:THREE.DoubleSide,toneMapped:false,transparent:true,opacity:.68,depthWrite:false}),64);
  const coinGeometry=new THREE.CylinderGeometry(.46,.46,.13,20);coinGeometry.rotateX(Math.PI/2);
  const coins=batch(scene,'battle:coins',coinGeometry,new THREE.MeshStandardMaterial({color:0xffffff,metalness:.72,roughness:.23,emissive:0x6b3900,emissiveIntensity:.35}),96);
  const rims=batch(scene,'battle:coin-rims',new THREE.TorusGeometry(.34,.035,6,20),new THREE.MeshBasicMaterial({toneMapped:false}),96);
  const dummy=new THREE.Object3D(),dir=new THREE.Vector3(),point=new THREE.Vector3();
  const particles=[],rocks=[],flights=[],rings=[],earnings=[];
  function ring(x,z,color,radius,life=.45,rise=0,delay=0){
    if(rings.length===64)rings.shift();
    rings.push({x,z,color,radius,life,rise,age:-delay});
  }
  function spray(x,y,z,color,count,force,mode='spark'){
    const rock=mode==='rock',heal=mode==='heal';
    if(reduced)count=Math.ceil(count*.35);
    for(let i=0;i<count;i++){
      const a=rand(0,TAU),s=rand(.28,1)*force,ox=Math.sin(a),oz=Math.cos(a);
      const radius=rock?rand(.2,force*.21):heal?rand(.5,2):0;
      const size=rock?rand(.28,force*.095):rand(.06,.16);
      // A separate budget for masonry keeps a large spell from erasing a collapse.
      const list=rock?rocks:particles;
      if(list.length>=(rock?160:340))list.shift();
      list.push({x:x+radius*ox,y:y+(rock?rand(-.5,.65)*force:0),z:z+radius*oz,
        vx:ox*s,vy:heal?rand(3,7):rand(.32,1.22)*force,vz:oz*s,
        age:0,life:rock?rand(2.1,3.7):heal?rand(.55,1.05):rand(.19,.49),size,
        angle:a,spin:rand(-9,9),heal,bounces:0,color:rock?[0xc3a98b,0xffe7bb,0x917464,color,0xe8ca89][i%5]:i%4?color:0xfff9ce});
    }
  }
  function impact(x,y,z,color,big=false){
    spray(x,y,z,color,big?18:6,big?13:8);
    ring(x,z,color,big?2.8:1.25,.2);
    listen('impact',x,z);
  }
  function emit(e,local=false){
    const from=e.from||e,to=e.to||e,x=to.x??0,z=to.z;
    if(!Number.isFinite(z))return;
    const color=teamColor(e.side);
    switch(e.type){
      case 'gold':
        if(!(e.amount>0))break;
        if(earnings.length>=96)earnings.shift();
        earnings.push({x,z,y:e.y??floor(z)+7.4,age:0,spin:rand(0,TAU)});
        listen('coin',x,z,local);break;
      case 'doctrine':
        if(e.unlocked){ring(0,82,0xffdc75,15,.95,5);spray(0,10,82,0xffd36a,26,1.5,'heal');}
        if(e.overflow){ring(x,z,0x78e4ff,5,.58,.85);listen('heal',x,z,local);break;}
        if(e.doctrine==='vanguard'){
          ring(x,z,0xffca62,3.4,.58,.55);spray(x,floor(z)+1.1,z,0xffca62,12,.8);
          listen('impact',x,z,local);
        }else if(e.doctrine==='guardian'){
          ring(x,z,0x75f0c2,4.2,.72,1.4);spray(x,floor(z)+.4,z,0x75f0c2,12,.55,'heal');
          for(const p of e.allies||[])ring(p.x,p.z,0x9fffa9,1.7,.5,.8);
          listen('heal',x,z,local);
        }else{
          ring(x,z,0x8ee8ff,3.2,.48,1.1);spray(x,floor(z)+.5,z,0x8ee8ff,9,.72);
          listen('impact',x,z,local);
        }
        break;
      case 'strike': case 'tower': case 'bolt': {
        const bolt=e.type==='bolt',tower=e.type==='tower';
        const start=new THREE.Vector3(from.x??0,tower?11.4:floor(from.z)+2.65,from.z),end=new THREE.Vector3(x,floor(z)+2.4,z);
        const distance=start.distanceTo(end);
        const life=THREE.MathUtils.clamp(distance/(bolt?83:58),.105,.39);
        if(flights.length>=32)flights.shift();
        flights.push({start,end,life,age:0,color,bolt,tower,pierce:e.pierce});
        listen(e.type,start.x,start.z,local);
        if(bolt)ring(start.x,start.z,color,2.3,.31,1.1);
        break;
      }
      case 'skillHit':spray(x,4.1,z,e.from?.skill==='r'?0xffb84a:color,5,8);break;
      case 'heal':
        ring(x,z,0x37d894,4.9,.75);ring(x,z,0xd8ffb0,3,.78,3.2,.06);
        spray(x,floor(z)+.3,z,0x70ffaf,26,.72,'heal');
        for(const p of e.allies||[])spray(p.x,floor(p.z)+.2,p.z,0x9fffa9,6,.65,'heal');
        listen('heal',x,z,local);break;
      case 'ultimate':
        // Keep the cast visible at the hero even with the target off camera.
        ring(from.x,from.z,0xffbd48,3.3,.43,1.1);
        spray(from.x,floor(from.z)+.5,from.z,0xffbd48,14,1.3,'heal');
        ring(x,z,0xff9046,e.radius||11,.67,0,.16);ring(x,z,0xffed9b,6,.44,1.5,.22);
        for(let i=0;i<5;i++){
          const a=i*TAU/5,r=i?3.6:0;
          const end=new THREE.Vector3(x+r*Math.sin(a),floor(z)+.7,z+r*Math.cos(a));
          const start=end.clone().add(new THREE.Vector3(-5,22,3));
          if(flights.length>=32)flights.shift();
          flights.push({start,end,life:.22,age:-i*.045,color:i?0xff8134:0xffce59,meteor:true});
        }
        listen('ultimate',x,z,local);break;
      case 'heroDeath': case 'destroy': {
        const core=e.kind==='core',building=core||e.kind==='tower',tint=teamColor(e.victimSide||e.side);
        if(building)spray(x,core?9:6,z,tint,core?68:40,core?14:10,'rock');
        spray(x,building?7:3.8,z,tint,building?38:12,building?17:8);
        ring(x,z,0xffdda2,building?9:2.4,building?.66:.33);
        listen(building?'collapse':'break',x,z,local);break;
      }
    }
  }
  function step(dt){
    coins.mesh.count=rims.mesh.count=0;
    for(let i=earnings.length-1;i>=0;i--){
      const coin=earnings[i];coin.age+=dt;
      if(coin.age>=.95){earnings.splice(i,1);continue;}
      const size=Math.min(1,(.95-coin.age)/.18);
      dummy.position.set(coin.x,coin.y+coin.age*2.8,coin.z);
      dummy.rotation.set(.12,coin.spin+coin.age*(reduced?2:9),0);dummy.scale.setScalar(size);
      coins.put(dummy,0xffcd40);
      dummy.translateZ(.085);rims.put(dummy,0xfff1a1);
    }
    coins.flush();rims.flush();
    stone.mesh.count=light.mesh.count=wave.mesh.count=0;
    for(let i=flights.length-1;i>=0;i--){
      const f=flights[i];f.age+=dt;if(f.age<0)continue;
      const t=Math.min(1,f.age/f.life),{start,end,color,meteor,bolt,tower}=f;
      if(t===1){
        flights.splice(i,1);impact(end.x,end.y,end.z,color,meteor||bolt||tower);
        if(f.pierce){
          const next=end.clone();next.z+=end.z>=start.z?9:-9;
          flights.push({start:end,end:next,age:0,life:.13,color,bolt:true});
        }
        continue;
      }
      point.lerpVectors(start,end,t);dir.subVectors(end,start).normalize();
      const length=meteor?5:bolt?3:tower?1.5:.93,w=meteor?.75:bolt?.35:tower?.29:.17;
      dummy.quaternion.setFromUnitVectors(UP,dir);
      dummy.position.copy(point).addScaledVector(dir,-length*.6);dummy.scale.set(w,length,w);light.put(dummy,color);
      dummy.position.copy(point);dummy.scale.set(w*.8,length*.52,w*.8);light.put(dummy,0xfffce8);
      if(bolt||meteor){dummy.position.copy(point).addScaledVector(dir,-length*1.6);dummy.scale.set(w*.42,length*.85,w*.42);light.put(dummy,color);}
    }
    for(let i=rings.length-1;i>=0;i--){
      const r=rings[i];r.age+=dt;if(r.age<0)continue;
      const t=r.age/r.life;if(t>=1){rings.splice(i,1);continue;}
      dummy.position.set(r.x,floor(r.z)+.19+t*r.rise,r.z);dummy.rotation.set(-Math.PI/2,0,0);
      dummy.scale.setScalar(r.radius*(1-(1-t)**3));wave.put(dummy,r.color);
    }
    for(const list of [particles,rocks]){
      const rock=list===rocks;
      for(let i=list.length-1;i>=0;i--){
        const p=list[i];p.age+=dt;
        if(p.age>=p.life){list.splice(i,1);continue;}
        p.vy-=(p.heal?2:29)*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.angle+=p.spin*dt;
        const ground=floor(p.z)+p.size*.45;
        if(p.y<ground){
          p.y=ground;
          if(rock&&p.vy<-9&&p.bounces===0)listen('rubble',p.x,p.z);
          p.vy=p.bounces++<2?Math.abs(p.vy)*.36:0;p.vx*=.63;p.vz*=.63;p.spin*=.56;
        }
        const size=p.size*Math.min(1,(p.life-p.age)/(rock?.6:.15));
        dummy.position.set(p.x,p.y,p.z);
        if(rock){
          dummy.rotation.set(p.angle,p.angle*.73,p.angle*.31);dummy.scale.set(size*1.6,size*.89,size);stone.put(dummy,p.color);
        }else{
          dir.set(p.vx,p.vy,p.vz).normalize();dummy.quaternion.setFromUnitVectors(UP,dir);
          dummy.scale.set(size,size*(p.heal?2.6:3.8),size);light.put(dummy,p.color);
        }
      }
    }
    stone.flush();light.flush();wave.flush();
  }
  // The host disposes the whole scene (including these instanced batches) on replay.
  return {emit,step};
}
