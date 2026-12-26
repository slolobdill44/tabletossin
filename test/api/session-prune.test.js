// Run with: node test/api/session-prune.test.js
// Mocks three session rows (now, now-12h, now-30h), drives the POST handler
// with a mocked sql client (no database, no network), and checks that exactly
// one parameterized DELETE ran before the INSERT, removing only the 30 h row.
var assert = require('node:assert');
var util = require('../../api/_util');

var HOUR_MS = 3_600_000;
var DAY_MS = 24 * HOUR_MS;
var TOKEN = '11111111-2222-3333-4444-555555555555';
var now = Date.now();
var sessionRows = [
  { token: 'now', timestamp: now },
  { token: 'half-day', timestamp: now - 12 * HOUR_MS },
  { token: 'stale', timestamp: now - 30 * HOUR_MS }
];
var calls = [];
var scoreRows = [];

function sql(strings, ...values) {
  var text = strings.join('?');
  if (/count\(\*\)/.test(text)) return Promise.resolve([{ n: 0 }]);
  if (/UPDATE sessions/.test(text)) return Promise.resolve([{ elapsed: 100 }]);
  if (/DELETE FROM sessions/.test(text)) {
    calls.push('delete');
    assert.ok(/created_at < \?/.test(text), 'cutoff is a bound parameter');
    var cutoff = Date.parse(values[0]);
    assert.ok(Math.abs(Date.now() - DAY_MS - cutoff) < 5_000, 'cutoff is 24 h ago');
    var keep = values[1];
    sessionRows = sessionRows.filter(function(row) {
      return row.token === keep || row.timestamp >= cutoff;
    });
    return Promise.resolve([]);
  }
  if (/INSERT INTO scores/.test(text)) {
    calls.push('insert');
    scoreRows.push({ id: 42, name: values[0], score: values[1] });
    return Promise.resolve([{ id: 42 }]);
  }
  return Promise.resolve(scoreRows.slice());
}
util.db = function() { return sql; };
var handler = require('../../api/scores.js');

var res = {
  code: 0, body: null,
  setHeader: function() {},
  status: function(c) { this.code = c; return this; },
  json: function(b) { this.body = b; return this; }
};

handler({ method: 'POST', headers: {}, body: { token: TOKEN, name: 'AAA', score: 5 } }, res)
  .then(function() {
    assert.strictEqual(res.code, 200);
    assert.strictEqual(res.body.you, 42);
    assert.deepStrictEqual(calls, ['delete', 'insert'], 'one DELETE, before the INSERT');
    var tokens = sessionRows.map(function(r) { return r.token; }).sort();
    assert.deepStrictEqual(tokens, ['half-day', 'now']);
    assert.deepStrictEqual(res.body.entries.map(function(e) { return e.id; }), [42]);
    console.log('session-prune: ok');
  })
  .catch(function(e) { console.error(e); process.exit(1); });
