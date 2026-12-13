'use strict';

globalThis.StudyCityControllers ??= {};
globalThis.StudyCityControllers.cityConstruction = function ({
  N,
  Rules,
  MapData,
  TYPES,
  terrainNames,
  getState,
  getSelection,
  isStudying,
  startingBlank,
  randomVariant,
  render,
  toast,
  snapshot,
  onSelectionChanged,
  onTerrainChanged,
  onUpgradePlanned,
  onBuildingPlanned = () => {}
}) {
  function neighbours(i) {
    let r = Math.floor(i / N),
      c = i % N;
    return [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([a, b]) => a >= 0 && a < N && b >= 0 && b < N).map(([a, b]) => a * N + b);
  }
  function roadAccess(index, cells = getState().cells) {
    return Rules.road(Rules.cellsFor(index, cells[index].pending || cells[index].building), cells);
  }
  function hasBlockedPlans() {
    return getState().cells.some((c, i) => c.pending && !roadAccess(i));
  }
  function buildingOwner(i) {
    const owner = Rules.owner(i, getState().cells);
    return owner < 0 ? i : owner;
  }
  function available(i) {
    const cells = getState().cells;
    return !cells[i].owned && (neighbours(i).some(j => cells[j].owned) || i === MapData.start && !cells.some(c => c.owned));
  }
  function canAfford(cost) {
    return getState().infiniteBricks || getState().bricks >= cost;
  }
  function changeBricks(amount) {
    if (!getState().infiniteBricks) getState().bricks += amount;
  }
  function buildingCost(cell, type) {
    return TYPES[type].cost;
  }
  function occupiedPlots() {
    return new Set(getState().cells.flatMap((c, i) => c.pending || c.building ? Rules.reserved(i, c.pending || c.building) : []));
  }
  function paintEligible(index, type, occupied) {
    const c = getState().cells[index];
    return !!c && (occupied ? !occupied.has(index) : Rules.owner(index, getState().cells) < 0) && c.terrain !== 'blank' && c.terrain !== 'road';
  }
  function paintCandidates(indices, type, occupied = occupiedPlots()) {
    const cells = getState().cells;
    const eligible = [...new Set(indices)].filter(i => paintEligible(i, type, occupied));
    const remaining = new Set(eligible.filter(i => !cells[i].owned));
    const reachable = cells.flatMap((c, i) => c.owned ? [i] : []);
    if (!reachable.length && remaining.delete(MapData.start)) reachable.push(MapData.start);
    for (let k = 0; k < reachable.length; k++) for (const i of neighbours(reachable[k])) if (remaining.delete(i)) reachable.push(i);
    return eligible.filter(i => cells[i].owned || !remaining.has(i));
  }
  function placementCost(index, type) {
    return (getState().cells[index].owned ? 0 : MapData.plotCost) + (type === 'road' ? 0 : buildingCost(getState().cells[index], type));
  }
  function demolitionSelection(indices, {releaseRoadPlots = true} = {}) {
    const owners = new Set(),
      roads = new Set(),
      byPlot = new Map();
    getState().cells.forEach((c, i) => {
      if (c.pending || c.building) for (const j of Rules.reserved(i, c.pending || c.building)) byPlot.set(j, i);
    });
    for (const i of indices) {
      const c = getState().cells[i];
      if (!c?.owned) continue;
      const owner = byPlot.get(i);
      if (owner !== undefined) owners.add(owner);else if (c.terrain === 'road') roads.add(i);
    }
    const plots = new Set(roads);
    // Road construction is free; refund the purchased plot when releasing it.
    // The free city origin remains owned and cannot generate a refund.
    const roadRefund = releaseRoadPlots ? [...roads].filter(i => i !== MapData.start).length * MapData.plotCost : 0;
    let refund = roadRefund;
    const next = getState().cells.map((c, i) => {
      if (owners.has(i)) {
        for (const j of Rules.reserved(i, c.pending || c.building)) plots.add(j);
        refund += Rules.refundable(c);
        return {
          ...c,
          building: null,
          pending: null
        };
      }
      return roads.has(i) ? {
        ...c,
        owned: releaseRoadPlots && i !== MapData.start ? false : c.owned,
        terrain: MapData.terrain(i)
      } : c;
    });
    const blocked = !releaseRoadPlots && getState().cells.some((c, i) => !owners.has(i) && (c.pending || c.building) && Rules.roadFootprints(i, c).some(ids => Rules.road(ids, getState().cells) && !Rules.road(ids, next)));
    return {
      owners: [...owners],
      roads: [...roads],
      plots: [...plots].sort((a, b) => a - b),
      refund,
      roadRefund,
      blocked
    };
  }
  function demolishPlots(indices) {
    if (isStudying()) throw Error('Wait for construction to finish');
    if (!Array.isArray(indices) || indices.some(i => !Number.isInteger(i) || i < 0 || i >= N * N)) throw Error('Choose valid plots');
    const d = demolitionSelection(indices);
    if (!d.plots.length) throw Error('Choose a building, plan or road.');
    if (d.blocked) throw Error('Keep a road beside remaining buildings.');
    for (const i of d.owners) {
      getState().cells[i].building = null;
      getState().cells[i].pending = null;
    }
    for (const i of d.roads) {
      getState().cells[i].terrain = MapData.terrain(i);
      if (i !== MapData.start) getState().cells[i].owned = false;
    }
    changeBricks(d.refund);
    onSelectionChanged({
      selected: null,
      hover: null,
      keyboardIndex: d.plots[0]
    });
    render();
    return snapshot();
  }
  function upgradeOptions(index) {
    const cell = getState().cells[index];
    if (!cell?.building || cell.pending) return [];
    const current = Rules.cellsFor(index, cell.building),
      minR = Math.min(...current.map(i => Math.floor(i / N))),
      maxR = Math.max(...current.map(i => Math.floor(i / N))),
      minC = Math.min(...current.map(i => i % N)),
      maxC = Math.max(...current.map(i => i % N));
    return Rules.upgradeOptions(index, cell.building.level + 1, getState().cells).map(plots => {
      const demolition = demolitionSelection(plots.filter(i => !current.includes(i)), {releaseRoadPlots: false}),
        cost = TYPES[cell.building.type].cost * cell.building.level;
      const direction = Math.min(...plots.map(i => Math.floor(i / N))) < minR ? 'north' : Math.max(...plots.map(i => Math.floor(i / N))) > maxR ? 'south' : Math.min(...plots.map(i => i % N)) < minC ? 'west' : 'east';
      return {
        index,
        plots,
        demolition,
        cost,
        net: cost - demolition.refund,
        direction
      };
    }).filter(o => !o.demolition.blocked && o.demolition.owners.every(i => Rules.replacementDepth(getState().cells[i].pending) < 8)).sort((a, b) => {
      // Empty land wins. Otherwise protect the highest-level neighbour first,
      // then the next highest, with a missing neighbour treated as level zero.
      // Pending construction counts at its planned level. Price never ranks plans.
      const levels = option => option.demolition.owners.map(i => {
        const c = getState().cells[i];
        return Math.max(c.building?.level || 0, c.pending?.level || 0);
      }).sort((x, y) => y - x);
      const left = levels(a), right = levels(b);
      for (let i = 0; i < Math.max(left.length, right.length); i++) {
        const difference = (left[i] || 0) - (right[i] || 0);
        if (difference) return difference;
      }
      const directions = ['north', 'south', 'west', 'east'];
      return directions.indexOf(a.direction) - directions.indexOf(b.direction);
    });
  }
  function paintPlots(type, indices) {
    if (isStudying()) throw Error('Wait for construction to finish');
    if (!(type in TYPES) && !['road', 'demolish'].includes(type)) throw Error('Choose a construction tool');
    if (!Array.isArray(indices) || indices.some(i => !Number.isInteger(i) || i < 0 || i >= N * N)) throw Error('Choose valid plots');
    if (type === 'demolish') return demolishPlots(indices);
    const occupied = occupiedPlots(),
      plots = paintCandidates(indices, type, occupied);
    if (!plots.length) throw Error('Choose empty plots connected to your city.');
    if (type === 'road' && !plots.every(i => Math.floor(i / N) === Math.floor(plots[0] / N)) && !plots.every(i => i % N === plots[0] % N)) throw Error('Roads must follow one straight row or column.');
    const cost = plots.reduce((sum, i) => sum + placementCost(i, type), 0);
    if (!canAfford(cost)) throw Error(`Not enough bricks. ${plots.length} plans cost ${cost} bricks.`);
    changeBricks(-cost);
    for (const i of plots) {
      const c = getState().cells[i];
      c.owned = true;
      if (type === 'road') c.terrain = 'road';else c.pending = {
        type,
        variant: randomVariant(c, type),
        level: 1,
        cost: buildingCost(c, type),
        clear: false,
        upgrade: false,
        plots: [i]
      };
    }
    onSelectionChanged({
      selected: null,
      hover: null,
      keyboardIndex: plots[0]
    });
    if (type in TYPES) onBuildingPlanned(plots);
    render();
    return snapshot();
  }
  function buyPlots(indices) {
    if (isStudying()) throw Error('Wait for construction to finish');
    if (!Array.isArray(indices) || !indices.length || indices.some(i => !Number.isInteger(i) || i < 0 || i >= N * N || getState().cells[i].owned)) throw Error('Select unowned plots');
    const plots = [...new Set(indices)],
      remaining = new Set(plots),
      reachable = getState().cells.flatMap((c, i) => c.owned ? [i] : []);
    if (!reachable.length && remaining.delete(MapData.start)) reachable.push(MapData.start);
    for (let k = 0; k < reachable.length; k++) for (const i of neighbours(reachable[k])) if (remaining.delete(i)) reachable.push(i);
    if (remaining.size) throw Error('Buy plots connected to your city');
    const cost = plots.length * MapData.plotCost;
    if (!canAfford(cost)) throw Error(`Not enough bricks. ${plots.length} plots cost ${cost} bricks.`);
    changeBricks(-cost);
    for (const i of plots) getState().cells[i].owned = true;
    onSelectionChanged({
      keyboardIndex: plots[0],
      selected: plots.length === 1 ? plots[0] : null,
      hover: null
    });
    render();
    return snapshot();
  }
  function chooseTerrain(terrain, index = getSelection().selected) {
    if (isStudying()) throw Error('Wait for construction to finish');
    const cell = getState().cells[index];
    if (!cell?.owned || Rules.owner(index, getState().cells) >= 0) throw Error('Choose an owned, empty plot');
    if (terrain === cell.terrain) return snapshot();
    if (terrain !== 'road' && !(cell.terrain === 'road' && terrain === MapData.terrain(index))) throw Error('Terrain is preset. Buy a plot to reveal it.');
    if (cell.terrain === 'road') {
      const next = getState().cells.map((c, i) => i === index ? {
        ...c,
        terrain
      } : c);
      if (getState().cells.some((c, i) => (c.building || c.pending) && Rules.roadFootprints(i, c).some(ids => Rules.road(ids, getState().cells) && !Rules.road(ids, next)))) throw Error('Keep a road beside every building.');
    }
    cell.terrain = terrain;
    onTerrainChanged();
    onSelectionChanged({
      keyboardIndex: index,
      selected: null,
      hover: null
    });
    render();
    return snapshot();
  }
  function act(action, index = getSelection().selected, type = getSelection().mode) {
    if (startingBlank()) throw Error('Choose your starting terrain first');
    if (isStudying()) throw Error('Wait for construction to finish');
    if (!Number.isInteger(index) || index < 0 || index >= N * N) throw Error('Select a valid plot');
    if (action !== 'buy' && action !== 'build') index = buildingOwner(index);
    const c = getState().cells[index];
    let cost = 0;
    if (action === 'buy') return buyPlots([index]);else if (action === 'build') {
      if (!(type in TYPES)) throw Error('Choose a building type');
      if (!c.owned || Rules.owner(index, getState().cells) >= 0) throw Error('Choose an owned, empty plot');
      if (c.terrain === 'blank') throw Error('Choose terrain first');
      if (c.terrain === 'road') throw Error('Buildings cannot sit on road terrain');
      cost = buildingCost(c, type);
      if (!canAfford(cost)) throw Error('Not enough bricks');
      changeBricks(-cost);
      c.pending = {
        type,
        variant: randomVariant(c, type),
        level: 1,
        cost,
        clear: false,
        upgrade: false,
        plots: [index]
      };
    } else if (action === 'upgrade') {
      if (!c.building || c.pending || c.building.level >= 3) throw Error('This upgrade is not available');
      const options = upgradeOptions(index),
        option = Array.isArray(type) ? options.find(o => o.plots.join(',') === [...type].sort((a, b) => a - b).join(',')) : options[0];
      if (!option) throw Error('Buy matching terrain beside this building and keep a road beside the larger footprint.');
      if (!canAfford(option.net)) throw Error('Not enough bricks after the demolition refund');
      const originals = option.demolition.owners.map(i => ({
        index: i,
        building: JSON.parse(JSON.stringify(getState().cells[i].building)),
        pending: JSON.parse(JSON.stringify(getState().cells[i].pending))
      }));
      for (const i of option.demolition.owners) {
        getState().cells[i].building = null;
        getState().cells[i].pending = null;
      }
      // Hold surplus until construction: Undo never depends on a refund already spent.
      const replacement = {
        originals,
        refund: option.demolition.refund,
        charged: Math.max(0, option.net),
        surplus: Math.max(0, -option.net)
      };
      changeBricks(-replacement.charged);
      cost = option.cost;
      c.pending = {
        type: c.building.type,
        variant: c.building.variant ?? 0,
        level: c.building.level + 1,
        cost,
        clear: false,
        upgrade: true,
        plots: option.plots,
        replacement
      };
      onUpgradePlanned();
    } else if (action === 'merge') throw Error('Use Upgrade to expand and clear neighbouring buildings in one action');else if (action === 'cancel') {
      if (!c.pending) throw Error('There is no construction to cancel');
      cost = c.pending.replacement?.charged ?? c.pending.cost;
      changeBricks(cost);
      for (const o of c.pending.replacement?.originals || []) {
        getState().cells[o.index].building = o.building;
        getState().cells[o.index].pending = o.pending;
      }
      if (c.pending.merge) getState().cells[c.pending.merge.index].building = c.pending.merge.building;
      c.pending = null;
    } else if (action === 'demolish') {
      if (c.terrain === 'road') return demolishPlots([index]);
      if (!c.owned || !c.building || c.pending) throw Error('Choose a completed building');
      changeBricks(c.building.paidBricks);
      c.building = null;
    } else throw Error('Unknown action');
    onSelectionChanged({
      selected: index,
      keyboardIndex: index
    });
    if (action === 'build' || action === 'upgrade') onBuildingPlanned([index]);
    render();
    return snapshot();
  }
  // Commit road-connected plans once, shared by timed and prototype study completion.
  function completePlans({indices = null, countStudyBlock = true} = {}) {
    const state = getState();
    let count = 0;
    for (const [index, cell] of state.cells.entries()) {
      const plan = cell.pending;
      if (!plan || indices && !indices.includes(index) || !roadAccess(index, state.cells)) continue;
      changeBricks(plan.replacement?.surplus || 0);
      cell.building = {
        type: plan.type,
        variant: plan.variant ?? 0,
        level: plan.level,
        paidBricks: (cell.building?.paidBricks || 0) + (plan.merge?.building.paidBricks || 0) + plan.cost,
        plots: plan.plots
      };
      cell.pending = null;
      count++;
    }
    if (countStudyBlock) state.blocks++;
    return count;
  }
  return {
    neighbours,
    roadAccess,
    hasBlockedPlans,
    buildingOwner,
    available,
    canAfford,
    changeBricks,
    buildingCost,
    occupiedPlots,
    paintEligible,
    paintCandidates,
    placementCost,
    demolitionSelection,
    demolishPlots,
    upgradeOptions,
    paintPlots,
    buyPlots,
    chooseTerrain,
    act,
    completePlans
  };
};
