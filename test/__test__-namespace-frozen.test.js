// Run with: node --test test/__test__-namespace-frozen.test.js
// Boots the real index.html + gameStart() in jsdom and checks that
// window.__TEST__ is frozen: no adding, deleting or reassigning members.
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

test('window.__TEST__ is frozen and rejects add / delete / reassign', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = boot();
  var T = g.w.__TEST__;
  try {
    assert.ok(T, '__TEST__ exists');
    assert.strictEqual(Object.isFrozen(T), true, 'Object.isFrozen');
    var before = Object.keys(T).slice();
    var restart = T.restartGame;
    var quit = T.quitToTitle;
    assert.strictEqual(typeof restart, 'function');
    assert.strictEqual(typeof quit, 'function');

    // Strict mode: every mutation throws TypeError.
    assert.throws(function() { 'use strict'; T.extra = 1; }, TypeError, 'add throws');
    assert.throws(function() { 'use strict'; delete T.restartGame; }, TypeError, 'delete throws');
    assert.throws(function() { 'use strict'; T.restartGame = function() {}; }, TypeError, 'reassign restartGame throws');
    assert.throws(function() { 'use strict'; T.quitToTitle = function() {}; }, TypeError, 'reassign quitToTitle throws');

    // Sloppy mode: the same mutations silently fail.
    var sloppy = new Function('T', 'T.extra = 1; delete T.restartGame; T.restartGame = null; T.quitToTitle = null;');
    sloppy(T);

    assert.ok(!('extra' in T), 'no property added');
    assert.strictEqual(T.restartGame, restart, 'restartGame unchanged');
    assert.strictEqual(T.quitToTitle, quit, 'quitToTitle unchanged');
    assert.deepStrictEqual(Object.keys(T), before, 'keys unchanged');

    // The read-only window getters still work.
    assert.strictEqual(g.w.totalScore, 0);
    assert.strictEqual(g.w.currentLevel, 0);
  } finally {
    g.close();
  }
});
