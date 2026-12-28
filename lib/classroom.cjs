'use strict';

const fs = require('node:fs');
const path = require('node:path');
const RewardRules=require('../public/reward-rules.js');

const DEFAULT_CONFIG = Object.freeze({
  identity:{school:'四川省科学城春蕾学校',author:'信息科技李老师',crest:''},
  chapters:Array.from({length:3},()=>({name:'',pressure:1,spawn:0,towerScale:1,zh:'',en:''})),
  classGrades:{},
  classYears:{},
  battleMinutes: 10,
  graphicsQuality: 'standard',
  typingRequirements: { minAccuracy: 80, minCpm: 15 },
  games: { practice: true, race: true, moba: true, defense: true, farm: true },
  rewards: {dailyFirst:{...RewardRules.defaults.dailyFirst},regular:{...RewardRules.defaults.regular},participation:2,podium:[30,20,10]},
  runnerExchange:{coinCost:50,points:5},
  farm: {
    dayMs: 86400000, stageCount: 3, waterDurationMs:300000, waterGrowthPercent:25, landPrices: [0, 40, 80, 140, 220, 320],
    wateringCanPrice: 180, wateringCanUpgradePrice: 360, fertilizerPrice: 18, fertilizerBoostPercent: 20,
    skinPrice: 100, coinExchangeCost: 50, coinExchangePoints: 5,
    stealPercent: 10, stealCooldownMs: 86400000, marketVolatility: 20, bankDailyRateBp: 10,
    cropPrices: { pasture: 0, carrot: 4, wheat: 6, berry: 9 }, cropRewards: { pasture: 2, carrot: 12, wheat: 20, berry: 32 },
    cropYields: { pasture: 1, carrot: 3, wheat: 4, berry: 4 }
  },
  shop: []
});

