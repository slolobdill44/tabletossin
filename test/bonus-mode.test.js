// Run with: node --test test/bonus-mode.test.js
// Regression guard for bonus-mode entry vs. floor debris (#778): at round end
// only pieces in the table score column count toward BONUS_THRESHOLD; pieces
// resting on the floor (y ~ 550) must not start bonus mode.
// Boots the real index.html + gameStart() in jsdom, tosses SHOTS_PER_LEVEL
// pieces by teleporting each one out of the launch area, then lets the real
// round-end logic run on a fake clock.
// No leaderboard scores are submitted; fetch is stubbed to reject.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var root = path.join(__dirname, '..');
var SHOTS_PER_LEVEL = require('../lib/constants.js').SHOTS_PER_LEVEL;
var BONUS_THRESHOLD = 5; // local to lib/hamhuckin.js (not in constants.js)
var TABLE_CENTER_X = 750;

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

function wait(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }

// Tosses SHOTS_PER_LEVEL pieces: the first `floorCount` land on the floor
// (y ~ 550, at rest), the rest on the table column (y < 500). Then runs the
// real round-end logic and returns window.__TEST__.isBonusMode.
async function roundEndBonusMode(floorCount) {
  var g = boot();
  var w = g.w;
  var M = w.Matter;
  var realNow = Date.now;
  try {
    var T = w.__TEST__;
    w.document.getElementById('title-screen').style.display = 'none';
    T.restartGame();
    await wait(1900); // the level intro calls startLevel(0) after 1800 ms

    var bodies = function() { return M.Composite.allBodies(g.engine.world); };
    var whacker = bodies().filter(function(b) {
      return b.render && b.render.sprite && b.render.sprite.texture === 'assets/spatula.png';
    })[0];
    assert.ok(whacker, 'found the whacker');
    var tossed = [];
    var nextHammo = function() {
      return bodies().filter(function(b) {
        return !b.isStatic && b !== whacker && tossed.indexOf(b) === -1;
      })[0];
    };

    var fakeNow = realNow.call(Date);
    Date.now = function() { return fakeNow; };

    var tableCount = SHOTS_PER_LEVEL - floorCount;
    for (var i = 0; i < SHOTS_PER_LEVEL; i++) {
      var h = nextHammo();
      assert.ok(h, 'toss ' + (i + 1) + ' has a hammo');
      var pos = i < floorCount
        ? { x: 60 + i * 60, y: 550 }                              // floor debris, left of the table
        : { x: TABLE_CENTER_X - 100 + (i - floorCount) * 50, y: 440 }; // table score column
      M.Body.setPosition(h, pos);
      M.Body.setVelocity(h, { x: 0, y: 0 });
      M.Body.setAngularVelocity(h, 0);
      tossed.push(h);
      fakeNow += 1000 / 60;
      M.Engine.update(g.engine, 1000 / 60);
    }
    assert.strictEqual(tossed.length, SHOTS_PER_LEVEL);
    assert.ok(tableCount >= 0);

    // Past the 2.5 s settle delay (and the 3 s stuck timer) on the fake clock.
    for (var n = 0; n < 400; n++) {
      fakeNow += 1000 / 60;
      M.Engine.update(g.engine, 1000 / 60);
    }
    return T.isBonusMode;
  } finally {
    Date.now = realNow;
    // Quit bumps the run epoch so pending timers do nothing.
    w.__TEST__.quitToTitle();
    w.localStorage.clear();
    g.close();
  }
}

test('threshold met only by floor debris does not start bonus mode', { skip: !JSDOM && 'jsdom not installed' }, async function() {
  // BONUS_THRESHOLD pieces on the floor, the rest on the table: the table
  // alone is below the threshold.
  assert.ok(SHOTS_PER_LEVEL - BONUS_THRESHOLD < BONUS_THRESHOLD, 'table pieces alone stay under the threshold');
  assert.strictEqual(await roundEndBonusMode(BONUS_THRESHOLD), false);
});

test('the same number of pieces in the table score column starts bonus mode', { skip: !JSDOM && 'jsdom not installed' }, async function() {
  // BONUS_THRESHOLD pieces on the table, the rest on the floor.
  assert.strictEqual(await roundEndBonusMode(SHOTS_PER_LEVEL - BONUS_THRESHOLD), true);
});
