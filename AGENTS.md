# AGENTS.md

Guidance for every coding agent working in this repository (Claude Code, Devin, and lobster_dev's pipeline) and a good map for humans. `CLAUDE.md` just points here.

## Overview

Table Tossin' is a browser‑based physics game: the player winds up a spatula ("whacker") and launches food off it, trying to land tosses on a diner table for points. The repo directory and main JS file are still named `hamhuckin` for historical reasons — the project was renamed but the filenames were not.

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

**Viewport meta tag**: `index.html` now contains a single `<meta name="viewport" content="width=device-width, initial-scale=1">` in the `<head>`. This tag is required for correct mobile scaling; duplicate or conflicting viewport tags must not be added.

## Architecture

All game logic lives in `lib/hamhuckin.js`, wrapped in `gameStart()` (called by `<body onload="gameStart()">`).

**Physics engine**: Matter.js **0.11.1** (`lib/matter.js`, vendored) handles rendering, physics, and collision. `lib/decomp.min.js` provides concave‑polygon decomposition used by `Bodies.fromVertices`. Beware of using newer Matter APIs — e.g. `Render.startViewTransform` does not exist in 0.11.1 (the game rolls its own, see zoom below).

**Canvas**: Fixed render size 1050×600 (CSS chrome assumes 602). The canvas background is transparent; the diner artwork (`.canvas-bg-diner`) and a flat freeze color (`.canvas-bg-flat`) are sibling DOM elements behind it, toggled via the `.frozen` class on `#canvas-wrapper`. `#canvas-wrapper` now has an explicit `height: 602px` and its background uses the CSS variable `--diner-bg` (instead of a hard‑coded hex), ensuring the backdrop fully covers the canvas height. A thin wood‑colored 2 px border and a soft drop‑shadow are applied to `#canvas-wrapper`; `box-sizing: content-box` keeps the 1050×602 content area exact, so the frame sits outside without affecting gameplay layout. `applyMobileScale()` scales `#canvas-wrapper` via CSS transform to fit the viewport (re‑runs on resize / orientationchange).

**Layout constraints**: On screens at least 1050 px wide and 602 px tall, `#canvas-wrapper` is limited to `max-width: 100vw` and `max-height: 100vh`. This prevents layout shifts on desktop while leaving mobile scaling to `applyMobileScale()`.

**Engine speed**: `GAME_SPEED` (top of the file, next to `CHEAT_MODE`) is the master speed multiplier — 1 = real time, 2 = the classic shipped feel, fractional values fine, minimum 1. A `Runner` `afterUpdate` hook steps the engine the extra `runner.delta × (GAME_SPEED − 1)` per frame, chunked into steps no larger than `runner.delta` (keeps integration accuracy speed‑independent, and refresh‑rate independent — fixed 16.67ms steps would run iOS slow). The hook early‑returns while `fallingHammo` is set.

### Test hooks (exposed for JSDOM unit tests)

The game now creates a `window.__TEST__` namespace (if not already present) and attaches the following members for test harnesses:

- `restartGame` – a function that invokes the internal `restartFromGameComplete()` routine, resetting the run and showing the level‑intro screen.
- `quitToTitle` – a function that invokes `returnToMainMenu()`, returning the player to the title screen.
- `endLevel` – a function that invokes `endLevel(score)`, allowing tests to trigger the round‑end flow with a supplied score.
- Read‑only getters `totalScore` and `currentLevel` on `window` that expose the current run score and level index. These are defined via `Object.defineProperty` and are **read‑only**; tests can read them but must not assign to them directly.

These hooks are only intended for automated tests (see `test/restart-quit.test.js` and `test/level-intro-score.test.js`) and have no effect on normal gameplay. Agents should preserve this block when refactoring `lib/hamhuckin.js`.

### Game flow (levels)

Linear progression through `levels[]` — Level 1 Hamburger → Level 2 Fish → Level 3 Duck → Level 4 Toy Boat. Adding a level is one `levels[]` entry plus a matching `throwables` entry. Flow:

1. Title screen (`#title-screen`, artwork + Start button + `#title-goal-text` overlay copy).
2. `showLevelIntro(idx, …)` splash → `startLevel(idx)` (spawns state during the splash's `preReveal` so nothing flashes).
3. Play the level: `SHOTS_PER_LEVEL` (**7**) tosses.
4. Round end resolution (see below) → next level intro, or game‑complete screen after the last level.

Cumulative `totalScore` is shown in the HUD and carried across levels. `window.sessionHighScore` tracks the best total ever, persisted to `localStorage` (`tableTossinHighScore`) via `updateHighScore()`. **The HUD now displays this all‑time high score in a `.hud-high-score` element (value inside `.hud-high-score-value`), rendered by `renderHudHighScore()` on game start and whenever a new high score is saved.** Level intros show the previous level's score and the running total (`showLevelIntro`'s `scoreLine`/`lastLevelScore` args). **The two score display `<div>` elements in the level‑intro overlay now have stable IDs:** `level-intro-prev-score` (previous level's score) and `level-intro-total-score` (running total), enabling reliable DOM selection in tests and scripts.

... (rest of the file unchanged) ...
