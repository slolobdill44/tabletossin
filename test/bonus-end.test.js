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
  var p = { _countedInBonus: true, position: { y: 560 }, velocity: { y: 4 } };
  assert.strictEqual(isBonusFall(p), true);
});

// Issue #60: pre-bonus floor debris sits inside the 530-602 band and jitters.
function piece(tags, y, vy) {
  var p = { position: { x: 300, y: y }, velocity: { x: 0, y: vy } };
  for (var k in tags) p[k] = tags[k];
  return p;
}

// Deterministic jitter so failures are reproducible.
function jitterFrames(n, amp) {
  var frames = [];
  var seed = 60;
  for (var i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    var r = seed / 2147483648 * 2 - 1;
    frames.push([555 + r * 10, r * amp]);
  }
  return frames;
}

test('untagged floor debris jittering at y 545-565 never ends the bonus', function() {
  var frames = jitterFrames(600, 3);
  for (var i = 0; i < frames.length; i++) {
    assert.strictEqual(isBonusFall(piece({}, frames[i][0], frames[i][1])), false);
  }
});

test('tagged pieces jittering on the floor with velocity.y <= 1 do not trigger', function() {
  var frames = jitterFrames(600, 1);
  [{ _bonusShot: true }, { _countedInBonus: true }].forEach(function(tags) {
    for (var i = 0; i < frames.length; i++) {
      assert.strictEqual(isBonusFall(piece(tags, frames[i][0], frames[i][1])), false);
    }
    assert.strictEqual(isBonusFall(piece(tags, 555, 1)), false);
  });
});

test('a _countedInBonus piece falling through the band ends the bonus', function() {
  var p = piece({ _countedInBonus: true }, 480, 0);
  var path = [[480, 0], [500, 3], [520, 5], [545, 6], [570, 7]];
  var ends = 0;
  for (var i = 0; i < path.length && ends === 0; i++) {
    p.position.y = path[i][0];
    p.velocity.y = path[i][1];
    if (isBonusFall(p)) ends++;
  }
  assert.strictEqual(ends, 1);
  assert.strictEqual(p.position.y, 545);
});

test('only velocity.y > 1 inside the open 530-602 band triggers', function() {
  var tags = { _bonusShot: true };
  assert.strictEqual(isBonusFall(piece(tags, 531, 1.01)), true);
  assert.strictEqual(isBonusFall(piece(tags, 601, 5)), true);
  assert.strictEqual(isBonusFall(piece(tags, 530, 5)), false);
  assert.strictEqual(isBonusFall(piece(tags, 602, 5)), false);
  assert.strictEqual(isBonusFall(piece(tags, 550, -5)), false);
  assert.strictEqual(isBonusFall(piece({ _bonusShot: false, _countedInBonus: false }, 550, 5)), false);
});
