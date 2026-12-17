export const DEFAULT_BATTLE_MS = 10 * 60000;
export const ITEMS = Object.freeze({
  sword: Object.freeze({ name:'长剑', cost:60, attack:10, detail:'普通攻击伤害 +10' }),
  boots: Object.freeze({ name:'疾行靴', cost:50, speed:3, detail:'英雄移动速度 +30%' }),
  shield: Object.freeze({ name:'生命护盾', cost:70, health:50, detail:'生命上限 +50，存活时回复 50' }),
  focus: Object.freeze({ name:'聚能水晶', cost:80, detail:'每打对一字额外获得 1 能量' }),
  armor: Object.freeze({ name:'守护铠甲', cost:90, detail:'英雄受到的伤害降低 20%' }),
  hourglass: Object.freeze({ name:'流光沙漏', cost:100, detail:'新施放的技能冷却缩短 20%' })
});

export function buyEquipment(hero,key) {
  if(typeof key!=='string'||!Object.hasOwn(ITEMS,key))return '未知装备';
  const item=ITEMS[key];
  if(hero.items[key])return '已经装备';
  if(hero.gold<item.cost)return '金币不足';
  hero.gold-=item.cost;
  hero.items[key]=true;
  if(item.attack)hero.atk+=item.attack;
  if(item.speed)hero.speed+=item.speed;
  if(item.health){
    hero.maxHP+=item.health;
    if(hero.hp>0)hero.hp=Math.min(hero.maxHP,hero.hp+item.health);
  }
  return '购买成功';
}

export const typingEnergy = (hero,count) => Math.min(100,hero.energy+count*(hero.items.focus?3.4:2.4));
export const incomingDamage = (hero,amount) => hero.items?.armor ? amount*.8 : amount;
export const cooldownSeconds = (hero,skill) => hero.items.hourglass ? skill.cooldown*.8 : skill.cooldown;
