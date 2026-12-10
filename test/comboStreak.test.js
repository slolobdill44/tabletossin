// Run with: node test/comboStreak.test.js
// Verifies the pure computeComboStreak(events) helper from lib/hamhuckin.js
// (loaded through its guarded module.exports); no browser or UI is launched.
var test = require('node:test');
var assert = require('node:assert');
var path = require('node:path');

var computeComboStreak = require(path.join(__dirname, '..', 'lib', 'hamhuckin.js')).computeComboStreak;

function ev(type, t) {
  return { type: type, timestamp: t };
}

test('three scores give a streak of 3', function() {
  assert.strictEqual(computeComboStreak([ev('score', 1), ev('score', 2), ev('score', 3)]), 3);
});

test('a miss after two scores resets the streak to 0', function() {
  assert.strictEqual(computeComboStreak([ev('score', 1), ev('score', 2), ev('miss', 3)]), 0);
});

test('a miss after a forced-settled piece resets the streak to 0', function() {
  var piece = { _forcedSettled: true, position: { x: 300, y: 600 }, speed: 0 };
  var events = [ev('score', 1)];
  // A forced-settled piece that never scored is recorded as a miss.
  events.push(ev(piece._forcedSettled ? 'miss' : 'score', 2));
  var before = JSON.stringify(events);
  assert.strictEqual(computeComboStreak(events), 0);
  assert.strictEqual(JSON.stringify(events), before, 'input is not mutated');
});
