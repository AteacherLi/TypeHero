// Shared by the classroom server and both renderers. Distance in metres; time in ms.
(function(root) {
  'use strict';
  const LAP=720, MAX_GEAR=9, STEPS=4;
  const laps=n=>Number.isInteger(n)&&n>=1&&n<=10?n:3;
  const limit=n=>Math.max(180000,laps(n)*75000);
  const order=(a,b)=>b.distance-a.distance || (a.finishAt??Infinity)-(b.finishAt??Infinity);
  function reset(p,at){
    Object.assign(p,{distance:0,velocity:0,gear:0,charge:0,at,pos:0,errors:0,
      finished:false,finishAt:null,cpm:0,acc:100,joinedAt:at,botKeys:0});
  }
  // Piecewise constant acceleration. Account for crossing the finish BETWEEN packets.
  function advance(p,now,count){
    if(p.finished || now<=p.at)return;
    const dt=(now-p.at)/1000, target=p.gear?6+4*p.gear:0;
    const v=p.velocity, a=target>v?7+p.gear:target? -14:-32;
    const ramp=Math.min(dt,(target-v)/a);
    const run=(v+a*ramp/2)*ramp, delta=run+target*(dt-ramp);
    const remaining=count*LAP-p.distance;
    if(delta>=remaining){
      const t=remaining<=run ? 2*remaining/(v+Math.sqrt(Math.max(0,v*v+2*a*remaining))) : ramp+(remaining-run)/target;
      p.distance=count*LAP;p.finishAt=p.at+t*1000;p.finished=true;p.velocity=0;
    }else{
      p.distance+=delta;p.velocity=ramp<dt?target:Math.max(0,v+a*ramp);
    }
    p.at=now;
    p.cpm=Math.round(p.pos*60000/Math.max(1000,(p.finishAt??now)-p.joinedAt));
  }
  function input(p,now,count,pos,errors){
    advance(p,now,count);
    if(p.finished||pos<p.pos||errors<p.errors)return;
    let good=pos-p.pos;
    if(!p.gear&&good){p.gear=1;good--;}
    p.charge+=good;
    p.gear=Math.min(MAX_GEAR,p.gear+Math.floor(p.charge/STEPS));
    p.charge=p.gear===MAX_GEAR?0:p.charge%STEPS;
    if(errors>p.errors){p.gear=Math.max(0,p.gear-(errors-p.errors));p.charge=0;}
    p.pos=pos;p.errors=errors;
    p.acc=pos+errors?pos/(pos+errors)*100:100;
    p.cpm=Math.round(pos*60000/Math.max(1000,now-p.joinedAt));
  }
  function tick(p,now,count){
    if(p.bot&&!p.finished){
      const interval=60000/(p.speed*p.wobble);
      while(!p.finished&&p.joinedAt+(p.botKeys+1)*interval<=now){
        const at=p.joinedAt+(++p.botKeys)*interval, miss=Math.random()<.05;
        input(p,at,count,p.pos+Number(!miss),p.errors+Number(miss));
      }
    }
    advance(p,now,count);
  }
  const api={LAP,MAX_GEAR,STEPS,laps,limit,order,reset,advance,input,tick};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.RaceEngine=api;
})(globalThis);
