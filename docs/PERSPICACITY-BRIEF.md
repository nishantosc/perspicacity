# Perspicacity: the brief

*Updated 2026-12-07. A short, feature-level overview for anyone (human or AI) picking up the project.*

---

## What it is

A **personal learning engine** built by its owner for their own curiosity. It is a free, installable web app (phone and laptop) that turns **hand-picked sources, live feeds, a nightly AI content factory and a built-in AI tutor** into a daily loop of short, rememberable pieces called **bits**. No recommendation algorithm: the owner chooses every source. Anything can be listened to, explained, deepened, quizzed or chatted about, and finished items come back later so they stick.

**Why:** learn from sources you control instead of attention-optimised feeds, stay broadly curious, and keep what you learn. It is a hobby, built for enjoyment.

## The owner (how to work with them)

Curious teenage founder of a deep-tech startup, very strong memory, fast typist. Wants modern, minimal, uncluttered UI, no overlaps, no purple, natural voice, and screens that fit dynamically. Talk to them directly, with energy, specific and honest. Don't hedge, lecture or impose productivity framing. Always verify on the real live site before saying something works.

---

## What is in it

- **4,400+ hand-written bits** across **17 fields**: sparks (fact plus quiz), stories, rabbit holes, short videos, flashcards, landmark papers as stories, investigations (real disasters as detective cases), toys and games, and 100 timeline moments.
- **374 daily missions** across 21 tracks, plus a curated library of books, podcasts, blogs, talks and 127 YouTube channels.
- **49 live feeds** (NASA, Merriam-Webster Word of the Day, Atlas Obscura, Smithsonian, Nautilus, Finshots, Ars Technica, arXiv, TechCrunch and more).
- **A nightly AI factory** that adds 30 to 55 new bits a night, fact-checked by a second pass, de-duplicated, labelled as AI-written, with a Report button. It now also writes **Connections**: one bit linking two facts from different fields (its own section in AI-made).

## The experience

**Navigation:** a slim floating dock (Today, Bits, Reels, Learn, Play, You), a slim top bar, and a floating ✦ Ask Gemini button. Dock and button slide away while scrolling down.

**Today:** one daily mission (Watch, Recall, One line). Finishing the day is never blocked. Includes a morning brief.

**Bits (the main feed)** has four main tabs, **For you, Fresh, Review and Saved**, and a **More** sheet for Watch, Read, Images, Words, Stories and AI-made. One toolbar holds the goal ring, Topics and a ⋯ menu (text size, contrast, layout, Browse, Wildcard, Random video, Open in Reels, Desk mode). A **mood switch** (Quick, Deep, Play) reshapes the feed:
- *For you* is the original mix, with today's **Fact of the moment** pinned first as a normal card and the latest Word of the Day.
- *Fresh* has the live feeds, newest first, in sections. *AI-made* holds everything the factory wrote, in topic sections. *Images* holds NASA and picture-of-the-day items. *Words* holds word-of-the-day items.
- Every card has Save, Read aloud, Ask Gemini, open full screen, and **Got it**. Tapping Got it removes the card from your feed, and it returns later as a spaced review. Cards you skip stay as "Still waiting for you".
- After Got it, **Don't review** keeps a bit out of review for good (undo is one tap; Settings shows how many and can bring them all back). Review cards also have **Stop reviewing**.
- **Topics** filter: narrow any tab to one or several of the 17 fields, with live counts. Remembered on the device.
- **Daily goal ring** next to the title (5 to 30 bits, tap to change): fills as you tap Got it, celebrates with confetti and +15 XP. Three Got its in quick succession show a **Combo** counter. Flashcards flip over like real cards.
- **Wikipedia today** (in Fresh, plus the featured article in For you): today's featured article, picture of the day, In the news, and the most-read articles, human-written and fresh daily, a counterweight to the AI-made tab.
- **Two layouts:** Grid (several columns, cards pack with no gaps) and Focus, a **card stack**: drag right for Got it, left for Later, with Undo (← → and U on a keyboard). Cards are calm: one kind line, the title, a short meta line; actions show on hover or long press.
- **Browse and search** to jump to any section; a Wildcard and Random video for serendipity.

