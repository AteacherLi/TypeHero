'use strict';

const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');

if(!crypto.randomUUID)crypto.randomUUID=()=>crypto.randomBytes(16).toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
if(!Object.hasOwn)Object.hasOwn=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
if(!Array.prototype.findLast)Array.prototype.findLast=function(predicate,thisArg){for(let i=this.length-1;i>=0;i--)if(predicate.call(thisArg,this[i],i,this))return this[i];};
if(!Array.prototype.at)Array.prototype.at=function(index){index=Math.trunc(index)||0;if(index<0)index+=this.length;return this[index];};
const CompatAbortSignal=class AbortSignal{
  constructor(){this.aborted=false;this._listeners=new Set();}
  addEventListener(type,listener){if(type==='abort'&&typeof listener==='function')this._listeners.add(listener);}
  removeEventListener(type,listener){if(type==='abort')this._listeners.delete(listener);}
  _abort(){if(this.aborted)return;this.aborted=true;for(const listener of [...this._listeners]){try{listener({type:'abort',target:this});}catch{}}}
};
if(!global.AbortSignal)global.AbortSignal=CompatAbortSignal;
if(!global.AbortSignal.timeout)global.AbortSignal.timeout=ms=>{const signal=new CompatAbortSignal();const timer=setTimeout(()=>signal._abort(),ms);if(timer.unref)timer.unref();return signal;};
if(!global.fetch)global.fetch=require('node-fetch');

function copyOptions(options){return typeof options==='function'?{filter:options}:(options||{});}
function copySync(source,destination,options){
  options=copyOptions(options);
  if(options.filter&&!options.filter(source))return;
  const stat=fs.lstatSync(source);
  if(stat.isDirectory()){
    if(fs.existsSync(destination)&&options.errorOnExist)throw Error('destination already exists: '+destination);
    if(!fs.existsSync(destination))fs.mkdirSync(destination,{recursive:true});
    for(const name of fs.readdirSync(source))copySync(path.join(source,name),path.join(destination,name),options);
  }else{
    if(fs.existsSync(destination)&&options.force===false)throw Error('destination already exists: '+destination);
    fs.copyFileSync(source,destination);
  }
}
async function copyAsync(source,destination,options){
  options=copyOptions(options);
  if(options.filter&&!(await options.filter(source)))return;
  const stat=await fs.promises.lstat(source);
  if(stat.isDirectory()){
    if(fs.existsSync(destination)&&options.errorOnExist)throw Error('destination already exists: '+destination);
    if(!fs.existsSync(destination))await fs.promises.mkdir(destination,{recursive:true});
    for(const name of await fs.promises.readdir(source))await copyAsync(path.join(source,name),path.join(destination,name),options);
  }else{
    if(fs.existsSync(destination)&&options.force===false)throw Error('destination already exists: '+destination);
    await fs.promises.copyFile(source,destination);
  }
}
if(!fs.cpSync)fs.cpSync=copySync;
if(!fs.promises.cp)fs.promises.cp=copyAsync;
if(!fs.rmSync)fs.rmSync=(target,options={})=>{
  if(options.recursive){
    if(!fs.existsSync(target))return;
    const stat=fs.lstatSync(target);
    if(!stat.isDirectory())return fs.unlinkSync(target);
    for(const name of fs.readdirSync(target))fs.rmSync(path.join(target,name),options);
    return fs.rmdirSync(target);
  }
  return fs.unlinkSync(target);
};
if(!fs.promises.rm)fs.promises.rm=async(target,options={})=>fs.rmSync(target,options);
