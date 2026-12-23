'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {ClassroomStore}=require('../lib/classroom.cjs');
const {AccountStore}=require('../lib/accounts.cjs');
const RewardRules=require('../public/reward-rules.js');

function checkClassroomUI(){
  class Element{
    constructor(){this._value='';this.textContent='';this.children=[];this.dataset={};this.classList={contains:()=>true,toggle(){}};}
    get value(){return this._value;}
    set value(value){this._value=String(value);}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children.flatMap(child=>child?.nodeType===11?child.children:[child]);}
    querySelectorAll(){return [];}
    setAttribute(){}
  }
  const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
  const sent=[],context={console,clearTimeout,setTimeout,Image:Element,studentAccount:{id:'student-a',className:'一班'},guestMode:false,crypto:require('node:crypto'),$:get,records:[],updateHomeProgress(){},renderRecords(){},renderFarm(){},toast(){},esc:String,adminSend:message=>sent.push(message)};
  get('reward-book').open=true; context.document={createDocumentFragment:()=>Object.assign(new Element(),{nodeType:11}),activeElement:null,getElementById:get,createElement:()=>new Element(),querySelectorAll:()=>[],addEventListener(){}};
  context.window=context;vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/classroom-ui.js'),'utf8'),context);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/accounts.js'),'utf8'),context);
  vm.runInContext("studentAccount={id:'student-a',name:'学生',className:'一班'};guestMode=false;",context);
  const save={points:{balance:60},achievements:[{title:'课堂成就'}],pointLedger:[],lessons:{},records:[],farm:{coins:20},updated:Date.now(),shop:[{id:'prize',title:'奖品',cost:20,stock:0,enabled:true,description:''}]};
  context.applyCloudSave(save);
  assert.equal(get('student-point-total').textContent,60,'实际全局 let cloudSave 支持渲染');
  context.handleClassroomMessage({type:'account_progress',progress:{...save,points:{balance:80}}});
  assert.equal(vm.runInContext('cloudSave.points.balance',context),80,'比赛积分通知更新真实存档');
  context.handleClassroomMessage({type:'account_order',progress:{...save,points:{balance:40}}});
  assert.equal(vm.runInContext('cloudSave.points.balance',context),40,'兑换通知更新真实存档');
  assert.equal(get('student-point-total').textContent,40);
  assert.equal(get('student-reward-shop').children[0].children[4].disabled,true,'实时库存耗尽时禁用兑换');
  assert.match(get('student-reward-shop').children[0].children[3].children[0].textContent,/剩 0 件/);
  context.setClassroomConfig({games:{},shop:[{...save.shop[0],stock:2}]});
  assert.equal(vm.runInContext('cloudSave.shop[0].stock',context),2,'教师更新库存即时更新学生商店存档');
  context.renderStudentProgress({...save,points:{balance:30}});
  assert.equal(get('student-point-total').textContent,30,'支持传入存档渲染');
  context.renderStudentProgress();assert.equal(get('student-point-total').textContent,40,'无参数时从实际全局读取');
  const {DEFAULT_CONFIG}=require('../lib/classroom.cjs');
    assert.deepEqual(DEFAULT_CONFIG.rewards.dailyFirst,{practice:2,race:2,moba:2});
    assert.deepEqual(DEFAULT_CONFIG.rewards.regular,{practice:1,race:1,moba:1});
    for(const field of ['tutorial','lesson','firstHarvest','firstWin','gameCompletion'])assert.equal(Object.hasOwn(DEFAULT_CONFIG.rewards,field),false,'career reward setting '+field+' is removed');
  assert.equal(context.updateClassroomAdmin,undefined);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../teacher/classroom-admin.js'),'utf8'),context);
  context.updateClassroomAdmin({classroomConfig:structuredClone(DEFAULT_CONFIG),accounts:[{id:'student-a',className:'三年一班',name:'张三',studentNo:'001'}],orders:[{userId:'student-a',title:'徽章',cost:20,status:'pending',created:Date.now()}]});
  for(const [id,value]of Object.entries({'reward-daily-practice':'2','reward-daily-race':'2','reward-daily-moba':'2','reward-regular-practice':'1','reward-regular-race':'1','reward-regular-moba':'1'}))assert.equal(get(id).value,value,'teacher setting '+id+' matches the default award');
  assert.match(get('teacher-redemption-orders').children[0].children[0].textContent,/三年一班 · 张三 · 001/);
  context.saveClassroomConfig();
  assert.equal(sent.at(-1)?.type,'admin_classroom_update');
  assert.equal(sent.at(-1).config.farm.dayMs,86400000,'24小时转换毫秒');
  assert.equal(sent.at(-1).config.farm.stealCooldownMs,86400000);
  assert.deepEqual(JSON.parse(JSON.stringify(sent.at(-1).config.rewards)),{dailyFirst:{practice:2,race:2,moba:2},regular:{practice:1,race:1,moba:1},participation:2,podium:[30,20,10]});
  get('reward-daily-practice').value='7';get('reward-regular-moba').value='3';context.saveClassroomConfig();
  assert.equal(sent.at(-1).config.rewards.dailyFirst.practice,7);assert.equal(sent.at(-1).config.rewards.regular.moba,3);
  get('farm-day-hours').value='8760';context.saveClassroomConfig();assert.equal(sent.at(-1).config.farm.dayMs,31536000000);
  const count=sent.length;get('farm-day-hours').value='8761';context.saveClassroomConfig();assert.equal(sent.length,count,'超过小时上限不提交');
  get('competition-results').value='001,1';get('competition-event').value='';get('competition-class').value='三年一班';context.submitCompetitionResults();context.submitCompetitionResults();
  assert.equal(sent.at(-1).eventId,sent.at(-2).eventId,'重试沿用同一比赛事件');
  console.log('PASS real account UI messages, settings hours, live stock and teacher order identity');
}

