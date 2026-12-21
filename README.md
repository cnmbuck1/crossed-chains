# Wordlock (formerly Crossed Chains) — CNMBUCK Studios

Portrait word puzzle: place word tiles where arrow chains cross so every arrow reads as a familiar phrase or compound.

## Run

```sh
npm install
npm run dev        # local server; open on a phone on the same network with `npx vite --host`
npm run build      # dist/index.html, one self-contained file
npm run dict       # rebuilds src/dict.gen.ts from the phrase lists in data/
npm run generate   # regenerates levels 21+ (src/levels.gen.ts) and levels-review.md; -- --count 280 --seed 7
npm run verify     # checks every puzzle has exactly one solution
npm run check-orb  # checks src/brand/cnmbuck-orb.ts against the brand repo checksum
```

## Layout

- `data/*.txt` — the phrase lists ("left: right _right" per first word; `_` = two words, `-` = hyphenated). `core.txt` is read first and wins on spelling. `not-answers.txt.list` holds real phrases the generator must not use in an answer (they are still accepted when a player tries them).
- `src/dict.ts`, `src/dict.gen.ts` — the shared dictionary. Every link accepts every phrase in it that can sit on that link.
- `src/puzzles.ts` — the 20 handmade levels, then the generated ones expanded from `src/levels.gen.ts` and the board shapes in `src/templates.ts`.
- `scripts/generate-levels.ts` — fills a shape with answer-grade phrases, adds decoys that fit some arrows, keeps a board only if it has exactly one answer under the full dictionary, and grades it with a player-like solver (look-ahead steps and starting ambiguity) into Easy / Medium / Hard / Expert. Writes `levels-review.md` for skimming.
- `src/daily.ts`, `src/daily-boards.ts` — Daily Chain: the seven-board pilot schedule (stable ids `daily-YYYY-MM-DD`), one shared rollover at 08:00 UTC (midnight Pacific), per-board records (first full Check, help/hints, active time, first completed result), on-time streaks, the spoiler-free share card and challenge links (`?c=daily-…`). Add `?now=2026-12-21T18:00:00Z` to move the clock when testing; `?play` skips the home screen.
- `scripts/smoke-daily.mjs` — the build sheet's daily checks (two devices, rollover, first check after undo/reset/reopen, hint + first check, share with and without time, challenge links, paused clock). `node scripts/smoke-daily.mjs dist/index.html /tmp/shots 375 548`
- `src/hints.ts` — the hint wallet (5 to start, +1 per 5 first-time solves). `requestMoreHints` is the hook for a purchase flow; in the prototype it adds 5 for free.
- `src/ads.ts` — rewarded ads. On iPhone, Google AdMob **test** ads (Google's sample app ID in `ios/App/App/Info.plist` and sample rewarded unit in `ads.ts`; swap both and set `TEST_ADS = false` before release). Rewarded ads (one more Check, or a hint) and a between-levels interstitial on every third "Next puzzle". On the web, a simulated 5-second ad (`?adsec=0` skips the wait, `?noads` skips the between-levels ad).
- Misses: every level allows two wrong Checks for free, shown as X's at the top of the board that turn red. Checking a combination already tried shakes the board and says "Already tried" without costing a miss. The third wrong Check locks the board (its marks stay hidden) until the player watches an ad or spends a hint for one more Check, or starts over (board cleared, misses reset; hinted words stay). Daily Chain has no miss limit. `scripts/misses.mjs` tests this, Clear board and ads for hints.
- `src/logic.ts` — link and board evaluation, and the brute-force solution enumerator used by `npm run verify`.
- `src/main.ts` — UI: tap-to-place, drag-and-drop, undo, clear, Check, Help, Hint (locks one correct word), solve sheet, local save/resume, launch screen.
- `src/brand/cnmbuck-orb.ts` — the Cnmbuck Orb, copied unchanged from cnmbuck1/cnmbuckstudios-brand (checksum file beside it).
- `src/brand/orb-wordmark.ts` — the brand repo's Orb wordmark example, no longer used: Wordlock keeps the Orb out of its wordmark and launch screen (the Orb belongs to another line of games).
- `src/brand/art.ts` — launch screen and app icon drawn with the kit.
- `art/` — exported app icon (1024, opaque) and launch image (1290×2796). Re-export with `node scripts/render-art.mjs dist/index.html art`.
- `scripts/smoke.mjs` — plays every level in a phone-sized headless Chrome and checks the one-screen criteria (no scrolling, nothing covered, arrows, padding, one-line labels) in empty, partial, wrong and solved states. `node scripts/smoke.mjs dist/index.html /tmp/shots 375 548`

Saved progress lives in localStorage under `crossed-chains:v1` (the old name is kept so existing saves carry over).

## iPhone app (TestFlight)

`ios/` is a Capacitor project that wraps `dist/index.html`. `npm run ios:sync` builds the game and copies it in; `npm run ios:assets` redraws the app icon and launch image. Uploads run from GitHub Actions → **Upload to TestFlight**. One-time Apple setup and secrets: [docs/TESTFLIGHT.md](docs/TESTFLIGHT.md).

Tests: `node scripts/smoke.mjs dist/index.html <dir> 375 548` (every level), `scripts/smoke-daily.mjs`, `scripts/acceptance.mjs` (iPhone layout checks; a 5th argument of 1.3 approximates larger text).
