// Run with: node --test test/hud-highscore-update.test.js
// Headless check that the real updateHighScore() and renderHudHighScore()
// (sliced out of lib/hamhuckin.js) persist a new high score under
// tableTossinHighScore and show it in every .hud-high-score-value element
// (the HUD has a desktop and a mobile copy). Stubs are installed on globalThis
// and always removed in finally, even when an assertion fails.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function extract(name) {
  var m = new RegExp('  function ' + name + '\\([^)]*\\) \\{\\n[\\s\\S]*?\\n  \\}\\n').exec(js);
  assert.ok(m, name + ' not found');
  return m[0];
}

test('updateHighScore persists and renders a score above the session high score', function() {
  var names = ['document', 'window', 'localStorage'];
  var saved = {};
  names.forEach(function(n) {
    saved[n] = { had: n in globalThis, value: globalThis[n] };
  });
  try {
    var store = {};
    var desktop = { textContent: '0' };
    var mobile = { textContent: '0' };
    var localStorage = {
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function(k, v) { store[k] = String(v); },
      removeItem: function(k) { delete store[k]; }
    };
    globalThis.localStorage = localStorage;
    globalThis.window = { sessionHighScore: 50, localStorage: localStorage };
    globalThis.document = {
      getElementById: function() { return null; },
      querySelectorAll: function(sel) {
        return sel === '.hud-high-score-value' ? [desktop, mobile] : [];
      }
    };

    var body = [
      'var HIGH_SCORE_KEY = "tableTossinHighScore", totalHighScore = 0, totalScore = 0;',
      extract('renderHudHighScore'),
      'var newHighScoreTimer = null;',
      extract('announceHighScore'),
      extract('flashNewHighScore'),
      extract('updateHighScore'),
      'totalScore = 1234;',
      'updateHighScore();'
    ].join('\n');
    new Function(body)();

    assert.strictEqual(localStorage.getItem('tableTossinHighScore'), '1234');
    assert.strictEqual(globalThis.window.sessionHighScore, 1234);
    assert.strictEqual(String(desktop.textContent), '1234');
    assert.strictEqual(String(mobile.textContent), '1234');
  } finally {
    names.forEach(function(n) {
      if (saved[n].had) globalThis[n] = saved[n].value;
      else delete globalThis[n];
    });
  }
});
