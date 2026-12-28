'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

class Element{
  constructor(){this.value='';this.textContent='';this.disabled=false;this.selectedOptions=[{textContent:'三年级1班 · 001 · 测试同学'}];this.handlers={};}
  addEventListener(type,handler){this.handlers[type]=handler;}
  scrollIntoView(){}
  focus(){}
}
const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
const sent=[],context={console,document:{getElementById:get},window:null,$:get,confirm:()=>true,
  adminSend(message){sent.push(message);return true;},esc:String,StudentImport:{},setTimeout,clearTimeout,
  // Older HTTP contexts may not expose crypto.randomUUID.
  crypto:{}};
context.window=context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../teacher/admin-accounts.js'),'utf8'),context);

get('points-adjust-user').value='student-1';
get('points-adjust-amount').value='-15';
get('points-adjust-reason').value='课堂扣分';
context.adjustStudentPoints();
assert.equal(sent.length,1);
assert.equal(sent[0].type,'admin_points_adjust');
assert.equal(sent[0].amount,-15);
assert.match(sent[0].eventId,/^teacher-adjust-[a-z0-9]+-[a-z0-9]+$/);
assert.equal(get('points-apply').disabled,true);
context.accountAdminMessage({type:'admin_points_adjusted',amount:-15,save:{points:{balance:-15}}});
assert.equal(get('points-apply').disabled,false);
assert.match(get('points-adjust-status').textContent,/当前余额 -15/);

get('points-adjust-amount').value='8';
context.adjustStudentPoints();
assert.equal(sent[1].amount,8);
assert.notEqual(sent[1].eventId,sent[0].eventId);
console.log('PASS teacher point adjustment works without crypto.randomUUID, submits credits and deductions, and restores UI after acknowledgement');
