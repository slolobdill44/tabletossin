// Run with: node --test
var test = require('node:test');
var assert = require('node:assert');
var { bestScoreEntries } = require('../lib/hamhuckin.js');

test('keeps only the best score per name, sorted descending', function() {
  var out = bestScoreEntries([
    { name: 'AAA', score: 5 }, { name: 'BBB', score: 9 },
    { name: 'AAA', score: 12 }, { name: 'BBB', score: 1 }
  ], 10);
  assert.deepStrictEqual(out.map(function(e) { return e.name + e.score; }), ['AAA12', 'BBB9']);
});

test('dedupes before the 10-row cap', function() {
  var entries = [];
  for (var i = 0; i < 12; i++) entries.push({ name: 'N' + i, score: 100 - i });
  for (var j = 0; j < 5; j++) entries.push({ name: 'N0', score: 50 + j });
  var out = bestScoreEntries(entries, 10);
  assert.strictEqual(out.length, 10);
  assert.strictEqual(new Set(out.map(function(e) { return e.name; })).size, 10);
  for (var k = 1; k < out.length; k++) assert.ok(out[k - 1].score >= out[k].score);
});

test('keeps original objects and prefers the highlighted entry on a tie', function() {
  var old = { name: 'AAA', score: 7 };
  var mine = { name: 'AAA', score: 7 };
  var out = bestScoreEntries([old, mine], 10, mine);
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0], mine);
});
