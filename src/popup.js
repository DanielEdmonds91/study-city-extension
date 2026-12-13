'use strict';

(() => {
  const Engine = window.StudyCityEngine;
  const Runtime = window.StudyCityRuntime;

  const bodyEl = document.getElementById('popupBody');
  const bricksCountEl = document.getElementById('popupBricksCount');
  const cityBtnEl = document.getElementById('popupCityBtn');

  let currentState = null;
  let renderedSignature = '';
  let liveRefs = {};
  let motion = null;

  cityBtnEl.addEventListener('click', () => {
    Runtime.openCityTab();
  });

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clearMotion() {
    if (motion) {
      motion.destroy();
      motion = null;
    }
  }

  function updateHeader(s) {
    bricksCountEl.textContent = s.infinite ? '∞' : String(s.bricksBalance ?? 180);
  }

  function viewSignature(s) {
    const sites = (s.websites || []).join(',');
    const allowed = (s.sessionAllowedHosts || []).join(',');
    const canQuickAdd = !!(s.activeHost && s.activeHost !== 'study-city' && !Engine.isStudyHost(s, s.activeHost));
    const rewardFlag = s.pendingReward ? String(s.pendingReward.amount) : 'none';
    return [s.phase, s.activeHost, sites, allowed, canQuickAdd, s.rate, s.studyDuration, s.breakDuration, rewardFlag].join('|');
  }

  function mountStudyMotion(studyCard, s) {
    clearMotion();
    if (!window.StudyCityControllers?.studyMotion) return;
    motion = window.StudyCityControllers.studyMotion({
      s: {
        get state() { return currentState?.phase === 'study' ? 'Study' : 'Other'; },
        get panelOpen() { return true; },
        get studyLeft() { return Math.ceil((currentState?.remainingMs || 0) / 1000); },
        get rate() { return currentState?.rate || 1; }
      },
      isStudyPage: () => currentState?.phase === 'study',
      isResetting: () => false
    });
    motion.mount(studyCard, bodyEl);
  }

  function renderOnboarding(s) {
    const title = el('h1', 'popup-title sc-heading', 'Build a city while you study');
    const copy = el('p', 'popup-copy', 'Designed for real Chrome limits: your timer & controls live cleanly in this popup, while your city opens in a full browser tab.');
    const preview = el('div', 'popup-preview');
    const img = el('img');
    img.src = 'assets/city-preview.svg';
    img.alt = 'Isometric Study City neighbourhood preview';
    preview.append(img);

    const steps = el('div', 'popup-steps');
    for (const [icon, text] of [
      ['assets/bricks.svg', 'Earn bricks on study tabs'],
      ['assets/keyword-plot.svg', 'Build in your City tab'],
      ['assets/tutorial-study-book.svg', 'Study finishes builds']
    ]) {
      const card = el('div', 'popup-step');
      const pic = el('img');
      pic.src = icon;
      pic.alt = '';
      pic.setAttribute('aria-hidden', 'true');
      card.append(pic, el('span', '', text));
      steps.append(card);
    }

    const actions = el('div', 'popup-actions');
    const setupBtn = el('button', 'sc-btn sc-btn-primary', 'Set up study session');
    setupBtn.type = 'button';
    setupBtn.dataset.popupAction = 'go-setup';
    setupBtn.addEventListener('click', () => Runtime.dispatch({ type: 'GO_SETUP' }));

    const exploreBtn = el('button', 'sc-btn sc-btn-secondary', 'Explore City tab ↗');
    exploreBtn.type = 'button';
    exploreBtn.addEventListener('click', () => Runtime.openCityTab());

    actions.append(setupBtn, exploreBtn);
    bodyEl.append(title, copy, preview, steps, actions);
  }

  function renderSetup(s) {
    const title = el('h1', 'popup-title sc-heading', 'Study setup');

    const sitesWrap = el('div');
    sitesWrap.append(el('p', 'popup-section-label', 'Study websites (active tabs that earn bricks)'));
    const inputRow = el('div', 'popup-input-row');
    const input = el('input', 'popup-input');
    input.type = 'text';
    input.placeholder = 'e.g. docs.google.com or notion.so';
    input.setAttribute('aria-label', 'Add a study website');
    const addBtn = el('button', 'sc-btn sc-btn-secondary', 'Add');
    addBtn.type = 'button';
    addBtn.style.minHeight = '34px';
    const err = el('p', 'popup-error');
    err.hidden = true;

    const submitHost = async () => {
      const clean = Engine.normalizeHost(input.value);
      if (!clean) {
        err.textContent = 'Enter a valid website host like canvas.aut.ac.nz';
        err.hidden = false;
        return;
      }
      err.hidden = true;
      input.value = '';
      await Runtime.dispatch({ type: 'ADD_WEBSITE', host: clean });
    };
    addBtn.addEventListener('click', submitHost);
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitHost();
      }
    });
    inputRow.append(input, addBtn);
    sitesWrap.append(inputRow, err);

    if (s.activeHost && s.activeHost !== 'study-city' && !Engine.isStudyHost(s, s.activeHost)) {
      const quickBtn = el('button', 'popup-chip-add', `+ Add current tab (${s.activeHost})`);
      quickBtn.type = 'button';
      quickBtn.style.marginTop = '6px';
      quickBtn.addEventListener('click', () => Runtime.dispatch({ type: 'ADD_WEBSITE', host: s.activeHost }));
      sitesWrap.append(quickBtn);
    }

    const chips = el('div', 'popup-chips');
    chips.style.marginTop = '6px';
    for (const host of s.websites || []) {
      const chip = el('span', 'popup-chip');
      chip.append(el('span', '', host));
      const rm = el('button', '', '×');
      rm.type = 'button';
      rm.setAttribute('aria-label', `Remove ${host}`);
      rm.addEventListener('click', () => Runtime.dispatch({ type: 'REMOVE_WEBSITE', host }));
      chip.append(rm);
      chips.append(chip);
    }
    sitesWrap.append(chips);

    const buildDurationGroup = (labelText, field, presets, currentVal, min, max) => {
      const box = el('div');
      box.append(el('p', 'popup-section-label', labelText));
      const grid = el('div', 'popup-duration-grid');
      for (const mins of presets) {
        const btn = el('button', 'popup-choice', `${mins}m`);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(currentVal === mins));
        btn.addEventListener('click', () => Runtime.dispatch({ type: 'SET_DURATIONS', [field]: mins }));
        grid.append(btn);
      }
      const custom = el('input', 'popup-custom-input');
      custom.type = 'number';
      custom.min = String(min);
      custom.max = String(max);
      custom.placeholder = 'Custom';
      custom.setAttribute('aria-label', `${labelText} custom minutes`);
      if (!presets.includes(currentVal)) custom.value = String(currentVal);
      custom.addEventListener('change', () => {
        const val = Number(custom.value);
        if (Number.isFinite(val) && val >= min && val <= max) {
          Runtime.dispatch({ type: 'SET_DURATIONS', [field]: val });
        }
      });
      grid.append(custom);
      box.append(grid);
      return box;
    };

    const studyGroup = buildDurationGroup('Study block', 'studyDuration', [15, 25, 45], s.studyDuration, 1, 180);
    const breakGroup = buildDurationGroup('City break', 'breakDuration', [5, 10, 15], s.breakDuration, 1, 60);

    const actions = el('div', 'popup-actions');
    const startBtn = el('button', 'sc-btn sc-btn-primary', 'Start studying');
    startBtn.type = 'button';
    startBtn.id = 'popupStartStudy';
    startBtn.disabled = !(s.websites && s.websites.length);
    startBtn.addEventListener('click', () => Runtime.dispatch({ type: 'START_STUDY' }));
    if (!(s.websites && s.websites.length)) {
      actions.append(el('p', 'popup-error', 'Add at least one study website to begin.'));
    }
    actions.append(startBtn);

    bodyEl.append(title, sitesWrap, studyGroup, breakGroup, actions);
  }

  function renderStudy(s) {
    const card = el('section', 'popup-card popup-card--study');
    const row = el('div', 'popup-card-row');
    const left = el('div');
    const pill = el('span', 'popup-status-pill', `Studying · ${s.rate}× rate`);
    const timer = el('p', 'popup-timer', Engine.formatTimer(s.remainingMs));
    timer.style.marginTop = '6px';
    const rateCopy = el('p', 'popup-copy', `${10 * s.rate} bricks / study min`);
    const earnedCopy = el('p', 'popup-copy', `+${s.earnedThisSession} earned this block`);
    left.append(pill, timer, rateCopy, earnedCopy);

    const motionHost = el('div', 'popup-motion-slot');
    motionHost.dataset.name = 'Study/Earning now';
    row.append(left, motionHost);
    card.append(row);

    const verifiedHost = s.activeHost && Engine.isStudyHost(s, s.activeHost) ? s.activeHost : (s.lastStudyHost || s.websites[0]);
    const hostBadge = el('div', 'popup-host-badge', `✓ ${verifiedHost} counts for study`);
    const note = el('p', 'popup-copy', 'This popup closes when you click back to your notes—Study City keeps running in the background.');

    const actions = el('div', 'popup-actions');
    const cityBtn = el('button', 'sc-btn sc-btn-secondary', 'Open City tab ↗');
    cityBtn.type = 'button';
    cityBtn.addEventListener('click', () => Runtime.openCityTab());
    const endBtn = el('button', 'sc-btn sc-btn-quiet', 'End study session');
    endBtn.type = 'button';
    endBtn.addEventListener('click', () => Runtime.dispatch({ type: 'END_SESSION' }));
    actions.append(cityBtn, endBtn);

    bodyEl.append(card, hostBadge, note, actions);
    liveRefs = { timer, earnedCopy };
    mountStudyMotion(card, s);
  }

  function renderDistraction(s) {
    const isWarning = s.phase === 'warning';
    const isPaused = s.phase === 'paused';
    const card = el('section', `popup-card ${isWarning ? 'popup-card--warning' : isPaused ? '' : 'popup-card--away'}`);
    const pillClass = isWarning ? 'popup-status-pill--warning' : isPaused ? 'popup-status-pill--paused' : 'popup-status-pill--away';
    const pillText = isWarning
      ? (s.rate > 1 ? `Keep your ${s.rate}× rate!` : 'Study pausing soon')
      : isPaused ? 'Study paused' : 'Off study list';
    const pill = el('span', `popup-status-pill ${pillClass}`, pillText);
    pill.style.alignSelf = 'flex-start';

    const hostName = s.activeHost === 'study-city' ? 'Your City tab' : (s.activeHost || 'This tab');
    const title = el('h2', 'popup-title sc-heading', `${hostName} isn't on your study list`);
    title.style.fontSize = '16px';
    title.style.lineHeight = '22px';

    const timer = el('p', 'popup-timer', isPaused ? Engine.formatTimer(s.studyRemainingMs) : Engine.formatTimer(s.remainingMs));
    const sub = el('p', 'popup-copy', isPaused
      ? `Study time paused (${Engine.formatTimer(s.studyRemainingMs)} remaining). Return to your study tab to earn again.`
      : isWarning
        ? (s.rate > 1 ? `Return within this countdown to keep your ${s.rate}× bonus.` : 'Return before countdown ends or studying pauses.')
        : 'Grace countdown before your study session pauses.');

    card.append(pill, title, timer, sub);

    const actions = el('div', 'popup-actions');
    const backBtn = el('button', 'sc-btn sc-btn-primary', 'Return to study tab');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => Runtime.returnToStudyTab());
    actions.append(backBtn);

    if (s.activeHost && s.activeHost !== 'study-city' && !Engine.isStudyHost(s, s.activeHost)) {
      const allowBtn = el('button', 'sc-btn sc-btn-secondary', `Count ${s.activeHost} for this session`);
      allowBtn.type = 'button';
      allowBtn.addEventListener('click', () => Runtime.dispatch({ type: 'ALLOW_HOST_FOR_SESSION', host: s.activeHost }));
      actions.append(allowBtn);
    }
    if (!isPaused) {
      const pauseBtn = el('button', 'sc-btn sc-btn-quiet', s.rate > 1 ? 'Keep browsing · reset to 1×' : 'Keep browsing · pause study');
      pauseBtn.type = 'button';
      pauseBtn.addEventListener('click', () => Runtime.dispatch({ type: 'KEEP_BROWSING' }));
      actions.append(pauseBtn);
    }
    const endBtn = el('button', 'sc-btn sc-btn-quiet', 'End study session');
    endBtn.type = 'button';
    endBtn.addEventListener('click', () => Runtime.dispatch({ type: 'END_SESSION' }));
    actions.append(endBtn);

    bodyEl.append(card, actions);
    liveRefs = { timer, isPaused };
  }

  function renderBreak(s) {
    const isReturn = s.phase === 'return';
    const isExtended = s.phase === 'extended';
    const nextRate = Math.min(Engine.MAX_RATE, (s.rate || 1) * 2);

    if (s.pendingReward) {
      const note = el('div', 'popup-reward-note', `Study block complete! +${s.pendingReward.amount} bricks earned — open your City tab to build.`);
      bodyEl.append(note);
    }

    const card = el('section', `popup-card ${isReturn ? 'popup-card--study' : isExtended ? '' : 'popup-card--break'}`);
    const pillClass = isReturn ? '' : isExtended ? 'popup-status-pill--paused' : 'popup-status-pill--break';
    const pillText = isReturn
      ? `Break finished · Return for ${nextRate}×!`
      : isExtended ? 'Break extended · 1× rate' : 'City break running';
    const pill = el('span', `popup-status-pill ${pillClass}`, pillText);
    pill.style.alignSelf = 'flex-start';

    const timer = el('p', 'popup-timer', isExtended ? '00:00' : Engine.formatTimer(s.remainingMs));
    const sub = el('p', 'popup-copy', isReturn
      ? `Return within ${Engine.formatTimer(s.remainingMs)} to double your earning rate to ${10 * nextRate} bricks/min.`
      : isExtended
        ? 'Take your time — returning now starts your next study block at 1×.'
        : 'Spend bricks in your full-screen City tab while your break runs.');

    card.append(pill, timer, sub);

    const actions = el('div', 'popup-actions');
    const cityBtn = el('button', 'sc-btn sc-btn-primary', 'Open City tab ↗');
    cityBtn.type = 'button';
    cityBtn.addEventListener('click', () => Runtime.openCityTab());

    const studyBtn = el('button', `sc-btn ${isReturn ? 'sc-btn-study' : 'sc-btn-secondary'}`, isReturn ? `Return to study · earn ${nextRate}×` : 'Return to study now');
    studyBtn.type = 'button';
    studyBtn.addEventListener('click', () => Runtime.returnToStudyTab());
    actions.append(cityBtn, studyBtn);

    if (isReturn) {
      const extraBtn = el('button', 'sc-btn sc-btn-secondary', '+1 minute to break');
      extraBtn.type = 'button';
      extraBtn.addEventListener('click', () => Runtime.dispatch({ type: 'EXTRA_BREAK_MINUTE' }));
      actions.append(extraBtn);
    }

    const endBtn = el('button', 'sc-btn sc-btn-quiet', 'End study session');
    endBtn.type = 'button';
    endBtn.addEventListener('click', () => Runtime.dispatch({ type: 'END_SESSION' }));
    actions.append(endBtn);

    bodyEl.append(card, actions);
    liveRefs = { timer, isExtended, sub, isReturn, nextRate };
  }

  function renderEnded(s) {
    const title = el('h1', 'popup-title sc-heading', 'Session complete');
    const copy = el('p', 'popup-copy', 'Your bricks and city progress stay saved locally.');
    const grid = el('div', 'popup-summary-grid');
    for (const [val, lbl] of [
      [String(s.blocksCompleted || 0), 'Blocks done'],
      [`+${s.lastEarned || 0}`, 'Last block'],
      [String(s.bricksBalance ?? 180), 'Total bricks']
    ]) {
      const stat = el('div', 'popup-stat');
      stat.append(el('strong', '', val), el('span', '', lbl));
      grid.append(stat);
    }

    const actions = el('div', 'popup-actions');
    const againBtn = el('button', 'sc-btn sc-btn-primary', 'Start new session');
    againBtn.type = 'button';
    againBtn.addEventListener('click', () => Runtime.dispatch({ type: 'GO_SETUP' }));
    const cityBtn = el('button', 'sc-btn sc-btn-secondary', 'Open City tab ↗');
    cityBtn.type = 'button';
    cityBtn.addEventListener('click', () => Runtime.openCityTab());
    actions.append(againBtn, cityBtn);

    bodyEl.append(title, copy, grid, actions);
  }

  function render(s) {
    currentState = s;
    updateHeader(s);
    const sig = viewSignature(s);
    if (sig === renderedSignature) {
      if (s.phase === 'study' && liveRefs.timer) {
        liveRefs.timer.textContent = Engine.formatTimer(s.remainingMs);
        liveRefs.earnedCopy.textContent = `+${s.earnedThisSession} earned this block`;
      } else if (['away', 'warning'].includes(s.phase) && liveRefs.timer) {
        liveRefs.timer.textContent = Engine.formatTimer(s.remainingMs);
      } else if (['break', 'return'].includes(s.phase) && liveRefs.timer) {
        liveRefs.timer.textContent = Engine.formatTimer(s.remainingMs);
        if (liveRefs.isReturn && liveRefs.sub) {
          liveRefs.sub.textContent = `Return within ${Engine.formatTimer(s.remainingMs)} to double your earning rate to ${10 * liveRefs.nextRate} bricks/min.`;
        }
      }
      return;
    }

    renderedSignature = sig;
    liveRefs = {};
    clearMotion();
    bodyEl.replaceChildren();

    if (s.phase === 'onboarding') renderOnboarding(s);
    else if (s.phase === 'setup') renderSetup(s);
    else if (s.phase === 'study') renderStudy(s);
    else if (['away', 'warning', 'paused'].includes(s.phase)) renderDistraction(s);
    else if (['break', 'return', 'extended'].includes(s.phase)) renderBreak(s);
    else renderEnded(s);
  }

  Runtime.subscribe(render);
  Runtime.getState().then(render);
})();
