const assert=require('node:assert/strict');
const {AccountStore}=require('../lib/accounts.cjs');
const {pets,landPrice}=require('../public/farm-rules.js');
const types=Object.keys(pets);
async function test(){
  let now=Date.now(),roll=0;
  const db=new AccountStore(null,{memory:true,now:()=>now,guardRoll:()=>roll});
  try{
    const {id}=await db.create('owner','农场主'),friend=(await db.create('friend','同学')).id;
    const second=(await db.create("second","同学乙")).id;
    db.db.exec("UPDATE students SET class_name='一班'");
    const guest=db.createGuest();
    assert.throws(()=>db.farmBuy(id,'pet','fox'),/金币不足/);
    for(const bad of ['tiger',0,null,[],{},'constructor'])assert.throws(()=>db.farmBuy(id,'pet',bad),/种类无效/);
    db.mutate(id,d=>{
      d.farm.coins=6000;
      d.farm.plots[0]={seed:'carrot',cropId:'ripe',readyAt:now-1,plantedAt:1};
    });
    let balance=6000;
    assert.throws(()=>db.farmBuy(guest,'pet','duck'),/金币不足/);
    db.mutate(guest,d=>d.farm.coins=6000);
    for(const [i,type] of types.entries()){
      assert.equal(db.farmBuy(guest,'pet',type).farm.coins,balance-pets[type].price);
      const {farm}=db.farmBuy(id,'pet',type);
      assert.equal(farm.coins,balance-=pets[type].price);
      assert.equal(farm.petType,type);
      assert.equal(farm.pet,true);
      assert.deepEqual(farm.inventory.pets,types.slice(0,i+1));
      assert.equal(db.farmBuy(id,'pet',type).farm.coins,farm.coins);
      const visit=db.farmVisit(friend,id).farm;
      assert.equal(visit.petType,type);
      assert.equal(visit.inventory,undefined);
      roll=pets[type].guard-1;
      assert.equal(db.farmSteal(friend,id,0).blocked,true);
      assert.throws(()=>db.farmSteal(friend,id,0),/冷却/);
      now+=86400000;
      assert.equal(db.load(friend).farm.inventory.carrot,0);
    }
    assert.equal(db.farmBuy(id,'pet','fox').farm.coins,balance);
    roll=pets.fox.guard;
    assert.equal(db.farmSteal(friend,id,0).amount,1);
    assert.throws(()=>db.farmSteal(second,id,0),/只能偷取一次/);
    db.harvest(id,0);db.farmBuy(id,'carrot',0);now+=3*86400000;
    assert.equal(db.farmSteal(second,id,0).amount,1);
    db.mutate(id,d=>{d.farm.coins=200000;});
    for(let i=1;i<100;i++){
      const before=db.load(id).farm.coins;
      assert.equal(db.farmBuy(id,'land',i).farm.coins,before-landPrice(null,i));
    }
    assert.throws(()=>db.farmBuy(id,'land',100),/顺序/);
    db.farmBuy(id,'berry',99);
    const map=db.farmVisit(friend,id).farm;
    assert.equal(map.landCount,100);assert.equal(map.plots[99].seed,'berry');
    assert.equal(db.load(id).farm.plots.length,100);
    assert.equal(map.plots[0].stolen,1);
    balance=db.load(id).farm.coins;
    for(const legacy of [true,false]){
      db.mutate(id,d=>{delete d.farm.pets;delete d.farm.petType;d.farm.pet=legacy;});
      assert.equal(db.load(id).farm.petType,legacy?'dog':null);
      if(legacy)assert.equal(db.farmBuy(id,'pet').farm.coins,balance);
    }
    now+=3*86400000;assert.ok(db.farmSteal(friend,id,99).amount>0);
  }finally{db.close();}
  // Match the browser's Three.js import map for both farm modules.
  const {pathToFileURL}=require('node:url');
  const threeUrl=pathToFileURL(require.resolve('../public/vendor/three.module.js')).href;
  const hook=require('node:module').registerHooks({resolve(spec,ctx,next){
    return next(spec==='three'?threeUrl:spec,ctx);
  }});
  try{
    const THREE=await import(threeUrl);
    const {createFarmPet}=await import('../public/farm-pets.js');
    const scene=new THREE.Scene(),pet=createFarmPet(scene,.72);
    for(const type of types){
      pet.select(type);
      const actions=new Set();
      for(let frame=0;frame<800;frame++){
        pet.update(1/30,false);
        actions.add(pet.state.action);
        assert.ok(pet.center.z>9&&pet.center.z<10);
      }
      assert.deepEqual([...actions],['巡逻','玩耍','睡觉']);
      pet.greet();pet.update(.05,false);
      assert.equal(pet.state.action,'撒欢');
      assert.equal(scene.children.length,2);
      pet.greet(true);assert.equal(pet.state.action,'护院');
    }
    pet.select(null);assert.equal(scene.children.length,1);
  }finally{hook.deregister();}
  console.log('PASS 百块地、跨学生防重复、七种宠物、领养换班、旧存档、游客、守护、场景和动作');
}
test().catch(error=>{console.error(error);process.exitCode=1;});
