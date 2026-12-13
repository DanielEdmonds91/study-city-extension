(() => {
  'use strict';
  const button = document.getElementById('cityFullscreen');
  const city = document.querySelector('main.city');
  const error = document.getElementById('cityFullscreenError');
  if (!button || !city) return;
  let pending = false;
  let wasFullscreen = false;
  let expanded = false;
  let hostDocument = null;
  let hostFrame = null;
  try {
    hostFrame = window.frameElement;
    if (hostFrame?.id === 'cityFrame' && window.parent.document.getElementById('stage')) {
      hostDocument = window.parent.document;
    }
  } catch { /* Standalone and cross-origin frames expand within their own viewport. */ }
  function setExpanded(active) {
    expanded = active;
    city.classList.toggle('is-fullscreen', active);
    hostDocument?.body.classList.toggle('city-fullscreen', active);
    sync();
  }
  function sync() {
    const active = expanded || document.fullscreenElement === city;
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', active ? 'Exit full screen' : 'Enter full screen');
    button.title = active ? 'Exit full screen (Esc)' : 'Full screen';
    button.querySelector('[data-fullscreen-enter]').toggleAttribute('hidden', active);
    button.querySelector('[data-fullscreen-exit]').toggleAttribute('hidden', !active);
    if (wasFullscreen && !active) button.focus({preventScroll: true});
    wasFullscreen = active;
  }
  const isExtPopup = new URLSearchParams(location.search).has('extpopup');
  button.addEventListener('click', async event => {
    event.stopPropagation();
    if (isExtPopup) {
      window.parent?.postMessage?.({ type: 'study-city-open-tab' }, location.origin);
      return;
    }
    if (pending) return;
    pending = true;
    button.disabled = true;
    error.hidden = true;
    try {
      if (expanded) setExpanded(false);
      else if (document.fullscreenElement === city) await document.exitFullscreen();
      else if (city.requestFullscreen && document.fullscreenEnabled !== false) {
        try { await city.requestFullscreen(); }
        catch { setExpanded(true); }
      } else setExpanded(true);
    } catch {
      error.textContent = 'Couldn’t open full screen. Try again.';
      error.hidden = false;
    } finally {
      pending = false;
      button.disabled = false;
      sync();
    }
  });
  function escape(event) {
    if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      setExpanded(false);
    }
  }
  document.addEventListener('keydown', escape);
  hostDocument?.addEventListener('keydown', escape);
  if (hostDocument && typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => {
      if (hostFrame.hidden && expanded) setExpanded(false);
    }).observe(hostFrame, {attributes: true, attributeFilter: ['hidden']});
  }
  document.addEventListener('fullscreenchange', sync);
  sync();
})();
