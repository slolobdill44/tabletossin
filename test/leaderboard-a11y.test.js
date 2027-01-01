// Run with: node --test
// Leaderboard screen-reader support: region + list roles in index.html, listitem
// roles from the real renderLeaderboard, and the polite "Leaderboard updated"
// live region after a load (API and localStorage fallback). Uses JSDOM when installed.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var { fetchLeaderboardEntries, announceLeaderboardUpdated, bestScoreEntries } = require('../lib/hamhuckin.js');

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');

var JSDOM = null;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }
var opts = { skip: !JSDOM && 'jsdom not installed' };

// The leaderboard markup is currently commented out in index.html; uncomment
// it so the roles can be checked on a parsed DOM.
function pageDoc() {
  var live = html.replace(/<!--\s*(<(?:button id="title-leaderboard-btn"|div (?:id="title-leaderboard"|class="leaderboard-panel"))[\s\S]*?)-->/g, '$1');
  return new JSDOM(live).window.document;
}

test('live region is unique, hidden and polite', function() {
  assert.strictEqual((html.match(/id="leaderboard-live"/g) || []).length, 1);
  var tag = /<div id="leaderboard-live"[^>]*>/.exec(html)[0];
  assert.ok(/class="visually-hidden"/.test(tag));
  assert.ok(/aria-live="polite"/.test(tag));
  assert.ok(/aria-atomic="true"/.test(tag));
});

test('every leaderboard panel is a labelled region with a list', opts, function() {
  var doc = pageDoc();
  var panels = doc.querySelectorAll('.leaderboard-panel');
  assert.strictEqual(panels.length, 2);
  Array.prototype.forEach.call(panels, function(p) {
    assert.strictEqual(p.getAttribute('role'), 'region');
    assert.strictEqual(p.getAttribute('aria-label'), 'Game leaderboard');
    assert.strictEqual(p.querySelector('.leaderboard-list').getAttribute('role'), 'list');
  });
});

function loadRenderLeaderboard(doc) {
  var m = /  function renderLeaderboard\([^)]*\) \{\n[\s\S]*?\n  \}\n/.exec(js);
  assert.ok(m, 'renderLeaderboard not found');
  var body = 'var LEADERBOARD_SIZE = 10, leaderboardListEl = null;\n' + m[0] + '\nreturn renderLeaderboard;';
  return new Function('document', 'bestScoreEntries', 'announceLeaderboardUpdated', body)(
    doc, bestScoreEntries, announceLeaderboardUpdated);
}

var entries = [{ name: 'AAA', score: 9 }, { name: 'BBB', score: 7 }];
var failing = function() { return Promise.reject(new Error('network')); };
var ok = function() {
  return Promise.resolve({ ok: true, json: function() { return Promise.resolve({ entries: entries }); } });
};

['API', 'localStorage fallback'].forEach(function(label, idx) {
  test('rendering a load via ' + label + ' sets roles and announces', opts, async function() {
    var doc = pageDoc();
    var render = loadRenderLeaderboard(doc);
    var loaded = await fetchLeaderboardEntries(idx ? failing : ok, '/api/scores', entries, doc);
    var list = doc.getElementById('title-leaderboard-list');
    assert.strictEqual(doc.getElementById('leaderboard-live').textContent, '');
    render(loaded, null, list);
    var items = list.querySelectorAll('li');
    assert.strictEqual(items.length, 2);
    Array.prototype.forEach.call(items, function(li) {
      assert.strictEqual(li.getAttribute('role'), 'listitem');
    });
    assert.strictEqual(doc.getElementById('leaderboard-live').textContent, 'Leaderboard updated');
  });
});
