'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net'),{spawn}=require('node:child_process');
const WebSocket=require('ws');
const {AccountStore}=require('../lib/accounts.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'typehero-update-ui-'));let child,browser;
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
(async()=>{
  const store=new AccountStore(dir),{created:[{id}]}=await store.importStudents([{name:'牧草测试',className:'四年级1班',studentNo:'001'}]);
  await store.changePassword(id,'chunlei','pasture-pass');store.mutate(id,d=>{d.farm.coins=0;});store.close();
  const port=await freePort(),teacher=await freePort();
  child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env:{...process.env,DATA_DIR:dir,TYPEHERO_LOOPBACK:'1',PORT:String(port),TEACHER_PORT:String(teacher),ADMIN_PASSWORD:'update-ui-test'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Server timeout')),15000);child.stdout.on('data',b=>{if(String(b).includes('localhost:')){clearTimeout(timer);resolve();}});child.once('exit',()=>{clearTimeout(timer);reject(Error('Server stopped'));});});
  assert.equal((await fetch('http://127.0.0.1:'+port+'/version-admin.js')).status,404);
  assert.equal((await fetch('http://127.0.0.1:'+teacher+'/version-admin.js')).status,200);
  const unauth=new WebSocket('ws://127.0.0.1:'+port),messages=[];
  unauth.on('message',b=>messages.push(JSON.parse(b)));await new Promise(r=>unauth.once('open',r));
  unauth.send(JSON.stringify({type:'admin_version_settings',settings:{automatic:true,source:'github',mirror:''}}));
  await new Promise(r=>setTimeout(r,100));assert(!fs.existsSync(path.join(dir,'version-update.json')));assert(!messages.some(m=>m.type==='admin_version_state'));unauth.terminate();
  browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER?{executablePath:process.env.TEST_BROWSER}:{}),args:['--enable-unsafe-swiftshader']});
  const p=await browser.newPage({viewport:{width:1366,height:1000}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:'+teacher);
  await p.evaluate(()=>{
    const grid=document.querySelector('#reward-rules .config-grid');
    for(const [id,label] of [['reward-harvest','首次收获'],['reward-win','首次获胜'],['reward-tutorial','新手首课积分'],['reward-lesson','每课首次完成'],['reward-game-completion','各游戏每日首个达标记录']]){
      const field=document.createElement('label');field.append(label);
      const input=document.createElement('input');input.id=id;input.type='number';field.append(input);grid.append(field);
    }
  });
  await p.fill('#pwd','update-ui-test');await p.press('#pwd','Enter');
  await p.waitForFunction(version=>document.querySelector('#version-current').textContent.includes('v'+version),require('../package.json').version);
  assert.equal(await p.locator('#reward-harvest,#reward-win,#reward-tutorial,#reward-lesson,#reward-game-completion').count(),0,'teacher startup removes cached legacy career reward fields');
  assert.doesNotMatch(await p.locator('#reward-rules').innerText(),/首次收获|首次获胜|新手首课积分|每课首次完成/);
  assert.equal(await p.locator('#reward-daily-practice').inputValue(),'2');
  assert.equal(await p.locator('#reward-regular-practice').inputValue(),'1');
  assert.equal(await p.locator('#version-auto').isChecked(),false);assert.equal(await p.locator('#version-install').isDisabled(),true);
  assert.equal(await p.locator('#version-panel').evaluate(el=>el.closest('.teacher-page').id),'page-overview');
  await p.check('#version-auto');await p.selectOption('#version-source','mirror');await p.fill('#version-mirror','https://mirror.example/');await p.click('#version-save');
  await p.waitForFunction(()=>document.querySelector('#version-status').textContent.includes('已保存'));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'version-update.json'),'utf8')),{automatic:true,source:'mirror',mirror:'https://mirror.example/'});
  await p.uncheck('#version-auto');await p.selectOption('#version-source','github');await p.fill('#version-mirror','');await p.click('#version-save');
  await p.waitForFunction(()=>document.querySelector('#version-status').textContent.includes('已保存'));
  await p.evaluate(()=>versionDesk.receive({type:'admin_version_state',state:{currentVersion:'5.2.0',automatic:false,source:'github',mirror:'',phase:'available',latest:{version:'5.3.0',notes:'下一版本测试'},updateAvailable:true,canInstall:true,progress:0,message:'发现新版本 v5.3.0'}}));
  assert.equal(await p.locator('#version-install').innerText(),'升级到 v5.3.0');assert.equal(await p.locator('#version-install').isEnabled(),true);
  assert.equal(await p.locator('#version-notes').innerText(),'下一版本测试');
  for(const width of [1000,1366,1920]){await p.setViewportSize({width,height:1000});assert(await p.locator('#version-panel').evaluate(el=>el.scrollWidth<=el.clientWidth));}
  if(process.env.TEST_SCREENSHOT)await p.locator('#version-panel').screenshot({path:process.env.TEST_SCREENSHOT});
  const s=await browser.newPage({viewport:{width:1366,height:900}});s.on('pageerror',e=>errors.push(e.message));
  await s.goto('http://127.0.0.1:'+port);await s.click('#student-account-button');await s.selectOption('#student-class','四年级1班');await s.fill('#student-username','001');await s.fill('#student-password','pasture-pass');await s.click('#student-login-submit');
  await s.waitForSelector('#student-login-modal.hidden',{state:'attached'});await s.click('[data-game-id="farm"]');
  await s.waitForFunction(()=>window.FarmSocial&&window.FarmWorld?.debug().points.length>0);
  await s.evaluate(()=>FarmSocial.openModal('shop'));
  const card=s.locator('[data-crop="pasture"]');await card.waitFor();assert.match(await card.innerText(),/免费种子/);assert.match(await card.innerText(),/每份卖 2 金币/);
  assert.equal(await card.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0),true);
  await card.getByRole('button',{name:'选种',exact:true}).click();await s.evaluate(()=>FarmSocial.closeModal());
  await s.evaluate(()=>document.querySelector('#farm-grid [data-plot="0"]').click());
  await s.waitForFunction(()=>typeof farmTask!=='undefined'&&farmTask?.seed==='pasture');
  await s.evaluate(()=>send({type:'farm_complete',token:farmTask.token,answer:farmTask.text}));
  await s.waitForFunction(()=>ownFarmSave()?.plots?.[0]?.seed==='pasture');
  // Exercise both the detailed plant and the overview mesh generation.
  await s.waitForTimeout(500);await s.evaluate(()=>FarmSocial.openModal('market'));
  assert.match(await s.locator('.fm-inventory').innerText(),/牧草/);
  assert.deepEqual(errors,[]);
  console.log('PASS authenticated update settings, saved mirror/auto toggle, version button, PC layout and zero-coin pasture UI/plant model');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await browser?.close();if(child?.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r));}fs.rmSync(dir,{recursive:true,force:true});});
