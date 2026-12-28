(function(root){
  'use strict';
  const categories=Object.freeze(['practice','race','moba']);
  const names=Object.freeze({practice:'词语训练',race:'打字赛车',moba:'推塔对战'});
  const defaults=Object.freeze({dailyFirst:Object.freeze({practice:2,race:2,moba:2}),regular:Object.freeze({practice:1,race:1,moba:1})});
  function category(type){return type==='siege'?'moba':categories.includes(type)?type:null;}
  function qualifies(result,requirements={}){
    const minChars=30,minAccuracy=Number.isFinite(requirements.minAccuracy)?requirements.minAccuracy:80,minCpm=Number.isFinite(requirements.minCpm)?requirements.minCpm:15;
    return result.chars>=minChars&&result.acc>=minAccuracy&&result.cpm>=minCpm;
  }
  function day(now=Date.now()){
    const start=Math.floor((now+8*3600000)/86400000)*86400000-8*3600000;
    return {day:new Date(start+8*3600000).toISOString().slice(0,10),start,nextResetAt:start+86400000};
  }
  function amount(rewards,type,alreadyCompletedToday){
    const game=category(type);if(!game)return 0;
    const field=alreadyCompletedToday?'regular':'dailyFirst',value=rewards?.[field]?.[game];
    return Number.isSafeInteger(value)&&value>=0?value:defaults[field][game];
  }
  const rules=Object.freeze({categories,names,defaults,category,qualifies,day,amount});
  if(typeof module==='object'&&module.exports)module.exports=rules;
  else root.RewardRules=rules;
})(globalThis);
