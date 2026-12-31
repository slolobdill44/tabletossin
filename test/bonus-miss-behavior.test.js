// Run with: node --test test/bonus-miss-behavior.test.js
// Boots the real index.html + gameStart() in jsdom, reaches bonus mode by making
// calcScore() exceed BONUS_THRESHOLD, fires a `_bonusShot` that never enters the
// scoring bounds and asserts the bonus ends without banking any extra score.
// Reads totalScore / currentLevel only through the read-only getters.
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
  // GAME_SPEED is a module-level constant: load a throwaway copy with a fast
  // value spliced in; lib/hamhuckin.js stays untouched.
  var src = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
  var speedRe = /var GAME_SPEED = [\d.]+;/;
  assert.ok(speedRe.test(src), 'GAME_SPEED declaration present');
  var tmp = path.join(root, 'lib', '.hamhuckin-bonus-miss-behavior-tmp.js');
  fs.writeFileSync(tmp, src.replace(speedRe, 'var GAME_SPEED = 4;'));
  try { require(tmp); } finally { fs.unlinkSync(tmp); }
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

test('a bonus shot that never reaches the table ends bonus mode and banks nothing extra', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = boot();
  var w = g.w;
  var M = w.Matter;
  try {
    var T = w.__TEST__;
    T.restartGame();
    var hammos = T.forceBonusMode();
    assert.ok(T.calcScore() >= 5, 'calcScore exceeds BONUS_THRESHOLD');
    assert.strictEqual(T.isBonusActive, true, 'in bonus mode');
    var scoreBefore = w.totalScore;
    var levelBefore = w.currentLevel;

    // A bonus toss far off-screen to the left: it never enters the scoring bounds.
    var shot = M.Bodies.rectangle(-400, 300, 30, 30);
    shot._bonusShot = true;
    hammos.push(shot);
    M.World.add(g.engine.world, shot);
    M.Body.setVelocity(shot, { x: 0, y: 6 });

    for (var i = 0; i < 600 && T.isBonusActive; i++) {
      M.Engine.update(g.engine, 1000 / 60);
    }
    assert.notStrictEqual(shot._scored, true, 'the shot never scored');
    assert.strictEqual(T.isBonusActive, false, 'the miss ended bonus mode');
    assert.strictEqual(w.totalScore, scoreBefore, 'totalScore equals the pre-bonus score');
    assert.strictEqual(w.currentLevel, levelBefore, 'still on the same level');
  } finally {
    g.close();
  }
});
