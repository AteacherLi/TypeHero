'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const library=fs.existsSync(path.join(__dirname,'app-update.cjs'))?'./app-update.cjs':'../lib/app-update.cjs';
const {validateManifest,managedFile,atomicJSON}=require(library);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function inside(root,file){return file.startsWith(path.resolve(root)+path.sep);}
function targetFile(root,name){
  if(!managedFile(name))throw Error('Invalid managed path');
  const target=path.resolve(root,name);
  if(!inside(root,target))throw Error('Path escapes application');
  let cursor=target;
  while(inside(root,cursor)){
    if(fs.existsSync(cursor)&&fs.lstatSync(cursor).isSymbolicLink())throw Error('Linked application path '+name);
    cursor=path.dirname(cursor);
  }
  return target;
}
function replaceFiles(job){
  const manifest=validateManifest(job.stage,job.version),backup=path.join(job.work||path.dirname(job.stage),'rollback');
  const journal=[];
  fs.mkdirSync(backup,{recursive:true});
  try{
    // Complete the rollback copy before replacing any application file.
    for(const entry of manifest.files){
      const target=targetFile(job.root,entry.path),existed=fs.existsSync(target);
      if(existed){const copy=path.join(backup,entry.path);fs.mkdirSync(path.dirname(copy),{recursive:true});fs.copyFileSync(target,copy);}
      journal.push({path:entry.path,existed});
    }
    atomicJSON(path.join(backup,'journal.json'),journal);
    for(const entry of journal){const target=targetFile(job.root,entry.path);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(job.stage,entry.path),target);}
    return {backup,journal};
  }catch(error){rollback(job.root,backup,journal);throw error;}
}
function rollback(root,backup,journal){
  for(const entry of [...journal].reverse()){
    const target=targetFile(root,entry.path),source=path.join(backup,entry.path);
    if(entry.existed){if(fs.existsSync(source))fs.copyFileSync(source,target);}
    else if(fs.existsSync(target))fs.unlinkSync(target);
  }
}
async function main(file){
  const job=JSON.parse(fs.readFileSync(file,'utf8'));job.work=path.dirname(file);
  const result=path.join(job.dataDir,'version-update-result.json');
  let previous,child,parentStopped=false;
  async function start(){
    fs.mkdirSync(path.join(job.root,'logs'),{recursive:true});
    const out=fs.openSync(path.join(job.root,'logs/server.log'),'a'),err=fs.openSync(path.join(job.root,'logs/error.log'),'a');
    const env={...process.env,DATA_DIR:job.dataDir};
    const args=[];
    if(job.win7){env.TYPEHERO_WIN7='1';args.push('-r',path.join(job.root,'scripts','win7-compat.cjs'),path.join(job.root,'scripts','win7-bootstrap.cjs'));}
    else args.push(path.join(job.root,'server.js'));
    child=spawn(path.join(job.root,'runtime/node.exe'),args,{cwd:job.root,env,detached:true,windowsHide:true,stdio:['ignore',out,err]});
    fs.closeSync(out);fs.closeSync(err);
    await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
    fs.writeFileSync(path.join(job.root,'logs/server.pid'),String(child.pid));child.unref();
  }
  async function stopChild(){
    if(child?.pid&&child.exitCode===null){child.kill();await new Promise(resolve=>child.once('exit',resolve));}
  }
  try{
    for(let i=0;i<120;i++){try{process.kill(job.parentPid,0);}catch{parentStopped=true;break;}await pause(500);}
    if(!parentStopped)throw Error('原服务尚未关闭，升级已取消');
    previous=replaceFiles(job);
    if(!fs.existsSync(path.join(job.root,'runtime/node.exe')))throw Error('升级包缺少运行环境');
    // Write success before launch so the new server can show the result immediately.
    atomicJSON(result,{at:Date.now(),ok:true,message:'已成功升级至 v'+job.version+'。'});
    await start();let healthy=false;
    for(let i=0;i<90;i++){
      try{const response=await fetch('http://127.0.0.1:'+job.port+'/',{signal:AbortSignal.timeout(700)});if(response.headers.get('X-Typing-Arena-Version')===job.version){healthy=true;break;}}catch{}
      if(child.exitCode!==null)break;await pause(500);
    }
    if(!healthy)throw Error('新版本启动失败');
    const allowedWork=path.resolve(job.dataDir)+path.sep;
    if(job.work.startsWith(allowedWork)&&path.basename(job.work).startsWith('.typehero-update-')){
      const extracted=path.resolve(job.work,'extracted');
      if(extracted.startsWith(job.work+path.sep))fs.rmSync(extracted,{recursive:true,force:true});
    }
  }catch(error){
    await stopChild();
    if(previous)rollback(job.root,previous.backup,previous.journal);
    atomicJSON(result,{at:Date.now(),ok:false,message:'升级未完成，继续使用 v'+job.previousVersion+'。'+error.message});
    if(parentStopped)await start();
    throw error;
  }
}
if(require.main===module)main(process.argv[2]).catch(error=>{console.error(error);process.exitCode=1;});
module.exports={replaceFiles,rollback,targetFile};
