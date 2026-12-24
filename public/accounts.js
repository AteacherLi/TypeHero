'use strict';
let studentAccount=null,cloudSave=null,accountsRequired=false,accountPendingAction=null,guestMode=false,guestPending=false,forcePasswordChange=false,pendingInitialPassword='';
const SESSION_KEY='typing-arena.student-session.v3', GUEST_KEY='typing-arena.guest.v1';
let guestTimer=0, welcomedSocket=null, guestSentSocket=null;
let deviceId='';
function newAccountDeviceId(){
  if(crypto.randomUUID)return crypto.randomUUID().toLowerCase();
  const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const hex=[...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');
  return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
}
function accountDeviceId(){
  if(deviceId)return deviceId;
  try{
    const key='typing-arena.device-id.v1';let value=localStorage.getItem(key);
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value||'')){
      value=newAccountDeviceId();localStorage.setItem(key,value);
    }
    deviceId=value.toLowerCase();
  }catch{
    deviceId=newAccountDeviceId();
  }
  return deviceId;
}
function rememberGuest(value){try{if(value)sessionStorage.setItem(GUEST_KEY,'1');else sessionStorage.removeItem(GUEST_KEY);}catch{}}
function setGuestPending(value){
  clearTimeout(guestTimer);guestPending=value;
  if(value)guestTimer=setTimeout(()=>{guestPending=false;guestSentSocket=null;rememberGuest(false);updateAccountChip();toast('游客连接超时，可以再试一次。');},7000);
  else guestSentSocket=null;
  updateAccountChip();
}
function sendGuestRequest(){
  if(!guestPending||ws?.readyState!==1||welcomedSocket!==ws||guestSentSocket===ws)return;
  if(send({type:'account_guest'}))guestSentSocket=ws;
}
function accountDisconnected(socket){
  if(welcomedSocket===socket)welcomedSocket=null;
  if(guestSentSocket===socket)guestSentSocket=null;
  if(guestMode){guestMode=false;setGuestPending(true);}
}

