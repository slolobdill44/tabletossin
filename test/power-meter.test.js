// Run with: node --test test/power-meter.test.js
// Runs the game's real setPowerPercent(), getPowerMeterPullFill() and
// updatePowerMeter() (extracted from lib/hamhuckin.js) with simulated time.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function extract(re, label) {
  var m = re.exec(js);
  assert.ok(m, label + ' not found');
  return m[0];
}

function makeMeter() {
  var src = [
    extract(/function setPowerPercent\(fill, active\) \{[\s\S]*?\n  \}\n/, 'setPowerPercent'),
    extract(/function getPowerMeterPullFill\(heldMs\) \{[\s\S]*?\n  \}\n/, 'getPowerMeterPullFill'),
    extract(/function updatePowerMeter\(now\) \{[\s\S]*?\n  \}\n/, 'updatePowerMeter')
  ].join('\n');
  var text = '0%';
  var el = {
    classList: { toggle: function() {} },
    set textContent(v) { text = v; },
    get textContent() { return text; }
  };
  var state = {
    gameOver: false, pickingNew: false, fallingHammo: false,
    awaitingBonusEndContinue: false, awaitingRoundEndContinue: false,
    pullHeld: false, whackerPullProgress: 0
  };
  var body = 'var POWER_METER_DRAIN_MS = 350, POWER_METER_FULL_MS = 2000;\n' +
    'var powerMeterFill = 0, powerMeterLastDraw = null, powerMeterPullStart = null,\n' +
    '    powerMeterReleaseStart = null, powerMeterReleaseFill = 0, powerPercentText = "0%";\n' +
    'var levelIntroElement = { classList: { contains: function() { return false; } } };\n' +
    'var gameOver, pickingNew, fallingHammo, awaitingBonusEndContinue, awaitingRoundEndContinue, pullHeld, whackerPullProgress;\n' +
    'function sync() { gameOver = s.gameOver; pickingNew = s.pickingNew; fallingHammo = s.fallingHammo;\n' +
    '  awaitingBonusEndContinue = s.awaitingBonusEndContinue; awaitingRoundEndContinue = s.awaitingRoundEndContinue;\n' +
    '  pullHeld = s.pullHeld; whackerPullProgress = s.whackerPullProgress; }\n' +
    src + '\n' +
    'return { step: function(now) { sync(); return updatePowerMeter(now); },\n' +
    '  fill: function() { return powerMeterFill; } };';
  var api = new Function('powerPercentEl', 's', body)(el, state);
  return { api: api, el: el, state: state };
}

test('fill drains to 0 within 350ms of release and readout shows 0%', function() {
  var m = makeMeter();
  var now = 1000;
  m.state.pullHeld = true;
  for (var i = 0; i < 60; i++) {
    now += 1000 / 60;
    m.state.whackerPullProgress = Math.min(1, i / 60);
    m.api.step(now);
  }
  assert.ok(m.api.fill() > 0.5);
  m.state.pullHeld = false;
  m.state.whackerPullProgress = 0;
  var releaseAt = now;
  var prev = m.api.fill();
  while (now - releaseAt < 400) {
    now += 1000 / 60;
    m.api.step(now);
    assert.ok(m.api.fill() <= prev);
    prev = m.api.fill();
  }
  assert.strictEqual(m.api.fill(), 0);
  assert.strictEqual(m.el.textContent, '0%');
});

test('a stalled frame after release still lands on exactly 0', function() {
  var m = makeMeter();
  m.state.pullHeld = true;
  m.state.whackerPullProgress = 0.9;
  m.api.step(100);
  m.api.step(2200);
  m.state.pullHeld = false;
  m.api.step(2216);
  m.api.step(2216 + 350);
  assert.strictEqual(m.api.fill(), 0);
});

test('hidden states reset the meter to 0 with no residual fill', function() {
  var m = makeMeter();
  m.state.pullHeld = true;
  m.state.whackerPullProgress = 0.8;
  m.api.step(100);
  m.api.step(600);
  assert.ok(m.api.fill() > 0);
  m.state.pullHeld = false;
  m.state.pickingNew = true;
  assert.strictEqual(m.api.step(616), false);
  assert.strictEqual(m.api.fill(), 0);
  assert.strictEqual(m.el.textContent, '0%');
  m.state.pickingNew = false;
  m.api.step(632);
  assert.strictEqual(m.api.fill(), 0);
});
