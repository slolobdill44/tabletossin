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
var start = src.indexOf('function lockBonusBaseline()');
var end = src.indexOf('\n  }\n', start) + 4;
var lockSrc = src.slice(start, end);
assert.ok(start > -1 && lockSrc.indexOf('_countedInBonus') > -1, 'found lockBonusBaseline');

var scoreBounds = { min: { x: 500 }, max: { x: 700 } };

function makeWorld(hammos) {
  var lock = new Function('hammos', 'scoreBounds',
    'var bonusPeakOnScreen = null;\n' + lockSrc + '\nreturn lockBonusBaseline;')(hammos, scoreBounds);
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
