// Run with: node --test test/pause-button-a11y.test.js
// #pause-btn has static role/aria-label and a visible 2px+ :focus-visible outline.
// Uses JSDOM for computed styles when it is installed; the text-level checks always run.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

var JSDOM = null;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

function focusRules() {
  var re = /([^{}]*#pause-btn:focus-visible[^{}]*)\{([^}]*)\}/g;
  var out = [], m;
  while ((m = re.exec(css))) out.push(m[2]);
  return out;
}

test('every #pause-btn has static role="button" and aria-label="Pause game"', function() {
  var tags = html.match(/<button\b[^>]*\bid="pause-btn"[^>]*>/g) || [];
  assert.ok(tags.length >= 1, '#pause-btn present');
  tags.forEach(function(t) {
    assert.ok(/\brole="button"/.test(t), t);
    assert.ok(/\baria-label="Pause game"/.test(t), t);
  });
});

test('#pause-btn:focus-visible rule has an outline of at least 2px solid', function() {
  var rules = focusRules();
  assert.ok(rules.length >= 1, 'focus-visible rule exists');
  var last = rules[rules.length - 1];
  var m = last.match(/outline:\s*(\d+)px solid\s+\S+/);
  assert.ok(m && Number(m[1]) >= 2, last);
  assert.ok(!/outline:\s*(none|0)\b/.test(last));
});

test('JSDOM: static attributes and focus rule apply to #pause-btn', { skip: !JSDOM }, function() {
  var dom = new JSDOM(html);
  var doc = dom.window.document;
  var style = doc.createElement('style');
  style.textContent = css;
  doc.head.appendChild(style);
  var btn = doc.querySelector('#pause-btn');
  assert.ok(btn);
  assert.strictEqual(btn.getAttribute('role'), 'button');
  assert.strictEqual(btn.getAttribute('aria-label'), 'Pause game');
  btn.focus();
  var cs = dom.window.getComputedStyle(btn);
  var width = parseFloat(cs.getPropertyValue('outline-width'));
  if (!isNaN(width) && width > 0) {
    assert.ok(width >= 2);
    assert.ok(cs.getPropertyValue('outline-color'));
  }
});
