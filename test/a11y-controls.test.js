// Run with: node --test
// Every interactive control has an accessible name, and the whacker idle pulse
// is switched off under prefers-reduced-motion. Uses JSDOM when installed.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');

var JSDOM = null;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

test('every button, [role="button"] and .clickable has a name and is focusable', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var doc = new JSDOM(html).window.document;
  var els = doc.querySelectorAll('button, [role="button"], .clickable');
  assert.ok(els.length > 0);
  Array.prototype.forEach.call(els, function(el) {
    var label = (el.getAttribute('aria-label') || el.textContent || '').trim();
    assert.ok(label, 'accessible name: ' + (el.id || el.className));
    assert.ok(el.tagName === 'BUTTON' || el.getAttribute('tabindex') === '0', 'focusable: ' + (el.id || el.className));
  });
});

test('named controls carry their labels', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var doc = new JSDOM(html).window.document;
  assert.strictEqual(doc.getElementById('pause-btn').getAttribute('aria-label'), 'Pause game');
  assert.strictEqual(doc.getElementById('start-game-btn').getAttribute('aria-label'), 'Start game');
});

test('html has lang="en" and the runtime buttons carry their labels', function() {
  assert.strictEqual((html.match(/<html[^>]*\blang="en"/g) || []).length, 1);
  assert.ok(/id="pause-btn"[^>]*aria-label="Pause game"/.test(html));
  assert.ok(/restartBtn\.id = 'restart-btn'/.test(js));
  assert.ok(/restartBtn\.setAttribute\('aria-label', 'Restart level'\)/.test(js));
  assert.ok(/quitBtn\.id = 'quit-btn'/.test(js));
  assert.ok(/quitBtn\.setAttribute\('aria-label', 'Quit to title'\)/.test(js));
  assert.ok(/quitBtn\.className = 'quit-to-title-btn'/.test(js));
});

test('.whacker-idle animation is none under prefers-reduced-motion', function() {
  var m = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.whacker-idle\s*\{([^}]*)\}/);
  assert.ok(m, 'reduced-motion .whacker-idle rule exists');
  assert.ok(/animation:\s*none/.test(m[1]));
  assert.ok(/animation:\s*whacker-idle-pulse/.test(css), 'base animation unchanged');

  if (!JSDOM) return;
  var win = new JSDOM('<div class="whacker-idle"></div>').window;
  win.matchMedia = function(q) {
    return { matches: /prefers-reduced-motion:\s*reduce/.test(q), media: q };
  };
  assert.ok(win.matchMedia('(prefers-reduced-motion: reduce)').matches);
  // JSDOM does not evaluate media queries, so apply the rule body when the stub matches.
  var style = win.document.createElement('style');
  style.textContent = '.whacker-idle {' + m[1] + '}';
  win.document.head.appendChild(style);
  var el = win.document.querySelector('.whacker-idle');
  assert.strictEqual(win.getComputedStyle(el).animationName || 'none', 'none');
});
