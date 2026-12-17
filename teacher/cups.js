(() => {
  'use strict';
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  const panel = el('section', null, 'cup-paper');
  panel.id='cup-desk';
  const form = el('form'), list = el('div'), note = el('p');
  note.setAttribute('role', 'status');
  const heading = el('h3', '熊猫杯赛手账');
  const panda = el('img');
  panda.src = 'assets/lobby/panda-logo.svg';
  panda.alt = '';
  heading.prepend(panda);
  panel.append(heading, el('p','赛车按行驶距离和冲线时间排名，推塔按个人得分排名。仅给有打字成绩的参赛学生发奖。','hint'), form, note, list);
  function mount() {
    document.getElementById('rooms-panel')?.before(panel);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();

  function field(label, options) {
    const wrap = el('label', label);
    const input = el(options ? 'select' : 'input');
    for (const [value, name] of options || []) input.add(new Option(name, value));
    wrap.append(input);
    form.append(wrap);
    return input;
  }
  const title = field('杯赛标题');
  title.placeholder = '例如：周五打字挑战杯';
  title.required = true;
  title.maxLength=30;
  const game = field('项目', [['race','赛车'], ['siege','推塔']]);
  const laps = field('赛车圈数', [1,2,3,5,10].map(n=>[String(n),n+' 圈']));
  laps.value='3';
  game.onchange=()=>{laps.parentElement.hidden=game.value!=='race';};
  const kind = field('打字语言', [['zh','中文'], ['en','英文']]);
  const prizes = field('前 N 名积分（按名次用逗号分隔）');
  prizes.value = '30,20,10';
  const scope = field('参赛班级', [['','全校']]);
  const create = el('button', '创建并发布到公屏', 'cup-primary');
  form.append(create);
  function submit(data) {
    note.textContent = window.adminSend(data) === false ? '连接中断，请稍后重试。' : '请求已发送';
  }
  form.onsubmit = event => {
    event.preventDefault();
    if (scope.selectedIndex < 0) {
      note.textContent = '班级名单已更新，请重新选择参赛范围。';
      return scope.focus();
    }
    const parts = prizes.value.split(/[,，]/).map(s => s.trim());
    if (!title.value.trim()) {
      note.textContent = '请填写杯赛标题。';
      return title.focus();
    }
    if (!parts.every(s => /^\d+$/.test(s) && Number.isSafeInteger(Number(s)))) {
      note.textContent = '积分请填写非负整数，例如 30,20,10。';
      return prizes.focus();
    }
    submit({type:'admin_cup_create', title:title.value.trim(), game:game.value, laps:Number(laps.value),
      textKind:kind.value, prizes:parts.map(Number), className:scope.value});
  };
  const states = {waiting:'等待开赛', countdown:'倒计时', racing:'比赛中', finished:'已结束'};
  function entry(cup) {
    const row = el('article');
    row.append(el('strong', cup.title), el('span', [
      cup.game === 'race' ? '赛车 '+(cup.laps||3)+' 圈' : '推塔', cup.textKind === 'zh' ? '中文' : '英文',
      cup.className || '全校', cup.count + ' 人', states[cup.status],
      '积分 ' + cup.prizes.join(' / ')
    ].join(' · ')));
    function action(label, key) {
      const btn = el('button', label, key === 'start' ? 'cup-primary' : '');
      btn.onclick = () => {
        if (key === 'cancel' && !confirm('取消「' + cup.title + '」？')) return;
        submit({type:'admin_cup_' + key, roomId:cup.id});
      };
      row.append(btn);
    }
    if (cup.status === 'waiting') {
      action('重发公屏','announce');
      action('教师开赛','start');
    }
    if (cup.status !== 'finished') action('取消','cancel');
    else {
      const details = el('details');
      details.dataset.room = cup.id;
      details.append(el('summary','查看结果'));
      if (!cup.results?.length) details.append(el('p','暂无成绩'));
      for (const r of cup.results || []) details.append(el('div', '第 ' + r.rank + ' 名　' + r.name + '　' + r.points + ' 分'));
      row.append(details);
    }
    return row;
  }
  let lastClasses, lastCups;
  window.CupDesk = {receive(m) {
    if (m.type === 'cup_error') note.textContent = m.msg;
    if (m.type !== 'admin_data') return;
    if (Array.isArray(m.accounts)) {
      const names = [...new Set(m.accounts.map(a => a.className).filter(Boolean))].sort();
      const key = JSON.stringify(names);
      if (key !== lastClasses) {
        const old = scope.value;
        scope.replaceChildren(new Option('全校',''), ...names.map(n => new Option(n,n)));
        if (old) scope.value = old;
        lastClasses = key;
      }
    }
    const key = JSON.stringify(m.cups);
    if (!Array.isArray(m.cups) || lastCups === key) return;
    const open = new Set([...list.querySelectorAll('details[open]')].map(d => d.dataset.room));
    list.replaceChildren(...m.cups.map(entry));
    for (const d of list.querySelectorAll('details')) d.open = open.has(d.dataset.room);
    lastCups = key;
  }};
})();
