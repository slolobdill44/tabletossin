// Run with: node --test test/bonus-slide.test.js
// While the pull is held, the active hammo must stay on the whacker and the
// toss-counting check must not fire. The real helper and gate are sliced out
// of lib/hamhuckin.js.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var Matter = require('../lib/matter.js');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function buildHold() {
  var start = js.indexOf('  var WHACKER_TIP_HOLD_X');
  var end = js.indexOf('  var hammo = spawnHammo();\n  var hammos', start);
  assert.ok(start > -1 && end > start, 'hold helper not found');
  return new Function('Matter', 'whacker', js.slice(start, end) + '\nreturn holdHammoOnWhacker;');
}

test('toss gate is skipped while pullHeld and the hold runs only while pulled', function() {
  assert.ok(/if \(!pullHeld && leftLaunchArea && hammo\._counted !== true\)/.test(js));
  assert.ok(/if \(pullHeld && !hammo\._counted\) \{\s+holdHammoOnWhacker\(hammo\);/.test(js));
});

test('max-power pull keeps the hammo on the whacker, no toss until release', function() {
  var engine = Matter.Engine.create();
  var Constraint = Matter.Constraint;
  var whacker = Matter.Bodies.rectangle(200, 380, 190, 40);
  var rest = { x: 325, y: 324 };
  var pulled = { x: 120, y: 490 };
  var anchor = { x: rest.x, y: rest.y };
  var pivot = Constraint.create({ pointA: { x: 125, y: 385 }, bodyB: whacker, pointB: { x: -75, y: 5 }, stiffness: 1 });
  var spring = Constraint.create({ pointA: anchor, bodyB: whacker, pointB: { x: 75, y: 5 }, stiffness: 0.15, damping: 0.02, length: 0 });
  var hammo = Matter.Bodies.rectangle(225, 330, 40, 40);
  Matter.World.add(engine.world, [whacker, pivot, spring, hammo]);
  var hold = buildHold()(Matter, whacker);

  var pullHeld = true;
  var counted = false;
  for (var i = 0; i < 600; i++) {
    anchor.x += (pulled.x - anchor.x) * 0.017;
    anchor.y += (pulled.y - anchor.y) * 0.017;
    Matter.Engine.update(engine, 1000 / 60);
    if (pullHeld && !hammo._counted) hold(hammo);
    if (pullHeld && (hammo.position.x > 400 || hammo.position.y > 500)) counted = true;
    var dx = hammo.position.x - whacker.position.x;
    var dy = hammo.position.y - whacker.position.y;
    assert.ok(Math.hypot(dx, dy) < 110, 'hammo left the whacker at step ' + i);
  }
  assert.strictEqual(counted, false);
  assert.strictEqual(hammo._counted, undefined);

  // Release: the hold is inactive and the spring flings the hammo as usual.
  pullHeld = false;
  anchor.x = rest.x;
  anchor.y = rest.y;
  var moved = false;
  for (var j = 0; j < 120; j++) {
    Matter.Engine.update(engine, 1000 / 60);
    if (hammo.speed > 5) moved = true;
  }
  assert.ok(moved, 'hammo launches after release');
});
