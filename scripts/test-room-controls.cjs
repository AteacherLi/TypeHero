/* Run with node scripts/test-room-controls.cjs. Isolated data, real WebSocket connections, no browser. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const WebSocket = require('ws');
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
const directory = fs.mkdtempSync(path.join(os.tmpdir(),'arena-room-controls-'));
const clients = [];
let child, port, output = '';
async function until(check,label) {
  const end = Date.now()+35000;
  while (Date.now()<end && child.exitCode === null) {
    const value = check(); if (value) return value;
    await pause(15);
  }
  throw Error('Timeout: '+label+'\n'+output);
}
async function connect(teacherSocket=false) {
  const ws = new WebSocket('ws://127.0.0.1:'+(teacherSocket===true?require('../lib/teacher-port.cjs').teacherPort(port):port));
  const messages = [];
  const client = {
    ws, messages,
    get room() { return messages.findLast(m=>m.type==='room')?.room; },
    send(type,fields={}) { ws.send(JSON.stringify({type,...fields})); },
    // Only accept replies that arrived after this command, not an old room or toast.
    ask(type,fields={},reply='room',predicate=()=>true) {
      const offset = messages.length;
      this.send(type,fields);
      return until(()=>messages.slice(offset).find(m=>m.type===reply && predicate(m)),type+' -> '+reply);
    },
    async reject(type,fields,pattern) { assert.match((await this.ask(type,fields,'toast')).msg,pattern); },
    state(test,label) { return until(()=>this.room && test(this.room) && this.room,label); }
  };
  clients.push(client);
  ws.on('message',raw=>messages.push(JSON.parse(raw)));
  ws.on('error',err=>{output += err.message;});
  client.id = (await until(()=>messages.find(m=>m.type==='welcome'),'welcome')).id;
  return client;
}
async function run() {
  const probe = net.createServer(); probe.listen(0,'127.0.0.1'); await once(probe,'listening');
  port = probe.address().port; probe.close(); await once(probe,'close');
  child = spawn(process.execPath,[path.join(__dirname,'../server.js')], {windowsHide:true,stdio:['ignore','pipe','pipe'],
    env:{...process.env,PORT:String(port),DATA_DIR:directory,ADMIN_PASSWORD:'room-test'}});
  for (const stream of [child.stdout,child.stderr]) stream.on('data',s=>{output+=s;});
  await until(()=>output.includes('localhost:'+port),'server start');
  const [a,b,c,d,teacher] = await Promise.all([connect(),connect(),connect(),connect(),connect(true)]);
  await teacher.ask('admin_auth',{password:'room-test'},'admin_ok');
  for (const game of ['farm','defense','runner','moba','']) await a.reject('create_room',{game},/仅支持/);
  await a.reject('create_room',{maxPlayers:2.5},/无效/);
  const {room:r} = await a.ask('create_room',{game:'siege',maxPlayers:8,withBots:false});
  const roomId = r.id;
  await a.reject('join_room',{roomId},/已在/);
  await b.ask('join_room',{roomId}); await c.ask('join_room',{roomId});
  await a.state(r=>r.count===3,'three members');
  for (const type of ['lock_room','kick_player','transfer_host','start','restart_room','add_bot','remove_bot','set_auto_bots','set_ready_rule','balance_teams']) {
    await b.reject(type,{locked:true,playerId:a.id,withBots:true,requireReady:false},/仅房主/);
  }
  await a.reject('lock_room',{locked:'false'},/无效/);
  await a.reject('kick_player',{playerId:a.id},/另一位/);
  await a.reject('set_ready_rule',{requireReady:false},/32/);
  await a.reject('ready',{ready:1},/无效/);
  await a.reject('ready',{ready:true,playerId:b.id},/无效/);
  await a.reject('set_team',{team:'red',playerId:b.id},/自己/);
  await a.reject('set_team',{team:'other'},/自己/);
  await a.reject('transfer_host',{playerId:d.id},/在线/);
  await a.reject('lock_room',{roomId:'other',locked:true},/变更/);
  await a.ask('lock_room',{locked:true});
  assert((await d.ask('get_lobby',{},'lobby_state')).rooms.find(x=>x.id===roomId).locked);
  await d.reject('join_room',{roomId},/锁定/);
  await a.ask('transfer_host',{playerId:b.id}); await b.state(r=>r.hostId===b.id,'transferred');
  await a.reject('start',{},/仅房主/);
  await b.ask('kick_player',{playerId:c.id});
  await until(()=>c.messages.some(m=>m.type==='room_kicked' && m.roomId===roomId),'kicked');
  await c.reject('room_players',{roomId},/变更/);
  await c.reject('join_room',{roomId},/锁定/);
  console.log('PASS single-player exclusions, strict inputs, host transfer, removal, lock and role enforcement');

  await b.ask('ready',{ready:true});
  await b.ask('set_team',{team:'blue'});
  assert.equal(b.room.self.ready,false); assert.equal(b.room.counts.blue,2);
  await b.reject('start',{},/两边/);
  await b.ask('add_bot',{team:'blue'});
  const bot = b.room.players.find(p=>p.bot);
  await b.reject('transfer_host',{playerId:bot.id},/在线/);
  await b.reject('remove_bot',{playerId:a.id},/AI/);
  await b.ask('balance_teams');
  assert.equal(b.room.players.find(p=>p.bot).team,'red');
  await b.ask('remove_bot',{playerId:bot.id});
  await b.ask('balance_teams');
  assert.equal(b.room.self.team,'blue');
  await a.state(r=>r.self.team==='red','balance moved non-host');
  await b.reject('start',{},/未准备/);
  await a.ask('ready',{ready:true}); await b.ask('ready',{ready:true},'room',m=>m.room.counts.ready===2);
  const intro = await b.ask('start',{},'siege_start');
  assert.equal(intro.team,'blue'); assert.deepEqual(intro.state.counts,{blue:1,red:1});
  assert.equal((await until(()=>a.messages.find(m=>m.type==='siege_start'),'opponent start')).team,'red');
  await b.reject('set_team',{team:'red'},/等待/); await b.reject('add_bot',{},/等待/);
  await a.reject('restart_room',{},/仅房主/);
  await b.ask('restart_room',{roomId,round:1},'room_reset');
  await a.state(r=>r.status==='waiting' && r.round===1,'cancel countdown');
  assert.equal(a.room.counts.ready,0); assert(a.room.locked && a.room.hostId===b.id);
  await b.reject('start',{round:0},/变更/);
  await b.ask('set_auto_bots',{withBots:true}); await a.ask('set_team',{team:'blue'});
  await a.ask('ready',{ready:true}); await b.ask('ready',{ready:true},'room',m=>m.room.counts.ready===2);
  assert.equal(b.room.autoBots,2);
  const next = await b.ask('start',{},'siege_start');
  assert.notEqual(next.challengeId,intro.challengeId); assert.deepEqual(next.state.counts,{blue:2,red:2});
  await b.state(r=>r.round===2 && r.status==='racing','active siege');
  await b.ask('restart_room',{round:2},'room_reset');
  await b.state(r=>r.status==='waiting','reset siege');
  assert.equal(b.room.count,2); assert.equal(b.room.counts.bots,0); assert.equal(b.room.counts.ready,0);
  assert(!a.messages.some(m=>m.type==='siege_end'));
  console.log('PASS siege team choices reach actual match, balancing, bot fill, readiness, countdown and live restart');

  const race = (await a.ask('create_room',{game:'race',laps:1,maxPlayers:4,withBots:false})).room;
  await b.ask('join_room',{roomId:race.id},'room',m=>m.room.id===race.id);
  await a.state(r=>r.count===2,'race join');
  await a.reject('set_team',{team:'red'},/推塔/);
  await a.reject('add_bot',{team:'red'},/无效/);
  await a.ask('transfer_host',{playerId:b.id}); await b.state(r=>r.hostId===b.id,'race host');
  await b.ask('lock_room',{locked:true}); await b.reject('start',{},/未准备/);
  await a.ask('ready',{ready:true}); await b.ask('ready',{ready:true},'room',m=>m.room.counts.ready===2);
  const start = await b.ask('start',{},'race_start');
  await b.state(r=>r.status==='racing','race live');
  await d.reject('join_room',{roomId:race.id},/锁定/);
  a.send('progress',{pos:start.text.length,round:0});
  const board = await a.ask('progress',{pos:1,round:1},'race_board',m=>m.own.pos===1);
  assert(!board.own.finished);
  assert.equal(start.laps,1); await pause(1800);
  for (const player of [a,b]) player.send('progress',{pos:35,round:1});
  await b.state(r=>r.status==='finished','race result');
  await b.ask('restart_room',{round:1},'room_reset');
  await b.state(r=>r.status==='waiting','immediate replay');
  assert.equal(b.room.hostId,b.id); assert(b.room.locked); assert(b.room.players.every(p=>!p.ready && !p.finished && !p.pos));
  await b.ask('add_bot'); await a.ask('ready',{ready:true}); await b.ask('ready',{ready:true},'room',m=>m.room.counts.ready===2);
  await b.ask('start',{},'race_start');
  await b.state(r=>r.status==='racing' && r.round===2,'race replay');
  await pause(2200); assert.equal(b.room.status,'racing','old result timer must not reset replay');
  await b.ask('restart_room',{round:2},'room_reset'); await b.state(r=>r.status==='waiting','race restart');
  assert.equal(b.room.counts.bots,1); assert(b.room.players.find(p=>p.bot).ready);
  b.ws.close(); await a.state(r=>r.hostId===a.id,'owner disconnect');
  console.log('PASS racing lock even in progress, stale round, replay cleanup, manual bots and host succession');

  const big = (await a.ask('create_room',{game:'siege',maxPlayers:1000})).room;
  const others = await Promise.all(Array.from({length:46},connect));
  for (const peer of others) peer.send('join_room',{roomId:big.id});
  await a.state(r=>r.count===47,'large room'); assert(a.room.players.length<=12); assert(!a.room.requireReady);
  const page = await a.ask('room_players',{page:1,pageSize:24},'room_players');
  assert.equal(page.total,47); assert.equal(page.players.length,23); assert.equal(page.pages,2);
  const target = others.find(c=>c.id===page.players.at(-1).id);
  assert(!a.room.players.some(p=>p.id===target.id));
  const found = await a.ask('room_players',{query:target.id,pageSize:9999},'room_players');
  assert.equal(found.pageSize,50); assert.equal(found.players[0].id,target.id);
  assert(!('ws' in found.players[0] || 'accountId' in found.players[0]));
  await a.reject('room_players',{page:-1},/参数/);
  await a.ask('set_ready_rule',{requireReady:true}); await a.reject('start',{},/未准备/);
  await a.ask('transfer_host',{playerId:target.id}); await target.state(r=>r.hostId===target.id,'off-page host');
  await target.ask('kick_player',{playerId:a.id});
  await until(()=>a.messages.some(m=>m.type==='room_kicked' && m.roomId===big.id),'off-page kick');
  await target.ask('set_ready_rule',{requireReady:false});
  await target.ask('start',{},'siege_start');
  await teacher.ask('admin_close_room',{roomId:big.id},'admin_data',m=>!m.rooms.some(r=>r.id===big.id));
  await until(()=>target.messages.some(m=>m.type==='room_closed'),'teacher close');
  console.log('PASS bounded pages and search, large-room start rule, off-page host management, teacher close');
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
  for (const c of clients) c.ws.terminate();
  if (child && child.exitCode===null) { const stopped=once(child,'exit'); child.kill(); await stopped; }
  const target=path.resolve(directory);
  if (path.dirname(target)!==path.resolve(os.tmpdir()) || !path.basename(target).startsWith('arena-room-controls-')) throw Error('Unexpected test directory');
  fs.rmSync(target,{recursive:true,force:true});
});
