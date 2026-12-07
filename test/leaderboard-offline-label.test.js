// Run with: node --test
// leaderboardLoad() is a thin wrapper over fetchLeaderboardEntries (the game
// needs a browser), so this drives that with a fake document and mocked fetch
// (no real requests, no submits).
var test = require('node:test');
var assert = require('node:assert');
var { fetchLeaderboardEntries } = require('../lib/hamhuckin.js');

function makeEl(tag) {
  return {
    tagName: String(tag || 'div').toUpperCase(),
    className: '', children: [], attrs: {}, textContent: '',
    setAttribute: function(k, v) { this.attrs[k] = v; },
    appendChild: function(c) { this.children.push(c); },
    removeChild: function(c) { this.children.splice(this.children.indexOf(c), 1); },
    querySelector: function(sel) {
      var cls = sel.replace(/^\./, '');
      return this.children.filter(function(c) { return c.className === cls; })[0] || null;
    }
  };
}

// Desktop and mobile markup both carry a title, so use two.
function makeDoc() {
  var titles = [makeEl(), makeEl()];
  titles.forEach(function(t) { t.className = 'leaderboard-title'; });
  return {
    titles: titles,
    createElement: makeEl,
    querySelectorAll: function(sel) {
      return sel === '.leaderboard-title' ? titles : [];
    },
    querySelector: function(sel) {
      if (sel === '.leaderboard-title') return titles[0];
      for (var i = 0; i < titles.length; i++) {
        var hit = titles[i].querySelector(sel);
        if (hit) return hit;
      }
      return null;
    }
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

test('successful load leaves no .leaderboard-offline-label', async function() {
  var doc = makeDoc();
  await fetchLeaderboardEntries(ok, '/api/scores', local, doc);
  assert.strictEqual(doc.querySelector('.leaderboard-offline-label'), null);
});

test('rejected load adds a span label next to each .leaderboard-title', async function() {
  var doc = makeDoc();
  await fetchLeaderboardEntries(failing, '/api/scores', local, doc);
  assert.ok(doc.querySelector('.leaderboard-title'));
  doc.titles.forEach(function(t) {
    var label = t.querySelector('.leaderboard-offline-label');
    assert.ok(label);
    assert.strictEqual(label.tagName, 'SPAN');
    assert.notStrictEqual(t.children.indexOf(label), -1);
  });
});

test('offline label has aria-live="polite"', async function() {
  var doc = makeDoc();
  await fetchLeaderboardEntries(failing, '/api/scores', local, doc);
  doc.titles.forEach(function(t) {
    assert.strictEqual(t.querySelector('.leaderboard-offline-label').attrs['aria-live'], 'polite');
  });
});

test('label is removed after a failure followed by a successful load', async function() {
  var doc = makeDoc();
  await fetchLeaderboardEntries(failing, '/api/scores', local, doc);
  assert.ok(doc.querySelector('.leaderboard-offline-label'));
  await fetchLeaderboardEntries(ok, '/api/scores', local, doc);
  assert.strictEqual(doc.querySelector('.leaderboard-offline-label'), null);
});

test('failed load shows exact "(offline)" text and repeated failures never duplicate it', async function() {
  var doc = makeDoc();
  await fetchLeaderboardEntries(failing, '/api/scores', local, doc);
  await fetchLeaderboardEntries(failing, '/api/scores', local, doc);
  doc.titles.forEach(function(t) {
    assert.strictEqual(t.children.length, 1);
    assert.strictEqual(t.children[0].textContent, '(offline)');
    assert.strictEqual(t.children[0].className, 'leaderboard-offline-label');
  });
});
