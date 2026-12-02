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
        return c.className === 'leaderboard-offline-label';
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
    assert.strictEqual(t.children[0].textContent, '(offline)');
    assert.strictEqual(t.children[0].attrs['aria-live'], 'polite');
  });
});

test('successful fetch removes the label', async function() {
  var doc = makeDoc(2);
  await fetchLeaderboardEntries(failing, '/api/scores', local, doc);
  var entries = await fetchLeaderboardEntries(ok, '/api/scores', local, doc);
  assert.strictEqual(entries[0].name, 'BBB');
  assert.strictEqual(isLeaderboardOnline(), true);
  doc.titles.forEach(function(t) { assert.strictEqual(t.children.length, 0); });
});
