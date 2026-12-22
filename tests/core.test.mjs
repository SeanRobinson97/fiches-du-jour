import test from 'node:test';
import assert from 'node:assert/strict';
import { grade, plan, sitting, check, diff, sentences, tokens, plain, merge, fromKnown, AGAIN, GOOD, EASY } from '../core.js';

test('intervals grow with recall and collapse after a lapse', () => {
  let st = grade(null, GOOD, 100), prev = 0;
  assert.equal(st.due, 102);
  for (let i = 0; i < 4; i++) { const ivl = st.due - st.l; assert.ok(ivl > prev); prev = ivl; st = grade(st, GOOD, st.due); }
  const lapsed = grade(st, AGAIN, st.due);
  assert.ok(lapsed.s < st.s / 2); assert.equal(lapsed.x, 1);
  assert.ok(grade(null, EASY, 0).due > grade(null, GOOD, 0).due);
  assert.equal(grade(null, AGAIN, 0).due, 1);
});

test('plan: limits new cards per day, holds back unpractised drills', () => {
  const cards = [{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'g', q: 'x ___' }, { key: 'late' }];
  const srs = { a: grade(null, GOOD, 10), late: grade(null, GOOD, 5) };
  const p = plan(cards, srs, 10, 2);
  assert.deepEqual(p.fresh.map(c => c.key), ['b']);
  assert.deepEqual(p.due.map(c => c.key), ['late']);
  assert.equal(p.done, 1);
});

test('sitting: right size, no loss, no repeats', () => {
  const mk = (p, n) => Array.from({ length: n }, (_, i) => ({ key: p + i }));
  for (const [d, f, want] of [[100, 10, 25], [3, 10, 13], [0, 10, 10], [5, 0, 5], [40, 0, 25]]) {
    const s = sitting({ due: mk('d', d), fresh: mk('f', f) });
    assert.equal(s.length, want); assert.equal(new Set(s.map(c => c.key)).size, want);
  }
});

test('check: punctuation and case are free, accents are flagged', () => {
  assert.equal(check('l’équipe', "L'équipe !"), 'exact');
  assert.equal(check('a du', 'a dû'), 'accents');
  assert.equal(check('chaque jour', 'Tous les jours / Chaque jour'), 'exact');
  assert.equal(check('allé', 'aller'), 'no');
});

test('diff flags only the wrong words', () => {
  assert.deepEqual(diff('je suis aller en Espagne', 'Je suis allé en Espagne').filter(x => !x.ok).map(x => x.w), ['allé']);
  assert.ok(diff('', 'Un toit').every(x => !x.ok));
});

test('sentences and tokens keep the text intact', () => {
  const p = "L'OM {a gagné|gagner}. Aujourd'hui, c'est fini ! « Bravo. » Rendez-vous en 2027.";
  assert.equal(sentences(p).length, 4);
  assert.equal(tokens(p).map(t => t.t).join(''), plain(p));
  assert.ok(tokens(p).some(t => t.w && t.t === "Aujourd'hui"));
  assert.ok(tokens(p).some(t => t.w && t.t === 'Rendez-vous'));
});

test('merge: latest review wins, deletions travel, re-adding undoes a deletion', () => {
  const a = { srs: { x: { l: 5, n: 2 } }, mine: [{ fr: 'un', at: 1 }, { fr: 'deux', at: 1 }], gone: {}, read: ['d1'] };
  const b = { srs: { x: { l: 9, n: 3 } }, mine: [{ fr: 'trois', at: 3 }], gone: { un: 2, trois: 1 }, read: ['d2'] };
  for (const m of [merge(a, b), merge(b, a)]) {
    assert.equal(m.srs.x.l, 9);
    assert.deepEqual(m.mine.map(c => c.fr), ['trois', 'deux']);
    assert.equal(m.read.length, 2);
  }
});

test('old known cards all come back within three weeks', () => {
  for (let i = 0; i < 50; i++) { const s = fromKnown(i, 100); assert.ok(s.due > 100 && s.due <= 121); }
});
