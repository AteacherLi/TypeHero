/* Solo decks use the teacher's current text. Network challenges still use
   the server's ordered character stream and sequence acknowledgements. */
function attachBattleCards(input,board,text,callbacks){
  input.typingOwner?.dispose();
  const abort=new AbortController(),panel=board.closest('.race-panel');
  const caption=panel.querySelector('.typing-caption>span'),previous=caption.innerHTML;
  const words=[...new Set(text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*|[\u3400-\u9fff]{1,4}|[0-9]+/g)||[])];
  if(!words.length)words.push(...LearningContent.words(LearningContent.mode()).slice(0,18));
  const cards=[],queue=[...words];
  let spacePending=false,composing=false,prefix='',errors=0,last=null,combo=0,blinker,disposed=false;
  const state={active:true,dispose(){
    if(disposed)return;disposed=true;abort.abort();clearTimeout(blinker);state.active=false;input.value='';
    if(input.typingOwner===state)delete input.typingOwner;
    board.classList.remove('battle-deck','miss');panel.classList.remove('deck-panel');
    caption.innerHTML=previous;board.replaceChildren();input.setAttribute('aria-label','比赛输入区');
  }};
  input.typingOwner=state;
  const on=(el,name,fn)=>el.addEventListener(name,fn,{signal:abort.signal});
  board.classList.add('battle-deck');panel.classList.add('deck-panel');board.replaceChildren();
  input.setAttribute('aria-label','任选一张词卡输入');
  function render(card){
    const py=getPinyins(card.word),word=document.createElement('strong');
    for(const [i,ch] of Array.from(card.word).entries()){
      const el=document.createElement(py?'ruby':'span');el.textContent=ch;
      if(py){const mark=document.createElement('rt');mark.textContent=py[i]||'';el.append(mark);}
      word.append(el);
    }
    card.node.dataset.word=card.word;
    card.node.style.setProperty('--len',Math.max(7,card.word.length));
    card.node.replaceChildren(word);
  }
  for(let i=0;i<Math.min(3,words.length);i++){
    const node=document.createElement('div');node.className='battle-word';
    const card={node,word:queue.shift()};cards.push(card);render(card);board.append(node);
  }
  function paint(){
    caption.textContent=spacePending?'按空格，接着输入下一个单词':prefix?'正在输入：'+prefix:combo?'连对 '+combo+' 词':'任选一词出兵';
    for(const {node,word} of cards){
      const match=!!prefix&&word.startsWith(prefix);
      node.classList.toggle('matching',match);
      Array.from(node.firstChild.children).forEach((c,i)=>c.classList.toggle('done',match&&i<prefix.length));
    }
  }
  function commit(card){
    const word=card.word;prefix='';combo++;spacePending=/[a-z]/i.test(word);
    if(queue.length){
      queue.push(word);card.word=queue.shift();render(card);
    }
    else if(cards.length>1){cards.splice(cards.indexOf(card),1);cards.push(card);board.append(card.node);}
    card.node.animate?.([{transform:'translateY(-4px)',background:'#fff1a3'},{transform:'none'}],{duration:330});
    callbacks.onWord(word);window.playTone?.('key');
  }
  function process(value){
    if(!state.active||!value)return;
    for(const ch of value){
      if(spacePending){
        if(ch===' ')spacePending=false;
        else callbacks.onError(++errors);
        continue;
      }
      if(/\s/.test(ch))continue;
      prefix+=ch;
      const possible=cards.filter(c=>c.word.startsWith(prefix));
      if(!possible.length){
        prefix=prefix.slice(0,-1);combo=0;callbacks.onError(++errors);
        board.classList.add('miss');clearTimeout(blinker);blinker=setTimeout(()=>board.classList.remove('miss'),260);
        break;
      }
      if(possible.length===1&&possible[0].word===prefix){commit(possible[0]);if(!state.active)return;continue;}
      window.playTone?.('key');
    }
    paint();
    if(cards.some(c=>c.word===prefix))caption.textContent=prefix+' · 回车确认，或继续输入长词';
  }
  on(input,'compositionstart',()=>{composing=true;last=null;});
  on(input,'compositionend',e=>{
    composing=false;const value=e.data??input.value;input.value='';
    last={value,at:performance.now()};process(value);
  });
  on(input,'input',e=>{
    if(composing||e.isComposing)return;
    const value=input.value;input.value='';
    if(last&&last.value===value&&performance.now()-last.at<100){last=null;return;}
    last=null;if(!['insertFromPaste','insertFromDrop'].includes(e.inputType))process(value);
  });
  on(input,'keydown',e=>{
    if(!state.active||composing||e.isComposing)return;
    if(e.key==='Enter'){e.preventDefault();const card=cards.find(c=>c.word===prefix);if(card)commit(card);paint();}
    if(e.key==='Backspace'){e.preventDefault();prefix=prefix.slice(0,-1);paint();}
  });
  for(const e of ['paste','drop','copy','cut'])on(input,e,event=>event.preventDefault());
  on(board,'click',()=>input.focus({preventScroll:true}));
  paint();return state;
}
