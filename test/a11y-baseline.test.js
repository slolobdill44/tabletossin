// Run with: node --test
// Text-level checks for the baseline accessibility pass: focus rings, the
// leaderboard name label, reduced-motion handling and preserved live regions.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');

function tags(cls) {
  var re = new RegExp('<div class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>', 'g');
  return html.match(re) || [];
}

test('focus-visible rule gives controls a solid outline of 2px or more', function() {
  ['#start-btn', '#mute-btn', '#restart-btn', '#quit-btn',
    '#leaderboard-name', '#leaderboard-save'].forEach(function(sel) {
    assert.ok(css.indexOf(sel + ':focus-visible') !== -1, sel);
  });
  var m = css.match(/:focus-visible\s*\{[^}]*outline:\s*(\d+)px solid/);
  assert.ok(m && Number(m[1]) >= 2);
});

test('leaderboard name input has a label pointing at its id', function() {
  var input = html.match(/<input id="([^"]+)"[^>]*maxlength="3"/);
  assert.ok(input);
  var re = new RegExp('<label for="' + input[1] + '"[^>]*>([^<]*initials[^<]*)</label>');
  assert.ok(re.test(html));
});

test('reduced-motion media query disables animation and transition', function() {
  var m = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?animation:\s*none[\s\S]*?transition:\s*none/);
  assert.ok(m);
});

test('canvas motion consults prefers-reduced-motion', function() {
  assert.ok(/matchMedia\('\(prefers-reduced-motion: reduce\)'\)/.test(js));
});

test('HUD live regions keep their aria attributes', function() {
  tags('hud-score-value').forEach(function(t) {
    assert.ok(/aria-live="polite"/.test(t) && /aria-label="Current score"/.test(t));
  });
  tags('hud-tosses-left-value').forEach(function(t) {
    assert.ok(/aria-live="polite"/.test(t) && /aria-label="Tosses left"/.test(t));
  });
  var bonus = tags('bonus-timer');
  assert.ok(bonus.length >= 1);
  bonus.forEach(function(t) {
    assert.ok(/aria-live="polite"/.test(t), t);
  });
  assert.ok(tags('hud-power-percent').every(function(t) {
    return /aria-live="polite"/.test(t);
  }));
});
