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

test('only #rotate-hint renders rotate text (no overlay or prompt duplicates)', function() {
  assert.strictEqual((html.match(/Rotate your device/g) || []).length, 1);
  assert.ok(!/rotate-overlay|rotate-prompt/.test(html + css + js));
});

test('css: portrait card is fixed, centred, opaque backdrop above the game', function() {
  var m = css.match(/#canvas-frame \.rotate-hint\s*\{([^}]*)\}/);
  assert.ok(m);
  assert.ok(/position:\s*fixed/.test(m[1]));
  assert.ok(/top:\s*50%/.test(m[1]) && /left:\s*50%/.test(m[1]));
  assert.ok(/translate\(-50%,\s*-50%\)/.test(m[1]));
  assert.ok(/box-shadow:\s*0 0 0 \d+vmax #[0-9a-f]{6}/i.test(m[1]));
  assert.ok(parseInt(m[1].match(/z-index:\s*(\d+)/)[1], 10) > 200);
  var card = css.match(/^\.rotate-hint\s*\{([^}]*)\}/m)[1];
  assert.ok(/background:\s*#281c14/i.test(card));
});

test('rotate-hint: markup and css', function() {
  assert.ok(html.indexOf('<div id="rotate-hint" class="rotate-hint" aria-live="polite" hidden>Rotate your device to landscape for the best experience</div>') !== -1);
  assert.ok(html.indexOf('</div><!-- /canvas-wrapper -->') < html.indexOf('id="rotate-hint"'));
  assert.ok(/^\.rotate-hint\s*\{[^}]*pointer-events:\s*none/m.test(css));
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
  var rule = css.match(/^\.rotate-hint\s*\{([^}]*)\}/m)[1];
  assert.ok(/font-family:\s*'Dosis'/.test(rule));
  assert.ok(/text-wrap:\s*balance/.test(rule));
  assert.ok(!/position:\s*(absolute|fixed)/.test(rule));
});
