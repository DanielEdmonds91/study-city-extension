'use strict';

(() => {
  const Engine = window.StudyCityEngine;
  const Runtime = window.StudyCityRuntime;

  const phasePill = document.getElementById('cityPhasePill');
  const timerEl = document.getElementById('cityTimerValue');
  const primaryBtn = document.getElementById('cityPrimaryAction');
  const devToggle = document.getElementById('cityDevToggle');
  const devPopover = document.getElementById('cityDevPopover');
  const rewardToast = document.getElementById('cityRewardToast');
  const rewardTitle = document.getElementById('cityRewardTitle');
  const rewardSub = document.getElementById('cityRewardSubtitle');
  const rewardDismiss = document.getElementById('cityRewardDismiss');
  const infiniteCheck = document.getElementById('infiniteBricks');
  const welcomeEl = document.getElementById('cityWelcome');

  let bootstrapped = false;
  let applyingRemote = false;
  let hadSavedSnapshot = false;
  let latestState = null;

  devToggle.addEventListener('click', () => {
    const open = devPopover.hidden;
    devPopover.hidden = !open;
    devToggle.setAttribute('aria-expanded', String(open));
  });

  document.addEventListener('click', e => {
    if (!devPopover.hidden && !devPopover.contains(e.target) && e.target !== devToggle) {
      devPopover.hidden = true;
      devToggle.setAttribute('aria-expanded', 'false');
    }
  });

  rewardDismiss.addEventListener('click', () => {
    rewardToast.hidden = true;
    Runtime.dispatch({ type: 'DISMISS_REWARD' });
  });

  primaryBtn.addEventListener('click', async () => {
    const s = latestState || await Runtime.getState();
    if (['break', 'return', 'extended'].includes(s.phase)) {
      await Runtime.returnToStudyTab();
    } else if (['study', 'away', 'warning', 'paused'].includes(s.phase)) {
      await Runtime.returnToStudyTab();
    } else if (s.phase === 'onboarding') {
      await Runtime.dispatch({ type: 'GO_SETUP' });
      await Runtime.dispatch({ type: 'START_STUDY' });
      await Runtime.returnToStudyTab();
    } else {
      await Runtime.dispatch({ type: 'START_STUDY' });
      await Runtime.returnToStudyTab();
    }
  });

  function updateHeaderUI(s) {
    latestState = s;
    const nextR = Math.min(Engine.MAX_RATE, (s.rate || 1) * 2);

    phasePill.className = 'sc-pill';
    if (s.phase === 'break') {
      phasePill.textContent = 'Break running';
      phasePill.classList.add('city-phase-break');
      timerEl.textContent = Engine.formatTimer(s.remainingMs);
      primaryBtn.textContent = `Return to study · ${nextR}×`;
    } else if (s.phase === 'return') {
      phasePill.textContent = `Return for ${nextR}×`;
      phasePill.classList.add('city-phase-return');
      timerEl.textContent = Engine.formatTimer(s.remainingMs);
      primaryBtn.textContent = `Return to study · ${nextR}×`;
    } else if (s.phase === 'extended') {
      phasePill.textContent = 'Break extended';
      timerEl.textContent = '00:00';
      primaryBtn.textContent = 'Resume studying · 1×';
    } else if (s.phase === 'study') {
      phasePill.textContent = `Studying · ${s.rate}×`;
      phasePill.classList.add('city-phase-study');
      timerEl.textContent = Engine.formatTimer(s.remainingMs);
      primaryBtn.textContent = 'Back to study tab';
    } else if (['away', 'warning', 'paused'].includes(s.phase)) {
      phasePill.textContent = s.phase === 'paused' ? 'Study paused' : 'Off study tab';
      phasePill.classList.add('city-phase-away');
      timerEl.textContent = s.phase === 'paused' ? Engine.formatTimer(s.studyRemainingMs) : Engine.formatTimer(s.remainingMs);
      primaryBtn.textContent = 'Back to study tab';
    } else {
      phasePill.textContent = 'Ready to build';
      timerEl.textContent = `${s.studyDuration}:00`;
      primaryBtn.textContent = 'Start studying';
    }

    if (s.pendingReward) {
      rewardTitle.textContent = 'Study block complete!';
      rewardSub.textContent = `+${s.pendingReward.amount} bricks earned — any road-connected plans are built.`;
      rewardToast.hidden = false;
    } else {
      rewardToast.hidden = true;
    }

    if (welcomeEl) {
      welcomeEl.hidden = s.blocksCompleted > 0 || (s.citySnapshot?.cells?.filter(c => c.building || c.pending).length > 0);
    }
  }

  let syncChain = Promise.resolve();

  function syncWithGame(initialS) {
    syncChain = syncChain.then(async () => {
      const g = window.studyCity;
      if (!g) return;
      const s = await Runtime.getState();

      if (!bootstrapped) {
        bootstrapped = true;
        applyingRemote = true;
        try {
          if (s.citySnapshot) {
            g.restoreState(s.citySnapshot);
            hadSavedSnapshot = true;
            if (infiniteCheck) infiniteCheck.checked = !!s.infinite;
          }
          const delta = Math.max(0, Number(s.pendingBricksDelta) || 0);
          const completions = Math.max(0, Number(s.pendingBlockCompletions) || 0);
          if (delta > 0) g.creditBricks(delta);
          if (completions > 0) g.completeStudyBlock();
          const snap = g.exportState();
          if (delta > 0 || completions > 0 || !s.citySnapshot) {
            await Runtime.dispatch({
              type: 'CITY_SYNC',
              snapshot: snap,
              appliedDelta: delta,
              appliedCompletions: completions
            });
          }
        } finally {
          applyingRemote = false;
        }
        return;
      }

      // Handle external RESET_ALL while City tab is open.
      if (hadSavedSnapshot && !s.citySnapshot && s.phase === 'onboarding') {
        hadSavedSnapshot = false;
        applyingRemote = true;
        try {
          g.reset();
          if (infiniteCheck) infiniteCheck.checked = false;
          const snap = g.exportState();
          await Runtime.dispatch({
            type: 'CITY_SYNC',
            snapshot: snap,
            appliedDelta: 0,
            appliedCompletions: 0
          });
        } finally {
          applyingRemote = false;
        }
        return;
      }

      const delta = Math.max(0, Number(s.pendingBricksDelta) || 0);
      const completions = Math.max(0, Number(s.pendingBlockCompletions) || 0);
      if (delta > 0 || completions > 0) {
        applyingRemote = true;
        try {
          if (delta > 0) g.creditBricks(delta);
          if (completions > 0) g.completeStudyBlock();
          const snap = g.exportState();
          hadSavedSnapshot = true;
          await Runtime.dispatch({
            type: 'CITY_SYNC',
            snapshot: snap,
            appliedDelta: delta,
            appliedCompletions: completions
          });
        } finally {
          applyingRemote = false;
        }
      }
    }).catch(() => {});
    return syncChain;
  }

  let syncPending = false;
  window.addEventListener('study-city-local-change', () => {
    if (applyingRemote || !bootstrapped || syncPending || !window.studyCity) return;
    syncPending = true;
    queueMicrotask(() => {
      syncPending = false;
      if (applyingRemote || !window.studyCity) return;
      hadSavedSnapshot = true;
      const snap = window.studyCity.exportState();
      syncChain = syncChain.then(() => Runtime.dispatch({
        type: 'CITY_SYNC',
        snapshot: snap,
        appliedDelta: 0,
        appliedCompletions: 0
      })).catch(() => {});
    });
  });

  function onState(s) {
    updateHeaderUI(s);
    syncWithGame(s);
  }

  Runtime.subscribe(onState);
  Runtime.getState().then(onState);
})();
