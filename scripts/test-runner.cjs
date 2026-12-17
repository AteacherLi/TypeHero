'use strict';
const assert = require('node:assert/strict');
const { WordRunnerCore } = require('../public/word-runner.js');
const run = (options = {}) => {
  const game = new WordRunnerCore({ rng: () => 0, ...options });
  game.start(); return game;
};
const advance = (game, seconds) => {
  for (let i = 0; i < Math.round(seconds * 20); i++) game.update(.05);
};
const encounter = (game, kind, lane = game.playerLane, action = 'jump') => {
  game.spawn({ kind, lane, action, z: .999 }); game.update(.05);
};
const core = run({ mode: 'zh', words: ['春天', '流水', '花园', '小鸟', '太阳'] });
assert.deepEqual(core.snapshot().commands.map(c => c.action), ['left', 'right', 'jump']);
assert.equal(new Set(core.snapshot().commands.map(c => c.word)).size, 3);
const original = core.snapshot().objects;
assert(original.every(o => !('word' in o) && !('hint' in o)));
const first = core.commands.left;
for (const key of ['A', 'B', 'C', 'a', 'b', 'c']) assert.equal(core.submit(key), null);
assert.equal(core.performAction('left'), null);
assert.equal(core.performAction('jump', '春天'), null);
assert.equal(core.resolveTarget(first.id), null);
assert.equal(core.resolveTarget(first.id, '小鸟'), null);
assert.equal(core.playerLane, 1);
assert.equal(core.jumpUntil, 0);
assert.equal(core.completed, 0);
assert.equal(core.errors, 6);
assert.equal(core.submit('春天').action, 'left');
assert.equal(core.playerLane, 0);
assert.equal(core.resolveTarget(first.id, '春天'), null);
assert.equal(core.submit(core.commands.left.word), null);
assert.equal(core.submit('流水').action, 'right');
assert.equal(core.playerLane, 1);
assert.equal(core.submit('花园').action, 'jump');
assert.equal(core.submit(core.commands.jump.word), null);
assert.equal(core.chars, 6);
assert.deepEqual(core.snapshot().objects, original);
assert.equal(core.submit(core.commands.right.word).toLane, 2);
assert.equal(core.submit(core.commands.left.word).toLane, 1);
assert.equal(core.submit('未知'), null);
assert.equal(core.errors, 8);
assert.equal(core.combo, 0);
assert.equal(core.bestCombo, 5);
const sparse = run({ mode: 'en', words: ['a', 'B', 'c', 'go', 'gone'] });
for (let i = 0; i < 10; i++) {
  const cards = sparse.snapshot().commands;
  for (const card of cards) {
    assert(card.word.length > 1);
    assert(!cards.some(other => other.id !== card.id && other.word.startsWith(card.word)));
  }
  assert(sparse.submit(cards[i % 2].word));
}
console.log('PASS only full action words move, jump and earn credit; tiny word banks stay unambiguous');
const english = run({ mode: 'en', words: ['apple', 'bird', 'cat', 'dog'] });
assert.equal(english.submit('apple').action, 'left');
assert.equal(english.submit('bird').action, 'right');
english.spawn({ lane: 1, z: 1 - .4 * english.speed / 60 });
assert.equal(english.submit('cat').action, 'jump');
assert.equal(english.chars, 12);
assert.equal(english.jumpAt, 0);
assert.equal(english.submit(english.commands.jump.word), null);
advance(english, .45);
assert.equal(english.lives, 3);
assert(english.drainEvents().some(event => event.type === 'passed'));
encounter(english, 'obstacle', 1, 'lane');
assert.equal(english.lives, 2);
assert.equal(english.snapshot().lastImpact.type, 'hit');
encounter(english, 'obstacle', 0);
assert.equal(english.lives, 2);
advance(english, 1.4);
encounter(english, 'obstacle');
assert.equal(english.lives, 1);
encounter(english, 'obstacle');
assert.equal(english.endReason, 'lives');
assert.equal(english.submit(english.commands.left.word), null);
console.log('PASS immediate jump, high box, other lanes, landing and game over');
const auto = run();
auto.submit(auto.commands.jump.word);
const plan = auto.snapshot().pendingJump;
assert(Math.abs(plan.seconds - 6.85) < .001);
assert.equal(auto.submit(auto.commands.jump.word), null);
advance(auto, 6.6);
assert(auto.snapshot().pendingJump.seconds > 0);
advance(auto, .4);
assert.equal(auto.snapshot().pendingJump, null);
advance(auto, 1);
assert.equal(auto.lives, 3);
assert.equal(auto.completed, 1);
assert.equal(auto.drainEvents().filter(event => event.type === 'takeoff').length, 1);
const queued = run();
queued.spawn({ lane: 1, action: 'lane', z: .98 });
queued.spawn({ lane: 0, action: 'jump', z: .99 });
queued.submit(queued.commands.jump.word);
assert(queued.snapshot().pendingJump.highBox);
advance(queued, .6);
assert.equal(queued.lives, 2);
assert(queued.snapshot().pendingJump.seconds > 6);
assert.equal(queued.jumpUntil, 0);
queued.submit(queued.commands.right.word);
assert.equal(queued.snapshot().pendingJump, null);
queued.submit(queued.commands.jump.word);
assert.equal(queued.snapshot().pendingJump.seconds, null);
queued.stop(); assert.equal(queued.snapshot().pendingJump, null);
queued.start(); assert.equal(queued.snapshot().lastImpact, null);
queued.submit(queued.commands.jump.word);
queued.finish('stopped'); assert.equal(queued.snapshot().pendingJump, null);
console.log('PASS single queued jump, countdown, high box retention, lane/stop/finish reset');
const items = run(); items.objects = [];
encounter(items, 'coin'); encounter(items, 'coin', 0);
assert.equal(items.coins, 1);
encounter(items, 'shield');
assert.equal(items.snapshot().shield, 1);
encounter(items, 'obstacle');
assert.equal(items.lives, 3); assert.equal(items.shield, 0);
encounter(items, 'magnet'); encounter(items, 'coin', 2);
assert.equal(items.coins, 1);
assert(items.objects.some(object => object.kind === 'coin' && object.magnetFlight));
advance(items, .5);
assert.equal(items.coins, 2); assert.equal(items.snapshot().lastPickup.kind, 'coin');
assert(Number.isFinite(items.snapshot().lastCoinAt));
advance(items, 8.1); encounter(items, 'coin', 2);
assert.equal(items.coins, 2); assert.equal(items.snapshot().magnetRemaining, 0);
assert(items.drainEvents().some(event => event.type === 'shield'));
const expiring = run(); expiring.objects = [];
expiring.magnetUntil = .1;
const attracted = expiring.spawn({ kind: 'coin', lane: 2, z: .9 });
expiring.update(.05);
assert(attracted.magnetFlight);
const isolatedFlight = expiring.snapshot().objects.find(object => object.id === attracted.id).magnetFlight;
isolatedFlight.at = -100;
assert.equal(attracted.magnetFlight.at, .05);
advance(expiring, .5);
assert.equal(expiring.coins, 1, 'in-flight collection finishes after magnet expiry');
advance(expiring, .5); assert.equal(expiring.coins, 1);
console.log('PASS coin collection, shield, magnetic collection, effect expiry and event feedback');
const slow = run({ lives: 99 });
assert.equal(slow.speed, 2.8);
advance(slow, 6); assert.equal(slow.lives, 99);
advance(slow, 1.1); assert.equal(slow.speed, 2.8); assert.equal(slow.lives, 99);
advance(slow, 30); const middleSpeed = slow.speed; assert(middleSpeed > 2.8);
advance(slow, 55); assert(slow.speed > middleSpeed && slow.speed <= 9);
assert.equal(slow.status, 'running'); assert.equal(slow.endReason, ''); assert.equal(slow.completed, 0);
assert.equal(slow.playerLane, 1);
slow.start(); assert.equal(slow.speed, 2.8); assert.equal(slow.coins, 0);
slow.stop(); assert.equal(slow.update(1).elapsed, 0);
console.log('PASS gradual acceleration, automatic straight running, endless session, restart and stop');


