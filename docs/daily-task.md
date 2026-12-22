# Daily task: adding a day to the app

Each run adds `data/days/<today>.json` and pushes to `main`. The learner is at
about B1, has a weekly lesson, and is working towards the DELF B1 and B2.

The app schedules flashcards itself (spaced repetition over `data/vocab.json`
plus words the learner saves from readings), so a run doesn't pick cards. Put
the effort into the reading and the drills.

## Steps

1. Pull `main`. Run `node scripts/check.mjs`, then `node scripts/plan.mjs`. The
   plan gives today's topic, level, the grammar points covered least, recent
   titles to avoid and recent lesson words. If it says ALREADY WRITTEN, stop.
2. If there are VOCABULAIRE lesson notes newer than the newest lesson in
   `data/vocab.json`, append them as `[lessonDate, [[fr, en, note?], ...]]` and
   set `updated`. Correct the French and say what you corrected in the note.
   Don't add a phrase that's already in the deck.
3. Find the story (below) and check the facts against a second report.
4. Write the day file. `data/days/2026-12-21.json` is a complete example.
5. Run `node scripts/check.mjs` until it passes. It lists words with no gloss:
   add any a B1 learner might not know. Names don't need one.
6. Reread the French as an examiner would: agreement, tenses, elisions, and
   that every drill has only one sensible answer given its cue.
7. Commit (`Fiches du jour: <today>`) with the regenerated files, push to
   `main`, and confirm the deploy with `gh run list`. The workflow retries the
   Pages step by itself.

## Topics

The plan rotates through three, so each gets a third of the days:

- **`football`**: a match or story from the last two days.
- **`ia`**: AI news from the last week or so: uses at work, at school, in health
  or the arts, regulation, new tools, public debate. Explain ideas simply; no
  product advertising.
- **`delf`**: an exam theme (the plan names it) through a recent, concrete story
  from the last month: a survey, a new law, a local initiative, a trend.

Good sources: RFI, France Info, France 24, Ouest-France, Le Monde, 20 Minutes,
The Conversation, Euronews, L'Équipe. Retell the story in original French. Don't
copy sentences from the article, and only quote people if the words are reported.

## Level

- **B1**, 250–350 words: tells or explains. Clear order, common tenses, short
  sentences.
- **B2**, 330–460 words: argues or weighs up. Give at least two points of view
  with reasons, use connectors, and keep facts and opinions distinct.

## Day file

```json
{
  "date": "2026-12-21",
  "format": 2,
  "lecture": {
    "source": { "headline": "…", "outlet": "RFI", "date": "2026-12-20", "url": "https://…" },
    "title": "Title in French",
    "topic": "delf",
    "theme": "travail",
    "level": "B2",
    "paragraphs": ["Key words are written {surface form|key}: a {retrouvé|retrouver}."],
    "vocab": { "retrouver": ["retrouver", "verb; here il a retrouvé", "to find again", "optional extra line"] },
    "gloss": { "salariés": ["un salarié", "an employee"] },
    "questions": [["Question ?", ["option", "option", "option"], 0, "Why, quoting the text"]],
    "production": { "type": "écrit", "prompt": "…", "phrases": [["Il me semble que …", "It seems to me that …"]], "model": "…" },
    "enFr": [["English sentence", "French translation"]],
    "grammar": [{
      "title": "Rule name in English", "quote": "Sentence from the text with ==highlighted words==", "body": "Short explanation in English.",
      "point": "si-passe",
      "drills": [["Si j'___ le temps, je serais venu.", "avais eu", "avoir"]]
    }]
  }
}
```

- **`theme`**: only for `delf`; an id from `data/syllabus.json`.
- **`vocab`**: 12–18 words or expressions worth learning and reusing beyond this
  story. The first item becomes a flashcard, so write it as one: nouns with
  their article, verbs in the infinitive, whole expressions.
- **`gloss`**: every other word a B1 learner might look up (at least 40), keyed by
  its lower-case form in the text: `[base form as a flashcard, meaning here]`.
- **`questions`**: 4–5, in the style of the DELF: main idea, a detail, the
  author's or a speaker's opinion, and an inference. Vary which option is right.
- **`production`**: alternate `écrit` and `oral`. B1: give and justify an opinion,
  or a letter or message (model about 160 words). B2: a formal letter, an article
  or a reasoned argument (model about 250 words). 3–5 reusable phrases.
- **`enFr`**: 3–4 sentences into French, reusing today's words.
- **`grammar`**: 3–4 notes on points from the plan. `point` is an id from
  `data/syllabus.json`. Each needs 2–3 new sentences as drills, on everyday
  subjects and not taken from the text, with exactly one `___` and a cue that
  makes the answer unique (the infinitive, or the meaning). Write alternatives
  as `en revanche / par contre`.

No HTML anywhere: the app escapes everything.

`data/days/index.json`, `data/grammar.json` and `data/gloss.json` are generated
by `check.mjs`. If they conflict in a merge, keep either side and run it again.
