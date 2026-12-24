/* 老师端管理后台逻辑 */
'use strict';
const $ = (id) => document.getElementById(id);
let ws = null, authed = false, snapshot = null, password = '', loginPending=false, reconnectTimer;
let contentKind = 'cn';
let renderedContent = '';
let renderedReports = '';
let renderedRooms = '';
const CONTENT_LABELS = { cn: '语文', en: '英语', code: '代码' };
const MAP_NAMES = ['原野环道', '翡翠海岸', '赤陶峡谷'];
const STATUS = { waiting: '等待中', countdown: '即将开始', racing: '比赛中', finished: '结算中' };
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

function connect() {
  if(ws && ws.readyState<2)return;
  clearTimeout(reconnectTimer);
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => {
    $('conn').textContent = '已连接';
    if (authed||loginPending) ws.send(JSON.stringify({ type: 'admin_auth', password }));
  };
  ws.onclose = () => { window.arcadeDeskOffline?.();window.desk?.disconnected();$('dashboard').classList.add('hidden');$('login-view').classList.remove('hidden'); $('conn').textContent = '连接断开，正在重连…'; reconnectTimer=setTimeout(connect, 1500); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if(window.versionDesk?.receive(m))return;
    window.CupDesk?.receive(m);
    window.desk?.receive(m);
    window.teacherSettings?.receive?.(m);
    if(window.desk?.handled(m))return;
    if(window.arcadeAdminReceive?.(m))return;
    if (window.accountAdminMessage?.(m)) return;
    if (window.classroomAdminMessage?.(m)) return;
    if (m.type === 'admin_ok') {
      loginPending=false;authed = true;
      $('login-view').classList.add('hidden');
      $('dashboard').classList.remove('hidden');
      // The server already sends the snapshot on authentication.
      log('登录成功');loadStudentAccounts();refreshOnlineDevices();send({type:'admin_redemptions_list',status:'pending'});
    } else if (m.type === 'admin_denied') {
      loginPending=false;authed=false;
      $('login-err').textContent = m.msg || '登录失败';
    } else if(m.type==='admin_devices'){
      renderOnlineDevices(m.devices||[]);
    } else if(m.type==='admin_devices_error'){
      $('online-device-count').textContent=m.msg||'读取在线设备失败';
    } else if(m.type==='admin_device_kicked'){
      $('online-device-count').textContent='已下线该设备（'+m.sockets+' 个页面连接）。';
      refreshOnlineDevices();
    } else if (m.type === 'admin_data') {
      snapshot = m;window.adminSnapshotData=m;window.updateClassroomAdmin?.(m);render();
    } else if (m.type === 'toast') {
      log(m.msg);
    }
  };
}
function refreshOnlineDevices(){send({type:'admin_devices_list'});}
function renderOnlineDevices(devices){
  const body=$('online-device-body'),rows=Array.isArray(devices)?devices:[];
  body.innerHTML=rows.map(row=>{
    const label=row.deviceId?'设备 '+row.deviceId.slice(0,8):'未识别设备';
    const since=row.onlineSince?new Date(row.onlineSince).toLocaleTimeString('zh-CN',{hour12:false}):'—';
    return `<tr><td>${esc(row.className||'未分班')}</td><td>${esc(row.name)}</td><td>${esc(row.studentNo||row.username)}</td><td title="${esc(row.deviceId)}">${esc(label)}</td><td>${esc(row.address||'—')}</td><td title="${esc(row.userAgent||'')}">${esc(row.userAgent||'未知浏览器')}</td><td>${esc(since)}</td><td>${Number(row.connections)||1}</td><td><button type="button" class="btn ghost small" data-kick-user="${esc(row.accountId)}" data-kick-device="${esc(row.deviceId)}">踢下线</button></td></tr>`;
  }).join('');
  $('online-device-table-wrap').hidden=!rows.length;
  const users=new Set(rows.map(row=>row.accountId));
  $('online-device-count').textContent=rows.length?`当前 ${rows.length} 台在线设备，涉及 ${users.size} 个学生账号。`:'当前没有学生账号在线。';
}
$('online-device-body').addEventListener('click',event=>{
  const button=event.target.closest('[data-kick-user]');if(!button)return;
  const row=button.closest('tr'),student=row?.cells[0]?.textContent+' · '+row?.cells[1]?.textContent+' · '+row?.cells[2]?.textContent;
  if(!window.confirm('确定让「'+student+'」的这台设备立即下线吗？'))return;
  button.disabled=true;$('online-device-count').textContent='正在下线设备…';
  if(!send({type:'admin_device_kick',userId:button.dataset.kickUser,deviceId:button.dataset.kickDevice})){$('online-device-count').textContent='连接已断开，未能下线设备。';button.disabled=false;}
});
function log(text) {
  const el = $('log');
  el.textContent = `[${new Date().toLocaleTimeString('zh-CN')}] ${text}`;
}
function login() {
  password = $('pwd').value.trim();
  if (!password) { $('login-err').textContent = '请输入管理密码'; return; }
  $('login-err').textContent = '';
  loginPending=true;
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'admin_auth', password }));
  else connect();
}
$('pwd').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });

