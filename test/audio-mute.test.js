// Run with: node --test
// Parses lib/hamhuckin.js and index.html as text and checks the mute wiring.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('mute state persists under tableTossinMute', function() {
  assert.ok(/MUTE_KEY = 'tableTossinMute'/.test(js));
  assert.ok(/localStorage\.getItem\(MUTE_KEY\)/.test(js));
  assert.ok(/localStorage\.setItem\(MUTE_KEY, muted \? 'false' : 'true'\)/.test(js));
});

test('mute button toggles state and switches aria-label', function() {
  assert.ok(/class="mute-btn"[^>]*aria-label="Toggle sound"/.test(html));
  assert.ok(/setMuted\(!AudioManager\.isMuted\(\)\)/.test(js));
  assert.ok(!/m \? 'Unmute sound' : 'Mute sound'/.test(js));
  assert.ok(/muteBtn\.setAttribute\('aria-pressed'/.test(js));
  assert.ok(/renderMuteBtn\(\);\n/.test(js));
});

test('sounds are wired to launch, +1 pop and bonus end', function() {
  assert.ok(/sounds = \{[\s\S]*launch:[\s\S]*pop:[\s\S]*boom:/.test(js));
  assert.ok(/'\+1'[^\n]*\n\s*AudioManager\.play\('pop'\)/.test(js));
  assert.ok(/function startBonusEndSequence[\s\S]{0,120}AudioManager\.play\('boom'\)/.test(js));
});
