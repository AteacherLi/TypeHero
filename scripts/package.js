const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const crypto=require('node:crypto');
const root = path.resolve(__dirname,'..');
const version = require('../package.json').version;
const output = path.join(root,'dist'); fs.mkdirSync(output,{recursive:true});
const baseStage = path.join(output,'TypeHero打字英雄-v'+version+'-PC');
const stage = baseStage;
if (fs.existsSync(stage)) fs.rmSync(stage,{recursive:true,force:true});
fs.mkdirSync(stage);
for (const item of ['public','teacher','arcade-library','docs','start-teacher.bat','runtime','lib','server.js','package.json','package-lock.json','迁移旧版数据.bat','start-game.bat','stop-game.bat','README.md','OPEN_SOURCE.md','LICENSE']) fs.cpSync(path.join(root,item),path.join(stage,item),{recursive:true});
fs.mkdirSync(path.join(stage,'node_modules'),{recursive:true});
for(const dependency of ['ws','node-sqlite3-wasm','node-fetch','whatwg-url','webidl-conversions','tr46','fetch-blob','formdata-polyfill','data-uri-to-buffer']){
  const source=path.join(root,'node_modules',dependency);
  if(fs.existsSync(source))fs.cpSync(source,path.join(stage,'node_modules',dependency),{recursive:true});
}
fs.mkdirSync(path.join(stage,'scripts'));
for(const name of ['launch.js','apply-update.cjs','test-app-update.cjs','test-free-pasture.cjs','test-year-groups-ui.cjs','test-launcher-network.cjs','stop.js','build-vocabulary.cjs','test-learning.cjs','test-grove.mjs','test-pets.cjs','test-gold.cjs','test-room-ui.cjs','test-room-controls.cjs','test-accounts.cjs','test-class-import.cjs','test-account-password-migration.cjs','test-account-devices.cjs','test-account-network.cjs','test-account-deletion.cjs','test-progression.cjs','test-reward-rules-ui.cjs','test-update-ui.cjs','test-runner.cjs','test-battle.mjs','test-siege.cjs','test-classroom-network.cjs','test-typing.js','test-1000.cjs','test-race-1000.cjs','test-cups.cjs','test-class-grades.cjs','test-years.cjs','test-years-ui.cjs','test-typing-feedback.cjs','test-reward-ui.cjs','test-moba-lite.mjs','test-water-area.cjs','test-water-server.cjs','test-farm-watering-exchange.cjs','test-arcade-library.cjs','test-arcade-network.cjs','test-arcade-ui.cjs','test-race-engine.cjs','test-race-lite.mjs'])fs.copyFileSync(path.join(root,'scripts',name),path.join(stage,'scripts',name));
fs.copyFileSync(path.join(root,'test.js'),path.join(stage,'test.js'));
// The updater replaces only files shipped in this verified application manifest.
const files=[];
function listFiles(directory,prefix=''){
  for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
    const relative=prefix+entry.name,file=path.join(directory,entry.name);
    if(entry.isSymbolicLink())throw Error('Package cannot contain links');
    if(entry.isDirectory())listFiles(file,relative+'/');
    else files.push({path:relative,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')});
  }
}
listFiles(stage);
fs.writeFileSync(path.join(stage,'update-manifest.json'),JSON.stringify({version,files},null,2));
const baseArchive=path.join(output,'TypeHero打字英雄-v'+version+'-PC-免安装.zip');
const archiveTarget=baseArchive;
const archive=archiveTarget.replace('.zip','.building.zip');
if (fs.existsSync(archiveTarget)) fs.rmSync(archiveTarget,{force:true});
if (fs.existsSync(archive)) fs.rmSync(archive,{force:true});
const literal=value=>"'"+value.replace(/'/g,"''")+"'";
const script='Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('+literal(stage)+','+literal(archive)+',[System.IO.Compression.CompressionLevel]::Optimal,$true)';
const result=spawnSync('powershell.exe',['-NoProfile','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,stdio:'inherit'});
if(result.status!==0)throw new Error('Could not build archive');
fs.renameSync(archive,archiveTarget);
const checksum=crypto.createHash('sha256').update(fs.readFileSync(archiveTarget)).digest('hex');
const updateInfo=path.join(output,'TypeHero-version.json');
fs.writeFileSync(updateInfo,JSON.stringify({version,sha256:checksum,size:fs.statSync(archiveTarget).size,notes:'学生账号单设备登录与教师在线设备管理；限制短时频繁切换账号。'},null,2));
fs.writeFileSync(path.join(output,'latest-package.json'),JSON.stringify({stage,archive:archiveTarget,sha256:checksum,updateInfo},null,2));
console.log('Package: '+archiveTarget); console.log('Bytes: '+fs.statSync(archiveTarget).size);
