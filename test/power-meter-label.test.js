// Run with: node --test
// Parses index.html as text and checks the power-meter label copy and ARIA attributes.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var match = html.match(/<div class="[^"]*\bpower-meter-label\b[^"]*"[^>]*>([^<]*)<\/div>/);

test('power-meter label exists with accurate green-to-red copy', function() {
  assert.ok(match, 'expected .power-meter-label element in index.html');
  assert.strictEqual(match[1].trim(), 'Power: low → high (green → red)');
});

test('power-meter label exposes matching aria-label and polite aria-live', function() {
  assert.ok(match, 'expected .power-meter-label element in index.html');
  var openTag = match[0].slice(0, match[0].indexOf('>') + 1);
  assert.ok(/aria-live="polite"/.test(openTag), openTag);
  assert.ok(/aria-label="Power: low → high \(green → red\)"/.test(openTag), openTag);
});
