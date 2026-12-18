(() => {
  'use strict';
  const grades = [1, 2, 3, 4, 5, 6];
  const rows = new Map();
  let section;

  function render(panel, classes, saved) {
    const line = panel.querySelector('.save-line');
    if (!line) return;
    if (!section) {
      section = document.createElement('section');
      section.className = 'class-grades';
      const title = document.createElement('h3');
      title.textContent = '各班词库年级';
      const hint = document.createElement('p');
      hint.textContent = '每班可多选，至少选一个年级。默认开放全部年级。';
      section.append(title, hint);
      line.before(section);
    }
    const dirty = window.desk?.dirty('games');
    for (const [name, row] of rows) {
      if (!classes.includes(name) && !dirty) {
        row.remove();
        rows.delete(name);
      }
    }
    section.hidden = !classes.length && !rows.size;
    for (const name of classes) {
      let row = rows.get(name);
      if (!row) {
        row = document.createElement('fieldset');
        const legend = document.createElement('legend');
        legend.textContent = name;
        row.append(legend);
        for (const grade of grades) {
          const label = document.createElement('label');
          const box = document.createElement('input');
          box.type = 'checkbox';
          box.value = grade;
          label.append(box, grade + '年级');
          row.append(label);
        }
        section.append(row);
        rows.set(name, row);
      } else if (dirty) continue;
      const selected = Array.isArray(saved[name]) ? saved[name].filter(g => grades.includes(g)) : [];
      for (const box of row.querySelectorAll('input')) {
        box.checked = !selected.length || selected.includes(Number(box.value));
      }
    }
  }

  function read(saved) {
    const result = new Map(Object.entries(saved || {}));
    for (const [name, row] of rows) {
      const selected = Array.from(row.querySelectorAll('input:checked'), box => Number(box.value));
      if (!selected.length) throw Error(name + '：请至少选择一个词库年级。');
      result.set(name, selected);
    }
    return Object.fromEntries(result);
  }

  window.classGradeEditor = { render, read };
  if (window.classroomAdminAccounts) {
    const panel = document.getElementById('classroom-control-panel');
    const classes = new Set(window.classroomAdminAccounts.map(a => a.className).filter(Boolean));
    if (panel) render(panel, [...classes].sort(), window.classroomConfig?.classGrades || {});
  }
})();

