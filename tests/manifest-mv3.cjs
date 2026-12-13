'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.action?.default_popup, 'popup.html');
assert.equal(manifest.background?.service_worker, 'src/background.js');
assert(manifest.permissions.includes('storage'), 'Declares storage permission');
assert(manifest.permissions.includes('alarms'), 'Declares alarms permission');
assert(manifest.permissions.includes('tabs'), 'Declares tabs permission');
assert(manifest.permissions.includes('notifications'), 'Declares notifications permission');

// 1. Check referenced files and PNG signatures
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

// 2. Strict MV3 CSP & external asset isolation across HTML pages and extension sources
for (const page of ['popup.html', 'city.html', 'index.html']) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert(scriptTags.length > 0, `${page} includes external scripts`);
  for (const [, attrs, inner] of scriptTags) {
    assert(/\bsrc\s*=\s*["'][^"']+["']/i.test(attrs), `${page} <script> must have external src`);
    assert(!/\bsrc\s*=\s*["']https?:\/\//i.test(attrs), `${page} must not load remote scripts`);
    assert.equal(inner.trim(), '', `${page} must not contain inline script code`);
  }
  assert.equal(/\son[a-z]+\s*=/i.test(html), false, `${page} must not contain inline on* event handlers`);
  assert.equal(/(?:href|src)\s*=\s*["']https?:\/\//i.test(html.replace(/<a\b[^>]*>/gi, '')), false, `${page} must not embed remote assets`);
  assert.equal(/url\(\s*['"]?https?:\/\//i.test(html), false, `${page} CSS must not fetch remote URLs`);
}

function listFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

const extSourceFiles = [
  path.join(root, 'src/background.js'),
  path.join(root, 'src/bg-engine.js'),
  path.join(root, 'src/controller.js'),
  path.join(root, 'src/runtime.js'),
  path.join(root, 'src/content-banner.js'),
  path.join(root, 'src/popup-app.js'),
  path.join(root, 'src/popup-view.js'),
  path.join(root, 'src/popup-chrome.css'),
  path.join(root, 'src/city-tab-sync.js'),
  ...listFiles(path.join(root, 'src/ext')),
  ...listFiles(path.join(root, 'src/city'))
];

for (const file of extSourceFiles) {
  const rel = path.relative(root, file);
  const src = fs.readFileSync(file, 'utf8');
  assert.equal(/\beval\s*\(/.test(src), false, `${rel} must not use eval()`);
  assert.equal(/\bnew\s+Function\s*\(/.test(src), false, `${rel} must not use new Function()`);
  assert.equal(/\bfetch\s*\(\s*['"`]https?:\/\//i.test(src), false, `${rel} must not fetch external URLs`);
  assert.equal(/(?:src|href)\s*=\s*["']https?:\/\//i.test(src), false, `${rel} must not reference remote src/href`);
  assert.equal(/url\(\s*['"]?https?:\/\//i.test(src), false, `${rel} must not reference remote CSS url()`);
}

// Verify HTML templates inside popup-view.js contain zero inline scripts or on* handlers.
const viewTemplates = fs.readFileSync(path.join(root, 'src/popup-view.js'), 'utf8');
assert.equal(/<script\b/i.test(viewTemplates), false, 'popup-view.js must not contain <script> tags');
assert.equal(/\son[a-z]+\s*=/i.test(viewTemplates), false, 'popup-view.js must not contain inline on* handlers');

// 3. Service Worker safety & legal alarm intervals
const bgSrc = fs.readFileSync(path.join(root, 'src/background.js'), 'utf8');
assert.equal(/\b(?:window|document)\./.test(bgSrc), false, 'Service worker must not reference window/document DOM');
const periodMatch = bgSrc.match(/periodInMinutes:\s*([\d.]+)/);
assert(periodMatch && Number(periodMatch[1]) >= 0.5, 'Repeating Chrome alarm periodInMinutes must be >= 0.5 (MV3 minimum)');
assert(bgSrc.includes('study-city-deadline'), 'Service worker schedules exact deadline alarm');

// 4. All icon badges must be compact printable ASCII <= 4 chars
const ctx = { Date, URL, structuredClone };
ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(path.join(root, 'src/bg-engine.js'), 'utf8'), ctx);
const Engine = ctx.StudyCityBgEngine;
for (const sample of [
  { state: 'Onboarding' },
  { state: 'Study', studyLeft: 1500 },
  { state: 'Study', studyLeft: 42 },
  { state: 'City', cityFrom: 'Break', breakLeft: 300 },
  { state: 'Away', awayLeft: 60 },
  { state: 'Warning' },
  { state: 'Return' },
  { state: 'Paused' },
  { state: 'City', cityFrom: 'Extended' }
]) {
  const b = Engine.getBadge(sample);
  assert(/^[ -~]{0,4}$/.test(b.text), `Badge text "${b.text}" must be <= 4 printable ASCII chars`);
}

// 5. Verify production build output leaves testbed-only files out of dist/extension
execFileSync(process.execPath, [path.join(root, 'build.mjs')], { cwd: root });
const distExt = path.join(root, 'dist', 'extension');
assert.equal(fs.existsSync(path.join(distExt, 'index.html')), false, 'dist/extension excludes index.html');
assert.equal(fs.existsSync(path.join(distExt, 'src/testbed.js')), false, 'dist/extension excludes testbed.js');
assert.equal(fs.existsSync(path.join(distExt, 'src/testbed.css')), false, 'dist/extension excludes testbed.css');
assert.equal(fs.existsSync(path.join(distExt, 'assets/figma/4180-7503.svg')), true, 'dist/extension bundles Figma SVGs');
assert.equal(fs.existsSync(path.join(distExt, 'assets/reward/brick.svg')), true, 'dist/extension bundles reward SVGs');
fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });

console.log('PASS: manifest-mv3.cjs verified MV3 rules, zero remote assets/eval, SW globals/alarms, ASCII badges, and clean bundle.');
