// Tests for the bonus-end rules in lib/hamhuckin.js (issue #55).
//
// Run:  node --test   (or node test/bonus-end.test.js; node built-ins only)
//
// Two layers:
//   1. The pure `isBonusFall` helper (falling-band trigger), required
//      directly from lib/hamhuckin.js.
//   2. The real game loop: lib/decomp.min.js, lib/matter.js and
//      lib/hamhuckin.js loaded into a vm context with a stubbed browser
//      environment, reached through the no-op `window.__tableTossinTestHook`
//      seam at the end of gameStart(). Bonus mode is entered through the real
//      loop (seven shots placed, settle wait advanced, afterUpdate triggered).
//
// Rules covered:
//   - A `_bonusShot` that leaves the launch area (x > 400 || y > 500) and
//     ends up below the tabletop (y > 500) without `_countedInBonus` ends the
//     bonus via startBonusEndSequence, exactly once, and the existing
//     #bonus-end-screen overlay ("An object fell off!") is scheduled. The
//     missed shot is never banked, even if it still overlaps the score column.
//   - A bonus shot that lands on the table and gets `_countedInBonus` does
//     not end the bonus.
//   - Existing rules: a `_countedInBonus` piece falling through the 530-602
//     band (velocity.y > 1) ends the bonus; untagged floor debris does not.

var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');
var { isBonusFall } = require('../lib/hamhuckin.js');

// Mirrors the game loop: a hit on isBonusFall ends the bonus.
function runShot(path) {
  var state = { bonusActive: true, endSequences: 0 };
  var shot = { _bonusShot: true, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } };
  for (var i = 0; i < path.length && state.bonusActive; i++) {
    shot.position.y = path[i][0];
    shot.velocity.y = path[i][1];
    if (isBonusFall(shot)) {
      state.bonusActive = false;
      state.endSequences++;
    }
  }
  return state;
}

test('bonus shot that misses the table ends the bonus', function() {
  var s = runShot([[100, -5], [300, 2], [480, 6], [540, 9], [580, 10]]);
  assert.strictEqual(s.bonusActive, false);
  assert.strictEqual(s.endSequences, 1);
});

test('bonus shot that lands on the table does not end the bonus', function() {
  var s = runShot([[100, -5], [300, 2], [470, 4], [490, 0.1], [495, 0]]);
  assert.strictEqual(s.bonusActive, true);
});

test('bonus shot still in flight does not end the bonus', function() {
  var s = runShot([[90, -8], [200, -3], [150, 3]]);
  assert.strictEqual(s.bonusActive, true);
});

test('slow pieces in the band do not trigger', function() {
  var p = { _bonusShot: true, position: { y: 550 }, velocity: { y: 0.5 } };
  assert.strictEqual(isBonusFall(p), false);
});

test('untagged floor debris does not trigger', function() {
  var p = { position: { y: 550 }, velocity: { y: 8 } };
  assert.strictEqual(isBonusFall(p), false);
});

test('previously-counted piece knocked off triggers', function() {
  var p = { _countedInBonus: true, position: { y: 560 }, velocity: { y: 4 } };
  assert.strictEqual(isBonusFall(p), true);
});

// --- Game-loop tests -------------------------------------------------


var root = path.join(__dirname, '..');

// Permissive stand-in for any DOM object: every property is another stub,
// every call returns a stub, and it can be coerced to a primitive.
// `classList` is real enough to assert on.
function stub() {
  var store = {};
  var classes = [];
  var classList = {
    add: function(c) { if (classes.indexOf(c) < 0) classes.push(c); },
    remove: function(c) { var i = classes.indexOf(c); if (i >= 0) classes.splice(i, 1); },
    contains: function(c) { return classes.indexOf(c) >= 0; },
    toggle: function(c) { if (classList.contains(c)) classList.remove(c); else classList.add(c); }
  };
  return new Proxy(function() {}, {
    get: function(_, k) {
      if (k === Symbol.toPrimitive) return function() { return 0; };
      if (k === 'length') return 0;
      if (k === 'matches') return false;
      if (k === 'then') return undefined;
      if (k === 'classList') return classList;
      if (k === 'getContext') return function() { return stub(); };
      if (k in store) return store[k];
      return stub();
    },
    set: function(_, k, v) { store[k] = v; return true; },
    apply: function() { return stub(); },
    construct: function() { return stub(); }
  });
}

