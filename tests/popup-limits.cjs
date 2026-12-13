'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const popupCss = fs.readFileSync(path.join(root, 'src/popup.css'), 'utf8');

// Verify popup geometry strictly stays under Chrome's 800x600 maximum.
const widthMatch = popupCss.match(/\.popup-shell[\s\S]*?width:\s*(\d+)px/);
const maxHMatch = popupCss.match(/\.popup-shell[\s\S]*?max-height:\s*(\d+)px/);
assert(widthMatch && Number(widthMatch[1]) <= 800, 'Popup width strictly <= 800px');
assert(maxHMatch && Number(maxHMatch[1]) <= 600, 'Popup max-height strictly <= 600px');
assert.equal(Number(widthMatch[1]), 380);
assert.equal(Number(maxHMatch[1]), 560);

// Verify dual-mode runtime bridge works in web testbed mode (localStorage + custom events).
const storage = new Map();
const events = [];
const ctx = {
  location: { origin: 'https://example.test' },
  parent: null,
  localStorage: {
    getItem: k => storage.has(k) ? storage.get(k) : null,
    setItem: (k, v) => storage.set(k, String(v))
  },
  CustomEvent: class {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  },
  addEventListener() {},
  dispatchEvent(ev) { events.push(ev); },
  setInterval: () => 1,
  clearInterval() {},
  Date,
  URL
};
ctx.window = ctx;
ctx.globalThis = ctx;

vm.runInNewContext(fs.readFileSync(path.join(root, 'src/engine.js'), 'utf8'), ctx);
vm.runInNewContext(fs.readFileSync(path.join(root, 'src/runtime.js'), 'utf8'), ctx);

(async () => {
  assert.equal(ctx.StudyCityRuntime.isExtension, false);
  let notified = null;
  ctx.StudyCityRuntime.subscribe(s => { notified = s; });

  const init = await ctx.StudyCityRuntime.getState();
  assert.equal(init.phase, 'onboarding');

  const next = await ctx.StudyCityRuntime.dispatch({ type: 'START_STUDY' });
  assert.equal(next.phase, 'study');
  assert.equal(notified.phase, 'study');

  await ctx.StudyCityRuntime.openCityTab();
  assert.equal(events.at(-1)?.type, 'study-city-ext-nav');
  assert.equal(events.at(-1)?.detail?.target, 'city');

  console.log('PASS: popup-limits.cjs verified 380x560 popup dimensions and dual-mode runtime synchronization.');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
