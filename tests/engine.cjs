'use strict';

const assert = require('node:assert/strict');
require('../src/engine.js');
const Engine = globalThis.StudyCityEngine;

const MIN = 60 * 1000;

// 1. Host normalization and study host matching (subdomains, exact session hosts, invalid schemes)
assert.equal(Engine.normalizeHost('https://www.docs.google.com/document/d/123'), 'docs.google.com');
assert.equal(Engine.normalizeHost('  Canvas.AUT.ac.nz:443/courses '), 'canvas.aut.ac.nz');
assert.equal(Engine.normalizeHost('chrome://extensions'), null);
assert.equal(Engine.normalizeHost('javascript:alert(1)'), null);
assert.equal(Engine.normalizeHost('not a valid host'), null);

let s = Engine.createInitialState(1000);
assert.equal(Engine.isStudyHost(s, 'docs.google.com'), true);
assert.equal(Engine.isStudyHost(s, 'sub.docs.google.com'), true);
assert.equal(Engine.isStudyHost(s, 'youtube.com'), false);

// 2. Service-worker sleep survival: 10 minutes elapsed credits exact bricks; full 25m block finishes cleanly
s = Engine.reduce(s, { type: 'GO_SETUP' }, 2000);
s = Engine.reduce(s, { type: 'START_STUDY' }, 3000);
assert.equal(s.phase, 'study');
assert.equal(s.rate, 1);
assert.equal(s.bricksBalance, 180);

// Simulate Chrome MV3 worker sleeping for 10 full minutes
s = Engine.sync(s, 3000 + 10 * MIN);
assert.equal(s.phase, 'study');
assert.equal(s.bricksBalance, 280, '10 minutes @ 10/min adds 100 bricks');
assert.equal(s.earnedThisSession, 100);
assert.equal(s.pendingBricksDelta, 100);
assert.equal(s.remainingMs, 15 * MIN);

// Simulate sleeping 16 more minutes (finishing the 25m study block + 1m into break)
s = Engine.sync(s, 3000 + 26 * MIN);
assert.equal(s.phase, 'break');
assert.equal(s.bricksBalance, 430, 'Full 25m study block earned 250 bricks (180 + 250 = 430)');
assert.equal(s.lastEarned, 250);
assert.equal(s.blocksCompleted, 1);
assert.equal(s.pendingBlockCompletions, 1);
assert.equal(s.remainingMs, 4 * MIN, '1m already elapsed out of 5m break');
assert(s.notifications.some(n => n.kind === 'study-complete' && n.action === 'OPEN_CITY_TAB'));

// 3. Returning during break/return doubles rate (1->2->4->8 capped at 8) and leaving to YouTube triggers away->warning->paused
s = Engine.reduce(s, { type: 'START_BREAK_RETURN_STUDY' }, 3000 + 26 * MIN);
assert.equal(s.phase, 'study');
assert.equal(s.rate, 2);

const tStartAway = 4000 + 26 * MIN;
s = Engine.reduce(s, { type: 'SET_ACTIVE_HOST', host: 'youtube.com' }, tStartAway);
assert.equal(s.phase, 'away');
assert.equal(s.remainingMs, 60 * 1000);

// Returning before warning expires restores study immediately with rate preserved and study time frozen
s = Engine.sync(s, tStartAway + 30 * 1000);
assert.equal(s.phase, 'away');
assert.equal(s.remainingMs, 30 * 1000);
assert.equal(s.studyRemainingMs, 25 * MIN - 1000);

s = Engine.reduce(s, { type: 'ALLOW_HOST_FOR_SESSION', host: 'youtube.com' }, tStartAway + 31 * 1000);
assert.equal(s.phase, 'study');
assert.equal(s.rate, 2);
assert.equal(s.remainingMs, 25 * MIN - 1000);
assert(s.sessionAllowedHosts.includes('youtube.com'));

// Different distracting host enters away -> warning -> paused -> rate resets to 1x
const tDistract = tStartAway + 40 * 1000;
s = Engine.reduce(s, { type: 'SET_ACTIVE_HOST', host: 'reddit.com' }, tDistract);
assert.equal(s.phase, 'away');
s = Engine.sync(s, tDistract + 60 * 1000);
assert.equal(s.phase, 'warning');
assert(s.notifications.some(n => n.kind === 'distraction-warning'));
s = Engine.sync(s, tDistract + 120 * 1000);
assert.equal(s.phase, 'paused');
assert.equal(s.rate, 1);

// 4. Break -> return -> extended multiplier logic + rate cap at 8x
s = Engine.createInitialState(0);
s = Engine.reduce(s, { type: 'START_STUDY' }, 1000);
for (const expectedRate of [2, 4, 8, 8]) {
  s = Engine.reduce(s, { type: 'SKIP_PHASE' }, 2000); // to break
  assert.equal(s.phase, 'break');
  s = Engine.reduce(s, { type: 'SKIP_PHASE' }, 3000); // to return
  assert.equal(s.phase, 'return');
  s = Engine.reduce(s, { type: 'START_BREAK_RETURN_STUDY' }, 4000);
  assert.equal(s.rate, expectedRate);
}
s = Engine.reduce(s, { type: 'SKIP_PHASE' }, 5000); // break
s = Engine.reduce(s, { type: 'SKIP_PHASE' }, 6000); // return
s = Engine.reduce(s, { type: 'SKIP_PHASE' }, 7000); // extended
assert.equal(s.phase, 'extended');
assert.equal(s.rate, 1);

// 5. CITY_SYNC delta reconciliation & badge output
let syncState = Engine.createInitialState(100);
syncState = Engine.reduce(syncState, { type: 'ADD_TEST_BRICKS', amount: 100 }, 200);
assert.equal(syncState.bricksBalance, 280);
assert.equal(syncState.pendingBricksDelta, 100);
syncState = Engine.reduce(syncState, {
  type: 'CITY_SYNC',
  snapshot: { bricks: 280, infiniteBricks: false, cells: [] },
  appliedDelta: 100,
  appliedCompletions: 0
}, 300);
assert.equal(syncState.pendingBricksDelta, 0);
assert.equal(syncState.bricksBalance, 280);

const studyState = Engine.reduce(Engine.createInitialState(100), { type: 'START_STUDY' }, 200);
const badge = Engine.getBadge(studyState);
assert.equal(badge.text, '25m');
assert.equal(badge.color, '#175cd3');

console.log('PASS: engine.cjs verified sleep survival, distraction transitions, multipliers, CITY_SYNC, and badges.');
