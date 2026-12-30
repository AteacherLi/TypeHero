'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const net=require('node:net');
const {spawn}=require('node:child_process');
const WebSocket=require('ws');

const root=path.resolve(__dirname,'..');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function freePort(){return new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(()=>resolve(port));});});}
function findBrowser(){
  const candidates=[process.env.TEST_BROWSER,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].filter(Boolean);
  const file=candidates.find(candidate=>fs.existsSync(candidate));
  if(!file)throw Error('找不到 Chrome/Edge；可通过 TEST_BROWSER 指定浏览器路径');
  return file;
}
function waitForExit(child,ms=5000){return new Promise(resolve=>{if(!child||child.exitCode!==null)return resolve();const timer=setTimeout(()=>{try{child.kill();}catch{}resolve();},ms);child.once('exit',()=>{clearTimeout(timer);resolve();});});}
class CDP{
  constructor(socket){this.socket=socket;this.next=0;this.pending=new Map();this.listeners=new Map();socket.on('message',raw=>{const message=JSON.parse(raw);if(message.id){const pending=this.pending.get(message.id);if(!pending)return;this.pending.delete(message.id);message.error?pending.reject(Error(message.error.message)):pending.resolve(message.result);return;}for(const listener of this.listeners.get(message.method)||[])listener(message.params);});}
  send(method,params={}){const id=++this.next;return new Promise((resolve,reject)=>{this.pending.set(id,{resolve,reject});this.socket.send(JSON.stringify({id,method,params}));});}
  on(method,listener){if(!this.listeners.has(method))this.listeners.set(method,[]);this.listeners.get(method).push(listener);}
}
async function main(){
  const release=JSON.parse(fs.readFileSync(path.join(root,'dist/latest-win7-package.json'),'utf8'));
  assert(fs.existsSync(release.archive),'Win7 archive exists');
  assert(fs.existsSync(path.join(release.stage,'public','win7-browser-compat.js')),'Win7 browser polyfills ship in the package');
  const data=fs.mkdtempSync(path.join(os.tmpdir(),'typehero-win7-browser-')),profile=fs.mkdtempSync(path.join(os.tmpdir(),'typehero-chrome-'));
  const port=await freePort(),teacherPort=await freePort();
  let serverLog='';let server,browser,cdp;
  try{
    server=spawn(path.join(release.stage,'runtime','node.exe'),['-r',path.join(release.stage,'scripts','win7-compat.cjs'),path.join(release.stage,'scripts','win7-bootstrap.cjs')],{cwd:release.stage,env:{...process.env,PORT:String(port),TEACHER_PORT:String(teacherPort),DATA_DIR:data,TYPEHERO_LOOPBACK:'1',TYPEHERO_WIN7:'1',ADMIN_PASSWORD:'win7-browser-test'},windowsHide:true,stdio:['ignore','pipe','pipe']});
    server.stdout.on('data',chunk=>{serverLog+=chunk;});server.stderr.on('data',chunk=>{serverLog+=chunk;});
    const base='http://127.0.0.1:'+port;
    let ready=false;
    for(let attempt=0;attempt<120;attempt++){try{const response=await fetch(base+'/');if(response.status===200){ready=true;break;}}catch{}await pause(250);}
    assert(ready,'Win7 server starts: '+serverLog.slice(-1000));
    for(const resource of ['/race3d.js','/race-lite.js','/moba.js','/moba-lite.js','/farm-world.js','/battle-hud.mjs','/vendor/three.module.js','/win7-browser-compat.js']){const response=await fetch(base+resource);assert.equal(response.status,200,resource);assert.match(response.headers.get('content-type'),/javascript/,resource+' has JavaScript MIME');}
    const debugPort=await freePort();
    const browserLog=[];
    browser=spawn(findBrowser(),['--headless=new','--remote-debugging-port='+debugPort,'--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-networking','--enable-unsafe-swiftshader','--use-angle=swiftshader',base+'/'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
    browser.stderr.on('data',chunk=>browserLog.push(String(chunk)));
    let page;
    for(let attempt=0;attempt<80;attempt++){try{const targets=await (await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json();page=targets.find(target=>target.type==='page'&&target.url.startsWith(base));if(page)break;}catch{}await pause(200);}
    assert(page,'Chromium DevTools target starts: '+browserLog.join('').slice(-1000));
    const socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.once('open',resolve);socket.once('error',reject);});cdp=new CDP(socket);
    const exceptions=[],consoleErrors=[];
    cdp.on('Runtime.exceptionThrown',event=>exceptions.push(event.exceptionDetails?.exception?.description||event.exceptionDetails?.text||'browser exception'));
    cdp.on('Runtime.consoleAPICalled',event=>{if(event.type==='error')consoleErrors.push(event.args.map(arg=>arg.value||arg.description||'').join(' '));});
    await cdp.send('Runtime.enable');await cdp.send('Page.enable');
    let pageReady=false;
    for(let attempt=0;attempt<80;attempt++){const state=await cdp.send('Runtime.evaluate',{expression:'document.readyState+"|"+typeof loadScene',returnByValue:true});if(state.result?.value==='complete|function'){pageReady=true;break;}await pause(200);}
    assert(pageReady,'student page and loadScene are ready');
    const probe=await cdp.send('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{
      const out={};
      const run=async(name,fn)=>{try{out[name]={ok:true,value:await fn()};}catch(error){out[name]={ok:false,error:String(error&&error.stack||error)};}};
      const originalConfig=window.classroomConfig||{};
      window.classroomConfig={...originalConfig,graphicsQuality:'standard'};
      await run('raceStandard',async()=>Object.keys(await loadScene('race',true)));
      await run('mobaStandard',async()=>Object.keys(await loadScene('moba',true)));
      await run('farm',async()=>{const module=await loadScene('farm');return {keys:Object.keys(module),world:typeof window.FarmWorld};});
      window.classroomConfig={...originalConfig,graphicsQuality:'lite'};
      await run('raceLite',async()=>Object.keys(await loadScene('race',true)));
      await run('mobaLite',async()=>Object.keys(await loadScene('moba',true)));
      await run('worldKit',async()=>Object.keys(await import('./world-kit.js')));
      await run('battleArt',async()=>Object.keys(await import('./battle-art.js')));
      await run('battleEffects',async()=>Object.keys(await import('./battle-effects.mjs')));
      await run('battleGrove',async()=>Object.keys(await import('./battle-grove.mjs')));
      await run('battleHud',async()=>Object.keys(await import('./battle-hud.mjs')));
      await run('runnerModules',async()=>{const [three,world]=await Promise.all([import('./vendor/three.module.js'),import('./world-kit.js')]);return {renderer:typeof three.WebGLRenderer,kit:typeof world.loadVillageKit,classic:typeof window.RunnerWorldRenderer};});
      await run('polyfills',async()=>({hasOwn:typeof Object.hasOwn,at:typeof [].at,findLast:typeof [].findLast,replaceAll:typeof ''.replaceAll,randomUUID:typeof crypto.randomUUID}));
      window.classroomConfig=originalConfig;
      return out;
    })()`});
    if(probe.exceptionDetails)throw Error(probe.exceptionDetails.exception?.description||probe.exceptionDetails.text);
    const results=probe.result.value;
    for(const [name,result] of Object.entries(results))assert(result.ok,name+' loads: '+result.error);
    assert(results.raceStandard.value.includes('Race3D'),'standard race exports Race3D');
    assert(results.raceLite.value.includes('Race3D'),'lite race exports Race3D');
    assert(results.mobaStandard.value.includes('MobaArena'),'standard tower exports MobaArena');
    assert(results.mobaLite.value.includes('MobaArena'),'lite tower exports MobaArena');
    assert.equal(results.farm.value.world,'object','farm scene registers FarmWorld');
    assert(results.worldKit.value.includes('loadVillageKit'),'world-kit loads');
    assert(results.battleArt.value.includes('buildDaylightWorld'),'battle-art loads');
    assert(results.battleEffects.value.includes('createBattleEffects'),'battle-effects loads');
    assert(results.battleGrove.value.includes('buildGrove'),'battle-grove loads');
    assert(results.battleHud.value.includes('mountBattleHUD'),'battle-hud loads');
    assert.equal(results.runnerModules.value.renderer,'function','three module loads in runner context');
    assert.equal(results.runnerModules.value.kit,'function','runner world-kit loads');
    assert.equal(results.runnerModules.value.classic,'function','runner renderer classic script loads');
    assert.deepEqual(results.polyfills.value,{hasOwn:'function',at:'function',findLast:'function',replaceAll:'function',randomUUID:'function'});
    await pause(300);
    assert.deepEqual(exceptions,[],'No uncaught browser exceptions');
    assert.deepEqual(consoleErrors,[],'No browser console errors');
    console.log('PASS Win7 browser module graph: app dynamic imports, 3D/lite race, 3D/lite tower, farm, runner, Three.js and polyfills');
  }finally{
    try{cdp?.socket.close();}catch{}await waitForExit(browser);await waitForExit(server);fs.rmSync(data,{recursive:true,force:true});fs.rmSync(profile,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
