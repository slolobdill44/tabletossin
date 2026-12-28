// Run with: node test/bonus-announcement.test.js
// Checks the sr-only .hud-bonus-announcement region that lib/hamhuckin.js
// creates at init, and the text set when bonus mode starts and ends.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

test('init creates one polite, visually hidden status region', function() {
  assert.strictEqual((js.match(/bonusAnnouncement = document\.createElement\('div'\)/g) || []).length, 1);
  assert.match(js, /className = 'hud-bonus-announcement visually-hidden'/);
  assert.match(js, /bonusAnnouncement\.setAttribute\('role', 'status'\)/);
  assert.match(js, /bonusAnnouncement\.setAttribute\('aria-live', 'polite'\)/);
  assert.match(js, /if \(!bonusAnnouncement\)/);
});

test('announceBonus writes the text into the region', function() {
  var fn = /  function announceBonus\(text\) \{\n[\s\S]*?\n  \}\n/.exec(js);
  assert.ok(fn, 'announceBonus not found');
  var el = { textContent: '' };
  var announce = new Function('bonusAnnouncement', fn[0] + '\nreturn announceBonus;')(el);
  announce('Bonus mode started');
  assert.strictEqual(el.textContent, 'Bonus mode started');
  announce('Bonus mode ended');
  assert.strictEqual(el.textContent, 'Bonus mode ended');
});

test('start is announced on entering bonus, end when the end sequence begins', function() {
  assert.match(js, /announceBonus\('Bonus mode started'\);\n\s+celebrateBonus\(\);/);
  assert.match(js, /function startBonusEndSequence\(fh\) \{\n\s+announceBonus\('Bonus mode ended'\);/);
});