function checkThousandRewards(){
  const store=new AccountStore('.',{memory:true});
  try{
    const entries=Array.from({length:1000},(_,index)=>({userId:store.createGuest(),rank:index+1}));
    const eventId='校际比赛'.repeat(25),rewards=store.rewardCompetition(entries,eventId);
    assert.equal(rewards.length,1000);assert.equal(store.load(entries[0].userId).points.balance,32);
    assert.equal(store.load(entries[999].userId).points.balance,2);
    store.rewardCompetition(entries,eventId);assert.equal(store.load(entries[0].userId).points.balance,32,'千人比赛及长事件ID均幂等');
    assert.throws(()=>store.rewardCompetition([...entries,{userId:'extra',rank:1001}],'too-many'),/比赛结果无效/);
    assert.throws(()=>store.rewardCompetition([entries[0],{userId:'missing',rank:2}],'rollback'),/存档不存在/);
    assert.equal(store.load(entries[0].userId).points.balance,32,'批量奖励失败整体回滚');
    console.log('PASS 1000 competitors, long event IDs, retries and transaction rollback');
  }finally{store.close();}
}

function checkRewardClock(){
  const late=Date.UTC(2026,0,1,15,59,0),after=late+60000;
  assert.equal(RewardRules.day(late).day,'2026-01-01','daily rewards follow China classroom local date');
  assert.equal(RewardRules.day(after).day,'2026-01-02','daily-first reward resets at midnight China time');
  assert.equal(RewardRules.category('siege'),'moba');assert.equal(RewardRules.category('practice'),'practice');
  assert.equal(RewardRules.category('defense'),null);assert.equal(RewardRules.category('farm'),null);
  console.log('PASS classroom-local daily reset, one tower category and coin-only runner/farm categories');
}

