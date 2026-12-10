# New content types for Bits and Reels

Proposal, December 2026. Goal: the For you mix and Reels should never feel like the same three cards on repeat, and more of it should be reading and stories beyond AI.

## What exists today (the baseline)

| Kind (`b.type`) | Source | Bits card | Reels card |
|---|---|---|---|
| `spark` | `data/sparks/*.json` (hand) + factory | fact + 3-option quiz | `sparkCard` quiz |
| `card` | flashcards from tracks and papers | flip card | `flashCard` |
| `story` / `gstory` | `data/stories/` (hand) / factory | swipe slides + check question | `storyCard` |
| `case` | `data/investigations/` + factory `gcase` | poster, opens `#/case/` | `posterCard` |
| `paper` | `data/papers/` | poster, opens `#/paper/` | `posterCard` |
| `toy` | `data/playground/` | poster, opens `#/toy/` | `posterCard` |
| `video` | shorts, tracks, feed | poster + player | `videoCard` |
| `wiki` | `data/wiki/` + live Wikipedia summary | rabbit-hole brief | `textCard` inset image |
| `article` | `data/feed.json` (RSS), Wikipedia featured feed | headline + summary | `textCard` (image / word variants) |
| `moment` / `otd` | `data/timeline.json`, `data/onthisday.json`, Wikipedia on-this-day | year + event | `textCard` with year |
| `long` | `data/longreads.json` | hook, why, take-aways | `textCard` + reader |
| `note` | factory (Myth vs fact, Word origin, Number, Analogy...) | AI text note | `textCard` glyph |

What the mix lacks: **people**, **places**, **art**, **data you can see**, **things you decide** (opinions, tradeoffs), **everyday objects**, and **interaction that is not a multiple-choice quiz**. Myth vs fact, word origins and numbers exist only as plain AI notes hidden in the AI-made tab, with no interaction.

## How a new type plugs in (same for all of them)

1. Data: `data/<type>.json` or `data/<type>/<batch>.json`, listed in `tools/build-index.mjs` so it lands in `data/parts`, validated in `tools/validate.mjs`, documented in `docs/CONTENT-SPEC.md`.
2. Pool: one line in `buildPool()` in `js/views/bits.js` (`out.push({ type, id: '<prefix>:' + id, field, ... })`), a weight in `weave()`, mood rules in `MOOD_OK`, `estSecs`.
3. Bits: a `case` in `render()` using `shell()`, so save / read-aloud (`contentText` of `.bit-body`) / ask / reader come free.
4. Reels: `ICON`, `labelOf`, `titleOf`, and either a dedicated card builder in `build()` or the generic `textCard`; add to `TEXTY` / `AUTO` / `VISUAL`.
5. Live-API types: fetch in `extras()` like `wikiToday()`, cached per day in `sessionStorage`, failing silently to nothing.
6. Factory types: a new shape in `clean()` in `tools/factory.mjs`, a prompt, and the fact-check pass.

Effort: **S** = data + a renderer that reuses an existing card (half a day). **M** = a new interactive card in both Bits and Reels, or a live API. **L** = new visual machinery (charts, maps) or a large hand-written corpus.

---

## The ideas

### People and stories

**1. Lives (mini-biographies)** · M · hand-written, factory later
- Bits: portrait (Wikipedia thumbnail by exact title), name and years, a one-line "known for", then 4 short slides: the beginning, the turning point, the work, the twist people forget. Ends with "One thing to steal from their life".
- Reels: full-bleed portrait on blur, name huge, the turning point as the caption; Read opens all slides.
- Source: `data/lives/<batch>.json`, portraits from the Wikipedia summary API (already used by `wikiSummary`). Mix of famous and unsung (Hedy Lamarr, Srinivasa Ramanujan, Rosalind Franklin, Mary Seacole, Norman Borlaug, Katherine Johnson, Ignaz Semmelweis, Ada Lovelace...).
- Why: people are the most story-shaped content there is, and there are none in the feed today.

**2. Born today** · S · Wikipedia on-this-day API (`/feed/onthisday/births`, same endpoint family already used)
- Bits: "Born on 10 December" with photo, name, year, the one line Wikipedia gives, link to a Lives card if one exists.
- Reels: portrait full-bleed, year in big type, like the existing `otd` card.
- Why: free, fresh every day, human, and it costs one fetch. A natural on-ramp to Lives.

**3. Object stories (the biography of an everyday thing)** · S · hand-written, factory later
- Bits: story slides about the zip, the barcode, the shipping container, the paperclip, the QR code, the tin can, the pencil: who needed it, the failed versions, the moment it clicked, how it took over.
- Reels: big object glyph or Wikipedia photo, title "The zip took 20 years to work", slides in the reader.
- Source: `data/objects/*.json`, reuse the `story` shape and `storyBit` / `storyCard` with a different label and icon.
- Why: everyday things, not AI; stories the owner can retell at dinner.

