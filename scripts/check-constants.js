// Verifies lib/constants.js, lib/hamhuckin.js and api/scores.js agree.
// Run: node scripts/check-constants.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const { SHOTS_PER_LEVEL, BONUS_DELAY_MS, LEVEL_COUNT } = require('../lib/constants');
const errors = [];

const client = read('lib/hamhuckin.js');
const server = read('api/scores.js');

// levels[] length: count the `throwableKey:` entries inside the array literal.
const levelData = read('src/levelData.js');
const levelsBlock = (levelData.match(/export const LEVELS = \[([\s\S]*?)\n\];/) || [])[1] || '';
const levelsLen = (levelsBlock.match(/throwableKey:/g) || []).length;
if (levelsLen !== LEVEL_COUNT) {
  errors.push('LEVEL_COUNT is ' + LEVEL_COUNT + ' but levels[] has ' + levelsLen);
}

// The client must read the shared values, not redeclare literals.
['SHOTS_PER_LEVEL', 'BONUS_DELAY_MS'].forEach((name) => {
  if (new RegExp('var ' + name + '\\s*=\\s*[\\d.]').test(client)) {
    errors.push('lib/hamhuckin.js hard-codes ' + name);
  }
  if (!client.includes('HAMHUCKIN_CONSTANTS.' + name)) {
    errors.push('lib/hamhuckin.js does not use HAMHUCKIN_CONSTANTS.' + name);
  }
});

// The server must import the shared module and not redeclare its values.
if (!/require\('\.\.\/lib\/constants'\)/.test(server)) {
  errors.push('api/scores.js does not require ../lib/constants');
}
['SHOTS_PER_LEVEL', 'BONUS_DELAY_MS', 'LEVEL_COUNT'].forEach((name) => {
  if (new RegExp('(const|let|var) ' + name + '\\s*=').test(server)) {
    errors.push('api/scores.js redeclares ' + name);
  }
});

if (!read('index.html').match(/lib\/constants\.js[\s\S]*lib\/hamhuckin\.js/)) {
  errors.push('index.html must load lib/constants.js before lib/hamhuckin.js');
}

if (errors.length) {
  console.error('constants out of sync:\n  ' + errors.join('\n  '));
  process.exit(1);
}
console.log('constants in sync');
