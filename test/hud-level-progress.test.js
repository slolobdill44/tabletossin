// Run with: node --test
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

test('level progress is a polite live region wrapping the value span', function() {
  var re = /<div class="[^"]*\bhud-level-progress\b[^"]*"[^>]*>\s*<span class="hud-level-progress-value"><\/span>\s*<\/div>/g;
  var found = html.match(re) || [];
  assert.ok(found.length >= 1);
  found.forEach(function(tag) {
    assert.ok(/role="status"/.test(tag), tag);
    assert.ok(/aria-live="polite"/.test(tag), tag);
  });
});

test('startLevel writes Level X / Y using levels.length', function() {
  var body = js.slice(js.indexOf('function startLevel(idx)'));
  body = body.slice(0, body.indexOf('\n  }\n'));
  assert.ok(/'Level ' \+ \(idx \+ 1\) \+ ' \/ ' \+ levels\.length/.test(body));
  assert.ok(/levelProgress\.classList\.remove\('hidden'\)/.test(body));
});

test('level progress is hidden on game over and game complete', function() {
  var hides = js.match(/levelProgress\.classList\.add\('hidden'\)/g) || [];
  assert.ok(hides.length >= 3);
});
