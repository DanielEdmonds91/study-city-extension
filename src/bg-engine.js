'use strict';

(function (root) {
  const MAX_RATE = 8;
  const MINUTE_MS = 60 * 1000;

  function normalizeHost(input) {
    if (typeof input !== 'string') return null;
    let raw = input.trim().toLowerCase();
    if (!raw || /\s/.test(raw)) return null;
    if (/^(chrome|chrome-extension|about|data|javascript|file|edge|moz-extension):/i.test(raw)) {
      return null;
    }
    if (!/^[a-z]+:\/\//.test(raw)) {
      raw = 'https://' + raw;
    } else if (!/^https?:\/\//.test(raw)) {
      return null;
    }
    let hostname = '';
    try {
      hostname = new URL(raw).hostname.toLowerCase();
    } catch {
      return null;
    }
    hostname = hostname.replace(/^www\./, '').replace(/\.+$/, '');
    if (!hostname) return null;
    if (hostname !== 'localhost' && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(hostname)) {
      return null;
    }
    return hostname;
  }

  function hostFromUrl(url) {
    if (typeof url !== 'string') return null;
    if (url.startsWith('chrome-extension://')) return 'study-city';
    if (!/^https?:\/\//i.test(url)) return null;
    return normalizeHost(url);
  }

  function isStudyHost(state, host) {
    const clean = normalizeHost(host);
    if (!clean) return false;
    const saved = Array.isArray(state?.websites) ? state.websites : [];
    if (saved.some(site => clean === site || clean.endsWith('.' + site))) return true;
    const allowed = Array.isArray(state?.counted) ? state.counted : [];
    return allowed.includes(clean);
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function createInitialState(now = Date.now()) {
    return {
      schemaVersion: 2,
      state: 'Onboarding',
      panelOpen: true,
      tutorial: true,
      studyDuration: 25,
      breakDuration: 5,
      studyCustom: false,
      breakCustom: false,
      studyDraft: null,
      breakDraft: null,
      studyLeft: 25 * 60,
      breakLeft: 5 * 60,
      reminderLeft: 60,
      awayLeft: 60,
      rate: 1,
      earned: 0,
      lastEarned: 250,
      cityFrom: null,
      cityIntroPending: true,
      cityIntroStarted: false,
      cityIntroComplete: false,
      tutorialRewardClaimed: false,
      pendingReward: null,
      studyCompletionNotice: false,
      bricksExplained: false,
      plotExplained: false,
      constructionExplained: false,
      roadExplained: false,
      cityTutorialStep: null,
      studyVariant: null,
      websites: [],
      counted: [],
      balance: 20,
      infinite: false,
      notes: null,
      activeHost: 'docs.google.com',
      lastStudyHost: 'docs.google.com',
      lastStudyTabId: null,
      citySnapshot: null,
      pendingBricksDelta: 0,
      pendingBlockCompletions: 0,
      minuteCarryMs: 0,
      secCarryMs: 0,
      lastTickAt: now,
      timeScale: 1,
      bannerDismissedHost: null,
      nextNotificationSeq: 1,
      notifications: []
    };
  }

  function pushNotification(s, kind, title, message, action, now) {
    const seq = s.nextNotificationSeq || 1;
    s.nextNotificationSeq = seq + 1;
    const list = Array.isArray(s.notifications) ? s.notifications : [];
    list.push({ id: `${kind}-${seq}`, seq, kind, title, message, action, createdAt: now });
    s.notifications = list.slice(-5);
  }

  function enterBreakFromStudy(s, now) {
    s.counted = [];
    s.lastEarned = s.earned;
    s.studyLeft = 0;
    s.minuteCarryMs = 0;
    s.secCarryMs = 0;
    s.pendingBlockCompletions = (s.pendingBlockCompletions || 0) + 1;
    s.pendingReward = { kind: 'study', amount: s.lastEarned, balanceAfter: s.balance };
    s.state = 'City';
    s.cityFrom = 'Break';
    s.breakLeft = s.breakDuration * 60;
    s.studyCompletionNotice = true;
    s.bannerDismissedHost = null;
    pushNotification(
      s,
      'study-complete',
      'Time for a break!',
      'Study session complete. Open Study City.',
      'OPEN_CITY_TAB',
      now
    );
  }

  function expireReminder(s) {
    s.rate = 1;
    s.reminderLeft = 0;
    s.secCarryMs = 0;
    if (s.state === 'City') {
      s.cityFrom = 'Extended';
    } else if (s.state === 'Warning') {
      s.state = 'Paused';
    } else {
      s.state = 'City';
      s.cityFrom = 'Extended';
    }
  }

  function sync(state, now = Date.now()) {
    const valid = state && state.schemaVersion === 2 && typeof state.state === 'string';
    const s = clone(valid ? state : createInitialState(now));
    if (!Number.isFinite(s.lastTickAt)) s.lastTickAt = now;
    const scale = s.timeScale || 1;
    const rawElapsed = Math.max(0, now - s.lastTickAt);
    let elapsed = rawElapsed * scale;
    let virtualNow = s.lastTickAt;

    while (elapsed > 0) {
      if (s.state === 'Study' && isStudyHost(s, s.activeHost) && s.studyLeft > 0) {
        const remMs = Math.max(0, s.studyLeft * 1000 - (s.secCarryMs || 0));
        if (remMs <= 0) {
          enterBreakFromStudy(s, Math.round(virtualNow));
          continue;
        }
        const step = Math.min(elapsed, remMs);
        s.minuteCarryMs = (s.minuteCarryMs || 0) + step;
        while (s.minuteCarryMs >= MINUTE_MS) {
          const amount = 10 * (s.rate || 1);
          s.balance += amount;
          s.earned += amount;
          s.pendingBricksDelta = (s.pendingBricksDelta || 0) + amount;
          s.minuteCarryMs -= MINUTE_MS;
        }
        s.secCarryMs = (s.secCarryMs || 0) + step;
        const wholeSec = Math.floor(s.secCarryMs / 1000);
        if (wholeSec > 0) {
          s.studyLeft = Math.max(0, s.studyLeft - wholeSec);
          s.secCarryMs -= wholeSec * 1000;
        }
        elapsed -= step;
        virtualNow += step / scale;
        if (s.studyLeft <= 0) {
          if (s.minuteCarryMs >= MINUTE_MS - 1) {
            const amount = 10 * (s.rate || 1);
            s.balance += amount;
            s.earned += amount;
            s.pendingBricksDelta = (s.pendingBricksDelta || 0) + amount;
          }
          enterBreakFromStudy(s, Math.round(virtualNow));
        }
      } else if (s.state === 'Break' || (s.state === 'City' && s.cityFrom === 'Break')) {
        const remMs = Math.max(0, s.breakLeft * 1000 - (s.secCarryMs || 0));
        const step = Math.min(elapsed, remMs);
        s.secCarryMs = (s.secCarryMs || 0) + step;
        const wholeSec = Math.floor(s.secCarryMs / 1000);
        if (wholeSec > 0) {
          s.breakLeft = Math.max(0, s.breakLeft - wholeSec);
          s.secCarryMs -= wholeSec * 1000;
        }
        elapsed -= step;
        virtualNow += step / scale;
        if (s.breakLeft <= 0) {
          s.breakLeft = 0;
          s.secCarryMs = 0;
          s.reminderLeft = 60;
          s.cityFrom = null;
          s.studyCompletionNotice = false;
          s.state = 'Return';
          pushNotification(
            s,
            'break-finished',
            'Break finished',
            'Return to study to keep your earning rate.',
            'RETURN_TO_STUDY_TAB',
            Math.round(virtualNow)
          );
        }
      } else if (['Return', 'Warning'].includes(s.state) || (s.state === 'City' && s.cityFrom === 'Return')) {
        const remMs = Math.max(0, s.reminderLeft * 1000 - (s.secCarryMs || 0));
        const step = Math.min(elapsed, remMs);
        s.secCarryMs = (s.secCarryMs || 0) + step;
        const wholeSec = Math.floor(s.secCarryMs / 1000);
        if (wholeSec > 0) {
          s.reminderLeft = Math.max(0, s.reminderLeft - wholeSec);
          s.secCarryMs -= wholeSec * 1000;
        }
        elapsed -= step;
        virtualNow += step / scale;
        if (s.reminderLeft <= 0) {
          expireReminder(s);
        }
      } else if (s.state === 'Away') {
        const remMs = Math.max(0, s.awayLeft * 1000 - (s.secCarryMs || 0));
        const step = Math.min(elapsed, remMs);
        s.secCarryMs = (s.secCarryMs || 0) + step;
        const wholeSec = Math.floor(s.secCarryMs / 1000);
        if (wholeSec > 0) {
          s.awayLeft = Math.max(0, s.awayLeft - wholeSec);
          s.secCarryMs -= wholeSec * 1000;
        }
        elapsed -= step;
        virtualNow += step / scale;
        if (s.awayLeft <= 0) {
          s.awayLeft = 0;
          s.secCarryMs = 0;
          s.reminderLeft = 60;
          s.state = 'Warning';
        }
      } else {
        break;
      }
    }

    s.lastTickAt = now;
    return s;
  }

  const PATCH_KEYS = [
    'state', 'panelOpen', 'tutorial', 'studyDuration', 'breakDuration',
    'studyCustom', 'breakCustom', 'studyDraft', 'breakDraft',
    'studyLeft', 'breakLeft', 'reminderLeft', 'awayLeft', 'rate',
    'earned', 'lastEarned', 'cityFrom', 'cityIntroPending', 'cityIntroStarted',
    'cityIntroComplete', 'tutorialRewardClaimed', 'pendingReward',
    'studyCompletionNotice', 'bricksExplained', 'plotExplained',
    'constructionExplained', 'roadExplained', 'cityTutorialStep',
    'studyVariant', 'websites', 'counted', 'balance', 'infinite', 'notes',
    'citySnapshot'
  ];

  function reduce(state, action = {}, now = Date.now()) {
    const s = sync(state, now);
    const type = action.type;

    if (type === 'COMMIT_STATE') {
      const prevState = s.state;
      const patch = action.patch || {};
      const appliedDelta = Math.max(0, Number(action.appliedDelta) || 0);
      const appliedCompletions = Math.max(0, Number(action.appliedCompletions) || 0);
      s.pendingBricksDelta = Math.max(0, (s.pendingBricksDelta || 0) - appliedDelta);
      s.pendingBlockCompletions = Math.max(0, (s.pendingBlockCompletions || 0) - appliedCompletions);

      for (const k of PATCH_KEYS) {
        if (patch[k] !== undefined) {
          s[k] = k === 'counted' && Array.isArray(patch[k])
            ? [...new Set(patch[k])]
            : clone(patch[k]);
        }
      }
      if (patch.citySnapshot && Number.isSafeInteger(patch.citySnapshot.bricks) && patch.citySnapshot.bricks >= 0) {
        s.balance = patch.citySnapshot.bricks + (s.pendingBricksDelta || 0);
      } else if (patch.balance !== undefined && s.pendingBricksDelta > 0) {
        s.balance = patch.balance + s.pendingBricksDelta;
      }
      if (s.state !== prevState) {
        s.secCarryMs = 0;
        if (s.state === 'Study' && prevState !== 'Away' && prevState !== 'Warning' && prevState !== 'Paused') {
          s.minuteCarryMs = 0;
        }
      }
      if (s.state === 'Study' && !isStudyHost(s, s.activeHost)) {
        // Defer distracting transition only when explicitly triggered by SET_ACTIVE_HOST,
        // or keep Study when starting on study host.
      }
      return s;
    }

    if (type === 'SET_ACTIVE_HOST') {
      const rawHost = action.host;
      const host = rawHost === 'study-city' ? 'study-city' : normalizeHost(rawHost);
      if (!host) return s;
      s.activeHost = host;
      s.bannerDismissedHost = null;
      if (typeof action.tabId === 'number' && isStudyHost(s, host)) {
        s.lastStudyTabId = action.tabId;
      }
      if (isStudyHost(s, host)) {
        s.lastStudyHost = host;
        if (['Away', 'Warning', 'Paused'].includes(s.state)) {
          s.studyVariant = s.rate > 1 ? 'resumedBoosted' : 'resumed1';
          s.state = 'Study';
          s.secCarryMs = 0;
        }
      } else if (['Study', 'Recovered'].includes(s.state)) {
        s.state = 'Away';
        s.awayLeft = 60;
        s.secCarryMs = 0;
      }
      return s;
    }

    if (type === 'ALLOW_HOST_FOR_SESSION') {
      const host = normalizeHost(action.host || s.activeHost);
      if (host && host !== 'study-city' && !s.counted.includes(host)) {
        s.counted = [...s.counted, host];
      }
      if (['Away', 'Warning', 'Paused'].includes(s.state) && isStudyHost(s, s.activeHost)) {
        s.studyVariant = s.rate > 1 ? 'resumedBoosted' : 'resumed1';
        s.state = 'Study';
        s.secCarryMs = 0;
        s.bannerDismissedHost = null;
      }
      return s;
    }

    if (type === 'KEEP_BROWSING') {
      if (['Away', 'Warning', 'Paused'].includes(s.state)) {
        s.rate = 1;
        s.state = 'Paused';
        s.secCarryMs = 0;
        s.bannerDismissedHost = s.activeHost;
      }
      return s;
    }

    if (type === 'RETURN_TO_STUDY') {
      if (['Away', 'Warning', 'Paused'].includes(s.state)) {
        s.studyVariant = s.rate > 1 ? 'resumedBoosted' : 'resumed1';
        s.state = 'Study';
        s.secCarryMs = 0;
        s.bannerDismissedHost = null;
      } else if (s.state === 'Return' || s.state === 'Break' || (s.state === 'City' && ['Break', 'Return', 'Extended'].includes(s.cityFrom))) {
        const boost = s.cityFrom === 'Extended' ? 1 : Math.min(MAX_RATE, (s.rate || 1) * 2);
        s.rate = boost;
        s.counted = [];
        s.studyVariant = null;
        s.studyCompletionNotice = false;
        s.studyLeft = s.studyDuration * 60;
        s.earned = 0;
        s.cityFrom = null;
        s.secCarryMs = 0;
        s.minuteCarryMs = 0;
        s.state = 'Study';
      }
      return s;
    }

    if (type === 'SKIP_AHEAD') {
      if (s.state === 'Study') {
        const minutes = Math.ceil((s.studyLeft || 0) / 60);
        const due = minutes * 10 * (s.rate || 1);
        if (due > 0) {
          s.balance += due;
          s.earned += due;
          s.pendingBricksDelta = (s.pendingBricksDelta || 0) + due;
        }
        enterBreakFromStudy(s, now);
      } else if (s.state === 'Break' || (s.state === 'City' && s.cityFrom === 'Break')) {
        s.breakLeft = 0;
        s.secCarryMs = 0;
        s.reminderLeft = 60;
        s.cityFrom = null;
        s.studyCompletionNotice = false;
        s.state = 'Return';
        pushNotification(
          s,
          'break-finished',
          'Break finished',
          'Return to study to keep your earning rate.',
          'RETURN_TO_STUDY_TAB',
          now
        );
      } else if (s.state === 'Away') {
        s.awayLeft = 0;
        s.secCarryMs = 0;
        s.reminderLeft = 60;
        s.state = 'Warning';
      } else if (['Return', 'Warning'].includes(s.state) || (s.state === 'City' && s.cityFrom === 'Return')) {
        expireReminder(s);
      }
      return s;
    }

    if (type === 'CITY_SYNC') {
      if (action.snapshot && typeof action.snapshot === 'object') {
        s.citySnapshot = clone(action.snapshot);
        s.infinite = !!action.snapshot.infiniteBricks;
        const appliedDelta = Math.max(0, Number(action.appliedDelta) || 0);
        const appliedCompletions = Math.max(0, Number(action.appliedCompletions) || 0);
        s.pendingBricksDelta = Math.max(0, (s.pendingBricksDelta || 0) - appliedDelta);
        s.pendingBlockCompletions = Math.max(0, (s.pendingBlockCompletions || 0) - appliedCompletions);
        if (Number.isSafeInteger(action.snapshot.bricks) && action.snapshot.bricks >= 0) {
          s.balance = action.snapshot.bricks + (s.pendingBricksDelta || 0);
        }
      }
      return s;
    }

    if (type === 'SET_TIME_SCALE') {
      const ts = Number(action.timeScale);
      if ([1, 10, 60].includes(ts)) s.timeScale = ts;
      return s;
    }

    if (type === 'DISMISS_BANNER') {
      s.bannerDismissedHost = s.activeHost;
      return s;
    }

    if (type === 'CLEAR_NOTIFICATIONS') {
      if (action.id) {
        s.notifications = (s.notifications || []).filter(n => n.id !== action.id);
      } else {
        s.notifications = [];
      }
      return s;
    }

    if (type === 'RESET_ALL') {
      const fresh = createInitialState(now);
      fresh.timeScale = s.timeScale || 1;
      fresh.activeHost = s.activeHost || 'docs.google.com';
      return fresh;
    }

    return s;
  }

  function formatTimer(seconds) {
    const sec = Math.max(0, Math.round(seconds || 0));
    const m = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function getBadge(state) {
    const s = state || {};
    const phase = s.state === 'City' && s.cityFrom && s.cityFrom !== 'Intro' ? s.cityFrom : s.state;
    if (phase === 'Study') {
      const sec = Math.max(1, s.studyLeft || 0);
      const text = sec >= 60 ? `${Math.ceil(sec / 60)}m` : `${sec}s`;
      return { text, color: '#175cd3', title: `Study City — Studying (${formatTimer(sec)} left)` };
    }
    if (phase === 'Break') {
      const sec = Math.max(0, s.breakLeft || 0);
      const m = Math.floor(sec / 60);
      const rem = sec % 60;
      const text = m < 10 ? `${m}:${String(rem).padStart(2, '0')}` : `${m}m`;
      return { text, color: '#2e7d32', title: `Study City — Break (${formatTimer(sec)} left)` };
    }
    if (phase === 'Away') {
      const sec = Math.max(1, s.awayLeft || 0);
      return { text: `${sec}s`, color: '#b45309', title: `Study City — Off study list (${sec}s)` };
    }
    if (phase === 'Warning') {
      return { text: '!', color: '#b42318', title: 'Study City — Return to study to keep rate!' };
    }
    if (phase === 'Return') {
      return { text: '!', color: '#175cd3', title: 'Study City — Break finished! Return to study' };
    }
    if (phase === 'Paused' || phase === 'Extended') {
      return { text: 'II', color: '#59616e', title: phase === 'Paused' ? 'Study City — Paused' : 'Study City — Break extended' };
    }
    return { text: '', color: '#175cd3', title: 'Study City' };
  }

  function getNextDeadlineMs(state, now = Date.now()) {
    const s = state || {};
    const scale = Math.max(1, s.timeScale || 1);
    let sec = 0;
    if (s.state === 'Study' && isStudyHost(s, s.activeHost) && s.studyLeft > 0) sec = s.studyLeft;
    else if (s.state === 'Break' || (s.state === 'City' && s.cityFrom === 'Break')) sec = s.breakLeft;
    else if (['Return', 'Warning'].includes(s.state) || (s.state === 'City' && s.cityFrom === 'Return')) sec = s.reminderLeft;
    else if (s.state === 'Away') sec = s.awayLeft;
    if (!sec || sec <= 0) return null;
    const carry = s.secCarryMs || 0;
    const virtualRemainingMs = Math.max(100, sec * 1000 - carry);
    return Math.round(now + virtualRemainingMs / scale);
  }

  function shouldShowBanner(state, host) {
    const s = state || {};
    const clean = normalizeHost(host);
    if (!clean || clean === 'study-city') return false;
    if (!['Away', 'Warning'].includes(s.state)) return false;
    if (isStudyHost(s, clean)) return false;
    return s.bannerDismissedHost !== clean;
  }

  const api = {
    MAX_RATE,
    normalizeHost,
    hostFromUrl,
    isStudyHost,
    createInitialState,
    sync,
    reduce,
    formatTimer,
    getBadge,
    getNextDeadlineMs,
    shouldShowBanner
  };

  root.StudyCityBgEngine = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
