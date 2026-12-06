// Run with: node --test test/tutorial.test.js
// Browser check of the first-time tutorial overlay: index.html is loaded from
// file:// (network blocked, so the leaderboard stays local) in a fresh
// context. playwright is not a dependency; it must already be installed,
// with Chromium (npx playwright install chromium).
var test = require('node:test');
var assert = require('node:assert');
var path = require('node:path');
var url = require('node:url');

var pageUrl = url.pathToFileURL(path.join(__dirname, '..', 'index.html')).href;

test('tutorial overlay appears on the first start only', async function() {
  var chromium = require('playwright').chromium;
  var browser = await chromium.launch();
  try {
    var context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await context.route(/^https?:/, function(route) { return route.abort(); });
    var page = await context.newPage();
    await page.goto(pageUrl);

    assert.strictEqual(await page.evaluate(function() {
      return localStorage.getItem('tableTossinTutorialSeen');
    }), null);
    var overlay = page.locator('#tutorial-overlay');
    assert.strictEqual(await overlay.isVisible(), false);

    // First start: the overlay covers the canvas and the level intro waits.
    await page.click('#start-game-btn');
    assert.strictEqual(await overlay.isVisible(), true);
    assert.strictEqual(await page.locator('#level-intro').isVisible(), false);
    assert.strictEqual(await overlay.evaluate(function(el) {
      return getComputedStyle(el).backgroundColor;
    }), 'rgba(0, 0, 0, 0.6)');
    assert.strictEqual(await page.locator('#tutorial-overlay .tutorial-panel').count(), 3);

    // A click dismisses it: flag saved, intro starts, element removed.
    await overlay.click();
    assert.strictEqual(await page.evaluate(function() {
      return localStorage.getItem('tableTossinTutorialSeen');
    }), 'true');
    await page.locator('#level-intro.active').waitFor();
    await page.waitForFunction(function() {
      return !document.getElementById('tutorial-overlay');
    }, null, { timeout: 2000 });

    // Second start (new page load, same storage): straight to the intro.
    await page.reload();
    assert.strictEqual(await page.locator('#tutorial-overlay').count(), 0);
    await page.click('#start-game-btn');
    await page.locator('#level-intro.active').waitFor();
    await context.close();
  } finally {
    await browser.close();
  }
});
