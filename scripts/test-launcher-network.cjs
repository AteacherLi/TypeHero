'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const {spawn} = require('node:child_process');
const WebSocket = require('ws');
const {teacherHost, lanIP, writeShortcuts} = require('../lib/classroom-network.cjs');

const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'typehero-launcher-'));
const stage = path.join(temp, 'app');
let pid;
async function freePort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
function launch(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/launch.js', '--no-open', ...args], {
      cwd: stage, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
    });
    let output = '';
    child.stdout.on('data', b => output += b);
    child.stderr.on('data', b => output += b);
    const timer = setTimeout(() => {child.kill(); reject(Error('Launcher timeout\n' + output));}, 75000);
    child.on('error', error => {clearTimeout(timer); reject(error);});
    child.on('close', code => {clearTimeout(timer); resolve({code, output});});
  });
}
async function auth(address, port, password, teacher = true) {
  const ws = new WebSocket(`ws://${address}:${port}`);
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('WebSocket auth timeout')), 5000);
      ws.on('error', error => {clearTimeout(timer); reject(error);});
      ws.on('message', raw => {
        const msg = JSON.parse(raw);
        if (msg.type === 'welcome') ws.send(JSON.stringify({type: 'admin_auth', password}));
        else if (['admin_ok', 'admin_denied', 'account_error', 'admin_error'].includes(msg.type)) {
          clearTimeout(timer);
          try {assert.equal(msg.type === 'admin_ok', teacher, JSON.stringify(msg)); resolve();}
          catch (error) {reject(error);}
        }
      });
    });
  } finally {ws.terminate();}
}
async function main() {
  assert.equal(teacherHost({}), '0.0.0.0');
  assert.equal(teacherHost({TYPEHERO_LOOPBACK: '1'}), '127.0.0.1');
  assert.equal(teacherHost({TEACHER_HOST: '127.0.0.1'}), '127.0.0.1');
  assert.throws(() => teacherHost({TEACHER_HOST: 'example.com'}));
  assert.equal(lanIP({VMware: [{family: 'IPv4', address: '192.168.10.1'}],
    'Wi-Fi': [{family: 'IPv4', address: '192.168.1.22'}]}), '192.168.1.22');
  assert.equal(lanIP({}), '127.0.0.1');
  const generated = writeShortcuts(temp, {studentPort: 3212, teacherPort: 13212, address: '192.168.1.22'});
  assert.equal(generated['学生端'], 'http://192.168.1.22:3212/');
  assert.equal(generated['教师端'], 'http://192.168.1.22:13212/');
  writeShortcuts(temp, {studentPort: 3213, teacherPort: 13213, address: '192.168.1.23'});
  assert.match(fs.readFileSync(path.join(temp, '教师端.url'), 'utf8'), /192\.168\.1\.23:13213/);
  const local = writeShortcuts(temp, {studentPort: 3210, teacherPort: 13210, address: '192.168.1.22', teacherLocal: true});
  assert.equal(local['教师端'], 'http://127.0.0.1:13210/');
  console.log('PASS LAN defaults, IP selection, shortcuts and IP/port refresh');

  fs.mkdirSync(stage);
  for (const name of ['server.js', 'lib', 'public', 'teacher', 'package.json']) fs.cpSync(path.join(root, name), path.join(stage, name), {recursive: true});
  fs.mkdirSync(path.join(stage, 'scripts'));
  fs.copyFileSync(path.join(root, 'scripts/launch.js'), path.join(stage, 'scripts/launch.js'));
  fs.mkdirSync(path.join(stage, 'node_modules'), {recursive: true});
  fs.cpSync(path.join(root, 'node_modules/ws'), path.join(stage, 'node_modules/ws'), {recursive: true});
  const port = await freePort();
  const teacherPort = await freePort();
  const env = {...process.env, PORT: String(port), TEACHER_PORT: String(teacherPort), DATA_DIR: path.join(temp, 'data')};
  delete env.TEACHER_HOST;
  delete env.TYPEHERO_LOOPBACK;
  delete env.ADMIN_PASSWORD;
  try {
    const first = await launch([], env);
    assert.equal(first.code, 0, first.output);
    pid = Number(fs.readFileSync(path.join(stage, 'logs/server.pid'), 'utf8'));
    const second = await launch(['--teacher'], env);
    assert.equal(second.code, 0, second.output);
    assert.equal(Number(fs.readFileSync(path.join(stage, 'logs/server.pid'), 'utf8')), pid);
    const address = lanIP();
    for (const [name, targetPort, resource] of [['学生端', port, '/'], ['教师端', teacherPort, '/admin.html']]) {
      const response = await fetch(`http://${address}:${targetPort}${resource}`, {signal: AbortSignal.timeout(5000)});
      assert.equal(response.status, 200);
      assert.match(fs.readFileSync(path.join(stage, name + '.url'), 'utf8'), new RegExp(`URL=http://${address.replace(/\./g, '\\.')}:${targetPort}/`));
    }
    assert.equal((await fetch(`http://${address}:${port}/admin.html`)).status, 404);
    await auth(address, teacherPort, 'teacherli');
    await auth(address, teacherPort, 'teacher123', false);
    await auth(address, port, 'teacherli', false);
    const teacherPage=await (await fetch(`http://${address}:${teacherPort}/`)).text();
    assert(!teacherPage.includes('teacherli'));
    assert(!teacherPage.includes('teacher123'));
    assert.match(teacherPage, /id="pwd"[^>]*type="password"|type="password"[^>]*id="pwd"/);
    for(const name of fs.readdirSync(path.join(stage,'teacher')).filter(name=>/\.(html|js|css)$/.test(name))) {
      assert(!fs.readFileSync(path.join(stage,'teacher',name),'utf8').includes('teacherli'),'Password must not appear in browser assets '+name);
    }
    console.log('PASS real server LAN HTTP/WebSocket, both launch modes, shared PID and teacher/student separation');
    console.log('PASS teacherli default login, previous default rejected and password absent from teacher page/assets');
  } finally {
    if (!pid && fs.existsSync(path.join(stage, 'logs/server.pid'))) pid = Number(fs.readFileSync(path.join(stage, 'logs/server.pid'), 'utf8'));
    if (pid) {try {process.kill(pid);} catch {}}
    await new Promise(resolve => setTimeout(resolve, 600));
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;}).finally(() => fs.rmSync(temp, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}));
