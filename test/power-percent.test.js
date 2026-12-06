// Run with: node --test
// Checks the .hud-power-percent markup and runs the game's real
// setPowerPercent() (extracted from lib/hamhuckin.js) against a fake element.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

test('power readout is a labelled polite live region starting at 0%', function() {
  var tags = html.match(/<div class="hud-power-percent"[^>]*>[^<]*<\/div>/g) || [];
  assert.ok(tags.length >= 1);
  tags.forEach(function(tag) {
    assert.ok(/aria-live="polite"/.test(tag), tag);
    assert.ok(/aria-label="Power level, redder = stronger"/.test(tag), tag);
    assert.ok(/>0%</.test(tag), tag);
  });
});

test('pull progress 0.73 reads 73% and only writes on change', function() {
  var m = /var powerPercentText = '0%';\n([\s\S]*?\n  \})\n/.exec(js);
  assert.ok(m, 'setPowerPercent not found');
  var writes = 0, text = '0%';
  var powerPercentEl = {
    classList: { toggle: function() {} },
    set textContent(v) { writes++; text = v; },
    get textContent() { return text; }
  };
  var powerPercentText = '0%';
  var run = new Function('powerPercentEl', 'powerPercentText', m[1] + '\nreturn setPowerPercent;');
  var setPowerPercent = run(powerPercentEl, powerPercentText);
  var whackerPullProgress = 0.73;
  setPowerPercent(whackerPullProgress, true);
  assert.strictEqual(powerPercentEl.textContent, '73%');
  setPowerPercent(whackerPullProgress, true);
  assert.strictEqual(writes, 1);
  setPowerPercent(0, false);
  assert.strictEqual(powerPercentEl.textContent, '0%');
});
