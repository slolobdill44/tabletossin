// Run with: node test/new-high-score.test.js
// Runs the game's real updateHighScore() flash logic (extracted from
// lib/hamhuckin.js) against a stubbed DOM and fake timers.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

function extract(name) {
  var m = new RegExp('  function ' + name + '\\([^)]*\\) \\{\\n[\\s\\S]*?\\n  \\}\\n').exec(js);
  assert.ok(m, name + ' not found');
  return m[0];
}

function setup(record, el) {
  var window = {
    sessionHighScore: record,
    localStorage: { getItem: function() { return null; }, setItem: function() {} }
  };
  var document = {
    getElementById: function(id) { return id === 'new-high-score' ? el : null; },
    querySelectorAll: function() { return []; }
  };
  var body = [
    'var HIGH_SCORE_KEY = "k", totalScore = 0, newHighScoreTimer = null;',
    'function renderHudHighScore() {}',
    extract('announceHighScore'),
    extract('flashNewHighScore'),
    extract('updateHighScore'),
    'return function(score) { totalScore = score; updateHighScore(); };'
  ].join('\n');
  return new Function('document', 'window', body)(document, window);
}

function makeEl() {
  var set = {};
  return {
    textContent: 'New High Score!',
    classList: {
      add: function(c) { set[c] = true; },
      remove: function(c) { delete set[c]; },
      contains: function(c) { return !!set[c]; }
    }
  };
}

test('overlay markup is present once and hidden by default', function() {
  var tags = html.match(/<div id="new-high-score"[^>]*>New High Score!<\/div>/g) || [];
  assert.strictEqual(tags.length, 1);
  assert.ok(/class="overlay"/.test(tags[0]) && /role="status"/.test(tags[0]) && /aria-live="polite"/.test(tags[0]));
  assert.ok(!/active/.test(tags[0]));
  assert.ok(/#new-high-score\s*\{[^}]*display:\s*none/.test(css));
  assert.ok(/#new-high-score\.active\s*\{[^}]*display:\s*block/.test(css));
});

test('a new record shows the overlay for exactly 2000 ms', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  var el = makeEl();
  var update = setup(100, el);
  update(150);
  assert.ok(el.classList.contains('active'));
  t.mock.timers.tick(1999);
  assert.ok(el.classList.contains('active'));
  t.mock.timers.tick(1);
  assert.ok(!el.classList.contains('active'));
});

test('a repeat trigger restarts the 2000 ms window', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  var el = makeEl();
  var update = setup(100, el);
  update(150);
  t.mock.timers.tick(1500);
  update(200);
  t.mock.timers.tick(1999);
  assert.ok(el.classList.contains('active'));
  t.mock.timers.tick(1);
  assert.ok(!el.classList.contains('active'));
});

test('no flash when the score does not beat the record', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  var el = makeEl();
  var update = setup(100, el);
  update(100);
  update(50);
  assert.ok(!el.classList.contains('active'));
});

test('does not throw when the element is missing', function() {
  var update = setup(100, null);
  assert.doesNotThrow(function() { update(150); });
});

test('equal or lower scores never activate the overlay, even after the timer would fire', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  var el = makeEl();
  var update = setup(100, el);
  update(100);
  update(99);
  t.mock.timers.tick(5000);
  assert.ok(!el.classList.contains('active'));
});

test('the flash does not persist across a simulated reload', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  var stored = null;
  var el = makeEl();
  var window = {
    sessionHighScore: 100,
    localStorage: {
      getItem: function() { return stored; },
      setItem: function(k, v) { stored = v; }
    }
  };
  var document = {
    getElementById: function() { return el; },
    querySelectorAll: function() { return []; }
  };
  var body = [
    'var HIGH_SCORE_KEY = "k", totalScore = 0, newHighScoreTimer = null;',
    'function renderHudHighScore() {}',
    extract('announceHighScore'),
    extract('flashNewHighScore'),
    extract('updateHighScore'),
    'return function(score) { totalScore = score; updateHighScore(); };'
  ].join('\n');
  new Function('document', 'window', body)(document, window)(150);
  assert.ok(el.classList.contains('active'));
  assert.strictEqual(stored, '150');

  // Reload mid-flash: fresh DOM (overlay markup is inactive), record restored
  // from storage, init re-run. Only the score is stored, never the flash.
  var freshEl = makeEl();
  var reloaded = setup(parseInt(stored, 10), freshEl);
  assert.ok(!freshEl.classList.contains('active'));
  reloaded(150);
  assert.ok(!freshEl.classList.contains('active'));
});
