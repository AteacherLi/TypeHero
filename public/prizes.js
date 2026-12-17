// Only advertise unclaimed rewards. The actual amount is determined by the server.
window.paintPrizes=function(){
  const r=window.classroomConfig?.rewards||{},save=cloudSave;
  const day=new Date(save?.serverNow||Date.now()).toISOString().slice(0,10);
  const daily=game=>save?.pointLedger?.some(e=>e.eventId==='daily-game:'+game+':'+day)?0:r.gameCompletion||0;
  const practice=i=>save?.lessons?.[i]?0:(r.lesson||0)+(i===0?r.tutorial||0:0);
  function badge(el,bonus,once,why){
    let tag=el.querySelector('.prize-tag');
    if(!studentAccount||(!bonus&&!once)){tag?.remove();return;}
    if(!tag){tag=document.createElement('span');tag.className='prize-tag';el.append(tag);}
    tag.textContent=[bonus?'+'+bonus:'',once?'首次 +'+once+'！':''].filter(Boolean).join(' / ');
    tag.title=why;tag.setAttribute('aria-label',why);
  }
  const first=LESSONS.findIndex((_,i)=>lessonAllowed(i)&&!save?.lessons?.[i]);
  for(const el of document.querySelectorAll('#screen-home .game-card[data-game-id],#lesson-list [data-lesson]')){
    const i=el.dataset.lesson===undefined?first:+el.dataset.lesson;
    const game=el.dataset.gameId||'practice',farm=game==='farm';
    const bonus=farm?0:daily(game);
    const once=farm?(!save?.farm?.harvests?r.firstHarvest:0):game==='practice'&&i>=0?practice(i):0;
    badge(el,bonus,once,farm?'首次收获奖励 '+once+' 积分':(bonus?'今日首次达标 +'+bonus+' 分。':'')+(once?'本课首次达标 +'+once+' 分。':'')+'至少 30 字、正确率 80%、每分钟 15 字');
  }
};
