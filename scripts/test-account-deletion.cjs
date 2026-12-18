// SPDX-FileCopyrightText: 2026 科学城春蕾学校 信息科技李老师
// SPDX-License-Identifier: Zlib
// Teacher-only deletion flows, isolated temporary database and WebSocket server.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const net=require('node:net');
const {spawn}=require('node:child_process');
const WebSocket=require('ws');
const {AccountStore}=require('../lib/accounts.cjs');
const {ClassroomStore}=require('../lib/classroom.cjs');

const root=fs.mkdtempSync(path.join(os.tmpdir(),'typehero-account-delete-'));
const connections=[];let child,stderr='',port;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,label,timeout=15000){const end=Date.now()+timeout;while(Date.now()<end&&(child?.exitCode===null||child?.exitCode===undefined)){const value=await check();if(value)return value;await pause(20);}throw Error('Timeout '+label+'\n'+stderr);}
async function connect(teacher=false){
  const target=teacher?require('../lib/teacher-port.cjs').teacherPort(port):port;
  const ws=new WebSocket('ws://127.0.0.1:'+target),c={ws,messages:[],send(message){ws.send(JSON.stringify(message));},wait(type,predicate=()=>true){return until(()=>c.messages.findLast(message=>message.type===type&&predicate(message)),type);}};
  connections.push(c);ws.on('message',raw=>c.messages.push(JSON.parse(raw)));ws.on('error',()=>{});await c.wait('welcome');return c;
}
async function freePort(){const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const value=server.address().port;await new Promise(resolve=>server.close(resolve));return value;}

