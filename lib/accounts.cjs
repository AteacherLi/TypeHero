const {DatabaseSync}=require('./database.cjs');
const crypto=require('node:crypto');
const DEFAULT_INITIAL_PASSWORD='chunlei';
function initialPassword(){return DEFAULT_INITIAL_PASSWORD;}
const {promisify}=require('node:util');
const path=require('node:path');
const {yearOf,gradeShop,DEFAULT_CONFIG,syncShopInventory,shopWithStock}=require('./classroom.cjs');
const {farmMarket}=require('./farm-market.cjs');
const scrypt=promisify(crypto.scrypt);
const bounded=(value,min,max)=>Math.min(max,Math.max(min,Math.round(Number(value)||0)));
const integer=(value,label,min,max)=>{if(!Number.isSafeInteger(value)||value<min||value>max)throw new Error(`${label}范围无效`);return value;};
const tokenHash=token=>crypto.createHash('sha256').update(String(token)).digest('hex');
const FarmRules=require('../public/farm-rules.js');
const RewardRules=require('../public/reward-rules.js');
const PET_TYPES=Object.keys(FarmRules.pets);
class AccountStore{
  constructor(directory,options={}){
    this.now=options.now||Date.now;this.guardRoll=options.guardRoll||(()=>crypto.randomInt(100));this.configSource=options.config||DEFAULT_CONFIG;this.db=new DatabaseSync(options.memory?':memory:':path.join(directory,'students.sqlite'));
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    this.db.exec('CREATE TABLE IF NOT EXISTS students(id TEXT PRIMARY KEY,username TEXT UNIQUE COLLATE NOCASE,name TEXT NOT NULL,salt TEXT NOT NULL,hash TEXT NOT NULL,must_change INTEGER NOT NULL DEFAULT 1,disabled INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS saves(user_id TEXT PRIMARY KEY REFERENCES students(id),data TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,updated INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES students(id),expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS results(user_id TEXT NOT NULL REFERENCES students(id),event_id TEXT NOT NULL,data TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(user_id,event_id)); CREATE INDEX IF NOT EXISTS result_user_time ON results(user_id,at DESC); CREATE TABLE IF NOT EXISTS point_events(user_id TEXT NOT NULL REFERENCES students(id),event_id TEXT NOT NULL,amount INTEGER NOT NULL,reason TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(user_id,event_id)); CREATE TABLE IF NOT EXISTS inventory(item_id TEXT PRIMARY KEY,stock INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS redemptions(order_id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES students(id),item_id TEXT NOT NULL,cost INTEGER NOT NULL,title TEXT NOT NULL,status TEXT NOT NULL DEFAULT \'pending\',request_id TEXT,created INTEGER NOT NULL,updated INTEGER NOT NULL,note TEXT NOT NULL DEFAULT \'\'); CREATE UNIQUE INDEX IF NOT EXISTS redemption_request ON redemptions(user_id,request_id) WHERE request_id IS NOT NULL; CREATE INDEX IF NOT EXISTS redemption_user_time ON redemptions(user_id,created DESC); CREATE TABLE IF NOT EXISTS farm_steals(thief_id TEXT NOT NULL REFERENCES students(id),target_id TEXT NOT NULL REFERENCES students(id),crop_id TEXT NOT NULL,at INTEGER NOT NULL,amount INTEGER NOT NULL,PRIMARY KEY(thief_id,target_id,crop_id)); CREATE TABLE IF NOT EXISTS farm_steal_cooldowns(thief_id TEXT NOT NULL REFERENCES students(id),target_id TEXT NOT NULL REFERENCES students(id),at INTEGER NOT NULL,PRIMARY KEY(thief_id,target_id));');
    const sessionColumns=this.db.prepare('PRAGMA table_info(sessions)').all().map(c=>c.name);
    if(!sessionColumns.includes('device_id'))this.db.exec("ALTER TABLE sessions ADD COLUMN device_id TEXT NOT NULL DEFAULT ''");
    this.db.exec('CREATE INDEX IF NOT EXISTS session_user_device ON sessions(user_id,device_id,expires); CREATE TABLE IF NOT EXISTS device_login_limits(device_hash TEXT PRIMARY KEY,window_started INTEGER NOT NULL,switch_count INTEGER NOT NULL,last_user_id TEXT,blocked_until INTEGER NOT NULL DEFAULT 0,last_seen INTEGER NOT NULL);');
    const columns=this.db.prepare('PRAGMA table_info(students)').all().map(c=>c.name);
    if(!columns.includes('class_name'))this.db.exec("ALTER TABLE students ADD COLUMN class_name TEXT NOT NULL DEFAULT ''");
    if(!columns.includes('student_no'))this.db.exec("ALTER TABLE students ADD COLUMN student_no TEXT NOT NULL DEFAULT ''");
    if(!columns.includes('must_change'))this.db.exec("ALTER TABLE students ADD COLUMN must_change INTEGER NOT NULL DEFAULT 1");
    this.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS student_class_number ON students(class_name COLLATE NOCASE,student_no COLLATE NOCASE) WHERE student_no<>''");
    this.challenges=new Map();this.loginAttempts=new Map();this.dummySalt=crypto.randomBytes(16).toString('hex');
    this.db.exec('CREATE TABLE IF NOT EXISTS arcade_pending(game_id TEXT, author TEXT, spent INTEGER NOT NULL, PRIMARY KEY(game_id,author))');
    this._syncInventory();
  }
  _config(){const value=typeof this.configSource==='function'?this.configSource():this.configSource;return {...DEFAULT_CONFIG,...value,typingRequirements:{...DEFAULT_CONFIG.typingRequirements,...(value?.typingRequirements||{})},games:{...DEFAULT_CONFIG.games,...(value?.games||{})},rewards:{...DEFAULT_CONFIG.rewards,...(value?.rewards||{}),dailyFirst:{...DEFAULT_CONFIG.rewards.dailyFirst,...(value?.rewards?.dailyFirst||{})},regular:{...DEFAULT_CONFIG.rewards.regular,...(value?.rewards?.regular||{})},podium:[...(value?.rewards?.podium||DEFAULT_CONFIG.rewards.podium)]},farm:{...DEFAULT_CONFIG.farm,...(value?.farm||{}),cropPrices:{...DEFAULT_CONFIG.farm.cropPrices,...(value?.farm?.cropPrices||{})},cropRewards:{...DEFAULT_CONFIG.farm.cropRewards,...(value?.farm?.cropRewards||{})},cropYields:{...DEFAULT_CONFIG.farm.cropYields,...(value?.farm?.cropYields||{})}},runnerExchange:{...DEFAULT_CONFIG.runnerExchange,...(value?.runnerExchange||{})},shop:Array.isArray(value?.shop)?value.shop:[]};}
  _syncInventory(){syncShopInventory(this.db,this._config().shop);}
  _studentShop(id){
    const config=this._config();
    const name=id?this.db.prepare('SELECT class_name FROM students WHERE id=?').get(id)?.class_name:'';
    return gradeShop(config.shop,yearOf(config,name));
  }
  _publicShop(id){this._syncInventory();return shopWithStock(this.db,this._studentShop(id));}
  get count(){return this.db.prepare('SELECT count(*) AS n FROM students WHERE disabled=0').get().n;}
  publicUser(row){return {id:row.id,username:row.username,name:row.name,className:row.class_name||'',studentNo:row.student_no||row.username,mustChange:!!row.must_change};}
  renameStudent(userId,name){
    name=typeof name==='string'?name.trim():'';
    if(!name||name.length>30||/[\x00-\x1f]/.test(name))throw Error('姓名需为 1–30 字，不能包含控制字符');
    const row=this.db.prepare('UPDATE students SET name=? WHERE id=? AND disabled=0 RETURNING id,username,name,class_name,student_no,must_change').get(name,userId);
    if(!row)throw Error('账号不存在');
    return this.publicUser(row);
  }
  _deleteStudentRows(id){
    const user=this.db.prepare('SELECT id,username,name,class_name,student_no,must_change FROM students WHERE id=? AND disabled=0').get(id);
    if(!user)throw Error('账号不存在');
    if(String(user.username).startsWith('guest-'))throw Error('临时游客账号不能从教师名单中删除');
    const pending=this.db.prepare("SELECT item_id,count(*) AS n FROM redemptions WHERE user_id=? AND status='pending' GROUP BY item_id").all(id);
    for(const row of pending)this.db.prepare('UPDATE inventory SET stock=stock+? WHERE item_id=?').run(row.n,row.item_id);
    for(const table of ['sessions','results','point_events','redemptions','saves'])this.db.prepare(`DELETE FROM ${table} WHERE user_id=?`).run(id);
    for(const table of ['farm_steals','farm_steal_cooldowns'])this.db.prepare(`DELETE FROM ${table} WHERE thief_id=? OR target_id=?`).run(id,id);
    this.db.prepare('DELETE FROM students WHERE id=?').run(id);
    this.challenges.delete(id);
    return {...this.publicUser(user),className:user.class_name||'',studentNo:user.student_no||user.username};
  }
  deleteStudent(userId){
    userId=String(userId||'').trim();if(!userId)throw Error('账号编号无效');
    this.db.exec('BEGIN IMMEDIATE');
    try{const user=this._deleteStudentRows(userId);this.db.exec('COMMIT');return user;}
    catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  deleteClass(className){
    className=typeof className==='string'?className.trim():'';
    if(!className||className.length>40||/[\x00-\x1f]/.test(className))throw Error('班级名称无效');
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const rows=this.db.prepare("SELECT id FROM students WHERE class_name=? AND disabled=0 ORDER BY student_no,username").all(className);
      if(!rows.length)throw Error('班级不存在或没有学生账号');
      const users=rows.map(row=>this._deleteStudentRows(row.id));
      this.db.exec('COMMIT');return {className,users,count:users.length};
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  classes(){return this.db.prepare("SELECT DISTINCT class_name FROM students WHERE disabled=0 AND class_name<>'' ORDER BY class_name").all().map(r=>r.class_name);}
  createGuest(){const id=crypto.randomUUID();this.db.prepare('INSERT INTO students(id,username,name,salt,hash,created) VALUES(?,?,?,?,?,?)').run(id,'guest-'+id,'游客','guest','guest',this.now());this.db.prepare('INSERT INTO saves(user_id,data,updated) VALUES(?,?,?)').run(id,JSON.stringify(this.emptySave()),this.now());return id;}
  deleteGuest(id){
    if(!id)return;
    const guest=this.db.prepare('SELECT username,salt,hash FROM students WHERE id=?').get(id);
    if(!guest)return;
    if(!guest.username.startsWith('guest-')||guest.salt!=='guest'||guest.hash!=='guest')throw new Error('只能清理游客账号');
    this.db.exec('BEGIN IMMEDIATE');
    try{
      for(const table of ['sessions','results','point_events','redemptions','saves'])this.db.prepare(`DELETE FROM ${table} WHERE user_id=?`).run(id);
      for(const table of ['farm_steals','farm_steal_cooldowns'])this.db.prepare(`DELETE FROM ${table} WHERE thief_id=? OR target_id=?`).run(id,id);
      this.db.prepare('DELETE FROM students WHERE id=?').run(id);
      this.db.exec('COMMIT');this.challenges.delete(id);
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  async importStudents(rows){
    rows=require('../public/student-import.js').validate(rows);const prepared=[];
    for(let i=0;i<rows.length;i+=4)prepared.push(...await Promise.all(rows.slice(i,i+4).map(async row=>{
      const old=this.db.prepare('SELECT id FROM students WHERE class_name=? COLLATE NOCASE AND student_no=? COLLATE NOCASE').get(row.className,row.studentNo);if(old)return {...row,existing:true};
      const username='C'+crypto.createHash('sha256').update(row.className.toLowerCase()).digest('hex').slice(0,12)+'_'+crypto.createHash('sha256').update(row.studentNo.toLowerCase()).digest('hex').slice(0,12);
      const password=initialPassword(),salt=crypto.randomBytes(16).toString('hex');return {...row,id:crypto.randomUUID(),username,password,salt,hash:await this.password(password,salt)};
    })));
    const created=[],existing=[];this.db.exec('BEGIN IMMEDIATE');try{for(const row of prepared){
      const old=this.db.prepare('SELECT * FROM students WHERE class_name=? COLLATE NOCASE AND student_no=? COLLATE NOCASE').get(row.className,row.studentNo);
      if(old){this.db.prepare('UPDATE students SET name=? WHERE id=?').run(row.name,old.id);existing.push({className:row.className,name:row.name,studentNo:row.studentNo,username:old.username});continue;}
      this.db.prepare('INSERT INTO students(id,username,name,salt,hash,class_name,student_no,created) VALUES(?,?,?,?,?,?,?,?)').run(row.id,row.username,row.name,row.salt,row.hash,row.className,row.studentNo,this.now());
      this.db.prepare('INSERT INTO saves(user_id,data,updated) VALUES(?,?,?)').run(row.id,JSON.stringify(this.emptySave()),this.now());
      created.push({id:row.id,username:row.username,className:row.className,name:row.name,studentNo:row.studentNo,password:row.password});
    }this.db.exec('COMMIT');return {created,existing};}catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  async password(password,salt){return (await scrypt(String(password),salt,32,{N:16384,r:8,p:1,maxmem:64*1024*1024})).toString('hex');}
  async create(username,name,password){
    username=String(username||'').trim().slice(0,32);name=String(name||username).trim().slice(0,30);
    if(!/^[A-Za-z0-9_-]{1,32}$/.test(username))throw new Error('账号只能使用字母、数字、下划线和短横线');
    if(this.db.prepare('SELECT id FROM students WHERE username=?').get(username))return null;
    const initial=password||initialPassword(),salt=crypto.randomBytes(16).toString('hex'),hash=await this.password(initial,salt),id=crypto.randomUUID();
    this.db.prepare('INSERT INTO students(id,username,name,salt,hash,created) VALUES(?,?,?,?,?,?)').run(id,username,name,salt,hash,this.now());
    this.db.prepare('INSERT INTO saves(user_id,data,updated) VALUES(?,?,?)').run(id,JSON.stringify(this.emptySave()),this.now());
    return {id,username,name,password:initial};
  }
  async provision(rows){const created=[],existing=[];for(let i=0;i<rows.length;i+=4){const batch=await Promise.all(rows.slice(i,i+4).map(r=>this.create(r.id||r.username,r.name)));batch.forEach((account,j)=>account?created.push(account):existing.push(rows[i+j].id||rows[i+j].username));}return {created,existing};}
  _deviceKey(deviceId){
    const value=String(deviceId||'').trim().toLowerCase();
    if(!value)return '';
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value))throw new Error('设备标识无效，请刷新页面后重新登录');
    return tokenHash(value);
  }
  _recordDeviceLogin(deviceKey,userId){
    if(!deviceKey)return;
    const now=this.now(),windowMs=5*60*1000,blockMs=5*60*1000;
    let blockedUntil=0;
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const row=this.db.prepare('SELECT * FROM device_login_limits WHERE device_hash=?').get(deviceKey);
      if(row?.blocked_until>now)blockedUntil=row.blocked_until;
      else if(!row||now-row.window_started>=windowMs){
        this.db.prepare('INSERT INTO device_login_limits(device_hash,window_started,switch_count,last_user_id,blocked_until,last_seen) VALUES(?,?,0,?,0,?) ON CONFLICT(device_hash) DO UPDATE SET window_started=excluded.window_started,switch_count=0,last_user_id=excluded.last_user_id,blocked_until=0,last_seen=excluded.last_seen').run(deviceKey,now,userId,now);
      }else{
        const changed=!!row.last_user_id&&row.last_user_id!==userId,nextCount=row.switch_count+(changed?1:0);
        if(changed&&nextCount>3){
          blockedUntil=now+blockMs;
          this.db.prepare('UPDATE device_login_limits SET blocked_until=?,last_seen=? WHERE device_hash=?').run(blockedUntil,now,deviceKey);
        }else this.db.prepare('UPDATE device_login_limits SET switch_count=?,last_user_id=?,last_seen=? WHERE device_hash=?').run(nextCount,userId,now,deviceKey);
      }
      this.db.exec('COMMIT');
    }catch(error){try{this.db.exec('ROLLBACK');}catch{}throw error;}
    if(blockedUntil){const error=new Error('这台设备切换学生账号过于频繁，已暂停登录 5 分钟，请稍后再试');error.retryAt=blockedUntil;throw error;}
  }
  async login(username,password,rateKey='local',className='',deviceId=''){
    const deviceKey=this._deviceKey(deviceId);
    const key=String(rateKey).slice(0,100),attempts=this.loginAttempts.get(key)||{count:0,until:0};
    if(attempts.until>this.now())throw new Error('尝试次数过多，请稍后再试');
    username=String(username||'').trim().slice(0,32);className=String(className||'').trim().slice(0,40);
    const matches=className?this.db.prepare('SELECT * FROM students WHERE (student_no=? COLLATE NOCASE OR username=? COLLATE NOCASE) AND class_name=? COLLATE NOCASE AND disabled=0').all(username,username,className):this.db.prepare('SELECT * FROM students WHERE (username=? COLLATE NOCASE OR student_no=? COLLATE NOCASE) AND disabled=0').all(username,username);
    if(matches.length>1)throw Error('学号在多个班级中存在，请先选择班级');let row=matches[0];
    const supplied=String(password||'').slice(0,200);
    let hash=await this.password(supplied,row?.salt||this.dummySalt);
    let okay=!!row&&crypto.timingSafeEqual(Buffer.from(hash,'hex'),Buffer.from(row.hash,'hex'));
    // Pending initial credentials are always the classroom-wide password.
    if(row?.must_change&&supplied!==DEFAULT_INITIAL_PASSWORD)okay=false;
    // Upgrade old, still-unmodified student accounts lazily. This avoids a
    // long synchronous scrypt migration during startup for large class lists.
    if(row&&!okay&&row.must_change&&supplied===DEFAULT_INITIAL_PASSWORD){
      const priorSalt=row.salt,priorHash=row.hash;
      const salt=crypto.randomBytes(16).toString('hex');
      hash=await this.password(supplied,salt);
      const changed=this.db.prepare('UPDATE students SET salt=?,hash=? WHERE id=? AND must_change=1 AND salt=? AND hash=?').run(salt,hash,row.id,priorSalt,priorHash);
      if(changed.changes){row.salt=salt;row.hash=hash;okay=true;}
      else{
        row=this.db.prepare('SELECT * FROM students WHERE id=? AND disabled=0').get(row.id);
        hash=await this.password(supplied,row?.salt||this.dummySalt);
        okay=!!row&&crypto.timingSafeEqual(Buffer.from(hash,'hex'),Buffer.from(row.hash,'hex'));
      }
    }
    if(!okay){attempts.count++;if(attempts.count>=8){attempts.until=this.now()+60000;attempts.count=0;}this.loginAttempts.set(key,attempts);throw new Error('账号或密码不正确');}
    this._recordDeviceLogin(deviceKey,row.id);
    this.loginAttempts.delete(key);const token=crypto.randomBytes(32).toString('hex');this.db.exec('BEGIN IMMEDIATE');
    try{
      this.db.prepare('DELETE FROM sessions WHERE expires<?').run(this.now());
      if(deviceKey)this.db.prepare('DELETE FROM sessions WHERE user_id=? AND device_id<>?').run(row.id,deviceKey);
      else this.db.prepare('DELETE FROM sessions WHERE user_id=?').run(row.id);
      this.db.prepare('INSERT INTO sessions(token_hash,user_id,expires,device_id) VALUES(?,?,?,?)').run(tokenHash(token),row.id,this.now()+7*86400000,deviceKey);
      this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
    return {token,user:this.publicUser(row),save:this.load(row.id)};
  }
  resume(token,deviceId=''){
    if(typeof token!=='string'||token.length!==64)return null;
    const deviceKey=this._deviceKey(deviceId),hash=tokenHash(token);
    let row=this.db.prepare('SELECT students.*,sessions.device_id AS session_device_id FROM students JOIN sessions ON students.id=sessions.user_id WHERE token_hash=? AND expires>? AND disabled=0').get(hash,this.now());
    if(!row)return null;
    if(row.session_device_id&&row.session_device_id!==deviceKey)return null;
    if(deviceKey&&!row.session_device_id){
      this.db.exec('BEGIN IMMEDIATE');
      try{
        const current=this.db.prepare('SELECT user_id,device_id,expires FROM sessions WHERE token_hash=?').get(hash);
        if(!current||current.expires<=this.now()||(current.device_id&&current.device_id!==deviceKey)){this.db.exec('ROLLBACK');return null;}
        this.db.prepare('UPDATE sessions SET device_id=? WHERE token_hash=? AND device_id=\'\'').run(deviceKey,hash);
        this.db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>? AND device_id<>?').run(row.id,hash,deviceKey);
        this.db.exec('COMMIT');
      }catch(error){try{this.db.exec('ROLLBACK');}catch{}throw error;}
    }
    return {user:this.publicUser(row),save:this.load(row.id)};
  }
  logout(token){if(token)this.db.prepare('DELETE FROM sessions WHERE token_hash=?').run(tokenHash(token));}
  logoutDevice(userId,deviceId){const deviceKey=this._deviceKey(deviceId);if(!userId||!deviceKey)return 0;return this.db.prepare('DELETE FROM sessions WHERE user_id=? AND device_id=?').run(userId,deviceKey).changes;}
  async reset(userId){const initial=initialPassword(),salt=crypto.randomBytes(16).toString('hex'),hash=await this.password(initial,salt);const row=this.db.prepare('SELECT * FROM students WHERE id=?').get(userId);if(!row)throw new Error('账号不存在');this.db.prepare('UPDATE students SET hash=?,salt=?,must_change=1 WHERE id=?').run(hash,salt,userId);this.db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);return {...this.publicUser(row),mustChange:true,password:initial};}
  async changePassword(userId,oldPassword,newPassword){
    const nextPassword=String(newPassword||'');
    if(nextPassword.length<6||nextPassword.length>80)throw new Error('新密码需为 6–80 位');
    const row=this.db.prepare('SELECT * FROM students WHERE id=?').get(userId);
    if(!row)throw new Error('账号不存在');
    if(nextPassword===DEFAULT_INITIAL_PASSWORD)throw new Error('新密码不能继续使用初始密码');
    if(row.must_change&&String(oldPassword)!==DEFAULT_INITIAL_PASSWORD)throw new Error('初始密码已统一，请使用 chunlei 登录并修改');
    let hash=await this.password(oldPassword,row.salt);
    let valid=crypto.timingSafeEqual(Buffer.from(hash,'hex'),Buffer.from(row.hash,'hex'));
    // Active sessions and token resumes may reach the mandatory-change dialog
    // before a fresh password login has performed the lazy legacy migration.
    if(!valid&&row.must_change&&String(oldPassword)===DEFAULT_INITIAL_PASSWORD){
      const upgraded=this.db.prepare('UPDATE students SET hash=? WHERE id=? AND must_change=1 AND salt=? AND hash=?').run(hash,userId,row.salt,row.hash);
      valid=!!upgraded.changes;
      if(!valid){
        const current=this.db.prepare('SELECT salt,hash,must_change FROM students WHERE id=?').get(userId);
        if(current?.must_change){hash=await this.password(oldPassword,current.salt);valid=crypto.timingSafeEqual(Buffer.from(hash,'hex'),Buffer.from(current.hash,'hex'));}
      }
    }
    if(!valid)throw new Error('原密码不正确');
    const salt=crypto.randomBytes(16).toString('hex'),next=await this.password(nextPassword,salt);
    this.db.prepare('UPDATE students SET hash=?,salt=?,must_change=0 WHERE id=?').run(next,salt,userId);
    this.db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
    return true;
  }
  list(){return this.db.prepare('SELECT id,username,name,class_name,student_no,must_change,created FROM students WHERE disabled=0 ORDER BY class_name,student_no,username LIMIT 10000').all().map(r=>({...this.publicUser(r),created:r.created}));}
  emptySave(){return {version:3,lessons:{},battleLevel:1,points:{balance:0,earned:0},runnerCoins:0,achievements:[],pointLedger:[],farm:{coins:24,harvests:0,landCount:1,plots:[null],wateringCans:0,wateringCanTier:0,fertilizer:0,inventory:{pasture:0,carrot:0,wheat:0,berry:0},bank:{savings:0,lastInterestAt:this.now(),shares:0,costBasis:0},skin:false,pet:false,petType:null,pets:[]},best:{},totalChars:0};}
  _normalizeSave(data){
    let changed=false;
    if(!data||typeof data!=='object')data=this.emptySave(),changed=true;
    if(!data.lessons||typeof data.lessons!=='object')data.lessons={},changed=true;
    if(!data.best||typeof data.best!=='object')data.best={},changed=true;
    if(!Number.isSafeInteger(data.runnerCoins)||data.runnerCoins<0)data.runnerCoins=0,changed=true;
    if(!Array.isArray(data.achievements))data.achievements=[],changed=true;
    if(!Array.isArray(data.pointLedger))data.pointLedger=[],changed=true;
    if(!data.points||typeof data.points!=='object')data.points={balance:0,earned:0},changed=true;
    data.points.balance=Math.max(-1000000000,Math.min(1000000000,Number.isFinite(Number(data.points.balance))?Number(data.points.balance):0));data.points.earned=Math.max(0,Number(data.points.earned)||0);
    if(!data.farm||typeof data.farm!=='object')data.farm={coins:24,harvests:0,plots:[null]},changed=true;
    if(!Array.isArray(data.farm.plots))data.farm.plots=[null],changed=true;
    const validLand=Number.isInteger(data.farm.landCount)?data.farm.landCount:data.farm.plots.length;
    const count=Math.max(1,Math.min(FarmRules.maxLand,validLand));
    if(data.farm.landCount!==count){data.farm.landCount=count;changed=true;}
    if(data.farm.plots.length!==count){
      data.farm.plots=Array.from({length:count},(_,i)=>data.farm.plots[i]??null);
      changed=true;
    }
    // Older crops predate the per-planting identifier used by theft records.
    for(const plot of data.farm.plots)if(plot&&!plot.cropId){plot.cropId=crypto.randomUUID();changed=true;}
    for(const plot of data.farm.plots)if(plot&&(!Number.isFinite(Number(plot.wateredUntil))||Number(plot.wateredUntil)<0)){plot.wateredUntil=0;changed=true;}
    if(!Number.isFinite(data.farm.coins))data.farm.coins=24,changed=true;
    if(!Number.isFinite(data.farm.harvests))data.farm.harvests=0,changed=true;
    if(!Number.isInteger(data.farm.wateringCans))data.farm.wateringCans=0,changed=true;
    if(!Number.isSafeInteger(data.farm.wateringCanTier)||data.farm.wateringCanTier<0||data.farm.wateringCanTier>3)data.farm.wateringCanTier=0,changed=true;
    if(!Number.isSafeInteger(data.farm.fertilizer)||data.farm.fertilizer<0||data.farm.fertilizer>999)data.farm.fertilizer=0,changed=true;
    if(!data.farm.inventory||typeof data.farm.inventory!=='object'||Array.isArray(data.farm.inventory))data.farm.inventory={pasture:0,carrot:0,wheat:0,berry:0},changed=true;
    for(const seed of FarmRules.cropIds)if(!Number.isSafeInteger(data.farm.inventory[seed])||data.farm.inventory[seed]<0)data.farm.inventory[seed]=0,changed=true;
    if(!data.farm.bank||typeof data.farm.bank!=='object')data.farm.bank={savings:0,lastInterestAt:this.now(),shares:0,costBasis:0},changed=true;
    for(const key of ['savings','shares','costBasis'])if(!Number.isFinite(data.farm.bank[key])||data.farm.bank[key]<0)data.farm.bank[key]=0,changed=true;
    if(!Number.isFinite(data.farm.bank.lastInterestAt)||data.farm.bank.lastInterestAt<=0)data.farm.bank.lastInterestAt=this.now(),changed=true;
    if(typeof data.farm.skin!=='boolean')data.farm.skin=false,changed=true;
    // Keep the original boolean guard flag for older clients.
    const farm=data.farm;
    const pets=Array.isArray(farm.pets)?[...new Set(farm.pets.filter(type=>PET_TYPES.includes(type)))]:[];
    const active=PET_TYPES.includes(farm.petType)?farm.petType:pets[0]||(farm.pet===true?'dog':null);
    if(active&&!pets.includes(active))pets.push(active);
    if(farm.pet!==!!active||farm.petType!==active||!Array.isArray(farm.pets)||farm.pets.length!==pets.length||pets.some((type,i)=>farm.pets[i]!==type)){
      farm.pet=!!active;farm.petType=active;farm.pets=pets;changed=true;
    }
    if(!Number.isInteger(data.totalChars))data.totalChars=0,changed=true;
    if(!Number.isInteger(data.gameWins))data.gameWins=0,changed=true;
    data.runnerCoins=Math.min(100000000,Math.max(0,data.runnerCoins));
    data.version=Math.max(3,Number(data.version)||3);
    return {data,changed};
  }
  _rawSave(id){const row=this.db.prepare('SELECT data,revision,updated FROM saves WHERE user_id=?').get(id);if(!row)throw new Error('存档不存在');return row;}
  _writeSave(id,data){this.db.prepare('UPDATE saves SET data=?,revision=revision+1,updated=? WHERE user_id=?').run(JSON.stringify(data),this.now(),id);}
  load(id){const row=this._rawSave(id),normalized=this._normalizeSave(JSON.parse(row.data)),data=normalized.data;if(normalized.changed)this.db.prepare('UPDATE saves SET data=?,updated=? WHERE user_id=?').run(JSON.stringify(data),this.now(),id);const day=new Date(this.now()).toISOString().slice(0,10);return {...data,activityRewards:this.activityRewards(id),runnerExchangeAvailable:!this.db.prepare('SELECT 1 FROM point_events WHERE user_id=? AND event_id=?').get(id,'runner-exchange:'+day),farm:{...data.farm,...this._farmView(id,data,true)},shop:this._publicShop(id),revision:row.revision,updated:row.updated,records:this.db.prepare('SELECT data FROM results WHERE user_id=? ORDER BY at DESC LIMIT 200').all(id).map(r=>JSON.parse(r.data)),serverNow:this.now()};}
  getProgress(id){return this.load(id);}
  _awardInTx(id,data,amount,reason,eventId){
    amount=integer(amount,'积分',0,10000000);if(!amount)return false;eventId=String(eventId||crypto.randomUUID()).slice(0,120);
    if(this.db.prepare('SELECT 1 FROM point_events WHERE user_id=? AND event_id=?').get(id,eventId))return false;
    const at=this.now();this.db.prepare('INSERT INTO point_events(user_id,event_id,amount,reason,at) VALUES(?,?,?,?,?)').run(id,eventId,amount,String(reason||'奖励').slice(0,120),at);data.points.balance+=amount;data.points.earned+=amount;data.pointLedger.unshift({at,amount,reason:String(reason||'奖励').slice(0,120),eventId});data.pointLedger=data.pointLedger.slice(0,500);return true;
  }
  _achievement(data,id,title){if(data.achievements.some(item=>item.id===id))return false;data.achievements.push({id,title,at:this.now()});return true;}
  awardPoints(id,input={}){if(!input||typeof input!=='object')throw new Error('奖励参数无效');const amount=integer(input.amount,'amount',1,10000000),reason=String(input.reason||'教师奖励').trim().slice(0,120);if(!reason)throw new Error('reason不能为空');this.db.exec('BEGIN IMMEDIATE');try{const row=this._rawSave(id),data=this._normalizeSave(JSON.parse(row.data)).data;this._awardInTx(id,data,amount,reason,input.eventId);this._writeSave(id,data);this.db.exec('COMMIT');return this.load(id);}catch(error){this.db.exec('ROLLBACK');throw error;}}
  adjustPoints(id,amount,reason='教师扣分',eventId){
    amount=integer(amount,'积分变动',-10000000,10000000);if(!amount)throw Error('积分变动不能为0');reason=String(reason||'积分变动').trim().slice(0,120)||'积分变动';eventId=String(eventId||crypto.randomUUID()).slice(0,120);
    this.db.exec('BEGIN IMMEDIATE');try{
      if(this.db.prepare('SELECT 1 FROM point_events WHERE user_id=? AND event_id=?').get(id,eventId)){this.db.exec('COMMIT');return this.load(id);}
      const row=this._rawSave(id),data=this._normalizeSave(JSON.parse(row.data)).data,before=data.points.balance;
      data.points.balance=Math.max(-1000000000,Math.min(1000000000,before+amount));const applied=data.points.balance-before;
      this.db.prepare('INSERT INTO point_events(user_id,event_id,amount,reason,at) VALUES(?,?,?,?,?)').run(id,eventId,applied,reason,this.now());
      data.pointLedger.unshift({at:this.now(),amount:applied,reason,eventId});data.pointLedger=data.pointLedger.slice(0,500);if(applied>0)data.points.earned+=applied;
      this._writeSave(id,data);this.db.exec('COMMIT');return this.load(id);
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  // Each point spent is exactly one tenth of a royalty point. Carry across
  // games and sessions; never round each purchase independently.
  _payAuthor(authorId,game,spent){
    const data=this._normalizeSave(JSON.parse(this._rawSave(authorId).data)).data;
    const total=(data.royaltyTenths||0)+spent,amount=Math.floor(total/10);
    data.royaltyTenths=total%10;
    data.royaltyPaid=(data.royaltyPaid||0)+amount;
    if(amount)this._awardInTx(authorId,data,amount,'游戏分成 10% · '+game.title,'royalty:'+crypto.randomUUID());
    this._writeSave(authorId,data);
    return amount;
  }
  pendingSpend(game){
    return this.db.prepare('SELECT spent FROM arcade_pending WHERE game_id=? AND author=?').get(game.id,game.author)?.spent||0;
  }
  settleAuthor(game,authorId){
    if(!authorId||!this.pendingSpend(game))return 0;
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const row=this.db.prepare('DELETE FROM arcade_pending WHERE game_id=? AND author=? RETURNING spent').get(game.id,game.author);
      const amount=row?this._payAuthor(authorId,game,row.spent):0;
      this.db.exec('COMMIT');return amount;
    }catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  // Clock time keeps running when the student leaves. Reopening the same
  // title before the deadline restores the ticket without charging again.
  arcadePass(id,game,{free,renew,requestId,expires=0,resume=false,authorId=null}){
    const now=this.now(),key=game.id;
    const event='arcade:'+requestId;
    let deadline,royalty=0,charged=false;
    const save=this.mutate(id,data=>{
      const tickets=data.arcadeTickets=Object.fromEntries(
        Object.entries(data.arcadeTickets||{}).filter(([,end])=>Number.isSafeInteger(end)&&end>now));
      const paidUntil=Object.hasOwn(tickets,key)?tickets[key]:0;
      if(free||game.price===0||id===authorId){deadline=Math.max(now,renew?expires:0)+game.minutes*60000;return;}
      if(resume&&!paidUntil)throw Error('已购时长已到期，请重新兑换');
      if(paidUntil&&!renew){deadline=paidUntil;return;}
      if(renew&&(!paidUntil||expires!==paidUntil))throw Error('时长已更新，请重新进入游戏');
      if(this.db.prepare('SELECT 1 FROM point_events WHERE user_id=? AND event_id=?').get(id,event))throw Error('请勿重复提交');
      if(data.points.balance<game.price)throw Error('积分不足，无法兑换网吧时长');
      const reason=(renew?'续费':'上机')+' · '+game.title+' · '+game.minutes+' 分钟';
      this.db.prepare('INSERT INTO point_events(user_id,event_id,amount,reason,at) VALUES(?,?,?,?,?)').run(id,event,-game.price,reason,now);
      data.points.balance-=game.price;
      data.pointLedger.unshift({at:now,amount:-game.price,reason,eventId:event});
      data.pointLedger.length=Math.min(500,data.pointLedger.length);
      charged=true;
      if(authorId)royalty=this._payAuthor(authorId,game,game.price);
      else if(game.author)this.db.prepare('INSERT INTO arcade_pending(game_id,author,spent) VALUES(?,?,?) ON CONFLICT(game_id,author) DO UPDATE SET spent=spent+excluded.spent').run(key,game.author,game.price);
      deadline=tickets[key]=(paidUntil||now)+game.minutes*60000;
    });
    return {save,deadline,royalty,charged};
  }
  activityRewards(id,now=this.now()){
    const current=RewardRules.day(now),completed=Object.fromEntries(RewardRules.categories.map(game=>[game,false]));
    const rows=this.db.prepare(`SELECT DISTINCT json_extract(data,'$.reward.category') AS category FROM results
      WHERE user_id=? AND at>=? AND at<? AND json_extract(data,'$.reward.kind')='dailyFirst'`).all(id,current.start,current.nextResetAt);
    for(const row of rows)if(RewardRules.categories.includes(row.category))completed[row.category]=true;
    // Carry forward an already-awarded daily bonus from pre-5.2.3 so an
    // upgrade in the middle of a day cannot grant a second daily-first bonus.
    const legacy=this.db.prepare("SELECT event_id FROM point_events WHERE user_id=? AND at>=? AND at<? AND event_id LIKE 'daily-game:%'").all(id,current.start,current.nextResetAt);
    for(const row of legacy){const game=row.event_id.split(':')[1];if(RewardRules.categories.includes(game))completed[game]=true;}
    return {day:current.day,nextResetAt:current.nextResetAt,completed};
  }
  record(id,result){
    result={...result,type:result.resultType||result.type};
    const eventId=String(result.eventId||crypto.randomUUID()).slice(0,80);
    const type=['practice','moba','race','defense','siege'].includes(result.type)?result.type:'practice',lesson=Number.isInteger(result.lesson)&&result.lesson>=0&&result.lesson<8?result.lesson:-1;
    const clean={at:this.now(),title:String(result.title||'打字练习').slice(0,60),type,cpm:bounded(result.cpm,0,600),acc:bounded(result.acc,0,100),chars:bounded(result.chars,0,type==='defense'?Number.MAX_SAFE_INTEGER:5000),lesson,win:!!result.win,level:bounded(result.level,1,3)};
    if(type==='defense'){Object.assign(clean,{mode:result.mode==='en'?'en':'zh',distance:bounded(result.distance,0,Number.MAX_SAFE_INTEGER),coins:bounded(result.coins,0,Number.MAX_SAFE_INTEGER),bestCombo:bounded(result.bestCombo,0,Number.MAX_SAFE_INTEGER)});clean.runnerCoinsEarned=Math.min(clean.coins,bounded(result.runnerCoinReward,0,Number.MAX_SAFE_INTEGER),Math.floor(clean.distance/6));}
    this.db.exec('BEGIN IMMEDIATE');try{
      if(this.db.prepare('SELECT 1 FROM results WHERE user_id=? AND event_id=?').get(id,eventId)){this.db.exec('COMMIT');return this.load(id);}
      const saved=this._normalizeSave(JSON.parse(this._rawSave(id).data)).data;
      saved.totalChars=Math.min(10000000,saved.totalChars+clean.chars);saved.best[clean.type]=Math.max(saved.best[clean.type]||0,clean.cpm);
      saved.runnerCoins=Math.min(100000000,saved.runnerCoins+(clean.runnerCoinsEarned||0));
      const quality=RewardRules.qualifies(clean,this._config().typingRequirements),category=RewardRules.category(type);
      if(type==='practice'&&lesson>=0&&quality){
        const key=String(lesson),old=saved.lessons[key]||{completions:0,bestCPM:0,bestAccuracy:0};
        saved.lessons[key]={completions:old.completions+1,bestCPM:Math.max(old.bestCPM,clean.cpm),bestAccuracy:Math.max(old.bestAccuracy,clean.acc)};
        this._achievement(saved,`lesson-${key}`,`课程 ${lesson+1} 首次完成`);
        if(lesson===0)this._achievement(saved,'tutorial-first','新手第一课');
        if(Array.from({length:8},(_,i)=>saved.lessons[String(i)]?.completions>0).every(Boolean))this._achievement(saved,'tutorial-complete','八课教程完成');
      }
      if(quality&&category){
        const daily=this.activityRewards(id,clean.at),regular=daily.completed[category];
        const amount=RewardRules.amount(this._config().rewards,category,regular),pointId='activity:'+eventId;
        const applied=this._awardInTx(id,saved,amount,RewardRules.names[category]+(regular?' · 常规完成':' · 每日首次完成'),pointId);
        clean.reward={category,day:daily.day,kind:regular?'regular':'dailyFirst',amount:applied?amount:0,eventId:pointId};
      }
      if(saved.totalChars>=1000)this._achievement(saved,'practice-1000','累计练习 1000 字');if(saved.totalChars>=5000)this._achievement(saved,'practice-5000','累计练习 5000 字');
      if(clean.win){saved.gameWins++;this._achievement(saved,'first-game-win','首次游戏胜利');if(saved.gameWins>=10)this._achievement(saved,'game-wins-10','累计获得 10 场胜利');}
      if(type==='moba'&&clean.win)saved.battleLevel=Math.max(saved.battleLevel,Math.min(3,clean.level+1));
      this.db.prepare('INSERT INTO results(user_id,event_id,data,at) VALUES(?,?,?,?)').run(id,eventId,JSON.stringify(clean),clean.at);
      this._writeSave(id,saved);this.db.exec('COMMIT');return this.load(id);
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  _crop(seed){const cfg=this._config().farm;if(!FarmRules.cropIds.includes(seed))throw new Error('作物类型无效');return seed==='pasture'?{seed,cost:0,reward:2,yield:1}:{seed,cost:cfg.cropPrices[seed],reward:cfg.cropRewards[seed],yield:cfg.cropYields[seed]};}
  _plot(data,index){if(!Number.isInteger(index)||index<0||index>=FarmRules.maxLand)throw new Error('地块编号无效');if(index>=data.farm.landCount)throw new Error('请先解锁这块土地');return data.farm.plots[index];}
  _plotStage(plot){
    if(!plot)return 0;
    const cfg=this._config().farm,day=Math.max(60000,Number(cfg.dayMs)||86400000),count=Math.max(1,Number(cfg.stageCount)||3);
    if(this.isRipe(plot))return count;
    const elapsed=Math.max(0,this.now()-(Number(plot.plantedAt)||0)) + Math.max(0,Number(plot.timeBoostedMs)||0);
    return Math.max(plot.growthDays?0:1,Math.min(count-1,Math.floor(elapsed/day)+(plot.growthDays?0:1)));
  }
  isRipe(plot){return !!plot&&this.now()>=(Number(plot.readyAt)||Infinity);}
  _speedUpPlot(plot,cfg,percent){
    const now=this.now(),ready=Number(plot.readyAt),remaining=Math.max(0,ready-now);
    if(!Number.isFinite(ready)||remaining===0)return 0;
    const total=Math.max(60000,Number(cfg.dayMs)||86400000)*Math.max(1,Number(plot.growthDays)||Number(cfg.stageCount)||3);
    const boost=Math.min(remaining,Math.max(0,Math.floor(total*(Number(percent)||0)/100)));
    plot.timeBoostedMs=Math.max(0,Number(plot.timeBoostedMs)||0)+boost;
    plot.readyAt=ready-boost;
    return boost;
  }
  _waterRemaining(plot,now=this.now()){return Math.max(0,(Number(plot?.wateredUntil)||0)-now);}
  _waterWait(ms){const seconds=Math.ceil(ms/1000),minutes=Math.floor(seconds/60),rest=String(seconds%60).padStart(2,'0');return '土地还湿润，剩余 '+minutes+'分'+rest+'秒后可浇水';}
  farmTask(id,index,seed='carrot',mode='zh'){
    index=Number(index);
    const save=this.load(id),plot=this._plot(save,index);
    if(plot&&this.isRipe(plot))return {save:this.harvest(id,index),harvested:true};
    if(plot&&this._waterRemaining(plot)>0)throw Error(this._waterWait(this._waterRemaining(plot)));
    const crop=this._crop(plot?.seed||seed);
    if(!plot&&save.farm.coins<crop.cost)throw new Error('种子金币不足，先照料或收获现有作物');
    mode=mode==='en'?'en':'zh';
    const LearningContent=require('./learning-content.cjs'),cfg=this._config().farm;
    const token=crypto.randomUUID(),prompt=LearningContent.text(mode,{count:2,grades:this._config().classGrades?.[this._student(id).class_name]}),boostPercent=plot?Number(cfg.waterGrowthPercent)||0:0;
    const wateredUntil=plot?.wateredUntil||0;
    this.challenges.set(id,{token,index,seed:crop.seed,text:prompt,mode,boostPercent,action:plot?'water':'plant',plantedAt:plot?.plantedAt??null,cropId:plot?.cropId??null,wateredUntil,expires:this.now()+600000});
    return {task:{token,index,seed:crop.seed,text:prompt,mode,boostPercent,action:plot?'water':'plant',stage:plot?this._plotStage(plot):0}};
  }
  completeFarm(id,token,answer){
    const task=this.challenges.get(id);
    if(!task||task.token!==token||task.expires<this.now())throw new Error('种植任务已过期，请重新选择地块');
    if(String(answer)!==task.text)throw new Error('请完成本次打字任务');
    const result=this.mutate(id,data=>{
      const plot=this._plot(data,task.index),cfg=this._config().farm,now=this.now();
      if((plot?.plantedAt??null)!==task.plantedAt||(plot?.cropId??null)!==task.cropId)throw new Error('地块已更新，请刷新农场');
      if((plot?.wateredUntil||0)!==task.wateredUntil)throw new Error('这块地刚刚浇过水，请刷新农场状态');
      if(!plot){
        const crop=this._crop(task.seed);
        if(data.farm.coins<crop.cost)throw new Error('种子金币不足');
        data.farm.coins-=crop.cost;
        data.farm.plots[task.index]={cropId:crypto.randomUUID(),seed:task.seed,plantedAt:now,readyAt:now+cfg.dayMs*cfg.stageCount,growthDays:cfg.stageCount,work:task.text.length,watered:0,wateredUntil:0,stolen:0,fertilized:false,timeBoostedMs:0};
      }else{
        if(this.isRipe(plot))throw new Error('作物已经成熟，可以直接收获');
        const remaining=this._waterRemaining(plot,now);if(remaining)throw Error(this._waterWait(remaining));
        plot.work=(plot.work||0)+task.text.length;
        plot.watered=(plot.watered||0)+1;
        plot.wateredUntil=now+Math.max(60000,Number(cfg.waterDurationMs)||300000);
        this._speedUpPlot(plot,cfg,task.boostPercent);
      }
    });
    this.challenges.delete(id);
    return result;
  }
  mutate(id,fn){this.db.exec('BEGIN IMMEDIATE');try{const row=this._rawSave(id),data=this._normalizeSave(JSON.parse(row.data)).data;fn(data);this._writeSave(id,data);this.db.exec('COMMIT');return this.load(id);}catch(error){this.db.exec('ROLLBACK');throw error;}}
  farmBuy(id,item,indexOrSku){const kind=typeof item==='string'?item:item?.id||item?.type;const index=Number.isInteger(indexOrSku)?indexOrSku:null;return this.mutate(id,data=>{const cfg=this._config().farm;if(FarmRules.cropIds.includes(kind)){if(index===null)throw new Error('种植需要指定地块');const plot=this._plot(data,index);if(plot)throw new Error('地块已有作物');const crop=this._crop(kind);if(data.farm.coins<crop.cost)throw new Error('金币不足');data.farm.coins-=crop.cost;data.farm.plots[index]={cropId:crypto.randomUUID(),seed:kind,plantedAt:this.now(),readyAt:this.now()+cfg.dayMs*cfg.stageCount,growthDays:cfg.stageCount,work:0,watered:0,stolen:0,fertilized:false,timeBoostedMs:0};return;}if(kind==='land'){const land=index===null?data.farm.landCount:index;if(land<1||land>=FarmRules.maxLand||land!==data.farm.landCount)throw new Error('只能按顺序解锁土地');const cost=FarmRules.landPrice(cfg,land);if(data.farm.coins<cost)throw new Error('金币不足');data.farm.coins-=cost;data.farm.landCount++;data.farm.plots.push(null);return;}if(kind==='wateringCan'){if(data.farm.coins<cfg.wateringCanPrice)throw new Error('金币不足');data.farm.coins-=cfg.wateringCanPrice;data.farm.wateringCans+=10;return;}if(kind==='wateringCanUpgrade'){if(data.farm.wateringCanTier>=3)throw new Error('已拥有16格浇水壶');const cost=FarmRules.upgradeCost(cfg,data.farm.wateringCanTier);if(data.farm.coins<cost)throw new Error('金币不足');data.farm.coins-=cost;data.farm.wateringCanTier++;return;}if(kind==='fertilizer'){if(data.farm.coins<cfg.fertilizerPrice)throw new Error('金币不足');data.farm.coins-=cfg.fertilizerPrice;data.farm.fertilizer=Math.min(999,data.farm.fertilizer+1);return;}if(kind==='skin'){if(data.farm.skin)throw new Error('已拥有该外观');if(data.farm.coins<cfg.skinPrice)throw new Error('金币不足');data.farm.coins-=cfg.skinPrice;data.farm.skin=true;return;}if(kind==='pet'){
      const type=indexOrSku===undefined||indexOrSku==='watcher'?'dog':indexOrSku;
      if(!PET_TYPES.includes(type))throw new Error('宠物种类无效');
      const farm=data.farm;
      if(!farm.pets.includes(type)){
        const price=FarmRules.pets[type].price;
        if(farm.coins<price)throw new Error('金币不足');
        farm.coins-=price;
        farm.pets.push(type);
      }
      farm.pet=true;farm.petType=type;
      return;
    }throw new Error('农场商品无效');});}
  farmWater(id,index){
    return this.mutate(id,data=>{
      this._plot(data,index);
      const farm=data.farm,cfg=this._config().farm,now=this.now();
      const area=FarmRules.waterArea(index,farm.landCount,farm.wateringCanTier);
      const plots=area.map(i=>({i,plot:farm.plots[i]})).filter(({plot})=>plot&&!this.isRipe(plot)&&this._waterRemaining(plot,now)===0);
      if(!plots.length){
        const remaining=area.map(i=>this._waterRemaining(farm.plots[i],now)).filter(ms=>ms>0);
        if(remaining.length)throw Error(this._waterWait(Math.min(...remaining)));
        throw Error('这一片没有需要浇水的作物');
      }
      if(!(farm.wateringCans>0))throw Error('浇水壶次数不足');
      farm.wateringCans--;
      for(const {plot} of plots){
        plot.watered=(plot.watered||0)+1;
        plot.wateredUntil=now+Math.max(60000,Number(cfg.waterDurationMs)||300000);
        this._speedUpPlot(plot,cfg,Number(cfg.waterGrowthPercent)||0);
      }
    });
  }
  farmFertilize(id,index){index=Number(index);return this.mutate(id,data=>{const plot=this._plot(data,index);if(!plot||this.isRipe(plot))throw new Error('请选择一株正在生长的作物');if(plot.fertilized)throw new Error('这株作物已经施过肥');if(data.farm.fertilizer<=0)throw new Error('肥料不足，请先购买');data.farm.fertilizer--;const cfg=this._config().farm;this._speedUpPlot(plot,cfg,Number(cfg.fertilizerBoostPercent)||0);plot.fertilized=true;});}
  harvest(id,index){index=Number(index);return this.mutate(id,data=>{const plot=this._plot(data,index);if(!this.isRipe(plot))throw new Error('作物还未成熟，请继续照料或稍后回来');const crop=this._crop(plot.seed),yieldCount=Math.max(0,crop.yield+(plot.fertilized?1:0)-(plot.stolen||0));data.farm.inventory[plot.seed]=(data.farm.inventory[plot.seed]||0)+yieldCount;data.farm.harvests++;data.farm.plots[index]=null;this._achievement(data,'first-harvest','首次收获');});}
  farmSell(id,seed,quantity){if(!FarmRules.cropIds.includes(seed))throw new Error('作物类型无效');quantity=integer(quantity,'quantity',1,10000);return this.mutate(id,data=>{const owned=data.farm.inventory[seed]||0;if(owned<quantity)throw new Error('库存不足');const cfg=this._config().farm,market=farmMarket(this.now(),cfg),unit=market.crops[seed].price,earned=unit*quantity;if(!Number.isSafeInteger(earned)||earned>10000000||data.farm.coins+earned>100000000)throw new Error('交易金额超出上限');data.farm.inventory[seed]-=quantity;data.farm.coins+=earned;data.farm.sales=(data.farm.sales||0)+quantity;});}
  _accrueSavings(farm,cfg){const bank=farm.bank||{savings:0,lastInterestAt:this.now(),shares:0,costBasis:0},dayMs=Math.max(60000,Number(cfg.dayMs)||86400000);if(!Number.isFinite(bank.lastInterestAt)||bank.lastInterestAt<=0)bank.lastInterestAt=this.now();const days=Math.min(3650,Math.floor(Math.max(0,this.now()-bank.lastInterestAt)/dayMs));if(days&&bank.savings>0){const interest=Math.floor(Math.min(100000000,bank.savings)*Math.min(100,Number(cfg.bankDailyRateBp)||0)*days/10000);bank.savings=Math.min(100000000,bank.savings+interest);}bank.lastInterestAt+=days*dayMs;farm.bank=bank;return bank;}
  farmBank(id,action,amount){amount=integer(amount,'amount',1,10000000);return this.mutate(id,data=>{const cfg=this._config().farm,bank=this._accrueSavings(data.farm,cfg),market=farmMarket(this.now(),cfg);if(action==='deposit'){if(data.farm.coins<amount)throw new Error('农场金币不足');if(bank.savings+amount>100000000)throw new Error('储蓄余额达到上限');if(bank.savings===0)bank.lastInterestAt=this.now();data.farm.coins-=amount;bank.savings+=amount;}else if(action==='withdraw'){if(bank.savings<amount)throw new Error('储蓄余额不足');if(data.farm.coins+amount>100000000)throw new Error('金币余额达到上限');bank.savings-=amount;data.farm.coins+=amount;}else if(action==='buyShare'){const cost=market.stock.price*amount;if(data.farm.coins<cost)throw new Error('金币不足');if(bank.shares+amount>10000)throw new Error('持仓达到上限');data.farm.coins-=cost;bank.shares+=amount;bank.costBasis+=cost;}else if(action==='sellShare'){if(bank.shares<amount)throw new Error('持仓不足');const currentBasis=bank.shares?bank.costBasis*amount/bank.shares:0,proceeds=market.stock.price*amount;if(data.farm.coins+proceeds>100000000)throw new Error('交易金额超出上限');bank.shares-=amount;bank.costBasis=Math.max(0,bank.costBasis-currentBasis);data.farm.coins+=proceeds;}else throw new Error('银行操作无效');});}
  farmExchange(id){return this.mutate(id,data=>{const cfg=this._config().farm;if(cfg.coinExchangeCost<=0||cfg.coinExchangePoints<=0)throw new Error('老师尚未开启农场金币兑换');if(data.farm.coins<cfg.coinExchangeCost)throw new Error('金币不足');const day=new Date(this.now()).toISOString().slice(0,10),eventId=`farm-exchange:${day}`;if(this.db.prepare('SELECT 1 FROM point_events WHERE user_id=? AND event_id=?').get(id,eventId))throw new Error('每天只能兑换一次学习积分');data.farm.coins-=cfg.coinExchangeCost;this._awardInTx(id,data,cfg.coinExchangePoints,'农场金币兑换积分',eventId);});}
  runnerExchange(id){return this.mutate(id,data=>{const cfg=this._config().runnerExchange;if(!cfg||cfg.coinCost<=0||cfg.points<=0)throw Error('老师尚未开放跑酷金币兑换');if(data.runnerCoins<cfg.coinCost)throw Error('跑酷金币不足');const day=new Date(this.now()).toISOString().slice(0,10),eventId='runner-exchange:'+day;if(this.db.prepare('SELECT 1 FROM point_events WHERE user_id=? AND event_id=?').get(id,eventId))throw Error('今天已经兑换过跑酷积分');data.runnerCoins-=cfg.coinCost;this._awardInTx(id,data,cfg.points,'跑酷金币兑换积分',eventId);});}
  _student(id){const row=this.db.prepare('SELECT id,username,name,class_name,student_no FROM students WHERE id=? AND disabled=0').get(id);if(!row)throw new Error('账号不存在');return row;}
  _sameClass(a,b){if(!a||!b||!a.class_name||!b.class_name||a.class_name.toLowerCase()!==b.class_name.toLowerCase())throw new Error('只能访问同班同学的农场');}
  _farmView(id,data,own=false){const cfg=this._config().farm,market=farmMarket(this.now(),cfg),day=new Date(this.now()).toISOString().slice(0,10),bank=data.farm.bank;return {pet:data.farm.pet,petType:data.farm.petType,coins:data.farm.coins,harvests:data.farm.harvests,sales:data.farm.sales||0,landCount:data.farm.landCount,wateringCans:data.farm.wateringCans,wateringCanTier:data.farm.wateringCanTier||0,...(!own?{}:{fertilizer:data.farm.fertilizer||0,inventory:{...data.farm.inventory,skins:data.farm.skin?['nature']:[],pets:[...data.farm.pets]},bank:{...bank,pendingInterest:Math.floor((bank.savings||0)*Math.min(100,Number(cfg.bankDailyRateBp)||0)*Math.min(3650,Math.floor(Math.max(0,this.now()-(bank.lastInterestAt||this.now()))/Math.max(60000,Number(cfg.dayMs)||86400000)))/10000)},market,exchangeAvailable:!this.db.prepare('SELECT 1 FROM point_events WHERE user_id=? AND event_id=?').get(id,`farm-exchange:${day}`)}),skin:!!data.farm.skin,plots:data.farm.plots.slice(0,data.farm.landCount).map((plot,index)=>plot?{index,...(own?{cropId:plot.cropId}:{}),seed:plot.seed,stage:this._plotStage(plot),ripe:this.isRipe(plot),work:plot.work||0,watered:plot.watered||0,stolen:plot.stolen||0,growthDays:plot.growthDays,timeBoostedMs:plot.timeBoostedMs||0,wateredUntil:Number(plot.wateredUntil)||0,fertilized:!!plot.fertilized,plantedAt:plot.plantedAt,readyAt:plot.readyAt}:null)};}
  farmNeighbors(id){const me=this._student(id);if(!me.class_name)throw new Error('账号未分配班级');const rows=this.db.prepare('SELECT id,username,name,class_name,student_no FROM students WHERE disabled=0 AND class_name=? COLLATE NOCASE AND id<>? ORDER BY student_no,username').all(me.class_name,id);return rows.map(row=>({id:row.id,username:row.username,name:row.name,className:row.class_name,studentNo:row.student_no}));}
  farmVisit(id,targetId){const me=this._student(id),target=this._student(targetId);if(id===targetId)throw new Error('不能访问自己');this._sameClass(me,target);const data=this._normalizeSave(JSON.parse(this._rawSave(targetId).data)).data;return {id:target.id,username:target.username,name:target.name,className:target.class_name,studentNo:target.student_no,farm:this._farmView(target.id,data),serverNow:this.now()};}
  farmSteal(id,targetId,index){
    const me=this._student(id),target=this._student(targetId);
    if(id===targetId)throw new Error('不能偷自己的作物');
    this._sameClass(me,target);
    const cfg=this._config().farm, now=this.now();
    let owner,amount=0,blocked=false;
    // The plot check, guard roll, cooldown and both inventories form a single transaction.
    this.db.exec('BEGIN IMMEDIATE');
    try{
      owner=this._normalizeSave(JSON.parse(this._rawSave(targetId).data)).data;
      const plot=this._plot(owner,index);
      if(!plot||!this.isRipe(plot))throw new Error('作物还未成熟');
      if(!cfg.stealPercent)throw new Error('老师已关闭偷菜');
      if(plot.stolen>0)throw new Error('每块田每茬只能偷取一次，等同学重新播种吧');
      const cooldown=this.db.prepare('SELECT at FROM farm_steal_cooldowns WHERE thief_id=? AND target_id=?').get(id,targetId);
      if(cooldown&&now-cooldown.at<cfg.stealCooldownMs)throw new Error('偷菜冷却中，还需 '+Math.ceil((cfg.stealCooldownMs-now+cooldown.at)/60000)+' 分钟');
      const guard=FarmRules.pets[owner.farm.petType]?.guard||0;
      blocked=guard===100||(guard>0&&this.guardRoll()<guard);
      if(!blocked){
        const thief=this._normalizeSave(JSON.parse(this._rawSave(id).data)).data;
        const grown=this._crop(plot.seed).yield+(plot.fertilized?1:0);
        amount=Math.min(grown,Math.max(1,Math.floor(grown*cfg.stealPercent/100)));
        plot.stolen=amount;
        thief.farm.inventory[plot.seed]=(thief.farm.inventory[plot.seed]||0)+amount;
        this.db.prepare('INSERT INTO farm_steals(thief_id,target_id,crop_id,at,amount) VALUES(?,?,?,?,?)').run(id,targetId,plot.cropId,now,amount);
        this._writeSave(targetId,owner);
        this._writeSave(id,thief);
      }
      this.db.prepare('INSERT INTO farm_steal_cooldowns(thief_id,target_id,at) VALUES(?,?,?) ON CONFLICT(thief_id,target_id) DO UPDATE SET at=excluded.at').run(id,targetId,now);
      this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
    return {amount,blocked,save:this.load(id),target:this._farmView(targetId,owner)};
  }
  _order(row){return row&&{orderId:row.order_id,userId:row.user_id,itemId:row.item_id,cost:row.cost,title:row.title,status:row.status,requestId:row.request_id,created:row.created,updated:row.updated,note:row.note};}
  _shopItem(id,itemId){this._syncInventory();const item=this._studentShop(id).find(value=>value.id===itemId);if(!item)throw new Error('兑换商品不存在');return item;}
  redeem(id,itemId,requestId){const item=this._shopItem(id,String(itemId));if(!item.enabled)throw new Error('商品未启用');requestId=requestId==null?null:String(requestId).slice(0,120)||null;this.db.exec('BEGIN IMMEDIATE');try{if(requestId){const previous=this.db.prepare('SELECT * FROM redemptions WHERE user_id=? AND request_id=?').get(id,requestId);if(previous){this.db.exec('COMMIT');return this._order(previous);}}const stock=this.db.prepare('SELECT stock FROM inventory WHERE item_id=?').get(item.id);if(!stock||stock.stock<=0)throw new Error('商品库存不足');const data=this._normalizeSave(JSON.parse(this._rawSave(id).data)).data;if(data.points.balance<item.cost)throw new Error('积分不足');const orderId=crypto.randomUUID(),now=this.now();data.points.balance-=item.cost;data.pointLedger.unshift({at:now,amount:-item.cost,reason:`兑换：${item.title}`,eventId:`redeem:${orderId}`});data.pointLedger=data.pointLedger.slice(0,500);this.db.prepare('UPDATE inventory SET stock=stock-1 WHERE item_id=? AND stock>0').run(item.id);this.db.prepare('INSERT INTO redemptions(order_id,user_id,item_id,cost,title,status,request_id,created,updated) VALUES(?,?,?,?,?,?,?,?,?)').run(orderId,id,item.id,item.cost,item.title,'pending',requestId,now,now);this._writeSave(id,data);this.db.exec('COMMIT');return this._order(this.db.prepare('SELECT * FROM redemptions WHERE order_id=?').get(orderId));}catch(error){this.db.exec('ROLLBACK');throw error;}}
  orders(userId,options={}){if(userId&&typeof userId==='object'){options=userId;userId=options.userId;}let sql='SELECT * FROM redemptions WHERE 1=1',args=[];if(userId){sql+=' AND user_id=?';args.push(userId);}if(options.status){sql+=' AND status=?';args.push(options.status);}sql+=' ORDER BY created DESC LIMIT 1000';return this.db.prepare(sql).all(...args).map(row=>this._order(row));}
  listRedemptions(userId,options){return this.orders(userId,options);}
  updateRedemption(orderId,input={}){if(!input||typeof input!=='object')throw new Error('订单更新参数无效');const allowed=['status','note'];for(const key of Object.keys(input))if(!allowed.includes(key))throw new Error(`订单更新字段不允许：${key}`);if(input.status&&!['pending','fulfilled','cancelled','rejected'].includes(input.status))throw new Error('订单状态无效');this.db.exec('BEGIN IMMEDIATE');try{const row=this.db.prepare('SELECT * FROM redemptions WHERE order_id=?').get(String(orderId));if(!row)throw new Error('订单不存在');const nextStatus=input.status||row.status;if(row.status==='fulfilled'&&nextStatus!=='fulfilled')throw new Error('已完成订单不可回退');if(row.status!=='pending'&&nextStatus!==row.status)throw new Error('订单已处理');if(['cancelled','rejected'].includes(nextStatus)&&row.status==='pending'){const data=this._normalizeSave(JSON.parse(this._rawSave(row.user_id).data)).data;data.points.balance+=row.cost;data.pointLedger.unshift({at:this.now(),amount:row.cost,reason:`订单退款：${row.title}`,eventId:`refund:${row.order_id}`});data.pointLedger=data.pointLedger.slice(0,500);this.db.prepare('UPDATE inventory SET stock=stock+1 WHERE item_id=?').run(row.item_id);this._writeSave(row.user_id,data);}this.db.prepare('UPDATE redemptions SET status=?,note=?,updated=? WHERE order_id=?').run(nextStatus,String(input.note||row.note).slice(0,500),this.now(),row.order_id);this.db.exec('COMMIT');return this._order(this.db.prepare('SELECT * FROM redemptions WHERE order_id=?').get(row.order_id));}catch(error){this.db.exec('ROLLBACK');throw error;}}
  settleCup(cup,rows){
    this.db.exec('BEGIN IMMEDIATE');
    try{
      this.db.exec('CREATE TABLE IF NOT EXISTS cup_results(id TEXT PRIMARY KEY, summary TEXT NOT NULL, at INTEGER NOT NULL)');
      const existing=this.db.prepare('SELECT summary FROM cup_results WHERE id=?').get(cup.id);
      if(existing){this.db.exec('COMMIT');return JSON.parse(existing.summary);}
      const results=[],seen=new Set();
      for(const row of rows){
        if(!row.accountId||seen.has(row.accountId)||row.bot)continue;
        const user=this._student(row.accountId);
        if(cup.className&&user.class_name!==cup.className)continue;
        const rank=results.length+1,points=cup.prizes[rank-1]||0;
        results.push({rank,points,name:user.name});
        seen.add(row.accountId);
        if(!points)continue;
        const data=this._normalizeSave(JSON.parse(this._rawSave(user.id).data)).data;
        this._awardInTx(user.id,data,points,cup.title+' · 第 '+rank+' 名','cup:'+cup.id);
        this._writeSave(user.id,data);
      }
      const summary={...cup,status:'finished',results};
      this.db.prepare('INSERT INTO cup_results(id,summary,at) VALUES(?,?,?)').run(cup.id,JSON.stringify(summary),this.now());
      this.db.exec('COMMIT');return summary;
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  rewardCompetition(entries,eventId){if(!Array.isArray(entries)||!entries.length||entries.length>1000)throw new Error('比赛结果无效');eventId=String(eventId||'').trim().slice(0,120);if(!eventId)throw new Error('eventId不能为空');const eventKey=eventId.length>80?'sha256-'+crypto.createHash('sha256').update(eventId).digest('hex'):eventId;const seen=new Set();for(const entry of entries){if(!entry||typeof entry.userId!=='string'||seen.has(entry.userId)||!Number.isInteger(entry.rank)||entry.rank<1)throw new Error('比赛结果包含重复或无效名次');seen.add(entry.userId);}this.db.exec('BEGIN IMMEDIATE');try{const cfg=this._config().rewards,results=[];for(const entry of entries){const row=this._rawSave(entry.userId),data=this._normalizeSave(JSON.parse(row.data)).data;this._student(entry.userId);this._awardInTx(entry.userId,data,cfg.participation,'比赛参与',`competition:${eventKey}:participation`);const podium=cfg.podium[entry.rank-1]||0;if(podium)this._awardInTx(entry.userId,data,podium,`比赛第${entry.rank}名`,`competition:${eventKey}:podium`);if(entry.rank===1){this._achievement(data,'first-win','首次比赛获胜');}this._achievement(data,`competition-${eventId}`,`比赛参与：${eventId}`);this._writeSave(entry.userId,data);results.push({userId:entry.userId,rank:entry.rank,save:this.load(entry.userId)});}this.db.exec('COMMIT');return results;}catch(error){this.db.exec('ROLLBACK');throw error;}}
  close(){this.db.close();}
}
module.exports={AccountStore,DEFAULT_INITIAL_PASSWORD};
