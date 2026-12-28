// Run with: node --test
// Drives a real Matter engine (vendored 0.11.1) with a stand-in for the game
// loop's bonus-end branch, using the extracted helper `detectMissedBonusShot`.
var test = require('node:test');
var assert = require('node:assert');
var Matter = require('../lib/matter.js');
var { detectMissedBonusShot, isBonusMiss, isSettledBonusMiss } = require('../lib/hamhuckin.js');

// Table top at y = 500 spanning x 500-700; floor far below the 530-602 band.
function runShot(startX, vx) {
  var engine = Matter.Engine.create();
  var table = Matter.Bodies.rectangle(600, 520, 200, 40, { isStatic: true });
  var floor = Matter.Bodies.rectangle(525, 900, 1050, 40, { isStatic: true });
  var shot = Matter.Bodies.rectangle(startX, 20, 30, 30);
  shot._bonusShot = true;
  Matter.World.add(engine.world, [table, floor, shot]);
  Matter.Body.setVelocity(shot, { x: vx, y: 0 });

  var startBonusEndSequenceCalls = 0; // stands in for startBonusEndSequence
  var bonusActive = true;
  for (var i = 0; i < 600 && bonusActive; i++) {
    Matter.Engine.update(engine, 1000 / 60);
    if (detectMissedBonusShot(shot)) {
      bonusActive = false;
      startBonusEndSequenceCalls++;
    }
  }
  // Keep running after the shot settles; the end must not fire twice.
  for (var j = 0; j < 300; j++) {
    Matter.Engine.update(engine, 1000 / 60);
    if (bonusActive && detectMissedBonusShot(shot)) startBonusEndSequenceCalls++;
  }
  return { calls: startBonusEndSequenceCalls, bonusActive: bonusActive };
}

test('bonus shot that misses the table ends the bonus once', function() {
  var r = runShot(210, 0);
  assert.strictEqual(r.calls, 1);
  assert.strictEqual(r.bonusActive, false);
});

test('bonus shot that settles on the table does not end the bonus', function() {
  var r = runShot(600, 0);
  assert.strictEqual(r.calls, 0);
  assert.strictEqual(r.bonusActive, true);
});

test('miss detection does not depend on velocity', function() {
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, position: { y: 580 }, velocity: { y: 0 } }), true);
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, position: { y: 1200 }, velocity: { y: 0.2 } }), true);
});

test('untagged and counted pieces are not miss triggers', function() {
  var pos = { y: 580 }, vel = { y: 5 };
  assert.strictEqual(detectMissedBonusShot({ position: pos, velocity: vel }), false);
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, _countedInBonus: true, position: pos, velocity: vel }), false);
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, position: { y: 545 }, velocity: vel }), false);
});

// Stand-in for the afterUpdate hook's settled-outside-bounds check.
function testBonusMissEndsMode() {
  var engine = Matter.Engine.create();
  var bounds = Matter.Bounds.create([{ x: 484, y: -1200 }, { x: 1016, y: 480 }]);
  var floor = Matter.Bodies.rectangle(525, 520, 1050, 40, { isStatic: true });
  var shot = Matter.Bodies.rectangle(450, 300, 30, 30);
  shot._bonusShot = true;
  Matter.World.add(engine.world, [floor, shot]);
  var bonusActive = true;
  for (var i = 0; i < 600 && bonusActive; i++) {
    Matter.Engine.update(engine, 1000 / 60);
    var inside = Matter.Bounds.overlaps(shot.bounds, bounds);
    if (isSettledBonusMiss(shot, inside)) bonusActive = false;
  }
  return bonusActive;
}

test('testBonusMissEndsMode: settled off-table bonus shot ends bonus mode', function() {
  assert.strictEqual(testBonusMissEndsMode(), false);
});

test('isBonusMiss: in-column bonus shot (tagged) is not a miss', function() {
  assert.strictEqual(isBonusMiss({ _bonusShot: true, _countedInBonus: true }), false);
});

test('isBonusMiss: untagged settled bonus shot off the table is a miss', function() {
  assert.strictEqual(isBonusMiss({ _bonusShot: true }), true);
});

test('isBonusMiss: normal shots are unaffected', function() {
  assert.strictEqual(isBonusMiss({}), false);
  assert.strictEqual(isBonusMiss({ _countedInBonus: true }), false);
});

test('shot still on the whacker never triggers the settled-miss check', function() {
  assert.strictEqual(isSettledBonusMiss({ _bonusShot: true, position: { x: 200, y: 300 }, speed: 0 }, false), false);
  assert.strictEqual(isSettledBonusMiss({ _bonusShot: true, position: { x: 450, y: 300 }, speed: 5 }, false), false);
  assert.strictEqual(isSettledBonusMiss({ _bonusShot: true, position: { x: 600, y: 300 }, speed: 0 }, true), false);
});

