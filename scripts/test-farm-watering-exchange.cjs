
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
const {AccountStore}=require('../lib/accounts.cjs');
const {ClassroomStore,DEFAULT_CONFIG}=require('../lib/classroom.cjs');
(async()=>{
 let now=Date.UTC(2026,11,16,9);
 const config=structuredClone(DEFAULT_CONFIG);
 const store=new AccountStore(null,{memory:true,now:()=>now,config:()=>config});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'farm-rules-'));
 const classroom=new ClassroomStore(dir);
 try{
  const {id}=await store.create('greenhouse','农场测试','chunlei');
  store.mutate(id,d=>{d.farm.coins=1000;});
  store.farmBuy(id,'carrot',0);store.farmBuy(id,'wateringCan');
  const start=store.load(id).farm.plots[0],initialReadyAt=start.readyAt;
  const watered=store.farmWater(id,0).farm.plots[0];
  assert.equal(watered.watered,1);
  assert.equal(watered.wateredUntil,now+300000,'water keeps the soil wet for five minutes');
  assert.equal(watered.readyAt,initialReadyAt-3*86400000*.25,'water adds 25 percentage points to overall growth');
  assert.equal(watered.timeBoostedMs,3*86400000*.25);
  assert.throws(()=>store.farmWater(id,0),/剩余 5分00秒后可浇水/,'server prevents watering while wet');
  assert.throws(()=>store.farmTask(id,0,'carrot','zh'),/土地还湿润/,'typing-water challenge also observes cooldown');
  const view=store.load(id).farm.plots[0];
  assert.equal(view.wateredUntil,now+300000,'remaining wet deadline is sent to the client');
  now+=299000;assert.equal(Math.ceil((view.wateredUntil-now)/1000),1);
  now+=1000;
  const again=store.farmWater(id,0).farm.plots[0];
  assert.equal(again.watered,2);assert.equal(again.wateredUntil,now+300000);

  classroom.update({farm:{waterDurationMs:420000,waterGrowthPercent:35},runnerExchange:{coinCost:30,points:6}});
  assert.equal(classroom.config.farm.waterDurationMs,420000);
  assert.equal(classroom.config.farm.waterGrowthPercent,35);
  assert.deepEqual(classroom.config.runnerExchange,{coinCost:30,points:6});
  assert.throws(()=>classroom.update({farm:{waterGrowthPercent:101}}),/范围无效/);
  assert.throws(()=>classroom.update({runnerExchange:{coinCost:-1}}),/范围无效/);

  Object.assign(config.farm,{waterDurationMs:300000,waterGrowthPercent:25,coinExchangeCost:50,coinExchangePoints:5});
  config.runnerExchange={coinCost:20,points:4};
  let saved=store.record(id,{type:'defense',mode:'zh',chars:30,cpm:60,acc:95,distance:180,coins:40,runnerCoinReward:40,eventId:'runner-earn-1'});
  assert.equal(saved.runnerCoins,30,'runner wallet is persisted and reward is bounded by validated run distance');
  saved=store.record(id,{type:'defense',mode:'zh',chars:30,cpm:60,acc:95,distance:6,coins:1000,runnerCoinReward:1000,eventId:'runner-forged-reward'});
  assert.equal(saved.runnerCoins,31,'client cannot mint coins beyond validated distance');
  assert.equal(saved.points.balance,0,'runner rewards only coins before conversion');
  saved=store.farmExchange(id);
  assert.equal(saved.farm.coins,766);assert.equal(saved.points.balance,5,'only farm coin exchange credits learning points');assert.equal(saved.farm.exchangeAvailable,false);
  assert.throws(()=>store.farmExchange(id),/每天只能兑换一次/);
  saved=store.runnerExchange(id);
  assert.equal(saved.runnerCoins,11);assert.equal(saved.points.balance,9,'runner exchange adds exactly four points');assert.equal(saved.runnerExchangeAvailable,false);
  store.mutate(id,d=>d.runnerCoins+=20);assert.throws(()=>store.runnerExchange(id),/今天已经兑换过/);
  console.log('PASS configurable wet-soil cooldown, 25% water growth, anti-repeat watering, teacher settings, distance-capped runner wallet and separate daily exchanges');
 }finally{store.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});


