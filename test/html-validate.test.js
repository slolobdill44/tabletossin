// Run with: node --test test/html-validate.test.js
// Validates the root index.html with html-validate and fails with every
// reported error. No .htmlvalidate.json or audit script exists in the repo, so
// this uses html-validate's stock "html-validate:recommended" ruleset, with no
// custom rules. html-validate is not a dependency; it must already be installed.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var htmlPath = path.join(__dirname, '..', 'index.html');

test('index.html has no html-validate errors', async function() {
  var HtmlValidate = require('html-validate').HtmlValidate;
  var html = fs.readFileSync(htmlPath, 'utf8');
  var validator = new HtmlValidate({ extends: ['html-validate:recommended'] });
  var report = await validator.validateString(html, 'index.html');

  var messages = [];
  report.results.forEach(function(result) {
    result.messages.forEach(function(m) {
      messages.push('  ' + m.ruleId + ' ' + m.line + ':' + m.column + ' ' + m.message);
    });
  });

  assert.strictEqual(
    messages.length,
    0,
    'index.html has ' + messages.length + ' html-validate error(s):\n' + messages.join('\n')
  );
});
