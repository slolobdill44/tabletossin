// Run with: node --test test/hammo-attachment.test.js
// Attachment guard: while a pull is held the active hammo must stay on the
// blade (x <= whacker.x + HAMMO_MAX_BLADE_U) and must not be counted as a
// toss until release. The real constants, whacker setup, spawnHammo and the
// per-step game-loop slice are cut out of lib/hamhuckin.js and run on the
// vendored Matter, once per throwable in the registry. The toss counter
// mirrors the game's rule (a hammo counts once it leaves the launch area).
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var Matter = require('../lib/matter.js');

var root = path.join(__dirname, '..');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
var dataSrc = fs.readFileSync(path.join(root, 'src', 'levelData.js'), 'utf8')
  .replace(/export const/g, 'const');
var THROWABLES = new Function(dataSrc + '\nreturn THROWABLES;')();

var STEP_MS = 1000 / 60;
var HOLD_MS = 3000;   // well over 2 seconds of engine time

function slice(from, to) {
  var start = js.indexOf(from);
  var end = js.indexOf(to, start);
  assert.ok(start > -1 && end > start, 'block not found: ' + from);
  return js.slice(start, end);
}

var constSrc = slice('  var HAMMO_REST_X = 225;', '\n  var Engine');
var spawnSrc = slice('  function spawnHammo() {', '  var spriteCache = {};');
var whackerSrc = slice('  var whacker = Matter.Bodies.rectangle(', '  var hammo = spawnHammo();');
var loopSrc = slice("    // Drive the single whacker spring's anchor.", '    var hammoX = hammo.position.x;');

function build(throwable) {
  var src = [
    'var Constraint = Matter.Constraint, Bodies = Matter.Bodies;',
    'var selectedThrowable = throwable;',
    constSrc,
    'var fallingHammo = null;',
    'var pullHeld = false;',
    'var whackerPullProgress = 0;',
    'var shotCount = 7;',
    'var AudioManager = { windProgress: function() {} };',
    'function getWhackerPullProgress() { return 0; }',
    spawnSrc,
    whackerSrc,
    'var hammo = spawnHammo();',
    'var engine = Matter.Engine.create();',
    'Matter.World.add(engine.world, [whacker, whackerPivot, whackerReturn, hammo]);',
    'function step() {',
    loopSrc,
    '  var leftLaunchArea = hammo.position.x > 400 || hammo.position.y > 500;',
    '  if (leftLaunchArea && hammo._counted !== true) { hammo._counted = true; shotCount -= 1; }',
    '  Matter.Engine.update(engine, 1000 / 60);',
    '}',
    'return {',
    '  whacker: whacker, hammo: hammo, step: step,',
    '  maxU: HAMMO_MAX_BLADE_U,',
    '  shots: function() { return shotCount; },',
    '  setPull: function(v) { pullHeld = v; },',
    '  fullPull: function() {',
    '    whackerReturnAnchor.x = whackerPulledAnchor.x;',
    '    whackerReturnAnchor.y = whackerPulledAnchor.y;',
    '  }',
    '};'
  ].join('\n');
  return new Function('Matter', 'throwable', src)(Matter, throwable);
}

test('attachment guard constant is 50', function() {
  assert.ok(/var HAMMO_MAX_BLADE_U = 50;/.test(js));
});

Object.keys(THROWABLES).forEach(function(key) {
  test(key + ' stays attached and uncounted through a long pull', function() {
    var g = build(THROWABLES[key]);
    for (var i = 0; i < 90; i++) g.step();   // settle on the blade
    var shotsBefore = g.shots();
    g.setPull(true);
    g.fullPull();
    var steps = Math.ceil(HOLD_MS / STEP_MS);
    for (var f = 0; f < steps; f++) {
      g.step();
      g.fullPull();
      var limit = g.whacker.position.x + g.maxU;
      assert.ok(g.hammo.position.x <= limit + 1e-6,
        key + ' step ' + f + ': x=' + g.hammo.position.x + ' limit=' + limit);
      assert.strictEqual(g.shots(), shotsBefore,
        key + ' step ' + f + ': toss counted before release');
    }
    assert.ok(!g.hammo._counted, key + ' counted before release');
  });
});
