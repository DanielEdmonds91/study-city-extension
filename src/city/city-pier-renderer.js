'use strict';

globalThis.StudyCityControllers ??= {};
globalThis.StudyCityControllers.cityPierRenderer = function ({
  N,
  Rules,
  ctx,
  getState,
  buildingAsset,
  assetBox,
  poly
}) {
  let pierGeometryCache = {
    signature: '',
    layout: {
      patches: [],
      edges: []
    }
  };
  function buildPierLayout(records) {
    const patches = [];
    for (const {
      i,
      b,
      pending
    } of records) {
      // Pending sprites include their approved partial platform and piles.
      // Only completed buildings participate in the continuous finished deck.
      if (pending) continue;
      const a = buildingAsset(getState().cells[i], b);
      if (!a.pier) continue;
      const ids = Rules.cellsFor(i, b),
        u = Math.min(...ids.map(j => j % N)) * 44,
        v = Math.min(...ids.map(j => Math.floor(j / N))) * 44,
        rect = assetBox(i, b),
        scale = rect.width / a.width;
      for (let [x, y, w, d] of a.pier.rects) {
        if (rect.flip) [x, y, w, d] = [y, x, d, w];
        patches.push({
          u: u + x * scale,
          v: v + y * scale,
          w: w * scale,
          d: d * scale,
          material: a.pier.material,
          alpha: pending ? .55 : 1
        });
      }
    }
    const starts = {
        u: new Map(),
        v: new Map()
      },
      ends = {
        u: new Map(),
        v: new Map()
      },
      edges = [];
    const insert = (map, k, p) => {
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(p);
    };
    for (const p of patches) {
      insert(starts.u, p.u, p);
      insert(ends.u, p.u + p.w, p);
      insert(starts.v, p.v, p);
      insert(ends.v, p.v + p.d, p);
    }
    for (const p of patches) for (const axis of ['u', 'v']) for (const front of [false, true]) {
      const at = axis === 'u' ? p.u + (front ? p.w : 0) : p.v + (front ? p.d : 0),
        low = axis === 'u' ? p.v : p.u,
        high = low + (axis === 'u' ? p.d : p.w);
      let spans = [[low, high]];
      for (const n of (front ? starts : ends)[axis].get(at) || []) {
        const lo = axis === 'u' ? n.v : n.u,
          hi = lo + (axis === 'u' ? n.d : n.w);
        spans = spans.flatMap(([a, b]) => hi <= a || lo >= b ? [[a, b]] : [[a, Math.min(b, lo)], [Math.max(a, hi), b]].filter(([x, y]) => y - x > .001));
      }
      for (const [low, high] of spans) edges.push({
        axis,
        at,
        low,
        high,
        front,
        material: p.material,
        alpha: p.alpha
      });
    }
    return {
      patches,
      edges
    };
  }
  function pierLayout() {
    const records = [];
    for (let i = 0; i < getState().cells.length; i++) {
      const c = getState().cells[i],
        b = c.pending || c.building;
      if (c.owned && c.terrain === 'water' && b) records.push({
        i,
        b,
        pending: !!c.pending
      });
    }
    const signature = JSON.stringify(records.map(({
      i,
      b,
      pending
    }) => [i, b.type, b.level, b.variant, b.plots, pending]));
    if (signature !== pierGeometryCache.signature) pierGeometryCache = {
      signature,
      layout: buildPierLayout(records)
    };
    return pierGeometryCache.layout;
  }
  function drawPiers() {
    const {
        patches,
        edges
      } = pierLayout(),
      p = (u, v, z) => [u - v, (u + v) / 2 - 22 - z];
    const colors = {
      concrete: ['#e1e5e5', '#c7ced0', '#939ea4'],
      wood: ['#ceb08a', '#ad8663', '#846348']
    };
    // Only exposed edges have slab faces and piles; adjoining buildings share
    // one surface with no duplicate posts or internal vertical walls.
    for (const e of edges.filter(e => e.front).sort((a, b) => a.at + a.low - b.at - b.low)) {
      const at = (along, inset = 0, z = 0) => e.axis === 'u' ? p(e.at - inset, along, z) : p(along, e.at - inset, z),
        c = colors[e.material];
      ctx.save();
      ctx.globalAlpha = e.alpha;
      for (let n = e.low + 4; n < e.high - 2; n += 22) {
        const u = e.axis === 'u' ? e.at - 5 : n - 2,
          v = e.axis === 'v' ? e.at - 5 : n - 2,
          s = e.material === 'concrete' ? 4 : 2;
        poly([p(u, v + s, -12), p(u + s, v + s, -12), p(u + s, v + s, 0), p(u, v + s, 0)], c[1]);
        poly([p(u + s, v, -12), p(u + s, v + s, -12), p(u + s, v + s, 0), p(u + s, v, 0)], c[2]);
      }
      poly([at(e.low, 0, 0), at(e.high, 0, 0), at(e.high, 0, 4), at(e.low, 0, 4)], c[e.axis === 'u' ? 2 : 1]);
      ctx.restore();
    }
    // Fill each material as a single canvas path to avoid antialiased tile gaps.
    for (const material of ['wood', 'concrete']) for (const alpha of [1, .55]) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (const a of patches) if (a.material === material && a.alpha === alpha) {
        const q = [p(a.u, a.v, 4), p(a.u + a.w, a.v, 4), p(a.u + a.w, a.v + a.d, 4), p(a.u, a.v + a.d, 4)];
        ctx.moveTo(...q[0]);
        for (const x of q.slice(1)) ctx.lineTo(...x);
        ctx.closePath();
      }
      ctx.fillStyle = colors[material][0];
      ctx.fill();
      ctx.restore();
    }
  }
  return {
    buildPierLayout,
    pierLayout,
    drawPiers
  };
};
