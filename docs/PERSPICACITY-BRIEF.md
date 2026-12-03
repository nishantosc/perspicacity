# Perspicacity: the full brief (for another AI collaborator)

*Snapshot as of 2026-12-03. Read this first. It explains what the project is, why it exists, how it works, how good it is, and how to work on it.*

---

## 1. What Perspicacity is, in one paragraph

Perspicacity is a **personal learning engine** that its owner built for their own curiosity. It is a free, installable web app (phone and laptop) that turns **hand-picked sources, a nightly AI content factory, live feeds and a built-in AI tutor** into a daily loop of short, interesting, rememberable pieces called **bits**. There is no recommendation algorithm. The owner chooses every source, every piece can be listened to in a natural voice, any piece can be explained, deepened, quizzed or turned into a chat, and finished items come back later so they actually stick.

**Why it exists:** the owner wants to learn from sources they control instead of attention-optimised feeds (YouTube, Instagram and similar), to stay broadly curious across many fields, and to keep what they learn. It is a hobby and a pastime, built for enjoyment.

---

## 2. The owner and how to talk to them

- Teenager, naturally very curious, founded a successful deep-tech startup. Learns broadly and loves ideas that connect different fields.
- Says their memory is exceptionally strong (for example, memorised the periodic table in about three hours in second grade and can still recall it) and they typed 210 WPM at age 13. **Plan with an above-average retention rate.**
- Wants: modern, clean, uncluttered UI, no overlapping elements, smooth navigation, natural (not robotic) voice, short and popular recent videos, text alongside video, real depth on demand, and a feed that never runs out.
- **Communication style that works:** direct, specific, energetic where the work deserves it, grounded in numbers. Don't hedge reflexively. Don't lecture. Don't bury good news under caveats. State uncertainty once, plainly, where it matters. Always verify before claiming something works.
- This is a hobby: don't impose productivity framing.

---

## 3. What it contains today

| Part | Count |
|---|---|
| Daily missions across 16 tracks | **364 days** (about 1,000 videos and 920 flashcards inside them) |
| Sparks (fact plus quiz) | **953** |
| Stories | **205** |
| Wikipedia-style rabbit holes | **775** (the owner is happy to keep these) |
| Hand-picked short videos | **289** |
| Landmark papers told as stories | **55** (many with an interactive demo) |
| Investigations (real disasters as detective cases) | **43** |
| Toys in the Playground, and about 45 demo files | **19 toys** |
| Timeline moments | **100** |
| Curated library | **151 books, 56 podcasts, 101 blogs, 72 talks, 127 YouTube channels** |
| Live RSS or Atom feeds | **49** (153 articles in the feed at the last refresh) |
| Fields | **17**: ai, biotech, cloud, design, econ, energy, finance, health, history, ideas, math, mind, money, philosophy, security, space, systems |

Feeds include NASA Image of the Day, Merriam-Webster Word of the Day (with its audio explanation), Wiktionary, Wikipedia Picture of the Day, Atlas Obscura, Smithsonian, Nautilus, Finshots, Ars Technica, Space.com, arXiv, TechCrunch and more.

On top of that, a **nightly factory** adds about 30 to 55 AI-written bits a night.

---

## 4. The experience (what the user sees)

**Navigation:** a floating dock with Today, Bits, Learn, Play, You. A slim top bar. A floating ✦ **Ask Gemini** button. The dock and the ✦ button slide away while scrolling down and return on scroll up. Settings are at `#/settings`.

**Today:** one daily mission: Watch (videos), Recall (three questions), One line (journal). "Finish the day" is never blocked. Also a morning brief written by Gemini (once a day) and a Fact of the moment.

**Bits** (the main feed) has seven tabs: **For you, Watch, Read, Fresh, Stories, Review, Saved.**
- *For you* starts with the latest Word of the day and Image of the day, then a weighted mix.
- *Fresh* shows live feed articles, newest first, with special items pinned first.
- Each bit has a header row with Save, Read aloud and Ask Gemini.
- Bit types: spark, story, video, flashcard, paper, case, toy, timeline moment, wiki rabbit hole, "on this day" (from Wikipedia), feed article, and AI-written **note**.
- Finished bits return later as spaced reviews.

**Learn / Play / You:** tracks (a card grid with progress), papers, cases, library, timeline, toys and arcade, recall deck, progress map, settings.

