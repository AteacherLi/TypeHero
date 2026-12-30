'use strict';

const fs=require('fs');
const path=require('path');
const {transformSync}=require('esbuild');

function browserJsFiles(directory,out=[]){
  for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
    const file=path.join(directory,entry.name);
    if(entry.isDirectory())browserJsFiles(file,out);
    else if(/\.(?:js|mjs)$/.test(entry.name))out.push(file);
  }
  return out;
}

function isBrowserEsModule(publicDir,file,text){
  if(/\.mjs$/.test(file))return true;
  const relative=path.relative(publicDir,file).split(path.sep).join('/');
  if(/^vendor\/(?:three\.(?:module|core)\.js|addons\/)/.test(relative))return true;
  return /^\s*(?:import|export)\b/m.test(text);
}

function rewriteWin7BrowserModules(publicDir){
  const threeFile=path.join(publicDir,'vendor','three.module.js');
  for(const file of browserJsFiles(publicDir)){
    if(file===threeFile)continue;
    const relative=path.relative(path.dirname(file),threeFile).split(path.sep).join('/');
    const threeSpecifier=relative.startsWith('.')?relative:'./'+relative;
    let text=fs.readFileSync(file,'utf8');
    text=text.replace(/from\s+(['"])three\1/g,`from '${threeSpecifier}'`)
      .replace(/import\(\s*(['"])three\1\s*\)/g,`import('${threeSpecifier}')`)
      // Asset URLs resolve from the site root, removing import.meta.url from
      // browsers whose module support predates import maps.
      .replace(/new URL\(`\.\/assets\/art\/\$\{name\}\.png`,import\.meta\.url\)\.href/g,'`/assets/art/${name}.png`')
      .replace(/new URL\('\.\/assets\/farm-watering\.svg',import\.meta\.url\)\.href/g,"'/assets/farm-watering.svg'")
      .replace(/new URL\('\.\/tower-upgrade\.css',import\.meta\.url\)/g,"'/tower-upgrade.css'");
    fs.writeFileSync(file,text);
  }
}

function downlevelWin7BrowserModules(publicDir){
  const compiled=[];
  for(const file of browserJsFiles(publicDir)){
    const source=fs.readFileSync(file,'utf8');
    if(!isBrowserEsModule(publicDir,file,source))continue;
    // Three.js r187 uses class static blocks, which fail to parse in older
    // Win7 Chromium builds. Keep native ES module syntax while lowering newer
    // syntax to the Chromium 86 baseline.
    const result=transformSync(source,{loader:'js',format:'esm',target:'chrome86',legalComments:'inline'});
    fs.writeFileSync(file,result.code);
    compiled.push(file);
  }
  return compiled;
}

function validateWin7BrowserModules(publicDir){
  const required=['app.js','farm-world.js','moba.js','moba-lite.js','race-lite.js','race3d.js','world-kit.js','runner-world.js','battle-art.js','battle-character.js','battle-effects.mjs','battle-grove.mjs','battle-hud.mjs','battle-rules.mjs','battle-simulation.mjs'];
  for(const name of required)if(!fs.existsSync(path.join(publicDir,name)))throw Error('Win7 browser module missing: '+name);
  for(const file of browserJsFiles(publicDir)){
    const text=fs.readFileSync(file,'utf8');
    if(/from\s+(['"])three\1|import\(\s*(['"])three\1\s*\)/.test(text))throw Error('Win7 browser module still uses bare three import: '+path.relative(publicDir,file));
    if(text.includes('import.meta'))throw Error('Win7 browser module still uses import.meta: '+path.relative(publicDir,file));
  }
  // These files are fetched by app.js import(file), so they must remain ES modules.
  for(const name of ['race-lite.js','race3d.js','moba-lite.js','moba.js']){
    const text=fs.readFileSync(path.join(publicDir,name),'utf8');
    if(/module\.exports\s*=/.test(text)||/(^|[^\w.])require\s*\(/m.test(text))throw Error('Win7 browser module was converted to CommonJS: '+name);
    if(!/export\s*\{/.test(text))throw Error('Win7 browser entry lost its ES export: '+name);
  }
  const app=fs.readFileSync(path.join(publicDir,'app.js'),'utf8');
  for(const name of ['farm-world.js','moba.js','moba-lite.js','race3d.js','race-lite.js']){
    if(!app.includes("'./"+name+"'"))throw Error('app.js dynamic import target changed unexpectedly: '+name);
  }
  const runner=fs.readFileSync(path.join(publicDir,'runner-world.js'),'utf8');
  if(!runner.includes("import('./vendor/three.module.js')"))throw Error('runner-world.js dynamic three import was not rewritten');
  if(!runner.includes("import('./world-kit.js')"))throw Error('runner-world.js dynamic world-kit import changed unexpectedly');
  const hud=fs.readFileSync(path.join(publicDir,'battle-hud.mjs'),'utf8');
  if(!hud.includes('`/assets/art/${name}.png`'))throw Error('battle-hud.mjs asset path was not rewritten');
  const farm=fs.readFileSync(path.join(publicDir,'farm-world.js'),'utf8');
  if(!farm.includes('/assets/farm-watering.svg'))throw Error('farm-world.js watering cursor was not rewritten');
  const moba=fs.readFileSync(path.join(publicDir,'moba.js'),'utf8');
  if(!moba.includes('/tower-upgrade.css'))throw Error('moba.js stylesheet path was not rewritten');
}

function prepareWin7Browser(stage){
  const publicDir=path.join(stage,'public');
  rewriteWin7BrowserModules(publicDir);
  const compiled=downlevelWin7BrowserModules(publicDir);
  validateWin7BrowserModules(publicDir);
  // API polyfills are loaded before app.js for Chromium 86-class Win7 browsers.
  fs.copyFileSync(path.join(__dirname,'win7-browser-compat.js'),path.join(publicDir,'win7-browser-compat.js'));
  const index=path.join(publicDir,'index.html');
  fs.writeFileSync(index,fs.readFileSync(index,'utf8')
    .replace(/<script type="importmap">[\s\S]*?<\/script>\s*/,'') // Every three import now uses a relative URL.
    .replace('<script src="vendor/pinyin-pro.js"></script>','<script src="win7-browser-compat.js"></script><script src="vendor/pinyin-pro.js"></script>'));
  return {compiled};
}

module.exports={prepareWin7Browser,rewriteWin7BrowserModules,downlevelWin7BrowserModules,validateWin7BrowserModules};
