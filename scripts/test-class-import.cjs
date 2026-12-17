const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {AccountStore}=require('../lib/accounts.cjs'),{parse}=require('../public/student-import.js');
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'arena-class-'));let store=new AccountStore(folder);
(async()=>{
 const rows=parse('姓名,学号,班级\r\n张三,001,三年级1班\r\n李四,001,三年级2班');assert.equal(rows[0].studentNo,'001');assert.equal(parse('班级\t姓名\t学号\n三年级1班\t王五\t0002')[0].studentNo,'0002');assert.throws(()=>parse('班级,姓名,学号\n一班,甲,01\n一班,乙,01'),/重复/);assert.throws(()=>parse('班级,姓名,学号\n一班,,01'),/姓名/);assert.throws(()=>parse('班级,学号\n一班,1'),/表头/);
 assert.deepEqual(parse('年级,班级,姓名,学号\n三年级,1班,甲,001\n4,1班,乙,001').map(r=>r.className),['三年级1班','四年级1班']);
 assert.throws(()=>parse('年级,班级,姓名,学号\n三年级,四年级1班,甲,001'),/不一致/);
 const issued=await store.importStudents(rows);assert.equal(issued.created.length,2);const [a,b]=issued.created;assert.notEqual(a.username,b.username);assert.equal(a.password,'chunlei');assert.equal(b.password,'chunlei');assert.deepEqual(store.classes(),['三年级1班','三年级2班']);
 await assert.rejects(store.login('001',a.password),/选择班级/);await assert.rejects(store.login('001','not-chunlei','x','三年级2班'),/不正确/);const login=await store.login('001',a.password,'x','三年级1班');assert.equal(login.user.name,'张三');store.record(a.id,{chars:30,type:'practice',lesson:0,eventId:'one'});
 const repeated=await store.importStudents([{...rows[0],name:'张同学'}]);assert.equal(repeated.created.length,0);assert.equal(repeated.existing.length,1);assert.equal((await store.login('001',a.password,'x','三年级1班')).save.totalChars,30);
 const guest=new AccountStore(folder,{memory:true}),ga=guest.createGuest(),gb=guest.createGuest();guest.record(ga,{chars:25,type:'practice'});assert.equal(guest.load(gb).totalChars,0);const task=guest.farmTask(ga,0).task;guest.completeFarm(ga,task.token,task.text);assert(guest.load(ga).farm.plots[0]);assert.equal(store.load(a.id).farm.plots[0],null);guest.deleteGuest(ga);assert.throws(()=>guest.load(ga));guest.close();
 store.close();store=new AccountStore(folder);assert.equal((await store.login('001',b.password,'x','三年级2班')).user.name,'李四');assert.equal((await store.login(a.username,a.password)).save.totalChars,30);
 console.log('PASS class roster validation, leading zeros, same number in different classes, login, repeat import preserving passwords/saves, persistent metadata and isolated ephemeral guest farm');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{store.close();fs.rmSync(folder,{recursive:true,force:true});});