function clone(value) { return JSON.parse(JSON.stringify(value)); }
// The JSON stock is an explicit teacher setting. SQLite keeps both that setting
// and the remaining quantity, so reading settings or restarting never restocks.
function syncShopInventory(db, shop, resetStock = false) {
  db.exec('SAVEPOINT classroom_inventory');
  try {
    db.exec('CREATE TABLE IF NOT EXISTS inventory(item_id TEXT PRIMARY KEY,stock INTEGER NOT NULL,configured_stock INTEGER)');
    const columns = db.prepare('PRAGMA table_info(inventory)').all();
    if (!columns.some(column => column.name === 'configured_stock')) db.exec('ALTER TABLE inventory ADD COLUMN configured_stock INTEGER');
    const insert = db.prepare('INSERT OR IGNORE INTO inventory(item_id,stock,configured_stock) VALUES(?,?,?)');
    const baseline = db.prepare('UPDATE inventory SET configured_stock=? WHERE item_id=? AND configured_stock IS NULL');
    const revise = db.prepare('UPDATE inventory SET stock=?,configured_stock=? WHERE item_id=? AND configured_stock<>?');
    const reset = resetStock && db.prepare('UPDATE inventory SET stock=?,configured_stock=? WHERE item_id=?');
    for (const item of shop) {
      insert.run(item.id, item.stock, item.stock);
      // Existing inventories predate configured_stock: preserve their balance.
      baseline.run(item.stock, item.id);
      revise.run(item.stock, item.stock, item.id, item.stock);
      if (reset) reset.run(item.stock, item.stock, item.id);
    }
    db.exec('RELEASE classroom_inventory');
  } catch (error) {
    db.exec('ROLLBACK TO classroom_inventory; RELEASE classroom_inventory');
    throw error;
  }
}
function shopWithStock(db, shop) {
  const stocks = new Map(db.prepare('SELECT item_id,stock FROM inventory').all().map(row => [row.item_id, row.stock]));
  return shop.map(item => ({ ...item, stock: stocks.get(item.id) ?? item.stock }));
}
function own(object, key) { return Object.prototype.hasOwnProperty.call(object, key); }
function rejectUnknown(input, allowed, label) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error(`${label}必须是对象`);
  for (const key of Object.keys(input)) if (!allowed.includes(key)) throw new Error(`${label}包含不允许的字段：${key}`);
}
function integer(value, label, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${label}范围无效`);
  return value;
}
// Administrative year is independent from the allowed vocabulary grades.
function yearOf(config,name=''){
  if(Object.hasOwn(config.classYears||{},name))return config.classYears[name];
  const m=/^([一二三四五六1-6])(?:年级|年|(?=[（(【]\s*[一二三四五六七八九十\d]+\s*[）)】]班?$))/.exec(name);
  return m ? Number(m[1]) || '一二三四五六'.indexOf(m[1])+1 : 0;
}
function gradeShop(shop,year){
  return shop.filter(item=>!item.grade || item.grade===year);
}
function mergeConfig(current, input) {
  rejectUnknown(input, ['games', 'rewards', 'farm', 'runnerExchange', 'shop', 'identity','chapters','classGrades','classYears','battleMinutes','graphicsQuality','typingRequirements'], '配置');
  const next = clone(current);
  if(own(input,'classYears')){
    const years=input.classYears;
    if(!years||typeof years!=='object'||Array.isArray(years)||Object.keys(years).length>10000)throw Error('班级年级设置无效');
    next.classYears=Object.fromEntries(Object.entries(years).map(([name,year])=>{
      if(!name.trim()||name.length>40)throw Error('班级名称无效');
      return [name,integer(year,'班级年级',0,6)];
    }));
  }
  if(own(input,'classGrades')){
    const choices=input.classGrades;
    if(!choices||typeof choices!=='object'||Array.isArray(choices)||Object.keys(choices).length>10000)throw Error('班级词库设置无效');
    next.classGrades=Object.fromEntries(Object.entries(choices).map(([name,grades])=>{
      if(!name.trim()||name.length>40||!Array.isArray(grades)||grades.length<1||grades.length>6||grades.some(g=>!Number.isInteger(g)||g<1||g>6)||new Set(grades).size!==grades.length)throw Error('每个班请勾选 1–6 年级的词库');
      return [name,[...grades].sort()];
    }));
  }
  if(own(input,'graphicsQuality')){
    if(!['standard','lite'].includes(input.graphicsQuality))throw Error('请选择标准 3D 或低配 2D');
    next.graphicsQuality=input.graphicsQuality;
  }
  if(own(input,'battleMinutes')) next.battleMinutes=integer(input.battleMinutes,'推塔时长（分钟）',1,60);
  if(own(input,'typingRequirements')){
    rejectUnknown(input.typingRequirements,['minAccuracy','minCpm'],'打字合格标准');
    if(own(input.typingRequirements,'minAccuracy'))next.typingRequirements.minAccuracy=integer(input.typingRequirements.minAccuracy,'最低准确率',0,100);
    if(own(input.typingRequirements,'minCpm'))next.typingRequirements.minCpm=integer(input.typingRequirements.minCpm,'最低速度',0,1000);
  }
  if(own(input,'identity')){
    rejectUnknown(input.identity,['school','author','crest'],'学校信息');
    for(const [k,v] of Object.entries(input.identity)){
      if(k==='crest'){
        if(typeof v!=='string'||v.length>60000||(v&&!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(v)))throw Error('校徽格式不正确');
        next.identity[k]=v;
      }else{
        if(typeof v!=='string'||!v.trim()||v.length>48)throw Error('请填写学校与作者，每项最多48字');
        next.identity[k]=v.trim();
      }
    }
  }
  if(own(input,'chapters')){
    if(!Array.isArray(input.chapters)||input.chapters.length!==3)throw Error('请设置三个关卡');
    next.chapters=input.chapters.map((part,i)=>{
      rejectUnknown(part,Object.keys(DEFAULT_CONFIG.chapters[i]),'推塔关卡');
      const row={...next.chapters[i],...part};
      for(const key of ['name','zh','en']){
        if(typeof row[key]!=='string'||row[key].length>(key==='name'?24:240))throw Error('请检查关卡名称和词句长度');
        row[key]=row[key].trim().replace(/\s+/g,' ');
      }
      if(row.zh&&!/[\u3400-\u9fff]/.test(row.zh))throw Error('中文词句需包含汉字');
      if(row.en&&!/[a-z]/i.test(row.en))throw Error('英文词句需包含英文单词');
      if(![.8,1,1.2].includes(row.pressure)||![0,8,10,12].includes(row.spawn)||![.8,1,1.25].includes(row.towerScale))throw Error('请检查关卡难度');
      return row;
    });
  }
  if (own(input, 'games')) {
    rejectUnknown(input.games, Object.keys(DEFAULT_CONFIG.games), 'games');
    for (const [key, value] of Object.entries(input.games)) {
      if (typeof value !== 'boolean') throw new Error(`games.${key}必须是布尔值`);
      next.games[key] = value;
    }
  }
  if (own(input, 'rewards')) {
    // Accept old settings when opening an existing classroom. Career rewards
    // are retired and are never exposed or awarded by the new configuration.
    rejectUnknown(input.rewards,[...Object.keys(DEFAULT_CONFIG.rewards),'tutorial','lesson','firstHarvest','firstWin','gameCompletion'],'rewards');
    for(const key of ['dailyFirst','regular'])if(own(input.rewards,key)){
      rejectUnknown(input.rewards[key],RewardRules.categories,'rewards.'+key);
      for(const game of RewardRules.categories)if(own(input.rewards[key],game))next.rewards[key][game]=integer(input.rewards[key][game],'rewards.'+key+'.'+game,0,10000);
    }
    if(own(input.rewards,'participation'))next.rewards.participation=integer(input.rewards.participation,'rewards.participation',0,10000);
    if (own(input.rewards, 'podium')) {
      if (!Array.isArray(input.rewards.podium) || input.rewards.podium.length !== 3) throw new Error('rewards.podium必须包含三项');
      next.rewards.podium = input.rewards.podium.map((v, i) => integer(v, `rewards.podium[${i}]`, 0, 10000));
    }
  }
  if(own(input,'runnerExchange')){
    rejectUnknown(input.runnerExchange,['coinCost','points'],'runnerExchange');
    for(const key of ['coinCost','points'])if(own(input.runnerExchange,key))next.runnerExchange[key]=integer(input.runnerExchange[key],'runnerExchange.'+key,0,10000000);
  }
  if (own(input, 'farm')) {
    const farm = input.farm;
    rejectUnknown(farm, Object.keys(DEFAULT_CONFIG.farm), 'farm');
    for (const key of ['dayMs','waterDurationMs','waterGrowthPercent','wateringCanPrice','wateringCanUpgradePrice','fertilizerPrice','fertilizerBoostPercent','skinPrice','coinExchangeCost','coinExchangePoints','stealPercent','stealCooldownMs','marketVolatility','bankDailyRateBp']) {
      if (own(farm, key)) {
        const max = ['dayMs','waterDurationMs','stealCooldownMs'].includes(key) ? 31536000000 : ['stealPercent','waterGrowthPercent'].includes(key) ? 100 : key==='fertilizerBoostPercent' ? 50 : key === 'marketVolatility' ? 40 : key === 'bankDailyRateBp' ? 100 : 10000000;
        next.farm[key] = integer(farm[key], 'farm.'+key, ['dayMs','waterDurationMs','stealCooldownMs'].includes(key) ? 60000 : 0, max);
      }
    }
    if (own(farm, 'stageCount') && farm.stageCount !== 3) throw new Error('farm.stageCount固定为3');
    for (const key of ['landPrices', 'cropPrices', 'cropRewards', 'cropYields']) if (own(farm, key)) {
      if (key === 'landPrices') {
        if (!Array.isArray(farm[key]) || farm[key].length !== 6) throw new Error('farm.landPrices必须包含六项');
        next.farm[key] = farm[key].map((v, i) => integer(v, `farm.landPrices[${i}]`, 0, 10000000));
        if (next.farm.landPrices[0] !== 0) throw new Error('farm.landPrices[0]必须为0');
      } else {
        rejectUnknown(farm[key], ['pasture', 'carrot', 'wheat', 'berry'], `farm.${key}`);
        if(own(farm[key],'pasture')&&farm[key].pasture!==DEFAULT_CONFIG.farm[key].pasture)throw Error('牧草固定免费种植，每块收获 1 份，每份卖 2 金币');
        for (const crop of ['carrot', 'wheat', 'berry']) if (own(farm[key], crop)) next.farm[key][crop] = integer(farm[key][crop], `farm.${key}.${crop}`, key === 'cropYields' ? 1 : 0, key === 'cropYields' ? 100 : 10000000);
      }
    }
  }
  if (own(input, 'shop')) {
    if (!Array.isArray(input.shop) || input.shop.length > 500) throw new Error('shop必须是最多500项的数组');
    const seen = new Set();
    next.shop = input.shop.map((item, i) => {
      rejectUnknown(item, ['id', 'title', 'cost', 'stock', 'enabled', 'description','image','grade'], `shop[${i}]`);
      const { id, title, cost, stock, enabled, description } = item;
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || seen.has(id)) throw new Error(`shop[${i}].id无效或重复`);
      seen.add(id);
      if (typeof title !== 'string' || !title.trim() || title.length > 80) throw new Error(`shop[${i}].title无效`);
      if (typeof enabled !== 'boolean') throw new Error(`shop[${i}].enabled必须是布尔值`);
      if (typeof description !== 'string' || description.length > 300) throw new Error(`shop[${i}].description无效`);
      if(item.image!==undefined){
        if(typeof item.image!=='string'||item.image.length>61440||!/^data:image\/(?:jpeg|png);base64,[a-z0-9+/]+={0,2}$/i.test(item.image))throw Error('商品图片格式不正确或超过 60 KB');
        const buf=Buffer.from(item.image.split(',')[1],'base64');
        const png=item.image.startsWith('data:image/png;');
        if(buf.length<12||!(png?buf.subarray(0,8).toString('hex')==='89504e470d0a1a0a':buf.subarray(0,3).toString('hex')==='ffd8ff'))throw Error('请重新上传商品图片');
      }
      return { ...(own(item,'grade')?{grade:integer(item.grade,'奖品年级',0,6)}:{}), ...(item.image?{image:item.image}:{}), id, title: title.trim(), cost: integer(cost, `shop[${i}].cost`, 0, 10000000), stock: integer(stock, `shop[${i}].stock`, 0, 1000000), enabled, description };
    });
  }
  return next;
}

class ClassroomStore {
  constructor(directory) {
    this.directory = path.resolve(directory);
    fs.mkdirSync(this.directory, { recursive: true });
    this.file = path.join(this.directory, 'classroom-settings.json');
    if (fs.existsSync(this.file)) {
      const loaded = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      // Preserve custom classroom prices and migrate only the original 4.1 defaults.
      if(loaded.farm){
        if(!own(loaded,'battleMinutes')){
          if(loaded.farm.wateringCanPrice===90) loaded.farm.wateringCanPrice=180;
          if(loaded.farm.wateringCanUpgradePrice===180) loaded.farm.wateringCanUpgradePrice=360;
        }
        delete loaded.farm.petPrice;
      }
      this.config = mergeConfig(clone(DEFAULT_CONFIG), loaded);
    } else {
      this.config = clone(DEFAULT_CONFIG);
      this._write(this.config);
    }
  }
  _write(config) {
    const temp = `${this.file}.${process.pid}.${require('node:crypto').randomUUID()}.tmp`;
    try {
      const fd = fs.openSync(temp, 'wx', 0o600);
      try { fs.writeFileSync(fd, `${JSON.stringify(config, null, 2)}\n`, 'utf8'); fs.fsyncSync(fd); }
      finally { fs.closeSync(fd); }
      fs.renameSync(temp, this.file);
    } finally { try { fs.unlinkSync(temp); } catch {} }
  }
  publicConfig() {
    const config = clone(this.config);
    const database = path.join(this.directory, 'students.sqlite');
    if (!fs.existsSync(database)) return config;
    const { DatabaseSync } = require('./database.cjs');
    const db = new DatabaseSync(database);
    try {
      db.exec('PRAGMA busy_timeout=5000');
      syncShopInventory(db, this.config.shop);
      config.shop = shopWithStock(db, this.config.shop);
      return config;
    } finally { db.close(); }
  }
  // A teacher can edit several tabs before saving. Keep other shelves and
  // live stock untouched, even when a student redeems during the edit.
  updateShelves({grades,items,originalStock}){
    if(!Array.isArray(grades)||!grades.length||grades.some(g=>!Number.isInteger(g)||g<0||g>6)
      ||!Array.isArray(items)||items.some(i=>!grades.includes(i.grade??0)))throw Error('奖品分组无效');
    const current=this.publicConfig().shop, lookup=new Map(current.map(i=>[i.id,i]));
    const changed=items.map(item=>{
      const old=lookup.get(item.id);
      if(!old)return item;
      if(!Object.hasOwn(originalStock||{},item.id))throw Error('商品已更新，请刷新页面');
      if(old.stock===originalStock[item.id])return item;
      if(item.stock!==originalStock[item.id])throw Error('「'+old.title+'」库存刚刚发生变化，请刷新后再调整库存');
      return {...item,stock:old.stock};
    });
    return this.update({shop:[...current.filter(i=>!grades.includes(i.grade||0)),...changed]});
  }
  update(input) {
    // An unrelated settings change must preserve the actual remaining stock.
    const next = mergeConfig(this.publicConfig(), input);
    this._write(next);
    this.config = next;
    if (own(input, 'shop') && fs.existsSync(path.join(this.directory, 'students.sqlite'))) {
      const { DatabaseSync } = require('./database.cjs');
      const db = new DatabaseSync(path.join(this.directory, 'students.sqlite'));
      try { db.exec('PRAGMA busy_timeout=5000'); syncShopInventory(db, next.shop, true); }
      finally { db.close(); }
    }
    return this.publicConfig();
  }
}

module.exports = { yearOf, gradeShop, ClassroomStore, DEFAULT_CONFIG: clone(DEFAULT_CONFIG), syncShopInventory, shopWithStock };
