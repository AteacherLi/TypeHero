/**
 * TypeHero 服务端
 * - HTTP 静态资源 + WebSocket 联机
 * - 架构：大厅（只广播在线数 + 房间摘要，1s 节流）+ 房间制比赛（每房独立频道，200ms 节流）
 *   该结构下，大厅 1000+ 人在线只产生极小的广播量；实际竞速按房间隔离，单进程可轻松承载千人联机。
 */
const http = require('http');
const LearningContent = require('./lib/learning-content.cjs');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');
const {AccountStore}=require('./lib/accounts.cjs');
const {SiegeMatch}=require('./lib/siege.cjs');
const {ClassroomStore,yearOf,gradeShop}=require('./lib/classroom.cjs');
const {ArcadeLibrary}=require('./lib/arcade.cjs');

const PORT = Number(process.env.PORT || 3210);
const TEACHER_PORT=require('./lib/teacher-port.cjs').teacherPort(PORT);
const TEACHER_HOST=require('./lib/classroom-network.cjs').teacherHost();
const TEACHER_DIR=path.join(__dirname,'teacher');
const DATA_DIR = require('./lib/user-data.cjs').resolveDataDir(__dirname);
console.log('[课堂数据]',DATA_DIR);
fs.mkdirSync(DATA_DIR, { recursive:true });
const classroom=new ClassroomStore(DATA_DIR);
const accounts=new AccountStore(DATA_DIR,{config:()=>classroom.config});
const guestAccounts=new AccountStore(DATA_DIR,{memory:true,config:()=>classroom.config});
const arcade=new ArcadeLibrary(path.join(DATA_DIR,'panda-cafe'),process.env.TYPEHERO_ARCADE_BUNDLE_DIR||path.join(__dirname,'arcade-library'));
const versionManager=new (require('./lib/app-update.cjs').UpdateManager)({root:__dirname,dataDir:DATA_DIR,currentVersion:require('./package.json').version,
  onChange:state=>{for(const c of adminClients)if(c.ws.readyState===1)c.ws.send(JSON.stringify({type:'admin_version_state',state}));},
  idle:()=>[...clients].every(c=>c.admin)&&[...rooms.values()].every(r=>r.status!=='racing'&&r.status!=='countdown'),shutdown:signal=>shutdown(signal)});
const studentImport=require('./public/student-import.js');
let provisioningAccounts=false;
const PUBLIC_DIR = path.join(__dirname, 'public');
const LOBBY_TICK = 1000;     // 大厅广播间隔 ms
const ROOM_TICK = 200;       // 房间进度广播间隔 ms
const Drive=require('./public/race-engine.js');
const COUNTDOWN_MS = 3000;
// 老师端：默认密码可用环境变量 ADMIN_PASSWORD 覆盖
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'teacherli';
const adminClients = new Set();
let battleEnabled = true;      // 对战模式总开关（老师实时控制）
const stats = { races: 0, finishes: 0 };
const DEFAULT_GAME_CONFIG={practice:true,race:true,moba:true,defense:true,farm:true};
let gameConfig=classroom.config.games;
const REPORTS_FILE = path.join(DATA_DIR, 'reports.json');
let reports = [];
try { const saved = JSON.parse(fs.readFileSync(REPORTS_FILE,'utf8')); if (Array.isArray(saved)) reports = saved.slice(0,1000); } catch {}
function makeReport(client,data) {
  return { at:Date.now(), name:client.name,className:client.account?.className||'', studentId:client.account?.studentNo || '', title:String(data.title || '打字练习').slice(0,50),
    cpm:Math.max(0,Math.min(20000,Math.round(Number(data.cpm) || 0))), acc:Math.max(0,Math.min(100,Math.round(Number(data.acc) || 0))),
    chars:Math.max(0,Math.min(10000,Math.round(Number(data.chars) || 0))), source:data.source === 'room' ? 'room' : 'practice', resultType:data.resultType || data.type || 'practice', mode:LearningContent.normalizeMode(data.mode), distance:Math.max(0,Math.round(Number(data.distance)||0)), coins:Math.max(0,Math.round(Number(data.coins)||0)), bestCombo:Math.max(0,Math.round(Number(data.bestCombo)||0)) };
}
function persistReports() {
  try { const temporary = REPORTS_FILE + '.tmp'; fs.writeFileSync(temporary,JSON.stringify(reports,null,2)); fs.renameSync(temporary,REPORTS_FILE); } catch (error) { console.error('[成绩] 保存失败:',error.message); }
}
function recordReport(client, data) {
  if(client.guest){guestAccounts.record(client.guestId,{...data,resultType:data.resultType||data.type});return;}
  if(client.account) { try { accounts.record(client.account.id,{...data,resultType:data.resultType||(data.source==='room'?'race':data.type),eventId:data.eventId||'report-'+require('node:crypto').randomUUID()}); } catch(error) { console.error('[个人成绩]',error.message); } }
  reports.unshift(makeReport(client,data)); reports = reports.slice(0,1000); persistReports();
}
function recordReportsBatch(entries) {
  const batch=[];
  for(const {client,data} of entries){
    if(client.guest){guestAccounts.record(client.guestId,{...data,resultType:data.resultType||data.type});continue;}
    if(client.account)try{accounts.record(client.account.id,{...data,resultType:data.resultType||(data.source==='room'?'race':data.type),eventId:data.eventId||'report-'+require('node:crypto').randomUUID()});}catch(error){console.error('[个人成绩]',error.message);}
    batch.push(makeReport(client,data));
  }
  if(batch.length){reports=[...batch.reverse(),...reports].slice(0,1000);persistReports();}
}

/* ---------------- 文本库 ---------------- */
const TEXTS = {
  cn: [
    '春天来了，公园里的花开得五彩缤纷，孩子们在草地上放风筝，笑声随风飘得很远。',
    '读书使人充实，讨论使人机智，笔记使人准确。不读书的人，思想就会停止。',
    '生活就像海洋，只有意志坚强的人，才能到达彼岸。坚持练习，你一定能成为打字高手。',
    '千里之行，始于足下。每天进步一点点，日积月累就是巨大的飞跃。',
    '山不在高，有仙则名。水不在深，有龙则灵。斯是陋室，惟吾德馨。',
  ],
  en: [
    'The quick brown fox jumps over the lazy dog while the sun sets behind the quiet hills.',
    'Practice makes perfect. Every keystroke you make today builds the speed of your tomorrow.',
    'A journey of a thousand miles begins with a single step, and every master was once a beginner.',
    'Success is not final, failure is not fatal: it is the courage to continue that counts.',
  ],
  code: [
    'const hello = (name) => { return `Hello, ${name}!`; }; console.log(hello("world"));',
    'for (let i = 0; i < 10; i++) { if (i % 2 === 0) continue; sum += arr[i] * 2; }',
    'function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }',
  ],
};
const pickText = (kind) => {
  const arr = TEXTS[kind] || TEXTS.cn;
  return arr[Math.floor(Math.random() * arr.length)];
};

/* ---------------- 工具 ---------------- */
let nextId = 1;
const genId = () => (nextId++).toString(36) + Math.random().toString(36).slice(2, 6);
const BOT_NAMES = ['疾风少年', '键盘侠', '指尖飞舞', '小钢炮', '闪电手', '夜色玫瑰', '码字机器', '职业选手', '木木', '多多', '泡泡', '星河'];

/* ---------------- 打字内容库（教师管理，默认人教版小学内容） ---------------- */
const CONTENT_FILE = path.join(DATA_DIR, 'content.json');
const KINDS = { cn: '语文', en: '英语', code: '代码' };
const DEFAULT_CONTENT = [
  { id: 'c1', kind: 'cn', text: '春天来了！我们看到了她，我们听到了她，我们闻到了她，我们触到了她。', enabled: true },
  { id: 'c2', kind: 'cn', text: '小草从地下探出头来，那是春天的眉毛吧？早开的野花一朵两朵，那是春天的眼睛吧？', enabled: true },
  { id: 'c3', kind: 'cn', text: '荷花已经开了不少了。荷叶挨挨挤挤的，像一个个碧绿的大圆盘。', enabled: true },
  { id: 'c4', kind: 'cn', text: '一身乌黑的羽毛，一对轻快有力的翅膀，加上剪刀似的尾巴，凑成了活泼可爱的小燕子。', enabled: true },
  { id: 'c5', kind: 'cn', text: '少年闰土手捏一柄钢叉，向一匹猹尽力地刺去。那猹却将身一扭，反从他的胯下逃走了。', enabled: true },
  { id: 'c6', kind: 'cn', text: '桂林山水甲天下。漓江的水真静啊，静得让你感觉不到它在流动。', enabled: true },
  { id: 'c7', kind: 'cn', text: '读书破万卷，下笔如有神。书是人类进步的阶梯。', enabled: true },
  { id: 'e1', kind: 'en', text: 'Hello! I am Mike. What is your name? My name is Sarah.', enabled: true },
  { id: 'e2', kind: 'en', text: 'Good morning, Miss Green. How are you today? I am fine, thank you.', enabled: true },
  { id: 'e3', kind: 'en', text: 'This is my friend, John. He is tall and strong. We are in the same class.', enabled: true },
  { id: 'e4', kind: 'en', text: 'I like apples and bananas. What fruit do you like best?', enabled: true },
  { id: 'e5', kind: 'en', text: 'My schoolbag is heavy. I have a Chinese book, an English book and a maths book.', enabled: true },
  { id: 'e6', kind: 'en', text: 'It is sunny today. Let us go to the park and play football together.', enabled: true },
  { id: 'e7', kind: 'en', text: 'Look at the picture. The boy is reading a book under the tree.', enabled: true },
  { id: 'd1', kind: 'code', text: 'const sum = (a, b) => a + b; console.log(sum(3, 5));', enabled: true },
  { id: 'd2', kind: 'code', text: 'for (let i = 0; i < 10; i++) { if (i % 2 === 0) continue; total += i; }', enabled: true },
];
let contentLib = null;
try {
  const saved = JSON.parse(fs.readFileSync(CONTENT_FILE, 'utf8'));
  if (Array.isArray(saved)) contentLib = saved;
} catch { /* 首次运行使用默认内容 */ }
if (!contentLib) { contentLib = JSON.parse(JSON.stringify(DEFAULT_CONTENT)); saveContent(); }
function saveContent() {
  try { fs.writeFileSync(CONTENT_FILE, JSON.stringify(contentLib, null, 2)); }
  catch (e) { console.error('[内容库] 保存失败:', e.message); }
}
function contentSummary() {
  return Object.entries(KINDS).map(([kind, label]) => ({
    kind, label, total: contentLib.filter(c => c.kind === kind).length,
    enabled: contentLib.filter(c => c.kind === kind && c.enabled).length,
  }));
}
function pickContent(kind,grades) {
  const mode = LearningContent.normalizeMode(kind);
  const teacherKind = mode === 'en' ? 'en' : 'cn';
  const custom = contentLib.filter(item => item.enabled && item.id.startsWith('u') && LearningContent.normalizeMode(item.kind) === mode && item.kind !== 'code');
  if (custom.length && (!grades||grades.length===6)) {
    const item = custom[Math.floor(Math.random() * custom.length)];
    const tokens = item.text.match(teacherKind === 'en' ? /[a-z]+(?:['-][a-z]+)*/gi : /[\u3400-\u9fff]+/g) || [];
    if (tokens.length) return tokens.join(' ');
  }
  return LearningContent.text(mode, { count: 22, grades });
}

function lanIP() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address;
    }
  }
  return '127.0.0.1';
}
function desktopDir() {
  const candidates = [path.join(os.homedir(), 'Desktop'), path.join(os.homedir(), 'OneDrive', 'Desktop')];
  for (const d of candidates) if (fs.existsSync(d)) return d;
  fs.mkdirSync(candidates[0], { recursive: true });
  return candidates[0];
}

/* ---------------- 房间 ---------------- */
const rooms = new Map(); // roomId -> room
const roomActions = new Set(['room_players','transfer_host','kick_player','lock_room','ready','start',
  'restart_room','set_ready_rule','set_team','balance_teams','set_auto_bots','add_bot','remove_bot']);

