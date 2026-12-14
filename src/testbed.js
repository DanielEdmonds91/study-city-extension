'use strict';

(() => {
  const Engine = window.StudyCityBgEngine;
  const Controller = window.StudyCityController;
  const Banner = window.StudyCityBanner;

  const STORAGE_KEY = 'study_city_ext_v1';
  const NOTES_STORAGE_KEY = 'study_city_ext_notes_v1';

  const chromeTabsEl = document.getElementById('chromeTabs');
  const tabButtons = [...chromeTabsEl.querySelectorAll('[data-tab]')];
  const cityTabBtn = chromeTabsEl.querySelector('[data-tab="city"]');
  const tabPanels = [...document.querySelectorAll('#webViewport [data-tab-panel]')];
  const urlTextEl = document.getElementById('chromeUrlText');
  const extBtn = document.getElementById('extActionBtn');
  const badgePill = document.getElementById('extBadgePill');
  const popupPopover = document.getElementById('popupPopover');
  const popupBackdrop = document.getElementById('popupBackdrop');
  const popupFrame = document.getElementById('popupFrame');
  const cityTabFrame = document.getElementById('cityTabFrame');
  const docsBannerMount = document.getElementById('docsBannerMount');
  const canvasBannerMount = document.getElementById('canvasBannerMount');
  const ytBannerMount = document.getElementById('ytBannerMount');
  const notifHost = document.getElementById('desktopNotifHost');
  const docsEditor = document.getElementById('docsEditor');

  const speedBtn = document.getElementById('tbSpeedBtn');
  const skipBtn = document.getElementById('tbSkipBtn');
  const pinCheck = document.getElementById('tbPinPopup');
  const resetBtn = document.getElementById('tbResetBtn');

  const TAB_INFO = {
    docs: { id: 1, host: 'docs.google.com', url: 'https://docs.google.com/document/d/study-notes/edit', bannerMount: docsBannerMount },
    canvas: { id: 2, host: 'canvas.aut.ac.nz', url: 'https://canvas.aut.ac.nz/courses/desn711', bannerMount: canvasBannerMount },
    youtube: { id: 3, host: 'youtube.com', url: 'https://www.youtube.com/', bannerMount: ytBannerMount },
    city: { id: 4, host: 'study-city', url: 'chrome-extension://study-city/city.html?tab=1', bannerMount: null }
  };

  let activeTab = 'docs';
  let latestState = null;

  try {
    const savedNotes = localStorage.getItem(NOTES_STORAGE_KEY);
    if (savedNotes && docsEditor) {
      docsEditor.textContent = '';
      for (const line of savedNotes.split('\n')) {
        const p = document.createElement('p');
        p.textContent = line;
        docsEditor.append(p);
      }
    }
  } catch {}

  docsEditor?.addEventListener('input', () => {
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, docsEditor.innerText);
    } catch {}
  });

  function isPopupOpen() {
    return !popupPopover.hidden;
  }

  function setPopupOpen(open) {
    popupPopover.hidden = !open;
    popupBackdrop.hidden = !open || pinCheck.checked;
    extBtn.setAttribute('aria-expanded', String(open));
  }

  const WIDE_STATES = new Set(['Onboarding', 'City', 'Ended']);

  function resizePopup(width, height) {
    const w = Math.min(Number(width) || 400, 800);
    const h = Math.min(Number(height) || 560, 600);
    popupPopover.style.setProperty('--popup-w', `${w}px`);
    popupPopover.style.setProperty('--popup-h', `${h}px`);
    popupPopover.setAttribute('aria-label', `Study City extension popup (${w}×${h})`);
  }

  function postStateToFrames(state) {
    const msg = { type: 'SC_STATE_BROADCAST', state };
    try { popupFrame?.contentWindow?.postMessage(msg, location.origin); } catch {}
    try { cityTabFrame?.contentWindow?.postMessage(msg, location.origin); } catch {}
  }

  function syncToolbar(state) {
    latestState = state;
    if (!state) return;
    speedBtn.textContent = state.timeScale === 60 ? 'Speed: 60× Fast' : 'Speed: 1× Real';
    resizePopup(WIDE_STATES.has(state.state) ? 760 : 400, 560);
  }

  function selectTab(tabKey, { notifyController = true } = {}) {
    const info = TAB_INFO[tabKey];
    if (!info) return Promise.resolve();
    activeTab = tabKey;
    for (const btn of tabButtons) {
      btn.setAttribute('aria-selected', String(btn.dataset.tab === tabKey));
    }
    for (const panel of tabPanels) {
      panel.hidden = panel.dataset.tabPanel !== tabKey;
    }
    urlTextEl.textContent = info.url;
    if (notifyController) {
      return controller.handleTabChange({ id: info.id, host: info.host });
    }
    return Promise.resolve(latestState);
  }

  const controller = Controller.createController({
    Engine,
    storage: {
      load() {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch {
          return null;
        }
      },
      save(state) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
      }
    },
    badge: {
      update(b) {
        extBtn.title = b.title || 'Study City';
        if (b.text) {
          badgePill.hidden = false;
          badgePill.textContent = b.text;
          badgePill.style.background = b.color || '#175cd3';
        } else {
          badgePill.hidden = true;
          badgePill.textContent = '';
        }
      }
    },
    notifications: {
      create(n) {
        const card = document.createElement('div');
        card.className = 'desktop-notif';
        card.dataset.notifId = n.id;

        const body = document.createElement('button');
        body.type = 'button';
        body.className = 'desktop-notif-body';
        const strong = document.createElement('strong');
        strong.textContent = n.title;
        const span = document.createElement('span');
        span.textContent = n.message;
        body.append(strong, span);
        body.addEventListener('click', () => {
          controller.handleNotificationClick(n.id);
        });

        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'desktop-notif-close';
        close.setAttribute('aria-label', 'Dismiss notification');
        close.textContent = '×';
        close.addEventListener('click', () => {
          card.remove();
          controller.dispatch({ type: 'CLEAR_NOTIFICATIONS', id: n.id });
        });

        card.append(body, close);
        notifHost.append(card);
      },
      clear(id) {
        notifHost.querySelector(`[data-notif-id="${CSS.escape(id)}"]`)?.remove();
      }
    },
    tabs: {
      async focusCityTab() {
        if (cityTabBtn) cityTabBtn.hidden = false;
        if (!pinCheck.checked && isPopupOpen()) setPopupOpen(false);
        await selectTab('city', { notifyController: true });
      },
      async focusStudyTab(state) {
        const entries = Object.entries(TAB_INFO);
        let targetKey = entries.find(([, info]) => info.id === state.lastStudyTabId)?.[0];
        if (!targetKey) {
          targetKey = entries.find(([, info]) => info.host === state.lastStudyHost)?.[0];
        }
        if (!targetKey) {
          targetKey = entries.find(([key, info]) => key !== 'city' && Engine.isStudyHost(state, info.host))?.[0];
        }
        if (!targetKey) targetKey = 'docs';
        if (!pinCheck.checked && isPopupOpen()) setPopupOpen(false);
        await selectTab(targetKey, { notifyController: true });
      }
    },
    banner: {
      sync({ visible, state, host }) {
        for (const key of ['docs', 'canvas', 'youtube']) {
          const mount = TAB_INFO[key].bannerMount;
          if (!mount) continue;
          if (key === activeTab && visible && TAB_INFO[key].host === host) {
            Banner.render(
              mount,
              { visible: true, state, host, fixed: false },
              {
                onReturn: () => controller.returnToStudyTab(),
                onAllow: () => controller.dispatch({ type: 'ALLOW_HOST_FOR_SESSION', host }),
                onDismiss: () => controller.dispatch({ type: 'DISMISS_BANNER' })
              }
            );
          } else {
            Banner.remove(mount);
          }
        }
      }
    },
    broadcast(state) {
      syncToolbar(state);
      postStateToFrames(state);
    }
  });

  window.addEventListener('message', async event => {
    if (event.origin !== location.origin) return;
    if (event.source !== popupFrame?.contentWindow && event.source !== cityTabFrame?.contentWindow) return;
    const d = event.data;
    if (!d || typeof d.type !== 'string' || !d.type.startsWith('SC_RPC_')) return;

    const reply = state => {
      if (!d.rpcId || !event.source) return;
      try {
        event.source.postMessage({ type: 'SC_RPC_REPLY', rpcId: d.rpcId, state }, location.origin);
      } catch {}
    };

    if (d.type === 'SC_RPC_GET_STATE') {
      reply(await controller.getState());
    } else if (d.type === 'SC_RPC_COMMIT_STATE') {
      reply(await controller.commitState(d.patch, d.appliedDelta, d.appliedCompletions));
    } else if (d.type === 'SC_RPC_ACTION') {
      reply(await controller.dispatch(d.action));
    } else if (d.type === 'SC_RPC_OPEN_CITY_TAB') {
      reply(await controller.openCityTab());
    } else if (d.type === 'SC_RPC_RETURN_TO_STUDY_TAB') {
      reply(await controller.returnToStudyTab());
    } else if (d.type === 'SC_RPC_CLOSE_POPUP') {
      setPopupOpen(false);
    } else if (d.type === 'SC_RPC_RESIZE_POPUP') {
      resizePopup(d.width, d.height);
    }
  });

  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      if (!pinCheck.checked && isPopupOpen()) setPopupOpen(false);
      selectTab(btn.dataset.tab, { notifyController: true });
    });
  });

  extBtn.addEventListener('click', () => {
    setPopupOpen(!isPopupOpen());
  });

  popupBackdrop.addEventListener('pointerdown', () => {
    if (!pinCheck.checked) setPopupOpen(false);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && isPopupOpen() && !pinCheck.checked) {
      setPopupOpen(false);
    }
  });

  pinCheck.addEventListener('change', () => {
    popupBackdrop.hidden = !isPopupOpen() || pinCheck.checked;
  });

  speedBtn.addEventListener('click', () => {
    const cur = latestState?.timeScale || 1;
    const next = cur === 1 ? 60 : 1;
    controller.dispatch({ type: 'SET_TIME_SCALE', timeScale: next });
  });

  skipBtn.addEventListener('click', () => {
    controller.dispatch({ type: 'SKIP_AHEAD' });
  });

  resetBtn.addEventListener('click', async () => {
    notifHost.textContent = '';
    if (cityTabBtn) cityTabBtn.hidden = true;
    await controller.dispatch({ type: 'RESET_ALL' });
    await selectTab('docs', { notifyController: true });
  });

  controller.init().then(state => {
    syncToolbar(state);
    if (state?.activeHost) {
      const matched = Object.entries(TAB_INFO).find(([, info]) => info.host === state.activeHost)?.[0];
      if (matched && matched !== 'city') {
        selectTab(matched, { notifyController: false });
      }
    }
  });

  setInterval(() => {
    controller.tick();
  }, 1000);
})();
