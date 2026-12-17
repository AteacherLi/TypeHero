/* 1000 real WebSocket clients in one typing-race room. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const net=require('node:net');
const {spawn}=require('node:child_process');
const WebSocket=require('ws');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'arena-race1000-'));
const clients=[];
let child,stderr='';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const until=async(fn,timeout=60000)=>{const end=Date.now()+timeout;while(Date.now()<end){const value=fn();if(value)return value;await pause(25);}throw new Error('Timed out waiting for 1000-racer state');};
async function freePort(){const probe=net.createServer();await new Promise((resolve,reject)=>probe.once('error',reject).listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));return port;}
function connect(port){return new Promise((resolve,reject)=>{const ws=new WebSocket('ws://127.0.0.1:'+port);const client={ws,last:{},boardFrames:0,endFrames:0,bytes:0,bytesByType:{},send:data=>ws.send(JSON.stringify(data))};clients.push(client);ws.once('error',reject);ws.on('message',raw=>{const message=JSON.parse(raw);client.last[message.type]=message;client.bytes+=raw.length;client.bytesByType[message.type]=(client.bytesByType[message.type]||0)+raw.length;if(message.type==='race_board')client.boardFrames++;if(message.type==='race_end')client.endFrames++;if(message.type==='welcome')resolve(client);});});}
(async()=>{
  const port=await freePort();
  child=spawn(process.execPath,[path.join(__dirname,'../server.js')],{env:{...process.env,PORT:String(port),DATA_DIR:directory,ADMIN_PASSWORD:'integration-test'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  child.stderr.on('data',data=>stderr+=data.toString());
  await until(()=>fs.existsSync(path.join(directory,'content.json')));await pause(120);
  const setupAt=Date.now();
  for(let i=0;i<10;i++)await Promise.all(Array.from({length:100},()=>connect(port)));
  const host=clients[0];host.send({type:'create_room',game:'race',laps:1,maxPlayers:1000,textKind:'en',name:'千人赛车容量验证'});
  await until(()=>host.last.room?.room);const roomId=host.last.room.room.id;
  for(let i=1;i<clients.length;i++)clients[i].send({type:'join_room',roomId});
  await until(()=>host.last.room?.room.count===1000);
  assert.equal(host.last.room.room.max,1000);
  for(const client of clients)client.send({type:'ready',ready:true});
  await until(()=>clients.every(client=>client.last.room?.room?.self?.ready));
  host.send({type:'start'});
  await until(()=>clients.every(client=>client.last.race_start?.totalPlayers===1000));
  await until(()=>host.last.room?.room.status==='racing');
  const raceText=host.last.race_start.text;assert(raceText.length>1);
  const startAt=Date.now();
  for(const client of clients)client.send({type:'progress',pos:1,errors:0});
  await until(()=>host.last.race_board?.total===1000&&host.last.race_board.own?.pos===1);
  await pause(1900);
  host.send({type:'progress',pos:37,errors:0});
  await pause(1700);
  for(let i=1;i<clients.length;i++)clients[i].send({type:'progress',pos:37,errors:0});
  await until(()=>host.last.race_board?.own?.finished===true&&host.last.race_board.finished>=1);
  await pause(600);
  assert.equal(host.last.race_end,undefined,'the first finisher stays in the race while 999 competitors remain');
  assert.equal(host.last.room.room.status,'racing');

  await until(()=>clients.every(client=>client.last.race_end?.total===1000&&client.last.race_end.finished===1000),90000);
  const end=host.last.race_end;assert.equal(end.own.rank,1);assert((end.leaders||end.results).length<=11);
  assert(host.last.race_board.nearby.length>0&&host.last.race_board.nearby.length<=12,'large-room live updates include compact nearby racers');
  const elapsed=Date.now()-startAt,reportPath=path.join(directory,'reports.json'),savedReports=fs.existsSync(reportPath)?JSON.parse(fs.readFileSync(reportPath,'utf8')):[];
  const output={clients:clients.length,roomMax:host.last.room.room.max,raceTextLength:raceText.length,liveBoardFrames:clients.reduce((n,c)=>n+c.boardFrames,0),finalResultsReceived:clients.filter(c=>c.endFrames>0).length,elapsedMilliseconds:elapsed,setupMilliseconds:Date.now()-setupAt,totalBytesReceived:clients.reduce((n,c)=>n+c.bytes,0),bytesByType:clients.reduce((out,c)=>{for(const [k,v] of Object.entries(c.bytesByType))out[k]=(out[k]||0)+v;return out;},{}),reportsSaved:savedReports.length,reportsFileBytes:fs.existsSync(reportPath)?fs.statSync(reportPath).size:0,rssMB:Math.round(process.memoryUsage().rss/1048576)};
  console.log(JSON.stringify(output,null,2));
  assert.equal(output.finalResultsReceived,1000);
  assert.equal(output.reportsSaved,1000,'all anonymous real racers should have a recorded race result');
  assert(clients.every(client=>client.boardFrames>=2),'each racer should receive live progress boards');
  assert(output.bytesByType.race_board/output.liveBoardFrames<3500,'bounded bandwidth per racer per frame across the full lap');
  console.log('PASS 1000 racers, live first-finisher spectating, ranked final results to every client');
})().catch(error=>{console.error(error);if(stderr)console.error(stderr);process.exitCode=1;}).finally(async()=>{
  for(const client of clients)client.ws.terminate();
  if(child&&child.exitCode===null){child.kill();await new Promise(resolve=>child.once('exit',resolve));}
  const tmpRoot=path.resolve(os.tmpdir())+path.sep;
  if(!path.resolve(directory).startsWith(tmpRoot))throw new Error('Refusing to remove test data outside the temporary directory');
  fs.rmSync(directory,{recursive:true,force:true});
});
