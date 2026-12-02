// Run with: node test/combo-streak.test.js
// Verifies the combo streak resets to 0 when a hammo falls off-table
// (position.y > 520) or is forced-settled. Runs the game's real
// comboRecordToss / comboRecompute / comboCheckMiss (extracted from
// lib/hamhuckin.js) against stub hammos; no browser or UI is launched.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function grab(re, label) {
  var m = re.exec(js);
  assert.ok(m, label + ' not found');
  return m[0];
}

function makeCombo(hammos) {
  var src = [
    grab(/  function comboRecordToss\(h, hit\) \{\n[\s\S]*?\n  \}\n/, 'comboRecordToss'),
    grab(/  function comboRecompute\(\) \{\n[\s\S]*?\n  \}\n/, 'comboRecompute'),
    grab(/  function comboCheckMiss\(h, scoring\) \{\n[\s\S]*?\n  \}\n/, 'comboCheckMiss'),
    grab(/  var SCORE_POP_SETTLE_TICKS = [^;]*;/, 'SCORE_POP_SETTLE_TICKS')
  ].join('\n');
  var run = new Function('hammos', 'var comboStreak = 0; var comboPulseStart = null;\n' + src +
    '\nreturn { recordToss: comboRecordToss, checkMiss: comboCheckMiss,' +
    ' streak: function() { return comboStreak; } };');
  return run(hammos);
}

function stub() {
  return { _counted: true, speed: 0, position: { x: 300, y: 400 } };
}

test('streak resets to 0 when a forced-settled hammo is off-table', function() {
  var hammos = [stub(), stub(), stub()];
  var combo = makeCombo(hammos);
  combo.recordToss(hammos[0], true);
  combo.recordToss(hammos[1], true);
  assert.ok(combo.streak() >= 2, 'streak built before the miss');

  // Third toss lands below the table and is forced settled.
  hammos[2].position = { x: 300, y: 600 };
  hammos[2]._forcedSettled = true;
  for (var i = 0; i < 1000 && combo.streak() !== 0; i++) combo.checkMiss(hammos[2], false);
  assert.strictEqual(combo.streak(), 0);
  assert.strictEqual(hammos[2]._comboResult, 'miss');
});

test('a scored hammo that falls off-table (afterUpdate branch) resets the streak', function() {
  var hammos = [stub(), stub()];
  var combo = makeCombo(hammos);
  combo.recordToss(hammos[0], true);
  combo.recordToss(hammos[1], true);
  assert.ok(combo.streak() >= 2);

  hammos[1].position.y = 560;
  hammos[1]._forcedSettled = true;
  combo.recordToss(hammos[1], false); // what afterUpdate does for y > 520
  assert.strictEqual(combo.streak(), 0);
});
