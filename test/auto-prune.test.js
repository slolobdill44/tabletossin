// Run with: node test/auto-prune.test.js
// Drives the POST handler with a mocked sql client (no database, no real
// submits) and checks the 24 h sessions DELETE runs after the score INSERT,
// that a failing prune can't break the response, and that the deleted count
// stays out of the response.
var assert = require('node:assert');
var util = require('../api/_util');

var DAY_MS = 86_400_000;
var TOKEN = '11111111-2222-3333-4444-555555555555';
var calls = [];
var deleteValues = null;
var failPrune = false;

function sql(strings, ...values) {
  var text = strings.join('?');
  if (/count\(\*\)/.test(text)) return Promise.resolve([{ n: 0 }]);
  if (/UPDATE sessions/.test(text)) return Promise.resolve([{ elapsed: 100 }]);
  if (/INSERT INTO scores/.test(text)) {
    calls.push('insert');
    return Promise.resolve([{ id: 42 }]);
  }
  if (/DELETE FROM sessions/.test(text)) {
    calls.push('delete');
    deleteValues = values;
    assert.ok(/created_at < \?/.test(text), 'DELETE filters on created_at');
    if (failPrune) return Promise.reject(new Error('boom'));
    return Promise.resolve([{ token: 'a' }, { token: 'b' }, { token: 'c' }]);
  }
  return Promise.resolve([{ id: 42, name: 'AAA', score: 5 }]);
}
util.db = function() { return sql; };
var handler = require('../api/scores.js');

function post() {
  var res = {
    code: 0, body: null, headers: {},
    setHeader: function(k, v) { this.headers[k] = v; },
    status: function(c) { this.code = c; return this; },
    json: function(b) { this.body = b; return this; }
  };
  return handler({ method: 'POST', headers: {}, body: { token: TOKEN, name: 'AAA', score: 5 } }, res)
    .then(function() { return res; });
}

var logged = [];
var origLog = console.log;
var origError = console.error;
console.log = function(m) { logged.push(String(m)); };
console.error = function() {};

post()
  .then(function(res) {
    assert.strictEqual(res.code, 200);
    assert.deepStrictEqual(Object.keys(res.body).sort(), ['entries', 'you']);
    assert.strictEqual(res.body.you, 42);
    assert.deepStrictEqual(calls, ['insert', 'delete'], 'DELETE runs after the INSERT');
    assert.ok(Math.abs(Date.now() - DAY_MS - Date.parse(deleteValues[0])) < 5_000, 'cutoff is 24 h ago');
    assert.ok(logged.some(function(m) { return /deleted 3 row/.test(m); }), 'count logged server-side');
    assert.ok(!/deleted/.test(JSON.stringify(res.body) + JSON.stringify(res.headers)), 'count not in response');
    failPrune = true;
    return post();
  })
  .then(function(res) {
    assert.strictEqual(res.code, 200, 'prune failure does not break the insert response');
    assert.strictEqual(res.body.you, 42);
    console.log = origLog;
    console.error = origError;
    console.log('auto-prune: ok');
  })
  .catch(function(e) {
    console.log = origLog;
    console.error = origError;
    console.error(e);
    process.exit(1);
  });
