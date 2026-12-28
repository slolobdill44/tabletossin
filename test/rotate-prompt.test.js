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

test('rotate-hint: markup and css', function() {
  assert.ok(html.indexOf('<div id="rotate-hint" class="rotate-hint" aria-live="polite" hidden>Rotate your device to landscape for the best experience</div>') !== -1);
  assert.ok(html.indexOf('</div><!-- /canvas-wrapper -->') < html.indexOf('id="rotate-hint"'));
  assert.ok(/\.rotate-hint\s*\{[^}]*pointer-events:\s*none/.test(css));
  assert.ok(/\.rotate-hint\[hidden\]\s*\{[^}]*display:\s*none/.test(css));
});

test('rotate-hint: hidden state follows innerWidth/innerHeight on resize', function() {
  var vm = require('node:vm');
  var m = js.match(/\(function applyMobileScale\(\) \{[\s\S]*?\n  \}\)\(\);/);
  assert.ok(m);
  var listeners = {};
  var hint = {
    hidden: true,
    removeAttribute: function() { this.hidden = false; },
    setAttribute: function() { this.hidden = true; }
  };
  var wrapper = {
    style: { setProperty: function() {} },
    appendChild: function() {},
    addEventListener: function() {}
  };
  var win = {
    innerWidth: 390, innerHeight: 844,
    addEventListener: function(n, f) { listeners[n] = f; },
    getComputedStyle: function() { return { zoom: '1' }; },
    matchMedia: function() { return { matches: false }; }
  };
  var doc = { getElementById: function(id) {
    return id === 'canvas-wrapper' ? wrapper : id === 'rotate-hint' ? hint : null;
  } };
  vm.runInNewContext('var fallingHammo = null, pullHeld, gamePaused, render = { canvas: {} };' + m[0],
    { window: win, document: doc, parseFloat: parseFloat });
  assert.strictEqual(hint.hidden, false);
  assert.strictEqual(wrapper.style.transform, 'scale(' + (390 / 1050) + ')');
  win.innerWidth = 844; win.innerHeight = 390; listeners.resize();
  assert.strictEqual(hint.hidden, true);
  win.innerWidth = 499; win.innerHeight = 300; listeners.resize();
  assert.strictEqual(hint.hidden, true);
  win.innerWidth = 600; win.innerHeight = 900; listeners.orientationchange();
  assert.strictEqual(hint.hidden, true);
  win.innerWidth = 390; win.innerHeight = 844; listeners.resize();
  assert.strictEqual(hint.hidden, false);
});

test('rotate-hint: card styled with UI font, balanced text, clear of canvas', function() {
  var rule = css.match(/\.rotate-hint\s*\{([^}]*)\}/)[1];
  assert.ok(/font-family:\s*'Dosis'/.test(rule));
  assert.ok(/text-wrap:\s*balance/.test(rule));
  assert.ok(!/position:\s*(absolute|fixed)/.test(rule));
});
