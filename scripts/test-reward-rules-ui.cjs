'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
class Card{
  constructor(dataset){this.dataset=dataset;this.badge=null;}
  querySelector(selector){return selector==='.prize-tag'?this.badge:null;}
  append(item){if(item.className==='prize-tag'){this.badge=item;item.remove=()=>{this.badge=null;};}}
}
const cards=[new Card({lesson:'0'}),new Card({lesson:'6'}),new Card({gameId:'race'}),new Card({gameId:'moba'}),new Card({gameId:'defense'}),new Card({gameId:'farm'})];
const context={studentAccount:{id:'qa-student'},RewardRules:require('../public/reward-rules.js'),cloudSave:{serverNow:Date.now(),clientReceivedAt:Date.now(),activityRewards:{day:require('../public/reward-rules.js').day(Date.now()).day,completed:{practice:false,race:false,moba:false}}},classroomConfig:{rewards:{dailyFirst:{practice:2,race:3,moba:4},regular:{practice:1,race:2,moba:3}}},document:{querySelectorAll:()=>cards,createElement:()=>({className:'',textContent:'',title:'',setAttribute(){},remove(){}})}};
context.window=context;vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/prizes.js'),'utf8'),context);
context.paintPrizes();
assert.equal(cards[0].badge.textContent,'今日首次 +2');assert.equal(cards[1].badge.textContent,'今日首次 +2');
assert.equal(cards[2].badge.textContent,'今日首次 +3');assert.equal(cards[3].badge.textContent,'今日首次 +4');
assert.equal(cards[4].badge,null);assert.equal(cards[5].badge,null);
context.cloudSave.activityRewards={day:require('../public/reward-rules.js').day(Date.now()-86400000).day,completed:{practice:true,race:true,moba:true}};context.paintPrizes();
assert.equal(cards[0].badge.textContent,'今日首次 +2','yesterday’s first reward never suppresses today’s new first reward');
context.cloudSave={serverNow:Date.now(),clientReceivedAt:Date.now(),activityRewards:{day:require('../public/reward-rules.js').day(Date.now()).day,completed:{practice:true,race:false,moba:true}}};context.paintPrizes();
assert.equal(cards[0].badge.textContent,'常规 +1');assert.equal(cards[1].badge.textContent,'常规 +1');
assert.equal(cards[2].badge.textContent,'今日首次 +3');assert.equal(cards[3].badge.textContent,'常规 +3');
context.studentAccount=null;context.paintPrizes();assert(cards.every(card=>card.badge===null));
console.log('PASS point badges share practice across grades, distinguish daily-first/regular rewards, and omit farm/runner');
