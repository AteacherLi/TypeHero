'use strict';
(() => {
  let games=[], editing=null, teacherSession=null, teacherTimer=0,pendingArcade=false,chunkAck=null;
  const $=id=>document.getElementById(id), send=(...args)=>window.adminSend?.(...args)??false;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function render(){
    const body=$('arcade-admin-body');if(!body)return;body.replaceChildren();
    for(const g of games){
      const tr=document.createElement('tr');
      tr.innerHTML='<td><img class="arcade-admin-cover" src="'+esc(g.coverUrl||'')+'" alt=""></td><td><b>'+esc(g.title)+'</b><small>作者：'+esc(g.authorDisplay||g.author)+'</small><small>'+(g.matchedId?'已匹配 · 分成 10%':'待绑定 · 待发 '+((g.pendingTenths||0)/10)+' 积分')+'</small></td><td>'+esc(g.entry)+'</td><td>'+g.price+' 积分 / '+g.minutes+' 分钟</td><td>'+(g.enabled?'已开放':'已关闭')+'</td><td><button class="btn ghost small" data-play>教师试玩</button> <button class="btn ghost small" data-edit>编辑</button> <button class="btn ghost small" data-disable>'+(g.enabled?'关闭':'开放')+'</button> '+(g.builtin?'':'<button class="btn ghost small" data-delete>删除</button>')+'</td>';
      tr.querySelector('[data-play]').onclick=()=>send({type:'arcade_start',gameId:g.id});
      tr.querySelector('[data-edit]').onclick=()=>edit(g);
      tr.querySelector('[data-disable]').onclick=()=>{pendingArcade=true;send({type:'admin_arcade_update',id:g.id,enabled:!g.enabled});};
      tr.querySelector('[data-delete]')?.addEventListener('click',()=>{if(confirm('删除这个网吧游戏？')){pendingArcade=true;send({type:'admin_arcade_delete',gameId:g.id});}});
      body.append(tr);
    }
  }
  window.refreshArcadeAuthors=rows=>{
    const select=$('arcade-author-user');if(!select)return;const chosen=select.value;select.replaceChildren();
    const empty=document.createElement('option');empty.value='';empty.textContent='按姓名自动匹配账号';select.append(empty);
    for(const row of rows||[]){const option=document.createElement('option');option.value=row.id;option.textContent=[row.className,row.name,row.studentNo||row.username].filter(Boolean).join(' · ');option.dataset.name=row.name;select.append(option);}
    if([...select.options].some(o=>o.value===chosen))select.value=chosen;
  };
  $('arcade-author-user')?.addEventListener('change',event=>{const option=event.target.selectedOptions[0];if(option?.dataset.name)$('arcade-author').value=option.dataset.name;});
  const folder=$('arcade-folder-input'),single=$('arcade-single'),entrySelect=$('arcade-entry');
  function entries(paths,selected){
    entrySelect.replaceChildren();
    for(const path of paths)entrySelect.append(new Option(path,path));
    if(!paths.length)entrySelect.append(new Option('请选择含 HTML 的文件夹',''));
    if(selected)entrySelect.value=selected;
  }
  function chosen(event){
    const input=event.target;
    (input===single?folder:single).value='';
      const paths=[...input.files].map(f=>{
        const raw=f.webkitRelativePath||f.name;
        return f.webkitRelativePath?raw.split('/').slice(1).join('/'):raw;
      }).filter(name=>/\.html?$/i.test(name)).sort((a,b)=>a.length-b.length);
    entries(paths,paths.find(p=>/(^|\/)index\.html?$/i.test(p)));
    if(!$('arcade-title').value&&input.files[0])$('arcade-title').value=(input.files[0].webkitRelativePath?.split('/')[0]||input.files[0].name).replace(/\.html?$/i,'');
  }
  folder.onchange=single.onchange=chosen;
  $('arcade-author').oninput=()=>{$('arcade-author-user').value='';};
  function load(){if(!pendingArcade)send({type:'admin_arcade_catalog'});}
  function clearEditor(){
    editing=null;single.value='';single.disabled=folder.disabled=false;entries([]);$('arcade-edit-id').value='';$('arcade-save-button').textContent='上传到网吧';$('arcade-cancel-edit').classList.add('hidden');
    for(const id of ['arcade-folder-input','arcade-cover-input'])$(id).value='';
    for(const id of ['arcade-title','arcade-author','arcade-description'])$(id).value='';
    $('arcade-author').readOnly=false;$('arcade-author-user').disabled=false;
    $('arcade-author-user').value='';$('arcade-entry').value='index.html';$('arcade-price').value='15';$('arcade-minutes').value='10';
  }
  function edit(g){
    editing=g;$('arcade-edit-id').value=g.id;$('arcade-title').value=g.title;$('arcade-author').value=g.builtin?'春蕾学校学生作品':g.author;$('arcade-author').readOnly=!!g.builtin;$('arcade-author-user').disabled=!!g.builtin;$('arcade-description').value=g.description||'';
    entries(g.entries||[g.entry],g.entry);single.disabled=folder.disabled=true;$('arcade-cover-input').value='';$('arcade-entry').value=g.entry;$('arcade-price').value=g.price;$('arcade-minutes').value=g.minutes;$('arcade-author-user').value=g.authorId||'';
    $('arcade-folder-input').value='';$('arcade-save-button').textContent='保存游戏信息';$('arcade-cancel-edit').classList.remove('hidden');
    $('arcade-upload-status').textContent='正在编辑「'+g.title+'」；游戏原文件保持不变。';
    $('arcade-upload-folder')?.scrollIntoView({block:'center',behavior:'smooth'});
  }
  function b64(bytes){let out='';for(let i=0;i<bytes.length;i+=0x8000)out+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(out);}
  async function saveEdit(){
    const coverFile=$('arcade-cover-input').files?.[0],cover=coverFile?{name:coverFile.name,data:b64(new Uint8Array(await coverFile.arrayBuffer()))}:undefined;
    const data={type:'admin_arcade_update',id:editing.id,title:$('arcade-title').value.trim(),author:editing.builtin?(editing.creatorName||editing.author):$('arcade-author').value.trim(),authorId:$('arcade-author-user').value||(editing.builtin?editing.authorId||'':''),description:$('arcade-description').value.trim(),entry:$('arcade-entry').value.trim(),price:Number($('arcade-price').value)||0,minutes:Number($('arcade-minutes').value)||10,enabled:editing.enabled};
    if(cover)data.cover=cover;
    if(send(data)){pendingArcade=true;$('arcade-upload-status').textContent='正在保存游戏设置…';}
  }
  async function upload(){
    const status=$('arcade-upload-status');
    if(pendingArcade)return;
    if(!$('arcade-title').value.trim()||!$('arcade-author').value.trim()){status.textContent='请填写游戏名称、作者姓名。';return;}
    if($('arcade-cover-input').files[0]?.size>2*1024*1024){status.textContent='封面不能超过 2 MB。';return;}
    for(const [id,min,max] of [['arcade-price',0,100000],['arcade-minutes',1,240]]){
      const field=$(id);
      if(!Number.isInteger(field.valueAsNumber)||field.valueAsNumber<min||field.valueAsNumber>max){status.textContent='请输入 '+min+' 到 '+max+' 的整数。';field.focus();return;}
    }
    if(editing){await saveEdit();return;}
    const input=single.files.length?single:folder,files=[...(input?.files||[])],entry=$('arcade-entry').value.trim();if(!files.length||!entry){status.textContent='请选择游戏文件夹并填写启动文件。';return;}
    if(files.length>2000){status.textContent='单个游戏文件数量不能超过 2000 个。';return;}
    const total=files.reduce((n,f)=>n+f.size,0);if(total>120*1024*1024){status.textContent='单个游戏不能超过 120 MB。';return;}
    if(files.some(f=>f.size>(/\.html?$/i.test(f.name)?100:15)*1024*1024)){
      const tooLarge=files.find(f=>f.size>(/\.html?$/i.test(f.name)?100:15)*1024*1024);
      status.textContent=/\.html?$/i.test(tooLarge.name)?'单个 HTML 文件不能超过 100 MB。':'单个游戏资源文件不能超过 15 MB。';return;
    }
    const coverFile=$('arcade-cover-input').files?.[0],uploadId=crypto.randomUUID();
    const rawPaths=files.map(f=>f.webkitRelativePath||f.name),top=rawPaths.length&&rawPaths.every(p=>p.includes('/'))?rawPaths[0].split('/')[0]+'/':'',strip=p=>top&&p.startsWith(top)?p.slice(top.length):p;
    const normalizedEntry=entry,metaFiles=files.map(f=>({path:strip(f.webkitRelativePath||f.name),size:f.size}));
    const coverPath=coverFile?.type==='image/jpeg'?'__cover.jpg':coverFile?.type==='image/webp'?'__cover.webp':'__cover.png';
    if(coverFile){if(coverFile.size>2*1024*1024){status.textContent='封面不能超过 2 MB。';return;}metaFiles.push({path:coverPath,size:coverFile.size});}
    const meta={uploadId,title:$('arcade-title').value.trim(),author:$('arcade-author').value.trim(),authorId:$('arcade-author-user').value||'',description:$('arcade-description').value.trim(),entry:normalizedEntry,price:Number($('arcade-price').value)||0,minutes:Number($('arcade-minutes').value)||10,files:metaFiles};
    window._arcadeUpload={uploadId,files,coverFile,coverPath,top,status};
    if(!send({type:'admin_arcade_upload_begin',...meta})){window._arcadeUpload=null;status.textContent='教师端连接已断开。';return;}pendingArcade=true;
    status.textContent='正在准备上传…';
  }
  async function continueUpload(message){
    const u=window._arcadeUpload;if(!u||message.uploadId!==u.uploadId)return;
    const sendFile=async(file,rel)=>{
      const bytes=new Uint8Array(await file.arrayBuffer()),chunkSize=48*1024;
      for(let offset=0;offset<bytes.length;offset+=chunkSize){
        const expected=offset+Math.min(chunkSize,bytes.length-offset);
        const acknowledged=new Promise((resolve,reject)=>{const timer=setTimeout(()=>{if(chunkAck?.timer===timer)chunkAck=null;reject(Error('等待服务器确认上传超时'));},10000);chunkAck={uploadId:u.uploadId,path:rel,nextOffset:expected,resolve,reject,timer};});
        const data={type:'admin_arcade_upload_chunk',uploadId:u.uploadId,path:rel,offset,data:b64(bytes.subarray(offset,expected))};
        if(!send(data)){clearTimeout(chunkAck?.timer);chunkAck=null;throw Error('上传连接中断');}
        u.status.textContent='上传 '+rel+' · '+Math.round(expected/Math.max(1,bytes.length)*100)+'%';
        await acknowledged;
      }
    };
    try{
      for(const file of u.files){const raw=file.webkitRelativePath||file.name,rel=u.top&&raw.startsWith(u.top)?raw.slice(u.top.length):raw;await sendFile(file,rel);}
      if(u.coverFile)await sendFile(u.coverFile,u.coverPath);
      if(!send({type:'admin_arcade_upload_finish',uploadId:u.uploadId}))throw Error('上传连接中断');
      u.status.textContent='正在整理游戏文件…';
    }catch(error){pendingArcade=false;u.status.textContent=error.message;window._arcadeUpload=null;}
  }
  function stopTeacherGame(notify=true){
    clearInterval(teacherTimer);const had=!!teacherSession;teacherSession=null;$('teacher-arcade-frame').src='about:blank';$('teacher-arcade-modal').classList.add('hidden');
    if(notify&&had)send({type:'arcade_stop'});
  }
  function startTeacherTimer(){
    const end=performance.now()+teacherSession.expires-teacherSession.serverNow;
    clearInterval(teacherTimer);teacherTimer=setInterval(()=>{
      if(!teacherSession)return;const left=Math.max(0,end-performance.now()),seconds=Math.ceil(left/1000);
      $('teacher-arcade-countdown').textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
      if(!left)stopTeacherGame();
    },250);
  }
  function receive(m){
    if(m.type==='admin_arcade_upload_chunk_ok'){const p=chunkAck;if(p&&p.uploadId===m.uploadId&&p.path===m.path&&p.nextOffset===m.nextOffset){clearTimeout(p.timer);chunkAck=null;p.resolve(true);}return true;}
    if(m.type==='admin_arcade_list'){games=m.games||[];render();return true;}
    if(m.type==='admin_arcade_saved'){
      if(window._arcadeUpload||editing?.id===m.id)clearEditor();
      pendingArcade=false;window._arcadeUpload=null;
      $('arcade-upload-status').textContent=m.deleted?'作品已删除。':'游戏设置已保存。';
      return true;
    }
    if(m.type==='admin_arcade_upload_ready'){continueUpload(m);return true;}
    if(m.type==='arcade_session_started'||m.type==='arcade_session_updated'){
      teacherSession={...m.session,serverNow:m.serverNow};$('teacher-arcade-frame').src=m.session.start;$('teacher-arcade-title').textContent=games.find(g=>g.id===m.session.gameId)?.title||'教师免费试玩';$('teacher-arcade-countdown').textContent='';$('teacher-arcade-modal').classList.remove('hidden');startTeacherTimer();return true;
    }
    if(m.type==='arcade_session_expired'||m.type==='arcade_session_stopped'){stopTeacherGame(false);return true;}
    if(m.type==='admin_account_error'&&m.section==='arcade'){
      pendingArcade=false;
      if(chunkAck){clearTimeout(chunkAck.timer);chunkAck.reject(Error(m.msg));chunkAck=null;}
      const status=$('arcade-upload-status');if(status)status.textContent=m.msg;window._arcadeUpload=null;return true;
    }
    return false;
  }
  window.arcadeDeskOffline=()=>{
    stopTeacherGame(false);pendingArcade=false;window._arcadeUpload=null;
    if(chunkAck){clearTimeout(chunkAck.timer);chunkAck.reject(Error('连接中断，请重新上传'));chunkAck=null;}
    if(pointsAdjustPending){pointsAdjustPending=false;$('points-apply').disabled=false;$('points-adjust-status').textContent='未收到回复，请先确认积分再重试。';}
  };
  window.loadArcadeGames=load;window.uploadArcadeGame=upload;window.cancelArcadeEdit=clearEditor;window.stopTeacherArcade=stopTeacherGame;window.arcadeAdminReceive=receive;

})();

