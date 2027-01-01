# AGENTS.md

Guidance for every coding agent working in this repository (Claude Code, Devin, and lobster_dev's pipeline) and a good map for humans. `CLAUDE.md` just points here.

## Overview

Table Tossin' is a browser‑based physics game: the player winds up a spatula ("whacker") and launches food off it, trying to land tosses on a diner table for points. The repo directory and main JS file are still named `hamhuckin` for historical reasons — the project was renamed but the filenames were not.

There is no build system — the game runs by opening `index.html` directly in a browser. The only npm dependency (`@neondatabase/serverless` in `package.json`) is for the Vercel serverless functions in `api/`, not the game itself.

**HTML language**: The `<html>` element must include `lang="en"` (exactly once) to satisfy accessibility and localization best‑practice.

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

**Canvas**: Fixed render size 1050×600 (CSS chrome assumes 602). The canvas background is transparent; the diner artwork (`.canvas-bg-diner`) and a flat freeze color (`.canvas-bg-flat`) are sibling DOM elements behind it, toggled via the `.frozen` class on `#canvas-wrapper`. `#canvas-wrapper` now has an explicit `height: 602px` and its background uses the CSS variable `--diner-bg` (instead of a hard‑coded hex), ensuring the backdrop fully covers the canvas height. No wood‑colored border is applied; only a soft drop‑shadow remains on `#canvas-wrapper` (the `box-sizing: content-box` still keeps the 1050×602 content area exact).

**Mobile scaling update**: For viewports narrower than **500 px**, the canvas spans the full viewport width and is vertically centered in the viewport (top and bottom margins are equal). The body side padding is removed, a matching bottom padding equal to the header height is added, and `align-items` is set to `center`. In `applyMobileScale()` the scale factor `s` is still forced to `innerWidth/1050` when `innerWidth < 500`. The rotate hint is now positioned absolutely below the canvas (`#canvas-frame .rotate-hint`) so it does not affect the vertical centering. On mobile the `#canvas-frame` element is set to `position: relative` to contain the absolute hint.

**Layout constraints**: On screens at least 1050 px wide and 602 px tall, `#canvas-wrapper` is limited to `max-width: 100vw` and `max-height: 100vh`. This prevents layout shifts on desktop while leaving mobile scaling to `applyMobileScale()`.

**Engine speed**: `GAME_SPEED` (top of the file, next to `CHEAT_MODE`) is the master speed multiplier — 1 = real time, 2 = the classic shipped feel, fractional values fine, minimum 1. A `Runner` `afterUpdate` hook steps the engine the extra `runner.delta × (GAME_SPEED − 1)` per frame, chunked into steps no larger than `runner.delta` (keeps integration accuracy speed‑independent, and refresh‑rate independent — fixed 16.67ms steps would run iOS slow). The hook early‑returns while `fallingHammo` is set.

### Test hooks (exposed for JSDOM unit tests)

The game now creates a `window.__TEST__` namespace (if not already present) and attaches the following members for test harnesses:

- `restartGame` – a function that invokes the internal `restartFromGameComplete()` routine, resetting the run and showing the level‑intro screen.
- `quitToTitle` – a function that invokes `returnToMainMenu()`, returning the player to the title screen.
- Read‑only getters `totalScore` and `currentLevel` on `window` that expose the current run score and level index. These are defined via `Object.defineProperty` and are **read‑only**; tests can read them but must not assign to them directly.
- **`releaseShot`** – a function used by rapid‑release tests; it forces the current hammo to be marked as not yet counted and moves it out of the launch area, causing the toss‑decrement logic to run again.
- **`tossesLeft`** – a getter that returns the current internal `shotCount` (remaining tosses). This mirrors the HUD counter for test verification.

These hooks are only intended for automated tests (see `test/restart-quit.test.js`) and have no effect on normal gameplay. Agents should preserve this block when refactoring `lib/hamhuckin.js`.

### Rotate hint (mobile portrait)

A UI element `<div id="rotate-hint" class="rotate-hint" aria-live="polite" hidden>Rotate your device to landscape for the best experience</div>` is injected **after** `#canvas-wrapper` in `index.html`. It appears only on narrow portrait screens (height > width **and** `innerWidth < 500`). The element is hidden by default (`hidden` attribute) and toggled each time `applyMobileScale()` runs (on load, resize, and `orientationchange`). It uses `pointer-events: none` so it does not interfere with game controls.

The hint is styled via `.rotate-hint` in `css/style.css` as a **fixed, centered card** that fully obscures the game canvas and welcome sign with a solid dark backdrop:

- `position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);`
- `z-index: 1000;`
- `box-shadow: 0 0 0 200vmax #1a110b;` (solid backdrop covering the whole viewport)
- `background: #281c14;` (solid dark background, no longer semi‑transparent)
- `padding: 14px 18px; border: 2px solid #8b5e3c; border-radius: 12px;`
- `color: #fff8e8;`
- Font: `'Dosis', sans-serif`, size 18 px, weight 600, line‑height 1.3, `text‑wrap: balance`.
- A rotating arrow added via `::before` with content "\21BB" (unicode clockwise open circle arrow), sized 32 px and colored `#ffae3d`.
- `[hidden]` selector sets `display: none`.

The element has `aria-live="polite"` so screen readers announce its appearance.

**Note:** The previous duplicate `#rotate-overlay` and `#rotate-prompt` elements have been removed. Agents must not re‑introduce those elements; only the single `#rotate-hint` should be used.

Agents must preserve the markup order, the `hidden` attribute handling, and the CSS class names when modifying layout or adding new elements.

### Key constants (top of `gameStart`)

- `SHOTS_PER_LEVEL = 7` — tosses per level
- `BONUS_THRESHOLD = 5` — scoring objects required at round end to enter bonus mode (a perfect round is NOT required)
- `BONUS_DELAY_MS = 2500` — timer between bonus shots
- `ZOOM_START_Y = 130`, `ZOOM_MAX = 2.2` — bonus camera zoom tuning
- `HAMMO_MAX_BLADE_U = 60` — maximum distance (in world units) a hammo may travel along the whacker blade while `pullHeld`; this guard caps the hammo’s centre to keep it attached and prevents false toss counting during long pulls.

### Key game objects

- `whacker` — spatula‑sprited paddle, pivoted at its left end
- `hammo` — the currently active projectile; `hammos[]` tracks every spawned shot for scoring/settling checks
- `landingPad` — compound static body (`tableTop` + `leftLeg` + `rightLeg`) via `Matter.Body.create({ parts: [...] })`; geometry derives from `TABLE_CENTER_X` / `TABLETOP_WIDTH`. Its parts have `friction: 1` on purpose — Matter resolves contact friction as min(A, B), so the object's own friction always governs landings.
- `floor` — invisible static body spanning the full 1050 px canvas width (x = 0..1050) just below the table (y ≈ 538), with `friction: 1`. It catches objects that roll off the right side; objects that fall below `y > 1500` are still removed from the physics world (see `OFFSCREEN_REMOVE_Y` in the code) to keep the simulation bounded.
- `throwables` — registry of objects (`burger`, `fish`, `rubberDuck`, `toyBoat`) with physics params, sprite, concave `vertices`, and per‑throwable whacker tuning (`restAnchorY`, applied by `applyThrowableTuning`). Commented‑out `ham` / `bowlingBall` entries are intentional dormant configs.
- **Two‑phase friction**: each throwable has `friction` (launch feel — object vs. whacker) and `stackFriction` (grip on the table and on other pieces). `applyStackFriction` swaps a shot to `stackFriction` (all parts, plus a `frictionStatic` bump) the moment it leaves the launch area — nothing can reach the table without crossing that line, so the two are independently tunable.

### Whacker (single damped spring — NOT a constraint stack)

Two constraints only: `whackerPivot` (fixed left‑end pivot) and `whackerReturn` (damped spring to `whackerReturnAnchor`). While input is held (`pullHeld`), the game loop lerps `whackerReturnAnchor` toward `whackerPulledAnchor`; on release the anchor snaps back to `whackerRestAnchor` and the spring fires the whacker. No constraints are added/removed at runtime. The loop also clamps upward rotation (soft brake near `-0.21` rad, hard stop at it) so a strong fire can't strand the whacker angled up.

**Attachment guard**: while `pullHeld` the hammo’s position along the blade is capped to `HAMMO_MAX_BLADE_U` (well short of the tip) to keep it attached to the whacker surface. This prevents the hammo from sliding off during a long pull and being counted as a toss prematurely.

**Idle cue**: a non‑physics DOM overlay (`#whacker`) is added as a sibling inside `#canvas-wrapper`. The element follows the whacker body’s position and angle each frame. When the player is not pulling (`!pullHeld`) and no overlay or end‑of‑round state is active (`!gameOver && !pickingNew && !awaitingRoundEndContinue && !awaitingBonusEndContinue`), the boolean `whackerIdle` becomes true and the class `whacker-idle` is toggled on the element, triggering a gentle pulse animation (scale 1.02↔0.98, 1.5 s, ease‑in‑out) and a faint glow. The animation respects `prefers-reduced-motion` and the element is marked `aria-hidden="true"` and `pointer-events:none` to stay out of the accessibility tree and not interfere with input.

**Power meter**: a canvas‑drawn vertical POWER gauge left of the spatula (`POWER_METER = { x: 24, y: 80, w: 40, h: 230 }`, world coordinates). The game loop sets `whackerPullProgress` each engine step (0 at `whackerRestAnchor`, 1 at `whackerPulledAnchor`: the projection of `whackerReturnAnchor` onto that segment, clamped, and 0 when `pullHeld` is false; reset in `startLevel`). An `afterRender` listener draws it inside `startViewTransform`/`endViewTransform` (so it stays beside the whacker under bonus zoom): while `pullHeld` the displayed fill follows `whackerPullProgress` (green → yellow → red); after release it drains to empty over `POWER_METER_DRAIN_MS` (350 ms, wall clock) while the whacker itself still snaps back immediately. It is on screen and empty for the whole level, and skipped (fill reset to 0) when `gameOver`, `pickingNew`, `fallingHammo`, `awaitingBonusEndContinue` or `awaitingRoundEndContinue` is set or `#level-intro` is `.active`.

**Numeric power readout**: a new HUD element `.hud-power-percent` shows the current pull strength as a percentage (0 %–100 %). It is an ARIA live region (`role="status"`, `aria-live="polite"`, `aria-label="Power level, redder = stronger"`) that announces the current pull strength as a percentage. The element updates in real‑time while pulling (using `whackerPullProgress`) and continues to follow the drained fill after release. It is shown/hidden under the same conditions as the canvas POWER meter (visibility toggled via the `.active` class, hidden when the game is frozen). On level start or when a level is skipped the readout resets to `0 %`.

### HUD plates

- **Center title plate** (part of the background image `assets/dinerandscore.png`) now displays the text **"Table Tossin'"**. Agents must not replace this asset with an older version that shows "Table Tosser".

- **Small tosses plate** `.hud-toss-plate` occupies the empty slot beneath the center sign. It is an absolutely‑positioned flex container (`108 × 17 px`) with:
  - background `#fff6e3`
  - border `2px solid #a3242b`
  - border‑radius `4px`
  - font `Bungee Inline`, size `10px`, colour `#000000c2`
  - contains an icon `.hud-toss-plate-icon` and a text span `.hud-toss-plate-text`.
  - The icon is a 13 × 13 px pixelated sprite (`assets/hud‑toss‑icon.png`).
  - The text shows the remaining tosses, e.g. `7 Tosses` (singular "Toss" when the count is 1).
  - The plate is hidden when `#canvas-wrapper` has the `.frozen` class (`#canvas-wrapper.frozen .hud-toss-plate { display: none; }`).

- **CSS override** for the icon (to counter the global `img` rule):
  ```css
  .hud-toss-plate .hud-toss-plate-icon {
    position: static;
    margin: 0;
    width: 13px;
    height: 13px;
    flex: none;
    image-rendering: pixelated;
  }
  ```

- **Synchronization logic**: `lib/hamhuckin.js` creates a `MutationObserver` on the existing `.hud-tosses-left-value` element. Whenever that value changes, the observer updates `.hud-toss-plate-text` to match, using the same singular/plural wording. **The sync now also clamps the count to a minimum of 0 before rendering, preventing any negative numbers from appearing on the plate.**

#### Mobile HUD layout (new)

- On screens **≤ 500 px** wide, all HUD text elements use a font size of `max(14px, calc(14px * var(--hud-unit)))`. This ensures legibility never drops below 14 px while still scaling with the canvas via the `--hud-unit` CSS variable set by `applyMobileScale()`.
- The following HUD elements are layered **above the canvas** with `z-index: 22` and have `pointer-events: none` so flying sprites never obscure them and player input reaches the game area:
  - `.score-text`, `.shots-text`, `.hud-level-progress`, `.hud-toss-plate`, `.hud-power-percent`, `.hud-total-high-score`, and their child label/value elements.
- The score display (`.score-text`) is narrowed to `width: 330px` on small phones so its right edge stays clear of the pause button.
- The HUD container margin is now scaled with the HUD unit: `#hud { margin-right: calc(8px * var(--hud-unit, 1)); }`. This keeps a consistent gap between the scoreboard and the pause button across device sizes.
- The toss‑plate dimensions also scale with the HUD unit to retain its visual proportion:
  - `left: calc(528px - 112px * var(--hud-unit, 1))`
  - `top: 150px`
  - `width: calc(112px * var(--hud-unit, 1))`
  - `height: calc(22px * var(--hud-unit, 1))`
  - `gap: calc(4px * var(--hud-unit, 1))`
  - `border-width: calc(1.5px * var(--hud-unit, 1))`
  - `border-radius: calc(4px * var(--hud-unit, 1))`
  - `font-size: max(14px, calc(14px * var(--hud-unit)))`
- The toss‑plate icon scales similarly: `width` and `height` are `calc(14px * var(--hud-unit, 1))`.
- The power‑percentage readout (`.hud-power-percent`) is positioned with `left: 6px`, uses `width: auto`, `text-align: left`, `white-space: nowrap`, and follows the same minimum‑font rule.
- The high‑score HUD (`.hud-high-score`) and level‑progress HUD (`.hud-level-progress`) also adopt the minimum‑font rule and are positioned to avoid overlap with other HUD elements on narrow screens.

### Custom sprite rendering (concave bodies)

For throwables with concave `vertices`, `spawnHammo()` uses `Bodies.fromVertices`, which splits the body into parts. Matter would draw the sprite once per part, so per‑part rendering is suppressed and the parent is tagged with `customSprite`; an `Events.on(render, 'afterRender')` listener draws each tagged hammo once at the parent centroid using `spriteCache`. All gameplay art is preloaded through the same cache at boot (`preloadArt`) so nothing pops in on the first toss. **Sprite art must assume the body's natural width/height** — no scaling at draw time. All custom‑draw listeners (sprites, red circle, power meter) wrap their drawing in the local `startViewTransform`/`endViewTransform` helpers so they track the bonus zoom (Matter 0.11.1 resets the canvas transform before firing `afterRender`).

### Round‑end resolution (in the `afterUpdate` game loop)

Each toss is counted the moment its hammo leaves the launch area (`x > 400 || y > 500`); all but the last shot immediately spawn the next hammo. After the last shot, once 2.5 s have passed and `areAllHammosDone()`:

- `calcScore() >= BONUS_THRESHOLD` → enter **bonus mode**
- otherwise → `endLevel(score)`:
  - non‑final level: `startRoundEndSequence` shows the `#round‑end-screen` overlay ("press any key"), which advances to the next level intro
  - **final level: skips the round summary and goes straight to the game‑complete screen**

Score = bodies inside `scoreBounds` (the table column, extended to y = ‑1200 so over‑canvas stacks count) filtered to `position.y <= 700 && speed < 2`. `areAllHammosDone()` deliberately uses the same `speed < 2` threshold so the two agree (stacked bodies micro‑jitter; tighter thresholds never settle).

**Safety timeout**: after the **last shot** of a level or bonus round, the variable `stuckTimerStart` is set to the timestamp of that shot. If more than **3000 ms** elapse without all hammos being settled, any hammo still moving at `speed >= 2` is forcibly settled: its velocity and angular velocity are zeroed, and it receives the flag `_forcedSettled = true`. These forced‑settled bodies are then considered settled by `areAllHammosDone()` and are counted as scored by `calcScore()` (they also satisfy the `_forcedSettled` clause). `stuckTimerStart` is cleared when a new level starts.

**Score pops**: a slightly‑transparent light green `+1` floats up when a piece first meets the scoring criteria for `SCORE_POP_SETTLE_TICKS` consecutive ticks (debounces landing bounces); a light red `-1` when a piece that scored drops below the tabletop (`_scored` + `position.y > 520` — position‑based so wobbles don't flicker). Pops are canvas‑drawn in world coordinates inside the view transform (they track the zoom) and aged by wall clock (they keep animating through the bonus‑end freeze, alongside the red circle). Cleared in `startLevel`.

**Combo streak**: display‑only HUD label `COMBO xN` shows the current run of consecutive tosses that earned their first `+1` pop. The streak resets to 0 at `startLevel` and is broken by any toss that registers a miss (off‑screen or fails to score after `SCORE_POP_SETTLE_TICKS`). Bonus shots count toward the streak. The label appears when the streak reaches `COMBO_MIN_STREAK` (2) and is drawn at world coordinates `{x: TABLE_CENTER_X, y: 215}` so it moves with the bonus‑zoom. It pulses for 150 ms whenever the streak increases, using a sine‑based scale up to `COMBO_PULSE_SCALE` (1.2). The label is hidden under the same conditions as the power meter (game over, picking new, falling hammo, any overlay‑continue flag, or level intro active). Implementation uses internal variables `comboStreak`, `comboPulseStart` and helper functions `comboRecordToss`, `comboCheckMiss`, `comboRecompute`.

*For accessibility, the current combo streak is also mirrored to a visually‑hidden `.hud‑combo` element (styled with the existing `.visually‑hidden` class). This element has `role="status"` and `aria-live="polite"`, and the `aria-label` is updated to "Combo streak, N" where N is the current `comboStreak`. The helper `comboAnnounce()` updates the element whenever the streak changes or is reset, ensuring screen‑reader users receive the same information as visual players. The element’s `textContent` mirrors the visual combo label: it is empty while the streak is below `COMBO_MIN_STREAK` (2) and shows `Combo N` once the threshold is reached.

### Bonus mode

Entered when `BONUS_THRESHOLD`+ objects are scoring at round end. `lockBonusBaseline()` tags `_countedInBonus` on pieces that are actually ON the table — inside the score column AND above the tabletop (`y < 500`). Floor debris from pre‑bonus missed shots stays untagged so it can't trip the fall detector (floor‑resting pieces sit at y ≈ 545–565, inside the falling band, with jittering velocity; tagging them ended the bonus instantly). Every bonus‑fired shot is additionally tagged `_bonusShot` at spawn, so **a bonus shot that misses the table also ends the bonus** — a miss can only reach the floor by falling through the detection band at speed, so it triggers on the way down rather than resting. Bonus shots are awarded on a `BONUS_DELAY_MS` timer (HUD countdown) — shoot fast, forever, until a `_countedInBonus` or `_bonusShot` piece crosses the 530–602 band with `velocity.y > 1` (not `> 0`; resting bodies jitter). That triggers `startBonusEndSequence`:

1. `Runner.stop`, `.frozen` class (flat backdrop), red circle drawn around the falling object, HUD hidden.
2. After 500ms the `#bonus-end-screen` overlay appears ("An object fell off!"), waiting for click/tap/any key.
3. `advanceFromBonusEnd` clears the world, resets the zoom, banks the score, and routes to the next level intro or game complete.

**Camera zoom**: while in bonus mode the loop eases the render toward a zoom that keeps the settled stack top in frame (`getStackTopY`, ignoring bodies with `speed >= 2.5`). `applyZoom(z)` expands `render.bounds` (floor‑anchored, horizontally centered, `hasBounds` toggled on only when z > 1) and applies a matching CSS transform to `.canvas-bg-diner` so the artwork stays in register. `#canvas-wrapper`'s background color shows at the exposed edges. Zoom resets in `startLevel` and `advanceFromBonusEnd`.

**Bonus UI banner**

- An animated HUD element `#bonus-banner` is inserted in `index.html` inside `#canvas-wrapper` (after the score HUD elements). It has `aria-hidden="true"` and `pointer-events: none`.
- The banner displays the text **"BONUS!"** in **Bungee Inline** font, red color `#d62f2f`, with a white‑shadow for contrast. Font size is `34px` on desktop, scaling down on mobile to a minimum of `14px` via `max(14px, calc(20px * var(--hud-unit, 1)))`.
- It is positioned absolutely at the top center of the canvas (`left: 50%; top: 6px; transform: translateX(-50%)`).
- Visibility is controlled by the `.active` class; JavaScript toggles this via the `setBonusBanner(on)` helper in `lib/hamhuckin.js` (called when bonus mode starts and hidden on level start, bonus end, restart, quit, or pause).
- The banner animates with a 500 ms pulse (`bonus-banner-pulse`) that scales from 1 → 1.15 → 1. The animation is disabled when `prefers-reduced-motion: reduce` is set.
- When the game is frozen (`#canvas-wrapper.frozen`), the banner is hidden (`display: none`).
- Agents must preserve this markup, CSS rules, and the `setBonusBanner` calls when modifying HUD layout, bonus logic, or related CSS/JS files.

**Bonus end detection**: The existing logic that ends bonus mode when a bonus shot misses the table (via `_bonusShot` flag) remains unchanged; no additional end‑condition was added.

### Per‑object score tracking

`runScores` (per run) and `bestScores` (all‑time, persisted to `localStorage` under `tableTossinBestScores`, with in‑memory fallback) are keyed by `throwableKey` and written via `recordLevelScore()` — called from `endLevel` and `startBonusEndSequence`. `showGameComplete()` renders them as one `.breakdown-card` per level on the ending screen.

### Leaderboard (server‑backed, localStorage fallback)

Top‑10 leaderboard on the game‑complete screen (`.leaderboard-panel`, right column of `.ending-columns`), also viewable from the title screen (`#title-leaderboard-btn` opens an overlay reusing the same `renderLeaderboard` with its own list element). Names are arcade‑style initials: letters/digits, uppercased, max 3 — normalized on submit client‑side and again in `api/scores.js`, which additionally replaces denylisted combos with `AAA` (keep the two normalizations in sync). `submitLeaderboardName` closes the form synchronously before the async submit so double‑clicks/held Enter can't create duplicate local rows. The UI only ever talks to two Promise‑returning functions — `leaderboardLoad()` and `leaderboardSubmit(entry)`:

- **Online**: `leaderboardLoad` GETs `/api/scores`; `leaderboardSubmit` POSTs `{ token, name, score }` and swaps the caller's entry into the returned rows (matched by the `you` id) so the UI's reference‑equality highlight works unchanged.
- **Fallback** (fetch missing/failed — offline, `file://` dev, backend down): the original localStorage list (`tableTossinLeaderboard`), which is also always written on submit so the fallback view stays current. When the fetch fails, the UI adds a small `(offline)` label next to each `.leaderboard-title` (a span with class `leaderboard-offline-label`, `aria-live="polite"`, absolutely positioned to avoid layout shift). The label is removed automatically when a subsequent successful fetch restores the online leaderboard.

**Leaderboard UI label update**: the name input label now reads "Enter your initials (up to 3 letters or digits)" and remains visually hidden but correctly associated via `for="leaderboard-name"`.

### Controls & input routing

- **Spacebar** (desktop) / **touch‑hold** on `#canvas-wrapper` (mobile, `(pointer: coarse)`): sets `pullHeld`; release fires. The spacebar handler ignores input while `gameOver`/`pickingNew`/overlay‑continue flags are set, so a key that dismisses an overlay doesn't also wind the whacker.
- **M** (desktop) / **M** key (case‑insensitive) toggles audio mute during normal play. It uses the same `toggleMute()` path as the mute button, updating the button’s `.muted` class, ARIA attributes and persisting the state to `MUTE_STATE_KEY`. The shortcut is ignored while `gameOver`, `pickingNew`, `awaitingRoundEndContinue`, `awaitingBonusEndContinue`, `gamePaused`, or the level‑intro overlay is active, and it does not prevent default or interfere with other shortcuts.
- **Pause button** (`#pause-btn`) is a native `<button>` that pauses the game; it carries an explicit `aria-label="Pause game"` for screen readers. **On mobile portrait (≤ 500 px) the button must remain exactly 44 × 44 px** and its gap from the scoreboard is maintained via the scaled `#hud` right margin (see the Mobile HUD layout section).
- **Start button** (`#start-game-btn`) is a native `<button>` that begins play; it carries an explicit `aria-label="Start game"`.
- **Restart button** (`#restart-btn`) is a native `<button>` that restarts the current level; it carries `aria-label="Restart level"` and is created dynamically in `lib/hamhuckin.js`.
- **Quit button** (`#quit-btn`) is a native `<button>` that returns to the title screen; it carries `aria-label="Quit to title"` and has the class `.quit-to-title-btn`. The label **no longer includes the "(Q)" suffix**.
- A single document `keydown` listener handles "press any key" for the round‑end/bonus‑end overlays only, skipping repeats, cmd/ctrl/alt combos, and INPUT targets. Click/touchend equivalents are attached to each overlay element; their touch copy is swapped to "Tap…" by the inline `(pointer: coarse)` script in `index.html`.
- The game‑complete screen is button‑driven — no click‑anywhere/any‑key restart. **Play Again** (`restartFromGameComplete`) resets `totalScore`/`currentLevel`/`runScores`, requests a fresh session token, and routes to the level‑1 intro; **Main Menu** (`returnToMainMenu`) does the same reset but re‑shows the title screen. `sessionHighScore` and `bestScores` survive both. After a leaderboard submission the player stays on the screen viewing the updated standings.

### Audio & mute persistence

- A new constant `MUTE_STATE_KEY = "tableTossinMuted"` is defined at the top of `lib/hamhuckin.js`. It is the key used to store the user's mute preference in `localStorage`.
- On game start (`gameStart()`), the code reads this key (wrapped in a `try/catch` to avoid errors if storage is unavailable). The stored boolean defaults to `false` (unmuted) and is applied via `AudioManager.setMuted(storedMuted)`.
- The mute button in the HUD (`#mute-btn`/.mute-btn) toggles the mute flag. After each toggle the new mute state is written back to `localStorage` under `MUTE_STATE_KEY` (also inside `try/catch`). The legacy `AudioManager` internal key (`tableTossinMute`) is removed from `localStorage` whenever the mute button is toggled, leaving only the new `MUTE_STATE_KEY` (`tableTossinMuted`). The new key takes precedence on load; agents modifying mute behavior should be aware of this migration.
- **On mobile (coarse‑pointer) the mute and pause HUD buttons are rendered as a 34 px chip inside the 44 px tap target, with a 2 px solid `#C8302C` border and a translucent beige background (`rgba(225,212,192,0.7)`). The muted state uses a slightly darker beige (`rgba(205,191,168,0.7)`). The border color stays red even when muted. The visible chip is drawn via `::before` with `inset: 5px`; the actual button element remains transparent and retains the full 44 px hit area.
- The mute button's icon size is constrained to `20 px` (`.mute-btn .mute-icon { width: 20px; height: 20px; }`). The pause icon is scaled to 85 % of its original size (`transform: scale(0.85)`).
- `renderMuteBtn()` now also sets `role="button"` and a dynamic `aria-label` (`"Mute"` when unmuted, `"Unmute"` when muted) so screen readers receive a clear description of the button's purpose.
- Two new sound identifiers have been added to `AudioManager`: `levelComplete` and `ding`. `levelComplete` is played once when a non‑final level ends (in `startRoundEndSequence`) as a short synthesized fanfare. `ding` is played each time a `+1` score pop is spawned.
- Two additional sound identifiers have been added to `AudioManager`: `slide` and `thud`. `slide` is played once per thrown object when it first touches the table, before any bounce sound. `thud` (already existing) continues to play alongside `ding` on each `+1` score pop, with its decay trimmed to 0.2 s.
- A third sound identifier `scoreTally` has been added. It is a ~300 ms ascending C5‑E5‑G5 arpeggio played via `AudioManager.playScoreTallySound()`. The function is invoked at the start of both `startRoundEndSequence` and `startBonusEndSequence`, respects the global mute state, and includes a guard to prevent overlapping calls while the chime is still playing.

### Accessibility

- The bonus‑mode countdown timer (`.bonus-timer` in `index.html`, both desktop and mobile variants) is marked with `aria-live="polite"` so screen readers announce updates. Agents must preserve this attribute when modifying the timer UI or HTML.
- The offline leaderboard label added in the fallback path is also marked with `aria-live="polite"` to announce the change to screen‑reader users.
- The HUD score value (`.hud-score-value`) and tosses‑left value (`.hud-tosses-left-value`) are now live regions (`aria-live="polite"`) with descriptive `aria-label` attributes ("Current score" and "Tosses left" respectively). Agents must keep these attributes intact when updating the HUD markup or related scripts.
- **High score live region**: a hidden `.hud-high-score-live` element (styled with `.visually‑hidden`) provides an ARIA live region (`role="status"`, `aria-live="polite"`) that announces the current session high score whenever it changes. `renderHudHighScore()` updates its `textContent` from `window.sessionHighScore`.
- **Power level readout**: the numeric power readout (`.hud-power-percent`) is a live region (`role="status"`, `aria-live="polite"`, `aria-label="Power level, redder = stronger"`) that announces the current pull strength as a percentage. It updates in real‑time while pulling and follows the meter's drain after release, and is hidden under the same conditions as the canvas POWER meter.
- **Combo streak live region**: a hidden `.hud-combo` element (styled with `.visually‑hidden`) provides an ARIA live region (`role="status"`, `aria-live="polite"`). The `aria-label` is updated to `"Combo streak, N"` where N is the current `comboStreak`. The helper `comboAnnounce()` updates the element whenever the streak changes or is reset, ensuring screen‑reader users receive the same information as visual players. The element’s `textContent` mirrors the visual combo label: it is empty while the streak is below `COMBO_MIN_STREAK` (2) and shows `Combo N` once the threshold is reached.
- **Remaining tosses live region**: a hidden `.hud-remaining-live` element (styled with `.visually‑hidden`) provides an ARIA live region (`role="status"`, `aria-live="polite"`). `updateRemainingTossesLive()` updates its text each shot, e.g. "7 tosses remaining" (singular "1 toss remaining"). The text is cleared to an empty string when a level ends (including bonus mode).
- **Idle cue overlay** (`#whacker`) is hidden from assistive technologies via `aria-hidden="true"` and does not receive pointer events.
- **Focus-visible outlines**: interactive controls (e.g., `#start-game-btn`, `#mute-btn`, `#play-again-btn`, `#main-menu-btn`, leaderboard inputs) now carry a high‑contrast `:focus-visible` outline (3 px solid #1a6fd1 with a 6 px halo) to aid keyboard navigation.
- **All interactive elements** (`button`, `a`, `input`) now carry an explicit non‑empty `aria-label` or `aria-labelledby` attribute, ensuring screen readers announce their purpose.
- **Minimum tap target size**: CSS enforces a minimum 44 px tap‑target size for every control (`button, input, a`), meeting accessibility touch guidelines.
- **On coarse‑pointer devices the pause and mute HUD buttons are rendered at an exact 44 px screen size using the CSS `zoom` property tied to the `--hud-unit` custom property, which is set in `gameStart()` to the canvas‑to‑screen scale factor. The buttons are positioned with a 12 px inset from the canvas edge and a 12 px gap between them via the same `--hud-unit` scaling.
- **Reduced‑motion support**: a global `@media (prefers-reduced-motion: reduce)` block disables CSS animations and transitions on HUD elements, title screen, level intro, canvas wrapper (excluding bonus‑specific graphics), leaderboard panel, and mute button. JavaScript also respects this preference: `celebrateBonus` skips its sparkle animation, score‑pop rise and scale are omitted, combo‑pulse animation is disabled, and zoom interpolation jumps directly to the target zoom when reduced motion is active.
- **Whacker‑idle reduced‑motion rule**: the `.whacker-idle` pulse animation is explicitly turned off under `prefers-reduced-motion: reduce` via a dedicated rule (`.whacker-idle { animation: none; }`). This ensures the idle cue does not animate for users who prefer reduced motion.
- **Mute button icon size**: the `.mute-icon` CSS rule now caps the icon at `max-width: 32px` and `max-height: 32px` to keep the graphic within accessibility‑friendly dimensions.
- **Image alt attributes**: Every `<img>` element must have an explicit `alt` attribute; decorative images use `alt=""` and informative images provide a concise description.

## Files

| File | Purpose |
|------|---------|
| `index.html` | Entry point; HUD, title screen, level‑intro, bonus‑end, round‑end, ending screens |
| `lib/hamhuckin.js` | All game logic |
| `lib/matter.js` | Matter.js 0.11.1 physics/rendering (vendored) |
| `lib/decomp.min.js` | Polygon decomposition for `Bodies.fromVertices` (vendored) |
| `css/style.css` | All styling; Dosis + Bungee Inline fonts; `(pointer: coarse)` media query for mobile |
| `assets/hamburger.png`, `fish.png`, `rubber-duck.png`, `toy-boat.png` | Throwable sprites (one per level) |
| `assets/spatula.png` | Whacker sprite |
| `assets/tabletop.png`, `tableleg.png` | Landing pad parts |
| `assets/dinerandscore.png` | In‑game diner backdrop (DOM element behind the canvas) |
| `assets/intro2.png` | Title‑screen artwork (instructions baked in; goal copy is an HTML overlay) |
| `assets/ham.png`, `bowling-ball.png` | Dormant — referenced only by commented‑out `throwables` entries |
| `api/session.js`, `api/scores.js` | Vercel serverless leaderboard endpoints (`api/_util.js` is shared, not exposed) |
| `db/schema.sql` | Postgres schema for the leaderboard (run once against the Neon DB) |
| `vercel.json` | Response headers (`nosniff`, `Referrer-Policy`, `no-store` on `/api`) |
| `.vercelignore` | Keeps internal notes and `db/schema.sql` out of the deployment |
| `package.json`, `pnpm-lock.yaml` | Deps for the `api/` functions only (`@neondatabase/serverless`) |
| `todo/`, `docs/` | Author notes |

## Working in this repo with lobster_dev

lobster_dev is Adrian's automated pipeline. It queues work as GitHub issues labeled `agent`, and routes each one: `route:devin` (anything that has to be seen or played) goes to Devin, `route:claude` (code‑only work) goes to Claude Code.

- **Branches and PRs:** all agent work happens on the dev branch `main-lobsterdev`. Branch off `main-lobsterdev` and open your PR into `main-lobsterdev`; lobster_dev reviews it and merges it automatically, and the dev build deploys at a fixed preview URL. Never push to `main` or open PRs into it: `main` is the live game, and Adrian promotes changes from the dev branch himself.
- **Leaderboard data:** Vercel previews and the dev build use the live leaderboard database, so never submit scores while testing. Run the game as static files (the leaderboard falls back to localStorage), or skip the name entry if you play a preview.
- **Art:** coding agents don't draw new sprites or SVG illustrations. New art comes from lobster_dev's Artist (Gemini, pixel‑art style matching `assets/`). Existing images may be edited (crop, resize, clean up a region, recolor, remove a background): Claude through the pipeline's image‑edit manifest, Devin with scripts. Keep pixel‑art crisp (nearest‑neighbour scaling). Sprites must match the body's natural width/height (see Custom sprite rendering).
- **Playtests:** only when a change affects how the game plays or looks (physics, controls, scoring, levels, HUD, layout, art). Play the affected parts plus one normal level, on desktop (1366×768) and, for layout or controls, a touch phone viewport (390×844). Docs, server‑only code and invisible refactors don't need one.
- **Mirrored constants:** if `SHOTS_PER_LEVEL`, `BONUS_DELAY_MS` or the level count change, edit the single source of truth in `lib/constants.js`; both client and server import from this file, so no manual mirroring is required.
- **Don't change** `.github/`, `vercel.json` or `db/schema.sql` in agent PRs; schema or dashboard changes are written up as step‑by‑step instructions for Adrian instead.
- **Keep this file current:** when a change alters architecture, mechanics, levels, constants or conventions described here, say so in the PR. lobster_dev updates AGENTS.md after merges (those AGENTS.md‑only PRs are reviewed and merged automatically).

### Testing

- `npm run test:score` – verifies scoring logic.
- `npm run test:floor` – ensures the floor extension prevents right‑edge fall‑through.
- `npm run test:score-pops` – checks the `SCORE_POP_SETTLE_TICKS` debounce logic.
- `npm run test:a11y-controls` – verifies every interactive control has an accessible name and that the whacker‑idle animation respects reduced‑motion.
- `npm run test:whacker-pull` – ensures the active hammo stays on the whacker for all throwables during a full‑length pull.
- `npm run test:constants` – checks that client, server and documentation constants stay in sync with `lib/constants.js`.
- `npm run test:restart-quit` – verifies the R (restart) and Q (quit‑to‑title) shortcuts reset state and trigger UI changes via the exposed `window.__TEST__` hooks.
- `npm run test:rotate-prompt` – verifies the rotate‑hint visibility logic and markup.
- `npm run test:pause-layout` – validates that the pause button respects the 44 px tap‑target limit on mobile and does not overlap the tosses HUD plate.
- `npm run test:combo-streak-aria` – checks that the hidden `.hud‑combo` live region updates its `aria-label` correctly after each scoring toss.
- `npm run test:toss-count` – ensures the remaining‑tosses counter never drops below zero, even under rapid‑release conditions.

## Game rules decided by Adrian

- A bonus shot that misses the table ends the bonus (deliberate rule, 2026-10-23).
