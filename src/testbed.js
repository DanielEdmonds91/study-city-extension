'use strict';

(() => {
  const Engine = window.StudyCityEngine;
  const Runtime = window.StudyCityRuntime;

  const TAB_INFO = {
    docs: { host: 'docs.google.com', url: 'https://docs.google.com/document/d/study-notes/edit' },
    canvas: { host: 'canvas.aut.ac.nz', url: 'https://canvas.aut.ac.nz/courses/desn711' },
    youtube: { host: 'youtube.com', url: 'https://www.youtube.com/' },
    city: { host: 'study-city', url: 'chrome-extension://study-city/city.html' }
  };

  const NOTES_STORAGE_KEY = 'study_city_ext_notes_v1';

  const tabButtons = [...document.querySelectorAll('#chromeTabs [data-tab]')];
  const tabPanels = [...document.querySelectorAll('#webViewport [data-tab-panel]')];
  const urlTextEl = document.getElementById('chromeUrlText');
  const extBtn = document.getElementById('extActionBtn');
  const badgePill = document.getElementById('extBadgePill');
  const popupPopover = document.getElementById('popupPopover');
  const popupBackdrop = document.getElementById('popupBackdrop');
  const ytBannerMount = document.getElementById('ytBannerMount');
  const notifHost = document.getElementById('desktopNotifHost');
  const docsEditor = document.getElementById('docsEditor');

  const speedBtn = document.getElementById('tbSpeedBtn');
  const skipBtn = document.getElementById('tbSkipBtn');
  const pinCheck = document.getElementById('tbPinPopup');
  const addBricksBtn = document.getElementById('tbAddBricksBtn');
  const resetBtn = document.getElementById('tbResetBtn');

  let activeTab = 'docs';
  let currentState = null;
  let seenNotifSeq = 0;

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

  function selectTab(tabKey, { notifyEngine = true } = {}) {
    if (!TAB_INFO[tabKey]) return;
    activeTab = tabKey;
    for (const btn of tabButtons) {
      btn.setAttribute('aria-selected', String(btn.dataset.tab === tabKey));
    }
    for (const panel of tabPanels) {
      panel.hidden = panel.dataset.tabPanel !== tabKey;
    }
    urlTextEl.textContent = TAB_INFO[tabKey].url;
    if (notifyEngine) {
      Runtime.dispatch({ type: 'SET_ACTIVE_HOST', host: TAB_INFO[tabKey].host });
    }
    if (currentState) renderBanner(currentState);
  }

  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      if (!pinCheck.checked && isPopupOpen()) setPopupOpen(false);
      selectTab(btn.dataset.tab);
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
    const next = currentState?.timeScale === 60 ? 1 : 60;
    Runtime.dispatch({ type: 'SET_TIME_SCALE', timeScale: next });
  });

  skipBtn.addEventListener('click', () => {
    Runtime.dispatch({ type: 'SKIP_PHASE' });
  });

  addBricksBtn.addEventListener('click', () => {
    Runtime.dispatch({ type: 'ADD_TEST_BRICKS', amount: 100 });
  });

  resetBtn.addEventListener('click', () => {
    Runtime.dispatch({ type: 'RESET_ALL' });
    notifHost.replaceChildren();
    seenNotifSeq = 0;
    selectTab('docs');
  });

  function renderBanner(s) {
    const showOnYoutube =
      activeTab === 'youtube' &&
      ['away', 'warning', 'paused'].includes(s.phase) &&
      !Engine.isStudyHost(s, 'youtube.com') &&
      s.bannerDismissedHost !== 'youtube.com';

    window.StudyCityBanner.render(
      ytBannerMount,
      { visible: showOnYoutube, state: s, host: 'youtube.com', fixed: false },
      {
        onReturn: () => Runtime.returnToStudyTab(),
        onAllow: () => Runtime.dispatch({ type: 'ALLOW_HOST_FOR_SESSION', host: 'youtube.com' }),
        onDismiss: () => Runtime.dispatch({ type: 'DISMISS_BANNER' })
      }
    );
  }

  function renderNotificationToast(n) {
    const toast = document.createElement('div');
    toast.className = 'desktop-notif';
    toast.setAttribute('role', 'status');

    const bodyBtn = document.createElement('button');
    bodyBtn.type = 'button';
    bodyBtn.className = 'desktop-notif-body';
    const title = document.createElement('strong');
    title.textContent = n.title;
    const msg = document.createElement('span');
    msg.textContent = n.message;
    bodyBtn.append(title, msg);
    bodyBtn.addEventListener('click', () => {
      toast.remove();
      Runtime.dispatch({ type: 'CLEAR_NOTIFICATIONS', id: n.id });
      if (n.action === 'OPEN_CITY_TAB') Runtime.openCityTab();
      else Runtime.returnToStudyTab();
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'desktop-notif-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      toast.remove();
      Runtime.dispatch({ type: 'CLEAR_NOTIFICATIONS', id: n.id });
    });

    toast.append(bodyBtn, closeBtn);
    notifHost.append(toast);
  }

  function syncNotifications(s) {
    const list = s.notifications || [];
    for (const n of list) {
      if (n.seq > seenNotifSeq) {
        seenNotifSeq = n.seq;
        renderNotificationToast(n);
      }
    }
  }

  function onState(s) {
    currentState = s;
    const badge = Engine.getBadge(s);
    badgePill.textContent = badge.text;
    badgePill.hidden = !badge.text;
    badgePill.style.backgroundColor = badge.color;
    extBtn.title = badge.title;

    speedBtn.textContent = s.timeScale === 60 ? 'Speed: 60× Fast' : 'Speed: 1× Real';
    skipBtn.disabled = !['study', 'away', 'warning', 'break', 'return'].includes(s.phase);

    renderBanner(s);
    syncNotifications(s);
  }

  function handleNavDetail(detail) {
    if (!detail || detail.type !== 'study-city-ext-nav') return;
    if (!pinCheck.checked) setPopupOpen(false);
    if (detail.target === 'city') {
      selectTab('city');
    } else if (detail.target === 'study') {
      const targetKey = detail.host === 'canvas.aut.ac.nz' ? 'canvas' : 'docs';
      selectTab(targetKey);
    }
  }

  window.addEventListener('study-city-ext-nav', e => handleNavDetail(e.detail));
  window.addEventListener('message', e => {
    if (e.origin === window.location.origin && e.data?.type === 'study-city-ext-nav') {
      handleNavDetail(e.data);
    }
  });

  Runtime.subscribe(onState);
  Runtime.getState().then(s => {
    seenNotifSeq = Math.max(0, ...(s.notifications || []).map(n => n.seq || 0));
    onState(s);
  });
})();
