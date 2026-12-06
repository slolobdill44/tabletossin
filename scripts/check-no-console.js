// Fails if the project's own JS under lib/ calls console.log/warn/error.
// Run: node scripts/check-no-console.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
// Vendored third-party code; not ours to edit.
const skip = ['matter.js', 'decomp.min.js'];
const pattern = /console\.\s*(log|warn|error)\s*\(/;
const hits = [];

function walk(dir) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    if (!entry.name.endsWith('.js') || skip.includes(entry.name)) return;
    fs.readFileSync(full, 'utf8').split('\n').forEach((line, i) => {
      if (pattern.test(line)) hits.push(path.relative(root, full) + ':' + (i + 1));
    });
  });
}

walk(path.join(root, 'lib'));

if (hits.length) {
  hits.forEach((h) => console.error('console call found at ' + h));
  process.exit(1);
}
console.log('no console calls in lib/');
