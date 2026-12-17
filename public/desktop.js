// PC shell: the class record decides what to practise next. No guest data is persisted.
(() => {
  const nav=document.querySelector('.pc-nav'), metrics=document.querySelector('.th-achievements');
  const practice=document.querySelector('.th-practice .game-card');
  const pointButton=document.querySelector('.points-chip');
  let next=-1, lastBalance, lastUser;
  window.updateDesktop=()=>{
    const signed=!!studentAccount, playing=signed||guestMode;
    const section=document.body.dataset.screen;
    document.body.dataset.identity=signed?'student':guestMode?'guest':'visitor';
    nav.style.setProperty('--page',section==='records'?2:section==='arcade'?3:['lobby','room'].includes(section)?1:0);
    window.paintPrizes?.();
    if(section!=='home')return;
    const disabled=window.isGameOpen?.('practice')===false;
    const done=i=>cloudSave?.lessons?.[i]||records.some(r=>r.type==='practice'&&r.lesson===i);
    next=playing?LESSONS.findIndex((_,i)=>lessonAllowed(i)&&!done(i)):-1;
    const follow=next>=0&&!disabled;
    $('lesson-number').hidden=!follow;
    $('lesson-number').textContent=follow?'词语训练   /   第 '+(next+1)+' 课':'';
    $('lesson-name').textContent=follow?LESSONS[next].name:'打字英雄';
    $('lesson-blurb').textContent=follow?LESSONS[next].desc:disabled?'选择老师开放的游戏':playing?'全部课程已完成，挑一课再练练吧。':'从第一个词开始';
    $('quick-practice').hidden=disabled;
    $('quick-practice').textContent=follow&&next>0?'继续练习 →':playing&&!follow?'选择课程 →':'开始练习 →';
    $('pick-lesson').hidden=!follow;
    metrics.hidden=!playing||!records.length;
    document.querySelector('.daily-progress').hidden=!playing;
    practice.classList.toggle('next-lesson',follow&&next>0);
    practice.dataset.next=follow?'第 '+(next+1)+' 课':'';
    const balance=cloudSave?.points?.balance||0;
    if(signed&&lastUser===studentAccount&&balance!==lastBalance&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
      pointButton.querySelector('b').animate([{transform:'translateY(5px)',opacity:.5},{transform:'none',opacity:1}],{duration:200});
    lastBalance=balance;lastUser=studentAccount;
  };
  window.quickPractice=()=>{
    if(!isGameOpen('practice'))return;
    requireStudent(()=>{
      const lesson=next;
      enterPractice();
      if(lesson>=0&&document.body.dataset.screen==='practice')startLesson(lesson);
    });
  };
  const book=$('reward-book');
  window.openRewards=()=>{
    if(!studentAccount){openStudentLogin();return;}
    if(book.open)return;
    book.showModal();
    window.renderStudentProgress(cloudSave);
    $('student-reward-shop').scrollTop=0;
  };
  $('reward-close').onclick=()=>book.close();
  book.addEventListener('click',event=>{if(event.target===book)book.close();});
  book.addEventListener('close',()=>{
    if(!book.open){
      $('student-reward-shop').replaceChildren();
      if(studentAccount)pointButton.focus({preventScroll:true});
    }
  });
  // Cache the engine once per room type; start packets also wait for cold imports.
  const warm=new Set();
  window.prepareRoomScene=game=>{
    const key=game+'-'+sceneQuality();
    if(!game||warm.has(key)||race||curRoom?.status!=='waiting')return;
    warm.add(key);
    loadScene(game,true).catch(()=>warm.delete(key));
  };
  window.updateDesktop();
})();