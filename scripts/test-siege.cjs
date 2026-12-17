const assert=require('node:assert/strict');const {SiegeMatch}=require('../lib/siege.cjs');let now=10000;
const match=new SiegeMatch(()=> 'abcdefghijklmnopqrstuvwxyz',{now:()=>now,startAt:11000});
match.configure(1000);for(let i=0;i<1000;i++)match.add({id:'p'+i,name:'学生'+i});assert.deepEqual(match.counts(),{blue:500,red:500});
assert(match.input('p0',{challengeId:match.members.get('p0').challengeId,seq:1,text:'a'}).error);now=12000;
const intro=match.intro('p0');assert(match.input('p0',{challengeId:intro.challengeId,seq:1,text:'x'}).error);
const first=match.input('p0',{challengeId:intro.challengeId,seq:1,text:'abcdefghij'});assert.equal(first.self.chars,10);assert.equal(first.challenge.map,undefined,'typing acknowledgements carry only the changed challenge, not the full map');
const duplicate=match.input('p0',{challengeId:intro.challengeId,seq:1,text:'abcdefghij'});assert(duplicate.resync);assert.equal(duplicate.resync.pos,10);assert.equal(match.members.get('p0').chars,10);
for(let i=1;i<1000;i++){const p=match.members.get('p'+i);const answer=p.team==='blue'?'abcdefghij':'abcde';assert(match.input(p.id,{challengeId:p.challengeId,seq:1,text:answer}).self);}
match.step();const state=match.snapshot();assert.equal(state.buildings.red[0],state.buildings.blue[0],'typing does not directly damage buildings');assert(state.totals.blue>state.totals.red);assert.equal(state.counts.blue+state.counts.red,1000);assert(state.leaders.length<=12);assert(Buffer.byteLength(JSON.stringify(state))<6000);
console.log('PASS 1000-member same-match allocation and typing grants skill energy, not remote building damage');
const english=new SiegeMatch(()=> 'hello world',{now:()=>now,startAt:now});
english.add({id:'english',name:'英语测试'});
const englishIntro=english.intro('english');
const englishWord=english.input('english',{challengeId:englishIntro.challengeId,seq:1,text:'hello'});
assert.equal(englishWord.pos,5);
assert.equal(english.input('english',{challengeId:englishWord.challenge.challengeId,seq:2,text:'world'}).error,'输入与当前题目不一致','English word boundaries require a typed space');
assert.equal(english.input('english',{challengeId:englishWord.challenge.challengeId,seq:2,text:' world'}).self.chars,11);
console.log('PASS English phrases preserve typed spaces across online siege batches');
console.log('PASS invalid input and sequence replay rejected; compact shared snapshots');
const batch=match.fieldBatch();
for(let i=0;i<1000;i+=31){
  const p=match.members.get('p'+i);
  for(const [grid,r,exclude] of [[match.heroGrid,44,true],[match.minionGrid,40,false]]){
    const d=u=>(u.x-p.x)**2+(u.z-p.z)**2;
    const expected=match._near(grid,p.x,p.z,r).filter(u=>!exclude||u.id!==p.id).sort((a,b)=>d(a)-d(b)).slice(0,12);
    assert.deepEqual(match._visible(grid,p,r,exclude).map(u=>u.id),expected.map(u=>u.id));
  }
  assert.deepEqual(match.field(p.id,batch),match.field(p.id));
}
console.log('PASS personal visibility and stable nearest-12 selection equal independent snapshots');
const player=match.members.get('p0');assert.equal(player.energy,24);assert.equal(match.command('p0','q'),'军团光矢');assert.equal(match.command('p0','q'),'技能冷却中');
assert.equal(match.duration,600000);now=match.startAt+match.duration;match.step();assert(match.ended);assert.equal(match.winner,'draw');assert.equal(match.results().length,1000);
console.log('PASS skills, time limit and 1000 individual result rows');
now=300000;const botMatch=new SiegeMatch(()=> 'bot training text',{now:()=>now,startAt:now,duration:180000});const botA=botMatch.addBot('ai-a','晨光人机');const botB=botMatch.add({id:'ai-b',name:'赤砂人机',bot:true});assert.equal(botA.bot,true);assert.equal(botB.bot,true);assert.deepEqual(botMatch.counts(),{blue:1,red:1});
for(let i=0;i<900;i++){now+=100;botMatch.step();}const botState=botMatch.snapshot();assert(botA.chars>35&&botB.chars>35);assert(botState.bots.total===2&&botState.bots.blue===1&&botState.bots.red===1);assert(botState.leaders.some(p=>p.bot));assert(botMatch.results().every(p=>p.bot));assert(botA.damage+botB.damage>0);assert(botMatch.self('ai-a').bot);
console.log('PASS Siege bots contribute autonomously, use skills and remain visible in state/results');
const {SIEGE_SKILLS}=require('../lib/siege.cjs');assert.deepEqual(Object.keys(SIEGE_SKILLS),['q','w','r']);assert.deepEqual(Object.values(SIEGE_SKILLS).map(s=>[s.cost,s.cooldown]),[[20,4],[25,9],[60,18]]);
now=500000;const timed=new SiegeMatch(()=> 'a'.repeat(100),{now:()=>now,startAt:now+10000});const ai=timed.addBot('opponent','对方人机','red');timed.add({id:'host',name:'房主',team:'blue'});const ai2=timed.add({id:'opponent2',name:'另一对方人机',team:'red',bot:true});assert.equal(ai.team,'red');assert.equal(ai2.team,'red');now+=10000;timed.step();assert.equal(ai.chars,0);now+=1000;timed.step();assert.equal(ai.chars,0);now+=1000;timed.step();assert(ai.chars<=1);const contribution=ai.chars;timed.step();assert.equal(ai.chars,contribution);
const lateBot=timed.addBot({id:'late-bot',name:'后来人机',team:'red'});timed.step();assert.equal(lateBot.chars,0);assert.equal(timed.counts().red,3);
console.log('PASS explicit opponent assignment and no countdown, repeated-tick or late-join bot windfall');
const caster=timed.members.get('host');caster.energy=100;timed.buildings.blue[0]=100;const castEnergy=caster.energy;assert.match(timed.command('host','w'),/生命已满/);assert.equal(caster.energy,castEnergy);timed.buildings.blue[0]=20;assert.equal(timed.command('host','w'),'支援修复');assert.equal(timed.buildings.blue[0],32);assert.equal(timed.command('host','e'),'未知技能');assert.equal(timed.command('host','constructor'),'未知技能');assert(Number.isFinite(caster.energy));
ai.energy=60;timed.botStep(now);assert(ai.cd.r>now);ai.energy=25;ai.cd.r=now+18000;timed.buildings.red[0]=10;timed.botStep(now);assert(ai.cd.w>now);assert(timed.buildings.red[0]>10);
console.log('PASS bot ultimate/repair decisions work between input ticks and ineffective casts spend nothing');
now=700000;const scores=new SiegeMatch(()=> 'a'.repeat(100),{now:()=>now,startAt:now,duration:180000});scores.add({id:'early',name:'早到'});now+=120000;const late=scores.add({id:'late',name:'晚到'});late.chars=60;late.score=60;now+=60000;scores.step();assert.equal(scores.results().find(p=>p.id==='late').cpm,60);const finalScores=scores.results();now+=600000;assert.deepEqual(scores.results(),finalScores);assert.equal(scores.command('late','q'),'当前不能使用技能');
now=1500000;const rejoin=new SiegeMatch(()=> 'a'.repeat(100),{now:()=>now,startAt:now});const student=rejoin.add({id:'student',name:'同学',accountId:'account-1'});now+=1000;assert(rejoin.input('student',{text:'aaaa',seq:1,challengeId:student.challengeId}).self);student.energy=50;rejoin.command('student','q');rejoin.leave('student');now+=1000;const restored=rejoin.add({id:'student',name:'同学',accountId:'account-1'});assert.equal(restored.chars,4);assert.equal(restored.energy,30);assert.equal(restored.seq,2);assert(restored.cd.q>now);assert.equal(rejoin.results().length,1);
now+=1000;const bad=rejoin.input('student',{text:'a',seq:restored.seq,challengeId:restored.challengeId,errors:Infinity});assert.equal(bad.self.errors,0);assert(Number.isFinite(bad.self.energy));assert.equal(rejoin.self('student').serverNow,now);
console.log('PASS per-player elapsed CPM, stable final scores and reconnect retains score/cooldown/challenge');
now+=10000;const small=new SiegeMatch(()=> 'movement text',{now:()=>now,startAt:now});small.configure(2);const mover=small.add({id:'mover',team:'blue'}),blocker=small.add({id:'blocker',team:'red'});assert.equal(small.map.lanes,1);mover.x=0;mover.z=0;blocker.x=1.1;blocker.z=0;mover.attackAt=now;const hp=blocker.hp;assert.equal(small.move(mover.id,{x:1,z:0}).ok,true);small.step();assert.equal(mover.x,0,'hero collision prevents walking through another hero');assert(blocker.hp<hp,'automatic attack hits an in-range player-controlled hero without typing');assert.equal(small.self(mover.id).id,mover.id);const view=small.field(mover.id);assert(view.entities.some(entity=>entity[0]===blocker.id));assert.equal(view.self.id,mover.id);
const minionCollision=new SiegeMatch(()=> 'minion collision',{now:()=>now,startAt:now});minionCollision.configure(2);const footman=minionCollision.add({id:'footman'});footman.x=0;footman.z=0;minionCollision.minions.set('blocking-minion',{id:'blocking-minion',kind:'minion',team:'red',lane:0,x:1.1,z:0,yaw:Math.PI,hp:100,maxHP:100,attackAt:now+2000,speed:0,damage:8});assert.equal(minionCollision.move(footman.id,{x:1,z:0}).ok,true);minionCollision.step();assert.equal(footman.x,0,'player hero collision prevents walking through an enemy minion');
const battlefield=new SiegeMatch(()=> 'army text',{now:()=>now,startAt:now});battlefield.configure(1000);assert.equal(battlefield.map.lanes,5);assert.equal(battlefield.map.towersPerLane,4);assert(battlefield.map.halfLength>small.map.halfLength);console.log('PASS population-scaled arena, individual hero state, hero/minion collision, close combat and personal nearby field');

