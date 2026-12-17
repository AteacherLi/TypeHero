const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
class Element extends EventTarget {
  constructor() { super(); this.children=[]; this.style={}; this.value=''; this.className=''; this.textContent=''; this.clientHeight=180; this.offsetTop=0; this.scrollTop=0; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children=children; }
  focus() {} blur() {} remove() {}
}
const context = vm.createContext({ AbortController,performance,Date,setInterval,clearInterval,window:{},getPinyins:()=>null,highlightKey:()=>{},toast:()=>{},document:{createElement:()=>new Element(),body:new Element()} });
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../public/typing.js'),'utf8'),context);
const input=new Element(),text=new Element();
function dispatch(type,properties={}) { const event=new Event(type,{cancelable:true});Object.assign(event,properties);input.dispatchEvent(event); }
function type(value) { input.value=value;dispatch('input',{data:value,inputType:'insertText'}); }
let changes=0,finished=0,correct=0;
const first=context.attachTyping(input,text,{text:'abc',onChange:()=>changes++,onCorrect:()=>correct++,onFinish:()=>finished++});
type('a');assert.equal(first.pos,1);type('x');assert.equal(first.errors,1);assert.equal(correct,1);
const second=context.attachTyping(input,text,{text:'ab',onFinish:()=>finished++});
type('ab');assert.equal(first.pos,1);assert.equal(first.active,false);assert.equal(second.pos,2);assert.equal(finished,1);assert.equal(changes,2);
console.log('PASS repeated sessions dispose old listeners and callbacks');
const chinese=context.attachTyping(input,text,{text:'你好a'});
dispatch('compositionstart');input.value='nihao';dispatch('input',{isComposing:true});assert.equal(chinese.pos,0);
dispatch('compositionend',{data:'你好'});assert.equal(chinese.pos,2);
input.value='你好';dispatch('input',{data:'你好',inputType:'insertFromComposition'});assert.equal(chinese.pos,2);assert.equal(chinese.errors,0);
type('a');assert.equal(chinese.pos,3);assert.equal(chinese.errors,0);
console.log('PASS Chinese composition commits once and does not swallow next key');
const punctuation=context.attachTyping(input,text,{text:'q w e r b " \' \n\tx'});
type('q w e r b " \' ');dispatch('keydown',{key:'Enter'});dispatch('keydown',{key:'Tab'});type('x');assert.equal(punctuation.active,false);assert.equal(punctuation.errors,0);
console.log('PASS skill letters stay typeable, quotes, Enter and Tab');
const paste=context.attachTyping(input,text,{text:'abc'});
input.value='abc';dispatch('input',{inputType:'insertFromPaste'});assert.equal(paste.pos,0);
type('x');type('x');type('x');type('x');type('x');assert.equal(paste.errors,5);paste.dispose();assert.equal(paste.active,false);
console.log('PASS paste prevention and lock cleanup');
const sent=[];
const spaced=context.attachTyping(input,text,{text:'  我  爱　PC  ',skipSpaces:true,onCorrect:(stats,ch)=>sent.push(ch)});
assert.equal(spaced.pos,2);
assert.equal(text.children[0].style.textDecoration,undefined);
type('我');assert.equal(spaced.pos,5);assert.equal(spaced.stats().correct,1);
type(' 爱　P C');assert.equal(spaced.active,false);assert.equal(spaced.errors,0);
assert.equal(sent.join(''),'我爱PC');assert.equal(spaced.stats().total,4);
assert.equal(spaced.stats().correct,4);assert.equal(spaced.stats().acc,100);
console.log('PASS battle spacing, displayed positions and actual characters');
console.log('ALL TYPING CHECKS PASSED');
