/* Fiches du jour: a static app, no build step. Pure logic is in core.js.
   data/vocab.json      lesson deck            data/days/*.json   one reading per day
   data/syllabus.json   B1/B2 grammar list     data/grammar.json, gloss.json, days/index.json: generated */
import { dayNumber, grade, fromKnown, plan, sitting, check, diff, fold, sentences, tokens, plain, merge, AGAIN, GOOD, EASY, MASTERED } from './core.js';

/* ---------- helpers ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { toast("Couldn't save: this device's storage is full or blocked."); } };
const MS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MO = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const WD = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const parts = d => [+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)];
const weekday = d => WD[new Date(Date.UTC(...parts(d))).getUTCDay()];
const lab = d => { const [, m, day] = parts(d); return day + ' ' + MS[m]; };
const longDate = d => { const [, m, day] = parts(d); return `${cap(weekday(d))} ${day} ${MO[m]}`; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ICON = {
  speak: svg('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>'),
  stop: svg('<rect x="6" y="6" width="12" height="12" rx="1"/>'),
  check: svg('<path d="m5 12 5 5 9-10"/>')
};
const TOPIC = { football: 'Football', ia: 'IA', delf: 'DELF' };
const topicLabel = d => [d.topic === 'delf' && d.theme ? SYL.delf.find(t => t[0] === d.theme)?.[1] || 'DELF' : TOPIC[d.topic], d.level].filter(Boolean).join(' · ');

/** The right answer with the words you missed marked; plain if nothing matched. */
const diffHTML = (given, answer) => { const d = diff(given, answer); return d.some(x => x.ok) ? d.map(x => x.ok ? esc(x.w) : `<mark>${esc(x.w)}</mark>`).join(' ') : esc(answer); };

const cache = {};
const getJSON = url => cache[url] ??= fetch(url, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json(); }).catch(e => { delete cache[url]; throw e; });
const getDay = d => getJSON(`data/days/${d}.json`);

let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600); }

/* ---------- saved state ---------- */
const today = () => dayNumber();
let srs = load('fdj-srs', {});
let mine = load('fdj-mine', []);           // [{fr, en, note, ctx, w, at}], newest first
let gone = load('fdj-gone', {});           // deleted own words, so a merge doesn't bring them back
let read = load('fdj-read', []);           // dates whose reading is finished
let drilled = load('fdj-drilled', []);     // dates whose grammar drills are finished
const prefs = { perDay: 10, dir: 'auto', ...load('fdj-prefs', {}) };
const persist = () => { save('fdj-srs', srs); save('fdj-mine', mine); save('fdj-gone', gone); save('fdj-read', read); save('fdj-drilled', drilled); };

let DAYS = [], VOCAB, SYL, GRAMMAR = [], GLOSS = {};
let cur = null, view = 'jour', active = null, renderId = 0;

const isMine = fr => mine.some(c => c.fr === fr);
const inDeck = fr => isMine(fr) || lessonKeys.has(fr);
let lessonCards = [], lessonKeys = new Set(), drillCards = [];
const mineCards = () => mine.map(c => ({ key: c.fr, ...c, mine: true }));
/** New words are introduced in this order: your own, then the latest lessons. */
const allCards = () => [...mineCards().filter(c => !lessonKeys.has(c.fr)), ...lessonCards, ...drillCards];
const todayPlan = () => plan(allCards(), srs, today(), prefs.perDay);

function addWord({ fr, en, note = '', ctx = '', w = '' }) {
  fr = fr.trim(); en = en.trim();
  if (!fr || !en) return false;
  if (inDeck(fr)) { toast('Already in your cards'); return false; }
  mine.unshift({ fr, en, note, ctx, w, at: Date.now() });
  persist(); toast(`« ${fr} » added to your cards`); return true;
}
function removeWord(fr) { mine = mine.filter(c => c.fr !== fr); gone[fr] = Date.now(); if (!lessonKeys.has(fr)) delete srs[fr]; persist(); }

/* ---------- speech ---------- */
const canSpeak = 'speechSynthesis' in window;
let speaking = 0;
const hush = () => { speaking++; if (canSpeak) speechSynthesis.cancel(); };
function utter(text, onend) {
  const u = new SpeechSynthesisUtterance(text.replace(/\s*\/\s*/g, ', '));
  const vs = speechSynthesis.getVoices();
  u.lang = 'fr-FR'; u.rate = .9;
  const v = vs.find(v => /^fr(-|_)FR/i.test(v.lang)) || vs.find(v => /^fr/i.test(v.lang));
  if (v) u.voice = v;
  if (onend) u.onend = u.onerror = onend;
  speechSynthesis.speak(u);
}
const speak = text => { if (canSpeak) { hush(); utter(text); } };
if (canSpeak) speechSynthesis.getVoices();

/* ---------- practice session ---------- */
/** cards: vocabulary {key, fr, en, note, ctx, w} or drills {key, q, a, cue, title, note}.
    Missed cards come back later in the same sitting. */
