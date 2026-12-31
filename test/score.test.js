// Run with: node --test
// Runs the game's real calcScore() (extracted from lib/hamhuckin.js) against
// mock bodies, with Matter.Query.region faked as a plain bounds check.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function scoreOf(body) {
  var m = /  function calcScore\(\) \{\n[\s\S]*?\n  \}\n/.exec(js);
  assert.ok(m, 'calcScore not found');
  var scoreBounds = { min: { x: 100, y: -1200 }, max: { x: 500, y: 480 } };
  var Matter = {
    Query: {
      region: function(bodies, bounds) {
        return bodies.filter(function(b) {
          return b.position.x >= bounds.min.x && b.position.x <= bounds.max.x &&
            b.position.y >= bounds.min.y && b.position.y <= bounds.max.y;
        });
      }
    }
  };
  var run = new Function('Matter', 'hammos', 'scoreBounds', 'FORCED_SETTLE_SPEED', m[0] + '\nreturn calcScore;');
  return run(Matter, [body], scoreBounds, 2)();
}

test('settled body inside the scoring bounds is counted', function() {
  assert.strictEqual(scoreOf({ position: { x: 300, y: 400 }, speed: 0.5, _scored: true }), 1);
});

test('body inside the bounds moving at speed >= 2 is not counted', function() {
  assert.strictEqual(scoreOf({ position: { x: 300, y: 400 }, speed: 2, _scored: true }), 0);
});

test('slow body outside the scoring bounds is not counted', function() {
  assert.strictEqual(scoreOf({ position: { x: 800, y: 400 }, speed: 0.5, _scored: true }), 0);
});

test('calcScore and areAllHammosDone share the speed < 2 threshold', function() {
  assert.ok(/h\.speed < FORCED_SETTLE_SPEED\) \|\| h\._forcedSettled/.test(js));
  assert.ok(/h\._forcedSettled \|\| h\.speed < FORCED_SETTLE_SPEED\) return/.test(js));
});
