/* Shared by the offline browser and Node server. Source data is grouped by textbook lesson. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./data/primary-vocabulary.json'));
  else root.LearningContent = factory(root.PrimaryVocabulary, root);
})(globalThis, function (data, browser) {
  const normalizeMode = value => value === 'en' ? 'en' : 'zh';
  let preference = 'zh';
  try { preference = normalizeMode(localStorage.getItem('learning-mode')); } catch {}
  function setMode(value) {
    const next = normalizeMode(value);
    if (preference === next) return next;
    preference = next;
    try { localStorage.setItem('learning-mode', next); } catch {}
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('learning-mode-change', { detail: { mode: next } }));
    return next;
  }
  const allGrades = [1, 2, 3, 4, 5, 6];
  function allowedGrades() {
    const name = browser && typeof studentAccount !== 'undefined' && studentAccount?.className;
    const selected = name && browser.classroomConfig?.classGrades?.[name];
    const grades = Array.isArray(selected) ? allGrades.filter(g => selected.includes(g)) : [];
    return grades.length ? grades : allGrades.slice();
  }
  function effectiveGrades(options) {
    const grades = allowedGrades();
    return Array.isArray(options.grades) ? grades.filter(g => options.grades.includes(g)) : grades;
  }
  function lessons(value, options = {}) {
    const grades = effectiveGrades(options);
    return data.lessons.filter(row => row.mode === normalizeMode(value) && grades.includes(row.grade) && (!options.grade || row.grade === Number(options.grade)) && (!options.unit || row.unit === options.unit));
  }
  const cache = new Map();
  function words(value, options = {}) {
    const key = JSON.stringify([normalizeMode(value), effectiveGrades(options), options.grade, options.unit, options.maxLength]);
    if (!cache.has(key)) {
      const pool = [...new Set(lessons(value, options).flatMap(row => row.words))];
      cache.set(key, pool.filter(word => !options.maxLength || word.length <= options.maxLength));
    }
    return cache.get(key).slice();
  }
  function text(value, options = {}) {
    const pool = words(value, options);
    if (!pool.length) return '';
    const count = Math.min(80, Math.max(1, Math.floor(Number(options.count) || 18)));
    const out = [];
    while (out.length < count) {
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      out.push(...pool.slice(0, count - out.length));
    }
    return out.join(' ');
  }
  return { mode: () => preference, normalizeMode, setMode, allowedGrades, lessons, words, text,
    pick: (value, options) => text(value, { ...options, count: 1 }),
    sources: data.sources, note: data.note,
    stats: () => ({ zh: words('zh').length, en: words('en').length, lessons: lessons('zh').length + lessons('en').length }) };
});
