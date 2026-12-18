'use strict';

/* Farm in-scene UI: HUD, building panels and the floating typing task. The account handler still owns farm_update saves. */
(() => {
  let viewedFarm = null, neighbors = [], modal = null, hud = null, taskFloat = null, openId = '', lastStamp = '', bankAmount = 10, seedPick = 'carrot', marketPick = 'carrot', toolbelt = null;
  const cfg = () => window.farmConfig?.() || window.classroomConfig?.farm || {};
  const isGuest = () => typeof guestMode !== 'undefined' && guestMode;
  const petName = type => FarmRules.pets[type]?.name || '宠物';
  let pendingSteal = null;
  const $$ = id => document.getElementById(id);
  const SEEDS = [['pasture', '牧草'], ['carrot', '胡萝卜'], ['wheat', '小麦'], ['berry', '草莓']];
  const TITLES = { shop: '种子工具店', market: '收购站', bank: '农业银行', gate: '好友农场', house: '农舍' };
  function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function btn(label, fn, disabled, cls) { const b = h('button', 'btn small ' + (cls || ''), label); b.type = 'button'; b.disabled = !!disabled; b.onclick = fn; return b; }
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function icon(name) {
    const image = h('img', 'farm-icon'); image.alt=''; image.draggable=false;
    image.src = `assets/art/${name}.${name==='pasture'?'svg':'png'}`;
    return image;
  }
  window.FarmIcons = { create: icon };
  function row(title, sub, ...actions) {
    const r = h('div', 'fm-row'), t = h('div', 'fm-row-text');
    t.append(h('b', '', title)); if (sub) t.append(h('small', '', sub)); r.append(t, ...actions); return r;
  }
  function illustratedRow(key, title, sub, ...actions) { const r = row(title, sub, ...actions); r.prepend(icon(key)); return r; }
  function svgNode(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs || {})) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }


  function installStyle() {
    if ($$('farm-social-style')) return;
    const s = h('style'); s.id = 'farm-social-style';
    s.textContent = [
      '#farm-grid{display:none}.farm-fallback #farm-grid{display:grid;visibility:visible}.farm-seed-panel,.farm-growth-overview,.farm-social-panel,.farm-top,.farm-world-heading{display:none!important}',
      '.farm-hud{position:absolute;left:12px;top:12px;right:160px;z-index:4;display:flex;flex-wrap:wrap;gap:6px;pointer-events:none}.farm-hud>*{pointer-events:auto}',
      '.farm-chip{padding:5px 11px;border-radius:999px;background:#1f3a24;color:#fff;border:2px solid #ffd45a;font:700 12px/1.3 system-ui,sans-serif;white-space:nowrap}',
      'button.farm-chip{cursor:pointer}button.farm-chip:hover,button.farm-chip:focus-visible{background:#0f2414;outline:3px solid #ffd45a;outline-offset:1px}',
      '.farm-chip.alert{background:#8a2a1a;border-color:#ffe08a}',
      '.farm-modal{position:absolute;right:12px;top:56px;bottom:12px;width:min(350px,calc(100% - 24px));z-index:6;display:flex;flex-direction:column;background:#fffdf0;color:#1d2b1a;border:2px solid #2f5a34;border-radius:14px;box-shadow:0 8px 30px #0007}.farm-modal.hidden{display:none}',
      '.fm-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;background:#2f5a34;color:#fff;border-radius:11px 11px 0 0}.fm-head b{font-size:15px}.fm-head button{border:0;background:#fffdf0;color:#1d2b1a;font-weight:700;border-radius:8px;padding:4px 10px;cursor:pointer}',
      '.fm-body{padding:12px 14px;overflow:auto;display:grid;gap:8px;align-content:start}.fm-body h4{margin:6px 0 0;font-size:13px;color:#2f5a34}',
      '.fm-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:#f1f5e2;border:1px solid #b9c9a0;border-radius:9px}.fm-row.on{border:2px solid #e69a00;background:#fff4c8}',
      '.fm-row-text b{display:block;font-size:13px;color:#1d2b1a}.fm-row-text small{display:block;font-size:11px;color:#34462e}',
      '.fm-actions{display:flex;flex-wrap:wrap;gap:6px}',
      '.fm-body .btn{font-size:12px;padding:7px 10px;white-space:nowrap}.fm-body .btn:disabled{opacity:.5;cursor:not-allowed}.fm-body input{width:84px;padding:6px;border:2px solid #7d9467;border-radius:8px;background:#fff;color:#1d2b1a}',
      '.fm-note{font-size:12px;color:#34462e;margin:0}',
      '.farm-task-float{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);width:min(660px,calc(100% - 24px));z-index:7;padding:12px 16px 10px;background:#fffdf0;color:#1d2b1a;border:3px solid #ffb800;border-radius:14px;box-shadow:0 8px 30px #0007}.farm-task-float.hidden{display:none}',
      '.farm-task-float .ft-head{display:flex;justify-content:space-between;align-items:center;gap:10px}.farm-task-float h3{margin:0;font-size:15px;color:#2f5a34}',
      '.farm-task-float .type-text{font-size:24px;line-height:1.7;margin:8px 0;color:#6b7a5e;letter-spacing:1px}',
      '.farm-task-float .c-todo{color:#6b7a5e}.farm-task-float .c-done{color:#1d6b2a}.farm-task-float .c-cur{background:#ffe27a;color:#1d2b1a;border-bottom:3px solid #b87f00}.farm-task-float .c-shake{color:#c0392b}',
      '.farm-task-float .ghost-input{position:absolute;left:0;top:0;width:1px;height:1px;opacity:0}.farm-task-float small{font-size:12px;color:#34462e}',

    ].join('');
    document.head.append(s);
  }

  function ensureUI() {
    const board = $$('farm-board'); if (!board) return false;
    installStyle();
    if (!hud) { hud = h('div', 'farm-hud'); hud.setAttribute('aria-label', '农场状态'); board.append(hud); }
    if (!toolbelt) { toolbelt = h('div', 'farm-toolbelt'); toolbelt.setAttribute('role', 'toolbar'); toolbelt.setAttribute('aria-label', '农场工具'); board.append(toolbelt); }
    if (!modal) {
      modal = h('aside', 'farm-modal hidden'); modal.setAttribute('role', 'dialog'); board.append(modal);
      document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.isComposing || document.body.dataset.screen !== 'farm') return;
        if (farmWateringMode) window.toggleFarmWatering();
        if (openId) closeModal();
        else { window.minimizeFarmTask?.(); window.FarmWorld?.clearFocus?.(); }
      });
    }
    if (!taskFloat) {
      const old = $$('farm-task-panel'); old?.remove();
      taskFloat = h('div', 'farm-task-float hidden'); taskFloat.id = 'farm-task-panel';
      taskFloat.innerHTML = '<div class="ft-head"><h3 id="farm-task-title">照料作物</h3><button class="btn ghost small" type="button" onclick="minimizeFarmTask()">收起</button></div><div id="farm-text" class="type-text"></div><input id="farm-input" class="ghost-input" aria-label="农场打字输入区" autocomplete="off" autocapitalize="off" spellcheck="false"><small id="farm-task-status"></small>';
      board.append(taskFloat);
    }
    if (!ensureUI.wired && window.FarmWorld) {
      ensureUI.wired = true;
      window.FarmWorld.on({ hotspot: id => id==='mill'?openModal('market','warehouse'):openModal(id), focus: info => { if (info && info.plot !== undefined) hideModal(); } });
    }
    return true;
  }

  function openModal(id, target) {
    if (!ensureUI()) return;
    if (!taskFloat.classList.contains('hidden')) window.minimizeFarmTask?.();
    openId = id; lastStamp = ''; modal.replaceChildren(); modal.classList.remove('hidden'); modal.dataset.panel = id;
    if(id==='shop')window.playTone?.('shop');
    if (id === 'gate' && !isGuest() && !neighbors.length) window.farmAskNeighbors?.();
    renderModal();
    const body = modal.querySelector('.fm-body');
    if (body && target) {
      const node = body.querySelector(target === 'warehouse' ? '.fm-inventory' : '.fm-tool-shelf');
      if (node) body.scrollTop = node.offsetTop - body.offsetTop - 32;
    }
  }
  function hideModal() { openId = ''; modal?.classList.add('hidden'); } function closeModal() { hideModal(); if (window.FarmWorld?.getFocus?.().hot) window.FarmWorld.clearFocus(); }

  function renderHud(farm, view) {
    const mode = window.farmInputMode?.() || window.LearningContent?.mode?.() || 'zh';
    const stamp = JSON.stringify([farm.inventory?.pasture,farm.inventory?.carrot,farm.inventory?.wheat,farm.inventory?.berry,farm.fertilizer,farm.pet, view?.owner?.id, view?.owner?.name, isGuest(), typeof studentAccount !== 'undefined' && studentAccount?.name, farm.coins, farm.harvests, seedPick, farm.wateringCans, farm.wateringCanTier, farm.unlockedPlots, farmWateringMode, mode]);
    if (hud.dataset.stamp === stamp) return; hud.dataset.stamp = stamp;
    hud.replaceChildren();
    const owner = view ? (view.owner?.name || '同学') + ' 的农场' : (isGuest() ? '游客' : (typeof studentAccount !== 'undefined' && studentAccount?.name) || '同学') + ' 的农场';
    for (const [key, text] of [['house', owner], ['coin', String(Math.floor(farm.coins || 0))], ['harvest', String(Math.floor(farm.harvests || 0))]]) {
      const coinAction=key==='coin'&&!view;
      const chip = coinAction?btn('',()=>window.openCoinExchange?.('farm'),false,'farm-chip farm-coin-exchange'):h('span', 'farm-chip');
      chip.title=({house:'农场',coin:coinAction?'点击打开金币兑换':'金币',harvest:'收获次数'})[key];chip.setAttribute('aria-label',chip.title+' '+text);chip.append(icon(key), document.createTextNode(text));hud.append(chip);
    }
    if (!view) {
      const petButton = btn('', () => openModal('house'), false, 'farm-chip farm-pet-entry');
      petButton.append(icon(farm.pet?'pet-'+farm.pet:'pet'), document.createTextNode(farm.pet ? petName(farm.pet) + '看家' : '领养宠物'));
      petButton.setAttribute('aria-haspopup','dialog');
      hud.append(petButton);
    }
    if (view) hud.append(btn('返回我的农场', clearView, false, 'farm-chip alert'));
    else {
      const label = h('label', 'farm-chip farm-mode'); label.append(icon(mode));
      const select = h('select'); select.setAttribute('aria-label', '农场输入方式');
      for (const [value, text] of [['zh', '汉字'], ['en', '单词']]) { const option = h('option', '', text); option.value = value; select.append(option); }
      select.value = mode; select.onchange = () => { window.LearningContent?.setMode?.(select.value); if(typeof farmTask !== 'undefined' && farmTask) { toast('下次打字使用新模式，本次题目不变。'); $$('farm-input')?.focus(); } hud.dataset.stamp = ''; window.renderFarm?.(); };
      label.append(select); hud.append(label);
    }
    renderToolbelt(farm, view);
  }

  function renderToolbelt(farm, view) {
    toolbelt.replaceChildren(); if (view) { toolbelt.hidden = true; return; } toolbelt.hidden = false;
    const uses = Math.max(0, Number(farm.wateringCans) || 0), watering = typeof farmWateringMode !== 'undefined' && farmWateringMode;
    const items = [
      [seedPick, '种子', () => openModal('shop'), false],
      ['hoe', '开垦', () => openModal('shop','land'), farm.unlockedPlots >= 100],
      ['water', watering ? '浇水中' : '浇水', () => { hideModal(); window.toggleFarmWatering(); }, false],
      ['fertilizer', '肥料', () => openModal('shop','fertilizer'), false],
      ['warehouse', '仓库', () => openModal('market','warehouse'), false],
      ['chart', '行情', () => openModal('market'), false]
    ];
    for (const [key, label, action, disabled] of items) {
      const button = btn('', action, disabled, 'farm-tool' + (key === 'water' && watering ? ' active' : ''));
      button.title = key === 'water' ? (uses ? farmCanLabel(farm.wateringCanTier) + ' · 剩余 ' + uses + ' 次 · 浸湿 '+Math.round((cfg().waterDurationMs||300000)/60000)+' 分钟 · 生长 +'+(cfg().waterGrowthPercent??25)+'%' : '单格打字浇水 · 点击生长中的地块') : label;
      if (key === 'water') button.setAttribute('aria-pressed', String(watering));
      button.dataset.building=key==='warehouse'?'mill':key==='chart'?'market':key==='water'?'':'shop';
      button.setAttribute('aria-label', button.title); button.append(icon(key), h('span', '', label));
      const count = key === 'water' ? uses : key === 'warehouse' ? SEEDS.reduce((n,[s])=>n+(farm.inventory?.[s]||0),0) : key === 'fertilizer' ? farm.fertilizer : 0;
      if (count) button.append(h('em', '', count));
      toolbelt.append(button);
    }
  }

  function section(body, title) { body.append(h('h4', '', title)); }

  function renderShop(body, farm, off) {
    const c = cfg(), unlocked = farm.unlockedPlots ?? 1, uses = Math.max(0, Number(farm.wateringCans) || 0);
    section(body, '种子货架');
    const shelf = h('div', 'fm-seed-shelf');
    for (const [id, name] of SEEDS) {
      const pack = h('article', 'fm-seed-pack' + (seedPick === id ? ' selected' : '')); pack.dataset.crop = id;
      const art = h('div', 'fm-pack-art'); art.append(icon(id));
      pack.append(art, h('b', '', name), h('small', '', id==='pasture'?'免费种子':(c.cropPrices?.[id] ?? 0) + ' 金币 / 包'), h('small', '', id==='pasture'?'收获后每份卖 2 金币':'收成 ' + (c.cropYields?.[id] ?? 1) + ' 株'));
      pack.append(btn(seedPick === id ? '已选用' : '选种', () => { seedPick = id; window.selectCrop?.(id); lastStamp = ''; window.renderFarm?.(); }, !!viewedFarm || seedPick === id)); shelf.append(pack);
    }
    body.append(shelf);
    section(body, '土地与工具');
    const tools = h('div', 'fm-tool-shelf');
    tools.append(illustratedRow('land', '土地 ' + unlocked + ' / 100', unlocked >= 100 ? '已全部开垦' : '下一块 ' + FarmRules.landPrice(c, unlocked) + ' 金币', btn('开垦', () => window.farmBuy?.('plot', unlocked), off || unlocked >= 100)));
    const tier = farm.wateringCanTier ?? 0, price = FarmRules.upgradeCost(c, tier);
    tools.append(illustratedRow('water', '浇水壶 · 剩余 ' + uses + ' 次', farmCanLabel(tier) + ' · 10 次 / ' + (c.wateringCanPrice ?? 180) + ' 金币', btn('补充', () => window.farmBuy?.('wateringCan'), off)));
    if (price !== null) tools.append(illustratedRow('water-upgrade', '升级浇水壶 · ' + (tier+1)**2 + ' → ' + (tier+2)**2 + ' 格', '浸湿 '+Math.round((c.waterDurationMs??300000)/60000)+' 分钟 · 生长 +' + (c.waterGrowthPercent ?? 25) + '% · ' + price + ' 金币', btn('升级', () => window.farmBuy?.('wateringCanUpgrade'), off)));
    const sel = Number(window.farmSelectedIndex?.() || 0), plot = farm.plots?.[sel];
    tools.append(illustratedRow('fertilizer', '肥料 · ' + (farm.fertilizer || 0) + ' 袋', (c.fertilizerPrice ?? 18) + ' 金币 / 袋 · 生长 +' + (c.fertilizerBoostPercent ?? 20) + '% · 产量 +1', btn('购买', () => window.farmBuy?.('fertilizer'), off), btn('施肥', () => window.farmFertilizeSelected?.(), off || !(farm.fertilizer > 0) || !plot || !!plot.ripe || !!plot.fertilized)));
    body.append(tools);
  }

  function marketChart(quote, cropName, market) {
    const isStock = quote === market.stock;
    const history = (quote.history || []).slice(-7), figure = h('figure', 'fm-chalk-chart');
    const svg = svgNode('svg', { viewBox: '0 0 420 226', role: 'img', 'aria-label': cropName + '近七期价格折线图' });
    const values = history.map(p => Number(p.price));
    if (!values.length || values.some(v => !Number.isFinite(v))) { figure.append(h('p', '', '等待下一次行情更新')); return figure; }
    const low = Math.max(0, Math.floor(Math.min(...values) - 1)), step = Math.max(1, Math.ceil((Math.max(...values) + 1 - low) / 4)), high = low + step * 4;
    const X = i => 50 + i * 344 / Math.max(1, history.length - 1), Y = value => 169 - (value - low) / (high - low) * 132;
    svg.append(svgNode('text', { x: 12, y: 18, class: 'fm-chart-unit' }, isStock ? '金币 / 份' : '金币 / 株')); 
    for (let i = 0; i <= 4; i++) {
      const price = low + step * i, y = Y(price);
      svg.append(svgNode('path', { d: 'M49 ' + y + ' H399', class: 'fm-chart-grid' }), svgNode('text', { x: 39, y: y + 4, 'text-anchor': 'end' }, price));
    }
    const line = history.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.price).toFixed(1)).join(' ');
    svg.append(svgNode('path', { d: line + ' L' + X(history.length - 1) + ' 169 L50 169 Z', class: 'fm-chart-area' }));
    svg.append(svgNode('path', { d: line, class: 'fm-chart-line' }));
    svg.append(svgNode('path', { d: line, class: 'fm-chart-dust', transform: 'translate(.6 1.6)' }));
    history.forEach((point, i) => {
      const x = X(i), y = Y(point.price), today = i === history.length - 1;
      const dot = svgNode('circle', { cx: x, cy: y, r: today ? 5 : 3.5, class: today ? 'fm-chart-dot current' : 'fm-chart-dot' });
      dot.append(svgNode('title', {}, (point.date || '第 ' + (i + 1) + ' 期') + ' · ' + point.price + ' 金币')); svg.append(dot);
      svg.append(svgNode('text', { x, y: y - 12, 'text-anchor': 'middle', class: 'fm-chart-price' }, point.price));
      const label = today ? '当前' : (market.dayMs === 86400000 && point.date ? point.date.slice(5) : String(i - history.length + 1) + '期');
      svg.append(svgNode('text', { x, y: 192, 'text-anchor': 'middle', class: 'fm-chart-date' }, label));
    });
    svg.append(svgNode('text', { x: 220, y: 219, 'text-anchor': 'middle', class: 'fm-chart-unit' }, isStock ? '近七期合作社指数' : '近七期收购价 · 每期随农场日更新')); 
    figure.append(svg); return figure;
  }

  function renderMarket(body, farm, off) {
    const m = farm.market; if (!m) { body.append(h('p', 'fm-note', '市场暂未开张，稍后再来。')); return; }
    const board = h('section', 'fm-price-board'), tabs = h('div', 'fm-market-tabs'); tabs.setAttribute('aria-label', '选择行情作物');
    for (const [id, name] of SEEDS) {
      const tab = btn('', () => { marketPick = id; renderModal(); }, false, marketPick === id ? 'active' : '');
      tab.setAttribute('aria-pressed', String(marketPick === id)); tab.append(icon(id), document.createTextNode(name)); tabs.append(tab);
    }
    const [id, name] = SEEDS.find(s => s[0] === marketPick) || SEEDS[0], q = m.crops?.[id];
    const heading = h('h4', 'fm-board-title', '今日收购行情');
    // A pair of chalk wheat sprigs and a loose, double-stroked underline.
    const flourish = svgNode('svg', {viewBox:'0 0 320 41',class:'fm-chalk-flourish','aria-hidden':'true'});
    for (const mirrored of [false,true]) {
      flourish.append(svgNode('path',{transform:mirrored?'translate(320 0) scale(-1 1)':'',d:'M64 30Q38 28 12 6 M36 22Q23 25 18 17Q27 14 36 22 M43 25Q30 15 34 7Q43 10 43 25 M54 28Q47 16 52 11Q59 17 54 28 M23 14Q12 14 8 4Q20 5 23 14'}));
    }
    flourish.append(svgNode('path',{d:'M78 35Q162 30 243 36 M108 38Q164 34 218 38'}));
    heading.append(flourish); board.append(heading,tabs);
    if (q) {
      const previous = q.previousPrice ?? q.history?.at(-2)?.price ?? q.price, change = q.price - previous;
      const headline = h('div', 'fm-market-headline'), price = h('div'); price.append(h('strong', '', q.price), h('span', '', ' 金币 / 株'));
      const trend = h('span', 'fm-market-trend ' + (change > 0 ? 'up' : change < 0 ? 'down' : 'flat'));
      trend.append(icon(change > 0 ? 'up' : change < 0 ? 'down' : 'flat'), document.createTextNode(change ? (change > 0 ? '涨 ' : '跌 ') + Math.abs(change) + ' · ' + (Math.abs(change) / Math.max(1, previous) * 100).toFixed(1) + '%' : '与上期持平'));
      headline.append(price, trend); board.append(headline, marketChart(q, name, m));
    }
    board.append(h('small', 'fm-board-date', (m.date || '') + ' · 农场模拟行情')); body.append(board);
    section(body, '收获仓库');
    const inventory = h('div', 'fm-inventory');
    for (const [seed, title] of SEEDS) {
      const slot = btn('', () => { marketPick = seed; renderModal(); }, false, 'fm-inventory-slot' + (seed === marketPick ? ' selected' : ''));
      slot.setAttribute('aria-pressed', String(seed === marketPick));
      slot.append(icon(seed), h('b', '', title), h('span', '', (Number(farm.inventory?.[seed]) || 0) + ' 株')); inventory.append(slot);
    }
    body.append(inventory);
    const qty = Number(farm.inventory?.[id]) || 0, saleQty = Math.min(10000, qty), actions = h('div', 'fm-sale-actions');
    actions.append(h('p', 'fm-note', name + ' · ' + qty + ' 株可出售 · 共 ' + saleQty * (q?.price || 0) + ' 金币'));
    actions.append(btn('卖 1 株', () => window.farmSell?.(id, 1), off || !qty), btn(qty > 10000 ? '出售 10000 株' : '全部出售', () => window.farmSell?.(id, saleQty), off || !qty)); body.append(actions);
  }

  function renderBank(body, farm, off) {
    const bank = farm.bank || {}, m = farm.market, c = cfg();
    body.append(illustratedRow('bank', '储蓄 ' + Math.floor(bank.savings || 0) + ' 金币', '持仓 ' + Math.floor(bank.shares || 0) + ' 份' + (bank.pendingInterest ? ' · 待计息 ' + bank.pendingInterest : '')));
    if (m?.stock) {
      const board = h('section','fm-price-board');
      board.append(h('h4','fm-board-title','合作社指数 · ' + m.stock.price), marketChart(m.stock,'粮食合作社',m));
      body.append(board, h('p','fm-note','储蓄日利率 ' + ((Number(c.bankDailyRateBp) || 0) / 100).toFixed(2) + '%'));
    }
    const inp = h('input'); inp.type = 'number'; inp.min = '1'; inp.value = String(bankAmount); inp.setAttribute('aria-label', '存取或交易数量'); inp.oninput = () => { bankAmount = Number(inp.value) || 1; };
    body.append(row('数量', '', inp));
    const acts = h('div', 'fm-actions');
    for (const [a, label, dis] of [['deposit', '存入', false], ['withdraw', '取出', !(bank.savings > 0)], ['buyShare', '买入指数', !m?.stock], ['sellShare', '卖出指数', !(bank.shares > 0)]]) acts.append(btn(label, () => window.farmBank?.(a, Number(inp.value)), off || dis));
    body.append(acts);
  }

  function renderGate(body, farm, off, view) {
    if (view) body.append(row('正在参观 ' + (view.owner?.name || '同学'), farm.pet ? petName(farm.pet) + '正在守护作物' : '成熟的作物可以点地块偷取', btn('回我的农场', clearView)));
    if (isGuest()) { body.append(h('p', 'fm-note', '游客体验不能访问同班同学，登录学生账号后可以来串门。')); return; }
    body.append(illustratedRow('gate', '同班同学', neighbors.length ? neighbors.length + ' 位' : '暂无', btn('刷新', () => window.farmAskNeighbors?.())));
    for (const s of neighbors) body.append(illustratedRow('house', s.name || '同学', s.className || '同班', btn('去看看', () => { window.send?.({ type: 'farm_visit', targetId: s.id }); })));
  }

  function renderHouse(body, farm, off, view) {
    const c = cfg(), inv = farm.inventory || {};
    section(body, '看家宠物');
    const guard = FarmRules.pets[farm.pet];
    const status = h('p', 'fm-note farm-pet-status', guard ? guard.name + '在看家，拦截概率 ' + guard.guard + '%。' : '宠物有机会拦住偷菜的同学。已领养的宠物可免费切换。');
    status.setAttribute('role', 'status');
    body.append(status);
    if (view) return;
    const shelf = h('div', 'farm-pet-shelf');
    for (const [type, {name, price, guard, rarity}] of Object.entries(FarmRules.pets).sort((a,b) => a[1].price - b[1].price)) {
      const active = farm.pet === type, owned = inv.pets?.includes(type);
      const action = active ? '摸一摸' : owned ? '换它看家' : '领养';
      const cost = active ? '看家中' : owned ? '免费切换' : price + ' 金币';
      const protection = '拦截 ' + guard + '%';
      const card = btn('', () => {
        if (active) { closeModal(); window.FarmWorld?.greetPet?.(); }
        else window.farmBuy?.('pet', type);
      }, !owned && !active && farm.coins < price, 'farm-pet-card');
      card.dataset.pet = type;
      card.setAttribute('aria-label', [name, rarity, protection, cost, action].join('，'));
      if (active) card.setAttribute('aria-current', 'true');
      const face = icon('pet-'+type);face.classList.add('farm-pet-face');
      face.setAttribute('aria-hidden', 'true');
      card.append(face, h('b','',name), h('small','farm-pet-rarity',rarity), h('small','',protection), h('small','',cost), h('span','farm-pet-action',action));
      shelf.append(card);
    }
    body.append(shelf);
    section(body, '农舍装扮');
    body.append(illustratedRow('skin', '自然皮肤', inv.skins?.includes('nature') ? '已拥有' : (c.skinPrice ?? 100) + ' 金币', btn(inv.skins?.includes('nature') ? '已拥有' : '购买', () => window.farmBuy?.('skin', undefined, 'nature'), off || inv.skins?.includes('nature'))));
  }

  function renderModal() {
    if (!modal || !openId) return;
    const farm = window.activeFarm?.() || window.currentFarmSave?.(); if (!farm) return;
    const view = viewedFarm, off = !!view || (isGuest() && openId === 'bank');
    const focusedPet = modal.contains(document.activeElement) && document.activeElement.dataset.pet;
    modal.setAttribute('aria-label', TITLES[openId] || '农场');
    const oldScroll = modal.querySelector('.fm-body')?.scrollTop || 0;
    modal.replaceChildren();
    const head = h('div', 'fm-head'); const title = h('b', 'fm-title'); title.append(icon(openId), document.createTextNode(TITLES[openId] || '农场')); head.append(title);
    const close = h('button', '', '关闭'); close.type = 'button'; close.onclick = closeModal; head.append(close);
    const body = h('div', 'fm-body');
    if (off && openId !== 'gate' && openId !== 'house') body.append(h('p', 'fm-note', view ? '参观时不能改动同学的农场。' : '登录学生账号后可使用农业银行。'));
    ({ shop: renderShop, market: renderMarket, bank: renderBank, gate: renderGate, house: renderHouse }[openId])?.(body, farm, off, view);
    modal.append(head, body); body.scrollTop = oldScroll;
    if (focusedPet) body.querySelector('[data-pet="' + focusedPet + '"]')?.focus({preventScroll:true});
  }

  // One deadline for the next plant, including while the student is in
  // another game. No polling, no badge based on a visited classmate's crop.
  let harvestTimer=0;
  function refreshHarvest(farm=window.ownFarmSave?.()){
    clearTimeout(harvestTimer);
    const now=window.farmClock(),config=cfg();
    let ripe=0,next=Infinity;
    for(const plot of (farm?.plots||[]).slice(0,farm?.unlockedPlots??1)){
      if(!plot)continue;
      const stage=window.farmStageInfo(plot,now,config);
      if(stage.ready)ripe++;
      else if(stage.readyAt>now)next=Math.min(next,stage.readyAt-now);
    }
    if(Number.isFinite(next))harvestTimer=setTimeout(()=>refreshHarvest(),Math.min(2147483000,next+60));
    for(const button of document.querySelectorAll('[data-nav="farm"],.th-farm .game-card')){
      button.classList.toggle('action-ready',ripe>0);button.dataset.ripe=ripe+' 块可收获';
      button.setAttribute('aria-label',ripe?'打字农场 · '+ripe+' 块地可收获':'打字农场');
    }
  }
  function renderFarmSocial(farm, view) {
    if (!farm || !ensureUI()) return;
    renderHud(farm, view);
    refreshHarvest();
    if (!openId) return;
    const stamp = JSON.stringify([farm.coins, farm.inventory, farm.bank, farm.market, farm.unlockedPlots, farm.wateringCans, farm.wateringCanTier, farm.fertilizer, farm.skin, farm.pet, view ? view.owner?.id : 0, neighbors.length, seedPick, typeof farmWateringMode !== 'undefined' && farmWateringMode, window.farmSelectedIndex?.()]);
    if (stamp !== lastStamp) { lastStamp = stamp; renderModal(); }
  }

  function getViewedFarm() { return viewedFarm; }
  function clearView() {
    viewedFarm = null; pendingSteal = null;
    closeModal(); window.renderFarm?.();
  }

  function trySteal(index) {
    const plot = viewedFarm?.farm.plots?.[index];
    if (!plot || plot.stolen > 0 || isGuest() || pendingSteal !== null) return;
    const targetId = viewedFarm.owner.id;
    if (send({type:'farm_steal', targetId, index})) pendingSteal = index;
  }

  function handleFarmSocialMessage(message) {
    window.farmNetworkFeedback?.(message);
    if (message.type === 'account_error') pendingSteal = null;
    if (message.type === 'farm_neighbors') { neighbors = Array.isArray(message.students) ? message.students : []; lastStamp = ''; if (openId === 'gate') renderModal(); return true; }
    if (message.type === 'farm_visit') {
      if (!message.owner || !message.farm) return true;
      window.cancelFarmTask?.(); pendingSteal = null;
      viewedFarm = { owner: message.owner, farm: message.farm, serverNow: message.serverNow || Date.now(), clientReceivedAt: Date.now() };
      closeModal(); window.renderFarm?.(); toast('已进入 ' + (message.owner.name || '同学') + ' 的农场。'); return true;
    }
    if (message.type === 'farm_update' && viewedFarm &&
        (message.targetId == null || message.targetId === viewedFarm.owner.id) &&
        (message.target || message.blocked === true || message.amount > 0)) {
      const target = message.target || viewedFarm.farm;
      const index = message.index ?? pendingSteal;
      pendingSteal = null;
      if (!message.target && message.amount > 0 && target.plots?.[index]) target.plots[index].stolen = message.amount;
      viewedFarm = { ...viewedFarm, farm: target, serverNow: message.serverNow || message.save?.serverNow || Date.now(), clientReceivedAt: Date.now() };
      window.renderFarm?.();
      if (message.blocked === true) {
        window.FarmWorld?.greetPet?.(true);
        if (!message.msg) toast(petName(target.petType || target.pet) + '守住了这茬作物，已进入偷菜冷却。');
      }
    }
    if (message.type === 'farm_update' && message.msg) { toast(message.msg); return false; }
    return false;
  }

  function resetSession() {
    refreshHarvest(null);
    viewedFarm = null; pendingSteal = null; neighbors = []; bankAmount = 10; seedPick = 'carrot'; marketPick = 'carrot'; if (hud) hud.dataset.stamp = ''; closeModal(); lastStamp = ''; }
  window.FarmSocial = { refreshHarvest, petName, getViewedFarm, trySteal, renderFarmSocial, resetSession, openModal, closeModal, clearView };
  window.handleFarmSocialMessage = handleFarmSocialMessage;
  window.addEventListener('learning-mode-change', () => { if (hud) hud.dataset.stamp = ''; window.renderFarm?.(); });

})();
