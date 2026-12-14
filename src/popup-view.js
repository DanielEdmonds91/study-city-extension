'use strict';

globalThis.StudyCityPopupView = function ({
  s,
  surface,
  cityFrame,
  game,
  fmt,
  nextRate,
  durationPresets,
  validDuration,
  parseCustomDuration,
  scheduleSave,
  renderBricksGuide,
  getDisplayBalance = () => null,
  studyMotion = null,
  route,
  startStudy,
  endSession = () => {}
}) {
  const END_SESSION_HOLD_MS = 3000;
  const END_SESSION_LABEL = 'Hold to end entire study session';
  let panel = null;
  let renderedState = null;
  let disposeEndSessionHold = () => {};

  function endSessionButtonHtml(variant = 'quiet') {
    return `<button type="button" class="sc-btn sc-btn--${variant} sc-hold-end" data-name="End-session" title="Hold for 3 seconds to end entire study session" aria-description="Hold for 3 seconds to end the entire study session.">${END_SESSION_LABEL}</button>`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function currentBalance() {
    const g = game()?.snapshot?.();
    if (g) {
      s.balance = g.bricks;
      s.infinite = g.infiniteBricks;
    }
    return s.infinite ? '∞' : String(getDisplayBalance() ?? s.balance ?? 0);
  }

  function hostDisplayLabel() {
    const host = s.activeHost || s.lastStudyHost || null;
    if (!host || host === 'study-city') return null;
    return host;
  }

  function durationsReady() {
    return ['study', 'break'].every(kind => s[kind + 'Draft'] == null || parseCustomDuration(s[kind + 'Draft']) !== null);
  }

  function brickCardHtml(balance) {
    return `
      <div class="sc-card sc-brick-card" data-name="Ver 5/03 Cards and messages/Timers and brick rewards/Bricks" role="group" aria-label="${escapeHtml(balance)} bricks">
        <div class="sc-brick-meta">
          <span class="sc-card-label">Your bricks</span>
        </div>
        <div class="sc-brick-row">
          <span class="sc-brick-icon" data-name="Ver 5/03 Cards and messages/Headers, icons and status/Brick balance icon">
            <img src="assets/figma/4180-7503.svg?v=original-brick-1" alt="" draggable="false">
          </span>
          <p class="sc-brick-value">${escapeHtml(balance)}</p>
        </div>
      </div>
    `;
  }

  function stepsCardHtml() {
    const arrow = `
      <span class="sc-step-arrow" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="M3.5 8h9m0 0-3.25-3.25M12.5 8l-3.25 3.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </span>
    `;
    return `
      <div class="sc-steps" aria-label="How Study City works">
        <div class="sc-step">
          <div class="sc-step-art sc-step-art--brick" data-name="Study for bricks illustration">
            <img src="assets/bricks.svg?v=original-brick-1" alt="" draggable="false">
          </div>
          <p class="sc-step-label">Study for <strong>bricks</strong></p>
        </div>
        ${arrow}
        <div class="sc-step">
          <div class="sc-step-art" data-name="Choose a project illustration">
            <img src="assets/buildings/construction/grass-residential-3-v0.svg" alt="" draggable="false">
          </div>
          <p class="sc-step-label">Choose a project</p>
        </div>
        ${arrow}
        <div class="sc-step">
          <div class="sc-step-art" data-name="Study to build it illustration">
            <img src="assets/buildings/grass-residential-3-v0.svg" alt="" draggable="false">
          </div>
          <p class="sc-step-label">Study to build it</p>
        </div>
      </div>
    `;
  }

  function topbarHtml(title = 'Study City') {
    return `
      <header class="sc-topbar">
        <div class="sc-brand">
          <img class="sc-brand-icon" src="assets/bricks.svg?v=original-brick-1" alt="" aria-hidden="true" draggable="false">
          <span class="sc-brand-name">${escapeHtml(title)}</span>
        </div>
        <button type="button" class="sc-minimise" data-name="Minimise">Minimise</button>
      </header>
    `;
  }

  function renderOnboarding(balance) {
    return `
      <section id="studyPanel" class="sc-panel sc-panel--onboarding sc-panel--landscape">
        ${topbarHtml('Study City')}
        <div class="sc-hero-band">
          <div class="sc-hero-copy">
            <div class="sc-intro-copy">
              <h1 class="sc-title sc-hero-title" data-sc-heading="true">Build a city while you study</h1>
              <p class="sc-subtitle sc-hero-subtitle">Study City is a city-building game that grows as you study. Earn bricks, choose what to build during your break, then return to studying to build it.</p>
            </div>
            <div class="sc-hero-cta">
              <button type="button" class="sc-btn sc-btn--primary" data-name="Setup">Learn to build</button>
            </div>
          </div>
          <div class="sc-hero-stage" aria-hidden="true">
            <img class="onboarding-city-preview" src="assets/city-preview.svg?v=restored-dense-grid-1" alt="A completed isometric neighbourhood with apartments, shops, rooftop gardens, trees and a waterfront." draggable="false">
          </div>
        </div>
        ${stepsCardHtml()}
      </section>
    `;
  }

  function renderCity(balance) {
    const from = s.cityFrom;
    const isIntro = from === 'Intro';
    const isExtended = from === 'Extended';
    const doneLabel = isIntro
      ? 'Continue to study setup'
      : from === 'Return'
        ? 'Back to break reminder'
        : isExtended
          ? 'Resume studying · 1×'
          : 'Return to study';

    let breakCard = '';
    if (!isIntro) {
      if (isExtended) {
        breakCard = `
          <div class="sc-card sc-break-card" data-name="Break timer">
            <div class="sc-break-head">
              <span class="sc-pill sc-pill--neutral" data-sc-heading="true">Break</span>
              <img class="sc-break-cup" src="assets/keyword-break.svg?v=filled-c-steam-1" alt="" aria-hidden="true" draggable="false">
            </div>
            <p class="sc-card-label">1× earning rate</p>
            <p class="sc-break-note">Come back whenever you are ready.</p>
          </div>
        `;
      } else {
        breakCard = `
          <div class="sc-card sc-break-card" data-name="Break timer">
            <div class="sc-break-head">
              <span class="sc-pill sc-pill--study" data-sc-heading="true">Break active</span>
              <img class="sc-break-cup" src="assets/keyword-break.svg?v=filled-c-steam-1" alt="" aria-hidden="true" draggable="false">
            </div>
            <span class="sc-card-label">Break time remaining</span>
            <p class="sc-timer-digits" data-city-break-time>${escapeHtml(fmt(s.breakLeft))}</p>
          </div>
        `;
      }
    }

    return `
      <section id="studyPanel" class="sc-panel sc-panel--city">
        <div class="sc-city-layout">
          <div class="sc-city-slot" aria-hidden="true"></div>
          <aside class="sc-city-rail" aria-label="City controls and status">
            <header class="sc-rail-head">
              <h1 class="sc-rail-title" data-sc-heading="true">Your city</h1>
              <button type="button" class="sc-minimise" data-name="Minimise">Minimise</button>
            </header>
            ${brickCardHtml(balance)}
            ${breakCard}
            <div class="sc-rail-actions" data-name="Break actions">
              <button type="button" class="sc-btn sc-btn--primary" data-name="Done">${escapeHtml(doneLabel)}</button>
              ${isIntro ? '' : endSessionButtonHtml('quiet')}
            </div>
          </aside>
        </div>
      </section>
    `;
  }

  function renderSetupWebsites() {
    const listHtml = s.websites.length
      ? s.websites.map((site, i) => `
          <div class="sc-site-row" data-website-index="${i}">
            <span class="sc-site-check" aria-hidden="true">✓</span>
            <p class="sc-site-host">${escapeHtml(site)}</p>
            <button type="button" class="sc-remove-btn" data-name="Remove website" aria-label="Remove ${escapeHtml(site)}">Remove</button>
          </div>
        `).join('')
      : '<p class="sc-empty-sites">Study notes is included automatically.</p>';

    return `
      <section id="studyPanel" class="sc-panel sc-panel--setup">
        ${topbarHtml('Study City')}
        <div class="sc-narrow-body">
          <div class="sc-setup-header">
            <div class="sc-step-badge" role="heading" aria-level="1" tabindex="-1">Step 1 of 2</div>
            <h2 class="sc-section-title" data-sc-heading="true">Choose study websites</h2>
            <p class="sc-subtitle">Choose the websites you’ll use for studying. Time spent on these sites counts towards your study session and earns you bricks.</p>
          </div>
          <div class="sc-website-form">
            <input class="website-input" type="text" placeholder="Enter a website" aria-label="Study website" autocomplete="off">
            <button type="button" class="sc-btn sc-btn--secondary sc-add-btn" data-name="Add website">Add</button>
          </div>
          <div class="sc-card sc-site-list-card">
            <p class="sc-card-heading">Active study websites</p>
            <div class="sc-site-list" data-name="Website list viewport · fixed height and next-row cue">
              ${listHtml}
            </div>
          </div>
          <div class="sc-bottom-actions">
            <button type="button" class="sc-btn sc-btn--primary" data-name="Ver 5/02 Buttons and inputs/Screen actions/Start">Continue</button>
          </div>
        </div>
      </section>
    `;
  }

  function renderDurationGroup(kind) {
    const isStudy = kind === 'study';
    const groupName = isStudy ? 'Study-duration' : 'Break-duration';
    const currentVal = s[kind + 'Duration'];
    const isCustom = !!s[kind + 'Custom'];
    const draft = s[kind + 'Draft'];
    const invalid = draft != null && parseCustomDuration(draft) === null;
    const inputVal = draft ?? (isCustom ? String(currentVal) : '');

    const presets = durationPresets[kind].map(min => {
      const pressed = !isCustom && Number(currentVal) === min;
      return `<button type="button" class="duration-choice" data-duration-group="${groupName}" data-duration="${min}" aria-pressed="${pressed}">${min} min</button>`;
    }).join('');

    return `
      <div class="sc-card duration-group" data-name="${groupName}" role="group" aria-labelledby="${kind}-duration-label">
        <p id="${kind}-duration-label" class="sc-duration-title" data-keyword-icon-position="after">${isStudy ? 'Study session duration' : 'Break duration'}</p>
        <div class="duration-presets">${presets}</div>
        <label class="custom-time-inline">
          <span>Custom</span>
          <input type="number" min="1" max="999" step="1" inputmode="numeric" placeholder="—"
            data-custom-duration="${kind}" aria-label="Custom ${kind} minutes"
            aria-describedby="${kind}-time-error" data-selected="${isCustom}"
            aria-invalid="${invalid}" value="${escapeHtml(inputVal)}">
          <span>min</span>
        </label>
        <p id="${kind}-time-error" class="custom-time-error" aria-live="polite" ${invalid ? '' : 'hidden'}>Enter 1–999 minutes.</p>
      </div>
    `;
  }

  function renderSetupTimes() {
    const ready = durationsReady();
    return `
      <section id="studyPanel" class="sc-panel sc-panel--setup-times">
        ${topbarHtml('Study City')}
        <div class="sc-setup-times-body">
          <div class="sc-setup-header">
            <div class="sc-step-badge" role="heading" aria-level="1" tabindex="-1">Step 2 of 2 · Set your times</div>
            <p class="setup-times-explanation">Study in focused study sessions, with a break in between sessions.</p>
          </div>
          <div class="sc-grid-2 sc-durations-grid">
            ${renderDurationGroup('study')}
            ${renderDurationGroup('break')}
          </div>
          <div class="setup-actions">
            <button type="button" class="sc-btn sc-btn--secondary setup-back" data-name="Setup back">Back</button>
            <button type="button" class="sc-btn sc-btn--primary setup-continue" data-name="Ver 5/02 Buttons and inputs/Screen actions/Start" ${ready ? '' : 'disabled aria-disabled="true"'}>Start studying</button>
          </div>
        </div>
      </section>
    `;
  }

  function renderStudy(balance) {
    const host = hostDisplayLabel();
    const counted = StudyCityControllers.isSessionStudyWebsite(s);
    const detailText = counted && host
      ? `${host} counts for this study session only.`
      : 'You’re earning bricks. Choose a project at your next break.';
    const perMin = StudyCityControllers.studyBricksPerMinute(s.rate);

    return `
      <section id="studyPanel" class="sc-panel sc-panel--study">
        ${topbarHtml('Study City')}
        <div class="sc-narrow-body">
          <div class="sc-card sc-timer-card session-timer-card session-timer-card--study" data-timer-mode="study">
            <div class="sc-timer-top session-timer-heading">
              <span class="sc-pill sc-pill--study session-timer-badge" role="heading" aria-level="2" data-sc-heading="true">Study session active</span>
              <img class="sc-status-icon session-timer-icon" src="assets/tutorial-study-book.svg?v=filled-c-page-turn-1" alt="" aria-hidden="true" draggable="false">
            </div>
            <div class="sc-timer-row">
              <span class="sc-card-label session-timer-label">Study time remaining</span>
              <p class="sc-timer-digits session-timer-value" data-study-time>${escapeHtml(fmt(s.studyLeft))}</p>
            </div>
            <p class="sc-rate-pill">${escapeHtml(String(s.rate))}× earning rate</p>
          </div>
          ${brickCardHtml(balance)}
          <div class="sc-card sc-earning-card" data-name="Ver 5/03 Cards and messages/Timers and brick rewards/Earning now">
            <p class="study-earning-copy">
              <span>You are earning</span>
              <strong class="study-earning-rate" data-earning-rate>${escapeHtml(String(perMin))} bricks per minute.</strong>
            </p>
          </div>
          <p class="sc-detail-note">${escapeHtml(detailText)}</p>
          <div class="sc-bottom-actions">
            ${endSessionButtonHtml('secondary')}
          </div>
        </div>
      </section>
    `;
  }

  function renderAwayOrPaused(balance) {
    const isAway = s.state === 'Away';
    const host = hostDisplayLabel();
    const hostLabel = host === 'youtube.com' ? 'YouTube' : host;
    const reasonText = hostLabel ? `${hostLabel} is not on your study list.` : 'This page is not a study website.';
    const perMin = StudyCityControllers.studyBricksPerMinute(s.rate);
    const statusLine = isAway
      ? `${s.rate > 1 ? 'Return to study now to keep your brick earning rate.' : 'Return to study now to start earning bricks again.'} ${fmt(s.awayLeft)}`
      : 'Your study time is paused at the base rate. Your bricks and city stay saved.';

    return `
      <section id="studyPanel" class="sc-panel sc-panel--paused study-paused-panel">
        ${topbarHtml('Study City')}
        <div class="sc-grid-2">
          <div class="sc-col">
            <div class="sc-card sc-timer-card sc-timer-card--paused session-timer-card session-timer-card--study" data-timer-mode="study">
              <div class="sc-timer-top session-timer-heading">
                <span class="sc-pill sc-pill--muted session-timer-badge" role="heading" aria-level="2" data-sc-heading="true">Study paused</span>
                <img class="sc-status-icon session-timer-icon" src="assets/study-paused.svg?v=paused-study-1" alt="" aria-hidden="true" draggable="false">
              </div>
              <div class="sc-timer-row">
                <span class="sc-card-label session-timer-label">Study time remaining</span>
                <p class="sc-timer-digits session-timer-value" data-study-time>${escapeHtml(fmt(s.studyLeft))}</p>
              </div>
            </div>
            <div class="sc-status-box">
              <p class="sc-reason-copy">${escapeHtml(reasonText)}</p>
              <p class="distraction-status-copy" role="status" data-away-status>${escapeHtml(statusLine)}</p>
            </div>
            <div class="sc-card sc-paused-earning-strip" data-name="Ver 5/03 Cards and messages/Timers and brick rewards/Bricks" role="group" aria-label="${escapeHtml(balance)} bricks">
              <span class="sc-brick-icon" data-name="Ver 5/03 Cards and messages/Headers, icons and status/Brick balance icon">
                <img src="assets/figma/4180-7503.svg?v=original-brick-1" alt="" draggable="false">
              </span>
              <p class="sc-brick-inline-count" data-brick-inline>${escapeHtml(balance)}</p>
              <span class="sc-paused-rate-copy">Resume to earn ${escapeHtml(String(perMin))} bricks per minute.</span>
            </div>
          </div>
          <div class="sc-col sc-actions-col">
            <div class="sc-card sc-action-panel distraction-actions" data-name="V5 actions">
              <button type="button" class="sc-btn sc-btn--primary" data-name="Ver 5/02 Buttons and inputs/Screen actions/Recover">Return to study</button>
              ${host ? `
                <button type="button" class="sc-btn sc-btn--secondary sc-btn--stacked" data-name="Ver 5/02 Buttons and inputs/Screen actions/Count">
                  <span>I’m using this for study</span>
                  <small>${escapeHtml(host)} · For this study session</small>
                </button>
              ` : ''}
              ${endSessionButtonHtml('quiet')}
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderWarning(balance) {
    const host = hostDisplayLabel();
    const hasBonus = s.rate > 1;
    const heading = hasBonus ? `Your ${s.rate}× earning rate is paused` : 'Your study time and earning are paused';
    const copy = hasBonus
      ? 'Return within 1 minute to keep it. Continuing to browse resets your rate to 1×. Your bricks stay saved.'
      : 'You are at the base rate of 10 bricks per study minute, so there is no bonus to lose. Return when ready; your bricks stay saved.';
    const recoverLabel = hasBonus ? `Return to study · keep ${s.rate}×` : 'Return to study';
    const browseLabel = hasBonus ? 'Keep browsing · reset to 1×' : 'Keep browsing · stay paused';

    return `
      <section id="studyPanel" class="sc-panel sc-panel--warning">
        ${topbarHtml('Study City')}
        <div class="sc-grid-2">
          <div class="sc-col">
            <div>
              <span class="sc-pill sc-pill--warn" data-sc-heading="true">Return to study</span>
            </div>
            <h1 class="sc-title" data-sc-heading="true">${escapeHtml(heading)}</h1>
            <p class="sc-subtitle">${escapeHtml(copy)}</p>
            <div class="sc-card sc-countdown-card" data-name="Countdown display">
              <span class="sc-card-label">Time left before rate resets</span>
              <p class="sc-timer-digits" data-reminder-time>${escapeHtml(fmt(s.reminderLeft))}</p>
              <div class="sc-progress-track">
                <div class="sc-progress-fill sc-progress-fill--warn" data-name="Time remaining" style="width:${Math.max(0, Math.min(100, (s.reminderLeft / 60) * 100))}%"></div>
              </div>
            </div>
          </div>
          <div class="sc-col sc-actions-col">
            ${brickCardHtml(balance)}
            <div class="sc-card sc-action-panel distraction-actions" data-name="V5 actions">
              <button type="button" class="sc-btn sc-btn--primary" data-name="Ver 5/02 Buttons and inputs/Screen actions/Recover">${escapeHtml(recoverLabel)}</button>
              ${host ? `
                <button type="button" class="sc-btn sc-btn--secondary sc-btn--stacked" data-name="Ver 5/02 Buttons and inputs/Screen actions/Count">
                  <span>I’m using this for study</span>
                  <small>${escapeHtml(host)} · For this study session</small>
                </button>
              ` : ''}
              <button type="button" class="sc-btn sc-btn--quiet" data-name="Browse">${escapeHtml(browseLabel)}</button>
              ${endSessionButtonHtml('quiet')}
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderReturn(balance) {
    const capped = s.rate >= 8;
    const bonusHeading = capped ? 'Return to study. Keep your 8× rate.' : 'Return to study. Double your rate.';
    const bonusLine1 = capped
      ? 'Resume studying before the countdown ends to keep earning at 8×.'
      : 'Resume studying before the countdown ends to earn bricks twice as fast.';
    const bonusLine2 = 'If time runs out, your earning rate resets to 1×.';

    return `
      <section class="return-reminder-takeover" role="dialog" aria-modal="true" aria-label="Break finished. Return to study" tabindex="-1">
        <section id="studyPanel" class="sc-panel sc-panel--return">
          ${topbarHtml('Study City')}
          <div class="sc-grid-2">
            <div class="sc-col">
              <div>
                <span class="sc-pill sc-pill--study" data-sc-heading="true">Return to study</span>
              </div>
              <div class="sc-card sc-countdown-card" data-name="Countdown display">
                <span class="sc-card-label">Time left to return and earn faster</span>
                <p class="sc-timer-digits" data-reminder-time>${escapeHtml(fmt(s.reminderLeft))}</p>
                <div class="sc-progress-track">
                  <div class="sc-progress-fill" data-name="Time remaining" style="width:${Math.max(0, Math.min(100, (s.reminderLeft / 60) * 100))}%"></div>
                </div>
              </div>
              <div class="sc-card sc-bonus-card" data-name="Return bonus">
                <h2 class="sc-section-title" data-sc-heading="true">${escapeHtml(bonusHeading)}</h2>
                <p class="sc-subtitle">${escapeHtml(bonusLine1)}</p>
                <p class="sc-subtitle">${escapeHtml(bonusLine2)}</p>
              </div>
            </div>
            <div class="sc-col sc-actions-col">
              ${brickCardHtml(balance)}
              <div class="sc-card sc-action-panel" data-name="V5 actions">
                <button type="button" class="sc-btn sc-btn--primary" data-name="Return">Return to study</button>
                <button type="button" class="sc-btn sc-btn--secondary" data-name="Ver 5/02 Buttons and inputs/Screen actions/Edit city">Edit city (+1 minute to break)</button>
                ${endSessionButtonHtml('quiet')}
              </div>
            </div>
          </div>
        </section>
      </section>
    `;
  }

  function renderRecovered(balance) {
    return `
      <section id="studyPanel" class="sc-panel sc-panel--recovered">
        ${topbarHtml('Study City')}
        <div class="sc-grid-2">
          <div class="sc-col">
            <div>
              <span class="sc-pill sc-pill--study" data-sc-heading="true">Back to study</span>
            </div>
            <h1 class="sc-title" data-sc-heading="true">Earning rate kept</h1>
            <p class="sc-subtitle">Your study timer is paused until you continue. Your earning rate is unchanged.</p>
            <p class="sc-detail-note">Continue when you are ready.</p>
          </div>
          <div class="sc-col sc-actions-col">
            ${brickCardHtml(balance)}
            <div class="sc-card sc-action-panel" data-name="V5 actions">
              <button type="button" class="sc-btn sc-btn--primary" data-name="Ver 5/02 Buttons and inputs/Screen actions/Continue">Continue studying</button>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderEnded(balance) {
    return `
      <section id="studyPanel" class="sc-panel sc-panel--ended sc-panel--landscape">
        ${topbarHtml('Study City')}
        <div class="sc-hero-band">
          <div class="sc-hero-copy">
            <h1 class="sc-title sc-hero-title" data-sc-heading="true">Welcome back</h1>
            ${brickCardHtml(balance)}
            <div class="sc-hero-cta">
              <button type="button" class="sc-btn sc-btn--primary" data-name="Restart">Start a new session</button>
            </div>
          </div>
          <div class="sc-hero-stage" aria-hidden="true">
            <img class="onboarding-city-preview" src="assets/city-preview.svg?v=restored-dense-grid-1" alt="Your isometric city." draggable="false">
          </div>
        </div>
        ${stepsCardHtml()}
      </section>
    `;
  }

  function addWebsite() {
    const input = surface.querySelector('.website-input');
    if (!input) return;
    let site = input.value.trim().toLowerCase();
    if (!site) return;
    try {
      site = new URL(site.includes('://') ? site : 'https://' + site).hostname;
      if (!site) throw Error();
    } catch {
      input.setCustomValidity('Enter a website address');
      input.reportValidity();
      input.addEventListener('input', () => input.setCustomValidity(''), { once: true });
      return;
    }
    if (!s.websites.includes(site) && s.websites.length < 100) s.websites.push(site);
    render(false);
    surface.querySelector('.website-input')?.focus();
  }

  function setDuration(kind, value, custom = false) {
    if (!Object.hasOwn(durationPresets, kind) || !validDuration(value)) return false;
    s[kind + 'Duration'] = value;
    s[kind + 'Custom'] = custom;
    s[kind + 'Draft'] = custom ? String(value) : null;
    syncDurationInputs();
    scheduleSave();
    return true;
  }

  function updateCustomDuration(kind, raw) {
    if (!Object.hasOwn(durationPresets, kind)) return false;
    s[kind + 'Draft'] = raw;
    s[kind + 'Custom'] = true;
    const value = parseCustomDuration(raw);
    if (value !== null) s[kind + 'Duration'] = value;
    syncDurationInputs();
    if (value !== null) scheduleSave();
    return value !== null;
  }

  function syncDurationInputs() {
    if (!panel) return;
    for (const kind of ['study', 'break']) {
      const box = panel.querySelector(`[data-name="${kind === 'study' ? 'Study-duration' : 'Break-duration'}"]`);
      if (!box) continue;
      const value = s[kind + 'Duration'];
      const custom = !!s[kind + 'Custom'];
      const draft = s[kind + 'Draft'];
      box.querySelectorAll('[data-duration]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(!custom && Number(btn.dataset.duration) === value));
      });
      const input = box.querySelector('[data-custom-duration]');
      if (input) {
        if (document.activeElement !== input) input.value = draft ?? (custom ? String(value) : '');
        input.dataset.selected = String(custom);
        const invalid = draft != null && parseCustomDuration(draft) === null;
        input.setAttribute('aria-invalid', String(invalid));
        const err = box.querySelector('.custom-time-error');
        if (err) err.hidden = !invalid;
      }
    }
    const disabled = s.state === 'SetupTimes' && !durationsReady();
    panel.querySelectorAll('[data-name="Ver 5/02 Buttons and inputs/Screen actions/Start"]').forEach(btn => {
      btn.disabled = disabled;
      btn.setAttribute('aria-disabled', String(disabled));
    });
  }

  function bindEndSessionHold(button) {
    let holdTimer = null;
    let tickTimer = null;
    let hintTimer = null;
    let holdStartedAt = 0;

    const clearTimers = () => {
      if (holdTimer !== null) clearTimeout(holdTimer);
      if (tickTimer !== null) clearInterval(tickTimer);
      holdTimer = null;
      tickTimer = null;
    };

    const showHoldHint = () => {
      if (!button.isConnected || holdTimer !== null) return;
      if (hintTimer !== null) clearTimeout(hintTimer);
      button.classList.add('is-hold-hint');
      button.textContent = 'Hold for 3s to end session';
      hintTimer = setTimeout(() => {
        hintTimer = null;
        if (!button.isConnected || holdTimer !== null) return;
        button.classList.remove('is-hold-hint');
        button.textContent = END_SESSION_LABEL;
      }, 1600);
    };

    const updateCountdown = () => {
      if (!button.isConnected || holdTimer === null) return;
      const remainingSec = Math.max(1, Math.ceil((END_SESSION_HOLD_MS - (Date.now() - holdStartedAt)) / 1000));
      button.textContent = `Keep holding… ${remainingSec}s`;
    };

    const cancel = (showHint = false) => {
      const wasHolding = holdTimer !== null;
      clearTimers();
      button.classList.remove('is-holding');
      if (showHint && wasHolding) {
        showHoldHint();
      } else if (button.isConnected && !button.classList.contains('is-hold-hint')) {
        button.textContent = END_SESSION_LABEL;
      }
    };

    const start = () => {
      if (holdTimer !== null || !button.isConnected) return;
      if (hintTimer !== null) {
        clearTimeout(hintTimer);
        hintTimer = null;
      }
      button.classList.remove('is-hold-hint');
      holdStartedAt = Date.now();
      button.classList.add('is-holding');
      updateCountdown();
      tickTimer = setInterval(updateCountdown, 100);
      holdTimer = setTimeout(() => {
        clearTimers();
        button.classList.remove('is-holding');
        if (button.isConnected && panel && !panel.hidden) {
          endSession();
        }
      }, END_SESSION_HOLD_MS);
    };

    button.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.isPrimary === false) return;
      e.preventDefault();
      button.focus({ preventScroll: true });
      start();
    });
    button.addEventListener('pointerup', () => cancel(true));
    for (const ev of ['pointercancel', 'pointerleave', 'lostpointercapture', 'blur', 'contextmenu']) {
      button.addEventListener(ev, () => cancel(false));
    }
    button.addEventListener('keydown', e => {
      if (![' ', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      if (!e.repeat) start();
    });
    button.addEventListener('keyup', e => {
      if (![' ', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      cancel(true);
    });
    button.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      showHoldHint();
    });

    const handleWindowBlur = () => cancel(false);
    const handleVisibility = () => {
      if (document.hidden) cancel(false);
    };
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibility);
    disposeEndSessionHold = () => {
      cancel(false);
      if (hintTimer !== null) {
        clearTimeout(hintTimer);
        hintTimer = null;
      }
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibility);
      disposeEndSessionHold = () => {};
    };
  }

  function bindEvents() {
    if (!panel) return;
    const endBtn = panel.querySelector('[data-name="End-session"]');
    if (endBtn) bindEndSessionHold(endBtn);
    if (s.state === 'Setup') {
      const input = panel.querySelector('.website-input');
      input?.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addWebsite();
        }
      });
    }
    if (s.state === 'SetupTimes') {
      panel.querySelectorAll('[data-custom-duration]').forEach(input => {
        const kind = input.dataset.customDuration;
        input.addEventListener('focus', () => input.select());
        input.addEventListener('input', () => updateCustomDuration(kind, input.value));
      });
      syncDurationInputs();
    }
    if (s.state === 'Return') {
      const takeover = surface.querySelector('.return-reminder-takeover');
      takeover?.addEventListener('keydown', event => {
        if (event.key !== 'Tab') return;
        const controls = [...takeover.querySelectorAll('button, [role="button"], [tabindex="0"]')]
          .filter(control => !control.disabled && !control.hidden && control.getClientRects().length);
        if (!controls.length) {
          event.preventDefault();
          takeover.focus();
          return;
        }
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === takeover)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      });
      (panel.querySelector('[data-name="Return"]') || takeover)?.focus({ preventScroll: true });
    }
  }

  function handleSetupClick({ has, contains, chain }) {
    if (!['Setup', 'SetupTimes'].includes(s.state)) return false;
    if (has('Setup back')) {
      route('Setup');
      return true;
    }
    if (has('Add website')) {
      addWebsite();
      return true;
    }
    if (has('Remove website') || has('Remove click target')) {
      const row = chain.find(el => el.dataset?.websiteIndex !== undefined);
      if (row) {
        s.websites.splice(Number(row.dataset.websiteIndex), 1);
        render(false);
      }
      return true;
    }
    const durBtn = chain.find(el => el.dataset?.durationGroup);
    if (durBtn) {
      setDuration(durBtn.dataset.durationGroup === 'Study-duration' ? 'study' : 'break', Number(durBtn.dataset.duration));
      return true;
    }
    if (contains('Screen actions/Start')) {
      if (s.state === 'Setup') {
        route('SetupTimes');
        return true;
      }
      if (!durationsReady()) return true;
      startStudy();
      return true;
    }
    return false;
  }

  function render() {
    disposeEndSessionHold();
    if (['Break', 'Extended'].includes(s.state)) {
      s.cityFrom = s.state;
      s.state = 'City';
    }
    const balance = currentBalance();
    const builders = {
      Onboarding: () => renderOnboarding(balance),
      City: () => renderCity(balance),
      Setup: () => renderSetupWebsites(),
      SetupTimes: () => renderSetupTimes(),
      Study: () => renderStudy(balance),
      Away: () => renderAwayOrPaused(balance),
      Paused: () => renderAwayOrPaused(balance),
      Warning: () => renderWarning(balance),
      Return: () => renderReturn(balance),
      Recovered: () => renderRecovered(balance),
      Ended: () => renderEnded(balance)
    };
    const build = builders[s.state] || builders.Onboarding;
    surface.innerHTML = build();
    panel = surface.querySelector('#studyPanel');
    if (panel) panel.hidden = !s.panelOpen;
    cityFrame.hidden = s.state !== 'City' || !s.panelOpen;
    bindEvents();
    studyMotion?.mount(panel, surface);
    update();
    if (previousFocusNeeded(renderedState, s.state)) {
      panel?.querySelector('[role="heading"]')?.focus?.({ preventScroll: true });
    }
    renderedState = s.state;
    scheduleSave();
    renderBricksGuide();
  }

  function previousFocusNeeded(prev, cur) {
    return prev && prev !== cur && ['Setup', 'SetupTimes'].includes(cur);
  }

  function update() {
    studyMotion?.update();
    game()?.setCityWelcome?.(s.state === 'City' && s.cityFrom === 'Intro' && s.cityIntroComplete && s.panelOpen);
    const balance = currentBalance();

    if (!panel) return;
    panel.querySelectorAll('[data-name$="/Bricks"]').forEach(card => {
      card.setAttribute('aria-label', `${balance} bricks`);
      const val = card.querySelector('p');
      if (val && val.textContent !== balance) val.textContent = balance;
    });
    const inlineBrick = panel.querySelector('[data-brick-inline]');
    if (inlineBrick) inlineBrick.textContent = `${balance} bricks ·`;

    panel.querySelectorAll('[data-study-time]').forEach(el => {
      el.textContent = fmt(s.studyLeft);
    });
    panel.querySelectorAll('[data-city-break-time]').forEach(el => {
      el.textContent = fmt(s.breakLeft);
    });
    panel.querySelectorAll('[data-reminder-time]').forEach(el => {
      el.textContent = fmt(s.reminderLeft);
    });
    const track = panel.querySelector('[data-name="Time remaining"]');
    if (track) {
      track.style.width = `${Math.max(0, Math.min(100, (s.reminderLeft / 60) * 100))}%`;
    }
    const earningEl = panel.querySelector('[data-earning-rate]');
    if (earningEl) {
      earningEl.textContent = `${StudyCityControllers.studyBricksPerMinute(s.rate)} bricks per minute.`;
    }
    const awayStatus = panel.querySelector('[data-away-status]');
    if (awayStatus) {
      awayStatus.textContent = s.state === 'Away'
        ? `${s.rate > 1 ? 'Return to study now to keep your brick earning rate.' : 'Return to study now to start earning bricks again.'} ${fmt(s.awayLeft)}`
        : 'Your study time is paused at the base rate. Your bricks and city stay saved.';
    }

    if (s.state === 'City') {
      const done = panel.querySelector('[data-name="Done"]');
      const blocked = !!game()?.hasBlockedPlans?.();
      if (done) {
        done.hidden = s.pendingReward?.kind === 'tutorial' || (s.cityFrom === 'Intro' && !s.cityIntroComplete);
        done.setAttribute('aria-disabled', String(blocked));
        done.disabled = false;
        done.style.opacity = blocked ? '.5' : '';
      }
    }
  }

  return {
    render,
    update,
    handleSetupClick,
    get panel() {
      return panel;
    }
  };
};
