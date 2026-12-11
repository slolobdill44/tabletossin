// Run with: node test/hud-power-percent.test.js
// Loads index.html into jsdom and runs the game's real power-readout code
// (sliced from lib/hamhuckin.js, as in power-readout-aria-live.test.js) in
// that window, then checks the .hud-power-percent text and .active class.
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
  .replace(/Events\.on\(render, 'afterRender', function\(\) \{/, 'function frame() {') + '  }\n';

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
    'var levelIntroElement = document.createElement("div");' + src, ctx);
  return {
    el: win.document.querySelector('.hud-power-percent'),
    set: function(name, v) { win[name] = v; },
    frame: function(ms) { clock.now += ms === undefined ? STEP_MS : ms; vm.runInContext('frame()', ctx); }
  };
}

test('pull progress reads as a rounded percentage while pulling', { skip: !JSDOM && 'jsdom not installed' }, function() {
  [[0, '0%'], [0.25, '25%'], [0.5, '50%'], [0.75, '75%'], [1, '100%']].forEach(function(c) {
    var g = makeGame();
    g.set('pullHeld', true);
    g.set('whackerPullProgress', c[0]);
    g.frame();
    assert.strictEqual(g.el.textContent, c[1]);
    assert.ok(g.el.classList.contains('active'));
  });
});

test('readout drains to 0% after release and is hidden once the round is not live', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = makeGame();
  g.set('pullHeld', true);
  g.set('whackerPullProgress', 0.5);
  g.frame();
  assert.strictEqual(g.el.textContent, '50%');
  g.set('pullHeld', false);
  g.frame(); // starts the drain clock
  g.frame(1000);
  assert.strictEqual(g.el.textContent, '0%');
  assert.ok(g.el.classList.contains('active'), 'idle readout stays shown at 0%');
  g.set('gameOver', true);
  g.frame();
  assert.ok(!g.el.classList.contains('active'), '.active removed when not playing');
});
