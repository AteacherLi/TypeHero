(() => {
  const el=id=>document.getElementById(id), status=el('publish-status');
  const names=['暮星渡口','碧林防线','赤枫高地'];
  const defaults={school:'四川省科学城春蕾学校',author:'信息科技李老师',crest:''};
  let crest='',loading=false;
  const fields=names.map((title,n)=>{
    const box=document.createElement('fieldset');
    box.className='chapter-card';
    box.innerHTML='<legend>第 '+(n+1)+' 关 · '+title+'</legend>'+
      '<label>关卡名称<input name="name" maxlength="24" placeholder="'+title+'"></label>'+
      '<label>敌人强度<select name="pressure"><option value="0.8">轻松</option><option value="1">标准</option><option value="1.2">困难</option></select></label>'+
      '<label>出兵间隔<select name="spawn"><option value="0">随关卡</option><option value="8">8 秒</option><option value="10">10 秒</option><option value="12">12 秒</option></select></label>'+
      '<label>防御塔生命<select name="towerScale"><option value="0.8">80%</option><option value="1">100%</option><option value="1.25">125%</option></select></label>'+
      '<label>汉字词语<textarea name="zh" maxlength="240" placeholder="春天 花朵 阳光"></textarea></label>'+
      '<label>英语单词<textarea name="en" maxlength="240" placeholder="sun flower sky"></textarea></label>';
    el('chapter-settings').append(box);
    return [...box.querySelectorAll('[name]')];
  });
  function logo(src){crest=src;el('school-mark').src=src||'assets/art/crest-white.png'}
  function identity(i){el('school-edit').value=i.school;el('author-edit').value=i.author;logo(i.crest);el('crest-edit').value=''}
  function edit(){window.desk.mark('identity')}
  function lock(){el('save-school').disabled=el('crest-edit').disabled=el('restore-school').disabled=loading}
  const signatures={};
  window.teacherSettings={disconnected(){},receive(m){
    const cfg=m.type==='admin_data'?m.classroomConfig:m.type==='admin_classroom_saved'?m.config:null;
    if(!cfg)return;
    for(const key of ['identity','chapters']){
      const signature=JSON.stringify(cfg[key]);
      if(!cfg[key]||window.desk.dirty(key)||signature===signatures[key])continue;
      signatures[key]=signature;
      if(key==='identity')identity(cfg.identity);
      else fields.forEach((inputs,n)=>inputs.forEach(input=>input.value=cfg.chapters[n][input.name]));
    }
  }};
  el('restore-school').onclick=()=>{identity(defaults);edit()};
  el('crest-edit').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    loading=true;lock();
    let bitmap;
    try{
      if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10000000)throw Error();
      bitmap=await createImageBitmap(file);
      const cv=document.createElement('canvas'),ctx=cv.getContext('2d');
      for(const n of [192,144,112,88]){
        cv.width=cv.height=n;
        const scale=n/Math.max(bitmap.width,bitmap.height),w=bitmap.width*scale,h=bitmap.height*scale;
        ctx.fillStyle='white';ctx.fillRect(0,0,n,n);ctx.drawImage(bitmap,(n-w)/2,(n-h)/2,w,h);
        const src=cv.toDataURL('image/png');
        if(src.length<=60000){logo(src);edit();return}
      }
      throw Error();
    }catch{status.textContent='请选择 10 MB 以内的 PNG、JPG 或 WebP 图片。'}
    finally{bitmap?.close();loading=false;lock();e.target.value=''}
  };
  el('save-school').onclick=()=>{
    const school=el('school-edit').value.trim(),author=el('author-edit').value.trim();
    if(!school||!author){status.textContent='请填写学校名称和作者。';return}
    window.desk.publish('identity',{identity:{school,author,crest}});
  };
  el('save-chapters').onclick=()=>{
    const chapters=fields.map(inputs=>Object.fromEntries(inputs.map(t=>[t.name,t.tagName==='SELECT'?Number(t.value):t.value.trim()])));
    window.desk.publish('chapters',{chapters});
  };
  lock();
})();
