'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const bgEngineSrc = fs.readFileSync(path.join(root, 'src/bg-engine.js'), 'utf8');
const controllerSrc = fs.readFileSync(path.join(root, 'src/controller.js'), 'utf8');
const backgroundSrc = fs.readFileSync(path.join(root, 'src/background.js'), 'utf8');

let sharedNow = 1_700_000_000_000;

// --- 1. Chrome MV3 Service Worker Harness running REAL src/background.js ---
function createChromeHarness() {
  const storageMap = new Map();
  let badge = { text: '', color: '', title: '' };
  const notifs = new Map();
  let focusedTabId = 1;
  const tabList = [
    { id: 1, url: 'https://docs.google.com/document/d/notes/edit', active: true, windowId: 10 },
    { id: 2, url: 'https://canvas.aut.ac.nz/courses/desn711', active: false, windowId: 10 },
    { id: 3, url: 'https://www.youtube.com/', active: false, windowId: 10 }
  ];
  let bannerPayload = null;
  let lastBroadcast = null;

  function makeEvent() {
    const ls = [];
    return {
      addListener: fn => ls.push(fn),
      emit: (...args) => Promise.all(ls.map(fn => fn(...args)))
    };
  }

  const alarms = new Map();
  const chromeMock = {
    storage: {
      local: {
        async get(k) { return { [k]: storageMap.has(k) ? storageMap.get(k) : undefined }; },
        async set(obj) { for (const [k, v] of Object.entries(obj)) storageMap.set(k, v); }
      }
    },
    alarms: {
      map: alarms,
      async get(name) { return alarms.get(name) || null; },
      async create(name, info) { alarms.set(name, { name, ...info }); },
      async clear(name) { return alarms.delete(name); },
      onAlarm: makeEvent()
    },
    action: {
      setBadgeText({ text }) { badge = { ...badge, text }; },
      setBadgeBackgroundColor({ color }) { badge = { ...badge, color }; },
      setTitle({ title }) { badge = { ...badge, title }; }
    },
    notifications: {
      create(id, opts) { notifs.set(id, { id, ...opts }); },
      clear(id) { notifs.delete(id); },
      onClicked: makeEvent()
    },
    tabs: {
      async query(q = {}) {
        return tabList.filter(t => {
          if (q.active !== undefined && t.active !== q.active) return false;
          if (q.url && !t.url.startsWith(q.url.replace('*', ''))) return false;
          return true;
        });
      },
      async get(id) {
        const found = tabList.find(t => t.id === id);
        if (!found) throw new Error('Tab not found');
        return found;
      },
      async update(id, props) {
        if (props.active) {
          for (const t of tabList) t.active = t.id === id;
          focusedTabId = id;
          await chromeMock.tabs.onActivated.emit({ tabId: id });
        }
        return tabList.find(t => t.id === id);
      },
      async create({ url }) {
        const nextId = Math.max(...tabList.map(t => t.id)) + 1;
        for (const t of tabList) t.active = false;
        const t = { id: nextId, url, active: true, windowId: 10 };
        tabList.push(t);
        focusedTabId = nextId;
        await chromeMock.tabs.onActivated.emit({ tabId: nextId });
        return t;
      },
      async sendMessage(tabId, msg) {
        if (msg?.type === 'STUDY_CITY_BANNER_SYNC' && tabId === focusedTabId) {
          bannerPayload = { visible: msg.visible, host: msg.state?.activeHost };
        }
      },
      onActivated: makeEvent(),
      onUpdated: makeEvent()
    },
    windows: {
      WINDOW_ID_NONE: -1,
      async update() {},
      onFocusChanged: makeEvent()
    },
    runtime: {
      getURL: p => `chrome-extension://test-ext-id/${p}`,
      onInstalled: makeEvent(),
      onStartup: makeEvent(),
      onMessage: makeEvent(),
      async sendMessage(msg) {
        if (msg?.type === 'STATE_UPDATED') lastBroadcast = msg.state;
      }
    }
  };

  const ctx = {
    chrome: chromeMock,
    Date: { now: () => sharedNow },
    URL,
    structuredClone,
    Map,
    Set,
    Number,
    Math,
    JSON,
    console,
    importScripts(...files) {
      for (const f of files) {
        const filePath = path.join(root, 'src', f);
        vm.runInContext(fs.readFileSync(filePath, 'utf8'), ctx);
      }
    }
  };
  ctx.self = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(backgroundSrc, ctx);

  async function sendRuntimeMsg(msg) {
    return new Promise(resolve => {
      const ls = [];
      // Invoke through registered chrome.runtime.onMessage listener
      chromeMock.runtime.onMessage.emit(msg, {}, resp => {
        ls.push(resp);
        resolve(resp);
      });
    });
  }

  return {
    ctx,
    chromeMock,
    async init() {
      await chromeMock.runtime.onInstalled.emit();
      return (await sendRuntimeMsg({ type: 'GET_STATE' })).state;
    },
    async tick() {
      await chromeMock.alarms.onAlarm.emit({ name: 'study-city-tick' });
    },
    async switchTab(id) {
      await chromeMock.tabs.update(id, { active: true });
    },
    async clickNotification(id) {
      await chromeMock.notifications.onClicked.emit(id);
    },
    sendMsg: sendRuntimeMsg,
    getSnapshot() {
      const activeTab = tabList.find(t => t.id === focusedTabId);
      return {
        state: storageMap.get('studyCityExtState'),
        badge: { ...badge },
        notifications: [...notifs.values()].map(n => ({ id: n.id, title: n.title, message: n.message })),
        banner: bannerPayload,
        activeHost: ctx.StudyCityBgEngine.hostFromUrl(activeTab?.url),
        broadcastState: lastBroadcast
      };
    }
  };
}

