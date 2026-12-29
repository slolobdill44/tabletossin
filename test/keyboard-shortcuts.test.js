// Run with: node --test test/keyboard-shortcuts.test.js
// Boots the real index.html + gameStart() in jsdom and checks the R / Q shortcut
// guards: case, frozen overlays, repeats, modifiers and INPUT targets.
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
  // totalScore is only exposed read-only, so load a throwaway copy with a
  // test-only setter spliced in; lib/hamhuckin.js stays untouched.
  var src = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
  var marker = 'window.__TEST__.quitToTitle = () => returnToMainMenu();';
  assert.ok(src.indexOf(marker) > -1, 'exposure block present');
  var tmp = path.join(root, 'lib', '.hamhuckin-keyboard-shortcuts-tmp.js');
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

function press(w, key, init, target) {
  var opts = Object.assign({ key: key, bubbles: true }, init || {});
  (target || w.document).dispatchEvent(new w.KeyboardEvent('keydown', opts));
}

// Shortcuts are ignored on the title screen, so pretend Start was clicked.
function started(w) {
  var title = w.document.getElementById('title-screen');
  title.style.display = 'none';
  title.classList.remove('active');
}

var skip = !JSDOM && 'jsdom not installed';

test('R and r restart the run', { skip: skip }, function() {
  var g = boot();
  var w = g.w;
  try {
    ['r', 'R'].forEach(function(k) {
      started(w);
      w.__setScore(120);
      press(w, k);
      assert.strictEqual(w.totalScore, 0, k + ' resets totalScore');
    });
  } finally { g.close(); }
});

test('Q and q return to the title screen', { skip: skip }, function() {
  var g = boot();
  var w = g.w;
  try {
    var title = w.document.getElementById('title-screen');
    ['q', 'Q'].forEach(function(k) {
      started(w);
      w.__setScore(70);
      press(w, k);
      assert.ok(title.classList.contains('active'), k + ' activates the title screen');
      assert.strictEqual(w.totalScore, 0);
    });
  } finally { g.close(); }
});

test('R and Q do nothing while #canvas-wrapper is frozen', { skip: skip }, function() {
  var g = boot();
  var w = g.w;
  try {
    var title = w.document.getElementById('title-screen');
    started(w);
    w.document.getElementById('canvas-wrapper').classList.add('frozen');
    w.__setScore(55);
    ['r', 'R', 'q', 'Q'].forEach(function(k) { press(w, k); });
    assert.strictEqual(w.totalScore, 55, 'score unchanged');
    assert.strictEqual(title.style.display, 'none');
    assert.ok(!title.classList.contains('active'));
  } finally { g.close(); }
});

test('repeats, modifier combos and INPUT targets are ignored', { skip: skip }, function() {
  var g = boot();
  var w = g.w;
  try {
    started(w);
    w.__setScore(33);
    press(w, 'r', { repeat: true });
    press(w, 'r', { ctrlKey: true });
    press(w, 'r', { metaKey: true });
    press(w, 'q', { altKey: true });
    var input = w.document.createElement('input');
    w.document.body.appendChild(input);
    press(w, 'r', {}, input);
    press(w, 'q', {}, input);
    assert.strictEqual(w.totalScore, 33);
    assert.ok(!w.document.getElementById('title-screen').classList.contains('active'));
  } finally { g.close(); }
});

test('only one R/Q handler is registered', function() {
  var src = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
  var n = (src.match(/key !== 'r' && key !== 'q'/g) || []).length;
  assert.strictEqual(n, 1);
});