// Teacher-owned rooms share the regular match simulation. Only the server ranks and credits them.
accounts.db.exec('CREATE TABLE IF NOT EXISTS cup_results(id TEXT PRIMARY KEY, summary TEXT NOT NULL, at INTEGER NOT NULL)');
const cupHistory=accounts.db.prepare('SELECT summary FROM cup_results ORDER BY at DESC LIMIT 12').all().map(r=>JSON.parse(r.summary));
function sendClassCups(client){if(client.admin)return;for(const r of rooms.values())if(r.cup&&r.status==='waiting'&&(!r.cup.className||(client.account&&client.account.className===r.cup.className)))cupPublish(r,client);}
function cupView(room){
  return {...room.cup,laps:room.laps,id:room.id,game:room.game,textKind:room.textKind,status:room.status,count:room.players.size};
}
function cupPublish(room,only=null){
  const cup=cupView(room);
  const message=JSON.stringify({type:'cup_announce',cup});
  for(const c of only?[only]:clients)if(!c.admin&&c.ws.readyState===1&&(!cup.className||(c.account&&c.account.className===cup.className)))c.ws.send(message);
}
function cancelCup(room){
  broadcastRoom(room,{type:'room_closed',roomId:room.id,msg:'老师取消了杯赛'});
  for(const c of clients)if(c.room===room.id)c.room=null;
  destroyRoom(room);
}
function manageCup(client,m){
  if(!client.admin)throw Error('仅教师可以管理杯赛');
  if(m.type==='admin_cup_create'){
    const {title,game,textKind,prizes,className=''}=m;
    if(!['siege','race'].includes(game)||!['zh','en'].includes(textKind)||typeof title!=='string'||!title.trim()||title.length>30)throw Error('请检查杯赛项目和标题（最多 30 字）');
    if(!battleEnabled||!gameConfig[game==='race'?'race':'moba'])throw Error('请先开放此玩法和联机对战');
    if(!Array.isArray(prizes)||!prizes.length||prizes.length>1000||prizes.some(p=>!Number.isInteger(p)||p<0||p>10000))throw Error('请填写前 1–1000 名奖励，每名 0–10000 积分');
    if(typeof className!=='string'||className&&!accounts.classes().includes(className))throw Error('参赛班级不存在');
    const r=makeRoom({id:'teacher',name:'教师'},title.trim(),1000,false,textKind,0,game,m.laps);
    rooms.delete(r.id);r.id=require('node:crypto').randomUUID();rooms.set(r.id,r);
    r.cup={title:title.trim(),prizes,className};cupPublish(r);
  }else{
    const r=rooms.get(m.roomId);
    if(!r?.cup||r.status==='finished')throw Error('杯赛已结束或不存在');
    if(m.type==='admin_cup_cancel')cancelCup(r);
    else if(r.status!=='waiting')throw Error('本场已经开赛');
    else if(m.type==='admin_cup_announce')cupPublish(r);
    else if(m.type==='admin_cup_start'){
      if(!battleEnabled||!gameConfig[r.game==='race'?'race':'moba'])throw Error('请先开放此玩法和联机对战');
      if(r.players.size<2)throw Error('至少需要 2 名学生参赛');
      const grades=roomGrades(r);
      if(!grades.length)throw Error('参赛班级没有共同词库，请调整年级');
      r.grades=grades;r.round++;
      broadcastAll({type:'cup_closed',roomId:r.id});
      if(r.game==='siege'){balanceTeams(r);startSiege(r);}else startCountdown(r);
    }
  }
  broadcastAdmin();
}
function settleCup(room,results){
  const eligible=results.filter(r=>room.players.has(r.id)&&!r.bot&&(room.game==='race'?r.pos:r.chars)>0)
    .map(r=>({...r,accountId:room.players.get(r.id).accountId}));
  if(room.game==='siege')eligible.sort((a,b)=>b.score-a.score||b.chars-a.chars||b.acc-a.acc);
  const cup=accounts.settleCup(cupView(room),eligible);
  cupHistory.unshift(cup);cupHistory.length=Math.min(12,cupHistory.length);
  const winners=new Set(eligible.map(r=>r.accountId));
  const message=JSON.stringify({type:'cup_result',cup});
  for(const c of clients)if(!c.admin&&c.ws.readyState===1&&c.account&&(!cup.className||c.account.className===cup.className)){
    c.ws.send(message);
    if(winners.has(c.account.id))c.ws.send(JSON.stringify({type:'account_progress',progress:accounts.load(c.account.id)}));
  }
  for(const c of clients)if(c.room===room.id)c.room=null;
  destroyRoom(room);broadcastAdmin();
}
function gradesFor(className){
  const choice=classroom.config.classGrades?.[className];
  return Array.isArray(choice)?choice:[1,2,3,4,5,6];
}
function roomGrades(room){
  let grades=[1,2,3,4,5,6];
  for(const p of room.players.values())if(!p.bot)grades=grades.filter(g=>gradesFor(p.className).includes(g));
  return grades;
}
function makeRoom(host, name, maxPlayers, withBots, textKind, mapId, game, laps) {
  const room = {
    id: genId(),
    name: (name || host.name + '的房间').slice(0, 20),
    hostId: host.id,
    maxPlayers: Math.min(1000, Math.max(2, maxPlayers ?? 8)),
    withBots: !!withBots,
    locked: false, round: 0, requireReady: null,
    textKind: LearningContent.normalizeMode(textKind),
    game: game==='siege'?'siege':'race',
    mapId: Math.min(2, Math.max(0, mapId | 0)),
    status: 'waiting', // waiting | countdown | racing | finished
    players: new Map(), // cid -> player
    text: '',
    startAt: 0,
    countdownTimer: null,
    finishTimer: null,
    laps:Drive.laps(laps),
    raceBoardAt:0,fieldAt:0,
  };
  rooms.set(room.id, room);
  return room;
}

function roomSummary(room) {
  return { id: room.id, name: room.name, count: room.players.size, max: room.maxPlayers, status: room.status, locked: !!room.locked, map: room.mapId, laps:room.laps, game: room.game };
}
function playerCount() { return [...clients].filter(c => !c.admin).length; }
function broadcastAll(msg) {
  const data = JSON.stringify(msg);
  for (const c of clients) if (c.ws.readyState === 1) c.ws.send(data);
}
function classDirectory(){
  const classes=accounts.classes();
  return {classes,classYears:Object.fromEntries(classes.map(name=>[name,yearOf(classroom.config,name)]))};
}
function assertNoArcadeAuthorDeletion(userIds){
  const ids=userIds instanceof Set?userIds:new Set(userIds);
  const deleted=accounts.db.prepare(`SELECT id,name FROM students WHERE disabled=0 AND id IN (${[...ids].map(()=>'?').join(',')})`).all(...ids);
  const names=new Set(deleted.map(user=>String(user.name||'').toLowerCase()));
  const games=arcade.catalog().filter(game=>ids.has(game.authorId)||(!game.authorId&&names.has(String(game.author||'').trim().toLowerCase())));
  if(games.length)throw Error('账号绑定了网吧作品作者身份（'+games.map(game=>game.title).slice(0,3).join('、')+(games.length>3?'等':'')+'），请先在熊猫网吧转移作者账号后再删除');
}
function removeClassSettings(className){
  const classYears=Object.fromEntries(Object.entries(classroom.config.classYears||{}).filter(([name])=>name!==className));
  const classGrades=Object.fromEntries(Object.entries(classroom.config.classGrades||{}).filter(([name])=>name!==className));
  const updated=classroom.update({classYears,classGrades});gameConfig=updated.games;return updated;
}
function removeClassReports(className){
  const before=reports.length;reports=reports.filter(row=>row.className!==className);
  if(reports.length!==before)persistReports();
}
function removeStudentReports(users){
  const keys=new Set(users.map(user=>String(user.className||'')+'\u0000'+String(user.studentNo||'').toLowerCase()));
  const names=new Set(users.map(user=>String(user.className||'')+'\u0000'+String(user.name||'').toLowerCase()));
  const before=reports.length;reports=reports.filter(row=>{
    const student=String(row.className||'')+'\u0000'+String(row.studentId||'').toLowerCase();
    if(row.studentId)return !keys.has(student);
    return !names.has(String(row.className||'')+'\u0000'+String(row.name||'').toLowerCase());
  });
  if(reports.length!==before)persistReports();
}
function evictDeletedStudents(userIds){
  const ids=userIds instanceof Set?userIds:new Set(userIds);
  for(const peer of clients){
    if(!peer.account||!ids.has(peer.account.id))continue;
    // Erase the member from the active siege simulation as well as the room
    // roster, so a later match-end callback cannot recreate deleted reports.
    rooms.get(peer.room)?.siege?.members.delete(peer.id);
    if(peer.room)leaveRoom(peer);
    peer.arcadeStartId=null;closeArcadeSession(peer,'学生账号已被教师删除');
    peer.scoreSessions.clear();peer.account=null;peer.sessionToken=null;peer.guest=false;peer.guestId=null;
    if(peer.ws.readyState===1)peer.ws.send(JSON.stringify({type:'account_out',msg:'学生账号已被教师删除，请联系老师'}));
  }
  broadcastOnlineDevices();
}
function studentConfig(config,grade=0){
  return {...config,shop:gradeShop(config.shop,grade)};
}
function broadcastSettings(config=classroom.publicConfig()){
  const cache=new Map();
  for(const c of clients){
    if(c.ws.readyState!==1||c.admin)continue;
    const grade=yearOf(config,c.account?.className);
    if(!cache.has(grade))cache.set(grade,JSON.stringify({type:'classroom_config',config:studentConfig(config,grade)}));
    c.ws.send(cache.get(grade));
  }
}
function adminSnapshot() {
  return {
    cups:[...[...rooms.values()].filter(r=>r.cup).map(cupView),...cupHistory],type:'admin_data', online: playerCount(), battleEnabled, stats: { ...stats },versionUpdate:versionManager.snapshot(),
    content: contentSummary(), contentList: contentLib,
    dataDirectory:DATA_DIR,...classDirectory(),reports:reports.slice(0,100), accounts:accounts.list(), accountCount:accounts.count,gameConfig,classroomConfig:classroom.publicConfig(),orders:accounts.orders(null,{status:'pending'}),
    rooms: [...rooms.values()].map(r => ({
      id: r.id, name: r.name, status: r.status, locked:!!r.locked, map: r.mapId, game: r.game,
      count: r.players.size, max: r.maxPlayers, host: r.hostId,
      players: [...r.players.values()].map(p => p.name),
    })),
  };
}
function onlineStudentDevices(){
  const online=new Map();
  for(const client of clients){
    if(!client.account||client.ws.readyState!==1)continue;
    const key=client.account.id+'|'+(client.deviceId||'connection:'+client.id);
    let row=online.get(key);
    if(!row){
      row={accountId:client.account.id,username:client.account.username,name:client.account.name,className:client.account.className||'',studentNo:client.account.studentNo||client.account.username,deviceId:client.deviceId||'',address:client.address||'',userAgent:client.userAgent||'',onlineSince:client.authenticatedAt||Date.now(),connections:0};
      online.set(key,row);
    }
    row.connections++;
    row.onlineSince=Math.min(row.onlineSince,client.authenticatedAt||row.onlineSince);
  }
  return [...online.values()].sort((a,b)=>a.className.localeCompare(b.className,'zh-CN')||a.studentNo.localeCompare(b.studentNo,'zh-CN')||a.name.localeCompare(b.name,'zh-CN'));
}
function broadcastOnlineDevices(){
  const data=JSON.stringify({type:'admin_devices',devices:onlineStudentDevices(),serverNow:Date.now()});
  for(const client of adminClients)if(client.ws.readyState===1)client.ws.send(data);
}
function evictStudentDevice(userId,deviceId,message='老师已将此设备下线，请重新登录'){
  const removed=accounts.logoutDevice(userId,deviceId);
  let sockets=0;
  for(const peer of clients){
    if(peer.account?.id!==userId||peer.deviceId!==deviceId)continue;
    if(peer.room)leaveRoom(peer);peer.arcadeStartId=null;closeArcadeSession(peer,message);peer.scoreSessions.clear();peer.account=null;peer.sessionToken=null;peer.deviceId='';peer.authenticatedAt=0;peer.guest=false;peer.guestId=null;sockets++;
    if(peer.ws.readyState===1)peer.ws.send(JSON.stringify({type:'account_out',msg:message}));
  }
  return {removed,sockets};
}
function broadcastAdmin() {
  const data = JSON.stringify(adminSnapshot());
  for (const c of adminClients) if (c.ws.readyState === 1) c.ws.send(data);
}

function playerView(p) {
  return { id: p.id, name: p.name, bot: !!p.bot, ready: !!p.ready, pos: p.pos, errors: p.errors, finished: p.finished, cpm: p.cpm, acc: p.acc };
}
function roomPlayerView(p,compact=false) {
  const view={ id:p.id, name:p.name, bot:!!p.bot, ready:!!p.ready, team:p.team };
  if(!compact)Object.assign(view,{pos:p.pos,errors:p.errors,finished:p.finished,cpm:p.cpm,acc:p.acc});
  return view;
}

function broadcastRoom(room, msg, exceptWs) {
  const data = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.bot || !p.ws || p.ws === exceptWs || p.ws.readyState !== 1) continue;
    p.ws.send(data);
  }
}

