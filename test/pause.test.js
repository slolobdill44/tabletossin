// Run with: node --test test/pause.test.js
// Text-level checks (no browser in this repo) for the pause button, the
// #pause-overlay markup, its CSS, and the gamePaused wiring in hamhuckin.js.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
var css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
var js = fs.readFileSync(path.join(root, 'lib', 'hamhuckin.js'), 'utf8');

var hud = html.match(/<div id="hud">[\s\S]*?<\/div>/);
var btnTag = html.match(/<button\b[^>]*\bhud-pause-btn[^>]*>/);
var overlayTag = html.match(/<div id="pause-overlay"[^>]*>/);

test('pause button lives in #hud with role, aria-label and type', function() {
  assert.ok(hud && /hud-pause-btn/.test(hud[0]));
  assert.ok(btnTag);
  // role="button" is redundant on <button> (html-validate no-redundant-role),
  // so the runtime sets it, like #mute-btn.
  assert.ok(!/role="button"/.test(btnTag[0]));
  assert.ok(/pauseBtn\.setAttribute\('role', 'button'\)/.test(js));
  assert.ok(/aria-label="Pause game"/.test(btnTag[0]));
  assert.ok(/type="button"/.test(btnTag[0]));
  assert.strictEqual((html.match(/hud-pause-btn/g) || []).length, 1);
});

test('#pause-overlay is a polite live region with the resume copy', function() {
  assert.ok(overlayTag);
  assert.ok(/aria-live="polite"/.test(overlayTag[0]));
  assert.ok(html.indexOf('Paused – tap or press any key to resume') !== -1);
});

test('overlay is hidden by default and shown via .active, above the canvas', function() {
  var base = css.match(/(?:^|\n)#pause-overlay\s*\{([^}]*)\}/);
  assert.ok(base && /display:\s*none/.test(base[1]));
  assert.ok(/#pause-overlay\.active\s*\{[^}]*display:\s*flex/.test(css));
  var z = parseInt(base[1].match(/z-index:\s*(\d+)/)[1], 10);
  assert.ok(z > 20);
});

test('pause button has a 44px target and a blue 3px focus ring', function() {
  var rule = css.match(/(?:^|\n)\.hud-pause-btn\s*\{([^}]*)\}/);
  assert.ok(rule);
  assert.ok(/min-width:\s*44px/.test(rule[1]) && /min-height:\s*44px/.test(rule[1]));
  var focus = css.match(/#canvas-wrapper #hud \.hud-pause-btn:focus-visible[^{]*\{([^}]*)\}/);
  assert.ok(focus && /outline:\s*3px solid #1a6fd1/.test(focus[1]));
});

test('gamePaused is toggled by P and the button; pause stops the Runner', function() {
  assert.ok(/var gamePaused = false/.test(js));
  assert.ok(/querySelector\('#hud \.hud-pause-btn'\)/.test(js));
  assert.ok(/\/\^p\$\/i\.test\(e\.key/.test(js));
  var pause = js.match(/function pauseGame\(\) \{[\s\S]*?\n  \}/)[0];
  assert.ok(/gamePaused = true/.test(pause));
  assert.ok(/Runner\.stop\(runner\)/.test(pause));
  var resume = js.match(/function resumeGame\(\) \{[\s\S]*?\n  \}/)[0];
  assert.ok(/gamePaused = false/.test(resume));
  assert.ok(/shiftTimers\(/.test(resume));
  assert.ok(/restartLoops\(\)/.test(resume));
  assert.ok(!/World\.clear|spawnHammo|startLevel|shotCount\s*=/.test(pause + resume));
});

test('pause is ignored in game over, level intro and overlay-continue screens', function() {
  var can = js.match(/function canPause\(\) \{[\s\S]*?\n  \}/)[0];
  ['gameOver', 'pickingNew', 'awaitingBonusEndContinue', 'awaitingRoundEndContinue', 'levelIntroElement'].forEach(function(n) {
    assert.ok(can.indexOf(n) !== -1, n);
  });
});

test('aria-label flips between Pause game and Resume game', function() {
  assert.ok(/gamePaused \? 'Resume game' : 'Pause game'/.test(js));
});

test('game loops and input respect gamePaused', function() {
  assert.ok(/fallingHammo !== null \|\| gamePaused/.test(js));
  var renders = js.match(/Events\.on\(render, 'afterRender', function\(\) \{\n[^\n]*/g);
  assert.ok(renders.length >= 6);
  var guarded = js.split("Events.on(render, 'afterRender'").slice(1).filter(function(b) {
    return /gamePaused/.test(b.slice(0, 200));
  });
  assert.strictEqual(guarded.length, renders.length);
  assert.ok(/Events\.on\(engine, "afterUpdate", function\(\) \{\n\s*if \(gamePaused\) return;/.test(js));
  assert.ok(/gamePaused \|\| gameOver \|\| pickingNew/.test(js));  // Space can't wind
  assert.ok(/if \(gamePaused\) return;\n\s*if \(!pullHeld\) AudioManager\.windUp/.test(js));  // touch
});

test('any key / overlay tap resumes, with the usual key guards', function() {
  var h = js.match(/Capture phase[\s\S]*?\}, true\);/)[0];
  assert.ok(/e\.repeat \|\| e\.metaKey \|\| e\.ctrlKey \|\| e\.altKey/.test(h));
  assert.ok(/tagName === 'INPUT'/.test(h));
  assert.ok(/stopImmediatePropagation/.test(h));
  assert.ok(/pauseOverlay\.addEventListener\('click'/.test(js));
  assert.ok(/pauseOverlay\.addEventListener\('touchend'/.test(js));
});

test('touch devices get a "Tap" overlay copy', function() {
  assert.ok(/pause-overlay-text'\)\.textContent = 'Paused – tap to resume'/.test(html));
});

test('CHEAT_MODE stays off', function() {
  assert.ok(/CHEAT_MODE\s*=\s*false/.test(js));
});