function mountSession(root, cards, { onDone, doneHTML = () => '' } = {}) {
  let queue = cards.slice(), total = cards.length, right = 0, missed = new Set(), shown = false, undo = null, c, mode;
  const next = () => {
    shown = false; hush();
    if (!queue.length) return finish();
    c = queue[0];
    const st = srs[c.key];
    mode = c.q ? 'cloze' : prefs.dir !== 'auto' ? prefs.dir : st && st.s >= 2 ? 'en' : 'fr';
    draw();
  };
  const blank = () => c.ctx && c.w && c.ctx.includes(c.w) ? c.ctx.replace(c.w, '_____') : '';
  function draw() {
    const front = mode === 'cloze'
      ? `<p class="txt sm" lang="fr">${esc(c.q).replace('___', '<span class="gap">     </span>')}</p><p class="cue">${esc(c.cue)}</p>`
      : mode === 'fr'
        ? `<p class="txt${c.fr.length > 55 ? ' sm' : ''}" lang="fr">${esc(c.fr)}</p>${c.ctx ? `<p class="ctx" lang="fr">${esc(c.ctx)}</p>` : ''}`
        : `<p class="txt${c.en.length > 55 ? ' sm' : ''}" lang="en">${esc(c.en)}</p>${blank() ? `<p class="ctx" lang="fr">${esc(blank())}</p>` : ''}`;
    const what = { cloze: 'Complète la phrase', fr: 'Comprendre', en: 'Dire en français' }[mode];
    root.innerHTML = `
      <div class="sbar"><div class="bar"><i style="width:${(total - queue.length) / total * 100}%"></i></div><span>${queue.length}</span>${undo ? '<button class="link" data-a="undo">Undo</button>' : ''}</div>
      <div class="card" tabindex="-1">
        <div class="ftab"><span class="lang">${what}</span><span>${srs[c.key] ? '' : 'nouveau'}</span></div>
        <div class="mid">${front}<div class="back" hidden></div></div>
        ${canSpeak ? `<button class="say" data-a="say" aria-label="Hear the French" ${mode === 'fr' ? '' : 'hidden'}>${ICON.speak}</button>` : ''}
      </div>
      <div class="act">${mode === 'fr' ? '' : '<input class="type" lang="fr" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="Your answer in French" placeholder="Write it, or just say it">'}
        <button class="main" data-a="show">Voir la réponse</button></div>`;
    if (mode !== 'fr' && matchMedia('(hover:hover)').matches) root.querySelector('.type').focus({ preventScroll: true });
  }
  function show() {
    if (shown) return;
    shown = true;
    const input = root.querySelector('.type'), given = input?.value.trim() || '', answer = c.q ? c.a : c.fr;
    const res = given ? check(given, answer) : null;
    const typed = !given ? '' : res === 'exact' ? `<p class="fb ok">${ICON.check} Exact</p>`
      : res === 'accents' ? `<p class="fb near">Check the accents: you wrote <span lang="fr">${esc(given)}</span></p>`
        : `<p class="fb no">You wrote <span lang="fr">${esc(given)}</span></p>`;
    const marked = res === 'no' ? diffHTML(given, answer) : esc(answer);
    const back = root.querySelector('.back');
    back.innerHTML = mode === 'fr' ? `<p class="ansT" lang="en">${esc(c.en)}</p>`
      : `<p class="ansT" lang="fr">${marked}</p>${typed}`;
    if (c.q) back.innerHTML += `<p class="note"><b>${esc(c.title)}</b>${esc(c.note)}</p>`;
    else if (c.note) back.innerHTML += `<p class="note">${esc(c.note)}</p>`;
    back.hidden = false;
    if (c.q) { const gap = root.querySelector('.gap'); gap.textContent = c.a.split(' / ')[0]; gap.classList.add('full'); }
    root.querySelector('.say')?.removeAttribute('hidden');
    const suggest = res === 'no' ? AGAIN : GOOD, t = today(), st = srs[c.key];
    const when = g => { if (st?.l === t || missed.has(c.key)) return ''; const n = grade(st, g, t).due - t; return n === 1 ? 'demain' : n < 60 ? n + ' j' : Math.round(n / 30) + ' mois'; };
    root.querySelector('.act').innerHTML = `<div class="grades">${[[AGAIN, 'À revoir'], [GOOD, 'Bien'], [EASY, 'Facile']].map(([g, l]) => `<button data-g="${g}" class="${g === suggest ? 'sug' : ''}">${l}<small>${g === AGAIN ? 'bientôt' : when(g)}</small></button>`).join('')}</div>`;
    root.querySelector('.sug').focus({ preventScroll: true });
    if (mode !== 'fr') speak(full());
  }
  const full = () => c.q ? c.q.replace('___', c.a.split(' / ')[0]) : c.fr;
  function rate(g) {
    if (!shown) return;
    const t = today(), prev = srs[c.key];
    undo = { queue: queue.slice(), prev, key: c.key, right, missed: new Set(missed), total };
    // Only the first answer of the day counts; repeats within a sitting are just practice.
    if (prev?.l !== t) srs[c.key] = grade(prev, g, t);
    queue.shift();
    if (g === AGAIN) { missed.add(c.key); queue.splice(Math.min(4, queue.length), 0, c); } else if (!missed.has(c.key)) right++;
    persist(); next();
  }
  function goBack() {
    if (!undo) return;
    ({ queue, right, missed, total } = undo);
    if (undo.prev) srs[undo.key] = undo.prev; else delete srs[undo.key];
    undo = null; persist(); next();
  }
  function finish() {
    c = null; onDone?.();
    root.innerHTML = `<div class="done"><p class="big">${ICON.check} C'est fait</p><p class="sub">${right} of ${total} right first time.${missed.size ? ` The ${missed.size === 1 ? 'other one comes' : `other ${missed.size} come`} back tomorrow.` : ''}</p>${doneHTML()}</div>`;
  }
  root.onclick = e => {
    const b = e.target.closest('button');
    if (!b) { if (c && !shown && mode === 'fr' && e.target.closest('.card')) show(); return; }
    if (b.dataset.g) rate(+b.dataset.g);
    else if (b.dataset.a === 'show') show();
    else if (b.dataset.a === 'say') speak(full());
    else if (b.dataset.a === 'undo') goBack();
  };
  root.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('.type')) { e.preventDefault(); e.stopPropagation(); show(); } };
  active = {
    key(e) {
      if (!c) return;
      if (!shown && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); show(); }
      else if (shown && '123'.includes(e.key)) rate([AGAIN, GOOD, EASY][e.key - 1]);
      else if (shown && e.key === ' ') { e.preventDefault(); rate(+root.querySelector('.sug').dataset.g); }
      else if (e.key === 's' && (shown || mode === 'fr')) speak(full());
      else if (e.key === 'z') goBack();
    }
  };
  next();
}

