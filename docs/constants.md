# Gameplay constants

Where each tunable gameplay number is defined. `SHOTS_PER_LEVEL` and `BONUS_DELAY_MS` live in `lib/constants.js`, which both the client and `api/scores.js` read; change them there only. `node scripts/check-constants.js` verifies they stay in sync.

| Constant | Default | Source file | Purpose |
| --- | --- | --- | --- |
| `GAME_SPEED` | `1.6` | `lib/hamhuckin.js` (top of file) | Master speed multiplier for physics and whacker pacing (1 = real time). |
| `SHOTS_PER_LEVEL` | `7` | `lib/constants.js` (shared with `api/scores.js`) | Tosses per level. |
| `BONUS_THRESHOLD` | `5` | `lib/hamhuckin.js` (in `gameStart()`) | Scoring objects needed at round end to enter bonus mode. |
| `BONUS_DELAY_MS` | `2500` | `lib/constants.js` (shared with `api/scores.js`) | Time in milliseconds between bonus shots; also the server's anti-cheat seconds-per-bonus-point. |
| `ZOOM_START_Y` | `130` | `lib/hamhuckin.js` (in `gameStart()`) | Stack-top world y at which the bonus camera zoom-out begins. |
| `ZOOM_MAX` | `2.2` | `lib/hamhuckin.js` (in `gameStart()`) | Maximum bonus camera zoom-out factor. |

`AGENTS.md` says `GAME_SPEED` is "2 = the classic shipped feel"; the shipped default in code is `1.6`.
