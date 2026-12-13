'use strict';

(() => {
  const params = new URLSearchParams(location.search);
  if (params.has('embed')) return;

  const Runtime = window.StudyCityRuntime;
  const game = () => window.studyCity;
  if (!Runtime || !game()) return;

  document.documentElement.classList.add('ext-tab');

  let hydrated = false;
  let applyingRemote = false;
  let lastCommittedJson = '';
  let syncChain = Promise.resolve();

  const enqueue = fn => {
    syncChain = syncChain.then(fn, fn);
    return syncChain;
  };

  async function syncFromRemote(remote) {
    const g = game();
    if (!g || !remote) return;
    applyingRemote = true;
    try {
      const hasValidSnap = !!(remote.citySnapshot && Array.isArray(remote.citySnapshot.cells));
      if (hasValidSnap) {
        const currentJson = JSON.stringify(g.exportState());
        const remoteJson = JSON.stringify(remote.citySnapshot);
        if (!hydrated || currentJson !== remoteJson) {
          g.restoreState(remote.citySnapshot);
        }
      } else {
        if (hydrated) g.reset();
        if (Number.isSafeInteger(remote.balance) && remote.balance >= 0) {
          g.setBalance(remote.balance);
        }
      }

      const delta = Math.max(0, Number(remote.pendingBricksDelta) || 0);
      const completions = Math.max(0, Number(remote.pendingBlockCompletions) || 0);
      if (delta > 0) g.creditBricks(delta);
      if (completions > 0) g.completeStudyBlock();

      const exported = g.exportState();
      if (remote.infinite && !exported.infiniteBricks) {
        const chk = document.getElementById('infiniteBricks');
        if (chk && !chk.checked) {
          chk.checked = true;
          chk.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }

      const finalSnap = g.exportState();
      lastCommittedJson = JSON.stringify(finalSnap);
      hydrated = true;

      if (delta > 0 || completions > 0) {
        await Runtime.dispatch({
          type: 'CITY_SYNC',
          snapshot: finalSnap,
          appliedDelta: delta,
          appliedCompletions: completions
        });
      }
    } finally {
      applyingRemote = false;
    }
  }

  window.addEventListener('study-city-local-change', () => {
    if (!hydrated || applyingRemote) return;
    const g = game();
    if (!g) return;
    const snap = g.exportState();
    const json = JSON.stringify(snap);
    if (json === lastCommittedJson) return;
    lastCommittedJson = json;
    enqueue(() => Runtime.dispatch({
      type: 'CITY_SYNC',
      snapshot: snap,
      appliedDelta: 0,
      appliedCompletions: 0
    }));
  });

  Runtime.subscribe(remote => {
    enqueue(() => syncFromRemote(remote));
  });

  enqueue(async () => syncFromRemote(await Runtime.getState()));
})();
