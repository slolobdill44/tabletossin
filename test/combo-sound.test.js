// Run with: node --test
// Parses lib/hamhuckin.js as text and checks the combo sound wiring.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

test('playComboSound exists and goes through AudioManager.play', function() {
  assert.ok(/function playComboSound\(streak, broke\)/.test(js));
  assert.ok(/playCombo: function\(streak, broke\)[\s\S]{0,120}this\.play\(broke \? 'comboBreak' : 'comboChime'\)/.test(js));
  assert.ok(/comboChime: function[\s\S]*?tone\('sine'/.test(js));
  assert.ok(/comboBreak: function[\s\S]*?tone\('sine', 110, 55/.test(js));
});

test('play() respects mute and missing AudioContext', function() {
  assert.ok(/play: function\(name\) \{\s*if \(muted \|\| !sounds\[name\]\) return;\s*try \{ if \(unlock\(\)\)/.test(js));
});

test('combo sound fires on streak increase and on break of 2+', function() {
  assert.ok(/if \(streak > comboStreak\) playComboSound\(streak\);/.test(js));
  assert.ok(/else if \(streak < comboStreak\) playComboSound\(comboStreak, true\);/.test(js));
  assert.ok(/function playComboSound[\s\S]{0,80}streak < COMBO_MIN_STREAK\) return;/.test(js));
});

test('pulse restarts on every streak increase', function() {
  assert.ok(/if \(streak > comboStreak\) comboPulseStart = Date\.now\(\);/.test(js));
});