**Read aloud (learning aid, not accessibility):** a speaker button on every text card, Bit and Gemini answer. It reads **only the content**: no links, buttons, chips, tags, years, quizzes or navigation. A floating mini-player offers pause, resume, speed and stop on any page. The voice is a natural Gemini voice, with the device voice as fallback.

**Ask Gemini (the AI tutor):** every item can be explained simpler, taken to a real Deep dive (a 700 to 900 word article), checked for latest developments, turned into a quiz, explained for why it matters, or extended with **Go deeper** and **Go sideways** (a fresh mini-bit). Reply length is selectable (Short, Medium, Long). Answers appear as an inline card under the item, or in a slim non-blocking drawer. Any answer can continue in a **full chat with memory**. Answers can be copied or read aloud.

**Sync:** progress, saved bits and journal sync across devices through a private GitHub gist.

---

## 5. How it works (technical)

**Stack:** plain HTML, CSS and JavaScript ES modules. **No build step.** Hosted on **GitHub Pages** from the repo root (`main`). Installable (PWA) with a service worker.

**Content:** JSON files in `data/`. The app reads a single combined `data/bundle.json` (about 2.7 MB, 0.9 MB compressed) listed by `data/index.json`. After any content change run `node tools/build-index.mjs` so the bundle matches, then `node tools/validate.mjs` (must pass).

**Key modules (`js/`):**
- `app.js` router, boot, scroll behaviour, dock.
- `content.js` loaders (including `generated()` for nightly bits and `feed()`).
- `store.js` all learner progress in `localStorage` under `perspicacity.v1`.
- `views/bits.js` the feed: pool, modes, rendering, review scheduling (`REVIEW_GAPS = [3, 9, 27, 81, 240]` days).
- `ai.js` Gemini: key, model discovery, retries, cache, panel, drawer, inline cards, chat.
- `gemini-voice.js` Gemini speech and its player controls.
- `listen.js` read-aloud engine (`readText`, listen bar) with device-voice fallback and reader state events.
- `readaloud.js` content-only text extraction, the speaker buttons, auto-decoration of cards.
- `readbar.js` the floating mini-player.
- `sync.js` gist sync with a safe merge.
- `views/fun.js` Fact of the moment and the morning brief.
- `views/voicetest.js` `#/voice` diagnostics page.

**Gemini integration details:**
- The key lives only in the browser (`localStorage`, never synced or committed).
- Requests use the OpenAI-compatible endpoint first (`/v1beta/openai/...`, Bearer token), then the native `generateContent` endpoint (`x-goog-api-key`) as fallback.
- It lists the models the key can use, ranks them (newest Flash-Lite first for reliability), and **keeps trying other models across up to three rounds** if one is busy, slow or retired. 20-second timeout per request.
- Answers are cached per model and prompt (up to 400). A calls-today counter is shown.
- Every action sends **only the text of the item on screen**, never the whole page.

**Voice details:** text is split into sentence chunks. Gemini speech models (names containing `tts`) are discovered from the key's model list. Audio comes back as base64 PCM at 24 kHz and is played through the Web Audio API. If Gemini voice is unavailable or fails, `speechSynthesis` is used, with a retry on the default voice if nothing starts within three seconds. The offline "studio" voice was removed because it ran too slowly on typical machines.

**Sync details:** a private gist described "Perspicacity sync" holds `perspicacity.json`. Each device needs one GitHub token (gist scope only), kept in `localStorage` key `pp.sync`. Merge rules: numbers take the max, booleans OR, lists union (by `id`), dates take the later one, and `answers` and `checks` merge position by position. `settings` stay per device.

**Storage keys:** `perspicacity.v1` (progress), `pp.gemini.*` (key, model, model list, speech models, cache, usage, reply length), `pp.sync`, `pp.flagged` (reported AI bits), sessionStorage `pp.bitsMode`.

---

## 6. The daily automation

**Workflow:** `.github/workflows/daily.yml`, every day at 01:15 UTC, also runnable by hand. It is capped at 15 minutes. The repo is public, so Actions are free.