// --- 2. Web Testbed Harness using REAL StudyCityController + StudyCityBgEngine ---
function createTestbedHarness() {
  const storageMap = new Map();
  let badge = { text: '', color: '', title: '' };
  const notifs = new Map();
  let activeTab = 'docs';
  let banner = null;
  let broadcastState = null;

  const TAB_INFO = {
    docs: { id: 1, host: 'docs.google.com' },
    canvas: { id: 2, host: 'canvas.aut.ac.nz' },
    youtube: { id: 3, host: 'youtube.com' },
    city: { id: 4, host: 'study-city' }
  };

  const ctx = {
    Date: { now: () => sharedNow },
    URL,
    structuredClone,
    Map,
    Set,
    Number,
    Math,
    JSON,
    console
  };
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(bgEngineSrc, ctx);
  vm.runInContext(controllerSrc, ctx);

  const Engine = ctx.StudyCityBgEngine;
  const controller = ctx.StudyCityController.createController({
    Engine,
    now: () => sharedNow,
    storage: {
      load: () => storageMap.get('study_city_ext_v1') || null,
      save: s => storageMap.set('study_city_ext_v1', s)
    },
    badge: {
      update: b => { badge = { ...b }; }
    },
    notifications: {
      create: n => notifs.set(n.id, { id: n.id, title: n.title, message: n.message }),
      clear: id => notifs.delete(id)
    },
    tabs: {
      async focusCityTab() {
        activeTab = 'city';
        await controller.handleTabChange({ id: TAB_INFO.city.id, host: TAB_INFO.city.host });
      },
      async focusStudyTab(state) {
        const entries = Object.entries(TAB_INFO);
        let key = entries.find(([, v]) => v.id === state.lastStudyTabId)?.[0]
          || entries.find(([, v]) => v.host === state.lastStudyHost)?.[0]
          || entries.find(([k, v]) => k !== 'city' && Engine.isStudyHost(state, v.host))?.[0]
          || 'docs';
        activeTab = key;
        await controller.handleTabChange({ id: TAB_INFO[key].id, host: TAB_INFO[key].host });
      }
    },
    banner: {
      sync: ({ visible, host }) => {
        banner = { visible, host: TAB_INFO[activeTab]?.host === host ? host : TAB_INFO[activeTab]?.host };
      }
    },
    broadcast: s => { broadcastState = s; }
  });

  return {
    controller,
    async init() {
      return controller.init();
    },
    async switchTab(key) {
      activeTab = key;
      await controller.handleTabChange({ id: TAB_INFO[key].id, host: TAB_INFO[key].host });
    },
    getSnapshot() {
      return {
        state: storageMap.get('study_city_ext_v1'),
        badge: { ...badge },
        notifications: [...notifs.values()],
        banner,
        activeHost: TAB_INFO[activeTab].host,
        broadcastState
      };
    }
  };
}

const plain = v => JSON.parse(JSON.stringify(v));

function assertParity(label, chromeSnap, tbSnap) {
  assert.deepEqual(plain(tbSnap.state), plain(chromeSnap.state), `[${label}] State parity`);
  assert.deepEqual(plain(tbSnap.badge), plain(chromeSnap.badge), `[${label}] Badge parity`);
  assert.deepEqual(plain(tbSnap.notifications), plain(chromeSnap.notifications), `[${label}] Notifications parity`);
  assert.deepEqual(tbSnap.activeHost, chromeSnap.activeHost, `[${label}] Active host parity`);
  assert.equal(Boolean(tbSnap.banner?.visible), Boolean(chromeSnap.banner?.visible), `[${label}] Banner visibility parity`);
}

