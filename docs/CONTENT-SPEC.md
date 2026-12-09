# Perspicacity: content and demo format (the contract)

The app is a static site with no build step (plain HTML, CSS and ES modules), hosted on GitHub Pages.
All content lives in `data/` as JSON. Interactive demos live in `demos/` as ES modules.
Every writer must follow this file exactly so the app can load their content without changes.

Audience: a first-year CS student who wants a bird's-eye view. Tone: **stories plus light tech**: vivid, accurate, plain words, no maths walls. Sentence case for titles. No emoji in content.

---

## 1. Shared pieces

### Recall question (3 per day / paper / investigation)
```json
{ "q": "What does gradient descent adjust?", "options": ["The data", "The weights", "The labels", "The GPU"], "answer": 1, "why": "Training nudges the weights downhill on the loss." }
```
- 3 or 4 options, `answer` is the 0-based index. Mix the position of the right answer.
- `why`: one sentence, shown after answering.
- Ask about the big idea, not trivia (no "what year", no "what minute").

### Flashcard (for the swipe deck)
```json
{ "front": "What is a transformer's key mechanism?", "back": "Attention: each token weighs how much every other token matters to it." }
```
- 2–4 cards per day / paper / investigation. The back is at most 2 sentences.

### Link
```json
{ "title": "Shannon 1948, original PDF", "url": "https://..." }
```
Only include URLs you have actually opened and confirmed. Prefer stable sources (Wikipedia, the publisher, the author's site, archive.org).

---

## 2. Tracks: `data/tracks/<trackId>.json`
A track is a run of days (catch-up phase, one field at a time).
```json
{
  "id": "ai",
  "title": "Artificial intelligence",
  "field": "ai",
  "blurb": "One sentence on what this track gives you.",
  "weeks": [
    { "week": 1, "title": "What AI even is", "days": [
      {
        "day": 1,
        "title": "How machines learn",
        "items": [
          { "type": "video", "yt": "R9OHn5ZF4Uo", "title": "How Machines Learn", "by": "CGP Grey", "mins": 9 },
          { "type": "video", "yt": "7xTGNNLPyMI", "title": "Deep dive into LLMs (part 2)", "by": "Andrej Karpathy", "mins": 70, "start": 4200, "end": 8400 },
          { "type": "link", "url": "https://www.coursera.org/learn/ai-for-everyone", "title": "AI For Everyone, module 1", "by": "Andrew Ng", "mins": 60 }
        ],
        "recall": [ /* 3 recall questions */ ],
        "cards": [ /* 2-4 flashcards */ ],
        "prompt": "Optional journal prompt for the day (one line)."
      }
    ]}
  ]
}
```
- `yt` = the 11-character YouTube video id. `start` / `end` in seconds (optional).
- A catch-up day uses `"catchup": true` and an empty `items` list (no recall, no cards needed).
- Field ids: `ai`, `security`, `systems`, `cloud`, `finance`, `history`, `money` (personal finance, investing, startups and VC), `biotech` (biotech, pharma, medicine), `space`, `econ` (economics and geopolitics), `mind` (psychology, brain, learning), `energy` (energy and climate), `ideas` (history of ideas and civilisations), `math` (beautiful mathematics), `health` (health and performance), `philosophy` (philosophy and ethics of technology), `design` (design and product).

---

## 3. Papers: `data/papers/<NN>-<slug>.json` (one file per paper)
```json
{
  "id": "diffie-hellman",
  "n": 3,
  "year": 1976,
  "title": "New directions in cryptography",
  "authors": "Whitfield Diffie and Martin Hellman",
  "field": "security",
  "hook": "One gripping sentence shown on the card.",
  "story": "2-4 short paragraphs (array of strings): the people, the problem, the moment.",
  "idea": "The key idea in about 3 plain sentences (array of strings).",
  "why": "Why it changed the world, with present-day examples (array of strings).",
  "demo": "diffie-hellman",
  "demoIntro": "One line telling the learner what to do in the demo.",
  "read": { "title": "Original paper", "url": "https://...", "note": "Readable? Which pages to skim?" },
  "watch": [ { "yt": "...", "title": "...", "by": "...", "mins": 10 } ],
  "recall": [ /* 3 */ ],
  "cards": [ /* 3 */ ]
}
```
`story`, `idea` and `why` are arrays of paragraph strings. `watch` is optional; include it only for verified videos.
`demo` and `demoIntro` are optional: papers 1–8 all have demos; later papers get a demo only when a small simulation genuinely helps (aim for about one in three). Without a demo, omit both keys.
The paper schedule is one per week in `n` order (paper n = week n of the year-long series).
Inline formatting allowed inside strings: `**bold**`, `*italic*`, `` `code` ``. Nothing else.

---

## 4. Investigations: `data/investigations/<NN>-<slug>.json`
A disaster story told as a detective game: setting → clues → your guess → the reveal → lessons.
```json
{
  "id": "knight-capital",
  "n": 1,
  "date": "1 August 2012",
  "title": "Knight Capital: 45 minutes",
  "field": "finance",
  "hook": "One sentence for the card.",
  "setting": ["2-3 short paragraphs: who, what normally happens, the stakes."],
  "timeline": [ { "t": "09:30", "text": "Market opens." } ],
  "clues": ["3-5 clues revealed one at a time before guessing."],
  "question": "What caused it?",
  "options": [
    { "text": "A hacker attack", "correct": false, "feedback": "Why this is wrong, one sentence." },
    { "text": "Old code reactivated on one server", "correct": true, "feedback": "Yes, one sentence." }
  ],
  "reveal": ["2-4 paragraphs: what really happened, technically but plainly."],
  "lessons": ["3-4 one-line engineering lessons."],
  "impact": "One line: the cost / consequence.",
  "sources": [ { "title": "...", "url": "..." } ],
  "recall": [ /* 3 */ ],
  "cards": [ /* 2-3 */ ]
}
```
3–4 options, exactly one correct. The wrong options should be plausible. Facts must be accurate and match the sources.

---

## 4b. Library: `data/library/<field>.json` (one file per field)
```json
{
  "field": "security",
  "books":    [ { "title": "Countdown to Zero Day", "author": "Kim Zetter", "year": 2014, "why": "One or two sentences.", "url": "https://..." } ],
  "podcasts": [ { "title": "Darknet Diaries", "host": "Jack Rhysider", "why": "...", "url": "https://...",
                  "start": [ { "title": "Episode to start with", "url": "https://...", "mins": 60 } ] } ],
  "blogs":    [ { "title": "Krebs on Security", "url": "https://...", "why": "..." } ],
  "channels": [ { "title": "LiveOverflow", "url": "https://www.youtube.com/@LiveOverflow", "channelId": "UC...", "why": "..." } ],
  "talks":    [ { "yt": "...", "title": "...", "by": "...", "mins": 40, "why": "..." } ]
}
```
`channels[].channelId` is the YouTube channel id (starts with `UC`, 24 characters). The weekly auto-feed uses it to fetch new uploads, so it must be correct.

## 4c. Timeline: `data/timeline.json`
```json
[ { "year": 1948, "title": "Shannon founds information theory", "text": "One or two sentences.", "field": "history", "ref": "paper:shannon-information-theory" } ]
```
`ref` optional: `paper:<id>`, `inv:<id>`, or a URL.

## 4d. Playground toys: `data/playground/<id>.json` (one file per toy)
Standalone interactive toys (not tied to a paper) shown in the Playground and Arcade.
```json
{ "id": "order-book", "title": "Run a stock exchange", "field": "finance", "minutes": 5,
  "hook": "One sentence that makes you want to tap it.",
  "demo": "order-book",
  "learn": ["2-3 short paragraphs (array): what the toy teaches, in plain words, read after playing."],
  "cards": [ { "front": "...", "back": "..." } ] }
```
The demo module lives at `demos/<demo>.js` and follows section 5. Toys should feel like games: a goal, feedback, a score or a satisfying end state.

## 4e. Sparks: `data/sparks/<field>.json`
Bite-size daily curiosity: one surprising, true fact plus a quick question. Shown one per day on Today and in the Arcade.
```json
{ "field": "systems", "sparks": [
  { "id": "sys-001", "fact": "One or two vivid sentences of a surprising, accurate fact.",
    "q": "A quick question about it", "options": ["a", "b", "c"], "answer": 1, "why": "One sentence.",
    "source": { "title": "...", "url": "https://..." } } ] }
```
Ids are unique and stable. Facts must be accurate and sourced (Wikipedia or better).

## 4f. Stories: `data/stories/<batch>.json` (swipeable explainers of significant events)
```json
{ "stories": [ {
  "id": "ftx-collapse", "title": "FTX: the 10-day collapse", "field": "finance", "date": "November 2022",
  "hook": "One gripping sentence.",
  "slides": [ { "h": "Short slide heading", "text": "2-4 sentences, vivid and accurate." } ],
  "why": "One or two sentences: why this matters to know (career, worldview).",
  "watch": { "yt": "VIDEO_ID", "title": "...", "by": "...", "mins": 12 },
  "sources": [ { "title": "...", "url": "https://..." } ],
  "q": "One quick question", "options": ["a", "b", "c"], "answer": 0
} ] }
```
4-6 slides. `watch` optional (only verified, embeddable videos). 2+ sources opened and confirmed.

## 4g. Shorts: `data/shorts/<field>.json` (hand-picked short videos, the best of the best)
```json
{ "field": "biotech", "shorts": [ { "yt": "VIDEO_ID", "title": "...", "by": "Channel", "mins": 6, "why": "One line: why it's worth it." } ] }
```
Videos 2-15 minutes, verified OK and embeddable, from excellent channels. No id may appear in any track (check with `node tools/dupes.mjs`).

## 4h. Wiki rabbit holes: `data/wiki/<field>.json`
```json
{ "field": "space", "topics": [ { "t": "Exact_Wikipedia_title", "why": "One line: why it matters." } ] }
```
The app fetches each article's summary and image live from Wikipedia. Titles must be exact (spaces as underscores) and exist.

## 4i. RSS sources: `data/rss.json`
```json
[ { "title": "Quanta Magazine", "url": "https://...feed-url...", "field": "math", "site": "https://...", "about": "One plain sentence on who publishes it." } ]
```
A weekly GitHub job pulls recent articles from these feeds into `data/feed.json`. `about` is shown under every article so a reader knows what the source is. Feed text is cleaned by `js/clean.js` (no HTML, entities, bare links or boilerplate).

## 4j. Long reads: `data/longreads.json`
Hand-picked long-form essays and articles worth an evening. They live only in the Long reads tab of Bits and Reels, never in For you.
```json
[ { "id": "hamming-research", "title": "You and Your Research", "by": "Richard Hamming", "year": 1986, "source": "Bell Labs talk", "url": "https://...", "mins": 45, "field": "ideas",
    "hook": "One sentence on what it is.", "why": "Why it is worth the time.", "take": ["Three", "things", "you take away"] } ]
```

## 4k. Help for newcomers (cases, incident levels, labs, games)

Readers are curious but not specialists. Anything a newcomer might not know gets explained in the content itself (no AI needed):

- **Investigations** take `plain` (2 to 4 jargon-free sentences: what the organisation does and what was at stake, no spoilers) and `terms`: `[{ "t": "channel file", "d": "1 to 3 plain sentences: what it is, then why it matters here", "also": ["channel files"] }]`. Every `t`/`also` must appear in the case or its incident scenario. The app underlines the first use of each term in every section; a tap shows the meaning and offers to save it to the glossary. Skip everyday words ("server", "update").
- **Incident scenarios** (`data/incidents.json`) take `brief_plain` (1 to 2 sentences: who you are, what the system does) and a `hint` on every step: decode the feed in plain words, then a nudge about priorities. Never name or point at an option. Every investigation should have a scenario.
- **Playground toys** take `intro`: `{ "what": "...", "how": ["3 to 5 steps naming the real controls and what finishes it"], "terms": [{ "t", "d" }] }`, shown as "Before you start".
- **Games**: `data/howto.json` → `games.<id>`: `{ what, how: [], tip, terms: [] }`, shown as "How to play" (open the first time a reader meets a game).

## 5. Demos: `demos/<demoId>.js`
Each demo is a self-contained ES module:
```js
export const meta = { id: 'diffie-hellman', title: 'Diffie–Hellman with paint' };
export function mount(el, ctx) {
  // build DOM inside `el` only. Use the CSS classes below and CSS variables.
  // ctx.done() — call once when the learner has meaningfully completed the demo (e.g. reached the last step).
  // return a cleanup function (remove listeners, cancel animation frames).
  return () => {};
}
```
Rules:
- **No external libraries, no network calls, no images.** Plain DOM, SVG or `<canvas>`.
- Phone-first: it must work at 360 px wide with touch (use pointer events, not mouse-only events), and scale up to desktop.
- Use the app's CSS variables only (no hard-coded colours except inside canvas/SVG drawings, where you read them via `getComputedStyle(el).getPropertyValue('--accent')` etc.).
- Available classes: `.btn`, `.btn.primary`, `.card`, `.muted`, `.row` (flex row, wraps), `.stack` (flex column), `.chip`, `.slider` (on `<input type=range>`), `.mono`.
- CSS variables: `--bg`, `--surface`, `--surface-2`, `--text`, `--muted`, `--border`, `--accent`, `--accent-soft`, `--good`, `--bad`, `--warn`, `--radius`.
- Interactive and short: the learner should "get it" in 2–5 minutes. Show the idea, let them poke it, and give step text that explains what they're seeing.
- Self-test: a demo must not throw if mounted twice or unmounted mid-animation.

A tiny `demos/_harness.html` is provided to open a single demo in a browser while developing: `demos/_harness.html?demo=diffie-hellman`.

---

## 6. Quality bar
- Accurate. If unsure of a fact, leave it out.
- Every URL and YouTube id verified as live and correct.
- Stories plus light tech: someone who has never studied the topic should follow it and enjoy it.
- Validate JSON (it must parse). Run `node tools/validate.mjs` once it exists.

## 4l. Reveal cards: `data/kinds/<kind>s.json`
Hand-written cards that ask first and reveal second. Shown in Bits (For you, Read) and Reels. One file per kind: `{ "kind": "myth" | "why" | "place" | "chart", "items": [...] }`. Every item has a unique `id`, a `field` and a `source` link.
```json
{ "id": "head-heat", "field": "health", "claim": "You lose most heat through your head.", "verdict": "myth", "story": ["2 short paragraphs: the truth, then why people believed it."], "source": { "title": "...", "url": "https://..." } }
{ "id": "sky-blue", "field": "physics", "q": "Why is the sky blue?", "think": "One-line nudge shown before the answer.", "a": ["2 short paragraphs."], "source": {...} }
{ "id": "bolivia", "field": "history", "iso": "bo", "name": "Bolivia", "clues": ["3 clues, hardest first"], "options": ["Peru", "Bolivia", "Chile"], "answer": 1, "reveal": ["2 paragraphs: the story behind the clues."], "source": {...} }
{ "id": "co2-air", "field": "energy", "title": "...", "unit": "parts per million", "log": false, "points": [[1959, 316], [1980, 339], [2023, 421]], "cut": 1, "q": "...", "options": ["..."], "answer": 1, "why": "One paragraph on the curve.", "source": {...} }
```
- Myth or fact? mixes in true-but-surprising facts (`"verdict": "fact"`) so the answer is never a given.
- Where in the world: `options[answer]` must equal `name`; `iso` is the two-letter country code (the flag appears at the reveal, from flagcdn.com).
- Chart of the day: the line is drawn up to `points[cut]`, the reader guesses, then the rest appears. Use `"log": true` for exponential series. Round figures and say so in `why` when they are estimates.
- The planet right now is live (USGS earthquake feed, no file).

Object stories live in `data/stories/` with `"kind": "Object story"` on each story (same shape as 4f): the biography of an everyday thing.
