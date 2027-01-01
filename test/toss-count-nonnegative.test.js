// Run with: node --test test/toss-count-nonnegative.test.js
// Bug #814: rapid shot releases must never push the tosses-left counter (or the
// HUD plate / live region that mirror it) below zero. Boots the real index.html +
// gameStart() in jsdom and fires 10 rapid releases through window.__TEST__. jsdom does
// not implement innerText, so the HUD value is mirrored from the internal count via
// textContent (the MutationObserver in lib/hamhuckin.js updates the plate). fetch is stubbed.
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

  // Canvas is not implemented in jsdom: hand back a no-op 2d context.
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
  w.matchMedia = w.matchMedia || function() {
    return { matches: false, addEventListener: function() {}, addListener: function() {} };
  };
  w.fetch = function() { return Promise.reject(new Error('no network in tests')); };
  w.scrollTo = function() {};

  w.eval(fs.readFileSync(path.join(root, 'lib', 'constants.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(root, 'lib', 'matter.js'), 'utf8'));

  // hamhuckin.js is an ES module: load it in Node with the jsdom globals in place.
  var saved = {};
  ['window', 'document', 'Matter', 'HAMHUCKIN_CONSTANTS', 'localStorage', 'navigator',
   'Image', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement',
   'MutationObserver'].forEach(function(k) {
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

function wait(ms) {
  return new Promise(function(resolve) { setTimeout(resolve, ms); });
}

test('10 rapid releases never drive tosses left below 0', { skip: !JSDOM && 'jsdom not installed' }, async function() {
  var g = boot();
  var w = g.w;
  try {
    w.document.getElementById('title-screen').style.display = 'none';
    w.__TEST__.restartGame();
    await wait(0);

    var value = w.document.querySelector('.hud-tosses-left-value');
    var plate = w.document.querySelector('.hud-toss-plate-text');
    var live = w.document.querySelector('.hud-remaining-live');
    assert.strictEqual(w.__TEST__.tossesLeft, w.HAMHUCKIN_CONSTANTS.SHOTS_PER_LEVEL);

    for (var i = 0; i < 10; i++) {
      w.__TEST__.releaseShot();
      await wait(40);
      var left = w.__TEST__.tossesLeft;
      assert.ok(left >= 0, 'tosses left >= 0 after release ' + (i + 1) + ' (got ' + left + ')');
      value.textContent = String(left);
      await wait(0);
      [value.textContent, plate.textContent, live.textContent].forEach(function(t) {
        assert.ok(!/-\d/.test(t), 'no negative number in "' + t + '"');
      });
    }
    assert.strictEqual(w.__TEST__.tossesLeft, 0);
    assert.strictEqual(plate.textContent, '0 Tosses');
  } finally {
    g.close();
  }
});
