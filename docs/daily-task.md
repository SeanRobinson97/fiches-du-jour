# Daily task: adding a day to the app

Each run adds one file, `data/days/YYYY-MM-DD.json`, runs the checker, and
pushes to `main`. GitHub Pages redeploys in about a minute.

## Steps for the run

1. Clone the repo and work on `main`.
2. Read `data/vocab.json` (the full deck: `lessons` is a list of
   `[lessonDate, [[fr, en, note?], ...]]`). If there are newer VOCABULAIRE
   notes than the last lesson in it, append them as a new lesson and set
   `updated` to today.
3. Read the last few files in `data/days/` so today's cards and story don't
   repeat recent days.
4. Write `data/days/<today>.json` in the format below.
5. Run `node scripts/check.mjs`. It validates every file and rebuilds
   `data/days/index.json`. Fix anything it reports.
6. Commit (`Fiches du jour: <today>`) and push to `main`.

## Day file format

```json
{
  "date": "2026-12-13",
  "recentLessons": ["2026-12-02", "2026-12-09"],
  "cards": [
    ["French (corrected)", "English", "one-line note or empty string", "lesson date YYYY-MM-DD"]
  ],
  "lecture": {
    "source": { "headline": "…", "outlet": "Ouest-France", "date": "2026-12-13", "url": "https://…" },
    "title": "Title of the passage, in French",
    "topic": "football",
    "paragraphs": [
      "Plain text. Tappable words are written {surface form|key}, e.g. a {retrouvé|retrouver}."
    ],
    "vocab": {
      "retrouver": ["retrouver", "verb; here il a retrouvé", "to find again, to regain", "optional extra line"]
    },
    "frEn": [["French sentence from the passage", "model English translation"]],
    "enFr": [["English sentence", "model French translation"]],
    "grammar": [
      { "title": "Rule name", "quote": "Sentence from the passage with ==highlighted words==", "body": "Short explanation in English." }
    ]
  }
}
```

No HTML anywhere: the app escapes everything. Only `{word|key}` in paragraphs
and `==text==` in grammar quotes are special.