test('table-column bounding box exit triggers immediately without velocity threshold', function() {
  // Right edge exit (TABLE_COLUMN_RIGHT = 750 + 532/2 = 1016)
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, position: { x: 1017, y: 200 }, velocity: { x: 0, y: 0 } }), true);
  // Left edge exit after having entered the table column (TABLE_COLUMN_LEFT = 484)
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, _enteredTableColumn: true, position: { x: 483, y: 300 }, velocity: { x: 0, y: 0 } }), true);
  // Still in flight left of the table before entering the column is NOT a miss
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, position: { x: 300, y: 300 }, velocity: { x: 0, y: 0 } }), false);
  // Inside the table column above bottom is NOT a miss
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, _enteredTableColumn: true, position: { x: 750, y: 480 }, velocity: { x: 0, y: 0 } }), false);
  // Counted bonus shot exiting or below never triggers detectMissedBonusShot
  assert.strictEqual(detectMissedBonusShot({ _bonusShot: true, _countedInBonus: true, _enteredTableColumn: true, position: { x: 1100, y: 600 }, velocity: { x: 0, y: 0 } }), false);
});

// Exercises the real handleBonusFloorCollision + triggerMissedBonusEnd logic
// from lib/hamhuckin.js on a live Matter 0.11.1 engine.
function buildFloorCollisionHarness(inBonusMode) {
  var src = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
  var trigStart = src.indexOf('function triggerMissedBonusEnd(fh)');
  var trigEnd = src.indexOf('\n  }\n', trigStart) + 4;
  var trigSrc = src.slice(trigStart, trigEnd);
  var colStart = src.indexOf('function handleBonusFloorCollision(e)');
  var colEnd = src.indexOf('\n  }\n', colStart) + 4;
  var colSrc = src.slice(colStart, colEnd);
  assert.ok(trigStart > -1 && colStart > -1, 'found floor collision handlers in lib/hamhuckin.js');

  var engine = Matter.Engine.create();
  var floor = Matter.Bodies.rectangle(525, 538, 1050, 40, { label: 'floor', isStatic: true });
  Matter.World.add(engine.world, [floor]);

  var calls = 0;
  var endedBody = null;
  var state = { gameOver: false };
  var factory = new Function(
    'floor', 'MISSED_BONUS_SHOT_ENDS', 'bonusPeakOnScreen', 'onEnd',
    'var gameOver = false, fallingHammo = null;\n' +
    'function startBonusEndSequence(fh) { gameOver = true; onEnd(fh); }\n' +
    trigSrc + '\n' + colSrc + '\nreturn handleBonusFloorCollision;'
  );
  var handler = factory(floor, true, inBonusMode ? 5 : null, function(fh) {
    calls++;
    endedBody = fh;
    state.gameOver = true;
  });
  Matter.Events.on(engine, 'collisionStart', handler);
  return {
    engine: engine,
    floor: floor,
    calls: function() { return calls; },
    endedBody: function() { return endedBody; }
  };
}

test('floor collision: missed _bonusShot triggers startBonusEndSequence exactly once on contact', function() {
  var h = buildFloorCollisionHarness(true);
  // Burger-height shot left of x=400; hits floor top (y=518) with center y < 500.
  var shot = Matter.Bodies.rectangle(300, 460, 70, 55);
  shot._bonusShot = true;
  Matter.World.add(h.engine.world, shot);

  for (var i = 0; i < 120; i++) {
    Matter.Engine.update(h.engine, 1000 / 60);
  }
  assert.strictEqual(h.calls(), 1);
  assert.strictEqual(h.endedBody(), shot);
});

test('floor collision: counted _bonusShot does not trigger early end', function() {
  var h = buildFloorCollisionHarness(true);
  var shot = Matter.Bodies.rectangle(300, 460, 30, 30);
  shot._bonusShot = true;
  shot._countedInBonus = true;
  Matter.World.add(h.engine.world, shot);

  for (var i = 0; i < 120; i++) {
    Matter.Engine.update(h.engine, 1000 / 60);
  }
  assert.strictEqual(h.calls(), 0);
});

