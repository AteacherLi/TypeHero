'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const content = require('../lib/learning-content.cjs');
const { AccountStore } = require('../lib/accounts.cjs');
const { farmMarket } = require('../lib/farm-market.cjs');
const { DEFAULT_CONFIG } = require('../lib/classroom.cjs');
const context = { window: {}, localStorage: {getItem:()=>null,setItem(){}},CustomEvent:class {} };
context.window=context;context.dispatchEvent=()=>{};vm.createContext(context);
for (const file of ['data/primary-vocabulary.js', 'learning-content.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',file),'utf8'),context);
for(const mode of ['zh','en']) for(let grade=1;grade<=6;grade++) {
  const words=content.words(mode,{grade});assert(words.length>=25);
  assert.deepEqual([...context.LearningContent.words(mode,{grade})],words);
  assert(words.every(w=>mode==='zh'?/^[\u4e00-\u9fff]+$/.test(w):/^[a-z]+$/.test(w)));
  assert(content.lessons(mode,{grade}).every(l=>l.pages&&l.unit&&content.sources[l.bookId]?.sha.length===40));
  assert(content.text(mode,{grade,count:6}).split(' ').every(w=>words.includes(w)));
}
assert(content.words('zh',{grade:3,unit:'荷花'}).includes('莲蓬'));
assert(content.words('en',{grade:3,unit:'Unit 1'}).includes('ruler'));
assert.equal(context.LearningContent.setMode('en'),'en');assert.equal(context.LearningContent.mode(),'en');
console.log('PASS shared offline textbook vocabulary',content.stats());
let now=Date.now();const store = new AccountStore('',{memory:true,now:()=>now});const id=store.createGuest();
for(let i=0;i<5;i++){
  const mode=i%2?'en':'zh',task=store.farmTask(id,0,'carrot',mode).task;
  assert.equal(task.mode,mode);assert(task.text.split(' ').every(w=>content.words(mode).includes(w)));
  const save=store.completeFarm(id,task.token,task.text);
  assert.equal(save.farm.plots[0].ripe,i===4);
  assert.throws(()=>store.completeFarm(id,task.token,task.text),/过期/);
  if(i<4)now+=300000;
}
const harvested=store.harvest(id,0);assert.equal(harvested.farm.inventory.carrot,3);store.close();
const market=farmMarket(Date.now(),DEFAULT_CONFIG.farm);
for(const item of Object.values(market.crops)){assert.equal(item.history.length,7);assert.equal(item.price,item.history.at(-1).price);assert.equal(item.change,item.price-item.history.at(-2).price);}
console.log('PASS mixed-language planting, four 25% watering boosts with five-minute cooldown, harvest and seven-period market prices');