/* ---------- word popover ---------- */
const pop = $('pop'); let popFor = null, popWord = null;
function closePop() { pop.hidden = true; popFor?.classList.remove('open'); popFor = popWord = null; }
const wordNote = v => [v[1], v[3]].filter(Boolean).join(' · ');
const clean = d => d.replace(/ \/ \S+$/, '');   // "inquiétant / inquiétante" -> "inquiétant"
function openPop(el, vocab, gloss) {
  if (popFor === el) return closePop();
  closePop(); popFor = el; el.classList.add('open');
  const w = el.textContent, ctx = el.closest('.sen')?.textContent.trim() || '', d = el.dataset.k && vocab[el.dataset.k];
  const g = gloss[w.toLowerCase()] || GLOSS[w.toLowerCase()];
  popWord = d ? { fr: clean(d[0]), en: d[2], note: wordNote(d), ctx, w }
    : g ? { fr: g[0], en: g[1], ctx, w } : { fr: w, en: '', ctx, w };
  drawPop(d, !d && !g);
}
function drawPop(d, form) {
  const p = popWord, look = `https://www.wordreference.com/fren/${encodeURIComponent(p.fr)}`;
  const state = lessonKeys.has(p.fr) ? '<span class="in">✓ In your lesson cards</span>' : isMine(p.fr) ? '<span class="in">✓ In your cards</span> <button class="link" data-p="del">Remove</button>' : '';
  pop.innerHTML = form ? `
      <form><label>French<input name="fr" lang="fr" value="${esc(p.fr)}" autocomplete="off" autocapitalize="off"></label>
      <label>English<input name="en" value="${esc(p.en)}" autocomplete="off" placeholder="What does it mean here?"></label>
      <div class="pa"><button class="add">Add to my cards</button><a href="${look}" target="_blank" rel="noopener">Look it up ↗</a></div></form>`
    : `<b lang="fr">${esc(d ? d[0] : p.fr)}</b>${d?.[1] ? `<i>${esc(d[1])}</i>` : ''}<p>${esc(p.en)}</p>${d?.[3] ? `<small>${esc(d[3])}</small>` : ''}
      <div class="pa">${state || '<button class="add" data-p="add">+ Add to my cards</button><button class="link" data-p="edit">Edit first</button>'}</div>`;
  pop.hidden = false; placePop();
}
function placePop() {
  if (!popFor) return;
  if (!popFor.isConnected) return closePop();
  const r = popFor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight, vw = document.documentElement.clientWidth;
  const y = r.bottom + 8 + ph > innerHeight - 8 && r.top - ph - 8 > 8 ? r.top - ph - 8 : r.bottom + 8;
  pop.style.left = Math.max(12, Math.min(r.left + r.width / 2 - pw / 2, vw - pw - 12)) + 'px'; pop.style.top = y + 'px';
}
const afterAdd = () => { closePop(); document.dispatchEvent(new Event('deck')); };
pop.addEventListener('click', e => {
  const a = e.target.closest('[data-p]')?.dataset.p;
  if (a === 'add') { addWord(popWord); afterAdd(); }
  else if (a === 'edit') { drawPop(null, true); pop.querySelector('[name=en]').focus(); }
  else if (a === 'del') { removeWord(popWord.fr); toast('Removed'); afterAdd(); }
});
pop.addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target);
  if (!f.get('en').trim()) return pop.querySelector('[name=en]').focus();
  addWord({ ...popWord, fr: f.get('fr'), en: f.get('en') }); afterAdd();
});
document.addEventListener('click', e => { if (popFor && !e.target.closest('#pop') && !e.target.closest('.v,.w') && e.target.isConnected) closePop(); });
addEventListener('scroll', placePop, { passive: true });
addEventListener('resize', placePop);

