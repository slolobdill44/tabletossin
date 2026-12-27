// Run with: node --test test/hud-responsive.test.js
// jsdom does no layout or media-query evaluation, so the phone rules are read
// from the @media (max-width: 600px) block of css/style.css and checked
// against the real index.html markup.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var root = path.join(__dirname, '..');
var css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
var fullHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var html = fullHtml.replace(/<script[\s\S]*?<\/script>/g, '');

// Bodies of every @media block whose header contains `query`.
function mediaBlocks(source, query) {
  var out = [];
  var start = 0;
  var idx;
  while ((idx = source.indexOf(query, start)) !== -1) {
    var open = source.indexOf('{', idx);
    var depth = 1;
    var i = open + 1;
    while (depth && i < source.length) {
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
      i++;
    }
    out.push({ body: source.slice(open + 1, i - 1), start: idx, end: i });
    start = i;
  }
  return out;
}

function rules(block) {
  var list = [];
  block.replace(/([^{}]+)\{([^{}]*)\}/g, function(_, sel, body) {
    list.push({ selectors: sel.split(',').map(function(s) { return s.trim(); }), body: body });
  });
  return list;
}

function prop(body, name) {
  var m = body.match(new RegExp('(?:^|[;\\s])' + name + '\\s*:\\s*([^;]+)'));
  return m ? m[1].trim() : null;
}

// Value the block's rules give an element for a property (last match wins).
function applied(block, el, name) {
  var val = null;
  rules(block).forEach(function(r) {
    var hit = r.selectors.some(function(s) { return el.matches(s); });
    var v = hit && prop(r.body, name);
    if (v) val = v;
  });
  return val;
}

var blocks = mediaBlocks(css, '@media (max-width: 600px)');

function load(width) {
  var w = new JSDOM(html, { pretendToBeVisual: true }).window;
  w.innerWidth = width;
  return w;
}

test('exactly one max-width: 600px block', function() {
  assert.strictEqual(blocks.length, 1);
});

test('phone (innerWidth 500): HUD font and 44px touch targets', { skip: !JSDOM }, function() {
  var w = load(500);
  assert.ok(w.innerWidth <= 600);
  var doc = w.document;
  var block = blocks[0].body;
  assert.ok(parseFloat(applied(block, doc.querySelector('#hud'), 'font-size')) >= 12);
  ['#pause-btn', '#mute-btn'].forEach(function(sel) {
    var el = doc.querySelector(sel);
    assert.ok(el, sel + ' exists');
    assert.ok(parseFloat(applied(block, el, 'min-width')) >= 44, sel + ' min-width');
    assert.ok(parseFloat(applied(block, el, 'min-height')) >= 44, sel + ' min-height');
  });
  // Restart/quit are created at runtime; the CSS must cover every id/class.
  var selectors = rules(block).reduce(function(a, r) { return a.concat(r.selectors); }, []);
  ['#restart-btn', '#quit-btn', '.quit-to-title-btn'].forEach(function(s) {
    assert.ok(selectors.indexOf(s) !== -1, s + ' targeted');
  });
  var quit = doc.createElement('button');
  quit.className = 'quit-to-title-btn';
  doc.querySelector('#hud').appendChild(quit);
  assert.ok(parseFloat(applied(block, quit, 'min-width')) >= 44);
  assert.ok(parseFloat(applied(block, quit, 'min-height')) >= 44);
});

test('button column keeps an 8px gutter inside #canvas-wrapper', { skip: !JSDOM }, function() {
  var doc = load(500).document;
  var hud = doc.querySelector('#hud');
  assert.strictEqual(applied(blocks[0].body, hud, 'margin-right'), '8px');
  assert.ok(doc.querySelector('#canvas-wrapper').contains(hud));
});

test('desktop (innerWidth 1200): rules outside the media block are unchanged', { skip: !JSDOM }, function() {
  var w = load(1200);
  assert.ok(w.innerWidth > 600);
  var outside = css.slice(0, blocks[0].start) + css.slice(blocks[0].end);
  assert.ok(!/\.hud,\s*#hud\s*\{/.test(outside));
  assert.ok(!/#hud\s*\{[^}]*margin-right/.test(outside));
  assert.match(outside, /\.hud-pause-btn\s*\{\s*width:\s*44px;\s*height:\s*44px;/);
  assert.match(outside, /\.mute-btn\s*\{\s*width:\s*44px;\s*height:\s*44px;/);
});

test('single viewport meta tag', function() {
  assert.strictEqual((fullHtml.match(/<meta[^>]+name="viewport"/g) || []).length, 1);
});
