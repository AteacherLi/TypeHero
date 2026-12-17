'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process'),WebSocket=require('ws');
const {AccountStore}=require('../lib/accounts.cjs');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'typehero-arcade-net-'));
let child,port,stderr='',teacherPort;
const clients=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,timeout=12000){const end=Date.now()+timeout;while(Date.now()<end){const x=await fn();if(x)return x;await sleep(20);}throw Error('Timed out '+label+' '+stderr);}
async function connect(teacher=false){const ws=new WebSocket('ws://127.0.0.1:'+(teacher?teacherPort:port)),c={ws,msgs:[],send:m=>ws.send(JSON.stringify(m)),wait:(type,p=()=>true)=>until(()=>c.msgs.findLast(x=>x.type===type&&p(x)),type)};clients.push(c);ws.on('message',raw=>c.msgs.push(JSON.parse(raw)));ws.on('error',()=>{});await c.wait('welcome');return c;}
async function run(){
 const net=require('node:net'),reservation=net.createServer();await new Promise(r=>reservation.listen(0,'127.0.0.1',r));port=reservation.address().port;await new Promise(r=>reservation.close(r));teacherPort=require('../lib/teacher-port.cjs').teacherPort(port);
 const store=new AccountStore(directory);const rows=await store.importStudents([{className:'网吧测试班',name:'作者同学',studentNo:'001'},{className:'网吧测试班',name:'普通同学',studentNo:'002'}]);const [author,pupil]=rows.created;
 await store.changePassword(author.id,'chunlei','author-password');await store.changePassword(pupil.id,'chunlei','pupil-password');store.close();
 child=spawn(process.execPath,[path.join(__dirname,'../server.js')],{env:{...process.env,PORT:String(port),DATA_DIR:directory,ADMIN_PASSWORD:'arcade-admin',TYPEHERO_LOOPBACK:'1'},windowsHide:true,stdio:['ignore','pipe','pipe']});child.stderr.on('data',d=>stderr+=d);
 await until(async()=>{try{return(await fetch('http://127.0.0.1:'+port)).ok}catch{return false}},'server ready');
 const teacher=await connect(true),student=await connect(),other=await connect();
 teacher.send({type:'admin_auth',password:'arcade-admin'});await teacher.wait('admin_ok');teacher.send({type:'admin_arcade_catalog'});const builtins=await teacher.wait('admin_arcade_list');assert.equal(builtins.games.length,8);assert(builtins.games.every(g=>g.coverUrl));
 student.send({type:'account_login',className:'网吧测试班',username:'001',password:'author-password'});await student.wait('account_ok',m=>!m.user.mustChange);
 other.send({type:'account_login',className:'网吧测试班',username:'002',password:'pupil-password'});await other.wait('account_ok',m=>!m.user.mustChange);
 const uploadId='test-arcade-upload',html=Buffer.from('<!doctype html><h1 id="ok">Arcade isolated</h1><script>window.parent.postMessage("escape","*")</script>');
 teacher.send({type:'admin_arcade_upload_begin',uploadId,title:'测试游戏',author:'作者同学',description:'临时游戏文件副本',entry:'index.html',price:20,minutes:5,files:[{path:'index.html',size:html.length}]});await teacher.wait('admin_arcade_upload_ready',m=>m.uploadId===uploadId);
 teacher.send({type:'admin_arcade_upload_chunk',uploadId,path:'index.html',offset:0,data:html.toString('base64')});await teacher.wait('admin_arcade_upload_chunk_ok',m=>m.uploadId===uploadId&&m.nextOffset===html.length);teacher.send({type:'admin_arcade_upload_finish',uploadId});
 const uploaded=await teacher.wait('admin_arcade_list',m=>m.games.some(g=>g.title==='测试游戏')); // slug derives title; follow up catalog metadata
 const game=uploaded.games.find(g=>g.title==='测试游戏');assert(game);assert.equal(game.authorId,author.id);
 student.send({type:'arcade_catalog'});const authorView=await student.wait('arcade_catalog',m=>m.games.some(g=>g.id===game.id));assert.equal(authorView.games.find(g=>g.id===game.id).free,true);other.send({type:'arcade_catalog'});const pupilView=await other.wait('arcade_catalog',m=>m.games.some(g=>g.id===game.id));assert.equal(pupilView.games.find(g=>g.id===game.id).free,false);
 student.send({type:'arcade_start',gameId:game.id});const free=await student.wait('arcade_session_started');assert.equal(free.session.free,true);assert.equal(free.save.points.balance,0);
 const page=await fetch('http://127.0.0.1:'+port+free.session.start);assert.equal(page.status,200);assert.match(await page.text(),/Arcade isolated/);assert.match(page.headers.get('content-security-policy'),/sandbox allow-scripts/);assert.match(page.headers.get('content-security-policy'),/form-action 'none'/);assert.equal(page.headers.get('access-control-allow-origin'),null);
 student.send({type:'arcade_stop'});await student.wait('arcade_session_stopped');assert.equal((await fetch('http://127.0.0.1:'+port+free.session.start)).status,404);assert.equal((await fetch('http://127.0.0.1:'+port+'/arcade-library/catalog.json')).status,404,'library source and catalog are not exposed as static web assets');
 teacher.send({type:'admin_points_adjust',userId:pupil.id,amount:100,reason:'网吧试玩测试',eventId:'net-test-grant'});await teacher.wait('admin_points_adjusted',m=>m.userId===pupil.id);
 other.send({type:'arcade_start',gameId:game.id});const paid=await other.wait('arcade_session_started');assert.equal(paid.session.free,false);assert.equal(paid.save.points.balance,80);
 await student.wait('account_progress',m=>m.progress.points.balance===2);
 other.send({type:'arcade_renew',sessionId:paid.session.id,requestId:'test-renew-1'});const renewed=await other.wait('arcade_session_updated');assert.equal(renewed.save.points.balance,60);
 await student.wait('account_progress',m=>m.progress.points.balance===4);
 other.send({type:'arcade_renew',sessionId:paid.session.id,requestId:'test-renew-1'});
 await other.wait('account_error',m=>m.msg.includes('重复提交'));
 other.send({type:'arcade_stop'});await other.wait('arcade_session_stopped');
 teacher.send({type:'admin_points_adjust',userId:pupil.id,amount:-200,reason:'扣分测试',eventId:'net-test-deduct'});const debt=await teacher.wait('admin_points_adjusted',m=>m.userId===pupil.id&&m.amount===-200);assert.equal(debt.save.points.balance,-140);
 other.msgs=[];
 other.send({type:'arcade_start',gameId:game.id});
 const resumed=await other.wait('arcade_session_started');
 assert.equal(resumed.save.points.balance,-140);assert.equal(resumed.session.expires,renewed.session.expires);
 assert(!('dir' in renewed.session));assert(!('authorId' in free.game));
 other.send({type:'arcade_renew',sessionId:resumed.session.id});await other.wait('account_error',m=>m.msg.includes('积分不足'));
 other.send({type:'arcade_stop'});await other.wait('arcade_session_stopped');other.msgs=[];
 other.send({type:'arcade_start',gameId:'melon'});await other.wait('account_error',m=>m.msg.includes('积分不足'));
 teacher.send({type:'arcade_start',gameId:game.id});const teacherSession=await teacher.wait('arcade_session_started');assert.equal(teacherSession.session.free,true);teacher.send({type:'arcade_stop'});await teacher.wait('arcade_session_stopped');
 teacher.send({type:'admin_accounts_import',rows:[{name:'作者同学',className:'重名班',studentNo:'003'}]});
 await teacher.wait('admin_credentials');
 student.msgs=[];student.send({type:'arcade_catalog'});
 const bound=await student.wait('arcade_catalog');
 assert.equal(bound.games.find(g=>g.id===game.id).own,true);
 teacher.send({type:'admin_arcade_update',id:'melon',author:'作者同学',authorId:''});
 await teacher.wait('admin_arcade_saved',m=>m.id==='melon');
 student.msgs=[];student.send({type:'arcade_catalog'});
 const dup=await student.wait('arcade_catalog');
 assert.equal(dup.games.find(g=>g.id==='melon').free,false);
 teacher.send({type:'admin_points_adjust',userId:pupil.id,amount:300,reason:'待发测试',eventId:'pending-charge-funds'});
 await teacher.wait('admin_points_adjusted',m=>m.amount===300);
 other.msgs=[];other.send({type:'arcade_start',gameId:'melon'});
 const unresolved=await other.wait('arcade_session_started');
 const spent=160-unresolved.save.points.balance;assert(spent>0);
 teacher.send({type:'admin_arcade_catalog'});
 await teacher.wait('admin_arcade_list',m=>m.games.some(g=>g.id==='melon'&&g.pendingTenths===spent));
 teacher.send({type:'admin_arcade_update',id:'melon',authorId:author.id});
 await student.wait('account_progress',m=>m.progress.royaltyPaid===4+Math.floor(spent/10)&&m.progress.royaltyTenths===spent%10);
 console.log('PASS pending royalties released on teacher binding');
 console.log('PASS explicit binding survives duplicate names, unbound duplicates do not get free play');
 console.log('PASS built-in catalog, exact-author free play, teacher free preview, isolated time copy, server sandbox headers, paid start/renew, debt and balance enforcement');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{for(const c of clients)c.ws.terminate();if(child)child.kill();setTimeout(()=>fs.rmSync(directory,{recursive:true,force:true}),300);});







