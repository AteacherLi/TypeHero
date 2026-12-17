/* One thousand real WebSocket clients in the same authoritative match. */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process'),WebSocket=require('ws');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'arena-1000-')),port=3340;
const child=spawn(process.execPath,[path.join(__dirname,'../server.js')],{env:{...process.env,PORT:String(port),DATA_DIR:directory},windowsHide:true,stdio:['ignore','pipe','pipe']});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),clients=[];
const until=async(fn,timeout=20000)=>{const end=Date.now()+timeout;while(Date.now()<end){const r=fn();if(r)return r;await pause(25);}throw new Error('Timeout waiting for 1000-client state');};
function connect(){return new Promise((resolve,reject)=>{const ws=new WebSocket('ws://127.0.0.1:'+port),c={ws,last:{},frames:0,fieldFrames:0,bytes:0,acks:0,send:m=>ws.send(JSON.stringify(m))};clients.push(c);ws.on('error',reject);ws.on('message',data=>{const message=JSON.parse(data);c.last[message.type]=message;c.bytes+=data.length;if(message.type==='siege_state')c.frames++;if(message.type==='siege_field')c.fieldFrames++;if(message.type==='siege_ack')c.acks++;if(message.type==='welcome')resolve(c);});});}
(async()=>{
  await until(()=>fs.existsSync(path.join(directory,'content.json')));await pause(120);const started=Date.now();
  for(let i=0;i<10;i++)await Promise.all(Array.from({length:100},connect));assert.equal(clients.length,1000);
  const host=clients[0];host.send({type:'create_room',game:'siege',maxPlayers:1000,textKind:'en',name:'1000人同场验证'});await until(()=>host.last.room);const roomId=host.last.room.room.id;
  for(let i=1;i<clients.length;i++)clients[i].send({type:'join_room',roomId});await until(()=>host.last.room?.room.count===1000);
  assert.equal(host.last.room.room.max,1000);host.send({type:'start'});await until(()=>clients.every(c=>c.last.siege_start));await until(()=>host.last.room?.room.status==='racing');
  const before=host.frames,beforeField=host.fieldFrames,t0=Date.now();let sent=0;
  for(let tick=0;tick<8;tick++){
    const before=clients.map(c=>c.acks);
    for(const c of clients){const intro=c.last.siege_start,ack=c.last.siege_ack,challenge=ack?.challenge||ack?.resync||intro;const pos=ack?.pos??ack?.resync?.pos??0;const length=intro.team==='blue'?2:1;const text=challenge.text.slice(pos,pos+length);if(!text)continue;c.send({type:'siege_input',challengeId:challenge.challengeId,seq:challenge.seq,text,errors:0});sent++;}
    await until(()=>clients.every((c,i)=>c.acks>before[i]),60000);await pause(120);
  }
  await until(()=>clients.filter(c=>c.last.siege_ack?.self).length>=950,60000);await pause(500);const world=host.last.siege_state.state;
  assert.equal(world.counts.blue+world.counts.red,1000);assert(world.totals.blue>0&&world.totals.red>0);assert(world.totals.blue>world.totals.red);assert(clients.some(c=>c.last.siege_field?.self?.z!==c.last.siege_start.self.z),'automatic hero movement is broadcast');
  assert(clients.every(c=>c.fieldFrames>=5));assert(clients.filter(c=>c.last.siege_ack?.self).length>=950,'at least 95% of clients should receive accepted authoritative input');const elapsed=Date.now()-t0,frameDelta=host.frames-before,fieldDelta=host.fieldFrames-beforeField;
  const output={clients:1000,sameRoom:roomId,teams:world.counts,inputMessages:sent,testMilliseconds:elapsed,totalSetupMilliseconds:Date.now()-started,legacyHostSnapshots:frameDelta,hostFieldUpdates:fieldDelta,fieldUpdatesPerSecond:+(fieldDelta/(elapsed/1000)).toFixed(2),sharedSnapshotBytes:Buffer.byteLength(JSON.stringify(world)),blueContribution:world.totals.blue,redContribution:world.totals.red,buildingHP:world.buildings,rssMB:Math.round(process.memoryUsage().rss/1048576)};
  console.log(JSON.stringify(output,null,2));assert(frameDelta<=Math.ceil(elapsed/200)+5);assert(fieldDelta>=Math.floor(elapsed/1000*3.5),'personal field updates should sustain at least 3.5Hz under 1000 connections');console.log('PASS 1000 WebSocket clients, shared combat simulation, authoritative movement/input damage, and sustained personal-field updates');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{for(const c of clients)c.ws.terminate();child.kill();await pause(250);fs.rmSync(directory,{recursive:true,force:true});});
