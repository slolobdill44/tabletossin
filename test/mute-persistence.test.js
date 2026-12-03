// Run with: node --test
// No JSDOM in this repo, so (like the other tests) this slices the code out of
// lib/hamhuckin.js and runs it against small stubs: the AudioManager IIFE plus
// the #mute-btn wiring from gameStart(). A "reload" is a fresh run of that
// slice against a fresh button, with localStorage left as it was.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

var KEY = 'tableTossinMuted';
var LEGACY_KEY = 'tableTossinMute';

var keyDecl = js.match(/const MUTE_STATE_KEY = "([^"]+)";/);
var audio = js.match(/  var AudioManager = \(function\(\) \{[\s\S]*?\n  \}\)\(\);\n/);
var wiring = js.match(/  var muteBtn = document\.querySelector[\s\S]*?(?=  \/\/ Any first gesture unlocks audio)/);

function makeStorage() {
  var data = {};
  return {
    getItem: function(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function(k, v) { data[k] = String(v); },
    removeItem: function(k) { delete data[k]; }
  };
}

function makeButton() {
  var classes = {};
  var attrs = {};
  var handlers = {};
  return {
    classList: {
      toggle: function(c, on) { classes[c] = on === undefined ? !classes[c] : !!on; },
      contains: function(c) { return !!classes[c]; }
    },
    setAttribute: function(k, v) { attrs[k] = String(v); },
    getAttribute: function(k) { return attrs[k]; },
    addEventListener: function(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); },
    blur: function() {},
    click: function() {
      (handlers.click || []).forEach(function(fn) { fn({ stopPropagation: function() {} }); });
    }
  };
}

// Runs the gameStart() mute slice ("page load") and returns its pieces.
function load(storage) {
  var btn = makeButton();
  var doc = { querySelector: function(sel) { return sel === '#hud .mute-btn' ? btn : null; } };
  var run = new Function('document', 'localStorage', 'window', 'sounds', 'MUTE_STATE_KEY',
    audio[0] + wiring[0] + '\nreturn AudioManager;');
  var AudioManager = run(doc, storage, {}, {}, KEY);
  return { btn: btn, AudioManager: AudioManager };
}

test('the sliced code and key are what the test expects', function() {
  assert.ok(keyDecl && keyDecl[1] === KEY);
  assert.ok(audio && wiring);
});

test('#mute-btn click persists the flag; gameStart() restores it on reload', function() {
  var storage = makeStorage();
  try {
    var page = load(storage);
    assert.strictEqual(page.AudioManager.isMuted(), false);

    page.btn.click();
    assert.strictEqual(storage.getItem(KEY), 'true');
    assert.strictEqual(page.AudioManager.isMuted(), true);
    assert.strictEqual(page.btn.getAttribute('aria-pressed'), 'true');

    page.btn.click();
    assert.strictEqual(storage.getItem(KEY), 'false');
    assert.strictEqual(page.AudioManager.isMuted(), false);

    // Reload with the flag stored as "true".
    storage.setItem(KEY, 'true');
    var muted = load(storage);
    assert.strictEqual(muted.AudioManager.isMuted(), true);
    assert.strictEqual(muted.btn.classList.contains('muted'), true);
    assert.strictEqual(muted.btn.getAttribute('aria-pressed'), 'true');

    // Reload with "false", then with nothing stored at all.
    storage.removeItem(LEGACY_KEY);
    storage.setItem(KEY, 'false');
    assert.strictEqual(load(storage).AudioManager.isMuted(), false);
    storage.removeItem(KEY);
    storage.removeItem(LEGACY_KEY);
    assert.strictEqual(load(storage).AudioManager.isMuted(), false);
  } finally {
    storage.removeItem(KEY);
    storage.removeItem(LEGACY_KEY);
  }
});
