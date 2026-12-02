# Perspicacity

A daily, interactive tour of computing, built for phone and laptop: AI, security, systems, cloud, finance and the history of it all.

Each day gives you **one mission**: watch the day's videos inside the app, answer three recall questions, and write one line in your journal. Alongside that, each week brings:

- **a landmark paper**, told as a story, often with a small demo you can play with (Diffie–Hellman with paint, PageRank on a graph you draw, mining a toy Bitcoin block, and more), and
- **an investigation**: a real disaster (Knight Capital, CrowdStrike, the xz backdoor and others) told as a detective case, where you guess the root cause before seeing what happened.

Flashcards from everything you finish go into a swipe deck with spaced repetition. A map of computing lights up as you go.

## Using it
Open the site and add it to your home screen. Your progress stays on your device. To move it between phone and laptop, go to **Settings → Move progress between devices**.

## How it's built
- Plain HTML, CSS and JavaScript modules, with no build step. Hosted on GitHub Pages.
- Content is JSON in `data/`, written to the format in [`docs/CONTENT-SPEC.md`](docs/CONTENT-SPEC.md). Demos live in `demos/`.
- `node tools/validate.mjs` checks all content; `node tools/build-index.mjs` regenerates `data/index.json` after adding files.
- `node tools/yt.mjs search|check|channel` helps find and verify YouTube videos.
- A weekly GitHub Action (`.github/workflows/feed.yml`) pulls new uploads from the channels in `data/library/` into `data/feed.json`, which powers stay-current mode.

## Run locally
```
python -m http.server 8790
```
Then open http://localhost:8790.
