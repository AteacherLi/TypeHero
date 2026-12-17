(function(root){'use strict';
const NAMES={practice:'词语训练',race:'打字赛车',moba:'推塔对战',defense:'词语跑酷',farm:'打字农场'};
let config={games:{practice:true,race:true,moba:true,defense:true,farm:true},rewards:{},farm:{},shop:[]};
function open(game){return config.games?.[game]!==false;}
function isGameOpen(game){if(game==='setup')return open('moba');return open(game);}
function updateLocks(){document.querySelectorAll('.game-card[data-game-id],.play-selector [data-play],#seg-game [data-v]').forEach(el=>{const game=el.dataset.gameId||el.dataset.play||el.dataset.v;if(!NAMES[game])return;const locked=!open(game);el.classList.toggle('game-locked',locked);el.setAttribute('aria-disabled',String(locked));});document.querySelectorAll('.game-card.game-locked').forEach(card=>{if(card.querySelector('.game-locked-badge'))return;const b=document.createElement('span');b.className='game-locked-badge';b.textContent='🔒 老师暂未开放';card.append(b);});document.querySelectorAll('.game-card:not(.game-locked) .game-locked-badge').forEach(b=>b.remove());}
root.classroomConfig=config;root.isGameOpen=isGameOpen;root.setClassroomConfig=value=>{if(!value)return;config=value;root.classroomConfig=config;const save=typeof cloudSave!=='undefined'?cloudSave:null;if(save&&Array.isArray(value.shop))save.shop=value.shop;updateLocks();renderProgress();root.onClassroomConfigChanged?.(config);};
document.addEventListener('click',event=>{const el=event.target.closest('.game-card[data-game-id],.play-selector [data-play],#seg-game [data-v]');if(el){const id=el.dataset.gameId||el.dataset.play||el.dataset.v;if(NAMES[id]&&!open(id)){event.preventDefault();event.stopImmediatePropagation();root.toast?.('老师暂未开放「'+NAMES[id]+'」。');}}},true);
function ensureProgress(){let panel=document.getElementById('student-classroom-progress');if(panel)return panel;const rootEl=document.getElementById('screen-records');if(!rootEl)return null;panel=document.createElement('section');panel.id='student-classroom-progress';panel.className='classroom-progress-grid';panel.innerHTML='<article class="panel"><span class="eyebrow hidden"></span><h3>我的学习积分 <b id="student-point-total">0</b></h3><p id="student-achievements-note">成就</p><div id="student-achievement-list" class="student-achievements"></div><div id="student-points-ledger" class="student-points-ledger"></div></article>';rootEl.insertBefore(panel,rootEl.querySelector('.panel'));return panel;}
const book=document.getElementById('reward-book');
const orderNote=document.getElementById('student-order-note');
let pendingOrder;
function finishOrder(text){
  clearTimeout(pendingOrder);
  pendingOrder=null;
  if(orderNote)orderNote.textContent=text;
}
function clearProgress(){
  if(book?.open)book.close();
  finishOrder('');
  const point=document.getElementById('student-point-total');if(point)point.textContent='0';
  const note=document.getElementById('student-achievements-note');if(note)note.textContent='登录后查看自己的积分和成就。';
  for(const id of ['student-achievement-list','student-points-ledger','student-reward-shop']){const el=document.getElementById(id);if(el)el.replaceChildren();}
  const order=document.getElementById('student-order-note');if(order)order.textContent='';
}
function renderProgress(save){save=save===undefined?(typeof cloudSave!=='undefined'?cloudSave:null):save;if(!save){clearProgress();return;}if(book?.open)drawShop(save);ensureProgress();const point=document.getElementById('student-point-total');if(!point)return;point.textContent=Math.floor(save.points?.balance||0);const achievements=save.achievements||[];document.getElementById('student-achievements-note').textContent='已获得 '+achievements.length+' 项成就';const list=document.getElementById('student-achievement-list');list.replaceChildren();for(const item of achievements){const badge=document.createElement('span');badge.className='achievement-chip';badge.textContent='✦ '+item.title;list.append(badge);}if(!achievements.length){const hint=document.createElement('small');hint.textContent='完成第一节词语课可获得新手成就。';list.append(hint);}const ledger=document.getElementById('student-points-ledger');ledger.replaceChildren();for(const item of (save.pointLedger||[]).slice(0,8)){const row=document.createElement('div');row.className='points-ledger-row';const text=document.createElement('span');text.textContent=item.reason;const amount=document.createElement('b');amount.textContent=(item.amount>0?'+':'')+item.amount;row.append(text,amount);ledger.append(row);}}
function drawShop(save){
  const shop=document.getElementById('student-reward-shop');
  const balance=Math.floor(save.points?.balance||0);
  document.getElementById('reward-total').textContent=balance;
  const focused=document.activeElement?.dataset.reward;
  const cards=document.createDocumentFragment();
  const goods=(save.shop||config.shop||[]).filter(item=>item.enabled);
  if(!goods.length){
    const empty=document.createElement('p');
    empty.textContent='小铺还在备货，过几天再来看看吧！';
    cards.append(empty);
  }
  for(const item of goods){
    const card=document.createElement('article'), picture=new Image();
    picture.alt='';picture.loading='lazy';
    const fallback='assets/lobby/panda-practice.svg';
    picture.onerror=()=>{picture.onerror=null;picture.src=fallback;};
    const validImage=typeof item.image==='string'&&item.image.length<=60*1024&&
      (item.image.startsWith('data:image/png;base64,')||item.image.startsWith('data:image/jpeg;base64,'))&&
      /^[A-Za-z0-9+/]+={0,2}$/.test(item.image.slice(item.image.indexOf(',')+1));
    picture.src=validImage?item.image:fallback;
    const title=document.createElement('h3'),desc=document.createElement('p');
    title.textContent=item.title;
    desc.textContent=item.description||'';
    const price=document.createElement('strong'),stock=document.createElement('small');
    price.textContent=item.cost+' 积分';
    stock.textContent='剩 '+item.stock+' 件';
    price.append(stock);
    const btn=document.createElement('button');
    btn.dataset.reward=item.id;
    btn.textContent=item.stock<=0?'已兑完':balance<item.cost?'还差 '+(item.cost-balance)+' 积分':'立即兑换';
    btn.setAttribute('aria-label',btn.textContent+' · '+item.title+' · '+item.cost+' 积分');
    btn.disabled=item.stock<=0||balance<item.cost||!studentAccount||guestMode;
    btn.onclick=()=>{
      if(pendingOrder||!studentAccount||guestMode)return;
      const requestId=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
      if(!root.send({type:'account_redeem',itemId:item.id,requestId})){
        finishOrder('未连接课堂服务，请稍后再试。');return;
      }
      orderNote.textContent='正在提交「'+item.title+'」…';
      pendingOrder=setTimeout(()=>finishOrder('暂未收到回复，请先向老师确认兑换记录。'),15000);
    };
    card.append(picture,title,desc,price,btn);cards.append(card);
  }
  shop.replaceChildren(cards);
  if(focused){
    const match=Array.from(shop.querySelectorAll('button:enabled')).find(b=>b.dataset.reward===focused);
    (match||shop).focus({preventScroll:true});
  }
}
root.renderStudentProgress=renderProgress;
root.handleClassroomMessage=message=>{
  if(message.type==='account_out')clearProgress();
  if(message.type==='account_error'&&pendingOrder)finishOrder(message.msg||'兑换未成功。');
  if(message.type==='classroom_config'||message.type==='game_config'){
    root.setClassroomConfig(message.config||{...config,games:message.games});return true;
  }
  if(message.type==='account_progress'){root.applyCloudSave?.(message.progress);return true;}
  if(message.type==='account_order'){
    root.applyCloudSave?.(message.progress);
    finishOrder('兑换申请已提交，等待老师确认。');return true;
  }
  return false;
};
})(window);
