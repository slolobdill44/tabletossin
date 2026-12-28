// Run with: node --test test/high-score.test.js
// Boots the real index.html + gameStart() in jsdom (no browser) and checks the
// HUD best score (.hud-high-score-value) against the tableTossinHighScore entry
// in localStorage: default 0, updated by updateHighScore(newScore), and shown
// again by a second gameStart() on a fresh page with the same storage.
// updateHighScore is internal to gameStart(), so a throwaway copy of
// lib/hamhuckin.js with one line spliced in exposes it on window; the real file
// is not changed. fetch is stubbed, so no leaderboard scores are submitted.
var { describe, it, before, after } = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var root = path.join(__dirname, '..');
var KEY = 'tableTossinHighScore';
var TOTAL_KEY = 'tableTossinTotalHighScore';
var GLOBALS = ['window', 'document', 'Matter', 'HAMHUCKIN_CONSTANTS', 'localStorage', 'navigator',
  'Image', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement'];

var gameStart = null;

// A fresh page: index.html without scripts, a no-op canvas, no network.
// `prepare(localStorage)` runs before any game code is evaluated.
function openPage(prepare) {
  var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    .replace(/<script[\s\S]*?<\/script>/g, '');
  var dom = new JSDOM(html, {
    runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://tabletossin.vercel.app/'
  });
  var w = dom.window;
  prepare(w.localStorage);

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

  var saved = {};
  GLOBALS.forEach(function(k) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w[k], configurable: true, writable: true });
  });
  // Matter must live in Node's realm, like the game module: Common.extend
  // deep-merges options only when `.constructor === Object`, which fails for
  // objects from another realm (e.g. jsdom's window.eval) and drops
  // render.sprite. A fresh copy per page binds its runner to this window.
  var matterPath = require.resolve(path.join(root, 'lib', 'matter.js'));
  delete require.cache[matterPath];
  globalThis.Matter = require(matterPath);

  return {
    w: w,
    hud: function() { return w.document.querySelector('.hud-high-score-value'); },
    close: function() {
      w.close();
      GLOBALS.forEach(function(k) {
        if (saved[k]) Object.defineProperty(globalThis, k, saved[k]);
        else delete globalThis[k];
      });
    }
  };
}

// Loads lib/hamhuckin.js once (as an ES module, via require) with
// window.updateHighScore exposed, and returns its gameStart.
function loadGame() {
  if (gameStart) return gameStart;
  var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
  var marker = 'window.__TEST__.quitToTitle = () => returnToMainMenu();';
  assert.ok(js.indexOf(marker) > -1, 'test hook block present in lib/hamhuckin.js');
  var tmp = path.join(root, 'lib', '.hamhuckin-high-score-test-tmp.js');
  fs.writeFileSync(tmp, js.replace(marker, marker + '\n  window.updateHighScore = updateHighScore;'));
  try { require(tmp); } finally { fs.unlinkSync(tmp); }
  gameStart = globalThis.window.gameStart;
  return gameStart;
}

describe('HUD high score (.hud-high-score-value) and tableTossinHighScore', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var page = null;
  var persisted = null;

  before(function() {
    page = openPage(function(storage) { storage.removeItem(KEY); });
    assert.strictEqual(page.w.localStorage.getItem(KEY), null, 'key cleared before game code runs');
    loadGame()();
  });

  after(function() {
    if (page) page.close();
  });

  it('shows the default "0" after gameStart() with no saved high score', function() {
    var hud = page.hud();
    assert.ok(hud, '.hud-high-score-value present');
    assert.strictEqual(hud.textContent, '0');
    assert.strictEqual(page.w.sessionHighScore, 0);
  });

  it('updateHighScore(123) shows "123" in the HUD', function() {
    assert.strictEqual(typeof page.w.updateHighScore, 'function', 'updateHighScore on window');
    page.w.updateHighScore(123);
    assert.strictEqual(page.hud().textContent, '123');
  });

  it('saves "123" under tableTossinHighScore right after the update', function() {
    assert.strictEqual(page.w.localStorage.getItem(KEY), '123');
    // The HUD value comes from tableTossinHighScore, not the total-score key.
    assert.strictEqual(page.w.localStorage.getItem(TOTAL_KEY), null);
  });

  it('a second gameStart() on a fresh page with the same localStorage shows "123"', function() {
    persisted = {};
    var storage = page.w.localStorage;
    for (var i = 0; i < storage.length; i++) persisted[storage.key(i)] = storage.getItem(storage.key(i));
    page.close();

    // New session: fresh DOM (HUD markup back to "0"), same localStorage contents.
    page = openPage(function(s) {
      Object.keys(persisted).forEach(function(k) { s.setItem(k, persisted[k]); });
    });
    assert.strictEqual(page.hud().textContent, '0', 'fresh markup before gameStart');
    assert.strictEqual(page.w.localStorage.getItem(KEY), '123');

    gameStart();
    assert.strictEqual(page.w.sessionHighScore, 123);
    assert.strictEqual(page.hud().textContent, '123');
    assert.strictEqual(page.w.localStorage.getItem(KEY), '123');
  });
});