async function run(){
  const classroom=new ClassroomStore(root);
  classroom.update({classYears:{'删除验收班':3,'另一个班':2},classGrades:{'删除验收班':[3],'另一个班':[2]},shop:[{id:'badge',title:'课堂贴纸',cost:1,stock:10,enabled:true,description:''}]});
  const accounts=new AccountStore(root,{config:()=>classroom.config});
  const {created}=await accounts.importStudents([
    {className:'删除验收班',name:'甲同学',studentNo:'001'},
    {className:'删除验收班',name:'乙同学',studentNo:'002'},
    {className:'另一个班',name:'丙同学',studentNo:'001'}
  ]);
  const [a,b,c]=created;
  const bundle=path.join(root,'bundle');fs.mkdirSync(path.join(bundle,'games','author-check'),{recursive:true});
  fs.writeFileSync(path.join(bundle,'catalog.json'),JSON.stringify([{id:'author-check',title:'作者保护测试',author:a.name,authorId:a.id,description:'临时集成测试作品',entry:'index.html',minutes:10,price:1,enabled:true,builtin:false}]));
  fs.writeFileSync(path.join(bundle,'games','author-check','index.html'),'<meta charset="utf-8"><title>test</title>');
  accounts.awardPoints(a.id,{amount:10,reason:'测试资金',eventId:'delete-test-funds'});
  const order=accounts.redeem(a.id,'badge','delete-test-pending-order');assert.equal(order.status,'pending');
  accounts.record(a.id,{eventId:'delete-result-a',type:'practice',lesson:1,chars:30,cpm:60,acc:90});
  accounts.record(b.id,{eventId:'delete-result-b',type:'practice',lesson:1,chars:30,cpm:60,acc:90});
  accounts.record(c.id,{eventId:'keep-result-c',type:'practice',lesson:1,chars:30,cpm:60,acc:90});
  for(const user of [a,b,c])accounts.mutate(user.id,save=>{save.farm.coins=2000;});
  accounts.close();
  fs.writeFileSync(path.join(root,'reports.json'),JSON.stringify([
    {name:a.name,className:a.className,studentId:a.studentNo,title:'删除验收成绩'},
    {name:b.name,className:b.className,studentId:b.studentNo,title:'删除验收成绩'},
    {name:c.name,className:c.className,studentId:c.studentNo,title:'保留成绩'}
  ]));
  port=await freePort();
  child=spawn(process.execPath,[path.join(__dirname,'../server.js')],{env:{...process.env,PORT:String(port),DATA_DIR:root,TYPEHERO_ARCADE_BUNDLE_DIR:bundle,ADMIN_PASSWORD:'deletion-test-only',TEACHER_HOST:'0.0.0.0'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',chunk=>{stderr+=chunk.toString();});child.stderr.on('data',chunk=>{stderr+=chunk.toString();});
  await until(async()=>{try{return (await fetch('http://127.0.0.1:'+port)).ok;}catch{return false;}},'student service startup');
  const teacherPort=require('../lib/teacher-port.cjs').teacherPort(port),teacherHttp=await until(async()=>{try{const response=await fetch('http://127.0.0.1:'+teacherPort+'/');return response.status===200?response:null;}catch{return null;}},'teacher service startup');
  assert.equal(teacherHttp.status,200);assert.equal(teacherHttp.headers.get('x-typing-arena-teacher-lan'),'1','LAN teacher listener advertises enabled mode');
  const lanAddress=stderr.match(/\[教师工作台局域网\]\s+(http:\/\/[^\s/]+\/)/)?.[1];assert(lanAddress,'server prints the teacher LAN URL');
  assert.equal((await fetch(lanAddress)).status,200,'the teacher web service accepts the advertised LAN address');
  const [teacher,studentA,studentB,studentC,outsider]=await Promise.all([connect(true),connect(),connect(),connect(),connect()]);
  teacher.send({type:'admin_auth',password:'deletion-test-only'});await teacher.wait('admin_ok');
  for(const [socket,user,suffix] of [[studentA,a,'a'],[studentB,b,'b'],[studentC,c,'c']]){
    socket.send({type:'account_login',className:user.className,username:user.studentNo,password:user.password});await socket.wait('account_ok',m=>m.user.mustChange);
    socket.send({type:'account_password',oldPassword:'chunlei',newPassword:'delete-test-pass-'+suffix});await socket.wait('account_ok',m=>!m.user.mustChange);
  }
  outsider.send({type:'admin_class_delete',className:'删除验收班'});await outsider.wait('account_error',m=>m.msg.includes('教师权限'));
  outsider.send({type:'admin_account_delete',userId:a.id});await outsider.wait('account_error',m=>m.msg.includes('教师权限'));
  teacher.send({type:'admin_account_delete',userId:a.id});await teacher.wait('admin_account_error',m=>m.section==='accounts'&&m.msg.includes('作者身份'));
  assert.equal(teacher.messages.some(message=>message.type==='admin_account_deleted'&&message.userId===a.id),false,'an author account stays intact while its game is listed');
  teacher.send({type:'admin_arcade_delete',gameId:'author-check'});await teacher.wait('admin_arcade_saved',m=>m.deleted===true);
  teacher.send({type:'admin_account_delete',userId:a.id});
  const deleted=await teacher.wait('admin_account_deleted',m=>m.userId===a.id);assert.equal(deleted.deleted.name,a.name);
  await studentA.wait('account_out',m=>m.msg.includes('删除'));
  await teacher.wait('admin_accounts',m=>!m.accounts.some(user=>user.id===a.id));
  let reportRows=JSON.parse(fs.readFileSync(path.join(root,'reports.json'),'utf8'));assert(!reportRows.some(row=>row.className===a.className&&row.studentId===a.studentNo),'deleted student report is removed');
  teacher.send({type:'admin_class_delete',className:'删除验收班'});
  const result=await teacher.wait('admin_class_deleted',m=>m.className==='删除验收班');assert.equal(result.deletedCount,1);assert.deepEqual(result.deletedAccountIds,[b.id]);
  await studentB.wait('account_out',m=>m.msg.includes('删除'));
  await teacher.wait('admin_accounts',m=>m.accounts.length===1&&m.accounts[0].id===c.id);
  reportRows=JSON.parse(fs.readFileSync(path.join(root,'reports.json'),'utf8'));assert(!reportRows.some(row=>row.className==='删除验收班'));assert(reportRows.some(row=>row.studentId===c.studentNo),'other class reports remain');
  const persistedConfig=JSON.parse(fs.readFileSync(path.join(root,'classroom-settings.json'),'utf8'));assert(!Object.hasOwn(persistedConfig.classYears||{},'删除验收班'),'deleted class year mapping is removed');
  for(const type of ['admin_account_delete','admin_class_delete']){
    teacher.send({type,...(type==='admin_account_delete'?{userId:a.id}:{className:'删除验收班'})});
    await teacher.wait('admin_account_error',m=>type==='admin_account_delete'?m.section==='accounts':m.section==='class');
  }
  console.log('PASS student deletion, class deletion, online eviction, profile/report/session cleanup, pending-order restock, class-setting cleanup and LAN bind');

  const verify=new AccountStore(root);assert.equal(verify.count,1);assert.equal(verify.load(c.id).records.length,1);
  assert.equal(verify.db.prepare('SELECT stock FROM inventory WHERE item_id=?').get('badge').stock,10,'deleted student pending redemption is returned to stock');
  assert.equal(verify.db.prepare('SELECT count(*) AS n FROM sessions WHERE user_id IN (?,?)').get(a.id,b.id).n,0);
  verify.close();
}

run().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
  for(const client of connections)client.ws.terminate();
  if(child&&child.exitCode===null){child.kill();await new Promise(resolve=>child.once('exit',resolve));}
  const resolved=path.resolve(root),tmp=path.resolve(os.tmpdir());
  if(path.dirname(resolved)!==tmp||!path.basename(resolved).startsWith('typehero-account-delete-'))throw Error('Refusing cleanup outside dedicated test temp folder');
  fs.rmSync(resolved,{recursive:true,force:true});
});
