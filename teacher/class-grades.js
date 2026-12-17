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
  let saved=new Map(),draft=new Map(),counts=new Map(),signature='';
  const year=name=>saved.get(name)||0;
  function filter(){
    const selected=classes.value;
    classes.replaceChildren(new Option('所有班级',''));
    for(const [name,g] of saved)if(!select.value||Number(select.value)===g)classes.append(new Option(name,name));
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
        const label=document.createElement('label'),picker=document.createElement('select');
        picker.setAttribute('aria-label',name+'所属年级');
        for(const n of years)picker.append(new Option(title(n),n));
        picker.value=g;
        picker.onchange=()=>{draft.set(name,Number(picker.value));window.desk.mark('years');draw();};
        label.append(name+'（'+(counts.get(name)||0)+'人）',picker);
        section.append(label);
      }
      groups.append(section);
    }
  }
  function render(snapshot){
    if(snapshot.dataDirectory)by('data-path').textContent=snapshot.dataDirectory;
    if(!snapshot.classYears)return;
    const next=JSON.stringify([snapshot.classYears,snapshot.accounts?.map(a=>a.className)]);
    if(signature===next)return;
    signature=next;
    counts=new Map();
    for(const a of snapshot.accounts||[])counts.set(a.className,(counts.get(a.className)||0)+1);
    saved=new Map(Object.entries(snapshot.classYears));
    if(!window.desk.dirty('years'))draft=new Map(saved);
    else for(const [name,g] of saved)if(!draft.has(name))draft.set(name,g);
    draw();filter();
  }
  by('save-years').onclick=()=>window.desk.publish('years',{classYears:Object.fromEntries(draft)});
  window.yearEditor={render,year,filter};
})();
