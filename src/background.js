'use strict';

importScripts('bg-engine.js', 'controller.js');

const Engine = self.StudyCityBgEngine;
const STORAGE_KEY = 'studyCityExtState';
const ALARM_NAME = 'study-city-tick';
const ALARM_DEADLINE = 'study-city-deadline';

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tabs[0] || null;
}

const controller = self.StudyCityController.createController({
  Engine,
  storage: {
    async load() {
      const data = await chrome.storage.local.get(STORAGE_KEY);
      return data[STORAGE_KEY] || null;
    },
    async save(state) {
      await chrome.storage.local.set({ [STORAGE_KEY]: state });
    }
  },
  badge: {
    update(b) {
      try {
        chrome.action.setBadgeText({ text: b.text });
        chrome.action.setBadgeBackgroundColor({ color: b.color });
        chrome.action.setTitle({ title: b.title });
      } catch {}
    }
  },
  notifications: {
    create(n) {
      try {
        chrome.notifications.create(n.id, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
          title: n.title,
          message: n.message,
          priority: 1
        });
      } catch {}
    },
    clear(id) {
      try { chrome.notifications.clear(id); } catch {}
    }
  },
  alarms: {
    async syncDeadline(whenMs) {
      try {
        if (whenMs && Number.isFinite(whenMs)) {
          await chrome.alarms.create(ALARM_DEADLINE, { when: Math.max(Date.now() + 1000, whenMs) });
        } else {
          await chrome.alarms.clear(ALARM_DEADLINE);
        }
      } catch {}
    }
  },
  tabs: {
    async focusCityTab() {
      const base = chrome.runtime.getURL('city.html');
      const url = `${base}?tab=1`;
      const existing = await chrome.tabs.query({ url: `${base}*` });
      const standalone = existing.find(t => (t.url || '').includes('tab=1'));
      if (standalone?.id != null) {
        await chrome.tabs.update(standalone.id, { active: true });
        if (standalone.windowId != null) await chrome.windows.update(standalone.windowId, { focused: true });
        return;
      }
      await chrome.tabs.create({ url });
    },
    async focusStudyTab(state) {
      if (state.lastStudyTabId != null) {
        try {
          const tab = await chrome.tabs.get(state.lastStudyTabId);
          if (tab?.id != null) {
            await chrome.tabs.update(tab.id, { active: true });
            if (tab.windowId != null) await chrome.windows.update(tab.windowId, { focused: true });
            return;
          }
        } catch {}
      }
      const all = await chrome.tabs.query({});
      const match = all.find(t => t.url && Engine.isStudyHost(state, Engine.hostFromUrl(t.url)));
      if (match?.id != null) {
        await chrome.tabs.update(match.id, { active: true });
        if (match.windowId != null) await chrome.windows.update(match.windowId, { focused: true });
        return;
      }
      const host = state.lastStudyHost || state.websites[0] || 'docs.google.com';
      await chrome.tabs.create({ url: `https://${host}` });
    }
  },
  banner: {
    async sync({ visible, state, host }) {
      const tab = await getActiveTab();
      if (!tab?.id || !tab.url || !/^https?:\/\//i.test(tab.url)) return;
      const tabHost = Engine.hostFromUrl(tab.url);
      const show = !!visible && tabHost === host;
      try {
        await chrome.tabs.sendMessage(tab.id, {
          type: 'STUDY_CITY_BANNER_SYNC',
          visible: show,
          state
        });
      } catch {}
    }
  },
  async broadcast(state) {
    try {
      await chrome.runtime.sendMessage({ type: 'STATE_UPDATED', state });
    } catch {}
  }
});

async function ensureAlarm() {
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing) await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureAlarm();
  await controller.init();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureAlarm();
  await controller.init();
});

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name === ALARM_NAME || alarm.name === ALARM_DEADLINE) await controller.tick();
});

chrome.tabs.onActivated.addListener(async info => {
  try {
    const tab = await chrome.tabs.get(info.tabId);
    await controller.handleTabChange(tab);
  } catch {}
});

chrome.tabs.onUpdated.addListener(async (_tabId, changeInfo, tab) => {
  if (!tab.active || (!changeInfo.url && changeInfo.status !== 'complete')) return;
  await controller.handleTabChange(tab);
});

chrome.windows.onFocusChanged.addListener(async windowId => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  const tab = await getActiveTab();
  if (tab) await controller.handleTabChange(tab);
});

chrome.notifications.onClicked.addListener(async notifId => {
  await controller.handleNotificationClick(notifId);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (msg?.type === 'GET_STATE') {
      sendResponse({ ok: true, state: await controller.getState() });
      return;
    }
    if (msg?.type === 'COMMIT_STATE') {
      sendResponse({
        ok: true,
        state: await controller.commitState(msg.patch, msg.appliedDelta, msg.appliedCompletions)
      });
      return;
    }
    if (msg?.type === 'ACTION') {
      sendResponse({ ok: true, state: await controller.dispatch(msg.action) });
      return;
    }
    if (msg?.type === 'OPEN_CITY_TAB') {
      const s = await controller.openCityTab();
      sendResponse({ ok: true, state: s });
      return;
    }
    if (msg?.type === 'RETURN_TO_STUDY_TAB') {
      const s = await controller.returnToStudyTab();
      sendResponse({ ok: true, state: s });
      return;
    }
    sendResponse({ ok: false });
  })();
  return true;
});

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { controller };
}
