// Run with: node --test
// Parses index.html as text and checks the HUD counters are polite live regions.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function tags(cls) {
  var re = new RegExp('<div class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>', 'g');
  return html.match(re) || [];
}

test('HUD score value is a labelled polite live region', function() {
  var found = tags('hud-score-value');
  assert.ok(found.length >= 1);
  found.forEach(function(tag) {
    assert.ok(/aria-live="polite"/.test(tag), tag);
    assert.ok(/aria-label="Current score"/.test(tag), tag);
  });
});

test('HUD tosses-left value is a labelled polite live region', function() {
  var found = tags('hud-tosses-left-value');
  assert.ok(found.length >= 1);
  found.forEach(function(tag) {
    assert.ok(/aria-live="polite"/.test(tag), tag);
    assert.ok(/aria-label="Tosses left"/.test(tag), tag);
  });
});