// Keep broadcasts bounded: a shared preview and each recipient's own seat.
// Full pages are only sent to the member who requests them.
function roomCounts(room) {
  const counts = { humans:0, ready:0, bots:0, blue:0, red:0 };
  for (const p of room.players.values()) {
    if (p.bot) counts.bots++;
    else { counts.humans++; if (p.ready) counts.ready++; }
    if (p.team) counts[p.team]++;
  }
  return counts;
}
function smallerTeam(counts) { return counts.blue <= counts.red ? 'blue' : 'red'; }
function startRules(room, counts) {
  const {humans, ready, blue, red, bots} = counts;
  const requireReady = humans > 1 && (humans <= 32 || (room.requireReady ?? (room.game === 'race')));
  let autoBots = 0, blocked = '';
  if (room.game === 'siege') {
    const gap = Math.abs(blue - red);
    if (!blue || !red || gap > 1) {
      const space = room.maxPlayers - room.players.size;
      if (room.withBots && space >= Math.max(1, gap - 1)) autoBots = Math.min(gap, space);
      else blocked = !blue || !red ? '两边都要有队员，请选边或添加 AI' : '两队最多相差 1 人，请先平衡阵营';
    }
  } else if (room.withBots) {
    autoBots = Math.max(0, Math.min(3 - bots, room.maxPlayers - room.players.size));
  }
  if (!blocked && requireReady && ready !== humans) blocked = `还有 ${humans - ready} 位玩家未准备`;
  return { requireReady, autoBots, blocked };
}
function sendRoomState(room, immediate=false) {
  lobbyDirty = true;
  if (room.players.size > 40 && !immediate) {
    if (!room.pendingState) room.pendingState = setTimeout(() => sendRoomState(room,true), room.players.size > 500 ? 1200 : 450);
    return;
  }
  clearTimeout(room.pendingState); room.pendingState = null;
  const large = room.players.size > 32, shown = room.players.size > 500 ? 8 : large ? 12 : 32;
  const counts = roomCounts(room);
  const base = { ...roomSummary(room), ...(room.cup?{cup:cupView(room)}:{}), hostId:room.hostId, hostName:room.cup?'教师':room.players.get(room.hostId)?.name,
    round:room.round, textKind:room.textKind, large, counts, withBots:room.withBots, ...startRules(room,counts),
    players:[...room.players.values()].slice(0,shown).map(p => roomPlayerView(p,large)) };
  for (const p of room.players.values()) if (!p.bot && p.ws?.readyState === 1) {
    p.ws.send(JSON.stringify({ type:'room', room:{ ...base, self:roomPlayerView(p,large) } }));
  }
}
function sendRoomPlayers(room, client, {page=0, pageSize=24, query=''}) {
  if (!Number.isInteger(page) || page < 0 || !Number.isInteger(pageSize) || pageSize < 1 ||
      typeof query !== 'string' || query.length > 32) return roomError(client,'名单查询参数无效');
  pageSize = Math.min(pageSize, 50);
  const key = query.trim().toLowerCase();
  const rows = [...room.players.values()].filter(p => !key || p.name.toLowerCase().includes(key) || p.id.includes(key));
  const pages = Math.max(1, Math.ceil(rows.length/pageSize));
  page = Math.min(pages-1, page);
  client.ws.send(JSON.stringify({type:'room_players', roomId:room.id, round:room.round, page, pageSize, query,
    pages, total:rows.length, players:rows.slice(page*pageSize,(page+1)*pageSize).map(p => roomPlayerView(p,true)) }));
}
function enterRoom(room, client) {
  const p = { id:client.id, name:client.name,className:client.account?.className, accountId:client.account?.id || null, guest:!!client.guest,
    ws:client.ws, ready:!!room.cup, pos:0, errors:0, finished:false, cpm:0, acc:100 };
  if (room.game === 'siege') p.team = smallerTeam(roomCounts(room));
  room.players.set(p.id,p); client.room = room.id;
  client.ws.send(JSON.stringify({type:'joined', roomId:room.id}));
  if (room.status === 'racing') { Drive.reset(p,Date.now()); sendRaceStart(room,p); }
  sendRoomState(room);
}
function balanceTeams(room) {
  const counts = roomCounts(room), short = smallerTeam(counts);
  const moves = Math.floor(Math.abs(counts.blue - counts.red)/2);
  // Move bots first, then the most recent unready players. Never move more than necessary.
  const priority = p => p.bot ? 0 : p.id === room.hostId ? 3 : p.ready ? 2 : 1;
  const candidates = [...room.players.values()].reverse().filter(p => p.team !== short).sort((a,b) => priority(a)-priority(b));
  for (const p of candidates.slice(0,moves)) { p.team = short; p.ready = !!p.bot; }
}
function roomError(client, msg) { client.ws.send(JSON.stringify({type:'toast', msg})); }
function roomAction(room, client, msg) {
  const fail = text => roomError(client,text);
  const self = room?.players.get(client.id);
  if (!self || self.ws !== client.ws || (msg.roomId !== undefined && msg.roomId !== room.id) ||
      (msg.round !== undefined && msg.round !== room.round)) return fail('房间或局次已变更，请刷新');
  if (msg.type === 'room_players') return sendRoomPlayers(room,client,msg);
  if(room.cup)return fail('杯赛由教师统一开赛');
  if (msg.type !== 'ready' && msg.type !== 'set_team' && room.hostId !== client.id) return fail('仅房主可以操作');
  if (msg.type === 'restart_room') {
    if (room.status === 'waiting') return fail('已经在等待下一局');
    return resetRoom(room, '房主已重开，请重新准备');
  }
  if (room.status !== 'waiting') return fail('只能在等待中操作');
  if (!battleEnabled || !gameConfig[room.game === 'siege' ? 'moba' : 'race']) return fail('老师已关闭此玩法或对战模式');
  const siege = room.game === 'siege';
  switch (msg.type) {
    case 'ready':
      if ((msg.playerId !== undefined && msg.playerId !== self.id) || typeof msg.ready !== 'boolean') return fail('准备状态无效');
      if (self.ready === msg.ready) return;
      self.ready = msg.ready; break;
    case 'set_team':
      if (!siege || !['blue','red'].includes(msg.team) || (msg.playerId !== undefined && msg.playerId !== self.id)) return fail('只能选择自己的推塔阵营');
      if (self.team === msg.team) return;
      if (roomCounts(room)[msg.team] >= Math.ceil(room.maxPlayers/2)) return fail('该阵营人数已满');
      self.team = msg.team; self.ready = false; break;
    case 'balance_teams':
      if (!siege) return fail('仅推塔可以调整阵营');
      balanceTeams(room); break;
    case 'transfer_host': {
      const target = room.players.get(msg.playerId);
      if (!target || target === self || target.bot || target.ws?.readyState !== 1) return fail('请选择另一位在线真人玩家');
      room.hostId = target.id; break;
    }
    case 'kick_player': {
      const target = room.players.get(msg.playerId);
      if (!target || target === self || target.bot) return fail('请选择另一位真人玩家');
      const peer = [...clients].find(c => c.id === target.id && c.room === room.id);
      if (!peer) return fail('该玩家已离开');
      leaveRoom(peer);
      if (peer.ws.readyState === 1) peer.ws.send(JSON.stringify({type:'room_kicked',roomId:room.id,msg:'你已被房主移出房间'}));
      return;
    }
    case 'lock_room':
      if (typeof msg.locked !== 'boolean') return fail('锁房状态无效');
      room.locked = msg.locked; break;
    case 'set_ready_rule':
      if (roomCounts(room).humans <= 32 || typeof msg.requireReady !== 'boolean') return fail('仅超过 32 位真人的大房间可修改准备规则');
      room.requireReady = msg.requireReady; break;
    case 'set_auto_bots':
      if (typeof msg.withBots !== 'boolean') return fail('补位设置无效');
      room.withBots = msg.withBots; break;
    case 'add_bot': {
      if (room.players.size >= room.maxPlayers) return fail('房间已满');
      if (msg.team !== undefined) {
        if (!siege || !['blue','red'].includes(msg.team)) return fail('AI 阵营无效');
        if (roomCounts(room)[msg.team] >= Math.ceil(room.maxPlayers/2)) return fail('该阵营人数已满');
      }
      addBot(room, msg.team); break;
    }
    case 'remove_bot': {
      const bot = msg.playerId === undefined ? [...room.players.values()].findLast(p => p.bot) : room.players.get(msg.playerId);
      if (!bot?.bot) return fail('请选择房间内的 AI');
      room.players.delete(bot.id); break;
    }
    case 'start': {
      room.grades=roomGrades(room);if(!room.grades.length)return fail('参赛班级没有共同词库');
      const counts = roomCounts(room), rules = startRules(room,counts);
      if (rules.blocked) return fail(rules.blocked);
      const side = siege ? smallerTeam(counts) : undefined;
      for (let i=0; i<rules.autoBots; i++) addBot(room,side).automatic = true;
      room.round++;
      return siege ? startSiege(room) : startCountdown(room);
    }
    default: return;
  }
  sendRoomState(room);
}

function sendRaceStart(room,player,countdown=0,sharedSample=null){
  if(!player.ws||player.bot)return;
  let sample=sharedSample;if(!sample){const sorted=[...room.players.values()].sort(Drive.order);sample=sorted.slice(0,room.players.size>40?8:24).map(playerView);}
  if(!sample.some(p=>p.id===player.id))sample=[...sample,playerView(player)];
  player.ws.send(JSON.stringify({type:'race_start',roomId:room.id,round:room.round,laps:room.laps,text:room.text,countdown,serverNow:Date.now(),startAt:room.startAt,map:room.mapId,game:'race',totalPlayers:room.players.size,players:sample}));
}
// Build the common standings once, not once per spectator.
function publishRace(room,now){
  const sorted=[...room.players.values()].sort(Drive.order);
  const total=sorted.length, finished=sorted.filter(p=>p.finished).length;
  const rows=sorted.map((p,i)=>({
    id:p.id,name:p.name,rank:i+1,finished:p.finished,
    progress:p.distance/(room.laps*Drive.LAP),velocity:p.velocity,gear:p.gear,charge:p.charge
  }));
  const leaders=rows.slice(0,8);
  sorted.forEach((p,i)=>{
    if(p.bot||p.ws?.readyState!==1||p.ws.bufferedAmount>512*1024)return;
    const nearStart=Math.max(leaders.length,i-6);
    const nearby=rows.slice(nearStart,Math.max(i+7,nearStart+6)).filter(r=>r.id!==p.id&&!leaders.includes(r))
      .map(r=>[r.id,r.name,r.rank,r.progress,+r.finished,r.velocity,r.gear]);
    const own={...rows[i],me:true,pos:p.pos,errors:p.errors,cpm:p.cpm,acc:p.acc,
      time:p.finished?p.finishAt-room.startAt:null};
    p.ws.send(JSON.stringify({type:'race_board',roomId:room.id,round:room.round,total,finished,leaders,nearby,own}));
  });
  room.raceBoardAt=now;
}
function sendSiegeStart(room,player){
  if(!player.ws||player.bot)return;const intro=room.siege.intro(player.id);player.ws.send(JSON.stringify({type:'siege_start',roomId:room.id,round:room.round,...intro,self:room.siege.self(player.id),state:room.siege.snapshot(),field:room.siege.field(player.id)}));
}
function startSiege(room){
  room.status='countdown';room.fieldAt=0;room.startAt=Date.now()+COUNTDOWN_MS;room.siege=new SiegeMatch(()=>pickContent(room.textKind,room.grades),{startAt:room.startAt,durationMs:classroom.config.battleMinutes*60000});room.siege.configure(room.players.size);stats.races++;
  for(const p of room.players.values())room.siege.add(p);
  for(const p of room.players.values())sendSiegeStart(room,p);
  sendRoomState(room,true);room.countdownTimer=setTimeout(()=>{if(!rooms.has(room.id)||room.status!=='countdown')return;room.status='racing';sendRoomState(room,true);},COUNTDOWN_MS);
}
function endSiege(room){
  if(room.status!=='racing')return;room.status='finished';stats.finishes++;
  const results=room.siege.results(),snapshot=room.siege.snapshot(),byPlayer=new Map(results.map(r=>[r.id,r]));
  for(const p of room.players.values())if(p.ws?.readyState===1){const me=byPlayer.get(p.id);p.ws.send(JSON.stringify({type:'siege_end',state:snapshot,me,leaders:snapshot.leaders}));}
  const at=Date.now(),owners=new Map([...clients].map(c=>[c.id,c]));
  for(const result of results){if(!result.chars||result.bot)continue;const owner=owners.get(result.id);if(result.guest){if(owner?.guest)guestAccounts.record(owner.guestId,{...result,type:'siege',title:'推塔对战 · 联机',eventId:'siege-'+room.id+'-'+room.startAt});continue;}const data={at,name:result.name,className:owner?.account?.className||'',studentId:owner?.account?.studentNo||'',title:'推塔对战 · 联机',cpm:result.cpm,acc:result.acc,chars:result.chars,source:'room'};reports.unshift(data);
    if(result.accountId)try{accounts.record(result.accountId,{...result,title:'推塔对战 · 联机',type:'siege',eventId:'siege-'+room.id+'-'+room.startAt});}catch(error){console.error('[军团存档]',error.message);}}
  reports=reports.slice(0,1000);try{fs.writeFileSync(REPORTS_FILE,JSON.stringify(reports,null,2));}catch{}
  if(room.cup){
    try{settleCup(room,results);}catch(error){console.error('杯赛结算失败',error.message);broadcastRoom(room,{type:'toast',msg:'杯赛结算失败，请联系老师'});}
    return;
  }
  for(const p of room.players.values())if(p.accountId&&p.ws?.readyState===1)p.ws.send(JSON.stringify({type:'account_progress',progress:accounts.load(p.accountId)}));
  scheduleReset(room);
}

