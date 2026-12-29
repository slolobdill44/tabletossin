// Run with: node --test test/pause-button.layout.test.js
// jsdom does no layout or media-query evaluation, so applyMobileScale() is run for real at
// innerWidth 380 (it sets --hud-unit and the wrapper scale), and the #pause-btn / .hud-toss-plate
// rectangles are then derived from the touch-HUD rules in css/style.css.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var JSDOM = require('jsdom').JSDOM;

var root = path.join(__dirname, '..');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
var fullHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var html = fullHtml.replace(/<script[\s\S]*?<\/script>/g, '');

var VIEWPORT = 380;
var CANVAS_W = 1050;

// Body of the first block opened by `header` (braces matched) whose body contains `needle`.
function block(source, header, needle) {
  var from = 0;
  for (;;) {
    var idx = source.indexOf(header, from);
    assert.ok(idx !== -1, 'missing ' + header + ' containing ' + needle);
    var start = idx + header.length;
    var i = start;
    var depth = 1;
    while (depth && i < source.length) {
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
      i++;
    }
    var body = source.slice(start, i - 1);
    if (body.indexOf(needle) !== -1) return body;
    from = start;
  }
}

// Declarations of every rule with exactly this selector inside `source` (earlier rules win per property).
function decls(source, selector) {
  var esc = selector.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&');
  var re = new RegExp('(?:^|[}\\s])' + esc + '\\s*\\{([^}]*)\\}', 'g');
  var out = {};
  var found = false;
  var m;
  while ((m = re.exec(source))) {
    found = true;
    m[1].split(';').forEach(function(d) {
      var k = d.indexOf(':');
      var name = d.slice(0, k).trim();
      if (k > 0 && !(name in out)) out[name] = d.slice(k + 1).trim();
    });
  }
  assert.ok(found, 'missing rule ' + selector);
  return out;
}

// "44px", "calc(12px * var(--hud-unit, 1))" or "var(--hud-unit, 1)" -> number, given the unit.
function resolve(value, unit) {
  var calc = value.match(/^calc\(\s*([\d.]+)px\s*\*\s*var\(--hud-unit,\s*[\d.]+\)\s*\)$/);
  if (calc) return parseFloat(calc[1]) * unit;
  if (/^var\(--hud-unit,\s*[\d.]+\)$/.test(value)) return unit;
  assert.ok(/^-?[\d.]+(px)?$/.test(value), 'unsupported value ' + value);
  return parseFloat(value);
}

function overlaps(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function setup() {
  var dom = new JSDOM(html);
  var win = dom.window;
  var doc = win.document;
  Object.defineProperty(win, 'innerWidth', { value: VIEWPORT, configurable: true, writable: true });
  Object.defineProperty(win, 'innerHeight', { value: 844, configurable: true, writable: true });
  win.matchMedia = function() { return { matches: false }; };
  win.dispatchEvent(new win.Event('resize'));
  var m = js.match(/\(function applyMobileScale\(\) \{[\s\S]*?\n  \}\)\(\);/);
  assert.ok(m, 'applyMobileScale not found');
  new Function('window', 'document', 'render',
    'var fallingHammo = null, pullHeld, gamePaused;' + m[0])(win, doc, { canvas: doc.createElement('canvas') });
  return doc;
}

test('pause button is at most 44x44 and clear of the toss plate at 380px', function() {
  var doc = setup();
  var wrapper = doc.getElementById('canvas-wrapper');
  var btn = doc.querySelectorAll('#pause-btn');
  var plateEls = doc.querySelectorAll('.hud-toss-plate');
  assert.strictEqual(btn.length, 1);
  assert.strictEqual(plateEls.length, 1);

  // Where jsdom reports real layout values they must obey the cap too (it reports 0).
  assert.ok(btn[0].offsetWidth <= 44 && btn[0].offsetHeight <= 44);

  var s = parseFloat(wrapper.style.transform.match(/scale\(([\d.]+)\)/)[1]);
  var unit = parseFloat(wrapper.style.getPropertyValue('--hud-unit'));
  assert.ok(Math.abs(s - VIEWPORT / CANVAS_W) < 1e-9);
  assert.ok(unit > 0);

  // Touch-HUD rules (phones): sizes are canvas px, zoomed by --hud-unit, then scaled by s.
  var coarse = block(css, '@media (pointer: coarse) {', '.hud-pause-btn');
  var hud = decls(coarse, '#hud');
  var pause = decls(coarse, '#hud .hud-pause-btn');
  var zoom = resolve(pause.zoom || '1', unit);
  // width/height are in the zoomed coordinate space: canvas px = css px * zoom.
  var w = resolve(pause.width, 1) * zoom;
  var h = resolve(pause.height, 1) * zoom;
  assert.ok(w * s <= 44 + 0.01, 'pause button is ' + (w * s) + 'px wide on screen');
  assert.ok(h * s <= 44 + 0.01, 'pause button is ' + (h * s) + 'px tall on screen');

  var phone = block(css, '@media (max-width: 600px) {', 'margin-right');
  var marginRight = resolve(decls(phone, '#hud')['margin-right'] || '0', unit);
  var right = CANVAS_W - resolve(hud.right, unit) - marginRight;
  var top = resolve(hud.top, unit);
  var rect = { left: right - w, right: right, top: top, bottom: top + h };

  var plate = decls(css, '.hud-toss-plate');
  var pl = resolve(plate.left, 1);
  var pt = resolve(plate.top, 1);
  var plateRect = { left: pl, right: pl + resolve(plate.width, 1), top: pt, bottom: pt + resolve(plate.height, 1) };

  assert.ok(!overlaps(rect, plateRect), 'pause button overlaps .hud-toss-plate');
});
