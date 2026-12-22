# Perspicacity

A daily, interactive tour of computing, built for phone and laptop: AI, security, systems, cloud, finance and the history of it all.

Each day gives you **one mission**: watch the day's videos inside the app, answer three recall questions, and write one line in your journal. Alongside that, each week brings:

- **a landmark paper**, told as a story, often with a small demo you can play with (Diffie–Hellman with paint, PageRank on a graph you draw, mining a toy Bitcoin block, and more), and
- **an investigation**: a real disaster (Knight Capital, CrowdStrike, the xz backdoor and others) told as a detective case, where you guess the root cause before seeing what happened.

Between missions there is **Bits**, a feed of thousands of short cards (sparks, stories, videos, rabbit holes, live feeds), and **Reels**, the same feed one full-screen card at a time. Play has daily games (Connections, Timeline drop, Incident commander, Field bosses) next to the arcade.

Flashcards from everything you finish go into a swipe deck with spaced repetition. A map of computing lights up as you go.

## Using it
Open the site and add it to your home screen. Your progress stays on your device. To move it between phone and laptop, go to **Settings → Move progress between devices**.

## How it's built
- Plain HTML, CSS and JavaScript modules, with no build step. Hosted on GitHub Pages.
- Styles: `css/app.css` holds tokens and base; `css/layout.css` continues in sections (components, layout, bits, reader, games, responsive). `css/feel.css` holds press feedback, quick motion, loading placeholders and the command palette (with `js/feel.js`). `css/looks.css` holds every look: tokens, type, background patterns and the picker. Feature styles have their own files (reels, recap, lightbox, selection, desk, crossword).
- Content is JSON in `data/`, written to the format in [`docs/CONTENT-SPEC.md`](docs/CONTENT-SPEC.md). Demos live in `demos/`.
- `node tools/validate.mjs` checks all content; `node tools/build-index.mjs` regenerates `data/index.json` and the per-section content files in `data/parts/` (one per section, loaded only by the pages that need them) after adding files.
- `node tools/yt.mjs search|check|channel` helps find and verify YouTube videos. `node tools/check-tracks.mjs` asks YouTube whether every track video still plays.
- A weekly GitHub Action (`.github/workflows/feed.yml`) pulls new uploads from the channels in `data/library/` into `data/feed.json`, which powers stay-current mode.

## Run locally
```
python -m http.server 8790
```
Then open http://localhost:8790.

## Tests

`npm install` once, then `npm test` opens every page at 360, 768 and 1280 px and in every look, and fails on page errors, console errors, pages that never load, or sideways scrolling. It runs on every push (`.github/workflows/test.yml`). Locally you can use an installed browser instead of downloading one: `PW_CHANNEL=msedge npm test` (or `chrome`). `npm run test:quick` checks the main tabs at phone width only.
