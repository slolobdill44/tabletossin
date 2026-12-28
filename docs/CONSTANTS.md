# Gameplay constants

Every gameplay-affecting constant, with the value and file locations read from the code. `lib/constants.js` is the source of truth for the values both client and server share (`SHOTS_PER_LEVEL`, `BONUS_DELAY_MS`, `LEVEL_COUNT`). See also [constants.md](constants.md), the table that `npm run test:constants` and `test/constants-sync.test.js` check; both files use the same values.

| Constant | Default | Description | Client file | Server file |
| --- | --- | --- | --- | --- |
| `SHOTS_PER_LEVEL` | `7` | Number of tosses the player gets per level. Source: `lib/constants.js`. | `lib/hamhuckin.js` (reads `HAMHUCKIN_CONSTANTS.SHOTS_PER_LEVEL`) | `api/scores.js` (reads `lib/constants.js`) |
| `LEVEL_COUNT` | `4` | Number of levels in a run; must equal the level list length. Source: `lib/constants.js`. | `src/levelData.js` (level list) | `api/scores.js` (reads `lib/constants.js`) |
| `BONUS_THRESHOLD` | `5` | Scoring objects needed at round end to enter bonus mode. | `lib/hamhuckin.js` | none |
| `BONUS_DELAY_MS` | `2500` | Milliseconds between bonus shots; the server also uses it as its seconds-per-bonus-point anti-cheat allowance (`BONUS_SECONDS_PER_POINT`). Source: `lib/constants.js`. | `lib/hamhuckin.js` (reads `HAMHUCKIN_CONSTANTS.BONUS_DELAY_MS`) | `api/scores.js` (reads `lib/constants.js`) |
| `GAME_SPEED` | `1.6` | Master speed multiplier for physics and whacker pacing (1 = real time). | `lib/hamhuckin.js` | none |
| `ZOOM_START_Y` | `130` | Stack-top world y at which the bonus camera zoom-out begins. | `lib/hamhuckin.js` | none |
| `ZOOM_MAX` | `2.2` | Maximum bonus camera zoom-out factor. | `lib/hamhuckin.js` | none |
| `HAMMO_MAX_BLADE_U` | `50` | Attachment guard: maximum distance in world units a hammo may travel along the whacker blade while the pull is held, so it stays on the blade during long pulls and is not counted as a toss early. | `lib/hamhuckin.js` | none |
| `POWER_METER_DRAIN_MS` | `350` | Milliseconds for the POWER gauge to drain from full to empty after release. | `lib/hamhuckin.js` | none |
| `BONUS_MODE_STATE` | not present | No constant by this name exists. Bonus mode is exposed to tests as the read-only getter `window.__TEST__.isBonusActive` (not `bonusMode`), which is true while the bonus peak is on screen and the game is not over. | `lib/hamhuckin.js` (`window.__TEST__.isBonusActive`) | none |
| `BONUS_END_TIMEOUT_MS` | not present | No constant by this name exists in the code. | none | none |
| `LEADERBOARD_SCORE_TTL_MS` | `86400000` (1 day) | Session row TTL: the name in code is `SESSION_PRUNE_MS` in `api/scores.js`; sessions older than this are pruned on score submit. | none | `api/scores.js` |
| `MAX_LEADERBOARD_ENTRIES` | not present | Not a shared constant. The client keeps the top `LEADERBOARD_SIZE` (`10`) entries and the server returns `TOP_N` (`10`); the two are separate, unsynced literals. | `lib/hamhuckin.js` (`LEADERBOARD_SIZE`) | `api/scores.js` (`TOP_N`) |
| `MAX_SCORE` | `200` | Absolute sanity cap on a submitted score. | none | `api/scores.js` |
| `MIN_GAME_SECONDS` | `16` | Minimum elapsed seconds for a physically possible four-level run. | none | `api/scores.js` |
| `SUBMITS_PER_IP_PER_MINUTE` | `4` | Score submissions allowed per IP per minute. | none | `api/scores.js` |
| `DEFAULT_PRUNE_MS` | `86400000` (1 day) | Default session prune age used by `pruneSessions` when no age is passed (`api/session.js`). | none | `api/_util.js` |
