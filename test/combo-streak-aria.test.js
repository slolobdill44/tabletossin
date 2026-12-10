// Run with: node test/combo-streak-aria.test.js
// Verifies the hidden .hud-combo live region follows the combo streak:
// two hits give "Combo 2" / "Combo streak, 2", and a miss via comboCheckMiss
// resets it. Runs the game's real combo helpers (extracted from
// lib/hamhuckin.js) against a stub element; no browser or UI is launched.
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
    '\nreturn { recordToss: comboRecordToss, checkMiss: comboCheckMiss };');
  return run(hammos, document);
}

function fakeDoc() {
  var attrs = {};
  var el = {
    textContent: '',
    setAttribute: function(k, v) { attrs[k] = v; },
    getAttribute: function(k) { return attrs[k]; }
  };
  return { el: el, querySelector: function(sel) { return sel === '.hud-combo' ? el : null; } };
}

function stub() {
  return { _counted: true, speed: 0, position: { x: 300, y: 400 } };
}

test('two tosses give "Combo 2" and aria-label "Combo streak, 2"', function() {
  var hammos = [stub(), stub()];
  var doc = fakeDoc();
  var combo = makeCombo(hammos, doc);
  combo.recordToss(hammos[0], true);
  combo.recordToss(hammos[1], true);
  assert.strictEqual(doc.el.textContent, 'Combo 2');
  assert.strictEqual(doc.el.getAttribute('aria-label'), 'Combo streak, 2');
});

test('a miss via comboCheckMiss resets text and aria-label', function() {
  var hammos = [stub(), stub(), stub()];
  var doc = fakeDoc();
  var combo = makeCombo(hammos, doc);
  combo.recordToss(hammos[0], true);
  combo.recordToss(hammos[1], true);
  assert.strictEqual(doc.el.textContent, 'Combo 2');

  // Third toss falls off-screen, which registers a miss immediately.
  hammos[2].position = { x: 300, y: 800 };
  combo.checkMiss(hammos[2], false);
  assert.strictEqual(hammos[2]._comboResult, 'miss');
  assert.ok(doc.el.textContent === '' || doc.el.textContent === 'Combo 0');
  assert.strictEqual(doc.el.getAttribute('aria-label'), 'Combo streak, 0');
});
