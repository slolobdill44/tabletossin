// Run with: node --test test/power-meter-contrast.test.js
// The canvas-drawn power meter legend and fills meet WCAG AA (>= 4.5:1).
// Colors are read from lib/hamhuckin.js, not copied.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function readColor(name) {
  var m = new RegExp('var ' + name + " = '(#[0-9A-Fa-f]{6})'").exec(js);
  assert.ok(m, name + ' is defined in lib/hamhuckin.js');
  return m[1];
}

function channel(v) {
  v /= 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function luminance(hex) {
  var n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

// No shared contrastRatio helper exists in the repo yet, so it lives here.
function contrastRatio(a, b) {
  var la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test('legend text meets AA against its background', function() {
  var fg = readColor('POWER_LEGEND_COLOR');
  var bg = readColor('POWER_LEGEND_BG');
  assert.strictEqual(fg.toUpperCase(), '#FFFFFF');
  assert.strictEqual(bg.toUpperCase(), '#333333');
  assert.ok(contrastRatio(fg, bg) >= 4.5);
});

test('meter fills meet AA against the meter background', function() {
  var bg = readColor('POWER_METER_BG');
  assert.strictEqual(bg.toUpperCase(), '#222222');
  [['POWER_METER_GREEN', '#00C800'], ['POWER_METER_YELLOW', '#FFC800'], ['POWER_METER_RED', '#FF3C3C']].forEach(function(f) {
    var c = readColor(f[0]);
    assert.strictEqual(c.toUpperCase(), f[1]);
    assert.ok(contrastRatio(c, bg) >= 4.5, f[0] + ' contrast');
  });
});
