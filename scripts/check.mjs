#!/usr/bin/env node
// Validates data/ and rebuilds the generated files. Usage: node scripts/check.mjs
//   data/days/index.json  one line per day
//   data/grammar.json     every grammar note and drill
//   data/gloss.json       every glossed word, so any reading can look it up
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plain, tokens } from '../core.js';

const data = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const daysDir = join(data, 'days');
const errors = [], warnings = [];
const err = (f, m) => errors.push(`${f}: ${m}`);
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const str = v => typeof v === 'string' && v.trim().length > 0;
const strs = (a, n) => Array.isArray(a) && a.length >= n && a.slice(0, n).every(str);
const read = f => JSON.parse(readFileSync(f, 'utf8'));

const syllabus = read(join(data, 'syllabus.json'));
const points = new Set(syllabus.grammar.map(g => g[0])), themes = new Set(syllabus.delf.map(t => t[0]));
const TOPICS = new Set(['football', 'ia', 'delf']);
const WORDS = { B1: [240, 360], B2: [320, 470] };

// vocab.json
try {
  const v = read(join(data, 'vocab.json')), seen = new Set();
  if (!isDate(v.updated)) err('vocab.json', 'updated must be YYYY-MM-DD');
  if (!Array.isArray(v.lessons)) err('vocab.json', 'lessons must be an array');
  else v.lessons.forEach(([d, items], i) => {
    if (!isDate(d)) err('vocab.json', `lesson ${i}: bad date`);
    if (!Array.isArray(items) || !items.length) err('vocab.json', `lesson ${d}: no items`);
    else items.forEach((it, j) => {
      if (!strs(it, 2)) err('vocab.json', `lesson ${d} item ${j}: needs [fr, en, note?]`);
      else if (seen.has(it[0])) err('vocab.json', `"${it[0]}" is in the deck twice`);
      seen.add(it[0]);
    });
  });
} catch (e) { err('vocab.json', e.message); }

