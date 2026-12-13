'use strict';

globalThis.StudyCityControllers ??= {};
globalThis.StudyCityControllers.setupControls = function ({
  s,
  surface,
  one,
  all,
  named,
  label,
  document,
  getPanel,
  dom,
  parseCustomDuration,
  durationPresets,
  validDuration,
  scheduleSave,
  render,
  navigate,
  route,
  startStudy
}) {
  function setupInputs() {
    const doc = one('Document page');
    if (doc) {
      const clean = html => StudyCityControllers.sanitizeNotes ? StudyCityControllers.sanitizeNotes(html) : html;
      if (s.notes !== null) doc.innerHTML = clean(s.notes);
      doc.contentEditable = 'true';
      doc.setAttribute('aria-label', 'Study notes document');
      doc.spellcheck = true;
      doc.addEventListener('input', () => {
        s.notes = clean(doc.innerHTML);
        scheduleSave();
      });
    }
    if (['Setup', 'SetupTimes'].includes(s.state)) {
      const times = s.state === 'SetupTimes';
      const title = getPanel()?.querySelector('[data-node-id$="4119:9221"]');
      label(title, times ? 'Step 2 of 2 · Set your times' : 'Step 1 of 2');
      if (title) {
        title.setAttribute('role', 'heading');
        title.setAttribute('aria-level', '1');
        title.tabIndex = -1;
      }
      if (times) {
        one('Version 3/Setup/Website choices', getPanel())?.remove();
        const duration = one('Study-duration', getPanel());
        if (duration) {
          const explanation = document.createElement('p');
          explanation.className = 'setup-times-explanation';
          explanation.setAttribute('data-keyword-icon-position', 'after');
          explanation.textContent = 'Study in focused study sessions, with a break in between sessions.';
          duration.parentElement.insertBefore(explanation, duration);
        }
        const start = named('Screen actions/Start', getPanel())[0],
          actions = start?.parentElement;
        if (actions) {
          actions.classList.add('setup-actions');
          const back = document.createElement('button');
          back.type = 'button';
          back.dataset.name = 'Setup back';
          back.className = 'setup-back';
          back.textContent = 'Back';
          actions.prepend(back);
          start.classList.add('setup-continue');
          start.textContent = 'Continue';
        }
      } else {
        one('Study-duration', getPanel())?.remove();
        one('Break-duration', getPanel())?.remove();
      }
      if (!times) {
        const explanation = getPanel()?.querySelector('[data-node-id$="4121:9677"]');
        if (explanation) {
          explanation.style.height = 'auto';
          explanation.style.minHeight = '24px';
          explanation.textContent = 'Choose the websites you’ll use for studying. Time spent on these sites counts towards your study session and earns you bricks.';
        }
      }
      const address = one('Website address');
      if (address) {
        const input = document.createElement('input');
        input.className = 'website-input';
        input.placeholder = 'Enter a website';
        input.setAttribute('aria-label', 'Study website');
        input.type = 'text';
        address.replaceWith(input);
        input.addEventListener('keydown', e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            addWebsite();
          }
        });
      }
      const list = one('Website list content · active sites');
      if (list) {
        list.style.height = 'auto';
        const viewport = one('Website list viewport · fixed height and next-row cue');
        if (viewport) viewport.style.overflowY = 'auto';
        const sample = list.firstElementChild.cloneNode(true);
        list.replaceChildren();
        s.websites.forEach((site, i) => {
          const row = sample.cloneNode(true);
          row.dataset.websiteIndex = i;
          const p = [...row.querySelectorAll('p')].find(e => /canvas\.aut\.ac\.nz/.test(e.textContent));
          if (p) p.textContent = site;
          list.append(row);
        });
      }
      one('Website field and Add')?.querySelectorAll('button:not([data-name])').forEach(e => e.remove());
      if (times) renderDurationChoices();
      durationAppearance();
      updateSetupContinue();
    }
    for (const name of ['YouTube search', 'New tab search']) {
      const box = one(name);
      const p = box?.querySelector('p');
      if (p) {
        const input = document.createElement('input');
        input.className = 'browser-input';
        input.placeholder = p.textContent;
        input.setAttribute('aria-label', name === 'YouTube search' ? 'Search YouTube' : 'Search or enter a URL');
        p.replaceWith(input);
        input.addEventListener('keydown', e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (name === 'New tab search') navigate(input.value.includes('youtube') ? 'YouTube' : 'Study');else {
              const term = input.value.trim();
              if (term) all('Video title').forEach(x => label(x, term));
            }
          }
        });
      }
    }
  }
  function renderDurationChoices() {
    for (const kind of ['study', 'break']) {
      const name = kind === 'study' ? 'Study-duration' : 'Break-duration',
        old = one(name),
        box = document.createElement('div');
      box.dataset.name = name;
      box.className = 'duration-group';
      box.setAttribute('role', 'group');
      box.setAttribute('aria-labelledby', kind + '-duration-label');
      const title = document.createElement('p');
      title.id = kind + '-duration-label';
      title.setAttribute('data-keyword-icon-position', 'after');
      title.textContent = kind === 'study' ? 'Study session duration' : 'Break duration';
      box.append(title);
      const row = document.createElement('div');
      row.className = 'duration-presets';
      box.append(row);
      for (const minutes of durationPresets[kind]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'duration-choice';
        button.dataset.durationGroup = name;
        button.dataset.duration = minutes;
        button.textContent = minutes + ' min';
        row.append(button);
      }
      const custom = document.createElement('label');
      custom.className = 'custom-time-inline';
      custom.append(document.createTextNode('Custom'));
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '1';
      input.max = '999';
      input.step = '1';
      input.inputMode = 'numeric';
      input.placeholder = '—';
      input.dataset.customDuration = kind;
      input.setAttribute('aria-label', 'Custom ' + kind + ' minutes');
      input.setAttribute('aria-describedby', kind + '-time-error');
      input.addEventListener('focus', () => input.select());
      input.addEventListener('input', () => updateCustomDuration(kind, input.value));
      custom.append(input, document.createTextNode('min'));
      box.append(custom);
      const error = document.createElement('p');
      error.id = kind + '-time-error';
      error.className = 'custom-time-error';
      error.setAttribute('aria-live', 'polite');
      error.textContent = 'Enter 1–999 minutes.';
      error.hidden = true;
      box.append(error);
      old?.replaceWith(box);
    }
  }
  function durationsReady() {
    return ['study', 'break'].every(kind => s[kind + 'Draft'] == null || parseCustomDuration(s[kind + 'Draft']) !== null);
  }
  function updateSetupContinue() {
    // Study notes is built in, so additional study websites are optional.
    const disabled = s.state === 'SetupTimes' && !durationsReady();
    named('Screen actions/Start').forEach(button => {
      button.disabled = disabled;
      button.setAttribute('aria-disabled', String(disabled));
    });
  }
  function durationAppearance() {
    for (const kind of ['study', 'break']) {
      const value = s[kind + 'Duration'],
        custom = !!s[kind + 'Custom'],
        draft = s[kind + 'Draft'],
        box = one(kind === 'study' ? 'Study-duration' : 'Break-duration');
      if (!box) continue;
      box.querySelectorAll('[data-duration]').forEach(button => button.setAttribute('aria-pressed', String(!custom && Number(button.dataset.duration) === value)));
      const input = box.querySelector('[data-custom-duration]');
      if (input) {
        if (document.activeElement !== input) input.value = draft ?? (custom ? String(value) : '');
        input.dataset.selected = String(custom);
        const invalid = draft != null && parseCustomDuration(draft) === null;
        input.setAttribute('aria-invalid', String(invalid));
        box.querySelector('.custom-time-error').hidden = !invalid;
      }
    }
    updateSetupContinue();
  }
  function setDuration(kind, value, custom = false) {
    if (!Object.hasOwn(durationPresets, kind) || !validDuration(value)) return false;
    s[kind + 'Duration'] = value;
    s[kind + 'Custom'] = custom;
    s[kind + 'Draft'] = custom ? String(value) : null;
    durationAppearance();
    scheduleSave();
    return true;
  }
  function updateCustomDuration(kind, raw) {
    if (!Object.hasOwn(durationPresets, kind)) return false;
    s[kind + 'Draft'] = raw;
    s[kind + 'Custom'] = true;
    const value = parseCustomDuration(raw);
    if (value !== null) s[kind + 'Duration'] = value;
    durationAppearance();
    if (value !== null) scheduleSave();
    return value !== null;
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
      input.addEventListener('input', () => input.setCustomValidity(''), {
        once: true
      });
      return;
    }
    if (!s.websites.includes(site) && s.websites.length < 100) s.websites.push(site);
    render();
    surface.querySelector('.website-input')?.focus();
  }
  function handleClick({
    has,
    contains,
    chain
  }) {
    if (['Setup', 'SetupTimes'].includes(s.state)) {
      if (has('Setup back')) {
        route('Setup');
        return true;
      }
      if (has('Add website')) {
        addWebsite();
        return true;
      }
      if (has('Remove click target') || has('Remove website')) {
        const row = chain.find(p => p.dataset.websiteIndex !== undefined);
        if (row) {
          s.websites.splice(Number(row.dataset.websiteIndex), 1);
          render();
        }
        return true;
      }
      const row = chain.find(p => p.dataset.durationGroup);
      if (row) {
        setDuration(row.dataset.durationGroup === 'Study-duration' ? 'study' : 'break', Number(row.dataset.duration));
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
    }
    return false;
  }
  return {
    setupInputs,
    renderDurationChoices,
    durationsReady,
    updateSetupContinue,
    durationAppearance,
    setDuration,
    updateCustomDuration,
    addWebsite,
    handleClick
  };
};
