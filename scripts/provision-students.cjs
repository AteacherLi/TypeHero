const WebSocket=require('ws'),fs=require('node:fs'),path=require('node:path');
const count=Math.max(1,Math.min(1000,Number(process.argv[2])||1000));
const ws=new WebSocket('ws://127.0.0.1:'+require('../lib/teacher-port.cjs').teacherPort(process.env.PORT||3210));
const target=path.join(__dirname,'../学生账号-本次发号清单.csv');
const timer=setTimeout(()=>{console.error('账号生成超时');ws.terminate();process.exitCode=1;},180000);
ws.on('open',()=>ws.send(JSON.stringify({type:'admin_auth',password:process.env.ADMIN_PASSWORD||'teacher123'})));
ws.on('message',data=>{
  const message=JSON.parse(data);
  if(message.type==='admin_ok')ws.send(JSON.stringify({type:'admin_accounts_provision',fromRoster:false,count,prefix:'S'}));
  if(message.type==='admin_credentials'){
    const cell=value=>'"'+String(value).replace(/"/g,'""')+'"';
    if(message.created.length){const rows=[['账号','姓名','初始密码'],...message.created.map(row=>[row.username,row.name,row.password])];fs.writeFileSync(target,'\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n'),{encoding:'utf8',flag:'wx'});}
    console.log(JSON.stringify({created:message.created.length,existing:message.existing.length,file:message.created.length?target:null}));clearTimeout(timer);ws.close();
  }
  if(message.type==='admin_denied'||message.type==='admin_account_error'){console.error(message.msg);clearTimeout(timer);ws.close();process.exitCode=1;}
});ws.on('error',error=>{clearTimeout(timer);console.error(error.message);process.exitCode=1;});
