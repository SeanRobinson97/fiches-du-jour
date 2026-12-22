#!/usr/bin/env node
// Prints the brief for the next day. Usage: node scripts/plan.mjs [YYYY-MM-DD]
// Topics take turns by what was used longest ago, so a missed or extra day never breaks the rotation.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const data = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const read = f => JSON.parse(readFileSync(join(data, f), 'utf8'));
const today = process.argv[2] || new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());

const days = read('days/index.json').filter(d => d.date < today), syllabus = read('syllabus.json'), vocab = read('vocab.json');
const notes = read('grammar.json').filter(n => n.date < today);
const last = (list, pred) => list.findLast(pred)?.date || '';
const oldest = (keys, pred) => keys.map(k => [last(days, d => pred(d, k)), k]).sort((a, b) => a[0].localeCompare(b[0]))[0][1];

const topic = oldest(['ia', 'delf', 'football'], (d, k) => d.topic === k);
const theme = topic === 'delf' ? oldest(syllabus.delf.map(t => t[0]), (d, k) => d.theme === k) : null;
const level = days.findLast(d => d.level)?.level === 'B1' ? 'B2' : 'B1';
const NAME = { football: 'Football', ia: 'Intelligence artificielle', delf: 'Thème DELF' };

const cover = syllabus.grammar.map(([id, lv, label]) => ({ id, lv, label, n: notes.filter(x => x.point === id).length, on: last(notes, x => x.point === id) }))
  .filter(p => level === 'B2' || p.lv === 'B1')
  .sort((a, b) => a.n - b.n || (level === 'B2' ? b.lv.localeCompare(a.lv) : 0) || a.on.localeCompare(b.on));

console.log(`Date      ${today}${existsSync(join(data, 'days', today + '.json')) ? '  ← ALREADY WRITTEN: stop unless asked to redo it' : ''}
Topic     ${NAME[topic]} ("topic": "${topic}")${theme ? `\nTheme     ${syllabus.delf.find(t => t[0] === theme)[1]} ("theme": "${theme}")` : ''}
Level     ${level}

Grammar   pick 3–4 of these least-covered points, whichever the story can really use:
${cover.slice(0, 10).map(p => `  ${p.id.padEnd(24)} ${p.lv}  ${p.label}${p.n ? `  (${p.n}×, last ${p.on})` : '  (new)'}`).join('\n')}

Recent readings, don't repeat:
${days.slice(-9).map(d => `  ${d.date}  ${d.topic.padEnd(8)}  ${d.title}`).join('\n')}

Newest lesson in vocab.json: ${vocab.lessons.at(-1)[0]}. Reuse some of these words in the text and drills:
  ${vocab.lessons.slice(-2).flatMap(l => l[1].map(x => x[0])).join(' · ')}`);
