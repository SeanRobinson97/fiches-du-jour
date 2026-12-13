#!/usr/bin/env node
// Validates data/ before publishing. Usage: node scripts/check.mjs
// Also rebuilds data/days/index.json from the day files, so a daily run only
// has to add data/days/YYYY-MM-DD.json and then run this script.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const daysDir = join(root, 'data', 'days');
const errors = [];
const err = (f, m) => errors.push(`${f}: ${m}`);
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const str = v => typeof v === 'string' && v.trim().length > 0;

// vocab.json
try {
  const v = JSON.parse(readFileSync(join(root, 'data', 'vocab.json'), 'utf8'));
  if (!isDate(v.updated)) err('vocab.json', 'updated must be YYYY-MM-DD');
  if (!Array.isArray(v.lessons)) err('vocab.json', 'lessons must be an array');
  else v.lessons.forEach(([d, items], i) => {
    if (!isDate(d)) err('vocab.json', `lesson ${i}: bad date`);
    if (!Array.isArray(items) || !items.length) err('vocab.json', `lesson ${d}: no items`);
    else items.forEach((it, j) => { if (!str(it[0]) || !str(it[1])) err('vocab.json', `lesson ${d} item ${j}: needs [fr, en, note?]`); });
  });
} catch (e) { err('vocab.json', e.message); }

// day files
const index = [];
for (const f of readdirSync(daysDir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()) {
  let d;
  try { d = JSON.parse(readFileSync(join(daysDir, f), 'utf8')); } catch (e) { err(f, 'invalid JSON: ' + e.message); continue; }
  if (d.date + '.json' !== f) err(f, 'date field must match the file name');
  if (!Array.isArray(d.cards) || !d.cards.length) err(f, 'cards must be a non-empty array');
  else d.cards.forEach((c, i) => {
    if (!Array.isArray(c) || !str(c[0]) || !str(c[1])) err(f, `card ${i}: needs [fr, en, note, lessonDate]`);
    else if (c[3] && !isDate(c[3])) err(f, `card ${i}: lesson date must be YYYY-MM-DD`);
  });
  const L = d.lecture;
  if (L) {
    if (!str(L.title)) err(f, 'lecture.title missing');
    if (!Array.isArray(L.paragraphs) || !L.paragraphs.length) err(f, 'lecture.paragraphs missing');
    const vocab = L.vocab || {};
    (L.paragraphs || []).forEach((p, i) => {
      for (const m of p.matchAll(/\{([^{}|]+)\|([^{}|]+)\}/g)) if (!vocab[m[2]]) err(f, `paragraph ${i}: no vocab entry for key "${m[2]}"`);
      if (/[{}]/.test(p.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, ''))) err(f, `paragraph ${i}: stray brace; use {word|key}`);
    });
    for (const [k, v] of Object.entries(vocab)) if (!Array.isArray(v) || !str(v[0]) || !str(v[2])) err(f, `vocab "${k}": needs [headword, grammar, meaning, extra]`);
    for (const key of ['frEn', 'enFr']) (L[key] || []).forEach((x, i) => { if (!Array.isArray(x) || !str(x[0]) || !str(x[1])) err(f, `${key} ${i}: needs [question, answer]`); });
    (L.grammar || []).forEach((g, i) => { if (!str(g.title) || !str(g.quote) || !str(g.body)) err(f, `grammar ${i}: needs title, quote, body`); });
    if (L.source && L.source.url && !/^https:\/\//.test(L.source.url)) err(f, 'source.url must be https');
  }
  index.push({ date: d.date, title: L?.title || '', outlet: L?.source?.outlet || '', cards: d.cards?.length || 0, grammar: L?.grammar?.length || 0 });
}

if (errors.length) { console.error(errors.map(e => '✗ ' + e).join('\n')); process.exit(1); }
writeFileSync(join(daysDir, 'index.json'), '[\n' + index.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
console.log(`✓ ${index.length} day(s) valid; data/days/index.json rebuilt.`);
