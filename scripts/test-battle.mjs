import assert from 'node:assert/strict';
import {createBattle,LEVELS,SKILLS,MAP_COORDS,DOCTRINES,applySiegeSnapshot,inBattleViewport,armySlots} from '../public/battle-simulation.mjs';
const step=(battle,seconds)=>{for(let t=0;t<seconds;t+=.05)battle.step(.05);};
let battle=createBattle(1);battle.hit();assert.equal(battle.state.typed,0);battle.start();assert.equal(battle.state.units.length,6);
assert.equal(battle.state.heroZ,MAP_COORDS.heroSpawn);assert.equal(battle.state.towers[2].z,MAP_COORDS.redTowerFront);assert.equal(battle.state.redCore.z,MAP_COORDS.redCore);assert.deepEqual(Object.keys(SKILLS),['q','w','r']);assert.deepEqual([SKILLS.q.cost,SKILLS.q.cooldown,SKILLS.w.cost,SKILLS.w.cooldown,SKILLS.r.cost,SKILLS.r.cooldown],[20,4,25,9,60,18]);assert(!('e' in battle.state.cd));
const untouched=battle.state.redCore.hp;for(let i=0;i<20;i++)battle.hit();assert.equal(battle.state.redCore.hp,untouched);assert.equal(battle.state.towers[2].hp,LEVELS[0].tower);
console.log('PASS countdown and attack range cannot bypass towers');
const custom=createBattle({level:1,name:'课堂训练',doctrine:'vanguard',pressure:1.2,spawn:8,towerScale:.8});
assert.equal(custom.snapshot().levelName,'课堂训练');assert.equal(custom.state.doctrine,'vanguard');
assert.equal(custom.state.towers[2].maxHP,LEVELS[0].tower*.8);
custom.start();custom.state.units=[];const guardedTower=custom.state.redCore.hp;custom.state.energy=100;
for(let i=0;i<12;i++)custom.hit(100,i===11);assert.equal(custom.state.redCore.hp,guardedTower);assert(custom.state.units.some(u=>u.typed));
assert.equal(custom.drainEvents().filter(e=>e.type==='doctrine').length,1);
const guardian=createBattle({doctrine:'guardian'});guardian.start();guardian.state.hp-=20;
guardian.state.units[0].hp=12;for(let i=0;i<12;i++)guardian.hit(100,i===11);
assert(guardian.state.hp>120);assert(guardian.state.units[0].hp>12);
const marksman=createBattle({doctrine:'marksman'});marksman.start();marksman.state.heroZ=0;
marksman.state.units=[{id:'near',side:'red',x:0,z:12,hp:100,maxHP:100,kind:'unit'},{id:'wide',side:'red',x:0,z:17,hp:100,maxHP:100,kind:'unit'}];marksman.state.energy=100;
assert.equal(marksman.command('r'),'星陨降临');assert(marksman.state.units[1].hp<100);
assert.deepEqual(Object.keys(DOCTRINES),['vanguard','guardian','marksman']);
const unchanged=createBattle(1);assert.equal(unchanged.state.towers[2].maxHP,LEVELS[0].tower);
console.log('PASS isolated classroom-level config, tower durability, lane pressure, three functional doctrines, and untouched defaults');
const corePush=createBattle({level:1,doctrine:'vanguard'});corePush.start();corePush.state.units=[];corePush.state.towers.filter(t=>t.side==='red').forEach(t=>t.hp=0);corePush.state.foeHP=0;corePush.state.foeRespawn=60;const protectedCore=corePush.state.redCore.hp;corePush.state.heroZ=70;corePush.step(.05);assert.equal(corePush.state.redCore.hp,protectedCore,'hero cannot bypass the challenge word goal');corePush.state.units=[{id:'test-minion',side:'blue',kind:'unit',x:0,z:72,role:'runner',hp:100,maxHP:100,attackAt:0}];step(corePush,1.3);assert(corePush.state.redCore.hp<protectedCore,'allied minions can attack the enemy core before the hero unlocks it');
console.log('PASS allied minions damage the enemy core while challenge protection still blocks the hero');
step(battle,10);const clock=battle.state.time;battle.pause(true);step(battle,8);assert.equal(battle.state.time,clock);battle.pause(false);
battle.state.energy=100;battle.state.hp-=30;const before=battle.state.energy;assert.equal(battle.command('w'),'晨光复苏');assert(battle.state.energy<before);assert.equal(battle.command('w'),'技能冷却中');
console.log('PASS pause freezes simulation and skill cooldown');
battle=createBattle(1);battle.start();battle.state.energy=100;battle.state.heroZ=20;battle.state.units.find(u=>u.side==='blue').z=26;const hpBefore=battle.state.hp;assert.equal(battle.command('q'),'光矢命中');assert(battle.state.energy<100);assert.equal(battle.command('e'),'未知技能');battle.state.hp-=60;assert.equal(battle.command('w'),'晨光复苏');assert(battle.state.hp>hpBefore-60);assert.equal(battle.snapshot().cd.r,0);
console.log('PASS three tactical skills, expanded lane and enemy hero aggro');
const heroAggro=createBattle(1);heroAggro.start();heroAggro.state.heroZ=-64;heroAggro.state.foeZ=-64;const heroAggroHP=heroAggro.state.hp;heroAggro.step(.05);assert(heroAggro.state.hp<heroAggroHP);
const minionAggro=createBattle(1);minionAggro.start();minionAggro.state.units=minionAggro.state.units.filter(u=>u.side==='red');minionAggro.state.heroZ=-53;minionAggro.state.units.push({id:'test-red-minion',side:'red',kind:'unit',x:0,z:-53,hp:30,maxHP:30,attackAt:0});const minionAggroHP=minionAggro.state.hp;minionAggro.step(.05);assert(minionAggro.state.hp<minionAggroHP);
console.log('PASS enemy minion and enemy hero prioritize and attack the nearby player hero');
battle.state.gold=200;assert.equal(battle.command('sword'),'购买成功');assert.equal(battle.command('sword'),'已经装备');assert.equal(battle.command('boots'),'购买成功');assert.equal(battle.state.boots,true);
console.log('PASS equipment charges once and applies bonuses');
battle=createBattle(1);battle.start();const sequence=[];let hits=0;
for(let i=0;i<6000&&!battle.state.ended;i++){
  battle.step(.05);
  if(i%5===0){battle.hit(100);hits++;}
  if(i%30===0&&battle.state.energy>=20)battle.command('q');
  for(const event of battle.drainEvents())if(event.type==='destroy'&&['r0','r1','rc'].includes(event.id))sequence.push(event.id);
}
assert.deepEqual(sequence,['r0','r1','rc']);assert.equal(battle.state.win,true);assert(hits>40);
console.log('PASS supported typing clears front tower, guard tower, then core: '+hits+' correct chars');
const fresh=createBattle(2);assert.equal(fresh.state.hp,140);assert.equal(fresh.state.typed,0);assert(fresh.state.towers.every(t=>t.hp===t.maxHP));
console.log('PASS replay has no state from previous battle');
fresh.start();fresh.state.hp=0;fresh.state.respawn=2;step(fresh,3);assert(fresh.state.hp>0);assert.equal(fresh.snapshot().dead,false);
console.log('PASS hero respawns and returns to lane');
const idle=createBattle(1);idle.start();const spawnZ=idle.state.heroZ;step(idle,5);assert(idle.state.heroZ>spawnZ);assert.equal(idle.state.typed,0);step(idle,235);assert(idle.state.redCore.hp<idle.state.redCore.maxHP);assert.equal(idle.state.win,true);assert.equal(idle.drainEvents().filter(e=>e.type==='end').length,1);
console.log('PASS autonomous hero marches, attacks and reaches a single settlement without typing');
const dead=createBattle();dead.start();dead.state.hp=0;dead.state.respawn=4;dead.state.xp=23;dead.hit();assert.equal(dead.state.hp,0);assert(dead.state.respawn>0);dead.state.gold=100;assert.equal(dead.command('shield'),'购买成功');assert.equal(dead.state.hp,0);step(dead,5);assert.equal(dead.state.hp,dead.state.maxHP);
console.log('PASS typing level-up and shield purchases cannot bypass death/respawn');
const retreat=createBattle();retreat.start();retreat.state.heroZ=20;retreat.state.foeZ=20;retreat.state.units=[{id:'rear',side:'blue',x:0,z:-50,hp:30,maxHP:30,kind:'unit',attackAt:100}];retreat.step(.05);assert(Math.abs(retreat.state.heroZ-20)<.2);assert(Math.abs(retreat.state.foeZ-20)<.2);
console.log('PASS lost frontline causes bounded retreat instead of teleporting heroes');
const tactical=createBattle();tactical.start();tactical.state.heroZ=0;tactical.state.energy=100;tactical.state.units=[{id:'close',side:'red',x:0,z:12,hp:100,maxHP:100,kind:'unit'},{id:'behind',side:'red',x:0,z:18,hp:100,maxHP:100,kind:'unit'}];assert.equal(tactical.command('q'),'光矢命中');assert.equal(tactical.state.units[1].hp,82);const ultimate=tactical.state.units[0].hp;assert.equal(tactical.command('r'),'星陨降临');assert.equal(tactical.state.units[0].hp,Math.max(0,ultimate-58));assert.equal(tactical.state.units[1].hp,34);
const healer=createBattle();healer.start();healer.state.energy=100;assert.match(healer.command('w'),/生命已满/);assert.equal(healer.state.energy,100);healer.state.units[0].hp=10;assert.equal(healer.command('w'),'晨光复苏');assert.equal(healer.state.units[0].hp,22);
const support=createBattle();support.start();support.state.units=[{id:'guard',side:'blue',kind:'unit',x:0,z:0,hp:30,maxHP:30,attackAt:0}];support.state.foeZ=1;support.state.heroZ=-15;const foeHP=support.state.foeHP;support.step(.05);assert(support.state.foeHP<foeHP);
console.log('PASS piercing, target-centered ultimate, healing allies and friendly minion hero targeting');
const world={serverNow:11000,startAt:1000,counts:{blue:1,red:1},totals:{blue:0,red:0},buildings:{blue:[100,140,200],red:[100,140,200]},ended:false};
const mirror=createBattle().state;applySiegeSnapshot(mirror,world,{hp:0,maxHP:190,foeHP:0,foeMaxHP:100,respawn:5,chars:0,energy:0},'red');assert.equal(mirror.hp,0);assert.equal(mirror.foeHP,0);assert.equal(mirror.maxHP,190);assert.equal(mirror.respawn,5);assert(mirror.heroHealthKnown);const blueFront=mirror.formationFront.blue;assert(mirror.heroZ<=blueFront-5);
world.serverNow+=120000;world.buildings.red=[0,0,100];applySiegeSnapshot(mirror,world,{},'blue');assert.equal(mirror.heroHealthKnown,false);assert(mirror.heroZ>30);assert(Object.values(mirror.formationFront).every(z=>z>=MAP_COORDS.blueCore&&z<=MAP_COORDS.redCore));
assert(inBattleViewport(960,450,1920,752));assert(inBattleViewport(20,30,1920,752));assert(!inBattleViewport(-3,300,1920,752));
const full=armySlots({blue:500,red:500});assert.equal(full.length,1000);assert.equal(full.filter(slot=>slot.side==='blue').length,500);assert(full.every(slot=>Math.abs(slot.x)<=26));assert.equal(new Set(full.map(slot=>`${slot.side}/${slot.row}/${slot.x}`)).size,1000);
assert.equal(armySlots({blue:1,red:2},'red').filter(slot=>slot.side==='blue').length,2);
assert.equal(armySlots({blue:700,red:800}).length,1000);
console.log('PASS independent label anchors, both formation fronts and 1000 distinct visual slots');
for(const level of [1,2,3]){
  for(const doctrine of ['vanguard','guardian','marksman']){
    const run=createBattle({level,doctrine});run.start();
    assert.equal(run.state.goal,[4,7,10][level-1]);assert.equal(run.chooseSupport('march'),false);
    for(let i=0;i<6000&&!run.state.ended;i++){
      run.step(.05);
      if(i%60===0){
        const words=run.state.words;run.hit(100);assert.equal(run.state.words,words);
        run.hit(100,true);
        if(run.state.words===3){
          assert(run.chooseSupport('march'));assert(!run.chooseSupport('spark'));
        }
        assert(run.state.units.filter(u=>u.typed).length<=6);
      }
      if(i%50===0)run.command('q');
    }
    assert.equal(run.state.win,true,level+':'+doctrine);
    assert.equal(run.drainEvents().filter(e=>e.type==='end').length,1);
  }
}
console.log('PASS 3 missions x 3 doctrines, protected cores, word boundaries, support selection, bounded armies and natural wins');
{
  assert.equal(createBattle().snapshot().remaining,600);
  const run=createBattle({battleMinutes:2});
  assert.equal(run.snapshot().remaining,120);
  run.start();run.state.gold=500;
  for(const item of ['armor','focus','hourglass']){
    assert.equal(run.command(item),'购买成功');
    assert.equal(run.command(item),'已经装备');
  }
  assert.equal(run.state.gold,230);
  run.hit();assert.equal(run.state.energy,3.4);
  run.state.foeZ=run.state.heroZ;run.state.units=[];
  run.step(.05);
  assert(Math.abs(run.state.hp-(140-11*LEVELS[0].ai*.8))<1e-6);
  run.state.energy=100;run.command('q');assert.equal(run.snapshot().cd.q,3.2);
  run.state.time=119.95;run.state.towers[2].hp-=5;
  run.pause(true);run.step(.1);assert(!run.state.ended);
  run.pause(false);run.step(.1);run.step(.1);
  assert.equal(run.state.reason,'time');assert.equal(run.state.win,true);
  assert.equal(run.snapshot().remaining,0);assert.equal(run.drainEvents().filter(e=>e.type==='end').length,1);
  const draw=createBattle({battleMinutes:1});draw.start();draw.state.time=59.95;draw.step(.1);
  assert.equal(draw.state.win,null);assert.equal(draw.state.reason,'time');
}
console.log('PASS solo equipment effects, default and configured timers, pause and timeout settlement');
console.log('ALL BATTLE CHECKS PASSED');
