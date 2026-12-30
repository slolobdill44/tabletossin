// Run with: node --test test/hud-remaining-tosses.test.js
// Boots the real index.html + gameStart() in jsdom, calls window.__TEST__.restartGame(),
// then counts the tosses-left value down and asserts the small HUD plate
// (.hud-toss-plate-text) mirrors it ("7 Tosses" ... "1 Toss"), and that the plate icon
// is assets/hud-toss-icon.png at 13px x 13px. jsdom does not implement innerText, so the
// tosses-left element is driven through textContent (the MutationObserver in
// lib/hamhuckin.js mirrors it). No leaderboard scores are submitted; fetch is stubbed.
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
   'Image', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement',
   'MutationObserver'].forEach(function(k) {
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

function tick() {
  return new Promise(function(resolve) { setTimeout(resolve, 0); });
}

function expected(n) {
  return n + (n === 1 ? ' Toss' : ' Tosses');
}

test('HUD toss plate text follows the tosses-left counter', { skip: !JSDOM && 'jsdom not installed' }, async function() {
  var g = boot();
  var w = g.w;
  try {
    var perLevel = w.HAMHUCKIN_CONSTANTS.SHOTS_PER_LEVEL;
    assert.strictEqual(perLevel, 7);

    assert.ok(w.__TEST__ && typeof w.__TEST__.restartGame === 'function', 'restartGame exposed');
    w.document.getElementById('title-screen').style.display = 'none';
    w.__TEST__.restartGame();
    await tick();

    var value = w.document.querySelector('.hud-tosses-left-value');
    var texts = w.document.querySelectorAll('.hud-toss-plate-text');
    assert.ok(value, '.hud-tosses-left-value exists');
    assert.ok(texts.length >= 1, '.hud-toss-plate-text exists');

    function assertPlate(n) {
      texts.forEach(function(el) {
        assert.strictEqual(el.textContent, expected(n));
      });
    }

    value.textContent = String(perLevel);
    await tick();
    assertPlate(perLevel);

    // Simulate a full level of tosses, checking the plate after each one.
    for (var n = perLevel - 1; n >= 1; n--) {
      value.textContent = String(n);
      await tick();
      assertPlate(n);
    }
    assert.strictEqual(texts[0].textContent, '1 Toss', 'singular case reached');
  } finally {
    g.close();
  }
});

test('HUD toss plate icon is hud-toss-icon.png at 13px x 13px', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
  var dom = new JSDOM(html);
  var icon = dom.window.document.querySelector('.hud-toss-plate-icon');
  assert.ok(icon, '.hud-toss-plate-icon exists');
  assert.match(icon.getAttribute('src'), /assets\/hud-toss-icon\.png$/);
  assert.ok(fs.existsSync(path.join(root, 'assets', 'hud-toss-icon.png')), 'icon file exists');

  var rule = /\.hud-toss-plate \.hud-toss-plate-icon\s*\{([^}]*)\}/.exec(css);
  assert.ok(rule, 'icon CSS rule found');
  assert.match(rule[1], /width:\s*13px/);
  assert.match(rule[1], /height:\s*13px/);
  dom.window.close();
});
