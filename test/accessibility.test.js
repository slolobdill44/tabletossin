// Run with: node --test test/accessibility.test.js
// Boots index.html + gameStart() in jsdom with a coarse pointer (the restart and
// quit buttons are created by lib/hamhuckin.js) and checks their a11y attributes.
// JSDOM can't resolve :focus-visible, so the focus outline is checked in the CSS text.
// No leaderboard scores are submitted; fetch is stubbed to reject.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var root = path.join(__dirname, '..');

function boot() {
  var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    .replace(/<script[\s\S]*?<\/script>/g, '');
  var dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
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
    return { matches: true, addEventListener: function() {}, addListener: function() {} };
  };
  w.fetch = function() { return Promise.reject(new Error('no network in tests')); };
  w.scrollTo = function() {};

  w.eval(fs.readFileSync(path.join(root, 'lib', 'constants.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(root, 'lib', 'matter.js'), 'utf8'));

  var saved = {};
  ['window', 'document', 'Matter', 'HAMHUCKIN_CONSTANTS', 'localStorage', 'navigator',
   'Image', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement'].forEach(function(k) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    var v = k === 'window' ? w : w[k];
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  });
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

var cases = [
  { id: 'restart-btn', label: 'Restart level' },
  { id: 'quit-btn', label: 'Quit to title' }
];

test('restart and quit buttons are labelled, role=button and focusable', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = boot();
  try {
    cases.forEach(function(c) {
      var els = g.w.document.querySelectorAll('#' + c.id);
      assert.strictEqual(els.length, 1, '#' + c.id + ' exists exactly once');
      var el = els[0];
      assert.strictEqual(el.getAttribute('role'), 'button', c.id + ' role');
      assert.strictEqual(el.getAttribute('aria-label'), c.label, c.id + ' aria-label');
      var focusable = el.tagName === 'BUTTON' ? !el.disabled && el.tabIndex >= 0
        : el.getAttribute('tabindex') === '0';
      assert.ok(focusable, c.id + ' is keyboard-focusable');
      el.focus();
      assert.strictEqual(g.w.document.activeElement, el, c.id + ' accepts focus');
    });
  } finally { g.close(); }
});

test('css has a :focus-visible outline rule for both buttons', function() {
  var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
  var rules = css.match(/[^{}]+\{[^{}]*\}/g) || [];
  cases.forEach(function(c) {
    var hit = rules.some(function(r) {
      var sel = r.slice(0, r.indexOf('{'));
      var body = r.slice(r.indexOf('{'));
      return sel.indexOf('#' + c.id + ':focus-visible') > -1 && /outline:\s*\d+px\s+solid/.test(body);
    });
    assert.ok(hit, '#' + c.id + ':focus-visible has an outline');
  });
});
