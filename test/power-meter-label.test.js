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

test('power-meter label scales font size up for small phone viewports', function() {
  var css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
  var mobileMatch = css.match(/@media\s*\(max-width:\s*500px\)\s*\{\s*\.power-meter-label\s*\{([^}]*)\}/);
  assert.ok(mobileMatch, 'expected @media (max-width: 500px) rule for .power-meter-label');
  var sizeMatch = mobileMatch[1].match(/font-size:\s*(\d+)px/);
  assert.ok(sizeMatch && Number(sizeMatch[1]) >= 28, 'expected >= 28px canvas font-size on small phones');
});
