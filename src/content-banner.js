'use strict';

(function (root) {
  const HOST_ID = 'study-city-distraction-banner';

  function formatSec(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function removeBanner(container) {
    const scope = container || root.document;
    const existing = scope?.getElementById ? scope.getElementById(HOST_ID) : scope?.querySelector?.('#' + HOST_ID);
    existing?.remove?.();
  }

  function buildStyles() {
    return `
      :host { all: initial; font-family: Inter, system-ui, -apple-system, sans-serif; }
      .sc-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        width: min(560px, calc(100% - 24px));
        padding: 12px 14px;
        background: #ffffff;
        color: #202124;
        border: 1px solid #d0d5dd;
        border-radius: 10px;
        box-shadow: 0 8px 24px rgba(23, 33, 43, 0.16);
        font-size: 13px;
        line-height: 18px;
      }
      .sc-banner[data-phase="Warning"] { border-color: #fda29b; background: #fffbfa; }
      .sc-banner-left { display: flex; align-items: flex-start; gap: 10px; min-width: 180px; flex: 1 1 200px; }
      .sc-dot { width: 10px; height: 10px; border-radius: 50%; margin-top: 4px; flex: none; background: #b45309; }
      .sc-banner[data-phase="Warning"] .sc-dot { background: #b42318; }
      .sc-title { font-weight: 600; color: #202124; margin: 0 0 2px; }
      .sc-sub { color: #59616e; margin: 0; font-variant-numeric: tabular-nums; }
      .sc-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      button {
        font: 500 12px/16px Inter, system-ui, sans-serif;
        border-radius: 8px;
        padding: 7px 11px;
        cursor: pointer;
        border: 1px solid #8a919b;
        background: #ffffff;
        color: #202124;
      }
      button:hover { filter: brightness(0.97); }
      .sc-primary { background: #202124; border-color: #202124; color: #ffffff; }
      .sc-close { padding: 5px 8px; border: 0; color: #59616e; font-size: 16px; line-height: 16px; }
    `;
  }

  function render(container, payload, callbacks = {}) {
    if (!container || !payload?.visible || !payload?.state) {
      removeBanner(container);
      return null;
    }
    const s = payload.state;
    const hostLabel = payload.host || s.activeHost || 'this site';
    const isWarning = s.state === 'Warning';
    const countdown = isWarning ? formatSec(s.reminderLeft) : formatSec(s.awayLeft);

    const title = `${hostLabel} is not on your study list.`;
    const sub = isWarning
      ? (s.rate > 1
        ? `Return within 1 minute to keep ${s.rate}×. ${countdown}`
        : `You are at the base rate. Return when ready. ${countdown}`)
      : (s.rate > 1
        ? `Return to study now to keep your brick earning rate. ${countdown}`
        : `Return to study now to start earning bricks again. ${countdown}`);

    let hostEl = container.querySelector ? container.querySelector('#' + HOST_ID) : null;
    if (!hostEl) {
      hostEl = root.document.createElement('aside');
      hostEl.id = HOST_ID;
      hostEl.setAttribute('aria-live', 'polite');
      if (payload.fixed) {
        Object.assign(hostEl.style, {
          position: 'fixed',
          top: '16px',
          right: '16px',
          zIndex: '2147483647'
        });
      }
      container.append(hostEl);
    }
    const shadow = hostEl.shadowRoot || hostEl.attachShadow({ mode: 'open' });
    let wrap = shadow.querySelector('.sc-banner');
    if (!wrap) {
      const style = root.document.createElement('style');
      style.textContent = buildStyles();
      wrap = root.document.createElement('div');
      wrap.className = 'sc-banner';
      wrap.setAttribute('role', 'region');
      wrap.setAttribute('aria-label', 'Study City distraction notice');

      const left = root.document.createElement('div');
      left.className = 'sc-banner-left';
      const dot = root.document.createElement('span');
      dot.className = 'sc-dot';
      dot.setAttribute('aria-hidden', 'true');
      const copy = root.document.createElement('div');
      const titleEl = root.document.createElement('p');
      titleEl.className = 'sc-title';
      const subEl = root.document.createElement('p');
      subEl.className = 'sc-sub';
      copy.append(titleEl, subEl);
      left.append(dot, copy);

      const actions = root.document.createElement('div');
      actions.className = 'sc-actions';
      const backBtn = root.document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'sc-primary';
      backBtn.dataset.scBannerAction = 'return';
      backBtn.textContent = 'Return to study';
      const allowBtn = root.document.createElement('button');
      allowBtn.type = 'button';
      allowBtn.dataset.scBannerAction = 'allow';
      allowBtn.textContent = 'I’m using this for study';
      const closeBtn = root.document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'sc-close';
      closeBtn.dataset.scBannerAction = 'dismiss';
      closeBtn.setAttribute('aria-label', 'Dismiss notice');
      closeBtn.textContent = '×';
      actions.append(backBtn, allowBtn, closeBtn);

      wrap.append(left, actions);
      shadow.append(style, wrap);
    }

    const existingTimer = hostEl.__scTickTimer;
    if (existingTimer) root.clearInterval?.(existingTimer);
    hostEl.__scTickTimer = null;

    const refreshCountdown = () => {
      if (!hostEl.isConnected) return;
      const now = Date.now();
      const elapsedSec = Number.isFinite(s.lastTickAt)
        ? Math.floor((Math.max(0, now - s.lastTickAt) * (s.timeScale || 1)) / 1000)
        : 0;
      const curState = s.state;
      let curSec = isWarning
        ? Math.max(0, (s.reminderLeft || 0) - elapsedSec)
        : Math.max(0, (s.awayLeft || 0) - elapsedSec);
      let phaseLabel = curState;
      let nextSub;
      if (curState === 'Away' && elapsedSec > (s.awayLeft || 0)) {
        const overflow = elapsedSec - (s.awayLeft || 0);
        curSec = Math.max(0, 60 - overflow);
        phaseLabel = 'Warning';
        nextSub = s.rate > 1
          ? `Return within 1 minute to keep ${s.rate}×. ${formatSec(curSec)}`
          : `You are at the base rate. Return when ready. ${formatSec(curSec)}`;
      } else {
        nextSub = isWarning
          ? (s.rate > 1
            ? `Return within 1 minute to keep ${s.rate}×. ${formatSec(curSec)}`
            : `You are at the base rate. Return when ready. ${formatSec(curSec)}`)
          : (s.rate > 1
            ? `Return to study now to keep your brick earning rate. ${formatSec(curSec)}`
            : `Return to study now to start earning bricks again. ${formatSec(curSec)}`);
      }
      wrap.dataset.phase = phaseLabel;
      const subNode = shadow.querySelector('.sc-sub');
      if (subNode && subNode.textContent !== nextSub) subNode.textContent = nextSub;
      if (curSec === 0 && typeof chrome !== 'undefined' && chrome.runtime?.id) {
        chrome.runtime.sendMessage?.({ type: 'GET_STATE' });
      }
    };

    wrap.dataset.phase = s.state;
    shadow.querySelector('.sc-title').textContent = title;
    shadow.querySelector('.sc-sub').textContent = sub;

    shadow.querySelector('[data-sc-banner-action="return"]').onclick = () => callbacks.onReturn?.();
    shadow.querySelector('[data-sc-banner-action="allow"]').onclick = () => callbacks.onAllow?.();
    shadow.querySelector('[data-sc-banner-action="dismiss"]').onclick = () => callbacks.onDismiss?.();

    if (typeof root.setInterval === 'function') {
      hostEl.__scTickTimer = root.setInterval(refreshCountdown, 1000);
    }
    return hostEl;
  }

  function removeBannerCleared(container) {
    const scope = container || root.document;
    const existing = scope?.getElementById ? scope.getElementById(HOST_ID) : scope?.querySelector?.('#' + HOST_ID);
    if (existing?.__scTickTimer) root.clearInterval?.(existing.__scTickTimer);
    removeBanner(container);
  }

  root.StudyCityBanner = { render, remove: removeBannerCleared };

  if (typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener(msg => {
      if (msg?.type !== 'STUDY_CITY_BANNER_SYNC' || !root.document?.body) return;
      render(
        root.document.body,
        { visible: !!msg.visible, state: msg.state, host: msg.state?.activeHost, fixed: true },
        {
          onReturn: () => chrome.runtime.sendMessage({ type: 'RETURN_TO_STUDY_TAB' }),
          onAllow: () => chrome.runtime.sendMessage({ type: 'ACTION', action: { type: 'ALLOW_HOST_FOR_SESSION', host: msg.state?.activeHost } }),
          onDismiss: () => {
            removeBannerCleared(root.document.body);
            chrome.runtime.sendMessage({ type: 'ACTION', action: { type: 'DISMISS_BANNER' } });
          }
        }
      );
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