function accountWelcome(message){
  welcomedSocket=ws;
  accountsRequired=!!message.accountRequired;
  renderLoginClasses(message.classes||[],message.classYears);
  $('student-login-submit').disabled=false;
  const resumeGuest=guestMode||guestPending;
  studentAccount=null;cloudSave=null;
  if(accountsRequired){records=[];updateHomeProgress();}
  let token,guestPreference;try{token=sessionStorage.getItem(SESSION_KEY);guestPreference=sessionStorage.getItem(GUEST_KEY);}catch{}
  if(resumeGuest||(guestPreference&&!token)){guestMode=false;if(!guestPending)setGuestPending(true);sendGuestRequest();return;}
  if(token)send({type:'account_resume',token,deviceId:accountDeviceId()});else updateAccountChip();
}
function requireStudent(action,always=false){
  if(studentAccount?.mustChange){accountPendingAction=action;openPasswordChange(true);return false;}
  if(studentAccount){action?.();return true;}
  if(guestMode){action?.();return true;}
  accountPendingAction=action;openStudentLogin();return false;
}
function openStudentLogin(){
  if(studentAccount){openDialog('student-account-panel');$('account-user-label').textContent=[studentAccount.className,studentAccount.name,studentAccount.studentNo||studentAccount.username].filter(Boolean).join(' · ');return;}
  if(ws?.readyState===1)send({type:'account_classes'});
  $('student-login-error').textContent='';openDialog('student-login-modal');
}
function renderLoginClasses(classes,years={}){
  const select=$('student-class'),chosen=select.value;
  select.replaceChildren(new Option('选择所在班级',''));
  for(const grade of [1,2,3,4,5,6,0]){
    const names=classes.filter(name=>(Object.hasOwn(years,name)?years[name]:0)===grade);
    if(!names.length)continue;
    const group=document.createElement('optgroup');
    group.label=grade?'一二三四五六'[grade-1]+'年级':'其他班级';
    for(const name of names)group.append(new Option(name,name));
    select.append(group);
  }
  select.value=classes.includes(chosen)?chosen:'';
}
function enterGuestMode(){
  if(guestMode||guestPending)return;
  setGuestPending(true);sendGuestRequest();
}
function submitStudentLogin(event){event.preventDefault();if(guestPending)return;const username=$('student-username').value.trim(),password=$('student-password').value;if(!username||!password){$('student-login-error').textContent='请输入学号和密码';return;}if(ws?.readyState!==1){$('student-login-error').textContent='正在连接课堂服务器，请稍后再试';return;}pendingInitialPassword=password;$('student-login-submit').disabled=true;send({type:'account_login',className:$('student-class').value,username,password,deviceId:accountDeviceId()});}
function announcePoints(previous,save){
  if(!studentAccount||!previous||guestMode)return;
  const delta=save.points?.earned-previous.points?.earned;
  if(delta>0){
    toast((save.pointLedger?.[0]?.eventId?.startsWith('royalty:')?'游戏分成 +':'✦ 积分 +')+delta);
    window.playTone?.('coin');
  }
}
function applyCloudSave(save){
  if(!save)return;announcePoints(cloudSave,save);cloudSave={...save,clientReceivedAt:Date.now()};records=save.records||[];window.refreshArcadeWallet?.();updateHomeProgress();window.paintPrizes?.();
  if(!$('screen-records').classList.contains('hidden'))renderRecords();
  window.renderStudentProgress?.(save);window.renderFarm?.();window.refreshCoinExchangeButtons?.();
  $('account-save-label').textContent='存档已同步 · '+new Date(save.updated).toLocaleTimeString('zh-CN');
  $('account-save-label').textContent+=' · 已完成 '+Object.keys(save.lessons||{}).filter(i=>typeof lessonAllowed!=='function'||lessonAllowed(+i)).length+' / '+((window.LearningContent?.allowedGrades?.().length??6)+2)+' 课';
  if(studentAccount?.mustChange)$('account-save-label').textContent+=' · 首次登录必须修改密码';
}
function handleAccountMessage(message){
  if(message.type==='account_classes'){renderLoginClasses(message.classes,message.classYears);return true;}
  if(message.type==='account_progress'){applyCloudSave(message.progress);window.refreshArcadeWallet?.();return true;}
  if(message.type==='admin_rewarded'){toast('已向 '+message.count+' 位同学发放比赛积分。');return true;}
  if(message.type==='guest_ok'){
    if(race)quitRace();practice?.dispose?.();practice=null;window.stopArcade?.();window.resetFarmSession?.();studentAccount=null;guestMode=true;setGuestPending(false);rememberGuest(true);try{sessionStorage.removeItem(SESSION_KEY);}catch{}
    myName=message.name;$('my-name').textContent=myName;$('profile-initial').textContent='游';$('student-password').value='';$('student-login-submit').disabled=false;closeDialog('student-login-modal');applyCloudSave(message.save);updateAccountChip();
    const action=accountPendingAction;accountPendingAction=null;if(action)action();else showScreen('home');toast('已进入游客模式',1400);return true;
  }
  if(message.type==='account_ok'){
    const completingPasswordChange=!$('password-change-modal').classList.contains('hidden');
    if(race)quitRace();practice?.dispose?.();practice=null;window.stopArcade?.();window.resetFarmSession?.();guestMode=false;setGuestPending(false);rememberGuest(false);
    cloudSave=null;studentAccount=message.user;accountsRequired=true;if(message.token)try{sessionStorage.setItem(SESSION_KEY,message.token);}catch{}
    myName=studentAccount.name;$('my-name').textContent=myName;$('profile-initial').textContent=myName[0]||'同';
    $('student-password').value='';$('student-login-submit').disabled=false;applyCloudSave(message.save);updateAccountChip();
    closeDialog('student-login-modal');
    if(studentAccount.mustChange){
      openPasswordChange(true);
      toast('首次登录请先修改初始密码');
      return true;
    }
    if(completingPasswordChange)closeDialog('password-change-modal');
    pendingInitialPassword='';forcePasswordChange=false;
    const action=accountPendingAction;accountPendingAction=null;if(action)action();else showScreen('home');
    toast(completingPasswordChange?'密码已更新，登录成功':'已登录 '+myName+'，个人存档已载入。');return true;
  }
  if(message.type==='account_data'){applyCloudSave(message.save);window.renderStudentProgress?.(message.save);window.refreshCoinExchangeButtons?.();window.coinExchangeRefresh?.();if(message.exchangeSource)window.coinExchangeSucceeded?.();return true;}
  if(message.type==='accounts_ready'){accountsRequired=message.count>0;renderLoginClasses(message.classes||[],message.classYears);updateAccountChip();return true;}
  if(message.type==='account_required'){accountsRequired=true;openStudentLogin();return true;}
  if(message.type==='account_out'){
    window.ArcadeNet?.stop?.();
    if(race)quitRace();practice?.dispose?.();practice=null;window.stopArcade?.();window.resetFarmSession?.();studentAccount=null;guestMode=false;setGuestPending(false);rememberGuest(false);cloudSave=null;records=[];accountPendingAction=null;forcePasswordChange=false;pendingInitialPassword='';
    try{sessionStorage.removeItem(SESSION_KEY);}catch{}
    $('student-account-panel').classList.add('hidden');$('password-change-modal').classList.add('hidden');forcePasswordChange=false;pendingInitialPassword='';showScreen('home');myName='游客';$('my-name').textContent=myName;$('profile-initial').textContent='游';updateHomeProgress();updateAccountChip();if(message.msg)toast(message.msg);return true;
  }
  if(message.type==='guest_error'){setGuestPending(false);rememberGuest(false);$('student-login-error').textContent=message.msg;toast(message.msg);return true;}
  if(message.type==='account_password_required'){if(studentAccount&&!forcePasswordChange)openPasswordChange(true);return true;}
  if(message.type==='account_error'){
    window.coinExchangeRejected?.(message.msg);
    $('student-login-submit').disabled=false;$('student-login-error').textContent=message.msg;$('password-change-error').textContent=message.msg;
    if(!guestPending&&!studentAccount){try{sessionStorage.removeItem(SESSION_KEY);}catch{}if(message.msg.includes('过期')){$('student-login-error').textContent='';openStudentLogin();$('student-login-error').textContent=message.msg;}}toast(message.msg);return true;
  }
  if(message.type==='farm_update'){
    if(message.save)applyCloudSave(message.save);
    if(message.task)window.startFarmTask?.(message.task);
    if(message.amount)toast('带回 '+message.amount+' 株作物，已放进自己的仓库。');
    if(message.harvested)toast('收获成功！作物已入仓，可以去农贸市场出售。');
    if(message.sold)toast('出售成功，金币已到账。');
    if(message.banked)toast('银行交易已完成。');
    if(message.exchangeSource)window.coinExchangeSucceeded?.();
    return true;
  }
  return false;
}
function updateAccountChip(){
  window.updateDesktop?.();
  $('student-account-button').textContent=studentAccount?'我的账号':'学生登录';
  $('cloud-state').textContent=studentAccount?'已登录':guestMode?'游客模式':'';
  const guestButtons=[$('guest-entry-button'),$('student-login-guest')].filter(Boolean);
  for(const button of guestButtons){button.disabled=guestPending;button.textContent=guestPending?'正在进入…':'游客体验';}
  $('guest-entry-button').classList.toggle('hidden',!!studentAccount||guestMode);
  $('guest-exit-button').classList.toggle('hidden',!guestMode);
  $('farm-world-note').textContent=guestMode?'游客体验 · 本次农场进度在退出或断线后清空':'点击地块播种或照料 · 作物随账号保存';
}
function logoutStudent(){if(send({type:'account_logout'}))rememberGuest(false);}
function openPasswordChange(force=false){
  forcePasswordChange=!!force;
  if(!force)closeDialog('student-account-panel');
  $('new-student-password').value='';$('confirm-student-password').value='';
  $('password-change-error').textContent='';
  $('password-change-title').textContent=force?'首次登录，请先修改密码':'修改密码';
  $('password-change-hint').textContent=force?'这是统一初始密码，必须设置新密码后才能开始游戏。':'新密码至少 6 位，修改后会自动登录。';
  $('password-change-cancel').hidden=force;$('password-change-cancel').classList.toggle('hidden',force);
  $('password-change-logout').hidden=!force;$('password-change-logout').classList.toggle('hidden',!force);
  const old=$('old-student-password');
  old.value=force?(pendingInitialPassword||'chunlei'):'';
  old.readOnly=force;
  openDialog('password-change-modal');
  if(force)$('new-student-password').focus();
}
function submitPasswordChange(event){
  event.preventDefault();
  const oldPassword=$('old-student-password').value||(forcePasswordChange?'chunlei':'');
  const newPassword=$('new-student-password').value;
  if(newPassword!==$('confirm-student-password').value){$('password-change-error').textContent='两次输入的新密码不一致';$('confirm-student-password').focus();return;}
  if(newPassword.length<6){$('password-change-error').textContent='新密码至少 6 位';return;}
  send({type:'account_password',oldPassword,newPassword});
  $('old-student-password').value='';$('confirm-student-password').value='';$('new-student-password').value='';
}
function refreshCloudSave(){if(studentAccount||guestMode)send({type:'account_save'});}
window.currentStudentAccount=()=>studentAccount;window.currentStudentSave=()=>cloudSave;window.isGuestSession=()=>guestMode;
if(window.lastWelcome)accountWelcome(window.lastWelcome);else updateAccountChip();
