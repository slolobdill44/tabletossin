// Run with: node --test test/level-intro-polish.test.js
// Verifies #496: diner backdrop + dark scrim, three score lines, mobile styling,
// keyboard-accessible #level-start-btn (click / Enter / Space), and reduced motion.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

function boot() {
  var stripped = html.replace(/<script[\s\S]*?<\/script>/g, '');
  var dom = new JSDOM(stripped, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  var w = dom.window;

  var ctx = new Proxy({}, {
    get: function(t, k) {
      if (k === 'canvas') return w.document.createElement('canvas');
      if (k === 'measureText') return function() { return { width: 0 }; };
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        return function() { return { addColorStop: function() {} }; };
      }
      return k in t ? t[k] : function() {};
    },
    set: function(t, k, v) { t[k] = v; return true; }
  });
  w.HTMLCanvasElement.prototype.getContext = function() { return ctx; };
  w.matchMedia = function() {
    return { matches: false, addEventListener: function() {}, addListener: function() {} };
  };
  w.fetch = function() { return Promise.reject(new Error('no network in tests')); };
  w.scrollTo = function() {};
  w.requestAnimationFrame = function() { return 0; };
  w.cancelAnimationFrame = function() {};

  var saved = {};
  ['window', 'document', 'localStorage', 'navigator',
   'Image', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement', 'MutationObserver'].forEach(function(k) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    var v = k === 'window' ? w : w[k];
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  });
  var vm = require('node:vm');
  ['HAMHUCKIN_CONSTANTS', 'Matter'].forEach(function(k) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
  });
  vm.runInThisContext(fs.readFileSync(path.join(root, 'lib', 'constants.js'), 'utf8'));
  vm.runInThisContext(fs.readFileSync(path.join(root, 'lib', 'matter.js'), 'utf8'));
  if (!globalThis.HAMHUCKIN_CONSTANTS) globalThis.HAMHUCKIN_CONSTANTS = w.HAMHUCKIN_CONSTANTS;
  if (!globalThis.Matter) globalThis.Matter = w.Matter;
  require(path.join(root, 'lib', 'hamhuckin.js'));
  w.gameStart();
  return {
    w: w,
    close: function() {
      w.close();
      Object.keys(saved).forEach(function(k) {
        if (saved[k]) Object.defineProperty(globalThis, k, saved[k]);
        else delete globalThis[k];
      });
    }
  };
}

test('markup keeps single viewport meta, diner backdrop child, and accessible Start button', function() {
  var viewports = html.match(/<meta\s+name="viewport"[^>]*>/gi) || [];
  assert.strictEqual(viewports.length, 1, 'exactly one viewport meta tag');
  assert.ok(/<div id="level-intro"[^>]*>[\s\S]*?<div class="canvas-bg-diner"/.test(html), 'diner backdrop inside #level-intro');
  assert.ok(/<button id="level-start-btn"[^>]*aria-label="Start level"[^>]*>Start<\/button>/.test(html), '#level-start-btn present');
});

