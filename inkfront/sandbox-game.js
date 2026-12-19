
(() => {
  'use strict';
 
  const NEIGHBORS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const TAU = Math.PI * 2;
 
  // Shared movement defaults. Stage-specific rules live outside this base class.
  const CONFIG = {
    initialUnits: 3,
    unitSpeed: 48,
 
    // A newly painted route steers only nearby units. It never rolls a follow chance.
    freshRouteMs: 5200,
    freshRouteBuildWindowMs: 1800,
    freshTipWindowMs: 180,
    freshInfluenceRadius: 125,
    freshMaxSteer: 0.52,
 
    // Units keep a broad heading, with smooth irregular wandering around it.
    wanderMinIntervalMs: 260,
    wanderMaxIntervalMs: 760,
    wanderMaxAngle: 0.95,
    wanderEase: 0.34,
    headingAdapt: 0.20
  };
 
  function normalizeAngle(angle) {
    let value = angle % TAU;
    if (value > Math.PI) value -= TAU;
    if (value < -Math.PI) value += TAU;
    return value;
  }
 
  function blendAngle(from, to, amount) {
    return normalizeAngle(from + normalizeAngle(to - from) * amount);
  }
 
  class SandboxGame {
    constructor(options) {
      this.engine = options.engine;
      this.unitLayer = options.unitLayer;
      this.outpost = options.outpost;
      this.enemyBase = options.enemyBase;
      this.counts = options.counts;
      this.currentButton = options.currentButton;
      this.home = options.home;
      this.outpostPoint = options.outpostPoint;
      this.enemyBasePoint = options.enemyBasePoint;
 
      this.nav = new Map();
      this.units = [];
      this.freshRouteCells = [];
      this.freshTip = null;
      this.freshUntil = 0;
      this.paused = false;
      this.running = false;
      this.lastFrameAt = 0;
      this.enemyCommitted = 0;
      this.enemyCaptured = false;
      this.networkRevision = -1;
      this.resetDensity3Index();
    }
 
    key(u, v) {
      return `${u},${v}`;
    }
 
    occupiedUnits() {
      return this.units.length + this.enemyCommitted;
    }
 
    initialUnitCount() {
      const configured = Number(window.__INKFRONT_RUNTIME_CONFIG?.initialUnits);
      return Number.isFinite(configured)
        ? Math.max(0, Math.floor(configured))
        : CONFIG.initialUnits;
    }
 
    maxUnitCount() {
      const configured = Number(window.__INKFRONT_RUNTIME_CONFIG?.maxUnits);
      return Number.isFinite(configured)
        ? Math.max(0, Math.floor(configured))
        : Infinity;
    }
 
    neighborsOf(cell) {
      const result = [];
      for (const [du, dv] of NEIGHBORS) {
        const next = this.nav.get(this.key(cell.u + du, cell.v + dv));
        if (next) result.push(next);
      }
      return result;
    }
 
    reconcileUnitsWithNav() {
      for (const unit of this.units) {
        if (!unit.key || this.nav.has(unit.key)) continue;
        unit.key = null;
        unit.nextKey = null;
        unit.previousKey = null;
        unit.progress = 0;
        unit.x = this.home.x;
        unit.y = this.home.y;
      }
    }
 
    syncNetwork(forceFull = false) {
      const update = this.engine.getNetworkUpdate?.() ?? null;
      if (!forceFull && update && update.revision === this.networkRevision) return;
 
      const canApplyDelta = !forceFull && update && !update.fullTopologyRebuild &&
        update.revision === this.networkRevision + 1;
      if (canApplyDelta) {
        this.applyNetworkDelta(update);
        this.networkRevision = update.revision;
        return;
      }
 
      const cells = this.engine.getNavigationSnapshot();
      this.nav = new Map(cells.map(cell => [cell.key, cell]));
      this.rebuildFreshRoute(cells);
      this.rebuildSpawnZones(cells);
      this.reconcileUnitsWithNav();
      if (update) this.networkRevision = update.revision;
    }
 
    applyNetworkDelta(event = {}) {
      const activatedCells = event.activatedCells ?? [];
      for (const cell of activatedCells) {
        if (cell?.key) this.nav.set(cell.key, cell);
      }
 
      if (activatedCells.length) this.updateFreshRoute(activatedCells);
 
      const densityCandidates = new Map();
      for (const cell of activatedCells) {
        if (cell?.key) densityCandidates.set(cell.key, cell);
      }
      for (const cell of event.densityChangedCells ?? []) {
        if (cell?.key && this.nav.has(cell.key)) densityCandidates.set(cell.key, cell);
      }
      for (const cell of densityCandidates.values()) this.addDensity3Cell(cell);
    }
 
    rebuildFreshRoute(cells) {
      this.freshRouteCells = [];
      this.freshTip = null;
      if (!cells.length) {
        this.freshUntil = 0;
        return;
      }
 
      let latestCreatedAt = 0;
      for (const cell of cells) latestCreatedAt = Math.max(latestCreatedAt, cell.createdAt || 0);
      if (!latestCreatedAt) {
        this.freshUntil = 0;
        return;
      }
 
      this.freshRouteCells = cells.filter(cell =>
        cell.createdAt && latestCreatedAt - cell.createdAt <= CONFIG.freshRouteBuildWindowMs
      );
      this.refreshFreshTip(latestCreatedAt);
    }
 
    updateFreshRoute(cells) {
      let latestCreatedAt = 0;
      for (const cell of cells) latestCreatedAt = Math.max(latestCreatedAt, cell.createdAt || 0);
      if (!latestCreatedAt) return;
 
      const cutoff = latestCreatedAt - CONFIG.freshRouteBuildWindowMs;
      const recent = new Map();
      for (const cell of this.freshRouteCells) {
        if (!cell?.key || !this.nav.has(cell.key)) continue;
        if (!cell.createdAt || cell.createdAt < cutoff) continue;
        recent.set(cell.key, cell);
      }
      for (const cell of cells) {
        if (!cell?.key || !this.nav.has(cell.key)) continue;
        if (!cell.createdAt || cell.createdAt < cutoff) continue;
        recent.set(cell.key, cell);
      }
 
      this.freshRouteCells = [...recent.values()];
      this.refreshFreshTip(latestCreatedAt);
    }
 
    refreshFreshTip(latestCreatedAt) {
      this.freshUntil = latestCreatedAt + CONFIG.freshRouteMs;
      this.freshTip = null;
 
      const tipCells = this.freshRouteCells.filter(cell =>
        latestCreatedAt - cell.createdAt <= CONFIG.freshTipWindowMs
      );
      if (!tipCells.length) return;
 
      let x = 0;
      let y = 0;
      for (const cell of tipCells) {
        x += cell.x;
        y += cell.y;
      }
      this.freshTip = { x: x / tipCells.length, y: y / tipCells.length };
    }
 
    resetDensity3Index() {
      this.density3Keys = new Set();
      this.density3Parent = new Map();
      this.density3Size = new Map();
      this.density3Members = new Map();
      this.density3Roots = new Set();
    }
 
    findDensity3Root(key) {
      let root = this.density3Parent.get(key);
      if (!root) return null;
      while (root !== this.density3Parent.get(root)) {
        root = this.density3Parent.get(root);
      }
 
      let current = key;
      while (current !== root) {
        const parent = this.density3Parent.get(current);
        this.density3Parent.set(current, root);
        current = parent;
      }
      return root;
    }
 
    unionDensity3(a, b) {
      let rootA = this.findDensity3Root(a);
      let rootB = this.findDensity3Root(b);
      if (!rootA || !rootB || rootA === rootB) return rootA;
 
      let sizeA = this.density3Size.get(rootA) ?? 1;
      let sizeB = this.density3Size.get(rootB) ?? 1;
      if (sizeA < sizeB) {
        [rootA, rootB] = [rootB, rootA];
        [sizeA, sizeB] = [sizeB, sizeA];
      }
 
      this.density3Parent.set(rootB, rootA);
      this.density3Size.set(rootA, sizeA + sizeB);
      this.density3Size.delete(rootB);
 
      const target = this.density3Members.get(rootA) ?? [];
      const source = this.density3Members.get(rootB) ?? [];
      for (const key of source) target.push(key);
      this.density3Members.set(rootA, target);
      this.density3Members.delete(rootB);
      this.density3Roots.delete(rootB);
      return rootA;
    }
 
    addDensity3Cell(cell) {
      if (!cell?.key || !this.nav.has(cell.key)) return;
      if (cell.ink !== 'black' || cell.d < 3) return;
      if (this.density3Keys.has(cell.key)) return;
 
      this.density3Keys.add(cell.key);
      this.density3Parent.set(cell.key, cell.key);
      this.density3Size.set(cell.key, 1);
      this.density3Members.set(cell.key, [cell.key]);
      this.density3Roots.add(cell.key);
 
      for (const [du, dv] of NEIGHBORS) {
        const nextKey = this.key(cell.u + du, cell.v + dv);
        if (this.density3Keys.has(nextKey)) this.unionDensity3(cell.key, nextKey);
      }
    }
 
    rebuildSpawnZones(cells) {
      this.resetDensity3Index();
      for (const cell of cells) this.addDensity3Cell(cell);
    }
 
    resetObjectives() {
      this.enemyCommitted = 0;
      this.enemyCaptured = false;
    }
 
    updateEnemyState() {}
 
    commitUnitToEnemy(unit) {
      if (this.enemyCaptured) return false;
      const index = this.units.indexOf(unit);
      if (index < 0) return false;
 
      unit.element.remove();
      this.units.splice(index, 1);
      this.enemyCommitted += 1;
      this.updateEnemyState();
      this.updateCounts();
      return true;
    }
 
    checkObjectiveInteractions() {
      return false;
    }
 
    createUnitElement() {
      const element = document.createElement('div');
      element.className = 'soldier if-friendly if-black-soldier facing-right';
      element.innerHTML = '<img class="unit-token" src="./assets/black-soldier.png" alt="" draggable="false">';
      this.unitLayer.appendChild(element);
      return element;
    }
 
    updateUnitFacing(unit, dx) {
      if (!unit?.element || Math.abs(dx) < 0.15) return;
      const facingLeft = dx < 0;
      unit.facing = facingLeft ? 'left' : 'right';
      unit.element.classList.toggle('facing-left', facingLeft);
      unit.element.classList.toggle('facing-right', !facingLeft);
    }
 
    nextWanderTime(now) {
      return now + CONFIG.wanderMinIntervalMs +
        Math.random() * (CONFIG.wanderMaxIntervalMs - CONFIG.wanderMinIntervalMs);
    }
 
    spawnUnit(cell = null) {
      if (this.occupiedUnits() >= this.maxUnitCount()) return;
      const angle = Math.random() * TAU;
      const radius = Math.random() * 18;
      const x = cell ? cell.x : this.home.x + Math.cos(angle) * radius;
      const y = cell ? cell.y : this.home.y + Math.sin(angle) * radius;
      const now = performance.now();
      const unit = {
        element: this.createUnitElement(),
        key: cell?.key ?? null,
        nextKey: null,
        previousKey: null,
        progress: 0,
        x,
        y,
        headingAngle: angle,
        facing: Math.cos(angle) < 0 ? 'left' : 'right',
        wanderAngle: 0,
        wanderTarget: (Math.random() * 2 - 1) * CONFIG.wanderMaxAngle,
        nextWanderAt: this.nextWanderTime(now)
      };
      this.updateUnitFacing(unit, Math.cos(angle));
      this.units.push(unit);
      this.renderUnit(unit);
      this.updateCounts();
    }
 
    renderUnit(unit) {
      unit.element.style.left = `${unit.x}px`;
      unit.element.style.top = `${unit.y}px`;
      const visible = !unit.key || this.nav.has(unit.key);
      unit.element.classList.toggle('off-network', !visible);
    }
 
    closestCell(point) {
      let best = null;
      let bestDistance = Infinity;
      for (const cell of this.nav.values()) {
        const distance = Math.hypot(cell.x - point.x, cell.y - point.y);
        if (distance >= bestDistance) continue;
        best = cell;
        bestDistance = distance;
      }
      return best;
    }
 
    attachWaitingUnit(unit) {
      if (unit.key || !this.nav.size) return;
      const start = this.closestCell(this.home);
      if (!start) return;
      unit.key = start.key;
      unit.x = start.x;
      unit.y = start.y;
      unit.nextKey = null;
      unit.previousKey = null;
      unit.progress = 0;
    }
 
    updateWander(unit, now) {
      if (now >= unit.nextWanderAt) {
        // No repeating left/right rule: each soldier gets a new irregular bias.
        unit.wanderTarget = (Math.random() * 2 - 1) * CONFIG.wanderMaxAngle;
        unit.nextWanderAt = this.nextWanderTime(now);
      }
      unit.wanderAngle += (unit.wanderTarget - unit.wanderAngle) * CONFIG.wanderEase;
    }
 
    freshInfluenceAt(cell, now) {
      if (now >= this.freshUntil || !this.freshTip || !this.freshRouteCells.length) return null;
 
      let nearestDistance = Infinity;
      for (const freshCell of this.freshRouteCells) {
        const distance = Math.hypot(freshCell.x - cell.x, freshCell.y - cell.y);
        if (distance < nearestDistance) nearestDistance = distance;
      }
      if (nearestDistance > CONFIG.freshInfluenceRadius) return null;
 
      const dx = this.freshTip.x - cell.x;
      const dy = this.freshTip.y - cell.y;
      const tipDistance = Math.hypot(dx, dy);
      if (tipDistance < 1) return null;
 
      const proximity = 1 - nearestDistance / CONFIG.freshInfluenceRadius;
      return {
        angle: Math.atan2(dy, dx),
        strength: CONFIG.freshMaxSteer * proximity
      };
    }
 
    candidateDirection(from, to) {
      return Math.atan2(to.y - from.y, to.x - from.x);
    }
 
    chooseNextKey(unit, now) {
      if (!unit.key) return null;
      const current = this.nav.get(unit.key);
      if (!current) return null;
 
      this.updateWander(unit, now);
 
      // New ink changes the broad heading only inside its physical influence range.
      const fresh = this.freshInfluenceAt(current, now);
      if (fresh) {
        unit.headingAngle = blendAngle(unit.headingAngle, fresh.angle, fresh.strength);
      }
 
      let neighbors = this.neighborsOf(current);
      if (!neighbors.length) return null;
 
      // Avoid immediate reversal while another route exists. At a dead end,
      // reversal remains legal so soldiers do not get permanently stuck.
      if (neighbors.length > 1 && unit.previousKey) {
        const forwardOptions = neighbors.filter(cell => cell.key !== unit.previousKey);
        if (forwardOptions.length) neighbors = forwardOptions;
      }
 
      const desiredAngle = normalizeAngle(unit.headingAngle + unit.wanderAngle);
      let best = null;
      let bestScore = -Infinity;
 
      for (const neighbor of neighbors) {
        const angle = this.candidateDirection(current, neighbor);
        const score = Math.cos(normalizeAngle(angle - desiredAngle));
        if (score <= bestScore) continue;
        best = neighbor;
        bestScore = score;
      }
 
      if (!best) return null;
      const moveAngle = this.candidateDirection(current, best);
      unit.headingAngle = blendAngle(unit.headingAngle, moveAngle, CONFIG.headingAdapt);
      return best.key;
    }
 
    moveUnit(unit, dt, now) {
      this.attachWaitingUnit(unit);
      if (!unit.key) return;
 
      if (!unit.nextKey) {
        unit.nextKey = this.chooseNextKey(unit, now);
        unit.progress = 0;
        if (!unit.nextKey) return;
      }
 
      const from = this.nav.get(unit.key);
      const to = this.nav.get(unit.nextKey);
      if (!from || !to) {
        unit.nextKey = null;
        unit.progress = 0;
        return;
      }
 
      const moveDx = to.x - from.x;
      const moveDy = to.y - from.y;
      const distance = Math.max(0.001, Math.hypot(moveDx, moveDy));
      this.updateUnitFacing(unit, moveDx);
      unit.progress += CONFIG.unitSpeed * dt / distance;
      if (unit.progress >= 1) {
        unit.previousKey = unit.key;
        unit.key = unit.nextKey;
        unit.nextKey = null;
        unit.progress = 0;
        unit.x = to.x;
        unit.y = to.y;
        return;
      }
 
      unit.x = from.x + (to.x - from.x) * unit.progress;
      unit.y = from.y + (to.y - from.y) * unit.progress;
    }
 
    updateCounts() {
      const maxUnits = this.maxUnitCount();
      const limit = Number.isFinite(maxUnits) ? maxUnits : '∞';
      if (this.counts) this.counts.textContent = `兵 ${this.occupiedUnits()}/${limit}`;
      if (this.currentButton) this.currentButton.disabled = this.units.length === 0;
    }
 
    getFocusPoint() {
      if (!this.units.length) return { ...this.home };
      let x = 0;
      let y = 0;
      let count = 0;
      for (const unit of this.units) {
        if (!Number.isFinite(unit.x) || !Number.isFinite(unit.y)) continue;
        x += unit.x;
        y += unit.y;
        count += 1;
      }
      return count ? { x: x / count, y: y / count } : { ...this.home };
    }
 
    setPaused(paused) {
      this.paused = Boolean(paused);
    }
 
    reset() {
      for (const unit of this.units) unit.element.remove();
      this.units = [];
      this.resetObjectives();
      for (let i = 0; i < this.initialUnitCount(); i += 1) this.spawnUnit();
      this.syncNetwork();
      this.updateCounts();
    }
 
    frame(now) {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0, (now - this.lastFrameAt) / 1000));
      this.lastFrameAt = now;
 
      if (!this.paused) {
        for (let index = this.units.length - 1; index >= 0; index -= 1) {
          const unit = this.units[index];
          this.moveUnit(unit, dt, now);
          if (this.checkObjectiveInteractions(unit)) continue;
          this.renderUnit(unit);
        }
      }
 
      requestAnimationFrame(time => this.frame(time));
    }
 
    start() {
      if (this.running) return;
      this.running = true;
      this.reset();
      this.lastFrameAt = performance.now();
      requestAnimationFrame(time => this.frame(time));
    }
  }
 
  window.SandboxGame = SandboxGame;
})();
