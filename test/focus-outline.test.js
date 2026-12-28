// Run with: node --test test/focus-outline.test.js
// Generic :focus-visible outline for button, a, input and [role="button"].
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

var JSDOM = null;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

test('generic focus-visible rule covers all interactive controls', function() {
  var m = css.match(/:where\(button, a, input, \[role="button"\]\):focus-visible\s*\{([^}]*)\}/);
  assert.ok(m, 'generic rule exists');
  assert.ok(/outline:\s*2px solid var\(--focus-color, #ffcc00\)/.test(m[1]));
  assert.ok(!/(width|height|padding|margin|border|display)\s*:/.test(m[1]));
});

test(':focus fallback is guarded and reduced motion disables the outline', function() {
  assert.ok(/@supports not selector\(:focus-visible\)\s*\{\s*@media \(prefers-reduced-motion: no-preference\)/.test(css));
  assert.ok(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*:where\(button, a, input, \[role="button"\]\):focus-visible\s*\{\s*outline: none;/.test(css));
});

test('a focused button gets a visible outline', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var dom = new JSDOM('<!doctype html><html><head><style>' + css + '</style></head><body><button id="b">Go</button></body></html>');
  var b = dom.window.document.getElementById('b');
  b.focus();
  var cs = dom.window.getComputedStyle(b);
  assert.ok(cs.outlineStyle !== 'none' || parseFloat(cs.outlineWidth) > 0);
});