const paced = run({ lives: 999 });
const times = [], kinds = new Set();
for (let i = 0; i < 1800; i++) {
  paced.update(.05);
  for (const event of paced.drainEvents()) {
    if (event.type === 'spawn') kinds.add(event.object.kind);
    if (['hit', 'shield', 'passed'].includes(event.type)) times.push(paced.elapsed);
  }
  assert(paced.objects.length <= paced.spawnLimit);
  assert.equal(paced.status, 'running');
}
const gaps = times.slice(1).map((time, i) => time - times[i]);
assert(times[0] >= 7 && times[0] <= 8);
assert(gaps.every(gap => gap >= 4 && gap <= 6.2));
assert(gaps.at(-1) < gaps[0]);
assert.deepEqual(kinds, new Set(['coin', 'shield', 'magnet', 'obstacle']));
console.log(`PASS ${times.length} evenly staged obstacles; gaps ${gaps[0].toFixed(1)} → ${gaps.at(-1).toFixed(1)} seconds`);

// Simulate a full hour without consuming events. Every retained collection stays bounded.
const endless = run({ lives: 10000, duration: 10 });
let obstacleCount = 0;
for (let i = 0; i < 3600 * 4; i++) {
  endless.update(.25);
  if (i % 4 === 0) endless.noteTyping(-i - 1, 1);
  assert(endless.objects.length <= endless.spawnLimit);
  assert(endless.events.length <= 256);
  assert(endless.errorByTarget.size <= 3);
  obstacleCount = Math.max(obstacleCount, endless.rowIndex);
}
assert.equal(endless.status, 'running');
assert.equal(endless.speed, 9);
assert(endless.elapsed >= 3600 && obstacleCount > 500);
assert(endless.objects.some(object => object.kind === 'obstacle'));
const commandId = endless.commands.left.id;
endless.noteTyping(commandId, 1);
endless.submit(endless.commands.left.word);
assert(!endless.errorByTarget.has(commandId));
console.log('PASS one-hour endless generation, capped events, active typing targets and bounded objects');

