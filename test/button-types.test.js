// Run with: node --test
// Every button is an explicit type="button" and the named controls carry their labels.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

var JSDOM = null;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

// Boots index.html + gameStart() in jsdom on a coarse pointer so the touch
// restart/quit buttons are created. No network; fetch is stubbed to reject.
function boot() {
  var page = html.replace(/<script[\s\S]*?<\/script>/g, '');
  var w = new JSDOM(page, { runScripts: 'outside-only', pretendToBeVisual: true }).window;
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
    return { matches: /coarse/.test(q), addEventListener: function() {}, addListener: function() {} };
  };
  w.fetch = function() { return Promise.reject(new Error('no network in tests')); };
  w.scrollTo = function() {};
  w.eval(fs.readFileSync(path.join(root, 'lib', 'constants.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(root, 'lib', 'matter.js'), 'utf8'));
  var saved = {};
  ['window', 'document', 'Matter', 'HAMHUCKIN_CONSTANTS', 'localStorage', 'navigator',
   'Image', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement'].forEach(function(k) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w[k], configurable: true, writable: true });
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

test('every <button> in index.html has type="button"', function() {
  var tags = html.match(/<button\b[^>]*>/g) || [];
  assert.ok(tags.length > 0);
  tags.forEach(function(tag) {
    assert.ok(/\btype="button"/.test(tag), tag);
    assert.strictEqual((tag.match(/\btype=/g) || []).length, 1, 'no duplicate type: ' + tag);
  });
});

test('named controls carry their labels', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var doc = new JSDOM(html).window.document;
  assert.strictEqual(doc.getElementById('pause-btn').getAttribute('aria-label'), 'Pause game');
  var start = doc.getElementById('level-start-btn');
  if (start) assert.strictEqual(start.getAttribute('aria-label'), 'Start level');
});

test('buttons created in hamhuckin.js get type="button" and the quit label', function() {
  var count = (js.match(/createElement\('button'\)/g) || []).length;
  var types = (js.match(/\w+\.type = 'button';/g) || []).length;
  assert.ok(count > 0);
  assert.strictEqual(types, count);
  assert.ok(/quitBtn\.id = 'quit-btn';/.test(js));
  assert.ok(/quitBtn\.setAttribute\('aria-label', 'Quit to title'\)/.test(js));
  assert.ok(/restartBtn\.type = 'button'/.test(js));
});

test('after boot, every button has type="button" and the quit button is labelled', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = boot();
  try {
    var doc = g.w.document;
    var buttons = Array.prototype.slice.call(doc.querySelectorAll('button'));
    assert.ok(buttons.length > 0);
    buttons.forEach(function(b) {
      assert.strictEqual(b.getAttribute('type'), 'button', b.id || b.className);
    });
    assert.strictEqual(doc.getElementById('pause-btn').getAttribute('aria-label'), 'Pause game');
    var start = doc.getElementById('level-start-btn');
    if (start) assert.strictEqual(start.getAttribute('aria-label'), 'Start level');
    var quit = doc.getElementById('quit-btn');
    assert.ok(quit, 'quit button created dynamically');
    assert.strictEqual(quit.getAttribute('aria-label'), 'Quit to title');
    assert.ok(doc.getElementById('restart-btn'));
  } finally { g.close(); }
});

test('a global button:focus-visible outline exists', function() {
  assert.ok(/button:focus-visible[^{]*\{[^}]*outline:\s*2px solid #ffae3d/.test(css));
});
