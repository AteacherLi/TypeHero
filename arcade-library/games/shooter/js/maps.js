/* ============================================================
 *  暗域突击 · 地图数据
 *  每张地图为 19 x 19 的战术网格，单元格边长 3 米。
 *  符号：. 空地   W 高墙   B 建筑   C 掩体箱   L 矮掩体
 *        P 立柱   T 树木   R 岩石   X 集装箱/大型障碍
 *        M 金属墙/机械   ^ 危险区域（可通行但会持续掉血）
 * ============================================================ */
(function (global) {
  'use strict';

  const CELL = 3;
  const SIZE = 19;
  const HALF = (SIZE * CELL) / 2;

  /** 会阻挡移动与视线的地图符号 */
  const BLOCKING = new Set(['W', 'B', 'C', 'L', 'P', 'T', 'R', 'X', 'M', 'S']);

  const MAPS = [
    {
      id: 'dawn-outpost',
      name: '黎明前哨',
      en: 'DAWN OUTPOST',
      tag: '黎明 · 军事前哨',
      desc: '晨光刚刚越过山脊，废弃前哨的补给箱散落在训练场各处。敌人不多，适合熟悉移动、瞄准与换弹节奏。',
      tip: '先解决最近的敌人，木箱是最好的掩体。',
      difficulty: 1, enemyCount: 8, waveCount: 2,
      mix: { grunt: 0.85, runner: 0.15 },
      start: [9, 16],
      grid: [
        '...................',
        '..W.....W.....W....',
        '....C.......C......',
        '..W...L...L...W....',
        '......W...W........',
        '..C.....C.....C....',
        '....W.......W......',
        '..L...W...W...L....',
        '...................',
        '..C.....C.....C....',
        '....W.......W......',
        '..L...W...W...L....',
        '....C.......C......',
        '..W...L...L...W....',
        '......L...L........',
        '..W.....W.....W....',
        '....C.......C......',
        '...................',
        '...................'
      ],
      theme: {
        skyTop: '#1b2a5e', skyHorizon: '#ff8a5c', skyBottom: '#2a2233',
        sunColor: '#ffd9a0', sunDir: [0.5, 0.35, -0.8], ambient: '#5c6b8c',
        fogColor: '#b97868', fogDensity: 0.0085,
        groundA: '#5d6b4b', groundB: '#4b5940',
        wall: '#8a8f99', wallTop: '#b8bcc4', accent: '#f28c38', accent2: '#3e8fb0',
        crate: '#9b6b3e', crateTop: '#c89457', building: '#7a8794', roof: '#3e4652',
        window: '#ffcf7a', leaf: '#4e7a4b', trunk: '#5b422c', rock: '#7d818a',
        metal: '#5c6672', container: '#3f7f8f', glow: '#ffb45c',
        pillar: '#c0c4cc', barrier: '#c9853f',
        hazard: '#ff5a2a', hazardDamage: 12,
        backdrop: 'mountains', weather: 'dust', weatherColor: '#ffd9a0',
        treeStyle: 'leafy', wallStyle: 'brick', buildingStyle: 'block',
        crateStyle: 'crate', barrierStyle: 'sandbag', emblem: '#ffb45c',
        sunStrength: 1.0, stars: 0, cloudOpacity: 0.35, cloudColor: '#ffd4b8'
      }
    },

    {
      id: 'dust-town',
      name: '荒漠小镇',
      en: 'DUST TOWN',
      tag: '正午 · 沙丘小镇',
      desc: '黄沙掩埋了小镇的大半街道，土坯房之间巷道狭窄。狙击手会占据远端高点，注意利用矮墙接近。',
      tip: '听到狙击枪独特的蓝色弹道后立刻横向移动。',
      difficulty: 1, enemyCount: 10, waveCount: 2,
      mix: { grunt: 0.7, runner: 0.2, sniper: 0.1 },
      start: [9, 16],
      grid: [
        '...................',
        '..BB...L...L...BB..',
        '..BB.........C.BB..',
        '......C...C........',
        '..BB..BB.BB..BB....',
        '..BB..BB.BB..BB....',
        '...................',
        '..C....P...P....C..',
        '.....L.......L.....',
        '..P...............P',
        '.....L.......L.....',
        '..C....P...P....C..',
        '...................',
        '..BB..BB.BB..BB....',
        '..BB..BB.BB..BB....',
        '......C...C........',
        '..BB...L...L...BB..',
        '..BB.........C.BB..',
        '...................'
      ],
      theme: {
        skyTop: '#2e5f9e', skyHorizon: '#ffd29a', skyBottom: '#6f4c35',
        sunColor: '#fff0c9', sunDir: [-0.4, 0.7, 0.3], ambient: '#9a8f86',
        fogColor: '#e2bb8d', fogDensity: 0.009,
        groundA: '#c79a5b', groundB: '#b7864a',
        wall: '#d2ad7c', wallTop: '#edd1a4', accent: '#e07b39', accent2: '#2e8b9a',
        crate: '#9c6c3f', crateTop: '#c9975b', building: '#c9a273', roof: '#7a4c2e',
        window: '#ffd27a', leaf: '#4f8f45', trunk: '#7a5a35', rock: '#b89a70',
        metal: '#7b6a57', container: '#b35b3a', glow: '#ffb04a',
        pillar: '#e2c79c', barrier: '#c58a4b',
        hazard: '#ff8a2a', hazardDamage: 10,
        backdrop: 'dunes', weather: 'dust', weatherColor: '#f5d9a6',
        treeStyle: 'palm', wallStyle: 'stone', buildingStyle: 'adobe',
        crateStyle: 'crate', barrierStyle: 'sandbag', emblem: '#e07b39',
        sunStrength: 1.1, stars: 0, cloudOpacity: 0.2, cloudColor: '#fff0d8'
      }
    },

    {
      id: 'emerald-jungle',
      name: '翡翠丛林',
      en: 'EMERALD JUNGLE',
      tag: '潮湿 · 雨林遗迹',
      desc: '藤蔓缠绕着倒塌的石墙，浓密的树冠遮住天光。视线很短，突击兵会从树后突然冲出，保持警惕。',
      tip: '不要站在空地中央，贴着掩体推进并优先处理近身的突击兵。',
      difficulty: 2, enemyCount: 12, waveCount: 2,
      mix: { grunt: 0.55, runner: 0.25, sniper: 0.2 },
      start: [9, 17],
      grid: [
        '...................',
        '..T....T.....T.....',
        '.....T...T.....T...',
        '..T.....W.W......T.',
        '....C........C.....',
        '..T...T.....T...T..',
        '......W.....W......',
        '..T.....P.P.....T..',
        '.....T.......T.....',
        '..T.....T.T.....T..',
        '.....T.......T.....',
        '..T.....P.P.....T..',
        '......W.....W......',
        '..T...T.....T...T..',
        '....C........C.....',
        '..T.....W.W......T.',
        '.....T...T.....T...',
        '..T....T.....T.....',
        '...................'
      ],
      theme: {
        skyTop: '#1e4f5c', skyHorizon: '#a8d9a0', skyBottom: '#2b4a3a',
        sunColor: '#fff4c9', sunDir: [0.35, 0.65, -0.4], ambient: '#7f9e8e',
        fogColor: '#8db896', fogDensity: 0.013,
        groundA: '#3f6b3f', groundB: '#335a36',
        wall: '#7a8a6a', wallTop: '#a5b58a', accent: '#d6a84a', accent2: '#2e7d6e',
        crate: '#7a5a36', crateTop: '#9c7a48', building: '#697a5a', roof: '#3b4a30',
        window: '#ffe38a', leaf: '#2f7a45', trunk: '#4a3524', rock: '#61705b',
        metal: '#4a5f52', container: '#3a6b53', glow: '#ffd166',
        pillar: '#93a482', barrier: '#8b6a42',
        hazard: '#3ddc97', hazardDamage: 8,
        backdrop: 'forest', weather: 'leaves', weatherColor: '#7bd88f',
        treeStyle: 'leafy', wallStyle: 'ruin', buildingStyle: 'ruin',
        crateStyle: 'crate', barrierStyle: 'concrete', emblem: '#ffd166',
        sunStrength: 1.0, stars: 0, cloudOpacity: 0.3, cloudColor: '#e6f5df'
      }
    },

    {
      id: 'polar-station',
      name: '极地冰站',
      en: 'POLAR STATION',
      tag: '暴雪 · 冰原科考站',
      desc: '暴风雪吞没了地平线，橙色集装箱在冰原上格外醒目。重装兵会顶着火力推进，利用集装箱绕后。',
      tip: '重装兵移动缓慢，保持距离瞄准头部造成双倍伤害。',
      difficulty: 2, enemyCount: 13, waveCount: 3,
      mix: { grunt: 0.5, runner: 0.2, sniper: 0.15, heavy: 0.15 },
      start: [9, 16],
      grid: [
        '...................',
        '..XX....C.....XX...',
        '..XX..........XX...',
        '.....L.....L.......',
        '..XX...XX.XX...XX..',
        '.......R...R.......',
        '..L...........L....',
        '.....XX...XX.......',
        '..C.....P.P.....C..',
        '.....L.......L.....',
        '..C.....P.P.....C..',
        '.....XX...XX.......',
        '..L...........L....',
        '.......R...R.......',
        '..XX...XX.XX...XX..',
        '.....L.....L.......',
        '..XX..........XX...',
        '..XX....C.....XX...',
        '...................'
      ],
      theme: {
        skyTop: '#163a63', skyHorizon: '#bfe6ff', skyBottom: '#d7edf9',
        sunColor: '#ffffff', sunDir: [0.35, 0.55, -0.4], ambient: '#9fb8d1',
        fogColor: '#d7e9f5', fogDensity: 0.012,
        groundA: '#dfeaf2', groundB: '#c7d8e6',
        wall: '#a9c8e0', wallTop: '#e8f5ff', accent: '#3a8fd6', accent2: '#ff8a3c',
        crate: '#6f95b5', crateTop: '#d7ebf8', building: '#8fb4d1', roof: '#eaf5fc',
        window: '#ffd27a', leaf: '#5e8f8a', trunk: '#5e4d42', rock: '#b6cadb',
        metal: '#647b8e', container: '#d95d39', glow: '#54d7ff',
        pillar: '#d8edf9', barrier: '#80b4d8',
        hazard: '#3bb8ff', hazardDamage: 10,
        backdrop: 'mountainsSnow', weather: 'snow', weatherColor: '#ffffff',
        treeStyle: 'pine', wallStyle: 'ice', buildingStyle: 'station',
        crateStyle: 'crate', barrierStyle: 'concrete', emblem: '#54d7ff',
        sunStrength: 0.95, stars: 0, cloudOpacity: 0.4, cloudColor: '#f2f9ff'
      }
    },

    {
      id: 'rust-factory',
      name: '废弃工厂',
      en: 'RUST FACTORY',
      tag: '黄昏 · 重工业废墟',
      desc: '生锈的管道与轰鸣的旧机器之间，浓烟遮蔽了晚霞。机械墙组成复杂通道，适合近身霰弹枪发挥。',
      tip: '切换 2 号霰弹枪，在狭窄通道里近距离作战。',
      difficulty: 2, enemyCount: 14, waveCount: 3,
      mix: { grunt: 0.45, runner: 0.2, heavy: 0.2, sniper: 0.15 },
      start: [9, 16],
      grid: [
        '...................',
        '..XXXX...X...XXXX..',
        '..X.............X..',
        '..X..MM.....MM..X..',
        '..X..M...C...M..X..',
        '.....M.......M.....',
        '..C..MM.....MM..C..',
        '...................',
        '..XX....P.P....XX..',
        '..XX...C...C...XX..',
        '..XX....P.P....XX..',
        '...................',
        '..C..MM.....MM..C..',
        '.....M.......M.....',
        '..X..M...C...M..X..',
        '..X..MM.....MM..X..',
        '..X.............X..',
        '..XXXX...X...XXXX..',
        '...................'
      ],
      theme: {
        skyTop: '#2a2f3a', skyHorizon: '#c47a4a', skyBottom: '#2e2622',
        sunColor: '#ffb36b', sunDir: [0.4, 0.35, 0.5], ambient: '#7d7b82',
        fogColor: '#6e5750', fogDensity: 0.013,
        groundA: '#5d5a57', groundB: '#4c4a48',
        wall: '#756f69', wallTop: '#9a938b', accent: '#e8782f', accent2: '#4c9bb0',
        crate: '#b06a2e', crateTop: '#d18a45', building: '#665f59', roof: '#3b3836',
        window: '#ffb24a', leaf: '#5b6b4a', trunk: '#5c4634', rock: '#6f6a64',
        metal: '#4f555d', container: '#a34e2e', glow: '#ff8c3a',
        pillar: '#7f7a75', barrier: '#c27b32',
        hazard: '#ff5a1f', hazardDamage: 14,
        backdrop: 'factory', weather: 'embers', weatherColor: '#ffb36b',
        treeStyle: 'dead', wallStyle: 'metal', buildingStyle: 'factory',
        crateStyle: 'crate', barrierStyle: 'tech', emblem: '#ff8c3a',
        sunStrength: 1.0, stars: 0, cloudOpacity: 0.45, cloudColor: '#8a6a5e'
      }
    },

    {
      id: 'neon-city',
      name: '霓虹都市',
      en: 'NEON CITY',
      tag: '深夜 · 赛博街区',
      desc: '酸雨落在霓虹灯牌上，高楼之间只有几条狭窄的街道。敌人数量明显增多，利用立柱和矮墙打游击。',
      tip: '开启 3 号狙击枪的瞄准镜（右键）控制长街。',
      difficulty: 3, enemyCount: 16, waveCount: 3,
      mix: { grunt: 0.4, runner: 0.25, sniper: 0.15, heavy: 0.2 },
      start: [9, 16],
      grid: [
        '...................',
        '..BB..BB..L..BB..BB',
        '..BB..BB.....BB..BB',
        '...................',
        '..BB...C.....C...BB',
        '..BB.............BB',
        '.....BB.....BB.....',
        '.....BB.....BB.....',
        '..L.............L..',
        '..C...............C',
        '..L.............L..',
        '.....BB.....BB.....',
        '.....BB.....BB.....',
        '..BB.............BB',
        '..BB...C.....C...BB',
        '...................',
        '..BB..BB.....BB..BB',
        '..BB..BB..L..BB..BB',
        '...................'
      ],
      theme: {
        skyTop: '#080b25', skyHorizon: '#3a1c62', skyBottom: '#090712',
        sunColor: '#8b6cff', sunDir: [-0.3, 0.25, -0.6], ambient: '#454377',
        fogColor: '#1a1633', fogDensity: 0.011,
        groundA: '#1e2034', groundB: '#17182b',
        wall: '#2a2f4a', wallTop: '#4a5480', accent: '#ff3d9a', accent2: '#33e6ff',
        crate: '#2b3555', crateTop: '#3d4a7a', building: '#1e2542', roof: '#0f1328',
        window: '#38e8ff', leaf: '#2e5560', trunk: '#3a2e4a', rock: '#3a3d5a',
        metal: '#343b5c', container: '#3c2d6e', glow: '#ff3d9a',
        pillar: '#5a6698', barrier: '#3a4675',
        hazard: '#33e6ff', hazardDamage: 10,
        backdrop: 'skyline', weather: 'rain', weatherColor: '#7fd8ff',
        treeStyle: 'crystal', wallStyle: 'tech', buildingStyle: 'tower',
        crateStyle: 'crystal', barrierStyle: 'tech', emblem: '#ff3d9a',
        sunStrength: 0.55, stars: 0.55, cloudOpacity: 0.2, cloudColor: '#2a2350'
      }
    },

    {
      id: 'ancient-ruins',
      name: '远古遗迹',
      en: 'ANCIENT RUINS',
      tag: '午后 · 失落神庙',
      desc: '金色阳光穿过断柱，苔藓覆盖着千年石板。地形四通八达，敌人会从多个方向包抄，别在一个位置停留太久。',
      tip: '中央石柱区是交叉火力点，绕外圈逐个击破更安全。',
      difficulty: 3, enemyCount: 16, waveCount: 3,
      mix: { grunt: 0.45, runner: 0.2, heavy: 0.15, sniper: 0.2 },
      start: [9, 16],
      grid: [
        '...................',
        '..P....W.....W....P',
        '.......W..C..W.....',
        '..W.....P...P.....W',
        '..W...T.......T...W',
        '.......W.....W.....',
        '..P..C..R.R..C..P..',
        '.......W.....W.....',
        '..T.....P.P.....T..',
        '.......R...R.......',
        '..T.....P.P.....T..',
        '.......W.....W.....',
        '..P..C..R.R..C..P..',
        '.......W.....W.....',
        '..W...T.......T...W',
        '..W.....P...P.....W',
        '.......W..C..W.....',
        '..P....W.....W....P',
        '...................'
      ],
      theme: {
        skyTop: '#264d59', skyHorizon: '#e6c68c', skyBottom: '#3b4a3a',
        sunColor: '#ffe2a1', sunDir: [-0.5, 0.55, -0.25], ambient: '#9c9481',
        fogColor: '#c2b18d', fogDensity: 0.010,
        groundA: '#6e7d55', groundB: '#5c6c48',
        wall: '#918f7b', wallTop: '#c3bfa4', accent: '#d4a64a', accent2: '#367e6f',
        crate: '#7b5c36', crateTop: '#a4834b', building: '#837f69', roof: '#4c4a3b',
        window: '#ffda85', leaf: '#4e7a45', trunk: '#5f4730', rock: '#7d8072',
        metal: '#606a5a', container: '#7a5c3c', glow: '#ffd36b',
        pillar: '#b8b299', barrier: '#a17d4e',
        hazard: '#f2c14e', hazardDamage: 8,
        backdrop: 'ruins', weather: 'leaves', weatherColor: '#e8cf8a',
        treeStyle: 'leafy', wallStyle: 'ruin', buildingStyle: 'ruin',
        crateStyle: 'crate', barrierStyle: 'concrete', emblem: '#ffd36b',
        sunStrength: 1.0, stars: 0, cloudOpacity: 0.3, cloudColor: '#fff0d0'
      }
    },

    {
      id: 'volcano-core',
      name: '熔岩火山',
      en: 'VOLCANO CORE',
      tag: '火山口 · 熔岩裂谷',
      desc: '脚下是暗红色的火山岩，炽热的熔岩池随时可能夺走生命。重装兵与狙击手混编，稍有不慎便会葬身火海。',
      tip: '熔岩池会持续灼烧，不要为了省路踩进去；用狙击枪点杀重装兵。',
      difficulty: 4, enemyCount: 18, waveCount: 3,
      mix: { grunt: 0.35, runner: 0.25, heavy: 0.25, sniper: 0.15 },
      start: [9, 17],
      grid: [
        '...................',
        '..R....W...W....R..',
        '.....^^.....^^.....',
        '..W..^^..C..^^..W..',
        '.....^^.....^^.....',
        '..R.....W.W.....R..',
        '....W.........W....',
        '..C...^^...^^...C..',
        '......^^.P.^^......',
        '..W...^^...^^...W..',
        '......^^.P.^^......',
        '..C...^^...^^...C..',
        '....W.........W....',
        '..R.....W.W.....R..',
        '.....^^.....^^.....',
        '..W..^^..C..^^..W..',
        '.....^^..C..^^.....',
        '..R....W...W....R..',
        '...................'
      ],
      theme: {
        skyTop: '#1b0d12', skyHorizon: '#d1421f', skyBottom: '#1a0a0a',
        sunColor: '#ff5a22', sunDir: [0.25, 0.3, -0.7], ambient: '#6b3a38',
        fogColor: '#4b1b18', fogDensity: 0.012,
        groundA: '#3a2d2c', groundB: '#2c2222',
        wall: '#3f3434', wallTop: '#5a4744', accent: '#ff6a2a', accent2: '#ffcf5a',
        crate: '#4a3228', crateTop: '#6a4532', building: '#3a2e2e', roof: '#1f1717',
        window: '#ff7a2a', leaf: '#7a3b2a', trunk: '#3d2b23', rock: '#4b3c39',
        metal: '#4b4141', container: '#5b2e25', glow: '#ff6a2a',
        pillar: '#5c4a45', barrier: '#6a3a2a',
        hazard: '#ff4a16', hazardDamage: 16,
        backdrop: 'volcano', weather: 'embers', weatherColor: '#ff8a3a',
        treeStyle: 'dead', wallStyle: 'obsidian', buildingStyle: 'obsidian',
        crateStyle: 'crate', barrierStyle: 'tech', emblem: '#ff6a2a',
        sunStrength: 1.2, stars: 0, cloudOpacity: 0.15, cloudColor: '#5a1d16'
      }
    },

    {
      id: 'storm-harbor',
      name: '港口风暴',
      en: 'STORM HARBOR',
      tag: '暴雨 · 集装箱码头',
      desc: '暴雨与雷声笼罩着码头，深水区在脚下翻涌。集装箱堆成迷宫，敌人会借助掩体逼近，注意侧翼。',
      tip: '浅水区会减速并造成伤害，沿着集装箱之间的干地移动。',
      difficulty: 3, enemyCount: 17, waveCount: 3,
      mix: { grunt: 0.4, sniper: 0.2, runner: 0.2, heavy: 0.2 },
      start: [9, 16],
      grid: [
        '...................',
        '..XX...~~...~~...XX',
        '..XX...~~...~~...XX',
        '...................',
        '..C...XXXX.XXXX...C',
        '......X......X.....',
        '..L...X..P...X...L.',
        '......X......X.....',
        '..XX....~~.~~....XX',
        '..XX....~~.~~....XX',
        '..XX....~~.~~....XX',
        '......X......X.....',
        '..L...X..P...X...L.',
        '......X......X.....',
        '..C...XXXX.XXXX...C',
        '...................',
        '..XX...~~...~~...XX',
        '..XX...~~...~~...XX',
        '...................'
      ],
      theme: {
        skyTop: '#182a3a', skyHorizon: '#6f8796', skyBottom: '#25323a',
        sunColor: '#cfe5f2', sunDir: [0.5, 0.4, 0.2], ambient: '#7c8d9a',
        fogColor: '#546b78', fogDensity: 0.011,
        groundA: '#6b655c', groundB: '#58544e',
        wall: '#6b7780', wallTop: '#96a3ad', accent: '#e0a23a', accent2: '#2e88a8',
        crate: '#8a5f36', crateTop: '#b27f4a', building: '#5f6b73', roof: '#39434b',
        window: '#ffd27a', leaf: '#5c7a5a', trunk: '#5a4634', rock: '#6f7780',
        metal: '#4f5e69', container: '#b84f36', glow: '#ffb84d',
        pillar: '#8b98a2', barrier: '#d28a3a',
        hazard: '#2f8fbf', hazardDamage: 12,
        backdrop: 'harbor', weather: 'rain', weatherColor: '#a7d7ff',
        treeStyle: 'dead', wallStyle: 'metal', buildingStyle: 'warehouse',
        crateStyle: 'crate', barrierStyle: 'tech', emblem: '#ffb84d',
        sunStrength: 0.7, stars: 0, cloudOpacity: 0.55, cloudColor: '#7d8f9c'
      }
    },

    {
      id: 'iron-fortress',
      name: '钢铁要塞',
      en: 'IRON FORTRESS',
      tag: '阴天 · 钢铁堡垒',
      desc: '厚重的混凝土与钢板把要塞切成层层防线，中央碉堡盘踞着精锐守军。重装兵数量大增，备好穿甲狙击弹。',
      tip: '听见重型武器充能声后立刻寻找掩体，不要与重装兵对射。',
      difficulty: 4, enemyCount: 20, waveCount: 3,
      mix: { grunt: 0.35, runner: 0.15, heavy: 0.3, sniper: 0.2 },
      start: [9, 16],
      grid: [
        '...................',
        '..WW.WW.....WW.WW..',
        '..W...W.....W...W..',
        '..W.L.W..C..W.L.W..',
        '..W...W.....W...W..',
        '..WWWWW.....WWWWW..',
        '...................',
        '..C....WW.WW....C..',
        '.......W...W.......',
        '.......W.P.W.......',
        '.......W...W.......',
        '..C....WWWWW....C..',
        '...................',
        '..WW.WW.....WW.WW..',
        '..W...W.....W...W..',
        '..W.L.W..C..W.L.W..',
        '..W...W.....W...W..',
        '..WWWWW.....WWWWW..',
        '...................'
      ],
      theme: {
        skyTop: '#252d38', skyHorizon: '#b7a58b', skyBottom: '#2c2a26',
        sunColor: '#f2d7a6', sunDir: [-0.4, 0.45, -0.4], ambient: '#8c8a83',
        fogColor: '#8d877c', fogDensity: 0.011,
        groundA: '#5e5e5b', groundB: '#4d4e4c',
        wall: '#777a7e', wallTop: '#a5a8ac', accent: '#c5452f', accent2: '#3d6f8a',
        crate: '#7a623f', crateTop: '#a88755', building: '#5e646b', roof: '#343a40',
        window: '#ffc04a', leaf: '#526a4f', trunk: '#4f4031', rock: '#6e7075',
        metal: '#3f4750', container: '#8a5a35', glow: '#ff9a3c',
        pillar: '#9599a0', barrier: '#a65a3a',
        hazard: '#ff7a2a', hazardDamage: 12,
        backdrop: 'castle', weather: 'dust', weatherColor: '#e3d5b8',
        treeStyle: 'dead', wallStyle: 'metal', buildingStyle: 'bunker',
        crateStyle: 'crate', barrierStyle: 'concrete', emblem: '#c5452f',
        sunStrength: 0.9, stars: 0, cloudOpacity: 0.5, cloudColor: '#b9b2a5'
      }
    },

    {
      id: 'shadow-dungeon',
      name: '幽暗地牢',
      en: 'SHADOW DUNGEON',
      tag: '永夜 · 地下迷宫',
      desc: '火把在潮湿的石壁上摇曳，狭窄的回廊里回荡着敌人的低语。突击兵速度极快，霰弹枪是地牢里的可靠伙伴。',
      tip: '在回廊拐角提前换弹，听到脚步声就准备近战火力。',
      difficulty: 4, enemyCount: 20, waveCount: 3,
      mix: { grunt: 0.35, runner: 0.3, heavy: 0.15, sniper: 0.2 },
      start: [9, 16],
      grid: [
        '...................',
        '..WWW...WWW...WWW..',
        '..W.........C...W..',
        '..W..P.....P....W..',
        '..W.....WWW.....W..',
        '..WWW...W.W...WWW..',
        '........W.W........',
        '..P..C..W.W..C..P..',
        '..W..W.......W..W..',
        '..W..W..P.P..W..W..',
        '..W..W.......W..W..',
        '..P..C..W.W..C..P..',
        '........W.W........',
        '..WWW...W.W...WWW..',
        '..W.....WWW.....W..',
        '..W..P.....P....W..',
        '..W...C.........W..',
        '..WWW...WWW...WWW..',
        '...................'
      ],
      theme: {
        skyTop: '#0b0d18', skyHorizon: '#2c2642', skyBottom: '#08070e',
        sunColor: '#7a6cff', sunDir: [0.3, 0.32, -0.5], ambient: '#64648f',
        fogColor: '#1b1a2c', fogDensity: 0.013,
        groundA: '#3d3d56', groundB: '#313148',
        wall: '#3e3e56', wallTop: '#5a5a7c', accent: '#7a5cff', accent2: '#ffb84a',
        crate: '#3a3048', crateTop: '#56466a', building: '#34344c', roof: '#1d1d2f',
        window: '#ffb84a', leaf: '#3b4a55', trunk: '#3a3030', rock: '#44445e',
        metal: '#3b3e55', container: '#44345f', glow: '#ffb84a',
        pillar: '#5e5e80', barrier: '#4b4668',
        hazard: '#7a5cff', hazardDamage: 14,
        backdrop: 'catacomb', weather: 'dust', weatherColor: '#8f8bd8',
        treeStyle: 'dead', wallStyle: 'dungeon', buildingStyle: 'dungeon',
        crateStyle: 'crate', barrierStyle: 'concrete', emblem: '#7a5cff',
        sunStrength: 0.85, stars: 0.35, cloudOpacity: 0, cloudColor: '#1d1a30'
      }
    },

    {
      id: 'sky-citadel',
      name: '天空之城',
      en: 'SKY CITADEL',
      tag: '云海 · 浮空圣殿',
      desc: '白色大理石神殿漂浮在云海之上，金色阳光洒满广场。这里的守军训练有素，重装兵与狙击手会协同作战。',
      tip: '在开阔广场上多利用矮墙，狙击枪的瞄准镜能发挥奇效。',
      difficulty: 4, enemyCount: 21, waveCount: 3,
      mix: { grunt: 0.35, runner: 0.2, sniper: 0.2, heavy: 0.25 },
      start: [9, 16],
      grid: [
        '...................',
        '..P....L.....L....P',
        '.......L.....L.....',
        '..L.....P...P.....L',
        '..L.....C...C.....L',
        '.......W.....W.....',
        '..P..L..P.P..L..P..',
        '.......W.....W.....',
        '..L.....P.P.....L..',
        '.......C...C.......',
        '..L.....P.P.....L..',
        '.......W.....W.....',
        '..P..L..P.P..L..P..',
        '.......W.....W.....',
        '..L.....C...C.....L',
        '..L.....P...P.....L',
        '.......L.....L.....',
        '..P....L.....L....P',
        '...................'
      ],
      theme: {
        skyTop: '#3276c7', skyHorizon: '#ffd7a8', skyBottom: '#e8f1fb',
        sunColor: '#fff2c8', sunDir: [0.3, 0.6, -0.5], ambient: '#b7c7dd',
        fogColor: '#cfe2f4', fogDensity: 0.009,
        groundA: '#e9e5dc', groundB: '#d5d2c8',
        wall: '#c9d3de', wallTop: '#f2f6fb', accent: '#e8b54a', accent2: '#4ba3d9',
        crate: '#d3b26a', crateTop: '#f0d594', building: '#cbd6e2', roof: '#e8b54a',
        window: '#ffe08a', leaf: '#e8c76a', trunk: '#b9954e', rock: '#c4ccd6',
        metal: '#97a8bb', container: '#d8b56a', glow: '#ffd76a',
        pillar: '#f1f4f8', barrier: '#dce6f0',
        hazard: '#7cd7ff', hazardDamage: 8,
        backdrop: 'clouds', weather: 'leaves', weatherColor: '#ffe6a8',
        treeStyle: 'gold', wallStyle: 'marble', buildingStyle: 'temple',
        crateStyle: 'crystal', barrierStyle: 'marble', emblem: '#ffd76a',
        sunStrength: 1.05, stars: 0, cloudOpacity: 0.6, cloudColor: '#fff6e6'
      }
    },

    {
      id: 'orbital-station',
      name: '轨道空间站',
      en: 'ORBITAL STATION',
      tag: '深空 · 废弃空间站',
      desc: '舷窗外是璀璨星河，失重的金属回廊中回荡着警报。敌人装备精良，反应堆核心周围是争夺焦点。',
      tip: '利用反应堆立柱规避集火，优先击杀狙击手与重装兵。',
      difficulty: 5, enemyCount: 22, waveCount: 3,
      mix: { grunt: 0.3, runner: 0.2, sniper: 0.2, heavy: 0.3 },
      start: [9, 16],
      grid: [
        '...................',
        '..XXX.....P.....XXX',
        '..X.............X..',
        '..X..LL.....LL..X..',
        '.....L..XXX..L.....',
        '.....L..X.X..L.....',
        '..C.....X.X.....C..',
        '..P.....X.X.....P..',
        '.....LL.....LL.....',
        '.........C.........',
        '.....LL.....LL.....',
        '..P.....X.X.....P..',
        '..C.....X.X.....C..',
        '.....L..X.X..L.....',
        '.....L..XXX..L.....',
        '..X..LL.....LL..X..',
        '..X.............X..',
        '..XXX.....P.....XXX',
        '...................'
      ],
      theme: {
        skyTop: '#03040b', skyHorizon: '#0c1230', skyBottom: '#02030a',
        sunColor: '#a8c4ff', sunDir: [0.3, 0.5, -0.6], ambient: '#5f6f9c',
        fogColor: '#050816', fogDensity: 0.004,
        groundA: '#3a4250', groundB: '#2c3340',
        wall: '#6a768a', wallTop: '#aebdd2', accent: '#38e8ff', accent2: '#ff9f3a',
        crate: '#59657a', crateTop: '#8f9bb0', building: '#444f63', roof: '#252c39',
        window: '#54e8ff', leaf: '#3c7f9f', trunk: '#5c6b7f', rock: '#4e576b',
        metal: '#748096', container: '#94502f', glow: '#38e8ff',
        pillar: '#b5c3d8', barrier: '#5d6d86',
        hazard: '#38e8ff', hazardDamage: 14,
        backdrop: 'space', weather: 'sparks', weatherColor: '#7fe9ff',
        treeStyle: 'crystal', wallStyle: 'tech', buildingStyle: 'station',
        crateStyle: 'tech', barrierStyle: 'tech', emblem: '#38e8ff',
        sunStrength: 0.8, stars: 1.0, cloudOpacity: 0, cloudColor: '#0a0e22'
      }
    },

    {
      id: 'crimson-arena',
      name: '血色竞技场',
      en: 'CRIMSON ARENA',
      tag: '血月 · 角斗场',
      desc: '环形石柱围绕中央沙场，血月把整座竞技场染成暗红。二十四名角斗士将分三波涌来，只有真正的战士能活到最后。',
      tip: '绕着石柱群做顺时针或逆时针移动，避免被包围。',
      difficulty: 5, enemyCount: 24, waveCount: 3,
      mix: { grunt: 0.35, runner: 0.25, heavy: 0.25, sniper: 0.15 },
      start: [9, 16],
      grid: [
        '...................',
        '....P.........P....',
        '.......L...L.......',
        '...P...P...P...P...',
        '......L.....L......',
        '..P..C.......C..P..',
        '.....L.......L.....',
        '...P...P...P...P...',
        '..L.....C.C.....L..',
        '..C.....P.P.....C..',
        '..L.....C.C.....L..',
        '...P...P...P...P...',
        '.....L.......L.....',
        '..P..C.......C..P..',
        '......L.....L......',
        '...P...P...P...P...',
        '.......L...L.......',
        '....P.........P....',
        '...................'
      ],
      theme: {
        skyTop: '#2a0f1a', skyHorizon: '#d65a3a', skyBottom: '#2b0e0e',
        sunColor: '#ffb27a', sunDir: [0.2, 0.5, -0.5], ambient: '#8a6a6a',
        fogColor: '#6b2b2a', fogDensity: 0.012,
        groundA: '#8f4a36', groundB: '#7a3d2e',
        wall: '#7a5a50', wallTop: '#a98570', accent: '#ffc24a', accent2: '#e03e3e',
        crate: '#6b452f', crateTop: '#94623f', building: '#6f4a3e', roof: '#3e2620',
        window: '#ffca6a', leaf: '#7b5c46', trunk: '#4a3428', rock: '#76574b',
        metal: '#5d4a44', container: '#8c3b2a', glow: '#ffb44a',
        pillar: '#c8a98a', barrier: '#a56843',
        hazard: '#ff5a2a', hazardDamage: 15,
        backdrop: 'colosseum', weather: 'dust', weatherColor: '#ffcf9a',
        treeStyle: 'dead', wallStyle: 'stone', buildingStyle: 'arena',
        crateStyle: 'crate', barrierStyle: 'sandbag', emblem: '#ffc24a',
        sunStrength: 1.15, stars: 0, cloudOpacity: 0.2, cloudColor: '#8a3a2e'
      }
    },

    {
      id: 'shadow-throne',
      name: '暗影王座',
      en: 'SHADOW THRONE',
      tag: '终局 · 虚空王座',
      desc: '紫黑色的王座大厅悬浮在虚空之中，暗影领主在最后一波亲自降临。他拥有极高的生命值并会发射扇形弹幕，击败他即可完成全部征途。',
      tip: '最终波次保留狙击枪与治疗包；暗影领主蓄力时绕到石柱后方。',
      difficulty: 5, enemyCount: 26, waveCount: 3,
      mix: { grunt: 0.3, runner: 0.25, heavy: 0.2, sniper: 0.15 },
      boss: true,
      start: [9, 17],
      grid: [
        '...................',
        '..W..P.......P..W..',
        '.....P...C...P.....',
        '..P.....W.W.....P..',
        '........W.W........',
        '..C...W.....W...C..',
        '......W..C..W......',
        '..P...W.....W...P..',
        '......W.....W......',
        '..C...W..B..W...C..',
        '......W..B..W......',
        '..P...W.....W...P..',
        '......W..C..W......',
        '..C...W.....W...C..',
        '........W.W........',
        '..P.....W.W.....P..',
        '.....P...C...P.....',
        '..W..P.......P..W..',
        '...................'
      ],
      theme: {
        skyTop: '#08040f', skyHorizon: '#52246a', skyBottom: '#05030a',
        sunColor: '#9a5cff', sunDir: [0.15, 0.35, -0.7], ambient: '#54467c',
        fogColor: '#150b24', fogDensity: 0.014,
        groundA: '#262036', groundB: '#1d182a',
        wall: '#2d2740', wallTop: '#4b3e6b', accent: '#a45cff', accent2: '#ff4a8a',
        crate: '#3a2555', crateTop: '#5c3a8a', building: '#231c35', roof: '#120d1e',
        window: '#ff4a8a', leaf: '#5c3a8a', trunk: '#3a2a4a', rock: '#342b4a',
        metal: '#3a3352', container: '#3c285e', glow: '#a45cff',
        pillar: '#5a4b82', barrier: '#392c58',
        hazard: '#a45cff', hazardDamage: 15,
        backdrop: 'crystals', weather: 'embers', weatherColor: '#c08cff',
        treeStyle: 'crystal', wallStyle: 'obsidian', buildingStyle: 'throne',
        crateStyle: 'crystal', barrierStyle: 'tech', emblem: '#ff4a8a',
        sunStrength: 1.1, stars: 0.5, cloudOpacity: 0.1, cloudColor: '#2a1640'
      }
    }
  ];

  /* ---------- 小工具 ---------- */
  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(function (c) { return c + c; }).join('') : h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function cellToWorld(cx, cz) {
    return { x: -HALF + (cx + 0.5) * CELL, z: -HALF + (cz + 0.5) * CELL };
  }

  function worldToCell(x, z) {
    return { x: Math.floor((x + HALF) / CELL), z: Math.floor((z + HALF) / CELL) };
  }

  function inBounds(cx, cz) {
    return cx >= 0 && cz >= 0 && cx < SIZE && cz < SIZE;
  }

  function charAt(map, cx, cz) {
    if (!inBounds(cx, cz)) return 'W';
    return map.grid[cz][cx] || '.';
  }

  function isBlockingChar(ch) {
    return BLOCKING.has(ch);
  }

  /** 返回地图全部可行走（非阻挡）格子 */
  function walkableCells(map, allowHazard) {
    const out = [];
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const ch = map.grid[z][x];
        if (isBlockingChar(ch)) continue;
        if ((ch === '^' || ch === '~') && !allowHazard) continue;
        out.push({ x: x, z: z });
      }
    }
    return out;
  }

  /** 地图数据自检，返回错误数组 */
  function validateMap(map) {
    const errors = [];
    if (!map.grid || map.grid.length !== SIZE) errors.push(map.id + ': 行数不是 ' + SIZE);
    else {
      for (let z = 0; z < SIZE; z++) {
        if (map.grid[z].length !== SIZE) errors.push(map.id + ': 第 ' + z + ' 行长度为 ' + map.grid[z].length);
        for (let x = 0; x < SIZE; x++) {
          const ch = map.grid[z][x];
          if ('.#WBCLPTRXM^~S'.indexOf(ch) === -1) errors.push(map.id + ': 未知符号 ' + ch + ' @' + x + ',' + z);
        }
      }
    }
    if (map.start) {
      const sx = map.start[0], sz = map.start[1];
      if (!inBounds(sx, sz) || isBlockingChar(charAt(map, sx, sz)) || charAt(map, sx, sz) === '^' || charAt(map, sx, sz) === '~') {
        errors.push(map.id + ': 出生点不可用 (' + sx + ',' + sz + ')');
      }
    }
    return errors;
  }

  global.MAP_DATA = {
    CELL: CELL, SIZE: SIZE, HALF: HALF, BLOCKING: BLOCKING,
    MAPS: MAPS, hexToRgb: hexToRgb, cellToWorld: cellToWorld, worldToCell: worldToCell,
    inBounds: inBounds, charAt: charAt, isBlockingChar: isBlockingChar,
    walkableCells: walkableCells, validateMap: validateMap
  };
})(window);
