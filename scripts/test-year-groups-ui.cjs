'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const net=require('node:net');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
const {AccountStore}=require('../lib/accounts.cjs');
const {ClassroomStore}=require('../lib/classroom.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'typehero-year-groups-'));
let child,browser,store;
async function freePort(){
  const server=net.createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}
async function run(){
  const config=new ClassroomStore(dir);
  store=new AccountStore(dir,{config:()=>config.config});
  const names=Array.from({length:9},(_,i)=>'四年级'+(i+1)+'班');
  await store.importStudents([...names,'六年级1班'].map(className=>({className,name:'界面测试',studentNo:'001'})));
  config.update({classYears:Object.fromEntries([...names.map(name=>[name,4]),['六年级1班',6]])});
  store.close();store=null;
  const port=await freePort(),teacherPort=await freePort();
  child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env:{...process.env,DATA_DIR:dir,TYPEHERO_LOOPBACK:'1',TEACHER_HOST:'127.0.0.1',PORT:String(port),TEACHER_PORT:String(teacherPort),ADMIN_PASSWORD:'year-layout-test'},stdio:['ignore','pipe','pipe'],windowsHide:true});
  let output='';
  child.stdout.on('data',b=>{output+=b;});child.stderr.on('data',b=>{output+=b;});
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{clearInterval(poll);reject(Error('Server timeout '+output));},15000);
    const poll=setInterval(()=>{if(output.includes('localhost:')){clearInterval(poll);clearTimeout(timer);resolve();}},50);
    child.once('exit',code=>{clearInterval(poll);clearTimeout(timer);reject(Error('Server exited '+code+' '+output));});
  });
  browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER?{executablePath:process.env.TEST_BROWSER}:{})});
  const page=await browser.newPage({viewport:{width:1366,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+teacherPort+'/');
  await page.fill('#pwd','year-layout-test');await page.press('#pwd','Enter');await page.click('#tab-students');
  const group=page.locator('.year-group').filter({has:page.locator('h4',{hasText:'四年级'})});
  await group.locator('.year-class-row').last().waitFor();
  assert.equal(await group.locator('.year-class-row').count(),9);
  assert.equal(await group.locator('.year-group-count').innerText(),'共 9 个班 · 9 名学生');
  assert.equal(await page.locator('#year-selected-count').innerText(),'已选 0 个班');
  assert.equal(await page.locator('#bulk-promote-classes').isDisabled(),true);
  await page.evaluate(()=>{
    window.yearGroupFixture={classYears:window.classroomConfig.classYears,accounts:window.classroomAdminAccounts};
    window.yearEditor.render({...window.yearGroupFixture,accounts:[...window.yearGroupFixture.accounts,{className:'四年级1班'}]});
  });
  assert.equal(await group.locator('.year-group-count').innerText(),'共 9 个班 · 10 名学生');
  assert.equal(await group.locator('.year-class-count').first().innerText(),'2 名学生');
  await page.evaluate(()=>window.yearEditor.render(window.yearGroupFixture));
  assert.equal(await group.locator('.year-group-count').innerText(),'共 9 个班 · 9 名学生');
  for(const width of [1000,1366,1920]){
    await page.setViewportSize({width,height:1000});
    const layout=await group.evaluate(el=>{
      const header=el.querySelector('.year-group-header').getBoundingClientRect();
      const rows=[...el.querySelectorAll('.year-class-row')].map(r=>r.getBoundingClientRect());
      return {headerBottom:header.bottom,rows:rows.map(r=>({top:r.top,bottom:r.bottom,left:r.left})),overflow:el.scrollWidth>el.clientWidth||document.documentElement.scrollWidth>innerWidth};
    });
    assert(layout.rows[0].top>=layout.headerBottom,'Heading must be above all class rows');
    assert(!layout.overflow,'PC layout must fit at '+width+'px');
    layout.rows.forEach((row,i)=>{assert.equal(row.left,layout.rows[0].left);if(i)assert(row.top>=layout.rows[i-1].bottom);});
  }
  await page.setViewportSize({width:1366,height:1000});
  await page.check('[aria-label="选择班级 四年级1班 批量升年级"]');
  assert.equal(await group.locator('.year-select-all input').evaluate(el=>el.indeterminate),true);
  assert.equal(await page.locator('#year-selected-count').innerText(),'已选 1 个班');
  await page.check('[aria-label="全选四年级的班级"]');
  assert.equal(await page.locator('#year-selected-count').innerText(),'已选 9 个班');
  assert.equal(await group.locator('.year-class-select input:checked').count(),9);
  if(process.env.TEST_SCREENSHOT)await page.locator('#year-panel').screenshot({path:process.env.TEST_SCREENSHOT});
  await page.click('#clear-selected-classes');
  assert.equal(await group.locator('.year-class-select input:checked').count(),0);
  await page.check('[aria-label="全选四年级的班级"]');
  await page.check('[aria-label="选择班级 六年级1班 批量升年级"]');
  page.once('dialog',d=>d.accept());await page.click('#bulk-promote-classes');
  await page.waitForFunction(()=>document.querySelector('#year-status').textContent.includes('批量升高 10 个'));
  for(const name of names)assert.equal(await page.locator('[aria-label="'+name+'所属年级"]').inputValue(),'5');
  assert.equal(await page.locator('[aria-label="六年级1班所属年级"]').inputValue(),'0');
  await page.click('#save-years');await page.waitForFunction(()=>document.querySelector('#year-status').textContent.startsWith('已保存'));
  await page.reload();await page.fill('#pwd','year-layout-test');await page.press('#pwd','Enter');await page.click('#tab-students');
  await page.waitForFunction(()=>document.querySelectorAll('.year-class-row').length===10);
  assert.equal(await page.locator('[aria-label="四年级1班所属年级"]').inputValue(),'5');
  assert.equal(await page.locator('[aria-label="六年级1班所属年级"]').inputValue(),'0');
  await page.selectOption('[aria-label="四年级1班所属年级"]','4');
  assert.equal(await page.locator('[aria-label="四年级1班所属年级"]').inputValue(),'4');
  assert.deepEqual(errors,[]);
  console.log('PASS nine-class counts, separate headings and rows, PC widths, group selection, promotion, sixth-grade assignment, save/reload and individual reassignment');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
  store?.close();await browser?.close();
  if(child&&child.exitCode===null){child.kill();await new Promise(resolve=>child.once('exit',resolve));}
  fs.rmSync(dir,{recursive:true,force:true});
});
