'use strict';

(function (root) {
  const HOST_ID = 'study-city-distraction-banner';

  function formatSec(ms) {
    const sec = Math.max(0, Math.ceil((ms || 0) / 1000));
    const min = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(min).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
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
        border-radius: 12px;
        box-shadow: 0 10px 30px rgba(23, 33, 43, 0.18);
        font-size: 13px;
        line-height: 18px;
      }
      .sc-banner[data-phase="warning"] { border-color: #fda29b; background: #fffbfa; }
      .sc-banner[data-phase="away"] { border-color: #fecdca; }
      .sc-banner-left { display: flex; align-items: flex-start; gap: 10px; min-width: 180px; flex: 1 1 200px; }
      .sc-dot { width: 10px; height: 10px; border-radius: 50%; margin-top: 4px; flex: none; background: #d97706; }
      .sc-banner[data-phase="warning"] .sc-dot { background: #d92d20; }
      .sc-banner[data-phase="paused"] .sc-dot { background: #59616e; }
      .sc-title { font-weight: 600; color: #202124; margin: 0 0 2px; }
      .sc-sub { color: #59616e; margin: 0; font-variant-numeric: tabular-nums; }
      .sc-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      button {
        font: 500 12px/16px Inter, system-ui, sans-serif;
        border-radius: 8px;
        padding: 7px 11px;
        cursor: pointer;
        border: 1px solid #d0d5dd;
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
    const isWarning = s.phase === 'warning';
    const isPaused = s.phase === 'paused';
    const title = isPaused
      ? `Study paused on ${hostLabel}`
      : isWarning
        ? `${s.rate > 1 ? `Keep your ${s.rate}× rate` : 'Study pauses soon'} — ${formatSec(s.remainingMs)} left`
        : `${hostLabel} isn't on your study list — ${formatSec(s.remainingMs)} left`;
    const sub = isPaused
      ? 'Your bricks and city are safe. Return to a study tab to earn again.'
      : isWarning
        ? (s.rate > 1 ? `Return before time runs out or rate resets to 1×.` : 'Return to study or allow this site for this session.')
        : 'Brick earning pauses until you return to your study list.';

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
      wrap.setAttribute('aria-label', 'Study City distraction reminder');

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
      backBtn.textContent = 'Back to study';
      const allowBtn = root.document.createElement('button');
      allowBtn.type = 'button';
      allowBtn.dataset.scBannerAction = 'allow';
      allowBtn.textContent = 'Count for this session';
      const closeBtn = root.document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'sc-close';
      closeBtn.dataset.scBannerAction = 'dismiss';
      closeBtn.setAttribute('aria-label', 'Dismiss reminder');
      closeBtn.textContent = '×';
      actions.append(backBtn, allowBtn, closeBtn);

      wrap.append(left, actions);
      shadow.append(style, wrap);
    }

    wrap.dataset.phase = s.phase;
    shadow.querySelector('.sc-title').textContent = title;
    shadow.querySelector('.sc-sub').textContent = sub;

    shadow.querySelector('[data-sc-banner-action="return"]').onclick = () => callbacks.onReturn?.();
    shadow.querySelector('[data-sc-banner-action="allow"]').onclick = () => callbacks.onAllow?.();
    shadow.querySelector('[data-sc-banner-action="dismiss"]').onclick = () => callbacks.onDismiss?.();
    return hostEl;
  }

  root.StudyCityBanner = { render, remove: removeBanner };

  // Bind automatically when injected into a real webpage by Chrome MV3.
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
            removeBanner(root.document.body);
            chrome.runtime.sendMessage({ type: 'ACTION', action: { type: 'DISMISS_BANNER' } });
          }
        }
      );
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
