const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname,'..'), file = path.join(root,'logs','server.pid');
if (!fs.existsSync(file)) { console.log('No launcher-managed server is running.'); process.exit(0); }
const id = Number(fs.readFileSync(file,'utf8').trim());
if(!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid launcher PID');
const result = spawnSync('powershell.exe',['-NoProfile','-Command','[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter "ProcessId = '+id+'" | Select-Object Name,CommandLine | ConvertTo-Json -Compress'],{windowsHide:true,encoding:'utf8'});
const raw=result.stdout.trim();
if(!raw) { console.log('Typing Arena is already stopped.'); process.exit(0); }
const info=JSON.parse(raw);
const command=String(info.CommandLine||'').replace(/\//g,'\\').toLowerCase();
const expected=[path.join(root,'server.js'),path.join(root,'scripts','win7-bootstrap.cjs')].map(file=>path.normalize(file).toLowerCase());
if(String(info.Name||'').toLowerCase() !== 'node.exe' || !expected.some(file=>command.includes(file))) throw new Error('The recorded process is not this project. No process was stopped.');
process.kill(id); console.log('Typing Arena stopped.');
