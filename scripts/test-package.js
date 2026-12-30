const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const WebSocket = require('ws');
const {validateManifest,managedFile}=require('../lib/app-update.cjs');
const { stage,archive }=JSON.parse(fs.readFileSync(path.join(__dirname,'../dist/latest-package.json'),'utf8'));
const runtime=path.join(stage,'runtime/node.exe');
const data=fs.mkdtempSync(path.join(os.tmpdir(),'arena-release-'));
const env={...process.env,PORT:'3431',TEACHER_PORT:'14331',DATA_DIR:data};
const pause = ms=>new Promise(resolve=>setTimeout(resolve,ms));
let win7Stage=null,win7Runtime=null,win7Data=null;
async function run(){
  assert(fs.statSync(archive).size>1000000); assert(fs.existsSync(runtime));
  const updateManifest=validateManifest(stage,require('../package.json').version);
  assert(updateManifest.files.every(file=>managedFile(file.path)),'Every shipped update-manifest path is accepted by the updater');
  assert(updateManifest.files.every(file=>!file.path.startsWith('node_modules/')||file.path.startsWith('node_modules/ws/')),'The 5.2.5 package remains compatible with the 5.2.4 updater allowlist');
  assert(fs.existsSync(path.join(stage,'lib/classroom-network.cjs')));
  const win7ManifestPath=path.join(__dirname,'../dist/latest-win7-package.json');
  if(fs.existsSync(win7ManifestPath)){
    win7Stage=JSON.parse(fs.readFileSync(win7ManifestPath,'utf8')).stage;
    win7Runtime=path.join(win7Stage,'runtime/node.exe');
    const browserModuleFiles=[];
    const scanBrowserModules=directory=>{for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const file=path.join(directory,entry.name);if(entry.isDirectory())scanBrowserModules(file);else if(/\.(?:js|mjs)$/.test(entry.name))browserModuleFiles.push(file);}};
    scanBrowserModules(path.join(win7Stage,'public'));
    for(const file of browserModuleFiles){const text=fs.readFileSync(file,'utf8');assert(!/from\s+['"]three['"]|import\(\s*['"]three['"]\s*\)|import\.meta/.test(text),'Win7 browser asset still needs modern module resolution: '+path.relative(win7Stage,file));}
    for(const name of ['race-lite.js','race3d.js','moba-lite.js','moba.js']){const text=fs.readFileSync(path.join(win7Stage,'public',name),'utf8');assert(!/module\.exports\s*=|(^|[^\w.])require\s*\(/m.test(text),'Win7 browser ES module must not be CommonJS: '+name);assert(/export\s*\{/.test(text),'Win7 browser entry keeps its ES export: '+name);}
    const win7Index=fs.readFileSync(path.join(win7Stage,'public','index.html'),'utf8');
    assert(!win7Index.includes('type="importmap"'),'Win7 index does not depend on import maps');
    assert(win7Index.includes('<script src="win7-browser-compat.js"></script><script src="vendor/pinyin-pro.js"></script>'),'Win7 polyfills load before application scripts');
    assert.equal(validateManifest(win7Stage,require('../package.json').version).version,require('../package.json').version);
    for(const name of ['stop-game.bat','win7-兼容说明.txt','public/win7-browser-compat.js'])assert(fs.existsSync(path.join(win7Stage,name)),name);
  }
  assert(!fs.existsSync(path.join(stage,'start-teacher-lan.bat')));
  assert(!fs.existsSync(path.join(stage,'scripts/start-teacher-lan.ps1')));
  assert(fs.existsSync(path.join(stage,'lib/accounts.cjs')));assert(fs.existsSync(path.join(stage,'lib/siege.cjs')));
  assert(fs.existsSync(path.join(stage,'lib/classroom.cjs')));
  assert.equal(require(path.join(stage,'package.json')).version,require('../package.json').version);
  const readme=fs.readFileSync(path.join(stage,'README.md'),'utf8');
  assert.match(readme,/releases\/latest\/download\/TypeHero-Windows-PC\.zip/);
  assert.match(readme,/releases\/latest\/download\/TypeHero-Windows7-PC\.zip/);
  assert(fs.existsSync(path.join(stage,'docs/screenshots/home.jpg')));
  const rewardHtml=fs.readFileSync(path.join(stage,'teacher/admin.html'),'utf8');
  for(const id of ['reward-harvest','reward-win','reward-tutorial','reward-lesson','reward-game-completion'])assert(!rewardHtml.includes('id="'+id+'"'),'Retired reward field '+id+' must not ship');
  for(const id of ['reward-daily-practice','reward-daily-race','reward-daily-moba','reward-regular-practice','reward-regular-race','reward-regular-moba'])assert(rewardHtml.includes('id="'+id+'"'),'New reward setting '+id+' must ship');
  assert(fs.existsSync(path.join(stage,'scripts/test-race-1000.cjs')),'Release includes the 1000-racer regression harness');
  assert(fs.existsSync(path.join(stage,'scripts/test-update-ui.cjs')),'Release includes cached reward-settings cleanup UI regression');
  assert(fs.existsSync(path.join(stage,'scripts/test-account-password-migration.cjs')),'Release includes the initial-password migration test');assert(fs.existsSync(path.join(stage,'scripts/test-account-devices.cjs')),'Release includes the single-device login and switch-lock regression test');assert(fs.existsSync(path.join(stage,'scripts/test-farm-watering-exchange.cjs')),'Release includes the farm cooldown and exchange regression test');assert(fs.existsSync(path.join(stage,'scripts/test-arcade-library.cjs')),'Release includes the arcade library regression test');assert(fs.existsSync(path.join(stage,'arcade-library/catalog.json')),'Release includes the panda internet cafe catalog');
  for(const name of ['迁移旧版数据.bat','lib/user-data.cjs','scripts/test-years.cjs'])assert(fs.existsSync(path.join(stage,name)));
  for(const name of ['用户数据','classroom-data.json','content.json','reports.json','classroom-settings.json','panda-cafe'])assert(!fs.existsSync(path.join(stage,name)));
  assert(!fs.existsSync(path.join(stage,'students.sqlite')),'Public release must not include classroom accounts');
  assert(!fs.readdirSync(stage).some(name=>name.startsWith('学生账号')&&name.endsWith('.csv')));
  const catalog=JSON.parse(fs.readFileSync(path.join(stage,'arcade-library','catalog.json'),'utf8'));
  assert.equal(catalog.length,8);
  assert(catalog.every(game=>game.author==='春蕾学校学生作品'&&!game.authorId),'Release catalog removes built-in creator metadata from every surface');
  assert(catalog.every(game=>!['杨凤一','郭千墨','汤善睿','黎想','邱乐君','叶劲松','阙靖轩','张艺轩'].some(author=>game.entry.includes(author))),'Release launch paths are anonymized');
  for(const g of catalog){
    assert(fs.existsSync(path.join(stage,'arcade-library','covers',g.id+'.png')));
    assert(fs.existsSync(path.join(stage,'arcade-library','games',g.id,g.entry)));
  }
  const first=spawnSync(runtime,['scripts/launch.js','--no-open'],{cwd:stage,env,encoding:'utf8',windowsHide:true});
  assert.equal(first.status,0,first.stderr); const pid=fs.readFileSync(path.join(stage,'logs/server.pid'),'utf8');
  const address=require('../lib/classroom-network.cjs').lanIP();
  for(const [name,port] of [['学生端',3431],['教师端',14331]]){
    assert.equal(fs.readFileSync(path.join(stage,name+'.url'),'utf8'),'[InternetShortcut]\r\nURL=http://'+address+':'+port+'/\r\n');
    assert.equal((await fetch('http://'+address+':'+port+'/')).status,200);
  }
  for(const resource of ['/','/panda.css','/desktop.js','/assets/lobby/panda-hero.svg','/assets/lobby/panda-farm.svg','/assets/art/race-0.jpg','/assets/art/race-1.jpg','/assets/art/race-2.jpg','/assets/art/siege-live.jpg','/assets/art/pet-panda.png','/farm-pets.js','/farm-rules.js','/assets/art/pet-dragon.png','/farm-pets.css','/assets/daylight-arena.svg','/daylight.css','/battle-simulation.mjs','/battle-cards.js','/battle-grove.mjs','/battle-audio.mjs','/battle-effects.mjs','/assets/art/grove-1.jpg','/assets/art/grove-2.jpg','/assets/art/grove-3.jpg','/assets/art/march.png','/assets/art/skill-q.png','/race-engine.js','/race-lite.js','/race3d.js','/room-ui.js','/tutorials.js','/farm-signs.js','/word-runner.js','/platform.js','/typing.js','/vendor/three.module.js','/accounts.js','/arcade-net.js','/arcade-net.css','/arcade/cover/melon','/coin-exchange.js','/coin-exchange.css','/assets/audio/farm/water.wav','/assets/audio/farm/fertilize.wav','/assets/audio/farm/harvest.wav','/assets/audio/farm/plant.wav','/assets/audio/farm/coin.wav','/assets/audio/farm/shop.wav','/assets/audio/farm/success.wav','/assets/audio/farm/LICENSE-SOUNDS.txt','/assets/audio/farm/SOURCES.md','/account.css','/arcade.js','/arcade.css','/siege.js','/student-import.js','/sunlit.css','/farm-world.js','/farm-outline.js','/lobby-themes.js','/lobby-themes.css','/typography.css','/fonts/noto.css','/fonts/OFL.txt','/assets/lobby/ink-hero.jpg','/assets/lobby/note-farm.jpg','/assets/lobby/pixel-hero.png','/world-kit.js','/assets/race-meadow.svg','/assets/race-coast.svg','/assets/race-canyon.svg','/assets/farm-island.svg','/assets/kenney/building-small-a.glb','/assets/kenney/Textures/colormap.png','/vendor/addons/loaders/GLTFLoader.js','/vendor/addons/utils/SkeletonUtils.js','/vendor/addons/utils/BufferGeometryUtils.js']){
    assert.equal((await fetch('http://127.0.0.1:3431'+resource)).status,200,resource);
  }
  const teacherCup=await (await fetch('http://127.0.0.1:14331/cups.js')).text();
  const studentCup=await (await fetch('http://127.0.0.1:3431/cups.js')).text();
  assert.match(teacherCup,/window.CupDesk/);assert.match(studentCup,/window.CupBoard/);
  assert(!studentCup.includes('admin_cup_create'));
  for(const f of ['admin.html','desk-admin.js','desk-admin.css','admin.js','classroom-admin.js','teacher-shop.js','admin-accounts.js','arcade-admin.js','admin.css','wechat.png','contact.jpg','teacher-settings.js','class-grades.js']){
    assert.equal((await fetch('http://127.0.0.1:3431/'+f)).status,404);
    assert.equal((await fetch('http://127.0.0.1:14331/'+f)).status,200);
  }
  assert.match((await fetch('http://127.0.0.1:3431/battle-simulation.mjs')).headers.get('content-type'),/javascript/);
  for(const resource of ['/classroom-ui.js','/learning-content.js','/data/primary-vocabulary.js','/assets/art/carrot.png','/assets/art/crest.png','/assets/art/skill-q.png','/assets/art/runner.png','/battle-effects.mjs','/battle-audio.mjs','/farm-geometry.js','/farm-signs.js','/typehero.css','/race-engine.js','/race-lite.js','/race3d.js','/room-ui.js','/room-ui.css','/tutorials.js','/battle-character.js','/farm-social.js','/battle-hud.mjs','/prizes.js','/prizes.css','/cups.js','/cups.css','/moba-lite.js','/moba-lite-scene.mjs','/prizes.js','/prizes.css','/cups.js','/cups.css','/moba-lite.js','/moba-lite-scene.mjs','/learning-content.js','/farm-rules.js','/moba-lite.js','/race-lite.js','/farm-upgrade.css','/tower-upgrade.css','/runner-world.js','/word-runner.js','/word-runner.css'])assert.equal((await fetch('http://127.0.0.1:3431'+resource)).status,200,resource);
  assert.equal((await fetch('http://127.0.0.1:3431/tower.js')).status,404);
  const cafeCover=await fetch('http://127.0.0.1:3431/arcade/cover/melon');assert.equal(cafeCover.status,200);assert.match(cafeCover.headers.get('content-type'),/image\/png/);
  for(const resource of ['/arcade-library/catalog.json','/arcade-library/games/melon/index.html','/students.sqlite','/students.sqlite-wal','/classroom-settings.json','/classroom-data.json','/lib/accounts.cjs','/'+encodeURIComponent('学生账号-本次发号清单.csv')])assert.equal((await fetch('http://127.0.0.1:3431'+resource)).status,404,resource);
  await new Promise((resolve,reject)=>{const ws=new WebSocket('ws://127.0.0.1:14331');let initialLogin=false;const timer=setTimeout(()=>{ws.terminate();reject(Error('packaged account flow timeout'));},15000);ws.on('error',reject);ws.on('message',raw=>{try{const m=JSON.parse(raw);if(m.type==='welcome')ws.send(JSON.stringify({type:'admin_auth',password:process.env.ADMIN_PASSWORD||'teacherli'}));else if(m.type==='admin_ok')ws.send(JSON.stringify({type:'admin_accounts_import',rows:[{className:'发行验收班',name:'验收同学',studentNo:'001'}]}));else if(m.type==='admin_credentials'){assert.equal(m.created[0].password,'chunlei');ws.send(JSON.stringify({type:'account_login',className:'发行验收班',username:'001',password:'chunlei'}));}else if(m.type==='account_ok'){assert.equal(m.user.className,'发行验收班');if(m.user.mustChange){assert.equal(m.save,undefined,'initial login must not expose the save');assert.equal(initialLogin,false);initialLogin=true;ws.send(JSON.stringify({type:'account_password',oldPassword:'chunlei',newPassword:'release-test-new'}));}else{assert.equal(initialLogin,true);assert.equal(m.save.farm.plots.length,1);assert.equal(m.save.totalChars,0);ws.send(JSON.stringify({type:'account_guest'}));}}else if(m.type==='guest_ok'){assert.equal(m.save.totalChars,0);ws.send(JSON.stringify({type:'get_text',kind:'en'}));}else if(m.type==='text'){assert(m.text.length>0);clearTimeout(timer);ws.close();resolve();}else if(m.type==='account_error'||m.type==='guest_error'||m.type==='admin_account_error')throw Error(m.msg);}catch(error){clearTimeout(timer);ws.terminate();reject(error);}});});
  const face=await fetch('http://127.0.0.1:3431/fonts/files/noto-sans-sc-latin-wght-normal.woff2');
  assert.equal(face.status,200);assert.equal(face.headers.get('content-type'),'font/woff2');
  for(const theme of ['ink','pixel','note'])for(const id of ['practice','race','moba','farm','defense','logo','hero']){
    const ext=theme==='pixel'||id==='logo'?'png':'jpg';
    assert(fs.existsSync(path.join(stage,'public/assets/lobby',theme+'-'+id+'.'+ext)));
  }
  for(const asset of ['assets/lobby/panda-logo.svg','assets/lobby/panda-hero.svg','assets/lobby/panda-farm.svg','assets/art/crest-white.png','assets/art/siege-live.jpg','assets/art/grove-1.jpg','assets/art/grove-2.jpg','assets/art/grove-3.jpg','assets/art/race-0.jpg','assets/art/race-1.jpg','assets/art/race-2.jpg','assets/art/pet-panda.png'])assert(fs.existsSync(path.join(stage,'public',asset)),asset);
  const second=spawnSync(runtime,['scripts/launch.js','--no-open'],{cwd:stage,env,encoding:'utf8',windowsHide:true});
  assert.equal(second.status,0,second.stderr);assert.equal(fs.readFileSync(path.join(stage,'logs/server.pid'),'utf8'),pid);
  console.log('PASS packaged runtime, all game assets, fresh database, student account issuance/login and duplicate launch');
  const stop=spawnSync(runtime,['scripts/stop.js'],{cwd:stage,encoding:'utf8',windowsHide:true});
  assert.equal(stop.status,0,stop.stderr);await pause(400);
  let stopped=false;try{await fetch('http://127.0.0.1:3431',{signal:AbortSignal.timeout(600)});}catch{stopped=true;}assert(stopped);
  console.log('PASS package launcher stops only its own server');
  if(win7Stage){
    win7Data=fs.mkdtempSync(path.join(os.tmpdir(),'arena-win7-release-'));
    const win7Env={...process.env,PORT:'3432',TEACHER_PORT:'14332',DATA_DIR:win7Data,TYPEHERO_WIN7:'1',TYPEHERO_LOOPBACK:'1'};
    const win7Launch=spawnSync(win7Runtime,['-r',path.join(win7Stage,'scripts/win7-compat.cjs'),path.join(win7Stage,'scripts/launch.js'),'--no-open'],{cwd:win7Stage,env:win7Env,encoding:'utf8',windowsHide:true});
    assert.equal(win7Launch.status,0,win7Launch.stderr);
    assert.equal((await fetch('http://127.0.0.1:3432/')).status,200);
    assert.equal((await fetch('http://127.0.0.1:3432/win7-browser-compat.js')).status,200);
    for(const name of ['race3d.js','race-lite.js','moba.js','farm-world.js']){const text=await (await fetch('http://127.0.0.1:3432/'+name)).text();assert(!/module\.exports\s*=|(^|[^\w.])require\s*\(/m.test(text),'Win7 runtime serves browser ESM: '+name);}
    const win7Stop=spawnSync(win7Runtime,['scripts/stop.js'],{cwd:win7Stage,encoding:'utf8',windowsHide:true});
    assert.equal(win7Stop.status,0,win7Stop.stderr);await pause(400);
    let win7Stopped=false;try{await fetch('http://127.0.0.1:3432',{signal:AbortSignal.timeout(600)});}catch{win7Stopped=true;}assert(win7Stopped);
    console.log('PASS Win7 Node 12 launch, browser module serving and stop script');
  }
  console.log('ALL RELEASE CHECKS PASSED');
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{spawnSync(runtime,['scripts/stop.js'],{cwd:stage,windowsHide:true});if(win7Stage)spawnSync(win7Runtime,['scripts/stop.js'],{cwd:win7Stage,windowsHide:true});fs.rmSync(data,{recursive:true,force:true});if(win7Data&&fs.existsSync(win7Data))fs.rmSync(win7Data,{recursive:true,force:true});});
