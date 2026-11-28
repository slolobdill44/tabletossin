# AGENTS.md

Guidance for every coding agent working in this repository (Claude Code, Devin, and lobster_dev's pipeline) and a good map for humans. `CLAUDE.md` just points here.

## Overview

Table Tossin' is a browser-based physics game: the player winds up a spatula ("whacker") and launches food off it, trying to land tosses on a diner table for points. The repo directory and main JS file are still named `hamhuckin` for historical reasons — the project was renamed but the filenames were not.

There is no build system — the game runs by opening `index.html` directly in a browser. The only npm dependency (`@neondatabase/serverless` in `package.json`) is for the Vercel serverless functions in `api/`, not the game itself.

## Running the Game

Open `index.html` in a browser. For local development with a server:

```
npx serve .
# or
python3 -m http.server
# or, to also run the api/ leaderboard functions locally:
vercel dev
```

Without the API running, the leaderboard silently falls back to localStorage — everything else is unaffected.

`CHEAT_MODE` at the top of `lib/hamhuckin.js` widens the table (and turns on wireframes) so the bonus/game-over flows can be exercised quickly. Keep it `false` in commits.

## Architecture

All game logic lives in `lib/hamhuckin.js`, wrapped in `gameStart()` (called by `<body onload="gameStart()">`).

**Physics engine**: Matter.js **0.11.1** (`lib/matter.js`, vendored) handles rendering, physics, and collision. `lib/decomp.min.js` provides concave-polygon decomposition used by `Bodies.fromVertices`. Beware of using newer Matter APIs — e.g. `Render.startViewTransform` does not exist in 0.11.1 (the game rolls its own, see zoom below).

**Canvas**: Fixed render size 1050×600 (CSS chrome assumes 602). The canvas background is transparent; the diner artwork (`.canvas-bg-diner`) and a flat freeze color (`.canvas-bg-flat`) are sibling DOM elements behind it, toggled via the `.frozen` class on `#canvas-wrapper`. `applyMobileScale()` scales `#canvas-wrapper` via CSS transform to fit the viewport (re-runs on resize / orientationchange).

**Engine speed**: `GAME_SPEED` (top of the file, next to `CHEAT_MODE`) is the master speed multiplier — 1 = real time, 2 = the classic shipped feel, fractional values fine, minimum 1. A `Runner` `afterUpdate` hook steps the engine the extra `runner.delta × (GAME_SPEED − 1)` per frame, chunked into steps no larger than `runner.delta` (keeps integration accuracy speed-independent, and refresh-rate independent — fixed 16.67ms steps would run iOS slow). The hook early-returns while `fallingHammo` is set.

### Game flow (levels)

Linear progression through `levels[]` — Level 1 Hamburger → Level 2 Fish → Level 3 Duck → Level 4 Toy Boat. Adding a level is one `levels[]` entry plus a matching `throwables` entry. Flow:

1. Title screen (`#title-screen`, artwork + Start button + `#title-goal-text` overlay copy).
2. `showLevelIntro(idx, …)` splash → `startLevel(idx)` (spawns state during the splash's `preReveal` so nothing flashes).
3. Play the level: `SHOTS_PER_LEVEL` (**7**) tosses.
4. Round end resolution (see below) → next level intro, or game-complete screen after the last level.

Cumulative `totalScore` is shown in the HUD and carried across levels. `window.sessionHighScore` tracks the best total ever, persisted to `localStorage` (`tableTossinHighScore`) via `updateHighScore()`. Level intros show the previous level's score and the running total (`showLevelIntro`'s `scoreLine`/`lastLevelScore` args).

### Key constants (top of `gameStart`)

- `SHOTS_PER_LEVEL = 7` — tosses per level
- `BONUS_THRESHOLD = 5` — scoring objects required at round end to enter bonus mode (a perfect round is NOT required)
- `BONUS_DELAY_MS = 2500` — timer between bonus shots
- `ZOOM_START_Y = 130`, `ZOOM_MAX = 2.2` — bonus camera zoom tuning

### Key game objects

- `whacker` — spatula-sprited paddle, pivoted at its left end
- `hammo` — the currently active projectile; `hammos[]` tracks every spawned shot for scoring/settling checks
- `landingPad` — compound static body (`tableTop` + `leftLeg` + `rightLeg`) via `Matter.Body.create({ parts: [...] })`; geometry derives from `TABLE_CENTER_X` / `TABLETOP_WIDTH`. Its parts have `friction: 1` on purpose — Matter resolves contact friction as min(A, B), so the object's own friction always governs landings.
- `throwables` — registry of objects (`burger`, `fish`, `rubberDuck`, `toyBoat`) with physics params, sprite, concave `vertices`, and per-throwable whacker tuning (`restAnchorY`, applied by `applyThrowableTuning`). Commented-out `ham` / `bowlingBall` entries are intentional dormant configs.
- **Two-phase friction**: each throwable has `friction` (launch feel — object vs. whacker) and `stackFriction` (grip on the table and on other pieces). `applyStackFriction` swaps a shot to `stackFriction` (all parts, plus a `frictionStatic` bump) the moment it leaves the launch area — nothing can reach the table without crossing that line, so the two are independently tunable.

### Whacker (single damped spring — NOT a constraint stack)

Two constraints only: `whackerPivot` (fixed left-end pivot) and `whackerReturn` (damped spring to `whackerReturnAnchor`). While input is held (`pullHeld`), the game loop lerps `whackerReturnAnchor` toward `whackerPulledAnchor`; on release the anchor snaps back to `whackerRestAnchor` and the spring fires the whacker. No constraints are added/removed at runtime. The loop also clamps upward rotation (soft brake near `-0.21` rad, hard stop at it) so a strong fire can't strand the whacker angled up.

**Power meter**: a canvas-drawn vertical POWER gauge left of the spatula (`POWER_METER = { x: 24, y: 80, w: 40, h: 230 }`, world coordinates). The game loop sets `whackerPullProgress` each engine step (0 at `whackerRestAnchor`, 1 at `whackerPulledAnchor`: the projection of `whackerReturnAnchor` onto that segment, clamped, and 0 when `pullHeld` is false; reset in `startLevel`). An `afterRender` listener draws it inside `startViewTransform`/`endViewTransform` (so it stays beside the whacker under bonus zoom): while `pullHeld` the displayed fill follows `whackerPullProgress` (green → yellow → red); after release it drains to empty over `POWER_METER_DRAIN_MS` (350 ms, wall clock) while the whacker itself still snaps back immediately. It is on screen and empty for the whole level, and skipped (fill reset to 0) when `gameOver`, `pickingNew`, `fallingHammo`, `awaitingBonusEndContinue` or `awaitingRoundEndContinue` is set or `#level-intro` is `.active`.

### Custom sprite rendering (concave bodies)

For throwables with concave `vertices`, `spawnHammo()` uses `Bodies.fromVertices`, which splits the body into parts. Matter would draw the sprite once per part, so per-part rendering is suppressed and the parent is tagged with `customSprite`; an `Events.on(render, 'afterRender')` listener draws each tagged hammo once at the parent centroid using `spriteCache`. All gameplay art is preloaded through the same cache at boot (`preloadArt`) so nothing pops in on the first toss. **Sprite art must assume the body's natural width/height** — no scaling at draw time. All custom-draw listeners (sprites, red circle, power meter) wrap their drawing in the local `startViewTransform`/`endViewTransform` helpers so they track the bonus zoom (Matter 0.11.1 resets the canvas transform before firing `afterRender`).

### Round-end resolution (in the `afterUpdate` game loop)

Each toss is counted the moment its hammo leaves the launch area (`x > 400 || y > 500`); all but the last shot immediately spawn the next hammo. After the last shot, once 2.5s have passed and `areAllHammosDone()`:

- `calcScore() >= BONUS_THRESHOLD` → enter **bonus mode**
- otherwise → `endLevel(score)`:
  - non-final level: `startRoundEndSequence` shows the `#round-end-screen` overlay ("press any key"), which advances to the next level intro
  - **final level: skips the round summary and goes straight to the game-complete screen**

Score = bodies inside `scoreBounds` (the table column, extended to y = −1200 so over-canvas stacks count) filtered to `position.y <= 700 && speed < 2`. `areAllHammosDone()` deliberately uses the same `speed < 2` threshold so the two agree (stacked bodies micro-jitter; tighter thresholds never settle).

**Score pops**: a slightly-transparent light green `+1` floats up when a piece first meets the scoring criteria for `SCORE_POP_SETTLE_TICKS` consecutive ticks (debounces landing bounces); a light red `-1` when a piece that scored drops below the tabletop (`_scored` + `position.y > 520` — position-based so wobbles don't flicker). Pops are canvas-drawn in world coordinates inside the view transform (they track the zoom) and aged by wall clock (they keep animating through the bonus-end freeze, alongside the red circle). Cleared in `startLevel`.

### Bonus mode

Entered when `BONUS_THRESHOLD`+ objects are scoring at round end. `lockBonusBaseline()` tags `_countedInBonus` on pieces that are actually ON the table — inside the score column **AND** above the tabletop (`y < 500`). Floor debris from pre-bonus missed shots stays untagged so it can't trip the fall detector (floor-resting pieces sit at y ≈ 545–565, inside the falling band, with jittering velocity; tagging them ended the bonus instantly). Every bonus-fired shot is additionally tagged `_bonusShot` at spawn, so **a bonus shot that misses the table also ends the bonus** — a miss can only reach the floor by falling through the detection band at speed, so it triggers on the way down rather than resting.

Bonus shots are awarded on a `BONUS_DELAY_MS` timer (HUD countdown) — shoot fast, forever, until a `_countedInBonus` or `_bonusShot` piece crosses the 530–602 band with `velocity.y > 1` (not `> 0`; resting bodies jitter). That triggers `startBonusEndSequence`:

1. `Runner.stop`, `.frozen` class (flat backdrop), red circle drawn around the falling object, HUD hidden.
2. After 500ms the `#bonus-end-screen` overlay appears ("An object fell off!"), waiting for click/tap/any key.
3. `advanceFromBonusEnd` clears the world, resets the zoom, banks the score, and routes to the next level intro or game complete.

**Camera zoom**: while in bonus mode the loop eases the render toward a zoom that keeps the settled stack top in frame (`getStackTopY`, ignoring bodies with `speed >= 2.5`). `applyZoom(z)` expands `render.bounds` (floor-anchored, horizontally centered, `hasBounds` toggled on only when z > 1) and applies a matching CSS transform to `.canvas-bg-diner` so the artwork stays in register. `#canvas-wrapper`'s background color shows at the exposed edges. Zoom resets in `startLevel` and `advanceFromBonusEnd`.

### Per-object score tracking

`runScores` (per run) and `bestScores` (all-time, persisted to `localStorage` under `tableTossinBestScores`, with in-memory fallback) are keyed by `throwableKey` and written via `recordLevelScore()` — called from `endLevel` and `startBonusEndSequence`. `showGameComplete()` renders them as one `.breakdown-card` per level on the ending screen.

### Leaderboard (server-backed, localStorage fallback)

Top-10 leaderboard on the game-complete screen (`.leaderboard-panel`, right column of `.ending-columns`), also viewable from the title screen (`#title-leaderboard-btn` opens an overlay reusing the same `renderLeaderboard` with its own list element). Names are arcade-style initials: letters/digits, uppercased, max 3 — normalized on submit client-side and again in `api/scores.js`, which additionally replaces denylisted combos with `AAA` (keep the two normalizations in sync). `submitLeaderboardName` closes the form synchronously before the async submit so double-clicks/held Enter can't create duplicate local rows. The UI only ever talks to two Promise-returning functions — `leaderboardLoad()` and `leaderboardSubmit(entry)`:

- **Online**: `leaderboardLoad` GETs `/api/scores`; `leaderboardSubmit` POSTs `{ token, name, score }` and swaps the caller's entry into the returned rows (matched by the `you` id) so the UI's reference-equality highlight works unchanged.
- **Fallback** (fetch missing/failed — offline, `file://` dev, backend down): the original localStorage list (`tableTossinLeaderboard`), which is also always written on submit so the fallback view stays current.

**Anti-cheat (session tokens + duration bound)**: `requestSessionToken()` POSTs `/api/session` at each game start (`startGameFromTitle` / `restartFromGameComplete`) and stores a one-time token. `api/scores.js` consumes the token atomically (one submission per game played, ≤ 2 h old) and rejects scores that are impossible for the elapsed time: minimum 12 s per run (`MIN_GAME_SECONDS`), max score = 21 base points + one point per 2.5 s (the bonus-shot timer, `BONUS_DELAY_MS`). Also per-IP rate limits and shape validation on both endpoints. `api/session.js` opportunistically prunes `sessions` rows older than `PRUNE_AFTER` (1 day) after each token insert; a prune failure is logged and never blocks the token. Keep `PRUNE_AFTER` well above the 2 h token validity in `api/scores.js`. Schema lives in `db/schema.sql`; the functions read `DATABASE_URL` (injected by the Neon integration on Vercel).

If the finished run's `totalScore` beats the cut (`scoreQualifies`), a name-entry form appears in the panel and the Play Again / Main Menu buttons are visibility-hidden until the player saves or skips (`awaitingNameEntry`); submitting shows the updated standings in place — no navigation. The panel stops click/touchend propagation (touchend does **not** preventDefault — the browser must still synthesize clicks for input focus and the Save/Skip buttons). The last-used name is prefilled from `tableTossinPlayerName`; the input auto-focuses on desktop only.

### Controls & input routing

- **Spacebar** (desktop) / **touch-hold** on `#canvas-wrapper` (mobile, `(pointer: coarse)`): sets `pullHeld`; release fires. The spacebar handler ignores input while `gameOver`/`pickingNew`/overlay-continue flags are set, so a key that dismisses an overlay doesn't also wind the whacker.
- A single document `keydown` listener handles "press any key" for the round-end/bonus-end overlays only, skipping repeats, cmd/ctrl/alt combos, and INPUT targets. Click/touchend equivalents are attached to each overlay element; their touch copy is swapped to "Tap…" by the inline `(pointer: coarse)` script in `index.html`.
- The game-complete screen is button-driven — no click-anywhere/any-key restart. **Play Again** (`restartFromGameComplete`) resets `totalScore`/`currentLevel`/`runScores`, requests a fresh session token, and routes to the level-1 intro; **Main Menu** (`returnToMainMenu`) does the same reset but re-shows the title screen. `sessionHighScore` and `bestScores` survive both. After a leaderboard submission the player stays on the screen viewing the updated standings.

### Audio

- An `AudioManager` singleton is defined in `lib/hamhuckin.js`. It lazily creates a Web Audio `AudioContext` on the first user gesture (via `unlock()`) and provides a `play(name)` method for three synthesized sound effects:
  - **launch** – played once per shot when the pull is released (`pullHeld` → `keyup`/`touchend`).
  - **land** – played each time a `+1` score pop is spawned (when a piece first meets the scoring criteria).
  - **bonus-miss** – played at the start of `startBonusEndSequence` when a bonus shot misses the table.
- The manager respects a muted flag. Mute state is persisted in `localStorage` under the key `tableTossinMuted` (`'1'` for muted). The flag is read when `AudioManager` is created.
- The HUD now includes a mute button (`.mute-btn`) inside a `#hud` container (added to `index.html`). Clicking the button toggles the mute flag, updates the button icon (`🔊` for unmuted, `🔇` for muted), updates its ARIA attributes, and calls `AudioManager.unlock()` to resume the audio context if needed.
- The mute button stops propagation of `touchstart`, `touchend`, `mousedown`, and `mouseup` events so it does not interfere with the game's pull input. It is hidden when the canvas wrapper has the `.frozen` class (e.g., during round‑end or bonus‑end overlays) via CSS.
- No additional audio files are added; all sounds are generated algorithmically with oscillators and noise buffers.

### Coordinate magic numbers

- `400` / `500` — x/y cutoffs: hammo has left the launch area (counts the shot)
- `1050` / `700` — x/y cutoffs: hammo is truly off-screen
- `TABLE_CENTER_X = 750`, `TABLETOP_WIDTH = 532` — table geometry; `scoreBounds` is the column above the tabletop, y from −1200 to 480
- `530`–`602` (moving down) — "falling off the table" band for the bonus-end trigger
- `120/490` — `whackerPulledAnchor` (max pullback); `325/32x` — rest anchor (y is per-throwable `restAnchorY`)
- `2500` — ms settle wait after the last shot before scoring the round

## Files

| File | Purpose |
|------|---------|
| `index.html` | Entry point; HUD, title screen, level-intro, bonus-end, round-end, ending screens |
| `lib/hamhuckin.js` | All game logic |
| `lib/matter.js` | Matter.js 0.11.1 physics/rendering (vendored) |
| `lib/decomp.min.js` | Polygon decomposition for `Bodies.fromVertices` (vendored) |
| `css/style.css` | All styling; Dosis + Bungee Inline fonts; `(pointer: coarse)` media query for mobile |
| `assets/hamburger.png`, `fish.png`, `rubber-duck.png`, `toy-boat.png` | Throwable sprites (one per level) |
| `assets/spatula.png` | Whacker sprite |
| `assets/tabletop.png`, `tableleg.png` | Landing pad parts |
| `assets/dinerandscore.png` | In-game diner backdrop (DOM element behind the canvas) |
| `assets/intro2.png` | Title-screen artwork (instructions baked in; goal copy is an HTML overlay) |
| `assets/ham.png`, `bowling-ball.png` | Dormant — referenced only by commented-out `throwables` entries |
| `api/session.js`, `api/scores.js` | Vercel serverless leaderboard endpoints (`api/_util.js` is shared, not exposed) |
| `db/schema.sql` | Postgres schema for the leaderboard (run once against the Neon DB) |
| `vercel.json` | Response headers (`nosniff`, `Referrer-Policy`, `no-store` on `/api`) |
| `.vercelignore` | Keeps internal notes and `db/schema.sql` out of the deployment |
| `package.json`, `pnpm-lock.yaml` | Deps for the `api/` functions only (`@neondatabase/serverless`) |
| `todo/`, `docs/` | Author notes |

## Working in this repo with lobster_dev

lobster_dev is Adrian's automated pipeline. It queues work as GitHub issues labeled `agent`, and routes each one: `route:devin` (anything that has to be seen or played) goes to Devin, `route:claude` (code-only work) goes to Claude Code.

- **Branches and PRs:** never push to `main` (it's protected; only Adrian merges). Claude tasks use `agent/YYYY-MM-DD-<slug>` branches, Devin uses `devin/<issue>-<slug>`. Put `Closes #<issue>` in the PR description. One focused change per PR.
- **Leaderboard data:** never post scores to the production leaderboard. Run the game as static files (the leaderboard falls back to localStorage) or use the PR's Vercel preview, which has its own Neon database branch.
- **Art:** coding agents don't draw sprites or SVG illustrations. New art comes from lobster_dev's Artist (Gemini, pixel-art style matching `assets/`). Sprites must match the body's natural width/height (see Custom sprite rendering).
- **Playtests:** only when a change affects how the game plays or looks (physics, controls, scoring, levels, HUD, layout, art). Play the affected parts plus one normal level, on desktop (1366×768) and, for layout or controls, a touch phone viewport (390×844). Docs, server-only code and invisible refactors don't need one.
- **Mirrored constants:** if `SHOTS_PER_LEVEL`, `BONUS_DELAY_MS` or the level count change, update the mirrored constants in `api/scores.js` in the same PR.
- **Don't change** `.github/`, `vercel.json` or `db/schema.sql` in agent PRs; schema or dashboard changes are written up as step-by-step instructions for Adrian instead.
- **Keep this file current:** when a change alters architecture, mechanics, levels, constants or conventions described here, say so in the PR. lobster_dev updates AGENTS.md after merges (those AGENTS.md‑only PRs are reviewed and merged automatically).

### Game rules decided by Adrian

- A bonus shot that misses the table ends the bonus (deliberate rule, 2026-10-23).
