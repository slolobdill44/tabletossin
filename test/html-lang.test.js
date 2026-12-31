// Run with: node --test test/html-lang.test.js
// index.html declares its language and carries exactly one viewport meta tag.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var root = path.join(__dirname, '..');

test('index.html has lang="en" and a single viewport meta', { skip: !JSDOM }, function() {
  var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  var document = new JSDOM(html).window.document;
  assert.strictEqual(document.documentElement.getAttribute('lang'), 'en');
  var metas = document.querySelectorAll('meta[name="viewport"]');
  assert.strictEqual(metas.length, 1);
});
