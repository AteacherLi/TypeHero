const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

class Element extends EventTarget{
  constructor(){super();this.children=[];this.style={};this.value='';this.className='';this.textContent='';this.clientHeight=200;this.offsetTop=0;this.offsetHeight=24;this.scrollTop=0;}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  focus(){} blur(){} remove(){}
}
const context=vm.createContext({AbortController,performance,Date,setInterval,clearInterval,window:{playTone(){}},getPinyins:s=>Array.from(s,()=>''),highlightKey(){},toast(){},document:{createElement:()=>new Element(),body:new Element()}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/typing.js'),'utf8'),context);
function key(input,value){input.value=value;const event=new Event('input',{cancelable:true});Object.assign(event,{inputType:'insertText'});input.dispatchEvent(event);}
function session(value,options={}){const input=new Element(),display=new Element();const state=context.attachTyping(input,display,{text:value,...options});return {input,display,state};}

const chinese=session('春天 花开');
assert.equal(chinese.display.children[2].textContent,'·','Chinese word separator is a middle dot');
assert.match(chinese.display.children[2].className,/c-separator/);
key(chinese.input,'春天花开');
assert.equal(chinese.state.active,false,'Chinese word boundaries do not require a space key');
assert.equal(chinese.state.stats().correct,4);
assert.equal(chinese.state.stats().total,4);
assert.match(chinese.display.children[0].className,/c-done/,'correct characters get completed feedback');

const english=session('good morning');
assert.equal(english.display.children[4].textContent,' ','English keeps a readable word space');
key(english.input,'good');
assert.equal(english.state.pos,4);
key(english.input,' morning');
assert.equal(english.state.active,false);
assert.equal(english.state.stats().errors,0);
const sent=[];
const siege=session('go home',{skipSpaces:true,onCorrect:(_,ch)=>sent.push(ch)});
key(siege.input,'goh');
assert.equal(siege.state.pos,2);
assert.equal(siege.state.errors,1);
key(siege.input,' home');
assert.equal(siege.state.active,false);
assert.equal(sent.join(''),'go home');
assert.equal(siege.state.stats().correct,7);
assert.match(chinese.display.children[2].className,/c-separator/);

const manual=session('a b',{skipSpaces:false});
key(manual.input,'ab');
assert.equal(manual.state.pos,1,'explicitly required spaces remain supported');
key(manual.input,' ');key(manual.input,'b');
assert.equal(manual.state.active,false);
console.log('PASS word separators, Chinese auto-advance, required English spaces and siege payload and typing feedback');
