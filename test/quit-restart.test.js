// Run with: node --test
// Text-level checks of the R / Q shortcuts and the touch-only quit button.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

function body(name) {
  var start = js.indexOf('function ' + name + '(');
  assert.ok(start > -1, name + ' exists');
  var end = js.indexOf('\n  }\n', start);
  return js.slice(start, end);
}

test('R restarts and Q quits, case-insensitively, with the usual guards', function() {
  var i = js.indexOf("var key = (e.key || '').toLowerCase();");
  assert.ok(i > -1);
  var block = js.slice(i - 300, i + 400);
  assert.ok(/e\.repeat \|\| e\.metaKey \|\| e\.ctrlKey \|\| e\.altKey/.test(block));
  assert.ok(/tagName === 'INPUT'/.test(block));
  assert.ok(/restartFromGameComplete\(\)/.test(block));
  assert.ok(/returnToMainMenu\(\)/.test(block));
});

test('restart and quit never touch the saved high scores', function() {
  ['restartFromGameComplete', 'returnToMainMenu', 'abandonRun'].forEach(function(fn) {
    var b = body(fn);
    assert.ok(!/sessionHighScore\s*=/.test(b), fn + ' leaves sessionHighScore');
    assert.ok(!/bestScores/.test(b), fn + ' leaves bestScores');
  });
  assert.ok(/totalScore = 0;[\s\S]*currentLevel = 0;[\s\S]*runScores = \{\};/.test(body('restartFromGameComplete')));
  assert.ok(/abandonRun\(\);/.test(body('returnToMainMenu')));
});

test('abandonRun clears pending state', function() {
  var b = body('abandonRun');
  assert.ok(/Runner\.stop\(runner\);\s*Runner\.run\(runner, engine\)/.test(b), 'no stacked loops');
  assert.ok(b.indexOf('AudioManager.quiet(') > -1, 'ambience off');
  ['runEpoch++', 'awaitingBonusEndContinue = false', 'awaitingRoundEndContinue = false',
   "remove('frozen')", 'bonusPeakOnScreen = null', 'applyZoom(1)', 'pickingNew = true']
    .forEach(function(s) { assert.ok(b.indexOf(s) > -1, s); });
});

test('quit button is only created under (pointer: coarse)', function() {
  var i = js.indexOf("quitBtn = document.createElement('button')");
  assert.ok(i > -1);
  assert.ok(/if \(window\.matchMedia\('\(pointer: coarse\)'\)\.matches\) \{\s*var quitBtn/.test(js));
  assert.equal(js.split('quit-to-title-btn').length - 1, 1);
  assert.ok(/aria-label', 'Quit to title'/.test(js));
  assert.ok(/click', function\(\) \{[\s\S]{0,120}returnToMainMenu\(\)/.test(js.slice(i)));
});

test('quit button has a 44px tap target', function() {
  assert.ok(/\.quit-to-title-btn \{[^}]*min-width: 44px;[^}]*min-height: 44px;/.test(css));
});
