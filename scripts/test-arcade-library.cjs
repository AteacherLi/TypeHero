'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ArcadeLibrary,BUILTIN_AUTHOR,safeRel}=require('../lib/arcade.cjs');
const {AccountStore}=require('../lib/accounts.cjs');
const bundled=path.join(__dirname,'../arcade-library'),manifest=JSON.parse(fs.readFileSync(path.join(bundled,'catalog.json'),'utf8'));
assert.equal(manifest.length,8,'all caller-provided games are bundled');
assert(manifest.every(row=>row.author===BUILTIN_AUTHOR&&row.authorId===''),'Bundled metadata is anonymized for every surface');
assert(manifest.every(row=>!row.entry.includes('杨凤一')&&!row.entry.includes('郭千墨')&&!row.entry.includes('汤善睿')&&!row.entry.includes('黎想')&&!row.entry.includes('邱乐君')&&!row.entry.includes('叶劲松')&&!row.entry.includes('阙靖轩')&&!row.entry.includes('张艺轩')),'Bundled HTML paths never contain a student name');
for(const row of manifest){assert(fs.existsSync(path.join(bundled,'games',row.id,row.entry)),row.id+' entry point');assert(fs.existsSync(path.join(bundled,'covers',row.id+'.png')),row.id+' cover');}
async function run(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'typehero-arcade-unit-'));let library,accounts;
  try{
    const bundle=path.join(dir,'bundle'),data=path.join(dir,'data');
    fs.mkdirSync(path.join(bundle,'games','seed'),{recursive:true});fs.mkdirSync(path.join(bundle,'covers'),{recursive:true});
    fs.writeFileSync(path.join(bundle,'catalog.json'),JSON.stringify([{id:'seed',title:'样例',author:'作者甲',authorId:'',description:'一款小游戏',entry:'index.html',minutes:5,price:10,enabled:true,builtin:true}]));
    fs.writeFileSync(path.join(bundle,'games','seed','index.html'),'<h1>immutable</h1>');
    library=new ArcadeLibrary(data,bundle);
    assert.equal(library.list().length,1);assert.equal(library.list()[0].authorId,undefined);
    assert.equal(library.list()[0].author,BUILTIN_AUTHOR,'seeded built-in metadata is anonymized in the user data directory');
    const legacyCatalog=path.join(data,'catalog.json');fs.writeFileSync(legacyCatalog,JSON.stringify([{id:'seed',title:'样例',author:'旧学生姓名',authorId:'student-id',builtin:true,entry:'index.html',minutes:5,price:10,enabled:true}]));
    library=new ArcadeLibrary(data,bundle);assert.equal(library.get('seed').author,BUILTIN_AUTHOR);assert.equal(library.get('seed').authorId,'','existing user data is migrated in place');
    const author={id:'author-id',name:'作者甲'},guest={id:'student-id',name:'同学乙'};
    const imported=library.importGame({id:'student-game',title:'学生游戏',author:'作者甲',authorId:author.id,description:'原目录结构保持',entry:'pages/index.html',minutes:2,price:15,files:[{path:'pages/index.html',data:Buffer.from('<title>original</title>')},{path:'assets/a.txt',data:Buffer.from('asset-a')}]});
    assert.equal(imported.entry,'pages/index.html');assert.equal(library.entry(imported),'pages/index.html');
    assert.equal(fs.readFileSync(path.join(library.gameDir(imported),'assets/a.txt'),'utf8'),'asset-a');
    assert.throws(()=>safeRel('../outside.html'),/越界/);assert.throws(()=>safeRel('nested/../../outside'),/越界/);assert.throws(()=>safeRel('evil.exe'),/可执行/);assert.throws(()=>library.importGame({id:'non-html',title:'非网页',author:'作者',entry:'run.js',files:[{path:'run.js',data:Buffer.from('alert(1)')}]}),/必须是 HTML/);
    const single=library.importGame({id:'large-single-html',title:'大型单页',author:'本机测试',entry:'单页游戏.htm',files:[{path:'单页游戏.htm',data:Buffer.alloc(16*1024*1024,32)}]});
    assert.equal(library.entry(single),'单页游戏.htm');assert.equal(fs.statSync(path.join(library.gameDir(single),single.entry)).size,16*1024*1024);
    assert.throws(()=>library.importGame({id:'unsafe',title:'危险',author:'作者',entry:'index.html',files:[{path:'../outside',data:Buffer.from('x')}]}),/越界/);
    assert.throws(()=>library.importGame({id:'seed',title:'覆盖',author:'作者',entry:'index.html',files:[{path:'index.html',data:Buffer.from('x')}]}),/不能覆盖/);
    const session=await library.start(imported,{id:guest.id},false);
    assert(fs.existsSync(path.join(library.getSession(session.id).dir,'pages/index.html')));
    fs.writeFileSync(path.join(library.gameDir(imported),'assets/a.txt'),'changed-source');
    assert.equal(fs.readFileSync(path.join(library.getSession(session.id).dir,'assets/a.txt'),'utf8'),'asset-a','active time-copy is isolated from source');
    library.getSession(session.id).expires=Date.now()-1;library.cleanup();
    assert.equal(library.getSession(session.id),null);assert(!fs.existsSync(path.join(library.sessionsRoot,session.id)));
    assert.equal(fs.readFileSync(path.join(library.gameDir(imported),'assets/a.txt'),'utf8'),'changed-source');
    accounts=new AccountStore(null,{memory:true});const user=await accounts.create('debt-test','欠分同学','password-x');
    let save=accounts.adjustPoints(user.id,-80,'课堂扣分','event-deduct');assert.equal(save.points.balance,-80);assert.equal(accounts.adjustPoints(user.id,-80,'课堂扣分','event-deduct').points.balance,-80,'duplicate teacher requests are idempotent');
    save=accounts.awardPoints(user.id,{amount:30,reason:'课程奖励'});assert.equal(save.points.balance,-50,'earned credit first pays down the debt');
    assert.equal(save.points.earned,30);
    console.log('PASS arcade library bundles all eight games/covers, isolates upload copies, checks safe paths, cleans expired sessions, and supports negative-point debt');
  }finally{accounts?.close();library?.dispose();fs.rmSync(dir,{recursive:true,force:true});}
}
run().catch(error=>{console.error(error);process.exitCode=1;});

