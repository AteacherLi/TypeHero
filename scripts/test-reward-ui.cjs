const fs=require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');


(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--allow-file-access-from-files'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(4000);
    const source=fs.readFileSync(path.join(ROOT,'public','index.html'),'utf8');
    const markup=source.split('<script src="vendor/')[0].replace(/<link[^>]+>/g,'');
    await page.setContent(markup+`
      <div id="teacher-shop-items"></div><button id="teacher-shop-add"></button><textarea id="classroom-shop-json"></textarea><div id="goods-status"></div>
      <script>let cloudSave={points:{balance:80},achievements:[],pointLedger:[],shop:[{id:'book',title:'阅读券',description:'一本好书',cost:20,stock:2,enabled:true}]};let studentAccount='test-student',guestMode=false,records=[],LESSONS=[];window.send=(m)=>{window.sent=m;return true};window.applyCloudSave=(s)=>{cloudSave=s;window.renderStudentProgress(s)};window.isGameOpen=()=>true;window.requireStudent=()=>{};window.enterPractice=()=>{};window.startLesson=()=>{};window.navigateTo=()=>{};window.openStudentLogin=()=>{};window.sceneQuality=()=>'';window.loadScene=()=>Promise.resolve();let race=false,curRoom={status:'waiting'};window.toast=()=>{};function $(id){return document.getElementById(id)}</script>
    </body></html>`);

    await page.addStyleTag({path:path.join(ROOT,'public','reward-ui.css')});
    await page.addScriptTag({ path: path.join(ROOT, 'public', 'classroom-ui.js') });
    await page.addScriptTag({ path: path.join(ROOT, 'public', 'desktop.js') });
    await page.addScriptTag({ path: path.join(ROOT, 'teacher', 'teacher-shop.js') });

    const entrance = page.locator('.points-chip');
    await entrance.click();
    assert.ok((await page.locator('#reward-book').boundingBox()).width>=1000);
    assert.equal(await page.locator('#screen-records #student-reward-shop').count(),0);
    assert.equal(await page.locator('#reward-book').evaluate(el => el.open), true, '积分入口打开兑换弹窗');
    assert.equal(await page.locator('#reward-total').textContent(), '80', '弹窗显示最新积分余额');
    assert.equal(await page.locator('#student-reward-shop article').count(), 1, '商品卡片正确渲染');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#reward-book').evaluate(el => el.open), false, 'Escape 关闭弹窗');
    assert.equal(await entrance.evaluate(el => el === document.activeElement), true, '关闭后焦点回到积分入口');

    await page.evaluate(() => openRewards());
    await page.getByRole('button', { name: /立即兑换/ }).click();
    assert.equal(await page.evaluate(() => window.sent.type), 'account_redeem', '学生兑换消息正常发送');
    await page.evaluate(() => handleClassroomMessage({ type: 'account_order', progress: cloudSave }));
    assert.match(await page.locator('#student-order-note').textContent(), /等待老师确认/, '兑换状态可读并通过 aria-live 播报');

    await page.mouse.click(2,2);
    assert.equal(await page.locator('#reward-book').evaluate(el=>el.open),false);
    await page.locator('#teacher-shop-add').click();
    const firstTitle = page.locator('[data-shop-field="title"]').first();
    await firstTitle.fill('测试礼品');
    await page.locator('[data-shop-field="description"]').first().fill('图片上传测试');
    const generated = await page.evaluate(() => {
      const canvas=document.createElement('canvas');canvas.width=900;canvas.height=700;
      const ctx=canvas.getContext('2d');const image=ctx.createImageData(canvas.width,canvas.height);
      let seed=1;for(let i=0;i<image.data.length;i+=4){seed=(seed*1664525+1013904223)>>>0;image.data[i]=seed&255;image.data[i+1]=seed>>>8&255;image.data[i+2]=seed>>>16&255;image.data[i+3]=255;}
      ctx.putImageData(image,0,0);return canvas.toDataURL('image/png');
    });
    const png = Buffer.from(generated.split(',')[1], 'base64');
    const picker = page.locator('input[type=file]').first();
    await picker.setInputFiles({ name: 'product.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => document.querySelector('.teacher-shop-image-preview')?.src.startsWith('data:image/'));
    const firstImage = await page.locator('.teacher-shop-image-preview').first().getAttribute('src');
    assert.ok(Buffer.byteLength(firstImage) <= 60 * 1024, '上传图片压缩至 60 KB 内');
    const dimensions = await page.locator('.teacher-shop-image-preview').first().evaluate(img => new Promise(resolve => {img.onload=()=>resolve([img.naturalWidth,img.naturalHeight]);if(img.complete)resolve([img.naturalWidth,img.naturalHeight]);}));
    assert.ok(Math.min(...dimensions)>0 && Math.max(...dimensions) <= 512, '商品图片最长边不超过 512 px');
    assert.equal(await page.locator('.teacher-shop-image-remove').first().isVisible(), true, '上传后可立即删除图片');

    const jpeg = await page.evaluate(() => {const c=document.createElement('canvas');c.width=80;c.height=80;const x=c.getContext('2d');x.fillStyle='#d88';x.fillRect(0,0,80,80);return c.toDataURL('image/jpeg',.8)});
    await picker.setInputFiles({ name: 'replacement.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg.split(',')[1], 'base64') });
    await page.waitForFunction(old => document.querySelector('.teacher-shop-image-preview').src!==old,firstImage);
    assert.notEqual(await page.locator('.teacher-shop-image-preview').first().getAttribute('src'), firstImage, '替换图片生效');
    assert.ok(await page.evaluate(()=>readTeacherShop()[0].image===document.querySelector('.teacher-shop-image-preview').src));
    await page.locator('.teacher-shop-image-remove').first().click();
    assert.equal(await page.locator('.teacher-shop-image-remove').first().isVisible(), false, '删除图片立即更新界面');
    const saved = await page.evaluate(() => readTeacherShop());
    assert.equal(saved[0].image, undefined, '删除图片后保存配置不保留 dataURI');

    const html = await require('node:fs').promises.readFile(path.join(ROOT, 'public', 'index.html'), 'utf8');
    assert.match(html, /id="reward-book"[\s\S]*?id="student-reward-shop"/, '主页面包含独立积分兑换弹窗');
    assert.match(html, /reward-ui\.css/, '学生端加载兑换主题样式');
    const teacher = await require('node:fs').promises.readFile(path.join(ROOT, 'teacher', 'teacher-shop.js'), 'utf8');
    assert.match(teacher, /reward-ui\.css/, '教师端加载共享商品图片样式');
    console.log('reward-ui: browser checks passed (modal, balance, keyboard, redemption, compression, size, replace, delete, integration)');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
