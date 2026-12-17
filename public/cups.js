(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const notices = new Map();
  let active = null, pending = null;
  let resultObserver;
  function trackResults() {
    const modal = byId('modal-results');
    modal.classList.add('cup-results');
    if (resultObserver) return;
    resultObserver = new MutationObserver(() => {
      if (!modal.classList.contains('hidden')) return;
      modal.classList.remove('cup-results');
      byId('cup-settlement')?.remove();
      resultObserver.disconnect();
      resultObserver = null;
    });
    resultObserver.observe(modal, {attributes:true, attributeFilter:['class']});
  }
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function join(id) {
    const cup = notices.get(id);
    if (!cup || cup.status !== 'waiting') return toast('这场杯赛已停止报名。');
    if (curRoom || race || pendingSolo || !document.querySelector('#screen-home:not(.hidden), #screen-lobby:not(.hidden)'))
      return toast('请先退出当前游戏或房间。');
    if (guestPending) return toast('请等待游客连接完成，再登录学生账号。');
    if (!studentAccount || guestMode) {
      accountPendingAction = () => {
        if (studentAccount && !guestMode) join(id);
        else toast('杯赛需要学生账号，游客不能参赛。');
      };
      openStudentLogin();
      byId('student-login-error').textContent = '请登录学生账号参赛，游客不能参加杯赛。';
      return;
    }
    if (cup.className && studentAccount.className !== cup.className)
      return toast('这场杯赛仅限' + cup.className + '参加。');
    if (pending !== null) return;
    if (send({type:'join_room', roomId:id})) {
      pending = id;
      setTimeout(() => { if (pending === id) pending = null; }, 5000);
    }
  }
  function standings(cup) {
    const box = el('div', null, 'cup-ranks');
    box.append(el('strong', '🏆 ' + cup.title + ' · 结算榜'));
    if (!cup.results?.length) box.append(el('p', '暂无成绩'));
    for (const r of cup.results || []) {
      const line = el('div');
      line.append(el('b', '第 ' + r.rank + ' 名'), el('span', r.name), el('b', r.points + ' 分'));
      box.append(line);
    }
    return box;
  }
  function refresh() {
    for (const screen of ['screen-home','screen-lobby']) {
      const host = byId(screen);
      if (!host) continue;
      let board = host.querySelector('.cup-board');
      if (!board) {
        board = el('aside', null, 'cup-board');
        board.setAttribute('aria-label','杯赛公屏');
        board.setAttribute('aria-live','polite');
        host.prepend(board);
      }
      board.replaceChildren();
      for (const cup of [...notices.values()].reverse()) {
        if (cup.status === 'finished') {
          const details = el('details');
          details.append(el('summary', '🏆 ' + cup.title + ' · 查看结算榜'), standings(cup));
          board.append(details);
        } else if (cup.status === 'waiting') {
          const btn = el('button');
          btn.type = 'button';
          btn.append(el('strong','🏆 ' + cup.title), el('span', [
            cup.className || '全校', cup.game === 'race' ? '赛车 '+(cup.laps||3)+' 圈' : '推塔',
            cup.textKind === 'zh' ? '中文' : '英文', '前 ' + cup.prizes.length + ' 名积分 ' + cup.prizes.join('/')
          ].join(' · ')), el('b','进入杯赛 →'));
          btn.onclick = () => join(cup.id);
          board.append(btn);
        }
      }
    }
  }
  function room(cup) {
    active = cup || null;
    byId('screen-room').classList.toggle('cup-room', !!active);
    byId('screen-race').classList.toggle('cup-live', !!active);
    byId('cup-wait')?.remove();
    if (!active) return;
    const line = el('div', null, 'cup-wait');
    line.id = 'cup-wait';
    if (cup.status === 'finished') line.append(standings(cup));
    else line.textContent = '🏆 ' + cup.title + ' · ' +
      (cup.status === 'countdown' ? '即将开赛' : cup.status === 'racing' ? '比赛中' : '已报名，等待老师开赛');
    byId('screen-room').querySelector('.room-actions').before(line);
  }
  window.CupBoard = {receive(m) {
    switch (m.type) {
      case 'welcome':
      case 'account_out':
        notices.clear();
        room(null);
        pending = null;
        refresh();
        break;
      case 'cup_announce':
        notices.delete(m.cup.id);
        notices.set(m.cup.id, m.cup);
        refresh();
        break;
      case 'cup_closed':
        if (notices.get(m.roomId)?.status !== 'finished') notices.delete(m.roomId);
        if (pending === m.roomId) pending = null;
        refresh();
        break;
      case 'cup_error':
        pending = null;
        toast(m.msg);
        break;
      case 'error':
        pending = null;
        break;
      case 'joined':
        pending = null;
        room(notices.get(m.roomId));
        break;
      case 'room':
        if (curRoom?.id === m.room.id) room(m.room.cup);
        break;
      case 'room_closed':
      case 'room_kicked':
        if (!m.roomId || active?.id === m.roomId) room(null);
        break;
      case 'race_start':
      case 'siege_start':
      case 'solo_start':
        resultObserver?.disconnect();
        resultObserver = null;
        byId('modal-results').classList.remove('cup-results');
        byId('cup-settlement')?.remove();
        byId('screen-race').classList.toggle('cup-live', !!curRoom?.cup);
        if (active && active.id === m.roomId) {
          notices.delete(m.roomId);
          refresh();
        }
        break;
      case 'race_end':
      case 'siege_end':
        if (curRoom?.cup && (!m.roomId || m.roomId === curRoom.id)) trackResults();
        break;
      case 'cup_result': {
        const cup = {...m.cup, status:'finished'};
        notices.delete(cup.id);
        notices.set(cup.id, cup);
        refresh();
        if (curRoom?.id !== cup.id) break;
        trackResults();
        room(cup);
        byId('cup-settlement')?.remove();
        const ranks = standings(cup);
        ranks.id = 'cup-settlement';
        byId('res-title').after(ranks);
        break;
      }
    }
  }};
})();