// Isolate steering from unrelated waves, tower fire and deaths. Exercise the
// normal authoritative tick, including both target selection and combat.
function arena(size = 2) {
  const game = new SiegeMatch(() => 'route', { now: () => now, startAt: now });
  game.configure(size);
  game.nextWaveAt = Infinity;
  for (const s of game.map.structures) s.attackAt = Infinity;
  return game;
}

function fighter(game, kind, team, x, z, lane = 0) {
  const id = `${team}-${kind}`;
  if (kind === 'hero') return Object.assign(game.add({ id, team }), { x, z, lane });
  const m = { id, kind, team, lane, x, z, hp: 100, maxHP: 100, yaw: 0, attackAt: now, speed: 8.8, damage: 8 };
  game.minions.set(id, m);
  return m;
}

// Check the swept segment, not just the endpoint: a chord or a teleport
// through the plinth must fail even if its destination is legal.
function checkSegment(game, p, x = p.x, z = p.z) {
  const dx = p.x - x, dz = p.z - z;
  assert(Number.isFinite(dx) && Number.isFinite(dz) && Number.isFinite(p.yaw));
  assert(Math.abs(p.x) <= game.map.halfWidth - 1 && Math.abs(p.z) <= game.map.halfLength - 1);
  for (const s of game.map.structures) {
    if (s.hp <= 0) continue;
    const t = Math.max(0, Math.min(1, ((s.x - x) * dx + (s.z - z) * dz) / (dx * dx + dz * dz || 1)));
    const gap = Math.hypot(x + t * dx - s.x, z + t * dz - s.z);
    assert(gap >= (s.kind === 'tower' ? 5.2 : 12.6) - 1e-6, `${p.id} crossed ${s.id}: ${gap}`);
  }
}

