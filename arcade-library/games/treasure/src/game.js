(() => {
'use strict';

// =====================================================================
//  Constants & small helpers
// =====================================================================
const TILE = 36, COLS = 36, ROWS = 20, W = COLS * TILE, H = ROWS * TILE;
const UI_FONT = '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", sans-serif';
const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif';
const STORAGE_KEY = 'campus-gold-save-v1';
const STICKER_RADIUS = 158;
const STICKER_COOLDOWN = 10;
const STICKER_STUN = 2.6;
const HEAL_AMOUNT = 35;
const EXTRACT_TIME = 2.2;

const $ = (sel, root = document) => root.querySelector(sel);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const fmt = n => Math.round(n).toLocaleString('zh-CN');
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const pad2 = n => String(n).padStart(2, '0');
const formatTime = sec => {
  const s = Math.max(0, Math.ceil(sec));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
};
const formatDuration = sec => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}分${pad2(s % 60)}秒`;
};

function rr(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
function centerOf(c, r) { return { x: (c + 0.5) * TILE, y: (r + 0.5) * TILE }; }

// =====================================================================
//  Rarity, items, containers, upgrades, enemies
// =====================================================================
const RARITY_ORDER = ['red', 'gold', 'purple', 'blue', 'green', 'white'];
const RARITY = {
  red:    { label: '红', full: '红品', color: '#ff4d5f', ink: '#b3142a' },
  gold:   { label: '金', full: '金品', color: '#ffb92e', ink: '#9b6500' },
  purple: { label: '紫', full: '紫品', color: '#b97aff', ink: '#7134c6' },
  blue:   { label: '蓝', full: '蓝品', color: '#4aa8ff', ink: '#1768c4' },
  green:  { label: '绿', full: '绿品', color: '#3ddc84', ink: '#168548' },
  white:  { label: '白', full: '白品', color: '#e8eefb', ink: '#69758f' },
};

const makePool = (rarity, list) => list.map(([name, emoji, value]) => ({ name, emoji, value, rarity }));
const ITEM_POOL = {
  red: makePool('red', [
    ['校长亲笔假条', '📝', 12000],
    ['保研录取通知书', '🎓', 15000],
    ['传说满分答题卡', '💯', 11000],
    ['小卖部终身VIP卡', '💳', 18000],
    ['匿名情书', '💌', 13000],
    ['期末绝密考卷', '🔐', 14000],
    ['校园锦鲤护身符', '🧧', 10000],
  ]),
  gold: makePool('gold', [
    ['国家奖学金证书', '🏅', 5200],
    ['食堂隐藏菜单', '🍱', 4200],
    ['校园网无限速账号', '🌐', 3800],
    ['限量版球鞋', '👟', 4600],
    ['教授推荐信', '📜', 5500],
    ['打饭不手抖券', '🥄', 4000],
    ['奶茶自由月卡', '🧋', 4800],
  ]),
  purple: makePool('purple', [
    ['学霸笔记', '📒', 2100],
    ['社团社长聘书', '📋', 1800],
    ['机械键盘', '⌨️', 2400],
    ['降噪蓝牙耳机', '🎧', 2600],
    ['一卡通余额', '🪪', 1700],
    ['演唱会门票', '🎫', 2800],
    ['健身房年卡', '🏋️', 1500],
  ]),
  blue: makePool('blue', [
    ['四六级耳机', '📻', 700],
    ['高数参考答案', '📖', 900],
    ['充电宝', '🔋', 650],
    ['篮球', '🏀', 600],
    ['零食大礼包', '🍿', 800],
    ['宿舍小风扇', '🌀', 550],
    ['奶茶兑换券', '🧋', 500],
  ]),
  green: makePool('green', [
    ['辣条大礼包', '🌶️', 180],
    ['快乐水', '🥤', 150],
    ['作业本', '📓', 120],
    ['中性笔芯', '🖊️', 100],
    ['老坛酸菜面', '🍜', 220],
    ['小卖部塑料袋', '🛍️', 80],
    ['校园地图', '🗺️', 90],
  ]),
  white: makePool('white', [
    ['草稿纸', '📄', 30],
    ['粉笔头', '🖍️', 20],
    ['梧桐落叶', '🍂', 10],
    ['空笔芯', '✏️', 15],
    ['食堂餐巾纸', '🧻', 25],
    ['橡皮屑', '🧽', 10],
    ['过期小票', '🧾', 35],
  ]),
};

// Multipliers relative to the map's base loot odds.
const CONTAINER_TYPES = {
  D: { rolls: [1, 2], time: 1.0, emoji: '🪑', name: '课桌',   mult: { red: 1.0,  gold: 1.0,  purple: 1.0,  blue: 1.0,  green: 1.0,  white: 1.0  } },
  L: { rolls: [1, 2], time: 1.2, emoji: '🗄️', name: '储物柜', mult: { red: 1.2,  gold: 1.4,  purple: 1.4,  blue: 1.2,  green: 0.9,  white: 0.6  } },
  B: { rolls: [1, 2], time: 1.3, emoji: '📚', name: '书架',   mult: { red: 1.1,  gold: 1.6,  purple: 1.7,  blue: 1.1,  green: 0.7,  white: 0.4  } },
  S: { rolls: [2, 3], time: 1.1, emoji: '🛒', name: '货架',   mult: { red: 1.0,  gold: 1.3,  purple: 1.2,  blue: 1.3,  green: 1.1,  white: 0.7  } },
  T: { rolls: [1, 1], time: 0.7, emoji: '🗑️', name: '垃圾桶', mult: { red: 0.15, gold: 0.25, purple: 0.4,  blue: 0.8,  green: 1.3,  white: 2.0  } },
  V: { rolls: [2, 3], time: 2.0, emoji: '🔐', name: '保险柜', mult: { red: 6.0,  gold: 4.5,  purple: 2.2,  blue: 0.8,  green: 0.25, white: 0.05 } },
};

const capacityFor = lvl => 10 + 2 * lvl;
const maxHpFor = lvl => 100 + 10 * lvl;
const healsFor = lvl => 1 + lvl;
const UPGRADES = {
  bag: {
    name: '书包扩容', icon: '🎒', max: 4, costs: [800, 2400, 5200, 10000],
    desc: lvl => `背包容量：${capacityFor(lvl)} → ${capacityFor(lvl + 1)} 格`,
  },
  shoes: {
    name: '风火轮跑鞋', icon: '👟', max: 4, costs: [600, 1800, 4000, 8000],
    desc: lvl => `移动速度 +${lvl * 5}% → +${(lvl + 1) * 5}%，冲刺更省力`,
  },
  luck: {
    name: '锦鲤幸运笔', icon: '🖊️', max: 4, costs: [1000, 3000, 6500, 12000],
    desc: lvl => `幸运等级 Lv.${lvl} → Lv.${lvl + 1}，更容易出红 / 金 / 紫`,
  },
  clinic: {
    name: '校医室VIP', icon: '🩹', max: 3, costs: [600, 1800, 4200],
    desc: lvl => `生命上限 ${maxHpFor(lvl)} → ${maxHpFor(lvl + 1)}，创可贴 ${healsFor(lvl)} → ${healsFor(lvl + 1)} 张`,
  },
};
const UPGRADE_ORDER = ['bag', 'shoes', 'luck', 'clinic'];

const ENEMY_TYPES = {
  dean: {
    name: '教导主任', emoji: '👨‍🏫', speed: 98, sight: 168, damage: 18, memory: 2.2, color: '#ff5a6e',
    lines: ['站住！哪个班的？', '来我办公室一趟！', '作业写完了吗？', '后门怎么又没关！'],
  },
  teacher: {
    name: '班主任', emoji: '👩‍🏫', speed: 90, sight: 156, damage: 16, memory: 2.4, color: '#ff845c',
    lines: ['你在这鬼鬼祟祟干嘛？', '明天叫你家长来！', '早读迟到，走廊罚站！'],
  },
  auntie: {
    name: '打饭阿姨', emoji: '🧑‍🍳', speed: 112, sight: 152, damage: 17, memory: 2.2, color: '#ffad3b',
    lines: ['同学，手怎么这么抖？', '阿姨给你多打一勺！', '别跑！饭还没打完！'],
  },
  guard: {
    name: '保安大叔', emoji: '👮', speed: 103, sight: 172, damage: 20, memory: 2.5, color: '#58a9ff',
    lines: ['同学，学生证看一下！', '站住！别跑！', '这么晚还在学校？'],
  },
  librarian: {
    name: '图书管理员', emoji: '👩‍💼', speed: 86, sight: 176, damage: 18, memory: 2.3, color: '#bd7cff',
    lines: ['安静！', '借书证呢？', '书看完放回原位！'],
  },
  nerd: {
    name: '卷王学长', emoji: '🤓', speed: 109, sight: 160, damage: 15, memory: 2.4, color: '#67e08f',
    lines: ['这题都不会？', '走，去自习室！', '你绩点多少啊？'],
  },
  nightAuntie: {
    name: '宿管阿姨', emoji: '👵', speed: 113, sight: 172, damage: 18, memory: 2.3, color: '#ff86b3',
    lines: ['几点了还不睡！', '哪个寝室的？', '查寝！快开门！'],
  },
  pe: {
    name: '体育老师', emoji: '🏃‍♂️', speed: 142, sight: 186, damage: 21, memory: 2.5, color: '#ff6b4a',
    lines: ['再跑两圈！', '立定！', '体能这么差还想摸金？'],
  },
  dancer: {
    name: '广场舞领队', emoji: '💃', speed: 114, sight: 174, damage: 19, memory: 2.2, color: '#ff5cc8',
    lines: ['小伙子，来跳一段！', '音乐走起！', '别踩我音响！'],
  },
};

const LUCK_MULT = luck => ({
  red: 1 + 0.45 * luck,
  gold: 1 + 0.35 * luck,
  purple: 1 + 0.20 * luck,
  blue: 1 + 0.08 * luck,
  green: Math.max(0.4, 1 - 0.07 * luck),
  white: Math.max(0.3, 1 - 0.12 * luck),
});

// =====================================================================
//  The five maps (36 x 20 tiles)
//  # wall   . floor   P spawn   E exit   D/L/B/S/T/V containers
// =====================================================================
const MAPS = [
  {
    id: 'teach', name: '教学楼', subtitle: '早八逃生', emoji: '🏫',
    difficulty: 1, levelTag: '新手', timeLimit: 240, accent: '#4aa8ff',
    iconBg: 'linear-gradient(135deg, #2c5ea8, #63adff)',
    blurb: '早八铃还没响，教室里全是没写完的作业和……正在巡楼的教导主任。',
    tip: '房间多、走廊宽，物资点密集，适合第一次摸金。',
    containerNames: { D: '课桌', L: '储物柜', V: '讲台保险盒' },
    containerVisuals: {},
    exitNames: ['前门', '后门'],
    lootWeights: { red: 0.5, gold: 2.5, purple: 8, blue: 21, green: 35, white: 33 },
    rows: [
      '####################################',
      '#..........##..........##..........#',
      '#.D........##.D......L.##.D.....D..#',
      '#......D...##..........##..........#',
      '#..........##......D...##..........#',
      '#........L.##..........##........L.#',
      '####..###########..#########..######',
      '#.....L............................#',
      '#E...............P................E#',
      '#................................T.#',
      '####..###########..#########..######',
      '#..........##..........##..........#',
      '#.D.....L..##.D......L.##.D......L.#',
      '#..........##..........##..........#',
      '#..........##..........##..........#',
      '#...D......##...D......##....D.....#',
      '#T.........##..........##..........#',
      '#..........##..........##.........T#',
      '#..........##........V.##..........#',
      '####################################',
    ],
    enemies: [
      { type: 'dean', route: [[3, 8], [3, 3], [8, 3], [8, 8], [14, 8], [14, 3], [19, 3], [19, 8], [25, 8], [25, 3], [32, 3], [32, 8], [25, 8], [19, 8]] },
      { type: 'teacher', route: [[30, 14], [25, 14], [25, 17], [19, 17], [19, 12], [14, 12], [14, 17], [8, 17], [8, 12], [3, 12], [3, 17], [8, 17], [14, 17], [19, 12], [25, 12], [30, 17], [33, 14], [30, 14]] },
    ],
    palette: { floor: '#f3e8d3', floorAlt: '#ecdfc7', line: 'rgba(92,70,40,.075)', wall: '#31527f', wallTop: '#517dae', wallShadow: '#1c3353', label: 'rgba(42,64,100,.20)' },
    zones: [
      { c: 1, r: 1, w: 10, h: 5, color: 'rgba(90,170,255,.08)' },
      { c: 13, r: 1, w: 10, h: 5, color: 'rgba(255,160,90,.08)' },
      { c: 25, r: 1, w: 10, h: 5, color: 'rgba(120,215,160,.08)' },
      { c: 1, r: 7, w: 34, h: 3, color: 'rgba(255,205,110,.14)' },
      { c: 1, r: 11, w: 10, h: 7, color: 'rgba(255,160,90,.07)' },
      { c: 13, r: 11, w: 10, h: 7, color: 'rgba(120,215,160,.07)' },
      { c: 25, r: 11, w: 10, h: 7, color: 'rgba(90,170,255,.07)' },
    ],
    labels: [
      { c: 6, r: 3.4, text: '高一(1)班', size: 16 },
      { c: 18, r: 3.4, text: '高一(2)班', size: 16 },
      { c: 30, r: 3.4, text: '高一(3)班', size: 16 },
      { c: 6, r: 14.6, text: '高二(1)班', size: 16 },
      { c: 18, r: 14.6, text: '高二(2)班', size: 16 },
      { c: 30, r: 14.6, text: '高二(3)班', size: 16 },
    ],
  },
  {
    id: 'canteen', name: '食堂', subtitle: '干饭风云', emoji: '🍜',
    difficulty: 2, levelTag: '普通', timeLimit: 240, accent: '#ff9843',
    iconBg: 'linear-gradient(135deg, #b84a24, #ff9a4a)',
    blurb: '饭点刚过，后厨的保险柜还没锁，打饭阿姨的勺子已经饥渴难耐。',
    tip: '货架多、物资肥，但阿姨的嗓门和脚程都不是盖的。',
    containerNames: { D: '餐桌', L: '餐具柜', S: '货架', V: '食堂保险柜' },
    containerVisuals: { D: '🍽️' },
    exitNames: ['食堂正门', '后厨后门'],
    lootWeights: { red: 0.9, gold: 3.8, purple: 10.5, blue: 23, green: 33, white: 28.8 },
    rows: [
      '####################################',
      '#.........S..........S..#..........#',
      '#..D..............D.....#.S..S..S.L#',
      '#..................................#',
      '#...............................V..#',
      '#.............D.......T.#..S.......#',
      '#.......................#..........#',
      '#.......................#.T........#',
      '#..D..............D......###########',
      '#..................................#',
      '#E..........P.....................E#',
      '#........................###########',
      '#.......................#.S.S.S.S..#',
      '#........D..........D...#..........#',
      '#.......................#.........V#',
      '#..................................#',
      '#T.................................#',
      '#.......................#...S.....L#',
      '#.......................#..........#',
      '####################################',
    ],
    enemies: [
      { type: 'auntie', route: [[27, 3], [24, 3], [17, 3], [8, 3], [8, 8], [16, 10], [24, 10], [32, 10], [32, 15], [24, 15], [16, 15]] },
      { type: 'guard', route: [[6, 16], [18, 16], [24, 15], [30, 15], [30, 10], [24, 10], [24, 9], [16, 9], [8, 9], [4, 6], [8, 16]] },
    ],
    palette: { floor: '#f8e4c7', floorAlt: '#f1d7b3', line: 'rgba(120,62,24,.075)', wall: '#8a452f', wallTop: '#b26246', wallShadow: '#56281a', label: 'rgba(110,58,28,.22)' },
    zones: [
      { c: 1, r: 1, w: 23, h: 18, color: 'rgba(255,255,255,.10)' },
      { c: 25, r: 1, w: 10, h: 7, color: 'rgba(110,160,200,.14)' },
      { c: 25, r: 12, w: 10, h: 7, color: 'rgba(96,130,180,.12)' },
    ],
    labels: [
      { c: 12, r: 3.4, text: '🍜 就餐区', size: 20 },
      { c: 30, r: 4.3, text: '后厨', size: 17 },
      { c: 30, r: 16.2, text: '仓库', size: 17 },
    ],
  },
  {
    id: 'library', name: '图书馆', subtitle: '静音区', emoji: '📚',
    difficulty: 3, levelTag: '进阶', timeLimit: 270, accent: '#b97aff',
    iconBg: 'linear-gradient(135deg, #50306a, #9a62d8)',
    blurb: '图书馆的静音区，连翻书都嫌吵。书架深处藏着珍本，也藏着一位对规则有执念的管理员。',
    tip: '书架区紫色以上物资更多，但书库迷宫是保安的主场。',
    containerNames: { D: '自习桌', L: '存包柜', B: '书架', V: '珍本柜' },
    containerVisuals: {},
    exitNames: ['消防通道', '图书馆后门'],
    lootWeights: { red: 1.7, gold: 6.2, purple: 15, blue: 25, green: 29, white: 23.1 },
    rows: [
      '####################################',
      '#...........##.........##..........#',
      '#.D.....D...##B...B...B##.D....D...#',
      '#...........##.........##..........#',
      '#...........##.........##..........#',
      '#.D.....D...##..B......##.D....D...#',
      '#...........##.........##..........#',
      '#...........##........V##..........#',
      '####..###########..#########..######',
      '#................P.................#',
      '#E...L.........................T..E#',
      '#....B.........B........B..........#',
      '#...######...######...######.......#',
      '#......B........B........B.........#',
      '#...######...######...######.......#',
      '#......B........B..................#',
      '#...######...######...######.....T.#',
      '#.........V..............B.........#',
      '#........B.........................#',
      '####################################',
    ],
    enemies: [
      { type: 'librarian', route: [[4, 3], [4, 9], [17, 9], [17, 4], [17, 2], [17, 9], [28, 9], [28, 3], [28, 7], [28, 9], [17, 9], [4, 9]] },
      { type: 'guard', route: [[2, 11], [30, 11], [30, 17], [2, 17], [2, 11]] },
      { type: 'nerd', route: [[33, 9], [24, 10], [10, 10], [4, 10], [10, 10], [24, 10], [33, 9]] },
    ],
    palette: { floor: '#e8d6b8', floorAlt: '#e0cba9', line: 'rgba(82,52,28,.075)', wall: '#4d3158', wallTop: '#75487c', wallShadow: '#2f1c39', label: 'rgba(70,40,55,.20)' },
    zones: [
      { c: 1, r: 1, w: 11, h: 7, color: 'rgba(255,180,80,.10)' },
      { c: 14, r: 1, w: 9, h: 7, color: 'rgba(180,120,255,.13)' },
      { c: 25, r: 1, w: 10, h: 7, color: 'rgba(90,170,255,.10)' },
      { c: 1, r: 9, w: 34, h: 2, color: 'rgba(255,255,255,.14)' },
    ],
    labels: [
      { c: 6.5, r: 3.4, text: '自习区 A', size: 16 },
      { c: 18.5, r: 3.4, text: '📚 书架区', size: 16 },
      { c: 30, r: 3.4, text: '电子阅览', size: 16 },
      { c: 18, r: 15.5, text: '书 库 迷 宫', size: 25, weight: 900, color: 'rgba(70,40,55,.13)' },
    ],
  },
  {
    id: 'dorm', name: '宿舍楼', subtitle: '深夜查寝', emoji: '🛏️',
    difficulty: 4, levelTag: '困难', timeLimit: 270, accent: '#ff7a9c',
    iconBg: 'linear-gradient(135deg, #2c4474, #6186cd)',
    blurb: '熄灯后的宿舍楼，走廊里只剩下查寝的手电光。每一扇门后，都可能有一份惊喜或一顿训话。',
    tip: '房间小而密，一旦被堵在屋里就很难受。优先找带锁的宿管值班柜。',
    containerNames: { D: '书桌', L: '衣柜', S: '零食架', V: '宿管保险柜' },
    containerVisuals: { S: '🍿' },
    exitNames: ['宿舍大门', '围墙缺口'],
    lootWeights: { red: 2.6, gold: 8.2, purple: 17, blue: 25, green: 26.5, white: 20.7 },
    rows: [
      '####################################',
      '#........##.......##.......##......#',
      '#.D...L..##.D...L.##.L.....##.D..L.#',
      '#........##.......##.......##......#',
      '#........##.......##.......##......#',
      '#........##.S.....##S......##......#',
      '#........##.......##.......##......#',
      '#......T.##.......##......V##.....T#',
      '####..#######..########..######..###',
      '#....V.............................#',
      '#E...............P................E#',
      '####..#######..########..######..###',
      '#........##.......##.......##......#',
      '#.D...L..##.D...L.##.D...L.##.D....#',
      '#........##.......##.......##......#',
      '#........##.......##.......##......#',
      '#.S......##.......##S......##.S....#',
      '#........##.......##.......##....L.#',
      '#........##......T##.......##......#',
      '####################################',
    ],
    enemies: [
      { type: 'nightAuntie', route: [[4, 5], [4, 9], [16, 9], [16, 3], [24, 3], [24, 9], [32, 9], [32, 5], [24, 5], [24, 9], [16, 9], [4, 9], [4, 5]] },
      { type: 'guard', route: [[32, 16], [32, 9], [24, 9], [24, 16], [16, 16], [16, 9], [4, 9], [4, 16], [4, 9], [16, 9], [16, 16], [24, 16], [24, 9], [32, 9], [32, 16]] },
      { type: 'dean', route: [[32, 4], [24, 9], [24, 4], [16, 4], [16, 9], [4, 9], [4, 4], [4, 9], [16, 9], [24, 9], [32, 9], [32, 4]] },
    ],
    palette: { floor: '#dbe8f4', floorAlt: '#cfdfee', line: 'rgba(46,80,124,.08)', wall: '#304b7b', wallTop: '#5176b3', wallShadow: '#1c3056', label: 'rgba(39,74,126,.14)' },
    zones: [
      { c: 1, r: 9, w: 34, h: 2, color: 'rgba(255,255,255,.20)' },
    ],
    labels: [
      { c: 5, r: 4.1, text: '401', size: 28 },
      { c: 14.5, r: 4.1, text: '402', size: 28 },
      { c: 23.5, r: 4.1, text: '403', size: 28 },
      { c: 32, r: 4.1, text: '404', size: 28 },
      { c: 5, r: 15.4, text: '301', size: 28 },
      { c: 14.5, r: 15.4, text: '302', size: 28 },
      { c: 23.5, r: 15.4, text: '303', size: 28 },
      { c: 32, r: 15.4, text: '304', size: 28 },
    ],
  },
  {
    id: 'field', name: '操场 · 午夜', subtitle: '校运会前夜', emoji: '🏟️',
    difficulty: 5, levelTag: '地狱', timeLimit: 240, accent: '#ffb84d',
    iconBg: 'linear-gradient(135deg, #173a57, #2b6f8f)',
    blurb: '午夜十二点，操场的大灯还亮着。体育老师在夜跑，广场舞领队在调试音响，而你的书包还能再装一点。',
    tip: '场地开阔、视线极好，被体育老师盯上就是一场八百米体测。保险箱多，风险也高。',
    containerNames: { D: '长椅', L: '器材柜', S: '小卖部推车', V: '器材室保险箱' },
    containerVisuals: {},
    exitNames: ['操场铁门', '看台出口'],
    lootWeights: { red: 4.2, gold: 10.8, purple: 19, blue: 24.5, green: 23.5, white: 18 },
    rows: [
      '####################################',
      '#.........#..............#.........#',
      '#.L....L..#..............#.L....L..#',
      '#.........#..............#.........#',
      '#.........#..............#.........#',
      '#........V#..............#V........#',
      '####..#####..............####..#####',
      '#.............S....................#',
      '#.T.........#...####...#...........#',
      '#...D...........####.....T.........#',
      '#E................................E#',
      '#...........#........S.#.......D...#',
      '#................................T.#',
      '####..####...D...P........####..####',
      '#.S..S...#................#......V.#',
      '#T.....L.#................#........#',
      '#..S.....#................#.L...L..#',
      '#........#................#.T......#',
      '#........#................#........#',
      '####################################',
    ],
    enemies: [
      { type: 'pe', route: [[2, 3], [2, 8], [5, 10], [10, 12], [12, 12], [12, 7], [17, 7], [24, 7], [24, 12], [30, 12], [30, 8], [28, 8], [28, 3], [30, 8], [30, 12], [24, 12], [24, 7], [17, 7], [12, 7], [12, 12], [10, 12], [5, 10], [2, 8], [2, 3]] },
      { type: 'guard', route: [[2, 17], [2, 15], [4, 12], [10, 12], [14, 12], [20, 12], [30, 12], [33, 14], [33, 17], [28, 18], [28, 12], [20, 12], [14, 12], [10, 12], [4, 12], [2, 15]] },
      { type: 'dancer', route: [[32, 16], [28, 12], [31, 8], [26, 7], [21, 7], [13, 7], [8, 7], [5, 12], [10, 12], [20, 12], [30, 12], [31, 8], [32, 16]] },
    ],
    palette: { floor: '#1d2c40', floorAlt: '#192739', line: 'rgba(150,200,255,.055)', wall: '#091322', wallTop: '#3a628f', wallShadow: '#040a14', label: 'rgba(190,220,255,.26)' },
    zones: [
      { c: 1.35, r: 7.1, w: 33.3, h: 5.8, type: 'track', radius: 1.8, lanes: 4, fill: 'rgba(224,96,72,.22)', stroke: 'rgba(255,170,150,.35)', lane: 'rgba(255,190,170,.18)' },
      { c: 4.6, r: 7.95, w: 26.8, h: 4.1, type: 'field', radius: 0.1, fill: 'rgba(38,178,112,.20)', stroke: 'rgba(130,255,200,.30)', line: 'rgba(170,255,220,.25)' },
    ],
    labels: [
      { c: 5, r: 3.2, text: '⚙️ 器材室', size: 15, color: 'rgba(205,230,255,.35)' },
      { c: 30, r: 3.2, text: '🛠️ 器材室', size: 15, color: 'rgba(205,230,255,.35)' },
      { c: 4.5, r: 16.1, text: '🍿 小卖部', size: 15, color: 'rgba(205,230,255,.35)' },
      { c: 30.5, r: 16.1, text: '📦 储物间', size: 15, color: 'rgba(205,230,255,.35)' },
      { c: 18, r: 10.5, text: '午 夜 操 场', size: 24, color: 'rgba(200,235,255,.12)' },
    ],
  },
];

// =====================================================================
//  Save data
// =====================================================================
function defaultSave() {
  return {
    coins: 0,
    totalExtracted: 0,
    raids: 0,
    extractions: 0,
    bestHaul: 0,
    cleared: [],
    upgrades: { bag: 0, shoes: 0, luck: 0, clinic: 0 },
    muted: false,
    selectedMap: 'teach',
  };
}
function normalizeSave(raw) {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const out = base;
  for (const k of ['coins', 'totalExtracted', 'raids', 'extractions', 'bestHaul']) {
    if (Number.isFinite(raw[k]) && raw[k] >= 0) out[k] = raw[k];
  }
  if (Array.isArray(raw.cleared)) out.cleared = [...new Set(raw.cleared.filter(id => MAPS.some(m => m.id === id)))];
  if (raw.upgrades && typeof raw.upgrades === 'object') {
    for (const key of UPGRADE_ORDER) {
      const lvl = Number(raw.upgrades[key]);
      if (Number.isFinite(lvl)) out.upgrades[key] = clamp(Math.floor(lvl), 0, UPGRADES[key].max);
    }
  }
  out.muted = !!raw.muted;
  if (MAPS.some(m => m.id === raw.selectedMap)) out.selectedMap = raw.selectedMap;
  return out;
}
function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeSave(JSON.parse(raw)) : defaultSave();
  } catch (e) {
    return defaultSave();
  }
}
function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(save)); } catch (e) { /* private mode / file restrictions */ }
}
let save = loadSave();

function isUnlocked(mapId) {
  const idx = MAPS.findIndex(m => m.id === mapId);
  if (idx <= 0) return true;
  return save.cleared.includes(MAPS[idx - 1].id);
}
function nextMapOf(mapId) {
  const idx = MAPS.findIndex(m => m.id === mapId);
  return idx >= 0 && idx < MAPS.length - 1 ? MAPS[idx + 1] : null;
}

// =====================================================================
//  Loot math
// =====================================================================
function rarityWeights(cfg, ctype, luck) {
  const mult = CONTAINER_TYPES[ctype].mult;
  const lm = LUCK_MULT(luck);
  const out = {};
  for (const r of RARITY_ORDER) out[r] = cfg.lootWeights[r] * mult[r] * lm[r];
  return out;
}
function containerOdds(cfg, ctype, luck) {
  const w = rarityWeights(cfg, ctype, luck);
  let total = 0;
  for (const r of RARITY_ORDER) total += w[r];
  const out = {};
  for (const r of RARITY_ORDER) out[r] = total > 0 ? (w[r] / total) * 100 : 0;
  return out;
}
function mapOdds(cfg, luck) {
  const counts = {};
  for (const row of cfg.rows) {
    for (const ch of row) {
      if (CONTAINER_TYPES[ch]) counts[ch] = (counts[ch] || 0) + 1;
    }
  }
  const out = {};
  for (const r of RARITY_ORDER) out[r] = 0;
  let containerCount = 0;
  for (const [ctype, count] of Object.entries(counts)) {
    const odds = containerOdds(cfg, ctype, luck);
    for (const r of RARITY_ORDER) out[r] += odds[r] * count;
    containerCount += count;
  }
  if (containerCount > 0) for (const r of RARITY_ORDER) out[r] /= containerCount;
  return out;
}
function rollRarity(cfg, ctype, luck) {
  const w = rarityWeights(cfg, ctype, luck);
  let total = 0;
  for (const r of RARITY_ORDER) total += w[r];
  let roll = Math.random() * total;
  for (const r of RARITY_ORDER) {
    roll -= w[r];
    if (roll <= 0) return r;
  }
  return 'white';
}
function rollLootItem(cfg, ctype, luck) {
  return pick(ITEM_POOL[rollRarity(cfg, ctype, luck)]);
}
function pctText(p) {
  if (!(p > 0)) return '0%';
  if (p < 0.1) return '<0.1%';
  return `${p.toFixed(1)}%`;
}
function starsHtml(n) {
  return `<span class="stars">${'★'.repeat(n)}<span class="off">${'★'.repeat(5 - n)}</span></span>`;
}

// =====================================================================
//  DOM refs & runtime state
// =====================================================================
const dom = {
  stage: $('#stage'), canvas: $('#game'), hud: $('#hud'),
  bagDrawer: $('#bagDrawer'), pauseModal: $('#pauseModal'),
  lobby: $('#lobby'), resultOverlay: $('#resultOverlay'), modal: $('#modal'), modalCard: $('#modalCard'),
  statCoins: $('#statCoins'), statTotal: $('#statTotal'), statExtract: $('#statExtract'), statBest: $('#statBest'),
  soundBtn: $('#soundBtn'), soundIcon: $('#soundIcon'), helpBtn: $('#helpBtn'), shopBtn: $('#shopBtn'),
  mapList: $('#mapList'), mapDetail: $('#mapDetail'),
  hpFill: $('#hpFill'), hpText: $('#hpText'), staminaFill: $('#staminaFill'), healText: $('#healText'),
  hudMapName: $('#hudMapName'), hudTimer: $('#hudTimer'),
  bagMini: $('#bagMini'), bagCount: $('#bagCount'), bagValue: $('#bagValue'),
  hudBagBtn: $('#hudBagBtn'), hudPauseBtn: $('#hudPauseBtn'),
  alertBanner: $('#alertBanner'),
  extractBar: $('#extractBar'), extractText: $('#extractText'), extractFill: $('#extractFill'),
  toasts: $('#toasts'), prompt: $('#prompt'), promptText: $('#promptText'),
  skillSticker: $('#skillSticker'), stickerCdText: $('#stickerCdText'), stickerProgress: $('#stickerProgress'),
  healSkill: $('#healSkill'), healCount: $('#healCount'),
  bagCloseBtn: $('#bagCloseBtn'), bagDrawerCount: $('#bagDrawerCount'), bagDrawerValue: $('#bagDrawerValue'),
  bagGrid: $('#bagGrid'), bagEmpty: $('#bagEmpty'),
  pauseResumeBtn: $('#pauseResumeBtn'), pauseBagBtn: $('#pauseBagBtn'),
  pauseRestartBtn: $('#pauseRestartBtn'), pauseAbandonBtn: $('#pauseAbandonBtn'),
};

const ctx = dom.canvas.getContext('2d');
const RENDER_SCALE = 2;
let run = null;
let uidCounter = 0;
const ui = { selectedMapId: MAPS.some(m => m.id === save.selectedMap) ? save.selectedMap : 'teach', modal: null };
const state = { mode: 'lobby', paused: null }; // mode: lobby | playing | ended ; paused: null | 'bag' | 'menu'
const keys = new Set();
const audio = { ctx: null };

// =====================================================================
//  Audio (tiny WebAudio synth; no external files)
// =====================================================================
function ensureAudio() {
  try {
    if (!audio.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audio.ctx = new AC();
    }
    if (audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
    return audio.ctx;
  } catch (e) {
    return null;
  }
}
function tone(freq, dur, opts = {}) {
  if (save.muted) return;
  const ac = ensureAudio();
  if (!ac) return;
  try {
    const { type = 'sine', vol = 0.05, delay = 0, to = null } = opts;
    const t = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.015, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  } catch (e) { /* audio is optional */ }
}
function sfx(name, arg) {
  if (save.muted) return;
  switch (name) {
    case 'click': tone(620, 0.05, { type: 'triangle', vol: 0.03 }); break;
    case 'start':
      tone(440, 0.09, { type: 'triangle', vol: 0.045 });
      tone(660, 0.14, { type: 'triangle', vol: 0.045, delay: 0.08 });
      break;
    case 'loot': {
      const order = ['white', 'green', 'blue', 'purple', 'gold', 'red'];
      const idx = Math.max(0, order.indexOf(arg));
      const notes = [523, 659, 784, 988, 1175, 1319];
      for (let i = 0; i <= idx; i++) tone(notes[i], 0.11, { type: 'triangle', vol: 0.04, delay: i * 0.055 });
      if (idx >= 4) tone(notes[idx] * 2, 0.18, { type: 'sine', vol: 0.022, delay: 0.3 });
      break;
    }
    case 'alert':
      tone(880, 0.08, { type: 'square', vol: 0.035 });
      tone(1100, 0.12, { type: 'square', vol: 0.035, delay: 0.11 });
      break;
    case 'hit': tone(150, 0.2, { type: 'sawtooth', vol: 0.07, to: 70 }); break;
    case 'stun':
      tone(520, 0.18, { type: 'sine', vol: 0.055, to: 170 });
      tone(900, 0.12, { type: 'triangle', vol: 0.04, delay: 0.04, to: 300 });
      break;
    case 'heal': [523, 659, 784].forEach((f, i) => tone(f, 0.14, { type: 'sine', vol: 0.045, delay: i * 0.07 })); break;
    case 'extract': [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.055, delay: i * 0.09 })); break;
    case 'fail': [392, 330, 262, 196].forEach((f, i) => tone(f, 0.24, { type: 'sawtooth', vol: 0.04, delay: i * 0.13 })); break;
    case 'buy':
      tone(988, 0.08, { type: 'triangle', vol: 0.045 });
      tone(1319, 0.14, { type: 'triangle', vol: 0.045, delay: 0.08 });
      break;
    case 'deny': tone(160, 0.14, { type: 'square', vol: 0.035 }); break;
    case 'drop': tone(300, 0.08, { type: 'sine', vol: 0.04, to: 180 }); break;
    case 'search':
      tone(420, 0.07, { type: 'sine', vol: 0.03 });
      tone(520, 0.08, { type: 'sine', vol: 0.03, delay: 0.07 });
      break;
    default: break;
  }
}
function updateSoundUI() {
  dom.soundIcon.textContent = save.muted ? '🔇' : '🔊';
}
function toggleSound() {
  save.muted = !save.muted;
  persist();
  updateSoundUI();
  if (!save.muted) sfx('click');
}

// =====================================================================
//  Lobby rendering
// =====================================================================
function mapCardHtml(m, idx) {
  const unlocked = isUnlocked(m.id);
  const cleared = save.cleared.includes(m.id);
  const prev = idx > 0 ? MAPS[idx - 1] : null;
  const selected = ui.selectedMapId === m.id;
  const odds = mapOdds(m, save.upgrades.luck);
  let side;
  if (!unlocked) side = `<span class="map-tag locked">🔒 未解锁</span><small>通关「${esc(prev.name)}」后开放</small>`;
  else if (cleared) side = `<span class="map-tag done">✅ 已通关</span><small>可重复摸金</small>`;
  else side = `<span class="map-tag open">✨ 可进入</span><small>${idx === 0 ? '从这开始' : '新地图已开放'}</small>`;
  return `
    <button type="button" class="map-card${selected ? ' selected' : ''}${unlocked ? '' : ' locked'}" data-map="${m.id}" aria-pressed="${selected}" style="--accent:${m.accent};--icon-bg:${m.iconBg}">
      <span class="map-icon">${m.emoji}</span>
      <span class="map-info">
        <span class="map-title"><b>${esc(m.name)}</b><em>· ${esc(m.subtitle)}</em></span>
        <span class="map-meta">
          ${starsHtml(m.difficulty)}
          <span class="meta-dot"></span><span>👮 ×${m.enemies.length}</span>
          <span class="meta-dot"></span><span class="meta-red">红品 ${pctText(odds.red)}</span>
          <span class="meta-dot"></span><span>⏱ ${formatTime(m.timeLimit)}</span>
        </span>
      </span>
      <span class="map-side">${side}</span>
    </button>`;
}
function previewItemHtml(item) {
  return `<span class="preview-item r-${item.rarity}"><span>${item.emoji}</span>${esc(item.name)}</span>`;
}
function renderMapDetail() {
  const idx = MAPS.findIndex(m => m.id === ui.selectedMapId);
  const m = MAPS[Math.max(0, idx)];
  const unlocked = isUnlocked(m.id);
  const cleared = save.cleared.includes(m.id);
  const prev = idx > 0 ? MAPS[idx - 1] : null;
  const odds = mapOdds(m, save.upgrades.luck);
  const previews = [ITEM_POOL.red[(idx * 2) % ITEM_POOL.red.length], ITEM_POOL.red[(idx * 2 + 1) % ITEM_POOL.red.length]];
  const barSegments = RARITY_ORDER.map(r => `<i style="width:${odds[r].toFixed(3)}%;background:${RARITY[r].color}"></i>`).join('');
  const oddsGrid = RARITY_ORDER.map(r => `
    <div class="odds-cell r-${r}"><span class="dot"></span>${RARITY[r].label}品<b>${pctText(odds[r])}</b></div>`).join('');
  const cta = unlocked
    ? `<button class="btn primary lg" id="startRaidBtn" type="button">🚀 进入摸金</button>`
    : `<button class="btn lg" type="button" disabled>🔒 先通关「${esc(prev.name)}」</button>`;
  let note;
  if (!unlocked) note = `通关「${esc(prev.name)} · ${esc(prev.subtitle)}」并成功撤离后解锁。`;
  else if (save.cleared.includes('field')) note = '五张地图全部通关！接下来是刷红品和冲最佳纪录的时间。';
  else if (cleared) note = '这张图已经通关，可以继续来刷更好的物资。';
  else if (idx === 0) note = '第一次摸金？先搜几间教室熟悉一下，别太贪心。';
  else note = '新地图已开放：小心这里的老师，也别忘了带够背包。';

  dom.mapDetail.innerHTML = `
    <div class="detail-top">
      <div class="detail-icon" style="background:${m.iconBg}">${m.emoji}</div>
      <div>
        <h3>${esc(m.name)}</h3>
        <p>${esc(m.subtitle)} · ${esc(m.levelTag)}</p>
      </div>
    </div>
    <p class="detail-blurb">${esc(m.blurb)}</p>
    <div class="detail-tags">
      <span class="dtag">${'★'.repeat(m.difficulty)}${'☆'.repeat(5 - m.difficulty)}</span>
      <span class="dtag">⏱ ${formatTime(m.timeLimit)} 后封锁</span>
      <span class="dtag">👮 ×${m.enemies.length}</span>
      <span class="dtag red">🔴 红品 ${pctText(odds.red)}</span>
    </div>
    <div class="detail-odds">
      <div class="detail-odds-head"><span>综合物资概率</span><span>幸运 Lv.${save.upgrades.luck} 已计入</span></div>
      <div class="odds-bar">${barSegments}</div>
      <div class="odds-grid">${oddsGrid}</div>
    </div>
    <div class="detail-preview">
      <h4>🔴 红品预览 · 摸到就是过年</h4>
      <div class="preview-items">${previews.map(previewItemHtml).join('')}</div>
    </div>
    <p class="detail-blurb" style="font-size:12px;color:#6c5a40;">💡 ${esc(m.tip)}</p>
    <div class="detail-record">
      <span>🏆 你的最佳带出 <b>¥${fmt(save.bestHaul)}</b></span>
      <span>📦 当前背包 <b>${capacityFor(save.upgrades.bag)} 格</b></span>
    </div>
    <div class="detail-cta">
      ${cta}
      <p class="detail-note${unlocked ? '' : ' lock'}">${note}</p>
    </div>`;
}
function renderLobby() {
  dom.statCoins.textContent = fmt(save.coins);
  dom.statTotal.textContent = `¥${fmt(save.totalExtracted)}`;
  dom.statExtract.textContent = `${save.extractions} / ${save.raids}`;
  dom.statBest.textContent = `¥${fmt(save.bestHaul)}`;
  updateSoundUI();
  dom.mapList.innerHTML = MAPS.map(mapCardHtml).join('');
  renderMapDetail();
}

// =====================================================================
//  Modals (shop / help)
// =====================================================================
function shopModalHtml() {
  const items = UPGRADE_ORDER.map(key => {
    const u = UPGRADES[key];
    const lvl = save.upgrades[key];
    const maxed = lvl >= u.max;
    const cost = maxed ? 0 : u.costs[lvl];
    const afford = save.coins >= cost;
    const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('');
    const btn = maxed
      ? `<button class="btn buy" type="button" disabled>已满级</button>`
      : `<button class="btn buy" type="button" data-buy="${key}" ${afford ? '' : 'disabled'}>🪙 ${fmt(cost)}</button>`;
    return `
      <div class="shop-item">
        <div class="shop-icon">${u.icon}</div>
        <div class="shop-info">
          <h4>${esc(u.name)} <small>Lv.${lvl} / ${u.max}</small></h4>
          <p>${maxed ? '已达到最高等级。' : esc(u.desc(lvl))}</p>
          <div class="pips">${pips}</div>
        </div>
        ${btn}
      </div>`;
  }).join('');
  return `
    <div class="modal-head">
      <div>
        <p class="eyebrow">校园小卖部 · 只收校园币</p>
        <h2>🛒 装备升级</h2>
      </div>
      <button class="icon-btn" type="button" data-close-modal aria-label="关闭">✕</button>
    </div>
    <div class="modal-coins"><span>🪙 当前校园币</span><b>${fmt(save.coins)}</b></div>
    <div class="shop-list">${items}</div>
    <p class="modal-note">升级永久生效。校园币来自每次成功撤离带出的物资价值；被抓或超时，背包里的东西就全没了。</p>`;
}
function helpModalHtml() {
  return `
    <div class="modal-head">
      <div>
        <p class="eyebrow">摸金校尉速成班</p>
        <h2>❓ 玩法说明</h2>
      </div>
      <button class="icon-btn" type="button" data-close-modal aria-label="关闭">✕</button>
    </div>
    <ol class="help-steps">
      <li><span><b>选一张地图进校门。</b>每张图都有封锁倒计时，时间一到还没撤离就算失败。</span></li>
      <li><span><b>靠近物资点按 E 搜索。</b>搜索时别乱动，搜到的东西会自动装进书包；被老师打到会打断搜索。</span></li>
      <li><span><b>书包满了就按 Tab 整理。</b>打开背包时游戏会暂停，点物品右上角的 ✕ 可以丢掉便宜货。</span></li>
      <li><span><b>老师看到你会一路追。</b>按空格丢出表情包，可以让附近老师懵圈 ${STICKER_STUN.toFixed(1)} 秒；按 Q 用创可贴回血。</span></li>
      <li><span><b>跑到发光的撤离点站稳 ${EXTRACT_TIME.toFixed(1)} 秒</b>就能带出全部物资。被抓或超时，背包里的东西全部充公。</span></li>
      <li><span><b>首次成功撤离会解锁下一张地图。</b>带出的价值会变成校园币，去小卖部升级书包、跑鞋、幸运笔和校医室 VIP。</span></li>
    </ol>
    <div class="help-rarity">
      <span style="margin-right:4px;">物资等级：</span>
      <span class="rpill r-red">红</span><i>›</i><span class="rpill r-gold">金</span><i>›</i>
      <span class="rpill r-purple">紫</span><i>›</i><span class="rpill r-blue">蓝</span><i>›</i>
      <span class="rpill r-green">绿</span><i>›</i><span class="rpill r-white">白</span>
      <span style="margin-left:4px;color:#a9bbd9;">越靠左越值钱</span>
    </div>
    <div class="help-actions">
      <button class="btn sm" type="button" data-close-modal>知道了，开摸！</button>
      <button class="btn sm danger" type="button" id="resetSaveBtn">清空本地存档</button>
    </div>
    <p class="modal-note">建议使用电脑键盘游玩：WASD / 方向键移动，Shift 冲刺，E 搜索，空格表情包，Q 创可贴，Tab 背包，Esc 暂停。</p>`;
}
function renderModal() {
  if (!ui.modal) return;
  dom.modalCard.innerHTML = ui.modal === 'shop' ? shopModalHtml() : helpModalHtml();
}
function openModal(kind) {
  ui.modal = kind;
  dom.modal.classList.remove('hidden');
  renderModal();
}
function closeModal() {
  ui.modal = null;
  dom.modal.classList.add('hidden');
  dom.modalCard.innerHTML = '';
}
function buyUpgrade(key) {
  const u = UPGRADES[key];
  if (!u) return;
  const lvl = save.upgrades[key];
  if (lvl >= u.max) { sfx('deny'); return; }
  const cost = u.costs[lvl];
  if (save.coins < cost) { sfx('deny'); return; }
  save.coins -= cost;
  save.upgrades[key] = lvl + 1;
  persist();
  sfx('buy');
  renderLobby();
  renderModal();
}
function resetSave() {
  if (!window.confirm('确定要清空所有存档吗？校园币、升级和地图解锁进度都会消失。')) return;
  save = defaultSave();
  persist();
  ui.selectedMapId = 'teach';
  closeModal();
  renderLobby();
  sfx('click');
}

// =====================================================================
//  Toasts & raid banner
// =====================================================================
function toast(html, opts = {}) {
  const el = document.createElement('div');
  el.className = `toast${opts.rarity ? ` r-${opts.rarity}` : ''}${opts.tone ? ` ${opts.tone}` : ''}`;
  el.innerHTML = html;
  dom.toasts.appendChild(el);
  while (dom.toasts.children.length > 6) dom.toasts.firstElementChild.remove();
  const duration = opts.duration || 2300;
  window.setTimeout(() => {
    el.classList.add('out');
    window.setTimeout(() => el.remove(), 260);
  }, duration);
}
function toastItem(item) {
  toast(`<span class="t-emoji">${item.emoji}</span><span>${esc(item.name)}</span><span class="t-val">+¥${fmt(item.value)}</span>`, { rarity: item.rarity, duration: 2600 });
}
function showRaidBanner(title, sub) {
  const old = dom.stage.querySelector('.raid-banner');
  if (old) old.remove();
  const el = document.createElement('div');
  el.className = 'raid-banner';
  el.innerHTML = `<b>${esc(title)}</b><span>${esc(sub)}</span>`;
  dom.stage.appendChild(el);
  window.setTimeout(() => el.remove(), 3000);
}

// =====================================================================
//  Raid setup
// =====================================================================
function parseMap(cfg) {
  const containers = [];
  const exits = [];
  let spawn = { x: 17.5 * TILE, y: 9.5 * TILE };
  for (let r = 0; r < ROWS; r++) {
    const row = cfg.rows[r];
    for (let c = 0; c < COLS; c++) {
      const ch = row[c];
      if (ch === 'P') {
        spawn = { x: (c + 0.5) * TILE, y: (r + 0.5) * TILE };
      } else if (ch === 'E') {
        exits.push({ x: (c + 0.5) * TILE, y: (r + 0.5) * TILE, col: c, row: r });
      } else if (CONTAINER_TYPES[ch]) {
        const base = CONTAINER_TYPES[ch];
        containers.push({
          id: `c${r}-${c}-${ch}`,
          type: ch,
          col: c, row: r,
          x: (c + 0.5) * TILE, y: (r + 0.5) * TILE,
          name: (cfg.containerNames && cfg.containerNames[ch]) || base.name,
          emoji: (cfg.containerVisuals && cfg.containerVisuals[ch]) || base.emoji,
          rolls: base.rolls,
          searchTime: base.time,
          opened: false,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
  }
  return { containers, exits, spawn };
}
function makeEnemy(ec, index) {
  const def = ENEMY_TYPES[ec.type];
  const first = ec.route[0];
  const route = ec.route.map(([c, r]) => ({ c, r, x: (c + 0.5) * TILE, y: (r + 0.5) * TILE }));
  return {
    ...def,
    id: index,
    type: ec.type,
    x: (first[0] + 0.5) * TILE,
    y: (first[1] + 0.5) * TILE,
    r: 10,
    face: 1,
    route,
    wp: route.length > 1 ? 1 : 0,
    state: 'patrol',
    path: [],
    repathT: 0,
    wait: 0.25 + Math.random() * 0.4,
    stun: 0,
    attackCd: 0,
    bubble: '',
    bubbleT: 0,
    bubbleSerial: 0,
    lastSeenC: null,
    lastSeenR: null,
    lostT: 0,
    targetC: null,
    targetR: null,
    chaseEmitted: false,
    animPhase: Math.random() * 6.28,
    startleCd: 0,
  };
}

function startRaid(mapId) {
  const cfg = MAPS.find(m => m.id === mapId);
  if (!cfg || !isUnlocked(mapId)) { sfx('deny'); return; }
  closeModal();
  keys.clear();

  const parsed = parseMap(cfg);
  const bagLvl = save.upgrades.bag;
  const shoesLvl = save.upgrades.shoes;
  const clinicLvl = save.upgrades.clinic;
  const luck = save.upgrades.luck;
  const maxHp = maxHpFor(clinicLvl);

  const player = {
    x: parsed.spawn.x, y: parsed.spawn.y, r: 10,
    hp: maxHp, maxHp,
    heals: healsFor(clinicLvl),
    stamina: 100, maxStamina: 100, exhausted: false,
    face: 1, moving: false, sprinting: false,
    baseSpeed: 170 * (1 + 0.05 * shoesLvl),
    sprintDrain: 26 * (1 - 0.06 * shoesLvl),
    hurtFlash: 0, invuln: 0,
  };

  run = {
    cfg,
    solid: cfg.rows.map(row => [...row].map(ch => ch === '#')),
    player,
    containers: parsed.containers,
    exits: parsed.exits.map((e, i) => ({ ...e, name: cfg.exitNames[i] || `撤离点 ${i + 1}`, phase: i * 1.7 })),
    enemies: cfg.enemies.map(makeEnemy),
    lootBag: [],
    capacity: capacityFor(bagLvl),
    luck,
    timeLeft: cfg.timeLimit,
    elapsed: 0,
    animTime: 0,
    search: null,
    extract: { progress: 0, exit: null },
    activeExit: null,
    stickerCd: 0,
    effects: [],
    over: false,
    bg: buildBackground(cfg),
    chasers: 0,
  };

  state.mode = 'playing';
  state.paused = null;
  dom.lobby.classList.add('hidden');
  dom.resultOverlay.classList.add('hidden');
  dom.resultOverlay.innerHTML = '';
  dom.modal.classList.add('hidden');
  ui.modal = null;
  dom.hud.classList.remove('hidden');
  dom.bagDrawer.classList.add('hidden');
  dom.pauseModal.classList.add('hidden');
  dom.stage.classList.remove('chasing', 'low-hp');
  dom.toasts.innerHTML = '';
  dom.hudMapName.textContent = `${cfg.name} · ${cfg.subtitle}`;
  dom.hudTimer.classList.remove('danger');
  dom.alertBanner.classList.add('hidden');
  dom.extractBar.classList.add('hidden');
  dom.prompt.classList.add('hidden');

  renderBagGrid();
  updateHud();
  showRaidBanner(`🎒 ${cfg.name} · ${cfg.subtitle}`, '搜刮物资，找到撤离点，别被老师抓到');
  sfx('start');
}

// =====================================================================
//  Bag
// =====================================================================
function bagValue(items) {
  return items.reduce((sum, item) => sum + item.value, 0);
}
function sortedBag() {
  return [...run.lootBag].sort((a, b) => b.value - a.value);
}
function refreshBagInfo() {
  if (!run) return;
  const count = run.lootBag.length;
  const value = bagValue(run.lootBag);
  dom.bagCount.textContent = `${count}/${run.capacity}`;
  dom.bagValue.textContent = `¥${fmt(value)}`;
  dom.bagDrawerCount.textContent = `${count}/${run.capacity}`;
  dom.bagDrawerValue.textContent = `¥${fmt(value)}`;
}
function renderBagGrid() {
  if (!run) return;
  const items = sortedBag();
  dom.bagGrid.innerHTML = items.map(item => `
    <div class="bag-item r-${item.rarity}">
      <span class="bi-emoji">${item.emoji}</span>
      <span class="bi-text">
        <span class="bi-name">${esc(item.name)}</span>
        <span class="bi-val">${RARITY[item.rarity].label}品 · ¥${fmt(item.value)}</span>
      </span>
      <button class="drop-btn" type="button" data-drop="${item.uid}" aria-label="丢弃${esc(item.name)}">✕</button>
    </div>`).join('');
  dom.bagEmpty.classList.toggle('hidden', items.length > 0);
  dom.bagGrid.classList.toggle('hidden', items.length === 0);
  refreshBagInfo();
}
function addItemToBag(base) {
  if (!run || run.lootBag.length >= run.capacity) return false;
  run.lootBag.push({ ...base, uid: ++uidCounter });
  return true;
}
function dropItemByUid(uid) {
  if (!run) return;
  const idx = run.lootBag.findIndex(item => item.uid === uid);
  if (idx < 0) return;
  const [item] = run.lootBag.splice(idx, 1);
  sfx('drop');
  toast(`🗑️ 丢掉了 ${item.emoji} ${esc(item.name)}（¥${fmt(item.value)}）`, { tone: 'info', duration: 1500 });
  renderBagGrid();
  updateHud();
}

// =====================================================================
//  Bag / pause overlays
// =====================================================================
function openBag() {
  if (state.mode !== 'playing' || !run || run.over) return;
  keys.clear();
  state.paused = 'bag';
  dom.pauseModal.classList.add('hidden');
  dom.bagDrawer.classList.remove('hidden');
  dom.prompt.classList.add('hidden');
  renderBagGrid();
}
function closeBag() {
  if (state.paused !== 'bag') return;
  state.paused = null;
  dom.bagDrawer.classList.add('hidden');
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}
function toggleBag() {
  if (state.mode !== 'playing' || !run || run.over) return;
  if (state.paused === 'bag') closeBag();
  else if (state.paused === null) openBag();
}
function openPause() {
  if (state.mode !== 'playing' || !run || run.over) return;
  keys.clear();
  state.paused = 'menu';
  dom.bagDrawer.classList.add('hidden');
  dom.pauseModal.classList.remove('hidden');
}
function closePause() {
  if (state.paused !== 'menu') return;
  state.paused = null;
  dom.pauseModal.classList.add('hidden');
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

// =====================================================================
//  Collision, line of sight, pathfinding
// =====================================================================
function isWall(c, r) {
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return true;
  return run.solid[r][c];
}
function collidesAt(x, y, radius) {
  const left = Math.floor((x - radius) / TILE);
  const right = Math.floor((x + radius) / TILE);
  const top = Math.floor((y - radius) / TILE);
  const bottom = Math.floor((y + radius) / TILE);
  for (let r = top; r <= bottom; r++) {
    for (let c = left; c <= right; c++) {
      if (!isWall(c, r)) continue;
      const nx = clamp(x, c * TILE, (c + 1) * TILE);
      const ny = clamp(y, r * TILE, (r + 1) * TILE);
      if ((x - nx) * (x - nx) + (y - ny) * (y - ny) < radius * radius) return true;
    }
  }
  return false;
}
function moveEntity(ent, dx, dy) {
  if (dx) {
    const nx = ent.x + dx;
    if (!collidesAt(nx, ent.y, ent.r)) ent.x = nx;
  }
  if (dy) {
    const ny = ent.y + dy;
    if (!collidesAt(ent.x, ny, ent.r)) ent.y = ny;
  }
}
function lineOfSight(x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  if (d < 1) return true;
  const steps = Math.ceil(d / 8);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const c = Math.floor((x1 + dx * t) / TILE);
    const r = Math.floor((y1 + dy * t) / TILE);
    if (isWall(c, r)) return false;
  }
  return true;
}
function bfsPath(sc, sr, tc, tr) {
  if (sc === tc && sr === tr) return [];
  const total = COLS * ROWS;
  const prev = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  const start = sr * COLS + sc;
  const goal = tr * COLS + tc;
  let qh = 0, qt = 0;
  queue[qt++] = start;
  prev[start] = start;
  while (qh < qt) {
    const cur = queue[qh++];
    if (cur === goal) break;
    const cr = Math.floor(cur / COLS), cc = cur % COLS;
    for (let k = 0; k < 4; k++) {
      const dc = k === 0 ? 1 : k === 1 ? -1 : 0;
      const dr = k === 2 ? 1 : k === 3 ? -1 : 0;
      const nc = cc + dc, nr = cr + dr;
      if (isWall(nc, nr)) continue;
      const ni = nr * COLS + nc;
      if (prev[ni] !== -1) continue;
      prev[ni] = cur;
      queue[qt++] = ni;
    }
  }
  if (prev[goal] === -1) return null;
  const path = [];
  let cur = goal;
  while (cur !== start) {
    path.push({ c: cur % COLS, r: Math.floor(cur / COLS) });
    cur = prev[cur];
  }
  path.reverse();
  return path;
}
function moveEnemyAlongPath(e, speed, dt) {
  if (!e.path.length) return false;
  const node = e.path[0];
  const tx = (node.c + 0.5) * TILE, ty = (node.r + 0.5) * TILE;
  const dx = tx - e.x, dy = ty - e.y;
  const d = Math.hypot(dx, dy);
  if (d < 3.2) {
    e.path.shift();
    return e.path.length > 0;
  }
  const step = Math.min(d, speed * dt);
  const ox = e.x, oy = e.y;
  moveEntity(e, dx / d * step, dy / d * step);
  if (Math.abs(e.x - ox) + Math.abs(e.y - oy) < step * 0.2) e.repathT = Math.min(e.repathT, 0.04);
  if (Math.abs(dx) > 1) e.face = dx < 0 ? -1 : 1;
  return true;
}
function nearestWaypoint(e) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < e.route.length; i++) {
    const p = e.route[i];
    const d = dist(e.x, e.y, p.x, p.y);
    if (d < bestD) { bestD = d; best = i; }
  }
  const p = e.route[best];
  return { c: p.c, r: p.r, x: p.x, y: p.y, i: best };
}

// =====================================================================
//  Player actions
// =====================================================================
function getInputVector() {
  let x = ((keys.has('KeyD') || keys.has('ArrowRight')) ? 1 : 0) - ((keys.has('KeyA') || keys.has('ArrowLeft')) ? 1 : 0);
  let y = ((keys.has('KeyS') || keys.has('ArrowDown')) ? 1 : 0) - ((keys.has('KeyW') || keys.has('ArrowUp')) ? 1 : 0);
  if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
  return { x, y, moving: x !== 0 || y !== 0 };
}
function nearestContainer(maxDist = 56) {
  if (!run) return null;
  let best = null, bestD = maxDist;
  for (const c of run.containers) {
    if (c.opened) continue;
    const d = dist(run.player.x, run.player.y, c.x, c.y);
    if (d <= bestD) { bestD = d; best = c; }
  }
  return best;
}
function tryInteract() {
  if (!run || state.mode !== 'playing' || state.paused || run.over || run.search) return;
  const c = nearestContainer(56);
  if (!c) return;
  if (run.lootBag.length >= run.capacity) {
    toast('🎒 背包满了！按 <kbd>Tab</kbd> 丢掉便宜的，再来搜。', { tone: 'warn' });
    sfx('deny');
    return;
  }
  run.search = { container: c, elapsed: 0, duration: c.searchTime };
  sfx('search');
}
function finishSearch() {
  if (!run || !run.search) return;
  const s = run.search;
  const c = s.container;
  run.search = null;
  c.opened = true;
  const count = randInt(c.rolls[0], c.rolls[1]);
  const found = [];
  for (let i = 0; i < count; i++) found.push(rollLootItem(run.cfg, c.type, run.luck));
  found.sort((a, b) => b.value - a.value);
  const taken = [];
  let skipped = 0;
  for (const item of found) {
    if (addItemToBag(item)) {
      taken.push(item);
      toastItem(item);
    } else skipped++;
  }
  if (taken.length) {
    const best = taken.reduce((a, b) => RARITY_ORDER.indexOf(a.rarity) <= RARITY_ORDER.indexOf(b.rarity) ? a : b);
    const total = taken.reduce((sum, it) => sum + it.value, 0);
    addRing(c.x, c.y - 4, RARITY[best.rarity].color, 74);
    addBurst(c.x, c.y - 4, RARITY[best.rarity].color, 12);
    addFloat(`+¥${fmt(total)}`, c.x, c.y - 28, RARITY[best.rarity].color, 15);
    sfx('loot', best.rarity);
  }
  if (skipped > 0) {
    toast(`🎒 背包满了，还有 ${skipped} 件没装下。打开背包整理一下。`, { tone: 'warn', duration: 2800 });
  }
  refreshBagInfo();
}
function useHeal() {
  if (!run || state.mode !== 'playing' || state.paused || run.over) return;
  const p = run.player;
  if (p.heals <= 0) {
    toast('🩹 没有创可贴了。', { tone: 'warn', duration: 1500 });
    sfx('deny');
    return;
  }
  if (p.hp >= p.maxHp) {
    toast('❤️ 血条是满的，省着点用。', { tone: 'info', duration: 1500 });
    sfx('deny');
    return;
  }
  const amount = Math.min(HEAL_AMOUNT, p.maxHp - p.hp);
  p.heals -= 1;
  p.hp += amount;
  addBurst(p.x, p.y - 6, '#3ddc84', 9);
  addFloat(`+${amount} ❤️`, p.x, p.y - 32, '#9dffc4', 15);
  sfx('heal');
  updateHud();
}
function useSticker() {
  if (!run || state.mode !== 'playing' || state.paused || run.over) return;
  if (run.stickerCd > 0) { sfx('deny'); return; }
  const p = run.player;
  let hit = 0;
  for (const e of run.enemies) {
    if (e.stun > 0) continue;
    if (dist(p.x, p.y, e.x, e.y) > STICKER_RADIUS) continue;
    e.stun = STICKER_STUN;
    e.state = 'stunned';
    e.path = [];
    e.wait = 0;
    e.bubble = '';
    e.bubbleT = 0;
    hit++;
    addBurst(e.x, e.y - 4, '#ffe27a', 10);
  }
  if (!hit) {
    toast('😂 附近没有老师，省下这一发。', { tone: 'info', duration: 1500 });
    sfx('deny');
    return;
  }
  run.stickerCd = STICKER_COOLDOWN;
  addRing(p.x, p.y, '#ffe27a', STICKER_RADIUS, { width: 6, life: 0.5, startR: 14 });
  addBurst(p.x, p.y, '#ffe27a', 12);
  toast(`😂 表情包命中 ${hit} 位老师，懵圈 ${STICKER_STUN.toFixed(1)} 秒！`, { tone: 'good', duration: 1900 });
  sfx('stun');
}

// =====================================================================
//  Enemy AI
// =====================================================================
function alertEnemy(e) {
  e.state = 'chase';
  e.lostT = 0;
  e.wait = 0;
  e.path = [];
  e.repathT = 0;
  e.targetC = null;
  e.targetR = null;
  e.bubble = pick(e.lines);
  e.bubbleT = 1.9;
  addRing(e.x, e.y, e.color, 52, { width: 3, life: 0.35 });
  if (e.startleCd <= 0) {
    sfx('alert');
    e.startleCd = 0.9;
  }
  toast(`🚨 ${esc(e.name)} 发现了你！`, { tone: 'warn', duration: 1300 });
}
function enemyAttack(e) {
  e.attackCd = 0.95;
  e.bubble = pick(e.lines);
  e.bubbleT = 1.6;
  damagePlayer(e.damage, e);
}
function damagePlayer(amount, enemy) {
  if (!run || run.over) return;
  const p = run.player;
  if (p.invuln > 0) return;
  p.hp = Math.max(0, p.hp - amount);
  p.hurtFlash = 0.35;
  p.invuln = 0.3;
  run.extract.progress = 0;
  run.damageTaken += amount;
  if (run.search) {
    run.search = null;
    toast('😵 被发现了！搜索被打断。', { tone: 'warn', duration: 1600 });
  }
  const dx = p.x - enemy.x, dy = p.y - enemy.y;
  const d = Math.hypot(dx, dy) || 1;
  moveEntity(p, dx / d * 22, dy / d * 22);
  addBurst(p.x, p.y, '#ff5a6e', 12);
  addFloat(`-${amount} ❤️`, p.x, p.y - 34, '#ff8d9b', 15);
  sfx('hit');
  if (p.hp <= 0) endRaid(false, 'caught', { enemyName: enemy.name });
}

function updateEnemies(dt) {
  const p = run.player;
  let chasers = 0;
  for (const e of run.enemies) {
    e.attackCd = Math.max(0, e.attackCd - dt);
    e.startleCd = Math.max(0, e.startleCd - dt);
    if (e.bubbleT > 0) {
      e.bubbleT -= dt;
      if (e.bubbleT <= 0) e.bubble = '';
    }
    if (e.stun > 0) {
      e.stun = Math.max(0, e.stun - dt);
      if (e.stun <= 0) {
        e.state = 'patrol';
        e.path = [];
        e.repathT = 0;
        e.targetC = null;
        e.targetR = null;
        e.wait = 0.25;
      }
      continue;
    }
    if (run.over) return;

    const ec = Math.floor(e.x / TILE), er = Math.floor(e.y / TILE);
    const pc = Math.floor(p.x / TILE), pr = Math.floor(p.y / TILE);
    const d = dist(e.x, e.y, p.x, p.y);
    const sees = d <= e.sight && lineOfSight(e.x, e.y, p.x, p.y);

    if (sees) {
      if (e.state !== 'chase') alertEnemy(e);
      e.state = 'chase';
      e.lostT = 0;
      e.lastSeenC = pc;
      e.lastSeenR = pr;
      e.wait = 0;
    } else if (e.state === 'chase') {
      e.lostT += dt;
      if (e.lostT > e.memory) {
        e.state = 'return';
        e.path = [];
        e.repathT = 0;
        e.targetC = null;
        e.targetR = null;
        e.wait = 0.2;
        e.bubble = '哼，下次别让我逮到！';
        e.bubbleT = 1.7;
      }
    }

    if (e.state === 'chase') {
      chasers++;
      if (sees && d <= 31 && e.attackCd <= 0) {
        enemyAttack(e);
        if (run.over) return;
      }
      const tc = sees ? pc : (e.lastSeenC ?? ec);
      const tr = sees ? pr : (e.lastSeenR ?? er);
      e.repathT -= dt;
      if (e.repathT <= 0 || e.targetC !== tc || e.targetR !== tr) {
        e.repathT = 0.26;
        e.targetC = tc;
        e.targetR = tr;
        e.path = bfsPath(ec, er, tc, tr) || [];
      }
      if (e.path.length) {
        moveEnemyAlongPath(e, e.speed, dt);
      } else if (ec === tc && er === tr) {
        const dx = p.x - e.x, dy = p.y - e.y;
        const dd = Math.hypot(dx, dy) || 1;
        if (dd > 24) moveEntity(e, dx / dd * e.speed * dt, dy / dd * e.speed * dt);
        if (Math.abs(dx) > 1) e.face = dx < 0 ? -1 : 1;
      }
    } else if (e.state === 'return') {
      const target = nearestWaypoint(e);
      e.repathT -= dt;
      if (e.repathT <= 0 || e.targetC !== target.c || e.targetR !== target.r) {
        e.repathT = 0.4;
        e.targetC = target.c;
        e.targetR = target.r;
        e.path = bfsPath(ec, er, target.c, target.r) || [];
        if (e.path.length === 0 && ec === target.c && er === target.r) {
          e.state = 'patrol';
          e.wp = (target.i + 1) % e.route.length;
          e.wait = 0.3;
          e.path = [];
        }
      }
      if (e.state === 'return') {
        if (e.path.length) {
          moveEnemyAlongPath(e, e.speed * 0.72, dt);
        } else if (ec === target.c && er === target.r) {
          e.state = 'patrol';
          e.wp = (target.i + 1) % e.route.length;
          e.wait = 0.3;
          e.path = [];
        }
      }
    } else if (e.route.length > 0) {
      if (e.wait > 0) {
        e.wait -= dt;
      } else {
        const wp = e.route[e.wp];
        const wd = dist(e.x, e.y, wp.x, wp.y);
        if (wd < 7) {
          e.wp = (e.wp + 1) % e.route.length;
          e.wait = 0.35 + Math.random() * 0.3;
          e.path = [];
          e.targetC = null;
          e.targetR = null;
        } else {
          e.repathT -= dt;
          if (e.repathT <= 0 || e.targetC !== wp.c || e.targetR !== wp.r) {
            e.repathT = 0.45;
            e.targetC = wp.c;
            e.targetR = wp.r;
            e.path = bfsPath(ec, er, wp.c, wp.r) || [];
          }
          if (e.path.length) {
            moveEnemyAlongPath(e, e.speed * 0.58, dt);
          } else {
            const dx = wp.x - e.x, dy = wp.y - e.y;
            const dd = Math.hypot(dx, dy) || 1;
            if (dd > 2) {
              const step = Math.min(dd, e.speed * 0.58 * dt);
              moveEntity(e, dx / dd * step, dy / dd * step);
            }
          }
        }
      }
    }
  }
  run.chasers = chasers;
}

// =====================================================================
//  Effects
// =====================================================================
function addRing(x, y, color, endR = 70, opts = {}) {
  if (!run) return;
  const life = opts.life || 0.45;
  run.effects.push({ type: 'ring', x, y, color, endR, startR: opts.startR ?? 10, width: opts.width || 4, life, maxLife: life });
}
function addBurst(x, y, color, count = 8, power = 1) {
  if (!run) return;
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const sp = rand(45, 165) * power;
    const life = rand(0.28, 0.55);
    run.effects.push({ type: 'spark', x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, color, size: rand(2, 4.4), life, maxLife: life });
  }
}
function addFloat(text, x, y, color = '#fff', size = 14) {
  if (!run) return;
  run.effects.push({ type: 'float', x, y, text, color, size, life: 0.95, maxLife: 0.95 });
}
function addDust(x, y) {
  if (!run) return;
  const life = rand(0.22, 0.38);
  run.effects.push({ type: 'dust', x: x + rand(-5, 5), y: y + rand(-2, 3), vx: rand(-8, 8), vy: rand(-16, -4), size: rand(2, 4), life, maxLife: life });
}
function updateEffects(dt) {
  const out = [];
  for (const fx of run.effects) {
    fx.life -= dt;
    if (fx.life <= 0) continue;
    if (fx.type === 'spark') {
      fx.x += fx.vx * dt;
      fx.y += fx.vy * dt;
      const damp = Math.exp(-3.2 * dt);
      fx.vx *= damp;
      fx.vy *= damp;
    } else if (fx.type === 'dust') {
      fx.x += fx.vx * dt;
      fx.y += fx.vy * dt;
    } else if (fx.type === 'float') {
      fx.y -= 26 * dt;
    }
    out.push(fx);
  }
  run.effects = out;
}

// =====================================================================
//  Extraction & round flow
// =====================================================================
function updateExtraction(dt) {
  if (!run || run.over) return;
  const p = run.player;
  let inside = null;
  for (const ex of run.exits) {
    if (dist(p.x, p.y, ex.x, ex.y) <= 27) { inside = ex; break; }
  }
  run.activeExit = inside;
  if (inside) {
    run.extract.exit = inside;
    run.extract.progress += dt / EXTRACT_TIME;
    if (run.extract.progress >= 1) {
      run.extract.progress = 1;
      endRaid(true, 'extracted');
      return;
    }
  } else {
    run.extract.progress = 0;
    run.extract.exit = null;
  }
}
function updatePlayer(dt, mv) {
  const p = run.player;
  p.invuln = Math.max(0, p.invuln - dt);
  p.hurtFlash = Math.max(0, p.hurtFlash - dt);
  const wantSprint = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && mv.moving && !p.exhausted && p.stamina > 0.5;
  if (mv.moving) {
    if (wantSprint) {
      p.stamina = Math.max(0, p.stamina - p.sprintDrain * dt);
      if (p.stamina <= 0.01) { p.stamina = 0; p.exhausted = true; }
    } else {
      p.stamina = Math.min(p.maxStamina, p.stamina + 15 * dt);
    }
  } else {
    p.stamina = Math.min(p.maxStamina, p.stamina + 20 * dt);
  }
  if (p.exhausted && p.stamina >= 22) p.exhausted = false;
  p.sprinting = wantSprint && p.stamina > 0;
  p.moving = mv.moving;
  if (mv.moving) {
    const speed = p.baseSpeed * (p.sprinting ? 1.42 : 1);
    moveEntity(p, mv.x * speed * dt, mv.y * speed * dt);
    if (mv.x) p.face = mv.x < 0 ? -1 : 1;
    if (p.sprinting) {
      p.dustT = (p.dustT || 0) - dt;
      if (p.dustT <= 0) {
        p.dustT = 0.065;
        addDust(p.x - mv.x * 9, p.y + 9);
      }
    } else {
      p.dustT = 0;
    }
  }
}
function update(dt) {
  if (!run || run.over) return;
  run.animTime += dt;
  run.elapsed += dt;
  run.timeLeft -= dt;
  if (run.timeLeft <= 0) {
    run.timeLeft = 0;
    endRaid(false, 'timeout');
    return;
  }
  run.stickerCd = Math.max(0, run.stickerCd - dt);

  const mv = getInputVector();
  if (run.search && mv.moving) run.search = null;
  updatePlayer(dt, mv);
  if (run.search) {
    run.search.elapsed += dt;
    if (run.search.elapsed >= run.search.duration) finishSearch();
  }
  if (!run || run.over) return;

  updateEnemies(dt);
  if (run.over) return;
  updateExtraction(dt);
  if (run.over) return;
  updateEffects(dt);
  updateHud();
  dom.stage.classList.toggle('low-hp', run.player.hp / run.player.maxHp <= 0.34);
  dom.stage.classList.toggle('chasing', run.chasers > 0);
}

function endRaid(success, reason, extra = {}) {
  if (!run || run.over) return;
  run.over = true;
  const cfg = run.cfg;
  const items = sortedBag();
  const value = bagValue(items);
  const elapsed = run.elapsed;
  const nextCfg = nextMapOf(cfg.id);
  const nextWasUnlocked = nextCfg ? isUnlocked(nextCfg.id) : false;
  let unlocked = null;
  let newBest = false;

  save.raids += 1;
  if (success) {
    save.extractions += 1;
    save.coins += value;
    save.totalExtracted += value;
    if (value > save.bestHaul) { save.bestHaul = value; newBest = true; }
    if (!save.cleared.includes(cfg.id)) save.cleared.push(cfg.id);
    if (nextCfg && !nextWasUnlocked) unlocked = nextCfg;
  }
  ui.selectedMapId = unlocked ? unlocked.id : cfg.id;
  save.selectedMap = ui.selectedMapId;
  persist();

  run.search = null;
  state.mode = 'ended';
  state.paused = null;
  keys.clear();
  dom.bagDrawer.classList.add('hidden');
  dom.pauseModal.classList.add('hidden');
  dom.hud.classList.add('hidden');
  dom.alertBanner.classList.add('hidden');
  dom.extractBar.classList.add('hidden');
  dom.prompt.classList.add('hidden');
  dom.stage.classList.remove('chasing', 'low-hp');
  const oldBanner = dom.stage.querySelector('.raid-banner');
  if (oldBanner) oldBanner.remove();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if (success) sfx('extract'); else sfx('fail');
  showResult({ success, reason, cfg, items, value, newBest, unlocked, elapsed, extra });
}

function showResult(info) {
  const { success, reason, cfg, items, value, newBest, unlocked, elapsed, extra } = info;
  const hasRed = success && items.some(it => it.rarity === 'red');
  let emoji, kicker, title, comment, valueHtml;
  if (success) {
    kicker = '成功撤离';
    if (hasRed) {
      emoji = '🤩'; title = '红品出世！';
      comment = '红品都摸到了，你的人生已经和普通学生不一样了。';
    } else if (value >= 15000) {
      emoji = '🤑'; title = '肥肥撤离！';
      comment = '这一书包，够室友叫你一周的义父。';
    } else if (value >= 6000) {
      emoji = '😎'; title = '稳稳下车！';
      comment = '不贪不恋战，摸金校尉的基本修养。';
    } else if (value > 0) {
      emoji = '😋'; title = '小赚不亏！';
      comment = '蚊子腿也是肉，至少今晚的鸡腿有着落了。';
    } else {
      emoji = '😇'; title = '安全撤离！';
      comment = '空手而归，但人没事，下次一定。';
    }
    valueHtml = `<div class="result-value">+¥${fmt(value)} <small>校园币到账</small></div>`;
  } else {
    kicker = reason === 'abandon' ? '行动放弃' : '摸金失败';
    if (reason === 'caught') {
      emoji = '😭'; title = '被抓个正着';
      comment = `${extra.enemyName ? extra.enemyName + '：' : ''}来我办公室喝杯茶吧。背包里的东西全部充公。`;
    } else if (reason === 'timeout') {
      emoji = '🕰️'; title = '被锁在学校里';
      comment = '封锁铃响了，校门缓缓关上。物资充公，人也被留下值日。';
    } else {
      emoji = '🏳️'; title = '战略性撤退';
      comment = '留得青山在，下次再来摸。不过这一包东西是带不走了。';
    }
    valueHtml = `<div class="result-value">-¥${fmt(value)} <small>背包物资丢失</small></div>`;
  }

  let unlockHtml = '';
  if (success && unlocked) {
    unlockHtml = `<p class="result-unlock">🔓 新地图解锁：${unlocked.emoji} ${esc(unlocked.name)} · ${esc(unlocked.subtitle)}</p>`;
  } else if (success && cfg.id === 'field') {
    unlockHtml = `<p class="result-unlock">🏆 五张地图全部通关！你已经是校园传说级别的摸金校尉了。</p>`;
  }

  const itemsHtml = items.length
    ? `<div class="result-items-wrap"><div class="result-items">${items.map(it => `
        <div class="result-item r-${it.rarity}${success ? '' : ' lost'}">
          <span class="ri-emoji">${it.emoji}</span>
          <span class="ri-name">${esc(it.name)}</span>
          <span class="ri-val">¥${fmt(it.value)}</span>
        </div>`).join('')}</div></div>`
    : `<div class="result-items-wrap"><div class="result-empty">${success ? '书包空空如也，你完成了一次纯粹的校园散步。' : '背包里空空如也，至少没损失什么（大概）。'}</div></div>`;

  const statsHtml = `
    <div class="result-stats">
      <span>📦 带出 <b>${items.length}</b> 件</span>
      <span>⏱ 用时 <b>${formatDuration(elapsed)}</b></span>
      <span>🏆 最佳带出 <b>¥${fmt(save.bestHaul)}</b></span>
      ${newBest ? '<span>🎉 <b>新纪录</b></span>' : ''}
    </div>`;

  dom.resultOverlay.innerHTML = `
    <div class="result-card${success ? '' : ' fail'}">
      <div class="result-emoji">${emoji}</div>
      <p class="result-kicker">${kicker}</p>
      <h2 class="result-title">${title}</h2>
      <p class="result-comment">${esc(comment)}</p>
      ${valueHtml}
      ${itemsHtml}
      ${statsHtml}
      ${unlockHtml}
      <div class="result-actions">
        <button class="btn primary" id="retryBtn" type="button">🔁 再来一把</button>
        <button class="btn" id="backBtn" type="button">🏫 返回大厅</button>
      </div>
    </div>`;
  dom.resultOverlay.classList.remove('hidden');
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

function showLobby() {
  run = null;
  state.mode = 'lobby';
  state.paused = null;
  keys.clear();
  dom.hud.classList.add('hidden');
  dom.bagDrawer.classList.add('hidden');
  dom.pauseModal.classList.add('hidden');
  dom.resultOverlay.classList.add('hidden');
  dom.resultOverlay.innerHTML = '';
  dom.alertBanner.classList.add('hidden');
  dom.extractBar.classList.add('hidden');
  dom.prompt.classList.add('hidden');
  dom.toasts.innerHTML = '';
  dom.stage.classList.remove('chasing', 'low-hp');
  const oldBanner = dom.stage.querySelector('.raid-banner');
  if (oldBanner) oldBanner.remove();
  closeModal();
  dom.lobby.classList.remove('hidden');
  if (!MAPS.some(m => m.id === ui.selectedMapId)) ui.selectedMapId = 'teach';
  // Idle backdrop behind the lobby (rarely visible, but avoids a blank frame).
  ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#0b1325');
  g.addColorStop(1, '#131f3a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  renderLobby();
}

// =====================================================================
//  HUD
// =====================================================================
function updatePrompt() {
  if (!run || run.over || run.search || state.paused || run.activeExit) {
    dom.prompt.classList.add('hidden');
    return;
  }
  const c = nearestContainer(56);
  if (!c) {
    dom.prompt.classList.add('hidden');
    return;
  }
  const full = run.lootBag.length >= run.capacity;
  dom.prompt.classList.remove('hidden');
  dom.prompt.classList.toggle('warn', full);
  dom.promptText.textContent = full ? `搜索「${c.name}」 · 背包已满` : `搜索「${c.name}」`;
}
function updateHud() {
  if (!run) return;
  const p = run.player;
  dom.hpFill.style.width = `${clamp((p.hp / p.maxHp) * 100, 0, 100)}%`;
  dom.hpText.textContent = `${Math.ceil(p.hp)}`;
  dom.staminaFill.style.width = `${clamp((p.stamina / p.maxStamina) * 100, 0, 100)}%`;
  dom.healText.textContent = `🩹×${p.heals}`;
  dom.hudTimer.textContent = formatTime(run.timeLeft);
  dom.hudTimer.classList.toggle('danger', run.timeLeft <= 30);
  refreshBagInfo();

  if (run.stickerCd > 0) {
    dom.skillSticker.classList.add('cooling');
    dom.stickerCdText.textContent = `${run.stickerCd.toFixed(1)}s`;
  } else {
    dom.skillSticker.classList.remove('cooling');
    dom.stickerCdText.textContent = '就绪';
  }
  dom.stickerProgress.style.setProperty('--p', `${clamp((1 - run.stickerCd / STICKER_COOLDOWN) * 100, 0, 100)}%`);
  dom.healSkill.classList.toggle('empty', p.heals <= 0);
  dom.healCount.textContent = `×${p.heals}`;

  updatePrompt();

  if (run.chasers > 0 && !run.over) {
    dom.alertBanner.classList.remove('hidden');
    dom.alertBanner.textContent = run.chasers > 1 ? `🚨 被 ${run.chasers} 位老师盯上了！快跑！` : '🚨 被发现了！快甩掉老师！';
  } else {
    dom.alertBanner.classList.add('hidden');
  }

  const extracting = !!(run.activeExit && !run.over);
  if (extracting) {
    const progress = clamp(run.extract.progress, 0, 1);
    dom.extractBar.classList.remove('hidden');
    dom.extractText.textContent = `正在撤离 · ${run.activeExit.name} · ${Math.round(progress * 100)}%`;
    dom.extractFill.style.width = `${progress * 100}%`;
  } else {
    dom.extractBar.classList.add('hidden');
  }
  dom.hud.classList.toggle('extracting', extracting);
}

// =====================================================================
//  Canvas rendering
// =====================================================================
function drawZone(b, z) {
  const x = z.c * TILE, y = z.r * TILE, w = z.w * TILE, h = z.h * TILE;
  if (z.type === 'track') {
    const rad = (z.radius || 1.5) * TILE;
    rr(b, x, y, w, h, rad);
    b.fillStyle = z.fill;
    b.fill();
    b.lineWidth = 2;
    b.strokeStyle = z.stroke;
    b.stroke();
    for (let i = 1; i <= z.lanes; i++) {
      const inset = 7 + i * 8;
      if (w - 2 * inset < 24 || h - 2 * inset < 16) break;
      rr(b, x + inset, y + inset, w - 2 * inset, h - 2 * inset, Math.max(8, rad - inset));
      b.lineWidth = 1.3;
      b.strokeStyle = z.lane;
      b.setLineDash([9, 7]);
      b.stroke();
      b.setLineDash([]);
    }
    return;
  }
  if (z.type === 'field') {
    const rad = (z.radius || 0) * TILE;
    rr(b, x, y, w, h, rad);
    b.fillStyle = z.fill;
    b.fill();
    b.lineWidth = 2.5;
    b.strokeStyle = z.stroke;
    b.stroke();
    b.save();
    rr(b, x, y, w, h, rad);
    b.clip();
    const cx = x + w / 2, cy = y + h / 2;
    b.strokeStyle = z.line;
    b.lineWidth = 2;
    b.beginPath(); b.moveTo(cx, y); b.lineTo(cx, y + h); b.stroke();
    b.beginPath(); b.arc(cx, cy, TILE * 1.15, 0, Math.PI * 2); b.stroke();
    b.beginPath(); b.arc(cx, cy, 3, 0, Math.PI * 2); b.fillStyle = z.line; b.fill();
    b.strokeRect(x, cy - TILE * 1.05, TILE * 2.3, TILE * 2.1);
    b.strokeRect(x + w - TILE * 2.3, cy - TILE * 1.05, TILE * 2.3, TILE * 2.1);
    b.restore();
    return;
  }
  const rad = z.radius ? z.radius * TILE : 12;
  rr(b, x, y, w, h, rad);
  b.fillStyle = z.color;
  b.fill();
}

function buildBackground(cfg) {
  const bg = document.createElement('canvas');
  bg.width = W * RENDER_SCALE;
  bg.height = H * RENDER_SCALE;
  const b = bg.getContext('2d');
  b.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
  const pal = cfg.palette;

  b.fillStyle = pal.floor;
  b.fillRect(0, 0, W, H);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (cfg.rows[r][c] === '#') continue;
      b.fillStyle = ((r + c) % 2 === 0) ? pal.floor : pal.floorAlt;
      b.fillRect(c * TILE, r * TILE, TILE + 0.5, TILE + 0.5);
    }
  }

  b.save();
  b.strokeStyle = pal.line;
  b.lineWidth = 1;
  b.beginPath();
  for (let c = 0; c <= COLS; c++) {
    b.moveTo(c * TILE + 0.5, 0);
    b.lineTo(c * TILE + 0.5, H);
  }
  for (let r = 0; r <= ROWS; r++) {
    b.moveTo(0, r * TILE + 0.5);
    b.lineTo(W, r * TILE + 0.5);
  }
  b.stroke();
  b.restore();

  for (const z of cfg.zones || []) drawZone(b, z);

  for (const lbl of cfg.labels || []) {
    b.save();
    b.font = `${lbl.weight || 900} ${lbl.size || 15}px ${UI_FONT}, ${EMOJI_FONT}`;
    b.fillStyle = lbl.color || pal.label;
    b.textAlign = 'center';
    b.textBaseline = 'middle';
    b.fillText(lbl.text, lbl.c * TILE, lbl.r * TILE);
    b.restore();
  }

  // Walls: dark mortar base then rounded bricks with a light top edge.
  const wallTiles = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (cfg.rows[r][c] === '#') wallTiles.push({ c, r });
    }
  }
  b.fillStyle = pal.wallShadow;
  for (const { c, r } of wallTiles) b.fillRect(c * TILE, r * TILE, TILE, TILE);
  for (const { c, r } of wallTiles) {
    const x = c * TILE, y = r * TILE;
    b.fillStyle = pal.wall;
    rr(b, x + 1.2, y + 1.2, TILE - 2.4, TILE - 2.4, 6);
    b.fill();
    b.fillStyle = pal.wallTop;
    rr(b, x + 3.4, y + 2.6, TILE - 8.5, 4.4, 2.2);
    b.fill();
    b.fillStyle = 'rgba(0,0,0,.12)';
    rr(b, x + 3.4, y + TILE - 5.8, TILE - 8.5, 2.1, 1);
    b.fill();
  }

  const vg = b.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, W * 0.7);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,.22)');
  b.fillStyle = vg;
  b.fillRect(0, 0, W, H);
  return bg;
}

function drawEmoji(c, text, x, y, size, alpha = 1) {
  c.save();
  c.globalAlpha *= alpha;
  c.font = `${size}px ${EMOJI_FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x, y);
  c.restore();
}
function drawPill(c, text, x, y, opts = {}) {
  const font = opts.font || `800 11px ${UI_FONT}, ${EMOJI_FONT}`;
  const padX = opts.padX ?? 7;
  const h = opts.h ?? 20;
  c.save();
  c.font = font;
  const w = c.measureText(text).width + padX * 2;
  const rx = clamp(x - w / 2, 4, W - w - 4);
  const ry = y - h / 2;
  rr(c, rx, ry, w, h, h / 2);
  c.fillStyle = opts.bg || 'rgba(9,14,28,.82)';
  c.fill();
  if (opts.border) {
    c.lineWidth = opts.borderWidth || 1.4;
    c.strokeStyle = opts.border;
    c.stroke();
  }
  c.fillStyle = opts.color || '#f4f7ff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, rx + w / 2, ry + h / 2 + 0.5);
  c.restore();
}
function splitGraphemes(text) {
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const seg = new Intl.Segmenter('zh', { granularity: 'grapheme' });
      return [...seg.segment(text)].map(s => s.segment);
    }
  } catch (e) { /* fall through */ }
  return [...text];
}
function wrapCanvasText(c, text, maxWidth) {
  const units = splitGraphemes(text);
  const lines = [];
  let line = '';
  for (const ch of units) {
    if (c.measureText(line + ch).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}
function drawBubble(c, x, y, text) {
  c.save();
  c.font = `800 11.5px ${UI_FONT}, ${EMOJI_FONT}`;
  const lines = wrapCanvasText(c, text, 172);
  const lineH = 15.5, padX = 9, padY = 6;
  let w = 0;
  for (const line of lines) w = Math.max(w, c.measureText(line).width);
  w += padX * 2;
  const h = lines.length * lineH + padY * 2 - 3;
  const bx = clamp(x - w / 2, 6, W - w - 6);
  let by = y - h;
  if (by < 6) by = 6;
  c.shadowColor = 'rgba(0,0,0,.22)';
  c.shadowBlur = 7;
  c.shadowOffsetY = 2;
  rr(c, bx, by, w, h, 9);
  c.fillStyle = '#fffdf7';
  c.fill();
  c.shadowColor = 'transparent';
  c.lineWidth = 1.8;
  c.strokeStyle = '#1a2238';
  c.stroke();
  const tipX = clamp(x, bx + 15, bx + w - 15);
  const baseY = by + h - 1;
  c.beginPath();
  c.moveTo(tipX - 6, baseY);
  c.lineTo(tipX, baseY + 7);
  c.lineTo(tipX + 6, baseY);
  c.closePath();
  c.fillStyle = '#fffdf7';
  c.fill();
  c.strokeStyle = '#1a2238';
  c.stroke();
  c.fillStyle = '#1a2238';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  lines.forEach((line, i) => c.fillText(line, bx + w / 2, by + padY + i * lineH + lineH / 2 - 0.5));
  c.restore();
}

function drawExits(c) {
  const t = run.animTime;
  for (const ex of run.exits) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 3 + ex.phase);
    const active = run.extract.exit === ex && run.extract.progress > 0;
    const glowR = 46 + 7 * pulse;
    const g = c.createRadialGradient(ex.x, ex.y, 3, ex.x, ex.y, glowR);
    g.addColorStop(0, 'rgba(64,235,150,.36)');
    g.addColorStop(0.55, 'rgba(64,235,150,.14)');
    g.addColorStop(1, 'rgba(64,235,150,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(ex.x, ex.y, glowR, 0, Math.PI * 2);
    c.fill();

    c.save();
    c.setLineDash([5, 5]);
    c.lineDashOffset = -t * 14;
    c.beginPath();
    c.arc(ex.x, ex.y, 29 + 2 * pulse, 0, Math.PI * 2);
    c.lineWidth = 1.6;
    c.strokeStyle = 'rgba(121,255,190,.7)';
    c.stroke();
    c.restore();

    c.save();
    c.beginPath();
    c.arc(ex.x, ex.y, 23 + 1.4 * pulse, 0, Math.PI * 2);
    c.fillStyle = active ? 'rgba(19,66,45,.86)' : 'rgba(11,35,29,.76)';
    c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = active ? '#c8ff8f' : '#4fe39b';
    c.stroke();
    c.restore();
    drawEmoji(c, '🚪', ex.x, ex.y, 23);
    drawPill(c, `撤离 · ${ex.name}`, ex.x, ex.y - 37, {
      bg: 'rgba(7,28,22,.92)', color: '#b8ffe0', border: 'rgba(79,227,155,.75)', font: `800 10.5px ${UI_FONT}, ${EMOJI_FONT}`, h: 19, padX: 8,
    });

    if (run.extract.exit === ex && run.extract.progress > 0) {
      c.save();
      c.beginPath();
      c.arc(ex.x, ex.y, 35, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(run.extract.progress, 0, 1));
      c.lineWidth = 5;
      c.lineCap = 'round';
      c.strokeStyle = '#b6ff6a';
      c.stroke();
      c.restore();
    }
  }
}

function drawContainers(c) {
  const t = run.animTime;
  for (const ct of run.containers) {
    const searchingThis = !!(run.search && run.search.container === ct);
    c.save();
    c.fillStyle = 'rgba(0,0,0,.18)';
    c.beginPath();
    c.ellipse(ct.x, ct.y + 11, 13, 5, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();

    if (!ct.opened) {
      const bob = Math.sin(t * 2.3 + ct.phase) * 1.6;
      const isVault = ct.type === 'V';
      const glowR = isVault ? 25 + 3 * Math.sin(t * 4 + ct.phase) : 21;
      const grd = c.createRadialGradient(ct.x, ct.y - 2, 2, ct.x, ct.y - 2, glowR);
      if (isVault) {
        grd.addColorStop(0, 'rgba(255,211,77,.34)');
        grd.addColorStop(1, 'rgba(255,211,77,0)');
      } else {
        grd.addColorStop(0, 'rgba(255,255,255,.28)');
        grd.addColorStop(1, 'rgba(255,255,255,0)');
      }
      c.fillStyle = grd;
      c.beginPath();
      c.arc(ct.x, ct.y - 2, glowR, 0, Math.PI * 2);
      c.fill();
      if (isVault) {
        c.save();
        c.translate(ct.x, ct.y - 2);
        c.rotate(t * 0.9);
        c.setLineDash([5, 5]);
        c.strokeStyle = 'rgba(255,211,77,.85)';
        c.lineWidth = 2;
        c.beginPath();
        c.arc(0, 0, 19, 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }
      drawEmoji(c, ct.emoji, ct.x, ct.y - 2 + bob, 26);
      if (isVault && !searchingThis) {
        drawPill(c, ct.name, ct.x, ct.y - 31, {
          bg: 'rgba(45,31,6,.92)', color: '#ffe08a', border: 'rgba(255,211,77,.6)', font: `800 10px ${UI_FONT}, ${EMOJI_FONT}`, h: 18, padX: 6,
        });
      }
    } else {
      drawEmoji(c, ct.emoji, ct.x, ct.y - 1, 24, 0.34);
      c.save();
      c.beginPath();
      c.arc(ct.x + 11, ct.y + 9, 7, 0, Math.PI * 2);
      c.fillStyle = 'rgba(25,110,68,.92)';
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = 'rgba(160,255,200,.85)';
      c.stroke();
      c.fillStyle = '#e8fff2';
      c.font = `900 9px ${UI_FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('✓', ct.x + 11, ct.y + 9.5);
      c.restore();
    }

    if (searchingThis) {
      const s = run.search;
      const prog = clamp(s.elapsed / s.duration, 0, 1);
      const w = 48, h = 7, bx = ct.x - w / 2;
      const pillY = Math.max(18, ct.y - 62);
      const by = pillY + 12;
      drawPill(c, '搜索中…', ct.x, by - 10, {
        bg: 'rgba(8,12,24,.9)', color: '#ffe08a', border: 'rgba(255,211,77,.55)', font: `800 10px ${UI_FONT}, ${EMOJI_FONT}`, h: 17, padX: 7,
      });
      c.save();
      rr(c, bx, by, w, h, h / 2);
      c.fillStyle = 'rgba(8,12,24,.9)';
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = 'rgba(255,255,255,.35)';
      c.stroke();
      if (prog > 0.02) {
        rr(c, bx + 1, by + 1, (w - 2) * prog, h - 2, (h - 2) / 2);
        c.fillStyle = '#ffd34d';
        c.fill();
      }
      c.restore();
    }
  }
}

function drawPlayer(c) {
  const p = run.player;
  const t = run.animTime;
  const chase = run.chasers > 0;
  c.save();
  c.fillStyle = 'rgba(0,0,0,.25)';
  c.beginPath();
  c.ellipse(p.x, p.y + 13, 14, 6.5, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
  drawEmoji(c, '🎒', p.x - p.face * 11, p.y + 9, 16);

  c.save();
  c.shadowColor = 'rgba(0,0,0,.28)';
  c.shadowBlur = 8;
  c.shadowOffsetY = 3;
  c.beginPath();
  c.arc(p.x, p.y, 15.5, 0, Math.PI * 2);
  c.fillStyle = p.hurtFlash > 0 ? '#ffcdd2' : '#fff4dc';
  c.fill();
  c.restore();
  c.save();
  c.beginPath();
  c.arc(p.x, p.y, 15.5, 0, Math.PI * 2);
  c.lineWidth = 2.8;
  c.strokeStyle = chase ? '#ff4d5f' : '#1a2238';
  c.stroke();
  if (p.invuln > 0 && p.hurtFlash > 0) {
    c.beginPath();
    c.arc(p.x, p.y, 18.5, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(255,77,95,.65)';
    c.lineWidth = 2;
    c.stroke();
  }
  c.restore();

  let face = '😎';
  if (p.hurtFlash > 0) face = '😵';
  else if (run.search) face = '🧐';
  else if (chase) face = '😱';
  else if (p.sprinting) face = '😤';
  const bob = p.moving ? Math.sin(t * 13) * 0.9 : Math.sin(t * 2.4) * 0.6;
  drawEmoji(c, face, p.x, p.y - 1 + bob, 26);
}

function drawEnemies(c) {
  const t = run.animTime;
  for (const e of run.enemies) {
    const stunned = e.stun > 0;
    const chase = e.state === 'chase';
    c.save();
    c.fillStyle = 'rgba(0,0,0,.22)';
    c.beginPath();
    c.ellipse(e.x, e.y + 13, 14, 6.5, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();

    c.save();
    c.shadowColor = 'rgba(0,0,0,.28)';
    c.shadowBlur = 8;
    c.shadowOffsetY = 3;
    c.beginPath();
    c.arc(e.x, e.y, 15, 0, Math.PI * 2);
    c.fillStyle = stunned ? '#e8e4da' : '#ffffff';
    c.fill();
    c.restore();
    c.save();
    c.beginPath();
    c.arc(e.x, e.y, 15, 0, Math.PI * 2);
    c.lineWidth = 2.6;
    c.strokeStyle = stunned ? '#8e96a8' : (chase ? '#ff4d5f' : e.color);
    c.stroke();
    c.restore();

    if (!stunned) {
      const bob = Math.sin(t * 3 + e.animPhase) * 0.8;
      drawEmoji(c, e.emoji, e.x, e.y - 1 + bob, 25);
    } else {
      drawEmoji(c, '😵', e.x, e.y - 1, 25);
      c.save();
      c.beginPath();
      c.arc(e.x, e.y, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(e.stun / STICKER_STUN, 0, 1));
      c.strokeStyle = 'rgba(255,211,77,.88)';
      c.lineWidth = 2.5;
      c.stroke();
      c.restore();
      drawEmoji(c, '💫', e.x + 12, e.y - 14, 13);
    }

    drawPill(c, e.name, e.x, e.y + 25, {
      bg: 'rgba(8,13,27,.82)',
      color: chase ? '#ffd7dc' : '#e9eefc',
      border: chase ? 'rgba(255,77,95,.75)' : 'rgba(255,255,255,.16)',
      font: `800 10px ${UI_FONT}, ${EMOJI_FONT}`, h: 17, padX: 6,
    });

    if (chase && !stunned) {
      c.save();
      c.beginPath();
      c.arc(e.x + 12, e.y - 17, 8, 0, Math.PI * 2);
      c.fillStyle = '#ff4d5f';
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = '#fff0f2';
      c.stroke();
      c.fillStyle = '#fff';
      c.font = `900 12px ${UI_FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('!', e.x + 12, e.y - 16.5);
      c.restore();
    }
    if (e.bubble && e.bubbleT > 0) drawBubble(c, e.x, e.y - 42, e.bubble);
  }
}

function drawEffects(c) {
  for (const fx of run.effects) {
    const k = clamp(fx.life / fx.maxLife, 0, 1);
    if (fx.type === 'ring') {
      const r = fx.startR + (fx.endR - fx.startR) * (1 - k);
      c.save();
      c.globalAlpha = k * 0.85;
      c.beginPath();
      c.arc(fx.x, fx.y, Math.max(0, r), 0, Math.PI * 2);
      c.strokeStyle = fx.color;
      c.lineWidth = fx.width;
      c.stroke();
      c.restore();
    } else if (fx.type === 'spark') {
      c.save();
      c.globalAlpha = k;
      c.fillStyle = fx.color;
      c.beginPath();
      c.arc(fx.x, fx.y, fx.size * (0.6 + 0.4 * k), 0, Math.PI * 2);
      c.fill();
      c.restore();
    } else if (fx.type === 'dust') {
      c.save();
      c.globalAlpha = k * 0.45;
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(fx.x, fx.y, fx.size, 0, Math.PI * 2);
      c.fill();
      c.restore();
    } else if (fx.type === 'float') {
      c.save();
      c.globalAlpha = clamp(k * 1.6, 0, 1);
      c.font = `900 ${fx.size}px ${UI_FONT}, ${EMOJI_FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(8,12,24,.75)';
      c.strokeText(fx.text, fx.x, fx.y);
      c.fillStyle = fx.color;
      c.fillText(fx.text, fx.x, fx.y);
      c.restore();
    }
  }
}

function render() {
  if (!run) return;
  ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
  ctx.drawImage(run.bg, 0, 0, W, H);
  drawExits(ctx);
  drawContainers(ctx);
  drawEnemies(ctx);
  drawPlayer(ctx);
  drawEffects(ctx);
}

// =====================================================================
//  Input events
// =====================================================================
function onKeyDown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const code = e.code;

  if (!dom.modal.classList.contains('hidden')) {
    if (code === 'Escape') {
      e.preventDefault();
      closeModal();
    }
    return;
  }

  if (state.mode === 'playing') {
    const gameKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyQ', 'Space', 'Tab', 'KeyB', 'Escape'];
    if (!gameKeys.includes(code)) return;
    e.preventDefault();

    if (code === 'Escape') {
      if (e.repeat) return;
      if (state.paused === 'bag') closeBag();
      else if (state.paused === 'menu') closePause();
      else if (!state.paused) openPause();
      return;
    }
    if (code === 'Tab' || code === 'KeyB') {
      if (e.repeat) return;
      toggleBag();
      return;
    }
    if (state.paused) return;
    if (code === 'KeyE') {
      if (!e.repeat) tryInteract();
      return;
    }
    if (code === 'Space') {
      if (!e.repeat) useSticker();
      return;
    }
    if (code === 'KeyQ') {
      if (!e.repeat) useHeal();
      return;
    }
    keys.add(code);
  }
}
function onKeyUp(e) {
  keys.delete(e.code);
}

function bindEvents() {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  dom.mapList.addEventListener('click', e => {
    const card = e.target.closest('.map-card');
    if (!card) return;
    ui.selectedMapId = card.dataset.map;
    sfx('click');
    renderLobby();
  });
  dom.mapDetail.addEventListener('click', e => {
    if (e.target.closest('#startRaidBtn')) {
      sfx('click');
      startRaid(ui.selectedMapId);
    }
  });
  dom.shopBtn.addEventListener('click', () => { sfx('click'); openModal('shop'); });
  dom.helpBtn.addEventListener('click', () => { sfx('click'); openModal('help'); });
  dom.soundBtn.addEventListener('click', toggleSound);

  dom.modal.addEventListener('click', e => {
    if (e.target === dom.modal) { closeModal(); return; }
    if (e.target.closest('[data-close-modal]')) { sfx('click'); closeModal(); return; }
    const buy = e.target.closest('[data-buy]');
    if (buy) { buyUpgrade(buy.dataset.buy); return; }
    if (e.target.closest('#resetSaveBtn')) resetSave();
  });

  dom.resultOverlay.addEventListener('click', e => {
    if (e.target.closest('#retryBtn')) {
      const id = run ? run.cfg.id : ui.selectedMapId;
      startRaid(id);
      return;
    }
    if (e.target.closest('#backBtn')) showLobby();
  });

  dom.hudBagBtn.addEventListener('click', toggleBag);
  dom.bagMini.addEventListener('click', toggleBag);
  dom.hudPauseBtn.addEventListener('click', () => { if (!state.paused) openPause(); });
  dom.bagCloseBtn.addEventListener('click', closeBag);
  dom.bagGrid.addEventListener('click', e => {
    const btn = e.target.closest('[data-drop]');
    if (!btn) return;
    dropItemByUid(Number(btn.dataset.drop));
  });
  dom.pauseResumeBtn.addEventListener('click', () => { sfx('click'); closePause(); });
  dom.pauseBagBtn.addEventListener('click', () => { sfx('click'); closePause(); openBag(); });
  dom.pauseRestartBtn.addEventListener('click', () => {
    const id = run ? run.cfg.id : null;
    if (!id) return;
    sfx('click');
    startRaid(id);
  });
  dom.pauseAbandonBtn.addEventListener('click', () => endRaid(false, 'abandon'));

  const autoPause = () => {
    keys.clear();
    if (state.mode === 'playing' && !state.paused && run && !run.over) openPause();
  };
  window.addEventListener('blur', autoPause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
}

// =====================================================================
//  Main loop, init & optional debug hooks
// =====================================================================
let lastFrameTs = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, Math.max(0, (ts - lastFrameTs) / 1000));
  lastFrameTs = ts;
  if (state.mode === 'playing' && run) {
    if (!state.paused && !run.over) update(dt);
    render();
  }
  requestAnimationFrame(frame);
}

function setupCanvas() {
  dom.canvas.width = W * RENDER_SCALE;
  dom.canvas.height = H * RENDER_SCALE;
  ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
}

function init() {
  setupCanvas();
  bindEvents();
  showLobby();
  lastFrameTs = performance.now();
  requestAnimationFrame(frame);
}

function installDebug() {
  window.__campusDebug = {
    getSnapshot() {
      return {
        mode: state.mode,
        paused: state.paused,
        selectedMapId: ui.selectedMapId,
        modal: ui.modal,
        save: JSON.parse(JSON.stringify(save)),
        run: run ? {
          cfgId: run.cfg.id,
          timeLeft: run.timeLeft,
          elapsed: run.elapsed,
          capacity: run.capacity,
          luck: run.luck,
          player: { x: run.player.x, y: run.player.y, hp: run.player.hp, maxHp: run.player.maxHp, heals: run.player.heals, stamina: run.player.stamina },
          bag: run.lootBag.map(it => ({ name: it.name, value: it.value, rarity: it.rarity, uid: it.uid })),
          containers: run.containers.map(c => ({ type: c.type, name: c.name, x: c.x, y: c.y, opened: c.opened })),
          exits: run.exits.map(e => ({ x: e.x, y: e.y, name: e.name })),
          enemies: run.enemies.map(e => ({ type: e.type, name: e.name, x: e.x, y: e.y, state: e.state, stun: e.stun, bubble: e.bubble })),
          search: run.search ? { name: run.search.container.name, elapsed: run.search.elapsed, duration: run.search.duration } : null,
          extract: { progress: run.extract.progress, exit: run.extract.exit ? run.extract.exit.name : null },
          activeExit: run.activeExit ? run.activeExit.name : null,
          stickerCd: run.stickerCd,
          chasers: run.chasers,
          over: run.over,
        } : null,
      };
    },
    startRaid, showLobby, openBag, closeBag, toggleBag, openPause, closePause,
    tryInteract, useHeal, useSticker, endRaid, openModal, closeModal, renderLobby,
    teleport(c, r) {
      if (!run) return;
      run.player.x = (c + 0.5) * TILE;
      run.player.y = (r + 0.5) * TILE;
    },
    teleportEnemy(index, c, r, mode = 'patrol') {
      const e = run && run.enemies[index];
      if (!e) return;
      e.x = (c + 0.5) * TILE;
      e.y = (r + 0.5) * TILE;
      e.path = [];
      e.repathT = 0;
      e.targetC = null;
      e.targetR = null;
      e.wait = 0;
      if (mode === 'chase') {
        e.state = 'chase';
        e.stun = 0;
        e.lostT = 0;
        e.lastSeenC = c;
        e.lastSeenR = r;
      } else if (mode === 'stun') {
        e.state = 'stunned';
        e.stun = STICKER_STUN;
      } else {
        e.state = 'patrol';
        e.stun = 0;
      }
    },
    setTime(sec) { if (run) run.timeLeft = sec; },
    unlockAll() { save.cleared = MAPS.slice(0, -1).map(m => m.id); persist(); renderLobby(); },
    setCoins(n) { save.coins = Math.max(0, Math.floor(n)); persist(); renderLobby(); if (ui.modal) renderModal(); },
    giveLoot(rarity, n = 1) {
      if (!run || !ITEM_POOL[rarity]) return;
      const room = Math.max(0, run.capacity - run.lootBag.length);
      for (let i = 0; i < Math.min(n, room); i++) run.lootBag.push({ ...pick(ITEM_POOL[rarity]), uid: ++uidCounter });
      refreshBagInfo();
      if (state.paused === 'bag') renderBagGrid();
    },
    hurt(n) { if (run) run.player.hp = Math.max(1, run.player.hp - n); },
    containersLeft() { return run ? run.containers.filter(c => !c.opened).length : 0; },
  };
}

if (new URLSearchParams(window.location.search).has('debug')) installDebug();
init();
})();
