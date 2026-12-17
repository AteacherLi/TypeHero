const tau=Math.PI*2;
const themes=[
  ['#285648','#47775a','#8ca767','#827863','#c8b998','#174338','#3d9668','#99cd77'],
  ['#235166','#37768a','#72b0bc','#62788a','#b5cdd0','#306690','#81d5e6','#ecffff'],
  ['#713e39','#a15842','#cc8151','#905c47','#deb182','#703d42','#bd6948','#ffca78'],
  ['#243f50','#386466','#668b77','#566069','#abb4ab','#253953','#50738e','#a1ede0']
];
function disk(g,x,y,w,h,color){
  g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,tau);g.fill();
}
function poly(g,color,...points){
  g.fillStyle=color;g.beginPath();
  for(let i=0;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
  g.closePath();g.fill();
}
function surface(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
let sceneMetrics={terrainBuilds:0,terrainProps:0,visibleEntities:0,effects:0};
function ramp(g,x,r,colors){
  const fill=g.createLinearGradient(x-r,0,x+r,0);
  colors.forEach((c,i)=>fill.addColorStop(i/(colors.length-1),c));return fill;
}
const stone=['#485866','#aab8b9','#717e87','#354554','#263441'];
const brass=['#865231','#fff6bc','#ecc474','#ac6939','#633d32'];
function drum(g,x,y,r,h,colors,top){
  const fill=ramp(g,x,r,colors);
  disk(g,x,y,r,r*.43,fill);g.fillStyle=fill;g.fillRect(x-r,y-h,2*r,h);
  disk(g,x,y-h,r,r*.43,top);
}
function gem(g,x,y,r,h,c){
  poly(g,c[1],x-r,y,x,y-h,x,y+r);
  poly(g,c[0],x,y-h,x+r,y,x,y+r);
  poly(g,c[2],x-r,y,x,y-h,x-r*.4,y-r*.25);
}
function model(kind,side){
  const c=surface(160,200),g=c.getContext('2d');g.translate(80,170);
  const blue=side==='blue',t=blue?['#18428d','#27baff','#cbffff']:['#932844','#ff6044','#fff2af'];
  const enamel=[t[0],t[2],t[1],t[0],'#1a203b'];
  if(kind==='core'||kind==='tower'){
    const core=kind==='core',r=core?56:42;
    drum(g,0,0,r,12,stone,'#b4c1bc');
    drum(g,0,-12,r-5,6,brass,'#525b69');
    drum(g,0,-18,r-11,core?16:61,stone,'#d4dbc9');
    const y=core?-34:-79;
    for(const sign of [-1,1]){
      const x=sign*(r-16);
      drum(g,x,-9,9,Math.abs(y),brass,'#fff3bd');
      gem(g,x,y+7,7,core?35:16,t);
    }
    drum(g,0,y,r-5,9,enamel,t[2]);drum(g,0,y-9,r-2,7,brass,'#263446');
    disk(g,0,y-16,r-11,10,t[1]);
    gem(g,0,y-(core?55:35),core?31:18,core?68:39,t);
  }else{
    // Rounded armour, inset visor and overlapping pauldrons.
    function orb(x,y,r,colors){
      const f=g.createRadialGradient(x-r*.36,y-r*.46,1,x,y,r);
      colors.forEach((v,i)=>f.addColorStop(i/(colors.length-1),v));disk(g,x,y,r,r,f);
    }
    for(const i of [-1,1])drum(g,i*15,0,13,26,stone,'#222d43');
    drum(g,0,-24,28,37,enamel,t[1]);drum(g,0,-28,29,7,brass,'#415671');
    for(const i of [-1,1]){
      orb(i*34,-58,18,['#fffce1','#dca553','#593737']);
      orb(i*34,-61,15,[t[2],t[1],t[0]]);
      drum(g,i*37,-23,11,16,stone,'#c8cbbe');
    }
    orb(0,-91,38,['#ffffff','#a6bdd0','#26364c']);
    disk(g,4,-81,29,16,'#101c36');
    for(const x of [-9,16])disk(g,x,-82,7,4,t[2]);
    poly(g,ramp(g,0,34,brass),-35,-96,0,-104,36,-96,34,-89,6,-91,3,-67,-4,-92,-32,-89);
    if(kind==='hero'){
      gem(g,0,-103,12,54,t);
      drum(g,-39,-17,21,11,brass,'#ffda87');
      orb(-39,-39,21,[t[2],t[1],t[0]]);gem(g,-39,-36,8,15,['#e29944','#ffec97','#fff']);
    }
  }
  return c;
}

// Full little stage-illustrated fighter: gait, breathing, shield brace, sword
// wind-up/swing/recovery, hit recoil and death fall are sampled from the same
// authoritative combat events as the 3D action rig.
export function drawKnightPose(g,{x,y,size,side='blue',time=0,locomotion=0,attack=0,hit=0,dead=0,heavy=false,self=false,role='vanguard'}){
  const swing=Math.sin(time*6.2),cos=Math.cos(time*6.2),phase=((String(x)+String(y)).split('').reduce((n,c)=>n+c.charCodeAt(0),0)%17)/17*Math.PI*2;
  const stride=swing*Math.max(0,Math.min(1,locomotion)),wind=Math.max(0,Math.min(1,attack/.34)),strike=Math.max(0,Math.min(1,(attack-.34)/.26)),recover=Math.max(0,Math.min(1,(attack-.6)/.4));
  const punch=attack>0&&attack<1?Math.sin(attack*Math.PI):0,stagger=hit>0&&hit<.32?Math.sin(hit*58)*(1-hit/.32):0;
  const fallen=dead>0?Math.max(0,Math.min(1,dead/.56)):0,blue=side==='blue';
  const armor=blue?'#238e9b':'#d66e58',light=blue?'#9bf4e4':'#ffc38d',dark=blue?'#175763':'#763d4b',steel='#d7ded4',gold='#e1bd72',shadow='#142d385c';
  const s=size/80;
  g.save();g.translate(x,y);g.scale(s,s);g.globalAlpha*=dead?1-fallen*.68:1;
  disk(g,3,0,33,9,shadow);
  const fallAngle=fallen*1.13;
  g.translate(stagger*3,0);g.rotate(fallAngle+stride*.027);g.translate(0,-punch*2);
  const limb=(points,color,width)=>{g.strokeStyle=color;g.lineWidth=width;g.lineCap='round';g.lineJoin='round';g.beginPath();g.moveTo(points[0][0],points[0][1]);for(let i=1;i<points.length;i++)g.lineTo(points[i][0],points[i][1]);g.stroke();};
  const orb=(cx,cy,rx,ry,colors)=>{const grad=g.createRadialGradient(cx-rx*.3,cy-ry*.5,1,cx,cy,Math.max(rx,ry));colors.forEach((color,i)=>grad.addColorStop(i/(colors.length-1),color));disk(g,cx,cy,rx,ry,grad);};
  const cape=g.createLinearGradient(-25,-75,26,-23);cape.addColorStop(0,light);cape.addColorStop(.55,armor);cape.addColorStop(1,dark);
  g.fillStyle=cape;g.beginPath();g.moveTo(-15,-67);g.lineTo(-29,-42+stride*2);g.lineTo(-24,-14+Math.abs(stride)*4);g.lineTo(-4,-27);g.lineTo(7,-59);g.closePath();g.fill();
  const legA=stride*9,legB=-stride*9,kneeA=20+Math.max(0,-cos)*5,kneeB=20+Math.max(0,cos)*5;
  limb([[-12,-27],[-13+legA,-kneeA],[-12+legA*1.3,-4]],'#31465a',9);
  limb([[12,-27],[13+legB,-kneeB],[12+legB*1.3,-4]],'#31465a',9);
  for(const [lx,step]of [[-12,legA],[12,legB]]){
    disk(g,lx+step*.5,-kneeA,5,5,steel);disk(g,lx+step*.5,-kneeA,2.2,2.2,gold);
    g.fillStyle=dark;g.beginPath();g.moveTo(lx+step,-8);g.lineTo(lx+step+11,-4);g.lineTo(lx+step+13,1);g.lineTo(lx+step-4,1);g.closePath();g.fill();
    g.fillStyle=steel;g.fillRect(lx+step-3,-10,7,4);g.fillStyle=gold;g.fillRect(lx+step+3,-5,7,2);
  }
  // Torso layered mail, breastplate, guild trim and shoulder armor.
  g.fillStyle='#273846';g.beginPath();g.moveTo(-21,-65);g.lineTo(-15,-75);g.lineTo(15,-75);g.lineTo(22,-64);g.lineTo(18,-31);g.lineTo(0,-25);g.lineTo(-18,-31);g.closePath();g.fill();
  const chest=g.createLinearGradient(-20,-55,20,-38);chest.addColorStop(0,dark);chest.addColorStop(.38,light);chest.addColorStop(.68,armor);chest.addColorStop(1,dark);
  g.fillStyle=chest;g.beginPath();g.moveTo(-17,-65);g.lineTo(-11,-71);g.lineTo(12,-71);g.lineTo(18,-64);g.lineTo(13,-34);g.lineTo(0,-30);g.lineTo(-13,-34);g.closePath();g.fill();
  g.strokeStyle=gold;g.lineWidth=2;g.beginPath();g.moveTo(0,-68);g.lineTo(0,-37);g.stroke();
  for(let row=0;row<3;row++)for(let col=0;col<3;col++){g.globalAlpha=.35;disk(g,-8+col*8,-51+row*5,1.1,1.1,'#f4edca');}g.globalAlpha=dead?1-fallen*.68:1;
  for(const sign of [-1,1]){orb(sign*21,-64,9,8,[light,armor,dark]);g.strokeStyle=gold;g.lineWidth=1.6;g.beginPath();g.arc(sign*21,-64,7,sign<0?Math.PI:0,sign<0?Math.PI*2:Math.PI);g.stroke();}
  // Shield arm braces through a blow; weapon arm animates all attack phases.
  const shieldRaise=attack>0?Math.sin(Math.min(1,attack/.65)*Math.PI)*.48:Math.max(0,stride)*.06;
  limb([[-20,-62],[-28,-52+shieldRaise*5],[-31,-43+shieldRaise*11]],steel,6);
  g.save();g.translate(-31,-47+shieldRaise*11);g.rotate(-.18+shieldRaise*.25);
  g.fillStyle='#4b6470';g.beginPath();g.moveTo(0,-14);g.lineTo(11,-10);g.lineTo(9,8);g.lineTo(0,14);g.lineTo(-9,8);g.lineTo(-11,-10);g.closePath();g.fill();
  g.fillStyle=armor;g.beginPath();g.moveTo(0,-10);g.lineTo(7,-7);g.lineTo(6,6);g.lineTo(0,10);g.lineTo(-6,6);g.lineTo(-7,-7);g.closePath();g.fill();
  g.strokeStyle=gold;g.lineWidth=1.5;g.beginPath();g.moveTo(0,-8);g.lineTo(0,8);g.moveTo(-5,0);g.lineTo(5,0);g.stroke();g.restore();
  const armSwing=attack?(-1.06+wind*.62+strike*.5-recover*.03):stride*.45;
  g.save();g.translate(18,-65);g.rotate(armSwing);limb([[0,0],[8,11],[10,24]],steel,7);disk(g,10,24,5,5,gold);
  g.translate(10,24);g.rotate((role==='marksman'?-.24:.24)+wind*.18-strike*.82+recover*.5);
  g.strokeStyle='#63452f';g.lineWidth=4;g.beginPath();g.moveTo(0,-4);g.lineTo(1,15);g.stroke();g.fillStyle=gold;g.fillRect(-5,10,12,3);
  const blade=g.createLinearGradient(-5,0,5,0);blade.addColorStop(0,'#788b91');blade.addColorStop(.5,'#f6fff1');blade.addColorStop(1,'#84969a');g.fillStyle=blade;g.beginPath();g.moveTo(-3,12);g.lineTo(0,17);g.lineTo(5,-21);g.lineTo(1,-14);g.closePath();g.fill();g.strokeStyle='#fff5c5';g.lineWidth=1;g.stroke();g.restore();
  orb(0,-91,13,12,['#f7d0aa','#c88e69','#7e5149']);
  g.fillStyle=steel;g.beginPath();g.arc(0,-93,15,Math.PI,Math.PI*2);g.lineTo(12,-86);g.lineTo(6,-80);g.lineTo(-8,-81);g.lineTo(-14,-87);g.closePath();g.fill();
  g.fillStyle=dark;g.fillRect(-12,-91,24,5);g.fillStyle=light;g.fillRect(-8,-90,16,2);
  g.fillStyle=gold;g.beginPath();g.moveTo(-17,-98);g.lineTo(0,-105);g.lineTo(18,-98);g.lineTo(15,-94);g.lineTo(0,-99);g.lineTo(-15,-94);g.closePath();g.fill();
  if(heavy){g.fillStyle=gold;g.beginPath();g.moveTo(-16,-64);g.lineTo(-27,-84);g.lineTo(-22,-84);g.lineTo(-8,-68);g.fill();g.beginPath();g.moveTo(15,-66);g.lineTo(26,-83);g.lineTo(22,-84);g.lineTo(8,-68);g.fill();}
  if(self){g.strokeStyle='#fff3a2';g.lineWidth=2;g.globalAlpha=.6+.35*Math.sin(time*3);g.beginPath();g.ellipse(0,-43,30,56,0,0,Math.PI*2);g.stroke();}
  if(hit>0&&hit<.32){const alpha=1-hit/.32;g.globalAlpha=alpha*.85;g.strokeStyle='#fff8dc';g.lineWidth=3;for(let i=0;i<5;i++){const a=i*1.256;g.beginPath();g.moveTo(Math.cos(a)*29,-45+Math.sin(a)*29);g.lineTo(Math.cos(a)*42,-45+Math.sin(a)*42);g.stroke();}}
  if(attack>.34&&attack<.68){g.globalAlpha=(1-Math.abs(attack-.51)/.17)*.8;g.strokeStyle=light;g.lineWidth=4;g.beginPath();g.arc(10,-44,43,-.9+attack,.2+attack);g.stroke();}
  g.restore();
  return {stride,attack:Math.max(wind,strike,recover),hit:stagger,fall:fallen,breath:Math.sin(time*1.3+phase)};
}

export function createIsoScene(level,online){
  sceneMetrics={terrainBuilds:0,terrainProps:0,visibleEntities:0,effects:0};
  const theme=online?3:(level-1)%3,C=themes[theme]||themes[0],models=new Map();
  let cache,anchor,key;
  function terrain(w,h,s,center,dir,lanes,length){
    sceneMetrics.terrainBuilds++;
    const c=surface(w+384,h+384),g=c.getContext('2d');
    const field=g.createLinearGradient(0,0,0,c.height);field.addColorStop(0,C[1]);field.addColorStop(.4,C[0]);field.addColorStop(1,theme===2?'#382d38':'#183744');g.fillStyle=field;g.fillRect(0,0,c.width,c.height);
    const light=g.createRadialGradient(c.width*.56,c.height*.4,12,c.width*.56,c.height*.4,c.width*.82);light.addColorStop(0,'#fff6d91c');light.addColorStop(.45,'#fff8de0a');light.addColorStop(1,'#07162200');g.fillStyle=light;g.fillRect(0,0,c.width,c.height);
    g.translate(c.width/2-center.x,c.height/2-center.y);
    g.save();g.transform(.8*s,.36*s,.6*s*dir,-.48*s*dir,0,0);
    // Coordinate hashes keep seams stable as the overscan window moves.
    const hash=(x,z)=>((Math.imul(x,73856093)^Math.imul(z,19349663))>>>0)%997;
    const cx=(center.x*.8+center.y)/s,cz=(center.x*.6-center.y*4/3)*dir/s;
    const span=(c.width+c.height*1.67)/s*.55+30;
    const start=Math.floor((cz-span)/8)*8,end=cz+span;
    const props=[];
    for(let x=Math.floor((cx-span)/12)*12;x<cx+span;x+=12)for(let z=start;z<end;z+=8){
      const n=hash(x,z),u=x+n%7,v=z+n%5;
      const patch=9+n%6;
      disk(g,u+2,v+3,patch+2,7+n%4,'#091f2a30');
      disk(g,u,v,patch,6+n%4,n%3===0?C[2]:C[1]);
      g.globalAlpha=.38;disk(g,u-2,v-1,patch*.57,3,C[n%3]);g.globalAlpha=1;
      if(n%5===0){g.strokeStyle=theme===2?'#ffd17c63':'#ddedc777';g.lineWidth=1.15;g.beginPath();g.moveTo(u-patch*.8,v+2);g.lineTo(u-patch*.5,v-2);g.lineTo(u-patch*.28,v+1);g.moveTo(u+patch*.14,v+3);g.lineTo(u+patch*.48,v-2);g.lineTo(u+patch*.83,v);g.stroke();}
      if(Math.abs(u)>lanes*7+5&&Math.abs(v)>9&&n%4!==0){
        const y=(u*.36-v*dir*.48)*s;
        props.push({x:(u*.8+v*dir*.6)*s,y,r:s*(2+n%4)});
      }
    }
    for(const [d,color] of [[8,C[3]],[7,theme===2?'#702f29':'#173f52'],[5,theme===2?'#ec733c':'#298997']]){
      g.fillStyle=color;g.fillRect(cx-span,-d,span*2,d*2);
    }
    for(let x=Math.floor((cx-span)/6)*6;x<cx+span;x+=6){
      g.fillStyle=theme===2?'#ffcb61':'#70c6bf';g.fillRect(x,hash(x,1)%9-4,3,.24);
    }
    for(let i=0;i<lanes;i++){
      const x=(i-(lanes-1)/2)*14;
      g.fillStyle=C[3];g.fillRect(x-6,-length,12,length*2);
      for(let z=Math.max(start,-Math.floor(length/8)*8);z<Math.min(end,length);z+=4){
        for(let j=0;j<3;j++){
          g.globalAlpha=.72+hash(x+j,z)%28/100;g.fillStyle=C[4];
          g.fillRect(x-5.35+j*3.6,z,3.49,3.87);
        }
        g.globalAlpha=1;
        if(z%24===0)disk(g,x,z,1.4,1.4,z<0?'#468aa1':'#b25846');
        if(Math.abs(z)<=8)for(const sign of [-1,1]){
          g.fillStyle='#ddb77c';g.fillRect(x+sign*5.6-.4,z,.8,3.8);
        }
      }
    }
    g.restore();
    sceneMetrics.terrainProps=props.length;
    for(const {x,y,r} of props.sort((a,b)=>a.y-b.y)){
      if(Math.abs(x-center.x)>c.width/2+60||Math.abs(y-center.y)>c.height/2+100)continue;
      disk(g,x+r*.5,y,r*1.6,r*.55,'#07192466');
      if(theme===0){
        const trunk=g.createLinearGradient(x-r*.12,y-r*.7,x+r*.15,y);trunk.addColorStop(0,'#d9b983');trunk.addColorStop(.45,'#665169');trunk.addColorStop(1,'#332f48');g.fillStyle=trunk;g.fillRect(x-r*.14,y-r*.34,r*.28,r*.37);
        for(let j=0;j<4;j++){const yy=y-r*(.25+j*.36),wide=r*(.91-j*.13);poly(g,j%2?C[5]:C[6],x-wide,yy,x,yy-r*(.67-j*.045),x+wide,yy,x+wide*.58,yy+r*.12,x-wide*.58,yy+r*.12);poly(g,'#d5e7b438',x-wide*.53,yy,x,yy-r*(.67-j*.045),x-wide*.12,yy+r*.04);if(j<2)disk(g,x+wide*.34,yy-r*.12,r*.075,r*.075,'#ffd77d');}
      }else if(theme===1){
        for(let j=2;j>=0;j--){const cx=x+(j-1)*r*.42,base=y-r*.08,tipY=base-r*(1.45+(j===1?.55:0)),half=r*(j===1?.34:.24);poly(g,'#183c5255',cx-half*.72,base+3,cx+half*.8,base+3,cx+half,tipY+4,cx,tipY-r*.13,cx-half,tipY+4);poly(g,j===1?C[6]:C[5],cx-half,base,cx+half,base,cx+half*.72,tipY+5,cx,tipY,cx-half*.82,tipY+5);poly(g,'#f1ffffa8',cx-half*.78,base-1,cx-half*.1,base-1,cx,tipY+2,cx-half*.48,tipY+9);poly(g,'#50c7daa6',cx,tipY+1,cx+half*.76,base-1,cx+half*.28,base-1);}
      }else{
        const tiers=3+(Math.floor(r)%2);for(let j=0;j<tiers;j++){const inset=j*r*.13,yy=y-r*(.18+j*.25),wide=r*(1.16-j*.2);poly(g,j%2?C[6]:C[5],x-wide+inset,yy,x+wide-inset,yy,x+wide*.72,yy-r*.34,x,yy-r*.43,x-wide*.75,yy-r*.31);poly(g,'#ffd18845',x-wide*.48,yy-r*.28,x,yy-r*.4,x+wide*.61,yy-r*.30,x+wide*.34,yy-r*.26,x-wide*.28,yy-r*.22);}for(const side of [-1,1]){const bx=x+side*r*1.16,by=y-r*.42;poly(g,'#dfb27c',bx,by,bx+side*r*.12,by-r*.54,bx+side*r*.25,by,bx+side*r*.19,by+r*.03);if(r>16){g.strokeStyle='#ffcf7270';g.lineWidth=Math.max(1,r*.045);g.beginPath();g.moveTo(bx,by);g.lineTo(bx+side*r*.13,by-r*.3);g.stroke();}}
      }
    }
    return c;
  }
  return function render(g,state,remote,shown,name,effects,animation={}){
    const {width:w,height:h}=g.canvas,ratio=Math.min(w/960,h/540);
    const s=ratio*(online?6:7.5),dir=remote?.team==='red'?-1:1;
    const me=shown?.self||remote?.self||{x:-1,z:state.heroZ};
    const project=({x=0,z})=>({x:(.8*x+.6*z*dir)*s,y:(.36*x-.48*z*dir)*s});
    const center=project(me),lanes=remote?.map?.lanes||1,length=remote?.map?.halfLength||92;
    const id=[w,h,dir,lanes,length].join('/');
    if(key!==id||Math.abs(center.x-anchor.x)>184||Math.abs(center.y-anchor.y)>184){
      key=id;anchor=center;cache=terrain(w,h,s,anchor,dir,lanes,length);
    }
    g.drawImage(cache,Math.round(anchor.x-center.x)-192,Math.round(anchor.y-center.y)-192);
    const screen=o=>{const p=project(o);return {x:p.x-center.x+w/2,y:p.y-center.y+h/2};};
    const objects=[];
    function add(o,kind,side,hp,maxHP,label,self=false,id=o.id,role=o.role){
      if(!(hp>0)||!Number.isFinite(o.z))return;
      const {x,y}=screen(o),size=ratio*({unit:33,hero:61,tower:84,core:117}[kind]);
      if(x<-size||x>w+size||y<0||y>h+size*1.4)return;
      objects.push({x,y,size,kind,side,hp,maxHP,label,self,id:String(id??kind),role});
    }
    for(const t of remote?.map?.structures||[...state.towers,state.blueCore,state.redCore])
      add(t,t.kind==='core'?'core':'tower',t.side,t.hp,t.maxHP);
    if(online){
      for(const o of shown.entities)add(o,o.kind,o.side,o.hp,o.maxHP,o.name,false,o.id,o.role);
    }else{
      for(const o of state.units)add(o,'unit',o.side,o.hp,o.maxHP,o.role==='marksman'?'弓手':o.role==='heavy'?'重甲兵':'士兵',false,o.id,o.role);
      add({x:2,z:state.foeZ},'hero','red',state.foeHP,state.enemyMaxHP,'赤砂守卫',false,'foe');
    }
    add(me,'hero',remote?.team||'blue',state.hp,state.maxHP,remote?.field?.self.name||remote?.self?.name||name||'我',true,remote?.field?.self?.id||remote?.self?.id||'hero','vanguard');
    objects.sort((a,b)=>a.y-b.y);
    sceneMetrics.visibleEntities=objects.length;sceneMetrics.effects=effects.length;
    for(const {x,y,size,self} of objects){
      disk(g,x+size*.1,y,size*.42,size*.14,'#08152873');
      if(self){disk(g,x,y,size*.45,size*.19,'#fff197');disk(g,x,y,size*.4,size*.15,'#426553');}
    }
    for(const e of effects){
      const {x,y}=screen(e),r=e.age/e.life*e.radius*s;
      g.globalAlpha=1-e.age/e.life;g.strokeStyle=e.color;g.lineWidth=3*ratio;
      g.beginPath();g.ellipse(x,y,r,r*.6,0,0,tau);g.stroke();g.globalAlpha=1;
    }
    const hero=objects.find(o=>o.self);
    for(const {kind,side,x,y,size,self,id,role} of objects){
      // Fade only foreground geometry that would hide the local character.
      if(hero&&!self&&y>=hero.y&&y-size<hero.y&&Math.abs(x-hero.x)<size*.36+hero.size*.25)
        g.globalAlpha=.44;
      if(kind==='hero'||kind==='unit'){
        const now=animation.time||0,attackAt=animation.attacks?.get(String(id)),hitAt=animation.hits?.get(String(id));
        const attackAge=attackAt==null?99:now-attackAt,hitAge=hitAt==null?99:now-hitAt;
        const advance=animation.positions?.get(String(id));
        const moving=advance==null?0:advance;
        drawKnightPose(g,{x,y,size,side,time:now+(Number(id.replace?String(id).replace(/\D/g,''):0)||0)*.037,locomotion:moving,attack:attackAge>=0&&attackAge<.47?attackAge/.47:0,hit:hitAge,heavy:role==='heavy'||kind==='hero',role,self});
      }else{
        const k=kind+side;if(!models.has(k))models.set(k,model(kind,side));
        g.drawImage(models.get(k),x-size/2,y-size*1.0625,size,size*1.25);
      }
      g.globalAlpha=1;
    }
    for(const e of effects||[])if(e.type==='death'){
      const age=e.age/Math.max(.01,e.life),point=screen(e),alpha=1-age;
      g.save();g.globalAlpha=alpha;drawKnightPose(g,{x:point.x,y:point.y,size:ratio*46,side:e.side||'red',time:animation.time||0,dead:age,heavy:e.heavy});g.restore();
    }
    // Reserve the local label first. Pack neighbours into nearby free rows.
    const occupied=[],u=Math.max(.85,ratio);
    g.save();g.font='bold '+14*u+'px system-ui';g.textAlign='center';
    for(const o of objects.sort((a,b)=>Number(b.self)-Number(a.self)||Number(b.kind==='hero')-Number(a.kind==='hero'))){
      if(o.kind==='unit')continue;
      const label=o.kind==='hero'?String(o.label||''):'';
      const bw=Math.max(62*u,Math.min(144*u,g.measureText(label).width+12*u));
      const x=Math.max(bw/2,Math.min(w-bw/2,o.x)),bh=(label?27:9)*u;
      let y=Math.max(0,o.y-o.size-bh);
      for(let i=0;i<4&&occupied.some(p=>Math.abs(p.x-x)<(bw+p.bw)/2+2&&y<p.y+p.bh&&y+bh>p.y);i++)y-=bh+2;
      if(y<0||occupied.some(p=>Math.abs(p.x-x)<(bw+p.bw)/2+2&&y<p.y+p.bh&&y+bh>p.y))continue;
      occupied.push({x,y,bw,bh});
      g.fillStyle='#071323ed';g.fillRect(x-bw/2,y,bw,bh);
      if(label){g.fillStyle=o.self?'#ffea94':'#fff';g.fillText(label,x,y+15*u,bw-6*u);}
      g.fillStyle='#485366';g.fillRect(x-bw/2+2,y+bh-7*u,bw-4,5*u);
      g.fillStyle=o.self?'#64fba1':o.side==='blue'?'#46ccff':'#ff7062';
      g.fillRect(x-bw/2+2,y+bh-7*u,(bw-4)*Math.min(1,o.hp/Math.max(1,o.maxHP)),5*u);
    }
    g.restore();
  };
}
export function getIsoSceneStats(){return {...sceneMetrics};}