function tick(game, p, ms = 50) {
  const { x, z } = p;
  now += ms;
  game.step();
  checkSegment(game, p, x, z);
  const step = Math.hypot(p.x - x, p.z - z);
  assert(step <= (p.speed ?? 10) * Math.min(ms, 120) / 1000 + 1e-6, 'no teleport');
  assert.equal(p.moving, step > 1e-6);
}

function checkSiege(game, p, target) {
  const distance = Math.hypot(target.x - p.x, target.z - p.z);
  const range = (target.kind === 'tower' ? 4.2 : 11.6) + (p.kind === 'hero' ? 4.8 : 4.6);
  assert(distance <= range + 1e-6 && distance >= range - .21, `${p.id} stopped at ${distance} vs ${range}`);
  const { x, z } = p, hp = target.hp;
  for (let i = 0; i < 25; i++) {
    tick(game, p);
    assert.deepEqual([p.x, p.z, p.moving], [x, z, false], 'no shuffling between swings');
  }
  assert(target.hp < hp, 'can attack from the stopping position');
  assert(game.events.some(e => e.type === 'strike' && e.source === p.id && e.target === target.id && e.side === p.team));
}

for (const team of ['blue', 'red']) {
  const forward = team === 'blue' ? 1 : -1;
  const enemy = team === 'blue' ? 'red' : 'blue';
  for (const kind of ['hero', 'minion']) {
    const game = arena(1000);
    const p = fighter(game, kind, team, 0, -forward * (game.map.halfLength - 20), 2);
    const passed = new Map();
    for (let i = 0; i < 800; i++) {
      const before = p.z;
      tick(game, p, [50, 120, 75, 35][i % 4]);
      if (!p.moving) break;
      assert((p.z - before) * forward > 0, 'steady forward progress past friendly towers');
      for (const s of game.map.bySide[team]) {
        if (s.lane !== 2 || Math.abs(s.z - p.z) > 1) continue;
        assert(Math.abs(p.x) > 5, 'actual lateral detour');
        if (passed.has(s.id)) assert.equal(Math.sign(p.x), passed.get(s.id), 'keeps the same side');
        passed.set(s.id, Math.sign(p.x));
      }
    }
    assert.equal(passed.size, 4);
    checkSiege(game, p, game.frontTower(enemy, 2));

    // Switching lanes: another live enemy tower lies directly across the route.
    const cross = arena(60), target = cross.frontTower(enemy, 2);
    const u = fighter(cross, kind, team, -8, target.z, 2);
    let offset = 0;
    for (let i = 0; i < 70; i++) {
      tick(cross, u);
      offset = Math.max(offset, Math.abs(u.z - target.z));
      if (!u.moving) break;
    }
    assert(offset > 5.2, 'detour around a non-target enemy tower');
    checkSiege(cross, u, target);

    const siege = arena();
    for (const s of siege.map.bySide[enemy]) if (s.kind === 'tower') s.hp = 0;
    const core = siege.map.bySide[enemy].find(s => s.kind === 'core');
    const attacker = fighter(siege, kind, team, 0, core.z - forward * 28);
    for (let i = 0; i < 50; i++) { tick(siege, attacker); if (!attacker.moving) break; }
    checkSiege(siege, attacker, core);
  }

  for (const side of ['blue', 'red']) {
    for (const kind of ['tower', 'core']) {
      const game = arena(), s = game.map.bySide[side].find(b => b.kind === kind);
      const z = s.z - (kind === 'core' ? Math.sign(s.z) : 0);
      const p = fighter(game, 'hero', team, -18, z);
      p.attackAt = Infinity;
      let offset = 0;
      for (let i = 0; i < 70 && p.x < 16; i++) {
        assert(game.move(p.id, { x: 1, z: 0 }).ok);
        tick(game, p, 100);
        offset = Math.max(offset, Math.abs(p.z - z));
      }
      assert(p.x >= 16 && offset > (kind === 'core' ? 11 : 5), `held input passes ${s.id}`);
    }
  }
}
console.log('PASS both teams: continuous hero/minion detours, manual slides, stable tower/core range and strike events');

