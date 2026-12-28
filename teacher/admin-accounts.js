let teacherAccounts=[],issuedCredentials=[],classPreviewRows=null,importBusy=false;
let accountPage=1,accountFilterKey='',pendingResetId=null,pointsAdjustPending=false;
function makeTeacherRequestId(prefix='teacher'){
  const uuid=globalThis.crypto?.randomUUID?.();
  if(uuid)return prefix+'-'+uuid;
  return prefix+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
}
const deletePending=new Set();
function renderPointsAdjustUsers(){
  const select=$('points-adjust-user');if(!select)return;
  const chosen=select.value;select.replaceChildren();
  select.append(new Option('请选择学生',''));
  for(const row of teacherAccounts){const o=document.createElement('option');o.value=row.id;o.textContent=[row.className,row.name,row.studentNo||row.username].filter(Boolean).join(' · ');select.append(o);}
  if([...select.options].some(o=>o.value===chosen))select.value=chosen;
}
function adjustStudentPoints(){
  const amount=Number($('points-adjust-amount').value),userId=$('points-adjust-user').value,reason=$('points-adjust-reason').value.trim()||'教师积分调整';
  if(!Number.isSafeInteger(amount)||amount===0||!userId){$('points-adjust-status').textContent='请填写有效的积分变动。';return;}
  if(pointsAdjustPending)return;
  const student=$('points-adjust-user').selectedOptions[0].textContent;
  if(!confirm('确认给 '+student+(amount<0?' 扣除 ':' 增加 ')+Math.abs(amount)+' 积分？'))return;
  if(window.adminSend?.({type:'admin_points_adjust',userId,amount,reason,eventId:makeTeacherRequestId('teacher-adjust')})){pointsAdjustPending=true;$('points-apply').disabled=true;$('points-adjust-status').textContent='正在提交…';}
}
function renderCredentials(){
  $('credential-output').textContent=issuedCredentials.length?['班级\t姓名\t学号\t初始密码',...issuedCredentials.map(row=>[row.className||'未分班账号',row.name,row.studentNo||row.username,row.password].join('\t'))].join('\n'):'没有新增账号。已有账号的密码和存档保留；需要新密码时请使用重置密码。';
}
function setImportBusy(value){importBusy=value;$('account-provision-button').disabled=value||!classPreviewRows;}
function accountAdminMessage(message){
  if(message.type==='admin_accounts'){window.loadArcadeGames?.();teacherAccounts=message.accounts;window.classroomAdminAccounts=teacherAccounts;window.refreshArcadeAuthors?.(teacherAccounts);renderPointsAdjustUsers();if(window.adminSnapshotData)window.adminSnapshotData.accounts=teacherAccounts;window.updateClassroomAdmin?.({...window.adminSnapshotData,accounts:teacherAccounts});window.yearEditor?.filter();return true;}
  if(message.type==='admin_account_deleted'){
    const id=message.userId||message.user?.id;deletePending.delete(id);teacherAccounts=teacherAccounts.filter(row=>row.id!==id);issuedCredentials=issuedCredentials.filter(row=>row.id!==id);window.classroomAdminAccounts=teacherAccounts;
    renderStudentAccounts();renderCredentials();renderPointsAdjustUsers();$('account-status').textContent='已永久删除学生账号「'+(message.deleted?.name||'')+'」及其个人存档。';return true;
  }
  if(message.type==='admin_account_error'&&message.section==='accounts'){
    deletePending.delete(message.userId);renderStudentAccounts();$('account-status').textContent=message.msg||'删除账号失败。';return true;
  }
  if(message.type==='admin_class_deleted'){
    const ids=new Set(message.deletedAccountIds||[]);for(const id of ids)deletePending.delete(id);
    teacherAccounts=teacherAccounts.filter(row=>!ids.has(row.id));issuedCredentials=issuedCredentials.filter(row=>!ids.has(row.id));window.classroomAdminAccounts=teacherAccounts;
    window.yearEditor?.classDeleted(message);renderStudentAccounts();renderCredentials();renderPointsAdjustUsers();return true;
  }
  if(message.type==='admin_account_renamed'){
    const {user}=message;
    for(const row of [...teacherAccounts,...issuedCredentials])if(row.id===user.id)row.name=user.name;
    renderStudentAccounts();
    if(issuedCredentials.length)renderCredentials();
    $('account-status').textContent='姓名已修改为「'+user.name+'」。';
    return true;
  }
  if(message.type==='admin_points_adjusted'){$('points-adjust-amount').value='';pointsAdjustPending=false;$('points-apply').disabled=false;$('points-adjust-status').textContent='已调整 '+(message.amount>0?'+':'')+message.amount+' 积分；当前余额 '+(message.save?.points?.balance??'—')+'。负数为欠分，之后获得的积分先还欠分。';return true;}
  if(message.type==='admin_credentials'){
    const created=message.created||[];
    if(created.length===1 && (created[0].id===pendingResetId || created[0].mustChange===true)){
      const row=created[0];
      pendingResetId=null;
      issuedCredentials=[row];
      renderCredentials();
      $('credential-panel').classList.remove('hidden');
      const account=teacherAccounts.find(a=>a.id===row.id);
      if(account)account.mustChange=true;
      renderStudentAccounts();
      $('account-status').textContent=row.name+' 的密码已重置为 chunlei，首次登录须修改。旧密码已失效，请将本次结果保存好。';
      return true;
    }
    const names=new Set(created.map(row=>row.username));
    issuedCredentials=[...issuedCredentials.filter(row=>!names.has(row.username)),...created];
    renderCredentials();
    $('credential-panel').classList.remove('hidden');setImportBusy(false);$('account-status').textContent='本次新增 '+(message.created?.length||0)+' 个账号，保留已有 '+(message.existing?.length||0)+' 个。清单累计 '+issuedCredentials.length+' 项，请导出保存。';return true;
  }
  if(message.type==='admin_account_error'&&message.section==='points'){pointsAdjustPending=false;$('points-apply').disabled=false;$('points-adjust-status').textContent=message.msg;return true;}
  if(message.type==='admin_account_error'&&message.section==='class')return false;
  if(message.type==='admin_account_error'){pendingResetId=null;$('account-status').textContent=message.msg;setImportBusy(false);return true;}return false;
}
function loadStudentAccounts(){send({type:'admin_accounts_list'});}
function invalidateClassPreview(){classPreviewRows=null;$('class-preview-panel').classList.add('hidden');$('class-preview-count').textContent='';$('account-provision-button').disabled=true;}
async function readClassImport(input){if(!input.files[0])return;try{const file=input.files[0];if(file.size>1024*1024)throw Error('名单文件请小于 1 MB');const bytes=await file.arrayBuffer();let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{text=new TextDecoder('gb18030').decode(bytes);}$('class-import-text').value=text;invalidateClassPreview();previewClassImport();}catch(e){$('account-status').textContent=e.message;}input.value='';}
function previewClassImport(){try{const rows=StudentImport.parse($('class-import-text').value);classPreviewRows=rows;const known=new Set(teacherAccounts.map(a=>a.className+'|'+a.studentNo));$('class-preview-body').innerHTML=rows.slice(0,100).map(r=>'<tr><td>'+esc(r.className)+'</td><td>'+esc(r.name)+'</td><td>'+esc(r.studentNo)+'</td><td>'+(known.has(r.className+'|'+r.studentNo)?'保留账号与存档':'初始密码 chunlei（首次登录须修改）')+'</td></tr>').join('');$('class-preview-panel').classList.remove('hidden');$('class-preview-count').textContent=new Set(rows.map(r=>r.className)).size+' 个班级 / '+rows.length+' 位同学（预览前 100 行）';$('account-status').textContent='名单检查通过。请核对班级、姓名和学号，再生成账号。';setImportBusy(false);}catch(e){invalidateClassPreview();$('account-status').textContent=e.message;}}
function importClassAccounts(){if(!classPreviewRows||importBusy)return;if(ws?.readyState!==1){$('account-status').textContent='教师机正在重连，请稍后重试';return;}setImportBusy(true);$('account-status').textContent='正在为每位同学设置初始密码 chunlei…';send({type:'admin_accounts_import',rows:classPreviewRows});}
function renderStudentAccounts(){
  $('account-count').textContent=teacherAccounts.length;const query=$('account-search').value.trim().toLowerCase(),className=$('account-class-filter').value,year=$('account-year-filter').value,list=teacherAccounts.filter(a=>(!year||window.yearEditor.year(a.className)===Number(year))&&(!className||a.className===className)&&(a.className+' '+a.studentNo+' '+a.username+' '+a.name).toLowerCase().includes(query));
  const key=JSON.stringify([query,className,year]),pages=Math.max(1,Math.ceil(list.length/100));
  if(key!==accountFilterKey){accountFilterKey=key;accountPage=1;}
  accountPage=Math.min(accountPage,pages);
  const start=(accountPage-1)*100;
  $('student-account-body').innerHTML=list.slice(start,start+100).map(a=>'<tr><td>'+esc(a.className||'未分班账号')+'</td><td>'+esc(a.name)+'</td><td>'+esc(a.studentNo||a.username)+'</td><td>'+(a.mustChange?'初始密码':'已修改密码')+'</td><td><button class="btn ghost small" data-rename-user="'+esc(a.id)+'">改名</button> <button class="btn ghost small" data-reset-user="'+esc(a.id)+'">重置密码</button> <button class="btn ghost small" data-points-user="'+esc(a.id)+'">扣分 / 补分</button> <button class="btn ghost small danger-account-button" data-delete-user="'+esc(a.id)+'" '+(deletePending.has(a.id)?'disabled':'')+'>删除账号</button></td></tr>').join('');
  const note=$('account-list-note');
  note.textContent='共 '+list.length+' 个匹配账号，第 '+accountPage+' / '+pages+' 页 ';
  if(pages>1)for(const [label,step] of [['上一页',-1],['下一页',1]]){
    const button=document.createElement('button');
    button.type='button';button.className='btn ghost small';button.textContent=label;
    button.disabled=accountPage+step<1||accountPage+step>pages;
    button.onclick=()=>{accountPage+=step;renderStudentAccounts();};
    note.append(button);
  }
}
function downloadAccountCSV(rows,filename){const cell=value=>'"'+String(value||'').replace(/"/g,'""')+'"';const blob=new Blob([String.fromCharCode(65279)+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
function downloadClassTemplate(){downloadAccountCSV([['班级','姓名','学号'],['三年级1班','张三','001'],['三年级1班','李四','002'],['三年级2班','王五','001']],'班级名单导入模板.csv');}
function exportIssuedCredentials(){if(issuedCredentials.length)downloadAccountCSV([['班级','姓名','学号','初始密码','备用账号'],...issuedCredentials.map(row=>[row.className||'未分班账号',row.name,row.studentNo||row.username,row.password,row.username])],'班级账号密码-'+new Date().toISOString().slice(0,10)+'.csv');}
$('student-account-body').addEventListener('click',event=>{
  const action=event.target.closest('[data-rename-user],[data-reset-user],[data-points-user],[data-delete-user]')?.dataset;
  if(!action)return;
  if(action.pointsUser){
    $('points-adjust-user').value=action.pointsUser;$('points-adjust-amount').value='';
    $('points-adjust-status').textContent='';$('points-adjust-reason').value='';
    $('points-adjust-panel').scrollIntoView({block:'center'});$('points-adjust-amount').focus();return;
  }
  const userId=action.renameUser||action.resetUser||action.deleteUser,a=teacherAccounts.find(row=>row.id===userId);
  if(!a)return;
  const label=[a.className||'未分班账号',a.studentNo||a.username,a.name].join(' / ');
  const status=$('account-status');
  let name;
  if(action.renameUser){
    name=window.prompt('修改姓名：'+label,a.name)?.trim();
    if(name===undefined||name===a.name)return;
    if(!name||name.length>30||/[\x00-\x1f]/.test(name)){status.textContent='请输入 1–30 字的有效姓名。';return;}
    if(!window.confirm('确认将「'+label+'」的姓名改为「'+name+'」？'))return;
  }else if(action.resetUser){if(!window.confirm('确认重置「'+label+'」的密码？旧密码将失效，学生需重新登录。清单将只保留本次新密码，请先保存原清单。'))return;}
  else if(!window.confirm('永久删除「'+label+'」的学生账号？该学生的积分、成绩、兑换记录、农场和个人存档都会删除，无法恢复。若账号绑定了网吧作品作者身份，需先转移作者绑定。'))return;
  if(ws?.readyState!==1){status.textContent='教师机正在重连，请稍后重试';return;}
  if(action.renameUser){
    status.textContent='正在修改姓名…';
    send({type:'admin_account_rename',userId,name});
  }else if(action.resetUser){
    pendingResetId=userId;
    status.textContent='正在重置密码…';
    send({type:'admin_account_reset',userId});
  }else{
    deletePending.add(userId);renderStudentAccounts();status.textContent='正在永久删除学生账号…';
    if(!send({type:'admin_account_delete',userId})){deletePending.delete(userId);renderStudentAccounts();status.textContent='教师机正在重连，请稍后重试';}
  }
});
