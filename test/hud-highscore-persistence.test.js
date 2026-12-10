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
