// Gameplay numbers shared by the client (lib/hamhuckin.js) and the server
// anti-cheat (api/scores.js). Single source of truth: change them here only.
// Dual-environment: a classic <script> gets the HAMHUCKIN_CONSTANTS global,
// Node gets module.exports (no build step, so no ES modules).
(function (root, factory) {
  var constants = factory();
  if (typeof module === 'object' && module.exports) module.exports = constants;
  else root.HAMHUCKIN_CONSTANTS = constants;
})(typeof self !== 'undefined' ? self : this, function () {
  return {
    SHOTS_PER_LEVEL: 7,    // tosses per level
    BONUS_DELAY_MS: 2500,  // timer between bonus shots
    LEVEL_COUNT: 4         // must equal levels.length in lib/hamhuckin.js
  };
});
