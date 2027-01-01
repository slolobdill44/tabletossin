// Run with: node --test test/remaining-tosses.test.js
// Verifies the hidden .hud-remaining-live live region: initial "N tosses remaining",
// counting down per toss, and cleared when a level ends. Uses the game's real
// updateRemainingTossesLive() (extracted from lib/hamhuckin.js) against a stub element.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

var m = /  function updateRemainingTossesLive\(n\) \{\n[\s\S]*?\n  \}\n/.exec(js);
assert.ok(m, 'updateRemainingTossesLive not found');

function make() {
  var el = { textContent: '' };
  var doc = { querySelector: function(sel) { return sel === '.hud-remaining-live' ? el : null; } };
  var announce = new Function('document', m[0] + '\nreturn updateRemainingTossesLive;')(doc);
  return { el: el, announce: announce };
}

test('markup has a polite, visually hidden status region', function() {
  assert.match(html, /class="hud-remaining-live visually-hidden" role="status" aria-live="polite"/);
});

test('initial, three tosses, and cleared states', function() {
  var t = make();
  var shots = 7;
  t.announce(shots);
  assert.strictEqual(t.el.textContent, '7 tosses remaining');
  var seen = [];
  for (var i = 0; i < 3; i++) {
    shots -= 1;
    t.announce(shots);
    seen.push(t.el.textContent);
  }
  assert.deepStrictEqual(seen, ['6 tosses remaining', '5 tosses remaining', '4 tosses remaining']);
  t.announce(0);
  assert.strictEqual(t.el.textContent, '0 tosses remaining');
  t.announce();
  assert.strictEqual(t.el.textContent, '');
});

test('startLevel, toss counting and level end call the helper', function() {
  assert.match(js, /shotCount = SHOTS_PER_LEVEL;\n\s+shotCountText\[0\]\.innerText = shotCount;\n\s+updateRemainingTossesLive\(shotCount\);/);
  assert.match(js, /shotCount = Math\.max\(0, shotCount - 1\);\n\s+shotCountText\[0\]\.innerText = shotCount;\n\s+updateRemainingTossesLive\(shotCount\);/);
  assert.match(js, /function endLevel\(thisLevelScore\) \{\n\s+updateRemainingTossesLive\(\);/);
  assert.match(js, /function startBonusEndSequence\(fh\) \{\n\s+updateRemainingTossesLive\(\);/);
});