// Use the shipped Three.js math, meshes, cameras and transforms. Stub only the
// drawing surfaces, so this exercises both render paths in Node without a GPU.
const THREE = require('../public/vendor/three.module.js');
const { incoming, RunnerWorld2D, build3D, hudLayout, paintSchoolBoard } = require('../public/runner-world.js');
const barrier={kind:'obstacle',lane:1,action:'jump',z:.95};
const approaching={status:'running',elapsed:5,jumpAt:-3,jumpDuration:1.5,speed:5,playerLane:1,objects:[barrier]};
assert.equal(incoming(approaching),barrier);
const high = { ...barrier, id: 7, action: 'lane' };
const pendingJump = { targetId: 7, seconds: .3 };
assert.equal(incoming({ ...approaching, pendingJump, objects: [{ ...barrier, id: 7 }] }), null);
assert.equal(incoming({ ...approaching, pendingJump, objects: [high] }), high);
for(const state of [{shield:1},{playerLane:2},{jumpAt:5},{objects:[{...barrier,z:.1}]},{status:'stopped'}])
assert.equal(incoming({...approaching,...state}),null);
console.log('PASS only an imminent unprotected collision gets a warning');
const noop = () => {};
const gradient = () => ({ addColorStop: noop });
const labels = [];
const context = new Proxy({ createLinearGradient: gradient, createRadialGradient: gradient,
  fillText: value => labels.push(value) }, { get: (target, key) => target[key] ?? noop });
