// Run with: node --test test/button-accessibility.test.js
// Boots the real index.html + gameStart() in jsdom on a coarse pointer (so the
// touch-only restart/quit buttons are created) and checks every <button> has
// type="button" and a non-empty accessible name. Extends button-types.test.js.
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
  w.matchMedia = function(q) {
    return { matches: /pointer:\s*coarse/.test(q), media: q, addEventListener: function() {}, addListener: function() {} };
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

test('every <button> (static and dynamic) has type="button" and an accessible name', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = boot();
  try {
    var doc = g.w.document;
    var buttons = doc.querySelectorAll('button');
    assert.ok(buttons.length > 0, 'at least one button found');
    assert.ok(doc.getElementById('restart-btn'), 'dynamic restart button exists');
    assert.ok(doc.getElementById('quit-btn'), 'dynamic quit button exists');
    Array.prototype.forEach.call(buttons, function(b) {
      var name = b.id || b.className;
      assert.strictEqual(b.getAttribute('type'), 'button', 'type attribute: ' + name);
      var label = (b.getAttribute('aria-label') || '').trim() || (b.textContent || '').trim();
      assert.ok(label, 'accessible name: ' + name);
    });
  } finally {
    g.close();
  }
});
