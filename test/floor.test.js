// Run with: node --test
// Guards the floor extension: the real `ground` body is sliced out of
// lib/hamhuckin.js (it lives inside gameStart()) and built with real Matter.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var Matter = require('../lib/matter.js');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var m = /  var ground = Bodies\.rectangle\([\s\S]*?\n\s*\}\);\n/.exec(js);
assert.ok(m, 'ground definition not found');

var BOX = 20;

function settle(x) {
  var engine = Matter.Engine.create();
  var ground = new Function('Bodies', m[0] + '\nreturn ground;')(Matter.Bodies);
  var box = Matter.Bodies.rectangle(x, 0, BOX, BOX);
  Matter.Body.setVelocity(box, { x: 0, y: 10 });
  Matter.World.add(engine.world, [ground, box]);
  for (var i = 0; i < 60; i++) Matter.Engine.update(engine, 1000 / 60);
  return { box: box, floorY: ground.bounds.min.y - BOX / 2 };
}

test('ground spans the full canvas plus buffer', function() {
  var ground = new Function('Bodies', m[0] + '\nreturn ground;')(Matter.Bodies);
  assert.ok(ground.bounds.min.x <= -20, 'min.x=' + ground.bounds.min.x);
  assert.ok(ground.bounds.max.x >= 1070, 'max.x=' + ground.bounds.max.x);
});

[1060, 1020, 200, -10].forEach(function(x) {
  test('body dropped at x=' + x + ' lands on the floor', function() {
    var r = settle(x);
    assert.ok(Math.abs(r.box.position.y - r.floorY) <= 5,
      'y=' + r.box.position.y + ' expected ~' + r.floorY);
    assert.ok(Math.abs(r.box.velocity.y) < 0.01, 'vy=' + r.box.velocity.y);
  });
});
