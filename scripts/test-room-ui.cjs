/* DOM contract test: execute the real app and panel in Node, no browser or rendering. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
class Element {
  constructor(tag) {
    this.tag=tag; this.children=[]; this.value=''; this.dataset={};
    const classes=new Set();
    this.classList={add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),
      toggle:(c,on)=>on?classes.add(c):classes.delete(c)};
  }
  setAttribute(k,v){this[k]=v;}
  append(...children){this.children.push(...children);}
  appendChild(c){this.append(c);}
  before(el){this.panel=el;}
  replaceChildren(...children){this.children=children;}
  addEventListener(){}
  querySelectorAll(){return this.children;}
  *tree(){if(this.hidden)return; yield this; for(const c of this.children)yield* c.tree();}
}
const elements=new Map();
function get(id) {
  if(id.startsWith('vocabulary-'))return null;
  if(!elements.has(id))elements.set(id,new Element(id));
  return elements.get(id);
}
get('host-tools').append(new Element('button'), new Element('button'));
const sent=[];
let socket;
class Socket {
  constructor(){socket=this;this.readyState=1;}
  send(data){sent.push(JSON.parse(data));}
  receive(type,fields={}){this.onmessage({data:JSON.stringify({type,...fields})});}
}
const context={WebSocket:Socket,location:{protocol:'http:',host:'local'},LearningContent:{mode:()=> 'en'},
  document:{body:get('body'),getElementById:get,createElement:tag=>new Element(tag),querySelector:get,querySelectorAll:()=>[]},
  addEventListener(){},setTimeout(){},clearInterval(){},clearTimeout(){},confirm:()=>true,
  endGameExperience(){},addRecord(){},SETUP_INFO:{race:{title:'打字赛车'}}};
context.window=context; vm.createContext(context);
for (const name of ['race-engine.js','app.js','room-ui.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),context,{filename:name});
const host={id:'a',name:'小明',ready:false,team:'blue'},peer={id:'b',name:'小林',ready:true,team:'red'};
const room={id:'xyz',name:'测试',round:0,self:host,players:[host,peer],max:1000,count:2,game:'siege',hostId:host.id,hostName:host.name,
  counts:{blue:1,red:1,humans:2,ready:1,bots:0},status:'waiting',blocked:'还有 1 位玩家未准备',requireReady:true};
socket.receive('welcome',{id:host.id,name:host.name}); socket.receive('joined',{roomId:room.id});
const update=()=>socket.receive('room',{room}); update();
const grid=get('rm-players'), live=get('#screen-race .live-top-right');
const find=label=>[...grid.panel.tree(),...grid.tree(),...live.tree()].find(x=>x.textContent===label);
function click(label,type,fields={}) {
  const button=find(label); assert(button && !button.disabled,label);
  const n=sent.length; button.onclick(); assert.equal(sent.length,n+1);
  assert.deepEqual(sent.at(-1),{type,roomId:room.id,round:room.round,...fields});
}
assert(get('btn-start').disabled); socket.receive('lobby',{online:3,rooms:[]}); assert(get('btn-start').disabled);
click('转让','transfer_host',{playerId:'b'}); click('移出','kick_player',{playerId:'b'});
click('锁定房间','lock_room',{locked:true}); click('赤砂 1 人','set_team',{team:'red'});
click('＋赤砂 AI','add_bot',{team:'red'}); click('开启自动补位','set_auto_bots',{withBots:true});
room.hostId='b'; update(); assert(!find('转让') && !find('移出') && !find('锁定房间'));
assert(get('btn-start').classList.contains('hidden')); context.toggleReady(); assert.equal(sent.at(-1).type,'ready');
room.hostId='a'; room.large=true; room.count=50; room.counts.humans=50; update();
click('改为房主直接开局','set_ready_rule',{requireReady:false});
click('全部名单','room_players',{page:0,pageSize:24,query:''});
const page={roomId:room.id,round:0,query:'',pages:3,page:0,total:50,players:[peer]};
socket.receive('room_players',page); click('下一页','room_players',{page:1,pageSize:24,query:''});
socket.receive('room_players',page); assert.equal(grid.children.length,0);
socket.receive('room_players',{...page,page:1,players:[{id:'outside',name:'同名'}]});
click('转让','transfer_host',{playerId:'outside'});
const form=[...grid.panel.tree()].find(x=>x.tag==='form'); form.children[0].value='小林'; form.onsubmit({preventDefault(){}});
assert.equal(sent.at(-1).query,'小林');
room.status='countdown'; room.round=1; update(); click('重开','restart_room');
const before=sent.length; socket.receive('room_reset',{roomId:room.id,msg:'重新准备'});
assert.equal(sent.length,before,'room reset must not send leave_room');
room.status='waiting'; room.game='race'; update(); assert(!find('重开') && !find('平衡阵营'));
let shown,lapNotice;
context.showGameFeedback=msg=>{lapNotice=msg;};
context.Race3D={setPlayers:rows=>{shown=rows;},setProgress(){},stop(){}};
vm.runInContext("race={online:true,timers:[],game:'race',laps:5,length:3600,startAt:Date.now()-12000,players:new Map(),pos:20,errors:0,lap:1}",context);
const board={roomId:room.id,round:room.round,total:1000,leaders:[],nearby:[['b','小林',45,.52,0,12,2]],
  own:{id:'a',name:'小明',rank:46,progress:.48,pos:20,errors:0,gear:5,velocity:22,charge:3}};
socket.receive('race_board',{...board,round:room.round-1});assert(!shown);
socket.receive('race_board',board);
assert.equal(shown.find(r=>r.id==='a').progress,2.4);
vm.runInContext("driveRace(race)",context);
assert.equal(vm.runInContext('race.lap',context),3);
assert.equal(lapNotice,'第 3 圈');
assert.equal(vm.runInContext("race.players.get('a').gear",context),5);
assert.equal(get('r-rank').textContent,46);

socket.receive('race_end',{results:[{id:'a',name:'小明',rank:46,pos:20,total:20,acc:100,cpm:20}]});
assert.match(get('res-title').textContent,/第 46 名/);
room.status='finished'; update(); context.closeResults(); assert.equal(sent.at(-1).type,'restart_room');
socket.receive('room_kicked',{roomId:room.id}); assert(grid.panel.hidden);
socket.receive('room',{room}); assert(grid.panel.hidden,'stale state must not restore a left room');
console.log('PASS app + room panel: scoped buttons, role changes, paging/search, room reset, real rank and stale events');
