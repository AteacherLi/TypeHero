'use strict';
let farmMarketRefreshAt=0,farmSeed='carrot',farmTyping=null,farmTask=null,farmTimer=0,farmWateringMode=false,farmSelectedPlot=0,farmSubmitting=null,defenseSession=null,defenseTyping=null;
const CROP_INFO={pasture:{name:'牧草',cost:0,reward:2},carrot:{name:'胡萝卜',cost:4,reward:12},wheat:{name:'小麦',cost:6,reward:20},berry:{name:'草莓',cost:9,reward:32}};
const FARM_DEFAULT_CONFIG={dayMs:86400000,stageCount:3,waterDurationMs:300000,waterGrowthPercent:25,landPrices:[0,40,80,140,220,320],wateringCanPrice:180,wateringCanUpgradePrice:360,fertilizerPrice:18,fertilizerBoostPercent:20,marketVolatility:20,bankDailyRateBp:10,skinPrice:100,coinExchangeCost:50,coinExchangePoints:5,stealPercent:10,stealCooldownMs:86400000,cropPrices:{pasture:0,carrot:4,wheat:6,berry:9},cropRewards:{pasture:2,carrot:12,wheat:20,berry:32},cropYields:{pasture:1,carrot:3,wheat:4,berry:4}};
function farmConfig(){const configured=window.classroomConfig?.farm||{};return {...FARM_DEFAULT_CONFIG,...configured,cropPrices:{...FARM_DEFAULT_CONFIG.cropPrices,...(configured.cropPrices||{})},cropRewards:{...FARM_DEFAULT_CONFIG.cropRewards,...(configured.cropRewards||{})},cropYields:{...FARM_DEFAULT_CONFIG.cropYields,...(configured.cropYields||{})}};}
function normalizeFarm(farm,view=null){
  if(!farm)return null;
  const config=farmConfig(),count=farm.unlockedPlots??farm.landCount;
  const unlockedPlots=Number.isInteger(count)?Math.max(0,Math.min(100,count)):1;
  const length=Math.min(100,unlockedPlots+(view?0:1));
  const plots=Array.from({length},(_,i)=>i<unlockedPlots?farm.plots?.[i]||null:null);
  const naturalSkin=farm.skin===true||farm.skin==='nature';
  const pet=farm.petType||(farm.pet===true||farm.pet==='watcher'?'dog':farm.pet||null);
  const pets=(farm.pets||farm.inventory?.pets||(pet?[pet]:[])).map(type=>type==='watcher'?'dog':type);
  const wateringCanTier=Math.min(3,Math.max(0,Math.trunc(Number(farm.wateringCanTier)||0)));
  return {...farm,wateringCanTier,coins:Number(farm.coins)||0,harvests:Number(farm.harvests)||0,plots,unlockedPlots,inventory:{skins:naturalSkin?['nature']:[],...(farm.inventory||{}),pets,wateringCan:(Number(farm.wateringCans)||0)>0},skin:naturalSkin?'nature':'classic',pet,petType:pet,_config:config};
}
function farmViewed(){return window.FarmSocial?.getViewedFarm?.()||null;}
function activeFarm(view=farmViewed()){return normalizeFarm(view?view.farm:cloudSave?.farm,view);}
function enterFarm(){if(window.isGameOpen?.('farm')===false){toast('老师暂未开放打字农场。');return;}requireStudent(async()=>{
    showScreen('farm');refreshCloudSave();
    const board=$('farm-board');
    board.setAttribute('aria-busy','true');
    try{await loadScene('farm');}
    catch{if(document.body.dataset.screen==='farm'){toast('农场资源加载失败，请重新进入。');showScreen('home');}return;}
    finally{board.removeAttribute('aria-busy');}
    if(document.body.dataset.screen!=='farm')return;
    renderFarm();clearInterval(farmTimer);farmTimer=setInterval(()=>{if(!document.hidden && document.body.dataset.screen==='farm')renderFarm()},2000);
  });}
