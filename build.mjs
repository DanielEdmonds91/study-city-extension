import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = import.meta.dirname;
const distPages = path.join(root, 'dist', 'pages');
const distExt = path.join(root, 'dist', 'extension');

fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
fs.mkdirSync(distPages, { recursive: true });
fs.mkdirSync(distExt, { recursive: true });

function copyDir(src, dest, exclude = new Set()) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (exclude.has(entry.name)) continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to, exclude);
    else fs.copyFileSync(from, to);
  }
}

function copyFile(rel, targetRoot) {
  const from = path.join(root, rel);
  const to = path.join(targetRoot, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

// 1. Build GitHub Pages Web Testbed (dist/pages)
for (const file of ['index.html', 'popup.html', 'city.html', 'manifest.json']) {
  copyFile(file, distPages);
}
for (const dir of ['assets', 'icons', 'src']) {
  copyDir(path.join(root, dir), path.join(distPages, dir));
}

// 2. Build clean MV3 Chrome Extension package (dist/extension)
for (const file of ['manifest.json', 'popup.html', 'city.html']) {
  copyFile(file, distExt);
}
for (const dir of ['assets', 'icons']) {
  copyDir(path.join(root, dir), path.join(distExt, dir));
}
copyDir(path.join(root, 'src'), path.join(distExt, 'src'), new Set(['testbed.css', 'testbed.js']));

// 3. Verify every path referenced in manifest.json exists in dist/extension
const manifest = JSON.parse(fs.readFileSync(path.join(distExt, 'manifest.json'), 'utf8'));
assert.equal(manifest.manifest_version, 3, 'manifest_version must be 3');

const requiredFiles = [
  ...Object.values(manifest.icons || {}),
  ...Object.values(manifest.action?.default_icon || {}),
  manifest.action?.default_popup,
  manifest.background?.service_worker,
  ...(manifest.content_scripts || []).flatMap(cs => cs.js || []),
  'city.html',
  'src/bg-engine.js',
  'src/controller.js',
  'src/runtime.js',
  'src/popup-app.js',
  'src/popup-chrome.css',
  'src/city-tab-sync.js',
  'src/ext/design-templates.js',
  'src/ext/app-view.js'
].filter(Boolean);

for (const rel of requiredFiles) {
  const resolved = path.join(distExt, rel);
  assert(fs.existsSync(resolved), `Missing extension build file: ${rel}`);
}

console.log(`Built dist/pages and dist/extension (${requiredFiles.length} verified MV3 targets).`);
