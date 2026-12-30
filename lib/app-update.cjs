'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn,execFile}=require('node:child_process');
const {promisify}=require('node:util');
const run=promisify(execFile);
const REPO='https://github.com/AteacherLi/TypeHero';
const API='https://api.github.com/repos/AteacherLi/TypeHero/releases/latest';
const ASSET='TypeHero-Windows-PC.zip';
const WIN7_ASSET='TypeHero-Windows7-PC.zip';
const VERSION_ASSET='TypeHero-version.json';
const WIN7_VERSION_ASSET='TypeHero-win7-version.json';
const MAX_BYTES=250*1024*1024;
const REQUEST_TIMEOUT_MS=30000;
const DOWNLOAD_TIMEOUT_MS=30*60*1000;
// Built-in mirrors are fallbacks only. The archive SHA-256 is always verified.
const BUILT_IN_MIRRORS=Object.freeze(['https://gh-proxy.org/','https://ghproxy.net/']);
function versionParts(value){
  const match=/^v?(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(String(value));
  if(!match)throw Error('版本号格式不正确');
  return match.slice(1).map(Number);
}
function newer(a,b){const x=versionParts(a),y=versionParts(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];return false;}
function mirrorBase(value){
  const text=String(value||'').trim();if(!text)return '';
  const u=new URL(text);
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||text.length>400)throw Error('镜像地址请填写 HTTPS 前缀，不含参数或账号密码');
  return u.href.replace(/\/+$/,'')+'/';
}
function managedFile(name){
  if(typeof name!=='string'||name.length>500||/[\\:\x00-\x1f]/.test(name)||name.split('/').some(p=>!p||p==='.'||p==='..'||/[. ]$/.test(p)))return false;
  return /^(?:public|teacher|lib|scripts|docs|runtime|arcade-library)\//.test(name)||/^node_modules\/(?:ws|sql\.js|node-fetch|node-sqlite3-wasm|whatwg-url|webidl-conversions|tr46|fetch-blob|formdata-polyfill|data-uri-to-buffer)\//.test(name)||
    ['server.js','test.js','package.json','package-lock.json','start-game.bat','start-teacher.bat','stop-game.bat','迁移旧版数据.bat','win7-兼容说明.txt','README.md','OPEN_SOURCE.md','LICENSE'].includes(name);
}
function readJSON(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw e;}}
function atomicJSON(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(value,null,2));fs.renameSync(temp,file);}
function validateManifest(stage,expectedVersion){
  const manifest=readJSON(path.join(stage,'update-manifest.json'));
  if(!manifest||manifest.version!==expectedVersion||!Array.isArray(manifest.files)||manifest.files.length<5||manifest.files.length>30000)throw Error('升级文件清单无效');
  const seen=new Set();
  for(const entry of manifest.files){
    if(!managedFile(entry.path)||seen.has(entry.path.toLowerCase())||!/^[a-f0-9]{64}$/.test(entry.sha256))throw Error('升级清单包含无效文件');
    seen.add(entry.path.toLowerCase());
    const file=path.join(stage,entry.path),stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.isSymbolicLink()||crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==entry.sha256)throw Error('升级文件校验失败 '+entry.path);
  }
  for(const required of ['server.js','package.json','scripts/launch.js','scripts/apply-update.cjs','lib/app-update.cjs'])if(!seen.has(required))throw Error('升级包缺少 '+required);
  if(readJSON(path.join(stage,'package.json')).version!==expectedVersion)throw Error('升级包版本不匹配');
  return manifest;
}
async function extractArchive(zip,dest){
  // Check archive paths before .NET extraction, including Windows drive/ADS paths.
  const script=`$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; Add-Type -AssemblyName System.IO.Compression.FileSystem;
    $zip=[System.IO.Compression.ZipFile]::OpenRead($env:TYPEHERO_UPDATE_ZIP);
    try { $size=0; foreach($entry in $zip.Entries) {
      $name=$entry.FullName.Replace([char]92,[char]47); $parts=$name -split '/';
      if($name -match '[:\\x00-\\x1f]' -or $name.StartsWith('/') -or ($parts | Where-Object { $_ -eq '..' -or $_ -eq '.' -or $_ -match '[. ]$' }) -or ((($entry.ExternalAttributes -shr 16) -band 61440) -eq 40960)) { throw 'Invalid archive path' };
      $size+=$entry.Length; if($size -gt 1073741824) { throw 'Archive too large' };
    } } finally { $zip.Dispose() };
    [System.IO.Compression.ZipFile]::ExtractToDirectory($env:TYPEHERO_UPDATE_ZIP,$env:TYPEHERO_UPDATE_DEST);`;
  await run('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,env:{...process.env,TYPEHERO_UPDATE_ZIP:zip,TYPEHERO_UPDATE_DEST:dest},timeout:180000,maxBuffer:500000});
}
class UpdateManager{
  constructor({root,dataDir,currentVersion,fetchImpl=fetch,onChange=()=>{},idle=()=>false,shutdown=()=>{},platform=process.platform,install,compatibility}={}){
    Object.assign(this,{root:path.resolve(root),dataDir:path.resolve(dataDir),currentVersion,fetchImpl,onChange,idle,shutdown,platform,installOverride:install});
    this.win7=compatibility==='windows-7'||process.env.TYPEHERO_WIN7==='1'||fs.existsSync(path.join(this.root,'win7-兼容说明.txt'));
    this.asset=this.win7?WIN7_ASSET:ASSET;
    this.versionAsset=this.win7?WIN7_VERSION_ASSET:VERSION_ASSET;
    this.file=path.join(this.dataDir,'version-update.json');
    this.settings={automatic:false,source:'github',mirror:'',...readJSON(this.file,{})};
    this.settings.mirror=mirrorBase(this.settings.mirror);
    const result=readJSON(path.join(this.dataDir,'version-update-result.json'),null);
    this.state={phase:'idle',message:result?.message||'点击检查更新，获取最新版本。',checkedAt:null,latest:null,progress:0};
    this.busy=false;this.installing=false;
  }
  snapshot(){return {currentVersion:this.currentVersion,compatibility:this.win7?'windows-7':'windows',...this.settings,...this.state,updateAvailable:!!this.state.latest&&newer(this.state.latest.version,this.currentVersion),canInstall:this.platform==='win32',repository:REPO,builtInMirrors:[...BUILT_IN_MIRRORS]};}
  emit(patch){Object.assign(this.state,patch);this.onChange(this.snapshot());}
  configure(input){
    if(this.installing)throw Error('正在安装，请稍后调整');
    if(typeof input.automatic!=='boolean'||!['github','mirror'].includes(input.source))throw Error('版本设置无效');
    const mirror=mirrorBase(input.mirror);
    if(input.source==='mirror'&&!mirror)throw Error('请先填写镜像站地址');
    this.settings={automatic:input.automatic,source:input.source,mirror};atomicJSON(this.file,this.settings);
    this.emit({message:'版本设置已保存。'});return this.snapshot();
  }
  urls(url,{download=false}={}){
    const direct=[url],custom=this.settings.mirror?[this.settings.mirror+url]:[],builtIn=BUILT_IN_MIRRORS.map(prefix=>prefix+url);
    const ordered=download
      ? (this.settings.source==='mirror'?[...custom,...builtIn,...direct]:[...builtIn,...custom,...direct])
      : (this.settings.source==='mirror'?[...custom,...builtIn,...direct]:[...direct,...builtIn,...custom]);
    return [...new Set(ordered.filter(Boolean))];
  }
  async response(url,{download=false}={}){
    const response=await this.fetchImpl(url,{headers:{'User-Agent':'TypeHero/'+this.currentVersion,'Accept':download?'application/octet-stream':'application/vnd.github+json'},signal:AbortSignal.timeout(download?DOWNLOAD_TIMEOUT_MS:REQUEST_TIMEOUT_MS)});
    if(!response.ok)throw Error('HTTP '+response.status);
    const size=Number(response.headers.get('content-length'));
    if(size>(download?MAX_BYTES:2*1024*1024))throw Error('远程文件过大');
    return response;
  }
  async json(url){
    const response=await this.response(url);const chunks=[];let length=0;
    for await(const chunk of response.body){length+=chunk.length;if(length>2*1024*1024)throw Error('版本信息过大');chunks.push(Buffer.from(chunk));}
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  async getRelease(){
    const errors=[];
    const locations=[...this.urls(API).map(url=>({url,api:true})),...this.urls(REPO+'/releases/latest/download/'+this.versionAsset).map(url=>({url,api:false}))];
    for(const {url,api} of locations){
      try{
        const data=await this.json(url),version=String(api?data.tag_name:data.version).replace(/^v/,'');versionParts(version);
        if(api&&(data.draft||data.prerelease))throw Error('该版本尚未正式发布');
        const canonical=REPO+'/releases/download/v'+version+'/'+this.asset;
        const asset=api?data.assets?.find(a=>a.name===this.asset):data;
        if(!asset)throw Error('该版本尚未上传免安装包');
        if(api&&asset.browser_download_url!==canonical)throw Error('下载地址与项目不匹配');
        let sha256=api?String(asset.digest||'').replace(/^sha256:/,''):data.sha256;
        if(!/^[a-f0-9]{64}$/.test(sha256||'')){
          let manifest;
          for(const metadataURL of this.urls(REPO+'/releases/download/v'+version+'/'+this.versionAsset)){
            try{manifest=await this.json(metadataURL);break;}catch{}
          }
          if(manifest?.version!==version||!/^[a-f0-9]{64}$/.test(manifest.sha256||''))throw Error('该版本缺少下载校验信息');
          sha256=manifest.sha256;
        }
        return {version,url:canonical,sha256,size:asset.size||0,notes:String(api?data.body||'':data.notes||'').slice(0,4000),page:REPO+'/releases/tag/v'+version};
      }catch(error){errors.push(error.message);}
    }
    throw Error('未能连接版本服务器，请检查网络或填写镜像站地址。'+errors.at(-1));
  }
  async check(){
    if(this.busy||this.installing)return this.snapshot();
    this.busy=true;this.emit({phase:'checking',message:'正在检查 GitHub / 镜像站…',progress:0});
    try{
      const latest=await this.getRelease(),available=newer(latest.version,this.currentVersion);
      this.emit({latest,checkedAt:Date.now(),phase:available?'available':'current',message:available?'发现新版本 v'+latest.version:'当前已是最新版本。'});
    }catch(error){this.emit({phase:'error',message:error.message});}
    finally{this.busy=false;}
    return this.snapshot();
  }
  async prepare(){
    if(this.busy||this.installing)throw Error('已有更新任务正在进行');
    if(this.ready&&this.ready.version===this.state.latest?.version)return this.ready;
    if(!this.state.latest||!newer(this.state.latest.version,this.currentVersion))throw Error('请先检查是否有新版本');
    this.busy=true;
    const latest={...this.state.latest},work=fs.mkdtempSync(path.join(this.dataDir,'.typehero-update-')),zip=path.join(work,'package.zip');
    try{
      this.emit({phase:'downloading',progress:0,message:'正在下载 v'+latest.version+'，内置镜像会自动切换…'});
      let downloaded=false,lastError;
      for(const url of this.urls(latest.url,{download:true})){
        try{
          const response=await this.response(url,{download:true}),hash=crypto.createHash('sha256');let received=0,reported=-1;
          const file=await fs.promises.open(zip,'w');
          try{for await(const chunk of response.body){received+=chunk.length;if(received>MAX_BYTES)throw Error('升级包过大');hash.update(chunk);await file.writeFile(chunk);const progress=latest.size?Math.min(99,Math.floor(received/latest.size*100)):0;if(progress>=reported+5){reported=progress;this.emit({progress});}}}finally{await file.close();}
          if(hash.digest('hex')!==latest.sha256||(latest.size&&received!==latest.size))throw Error('升级包校验失败，请重试');
          downloaded=true;break;
        }catch(error){lastError=error;}
      }
      if(!downloaded)throw lastError;
      this.emit({phase:'verifying',progress:100,message:'下载完成，正在校验文件…'});
      const extracted=path.join(work,'extracted');await extractArchive(zip,extracted);
      const roots=fs.readdirSync(extracted,{withFileTypes:true});
      if(roots.length!==1||!roots[0].isDirectory())throw Error('升级包目录结构不正确');
      const stage=path.join(extracted,roots[0].name);validateManifest(stage,latest.version);
      fs.unlinkSync(zip);this.ready={version:latest.version,stage,work};
      this.emit({phase:'ready',message:'v'+latest.version+' 已准备好，安装时会重启服务。'});
      return this.ready;
    }catch(error){this.emit({phase:'error',message:'更新失败，当前版本继续使用。'+error.message});fs.rmSync(work,{recursive:true,force:true});throw error;}
    finally{this.busy=false;}
  }
  async apply(){
    if(this.platform!=='win32')throw Error('自动安装适用于 Windows 免安装版');
    if(this.installing||this.applying)throw Error('正在安装更新');
    this.applying=true;
    try{
    const ready=await this.prepare();
    if(this.installOverride)return await this.installOverride(ready);
    const helper=path.join(ready.work,'apply-update.cjs'),library=path.join(ready.work,'app-update.cjs'),node=path.join(ready.work,'node.exe');
    fs.copyFileSync(path.join(this.root,'scripts/apply-update.cjs'),helper);
    fs.copyFileSync(__filename,library);fs.copyFileSync(process.execPath,node);
    const job=path.join(ready.work,'job.json');
    atomicJSON(job,{root:this.root,dataDir:this.dataDir,stage:ready.stage,version:ready.version,parentPid:process.pid,port:Number(process.env.PORT||3210),previousVersion:this.currentVersion,win7:this.win7});
    const out=fs.openSync(path.join(ready.work,'install.log'),'a');
    const launchArgs=this.win7?['-r',path.join(this.root,'scripts','win7-compat.cjs'),helper,job]:[helper,job];
    const child=spawn(node,launchArgs,{cwd:ready.work,env:process.env,detached:true,windowsHide:true,stdio:['ignore',out,out]});fs.closeSync(out);
    await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});child.unref();
    this.installing=true;this.emit({phase:'installing',message:'正在安装并重启，页面会自动重新连接…'});
    setTimeout(()=>this.shutdown('version update'),500).unref();
    }finally{this.applying=false;}
  }
  async tick(){
      if(!this.settings.automatic||this.busy||this.installing||this.applying||Date.now()<(this.retryAt||0))return;
      try{
        if(!this.state.checkedAt||Date.now()-this.state.checkedAt>6*3600000)await this.check();
        if(this.state.latest&&newer(this.state.latest.version,this.currentVersion)){
          if(!this.ready)await this.prepare();
          if(this.settings.automatic&&this.idle())await this.apply();
          else if(this.ready)this.emit({phase:'ready',message:'更新已下载，等待学生离线后自动安装。'});
        }
      }catch(error){this.retryAt=Date.now()+30*60000;if(this.state.phase!=='error')this.emit({phase:'error',message:error.message});}
  }
  start(){
    this.timer=setInterval(()=>this.tick(),60000);this.timer.unref();this.initial=setTimeout(()=>this.tick(),15000);this.initial.unref();
  }
  stop(){clearInterval(this.timer);clearTimeout(this.initial);}
}
module.exports={UpdateManager,newer,mirrorBase,managedFile,validateManifest,extractArchive,atomicJSON,readJSON,REPO,ASSET,WIN7_ASSET,VERSION_ASSET,WIN7_VERSION_ASSET,BUILT_IN_MIRRORS,REQUEST_TIMEOUT_MS,DOWNLOAD_TIMEOUT_MS};