**Reels (#/reels):** one card at a time, full screen, flick up for the next. Same pool, reviews, saves, topics and mood as Bits, so a card finished in Reels is finished in Bits. Each kind gets its own full-screen look (big sparks with pill answers, 3D flashcards, huge years, stories with segment bars, muted autoplay videos with only one live player). Scrolling is native scroll-snap, so the feed always follows the finger and never locks; a wheel notch or trackpad flick moves exactly one card, and swipes that start on the rail or top bar move the feed too. The same **categories as Bits** sit along the top (For you, Fresh, Review, Saved, Watch, Read, Images, Words, Stories, AI-made), each with an end card when you've seen it all. **Moods** reshape it: Quick keeps only short cards, Deep keeps long reads with more text per card in a book face and no games, Play keeps quizzes and gradable flashcards with a brain game every few cards and an answers-in-a-row streak. **Autoplay** (A) moves on after each card's reading time without marking anything finished. Nothing is marked finished just for being seen: a **Got it** button on the rail (or G) finishes a card in both Reels and Bits, with Undo, and answering a spark or grading a flashcard counts too. **Read** opens any text card in the full-screen Bits reader over a blurred background. Timeline drop appears in the feed once a day. A checkpoint every 10 cards shows what you learned; a brain game every 15. Keys: ↓ J Space next, ↑ K back, G got it, A autoplay, S save, M mute, L listen, Enter open, Esc exit. Settings has a Reels section, including "Start the app in" Today, Bits or Reels and an optional session reminder.

**Rabbit holes, in the app:** every Wikipedia rabbit hole has a short brief written for the card: a hook, a few plain paragraphs, key points, words to know and a question to go deeper. The feed shows the hook and first paragraph; the reader shows the rest. Wikipedia stays one tap away ("Explore on Wikipedia"). Briefs live in data/wiki/*.json and stay out of the bundle; a field's file loads when its brief is needed.

**Daily games (Play):** **Connections** (16 terms, 4 hidden groups, 4 mistakes, the same grid on every device), **Timeline drop** (drag 5 events into order, scored by distance), **Incident commander** (all 47 cases as on-call decisions with a debrief against what really happened; also linked from each case page) and **Field bosses** (a 10-question finale per track). The arcade adds **Spot the scam** and **Logic rush**.

**AI answers:** every Gemini answer opens in one answer reader: a measured, readable column with real headings and lists, read aloud, copy, follow-up questions, and a close button that is always in reach (✕, Esc, Back, tap outside or swipe down).

**Full-screen reader:** tap a card to open it over a darkened, blurred background. A fixed bottom bar always stays reachable, with previous, next, Got it, read aloud and settings. It offers reading themes, fonts, spacing, a focus mode, fit-to-screen text and a two-column mode, plus progress and time left. Swipe or use keys to move between cards.

**Looks:** switch the whole app from the palette icon in the top bar or in Settings. Fourteen looks, and every one has its own structural background (the drafting-grid idea from Blueprint, done for all of them), its own type, a slow light layer and fine film grain: **Sky** (living time-of-day sky over a faint star chart, the default), **Obsidian** (black lacquer, gold guilloché, a slow sheen, serif headings), **Blueprint** (drafting grid, compass circles and construction lines), **Neon grid** (synthwave sun over a moving grid floor), **Nebula** (violet star dust and a turning galaxy), **Aurora** (northern lights over a starfield), **Deep sea** (sonar rings, caustics and bubbles), **Ember** (honeycomb forge with rising sparks), **Forest** (topographic map and fireflies), **Terminal** (phosphor dot grid and scanlines, mono type), **Mono** (dot matrix and a drifting spotlight), **Studio** (bright frosted pastel light), **Paper** (dotted journal page) and **Dune** (wind ripples under a low sun). The same pattern textures every Reels card, and each tile in the picker is a live miniature of its background. **Each look also sounds like itself:** tap and answer sounds and the background music change with it (Obsidian an electric piano, Neon a synthwave arpeggio and pulse, Deep sea waves, Ember crackle, Forest crickets and birds, Dune desert wind, Terminal chip bleeps, and so on); picking a look plays its signature phrase. Turning off look sounds in Settings brings back the Sky sounds and time-of-day music. A "Surprise me with a look" button picks one at random; the choice is remembered and applied instantly with no flash.
**Feels instant:** every control reacts the moment you press it; page changes take about a sixth of a second; a slow page shows its shape straight away; the next page starts loading as your finger lands on its link; content is split by section so each page downloads only what it needs; progress saves are batched; phones skip the costly blur on cards. **Ctrl+K or /** opens a command palette that jumps to any page, game, field, look, paper or case. On phones, swipe sideways between the main tabs and pull down on Bits for fresh picks. Removing something (a saved bit, a glossary word, your settings, your progress) shows an **Undo** button, and answers, wins and level-ups come with a matching vibration.

**Ask Gemini (the tutor):** on every card: explain simpler, deep dive (a full article), latest developments, quiz me, why it matters, go deeper, go sideways. Choose reply length, continue any answer in a full chat with memory, copy or listen. It automatically tries other models if one is busy. The key stays on the owner's device only.

**Read aloud:** a natural Gemini voice (device voice as fallback) that reads **only the content**, with a mini-player for pause, speed and stop on any page. Every read-aloud control (Listen bars, card speakers, the mini-player, Reels, Gemini answers) has a voice chip that opens one **voice picker**: studio voices (Gemini's natural voices, with a Connect prompt if there is no key) and the best voices on the device, with a preview on tap and reading speed. Press and hold (or right-click) any speaker button for the same picker. One choice applies everywhere. While anything is being read aloud, the screen stays on (Screen Wake Lock), so a long listen isn't cut off when the phone would dim and lock; it lets go on pause or stop, and can be turned off in the picker or Settings → Listen mode.

**Design pass:** the Ask Gemini button is a small round button (it opens into "Explain selection" when text is selected) and is hidden on phones, where the top bar has Ask. On phones the Listen bar is one tidy row (play, back, next, voice), and when it sticks to the top the text fades under it. In Reels each look's art stays at the top of the card and fades behind the words (Neon's sunset sits on its horizon above the headline). On laptops (1100 px and wider) the tabs are a labelled side rail and Today has two columns: the mission on the left, greeting, streak and this week's extras on the right. Every quiz answer gets the same feedback: a right pick pulses, draws a check and bursts, with the XP rising from it; a wrong pick shakes and the right answer lights up with a check.

**Listening like a podcast:** studio voices play as ordinary audio, so they keep going with the screen locked or the app in the background, and show on the lock screen and notification with play, pause, next and previous (headphone buttons work too). **Listen to this feed** (the headphones button in Bits) reads every bit back to back with next and previous in the mini-player, and picks up where you stopped. A **sleep timer** (moon button in the mini-player, or the voice picker) stops reading after 15 to 60 minutes. Studio speech you have heard is kept on the device, so it replays instantly and offline, and the next item is fetched while the current one plays. Device voices can't play with the screen locked; that is a browser limit.

**Reels read aloud:** like sound on a reel. The speaker in the Reels top bar (or V) turns on reading every card aloud as it opens, and mutes it again; autoplay waits for the voice to finish. Settings → Reels → Read aloud: on, muted, or off (hides the speaker).

**Learn, Play, You:** tracks, papers, cases, library, timeline, toys and arcade, recall deck, progress map and settings.

**Sync:** progress, saved bits and journal sync across devices through a private GitHub gist.

---

## All features, at a glance

**Daily learning**
- **One mission a day** with a finish line: **Watch** (a hand-picked video), **Recall** (three questions on what you learned), **One line** (a journal sentence in your own words). Finishing is never blocked.
- **374-day curriculum** across **21 tracks**, in any order you choose, with 527 short explainer videos (about 20 minutes at most) and 751 flashcards. Tracks play by themselves: sit back, and the next day starts after a short pause with one optional question. Once the tracks are done, each weekday brings fresh content from one field (the stay-current rotation).
- **Morning brief** from Gemini, once a day, plus a daily **spark** (fact and quiz) and **Fact of the moment**.
- **Streaks, levels and XP**, **35 achievement badges** (first step, a week in, centurion, scholar, detective, sharp eye, tinkerer, total recall and more), and **weekly quests**. Little chimes, optional calm music that follows the time of day, and a welcome screen with a greeting and quote. All can be switched off.

**Learn**
- **Tracks:** pick one, press play and watch. Chapters, days and your progress are on one page.
- **Landmark papers** told as stories, many with a small demo to play with.
- **Investigations:** 47 real disasters as detective cases. Name the root cause and see how close you were.
- **Library:** 151 books, 56 podcasts, 101 blogs, 72 talks and 127 YouTube channels, searchable.
- **Timeline** of 100 moments in technology and ideas.
- **Journal:** your daily lines, searchable and synced.

**Play**
- **Arcade:** Spark blitz (60-second quick-fire), True or false, Guess the year, Root-cause rapid, each with a personal best, and **Head to head**: two players pass one device, take turns on questions from the same field (or everything mixed), and score 10 per right answer plus up to 10 for speed, with a hand-over screen so nobody sees the other's question, a winner screen and a shareable result.
- **Labs end with Explain it back:** after every lab you write what it showed in your own words, then tick the key ideas you covered (or ask Gemini for kind feedback). Explanations go to your journal. New lab: **Guess the next word**, a tiny language model whose every chance you can see, with a temperature dial.
- **This day in tech:** a hand-checked moment from tech and science history for every day of the year, pinned near the top of Bits and Reels.
- **Playground:** 19 interactive toys that teach by playing.
- **Achievements** wall.

**Remember**
- **Recall deck:** flashcards from everything you've learned, with spaced review and a configurable session size.
- **Your map:** progress across fields, showing strengths and thin spots.
- **Review tab** in Bits for anything due again.

**Bits (the feed):** four tabs plus More, moods, Got it to clear cards, Save, a Browse search, Wildcard and Random video, Grid or the Focus card stack, a selection toolbar (define, save to glossary, quote, ask), a picture lightbox, and the full-screen reader. Today's Fact of the moment is pinned first.

**Reels:** the whole feed as a full-screen, one-card-at-a-time flick, with checkpoints and gentle session limits.

**Also:** a weekly **crossword** built from what you learned, a personal **glossary** that turns into flashcards, daily, 3-day and weekly **recaps**, **desk mode** (a calm full-screen slideshow for a spare screen), a daily notification and a home-screen widget, a calendar feed of science and tech dates, and sound palettes that match each look.

**Gemini tutor on every card:** explain simpler, deep dive, latest developments, quiz me, why it matters, go deeper, go sideways. Pick the reply length, chat with memory, copy or listen. It keeps trying other models automatically if one is busy.

**Read aloud:** natural Gemini voice with device-voice fallback, content only, with a mini-player on every page, plus a voice test page.

**Looks and comfort:** fourteen looks, each with its own patterned background, type and sound (Sky, Obsidian, Blueprint, Neon grid, Nebula, Aurora, Deep sea, Ember, Forest, Terminal, Mono, Studio, Paper, Dune), a living animated background you can turn still or off, text size and contrast controls, light and dark themes that follow the sky, the device or your choice, reduced-motion support, and glass-style cards that stay readable.

**Yours everywhere:** installable on phone and laptop, works offline for the core app, syncs progress, saved bits and journal across devices through your own private gist, and keeps your keys only on your device.

**Always fresh:** 49 live feeds (including Word of the Day with audio, NASA and Smithsonian), 127 YouTube channels with a length limit, and a nightly AI factory adding 30 to 55 fact-checked, labelled bits a night.

---

## Why this works

**It puts you in charge.** Most people learn from whatever a feed decides to show next. Here you chose every source, nothing is tuned to keep you watching, and daily missions have a finish line.

**Compared with the usual ways to learn**

| | Algorithmic feeds | News apps | Wikipedia rabbit holes | **Perspicacity** |
|---|---|---|---|---|
| Who decides what you see | A system you can't inspect | Editors and trends | Your next click, plus hype | **You** |
| Optimised for | Watch time | Clicks | Nothing in particular | **Your understanding** |
| Ever ends | No | No | No | **Yes** |
| Helps you remember | No | No | No | **Yes: recall, flashcards, spaced review** |
| Go deeper on demand | Search again | Follow links | Follow links | **One tap: deep dive, simpler, latest, quiz** |
| Reads aloud, content only | Autoplay | Sometimes | Rarely | **Yes, natural voice** |
| Shows where it came from | Often unclear | Usually | Citations | **Source links, AI labels, Report button** |
| Your data | Collected | Collected | Mostly anonymous | **Yours, synced through your own private gist** |
| Cost | Your attention | Often paywalled | Free | **Free tier of everything** |

**What it does for you**
1. **Keeps your mind your own:** you decide what goes in, which matters over years.
2. **Gives every card a next step:** hear it, simplify it, deepen it, quiz yourself, chat, or go sideways. Curiosity gets a path, not a dead end.
3. **Builds recall, not just familiarity:** testing yourself beats rereading, and spacing beats cramming. Both are built in.
4. **Feeds idea-making:** 17 fields side by side is the raw material for connecting ideas that rarely meet.
5. **Makes you good in conversation:** after a few months you carry stories, numbers and frameworks into most talks.
6. **Fits how you like to learn:** read, listen, watch, play or chat. Mixing them makes ideas easier to hold.
7. **Built to be read:** a full-screen reader with reading themes, fonts, focus mode and two columns, plus Grid and Focus layouts.
8. **Feels like yours:** fourteen looks, each with its own background, type and music, and a fresh Fact of the moment each day that you clear with Got it.

**Built on proven ideas:** retrieval practice, spaced repetition, curiosity gaps (predict, then reveal), dual coding (hearing while reading) and interleaving (mixing fields).

**Compounding (an illustration, not a promise):** a week builds the habit, three months is about 2,000 bits and most fields met, a year is about 9,000 bits and faster learning of new subjects, three years is about 27,000 bits of a wide base you chose yourself.

**Honest about the limits:** great YouTube explainers, books and long papers go deeper than short bits, so the app uses the best of them and sends you onward. AI-written bits can occasionally be wrong, so each is fact-checked by a second pass, labelled and reportable.

**Getting the most from it:** do a handful a day and stop when you like; tap Go sideways when something sparks you; say ideas back in your own words; follow the best bits into a book or paper; report anything that looks wrong.

---

## Principles to keep

1. The user controls sources; no engagement-optimised recommender.
2. Finite and calm: nothing blocks content, nothing overlaps, no clutter.
3. Content-only audio.
4. Every piece has a next step (tutor, quiz, chat, listen).
5. Honest AI: labelled, fact-checked, reportable. AI bits live only in the AI-made tab.
6. Free and private: free tiers only, keys stay on the device, never in the repo.
7. Modern, minimal, readable in every look; teal accent in the default look, no purple; the sky animation stays.
8. Dynamic screen fitting is the key: it should look right on any phone or laptop.

## Where it is going

- **Apply and share:** say-it-back with critique, an idea vault, daily "connect two ideas", weekly recall check, a "challenge this" button.
- **Smarter review:** measure real retention and adapt review gaps; keep reviews to what the owner wants.
- **More fields:** physics, chemistry, hardware, robotics, entrepreneurship, law, arts; mechanism-first nightly bits.
- **Optional polish:** a "Not interested" tap to retire cards for good, cached speech, a knowledge map showing strengths and thin spots per field.

## Practical rules

- Hosted free on GitHub Pages; changes go live after a push. After a deploy, reload twice (cached app).
- Never commit API keys or tokens. Don't push while the nightly job is running. Confirm every push actually reached the live site.
- Detailed technical notes live in the code and in earlier versions of this file.

---

## One-paragraph summary

> Perspicacity is a free, installable, user-controlled learning engine. It mixes 4,400+ hand-written bits across 17 fields with 49 live feeds and a fact-checked nightly AI factory, wraps every item in an AI tutor and a content-only natural-voice read-aloud, offers a distraction-free full-screen reader, two layouts and five looks (including a black-and-white minimal one), and uses a "Got it" plus spaced review loop to make learning stick. Keep it modern, calm, uncluttered and honest, and talk to the owner directly and with energy.
