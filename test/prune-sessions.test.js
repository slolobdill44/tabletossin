// Run with: node test/prune-sessions.test.js
// Drives the POST handler with a mocked sql client (no database, no real
// submits). The mock emulates the 24 h session DELETE on an in-memory array.
var assert = require('node:assert');
var util = require('../api/_util');

var DAY_MS = 86_400_000;
var TOKEN = '11111111-2222-3333-4444-555555555555';
var sessionRows = [
  { token: 'old', timestamp: Date.now() - 90_000_000 },
  { token: 'fresh', timestamp: Date.now() - 1_000 }
];

function sql(strings) {
  var text = strings.join('?');
  if (/DELETE FROM sessions/.test(text)) {
    sessionRows = sessionRows.filter(function(row) {
      return Date.now() - row.timestamp < DAY_MS;
    });
    return Promise.resolve([]);
  }
  if (/count\(\*\)/.test(text)) return Promise.resolve([{ n: 0 }]);
  if (/UPDATE sessions/.test(text)) return Promise.resolve([{ elapsed: 100 }]);
  if (/INSERT INTO scores/.test(text)) return Promise.resolve([{ id: 42 }]);
  return Promise.resolve([{ id: 42, name: 'AAA', score: 5 }]);
}
util.db = function() { return sql; };
var handler = require('../api/scores.js');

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
    assert.ok(!sessionRows.some(function(r) { return r.token === 'old'; }), 'old row pruned');
    assert.ok(sessionRows.some(function(r) { return r.token === 'fresh'; }), 'fresh row kept');
    console.log('prune-sessions: ok');
  })
  .catch(function(e) { console.error(e); process.exit(1); });
