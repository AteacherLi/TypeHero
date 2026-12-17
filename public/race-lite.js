// 仅消费 app.js 提供的快照。赛道和车辆共用弧长坐标，不回写比赛状态。
const TRACKS = [
  { name: '原野环道', points: [[0,-95],[75,-85],[115,-30],[95,35],[125,90],[60,115],[-15,100],[-45,125],[-105,95],[-120,20],[-95,-45],[-45,-60]],
    sky:'#77c7ef', haze:'#fff5ce', ridge:'#7aaea1', field:'#94bd56', verge:'#d7dd84', road:['#545e6c','#586270'], stripe:'#eb5141' },
  { name: '翡翠海岸', points: [[0,-110],[90,-95],[130,-35],[110,45],[80,100],[0,120],[-80,105],[-125,55],[-130,-25],[-80,-90]],
    sky:'#46b8ee', haze:'#e6ffef', ridge:'#62b4ba', field:'#26adbb', verge:'#f7df9f', road:['#45576a','#495d71'], stripe:'#178db6' },
  { name: '赤陶峡谷', points: [[0,-100],[60,-110],[110,-60],[85,-5],[110,55],[55,110],[-20,90],[-70,115],[-120,60],[-100,0],[-115,-60],[-50,-95]],
    sky:'#f19972', haze:'#ffedb4', ridge:'#c77556', field:'#d98d55', verge:'#ffc47e', road:['#605455','#665959'], stripe:'#da4832' }
];
const COLORS = ['#10b894','#ef5353','#528fff','#ffba30','#bb82ff','#ff86b2','#ff8732','#46dafa'];
const TAU = Math.PI * 2, SAMPLES = 512, MAX_NEAR = 30, FRAME = 1000 / 30;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap = x => x - Math.floor(x);
const mapIndex = i => clamp(i | 0, 0, 2);
const ink = '#18283b', ivory = '#fff9de';
function rect(c, color, x, y, w, h) {
  c.fillStyle = color;
  c.fillRect(x,y,w,h);
}
function oval(c, color, x,y,w,h) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x,y,w,h,0,0,TAU);
  c.fill();
}
function shape(c, color, ...xy) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(xy[0],xy[1]);
  for (let i=2; i<xy.length; i+=2) c.lineTo(xy[i],xy[i+1]);
  c.closePath();
  c.fill();
}
function gradient(c, y, bottom, ...colors) {
  const g = c.createLinearGradient(0,y,0,bottom);
  colors.forEach((color,i) => g.addColorStop(i/(colors.length-1), color));
  return g;
}

// Closed Catmull-Rom, resampled at uniform distances for both views.
function circuit(points) {
  const raw = [], n = points.length;
  let length = 0;
  for (let k=0; k<=n*48; k++) {
    const i = Math.floor(k/48), t = k/48-i;
    function axis(j) {
      const a=points[(i+n-1)%n][j], b=points[i%n][j], d=points[(i+1)%n][j], e=points[(i+2)%n][j];
      return b+.5*t*(d-a+t*(2*a-5*b+4*d-e+t*(3*(b-d)+e-a)));
    }
    const x=axis(0), y=axis(1);
    if (k) length += Math.hypot(x-raw[k-1].x,y-raw[k-1].y);
    raw.push({x,y,length});
  }
  const route = [];
  for (let i=0,j=1; i<SAMPLES; i++) {
    const s = length*i/SAMPLES;
    while (raw[j].length<s) j++;
    const a=raw[j-1], b=raw[j], t=(s-a.length)/(b.length-a.length);
    route.push({x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t});
  }
  return {route,length};
}

