// Run with: node test/power-meter-clamp.test.js
// Slices the real power-meter code out of lib/hamhuckin.js (as in
// hud-power-percent.test.js) and checks the fill and readout stay in 0-100%.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');

var JSDOM = null;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');

var start = js.indexOf('  var POWER_METER_DRAIN_MS');
var end = js.indexOf('    var t = powerMeterFill;', start);
assert.ok(start > 0 && end > start, 'power meter code not found');
var src = js.slice(start, end)
  .replace('function getWhackerPullProgress', 'function _unusedPullProgress')
  .replace(/Events\.on\(render, 'afterRender', function\(\) \{(\s+if \(gamePaused\) return;\s+var now)/, 'function frame() {$1') + '  }\n';

var STEP_MS = 1000 / 60;

function makeGame() {
  var dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), { runScripts: 'outside-only' });
  var win = dom.window;
  var ctx = dom.getInternalVMContext();
  var clock = { now: 1000 };
  win.__clock = clock;
  vm.runInContext(
    'var Date = { now: function() { return __clock.now; } };' +
    'var whackerPullProgress = 0, pullHeld = false, gameOver = false, pickingNew = false,' +
    ' fallingHammo = false, awaitingBonusEndContinue = false, awaitingRoundEndContinue = false,' +
    ' gamePaused = false;' +
    'var render = {}, Events = { on: function() {} };' +
    'var levelIntroElement = document.createElement("div");' + src, ctx);
  return {
    els: Array.prototype.slice.call(win.document.querySelectorAll('.hud-power-percent')),
    set: function(name, v) { win[name] = v; },
    get: function(name) { return vm.runInContext(name, ctx); },
    run: function(code) { return vm.runInContext(code, ctx); },
    frame: function(ms) { clock.now += ms === undefined ? STEP_MS : ms; vm.runInContext('frame()', ctx); }
  };
}

test('clamp keeps pull progress values in [0, 1]', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = makeGame();
  [[-0.05, 0], [1.23, 1], [0.4, 0.4], [NaN, 0]].forEach(function(c) {
    var out = g.run('clampUnit(' + String(c[0]) + ')');
    assert.ok(out >= 0 && out <= 1);
    assert.strictEqual(out, c[1]);
  });
});

test('readout stays within 0-100% for out-of-range pulls and ends at 0% after the drain', { skip: !JSDOM && 'jsdom not installed' }, function() {
  [[-0.05, 0], [1.23, 100], [0.5, 50], [NaN, 0]].forEach(function(c) {
    var g = makeGame();
    assert.ok(g.els.length > 0, 'readout element exists');
    g.set('pullHeld', true);
    g.set('whackerPullProgress', c[0]);
    g.frame();
    g.els.forEach(function(el) {
      assert.strictEqual(el.textContent, c[1] + '%');
    });
    g.set('pullHeld', false);
    g.frame();
    for (var i = 0; i < 40; i++) {
      g.frame(20);
      var fill = g.get('powerMeterFill');
      assert.ok(fill >= 0 && fill <= 1, 'fill in range while draining');
      g.els.forEach(function(el) {
        var n = parseInt(el.textContent, 10);
        assert.ok(n >= 0 && n <= 100, 'readout in range while draining');
      });
    }
    g.els.forEach(function(el) { assert.strictEqual(el.textContent, '0%'); });
  });
});