// day files
const index = [], grammar = [], gloss = {};
for (const f of readdirSync(daysDir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()) {
  let d;
  try { d = read(join(daysDir, f)); } catch (e) { err(f, 'invalid JSON: ' + e.message); continue; }
  const v2 = d.format === 2, L = d.lecture;
  if (d.date + '.json' !== f) err(f, 'date field must match the file name');
  if (!L) { err(f, 'lecture missing'); continue; }
  if (!str(L.title)) err(f, 'lecture.title missing');
  if (!TOPICS.has(L.topic)) err(f, `lecture.topic must be one of ${[...TOPICS].join(', ')}`);
  if (!L.source || !/^https:\/\//.test(L.source.url || '')) err(f, 'source.url must be https');

  const paras = Array.isArray(L.paragraphs) ? L.paragraphs : [], vocab = L.vocab || {}, used = new Set();
  if (!paras.length) err(f, 'lecture.paragraphs missing');
  paras.forEach((p, i) => {
    for (const m of p.matchAll(/\{([^{}|]+)\|([^{}|]+)\}/g)) {
      used.add(m[2]);
      if (!vocab[m[2]]) err(f, `paragraph ${i}: no vocab entry for key "${m[2]}"`);
      else if (!/\s/.test(m[1])) gloss[m[1].toLowerCase()] = [vocab[m[2]][0], vocab[m[2]][2]];
    }
    if (/[{}]/.test(plain(p))) err(f, `paragraph ${i}: stray brace; use {word|key}`);
  });
  for (const [k, v] of Object.entries(vocab)) {
    if (!Array.isArray(v) || !str(v[0]) || !str(v[2])) err(f, `vocab "${k}": needs [headword, grammar, meaning, extra]`);
    if (!used.has(k)) err(f, `vocab "${k}" is never used in the text`);
  }
  const loose = new Set(paras.flatMap(p => tokens(p).filter(t => t.w && t.t === t.t.toLowerCase()).map(t => t.t)));
  for (const [k, v] of Object.entries(L.gloss || {})) {
    if (!strs(v, 2)) err(f, `gloss "${k}": needs [base form, meaning]`);
    else gloss[k.toLowerCase()] = v;
  }
  for (const key of ['frEn', 'enFr']) (L[key] || []).forEach((x, i) => { if (!strs(x, 2)) err(f, `${key} ${i}: needs [question, answer]`); });
  (L.grammar || []).forEach((g, i) => {
    if (!str(g.title) || !str(g.quote) || !str(g.body)) err(f, `grammar ${i}: needs title, quote, body`);
    if (!points.has(g.point)) err(f, `grammar ${i}: point "${g.point}" isn't in syllabus.json`);
    if (!Array.isArray(g.drills) || g.drills.length < 2) err(f, `grammar ${i}: needs at least 2 drills`);
    else g.drills.forEach((x, j) => { if (!strs(x, 3) || x[0].split('___').length !== 2) err(f, `grammar ${i} drill ${j}: needs [sentence with one ___, answer, cue]`); });
    grammar.push({ date: d.date, ...g });
  });

  const words = plain(paras.join(' ')).split(/\s+/).length;
  if (v2) {
    const range = WORDS[L.level];
    if (!range) err(f, 'lecture.level must be B1 or B2');
    else if (words < range[0] || words > range[1]) err(f, `text is ${words} words; ${L.level} needs ${range.join('–')}`);
    if (L.topic === 'delf' && !themes.has(L.theme)) err(f, `lecture.theme "${L.theme}" isn't a DELF theme in syllabus.json`);
    const n = Object.keys(vocab).length;
    if (n < 12 || n > 18) err(f, `${n} key words; needs 12–18`);
    if ((L.grammar || []).length < 3) err(f, 'needs at least 3 grammar notes');
    if ((L.enFr || []).length < 3) err(f, 'needs at least 3 enFr sentences');
    if (!Array.isArray(L.questions) || L.questions.length < 4) err(f, 'needs at least 4 questions');
    else L.questions.forEach((q, i) => { if (!str(q[0]) || !Array.isArray(q[1]) || q[1].length < 3 || !str(q[1][q[2]]) || !str(q[3])) err(f, `question ${i}: needs [question, [3+ options], index of the right one, why]`); });
    const P = L.production || {};
    if (!['écrit', 'oral'].includes(P.type) || !str(P.prompt) || !str(P.model) || !(P.phrases || []).length || !P.phrases.every(x => strs(x, 2))) err(f, 'production: needs type (écrit|oral), prompt, phrases [[fr, en]], model');
    const bare = [...loose].filter(w => !L.gloss?.[w] && w.length > 3);
    if (Object.keys(L.gloss || {}).length < 40) err(f, 'gloss: needs at least 40 words');
    if (bare.length) warnings.push(`${f}: no gloss for: ${bare.join(', ')}`);
  }
  index.push({ date: d.date, title: L.title, topic: L.topic, ...(L.theme && { theme: L.theme }), ...(L.level && { level: L.level }), outlet: L.source?.outlet || '', words });
}

if (errors.length) { console.error(errors.map(e => '✗ ' + e).join('\n')); process.exit(1); }
const lines = a => '[\n' + a.map(x => JSON.stringify(x)).join(',\n') + '\n]\n';
writeFileSync(join(daysDir, 'index.json'), lines(index));
writeFileSync(join(data, 'grammar.json'), lines(grammar));
writeFileSync(join(data, 'gloss.json'), '{\n' + Object.keys(gloss).sort().map(k => JSON.stringify(k) + ':' + JSON.stringify(gloss[k])).join(',\n') + '\n}\n');
if (warnings.length) console.log(warnings.slice(-1).map(w => '! ' + w).join('\n'));
console.log(`✓ ${index.length} day(s) valid; index, grammar and gloss rebuilt.`);
