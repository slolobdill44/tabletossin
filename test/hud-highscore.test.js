// Run with: node --test test/hud-highscore.test.js
// Runs the game's real renderHudHighScore() and updateHighScore() (extracted
// from lib/hamhuckin.js) against a stubbed DOM and a mocked localStorage, and
// checks the .hud-high-score-value live region.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function extract(name) {
  var m = new RegExp('  function ' + name + '\\([^)]*\\) \\{\\n[\\s\\S]*?\\n  \\}\\n').exec(js);
  assert.ok(m, name + ' not found');
  return m[0];
}

test('updateHighScore writes a higher score into the HUD live region', function() {
  var value = { textContent: '0' };
  var store = { tableTossinHighScore: '100' };
  var document = {
    getElementById: function() { return null; },
    querySelectorAll: function(sel) { return sel === '.hud-high-score-value' ? [value] : []; }
  };
  var window = {
    sessionHighScore: 100,
    localStorage: {
      getItem: function(k) { return store[k] || null; },
      setItem: function(k, v) { store[k] = v; }
    }
  };
  var body = [
    'var HIGH_SCORE_KEY = "tableTossinHighScore", totalHighScore = 0, totalScore = 750;',
    extract('renderHudHighScore'),
    'var newHighScoreTimer = null;',
    extract('announceHighScore'),
    extract('flashNewHighScore'),
    extract('updateHighScore'),
    'updateHighScore();'
  ].join('\n');
  new Function('document', 'window', body)(document, window);
  assert.strictEqual(String(value.textContent), '750');
  assert.strictEqual(store.tableTossinHighScore, '750');
});

test('index.html high score value is a polite status live region', function() {
  var blocks = html.match(/<div class="hud-high-score"[^>]*>[\s\S]*?<\/div>/g) || [];
  assert.ok(blocks.length > 0);
  blocks.forEach(function(b) {
    var vals = b.match(/<span[^>]*class="hud-high-score-value"[^>]*>/g) || [];
    assert.strictEqual(vals.length, 1);
    assert.ok(/role="status"/.test(vals[0]));
    assert.ok(/aria-live="polite"/.test(vals[0]));
  });
});

test('index.html has a visually hidden high score live region', function() {
  assert.ok(html.indexOf('<div class="hud-high-score-live visually-hidden" role="status" aria-live="polite"></div>') !== -1);
});

test('renderHudHighScore updates the hidden live region and tolerates its absence', function() {
  var live = { textContent: '' };
  var present = true;
  var document = {
    querySelectorAll: function(sel) {
      return sel === '.hud-high-score-live' && present ? [live] : [];
    }
  };
  var window = { sessionHighScore: 420 };
  var fn = new Function('document', 'window',
    'var totalHighScore = 0;\n' + extract('renderHudHighScore') + '\nreturn renderHudHighScore;')(document, window);
  fn();
  assert.strictEqual(String(live.textContent), '420');
  present = false;
  fn();
});
