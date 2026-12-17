(function(){
'use strict';
var src=document.currentScript&&document.currentScript.src;
var cssHref=src?src.slice(0,src.lastIndexOf('/')+1)+'race-finish.css':'race-finish.css';
var hud=null,card=null,state=null,timer=0,lastDraw=-1e9,done=false,mine=null;
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function pad(n){return String(Math.max(0,Math.round(n||0))).padStart(2,'0');}
function host(){return document.getElementById('game-stage')||document.body;}
function css(){if(document.getElementById('rf-css'))return;var l=document.createElement('link');l.id='rf-css';l.rel='stylesheet';l.href=cssHref;document.head.appendChild(l);}
function pct(p){return Math.round(Math.max(0,Math.min(1,Number(p)||0))*100);}
function row(p,me){var r=el('div','rf-row'+(me?' is-me':'')+(p.finished?' is-done':''));var v=p.finished?'完赛':pct(p.progress)+'%';r.append(el('b','rf-rank',pad(p.rank)),el('span','rf-name',(me?'你 · ':'')+(p.name||'')),el('em','rf-val',v));var rail=el('i','rf-rail'),fill=el('i');fill.style.width=(p.finished?100:pct(p.progress))+'%';rail.append(fill);r.append(rail);return r;}
function draw(){timer=0;if(!state)return;if(!hud||!hud.isConnected){css();hud=el('aside','rf-hud');hud.setAttribute('aria-label','实时排行');host().appendChild(hud);}
 var list=(state.leaders||[]).slice(0,8),own=state.own||null,hasMe=list.some(function(p){return p.me;});
 var head=el('div','rf-head');head.append(el('b',null,'实时排行'),el('span',null,'已完赛 '+(state.finished||0)+' / '+(state.total||list.length)));
 var frag=document.createDocumentFragment();frag.append(head);
 list.forEach(function(p){frag.append(row(p,!!p.me));});
 if(own&&!hasMe){frag.append(el('div','rf-gap','⋯'));frag.append(row({rank:own.rank,name:'',progress:own.progress,finished:own.finished},true));}
 hud.replaceChildren(frag);}
function update(d){if(d)state=d;var now=performance.now();if(now-lastDraw>=250){lastDraw=now;if(timer){clearTimeout(timer);timer=0;}draw();}else if(!timer){timer=setTimeout(function(){lastDraw=performance.now();draw();},250-(now-lastDraw));}}
function closeCard(){if(card){card.remove();card=null;}}
function confetti(box){var colors=['#52ae91','#f2b84b','#e8836b','#7fb3e6','#b99be8'];for(var i=0;i<28;i++){var s=el('i','rf-conf');s.style.left=(Math.random()*100)+'%';s.style.background=colors[i%5];s.style.animationDelay=(Math.random()*.6)+'s';s.style.setProperty('--dx',(Math.random()*120-60)+'px');box.append(s);}}
function stat(label,val){var d=el('div','rf-stat');d.append(el('b',null,val),el('span',null,label));return d;}
function showCard(r,fin,d){closeCard();css();card=el('section','rf-card'+(fin?' is-final':''));card.setAttribute('role','dialog');
 var rank=r&&r.rank?r.rank:0;
 card.append(el('div','rf-kicker',fin?'最终榜单':'完赛'),el('h2','rf-title',rank?'第 '+rank+' 名':'完赛'));
 var stats=el('div','rf-stats');stats.append(stat('字/分',String(Math.round((r&&r.cpm)||0))),stat('正确率',Math.round((r&&r.acc)||0)+'%'));
 var tot=(d&&d.total)||(state&&state.total);if(tot)stats.append(stat('参赛人数',String(tot)));
 card.append(stats);
 if(fin&&d&&d.leaders){var list=el('div','rf-final-list');d.leaders.slice(0,10).forEach(function(p){list.append(row(p,!!p.me));});card.append(list);}
 var b=el('button','rf-close','继续');b.type='button';b.onclick=closeCard;card.append(b);
 if(!fin)confetti(card);
 host().appendChild(card);b.focus({preventScroll:true});}
function finish(r){done=true;mine=r||{};showCard(mine,false);}
function finalize(d){if(timer){clearTimeout(timer);timer=0;}if(d)state=d;if(hud){hud.remove();hud=null;}var own=(d&&d.own)||{};
 if(done||own.finished){showCard(Object.assign({},mine,own),true,d||state);}else closeCard();}
function reset(){if(timer){clearTimeout(timer);timer=0;}if(hud){hud.remove();hud=null;}closeCard();state=null;done=false;mine=null;lastDraw=-1e9;}
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeCard();});
window.RaceFinish={reset:reset,update:update,finish:finish,finalize:finalize};
})();