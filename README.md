# Table Tossin'

[Live App][live]

[live]: https://tabletossin.vercel.app

Table Tossin' (page title "Table Toss") is a browser-based physics game built with [Matter.js][matter]. Wind up the spatula, launch food off it, and try to land your tosses on the diner table for points.

[matter]: http://brm.io/matter-js/

![Table Tossin' gameplay: a hamburger mid-air above the spatula, with three burgers stacked on the table and the Tosses Left and Score counters at the top](assets/newhamhuckscreenshot.png)

## Documentation

- [Gameplay constants](docs/CONSTANTS.md): every tunable number, its value and where it lives

### Technologies

This game utilizes vanilla JS for all game logic and Matter.js for rendering and physics. There is no build system — the game runs by opening `index.html` directly in a browser. The only npm dependency (`@neondatabase/serverless`) is for the leaderboard's Vercel serverless functions in `api/`, not the game itself.

## Playing

The game is a four-level run, one object per level, played in order:

1. Hamburger
2. Fish
3. Duck
4. Toy Boat

Each object has its own weight, friction, and bounciness, so they fly and settle differently. You get **7 tosses per level**, and your total score carries across all four levels.

To launch, pull back the spatula-shaped whacker and release it. See [Controls](#controls) for the inputs.

The whacker is a single damped spring pivoted at its left end. Holding input slides the spring's anchor back to build tension; releasing snaps the anchor to rest and the spring whips the whacker forward.

Your level score is the number of objects that come to rest on the table (in the column above it) — pieces still in flight or that have fallen off don't count. After the last toss, once everything has settled, the level ends and you move on to the next one.

## Bonus mode

If **5 or more objects are scoring** when a level's round ends (`BONUS_THRESHOLD`; a perfect round isn't required), you enter bonus mode. The camera zooms out to keep your stack in frame and bonus shots arrive on a timer — a new one every 2.5 seconds (`BONUS_DELAY_MS`), with a countdown in the HUD. Keep tossing for as long as you can; the bonus ends when a piece falls off the table or a bonus shot misses the table, and your score is banked.

## Controls

- **Desktop:** hold the **Space bar** to pull the whacker back, then release to fire.
- **Mobile:** touch and hold anywhere on the play area to pull back, then let go to fire.
- **Mute button:** toggles sound on desktop and mobile (a single HUD button shared by both, with a 44 px minimum tap target). Your choice is remembered between sessions.
- **R:** restart the run from level 1 (ignored on the title screen).
- **Q:** quit to the title screen (ignored on the title screen). Touch screens have no keyboard, so a ✕ quit button appears in the HUD instead.
- Arrow keys are not used.

On the round-end and bonus-end screens, any key (or a tap on touch devices) continues.

## Score and high score

Your total score carries across all four levels. The all-time high score persists across sessions in `localStorage` (key `tableTossinHighScore`), and the HUD shows both your current score and the all-time high score ("Best").

## Leaderboard

The top 10 runs are kept on a leaderboard, with arcade-style initials (letters and digits, up to 3 characters). The leaderboard is currently switched off in the shipped build: its code in `lib/hamhuckin.js` is commented out and its markup in `index.html` is hidden, because the server backend only works locally via `vercel dev`.

When enabled, scores are server-backed through the serverless functions in `api/`. Without the API (offline, opened from `file://`, or the backend is down), the leaderboard falls back to a list in `localStorage` and everything else works as usual.

## Gameplay constants

Tunable gameplay numbers (shots per level, bonus delay, game speed and more) are documented in [docs/constants.md](docs/constants.md), including which file is authoritative for each and which ones must stay in sync with the server.

## Build / Run

There is no build step. Open `index.html` directly in a browser, or use a local server:

```
npx serve .
# or
python3 -m http.server
```

To also run the `api/` leaderboard functions locally, use the Vercel CLI (the functions read `DATABASE_URL`):

```
vercel dev
```

All game logic lives in `lib/hamhuckin.js`. The project was renamed to Table Tossin', but that file (and the repo directory) kept its historical `hamhuckin` name. See `CLAUDE.md` for architecture notes.

## Assets

Current art in `assets/`:

- `hamburger.png`, `fish.png`, `rubber-duck.png`, `toy-boat.png` — the four throwables, one per level
- `spatula.png` — the whacker
- `tabletop.png`, `tableleg.png` — the table (landing pad)
- `dinerandscore.png` — in-game diner backdrop
- `intro2.png` — title-screen artwork