function addBot(room, requestedTeam) {
  const used = new Set([...room.players.values()].map(p => p.name));
  const name = BOT_NAMES.find(n => !used.has(n)) || ('机器人' + genId());
  const id = 'bot_' + genId();
  const team = room.game === 'siege' ? requestedTeam || smallerTeam(roomCounts(room)) : undefined;
  const bot = { id, name, bot: true, team, ws: null, ready: true, pos: 0, errors: 0, finished: false, speed: 25 + Math.random() * 45, wobble: Math.random() * 0.5 + 0.75 };
  room.players.set(id, bot);
  return bot;
}

function startCountdown(room) {
  if (room.status !== 'waiting') return;
  stats.races++;
  room.status = 'countdown';
  room.text = pickContent(room.textKind,room.grades);
  room.startAt = Date.now() + COUNTDOWN_MS;
  for(const p of room.players.values())Drive.reset(p,room.startAt);
  const startSample=[...room.players.values()].slice(0,room.players.size>40?8:24).map(playerView);
  for(const p of room.players.values())sendRaceStart(room,p,COUNTDOWN_MS,startSample);
  sendRoomState(room,true);

  room.countdownTimer = setTimeout(() => {
    room.status = 'racing';
    room.finishTimer=setTimeout(()=>advanceRace(room,room.startAt+Drive.limit(room.laps)),Drive.limit(room.laps));
    sendRoomState(room,true);
  }, COUNTDOWN_MS);
}

function endRace(room) {
  if (room.status !== 'racing') return;
  stats.finishes++;
  room.status = 'finished';
  clearTimeout(room.finishTimer);
  const results = [...room.players.values()].map(p => ({
    id: p.id, name: p.name, bot: !!p.bot, pos:p.pos, distance:p.distance, laps:room.laps, finishAt:p.finishAt, progress:p.distance/(room.laps*Drive.LAP),
    cpm: p.cpm || 0, acc: Math.round((p.acc ?? 100) * 10) / 10,
    time: p.finishAt ? p.finishAt - room.startAt : null, finished:!!p.finished,
  })).sort(Drive.order);
  results.forEach((r,i)=>r.rank=i+1);
  const finished=results.filter(r=>r.finished).length;
  for(const own of results){
    const p=room.players.get(own.id);
    if(p.ws?.readyState!==1)continue;
    const top=results.slice(0,10);
    if(own.rank>10)top.push(own);
    p.ws.send(JSON.stringify({type:'race_end',results:top,total:results.length,rank:own.rank,finished,own,final:true}));
  }
  const owners=new Map([...clients].map(client=>[client.id,client])),raceReports=[];
  for (const result of results) {
    if (result.bot) continue;
    const client=owners.get(result.id);
    if(client)raceReports.push({client,data:{title:'打字赛车 · 联机',cpm:result.cpm,acc:result.acc,chars:result.pos,win:result.rank===1&&result.finished,source:'room'}});
  }
  recordReportsBatch(raceReports);
  if(room.cup){
    try{settleCup(room,results);}catch(error){console.error('杯赛结算失败',error.message);broadcastRoom(room,{type:'toast',msg:'杯赛结算失败，请联系老师'});}
    return;
  }
  for(const p of room.players.values())if(p.accountId&&p.ws?.readyState===1)p.ws.send(JSON.stringify({type:'account_progress',progress:accounts.load(p.accountId)}));
  scheduleReset(room);
}

function scheduleReset(room) {
  sendRoomState(room,true);
  room.resetTimer = setTimeout(() => resetRoom(room), 5000);
}
function stopRoomTimers(room) {
  for (const key of ['countdownTimer','finishTimer','pendingState','resetTimer']) {
    clearTimeout(room[key]); room[key] = null;
  }
}
function resetRoom(room, message) {
  stopRoomTimers(room);
  room.status = 'waiting'; room.siege = null; room.text = ''; room.startAt = 0;
  room.raceBoardAt = room.fieldAt = room.legacyAt = 0;
  for (const [id,p] of room.players) {
    if (p.automatic) { room.players.delete(id); continue; }
    Object.assign(p,{ ready:!!p.bot, pos:0, errors:0, finished:false, finishAt:null, cpm:0, acc:100 });
  }
  if (message) broadcastRoom(room,{type:'room_reset',roomId:room.id,msg:message});
  sendRoomState(room,true);
}
function destroyRoom(room) {
  if(room.cup)broadcastAll({type:'cup_closed',roomId:room.id});
  stopRoomTimers(room);
  room.status = 'closed'; room.siege = null;
  rooms.delete(room.id); lobbyDirty = true;
}
function leaveRoom(client) {
  const room = rooms.get(client.room);
  if (!room) return null;
  room.siege?.leave(client.id);
  room.players.delete(client.id);
  client.room = null;
  const next = [...room.players.values()].find(p => !p.bot);
  if(!next&&room.cup&&room.status==='waiting'){room.hostId='teacher';sendRoomState(room);}
  else if (!next) destroyRoom(room);
  else {
    if (room.hostId === client.id) room.hostId = next.id;
    sendRoomState(room);
  }
  return room;
}

/* ---------------- 大厅广播（节流） ---------------- */
let lobbyDirty = true;
const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 });
const clients = new Set();
function arcadeAuthor(game){
  if(game.authorId)return accounts.db.prepare('SELECT id FROM students WHERE id=? AND disabled=0').get(game.authorId)?.id||null;
  if(game.builtin&&game.author==='学生作品')return null;
  const matches=accounts.db.prepare('SELECT id FROM students WHERE name=? COLLATE NOCASE AND disabled=0 LIMIT 2').all(game.author.trim());
  return matches.length===1?matches[0].id:null;
}
function notifyAuthor(authorId){
  for(const peer of clients)if(peer.account?.id===authorId&&!peer.account.mustChange&&peer.ws.readyState===1)
    peer.ws.send(JSON.stringify({type:'account_progress',progress:accounts.load(authorId)}));
}
function settleCatalog(){
  for(const game of arcade.catalog()){
    const authorId=arcadeAuthor(game);
    if(authorId&&accounts.pendingSpend(game)){accounts.settleAuthor(game,authorId);notifyAuthor(authorId);}
  }
}
function refreshAuthors(){settleCatalog();publishArcade();}
settleCatalog();
function arcadeQuote(game,client){
  const {id,title,description,author,minutes,price,coverUrl,builtin}=game;
  const own=!!client.account&&client.account.id===arcadeAuthor(game);
  return {id,title,description,author,minutes,price,coverUrl,builtin:!!builtin,own,free:!!client.admin||own||price===0};
}
function teacherArcadeView(game){
  return {...game,creatorName:game.author,authorDisplay:game.builtin?'春蕾学校学生作品':game.author,matchedId:arcadeAuthor(game),pendingTenths:accounts.pendingSpend(game)};
}
function arcadeSendCatalog(client,rows=arcade.catalog().map(g=>({...g,coverUrl:'/arcade/cover/'+encodeURIComponent(g.id)}))){
  if(client.ws.readyState!==1)return;
  const games=rows.filter(g=>g.enabled).map(g=>arcadeQuote(g,client));
  client.ws.send(JSON.stringify({type:'arcade_catalog',games,serverNow:Date.now()}));
}
function publishArcade(){
  const rows=arcade.list(true);
  for(const client of clients){
    if(client.ws.readyState!==1)continue;
    if(client.admin){client.ws.send(JSON.stringify({type:'admin_arcade_list',games:rows.map(teacherArcadeView)}));continue;}
    const active=client.arcadeSession;
    if(active&&!rows.some(g=>g.id===active.gameId&&g.enabled))closeArcadeSession(client,'老师已下架此作品');
    if(client.cafeOpen)arcadeSendCatalog(client,rows);
  }
}
function verifyPrice(msg,quote){
  if(msg.price!==undefined&&(msg.price!==(quote.free?0:quote.price)||msg.minutes!==quote.minutes))
    throw Error('价格或时长已更新，请重新确认');
}
function confirmArcade(client,game,session,msg,renew){
  const quote=arcadeQuote(game,client);
  verifyPrice(msg,quote);
  const requestId=String(msg.requestId||require('node:crypto').randomUUID());
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(requestId))throw Error('操作编号无效');
  let save,deadline,charged;
  const authorId=arcadeAuthor(game);
  if(client.admin)deadline=(renew?session.expires:Date.now())+game.minutes*60000;
  else ({save,deadline,charged}=accounts.arcadePass(client.account.id,game,{authorId,free:quote.free,renew,requestId,expires:session.expires,resume:msg.resume===true}));
  session.expires=deadline;session.free=quote.free;
  if(charged&&authorId)notifyAuthor(authorId);
  const {id,gameId,expires,free,start}=session;
  client.arcadeSession=session;
  client.ws.send(JSON.stringify({type:renew?'arcade_session_updated':'arcade_session_started',
    session:{id,gameId,expires,free,start,minutes:game.minutes},serverNow:Date.now(),game:quote,save}));
  if(save)for(const peer of clients)if(peer!==client&&peer.account?.id===client.account.id&&peer.ws.readyState===1&&!peer.account.mustChange)
    peer.ws.send(JSON.stringify({type:'account_progress',progress:save}));
}
function arcadeSendSessionExpired(session, reason = '网吧时长已用完') {
  const owner = [...clients].find(client => client.id === session.clientId);
  if(owner?.arcadeSession?.id===session.id)owner.arcadeSession=null;
  if (owner?.ws?.readyState === 1) owner.ws.send(JSON.stringify({ type: 'arcade_session_expired', sessionId: session.id, reason }));
}
function closeArcadeSession(client,reason='网吧游戏已关闭'){
  client.arcadeStartId=null;
  const session=client.arcadeSession;if(!session)return false;
  arcade.end(session.id);client.arcadeSession=null;
  if(client.ws?.readyState===1)client.ws.send(JSON.stringify({type:'arcade_session_expired',sessionId:session.id,reason}));
  return true;
}
function arcadeCleanup() {
  const now = Date.now();
    for (const session of [...arcade.sessions.values()]) {
    if (session.expires <= now) {
      arcade.end(session.id);
      arcadeSendSessionExpired(session);
      }
    }
    for(const client of clients)for(const [uploadId,upload] of client.arcadeUploads||[])if(now-upload.started>20*60*1000)client.arcadeUploads.delete(uploadId);
}
setInterval(arcadeCleanup, 1000).unref?.();

setInterval(() => {
  if (lobbyDirty) {
    lobbyDirty = false;
    const payload = JSON.stringify({
      type: 'lobby', online: playerCount(), battleEnabled,
      rooms: [...rooms.values()].filter(r => !r.cup&&(r.status === 'waiting' || r.status === 'racing'))
        .slice(0, 50).map(roomSummary),
    });
    for (const c of clients) if (!c.admin && c.ws.readyState === 1) c.ws.send(payload);
  }
  if (adminClients.size) broadcastAdmin();
}, LOBBY_TICK);

// 每位参赛者各自拥有服务器权威英雄；只下发附近视野，避免全场 1000 实体被复制给每个客户端。
setInterval(()=>{
  const now=Date.now();
  for(const room of rooms.values()){
    if(room.game!=='siege'||room.status!=='racing'||!room.siege)continue;
    room.siege.step();
    if(room.siege.ended){endSiege(room);continue;}
    if(now-(room.legacyAt||0)>=1000){room.legacyAt=now;const legacy=JSON.stringify({type:'siege_state',state:room.siege.snapshot()});for(const player of room.players.values())if(!player.bot&&player.ws?.readyState===1&&player.ws.bufferedAmount<512*1024)player.ws.send(legacy);}
    if(now-(room.fieldAt||0)<160)continue;
    room.fieldAt=now;
    const fieldBatch=room.siege.fieldBatch();
    for(const player of room.players.values())if(!player.bot&&player.ws?.readyState===1&&player.ws.bufferedAmount<512*1024){const field=room.siege.field(player.id,fieldBatch);if(field)player.ws.send(JSON.stringify({type:'siege_field',...field}));}
  }
},50);

// Physics continues even when no keyboard events arrive.
function advanceRace(room,now){
  if(room.status!=='racing'||room.game!=='race')return;
  const deadline=room.startAt+Drive.limit(room.laps);
  let done=true;
  for(const p of room.players.values()){
    Drive.tick(p,Math.min(now,deadline),room.laps);
    if(!p.finished)done=false;
  }
  if(done||now>=deadline)return endRace(room);
  if(now-room.raceBoardAt>=(room.players.size>40?500:200))publishRace(room,now);
}
setInterval(()=>{
  const now=Date.now();
  for(const room of rooms.values())advanceRace(room,now);
}, ROOM_TICK);

