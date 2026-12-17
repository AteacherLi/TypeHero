/* One owner per input. Disposal also cancels lock timers and composition listeners. */
function attachTyping(inputEl, textEl, opts) {
  inputEl.typingOwner?.dispose();
  const abort = new AbortController();
  const state = { pos: 0, errors: 0, started: false, startTime: 0, active: true };
  const text = opts.text.replace(/\r\n/g, '\n');
  const pys = opts.pinyin === false ? null : getPinyins(text);
  const spans = [];
  const hasChinese = /[\u3400-\u9fff]/.test(text);
  // Only Chinese separators are decorative. Send English spaces across batches.
  const skipWhitespace = hasChinese && opts.skipSpaces !== false;
  const horizontal = ch => /[ \u3000\u00a0]/.test(ch);
  const isSpace = ch => skipWhitespace && horizontal(ch);
  const total = skipWhitespace ? text.replace(/[ \u3000\u00a0]/g, '').length : text.length;
  let correct = 0;
  function skipSpaces() {
    while (state.pos < text.length && isSpace(text[state.pos])) spans[state.pos++].className = hasChinese ? 'c-done c-separator' : 'c-done';
  }
  let composing = false, lastComposition = null, locked = false, wrongTimes = [], lockTimer, banner;
  state.dispose = () => {
    state.active = false;
    abort.abort();
    clearInterval(lockTimer);
    banner?.remove();
    if (inputEl.typingOwner === state) inputEl.typingOwner = null;
  };
  inputEl.typingOwner = state;
  const on = (event, fn) => inputEl.addEventListener(event, fn, { signal: abort.signal });
  textEl.replaceChildren();
  for (let i = 0; i < text.length; i++) {
    const span = document.createElement('span');
    if (pys && /[\u4e00-\u9fff]/.test(text[i])) {
      const ruby = document.createElement('ruby'), rt = document.createElement('rt');
      ruby.textContent = text[i]; rt.textContent = pys[i] || ''; ruby.append(rt); span.append(ruby);
    } else span.textContent = text[i];
    span.className = i === 0 ? 'c-cur' : 'c-todo';
    if (isSpace(text[i]) && hasChinese) {
      span.textContent = '·';
      span.className += ' c-separator';
    }
    textEl.append(span); spans.push(span);
  }
  function highlight() {
    if (opts.keyboard) highlightKey(opts.keyboard, pys?.[state.pos]?.[0] || text[state.pos]);
    const cur = spans[state.pos];
    if (cur) {
      cur.className = 'c-cur';
      const top = cur.offsetTop - textEl.offsetTop;
      if (top > textEl.scrollTop + textEl.clientHeight - 55 || top < textEl.scrollTop)
        textEl.scrollTop = Math.max(0, top - 35);
    }
  }
  function stats() {
    const elapsed = state.started ? Math.max(1000, Date.now() - state.startTime) : 1000;
    return { pos: state.pos, correct, total, errors: state.errors, cpm: Math.round(correct / elapsed * 60000),
      acc: correct + state.errors ? correct / (correct + state.errors) * 100 : 100, elapsed };
  }
  state.stats = stats;
  function lock() {
    locked = true; wrongTimes = []; inputEl.value = ''; inputEl.blur();
    banner = document.createElement('div'); banner.className = 'lock-banner';
    banner.innerHTML = '<div class="box"><svg class="ico"><use href="#i-keyboard"/></svg><p>慢一点，找准下一个键。</p><b>3</b><p>秒后继续，准确比速度更重要。</p></div>';
    document.body.append(banner);
    let left = 3;
    lockTimer = setInterval(() => {
      banner.querySelector('b').textContent = --left;
      if (!left) { clearInterval(lockTimer); banner.remove(); locked = false; if (state.active) inputEl.focus(); }
    }, 1000);
  }
  function process(value) {
    if (!state.active || locked || !value) return;
    if (skipWhitespace && /^[ \u3000\u00a0]+$/.test(value)) return;
    if (!state.started) { state.started = true; state.startTime = opts.startAt || Date.now(); }
    for (const ch of value) {
      if (state.pos >= text.length) break;
      if (isSpace(ch)) continue;
      if (ch === text[state.pos] || (ch === ' ' && horizontal(text[state.pos]))) {
        spans[state.pos++].className = 'c-done';
        correct++;
        skipSpaces();
        opts.onCorrect?.(stats(), ch);
        window.playTone?.('key');
      } else {
        state.errors++;
        const current = spans[state.pos];
        if (current) current.className = 'c-shake';
        wrongTimes = wrongTimes.filter(t => performance.now() - t < 1500);
        wrongTimes.push(performance.now());
        if (wrongTimes.length >= 5) { lock(); break; }
      }
    }
    highlight(); opts.onChange?.(stats());
    if (state.pos >= text.length) { state.active = false; if(!opts.continuous)window.playTone?.('finish'); opts.onFinish?.(stats()); }
  }
  on('compositionstart', () => { composing = true; lastComposition = null; });
  on('compositionend', e => {
    composing = false;
    const value = e.data ?? inputEl.value;
    lastComposition = { value, time: performance.now() };
    inputEl.value = ''; process(value);
  });
  on('input', e => {
    if (composing || e.isComposing) return;
    const value = inputEl.value; inputEl.value = '';
    if (lastComposition && value === lastComposition.value && performance.now() - lastComposition.time < 100) {
      lastComposition = null; return;
    }
    lastComposition = null;
    if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') { toast('请自己敲出每一个字，练习才有意义。'); return; }
    process(value);
  });
  for (const event of ['paste', 'copy', 'cut', 'drop']) on(event, e => {
    e.preventDefault(); if (event === 'paste' || event === 'drop') toast('请使用键盘输入。');
  });
  on('keydown', e => {
    if (composing || e.isComposing) return;
    if (e.key === 'Tab') { e.preventDefault(); if (text[state.pos] === '\t') process('\t'); }
    if (e.key === 'Enter' && text[state.pos] === '\n') { e.preventDefault(); process('\n'); }
  });
  skipSpaces();
  highlight();
  return state;
}
