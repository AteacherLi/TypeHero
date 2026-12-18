// The client displays these values. Only the server debits coins and rolls for protection.
(function(root){
  'use strict';
  const pets = {
    duck:   {name:'小黄鸭', rarity:'普通', price:60,   guard:10},
    rabbit: {name:'雪兔',   rarity:'普通', price:100,  guard:20},
    cat:    {name:'橘猫',   rarity:'少见', price:160,  guard:30},
    dog:    {name:'柴犬',   rarity:'少见', price:240,  guard:45},
    fox:    {name:'赤狐',   rarity:'稀有', price:400,  guard:60},
    panda:  {name:'熊猫',   rarity:'史诗', price:700,  guard:80},
    dragon: {name:'翡翠龙', rarity:'传说', price:1000, guard:100}
  };
  for(const item of Object.values(pets)) Object.freeze(item);
  function landPrice(config,index){
    if(!Number.isInteger(index)||index<0||index>=100) return null;
    const prices=config?.landPrices??[0,40,80,140,220,320];
    return prices[index]??Math.min(10000000,prices[5]+40*Math.ceil((index-5)/5));
  }
  // The starter beds and the south field share columns. The path between
  // rows 1 and 2 adds world-space distance, but contains no planting row.
  const maxLand=100,positions=[],rows=[];
  function addBed(col,row){
    rows[row]??=new Map();
    rows[row].set(col,positions.length);
    positions.push(Object.freeze({col,row,x:col*4.6,z:row<2?1.5+row*4.9:14.4+(row-2)*4.9}));
  }
  for(let row=0;row<2;row++)for(let col=-1;col<=1;col++)addBed(col,row);
  for(let band=0;positions.length<maxLand;band++){
    for(let row=0;row<=band;row++){
      for(const col of [0,-1,1,-2,2,-3,3,-4,4,-5,5]){
        if(Math.max(row,Math.abs(col)-1)===band&&positions.length<maxLand)addBed(col,row+2);
      }
    }
  }
  function waterArea(index,landCount,tier=0){
    if(!Number.isInteger(index)||!Number.isInteger(landCount)||index<0||index>=landCount||index>=maxLand||
       !Number.isInteger(tier)||tier<0||tier>3)return [];
    if(!tier)return [index];
    const {col,row}=positions[index];
    // Try every square containing the pointer. Prefer more unlocked beds,
    // then the closest centre. Crop state never shifts the footprint.
    let best=[],distance=Infinity;
    for(let dy=0;dy<=tier;dy++)for(let dx=0;dx<=tier;dx++){
      const d=(2*dx-tier)**2+(2*dy-tier)**2;
      const area=[];
      for(let y=row-dy;y<=row-dy+tier;y++){
        const line=rows[y];
        if(!line)continue;
        for(let x=col-dx;x<=col-dx+tier;x++){
          const id=line.get(x);
          if(id!==undefined&&id<landCount)area.push(id);
        }
      }
      if(area.length>best.length||(area.length===best.length&&d<distance)){
        best=area;distance=d;
      }
    }
    return best.sort((a,b)=>a-b);
  }
  function upgradeCost(cfg,tier=0){
    if(!Number.isInteger(tier)||tier<0||tier>=3)return null;
    return (cfg?.wateringCanUpgradePrice??360)*(tier+1);
  }
  const cropIds=Object.freeze(['pasture','carrot','wheat','berry']);
  const rules=Object.freeze({cropIds,pets:Object.freeze(pets),landPrice,maxLand,positions:Object.freeze(positions),waterArea,upgradeCost});
  if(typeof module==='object' && module.exports) module.exports=rules;
  else root.FarmRules=rules;
})(globalThis);