/* ---------- views ---------- */
const V = $('view');
const markupQuote = q => esc(q).replace(/==(.+?)==/g, '<mark>$1</mark>');
const older = v => cur === DAYS[0].date ? '' : `<p class="banner">An earlier day. <a href="#/${DAYS[0].date}/${v}">Go to the latest →</a></p>`;

async function viewJour() {
  const d = DAYS.find(x => x.date === cur), p = todayPlan(), notes = GRAMMAR.filter(g => g.date === cur);
  const nDrills = notes.reduce((n, g) => n + g.drills.length, 0), nRev = p.due.length, nNew = p.fresh.length;
  const step = (ok, n, title, sub, href, label) => `<a class="step${ok ? ' ok' : ''}" href="${href}"><span class="num">${ok ? ICON.check : n}</span><span><b>${title}</b><em>${sub}</em></span><span class="go">${label}</span></a>`;
  const vocabKeys = allCards().filter(c => !c.q), learnt = vocabKeys.filter(c => srs[c.key]?.s >= MASTERED).length, going = vocabKeys.filter(c => srs[c.key]).length - learnt;
  const left = nRev + nNew;
  V.innerHTML = `${older('jour')}
    <div class="steps">
      ${step(!left, 1, 'Réviser', left ? [nRev && `${nRev} to review`, nNew && `${nNew} new`].filter(Boolean).join(' · ') : p.done ? `${plural(p.done, 'card')} done today` : 'Nothing due today', '#/reviser', left ? 'Commencer' : '')}
      ${step(read.includes(cur), 2, 'Lire', `<span lang="fr">${esc(d.title)}</span><br>${esc(topicLabel(d))} · ${Math.max(2, Math.round(d.words / 110))} min`, `#/${cur}/lecture`, read.includes(cur) ? '' : 'Lire')}
      ${step(drilled.includes(cur), 3, "S'exercer", `${plural(notes.length, 'grammar point')} · ${plural(nDrills, 'drill')} · writing`, `#/${cur}/exercices`, drilled.includes(cur) ? '' : 'Ouvrir')}
    </div>
    <div class="prog"><div class="bar two"><i class="m" style="width:${learnt / vocabKeys.length * 100}%"></i><i class="l" style="width:${going / vocabKeys.length * 100}%"></i></div>
      <p><span class="key m"></span>${learnt} learnt <span class="key l"></span>${going} in progress <span class="key"></span>${vocabKeys.length - learnt - going} to come</p></div>
    <p class="center"><a class="quiet" href="#/jours">All days →</a></p>`;
}

function viewReviser() {
  V.innerHTML = '<div id="ses"></div><p class="keys">Space to show · 1 2 3 to grade · S to hear · Z to undo</p>';
  const start = () => {
    const cards = sitting(todayPlan());
    if (!cards.length) { V.innerHTML = `<div class="done"><p class="big">${ICON.check} Rien à réviser</p><p class="sub">You're up to date. New cards arrive tomorrow, or add words from the reading.</p><p><a class="main" href="#/${cur}/lecture">Lire le texte du jour</a></p></div>`; return; }
    mountSession($('ses'), cards, {
      doneHTML: () => { const p = todayPlan(), n = p.due.length + p.fresh.length; return n ? `<p><button class="main" id="more">Continuer (${n})</button></p><p><a class="quiet" href="#/">Stop here</a></p>` : `<p><a class="main" href="#/${DAYS[0].date}/lecture">Lire le texte du jour</a></p><p><a class="quiet" href="#/">Accueil</a></p>`; }
    });
  };
  V.onclick = e => { if (e.target.id === 'more') start(); };
  start();
}

