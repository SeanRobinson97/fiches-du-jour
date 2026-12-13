/* Fiches du jour — a static app. Data lives in data/:
   data/days/index.json      list of days (newest last or any order; sorted here)
   data/days/YYYY-MM-DD.json one file per day: cards + lecture
   data/vocab.json           the full deck of lesson notes                       */
(() => {
'use strict';

/* ---------- helpers ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MS = ['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
const MO = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const WD = ['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const parts = d => [+d.slice(0,4), +d.slice(5,7) - 1, +d.slice(8,10)];
const lab = d => { const [, m, day] = parts(d); return day + ' ' + MS[m]; };
const longDate = d => { const [y, m, day] = parts(d); const wd = new Date(Date.UTC(y, m, day)).getUTCDay(); return cap(WD[wd]) + ' ' + day + ' ' + MO[m] + ' ' + y; };
const ICON_SPK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
const ICON_SHUF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="M4 4l5 5"/></svg>';

const cache = {};
async function getJSON(url) {
  if (cache[url]) return cache[url];
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(url + ': ' + r.status);
  return (cache[url] = await r.json());
}
const getDay = d => getJSON('data/days/' + d + '.json');

/* ---------- shared state ---------- */
const known = new Set(load('fdj-known', []));
const toggleKnown = fr => { known.has(fr) ? known.delete(fr) : known.add(fr); save('fdj-known', [...known]); };
let DAYS = [];          // index entries, newest first
let cur = null;         // current date string
let view = 'fiches';
let activeDeck = null;  // flashcard component receiving keys

/* ---------- speech ---------- */
const canSpeak = 'speechSynthesis' in window;
function speak(text) {
  if (!canSpeak) return;
  try {
    const u = new SpeechSynthesisUtterance(text.replace(/\s*\/\s*/g, ', '));
    u.lang = 'fr-FR'; u.rate = .9;
    const vs = speechSynthesis.getVoices();
    const v = vs.find(v => /^fr(-|_)FR/i.test(v.lang)) || vs.find(v => /^fr/i.test(v.lang));
    if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) {}
}
if (canSpeak) { try { speechSynthesis.getVoices(); } catch (e) {} }

/* ---------- flashcard component ---------- */
// cards: [{fr, en, note, date}]; opts.isNew(date) -> bool
function mountCards(root, cards, opts = {}) {
  { const fresh = root.cloneNode(false); root.replaceWith(fresh); root = fresh; } // drop old listeners
  const st = { dir: load('fdj-dir', 'fr'), order: cards.map((_, i) => i), pos: 0, flip: false, shuf: false, seen: new Set([0]) };
  root.innerHTML = `
    <div class="opts">
      <div class="seg" role="group" aria-label="Which side shows first">
        <button data-dir="fr">French first</button><button data-dir="en">English first</button>
      </div>
      <button class="pill" data-act="shuf">${ICON_SHUF}<span>Shuffle</span></button>
      ${opts.extraOpts || ''}
    </div>
    <div class="stage"><div class="card" role="button" tabindex="0" aria-label="Flip card"><div class="face a"></div><div class="face b"></div></div></div>
    <div class="nav"><button class="nb" data-act="prev" aria-label="Previous card">‹</button><div class="dots" aria-hidden="true"></div><button class="nb" data-act="next" aria-label="Next card">›</button></div>
    <div class="count"><span class="ct"></span><button class="knb" data-act="known" aria-pressed="false">✓ Je connais</button></div>
    <p class="keys">Tap or Space to flip · swipe or ← → to move · S to hear it · K to mark known</p>`;
  const card = root.querySelector('.card'), fa = root.querySelector('.face.a'), fb = root.querySelector('.face.b');
  if (!cards.length) { root.querySelector('.stage').innerHTML = '<p class="empty">No cards here.</p>'; root.querySelector('.nav').hidden = true; root.querySelector('.count').hidden = true; }

  const face = (text, isFr, note, c, n, k) => `
    <div class="ftab"><span class="lang">${isFr ? 'Français' : 'English'}</span><span>${k ? '<span class="kn">✓ </span>' : ''}${n}${c.date ? ' · ' + esc(lab(c.date)) : ''}</span></div>
    <div class="mid"><p class="txt${text.length > 55 ? ' sm' : ''}" lang="${isFr ? 'fr' : 'en'}">${esc(text)}</p>${note ? `<p class="note"><b>Note</b>${esc(note)}</p>` : ''}</div>
    ${isFr && canSpeak ? `<button class="say" data-say aria-label="Hear the French">${ICON_SPK}</button>` : ''}`;

  function render() {
    if (!cards.length) return;
    const c = cards[st.order[st.pos]], fr = st.dir === 'fr', n = (st.pos + 1) + ' / ' + cards.length, k = known.has(c.fr);
    fa.innerHTML = face(fr ? c.fr : c.en, fr, '', c, n, k) + '<p class="hint">Tap to flip</p>';
    fb.innerHTML = face(fr ? c.en : c.fr, !fr, c.note, c, n, k);
    card.classList.toggle('on', st.flip);
    const dots = root.querySelector('.dots');
    dots.innerHTML = cards.length <= 40 ? st.order.map((_, p) => `<i class="${p === st.pos ? 'cur' : st.seen.has(p) ? 'seen' : ''}"></i>`).join('') : '';
    root.querySelector('.ct').textContent = 'Card ' + (st.pos + 1) + ' of ' + cards.length;
    root.querySelectorAll('[data-dir]').forEach(b => b.setAttribute('aria-pressed', b.dataset.dir === st.dir));
    root.querySelector('[data-act=shuf] span').textContent = st.shuf ? 'Shuffled · tap to reshuffle' : 'Shuffle';
    const kb = root.querySelector('[data-act=known]'); kb.setAttribute('aria-pressed', k); kb.textContent = k ? '✓ Known' : '✓ Je connais';
    opts.onChange && opts.onChange(st.order[st.pos]);
  }
  function go(d) { if (!cards.length) return; st.pos = (st.pos + d + cards.length) % cards.length; st.flip = false; st.seen.add(st.pos); card.style.transition = 'none'; render(); void card.offsetWidth; card.style.transition = ''; }
  function flip() { st.flip = !st.flip; card.classList.toggle('on', st.flip); }
  function shuffle() { const o = cards.map((_, i) => i); for (let k = o.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [o[k], o[j]] = [o[j], o[k]]; } Object.assign(st, { order: o, pos: 0, shuf: true, flip: false, seen: new Set([0]) }); render(); }
  function jump(i) { st.pos = st.order.indexOf(i); st.flip = false; st.seen.add(st.pos); render(); card.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  function markKnown() { if (!cards.length) return; toggleKnown(cards[st.order[st.pos]].fr); opts.onKnown && opts.onKnown(); render(); }

  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.dir) { st.dir = b.dataset.dir; st.flip = false; save('fdj-dir', st.dir); render(); }
    const a = b.dataset.act;
    if (a === 'prev') go(-1); else if (a === 'next') go(1); else if (a === 'shuf') shuffle(); else if (a === 'known') markKnown();
  });
  let px = null, py = 0, moved = false;
  const stage = root.querySelector('.stage');
  stage.addEventListener('pointerdown', e => { if (e.target.closest('[data-say]')) return; px = e.clientX; py = e.clientY; moved = false; });
  stage.addEventListener('pointerup', e => { if (px === null) return; const dx = e.clientX - px, dy = e.clientY - py; px = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { moved = true; go(dx < 0 ? 1 : -1); } });
  stage.addEventListener('pointercancel', () => { px = null; });
  card.addEventListener('click', e => {
    if (e.target.closest('[data-say]')) { e.stopPropagation(); speak(cards[st.order[st.pos]].fr); return; }
    if (moved) { moved = false; return; }
    flip();
  });
  const api = {
    key(e) {
      if (e.key === ' ' || (e.key === 'Enter' && e.target === card)) { if (e.target !== card && e.target.tagName === 'BUTTON') return; e.preventDefault(); flip(); }
      else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 's' || e.key === 'S') cards.length && speak(cards[st.order[st.pos]].fr);
      else if (e.key === 'k' || e.key === 'K') markKnown();
    },
    jump, render
  };
  render();
  return api;
}

