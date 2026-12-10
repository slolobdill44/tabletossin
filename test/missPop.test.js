// Run with: node test/missPop.test.js
// Verifies the red "Miss!" pop: created once for a hammo that falls off the
// table, never for a scored one. The real createMissPop and detection loop
// are extracted from lib/hamhuckin.js and run against stub bodies.
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function grab(re, label) {
  var m = re.exec(js);
  assert.ok(m, label + ' not found in lib/hamhuckin.js');
  return m[0];
}

var ttlSrc = grab(/  var MISS_POP_TTL_MS = [^;]*;/, 'MISS_POP_TTL_MS');
var createSrc = grab(/  function createMissPop\(body\) \{\n[\s\S]*?\n  \}\n/, 'createMissPop');
var offSrc = grab(/  var OFFSCREEN_REMOVE_Y = [^;]*;/, 'OFFSCREEN_REMOVE_Y');
var loopSrc = grab(/    for \(var mi = 0; mi < hammos\.length; mi\+\+\) \{\n[\s\S]*?\n    \}\n(?=  \}\);)/, 'miss pop loop');

var scorePops = [];
var hammos = [];
var game = new Function('scorePops', 'hammos', 'Matter', 'scoreBounds',
  offSrc + '\n' + ttlSrc + '\n' + createSrc +
  '\nreturn { run: function() {\n' + loopSrc + '\n} };')(
  scorePops, hammos,
  { Bounds: { overlaps: function(a) { return a.inScore; } } },
  {}
);

function body(y, extra) {
  var b = { position: { x: 640, y: y }, bounds: { inScore: false } };
  for (var k in extra) b[k] = extra[k];
  return b;
}

// On the table: no pop.
var onTable = body(400, {});
hammos.push(onTable);
game.run();
assert.strictEqual(scorePops.length, 0, 'no pop while still in play');

// Falls off the table: one Miss! pop at its position.
onTable.position.y = 580;
game.run();
assert.strictEqual(scorePops.length, 1);
assert.strictEqual(scorePops[0].type, 'missPop');
assert.strictEqual(scorePops[0].text, 'Miss!');
assert.strictEqual(scorePops[0].ttl, 1200);
assert.strictEqual(scorePops[0].fill, '#ff5555');
assert.strictEqual(scorePops[0].x, 640);
assert.strictEqual(scorePops[0].y, 580);
assert.ok(onTable._missed);

// Second tick: no duplicate.
onTable.position.y = 900;
game.run();
assert.strictEqual(scorePops.length, 1, 'no duplicate pop');

// Scored hammo that fell: no miss pop.
hammos.push(body(1600, { _scored: true }));
game.run();
assert.strictEqual(scorePops.length, 1, 'no pop for a scored hammo');

// Low but still inside the score column: no pop.
hammos.push(body(570, { bounds: { inScore: true } }));
game.run();
assert.strictEqual(scorePops.length, 1, 'no pop inside score bounds');

// Far off-screen: pop regardless of bounds.
hammos.push(body(1600, { bounds: { inScore: true } }));
game.run();
assert.strictEqual(scorePops.length, 2, 'pop past OFFSCREEN_REMOVE_Y');

console.log('missPop tests passed');