const parent = { clientWidth: 960, clientHeight: 500, getBoundingClientRect: () => ({}) };
const canvas = { parentElement: parent, getContext: () => context, addEventListener: noop, removeEventListener: noop };
class RenderProbe {
  shadowMap = {};
  info={render:{calls:8,triangles:12000},memory:{geometries:64,textures:18}};
  passes = [];
  sizes = 0;
  getPixelRatio() { return this.dpr; }
  setPixelRatio(value) { this.dpr = value; }
  setSize() { this.sizes++; }
  clearDepth() { this.passes.push('depth'); }
  render(scene, camera) {
    scene.updateMatrixWorld(); camera.updateMatrixWorld();
    this.passes.push(camera.isOrthographicCamera ? 'hud' : 'world');
  }
  dispose() {}
}
global.window={classroomConfig:{identity:{school:'测试学校',author:'测试作者',crest:'assets/test-crest.png'}}};
paintSchoolBoard(context,768,256);assert(labels.includes('测试学校')&&labels.includes('测试作者'),'school sign texture uses teacher-configured identity');labels.length=0;
global.document = { createElement: () => ({ getContext: () => context }), getElementById:id=>id==='school-crest'?{complete:true,naturalWidth:64}:null };
paintSchoolBoard(context,768,256);assert(labels.includes('测试学校')&&labels.includes('测试作者'),'3D signs are rendered from teacher identity configuration');labels.length=0;
const World = build3D({ ...THREE, WebGLRenderer: RenderProbe }, null);
const world = new World(canvas);
const game = run();
world.render(game.snapshot());
assert.deepEqual(world.renderer.passes,['world','world','depth','hud']);
const horizon=world.scene.background;
assert(world.platform.children.length>10);
console.log('PASS repeated platform meshes:',world.platform.children.length*8,'to',world.platform.children.length,'batches; train batches:',world.train.children.length);
for(const scroll of [0,6,39,40,200,321]){
  world.scroll=scroll;world.updateScenery(0,0);
  const batch=world.platform.children[0],matrix=new THREE.Matrix4();
  const actual=Array.from({length:batch.count},(_,i)=>{batch.getMatrixAt(i,matrix);return matrix.elements[14]+world.platform.position.z;});
  assert.deepEqual(actual,world.segments.map(g=>g.position.z).sort((a,b)=>b-a));
}
world.scroll=0;
assert(horizon.isCanvasTexture&&world.train.children.every(o=>o.isInstancedMesh));
world.renderer.passes.length=0;
assert.equal(world.hearts.length, 3);
assert(world.hearts.every(heart => heart.geometry.type === 'ExtrudeGeometry' && heart.material === world.fullHeart));
const version = world.hudTexture.version;
world.render(game.snapshot());
assert.equal(world.hudTexture.version, version);
assert.equal(world.scene.background,horizon);
assert.deepEqual(world.renderer.passes,['world','depth','hud'],'no repeated horizon pass');
const initial = world.hearts.map(mesh => mesh.matrixWorld.clone());
game.submit(game.commands.right.word); advance(game, .4);
encounter(game, 'obstacle'); encounter(game, 'magnet'); encounter(game, 'shield'); encounter(game, 'coin'); advance(game, .5);
world.render(game.snapshot());
assert.equal(world.hearts[2].material, world.emptyHeart);
assert(world.hudItems.shield.pivot.visible && world.hudItems.magnet.pivot.visible);
assert(world.hearts.every((mesh, i) => mesh.matrixWorld.equals(initial[i])));
for (const [w, h] of [[240, 300], [320, 390], [559, 480], [560, 480], [719, 600], [721, 600], [1240, 350]]) {
  parent.clientWidth = w; parent.clientHeight = h;
  world.resize(); const count = world.renderer.sizes; world.resize(); assert.equal(world.renderer.sizes, count);
  world.render(game.snapshot());
  const layout = hudLayout(w);
  assert(layout.pad + layout.leftWidth < layout.right - layout.timeWidth);
  assert(layout.lower + 27 < h * .3);
assert.equal(world.camera.fov, 52);
const threeStats=world.stats();assert.equal(threeStats.mode,'standard-3d');assert.equal(threeStats.platformBatches,21);assert.equal(threeStats.trainBatches,8);assert(threeStats.meshes>0&&threeStats.geometryMB>0);
  const feet = new THREE.Vector3(6.5, .28, 0).project(world.camera);
  assert(feet.x < 1 && feet.y > -.9 && feet.y < -.55);
  const center = world.hearts[0].position.clone().project(world.hudCamera);
  assert(Math.abs((center.x + 1) * w / 2 - layout.hearts[0]) < .01);
}
labels.length = 0;
const flat = new RunnerWorld2D(canvas);
assert.equal(flat.stats().mode,'lite-2d');assert.equal(flat.stats().targetFps,30);assert.equal(flat.stats().fps,null);assert(flat.stats().backingPixels<=1280*720);
flat.render(game.snapshot(),0);flat.render(game.snapshot(),1000/30);assert.equal(flat.stats().fps,30);
assert(world.sm.boardA.map&&world.sm.boardB.map&&world.sm.boardC.map,'3D station supports configurable school identity textures');
assert(flat.background && flat.background !== canvas);
assert.equal(flat.background.width, canvas.width);
assert.equal(flat.background.height, canvas.height);
assert(world.coinHalo.visible);
const angle = world.coinHalo.rotation.y;
advance(game, .1); world.render(game.snapshot());
assert(world.coinHalo.rotation.y > angle);
encounter(game, 'obstacle');
world.render(game.snapshot()); flat.render(game.snapshot());
assert(!world.shieldBubble.visible && world.shieldShards.every(shard => shard.visible));
advance(game, .5);
encounter(game, 'obstacle'); advance(game, .05);
world.render(game.snapshot()); flat.render(game.snapshot());
assert(world.shieldShards.every(shard => !shard.visible));
assert(Math.abs(world.player.rotation.z) > .01);
advance(game, .7); world.render(game.snapshot());
assert(!world.coinHalo.visible && world.player.rotation.z === 0);
encounter(game, 'shield');
labels.length = 0; flat.render(game.snapshot());
assert.equal(labels.filter(label => label === '★').length, 1);
assert(labels.includes('盾') && labels.includes('磁'));
labels.length=0;flat.render({...game.snapshot(),distance:950});
assert(labels.includes('测试学校')&&labels.includes('测试作者')&&labels.includes('1,000 米'),'1 km sign pair shows configured identity and milestone');
const roadside=[];const drawTree=flat.drawTree.bind(flat);
flat.drawTree=(ctx,x,y,size)=>{roadside.push([x,y,size]);drawTree(ctx,x,y,size);};
flat.drawRoadside(context,950);const firstRoadside=roadside.slice();roadside.length=0;
flat.drawRoadside(context,970);assert.notDeepEqual(roadside,firstRoadside,'roadside trees move with runner distance');
// A magnetic coin follows a spatial curve in both rendering paths.
const magneticState = { ...game.snapshot(), elapsed: 100, playerLane: 1,
  jumpAt: -10, lastAction: { type: 'run', at: 0 }, laneAction: { type: 'run', at: 0 },
  objects: [{ id: 50000, kind: 'coin', lane: 2, z: .8,
    magnetFlight: { at: 100, duration: .42, lane: 2, z: .8 } }] };
