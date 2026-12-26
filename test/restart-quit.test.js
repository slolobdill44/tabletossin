// Run with: node --test test/restart-quit.test.js
// Boots the real index.html + gameStart() in jsdom, then drives the R (restart)
// and Q (quit to title) keyboard shortcuts and asserts on real game state.
// Complements the text-level checks in test/quit-restart.test.js.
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
  // The game only exposes read-only views of totalScore, so load a throwaway
  // copy with a test-only setter spliced in; lib/hamhuckin.js stays untouched.
  var src = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
  var marker = 'window.__TEST__.quitToTitle = () => returnToMainMenu();';
  assert.ok(src.indexOf(marker) > -1, 'exposure block present');
  var tmp = path.join(root, 'lib', '.hamhuckin-restart-quit-tmp.js');
  fs.writeFileSync(tmp, src.replace(marker, marker + '\n  window.__setScore = function(n) { totalScore = n; };'));
  try { require(tmp); } finally { fs.unlinkSync(tmp); }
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

function press(w, key, code) {
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: key, code: code, bubbles: true }));
}

test('R resets the score and shows the level intro; Q returns to the title', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = boot();
  var w = g.w;
  try {
    assert.ok(w.__TEST__ && typeof w.__TEST__.restartGame === 'function', 'restartGame exposed');
    assert.ok(w.__TEST__ && typeof w.__TEST__.quitToTitle === 'function', 'quitToTitle exposed');
    var title = w.document.getElementById('title-screen');
    var intro = w.document.getElementById('level-intro');

    // Shortcuts are ignored on the title screen, so pretend Start was clicked.
    title.style.display = 'none';
    w.__setScore(250);
    assert.strictEqual(w.totalScore, 250);
    assert.ok(!intro.classList.contains('active'));

    press(w, 'r', 'KeyR');
    assert.strictEqual(w.totalScore, 0, 'R resets totalScore');
    assert.strictEqual(w.currentLevel, 0, 'R resets currentLevel');
    assert.ok(intro.classList.contains('active'), 'R shows the level intro');

    // New run, then quit with Q.
    title.style.display = 'none';
    w.__setScore(90);
    press(w, 'q', 'KeyQ');
    assert.strictEqual(title.style.display, 'block', 'Q shows the title screen');
    assert.strictEqual(w.totalScore, 0, 'Q resets totalScore');
    assert.strictEqual(w.currentLevel, 0, 'Q resets currentLevel');
    assert.ok(!intro.classList.contains('active'), 'Q clears the level intro');

    // Shortcuts do nothing while the title screen is up.
    w.__setScore(40);
    press(w, 'r', 'KeyR');
    assert.strictEqual(w.totalScore, 40, 'R is ignored on the title screen');
  } finally {
    g.close();
  }
});
