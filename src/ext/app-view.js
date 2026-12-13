'use strict';

globalThis.StudyCityControllers ??= {};
// Animate only the changing card bounds; keep the browser and its content still.
globalThis.StudyCityControllers.panelTransition = function (before, panel, cityFrame, tutorialActive = false) {
  if (tutorialActive || !before || !panel || panel.hidden || typeof panel.animate !== 'function' ||
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null;
  const after = panel.getBoundingClientRect();
  const scale = after.width / panel.offsetWidth;
  if (!scale || !after.height || !before.width || !before.height) return null;
  const dx = (before.left - after.left) / scale, dy = (before.top - after.top) / scale;
  if (Math.abs(before.width - after.width) + Math.abs(before.height - after.height) + Math.abs(dx) + Math.abs(dy) < 1) return null;
  const options = {duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)'};
  const overflow = panel.style.overflow;
  panel.style.overflow = 'hidden';
  const animation = panel.animate([
    {width: `${before.width / scale}px`, height: `${before.height / scale}px`, transform: `translate(${dx}px, ${dy}px)`},
    {width: `${after.width / scale}px`, height: `${after.height / scale}px`, transform: 'translate(0px, 0px)'}
  ], options);
  let cityAnimation = null;
  if (cityFrame && !cityFrame.hidden && typeof cityFrame.animate === 'function') {
    const city = cityFrame.getBoundingClientRect();
    const inset = [Math.max(0, before.top - city.top), Math.max(0, city.right - before.right),
      Math.max(0, city.bottom - before.bottom), Math.max(0, before.left - city.left)].map(n => `${n / scale}px`).join(' ');
    cityAnimation = cityFrame.animate([{clipPath: `inset(${inset})`}, {clipPath: 'inset(0px 0px 0px 0px)'}], options);
  }
  const cleanup = () => {panel.style.overflow = overflow;};
  animation.onfinish = cleanup;
  animation.oncancel = cleanup;
  return {cancel() {animation.cancel(); cityAnimation?.cancel(); cleanup();}};
};

// Study and Break adapt their existing timer nodes to one visual component.
globalThis.StudyCityControllers.configureTimerCard = function ({card, heading, badge, icon, label, valueSlot, value, mode}) {
  if (![card, heading, badge, icon, label, valueSlot, value].every(node => node?.classList)) return false;
  for (const [node, name] of [[card, 'card'], [heading, 'heading'], [badge, 'badge'], [icon, 'icon'], [label, 'label'], [valueSlot, 'value-slot'], [value, 'value']]) node.classList.add('session-timer-' + name);
  card.classList.add('session-timer-card--' + mode);
  card.dataset.timerMode = mode;
  return true;
};
globalThis.StudyCityControllers.appView = function ({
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
  captureNotes,
  browserContent,
  setupBrowser,
  setupInputs,
  renderPopup,
  scheduleSave,
  renderBricksGuide,
  getDisplayBalance = () => null,
  studyMotion = null,
  studyNotification = null
}) {
  let panel = null;
  let earningRate = null;
  let distractionStatus = null;
  let pausedPanel = false;
  let renderedState = null;
  let panelMotion = null;
  function render(capture = true) {
    const previousState = renderedState;
    const previousBounds = panel && !panel.hidden ? panel.getBoundingClientRect?.() : null;
    panelMotion?.cancel();
    panelMotion = null;
    if (capture) captureNotes();
    earningRate = null;
    distractionStatus = null;
    pausedPanel = false;
    // Old break entry points resolve directly to the builder, never an extra panel.
    if (['Break', 'Extended'].includes(s.state)) { s.cityFrom = s.state; s.state = 'City'; }
    surface.innerHTML = T[screenKeys[s.state]];
    const root = surface.firstElementChild;
    const web = one('Google Chrome · web content');
    web?.replaceWith(browserContent());
    panel = [...root.children].find(e => e.style.left === '1088px' || e.style.left === '768px');
    if (panel) {
      panel.id = 'studyPanel';
      panel.hidden = !s.panelOpen;
    }
    if (['Away', 'Paused'].includes(s.state)) {
      // Reuse the real Study panel rather than maintain a separate paused design.
      const studyScreen = dom(screenKeys.Study);
      const studyPanel = [...(studyScreen?.children || [])].find(e => e.style.left === '1088px');
      if (studyPanel && panel) {
        studyPanel.id = 'studyPanel';
        studyPanel.hidden = !s.panelOpen;
        studyPanel.classList.add('study-paused-panel');
        panel.replaceWith(studyPanel);
        panel = studyPanel;
        pausedPanel = true;
      }
    }
    if (s.state === 'Warning' && panel) {
      // Retain the distinct multiplier warning and its original countdown.
      // Put the exported sibling in its reserved slot so minimise hides it too.
      const countdown = one('Countdown display');
      const slot = named('Countdown space', panel)[0];
      if (countdown && slot) {
        const wrapper = countdown.parentElement;
        slot.append(countdown);
        wrapper.remove();
      }
    }
    if (s.state === 'Study' && (s.studyVariant || s.rate > 1)) {
      const boosted = dom(s.studyVariant === 'resumed1' ? 'extra-4185-11446' : s.studyVariant === 'resumedBoosted' ? 'extra-4185-11533' : 'extra-4185-10773');
      Object.assign(boosted.style, {
        position: 'absolute',
        left: '1088px',
        top: '92px'
      });
      boosted.dataset.name = 'Ver 5/Study panel';
      boosted.id = 'studyPanel';
      boosted.hidden = !s.panelOpen;
      panel.replaceWith(boosted);
      panel = boosted;
    }
    if (s.state === 'Study' && StudyCityControllers.isSessionStudyWebsite(s)) {
      const counted = dom('extra-4185-11620');
      Object.assign(counted.style, {
        position: 'absolute',
        left: '1088px',
        top: '92px'
      });
      counted.id = 'studyPanel';
      counted.hidden = !s.panelOpen;
      panel.replaceWith(counted);
      panel = counted;
    }
    if (s.state === 'Onboarding' && panel) {
      const setup = one('Setup', panel);
      if (setup) {
        const texts = [...setup.querySelectorAll('p')].filter(p => p.textContent.trim());
        texts.forEach((p, i) => p.textContent = i === texts.length - 1 ? 'Learn to build' : '');
      }
      const preview = document.createElement('img');
      preview.src = 'assets/city-preview.svg?v=restored-dense-grid-1';
      preview.className = 'onboarding-city-preview';
      preview.alt = 'A completed isometric neighbourhood with apartments, shops, rooftop gardens, trees and a waterfront.';
      panel.append(preview);
    }
    all('Minimise').forEach(e => e.hidden = !s.panelOpen);
    all('V5 minimise').forEach(e => e.hidden = !s.panelOpen);
    all('Minimise pulsing glow').forEach(e => {
      e.hidden = !s.panelOpen || s.state === 'Study';
    });
    const tutorial = one('First minimise explainer · spotlight and explicit close');
    if (tutorial && (s.state === 'Study' || !s.tutorial || !s.panelOpen)) tutorial.remove();
    cityFrame.hidden = s.state !== 'City' || !s.panelOpen;
    setupBrowser();
    setupInputs();
    // Only the active session status gets this treatment, including resumed
    // and counted-tab variants. Other status labels retain their meaning.
    if (s.state === 'Study' || pausedPanel) {
      const status = panel?.querySelector?.('[data-node-id="4129:8101"]');
      const heading = status?.querySelector('[data-node-id="4129:8106"]');
      if (heading) {
        status.classList.add('study-active-status');
        heading.textContent = pausedPanel ? 'Study paused' : 'Study session active';
        heading.setAttribute('role', 'heading');
        heading.setAttribute('aria-level', '2');
        const icon = document.createElement('img');
        icon.className = 'study-active-icon';
        icon.src = pausedPanel ? 'assets/study-paused.svg?v=paused-study-1' : 'assets/tutorial-study-book.svg?v=filled-c-page-turn-1';
        icon.alt = '';
        icon.setAttribute('aria-hidden', 'true');
        status.append(icon);
        // The fresh-start export is an instance named "Timer", with prefixed
        // node IDs; resumed/counting variants expose the component's bare IDs.
        const timerGroup = one('Timer', panel) || named('Study time remaining', panel)[0];
        const timerLabel = timerGroup?.querySelector?.('[data-node-id="4121:9227"], [data-node-id$=";4121:9227"]');
        const timerValue = timerGroup?.querySelector?.('[data-node-id="4121:9226"], [data-node-id$=";4121:9226"]');
        const summary = status.parentElement;
        if (timerGroup && timerLabel && timerValue && summary?.prepend) {
          const oldSlot = timerGroup.parentElement;
          const valueSlot = timerValue.parentElement === timerGroup ? timerValue : timerValue.parentElement;
          summary.prepend(timerGroup);
          timerGroup.prepend(status);
          if (oldSlot && oldSlot !== summary) oldSlot.hidden = true;
          StudyCityControllers.configureTimerCard({card: timerGroup, heading: status, badge: heading, icon, label: timerLabel, valueSlot, value: timerValue, mode: 'study'});
        }
      }
    }
    if (s.state === 'City') {
      const timer = one('Break timer');
      if (timer?.querySelector) StudyCityControllers.configureTimerCard({card: timer, heading: timer.querySelector('.city-break-heading'), badge: timer.querySelector('.city-break-badge'), icon: timer.querySelector('.city-break-cup'), label: timer.querySelector('.city-break-label'), valueSlot: timer.querySelector('.city-break-time'), value: timer.querySelector('.city-break-time'), mode: 'break'});
    }
    if (s.state === 'Study' || pausedPanel) {
      const earning = named('Earning now', panel)[0];
      if (earning) {
        const copy = document.createElement('p');
        copy.className = 'study-earning-copy';
        const intro = document.createElement('span');
        intro.textContent = pausedPanel ? 'Brick earning paused' : 'You are earning';
        // One bold phrase also avoids a second inline brick icon beside the artwork.
        earningRate = document.createElement('strong');
        earningRate.className = 'study-earning-rate';
        copy.append(intro, earningRate);
        earning.replaceChildren(copy);
        if (pausedPanel) {
          const brick = document.createElement('img');
          brick.src = 'assets/bricks.svg?v=original-brick-1';
          brick.alt = '';
          brick.className = 'study-paused-brick';
          brick.setAttribute('aria-hidden', 'true');
          earning.append(brick);
        }
      }
    }
    if (pausedPanel || s.state === 'Warning') {
      const host = StudyCityControllers.studyWebsiteHost(s);
      const details = one('Planned project and study details', panel);
      if (details) {
        const reason = document.createElement('p');
        reason.textContent = host ? `${host === 'youtube.com' ? 'YouTube' : host} is not on your study list.` : 'This page is not a study website.';
        distractionStatus = document.createElement('p');
        distractionStatus.className = 'distraction-status-copy';
        distractionStatus.setAttribute('role', 'status');
        details.replaceChildren(reason, distractionStatus);
      }
      const actions = one('V5 actions', panel);
      if (actions) {
        actions.classList.add('distraction-actions');
        actions.replaceChildren();
        const addAction = (name, text, kind) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.name = name;
          button.className = 'distraction-action distraction-action--' + kind;
          button.textContent = text;
          actions.append(button);
          return button;
        };
        addAction('Ver 5/02 Buttons and inputs/Screen actions/Recover', s.state === 'Warning' && s.rate > 1 ? `Return to study · keep ${s.rate}×` : 'Return to study', 'primary');
        if (host) {
          const count = addAction('Ver 5/02 Buttons and inputs/Screen actions/Count', 'I’m using this for study', 'secondary');
          const scope = document.createElement('small');
          scope.textContent = `${host} · For this study session`;
          count.append(scope);
        }
        if (s.state === 'Warning') addAction('Browse', s.rate > 1 ? 'Keep browsing · reset to 1×' : 'Keep browsing · stay paused', 'quiet');
        addAction('End-session', 'End entire study session', 'quiet');
      }
      all('Paused', panel).forEach(e => e.hidden = true);
    }
    if (s.state === 'City' && s.cityFrom !== 'Intro') {
      const actions = one('Break actions', panel);
      if (actions) {
        named('Break reassurance', actions).forEach(e => e.remove());
        const end = document.createElement('button');
        end.type = 'button';
        end.dataset.name = 'End-session';
        end.textContent = 'End entire study session';
        Object.assign(end.style, {height: '32px', lineHeight: '32px', fontSize: '14px', padding: '0 12px', alignSelf: 'center'});
        actions.append(end);
      }
    }
    studyMotion?.mount(panel, surface);
    const returnTakeover = s.state === 'Return' && s.panelOpen && panel;
    const testControls = globalThis.document?.getElementById?.('prototypeTestControls');
    if (testControls) testControls.inert = !!returnTakeover;
    if (returnTakeover) {
      const takeover = document.createElement('section');
      takeover.className = 'return-reminder-takeover';
      takeover.setAttribute('role', 'dialog');
      takeover.setAttribute('aria-modal', 'true');
      takeover.setAttribute('aria-label', 'Break finished. Return to study');
      takeover.tabIndex = -1;
      // This control is a sibling in the original side-panel template. Keep it
      // available in the side-panel header instead of disabling it as background.
      const minimise = one('Minimise');
      if (minimise) panel.append(minimise);
      for (const child of root.children) if (child !== panel) child.inert = true;
      root.append(takeover);
      takeover.append(panel);
      takeover.addEventListener('keydown', event => {
        if (event.key !== 'Tab') return;
        const controls = [...takeover.querySelectorAll('button, [role="button"], [tabindex="0"]')]
          .filter(control => !control.disabled && !control.hidden && control.getClientRects().length);
        if (!controls.length) { event.preventDefault(); takeover.focus(); return; }
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === takeover)) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus();
        }
      });
      (one('Return', panel) || takeover).focus({preventScroll: true});
    }
    update();
    renderPopup();
    scheduleSave();
    renderBricksGuide();
    if (previousState !== s.state && previousState !== 'Return' && s.state !== 'Return') {
      panelMotion = StudyCityControllers.panelTransition(previousBounds, panel, cityFrame, !!globalThis.document?.getElementById?.('bricksGuide'));
    }
    renderedState = s.state;
  }
  function update() {
    studyMotion?.update();
    studyNotification?.sync();
    game()?.setCityWelcome?.(s.state === 'City' && s.cityFrom === 'Intro' && s.cityIntroComplete && s.panelOpen);
    const g = game()?.snapshot();
    if (g) {
      s.balance = g.bricks;
      s.infinite = g.infiniteBricks;
    }
    const balance = s.infinite ? '∞' : String(getDisplayBalance() ?? s.balance);
    named('/Bricks').filter(e => e.dataset.name.endsWith('/Bricks')).forEach(e => {
      label(e, balance);
      e.setAttribute('role', 'group');
      e.setAttribute('aria-label', balance + ' bricks');
    });
    if (panel) {
      for (const p of panel.querySelectorAll('p')) {
        if (/^\d+ bricks$|^∞ bricks$/.test(p.textContent)) p.textContent = balance + ' bricks';
        if (p.textContent === 'You earn 1 brick per study minute when you resume. Your bricks and city are saved.') p.textContent = 'You earn 10 bricks per study minute when you resume. Your bricks and city are saved.';
      }
      if (['Study', 'Away', 'Paused'].includes(s.state)) {
        const sharedTimer = panel.querySelector?.('.session-timer-card--study');
        const timer = sharedTimer?.dataset?.timerMode === 'study' ? sharedTimer : one('Timer', panel) || one('Timer slot · reserved 88 px', panel) || named('Study time remaining', panel)[0];
        if (timer) {
          const p = [...timer.querySelectorAll('p')].find(x => /^\d\d:\d\d$/.test(x.textContent));
          if (p) p.textContent = fmt(s.studyLeft);
        }
      }
      const breakTime = named('Break time remaining', panel)[0];
      if (breakTime) {
        const p = [...breakTime.querySelectorAll('p')].find(x => /^\d\d:\d\d$/.test(x.textContent));
        if (p) p.textContent = fmt(s.breakLeft);
      }
      if (['Return', 'Warning'].includes(s.state)) {
        if (!pausedPanel) [...panel.querySelectorAll('p')].filter(p => /^\d\d:\d\d$/.test(p.textContent)).forEach(p => p.textContent = fmt(s.reminderLeft));
        all('Countdown display').forEach(e => {
          e.querySelectorAll('p').forEach(p => {
            if (/^\d\d:\d\d$/.test(p.textContent)) p.textContent = fmt(s.reminderLeft);
          });
        });
        const track = one('Time remaining');
        if (track) track.style.width = s.reminderLeft / 60 * 352 + 'px';
      }
      if (s.state === 'Return') {
        named('Edit city', panel).forEach(button => {
          const texts = [...button.querySelectorAll('p')];
          texts.forEach((text, index) => {
            text.textContent = index === texts.length - 1 ? 'Edit city (+1 minute to break)' : '';
          });
        });
        [...panel.querySelectorAll('p')]
          .filter(p => p.textContent === 'Your bricks and buildings stay saved.')
          .forEach(p => p.remove());
        const bonus = named('Return bonus', panel)[0];
        const heading = bonus?.querySelector('[data-node-id="4121:9407"]');
        const copy = bonus?.querySelector('[data-node-id="4121:9408"]');
        const capped = s.rate >= 8;
        if (heading) heading.textContent = capped ? 'Return to study. Keep your 8× rate.' : 'Return to study. Double your rate.';
        const paragraphs = [...(copy?.querySelectorAll('p') || [])];
        if (paragraphs[0]) paragraphs[0].textContent = capped
          ? 'Resume studying before the countdown ends to keep earning at 8×.'
          : 'Resume studying before the countdown ends to earn bricks twice as fast.';
        if (paragraphs[1]) paragraphs[1].textContent = 'If time runs out, your earning rate resets to 1×.';
      }
      if (s.state === 'City') {
        const done = one('Done'),
          blocked = !!game()?.hasBlockedPlans?.();
        if (done) {
          done.hidden = s.pendingReward?.kind === 'tutorial';
          done.setAttribute('aria-disabled', String(blocked));
          // A blocked action remains clickable so it can explain the road requirement.
          done.disabled = false;
          done.title = '';
          done.style.opacity = blocked ? '.5' : '';
        }
        const timer = one('Break timer');
        if (timer) {
          const time = [...timer.querySelectorAll('p')].find(p => /^\d\d:\d\d$/.test(p.textContent));
          if (time) time.textContent = fmt(s.breakLeft);
          const status = [...timer.querySelectorAll('p')].find(p => p.textContent.includes('Paused') || p.textContent.includes('Running'));
          if (status) status.textContent = ''; 
          if (s.cityFrom === 'Intro') timer.remove();
        }
        const doneLabel = [...(done?.querySelectorAll('p') || [])].find(p => p.textContent.trim());
        if (doneLabel) label(doneLabel, s.cityFrom === 'Intro' ? 'Continue to study setup' : s.cityFrom === 'Return' ? 'Back to break reminder' : s.cityFrom === 'Extended' ? 'Resume studying · 1×' : 'Return to study');
        [...panel.querySelectorAll('p')].filter(p => p.textContent === 'Your break is running while you build.').forEach(p => {
          p.hidden = !!s.cityFrom && s.cityFrom !== 'Intro';
          if (s.cityFrom === 'Intro') p.remove();
        });
      }
      if (s.state === 'Warning') {
        panel.querySelectorAll('p').forEach(p => {
          const original = p.dataset.warningCopy || (p.dataset.warningCopy = p.textContent);
          if (s.rate > 1) {
            if (original.includes('1.5×')) p.textContent = original.replace(/1\.5×/g, `${s.rate}×`);
            return;
          }
          const baseCopy = {
            'Your 1.5× earning rate is paused': 'Your study time and earning are paused',
            'Return within 1 minute to keep it. Continuing to browse resets your rate to 1×. Your bricks stay saved.': 'You are at the base rate of 10 bricks per study minute, so there is no bonus to lose. Return when ready; your bricks stay saved.',
            'Return to study · keep 1.5×': 'Return to study',
            'Keep browsing · reset to 1×': 'Keep browsing · stay paused'
          };
          if (baseCopy[original]) p.textContent = baseCopy[original];
        });
      }
      named('Current rate', panel).forEach(e => {
        const p = [...e.querySelectorAll('p')].find(x => /^\d+$/.test(x.textContent));
        if (p) p.textContent = StudyCityControllers.studyBricksPerMinute(s.rate);
      });
      named('Return on time', panel).forEach(e => {
        const p = [...e.querySelectorAll('p')].find(x => /^\d+$/.test(x.textContent));
        if (p) p.textContent = StudyCityControllers.studyBricksPerMinute(nextRate());
      });
      if (pausedPanel) {
        if (earningRate) earningRate.textContent = `Resume to earn ${StudyCityControllers.studyBricksPerMinute(s.rate)} bricks per minute.`;
        if (distractionStatus) distractionStatus.textContent = s.state === 'Away'
          ? `${s.rate > 1 ? "Return to study now to keep your brick earning rate." : "Return to study now to start earning bricks again."} ${fmt(s.awayLeft)}`
          : 'Your study time is paused at the base rate. Your bricks and city stay saved.';
        const timerLabel = panel.querySelector('.session-timer-label');
        if (timerLabel) timerLabel.textContent = 'Study time remaining';
      }
      if (s.state === 'Study') {
        all('Paused', panel).forEach(e => e.hidden = true);
        if (earningRate) earningRate.textContent = `${StudyCityControllers.studyBricksPerMinute(s.rate)} bricks per minute.`;
        else {
          const rate = named('Bricks per study minute', panel)[0];
          if (rate) label(rate, String(StudyCityControllers.studyBricksPerMinute(s.rate)));
        }
        panel.querySelectorAll('p').forEach(p => {
          if (p.textContent === 'Minimise to earn') p.textContent = 'Earning bricks';
          if (p.textContent === 'Study timer paused') p.textContent = 'Study time remaining';
          if (p.textContent === 'This tab counts until you end this session.') p.textContent = `${StudyCityControllers.studyWebsiteHost(s)} counts for this study session only.`;
          if (/^\d+(\.\d+)?× earning rate/.test(p.textContent)) p.textContent = `${s.rate}× earning rate`;
        });
      }
    }
    const phase = s.state === 'City' && s.cityFrom !== 'Intro' ? (s.cityFrom || 'Break') : s.state;
    const toolbar = named('Toolbar timer')[0];
    if (toolbar) {
      const p = [...toolbar.querySelectorAll('p')].find(x => /\d/.test(x.textContent));
      if (p) p.textContent = ['Break', 'Return', 'Extended'].includes(phase) ? fmt(phase === 'Break' ? s.breakLeft : phase === 'Extended' ? 0 : s.reminderLeft) : Math.ceil(s.studyLeft / 60) + 'm';
      all('Paused', toolbar).forEach(e => e.hidden = s.state === 'Study' || phase === 'Break');
    }
    const reopen = named('Reopen Study City')[0];
    if (reopen && ['Break', 'Return', 'Extended'].includes(phase)) {
      reopen.classList?.add('extension-break-countdown');
      const value = fmt(phase === 'Break' ? s.breakLeft : phase === 'Return' ? s.reminderLeft : 0);
      let countdown = reopen.querySelector('.extension-break-time');
      if (!countdown) {
        reopen.innerHTML = '<img class="extension-break-icon" src="assets/keyword-break.svg?v=filled-c-steam-1" alt="" aria-hidden="true"><span class="extension-break-time"></span>';
        countdown = reopen.querySelector('.extension-break-time');
      }
      countdown.textContent = value;
      reopen.setAttribute('aria-label', 'Open Study City. Break ' + value);
    }
    if (s.page === 'Video') {
      label(one('Video playback controls'), `${Math.floor(s.videoSeconds / 60)}:${String(s.videoSeconds % 60).padStart(2, '0')} / 8:24`);
      const played = one('Played duration');
      if (played) played.style.width = Math.max(2, 888 * s.videoSeconds / 504) + 'px';
    }
  }
  function studyCompleted() {
    // Keep the browser document and its focus/selection intact at the boundary.
    if (panel) panel.hidden = true;
    cityFrame.hidden = true;
    all('Minimise').forEach(e => e.hidden = true);
    all('V5 minimise').forEach(e => e.hidden = true);
    all('Minimise pulsing glow').forEach(e => e.hidden = true);
    studyMotion?.destroy();
  }
  return {
    studyCompleted,
    render,
    update,
    get panel() {
      return panel;
    }
  };
};
