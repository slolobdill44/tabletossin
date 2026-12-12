// Run with: node --test
// Runs the game's real showLevelIntro() (extracted from lib/hamhuckin.js)
// against a minimal jsdom DOM, then checks the text the level-intro score
// elements receive.
//
// The real signature is showLevelIntro(levelIdx, scoreLine, preReveal, lastLevelScore),
// so the previous level's score (120) and the running total (340) are passed as:
//   .level-intro-last-score  -> 'Level score: 120'  (from lastLevelScore)
//   .level-intro-score       -> 'Total Score: 340'  (the scoreLine argument)
// There is no .level-intro-total element; the total lives in .level-intro-score.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) { JSDOM = null; }

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function extract(name) {
  var m = new RegExp('  function ' + name + '\\([^)]*\\) \\{\\n[\\s\\S]*?\\n  \\}\\n').exec(js);
  assert.ok(m, name + ' not found');
  return m[0];
}

test('level intro shows the previous level score and the running total', { skip: !JSDOM && 'jsdom not installed' }, function() {
  var dom = new JSDOM(
    '<div id="level-intro">' +
      '<div class="level-intro-title"></div>' +
      '<div class="level-intro-label"></div>' +
      '<img class="level-intro-img" alt="">' +
      '<div class="level-intro-last-score"></div>' +
      '<div class="level-intro-score"></div>' +
    '</div>'
  );
  var doc = dom.window.document;
  var intro = doc.getElementById('level-intro');
  var timers = [];
  var body = [
    'var levelIntroElement = intro;',
    'var levelIntroTitle = intro.querySelector(".level-intro-title");',
    'var levelIntroLabel = intro.querySelector(".level-intro-label");',
    'var levelIntroImg = intro.querySelector(".level-intro-img");',
    'var levelIntroLastScore = intro.querySelector(".level-intro-last-score");',
    'var levelIntroScore = intro.querySelector(".level-intro-score");',
    'var runEpoch = 0;',
    extract('showLevelIntro'),
    'showLevelIntro(1, "Total Score: 340", null, 120);'
  ].join('\n');
  var fn = new Function('intro', 'levels', 'AudioManager', 'setTimeout', body);
  fn(intro,
    [{ name: 'Level 1', label: 'Hamburger', img: 'a.png' }, { name: 'Level 2', label: 'Fish', img: 'b.png' }],
    { quiet: function() {}, play: function() {} },
    function(f) { timers.push(f); });

  // jsdom has no innerText layer, so the game's innerText writes read back as-is.
  assert.strictEqual(intro.querySelector('.level-intro-last-score').innerText, 'Level score: 120');
  assert.strictEqual(intro.querySelector('.level-intro-score').innerText, 'Total Score: 340');
  assert.ok(intro.classList.contains('active'));
  dom.window.close();
});
