'use strict';
/* «Запомни» — личные карточки для английских слов.
   Интервальное повторение по алгоритму SM-2 (как классический планировщик Anki).
   Все данные хранятся на устройстве в localStorage. */
(() => {
  const STORE_KEY = 'zapomni-data-v1';
  const MIN = 60e3, HOUR = 36e5, DAY = 864e5;
  const GOAL_WORDS = 1300;
  const DEFAULTS = {
    newPerDay: 10, reviewsPerDay: 200, autoplay: true, rate: 0.9, voice: '', exampleOnFront: false,
    learnSteps: [1, 10], relearnSteps: [10], gradIvl: 1, easyIvl: 4, startEase: 2.5,
    easyBonus: 1.3, hardFactor: 1.2, maxIvl: 36500, rollover: 4, learnAhead: 20
  };
  const LABELS = { 1: 'Снова', 2: 'Трудно', 3: 'Хорошо', 4: 'Легко' };

  let db = null;
  const S = () => db.settings;
  const $ = (s, r = document) => r.querySelector(s);
  const view = $('#view');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  let uidN = 0;
  const uid = () => Date.now().toString(36) + (uidN++).toString(36) + Math.random().toString(36).slice(2, 6);

  /* ---------- хранение ---------- */
  function emptyDb() { return { version: 1, decks: [], cards: [], days: {}, settings: { ...DEFAULTS }, seeded: false, nextOrd: 0 }; }
  function load() {
    try { db = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { db = null; }
    if (!db || !Array.isArray(db.cards)) db = emptyDb();
    normalize();
    if (!db.seeded) { addStarterDeck(); db.seeded = true; save(); }
  }
  function normalize() {
    db.settings = { ...DEFAULTS, ...(db.settings || {}) };
    db.days = db.days || {}; db.decks = db.decks || []; db.cards = db.cards || [];
    db.nextOrd = db.nextOrd || db.cards.reduce((m, c) => Math.max(m, c.ord || 0), 0);
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); }
    catch (e) { toast('Не удалось сохранить: ' + e.message); }
  }
  function addStarterDeck() {
    const deck = { id: uid(), name: STARTER_DECK.name, created: Date.now() };
    db.decks.push(deck);
    STARTER_DECK.cards.forEach(r => db.cards.push(newCard(deck.id, r[0], r[1], r[2], r[3])));
    return deck;
  }
  function newCard(deck, front, back, ex, exRu) {
    const now = Date.now();
    db.nextOrd = (db.nextOrd || 0) + 1;
    return { id: uid(), deck, front: (front || '').trim(), back: (back || '').trim(), ex: (ex || '').trim(), exRu: (exRu || '').trim(),
      type: 0, ord: db.nextOrd, ivl: 0, ease: S().startEase, step: 0, reps: 0, lapses: 0, created: now, mod: now };
  }
  const deckById = id => db.decks.find(d => d.id === id);
  const cardById = id => db.cards.find(c => c.id === id);
  const deckCards = id => db.cards.filter(c => c.deck === id);

  /* ---------- дни (новый день начинается в 4:00, как в Anki) ---------- */
  function dayNum(ts = Date.now()) {
    const d = new Date(ts - S().rollover * HOUR);
    return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
  }
  function dayStart(day) {
    const u = new Date(day * DAY);
    return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), S().rollover).getTime();
  }
  function dayStats(day, create) {
    let d = db.days[day];
    if (!d && create) d = db.days[day] = { n: 0, r: 0, nw: 0, ag: 0, ms: 0, rd: {}, extra: {} };
    return d;
  }

  /* ---------- планировщик SM-2 ---------- */
  // Возвращает новое состояние карточки после ответа r (1..4). Без случайного разброса.
  function schedule(c, r, now) {
    const s = S(), today = dayNum(now), n = { ...c };
    const graduate = ivl => { n.type = 2; n.ivl = Math.max(1, Math.min(Math.round(ivl), s.maxIvl)); n.step = 0; n.dueDay = today + n.ivl; delete n.due; };

    if (c.type !== 2) { // новая, изучаемая или переучиваемая
      const relearn = c.type === 3;
      const steps = relearn ? s.relearnSteps : s.learnSteps;
      const step = c.type === 0 ? 0 : Math.min(c.step || 0, steps.length - 1);
      if (c.type === 0) { n.type = 1; n.ease = s.startEase; }
      if (r === 1) { n.step = 0; n.due = now + steps[0] * MIN; }
      else if (r === 2) {
        let d;
        if (step === 0 && steps.length > 1) d = (steps[0] + steps[1]) / 2;
        else if (step === 0) d = Math.min(steps[0] * 1.5, steps[0] + 1440);
        else d = steps[step];
        n.step = step; n.due = now + d * MIN;
      } else if (r === 3) {
        if (step + 1 < steps.length) { n.step = step + 1; n.due = now + steps[step + 1] * MIN; }
        else graduate(relearn ? Math.max(1, c.ivl) : s.gradIvl);
      } else {
        graduate(relearn ? Math.max(1, c.ivl) + 1 : s.easyIvl);
      }
      return n;
    }
    // повторение
    const ivl = c.ivl || 1, ease = c.ease || s.startEase;
    const late = Math.max(0, today - c.dueDay);
    if (r === 1) {
      n.lapses = (c.lapses || 0) + 1;
      n.ease = Math.max(1.3, ease - 0.2);
      n.ivl = 1; n.type = 3; n.step = 0;
      n.due = now + s.relearnSteps[0] * MIN; delete n.dueDay;
      return n;
    }
    const hard = Math.max(ivl + 1, Math.round(ivl * s.hardFactor));
    const good = Math.max(hard + 1, Math.round((ivl + late / 2) * ease));
    const easy = Math.max(good + 1, Math.round((ivl + late) * ease * s.easyBonus));
    if (r === 2) { n.ease = Math.max(1.3, ease - 0.15); graduate(hard); }
    else if (r === 3) { graduate(good); }
    else { n.ease = ease + 0.15; graduate(easy); }
    return n;
  }
  // Небольшой случайный разброс, чтобы карточки не скапливались в один день.
  function fuzz(ivl) {
    if (ivl < 3) return ivl;
    const f = ivl < 7 ? 1 : ivl < 30 ? Math.max(2, Math.round(ivl * 0.15)) : Math.max(4, Math.round(ivl * 0.05));
    return Math.max(2, ivl + Math.round((Math.random() * 2 - 1) * f));
  }
  function fmtNext(n, now) {
    if (n.type === 2) return fmtDays(n.ivl);
    const m = (n.due - now) / MIN;
    if (m < 1) return '<1 мин';
    if (m < 60) return Math.round(m) + ' мин';
    if (m < 1440) return Math.round(m / 60) + ' ч';
    return fmtDays(Math.round(m / 1440));
  }
  function fmtDays(d) {
    if (d < 30) return d + ' дн.';
    if (d < 365) return (d / 30).toFixed(1).replace('.0', '').replace('.', ',') + ' мес.';
    return (d / 365).toFixed(1).replace('.0', '').replace('.', ',') + ' г.';
  }

  /* ---------- очередь ---------- */
  function newLimit(deckId, today) {
    const d = dayStats(today);
    return S().newPerDay + ((d && d.extra && d.extra[deckId]) || 0);
  }
  function deckCounts(deckId, now = Date.now()) {
    const today = dayNum(now), endToday = dayStart(today + 1);
    let nw = 0, lrn = 0, rev = 0, intro = 0;
    for (const c of db.cards) {
      if (c.deck !== deckId) continue;
      if (c.intro === today) intro++;
      if (c.type === 0) nw++;
      else if (c.type === 2) { if (c.dueDay <= today) rev++; }
      else if (c.due < endToday) lrn++;
    }
    const d = dayStats(today);
    const revDone = (d && d.rd && d.rd[deckId]) || 0;
    return {
      new: Math.min(nw, Math.max(0, newLimit(deckId, today) - intro)),
      learn: lrn,
      review: Math.min(rev, Math.max(0, S().reviewsPerDay - revDone)),
      newTotal: nw
    };
  }
  function pickNext(deckId, sinceNew, exclude) {
    const now = Date.now(), today = dayNum(now);
    const cards = deckCards(deckId);
    const byDue = (a, b) => a.due - b.due;
    const learnDue = cards.filter(c => (c.type === 1 || c.type === 3) && c.due <= now).sort(byDue);
    if (learnDue.length) return learnDue[0];
    const cnt = deckCounts(deckId, now);
    const reviews = cnt.review ? cards.filter(c => c.type === 2 && c.dueDay <= today).sort((a, b) => a.dueDay - b.dueDay || a.ord - b.ord) : [];
    const news = cnt.new ? cards.filter(c => c.type === 0).sort((a, b) => a.ord - b.ord) : [];
    if (reviews.length && news.length) {
      const every = Math.max(1, Math.floor(cnt.review / cnt.new));
      return sinceNew >= every ? news[0] : reviews[0];
    }
    if (reviews.length) return reviews[0];
    if (news.length) return news[0];
    const ahead = cards.filter(c => (c.type === 1 || c.type === 3) && c.due <= now + S().learnAhead * MIN).sort(byDue);
    if (ahead.length > 1 && ahead[0].id === exclude) return ahead[1];
    return ahead[0] || null;
  }
  function nextLearnLater(deckId) {
    const now = Date.now(), end = dayStart(dayNum(now) + 1);
    const l = deckCards(deckId).filter(c => (c.type === 1 || c.type === 3) && c.due < end).sort((a, b) => a.due - b.due);
    return l[0] ? l[0].due : null;
  }

  /* ---------- статистика ---------- */
  function streak() {
    const today = dayNum();
    const has = d => db.days[d] && db.days[d].n > 0;
    let d = has(today) ? today : today - 1, cur = 0;
    while (has(d)) { cur++; d--; }
    const keys = Object.keys(db.days).map(Number).filter(has).sort((a, b) => a - b);
    let best = 0, run = 0, prev = null;
    for (const k of keys) { run = prev !== null && k === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = k; }
    return { cur, best, today: has(today) };
  }

  /* ---------- озвучка ---------- */
  let voices = [];
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    voices = speechSynthesis.getVoices().filter(v => /^en(-|_|$)/i.test(v.lang));
  }
  function speak(text) {
    if (!('speechSynthesis' in window)) { toast('Озвучка не поддерживается в этом браузере'); return; }
    const t = String(text || '').replace(/\(.*?\)/g, '').replace(/\s*\/\s*/g, ', ').trim();
    if (!t) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.lang = 'en-US';
    if (!voices.length) loadVoices();
    const v = voices.find(v => v.voiceURI === S().voice) || voices.find(v => /en[-_]US/i.test(v.lang)) || voices[0];
    if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = S().rate;
    speechSynthesis.speak(u);
  }
  if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }

  /* ---------- интерфейс: общие части ---------- */
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function setTop(title, { back = null, actions = '', tabs = true } = {}) {
    $('#title').textContent = title;
    const b = $('#backBtn'); b.hidden = !back; b.dataset.go = back || '';
    $('#topActions').innerHTML = actions;
    document.body.classList.toggle('no-tabs', !tabs);
  }
  const countsHtml = (c, active) =>
    `<span class="counts"><b class="c-new${active === 0 ? ' on' : ''}">${c.new}</b><b class="c-learn${active === 1 ? ' on' : ''}">${c.learn}</b><b class="c-rev${active === 2 ? ' on' : ''}">${c.review}</b></span>`;
  const deckOptions = sel => db.decks.map(d => `<option value="${d.id}"${d.id === sel ? ' selected' : ''}>${esc(d.name)}</option>`).join('');
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  /* ---------- экран: колоды ---------- */
  function viewDecks() {
    setTop('Запомни');
    const st = streak();
    const td = dayStats(dayNum());
    const rows = db.decks.map(d => {
      const c = deckCounts(d.id);
      return `<button class="deck-row" data-go="#/deck/${d.id}">
        <span class="deck-name">${esc(d.name)}<small>${deckCards(d.id).length} карточек</small></span>${countsHtml(c)}</button>`;
    }).join('');
    view.innerHTML = `
      <div class="strip">
        <div><b>${td ? td.n : 0}</b><span>ответов сегодня</span></div>
        <div><b>${st.cur}</b><span>${st.today ? 'дней подряд 🔥' : 'дней подряд'}</span></div>
      </div>
      <div class="legend"><span class="c-new">новые</span><span class="c-learn">изучаемые</span><span class="c-rev">к повторению</span></div>
      <div class="list">${rows || '<p class="empty">Колод пока нет.</p>'}</div>
      <button class="btn ghost" data-act="newDeck">+ Новая колода</button>`;
  }

  /* ---------- экран: обзор колоды ---------- */
  function viewDeck(id) {
    const d = deckById(id); if (!d) return go('#/');
    setTop(d.name, { back: '#/' });
    const c = deckCounts(id);
    const any = c.new + c.learn + c.review > 0;
    let doneMsg = '';
    if (!any) {
      const nl = nextLearnLater(id);
      doneMsg = nl ? `<p class="done">Изучаемые карточки вернутся через ${Math.max(1, Math.ceil((nl - Date.now()) / MIN))} мин.</p>`
                   : `<p class="done">🎉 На сегодня всё! Приходите завтра.</p>`;
    }
    view.innerHTML = `
      <section class="overview">
        <div class="big-counts">
          <div><b class="c-new">${c.new}</b><span>Новые</span></div>
          <div><b class="c-learn">${c.learn}</b><span>Изучаемые</span></div>
          <div><b class="c-rev">${c.review}</b><span>К повторению</span></div>
        </div>
        ${any ? `<button class="btn primary big" data-go="#/study/${id}">Учить</button>` : doneMsg}
        <div class="row-btns">
          <button class="btn ghost" data-go="#/add/${id}">+ Карточка</button>
          <button class="btn ghost" data-go="#/browse/${id}">Все карточки</button>
        </div>
        <p class="muted">Всего карточек: ${deckCards(id).length}, ещё не начатых: ${c.newTotal}.</p>
        <details class="menu"><summary>Ещё</summary>
          <button class="btn ghost" data-act="extraNew" data-id="${id}">Ещё 10 новых сегодня</button>
          <button class="btn ghost" data-act="renameDeck" data-id="${id}">Переименовать колоду</button>
          <button class="btn danger" data-act="deleteDeck" data-id="${id}">Удалить колоду</button>
        </details>
      </section>`;
  }

  /* ---------- экран: учёба ---------- */
  const study = { deck: null, card: null, shown: false, shownAt: 0, sinceNew: 0, undo: [], timer: null, last: null };
  function viewStudy(id) {
    if (!deckById(id)) return go('#/');
    if (study.deck !== id) { study.undo = []; study.sinceNew = 0; }
    study.deck = id;
    nextCard();
  }
  function nextCard() {
    clearTimeout(study.timer);
    const c = pickNext(study.deck, study.sinceNew, study.last);
    if (!c) { study.card = null; renderStudyDone(); return; }
    study.card = c.id; study.shown = false; study.shownAt = Date.now();
    if (c.type === 0) study.sinceNew = 0; else study.sinceNew++;
    renderCard();
    if (S().autoplay) speak(c.front);
  }
  function studyTop() {
    const d = deckById(study.deck);
    setTop(d ? d.name : '', {
      back: '#/deck/' + study.deck, tabs: false,
      actions: `<button class="icon-btn" data-act="undo" title="Отменить" ${study.undo.length ? '' : 'disabled'}>↶</button>` +
               (study.card ? `<button class="icon-btn" data-act="editCur" title="Редактировать">✎</button>` : '')
    });
  }
  function renderCard() {
    const c = cardById(study.card); if (!c) return nextCard();
    studyTop();
    const cnt = deckCounts(study.deck);
    const active = c.type === 0 ? 0 : c.type === 2 ? 2 : 1;
    const now = Date.now();
    const exBtn = c.ex ? `<button class="speak sm" data-act="speak" data-text="${esc(c.ex)}" aria-label="Озвучить пример">🔊</button>` : '';
    view.innerHTML = `
      <section class="study">
        <div class="study-counts">${countsHtml(cnt, active)}</div>
        <div class="card" data-act="${study.shown ? '' : 'show'}">
          <div class="front">${esc(c.front)}
            <button class="speak" data-act="speak" data-text="${esc(c.front)}" aria-label="Озвучить">🔊</button></div>
          ${S().exampleOnFront && c.ex && !study.shown ? `<div class="ex ex-front">${esc(c.ex)}</div>` : ''}
          ${study.shown ? `
            <hr>
            <div class="back">${esc(c.back)}</div>
            ${c.ex ? `<div class="ex">${esc(c.ex)} ${exBtn}</div>` : ''}
            ${c.exRu ? `<div class="ex-ru">${esc(c.exRu)}</div>` : ''}` : `<p class="tap-hint">Вспомните перевод и нажмите «Показать ответ»</p>`}
        </div>
      </section>
      <div class="answer-bar">${study.shown
        ? [1, 2, 3, 4].map(r => `<button class="ans a${r}" data-act="ans" data-r="${r}"><small>${fmtNext(schedule(c, r, now), now)}</small>${LABELS[r]}</button>`).join('')
        : `<button class="btn primary big" data-act="show">Показать ответ</button>`}</div>`;
  }
  function renderStudyDone() {
    studyTop();
    const nl = nextLearnLater(study.deck);
    if (nl) {
      const ms = Math.max(1000, nl - Date.now() - S().learnAhead * MIN);
      study.timer = setTimeout(() => { if (location.hash === '#/study/' + study.deck) nextCard(); }, Math.min(ms, 2 ** 31 - 1));
    }
    const td = dayStats(dayNum());
    view.innerHTML = `
      <section class="overview">
        <p class="done big-emoji">${nl ? '⏳' : '🎉'}</p>
        <p class="done">${nl ? `Карточки на сейчас закончились. Изучаемые вернутся через ${Math.max(1, Math.ceil((nl - Date.now()) / MIN))} мин.` : 'Поздравляем! На сегодня в этой колоде всё.'}</p>
        <p class="muted">Сегодня ответов: ${td ? td.n : 0}, новых слов: ${td ? td.nw : 0}.</p>
        <button class="btn primary" data-go="#/">К колодам</button>
      </section>`;
  }
  function showAnswer() {
    if (!study.card || study.shown) return;
    study.shown = true; renderCard();
  }
  function answer(r) {
    const c = cardById(study.card); if (!c || !study.shown) return;
    const now = Date.now(), today = dayNum(now);
    const before = JSON.stringify(dayStats(today) || null);
    study.undo.push({ card: { ...c }, day: today, dayBefore: before, sinceNew: study.sinceNew });
    if (study.undo.length > 30) study.undo.shift();
    const n = schedule(c, r, now);
    if (n.type === 2 && n.ivl >= 3) { n.ivl = fuzz(n.ivl); n.dueDay = today + n.ivl; }
    n.reps = (c.reps || 0) + 1; n.mod = now;
    if (c.type === 0) n.intro = today;
    db.cards[db.cards.indexOf(c)] = n;
    const d = dayStats(today, true);
    d.n++; if (c.type === 2) { d.r++; d.rd[c.deck] = (d.rd[c.deck] || 0) + 1; }
    if (c.type === 0) d.nw++;
    if (r === 1) d.ag++;
    d.ms += Math.min(now - study.shownAt, 60e3);
    save();
    study.last = c.id;
    nextCard();
  }
  function undo() {
    const u = study.undo.pop(); if (!u) return;
    const i = db.cards.findIndex(c => c.id === u.card.id);
    if (i >= 0) db.cards[i] = u.card; else db.cards.push(u.card);
    const dayBefore = JSON.parse(u.dayBefore);
    if (dayBefore) db.days[u.day] = dayBefore; else delete db.days[u.day];
    save();
    study.card = u.card.id; study.shown = true; study.sinceNew = u.sinceNew; study.shownAt = Date.now();
    renderCard();
    toast('Ответ отменён');
  }

  /* ---------- экран: добавление ---------- */
  function viewAdd(deckId) {
    const sel = deckById(deckId) ? deckId : (db.lastDeck && deckById(db.lastDeck) ? db.lastDeck : db.decks[0] && db.decks[0].id);
    setTop('Добавить', { back: deckId ? '#/deck/' + deckId : null });
    if (!db.decks.length) { view.innerHTML = `<p class="empty">Сначала создайте колоду.</p><button class="btn primary" data-act="newDeck">+ Новая колода</button>`; return; }
    view.innerHTML = `
      <form class="form" id="addForm" autocomplete="off">
        <label>Колода<select name="deck">${deckOptions(sel)}</select></label>
        <label>Слово или фраза (англ.)<input name="front" required lang="en" autocapitalize="none" spellcheck="false" placeholder="for example: look forward to"></label>
        <label>Перевод<input name="back" required placeholder="например: ждать с нетерпением"></label>
        <label>Пример (англ.)<textarea name="ex" rows="2" lang="en" placeholder="I look forward to seeing you."></textarea></label>
        <label>Перевод примера<textarea name="exRu" rows="2" placeholder="С нетерпением жду встречи с тобой."></textarea></label>
        <button class="btn primary big" type="submit">Добавить</button>
      </form>
      <details class="menu">
        <summary>Добавить сразу списком</summary>
        <p class="muted">Одна карточка на строку, поля через точку с запятой:<br><code>слово; перевод; пример; перевод примера</code><br>Пример и его перевод можно не писать.</p>
        <textarea id="bulk" rows="6" lang="en" placeholder="weather; погода; The weather is nice.; Хорошая погода."></textarea>
        <button class="btn ghost" data-act="bulkAdd">Добавить список</button>
      </details>`;
    const f = $('#addForm');
    f.front.focus();
    f.addEventListener('submit', e => {
      e.preventDefault();
      const deck = f.deck.value, front = f.front.value.trim(), back = f.back.value.trim();
      if (!front || !back) return;
      const dup = deckCards(deck).find(c => c.front.toLowerCase() === front.toLowerCase());
      if (dup && !confirm(`«${front}» уже есть в этой колоде (${dup.back}). Всё равно добавить?`)) return;
      db.cards.push(newCard(deck, front, back, f.ex.value, f.exRu.value));
      db.lastDeck = deck; save();
      f.front.value = f.back.value = f.ex.value = f.exRu.value = '';
      f.front.focus();
      toast('Добавлено: ' + front);
    });
  }
  function bulkAdd() {
    const deck = $('#addForm').deck.value;
    const lines = $('#bulk').value.split('\n').map(l => l.trim()).filter(Boolean);
    let added = 0, skipped = 0;
    const existing = new Set(deckCards(deck).map(c => c.front.toLowerCase()));
    for (const l of lines) {
      const p = l.split(/\s*[;\t]\s*/);
      if (!p[0] || !p[1] || existing.has(p[0].toLowerCase())) { skipped++; continue; }
      db.cards.push(newCard(deck, p[0], p[1], p[2], p[3])); existing.add(p[0].toLowerCase()); added++;
    }
    save(); $('#bulk').value = '';
    toast(`Добавлено: ${added}` + (skipped ? `, пропущено: ${skipped}` : ''));
  }

  /* ---------- экран: поиск ---------- */
  const browse = { q: '', deck: '' };
  function cardStatus(c) {
    const today = dayNum();
    if (c.type === 0) return '<span class="tag c-new">новая</span>';
    if (c.type !== 2) return '<span class="tag c-learn">изучается</span>';
    const d = c.dueDay - today;
    return `<span class="tag c-rev">${d <= 0 ? 'сегодня' : 'через ' + fmtDays(d)}</span>`;
  }
  function viewBrowse(deckId) {
    if (deckId !== undefined) browse.deck = deckById(deckId) ? deckId : '';
    setTop('Поиск', { back: deckId ? '#/deck/' + deckId : null });
    view.innerHTML = `
      <div class="search">
        <input id="q" type="search" placeholder="Поиск по слову, переводу, примеру" value="${esc(browse.q)}" autocapitalize="none">
        <select id="bdeck"><option value="">Все колоды</option>${deckOptions(browse.deck)}</select>
      </div>
      <div id="results" class="list"></div>`;
    const q = $('#q'), sel = $('#bdeck');
    q.addEventListener('input', () => { browse.q = q.value; renderResults(); });
    sel.addEventListener('change', () => { browse.deck = sel.value; renderResults(); });
    renderResults();
  }
  function renderResults() {
    const q = browse.q.trim().toLowerCase();
    let list = db.cards.filter(c => (!browse.deck || c.deck === browse.deck) &&
      (!q || (c.front + ' ' + c.back + ' ' + c.ex + ' ' + c.exRu).toLowerCase().includes(q)));
    list.sort((a, b) => a.ord - b.ord);
    const total = list.length, shown = list.slice(0, 300);
    $('#results').innerHTML = (total ? `<p class="muted">Найдено: ${total}${total > 300 ? ' (показаны первые 300)' : ''}</p>` : '<p class="empty">Ничего не найдено.</p>') +
      shown.map(c => `<button class="card-row" data-act="edit" data-id="${c.id}"><span><b>${esc(c.front)}</b><small>${esc(c.back)}</small></span>${cardStatus(c)}</button>`).join('');
  }

  /* ---------- окно редактирования ---------- */
  function openEditor(id, onDone) {
    const c = cardById(id); if (!c) return;
    const dlg = $('#dlg');
    dlg.innerHTML = `
      <form method="dialog" class="form" id="editForm">
        <h2>Карточка</h2>
        <label>Колода<select name="deck">${deckOptions(c.deck)}</select></label>
        <label>Слово или фраза (англ.)<input name="front" required value="${esc(c.front)}" lang="en" autocapitalize="none"></label>
        <label>Перевод<input name="back" required value="${esc(c.back)}"></label>
        <label>Пример (англ.)<textarea name="ex" rows="2" lang="en">${esc(c.ex)}</textarea></label>
        <label>Перевод примера<textarea name="exRu" rows="2">${esc(c.exRu)}</textarea></label>
        <p class="muted">Повторений: ${c.reps || 0}, забываний: ${c.lapses || 0}${c.type === 2 ? `, интервал: ${fmtDays(c.ivl)}, лёгкость: ${Math.round(c.ease * 100)}%` : ''}.</p>
        <div class="row-btns">
          <button class="btn primary" value="save">Сохранить</button>
          <button class="btn ghost" value="cancel" formnovalidate>Отмена</button>
        </div>
        <div class="row-btns">
          <button class="btn ghost" value="reset" formnovalidate>Начать заново</button>
          <button class="btn danger" value="delete" formnovalidate>Удалить</button>
        </div>
      </form>`;
    const f = $('#editForm');
    dlg.onclose = () => {
      const v = dlg.returnValue;
      if (v === 'save') {
        Object.assign(c, { deck: f.deck.value, front: f.front.value.trim(), back: f.back.value.trim(), ex: f.ex.value.trim(), exRu: f.exRu.value.trim(), mod: Date.now() });
        save(); toast('Сохранено');
      } else if (v === 'delete') {
        if (!confirm(`Удалить карточку «${c.front}»?`)) return;
        db.cards.splice(db.cards.indexOf(c), 1); save(); toast('Карточка удалена');
      } else if (v === 'reset') {
        if (!confirm('Сбросить прогресс? Карточка снова станет новой.')) return;
        Object.assign(c, { type: 0, ivl: 0, ease: S().startEase, step: 0, reps: 0, lapses: 0, mod: Date.now() });
        delete c.due; delete c.dueDay; delete c.intro;
        save(); toast('Карточка снова новая');
      } else return;
      onDone && onDone(v);
    };
    dlg.returnValue = '';
    dlg.showModal();
  }

  /* ---------- экран: статистика ---------- */
  function viewStats() {
    setTop('Статистика');
    const today = dayNum(), st = streak();
    let nw = 0, lrn = 0, young = 0, mature = 0;
    for (const c of db.cards) {
      if (c.type === 0) nw++; else if (c.type !== 2) lrn++; else if (c.ivl >= 21) mature++; else young++;
    }
    const studied = db.cards.length - nw;
    const td = dayStats(today) || { n: 0, nw: 0, ms: 0, ag: 0 };
    // прогноз на 7 дней
    const fc = Array(7).fill(0);
    for (const c of db.cards) {
      if (c.type === 2) { const k = Math.max(0, c.dueDay - today); if (k < 7) fc[k]++; }
      else if (c.type !== 0) fc[0]++;
    }
    const fmax = Math.max(1, ...fc);
    const dayName = k => k === 0 ? 'сег.' : k === 1 ? 'завт.' : new Date(dayStart(today + k)).toLocaleDateString('ru-RU', { weekday: 'short' });
    // активность за 30 дней
    const act = [];
    for (let k = 29; k >= 0; k--) { const d = db.days[today - k]; act.push(d ? d.n : 0); }
    const amax = Math.max(1, ...act);
    const pct = Math.min(100, Math.round(studied / GOAL_WORDS * 100));
    view.innerHTML = `
      <section class="stats">
        <div class="tiles">
          <div class="tile"><b>${studied}</b><span>слов начато</span></div>
          <div class="tile"><b>${mature}</b><span>выучено прочно<br><small>интервал от 21 дня</small></span></div>
          <div class="tile"><b>${st.cur}</b><span>дней подряд${st.today ? ' 🔥' : ''}</span></div>
          <div class="tile"><b>${st.best}</b><span>лучшая серия</span></div>
        </div>
        <h3>Сегодня</h3>
        <p>Ответов: <b>${td.n}</b> · новых слов: <b>${td.nw}</b> · ошибок: <b>${td.ag}</b> · время: <b>${Math.round(td.ms / MIN)} мин</b></p>
        <h3>Цель к 6 мая 2027: ${GOAL_WORDS} слов</h3>
        <div class="progress"><div style="width:${pct}%"></div></div>
        <p class="muted">${studied} из ${GOAL_WORDS} (${pct}%)</p>
        <h3>Карточки</h3>
        <div class="split">
          <span class="c-new">Новые ${nw}</span><span class="c-learn">Изучаемые ${lrn}</span>
          <span class="c-rev">Молодые ${young}</span><span class="c-mature">Зрелые ${mature}</span>
        </div>
        <h3>Повторения на 7 дней</h3>
        <div class="bars">${fc.map((v, k) => `<div class="bar"><i style="height:${v / fmax * 100}%"></i><b>${v}</b><span>${dayName(k)}</span></div>`).join('')}</div>
        <h3>Активность за 30 дней</h3>
        <div class="bars thin">${act.map(v => `<div class="bar"><i style="height:${v / amax * 100}%" class="${v ? '' : 'zero'}"></i></div>`).join('')}</div>
      </section>`;
  }

  /* ---------- экран: настройки ---------- */
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
  function viewSettings() {
    setTop('Настройки');
    const s = S();
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const vOpts = ['<option value="">Автоматически</option>'].concat(voices.map(v => `<option value="${esc(v.voiceURI)}"${v.voiceURI === s.voice ? ' selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`)).join('');
    view.innerHTML = `
      <section class="form settings">
        <h3>Учёба</h3>
        <label class="row">Новых карточек в день<input type="number" min="0" max="200" id="sNew" value="${s.newPerDay}"></label>
        <p class="muted">По плану: первый месяц 8, дальше 10.</p>
        <label class="row">Повторений в день, максимум<input type="number" min="1" max="9999" id="sRev" value="${s.reviewsPerDay}"></label>
        <label class="row">Показывать пример на лицевой стороне<input type="checkbox" id="sExFront" ${s.exampleOnFront ? 'checked' : ''}></label>
        <h3>Озвучка</h3>
        <label class="row">Произносить слово автоматически<input type="checkbox" id="sAuto" ${s.autoplay ? 'checked' : ''}></label>
        <label>Голос<select id="sVoice">${vOpts}</select></label>
        <label>Скорость речи: <span id="rateVal">${s.rate}</span><input type="range" min="0.5" max="1.3" step="0.05" id="sRate" value="${s.rate}"></label>
        <button class="btn ghost" data-act="testVoice">🔊 Проверить голос</button>
        <h3>Данные</h3>
        <p class="muted">Карточки хранятся только на этом устройстве. Раз в неделю сохраняйте копию.${db.lastBackup ? ' Последняя копия: ' + new Date(db.lastBackup).toLocaleDateString('ru-RU') + '.' : ''}</p>
        <button class="btn ghost" data-act="export">⬇ Сохранить копию (JSON)</button>
        <button class="btn ghost" data-act="import">⬆ Загрузить из копии</button>
        <input type="file" id="importFile" accept="application/json,.json" hidden>
        <button class="btn ghost" data-act="restoreStarter">Добавить стартовую колоду ещё раз</button>
        <button class="btn danger" data-act="wipe">Удалить все данные</button>
        <h3>Установка на телефон</h3>
        ${standalone ? '<p class="muted">Приложение уже установлено ✓</p>' :
          installEvt ? '<button class="btn primary" data-act="install">Установить приложение</button>' :
          isIOS ? '<p class="muted">В Safari нажмите «Поделиться» (квадрат со стрелкой) → «На экран „Домой“».</p>' :
          '<p class="muted">В меню браузера выберите «Установить приложение» или «Добавить на главный экран».</p>'}
        <p class="muted small">«Запомни» · интервальное повторение по алгоритму SM-2 · работает без интернета.</p>
      </section>`;
    const num = (id, key, min) => $(id).addEventListener('change', e => { const v = parseInt(e.target.value, 10); if (!isNaN(v) && v >= min) { s[key] = v; save(); toast('Сохранено'); } });
    num('#sNew', 'newPerDay', 0); num('#sRev', 'reviewsPerDay', 1);
    $('#sExFront').addEventListener('change', e => { s.exampleOnFront = e.target.checked; save(); });
    $('#sAuto').addEventListener('change', e => { s.autoplay = e.target.checked; save(); });
    $('#sVoice').addEventListener('change', e => { s.voice = e.target.value; save(); speak('Hello! Nice to meet you.'); });
    $('#sRate').addEventListener('input', e => { s.rate = parseFloat(e.target.value); $('#rateVal').textContent = s.rate; save(); });
    $('#importFile').addEventListener('change', importFile);
  }
  function exportData() {
    db.lastBackup = Date.now(); save();
    const blob = new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `zapomni-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Копия сохранена');
  }
  function importFile(e) {
    const file = e.target.files[0]; if (!file) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const data = JSON.parse(rd.result);
        if (!data || !Array.isArray(data.cards) || !Array.isArray(data.decks)) throw new Error('это не копия «Запомни»');
        if (!confirm(`В файле ${data.decks.length} колод и ${data.cards.length} карточек. Заменить ими текущие данные?`)) return;
        db = data; normalize(); db.seeded = true; save();
        toast('Данные загружены'); go('#/');
      } catch (err) { alert('Не удалось загрузить файл: ' + err.message); }
    };
    rd.readAsText(file);
    e.target.value = '';
  }

  /* ---------- действия ---------- */
  const actions = {
    newDeck() {
      const name = (prompt('Название новой колоды:') || '').trim(); if (!name) return;
      const d = { id: uid(), name, created: Date.now() }; db.decks.push(d); save(); go('#/deck/' + d.id);
    },
    renameDeck(el) {
      const d = deckById(el.dataset.id); const name = (prompt('Новое название:', d.name) || '').trim();
      if (name) { d.name = name; save(); render(); }
    },
    deleteDeck(el) {
      const d = deckById(el.dataset.id); const n = deckCards(d.id).length;
      if (!confirm(`Удалить колоду «${d.name}» и ${n} карточек? Это нельзя отменить.`)) return;
      db.cards = db.cards.filter(c => c.deck !== d.id); db.decks = db.decks.filter(x => x !== d); save(); go('#/');
    },
    extraNew(el) {
      const d = dayStats(dayNum(), true); d.extra = d.extra || {};
      d.extra[el.dataset.id] = (d.extra[el.dataset.id] || 0) + 10; save(); render(); toast('Сегодня можно на 10 новых больше');
    },
    show: showAnswer,
    ans(el) { answer(+el.dataset.r); },
    undo,
    speak(el) { speak(el.dataset.text); },
    editCur() { openEditor(study.card, v => { if (v === 'delete') nextCard(); else renderCard(); }); },
    edit(el) { openEditor(el.dataset.id, () => renderResults()); },
    bulkAdd,
    testVoice() { speak('Hello! Nice to meet you.'); },
    export: exportData,
    import() { $('#importFile').click(); },
    restoreStarter() { if (confirm(`Добавить стартовую колоду (${STARTER_DECK.cards.length} слов) отдельной колодой?`)) { addStarterDeck(); save(); go('#/'); } },
    wipe() {
      if (!confirm('Удалить все колоды, карточки и статистику? Сначала сохраните копию!')) return;
      if (!confirm('Точно удалить? Восстановить будет нельзя.')) return;
      localStorage.removeItem(STORE_KEY); load(); go('#/');
    },
    async install() { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; render(); }
  };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act],[data-go]');
    if (!el || el.disabled) return;
    if (el.dataset.go) { e.preventDefault(); go(el.dataset.go); return; }
    const a = actions[el.dataset.act];
    if (a) { e.preventDefault(); e.stopPropagation(); a(el); }
  });
  document.addEventListener('keydown', e => {
    if (!location.hash.startsWith('#/study/') || $('#dlg').open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); return; }
    if (!study.card) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); study.shown ? answer(3) : showAnswer(); }
    else if (study.shown && '1234'.includes(e.key)) answer(+e.key);
    else if (e.key === 'r' || e.key === 'к') speak(cardById(study.card).front);
  });

  /* ---------- маршруты ---------- */
  function render() {
    clearTimeout(study.timer);
    const [, page = '', arg] = (location.hash || '#/').split('/');
    document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === (page || 'decks')));
    if (page !== 'study' && 'speechSynthesis' in window) speechSynthesis.cancel();
    window.scrollTo(0, 0);
    switch (page) {
      case 'deck': return viewDeck(arg);
      case 'study': return viewStudy(arg);
      case 'add': return viewAdd(arg);
      case 'browse': return viewBrowse(arg);
      case 'stats': return viewStats();
      case 'settings': return viewSettings();
      default: return viewDecks();
    }
  }
  window.addEventListener('hashchange', render);
  // Новый день или возврат в приложение: обновить счётчики.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !location.hash.startsWith('#/study/') && !$('#dlg').open) render();
  });
  // Если данные изменились в другой вкладке.
  window.addEventListener('storage', e => { if (e.key === STORE_KEY) { load(); render(); } });

  load();
  render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  // для проверки из консоли
  window.__zapomni = { get db() { return db; }, schedule, dayNum, deckCounts };
})();