{
  const game = arena(), tower = game.frontTower('blue', 0);
  const p = fighter(game, 'hero', 'blue', 0, tower.z - 9);
  for (let i = 0; i < 6; i++) tick(game, p);
  assert.notEqual(p.x, 0);
  tower.hp = 0;
  const x = Math.abs(p.x);
  for (let i = 0; i < 32; i++) tick(game, p);
  assert(p.z > tower.z + 6 && Math.abs(p.x) < x, 'destroyed tower releases the route immediately');
}
{
  const game = arena(), p = fighter(game, 'hero', 'blue', 0, -10);
  const obstacle = fighter(game, 'minion', 'blue', 0, -5);
  obstacle.speed = 0;
  for (let i = 0; i < 50; i++) {
    tick(game, p);
    assert(Math.hypot(p.x - obstacle.x, p.z - obstacle.z) >= 1.5 - 1e-6);
  }
  assert(p.z > 10, 'no alternating sidesteps behind a stationary unit');
}
{
  // Block the chosen tangent where a simple sideways slide cannot fit.
  const game = arena(), tower = game.frontTower('blue', 0);
  const p = fighter(game, 'hero', 'blue', 0, tower.z - 18);
  const guard = fighter(game, 'minion', 'blue', -6, tower.z);
  guard.speed = 0;
  let previous, triedLeft = false, passedRight = false;
  for (let i = 0; i < 130; i++) {
    const before = { x: p.x, z: p.z, moving: p.moving };
    tick(game, p);
    if (p.moving && before.moving && previous) {
      assert(Math.hypot(p.x - previous.x, p.z - previous.z) > .1, 'no two-tick oscillation');
    }
    previous = before;
    triedLeft ||= p.x < -3;
    passedRight ||= p.x > 5.2 && p.z >= tower.z;
    assert(Math.hypot(p.x - guard.x, p.z - guard.z) >= 1.5 - 1e-6);
  }
  assert(triedLeft && passedRight && p.z > tower.z + 12, 'retreat and switch sides when the gap is sealed');
}
{
  const game = arena(), tower = game.frontTower('blue', 0);
  const core = game.map.bySide.red.find(s => s.kind === 'core');
  const p = fighter(game, 'hero', 'blue', tower.x, tower.z);
  const m = fighter(game, 'minion', 'red', core.x, core.z);
  now += 50; game.step();
  checkSegment(game, p); checkSegment(game, m);
  assert(m.z < core.z, 'recover inside the arena even at the centre of a core');
}
{
  const game = arena(1000), start = new Map();
  for (let i = 0; i < 1000; i++) {
    const p = game.add({ id: `crowd-${i}` });
    checkSegment(game, p);
    if (i % 13 === 0) { game.spawn(p); checkSegment(game, p); }
    start.set(p, p.z);
  }
  for (let i = 0; i < 60; i++) {
    now += 50; game.step();
    if (i % 10 === 9) for (const p of start.keys()) checkSegment(game, p);
  }
  for (const [p, z] of start) assert((p.z - z) * (p.team === 'blue' ? 1 : -1) > 15, `${p.id} stalled in formation`);
}
console.log('PASS destroyed tower, sealed tangent, embedded recovery, safe 1000-player spawn and sustained column progress');
{
  const game=new SiegeMatch(()=> 'one  二　three ',{now:()=>now,startAt:now+1000,durationMs:7000,duration:9});
  const p=game.add({id:'typing'});
  assert.equal(game.snapshot().remaining,7);
  now+=1000;
  const send=text=>game.input(p.id,{text,challengeId:p.challengeId,seq:p.seq});
  p.gold=500;
  for(const key of ['focus','armor','hourglass']){
    assert.equal(game.command(p.id,key),'购买成功');
    assert.equal(game.command(p.id,key),'已经装备');
  }
  assert.equal(p.gold,230);
  assert(send('onex').error);assert.equal(p.pos,0);
  assert.equal(send('one').pos,5);
  game.leave(p.id);game.add({id:p.id});
  assert.equal(game.intro(p.id).pos,5);assert(game.self(p.id).items.armor);
  assert.equal(send('二th').pos,9);
  const end=send('ree');assert.equal(end.pos,0);
  assert.equal(p.chars,9);assert.equal(p.goldEarned,9);assert.equal(game.totals[p.team],9);
  assert(Math.abs(p.energy-30.6)<1e-6);
  game.damageTarget({team:'red'},p,20);assert.equal(p.hp,p.maxHP-16);
  game.command(p.id,'q');assert.equal(p.cd.q-now,3200);
  now+=7001;game.step();assert(game.ended);assert.equal(game.reason,'time');
  assert.equal(game.endAt,game.startAt+7000);assert(send('o').error);
}
console.log('PASS durationMs, spaced batches, rejoin, equipment effects and time limit');
console.log('ALL SIEGE CHECKS PASSED');