function paintCar(c, paint) {
  // 200 × 120. Rear view with flared arches, split glass, wing and diffuser.
  oval(c,'#10223755',100,105,96,14);
  oval(c,'#10162699',100,104,81,10);
  const coat=gradient(c,8,100,'#ffffff',paint,paint,'#172535');
  for (const x of [20,148]) {
    rect(c,'#111b25',x,67,32,42);
    for(let i=0;i<3;i++) rect(c,'#2a3241',x+5+i*8,74,3,32);
  }
  shape(c,ink,10,82,16,54,38,40,55,12,72,6,128,6,145,12,162,40,184,54,190,82,178,99,22,99);
  shape(c,coat,13,80,19,55,40,43,57,14,72,8,128,8,143,14,160,43,181,55,187,80,175,96,25,96);
  shape(c,ink,44,44,60,18,74,14,126,14,140,18,156,44);
  shape(c,gradient(c,16,41,'#78cbdf','#253650'),51,40,64,20,136,20,149,40);
  shape(c,'#e9feff66',65,20,94,20,71,37,54,37);
  shape(c,'#f3feff55',110,21,124,21,108,32,95,32);
  for(const x of [91,102]) {
    rect(c,ivory,x,8,7,6);
    rect(c,ivory,x,44,7,22);
  }
  for (const side of [-1,1]) {
    c.save();
    c.translate(100,0);
    c.scale(side,1);
    shape(c,ink,60,41,76,31,94,31,92,40,63,45);
    shape(c,paint,73,37,78,32,91,32,90,37);
    shape(c,'#ffffffaa',61,44,78,53,84,70,74,58,50,48);
    shape(c,ink,16,68,81,61,79,77,50,83,20,79);
    shape(c,'#fa2446',23,70,77,65,73,73,48,78,26,76);
    shape(c,'#ffebbc',36,70,73,66,72,69,41,73);
    rect(c,ink,47,47,6,13);
    rect(c,paint,80,40,5,13);
    c.restore();
  }
  shape(c,ink,14,41,186,41,180,51,20,51);
  rect(c,paint,18,42,164,5);
  rect(c,'#ffffffaa',22,42,155,1.5);
  shape(c,ink,30,85,63,87,76,81,124,81,137,87,170,85,158,101,42,101);
  for (let x=71;x<=130;x+=10) rect(c,'#526071',x,91,3,11);
  rect(c,ivory,86,77,28,10);
  rect(c,ink,91,80,18,3);
  for (const x of [53,147]) {
    oval(c,'#bfced3',x,94,10,6);
    oval(c,ink,x,94,7,4);
  }
}

function paintLandscape(c, index) {
  const t = TRACKS[index];
  rect(c,gradient(c,0,208,t.sky,t.haze),0,0,1200,216);
  const sun=index===2?355:818;
  for (let i=4;i>0;i--) oval(c,i===1?'#fffbd3':'#fff5bf33',sun,95,15+i*16,15+i*16);
  for(let i=0;i<10;i++) {
    const x=i*139-60, y=33+(i*73)%83;
    oval(c,'#fff8e6b5',x,y,62,5);
    oval(c,'#fff8e6b5',x+10,y-6,28,9);
    oval(c,'#fff8e6b5',x-14,y-4,21,7);
  }
  for(let i=0;i<12;i++) {
    const x=i*121-100, y=96+(i*143)%67;
    if(index===2) {
      shape(c,'#d98c6e',x-55,210,x-12,y+18,x,y,x+85,y,x+92,y+39,x+161,210);
      shape(c,'#ab6054',x+47,y,x+85,y,x+92,y+39,x+151,210,x+60,210);
      rect(c,'#ffbf83',x,y,84,6);
    } else {
      shape(c,index?'#8dcccb':'#99c3bb',x-130,210,x,y,x+175,210);
      if (!index) shape(c,ivory,x-42,y+(210-y)*.32,x,y,x+60,y+(210-y)*.35,x+15,y+17,x,y+26,x-16,y+19);
    }
  }
  for(let i=0;i<16;i++) oval(c,t.ridge,i*87,210,95,15+(i*43)%29);
  rect(c,gradient(c,200,540,t.field,index===1?'#087f9c':index===2?'#edb878':'#72aa48'),0,200,1200,340);
  for(let i=0;i<340;i++) {
    const y=201+(i*73)%339;
    rect(c,index===1?'#adfbff77':'#fff2af44',(i*317)%1200,y,4+(i%11)*y/95,1+(y-200)/170);
  }
  if(index===1) for(const x of [195,445,903,1055]) {
    shape(c,ivory,x,209,x,155,x-32,209);
    shape(c,'#f17753',x+4,209,x+4,172,x+24,209);
    shape(c,ink,x-41,212,x+32,212,x+20,219,x-28,219);
  }
}

