// Run with: node --test test/rotate-prompt.test.js
// Text-level checks for the #rotate-prompt overlay markup, CSS and show/hide logic.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');

test('markup: single hidden-by-default prompt with copy and labelled button', function() {
  assert.strictEqual((html.match(/id="rotate-prompt"/g) || []).length, 1);
  assert.ok(html.indexOf('Rotate your device to landscape for the best gameplay experience.') !== -1);
  var btn = html.match(/<button\b[^>]*id="rotate-prompt-btn"[^>]*>\s*Continue Playing\s*<\/button>/);
  assert.ok(btn);
  assert.ok(/aria-label="[^"]+"/.test(btn[0]));
  assert.ok(!/class="[^"]*active/.test(html.match(/<div id="rotate-prompt"[^>]*>/)[0]));
});

test('css: fixed full-viewport overlay above the canvas, hidden until .active', function() {
  var base = css.match(/(?:^|\n)#rotate-prompt\s*\{([^}]*)\}/);
  assert.ok(base);
  assert.ok(/position:\s*fixed/.test(base[1]));
  assert.ok(/display:\s*none/.test(base[1]));
  assert.ok(parseInt(base[1].match(/z-index:\s*(\d+)/)[1], 10) > 200);
  assert.ok(/#rotate-prompt\.active\s*\{[^}]*display:\s*flex/.test(css));
});

test('js: shown only for coarse pointer + portrait + not dismissed; no storage', function() {
  var m = js.match(/function rotatePrompt\(\)[\s\S]*?\}\)\(\);/);
  assert.ok(m);
  var src = m[0];
  assert.ok(/!dismissed/.test(src));
  assert.ok(/matchMedia\('\(pointer: coarse\)'\)\.matches/.test(src));
  assert.ok(/window\.innerHeight > window\.innerWidth/.test(src));
  assert.ok(/addEventListener\('resize'/.test(src));
  assert.ok(/addEventListener\('orientationchange'/.test(src));
  assert.ok(/dismissed = true/.test(src));
  assert.ok(!/localStorage|sessionStorage/.test(src));
});
