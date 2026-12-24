// Run with: node --test
// Text-level checks: unique ids, labelled controls, name-input label, focus rings.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var raw = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var html = raw.replace(/<!--[\s\S]*?-->/g, '');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');

function controls(src) {
  return src.match(/<(button|a|input)\b[^>]*>/g) || [];
}

test('no id appears twice in index.html', function() {
  [html, raw].forEach(function(src) {
    var ids = (src.match(/\sid="([^"]+)"/g) || []);
    assert.strictEqual(new Set(ids).size, ids.length);
  });
});

test('every button, link and input has a non-empty aria-label or aria-labelledby', function() {
  [html, raw].forEach(function(src) {
    controls(src).forEach(function(t) {
      assert.ok(/aria-label(ledby)?="[^"]+"/.test(t), t);
    });
  });
  assert.ok(/<button class="mute-btn" id="mute-btn"[^>]*aria-label="[^"]+"/.test(html));
});

test('controls created in lib/hamhuckin.js are labelled', function() {
  assert.ok(!/createElement\('(button|a|input)'\)/.test(js));
});

test('leaderboard name input has a label pointing at its id', function() {
  var input = raw.match(/<input id="([^"]+)"[^>]*maxlength="3"/);
  assert.ok(input);
  assert.ok(new RegExp('<label for="' + input[1] + '"').test(raw));
  assert.ok(/\.visually-hidden\s*\{[^}]*clip:/.test(css));
  assert.ok(!/\.visually-hidden\s*\{[^}]*display:\s*none/.test(css));
});

test('#pause-btn and #mute-btn are labelled native buttons with focus-visible outlines', function() {
  assert.ok(/<button [^>]*id="pause-btn"[^>]*aria-label="Pause game"/.test(html));
  assert.ok(/<button [^>]*id="mute-btn"[^>]*aria-label="Toggle sound"/.test(html));
  ['#pause-btn', '#mute-btn'].forEach(function(id) {
    var m = css.match(new RegExp(id + ':focus-visible[^{]*\\{([^}]*)\\}'));
    assert.ok(m && /outline:\s*[2-9]px solid/.test(m[1]), id);
  });
});

test('controls get 44px targets and a visible :focus-visible outline', function() {
  assert.ok(/button,\s*input,\s*a\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/.test(css));
  var m = css.match(/button:focus-visible[^{]*\{([^}]*)\}/);
  assert.ok(m && /outline:\s*[2-9]px solid/.test(m[1]));
});
