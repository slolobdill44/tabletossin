// Regression tests for the bonus-end detection rules in lib/hamhuckin.js.
//
// Run:  node test/bonus-end.test.js     (plain Node, node:assert, no packages)
//
// Rules mirrored (see lockBonusBaseline and the engine afterUpdate hook):
//   - lockBonusBaseline tags `_countedInBonus` only on pieces inside the
//     score column AND above the tabletop (y < 500).
//   - Bonus shots are tagged `_bonusShot` at spawn.
//   - The bonus ends (startBonusEndSequence) when a `_countedInBonus` or
//     `_bonusShot` piece is in the 530-602 band with velocity.y > 1.
//   - Floor debris (y ~545-565, jittery velocity, untagged) must not trip it.
//   - A bonus shot that misses the table ending the bonus is deliberate.
//
// The real lib/hamhuckin.js, lib/matter.js and lib/decomp.min.js are loaded
// into a vm context with a stubbed browser environment (window, document,
// canvas). The game exposes its internals through the no-op
// `window.__tableTossinTestHook` seam at the end of gameStart(). No network.

var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');

var root = path.join(__dirname, '..');

// Permissive stand-in for any DOM object: every property is another stub,
// every call returns a stub, and it can be coerced to a primitive.
function stub() {
  var store = {};
  return new Proxy(function() {}, {
    get: function(_, k) {
      if (k === Symbol.toPrimitive) return function() { return 0; };
      if (k === 'length') return 0;
      if (k === 'matches') return false;
      if (k === 'then') return undefined;
      if (k === 'getContext') return function() { return stub(); };
      if (k in store) return store[k];
      return stub();
    },
    set: function(_, k, v) { store[k] = v; return true; },
    apply: function() { return stub(); },
    construct: function() { return stub(); }
  });
}

// Loads the game fresh and returns its exposed internals.
function loadGame() {
  var hooked = null;
  var stopped = 0;
  var storage = {
    getItem: function() { return null; },
    setItem: function() {}
  };
  var windowStub = stub();
  windowStub.__tableTossinTestHook = function(h) { hooked = h; };
  windowStub.fetch = undefined;
  windowStub.localStorage = storage;
  var ctx = {
    window: windowStub,
    document: stub(),
    console: console,
    Image: function() {},
    navigator: { userAgent: 'node' },
    localStorage: storage,
    setTimeout: function() { return 0; },
    clearTimeout: function() {},
    setInterval: function() { return 0; },
    clearInterval: function() {},
    requestAnimationFrame: function() { return 0; },
    cancelAnimationFrame: function() {},
    addEventListener: function() {}
  };
  ctx.self = ctx.globalThis = ctx;
  vm.createContext(ctx);
  ['lib/decomp.min.js', 'lib/matter.js', 'lib/hamhuckin.js'].forEach(function(f) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  });
  // The bonus-end sequence's first act is Runner.stop(runner); count it.
  ctx.Matter.Runner.stop = function() { stopped++; };
  ctx.gameStart();
  assert.ok(hooked, 'test hook was not called by gameStart()');
  hooked.ctx = ctx;
  // pickingNew is true at boot and makes afterUpdate return early; starting
  // level 1 clears it so the detection loop really runs. startLevel also
  // replaces the hammos array, so the test reads it via getHammos().
  hooked.startLevel(0);
  hooked.getHammos().length = 0;
  hooked.endedCount = function() { return stopped; };
  return hooked;
}

// Adds a body to the game's hammos list at the given spot and velocity.
function addPiece(game, x, y, vy, tags) {
  var Matter = game.ctx.Matter;
  var body = Matter.Bodies.rectangle(x, y, 40, 40);
  Matter.Body.setPosition(body, { x: x, y: y });
  Matter.Body.setVelocity(body, { x: 0, y: vy });
  Object.keys(tags || {}).forEach(function(k) { body[k] = tags[k]; });
  game.getHammos().push(body);
  return body;
}

// Runs the game's own per-step detection (engine afterUpdate handlers).
function tick(game) {
  game.ctx.Matter.Events.trigger(game.engine, 'afterUpdate', {});
}

function columnX(g) {
  return (g.scoreBounds.min.x + g.scoreBounds.max.x) / 2;
}

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('floor debris (untagged, y ~550, low velocity) does not end the bonus', function() {
  var g = loadGame();
  var debris = addPiece(g, columnX(g), 550, 0.3);
  g.lockBonusBaseline();
  assert.ok(!debris._countedInBonus && !debris._bonusShot, 'debris must stay untagged');
  tick(g);
  assert.strictEqual(g.endedCount(), 0);
});

test('a _bonusShot falling through the band at velocity.y > 1 ends the bonus', function() {
  var g = loadGame();
  addPiece(g, 300, 560, 4, { _bonusShot: true });
  g.lockBonusBaseline();
  tick(g);
  assert.strictEqual(g.endedCount(), 1);
});

test('a correctly stacked piece in the score column (y < 500) does not end the bonus', function() {
  var g = loadGame();
  var stacked = addPiece(g, columnX(g), 480, 0);
  g.lockBonusBaseline();
  assert.strictEqual(stacked._countedInBonus, true, 'stacked piece should be counted');
  tick(g);
  assert.strictEqual(g.endedCount(), 0);
});

var failed = 0;
tests.forEach(function(t) {
  try {
    t.fn();
    console.log('ok   - ' + t.name);
  } catch (e) {
    failed++;
    console.log('FAIL - ' + t.name + '\n' + (e && e.stack || e));
  }
});
process.exit(failed ? 1 : 0);
