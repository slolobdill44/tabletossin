// Run with: node --test test/bonus-banner.test.js
// Verifies the animated "BONUS!" HUD banner lifecycle, accessibility attributes,
// DOM cleanup, and prefers-reduced-motion CSS behavior (issue #511).
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

function extractBannerHelpers() {
  var start = js.indexOf('var bonusBannerEl = null;');
  var end = js.indexOf('// True at boot until', start);
  assert.ok(start !== -1 && end !== -1, 'banner helper block not found in lib/hamhuckin.js');
  return js.slice(start, end);
}

function makeFakeDom() {
  var children = [];
  var wrapper = {
    children: children,
    appendChild: function(el) {
      el.parentNode = wrapper;
      children.push(el);
      return el;
    },
    removeChild: function(el) {
      var idx = children.indexOf(el);
      if (idx !== -1) children.splice(idx, 1);
      el.parentNode = null;
      return el;
    }
  };
  var doc = {
    createElement: function(tag) {
      var attrs = {};
      var classes = new Set();
      var listeners = {};
      var el = {
        tagName: tag.toUpperCase(),
        id: '',
        _className: '',
        textContent: '',
        parentNode: null,
        offsetWidth: 100,
        set className(v) {
          this._className = v;
          classes = new Set(String(v).split(/\s+/).filter(Boolean));
        },
        get className() { return Array.from(classes).join(' '); },
        classList: {
          add: function(c) { classes.add(c); },
          remove: function(c) { classes.delete(c); },
          contains: function(c) { return classes.has(c); }
        },
        setAttribute: function(k, v) { attrs[k] = String(v); },
        getAttribute: function(k) { return k in attrs ? attrs[k] : null; },
        addEventListener: function(type, fn) {
          listeners[type] = listeners[type] || [];
          listeners[type].push(fn);
        },
        removeEventListener: function(type, fn) {
          if (!listeners[type]) return;
          listeners[type] = listeners[type].filter(function(f) { return f !== fn; });
        },
        _listeners: listeners,
        _dispatch: function(type, evt) {
          (listeners[type] || []).slice().forEach(function(fn) { fn(evt); });
        }
      };
      return el;
    }
  };
  return { wrapper: wrapper, doc: doc };
}

test('showBonusBanner inserts accessible BONUS! banner into #canvas-wrapper', function() {
  var dom = makeFakeDom();
  var block = extractBannerHelpers();
  var api = new Function('document', 'canvasWrapper', block + '\nreturn { showBonusBanner, hideBonusBanner };')(dom.doc, dom.wrapper);

  api.showBonusBanner();
  assert.strictEqual(dom.wrapper.children.length, 1);
  var el = dom.wrapper.children[0];
  assert.strictEqual(el.id, 'bonus-banner');
  assert.ok(el.classList.contains('hud-banner'));
  assert.ok(el.classList.contains('active'));
  assert.strictEqual(el.getAttribute('role'), 'status');
  assert.strictEqual(el.getAttribute('aria-live'), 'polite');
  assert.strictEqual(el.getAttribute('aria-hidden'), 'false');
  assert.strictEqual(el.textContent, 'BONUS!');
});

test('hideBonusBanner sets aria-hidden=true, removes .active, and cleans up DOM and listeners on transitionend', function() {
  var dom = makeFakeDom();
  var block = extractBannerHelpers();
  var api = new Function('document', 'canvasWrapper', block + '\nreturn { showBonusBanner, hideBonusBanner };')(dom.doc, dom.wrapper);

  api.showBonusBanner();
  var el = dom.wrapper.children[0];
  api.hideBonusBanner();

  assert.strictEqual(el.getAttribute('aria-hidden'), 'true');
  assert.strictEqual(el.classList.contains('active'), false);
  assert.strictEqual(dom.wrapper.children.length, 1);
  assert.strictEqual((el._listeners.transitionend || []).length, 1);

  el._dispatch('transitionend', { propertyName: 'opacity' });
  assert.strictEqual(dom.wrapper.children.length, 0);
  assert.strictEqual((el._listeners.transitionend || []).length, 0);
});

test('hideBonusBanner fallback timer removes node within 500ms if transitionend never fires', async function() {
  var dom = makeFakeDom();
  var block = extractBannerHelpers();
  var api = new Function('document', 'canvasWrapper', block + '\nreturn { showBonusBanner, hideBonusBanner };')(dom.doc, dom.wrapper);

  api.showBonusBanner();
  var el = dom.wrapper.children[0];
  var t0 = Date.now();
  api.hideBonusBanner();

  await new Promise(function(resolve) { setTimeout(resolve, 460); });
  assert.strictEqual(dom.wrapper.children.length, 0, 'banner removed before 500ms');
  assert.strictEqual((el._listeners.transitionend || []).length, 0, 'transitionend listener removed');
  assert.ok(Date.now() - t0 < 550);
});

test('CSS defines .hud-banner palette, transitions, pulse keyframes, and reduced-motion override preserving fade', function() {
  assert.match(css, /\.hud-banner\s*\{[\s\S]*?background:\s*rgba\(0,\s*0,\s*0,\s*0\.6\)/);
  assert.match(css, /\.hud-banner\s*\{[\s\S]*?color:\s*var\(--hud-text-color,/);
  assert.match(css, /\.hud-banner\s*\{[\s\S]*?transition:\s*opacity\s+0\.3s/);
  assert.match(css, /\.hud-banner\.active\s*\{[\s\S]*?opacity:\s*1;[\s\S]*?transition:\s*opacity\s+0\.15s[\s\S]*?animation:\s*bonusBannerPulse/);
  assert.match(css, /@keyframes bonusBannerPulse/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.hud-banner\.active\s*\{\s*animation:\s*none;/);
  assert.match(css, /:not\(\.hud-banner\)/, 'global reduced-motion rule excludes .hud-banner so opacity fade still works');
});

test('bonus lifecycle hooks invoke showBonusBanner and hideBonusBanner', function() {
  assert.match(js, /lockBonusBaseline\(\);\n\s+showBonusBanner\(\);/);
  assert.match(js, /function startBonusEndSequence\(fh\) \{\n\s+announceBonus\('Bonus mode ended'\);\n\s+hideBonusBanner\(\);/);
});
