// Display exactly the activity rewards enforced by AccountStore.
window.paintPrizes=function(){
  const rewards=window.classroomConfig?.rewards||{},save=cloudSave;
  for(const el of document.querySelectorAll('#screen-home .game-card[data-game-id],#lesson-list [data-lesson]')){
    const game=el.dataset.lesson===undefined?el.dataset.gameId||'practice':'practice';
    const daily=Number(rewards.dailyFirst?.[game]??2),regular=Number(rewards.regular?.[game]??1);
    const elapsed=save?.clientReceivedAt?Date.now()-save.clientReceivedAt:0;
    const today=RewardRules.day((save?.serverNow||Date.now())+elapsed).day;
    const completed=save?.activityRewards?.day===today&&save?.activityRewards?.completed?.[game]===true;
    let badge=el.querySelector('.prize-tag');
    if(!studentAccount||!['practice','race','moba'].includes(game)||(!daily&&!regular)){
      badge?.remove();continue;
    }
    if(!badge){badge=document.createElement('span');badge.className='prize-tag';el.append(badge);}
    badge.textContent=completed?'常规 +'+regular:'今日首次 +'+daily;
    badge.title=(completed?'本项目今日首次奖励已领，合格练习每次 +'+regular+' 分':'本项目今日首次合格完成 +'+daily+' 分，之后合格完成每次 +'+regular+' 分')+'。词语训练任意年级、汉字或英语共用每日次数；农场与跑酷只通过金币兑换积分。';
    badge.setAttribute('aria-label',badge.title);
  }
};