function makeDocument() {
  var byId = {};
  var doc = stub();
  doc.getElementById = function(id) {
    if (!byId[id]) {
      var el = stub();
      var found = {};
      el.querySelector = function(sel) {
        if (!found[sel]) found[sel] = stub();
        return found[sel];
      };
      byId[id] = el;
    }
    return byId[id];
  };
  return doc;
}

// Loads the game fresh, starts level 1, and returns its exposed internals.
function loadGame() {
  var hooked = null;
  var stopped = 0;
  var timers = [];
  var storage = {
    getItem: function() { return null; },
    setItem: function() {}
  };
  var doc = makeDocument();
  // `window` is the vm global itself, as in a browser, so Matter's UMD
  // wrapper (which attaches to `window`) is visible to the game as `Matter`.
  var ctx = {
    document: doc,
    // Matter warns that the stub document.body isn't a real element; mute it.
    console: Object.assign({}, console, {
      log: function(m) { if (!/^matter-js/.test(String(m))) console.log.apply(console, arguments); },
      warn: function(m) { if (!/^matter-js/.test(String(m))) console.warn.apply(console, arguments); }
    }),
    Image: function() {},
    navigator: { userAgent: 'node' },
    localStorage: storage,
    fetch: undefined,
    innerWidth: 1366,
    innerHeight: 768,
    matchMedia: function() { return { matches: false }; },
    setTimeout: function(fn, ms) { timers.push({ fn: fn, ms: ms || 0 }); return timers.length; },
    clearTimeout: function() {},
    setInterval: function() { return 0; },
    clearInterval: function() {},
    requestAnimationFrame: function() { return 0; },
    cancelAnimationFrame: function() {},
    addEventListener: function() {},
    __tableTossinTestHook: function(h) { hooked = h; },
    __now: 1000000
  };
  ctx.window = ctx.self = ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext('Date.now = function() { return globalThis.__now; };', ctx);
  ['lib/decomp.min.js', 'lib/matter.js', 'lib/hamhuckin.js'].forEach(function(f) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  });
  // startBonusEndSequence's first act is Runner.stop(runner); count calls.
  ctx.Matter.Runner.stop = function() { stopped++; };
  ctx.gameStart();
  assert.ok(hooked, 'test hook was not called by gameStart()');
  hooked.ctx = ctx;
  hooked.document = doc;
  hooked.timers = timers;
  hooked.endedCount = function() { return stopped; };
  hooked.advance = function(ms) { ctx.__now += ms; };
  hooked.startLevel(0);
  return hooked;
}

// Runs the game's own per-step logic (engine afterUpdate handlers).
function tick(g) {
  g.ctx.Matter.Events.trigger(g.engine, 'afterUpdate', {});
}

function place(g, body, x, y, vy) {
  var Matter = g.ctx.Matter;
  Matter.Body.setPosition(body, { x: x, y: y });
  Matter.Body.setVelocity(body, { x: 0, y: vy || 0 });
}

function columnX(g) {
  return (g.scoreBounds.min.x + g.scoreBounds.max.x) / 2;
}

// Plays level 1's seven shots (six on the table, one onto the floor as
// untagged debris), waits out the settle timer, and enters bonus mode.
// Returns the first bonus shot, still in the launch area.
function enterBonus(g) {
  var cx = columnX(g);
  for (var i = 0; i < 7; i++) {
    var shot = g.getHammo();
    if (i === 6) place(g, shot, 300, 560);          // missed regular shot
    else place(g, shot, cx - 200 + i * 80, 440);    // landed on the table
    tick(g);
  }
  g.advance(3000);
  tick(g);
  assert.strictEqual(g.isBonusActive(), true, 'bonus mode should have started');
  var bonusShot = g.getHammo();
  assert.strictEqual(bonusShot._bonusShot, true, 'new hammo should be a bonus shot');
  assert.ok(!bonusShot._counted, 'bonus shot should still be in the launch area');
  return bonusShot;
}

