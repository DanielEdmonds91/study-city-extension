(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const embedded = new URLSearchParams(location.search).has('embed');
  if (embedded) {
    document.documentElement.classList.add('embedded');
    const s = document.createElement('style');
    s.textContent = 'html.embedded,html.embedded body{background:transparent;margin:0;padding:0;width:100%;height:100%;overflow:hidden}.embedded .city{width:100%;min-height:0;height:100%;border:0;border-radius:0;padding:0;background:transparent}.embedded .header,.embedded .resources,.embedded .study-track{display:none}.embedded .play-area{min-height:0!important;display:block;height:100%}.embedded .map-surface{position:absolute;top:116px;left:0;width:100%;height:340px;margin:0}.embedded .map-surface canvas{height:340px}.embedded .test-controls{position:absolute;top:8px;left:8px;margin:0;font-size:12px;line-height:18px;gap:8px}.embedded .test-controls button{font-size:12px;padding:6px 8px}.embedded .test-controls input{width:16px;height:16px}.embedded .city:has(.project:not([hidden])){min-height:0}';
    s.textContent += '.embedded.city-guide .map-surface{top:0;height:100%}.embedded.city-guide .map-surface canvas{height:100%}.embedded.city-guide .test-controls{display:none}';
    document.head.append(s);
  }
  const N = globalThis.StudyCityMap.size,
    START = globalThis.StudyCityMap.start,
    MapData = globalThis.StudyCityMap,
    TW = 88,
    TH = 44,
    WATER_DROP = 13;
  const Rules = globalThis.StudyCityRules,
    ASSETS = globalThis.CITY_ASSETS;
  let view = {
      scale: 1,
      x: 336,
      y: 174
    },
    hitAreas = [];
  const artwork = {},
    spriteCache = new Map();
  let cameraView = null,
    cameraSize = null,
    cameraBounds = null,
    centreRequested = false;
  let tutorialFocus = null, tutorialCameraTransition = null, tutorialRoadWarning = false;
  const mapPointers = new Map();
  let mapGesture = null,
    suppressMapClick = false;
  let paintTool = null,
    starterPlotUnrevealed = false,
    cursorPoint = null;
    starterPlotUnrevealed = false;
  function landSelection() {
    return mapGesture?.kind === 'land' ? mapGesture.plots : [];
  }
  function selectionPrice() {
    return landSelection().length * MapData.plotCost;
  }
  function plotAt(clientX, clientY) {
    const surface = hit(clientX, clientY);
    if (surface !== null) return surface;
    const box = canvas.getBoundingClientRect(),
      x = (clientX - box.left - view.x) / view.scale,
      y = (clientY - box.top - view.y) / view.scale;
    const r = Math.floor(y / TH - x / TW + .5),
      c = Math.floor(y / TH + x / TW + .5);
    return Math.max(0, Math.min(N - 1, r)) * N + Math.max(0, Math.min(N - 1, c));
  }
  function updateLandSelection(index) {
    const g = mapGesture;
    if (g?.kind !== 'land' || index === null) return;
    g.end = index;
    const r1 = Math.min(Math.floor(g.start / N), Math.floor(index / N)),
      r2 = Math.max(Math.floor(g.start / N), Math.floor(index / N)),
      c1 = Math.min(g.start % N, index % N),
      c2 = Math.max(g.start % N, index % N);
    g.plots = [];
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
      const i = r * N + c;
      if (!state.cells[i].owned) g.plots.push(i);
    }
    hover = null;
    requestMapDraw();
  }
  function buyPlots(...args) {
    return construction.buyPlots(...args);
  }
  function cancelLandSelection() {
    if (mapGesture?.kind !== 'land') return;
    mapGesture = null;
    mapPointers.clear();
    suppressMapClick = true;
    canvas.style.cursor = 'grab';
    draw();
  }
  const TYPES = {
    residential: {
      name: 'Residential',
      cost: 40,
      color: '#e9aa62',
      dark: '#b77942',
      roof: '#8b6763',
      icon: 'M4 14 12 7l8 7v7H4z M9 21v-6h6v6',
      description: 'Residential buildings for your city.'
    },
    commercial: {
      name: 'Commercial',
      cost: 40,
      color: '#699dd7',
      dark: '#48739a',
      roof: '#356d89',
      icon: 'M4 10h16v11H4z M3 10l2-5h14l2 5 M8 14v7m8-7v7',
      description: 'Commercial buildings for your city.'
    },
    industrial: {
      name: 'Industrial',
      cost: 40,
      color: '#bd96c5',
      dark: '#866997',
      roof: '#64677d',
      icon: 'M3 21V11l6 3v-3l6 3V5h4v16z',
      description: 'Industrial buildings for your city.'
    }
  };
  const terrainNames = {
    grass: 'Grass',
    forest: 'Forest',
    water: 'Water',
    road: 'Road',
    blank: 'Blank'
  };
  let terrainEdit = null,
    upgradePreview = null;
  let state,
    mode = 'residential',
    selected = null,
    hover = null,
    studying = false,
    progress = 0,
    keyboardIndex = 27,
    undoPlans = [],
    studyGeneration = 0;
  const canvas = $('map'),
    ctx = canvas.getContext('2d');
  let tutorialAction = null;
  let roadHintIndex = null, roadHintKind = null, queuedRoadHintIndex = null, roadHintTimer = null, roadHintReady = false, roadHintNeedsSpace = false, roadHintCameraOffset = 0;
  const construction = StudyCityControllers.cityConstruction({
    N,
    Rules,
    MapData,
    TYPES,
    terrainNames,
    getState: () => state,
    getSelection: () => ({
      selected,
      mode
    }),
    isStudying: () => studying,
    startingBlank,
    randomVariant,
    render: (...args) => render(...args),
    toast: (...args) => toast(...args),
    snapshot,
    onSelectionChanged(selection) {
      if ('selected' in selection) selected = selection.selected;
      if ('hover' in selection) hover = selection.hover;
      if ('keyboardIndex' in selection) keyboardIndex = selection.keyboardIndex;
    },
    onTerrainChanged() {
      terrainEdit = null;
    },
    onBuildingPlanned: showRoadHint,
    onUpgradePlanned() {
      upgradePreview = null;
    }
  });
  const roadRenderer = StudyCityControllers.cityRoadRenderer({
    N,
    Rules,
    ctx,
    getState: () => state,
    poly: (...args) => poly(...args)
  });
  const pierRenderer = StudyCityControllers.cityPierRenderer({
    N,
    Rules,
    ctx,
    getState: () => state,
    buildingAsset,
    assetBox,
    poly: (...args) => poly(...args)
  });
  function neighbours(...args) {
    return construction.neighbours(...args);
  }
  function setup() {
    tutorialAction = null;
    tutorialFocus = null;
    tutorialCameraTransition = null;
    tutorialRoadWarning = false;
    upgradePreview = null;
    cursorPoint = null;
    paintTool = null;
    $('cursorHeading').hidden = true;
    $('cursorCost').hidden = true;
    cameraView = null;
    cameraSize = null;
    centreRequested = false;
    mapPointers.clear();
    mapGesture = null;
    suppressMapClick = false;
    terrainEdit = null;
    studyGeneration++;
    cancelQueuedRoadHint();
    state = MapData.fresh();
    roadHintIndex = null;
    roadHintKind = null;
    queuedRoadHintIndex = null;
    roadHintNeedsSpace = false;
    roadHintCameraOffset = 0;
    state.bricks = embedded ? MapData.plotCost : 180;
    mode = 'residential';
    selected = null;
    keyboardIndex = START;
    hover = null;
    studying = false;
    progress = 0;
    undoPlans = [];
    $('toast').textContent = '';
    $('studyTrack').hidden = true;
    $('studyFill').style.width = '0%';
    $('infiniteBricks').checked = false;
    render();
  }
  function startingBlank() {
    return false;
  }
  function choosingTerrain() {
    return false;
  }
  function roadAccess(...args) {
    return construction.roadAccess(...args);
  }
  function hasBlockedPlans(...args) {
    return construction.hasBlockedPlans(...args);
  }
  function buildingOwner(...args) {
    return construction.buildingOwner(...args);
  }
  function buildingAsset(cell, b) {
    const a = ASSETS[assetKey(cell, b)];
    return b.level === 2 && b.plots?.length === 2 && Math.abs(b.plots[0] - b.plots[1]) === N && a.vertical ? a.vertical : a;
  }
  function assetKey(cell, b) {
    return `${cell.terrain}-${b.type}-${b.level}-v${b.variant ?? 0}`;
  }
  function randomVariant(cell, type) {
    const counts = [0, 0, 0, 0];
    for (const c of state.cells) {
      const b = c.pending || c.building;
      if (c.terrain === cell.terrain && b?.type === type && Number.isInteger(b.variant)) counts[b.variant]++;
    }
    const minimum = Math.min(...counts),
      choices = [0, 1, 2, 3].filter(v => counts[v] === minimum);
    return choices[Math.floor(Math.random() * choices.length)];
  }
  function migrateBuildingVariants(cells) {
    const groups = new Map(),
      counts = (terrain, type) => {
        const key = terrain + '-' + type;
        if (!groups.has(key)) groups.set(key, [0, 0, 0, 0]);
        return groups.get(key);
      };
    for (const c of cells) {
      const b = c.pending || c.building;
      if (b && Number.isInteger(b.variant)) counts(c.terrain, b.type)[b.variant]++;
    }
    function assign(index, cell, depth = 0) {
      if (depth > 8) return;
      const b = cell.building,
        p = cell.pending,
        main = p || b;
      if (!main) return;
      let variant = p?.upgrade ? b?.variant ?? p.variant : main.variant;
      if (variant === undefined) {
        const tally = counts(cell.terrain, main.type),
          minimum = Math.min(...tally),
          choices = [0, 1, 2, 3].filter(v => tally[v] === minimum);
        const hash = Math.imul(index + 1, 2654435761) >>> 0;
        variant = choices[hash % choices.length];
        tally[variant]++;
      }
      if (b && b.variant === undefined) b.variant = variant;
      if (p && p.variant === undefined) p.variant = p.upgrade && b ? b.variant : variant;
      for (const o of p?.replacement?.originals || []) assign(o.index, {
        terrain: cell.terrain,
        ...o
      }, depth + 1);
      if (p?.merge?.building) assign(p.merge.index, {
        terrain: cell.terrain,
        building: p.merge.building
      }, depth + 1);
    }
    cells.forEach((c, i) => assign(i, c));
  }
  function assetBox(i, b) {
    const c = state.cells[i],
      a = buildingAsset(c, b),
      ids = Rules.cellsFor(i, b),
      r = Math.min(...ids.map(j => Math.floor(j / N))),
      col = Math.min(...ids.map(j => j % N)),
      p = position({
        r,
        c: col
      });
    const size = b.plots ? 1 : b.level > 1 ? 88 / (44 * (a.cols + a.rows)) : 1;
    const flip = !a.facing && b.level === 2 && ids.length === 2 && Math.abs(ids[0] - ids[1]) === N;
    return {
      x: p.x - (flip ? a.width - a.anchor.x : a.anchor.x) * size,
      y: p.y - 22 - a.anchor.y * size,
      width: a.width * size,
      height: a.height * size,
      flip,
      key: b === c.pending ? a.constructionKey : a.key || assetKey(c, b),
      depth: Math.max(...ids.map(j => Math.floor(j / N) + j % N))
    };
  }
  function roadWarningPosition(index) {
    const rect = assetBox(index, state.cells[index].pending), img = artwork[rect.key], mask = img?.hitMask;
    if (mask && img.visibleTop === undefined) {
      let firstRow = 0;
      for (let pixel = 0; pixel < mask.width * mask.height; pixel++) {
        if (mask.data[pixel * 4 + 3] > 16) { firstRow = Math.floor(pixel / mask.width); break; }
      }
      img.visibleTop = firstRow / mask.height;
    }
    const roof = rect.y + rect.height * (img?.visibleTop ?? 0);
    return {x: rect.x + rect.width / 2, y: roof - 13 - 6 / view.scale};
  }
  function plotFocusBounds(index) {
    const cell = state.cells[index], p = position(cell), building = cell.pending || cell.building;
    const bounds = {left: p.x - 50, top: p.y - 28, right: p.x + 50, bottom: p.y + 44};
    if (!building) return bounds;
    const rect = assetBox(index, building), img = artwork[rect.key], mask = img?.hitMask;
    if (mask && !img.visibleBounds) {
      let left = mask.width, top = mask.height, right = 0, bottom = 0;
      for (let y = 0; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
        if (mask.data[(y * mask.width + x) * 4 + 3] <= 16) continue;
        left = Math.min(left, x); top = Math.min(top, y);
        right = Math.max(right, x + 1); bottom = Math.max(bottom, y + 1);
      }
      if (right > left) img.visibleBounds = {left: left / mask.width, top: top / mask.height, right: right / mask.width, bottom: bottom / mask.height};
    }
    // Frame the visible artwork, excluding transparent space in the SVG canvas.
    const visible = img?.visibleBounds || {left: 0, top: 0, right: 1, bottom: 1};
    bounds.left = Math.min(bounds.left, rect.x + rect.width * (rect.flip ? 1 - visible.right : visible.left) - 6);
    bounds.right = Math.max(bounds.right, rect.x + rect.width * (rect.flip ? 1 - visible.left : visible.right) + 6);
    bounds.top = Math.min(bounds.top, rect.y + rect.height * visible.top - 6);
    bounds.bottom = Math.max(bounds.bottom, rect.y + rect.height * visible.bottom + 6);
    return bounds;
  }
  function chooseTerrain(...args) {
    return construction.chooseTerrain(...args);
  }
  function available(...args) {
    return construction.available(...args);
  }
  function canAfford(...args) {
    return construction.canAfford(...args);
  }
  function changeBricks(...args) {
    return construction.changeBricks(...args);
  }
  function buildingCost(...args) {
    return construction.buildingCost(...args);
  }
  function currencyText(text) {
    return String(text).replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    })[c]).replace(/\bbricks\b/g, '<img class="inline-cost-bricks" src="assets/bricks.svg?v=original-brick-1" alt="" aria-hidden="true">bricks');
  }
  function icon(type) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="${TYPES[type].icon}"/></svg>`;
  }
  function brickDelta(n) {
    return `<span class="brick-delta" aria-label="${n < 0 ? 'Spend' : n > 0 ? 'Receive' : 'Net cost'} ${Math.abs(n)} bricks"><span aria-hidden="true">${n < 0 ? '−' : n > 0 ? '+' : ''}${Math.abs(n)}</span><img src="assets/bricks.svg?v=original-brick-1" alt="" aria-hidden="true"></span>`;
  }
  function toolIcon(type) {
    return type === 'land' ? 'assets/tile.svg?v=duotone-c-1' : type in TYPES ? `assets/tool-${type}.svg?v=duotone-c-1` : `assets/${type}.svg?v=duotone-c-1`;
  }
  function renderBuildTools() {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const tools = $('buildTools');
    tools.hidden = studying;
    tools.innerHTML = [...Object.keys(TYPES), 'road', 'demolish'].map(type => {
      const name = type in TYPES ? TYPES[type].name : type === 'road' ? 'Road' : 'Demolish';
      return `<button type="button" data-tool="${type}" aria-label="${name}" aria-pressed="${paintTool === type}" ${cameraLocked() && type === 'demolish' ? 'disabled' : ''}><img src="${toolIcon(type)}" alt="" aria-hidden="true"><span class="build-tool-label">${name}</span></button>`;
    }).join('');
  }
  function stopPainting() {
    paintTool = null;
    $('cursorHeading').hidden = true;
    $('cursorCost').hidden = true;
    cancelPaintSelection();
    cancelLandSelection();
    canvas.style.cursor = 'grab';
    renderBuildTools();
  }
  function clearSelection() {
    if (!paintTool && selected === null && !mapGesture && terrainEdit === null) return;
    cancelUpgrade();
    stopPainting();
    cancelLandSelection();
    mapPointers.clear();
    mapGesture = null;
    suppressMapClick = false;
    selected = null;
    hover = null;
    terrainEdit = null;
    cursorPoint = null;
    render();
  }
  function choosePaintTool(type, point = cursorPoint) {
    cancelUpgrade();
    if (!(type in TYPES) && !['land', 'road', 'demolish'].includes(type)) throw Error('Choose a construction tool');
    if (studying) throw Error('Wait for construction to finish');
    cancelPaintSelection();
    cancelLandSelection();
    if (cameraLocked() && ['land', 'demolish'].includes(type)) throw Error(type === 'land' ? 'Finish the tutorial before buying more land' : 'Finish the tutorial before demolishing');
    paintTool = type;
    if (type in TYPES) mode = type;
    selected = null;
    hover = null;
    details();
    updateBrushCursor(point);
    canvas.style.cursor = 'default';
    if (!cameraLocked()) canvas.focus?.({
      preventScroll: true
    });
    renderBuildTools();
    draw();
  }
  function occupiedPlots(...args) {
    return construction.occupiedPlots(...args);
  }
  function paintEligible(...args) {
    return construction.paintEligible(...args);
  }
  function paintSelection() {
    return mapGesture?.kind === 'paint' ? mapGesture.plots : [];
  }
  function demolitionSelection(...args) {
    return construction.demolitionSelection(...args);
  }
  function demolishPlots(...args) {
    return construction.demolishPlots(...args);
  }
  function upgradeOptions(...args) {
    return construction.upgradeOptions(...args);
  }
  function paintPrice() {
    return mapGesture?.tool === 'demolish' ? -(mapGesture.demolition?.refund || 0) : paintSelection().reduce((sum, i) => sum + construction.placementCost(i, mapGesture.tool), 0);
  }
  function updatePaintSelection(index) {
    const g = mapGesture;
    if (g?.kind !== 'paint' || index === null) return;
    if (g.lastIndex === index) return;
    g.lastIndex = index;
    g.occupied ??= occupiedPlots();
    const sr = Math.floor(g.start / N),
      sc = g.start % N,
      er = Math.floor(index / N),
      ec = index % N;
    g.end = index;
    const candidates = [];
    if (g.tool === 'road') {
      if (!g.axis && (er !== sr || ec !== sc)) g.axis = Math.abs(er - sr) > Math.abs(ec - sc) ? 'row' : 'column';
      if (g.axis === 'row') {
        for (let r = Math.min(sr, er); r <= Math.max(sr, er); r++) candidates.push(r * N + sc);
      } else {
        for (let c = Math.min(sc, ec); c <= Math.max(sc, ec); c++) candidates.push(sr * N + c);
      }
    } else for (let r = Math.min(sr, er); r <= Math.max(sr, er); r++) for (let c = Math.min(sc, ec); c <= Math.max(sc, ec); c++) candidates.push(r * N + c);
    if (g.tool === 'demolish') {
      g.demolition = demolitionSelection(candidates);
      g.plots = g.demolition.plots;
      g.skipped = 0;
      hover = null;
      requestMapDraw();
      return;
    }
    g.plots = construction.paintCandidates(candidates, g.tool, g.occupied);
    g.skipped = candidates.length - g.plots.length;
    hover = null;
    requestMapDraw();
  }
  function paintPlots(type, indices) {
    if (tutorialAction) {
      const {step, index} = tutorialAction;
      if (![11,12].includes(step) || type !== (step === 11 ? 'residential' : 'road')) throw Error('Use the highlighted city action first.');
      indices = indices.filter(i => i === index);
    }
    return construction.paintPlots(type, indices);
  }
  function cancelPaintSelection() {
    if (mapGesture?.kind !== 'paint') return;
    mapGesture = null;
    mapPointers.clear();
    suppressMapClick = true;
    draw();
  }
  function toast(msg) {
    // Keep action feedback available to assistive technology without pop-up UI.
    $('toast').textContent = msg;
  }
  function cancelQueuedRoadHint() {
    if (roadHintTimer !== null) clearTimeout(roadHintTimer);
    roadHintTimer = null;
    roadHintReady = false;
    queuedRoadHintIndex = null;
  }
  function scheduleRoadHint(index) {
    if (state.roadHintSeen) return;
    if ((roadHintTimer !== null || roadHintReady) && state.cells[queuedRoadHintIndex]?.pending && !roadAccess(queuedRoadHintIndex)) return;
    cancelQueuedRoadHint();
    queuedRoadHintIndex = index;
    const hintedState = state;
    roadHintTimer = setTimeout(() => {
      if (state !== hintedState) return;
      roadHintTimer = null;
      roadHintReady = true;
      render();
    }, 5000);
  }
  function activateRoadHint(index) {
    state.roadHintSeen = true;
    roadHintIndex = index;
    roadHintKind = 'road';
    roadHintNeedsSpace = true;
    $('constructionHintCopy').textContent = 'Place a road beside it so your build can finish when you complete your study session.';
  }
  function showBlockedRoadHint() {
    if (cameraLocked() || tutorialAction || studying) return false;
    const index = state.cells.findIndex((cell, i) => cell.pending && !roadAccess(i));
    if (index < 0) return false;
    // An attempted Continue needs an immediate explanation, even when the
    // one-time placement reminder was already shown or dismissed.
    cancelQueuedRoadHint();
    activateRoadHint(index);
    render();
    return true;
  }
  function showRoadHint(indices) {
    if (cameraLocked() || tutorialAction) return;
    const plan = indices.find(i => state.cells[i]?.pending);
    if (plan === undefined) return;
    const blocked = indices.find(i => state.cells[i]?.pending && !roadAccess(i));
    if (!state.planHintSeen) {
      state.planHintSeen = true;
      roadHintIndex = plan;
      roadHintKind = 'planned';
      roadHintNeedsSpace = true;
      queuedRoadHintIndex = blocked ?? null;
      $('constructionHintCopy').textContent = 'This building is not built yet. Finish a study session to build it.';
    } else if (roadHintKind === 'planned' && roadHintIndex !== null) {
      if (queuedRoadHintIndex === null && blocked !== undefined) queuedRoadHintIndex = blocked;
    } else if (!state.roadHintSeen && blocked !== undefined) scheduleRoadHint(blocked);
  }
  function dismissRoadHint() {
    const next = roadHintKind === 'planned' ? queuedRoadHintIndex : null;
    roadHintIndex = null;
    roadHintKind = null;
    cancelQueuedRoadHint();
    roadHintNeedsSpace = false;
    roadHintCameraOffset = 0;
    $('roadHint').hidden = true;
    if (!state.roadHintSeen && next !== null && state.cells[next]?.pending && !roadAccess(next)) {
      scheduleRoadHint(next);
    }
  }
  function handleCityHintClick(e) {
    if (roadHintIndex === null || e.button !== undefined && e.button !== 0) return;
    if (e.target?.closest?.('#roadHint,[data-camera],.city-controls-help')) return;
    // A drag's synthetic click is navigation, not a click outside.
    if (e.target === canvas && (suppressMapClick || mapPointers.size)) return;
    dismissRoadHint();
  }
  function positionRoadHint() {
    const hint = $('roadHint');
    if (roadHintIndex === null && roadHintReady && !cameraLocked() && !studying) {
      const index = queuedRoadHintIndex;
      cancelQueuedRoadHint();
      if (!state.roadHintSeen && index !== null && state.cells[index]?.pending && !roadAccess(index)) activateRoadHint(index);
    }
    if (roadHintIndex === null) { hint.hidden = true; return; }
    if (!state.cells[roadHintIndex]?.pending || roadHintKind === 'road' && roadAccess(roadHintIndex)) { dismissRoadHint(); return; }
    if (cameraLocked() || studying || roadHintCameraOffset) { hint.hidden = true; return; }
    const box = canvas.getBoundingClientRect(), surface = $('mapSurface').getBoundingClientRect?.() || box;
    const point = roadWarningPosition(roadHintIndex);
    if (roadHintKind === 'planned') point.y += 13 + 6 / view.scale;
    const x = box.left - surface.left + view.x + point.x * view.scale;
    const y = box.top - surface.top + view.y + point.y * view.scale;
    hint.hidden = false;
    const width = Math.min(250, box.width - 24);
    hint.style.width = width + 'px';
    hint.style.maxHeight = Math.max(80, box.height - 100) + 'px';
    const height = Math.min(hint.offsetHeight || 106, Math.max(80, box.height - 100));
    const left = Math.max(12, Math.min(box.width - width - 12, x - width / 2));
    const gap = roadHintKind === 'road' ? 13 * view.scale + 12 : 12;
    const top = y - height - gap;
    if (roadHintNeedsSpace && top < 12 && cameraView) {
      roadHintNeedsSpace = false;
      roadHintCameraOffset = 13 - top;
      const hintedState = state, index = roadHintIndex;
      const makeRoom = () => {
        if (state !== hintedState || roadHintIndex !== index || !roadHintCameraOffset || !cameraView) return;
        cameraView.y += roadHintCameraOffset;
        roadHintCameraOffset = 0;
        draw();
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(makeRoom);
      else if (typeof setTimeout === 'function') setTimeout(makeRoom, 0);
      else roadHintCameraOffset = 0;
      hint.hidden = true;
      return;
    }
    roadHintNeedsSpace = false;
    // Pin the hint inside the city when its building is panned off-screen.
    const visibleTop = Math.max(12, Math.min(box.height - height - 12, top));
    hint.style.left = left + 'px'; hint.style.top = visibleTop + 'px';
    hint.style.setProperty?.('--road-hint-pointer', Math.max(18, Math.min(width - 18, x - left)) + 'px');

  }
  function details() {
    upgradePreview = null;
    $('upgradeStatus').textContent = '';
    const el = $('details');
    el.hidden = selected === null;
    if (el.hidden) {
      el.innerHTML = '';
      return;
    }
    const i = selected,
      cell = state.cells[i],
      disabled = studying ? 'disabled' : '';
    if (cell.owned && (!cell.building || cell.pending)) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.classList.toggle('is-demolition', !!cell.building && !cell.pending);
    el.classList.toggle('is-land', !cell.owned);
    const close = `<button class="close" data-close aria-label="Close project"><svg data-icon-variant="duotone" data-icon-id="close" aria-hidden="true"  xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="m7.2 5.1 4.8 4.8 4.8-4.8 2.1 2.1-4.8 4.8 4.8 4.8-2.1 2.1-4.8-4.8-4.8 4.8-2.1-2.1 4.8-4.8-4.8-4.8Z" fill="#202124"/></svg></button>`;
    let html = '';
    if (!cell.owned) {
      html = `${close}<p class="small-help">Buy this plot to reveal its terrain.</p><button class="primary" data-action="buy" ${studying || !available(i) || !canAfford(MapData.plotCost) ? 'disabled' : ''}>Buy plot ${brickDelta(-MapData.plotCost)}</button>${!available(i) ? '<p class="small-help">Expand from a plot you already own.</p>' : ''}`;
    } else if (cell.building) {
      // Building upgrades are previewed on hover and queued on the building.
      // Demolition remains available through the existing construction tool.
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.innerHTML = html;
    el.querySelectorAll('[data-action]').forEach(b => b.addEventListener('click', () => {
      try {
        act(b.dataset.action, i, b.dataset.upgradePlots ? b.dataset.upgradePlots.split(',').map(Number) : b.dataset.building || mode);
        if (['cancel', 'demolish'].includes(b.dataset.action)) el.querySelector('[data-building]')?.focus({
          preventScroll: true
        });
      } catch (e) {
        toast(e.message);
      }
    }));
    el.querySelector('[data-close]')?.addEventListener('click', () => {
      selected = null;
      hover = null;
      render();
    });
    el.querySelector('details')?.addEventListener('toggle', draw);
  }
  function render() {
    if (studying) stopPainting();
    if ($('finishBuilds')) $('finishBuilds').disabled = studying || !state.cells.some((c, i) => c.pending && roadAccess(i));
    canvas.setAttribute('aria-label', 'Your city. Choose a tool, then click a plot. Unowned land is bought with the placement. Drag for several plots. Hover a completed building to preview its upgrade; click it or press Enter to queue construction. Click empty space to clear selection. Right-drag or middle-drag moves the map; scroll to zoom.');
    $('bricks').textContent = state.infiniteBricks ? '∞' : state.bricks;
    $('bricks').setAttribute?.('aria-label', (state.infiniteBricks ? 'Unlimited' : state.bricks) + ' bricks');
    $('terrainPicker').hidden = true;
    details();
    renderBuildTools();
    draw();
    if (embedded && state) parent.postMessage({
      type: 'study-city-change',
      snapshot: snapshot()
    }, location.origin);
    if (state && typeof dispatchEvent === 'function' && typeof CustomEvent === 'function') dispatchEvent(new CustomEvent('study-city-local-change', { detail: snapshot() }));
  }
  function setMode(type) {
    if (studying || startingBlank()) return;
    if (type === 'land') {
      cancelUpgrade();
      stopPainting();
      mode = type;
      render();
      return;
    }
    choosePaintTool(type);
  }
  function act(...args) {
    return construction.act(...args);
  }
  function snapshot() {
    return {
      bricks: state.bricks,
      infiniteBricks: state.infiniteBricks,
      studyBlocks: state.blocks,
      selectedPlot: selected,
      selectedTool: paintTool,
      plots: state.cells.map((c, i) => ({
        index: i,
        row: c.r + 1,
        column: c.c + 1,
        terrain: c.terrain,
        owned: c.owned,
        building: c.building,
        planned: c.pending
      }))
    };
  }
  async function study() {
    cancelUpgrade();
    if (startingBlank()) throw Error('Choose your starting terrain first');
    if (studying) throw Error('Construction is already running');
    const generation = studyGeneration;
    studying = true;
    progress = 0;
    $('studyTrack').hidden = false;
    $('studyFill').style.width = '0%';
    render();
    await new Promise(resolve => {
      const start = performance.now();
      function tick(now) {
        if (generation !== studyGeneration) {
          resolve();
          return;
        }
        progress = Math.min(1, (now - start) / 3000);
        $('studyFill').style.width = `${progress * 100}%`;
        draw();
        if (progress < 1) requestAnimationFrame(tick);else resolve();
      }
      requestAnimationFrame(tick);
    });
    if (generation !== studyGeneration) return snapshot();
    construction.completePlans();
    changeBricks(75);
    studying = false;
    progress = 0;
    render();
    $('studyTrack').hidden = true;
    return snapshot();
  }
  function poly(points, fill, stroke, width = 1) {
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p));
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  function roadSurface(...args) {
    return roadRenderer.roadSurface(...args);
  }
  function roadMarkings(...args) {
    return roadRenderer.roadMarkings(...args);
  }
  function roadCornerMarkings(...args) {
    return roadRenderer.roadCornerMarkings(...args);
  }
  function drawRoadSidewalks(...args) {
    return roadRenderer.drawRoadSidewalks(...args);
  }
  // Water artwork already places its waterline 13px beneath the pier deck.
  // Lower the ground surface by that same amount; decks and roads keep their frontage height.
  function surfaceDrop(t) {
    return t?.owned && t.terrain === 'water' ? WATER_DROP : 0;
  }
  function position(t) {
    return {
      x: (t.c - t.r) * 44,
      y: (t.c + t.r) * 22 + surfaceDrop(t)
    };
  }
  function project(r, c) {
    const tile = Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < N && c >= 0 && c < N ? state?.cells[r * N + c] : null,
      p = position(tile || {
        r,
        c
      });
    return {
      x: view.x + p.x * view.scale,
      y: view.y + p.y * view.scale
    };
  }
  function paintSprite(name, w, h, crop) {
    const img = artwork[name];
    if (!img?.complete || !img.naturalWidth) return null;
    if (typeof document.createElement !== 'function') return img;
    // Cache at the maximum camera zoom, keeping SVG detail without repainting it per scroll event.
    const resolution = 2.5 * Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const key = `${name}:${w}:${h}:${resolution}`,
      cached = spriteCache.get(key);
    if (cached?.source === img) return cached.canvas;
    const paint = document.createElement('canvas');
    paint.width = Math.ceil(w * resolution);
    paint.height = Math.ceil(h * resolution);
    const context = paint.getContext('2d');
    if (crop) context.drawImage(img, ...crop, 0, 0, paint.width, paint.height);else context.drawImage(img, 0, 0, paint.width, paint.height);
    spriteCache.set(key, {
      source: img,
      canvas: paint
    });
    return paint;
  }
  function sprite(name, x, y, w, h) {
    const paint = paintSprite(name, w, h);
    if (paint) ctx.drawImage(paint, x, y, w, h);
  }
  const terrainBounds = {
    grass: [186, 160, 1402, 573],
    water: [145, 121, 1485, 645],
    forest: [322, 323, 511, 684]
  };
  function terrainSprite(name, x, y, w, h) {
    const paint = paintSprite(`terrain-${name}`, w, h, terrainBounds[name]);
    if (!paint) return;
    if (paint === artwork[`terrain-${name}`]) ctx.drawImage(paint, ...terrainBounds[name], x, y, w, h);else ctx.drawImage(paint, x, y, w, h);
  }
  const buildingFades = new Map();
  let mapDrawFrame = null;
  function requestMapDraw() {
    if (mapDrawFrame !== null) return;
    if (typeof requestAnimationFrame === 'undefined') {
      draw();
      return;
    }
    const frame = {
      id: null
    };
    mapDrawFrame = frame;
    frame.id = requestAnimationFrame(() => {
      if (mapDrawFrame !== frame) return;
      mapDrawFrame = null;
      const movingTutorialCamera = !!tutorialCameraTransition;
      draw();
      if (movingTutorialCamera && embedded && typeof parent !== 'undefined') parent.postMessage({type: 'study-city-camera'}, location.origin);
    });
  }
  const reducedCityMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  function buildingOpacity(index, key, hidden, now) {
    let fade = buildingFades.get(index);
    if (!fade || fade.key !== key) {
      fade = {
        key,
        from: 1,
        value: 1,
        target: 1,
        start: now
      };
      buildingFades.set(index, fade);
    }
    const progress = Math.min(1, Math.max(0, (now - fade.start) / 220)),
      ease = progress * progress * (3 - 2 * progress);
    fade.value = fade.from + (fade.target - fade.from) * ease;
    const target = hidden ? 0 : 1;
    if (target !== fade.target) {
      fade.from = fade.value;
      fade.target = target;
      fade.start = now;
    }
    if (reducedCityMotion?.matches) fade.value = fade.from = target;
    return fade.value;
  }
  function animateBuildingFades() {
    if ([...buildingFades.values()].some(f => f.value !== f.target)) requestMapDraw();
  }
  function cameraLocked() {
    return document.documentElement.classList.contains('city-guide');
  }
  function tutorialCamera(fitted, w, h) {
    let target = fitted;
    const cell = state.cells[tutorialFocus], building = cell?.pending || cell?.building;
    if (building) {
      const {left, right, top, bottom} = plotFocusBounds(tutorialFocus);
      const toolsH = $('buildTools')?.offsetHeight || 56;
      const freeH = Math.max(120, h - toolsH - 16);
      const scale = Math.max(0.85, Math.min(3, (w - 48) / (right - left), (freeH - 20) / (bottom - top)));
      target = {scale, x: w / 2 - (left + right) / 2 * scale, y: freeH / 2 - (top + bottom) / 2 * scale};
    }
    if (!tutorialCameraTransition) return target;
    const t = reducedCityMotion?.matches ? 1 : Math.min(1, Math.max(0, (performance.now() - tutorialCameraTransition.start) / 420));
    const ease = t * t * (3 - 2 * t), from = tutorialCameraTransition.from;
    const current = Object.fromEntries(['x', 'y', 'scale'].map(key => [key, from[key] + (target[key] - from[key]) * ease]));
    if (t === 1) tutorialCameraTransition = null; else requestMapDraw();
    return current;
  }
  function clampCamera() {
    if (!cameraView || !cameraBounds || !cameraSize) return;
    const {
        minX,
        maxX,
        minY,
        maxY
      } = cameraBounds,
      {
        w,
        h
      } = cameraSize,
      s = cameraView.scale;
    cameraView.x = Math.max(32 - maxX * s, Math.min(w - 32 - minX * s, cameraView.x));
    cameraView.y = Math.max(32 - maxY * s, Math.min(h - 32 - minY * s, cameraView.y));
  }
  function zoomMap(factor, clientX, clientY) {
    if (cameraLocked() || ['land', 'paint'].includes(mapGesture?.kind) || !Number.isFinite(factor) || factor <= 0) return;
    if (!cameraView) draw();
    if (!cameraView) return;
    const box = canvas.getBoundingClientRect(),
      x = clientX === undefined ? box.width / 2 : clientX - box.left,
      y = clientY === undefined ? box.height / 2 : clientY - box.top;
    const worldX = (x - cameraView.x) / cameraView.scale,
      worldY = (y - cameraView.y) / cameraView.scale;
    const scale = Math.max(.35, Math.min(2.5, cameraView.scale * factor));
    cameraView = {
      scale,
      x: x - worldX * scale,
      y: y - worldY * scale
    };
    clampCamera();
    view = {
      ...cameraView
    };
    requestMapDraw();
  }
  function panMap(dx, dy) {
    if (cameraLocked() || ['land', 'paint'].includes(mapGesture?.kind) || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    if (!cameraView) draw();
    if (!cameraView) return;
    cameraView.x += dx;
    cameraView.y += dy;
    clampCamera();
    view = {
      ...cameraView
    };
    requestMapDraw();
  }
  function centreMap() {
    if (cameraLocked() || mapGesture?.kind === 'land') return;
    centreRequested = true;
    draw();
  }
  function pointerPair() {
    const [a, b] = [...mapPointers.values()];
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
    };
  }
  function focusedPlot() {
    return hover ?? (selected !== null ? keyboardIndex : null);
  }
  // Hash the plot coordinates once per lookup: scattered variants stay stable across saves and reloads.
  function forestVariant(index) {
    const t = state.cells[index];
    let h = Math.imul(t.r + 1, 374761393) ^ Math.imul(t.c + 1, 668265263);
    h = Math.imul(h ^ h >>> 13, 1274126177);
    return ((h ^ h >>> 16) >>> 0) % 4 + 1;
  }
  function forestBox(index) {
    const t = state.cells[index],
      p = position(t);
    return {
      x: p.x - 44,
      y: p.y - 78,
      width: 88,
      height: 100,
      depth: t.r + t.c,
      key: `forest-plot-${forestVariant(index)}`
    };
  }
  function forestHitMask(key) {
    const img = artwork[key];
    if (!img?.complete || !img.naturalWidth || !document.createElement) return null;
    if (!img.forestHitMask) {
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = 88;
      maskCanvas.height = 100;
      const maskContext = maskCanvas.getContext('2d');
      maskContext.drawImage(img, 0, 0, 88, 100);
      img.forestHitMask = maskContext.getImageData(0, 0, 88, 100);
    }
    return img.forestHitMask;
  }
  function obscuresPlot(index, rect) {
    const target = focusedPlot();
    if (target === null) return false;
    const cell = state.cells[index],
      ids = Rules.cellsFor(index, cell.pending || cell.building);
    if (ids.includes(target) || rect.depth < Math.floor(target / N) + target % N) return false;
    const p = position(state.cells[target]),
      mask = rect.key.startsWith('forest-plot-') ? forestHitMask(rect.key) : artwork[rect.key]?.hitMask;
    // Test the visible artwork against the plot, including mirrored buildings.
    // Transparent margins must not hide unrelated buildings or trees.
    if (!mask) return false;
    const left = Math.max(0, Math.floor((p.x - 44 - rect.x) / rect.width * mask.width));
    const right = Math.min(mask.width - 1, Math.ceil((p.x + 44 - rect.x) / rect.width * mask.width));
    const top = Math.max(0, Math.floor((p.y - 22 - rect.y) / rect.height * mask.height));
    const bottom = Math.min(mask.height - 1, Math.ceil((p.y + 22 - rect.y) / rect.height * mask.height));
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
      const worldX = rect.x + (x + .5) / mask.width * rect.width,
        worldY = rect.y + (y + .5) / mask.height * rect.height;
      const imageX = rect.flip ? mask.width - 1 - x : x;
      if (Math.abs(worldX - p.x) / 44 + Math.abs(worldY - p.y) / 22 <= 1 && mask.data[(y * mask.width + imageX) * 4 + 3] > 16) return true;
    }
    return false;
  }
  // Pier geometry is derived from current footprints, so upgrades, Undo and
  // demolition cannot leave stale connectors in a saved city.
  function buildPierLayout(...args) {
    return pierRenderer.buildPierLayout(...args);
  }
  function pierLayout(...args) {
    return pierRenderer.pierLayout(...args);
  }
  function drawPiers(...args) {
    return pierRenderer.drawPiers(...args);
  }
  function draw() {
    if (mapDrawFrame !== null) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(mapDrawFrame.id);
      mapDrawFrame = null;
    }
    if (!state) return;
    syncUpgradePreview();
    // Placement reveals the starter immediately, before the parent tutorial
    // changes steps. Otherwise its unowned preview masks the real plan.
    if (starterPlotUnrevealed && (state.cells[START].owned || state.cells[START].pending || state.cells[START].building)) starterPlotUnrevealed = false;
    const box = canvas.getBoundingClientRect(),
      w = box.width,
      h = box.height;
    if (!w) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const owned = state.cells.filter(t => t.owned),
      visible = state.cells.map((t, i) => ({
        t: starterPlotUnrevealed && i === START ? {...t, owned: false} : t,
        i
      })).filter(({
        t,
        i
      }) => starterPlotUnrevealed ? i === START : t.owned || available(i));
    const preview = $('landPreview'),
      painting = mapGesture?.kind === 'paint',
      price = painting ? paintPrice() : selectionPrice(),
      destroying = painting && mapGesture.tool === 'demolish',
      affordable = !(destroying && mapGesture.demolition?.blocked) && canAfford(price);
    preview.hidden = !painting && mapGesture?.kind !== 'land';
    preview.className = 'sr-only' + (affordable ? '' : ' over-budget');
    if (!preview.hidden) {
      const count = painting ? paintSelection().length : landSelection().length,
        road = painting && mapGesture.tool === 'road';
      const text = destroying ? `${mapGesture.demolition.owners.length + mapGesture.demolition.roads.length} ${mapGesture.demolition.owners.length + mapGesture.demolition.roads.length === 1 ? 'item' : 'items'} · +${-price} bricks · ${mapGesture.demolition.blocked ? 'Keep a road beside remaining buildings' : count ? 'Release to demolish' : 'Choose a building, plan or road'}` : painting ? `${count} ${road ? 'road plots' : 'plans'} · ${price} bricks · ${!count ? 'Choose owned, empty plots' : affordable ? road ? 'Release to add road' : 'Release to plan' : 'Not enough bricks'}${mapGesture.skipped ? ' · ' + mapGesture.skipped + ' skipped' : ''}` : `${count} ${count === 1 ? 'plot' : 'plots'} · ${price} bricks · ${affordable ? 'Release to buy' : 'Not enough bricks'}`;
      if (preview.textContent !== text) preview.innerHTML = currencyText(text);
    }
    const demolitionTargets = new Set(destroying ? mapGesture.demolition.owners : upgradePreview ? upgradePreview.demolition.owners : []);
    const bounds = visible.map(({
      t
    }) => {
      const p = position(t);
      return {
        x: p.x - 45,
        y: p.y - (t.owned && t.terrain === 'forest' ? 78 : 24),
        width: 90,
        height: t.owned && t.terrain === 'forest' ? 118 : 64
      };
    });
    for (const {
      t,
      i
    } of visible) if (t.pending || t.building) {
      const b = assetBox(i, t.pending || t.building);
      if (t.pending && !roadAccess(i)) {
        b.y -= 30;
        b.height += 30;
      }
      bounds.push(b);
    }
    const minX = Math.min(...bounds.map(b => b.x)),
      maxX = Math.max(...bounds.map(b => b.x + b.width)),
      minY = Math.min(...bounds.map(b => b.y)),
      maxY = Math.max(...bounds.map(b => b.y + b.height));
    const fitBounds = bounds.filter((b, i) => i >= visible.length || starterPlotUnrevealed || visible[i].t.owned || available(visible[i].i));
    const fitMinX = Math.min(...fitBounds.map(b => b.x)),
      fitMaxX = Math.max(...fitBounds.map(b => b.x + b.width)),
      fitMinY = Math.min(...fitBounds.map(b => b.y)),
      fitMaxY = Math.max(...fitBounds.map(b => b.y + b.height));
    const tutorial = document.documentElement.classList.contains('city-guide'),
      anchor = tutorial ? position(state.cells[START]) : {
        x: (fitMinX + fitMaxX) / 2,
        y: (fitMinY + fitMaxY) / 2
      };
    const toolsH = tutorial ? ($('buildTools')?.offsetHeight || 56) : 0;
    const freeH = tutorial ? Math.max(120, h - toolsH - 16) : h;
    const scale = tutorial
      ? Math.max(.65, Math.min(1, (w - 24) / Math.max(1, fitMaxX - fitMinX), (freeH - 16) / Math.max(1, fitMaxY - fitMinY)))
      : Math.max(.35, Math.min(1, (w - 24) / (fitMaxX - fitMinX), (h - 32) / (fitMaxY - fitMinY)));
    const fitted = {
      scale,
      x: w / 2 - anchor.x * scale,
      y: (tutorial ? freeH * .48 : h / 2) - anchor.y * scale
    };
    if (tutorial) view = tutorialCamera(fitted, w, h);else {
      if (!cameraView || centreRequested) {
        cameraView = fitted;
        centreRequested = false;
      } else if (cameraSize && (cameraSize.w !== w || cameraSize.h !== h)) {
        cameraView.x += (w - cameraSize.w) / 2;
        cameraView.y += (h - cameraSize.h) / 2;
      }
      cameraSize = {
        w,
        h
      };
      cameraBounds = {
        minX,
        maxX,
        minY,
        maxY
      };
      clampCamera();
      view = {
        ...cameraView
      };
    }
    hitAreas = [];
    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(view.scale, view.scale);
    // Paint each plot's faces and surface in depth order so a nearer bank covers
    // lowered water behind it. Every surface uses the same exact grid diamond.
    const sorted = visible.sort((a, b) => a.t.r + a.t.c - (b.t.r + b.t.c));
    for (const {
      t,
      i
    } of sorted) {
      const p = position(t),
        D = [[p.x, p.y - 22], [p.x + 44, p.y], [p.x, p.y + 22], [p.x - 44, p.y]];
      if (t.owned) {
        const water = t.terrain === 'water',
          prefix = water ? 'water-' : '',
          height = water ? 25 : 38;
        for (const [side, next] of [['left', t.r < N - 1 ? state.cells[(t.r + 1) * N + t.c] : null], ['right', t.c < N - 1 ? state.cells[t.r * N + t.c + 1] : null]]) {
          if (!next?.owned) {
            sprite(`${prefix}depth-${side}`, p.x + (side === 'left' ? -44 : 0), p.y, 44, height);
            continue;
          }
          if (!water && next.terrain === 'water') {
            const a = side === 'left' ? [p.x - 44, p.y] : [p.x, p.y + 22],
              b = side === 'left' ? [p.x, p.y + 22] : [p.x + 44, p.y];
            poly([a, b, [b[0], b[1] + WATER_DROP], [a[0], a[1] + WATER_DROP]], side === 'left' ? '#CBD2BF' : '#B4BFA9');
          }
        }
      }
      if (t.owned) {
        poly(D, '#EBEEE3');
        if (t.terrain !== 'blank') {
          ctx.save();
          poly(D);
          ctx.clip();
          if (t.terrain === 'road') {
            roadSurface(i, p, D);
          } else poly(D, t.terrain === 'water' ? '#A8CFDD' : '#B7CCA5');
          ctx.restore();
        }
      } else sprite('land', p.x - 45.1176, p.y - 22.5588, 90.2352, 45.1176);
      if (i === selected && t.terrain !== 'blank') poly(D, null, '#507f6299', 1.4);else if (i === hover) poly(D, '#507f6220', '#507f62', 1.6);
      if (t.terrain === 'blank') {
        ctx.fillStyle = '#507f62';
        // Canonical C plus, centered in the existing12px purchase target.
        ctx.fillRect(p.x - 1.2, p.y - 6, 2.4, 12);
        ctx.fillRect(p.x - 6, p.y - 1.2, 12, 2.4);
      }
      hitAreas.push({
        i,
        x: p.x,
        y: p.y
      });
    }
    const roads = sorted.filter(({
        t
      }) => t.owned && t.terrain === 'road'),
      wideRoads = Rules.wideRoads(state.cells);
    // Fill adjoining road plots as one path, removing antialiased tile seams.
    ctx.beginPath();
    for (const {
      t
    } of roads) {
      const p = position(t);
      ctx.moveTo(p.x, p.y - 22);
      ctx.lineTo(p.x + 44, p.y);
      ctx.lineTo(p.x, p.y + 22);
      ctx.lineTo(p.x - 44, p.y);
      ctx.closePath();
    }
    ctx.fillStyle = roadRenderer.palette.surface;
    ctx.fill();
    for (const {
      t,
      i
    } of roads) {
      const p = position(t);
      roadSurface(i, p, [[p.x, p.y - 22], [p.x + 44, p.y], [p.x, p.y + 22], [p.x - 44, p.y]]);
    }
    drawRoadSidewalks();
    for (const {
      t,
      i
    } of roads) {
      const p = position(t);
      roadMarkings(i, p, wideRoads.get(i));
      const D = [[p.x, p.y - 22], [p.x + 44, p.y], [p.x, p.y + 22], [p.x - 44, p.y]];
      if (i === selected) poly(D, null, '#507f6299', 1.4);else if (i === hover) poly(D, '#507f6220', '#507f62', 1.6);
    }
    for (const corner of new Set([...wideRoads.values()].map(v => v.corner).filter(Boolean))) roadCornerMarkings(corner);
    drawPiers();
    const previewPlots = new Set(paintSelection());
    const objects = sorted.filter(({
      t,
      i
    }) => t.owned && (t.pending || t.building || t.terrain === 'forest' && !previewPlots.has(i) && Rules.owner(i, state.cells) < 0)).map(({
      t,
      i
    }) => ({
      t,
      i,
      depth: t.pending || t.building ? assetBox(i, t.pending || t.building).depth : t.r + t.c
    })).sort((a, b) => a.depth - b.depth || a.i - b.i);
    const now = typeof performance === 'undefined' ? Date.now() : performance.now();
    const buildingOpacities = new Map();
    for (const {
      t,
      i
    } of objects) {
      const b = t.pending || t.building;
      const rect = b ? assetBox(i, b) : forestBox(i);
      buildingOpacities.set(i, buildingOpacity(i, rect.key, obscuresPlot(i, rect), now));
      if (buildingOpacities.get(i) === 0 && !demolitionTargets.has(i) && i !== upgradePreview?.index) continue;
      if (!b) {
        ctx.save();
        ctx.globalAlpha = buildingOpacities.get(i);
        sprite(rect.key, rect.x, rect.y, rect.width, rect.height);
        ctx.restore();
        continue;
      }
      ctx.save();
      const spriteKey = !t.pending && t.terrain === 'water' && buildingAsset(t, b).bodyKey ? buildingAsset(t, b).bodyKey : rect.key;
      ctx.globalAlpha = upgradePreview && i === upgradePreview.index ? .15 : demolitionTargets.has(i) ? .35 : buildingOpacities.get(i);
      if (rect.flip) {
        ctx.translate(rect.x + rect.width, rect.y);
        ctx.scale(-1, 1);
        sprite(spriteKey, 0, 0, rect.width, rect.height);
      } else sprite(spriteKey, rect.x, rect.y, rect.width, rect.height);
      ctx.restore();
    }
    // Draw warnings last so neighbouring tall buildings cannot hide them.
    for (const {
      t,
      i
    } of objects) if ((!cameraLocked() || tutorialRoadWarning) && t.pending && !roadAccess(i) && buildingOpacities.get(i) > 0 && !demolitionTargets.has(i)) {
      const {x, y} = roadWarningPosition(i);
      ctx.save();
      ctx.globalAlpha = buildingOpacities.get(i);
      ctx.fillStyle = '#fff4d6';
      ctx.strokeStyle = '#9b6200';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      sprite('road', x - 11, y - 11, 22, 22);
      ctx.restore();
    }
    for (const index of buildingFades.keys()) if (!buildingOpacities.has(index)) buildingFades.delete(index);
    animateBuildingFades();
    for (const i of landSelection()) {
      const p = position(state.cells[i]);
      poly([[p.x, p.y - 22], [p.x + 44, p.y], [p.x, p.y + 22], [p.x - 44, p.y]], affordable ? '#507f622e' : '#ad47472e', affordable ? '#507f62' : '#ad4747', 1.8);
    }
    for (const i of paintSelection()) {
      const t = state.cells[i],
        p = position(t),
        D = [[p.x, p.y - 22], [p.x + 44, p.y], [p.x, p.y + 22], [p.x - 44, p.y]],
        road = mapGesture.tool === 'road';
      if (destroying) {
        if (mapGesture.demolition.roads.includes(i)) poly(D, '#ad474745', '#ad4747', 1.8);
        continue;
      }
      poly(D, road ? roadRenderer.palette.surface + '80' : affordable ? '#507f622e' : '#ad47472e', affordable ? '#507f62' : '#ad4747', 1.8);
      if (road) {
        const [dx, dy] = mapGesture.axis === 'row' ? [-22, 11] : [22, 11];
        ctx.save();
        ctx.strokeStyle = roadRenderer.palette.marking;
        ctx.lineWidth = roadRenderer.palette.markingWidth;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(p.x - dx, p.y - dy);
        ctx.lineTo(p.x + dx, p.y + dy);
        ctx.stroke();
        ctx.restore();
      } else {
        const rect = assetBox(i, {
          type: mapGesture.tool,
          level: 1,
          plots: [i]
        });
        ctx.save();
        ctx.globalAlpha = affordable ? .35 : .18;
        sprite(rect.key, rect.x, rect.y, rect.width, rect.height);
        ctx.restore();
      }
    }
    const focus = focusedPlot();
    if (focus !== null) {
      const p = position(state.cells[focus]);
      poly([[p.x, p.y - 22], [p.x + 44, p.y], [p.x, p.y + 22], [p.x - 44, p.y]], '#1a73e812', '#1a73e8', 1.8);
    }
    drawUpgradePreview();
    // Demolition badges belong only to the explicit demolition tool, not upgrades.
    // Keep replacement fading and refunds in the upgrade preview unchanged.
    for (const i of destroying ? demolitionTargets : []) {
      const c = state.cells[i],
        b = c.pending || c.building;
      if (!b) continue;
      const rect = assetBox(i, b),
        x = rect.x + rect.width / 2,
        y = rect.y - 22 / view.scale;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1 / view.scale, 1 / view.scale);
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#a44f48';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      sprite('demolish', -13, -13, 26, 26);
      ctx.restore();
    }
    ctx.restore();
    const bar = $('details'),
      surface = $('mapSurface'),
      area = $('playArea'),
      baseHeight = window.innerWidth <= 600 ? 470 : 532;
    positionRoadHint();
    if (!bar.hidden && selected !== null) {
      const tile = state.cells[selected],
        plot = project(tile.r, tile.c),
        top = Math.max(8, Math.min(h - bar.offsetHeight - 8, plot.y + 38 * view.scale + 12));
      const left = Math.max(8, Math.min(w - bar.offsetWidth - 8, plot.x - bar.offsetWidth / 2));
      bar.style.left = `${left}px`;
      bar.style.top = `${top}px`;
      area.style.minHeight = `${Math.max(baseHeight, surface.offsetTop + top + bar.offsetHeight + 24)}px`;
    } else area.style.minHeight = `${baseHeight}px`;
    if (choosingTerrain()) {
      const tile = state.cells[selected],
        plot = project(tile.r, tile.c),
        picker = $('terrainPicker');
      picker.style.left = `${Math.max(picker.offsetWidth / 2 + 8, Math.min(w - picker.offsetWidth / 2 - 8, plot.x))}px`;
      picker.style.top = `${Math.max(8, Math.min(h - picker.offsetHeight - 8, plot.y + 38 * view.scale + 12))}px`;
    }
    updateBrushCursor();
  }
  function hit(clientX, clientY) {
    const box = canvas.getBoundingClientRect(),
      x = (clientX - box.left - view.x) / view.scale,
      y = (clientY - box.top - view.y) / view.scale;
    for (const a of [...hitAreas].reverse()) if (Math.abs(x - a.x) / 44 + Math.abs(y - a.y) / 22 <= 1) return a.i;
    return null;
  }
  function interactionHit(clientX, clientY) {
    const box = canvas.getBoundingClientRect(),
      x = (clientX - box.left - view.x) / view.scale,
      y = (clientY - box.top - view.y) / view.scale;
    if ((!paintTool || paintTool in TYPES) && !cameraLocked()) {
      // Use the same asset rectangles, alpha masks and depth order as drawing.
      // Transparent sprite margins never steal a neighbouring plot's click.
      const buildings = state.cells.map((cell, index) => ({cell, index}))
        .filter(({cell}) => cell.owned && (cell.building || cell.pending))
        .map(o => ({...o, rect: assetBox(o.index, o.cell.pending || o.cell.building)}))
        .sort((a, b) => b.rect.depth - a.rect.depth || b.index - a.index);
      for (const {index, rect} of buildings) {
        const mask = artwork[rect.key]?.hitMask;
        if (!mask || x < rect.x || x >= rect.x + rect.width || y < rect.y || y >= rect.y + rect.height) continue;
        let px = Math.floor((x - rect.x) / rect.width * mask.width);
        if (rect.flip) px = mask.width - 1 - px;
        const py = Math.floor((y - rect.y) / rect.height * mask.height);
        if (mask.data[(py * mask.width + px) * 4 + 3] > 16) return index;
      }
    }
    return hit(clientX, clientY);
  }
  function updateBrushCursor(point) {
    const brush = $('cursorHeading'),
      cost = $('cursorCost'),
      box = canvas.getBoundingClientRect();
    if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) cursorPoint = point;
    const p = cursorPoint;
    const inside = p && p.x >= box.left && p.x <= box.left + box.width && p.y >= box.top && p.y <= box.top + box.height;
    const hide = () => { brush.hidden = cost.hidden = true; };
    if (!inside || studying || mapGesture && !['paint', 'land'].includes(mapGesture.kind)) { hide(); return; }
    syncUpgradePreview();
    const blockedIndex = interactionHit(p.x, p.y), blocked = upgradeUnavailable(blockedIndex);
    if (blocked) {
      const cell = state.cells[buildingOwner(blockedIndex)], building = cell.pending || cell.building;
      brush.textContent = 'Upgrade';
      brush.hidden = false;
      $('cursorTotal').innerHTML = '';
      $('cursorBreakdown').innerHTML = `<span class="cursor-cost-item"><img src="${toolIcon(building.type)}" alt="${TYPES[building.type].name}"></span><span class="cursor-upgrade-reason">${blocked}</span>`;
      $('cursorBreakdown').hidden = false;
      cost.className = 'cursor-cost upgrade-unavailable';
      cost.hidden = false;
      $('upgradeStatus').textContent = blocked;
      positionCursorCost(cost, p, box);
      return;
    }
    const rows = [];
    let delta, plots, type = paintTool === 'land' ? null : paintTool, demolition;
    if (upgradePreview) {
      const o = upgradePreview;
      type = state.cells[o.index].building.type;
      delta = -o.net;
      rows.push({icon: toolIcon(type), name: TYPES[type].name, count: 1, delta: -o.cost, upgrade: true});
      if (o.demolition.owners.length) rows.push({name: 'Replacement refund', count: o.demolition.owners.length, delta: o.demolition.refund});
    } else if (mapGesture?.kind === 'paint') {
      plots = paintSelection();
      if (!plots.length) { hide(); return; }
      type = mapGesture.tool;
      demolition = mapGesture.demolition;
      delta = -paintPrice();
    } else if (mapGesture?.kind === 'land') {
      plots = landSelection();
      if (!plots.length) { hide(); return; }
      type = null;
      delta = -selectionPrice();
    } else {
      const index = interactionHit(p.x, p.y);
      if (!type && index !== null && available(index)) {
        plots = [index];
        delta = -MapData.plotCost;
      } else if ((type in TYPES || type === 'road') && index !== null && construction.paintCandidates([index], type).length) {
        plots = [index];
        delta = -construction.placementCost(index, type);
      } else if (type === 'demolish' && index !== null) {
        demolition = demolitionSelection([index]);
        if (!demolition.blocked && (demolition.owners.length || demolition.roads.length)) delta = demolition.refund;
      }
    }
    if (delta === undefined) { hide(); return; }
    if (upgradePreview) {
      // Upgrade and replacement lines above use the same option as the map.
    } else if (type === 'demolish') {
      for (const category of Object.keys(TYPES)) {
        const owners = (demolition?.owners || []).filter(i => (state.cells[i].building || state.cells[i].pending).type === category);
        if (owners.length) rows.push({icon: toolIcon(category), name: TYPES[category].name, count: owners.length, delta: owners.reduce((sum, i) => sum + Rules.refundable(state.cells[i]), 0)});
      }
      if (demolition?.roads.length) rows.push({icon: toolIcon('road'), name: 'Road', count: demolition.roads.length, delta: demolition.roadRefund});
    } else {
      const landCount = (plots || []).filter(i => !state.cells[i].owned).length;
      if (landCount) rows.push({icon: 'assets/tile.svg?v=duotone-c-1', name: 'Land plot', count: landCount, delta: -landCount * MapData.plotCost});
      if (type) rows.push({icon: toolIcon(type), name: type in TYPES ? TYPES[type].name : 'Road', count: plots?.length || 1, delta: type === 'road' ? 0 : -(plots ? plots.reduce((sum, i) => sum + construction.buildingCost(state.cells[i], type), 0) : TYPES[type].cost)});
    }
    $('cursorHeading').textContent = type === 'demolish' ? 'Refund' : 'Cost';
    brush.hidden = false;
    const total = brickDelta(delta),
      breakdown = rows.map(row => `${row.upgrade ? '<strong class="cursor-upgrade-label">Upgrade</strong>' : ''}<span class="cursor-cost-row" aria-label="${row.count} ${row.name}"><span class="cursor-cost-item">${row.icon ? `<img src="${row.icon}" alt="">` : row.name}${row.count > 1 ? `<span>×${row.count}</span>` : ''}</span>${brickDelta(row.delta)}</span>`).join('');
    if ($('cursorTotal').innerHTML !== total) $('cursorTotal').innerHTML = total;
    if ($('cursorBreakdown').innerHTML !== breakdown) $('cursorBreakdown').innerHTML = breakdown;
    $('cursorBreakdown').hidden = !rows.length;
    cost.className = 'cursor-cost' + (canAfford(-delta) ? '' : ' over-budget');
    cost.hidden = false;
    positionCursorCost(cost, p, box);
  }
  function positionCursorCost(cost, p, box) {
    const width = cost.offsetWidth || 138,
      height = cost.offsetHeight || 110;
    cost.style.left = `${Math.max(0, Math.min(box.width - width, p.x - box.left - width - 12))}px`;
    cost.style.top = `${Math.max(0, Math.min(box.height - height, p.y - box.top - height - 12))}px`;
  }
  function upgradeUnavailable(index) {
    if (index === null || index === undefined || studying || (paintTool && !(paintTool in TYPES)) || cameraLocked()) return '';
    const cell = state.cells[buildingOwner(index)], b = cell?.building;
    if (cell?.pending) return 'Finish a study session to complete this construction first.';
    if (!b) return '';
    if (b.level >= 3) return 'This building is fully upgraded.';
    if (!upgradeOptions(buildingOwner(index)).length) return 'Needs owned matching terrain and a road beside the larger footprint.';
    return '';
  }
  function upgradeOption(index) {
    if (index === null || index === undefined || studying || (paintTool && !(paintTool in TYPES)) || cameraLocked()) return null;
    index = buildingOwner(index);
    const cell = state.cells[index];
    return cell?.building && !cell.pending && cell.building.level < 3 ? upgradeOptions(index)[0] || null : null;
  }
  function syncUpgradePreview() {
    const p = cursorPoint, box = canvas.getBoundingClientRect();
    const inside = p && p.x >= box.left && p.x <= box.left + box.width && p.y >= box.top && p.y <= box.top + box.height;
    upgradePreview = !mapGesture && inside ? upgradeOption(interactionHit(p.x, p.y)) : null;
    if (!upgradePreview) $('upgradeStatus').textContent = '';
  }
  function activateBuilding(index) {
    const reason = upgradeUnavailable(index);
    if (reason) throw Error(reason);
    const option = upgradeOption(index);
    if (!option) return false;
    startUpgrade(option.index);
    return true;
  }
  // One click queues the current best option; never commit a cached preview.
  function startUpgrade(index) {
    return act('upgrade', index);
  }
  function cancelUpgrade() {
    if (!upgradePreview) return;
    upgradePreview = null;
    $('upgradeStatus').textContent = '';
    requestMapDraw();
  }
  function drawUpgradePreview() {
    if (!upgradePreview) return;
    const o = upgradePreview,
      c = state.cells[o.index],
      valid = canAfford(Math.max(0, o.net)),
      color = valid ? '#507f62' : '#ad4747';
    for (const i of o.plots) {
      const p = position(state.cells[i]);
      poly([[p.x, p.y - 22], [p.x + 44, p.y], [p.x, p.y + 22], [p.x - 44, p.y]], valid ? '#507f6222' : '#ad474722', color, 1.6 / view.scale);
    }
    const b = {
        ...c.building,
        level: c.building.level + 1,
        plots: o.plots
      },
      rect = assetBox(o.index, b);
    ctx.save();
    ctx.globalAlpha = valid ? .62 : .24;
    if (rect.flip) {
      ctx.translate(rect.x + rect.width, rect.y);
      ctx.scale(-1, 1);
      sprite(rect.key, 0, 0, rect.width, rect.height);
    } else sprite(rect.key, rect.x, rect.y, rect.width, rect.height);
    ctx.restore();
    const status = `Upgrade preview. ${o.net >= 0 ? o.net + ' bricks' : -o.net + ' bricks returned after construction'}. ${o.demolition.owners.length} buildings or plans replaced. ${valid ? 'Click the building or press Enter to queue construction.' : 'Not enough bricks.'}`;
    if ($('upgradeStatus').textContent !== status) $('upgradeStatus').textContent = status;
  }
  // Canvas input bindings are isolated from game rules and drawing.
  const controls = StudyCityControllers.cityControls({
    canvas,
    $,
    window,
    document,
    N,
    TYPES,
    input: {
      get pointers() {
        return mapPointers;
      },
      get gesture() {
        return mapGesture;
      },
      set gesture(value) {
        mapGesture = value;
      },
      get suppressClick() {
        return suppressMapClick;
      },
      set suppressClick(value) {
        suppressMapClick = value;
      },
      get paintTool() {
        return paintTool;
      },
      set paintTool(value) {
        paintTool = value;
      },
      get hover() {
        return hover;
      },
      set hover(value) {
        hover = value;
      },
      get selected() {
        return selected;
      },
      set selected(value) {
        selected = value;
      },
      get keyboardIndex() {
        return keyboardIndex;
      },
      set keyboardIndex(value) {
        keyboardIndex = value;
      },
      get cursorPoint() {
        return cursorPoint;
      },
      set cursorPoint(value) {
        cursorPoint = value;
      },
      get terrainEdit() {
        return terrainEdit;
      },
      set terrainEdit(value) {
        terrainEdit = value;
      },
      get studying() {
        return studying;
      },
      set studying(value) {
        studying = value;
      },
      get model() {
        return state;
      },
      set model(value) {
        state = value;
      },
      get drawFrame() {
        return mapDrawFrame;
      },
      set drawFrame(value) {
        mapDrawFrame = value;
      }
    },
    commands: {
      updateBrushCursor: (...args) => updateBrushCursor(...args),
      updatePaintSelection: (...args) => updatePaintSelection(...args),
      plotAt: (...args) => plotAt(...args),
      updateLandSelection: (...args) => updateLandSelection(...args),
      pointerPair: (...args) => pointerPair(...args),
      panMap: (...args) => panMap(...args),
      zoomMap: (...args) => zoomMap(...args),
      hit: (...args) => interactionHit(...args),
      activateBuilding: (...args) => activateBuilding(...args),
      canUpgradeBuilding: index => !!upgradeOption(index) || !!upgradeUnavailable(index),
      requestMapDraw: (...args) => requestMapDraw(...args),
      cameraLocked: (...args) => cameraLocked(...args),
      tutorialPlacementAllowed: () => !!tutorialAction && [11, 12].includes(tutorialAction.step),
      draw: (...args) => draw(...args),
      details: (...args) => details(...args),
      available: (...args) => available(...args),
      paintSelection: (...args) => paintSelection(...args),
      landSelection: (...args) => landSelection(...args),
      cancelUpgrade: (...args) => cancelUpgrade(...args),
      toast: (...args) => toast(...args),
      buyPlots: (...args) => buyPlots(...args),
      paintPlots: (...args) => paintPlots(...args),
      stopPainting: (...args) => stopPainting(...args),
      clearSelection: (...args) => clearSelection(...args),
      render: (...args) => render(...args),
      choosePaintTool: (...args) => choosePaintTool(...args),
      buildingOwner: (...args) => buildingOwner(...args),
      project: (...args) => project(...args),
      cancelLandSelection: (...args) => cancelLandSelection(...args),
      centreMap: (...args) => centreMap(...args),
      choosingTerrain: (...args) => choosingTerrain(...args)
    }
  });
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || ['SELECT', 'INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
    if (['1', '2', '3'].includes(e.key)) setMode(Object.keys(TYPES)[Number(e.key) - 1]);
    if (e.key.toLowerCase() === 'l') setMode('land');
    if (e.key === 'Escape') {
      cancelUpgrade();
      stopPainting();
      cancelLandSelection();
      selected = null;
      hover = null;
      render();
    }
  });
  document.addEventListener('click', handleCityHintClick, true);
  document.addEventListener('click', e => {
    if (e.target === canvas || e.target?.closest?.('button,a,input,select,textarea,summary,[role="button"],[tabindex],[contenteditable="true"],#details,#terrainPicker,#controlsGuide')) return;
    if (suppressMapClick) { suppressMapClick = false; return; }
    clearSelection();
  });
  $('terrainPicker').querySelectorAll('[data-terrain]').forEach(b => b.addEventListener('click', () => {
    try {
      chooseTerrain(b.dataset.terrain);
    } catch (e) {
      toast(e.message);
    }
  }));
  const finishTest = document.createElement('button');
  finishTest.textContent = 'Finish builds (test)';
  finishTest.id = 'finishBuilds';
  finishTest.addEventListener('click', () => {
    if (studying) return;
    completeStudyBlock();
  });
  $('resetCity').parentElement.appendChild(finishTest);
  $('infiniteBricks').setAttribute('aria-description', 'Testing: unlimited bricks');
  $('dismissRoadHint').addEventListener('click', dismissRoadHint);
  $('resetCity').addEventListener('click', () => setup());
  $('infiniteBricks').addEventListener('change', e => {
    state.infiniteBricks = e.target.checked;
    render();
  });
  new ResizeObserver(draw).observe(canvas);
  addEventListener('study-city-keywords', draw);
  function completeStudyBlock() {
    cancelUpgrade();
    $('toast').textContent = '';
    construction.completePlans();
    selected = null;
    hover = null;
    render();
    return snapshot();
  }
  const game = {
    startPlot: START,
    dismissConstructionHint: dismissRoadHint,
    startUpgrade,
    cancelUpgrade,
    mapSize: N,
    snapshot,
    choosePaintTool,
    paintPlots,
    demolishPlots,
    stopPainting,
    hasBlockedPlans,
    showBlockedRoadHint,
    getCamera() {
      return {
        ...view
      };
    },
    zoomMap,
    panMap,
    centreMap,
    buyPlots,
    prepareStarterPurchase() {
      if (!state.cells[START].owned || state.cells.some((c, i) => c.building || c.pending || i !== START && c.owned)) return false;
      state.cells[START].owned = false;
      selected = null;
      hover = null;
      keyboardIndex = START;
      render();
      return true;
    },
    setTutorialLayout(active, unrevealedStarter = false, focusIndex = null, showRoadWarning = false) {
      tutorialRoadWarning = !!(active && showRoadWarning);
      starterPlotUnrevealed = !!(active && unrevealedStarter && !state.cells[START].building && !state.cells[START].pending);
      const changed = document.documentElement.classList.contains('city-guide') !== active;
      if (changed) {
        tutorialFocus = null;
        tutorialCameraTransition = null;
        cancelUpgrade();
        cancelLandSelection();
        cancelPaintSelection();
        stopPainting();
        document.documentElement.classList.toggle('city-guide', active);
      }
      const focus = active ? focusIndex : null;
      if (focus !== tutorialFocus) {
        tutorialFocus = focus;
        tutorialCameraTransition = active ? {from: {...view}, start: performance.now()} : null;
      }
      renderBuildTools();
      draw();
    },
    setTutorialAction(step, index) {
      tutorialAction = step === null ? null : {step, index};
      if (tutorialAction) keyboardIndex = index;
    },
    setCityWelcome(active) {
      $('cityWelcome').hidden = !active;
    },
    getPlotBounds(index = START, includeBuilding = false) {
      draw();
      const cell = state.cells[index];
      if (!cell) return null;
      const box = canvas.getBoundingClientRect(),
        p = project(cell.r, cell.c);
      const bounds = {
        left: box.left + p.x - 50 * view.scale,
        top: box.top + p.y - 28 * view.scale,
        width: 100 * view.scale,
        height: 72 * view.scale
      };
      const building = cell.pending || cell.building;
      if (includeBuilding && building) {
        const focus = plotFocusBounds(index);
        return {
          left: box.left + view.x + focus.left * view.scale,
          top: box.top + view.y + focus.top * view.scale,
          width: (focus.right - focus.left) * view.scale,
          height: (focus.bottom - focus.top) * view.scale
        };
      }
      return bounds;
    },
    getRoadWarningBounds(index = START) {
      draw();
      const cell = state.cells[index];
      if (!tutorialRoadWarning || !cell?.pending || roadAccess(index)) return null;
      const warning = roadWarningPosition(index), box = canvas.getBoundingClientRect();
      const radius = 13 * view.scale + 6;
      return {left: box.left + view.x + warning.x * view.scale - radius, top: box.top + view.y + warning.y * view.scale - radius, width: radius * 2, height: radius * 2};
    },
    reset() {
      setup();
      return snapshot();
    },
    clearSelection() {
      clearSelection();
      return snapshot();
    },
    chooseTerrain,
    select(i) {
      if (!Number.isInteger(i) || i < 0 || i >= N * N) throw Error(`Plot index must be 0–${N * N - 1}`);
      selected = buildingOwner(i);
      keyboardIndex = i;
      render();
      return snapshot();
    },
    setMode,
    act,
    study,
    completeStudyBlock,
    completeTutorialProjects(roadIndex) {
      if (!neighbours(START).includes(roadIndex)) throw Error('Choose a road beside the tutorial house');
      const house = state.cells[START], road = state.cells[roadIndex],
        needsHouse = !house.building && !house.pending,
        needsRoad = !road.owned || road.terrain !== 'road',
        cost = (needsHouse ? construction.placementCost(START, 'residential') : 0) + (needsRoad ? construction.placementCost(roadIndex, 'road') : 0);
      if (!canAfford(cost)) throw Error('Not enough bricks to finish the tutorial');
      if (needsHouse) paintPlots('residential', [START]);
      if (needsRoad) paintPlots('road', [roadIndex]);
      construction.completePlans({indices: [START], countStudyBlock: false});
      selected = null;
      hover = null;
      render();
      return snapshot();
    },
    creditBricks(n) {
      if (!Number.isFinite(n)) throw Error('Invalid brick amount');
      changeBricks(n);
      render();
      return snapshot();
    },
    setBalance(n) {
      if (!Number.isFinite(n) || n < 0) throw Error('Invalid balance');
      state.bricks = n;
      render();
      return snapshot();
    },
    exportState() {
      return JSON.parse(JSON.stringify(state));
    },
    restoreState(saved) {
      if (!saved || !Number.isSafeInteger(saved.bricks) || saved.bricks < 0 || !Number.isSafeInteger(saved.blocks) || !Array.isArray(saved.cells) || !MapData.validMap(saved) || !saved.cells.every((c, i) => c && c.r === Math.floor(i / Math.sqrt(saved.cells.length)) && c.c === i % Math.sqrt(saved.cells.length) && typeof c.owned === 'boolean' && ['blank', 'grass', 'forest', 'water', 'road'].includes(c.terrain) && (saved.cells.length === 64 || c.terrain !== 'blank' && (c.owned || c.terrain === MapData.terrainFor(i, saved.cells.length, saved.mapVersion))) && (c.terrain !== 'road' || !c.building && !c.pending) && (!c.building || TYPES[c.building.type] && Number.isSafeInteger(c.building.paidBricks)) && (!c.pending || TYPES[c.pending.type] && Number.isSafeInteger(c.pending.cost))) || !MapData.validOrigin(saved) || !Rules.valid(saved.cells)) return false;
      cancelUpgrade();
      stopPainting();
      mapPointers.clear();
      mapGesture = null;
      cancelQueuedRoadHint();
      state = MapData.migrate(saved);
      roadHintIndex = null;
      roadHintKind = null;
      queuedRoadHintIndex = null;
      roadHintNeedsSpace = false;
      roadHintCameraOffset = 0;
      migrateBuildingVariants(state.cells);
      cameraView = null;
      cameraSize = null;
      state.infiniteBricks = false;
      for (const c of state.cells) if (c.pending) c.pending.clear = false;
      selected = null;
      render();
      return true;
    }
  };
  window.studyCity = game;
  setup();
  if (embedded) {
    state.bricks = MapData.plotCost;
    render();
    parent.postMessage({
      type: 'study-city-ready'
    }, location.origin);
  }
  if (typeof Image !== "undefined") {
    for (const name of ["road", "demolish", "tile", "depth-left", "depth-right", "water-depth-left", "water-depth-right", "bricks", "land", "forest-plot-1", "forest-plot-2", "forest-plot-3", "forest-plot-4"]) {
      const img = new Image();
      artwork[name] = img;
      img.onload = requestMapDraw;
      img.src = `assets/${name}.${name.startsWith('terrain-') ? 'png' : 'svg'}${name === 'bricks' ? '?v=original-brick-1' : ['road','demolish','tile'].includes(name) ? '?v=duotone-c-1' : ''}`;
    }
    document.fonts?.ready.then(requestMapDraw);
  }
  if (typeof Image !== "undefined") for (const [key, a] of Object.entries(ASSETS)
    .flatMap(([key, a]) => a.vertical ? [[key, a], [a.vertical.key, a.vertical]] : [[key, a]])
    .flatMap(([key, a]) => [[key, a], [a.constructionKey, { ...a, bodyKey: null, version: 1 }]])) {
    const img = new Image();
    artwork[key] = img;
    // Keep eager prewarming, but let visible interface icons load first.
    img.fetchPriority = 'low';
    img.onload = () => {
      const mask = document.createElement('canvas');
      mask.width = Math.ceil(a.width);
      mask.height = Math.ceil(a.height);
      const m = mask.getContext('2d', {
        willReadFrequently: true
      });
      m.drawImage(img, 0, 0, mask.width, mask.height);
      img.hitMask = m.getImageData(0, 0, mask.width, mask.height);
      requestMapDraw();
    };
    img.src = `assets/buildings/${key}.svg?v=${a.version}`;
    if (a.bodyKey) {
      const body = new Image();
      artwork[a.bodyKey] = body;
      body.fetchPriority = 'low';
      body.onload = requestMapDraw;
      body.src = `assets/buildings/${a.bodyKey}.svg?v=${a.version}`;
    }
  }
  const modelContext = document.modelContext;
  if (modelContext?.registerTool) {
    const lifecycle = new AbortController();
    window.addEventListener('pagehide', () => lifecycle.abort(), {
      once: true
    });
    const tools = [{
      name: 'choose_starting_terrain',
      title: 'Choose first plot terrain',
      description: 'Add road to an owned empty plot, or remove a road to restore the preset natural terrain.',
      inputSchema: {
        type: 'object',
        properties: {
          terrain: {
            type: 'string',
            enum: ['grass', 'forest', 'water', 'road']
          }
        },
        required: ['terrain'],
        additionalProperties: false
      },
      annotations: {
        readOnlyHint: false,
        untrustedContentHint: false
      },
      execute(input) {
        if (!input || typeof input !== 'object') throw Error('Provide a terrain');
        return chooseTerrain(input.terrain);
      }
    }, {
      name: 'read_study_city',
      title: 'Read city',
      description: 'Read terrain, ownership, buildings, planned construction, and bricks.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false
      },
      annotations: {
        readOnlyHint: true,
        untrustedContentHint: false
      },
      execute: () => snapshot()
    }, {
      name: 'plan_city_action',
      title: 'Buy land or plan construction',
      description: 'Buy an adjacent plot to reveal its preset terrain, plan one building or upgrade, upgrade a building and refund/remove neighbours in the chosen larger footprint, cancel a construction plan, or demolish a completed building for a full refund of its paid bricks. Queued construction with road access finishes after the next completed study session.',
      inputSchema: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['buy', 'build', 'upgrade', 'cancel', 'demolish']
          },
          plot: {
            type: 'integer',
            minimum: 0,
            maximum: N * N - 1
          },
          upgradePlots: {
            type: 'array',
            items: {
              type: 'integer',
              minimum: 0,
              maximum: N * N - 1
            }
          },
          buildingType: {
            type: 'string',
            enum: Object.keys(TYPES)
          },
          terrain: {
            type: 'string',
            enum: ['grass', 'forest', 'water', 'road']
          }
        },
        required: ['action', 'plot'],
        additionalProperties: false
      },
      annotations: {
        readOnlyHint: false,
        untrustedContentHint: false
      },
      execute(input) {
        if (!input || typeof input !== 'object') throw Error('Provide an action and plot');
        return act(input.action, input.plot, input.action === 'buy' ? input.terrain : input.action === 'upgrade' ? input.upgradePlots : input.buildingType);
      }
    }, {
      name: 'complete_demo_study_block',
      title: 'Complete construction and add bricks',
      description: 'Complete road-connected planned construction in 3 seconds and grant 75 bricks. This is the city-only prototype control.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false
      },
      annotations: {
        readOnlyHint: false,
        untrustedContentHint: false
      },
      execute: () => study()
    }];
    for (const tool of tools) {
      try {
        Promise.resolve(modelContext.registerTool(tool, {
          signal: lifecycle.signal
        })).catch(() => {});
      } catch {}
    }
  }
})();
