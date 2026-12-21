// Validates the static level/throwable data in src/levelData.js. The module is
// ESM, so it is loaded with a dynamic import() from this CommonJS test.
var assert = require('assert');
var path = require('path');
var url = require('url');

var file = path.join(__dirname, '..', 'src', 'levelData.js');

import(url.pathToFileURL(file).href).then(function(mod) {
  var LEVELS = mod.LEVELS;
  var THROWABLES = mod.THROWABLES;

  assert.ok(Array.isArray(LEVELS), 'LEVELS is an array');
  assert.strictEqual(typeof THROWABLES, 'object');
  assert.strictEqual(LEVELS.length, Object.keys(THROWABLES).length);

  LEVELS.forEach(function(level) {
    assert.ok(level.throwableKey in THROWABLES,
      'throwableKey ' + level.throwableKey + ' exists in THROWABLES');
  });

  Object.keys(THROWABLES).forEach(function(key) {
    assert.strictEqual(typeof THROWABLES[key].sprite, 'string', key + ' sprite');
    assert.strictEqual(typeof THROWABLES[key].friction, 'number', key + ' friction');
  });

  console.log('level-data tests passed');
}).catch(function(err) {
  console.error(err);
  process.exit(1);
});
