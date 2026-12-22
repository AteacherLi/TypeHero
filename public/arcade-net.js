'use strict';
(()=>{
  const el=id=>document.getElementById('arcade-'+id), rail=el('session-rail'),order=el('order');
  const account=()=>window.currentStudentAccount?.(), save=()=>window.currentStudentSave?.();
  const here=()=>!document.getElementById('screen-arcade').classList.contains('hidden');
  let games=[],active=null,request=null,choice=null,timer,hideAt,clock=0,shelfTimer;
  const now=()=>performance.now()+clock;
  const time=ms=>{const n=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');};
  const pass=g=>(save()?.arcadeTickets?.[g.id]||0)-now();
  function node(tag,content){const item=document.createElement(tag);item.textContent=content;return item;}
  function wallet(){
    const b=save()?.points?.balance||0;
    const paid=save()?.royaltyPaid||0,carry=save()?.royaltyTenths||0;
    const author=account()&&(games.some(g=>g.own)||paid||carry);
    el('summary').textContent=games.length+' 款学生作品 · '+(author?
      '我的作品免费玩 · 分成已到账 '+paid+' 分'+(carry?'，累计中 0.'+carry+' 分':''):
      '上机和续费积分的 10% 送给作者');
    el('point-balance').textContent=account()?String(b):'—';
    el('point-balance').classList.toggle('debt',b<0);
    if(active)el('rail-note').textContent=active.free?'免费上机':'积分余额 '+b;
  }
  function render(){
    clearInterval(shelfTimer);wallet();
    if(!here()||active)return;
    const tickets=[];
    const list=el('catalog'),q=el('search').value.trim().toLowerCase();
    const matches=games.filter(g=>(g.title+' '+(g.builtin?'学生作品':g.author)).toLowerCase().includes(q));
    list.replaceChildren();
    for(const game of matches){
      const article=node('article',''),pic=new Image(),details=node('div',''),foot=node('footer','');
      pic.src=game.coverUrl;pic.alt='';pic.loading='lazy';pic.onerror=()=>{pic.onerror=null;pic.src='assets/lobby/panda-logo.svg';};
      const remaining=pass(game),resume=!game.free&&remaining>0;
      const cost=game.own?'作者免费':game.free?'免费':resume?'剩余 '+time(remaining):game.price+' 积分';
      const btn=node('button',resume?'继续玩':game.free?'免费玩':'上机');
      btn.type='button';btn.disabled=!!request;btn.setAttribute('aria-label',btn.textContent+' · '+game.title);
      btn.onclick=()=>{
        if(!account()){accountPendingAction=()=>navigateTo('arcade');openStudentLogin();return;}
        if(account().mustChange){openPasswordChange(true);return;}
        if(resume&&pass(game)<=0){render();return;}
        propose(game,false);
      };
      foot.append(node('b',cost+(resume?'':' / '+game.minutes+' 分钟')),btn);
      if(resume)tickets.push({game,tag:foot.firstChild});
      details.append(node('h2',game.title),node('small',game.builtin?'春蕾学校学生作品':'作者：'+game.author),node('p',game.description),foot);
      article.append(pic,details);list.append(article);
    }
    if(tickets.length)shelfTimer=setInterval(()=>{
      if(!here()||active){clearInterval(shelfTimer);return;}
      for(const {game,tag} of tickets){
        if(pass(game)<=0){render();break;}
        tag.textContent='剩余 '+time(pass(game));
      }
    },1000);
    if(!matches.length)list.append(node('p',q?'没有找到作品，换个名字试试。':'还没有开放的游戏。'));
  }
  function propose(game,renew){
    if(request||order.open)return;
    const cost=game.free?0:game.price;
    const resume=!renew&&!game.free&&pass(game)>0;
    const data={type:renew?'arcade_renew':'arcade_start',sessionId:active?.id,gameId:game.id,
      requestId:Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),price:cost,minutes:game.minutes,resume};
    if(!cost||resume){submit(data);return;}
    const balance=save()?.points?.balance||0;
    choice=data;el('ticket-img').src=game.coverUrl;
    el('confirm-title').textContent=(renew?'续费 · ':'上机 · ')+game.title;
    el('cost').textContent=cost+' 积分  →  '+game.minutes+' 分钟';
    el('hint').textContent=balance<cost?'当前 '+balance+' 积分，还差 '+(cost-balance)+' 积分。':
      '兑换后剩 '+(balance-cost)+' 积分。退出后仍计时，时间内可回来继续玩。';
    el('buy').disabled=balance<cost;order.returnValue='';order.showModal();
  }
  function submit(data){
    if(!here()||request||!send(data))return;
    request=data;el('renew').disabled=true;render();
  }
  order.onclose=()=>{const data=choice;choice=null;if(data&&order.returnValue==='pay')submit(data);};
  function collapse(value){
    rail.classList.toggle('collapsed',value);
    rail.querySelector('button').setAttribute('aria-expanded',String(!value));
  }
  function reveal(){
    collapse(false);clearTimeout(hideAt);
    hideAt=setTimeout(()=>{if(!rail.matches(':hover,:focus-within'))collapse(true);},3500);
  }
  rail.onpointerenter=rail.onpointerleave=rail.onfocusin=rail.onfocusout=reveal;
  rail.querySelector('button').onclick=reveal;
  function stop(notify=true){
    const id=active?.id;
    if(notify&&(id||request)&&ws?.readyState===1)send({type:'arcade_stop',sessionId:id});
    request=choice=active=null;
    if(order.open)order.close('cancel');
    clearInterval(timer);clearTimeout(hideAt);
    el('frame-wrap').replaceChildren();
    el('stage').classList.add('hidden');
    document.body.classList.remove('cafe-playing');
    render();
  }
  function tick(){
    if(!active)return;
    const left=active.expires-now();
    el('mini').textContent=el('countdown').textContent=time(left);
    rail.classList.toggle('urgent',left<=60000);
    if(left<=0){stop();toast('上机时间到了，已退出游戏。');}
  }
  function updateRenew(){
    const game=games.find(g=>g.id===active.gameId)||active.game;
    active.game=game;el('renew').textContent=(game.free?'免费加时':'续费 '+game.price+' 分')+' · '+game.minutes+' 分钟';
    el('renew').disabled=!!request;
  }
  function receive(m){
    if(m.type==='account_error'&&m.section==='arcade'){
      request=null;send({type:'arcade_catalog'});if(active)updateRenew();render();toast(m.msg);return true;
    }
    if(m.type==='arcade_catalog'){
      games=m.games;clock=m.serverNow-performance.now();
      if(active)updateRenew();else render();return true;
    }
    if(m.type==='arcade_session_started'||m.type==='arcade_session_updated'){
      const fresh=m.type==='arcade_session_started';
      if(m.save)applyCloudSave(m.save);
      if(!here()||!request||(!fresh&&active?.id!==m.session.id)){
        if(fresh)send({type:'arcade_stop',sessionId:m.session.id});return true;
      }
      request=null;active={...m.session,game:m.game};clock=m.serverNow-performance.now();
      if(fresh){
        const frame=document.createElement('iframe');
        frame.title=m.game.title;frame.id='arcade-frame';frame.referrerPolicy='no-referrer';
        frame.setAttribute('sandbox','allow-scripts allow-pointer-lock');
        frame.src=active.start;
        el('rail-title').textContent=m.game.title;
        el('stage').classList.remove('hidden');document.body.classList.add('cafe-playing');
        el('frame-wrap').replaceChildren(frame);frame.focus();
        clearInterval(timer);timer=setInterval(tick,250);
      }else document.getElementById('arcade-frame')?.focus();
      wallet();updateRenew();reveal();tick();return true;
    }
    if(m.type==='arcade_session_expired'){
      if(active?.id===m.sessionId){stop(false);toast(m.reason);}return true;
    }
    return m.type==='arcade_session_stopped';
  }
  el('search').oninput=render;
  el('quit').onclick=()=>stop();
  el('renew').onclick=()=>{if(active)propose(active.game,true);};
  document.addEventListener('visibilitychange',tick);
  window.addEventListener('pagehide',()=>stop());
  window.refreshArcadeWallet=wallet;
  window.ArcadeNet={open(){if(!active)games=[];send({type:'arcade_catalog'});render();},stop,handle:receive};
  window.handleArcadeMessage=receive;
})();

