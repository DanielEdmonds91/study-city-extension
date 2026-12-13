'use strict';

globalThis.StudyCityControllers ??= {};
// rate is the combo multiplier; brick earnings use this shared base rate.
globalThis.StudyCityControllers.studyBricksPerMinute = rate => 10 * rate;
// The browser in this prototype simulates these pages, not arbitrary real tabs.
// Session exceptions are exact hosts so a different page in the same tab cannot inherit one.
globalThis.StudyCityControllers.studyWebsiteHost = s => s.activeHost || (s.page === 'Study' ? 'docs.google.com' : ['YouTube', 'Video'].includes(s.page) ? 'youtube.com' : null);
globalThis.StudyCityControllers.isSessionStudyWebsite = s => {
  const host = StudyCityControllers.studyWebsiteHost(s);
  return !!host && s.counted.has(host);
};
globalThis.StudyCityControllers.sanitizeNotes = function (html) {
  if (html == null) return null;
  const text = String(html);
  const allowedTags = new Set(['b', 'strong', 'i', 'em', 'u', 'br', 'p', 'div', 'span', 'ul', 'ol', 'li']);
  const dropSubtree = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript', 'head', 'meta', 'link']);
  if (typeof globalThis.DOMParser === 'function') {
    const parsed = new globalThis.DOMParser().parseFromString(text, 'text/html');
    const serialize = node => {
      if (node.nodeType === 3) return node.nodeValue.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toLowerCase();
      if (dropSubtree.has(tag)) return '';
      if (tag === 'br') return '<br>';
      const inner = [...node.childNodes].map(serialize).join('');
      return allowedTags.has(tag) ? `<${tag}>${inner}</${tag}>` : inner;
    };
    return [...(parsed.body?.childNodes || [])].map(serialize).join('');
  }
  const dropPattern = /<\s*(script|style|iframe|object|embed|svg|math|template|noscript|head|meta|link)(?=[\s/>])[^>]*>[\s\S]*?(?:<\s*\/\s*\1\s*>|$)/gi;
  const tagPattern = /<((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  let out = text;
  let prev;
  do {
    prev = out;
    out = out.replace(/<!--[\s\S]*?-->/g, '');
    let dropped;
    do {
      dropped = out;
      out = out.replace(dropPattern, '');
    } while (out !== dropped);
    out = out.replace(tagPattern, (_, inner) => {
      const match = /^\s*(\/?)\s*([a-zA-Z0-9-]+)(?=[\s/]|$)/.exec(inner);
      if (!match) return '';
      const slash = match[1];
      const tag = match[2].toLowerCase();
      if (!allowedTags.has(tag)) return '';
      if (tag === 'br') return slash ? '' : '<br>';
      return `<${slash}${tag}>`;
    });
  } while (out !== prev);
  return out.replace(/(<(?:\/?(?:b|strong|i|em|u|p|div|span|ul|ol|li)|br)>)|</gi, (_, safe) => safe || '&lt;');
};
globalThis.StudyCityControllers.appState = function () {
  const screenKeys = {
    Onboarding: 'screen-4104-11351',
    Setup: 'screen-4104-11627',
    SetupTimes: 'screen-4104-11627',
    Study: 'screen-4104-11358',
    City: 'city',
    Break: 'screen-4104-11422',
    Return: 'screen-4104-11475',
    Extended: 'screen-4104-11488',
    Away: 'screen-4104-11495',
    Warning: 'screen-4104-11501',
    Recovered: 'screen-4104-11516',
    Paused: 'screen-4104-11523',
    Ended: 'screen-4104-11760'
  };
  const initialState = () => ({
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
    videoForward: false,
    websites: [],
    counted: new Set(), // Exact website hosts allowed for the current study session only.
    page: 'Study',
    activeTab: 'Study',
    tabs: ['Study', 'YouTube'],
    tabPages: {
      Study: 'Study',
      YouTube: 'YouTube'
    },
    history: ['Study'],
    historyIndex: 0,
    bookmark: false,
    popup: null,
    notes: null,
    videoPlaying: false,
    videoSeconds: 0,
    subscribed: false,
    balance: 20,
    infinite: false
  });
  const durationPresets = {
    study: [20, 25, 30],
    break: [5, 10, 15]
  };
  const validDuration = value => Number.isInteger(value) && value >= 1 && value <= 999;
  const parseCustomDuration = text => /^\d{1,3}$/.test(text.trim()) && validDuration(Number(text)) ? Number(text) : null;
  return {
    screenKeys,
    initialState,
    durationPresets,
    validDuration,
    parseCustomDuration
  };
};
