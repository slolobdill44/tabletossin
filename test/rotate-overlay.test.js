// Run with: node --test
// Verifies the rotate-device overlay markup, CSS rules, and visibility condition.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');

test('rotate-overlay element exists right after #canvas-wrapper with aria-live="polite"', function() {
  var wrapperEnd = html.indexOf('</div><!-- /canvas-wrapper -->');
  var overlayStart = html.indexOf('<div id="rotate-overlay" class="overlay hidden" aria-live="polite">');
  assert.ok(wrapperEnd !== -1, 'canvas-wrapper closing comment found');
  assert.ok(overlayStart > wrapperEnd, 'rotate-overlay appears after canvas-wrapper');

  var overlayBlock = html.slice(overlayStart, html.indexOf('</div><!-- /canvas-frame -->'));
  assert.ok(overlayBlock.includes('class="rotate-overlay-badge"'), 'contains rotate placeholder badge');
  assert.ok(!/<svg\b/.test(overlayBlock), 'does not use coder-drawn SVG');
  assert.ok(overlayBlock.includes('Rotate your phone for optimal play'), 'contains prompt text');
});

test('CSS defines .overlay and .hidden in order', function() {
  var overlayIdx = css.indexOf('.overlay {');
  var hiddenIdx = css.indexOf('.hidden {');
  assert.ok(overlayIdx !== -1, '.overlay rule exists');
  assert.ok(hiddenIdx > overlayIdx, '.hidden rule exists after .overlay so display:none wins');

  var overlayBlock = css.slice(overlayIdx, css.indexOf('}', overlayIdx) + 1);
  assert.ok(/position:\s*absolute;/.test(overlayBlock));
  assert.ok(/inset:\s*0;/.test(overlayBlock));
  assert.ok(/background:\s*rgba\(0,\s*0,\s*0,\s*0\.7\);/.test(overlayBlock));
  assert.ok(/color:\s*#fff;/.test(overlayBlock));
  assert.ok(/display:\s*flex;/.test(overlayBlock));
  assert.ok(/align-items:\s*center;/.test(overlayBlock));
  assert.ok(/justify-content:\s*center;/.test(overlayBlock));
  assert.ok(/font-size:\s*1\.2rem;/.test(overlayBlock));
  assert.ok(/z-index:\s*1000;/.test(overlayBlock));

  var hiddenBlock = css.slice(hiddenIdx, css.indexOf('}', hiddenIdx) + 1);
  assert.ok(/display:\s*none;/.test(hiddenBlock));
});

test('hamhuckin.js wires updateRotateOverlay to resize and orientationchange', function() {
  assert.ok(js.includes("document.getElementById('rotate-overlay')"));
  assert.ok(js.includes('window.innerWidth <= 420 && window.innerHeight > window.innerWidth'));
  assert.ok(js.includes("window.addEventListener('resize', updateRotateOverlay)"));
  assert.ok(js.includes("window.addEventListener('orientationchange', updateRotateOverlay)"));
});
