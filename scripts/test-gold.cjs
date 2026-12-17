const assert = require('node:assert/strict');
const { SiegeMatch, SIEGE_ITEMS } = require('../lib/siege.cjs');

async function main() {
  let now = 10000;
  const match = new SiegeMatch(() => 'a'.repeat(100), { now: () => now, startAt: now, duration: 180000 });
  const player = match.add({ id: 'student', team: 'blue' });
  assert.equal(player.gold, 40);
  const message = { challengeId: player.challengeId, seq: player.seq, text: 'aaaa' };
  assert(match.input(player.id, { ...message, text: 'b' }).error);
  assert.equal(player.gold, 40);
  assert.equal(match.input(player.id, message).self.gold, 44);
  assert(match.input(player.id, message).resync);
  assert.equal(player.gold, 44);
  assert.equal(player.goldEarned, 4);
  assert(match.input(player.id, { challengeId: player.challengeId, seq: player.seq, text: 'a'.repeat(60) }).error);
  assert.equal(player.goldEarned, 4);
  assert.equal(match.command(player.id, 'sword'), '金币不足');
  for (const key of ['constructor', '__proto__', 'toString', null, {}, ['sword']]) {
    assert.equal(match.command(player.id, key), '未知技能');
  }
  console.log('PASS correct characters earn gold once, invalid/rate-limited/replayed input earns nothing');

  for (const [kind, reward] of [['minion', 5], ['hero', 20], ['tower', 35], ['core', 100]]) {
    const victim = { id: kind, kind, team: 'red', hp: 1, deaths: 0, x: 0, z: 0 };
    const before = player.gold;
    match.damageTarget(player, victim, 1);
    assert.equal(player.gold, before + reward);
    match.damageTarget(player, victim, 1);
    assert.equal(player.gold, before + reward);
  }
  const sameTeam = { id: 'ally', kind: 'hero', team: 'blue', hp: 1 };
  const earned = player.goldEarned;
  match.damageTarget(player, sameTeam, 100);
  assert.equal(player.goldEarned, earned);
  console.log('PASS enemy minion/hero/tower/core rewards settle once and friendly units grant nothing');

  const balance = player.gold;
  assert.equal(match.command(player.id, 'sword'), '购买成功');
  assert.equal(player.atk, 30);
  assert.equal(match.command(player.id, 'sword'), '已经装备');
  assert.equal(player.gold, balance - SIEGE_ITEMS.sword.cost);
  assert.equal(match.command(player.id, 'boots'), '购买成功');
  assert.equal(player.speed, 13);
  player.hp = 80;
  assert.equal(match.command(player.id, 'shield'), '购买成功');
  assert.equal(player.hp, 130);
  assert.equal(player.maxHP, 210);
  assert.equal(player.goldEarned, earned);
  assert.equal(player.gold, balance - 180);
  const view = match.self(player.id);
  assert.deepEqual(view.items, { sword: true, boots: true, shield: true });
  view.items.sword = false;
  assert.equal(player.items.sword, true);

  player.x = 0; player.z = 0; player.attackAt = now;
  const enemy = match.add({ id: 'enemy', team: 'red' });
  enemy.x = 0; enemy.z = 3; enemy.attackAt = Infinity;
  match._rebuildGrids();
  match._autoAttacks(now);
  assert.equal(enemy.hp, enemy.maxHP - 30);
  enemy.z = 100;
  match._rebuildGrids();
  match.move(player.id, { x: 1, z: 0 });
  match._moveHeroes(.1, now);
  assert(Math.abs(player.x - 1.3) < 1e-8);
  match.leave(player.id);
  assert.equal(match.command(player.id, 'shield'), '当前不能使用技能');
  const restored = match.add({ id: player.id });
  assert.equal(restored, player);
  assert.equal(restored.speed, 13);
  match.spawn(player);
  assert.equal(player.hp, 210);
  assert.equal(player.atk, 30);

  const dead = match.add({ id: 'dead', team: 'blue' });
  dead.hp = 0; dead.respawnAt = now + 5000; dead.gold = 70;
  assert.equal(match.command(dead.id, 'shield'), '购买成功');
  assert.equal(dead.hp, 0);
  assert.equal(dead.maxHP, 210);
  assert.equal(dead.respawnAt, now + 5000);
  delete dead.gold; delete dead.goldEarned; delete dead.items; delete dead.atk; delete dead.speed;
  assert.equal(match.self(dead.id).gold, 40);
  now += 180000;
  assert.equal(match.command(player.id, 'boots'), '当前不能使用技能');
  console.log('PASS authoritative purchases charge once, apply attack/speed/HP, survive reconnect and respect death/end state');

  const { createBattle, applySiegeSnapshot } = await import('../public/battle-simulation.mjs');
  const solo = createBattle();
  solo.hit(); assert.equal(solo.state.gold, 40);
  solo.start();
  for (let i = 0; i < 20; i++) solo.hit();
  assert.equal(solo.state.gold, 60);
  assert.equal(solo.state.goldEarned, 20);
  assert.equal(solo.drainEvents().filter(event => event.type === 'gold').length, 20);
  assert.equal(solo.command('sword'), '购买成功');
  assert.equal(solo.state.atk, 18);
  assert.equal(solo.state.goldEarned, 20);
  solo.pause(true); solo.hit(); assert.equal(solo.state.gold, 0);
  const world = { serverNow: 1000, startAt: 0, buildings: { blue: [100, 140, 200], red: [100, 140, 200] } };
  applySiegeSnapshot(solo.state, world, { gold: 23, goldEarned: 83, items: { boots: true }, maxHP: 210, hp: 190 });
  assert.equal(solo.state.gold, 23);
  assert.equal(solo.state.goldEarned, 83);
  assert.equal(solo.state.items.boots, true);
  assert.equal(solo.state.boots, true);
  console.log('PASS solo typing emits a gold event per character and network snapshots retain wallet/equipment');

  const { readFileSync } = require('node:fs');
  const { pathToFileURL } = require('node:url');
  const path = require('node:path');
  const threeURL = pathToFileURL(path.join(__dirname, '../public/vendor/three.module.js')).href;
  const THREE = await import(threeURL);
  const source = readFileSync(path.join(__dirname, '../public/battle-effects.mjs'), 'utf8').replace("from 'three'", `from '${threeURL}'`);
  const { createBattleEffects } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const scene = new THREE.Scene(), sounds = [];
  const effects = createBattleEffects(scene, (...args) => sounds.push(args));
  effects.emit({ type: 'gold', x: 1, z: 2, y: 9, amount: 1 }, true);
  effects.step(.1);
  const coins = scene.getObjectByName('battle:coins');
  assert.equal(coins.count, 1);
  assert.equal(sounds[0][0], 'coin');
  const first = new THREE.Matrix4(); coins.getMatrixAt(0, first);
  effects.step(.1);
  const second = new THREE.Matrix4(); coins.getMatrixAt(0, second);
  assert.notDeepEqual(first.elements, second.elements);
  assert(second.elements[13] > first.elements[13]);
  effects.step(1);
  assert.equal(coins.count, 0);
  scene.traverse(node => { node.geometry?.dispose(); node.material?.dispose(); });
  console.log('PASS real Three.js coin geometry rises, rotates, triggers coin sound and expires');

  const { createBattleAudio } = await import('../public/battle-audio.mjs');
  const listeners = new Map(), tones = [];
  const parameter = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
  const audioNode = () => ({ connect() {}, disconnect() {}, gain: parameter(), pan: parameter() });
  class AudioContext {
    constructor() { this.state = 'running'; this.currentTime = 1; this.sampleRate = 100; this.destination = {}; }
    createGain() { return audioNode(); }
    createDynamicsCompressor() { return { ...audioNode(), threshold: parameter(), ratio: parameter() }; }
    createBuffer() { return { getChannelData: () => new Float32Array(100) }; }
    createStereoPanner() { return audioNode(); }
    createOscillator() {
      return { ...audioNode(), frequency: parameter(), start: () => tones.push('start'), stop() {} };
    }
    close() { return Promise.resolve(); }
  }
  const host = { AudioContext, isSoundEnabled: () => true,
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: name => listeners.delete(name) };
  const audio = createBattleAudio(host);
  audio.start();
  for (const kind of ['coin', 'shop', 'purchase']) {
    const before = tones.length;
    audio.play(kind, 1, 0, true);
    assert(tones.length > before, kind + ' creates audible tones');
  }
  listeners.get('game-sound-change')({ detail: { enabled: false } });
  const before = tones.length;
  audio.play('coin', 1, 0, true);
  assert.equal(tones.length, before);
  audio.stop();
  assert.equal(listeners.size, 0);
  console.log('PASS coin/shop/purchase audio envelopes create tones and obey mute/cleanup');
  console.log('ALL GOLD CHECKS PASSED');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