**4. Quote with context** · S · hand-written (extends `data/quotes.json`)
- Bits: the quote large, who said it, then a "The story behind it" fold: when, where, what was going on, and whether it is misattributed ("Einstein never said this").
- Reels: quote full-screen in big serif on the field colour, tap for the context.
- Why: quotes alone are wallpaper; the context makes them a story. The "misattributed" ones are a nice surprise.

### Places and maps

**5. Where in the world?** · M · REST Countries API (no key) + hand-written place stories
- Bits: a country or city silhouette (inline SVG from a small bundled outline set, or the flag from REST Countries), three guesses; the reveal gives one surprising fact and a "why it is like that" line (geography explains history).
- Reels: silhouette centred on dark, guess buttons; reveal flips to the fact.
- Source: `data/places.json` (hand: 40 places with a story each), live stats (population, capital, languages) from `restcountries.com/v3.1/alpha/<code>`.
- Why: maps and geography are completely missing; guessing is a new interaction.

**6. Map story** · L · hand-written + a small SVG world map
- Bits: one map with a highlighted route or region and 3-4 captioned steps (the Silk Road, the Panama Canal shortcut, where undersea cables land, the Spice route, how the Mongols moved).
- Reels: the map fills the card; each tap advances the highlight and caption.
- Why: shows *why* history happened where it did. Larger build because it needs map drawing.

### Art, images, culture

**7. Art of the day** · M · Art Institute of Chicago API (no key, CORS, public-domain IIIF images)
- Bits: the painting, title, artist, year, then "Look closer": 3 things to notice (hand-written for a curated list) or the museum's own description.
- Reels: full-bleed image like the existing Picture of the day card (`has-full`), double-tap to zoom.
- Source: a curated list of artwork ids in `data/art.json` with our own "look closer" notes, images and credits fetched live (`api.artic.edu/api/v1/artworks/<id>`).
- Why: real, beautiful, human-made; the image cards are already the most striking Reels.

**8. Guess the year** · M · Wikimedia Commons / Wikipedia images, hand-picked
- Bits: an old photo (a street, a computer room, a shop window), a slider from 1850 to 2020; scoring by how close. The reveal tells the story of the picture.
- Reels: photo full-bleed, slider at the bottom.
- Why: a new interaction (estimate, not choose) and history that you look at rather than read.

**9. Page one (first lines of classics)** · M · Gutendex / Project Gutenberg (no key, public domain)
- Bits: the opening paragraph of a classic, "Which book is this?" with 3 options, then a short "why it lasts" and a link to read the whole thing free.
- Reels: the text in large book type on paper colour.
- Source: hand-picked list with the paragraph stored in `data/firstlines.json` (fetching whole books live is too heavy).
- Why: reading for its own sake; literature is absent.

### Language

**10. Word journeys (etymology chains)** · S · hand-written
- Bits: a word, then its route drawn as chips: *salary* ← Latin *salarium* ← *sal* (salt) with one line per hop, plus a "cousins" row (salad, salami, saline).
- Reels: the word huge, the chain animating in one hop at a time.
- Why: currently only a plain AI note; a chain is visual, memorable and hand-checkable.

**11. Untranslatable words** · S · hand-written
- Bits: *Kummerspeck* (German, "grief bacon"), the literal meaning, the real meaning, a sentence using it.
- Reels: the word full-screen with the literal translation underneath; like the Word of the day card.
- Why: short, delightful, about people and cultures.

### Science and everyday things

**12. Myth or fact?** · S · hand-written, factory later
- Bits: a bold claim ("You lose most heat through your head"), two big buttons Myth / Fact, then the verdict, the real story in 2-3 sentences and a source.
- Reels: the claim fills the card; swipe-style Myth / Fact buttons; a stamp animation on reveal.
- Why: a different interaction from the 3-option quiz, satisfying to get right, and good myths are stories about why people believed them.

**13. Why does...? (everyday science)** · S · hand-written
- Bits: a question you never thought to ask ("Why is the sky dark at night if there are infinite stars?"), a "Think first" pause, then the answer with one picture or analogy.
- Reels: the question alone on the card; tap reveals the answer (a two-beat card).
- Why: curiosity hooks with a built-in pause; science without jargon.

**14. Explain it three ways** · M · factory (Gemini), fact-checked
- Bits: one idea (inflation, vaccines, black holes, compound interest) with a three-step toggle: like I'm 5 / like I'm 15 / like an expert.
- Reels: the 5-year-old version on the card; the toggle sits in the caption.
- Why: same topic, three depths; good for the "learn" side without being a quiz.

**15. The planet right now** · S · USGS earthquake feed (no key, CORS)
- Bits: "In the last 24 hours the Earth had 312 earthquakes; the biggest was M5.8 near...", plus one line on why plates move.
- Reels: big live number on a dark card with a pulsing dot.
- Why: live, real data that changes every visit. Optional extras later: ISS position, solar activity.

### Numbers, money, data

