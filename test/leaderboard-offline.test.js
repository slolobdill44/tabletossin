// Run with: node --test
// The game needs a browser, so this drives the extracted leaderboard helpers
// with a tiny fake document and mocked fetch (no real requests, no submits).
var test = require('node:test');
var assert = require('node:assert');
var { fetchLeaderboardEntries, isLeaderboardOnline } = require('../lib/hamhuckin.js');

function makeEl() {
  return {
    className: '', children: [], attrs: {}, textContent: '',
    setAttribute: function(k, v) { this.attrs[k] = v; },
    appendChild: function(c) { this.children.push(c); },
    removeChild: function(c) { this.children.splice(this.children.indexOf(c), 1); },
    querySelector: function() {
      return this.children.filter(function(c) {
        return c.className === 'leaderboard-offline-badge';
      })[0] || null;
    }
  };
}

function makeDoc(titleCount) {
  var titles = [];
  for (var i = 0; i < titleCount; i++) titles.push(makeEl());
  return {
    titles: titles,
    createElement: makeEl,
    querySelectorAll: function() { return titles; }
  };
}

var local = [{ name: 'AAA', score: 5 }];
var failing = function() { return Promise.reject(new Error('network')); };
var ok = function() {
  return Promise.resolve({
    ok: true,
    json: function() { return Promise.resolve({ entries: [{ name: 'BBB', score: 9 }] }); }
  });
};

test('failed fetch falls back to local entries and shows one label per title', async function() {
  var doc = makeDoc(2);
  var entries = await fetchLeaderboardEntries(failing, '/api/scores', local, doc);
  await fetchLeaderboardEntries(failing, '/api/scores', local, doc);
  assert.strictEqual(entries, local);
  assert.strictEqual(isLeaderboardOnline(), false);
  doc.titles.forEach(function(t) {
    assert.strictEqual(t.children.length, 1);
    assert.strictEqual(t.children[0].textContent, 'offline');
    assert.strictEqual(t.children[0].attrs['aria-label'], 'offline leaderboard');
    assert.strictEqual(t.children[0].attrs.role, 'status');
  });
});

test('successful fetch hides the label', async function() {
  var doc = makeDoc(2);
  await fetchLeaderboardEntries(failing, '/api/scores', local, doc);
  var entries = await fetchLeaderboardEntries(ok, '/api/scores', local, doc);
  assert.strictEqual(entries[0].name, 'BBB');
  assert.strictEqual(isLeaderboardOnline(), true);
  doc.titles.forEach(function(t) { assert.strictEqual(t.children[0].hidden, true); });
});

// Drives the game's real leaderboardLoad() (extracted from lib/hamhuckin.js,
// where it lives inside gameStart) against a fake panel DOM and mocked fetch.
var fs = require('node:fs');
var path = require('node:path');
var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function loadLeaderboardLoad(doc, fetchRef) {
  var m = /  function leaderboardLoad\([^)]*\) \{\n[\s\S]*?\n  \}\n/.exec(js);
  assert.ok(m, 'leaderboardLoad not found');
  var body = 'var SCORES_API = "/api/scores", localEntries = [];\n' + m[0] + '\nreturn leaderboardLoad;';
  var win = { fetch: function() { return fetchRef.current.apply(null, arguments); } };
  return new Function('window', 'document', 'fetch', 'fetchLeaderboardEntries', body)(
    win, doc, win.fetch, fetchLeaderboardEntries);
}

function countLabels(titles) {
  return titles.map(function(t) {
    return t.children.filter(function(c) { return c.className === 'leaderboard-offline-badge'; });
  });
}

test('leaderboardLoad shows one offline label per title, then clears it on success', async function() {
  var titles = [makeEl(), makeEl()];
  titles.forEach(function(t) { t.className = 'leaderboard-title'; });
  var panel = { className: 'leaderboard-panel', titles: titles };
  var doc = {
    createElement: makeEl,
    querySelector: function(sel) { return sel === '.leaderboard-panel' ? panel : null; },
    querySelectorAll: function(sel) { return sel === '.leaderboard-title' ? titles : []; }
  };
  var fetchRef = { current: null };
  var leaderboardLoad = loadLeaderboardLoad(doc, fetchRef);
  var urls = [];
  var payload = [{ name: 'BBB', score: 9 }, { name: 'CCC', score: 7 }];

  fetchRef.current = function(url) { urls.push(url); return Promise.reject(new Error('network')); };
  await leaderboardLoad();
  assert.deepStrictEqual(urls, ['/api/scores']);
  countLabels(titles).forEach(function(labels) {
    assert.strictEqual(labels.length, 1);
    assert.strictEqual(labels[0].textContent, 'offline');
    assert.strictEqual(labels[0].hidden, false);
  });

  fetchRef.current = function(url) {
    urls.push(url);
    return Promise.resolve({
      ok: true,
      json: function() { return Promise.resolve({ entries: payload }); }
    });
  };
  var entries = await leaderboardLoad();
  assert.deepStrictEqual(entries, payload);
  countLabels(titles).forEach(function(labels) {
    assert.strictEqual(labels.length, 1);
    assert.strictEqual(labels[0].hidden, true);
  });
});
