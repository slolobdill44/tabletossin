// Run with: node --test test/leaderboard-offline-label-clear.test.js
// Drives fetchLeaderboardEntries (what leaderboardLoad() wraps) with a fake
// document and a mocked fetch: first call rejects, second resolves. No real
// requests, no submits; the localStorage fallback list is passed in.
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
      for (var i = 0; i < titles.length; i++) {
        var hit = titles[i].querySelector(sel);
        if (hit) return hit;
      }
      return null;
    }
  };
}

function labels(title) {
  return title.children.filter(function(c) { return c.className === 'leaderboard-offline-label'; });
}
function visibleLabels(doc) {
  return doc.titles.reduce(function(n, t) {
    return n + labels(t).filter(function(l) { return !l.hidden; }).length;
  }, 0);
}
function assertOneLabelEach(doc) {
  doc.titles.forEach(function(t) {
    var found = labels(t);
    assert.strictEqual(found.length, 1);
    assert.strictEqual(found[0].tagName, 'SPAN');
    assert.strictEqual(found[0].attrs['aria-live'], 'polite');
    assert.strictEqual(found[0].hidden, false);
    assert.strictEqual(found[0].textContent.trim(), 'Offline');
  });
}

var local = [{ name: 'AAA', score: 5 }];
var failing = function() { return Promise.reject(new Error('network')); };
var ok = function() {
  return Promise.resolve({
    ok: true,
    json: function() { return Promise.resolve({ entries: [{ name: 'BBB', score: 9 }] }); }
  });
};

test('one label per title after a failure, none after a following success', async function() {
  var doc = makeDoc();
  var calls = 0;
  var mock = function() { return calls++ === 0 ? failing() : ok(); };
  await fetchLeaderboardEntries(mock, '/api/scores', local, doc);
  assertOneLabelEach(doc);
  await fetchLeaderboardEntries(mock, '/api/scores', local, doc);
  assert.strictEqual(visibleLabels(doc), 0);
});

test('repeated failures never duplicate the label', async function() {
  var doc = makeDoc();
  for (var i = 0; i < 3; i++) {
    await fetchLeaderboardEntries(failing, '/api/scores', local, doc);
    assertOneLabelEach(doc);
  }
  await fetchLeaderboardEntries(ok, '/api/scores', local, doc);
  assert.strictEqual(visibleLabels(doc), 0);
});
