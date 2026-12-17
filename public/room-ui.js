(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const teams = {blue:'晨光', red:'赤砂'};
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  function button(label, click, disabled=false, cls='') {
    const el = node('button', 'ru-btn ' + cls, label);
    el.type = 'button'; el.onclick = click; el.disabled = disabled;
    return el;
  }
  let room, send, panel, summary, options, hint, search, input, pager, restart;
  let listing = null;
  const isHost = () => room.hostId === room.self.id;
  function mount() {
    panel = node('div','ru-panel');
    summary = node('div','ru-summary');
    options = node('div','ru-options');
    hint = node('div','ru-hint'); hint.setAttribute('role','status');
    search = node('form','ru-search');
    input = node('input','ru-query'); input.type = 'search'; input.maxLength = 32;
    input.placeholder = '姓名或房内编号'; input.setAttribute('aria-label','搜索房间成员');
    const submit = button('查找',null); submit.type = 'submit';
    search.onsubmit = e => { e.preventDefault(); request(0,input.value.trim()); };
    search.append(input,submit,button('全部名单',() => { input.value=''; request(0,''); }),
      button('收起',() => { listing=null; input.value=''; drawRoster(); }));
    pager = node('div','ru-pager');
    panel.append(summary,options,hint,search,pager);
    byId('rm-players').before(panel);
    restart = button('重开',() => {
      if (room && isHost() && window.confirm('结束本局并让全员回房重新准备？本局不计成绩。')) send('restart_room');
    },false,'ru-live');
    restart.title = '结束这局，全员回到原房间';
    document.querySelector('#screen-race .live-top-right').append(restart);
  }
  function clear() {
    room = listing = null;
    if (!panel) return;
    panel.hidden = restart.hidden = true;
    input.value = ''; pager.replaceChildren(); options.replaceChildren();
  }
  function render(next, action) {
    if (!panel) mount();
    if (room?.id !== next.id) clear();
    room = next; send = action;
    const waiting = room.status === 'waiting', host = isHost(), siege = room.game === 'siege';
    restart.hidden = !host || !['countdown','racing'].includes(room.status);
    panel.hidden = false;
    const {humans,ready,bots,blue,red} = room.counts;
    summary.replaceChildren(node('strong','', (siege?'推塔对战':'打字赛车 · '+(room.laps||3)+' 圈')+' · 房主 '+room.hostName),
      node('span','',`真人准备 ${ready}/${humans} · AI ${bots} · ${room.withBots?'自动补位':'手动补位'}`));
    options.replaceChildren();
    if (siege && waiting && !room.cup) {
      const sides = node('div','ru-row');
      sides.append(node('strong','','我的阵营'));
      for (const [team,name] of Object.entries(teams)) {
        const mine = team === room.self.team;
        const full = room.counts[team] >= Math.ceil(room.max/2);
        const choose = button(`${mine?'✓ ':''}${name} ${room.counts[team]} 人`, () => send('set_team',{team}),
          mine || full, 'ru-'+team);
        choose.setAttribute('aria-pressed', String(mine));
        sides.append(choose);
        if (host) sides.append(button(`＋${name} AI`,() => send('add_bot',{team}), full || room.count >= room.max));
      }
      if (host) sides.append(button('平衡阵营',() => send('balance_teams'),Math.abs(blue-red)<2));
      options.append(sides);
    }
    if (host && waiting) {
      const tools = node('div','ru-row');
      tools.append(button(room.locked?'解锁房间':'锁定房间',() => send('lock_room',{locked:!room.locked})),
        button(room.withBots?'关闭自动补位':'开启自动补位',() => send('set_auto_bots',{withBots:!room.withBots})));
      if (humans>32) tools.append(button(room.requireReady?'改为房主直接开局':'改为全员准备',
        () => send('set_ready_rule',{requireReady:!room.requireReady})));
      options.append(tools);
    }
    const rule = room.requireReady ? '全员准备后由房主开局' : '房主可直接开局';
    hint.textContent = waiting ? [rule, room.blocked, room.autoBots ? `开局补 ${room.autoBots} 名 AI` : '',
      siege?'换队后需重新准备':''].filter(Boolean).join(' · ') : room.status === 'finished' ? '本局已结束，稍后可重新准备。' : '';
    if(room.cup){
      hint.textContent=waiting?'教师统一开赛。':'';
      summary.replaceChildren(node('strong','',room.cup.title),node('span','',humans+' 人已报名'));
    }
    search.hidden = !room.large || !waiting;
    if (search.hidden) { listing=null; input.value=''; }
    // Large rooms default to the broadcast preview. Only refresh explicitly opened pages.
    if (listing) request(listing.page,listing.query);
    else drawRoster();
  }
  function request(page,query) {
    listing = {page,query};
    pager.replaceChildren(node('span','','正在查询…'));
    byId('rm-players').replaceChildren();
    send('room_players',{page,pageSize:24,query});
  }
  function setPlayersPage(message) {
    if (!listing || room?.id !== message.roomId || room.round !== message.round ||
        listing.query !== message.query || Math.min(listing.page,message.pages-1) !== message.page) return;
    listing = message; drawRoster();
  }
  function drawRoster() {
    pager.replaceChildren();
    const grid = byId('rm-players'); grid.classList.add('ru-roster');
    const players = listing ? listing.players : room.players;
    if (listing) {
      const {page,pages,total,query} = listing;
      pager.append(button('上一页',() => request(page-1,query),page===0),
        node('span','',`第 ${page+1}/${pages} 页 · ${total} 人`),button('下一页',() => request(page+1,query),page+1>=pages));
    }
    byId('rm-large-note').classList.toggle('hidden', !room.large || !!listing);
    const rows = players.map(member);
    if (!listing && !players.some(p => p.id === room.self.id)) rows.unshift(member(room.self));
    if (!rows.length) rows.push(node('span','ru-empty','没有找到匹配的成员'));
    grid.replaceChildren(...rows);
  }
  function member(p) {
    const me = p.id === room.self.id;
    const row = node('div','ru-member'+(me?' ru-me':''));
    const identity = node('div','ru-id');
    const role = [me?'我':'',p.id === room.hostId?'房主':'',p.bot?'AI':''].filter(Boolean);
    identity.append(node('strong','',p.name+(role.length?`（${role.join(' · ')}）`:'')),node('small','','#'+p.id));
    row.append(identity);
    if (p.team) row.append(node('span','ru-side ru-'+p.team,teams[p.team]));
    if (room.status === 'waiting') {
      row.append(node('span',p.ready?'ru-ready':'ru-wait',p.ready?'已准备':'未准备'));
      if (isHost() && !me) {
        const actions = node('div','ru-actions');
        if (p.bot) actions.append(button('移除 AI',() => send('remove_bot',{playerId:p.id})));
        else for (const [type,label] of [['transfer_host','转让'],['kick_player','移出']]) {
          actions.append(button(label,() => {
            const who = `${p.name}（#${p.id}）`;
            if (window.confirm(type==='transfer_host'?`将房主转让给 ${who}？`:`将 ${who} 移出房间？`)) send(type,{playerId:p.id});
          },false,type==='kick_player'?'ru-danger':''));
        }
        row.append(actions);
      }
    }
    return row;
  }
  window.RoomUI = {render,clear,setPlayersPage};
})();
