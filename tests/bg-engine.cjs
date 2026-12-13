'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const ctx = { Date, URL, structuredClone };
ctx.globalThis = ctx;
ctx.self = ctx;
vm.runInNewContext(fs.readFileSync(path.join(root, 'src/bg-engine.js'), 'utf8'), ctx);
const Engine = ctx.StudyCityBgEngine;

assert(Engine, 'StudyCityBgEngine is exposed');

// 1. Sleep survival & 25m block completion
let t = 1_700_000_000_000;
let s = Engine.createInitialState(t);
assert.equal(s.state, 'Onboarding');
assert.equal(s.balance, 20);

s = Engine.reduce(s, {
  type: 'COMMIT_STATE',
  patch: {
    state: 'Study',
    websites: ['docs.google.com'],
    studyDuration: 25,
    breakDuration: 5,
    studyLeft: 1500,
    breakLeft: 300,
    rate: 1
  }
}, t);
s = Engine.reduce(s, { type: 'SET_ACTIVE_HOST', host: 'docs.google.com', tabId: 1 }, t);

// Advance 10 minutes -> earns 100 bricks (10/min * rate 1)
t += 10 * 60 * 1000;
s = Engine.sync(s, t);
assert.equal(s.state, 'Study');
assert.equal(s.studyLeft, 15 * 60);
assert.equal(s.balance, 120);
assert.equal(s.earned, 100);
assert.equal(s.pendingBricksDelta, 100);

// Advance remaining 15 minutes -> finishes 25m study block (+150 bricks = +250 total, enters City break)
t += 15 * 60 * 1000;
s = Engine.sync(s, t);
assert.equal(s.state, 'City');
assert.equal(s.cityFrom, 'Break');
assert.equal(s.earned, 250);
assert.equal(s.balance, 270);
assert.equal(s.pendingBlockCompletions, 1);
assert.equal(s.notifications.at(-1)?.id?.startsWith('study-complete'), true);

// 2. Break -> Return -> 2x -> 4x -> 8x streak & Extended reset
s = Engine.reduce(s, { type: 'SKIP_AHEAD' }, t);
assert.equal(s.state, 'Return');
s = Engine.reduce(s, { type: 'RETURN_TO_STUDY' }, t);
assert.equal(s.state, 'Study');
assert.equal(s.rate, 2);

s = Engine.reduce(s, { type: 'SKIP_AHEAD' }, t);
assert.equal(s.state, 'City');
s = Engine.reduce(s, { type: 'SKIP_AHEAD' }, t);
s = Engine.reduce(s, { type: 'RETURN_TO_STUDY' }, t);
assert.equal(s.rate, 4);

s = Engine.reduce(s, { type: 'SKIP_AHEAD' }, t);
s = Engine.reduce(s, { type: 'SKIP_AHEAD' }, t);
s = Engine.reduce(s, { type: 'RETURN_TO_STUDY' }, t);
assert.equal(s.rate, 8);

// Cap at 8x
s = Engine.reduce(s, { type: 'SKIP_AHEAD' }, t);
s = Engine.reduce(s, { type: 'SKIP_AHEAD' }, t);
s = Engine.reduce(s, { type: 'RETURN_TO_STUDY' }, t);
assert.equal(s.rate, 8);

// Reminder expiry during break -> Extended -> RETURN_TO_STUDY resets rate to 1
s = Engine.reduce(s, { type: 'SKIP_AHEAD' }, t);
s = Engine.reduce(s, { type: 'SKIP_AHEAD' }, t);
assert.equal(s.state, 'Return');
s = Engine.reduce(s, { type: 'SKIP_AHEAD' }, t);
assert.equal(s.state, 'City');
assert.equal(s.cityFrom, 'Extended');
assert.equal(Engine.getBadge(s).text, 'II');
s = Engine.reduce(s, { type: 'RETURN_TO_STUDY' }, t);
assert.equal(s.state, 'Study');
assert.equal(s.rate, 1);
assert.equal(Engine.getNextDeadlineMs(s, t), t + 25 * 60 * 1000);

// 3. Away -> Warning -> Paused, Distraction Banner & Badges
s = Engine.reduce(s, { type: 'SET_ACTIVE_HOST', host: 'youtube.com', tabId: 3 }, t);
assert.equal(s.state, 'Away');
assert.equal(Engine.shouldShowBanner(s, 'youtube.com'), true);
assert.equal(Engine.shouldShowBanner(s, 'study-city'), false);
assert.equal(Engine.getBadge(s).text, '60s');
assert.equal(Engine.getNextDeadlineMs(s, t), t + 60 * 1000);

t += 60 * 1000;
s = Engine.sync(s, t);
assert.equal(s.state, 'Warning');
assert.equal(Engine.getBadge(s).text, '!');
assert.equal(Engine.shouldShowBanner(s, 'youtube.com'), true);

s = Engine.reduce(s, { type: 'KEEP_BROWSING' }, t);
assert.equal(s.state, 'Paused');
assert.equal(s.rate, 1);
assert.equal(Engine.shouldShowBanner(s, 'youtube.com'), false);
assert.equal(Engine.getBadge(s).text, 'II');
assert.equal(Engine.getNextDeadlineMs(s, t), null);

// 4. Stale v1 state auto-migration
const migrated = Engine.sync({ phase: 'onboarding', bricks: 99 }, t);
assert.equal(migrated.schemaVersion, 2);
assert.equal(migrated.state, 'Onboarding');
assert.equal(migrated.balance, 20);

console.log('PASS: bg-engine.cjs verified wall-clock timers, 25m blocks, 2x/4x/8x streaks, deadline math, migration, banners, and ASCII badges.');