function render() {
  if (!snapshot) return;
  const reportSignature = JSON.stringify(snapshot.reports || []);
  if (reportSignature !== renderedReports) {
    renderedReports = reportSignature;
    $('report-body').innerHTML = (snapshot.reports || []).map(r => '<tr><td>' + esc(r.className||'—') + '</td><td>' + esc(r.name) + '</td><td>' + esc(r.studentId || '—') + '</td><td>' + esc(r.title) + '</td><td>' + r.cpm + '</td><td>' + r.acc + '%</td><td>' + new Date(r.at).toLocaleString('zh-CN') + '</td></tr>').join('');
    $('empty-reports').classList.toggle('hidden', !!snapshot.reports?.length);
  }
  $('s-online').textContent = snapshot.online;
  $('s-rooms').textContent = snapshot.rooms.length;
  $('s-races').textContent = snapshot.stats.races;
  $('s-finishes').textContent = snapshot.stats.finishes;
  const on = snapshot.battleEnabled;
  $('toggle').classList.toggle('on', on);
  $('battle-state').textContent = on ? '已开启 · 玩家可以创建房间和开始比赛' : '已关闭 · 玩家无法建房、加入或开赛';
  const roomSignature=JSON.stringify(snapshot.rooms||[]);
  if(roomSignature!==renderedRooms){
  renderedRooms=roomSignature;
  const body = $('room-body'); body.innerHTML = '';
  snapshot.rooms.forEach(r => {
    const tr = document.createElement('tr');
    const cls = r.status === 'racing' || r.status === 'countdown' ? 'bs-racing' : 'bs-waiting';
    tr.innerHTML = `<td>${esc(r.name)}</td>
      <td><span class="badge-status ${cls}">${STATUS[r.status] || r.status}</span></td>
      <td>${r.game==='siege'?'日光群岛':MAP_NAMES[r.map] || '赛道'}</td>
      <td>${r.count}/${r.max}</td>
      <td>${r.players.map(esc).join('、')}</td>
      <td><button class="btn ghost small" onclick="closeRoom('${r.id}')">关闭</button></td>`;
    body.appendChild(tr);
  });
  $('empty-rooms').classList.toggle('hidden', snapshot.rooms.length > 0);
  }

  const editingContent = $('content-body').contains(document.activeElement);
  const contentSignature = JSON.stringify(snapshot.contentList || []);
  const cbody = $('content-body'); if (!editingContent && contentSignature !== renderedContent) { renderedContent = contentSignature; cbody.innerHTML = '';
  (snapshot.contentList || []).forEach((c, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${CONTENT_LABELS[c.kind] || c.kind}</td>
      <td><input data-c="${i}" value="${esc(c.text)}"></td>
      <td><span class="badge-status ${c.enabled ? 'bs-waiting' : 'badge-off'}">${c.enabled ? '启用' : '停用'}</span></td>
      <td><button class="btn ghost small" onclick="saveContentItem(${i})">保存</button>
          <button class="btn ghost small" onclick="toggleContent(${i})">${c.enabled ? '停用' : '启用'}</button>
          <button class="btn ghost small" onclick="removeContent(${i})">删除</button></td>`;
    cbody.appendChild(tr);
  }); }
}

/* ---- 打字内容库 ---- */
document.querySelectorAll('#seg-content-kind button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#seg-content-kind button').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); contentKind = b.dataset.v;
});
function addContent() {
  const text = $('content-new-text').value.trim();
  if (!text) { log('请输入内容'); return; }
  send({ type: 'admin_content_add', kind: contentKind, text });
  $('content-new-text').value = '';
  log('内容已加入题库');
}
function saveContentItem(i) {
  const c = snapshot.contentList[i];
  const text = $('content-body').querySelector(`input[data-c="${i}"]`).value.trim();
  send({ type: 'admin_content_update', id: c.id, text, enabled: c.enabled });
  log('内容已保存');
}
function toggleContent(i) {
  const c = snapshot.contentList[i];
  send({ type: 'admin_content_update', id: c.id, enabled: !c.enabled });
  log(c.enabled ? '已停用一条内容' : '已启用一条内容');
}
function removeContent(i) {
  send({ type: 'admin_content_remove', id: snapshot.contentList[i].id });
  log('内容已删除');
}
function makeShortcut() {
  send({ type: 'admin_make_shortcut' });
  log('正在生成桌面快捷方式…');
}

function toggleBattle() {
  if (!snapshot) return;
  const next = !snapshot.battleEnabled;
  send({ type: 'admin_battle', enabled: next });
  log(next ? '已开启对战模式' : '已关闭对战模式，进行中的比赛已结束');
}
function closeRoom(id) {
  send({ type: 'admin_close_room', roomId: id });
  log('已关闭房间：' + id);
}
function broadcast() {
  const text = $('bc-text').value.trim();
  if (!text) return;
  send({ type: 'admin_broadcast', text });
  $('bc-text').value = '';
  log('广播已发送：' + text);
}
function send(obj) { if (!ws || ws.readyState!==1)return false; ws.send(JSON.stringify(obj));return true; }
window.adminSend=send;

connect();
function exportClassReports() {
  if (!snapshot?.reports?.length) { log('还没有可导出的课堂成绩'); return; }
  const cell = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
  const rows = [['班级','姓名','学号','项目','速度(字/分)','正确率(%)','正确字符','时间'], ...snapshot.reports.map(r=>[r.className||'',r.name,r.studentId,r.title,r.cpm,r.acc,r.chars,new Date(r.at).toLocaleString('zh-CN')])];
  const data = String.fromCharCode(65279) + rows.map(row=>row.map(cell).join(',')).join(String.fromCharCode(13,10));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8;'})); a.download = 'TypeHero 打字英雄-课堂成绩.csv'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

