'use strict';

(function (root) {
  const Engine = root.StudyCityEngine;
  const STORAGE_KEY = 'study_city_extension_state_v1';
  const CHANNEL_NAME = 'study_city_extension_v1';
  const isExtension = typeof chrome !== 'undefined' && !!chrome.runtime?.id;

  const listeners = new Set();
  let channel = null;
  let ticker = null;

  function notify(state) {
    for (const fn of listeners) {
      try { fn(state); } catch {}
    }
  }

  // --- Chrome Extension Mode ---
  async function extGetState() {
    const res = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    return res?.state || Engine.createInitialState(Date.now());
  }

  async function extDispatch(action) {
    const res = await chrome.runtime.sendMessage({ type: 'ACTION', action });
    return res?.state || extGetState();
  }

  async function extOpenCityTab() {
    await chrome.runtime.sendMessage({ type: 'OPEN_CITY_TAB' });
  }

  async function extReturnToStudyTab() {
    await chrome.runtime.sendMessage({ type: 'RETURN_TO_STUDY_TAB' });
  }

  function ensureExtensionSubscription() {
    if (ensureExtensionSubscription.bound) return;
    ensureExtensionSubscription.bound = true;
    chrome.runtime.onMessage?.addListener(msg => {
      if (msg?.type === 'STATE_UPDATED' && msg.state) notify(msg.state);
    });
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === 'local' && changes.studyCityExtState?.newValue) {
        notify(Engine.sync(changes.studyCityExtState.newValue, Date.now()));
      }
    });
  }

  // --- Web Testbed Mode ---
  function readLocalRaw() {
    try {
      const raw = root.localStorage?.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }

  function writeLocalRaw(state, broadcast = true) {
    try {
      root.localStorage?.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
    if (broadcast) {
      try { channel?.postMessage({ type: 'STATE', state }); } catch {}
      notify(state);
    }
  }

  function webGetStateSync() {
    const now = Date.now();
    const existing = readLocalRaw();
    const synced = existing ? Engine.sync(existing, now) : Engine.createInitialState(now);
    if (!existing || synced.phase !== existing.phase || synced.bricksBalance !== existing.bricksBalance) {
      writeLocalRaw(synced, false);
    }
    return synced;
  }

  async function webGetState() {
    return webGetStateSync();
  }

  async function webDispatch(action) {
    const now = Date.now();
    const current = readLocalRaw() || Engine.createInitialState(now);
    const next = Engine.reduce(current, action, now);
    writeLocalRaw(next, true);
    return next;
  }

  function sendTestbedNav(target, host) {
    const msg = { type: 'study-city-ext-nav', target, host };
    try { channel?.postMessage(msg); } catch {}
    try {
      if (root.parent && root.parent !== root) {
        root.parent.postMessage(msg, root.location.origin);
      }
      root.dispatchEvent?.(new CustomEvent('study-city-ext-nav', { detail: msg }));
    } catch {}
  }

  async function webOpenCityTab() {
    sendTestbedNav('city');
  }

  async function webReturnToStudyTab() {
    const s = webGetStateSync();
    const targetHost = s.lastStudyHost || s.websites[0] || 'docs.google.com';
    if (['break', 'return', 'extended'].includes(s.phase)) {
      await webDispatch({ type: 'START_BREAK_RETURN_STUDY' });
    }
    await webDispatch({ type: 'SET_ACTIVE_HOST', host: targetHost });
    sendTestbedNav('study', targetHost);
  }

  function ensureWebChannel() {
    if (ensureWebChannel.bound) return;
    ensureWebChannel.bound = true;
    if (typeof root.BroadcastChannel === 'function') {
      channel = new root.BroadcastChannel(CHANNEL_NAME);
      channel.addEventListener('message', event => {
        if (event.data?.type === 'STATE') {
          notify(webGetStateSync());
        } else if (event.data?.type === 'study-city-ext-nav') {
          root.dispatchEvent?.(new CustomEvent('study-city-ext-nav', { detail: event.data }));
        }
      });
    }
    root.addEventListener?.('storage', event => {
      if (event.key === STORAGE_KEY) {
        notify(webGetStateSync());
      }
    });
    if (typeof root.setInterval === 'function' && !ticker) {
      ticker = root.setInterval(() => {
        if (!listeners.size) return;
        const current = readLocalRaw();
        if (!current) return;
        const next = Engine.sync(current, Date.now());
        if (
          next.phase !== current.phase ||
          next.bricksBalance !== current.bricksBalance ||
          (next.notifications?.length || 0) !== (current.notifications?.length || 0) ||
          ['study', 'away', 'warning', 'break', 'return'].includes(next.phase)
        ) {
          if (next.phase !== current.phase || next.bricksBalance !== current.bricksBalance || (next.notifications?.length || 0) !== (current.notifications?.length || 0)) {
            writeLocalRaw(next, true);
          } else {
            notify(next);
          }
        }
      }, 500);
    }
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    if (isExtension) ensureExtensionSubscription();
    else ensureWebChannel();
    return () => listeners.delete(fn);
  }

  const runtime = {
    isExtension,
    getState: isExtension ? extGetState : webGetState,
    dispatch: isExtension ? extDispatch : webDispatch,
    openCityTab: isExtension ? extOpenCityTab : webOpenCityTab,
    returnToStudyTab: isExtension ? extReturnToStudyTab : webReturnToStudyTab,
    subscribe
  };

  root.StudyCityRuntime = runtime;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = runtime;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
