// Run with: node --test test/button-touch-target.test.js
// jsdom does no layout, so sizes are resolved from the stylesheet via getComputedStyle
// (width/height when set, otherwise the min-width/min-height floor).
// #level-start-btn does not exist in the markup; #start-game-btn (the title/level start
// button) stands in for it.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var JSDOM = require('jsdom').JSDOM;

var root = path.join(__dirname, '..');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  .replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/<link[^>]*stylesheet[^>]*>/g, '');

function px(v) {
  var n = parseFloat(v);
  return isNaN(n) ? 0 : n;
}

function size(win, el, prop) {
  var cs = win.getComputedStyle(el);
  return Math.max(px(cs.getPropertyValue(prop)), px(cs.getPropertyValue('min-' + prop)));
}

test('pause and level-start buttons are at least 44x44', function() {
  var dom = new JSDOM(html.replace('</head>', '<style>' + css + '</style></head>'));
  var win = dom.window;
  var doc = win.document;
  var buttons = {
    '#pause-btn': doc.querySelector('#pause-btn'),
    '#level-start-btn': doc.querySelector('#level-start-btn') || doc.querySelector('#start-game-btn')
  };
  Object.keys(buttons).forEach(function(sel) {
    assert.ok(buttons[sel], 'missing ' + sel);
    assert.ok(size(win, buttons[sel], 'width') >= 44, sel + ' width < 44');
    assert.ok(size(win, buttons[sel], 'height') >= 44, sel + ' height < 44');
  });
});