function checkGuestCleanup(){
  const store=new AccountStore('.',{memory:true,config:{shop:[{id:'gift',title:'赠品',cost:1,stock:3,enabled:true,description:''}]}});
  try{
    const guest=store.createGuest(),peer=store.createGuest();
    store.record(guest,{type:'practice',lesson:0,chars:40,cpm:80,acc:95,eventId:'guest-first'});
    store.redeem(guest,'gift','guest-order');
    store.db.prepare('INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)').run('guest-session',guest,Date.now()+10000);
    for(const [thief,target,crop]of [[guest,peer,'a'],[peer,guest,'b']]){
      store.db.prepare('INSERT INTO farm_steals(thief_id,target_id,crop_id,at,amount) VALUES(?,?,?,?,?)').run(thief,target,crop,Date.now(),1);
      store.db.prepare('INSERT INTO farm_steal_cooldowns(thief_id,target_id,at) VALUES(?,?,?)').run(thief,target,Date.now());
    }
    store.farmTask(guest,0,'carrot');
    store.deleteGuest(guest);store.deleteGuest(guest);
    for(const table of ['sessions','results','point_events','redemptions','saves'])assert.equal(store.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE user_id=?`).get(guest).n,0);
    for(const table of ['farm_steals','farm_steal_cooldowns'])assert.equal(store.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE thief_id=? OR target_id=?`).get(guest,guest).n,0);
    assert.equal(store.db.prepare('SELECT id FROM students WHERE id=?').get(guest),undefined);assert.equal(store.challenges.has(guest),false);
    assert.equal(store.db.prepare('PRAGMA foreign_key_check').all().length,0);
    store.db.exec("CREATE TRIGGER prevent_guest_delete BEFORE DELETE ON students BEGIN SELECT RAISE(ABORT, 'cleanup rollback'); END");
    assert.throws(()=>store.deleteGuest(peer),/cleanup rollback/);assert(store.load(peer));
    store.db.exec('DROP TRIGGER prevent_guest_delete');
    store.db.prepare('UPDATE students SET username=? WHERE id=?').run('formal-student',peer);
    assert.throws(()=>store.deleteGuest(peer),/只能清理游客/);assert(store.load(peer));
    store.db.exec('ALTER TABLE inventory DROP COLUMN configured_stock');
    assert.equal(store._publicShop()[0].stock,2,'旧库存结构迁移不补回已消耗库存');
    console.log('PASS guest foreign-key cleanup, rollback, account protection and legacy inventory migration');
  }finally{store.close();}
}

