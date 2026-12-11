// Run with: node test/api/expire-sessions.test.js
// Seeds three session rows (two older than 24 h, one recent), drives the POST
// handler with a mocked sql client (no database, no network), and checks that
// only the recent row and the just-used submission row remain.
var assert = require('node:assert');
var util = require('../../api/_util');

var DAY_MS = 86_400_000;
var TOKEN = '11111111-2222-3333-4444-555555555555';
var now = Date.now();
var sessionRows = [
  { token: 'old-1', timestamp: now - DAY_MS - 1_000 },
  { token: 'old-2', timestamp: now - 3 * DAY_MS },
  { token: 'recent', timestamp: now - 60_000 }
];

function sql(strings, ...values) {
  var text = strings.join('?');
  if (/count\(\*\)/.test(text)) return Promise.resolve([{ n: 0 }]);
  if (/UPDATE sessions/.test(text)) {
    sessionRows.push({ token: TOKEN, timestamp: now - 100_000 });
    return Promise.resolve([{ elapsed: 100 }]);
  }
  if (/DELETE FROM sessions/.test(text)) {
    // values: [cutoff ISO string, keepToken]; the handler picks the cutoff,
    // the mock only applies it. It must be 24 h before now.
    var cutoff = Date.parse(values[0]);
    assert.ok(Math.abs(Date.now() - DAY_MS - cutoff) < 5_000, 'cutoff is 24 h ago');
    var keep = values[1];
    sessionRows = sessionRows.filter(function(row) {
      return row.token === keep || row.timestamp >= cutoff;
    });
    return Promise.resolve([]);
  }
  if (/INSERT INTO scores/.test(text)) return Promise.resolve([{ id: 42 }]);
  return Promise.resolve([{ id: 42, name: 'AAA', score: 5 }]);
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
    assert.ok(Array.isArray(res.body.entries));
    var tokens = sessionRows.map(function(r) { return r.token; }).sort();
    assert.deepStrictEqual(tokens, ['recent', TOKEN].sort());
    console.log('expire-sessions: ok');
  })
  .catch(function(e) { console.error(e); process.exit(1); });
