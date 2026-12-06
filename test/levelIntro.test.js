// Run with: node --test
// Runs the game's real showLevelIntro(), renderHudHighScore() and
// updateTotalHighScore() (extracted from lib/hamhuckin.js) against a minimal
// stubbed DOM, then checks the text the level-intro and HUD elements receive.
//
// Formatting applied by the real code (asserted exactly below):
//   .level-intro-last-score  -> 'Level score: ' + lastLevelScore
//   .level-intro-score       -> the scoreLine argument ('Total Score: ' + totalScore);
//                               the real class is .level-intro-score, not
//                               .level-intro-total-score
//   .hud-high-score-value    -> the bare number, filled by renderHudHighScore()
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function extract(name) {
  var m = new RegExp('  function ' + name + '\\([^)]*\\) \\{\\n[\\s\\S]*?\\n  \\}\\n').exec(js);
  assert.ok(m, name + ' not found');
  return m[0];
}

function el() {
  return {
    innerText: '', textContent: '', src: '', alt: '', offsetWidth: 0,
    style: {},
    classList: { add: function() {}, remove: function() {} }
  };
}

function run(opts) {
  var dom = {
    title: el(), label: el(), img: el(), lastScore: el(), score: el(),
    overlay: el(), hudHigh: el()
  };
  var document = {
    querySelectorAll: function(sel) {
      return sel === '.hud-high-score-value' ? [dom.hudHigh] : [];
    }
  };
  var window = { localStorage: { setItem: function() {}, getItem: function() { return null; } } };
  var timers = [];
  var body = [
    'var levelIntroElement = dom.overlay, levelIntroTitle = dom.title, levelIntroLabel = dom.label,',
    '    levelIntroImg = dom.img, levelIntroLastScore = dom.lastScore, levelIntroScore = dom.score;',
    'var runEpoch = 0, TOTAL_HIGH_SCORE_KEY = "k";',
    'var totalScore = opts.totalScore, totalHighScore = opts.highScore;',
    extract('saveTotalHighScore'),
    extract('renderHudHighScore'),
    extract('updateTotalHighScore'),
    extract('showLevelIntro'),
    'showLevelIntro(1, "Total Score: " + totalScore, null, opts.lastLevelScore);',
    'if (opts.highScoreViaUpdate) updateTotalHighScore(); else renderHudHighScore();'
  ].join('\n');
  var fn = new Function('dom', 'document', 'window', 'levels', 'AudioManager', 'setTimeout', 'opts', body);
  fn(dom, document, window,
    [{ name: 'Level 1', label: 'Hamburger', img: 'a.png' }, { name: 'Level 2', label: 'Fish', img: 'b.png' }],
    { quiet: function() {}, play: function() {} },
    function(f) { timers.push(f); }, opts);
  return dom;
}

test('level intro shows last level score and running total', function() {
  var dom = run({ lastLevelScore: 1200, totalScore: 3400, highScore: 5000 });
  assert.strictEqual(dom.lastScore.innerText, 'Level score: 1200');
  assert.strictEqual(dom.score.innerText, 'Total Score: 3400');
  assert.strictEqual(dom.title.innerText, 'Level 2');
});

test('HUD high score value shows the stored high score', function() {
  var dom = run({ lastLevelScore: 1200, totalScore: 3400, highScore: 5000 });
  assert.strictEqual(String(dom.hudHigh.textContent), '5000');
});

test('updateTotalHighScore pushes a new best into the HUD', function() {
  var dom = run({ lastLevelScore: 1200, totalScore: 5000, highScore: 3400, highScoreViaUpdate: true });
  assert.strictEqual(String(dom.hudHigh.textContent), '5000');
});

test('index.html has the level-intro and HUD elements the test relies on', function() {
  assert.ok(/class="level-intro-last-score"/.test(html));
  assert.ok(/class="level-intro-score"/.test(html));
  assert.ok(/class="hud-high-score-value"/.test(html));
});