test('css styles dark overlay, white mobile text >=16px, focus-visible outline, and no entrance animation', function() {
  assert.ok(/#level-intro::before\s*\{[^}]*rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\.45\s*\)/.test(css), 'dark 0.45 overlay present');
  assert.ok(/#level-start-btn\s*\{[^}]*min-height:\s*calc\(44px\s*\*\s*var\(--hud-unit,\s*1\)\)/.test(css), 'tap target scales with --hud-unit');
  assert.ok(/#level-start-btn:focus-visible\s*\{[^}]*outline:\s*3px solid #1a6fd1/.test(css), 'focus-visible #1a6fd1 outline present');
  assert.ok(!/#level-intro\.active\s+\.level-intro-content/.test(css), 'no entrance animation on #level-intro');
  assert.ok(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*#level-intro[\s\S]*animation:\s*none/.test(css), 'reduced-motion rule covers #level-intro');
  var mob = css.match(/@media\s*\(max-width:\s*599px\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(mob, 'mobile <600px media query present');
  assert.ok(/color:\s*#fff/.test(mob[1]), 'mobile text color is #fff');
  var sizes = mob[1].match(/font-size:\s*(\d+)px/g) || [];
  assert.ok(sizes.length > 0, 'mobile font sizes defined');
  sizes.forEach(function(s) {
    var px = parseInt(s.match(/(\d+)/)[1], 10);
    assert.ok(px >= 16, 'mobile font size >= 16px: ' + s);
  });
});

test('#level-start-btn activates level on click, Enter, and Space and renders score lines', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = boot();
  var w = g.w;
  try {
    var doc = w.document;
    var intro = doc.getElementById('level-intro');
    var btn = doc.getElementById('level-start-btn');
    assert.ok(intro.querySelector(':scope > .canvas-bg-diner'), 'direct child .canvas-bg-diner exists');
    assert.strictEqual(btn.getAttribute('role'), 'button', 'runtime role=button set');
    assert.strictEqual(btn.getAttribute('aria-label'), 'Start level');

    // Start game from title -> shows Level 1 intro
    doc.getElementById('start-game-btn').click();
    assert.ok(intro.classList.contains('active'), 'level intro shown on start');
    assert.strictEqual(intro.querySelector('.level-intro-title').innerText, 'Level 1');
    assert.strictEqual(intro.querySelector('.level-intro-last-score').innerText, 'Score this level: 0');
    assert.strictEqual(intro.querySelector('.level-intro-score').innerText, 'Total score: 0 | All-time high: 0');

    // Click Start dismisses overlay
    btn.click();
    assert.ok(!intro.classList.contains('active'), 'click dismisses level intro');

    // Restart -> test Tab/Shift+Tab focus trap and Enter key on #level-start-btn
    w.__TEST__.restartGame();
    assert.ok(intro.classList.contains('active'), 'restart shows level intro');
    btn.focus();
    assert.strictEqual(doc.activeElement, btn, 'button is keyboard-focusable');
    var shiftTab = new w.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    btn.dispatchEvent(shiftTab);
    assert.strictEqual(shiftTab.defaultPrevented, true, 'Shift+Tab is trapped inside #level-intro');
    assert.strictEqual(doc.activeElement, btn, 'focus remains on #level-start-btn after Shift+Tab');
    var tabEv = new w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    btn.dispatchEvent(tabEv);
    assert.strictEqual(tabEv.defaultPrevented, true, 'Tab is trapped inside #level-intro');
    assert.strictEqual(doc.activeElement, btn, 'focus remains on #level-start-btn after Tab');
    var rotatePrompt = doc.getElementById('rotate-prompt');
    if (rotatePrompt) {
      rotatePrompt.classList.add('active');
      var rotateTab = new w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      btn.dispatchEvent(rotateTab);
      assert.strictEqual(rotateTab.defaultPrevented, false, 'Tab is not trapped when #rotate-prompt covers #level-intro');
      rotatePrompt.classList.remove('active');
    }
    btn.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
    assert.ok(!intro.classList.contains('active'), 'Enter dismisses level intro');

    // Restart -> test Space key on #level-start-btn
    w.__TEST__.restartGame();
    assert.ok(intro.classList.contains('active'), 'restart shows level intro again');
    assert.strictEqual(doc.activeElement, btn, 'button receives focus synchronously on showLevelIntro');
    btn.dispatchEvent(new w.KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
    assert.ok(!intro.classList.contains('active'), 'Space dismisses level intro');

    // Restart -> test Enter key even if focus moved off #level-start-btn
    w.__TEST__.restartGame();
    assert.ok(intro.classList.contains('active'), 'restart shows level intro for document-level Enter');
    btn.blur();
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
    assert.ok(!intro.classList.contains('active'), 'document-level Enter dismisses level intro');
  } finally {
    w.__TEST__.quitToTitle();
    w.localStorage.clear();
    g.close();
  }
});
