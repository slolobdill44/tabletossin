// Run with: node --test test/rotate-overlay.test.js
// Boots the real index.html + gameStart() in jsdom and checks the #rotate-overlay
// hidden toggle and the canvas wrapper's pointer-events state.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var root = path.join(__dirname, '..');

function boot(width, height) {
  var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    .replace(/<script[\s\S]*?<\/script>/g, '');
  var dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
  var w = dom.window;
  Object.defineProperty(w, 'innerWidth', { value: width, configurable: true, writable: true });
  Object.defineProperty(w, 'innerHeight', { value: height, configurable: true, writable: true });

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

function resize(w, width, height, type) {
  w.innerWidth = width;
  w.innerHeight = height;
  w.dispatchEvent(new w.Event(type));
}

var opts = { skip: !JSDOM && 'jsdom not installed' };

test('portrait-narrow shows the overlay and blocks the canvas wrapper', opts, function() {
  var g = boot(390, 844);
  try {
    var d = g.w.document;
    assert.strictEqual(d.getElementById('rotate-overlay').hidden, false);
    assert.strictEqual(d.getElementById('canvas-wrapper').style.pointerEvents, 'none');
  } finally { g.close(); }
});

test('landscape-wide hides the overlay and leaves the wrapper interactive', opts, function() {
  var g = boot(844, 390);
  try {
    var d = g.w.document;
    assert.strictEqual(d.getElementById('rotate-overlay').hidden, true);
    assert.strictEqual(d.getElementById('canvas-wrapper').style.pointerEvents, '');
  } finally { g.close(); }
});

test('orientationchange and resize toggle the overlay', opts, function() {
  var g = boot(390, 844);
  try {
    var o = g.w.document.getElementById('rotate-overlay');
    var wrap = g.w.document.getElementById('canvas-wrapper');
    resize(g.w, 844, 390, 'orientationchange');
    assert.strictEqual(o.hidden, true);
    assert.strictEqual(wrap.style.pointerEvents, '');
    resize(g.w, 390, 844, 'resize');
    assert.strictEqual(o.hidden, false);
    assert.strictEqual(wrap.style.pointerEvents, 'none');
  } finally { g.close(); }
});