**16. Number of the day** · S · hand-written
- Bits: one huge number ("8 minutes 20 seconds"), what it is (how old the sunlight you see is), then one scale comparison to make it feel real.
- Reels: the number fills the screen, the meaning fades in after a beat.
- Why: already liked as an AI note kind; giving it its own visual card and hand-checked data makes it shine.

**17. Chart of the day** · L · Our World in Data grapher CSVs / World Bank API (no key)
- Bits: "Guess first": the line drawn up to 1950, you drag where you think it goes, then the real line reveals (child mortality, solar price, literacy, life expectancy). One paragraph explains the curve.
- Reels: the chart full-card; draw-your-guess on touch.
- Source: `data/charts.json` with the chosen series stored (snapshotted at build time so it works offline); OWID for the data.
- Why: data you can see and predict; corrects pessimistic intuitions; very different from text.

**18. Then and now prices** · S · hand-written
- Bits: "A loaf of bread in 1970 cost..." guess with a slider, reveal the real price and what it is in today's money, plus what changed (inflation vs productivity).
- Reels: big price tag card, slider.
- Why: money and everyday life, with a hands-on guess.

**19. Would you rather? (tradeoffs)** · S · hand-written
- Bits: two options with real numbers ("£1,000,000 today, or 1p doubled every day for 30 days?", "a 4-day week at 80% pay or 5 days at full pay?"), you pick, then the maths or the research on what people actually choose and regret.
- Reels: the card splits into two halves, tap a side.
- Why: decisions instead of facts; money and life lessons hidden in a game.

### Opinion and thinking

**20. Two sides (debate card)** · M · hand-written, factory later
- Bits: a real question ("Should cities ban cars from the centre?"), the strongest case for, the strongest case against, what the evidence says, then "Where do you stand?" with a saved vote.
- Reels: left / right halves for the two sides; swipe through the arguments; vote at the end.
- Why: thinking, not memorising; teaches steel-manning; adds a social-science thread.

**21. Thought experiments** · S · hand-written
- Bits: the trolley problem, Theseus's ship, the Chinese room, Newcomb's box: the setup as a short story, "What would you do?", then what philosophers argued.
- Reels: the setup as a two-slide story with a choice.
- Why: story-shaped philosophy; owner likes the investigation format and this is its cousin.

**22. Tiny puzzles (lateral thinking)** · S · hand-written
- Bits: a short riddle or lateral-thinking puzzle, "Show a hint", "Show the answer".
- Reels: the puzzle on the card, two reveal taps.
- Why: play mood gets something other than a quiz; quick.

### Formats around existing content

**23. Visual timeline** · M · hand-written (reuse `data/timeline.json` style)
- Bits: a horizontal scrubbable timeline of 5-8 moments on one theme (the history of the lightbulb, money from shells to stablecoins, writing from clay to keyboards), each a year dot that opens a caption.
- Reels: drag along the bottom to move through time; the caption and image change.
- Why: a whole story arc at a glance; reuses the moment content style.

**24. Book in five ideas** · M · hand-written, cover from Open Library (no key)
- Bits: cover, title, author, then five one-line big ideas and "who should read it"; links to the library entry.
- Reels: the cover full-bleed on blur, ideas in the reader.
- Source: `data/books.json`; covers `covers.openlibrary.org/b/isbn/<isbn>-L.jpg`. Can start from the books already in `data/library/*.json`.
- Why: reading recommendations that teach something even if you never open the book.

**25. Podcast pick** · S · hand-written (from `data/library/*.json` podcasts, `start` episodes)
- Bits: show artwork, the episode to start with, why it is good, minutes, play link.
- Reels: artwork full-bleed, caption with the hook.
- Why: listening is a different mode; the data half exists already in the library.

---

## Ranked shortlist (build first)

Ranked by variety added × fit with what the owner loves (stories, reading beyond AI) ÷ effort.

| # | Type | Effort | Source | Why first |
|---|---|---|---|---|
| 1 | **Lives** (mini-biographies) | M | hand-written + Wikipedia portraits | People are missing entirely; the most story-shaped format |
| 2 | **Myth or fact?** | S | hand-written | New interaction, satisfying, each myth is a mini story |
| 3 | **Object stories** | S | hand-written, reuses story slides | Everyday things, not AI; cheap because the renderer exists |
| 4 | **Art of the day** | M | Art Institute of Chicago API + our notes | Real, beautiful, human-made; great full-bleed Reels |
| 5 | **Where in the world?** | M | hand-written + REST Countries | Maps and geography are missing; guessing is new |
| 6 | **Number of the day** | S | hand-written | Big visual card; already popular as an AI note |
| 7 | **Two sides** (debate) | M | hand-written | Opinion and thinking instead of facts |
| 8 | **Quote with context** | S | hand-written (extends quotes.json) | Quotes become stories; misattributions are fun |

Close runners-up: Born today (S, nearly free), Would you rather (S), Word journeys (S), Chart of the day (L, high impact).
