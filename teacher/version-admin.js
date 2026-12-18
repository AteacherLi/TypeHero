(() => {
  'use strict';
  const by=id=>document.getElementById(id);
  const auto=by('version-auto'),source=by('version-source'),mirror=by('version-mirror');
  let state,dirty=false,saving=false;
  function render(next){
    state=next;
    by('version-current').textContent='当前 v'+state.currentVersion;
    if(!dirty||saving){auto.checked=state.automatic;source.value=state.source;mirror.value=state.mirror;saving=false;dirty=false;}
    const working=['checking','downloading','verifying','installing'].includes(state.phase);
    by('version-check').disabled=working;
    by('version-save').disabled=state.phase==='installing';
    const ready=['available','ready','error'].includes(state.phase)&&state.updateAvailable;
    by('version-install').disabled=working||!ready||!state.canInstall;
    by('version-install').textContent=ready?'升级到 v'+state.latest.version:'升级到最新版';
    by('version-status').textContent=state.message;
    const progress=by('version-progress');progress.hidden=!['downloading','verifying'].includes(state.phase);progress.value=state.progress;
    const notes=by('version-notes');notes.textContent=state.latest?.notes||'';notes.hidden=!notes.textContent;
  }
  for(const el of [auto,source,mirror])el.addEventListener('input',()=>{dirty=true;});
  function send(message){
    if(window.adminSend?.(message))return true;
    saving=false;by('version-status').textContent='连接已断开，请稍后重试。';return false;
  }
  by('version-save').onclick=()=>{
    if(source.value==='mirror'&&!mirror.value.trim()){by('version-status').textContent='请填写镜像站地址。';mirror.focus();return;}
    saving=true;send({type:'admin_version_settings',settings:{automatic:auto.checked,source:source.value,mirror:mirror.value.trim()}});
  };
  by('version-check').onclick=()=>{if(send({type:'admin_version_check'}))by('version-check').disabled=true;};
  by('version-install').onclick=()=>{
    if(!state?.latest)return;
    if(!window.confirm('升级到 v'+state.latest.version+'？下载完成后会重启服务，正在进行的游戏会断开。'))return;
    if(send({type:'admin_version_install'}))by('version-install').disabled=true;
  };
  window.versionDesk={receive(message){
    if(message.type==='admin_data'&&message.versionUpdate){render(message.versionUpdate);return false;}
    if(message.type==='admin_version_state'){render(message.state);return true;}
    if(message.type==='admin_account_error'&&message.section==='version'){
      saving=false;if(state)render(state);by('version-status').textContent=message.msg;return true;
    }
    return false;
  }};
})();
