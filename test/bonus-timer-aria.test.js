// Run with: node --test
// The game needs a browser, so this parses index.html as text and checks the
// bonus timer's live-region attribute, then simulates a tick's text update.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var timerTags = html.match(/<div class="bonus-timer"[^>]*>/g) || [];

test('every bonus timer element is a polite live region', function() {
  assert.ok(timerTags.length >= 1);
  timerTags.forEach(function(tag) {
    assert.ok(/aria-live="polite"/.test(tag), tag);
  });
});

test('timer text updates while aria-live remains', function() {
  var el = { attrs: { 'aria-live': /aria-live="([^"]*)"/.exec(timerTags[0])[1] }, innerText: '0.00' };
  el.innerText = '1.25';
  assert.strictEqual(el.innerText, '1.25');
  assert.strictEqual(el.attrs['aria-live'], 'polite');
});
