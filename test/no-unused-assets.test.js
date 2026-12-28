// Run with: node --test test/no-unused-assets.test.js
// Guards against the removed sprites creeping back into index.html. There is
// no DOM library in the repo, so this scans the <img> tags in the markup,
// equivalent to querySelectorAll('img[src*="scoreboard.png"], ...').length === 0.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var htmlPath = path.join(__dirname, '..', 'index.html');
var removed = ['scoreboard.png', 'diner1.png', 'diner2.png', 'diner5.png',
  'bowling-ball.png', 'ham.png', 'newhamhuckscreenshot.png'];

test('no img element points at the removed sprites', function() {
  var html = fs.readFileSync(htmlPath, 'utf8');
  var imgTags = html.match(/<img\b[^>]*>/gi) || [];
  var offenders = imgTags.filter(function(tag) {
    var m = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    var src = m ? (m[1] || m[2] || m[3] || '') : '';
    return removed.some(function(name) { return src.indexOf(name) !== -1; });
  });
  assert.strictEqual(offenders.length, 0, 'img tags reference removed sprites:\n' + offenders.join('\n'));
});

test('removed sprites are not present in assets/', function() {
  removed.forEach(function(name) {
    assert.ok(!fs.existsSync(path.join(__dirname, '..', 'assets', name)), name + ' should not exist');
  });
});