world.render(magneticState);
const flying = world.objects.get(50000).group;
const origin = flying.position.clone();
world.render({ ...magneticState, elapsed: 100.21 });
assert(Math.abs(flying.position.x - world.player.position.x) < Math.abs(origin.x - world.player.position.x));
assert(flying.position.z > origin.z);
const flatPositions = [], originalDrawObject = flat.drawObject;
flat.drawObject = (...args) => { flatPositions.push({ x: args[2], y: args[3] }); };
flat.render(magneticState); flat.render({ ...magneticState, elapsed: 100.21 });
assert(Math.abs(flatPositions[1].x - flat.width / 2) < Math.abs(flatPositions[0].x - flat.width / 2));
flat.drawObject = originalDrawObject;
labels.length = 0; flat.resize(); flat.render({...magneticState,distance:950});
assert(labels.includes('测试学校')&&labels.includes('测试作者'), 'milestone identity is rendered independently of static background cache');
parent.clientWidth = 3840; parent.clientHeight = 2160;
flat.resize();
assert.deepEqual([canvas.width, canvas.height], [1280, 720]);
assert(labels.includes('测试学校'), 'resized milestone signs retain configured school identity');
assert(labels.includes('1:40'), 'HUD counts elapsed time upward');
assert(!labels.some(text => /SUNLIT|PLATFORM|WELCOME|MIND THE GAP|WAY OUT/.test(String(text))));
const boardMaterials = ['boardA', 'boardB', 'boardC', 'ad1', 'ad2'];
assert(boardMaterials.every(key => world.sm[key].map.image.width === 768));
for (const key of ['tactile', 'yellow', 'paving']) assert.equal(world.sm[key], undefined);
for (const key of ['markers', 'laneGlow', 'stripeJump']) assert.equal(world[key], undefined);
assert.equal(world.sm.conc.color.getHex(), 0x97acbb);
const css = require('node:fs').readFileSync(require.resolve('../public/word-runner.css'), 'utf8');
assert.doesNotMatch(css, /repeating-linear-gradient|wr-leaderboard::before|wr-gold|#ff(?:f2b9|e5a3|ebba|f5d8)/i);
const originalMake = world.makeObject.bind(world);
let allocations = 0;
world.makeObject = object => { allocations++; return originalMake(object); };
for (let i = 0; i < 1200; i++) {
  const object = { id: 60000 + i, kind: i % 2 ? 'obstacle' : 'coin', action: 'jump', lane: 1, z: .9 };
  world.render({ ...magneticState, elapsed: 101 + i * .05, objects: [object] });
  assert.equal(world.objects.size, 1);
  assert([...world.objectPool.values()].every(pool => pool.length <= 32));
}
assert(allocations <= 2, 'recurring scenery reuses object groups');
const pooled = [...world.objectPool.values()].flat()[0].group.children[0];
let disposed = 0; pooled.geometry.addEventListener('dispose', () => disposed++);
flat.destroy(); world.destroy(); world.destroy();
assert.equal(disposed, 1, 'shared geometry is disposed once');
assert.equal(world.objects.size, 0); assert.equal(world.objectPool.size, 0);
delete global.document;
console.log('PASS 3D/Canvas magnetic flight, dynamic school milestones, neutral platforms, mesh reuse and disposal');

console.log('PASS Three.js HUD geometry, fixed pixel anchors, camera framing, resize stability and Canvas fallback');

// Exercise the real input listeners with a minimal Node event fixture (no browser).
const vm = require('node:vm');
const source = require('node:fs').readFileSync(require.resolve('../public/word-runner.js'), 'utf8');
const elements = new Map();
function element() {
  return {
    dataset: {}, children: [], handlers: {}, value: '',
    classList: { add: noop, remove: noop, contains: () => false, toggle: noop },
    addEventListener(name, listener) { this.handlers[name] = listener; },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren() { this.children = []; },
    querySelector(selector) {
      if (selector.startsWith('span')) return this.children[1];
      return this.children.find(child => selector.includes(`"${child.dataset.action}"`));
    },
    querySelectorAll: () => [], setAttribute: noop, blur: noop,
    focus() { doc.activeElement = this; },
  };
}
const screen = element(); elements.set('screen-defense', screen);
Object.defineProperty(screen, 'innerHTML', { set(markup) {
  for (const [, id] of markup.matchAll(/id="([^"]+)"/g)) elements.set(id, element());
}});
const doc = { getElementById: id => elements.get(id), createElement: element,
  body: element(), addEventListener: noop, querySelector: () => true };
doc.body.dataset.screen = 'defense';
let tutorial, mode = 'zh', tick;
const ui = { document: doc, guestMode: true, requireStudent: callback => callback(),
  openTutorial: name => { tutorial = name; }, LearningContent: { mode: () => mode },
  addEventListener: noop, setTimeout: noop, clearTimeout: noop, performance,
  requestAnimationFrame: fn => { tick = fn; return 1; }, cancelAnimationFrame: noop };
ui.window = ui;
vm.runInNewContext(source, ui);
elements.get('runner-tutorial').onclick(); assert.equal(tutorial, 'defense');
const input = elements.get('runner-input');
const type = text => { input.value = text; input.handlers.input({}); };
for (mode of ['zh', 'en']) {
  ui.enterDefense(); ui.startDefense(); tick(100);
  const session = ui.WordRunner.getCore();
  for (const letter of ['a', 'b', 'c', 'A', 'B', 'C']) type(letter);
  assert.equal(session.completed, 0);
  assert.equal(session.playerLane, 1);
  const word = session.commands.left.word;
  if (mode === 'zh') {
    input.handlers.compositionstart(); type('a'); tick(150);
    assert(session.elapsed > 0, 'IME composition must not pause the run');
    input.value = word; input.handlers.compositionend({ data: word });
    type(word); // Some IMEs also send the committed value to the input listener.
  } else {
    type(word.slice(0, 1)); assert.equal(input.value, word[0]); assert.equal(session.completed, 0);
    type(word);
  }
  assert.equal(session.completed, 1); assert.equal(session.chars, word.length);
  assert.equal(session.playerLane, 0); assert.equal(input.value, '');
  type(session.commands.right.word); type(session.commands.jump.word);
  assert.match(elements.get('runner-pending-jump').textContent, /待跳.*秒/);
  type(session.commands.left.word);
  assert.equal(elements.get('runner-pending-jump').textContent, '');
  const beforeBlur = session.elapsed;
  doc.activeElement = doc.body; input.handlers.blur(); tick(200);
  assert(session.elapsed > beforeBlur, 'input blur must not pause the run');
  input.handlers.compositionstart(); tick(250);
  assert(session.elapsed > beforeBlur + .05, 'unfocused IME must not pause the run');
  input.handlers.blur(); input.focus();
  type(session.commands.right.word);
  assert.equal(session.playerLane, 1);
  ui.stopDefense();
}
console.log('PASS input events, IME commit deduplication, English prefixes and tutorial handoff');

// The fixture locks a canvas to its first context, just like a browser canvas.
async function testQuality() {
  const requests = [], imports = [], notes = [], worlds = [];
  let paints = 0;
  const gl = { getExtension: () => null };
  const surface = () => {
    const listeners = new Map();
    return {
      parentElement: parent, dataset: {}, removeAttribute: noop,
      cloneNode: surface,
      replaceWith(next) {
        assert.equal(elements.get('runner-world'), this);
        elements.set('runner-world', next);
      },
      getContext(type) {
        requests.push(type);
        if (this.type && this.type !== type) return null;
        this.type = type;
        return type === '2d' ? context : gl;
      },
      addEventListener(name, fn) {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name).add(fn);
      },
      removeEventListener(name, fn) { listeners.get(name)?.delete(fn); },
      lose() { for (const fn of listeners.get('webglcontextlost')) fn({ preventDefault: noop }); },
    };
  };
  class LockedRenderer extends RenderProbe {
    constructor({ canvas }) {
      super();
      assert(canvas.getContext('webgl2'), 'WebGL must use a fresh canvas');
    }
  }
  context.drawImage = () => paints++;
  doc.createElement = tag => tag === 'canvas' ? surface() : element();
  elements.set('runner-world', surface());
  ui.AudioContext = class {
    state = 'running';
    currentTime = 0;
    createOscillator() {
      return { connect: noop, start: noop, stop: noop, frequency: { setValueAtTime: hz => notes.push(hz) } };
    }
    createGain() {
      return { connect: noop, gain: { setValueAtTime: noop, exponentialRampToValueAtTime: noop } };
    }
  };
  ui.records = [];
  ui.addRecord = record => ui.records.push(record);
  ui.loadModule = async name => {
    imports.push(name);
    if (name === 'three') return { ...THREE, WebGLRenderer: LockedRenderer };
    return { loadVillageKit: async () => null };
  };
  const code = require('node:fs').readFileSync(require.resolve('../public/runner-world.js'), 'utf8');
  vm.runInNewContext(code.replaceAll('import(', 'loadModule('), ui);
  ui.RunnerWorldRenderer = class extends ui.RunnerWorldRenderer {
    constructor(...args) { super(...args); worlds.push(this); }
  };
  const current = () => elements.get('runner-world');
  const settle = () => new Promise(resolve => setImmediate(resolve));
  ui.window.classroomConfig = { graphicsQuality: 'lite' };
  ui.startDefense();
  const lite = current(), session = ui.WordRunner.getCore();
  assert.equal(lite.dataset.renderer, 'canvas2d');
  assert.equal(lite.type, '2d');
  ui.window.classroomConfig.graphicsQuality = 'high';
  for (let i = 0; i <= 120; i++) tick(i * 1000 / 120);
  assert.equal(paints, 31, 'initial frame plus 30 repaints in one second');
  assert(Math.abs(session.elapsed - 1) < 1e-6);
  assert(Math.abs(session.distance - session.baseSpeed) < 1e-6);
  assert.equal(current(), lite);
  assert(requests.every(type => type === '2d'));
  assert.deepEqual(imports, []);
  session.spawn({ kind: 'coin', lane: 1, z: .99999 });
  tick(1010);
  assert.equal(paints, 31);
  assert.deepEqual(notes, [988, 1319, 1976], 'audio still plays between draws');
  type(session.commands.left.word);
  session.finish('lives'); tick(1020);
  assert.equal(ui.records.length, 1);
  assert.equal(ui.records[0].coins, 1);
  assert.equal(elements.get('runner-result-board').children.length, 1);
  console.log('PASS lite 2D only, no imports or GL probe, 30 fps at 120 Hz, real-time speed, audio and leaderboard');

  ui.startDefense(); await settle();
  assert(worlds[0].destroyed && !worlds[0].impl);
  assert.notEqual(current(), lite);
  assert.equal(current().dataset.renderer, 'three');
  assert.deepEqual(imports, ['three', './world-kit.js']);
  tick(2000);
  const original = current();
  ui.window.classroomConfig.graphicsQuality = 'lite';
  tick(2020); assert.equal(current(), original);
  original.lose();
  assert.notEqual(current(), original);
  const fallback = current();
  assert.equal(fallback.type, '2d');
  requests.length = imports.length = 0;
  ui.startDefense(); tick(3000);
  assert.notEqual(current(), fallback);
  assert.equal(current().type, '2d');
  assert(requests.every(type => type === '2d'));
  assert.deepEqual(imports, []);
  ui.stopDefense(); ui.stopDefense();
  ui.window.classroomConfig.graphicsQuality = 'high';
  ui.enterDefense(); ui.startDefense();
  assert.equal(worlds.at(-1).mode, 'loading');
  ui.window.classroomConfig.graphicsQuality = 'lite';
  ui.startDefense(); tick(4000);
  const reentered = current();
  await settle();
  assert.equal(current(), reentered);
  assert.equal(current().type, '2d');
  assert.deepEqual(imports, ['three'], 'cancelled load cannot start village loading');
  ui.stopDefense();
  assert(worlds.every(renderer => renderer.destroyed && !renderer.impl));
  console.log('PASS next-run quality, context replacement, GL loss, restart during async loading and disposal');
}
testQuality().catch(error => { console.error(error); process.exitCode = 1; });