1. **Refresh feeds:** `node tools/fetch-feed.mjs` pulls the 127 YouTube channels (with a 30-minute length limit) and the 49 RSS feeds into `data/feed.json`. `RSS_ONLY=1` refreshes articles only. Video length is read from the official YouTube Data API when a `YOUTUBE_API_KEY` secret is set, otherwise from the watch page; if a length cannot be read, the video is kept unless its title looks long-form, and the Bits player skips any video over 30 minutes at play time.
2. **Content factory:** `node tools/factory.mjs` (needs the `GEMINI_API_KEY` secret).
   - Asks Gemini for about 10 bits per field (4 sparks and 6 notes) for about 6 random fields.
   - A **second Gemini pass fact-checks** each batch; doubtful items are dropped.
   - **Deduplicates** against all existing content.
   - **Remixes** four existing papers or cases into new quizzes and analogies, using only their own text.
   - Turns the newest feed articles into bits, written from the text the feed already holds (Google Search grounding only for a few items without text).
   - Calls are **paced** (about 4 seconds apart) to respect the free tier; per-minute limits wait and retry once; a daily limit stops the run cleanly. Budget: **30 calls a night**.
   - Output: one small file per run, `data/generated/YYYY-MM-DD-<id>.json`, plus `data/generated/index.json` (`files`, `done`). The app loads the newest 60 files lazily.
   - Generated bits are tagged **AI-written** and have a **Report wrong** button.
3. **Save:** the commit step merges safely if the repo changed during the run, rebuilds the index, and pushes. The new bits are also saved as a downloadable workflow artifact (`generated-bits`, 14 days) as a safety copy.

**Rule:** do not push to the repo while a run is in progress.

---

## 7. Why this is valuable (the analysis)

### 7.1 It replaces a stack of separate tools
A video feed, a news reader, a flashcard app, an AI tutor, a read-aloud tool, a course, a word-of-the-day service, a journal and a quiz app are all one loop here, owned by the user and free.

### 7.2 It covers the whole learning cycle
| Stage | What covers it | Strength |
|---|---|---|
| Discover | Bits feed, Fresh tab, Wildcard, 49 feeds, the nightly factory | Very strong |
| Understand | Seven tutor actions on every card, full chat, papers, cases, demos, natural voice | Very strong |
| Remember | Recall questions, flashcards, spaced review, journal | Strong |
| Apply | Journal prompt (more planned) | Growing |
| Share | Planned | Open |

### 7.3 Coverage relative to other tool types
- **Algorithmic feeds:** better production variety, but optimised for attention. Perspicacity is user-chosen, finite per day, and built to help recall.
- **Flashcard apps (Anki):** more refined scheduling. Perspicacity makes cards from content already being read, with no deck building.
- **Read-later and RSS readers:** more feeds. Perspicacity turns them into short cards with audio, quizzes and a tutor.
- **Course platforms:** structured curricula and certificates. Perspicacity offers breadth, daily freshness and self-paced learning.
- **AI chat assistants:** open-ended conversation. Perspicacity places the tutor inside each card, scoped to that card's text.

### 7.4 Volume and time (assuming 40 minutes a day, 300 days a year)
| | 1 year | 3 years | 5 years |
|---|---|---|---|
| Hours | 200 | 600 | 1,000 |
| Full-time work weeks equivalent | 5 | 15 | 25 |
| Bits seen | 7,500 | 22,500 | 37,500 |

The nightly factory adds roughly 14,600 bits a year, over three times the hand-written stock, so supply stays ahead of the user's pace.

### 7.5 What the owner can expect, using their reported memory
At 22,500 bits over three years, with strong retention (roughly 65% durable, 25% familiar, 10% faint), that is about **14,600 durable items, around 860 per field.** That is roughly **three intro-course equivalents of precise knowledge in each of 17 fields**, comparable in breadth to a broad liberal-arts-plus-STEM degree, at intro-level depth. These are planning estimates that assume the owner's recall is as strong as described. A recall check in the app can measure the real rate.

### 7.6 Why breadth plus recall produces ideas
New ideas come from holding two concepts in mind at once. With 17 fields there are **136 pairs and 680 triples** of fields, 16 of which touch the owner's own deep-tech domain. Strong recall means both sides are available at the moment of connection, which is the usual bottleneck for cross-field insight.

### 7.7 Why it is differentiating in the age of AI
AI makes surface knowledge cheap, which makes **internalised knowledge more valuable.** People can only catch AI errors in things they actually know, only steer AI well with rich mental models, and only make leaps between fields with material already in their heads. Choosing sources also removes hidden influence from attention-optimised systems. A learner who owns and can tune their learning system, as the owner can here, has an unusually tight feedback loop.

