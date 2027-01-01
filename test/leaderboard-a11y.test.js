// Run with: node --test test/leaderboard-a11y.test.js
// Leaderboard screen-reader support, checked in jsdom against the real
// index.html and lib/hamhuckin.js. The leaderboard markup and
// renderLeaderboard() are currently commented out in the shipped files, so the
// test un-comments the markup and lifts renderLeaderboard() out of the source.
// fetch is stubbed to reject (localStorage fallback path); nothing is submitted.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var root = path.join(__dirname, '..');
var rawHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var jsSource = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
var lib = require('../lib/hamhuckin.js');

function boot() {
  var html = rawHtml
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<!--(\s*<(?:button id="title-leaderboard-btn"|div class="leaderboard-panel")[\s\S]*?)-->/g, '$1');
  return new JSDOM(html).window.document;
}

function getRenderer(doc) {
  var start = jsSource.indexOf('function renderLeaderboard');
  var end = jsSource.indexOf('\n  }\n', start) + 4;
  var factory = new Function('document', 'bestScoreEntries', 'LEADERBOARD_SIZE',
    'leaderboardListEl', jsSource.slice(start, end) + '\nreturn renderLeaderboard;');
  return factory(doc, lib.bestScoreEntries, 10, doc.querySelector('.leaderboard-list'));
}

var entries = [{ name: 'AAA', score: 9 }, { name: 'BBB', score: 5 }];
var failing = function() { return Promise.reject(new Error('network')); };
var ok = function() {
  return Promise.resolve({
    ok: true,
    json: function() { return Promise.resolve({ entries: entries }); }
  });
};

test('leaderboard panels are labelled regions', { skip: !JSDOM }, function() {
  var doc = boot();
  var panels = doc.querySelectorAll('.leaderboard-panel, #title-leaderboard');
  assert.ok(panels.length >= 2);
  panels.forEach(function(el) {
    assert.strictEqual(el.getAttribute('role'), 'region');
    assert.strictEqual(el.getAttribute('aria-label'), 'Game leaderboard');
  });
});

test('rendered lists and entries carry list/listitem roles', { skip: !JSDOM }, function() {
  var doc = boot();
  var render = getRenderer(doc);
  var lists = doc.querySelectorAll('.leaderboard-list');
  assert.strictEqual(lists.length, 2);
  lists.forEach(function(list) {
    assert.strictEqual(list.getAttribute('role'), 'list');
    render(entries, null, list);
    assert.strictEqual(list.children.length, 2);
    Array.prototype.forEach.call(list.children, function(li) {
      assert.strictEqual(li.getAttribute('role'), 'listitem');
    });
    render([], null, list);
    assert.strictEqual(list.getAttribute('role'), 'list');
    assert.strictEqual(list.children[0].getAttribute('role'), 'listitem');
  });
});

test('#leaderboard-live is a single hidden polite atomic live region', { skip: !JSDOM }, function() {
  var doc = boot();
  var lives = doc.querySelectorAll('[id="leaderboard-live"]');
  assert.strictEqual(lives.length, 1);
  var live = lives[0];
  assert.ok(live.classList.contains('visually-hidden'));
  assert.strictEqual(live.getAttribute('aria-live'), 'polite');
  assert.strictEqual(live.getAttribute('aria-atomic'), 'true');
  assert.strictEqual(live.textContent, '');
});

test('#hud-high-score-live keeps separate hud-high-score-live and visually-hidden classes', { skip: !JSDOM }, function() {
  var doc = boot();
  var el = doc.querySelector('.hud-high-score-live');
  assert.ok(el, 'queryable by .hud-high-score-live');
  assert.ok(el.classList.contains('visually-hidden'));
  assert.strictEqual(el.getAttribute('class'), 'hud-high-score-live visually-hidden');
});

test('fallback load announces "Leaderboard updated" and keeps the offline badge', { skip: !JSDOM }, async function() {
  var doc = boot();
  await lib.fetchLeaderboardEntries(failing, '/api/scores', entries, doc);
  assert.strictEqual(doc.getElementById('leaderboard-live').textContent, 'Leaderboard updated');
  assert.strictEqual(doc.querySelector('.leaderboard-offline-badge').hidden, false);
});

test('API load announces "Leaderboard updated"', { skip: !JSDOM }, async function() {
  var doc = boot();
  await lib.fetchLeaderboardEntries(ok, '/api/scores', [], doc);
  assert.strictEqual(doc.getElementById('leaderboard-live').textContent, 'Leaderboard updated');
  assert.strictEqual(doc.querySelector('.leaderboard-offline-badge').hidden, true);
});
