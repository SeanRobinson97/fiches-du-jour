// Pure logic, no DOM: spaced repetition, the review queue, answer checking,
// backup merging. Tested by `node --test`.

/* ---------- FSRS-6 (default weights, day-level scheduling, 90% target recall) ---------- */
const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
const FACTOR = Math.pow(0.9, -1 / W[20]) - 1;
const MAX_DAYS = 365;
const clampD = d => Math.min(10, Math.max(1, d));
const initD = g => W[4] - Math.exp((g - 1) * W[5]) + 1;
export const AGAIN = 1, GOOD = 3, EASY = 4;

/** Local calendar day as an integer. */
export const dayNumber = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);

/** State: s stability (days), d difficulty, l last day, due, n reviews, x lapses, b first day. */
export function grade(st, g, today) {
  let s, d;
  if (!st) { s = W[g - 1]; d = clampD(initD(g)); }
  else {
    const r = Math.pow(1 + FACTOR * Math.max(0, today - st.l) / st.s, -W[20]);
    s = g === AGAIN
      ? Math.min(st.s, W[11] * Math.pow(st.d, -W[12]) * (Math.pow(st.s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]))
      : st.s * (1 + Math.exp(W[8]) * (11 - st.d) * Math.pow(st.s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * (g === EASY ? W[16] : 1));
    d = clampD(W[7] * initD(EASY) + (1 - W[7]) * (st.d - W[6] * (g - 3) * (10 - st.d) / 9));
  }
  s = Math.max(0.01, s);
  const ivl = Math.min(MAX_DAYS, Math.max(1, Math.round(s)));
  return { s: +s.toFixed(4), d: +d.toFixed(4), l: today, due: today + ivl, n: (st?.n || 0) + 1, x: (st?.x || 0) + (st && g === AGAIN ? 1 : 0), b: st?.b ?? today };
}

/** Cards ticked "known" in the old app: come back once, spread over three weeks. */
export const fromKnown = (i, today) => ({ s: 21, d: 5, l: today, due: today + 1 + (i % 21), n: 1, x: 0, b: today - 1 });

export const MASTERED = 21;

/* ---------- queue ---------- */
export function shuffle(a, rnd = Math.random) {
  const o = a.slice();
  for (let k = o.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [o[k], o[j]] = [o[j], o[k]]; }
  return o;
}
/** cards must be in the order new ones should be introduced. Drills only enter once practised. */
export function plan(cards, srs, today, newPerDay) {
  const due = [], fresh = [];
  let started = 0, done = 0;
  for (const c of cards) {
    const st = srs[c.key];
    if (!st) { if (!c.q) fresh.push(c); continue; }
    if (st.l === today) done++;
    if (st.b === today && !c.q) started++;
    if (st.due <= today) due.push(c);
  }
  due.sort((a, b) => srs[a.key].due - srs[b.key].due);
  return { due, fresh: fresh.slice(0, Math.max(0, newPerDay - started)), done };
}
/** One sitting: the most overdue cards, shuffled, with new ones spread through. */
export function sitting({ due, fresh }, size = 25, rnd) {
  const rev = shuffle(due.slice(0, Math.max(size - fresh.length, Math.ceil(size / 2))), rnd);
  const neu = fresh.slice(0, size - rev.length), out = [];
  const step = neu.length ? rev.length / neu.length : 0;
  neu.forEach((c, i) => { out.push(...rev.slice(Math.round(i * step), Math.round((i + 1) * step)), c); });
  return neu.length ? out : rev;
}

/* ---------- checking typed answers ---------- */
export const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').toLowerCase();
const tidy = s => s.normalize('NFC').toLowerCase().replace(/[’‘`]/g, "'").replace(/[.,!?;:…«»"“”()]/g, ' ').replace(/\s+/g, ' ').trim();
/** "a / b" lists alternatives. Returns 'exact', 'accents' (only accents differ) or 'no'. */
export function check(given, expected) {
  const alts = [expected, ...expected.split(' / ')].map(tidy), g = tidy(given);
  if (alts.includes(g)) return 'exact';
  return alts.some(a => fold(a) === fold(g)) ? 'accents' : 'no';
}
/** Words of `expected`, flagged when they aren't in `given` in that order. */
export function diff(given, expected) {
  const b = expected.split(/\s+/).filter(Boolean), A = tidy(given).split(' '), B = b.map(tidy);
  const L = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ok = new Array(B.length).fill(false);
  for (let i = 0, j = 0; i < A.length && j < B.length;) { if (A[i] === B[j]) { ok[j] = true; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  return b.map((w, j) => ({ w, ok: ok[j] || !B[j] }));
}

/* ---------- reading text ---------- */
/** Splits a paragraph into sentences, leaving {word|key} markup intact. */
export const sentences = p => p.replace(/([.!?…](?:\s?»)?)\s+(?=[A-ZÀ-Ý«{])/g, '$1\u0001').split('\u0001');
const TOKEN = /\{([^{}|]+)\|([^{}|]+)\}|(aujourd['’]hui|quelqu['’]un|[\p{L}\d]+(?:-\p{L}+)*)|([^])/giu;
/** Tokens: {t, k} for a key word, {t, w:true} for any other word, {t} for the rest. */
export function tokens(s) {
  const out = [];
  for (const m of s.matchAll(TOKEN)) {
    if (m[1]) out.push({ t: m[1], k: m[2] });
    else if (m[3]) out.push(m[3].length > 1 && !/^(qu|\d+\p{L}*)$/iu.test(m[3]) ? { t: m[3], w: true } : { t: m[3] });
    else out.push({ t: m[4] });
  }
  return out;
}
export const plain = p => p.replace(/\{([^{}|]+)\|[^{}|]+\}/g, '$1');

/* ---------- backup ---------- */
/** Combines two devices: the latest review of each card wins, own words are pooled.
    `gone` holds words deleted on either device: {fr: timestamp}. */
export function merge(a, b) {
  const srs = { ...a.srs };
  for (const [k, v] of Object.entries(b.srs || {})) if (!srs[k] || v.l > srs[k].l || (v.l === srs[k].l && v.n > srs[k].n)) srs[k] = v;
  const gone = { ...a.gone };
  for (const [k, t] of Object.entries(b.gone || {})) gone[k] = Math.max(t, gone[k] || 0);
  const mine = new Map();
  for (const c of [...(a.mine || []), ...(b.mine || [])]) { const o = mine.get(c.fr); if (!o || (c.at || 0) > (o.at || 0)) mine.set(c.fr, c); }
  return {
    srs, gone,
    mine: [...mine.values()].filter(c => !(gone[c.fr] >= (c.at || 0))).sort((x, y) => (y.at || 0) - (x.at || 0)),
    read: [...new Set([...(a.read || []), ...(b.read || [])])],
    drilled: [...new Set([...(a.drilled || []), ...(b.drilled || [])])]
  };
}
