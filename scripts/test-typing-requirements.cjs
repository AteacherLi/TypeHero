'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {AccountStore}=require('../lib/accounts.cjs');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'typehero-typing-requirements-'));
const config={typingRequirements:{minCpm:50,minAccuracy:90},rewards:{dailyFirst:{practice:2,race:2,moba:2},regular:{practice:1,race:1,moba:1}}};
const store=new AccountStore(directory,{config:()=>config});
(async()=>{
  const user=await store.create('typing-requirements','测试同学','password');
  assert.equal(store.record(user.id,{eventId:'too-slow',type:'practice',lesson:0,chars:30,cpm:49,acc:100}).points.balance,0);
  assert.equal(store.record(user.id,{eventId:'too-inaccurate',type:'practice',lesson:0,chars:30,cpm:100,acc:89}).points.balance,0);
  assert.equal(store.record(user.id,{eventId:'qualified',type:'practice',lesson:0,chars:30,cpm:50,acc:90}).points.balance,2);
  console.log('PASS teacher-configured typing speed and accuracy thresholds control activity points');
})().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>{store.close();fs.rmSync(directory,{recursive:true,force:true})});
