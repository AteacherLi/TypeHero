'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const content = require('../public/learning-content.js');
const data = require('../public/data/primary-vocabulary.json');
const source = file => fs.readFileSync(require.resolve('../' + file), 'utf8');
const all = [1, 2, 3, 4, 5, 6];
for (const mode of ['zh', 'en']) {
  for (const grades of [[1, 2], [6], [], [2, 1], all]) {
    const rows = data.lessons.filter(r => r.mode === mode && grades.includes(r.grade));
    const words = [...new Set(rows.flatMap(r => r.words))];
    assert.deepEqual(content.lessons(mode, { grades }), rows);
    assert.deepEqual(content.words(mode, { grades }), words);
    const pick = content.text(mode, { grades, count: 1 });
    assert.ok(words.length ? words.includes(pick) : pick === '');
  }
}
const ctx = vm.createContext({ PrimaryVocabulary: data });
vm.runInContext('window = globalThis; let studentAccount = null;', ctx);
vm.runInContext(source('public/learning-content.js'), ctx);
const api = ctx.LearningContent;
assert.deepEqual([...api.allowedGrades()], all);
ctx.classroomConfig = { classGrades: { 一班: [1, 2], 二班: [4] } };
for (const [name, grades] of [['一班', [1, 2]], ['二班', [4]], ['三班', all]]) {
  vm.runInContext('studentAccount = {className:' + JSON.stringify(name) + '}', ctx);
  assert.deepEqual([...api.allowedGrades()], grades);
  assert.deepEqual([...api.words('zh')], content.words('zh', { grades }));
}
ctx.classroomConfig.classGrades.三班 = [3];
assert.equal(api.words('zh', { grades: [1] }).length, 0);
assert.equal(api.lessons('zh', { grade: 2 }).length, 0);

// Synthetic teacher panel; no account files or network.
const inputs = [];
const element = () => ({
  append() {}, before() {},
  querySelector: () => element(),
  querySelectorAll: selector => selector === 'input' ? inputs :
    selector === 'input:checked' ? inputs.filter(i => i.checked) : []
});
const panel = element(), status = {};
const fields = { 'classroom-control-panel': panel, 'classroom-config-status': status };
ctx.document = {
  createElement(tag) {
    const el = element();
    if (tag === 'input') inputs.push(el);
    return el;
  },
  querySelectorAll: () => [],
  getElementById: id => fields[id] || (id === 'competition-class' || id === 'teacher-redemption-orders'
    ? null : {value: ({'reward-podium':'3,2,1','farm-land-prices':'1,2,3,4,5,6','battle-minutes':'10'})[id] || ''})
};
let dirty = false, sent;
ctx.desk = { dirty: () => dirty, orders() {}, publish(key, config) { sent = {key, config}; } };
for (const file of ['teacher/class-grades.js', 'teacher/classroom-admin.js'])
  vm.runInContext(source(file), ctx);
const snapshot = { accounts: [{className:'一班'}], classroomConfig: {} };
ctx.updateClassroomAdmin(snapshot);
assert.equal(inputs.length, 6);
assert.ok(inputs.every(i => i.checked));
dirty = true;
inputs.forEach((i, index) => i.checked = index < 2);
ctx.updateClassroomAdmin(snapshot);
ctx.saveClassroomConfig();
assert.equal(sent.key, 'games');
assert.deepEqual(JSON.parse(JSON.stringify(sent.config.classGrades)), {一班:[1,2]});
inputs.forEach(i => i.checked = false);
sent = null;
ctx.saveClassroomConfig();
assert.equal(sent, null);
assert.match(status.textContent, /至少选择/);
console.log('class-grades tests passed');
