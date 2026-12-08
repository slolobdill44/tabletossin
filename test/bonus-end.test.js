// Run with: node --test
// The game needs a browser, so this requires lib/hamhuckin.js directly and
// tests the extracted pure helper `isBonusFall`, driven by a small stand-in
// for the game loop's bonus-end branch.
var test = require('node:test');
var assert = require('node:assert');
var { isBonusFall } = require('../lib/hamhuckin.js');

// Mirrors the game loop: a hit on isBonusFall ends the bonus.
function runShot(path) {
  var state = { bonusActive: true, endSequences: 0 };
  var shot = { _bonusShot: true, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } };
  for (var i = 0; i < path.length && state.bonusActive; i++) {
    shot.position.y = path[i][0];
    shot.velocity.y = path[i][1];
    if (isBonusFall(shot)) {
      state.bonusActive = false;
      state.endSequences++;
    }
  }
  return state;
}

test('bonus shot that misses the table ends the bonus', function() {
  var s = runShot([[100, -5], [300, 2], [480, 6], [540, 9], [580, 10]]);
  assert.strictEqual(s.bonusActive, false);
  assert.strictEqual(s.endSequences, 1);
});

test('bonus shot that lands on the table does not end the bonus', function() {
  var s = runShot([[100, -5], [300, 2], [470, 4], [490, 0.1], [495, 0]]);
  assert.strictEqual(s.bonusActive, true);
});

test('bonus shot still in flight does not end the bonus', function() {
  var s = runShot([[90, -8], [200, -3], [150, 3]]);
  assert.strictEqual(s.bonusActive, true);
});

test('slow pieces in the band do not trigger', function() {
  var p = { _bonusShot: true, position: { y: 550 }, velocity: { y: 0.5 } };
  assert.strictEqual(isBonusFall(p), false);
});

test('untagged floor debris does not trigger', function() {
  var p = { position: { y: 550 }, velocity: { y: 8 } };
  assert.strictEqual(isBonusFall(p), false);
});

test('previously-counted piece knocked off triggers', function() {
  var p = { _countedInBonus: true, position: { x: 750, y: 560 }, velocity: { y: 4 } };
  assert.strictEqual(isBonusFall(p), true);
});