function farmClock(){return (cloudSave?.serverNow||Date.now())+Math.max(0,Date.now()-(cloudSave?.clientReceivedAt||Date.now()));}
function farmViewClock(view){return view?view.serverNow+Math.max(0,Date.now()-view.clientReceivedAt):farmClock();}
window.currentFarmSave=()=>activeFarm();
window.ownFarmSave=()=>normalizeFarm(cloudSave?.farm);
function farmStageInfo(plot,now,config){
  const count=Math.max(1,Number(config.stageCount)||3),day=Math.max(60000,Number(config.dayMs)||86400000);
  const planted=Number(plot.plantedAt)||0,readyAt=Number(plot.readyAt)||0,boost=Math.max(0,Number(plot.timeBoostedMs)||0);
  const ready=plot.ripe===true||(readyAt>0&&now>=readyAt);
  const duration=plot.growthDays?day*Math.max(1,Number(plot.growthDays)||count):Math.max(1,readyAt-planted+boost);
  const elapsed=Math.max(0,now-planted)+boost;
  const overall=ready?100:Math.min(99,Math.max(0,Math.floor(elapsed/duration*100)));
  const stage=ready?count:Math.max(plot.growthDays?0:1,Math.min(count-1,Math.floor(elapsed/day)+(plot.growthDays?0:1)));
  const waterRemainingMs=Math.max(0,(Number(plot.wateredUntil)||0)-now);
  return {stage,count,phase:ready?100:Math.floor(elapsed%day/day*100),overall,ready,readyAt,waterRemainingMs,wet:waterRemainingMs>0};
}
function farmInputMode(){return window.LearningContent?.mode?.()==='en'?'en':'zh';}
function farmRemaining(ms){const total=Math.max(0,Number(ms)||0),hours=Math.floor(total/3600000),minutes=Math.floor(total%3600000/60000);return hours?hours+'小时'+(minutes?' '+minutes+'分':''):Math.max(1,Math.ceil(total/60000))+'分钟';}
function farmWaterCooldown(ms){const seconds=Math.ceil(Math.max(0,Number(ms)||0)/1000),minutes=Math.floor(seconds/60);return '剩余 '+minutes+'分'+String(seconds%60).padStart(2,'0')+'秒可浇水';}
function farmGrowthCopy(){const c=farmConfig();return '浇水后土地湿润 '+Math.round((c.waterDurationMs||300000)/60000)+' 分钟，生长 +'+(c.waterGrowthPercent??25)+'%，湿润期间不能再次浇水';}
function farmCanLabel(tier=0){return tier?'最多 '+(tier+1)**2+' 格':'单格浇水';}
window.farmGrowthCopy=farmGrowthCopy;
function renderFarm(){
  if(document.body.dataset.screen!=='farm'){
    window.FarmSocial?.refreshHarvest?.();return;
  }
  const view=farmViewed(),farm=activeFarm(view),grid=$('farm-grid');
  if(!farm||!grid)return;
  if(view)setFarmWatering(false);
  else settleFarmSubmission(farm);
  const config=farm._config,now=farmViewClock(view);
  if(!view&&document.body.dataset.screen==='farm'&&farm.market&&Math.floor(now/config.dayMs)!==farm.market.day&&Date.now()-farmMarketRefreshAt>10000){farmMarketRefreshAt=Date.now();refreshCloudSave();}
  const buttons=Array.from(grid.querySelectorAll('[data-plot]'));
  const wateringLabel=farm.wateringCans>0?farmCanLabel(farm.wateringCanTier):'单格打字浇水';
  function previewGrid(index){
    for(const el of grid.querySelectorAll('.water-preview'))el.classList.remove('water-preview');
    if(!farmWateringMode||!Number.isInteger(index))return;
    const anchor=buttons[index];
    if(!anchor?.matches('.planted:not(.ripe,.locked)'))return;
    const tier=farm.wateringCans>0?farm.wateringCanTier:0;
    for(const i of FarmRules.waterArea(index,farm.unlockedPlots,tier)){
      const el=buttons[i];
      if(el?.matches('.planted:not(.ripe,.locked)'))el.classList.add('water-preview');
    }
  }
  farm.plots.forEach((plot,index)=>{
    let button=buttons[index];if(!button){button=document.createElement('button');button.type='button';button.className='farm-plot';button.dataset.plot=index;grid.append(button);buttons[index]=button;}
    const locked=index>=farm.unlockedPlots,info=plot?farmStageInfo(plot,now,config):null,ready=!!info?.ready;
    const crop=plot?(CROP_INFO[plot.seed]||{name:'作物'}):null;
    let status;
    if(locked)status='开垦 · '+FarmRules.landPrice(config,index)+' 金币';
    else if(!plot)status=view?'未播种':'点击播种';
    else if(view&&plot.stolen>0)status='本茬已被偷取';
    else if(ready)status=view?'100% 生长 · 尝试偷取 '+config.stealPercent+'%':'100% 生长 · 可收获';
    else if(farmWateringMode)status=info.wet?farmWaterCooldown(info.waterRemainingMs):wateringLabel;
    else status=info.overall+'% 生长 · '+(info.wet?farmWaterCooldown(info.waterRemainingMs):'可浇水');
    const progress=locked?0:(info?.overall||0);
    button.classList.toggle('locked',locked);button.classList.toggle('ripe',ready);button.classList.toggle('planted',!!plot);button.disabled=false;
    const paintKey=[status,progress,crop?.name].join('|');
    button.classList.toggle('dry',!!plot&&!ready&&!info?.wet);button.classList.toggle('wet',!!plot&&!!info?.wet);
    if(button.dataset.paint!==paintKey){
      button.dataset.paint=paintKey;
      button.innerHTML=(locked?'<span class="plot-number">＋</span>':'')+'<span><b>'+(locked?'未开垦':crop?.name||'空地')+'</b><small>'+status.replaceAll(' · ','<br>')+'</small>'+(locked?'':'<i class="farm-plot-progress"><i style="width:'+progress+'%"></i></i>')+'</span>';
      button.setAttribute('aria-label',(locked?'未开垦':crop?.name||'空地')+' · '+status);
    }
    button.onpointerenter=button.onfocus=()=>previewGrid(index);
    button.onpointerleave=button.onblur=()=>previewGrid();
    button.onclick=()=>{
      if(view!==farmViewed())return;
      window.FarmWorld?.focusPlot?.(index);
      if(view){
        if(guestMode||locked)return;
        if(plot?.stolen>0){toast('同一茬作物只能被偷一次。');return;}
        if(!ready){toast('这块地还没有可偷的成熟作物。');return;}
        window.FarmSocial.trySteal(index);
        return;
      }
      if(farmWateringMode&&(!plot||ready)){toast('请选择生长中的作物，按 Esc 退出浇水。');return;}
      if(farmWateringMode&&info?.wet){toast(farmWaterCooldown(info.waterRemainingMs)+'后再试。');return;}
      if(locked){window.FarmSocial?.openModal('shop','land');return;}
      if(farmSubmitting){toast('正在保存本次农事，请稍候。');return;}
      farmSelectedPlot=index;
      if(farmWateringMode&&farm.wateringCans>0){
        send({type:'farm_water',index});
        return;
      }
      if(farmTask&&farmTask.index===index&&ready)cancelFarmTask();
      if(farmTask&&farmTask.index===index){resumeFarmTask();return;}if(farmTask&&farmPendingTask()===null){toast('先完成正在进行的照料任务。');$('farm-input').focus();return;}
      send(ready?{type:'farm_harvest',index}:{type:'farm_task',index,seed:plot?.seed||farmSeed,mode:farmInputMode()});
    };
  });
  for(let i=farm.plots.length;i<buttons.length;i++)buttons[i].remove();
  const pointed=grid.querySelector('[data-plot]:hover')||grid.querySelector('[data-plot]:focus-visible');
  previewGrid(pointed?Number(pointed.dataset.plot):null);
  const note=$('farm-world-note');
  if(note){
    const pet=view&&FarmRules.pets[farm.pet];
    note.textContent=farmWateringMode?wateringLabel+(farm.wateringCans>0?' · 整片只扣 1 次':'')+' · 点击生长中的地块 · Esc 退出':view?(pet?pet.name+' 拦截率 '+pet.guard+'% · ':'')+'每茬只能被偷一次':'';
    note.hidden=!note.textContent;
  }
  window.FarmWorld?.setVisiting?.(!!view);window.FarmWorld?.sync(farm,now);window.FarmSocial?.renderFarmSocial?.(farm,view);
}
function setFarmWatering(enabled){
  if(farmWateringMode===enabled)return;
  farmWateringMode=enabled;
  window.FarmWorld?.setWatering?.(enabled);
}
function toggleFarmWatering(){if(farmViewed())return;setFarmWatering(!farmWateringMode);renderFarm();}
function farmBuy(item,index,sku){if(farmViewed()){toast('参观时不能修改同学农场。');return;}send({type:'farm_buy',item,index,sku});}
function farmExchange(){if(!guestMode&&!farmViewed())send({type:'farm_exchange'});}
function farmSell(seed,quantity){if(farmViewed()){toast('请在自己的农场交易。');return;}send({type:'farm_sell',seed,quantity});}
function farmBank(action,amount){if(farmViewed()||guestMode){toast('农场银行仅对正式学生账号开放。');return;}send({type:'farm_bank',action,amount});}
function farmFertilizeSelected(){if(farmViewed()){toast('请在自己的农场使用肥料。');return;}send({type:'farm_fertilize',index:farmSelectedPlot});}
window.farmSelectedIndex=()=>farmSelectedPlot;
function farmAskNeighbors(){if(guestMode){toast('游客体验不能访问同班同学。');return;}send({type:'farm_neighbors'});}
function selectCrop(seed){farmSeed=seed;}
function settleFarmSubmission(farm){
  if(!farmSubmitting)return;
  const pending=farmSubmitting,plot=farm.plots[pending.task.index];
  if(!plot||plot.work<=pending.work||plot.seed!==pending.task.seed)return;
  farmSubmitting=null;farmTyping?.dispose?.();farmTyping=null;farmTask=null;window.playTone?.(pending.task.action==='plant'?'plant':'water');
  $('farm-task-panel')?.classList.add('hidden');
  window.FarmWorld?.farmFeedback?.(pending.task.index,pending.task.action==='plant'?'plant':'water');
  const ready=farmStageInfo(plot,farmClock(),farmConfig()).ready;
  toast(pending.task.action==='plant'?'播种完成。':ready?'作物成熟了！点击地块收获。':'土地已浸湿，生长 +'+(farmConfig().waterGrowthPercent??25)+'%，稍后可以再次浇水。');
}
function submitFarmTask(){
  if(!farmTask)return;
  farmSubmitting={task:farmTask,work:Number(activeFarm()?.plots[farmTask.index]?.work)||0};
  $('farm-task-status').textContent='正在保存农事…';
  if(!send({type:'farm_complete',token:farmTask.token,answer:farmTask.text}))cancelFarmTask();
}
function startFarmTask(task){
  if(document.body.dataset.screen!=='farm'||farmViewed())return;
  farmTyping?.dispose?.();farmSubmitting=null;farmTask=task;
  $('farm-task-panel').classList.remove('hidden');
  $('farm-task-title').textContent=task.action==='plant'?'翻土播种':'打字浇水 · 湿润'+Math.round((farmConfig().waterDurationMs||300000)/60000)+'分钟 · 生长 +'+task.boostPercent+'%';
  $('farm-task-status').textContent=(task.mode==='en'?'输入单词，词间留空格。':'输入汉字，词语之间留空格。')+' 完成后自动保存。';
  farmTyping=attachTyping($('farm-input'),$('farm-text'),{
    text:task.text,pinyin:task.mode!=='en',
    onChange:s=>$('farm-task-status').textContent=Math.round(s.pos/task.text.length*100)+'% · 正确率 '+Math.round(s.acc)+'%',
    onFinish:submitFarmTask
  });
  $('farm-text').onclick=()=>$('farm-input').focus();focusInput($('farm-input'));
}
function farmPendingTask(){return farmTask&&$('farm-task-panel')?.classList.contains('hidden')?farmTask.index:null;}function minimizeFarmTask(){if(!farmTask)return;$('farm-input')?.blur();$('farm-task-panel')?.classList.add('hidden');window.FarmWorld?.clearFocus?.();renderFarm();}function resumeFarmTask(){if(!farmTask)return;$('farm-task-panel')?.classList.remove('hidden');window.FarmWorld?.focusPlot?.(farmTask.index);$('farm-input')?.focus();renderFarm();}function cancelFarmTask(){farmTyping?.dispose?.();farmTyping=null;farmTask=null;farmSubmitting=null;$('farm-task-panel')?.classList.add('hidden');}
function resetFarmSession(){clearInterval(farmTimer);farmTimer=0;setFarmWatering(false);farmSeed='carrot';farmSelectedPlot=0;cancelFarmTask();window.FarmSocial?.resetSession?.();window.FarmWorld?.resetView?.();}
window.resetFarmSession=resetFarmSession;
function stopArcade(){window.stopDefense?.();setFarmWatering(false);cancelFarmTask();clearInterval(farmTimer);}

function farmNetworkFeedback(message){
  if(message.type==='account_error'&&farmSubmitting)cancelFarmTask();
  if(message.type!=='farm_update'||document.body.dataset.screen!=='farm'||farmViewed())return;
  if(message.watered&&Number.isInteger(message.index)){window.FarmWorld?.farmFeedback?.(message.index,'water',message.wateredIndices);window.playTone?.('water');}
  if(message.fertilized&&Number.isInteger(message.index)){window.FarmWorld?.farmFeedback?.(message.index,'fertilize');window.playTone?.('fertilize');}
  if(message.bought)window.playTone?.('purchase');
  if(message.sold||message.banked)window.playTone?.(message.sold?'sell':'coin');
  if(message.harvested){window.FarmWorld?.farmFeedback?.(farmSelectedPlot,'harvest');window.playTone?.('harvest');}
}
