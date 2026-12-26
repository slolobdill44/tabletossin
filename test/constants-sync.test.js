// Run with: node test/constants-sync.test.js
// Fails if gameplay constants shared by the client (lib/hamhuckin.js), the
// server (api/scores.js) and lib/constants.js diverge. Values are read from the
// real sources, never re-hardcoded here.
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var read = function(p) { return fs.readFileSync(path.join(root, p), 'utf8'); };
var shared = require('../lib/constants');
var client = read('lib/hamhuckin.js');
var server = read('api/scores.js');
var docs = read('docs/constants.md');

// Value of `var NAME = <expr>;` in the client: a numeric literal, or a
// HAMHUCKIN_CONSTANTS.<key> reference resolved against lib/constants.js.
function clientValue(name) {
  var m = new RegExp('^\\s*var ' + name + '\\s*=\\s*([^;]+);', 'm').exec(client);
  assert.ok(m, 'lib/hamhuckin.js does not declare ' + name);
  var expr = m[1].trim();
  var ref = /^HAMHUCKIN_CONSTANTS\.(\w+)$/.exec(expr);
  if (ref) {
    assert.ok(ref[1] in shared, 'lib/constants.js has no ' + ref[1]);
    return shared[ref[1]];
  }
  assert.ok(/^[\d.]+$/.test(expr), name + ' is not a numeric literal: ' + expr);
  return Number(expr);
}

// Value documented for NAME in the docs/constants.md table.
function docValue(name) {
  var m = new RegExp('^\\| `' + name + '` \\| `([\\d.]+)`', 'm').exec(docs);
  assert.ok(m, 'docs/constants.md has no row for ' + name);
  return Number(m[1]);
}

// Constants the server shares with the client (via lib/constants.js).
var req = /const \{([^}]*)\} = require\('\.\.\/lib\/constants'\)/.exec(server);
assert.ok(req, 'api/scores.js does not require ../lib/constants');
var serverImports = req[1].split(',').map(function(s) { return s.trim(); });

['SHOTS_PER_LEVEL', 'BONUS_DELAY_MS'].forEach(function(name) {
  assert.strictEqual(typeof shared[name], 'number', name + ' missing from lib/constants.js');
  assert.strictEqual(clientValue(name), shared[name], name + ': client differs from lib/constants.js');
  assert.ok(serverImports.indexOf(name) !== -1, 'api/scores.js does not import ' + name);
  assert.ok(!new RegExp('(const|let|var) ' + name + '\\s*=').test(server),
    'api/scores.js redeclares ' + name);
});

// Client-only constants: pinned to the documented values.
['GAME_SPEED', 'BONUS_THRESHOLD', 'POWER_METER_DRAIN_MS'].forEach(function(name) {
  assert.strictEqual(clientValue(name), docValue(name), name + ': client differs from docs/constants.md');
});

// Documented values of the shared constants must match too.
['SHOTS_PER_LEVEL', 'BONUS_DELAY_MS', 'LEVEL_COUNT'].forEach(function(name) {
  assert.strictEqual(docValue(name), shared[name], name + ': docs differ from lib/constants.js');
});

console.log('constants-sync: ok');
