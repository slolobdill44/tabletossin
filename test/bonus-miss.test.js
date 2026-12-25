// Run with: node --test
// Drives a real Matter engine (vendored 0.11.1) with a stand-in for the game
// loop's bonus-end branch, using the extracted helper `detectMissedBonusShot`.
var test = require('node:test');
var assert = require('node:assert');
var Matter = require('../lib/matter.js');
var { detectMissedBonusShot, isBonusMiss, isSettledBonusMiss } = require('../lib/hamhuckin.js');

// Table top at y = 500 spanning x 500-700; floor far below the 530-602 band.
function runShot(startX, vx) {
  var engine = Matter.Engine.create();
  var table = Matter.Bodies.rectangle(600, 520, 200, 40, { isStatic: true });
  var floor = Matter.Bodies.rectangle(525, 900, 1050, 40, { isStatic: true });
  var shot = Matter.Bodies.rectangle(startX, 20, 30, 30);
  shot._bonusShot = true;
  Matter.World.add(engine.world, [table, floor, shot]);
  Matter.Body.setVelocity(shot, { x: vx, y: 0 });

  var startBonusEndSequenceCalls = 0; // stands in for startBonusEndSequence
  var bonusActive = true;
  for (var i = 0; i < 600 && bonusActive; i++) {
    Matter.Engine.update(engine, 1000 / 60);
    if (detectMissedBonusShot(shot)) {
      bonusActive = false;
      startBonusEndSequenceCalls++;
    }
  }
  // Keep running after the shot settles; the end must not fire twice.
  for (var j = 0; j < 300; j++) {
    Matter.Engine.update(engine, 1000 / 60);
    if (bonusActive && detectMissedBonusShot(shot)) startBonusEndSequenceCalls++;
  }
  return { calls: startBonusEndSequenceCalls, bonusActive: bonusActive };
}

test('bonus shot that misses the table ends the bonus once', function() {
  var r = runShot(210, 0);
  assert.strictEqual(r.calls, 1);
  assert.strictEqual(r.bonusActive, false);
});

test('bonus shot that settles on the table does not end the bonus', function() {
  var r = runShot(600, 0);
  assert.strictEqual(r.calls, 0);
  assert.strictEqual(r.bonusActive, true);
});

test('miss detection does not depend on velocity', function() {
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, position: { y: 580 }, velocity: { y: 0 } }), true);
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, position: { y: 1200 }, velocity: { y: 0.2 } }), true);
});

test('untagged and counted pieces are not miss triggers', function() {
  var pos = { y: 580 }, vel = { y: 5 };
  assert.strictEqual(detectMissedBonusShot({ position: pos, velocity: vel }), false);
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, _countedInBonus: true, position: pos, velocity: vel }), false);
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, position: { y: 545 }, velocity: vel }), false);
});

// Stand-in for the afterUpdate hook's settled-outside-bounds check.
function testBonusMissEndsMode() {
  var engine = Matter.Engine.create();
  var bounds = Matter.Bounds.create([{ x: 484, y: -1200 }, { x: 1016, y: 480 }]);
  var floor = Matter.Bodies.rectangle(525, 520, 1050, 40, { isStatic: true });
  var shot = Matter.Bodies.rectangle(450, 300, 30, 30);
  shot._bonusShot = true;
  Matter.World.add(engine.world, [floor, shot]);
  var bonusActive = true;
  for (var i = 0; i < 600 && bonusActive; i++) {
    Matter.Engine.update(engine, 1000 / 60);
    var inside = Matter.Bounds.overlaps(shot.bounds, bounds);
    if (isSettledBonusMiss(shot, inside)) bonusActive = false;
  }
  return bonusActive;
}

test('testBonusMissEndsMode: settled off-table bonus shot ends bonus mode', function() {
  assert.strictEqual(testBonusMissEndsMode(), false);
});

test('isBonusMiss: in-column bonus shot (tagged) is not a miss', function() {
  assert.strictEqual(isBonusMiss({ _bonusShot: true, _countedInBonus: true }), false);
});

test('isBonusMiss: untagged settled bonus shot off the table is a miss', function() {
  assert.strictEqual(isBonusMiss({ _bonusShot: true }), true);
});

test('isBonusMiss: normal shots are unaffected', function() {
  assert.strictEqual(isBonusMiss({}), false);
  assert.strictEqual(isBonusMiss({ _countedInBonus: true }), false);
});

test('shot still on the whacker never triggers the settled-miss check', function() {
  assert.strictEqual(isSettledBonusMiss({ _bonusShot: true, position: { x: 200, y: 300 }, speed: 0 }, false), false);
  assert.strictEqual(isSettledBonusMiss({ _bonusShot: true, position: { x: 450, y: 300 }, speed: 5 }, false), false);
  assert.strictEqual(isSettledBonusMiss({ _bonusShot: true, position: { x: 600, y: 300 }, speed: 0 }, true), false);
});
