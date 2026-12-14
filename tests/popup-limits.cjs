'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const popupCss = fs.readFileSync(path.join(root, 'src/popup-chrome.css'), 'utf8');

// Verify popup geometry strictly stays within Chrome's 800x600 maximum.
const rootSizes = popupCss.match(/html,\s*body\s*\{[^}]*\}/)?.[0] || '';
const widthMatch = rootSizes.match(/width:\s*(\d+)px/);
const heightMatch = rootSizes.match(/height:\s*(\d+)px/);
const maxWMatch = rootSizes.match(/max-width:\s*(\d+)px/);
const maxHMatch = rootSizes.match(/max-height:\s*(\d+)px/);
const wideWMatch = popupCss.match(/body\.is-wide-panel[\s\S]*?width:\s*(\d+)px/);

assert.equal(Number(widthMatch?.[1]), 400);
assert.equal(Number(heightMatch?.[1]), 560);
assert.equal(Number(maxWMatch?.[1]), 800);
assert.equal(Number(maxHMatch?.[1]), 600);
assert.equal(Number(wideWMatch?.[1]), 760);
assert(Number(wideWMatch[1]) <= 800, 'Wide popup strictly <= 800px');

// Verify dual-mode runtime bridge works in Testbed RPC mode & standalone fallback.
const rpcCalls = [];
const rpcState = { state: 'Onboarding', balance: 20, activeHost: 'docs.google.com' };
const ctx = {
  location: { origin: 'https://example.test', pathname: '/popup.html' },
  parent: {
    postMessage(msg) {
      rpcCalls.push(msg);
      if (msg.rpcId) {
        queueMicrotask(() => {
          ctx.listeners.forEach(fn => fn({
            origin: 'https://example.test',
            data: { type: 'SC_RPC_REPLY', rpcId: msg.rpcId, state: { ...rpcState } }
          }));
        });
      }
    }
  },
  listeners: [],
  addEventListener(type, fn) {
    if (type === 'message') ctx.listeners.push(fn);
  },
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  Date,
  URL,
  Map,
  Set
};
ctx.window = ctx;
ctx.globalThis = ctx;

vm.runInNewContext(fs.readFileSync(path.join(root, 'src/bg-engine.js'), 'utf8'), ctx);
vm.runInNewContext(fs.readFileSync(path.join(root, 'src/runtime.js'), 'utf8'), ctx);

(async () => {
  assert.equal(ctx.StudyCityRuntime.isExtension, false);
  const init = await ctx.StudyCityRuntime.getState();
  assert.equal(init.state, 'Onboarding');
  assert.equal(rpcCalls.at(-1)?.type, 'SC_RPC_GET_STATE');

  ctx.StudyCityRuntime.resizePopup(760, 560);
  assert.deepEqual(JSON.parse(JSON.stringify(rpcCalls.at(-1))), { type: 'SC_RPC_RESIZE_POPUP', width: 760, height: 560 });

  ctx.StudyCityRuntime.resizePopup(400, 560);
  assert.deepEqual(JSON.parse(JSON.stringify(rpcCalls.at(-1))), { type: 'SC_RPC_RESIZE_POPUP', width: 400, height: 560 });

  await ctx.StudyCityRuntime.openCityTab();
  assert.equal(rpcCalls.at(-1)?.type, 'SC_RPC_OPEN_CITY_TAB');

  console.log('PASS: popup-limits.cjs verified 400x560 study and 760x560 wide popup bounds (<= 800x600) and runtime RPC bridge.');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
