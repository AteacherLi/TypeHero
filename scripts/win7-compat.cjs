'use strict';

const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');

if(!crypto.randomUUID)crypto.randomUUID=()=>crypto.randomBytes(16).toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
if(!Object.hasOwn)Object.hasOwn=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
if(!Array.prototype.findLast)Array.prototype.findLast=function(predicate,thisArg){for(let i=this.length-1;i>=0;i--)if(predicate.call(thisArg,this[i],i,this))return this[i];};
if(!Array.prototype.at)Array.prototype.at=function(index){index=Math.trunc(index)||0;if(index<0)index+=this.length;return this[index];};
if(!global.AbortSignal)global.AbortSignal=class AbortSignal{};
if(!global.AbortSignal.timeout)global.AbortSignal.timeout=ms=>({aborted:false});
if(!global.fetch)global.fetch=require('node-fetch');

function copySync(source,destination){
  const stat=fs.statSync(source);
  if(stat.isDirectory()){
    fs.mkdirSync(destination,{recursive:true});
    for(const name of fs.readdirSync(source))copySync(path.join(source,name),path.join(destination,name));
  }else fs.copyFileSync(source,destination);
}
async function copyAsync(source,destination){copySync(source,destination);}
if(!fs.cpSync)fs.cpSync=copySync;
if(!fs.promises.cp)fs.promises.cp=copyAsync;
if(!fs.rmSync)fs.rmSync=(target,options={})=>{
  if(options.recursive){if(!fs.existsSync(target))return;for(const name of fs.readdirSync(target))fs.rmSync(path.join(target,name),options);return fs.rmdirSync(target);}
  return fs.unlinkSync(target);
};
if(!fs.promises.rm)fs.promises.rm=async(target,options={})=>fs.rmSync(target,options);
