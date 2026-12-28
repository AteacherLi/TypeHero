'use strict';
const path=require('node:path');
const fs=require('node:fs');
const {DatabaseSync}=require('./database.cjs');
const folder='用户数据';
const exists=(dir,name)=>fs.existsSync(path.join(dir,name));
function legacySource(root){
  if(exists(root,folder+'/students.sqlite'))return path.join(root,folder);
  if(!exists(root,'classroom-data.json'))return root;
  const config=JSON.parse(fs.readFileSync(path.join(root,'classroom-data.json'),'utf8').replace(/^\uFEFF/,''));
  if(!config.directory)throw Error('请检查 classroom-data.json 的 directory');
  const src=path.resolve(root,config.directory);
  if(!exists(src,'students.sqlite'))throw Error('找不到原课堂数据库，请检查路径：'+src);
  return src;
}
function collect(root,source){
  const dest=path.join(root,folder);
  if(fs.existsSync(dest))throw Error('已有用户数据，请先停服并将现有用户数据文件夹另存，不会覆盖：'+dest);
  const stage=fs.mkdtempSync(path.join(root,'.data-import-'));
  try{
    // Snapshot includes committed WAL pages. Do not copy a live SQLite file.
    if(exists(source,'students.sqlite')){
      const db=new DatabaseSync(path.join(source,'students.sqlite'),{readOnly:true});
      try{
        if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='students'").get())throw Error('不是课堂数据库');
        db.prepare('VACUUM INTO ?').run(path.join(stage,'students.sqlite'));
      }finally{db.close();}
    }
    for(const name of ['classroom-settings.json','reports.json','content.json','panda-cafe','version-update.json']){
      if(!exists(source,name))continue;
      const from=path.join(source,name);
      if(name.endsWith('.json'))JSON.parse(fs.readFileSync(from,'utf8'));
      fs.cpSync(from,path.join(stage,name),{recursive:true,filter(file){
        if(fs.lstatSync(file).isSymbolicLink())throw Error('数据目录不能包含链接：'+file);
        return !path.basename(file).startsWith('.upload-');
      }});
    }
    fs.renameSync(stage,dest);
    return dest;
  }catch(e){
    if(path.dirname(stage)===root&&path.basename(stage).startsWith('.data-import-'))fs.rmSync(stage,{recursive:true,force:true});
    throw e;
  }
}
function resolveDataDir(root,env=process.env){
  if(env.DATA_DIR)return path.resolve(env.DATA_DIR);
  const dest=path.join(root,folder);
  if(fs.existsSync(dest))return dest;
  return collect(root,legacySource(root));
}
if(require.main===module){
  if(!process.argv[2])throw Error('请把旧版软件文件夹拖到迁移脚本上。');
  const from=legacySource(path.resolve(process.argv[2].replace(/^"|"$/g,'')));
  if(!exists(from,'students.sqlite'))throw Error('未找到 students.sqlite，请选择原软件目录或实际数据目录。');
  console.log('已复制，原数据不变：',collect(path.resolve(__dirname,'..'),from));
}
module.exports={resolveDataDir,legacySource,collect};
