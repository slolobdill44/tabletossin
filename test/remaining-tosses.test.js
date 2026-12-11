// Run with: node --test test/remaining-tosses.test.js
// Verifies the hidden .hud-remaining live region: initial "N throws remaining",
// counting down per toss, and cleared when a level ends. Uses the game's real
// remainingAnnounce() (extracted from lib/hamhuckin.js) against a stub element.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

var m = /  function remainingAnnounce\(n\) \{\n[\s\S]*?\n  \}\n/.exec(js);
assert.ok(m, 'remainingAnnounce not found');

function make() {
  var el = { textContent: '' };
  var doc = { querySelector: function(sel) { return sel === '.hud-remaining' ? el : null; } };
  var announce = new Function('document', m[0] + '\nreturn remainingAnnounce;')(doc);
  return { el: el, announce: announce };
}

test('markup has a polite, visually hidden status region', function() {
  assert.match(html, /class="hud-remaining visually-hidden" role="status" aria-live="polite"/);
});

test('initial, three tosses, and cleared states', function() {
  var t = make();
  var shots = 7;
  t.announce(shots);
  assert.strictEqual(t.el.textContent, '7 throws remaining');
  var seen = [];
  for (var i = 0; i < 3; i++) {
    shots -= 1;
    t.announce(shots);
    seen.push(t.el.textContent);
  }
  assert.deepStrictEqual(seen, ['6 throws remaining', '5 throws remaining', '4 throws remaining']);
  t.announce(0);
  assert.strictEqual(t.el.textContent, '0 throws remaining');
  t.announce();
  assert.strictEqual(t.el.textContent, '');
});

test('startLevel, toss counting and level end call the helper', function() {
  assert.match(js, /shotCount = SHOTS_PER_LEVEL;\n\s+shotCountText\[0\]\.innerText = shotCount;\n\s+remainingAnnounce\(shotCount\);/);
  assert.match(js, /shotCount -= 1;\n\s+shotCountText\[0\]\.innerText = shotCount;\n\s+remainingAnnounce\(shotCount\);/);
  assert.match(js, /function endLevel\(thisLevelScore\) \{\n\s+remainingAnnounce\(\);/);
  assert.match(js, /function startBonusEndSequence\(fh\) \{\n\s+remainingAnnounce\(\);/);
});
