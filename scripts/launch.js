const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname,'..');
const port = Number(process.env.PORT || 3210);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
const url = 'http://127.0.0.1:'+port;
const {teacherHost, lanIP, writeShortcuts}=require('../lib/classroom-network.cjs');
const teacherLan=teacherHost()==='0.0.0.0';
const logs = path.join(root,'logs');
fs.mkdirSync(logs,{recursive:true});
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function running() {
  let response,body;try{response=await fetch(url,process.env.TYPEHERO_WIN7==='1'?{}:{signal:AbortSignal.timeout(700)});body=await response.text();}catch(error){if(process.env.TYPEHERO_DEBUG==='1')console.error('[launch check]',error.message);return false;}
  if(!response.ok||!response.headers.has('X-Typing-Arena-Instance')||!body.includes('platform.js'))throw Error('Port '+port+' is occupied by another service. Stop it before starting this classroom.');
  const expected=require('node:crypto').createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0,16);
  if(response.headers.get('X-Typing-Arena-Version')!==require('../package.json').version||response.headers.get('X-Typing-Arena-Instance')!==expected)throw Error('Port '+port+' is running another folder or an older version of Typing Arena. Stop that server first, preserve its classroom data, then start this version.');
  if(teacherLan&&response.headers.get('X-Typing-Arena-Teacher-LAN')!=='1')throw Error('教师端当前仅允许本机访问。双击 stop-game.bat 停止旧服务，再重新运行 start-game.bat 或 start-teacher.bat。');
  return true;
}
async function launch() {
  if (!(await running())) {
    const out=fs.openSync(path.join(logs,'server.log'),'a'), err=fs.openSync(path.join(logs,'error.log'),'a');
    const args=[];
    if(process.env.TYPEHERO_WIN7==='1')args.push('-r',path.join(root,'scripts','win7-compat.cjs'));
    args.push(path.join(root,'scripts',process.env.TYPEHERO_WIN7==='1'?'win7-bootstrap.cjs':'..\\server.js'));
    const child=spawn(process.execPath,args,{cwd:root,env:process.env,detached:true,windowsHide:true,stdio:['ignore',out,err]});
    fs.closeSync(out);fs.closeSync(err);
    child.on('error',error=>{console.error(error.message);process.exitCode=1;});
    if (child.pid) fs.writeFileSync(path.join(logs,'server.pid'),String(child.pid));
    child.unref();
    let ready=false;
    for(let i=0;i<240;i++){if(await running()){ready=true;break;}await pause(250);}
    if(!ready) throw new Error('The server could not start. Check logs/error.log and whether port '+port+' is in use.');
  }
  console.log('TypeHero 打字英雄已就绪： '+url);
  const teacherPort=require('../lib/teacher-port.cjs').teacherPort(port),teacher='http://127.0.0.1:'+teacherPort+'/';
  console.log('教师工作台： '+teacher);
  if(teacherLan)console.log('教师工作台局域网： http://'+lanIP()+':'+teacherPort+'/');
  const shortcuts=writeShortcuts(root,{studentPort:port,teacherPort,studentLocal:process.env.TYPEHERO_LOOPBACK==='1',teacherLocal:!teacherLan});
  console.log('已生成快捷方式： '+path.join(root,'学生端.url')+'、'+path.join(root,'教师端.url'));
  console.log('学生端： '+shortcuts['学生端']);
  if (!process.argv.includes('--no-open')) { const opener = spawn('cmd.exe',['/c','start','',process.argv.includes('--teacher')?teacher:url],{windowsHide:true,detached:true,stdio:'ignore'});opener.unref(); }
}
launch().catch(error=>{console.error(error.message);process.exitCode=1;});
