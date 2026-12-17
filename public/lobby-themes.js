// Student-facing school identity and global rewards.
(() => {
  const el=id=>document.getElementById(id);
  window.roomPreview=(game,map)=>'assets/art/'+(game==='siege'||game==='moba'?'siege-live':'race-'+([1,2].includes(Number(map))?Number(map):0))+'.jpg';
  window.drawSchool=()=>{
    const config=window.classroomConfig||{},i=config.identity||{};
    el('school-label').textContent=i.school||'四川省科学城春蕾学校';
    el('author-label').textContent='作者：'+(i.author||'信息科技李老师');
    const src=i.crest||'assets/art/crest-white.png';
    const crest=el('school-crest');
    if(crest.getAttribute('src')!==src){
      crest.onload=()=>{crest.onload=null;window.WordRunner?.refreshSchoolIdentity?.();};
      crest.src=src;
    }else window.WordRunner?.refreshSchoolIdentity?.();
    document.querySelectorAll('#seg-level button').forEach((button,index)=>{
      button.textContent=config.chapters?.[index]?.name||['暮星渡口','碧林防线','赤枫高地'][index];
    });
    const save=typeof cloudSave==="undefined"?null:cloudSave;
    el('home-points').textContent=save?.points?.balance||0;
    window.updateDesktop?.();window.refreshCoinExchangeButtons?.();
  };

})();
