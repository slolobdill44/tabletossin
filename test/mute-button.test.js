// Run with: node --test test/mute-button.test.js
// No browser or JSDOM in this repo, so (like the other tests) this reads
// index.html, css/style.css and lib/hamhuckin.js as text, and runs the
// #mute-btn wiring from gameStart() against small stubs.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');

var btnTag = html.match(/<button\b[^>]*\bid="mute-btn"[^>]*>/);
var btnBlock = html.match(/<button\b[^>]*\bid="mute-btn"[\s\S]*?<\/button>/);

function rule(selector) {
  var esc = selector.replace(/[.#]/g, '\\$&');
  var m = css.match(new RegExp('(?:^|\\n)' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[1] : '';
}
function px(block, prop) {
  var m = block.match(new RegExp('(?:^|[;\\s])' + prop + ':\\s*([\\d.]+)px'));
  return m ? parseFloat(m[1]) : null;
}

function makeButton() {
  var attrs = {};
  var classes = {};
  var handlers = {};
  return {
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
}

function boot(seed) {
  var wiring = js.match(/  var muteBtn = document\.querySelector[\s\S]*?(?=  \/\/ Any first gesture unlocks audio)/);
  assert.ok(wiring, 'mute wiring found');
  var btn = makeButton();
  var muted = false;
  var store = {};
  Object.keys(seed || {}).forEach(function(k) { store[k] = seed[k]; });
  var AudioManager = {
    isMuted: function() { return muted; },
    setMuted: function(m) { muted = !!m; },
    unlock: function() {}
  };
  var document = { querySelector: function() { return btn; } };
  var localStorage = {
    getItem: function(k) { return k in store ? store[k] : null; },
    setItem: function(k, v) { store[k] = String(v); },
    removeItem: function(k) { delete store[k]; }
  };
  new Function('document', 'localStorage', 'AudioManager', 'MUTE_STATE_KEY', wiring[0])(
    document, localStorage, AudioManager, 'tableTossinMuted');
  return { btn: btn, store: store, am: AudioManager };
}

test('#mute-btn is a button (role="button")', function() {
  assert.ok(btnTag, '#mute-btn exists');
  assert.ok(/^<button\b/.test(btnTag[0]));
  assert.strictEqual(boot().btn.getAttribute('role'), 'button');
});

test('aria-label and aria-pressed follow the muted state', function() {
  var t = boot();
  assert.strictEqual(t.btn.getAttribute('aria-label'), 'Mute');
  assert.strictEqual(t.btn.getAttribute('aria-pressed'), 'false');
  t.btn.click();
  assert.strictEqual(t.am.isMuted(), true);
  assert.strictEqual(t.store.tableTossinMuted, 'true');
  assert.strictEqual(t.btn.getAttribute('aria-label'), 'Unmute');
  assert.strictEqual(t.btn.getAttribute('aria-pressed'), 'true');
  t.btn.click();
  assert.strictEqual(t.am.isMuted(), false);
  assert.strictEqual(t.btn.getAttribute('aria-label'), 'Mute');
  assert.strictEqual(t.btn.getAttribute('aria-pressed'), 'false');
});

test('click toggles aria-pressed, .muted and tableTossinMuted both ways', function() {
  var t = boot();
  assert.strictEqual(t.btn.getAttribute('aria-pressed'), 'false');
  assert.strictEqual(t.btn.classList.contains('muted'), false);
  t.btn.click();
  assert.strictEqual(t.btn.getAttribute('aria-pressed'), 'true');
  assert.strictEqual(t.btn.classList.contains('muted'), true);
  assert.strictEqual(t.store.tableTossinMuted, 'true');
  t.btn.click();
  assert.strictEqual(t.btn.getAttribute('aria-pressed'), 'false');
  assert.strictEqual(t.btn.classList.contains('muted'), false);
  assert.strictEqual(t.store.tableTossinMuted, 'false');
});

test('click removes the legacy tableTossinMute key but keeps tableTossinMuted', function() {
  var t = boot({ tableTossinMute: 'true' });
  t.btn.click();
  assert.strictEqual(t.store.tableTossinMute, undefined);
  assert.strictEqual(t.store.tableTossinMuted, 'true');
  t.btn.click();
  assert.strictEqual(t.store.tableTossinMute, undefined);
  assert.strictEqual(t.store.tableTossinMuted, 'false');
});

test('stored tableTossinMuted is applied on load', function() {
  var t = boot({ tableTossinMuted: 'true' });
  assert.strictEqual(t.am.isMuted(), true);
  assert.strictEqual(t.btn.getAttribute('aria-label'), 'Unmute');
  assert.strictEqual(t.btn.getAttribute('aria-pressed'), 'true');
  assert.strictEqual(t.btn.classList.contains('muted'), true);
  t.btn.click();
  assert.strictEqual(t.am.isMuted(), false);
  assert.strictEqual(t.btn.getAttribute('aria-label'), 'Mute');
});

test('hit area is at least 44x44 px', function() {
  var b = rule('.mute-btn');
  ['width', 'height', 'min-width', 'min-height'].forEach(function(p) {
    assert.ok(px(b, p) >= 44, p + ' >= 44');
  });
});

test('inner icon is at most 32x32 px', function() {
  assert.ok(btnBlock && /<(svg|img)\b/.test(btnBlock[0]), 'icon inside button');
  var tag = btnBlock[0].match(/<(svg|img)\b[^>]*>/)[0];
  var icon = rule('.mute-icon');
  var w = px(icon, 'max-width') || +(tag.match(/\swidth="(\d+)"/) || [])[1];
  var h = px(icon, 'max-height') || +(tag.match(/\sheight="(\d+)"/) || [])[1];
  assert.ok(w > 0 && w <= 32, 'icon width <= 32');
  assert.ok(h > 0 && h <= 32, 'icon height <= 32');
});
