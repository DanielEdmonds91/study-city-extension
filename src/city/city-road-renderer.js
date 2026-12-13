'use strict';

globalThis.StudyCityControllers ??= {};
globalThis.StudyCityControllers.cityRoadRenderer = function ({
  N,
  Rules,
  ctx,
  getState,
  poly
}) {
  // Match the approved city illustration everywhere the playable city draws a road.
  // Expose this palette so joined fills and placement previews cannot drift apart.
  const palette = Object.freeze({
    surface: '#adb2aa',
    edge: '#99a394',
    marking: '#c2c8be',
    markingWidth: .75
  });
  function roadSurface(index, p, D) {
    poly(D, palette.surface);
    const r = Math.floor(index / N),
      c = index % N,
      adjacent = [r > 0 ? index - N : null, c < N - 1 ? index + 1 : null, r < N - 1 ? index + N : null, c > 0 ? index - 1 : null];
    ctx.strokeStyle = palette.edge;
    ctx.lineWidth = 1;
    for (let d = 0; d < 4; d++) if (adjacent[d] === null || !getState().cells[adjacent[d]].owned || getState().cells[adjacent[d]].terrain !== 'road') {
      ctx.beginPath();
      ctx.moveTo(...D[d]);
      ctx.lineTo(...D[(d + 1) % 4]);
      ctx.stroke();
    }
  }
  function roadMarkings(index, p, wide) {
    if (wide?.corner) return;
    const vectors = [[22, -11], [22, 11], [-22, 11], [-22, -11]],
      directions = wide ? wide.axis === 'c' ? [1, 3] : [0, 2] : Rules.roadDirections(index, getState().cells);
    const r = Math.floor(index / N),
      c = index % N,
      adjacent = [r > 0 ? index - N : null, c < N - 1 ? index + 1 : null, r < N - 1 ? index + N : null, c > 0 ? index - 1 : null];
    const connected = d => adjacent[d] !== null && getState().cells[adjacent[d]].owned && getState().cells[adjacent[d]].terrain === 'road';
    // Markings stop before a capped sidewalk, but meet connected roads exactly.
    const tip = d => {
      const [dx, dy] = vectors[d],
        scale = connected(d) ? 1 : (22 - Rules.sidewalkWidth) / 22;
      return [p.x + dx * scale, p.y + dy * scale];
    };
    ctx.save();
    ctx.strokeStyle = palette.marking;
    ctx.lineWidth = palette.markingWidth;
    ctx.setLineDash([5, 4]);
    if (wide) {
      ctx.beginPath();
      ctx.moveTo(...tip(directions[1]));
      ctx.lineTo(...tip(directions[0]));
      ctx.stroke();
    } else for (const d of directions) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(...tip(d));
      ctx.stroke();
    }
    if (!directions.length) {
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 12, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (wide?.side === 0) {
      const a = wide.axis === 'c' ? [p.x - 44, p.y] : [p.x + 44, p.y],
        b = [p.x, p.y + 22],
        offset = wide.axis === 'c' ? [1, -.5] : [1, .5],
        delta = [(b[0] - a[0]) * Rules.sidewalkWidth / 44, (b[1] - a[1]) * Rules.sidewalkWidth / 44];
      if (!connected(wide.axis === 'c' ? 3 : 0)) {
        a[0] += delta[0];
        a[1] += delta[1];
      }
      if (!connected(wide.axis === 'c' ? 1 : 2)) {
        b[0] -= delta[0];
        b[1] -= delta[1];
      }
      ctx.strokeStyle = palette.marking;
      ctx.lineWidth = palette.markingWidth;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(a[0] + offset[0] * side, a[1] + offset[1] * side);
        ctx.lineTo(b[0] + offset[0] * side, b[1] + offset[1] * side);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  function roadCornerMarkings(corner) {
    if (corner.kind !== 'bend') return;
    const east = corner.ports.includes(1),
      south = corner.ports.includes(2),
      k = .5522847498;
    const point = (u, v) => {
      u = corner.c * 44 + (east ? 88 - u : u);
      v = corner.r * 44 + (south ? 88 - v : v);
      return [u - v, (u + v) / 2 - 22];
    };
    const curve = radius => {
      ctx.beginPath();
      ctx.moveTo(...point(radius, 0));
      ctx.bezierCurveTo(...point(radius, k * radius), ...point(k * radius, radius), ...point(0, radius));
      ctx.stroke();
    };
    ctx.save();
    ctx.strokeStyle = palette.marking;
    ctx.lineWidth = palette.markingWidth;
    ctx.setLineDash([5, 4]);
    for (const radius of [22, 66]) curve(radius);
    ctx.setLineDash([]);
    ctx.strokeStyle = palette.marking;
    ctx.lineWidth = palette.markingWidth;
    for (const radius of [43, 45]) curve(radius);
    ctx.restore();
  }
  function drawRoadSidewalks() {
    const {
        bands,
        curbs
      } = Rules.roadSidewalks(getState().cells),
      point = (u, v) => [u - v, (u + v) / 2 - 22];
    ctx.save();
    ctx.beginPath();
    for (const {
      u,
      v,
      w,
      d
    } of bands) {
      ctx.moveTo(...point(u, v));
      ctx.lineTo(...point(u + w, v));
      ctx.lineTo(...point(u + w, v + d));
      ctx.lineTo(...point(u, v + d));
      ctx.closePath();
    }
    ctx.fillStyle = '#d6dbd5';
    ctx.fill();
    ctx.strokeStyle = '#a4ada5';
    ctx.lineWidth = .8;
    ctx.setLineDash([]);
    ctx.beginPath();
    for (const [a, b] of curbs) {
      ctx.moveTo(...point(...a));
      ctx.lineTo(...point(...b));
    }
    ctx.stroke();
    ctx.restore();
  }
  return {
    palette,
    roadSurface,
    roadMarkings,
    roadCornerMarkings,
    drawRoadSidewalks
  };
};
