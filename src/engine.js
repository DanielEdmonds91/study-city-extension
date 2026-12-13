'use strict';

(function (root) {
  const MAX_RATE = 8;
  const AWAY_MS = 60 * 1000;
  const WARNING_MS = 60 * 1000;
  const RETURN_MS = 60 * 1000;
  const EXTRA_BREAK_MS = 60 * 1000;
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
    const allowed = Array.isArray(state?.sessionAllowedHosts) ? state.sessionAllowedHosts : [];
    return allowed.includes(clean);
  }

  function clone(state) {
    return JSON.parse(JSON.stringify(state));
  }

  function createInitialState(now = Date.now()) {
    return {
      phase: 'onboarding',
      studyDuration: 25,
      breakDuration: 5,
      websites: ['docs.google.com', 'canvas.aut.ac.nz'],
      sessionAllowedHosts: [],
      rate: 1,
      studyRemainingMs: 25 * MINUTE_MS,
      remainingMs: 25 * MINUTE_MS,
      minuteProgressMs: 0,
      lastTickAt: now,
      earnedThisSession: 0,
      lastEarned: 0,
      blocksCompleted: 0,
      bricksBalance: 180,
      pendingBricksDelta: 0,
      pendingBlockCompletions: 0,
      pendingReward: null,
      activeHost: 'docs.google.com',
      lastStudyHost: 'docs.google.com',
      lastStudyTabId: null,
      citySnapshot: null,
      infinite: false,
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

  function completeStudyBlock(s, now, { creditIncompleteRemainder = false } = {}) {
    if (creditIncompleteRemainder && s.remainingMs > 0) {
      const remMinutes = Math.ceil((s.remainingMs + s.minuteProgressMs) / MINUTE_MS);
      // Only add uncredited minutes left in remainingMs.
      const wholeMinutes = Math.ceil(s.remainingMs / MINUTE_MS);
      const amount = wholeMinutes * 10 * s.rate;
      if (amount > 0) {
        s.bricksBalance += amount;
        s.earnedThisSession += amount;
        s.pendingBricksDelta += amount;
      }
      s.remainingMs = 0;
      s.studyRemainingMs = 0;
      s.minuteProgressMs = 0;
    } else if (s.minuteProgressMs >= MINUTE_MS - 1) {
      const bonus = Math.floor((s.minuteProgressMs + 1) / MINUTE_MS) * 10 * s.rate;
      s.bricksBalance += bonus;
      s.earnedThisSession += bonus;
      s.pendingBricksDelta += bonus;
      s.minuteProgressMs = 0;
    } else {
      s.minuteProgressMs = 0;
    }
    s.lastEarned = s.earnedThisSession;
    s.blocksCompleted += 1;
    s.pendingBlockCompletions += 1;
    s.pendingReward = {
      kind: 'study',
      amount: s.lastEarned,
      blocksCompleted: s.blocksCompleted,
      createdAt: now
    };
    s.sessionAllowedHosts = [];
    s.bannerDismissedHost = null;
    s.phase = 'break';
    s.studyRemainingMs = 0;
    s.remainingMs = s.breakDuration * MINUTE_MS;
    pushNotification(
      s,
      'study-complete',
      'Study block complete!',
      `+${s.lastEarned} bricks earned — open your City tab to build.`,
      'OPEN_CITY_TAB',
      now
    );
  }

  function sync(state, now = Date.now()) {
    const s = clone(state || createInitialState(now));
    if (!Number.isFinite(s.lastTickAt)) s.lastTickAt = now;
    const rawElapsed = Math.max(0, now - s.lastTickAt);
    let elapsed = rawElapsed * (s.timeScale || 1);
    const scale = s.timeScale || 1;
    let virtualNow = s.lastTickAt;

    while (elapsed > 0) {
      if (s.phase === 'study') {
        const step = Math.min(elapsed, s.remainingMs);
        s.minuteProgressMs += step;
        while (s.minuteProgressMs >= MINUTE_MS) {
          const perMin = 10 * s.rate;
          s.bricksBalance += perMin;
          s.earnedThisSession += perMin;
          s.pendingBricksDelta += perMin;
          s.minuteProgressMs -= MINUTE_MS;
        }
        s.remainingMs = Math.max(0, s.remainingMs - step);
        s.studyRemainingMs = s.remainingMs;
        elapsed -= step;
        virtualNow += step / scale;
        if (s.remainingMs <= 0) {
          completeStudyBlock(s, Math.round(virtualNow));
        }
      } else if (s.phase === 'away') {
        const step = Math.min(elapsed, s.remainingMs);
        s.remainingMs = Math.max(0, s.remainingMs - step);
        elapsed -= step;
        virtualNow += step / scale;
        if (s.remainingMs <= 0) {
          s.phase = 'warning';
          s.remainingMs = WARNING_MS;
          const hostLabel = s.activeHost && s.activeHost !== 'study-city' ? s.activeHost : 'This tab';
          pushNotification(
            s,
            'distraction-warning',
            s.rate > 1 ? `Keep your ${s.rate}× rate!` : 'Study paused soon',
            `${hostLabel} isn't on your study list. Return within 60s.`,
            'RETURN_TO_STUDY_TAB',
            Math.round(virtualNow)
          );
        }
      } else if (s.phase === 'warning') {
        const step = Math.min(elapsed, s.remainingMs);
        s.remainingMs = Math.max(0, s.remainingMs - step);
        elapsed -= step;
        virtualNow += step / scale;
        if (s.remainingMs <= 0) {
          s.rate = 1;
          s.phase = 'paused';
          s.remainingMs = 0;
        }
      } else if (s.phase === 'break') {
        const step = Math.min(elapsed, s.remainingMs);
        s.remainingMs = Math.max(0, s.remainingMs - step);
        elapsed -= step;
        virtualNow += step / scale;
        if (s.remainingMs <= 0) {
          s.phase = 'return';
          s.remainingMs = RETURN_MS;
          const nextR = Math.min(MAX_RATE, s.rate * 2);
          pushNotification(
            s,
            'break-return',
            'Break finished!',
            `Return within 60s to earn at ${nextR}× (${10 * nextR} bricks/min).`,
            'RETURN_TO_STUDY_TAB',
            Math.round(virtualNow)
          );
        }
      } else if (s.phase === 'return') {
        const step = Math.min(elapsed, s.remainingMs);
        s.remainingMs = Math.max(0, s.remainingMs - step);
        elapsed -= step;
        virtualNow += step / scale;
        if (s.remainingMs <= 0) {
          s.rate = 1;
          s.phase = 'extended';
          s.remainingMs = 0;
        }
      } else {
        break;
      }
    }

    s.lastTickAt = now;
    return s;
  }

  function startStudyBlock(s, { nextBoost = false } = {}) {
    if (nextBoost) s.rate = Math.min(MAX_RATE, (s.rate || 1) * 2);
    s.phase = 'study';
    s.studyRemainingMs = s.studyDuration * MINUTE_MS;
    s.remainingMs = s.studyRemainingMs;
    s.minuteProgressMs = 0;
    s.earnedThisSession = 0;
    s.sessionAllowedHosts = [];
    s.bannerDismissedHost = null;
  }

  function reduce(state, action = {}, now = Date.now()) {
    const s = sync(state, now);
    const type = action.type;

    if (type === 'GO_SETUP') {
      s.phase = 'setup';
      return s;
    }

    if (type === 'ADD_WEBSITE') {
      const host = normalizeHost(action.host);
      if (host && !s.websites.includes(host)) {
        s.websites = [...s.websites, host];
        if (['away', 'warning', 'paused'].includes(s.phase) && isStudyHost(s, s.activeHost)) {
          s.phase = 'study';
          s.remainingMs = s.studyRemainingMs;
          s.lastStudyHost = s.activeHost;
          s.bannerDismissedHost = null;
        }
      }
      return s;
    }

    if (type === 'REMOVE_WEBSITE') {
      const host = normalizeHost(action.host) || action.host;
      s.websites = s.websites.filter(w => w !== host);
      return s;
    }

    if (type === 'SET_DURATIONS') {
      if (Number.isFinite(Number(action.studyDuration))) {
        const sd = Math.round(Number(action.studyDuration));
        if (sd >= 1 && sd <= 180) {
          s.studyDuration = sd;
          if (['onboarding', 'setup', 'ended'].includes(s.phase)) {
            s.studyRemainingMs = sd * MINUTE_MS;
            s.remainingMs = s.studyRemainingMs;
          }
        }
      }
      if (Number.isFinite(Number(action.breakDuration))) {
        const bd = Math.round(Number(action.breakDuration));
        if (bd >= 1 && bd <= 60) s.breakDuration = bd;
      }
      return s;
    }

    if (type === 'START_STUDY') {
      s.rate = 1;
      startStudyBlock(s, { nextBoost: false });
      if (s.activeHost && isStudyHost(s, s.activeHost)) {
        s.lastStudyHost = s.activeHost;
      } else if (s.websites.length) {
        s.lastStudyHost = s.websites[0];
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
        if (['away', 'warning', 'paused'].includes(s.phase)) {
          s.phase = 'study';
          s.remainingMs = s.studyRemainingMs;
        }
      } else if (s.phase === 'study') {
        s.phase = 'away';
        s.remainingMs = AWAY_MS;
      }
      return s;
    }

    if (type === 'ALLOW_HOST_FOR_SESSION') {
      const host = normalizeHost(action.host || s.activeHost);
      if (host && host !== 'study-city' && !s.sessionAllowedHosts.includes(host)) {
        s.sessionAllowedHosts = [...s.sessionAllowedHosts, host];
      }
      if (['away', 'warning', 'paused'].includes(s.phase) && isStudyHost(s, s.activeHost)) {
        s.phase = 'study';
        s.remainingMs = s.studyRemainingMs;
        s.lastStudyHost = s.activeHost;
        s.bannerDismissedHost = null;
      }
      return s;
    }

    if (type === 'KEEP_BROWSING') {
      if (['away', 'warning', 'paused'].includes(s.phase)) {
        s.rate = 1;
        s.phase = 'paused';
        s.remainingMs = 0;
      }
      return s;
    }

    if (type === 'START_BREAK_RETURN_STUDY') {
      if (s.phase === 'break' || s.phase === 'return') {
        startStudyBlock(s, { nextBoost: true });
      } else if (s.phase === 'extended') {
        s.rate = 1;
        startStudyBlock(s, { nextBoost: false });
      }
      if (s.activeHost && isStudyHost(s, s.activeHost)) {
        s.lastStudyHost = s.activeHost;
      }
      return s;
    }

    if (type === 'EXTRA_BREAK_MINUTE') {
      if (s.phase === 'return' || s.phase === 'break') {
        s.phase = 'break';
        s.remainingMs = Math.max(0, s.remainingMs) + EXTRA_BREAK_MS;
      } else if (s.phase === 'extended') {
        s.rate = 1;
        s.phase = 'break';
        s.remainingMs = EXTRA_BREAK_MS;
      }
      return s;
    }

    if (type === 'END_SESSION') {
      s.phase = 'ended';
      s.remainingMs = 0;
      s.minuteProgressMs = 0;
      s.sessionAllowedHosts = [];
      s.bannerDismissedHost = null;
      return s;
    }

    if (type === 'SKIP_PHASE') {
      if (s.phase === 'study') {
        completeStudyBlock(s, now, { creditIncompleteRemainder: true });
      } else if (s.phase === 'away') {
        s.phase = 'warning';
        s.remainingMs = WARNING_MS;
        const hostLabel = s.activeHost && s.activeHost !== 'study-city' ? s.activeHost : 'This tab';
        pushNotification(
          s,
          'distraction-warning',
          s.rate > 1 ? `Keep your ${s.rate}× rate!` : 'Study paused soon',
          `${hostLabel} isn't on your study list. Return within 60s.`,
          'RETURN_TO_STUDY_TAB',
          now
        );
      } else if (s.phase === 'warning') {
        s.rate = 1;
        s.phase = 'paused';
        s.remainingMs = 0;
      } else if (s.phase === 'break') {
        s.phase = 'return';
        s.remainingMs = RETURN_MS;
        const nextR = Math.min(MAX_RATE, s.rate * 2);
        pushNotification(
          s,
          'break-return',
          'Break finished!',
          `Return within 60s to earn at ${nextR}× (${10 * nextR} bricks/min).`,
          'RETURN_TO_STUDY_TAB',
          now
        );
      } else if (s.phase === 'return') {
        s.rate = 1;
        s.phase = 'extended';
        s.remainingMs = 0;
      }
      return s;
    }

    if (type === 'SET_TIME_SCALE') {
      const ts = Number(action.timeScale);
      if ([1, 10, 60].includes(ts)) s.timeScale = ts;
      return s;
    }

    if (type === 'ADD_TEST_BRICKS') {
      const amount = Number.isFinite(Number(action.amount)) ? Math.round(Number(action.amount)) : 100;
      if (amount > 0) {
        s.bricksBalance += amount;
        s.pendingBricksDelta += amount;
      }
      return s;
    }

    if (type === 'CITY_SYNC') {
      if (action.snapshot && typeof action.snapshot === 'object') {
        s.citySnapshot = clone(action.snapshot);
        s.infinite = !!action.snapshot.infiniteBricks;
        const appliedDelta = Math.max(0, Number(action.appliedDelta) || 0);
        const appliedCompletions = Math.max(0, Number(action.appliedCompletions) || 0);
        s.pendingBricksDelta = Math.max(0, s.pendingBricksDelta - appliedDelta);
        s.pendingBlockCompletions = Math.max(0, s.pendingBlockCompletions - appliedCompletions);
        if (Number.isSafeInteger(action.snapshot.bricks) && action.snapshot.bricks >= 0) {
          s.bricksBalance = action.snapshot.bricks + s.pendingBricksDelta;
        }
      }
      return s;
    }

    if (type === 'DISMISS_REWARD') {
      s.pendingReward = null;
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
      return fresh;
    }

    return s;
  }

  function formatTimer(ms) {
    const totalSec = Math.max(0, Math.ceil((ms || 0) / 1000));
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }

  function getBadge(state) {
    const s = state || {};
    if (s.phase === 'study') {
      const ms = s.remainingMs || 0;
      const text = ms >= MINUTE_MS ? `${Math.ceil(ms / MINUTE_MS)}m` : `${Math.max(1, Math.ceil(ms / 1000))}s`;
      return { text, color: '#175cd3', title: `Study City — Studying (${formatTimer(ms)} left)` };
    }
    if (s.phase === 'break') {
      const ms = s.remainingMs || 0;
      const sec = Math.max(0, Math.ceil(ms / 1000));
      const m = Math.floor(sec / 60);
      const rem = sec % 60;
      const text = m < 10 ? `${m}:${String(rem).padStart(2, '0')}` : `${m}m`;
      return { text, color: '#2e7d32', title: `Study City — Break (${formatTimer(ms)} left)` };
    }
    if (s.phase === 'away') {
      const sec = Math.max(1, Math.ceil((s.remainingMs || 0) / 1000));
      return { text: `${sec}s`, color: '#b45309', title: `Study City — Off study site (${sec}s grace)` };
    }
    if (s.phase === 'warning') {
      return { text: '!', color: '#d92d20', title: 'Study City — Return to study before rate resets!' };
    }
    if (s.phase === 'return') {
      return { text: 'GO', color: '#175cd3', title: 'Study City — Break finished! Return to double your rate' };
    }
    if (s.phase === 'paused' || s.phase === 'extended') {
      return { text: '⏸', color: '#59616e', title: s.phase === 'paused' ? 'Study City — Paused' : 'Study City — Break extended' };
    }
    return { text: '', color: '#175cd3', title: 'Study City' };
  }

  const api = {
    MAX_RATE,
    AWAY_MS,
    WARNING_MS,
    RETURN_MS,
    normalizeHost,
    hostFromUrl,
    isStudyHost,
    createInitialState,
    sync,
    reduce,
    formatTimer,
    getBadge
  };

  root.StudyCityEngine = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
