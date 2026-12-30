'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {transformSync}=require('esbuild');
const root=path.resolve(__dirname,'..'),output=path.join(root,'dist'),version=require('../package.json').version;
const nodeSource=path.join(root,'runtime-win7','node.exe');
if(!fs.existsSync(nodeSource))throw Error('缺少 runtime-win7/node.exe');
const base=path.join(output,'TypeHero打字英雄-v'+version+'-Win7兼容版');
const archive=path.join(output,'TypeHero打字英雄-v'+version+'-Windows7兼容版.zip');
for(const entry of fs.readdirSync(output,{withFileTypes:true})){
  const name=entry.name;
  if(name===path.basename(base)||name.startsWith(path.basename(base)+'-')||name===path.basename(archive)||name.startsWith(path.basename(archive,'.zip')+'-')){
    const target=path.join(output,name);fs.rmSync(target,{recursive:true,force:true});
  }
}
const stage=base;fs.mkdirSync(stage,{recursive:true});
for(const item of ['public','teacher','arcade-library','docs','lib','server.js','package.json','package-lock.json','README.md','OPEN_SOURCE.md','LICENSE','迁移旧版数据.bat'])fs.cpSync(path.join(root,item),path.join(stage,item),{recursive:true});
fs.mkdirSync(path.join(stage,'runtime'));fs.copyFileSync(nodeSource,path.join(stage,'runtime','node.exe'));
fs.mkdirSync(path.join(stage,'scripts'));
for(const name of ['launch.js','stop.js','win7-compat.cjs','win7-bootstrap.cjs'])fs.copyFileSync(path.join(root,'scripts',name),path.join(stage,'scripts',name));
const deps=['ws','sql.js','node-sqlite3-wasm','node-fetch','whatwg-url','webidl-conversions','tr46'];
fs.mkdirSync(path.join(stage,'node_modules'),{recursive:true});
for(const dep of deps){const from=path.join(root,'node_modules',dep);if(fs.existsSync(from))fs.cpSync(from,path.join(stage,'node_modules',dep),{recursive:true});}
function transpile(source,destination){const code=fs.readFileSync(source,'utf8');const result=transformSync(code,{loader:'js',format:'cjs',target:'node12',platform:'node',legalComments:'inline'});fs.mkdirSync(path.dirname(destination),{recursive:true});fs.writeFileSync(destination,result.code);}
for(const file of ['server.js'])transpile(path.join(root,file),path.join(stage,file));
for(const file of fs.readdirSync(path.join(root,'lib')).filter(name=>/\.cjs$/.test(name)))transpile(path.join(root,'lib',file),path.join(stage,'lib',file));
for(const file of ['learning-content.js','reward-rules.js','farm-rules.js','student-import.js'])transpile(path.join(root,'public',file),path.join(stage,'public',file));
for(const file of ['race-engine.js','race-lite.js','race3d.js','farm-rules.js','student-import.js'])transpile(path.join(root,'public',file),path.join(stage,'public',file));
for(const file of ['launch.js','stop.js','apply-update.cjs','win7-compat.cjs','win7-bootstrap.cjs'])transpile(path.join(root,'scripts',file),path.join(stage,'scripts',file));
transpile(path.join(root,'node_modules','node-sqlite3-wasm','dist','node-sqlite3-wasm.js'),path.join(stage,'node_modules','node-sqlite3-wasm','dist','node-sqlite3-wasm.js'));
function stripNodeProtocol(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())stripNodeProtocol(file);else if(/\.(?:js|cjs|json)$/.test(entry.name)){const text=fs.readFileSync(file,'utf8');fs.writeFileSync(file,text.replace(/require\(['"]node:([^'"]+)['"]\)/g,"require('$1')"));}}}
for(const file of [path.join(stage,'server.js')]){const text=fs.readFileSync(file,'utf8');fs.writeFileSync(file,text.replace(/require\(['"]node:([^'"]+)['"]\)/g,"require('$1')"));}
stripNodeProtocol(path.join(stage,'lib'));stripNodeProtocol(path.join(stage,'scripts'));stripNodeProtocol(path.join(stage,'node_modules'));
function rewriteWin7BrowserModules(dir){
  const publicDir=path.join(stage,'public'),threeFile=path.join(publicDir,'vendor','three.module.js');
  function walk(current){
    for(const entry of fs.readdirSync(current,{withFileTypes:true})){
      const file=path.join(current,entry.name);
      if(entry.isDirectory()){walk(file);continue;}
      if(!/\.(?:js|mjs)$/.test(entry.name)||file===threeFile)continue;
      const relative=path.relative(path.dirname(file),threeFile).split(path.sep).join('/');
      const threeSpecifier=relative.startsWith('.')?relative:'./'+relative;
      let text=fs.readFileSync(file,'utf8');
      text=text.replace(/from\s+(['"])three\1/g,`from '${threeSpecifier}'`)
        .replace(/import\(\s*(['"])three\1\s*\)/g,`import('${threeSpecifier}')`)
        .replace(/new URL\(`\.\/assets\/art\/\$\{name\}\.png\`,import\.meta\.url\)\.href/g,'`assets/art/${name}.png`')
        .replace(/new URL\('\.\/assets\/farm-watering\.svg',import\.meta\.url\)\.href/g,"'assets/farm-watering.svg'")
        .replace(/new URL\('\.\/tower-upgrade\.css',import\.meta\.url\)/g,"'tower-upgrade.css'");
      fs.writeFileSync(file,text);
    }
  }
  walk(publicDir);
}
rewriteWin7BrowserModules(stage);
const bat=(teacher)=>`@echo off\r\ncd /d "%~dp0"\r\nset "TYPEHERO_WIN7=1"\r\nset "ARENA_NODE=%~dp0runtime\\node.exe"\r\n"%ARENA_NODE%" -r "%~dp0scripts\\win7-compat.cjs" "%~dp0scripts\\launch.js"${teacher?' --teacher':''}\r\nif errorlevel 1 pause\r\nexit /b\r\n`;
fs.writeFileSync(path.join(stage,'start-game.bat'),bat(false));fs.writeFileSync(path.join(stage,'start-teacher.bat'),bat(true));
fs.writeFileSync(path.join(stage,'win7-兼容说明.txt'),'本包使用独立 Node.js 12.22.12 运行时和内置 SQLite asm.js 后端，面向 Windows 7。\r\n请使用 start-game.bat 或 start-teacher.bat 启动，不要替换 runtime 文件夹。\r\n');
const files=[];function list(dir,prefix=''){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const rel=prefix+entry.name,file=path.join(dir,entry.name);if(entry.isDirectory())list(file,rel+'/');else files.push({path:rel,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')});}}
list(stage);fs.writeFileSync(path.join(stage,'update-manifest.json'),JSON.stringify({version,compatibility:'windows-7',files},null,2));
const target=archive;const building=target.replace('.zip','.building.zip');const quote=v=>"'"+v.replace(/'/g,"''")+"'";const ps='Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('+quote(stage)+','+quote(building)+',[System.IO.Compression.CompressionLevel]::Optimal,$true)';const result=spawnSync('powershell.exe',['-NoProfile','-EncodedCommand',Buffer.from(ps,'utf16le').toString('base64')],{windowsHide:true,stdio:'inherit'});if(result.status!==0)throw Error('Win7 archive failed');fs.renameSync(building,target);
const hash=crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex');fs.writeFileSync(path.join(output,'TypeHero-win7-version.json'),JSON.stringify({version,compatibility:'windows-7',sha256:hash,size:fs.statSync(target).size},null,2));fs.writeFileSync(path.join(output,'latest-win7-package.json'),JSON.stringify({stage,archive:target,sha256:hash},null,2));console.log('Win7 package: '+target);console.log('Bytes: '+fs.statSync(target).size);console.log('SHA-256: '+hash);
