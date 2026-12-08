// Run with: node --test
// Guards bonus mode against ending early from floor debris (issue #363).
// Uses the real isBonusFall / detectMissedBonusShot exported by lib/hamhuckin.js
// with a spy standing in for startBonusEndSequence.
var test = require('node:test');
var assert = require('node:assert');
var { isBonusFall, detectMissedBonusShot } = require('../lib/hamhuckin.js');

function body(x, y, vy) {
  return { position: { x: x, y: y }, velocity: { x: 0, y: vy } };
}

// Mirrors the game loop's bonus-end branch.
function stepBonus(state, h) {
  if (isBonusFall(h) || detectMissedBonusShot(h)) {
    state.bonusActive = false;
    state.startBonusEndSequence++;
  }
}

test('untagged floor debris at y=550, vy=0.2 does not end the bonus', function() {
  var state = { bonusActive: true, startBonusEndSequence: 0 };
  var debris = body(600, 550, 0.2);
  assert.ok(!debris._bonusShot && !debris._countedInBonus);
  stepBonus(state, debris);
  assert.strictEqual(state.startBonusEndSequence, 0);
  assert.strictEqual(state.bonusActive, true);
});

test('missed bonus shot at y=560, vy=1.5 ends the bonus', function() {
  var state = { bonusActive: true, startBonusEndSequence: 0 };
  var shot = body(100, 560, 1.5);
  shot._bonusShot = true;
  stepBonus(state, shot);
  assert.strictEqual(state.startBonusEndSequence, 1);
  assert.strictEqual(state.bonusActive, false);
});
