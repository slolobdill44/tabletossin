// Run with: node --test test/floor-extend.test.js
// Boots the real index.html + gameStart() in jsdom and checks the invisible
// floor spans the full 1050px canvas, so objects rolling off the right side of
// the table (which ends near x = 805) land on it instead of disappearing.
// No leaderboard scores are submitted; fetch is stubbed to reject.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var root = path.join(__dirname, '..');

function boot() {
  var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    .replace(/<script[\s\S]*?<\/script>/g, '');
  var dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
  var w = dom.window;

  // Canvas is not implemented in jsdom: hand back a no-op 2d context.
  var ctx = new Proxy({}, {
    get: function(t, k) {
      if (k === 'canvas') return w.document.createElement('canvas');
      if (k === 'measureText') return function() { return { width: 0 }; };
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        return function() { return { addColorStop: function() {} }; };
      }
      return k in t ? t[k] : function() {};
    },
    set: function(t, k, v) { t[k] = v; return true; }
  });
  w.HTMLCanvasElement.prototype.getContext = function() { return ctx; };
  w.matchMedia = w.matchMedia || function() {
    return { matches: false, addEventListener: function() {}, addListener: function() {} };
  };
  w.fetch = function() { return Promise.reject(new Error('no network in tests')); };
  w.scrollTo = function() {};

  w.eval(fs.readFileSync(path.join(root, 'lib', 'constants.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(root, 'lib', 'matter.js'), 'utf8'));

  // Capture the game's engine so the test can inspect world.bodies.
  var engines = [];
  var realCreate = w.Matter.Engine.create;
  w.Matter.Engine.create = function() {
    var e = realCreate.apply(this, arguments);
    engines.push(e);
    return e;
  };

  // hamhuckin.js is an ES module: load it in Node with the jsdom globals in place.
  var saved = {};
  ['window', 'document', 'Matter', 'HAMHUCKIN_CONSTANTS', 'localStorage', 'navigator',
   'Image', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement'].forEach(function(k) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    var v = k === 'window' ? w : w[k];
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  });
  require(path.join(root, 'lib', 'hamhuckin.js'));
  w.gameStart();
  return {
    w: w,
    engine: function() { return engines[engines.length - 1]; },
    close: function() {
      w.close();
      Object.keys(saved).forEach(function(k) {
        if (saved[k]) Object.defineProperty(globalThis, k, saved[k]);
        else delete globalThis[k];
      });
    }
  };
}

test('floor spans x = 0..1050 and a body at x = 1020 comes to rest on it', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = boot();
  var w = g.w;
  try {
    var engine = g.engine();
    var floor = engine.world.bodies.filter(function(b) { return b.label === 'floor'; })[0];
    assert.ok(floor, 'floor found in world.bodies');
    assert.strictEqual(floor.isStatic, true);
    assert.ok(Math.abs(floor.position.y - 538) < 1, 'floor y=' + floor.position.y);
    assert.strictEqual(floor.bounds.max.x - floor.bounds.min.x, 1050);
    assert.strictEqual(floor.bounds.min.x, 0);
    assert.strictEqual(floor.bounds.max.x, 1050);
    assert.strictEqual(floor.friction, 1);

    var ball = w.Matter.Bodies.circle(1020, 100, 10);
    w.Matter.Body.setVelocity(ball, { x: 0, y: 2 });
    w.Matter.World.add(engine.world, ball);
    for (var i = 0; i < 240; i++) w.Matter.Engine.update(engine, 1000 / 60);

    var floorTop = floor.bounds.min.y;
    assert.ok(engine.world.bodies.indexOf(ball) > -1, 'ball still in world.bodies');
    assert.strictEqual(ball.velocity.x, 0);
    assert.strictEqual(ball.velocity.y, 0);
    assert.ok(ball.position.y < floorTop, 'ball above floor top, y=' + ball.position.y);
    assert.ok(ball.position.y > floorTop - 20, 'ball resting on floor, y=' + ball.position.y);
    w.Matter.World.remove(engine.world, ball);
  } finally {
    g.close();
  }
});
