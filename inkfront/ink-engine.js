
(() => {
  'use strict';
 
  const HALF = 4.2;
  const DIAMOND = HALF * 2.04;
  const BRUSH = { thin: 7, wide: 15 };
  const COLORS = {
    black: ['#a2a9b0', '#596775', '#17222d'],
    red: ['#e8a2a2', '#c94747', '#c94747']
  };
  const NEIGHBORS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
 
  function latticeToWorld(u, v) {
    return { x: (u + v) * HALF, y: (u - v) * HALF };
  }
 
  function stampCellCount(radius) {
    const reach = radius + HALF * 0.45;
    const span = Math.ceil(reach / HALF) + 2;
    let count = 0;
    for (let u = -span; u <= span; u += 1) {
      for (let v = -span; v <= span; v += 1) {
        const p = latticeToWorld(u, v);
        if (Math.hypot(p.x, p.y) <= reach) count += 1;
      }
    }
    return count;
  }
 
  const MIN_STABLE_DENSITY_CELLS = stampCellCount(BRUSH.thin);
 
  class InkEngine {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.ink = 'black';
      this.size = 'thin';
      this.cells = new Map();
      this.activeKeys = new Set();
      this.activePoints = [];
      this.listeners = new Set();
      this.homeArea = options.homeArea ?? null;
      this.inkCapacity = Number.isFinite(options.inkCapacity)
        ? Math.max(0, Math.floor(options.inkCapacity))
        : Infinity;
      this.inkRemaining = this.inkCapacity;
 
      this.dirtyKeys = new Set();
      this.touched = new Set();
      this.last = null;
      this.stroke = null;
      this.networkRevision = 0;
      this.lastNetworkUpdate = {
        revision: 0,
        fullTopologyRebuild: true,
        topologyChanged: true,
        densityChanged: true,
        addedCells: [],
        activatedCells: [],
        densityChangedCells: []
      };
    }
 
    setInk(ink) {
      if (COLORS[ink]) this.ink = ink;
    }
 
    setSize(size) {
      if (BRUSH[size]) this.size = size;
    }
 
    getBrushRadius() {
      return BRUSH[this.size];
    }
 
    getStampReach() {
      return this.getBrushRadius() + HALF * 0.45;
    }
 
    hasInk(amount = 1) {
      return this.inkRemaining === Infinity || this.inkRemaining >= amount;
    }
 
    consumeInk(amount = 1) {
      if (this.inkRemaining === Infinity) return true;
      if (this.inkRemaining < amount) return false;
      this.inkRemaining -= amount;
      return true;
    }
 
    refundInk(amount = 1) {
      if (this.inkRemaining === Infinity) return;
      this.inkRemaining = Math.min(this.inkCapacity, this.inkRemaining + amount);
    }
 
    addInk(amount = 0) {
      if (!Number.isFinite(this.inkCapacity)) return 0;
      const requested = Math.max(0, Number(amount) || 0);
      const before = this.inkRemaining;
      this.inkRemaining = Math.min(this.inkCapacity, this.inkRemaining + requested);
      const added = this.inkRemaining - before;
      if (added > 0) this.notify('resource', { resourceChanged: true });
      return added;
    }
 
    refillInk() {
      if (this.inkRemaining === this.inkCapacity) return;
      this.inkRemaining = this.inkCapacity;
      this.notify('resource', { resourceChanged: true });
    }
 
    setHomeArea(homeArea) {
      this.homeArea = homeArea;
      this.refreshConnectivity(false);
      const update = this.setNetworkUpdate({
        topologyChanged: true,
        densityChanged: false,
        fullTopologyRebuild: true,
        addedCells: [],
        activatedCells: [],
        densityChangedCells: []
      });
      this.notify('topology', update);
    }
 
    onChange(listener) {
      this.listeners.add(listener);
      listener(this.snapshot(), {
        type: 'init',
        topologyChanged: true,
        densityChanged: true,
        visualChanged: true,
        resourceChanged: true,
        fullTopologyRebuild: true
      });
      return () => this.listeners.delete(listener);
    }
 
    snapshot() {
      return {
        activeKeys: this.activeKeys,
        activePoints: this.activePoints,
        cellCount: this.cells.size,
        activeCount: this.activeKeys.size,
        inkCapacity: this.inkCapacity,
        inkRemaining: this.inkRemaining
      };
    }
 
    getInkPoints() {
      return [...this.cells.values()];
    }
 
    getNavigationSnapshot() {
      return this.activePoints;
    }
 
    getNetworkUpdate() {
      return this.lastNetworkUpdate;
    }
 
    setNetworkUpdate(detail = {}) {
      this.networkRevision += 1;
      this.lastNetworkUpdate = { revision: this.networkRevision, ...detail };
      return this.lastNetworkUpdate;
    }
 
    notify(type = 'state', detail = {}) {
      const state = this.snapshot();
      const event = { type, ...detail };
      for (const listener of this.listeners) listener(state, event);
    }
 
    key(u, v) {
      return `${u},${v}`;
    }
 
    latticeToWorld(u, v) {
      return latticeToWorld(u, v);
    }
 
    worldToLattice(x, y) {
      return { u: (x + y) / (2 * HALF), v: (x - y) / (2 * HALF) };
    }
 
    diamond(x, y, size = DIAMOND) {
      const h = size / 2;
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.moveTo(x, y - h);
      ctx.lineTo(x + h, y);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x - h, y);
      ctx.closePath();
    }
 
    drawCell(key) {
      const val = this.cells.get(key);
      if (!val) return;
      this.ctx.fillStyle = COLORS[val.ink][val.d - 1];
      this.diamond(val.x, val.y);
      this.ctx.fill();
    }
 
    markDirty(key) {
      this.dirtyKeys.add(key);
    }
 
    renderDirty() {
      if (!this.dirtyKeys.size) return;
      for (const key of this.dirtyKeys) this.drawCell(key);
      this.dirtyKeys.clear();
    }
 
    render() {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      for (const key of this.cells.keys()) this.drawCell(key);
      this.dirtyKeys.clear();
    }
 
    pointToHomeDistance(point) {
      const area = this.homeArea;
      if (!area) return Infinity;
      const x = Math.max(area.left, Math.min(area.right, point.x));
      const y = Math.max(area.top, Math.min(area.bottom, point.y));
      return Math.hypot(point.x - x, point.y - y);
    }
 
    touchesHome(point) {
      const area = this.homeArea;
      if (!area) return false;
      const pad = area.pad ?? 0;
      return point.x >= area.left - pad && point.x <= area.right + pad &&
        point.y >= area.top - pad && point.y <= area.bottom + pad;
    }
 
    nearestActivePoint(point, maxDistance = Infinity) {
      let nearest = null;
      let nearestDistance = maxDistance;
      for (const activePoint of this.activePoints) {
        const distance = Math.hypot(activePoint.x - point.x, activePoint.y - point.y);
        if (distance > nearestDistance) continue;
        nearest = activePoint;
        nearestDistance = distance;
      }
      return nearest ? { point: { x: nearest.x, y: nearest.y }, distance: nearestDistance } : null;
    }
 
    canStartStroke(point) {
      if (!this.hasInk()) return false;
      const reach = this.getStampReach();
      if (this.pointToHomeDistance(point) <= reach) return true;
      return Boolean(this.nearestActivePoint(point, reach));
    }
 
    refreshConnectivity(shouldNotify = true) {
      const active = new Set();
      const queue = [];
 
      for (const [key, cell] of this.cells) {
        if (!this.touchesHome(cell)) continue;
        active.add(key);
        queue.push(cell);
      }
 
      for (let index = 0; index < queue.length; index += 1) {
        const cell = queue[index];
        for (const [du, dv] of NEIGHBORS) {
          const nextKey = this.key(cell.u + du, cell.v + dv);
          if (active.has(nextKey)) continue;
          const next = this.cells.get(nextKey);
          if (!next) continue;
          active.add(nextKey);
          queue.push(next);
        }
      }
 
      this.activeKeys = active;
      this.activePoints = [...active]
        .map(key => this.cells.get(key))
        .filter(Boolean);
      if (shouldNotify) {
        const update = this.setNetworkUpdate({
          topologyChanged: true,
          densityChanged: false,
          fullTopologyRebuild: true,
          addedCells: [],
          activatedCells: [],
          densityChangedCells: []
        });
        this.notify('topology', update);
      }
    }
 
    expandConnectivityFrom(keys) {
      if (!keys?.length) return [];
 
      const queue = [];
      const activated = [];
      const enqueue = cell => {
        if (!cell || this.activeKeys.has(cell.key)) return;
        this.activeKeys.add(cell.key);
        queue.push(cell);
        activated.push(cell);
      };
 
      for (const key of keys) {
        const cell = this.cells.get(key);
        if (!cell || this.activeKeys.has(key)) continue;
 
        let connected = this.touchesHome(cell);
        if (!connected) {
          for (const [du, dv] of NEIGHBORS) {
            if (this.activeKeys.has(this.key(cell.u + du, cell.v + dv))) {
              connected = true;
              break;
            }
          }
        }
        if (connected) enqueue(cell);
      }
 
      for (let index = 0; index < queue.length; index += 1) {
        const cell = queue[index];
        for (const [du, dv] of NEIGHBORS) {
          const nextKey = this.key(cell.u + du, cell.v + dv);
          if (this.activeKeys.has(nextKey)) continue;
          enqueue(this.cells.get(nextKey));
        }
      }
 
      if (activated.length) this.activePoints = this.activePoints.concat(activated);
      return activated;
    }
 
    coveredCells(x, y, radius = this.getBrushRadius()) {
      const reach = radius + HALF * 0.45;
      const center = this.worldToLattice(x, y);
      const span = Math.ceil(reach / HALF) + 2;
      const u0 = Math.round(center.u);
      const v0 = Math.round(center.v);
      const covered = [];
 
      for (let u = u0 - span; u <= u0 + span; u += 1) {
        for (let v = v0 - span; v <= v0 + span; v += 1) {
          const p = this.latticeToWorld(u, v);
          if (Math.hypot(p.x - x, p.y - y) <= reach) {
            covered.push({ u, v, x: p.x, y: p.y, key: this.key(u, v) });
          }
        }
      }
      return covered;
    }
 
    rememberOriginal(key, current) {
      if (!this.stroke || this.stroke.original.has(key) || !current) return;
      this.stroke.original.set(key, {
        ink: current.ink,
        d: current.d,
        createdAt: current.createdAt ?? 0
      });
    }
 
    existedAtStrokeStart(key, current = this.cells.get(key)) {
      return Boolean(this.stroke && current && !this.stroke.newKeys.has(key));
    }
 
    touchCell(cell) {
      if (!this.stroke || this.touched.has(cell.key)) return false;
      this.touched.add(cell.key);
 
      const current = this.cells.get(cell.key);
      const existedAtStart = this.existedAtStrokeStart(cell.key, current);
 
      if (!existedAtStart) {
        if (current || !this.consumeInk()) return false;
        this.cells.set(cell.key, {
          key: cell.key,
          u: cell.u,
          v: cell.v,
          x: cell.x,
          y: cell.y,
          ink: this.ink,
          d: 1,
          createdAt: performance.now()
        });
        this.stroke.newKeys.add(cell.key);
        this.markDirty(cell.key);
        return true;
      }
 
      this.rememberOriginal(cell.key, current);
      if (current.ink !== this.ink) return false;
      const maxDensity = this.ink === 'black' ? 3 : 2;
      if (current.d >= maxDensity || !this.consumeInk()) return false;
 
      current.d += 1;
      this.stroke.increasedKeys.add(cell.key);
      this.markDirty(cell.key);
      return false;
    }
 
    recordStampOriginals(covered) {
      if (!this.stroke) return;
      const originalKeys = [];
      for (const cell of covered) {
        const current = this.cells.get(cell.key);
        if (this.existedAtStrokeStart(cell.key, current)) originalKeys.push(cell.key);
      }
      if (!this.stroke.firstOriginalKeys) this.stroke.firstOriginalKeys = originalKeys;
      this.stroke.lastOriginalKeys = originalKeys;
      if (!originalKeys.length) this.stroke.hasBlankStamp = true;
    }
 
    stamp(x, y) {
      if (!this.stroke) return false;
      const covered = this.coveredCells(x, y);
      this.recordStampOriginals(covered);
 
      let topologyChanged = false;
      for (const cell of covered) {
        topologyChanged = this.touchCell(cell) || topologyChanged;
      }
      return topologyChanged;
    }
 
    segment(a, b) {
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      const step = HALF * 0.75;
      const count = Math.max(1, Math.ceil(distance / step));
      let topologyChanged = false;
 
      for (let i = 1; i <= count; i += 1) {
        const t = i / count;
        topologyChanged = this.stamp(
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t
        ) || topologyChanged;
      }
      return topologyChanged;
    }
 
    notifyResourceIfChanged(before) {
      if (this.inkRemaining !== before) {
        this.notify('resource', { resourceChanged: true });
      }
    }
 
    beginStroke(point) {
      if (!this.hasInk()) return;
      this.touched = new Set();
      this.last = point;
      this.stroke = {
        original: new Map(),
        increasedKeys: new Set(),
        newKeys: new Set(),
        firstOriginalKeys: null,
        lastOriginalKeys: [],
        hasBlankStamp: false,
        resourceStart: this.inkRemaining
      };
 
      const before = this.inkRemaining;
      this.stamp(point.x, point.y);
      this.renderDirty();
      this.notifyResourceIfChanged(before);
    }
 
    extendStroke(point) {
      if (!this.last || !this.stroke) return;
      const before = this.inkRemaining;
      this.segment(this.last, point);
      this.last = point;
      this.renderDirty();
      this.notifyResourceIfChanged(before);
    }
 
    restoreOriginal(key) {
      if (!this.stroke) return;
      const original = this.stroke.original.get(key);
      const current = this.cells.get(key);
      if (!original || !current) return;
      if (current.ink === original.ink && current.d !== original.d) {
        this.refundInk(Math.abs(current.d - original.d));
      }
      current.ink = original.ink;
      current.d = original.d;
      current.createdAt = original.createdAt ?? 0;
      this.markDirty(key);
    }
 
    protectConnectionEnds() {
      if (!this.stroke || !this.stroke.hasBlankStamp) return;
      const protectedKeys = new Set([
        ...(this.stroke.firstOriginalKeys ?? []),
        ...this.stroke.lastOriginalKeys
      ]);
 
      for (const key of protectedKeys) {
        if (!this.stroke.increasedKeys.has(key)) continue;
        const original = this.stroke.original.get(key);
        const current = this.cells.get(key);
        // Connection-end protection is only for same-color density raises.
        // Do not undo Stage 3 black -> red repainting at stroke endpoints.
        if (!original || !current || current.ink !== original.ink) continue;
        this.restoreOriginal(key);
      }
    }
 
    densityRegion(startKey, level, ink, visited) {
      const region = [];
      const queue = [startKey];
      visited.add(startKey);
 
      for (let index = 0; index < queue.length; index += 1) {
        const key = queue[index];
        const cell = this.cells.get(key);
        if (!cell || cell.ink !== ink || cell.d < level) continue;
        region.push(key);
 
        for (const [du, dv] of NEIGHBORS) {
          const nextKey = this.key(cell.u + du, cell.v + dv);
          if (visited.has(nextKey)) continue;
          const next = this.cells.get(nextKey);
          if (!next || next.ink !== ink || next.d < level) continue;
          visited.add(nextKey);
          queue.push(nextKey);
        }
      }
      return region;
    }
 
    cleanupSmallDensityRaises() {
      if (!this.stroke) return;
 
      for (let level = 3; level >= 2; level -= 1) {
        const candidates = new Set();
        for (const key of this.stroke.increasedKeys) {
          const original = this.stroke.original.get(key);
          const current = this.cells.get(key);
          if (!original || !current) continue;
          if (current.ink !== original.ink) continue;
          if (current.d === level && original.d === level - 1) candidates.add(key);
        }
 
        const visited = new Set();
        for (const key of candidates) {
          if (visited.has(key)) continue;
          const current = this.cells.get(key);
          if (!current) continue;
          const region = this.densityRegion(key, level, current.ink, visited);
          if (region.length > MIN_STABLE_DENSITY_CELLS) continue;
 
          for (const regionKey of region) {
            if (candidates.has(regionKey)) this.restoreOriginal(regionKey);
          }
        }
      }
    }
 
    committedDensityCells() {
      if (!this.stroke) return [];
      const changed = [];
      for (const key of this.stroke.increasedKeys) {
        const original = this.stroke.original.get(key);
        const current = this.cells.get(key);
        if (!original || !current) continue;
        if (current.ink !== original.ink || current.d !== original.d) changed.push(current);
      }
      return changed;
    }
 
    endStroke() {
      if (!this.stroke) {
        this.last = null;
        this.touched = new Set();
        return;
      }
 
      this.protectConnectionEnds();
      this.cleanupSmallDensityRaises();
 
      const addedKeys = [...this.stroke.newKeys];
      const addedCells = addedKeys.map(key => this.cells.get(key)).filter(Boolean);
      const densityChangedCells = this.committedDensityCells();
      const topologyChanged = addedCells.length > 0;
      const densityChanged = densityChangedCells.length > 0;
      const resourceChanged = this.inkRemaining !== this.stroke.resourceStart;
 
      this.renderDirty();
      const activatedCells = topologyChanged ? this.expandConnectivityFrom(addedKeys) : [];
      const update = this.setNetworkUpdate({
        topologyChanged,
        densityChanged,
        visualChanged: topologyChanged || densityChanged,
        resourceChanged,
        addedCells,
        activatedCells,
        densityChangedCells,
        fullTopologyRebuild: false
      });
      this.notify('commit', update);
 
      this.last = null;
      this.touched = new Set();
      this.stroke = null;
    }
 
    clearAll() {
      this.cells.clear();
      this.activeKeys = new Set();
      this.activePoints = [];
      this.dirtyKeys.clear();
      this.touched = new Set();
      this.last = null;
      this.stroke = null;
      this.inkRemaining = this.inkCapacity;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      const update = this.setNetworkUpdate({
        topologyChanged: true,
        densityChanged: true,
        visualChanged: true,
        resourceChanged: true,
        fullTopologyRebuild: true,
        addedCells: [],
        activatedCells: [],
        densityChangedCells: []
      });
      this.notify('reset', update);
    }
 
    removeCell(u, v) {
      const key = this.key(u, v);
      const removed = this.cells.delete(key);
      if (!removed) return false;
      this.dirtyKeys.delete(key);
      this.render();
      this.refreshConnectivity(false);
      const update = this.setNetworkUpdate({
        topologyChanged: true,
        densityChanged: false,
        visualChanged: true,
        fullTopologyRebuild: true,
        removedKeys: [key],
        addedCells: [],
        activatedCells: [],
        densityChangedCells: []
      });
      this.notify('topology', update);
      return true;
    }
  }
 
  window.InkEngine = InkEngine;
})();
