// Run with: node --test test/mute-keyboard.test.js
// No browser or JSDOM in this repo, so (like test/mute-button.test.js) this
// reads lib/hamhuckin.js as text and runs the mute wiring plus the M-key
// handler from gameStart() against small stubs.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function makeButton() {
  var attrs = {};
  var classes = {};
  return {
    classList: {
      toggle: function(c, on) { classes[c] = on === undefined ? !classes[c] : !!on; },
      contains: function(c) { return !!classes[c]; }
    },
    setAttribute: function(k, v) { attrs[k] = String(v); },
    getAttribute: function(k) { return attrs[k]; },
    addEventListener: function() {},
    blur: function() {}
  };
}

function boot(state) {
  var wiring = js.match(/  var muteBtn = document\.querySelector[\s\S]*?(?=  \/\/ Any first gesture unlocks audio)/);
  var keys = js.match(/  \/\/ M toggles mute during normal play[\s\S]*?(?=  \/\/ Called the moment a falling hammo)/);
  assert.ok(wiring, 'mute wiring found');
  assert.ok(keys, 'M key handler found');
  var btn = makeButton();
  var muted = false;
  var store = {};
  var handlers = [];
  var AudioManager = {
    isMuted: function() { return muted; },
    setMuted: function(m) { muted = !!m; },
    unlock: function() {}
  };
  var document = {
    querySelector: function() { return btn; },
    addEventListener: function(ev, fn) { if (ev === 'keydown') handlers.push(fn); }
  };
  var localStorage = {
    getItem: function(k) { return k in store ? store[k] : null; },
    setItem: function(k, v) { store[k] = String(v); },
    removeItem: function(k) { delete store[k]; }
  };
  var intro = { classList: { contains: function() { return !!state.introActive; } } };
  // The handler reads game state live, so resolve those names through `state`.
  var fn = new Function('document', 'localStorage', 'AudioManager', 'MUTE_STATE_KEY',
    'levelIntroElement', 'state',
    'with (state) {' + wiring[0] + keys[0] + '}');
  fn(document, localStorage, AudioManager, 'tableTossinMuted', intro, state);
  assert.strictEqual(handlers.length, 1, 'one keydown listener registered');
  return {
    btn: btn, store: store, am: AudioManager,
    press: function(e) {
      var ev = { key: 'm', repeat: false, metaKey: false, ctrlKey: false, altKey: false,
        target: { tagName: 'BODY' }, defaultPrevented: false,
        preventDefault: function() { this.defaultPrevented = true; } };
      Object.keys(e || {}).forEach(function(k) { ev[k] = e[k]; });
      handlers[0](ev);
      return ev;
    }
  };
}

function freshState() {
  return { gameOver: false, pickingNew: false, awaitingRoundEndContinue: false,
    awaitingBonusEndContinue: false, gamePaused: false, introActive: false };
}

['M', 'm'].forEach(function(key) {
  test('"' + key + '" toggles mute and keeps the button in sync', function() {
    var t = boot(freshState());
    var ev = t.press({ key: key });
    assert.strictEqual(t.am.isMuted(), true);
    assert.strictEqual(t.btn.classList.contains('muted'), true);
    assert.strictEqual(t.btn.getAttribute('aria-pressed'), 'true');
    assert.strictEqual(t.btn.getAttribute('aria-label'), 'Unmute');
    assert.strictEqual(t.store.tableTossinMuted, 'true');
    assert.strictEqual(ev.defaultPrevented, false);
    t.press({ key: key });
    assert.strictEqual(t.am.isMuted(), false);
    assert.strictEqual(t.btn.classList.contains('muted'), false);
    assert.strictEqual(t.btn.getAttribute('aria-pressed'), 'false');
    assert.strictEqual(t.btn.getAttribute('aria-label'), 'Mute');
    assert.strictEqual(t.store.tableTossinMuted, 'false');
  });
});

['gameOver', 'pickingNew', 'awaitingRoundEndContinue', 'awaitingBonusEndContinue',
  'gamePaused', 'introActive'].forEach(function(flag) {
  test('M does nothing while ' + flag, function() {
    var state = freshState();
    state[flag] = true;
    var t = boot(state);
    t.press({ key: 'M' });
    assert.strictEqual(t.am.isMuted(), false);
    assert.strictEqual(t.btn.classList.contains('muted'), false);
    assert.strictEqual('tableTossinMuted' in t.store, false);
  });
});

test('M ignores repeats, modifier combos and typing in an INPUT', function() {
  var t = boot(freshState());
  t.press({ repeat: true });
  t.press({ ctrlKey: true });
  t.press({ metaKey: true });
  t.press({ altKey: true });
  t.press({ target: { tagName: 'INPUT' } });
  assert.strictEqual(t.am.isMuted(), false);
});

test('other keys do not toggle mute', function() {
  var t = boot(freshState());
  t.press({ key: ' ' });
  t.press({ key: 'n' });
  assert.strictEqual(t.am.isMuted(), false);
});

test('the click and key paths share one toggle and persistence is try/catch-wrapped', function() {
  assert.strictEqual((js.match(/function toggleMute\(/g) || []).length, 1);
  assert.ok(/try \{ localStorage\.setItem\(MUTE_STATE_KEY/.test(js));
});