// Year membership controls the reward shelves, not the typing vocabulary.
(() => {
  const by=id=>document.getElementById(id), groups=by('year-groups');
  if(!groups?.replaceChildren)return;
  const years=[1,2,3,4,5,6,0], title=g=>g?'一二三四五六'[g-1]+'年级':'待分配';
  const select=by('account-year-filter'),classes=by('account-class-filter');
  let saved=new Map(),draft=new Map(),counts=new Map(),selectedClasses=new Set(),pendingClassDeletes=new Set(),signature='';
  const year=name=>draft.get(name)||0;
  function filter(){
    const selected=classes.value;
    classes.replaceChildren(new Option('所有班级',''));
    for(const [name,g] of draft)if(!select.value||Number(select.value)===g)classes.append(new Option(name,name));
    classes.value=Array.from(classes.options).some(o=>o.value===selected)?selected:'';
    if(typeof renderStudentAccounts==='function')renderStudentAccounts();
  }
  for(const g of years)select.append(new Option(title(g),g));
  select.onchange=filter;
  function draw(){
    groups.replaceChildren();
    if(!draft.size){groups.textContent='还没有班级，请先在下方导入名单。';return;}
    for(const g of years){
      const names=[...draft.keys()].filter(name=>draft.get(name)===g);
      if(!names.length)continue;
      const section=document.createElement('div'),heading=document.createElement('strong');
      heading.textContent=title(g)+' · '+names.length+' 班';section.append(heading);
      for(const name of names){
        const row=document.createElement('div'),label=document.createElement('label'),picker=document.createElement('select');
        row.className='year-class-row';label.className='year-class-picker';
        const selectLabel=document.createElement('label'),checkbox=document.createElement('input');
        selectLabel.className='year-class-select';checkbox.type='checkbox';checkbox.checked=selectedClasses.has(name);checkbox.setAttribute('aria-label','选择班级 '+name+' 批量升年级');
        checkbox.onchange=()=>{if(checkbox.checked)selectedClasses.add(name);else selectedClasses.delete(name);};
        selectLabel.append(checkbox,document.createTextNode('升班'));
        picker.setAttribute('aria-label',name+'所属年级');
        for(const n of years)picker.append(new Option(title(n),n));
        picker.value=g;
        picker.onchange=()=>{draft.set(name,Number(picker.value));window.desk.mark('years');draw();};
        label.append(name+'（'+(counts.get(name)||0)+'人）',picker);
        const remove=document.createElement('button');remove.type='button';remove.className='btn ghost small year-delete-class';remove.textContent=pendingClassDeletes.has(name)?'正在删除…':'删除班级';remove.disabled=pendingClassDeletes.has(name);remove.setAttribute('aria-label','删除班级 '+name);remove.onclick=()=>deleteClass(name);
        row.append(selectLabel,label,remove);section.append(row);
      }
      groups.append(section);
    }
  }
  function render(snapshot){
    if(snapshot.dataDirectory)by('data-path').textContent=snapshot.dataDirectory;
    if(!snapshot.classYears)return;
    const roster=snapshot.accounts||window.classroomAdminAccounts||[];
    const active=new Set(roster.map(a=>a.className).filter(Boolean));
    const next=JSON.stringify([snapshot.classYears,[...active].sort()]);
    if(signature===next)return;
    signature=next;
    counts=new Map();
    for(const a of roster)counts.set(a.className,(counts.get(a.className)||0)+1);
    saved=new Map(Object.entries(snapshot.classYears).filter(([name])=>active.has(name)));
    if(!window.desk.dirty('years'))draft=new Map(saved);
    else{
      for(const name of draft.keys())if(!active.has(name))draft.delete(name);
      for(const [name,g] of saved)if(!draft.has(name))draft.set(name,g);
    }
    for(const name of selectedClasses)if(!active.has(name))selectedClasses.delete(name);
    draw();filter();
  }
  function classDeleted(message){
    draft.delete(message.className);saved.delete(message.className);counts.delete(message.className);selectedClasses.delete(message.className);pendingClassDeletes.delete(message.className);signature='';
    by('year-status').textContent='已删除班级「'+message.className+'」，同时删除 '+message.deletedCount+' 个学生账号。';
    draw();filter();
  }
  function classDeleteFailed(className,message){pendingClassDeletes.delete(className);draw();by('year-status').textContent=message||'删除班级失败。';}
  function deleteClass(name){
    const count=counts.get(name)||0;
    if(!window.confirm('确认删除「'+name+'」？这会永久删除该班 '+count+' 个学生账号及其积分、成绩、订单和游戏存档，无法撤销。'))return;
    if(!window.adminSend?.({type:'admin_class_delete',className:name})){by('year-status').textContent='教师机连接已断开，请重连后再试。';return;}
    pendingClassDeletes.add(name);draw();by('year-status').textContent='正在删除「'+name+'」及其学生账号…';
  }
  by('bulk-promote-classes').onclick=()=>{
    const names=[...selectedClasses].filter(name=>draft.has(name));
    if(!names.length){by('year-status').textContent='请先勾选要升年级的班级。';return;}
    if(!window.confirm('将所选 '+names.length+' 个班级全部升高一个年级？六年级升班后会转为“待分配”。请再点击“保存班级分配”使更改生效。'))return;
    for(const name of names){const source=draft.get(name);draft.set(name,source>=6?0:source+1);}
    window.desk.mark('years');by('year-status').textContent='已批量升高 '+names.length+' 个班级的年级，请保存后生效。';draw();filter();
  };
  by('clear-selected-classes').onclick=()=>{selectedClasses.clear();draw();};
  by('save-years').onclick=()=>window.desk.publish('years',{classYears:Object.fromEntries(draft)});
  window.yearEditor={render,year,filter,classDeleted,classDeleteFailed};
})();
