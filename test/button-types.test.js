// Run with: node --test test/button-types.test.js
// Every button is an explicit type="button" with an accessible name; the
// dynamically created touch buttons in lib/hamhuckin.js are checked by source.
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
var skip = !JSDOM && 'jsdom not installed';

test('every <button> in index.html has type="button"', { skip: skip }, function() {
  var doc = new JSDOM(html).window.document;
  var buttons = doc.querySelectorAll('button');
  assert.ok(buttons.length > 0);
  Array.prototype.forEach.call(buttons, function(b) {
    assert.strictEqual(b.getAttribute('type'), 'button', 'type: ' + (b.id || b.className));
  });
});

test('named buttons carry their aria-labels when present', { skip: skip }, function() {
  var doc = new JSDOM(html).window.document;
  var expected = { 'pause-btn': 'Pause game', 'level-start-btn': 'Start level', 'quit-btn': 'Quit to title' };
  assert.ok(doc.getElementById('pause-btn'), 'pause button exists');
  Object.keys(expected).forEach(function(id) {
    var el = doc.getElementById(id);
    if (el) assert.strictEqual(el.getAttribute('aria-label'), expected[id], id);
  });
});

test('buttons created in hamhuckin.js set type, id and aria-label', function() {
  var specs = { quitBtn: ['quit-btn', 'Quit to title'], restartBtn: ['restart-btn', 'Restart game'] };
  Object.keys(specs).forEach(function(v) {
    assert.ok(js.indexOf(v + " = document.createElement('button')") !== -1, v + ' created');
    assert.ok(js.indexOf(v + ".type = 'button'") !== -1, v + ' type');
    assert.ok(js.indexOf(v + ".id = '" + specs[v][0] + "'") !== -1, v + ' id');
    assert.ok(js.indexOf(v + ".setAttribute('aria-label', '" + specs[v][1] + "')") !== -1, v + ' label');
  });
  var count = (js.match(/createElement\(['"]button['"]\)/g) || []).length;
  var typed = (js.match(/\.type = 'button'/g) || []).length;
  assert.ok(typed >= count, 'every created button is typed');
});

test('global button focus-visible rule uses the accent outline', function() {
  assert.ok(/button:focus-visible[^{]*\{[^}]*outline:\s*2px solid #ffae3d;/.test(css));
});
