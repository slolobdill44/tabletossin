// Run with: node --test
// HUD controls get a keyboard-only :focus-visible outline (2px solid #ffcc00).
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

function hudRule() {
  var m = css.match(/#canvas-wrapper #mute-btn:focus-visible[^{]*\{([^}]*)\}/);
  assert.ok(m, 'HUD :focus-visible rule exists');
  return m;
}

test('HUD :focus-visible rule covers every HUD control with a 2px #ffcc00 outline', function() {
  var m = hudRule();
  ['#mute-btn', '.restart-btn', '.quit-btn', '.hud-button', '[role="button"]'].forEach(function(sel) {
    assert.ok(m[0].indexOf(sel + ':focus-visible') !== -1, sel);
  });
  assert.ok(/outline:\s*2px solid #ffcc00/.test(m[1]));
  assert.ok(/outline-offset:\s*2px/.test(m[1]));
});

test('no plain :focus outline is added for HUD controls', function() {
  assert.ok(!/#(mute-btn|hud)[^{,]*:focus\s*[,{]/.test(css));
  assert.ok(!/\.(restart-btn|quit-btn|hud-button):focus\s*[,{]/.test(css));
});

test('non-native HUD controls are keyboard-focusable', function() {
  var tags = html.match(/<(div|span)\b[^>]*(role="button"|class="[^"]*\bhud-button\b[^"]*")[^>]*>/g) || [];
  tags.forEach(function(t) { assert.ok(/tabindex="0"/.test(t), t); });
});

test('HUD live regions keep their aria attributes', function() {
  ['hud-score-value', 'hud-tosses-left-value', 'hud-power-percent', 'hud-combo'].forEach(function(c) {
    var t = html.match(new RegExp('<div[^>]*class="[^"]*' + c + '[^"]*"[^>]*>'))[0];
    assert.ok(/aria-live="polite"/.test(t) && /aria-label="[^"]+"/.test(t) && /role="status"/.test(t), c);
  });
  assert.ok(/class="bonus-timer" aria-live="polite"/.test(html));
});

test('focused HUD controls have a computed outline width above 0', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), { pretendToBeVisual: true });
  var doc = dom.window.document;
  var style = doc.createElement('style');
  style.textContent = css;
  doc.head.appendChild(style);
  var els = doc.querySelectorAll('#hud button, #hud [role="button"], #hud .hud-button');
  assert.ok(els.length > 0);
  Array.prototype.forEach.call(els, function(el) {
    el.focus();
    assert.strictEqual(doc.activeElement, el);
    assert.notStrictEqual(dom.window.getComputedStyle(el).outlineWidth, '0px');
  });
});
