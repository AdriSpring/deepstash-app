# Deepstash Learning

A personal, single-user, swipe-card spaced-repetition quiz app. Plain
HTML/CSS/vanilla JS, no backend, no build tooling, no npm dependency chain.
Installable as a PWA (Add to Home screen) and fully usable offline after the
first load — all review scheduling runs in the browser.

See `C:\Users\user\Adrian Vault\05 - Resources\Learning Plan.md` for the
background, book lists, and the research behind the spaced-repetition
schedule used here.

## How it works

- **Cards** live in `cards/*.json`. Each file is an array of objects:
  ```json
  { "question": "...", "answer": "...", "explanation": "...", "source": "atomic-habits" }
  ```
  `source` is used both as the "which book/deck is this from" tag and as the
  value the deck filter dropdown groups by.

- **`cards/manifest.json`** lists every deck filename. It is NOT hand-edited —
  regenerate it with:
  ```
  python scripts/build-manifest.py
  ```
  Run this any time a card file is added to or removed from `cards/`, then
  commit and push. `app.js` and `sw.js` both read this manifest at runtime, so
  nothing else needs to change when a new deck lands.

- **Review state** (per-card last-seen date, interval step, next-due date)
  lives entirely in the browser's `localStorage` — there is no server and no
  database. Schedule on a correct answer: intervals of **1, 3, 7, 14, 30
  days**, advancing one step each time it's gotten right. A missed card resets
  to the front of that list (due again tomorrow). This matches the "Method"
  section of the Learning Plan note.

- **Offline / installable**: `sw.js` precaches the app shell (HTML/CSS/JS/
  icons/manifest) plus every deck file listed in `cards/manifest.json`, so the
  whole app works with zero network after the first visit. `manifest.json` is
  the PWA manifest (name, icons, standalone display, dark slate theme) that
  lets Chrome on Android offer "Add to Home screen."

## Project layout

```
index.html        quiz UI (question -> reveal -> Got it / Missed it)
styles.css         dark theme, mobile-first
app.js             deck loading + spaced-repetition engine + swipe/tap/keyboard input
manifest.json       PWA manifest
sw.js              service worker (offline cache, reads cards/manifest.json)
icons/             placeholder PNG icons (32/180/192/512) + gen_icons.py that made them
cards/             one JSON file per deck/book + manifest.json (generated)
scripts/
  build-manifest.py   regenerates cards/manifest.json — run after adding a deck
  test-schedule.js    node sanity test for the spaced-repetition math
```

## Testing locally

No install needed beyond Python (already on this machine) to serve static
files, since `fetch()` of local JSON needs an actual HTTP server (not
`file://`):

```
cd deepstash-app
python -m http.server 8777
# then open http://127.0.0.1:8777/index.html in a browser
```

Spaced-repetition math sanity check (no browser needed):

```
node scripts/test-schedule.js
```

This was also verified against the real app logic in an actual Chromium
browser (via Playwright) during development: revealing a card, tapping
"Missed it" set that card's `nextDue` to tomorrow in `localStorage`; tapping
"Got it" on a fresh card advances it the same way on first exposure, but on a
card that already has review history, a miss resets it to the 1-day step
while a hit advances to the next step — so the miss's `nextDue` is always
sooner, which is the one hard requirement for this to count as spaced
repetition. The service worker was confirmed to register, go active, and
precache every shell file plus the sample deck (checked via
`caches.open(...).keys()` in-browser).

## Adding a new deck

1. Drop `cards/<book-name>.json` in, following the schema above.
2. `python scripts/build-manifest.py`
3. Commit, push. GitHub Pages redeploys automatically (see below). The app
   picks it up next time it's opened with a connection (or immediately if
   you bump `CACHE_VERSION` in `sw.js` — otherwise existing installs keep the
   old cached deck list until the browser's periodic SW update check runs).

## Deploying to GitHub Pages

This repo deploys via the GitHub Actions workflow in
`.github/workflows/deploy.yml`, which publishes the repo root straight to
GitHub Pages on every push to `main`. No build step — it just uploads the
static files as-is. To redeploy after a change: commit and push to `main`;
check progress with `gh run list` / `gh run watch`, and the live URL is shown
under the repo's Settings -> Pages (also printed by `gh api
repos/AdriSpring/deepstash-app/pages`).

## Known rough edges / not yet done

- Real on-phone "Add to Home screen" install has not been tried (Adrian's S24
  isn't linked yet) — the manifest/service-worker setup is standard and
  should work, but it's untested on an actual device.
- Only `cards/sample.json` (4 hand-written cards) ships so far; the real book
  decks land whenever the content-extraction track produces
  `cards/<book>.json` files — just run `build-manifest.py` and push.
- Icons are solid-color placeholders with a blocky "D" (generated by
  `icons/gen_icons.py`, no image library needed) — fine to replace with real
  art later; nothing else needs to change if you keep the same filenames.
