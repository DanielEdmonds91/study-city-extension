'use strict';

(() => {
  const T = window.FIGMA_TEMPLATES;
  const BgEngine = window.StudyCityBgEngine;
  const Runtime = window.StudyCityRuntime;

  const surface = document.getElementById('screenSurface');
  const stage = document.getElementById('stage');
  const cityFrame = document.getElementById('cityFrame');
  const popups = document.getElementById('popupLayer');

  const isEmbedded = window.parent !== window;
  document.documentElement.classList.toggle('is-embedded-popup', isEmbedded);

  const {
    screenKeys,
    initialState,
    durationPresets,
    validDuration,
    parseCustomDuration
  } = StudyCityControllers.appState();

  const s = Object.assign(initialState(), {
    activeHost: 'docs.google.com',
    lastStudyHost: 'docs.google.com',
    citySnapshot: null
  });

  const resetButton = { disabled: false };
  const noop = () => {};

  const all = (name, root = surface) => [...root.querySelectorAll('[data-name]')].filter(e => e.dataset.name === name);
  const one = (name, root = surface) => all(name, root)[0];
  const named = (part, root = surface) => [...root.querySelectorAll('[data-name]')].filter(e => e.dataset.name.includes(part));
  const dom = key => {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = T[key];
    return wrapper.firstElementChild;
  };
  const label = (e, text) => {
    if (!e) return;
    const p = e.tagName === 'P' ? e : e.querySelector('p');
    if (p) p.textContent = text;
  };
  const game = () => cityFrame.contentWindow?.studyCity;
  const fmt = seconds => `${String(Math.floor(Math.max(0, seconds) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;
  const nextRate = () => Math.min(8, s.rate * 2);

  let cityLoaded = false;
  let cityRestored = false;
  let hydrated = false;
  let applyingRemote = false;
  let renderStatePrev = null;
  let lastCityJson = '';
  let inFlightCommits = 0;
  let latestRemoteState = null;

  function buildPatch() {
    const snap = game()?.exportState?.() || s.citySnapshot || null;
    if (snap) s.citySnapshot = snap;
    return {
      state: s.state,
      panelOpen: true,
      tutorial: s.tutorial,
      studyDuration: s.studyDuration,
      breakDuration: s.breakDuration,
      studyCustom: s.studyCustom,
      breakCustom: s.breakCustom,
      studyDraft: s.studyDraft,
      breakDraft: s.breakDraft,
      studyLeft: s.studyLeft,
      breakLeft: s.breakLeft,
      reminderLeft: s.reminderLeft,
      awayLeft: s.awayLeft,
      rate: s.rate,
      earned: s.earned,
      lastEarned: s.lastEarned,
      cityFrom: s.cityFrom,
      cityIntroPending: s.cityIntroPending,
      cityIntroStarted: s.cityIntroStarted,
      cityIntroComplete: s.cityIntroComplete,
      tutorialRewardClaimed: s.tutorialRewardClaimed,
      pendingReward: s.pendingReward,
      studyCompletionNotice: s.studyCompletionNotice,
      bricksExplained: s.bricksExplained,
      plotExplained: s.plotExplained,
      constructionExplained: s.constructionExplained,
      roadExplained: s.roadExplained,
      cityTutorialStep: s.cityTutorialStep,
      studyVariant: s.studyVariant,
      websites: [...(s.websites || [])],
      counted: [...(s.counted || [])],
      balance: snap ? snap.bricks : s.balance,
      infinite: snap ? !!snap.infiniteBricks : !!s.infinite,
      notes: s.notes,
      citySnapshot: snap
    };
  }

  function scheduleSave(appliedDelta = 0, appliedCompletions = 0) {
    if (!hydrated || applyingRemote) return Promise.resolve();
    inFlightCommits += 1;
    return Runtime.commitState(buildPatch(), appliedDelta, appliedCompletions)
      .then(res => {
        if (res) latestRemoteState = res;
        return res;
      })
      .finally(() => {
        inFlightCommits = Math.max(0, inFlightCommits - 1);
      });
  }

  function syncPopupDimensions() {
    const isCity = s.state === 'City';
    const w = isCity ? 720 : 400;
    const h = 600;
    document.body.classList.toggle('is-city-panel', isCity);
    Runtime.resizePopup(w, h);
    stage.dataset.stageWidth = String(stage.clientWidth || w);
    stage.dataset.stageHeight = String(stage.clientHeight || h);
  }

  const studyMotion = StudyCityControllers.studyMotion({
    s,
    isStudyPage: () => BgEngine.isStudyHost(s, s.activeHost),
    isResetting: () => false
  });

  const studyNotification = { sync: noop, position: noop, dismiss: noop };

  const rewards = StudyCityControllers.rewards({
    s,
    game,
    stage,
    surface,
    cityFrame,
    getPanel: () => view.panel,
    render: (...args) => render(...args)
  });

  const tutorial = StudyCityControllers.cityTutorial({
    s,
    game,
    stage,
    surface,
    cityFrame,
    named,
    getPanel: () => view.panel,
    isLoaded: () => cityLoaded,
    render: (...args) => render(...args),
    onComplete: () => {
      rewards.tutorialComplete();
      scheduleSave();
    }
  });

  // Minimal adapter replacing simulated Chrome page navigation hooks with real Extension tab & host controls.
  function browserContent() {
    const empty = document.createElement('div');
    empty.dataset.name = 'Google Chrome · web content';
    empty.style.display = 'none';
    return empty;
  }

  function setupBrowser() {}

  const setup = StudyCityControllers.setupControls({
    s,
    surface,
    one,
    all,
    named,
    label,
    document,
    getPanel: () => view.panel,
    dom,
    parseCustomDuration,
    durationPresets,
    validDuration,
    scheduleSave: () => scheduleSave(),
    render: (...args) => render(...args),
    navigate: noop,
    route: (...args) => route(...args),
    startStudy: () => session.startConfiguredStudy()
  });

  const view = StudyCityControllers.appView({
    s,
    T,
    surface,
    cityFrame,
    one,
    all,
    named,
    dom,
    label,
    game,
    screenKeys,
    fmt,
    nextRate,
    captureNotes: noop,
    browserContent,
    setupBrowser,
    setupInputs: () => setup.setupInputs(),
    renderPopup: noop,
    scheduleSave: () => scheduleSave(),
    renderBricksGuide: () => {
      tutorial.renderBricksGuide();
      rewards.sync();
    },
    getDisplayBalance: () => rewards.displayBalance(),
    studyMotion,
    studyNotification
  });

  function render(...args) {
    syncPopupDimensions();
    view.render(...args);
    if (!view.panel) return;
    if (s.state === 'Onboarding') {
      const preview = view.panel.querySelector('.onboarding-city-preview');
      const content = one('Content area · fixed action boundary', view.panel);
      if (preview && content && preview.parentElement !== content) {
        content.append(preview);
      }
    }
    // Update dynamic status copy for the user's actual active host.
    if (s.state === 'Study') {
      const host = s.activeHost || s.lastStudyHost || 'this tab';
      if (BgEngine.isStudyHost({ websites: [], counted: s.counted }, host) || s.counted.has(host)) {
        for (const p of view.panel.querySelectorAll('p')) {
          if (p.textContent.includes('This tab counts')) p.textContent = `${host} counts for this study session only.`;
        }
      }
    }
    stage.dataset.stageWidth = String(stage.clientWidth || (s.state === 'City' ? 720 : 400));
    stage.dataset.stageHeight = String(stage.clientHeight || 600);
    rewards.position();
    tutorial.positionBricksGuide();
  }

  function update() {
    view.update();
  }

  function route(state, open = true) {
    s.state = state;
    s.panelOpen = open;
    render(false);
    scheduleSave();
  }

  const session = StudyCityControllers.studySession({
    s,
    game,
    nextRate,
    route,
    captureNotes: noop,
    render: (...args) => render(...args),
    update: () => update(),
    isStudyPage: () => BgEngine.isStudyHost(s, s.activeHost),
    isResetting: () => false,
    onStudyComplete: amount => {
      rewards.studyComplete(amount);
      scheduleSave();
    }
  });

  function handleExtensionMinimise() {
    if (s.state === 'Return' && BgEngine.isStudyHost(s, s.activeHost)) {
      s.tutorial = false;
      session.resumeStudy(true, true);
      scheduleSave();
      Runtime.closePopup();
      return;
    }
    s.tutorial = false;
    s.panelOpen = true;
    scheduleSave();
    Runtime.closePopup();
  }

  function click(e) {
    const t = e.target.closest('[data-name],button,[role="button"],[data-format]');
    if (!t) return;
    const chain = [];
    for (let p = e.target; p && p !== stage; p = p.parentElement) chain.push(p);
    const has = name => chain.some(p => p.dataset?.name === name),
      contains = part => chain.some(p => p.dataset?.name?.includes(part));

    if (s.pendingReward && s.state === 'City' && s.panelOpen) {
      if (has('Reward continue')) {
        rewards.dismiss();
        scheduleSave();
      }
      return;
    }
    if (tutorial.handleClick(has)) {
      scheduleSave();
      return;
    }
    if (has('Close explainer')) {
      s.tutorial = false;
      render(false);
      scheduleSave();
      return;
    }
    if (has('Backdrop · click keeps explainer open') || has('First-time explanation')) return;
    if (has('First-time explainer · magnified Minimise with glow') || has('Minimise') || has('V5 minimise')) {
      handleExtensionMinimise();
      return;
    }
    if (s.state === 'Onboarding' && has('Setup')) {
      if (!game()) return;
      if (!s.cityIntroStarted) {
        game().prepareStarterPurchase();
        game().creditBricks(60);
        s.cityIntroStarted = true;
      } else if (!s.plotExplained && game().prepareStarterPurchase()) {
        game().creditBricks(20);
      }
      const starterSnap = game().exportState();
      s.balance = starterSnap.bricks;
      s.citySnapshot = starterSnap;
      lastCityJson = JSON.stringify(starterSnap);
      s.cityFrom = 'Intro';
      if (s.bricksExplained && s.plotExplained && !starterSnap.cells[tutorial.guideStartPlot()].pending && !starterSnap.cells[tutorial.guideStartPlot()].building) {
        game().select(tutorial.guideStartPlot());
      }
      route('City');
      return;
    }
    if (setup.handleClick({ has, contains, chain })) {
      if (s.state === 'Study' && !BgEngine.isStudyHost(s, s.activeHost)) {
        Runtime.returnToStudyTab();
      }
      scheduleSave();
      return;
    }
    if (has('Ver 5/02 Buttons and inputs/Screen actions/Recover') || (s.state === 'Return' && has('Return'))) {
      if (['Away', 'Warning', 'Paused'].includes(s.state)) {
        s.studyVariant = s.rate > 1 ? 'resumedBoosted' : 'resumed1';
        s.state = 'Study';
        s.panelOpen = true;
        scheduleSave();
        Runtime.returnToStudyTab();
        Runtime.closePopup();
        return;
      }
      if (s.state === 'Return') {
        session.resumeStudy(true, true);
        scheduleSave();
        if (!BgEngine.isStudyHost(s, s.activeHost)) {
          Runtime.returnToStudyTab();
          Runtime.closePopup();
        }
        return;
      }
    }
    if (has('Ver 5/02 Buttons and inputs/Screen actions/Count')) {
      if (s.activeHost && s.activeHost !== 'study-city') s.counted.add(s.activeHost);
      s.studyVariant = s.rate > 1 ? 'resumedBoosted' : 'resumed1';
      s.state = 'Study';
      render(false);
      scheduleSave();
      return;
    }
    if (s.state === 'City' && has('Done')) {
      const wasBreakReturn = ['Break', 'Return', 'Extended'].includes(s.cityFrom);
      const handled = session.handleClick({ has, contains });
      if (handled && wasBreakReturn && s.state === 'Study') {
        scheduleSave();
        if (!BgEngine.isStudyHost(s, s.activeHost)) {
          Runtime.returnToStudyTab();
          Runtime.closePopup();
        }
        return;
      }
      scheduleSave();
      return;
    }
    if (session.handleClick({ has, contains })) {
      scheduleSave();
    }
  }

  stage.addEventListener('click', click);

  function applyRemoteState(remote) {
    if (!remote) return;
    latestRemoteState = remote;
    applyingRemote = true;
    try {
      const prevState = s.state;
      const prevFrom = s.cityFrom;
      const prevRate = s.rate;

      for (const key of [
        'state', 'tutorial', 'studyDuration', 'breakDuration', 'studyCustom', 'breakCustom',
        'studyDraft', 'breakDraft', 'studyLeft', 'breakLeft', 'reminderLeft', 'awayLeft',
        'rate', 'earned', 'lastEarned', 'cityFrom', 'cityIntroPending', 'cityIntroStarted',
        'cityIntroComplete', 'tutorialRewardClaimed', 'pendingReward', 'studyCompletionNotice',
        'bricksExplained', 'plotExplained', 'constructionExplained', 'roadExplained',
        'cityTutorialStep', 'studyVariant', 'balance', 'infinite', 'notes', 'activeHost',
        'lastStudyHost', 'citySnapshot'
      ]) {
        if (remote[key] !== undefined) s[key] = remote[key];
      }
      s.panelOpen = true;
      s.websites = Array.isArray(remote.websites) ? [...remote.websites] : [];
      s.counted = new Set(Array.isArray(remote.counted) ? remote.counted : []);

      let appliedDelta = 0;
      let appliedCompletions = 0;
      if (cityLoaded && game()) {
        const hasValidSnap = !!(remote.citySnapshot && Array.isArray(remote.citySnapshot.cells));
        if (hasValidSnap) {
          const curJson = JSON.stringify(game().exportState());
          const remJson = JSON.stringify(remote.citySnapshot);
          if (!cityRestored || curJson !== remJson) {
            game().restoreState(remote.citySnapshot);
          }
          cityRestored = true;
        } else if (remote.state === 'Onboarding' && !remote.cityIntroStarted && (cityRestored || game().exportState().bricks !== (remote.balance ?? 20))) {
          game().reset();
          if (Number.isSafeInteger(remote.balance) && remote.balance >= 0) {
            game().setBalance(remote.balance);
          }
          cityRestored = false;
        }
        const delta = Math.max(0, Number(remote.pendingBricksDelta) || 0);
        const completions = Math.max(0, Number(remote.pendingBlockCompletions) || 0);
        if (delta > 0) {
          game().creditBricks(delta);
          appliedDelta = delta;
        }
        if (completions > 0) {
          game().completeStudyBlock();
          appliedCompletions = completions;
        }
        const afterSnap = game().exportState();
        s.citySnapshot = afterSnap;
        lastCityJson = JSON.stringify(afterSnap);
      }

      hydrated = true;

      if (appliedDelta > 0 || appliedCompletions > 0) {
        applyingRemote = false;
        scheduleSave(appliedDelta, appliedCompletions);
        applyingRemote = true;
      }

      if (prevState !== s.state || prevFrom !== s.cityFrom || prevRate !== s.rate || renderStatePrev === null) {
        renderStatePrev = s.state;
        render(false);
      } else {
        update();
      }
    } finally {
      applyingRemote = false;
    }
  }

  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== cityFrame.contentWindow) return;
    if (event.data?.type === 'study-city-ready') {
      cityLoaded = true;
      renderStatePrev = null;
      Runtime.getState().then(applyRemoteState);
    } else if (event.data?.type === 'study-city-change') {
      if (hydrated && !applyingRemote) {
        const exported = game()?.exportState?.();
        if (exported) {
          const json = JSON.stringify(exported);
          if (json !== lastCityJson) {
            lastCityJson = json;
            s.citySnapshot = exported;
            scheduleSave();
          }
        }
      }
      update();
    } else if (event.data?.type === 'study-city-camera') {
      tutorial.positionBricksGuide();
    } else if (event.data?.type === 'study-city-open-tab') {
      scheduleSave();
      Runtime.openCityTab();
      Runtime.closePopup();
    }
  });

  let prevStageW = 0;
  let prevStageH = 0;
  function handleStageResize() {
    const w = stage.clientWidth || (s.state === 'City' ? 720 : 400);
    const h = stage.clientHeight || 600;
    if (w === prevStageW && h === prevStageH) return;
    prevStageW = w;
    prevStageH = h;
    stage.dataset.stageWidth = String(w);
    stage.dataset.stageHeight = String(h);
    if (document.getElementById('bricksGuide')) {
      tutorial.renderBricksGuide();
      tutorial.positionBricksGuide();
    }
    rewards.position();
  }

  addEventListener('resize', handleStageResize);
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(handleStageResize).observe(stage);
  }

  cityFrame.addEventListener('load', () => {
    cityLoaded = true;
    renderStatePrev = null;
    Runtime.getState().then(applyRemoteState);
  });

  Runtime.subscribe(remote => {
    if (inFlightCommits > 0) return;
    applyRemoteState(remote);
  });
  Runtime.getState().then(applyRemoteState);

  setInterval(() => {
    if (!hydrated || applyingRemote || inFlightCommits > 0 || !latestRemoteState) return;
    const isTickingPhase =
      ['Study', 'Break', 'Away', 'Warning', 'Return'].includes(s.state) ||
      (s.state === 'City' && ['Break', 'Return'].includes(s.cityFrom));
    if (!isTickingPhase) return;
    const ticked = BgEngine.sync(latestRemoteState, Date.now());
    if (
      ticked.state !== latestRemoteState.state ||
      ticked.cityFrom !== latestRemoteState.cityFrom ||
      ticked.balance !== latestRemoteState.balance
    ) {
      Runtime.getState().then(applyRemoteState);
      return;
    }
    s.studyLeft = ticked.studyLeft;
    s.breakLeft = ticked.breakLeft;
    s.awayLeft = ticked.awayLeft;
    s.reminderLeft = ticked.reminderLeft;
    s.earned = ticked.earned;
    update();
  }, 1000);
})();
