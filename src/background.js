'use strict';

importScripts('engine.js');

const Engine = self.StudyCityEngine;
const STORAGE_KEY = 'studyCityExtState';
const ALARM_NAME = 'study-city-tick';
const notifActions = new Map();
let lastNotifiedSeq = 0;

async function loadState() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  const now = Date.now();
  const base = data[STORAGE_KEY] || Engine.createInitialState(now);
  return Engine.sync(base, now);
}

async function saveAndPublish(state) {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
  const badge = Engine.getBadge(state);
  try {
    await chrome.action.setBadgeText({ text: badge.text });
    await chrome.action.setBadgeBackgroundColor({ color: badge.color });
    await chrome.action.setTitle({ title: badge.title });
  } catch {}
  for (const n of state.notifications || []) {
    if (n.seq > lastNotifiedSeq) {
      lastNotifiedSeq = n.seq;
      notifActions.set(n.id, n.action);
      try {
        chrome.notifications.create(n.id, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
          title: n.title,
          message: n.message,
          priority: 1
        });
      } catch {}
    }
  }
  await syncActiveTabBanner(state);
  try {
    await chrome.runtime.sendMessage({ type: 'STATE_UPDATED', state });
  } catch {}
}

async function getActiveHttpTab() {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tabs[0] || null;
}

async function syncActiveTabBanner(state) {
  const tab = await getActiveHttpTab();
  if (!tab?.id || !tab.url || !/^https?:\/\//i.test(tab.url)) return;
  const host = Engine.hostFromUrl(tab.url);
  const showDistraction =
    ['away', 'warning', 'paused'].includes(state.phase) &&
    !!host &&
    !Engine.isStudyHost(state, host) &&
    state.bannerDismissedHost !== host;
  try {
    await chrome.tabs.sendMessage(tab.id, {
      type: 'STUDY_CITY_BANNER_SYNC',
      visible: showDistraction,
      state
    });
  } catch {}
}

async function handleActiveTabChange(tab) {
  if (!tab?.url) return;
  const host = Engine.hostFromUrl(tab.url);
  if (!host) return;
  const current = await loadState();
  const next = Engine.reduce(current, {
    type: 'SET_ACTIVE_HOST',
    host,
    tabId: tab.id
  }, Date.now());
  await saveAndPublish(next);
}

async function openCityTab() {
  const cityUrl = chrome.runtime.getURL('city.html');
  const existing = await chrome.tabs.query({ url: cityUrl });
  if (existing.length && existing[0].id != null) {
    await chrome.tabs.update(existing[0].id, { active: true });
    if (existing[0].windowId != null) {
      await chrome.windows.update(existing[0].windowId, { focused: true });
    }
    return;
  }
  await chrome.tabs.create({ url: cityUrl });
}

async function returnToStudyTab(state) {
  const s = state || await loadState();
  if (s.lastStudyTabId != null) {
    try {
      const tab = await chrome.tabs.get(s.lastStudyTabId);
      if (tab?.id != null) {
        await chrome.tabs.update(tab.id, { active: true });
        if (tab.windowId != null) await chrome.windows.update(tab.windowId, { focused: true });
        return;
      }
    } catch {}
  }
  const allTabs = await chrome.tabs.query({});
  const match = allTabs.find(t => t.url && Engine.isStudyHost(s, Engine.hostFromUrl(t.url)));
  if (match?.id != null) {
    await chrome.tabs.update(match.id, { active: true });
    if (match.windowId != null) await chrome.windows.update(match.windowId, { focused: true });
    return;
  }
  const host = s.lastStudyHost || s.websites[0] || 'docs.google.com';
  await chrome.tabs.create({ url: `https://${host}` });
}

async function ensureAlarm() {
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing) {
    await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureAlarm();
  const state = await loadState();
  await saveAndPublish(state);
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureAlarm();
  const state = await loadState();
  await saveAndPublish(state);
});

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name !== ALARM_NAME) return;
  const state = await loadState();
  await saveAndPublish(state);
});

chrome.tabs.onActivated.addListener(async info => {
  try {
    const tab = await chrome.tabs.get(info.tabId);
    await handleActiveTabChange(tab);
  } catch {}
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!tab.active || (!changeInfo.url && changeInfo.status !== 'complete')) return;
  await handleActiveTabChange(tab);
});

chrome.windows.onFocusChanged.addListener(async windowId => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  const tab = await getActiveHttpTab();
  if (tab) await handleActiveTabChange(tab);
});

chrome.notifications.onClicked.addListener(async notifId => {
  const action = notifActions.get(notifId);
  try { chrome.notifications.clear(notifId); } catch {}
  const state = await loadState();
  const cleared = Engine.reduce(state, { type: 'CLEAR_NOTIFICATIONS', id: notifId }, Date.now());
  await saveAndPublish(cleared);
  if (action === 'OPEN_CITY_TAB') await openCityTab();
  else await returnToStudyTab(cleared);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    const state = await loadState();
    if (msg?.type === 'GET_STATE') {
      await saveAndPublish(state);
      sendResponse({ ok: true, state });
      return;
    }
    if (msg?.type === 'ACTION') {
      const next = Engine.reduce(state, msg.action || {}, Date.now());
      await saveAndPublish(next);
      sendResponse({ ok: true, state: next });
      return;
    }
    if (msg?.type === 'OPEN_CITY_TAB') {
      await openCityTab();
      sendResponse({ ok: true, state });
      return;
    }
    if (msg?.type === 'RETURN_TO_STUDY_TAB') {
      if (['break', 'return', 'extended'].includes(state.phase)) {
        const next = Engine.reduce(state, { type: 'START_BREAK_RETURN_STUDY' }, Date.now());
        await saveAndPublish(next);
        await returnToStudyTab(next);
        sendResponse({ ok: true, state: next });
        return;
      }
      await returnToStudyTab(state);
      sendResponse({ ok: true, state });
      return;
    }
    sendResponse({ ok: false });
  })();
  return true;
});