/* ---------- vocabulary popover ---------- */
const pop = $('pop'); let popFor = null, popVocab = {};
function closePop() { pop.hidden = true; if (popFor) { popFor.classList.remove('open'); popFor.setAttribute('aria-expanded', 'false'); popFor = null; } }
function openPop(b) {
  const d = popVocab[b.dataset.k]; if (!d) return;
  if (popFor === b) { closePop(); return; }
  closePop(); popFor = b; b.classList.add('open'); b.setAttribute('aria-expanded', 'true');
  pop.innerHTML = `<b lang="fr">${esc(d[0])}</b>${d[1] ? `<i>${esc(d[1])}</i>` : ''}<p>${esc(d[2])}</p>${d[3] ? `<small>${esc(d[3])}</small>` : ''}`;
  pop.hidden = false; placePop();
}
function placePop() {
  if (!popFor) return;
  const r = popFor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
  let x = Math.max(12, Math.min(r.left + r.width / 2 - pw / 2, vw - pw - 12));
  let y = r.bottom + 8; if (y + ph > vh - 8 && r.top - ph - 8 > 8) y = r.top - ph - 8;
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
}
document.addEventListener('click', e => { const v = e.target.closest('.v'); if (v) { e.stopPropagation(); openPop(v); return; } if (!e.target.closest('#pop')) closePop(); });
window.addEventListener('scroll', placePop, { passive: true });
window.addEventListener('resize', placePop);