(async () => {
  const sw = createChromeHarness();
  const tb = createTestbedHarness();

  await sw.init();
  await tb.init();
  assertParity('01 init Onboarding', sw.getSnapshot(), tb.getSnapshot());

  // Move through Intro -> Setup -> SetupTimes -> Study
  const startPatch = {
    state: 'Study',
    tutorial: false,
    websites: ['docs.google.com', 'canvas.aut.ac.nz'],
    studyDuration: 25,
    breakDuration: 5,
    studyLeft: 1500,
    breakLeft: 300,
    rate: 1
  };
  await sw.sendMsg({ type: 'COMMIT_STATE', patch: startPatch, appliedDelta: 0, appliedCompletions: 0 });
  await tb.controller.commitState(startPatch, 0, 0);
  assertParity('02 Start Study', sw.getSnapshot(), tb.getSnapshot());
  assert(sw.chromeMock.alarms.map.has('study-city-deadline'), 'Study deadline alarm scheduled');

  // Study 3 minutes on docs.google.com
  sharedNow += 3 * 60 * 1000;
  await sw.tick();
  await tb.controller.tick();
  assertParity('03 Earn 30 bricks', sw.getSnapshot(), tb.getSnapshot());
  assert.equal(tb.getSnapshot().state.balance, 50);

  // Switch to distraction tab (YouTube)
  await sw.switchTab(3);
  await tb.switchTab('youtube');
  assertParity('04 Distraction tab Away + Banner', sw.getSnapshot(), tb.getSnapshot());
  assert.equal(tb.getSnapshot().banner.visible, true);
  assert(sw.chromeMock.alarms.map.has('study-city-deadline'), 'Away deadline alarm scheduled');

  // Return to study tab via action
  await sw.sendMsg({ type: 'RETURN_TO_STUDY_TAB' });
  await tb.controller.returnToStudyTab();
  assertParity('05 Return to study tab', sw.getSnapshot(), tb.getSnapshot());
  assert.equal(tb.getSnapshot().activeHost, 'docs.google.com');
  assert.equal(tb.getSnapshot().banner.visible, false);

  // Switch to distraction -> Skip ahead to Warning -> Allow site for session
  await sw.switchTab(3);
  await tb.switchTab('youtube');
  await sw.sendMsg({ type: 'ACTION', action: { type: 'SKIP_AHEAD' } });
  await tb.controller.dispatch({ type: 'SKIP_AHEAD' });
  assertParity('06 Warning state', sw.getSnapshot(), tb.getSnapshot());

  await sw.sendMsg({ type: 'ACTION', action: { type: 'ALLOW_HOST_FOR_SESSION', host: 'youtube.com' } });
  await tb.controller.dispatch({ type: 'ALLOW_HOST_FOR_SESSION', host: 'youtube.com' });
  assertParity('07 Allow distraction host for session', sw.getSnapshot(), tb.getSnapshot());

  // Complete session -> Break notification -> Open City tab -> Apply city sync
  await sw.sendMsg({ type: 'ACTION', action: { type: 'SKIP_AHEAD' } });
  await tb.controller.dispatch({ type: 'SKIP_AHEAD' });
  assertParity('08 Study complete notification + Break', sw.getSnapshot(), tb.getSnapshot());
  assert.equal(tb.getSnapshot().notifications.length, 1);
  assert(sw.chromeMock.alarms.map.has('study-city-deadline'), 'Break deadline alarm scheduled');

  const notifId = tb.getSnapshot().notifications[0].id;
  await sw.clickNotification(notifId);
  await tb.controller.handleNotificationClick(notifId);
  assertParity('09 Click notification opens City tab', sw.getSnapshot(), tb.getSnapshot());
  assert.equal(tb.getSnapshot().activeHost, 'study-city');

  const snapPatch = { bricks: 270, blocks: 1, cells: [] };
  await sw.sendMsg({
    type: 'ACTION',
    action: { type: 'CITY_SYNC', snapshot: snapPatch, appliedDelta: 250, appliedCompletions: 1 }
  });
  await tb.controller.dispatch({
    type: 'CITY_SYNC',
    snapshot: snapPatch,
    appliedDelta: 250,
    appliedCompletions: 1
  });
  assertParity('10 City sync clears deltas', sw.getSnapshot(), tb.getSnapshot());

  // Skip break -> Return -> Next session 2x streak -> Reset
  await sw.sendMsg({ type: 'ACTION', action: { type: 'SKIP_AHEAD' } });
  await tb.controller.dispatch({ type: 'SKIP_AHEAD' });
  assertParity('11 Break finished notification', sw.getSnapshot(), tb.getSnapshot());

  await sw.sendMsg({ type: 'RETURN_TO_STUDY_TAB' });
  await tb.controller.returnToStudyTab();
  assertParity('12 Start next block at 2x rate', sw.getSnapshot(), tb.getSnapshot());
  assert.equal(tb.getSnapshot().state.rate, 2);

  await sw.sendMsg({ type: 'ACTION', action: { type: 'RESET_ALL' } });
  await tb.controller.dispatch({ type: 'RESET_ALL' });
  assertParity('13 Clean reset parity', sw.getSnapshot(), tb.getSnapshot());
  assert.equal(sw.chromeMock.alarms.map.has('study-city-deadline'), false, 'Reset clears deadline alarm');

  console.log('PASS: parity.cjs verified 100% Chrome MV3 Service Worker <-> Web Testbed parity + deadline alarms.');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
