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

function makeCombo(hammos, document) {
  var src = [
    grab(/function computeComboStreak\(events\) \{\n[\s\S]*?\n\}\n/, 'computeComboStreak'),
    grab(/  var COMBO_MIN_STREAK = [^;]*;/, 'COMBO_MIN_STREAK'),
    grab(/  function comboAnnounce\(\) \{\n[\s\S]*?\n  \}\n/, 'comboAnnounce'),
    grab(/  function comboRecordToss\(h, hit\) \{\n[\s\S]*?\n  \}\n/, 'comboRecordToss'),
    grab(/  function comboRecompute\(\) \{\n[\s\S]*?\n  \}\n/, 'comboRecompute'),
    grab(/  function comboCheckMiss\(h, scoring\) \{\n[\s\S]*?\n  \}\n/, 'comboCheckMiss'),
    grab(/  var SCORE_POP_SETTLE_TICKS = [^;]*;/, 'SCORE_POP_SETTLE_TICKS')
  ].join('\n');
  var run = new Function('hammos', 'document', 'var comboStreak = 0; var comboEvents = []; var comboPulseStart = null;\n' + src +
    '\nreturn { recordToss: comboRecordToss, checkMiss: comboCheckMiss,' +
    ' streak: function() { return comboStreak; } };');
  return run(hammos, document);
}

function fakeDoc() {
  var attrs = {};
  var el = {
    textContent: '',
    setAttribute: function(k, v) { attrs[k] = v; },
    attrs: attrs
  };
  return { el: el, querySelector: function(sel) { return sel === '.hud-combo' ? el : null; } };
}

test('index.html has a visually-hidden .hud-combo live region', function() {
  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  var m = /<div class="hud-combo[^"]*"[^>]*>/.exec(html);
  assert.ok(m, '.hud-combo not found');
  assert.ok(/visually-hidden/.test(m[0]));
  assert.ok(/role="status"/.test(m[0]));
  assert.ok(/aria-live="polite"/.test(m[0]));
  assert.ok(/aria-label="Combo streak, 0"/.test(m[0]));
});

test('live region announces from streak 2, updates on increase, clears on reset', function() {
  var hammos = [stub(), stub(), stub()];
  var doc = fakeDoc();
  var combo = makeCombo(hammos, doc);
  combo.recordToss(hammos[0], true);
  assert.strictEqual(doc.el.textContent, '');
  assert.strictEqual(doc.el.attrs['aria-label'], 'Combo streak, 1');
  combo.recordToss(hammos[1], true);
  assert.strictEqual(doc.el.textContent, 'Combo 2');
  assert.strictEqual(doc.el.attrs['aria-label'], 'Combo streak, 2');
  combo.recordToss(hammos[2], true);
  assert.strictEqual(doc.el.textContent, 'Combo 3');
  hammos[2].position.y = 600;
  combo.recordToss(hammos[2], false);
  assert.strictEqual(doc.el.textContent, '');
  assert.strictEqual(doc.el.attrs['aria-label'], 'Combo streak, 0');
});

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