// "{surface|key}" -> tappable word; everything else escaped
const markupPara = p => esc(p).replace(/\{([^{}|]+)\|([^{}|]+)\}/g, (_, w, k) => `<button class="v" data-k="${k}" aria-expanded="false">${w}</button>`);
// "==text==" -> <mark>
const markupQuote = q => esc(q).replace(/==(.+?)==/g, '<mark>$1</mark>');

/* ---------- views ---------- */
const V = $('view');
const dayCards = day => day.cards.map(c => Array.isArray(c) ? { fr: c[0], en: c[1], note: c[2] || '', date: c[3] || '' } : c);

async function viewFiches() {
  const day = await getDay(cur);
  const cards = dayCards(day), recent = new Set(day.recentLessons || []);
  const nNew = cards.filter(c => recent.has(c.date)).length;
  const dates = [...new Set(cards.map(c => c.date).filter(Boolean))].sort();
  const recentLab = [...recent].sort().map(lab).join(' and ');
  V.innerHTML = `
    ${cur !== DAYS[0].date ? `<p class="banner">You're looking at an earlier day. <a href="#/${DAYS[0].date}/fiches">Go to today's set →</a></p>` : ''}
    <p class="sub">${cards.length} cards${nNew ? `: ${nNew} from your lesson${recent.size > 1 ? 's' : ''} of ${esc(recentLab)}, ${cards.length - nNew} for revision from earlier in the year` : ''}.</p>
    <div id="deck"></div>
    <section class="list"><h2>This day's cards</h2><p>From lessons on ${esc(dates.map(lab).join(', '))}. Tap a line to jump to it.</p><div id="rows"></div></section>`;
  const rows = $('rows');
  const drawRows = () => rows.innerHTML = cards.map((c, i) => `<button class="row" data-i="${i}"><span><b lang="fr">${esc(c.fr)}</b><em>${esc(c.en)}</em></span><span class="d${recent.has(c.date) ? ' new' : ''}">${known.has(c.fr) ? '<span class="k"></span>' : ''}${c.date ? esc(lab(c.date)) : ''}</span></button>`).join('');
  drawRows();
  activeDeck = mountCards($('deck'), cards, {
    onChange: i => rows.querySelectorAll('.row').forEach(r => r.classList.toggle('cur', +r.dataset.i === i)),
    onKnown: drawRows
  });
  rows.addEventListener('click', e => { const r = e.target.closest('.row'); if (r) activeDeck.jump(+r.dataset.i); });
}