async function viewLecture(id) {
  const day = await getDay(cur); if (id !== renderId) return;
  const L = day.lecture, vocab = L.vocab || {}, gloss = L.gloss || {}, s = L.source || {}, d = DAYS.find(x => x.date === cur);
  const sen = t => `<span class="sen">${tokens(t).map(x => x.k ? `<button class="v" data-k="${esc(x.k)}">${esc(x.t)}</button>` : x.w ? `<span class="w">${esc(x.t)}</span>` : esc(x.t)).join('')}</span>`;
  V.innerHTML = `${older('lecture')}
    <p class="tag">${esc(topicLabel(d))}</p>
    <h2 class="t" lang="fr">${esc(L.title)}</h2>
    <p class="tip">Tap any word for its meaning and to add it to your cards.${canSpeak ? ` <button class="link" id="play">${ICON.speak} Écouter</button>` : ''}</p>
    <div class="read" lang="fr">${L.paragraphs.map(p => `<p>${sentences(p).map(sen).join(' ')}</p>`).join('')}</div>
    ${s.url ? `<p class="src">Source: <a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.outlet || s.url)} ↗</a>${s.date ? ', ' + esc(lab(s.date)) : ''}</p>` : ''}
    ${L.questions ? `<h3 class="s">As-tu compris ?</h3><div id="quiz">${L.questions.map(([q, opts], i) => `<fieldset data-i="${i}" lang="fr"><legend>${esc(q)}</legend>${opts.map((o, j) => `<button data-j="${j}">${esc(o)}</button>`).join('')}<p class="why" hidden></p></fieldset>`).join('')}</div>` : ''}
    <h3 class="s">Les mots du texte</h3>
    <div id="words"></div>
    <p class="center"><button class="main" id="fin">${read.includes(cur) ? 'Aux exercices' : "J'ai fini, aux exercices"}</button></p>`;

  const keyed = Object.entries(vocab).map(([k, v]) => {
    const el = V.querySelector(`.v[data-k="${CSS.escape(k)}"]`);
    return { fr: clean(v[0]), en: v[2], note: wordNote(v), ctx: el?.closest('.sen').textContent.trim() || '', w: el?.textContent || '' };
  });
  const drawWords = () => {
    const left = keyed.filter(c => !inDeck(c.fr)).length;
    $('words').innerHTML = `${left > 1 ? `<button class="pill" data-all>+ Add all ${left}</button>` : ''}${keyed.map((c, i) => `<div class="row"><span><b lang="fr">${esc(c.fr)}</b><em>${esc(c.en)}</em></span><button class="plus" data-i="${i}" aria-pressed="${inDeck(c.fr)}" aria-label="${inDeck(c.fr) ? 'Remove' : 'Add'} ${esc(c.fr)}">${inDeck(c.fr) ? '✓' : '+'}</button></div>`).join('')}`;
    V.querySelectorAll('.v,.w').forEach(el => {
      const k = el.dataset.k, g = !k && (gloss[el.textContent.toLowerCase()] || GLOSS[el.textContent.toLowerCase()]);
      el.classList.toggle('mine', isMine(k ? clean(vocab[k][0]) : g ? g[0] : el.textContent));
    });
  };
  drawWords(); onDeck = drawWords;

  let stopped = null;
  const stop = () => { stopped = null; V.querySelector('.sen.on')?.classList.remove('on'); const b = $('play'); if (b) b.innerHTML = ICON.speak + ' Écouter'; };
  const play = () => {
    hush();
    if (stopped) return stop();
    const run = stopped = speaking, list = [...V.querySelectorAll('.sen')]; let i = 0;
    $('play').innerHTML = ICON.stop + ' Arrêter';
    const nextS = () => { if (run !== speaking) return stopped === run && stop(); V.querySelector('.sen.on')?.classList.remove('on'); if (i >= list.length) return stop(); const el = list[i++]; el.classList.add('on'); utter(el.textContent, nextS); };
    nextS();
  };
  V.onclick = e => {
    const w = e.target.closest('.v,.w'); if (w) return openPop(w, vocab, gloss);
    if (e.target.closest('#play')) return play();
    if (e.target.closest('[data-all]')) { const add = keyed.filter(c => !inDeck(c.fr)); mine.unshift(...add.map(c => ({ ...c, at: Date.now() }))); persist(); toast(`${add.length} words added to your cards`); return drawWords(); }
    const plus = e.target.closest('.plus');
    if (plus) { const c = keyed[plus.dataset.i]; if (isMine(c.fr)) { removeWord(c.fr); toast('Removed'); } else addWord(c); return drawWords(); }
    const o = e.target.closest('#quiz button');
    if (o) {
      const fs = o.closest('fieldset'), [, , ans, why] = L.questions[fs.dataset.i];
      fs.querySelectorAll('button').forEach((b, j) => { b.disabled = true; b.classList.toggle('good', j === ans); });
      if (+o.dataset.j !== ans) o.classList.add('bad');
      const p = fs.querySelector('.why'); p.textContent = why; p.hidden = false; return;
    }
    if (e.target.id === 'fin') { if (!read.includes(cur)) { read.push(cur); persist(); } location.hash = `#/${cur}/exercices`; }
  };
}

const drillsOf = notes => notes.flatMap(n => n.drills.map(d => drillCards.find(c => c.key === 'g:' + d[0])));
const noteHTML = (g, link) => `<div class="gn"><h4>${esc(g.title)}</h4><blockquote lang="fr">${markupQuote(g.quote)}</blockquote><p>${esc(g.body)}</p>${link ? `<a class="quiet" href="#/${g.date}/lecture">${esc(lab(g.date))} →</a>` : ''}</div>`;

