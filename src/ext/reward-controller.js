'use strict';

globalThis.StudyCityControllers ??= {};
globalThis.StudyCityControllers.rewards = function ({s, game, stage, surface, cityFrame, getPanel, render}) {
  let overlay = null;
  let shownReceipt = null;
  let startedAt = 0, animationFrame = null, settled = false, bank = null, bankIcon = null;
  let flights = [], layout = null;
  const number = value => Math.max(0, Math.round(value)).toLocaleString('en-US');
  const findBank = () => getPanel()?.querySelector?.('[data-name$="/Bricks"]');
  const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const elapsed = () => settled ? 3200 : Math.max(0, performance.now() - startedAt);
  const arrivals = time => Math.max(0, Math.min(7, Math.floor((time - 2400) / 75) + 1));

  function displayBalance() {
    const receipt = s.pendingReward;
    if (!receipt || s.state !== 'City' || !s.panelOpen) return null;
    const count = reducedMotion() ? 7 : shownReceipt === receipt ? arrivals(elapsed()) : 0;
    return Math.max(0, receipt.balanceAfter - receipt.amount) + Math.round(receipt.amount * count / 7);
  }
  function updateBank() {
    const current = findBank();
    if (bank !== current) {
      bank?.classList.remove('reward-bank-receiving');
      bankIcon?.classList.remove('is-collecting-reward');
    }
    bank = current;
    bankIcon = bank?.querySelector('img');
    if (!bank) return;
    bank.classList.add('reward-bank-receiving');
    const value = displayBalance();
    if (value !== null) {
      const text = s.infinite ? '∞' : String(value);
      const label = bank.querySelector('p');
      if (label && label.textContent !== text) label.textContent = text;
      bank.setAttribute('aria-label', text + ' bricks');
    }
    if (!reducedMotion() && elapsed() >= 2400) bankIcon?.classList.add('is-collecting-reward');
  }
  function clearAnimation() {
    if (animationFrame !== null) globalThis.cancelAnimationFrame?.(animationFrame);
    animationFrame = null;
    bankIcon?.classList.remove('is-collecting-reward');
    bank?.classList.remove('reward-bank-receiving');
    bank = null;
    bankIcon = null;
    flights = [];
  }

  function record(kind, amount) {
    const snapshot = game()?.snapshot();
    if (!snapshot || !Number.isSafeInteger(amount) || amount < 0) return;
    s.pendingReward = {kind, amount, balanceAfter: snapshot.bricks};
  }
  function tutorialComplete() {
    if (s.tutorialRewardClaimed || !game()) return;
    s.tutorialRewardClaimed = true;
    game().creditBricks(500);
    record('tutorial', 500);
  }
  function studyComplete(amount) {
    // Study minutes have already credited the city. This is a receipt only.
    record('study', amount);
  }
  function dismiss() {
    if (!s.pendingReward) return;
    s.pendingReward = null;
    render();
    cityFrame.focus?.({preventScroll: true});
  }
  function position() {
    const panel = getPanel();
    if (!overlay || !panel) return;
    const width = panel.offsetWidth || 720, height = panel.offsetHeight || 796;
    Object.assign(overlay.style, {
      left: (panel.offsetLeft ?? 768) + 'px', top: (panel.offsetTop ?? 92) + 'px',
      width: width + 'px', height: height + 'px'
    });
    // Work in the same unscaled coordinates as the app. Viewport measurements
    // account for the outer browser simulation's scale and any layout changes.
    const panelRect = panel.getBoundingClientRect?.();
    const scale = panelRect?.width ? panelRect.width / width : 1;
    const localRect = element => {
      const rect = element?.getBoundingClientRect?.();
      return rect?.width && panelRect ? {
        x: (rect.left - panelRect.left) / scale, y: (rect.top - panelRect.top) / scale,
        width: rect.width / scale, height: rect.height / scale
      } : null;
    };
    const map = localRect(cityFrame) || {x: 24, y: 180, width: width - 48, height: 512};
    const factor = Math.min(map.width / 744, map.height / 570);
    const origin = {x: map.x + (map.width - 744 * factor) / 2, y: map.y + (map.height - 570 * factor) / 2};
    const targetBank = findBank();
    // Measure the icon's fixed wrapper so its bounce cannot move the landing point.
    const target = localRect(targetBank?.querySelector('[data-name$="/Brick balance icon"]')) || localRect(targetBank?.querySelector('img')) || localRect(targetBank);
    // No duplicate balance or guessed destination: wait for the actual bank.
    layout = target ? {factor, origin, target: {x: target.x + target.width / 2, y: target.y + target.height / 2}, bendX: map.x + 40} : null;
    Object.assign(overlay.querySelector('.reward-backdrop').style, {
      left: map.x + 'px', top: map.y + 'px', width: map.width + 'px', height: map.height + 'px'
    });
    const scene = overlay.querySelector('.reward-scene');
    Object.assign(scene.style, {
      transform: `scale(${factor})`, left: origin.x + 'px', top: origin.y + 'px'
    });
    paintFlights(elapsed());
  }
  function paintFlights(time) {
    for (const {el, layer, index} of flights) {
      const progress = Math.max(0, Math.min(1, (time - 1780 - index * 75) / 620));
      if (!layout || reducedMotion() || progress <= 0 || progress >= 1) { el.style.opacity = '0'; continue; }
      const {factor, origin, target, bendX} = layout;
      const start = {x: origin.x + (layer.x + layer.w / 2) * factor, y: origin.y + (layer.y + layer.h / 2) * factor};
      const p = progress, q = 1 - p;
      const bezier = (a, b, c, d) => q*q*q*a + 3*q*q*p*b + 3*q*p*p*c + p*p*p*d;
      // Curve around the left of the reward copy, then settle into the real icon.
      const x = bezier(start.x, bendX, target.x, target.x);
      const y = bezier(start.y, start.y - 12, target.y + 80, target.y);
      const size = 1 - .4 * Math.max(0, (p - .75) / .25);
      Object.assign(el.style, {
        left: (x - layer.w * factor / 2) + 'px', top: (y - layer.h * factor / 2) + 'px',
        width: layer.w * factor + 'px', height: layer.h * factor + 'px',
        opacity: String(Math.min(1, p / .08, (1 - p) / .08)),
        transform: `scale(${size}) rotate(${Math.sin(p * Math.PI) * (index % 2 ? 15 : -15)}deg)`
      });
    }
  }
  function animate() {
    const time = elapsed();
    paintFlights(time);
    updateBank();
    const action = overlay?.querySelector('button');
    if (action) action.disabled = !reducedMotion() && time < 2950;
    if (time < 3200) animationFrame = requestAnimationFrame(animate);
    else animationFrame = null;
  }
  function sync() {
    const receipt = s.pendingReward;
    if (!receipt || s.state !== 'City' || !s.panelOpen) {
      clearAnimation();
      overlay?.remove(); overlay = null; shownReceipt = null;
      return;
    }
    surface.inert = true;
    cityFrame.inert = true;
    if (overlay && shownReceipt === receipt) { position(); return; }
    clearAnimation();
    overlay?.remove();
    shownReceipt = receipt;
    startedAt = performance.now();
    settled = reducedMotion() || !globalThis.requestAnimationFrame;
    overlay = document.createElement('section');
    overlay.id = 'brickReward';
    overlay.className = 'brick-reward';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', receipt.kind === 'tutorial'
      ? `Tutorial complete. ${number(receipt.amount)} bricks added to your city.`
      : `Study complete. You earned ${number(receipt.amount)} bricks this session.`);
    overlay.tabIndex = -1;
    const backdrop = document.createElement('div');
    backdrop.className = 'reward-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    overlay.append(backdrop);
    const scene = document.createElement('div');
    scene.className = 'reward-scene';
    for (const layer of StudyCityRewardScene) {
      // The label is rendered on the action so both share its Figma reveal.
      if (layer.name === 'Build action label') continue;
      if (receipt.kind !== 'tutorial' && ['Completion pill', 'Tutorial complete'].includes(layer.name)) continue;
      const action = layer.name === 'Build action';
      const el = document.createElement(action ? 'button' : layer.kind === 'svg' ? 'img' : 'div');
      el.className = 'reward-layer';
      if (layer.nodeId) el.dataset.nodeId = layer.nodeId;
      el.dataset.rewardLayer = layer.name;
      Object.assign(el.style, {left: layer.x + 'px', top: layer.y + 'px', width: layer.w + 'px', height: layer.h + 'px'});
      if (layer.kind === 'text') {
        el.classList.add('reward-text');
        el.textContent = layer.text;
        Object.assign(el.style, {fontSize: layer.size + 'px', fontWeight: layer.weight, color: layer.color, lineHeight: layer.h + 'px'});
        if (/^Reward \d+$/.test(layer.name)) el.textContent = '+' + number(receipt.amount * Number(layer.name.slice(7)) / 500);
        if (layer.name === 'Reward subtitle' && receipt.kind === 'study') el.textContent = 'bricks earned this session';
      } else if (layer.kind === 'svg') {
        el.src = `assets/reward/${layer.asset}.svg${layer.asset === 'plot' ? '?v=city-plot-colours-1' : layer.asset === 'brick' ? '?v=original-brick-1' : ''}`;
        el.alt = '';
      } else {
        el.style.background = layer.color;
        el.style.borderRadius = layer.kind === 'ellipse' ? '50%' : (layer.radius || 0) + 'px';
        if (layer.stroke) el.style.border = '1px solid ' + layer.stroke;
      }
      // Base styles are the settled state when reduced motion disables keyframes.
      if (layer.rest !== undefined) el.style.opacity = layer.rest;
      if (layer.name === 'Pile shadow') el.style.opacity = '.25';
      if (action) {
        el.classList.add('reward-continue');
        el.type = 'button'; el.textContent = 'Let’s build →';
        el.disabled = !settled;
        el.dataset.name = 'Reward continue';
        el.addEventListener('click', event => { event.stopPropagation(); dismiss(); });
      } else el.setAttribute('aria-hidden', 'true');
      if (layer.name.startsWith('Collect brick')) {
        el.className = 'reward-flying-brick';
        flights.push({el, layer, index: flights.length});
        overlay.append(el);
      } else scene.append(el);
    }
    overlay.append(scene);
    overlay.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); }
      if (event.key === 'Tab') {
        event.preventDefault();
        const action = overlay.querySelector('button');
        (action.disabled ? overlay : action).focus();
      }
    });
    stage.append(overlay);
    position();
    updateBank();
    if (!settled) animationFrame = requestAnimationFrame(animate);
    overlay.focus({preventScroll: true});
  }
  return {tutorialComplete, studyComplete, dismiss, sync, position, displayBalance};
};
