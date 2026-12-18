'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process');
const {AccountStore}=require('../lib/accounts.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'typehero-shelves-')),errors=[];
let child,browser;
async function test(){
  const store=new AccountStore(dir);
  const {created:[{id}]}=await store.importStudents([{name:'测试甲',className:'星星班',studentNo:'001'},{name:'测试乙',className:'一年级1班',studentNo:'001'}]);
  await store.changePassword(id,'chunlei','test-grade-pass');
  store.mutate(id,d=>{d.farm.coins=1000;});
  store.farmBuy(id,'carrot',0);store.farmBuy(id,'wateringCan');store.farmWater(id,0);store.close();
  child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env:{...process.env,DATA_DIR:dir,TYPEHERO_LOOPBACK:'1',PORT:'3694',TEACHER_PORT:'13694',ADMIN_PASSWORD:'grade-test'},stdio:['ignore','pipe','inherit'],windowsHide:true});
  await new Promise((resolve,reject)=>{child.stdout.on('data',b=>{if(String(b).includes('localhost:'))resolve()});child.on('exit',()=>reject(Error('server stopped')))});
  browser=await chromium.launch({executablePath:process.env.TEST_BROWSER,headless:true,args:['--enable-unsafe-swiftshader']});
  async function visit(port){
    const p=await browser.newPage({viewport:{width:1366,height:768}});
    p.setDefaultTimeout(10000);p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    await p.goto('http://127.0.0.1:'+port+'/');return p;
  }
  const teacher=await visit(13694);
  await teacher.fill('#pwd','grade-test');await teacher.press('#pwd','Enter');await teacher.click('#tab-students');
  async function move(year){
    await teacher.selectOption('[aria-label="星星班所属年级"]',String(year));
    await teacher.click('#save-years');await teacher.waitForFunction(()=>document.querySelector('#year-status').textContent.startsWith('已保存'));
  }
  await move(2);
  await teacher.selectOption('#account-year-filter','2');
  await teacher.waitForFunction(()=>document.querySelectorAll('#student-account-body tr').length===1);
  assert.match(await teacher.innerText('#student-account-body'),/测试甲/);
  await teacher.click('#tab-content');
  for(const [grade,title] of [[1,'一年级贴纸'],[2,'二年级书签'],[0,'全校通用券']]){
    await teacher.click('#shop-years [data-grade="'+grade+'"]');await teacher.click('#teacher-shop-add');
    await teacher.fill('[data-shop-field="title"]',title);
  }
  await teacher.click('#save-goods');await teacher.waitForFunction(()=>document.querySelector('#goods-status').textContent.startsWith('已保存'));
  const student=await visit(3694);
  await student.click('#student-account-button');await student.selectOption('#student-class','星星班');
  assert.equal(await student.locator('#student-class option:checked').evaluate(o=>o.parentElement.label),'二年级');
  await student.fill('#student-username','001');await student.fill('#student-password','test-grade-pass');await student.click('#student-login-submit');
  await student.waitForSelector('#student-login-modal.hidden',{state:'attached'});
  await student.click('[aria-controls="reward-book"]');
  const shop=student.locator('#student-reward-shop');
  assert.match(await shop.innerText(),/二年级书签/);assert.match(await shop.innerText(),/全校通用券/);assert.doesNotMatch(await shop.innerText(),/一年级贴纸/);
  await teacher.click('#tab-students');await move(1);
  await student.waitForFunction(()=>document.getElementById('student-reward-shop').innerText.includes('一年级贴纸'));
  assert.doesNotMatch(await shop.innerText(),/二年级书签/);
  console.log('PASS teacher groups, filter, multi-shelf save, student login groups and live shelf reassignment');
  await student.click('#reward-close');
  await student.evaluate(()=>{
    window.glyphLog=[];
    const proto=CanvasRenderingContext2D.prototype,fill=proto.fillText;
    proto.fillText=function(text,x,y,...rest){
      if(this.canvas.width===1024&&this.canvas.height===384){
        const m=this.measureText(text),t=this.getTransform();
        window.glyphLog.push({text,left:t.e+(x-m.actualBoundingBoxLeft-8)*t.a,right:t.e+(x+m.actualBoundingBoxRight+8)*t.a,top:t.f+y-m.actualBoundingBoxAscent-8,bottom:t.f+y+m.actualBoundingBoxDescent+8});
      }
      return fill.call(this,text,x,y,...rest);
    };
  });
  await student.click('[data-game-id="farm"]');
  await student.waitForFunction(()=>window.FarmWorld?.debug().labels[0]?.includes('可浇水'),null,{timeout:30000});
  const coords=await student.evaluate(()=>FarmWorld.debug().points[0]);
  await student.mouse.move(...coords);
  await student.waitForFunction(()=>glyphLog.some(g=>g.text.includes('可浇水')));
  const labels=await student.evaluate(()=>glyphLog.slice(-3));
  assert.match(labels[0].text,/胡萝卜/);assert.match(labels[1].text,/生长/);assert.match(labels[2].text,/可浇水/);
  for(const [i,g] of labels.entries()){
    assert(g.left>=0&&g.right<=1024&&g.top>=0&&g.bottom<=384);
    if(i)assert(g.top>=labels[i-1].bottom);
  }
  await teacher.click('#tab-students');
  await teacher.check('[aria-label="选择班级 星星班 批量升年级"]');
  teacher.once('dialog',dialog=>dialog.accept());
  await teacher.click('#bulk-promote-classes');
  await teacher.waitForFunction(()=>document.querySelector('#year-status').textContent.includes('批量升高 1 个'));
  assert.equal(await teacher.locator('[aria-label="星星班所属年级"]').inputValue(),'2');
  await teacher.click('#save-years');await teacher.waitForFunction(()=>document.querySelector('#year-status').textContent.startsWith('已保存'));
  assert.deepEqual(errors,[]);console.log('PASS rendered crop labels and bulk-promoted selected class by one grade');
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r));}fs.rmSync(dir,{recursive:true,force:true});});
