// Run with: node test/bonus-timer.test.js
// Guards the bonus-mode countdown. The game has no updateBonusTimer(); the
// countdown is inline in the game loop's bonus branch, so this extracts that
// real block from lib/hamhuckin.js and drives it with a mocked Date.now. The
// timer shows the remaining seconds as toFixed(2) in .bonus-timer-value once
// 500ms have elapsed, and at BONUS_DELAY_MS the next bonus shot is awarded
// (the real startBonusEndSequence only fires on a fall, see bonus-end.test.js).
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var BONUS_DELAY_MS = require('../lib/constants.js').BONUS_DELAY_MS;

var m = /        var elapsed = Date\.now\(\) - lastShotTime;\n[\s\S]*?lockBonusBaseline\(\);\n        \}\n/.exec(js);
assert.ok(m, 'bonus timer block not found');

function makeTimer() {
  var now = 1000000;
  var s = { awards: 0, hides: 0, baselines: 0, activeAdds: 0 };
  var valueEl = { innerText: '0.00' };
  var timerEl = { classList: { add: function() { s.activeAdds++; } } };
  var run = new Function('Date', 'bonusTimerEl', 'bonusTimerValueEl', 'BONUS_DELAY_MS', 'st',
    'var shotCount = 0; var lastShotTime = null; var hammo; var hammos = [];\n' +
    'var World = { add: function() {} }; var engine = { world: {} };\n' +
    'var shotCountText = [{}];\n' +
    'function spawnHammo() { return {}; }\n' +
    'function celebrateBonus() { st.awards++; }\n' +
    'function hideBonusTimer() { st.hides++; }\n' +
    'function lockBonusBaseline() { st.baselines++; }\n' +
    'return {\n' +
    '  start: function() { lastShotTime = Date.now(); shotCount = 0; },\n' +
    '  tick: function() {\n' +
    '    if (shotCount === 0 && lastShotTime) {\n' + m[0] + '    }\n' +
    '  }\n' +
    '};');
  var game = run({ now: function() { return now; } }, timerEl, valueEl, BONUS_DELAY_MS, s);
  return {
    s: s, el: valueEl, game: game,
    advance: function(ms) { now += ms; game.tick(); }
  };
}

test('timer text is untouched for the first 500ms', function() {
  var t = makeTimer();
  t.game.start();
  t.advance(400);
  assert.strictEqual(t.el.innerText, '0.00');
  assert.strictEqual(t.s.activeAdds, 0);
});

test('timer text counts down each second toward the bonus delay', function() {
  var t = makeTimer();
  t.game.start();
  var seen = [];
  for (var sec = 1; sec * 1000 < BONUS_DELAY_MS; sec++) {
    t.advance(1000);
    seen.push(t.el.innerText);
  }
  assert.deepStrictEqual(seen, ['1.50', '0.50']);
  assert.strictEqual(t.s.awards, 0);
});

test('reaching BONUS_DELAY_MS awards the next shot and hides the timer', function() {
  var t = makeTimer();
  t.game.start();
  t.advance(BONUS_DELAY_MS - 100);
  assert.strictEqual(t.el.innerText, '0.10');
  assert.strictEqual(t.s.awards, 0);
  t.advance(100);
  assert.strictEqual(t.s.awards, 1);
  assert.strictEqual(t.s.hides, 1);
  assert.strictEqual(t.s.baselines, 1);
});

test('further clock advances no longer update the text or re-trigger', function() {
  var t = makeTimer();
  t.game.start();
  t.advance(BONUS_DELAY_MS);
  var text = t.el.innerText;
  t.advance(1000);
  t.advance(1000);
  assert.strictEqual(t.el.innerText, text);
  assert.strictEqual(t.s.awards, 1);
});
