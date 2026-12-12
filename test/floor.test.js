// Run with: node --test test/floor.test.js
// The invisible static floor sits just below the table so objects that fall
// off the side rest on it. Its real source is sliced out of lib/hamhuckin.js
// and built over the vendored Matter.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var Matter = require('../lib/matter.js');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function buildFloor(engine) {
  var start = js.indexOf('  var TABLE_TOP_Y = 500;');
  var tail = "Matter.Events.on(engine, 'collisionActive', settleOnFloor);";
  var end = js.indexOf(tail, start);
  assert.ok(start > -1 && end > start, 'floor block not found');
  var src = js.slice(start, end) + tail + '\nreturn floor;';
  return new Function('Matter', 'engine', src)(Matter, engine);
}

test('floor is a static, invisible, friction-1 body just under the table', function() {
  var floor = buildFloor(Matter.Engine.create());
  assert.strictEqual(floor.label, 'floor');
  assert.strictEqual(floor.isStatic, true);
  assert.strictEqual(floor.friction, 1);
  assert.strictEqual(floor.render.visible, false);
  assert.strictEqual(floor.position.x, 525);
  assert.strictEqual(floor.position.y, 538);
  assert.strictEqual(floor.bounds.max.x - floor.bounds.min.x, 1050);
});

test('floor is added to the world next to the landing pad', function() {
  assert.ok(/landingPad,\n\s+floor\n\s+\]\);/.test(js));
});

test('a hammo falling at x=820 never ends up below the floor', function() {
  var engine = Matter.Engine.create();
  var floor = buildFloor(engine);
  Matter.World.add(engine.world, floor);
  var hammo = Matter.Bodies.rectangle(820, 300, 40, 40);
  Matter.Body.setVelocity(hammo, { x: 0, y: 5 });
  Matter.World.add(engine.world, hammo);
  for (var i = 0; i < 60; i++) Matter.Engine.update(engine, 1000 / 60);
  assert.ok(hammo.position.y <= floor.position.y, 'y=' + hammo.position.y);
});

test('a hammo dropped onto the floor comes to rest', function() {
  var engine = Matter.Engine.create();
  var floor = buildFloor(engine);
  Matter.World.add(engine.world, floor);
  var hammo = Matter.Bodies.rectangle(400, 300, 40, 40);
  Matter.World.add(engine.world, hammo);
  for (var i = 0; i < 180; i++) Matter.Engine.update(engine, 1000 / 60);
  assert.ok(hammo.position.y < floor.position.y, 'y=' + hammo.position.y);
  assert.ok(hammo.speed < 1, 'speed=' + hammo.speed);
});

test('startLevel re-adds the floor after World.clear, never into hammos[]', function() {
  assert.ok(/World\.add\(engine\.world, \[whacker, whackerPivot, whackerReturn, hammo, landingPad, floor\]\);/.test(js));
  assert.ok(!/hammos\.push\(floor\)/.test(js));
});
