'use strict';

const { execFileSync } = require('node:child_process');
const path = require('node:path');

const tests = [
  'bg-engine.cjs',
  'parity.cjs',
  'manifest-mv3.cjs',
  'popup-limits.cjs',
  'e2e-clickable.cjs',
  'ui-layout-audit.cjs'
];

for (const name of tests) {
  const full = path.join(__dirname, name);
  execFileSync(process.execPath, [full], { stdio: 'inherit' });
}

console.log(`PASS: ${tests.length}/${tests.length} Study City extension suites passed.`);
