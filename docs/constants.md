# Gameplay constants

Where each tunable gameplay number is defined. `SHOTS_PER_LEVEL`, `BONUS_DELAY_MS` and `LEVEL_COUNT` live in `lib/constants.js`, which both the client and `api/scores.js` read; change them there only. `node scripts/check-constants.js` verifies they stay in sync.

Source of truth: lib/constants.js – both client and server import from this file.

`test/constants-sync.test.js` (run by `npm test`) fails if the values in `lib/hamhuckin.js`, `api/scores.js`, `lib/constants.js` and the table below diverge.

| Constant | Value | Description | Source (file + line) | Authoritative file |
| --- | --- | --- | --- | --- |
| `GAME_SPEED` | `1.6` | Master speed multiplier for physics and whacker pacing (1 = real time). Client only. | `lib/hamhuckin.js:29` | `lib/hamhuckin.js` |
| `SHOTS_PER_LEVEL` | `7` | Tosses per level. Mirrored in `api/scores.js` (via `BASE_MAX_SCORE`). | `lib/constants.js:12`; read at `lib/hamhuckin.js:126` and `api/scores.js:23` | `lib/constants.js` |
| `BONUS_DELAY_MS` | `2500` | Milliseconds between bonus shots; the server also uses it as its anti-cheat seconds-per-bonus-point. | `lib/constants.js:13`; read at `lib/hamhuckin.js:1264` and `api/scores.js:23` | `lib/constants.js` |
| `LEVEL_COUNT` | `4` | Number of levels; must equal `levels.length` in `lib/hamhuckin.js`. | `lib/constants.js:14`; `levels[]` at `lib/hamhuckin.js:490`; read at `api/scores.js:23` | `lib/constants.js` |
| `BONUS_THRESHOLD` | `5` | Scoring objects needed at round end to enter bonus mode. Client only. | `lib/hamhuckin.js:129` | `lib/hamhuckin.js` |
| `POWER_METER_DRAIN_MS` | `350` | Milliseconds for the POWER gauge to drain from full to empty after release. Client only. | `lib/hamhuckin.js:1914` | `lib/hamhuckin.js` |
| `ZOOM_START_Y` | `130` | Stack-top world y at which the bonus camera zoom-out begins. Client only. | `lib/hamhuckin.js:187` | `lib/hamhuckin.js` |
| `ZOOM_MAX` | `2.2` | Maximum bonus camera zoom-out factor. Client only. | `lib/hamhuckin.js:188` | `lib/hamhuckin.js` |

**Keep in sync:** `SHOTS_PER_LEVEL`, `BONUS_DELAY_MS` and the level count (`LEVEL_COUNT`) must stay in sync between `lib/hamhuckin.js` and `api/scores.js`. Both read them from `lib/constants.js`, so change them there only, and keep `LEVEL_COUNT` equal to `levels.length`. Mirrored definitions in the code carry a `// See docs/constants.md` comment.

`AGENTS.md` says `GAME_SPEED` is "2 = the classic shipped feel"; the shipped default in code is `1.6`.
