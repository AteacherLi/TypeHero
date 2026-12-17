(() => {
  const guides={
    practice:['词语训练',['选词','先选汉字或单词，再选年级和课文。'],['定位','左右食指放到 F 和 J 键的小凸点上。'],['输入','跟着光标输入，词与词之间按一次空格。']],
    race:['打字赛车',['出发','选好赛道和圈数。倒计时结束后，打对第一个字发车。'],['加速','每连对 4 个字符升一档，最高 9 档。停打仍会行驶，打错降一档，0 档刹停。'],['冲线','每过一次黑白格线完成一圈，先跑完规定圈数获胜。打完一页会自动换题。']],
    moba:['推塔挑战',['召集队友','任选一张词卡，打完整个词就有援军。不用按空格。'],['选奖励','打对 3 个词，选一次加速、回血或补充能量。'],['赢得比赛','完成本关的词数，和队友拆掉防御塔，再攻破敌方核心。']],
    siege:['推塔联机',['组队','选好阵营，准备好后等房主开始。英雄会自动前进、绕塔和攻击。'],['赚金币','每打对一个字得 1 枚金币。击败敌人或拆塔也能赚金币，点商店买装备。'],['放技能','打字可以补充能量。点亮起的技能攻击或回血，和队友一起攻破敌方核心。']],
    farm:['打字农场',['播种','点种子选作物，再点空地，打完词语就能种下。'],['收获','点水壶再点地块浇水，也能直接点作物打字加速。看到感叹号就能收获，去收购站卖掉。'],['养宠物','在农舍用金币买宠物。派它看家，有机会挡住偷菜。每块地每茬只会被偷一次。']],
    defense:['词语跑酷',['看跑道','不限时，打字时也会前进。想换道，就输入左移或右移卡上的词。'],['过障碍','矮栏可以跳，高箱要绕开。提前打完跳跃词，可以存一次跳跃，靠近矮栏再自动跳。'],['捡道具','护盾能挡一次撞击，磁铁会吸来附近的金币。撞到障碍会掉一颗心。']]
  };
  window.openTutorial=id=>{
    const screen=document.querySelector('.screen:not(.hidden)');
    const key=id==='moba'&&setupPlayMode==='online'?'siege':id;
    if(!screen||!guides[key])return;
    const [title,...rows]=guides[key];
    window.closeHelp();
    const note=document.createElement('aside');note.className='inline-lesson';note.setAttribute('aria-label',title+'玩法');
    note.innerHTML='<header><img src="assets/lobby/panda-'+id+'.svg" alt=""><h2>'+title+'</h2><button aria-label="关闭教程">×</button></header>'+
      rows.map(([action,tip],n)=>'<section><b>'+(n+1)+' · '+action+'</b><p>'+tip+'</p></section>').join('')+
      '<button class="btn primary">知道了</button>';
    const prev=document.activeElement;
    const close=()=>{note.remove();prev?.focus({preventScroll:true})};
    note.querySelectorAll('button').forEach(b=>b.onclick=close);
    screen.append(note);note.querySelector('button').focus({preventScroll:true});
  };
  document.addEventListener('keydown',e=>{if(!e.isComposing&&e.key==='Escape')window.closeHelp()});
  document.addEventListener('click',e=>{if(!e.target.closest('.inline-lesson,[onclick*="Tutorial"],#runner-tutorial'))window.closeHelp()},true);
})();