test('floor collision: non-bonus shots and non-bonus rounds are unaffected', function() {
  // Normal round (bonusPeakOnScreen === null)
  var normalRound = buildFloorCollisionHarness(false);
  var normalShot = Matter.Bodies.rectangle(300, 460, 30, 30);
  normalShot._bonusShot = true;
  Matter.World.add(normalRound.engine.world, normalShot);
  for (var i = 0; i < 120; i++) {
    Matter.Engine.update(normalRound.engine, 1000 / 60);
  }
  assert.strictEqual(normalRound.calls(), 0);

  // Bonus round, but untagged pre-bonus body
  var bonusRound = buildFloorCollisionHarness(true);
  var debris = Matter.Bodies.rectangle(300, 460, 30, 30);
  Matter.World.add(bonusRound.engine.world, debris);
  for (var j = 0; j < 120; j++) {
    Matter.Engine.update(bonusRound.engine, 1000 / 60);
  }
  assert.strictEqual(bonusRound.calls(), 0);
});

test('floor collision: missed _bonusShot grazing scoreBounds is excluded from calcScore', function() {
  var src = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
  var calcStart = src.indexOf('function calcScore()');
  var calcEnd = src.indexOf('\n  }\n', calcStart) + 4;
  var calcSrc = src.slice(calcStart, calcEnd);
  assert.ok(calcStart > -1, 'found calcScore in lib/hamhuckin.js');

  var h = buildFloorCollisionHarness(true);
  var scoreBounds = Matter.Bounds.create([{ x: 484, y: -1200 }, { x: 1016, y: 480 }]);
  // Burger-sized missed shot at x=460: right edge (495) grazes scoreBounds.min.x (484),
  // and top edge on floor (y~466) overlaps scoreBounds.max.y (480).
  var shot = Matter.Bodies.rectangle(460, 460, 70, 55);
  shot._bonusShot = true;
  var hammos = [shot];
  Matter.World.add(h.engine.world, shot);

  // Mirror settleOnFloor zeroing velocity on contact.
  Matter.Events.on(h.engine, 'collisionStart', function(e) {
    e.pairs.forEach(function(pair) {
      var other = pair.bodyA === h.floor ? pair.bodyB : (pair.bodyB === h.floor ? pair.bodyA : null);
      if (!other || other.isStatic) return;
      Matter.Body.setVelocity(other.parent || other, { x: 0, y: 0 });
    });
  });

  var calcScore = new Function('Matter', 'hammos', 'scoreBounds', calcSrc + '\nreturn calcScore;')(Matter, hammos, scoreBounds);

  for (var i = 0; i < 120; i++) {
    Matter.Engine.update(h.engine, 1000 / 60);
  }
  assert.strictEqual(h.calls(), 1);
  assert.strictEqual(shot._missEnded, true);
  assert.strictEqual(calcScore(), 0, 'missed floor shot must not score a point');
});

// --- Real game, in jsdom (issue #580) ---------------------------------------
// Boots index.html + gameStart(), forces bonus mode through window.__TEST__,
// then fires a real `_bonusShot` outside the table column and steps the game's
// own engine, so the afterUpdate bonus-end branch is what flips isBonusActive.
// No leaderboard scores are submitted; fetch is stubbed to reject.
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

  // The game's engine is private: capture it as it is created.
  var gameEngine = null;
  var create = w.Matter.Engine.create;
  w.Matter.Engine.create = function() {
    gameEngine = create.apply(this, arguments);
    return gameEngine;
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
    engine: gameEngine,
    close: function() {
      w.close();
      Object.keys(saved).forEach(function(k) {
        if (saved[k]) Object.defineProperty(globalThis, k, saved[k]);
        else delete globalThis[k];
      });
    }
  };
}

test('real game: a bonus shot that misses the table flips isBonusActive true -> false', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = boot();
  var w = g.w;
  var M = w.Matter;
  try {
    var T = w.__TEST__;
    assert.strictEqual(T.isBonusActive, false, 'not in bonus mode at boot');

    T.restartGame();
    var hammos = T.forceBonusMode();
    assert.strictEqual(T.isBonusActive, true, 'forceBonusMode enters bonus mode');

    // Read-only: assignment must not change the flag.
    assert.throws(function() { 'use strict'; T.isBonusActive = false; }, TypeError);
    assert.strictEqual(T.isBonusActive, true);

    // A real bonus shot, well left of the table column (x 484-1016).
    var shot = M.Bodies.rectangle(300, 440, 30, 30);
    shot._bonusShot = true;
    hammos.push(shot);
    M.World.add(g.engine.world, shot);
    M.Body.setVelocity(shot, { x: 0, y: 4 });

    M.Engine.update(g.engine, 1000 / 60);
    assert.strictEqual(T.isBonusActive, true, 'still active while the shot is in flight');

    for (var i = 0; i < 300 && T.isBonusActive; i++) {
      M.Engine.update(g.engine, 1000 / 60);
    }
    assert.strictEqual(T.isBonusActive, false, 'the miss ended the bonus');
  } finally {
    g.close();
  }
});
