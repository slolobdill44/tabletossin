// Run with: node --test test/whacker-pull.test.js
// During a long pull the active hammo must stay on the whacker's launch
// surface until release. The real whacker setup, spawnHammo and the
// per-step game-loop slice are cut out of lib/hamhuckin.js and run on the
// vendored Matter, once per throwable in the registry.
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

var WHACKER_WIDTH = 190;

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
    'var AudioManager = { windProgress: function() {} };',
    'function getWhackerPullProgress() { return 0; }',
    spawnSrc,
    whackerSrc,
    'var hammo = spawnHammo();',
    'var engine = Matter.Engine.create();',
    'Matter.World.add(engine.world, [whacker, whackerPivot, whackerReturn, hammo]);',
    'function step() {',
    loopSrc,
    '  Matter.Engine.update(engine, 1000 / 60);',
    '}',
    'return {',
    '  whacker: whacker, hammo: hammo, step: step,',
    '  setPull: function(v) { pullHeld = v; },',
    '  fullPull: function() {',
    '    whackerReturnAnchor.x = whackerPulledAnchor.x;',
    '    whackerReturnAnchor.y = whackerPulledAnchor.y;',
    '  }',
    '};'
  ].join('\n');
  return new Function('Matter', 'throwable', src)(Matter, throwable);
}

Object.keys(THROWABLES).forEach(function(key) {
  test(key + ' stays on the whacker through a full-length pull', function() {
    var g = build(THROWABLES[key]);
    for (var i = 0; i < 90; i++) g.step();   // settle on the blade
    g.setPull(true);
    g.fullPull();
    for (var f = 0; f < 30; f++) {
      g.step();
      g.fullPull();
      var limit = g.whacker.position.x + WHACKER_WIDTH / 2 + 10;
      assert.ok(g.hammo.position.x <= limit,
        key + ' frame ' + f + ': x=' + g.hammo.position.x + ' limit=' + limit);
    }
  });
});
