// Run with: node --test
// Drives the game's real power-readout code (extracted from lib/hamhuckin.js:
// setPowerPercent, getPowerMeterPullFill and the afterRender frame logic)
// against a fake .hud-power-percent element and a fake Date.now, no browser.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

var start = js.indexOf('  var POWER_METER_DRAIN_MS');
var end = js.indexOf('    var t = powerMeterFill;', start);
assert.ok(start > 0 && end > start, 'power meter code not found');
var src = js.slice(start, end)
  .replace('function getWhackerPullProgress', 'function _unusedPullProgress')
  .replace(/Events\.on\(render, 'afterRender', function\(\) \{/, 'function frame() {') + '  }\n';
var DRAIN_MS = Number(/POWER_METER_DRAIN_MS = (\d+)/.exec(src)[1]);

var STEP_MS = 1000 / 60;

function makeHarness() {
  var classes = {};
  var attrs = {
    role: 'status',
    'aria-live': 'polite',
    'aria-label': 'Power level, redder = stronger'
  };
  var el = {
    textContent: '0%',
    classList: {
      toggle: function(name, on) { classes[name] = !!on; },
      contains: function(name) { return !!classes[name]; }
    },
    getAttribute: function(name) { return attrs[name]; }
  };
  var h = {
    el: el, now: 1000, introActive: false,
    state: {
      whackerPullProgress: 0, pullHeld: false, gameOver: false, pickingNew: false,
      fallingHammo: false, awaitingBonusEndContinue: false, awaitingRoundEndContinue: false
    }
  };
  var intro = { classList: { contains: function(n) { return n === 'active' && h.introActive; } } };
  var make = new Function('document', 'levelIntroElement', 'Date', 'S',
    'var whackerPullProgress, pullHeld, gameOver, pickingNew, fallingHammo,' +
    ' awaitingBonusEndContinue, awaitingRoundEndContinue;\n' +
    'function sync() { whackerPullProgress = S.whackerPullProgress; pullHeld = S.pullHeld;' +
    ' gameOver = S.gameOver; pickingNew = S.pickingNew; fallingHammo = S.fallingHammo;' +
    ' awaitingBonusEndContinue = S.awaitingBonusEndContinue;' +
    ' awaitingRoundEndContinue = S.awaitingRoundEndContinue; }\n' +
    src + '\nreturn function() { sync(); frame(); };');
  h.frame = make({ querySelector: function() { return el; } }, intro,
    { now: function() { return h.now; } }, h.state);
  h.advance = function(ms) {
    var until = h.now + ms;
    while (h.now < until) { h.now = Math.min(h.now + STEP_MS, until); h.frame(); }
  };
  return h;
}

// Step the pull up frame by frame until whackerPullProgress reaches target.
function pullTo(h, target) {
  h.state.pullHeld = true;
  var guard = 0;
  while (h.state.whackerPullProgress < target && guard++ < 1000) {
    h.state.whackerPullProgress = Math.min(target, h.state.whackerPullProgress + 0.02);
    h.now += STEP_MS;
    h.frame();
  }
  assert.ok(guard < 1000);
}

function assertAria(el) {
  assert.strictEqual(el.getAttribute('role'), 'status');
  assert.strictEqual(el.getAttribute('aria-live'), 'polite');
  assert.strictEqual(el.getAttribute('aria-label'), 'Power level, redder = stronger');
}

test('index.html readouts carry the live-region attributes', function() {
  var tags = html.match(/<div class="hud-power-percent"[^>]*>/g) || [];
  assert.ok(tags.length >= 1);
  tags.forEach(function(tag) {
    assert.ok(/role="status"/.test(tag), tag);
    assert.ok(/aria-live="polite"/.test(tag), tag);
    assert.ok(/aria-label="Power level, redder = stronger"/.test(tag), tag);
  });
});

test('holding the pull to 0.6 reads 60% and keeps its live-region attributes', function() {
  var h = makeHarness();
  pullTo(h, 0.6);
  assert.strictEqual(h.el.textContent, '60%');
  assertAria(h.el);
});

test('after release the readout drains proportionally to 0% over POWER_METER_DRAIN_MS', function() {
  var h = makeHarness();
  pullTo(h, 0.6);
  assert.strictEqual(h.el.textContent, '60%');
  h.state.pullHeld = false;
  h.advance(DRAIN_MS / 2);
  var half = parseInt(h.el.textContent, 10);
  assert.ok(Math.abs(half - 30) <= 2, 'expected ~30% at half drain, got ' + half + '%');
  assertAria(h.el);
  h.advance(DRAIN_MS / 2 + STEP_MS);
  assert.strictEqual(h.el.textContent, '0%');
});

test('.active is on while playing and removed on game over or level intro', function() {
  var h = makeHarness();
  pullTo(h, 0.6);
  assert.strictEqual(h.el.classList.contains('active'), true);

  h.state.gameOver = true;
  h.advance(STEP_MS);
  assert.strictEqual(h.el.classList.contains('active'), false);
  assert.strictEqual(h.el.textContent, '0%');

  h.state.gameOver = false;
  h.advance(STEP_MS);
  assert.strictEqual(h.el.classList.contains('active'), true);

  h.introActive = true;
  h.advance(STEP_MS);
  assert.strictEqual(h.el.classList.contains('active'), false);
  h.introActive = false;
});
