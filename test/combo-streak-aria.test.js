// Run with: node --test test/combo-streak-aria.test.js
// Boots the real index.html + gameStart() in jsdom and checks the sr-only
// .hud-combo live region follows the combo streak across two scoring tosses.
//
// comboAnnounce() writes the full "Combo streak, N" string to the aria-label
// only; textContent is "Combo N" from COMBO_MIN_STREAK (2) up and '' below it.
// So the "Combo streak, N" assertions below read aria-label (AGENTS.md matches
// the code there), and textContent is asserted separately.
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

  var saved = {};
  ['window', 'document', 'Matter', 'HAMHUCKIN_CONSTANTS', 'localStorage', 'navigator',
   'Image', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement'].forEach(function(k) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    var v = k === 'window' ? w : w[k];
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  });
  // comboRecordToss is not on window.__TEST__, so load a throwaway copy with a
  // test-only hook spliced in; lib/hamhuckin.js stays untouched.
  var src = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
  var marker = 'window.__TEST__.quitToTitle = () => returnToMainMenu();';
  assert.ok(src.indexOf(marker) > -1, 'exposure block present');
  var hook = [
    'window.__combo = {',
    '  streak: function() { return comboStreak; },',
    '  toss: function() {',
    '    var h = { _counted: true, position: { x: 300, y: 400 }, speed: 0 };',
    '    hammos.push(h);',
    '    comboRecordToss(h, true);',
    '    return h;',
    '  },',
    '  reset: function() { hammos.length = 0; comboRecompute(); }',
    '};'
  ].join('\n  ');
  var tmp = path.join(root, 'lib', '.hamhuckin-combo-aria-tmp.js');
  fs.writeFileSync(tmp, src.replace(marker, marker + '\n  ' + hook));
  try { require(tmp); } finally { fs.unlinkSync(tmp); }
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

test('.hud-combo announces the streak after each of two scoring tosses', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var g = boot();
  var w = g.w;
  try {
    var el = w.document.querySelector('.hud-combo');
    assert.ok(el, '.hud-combo exists');
    assert.strictEqual(el.getAttribute('role'), 'status');
    assert.strictEqual(el.getAttribute('aria-live'), 'polite');
    assert.strictEqual(w.__combo.streak(), 0);

    w.__combo.toss();
    assert.strictEqual(w.__combo.streak(), 1);
    assert.strictEqual(el.getAttribute('aria-label'), 'Combo streak, 1');
    // Below COMBO_MIN_STREAK the visible text stays empty.
    assert.strictEqual(el.textContent, '');

    w.__combo.toss();
    assert.strictEqual(w.__combo.streak(), 2);
    assert.strictEqual(el.getAttribute('aria-label'), 'Combo streak, 2');
    assert.strictEqual(el.textContent, 'Combo 2');
  } finally {
    // Drop the fake tosses and put the streak back to 0.
    w.__combo.reset();
    assert.strictEqual(w.__combo.streak(), 0);
    assert.strictEqual(w.document.querySelector('.hud-combo').getAttribute('aria-label'), 'Combo streak, 0');
    g.close();
  }
});
