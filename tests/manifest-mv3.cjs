'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.action?.default_popup, 'popup.html');
assert.equal(manifest.background?.service_worker, 'src/background.js');

// Check every referenced file in manifest.json exists and PNG headers are valid.
const iconPaths = [
  ...Object.values(manifest.icons || {}),
  ...Object.values(manifest.action?.default_icon || {})
];
assert(iconPaths.length >= 4, 'Extension provides all standard PNG icon sizes');
for (const rel of iconPaths) {
  const buf = fs.readFileSync(path.join(root, rel));
  assert(buf.length > 100, `Non-empty icon: ${rel}`);
  assert.deepEqual([...buf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], `Valid PNG signature: ${rel}`);
}

const referenced = [
  manifest.action?.default_popup,
  manifest.background?.service_worker,
  ...(manifest.content_scripts || []).flatMap(cs => cs.js || []),
  'city.html'
];
for (const rel of referenced) {
  assert(fs.existsSync(path.join(root, rel)), `Referenced MV3 file exists: ${rel}`);
}

// Strict MV3 CSP check: zero inline <script> blocks and zero inline on*= event attributes across HTML pages.
for (const page of ['popup.html', 'city.html', 'index.html']) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert(scriptTags.length > 0, `${page} includes external scripts`);
  for (const [, attrs, inner] of scriptTags) {
    assert(/\bsrc\s*=\s*["'][^"']+["']/i.test(attrs), `${page} <script> must have external src`);
    assert.equal(inner.trim(), '', `${page} must not contain inline script code`);
  }
  assert.equal(/\son[a-z]+\s*=/i.test(html), false, `${page} must not contain inline on* event handlers`);
}

// Verify Figma templates injected via innerHTML contain zero inline scripts or on* handlers.
const templates = fs.readFileSync(path.join(root, 'src/ext/design-templates.js'), 'utf8');
assert.equal(/<script\b/i.test(templates), false, 'design-templates.js must not contain <script> tags');
assert.equal(/\son[a-z]+\s*=/i.test(templates), false, 'design-templates.js must not contain inline on* handlers');

console.log('PASS: manifest-mv3.cjs verified Manifest V3 structure, valid PNG icons, and zero inline scripts/handlers.');
