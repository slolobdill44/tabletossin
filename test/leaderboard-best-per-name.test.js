// Run with: node --test
var test = require('node:test');
var assert = require('node:assert');
var { bestScoreEntries } = require('../lib/hamhuckin.js');

test('one entry per name, max score kept, descending, at most 10', function() {
  var entries = [];
  for (var i = 0; i < 14; i++) {
    entries.push({ name: 'P' + i, score: 10 + i });
    entries.push({ name: 'P' + i, score: 100 + (i * 7) % 13 });
    entries.push({ name: 'P' + i, score: 5 });
  }
  var out = bestScoreEntries(entries, 10);
  assert.strictEqual(out.length, 10);
  assert.strictEqual(new Set(out.map(function(e) { return e.name; })).size, out.length);
  out.forEach(function(e) {
    var max = Math.max.apply(null, entries
      .filter(function(x) { return x.name === e.name; })
      .map(function(x) { return x.score; }));
    assert.strictEqual(e.score, max);
    assert.ok(entries.indexOf(e) !== -1);
  });
  for (var k = 1; k < out.length; k++) assert.ok(out[k - 1].score >= out[k].score);
});
