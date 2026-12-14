'use strict';

globalThis.StudyCityControllers ??= {};
globalThis.StudyCityControllers.studySession = function ({
  s,
  game,
  nextRate,
  route,
  captureNotes,
  render,
  update,
  isStudyPage,
  isResetting,
  onStudyComplete = () => {}
}) {
  let clockCarry = 0;
  function resumeStudy(boost = false, open = true) {
    s.counted.clear();
    s.studyVariant = null;
    s.studyCompletionNotice = false;
    if (boost) s.rate = nextRate();
    s.page = 'Study';
    s.activeTab = 'Study';
    if (!s.tabs.includes('Study')) s.tabs.unshift('Study');
    s.tabPages.Study = 'Study';
    s.studyLeft = s.studyDuration * 60;
    s.earned = 0;
    clockCarry = 0;
    s.cityFrom = null;
    route('Study', open);
  }
  function finishStudy() {
    if (s.state !== 'Study') return;
    const minutes = s.studyLeft / 60;
    const due = Math.ceil(minutes) * StudyCityControllers.studyBricksPerMinute(s.rate);
    game()?.creditBricks(due);
    s.earned += due;
    completeStudyBlock();
  }
  function completeStudyBlock() {
    s.counted.clear();
    s.lastEarned = s.earned;
    s.studyLeft = 0;
    game()?.completeStudyBlock();
    s.breakLeft = s.breakDuration * 60;
    clockCarry = 0;
    s.cityFrom = 'Break';
    // Queue the existing city/reward flow without opening it or rebuilding the
    // document the user is working in. The break runs immediately, including while building.
    s.state = 'City';
    s.panelOpen = false;
    s.studyCompletionNotice = true;
    onStudyComplete(s.lastEarned);
    update();
  }
  function finishBreak() {
    if (s.state !== 'Break' && !(s.state === 'City' && s.cityFrom === 'Break')) return;
    clockCarry = 0;
    s.breakLeft = 0;
    s.reminderLeft = 60;
    s.cityFrom = null;
    s.studyCompletionNotice = false;
    route('Return', true);
  }
  function expireReminder() {
    s.rate = 1;
    if (s.state === 'City') { s.cityFrom = 'Extended'; update(); }
    else if (s.state === 'Warning') route('Paused', s.panelOpen);
    else { s.cityFrom = 'Extended'; route('City', s.panelOpen); }
  }
  function showCity() {
    if (s.state !== 'City') s.cityFrom = s.state;
    route('City');
  }
  function minimise() {
    if (s.state === 'Return' && s.page === 'Study') {
      s.tutorial = false;
      resumeStudy(true, false);
      return;
    }
    s.tutorial = false;
    s.panelOpen = false;
    captureNotes();
    render();
  }
  function reopen() {
    if (s.panelOpen) {
      minimise();
      return;
    }
    s.studyCompletionNotice = false;
    if (['Break', 'Extended'].includes(s.state)) { s.cityFrom = s.state; s.state = 'City'; }
    s.panelOpen = true;
    render();
  }
  function tickSeconds(count) {
    if (isResetting()) return;
    for (let i = 0; i < count; i++) {
      if (s.state === 'Study' && isStudyPage()) {
        s.studyLeft = Math.max(0, s.studyLeft - 60);
        const amount = StudyCityControllers.studyBricksPerMinute(s.rate);
        game()?.creditBricks(amount);
        s.earned += amount;
        if (s.studyLeft === 0) {
          completeStudyBlock();
        }
      } else if (s.state === 'Break' || s.state === 'City' && s.cityFrom === 'Break') {
        s.breakLeft = Math.max(0, s.breakLeft - 5);
        if (s.breakLeft === 0) finishBreak();
      } else if (['Return', 'Warning'].includes(s.state) || s.state === 'City' && s.cityFrom === 'Return') {
        s.reminderLeft = Math.max(0, s.reminderLeft - 1);
        if (s.reminderLeft === 0) expireReminder();
      } else if (s.state === 'Away') {
        s.awayLeft = Math.max(0, s.awayLeft - 1);
        if (s.awayLeft === 0) {
          s.reminderLeft = 60;
          route('Warning');
        }
      }
      if (s.videoPlaying && s.page === 'Video') s.videoSeconds = Math.min(504, s.videoSeconds + 1);
    }
    update();
  }
  function startConfiguredStudy() {
    s.counted.clear();
    s.studyCompletionNotice = false;
    s.studyLeft = s.studyDuration * 60;
    s.breakLeft = s.breakDuration * 60;
    s.earned = 0;
    clockCarry = 0;
    s.studyVariant = null;
    s.page = 'Study';
    s.activeTab = 'Study';
    if (!s.tabs.includes('Study')) s.tabs.unshift('Study');
    s.cityIntroPending = false;
    route('Study');
  }
  function endSession() {
    s.counted.clear();
    s.videoPlaying = false;
    route('Ended');
  }
  function handleClick({
    has,
    contains
  }) {
    if (has('End-session')) {
      return true;
    }
    if (has('End-session confirmed')) {
      endSession();
      return true;
    }
    if (has('Restart')) {
      s.rate = 1;
      s.counted.clear();
      s.studyVariant = null;
      s.studyDuration = 25;
      s.breakDuration = 5;
      s.studyCustom = false;
      s.breakCustom = false;
      s.studyDraft = null;
      s.breakDraft = null;
      route('Setup');
      return true;
    }
    if (has('Skip ahead')) {
      if (s.state === 'Study') finishStudy();else if (s.state === 'Break' || s.state === 'City' && s.cityFrom === 'Break') finishBreak();else if (s.state === 'Away') {
        s.reminderLeft = 60;
        route('Warning');
      } else if (['Return', 'Warning'].includes(s.state)) expireReminder();
      return true;
    }
    if (contains('Screen actions/Edit city')) {
      if (s.state === 'Return') {
        // Give this editing visit a genuine extra break minute. The reminder
        // restarts only when that extra break ends; no payout or rate change.
        s.breakLeft = 60;
        s.reminderLeft = 60;
        s.cityFrom = 'Break';
        clockCarry = 0;
        route('City');
      } else showCity();
      return true;
    }
    if (s.state === 'City' && has('Done')) {
      if (game()?.hasBlockedPlans?.()) {
        game()?.showBlockedRoadHint?.();
        return true;
      }
      if (s.cityFrom) {
        const state = s.cityFrom;
        s.cityFrom = null;
        if (state === 'Intro') {
          s.cityIntroComplete = true;
          route('Setup');
        } else if (state === 'Break') resumeStudy(true);
        else if (state === 'Extended') { s.rate = 1; resumeStudy(); }
        else route(state);
      } else {
        if (s.breakLeft > 0) resumeStudy(true);
        else route('Return');
      }
      ;
      return true;
    }
    if (s.state === 'Break' && has('Early')) {
      resumeStudy(true);
      return true;
    }
    if (s.state === 'Return' && has('Return')) {
      s.tutorial = false;
      resumeStudy(true, false);
      return true;
    }
    if (s.state === 'Extended' && has('Resume')) {
      s.rate = 1;
      resumeStudy();
      return true;
    }
    if (['Away', 'Warning', 'Paused'].includes(s.state) && contains('Screen actions/Count')) {
      const host = StudyCityControllers.studyWebsiteHost(s);
      if (!host) return true;
      s.counted.add(host);
      s.awayLeft = 0;
      s.reminderLeft = 0;
      s.studyVariant = null;
      route('Study');
      return true;
    }
    if (contains('Screen actions/Recover') || s.state === 'Paused' && contains('Screen actions/Resume')) {
      const warning = s.state === 'Warning';
      s.page = 'Study';
      s.activeTab = 'Study';
      if (!s.tabs.includes('Study')) s.tabs.unshift('Study');
      s.tabPages.Study = 'Study';
      s.studyVariant = s.rate > 1 ? 'resumedBoosted' : 'resumed1';
      if (warning && s.rate > 1) route('Recovered');else route('Study');
      return true;
    }
    if (s.state === 'Warning' && has('Browse')) {
      s.rate = 1;
      route('Paused');
      return true;
    }
    if (s.state === 'Recovered' && contains('Screen actions/Continue')) {
      route('Study');
      return true;
    }
    return false;
  }
  return {
    startConfiguredStudy,
    endSession,
    handleClick,
    resumeStudy,
    finishStudy,
    finishBreak,
    expireReminder,
    showCity,
    minimise,
    reopen,
    tickSeconds,
    resetClock() {
      clockCarry = 0;
    }
  };
};
