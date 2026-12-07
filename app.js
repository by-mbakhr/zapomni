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
    answerMode: 'practice', typing: true, speaking: true, sounds: true, dailyXp: 300, liveAudio: true,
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
  // 1) Слова: живые записи носителей (Викисловарь / Wikimedia Commons), хранятся на устройстве.
  // 2) Фразы и слова без записи: лучший из голосов телефона. Шуточные и «роботные» голоса iPhone и Mac исключены.
  let voices = [];
  const NOVELTY = /albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley|princess|vicki|victoria|bruce|agnes/i;
  function voiceScore(v) {
    const n = v.name || '';
    if (NOVELTY.test(n)) return -100;
    let s = 0;
    if (/premium/i.test(n)) s += 60; else if (/enhanced|natural|neural|online/i.test(n)) s += 45;
    if (/google us english/i.test(n)) s += 40; else if (/google uk english/i.test(n)) s += 35;
    if (/samantha|ava|allison|susan|zoe|evan|nathan|\btom\b|\balex\b|nicky|joelle|noelle|aaron|daniel|serena|kate|oliver|jenny|aria|\bguy\b|michelle|karen|moira|tessa/i.test(n)) s += 20;
    if (/en[-_]US/i.test(v.lang)) s += 8; else if (/en[-_]GB/i.test(v.lang)) s += 5;
    if (v.localService) s += 2;
    return s;
  }
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    voices = speechSynthesis.getVoices().filter(v => /^en(-|_|$)/i.test(v.lang) && voiceScore(v) > -100)
      .sort((a, b) => voiceScore(b) - voiceScore(a));
  }
  function bestVoice() {
    if (!voices.length) loadVoices();
    return voices.find(v => v.voiceURI === S().voice) || voices[0] || null;
  }
  const cleanSpeech = text => String(text || '').replace(/\(.*?\)/g, '').replace(/\s*\/\s*/g, ', ').trim();
  function ttsSpeak(text, slow) {
    if (!('speechSynthesis' in window)) { toast('Озвучка не поддерживается в этом браузере'); return; }
    const t = cleanSpeech(text); if (!t) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.lang = 'en-US';
    const v = bestVoice();
    if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = slow ? Math.max(0.5, S().rate * 0.65) : S().rate;
    speechSynthesis.speak(u);
  }
  if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }

  const AUDIO_CACHE = 'zapomni-audio-v1';
  const audioReady = new Map();   // слово → objectURL готовой записи
  const audioPending = new Map(); // слово → Promise
  let player = null;
  const audioKey = text => String(text || '').trim().toLowerCase();
  const AUDIO_MAP_ = window.AUDIO_MAP || {};
  function commonsMp3(path) {
    const parts = path.split('/'), name = parts.pop();
    const enc = encodeURIComponent(name);
    return `https://upload.wikimedia.org/wikipedia/commons/transcoded/${parts.join('/')}/${enc}/${enc}.mp3`;
  }
  // Ищет запись для слова, которого нет в стартовой колоде (одно обращение к Викисловарю и одно к Commons).
  async function lookupAudioPath(word) {
    const w = word.replace(/\(.*?\)/g, '').split('/')[0].trim();
    if (!w || w.split(/\s+/).length > 3) return '';
    const j = await (await fetch(`https://en.wiktionary.org/w/api.php?action=query&format=json&origin=*&prop=images&imlimit=100&titles=${encodeURIComponent(w)}`)).json();
    const imgs = Object.values(j.query.pages).flatMap(p => (p.images || []).map(i => i.title));
    const score = t => (/^File:En-us-/i.test(t) ? 30 : /^File:En-(uk|gb)-/i.test(t) ? 20 : /^File:En-/i.test(t) ? 15 : 10) - (/unstressed|weak/i.test(t) ? 5 : 0);
    const audio = imgs.filter(t => /\.(ogg|oga|wav|flac|mp3)$/i.test(t) && /^File:(En-(us|uk|gb|au|ca|nz)-|LL-Q1860 \(eng\))/i.test(t)).sort((a, b) => score(b) - score(a));
    if (!audio.length) return '';
    const j2 = await (await fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url&titles=${encodeURIComponent(audio[0])}`)).json();
    const page = Object.values(j2.query.pages)[0];
    const url = page && page.imageinfo && page.imageinfo[0] && page.imageinfo[0].url;
    if (!url) throw new Error('no url');
    return decodeURIComponent((url.split('/wikipedia/commons/')[1] || '').split('?')[0]);
  }
  function prepareAudio(word) {
    const key = audioKey(word);
    if (!S().liveAudio || !key || audioReady.has(key)) return Promise.resolve();
    if (audioPending.has(key)) return audioPending.get(key);
    const p = (async () => {
      db.audio = db.audio || {};
      let path = AUDIO_MAP_[key] !== undefined ? AUDIO_MAP_[key] : db.audio[key];
      if (path === undefined) {
        if (!navigator.onLine) return;
        path = await lookupAudioPath(word);
        db.audio[key] = path; save();
      }
      if (!path) return;
      const url = commonsMp3(path);
      let res = 'caches' in window ? await (await caches.open(AUDIO_CACHE)).match(url) : null;
      if (!res) {
        if (!navigator.onLine) return;
        const net = await fetch(url, { mode: 'cors' });
        if (!net.ok) { db.audio[key] = ''; save(); return; }
        if ('caches' in window) await (await caches.open(AUDIO_CACHE)).put(url, net.clone());
        res = net;
      }
      audioReady.set(key, URL.createObjectURL(await res.blob()));
    })().catch(() => {}).finally(() => audioPending.delete(key));
    audioPending.set(key, p);
    return p;
  }
  // Заранее подгружает записи слов, которые сегодня встретятся в уроках.
  let prefetching = false;
  async function prefetchToday() {
    if (prefetching || !S().liveAudio || !navigator.onLine) return;
    prefetching = true;
    try {
      const today = dayNum();
      const list = [];
      for (const d of db.decks) {
        const cs = deckCards(d.id);
        list.push(...cs.filter(c => c.type === 1 || c.type === 3 || (c.type === 2 && c.dueDay <= today + 1)));
        list.push(...cs.filter(c => c.type === 0).sort((a, b) => a.ord - b.ord).slice(0, S().newPerDay + 10));
      }
      for (const c of list) await prepareAudio(c.front);
    } finally { prefetching = false; }
  }
  function speak(text, slow) {
    const key = audioKey(text);
    if (S().liveAudio && audioReady.has(key)) {
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      player = player || new Audio();
      player.pause();
      player.src = audioReady.get(key);
      player.playbackRate = slow ? 0.7 : 1;
      if ('preservesPitch' in player) player.preservesPitch = true;
      player.play().catch(() => ttsSpeak(text, slow));
      return;
    }
    if (player) player.pause();
    ttsSpeak(text, slow);
    if (cleanSpeech(text).split(/\s+/).length <= 3) prepareAudio(text);
  }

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
  // Переход рисует экран сразу, внутри нажатия: иначе iPhone не даст проиграть звук на первой карточке.
  function go(hash) { if (location.hash !== hash) history.pushState(null, '', hash); render(); }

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
    const xp = (td && td.xp) || 0, goal = S().dailyXp;
    view.innerHTML = `
      <div class="strip">
        <div><b>${xp}<small> / ${goal} XP</small></b><span>цель дня${xp >= goal ? ' ✓' : ''}</span>
          <div class="progress thin"><div style="width:${Math.min(100, xp / goal * 100)}%"></div></div></div>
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
    const mistakes = mistakesOf(id).length;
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
        ${mistakes ? `<button class="btn ghost" data-go="#/practice/${id}">Работа над ошибками (${mistakes})</button>` : ''}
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

  /* ---------- упражнения с автопроверкой ---------- */
  // Лестница сложности: узнать слово → вспомнить слово → написать или сказать его.
  const EX = {
    choose_ru:     { title: 'Выберите перевод' },
    listen_choose: { title: 'Послушайте и выберите перевод' },
    choose_en:     { title: 'Как это по-английски?' },
    tiles:         { title: 'Соберите фразу по-английски' },
    cloze_choose:  { title: 'Вставьте пропущенное слово' },
    cloze_type:    { title: 'Впишите пропущенное слово', prod: true, typed: true },
    type_en:       { title: 'Напишите по-английски', prod: true, typed: true },
    listen_type:   { title: 'Напишите, что услышали', prod: true, typed: true },
    speak:         { title: 'Скажите по-английски', prod: true }
  };
  const LADDER = {
    1: ['choose_ru', 'listen_choose', 'choose_en'],
    2: ['choose_en', 'tiles', 'cloze_choose', 'listen_choose'],
    3: ['cloze_choose', 'tiles', 'type_en', 'listen_choose', 'speak'],
    4: ['cloze_type', 'type_en', 'tiles', 'listen_type', 'speak'],
    5: ['type_en', 'cloze_type', 'listen_type', 'speak']
  };
  const TYPED_FALLBACK = { cloze_type: 'cloze_choose', type_en: 'choose_en', listen_type: 'listen_choose' };
  const HOMO = [['i', 'eye'], ['two', 'to', 'too'], ['know', 'no'], ['hear', 'here'], ['right', 'write'], ['their', 'there', "they're"],
    ['for', 'four'], ['buy', 'by', 'bye'], ['one', 'won'], ['hour', 'our'], ['its', "it's"], ['be', 'bee'], ['see', 'sea'],
    ['meet', 'meat'], ['week', 'weak'], ['new', 'knew'], ['weather', 'whether'], ['wait', 'weight'], ['would', 'wood'], ['read', 'red']];
  const Recog = window.SpeechRecognition || window.webkitSpeechRecognition;
  let speakMutedUntil = 0, recog = null;

  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickOne = a => a[Math.floor(Math.random() * a.length)];
  const norm = s => String(s || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[.,!?;:"«»()—–\-…]/g, ' ').replace(/\s+/g, ' ').trim();
  const variants = front => [...new Set(String(front).replace(/\(.*?\)/g, '').split('/').map(norm).filter(Boolean))];
  const words = s => String(s || '').split(/\s+/).map(w => w.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, '')).filter(Boolean);
  // Расстояние между словами; перестановка двух соседних букв считается одной ошибкой.
  function lev(a, b) {
    if (!a.length) return b.length; if (!b.length) return a.length;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 0; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  const tolerance = len => len <= 3 ? 0 : len <= 7 ? 1 : 2;
  function judgeText(input, answers) {
    const n = norm(input);
    if (answers.includes(n)) return 'ok';
    return answers.some(a => lev(n, a) <= tolerance(a.length)) ? 'typo' : 'wrong';
  }
  function speechMatch(alt, answers) {
    const a = norm(alt), padded = ' ' + a + ' ';
    const accepted = new Set(answers);
    for (const v of answers) for (const g of HOMO) if (g.includes(v)) g.forEach(x => accepted.add(x));
    for (const v of accepted) {
      if (padded.includes(' ' + v + ' ')) return true;
      if (!v.includes(' ') && a.split(' ').some(w => lev(w, v) <= (v.length >= 6 ? 1 : 0))) return true;
    }
    return false;
  }
  // Где в примере стоит изучаемое слово (для упражнений с пропуском).
  function findCloze(c) {
    if (!c.ex) return null;
    const ex = c.ex, low = ex.toLowerCase();
    for (const v of variants(c.front)) {
      if (v.includes(' ')) {
        const re = new RegExp('(^|[^a-z])(' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![a-z])');
        const m = re.exec(low);
        if (m) { const i = m.index + m[1].length; return { before: ex.slice(0, i), answer: ex.slice(i, i + v.length), after: ex.slice(i + v.length) }; }
        continue;
      }
      const re = /[A-Za-z']+/g; let m;
      while ((m = re.exec(ex))) {
        const t = m[0].toLowerCase();
        const stem = v.endsWith('e') ? v.slice(0, -1) : v;
        if (t === v || (v.length >= 3 && [v + 's', v + 'es', v + 'ed', v + 'd', v + 'ing', stem + 'ing'].includes(t)))
          return { before: ex.slice(0, m.index), answer: m[0], after: ex.slice(m.index + m[0].length) };
      }
    }
    return null;
  }
  const ruWords = s => new Set(norm(s).split(/[\s;,]+/).filter(w => w.length >= 3));
  function distractors(c, field, n, filter) {
    const mine = norm(c[field]), myRu = ruWords(c.back);
    const cand = shuffle(db.cards.filter(x => x.id !== c.id && x[field] && norm(x[field]) !== mine && (!filter || filter(x)) &&
      ![...ruWords(x.back)].some(w => myRu.has(w))));
    cand.sort((a, b) => (b.deck === c.deck) - (a.deck === c.deck));
    const out = [], seen = new Set([mine]);
    for (const x of cand) { const v = norm(x[field]); if (seen.has(v)) continue; seen.add(v); out.push(x[field]); if (out.length >= n) break; }
    return out;
  }
  function level(c) {
    if (c.type === 0) return 0;
    if (c.type === 1) return c.step ? 2 : 1;
    if (c.type === 3) return 1;
    return c.ivl < 7 ? 3 : c.ivl < 21 ? 4 : 5;
  }
  function canSpeakNow() { return !!Recog && S().speaking && Date.now() > speakMutedUntil; }
  function availableTypes(c, lvl) {
    const s = S(), listen = 'speechSynthesis' in window, cz = findCloze(c);
    const nw = words(c.ex).length;
    return [...new Set(LADDER[lvl].map(t => (!s.typing && TYPED_FALLBACK[t]) || t))].filter(t =>
      (!t.startsWith('listen') || listen) && (t !== 'speak' || canSpeakNow()) &&
      (!t.startsWith('cloze') || cz) && (t !== 'tiles' || (nw >= 3 && nw <= 12)));
  }
  function buildEx(c, practice) {
    const lvl0 = level(c), lvl = practice ? Math.max(3, lvl0) : lvl0;
    let type = 'choose_ru';
    if (lvl > 0) {
      const av = availableTypes(c, lvl);
      const pref = av.filter(t => t !== study.lastType);
      type = pickOne(pref.length ? pref : av.length ? av : ['choose_ru']);
    }
    study.lastType = type;
    const ex = { type, cardId: c.id, intro: lvl0 === 0 && !practice, start: Date.now(), hint: 0 };
    if (type === 'choose_ru' || type === 'listen_choose') { ex.answer = c.back; ex.options = shuffle([c.back, ...distractors(c, 'back', 3)]); }
    else if (type === 'choose_en') { ex.answer = c.front; ex.options = shuffle([c.front, ...distractors(c, 'front', 3)]); }
    else if (type.startsWith('cloze')) {
      ex.cz = findCloze(c); ex.answer = ex.cz.answer;
      if (type === 'cloze_choose') ex.options = shuffle([ex.cz.answer, ...distractors(c, 'front', 3, x => !/[\s/]/.test(x.front.trim()))]);
      else ex.answers = [norm(ex.cz.answer)];
    } else if (type === 'tiles') {
      ex.target = words(c.ex);
      // Заглавная буква не должна подсказывать первое слово.
      if (ex.target.length && !/^I('|$)/.test(ex.target[0])) ex.target[0] = ex.target[0].charAt(0).toLowerCase() + ex.target[0].slice(1);
      const have = new Set(ex.target.map(norm));
      const extra = [];
      for (const x of shuffle(db.cards)) {
        if (x.id === c.id || !x.ex) continue;
        const w = pickOne(words(x.ex)).toLowerCase();
        if (w && !have.has(norm(w))) { have.add(norm(w)); extra.push(w); }
        if (extra.length >= 3) break;
      }
      ex.pool = shuffle([...ex.target, ...extra]); ex.picked = [];
      ex.answer = c.ex;
    } else { ex.answers = variants(c.front); ex.answer = c.front; }
    return ex;
  }

  /* ---------- экран: учёба ---------- */
  const study = { deck: null, card: null, mode: 'srs', queue: [], ex: null, phase: 'ask', shown: false, shownAt: 0,
    sinceNew: 0, undo: [], timer: null, last: null, lastType: null, sess: null };
  const newSess = () => ({ n: 0, ok: 0, xp: 0, start: Date.now() });
  const exerciseMode = () => study.mode === 'practice' || S().answerMode !== 'classic';
  function mistakesOf(deckId) {
    const since = Date.now() - 14 * DAY;
    return deckCards(deckId).filter(c => c.type !== 0 && ((c.lapses || 0) > 0 || (c.lastWrong || 0) > since))
      .sort((a, b) => (b.lastWrong || 0) - (a.lastWrong || 0)).slice(0, 15);
  }
  function viewStudy(id, practice) {
    if (!deckById(id)) return go('#/');
    study.deck = id; study.mode = practice ? 'practice' : 'srs';
    study.undo = []; study.sinceNew = 0; study.sess = newSess(); study.lastType = null;
    study.queue = practice ? shuffle(mistakesOf(id).map(c => c.id)) : [];
    nextCard();
    prefetchToday();
  }
  function nextCard() {
    clearTimeout(study.timer); stopListening();
    let c = null;
    if (study.mode === 'practice') { while (study.queue.length && !c) c = cardById(study.queue.shift()); }
    else c = pickNext(study.deck, study.sinceNew, study.last);
    if (!c) { study.card = null; study.ex = null; renderStudyDone(); return; }
    study.card = c.id; study.shown = false; study.shownAt = Date.now();
    if (study.mode !== 'practice') { if (c.type === 0) study.sinceNew = 0; else study.sinceNew++; }
    if (!exerciseMode()) { study.ex = null; renderCard(); if (S().autoplay) speak(c.front); return; }
    study.ex = buildEx(c, study.mode === 'practice');
    study.phase = study.ex.intro ? 'intro' : 'ask';
    renderEx(true);
  }
  function studyTop() {
    const d = deckById(study.deck);
    setTop(study.mode === 'practice' ? 'Работа над ошибками' : d ? d.name : '', {
      back: '#/deck/' + study.deck, tabs: false,
      actions: `<button class="icon-btn" data-act="undo" title="Отменить" ${study.undo.length ? '' : 'disabled'}>↶</button>` +
               (study.card ? `<button class="icon-btn" data-act="editCur" title="Редактировать">✎</button>` : '')
    });
  }
  function remainingCount() {
    if (study.mode === 'practice') return study.queue.length + (study.phase !== 'feedback' && study.card ? 1 : 0);
    const c = deckCounts(study.deck); return c.new + c.learn + c.review;
  }
  function progressHtml(active) {
    const done = study.sess.n, rem = remainingCount();
    const pct = done + rem ? Math.round(done / (done + rem) * 100) : 100;
    const counts = study.mode === 'practice' ? `<span class="muted">осталось ${rem}</span>` : countsHtml(deckCounts(study.deck), active);
    return `<div class="prog-row"><div class="prog"><div style="width:${pct}%"></div></div>${counts}<span class="xp">${study.sess.xp} XP</span></div>`;
  }
  const speakBtn = (text, cls = '') => `<button class="speak ${cls}" data-act="speak" data-text="${esc(text)}" aria-label="Озвучить">🔊</button>`;
  function optionsHtml(ex) {
    const fb = study.phase === 'feedback';
    return `<div class="options">${ex.options.map((o, i) => {
      let cls = '';
      if (fb && norm(o) === norm(ex.answer)) cls = 'right';
      else if (fb && i === ex.choice) cls = 'wrong';
      return `<button class="opt ${cls}" data-act="pick" data-i="${i}" ${fb ? 'disabled' : ''}><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`;
    }).join('')}</div>`;
  }
  function inputHtml(ex) {
    const fb = study.phase === 'feedback';
    const hint = ex.hint ? `<p class="sub">Подсказка: <b>${esc(String(ex.answer || '').slice(0, ex.hint))}…</b></p>` : '';
    return `<input id="ans" class="ans-input ${fb ? (ex.result === 'wrong' ? 'bad' : 'good') : ''}" autocomplete="off" autocapitalize="none" autocorrect="off"
        spellcheck="false" lang="en" enterkeyhint="done" placeholder="Ответ по-английски" value="${esc(ex.typed || '')}" ${fb ? 'disabled' : ''}>
      ${hint}${fb ? '' : `<button class="link" data-act="hint">Подсказать букву</button>`}`;
  }
  const playHtml = text => `<div class="play-row"><button class="play" data-act="speak" data-text="${esc(text)}">🔊</button>
      <button class="play slow" data-act="speakSlow" data-text="${esc(text)}">🐢</button></div>`;
  function exBody(ex, c) {
    const fb = study.phase === 'feedback';
    switch (ex.type) {
      case 'choose_ru': return `<div class="prompt en">${esc(c.front)} ${speakBtn(c.front)}</div>${optionsHtml(ex)}`;
      case 'listen_choose': return playHtml(c.front) + optionsHtml(ex);
      case 'choose_en': return `<div class="prompt ru">${esc(c.back)}</div>${optionsHtml(ex)}`;
      case 'cloze_choose': case 'cloze_type': {
        const gap = fb ? esc(ex.cz.answer) : '&nbsp;'.repeat(Math.max(6, ex.cz.answer.length * 2));
        return `<div class="prompt sent">${esc(ex.cz.before)}<span class="gap">${gap}</span>${esc(ex.cz.after)}</div>
          ${c.exRu ? `<p class="sub">${esc(c.exRu)}</p>` : ''}<p class="sub">Слово: ${esc(c.back)}</p>
          ${ex.type === 'cloze_choose' ? optionsHtml(ex) : inputHtml(ex)}`;
      }
      case 'type_en': return `<div class="prompt ru">${esc(c.back)}</div>${inputHtml(ex)}`;
      case 'listen_type': return playHtml(c.front) + inputHtml(ex);
      case 'tiles': {
        const used = new Set(ex.picked);
        return `${c.exRu ? `<div class="prompt ru small">${esc(c.exRu)}</div>` : ''}
          <div class="tiles-answer ${fb ? (ex.result === 'wrong' ? 'bad' : 'good') : ''}">${ex.picked.map((k, j) =>
            `<button class="tile" data-act="untile" data-j="${j}" ${fb ? 'disabled' : ''}>${esc(ex.pool[k])}</button>`).join('') || '<span class="muted">Нажимайте на слова по порядку</span>'}</div>
          <div class="tiles-pool">${ex.pool.map((w, k) =>
            `<button class="tile ${used.has(k) ? 'used' : ''}" data-act="tile" data-k="${k}" ${fb || used.has(k) ? 'disabled' : ''}>${esc(w)}</button>`).join('')}</div>`;
      }
      case 'speak': return `<div class="prompt ru">${esc(c.back)}</div>
          <button class="mic ${ex.listening ? 'on' : ''}" data-act="mic" ${fb ? 'disabled' : ''}>🎤</button>
          <p class="sub center">${ex.heard ? 'Услышано: «' + esc(ex.heard) + '»' + (fb ? '' : '. Попробуйте ещё раз') : ex.listening ? 'Говорите…' : 'Нажмите на микрофон и скажите слово'}</p>
          ${fb ? '' : '<button class="link center" data-act="cantSpeak">Не могу сейчас говорить</button>'}`;
    }
    return '';
  }
  function feedbackHtml(ex, c) {
    const ok = ex.result !== 'wrong', typo = ex.result === 'typo';
    const n = ex.next;
    const nextTxt = n ? (n.type === 2 ? 'через ' + fmtDays(n.ivl) : 'через ' + fmtNext(n, Date.now())) : '';
    const correct = ex.type === 'tiles' ? c.ex : ex.answer;
    const canOverride = !ok && ex.choice !== -1 && (EX[ex.type].typed || ex.type === 'speak' || ex.type === 'tiles');
    return `<div class="fb-head">${ok ? (typo ? 'Почти! Есть опечатка' : ex.overridden ? 'Засчитано' : pickOne(['Верно!', 'Отлично!', 'Так держать!'])) : 'Неправильно'}</div>
      ${!ok || typo ? `<div class="fb-ans">Правильно: <b>${esc(correct)}</b></div>` : ''}
      <div class="fb-card"><b>${esc(c.front)}</b> ${speakBtn(c.front, 'sm')} — ${esc(c.back)}${c.ex ? `<br><i>${esc(c.ex)}</i>` : ''}</div>
      <div class="row-btns">${canOverride ? '<button class="btn ghost" data-act="override">Я ответил верно</button>' : ''}
        <button class="btn big ${ok ? 'okb' : 'badb'}" data-act="cont">Продолжить</button></div>
      ${nextTxt ? `<small class="fb-next">Следующее повторение ${nextTxt}</small>` : ''}`;
  }
  function renderEx(fresh) {
    const ex = study.ex, c = cardById(ex.cardId); if (!c) return nextCard();
    studyTop();
    const active = c.type === 0 ? 0 : c.type === 2 ? 2 : 1;
    if (study.phase === 'intro') {
      view.innerHTML = progressHtml(active) + `
        <section class="ex"><div class="badge">Новое слово</div>
          <div class="card intro"><div class="front">${esc(c.front)} ${speakBtn(c.front)}</div><hr>
            <div class="back">${esc(c.back)}</div>
            ${c.ex ? `<div class="ex-line">${esc(c.ex)} ${speakBtn(c.ex, 'sm')}</div>` : ''}${c.exRu ? `<div class="ex-ru">${esc(c.exRu)}</div>` : ''}
            <p class="tap-hint">Произнесите слово и пример вслух, потом проверьте себя.</p></div></section>
        <div class="answer-bar"><button class="btn primary big" data-act="introDone">Проверить себя</button></div>`;
      if (fresh && S().autoplay) speak(c.front);
      return;
    }
    const fb = study.phase === 'feedback';
    let bar;
    if (fb) bar = `<div class="sheet ${ex.result === 'wrong' ? 'bad' : 'good'}">${feedbackHtml(ex, c)}</div>`;
    else if (EX[ex.type].typed) bar = `<button class="btn ghost" data-act="dunno">Не знаю</button><button class="btn primary big" data-act="check">Проверить</button>`;
    else if (ex.type === 'tiles') bar = `<button class="btn ghost" data-act="dunno">Не знаю</button><button class="btn primary big" data-act="checkTiles" ${ex.picked.length ? '' : 'disabled'}>Проверить</button>`;
    else bar = `<button class="btn ghost wide" data-act="dunno">Не знаю</button>`;
    view.innerHTML = progressHtml(active) + `<section class="ex ${fb ? 'with-sheet' : ''}"><h2 class="ex-title">${EX[ex.type].title}</h2>${exBody(ex, c)}</section>
      <div class="answer-bar ${fb ? 'fb' : 'two'}">${bar}</div>`;
    const inp = $('#ans');
    if (inp && !fb) {
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); checkTyped(); } });
      inp.addEventListener('input', () => { ex.typed = inp.value; });
      inp.focus();
    }
    if (fresh && ex.type.startsWith('listen')) speak(c.front);
    if (fresh && ex.type === 'choose_ru' && S().autoplay) speak(c.front);
  }
  function finish(result) {
    const ex = study.ex; if (!ex || study.phase !== 'ask') return;
    stopListening();
    const c = cardById(ex.cardId);
    ex.result = result; ex.time = Date.now() - ex.start;
    let r;
    if (result === 'wrong') r = 1;
    else if (result === 'typo' || ex.hint > 0 || ex.time > 25000) r = 2;
    else if (EX[ex.type].prod && c.type === 2 && ex.time < 5000) r = 4;
    else r = 3;
    ex.next = commit(c, r, !!EX[ex.type].prod);
    study.phase = 'feedback';
    beep(result !== 'wrong');
    renderEx();
    if (S().autoplay) speak(ex.type === 'tiles' ? c.ex : c.front);
  }
  function pickOption(i) {
    const ex = study.ex; if (!ex || study.phase !== 'ask' || !ex.options) return;
    ex.choice = i; finish(norm(ex.options[i]) === norm(ex.answer) ? 'ok' : 'wrong');
  }
  function checkTyped() {
    const ex = study.ex, inp = $('#ans'); if (!ex || !inp || study.phase !== 'ask') return;
    ex.typed = inp.value; if (!inp.value.trim()) { inp.focus(); return; }
    finish(judgeText(inp.value, ex.answers));
  }
  function checkTiles() {
    const ex = study.ex; if (!ex || !ex.picked.length) return;
    finish(norm(ex.picked.map(k => ex.pool[k]).join(' ')) === norm(ex.target.join(' ')) ? 'ok' : 'wrong');
  }
  function override() {
    const ex = study.ex; if (!ex || ex.result !== 'wrong') return;
    restoreUndo(study.undo.pop());
    const c = cardById(ex.cardId);
    if (study.mode === 'practice') study.queue = study.queue.filter(id => id !== c.id);
    ex.result = 'ok'; ex.overridden = true;
    ex.next = commit(c, 3, !!EX[ex.type].prod);
    beep(true); renderEx();
  }
  function stopListening() { if (recog) { try { recog.abort(); } catch (e) {} recog = null; } }
  function mic() {
    const ex = study.ex; if (!ex || ex.type !== 'speak' || study.phase !== 'ask') return;
    if (recog) { stopListening(); ex.listening = false; renderEx(); return; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    let got = false;
    try {
      recog = new Recog(); recog.lang = 'en-US'; recog.maxAlternatives = 5; recog.interimResults = false; recog.continuous = false;
      recog.onresult = e => {
        got = true; recog = null; if (study.ex !== ex) return;
        const alts = Array.from(e.results[0]).map(a => a.transcript);
        ex.heard = alts[0]; ex.listening = false;
        if (alts.some(a => speechMatch(a, ex.answers))) finish('ok');
        else { ex.tries = (ex.tries || 0) + 1; if (ex.tries >= 3) finish('wrong'); else renderEx(); }
      };
      recog.onerror = e => {
        recog = null; if (study.ex !== ex) return;
        ex.listening = false;
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') {
          toast('Нет доступа к микрофону. Упражнения на речь выключены до перезапуска.');
          speakMutedUntil = Infinity; cantSpeak(); return;
        }
        if (e.error !== 'aborted') toast('Не расслышал, попробуйте ещё раз');
        renderEx();
      };
      recog.onend = () => { if (!got && study.ex === ex && ex.listening) { ex.listening = false; recog = null; renderEx(); } };
      recog.start(); ex.listening = true; renderEx();
    } catch (err) { recog = null; toast('Распознавание речи недоступно'); speakMutedUntil = Infinity; cantSpeak(); }
  }
  function cantSpeak() {
    if (speakMutedUntil !== Infinity) { speakMutedUntil = Date.now() + HOUR; toast('Упражнения на речь выключены на час'); }
    stopListening();
    const c = cardById(study.card); if (!c) return;
    study.ex = buildEx(c, study.mode === 'practice'); study.phase = 'ask'; renderEx(true);
  }
  // Классический режим: самооценка, как в Anki.
  function renderCard() {
    const c = cardById(study.card); if (!c) return nextCard();
    studyTop();
    const active = c.type === 0 ? 0 : c.type === 2 ? 2 : 1;
    const now = Date.now();
    view.innerHTML = progressHtml(active) + `
      <section class="study">
        <div class="card" data-act="${study.shown ? '' : 'show'}">
          <div class="front">${esc(c.front)} ${speakBtn(c.front)}</div>
          ${S().exampleOnFront && c.ex && !study.shown ? `<div class="ex-line ex-front">${esc(c.ex)}</div>` : ''}
          ${study.shown ? `<hr><div class="back">${esc(c.back)}</div>
            ${c.ex ? `<div class="ex-line">${esc(c.ex)} ${speakBtn(c.ex, 'sm')}</div>` : ''}
            ${c.exRu ? `<div class="ex-ru">${esc(c.exRu)}</div>` : ''}` : `<p class="tap-hint">Вспомните перевод и нажмите «Показать ответ»</p>`}
        </div>
      </section>
      <div class="answer-bar">${study.shown
        ? [1, 2, 3, 4].map(r => `<button class="ans a${r}" data-act="ans" data-r="${r}"><small>${fmtNext(schedule(c, r, now), now)}</small>${LABELS[r]}</button>`).join('')
        : `<button class="btn primary big" data-act="show">Показать ответ</button>`}</div>`;
  }
  function renderStudyDone() {
    studyTop();
    const practice = study.mode === 'practice';
    const nl = practice ? null : nextLearnLater(study.deck);
    if (nl) {
      const ms = Math.max(1000, nl - Date.now() - S().learnAhead * MIN);
      study.timer = setTimeout(() => { if (location.hash === '#/study/' + study.deck) nextCard(); }, Math.min(ms, 2 ** 31 - 1));
    }
    const s = study.sess, td = dayStats(dayNum()) || {};
    const acc = s.n ? Math.round(s.ok / s.n * 100) : 0;
    const goal = S().dailyXp, xpToday = td.xp || 0;
    view.innerHTML = `
      <section class="overview">
        <p class="done big-emoji">${nl ? '⏳' : '🎉'}</p>
        <p class="done">${practice ? (s.n ? 'Ошибки отработаны!' : 'Ошибок для тренировки пока нет.') :
          nl ? `Слова на сейчас закончились. Изучаемые вернутся через ${Math.max(1, Math.ceil((nl - Date.now()) / MIN))} мин.` : 'На сегодня в этой колоде всё!'}</p>
        ${s.n ? `<div class="tiles3">
          <div class="tile"><b>+${s.xp}</b><span>XP</span></div>
          <div class="tile"><b>${acc}%</b><span>верно</span></div>
          <div class="tile"><b>${Math.max(1, Math.round((Date.now() - s.start) / MIN))}</b><span>мин</span></div></div>` : ''}
        <p class="muted">Цель дня: ${Math.min(xpToday, goal)} из ${goal} XP${xpToday >= goal ? ' ✓' : ''}</p>
        <div class="progress"><div style="width:${Math.min(100, xpToday / goal * 100)}%"></div></div>
        ${s.n >= 8 && !practice ? `<p class="muted">${accuracyTip(acc)}</p>` : ''}
        <button class="btn primary" data-go="#/">К колодам</button>
        ${!practice && mistakesOf(study.deck).length ? `<button class="btn ghost" data-go="#/practice/${study.deck}">Работа над ошибками</button>` : ''}
      </section>`;
  }
  function accuracyTip(acc) {
    if (acc >= 95) return 'Слишком легко: можно добавить больше новых слов в день.';
    if (acc < 75) return 'Много ошибок: завтра возьмите меньше новых слов и сделайте «Работу над ошибками».';
    return 'Хороший уровень сложности: учиться лучше всего, когда верно примерно 80–90% ответов.';
  }
  function showAnswer() {
    if (!study.card || study.shown) return;
    study.shown = true; renderCard();
  }
  // Записывает ответ: интервал, статистику, XP. Возвращает новое состояние карточки.
  function commit(c, r, prod) {
    const now = Date.now(), today = dayNum(now);
    const practice = study.mode === 'practice';
    study.undo.push({ card: { ...c }, day: today, dayBefore: JSON.stringify(dayStats(today) || null), sinceNew: study.sinceNew,
      queue: study.queue.slice(), sess: { ...study.sess } });
    if (study.undo.length > 30) study.undo.shift();
    let n = { ...c };
    if (!practice) {
      n = schedule(c, r, now);
      if (n.type === 2 && n.ivl >= 3) { n.ivl = fuzz(n.ivl); n.dueDay = today + n.ivl; }
      n.reps = (c.reps || 0) + 1;
      if (c.type === 0) n.intro = today;
    }
    n.mod = now; if (r === 1) n.lastWrong = now;
    db.cards[db.cards.indexOf(c)] = n;
    const d = dayStats(today, true);
    d.n++;
    if (!practice) {
      if (c.type === 2) { d.r++; d.rd[c.deck] = (d.rd[c.deck] || 0) + 1; }
      if (c.type === 0) d.nw++;
    }
    if (r === 1) { d.ag++; d.bad = (d.bad || 0) + 1; } else d.ok = (d.ok || 0) + 1;
    const xp = r === 1 ? 0 : prod ? 15 : 10;
    d.xp = (d.xp || 0) + xp;
    d.ms += Math.min(now - study.shownAt, 90e3);
    study.sess.n++; if (r > 1) study.sess.ok++; study.sess.xp += xp;
    if (practice && r === 1) study.queue.push(c.id);
    save();
    study.last = c.id;
    return practice ? null : n;
  }
  function answer(r) {
    const c = cardById(study.card); if (!c || !study.shown) return;
    commit(c, r, false); beep(r > 1); nextCard();
  }
  function restoreUndo(u) {
    const i = db.cards.findIndex(c => c.id === u.card.id);
    if (i >= 0) db.cards[i] = u.card; else db.cards.push(u.card);
    const dayBefore = JSON.parse(u.dayBefore);
    if (dayBefore) db.days[u.day] = dayBefore; else delete db.days[u.day];
    study.sinceNew = u.sinceNew; study.queue = u.queue; study.sess = u.sess;
    save();
  }
  function undo() {
    const u = study.undo.pop(); if (!u) return;
    stopListening(); restoreUndo(u);
    study.card = u.card.id; study.shownAt = Date.now();
    if (exerciseMode()) { study.ex = buildEx(cardById(study.card), study.mode === 'practice'); study.phase = 'ask'; renderEx(true); }
    else { study.shown = true; renderCard(); }
    toast('Ответ отменён');
  }

  /* ---------- звуки ---------- */
  let actx = null;
  function beep(ok) {
    if (!S().sounds) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime, notes = ok ? [660, 880] : [330, 220];
      notes.forEach((f, i) => {
        const o = actx.createOscillator(), g = actx.createGain(), t0 = t + i * 0.09;
        o.type = ok ? 'sine' : 'triangle'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.15, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
        o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + 0.2);
      });
    } catch (e) { /* без звука */ }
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
    let ok7 = 0, bad7 = 0;
    for (let k = 0; k < 7; k++) { const d = db.days[today - k]; if (d) { ok7 += d.ok || 0; bad7 += d.bad || 0; } }
    const acc7 = ok7 + bad7 >= 10 ? Math.round(ok7 / (ok7 + bad7) * 100) : null;
    view.innerHTML = `
      <section class="stats">
        <div class="tiles">
          <div class="tile"><b>${studied}</b><span>слов начато</span></div>
          <div class="tile"><b>${mature}</b><span>выучено прочно<br><small>интервал от 21 дня</small></span></div>
          <div class="tile"><b>${st.cur}</b><span>дней подряд${st.today ? ' 🔥' : ''}</span></div>
          <div class="tile"><b>${st.best}</b><span>лучшая серия</span></div>
        </div>
        <h3>Сегодня</h3>
        <p>Ответов: <b>${td.n}</b> · новых слов: <b>${td.nw}</b> · ошибок: <b>${td.ag}</b> · время: <b>${Math.round(td.ms / MIN)} мин</b> · <b>${td.xp || 0} XP</b></p>
        <h3>Точность за 7 дней</h3>
        ${acc7 === null ? '<p class="muted">Пока мало ответов.</p>' : `<p><b>${acc7}%</b> верных ответов. <span class="muted">${accuracyTip(acc7)}</span></p>`}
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
    const vOpts = [`<option value="">Автоматически${voices[0] ? ' (' + esc(voices[0].name) + ')' : ''}</option>`].concat(voices.map(v => `<option value="${esc(v.voiceURI)}"${v.voiceURI === s.voice ? ' selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`)).join('');
    view.innerHTML = `
      <section class="form settings">
        <h3>Учёба</h3>
        <label>Как отвечать<select id="sMode">
          <option value="practice"${s.answerMode !== 'classic' ? ' selected' : ''}>Упражнения с автопроверкой (рекомендуется)</option>
          <option value="classic"${s.answerMode === 'classic' ? ' selected' : ''}>Карточки с самооценкой, как в Anki</option></select></label>
        <label class="row">Упражнения с вводом текста<input type="checkbox" id="sTyping" ${s.typing ? 'checked' : ''}></label>
        <label class="row">Упражнения на произношение (микрофон)<input type="checkbox" id="sSpeaking" ${s.speaking ? 'checked' : ''} ${Recog ? '' : 'disabled'}></label>
        ${Recog ? '' : '<p class="muted">Этот браузер не умеет распознавать речь, упражнения с микрофоном пропускаются.</p>'}
        <label class="row">Звуки при ответе<input type="checkbox" id="sSounds" ${s.sounds ? 'checked' : ''}></label>
        <label class="row">Цель дня, XP<input type="number" min="10" max="2000" step="10" id="sXp" value="${s.dailyXp}"></label>
        <label class="row">Новых карточек в день<input type="number" min="0" max="200" id="sNew" value="${s.newPerDay}"></label>
        <p class="muted">По плану: первый месяц 8, дальше 10.</p>
        <label class="row">Повторений в день, максимум<input type="number" min="1" max="9999" id="sRev" value="${s.reviewsPerDay}"></label>
        <label class="row">Показывать пример на лицевой стороне<input type="checkbox" id="sExFront" ${s.exampleOnFront ? 'checked' : ''}></label>
        <h3>Озвучка</h3>
        <label class="row">Произносить слово автоматически<input type="checkbox" id="sAuto" ${s.autoplay ? 'checked' : ''}></label>
        <label class="row">Живое произношение слов<input type="checkbox" id="sLive" ${s.liveAudio ? 'checked' : ''}></label>
        <p class="muted">Слова читают носители языка: записи из Викисловаря. Запись скачивается один раз, когда есть интернет, потом работает без него. Фразы и слова без записи читает голос телефона.</p>
        <label>Голос телефона (для фраз)<select id="sVoice">${vOpts}</select></label>
        ${isIOS ? '<p class="muted">Чтобы голос звучал естественнее: Настройки iPhone → Универсальный доступ → Устная речь → Голоса → English → скачайте голос с пометкой «Улучшенный» (например, Ava или Evan). Потом перезапустите приложение и выберите этот голос здесь, если он появился в списке.</p>' : ''}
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
        <p class="muted small">«Запомни» · интервальное повторение по алгоритму SM-2 · ответ оценивается автоматически по упражнению · работает без интернета.<br>Записи произношения: Wikimedia Commons / Викисловарь, лицензия CC BY-SA.</p>
      </section>`;
    const num = (id, key, min) => $(id).addEventListener('change', e => { const v = parseInt(e.target.value, 10); if (!isNaN(v) && v >= min) { s[key] = v; save(); toast('Сохранено'); } });
    num('#sNew', 'newPerDay', 0); num('#sRev', 'reviewsPerDay', 1); num('#sXp', 'dailyXp', 10);
    $('#sMode').addEventListener('change', e => { s.answerMode = e.target.value; save(); toast('Сохранено'); });
    $('#sTyping').addEventListener('change', e => { s.typing = e.target.checked; save(); });
    $('#sSpeaking').addEventListener('change', e => { s.speaking = e.target.checked; save(); });
    $('#sSounds').addEventListener('change', e => { s.sounds = e.target.checked; save(); if (s.sounds) beep(true); });
    $('#sExFront').addEventListener('change', e => { s.exampleOnFront = e.target.checked; save(); });
    $('#sAuto').addEventListener('change', e => { s.autoplay = e.target.checked; save(); });
    $('#sLive').addEventListener('change', e => { s.liveAudio = e.target.checked; save(); if (s.liveAudio) prefetchToday(); });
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

  /* ---------- языковой конструктор ---------- */
  const G = window.GRAMMAR || { roles: {}, patterns: {}, rules: {}, lessons: [] };
  const gstate = () => { db.gram = db.gram || { lessons: {}, ph: {} }; db.gram.lessons = db.gram.lessons || {}; db.gram.ph = db.gram.ph || {}; return db.gram; };
  const lessonById = id => G.lessons.find(l => l.id === id);
  const allPhrases = () => G.lessons.flatMap(l => l.phrases.map(p => ({ ...p, lesson: l.id })));
  const phraseById = id => allPhrases().find(p => p.id === id);
  const roleLabel = r => (G.roles[r] || { label: r }).label;
  const gMistakes = () => allPhrases().filter(p => (gstate().ph[p.id] || {}).mistake);
  const phraseTokens = p => p.blocks.flatMap(b => b.text.split(/\s+/).map(w => ({ w, role: b.role })));
  const tileText = w => w === 'I' || /^I'/.test(w) ? w : w.toLowerCase();
  const sameWord = (a, b) => a.toLowerCase() === b.toLowerCase();

  function schemeHtml(scheme) {
    return `<div class="scheme">${scheme.map(([role, text]) => `<span class="sb r-${role}">${esc(text)}</span>`).join('<span class="arrow">→</span>')}</div>`;
  }
  function patternLine(pattern) {
    const p = G.patterns[pattern]; if (!p) return '';
    return `<p class="sub">Схема «${esc(p.title)}»: ${p.order.map(roleLabel).join(' → ')}</p>`;
  }
  function xrayHtml(x) {
    return `<div class="xray">${x.blocks.map(b => `
      <div class="xrow"><span class="xchip r-${b.role}"><small>${esc(roleLabel(b.role))}</small>${esc(b.text)}</span>
        <span class="xwhy">${esc(b.why || '')}${b.warn ? `<b class="xwarn">⚠ ${esc(b.warn)}</b>` : ''}</span></div>`).join('')}
      </div>${patternLine(x.pattern)}`;
  }

  // Разбор любой простой фразы уровня A1 по ролям. Для фраз из уроков берётся готовый ручной разбор.
  const PRON = { i: '1s', you: '2', he: '3s', she: '3s', it: '3s', we: 'p', they: 'p' };
  const OBJ = { me: 'I', him: 'he', her: 'she', us: 'we', them: 'they' };
  const DET = /^(my|your|his|her|its|our|their|the|a|an|this|that|these|those)$/i;
  const DO_AUX = { do: 'do', does: 'does', "don't": 'do', "doesn't": 'does', did: 'did', "didn't": 'did' };
  const MODAL = /^(can|can't|cannot|will|won't|should|must|could|would)$/i;
  const BE = { am: '1s', is: '3s', are: 'p', was: 'past', were: 'past', "isn't": '3s', "aren't": 'p', "wasn't": 'past', "weren't": 'past' };
  const VERBS = new Set('want like need have know live work go eat drink see love speak read write make take give get come play run sleep buy pay meet learn understand watch help think say tell call try ask feel leave put mean keep begin start show hear walk wait send remember forget cost open stop study cook'.split(' '));
  // Начальная форма из формы с -s (likes → like, goes → go, studies → study, has → have) и обратно.
  function stem(w) {
    w = w.toLowerCase();
    if (w === 'has') return 'have';
    if (/ies$/.test(w) && VERBS.has(w.slice(0, -3) + 'y')) return w.slice(0, -3) + 'y';
    if (/es$/.test(w) && VERBS.has(w.slice(0, -2))) return w.slice(0, -2);
    if (/[^s]s$/.test(w) && VERBS.has(w.slice(0, -1))) return w.slice(0, -1);
    return null;
  }
  function withS(w) {
    w = w.toLowerCase();
    if (w === 'have') return 'has';
    if (/(o|s|sh|ch|x|z)$/.test(w)) return w + 'es';
    if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ies';
    return w + 's';
  }
  const expected = { '1s': { be: 'am', aux: 'do' }, '2': { be: 'are', aux: 'do' }, p: { be: 'are', aux: 'do' }, '3s': { be: 'is', aux: 'does' } };
  function personOf(word) {
    const l = word.toLowerCase();
    if (PRON[l]) return PRON[l];
    if (OBJ[l]) return PRON[OBJ[l].toLowerCase()];
    return /[^s]s$/i.test(l) ? 'p' : '3s';
  }
  function parsePhrase(text) {
    const known = allPhrases().find(p => norm(p.en) === norm(text));
    if (known) return { blocks: known.blocks, pattern: known.pattern, manual: true };
    const raw = String(text).replace(/[.,!?]/g, ' ').trim().split(/\s+/).filter(Boolean);
    const t = [];
    for (const w of raw) {
      const m = /^(i|you|we|they|he|she|it)('m|'re|'s)$/i.exec(w);
      if (m) { t.push(m[1], { "'m": 'am', "'re": 'are', "'s": 'is' }[m[2].toLowerCase()]); continue; }
      t.push(w);
    }
    if (!t.length) return null;
    const L = t.map(w => w.toLowerCase());
    const isAux = w => w in DO_AUX || MODAL.test(w);
    const isBe = w => w in BE;
    const blocks = []; let i = 0, q = false, helper = null, neg = false;
    const takeNot = () => { if (L[i] === 'not') { neg = true; i++; return ' not'; } return ''; };
    if (isAux(L[0]) || isBe(L[0])) { q = true; helper = { role: isBe(L[0]) ? 'be' : 'aux', text: t[0], w: L[0] }; i = 1; }
    // Кто
    let who;
    if (PRON[L[i]] || OBJ[L[i]]) { who = t[i]; i++; }
    else if (DET.test(L[i] || '') && t[i + 1]) { who = t[i] + ' ' + t[i + 1]; i += 2; }
    else if (t[i]) { who = t[i]; i++; }
    const person = personOf(who ? who.split(' ').pop() : '');
    if (q) blocks.push(helper);
    if (who) blocks.push({ role: 'who', text: who });
    if (!q) {
      if (L[i] && isAux(L[i])) { helper = { role: 'aux', text: t[i], w: L[i] }; i++; helper.text += takeNot(); blocks.push(helper); }
      else if (L[i] && isBe(L[i])) { helper = { role: 'be', text: t[i], w: L[i] }; i++; helper.text += takeNot(); blocks.push(helper); }
      else if (L[i] === 'not') { blocks.push({ role: 'aux', text: 'not', warn: 'Одно not перед действием не ставят. Нужен помощник: don\'t или doesn\'t.' }); i++; neg = true; }
    } else helper.text += takeNot();
    if (/n't$/.test(helper ? helper.w : '')) neg = true;
    // Действие
    let verb = null;
    if (L[i] && (!helper || helper.role === 'aux' || /ing$/.test(L[i]) || VERBS.has(L[i]) || stem(L[i]))) {
      if (!helper || helper.role === 'aux' || /ing$/.test(L[i]) || VERBS.has(L[i]) || stem(L[i])) { verb = { role: 'verb', text: t[i], w: L[i] }; i++; blocks.push(verb); }
    }
    if (i < t.length) blocks.push({ role: 'details', text: t.slice(i).join(' ') });
    // Пояснения и проверка согласования
    const exp = expected[person] || expected['3s'];
    const three = person === '3s';
    for (const b of blocks) {
      if (b.role === 'who') {
        const l = b.text.toLowerCase();
        b.why = person === '1s' ? 'Я. С I: am, do / don\'t, действие без -s.'
          : three ? 'Один человек или предмет (как he / she / it): is, does / doesn\'t, действие с -s.'
          : 'Ты, вы, мы, они или несколько предметов: are, do / don\'t, действие без -s.';
        if (OBJ[l]) b.warn = `На месте «Кто» нужно ${OBJ[l]}, а не ${b.text}.`;
      } else if (b.role === 'aux') {
        if (b.text === 'not') continue;
        const base = DO_AUX[b.w];
        if (base === 'do' || base === 'does') {
          b.why = q ? `Вопрос: помощник выходит вперёд, перед «Кто».` : neg ? `Отрицание: помощник + not (${base === 'does' ? "doesn't = does not" : "don't = do not"}).` : 'В обычном утверждении помощник do / does обычно не нужен.';
          if (base !== exp.aux) b.warn = three ? 'Для he / she / it нужно does / doesn\'t.' : 'Для I / you / we / they нужно do / don\'t.';
          if (!q && !neg) b.warn = (b.warn ? b.warn + ' ' : '') + 'В утверждении его обычно убирают: I want, she works.';
        } else if (base === 'did') b.why = 'did — помощник прошлого времени, одинаковый для всех. Действие после него без -s и без -ed.';
        else b.why = `${b.text} — особый помощник (может, будет, должен). После него действие в начальной форме.`;
      } else if (b.role === 'be') {
        b.why = 'Действия нет, поэтому стоит am / is / are (быть).' + (q ? ' В вопросе выходит вперёд.' : '') + (neg ? ' not стоит сразу после него.' : '');
        if (BE[b.w] !== 'past' && b.w.replace("n't", '') !== exp.be) b.warn = `С «${who}» нужно ${exp.be}.`;
      } else if (b.role === 'verb') {
        const helperIsDo = helper && helper.role === 'aux';
        if (helper && helper.role === 'be' && !/ing$/.test(b.w)) b.warn = 'am / is / are перед действием не ставят: I want, а не I am want.';
        if (helperIsDo) {
          b.why = 'После помощника действие в начальной форме, без -s.';
          if (stem(b.w)) b.warn = `Уберите -s: ${stem(b.w)}.`;
        } else if (/ing$/.test(b.w)) b.why = 'Действие с -ing: происходит прямо сейчас.';
        else if (three) {
          b.why = 'Действие сразу после «Кто». С he / she / it добавляется -s.';
          if (!/s$/.test(b.w)) b.warn = `Добавьте -s: ${withS(b.w)}.`;
        } else {
          b.why = 'Действие сразу после «Кто», без -s.';
          if (stem(b.w)) b.warn = `С «${who}» -s не нужно: ${stem(b.w)}.`;
        }
      } else if (b.role === 'details') b.why = 'Детали: что, где, когда. Стоят в конце.';
    }
    const pattern = helper && helper.role === 'be' ? (q ? 'be_q' : neg ? 'be_neg' : 'be') : q ? 'question' : neg ? 'negative' : 'statement';
    return { blocks, pattern, manual: false };
  }
  function openXray(text) {
    const x = parsePhrase(text);
    const dlg = $('#dlg');
    dlg.innerHTML = `<div class="form xray-dlg"><h2>Рентген фразы</h2>
      <p class="xr-sent">${esc(text)} ${speakBtn(text, 'sm')}</p>
      ${x ? xrayHtml(x) : '<p class="muted">Не удалось разобрать фразу.</p>'}
      ${x && !x.manual ? '<p class="muted small">Разобрано автоматически по простым правилам уровня A1. Сложные фразы могут разобраться неточно.</p>' : ''}
      <form method="dialog"><button class="btn primary">Закрыть</button></form></div>`;
    dlg.onclose = null; dlg.showModal();
  }

  function viewGrammar() {
    setTop('Конструктор фраз');
    const st = gstate(), mist = gMistakes().length;
    view.innerHTML = `
      <section class="grammar">
        <p class="muted">Собирайте английские фразы из блоков. Правила объясняются по-простому, без терминов.</p>
        <div class="legend-roles">${Object.keys(G.roles).map(r => `<span class="sb r-${r}">${esc(roleLabel(r))}</span>`).join('')}</div>
        ${G.lessons.map(l => {
          const clean = l.phrases.filter(p => (st.ph[p.id] || {}).ok > 0).length;
          return `<div class="lesson-card"><div class="lc-head"><span class="badge">${esc(l.level)}</span><b>${esc(l.title)}</b></div>
            <p class="muted">${esc(l.subtitle || '')}</p>
            <div class="progress thin"><div style="width:${clean / l.phrases.length * 100}%"></div></div>
            <p class="muted small">Без ошибок собрано: ${clean} из ${l.phrases.length}</p>
            <div class="row-btns"><button class="btn ghost" data-go="#/glesson/${l.id}">Теория${(st.lessons[l.id] || {}).theory ? ' ✓' : ''}</button>
              <button class="btn primary" data-go="#/gtrain/${l.id}">Тренировка</button></div></div>`;
        }).join('')}
        ${mist ? `<button class="btn ghost" data-go="#/gtrain/mistakes">Работа над ошибками (${mist})</button>` : ''}
        <h3>Рентген фразы</h3>
        <p class="muted">Напишите простую фразу по-английски, и приложение разложит её на блоки.</p>
        <div class="xr-input"><input id="xrIn" lang="en" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="She doesn't like coffee.">
          <button class="btn primary" data-act="xrayInput">Разобрать</button></div>
      </section>`;
    const inp = $('#xrIn');
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); actions.xrayInput(); } });
  }

  const glesson = { id: null, i: 0 };
  function viewGLesson(id) {
    const l = lessonById(id); if (!l) return go('#/grammar');
    if (glesson.id !== id) { glesson.id = id; glesson.i = 0; }
    setTop(l.title, { back: '#/grammar', tabs: false });
    const n = l.theory.length, i = Math.min(glesson.i, n);
    if (i === n) {
      gstate().lessons[id] = { ...(gstate().lessons[id] || {}), theory: true }; save();
      view.innerHTML = `<section class="theory">
        <h2>Слова урока</h2><p class="muted">Нажмите на слово, чтобы услышать.</p>
        <div class="chips">${l.words.map(([en, ru]) => `<button class="chip" data-act="speak" data-text="${esc(en)}"><b>${esc(en)}</b> ${esc(ru)}</button>`).join('')}</div>
        <div class="answer-bar two"><button class="btn ghost" data-act="gPrev">Назад</button><button class="btn primary big" data-go="#/gtrain/${id}">Начать тренировку</button></div>
      </section>`;
      return;
    }
    const t = l.theory[i];
    view.innerHTML = `<section class="theory">
      <div class="dots">${l.theory.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}<i class="${i === n ? 'on' : ''}"></i></div>
      <div class="card tcard"><h2>${esc(t.title)}</h2>${schemeHtml(t.scheme)}<p>${esc(t.text)}</p>
        <div class="tex">${t.examples.map(([en, ru]) => `<button class="tex-row" data-act="xray" data-text="${esc(en)}"><b>${esc(en)}</b><span>${esc(ru)}</span><em>разбор ›</em></button>`).join('')}</div>
      </div>
      <div class="answer-bar two">${i ? '<button class="btn ghost" data-act="gPrev">Назад</button>' : ''}<button class="btn primary big" data-act="gNext">Дальше</button></div>
    </section>`;
  }

  const gt = { lesson: null, queue: [], cur: null, sess: null, phase: 'ask' };
  function viewGTrain(id) {
    const ids = id === 'mistakes' ? gMistakes().map(p => p.id) : (lessonById(id) || { phrases: [] }).phrases.map(p => p.id);
    if (!ids.length) return go('#/grammar');
    gt.lesson = id; gt.queue = ids.slice(); gt.sess = newSess(); gt.cur = null;
    nextPhrase();
  }
  function nextPhrase() {
    const id = gt.queue.shift();
    if (!id) { gt.cur = null; return renderGDone(); }
    const p = phraseById(id);
    const answer = phraseTokens(p).map(t => ({ ...t, w: tileText(t.w) }));
    const pool = shuffle([...answer.map(a => ({ w: a.w })), ...(p.traps || []).map(t => ({ w: tileText(t.w), rule: t.rule }))]);
    gt.cur = { p, answer, pool, picked: [], mistakes: 0, hint: null, wrongK: null, start: Date.now() };
    gt.phase = 'ask'; renderGTrain();
  }
  function renderGTrain() {
    const c = gt.cur, p = c.p, fb = gt.phase === 'feedback';
    const done = gt.sess.n, rem = gt.queue.length + (fb ? 0 : 1);
    setTop(gt.lesson === 'mistakes' ? 'Ошибки в фразах' : 'Тренировка', { back: '#/grammar', tabs: false });
    const used = new Set(c.picked);
    view.innerHTML = `<div class="prog-row"><div class="prog"><div style="width:${Math.round(done / (done + rem) * 100)}%"></div></div><span class="xp">${gt.sess.xp} XP</span></div>
      <section class="ex ${fb ? 'with-sheet' : ''}">
        <h2 class="ex-title">Соберите фразу</h2>
        <div class="prompt ru">${esc(p.ru)}</div>
        <div class="tiles-answer built">${c.picked.map(k => {
          const role = c.answer[c.picked.indexOf(k)].role;
          return `<span class="tile r-${role} on">${esc(c.pool[k].w)}</span>`;
        }).join('') || '<span class="muted">Нажимайте на слова по порядку</span>'}</div>
        ${c.hint && !fb ? `<div class="g-hint"><b>${esc(c.hint.title)}</b> ${esc(c.hint.text)}</div>` : ''}
        ${fb ? '' : `<div class="tiles-pool">${c.pool.map((t, k) => `<button class="tile ${used.has(k) ? 'used' : ''} ${c.wrongK === k ? 'bad shake' : ''}" data-act="gTile" data-k="${k}" ${used.has(k) ? 'disabled' : ''}>${esc(t.w)}</button>`).join('')}</div>`}
      </section>
      <div class="answer-bar ${fb ? 'fb' : 'two'}">${fb ? `<div class="sheet ${c.mistakes ? 'bad' : 'good'}">
          <div class="fb-head">${c.mistakes ? `Собрано, ошибок: ${c.mistakes}` : pickOne(['Верно!', 'Отлично!', 'Чисто!'])}</div>
          <div class="fb-ans"><b>${esc(p.en)}</b> ${speakBtn(p.en, 'sm')}</div>
          ${xrayHtml({ blocks: p.blocks, pattern: p.pattern })}
          ${c.mistakes ? '<small class="fb-next">Эта фраза вернётся в конце тренировки и попадёт в «Работу над ошибками».</small>' : ''}
          <button class="btn big ${c.mistakes ? 'badb' : 'okb'}" data-act="gCont">Продолжить</button></div>`
        : `<button class="btn ghost wide" data-act="gHelp">Подсказать слово</button>`}</div>`;
  }
  function ruleHint(tile, exp, p) {
    if (tile.rule && G.rules[tile.rule]) return G.rules[tile.rule];
    const order = (G.patterns[p.pattern] || { order: [] }).order.map(roleLabel).join(' → ');
    return { title: 'Порядок слов', text: `Сейчас нужен блок «${roleLabel(exp.role)}». Схема: ${order}.` };
  }
  function gTap(k) {
    const c = gt.cur; if (!c || gt.phase !== 'ask') return;
    const exp = c.answer[c.picked.length], tile = c.pool[k];
    if (sameWord(tile.w, exp.w)) {
      c.picked.push(k); c.hint = null; c.wrongK = null;
      if (c.picked.length === c.answer.length) return finishPhrase();
      renderGTrain();
    } else {
      c.mistakes++; c.wrongK = k; c.hint = ruleHint(tile, exp, c.p);
      beep(false); renderGTrain();
    }
  }
  function gHelp() {
    const c = gt.cur; if (!c || gt.phase !== 'ask') return;
    const exp = c.answer[c.picked.length];
    const k = c.pool.findIndex((t, idx) => !c.picked.includes(idx) && sameWord(t.w, exp.w));
    c.mistakes++; c.hint = { title: 'Подсказка', text: `Следующий блок — «${roleLabel(exp.role)}»: ${exp.w}.` };
    if (k >= 0) { c.picked.push(k); c.wrongK = null; if (c.picked.length === c.answer.length) return finishPhrase(); }
    renderGTrain();
  }
  function finishPhrase() {
    const c = gt.cur, now = Date.now(), today = dayNum(now);
    const ph = gstate().ph[c.p.id] = gstate().ph[c.p.id] || { ok: 0, bad: 0 };
    const clean = c.mistakes === 0;
    if (clean) { ph.ok++; ph.mistake = false; } else { ph.bad++; ph.mistake = true; ph.lastWrong = now; gt.queue.push(c.p.id); }
    const xp = clean ? 15 : 5;
    const d = dayStats(today, true);
    d.n++; d.xp = (d.xp || 0) + xp; d.gram = (d.gram || 0) + 1;
    if (clean) d.ok = (d.ok || 0) + 1; else d.bad = (d.bad || 0) + 1;
    d.ms += Math.min(now - c.start, 90e3);
    gt.sess.n++; if (clean) gt.sess.ok++; gt.sess.xp += xp;
    save();
    gt.phase = 'feedback'; beep(clean); renderGTrain();
    speak(c.p.en);
  }
  function renderGDone() {
    setTop('Тренировка', { back: '#/grammar', tabs: false });
    const s = gt.sess, acc = s.n ? Math.round(s.ok / s.n * 100) : 0, td = dayStats(dayNum()) || {};
    const goal = S().dailyXp, xpToday = td.xp || 0, mist = gMistakes().length;
    view.innerHTML = `<section class="overview">
      <p class="done big-emoji">🧩</p><p class="done">Тренировка закончена!</p>
      <div class="tiles3"><div class="tile"><b>+${s.xp}</b><span>XP</span></div><div class="tile"><b>${acc}%</b><span>с первого раза</span></div>
        <div class="tile"><b>${Math.max(1, Math.round((Date.now() - s.start) / MIN))}</b><span>мин</span></div></div>
      <p class="muted">Цель дня: ${Math.min(xpToday, goal)} из ${goal} XP${xpToday >= goal ? ' ✓' : ''}</p>
      <div class="progress"><div style="width:${Math.min(100, xpToday / goal * 100)}%"></div></div>
      <button class="btn primary" data-go="#/grammar">К урокам</button>
      ${mist ? `<button class="btn ghost" data-go="#/gtrain/mistakes">Работа над ошибками (${mist})</button>` : ''}
    </section>`;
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
    speakSlow(el) { speak(el.dataset.text, true); },
    introDone() { if (study.ex) { study.phase = 'ask'; study.ex.start = Date.now(); renderEx(true); } },
    pick(el) { pickOption(+el.dataset.i); },
    check: checkTyped,
    checkTiles,
    dunno() { if (study.ex && study.phase === 'ask') { study.ex.choice = -1; finish('wrong'); } },
    hint() {
      const ex = study.ex; if (!ex || study.phase !== 'ask') return;
      ex.typed = ($('#ans') || {}).value || ex.typed;
      ex.hint = Math.min(String(ex.answer).length, ex.hint + 1); renderEx();
    },
    tile(el) { const ex = study.ex; if (ex && study.phase === 'ask') { ex.picked.push(+el.dataset.k); renderEx(); } },
    untile(el) { const ex = study.ex; if (ex && study.phase === 'ask') { ex.picked.splice(+el.dataset.j, 1); renderEx(); } },
    mic,
    cantSpeak,
    override,
    cont() { nextCard(); },
    editCur() {
      openEditor(study.card, v => {
        if (v === 'delete' || v === 'reset') return nextCard();
        if (study.ex) { const c = cardById(study.card); study.ex = buildEx(c, study.mode === 'practice'); study.phase = 'ask'; renderEx(); }
        else renderCard();
      });
    },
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
    xray(el) { openXray(el.dataset.text); },
    xrayInput() { const v = (($('#xrIn') || {}).value || '').trim(); if (v) openXray(v); else toast('Напишите фразу по-английски'); },
    gNext() { glesson.i++; render(); },
    gPrev() { glesson.i = Math.max(0, glesson.i - 1); render(); },
    gTile(el) { gTap(+el.dataset.k); },
    gHelp,
    gCont() { nextPhrase(); },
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
    if (!/^#\/(study|practice)\//.test(location.hash) || $('#dlg').open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); return; }
    if (!study.card) return;
    const ex = study.ex;
    if (ex) {
      const enter = e.key === 'Enter' || e.key === ' ';
      if (study.phase === 'intro' && enter) { e.preventDefault(); actions.introDone(); }
      else if (study.phase === 'feedback' && enter) { e.preventDefault(); nextCard(); }
      else if (study.phase === 'ask' && ex.options && '1234'.includes(e.key) && e.key) pickOption(+e.key - 1);
      else if (study.phase === 'ask' && ex.type === 'tiles' && e.key === 'Enter') checkTiles();
      else if (study.phase === 'ask' && ex.type === 'tiles' && e.key === 'Backspace' && ex.picked.length) { ex.picked.pop(); renderEx(); }
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); study.shown ? answer(3) : showAnswer(); }
    else if (study.shown && '1234'.includes(e.key)) answer(+e.key);
    else if (e.key === 'r' || e.key === 'к') speak(cardById(study.card).front);
  });

  /* ---------- маршруты ---------- */
  function render() {
    clearTimeout(study.timer);
    const [, page = '', arg] = (location.hash || '#/').split('/');
    const tab = /^(glesson|gtrain)$/.test(page) ? 'grammar' : (page || 'decks');
    document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
    stopListening();
    if (page !== 'study' && page !== 'practice' && 'speechSynthesis' in window) speechSynthesis.cancel();
    window.scrollTo(0, 0);
    switch (page) {
      case 'deck': return viewDeck(arg);
      case 'study': return viewStudy(arg);
      case 'practice': return viewStudy(arg, true);
      case 'add': return viewAdd(arg);
      case 'browse': return viewBrowse(arg);
      case 'stats': return viewStats();
      case 'settings': return viewSettings();
      case 'grammar': return viewGrammar();
      case 'glesson': return viewGLesson(arg);
      case 'gtrain': return viewGTrain(arg);
      default: return viewDecks();
    }
  }
  // При переходе по ссылке браузер шлёт и popstate, и hashchange: рисуем один раз.
  let navSeen = { hash: null, t: 0 };
  const onNav = () => {
    if (navSeen.hash === location.hash && Date.now() - navSeen.t < 300) return;
    navSeen = { hash: location.hash, t: Date.now() }; render();
  };
  window.addEventListener('hashchange', onNav);
  window.addEventListener('popstate', onNav);
  // Новый день или возврат в приложение: обновить счётчики.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !/^#\/(study|practice)\//.test(location.hash) && !$('#dlg').open) render();
  });
  // Если данные изменились в другой вкладке.
  window.addEventListener('storage', e => { if (e.key === STORE_KEY) { load(); render(); } });

  load();
  render();
  setTimeout(prefetchToday, 1500);
  window.addEventListener('online', () => prefetchToday());
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  // для проверки из консоли
  window.__zapomni = { lookupAudioPath, prepareAudio, audioReady, get db() { return db; }, get study() { return study; }, schedule, dayNum, deckCounts, findCloze, judgeText, speechMatch, distractors, parsePhrase, get gt() { return gt; } };
})();
