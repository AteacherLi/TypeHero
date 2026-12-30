'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net');
const {spawn}=require('node:child_process');
const {UpdateManager,newer,mirrorBase,managedFile,validateManifest,atomicJSON,extractArchive,REPO,ASSET,WIN7_ASSET,BUILT_IN_MIRRORS}=require('../lib/app-update.cjs');
const {replaceFiles,rollback}=require('./apply-update.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'typehero-updates-'));
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const processes=[];
function fixture(stage,version,extra={}){
  const content={'server.js':'new server','package.json':JSON.stringify({version}),'scripts/launch.js':'launcher','scripts/apply-update.cjs':'helper','lib/app-update.cjs':'library',...extra};
  for(const [name,value] of Object.entries(content)){const file=path.join(stage,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,value);}
  atomicJSON(path.join(stage,'update-manifest.json'),{version,files:Object.entries(content).map(([name,value])=>({path:name,sha256:hash(value)}))});
}
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function waitFor(check,label){for(let i=0;i<180;i++){try{if(await check())return;}catch{}await pause(100);}throw Error('Timeout '+label);}
async function processDone(child){if(child.exitCode!==null)return child.exitCode;return new Promise(resolve=>child.once('exit',resolve));}
async function main(){
  assert(newer('5.2.0','5.1.9'));assert(newer('v6.0.0','5.99.0'));assert(!newer('5.2.0','5.2.0'));assert(!newer('5.1.0','5.2.0'));
  assert.throws(()=>newer('latest','1.0.0'));assert.equal(mirrorBase('https://mirror.example'),'https://mirror.example/');
  const probe=new UpdateManager({root:root,dataDir:path.join(root,'probe'),currentVersion:'5.1.1'});
  assert(probe.urls('https://github.com/example/package.zip',{download:true}).includes(BUILT_IN_MIRRORS[0]+'https://github.com/example/package.zip'));
  assert.equal(probe.snapshot().builtInMirrors.length,BUILT_IN_MIRRORS.length);
  for(const value of ['http://mirror.example','https://u:p@mirror.example','https://mirror.example/?x=1'])assert.throws(()=>mirrorBase(value));
  for(const name of ['../students.sqlite','public/../用户数据/a','用户数据/a','classroom-settings.json','logs/server.pid','public\\x','public/C:/a','public/a.','public/a '])assert(!managedFile(name),name);
  for(const name of ['teacher/version-admin.js','public/assets/art/pasture.svg','runtime/node.exe','node_modules/ws/index.js','node_modules/sql.js/dist/sql-asm.js','node_modules/node-fetch/lib/index.js','node_modules/node-sqlite3-wasm/dist/node-sqlite3-wasm.js','node_modules/whatwg-url/lib/URL.js','node_modules/webidl-conversions/lib/index.js','node_modules/tr46/index.js','win7-兼容说明.txt','server.js'])assert(managedFile(name),name);
  for(const name of ['node_modules/esbuild/bin/esbuild','node_modules/unknown-package/index.js'])assert(!managedFile(name),name);
  const data=path.join(root,'data'),app=path.join(root,'app');fs.mkdirSync(data);fs.mkdirSync(app);
  const calls=[],digest='a'.repeat(64);
  const release={tag_name:'v5.2.0',body:'牧草与版本更新',assets:[{name:ASSET,browser_download_url:REPO+'/releases/download/v5.2.0/'+ASSET,digest:'sha256:'+digest,size:10}]};
  let failDirect=true;
  const fake=async url=>{calls.push(url);if(failDirect&&url.startsWith('https://api.github.com'))throw Error('offline');return new Response(JSON.stringify(release),{headers:{'content-type':'application/json'}});};
  const manager=new UpdateManager({root:app,dataDir:data,currentVersion:'5.1.1',fetchImpl:fake});
  assert.equal(manager.snapshot().automatic,false);
  manager.configure({automatic:true,source:'github',mirror:'https://mirror.example/'});
  await manager.check();assert.equal(manager.snapshot().phase,'available');assert.equal(manager.snapshot().updateAvailable,true);
  assert(calls.some(url=>url==='https://gh-proxy.org/https://api.github.com/repos/AteacherLi/TypeHero/releases/latest')||calls.some(url=>url==='https://mirror.example/https://api.github.com/repos/AteacherLi/TypeHero/releases/latest'));
  const restored=new UpdateManager({root:app,dataDir:data,currentVersion:'5.2.0'});assert.equal(restored.settings.automatic,true);
  failDirect=false;const current=new UpdateManager({root:app,dataDir:data,currentVersion:'6.0.0',fetchImpl:fake});await current.check();assert.equal(current.snapshot().updateAvailable,false);
  let tries=0;
  const fallback=new UpdateManager({root:app,dataDir:data,currentVersion:'5.1.1',fetchImpl:async url=>{
    tries++;
    if(url.includes('/api.github.com/'))return new Response('unavailable',{status:503});
    return new Response(JSON.stringify({version:'5.2.0',sha256:digest,size:10,notes:'离线镜像的版本信息'}));
  }});
  await fallback.check();assert.equal(fallback.snapshot().latest.version,'5.2.0');assert(tries>=3);
  const win7Digest='b'.repeat(64),win7Release={tag_name:'v5.2.0',body:'Win7 版本',assets:[{name:ASSET,browser_download_url:REPO+'/releases/download/v5.2.0/'+ASSET,digest:'sha256:'+digest,size:10},{name:WIN7_ASSET,browser_download_url:REPO+'/releases/download/v5.2.0/'+WIN7_ASSET,digest:'sha256:'+win7Digest,size:11}]};
  const win7=new UpdateManager({root:app,dataDir:data,currentVersion:'5.1.1',compatibility:'windows-7',fetchImpl:async()=>new Response(JSON.stringify(win7Release),{headers:{'content-type':'application/json'}})});
  const win7Latest=await win7.getRelease();assert.equal(win7.snapshot().compatibility,'windows-7');assert.equal(win7Latest.url,REPO+'/releases/download/v5.2.0/'+WIN7_ASSET);assert.equal(win7Latest.sha256,win7Digest);assert.equal(win7Latest.size,11);
  const win7FallbackCalls=[];
  const win7Fallback=new UpdateManager({root:app,dataDir:data,currentVersion:'5.1.1',compatibility:'windows-7',fetchImpl:async url=>{
    win7FallbackCalls.push(url);
    if(url.includes('/api.github.com/'))return new Response('unavailable',{status:503});
    return new Response(JSON.stringify({version:'5.2.0',sha256:win7Digest,size:11,notes:'Win7 离线镜像'}));
  }});
  await win7Fallback.check();assert.equal(win7Fallback.snapshot().latest.url,REPO+'/releases/download/v5.2.0/'+WIN7_ASSET);assert(win7FallbackCalls.some(url=>url.includes('TypeHero-win7-version.json')));
  const bad=new UpdateManager({root:app,dataDir:data,currentVersion:'5.1.1',fetchImpl:async()=>new Response('not json')});await bad.check();assert.equal(bad.snapshot().phase,'error');
  console.log('PASS versions, GitHub and mirror fallback, current version, persisted auto-update setting and invalid metadata');
  const stage=path.join(root,'stage');fixture(stage,'5.2.0',{'public/new.js':'new asset'});
  assert.equal(validateManifest(stage,'5.2.0').files.length,6);
  fs.writeFileSync(path.join(stage,'server.js'),'tampered');assert.throws(()=>validateManifest(stage,'5.2.0'),/校验失败/);
  fixture(stage,'5.2.0',{'public/new.js':'new asset'});
  fs.writeFileSync(path.join(app,'server.js'),'old server');fs.writeFileSync(path.join(app,'package.json'),'{"version":"5.1.1"}');
  fs.mkdirSync(path.join(app,'用户数据'));fs.writeFileSync(path.join(app,'用户数据/students.sqlite'),'classroom-data');
  const installed=replaceFiles({root:app,stage,version:'5.2.0',work:path.join(root,'unit-install')});
  assert.equal(fs.readFileSync(path.join(app,'server.js'),'utf8'),'new server');
  assert.equal(fs.readFileSync(path.join(app,'用户数据/students.sqlite'),'utf8'),'classroom-data');
  rollback(app,installed.backup,installed.journal);
  assert.equal(fs.readFileSync(path.join(app,'server.js'),'utf8'),'old server');assert(!fs.existsSync(path.join(app,'public/new.js')));
  const malicious=JSON.parse(fs.readFileSync(path.join(stage,'update-manifest.json'),'utf8'));malicious.files[0].path='../students.sqlite';atomicJSON(path.join(stage,'update-manifest.json'),malicious);
  assert.throws(()=>validateManifest(stage,'5.2.0'),/无效文件/);
  console.log('PASS verified application-only replacement, data preservation, rollback, tampering and traversal rejection');
  if(process.platform!=='win32')return;
  fixture(stage,'5.2.0',{'public/new.js':'new asset'});
  const validZip=path.join(root,'valid.zip');
  const {execFileSync}=require('node:child_process');
  const zipScript="$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';Add-Type -AssemblyName System.IO.Compression.FileSystem;[System.IO.Compression.ZipFile]::CreateFromDirectory($env:ZIP_STAGE,$env:ZIP_TARGET,[System.IO.Compression.CompressionLevel]::Optimal,$true);";
  execFileSync('powershell.exe',['-NoProfile','-EncodedCommand',Buffer.from(zipScript,'utf16le').toString('base64')],{env:{...process.env,ZIP_STAGE:stage,ZIP_TARGET:validZip},windowsHide:true});
  const bytes=fs.readFileSync(validZip),downloadRelease={...release,assets:[{...release.assets[0],digest:'sha256:'+hash(bytes),size:bytes.length}]};
  let idle=false,installs=0;
  const download=new UpdateManager({root:app,dataDir:data,currentVersion:'5.1.1',idle:()=>idle,fetchImpl:async url=>new Response(url.endsWith('.zip')?bytes:JSON.stringify(downloadRelease)),install:async()=>{installs++;download.installing=true;}});
  await download.tick();assert.equal(installs,0);assert.equal(download.snapshot().phase,'ready',download.snapshot().message);
  idle=true;await download.tick();assert.equal(installs,1);
  const invalidDownload=new UpdateManager({root:app,dataDir:data,currentVersion:'5.1.1',fetchImpl:async url=>new Response(url.endsWith('.zip')?'corrupt archive':JSON.stringify(downloadRelease))});
  await invalidDownload.check();await assert.rejects(()=>invalidDownload.prepare(),/校验失败/);
  assert.equal(invalidDownload.snapshot().phase,'error');
  invalidDownload.configure({automatic:false,source:'github',mirror:''});
  const previousCalls=calls.length;await invalidDownload.tick();assert.equal(calls.length,previousCalls);
  console.log('PASS real ZIP download, SHA-256 verification, extraction, auto-update waiting for idle and rejected corrupt package');
  // Exercise a real separate installer process, restart and failed-start rollback.
  const app2=path.join(root,'live-app'),data2=path.join(app2,'用户数据');fs.mkdirSync(data2,{recursive:true});
  fs.mkdirSync(path.join(app2,'runtime'));fs.copyFileSync(process.execPath,path.join(app2,'runtime/node.exe'));
  const port=await freePort();
  const serverCode="require('node:http').createServer((q,s)=>{s.setHeader('X-Typing-Arena-Version',require('./package.json').version);s.end('ready')}).listen(Number(process.env.PORT),'127.0.0.1');";
  fs.writeFileSync(path.join(app2,'server.js'),serverCode);fs.writeFileSync(path.join(app2,'package.json'),'{"version":"1.0.0"}');
  fs.writeFileSync(path.join(data2,'students.sqlite'),'keep accounts and progress');
  let old=spawn(process.execPath,[path.join(app2,'server.js')],{env:{...process.env,PORT:String(port)},windowsHide:true,stdio:'ignore'});processes.push(old);
  async function version(){const r=await fetch('http://127.0.0.1:'+port,{signal:AbortSignal.timeout(500)});return r.headers.get('X-Typing-Arena-Version');}
  await waitFor(async()=>await version()==='1.0.0','old server');
  async function install(versionNumber,code){
    const work=fs.mkdtempSync(path.join(data2,'.typehero-update-')),stage2=path.join(work,'extracted/app');
    fixture(stage2,versionNumber,{'server.js':code});
    const job=path.join(work,'job.json');atomicJSON(job,{root:app2,dataDir:data2,stage:stage2,version:versionNumber,parentPid:old.pid,port,previousVersion:await version()});
    const installer=spawn(process.execPath,[path.resolve(__dirname,'apply-update.cjs'),job],{env:{...process.env,PORT:String(port)},windowsHide:true,stdio:['ignore','pipe','pipe']});processes.push(installer);
    old.kill();await processDone(old);
    const codeResult=await processDone(installer);
    const pid=Number(fs.readFileSync(path.join(app2,'logs/server.pid'),'utf8'));processes.push({pid,exitCode:null,kill(){try{process.kill(pid);}catch{}}});
    old=processes.at(-1);
    return codeResult;
  }
  assert.equal(await install('1.1.0',serverCode),0);assert.equal(await version(),'1.1.0');
  assert.equal(fs.readFileSync(path.join(data2,'students.sqlite'),'utf8'),'keep accounts and progress');
  // Use the real new PID as parent. processDone is only needed for owned children.
  old.once=(_event,callback)=>{const timer=setInterval(()=>{try{process.kill(old.pid,0);}catch{clearInterval(timer);callback(0);}},50);};
  assert.notEqual(await install('1.2.0',"throw Error('simulate startup failure')"),0);
  await waitFor(async()=>await version()==='1.1.0','rollback server');
  assert.equal(JSON.parse(fs.readFileSync(path.join(data2,'version-update-result.json'),'utf8')).ok,false);
  assert.equal(fs.readFileSync(path.join(data2,'students.sqlite'),'utf8'),'keep accounts and progress');
  console.log('PASS real Windows installer restart and failed-version rollback with classroom data preserved');
  // Verify malformed archive entries are rejected before extraction.
  const zip=path.join(root,'invalid.zip');
  const script="$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';Add-Type -AssemblyName System.IO.Compression.FileSystem;$z=[System.IO.Compression.ZipFile]::Open($env:BAD_ZIP,'Create');$e=$z.CreateEntry('../escaped.txt');$z.Dispose();";
  execFileSync('powershell.exe',['-NoProfile','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{env:{...process.env,BAD_ZIP:zip},windowsHide:true});
  await assert.rejects(()=>extractArchive(zip,path.join(root,'invalid-extract')));
  assert(!fs.existsSync(path.join(root,'escaped.txt')));
  console.log('PASS ZIP traversal rejected before extraction');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
  for(const child of processes)if(child.exitCode===null)try{child.kill();}catch{}
  await pause(300);fs.rmSync(root,{recursive:true,force:true});
});

