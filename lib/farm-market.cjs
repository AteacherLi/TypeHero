'use strict';

const CROPS = require('../public/farm-rules.js').cropIds;
function hash32(text) {
  let value = 2166136261;
  for (const char of String(text)) { value ^= char.charCodeAt(0); value = Math.imul(value, 16777619); }
  return value >>> 0;
}
function marketMove(day, key, volatility) {
  const seed = hash32(`${key}:${day}`);
  const noise = seed / 0xffffffff * 2 - 1;
  const phase = (hash32(key) / 0xffffffff) * Math.PI * 2;
  const cycle = Math.sin(day * .54 + phase) * .58 + Math.sin(day * .19 + phase * 1.7) * .42;
  return Math.max(-volatility, Math.min(volatility, Math.round((cycle * .7 + noise * .3) * volatility)));
}
function quote(base, day, key, volatility) { return Math.max(1, Math.round(base * (100 + marketMove(day, key, volatility)) / 100)); }
function farmMarket(now, config) {
  const dayMs = Math.max(60000, Number(config.dayMs) || 86400000);
  const day = Math.floor(now / dayMs);
  const volatility = Math.max(0, Math.min(40, Number(config.marketVolatility) || 0));
  const yields = config.cropYields || { carrot: 3, wheat: 4, berry: 4 };
  const rewards = config.cropRewards || { carrot: 12, wheat: 20, berry: 32 };
  const crops = Object.fromEntries(CROPS.map(seed => {
    const fixed=seed==='pasture';
    const base = fixed?2:Math.max(1, Math.round((Number(rewards[seed]) || 1) / Math.max(1, Number(yields[seed]) || 1)));
    const history = Array.from({ length: 7 }, (_, index) => { const d = day - 6 + index; return { day: d, date: new Date(d * dayMs).toISOString().slice(0,10), price: fixed?2:quote(base, d, seed, volatility) }; });
    const price = history.at(-1).price, previousPrice = history.at(-2).price, change = price - previousPrice;
    return [seed, { price, previousPrice, change, changePercent: Math.round(change / previousPrice * 1000) / 10, basePrice: base, history }];
  }));
  const baseStock = 30;
  const stock = { price: quote(baseStock, day, 'grain-index', volatility), history: Array.from({ length: 7 }, (_, index) => { const d = day - 6 + index; return { day: d, price: quote(baseStock, d, 'grain-index', volatility) }; }) };
  return { day, dayMs, date: new Date(now).toISOString().slice(0,10), volatility, crops, stock };
}
module.exports = { farmMarket, marketMove, quote };
