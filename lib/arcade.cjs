const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');

const MAX_GAME_BYTES=120*1024*1024;
const MAX_FILE_BYTES=15*1024*1024;
const MAX_HTML_FILE_BYTES=100*1024*1024;
const MAX_FILES=2000;
const BUILTIN_AUTHOR='春蕾学校学生作品';
const slugify=value=>{
  const s=String(value||'').trim().toLowerCase().replace(/[^a-z0-9\u3400-\u9fff_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64);
  if(!s||['__proto__','constructor','prototype'].includes(s))throw Error('请换一个游戏名称');
  safeRel(s);
  return s;
};
const safeRel=value=>{
  const s=String(value||'').replace(/\\/g,'/');
  if(s.length>500||/[<>|"*?\x00-\x1f]/.test(s)||!s||s.startsWith('/')||s.includes('\0'))throw Error('游戏文件路径无效');
  const parts=s.split('/');
  if(parts.some(x=>!x||x==='.'||x==='..'||x.includes(':')||/[ .]$/.test(x)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x)))throw Error('游戏文件路径不能越界或使用系统保留名称');
  if(/\.(?:exe|dll|com|bat|cmd|ps1|msi|scr|jar|sh)$/i.test(parts.at(-1)))throw Error('网吧只接受浏览器游戏资源，不接受可执行文件');
  return parts.join('/');
};
const copyDir=(src,dst)=>{
  fs.mkdirSync(dst,{recursive:true});
  for(const entry of fs.readdirSync(src,{withFileTypes:true})){
    const a=path.join(src,entry.name),b=path.join(dst,entry.name);
    if(entry.isDirectory())copyDir(a,b);else if(entry.isFile())fs.copyFileSync(a,b);
  }
};
const rm=dir=>{try{fs.rmSync(dir,{recursive:true,force:true});}catch{}};
function listFiles(root,current=root,output=[]){
  for(const entry of fs.readdirSync(current,{withFileTypes:true})){
    const file=path.join(current,entry.name);
    if(entry.isDirectory())listFiles(root,file,output);
    else if(entry.isFile())output.push({name:entry.name,parentPath:path.dirname(file)});
  }
  return output;
}

class ArcadeLibrary{
  constructor(dataDir,bundledDir){
    this.dataDir=path.resolve(dataDir);
    this.bundledDir=path.resolve(bundledDir);
    this.gamesDir=path.join(this.dataDir,'games');
    this.coversDir=path.join(this.dataDir,'covers');
    this.catalogFile=path.join(this.dataDir,'catalog.json');
    const scope=crypto.createHash('sha256').update(this.dataDir.toLowerCase()).digest('hex').slice(0,20);
    this.sessionsRoot=path.join(os.tmpdir(),'typehero-arcade-sessions',scope);
    fs.mkdirSync(this.dataDir,{recursive:true});fs.mkdirSync(this.gamesDir,{recursive:true});fs.mkdirSync(this.coversDir,{recursive:true});fs.mkdirSync(this.sessionsRoot,{recursive:true});
    this.seed();
    // A prior process may have been terminated without its normal exit cleanup.
    rm(this.sessionsRoot);fs.mkdirSync(this.sessionsRoot,{recursive:true});
    this.sessions=new Map();
  }
  seed(){
    const bundledCatalog=path.join(this.bundledDir,'catalog.json');
    if(!fs.existsSync(this.catalogFile)&&fs.existsSync(bundledCatalog)){

      if(fs.existsSync(path.join(this.bundledDir,'games')))copyDir(path.join(this.bundledDir,'games'),this.gamesDir);
      if(fs.existsSync(path.join(this.bundledDir,'covers')))copyDir(path.join(this.bundledDir,'covers'),this.coversDir);
      fs.copyFileSync(bundledCatalog,this.catalogFile);
    }
    if(!fs.existsSync(this.catalogFile))fs.writeFileSync(this.catalogFile,'[]\n','utf8');
    this.normalizeBuiltinMetadata();
  }
  normalizeBuiltinMetadata(){
    let rows;
    try{rows=JSON.parse(fs.readFileSync(this.catalogFile,'utf8'));}catch(error){throw Error('游戏目录无效：'+error.message);}
    if(!Array.isArray(rows))throw Error('游戏目录无效');
    let changed=false;
    const next=rows.map(row=>{
      if(!row||row.builtin!==true)return row;
      if(row.author!==BUILTIN_AUTHOR||row.authorId){changed=true;return {...row,author:BUILTIN_AUTHOR,authorId:''};}
      return row;
    });
    if(changed)this.save(next);
  }
  catalog(){
    const rows=JSON.parse(fs.readFileSync(this.catalogFile,'utf8'));
    if(!Array.isArray(rows))throw Error('游戏目录无效');
    return rows.filter(row=>row&&typeof row.id==='string'&&slugify(row.id)===row.id).map(row=>({...row,minutes:Math.max(1,Math.min(240,Number(row.minutes)||10)),price:Math.max(0,Math.min(100000,Number(row.price)||0)),enabled:row.enabled!==false}));
  }
  save(rows){const temp=this.catalogFile+'.tmp';fs.writeFileSync(temp,JSON.stringify(rows,null,2)+'\n','utf8');fs.renameSync(temp,this.catalogFile);}
  list(includeAuthorId=false){return this.catalog().map(row=>{const {authorId,...safe}=row;return {...safe,...(includeAuthorId?{authorId,entries:this.entries(row)}:{}),coverUrl:'/arcade/cover/'+encodeURIComponent(row.id)};});}
  entries(row){
    const root=this.gameDir(row);
    return listFiles(root)
      .filter(f=>/\.html?$/i.test(f.name))
      .map(f=>path.relative(root,path.join(f.parentPath,f.name)).split(path.sep).join('/'));
  }
  get(id){return this.catalog().find(row=>row.id===String(id))||null;}
  gameDir(row){return path.join(this.gamesDir,row.id);}
  entry(row){const rel=safeRel(row.entry);const root=path.resolve(this.gameDir(row));const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())throw Error('游戏启动文件不存在：'+row.entry);return rel;}
  coverPath(row){for(const ext of ['.png','.jpg','.webp']){const file=path.join(this.coversDir,row.id+ext);if(fs.existsSync(file))return file;}return null;}
  importGame(input){
    const id=slugify(input.id||input.title),gameRoot=path.join(this.gamesDir,id),tmp=path.join(this.gamesDir,'.upload-'+crypto.randomUUID());
    fs.mkdirSync(tmp,{recursive:true});
    let total=0,count=0,installed=false;
    try{
      for(const item of input.files||[]){
        const rel=safeRel(item.path);count++;if(count>MAX_FILES)throw Error('单个游戏文件数量不能超过 2000 个');
        const data=Buffer.isBuffer(item.data)?item.data:Buffer.from(String(item.data||''),'base64');
        const fileLimit=/\.html?$/i.test(rel)?MAX_HTML_FILE_BYTES:MAX_FILE_BYTES;
        if(data.length>fileLimit)throw Error(/\.html?$/i.test(rel)?'单个 HTML 文件不能超过 100 MB':'单个游戏资源文件不能超过 15 MB');
        total+=data.length;if(total>MAX_GAME_BYTES)throw Error('单个游戏不能超过 120 MB');
        const dest=path.resolve(tmp,rel);if(!dest.startsWith(tmp+path.sep))throw Error('游戏文件路径越界');
        fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,data,{flag:'wx'});
      }
      if(!fs.readdirSync(tmp).length)throw Error('游戏文件夹不能为空');
      const entry=safeRel(input.entry),entryFile=path.resolve(tmp,entry);if(!entryFile.startsWith(tmp+path.sep)||!fs.existsSync(entryFile)||!fs.statSync(entryFile).isFile())throw Error('指定启动文件不存在');
      if(!/\.html?$/i.test(entry))throw Error('网吧游戏启动入口必须是 HTML 文件');
      if(this.get(id)?.builtin)throw Error('内置游戏标识不能覆盖，请改游戏名或标识');
      if(this.get(id))throw Error('这个游戏标识已存在，请修改现有设置或更换名称');
      const title=String(input.title||'').trim().slice(0,60),author=String(input.author||'').trim().slice(0,40);if(!title||!author)throw Error('游戏名称和作者不能为空');
      let cover=null,coverExt='';
    if(input.cover){cover=Buffer.isBuffer(input.cover)?input.cover:Buffer.from(String(input.cover),'base64');if(cover.length>2*1024*1024)throw Error('封面不能超过 2 MB');const coverName=String(input.coverName||'').toLowerCase();coverExt=coverName.endsWith('.jpg')?'.jpg':coverName.endsWith('.webp')?'.webp':'.png';const valid=coverExt==='.png'?cover.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):coverExt==='.jpg'?cover.subarray(0,3).equals(Buffer.from('ffd8ff','hex')):cover.subarray(0,4).toString()==='RIFF'&&cover.subarray(8,12).toString()==='WEBP';if(!valid)throw Error('封面图片格式与文件内容不符');}
      const row={id,title,author,authorId:/^[\w-]{1,100}$/.test(String(input.authorId||''))?String(input.authorId):'',description:String(input.description||'').trim().slice(0,300),entry,minutes:Math.max(1,Math.min(240,Math.floor(Number(input.minutes)||10))),price:Math.max(0,Math.min(100000,Math.floor(Number(input.price)||0))),enabled:true,builtin:false,cover:'covers/'+id+'.png'};
      if(fs.existsSync(gameRoot))throw Error('已存在同名游戏文件夹，请更换名称');
      fs.renameSync(tmp,gameRoot);installed=true;
      if(cover){const coverTmp=path.join(this.coversDir,'.'+id+'.tmp'+coverExt);fs.writeFileSync(coverTmp,cover);fs.renameSync(coverTmp,path.join(this.coversDir,id+coverExt));for(const ext of ['.png','.jpg','.webp'])if(ext!==coverExt)try{fs.unlinkSync(path.join(this.coversDir,id+ext));}catch{}}
      const rows=this.catalog().filter(x=>x.id!==id);rows.push(row);this.save(rows);return row;
    }catch(error){rm(tmp);if(installed)rm(gameRoot);throw error;}
  }
  deleteGame(id){
    const row=this.get(id);if(!row)throw Error('网吧游戏不存在');if(row.builtin)throw Error('内置游戏不能删除，可关闭显示');
    rm(this.gameDir(row));for(const ext of ['.png','.jpg','.webp'])try{fs.unlinkSync(path.join(this.coversDir,row.id+ext));}catch{}
    this.save(this.catalog().filter(x=>x.id!==row.id));return true;
  }
  updateCover(id,buffer,name='cover.png'){
    const row=this.get(id);if(!row)throw Error('网吧游戏不存在');const cover=Buffer.from(buffer||[]);if(!cover.length||cover.length>2*1024*1024)throw Error('封面图片不能为空且不能超过 2 MB');
    const lower=String(name).toLowerCase(),ext=lower.endsWith('.jpg')||lower.endsWith('.jpeg')?'.jpg':lower.endsWith('.webp')?'.webp':'.png';
    const valid=ext==='.png'?cover.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):ext==='.jpg'?cover.subarray(0,3).equals(Buffer.from('ffd8ff','hex')):cover.subarray(0,4).toString()==='RIFF'&&cover.subarray(8,12).toString()==='WEBP';if(!valid)throw Error('封面图片格式与文件内容不符');
    const temp=path.join(this.coversDir,'.'+row.id+'.cover-tmp');fs.writeFileSync(temp,cover);fs.renameSync(temp,path.join(this.coversDir,row.id+ext));for(const other of ['.png','.jpg','.webp'])if(other!==ext)try{fs.unlinkSync(path.join(this.coversDir,row.id+other));}catch{}return true;
  }
  updateGame(input){
    const row=this.get(input.id);if(!row)throw Error('网吧游戏不存在');
    const entry=input.entry===undefined?row.entry:safeRel(input.entry),entryFile=path.resolve(this.gameDir(row),entry),root=path.resolve(this.gameDir(row));if(!/\.html?$/i.test(entry))throw Error('网吧游戏启动入口必须是 HTML 文件');if(!entryFile.startsWith(root+path.sep)||!fs.existsSync(entryFile)||!fs.statSync(entryFile).isFile())throw Error('游戏启动文件不存在');
    const builtin=row.builtin===true;
    const next={...row,title:String(input.title??row.title).trim().slice(0,60),author:builtin?BUILTIN_AUTHOR:String(input.author??row.author).trim().slice(0,40),authorId:builtin?'':(input.authorId===undefined?row.authorId:String(input.authorId||'')),description:String(input.description??row.description).trim().slice(0,300),entry,minutes:Math.max(1,Math.min(240,Math.floor(Number(input.minutes??row.minutes)||10))),price:Math.max(0,Math.min(100000,Math.floor(Number(input.price??row.price)||0))),enabled:input.enabled===undefined?row.enabled:input.enabled===true};
    if(!next.title||!next.author)throw Error('游戏名称和作者不能为空');
    if(input.cover)this.updateCover(row.id,Buffer.from(input.cover.data||'','base64'),input.cover.name);
    this.save(this.catalog().map(x=>x.id===row.id?next:x));return next;
  }
  async start(row,client,free=false){
    const root=this.gameDir(row);this.entry(row);
    const id=crypto.randomUUID(),dir=path.join(this.sessionsRoot,id);
    try{await fs.promises.cp(root,dir,{recursive:true,errorOnExist:true,force:false,filter:async file=>{
      const stat=await fs.promises.lstat(file);
      if(!stat.isFile()&&!stat.isDirectory())throw Error('游戏文件夹只支持普通文件');
      return true;
    }});}catch(error){rm(dir);throw error;}
    const expires=Date.now()+row.minutes*60000;this.sessions.set(id,{id,gameId:row.id,dir,expires,clientId:client.id,free,streams:new Set()});
    return {id,gameId:row.id,entry:row.entry,expires,minutes:row.minutes,free,start:'/arcade/session/'+id+'/'+row.entry.split('/').map(encodeURIComponent).join('/')};
  }
  end(id){
    const s=this.sessions.get(id);if(!s)return false;
    this.sessions.delete(id);
    for(const stream of s.streams)stream.destroy();
    s.streams.clear();
    // An open read handle can delay deletion briefly on Windows.
    try{fs.rmSync(s.dir,{recursive:true,force:true});}
    catch{fs.promises.rm(s.dir,{recursive:true,force:true,maxRetries:5,retryDelay:120})
      .catch(()=>console.warn('[熊猫网吧] 临时文件将在下次启动时重新清理'));}
    return true;
  }
  endClient(clientId){for(const s of [...this.sessions.values()])if(s.clientId===clientId)this.end(s.id);}
  cleanup(now=Date.now()){for(const s of [...this.sessions.values()])if(s.expires<=now)this.end(s.id);}
  getSession(id){return this.sessions.get(String(id))||null;}
  dispose(){for(const s of [...this.sessions.values()])this.end(s.id);rm(this.sessionsRoot);}
}
module.exports={ArcadeLibrary,MAX_GAME_BYTES,MAX_FILE_BYTES,MAX_HTML_FILE_BYTES,MAX_FILES,BUILTIN_AUTHOR,safeRel,slugify};

