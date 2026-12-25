'use strict';
// Isolated classroom, no real student accounts or school data.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{chromium}=require('playwright');
const {AccountStore}=require('../lib/accounts.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cafe-ui-'));
const root=path.resolve(__dirname,'..'),art=path.join(root,'artifacts','cafe-qa');
const games=require('../arcade-library/catalog.json');
const port=Number(process.env.CAFE_TEST_PORT||3576);
let child,browser;
const errors=[];
async function run(){
 fs.mkdirSync(art,{recursive:true});
 const db=new AccountStore(dir),user=await db.create('cafetest',games[0].author);
 await db.changePassword(user.id,'chunlei','qa-cafe-test');db.awardPoints(user.id,{amount:100});db.close();
 child=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,DATA_DIR:dir,TYPEHERO_LOOPBACK:'1',PORT:String(port),TEACHER_PORT:String(port+10000),ADMIN_PASSWORD:'cafe-qa'},windowsHide:true,stdio:['ignore','pipe','pipe']});
 child.stderr.on('data',b=>console.error(String(b).slice(0,140)));
 await new Promise((ok,fail)=>{child.stdout.on('data',b=>{if(String(b).includes('localhost:'))ok()});child.on('exit',()=>fail(Error('server stopped')));});
 browser=await chromium.launch({executablePath:process.env.TEST_BROWSER||undefined,headless:true,args:['--enable-unsafe-swiftshader']});
 async function visit(p){
   const page=await browser.newPage({viewport:{width:1366,height:768}});
   page.on('pageerror',e=>errors.push(e.message.slice(0,140)));
   page.on('console',e=>{
     if(e.type()!=='error')return;
     if(e.text().includes('focus-without-user-activation')&&e.location().url.includes('/arcade/session/')){
       console.log('Sandbox blocked embedded autofocus:',e.location().url.split('/').at(-1));return;
     }
     errors.push([e.text().slice(0,150),e.location().url.slice(-36)]);
   });
   page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname.slice(-50)])});
   page.setDefaultTimeout(6500);
   await page.goto('http://127.0.0.1:'+p+'/');return page;
 }
 const t=await visit(port+10000);
 await t.fill('#pwd','cafe-qa');await t.press('#pwd','Enter');await t.click('#tab-arcade');
 await t.waitForSelector('#arcade-admin-body tr');assert.equal(await t.locator('#arcade-admin-body tr').count(),8);
 const firstBuiltin=t.locator('#arcade-admin-body tr').first();assert.match(await firstBuiltin.innerText(),/春蕾学校学生作品/);assert.doesNotMatch(await firstBuiltin.innerText(),/作者：杨凤一/);
 await firstBuiltin.locator('[data-edit]').click();assert.equal(await t.inputValue('#arcade-author'),'春蕾学校学生作品');assert.equal(await t.locator('#arcade-author').evaluate(el=>el.readOnly),true);assert.equal(await t.locator('#arcade-author-user').evaluate(el=>el.disabled),true);
 await t.selectOption('#arcade-author-user',user.id);await t.click('#arcade-save-button');
 await t.waitForFunction(()=>document.querySelector('#arcade-upload-status').textContent.includes('已保存'));
 await t.click('#tab-arcade');await t.waitForSelector('#arcade-admin-body tr');
 await t.screenshot({path:path.join(art,'desk.png')});
 const a=await visit(port);
 await a.click('#student-account-button');await a.fill('#student-username','cafetest');await a.fill('#student-password','qa-cafe-test');await a.click('#student-login-submit');
 await a.waitForSelector('#student-login-modal.hidden',{state:'attached'});await a.click('[data-nav="arcade"]');
 await a.waitForSelector('#arcade-catalog article');
 const cards=a.locator('#arcade-catalog article');
 assert.equal(await cards.count(),8);assert.match(await cards.first().innerText(),/作者免费/);
 assert.match(await cards.first().innerText(),/作者：春蕾学校学生作品/);
 await a.screenshot({path:path.join(art,'catalog.png'),fullPage:true});
 for(const [page,selector] of [[a,'.pc-nav button'],[t,'.teachers-nav nav button']]){
   const ys=await page.locator(selector).evaluateAll(btns=>btns.map(b=>b.getBoundingClientRect().top));
   assert.equal(new Set(ys).size,1);
 }
 const check=async(page,selector,name)=>{
   const element=await page.waitForSelector(selector);
   const f=await element.contentFrame();
   await f.waitForURL(/arcade\/session/);await f.waitForLoadState('load');
   await page.waitForTimeout(420);
   const metrics=await f.evaluate(()=>({title:document.title,canvases:document.querySelectorAll('canvas').length,body:document.body.innerText.length}));
   assert(metrics.canvases||metrics.body>0);console.log('PASS launch',name,metrics);
   await page.screenshot({path:path.join(art,name+'.png')});
 };
 for(const g of games){
   const row=t.locator('#arcade-admin-body tr').filter({hasText:g.title}).first();
   await row.locator('[data-play]').click();
   await check(t,'#teacher-arcade-frame',g.id);
   await t.click('#teacher-arcade-modal button');
 }
 await cards.first().locator('button').click();await check(a,'#arcade-frame','student');
 await a.click('#arcade-quit');await cards.nth(1).locator('button').click();await a.click('#arcade-buy');
 await a.waitForFunction(()=>document.querySelector('#arcade-point-balance').textContent==='85');
 await a.click('#arcade-renew');await a.click('#arcade-buy');await a.waitForFunction(()=>document.querySelector('#arcade-point-balance').textContent==='70');
 await a.click('#arcade-quit');assert.equal(await a.locator('#arcade-frame').count(),0);
 await cards.nth(1).locator('button').click();await a.waitForSelector('#arcade-frame');await a.click('#arcade-quit');
 assert.equal(await a.textContent('#arcade-point-balance'),'70');
 const single=path.join(dir,'单页游戏.htm');fs.writeFileSync(single,'<!doctype html><meta charset="utf-8"><title>single htm</title><h1>单个 HTML 上传通过</h1>');
 await t.setInputFiles('#arcade-single',single);assert.equal(await t.inputValue('#arcade-entry'),'单页游戏.htm');
 await t.fill('#arcade-title','单页 HTML 游戏');await t.fill('#arcade-author',games[0].author);
 await t.click('#arcade-save-button');await t.waitForFunction(()=>document.querySelectorAll('#arcade-admin-body tr').length===9);
 await a.waitForFunction(()=>document.querySelector('#arcade-catalog').innerText.includes('单页 HTML 游戏'));
 const folder=path.join(dir,'folder');fs.mkdirSync(path.join(folder,'sub'),{recursive:true});
 fs.writeFileSync(path.join(folder,'sub','start.html'),'<body>作品页<script src="../sample.js"></script></body>');
 fs.writeFileSync(path.join(folder,'sample.js'),"document.title='loaded';"+' '.repeat(152000));
 await t.setInputFiles('#arcade-folder-input',folder);
 await t.fill('#arcade-title','测试作品');await t.fill('#arcade-author','测试作者');
 await t.setInputFiles('#arcade-cover-input',path.join(root,'arcade-library/covers/melon.png'));
 await t.fill('#arcade-minutes','1');await t.click('#arcade-save-button');await t.waitForFunction(()=>document.querySelectorAll('#arcade-admin-body tr').length===10);
 const last=t.locator('#arcade-admin-body tr').last();
 await last.locator('[data-edit]').click();assert.equal(await t.inputValue('#arcade-entry'),'sub/start.html');
 await t.fill('#arcade-title','改名作品');await t.click('#arcade-save-button');
 await a.waitForFunction(()=>document.querySelector('#arcade-catalog').innerText.includes('改名作品'));
 await cards.last().locator('button').click();await check(a,'#arcade-frame','folder');
 assert.equal(await (await a.locator('#arcade-frame').elementHandle()).contentFrame().then(f=>f.title()),'loaded');
 if(process.env.TEST_EXPIRY){
   const old=await a.locator('#arcade-frame').getAttribute('src');
   await a.waitForSelector('#arcade-session-rail.collapsed');
   await a.waitForSelector('#arcade-frame',{state:'detached',timeout:66000});
   assert([404,410].includes((await fetch('http://127.0.0.1:'+port+old)).status));
   console.log('PASS 1-minute expiry removes game, hides rail and revokes files');
   await cards.last().locator('button').click();await a.waitForSelector('#arcade-frame');
 }
 await last.locator('[data-disable]').click();await a.waitForSelector('#arcade-frame',{state:'detached'});
 await t.click('#tab-students');await t.selectOption('#points-adjust-user',user.id);
 await t.fill('#points-adjust-amount','-90');t.once('dialog',d=>d.accept());await t.click('#points-apply');
 await a.waitForFunction(()=>document.querySelector('#arcade-point-balance').textContent==='-20');
 assert.deepEqual(errors,[]);console.log('PASS author, paid time, renewal, restore, single .htm upload, folder upload, edit, disable and debt');
}
run().catch(e=>{console.error(String(e.stack).slice(0,800),errors.slice(0,6));process.exitCode=1}).finally(async()=>{
 await browser?.close();if(child?.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r));}
 fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
});

