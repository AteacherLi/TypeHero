'use strict';
const assert = require('node:assert/strict');
const {positions, waterArea, upgradeCost} = require('../public/farm-rules.js');

assert.deepEqual([0,1,2,3].map(t => upgradeCost({},t)), [360,720,1080,null]);
assert.deepEqual([0,1,2].map(t => upgradeCost({wateringCanUpgradePrice:125},t)), [125,250,375]);
assert.equal(upgradeCost({wateringCanUpgradePrice:0},2), 0);
for (const tier of [-1,1.5,4]) assert.equal(upgradeCost({},tier), null);

assert.equal(positions.length, 100);
assert.equal(new Set(positions.map(p => p.x + ',' + p.z)).size, 100);
assert.deepEqual([0,5,6,7,8,9,10,11].map(i => [positions[i].x,positions[i].z]), [
  [-4.6,1.5],[4.6,6.4],[0,14.4],[-4.6,14.4],[4.6,14.4],[-9.2,14.4],[9.2,14.4],[0,19.3]
]);
assert.deepEqual([0,1,2,3].map(t => waterArea(23,100,t).length), [1,4,9,16]);
assert.deepEqual(waterArea(0,1,3), [0]);
assert.deepEqual(waterArea(0,6,1), [0,1,3,4]);
assert.deepEqual(waterArea(5,6,1), [1,2,4,5]);
assert.deepEqual(waterArea(4,9,2), [0,1,2,3,4,5,6,7,8]);
assert.deepEqual(waterArea(9,16,1), [7,9,12,14]);
assert.deepEqual(waterArea(23,100,2), [12,14,18,21,23,25,34,36,38]);
assert.deepEqual(waterArea(99,100,3), [61,62,64,66,72,73,75,77,83,84,86,88,94,95,97,99]);
for (const args of [[-1,6,1],[6,6,2],[0,0,1],[100,101,3],[2.5,9,1],[1,5,-1],[1,5,4]]) {
  assert.deepEqual(waterArea(...args), []);
}

// Derive ranks from the world coordinates independently of the shared grid lookup.
const axis = key => [...new Set(positions.map(p => p[key]))].sort((a,b) => a-b);
const xs = axis('x'), zs = axis('z');
const grid = positions.map(p => [xs.indexOf(p.x),zs.indexOf(p.z)]);
let cases = 0;
for (let count=1; count<=100; count++) {
  for (let index=0; index<count; index++) {
    const [x,z] = grid[index];
    for (let tier=0; tier<=3; tier++) {
      const actual = waterArea(index,count,tier);
      assert(actual.includes(index));
      assert.equal(new Set(actual).size,actual.length);
      let maximum=0, matches=false;
      for (let left=x-tier; left<=x; left++) {
        for (let top=z-tier; top<=z; top++) {
          let size=0, same=true;
          for (let i=0; i<count; i++) {
            const [cx,cz] = grid[i];
            if (cx<left || cx>left+tier || cz<top || cz>top+tier) continue;
            if (!actual.includes(i)) same=false;
            size++;
          }
          maximum=Math.max(maximum,size);
          if (same && size===actual.length) matches=true;
        }
      }
      assert(matches && actual.length===maximum, JSON.stringify({index,count,tier,actual,maximum}));
      cases++;
    }
  }
}
console.log('PASS waterArea (' + cases + ' combinations) and upgradeCost');