/* ---------------- 连接处理 ---------------- */
wss.on('connection', (ws, req) => {
  const teacherChannel=req.socket.server===teacherServer;
  const client = { ws, address:ws._socket?.remoteAddress || 'local', userAgent:String(req.headers['user-agent']||'未知浏览器').slice(0,240), id: genId(), name: '玩家' + genId().slice(0, 4), room: null, scoreSessions:new Map(), arcadeUploads:new Map(), deviceId:'', authenticatedAt:0 };
  clients.add(client);
  lobbyDirty = true;
  ws.send(JSON.stringify({ accountRequired:accounts.count>0,guestAllowed:true,...classDirectory(),classroomConfig:studentConfig(classroom.publicConfig()), accountsAvailable:accounts.count, type: 'welcome', id: client.id, name: client.name, online: playerCount(), battleEnabled, content: contentSummary() }));

  if(!teacherChannel)sendClassCups(client);
  ws.on('message', async (raw) => {
    if(!client.admin&&raw.length>128*1024)return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.type !== 'string') return;
    const room = client.room ? rooms.get(client.room) : null;
    if (msg.type.startsWith?.('account_') || msg.type.startsWith?.('farm_') || msg.type.startsWith?.('admin_account') || msg.type==='admin_class_delete' || msg.type==='admin_devices_list' || msg.type==='admin_device_kick') {
      try {
        if (client.account?.mustChange && !['account_login','account_resume','account_classes','account_password','account_logout'].includes(msg.type)){
          throw new Error('首次登录请先修改密码');
        }
        if (msg.type.startsWith('account_') && client.authBusy){ws.send(JSON.stringify({type:msg.type==='account_guest'?'guest_error':'account_error',msg:'正在处理登录或密码操作，请稍后'}));return;}
        if (msg.type === 'account_login') {
          client.authBusy=true;
          try { const result=await accounts.login(msg.username,msg.password,String(client.address)+'|'+String(msg.className)+'|'+String(msg.username),msg.className,msg.deviceId);
            if(ws.readyState!==1){accounts.logout(result.token);return;}
            const deviceId=String(msg.deviceId||'').toLowerCase();
            if(client.sessionToken&&client.sessionToken!==result.token)accounts.logout(client.sessionToken);
            for(const peer of clients)if(peer!==client&&peer.account?.id===result.user.id&&peer.deviceId!==deviceId){
              if(peer.room)leaveRoom(peer);peer.arcadeStartId=null;closeArcadeSession(peer,'账号已在另一台设备登录');peer.scoreSessions.clear();peer.account=null;peer.sessionToken=null;peer.deviceId='';peer.authenticatedAt=0;
              if(peer.ws.readyState===1)peer.ws.send(JSON.stringify({type:'account_out',msg:'账号已在另一台设备登录，本设备已退出'}));
            }
            closeArcadeSession(client);if(client.room)leaveRoom(client);if(client.guestId)guestAccounts.deleteGuest(client.guestId);client.scoreSessions.clear();client.guest=false;client.guestId=null;client.account=result.user;client.sessionToken=result.token;client.deviceId=deviceId;client.authenticatedAt=Date.now();client.name=result.user.name;
            const response={...result};if(result.user.mustChange)delete response.save;ws.send(JSON.stringify({type:'account_ok',...response}));if(!result.user.mustChange){sendClassCups(client);arcadeSendCatalog(client);}broadcastOnlineDevices(); } finally {client.authBusy=false;}
        } else if (msg.type === 'account_resume') {
          const deviceId=String(msg.deviceId||'').toLowerCase(),result=accounts.resume(msg.token,deviceId);if(!result)throw new Error('登录已过期或设备不匹配，请重新输入账号密码');
          closeArcadeSession(client);if(client.room)leaveRoom(client);if(client.guestId)guestAccounts.deleteGuest(client.guestId);client.scoreSessions.clear();client.guest=false;client.guestId=null;client.account=result.user;client.sessionToken=msg.token;client.deviceId=deviceId;client.authenticatedAt=Date.now();client.name=result.user.name;const response={...result};if(result.user.mustChange)delete response.save;ws.send(JSON.stringify({type:'account_ok',...response}));if(!result.user.mustChange){sendClassCups(client);arcadeSendCatalog(client);}broadcastOnlineDevices();
        } else if(msg.type==='account_guest'){
          closeArcadeSession(client);if(client.room)leaveRoom(client);accounts.logout(client.sessionToken);client.scoreSessions.clear();client.account=null;client.sessionToken=null;client.deviceId='';client.authenticatedAt=0;client.guest=true;if(!client.guestId)client.guestId=guestAccounts.createGuest();client.name='游客'+client.id.slice(0,4);ws.send(JSON.stringify({type:'guest_ok',name:client.name,save:guestAccounts.load(client.guestId)}));broadcastOnlineDevices();
        } else if(msg.type==='account_classes'){
          ws.send(JSON.stringify({type:'account_classes',...classDirectory()}));
        } else if (msg.type === 'account_logout') {
          if(client.room)leaveRoom(client);client.arcadeStartId=null;closeArcadeSession(client,'已退出学生账号');accounts.logout(client.sessionToken);client.scoreSessions.clear();if(client.guestId)guestAccounts.deleteGuest(client.guestId);client.guestId=null;client.guest=false;client.account=null;client.sessionToken=null;client.deviceId='';client.authenticatedAt=0;ws.send(JSON.stringify({type:'account_out'}));broadcastOnlineDevices();
        } else if (msg.type === 'account_password') {
          if(!client.account)throw new Error('请先登录');client.authBusy=true;
          try {
            const id=client.account.id,username=client.account.username,className=client.account.className||'';
            await accounts.changePassword(id,msg.oldPassword,msg.newPassword);
            const result=await accounts.login(username,msg.newPassword,String(client.address)+'|'+String(className)+'|'+String(username),className,client.deviceId);
            for(const c of clients)if(c!==client&&c.account?.id===id){
              closeArcadeSession(c);if(c.room)leaveRoom(c);c.account=null;c.sessionToken=null;c.deviceId='';c.authenticatedAt=0;
              c.ws.send(JSON.stringify({type:'account_out',msg:'密码已更新，请使用新密码重新登录'}));
            }
            client.account=result.user;client.sessionToken=result.token;client.authenticatedAt=Date.now();client.name=result.user.name;
            ws.send(JSON.stringify({type:'account_ok',...result}));sendClassCups(client);arcadeSendCatalog(client);broadcastOnlineDevices();
          } finally {client.authBusy=false;}
        } else if(msg.type==='account_runner_exchange') {
          if(!client.account)throw new Error('跑酷金币兑换需要学生账号。');
          const save=accounts.runnerExchange(client.account.id);
          ws.send(JSON.stringify({type:'account_data',save:accounts.load(client.account.id),exchangeSource:'runner'}));
        } else if(msg.type==='account_redeem') {
          if(!client.account)throw new Error('兑换商店需要学生账号');const order=accounts.redeem(client.account.id,msg.itemId,msg.requestId);ws.send(JSON.stringify({type:'account_order',order,progress:accounts.getProgress(client.account.id)}));broadcastSettings();broadcastAdmin();
        } else if(msg.type==='account_save') {
          if(!client.account&&!client.guest)throw new Error('请先登录或进入游客模式');ws.send(JSON.stringify({type:'account_data',save:client.guest?guestAccounts.load(client.guestId):accounts.load(client.account.id)}));
        } else if (msg.type.startsWith('farm_')) {
          if(!client.account&&!client.guest)throw new Error('请先登录或进入游客模式');const store=client.guest?guestAccounts:accounts,owner=client.guest?client.guestId:client.account.id;
          if(!gameConfig.farm)throw Error('老师暂未开放打字农场');
          let result;if(msg.type==='farm_task')result=store.farmTask(owner,msg.index,msg.seed,msg.mode);
          else if(msg.type==='farm_complete'){const task=store.challenges.get(owner),save=store.completeFarm(owner,msg.token,msg.answer);result={save,planted:task?.action==='plant',index:task?.index};}
          else if(msg.type==='farm_harvest')result={save:store.harvest(owner,msg.index),harvested:true};
          else if(msg.type==='farm_buy'){const item=(msg.item||msg.sku)==='plot'?'land':(msg.item||msg.sku);if(['carrot','wheat','berry'].includes(item))throw new Error('请完成地块的打字任务来播种');result={save:store.farmBuy(owner,item,msg.index),bought:true,item};}
          else if(msg.type==='farm_exchange'&&!client.guest)result={save:accounts.farmExchange(client.account.id),exchangeSource:'farm'};
          else if(msg.type==='farm_water'){
            const before=store.load(owner).farm;
            const area=require('./public/farm-rules.js').waterArea(msg.index,before.landCount,before.wateringCanTier);
            const now=Date.now(),wateredIndices=area.filter(i=>before.plots[i]&&!store.isRipe(before.plots[i])&&(Number(before.plots[i].wateredUntil)||0)<=now);
            result={save:store.farmWater(owner,msg.index),watered:true,index:msg.index,wateredIndices};
          }
          else if(msg.type==='farm_fertilize')result={save:store.farmFertilize(owner,msg.index),fertilized:true,index:Number(msg.index)};
          else if(msg.type==='farm_sell')result={save:store.farmSell(owner,msg.seed,msg.quantity),sold:true};
          else if(msg.type==='farm_bank'&&!client.guest)result={save:accounts.farmBank(client.account.id,msg.action,msg.amount),banked:true};
          else if(msg.type==='farm_neighbors'&&!client.guest){ws.send(JSON.stringify({type:'farm_neighbors',students:accounts.farmNeighbors(client.account.id)}));return;}
          else if(msg.type==='farm_visit'&&!client.guest){const visit=accounts.farmVisit(client.account.id,msg.targetId);ws.send(JSON.stringify({type:'farm_visit',owner:{id:visit.id,name:visit.name,className:visit.className,studentNo:visit.studentNo},farm:visit.farm,serverNow:visit.serverNow}));return;}
          else if(msg.type==='farm_steal'&&!client.guest){const stolen=accounts.farmSteal(client.account.id,msg.targetId,msg.index);result={save:stolen.save,index:msg.index,blocked:stolen.blocked,amount:stolen.amount,target:stolen.target,targetId:msg.targetId};if(!stolen.blocked)for(const visitor of clients)if(visitor.account?.id===msg.targetId)visitor.ws.send(JSON.stringify({type:'account_data',save:accounts.load(msg.targetId)}));}
          else throw new Error('社交、兑换和银行功能需要学生账号。');ws.send(JSON.stringify({type:'farm_update',...result}));
        } else {
          if(!client.admin)throw new Error('需要教师权限');
          if(msg.type==='admin_accounts_list')ws.send(JSON.stringify({type:'admin_accounts',accounts:accounts.list()}));
          else if(msg.type==='admin_accounts_import'){
            if(provisioningAccounts)throw new Error('正在生成账号，请稍候');const rows=msg.text?studentImport.parse(msg.text):studentImport.validate(msg.rows);
            provisioningAccounts=true;try{const result=await accounts.importStudents(rows);ws.send(JSON.stringify({type:'admin_credentials',...result}));ws.send(JSON.stringify({type:'admin_accounts',accounts:accounts.list()}));broadcastAll({type:'accounts_ready',count:accounts.count,...classDirectory()});refreshAuthors();broadcastAdmin();}finally{provisioningAccounts=false;}
          }else if(msg.type==='admin_accounts_provision') {
            if(provisioningAccounts)throw new Error('正在生成账号，请稍候');provisioningAccounts=true;
            try {const rows=Array.from({length:Math.max(1,Math.min(1000,Number(msg.count)||40))},(_,i)=>({id:String(msg.prefix||'S').replace(/[^A-Za-z0-9_-]/g,'').slice(0,12)+String(i+1).padStart(4,'0'),name:'同学'+String(i+1).padStart(4,'0')}));
              if(!rows.length)throw new Error('请先导入学生名单');const result=await accounts.provision(rows);ws.send(JSON.stringify({type:'admin_credentials',...result}));ws.send(JSON.stringify({type:'admin_accounts',accounts:accounts.list()}));
              broadcastAll({type:'accounts_ready',count:accounts.count,...classDirectory()});refreshAuthors();broadcastAdmin();
            }finally{provisioningAccounts=false;}
          } else if(msg.type==='admin_account_rename'){
            const user=accounts.renameStudent(msg.userId,msg.name);
            for(const peer of clients)if(peer.account?.id===user.id){
              peer.account=user;peer.name=user.name;
              const current=rooms.get(peer.room),player=current?.players.get(peer.id);
              if(player){player.name=user.name;const hero=current.siege?.members.get(peer.id);if(hero)hero.name=user.name;sendRoomState(current);}
              peer.ws.send(JSON.stringify({type:'account_renamed',user}));arcadeSendCatalog(peer);
            }
            refreshAuthors();ws.send(JSON.stringify({type:'admin_account_renamed',user}));
            ws.send(JSON.stringify({type:'admin_accounts',accounts:accounts.list()}));broadcastAdmin();
          } else if(msg.type==='admin_account_reset') {
            const result=await accounts.reset(msg.userId);for(const c of clients)if(c.account?.id===msg.userId){if(c.room)leaveRoom(c);c.arcadeStartId=null;closeArcadeSession(c,'账号密码已重置');c.account=null;c.sessionToken=null;c.deviceId='';c.authenticatedAt=0;c.ws.send(JSON.stringify({type:'account_out',msg:'老师重置了你的密码，请重新登录'}));}
            ws.send(JSON.stringify({type:'admin_credentials',created:[result],existing:[]}));ws.send(JSON.stringify({type:'admin_accounts',accounts:accounts.list()}));broadcastOnlineDevices();broadcastAdmin();
          } else if(msg.type==='admin_account_delete') {
            if(provisioningAccounts)throw new Error('正在生成账号，请稍候再删除');
            const userId=String(msg.userId||'').trim(),row=accounts.db.prepare('SELECT id FROM students WHERE id=? AND disabled=0').get(userId);
            if(!row)throw Error('账号不存在或已删除');
            assertNoArcadeAuthorDeletion([userId]);
            const deleted=accounts.deleteStudent(userId);removeStudentReports([deleted]);evictDeletedStudents([userId]);
            let updated=null;if(deleted.className&&!accounts.classes().includes(deleted.className))updated=removeClassSettings(deleted.className);
            if(updated)broadcastSettings(updated);
            broadcastAll({type:'accounts_ready',count:accounts.count,...classDirectory()});
            ws.send(JSON.stringify({type:'admin_account_deleted',userId,deleted}));
            ws.send(JSON.stringify({type:'admin_accounts',accounts:accounts.list()}));refreshAuthors();broadcastAdmin();
          } else if(msg.type==='admin_class_delete') {
            if(provisioningAccounts)throw new Error('正在生成账号，请稍候再删除');
            const className=String(msg.className||'').trim();
            const users=accounts.db.prepare('SELECT id FROM students WHERE class_name=? AND disabled=0').all(className);
            if(!users.length)throw Error('班级不存在或没有学生账号');
            const ids=users.map(user=>user.id);assertNoArcadeAuthorDeletion(ids);
            const deleted=accounts.deleteClass(className);removeClassReports(className);evictDeletedStudents(ids);
            const updated=removeClassSettings(className);broadcastSettings(updated);
            broadcastAll({type:'accounts_ready',count:accounts.count,...classDirectory()});
            ws.send(JSON.stringify({type:'admin_class_deleted',className:deleted.className,deletedCount:deleted.count,deletedAccountIds:deleted.users.map(user=>user.id),classYears:classDirectory().classYears}));
            ws.send(JSON.stringify({type:'admin_accounts',accounts:accounts.list()}));refreshAuthors();broadcastAdmin();
          } else if(msg.type==='admin_devices_list'){
            if(!client.admin)throw Error('需要教师权限');
            ws.send(JSON.stringify({type:'admin_devices',devices:onlineStudentDevices(),serverNow:Date.now()}));
          } else if(msg.type==='admin_device_kick'){
            if(!client.admin)throw Error('需要教师权限');
            const userId=String(msg.userId||''),deviceId=String(msg.deviceId||'').toLowerCase();
            if(!userId||!deviceId)throw Error('学生账号或设备信息无效');
            const result=evictStudentDevice(userId,deviceId,'老师已将此设备下线，请重新登录');
            if(!result.sockets)throw Error('该设备已离线，请刷新列表');
            ws.send(JSON.stringify({type:'admin_device_kicked',userId,deviceId,sockets:result.sockets}));
            broadcastOnlineDevices();broadcastAdmin();
          }
        }
      }catch(error){ws.send(JSON.stringify({type:msg.type==='account_guest'?'guest_error':client.admin&&['admin_devices_list','admin_device_kick'].includes(msg.type)?'admin_devices_error':client.admin?'admin_account_error':'account_error',...(client.admin&&msg.type==='admin_class_delete'?{section:'class',className:msg.className}:{}),...(client.admin&&msg.type==='admin_account_delete'?{section:'accounts',userId:msg.userId}:{}),...(error.retryAt?{retryAt:error.retryAt}:{}),msg:error.message}));}
      return;
    }
    if(msg.type.startsWith('admin_cup_')){
      try{manageCup(client,msg);}catch(error){ws.send(JSON.stringify({type:'cup_error',msg:error.message}));}return;
    }
    if(client.account?.mustChange&&!client.admin && msg.type!=='arcade_catalog'){
      ws.send(JSON.stringify({type:'account_password_required',msg:'首次登录请先修改密码'}));
      return;
    }
    const roomCommand = roomActions.has(msg.type);
    if(accounts.count>0&&!client.account&&!client.guest&&!client.admin&&(roomCommand || ['get_text','create_room','join_room','progress','report_result','score_start','score_progress','siege_input','arcade_start','arcade_renew','arcade_stop'].includes(msg.type))){ws.send(JSON.stringify({type:'account_required',msg:'请选择学生登录或游客体验'}));return;}
    try {
      if (roomCommand) return roomAction(room,client,msg);
      switch (msg.type) {
      case 'arcade_catalog':
        client.cafeOpen=true;arcadeSendCatalog(client);break;
      case 'arcade_start': {
        if(client.authBusy||(!client.account&&!client.admin))throw Error('请先登录学生账号');
        if(client.arcadeStartId||client.arcadeSession)throw Error('请先退出当前游戏');
        const game=arcade.get(msg.gameId);
        if(!game||(!game.enabled&&!client.admin))throw Error('这个游戏暂未开放');
        const quote=arcadeQuote(game,client);
        verifyPrice(msg,quote);
        const user=client.account?.id;
        if(!quote.free){
          const saved=accounts.load(user);
          if(!(saved.arcadeTickets?.[game.id]>Date.now())&&saved.points.balance<game.price)throw Error('积分不足，无法兑换网吧时长');
        }
        const op=client.arcadeStartId=Symbol();
        let issued;
        try{
          issued=await arcade.start(game,client,quote.free);
          if(client.arcadeStartId!==op||ws.readyState!==1||user!==client.account?.id||client.authBusy){arcade.end(issued.id);break;}
          const current=arcade.get(game.id);
          if(!current||current.entry!==game.entry||(!current.enabled&&!client.admin))throw Error('游戏资料已变更，请重新选择');
          const session=arcade.getSession(issued.id);
          session.start=issued.start;session.user=user;session.teacher=!!client.admin;
          confirmArcade(client,current,session,msg,false);
          if(user)for(const peer of clients)if(peer!==client&&peer.account?.id===user&&peer.arcadeSession)closeArcadeSession(peer,'该账号已在另一个窗口开始上机');
        }catch(error){if(issued)arcade.end(issued.id);throw error;}
        finally{if(client.arcadeStartId===op)client.arcadeStartId=null;}
        break;
      }
      case 'arcade_renew': {
        const session=client.arcadeSession;
        if(!session||!arcade.getSession(session.id)||session.user!==client.account?.id||(msg.sessionId&&session.id!==msg.sessionId))throw Error('当前没有正在运行的网吧游戏');
        if(session.expires<=Date.now()){closeArcadeSession(client,'上机时间已结束');break;}
        const game=arcade.get(session.gameId);
        if(!game||(!client.admin&&!game.enabled))throw Error('游戏已下架');
        confirmArcade(client,game,session,msg,true);break;
      }
      case 'arcade_stop': {
        client.arcadeStartId=null;
        const id=client.arcadeSession?.id;
        if(id&&(!msg.sessionId||msg.sessionId===id)){arcade.end(id);client.arcadeSession=null;}
        ws.send(JSON.stringify({type:'arcade_session_stopped',sessionId:id}));break;
      }
      case 'score_start': {
        const gameType=['practice','race','moba','defense'].includes(msg.gameType)?msg.gameType:null;
        const sessionId=String(msg.sessionId||'').slice(0,100);
        const mode=gameType==='siege'?'moba':gameType;
        if(!gameType||!sessionId||!gameConfig[mode]){ws.send(JSON.stringify({type:'game_locked',game:mode,msg:'此玩法暂不可记录成绩'}));break;}
        client.scoreSessions.clear();client.scoreSessions.set(sessionId,{gameType,startedAt:gameType==='defense'?Date.now():null,position:0});
        break;
      }
      case 'score_progress': {
        const session=client.scoreSessions.get(String(msg.sessionId||'').slice(0,100));if(!session)break;const now=Date.now(),position=Math.max(0,Math.min(session.gameType==='defense'?Number.MAX_SAFE_INTEGER:5000,Math.floor(Number(msg.position)||0)));if(position>0&&!session.startedAt)session.startedAt=now;const maxTyped=Math.floor((now-(session.startedAt||now))/100)+2;if(position>=session.position&&position<=maxTyped)session.position=position;break;
      }
      case 'report_result': {
        const reported=msg.resultType||msg.type,mode=reported==='practice'?'practice':reported==='defense'?'defense':reported==='moba'||reported==='siege'?'moba':'race';
        if(!gameConfig[mode]){ws.send(JSON.stringify({type:'game_locked',game:mode,msg:'老师已关闭该玩法，成绩未提交'}));break;}
        const sessionId=String(msg.sessionId||'').slice(0,100),session=client.scoreSessions.get(sessionId),expected=reported==='siege'?'moba':reported;
        if(!session||session.gameType!==expected){ws.send(JSON.stringify({type:'result_rejected',msg:'本次成绩没有对应的有效游戏记录，请重新完成一局。'}));break;}
        client.scoreSessions.delete(sessionId);
        const elapsed=session.startedAt?Math.max(0,Date.now()-session.startedAt):0,chars=Math.max(0,session.position);
        if(!chars||elapsed<Math.max(1500,chars*100)||(!['defense','moba'].includes(mode)&&elapsed>30*60*1000)){ws.send(JSON.stringify({type:'result_rejected',msg:'本局时长与输入数量不匹配，成绩未计入。'}));break;}
        const serverCpm=Math.min(600,Math.round(chars*60000/Math.max(1000,elapsed)));
        if(Date.now()-(client.lastReport||0)>300){client.lastReport=Date.now();recordReport(client,{...msg,cpm:serverCpm,chars,distance:Math.max(0,Math.min(Math.round(Number(msg.distance)||0),Math.ceil(elapsed/1000*20))),runnerCoinReward:mode==='defense'?Math.min(Math.max(0,Math.round(Number(msg.coins)||0)),Math.floor(Math.max(0,Math.min(Math.round(Number(msg.distance)||0),Math.ceil(elapsed/1000*20)))/6)):0,durationMs:elapsed,source:'server-session'});if(client.account||client.guest)ws.send(JSON.stringify({type:'account_data',save:client.guest?guestAccounts.load(client.guestId):accounts.load(client.account.id)}));}
        break;
      }
      case 'runner_leaderboard': {
        const mode = LearningContent.normalizeMode(msg.mode);
        const className = client.account?.className || '';
        if (!client.account) { ws.send(JSON.stringify({type:'runner_leaderboard',mode,scope:'个人榜',rows:[]})); break; }
        // Rank only recorded results from this student's class, independent of the report feed limit.
        const rows = accounts.db.prepare(`
          WITH runs AS (
            SELECT s.id,s.name,r.at,
              json_extract(r.data,'$.distance') AS distance,
              json_extract(r.data,'$.cpm') AS cpm,json_extract(r.data,'$.acc') AS acc,
              json_extract(r.data,'$.coins') AS coins,json_extract(r.data,'$.bestCombo') AS bestCombo
            FROM results r JOIN students s ON s.id=r.user_id
            WHERE s.disabled=0 AND s.class_name=? AND json_extract(r.data,'$.type')='defense'
              AND json_extract(r.data,'$.mode')=? AND json_extract(r.data,'$.chars')>0
          ), personal AS (
            SELECT *,row_number() OVER(PARTITION BY id ORDER BY distance DESC,cpm DESC,acc DESC,at ASC) AS rn FROM runs
          ) SELECT * FROM personal WHERE rn=1 ORDER BY distance DESC,cpm DESC,acc DESC,at ASC LIMIT 20
        `).all(className,mode).map((entry,index)=>({rank:index+1,name:entry.name,distance:entry.distance,
          cpm:entry.cpm,acc:entry.acc,coins:entry.coins||0,bestCombo:entry.bestCombo||0,me:entry.id===client.account.id}));
        ws.send(JSON.stringify({ type: 'runner_leaderboard', mode, rows, scope: className ? '班级榜' : '课堂榜' }));
        break;
      }
      case 'get_lobby':
        ws.send(JSON.stringify({ type:'lobby_state', online:playerCount(), rooms:[...rooms.values()].map(roomSummary).slice(0,50) }));
        break;
      /* ---- 老师端 ---- */
      case 'admin_version_settings':
        if(!client.admin)break;
        versionManager.configure(msg.settings);break;
      case 'admin_version_check':
        if(!client.admin)break;
        await versionManager.check();break;
      case 'admin_version_install':
        if(!client.admin)break;
        await versionManager.apply();break;
      case 'admin_auth': {
        if (teacherChannel && String(msg.password || '') === ADMIN_PASSWORD) {
          client.admin = true; adminClients.add(client); lobbyDirty = true;
          ws.send(JSON.stringify({ type: 'admin_ok' }));
          ws.send(JSON.stringify(adminSnapshot()));
        } else ws.send(JSON.stringify({ type: 'admin_denied', msg: '密码错误' }));
        break;
      }
      case 'admin_battle': {
        if (!client.admin) break;
        battleEnabled = !!msg.enabled;
        if (!battleEnabled) {
          for (const r of rooms.values()) {
            if(r.cup){cancelCup(r);continue;}
            if (r.status === 'racing' || r.status === 'countdown') {
              resetRoom(r, '老师已关闭对战模式，本局结束');
            }
          }
        }
        broadcastAll({ type: 'toast', msg: battleEnabled ? '老师已开启对战模式，可以开始比赛' : '老师已关闭对战模式，请稍候' });
        broadcastAdmin(); lobbyDirty = true;
        break;
      }
      case 'admin_game_config': {
        if(!client.admin)break;const updated=classroom.update({games:msg.games||{}});gameConfig=classroom.config.games;broadcastSettings(updated);broadcastAdmin();break;
      }
      case 'admin_classroom_update': {
        if(!client.admin)break;const updated=msg.section==='shop'&&msg.shelves?classroom.updateShelves(msg.shelves):classroom.update(msg.config||{});
        gameConfig=classroom.config.games;
        if(msg.config?.classYears)broadcastAll({type:'accounts_ready',count:accounts.count,...classDirectory()});
        broadcastSettings(updated);ws.send(JSON.stringify({type:'admin_classroom_saved',section:msg.section,config:updated}));broadcastAdmin();break;
      }
      case 'admin_arcade_catalog':
        if(!client.admin)break;
        ws.send(JSON.stringify({type:'admin_arcade_list',games:arcade.list(true).map(teacherArcadeView)}));break;
      case 'admin_arcade_update': {
        if(!client.admin)break;
        const update={...msg};
        if(update.authorId){
          const author=accounts.db.prepare('SELECT id,name FROM students WHERE id=? AND disabled=0').get(String(update.authorId));
          if(!author)throw Error('绑定的游戏作者账号不存在');
          update.authorId=author.id;update.author=author.name;
        }else if(Object.hasOwn(update,'author'))update.authorId=arcadeAuthor({author:String(update.author)})||'';
        const previous=arcade.get(update.id);
        if(previous&&accounts.pendingSpend(previous)&&update.author!==undefined&&previous.author!==String(update.author).trim()&&!msg.authorId)
          throw Error('有待发分成，请先直接选择作者账号，再修改署名');
        const changed=arcade.updateGame(update),owner=arcadeAuthor(changed);
        if(owner&&accounts.pendingSpend(previous)){accounts.settleAuthor(previous,owner);notifyAuthor(owner);}
        publishArcade();ws.send(JSON.stringify({type:'admin_arcade_saved',id:update.id}));break;
      }
      case 'admin_arcade_delete':
        if(!client.admin)break;
        if(arcade.get(msg.gameId)&&accounts.pendingSpend(arcade.get(msg.gameId)))throw Error('还有待发分成，请先绑定作者账号或暂时关闭游戏');
        arcade.deleteGame(msg.gameId);publishArcade();ws.send(JSON.stringify({type:'admin_arcade_saved',deleted:true}));break;
      case 'admin_arcade_upload_begin': {
        if(!client.admin)break;
        const uploadId=String(msg.uploadId||'').slice(0,100);if(!uploadId)throw Error('上传任务无效');
        if(client.arcadeUploads.size>=2||client.arcadeUploads.has(uploadId))throw Error('上传任务过多或编号重复，请完成当前上传后再试');
        const arcadeLimits=require('./lib/arcade.cjs');
        const files=Array.isArray(msg.files)?msg.files:[];if(!files.length||files.length>arcadeLimits.MAX_FILES)throw Error('游戏文件数量需为 1–'+arcadeLimits.MAX_FILES+' 个');
        const declared=new Map();let total=0;
        for(const item of files){const rel=arcadeLimits.safeRel(item.path),size=item.size;if(!Number.isSafeInteger(size)||size<0)throw Error('文件大小无效');if(declared.has(rel))throw Error('游戏文件名重复：'+rel);const limit=/\.html?$/i.test(rel)?arcadeLimits.MAX_HTML_FILE_BYTES:arcadeLimits.MAX_FILE_BYTES;if(size>limit)throw Error(/\.html?$/i.test(rel)?'单个 HTML 文件不能超过 100 MB':'单个游戏资源文件不能超过 15 MB');total+=size;if(total>arcadeLimits.MAX_GAME_BYTES)throw Error('单个游戏不能超过 120 MB');declared.set(rel,{size,received:0,chunks:[]});}
        const meta={title:msg.title,author:msg.author,authorId:msg.authorId,description:msg.description,entry:msg.entry,price:msg.price,minutes:msg.minutes};
        if(meta.authorId){const author=accounts.db.prepare('SELECT id,name FROM students WHERE id=? AND disabled=0').get(String(meta.authorId));if(!author)throw Error('绑定的游戏作者账号不存在');meta.authorId=author.id;meta.author=author.name;}
        else{const matches=accounts.db.prepare('SELECT id,name FROM students WHERE name=? COLLATE NOCASE AND disabled=0 LIMIT 2').all(String(meta.author||'').trim());if(matches.length===1){meta.authorId=matches[0].id;meta.author=matches[0].name;}}
        client.arcadeUploads.set(uploadId,{meta,declared,started:Date.now()});ws.send(JSON.stringify({type:'admin_arcade_upload_ready',uploadId}));break;
      }
      case 'admin_arcade_upload_chunk': {
        if(!client.admin)break;const upload=client.arcadeUploads.get(String(msg.uploadId||''));if(!upload)throw Error('上传任务已过期');const rel=require('./lib/arcade.cjs').safeRel(msg.path),file=upload.declared.get(rel);if(!file)throw Error('未声明的游戏文件');const offset=Number(msg.offset)||0;if(offset!==file.received)throw Error('游戏文件上传顺序错误');const data=Buffer.from(String(msg.data||''),'base64');if(file.received+data.length>file.size)throw Error('游戏文件大小校验失败');if(!data.length||data.length>65536)throw Error('游戏分片大小无效');file.chunks.push(data);file.received+=data.length;ws.send(JSON.stringify({type:'admin_arcade_upload_chunk_ok',uploadId:msg.uploadId,path:rel,nextOffset:file.received}));break;
      }
      case 'admin_arcade_upload_finish': {
        if(!client.admin)break;const upload=client.arcadeUploads.get(String(msg.uploadId||''));if(!upload)throw Error('上传任务已过期');for(const [rel,file] of upload.declared)if(file.received!==file.size)throw Error('游戏文件尚未上传完整：'+rel);const files=[];let cover=null,coverName='';for(const [rel,file] of upload.declared){const data=Buffer.concat(file.chunks);if(rel==='__cover.png'||rel==='__cover.jpg'||rel==='__cover.webp'){cover=data;coverName=rel;continue;}files.push({path:rel,data});}const game=arcade.importGame({...upload.meta,files,cover,coverName});client.arcadeUploads.delete(String(msg.uploadId||''));publishArcade();ws.send(JSON.stringify({type:'admin_arcade_saved',id:game.id}));break;
      }
      case 'admin_points_adjust': {
        if(!client.admin)break;const userId=String(msg.userId||'');const amount=Number(msg.amount);if(!userId||!Number.isSafeInteger(amount)||amount===0)throw Error('请填写有效的积分变动');const eventId=String(msg.eventId||'');if(!/^[\w:-]{1,120}$/.test(eventId))throw Error('积分调整请求编号无效');const save=accounts.adjustPoints(userId,amount,String(msg.reason||(amount<0?'教师扣分':'教师补分')),eventId);for(const recipient of clients)if(recipient.account?.id===userId&&!recipient.account.mustChange)recipient.ws.send(JSON.stringify({type:'account_progress',progress:save}));ws.send(JSON.stringify({type:'admin_points_adjusted',userId,amount,save,eventId}));broadcastAdmin();break;
      }
      case 'admin_redemptions_list': {
        if(!client.admin)break;ws.send(JSON.stringify({type:'admin_redemptions',orders:accounts.orders(null,{status:msg.status||'pending'})}));break;
      }
      case 'admin_redemption_update': {
        if(!client.admin)break;const order=accounts.updateRedemption(msg.orderId,{status:msg.status,note:msg.note});ws.send(JSON.stringify({type:'admin_redemptions',orders:accounts.orders(null,{status:'pending'})}));for(const recipient of clients)if(recipient.account?.id===order.userId)recipient.ws.send(JSON.stringify({type:'account_progress',progress:accounts.getProgress(order.userId)}));broadcastSettings();broadcastAdmin();break;
      }
      case 'admin_competition_reward': {
        if(!client.admin)break;const className=String(msg.className||'').trim(),rows=String(msg.rows||'').trim().split(/\r?\n/);if(!className||!rows.length||!rows[0])throw Error('请选择班级并录入学号与名次');if(rows.length>1000)throw Error('一次最多1000名同学');const entries=rows.map(line=>{const [studentNo,rankText]=line.split(/[\t,，]+/).map(v=>v.trim());const rank=Number(rankText);if(!Number.isInteger(rank)||rank<1)throw Error('名次必须为正整数');const student=accounts.db.prepare('SELECT id FROM students WHERE class_name=? COLLATE NOCASE AND student_no=? COLLATE NOCASE AND disabled=0').get(className,studentNo);if(!student)throw Error(className+'中找不到学号 '+studentNo);return {userId:student.id,rank};});const rewarded=accounts.rewardCompetition(entries,msg.eventId||require('node:crypto').randomUUID());for(const item of rewarded){for(const recipient of clients)if(recipient.account?.id===item.userId)recipient.ws.send(JSON.stringify({type:'account_progress',progress:accounts.getProgress(item.userId)}));}ws.send(JSON.stringify({type:'admin_rewarded',count:rewarded.length}));broadcastAdmin();break;
      }
      case 'admin_close_room': {
        if (!client.admin) break;
        const target = rooms.get(msg.roomId);
        if (target) {
          broadcastRoom(target, {type:'room_closed', roomId:target.id});
          for (const c of clients) if (c.room === target.id) c.room = null;
          destroyRoom(target); broadcastAdmin();
        }
        break;
      }
      case 'admin_broadcast': {
        if (!client.admin) break;
        const text = String(msg.text || '').slice(0, 120);
        if (text) broadcastAll({ type: 'toast', msg: '老师公告：' + text, long: true });
        break;
      }

      /* ---- 内容库 / 快捷方式 ---- */
      case 'get_text': {
        const mode=msg.game==='moba'?'moba':msg.game==='defense'?'defense':msg.game==='practice'?'practice':'race';if(!gameConfig[mode]){ws.send(JSON.stringify({type:'game_locked',game:mode,msg:'老师暂未开放这个玩法'}));break;}
        const kind = LearningContent.normalizeMode(msg.kind);
        ws.send(JSON.stringify({ type: 'text', text: pickContent(kind,gradesFor(client.account?.className)), kind }));
        break;
      }
      case 'admin_content_add': {
        if (!client.admin) break;
        const text = String(msg.text || '').trim().slice(0, 200);
        const kind = ['cn', 'en', 'code'].includes(msg.kind) ? msg.kind : 'cn';
        if (text) {
          contentLib.push({ id: 'u' + genId(), kind, text, enabled: true });
          saveContent(); broadcastAdmin(); broadcastAll({ type: 'content', content: contentSummary() });
          ws.send(JSON.stringify({ type: 'toast', msg: '已添加到内容库' }));
        }
        break;
      }
      case 'admin_content_update': {
        if (!client.admin) break;
        const item = contentLib.find(c => c.id === msg.id);
        if (item) {
          item.text = String(msg.text || item.text).slice(0, 200) || item.text;
          if (['cn','en','code'].includes(msg.kind)) item.kind = msg.kind;
          if (typeof msg.enabled === 'boolean') item.enabled = msg.enabled;
          saveContent(); broadcastAdmin(); broadcastAll({ type: 'content', content: contentSummary() });
        }
        break;
      }
      case 'admin_content_remove': {
        if (!client.admin) break;
        contentLib = contentLib.filter(c => c.id !== msg.id);
        saveContent(); broadcastAdmin(); broadcastAll({ type: 'content', content: contentSummary() });
        break;
      }
      case 'admin_make_shortcut': {
        if (!client.admin) break;
        const url = `http://${lanIP()}:${PORT}/`;
        const file = path.join(desktopDir(), 'TypeHero-学生端.html');
        const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>TypeHero 学生端</title>
<style>body{font-family:"Microsoft YaHei",sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#f3f5f8;color:#1c2532}
a{background:#2457d6;color:#fff;text-decoration:none;padding:14px 30px;border-radius:8px;font-size:18px}</style></head>
<body><div><h2>TypeHero 打字英雄</h2><p>正在进入学生端…</p><a href="${url}">如未自动跳转，点击这里进入</a></div>
<script>location.replace(${JSON.stringify(url)});</script></body></html>`;
        try {
          fs.writeFileSync(file, html);
          ws.send(JSON.stringify({ type: 'toast', msg: '桌面快捷方式已生成：' + file, long: true }));
        } catch (e) {
          ws.send(JSON.stringify({ type: 'toast', msg: '生成失败：' + e.message, long: true }));
        }
        break;
      }
      case 'rename':
        if (client.account) {
          ws.send(JSON.stringify({ type: 'toast', msg: '学生姓名由老师管理' }));
          break;
        }
        client.name = String(msg.name || '').slice(0, 12) || client.name;
        if (room?.players.has(client.id)) room.players.get(client.id).name = client.name;
        if (room) sendRoomState(room);
        break;
      case 'create_room': {
        const game = msg.game === undefined ? 'race' : msg.game;
        if (!['race','siege'].includes(game)) return roomError(client,'此联机模式已移除或不支持，仅支持赛车和推塔');
        if (!battleEnabled || !gameConfig[game === 'siege' ? 'moba' : 'race']) return roomError(client,'老师已关闭此玩法或对战模式');
        if ((msg.name !== undefined && typeof msg.name !== 'string') ||
            (msg.maxPlayers !== undefined && !Number.isInteger(msg.maxPlayers)) ||
            (msg.withBots !== undefined && typeof msg.withBots !== 'boolean') ||
            (msg.map !== undefined && !Number.isInteger(msg.map)) ||
            (msg.textKind !== undefined && typeof msg.textKind !== 'string')) return roomError(client,'房间参数无效');
        if (room) leaveRoom(client);
        enterRoom(makeRoom(client,msg.name?.trim(),msg.maxPlayers,msg.withBots ?? (game === 'siege'),msg.textKind,msg.map,game,msg.laps),client);
        break;
      }
      case 'join_room': {
        const r = rooms.get(msg.roomId);
        if (!r) return roomError(client,'房间不存在或已解散');
        if (!battleEnabled || !gameConfig[r.game === 'siege' ? 'moba' : 'race']) return roomError(client,'老师已关闭此玩法或对战模式');
        if(r.cup){
          const refuse=msg=>ws.send(JSON.stringify({type:'cup_error',msg}));
          if(!client.account||client.guest)return refuse('请先登录学生账号');
          if(r.cup.className&&r.cup.className!==client.account.className)return refuse('本班未开放这场杯赛');
          if(r.status!=='waiting')return refuse('报名已结束');
          if([...r.players.values()].some(p=>p.accountId===client.account.id))return refuse('该学生已经报名');
          if(room)return refuse('请先退出当前房间');
        }
        if(r.status==='racing'&&r.grades?.some(g=>!gradesFor(client.account?.className).includes(g)))return roomError(client,'本局词库与班级范围不同');
        if (room === r) return roomError(client,'你已在此房间');
        if (r.locked) return roomError(client,'房间已锁定，暂不接受新玩家');
        if (r.status !== 'waiting' && !(r.game === 'race' && r.status === 'racing')) return roomError(client,'比赛已开始，请等待下一场。');
        if (r.players.size >= r.maxPlayers) return roomError(client,'房间已满');
        if (room) leaveRoom(client);
        enterRoom(r,client); break;
      }
      case 'leave_room':
        if (msg.roomId === undefined || msg.roomId === client.room) leaveRoom(client);
        break;
      case 'chat':
        if (room && typeof msg.text === 'string') broadcastRoom(room, { type:'chat', from:client.name, text:msg.text.slice(0,120), ts:Date.now() });
        break;
      case 'siege_input': {
        if(!gameConfig.moba){ws.send(JSON.stringify({type:'game_locked',game:'moba',msg:'老师已关闭推塔对战'}));break;}
        if(!room||room.game!=='siege'||room.status!=='racing'){ws.send(JSON.stringify({type:'siege_ack',error:'比赛尚未开始或已结束'}));break;}const result=room.siege.input(client.id,msg);ws.send(JSON.stringify({type:'siege_ack',...result}));break;
      }
      case 'siege_move': {
        if(!gameConfig.moba){ws.send(JSON.stringify({type:'game_locked',game:'moba',msg:'老师已关闭推塔对战'}));break;}
        if(!room||room.game!=='siege'||room.status!=='racing')break;
        const moved=room.siege.move(client.id,msg);if(moved.error)ws.send(JSON.stringify({type:'siege_move_ack',...moved}));break;
      }
      case 'siege_skill': {
        if(!gameConfig.moba){ws.send(JSON.stringify({type:'game_locked',game:'moba',msg:'老师已关闭推塔对战'}));break;}
        if(!room||room.game!=='siege'||room.status!=='racing')break;ws.send(JSON.stringify({type:'siege_skill_result',msg:room.siege.command(client.id,msg.key),self:room.siege.self(client.id),field:room.siege.field(client.id)}));break;
      }
      case 'progress': {
        if(!gameConfig.race){ws.send(JSON.stringify({type:'game_locked',game:'race',msg:'老师已关闭打字赛车'}));break;}
        if (!room || room.status !== 'racing' || room.game!=='race') return;
        const p = room.players.get(client.id);
        if (!p || p.finished || (msg.roomId !== undefined && msg.roomId !== room.id) ||
            (msg.round !== undefined && msg.round !== room.round) || !Number.isSafeInteger(msg.pos) || msg.pos < 0 ||
            !Number.isSafeInteger(msg.errors ?? 0) || msg.errors < 0) return;
        const now=Date.now(),errors=msg.errors??0;
        if(now>=room.startAt+Drive.limit(room.laps)||msg.pos<p.pos||errors<p.errors||
           msg.pos>Math.floor((now-p.joinedAt)/50)+6||errors>100000)return;
        Drive.input(p,now,room.laps,msg.pos,errors);
        break;
      }
    }} catch(error) { if(msg.type==='admin_arcade_upload_finish'||msg.type==='admin_arcade_upload_chunk')client.arcadeUploads.delete(String(msg.uploadId||''));ws.send(JSON.stringify({type:client.admin?'admin_account_error':msg.type.startsWith('arcade_')?'account_error':'toast',section:msg.type.startsWith('admin_version_')?'version':msg.type==='admin_classroom_update'?msg.section:msg.type.startsWith('admin_arcade_')||msg.type.startsWith('arcade_')?'arcade':msg.type==='admin_points_adjust'?'points':undefined,msg:error.message||'操作未完成，请稍后重试'})); }
  });

  ws.on('close', () => { leaveRoom(client);client.arcadeStartId=null; if(client.arcadeSession)arcade.end(client.arcadeSession.id); arcade.endClient(client.id); guestAccounts.deleteGuest(client.guestId); clients.delete(client); adminClients.delete(client); lobbyDirty = true;broadcastOnlineDevices(); });
  ws.on('error', () => { ws.close(); });
});

/* ---------------- HTTP 静态服务 ---------------- */
const MIME = { '.htm':'text/html; charset=utf-8','.wasm':'application/wasm','.ogg':'audio/ogg','.mp4':'video/mp4','.woff':'font/woff','.ttf':'font/ttf','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.webm':'video/webm', '.woff2':'font/woff2', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json':'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp':'image/webp', '.gif':'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wav':'audio/wav', '.mp3':'audio/mpeg' };
const server=http.createServer((req,res)=>serve(req,res,false));
const teacherServer=http.createServer((req,res)=>serve(req,res,true));
const teacherFiles=new Set(['admin.html','version-admin.js','cups.js','class-grades.js','admin.js','admin-accounts.js','teacher-shop.js','teacher-settings.js','classroom-admin.js','desk-admin.js','desk-admin.css','arcade-admin.js','admin.css','contact.jpg','wechat.png']);
function serve(req,res,teacher){
  res.setHeader('X-Typing-Arena-Version',require('./package.json').version);
  res.setHeader('X-Typing-Arena-Instance',require('node:crypto').createHash('sha256').update(__dirname.toLowerCase()).digest('hex').slice(0,16));
  res.setHeader('X-Typing-Arena-Teacher-LAN',TEACHER_HOST==='0.0.0.0'?'1':'0');
  let urlPath;
  try { urlPath = decodeURIComponent((req.url || '/').split('?')[0]); } catch { res.writeHead(400); return res.end('Bad Request'); }
  if (urlPath.includes('\0')) { res.writeHead(400); return res.end('Bad Request'); }
  if (urlPath.startsWith('/arcade/cover/')) {
    const id=urlPath.slice('/arcade/cover/'.length),row=arcade.get(id),file=row&&(arcade.coverPath(row)||path.join(PUBLIC_DIR,'assets/lobby/panda-logo.svg'));
    if(!file)return res.writeHead(404).end('Not Found');
    return fs.readFile(file,(err,data)=>{if(err)return res.writeHead(404).end('Not Found');res.writeHead(200,{'Content-Type':MIME[path.extname(file).toLowerCase()]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(data);});
  }
  if (urlPath.startsWith('/arcade/session/')) {
    const match=urlPath.match(/^\/arcade\/session\/([^/]+)\/(.+)$/),session=match&&arcade.getSession(match[1]);
    if(!match||!session)return res.writeHead(404).end('网吧游戏不存在或已结束');
    if(session.expires<=Date.now()){arcade.end(session.id);arcadeSendSessionExpired(session);return res.writeHead(410).end('网吧时长已结束');}
    if(session.teacher!==teacher)return res.writeHead(404).end();
    let rel;
    try{rel=require('./lib/arcade.cjs').safeRel(match[2]);}catch{return res.writeHead(403).end();}
    const root=path.resolve(session.dir),file=path.resolve(root,rel);
    if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
    return fs.stat(file,(err,stat)=>{
      if(err||!stat.isFile()||!arcade.getSession(session.id)||Date.now()>=session.expires)return res.writeHead(404).end();
      const ext=path.extname(file).toLowerCase(),html=/^\.html?$/.test(ext);
      if(html&&req.headers['sec-fetch-dest']&&req.headers['sec-fetch-dest']!=='iframe')return res.writeHead(403).end();
      const origin='http://'+String(req.headers.host||'').replace(/[^A-Za-z0-9.:[\]-]/g,'');
      const scope=origin+'/arcade/session/'+session.id+'/';
      const csp="default-src 'none'; img-src "+scope+" data: blob:; media-src "+scope+" data: blob:; font-src "+scope+" data:; style-src "+scope+" 'unsafe-inline'; script-src "+scope+" 'unsafe-inline' 'unsafe-eval' blob:; connect-src "+scope+"; form-action 'none'; base-uri "+scope+"; frame-ancestors 'self'; sandbox allow-scripts allow-pointer-lock";
      res.writeHead(200,{'Content-Type':MIME[ext]||'application/octet-stream','Content-Length':stat.size,
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store',
        'Content-Security-Policy':csp,...(html?{}:{'Access-Control-Allow-Origin':'null'})});
      const stream=fs.createReadStream(file);session.streams.add(stream);
      stream.once('close',()=>session.streams.delete(stream));res.once('close',()=>stream.destroy());
      stream.once('error',()=>res.destroy());stream.pipe(res);
    });
  }
  if(urlPath==='/')urlPath=teacher?'/admin.html':'/index.html';
  const resource=urlPath.slice(1);
  const privateAsset=teacher&&teacherFiles.has(resource);
  if(teacher&&!privateAsset&&!/^(?:[a-z-]+[.]css|student-import[.]js|fonts\/|assets\/)/.test(resource)){
    res.writeHead(404);return res.end();
  }
  const root=privateAsset?TEACHER_DIR:PUBLIC_DIR;
  const file=path.resolve(root,resource);
  if (!file.startsWith(root+path.sep)) { res.writeHead(403);return res.end(); }
  if(privateAsset)res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not Found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options':'nosniff', 'Cache-Control':'no-cache' });
    res.end(data);
  });
}
for(const listener of [server,teacherServer]){
  listener.on('upgrade',(req,socket,head)=>{
    if((listener===teacherServer||req.headers.origin==='null')&&req.headers.origin&&req.headers.origin!=='http://'+req.headers.host){
      socket.destroy();return;
    }
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
  });
}

let shuttingDown=false;
function shutdown(signal){
  if(shuttingDown)return;shuttingDown=true;console.log('[TypeHero 打字英雄] 正在安全关闭 ('+signal+')');
  versionManager.stop();
  for(const client of clients)if(client.ws?.readyState===1)client.ws.close(1001,'server shutdown');
  try{wss.close();}catch{}
  const force=setTimeout(()=>process.exit(1),2500);force.unref();
  teacherServer.close();
  server.close(()=>{try{accounts.close();}catch{}try{guestAccounts.close();}catch{}try{arcade.dispose();}catch{}clearTimeout(force);process.exit(0);});
}
process.once('SIGTERM',()=>shutdown('SIGTERM'));process.once('SIGINT',()=>shutdown('SIGINT'));
versionManager.start();
teacherServer.listen(TEACHER_PORT,TEACHER_HOST,()=>{
  console.log('[教师工作台] http://127.0.0.1:'+TEACHER_PORT+'/');
  if(TEACHER_HOST==='0.0.0.0')console.log('[教师工作台局域网] http://'+lanIP()+':'+TEACHER_PORT+'/');
});
server.listen(PORT, process.env.TYPEHERO_LOOPBACK==='1'?'127.0.0.1':undefined, () => {
  console.log(`[TypeHero 打字英雄] 已启动: http://localhost:${PORT}`);
  console.log('[课堂连接] 学生与教师机处于同一局域网，使用以下地址：');
  for (const addresses of Object.values(os.networkInterfaces())) for (const entry of addresses || []) if (entry.family === 'IPv4' && !entry.internal) console.log('  http://' + entry.address + ':' + server.address().port);
});

