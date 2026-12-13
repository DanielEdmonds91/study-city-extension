'use strict';

(function (root) {
  const Engine = root.StudyCityBgEngine;
  const isExtension = typeof chrome !== 'undefined' && !!chrome.runtime?.id;
  const STORAGE_KEY = 'study_city_ext_v1';
  const listeners = new Set();
  const pendingRpc = new Map();
  let rpcSeq = 0;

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

  async function extCommitState(patch, appliedDelta = 0, appliedCompletions = 0) {
    const res = await chrome.runtime.sendMessage({
      type: 'COMMIT_STATE',
      patch,
      appliedDelta,
      appliedCompletions
    });
    return res?.state;
  }

  async function extDispatch(action) {
    const res = await chrome.runtime.sendMessage({ type: 'ACTION', action });
    return res?.state;
  }

  async function extOpenCityTab() {
    await chrome.runtime.sendMessage({ type: 'OPEN_CITY_TAB' });
  }

  async function extReturnToStudyTab() {
    await chrome.runtime.sendMessage({ type: 'RETURN_TO_STUDY_TAB' });
  }

  function extClosePopup() {
    if (root.location?.pathname?.endsWith('/popup.html')) {
      root.close?.();
    }
  }

  function extResizePopup() {
    // Chrome sizes the action popup automatically to html/body layout dimensions.
  }

  function bindExtensionListeners() {
    if (bindExtensionListeners.bound) return;
    bindExtensionListeners.bound = true;
    chrome.runtime.onMessage?.addListener(msg => {
      if (msg?.type === 'STATE_UPDATED' && msg.state) notify(msg.state);
    });
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === 'local' && changes.studyCityExtState?.newValue) {
        notify(Engine.sync(changes.studyCityExtState.newValue, Date.now()));
      }
    });
  }

  // --- Web Testbed Mode (delegates via postMessage RPC to parent testbed controller) ---
  function hasParentHost() {
    try { return !!(root.parent && root.parent !== root); } catch { return false; }
  }

  function callHostRpc(type, payload = {}) {
    if (!hasParentHost()) return fallbackLocalRpc(type, payload);
    return new Promise(resolve => {
      const id = ++rpcSeq;
      const timer = root.setTimeout(() => {
        if (pendingRpc.delete(id)) resolve(null);
      }, 2000);
      pendingRpc.set(id, result => {
        root.clearTimeout(timer);
        resolve(result);
      });
      root.parent.postMessage({ type, rpcId: id, ...payload }, root.location.origin);
    });
  }

  // Standalone fallback if popup.html or city.html is ever opened directly outside index.html.
  function fallbackLocalRpc(type, payload) {
    const load = () => {
      try {
        const raw = root.localStorage?.getItem(STORAGE_KEY);
        return raw ? Engine.sync(JSON.parse(raw), Date.now()) : Engine.createInitialState(Date.now());
      } catch {
        return Engine.createInitialState(Date.now());
      }
    };
    const save = s => {
      try { root.localStorage?.setItem(STORAGE_KEY, JSON.stringify(s)); } catch {}
      notify(s);
      return s;
    };
    if (type === 'SC_RPC_GET_STATE') return Promise.resolve(save(load()));
    if (type === 'SC_RPC_COMMIT_STATE') {
      return Promise.resolve(save(Engine.reduce(load(), {
        type: 'COMMIT_STATE',
        patch: payload.patch,
        appliedDelta: payload.appliedDelta,
        appliedCompletions: payload.appliedCompletions
      }, Date.now())));
    }
    if (type === 'SC_RPC_ACTION') {
      return Promise.resolve(save(Engine.reduce(load(), payload.action, Date.now())));
    }
    return Promise.resolve(load());
  }

  function bindWebListeners() {
    if (bindWebListeners.bound) return;
    bindWebListeners.bound = true;
    root.addEventListener?.('message', event => {
      if (event.origin !== root.location.origin) return;
      const d = event.data;
      if (!d) return;
      if (d.type === 'SC_RPC_REPLY' && pendingRpc.has(d.rpcId)) {
        const fn = pendingRpc.get(d.rpcId);
        pendingRpc.delete(d.rpcId);
        fn(d.state ?? null);
      } else if (d.type === 'SC_STATE_BROADCAST' && d.state) {
        notify(d.state);
      }
    });
  }

  async function webGetState() {
    return (await callHostRpc('SC_RPC_GET_STATE')) || Engine.createInitialState(Date.now());
  }

  async function webCommitState(patch, appliedDelta = 0, appliedCompletions = 0) {
    return callHostRpc('SC_RPC_COMMIT_STATE', { patch, appliedDelta, appliedCompletions });
  }

  async function webDispatch(action) {
    return callHostRpc('SC_RPC_ACTION', { action });
  }

  async function webOpenCityTab() {
    return callHostRpc('SC_RPC_OPEN_CITY_TAB');
  }

  async function webReturnToStudyTab() {
    return callHostRpc('SC_RPC_RETURN_TO_STUDY_TAB');
  }

  function webClosePopup() {
    if (hasParentHost()) {
      root.parent.postMessage({ type: 'SC_RPC_CLOSE_POPUP' }, root.location.origin);
    }
  }

  function webResizePopup(width, height) {
    if (hasParentHost()) {
      root.parent.postMessage({ type: 'SC_RPC_RESIZE_POPUP', width, height }, root.location.origin);
    }
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    if (isExtension) bindExtensionListeners();
    else bindWebListeners();
    return () => listeners.delete(fn);
  }

  root.StudyCityRuntime = {
    isExtension,
    getState: isExtension ? extGetState : webGetState,
    commitState: isExtension ? extCommitState : webCommitState,
    dispatch: isExtension ? extDispatch : webDispatch,
    openCityTab: isExtension ? extOpenCityTab : webOpenCityTab,
    returnToStudyTab: isExtension ? extReturnToStudyTab : webReturnToStudyTab,
    closePopup: isExtension ? extClosePopup : webClosePopup,
    resizePopup: isExtension ? extResizePopup : webResizePopup,
    subscribe
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.StudyCityRuntime;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
