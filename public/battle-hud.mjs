import { ITEMS, cooldownSeconds } from './battle-rules.mjs';
import { SKILLS } from './battle-simulation.mjs';
export function mountBattleHUD({remote,audio,command,drawHUD,reduced=false,skillSlots=new Map()}){
  let shopObserver;
  if(!document.getElementById('moba-hud'))return null;
  function art(name,fallback){
    const img=document.createElement('img');img.alt='';img.draggable=false;img.setAttribute('aria-hidden','true');
    img.onerror=()=>{if(fallback){const mark=document.createElement('span');mark.className='skill-fallback';mark.textContent=fallback;img.replaceWith(mark);}else img.hidden=true;};
    img.src=new URL(`./assets/art/${name}.png`,import.meta.url).href;return img;
  }
  function setupVitals(){
    const gold=document.getElementById('m-gold')?.closest('.chip');
    const hp=document.getElementById('m-hp')?.closest('.chip'),energy=document.getElementById('m-energy')?.closest('.chip');
    if(!gold||!hp||!energy)return;
    for(const [chip,name]of [[gold,'coin'],[hp,'heart'],[energy,'energy']]){
      chip.classList.add('battle-'+name);
      const image=chip.querySelector('img');
      if(!image)chip.prepend(art(name));
      else if(image.hidden)image.replaceWith(art(name));
    }
    const oldClock=document.getElementById('live-clock');
    if(oldClock&&!document.getElementById('battle-clock')){
      const clock=document.createElement('time');
      clock.id='battle-clock';clock.className='live-timer';clock.title='剩余战斗时间';
      oldClock.before(clock);
    }
    delete hp.querySelector('i').dataset.lastHp;
    const group=gold.closest('.moba-bars');group?.classList.add('battle-stats');
    if(!hp.closest('.battle-vitals')){
      const vitals=document.createElement('div');vitals.className='battle-vitals';
      gold.after(vitals);vitals.append(hp,energy);
    }
  }
  function drawVitals(s){
    const clock=document.getElementById('battle-clock');
    if(clock){
      const seconds=s.remaining;
      const label=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
      if(clock.textContent!==label)clock.textContent=label;
    }
    const gold=document.getElementById('m-gold');
    if(gold.textContent!==String(s.gold))gold.textContent=s.gold;
    for(const [id,value,max,label] of [['m-hp-fill',s.hp,s.maxHP,'生命'],['daylight-energy-fill',s.energy,100,'能量']]){
      const fill=document.getElementById(id),rail=fill.parentElement;
      const hp=id==='m-hp-fill',current=hp?Math.ceil(value):Math.floor(value);
      const pct=Math.max(0,Math.min(1,value/Math.max(1,max)))*100;
      const number=rail.querySelector('b'),reading=current+' / '+max;
      if(number.textContent!==reading)number.textContent=reading;
      rail.title=label+' '+reading;
      rail.setAttribute('role','meter');rail.setAttribute('aria-label',label);
      rail.setAttribute('aria-valuemax',max);rail.setAttribute('aria-valuenow',current);
      if(hp){
        const lost=Number(rail.dataset.lastHp)-value;
        rail.dataset.lastHp=value;
        rail.classList.toggle('critical',pct<=25);
        const trail=rail.querySelector('.damage-trail');
        if(lost>0&&!reduced){
          trail.getAnimations().forEach(a=>a.cancel());
          trail.animate([{width:fill.style.width},{width:pct+'%'}],{delay:120,duration:460,fill:'backwards',easing:'ease-out'});
          rail.animate([{filter:'brightness(1.6)',transform:'translateX(-3px)'},{filter:'none',transform:'none'}],{duration:240});
        }
        if(lost<0)trail.getAnimations().forEach(a=>a.cancel());
      }
      fill.style.width=pct+'%';
    }
  }
  function setupSkills(){
    for(const key of ['q','w','r','b']){
      const slot=document.querySelector(`.moba-skills [data-skill-key="${key}"],.moba-skills [data-skill="${key}"]`);if(!slot)continue;
      slot.classList.add('battle-skill-slot');slot.dataset.skillKey=key;
      const label=slot.querySelector('strong');if(label)label.textContent=key==='b'?'金币商店':SKILLS[key].name;
      let icon=slot.querySelector('i');if(!icon){icon=document.createElement('i');slot.prepend(icon);}const image=art('skill-'+key,key.toUpperCase());image.className='battle-skill-icon';icon.replaceChildren(image);
      const cooldown=document.createElement('span');cooldown.className='battle-skill-cooldown';icon.append(cooldown);
      const cost=document.createElement('em');cost.className='battle-skill-cost';cost.textContent=SKILLS[key]?.cost||'';icon.append(cost);
      if(slot.tagName!=='BUTTON'){slot.setAttribute('role','button');slot.tabIndex=0;}
      slot.onclick=event=>{event.preventDefault();event.stopImmediatePropagation();const message=command(key);if(message)window.toast?.(message,1200);if(key!=='b')document.getElementById('r-input')?.focus({preventScroll:true});};
      slot.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();slot.click();}};
      skillSlots.set(key,slot);
    }
  }
  function setupShop(){
    const panel=document.getElementById('moba-shop');if(!panel)return;
    const grid=panel.querySelector('.shop-grid');
    grid.replaceChildren();
    for(const [key,item] of Object.entries(ITEMS)){
      const button=document.createElement('button');
      button.type='button';button.className='shop-item';button.dataset.shopItem=key;
      const name=document.createElement('b'),detail=document.createElement('span'),price=document.createElement('em');
      name.textContent=item.name;detail.textContent=item.detail;
      button.append(name,detail,price);button.onclick=()=>window.buyItem(key);
      grid.append(button);
    }
    const hint=panel.querySelector('.tower-shop-heading .hint');
    if(hint){hint.classList.remove('hidden');hint.textContent='每正确输入 1 个字符得 1 金币。打败小兵 +5、英雄 +20、塔 +35、核心 +100。每件装备可买一次。'+(remote?'联机打开商店时战斗继续。':'');}
    let wasOpen=!panel.classList.contains('hidden');
    shopObserver=new MutationObserver(()=>{
      const open=!panel.classList.contains('hidden');
      if(open&&!wasOpen){audio.play('shop',.9,0,true);drawHUD();}
      wasOpen=open;
    });
    shopObserver.observe(panel,{attributes:true,attributeFilter:['class']});
  }
  function drawSkills(state){
    for(const [key,slot]of skillSlots){
      if(key==='b'){slot.classList.remove('hidden');continue;}
      const skill=SKILLS[key],remaining=state.cd[key]||0,cooling=remaining>.1,ready=!state.dead&&!state.ended&&!state.paused&&!cooling&&state.energy>=skill.cost;
      slot.classList.toggle('skill-ready',ready);slot.classList.toggle('skill-cooling',cooling);slot.classList.toggle('skill-low-energy',state.energy<skill.cost);
      slot.style.setProperty('--cooldown',`${Math.max(0,Math.min(1,remaining/cooldownSeconds(state,skill)))*360}deg`);slot.setAttribute('aria-disabled',String(!ready));
      slot.setAttribute('aria-label',`${skill.name}，${cooling?Math.ceil(remaining)+'秒后可用':state.energy<skill.cost?'能量不足':'就绪'}，消耗${skill.cost}能量`);
      const counter=slot.querySelector('[id^="m-cd-"]');if(counter)counter.textContent=cooling?Math.ceil(remaining)+'s':ready?'就绪':`${Math.floor(state.energy)}/${skill.cost}`;
      const small=slot.querySelector('small');if(small)small.textContent=skill.cost+' 能量';
      slot.title=remote?({q:'攻击附近一个敌人，消耗 20 能量',w:'恢复自己生命，修复我方前排防御塔，消耗 25 能量',r:'攻击一片区域的敌人，消耗 60 能量'})[key]:({q:'远程攻击，可以打中后方敌人，消耗 20 能量',w:'给自己和附近友军恢复生命，消耗 25 能量',r:'攻击一片区域的敌人，消耗 60 能量'})[key];
    }
  }
  function paint(s){
    if(!s)return;
    drawVitals(s);
    const shopButton=skillSlots.get('b');if(shopButton){shopButton.disabled=s.ended;shopButton.title='打开商店，正确输入每个字符得 1 金币，打败敌人也得金币';}
    drawSkills(s);
    let canEquip=false;
    for(const button of document.querySelectorAll('[data-shop-item]')){
      const owned=s.items[button.dataset.shopItem],cost=ITEMS[button.dataset.shopItem].cost;
      button.disabled=s.ended||!!owned||s.gold<cost;
      if(!button.disabled)canEquip=true;
      button.classList.toggle('owned',!!owned);
      const price=button.querySelector('em');if(price)price.textContent=owned?'已装备':cost+' 金币 · '+(s.gold>=cost?'可购买':'还差 '+(cost-s.gold));
      button.title=owned?'已经装备，本局持续生效':s.gold<cost?'还差 '+(cost-s.gold)+' 金币，继续正确打字':'点击购买，本局持续生效';
    }
    if(shopButton){
      const ready=canEquip&&!s.paused;
      shopButton.classList.toggle('action-ready',ready);
      shopButton.setAttribute('aria-label',ready?'装备 · 有可购买的装备':'装备商店');
      const counter=shopButton.querySelector('small');if(counter)counter.textContent=ready?'可购买':s.gold+' 金币';
    }
    const wallet=document.getElementById('shop-gold-label');if(wallet)wallet.textContent=s.gold;
    const lifeLabel=document.getElementById('shop-hp-label');if(lifeLabel)lifeLabel.textContent=Math.round(s.hp)+' / '+s.maxHP;
  }
  setupVitals();setupSkills();setupShop();
  return {paint,dispose(){shopObserver?.disconnect();skillSlots.clear();}};
}
