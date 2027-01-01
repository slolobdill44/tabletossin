// Run with: node --test test/canvas-accessibility.test.js
// The game canvas is created by Matter's Render and appended by applyMobileScale() in
// lib/hamhuckin.js; it must be keyboard-focusable and labelled. index.html is also checked
// (via JSDOM) in case a static canvas is ever added.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var root = path.join(__dirname, '..');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
var EXPECTED = { role: 'application', 'aria-label': "Table Tossin' game canvas", tabindex: '0' };

test('runtime canvas gets role, aria-label and tabindex', function() {
  Object.keys(EXPECTED).forEach(function(name) {
    var re = new RegExp("render\\.canvas\\.setAttribute\\('" + name + "',\\s*(['\"])(.*)\\1\\)");
    var m = js.match(re);
    assert.ok(m, name + ' is set on render.canvas');
    assert.strictEqual(m[2], EXPECTED[name]);
  });
});

test('any canvas in index.html carries the same attributes', { skip: !JSDOM }, function() {
  var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  var document = new JSDOM(html).window.document;
  document.querySelectorAll('canvas').forEach(function(c) {
    Object.keys(EXPECTED).forEach(function(name) {
      assert.strictEqual(c.getAttribute(name), EXPECTED[name], name);
    });
  });
});

test('canvas has a visible :focus-visible outline', function() {
  var m = css.match(/(?:^|\n)canvas:focus-visible\s*\{([^}]*)\}/);
  assert.ok(m, 'canvas:focus-visible rule exists');
  assert.ok(/outline:\s*2px solid/.test(m[1]));
});
