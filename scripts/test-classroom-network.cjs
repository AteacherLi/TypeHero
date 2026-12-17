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
async function until(fn,label){const end=Date.now()+15000;while(Date.now()<end){const result=await fn();if(result)return result;await pause(25);}throw Error('Timed out: '+label+' '+stderr);}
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
  a.messages=[];a.send({type:'account_guest'});await a.wait('guest_error',m=>m.msg.includes('修改密码'));assert.equal(a.messages.some(m=>m.type==='guest_ok'),false);
  a.send({type:'get_text',game:'moba',kind:'en'});await a.wait('account_password_required');
  a.send({type:'account_password',oldPassword:'chunlei',newPassword:'classroom-pass-a'});await a.wait('account_ok',m=>!m.user.mustChange);
  b.send({type:'account_password',oldPassword:'chunlei',newPassword:'classroom-pass-b'});await b.wait('account_ok',m=>!m.user.mustChange);
  a.send({type:'score_start',gameType:'defense',sessionId:'runner-test'});await pause(1700);
  a.send({type:'score_progress',sessionId:'runner-test',position:5});
  a.send({type:'report_result',resultType:'defense',sessionId:'runner-test',eventId:'runner-test',mode:'zh',chars:5,distance:6,acc:100,coins:2,bestCombo:1});
  await a.wait('account_data',m=>m.save.records.some(row=>row.distance===6&&row.mode==='zh'));
  b.send({type:'runner_leaderboard',mode:'zh'});const board=await b.wait('runner_leaderboard',m=>m.mode==='zh');
  assert.equal(board.scope,'班级榜');assert.equal(board.rows[0].name,'甲同学');assert.equal(board.rows[0].distance,6);assert.equal(board.rows[0].me,false);
  a.send({type:'runner_leaderboard',mode:'en'});assert.equal((await a.wait('runner_leaderboard',m=>m.mode==='en')).rows.length,0);
  console.log('PASS recorded runner distance, class ranking and separate language boards');
  teacher.send({type:'admin_classroom_update',config:{runnerExchange:{coinCost:1,points:2}}});
  await teacher.wait('admin_classroom_saved',m=>m.config.runnerExchange?.coinCost===1);
  a.send({type:'account_runner_exchange'});
  const runnerExchange=await a.wait('account_data',m=>m.exchangeSource==='runner');
  assert.equal(runnerExchange.save.runnerCoins,0);assert.equal(runnerExchange.save.points.balance,2);
  console.log('PASS runner pickup earnings can be exchanged through authenticated server flow');
  teacher.send({type:'admin_classroom_update',section:'games',config:{farm:{dayMs:0}}});assert.equal((await teacher.wait('admin_account_error')).section,'games');
  teacher.send({type:'admin_classroom_update',section:'games',config:{battleMinutes:12,graphicsQuality:'lite',games:{race:false},farm:{dayMs:86400000,wateringCanPrice:10},shop:[{id:'sticker',title:'贴纸',description:'课堂兑换',cost:10,stock:2,enabled:true}]}});
  assert.equal((await teacher.wait('admin_classroom_saved',m=>m.config.games.race===false&&m.config.battleMinutes===12&&m.config.graphicsQuality==='lite')).section,'games');
  a.send({type:'get_text',game:'race',kind:'en'});await a.wait('game_locked');
  teacher.send({type:'admin_classroom_update',config:{rewards:{tutorial:20}}});await teacher.wait('admin_classroom_saved',m=>m.config.games.race===false&&m.config.shop.length===1);
  a.messages=[];a.send({type:'get_text',game:'race',kind:'en'});await a.wait('game_locked');
  a.send({type:'get_text',game:'moba',kind:'en'});await a.wait('text');
  console.log('PASS invalid teacher configuration cannot crash server; game locks survive subsequent configuration changes');
  a.send({type:'farm_neighbors'});const neighbors=await a.wait('farm_neighbors');assert.equal(neighbors.students[0].id,issued[1].id);
  b.send({type:'farm_visit',targetId:issued[0].id});const visit=await b.wait('farm_visit');assert.equal(visit.owner.name,'甲同学');assert(visit.farm.plots[0].ripe);
  b.send({type:'farm_steal',targetId:issued[0].id,index:0});const stolen=await b.wait('farm_update',m=>m.amount);assert.equal(stolen.amount,1);assert.equal(stolen.target.plots[0].ripe,true);
  assert.equal(stolen.save.farm.inventory.carrot,1);b.send({type:'farm_sell',seed:'carrot',quantity:1});const sold=await b.wait('farm_update',m=>m.sold);assert.equal(sold.save.farm.inventory.carrot,0);b.send({type:'farm_bank',action:'deposit',amount:1});assert.equal((await b.wait('farm_update',m=>m.banked)).save.farm.bank.savings,1);b.send({type:'farm_bank',action:'withdraw',amount:1});assert.equal((await b.wait('farm_update',m=>m.banked&&m.save?.farm.bank.savings===0)).save.farm.bank.savings,0);
  a.send({type:'farm_buy',item:'land',index:1});await a.wait('farm_update',m=>m.save?.farm.landCount===2);
  a.send({type:'farm_task',index:1,seed:'carrot'});const task=(await a.wait('farm_update',m=>m.task)).task;a.send({type:'farm_complete',token:task.token,answer:task.text});await a.wait('farm_update',m=>m.save?.farm.plots[1]);
  a.send({type:'farm_buy',item:'fertilizer'});await a.wait('farm_update',m=>m.save?.farm.fertilizer===1);a.send({type:'farm_fertilize',index:1});assert((await a.wait('farm_update',m=>m.save?.farm.plots[1]?.fertilized)).save.farm.plots[1].fertilized);a.send({type:'farm_buy',item:'wateringCanUpgrade'});await a.wait('farm_update',m=>m.save?.farm.wateringCanTier===1);a.send({type:'farm_buy',item:'wateringCan'});await a.wait('farm_update',m=>m.save?.farm.wateringCans===10);
  a.send({type:'farm_water',index:1});await a.wait('farm_update',m=>m.save?.farm.wateringCans===9&&m.save.farm.plots[1].watered===1);
  a.send({type:'farm_water',index:1});await a.wait('account_error',m=>m.msg.includes('土地还湿润'));assert.equal(a.messages.some(m=>m.type==='farm_update'&&m.save?.farm.wateringCans===8),false);
  console.log('PASS farm visits, crop theft and market sale, bank, fertilizer, land purchase and upgraded watering use the student account');
  teacher.send({type:'admin_competition_reward',className:'验收班',eventId:'test-contest',rows:'001,1\n002,2'});await teacher.wait('admin_rewarded');
  const points=await a.wait('account_progress');assert.equal(points.progress.points.balance,44);
  teacher.send({type:'admin_competition_reward',className:'验收班',eventId:'test-contest',rows:'001,1\n002,2'});await pause(150);
  a.messages=[];a.send({type:'account_save'});assert.equal((await a.wait('account_data')).save.points.balance,44);
  a.send({type:'account_redeem',itemId:'sticker',requestId:'sticker-request'});const order=await a.wait('account_order');assert.equal(order.progress.points.balance,34);
  teacher.send({type:'admin_redemptions_list'});assert.equal((await teacher.wait('admin_redemptions',m=>m.orders.length===1)).orders[0].userId,issued[0].id);
  teacher.send({type:'admin_redemption_update',orderId:order.order.orderId,status:'rejected',note:'测试退款'});await teacher.wait('admin_redemptions',m=>!m.orders.length);
  a.messages=[];a.send({type:'account_save'});assert.equal((await a.wait('account_data')).save.points.balance,44);
  console.log('PASS teacher competition rewards are idempotent; points redeem into teacher orders and refunds restore points');
  a.send({type:'create_room',game:'siege',name:'人机验收',maxPlayers:1000});const room=await a.wait('room');assert.equal(room.room.max,1000);
  a.send({type:'add_bot'});await a.wait('room',m=>m.room.players.some(p=>p.bot));a.send({type:'start'});const start=await a.wait('siege_start');assert.equal(start.durationMs,12*60000);assert.equal(start.state.durationMs,12*60000);assert.equal(start.state.counts.blue+start.state.counts.red,2);
  await a.wait('room',m=>m.room.status==='racing');await a.wait('siege_state',m=>m.state.totals.red+m.state.totals.blue>0);assert.equal(start.map.players,2);
  const late=await connect();late.send({type:'account_guest'});await late.wait('guest_ok');late.send({type:'join_room',roomId:room.room.id});await late.wait('toast',m=>m.msg.includes('比赛已开始'));
  console.log('PASS a single student can add an AI opponent; tower maps match their starting roster, and mid-match joins are refused');
  teacher.send({type:'admin_classroom_update',config:{games:{moba:false}}});await teacher.wait('admin_classroom_saved',m=>m.config.games.moba===false);
  a.messages=[];a.send({type:'siege_skill',key:'q'});await a.wait('game_locked',m=>m.game==='moba');
  a.messages=[];a.send({type:'siege_input',challengeId:start.challengeId,seq:start.seq,text:start.text.slice(0,1),errors:0});await a.wait('game_locked',m=>m.game==='moba');
  console.log('PASS a teacher can revoke active tower input and skill access at the server');
  assert.equal(JSON.parse(fs.readFileSync(path.join(directory,'classroom-settings.json'),'utf8')).games.race,false);
  console.log('ALL CLASSROOM NETWORK CHECKS PASSED');
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{for(const c of connections)c.ws.terminate();if(child)child.kill();await pause(250);fs.rmSync(directory,{recursive:true,force:true});});






