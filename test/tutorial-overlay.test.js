// Run with: node --test
// Drives index.html (opened straight from disk, no server) in headless
// Chromium via Playwright. Skips if the `playwright` package isn't installed
// (it isn't a repo dependency — e.g. `npm i -g playwright` + `npx playwright
// install chromium`, or point NODE_PATH at a local install).
var test = require('node:test');
var assert = require('node:assert');
var path = require('node:path');
var url = require('node:url');

var playwright = null;
try { playwright = require('playwright'); } catch (e) {}

var GAME_URL = url.pathToFileURL(path.join(__dirname, '..', 'index.html')).href;

test('tutorial overlay shows on the first start only', { skip: !playwright && 'playwright not installed' }, async function() {
  var browser = await playwright.chromium.launch();
  try {
    // Fresh context = fresh localStorage (no tableTossinTutorialSeen flag).
    var context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    // Keep the test offline: no web fonts, no leaderboard calls.
    await context.route(/^https?:\/\//, function(route) { route.abort(); });
    var page = await context.newPage();
    await page.goto(GAME_URL);

    var overlay = page.locator('#tutorial-overlay');
    var levelIntro = page.locator('#level-intro');
    assert.strictEqual(await page.evaluate(function() {
      return localStorage.getItem('tableTossinTutorialSeen');
    }), null);
    assert.strictEqual(await overlay.isVisible(), false);

    // First start: overlay appears and the level intro waits behind it.
    await page.click('#start-game-btn');
    await overlay.waitFor({ state: 'visible' });
    assert.strictEqual(await levelIntro.isVisible(), false);
    var bg = await overlay.evaluate(function(el) { return getComputedStyle(el).backgroundColor; });
    assert.strictEqual(bg, 'rgba(0, 0, 0, 0.6)');
    assert.strictEqual(await overlay.locator('.tutorial-panel').count(), 3);

    // Click dismisses it (fades out), sets the flag and starts the intro.
    await page.waitForTimeout(300);
    await overlay.click();
    await overlay.waitFor({ state: 'hidden' });
    await levelIntro.waitFor({ state: 'visible' });
    assert.strictEqual(await page.evaluate(function() {
      return localStorage.getItem('tableTossinTutorialSeen');
    }), 'true');

    // Second start (new page load, same storage): no overlay.
    await page.reload();
    await page.click('#start-game-btn');
    await levelIntro.waitFor({ state: 'visible' });
    assert.strictEqual(await overlay.isVisible(), false);
    await context.close();
  } finally {
    await browser.close();
  }
});
