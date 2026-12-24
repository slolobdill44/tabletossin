// Run with: node --test test/mute.test.js
// No browser or JSDOM in this repo, so (like the other mute tests) this runs
// the #mute-btn wiring from lib/hamhuckin.js against small stubs.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var KEY = 'tableTossinMuted';

function boot(initial) {
  var wiring = js.match(/  var muteBtn = document\.querySelector[\s\S]*?(?=  \/\/ Any first gesture unlocks audio)/);
  assert.ok(wiring, 'mute wiring found');
  var attrs = {};
  var classes = {};
  var handlers = {};
  var btn = {
    classList: {
      toggle: function(c, on) { classes[c] = on === undefined ? !classes[c] : !!on; },
      contains: function(c) { return !!classes[c]; }
    },
    setAttribute: function(k, v) { attrs[k] = String(v); },
    getAttribute: function(k) { return attrs[k]; },
    addEventListener: function(ev, fn) { handlers[ev] = fn; },
    click: function() { handlers.click({ stopPropagation: function() {} }); },
    blur: function() {}
  };
  var muted = false;
  var store = initial || {};
  var AudioManager = {
    isMuted: function() { return muted; },
    setMuted: function(m) { muted = !!m; },
    unlock: function() {}
  };
  var document = { querySelector: function() { return btn; } };
  var localStorage = {
    getItem: function(k) { return k in store ? store[k] : null; },
    setItem: function(k, v) { store[k] = String(v); }
  };
  new Function('document', 'localStorage', 'AudioManager', 'MUTE_STATE_KEY', wiring[0])(
    document, localStorage, AudioManager, KEY);
  return { btn: btn, store: store };
}

test('on load with no stored key: role=button, "Mute", not .muted', function() {
  var t = boot();
  assert.strictEqual(t.btn.getAttribute('role'), 'button');
  assert.strictEqual(t.btn.getAttribute('aria-label'), 'Mute');
  assert.strictEqual(t.btn.classList.contains('muted'), false);
});

test('on load with stored true: "Unmute" and .muted', function() {
  var t = boot({ tableTossinMuted: 'true' });
  assert.strictEqual(t.btn.getAttribute('aria-label'), 'Unmute');
  assert.strictEqual(t.btn.classList.contains('muted'), true);
});

test('click toggles stored boolean, .muted and aria-label', function() {
  var t = boot();
  t.btn.click();
  assert.strictEqual(t.store[KEY], 'true');
  assert.strictEqual(t.btn.classList.contains('muted'), true);
  assert.strictEqual(t.btn.getAttribute('aria-label'), 'Unmute');
  t.btn.click();
  assert.strictEqual(t.store[KEY], 'false');
  assert.strictEqual(t.btn.classList.contains('muted'), false);
  assert.strictEqual(t.btn.getAttribute('aria-label'), 'Mute');
});
