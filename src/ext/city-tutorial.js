'use strict';

globalThis.StudyCityControllers ??= {};
globalThis.StudyCityControllers.cityTutorial = function ({
  s,
  game,
  stage,
  surface,
  cityFrame,
  named,
  getPanel,
  isLoaded,
  render,
  requestGuideRender,
  onComplete = () => {}
}) {
  const guideSteps = [1, 5, 13, 14, 9, 8];
  let reviewStep = null;
  const constructionReadDuration = 7000;
  let constructionReadRemaining = constructionReadDuration;
  let constructionReadActive = false;
  let disposeReadTimer = () => {};
  function bindReadTimer(overlay, next) {
    const timer = document.createElement('div');
    timer.className = 'guide-read-timer';
    timer.setAttribute('role', 'progressbar');
    timer.setAttribute('aria-label', 'Reading time remaining');
    timer.setAttribute('aria-valuemin', '0');
    timer.setAttribute('aria-valuemax', String(constructionReadDuration / 1000));
    const fill = document.createElement('span');
    fill.className = 'guide-read-timer-fill';
    timer.append(fill);
    overlay.querySelector('.guide-navigation').before(timer);
    let last = performance.now();
    const update = () => {
      const now = performance.now();
      if (!document.hidden) constructionReadRemaining = Math.max(0, constructionReadRemaining - (now - last));
      last = now;
      const seconds = Math.ceil(constructionReadRemaining / 1000);
      fill.style.transform = 'scaleX(' + constructionReadRemaining / constructionReadDuration + ')';
      timer.setAttribute('aria-valuenow', String(seconds));
      next.disabled = constructionReadRemaining > 0;
      next.setAttribute('aria-disabled', String(next.disabled));
      next.textContent = next.disabled ? 'Next (' + seconds + 's)' : 'Next';
      if (!next.disabled) disposeReadTimer();
    };
    const interval = setInterval(update, 50);
    disposeReadTimer = () => clearInterval(interval);
    update();
  }
  let disposeSkipHold = () => {};
  let disposeCostPreview = () => {};
  function bindSkipHold(button) {
    let timer = null;
    const cancel = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      button.classList.remove('is-holding');
    };
    const start = () => {
      if (timer !== null || !bricksGuideActive()) return;
      button.classList.add('is-holding');
      timer = setTimeout(() => {
        cancel();
        if (button.isConnected && bricksGuideActive()) handleClick(name => name === 'Guide skip confirmed');
      }, 1500);
    };
    button.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.isPrimary === false) return;
      e.preventDefault();
      button.focus({preventScroll: true});
      start();
    });
    for (const event of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture', 'blur']) button.addEventListener(event, cancel);
    button.addEventListener('keydown', e => {
      if (![' ', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      if (!e.repeat) start();
    });
    button.addEventListener('keyup', e => {
      if (![' ', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      cancel();
    });
    button.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
    const onVisibility = () => { if (document.hidden) cancel(); };
    globalThis.addEventListener?.('blur', cancel);
    document.addEventListener?.('visibilitychange', onVisibility);
    disposeSkipHold = () => {
      cancel();
      globalThis.removeEventListener?.('blur', cancel);
      document.removeEventListener?.('visibilitychange', onVisibility);
    };
  }
  function cityIntroLayoutActive() {
    return s.state === 'City' && s.cityFrom === 'Intro' && s.panelOpen && !s.cityIntroComplete;
  }
  function guideStartPlot() {
    return game()?.startPlot ?? 527;
  }
  function guideRoadPlot() {
    const cells = game()?.exportState?.()?.cells || [],
      start = guideStartPlot(),
      N = game()?.mapSize ?? 32,
      adjacent = [start + 1, start + N, start - 1, start - N];
    return adjacent.find(i => cells[i]?.owned && cells[i].terrain === 'road') ?? adjacent.find(i => cells[i] && !cells[i].building && !cells[i].pending);
  }
  function bricksGuideActive() {
    return cityIntroLayoutActive() && !s.cityIntroComplete;
  }
  function guideProgressStep() {
    if (!s.bricksExplained) return 1;
    const cells = game()?.exportState?.()?.cells || [];
    if (!cells[guideStartPlot()]?.pending && !cells[guideStartPlot()]?.building) return 5;
    if (cells[guideStartPlot()]?.pending && !s.constructionExplained) return 13;
    const road = guideRoadPlot();
    if (cells[road]?.terrain !== 'road' || !cells[road]?.owned) return s.roadExplained ? 9 : 14;
    return 8;
  }
  function actionComplete(step) {
    const cells = game()?.exportState?.()?.cells || [];
    const house = !!(cells[guideStartPlot()]?.pending || cells[guideStartPlot()]?.building);
    const road = cells[guideRoadPlot()];
    const roadPlaced = !!(road?.owned && road.terrain === 'road');
    return ({5: house, 11: house, 9: roadPlaced, 12: roadPlaced})[step] ?? true;
  }
  function requiredCityStep(step = cityGuideStep()) {
    const tool = game()?.snapshot?.()?.selectedTool;
    return step === 5 && tool === 'residential' ? 11 : step === 9 && tool === 'road' ? 12 : step;
  }
  function cityGuideStep() {
    const progress = guideProgressStep();
    if (!cityIntroLayoutActive()) { reviewStep = null; return progress; }
    if (!s.bricksExplained) s.cityTutorialStep = 1;
    if (s.cityTutorialStep === 12) s.cityTutorialStep = 9;
    if (!guideSteps.includes(s.cityTutorialStep)) s.cityTutorialStep = progress;
    if (guideSteps.indexOf(s.cityTutorialStep) > guideSteps.indexOf(progress)) s.cityTutorialStep = progress;
    return reviewStep ?? s.cityTutorialStep;
  }
  function advanceReview(step) {
    const next = guideSteps[guideSteps.indexOf(step) + 1];
    if (reviewStep !== null) reviewStep = guideSteps.indexOf(next) < guideSteps.indexOf(s.cityTutorialStep) ? next : null;
    else s.cityTutorialStep = next;
  }
  function showRequiredAction() {
    const step = requiredCityStep(), overlay = document.getElementById('bricksGuide');
    if (!overlay) return;
    const hint = {5: 'Choose Residential.', 11: 'Place your building plan on the highlighted plot first.', 9: 'Choose Road in the city first.', 12: 'Place a road on the highlighted plot first.'}[step];
    const tooltip = overlay.querySelector('.guide-required-tooltip');
    tooltip.textContent = hint;
    tooltip.hidden = false;
    overlay.classList.add('guide-needs-action');
    positionBricksGuide();
  }
  let disposeCityInput = () => {};
  function bindCityInput(step) {
    const doc = cityFrame.contentDocument;
    if (!doc?.addEventListener || ![5, 11, 9, 12].includes(step)) return;
    const target = () => [5,9].includes(requiredCityStep(step)) ? doc.querySelector('#buildTools [data-tool="' + (step === 5 ? 'residential' : 'road') + '"]') : doc.getElementById('map');
    const allow = e => {
      const element = target();
      if (e.key === 'Tab') {
        e.preventDefault();
        document.getElementById('bricksGuide')?.querySelector(e.shiftKey ? '.guide-skip' : '.guide-next')?.focus();
        return;
      }
      const allowed = !actionComplete(step) && element && (e.target === element || element.contains?.(e.target));
      if (!allowed || e.type === 'contextmenu' || e.type === 'keydown' && !['Enter',' '].includes(e.key) || e.type === 'pointerdown' && (e.button !== 0 || e.isPrimary === false)) {
        e.preventDefault(); e.stopImmediatePropagation();
      }
    };
    const refresh = () => {
      if (!bricksGuideActive()) return;
      if (actionComplete(11)) s.plotExplained = true;
      const overlay = document.getElementById('bricksGuide'), next = overlay?.querySelector('.guide-next');
      if (next) next.setAttribute('aria-disabled', String(!actionComplete(step)));
      if (actionComplete(step)) {
        overlay?.classList.remove('guide-needs-action');
        const hint = overlay?.querySelector('.guide-required-tooltip'); if (hint) hint.hidden = true;
      }
      positionBricksGuide();
    };
    for (const name of ['pointerdown', 'click', 'keydown', 'contextmenu']) doc.addEventListener(name, allow, true);
    for (const name of ['click', 'pointerup', 'keyup']) doc.addEventListener(name, refresh);
    disposeCityInput = () => {
      for (const name of ['pointerdown', 'click', 'keydown', 'contextmenu']) doc.removeEventListener(name, allow, true);
      for (const name of ['click', 'pointerup', 'keyup']) doc.removeEventListener(name, refresh);
    };
  }
  function finishCityGuideIfReady() {
    if (!bricksGuideActive() || cityGuideStep() !== 8 || game()?.hasBlockedPlans?.()) return false;
    s.cityIntroComplete = true;
    onComplete();
    reviewStep = null;
    render();
    return true;
  }
  function cityGuideCopy(step) {
    const copy = {
      1: ['Bricks', 'Bricks are the currency you use to build your city. You earn them for every minute you study during a study session.', ''],
      5: ['Plan a house', requiredCityStep(5) === 11 ? 'Place your building plan on the highlighted plot.' : 'Choose Residential, then place your building plan on the highlighted plot.', 'Building types only differ visually.'],
      11: ['Place your plan', 'Place your building plan on a plot.', ''],
      13: ['Studying finishes your building', 'You’ve planned your first building. It stays under construction until you complete a study session.', ''],
      14: ['Your building needs a road', 'This icon means your building needs road access. Place a road beside it so construction can finish when you study.', ''],
      9: ['Add a road', requiredCityStep(9) === 12 ? 'Place a road on the highlighted plot beside your house.' : 'Choose Road, then place it on the highlighted plot beside your house.', 'Every building needs a road along at least one side.'],
      12: ['Place your road', 'Click + beside your house.', 'Roads are free.'],
      8: ['City tutorial complete', 'Your building plan and road will stay in your city.', '']
    }[step] || ['', '', ''];
    return {title: copy[0], text: copy[1], action: copy[2], study: ''};
  }
  function guideBrickText(text) {
    return text.replace(/\bbricks\b/g, '<img class="inline-bricks-icon" src="assets/bricks.svg?v=original-brick-1" alt="" aria-hidden="true">bricks');
  }
  function guideContextMenu(e) {
    if (!bricksGuideActive()) return;
    e.preventDefault();
  }

  function cityGuideLayout() {
    const {w, h: stageH} = stageSize();
    const mapW = Math.max(320, w - 320);
    const mapH = Math.max(240, stageH - 32);
    const railW = 272;
    const stageBounds = stage.getBoundingClientRect?.();
    const factor = stageBounds?.width ? stageBounds.width / w : 1;
    const frameBounds = cityFrame.getBoundingClientRect?.();
    const originY = frameBounds && stageBounds && frameBounds.height > 0 ? (frameBounds.top - stageBounds.top) / factor : 16;
    const counter = named('/Bricks', getPanel()).find(e => e.dataset.name.endsWith('/Bricks'));
    const counterBounds = counter?.getBoundingClientRect?.();
    const cardTop = counterBounds && stageBounds && counterBounds.height > 0
      ? Math.max(0, Math.round((counterBounds.bottom - stageBounds.top) / factor - originY + 12))
      : 108;
    return {
      map: {
        x: 0,
        y: 0,
        width: mapW,
        height: mapH
      },
      card: {
        x: mapW + 16,
        y: cardTop,
        width: railW,
        height: Math.max(200, mapH - cardTop)
      }
    };
  }
  function setGuideMapLayout(active) {
    const layout = cityGuideLayout();
    Object.assign(cityFrame.style, active ? {
      borderRadius: '10px',
      background: '#f5f6f7'
    } : {
      borderRadius: '',
      background: ''
    });
    const step = cityGuideStep();
    game()?.setTutorialLayout?.(active, active && !game()?.exportState?.()?.cells[guideStartPlot()]?.owned, active && [13, 14].includes(step) ? guideStartPlot() : null, active && [14, 9].includes(step));
    return layout;
  }
  const stageSize = () => ({w: Number(stage.dataset?.stageWidth) || 780, h: Number(stage.dataset?.stageHeight) || 560});
  function positionCursorCost(origin) {
    const overlay = document.getElementById('bricksGuide');
    const cutout = overlay?.querySelector('#guideCursorCostCutout');
    if (!cutout) return;
    const cost = cityFrame.contentDocument?.getElementById('cursorCost');
    const style = cost && typeof getComputedStyle === 'function' ? getComputedStyle(cost) : null;
    const visible = cost && (!cost.hidden || style?.display !== 'none' && Number(style?.opacity) > 0);
    cutout.setAttribute('fill-opacity', cost && !cost.hidden ? '1' : '0');
    const bounds = visible ? cost.getBoundingClientRect?.() : null;
    if (!bounds?.width || !bounds?.height) {
      cutout.setAttribute('width', '0');
      cutout.setAttribute('height', '0');
      return;
    }
    if (!origin) {
      const {w: stageW} = stageSize();
      const stageBounds = stage.getBoundingClientRect();
      const factor = stageBounds.width / stageW;
      const frameBounds = cityFrame.getBoundingClientRect();
      origin = {x: (frameBounds.left - stageBounds.left) / factor, y: (frameBounds.top - stageBounds.top) / factor};
    }
    // The preview lives inside the iframe, below the parent tutorial mask.
    // Clear the mask over the real box, including its border and small shadow.
    for (const [key, value] of Object.entries({x: origin.x + bounds.left - 3, y: origin.y + bounds.top - 3, width: bounds.width + 6, height: bounds.height + 6})) {
      cutout.setAttribute(key, String(value));
    }
  }
  function bindCostPreview() {
    const cost = cityFrame.contentDocument?.getElementById('cursorCost');
    if (!cost || typeof globalThis.MutationObserver !== 'function') return;
    const observer = new MutationObserver(() => positionCursorCost());
    observer.observe(cost, {attributes: true, childList: true, characterData: true, subtree: true});
    const finishFade = () => positionCursorCost();
    cost.addEventListener('transitionend', finishFade);
    disposeCostPreview = () => {
      observer.disconnect();
      cost.removeEventListener('transitionend', finishFade);
    };
  }
  function positionBricksGuide() {
    const overlay = document.getElementById('bricksGuide');
    if (!overlay) return;
    if (overlay.dataset.actionStep !== String(requiredCityStep())) {
      renderBricksGuide();
      return;
    }
    // Positioning must not rebuild the toolbar between pointerup and click.
    const layout = cityGuideLayout(),
      step = requiredCityStep();
    const {w: stageW, h: stageH} = stageSize();
    const art = overlay.querySelector('.guide-overlay-art');
    art?.setAttribute?.('viewBox', `0 0 ${stageW} ${stageH}`);
    for (const id of ['#guideMaskBg', '#guideDimBackdrop']) {
      const rect = overlay.querySelector(id);
      rect?.setAttribute?.('width', String(stageW));
      rect?.setAttribute?.('height', String(stageH));
    }
    const stageBounds = stage.getBoundingClientRect(),
      factor = stageBounds.width / stageW;
    const frameBounds = cityFrame.getBoundingClientRect();
    const origin = {
      x: (frameBounds.left - stageBounds.left) / factor,
      y: (frameBounds.top - stageBounds.top) / factor
    };
    positionCursorCost(origin);
    let target;
    if (step === 8) {
      target = {
        x: origin.x,
        y: origin.y,
        width: layout.map.width,
        height: layout.map.height
      };
    } else if ([5, 9].includes(step)) {
      const selector = step === 5 ? '#buildTools [data-tool="residential"]' : '#buildTools [data-tool="road"]';
      const button = cityFrame.contentDocument?.querySelector(selector);
      if (!button) return;
      const bounds = button.getBoundingClientRect();
      target = {
        x: origin.x + bounds.left,
        y: origin.y + bounds.top,
        width: bounds.width,
        height: bounds.height
      };
    } else if ([11, 12, 13, 14].includes(step)) {
      const plot = step === 14 ? game()?.getRoadWarningBounds?.(guideStartPlot()) ?? game()?.getPlotBounds?.(guideStartPlot(), true) : game()?.getPlotBounds?.(step === 12 ? guideRoadPlot() : guideStartPlot(), step === 13);
      if (!plot) return;
      target = {
        x: origin.x + plot.left,
        y: origin.y + plot.top,
        width: plot.width,
        height: plot.height
      };
    } else {
      const counter = named('/Bricks', getPanel()).find(e => e.dataset.name.endsWith('/Bricks'));
      if (!counter) return;
      const bounds = counter.getBoundingClientRect();
      target = {
        x: (bounds.left - stageBounds.left) / factor - 4,
        y: (bounds.top - stageBounds.top) / factor - 4,
        width: bounds.width / factor + 8,
        height: bounds.height / factor + 8
      };
    }
    const card = {
      x: origin.x + layout.card.x,
      y: origin.y + layout.card.y,
      width: layout.card.width,
      height: layout.card.height
    };
    const styleRect = (element, rect) => Object.assign(element.style, {
      left: rect.x + 'px',
      top: rect.y + 'px',
      width: rect.width + 'px',
      height: rect.height + 'px'
    });
    styleRect(overlay.querySelector('.bricks-guide-highlight'), target);
    styleRect(overlay.querySelector('.bricks-guide-card'), card);
    const tooltip = overlay.querySelector('.guide-required-tooltip');
    if (tooltip && !tooltip.hidden) {
      const maxWidth = Math.min(280, layout.map.width - 16);
      Object.assign(tooltip.style, {width: 'max-content', maxWidth: maxWidth + 'px'});
      const width = Math.min(tooltip.offsetWidth || maxWidth, maxWidth);
      const height = tooltip.offsetHeight || 60;
      const targetCenter = target.x + target.width / 2;
      // Keep the bubble within the city and tutorial, clear of the simulated browser.
      const center = Math.max(origin.x + 8 + width / 2,
        Math.min(card.x + card.width - 8 - width / 2, targetCenter));
      const bottom = Math.max(origin.y + height + 8,
        Math.min(origin.y + layout.map.height - 8, target.y - 12));
      Object.assign(tooltip.style, {
        left: center + 'px', top: bottom + 'px', width: width + 'px'
      });
      tooltip.style.setProperty('--guide-tooltip-pointer', (targetCenter - center + width / 2) + 'px');
    }
    const svgRect = (selector, rect) => {
      const el = overlay.querySelector(selector);
      for (const [key, value] of Object.entries(rect)) el.setAttribute(key, String(value));
    };
    svgRect('#guideTargetCutout', target);
    let path;
    if (target.x >= card.x - 20) {
      const fx = target.x + target.width / 2;
      const fy = target.y + target.height;
      const tx = card.x + card.width / 2;
      const ty = card.y;
      path = `M ${fx} ${fy} L ${tx} ${ty}`;
    } else {
      const from = {
        x: target.x + target.width,
        y: target.y + target.height / 2
      };
      const to = {
        x: card.x,
        y: Math.max(card.y + 32, Math.min(card.y + card.height - 32, from.y))
      };
      path = `M ${from.x} ${from.y} C ${from.x + 28} ${from.y}, ${to.x - 28} ${to.y}, ${to.x} ${to.y}`;
    }
    overlay.querySelectorAll('.guide-connector').forEach(line => line.setAttribute('d', path));
  }
  function renderBricksGuide() {
    disposeReadTimer();
    disposeSkipHold();
    disposeCityInput();
    disposeCostPreview();
    const previous = document.getElementById('bricksGuide');
    const previousHint = previous?.querySelector('.guide-required-tooltip');
    const hintStyle = previousHint && typeof getComputedStyle === 'function' ? getComputedStyle(previousHint) : null;
    if (previousHint && (!previousHint.hidden || hintStyle?.display !== 'none' && Number(hintStyle?.opacity) > 0) && previousHint.cloneNode && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      // Preserve just the outgoing hint when its tutorial frame is replaced.
      const outgoing = previousHint.cloneNode(true);
      outgoing.removeAttribute('id');
      outgoing.removeAttribute('role');
      outgoing.setAttribute('aria-hidden', 'true');
      outgoing.inert = true;
      outgoing.hidden = false;
      outgoing.style.setProperty('--tooltip-exit-opacity', hintStyle?.opacity || '1');
      outgoing.classList.add('tooltip-exit');
      stage.append(outgoing);
      setTimeout(() => outgoing.remove(), 180);
    }
    previous?.remove();
    const active = bricksGuideActive();
    const reading = active && cityGuideStep() === 13;
    if (reading && !constructionReadActive) constructionReadRemaining = constructionReadDuration;
    constructionReadActive = reading;
    surface.inert = !isLoaded() || active;
    const interactive = active && [5,11,9,12].includes(cityGuideStep()) && !actionComplete(cityGuideStep());
    cityFrame.inert = !isLoaded() || active && !interactive;
    game()?.setTutorialAction?.(interactive ? requiredCityStep() : null, requiredCityStep() === 12 ? guideRoadPlot() : guideStartPlot());
    setGuideMapLayout(cityIntroLayoutActive());
    if (!active) {
      reviewStep = null;
      return;
    }
    const step = cityGuideStep(),
      actionStep = requiredCityStep(step),
      second = [11, 12].includes(actionStep),
      choice = [5, 9].includes(actionStep);
    const overlay = document.createElement('div');
    overlay.id = 'bricksGuide';
    overlay.className = 'bricks-guide' + (step === 8 ? ' guide-complete' : '');
    overlay.dataset.step = String(step);
    overlay.dataset.actionStep = String(actionStep);
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'bricksGuideTitle');
    overlay.setAttribute('aria-describedby', 'bricksGuideText');
    const {w: stageW, h: stageH} = stageSize();
    overlay.innerHTML = `<svg class="guide-overlay-art" viewBox="0 0 ${stageW} ${stageH}" aria-hidden="true"><defs><mask id="guideDimMask"><rect id="guideMaskBg" width="${stageW}" height="${stageH}" fill="white"/><rect id="guideTargetCutout" rx="8" fill="black"/><rect id="guideCursorCostCutout" rx="6" width="0" height="0" fill="black" fill-opacity="0"/></mask></defs><rect id="guideDimBackdrop" width="${stageW}" height="${stageH}" fill="#202124" fill-opacity=".55" mask="url(#guideDimMask)"/><path class="guide-connector guide-connector-halo"/><path class="guide-connector guide-connector-blue"/></svg><div class="bricks-guide-highlight` + (second ? ' guide-plot-target' : '') + '" aria-hidden="true">' + (second ? '<svg class="guide-plot-glow" viewBox="0 0 100 72" aria-hidden="true"><path d="M50 6 L94 28 L50 50 L6 28 Z"/></svg>' : '') + '</div><section class="bricks-guide-card"><h2 id="bricksGuideTitle"></h2><p id="bricksGuideText"></p><p class="bricks-guide-action"></p><p class="bricks-guide-study"></p></section>';
    const copy = cityGuideCopy(step);
    overlay.querySelector('h2').textContent = copy.title;
    overlay.querySelector('#bricksGuideText').innerHTML = (step === 13 ? '<strong>Important:</strong> ' : '') + guideBrickText(copy.text);
    overlay.querySelector('.bricks-guide-action').innerHTML = guideBrickText(copy.action);
    overlay.querySelector('.bricks-guide-action').hidden = !copy.action;
    const study = overlay.querySelector('.bricks-guide-study');
    study.innerHTML = guideBrickText(copy.study);
    study.hidden = !copy.study;
    if (step === 13) {
      const cell = game()?.exportState?.()?.cells?.[guideStartPlot()];
      const building = cell?.pending || cell?.building;
      const terrain = ['grass', 'forest', 'water'].includes(cell?.terrain) ? cell.terrain : 'grass';
      const variant = [0, 1, 2, 3].includes(building?.variant) ? building.variant : 0;
      const asset = terrain + '-residential-1-v' + variant;
      const visual = document.createElement('div');
      visual.className = 'guide-construction-visual';
      visual.setAttribute('role', 'group');
      visual.setAttribute('aria-label', 'Your building before and after completing a study session');
      const arrow = '<svg data-icon-variant="duotone" data-icon-id="construction-arrow" aria-hidden="true" class="guide-construction-arrow" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none"><path stroke="none" d="M2.7 18.6C4.7 9.1 12.4 5.6 18.4 8.3l-1.3-4.4L23 11l-8.7 2.5 2.7-3.2C11.8 8.4 6.2 12 4.6 19Z" fill="#59616E"/></svg>';
      visual.innerHTML = '<figure><img src="assets/buildings/construction/' + asset + '.svg" alt="Unfinished house with scaffolding" draggable="false"><figcaption><strong>Break</strong> Planned</figcaption></figure>' + arrow + '<figure><div class="guide-construction-progress"><img class="guide-study-book" src="assets/tutorial-study-book.svg?v=filled-c-page-turn-1" alt="" aria-hidden="true" draggable="false"></div><figcaption><strong>Study Session</strong> Study</figcaption></figure>' + arrow + '<figure><img src="assets/buildings/' + asset + '.svg" alt="Completed house" draggable="false"><figcaption><strong>Break</strong> Complete</figcaption></figure>';
      overlay.querySelector('.bricks-guide-card').append(visual);
    }
    const navigation = document.createElement('div');
    navigation.className = 'guide-navigation';
    for (const [name, text] of [['Guide back', 'Back'], ['Guide skip', 'Skip tutorial']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.name = name;
      button.textContent = text;
      button.disabled = name === 'Guide back' && step === 1;
      if (name === 'Guide skip') {
        button.className = 'guide-skip';
        button.setAttribute('aria-description', 'Hold for 1.5 seconds to skip the tutorial.');
        button.title = 'Hold for 1.5 seconds to skip tutorial';
        bindSkipHold(button);
      }
      navigation.append(button);
    }
    const next = document.createElement('button');
    next.type = 'button';
    next.dataset.name = step === 8 ? 'Guide finish' : step === 1 ? 'Bricks guide continue' : 'Guide next';
    next.textContent = step === 8 ? 'Finish tutorial' : 'Next';
    next.className = 'guide-next';
    next.setAttribute('aria-disabled', String(!actionComplete(step)));
    next.setAttribute('aria-describedby', 'guideRequiredAction');
    navigation.append(next);
    const hint = document.createElement('p');
    hint.id = 'guideRequiredAction'; hint.className = 'guide-required-tooltip'; hint.setAttribute('role', 'status'); hint.hidden = true;
    overlay.querySelector('.bricks-guide-card').append(navigation);
    overlay.append(hint);
    overlay.addEventListener('contextmenu', guideContextMenu);
    overlay.addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      const buttons = [...overlay.querySelectorAll('button')].filter(button => !button.disabled);
      const index = buttons.indexOf(document.activeElement);
      e.preventDefault();
      if (interactive && (e.shiftKey && index === 0 || !e.shiftKey && index === buttons.length - 1)) {
        const target = choice ? cityFrame.contentDocument?.querySelector('#buildTools [data-tool="' + (step === 5 ? 'residential' : 'road') + '"]') : cityFrame.contentDocument?.getElementById('map');
        target?.focus({preventScroll: true});
      } else buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    });
    stage.append(overlay);
    if (step === 13) bindReadTimer(overlay, next);
    positionBricksGuide();
    bindCostPreview();
    bindCityInput(step);
    overlay.querySelector('.guide-next').focus({preventScroll: true});
  }
  function handleClick(has) {
    if (has('Guide next') && bricksGuideActive()) {
      const step = cityGuideStep();
      if (step === 13 && constructionReadActive && constructionReadRemaining > 0) return true;
      if (!actionComplete(step)) { showRequiredAction(); return true; }
      if (step === 13) return handleClick(name => name === 'Guide construction understood');
      if (step === 14) return handleClick(name => name === 'Guide road understood');
      if (step === 8) return handleClick(name => name === 'Guide finish');
      if (step === 1) return handleClick(name => name === 'Bricks guide continue');
      advanceReview(step); render(); return true;
    }
    if (has('Guide back') && bricksGuideActive()) {
      const index = guideSteps.indexOf(cityGuideStep());
      if (index > 0) reviewStep = guideSteps[index - 1];
      render();
      return true;
    }
    if (has('Guide skip') && bricksGuideActive()) return true;
    if (has('Guide skip confirmed') && bricksGuideActive()) {
      game().setTutorialAction?.(null);
      game().completeTutorialProjects(guideRoadPlot());
      game().stopPainting();
      s.bricksExplained = true;
      s.plotExplained = true;
      s.constructionExplained = true;
      s.roadExplained = true;
      s.cityIntroComplete = true;
      onComplete();
      reviewStep = null;
      render();
      return true;
    }
    if (has('Guide finish') && bricksGuideActive()) {
      finishCityGuideIfReady();
      return true;
    }
    if (has('Bricks guide continue') && bricksGuideActive() && cityGuideStep() === 1) {
      s.bricksExplained = true;
      advanceReview(1);
      render();
      return true;
    }
    if (has('Guide construction understood') && bricksGuideActive() && cityGuideStep() === 13) {
      if (constructionReadActive && constructionReadRemaining > 0) return true;
      s.constructionExplained = true;
      advanceReview(13);
      render();
      return true;
    }
    if (has('Guide road understood') && bricksGuideActive() && cityGuideStep() === 14) {
      s.roadExplained = true;
      advanceReview(14);
      render();
      return true;
    }
    return bricksGuideActive();
  }
  return {
    cityIntroLayoutActive,
    guideStartPlot,
    guideRoadPlot,
    bricksGuideActive,
    cityGuideStep,
    finishCityGuideIfReady,
    cityGuideCopy,
    actionComplete,
    guideBrickText,
    guideContextMenu,
    positionBricksGuide,
    renderBricksGuide,
    handleClick
  };
};
