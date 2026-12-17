'use strict';
(function(){
  let source='farm',busy=false;
  const el=id=>document.getElementById(id);
  function config(){const c=window.classroomConfig||{};return {farm:{coinCost:Number(c.farm?.coinExchangeCost)||0,points:Number(c.farm?.coinExchangePoints)||0},runner:{coinCost:Number(c.runnerExchange?.coinCost)||0,points:Number(c.runnerExchange?.points)||0}};}
  const currentSave=()=>window.currentStudentSave?.()||null;
  const currentAccount=()=>window.currentStudentAccount?.()||null;
  function balance(){const save=currentSave();return source==='farm'?Number(save?.farm?.coins)||0:Number(save?.runnerCoins)||0;}
  function available(){const save=currentSave();return source==='farm'?save?.farm?.exchangeAvailable!==false:save?.runnerExchangeAvailable!==false;}
  function refresh(){
    const c=config(),save=currentSave()||{},farm=save.farm||{},runner=save.runnerCoins||0;
    const controls=[
      {button:el('exchange-coins'),source:'farm',coins:Number(farm.coins)||0,rule:c.farm,ok:farm.exchangeAvailable!==false,label:'農场金币换积分'},
      {button:el('runner-exchange'),source:'runner',coins:Number(runner)||0,rule:c.runner,ok:save.runnerExchangeAvailable!==false,label:'跑酷金币换积分'}
    ];
    for(const x of controls){if(!x.button)continue;const enabled=!!(x.rule.coinCost>0&&x.rule.points>0);x.button.hidden=!enabled;if(!enabled)continue;const loggedIn=!!currentAccount();x.button.disabled=loggedIn&&(!x.ok||x.coins<x.rule.coinCost);x.button.textContent=(x.source==='runner'?'金币换积分 · ':'兑换积分 · ')+x.coins;}
  }
  function draw(){
    const c=config()[source],cost=c.coinCost,points=c.points,b=balance(),ok=available(),student=!!currentAccount()&&!window.isGuestSession?.();
    el('coin-exchange-title').textContent=source==='farm'?'农场金币兑换':'跑酷金币兑换';
    el('coin-exchange-source-label').textContent=source==='farm'?'把农场经营所得换成学习积分。':'把跑酷收集到的金币换成学习积分。';
    el('coin-exchange-coin-icon').src=source==='farm'?'assets/art/coin.png':'assets/art/coin.png';
    el('coin-exchange-balance').textContent=b.toLocaleString('zh-CN');
    el('coin-exchange-unit').textContent=source==='farm'?'农场金币':'跑酷金币';
    el('coin-exchange-points').textContent=points.toLocaleString('zh-CN');
    el('coin-exchange-rate').textContent=cost>0&&points>0?'每 '+cost.toLocaleString('zh-CN')+' 枚金币，可兑换 '+points.toLocaleString('zh-CN')+' 积分 · 每天各可兑换一次':'老师暂未开启这类金币兑换。';
    el('coin-exchange-status').textContent=!student?'请先登录学生账号。':!cost||!points?'暂未开放兑换。':!ok?'今天已经兑换过了，明天再来。':b<cost?'还差 '+(cost-b)+' 枚金币。':'余额充足，可以兑换。';
    const submit=el('coin-exchange-submit');submit.disabled=busy||!student||!cost||!points||!ok||b<cost;
    submit.textContent=busy?'正在兑换…':ok?'确认兑换':'今日已兑换';
  }
  window.openCoinExchange=kind=>{
    source=kind==='runner'?'runner':'farm';busy=false;
    if(!currentAccount()){if(window.isGuestSession?.()){toast('游客金币不能兑换，请登录学生账号。');return;}window.requireStudent?.(()=>window.openCoinExchange(source));return;}
    draw();openDialog('coin-exchange-modal');
  };
  window.submitCoinExchange=()=>{
    if(busy)return;const c=config()[source],b=balance();
    if(!currentAccount()||!available()||b<c.coinCost||c.coinCost<=0||c.points<=0){draw();return;}
    busy=true;draw();
    const type=source==='farm'?'farm_exchange':'account_runner_exchange';
    if(!window.send?.({type})){busy=false;draw();return;}
  };
  window.coinExchangeSucceeded=()=>{busy=false;closeDialog('coin-exchange-modal');window.playTone?.('success');};
  window.coinExchangeRefresh=()=>{if(!el('coin-exchange-modal').classList.contains('hidden'))draw();};
  window.coinExchangeRejected=message=>{busy=false;if(!el('coin-exchange-modal').classList.contains('hidden')){draw();el('coin-exchange-status').textContent=message||'兑换暂未完成，请重试。';window.send?.({type:'account_save'});}};
  window.refreshCoinExchangeButtons=refresh;
  document.addEventListener('click',e=>{if(e.target===el('coin-exchange-modal'))closeDialog('coin-exchange-modal');});
})();