### 7.8 Writing speed multiplies output
At 210 WPM typing, thinking and not typing is the limit. An hour a week of writing up ideas can produce roughly 150 syntheses a year and 450 in three years, around 135,000 words.

---

## 8. Design principles (keep these when changing things)

1. **The user controls sources.** No engagement-optimised recommender.
2. **Finite and calm.** Daily missions end. Nothing blocks content: no modal dead-ends, nothing covering text, no overlapping elements.
3. **Content-only audio.** Read aloud is a learning aid, not page narration.
4. **Every piece has a next step.** Tutor actions, quiz, chat, read aloud.
5. **Honest AI.** AI-written content is labelled, fact-checked by a second pass, sourced where possible, and reportable.
6. **Free and private.** Free tiers only, keys stay on the device, progress syncs through the user's own gist.
7. **Clean neutral dark theme with a teal accent. No purple.**
8. **Modern, uncluttered, smooth.** Crisp short animations; the sky background animation is kept.

---

## 9. Roadmap (where to take it next)

- **Apply and share layer:** "say it back" with Gemini critique, an idea vault, a daily "connect two ideas" prompt, a weekly use-it review, a "challenge this" counter-argument button, a weekly summary to send a friend.
- **Recall check:** sample old bits, measure real retention, and adapt review gaps automatically. Gate spaced review to bits the user keeps or gets wrong, with a daily cap, because reviewing every finished bit would reach about 125 reviews a day at 25 new bits a day.
- **More fields:** health, philosophy and design are lighter than the rest. Add physics, chemistry and materials, hardware and semiconductors, robotics, entrepreneurship, law and policy, and arts and literature. The factory's field list (`FIELD_NAMES` in `tools/factory.mjs`) is the place to add them, weighted toward thin fields.
- **Mechanism-first generation:** steer nightly bits toward causes and models over trivia.
- **Progress storage:** move large state to IndexedDB, cache generated speech on the device.
- **Fresh section and feed player:** a dedicated surface for live feeds.
- **More feeds:** add entries to `data/rss.json` (`title`, `url`, `field`, `site`, optional `kind` and `count`).
- **Optional:** a `YOUTUBE_API_KEY` secret for exact video lengths in the daily job.
- **Knowledge map:** a profile visual showing strengths and thin spots per field.

---

## 10. Working on the project (practical notes)

**Environment:** Windows, PowerShell and Git Bash. Some files use CRLF line endings, so edit with care.

**Commands:**
- Run locally: `python -I -m http.server 8790 --bind 127.0.0.1` then open `http://localhost:8790`.
- Validate content: `node tools/validate.mjs`. Rebuild the bundle: `node tools/build-index.mjs`.
- Syntax-check a module: copy it to a `.mjs` file and run `node --check` (there is no `package.json`).
- Offline factory test: `FACTORY_FAKE=1 node tools/factory.mjs` (then delete the test file in `data/generated/` and reset its `index.json` to `{"files":[],"done":[]}`).
- Refresh articles only: `RSS_ONLY=1 node tools/fetch-feed.mjs`.

**Caching quirk:** the service worker serves cached files. When shipping changes, bump `VERSION` in `sw.js` and the `?v=` query on the `css` and `app.js` links in `index.html`. Users may need to reload twice after a deploy.

**Never:** commit API keys or tokens (the Gemini key stays on the device), force-push, or push while the daily workflow is running. Ask before anything irreversible or outward-facing. `git push` can hang, so run it in the background and confirm with `git fetch` that `origin/main` matches.

**Other contributors:** an earlier Codex session added hundreds of sparks and terms (`data/sparks/terms*.json`), more timeline entries, and `tools/prune-feed.mjs`.

---

## 11. The short summary to hand to any AI

> Perspicacity is a free, installable, user-controlled learning engine. It mixes 4,400+ hand-written bits across 17 fields with 49 live feeds and a nightly AI factory (fact-checked, deduplicated, labelled), wraps every item in an AI tutor and a natural-voice read-aloud that reads only the content, and uses spaced recall to make it stick. It replaces roughly ten separate tools, covers discover, understand and remember very well, and is growing toward apply and share. The owner is a curious teenage founder with exceptional recall, using it as a hobby. Keep it modern, calm, uncluttered and honest, and talk to them directly and with energy.
