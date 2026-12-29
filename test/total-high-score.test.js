// Run with: node --test test/total-high-score.test.js
// Slices the real total high score code out of lib/hamhuckin.js and runs it
// against a stubbed DOM and mocked localStorage. A "reload" is a fresh run
// of the slice with the same storage.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var slice = js.match(/  var TOTAL_HIGH_SCORE_KEY = [\s\S]*?\n  renderHudHighScore\(\);\n/);

function makeStorage() {
  var data = {};
  return {
    data: data,
    getItem: function(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function(k, v) { data[k] = String(v); }
  };
}

function loadPage(storage) {
  var el = { textContent: '' };
  var document = {
    querySelectorAll: function(sel) { return sel === '.hud-total-high-score' ? [el] : []; }
  };
  var window = { localStorage: storage };
  var api = new Function('window', 'document',
    'var totalScore = 0;' + slice[0] +
    'return { el: function() { return el; }, setTotal: function(n) { totalScore = n; }, update: updateTotalHighScore };'.replace('el: function() { return el; }, ', '')
  )(window, document);
  api.el = el;
  return api;
}

test('markup has exactly one total high score element', function() {
  assert.strictEqual(html.split('<div class="hud-total-high-score"></div>').length - 1, 1);
});

test('empty when nothing is stored or value is invalid', function() {
  var s = makeStorage();
  assert.strictEqual(loadPage(s).el.textContent, '');
  s.setItem('tableTossinTotalHighScore', 'junk');
  assert.strictEqual(loadPage(s).el.textContent, '');
});

test('saves only when higher and shows after reload', function() {
  var s = makeStorage();
  var page = loadPage(s);
  page.setTotal(120);
  page.update();
  assert.strictEqual(s.data.tableTossinTotalHighScore, '120');
  assert.strictEqual(page.el.textContent, 120);
  page.setTotal(50);
  page.update();
  assert.strictEqual(s.data.tableTossinTotalHighScore, '120');
  assert.strictEqual(loadPage(s).el.textContent, 120);
});
