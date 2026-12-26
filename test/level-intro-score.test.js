// Run with: node --test test/level-intro-score.test.js
// Boots the real index.html + gameStart() in jsdom, finishes level 1 with a
// score of 123 and checks the level-2 intro shows it as the previous level's
// score and as the running total.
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

function wait(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }

test('level 2 intro shows the level 1 score and the running total', { skip: !JSDOM && 'jsdom not installed' }, async function() {
  var g = boot();
  var w = g.w;
  try {
    assert.ok(w.__TEST__ && typeof w.__TEST__.restartGame === 'function', 'restartGame exposed');
    assert.ok(w.__TEST__ && typeof w.__TEST__.endLevel === 'function', 'endLevel exposed');
    var doc = w.document;
    var prev = doc.getElementById('level-intro-prev-score');
    var total = doc.getElementById('level-intro-total-score');
    assert.ok(prev && total, 'level-intro score elements exist');

    doc.getElementById('title-screen').style.display = 'none';
    w.__TEST__.restartGame();
    assert.strictEqual(w.currentLevel, 0, 'fresh run starts at level 1');

    // Level 1 ends with 123; endLevel shows the round-end overlay after 800ms.
    w.__TEST__.endLevel(123);
    await wait(900);
    assert.ok(doc.getElementById('round-end-screen').classList.contains('active'), 'round-end overlay is up');

    // Any key continues to the next level's intro.
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
    assert.ok(doc.getElementById('level-intro').classList.contains('active'), 'level intro is showing');
    assert.ok(prev.innerText.indexOf('123') > -1, 'previous score shows 123, got: ' + prev.innerText);
    assert.ok(total.innerText.indexOf('123') > -1, 'total score shows 123, got: ' + total.innerText);
  } finally {
    // Quit bumps the run epoch so the intro's pending timers do nothing.
    w.__TEST__.quitToTitle();
    w.localStorage.clear();
    g.close();
  }
});
