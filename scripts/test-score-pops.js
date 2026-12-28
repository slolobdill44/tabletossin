// Run with: node scripts/test-score-pops.js
// Verifies the SCORE_POP_SETTLE_TICKS debounce for +1 score pops. The real
// per-tick score-pop loop and constant are extracted from lib/hamhuckin.js
// and run against stub bodies with a minimal Matter/combo mock.
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function grab(re, label) {
  var m = re.exec(js);
  assert.ok(m, label + ' not found in lib/hamhuckin.js');
  return m[0];
}

var settleSrc = grab(/  var SCORE_POP_SETTLE_TICKS = [^;]*;/, 'SCORE_POP_SETTLE_TICKS');
var offscreenSrc = grab(/  var OFFSCREEN_REMOVE_Y = [^;]*;/, 'OFFSCREEN_REMOVE_Y');
var loopSrc = grab(/    for \(var si = 0; si < hammos\.length; si\+\+\) \{\n[\s\S]*?\n    \}\n(?=\n    \/\/ Bonus-mode zoom-out)/, 'score pop loop');

var pops = [];
var tick = new Function('hammos', 'Matter', 'scoreBounds', 'spawnScorePop',
  'comboRecordToss', 'comboCheckMiss',
  settleSrc + '\n' + offscreenSrc + '\nreturn { ticks: SCORE_POP_SETTLE_TICKS, run: function() {\n' + loopSrc + '\n} };');

var hammos = [];
var game = tick(
  hammos,
  { Bounds: { overlaps: function() { return true; } } },
  {},
  function(x, y, text) { pops.push(text); },
  function() {},
  function() {}
);
var N = game.ticks;
assert.ok(N > 1, 'SCORE_POP_SETTLE_TICKS should be > 1');

function body() {
  return {
    position: { x: 300, y: 400 },
    bounds: { min: { x: 280, y: 380 }, max: { x: 320, y: 420 } },
    speed: 0
  };
}

function step(n) {
  for (var i = 0; i < n; i++) game.run();
}

// Fewer than N settled ticks, then a fast tick: no pop, counter resets.
var b = body();
hammos.push(b);
step(N - 1);
assert.strictEqual(pops.length, 0, 'no pop before the settle threshold');
assert.strictEqual(b._scoreTicks, N - 1);
b.speed = 2;
step(1);
assert.strictEqual(pops.length, 0, 'no pop after speed spike');
assert.strictEqual(b._scoreTicks, 0, 'tick counter resets');
assert.ok(!b._scored);
b.speed = 0;
step(N - 1);
assert.strictEqual(pops.length, 0, 'counter restarts from zero after reset');

// N consecutive settled ticks: exactly one +1, no duplicates.
hammos.length = 0;
pops.length = 0;
var c = body();
hammos.push(c);
step(N);
assert.deepStrictEqual(pops, ['+1']);
assert.strictEqual(c._scored, true);
step(N * 3);
assert.deepStrictEqual(pops, ['+1'], 'no duplicate pops on further stable ticks');

console.log('score pop debounce tests passed');