// Static roadside illustrations, sorted together with cars during projection.
function paintProp(c,index,landmark) {
  oval(c,'#253a3544',68,149,60,8);
  if (landmark && index!==2) {
    shape(c,ivory,34,148,47,57,81,57,95,148);
    shape(c,'#cec4a8',70,57,81,57,95,148,74,148);
    rect(c,ink,57,122,14,26);
    if(index===1) {
      shape(c,'#ed5842',40,100,43,80,85,80,89,100);
      rect(c,ink,38,51,52,8);
      rect(c,'#334656',44,25,40,26);
      rect(c,'#ffe697',48,29,27,17);
      shape(c,'#ed5842',35,25,64,4,93,25);
    } else {
      shape(c,'#ab4f33',30,60,64,23,98,60);
      c.save();
      c.translate(64,63);
      c.rotate(.55);
      for(let i=0;i<4;i++) {
        rect(c,'#75412f',-2,-60,4,61);
        rect(c,'#fff4d6',2,-60,13,42);
        c.rotate(TAU/4);
      }
      c.restore();
      oval(c,ink,64,63,6,6);
    }
  } else if(index===0) {
    shape(c,'#79482e',53,150,65,57,72,57,76,150);
    for(let i=0;i<3;i++) {
      const x=[38,87,63][i], y=[75,74,44][i];
      oval(c,'#246752',x,y,36,37);
      oval(c,'#58a844',x-3,y-9,32,28);
      oval(c,'#b5d952',x-12,y-17,19,12);
    }
    for(let i=0;i<7;i++) oval(c,i%2?ivory:'#ffc333',18+i*14,144-i%3*5,4,4);
  } else if(index===1) {
    shape(c,'#905634',38,149,58,78,60,39,69,39,69,80,55,149);
    for(let i=0;i<7;i++) rect(c,'#db9f55',44+i*3,137-i*11,12,3);
    for(const s of [-1,1]) {
      c.save();
      c.translate(64,47);
      c.scale(s,1);
      for(let i=0;i<3;i++) {
        shape(c,['#135d56','#198765','#71bb49'][i],0,0,28,-7,49,1,64,23,42,12,42,18,19,6);
        c.rotate(-.65);
      }
      c.restore();
    }
  } else if(landmark) {
    shape(c,'#973e32',4,151,22,96,30,85,40,11,90,11,102,102,123,151);
    shape(c,'#df7041',4,151,22,96,30,85,40,11,73,11,62,94,42,151);
    for (let i=0;i<3;i++) rect(c,'#ffab67',40-i*4,12+31*i,51+i*6,6);
    shape(c,'#b34f37',56,151,84,113,113,122,125,151);
  } else {
    rect(c,'#32694d',55,33,20,116);
    oval(c,'#32694d',65,33,10,10);
    for(const x of [22,92]) {
      const y=x===22?65:48;
      rect(c,'#32694d',x,y,16,42);
      rect(c,'#32694d',x===22?22:73,y+30,35,14);
      oval(c,'#32694d',x+8,y,8,8);
      rect(c,'#99bb4b',x+2,y,4,30);
    }
    rect(c,'#95b34d',58,31,6,116);
    oval(c,'#ed414b',62,20,8,5);
  }
}

