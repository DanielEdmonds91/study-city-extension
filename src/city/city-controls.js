'use strict';

globalThis.StudyCityControllers ??= {};
globalThis.StudyCityControllers.cityControls = function ({
  canvas,
  $,
  window,
  document,
  N,
  TYPES,
  input,
  commands
}) {
  const {
    updateBrushCursor,
    updatePaintSelection,
    plotAt,
    updateLandSelection,
    pointerPair,
    panMap,
    zoomMap,
    hit,
    requestMapDraw,
    cameraLocked,
    draw,
    details,
    available,
    paintSelection,
    landSelection,
    cancelUpgrade,
    toast,
    buyPlots,
    paintPlots,
    stopPainting,
    render,
    choosePaintTool,
    buildingOwner,
    cancelLandSelection,
    centreMap,
    choosingTerrain
  } = commands;
  function setPlotCursor(index) {
    canvas.style.cursor = index !== null ? 'pointer' : 'default';
  }
  function moveMapPointer(e) {
    updateBrushCursor({
      x: e.clientX,
      y: e.clientY
    });
    if (input.pointers.has(e.pointerId)) {
      input.pointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY
      });
      if (input.gesture?.kind === 'paint' && input.pointers.size === 1) {
        updatePaintSelection(plotAt(e.clientX, e.clientY));
        setPlotCursor(hit(e.clientX, e.clientY));
        return;
      }
      if (input.gesture?.kind === 'land' && input.pointers.size === 1) {
        updateLandSelection(plotAt(e.clientX, e.clientY));
        return;
      }
      if (input.pointers.size >= 2) {
        const pair = pointerPair();
        if (input.gesture?.kind === 'pinch') {
          panMap(pair.x - input.gesture.x, pair.y - input.gesture.y);
          zoomMap(pair.distance / input.gesture.distance, pair.x, pair.y);
        }
        input.gesture = {
          kind: 'pinch',
          ...pair
        };
        input.hover = null;
        input.suppressClick = true;
        canvas.style.cursor = 'grabbing';
        return;
      }
      if (input.gesture?.kind === 'select' && Math.hypot(e.clientX - input.gesture.startX, e.clientY - input.gesture.startY) > 5) {
        input.suppressClick = true;
      }
      if (input.gesture?.kind === 'pan') {
        const g = input.gesture;
        if (g.moved || Math.hypot(e.clientX - g.startX, e.clientY - g.startY) > 5) {
          g.moved = true;
          input.suppressClick = true;
          input.hover = null;
          panMap(e.clientX - g.x, e.clientY - g.y);
          g.x = e.clientX;
          g.y = e.clientY;
          canvas.style.cursor = 'grabbing';
          return;
        }
        if (g.button === 2) { canvas.style.cursor = 'grabbing'; return; }
      }
    }
    const i = hit(e.clientX, e.clientY);
    if (i !== input.hover) {
      input.hover = i;
      requestMapDraw();
    }
    setPlotCursor(i);
  }
  canvas.addEventListener('pointermove', moveMapPointer);
  canvas.addEventListener('pointerdown', e => {
    if (cameraLocked() && !(commands.tutorialPlacementAllowed?.() && input.paintTool && e.button === 0 && e.isPrimary !== false) || !([0, 1, 2].includes(e.button) || e.pointerType === 'touch')) return;
    if (e.button === 1 || e.button === 2) e.preventDefault();
    if (input.drawFrame !== null) draw();
    if (!input.pointers.size) input.suppressClick = false;
    input.pointers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY
    });
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {}
    ;
    if (input.pointers.size >= 2) {
      input.gesture = {
        kind: 'pinch',
        ...pointerPair()
      };
      input.hover = null;
      input.suppressClick = true;
      draw();
    } else {
      const i = hit(e.clientX, e.clientY);
      if (!input.studying && input.paintTool && input.paintTool !== 'land' && e.button === 0 && i !== null && !commands.canUpgradeBuilding?.(i)) {
        e.preventDefault();
        input.selected = null;
        details();
        input.suppressClick = true;
        input.gesture = {
          kind: 'paint',
          tool: input.paintTool,
          start: plotAt(e.clientX, e.clientY),
          end: plotAt(e.clientX, e.clientY),
          axis: null,
          plots: [],
          skipped: 0
        };
        updatePaintSelection(input.gesture.start);
        input.hover = null;
        setPlotCursor(i);
        draw();
      } else if (!input.studying && e.button === 0 && i !== null && available(i)) {
        e.preventDefault();
        input.selected = null;
        details();
        input.suppressClick = true;
        input.gesture = {
          kind: 'land',
          start: i,
          end: i,
          plots: [i]
        };
        input.hover = null;
        canvas.style.cursor = 'default';
        draw();
      } else input.gesture = {
        kind: e.pointerType === 'touch' || e.button === 1 || e.button === 2 ? 'pan' : 'select',
        button: e.button,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        moved: false
      };
      if (e.button === 2) canvas.style.cursor = 'grabbing';
    }
  });
  function endMapPointer(e) {
    if (!input.pointers.has(e.pointerId)) return;
    const painting = input.gesture?.kind === 'paint' && e.type === 'pointerup';
    if (painting) {
      const bounds = canvas.getBoundingClientRect();
      if (e.clientX >= bounds.left && e.clientX <= bounds.left + bounds.width && e.clientY >= bounds.top && e.clientY <= bounds.top + bounds.height) updatePaintSelection(plotAt(e.clientX, e.clientY));
    }
    const plans = painting ? {
      tool: input.gesture.tool,
      plots: [...paintSelection()]
    } : null;
    const purchase = input.gesture?.kind === 'land' && e.type === 'pointerup';
    if (purchase) updateLandSelection(plotAt(e.clientX, e.clientY));
    const plots = purchase ? [...landSelection()] : null;
    input.pointers.delete(e.pointerId);
    if (input.pointers.size) {
      const p = [...input.pointers.values()][0];
      input.gesture = {
        kind: 'pan',
        startX: p.x,
        startY: p.y,
        x: p.x,
        y: p.y,
        moved: true
      };
    } else {
      input.gesture = null;
      canvas.style.cursor = 'default';
    }
    if (e.type === 'pointercancel' || plots || plans) input.suppressClick = true;
    if (plots) {
      try {
        buyPlots(plots);
      } catch (err) {
        toast(err.message);
      }
    }
    if (plans) {
      try {
        paintPlots(plans.tool, plans.plots);
      } catch (err) {
        toast(err.message);
      }
    }
    draw();
    if (!input.pointers.size && e.type === 'pointerup') setPlotCursor(hit(e.clientX, e.clientY));
  }
  canvas.addEventListener('pointerup', endMapPointer);
  canvas.addEventListener('pointercancel', endMapPointer);
  // Capture loss is not a release or a cancellation. Keep the preview and try
  // to reclaim the active pointer; window listeners cover uncaptured events.
  canvas.addEventListener('lostpointercapture', e => {
    if (!input.pointers.has(e.pointerId)) return;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {}
  });
  window.addEventListener?.('pointermove', e => {
    if (e.target !== canvas && input.pointers.has(e.pointerId)) moveMapPointer(e);
  });
  window.addEventListener?.('pointerup', endMapPointer, true);
  window.addEventListener?.('pointercancel', endMapPointer, true);
  // Returning to the parent overlay clears transient pointer previews.
  window.addEventListener?.('blur', () => {
    cancelUpgrade();
    $('cursorHeading').hidden = true;
    $('cursorCost').hidden = true;
    input.cursorPoint = null;
    if (!input.pointers.size) return;
    input.pointers.clear();
    input.gesture = null;
    input.suppressClick = true;
    canvas.style.cursor = 'default';
    draw();
  });
  canvas.addEventListener('pointerleave', () => {
    cancelUpgrade();
    $('cursorHeading').hidden = true;
    $('cursorCost').hidden = true;
    input.cursorPoint = null;
    if (input.pointers.size) return;
    input.hover = null;
    setPlotCursor(null);
    draw();
  });
  canvas.addEventListener('contextmenu', e => {
    e.preventDefault();
    input.cursorPoint = {x: e.clientX, y: e.clientY};
  });
  $('buildTools').addEventListener?.('click', e => {
    const button = e.target.closest?.('[data-tool]');
    if (!button || button.disabled) return;
    try {
      if (input.paintTool === button.dataset.tool && !cameraLocked()) stopPainting();
      else choosePaintTool(button.dataset.tool, input.cursorPoint);
    } catch (err) {
      toast(err.message);
    }
  });
  canvas.addEventListener('wheel', e => {
    if (cameraLocked()) return;
    e.preventDefault();
    if (['land', 'paint'].includes(input.gesture?.kind)) return;
    input.hover = null;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.getBoundingClientRect().height : 1,
      dx = e.deltaX * unit,
      dy = e.deltaY * unit;
    if (!e.ctrlKey && (e.shiftKey || Math.abs(dx) > 0)) {
      panMap(e.shiftKey ? -(dx || dy) : -dx, e.shiftKey ? 0 : -dy);
    } else zoomMap(Math.exp(-dy * .002), e.clientX, e.clientY);
  }, {
    passive: false
  });
  canvas.addEventListener('click', e => {
    if (e.button !== undefined && e.button !== 0) return;
    if (input.drawFrame !== null) draw();
    const i = hit(e.clientX, e.clientY);
    if (i === null) {
      if (input.suppressClick) input.suppressClick = false;
      else commands.clearSelection();
      return;
    }
    if (!input.studying && cameraLocked() && commands.tutorialPlacementAllowed?.() && input.paintTool) {
      input.suppressClick = false;
      if (i !== null && !input.model.cells[i].pending && !input.model.cells[i].building && input.model.cells[i].terrain !== 'road') {
        try {
          paintPlots(input.paintTool, [i]);
        } catch (err) {
          toast(err.message);
        }
      }
      return;
    }
    if (input.suppressClick) {
      input.suppressClick = false;
      return;
    }
    if (input.studying || cameraLocked()) return;
    // A completed building takes precedence over an active building brush.
    try { if (commands.activateBuilding?.(i)) return; } catch (err) { toast(err.message); return; }
    if (i !== null && available(i) && (!input.paintTool || input.paintTool === 'land') && !cameraLocked()) {
      try {
        buyPlots([i]);
      } catch (err) {
        toast(err.message);
      }
      return;
    }
    input.selected = i === null ? null : buildingOwner(i);
    input.terrainEdit = null;
    if (i !== null) input.keyboardIndex = i;
    render();
  });
  canvas.addEventListener('keydown', e => {
    if (e.key === 'Escape' && (input.paintTool || input.gesture?.kind === 'paint')) {
      e.preventDefault();
      stopPainting();
      return;
    }
    if (e.key === 'ContextMenu' || e.key === 'F10' && e.shiftKey) {
      e.preventDefault();
      if (!input.studying && !cameraLocked()) $('buildTools').querySelector('[data-tool]:not([disabled])')?.focus();
      return;
    }
    if (e.key === 'Escape' && input.gesture?.kind === 'land') {
      e.preventDefault();
      cancelLandSelection();
      return;
    }
    if (['land', 'paint'].includes(input.gesture?.kind)) return;
    if (['+', '=', '-', '_', 'Home', '0'].includes(e.key)) {
      e.preventDefault();
      if (['Home', '0'].includes(e.key)) centreMap();else zoomMap(['+', '='].includes(e.key) ? 1.25 : .8);
      return;
    }
    if (input.studying) return;
    const r = Math.floor(input.keyboardIndex / N),
      c = input.keyboardIndex % N;
    const next = {
      ArrowUp: r > 0 ? input.keyboardIndex - N : input.keyboardIndex,
      ArrowDown: r < N - 1 ? input.keyboardIndex + N : input.keyboardIndex,
      ArrowLeft: c > 0 ? input.keyboardIndex - 1 : input.keyboardIndex,
      ArrowRight: c < N - 1 ? input.keyboardIndex + 1 : input.keyboardIndex
    };
    if (e.key in next) {
      e.preventDefault();
      const i = next[e.key];
      if (input.model.cells[i].owned || available(i)) {
        input.keyboardIndex = i;
        input.selected = buildingOwner(i);
        input.hover = null;
        render();
      }
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!cameraLocked()) {
        try { if (commands.activateBuilding?.(input.keyboardIndex)) return; } catch (err) { toast(err.message); return; }
      }
      if (input.paintTool === 'land' && !cameraLocked()) {
        try { if (available(input.keyboardIndex)) buyPlots([input.keyboardIndex]); }
        catch (err) { toast(err.message); }
        return;
      }
      if (input.paintTool && (!cameraLocked() || commands.tutorialPlacementAllowed?.())) {
        try { paintPlots(input.paintTool, [input.keyboardIndex]); }
        catch (err) { toast(err.message); }
        return;
      }
      if (available(input.keyboardIndex) && !input.paintTool && !cameraLocked()) {
        try {
          buyPlots([input.keyboardIndex]);
        } catch (err) {
          toast(err.message);
        }
        return;
      }
      input.selected = buildingOwner(input.keyboardIndex);
      render();
      (choosingTerrain() ? $('terrainPicker') : $('details')).querySelector('button')?.focus();
    }
  });
  document.querySelectorAll('[data-camera]').forEach(button => button.addEventListener('click', () => zoomMap(button.dataset.camera === 'in' ? 1.25 : .8)));
  $('controlsToggle').addEventListener?.('click', () => {
    const panel = $('controlsGuide'), button = $('controlsToggle');
    panel.hidden = !panel.hidden;
    $('controlsToggleLabel').textContent = panel.hidden ? 'Show controls' : 'Hide controls';
    button.setAttribute('aria-expanded', String(!panel.hidden));
    button.setAttribute('aria-label', panel.hidden ? 'Show mouse controls' : 'Hide mouse controls');
  });
  return {
    moveMapPointer,
    endMapPointer
  };
};
