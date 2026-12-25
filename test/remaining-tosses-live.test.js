// Run with: node --test test/remaining-tosses-live.test.js
// Simulates a level's shots against the real updateRemainingTossesLive()
// extracted from lib/hamhuckin.js and checks the single .hud-remaining-live region.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

var fn = /  function updateRemainingTossesLive\(n\) \{\n[\s\S]*?\n  \}\n/.exec(js);
assert.ok(fn, 'updateRemainingTossesLive not found');

function make() {
  var el = { textContent: '' };
  var doc = { querySelector: function(sel) { return sel === '.hud-remaining-live' ? el : null; } };
  var update = new Function('document', fn[0] + '\nreturn updateRemainingTossesLive;')(doc);
  return { el: el, update: update };
}

test('markup has exactly one polite, visually hidden announcer', function() {
  assert.match(html, /class="hud-remaining-live visually-hidden" role="status" aria-live="polite"/);
  assert.strictEqual((html.match(/hud-remaining/g) || []).length, 1);
});

test('counts down after every shot, singular at one, cleared at level end', function() {
  var t = make();
  var total = 7;
  t.update(total);
  assert.strictEqual(t.el.textContent, '7 tosses remaining');
  for (var taken = 1; taken <= total; taken++) {
    var left = total - taken;
    t.update(left);
    var expected = left === 1 ? '1 toss remaining' : left + ' tosses remaining';
    assert.strictEqual(t.el.textContent, expected);
  }
  t.update();
  assert.strictEqual(t.el.textContent, '');
});

test('game loop wires the update in and the old name is gone', function() {
  assert.match(js, /shotCount -= 1;\n\s+shotCountText\[0\]\.innerText = shotCount;\n\s+updateRemainingTossesLive\(shotCount\);/);
  assert.match(js, /function endLevel\(thisLevelScore\) \{\n\s+updateRemainingTossesLive\(\);/);
  assert.doesNotMatch(js, /remainingAnnounce|\.hud-remaining'/);
});