const Race3D = (() => {
  const roster = new Map();
  let cars=[], ghosts=[], myId=null, trackLength=30;
  let gear=0, boost=0, lastCull=-Infinity;
  let host, canvas, ctx, mini, mc, ownsMini, observer, raf, pointer;
  let index=0, route, length, background, props, mapBase, sprites;
  let last=-Infinity, calls=0, generation=0;
  let width,height,horizon,half,position,origin,dx,dy,eye;
  const queue=[], hits=[];
  const point = f => route[Math.floor(wrap(f)*SAMPLES)%SAMPLES];

  function cache(w,h,paint) {
    const image=document.createElement('canvas');
    image.width=w;
    image.height=h;
    paint(image.getContext('2d'));
    return image;
  }
  function release(image) {
    if(image) image.width=image.height=0;
  }
  function releaseTrack() {
    release(background);
    release(mapBase);
    props?.forEach(release);
    route=props=background=mapBase=null;
  }
  function buildTrack() {
    releaseTrack();
    const track=TRACKS[index];
    ({route,length}=circuit(track.points));
    background=cache(1200,540,c=>paintLandscape(c,index));
    props=[false,true].map(flag=>cache(128,160,c=>paintProp(c,index,flag)));
    mapBase=cache(140,140,c=>{
      c.beginPath();
      route.forEach((p,i)=>{
        p.u=70+p.x*.43;
        p.v=70+p.y*.43;
        if(i) c.lineTo(p.u,p.v);
        else c.moveTo(p.u,p.v);
      });
      c.closePath();
      c.strokeStyle=ivory;
      c.lineWidth=9;
      c.stroke();
      c.lineWidth=5;
      c.strokeStyle=track.road[0];
      c.stroke();
      rect(c,ivory,route[0].u-2,route[0].v-7,4,14);
    });
  }

  function drawMini(me) {
    if(!mc) return;
    mc.clearRect(0,0,mini.width,mini.height);
    mc.drawImage(mapBase,0,0,mini.width,mini.height);
    function dot(car,r) {
      const p=point(car.frac);
      const x=p.u*mini.width/140, y=p.v*mini.height/140;
      if(car===me) oval(mc,ink,x,y,7,7);
      oval(mc,car===me?'#76ffcc':car.ghost?'#ffffff88':COLORS[car.color],x,y,r,r);
    }
    for(const g of ghosts) if(g.delay<=0) dot(g,1.7);
    for(const car of cars) if(car!==me) dot(car,3.4);
    if(me) dot(me,5);
  }

  // Perspective uses distance from the chase camera. Bound lateral displacement
  // on hairpins so the road ahead stays readable at low resolution.
  function project(z) {
    const k=eye/(eye+z);
    const f=wrap(position+z/length)*SAMPLES, i=Math.floor(f)%SAMPLES;
    const a=route[i], b=route[(i+1)%SAMPLES], t=f%1;
    const side=(a.y+(b.y-a.y)*t-origin.y)*dx-(a.x+(b.x-a.x)*t-origin.x)*dy;
    const bend=Math.tanh(side*.021)*Math.min(1,Math.max(0,z)/32);
    return {x:width*.5+width*.31*bend, y:horizon+height*.485*k, w:half*k};
  }
  function band(a,b,l,r,color) {
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.moveTo(a.x+a.w*l,a.y);
    ctx.lineTo(a.x+a.w*r,a.y);
    ctx.lineTo(b.x+b.w*r,b.y+.65);
    ctx.lineTo(b.x+b.w*l,b.y+.65);
    ctx.closePath();
    ctx.fill();
  }
  function road() {
    const track=TRACKS[index], step=length/320, s=position*320;
    let a=project(119);
    for(let i=Math.floor(s+119/step);i>=s-10/step;i--) {
      const z=(i-s)*step, b=project(z);
      band(a,b,-1.25,1.25,track.verge);
      band(a,b,-1.09,1.09,(i&2)?track.stripe:ivory);
      band(a,b,-1,1,track.road[(i>>2)&1]);
      band(a,b,-.97,.97,ivory);
      band(a,b,-.946,.946,track.road[(i>>2)&1]);
      if(i&2) band(a,b,-.014,.014,ivory);
      if(z<45) {
        band(a,b,-.68,-.57,'#0c152615');
        band(a,b,.57,.68,'#0c152615');
      }
      if(i%320===0) {
        if(z>2&&z<108)queue.push({gate:true,z,p:b,final:i>=trackLength*320});
        const mid=project(z+.5*step);
        for(let j=0;j<20;j++) {
          const x=j/10-1;
          band(a,mid,x,x+.101,j%2?ivory:ink);
          band(mid,b,x,x+.101,j%2?ink:ivory);
        }
      }
      if(i%4===0) {
        const side=i%8===0?1:-1;
        const big=i%28===0;
        const w=b.w*(big?1.05:.68);
        const x=b.x+side*b.w*(big?1.86:1.66);
        if(x+w>0 && x-w<width) queue.push({z,img:props[+big],x,y:b.y,w});
        const h=b.w*.16;
        for(const sign of [-1,1]) {
          const px=b.x+sign*b.w*1.14;
          rect(ctx,ivory,px,b.y-h,h*.23,h);
          rect(ctx,track.stripe,px,b.y-h*.85,h*.23,h*.3);
        }
      }
      a=b;
      if(b.y>height+1) break;
    }
    rect(ctx,gradient(ctx,horizon-1,horizon+height*.18,track.haze+'bb',track.haze+'00'),0,horizon-1,width,height*.18);
  }
  function motionReduced() {
    return typeof matchMedia==='function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function speed(now) {
    const active=now<boost;
    if(motionReduced() || (!active && gear<5)) return;
    ctx.strokeStyle=active?'#fffefbba':'#e6ffff70';
    ctx.lineWidth=active?2:1;
    ctx.beginPath();
    for(let i=0;i<20;i++) {
      const x=width*(i%2?1:-1)*(.39+(i%5)*.05);
      const y=height*((i*7)%19-4)*.05;
      const k=.67+wrap(i*.317+now*.00032*gear)*.52;
      ctx.moveTo(width/2+x*k,horizon+y*k);
      ctx.lineTo(width/2+x*(k+.12),horizon+y*(k+.12));
    }
    ctx.stroke();
  }
  function drawCar(car,me,z,now) {
    const p=project(z), w=p.w*.39, h=w*.6;
    const x=p.x+p.w*car.lane*.1, y=p.y;
    if(car===me) oval(ctx,'#50ffcf55',x,y-w*.035,w*.56,w*.105);
    else if(car.ghost) ctx.globalAlpha=.34;
    else if(z<6 && Math.abs(car.lane-(me?.lane||0))<3.7) ctx.globalAlpha=.32;
    ctx.drawImage(sprites[car.color],x-w*.5,y-h,w,h);
    ctx.globalAlpha=1;
    if(!car.ghost) hits.push({car,x,y,w,h});
    if(car===me && now<boost) {
      const flame=w*(motionReduced() ? .1 : .18+.05*Math.sin(now*.056));
      for(const sign of [-1,1]) {
        const u=x+sign*w*.235, v=y-h*.21;
        shape(ctx,'#44efffee',u-w*.052,v,u+w*.052,v,u+sign*w*.03,v+flame);
        shape(ctx,ivory,u-w*.028,v,u+w*.028,v,u,v+flame*.69);
      }
    }
  }
  function hover() {
    let hit;
    if(pointer) for(const box of hits) {
      if(Math.abs(box.x-pointer.x)<box.w*.46 && pointer.y>=box.y-box.h && pointer.y<=box.y) hit=box;
    }
    const id=hit?String(hit.car.id):'';
    if(host.dataset.hoverCar!==id) host.dataset.hoverCar=id;
    if(!hit) return;
    const {car,x,y,w,h}=hit;
    const tx=clamp(x,84,width-84), ty=Math.max(20,y-h-10);
    oval(ctx,'#fff7b735',x,y-h/2,w*.53,h*.6);
    ctx.textAlign='center';
    ctx.font='bold 15px "Microsoft YaHei", sans-serif';
    ctx.lineWidth=4;
    ctx.strokeStyle=ink;
    ctx.fillStyle=ivory;
    const name=(car.id===myId?'我 · ':'')+Array.from(car.name).slice(0,10).join('');
    ctx.strokeText(name,tx,ty,160);
    ctx.fillText(name,tx,ty,160);
  }
  function fit() {
    if (!canvas || !host) return;
    const cssW = Math.max(320,host.clientWidth||800);
    const cssH = Math.max(240,host.clientHeight||450);
    const scale = Math.min(1,960/cssW,540/cssH,Math.sqrt(518400/(cssW*cssH)));
    const w=Math.max(320,Math.round(cssW*scale)), h=Math.max(240,Math.round(cssH*scale));
    if(canvas.width!==w || canvas.height!==h) { canvas.width=w; canvas.height=h; }
    width=w; height=h; ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});
    if(route && canvas) render(perf());
  }
  function perf() { return typeof performance!=='undefined'&&performance.now?performance.now():Date.now(); }
  function move(event) {
    const r=canvas?.getBoundingClientRect?.()||{left:0,top:0,width,height};
    pointer={x:(event.clientX-r.left)*width/(r.width||width),y:(event.clientY-r.top)*height/(r.height||height)};
  }
  function leave() { pointer=null; if(host?.dataset) host.dataset.hoverCar=''; }
  function frame(now) {
    raf=requestAnimationFrame(frame);
    if(now-last<FRAME) return;
    const dt=Math.min(.08,(now-last)/1000||1/30);
    last=now;
    for(const car of cars) car.frac += (car.target-car.frac)*Math.min(1,dt*10);
    for(const ghost of ghosts) { ghost.delay=Math.max(0,ghost.delay-dt); ghost.frac=wrap(ghost.frac+ghost.cps*dt); }
    if(now-lastCull>=500) { lastCull=now; chooseCars(); }
    render(now);
  }
  function chooseCars() {
    const mine=roster.get(myId), mf=mine?.target||0;
    const measure=car=>{const d=Math.abs(car.target-mf)%1;return Math.min(d,1-d);};
    const ordered=[...roster.values()].sort((a,b)=>measure(a)-measure(b));
    const keep=new Set(ordered.slice(0,MAX_NEAR).map(c=>c.id));
    if(mine) keep.add(mine.id);
    const previous=new Set(cars.map(c=>c.id));
    cars=[...keep].map(id=>roster.get(id)).filter(Boolean);
    cars.forEach(c=>{if(!previous.has(c.id)) c.frac=c.target;});
  }
  function render(now=perf()) {
    if(!ctx || !canvas) return;
    if(!route)buildTrack();
    position=roster.get(myId)?.frac||0;
    origin=point(position);
    const before=point(position-.008), after=point(position+.008);
    const d=Math.hypot(after.x-before.x,after.y-before.y)||1;
    dx=(after.x-before.x)/d; dy=(after.y-before.y)/d;
    horizon=height*.37;
    eye=18+gear*.3;
    half=Math.min(width*.48,height*.9);
    queue.length=hits.length=0;
    ctx.clearRect(0,0,width,height);
    ctx.drawImage(background,120+dy*100,0,960,540,0,0,width,height);
    road();
    speed(now);
    const me=roster.get(myId);
    for(const car of cars) {
      if(car===me) continue;
      let delta=car.frac-position;
      delta-=Math.round(delta);
      const z=delta*length;
      if(z>=-7 && z<=119) queue.push({car,z});
    }
    for(const ghost of ghosts) {
      const d=ghost.frac-position, z=d*length;
      if(z>=-4&&z<=115&&ghost.delay<=0) queue.push({car:ghost,z});
    }
    queue.sort((a,b)=>b.z-a.z);
    for(const item of queue) {
      if(item.gate){
        const {x,y,w}=item.p, h=w*.79;
        for(const sign of [-1,1])rect(ctx,ink,x+sign*w*1.12-w*.035,y-h,w*.07,h);
        rect(ctx,ink,x-w*1.17,y-h-w*.21,w*2.34,w*.26);
        for(let j=0;j<6;j++)for(let k=0;k<2;k++)for(const sign of [-1,1])
          rect(ctx,(j+k)%2?ivory:ink,x+sign*w*(.47+j*.11)-w*.055,y-h-w*(.19-k*.11),w*.11,w*.11);
        ctx.font='900 '+Math.round(w*.165)+'px sans-serif';
        ctx.fillStyle=ivory;ctx.textAlign='center';
        ctx.fillText(item.final?'终 点':'计 圈',x,y-h-w*.02);
      }else if(item.img) {
        ctx.drawImage(item.img,item.x-item.w/2,item.y-item.w*1.18,item.w,item.w*1.25);
      } else if(item.car.ghost) {
        const p=project(item.z), w=p.w*.36;
        ctx.globalAlpha=.31;
        ctx.drawImage(sprites[item.car.color],p.x-w/2,p.y-w*.61,w,w*1.2);
        ctx.globalAlpha=1;
      } else drawCar(item.car,me,item.z,now);
    }
    if(me) drawCar(me,me,0,now);
    hover();
    drawMini(me);
    calls=queue.length+1+(me?1:0);
  }

  function init(element,selected=0) {
    stop();
    host=element;
    index=mapIndex(Number(selected)||0);
    host.dataset && (host.dataset.hoverCar='');
    canvas=document.createElement('canvas');
    canvas.className='race-lite-canvas';
    canvas.setAttribute('aria-label','低配赛车赛道画面');
    Object.assign(canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',display:'block',zIndex:'0'});
    ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});
    host.appendChild(canvas);
    canvas.addEventListener('pointermove',move);
    canvas.addEventListener('pointerleave',leave);
    mini=document.getElementById('minimap');
    if(!mini) {
      mini=document.createElement('canvas');
      mini.id='minimap'; mini.width=140; mini.height=140; ownsMini=true;
      host.appendChild(mini);
    }
    Object.assign(mini.style,{position:'absolute',zIndex:'4'});
    mc=mini.getContext('2d');
    fit();
    if(typeof ResizeObserver!=='undefined') { observer=new ResizeObserver(fit); observer.observe(host); }
    else if(typeof window!=='undefined') window.addEventListener('resize',fit);
    if(!sprites) sprites=COLORS.map(color=>cache(200,120,c=>paintCar(c,color)));
    buildTrack();
    render(perf());
    last=perf();
    raf=requestAnimationFrame(frame);
  }
  function setPlayers(players,id) {
    if(id!=null) myId=id;
    const list=players instanceof Map?[...players.values()]:Array.isArray(players)?players:[];
    if(myId==null) myId=list.find(p=>p.me)?.id??null;
    const seen=new Set();
    for(const p of list) {
      if(p?.id==null) continue;
      seen.add(p.id);
      let car=roster.get(p.id);
      const fresh=!car;
      if(!car) car={id:p.id,name:'',color:roster.size%COLORS.length,frac:0,target:0,lane:0,me:false,ghost:false};
      car.name=p.name||car.name;
      car.me=p.id===myId;
      if(typeof p.lane==='number') car.lane=p.lane;
      if(typeof p.progress==='number') car.target=Math.max(car.target,clamp(p.progress,0,trackLength));
      if(fresh&&!car.me&&p.lane==null)car.lane=roster.size%2?4.5:-4.5;
      if(fresh) car.frac=car.target;
      roster.set(p.id,car);
    }
    if(list.length) for(const id of roster.keys()) if(!seen.has(id)) roster.delete(id);
    chooseCars();
  }
  function setProgress(id,fraction) {
    const car=roster.get(id);
    if(car) car.target=Math.max(car.target,clamp(Number(fraction)||0,0,trackLength));
  }
  function setGhostCrowd(count) {
    const n=clamp(Number(count)||0,0,80)|0;
    ghosts=Array.from({length:n},(_,i)=>({
      id:'ghost-'+i,name:'',color:(i+2)%COLORS.length,frac:wrap(position+(i+1)/(n+1)*.25),
      target:0,lane:(i%5-2)*.48,ghost:true,delay:i%6*.22,cps:(.09+i%5*.013)/Math.max(1,trackLength/30)
    }));
  }
  function setTrackLength(chars) { trackLength=Math.max(1,Number(chars)||1); }
  function setDrive(value,correct) {
    gear=clamp(Number(value)||0,0,9);
    if(!gear)boost=0;
    if(correct&&gear>2) boost=perf()+520;
  }
  function setTrack(value) {
    const next=mapIndex(Number(value)||0);
    if(next===index && route) return;
    index=next; buildTrack(); if(ctx) render(perf());
  }
  function clearCars() { roster.clear(); cars=[]; ghosts=[]; hits.length=0; myId=null; }
  function stop() {
    if(raf!=null) cancelAnimationFrame(raf);
    raf=null;
    observer?.disconnect(); observer=null;
    if(typeof window!=='undefined') window.removeEventListener?.('resize',fit);
    canvas?.removeEventListener?.('pointermove',move);
    canvas?.removeEventListener?.('pointerleave',leave);
    if(canvas) { canvas.width=0; canvas.height=0; canvas.remove?.(); }
    if(ownsMini && mini) { mini.width=0; mini.height=0; mini.remove?.(); }
    if(host?.dataset) host.dataset.hoverCar='';
    releaseTrack();
    sprites?.forEach(release); sprites=null;
    host=canvas=ctx=mini=mc=null;
    ownsMini=false; pointer=null; roster.clear(); cars=[]; ghosts=[]; hits.length=0; queue.length=0;
    myId=null; last=-Infinity; lastCull=-Infinity; calls=0; boost=0; generation++;
  }
  function stats() {
    return {roster:roster.size,cars:cars.length,calls,triangles:0,fps:30,renderer:'canvas2d',
      resolution:canvas?canvas.width+'x'+canvas.height:null,generation};
  }
  return {init,stats,setDrive,setPlayers,setProgress,setGhostCrowd,setTrackLength,setTrack,stop,clearCars,trackNames:TRACKS.map(t=>t.name)};
})();
export {Race3D};