const directory=fs.mkdtempSync(path.join(os.tmpdir(),'arena-progression-'));
let now=Date.now();
let classroom;
let accounts;
try{
  classroom=new ClassroomStore(directory);
  assert.deepEqual(classroom.publicConfig().farm.landPrices,[0,40,80,140,220,320]);
  assert.throws(()=>classroom.update({farm:{unknown:1}}),/不允许/);
  classroom.update({shop:[{id:'badge',title:'课堂徽章',cost:20,stock:1,enabled:true,description:'一次兑换'}]});
  accounts=new AccountStore(directory,{now:()=>now,config:()=>classroom.config});
  (async()=>{
    const created=await accounts.provision([{id:'A001',name:'甲'},{id:'B001',name:'乙'}]);
    const [a,b]=created.created;
    accounts.db.prepare('UPDATE students SET class_name=? WHERE id IN (?,?)').run('三年级一班',a.id,b.id);

      const legacy=await accounts.create('legacy-results','旧记录同学');
      accounts.db.prepare('INSERT INTO results(user_id,event_id,data,at) VALUES(?,?,?,?)').run(legacy.id,'legacy-no-reward','{"type":"practice","title":"旧版历史记录","chars":100,"cpm":80,"acc":95,"lesson":3}',now);
      assert.equal(accounts.load(legacy.id).activityRewards.completed.practice,false,'old completed results do not consume the new daily-first reward before the new point rule is applied');
      const migratedFirst=accounts.record(legacy.id,{eventId:'new-policy-first',type:'practice',lesson:4,chars:30,cpm:80,acc:95});
      assert.equal(migratedFirst.points.balance,2);
      assert.equal(migratedFirst.activityRewards.completed.practice,true);
      const middleDay=await accounts.create('middle-day','中途升级同学');
      accounts.db.prepare('INSERT INTO point_events(user_id,event_id,amount,reason,at) VALUES(?,?,?,?,?)').run(middleDay.id,'daily-game:practice:'+new Date(now).toISOString().slice(0,10),2,'旧版今日词语训练首次奖励',now-60000);
      assert.equal(accounts.load(middleDay.id).activityRewards.completed.practice,true);
      const postUpgrade=accounts.record(middleDay.id,{eventId:'post-upgrade-regular',type:'practice',lesson:0,chars:30,cpm:80,acc:95});
      assert.equal(postUpgrade.points.balance,1,'legacy daily bonus is not paid a second time during an upgrade day');
      assert.equal(postUpgrade.pointLedger[0].reason,'词语训练 · 常规完成');

    const first=accounts.record(a.id,{eventId:'lesson-0-a',type:'practice',lesson:0,chars:30,cpm:80,acc:98});
    assert.equal(first.points.balance,2,'first qualified practice earns only the daily-first amount, never stacked lesson/new-student points');
    assert.equal(first.records[0].reward.kind,'dailyFirst');assert.equal(first.records[0].reward.amount,2);
    assert.equal(first.activityRewards.completed.practice,true);
    accounts.record(a.id,{eventId:'lesson-0-a',type:'practice',lesson:0,chars:30,cpm:80,acc:98});
    assert.equal(accounts.load(a.id).points.balance,2,'retrying the identical result event is idempotent');
    accounts.record(a.id,{eventId:'lesson-0-b',type:'practice',lesson:0,chars:30,cpm:81,acc:99});
    assert.equal(accounts.load(a.id).points.balance,3,'second qualified completion adds one regular point');
    assert.equal(accounts.load(a.id).pointLedger[0].reason,'词语训练 · 常规完成');
    for(let lesson=1;lesson<8;lesson++)accounts.record(a.id,{eventId:`lesson-${lesson}`,type:'practice',lesson,chars:30,cpm:80,acc:98});
    assert(accounts.load(a.id).achievements.some(item=>item.id==='tutorial-complete'));
    assert.equal(accounts.load(a.id).points.balance,10,'all yearly lessons and input modes share the daily-first practice reward');
    accounts.record(a.id,{eventId:'client-win',type:'moba',win:true,chars:20});
    accounts.record(a.id,{eventId:'client-win-replay',type:'moba',win:true,chars:20});
    assert.equal(accounts.load(a.id).points.balance,10,'career first-win and unqualified records no longer award points');
    assert(!accounts.db.prepare('SELECT 1 FROM point_events WHERE user_id=? AND event_id=?').get(a.id,'first-win:'+a.id));
    assert(accounts.load(a.id).achievements.some(item=>item.id==='first-game-win'));
    assert.equal(accounts.load(b.id).points.balance,0,'point accounts are isolated per student');
    const raceBonus=accounts.record(b.id,{eventId:'race-daily-1',type:'race',chars:40,cpm:80,acc:96});assert.equal(raceBonus.points.balance,2);
    const raceAgain=accounts.record(b.id,{eventId:'race-daily-2',type:'race',chars:100,cpm:100,acc:100});assert.equal(raceAgain.points.balance,3,'same game grants one daily-first bonus then one regular point per qualified completion');
    accounts.record(b.id,{eventId:'race-daily-2',type:'race',chars:100,cpm:100,acc:100});assert.equal(accounts.load(b.id).points.balance,3,'identical submitted result events do not add duplicate regular points');
    accounts.record(b.id,{eventId:'siege-daily-1',type:'siege',chars:40,cpm:80,acc:96});assert.equal(accounts.load(b.id).points.balance,5);
    accounts.record(b.id,{eventId:'moba-daily-2',type:'moba',chars:50,cpm:100,acc:99});assert.equal(accounts.load(b.id).points.balance,6,'siege and solo tower defense share one daily-first category and regular points remain per result');
    accounts.record(b.id,{eventId:'defense-low-quality',type:'defense',chars:10,cpm:120,acc:99});assert.equal(accounts.load(b.id).points.balance,6,'runner has no standard challenge points and short runs are unqualified');
    accounts.mutate(b.id,data=>{data.gameWins=4;});
    accounts.record(b.id,{eventId:'moba-first-win',type:'moba',win:true,chars:50,cpm:100,acc:99});assert.equal(accounts.load(b.id).points.balance,7,'winning earns the configured regular tower challenge points, not a career win bonus');
    assert.equal(accounts.load(b.id).gameWins,5,'career wins still update game statistics');
    accounts.rewardCompetition([{userId:b.id,rank:1}],'win-reward-idempotency');assert.equal(accounts.load(b.id).points.balance,39,'cup participation and placement rewards remain independent of career-first points');
    now+=86400000;
    const raceNextDay=accounts.record(b.id,{eventId:'race-next-day',type:'race',win:true,chars:50,cpm:100,acc:99});assert.equal(accounts.load(b.id).points.balance,41,'next day grants a new daily-first reward');
    assert.equal(raceNextDay.records[0].reward.kind,'dailyFirst');
    const farmScore=accounts.record(b.id,{eventId:'runner-score-no-points',type:'defense',chars:80,cpm:80,acc:99});
    assert.equal(farmScore.points.balance,41,'runner completion gives coins only');
    classroom.update({shop:[
      {id:'badge',title:'课堂徽章',cost:20,stock:1,enabled:true,description:'一次兑换'},
      {id:'expensive',title:'高价商品',cost:999,stock:1,enabled:true,description:'余额不足测试'}
    ]});
    assert.throws(()=>accounts.redeem(b.id,'expensive','overspend'),/积分不足/);
    assert.equal(accounts.db.prepare('SELECT stock FROM inventory WHERE item_id=?').get('expensive').stock,1,'积分不足不得扣库存');
    accounts.awardPoints(a.id,{amount:50,reason:'教师奖励',eventId:'teacher-1'});
    accounts.awardPoints(a.id,{amount:50,reason:'教师奖励',eventId:'teacher-1'});
    assert.equal(accounts.load(a.id).points.balance,60,'teacher reward remains idempotent');

    const order=accounts.redeem(a.id,'badge','request-1');
    assert.equal(order.status,'pending');
    assert.equal(accounts.redeem(a.id,'badge','request-1').orderId,order.orderId);
    assert.equal(accounts.load(a.id).points.balance,40);
    assert.throws(()=>accounts.redeem(b.id,'badge','request-b'),/库存不足/);
    accounts.updateRedemption(order.orderId,{status:'cancelled',note:'测试退款'});
    assert.equal(accounts.load(a.id).points.balance,60);
    assert.equal(accounts.orders(a.id).length,1);

    accounts.mutate(a.id,data=>{data.farm.coins+=3000;});accounts.farmBuy(a.id,'land',1);accounts.farmBuy(a.id,'land',2);accounts.farmBuy(a.id,'land',3);accounts.farmBuy(a.id,'land',4);for(const i of [0,1,3,4])accounts.farmBuy(a.id,'carrot',i);accounts.farmBuy(a.id,'wateringCan');const beforeWater=accounts.load(a.id).farm.wateringCans;const watered=accounts.farmWater(a.id,0);assert.equal(watered.farm.wateringCans,beforeWater-1);assert.deepEqual([0,1,3,4].map(i=>watered.farm.plots[i].watered),[1,0,0,0]);
    accounts.mutate(a.id,data=>{data.farm.plots[0]=null;data.farm.landCount=1;});
    const farmStart=accounts.farmBuy(a.id,'carrot',0);
    assert.equal(farmStart.farm.landCount,1);
    assert.throws(()=>accounts.harvest(a.id,0),/未成熟/);
    now+=86400000;assert.equal(accounts._plotStage(accounts.load(a.id).farm.plots[0]),1);assert.throws(()=>accounts.harvest(a.id,0),/未成熟/);now+=86400000;assert.equal(accounts._plotStage(accounts.load(a.id).farm.plots[0]),2);assert.throws(()=>accounts.harvest(a.id,0),/未成熟/);now+=86400000;assert.equal(accounts._plotStage(accounts.load(a.id).farm.plots[0]),3);
    const neighbors=accounts.farmNeighbors(a.id);
    assert.equal(neighbors.length,1);
    const stolen=accounts.farmSteal(b.id,a.id,0);
    assert.equal(stolen.amount,1);
    assert.throws(()=>accounts.farmSteal(b.id,a.id,0),/只能偷取一次|冷却/);
    const coinsBeforeHarvest=accounts.load(a.id).farm.coins;
    const harvested=accounts.harvest(a.id,0);
    assert.equal(harvested.farm.harvests,1);
    assert.equal(harvested.farm.inventory.carrot,2,'the stolen unit is transferred as produce');
    assert.equal(harvested.farm.coins,coinsBeforeHarvest,'harvesting stores produce instead of selling automatically');
    assert.equal(accounts.load(a.id).points.balance,60,'farm harvest adds no challenge points');
    const unitPrice=accounts.load(a.id).farm.market.crops.carrot.price;
    const sold=accounts.farmSell(a.id,'carrot',2);
    assert.equal(sold.farm.inventory.carrot,0);
    assert.equal(sold.farm.coins,coinsBeforeHarvest+unitPrice*2,'produce sells at the current simulated market quote');
    assert.throws(()=>accounts.farmSell(a.id,'carrot',1),/库存不足/);
    const seedPlot=accounts.farmBuy(a.id,'wheat',0),readyBefore=seedPlot.farm.plots[0].readyAt;
    accounts.farmBuy(a.id,'fertilizer');const fertilized=accounts.farmFertilize(a.id,0);
    assert(fertilized.farm.plots[0].fertilized&&fertilized.farm.fertilizer===0);
    assert(fertilized.farm.plots[0].readyAt<readyBefore,'fertilizer advances growth');
    assert.throws(()=>accounts.farmFertilize(a.id,0),/已经施过肥/);
    accounts.mutate(a.id,data=>{data.farm.landCount=6;data.farm.plots=Array.from({length:6},(_,i)=>({cropId:'watering-'+i,seed:'carrot',plantedAt:now,readyAt:now+86400000*3,growthDays:3,work:0,watered:0,stolen:0}));});
    accounts.farmBuy(a.id,'wateringCanUpgrade');accounts.farmBuy(a.id,'wateringCan');
    assert.equal(accounts.load(a.id).farm.wateringCanTier,1);
    const upgraded=accounts.farmWater(a.id,4);assert.equal(upgraded.farm.wateringCans,18);assert.deepEqual(upgraded.farm.plots.map(p=>p.watered),[0,1,1,0,1,1]);assert.equal(upgraded.farm.plots[4].timeBoostedMs,3*86400000*.25);
    const cashBeforeBank=upgraded.farm.coins;accounts.farmBank(a.id,'deposit',1000);now+=86400000;const banked=accounts.farmBank(a.id,'withdraw',1000);
    assert.equal(banked.farm.bank.savings,1,'daily simple interest is credited as classroom farm coins');
    const sharesBefore=banked.farm.bank.shares;accounts.farmBank(a.id,'buyShare',2);assert.equal(accounts.load(a.id).farm.bank.shares,sharesBefore+2);
    now+=86400000;const shareQty=accounts.load(a.id).farm.bank.shares;accounts.farmBank(a.id,'sellShare',shareQty);assert.equal(accounts.load(a.id).farm.bank.shares,0);
    assert.equal(accounts.load(a.id).farm.coins>cashBeforeBank-1000,true,'bank and market trades settle back into the farm coin balance');
    accounts.farmExchange(a.id);assert.throws(()=>accounts.farmExchange(a.id),/每天只能兑换一次/);
    const visit=accounts.farmVisit(a.id,b.id);
    assert.equal(visit.farm.landCount,1);

    accounts.db.prepare('UPDATE saves SET data=? WHERE user_id=?').run(JSON.stringify({version:1,lessons:{},battleLevel:1,farm:{coins:77,harvests:2,plots:[{seed:'wheat',plantedAt:100,readyAt:200,work:4},null,null,null,null,null]},best:{},totalChars:0}),a.id);
    const migrated=accounts.load(a.id);
    assert.equal(migrated.farm.coins,77);
    assert.equal(migrated.farm.landCount,6,'旧六地块不回收');
    assert.equal(migrated.farm.plots.length,6);
    assert.equal(migrated.farm.plots[0].seed,'wheat','旧作物数据保留');
    const badge=()=>classroom.publicConfig().shop.find(item=>item.id==='badge');
    accounts.awardPoints(b.id,{amount:200,reason:'库存回归',eventId:'stock-funding'});
    accounts.redeem(b.id,'badge','stock-last');
    assert.equal(badge().stock,0,'公开配置读取数据库实时库存');
    assert.equal(accounts.load(b.id).shop.find(item=>item.id==='badge').stock,0,'存档包含实时库存');
    classroom.update({rewards:{participation:3}});assert.equal(badge().stock,0,'保存其他设置不会补回库存');
    accounts.close();classroom=new ClassroomStore(directory);accounts=new AccountStore(directory,{now:()=>now,config:()=>classroom.config});
    assert.equal(badge().stock,0,'重启保留已消耗库存');
    const restock=classroom.publicConfig().shop;restock.find(item=>item.id==='badge').stock=4;classroom.update({shop:restock});
    assert.equal(badge().stock,4,'教师设置的是当前可兑换余量');
    accounts.redeem(b.id,'badge','stock-after-restock');assert.equal(badge().stock,3);
    classroom.update({shop:restock});assert.equal(badge().stock,4,'相同配置数量也能明确补货');
    accounts.close();classroom=new ClassroomStore(directory);accounts=new AccountStore(directory,{now:()=>now,config:()=>classroom.config});
    assert.equal(badge().stock,4,'教师补货持久化');
    assert.throws(()=>classroom.update({shop:[{...restock[0],stock:-1}]}),/范围无效/);
    assert.equal(badge().stock,4,'非法配置不修改库存');
    const pendingBeforeDelete=accounts.orders(b.id,{status:'pending'}).length;
    accounts.redeem(b.id,'badge','delete-pending-a');
    accounts.redeem(b.id,'badge','delete-pending-b');
    assert.equal(accounts.orders(b.id,{status:'pending'}).length,pendingBeforeDelete+2);
    const stockBeforeDelete=badge().stock;
    const deleted=accounts.deleteStudent(b.id);
    assert.equal(deleted.id,b.id);assert.throws(()=>accounts.load(b.id),/存档不存在/);
    assert.equal(accounts.db.prepare('SELECT count(*) AS n FROM students WHERE id=?').get(b.id).n,0);
    assert.equal(accounts.db.prepare('SELECT count(*) AS n FROM results WHERE user_id=?').get(b.id).n,0);
    assert.equal(accounts.db.prepare('SELECT count(*) AS n FROM farm_steals WHERE thief_id=? OR target_id=?').get(b.id,b.id).n,0);
    assert.equal(badge().stock,stockBeforeDelete+pendingBeforeDelete+2,'all unfulfilled redemptions are restocked when a student is deleted');
    assert.throws(()=>accounts.deleteStudent(b.id),/账号不存在/);
    const deleteClassRows=await accounts.importStudents([{className:'删除测试班',name:'删一',studentNo:'101'},{className:'删除测试班',name:'删二',studentNo:'102'}]);
    const classIds=deleteClassRows.created.map(row=>row.id);
    classroom.update({classYears:{'删除测试班':2},classGrades:{'删除测试班':[2]}});
    const classDeleted=accounts.deleteClass('删除测试班');
    assert.equal(classDeleted.count,2);assert.deepEqual(classDeleted.users.map(row=>row.id),classIds);
    assert(!accounts.classes().includes('删除测试班'));
    assert.equal(accounts.db.prepare('SELECT count(*) AS n FROM saves WHERE user_id IN (?,?)').get(...classIds).n,0);
    checkClassroomUI();checkThousandRewards();checkRewardClock();checkGuestCleanup();
    console.log('ALL PROGRESSION CHECKS PASSED');
  })().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{if(accounts)accounts.close();fs.rmSync(directory,{recursive:true,force:true});});
}catch(error){console.error(error);if(accounts)accounts.close();fs.rmSync(directory,{recursive:true,force:true});process.exitCode=1;}