async function viewExercices(id) {
  const day = await getDay(cur); if (id !== renderId) return;
  const L = day.lecture, notes = GRAMMAR.filter(g => g.date === cur), P = L.production, tr = [...(L.enFr || []).map(x => [...x, 'fr', 'ef']), ...(L.frEn || []).map(x => [...x, 'en', 'fe'])];
  const count = { ef: 0, fe: 0 }, box = (k, l, rows) => `<textarea lang="${l}" rows="${rows}" data-save="${k}" aria-label="Your answer">${esc(load(k, ''))}</textarea>`;
  V.innerHTML = `${older('exercices')}
    <h2 class="t">Grammaire du jour</h2>
    ${notes.map(g => noteHTML(g)).join('')}
    <div id="ses" class="inset"><button class="main" data-go>S'entraîner (${notes.reduce((n, g) => n + g.drills.length, 0)})</button></div>
    ${P ? `<h3 class="s">${P.type === 'oral' ? 'À dire' : 'À écrire'}</h3>
      <p class="qq" lang="fr">${esc(P.prompt)}</p>
      <div id="phr">${P.phrases.map(([fr, en], i) => `<div class="row"><span><b lang="fr">${esc(fr)}</b><em>${esc(en)}</em></span><button class="plus" data-i="${i}"></button></div>`).join('')}</div>
      <p class="lede">${P.type === 'oral' ? 'Say it out loud first, then jot down what you said.' : 'Use at least two of these phrases.'}</p>
      ${box(`fdj-ans-${cur}-prod`, 'fr', 8)}
      <p class="under"><button class="pill" data-copy>Copy for correction</button><button class="pill" data-rv>Voir un modèle</button><span id="wc"></span></p>
      <p class="ans" lang="fr" hidden>${esc(P.model)}</p>` : ''}
    ${tr.length ? `<h3 class="s">À traduire</h3>${tr.map(([q, a, l, pre]) => `<div class="ex"><p class="qq" lang="${l === 'fr' ? 'en' : 'fr'}">${esc(q)}</p>${box(`fdj-ans-${cur}-${pre}${count[pre]++}`, l, 2)}<p class="under"><button class="pill" data-rv>Voir la réponse</button></p><p class="ans" lang="${l}" data-a="${esc(a)}" hidden>${esc(a)}</p></div>`).join('')}` : ''}`;
  const plusses = () => V.querySelectorAll('#phr .plus').forEach(b => { const on = inDeck(P.phrases[b.dataset.i][0]); b.textContent = on ? '✓' : '+'; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', (on ? 'Remove ' : 'Add ') + P.phrases[b.dataset.i][0]); });
  const prod = V.querySelector(`[data-save="fdj-ans-${cur}-prod"]`);
  const wc = () => { if (prod) $('wc').textContent = plural(prod.value.split(/\s+/).filter(Boolean).length, 'word'); };
  plusses(); wc();
  V.oninput = e => { if (e.target.dataset.save) { save(e.target.dataset.save, e.target.value); wc(); } };
  V.onclick = async e => {
    if (e.target.closest('[data-go]')) return mountSession($('ses'), drillsOf(notes), { onDone: () => { if (!drilled.includes(cur)) { drilled.push(cur); persist(); } }, doneHTML: () => '<p class="sub">These sentences now come back in your reviews.</p>' });
    const plus = e.target.closest('#phr .plus');
    if (plus) { const [fr, en] = P.phrases[plus.dataset.i]; if (isMine(fr)) removeWord(fr); else addWord({ fr, en }); return plusses(); }
    const rv = e.target.closest('[data-rv]');
    if (rv) {
      const a = rv.parentElement.nextElementSibling, mineT = rv.parentElement.previousElementSibling.value.trim();
      a.hidden = !a.hidden;
      if (a.dataset.a && a.lang === 'fr') a.innerHTML = mineT ? diffHTML(mineT, a.dataset.a) : esc(a.dataset.a);
      return;
    }
    if (e.target.closest('[data-copy]')) {
      if (!prod.value.trim()) return prod.focus();
      const text = `Corrige mon texte (niveau visé : DELF ${L.level || 'B1'}). Montre la version corrigée, explique mes trois erreurs les plus importantes en anglais, puis donne une version plus naturelle.\n\nSujet : ${P.prompt}\n\nMon texte :\n${prod.value.trim()}`;
      try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into Claude.'); } catch { toast("Couldn't copy on this browser"); }
    }
  };
}

function viewJours() {
  let last = '';
  V.innerHTML = DAYS.map(d => {
    const [y, m, day] = parts(d.date), mk = `${cap(MO[m])} ${y}`, head = mk === last ? '' : `<h3 class="mh">${mk}</h3>`; last = mk;
    return `${head}<a class="day${d.date === cur ? ' cur' : ''}" href="#/${d.date}/jour"><span class="dd"><b>${day}</b>${weekday(d.date).slice(0, 3)}.</span><span><h3 lang="fr">${esc(d.title)}</h3><p>${esc(topicLabel(d))}${read.includes(d.date) ? ' · <span class="okt">lu</span>' : ''}</p></span></a>`;
  }).join('');
}

function viewGrammaire() {
  V.innerHTML = `<p class="sub">What the DELF expects at B1 and B2. Each reading adds notes and drills to it.</p>
    <input class="q" id="gq" type="search" placeholder="Search, e.g. imparfait, subjonctif, dont" autocomplete="off" aria-label="Search grammar">
    <div id="glist"></div>`;
  const draw = () => {
    const q = fold($('gq').value.trim());
    const html = ['B1', 'B2'].map(lv => {
      const items = SYL.grammar.filter(g => g[1] === lv).map(([pid, , label]) => {
        const all = GRAMMAR.filter(n => n.point === pid), notes = fold(label).includes(q) ? all : all.filter(n => fold(`${n.title} ${n.quote} ${n.body}`).includes(q));
        if (q && !notes.length) return '';
        if (!all.length) return `<div class="gp none">${esc(label)}<span>à venir</span></div>`;
        const dr = drillsOf(all), ok = dr.filter(c => srs[c.key]?.s >= 7).length, tried = dr.some(c => srs[c.key]);
        return `<details class="gp"${q ? ' open' : ''}><summary>${esc(label)}<span>${ok === dr.length ? '<span class="okt">solide</span>' : tried ? `${ok}/${dr.length}` : 'à pratiquer'}</span></summary>${notes.slice().reverse().map(n => noteHTML(n, true)).join('')}<div class="inset"><button class="main" data-p="${pid}">S'entraîner (${dr.length})</button></div></details>`;
      }).join('');
      return items && `<h3 class="mh">${lv}</h3>${items}`;
    }).join('');
    $('glist').innerHTML = html || '<p class="empty">No match.</p>';
  };
  V.oninput = e => { if (e.target.id === 'gq') draw(); };
  V.onclick = e => { const b = e.target.closest('[data-p]'); if (b) mountSession(b.parentElement, sitting({ due: drillsOf(GRAMMAR.filter(n => n.point === b.dataset.p)), fresh: [] })); };
  draw();
}

function viewCartes() {
  const months = [...new Set(lessonCards.map(c => c.date.slice(0, 7)))].reverse();
  let f = 'all';
  V.innerHTML = `
    <form class="addf" id="addf"><input name="fr" lang="fr" placeholder="Français" autocomplete="off" autocapitalize="off" aria-label="French"><input name="en" placeholder="English" autocomplete="off" aria-label="English"><button class="main">Ajouter</button></form>
    <div class="chips" id="chips"></div>
    <input class="q" id="q" type="search" placeholder="Search French or English" autocomplete="off" aria-label="Search the cards">
    <div id="ses"></div><div id="rows"></div>
    <section class="set"><h3 class="s">Réglages</h3>
      <label>New cards per day <select id="per">${[0, 5, 10, 15, 20].map(n => `<option${n === prefs.perDay ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Card direction <select id="dir">${[['auto', 'French first, then English'], ['fr', 'Always from French'], ['en', 'Always into French']].map(([v, l]) => `<option value="${v}"${v === prefs.dir ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <p class="lede">Your cards and progress live on this device only. To use two devices, save a backup on one and load it on the other: the two are combined, nothing is overwritten.</p>
      <p class="under"><button class="pill" id="exp">Save a backup</button><label class="pill">Load a backup<input type="file" id="imp" accept="application/json,.json" hidden></label></p></section>`;
  const pick = () => { const q = fold($('q').value.trim()); return allCards().filter(c => !c.q && (f === 'all' || (f === 'mine' ? c.mine : c.date?.startsWith(f))) && (!q || fold(c.fr).includes(q) || fold(c.en).includes(q))); };
  const status = c => { const st = srs[c.key]; return !st ? '' : st.s >= MASTERED ? '<span class="okt">su</span>' : st.due <= today() ? 'à revoir' : `${st.due - today()} j`; };
  const draw = () => {
    const nMine = mine.length;
    $('chips').innerHTML = [['all', 'Tout'], ['mine', 'Mes mots', nMine], ...months.map(m => [m, cap(MO[+m.slice(5) - 1])])].map(([v, l, n]) => `<button class="chip" data-f="${v}" aria-pressed="${f === v}">${l}${n ? `<small>${n}</small>` : ''}</button>`).join('');
    const list = pick(); let last = null;
    $('rows').innerHTML = (list.length ? `<p class="under"><button class="pill" data-prac>Pratiquer ${list.length > 20 ? '20 de ces cartes' : 'ces cartes'}</button></p>` : `<p class="empty">${f === 'mine' && !nMine ? 'Words you add from a reading appear here.' : 'No match.'}</p>`)
      + list.map(c => { const h = c.mine ? 'Mes mots' : lab(c.date), head = h === last ? '' : `<h3 class="mh">${esc(h)}</h3>`; last = h; return `${head}<div class="row"><span><b lang="fr">${esc(c.fr)}</b><em>${esc(c.en)}</em></span><span class="d">${status(c)}${canSpeak ? `<button class="mini" data-say="${esc(c.fr)}" aria-label="Hear ${esc(c.fr)}">${ICON.speak}</button>` : ''}${c.mine ? `<button class="mini" data-del="${esc(c.fr)}" aria-label="Delete ${esc(c.fr)}">×</button>` : ''}</span></div>`; }).join('');
  };
  draw();
  V.oninput = e => { if (e.target.id === 'q') draw(); };
  V.onsubmit = e => { e.preventDefault(); const d = new FormData(e.target); if (addWord({ fr: d.get('fr'), en: d.get('en') })) { e.target.reset(); e.target.fr.focus(); draw(); } };
  V.onchange = async e => {
    if (e.target.id === 'per') { prefs.perDay = +e.target.value; save('fdj-prefs', prefs); }
    if (e.target.id === 'dir') { prefs.dir = e.target.value; save('fdj-prefs', prefs); }
    if (e.target.id === 'imp' && e.target.files[0]) {
      try {
        const b = JSON.parse(await e.target.files[0].text());
        if (b.app !== 'fiches-du-jour' || typeof b.srs !== 'object' || !Array.isArray(b.mine)) throw 0;
        ({ srs, mine, gone, read, drilled } = merge({ srs, mine, gone, read, drilled }, b)); persist(); draw(); toast('Backup loaded');
      } catch { toast("That file isn't a Fiches du jour backup"); }
      e.target.value = '';
    }
  };
  V.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.f) { f = b.dataset.f; draw(); }
    else if (b.dataset.say) speak(b.dataset.say);
    else if (b.dataset.del) { removeWord(b.dataset.del); draw(); toast('Removed'); }
    else if ('prac' in b.dataset) { const l = pick(); mountSession($('ses'), sitting({ due: l.sort((x, y) => (srs[x.key]?.due ?? 0) - (srs[y.key]?.due ?? 0)), fresh: [] }, 20), { onDone: draw }); $('ses').scrollIntoView({ block: 'start' }); $('rows').innerHTML = ''; }
    else if (b.id === 'exp') {
      const name = `fiches-${new Date().toISOString().slice(0, 10)}.json`, file = new File([JSON.stringify({ app: 'fiches-du-jour', srs, mine, gone, read, drilled })], name, { type: 'application/json' });
      if (matchMedia('(hover:none)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch { /* cancelled */ } return; }
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  };
}

/* ---------- routing ---------- */
const VIEWS = { jour: viewJour, reviser: viewReviser, lecture: viewLecture, exercices: viewExercices, jours: viewJours, grammaire: viewGrammaire, cartes: viewCartes };
const ALIAS = { fiches: 'jour', deck: 'cartes' };                      // links from before the redesign
const TAB = { reviser: 'jour', jours: 'jour', exercices: 'lecture' };
const DAY_VIEWS = new Set(['jour', 'lecture', 'exercices']);
let onDeck = null;
document.addEventListener('deck', () => onDeck?.());

async function route() {
  const id = ++renderId;
  closePop(); hush(); active = onDeck = null;
  V.onclick = V.oninput = V.onchange = V.onsubmit = null;
  let date = null; view = 'jour';
  for (const x of location.hash.replace(/^#\/?/, '').split('/')) { if (DAYS.some(d => d.date === x)) date = x; else if (VIEWS[ALIAS[x] || x]) view = ALIAS[x] || x; }
  cur = date || (view === 'jour' ? DAYS[0].date : cur || DAYS[0].date);
  document.querySelectorAll('#tabs a').forEach(a => {
    const v = a.dataset.v;
    a.href = v === 'jour' ? '#/' : v === 'lecture' ? `#/${cur}/lecture` : '#/' + v;
    if (v === (TAB[view] || view)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const i = DAYS.findIndex(d => d.date === cur), nav = DAY_VIEWS.has(view);
  $('daynav').hidden = !nav;
  $('dateBtn').textContent = longDate(cur);
  $('prevDay').disabled = i >= DAYS.length - 1; $('nextDay').disabled = i <= 0;
  document.title = `${{ jour: "Aujourd'hui", reviser: 'Réviser', jours: 'Jours' }[view] || cap(view)} · Fiches du jour`;
  scrollTo(0, 0);
  try { await VIEWS[view](id); } catch (e) { if (id === renderId) V.innerHTML = `<p class="empty">Couldn't load this page (${esc(e.message)}).</p>`; }
}
const goDay = step => { const d = DAYS[DAYS.findIndex(d => d.date === cur) + step]; if (d) location.hash = `#/${d.date}/${view}`; };
$('prevDay').onclick = () => goDay(1);
$('nextDay').onclick = () => goDay(-1);
$('dateBtn').onclick = () => { location.hash = '#/jours'; };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') return closePop();
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('textarea,input,select')) return;
  if (e.key === 'Enter' && e.target.closest('button,a,summary')) return;
  if (e.key === ' ' && e.target.closest('button,a,summary') && !e.target.closest('.sug')) return;
  active?.key(e);
});

(async () => {
  try {
    const [index, vocab, syl, grammar, gloss] = await Promise.all(['days/index', 'vocab', 'syllabus', 'grammar', 'gloss'].map(f => getJSON(`data/${f}.json`)));
    DAYS = index.sort((a, b) => b.date.localeCompare(a.date)); VOCAB = vocab; SYL = syl; GRAMMAR = grammar; GLOSS = gloss;
  } catch (e) { V.innerHTML = `<p class="empty">Couldn't load the app's data (${esc(e.message)}).</p>`; return; }
  lessonCards = VOCAB.lessons.slice().reverse().flatMap(([date, items]) => items.map(([fr, en, note]) => ({ key: fr, fr, en, note: note || '', date })));
  lessonKeys = new Set(lessonCards.map(c => c.fr));
  drillCards = GRAMMAR.flatMap(g => g.drills.map(([q, a, cue]) => ({ key: 'g:' + q, q, a, cue, title: g.title, note: g.body, date: g.date, point: g.point })));
  if (!localStorage.getItem('fdj-srs')) { load('fdj-known', []).forEach((fr, i) => { srs[fr] = fromKnown(i, today()); }); persist(); }
  navigator.storage?.persist?.();
  addEventListener('hashchange', route);
  route();
})();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
