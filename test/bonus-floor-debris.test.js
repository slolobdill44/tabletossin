// Run with: node --test
// lockBonusBaseline() lives inside gameStart() and isn't exported, so its real
// source is sliced out of lib/hamhuckin.js and rebuilt over stand-in state.
// The bonus-end branch of the game loop is driven with the real isBonusFall
// and a spy standing in for startBonusEndSequence.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var { isBonusFall } = require('../lib/hamhuckin.js');

var src = fs.readFileSync(path.join(__dirname, '../lib/hamhuckin.js'), 'utf8');
var start = src.indexOf('function isBonusEligible(');
var end = src.indexOf('\n  }\n', src.indexOf('function lockBonusBaseline()', start)) + 4;
var lockSrc = src.slice(start, end);
assert.ok(start > -1 && lockSrc.indexOf('_countedInBonus') > -1, 'found lockBonusBaseline');

var TABLE_CENTER_X = 750;
var TABLETOP_WIDTH = 532;

function makeWorld(hammos) {
  var lock = new Function('hammos', 'TABLE_CENTER_X', 'TABLETOP_WIDTH',
    'var bonusPeakOnScreen = null;\n' + lockSrc + '\nreturn lockBonusBaseline;')(hammos, TABLE_CENTER_X, TABLETOP_WIDTH);
  var endCalls = 0; // stands in for startBonusEndSequence
  return {
    lock: lock,
    // Mirrors the game loop's bonus-end branch.
    step: function() {
      for (var i = 0; i < hammos.length; i++) {
        if (isBonusFall(hammos[i])) { endCalls++; return; }
      }
    },
    calls: function() { return endCalls; }
  };
}

function hammo(x, y, vy) {
  return { position: { x: x, y: y }, velocity: { x: 0, y: vy } };
}

test('floor debris outside the column is not tagged and cannot end the bonus', function() {
  var debris = hammo(200, 560, 0);
  var w = makeWorld([debris]);
  w.lock();
  assert.ok(!debris._countedInBonus);
  [0, 1.5, -2, 3, 0.2, 2].forEach(function(vy) {
    debris.velocity.y = vy;
    w.step();
  });
  assert.strictEqual(w.calls(), 0);
});

test('scoring piece in the column falling through the band ends the bonus', function() {
  var debris = hammo(200, 560, 0);
  var scorer = hammo(600, 480, 0);
  var w = makeWorld([debris, scorer]);
  w.lock();
  assert.strictEqual(scorer._countedInBonus, true);
  assert.ok(!debris._countedInBonus);
  scorer.position.y = 560;
  scorer.velocity.y = 4;
  w.step();
  assert.strictEqual(w.calls(), 1);
});

test('falling body outside the column does not end the bonus; inside the column it does', function() {
  var outside = hammo(100, 560, 4);
  var w = makeWorld([outside]);
  outside._countedInBonus = true; // even if tagged, the column check holds
  w.step();
  assert.strictEqual(w.calls(), 0);
  var inside = hammo(750, 560, 4);
  var w2 = makeWorld([inside]);
  inside._countedInBonus = true;
  w2.step();
  assert.strictEqual(w2.calls(), 1);
});

test('debris resting just outside the column (y 545-565) stays quiet while bonus is active', function() {
  var x = TABLE_CENTER_X + TABLETOP_WIDTH / 2 + 50;
  var debris = [hammo(x, 545, 0), hammo(x + 20, 555, 0), hammo(x - 10, 565, 0)];
  var table = hammo(TABLE_CENTER_X, 450, 0);
  var w = makeWorld(debris.concat([table]));
  w.lock();
  assert.strictEqual(table._countedInBonus, true);
  debris.forEach(function(d) { assert.ok(!d._countedInBonus); });
  for (var n = 0; n < 60; n++) {
    debris.forEach(function(d) { d.velocity.y = n % 2 ? 3 : -1; });
    w.step();
  }
  assert.strictEqual(w.calls(), 0);
});

test('floor debris right of the table column stays quiet for a full bonus delay', function() {
  var BONUS_DELAY_MS = 2500;
  var FRAME_MS = 1000 / 60;
  var state = { bonusActive: true, awaitingBonusEndContinue: false };
  var debris = hammo(TABLE_CENTER_X + 250, 550, 0.4);
  var table = hammo(TABLE_CENTER_X, 450, 0); // scoring piece that put us in bonus
  var hammos = [table, debris];
  var w = makeWorld(hammos);
  w.lock();
  assert.strictEqual(table._countedInBonus, true);
  assert.ok(!debris._countedInBonus && !debris._bonusShot);
  try {
    // Step one bonus delay, jittering the debris like a resting body.
    for (var t = 0, n = 0; t < BONUS_DELAY_MS + FRAME_MS; t += FRAME_MS, n++) {
      debris.position.y = 550 + (n % 2 ? 1 : -1);
      debris.velocity.y = n % 2 ? 1.5 : 0.4;
      w.step();
      if (w.calls() > 0) { state.bonusActive = false; state.awaitingBonusEndContinue = true; }
    }
    assert.strictEqual(w.calls(), 0);
    assert.strictEqual(state.awaitingBonusEndContinue, false);
    assert.strictEqual(state.bonusActive, true);
  } finally {
    hammos.splice(hammos.indexOf(debris), 1);
  }
});

test('floor hammo at y=560 with velocity.y=0 is not tagged; settled table piece is', function() {
  var floor = hammo(600, 560, 0);
  var table = hammo(600, 450, 0);
  var w = makeWorld([floor, table]);
  w.lock();
  assert.ok(!floor._countedInBonus);
  assert.strictEqual(table._countedInBonus, true);
});

test('static bodies never end the bonus', function() {
  var p = hammo(750, 560, 4);
  p._countedInBonus = true;
  p.isStatic = true;
  assert.strictEqual(isBonusFall(p), false);
});

test('bonus entry tags table pieces (y < 500) but not floor pieces (y >= 500)', function() {
  var table = hammo(600, 499, 0);
  var floor = hammo(600, 500, 0);
  var w = makeWorld([table, floor]);
  w.lock();
  assert.strictEqual(table._countedInBonus, true);
  assert.ok(!floor._countedInBonus);
});

test('in-column floor debris jittering at y 545-565 never ends the bonus, and a missed bonus shot still does', function() {
  var debris = [hammo(600, 545, 0), hammo(620, 555, 0), hammo(580, 565, 0)];
  var w = makeWorld(debris);
  w.lock();
  debris.forEach(function(d) { assert.ok(!d._countedInBonus); });
  for (var n = 0; n < 20; n++) {
    debris.forEach(function(d) { d.velocity.y = n % 2 ? 2.5 : -1.5; });
    w.step();
  }
  assert.strictEqual(w.calls(), 0);
  // A bonus shot lands on the table: the bonus persists.
  var shot = hammo(600, 300, 0);
  shot._bonusShot = true;
  debris.push(shot);
  w.lock();
  shot.position.y = 480;
  w.step();
  assert.strictEqual(w.calls(), 0);
  // A bonus shot that misses falls through the band at speed: the bonus ends.
  var miss = hammo(100, 560, 5);
  miss._bonusShot = true;
  debris.push(miss);
  w.step();
  assert.strictEqual(w.calls(), 1);
});
