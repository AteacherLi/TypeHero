const assert=require('node:assert/strict');
const {AccountStore}=require('../lib/accounts.cjs'),{waterArea,upgradeCost}=require('../public/farm-rules.js');
(async()=>{
 let now=Date.now(),store=new AccountStore(null,{memory:true,now:()=>now});
 try{
  const {id}=await store.create('water','测试');
  store.mutate(id,d=>{d.farm.coins=20000;d.farm.landCount=100;d.farm.plots=Array.from({length:100},(_,i)=>({cropId:'crop'+i,seed:'carrot',readyAt:now+259200000,plantedAt:now,watered:0}));});
  for(let tier=0;tier<4;tier++){
   const before=store.load(id).farm,area=waterArea(23,100,tier);
   if(!before.wateringCans)store.farmBuy(id,'wateringCan');
   const snapshot=store.load(id).farm,next=store.farmWater(id,23).farm;
   assert.equal(next.wateringCans,snapshot.wateringCans-1);
   assert.equal(area.length,(tier+1)**2);
   for(let i=0;i<100;i++)assert.equal(next.plots[i].watered,snapshot.plots[i].watered+Number(area.includes(i)));
   now+=300000;
   if(tier<3){const coin=next.coins;store.farmBuy(id,'wateringCanUpgrade');assert.equal(store.load(id).farm.coins,coin-upgradeCost(null,tier));}
  }
  assert.throws(()=>store.farmBuy(id,'wateringCanUpgrade'),/16格/);
  assert.equal(store.load(id).farm.wateringCanTier,3);
  store.mutate(id,d=>d.farm.wateringCans=0);assert.throws(()=>store.farmWater(id,23),/不足/);
  assert.throws(()=>store.farmWater(id,'23'),/编号/);
  console.log('PASS 1/4/9/16 plot server watering, cost, saved tiers and validation');
 }finally{store.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
