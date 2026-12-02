// Fails if any console.log/warn/error call is left in lib/*.js.
// Run: node scripts/check-no-console.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const pattern = /console\.\s*(log|warn|error)\s*\(/;

// Vendored third-party files: not ours to edit, so not scanned.
const skip = ['matter.js', 'decomp.min.js'];

const collect = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return collect(full);
  return entry.name.endsWith('.js') && !skip.includes(entry.name) ? [full] : [];
});

let hits = 0;
collect(path.join(root, 'lib')).forEach((file) => {
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (pattern.test(line)) {
      console.error(path.relative(root, file) + ':' + (i + 1));
      hits++;
    }
  });
});

if (hits) process.exit(1);
console.log('no console calls in lib/');
