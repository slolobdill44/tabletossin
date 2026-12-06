// Run with: node --test test/floor.test.js
// There is no floor: thrown objects fall off the bottom of the canvas.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var Matter = require('../lib/matter.js');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

test('no ground body is defined or added to the world', function() {
  assert.ok(!/\bground\b/.test(js), 'found a `ground` reference');
});

test('a falling body passes y=602 and is never stopped', function() {
  var engine = Matter.Engine.create();
  var box = Matter.Bodies.rectangle(200, 0, 20, 20);
  Matter.World.add(engine.world, box);
  for (var i = 0; i < 240; i++) Matter.Engine.update(engine, 1000 / 60);
  assert.ok(box.position.y > 700, 'y=' + box.position.y);
  assert.ok(box.velocity.y > 1, 'vy=' + box.velocity.y);
});
