'use strict';

(function (root) {
  function createController({
    Engine = root.StudyCityBgEngine,
    storage,
    badge,
    notifications,
    tabs,
    banner,
    broadcast,
    now = () => Date.now()
  }) {
    let lastNotifiedSeq = 0;
    const notifActions = new Map();

    async function loadSynced() {
      const saved = await storage.load();
      const t = now();
      const base = saved || Engine.createInitialState(t);
      const synced = Engine.sync(base, t);
      if (saved && synced.lastNotifiedSeq === undefined && synced.nextNotificationSeq > 1 && lastNotifiedSeq === 0) {
        lastNotifiedSeq = Math.max(0, ...(synced.notifications || []).map(n => n.seq || 0));
      }
      return synced;
    }

    async function publish(state) {
      await storage.save(state);
      badge?.update?.(Engine.getBadge(state));
      for (const n of state.notifications || []) {
        if (n.seq > lastNotifiedSeq) {
          lastNotifiedSeq = n.seq;
          notifActions.set(n.id, n.action);
          notifications?.create?.(n);
        }
      }
      await banner?.sync?.({
        visible: Engine.shouldShowBanner(state, state.activeHost),
        state,
        host: state.activeHost
      });
      await broadcast?.(state);
      return state;
    }

    async function getState() {
      const s = await loadSynced();
      return publish(s);
    }

    async function dispatch(action) {
      const current = await loadSynced();
      const next = Engine.reduce(current, action, now());
      if (action?.type === 'RESET_ALL') {
        lastNotifiedSeq = 0;
        notifActions.clear();
      }
      return publish(next);
    }

    async function commitState(patch, appliedDelta = 0, appliedCompletions = 0) {
      return dispatch({
        type: 'COMMIT_STATE',
        patch,
        appliedDelta,
        appliedCompletions
      });
    }

    async function handleTabChange(tab) {
      const host = tab?.host || (tab?.url ? Engine.hostFromUrl(tab.url) : null);
      if (!host) return loadSynced();
      return dispatch({ type: 'SET_ACTIVE_HOST', host, tabId: tab?.id });
    }

    async function openCityTab() {
      const s = await loadSynced();
      await publish(s);
      await tabs?.focusCityTab?.(s);
      return s;
    }

    async function returnToStudyTab() {
      let s = await loadSynced();
      if (['Away', 'Warning', 'Paused', 'Break', 'Return', 'Extended'].includes(s.state) || (s.state === 'City' && ['Break', 'Return', 'Extended'].includes(s.cityFrom))) {
        s = await dispatch({ type: 'RETURN_TO_STUDY' });
      }
      await tabs?.focusStudyTab?.(s);
      return s;
    }

    async function handleNotificationClick(notifId) {
      const current = await loadSynced();
      const found = (current.notifications || []).find(n => n.id === notifId);
      const action = notifActions.get(notifId) || found?.action;
      try { notifications?.clear?.(notifId); } catch {}
      const cleared = await dispatch({ type: 'CLEAR_NOTIFICATIONS', id: notifId });
      if (action === 'OPEN_CITY_TAB') {
        await tabs?.focusCityTab?.(cleared);
      } else {
        await returnToStudyTab();
      }
      return cleared;
    }

    return {
      init: getState,
      getState,
      tick: getState,
      dispatch,
      commitState,
      handleTabChange,
      openCityTab,
      returnToStudyTab,
      handleNotificationClick
    };
  }

  root.StudyCityController = { createController };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createController };
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
