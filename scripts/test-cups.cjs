'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const WebSocket=require('ws');
const {AccountStore}=require('../lib/accounts.cjs');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'arena-classroom-network-'));
let port;const connections=[];
let child,stderr='';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,label){const end=Date.now()+40000;while(Date.now()<end){const result=await fn();if(result)return result;await pause(25);}throw Error('Timed out: '+label+' '+stderr);}
async function connect(teacherSocket=false){const ws=new WebSocket('ws://127.0.0.1:'+(teacherSocket===true?require('../lib/teacher-port.cjs').teacherPort(port):port)),c={ws,messages:[],send:m=>ws.send(JSON.stringify(m)),wait:(type,predicate=()=>true)=>until(()=>c.messages.findLast(m=>m.type===type&&predicate(m)),type)};connections.push(c);ws.on('message',raw=>c.messages.push(JSON.parse(raw)));ws.on('error',()=>{});await c.wait('welcome');return c;}
async function run(){
  const reservation=require('node:net').createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  const store=new AccountStore(directory);
  const issued=(await store.importStudents([{className:'验收班',name:'甲同学',studentNo:'001'},{className:'验收班',name:'乙同学',studentNo:'002'}])).created;
  store.mutate(issued[0].id,data=>{data.farm.coins=2000;data.farm.plots[0]={seed:'carrot',cropId:'ripe-test',plantedAt:Date.now()-4*86400000,readyAt:Date.now()-86400000,growthDays:3,watered:0,stolen:0};});
  store.close();
  child=spawn(process.execPath,[path.join(__dirname,'../server.js')],{env:{...process.env,PORT:String(port),DATA_DIR:directory,ADMIN_PASSWORD:'classroom-test'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  child.stderr.on('data',data=>{stderr+=data;});
  await until(async()=>{try{return (await fetch('http://127.0.0.1:'+port)).ok;}catch{return false;}},'server startup');
  const teacher=await connect(true),a=await connect(),b=await connect();
  teacher.send({type:'admin_auth',password:'classroom-test'});await teacher.wait('admin_ok');
  for(const [client,user]of [[a,issued[0]],[b,issued[1]]]){client.send({type:'account_login',className:'验收班',username:user.studentNo,password:user.password});await client.wait('account_ok',m=>m.user.mustChange);}
  for(const [client,user,newPassword]of [[a,issued[0],'cup-pass-a'],[b,issued[1],'cup-pass-b']]){
    client.send({type:'account_password',oldPassword:'chunlei',newPassword});
    await client.wait('account_ok',m=>m.user.id===user.id&&!m.user.mustChange);
  }

  teacher.send({type:'admin_account_rename',userId:issued[0].id,name:'新姓名'});
  assert.equal((await a.wait('account_renamed')).user.name,'新姓名');
  teacher.send({type:'admin_classroom_update',section:'games',config:{classGrades:{验收班:[2]},shop:[{id:'a',title:'钢笔',stock:1,cost:2,enabled:true,description:'礼品',image:'data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'../public/assets/art/coin.png')).toString('base64')}]}});
  await teacher.wait('admin_classroom_saved',m=>m.config.shop[0]?.image&&m.config.classGrades.验收班[0]===2);
  teacher.send({type:'admin_cup_create',title:'校园杯',game:'race',laps:1,textKind:'zh',className:'验收班',prizes:[55,12]});
  const {cup}=await a.wait('cup_announce');await b.wait('cup_announce');
  const guest=await connect();guest.send({type:'account_guest'});await guest.wait('guest_ok');
  guest.send({type:'join_room',roomId:cup.id});await guest.wait('cup_error');
  for(const u of [a,b]){u.send({type:'join_room',roomId:cup.id});await u.wait('room',m=>m.room.cup?.id===cup.id);}
  a.send({type:'start'});await a.wait('toast',m=>m.msg.includes('教师'));
  teacher.send({type:'admin_cup_start',roomId:cup.id});
  const start=await a.wait('race_start');await b.wait('race_start');
  const valid=require('../public/learning-content.js').words('zh',{grade:2});
  assert(start.text.split(' ').every(w=>valid.includes(w)));
  assert.equal(start.laps,1);
  await pause(5100);
  a.send({type:'progress',pos:35,errors:0});
  await pause(250);
  b.send({type:'progress',pos:35,errors:0});
  const rolling=await a.wait('race_board',m=>m.own.pos===35&&m.own.progress>0);
  assert(!rolling.own.finished&&rolling.own.gear===9);
  const ended=await a.wait('cup_result');
  assert.deepEqual(ended.cup.results.map(r=>r.points),[55,12]);assert.equal(ended.cup.results[0].name,'新姓名');
  for(const [u,points] of [[a,55],[b,12]])assert((await u.wait('account_progress',m=>m.progress.pointLedger.some(e=>e.amount===points))).progress.points.balance>=points);
  teacher.send({type:'admin_cup_start',roomId:cup.id});await teacher.wait('cup_error');
  teacher.send({type:'admin_account_reset',userId:issued[0].id});
  const reset=(await teacher.wait('admin_credentials')).created[0];
  assert.equal(reset.password,'chunlei');await a.wait('account_out');
  a.messages=[];a.send({type:'account_login',className:'验收班',username:'001',password:reset.password});
  assert.equal((await a.wait('account_ok')).user.name,'新姓名');
  console.log('PASS cup invitation, teacher start, ranking & rewards, grades, image, rename, reset and login');
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{for(const c of connections)c.ws.terminate();if(child)child.kill();await pause(250);fs.rmSync(directory,{recursive:true,force:true});});



