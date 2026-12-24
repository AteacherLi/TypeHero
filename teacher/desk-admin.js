(() => {
  const by=id=>document.getElementById(id);
  const nav=document.querySelector('.teachers-nav nav');
  const buttons=[...nav.querySelectorAll('button[data-section]')];
  const field=by('tool-search'), results=by('found-tools');
  const targets=[
    ['overview','房间管理','rooms-panel','房主 解散 对战'],
    ['overview','课堂通知','broadcast-panel','公告 广播 消息'],
    ['overview','学校、作者和校徽','branding','署名 首页 学校名称 logo'],
    ['overview','学生快捷方式','shortcut-panel','桌面 链接'],
    ['overview','版本更新','version-panel','自动更新 升级 GitHub 镜像 版本管理'],
    ['overview','联机对战开关','battle-state','开放 关闭 禁止'],
    ['students','班级账号与个人存档','students-panel','学生 发号 名单 导入 密码 账号重置 学号'],
    ['devices','学生在线设备','online-devices-panel','在线设备 踢下线 账号冲突 另一台电脑 设备'],
    ['students','年级与班级','year-panel','分配 年级 分班 升级 批量升年级 删除班级'],
    ['students','用户数据与迁移','data-location','数据 迁移 备份 路径'],
    ['students','其他电脑访问教师工作台','teacher-lan-access','局域网 远程 另一台电脑 LAN 教师地址 13210'],
    ['students','查找学生','account-search','姓名 学号 班级 筛选'],
    ['students','课堂练习成绩','grades-panel','记录 成绩单 导出'],
    ['students','比赛名次与积分发放','competition-panel','比赛 奖励 排名 发积分'],
    ['overview','创建杯赛','cup-desk','公屏 开赛 奖励'],
    ['arcade','熊猫网吧游戏库','page-arcade','上传 游戏文件夹 封面 启动文件 网吧'],
    ['games','班级词库','classroom-control-panel','年级 课文'],
    ['games','开放玩法','classroom-control-panel','游戏开关 跑酷 农场 赛车 推塔 词语训练'],
    ['games','积分奖励','reward-rules','游戏积分 规则'],
    ['games','农场规则','farm-rules','作物 农场'],
    ['games','推塔关卡与教学词句','lesson-editor','防御塔 关卡名称 敌人强度 出兵间隔 中文 英文 汉字 英语'],
    ['content','学生兑换申请','orders-panel','订单 待处理 审核 退回积分'],
    ['content','分年级设置奖品','goods-panel','积分兑换商品 商店 库存 上下架 奖品'],
    ['content','打字内容库','words-panel','教学词句 题目 语文 英语 词库'],
    ['students','教师积分调整','points-adjust-panel','扣分 欠分 补分 积分']
  ];
  for(const input of document.querySelectorAll('.config-grid input[id],.config-grid select[id]')){
    const title=input.closest('label')?.firstChild?.textContent?.trim();if(!title)continue;
    targets.push(['games',title,input.id,input.closest('details')?.querySelector('summary')?.textContent || '开放玩法']);
  }
  function close(){results.hidden=true;results.replaceChildren()}
  function select(section){
    close();
    for(const [i,b] of buttons.entries()){
      const active=b.dataset.section===section;
      b.setAttribute('aria-pressed',String(active));
      by('page-'+b.dataset.section).hidden=!active;
      if(active)nav.style.setProperty('--page',i);
    }
    window.scrollTo(0,0);
  }
  for(const b of buttons)b.onclick=()=>{field.value='';select(b.dataset.section)};
  select('overview');
  function visit([section,,id]){
    field.value='';select(section);
    const el=by(id);
    for(let parent=el;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
    if(!el.matches('input,select,button,textarea,summary'))el.tabIndex=-1;
    el.focus({preventScroll:true});
    el.scrollIntoView({block:'center'});
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)el.animate([{boxShadow:'0 0 0 4px #ffd44d'},{boxShadow:'0 0 0 0 transparent'}],{duration:1200});
  }
  let composing=false;
  function search(){
    close();
    const q=field.value.trim().toLowerCase();if(!q||composing)return;
    const words=q.split(/\s+/);
    const found=targets.filter(([,label,,keys])=>words.every(w=>(label+' '+keys).toLowerCase().includes(w)));
    found.sort((a,b)=>Number(b[1].includes(q))-Number(a[1].includes(q)));
    for(const target of found){
      const item=document.createElement('button');
      item.textContent=target[1];
      const group=document.createElement('small');group.textContent=by('tab-'+target[0]).firstChild.textContent;
      item.append(group);item.onclick=()=>visit(target);results.append(item);
    }
    if(!found.length)results.textContent='没找到相关功能，换个词试试。';
    results.hidden=false;
  }
  field.oncompositionstart=()=>{composing=true;close()};
  field.oncompositionend=()=>{composing=false;search()};
  field.oninput=field.onfocus=search;
  const bar=field.closest('.desk-search');
  bar.onkeydown=e=>{
    if(composing||e.isComposing||e.keyCode===229)return;
    const rows=[...results.querySelectorAll('button')],i=rows.indexOf(e.target);
    if(e.key==='Escape'){e.preventDefault();field.value='';field.focus();close()}
    if(e.key==='Enter'&&e.target===field){e.preventDefault();rows[0]?.click()}
    if(rows.length&&['ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault();
      if(i===0&&e.key==='ArrowUp')field.focus();
      else rows[e.key==='ArrowDown'?(i+1)%rows.length:i<0?rows.length-1:i-1].focus();
    }
  };
  bar.onfocusout=e=>{if(!bar.contains(e.relatedTarget))close()};
  document.addEventListener('pointerdown',e=>{if(!bar.contains(e.target))close()});
  const groups={
    identity:['署名和校徽','identity-panel','publish-status'],
    games:['游戏设置','classroom-control-panel','classroom-config-status'],
    chapters:['推塔关卡','lesson-editor','chapter-status'],
    years:['班级分配','year-panel','year-status'],
    shop:['兑换商品','goods-panel','goods-status']
  };
  const drafts=new Set(),saved=[],rev={};
  let pendingTimer;
  let pending=null,handled=null;
  const status=k=>by(groups[k][2]);
  function update(){
    by('changes').textContent=drafts.size?'未保存：'+[...drafts].map(k=>groups[k][0]).join('、'):'';
    by('last-edit').textContent=saved.length?'最近保存：'+saved[0]:'';
    by('last-edit').title=saved.join('\n');
    for(const b of buttons){
      b.classList.toggle('changed',[...drafts].some(k=>by('page-'+b.dataset.section).contains(by(groups[k][1]))));
    }
  }
  function mark(key){
    drafts.add(key);rev[key]=(rev[key]||0)+1;
    status(key).textContent='尚未保存';update();
  }
  for(const [key,[,id]] of Object.entries(groups))by(id).addEventListener('input',()=>mark(key));
  function publish(key,config){
    if(pending){status(key).textContent='请等上一项保存完再试。';return}
    if(!window.adminSend({type:'admin_classroom_update',...(key==='shop'?{shelves:config}:{config}),section:key})){
      status(key).textContent='连接已断开，修改尚未发送。';return;
    }
    status(key).textContent='正在保存…';pending={key,revision:rev[key]};
    clearTimeout(pendingTimer);pendingTimer=setTimeout(()=>{
      if(pending?.key!==key)return;
      pending=null;mark(key);status(key).textContent='未收到保存回复，请重试。';
    },12000);
  }
  by('save-goods').onclick=()=>{try{publish('shop',window.readShelves())}catch(e){status('shop').textContent=e.message}};
  window.addEventListener('beforeunload',e=>{if(drafts.size||pending){e.preventDefault();e.returnValue=''}});
  window.desk={mark,publish,dirty:key=>drafts.has(key),handled:m=>m===handled,
    disconnected(){clearTimeout(pendingTimer);if(pending){mark(pending.key);pending=null}},
    orders(n){const badge=by('orders-count');badge.hidden=!n;badge.textContent=n>99?'99+':String(n);by('no-orders').hidden=!!n},
    receive(m){
      if(!pending||m.section!==pending.key)return;
      const {key,revision}=pending;
      if(['admin_account_error','admin_classroom_saved'].includes(m.type))clearTimeout(pendingTimer);
      if(m.type==='admin_account_error'){
        handled=m;pending=null;status(key).textContent=m.msg||'保存失败';return;
      }
      if(m.type!=='admin_classroom_saved')return;
      pending=null;
      if(revision===rev[key])drafts.delete(key);
      const time=new Date().toLocaleTimeString('zh-CN',{hour12:false});
      saved.unshift(groups[key][0]+' '+time);saved.length=Math.min(saved.length,5);
      status(key).textContent=drafts.has(key)?'上一版已保存，还有新修改。':'已保存 · '+time;
      update();
    }
  };
})();
