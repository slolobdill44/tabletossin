// Run with: node --test test/forced-settle.test.js
// Boots the real index.html + gameStart() in jsdom, then checks that a fast
// hammo resting on another is forcibly settled once the 3000 ms stuck timeout
// has passed, and that calcScore() counts it afterwards.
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
    close: function() {
      w.close();
      Object.keys(saved).forEach(function(k) {
        if (saved[k]) Object.defineProperty(globalThis, k, saved[k]);
        else delete globalThis[k];
      });
    }
  };
}

test('a fast hammo is forcibly settled after the 3000 ms stuck timeout and counted', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = boot();
  var w = g.w;
  try {
    var T = w.__TEST__;
    var hammos = T.forceBonusMode();
    var support = hammos[1];
    var fast = hammos[0];

    // Rest the fast hammo on top of a settled one, moving above the threshold
    // (the threshold is 2; see FORCED_SETTLE_SPEED in lib/hamhuckin.js).
    w.Matter.Body.setPosition(fast, { x: support.position.x, y: support.position.y });
    w.Matter.Body.setVelocity(fast, { x: 3, y: 4 });
    w.Matter.Body.setAngularVelocity(fast, 0.5);
    assert.ok(fast.speed > 2, 'hammo starts faster than the settle speed');

    // Before the timeout: still moving, so neither settled nor counted.
    var before = T.calcScore();
    T.startStuckTimer(2000);
    assert.strictEqual(T.areAllHammosDone(), false, 'not done before the timeout');
    assert.ok(!fast._forcedSettled, 'not forced before the timeout');

    // After the timeout: forced to rest and counted.
    T.startStuckTimer(3001);
    assert.strictEqual(T.areAllHammosDone(), true, 'done after the timeout');
    assert.strictEqual(fast._forcedSettled, true);
    assert.strictEqual(fast.velocity.x, 0);
    assert.strictEqual(fast.velocity.y, 0);
    assert.strictEqual(fast.angularVelocity, 0);
    assert.strictEqual(T.calcScore(), before + 1, 'calcScore counts the forced hammo');
  } finally {
    g.close();
  }
});
