// Run with: node --test test/hud-highscore-persistence.test.js
// No browser runner in this repo, so (like hud-highscore.test.js) this slices
// the real high score code out of lib/hamhuckin.js and runs it against a
// stubbed DOM and a mocked localStorage. A "reload" is a fresh run of that
// slice (new window, new HUD element) with the same localStorage, and no user
// interaction. Only the persistence-across-reload path is covered here.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

var KEY = 'tableTossinHighScore';

var totalSlice = js.match(/  var TOTAL_HIGH_SCORE_KEY = [\s\S]*?\n  renderHudHighScore\(\);\n/);
var sessionSlice = js.match(/  var HIGH_SCORE_KEY = [\s\S]*?\n  function updateHighScore\(\) \{[\s\S]*?\n  \}\n/);

function makeStorage() {
  var data = {};
  return {
    getItem: function(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function(k, v) { data[k] = String(v); }
  };
}

// Runs the game's high score code as page load would, then returns its hooks.
function loadPage(storage) {
  var value = { textContent: '0' };
  var document = {
    getElementById: function() { return null; },
    querySelectorAll: function(sel) { return sel === '.hud-high-score-value' ? [value] : []; }
  };
  var window = { localStorage: storage };
  var body = [
    'var totalScore = 0;',
    totalSlice[0],
    sessionSlice[0],
    'return {',
    '  setScore: function(n) { totalScore = n; },',
    '  save: function() { updateHighScore(); updateTotalHighScore(); }',
    '};'
  ].join('\n');
  var game = new Function('document', 'window', body)(document, window);
  return { value: value, window: window, game: game };
}

test('high score code can be sliced out of lib/hamhuckin.js', function() {
  assert.ok(totalSlice, 'total high score block not found');
  assert.ok(sessionSlice, 'session high score block not found');
});

test('index.html high score value carries role=status and aria-live=polite', function() {
  var m = /<span[^>]*class="hud-high-score-value"[^>]*>/.exec(html);
  assert.ok(m, '.hud-high-score-value not found');
  assert.ok(/role="status"/.test(m[0]));
  assert.ok(/aria-live="polite"/.test(m[0]));
});

test('a new high score of 9999 is shown, then restored after a reload', function() {
  var storage = makeStorage();
  storage.setItem(KEY, '100');

  var first = loadPage(storage);
  assert.strictEqual(first.window.sessionHighScore, 100);
  first.game.setScore(9999);
  first.game.save();
  assert.strictEqual(first.window.sessionHighScore, 9999);
  assert.strictEqual(String(first.value.textContent), '9999');
  assert.strictEqual(storage.getItem(KEY), '9999');

  var second = loadPage(storage);
  assert.strictEqual(storage.getItem(KEY), '9999');
  assert.strictEqual(second.window.sessionHighScore, 9999);
  assert.strictEqual(String(second.value.textContent), '9999');
});

// Full-boot check: the real index.html + gameStart() in jsdom (skipped when
// jsdom isn't installed). Mirrors the boot in test/restart-quit.test.js.
var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

function bootGame(seed) {
  var root = path.join(__dirname, '..');
  var page = html.replace(/<script[\s\S]*?<\/script>/g, '');
  var dom = new JSDOM(page, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/' });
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
  w.matchMedia = w.matchMedia || function() {
    return { matches: false, addEventListener: function() {}, addListener: function() {} };
  };
  // Never reach the live leaderboard: the game falls back to localStorage.
  w.fetch = function() { return Promise.reject(new Error('no network in tests')); };
  w.scrollTo = function() {};

  w.localStorage.clear();
  // gameStart() reads the saved record from localStorage into sessionHighScore.
  w.localStorage.setItem(KEY, String(seed));
  w.sessionHighScore = seed;

  w.eval(fs.readFileSync(path.join(root, 'lib', 'constants.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(root, 'lib', 'matter.js'), 'utf8'));

  var saved = {};
  ['window', 'document', 'Matter', 'HAMHUCKIN_CONSTANTS', 'localStorage', 'navigator',
   'Image', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement'].forEach(function(k) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    var v = k === 'window' ? w : w[k];
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  });
  // totalScore is only exposed read-only, so load a throwaway copy with
  // test-only helpers spliced in; lib/hamhuckin.js stays untouched.
  var marker = 'window.__TEST__.quitToTitle = () => returnToMainMenu();';
  assert.ok(js.indexOf(marker) > -1, 'exposure block present');
  var tmp = path.join(root, 'lib', '.hamhuckin-highscore-persistence-tmp.js');
  fs.writeFileSync(tmp, js.replace(marker, marker +
    '\n  window.__setScore = function(n) { totalScore = n; };' +
    '\n  window.__updateHighScore = function() { updateHighScore(); };'));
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

test('HUD shows the saved 12345 record after gameStart, then a new record is saved and shown', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = bootGame(12345);
  var w = g.w;
  try {
    var value = w.document.querySelector('.hud-high-score-value');
    assert.ok(value, '.hud-high-score-value present');
    assert.ok(value.textContent.indexOf('12345') > -1, 'HUD shows 12345 after init');
    assert.strictEqual(w.localStorage.getItem(KEY), '12345');

    // Not a record yet: nothing changes.
    w.__setScore(12000);
    w.__updateHighScore();
    assert.strictEqual(w.localStorage.getItem(KEY), '12345');
    assert.ok(value.textContent.indexOf('12345') > -1);

    // Beat the record without assigning to the read-only getters.
    w.__setScore(15000);
    w.__updateHighScore();
    assert.strictEqual(w.sessionHighScore, 15000);
    assert.strictEqual(w.localStorage.getItem(KEY), '15000');
    assert.ok(value.textContent.indexOf('15000') > -1, 'HUD shows the new record');
  } finally {
    g.close();
  }
});