test('entering bonus mode with floor debris present does not end the bonus', function() {
  var g = loadGame();
  enterBonus(g);
  for (var i = 0; i < 5; i++) tick(g);
  assert.strictEqual(g.endedCount(), 0);
  assert.strictEqual(g.isBonusActive(), true);
});

test('a missed bonus shot ends the bonus once and schedules the bonus-end overlay', function() {
  var g = loadGame();
  var shot = enterBonus(g);
  var overlay = g.document.getElementById('bonus-end-screen');
  var timersBefore = g.timers.length;

  // Miss: past the launch cut-off, below the tabletop, not moving down fast
  // enough for the falling band, never tagged _countedInBonus.
  place(g, shot, 300, 560, 0);
  tick(g);

  assert.ok(!shot._countedInBonus);
  assert.strictEqual(g.endedCount(), 1, 'startBonusEndSequence should run once');
  assert.strictEqual(g.isBonusActive(), false, 'bonus should be over');

  var scheduled = g.timers.slice(timersBefore);
  assert.ok(scheduled.some(function(t) { return t.ms === 500; }),
    'bonus-end overlay should be scheduled after 500ms');
  assert.ok(!overlay.classList.contains('active'), 'overlay should not be up yet');
  scheduled.forEach(function(t) { t.fn(); });
  assert.ok(overlay.classList.contains('active'), '#bonus-end-screen should be shown');

  for (var i = 0; i < 5; i++) tick(g);
  assert.strictEqual(g.endedCount(), 1, 'must not trigger again');
});

test('a miss resting against the table edge ends the bonus and is not scored', function() {
  var g = loadGame();
  var shot = enterBonus(g);
  var overlay = g.document.getElementById('bonus-end-screen');
  var timersBefore = g.timers.length;
  var halfH = (shot.bounds.max.y - shot.bounds.min.y) / 2;
  // Beside the table's right edge (e.g. propped on floor debris), centre
  // below the tabletop, but tall enough that its bounds still reach into
  // scoreBounds (y <= 480), so a plain calcScore() would count it.
  var y = 480 + halfH - 2;
  assert.ok(y > 500, 'throwable must be tall enough for this case');
  place(g, shot, g.scoreBounds.max.x + 10, y, 0);
  tick(g);
  assert.strictEqual(shot._counted, true);
  assert.strictEqual(g.endedCount(), 1, 'the miss should end the bonus');
  assert.strictEqual(g.isBonusActive(), false);

  g.timers.slice(timersBefore).forEach(function(t) { t.fn(); });
  assert.strictEqual(overlay.querySelector('.bonus-end-score').innerText,
    'Level score: 6', 'only the six table pieces should be banked');
});

test('the overlay is the existing "An object fell off!" screen', function() {
  var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /id='bonus-end-screen'[\s\S]*?An object fell off!/);
});

test('a bonus shot that lands on the table does not end the bonus', function() {
  var g = loadGame();
  var shot = enterBonus(g);
  place(g, shot, columnX(g), 400, 0);
  tick(g);
  assert.strictEqual(shot._counted, true, 'shot should have left the launch area');
  assert.strictEqual(g.endedCount(), 0);

  // Next bonus shot is awarded on the timer; the landed shot gets locked in.
  g.advance(2600);
  tick(g);
  assert.strictEqual(shot._countedInBonus, true, 'landed shot should be locked in');
  assert.notStrictEqual(g.getHammo(), shot, 'next bonus shot should be awarded');
  for (var i = 0; i < 5; i++) tick(g);
  assert.strictEqual(g.endedCount(), 0);
  assert.strictEqual(g.isBonusActive(), true);
});

test('a locked-in piece falling off through the band still ends the bonus', function() {
  var g = loadGame();
  enterBonus(g);
  var onTable = g.getHammos().filter(function(h) { return h._countedInBonus; });
  assert.ok(onTable.length >= 5, 'table pieces should be locked in');
  place(g, onTable[0], 1010, 560, 4);
  tick(g);
  assert.strictEqual(g.endedCount(), 1);
  assert.strictEqual(g.isBonusActive(), false);
});