async function viewLecture() {
  const day = await getDay(cur), L = day.lecture;
  if (!L) { V.innerHTML = '<p class="empty">No reading for this day.</p>'; return; }
  popVocab = L.vocab || {};
  const s = L.source || {};
  const exs = (arr, pre, srcLang, ansLang) => (arr || []).map(([q, a], i) => {
    const id = `${pre}${i}`, saved = load(`fdj-ans-${cur}-${id}`, '');
    return `<div class="ex"><p class="qq" lang="${srcLang}"><span>${i + 1}</span>${esc(q)}</p>
      <label for="${id}" class="hint">Your ${ansLang === 'fr' ? 'French' : 'English'}</label>
      <textarea id="${id}" lang="${ansLang}" rows="2" data-save="fdj-ans-${cur}-${id}">${esc(saved)}</textarea>
      <button class="rv" aria-expanded="false">Voir la réponse</button>
      <p class="ans" lang="${ansLang}" hidden>${esc(a)}</p></div>`;
  }).join('');
  V.innerHTML = `
    ${cur !== DAYS[0].date ? `<p class="banner">You're looking at an earlier day. <a href="#/${DAYS[0].date}/lecture">Go to today's reading →</a></p>` : ''}
    ${s.url ? `<div class="src"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.headline || s.url)} ↗</a><span>${esc(s.outlet || '')}${s.date ? ' · ' + esc(lab(s.date)) + ' ' + s.date.slice(0, 4) : ''} · read the original in full</span></div>` : ''}
    <h2 class="t" lang="fr">${esc(L.title)}</h2>
    <p class="tip">Tap an underlined word to see what it means.</p>
    <div class="read" lang="fr">${L.paragraphs.map(p => `<p>${markupPara(p)}</p>`).join('')}</div>
    <h3 class="s">À traduire</h3>
    <p class="lede">Write your English version, then compare with the model answer. What you type is kept on this device.</p>
    ${exs(L.frEn, 'fe', 'fr', 'en')}
    ${(L.enFr || []).length ? `<p class="sub2">And into French, using the day's words</p>${exs(L.enFr, 'ef', 'en', 'fr')}` : ''}
    ${(L.grammar || []).length ? `<h3 class="s">Notes de grammaire</h3>${grammarHTML(L.grammar)}` : ''}`;
  V.querySelectorAll('.rv').forEach(b => b.addEventListener('click', () => {
    const a = b.nextElementSibling; a.hidden = !a.hidden;
    b.textContent = a.hidden ? 'Voir la réponse' : 'Masquer la réponse'; b.setAttribute('aria-expanded', !a.hidden);
  }));
  V.querySelectorAll('textarea[data-save]').forEach(t => t.addEventListener('input', () => save(t.dataset.save, t.value)));
}
const grammarHTML = (G, date) => G.map(g => `<div class="gn"><h4>${esc(g.title)}</h4><blockquote lang="fr">${markupQuote(g.quote)}</blockquote><p>${esc(g.body)}</p>${date ? `<a class="from" href="#/${date}/lecture">${esc(lab(date))} · ${esc(date.slice(0, 4))} — read the passage →</a>` : ''}</div>`).join('');

function viewJours() {
  let html = '', lastM = '';
  for (const d of DAYS) {
    const [y, m, day] = parts(d.date), mk = y + '-' + m;
    if (mk !== lastM) { html += `<h3 class="mh">${cap(MO[m])} ${y}</h3>`; lastM = mk; }
    const wd = new Date(Date.UTC(y, m, day)).getUTCDay();
    html += `<a class="day${d.date === cur ? ' cur' : ''}" href="#/${d.date}/fiches"><span class="dd"><b>${day}</b>${WD[wd].slice(0, 3)}.</span><span><h3 lang="fr">${esc(d.title || 'Fiches')}</h3><p>${esc(d.outlet || '')}${d.outlet ? ' · ' : ''}${d.cards || 0} cards${d.grammar ? ' · ' + d.grammar + ' grammar notes' : ''}</p></span></a>`;
  }
  V.innerHTML = `<p class="sub">${DAYS.length} day${DAYS.length > 1 ? 's' : ''} so far. Pick one to see its cards and reading.</p>${html}`;
}

async function viewGrammaire() {
  V.innerHTML = '<p class="sub">Chargement…</p>';
  const days = await Promise.all(DAYS.map(d => getDay(d.date).catch(() => null)));
  const notes = [];
  days.forEach(d => d && d.lecture && (d.lecture.grammar || []).forEach(g => notes.push({ ...g, date: d.date })));
  V.innerHTML = `<p class="sub">Every grammar note so far (${notes.length}), newest first. Each one links back to its reading.</p>
    <input class="q" id="gq" type="search" placeholder="Search, e.g. imparfait, subjonctif, accord" autocomplete="off" aria-label="Search grammar notes">
    <div id="glist"></div>`;
  const draw = () => {
    const q = fold($('gq').value.trim());
    const hits = notes.filter(n => !q || fold(n.title + ' ' + n.quote + ' ' + n.body).includes(q));
    $('glist').innerHTML = hits.length ? hits.map(n => grammarHTML([n], n.date)).join('') : '<p class="empty">No match.</p>';
  };
  $('gq').addEventListener('input', draw); draw();
}

async function viewDeck() {
  const vocab = await getJSON('data/vocab.json');
  const all = [];
  vocab.lessons.forEach(([d, items]) => items.forEach(([fr, en, note]) => all.push({ fr, en, note: note || '', date: d })));
  const pref = load('fdj-deck', { m: 'all', rev: false });
  const months = [...new Set(all.map(c => c.date.slice(0, 7)))];
  V.innerHTML = `
    <p class="sub">${all.length} cards from ${vocab.lessons.length} lessons. Notes last updated ${esc(lab(vocab.updated))} ${esc(vocab.updated.slice(0, 4))}.</p>
    <div class="chips" id="chips"></div>
    <div id="deck"></div>
    <div class="prog"><span id="pt"></span><div class="bar"><i id="pb"></i></div></div>
    <section class="list"><h2>Word list</h2>
      <input class="q" id="q" type="search" placeholder="Search French or English, e.g. remise, stadium" autocomplete="off" aria-label="Search the word list">
      <div id="rows"></div></section>`;
  let list = [];
  const inMonth = c => pref.m === 'all' || c.date.startsWith(pref.m);
  const chips = () => {
    const opt = [['all', 'Tout', all.length], ...months.map(m => [m, cap(MO[+m.slice(5) - 1]), all.filter(c => c.date.startsWith(m)).length])];
    $('chips').innerHTML = opt.map(([v, l, n]) => `<button class="chip" data-m="${v}" aria-pressed="${pref.m === v}">${esc(l)}<small>${n}</small></button>`).join('');
  };
  const prog = () => { const set = all.filter(inMonth), k = set.filter(c => known.has(c.fr)).length; $('pt').textContent = k + ' of ' + set.length + ' known'; $('pb').style.width = (set.length ? k / set.length * 100 : 0) + '%'; };
  const rows = () => {
    const q = fold($('q').value.trim());
    let html = '', last = '';
    all.forEach((c, i) => {
      if (q && !fold(c.fr).includes(q) && !fold(c.en).includes(q)) return;
      if (c.date !== last) { html += `<h3 class="mh">Vocabulaire du ${esc(lab(c.date))}</h3>`; last = c.date; }
      html += `<button class="row" data-i="${i}"><span><b lang="fr">${esc(c.fr)}</b><em>${esc(c.en)}</em></span><span class="d">${known.has(c.fr) ? '<span class="k"></span>known' : ''}</span></button>`;
    });
    $('rows').innerHTML = html || '<p class="empty">No match. Try a shorter word, without accents.</p>';
  };
  const build = keep => {
    list = all.filter(c => inMonth(c) && (!pref.rev || !known.has(c.fr)));
    activeDeck = mountCards($('deck'), list, {
      extraOpts: `<button class="pill" data-act="rev" aria-pressed="${pref.rev}">To review only</button>`,
      onKnown: () => { prog(); rows(); }
    });
    if (keep) { const i = list.indexOf(keep); if (i >= 0) activeDeck.jump(i); }
    $('deck').querySelector('[data-act=rev]').addEventListener('click', () => { pref.rev = !pref.rev; save('fdj-deck', pref); build(); });
    prog();
  };
  $('chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; pref.m = b.dataset.m; save('fdj-deck', pref); chips(); build(); });
  $('q').addEventListener('input', rows);
  $('rows').addEventListener('click', e => { const r = e.target.closest('.row'); if (!r) return; const c = all[+r.dataset.i]; pref.m = c.date.slice(0, 7); pref.rev = false; save('fdj-deck', pref); chips(); build(c); });
  chips(); build(); rows();
}

/* ---------- routing ---------- */
const VIEWS = { fiches: viewFiches, lecture: viewLecture, jours: viewJours, grammaire: viewGrammaire, deck: viewDeck };
const DAY_VIEWS = new Set(['fiches', 'lecture']);
function parseHash() {
  const p = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  let date = null, v = null;
  for (const x of p) { if (/^\d{4}-\d{2}-\d{2}$/.test(x)) date = x; else if (VIEWS[x]) v = x; }
  return { date, v };
}
async function route() {
  closePop(); activeDeck = null;
  const { date, v } = parseHash();
  cur = DAYS.some(d => d.date === date) ? date : (cur && !date ? cur : DAYS[0].date);
  view = v || 'fiches';
  document.querySelectorAll('#tabs a').forEach(a => {
    const dv = a.dataset.v;
    a.href = '#/' + (DAY_VIEWS.has(dv) ? cur + '/' : '') + dv;
    a.setAttribute('aria-selected', dv === view);
  });
  const i = DAYS.findIndex(d => d.date === cur);
  $('dateBtn').textContent = longDate(cur);
  $('prevDay').disabled = i >= DAYS.length - 1;
  $('nextDay').disabled = i <= 0;
  document.title = (DAY_VIEWS.has(view) ? cap(view) + ' · ' + lab(cur) + ' · ' : '') + 'Fiches du jour';
  try { await VIEWS[view](); }
  catch (e) { V.innerHTML = `<p class="empty">Couldn't load this page (${esc(e.message)}).</p>`; }
}
const goDay = step => {
  const i = DAYS.findIndex(d => d.date === cur), j = i + step;
  if (j < 0 || j >= DAYS.length) return;
  location.hash = '#/' + DAYS[j].date + '/' + (DAY_VIEWS.has(view) ? view : 'fiches');
};
$('prevDay').onclick = () => goDay(1);
$('nextDay').onclick = () => goDay(-1);
$('dateBtn').onclick = () => { location.hash = '#/jours'; };
window.addEventListener('hashchange', route);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closePop(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('textarea,input')) return;
  if (activeDeck) activeDeck.key(e);
  else if (DAY_VIEWS.has(view) && (e.key === '[' || e.key === ']')) goDay(e.key === '[' ? 1 : -1);
});

(async () => {
  try {
    DAYS = (await getJSON('data/days/index.json')).slice().sort((a, b) => b.date.localeCompare(a.date));
    if (!DAYS.length) throw new Error('no days yet');
  } catch (e) { V.innerHTML = `<p class="empty">Couldn't load the list of days (${esc(e.message)}).</p>`; return; }
  route();
})();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
})();
