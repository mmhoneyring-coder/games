
(() => {
  'use strict';
  const STAGE = window.__INKFRONT_STAGE;
  if (!STAGE || STAGE.id !== 3 || window.__INKFRONT_BOOT_MODE) return;
 
  const RED_SOLDIER_SRC = "./assets/red-soldier.png";
  const ENEMY_SOLDIER_SRC = "./assets/enemy-soldier.png";
  const BaseInkEngine = window.InkEngine;
  const BaseSandboxGame = window.SandboxGame;
  const baseRuntime = window.InkfrontStageRuntime;
  const NEIGHBORS = [[1,0],[-1,0],[0,1],[0,-1]];
  const CONTACT_RADIUS = 22;
  const DISENGAGE_MAX_STEP = 16;
  const ENEMY_DETECT_RADIUS = 260;
  const FRIENDLY_INTERCEPT_RADIUS = 110;
  const ENEMY_SPEED = 36;
  const WORLD_MARGIN = 24;
  const ENEMY_INK_CLEARANCE = 9;
  const DENSE_SUPPORT_RADIUS = 6;
  const BLACK_HP = 2;
  const RED_HP = 5;
  const ENEMY_HP = 5;
  const BLACK_ATTACK = 1;
  const RED_ATTACK = 2;
  const ENEMY_ATTACK = 2;
 
  const landmarkState = window.__INKFRONT_LANDMARK_STATE;
  const enemyLandmark = () => landmarkState?.landmarks?.find(item => item?.type === 'enemy') ?? null;
 
  class Stage3InkEngine extends BaseInkEngine {
    touchCell(cell) {
      if (this.ink !== 'red') return super.touchCell(cell);
      if (!this.stroke || this.touched.has(cell.key)) return false;
      this.touched.add(cell.key);
 
      const current = this.cells.get(cell.key);
      const existedAtStart = this.existedAtStrokeStart(cell.key, current);
      if (!existedAtStart || !current) return false;
 
      this.rememberOriginal(cell.key, current);
 
      if (current.ink === 'red') {
        if (current.d >= 3 || !this.consumeInk()) return false;
        current.d += 1;
        this.stroke.increasedKeys.add(cell.key);
        this.markDirty(cell.key);
        return false;
      }
 
      if (current.ink === 'black') {
        if (!this.consumeInk()) return false;
        // Repainting preserves the existing density and changes color in one application.
        // black d1 -> red d1 / black d2 -> red d2 / black d3 -> red d3.
        const targetDensity = Math.max(1, Math.min(3, Number(current.d) || 1));
        current.ink = 'red';
        current.d = targetDensity;
        delete current.redRepaintProgress;
        this.stroke.increasedKeys.add(cell.key);
        this.markDirty(cell.key);
        return false;
      }
      return false;
    }
 
    evaluateNeutralConnections() {
      const state = window.__INKFRONT_LANDMARK_STATE;
      for (const landmark of state?.landmarks ?? []) {
        if (landmark.type === 'relay') {
          if (landmark.connected || !this.groupTouchesActive(landmark)) continue;
          landmark.connected = true;
          state.connectedIds.add(landmark.id);
          const update = this.setNetworkUpdate({
            topologyChanged: true,
            densityChanged: false,
            visualChanged: true,
            resourceChanged: false,
            fullTopologyRebuild: true,
            addedCells: [],
            activatedCells: [],
            densityChangedCells: []
          });
          this.notify('topology', update);
          this.renderNeutralInkLayer?.();
          this.updateLandmarkShadowsLayer?.();
          window.__INKFRONT_RUNTIME?.fog?.markLandmarkConnected?.();
          continue;
        }
        if (landmark.connected || !this.groupTouchesActive(landmark)) continue;
        this.convertLandmark(landmark);
      }
    }
 
    resetLandmarks() {
      super.resetLandmarks();
      this.seedRelayUnderlay?.();
      this.render();
      this.refreshConnectivity(false);
      this.renderNeutralInkLayer?.();
      this.updateLandmarkShadowsLayer?.();
    }
  }
 
  class Stage3SandboxGame extends BaseSandboxGame {
    constructor(options) {
      super(options);
      this.redConsumedDensity3Keys = new Set();
      this.redGenerationBusy = false;
    }
 
    occupiedUnits() {
      // Red soldiers are a separate resource; black generation keeps the normal black cap.
      return this.units.filter(unit => unit?.kind !== 'red').length + this.enemyCommitted;
    }
 
    physicalInkCells() {
      const map = new Map();
      for (const cell of this.engine.cells.values()) {
        if (!cell || (cell.ink !== 'black' && cell.ink !== 'red') || cell.d < 1) continue;
        map.set(cell.key, cell);
      }
      // Stage 3 terrain ink is a physical route for both sides. Normal neutral
      // objects become black d1 when connected; enemy-base cells remain permanent enemy ink.
      for (const landmark of landmarkState?.landmarks ?? []) {
        if (landmark.type === 'relay') continue;
        if (landmark.type !== 'enemy' && landmark.connected) continue;
        for (const cell of landmark.cells ?? []) {
          if (map.has(cell.key) || this.engine.cells.has(cell.key)) continue;
          if (landmark.type === 'enemy') {
            map.set(cell.key, { ...cell, ink: 'enemy', d: 0, __stage3EnemyInk: landmark.id });
          } else {
            map.set(cell.key, { ...cell, ink: 'neutral', d: 0, __stage3Neutral: landmark.id });
          }
        }
      }
      return [...map.values()];
    }
 
    spawnUnit(cell = null) {
      const before = this.units.length;
      super.spawnUnit(cell);
      if (this.units.length <= before) return null;
      const unit = this.units[this.units.length - 1];
      unit.kind = 'black';
      unit.hp = BLACK_HP;
      unit.lastStandUsed = false;
      unit.redStandUsed = 0;
      unit.element?.setAttribute('data-friendly-hp', String(BLACK_HP));
      return unit;
    }
 
    spawnRedUnit(cell = null) {
      const before = this.units.length;
      // StageSandboxGame's cap check calls occupiedUnits(), which intentionally counts black only here.
      super.spawnUnit(cell);
      if (this.units.length <= before) return null;
      const unit = this.units[this.units.length - 1];
      unit.kind = 'red';
      unit.hp = RED_HP;
      unit.lastStandUsed = false;
      unit.redStandUsed = 0;
      const el = unit.element;
      if (el) {
        el.classList.remove('if-black-soldier');
        el.classList.add('if-red-soldier');
        const img = el.querySelector('.unit-token');
        if (img) img.src = RED_SOLDIER_SRC;
        el.setAttribute('data-friendly-hp', String(RED_HP));
      }
      this.updateCounts();
      return unit;
    }
 
    checkObjectiveInteractions(unit) {
      if (unit?.kind === 'red') return false;
      return super.checkObjectiveInteractions(unit);
    }
 
    pruneRedConsumed() {
      for (const key of [...this.redConsumedDensity3Keys]) {
        const cell = this.engine.cells.get(key);
        if (!cell || cell.ink !== 'red' || cell.d < 3 || !this.engine.activeKeys.has(key)) {
          this.redConsumedDensity3Keys.delete(key);
        }
      }
    }
 
    redDensity3Components() {
      const map = new Map();
      for (const cell of this.engine.cells.values()) {
        if (!cell?.key || cell.ink !== 'red' || cell.d < 3) continue;
        if (!this.engine.activeKeys.has(cell.key)) continue;
        map.set(cell.key, cell);
      }
      const seen = new Set();
      const components = [];
      for (const [key, cell] of map) {
        if (seen.has(key)) continue;
        const stack = [cell];
        const component = [];
        seen.add(key);
        while (stack.length) {
          const current = stack.pop();
          component.push(current);
          for (const [du,dv] of NEIGHBORS) {
            const nextKey = `${current.u + du},${current.v + dv}`;
            if (seen.has(nextKey) || !map.has(nextKey)) continue;
            seen.add(nextKey);
            stack.push(map.get(nextKey));
          }
        }
        components.push(component);
      }
      return components;
    }
 
    evaluateRedGeneration() {
      if (this.redGenerationBusy) return;
      this.redGenerationBusy = true;
      try {
        this.pruneRedConsumed();
        const threshold = Math.max(1, Number(STAGE.redGenerationCost) || 150);
        const maxRed = Math.max(1, Number(STAGE.redMaxUnits) || 3);
        let generated = true;
        while (generated && this.units.filter(unit => unit?.kind === 'red').length < maxRed) {
          generated = false;
          for (const component of this.redDensity3Components()) {
            const unspent = component.filter(cell => !this.redConsumedDensity3Keys.has(cell.key));
            // Same counting rule as black generation: one unspent d3 cell counts as one.
            if (unspent.length < threshold) continue;
            const spend = unspent.slice(0, threshold);
            for (const cell of spend) this.redConsumedDensity3Keys.add(cell.key);
            const spawnCell = spend[Math.floor(Math.random() * spend.length)] ?? null;
            const unit = this.spawnRedUnit(spawnCell);
            if (!unit) {
              for (const cell of spend) this.redConsumedDensity3Keys.delete(cell.key);
              return;
            }
            generated = true;
            break;
          }
        }
      } finally {
        this.redGenerationBusy = false;
      }
    }
  }
 
  window.InkEngine = Stage3InkEngine;
  window.SandboxGame = Stage3SandboxGame;
 
  function createStage3Combat(engine, game) {
    const layer = document.getElementById('unitLayer');
    const enemies = [];
    let lastFrameAt = performance.now();
    let activeElapsedMs = 0;
    let nextReinforcementMs = Number(STAGE.enemyFirstReinforcementMs) || 60000;
    let reinforceToggle = 0;
 
    function nearest(origin, list, maxDistance) {
      let best = null;
      let bestDistance = maxDistance;
      for (const item of list) {
        if (!item || !Number.isFinite(item.x) || !Number.isFinite(item.y)) continue;
        const distance = Math.hypot(item.x - origin.x, item.y - origin.y);
        if (distance > bestDistance) continue;
        best = item;
        bestDistance = distance;
      }
      return best;
    }
 
    function pointTouchesFriendlyInk(x, y, radius = ENEMY_INK_CLEARANCE) {
      return engine.coveredCells(x, y, radius).some(cell => {
        const current = engine.cells.get(cell.key);
        return current && (current.ink === 'black' || current.ink === 'red');
      });
    }
 
    function insideCenterEnemyInk(x, y) {
      const enemy = enemyLandmark();
      if (!enemy) return false;
      const cx = Number.isFinite(enemy.poolX) ? enemy.poolX : enemy.x;
      const cy = Number.isFinite(enemy.poolY) ? enemy.poolY : enemy.y;
      const rx = (enemy.poolRx ?? 70) * 1.08;
      const ry = (enemy.poolRy ?? 30) * 1.08;
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      return dx * dx + dy * dy <= 1;
    }
 
    function withinOuterPatrol(x, y) {
      const base = { x: STAGE.enemyBase.x, y: STAGE.enemyBase.y };
      return Math.hypot(x - base.x, y - base.y) <= (Number(STAGE.enemyPatrolRadius) || 155);
    }
 
    function freePoint(enemy, x, y) {
      if (x < WORLD_MARGIN || y < WORLD_MARGIN ||
          x > STAGE.world.width - WORLD_MARGIN || y > STAGE.world.height - WORLD_MARGIN) return false;
      if (pointTouchesFriendlyInk(x, y)) return false;
      if (enemy.role === 'center') return insideCenterEnemyInk(x, y);
      return withinOuterPatrol(x, y);
    }
 
    function tryEnemyStep(enemy, angle, distance) {
      const offsets = [0, 0.30, -0.30, 0.62, -0.62, 1.0, -1.0, 1.42, -1.42, Math.PI];
      for (const offset of offsets) {
        const candidate = angle + offset;
        const x = enemy.x + Math.cos(candidate) * distance;
        const y = enemy.y + Math.sin(candidate) * distance;
        if (!freePoint(enemy, x, y)) continue;
        enemy.x = x;
        enemy.y = y;
        enemy.heading = candidate;
        return true;
      }
      return false;
    }
 
    function createEnemyElement() {
      const element = document.createElement('div');
      element.className = 'soldier if-enemy-soldier facing-left';
      element.innerHTML = `<img class="unit-token" src="${ENEMY_SOLDIER_SRC}" alt="" draggable="false">`;
      layer.appendChild(element);
      return element;
    }
 
    function updateEnemyFacing(enemy) {
      if (!enemy?.element) return;
      const dx = Math.cos(enemy.heading);
      if (Math.abs(dx) < 0.15) return;
      const facingLeft = dx < 0;
      enemy.element.classList.toggle('facing-left', facingLeft);
      enemy.element.classList.toggle('facing-right', !facingLeft);
    }
 
    function updateEnemyHp(enemy) {
      enemy.element?.setAttribute('data-hp', String(Math.max(0, enemy.hp)));
    }
 
    function renderEnemy(enemy) {
      if (!enemy?.element) return;
      enemy.element.style.left = `${enemy.x}px`;
      enemy.element.style.top = `${enemy.y}px`;
      updateEnemyFacing(enemy);
    }
 
    function spawnEnemy(spec) {
      const enemy = {
        id: spec.id ?? `guard-${Date.now()}-${Math.random()}`,
        role: spec.role ?? 'outer',
        element: createEnemyElement(),
        x: spec.x,
        y: spec.y,
        homeX: spec.x,
        homeY: spec.y,
        hp: ENEMY_HP,
        heading: Math.PI,
        nextWanderAt: performance.now() + 600 + Math.random() * 1000,
        mode: 'guard'
      };
      enemies.push(enemy);
      updateEnemyHp(enemy);
      renderEnemy(enemy);
      return enemy;
    }
 
    function resetGuards() {
      for (const enemy of enemies) enemy.element?.remove();
      enemies.length = 0;
      activeElapsedMs = 0;
      nextReinforcementMs = Number(STAGE.enemyFirstReinforcementMs) || 60000;
      reinforceToggle = 0;
      for (const spec of STAGE.enemyGuards ?? []) spawnEnemy(spec);
    }
 
    function angleDelta(a, b) {
      let value = (a - b) % (Math.PI * 2);
      if (value > Math.PI) value -= Math.PI * 2;
      if (value < -Math.PI) value += Math.PI * 2;
      return value;
    }
 
    function beginDisengage(actor, point, requiredDistance) {
      actor.disengage = {
        x: point.x, y: point.y, traveled: 0,
        lastX: actor.x, lastY: actor.y,
        requiredDistance
      };
    }
 
    function updateDisengage(actor) {
      const state = actor?.disengage;
      if (!state) return false;
      const step = Math.hypot(actor.x - state.lastX, actor.y - state.lastY);
      state.lastX = actor.x;
      state.lastY = actor.y;
      if (Number.isFinite(step) && step > 0 && step <= DISENGAGE_MAX_STEP) state.traveled += step;
      if (state.traveled >= (state.requiredDistance ?? 60)) {
        delete actor.disengage;
        return false;
      }
      return true;
    }
 
    function chooseToward(current, target) {
      let best = null;
      let bestDistance = Infinity;
      for (const cell of game.neighborsOf(current)) {
        const distance = Math.hypot(cell.x - target.x, cell.y - target.y);
        if (distance >= bestDistance) continue;
        best = cell;
        bestDistance = distance;
      }
      return best;
    }
 
    function chooseAway(current, point) {
      let best = null;
      let bestDistance = -Infinity;
      for (const cell of game.neighborsOf(current)) {
        const distance = Math.hypot(cell.x - point.x, cell.y - point.y);
        if (distance <= bestDistance) continue;
        best = cell;
        bestDistance = distance;
      }
      return best;
    }
 
    function chooseFriendlyNext(unit, current) {
      if (updateDisengage(unit)) return chooseAway(current, unit.disengage);
      const available = enemies.filter(enemy => !updateDisengage(enemy));
      const radius = unit.kind === 'red' ? FRIENDLY_INTERCEPT_RADIUS + 25 : FRIENDLY_INTERCEPT_RADIUS;
      const target = nearest(unit, available, radius);
      return target ? chooseToward(current, target) : null;
    }
 
    function moveEnemy(enemy, dt, now) {
      if (updateDisengage(enemy)) {
        const away = Math.atan2(enemy.y - enemy.disengage.y, enemy.x - enemy.disengage.x);
        enemy.heading += angleDelta(away, enemy.heading) * 0.70;
        tryEnemyStep(enemy, enemy.heading, ENEMY_SPEED * dt);
        return;
      }
 
      const available = game.units.filter(unit => !updateDisengage(unit));
      const target = nearest(enemy, available, ENEMY_DETECT_RADIUS);
      if (target) {
        const desired = Math.atan2(target.y - enemy.y, target.x - enemy.x);
        enemy.heading += angleDelta(desired, enemy.heading) * 0.42;
      } else {
        if (now >= enemy.nextWanderAt) {
          const back = Math.atan2(enemy.homeY - enemy.y, enemy.homeX - enemy.x);
          const distanceHome = Math.hypot(enemy.x - enemy.homeX, enemy.y - enemy.homeY);
          if (distanceHome > 35) enemy.heading = back;
          else enemy.heading += (Math.random() * 2 - 1) * 0.9;
          enemy.nextWanderAt = now + 700 + Math.random() * 1200;
        }
      }
      tryEnemyStep(enemy, enemy.heading, ENEMY_SPEED * dt);
    }
 
    function supportAt(unit) {
      let black = false;
      let red = false;
      for (const cell of engine.coveredCells(unit.x, unit.y, DENSE_SUPPORT_RADIUS)) {
        const current = engine.cells.get(cell.key);
        if (!current || current.d < 2) continue;
        if (current.ink === 'red') red = true;
        if (current.ink === 'black') black = true;
      }
      return red ? 'red' : black ? 'black' : null;
    }
 
    function damageInkAt(point) {
      const removedKeys = [];
      const densityChangedCells = [];
      for (const cell of engine.coveredCells(point.x, point.y, 11)) {
        const current = engine.cells.get(cell.key);
        if (!current || (current.ink !== 'black' && current.ink !== 'red')) continue;
        if (current.d > 1) {
          current.d -= 1;
          densityChangedCells.push(current);
        } else {
          engine.cells.delete(cell.key);
          removedKeys.push(cell.key);
        }
      }
      if (!removedKeys.length && !densityChangedCells.length) return;
      engine.render();
      engine.refreshConnectivity(false);
      const update = engine.setNetworkUpdate({
        topologyChanged: removedKeys.length > 0,
        densityChanged: densityChangedCells.length > 0,
        visualChanged: true,
        fullTopologyRebuild: true,
        removedKeys,
        addedCells: [],
        activatedCells: [],
        densityChangedCells
      });
      engine.notify(removedKeys.length ? 'topology' : 'density', update);
    }
 
    function recoilFriendly(unit) {
      if (!unit.previousKey || !game.nav.has(unit.previousKey)) return;
      unit.nextKey = unit.previousKey;
      unit.progress = 0;
      unit.hesitateUntil = 0;
      unit.hesitationReady = false;
    }
 
    function recoilEnemy(enemy, friendly) {
      const away = Math.atan2(enemy.y - friendly.y, enemy.x - friendly.x);
      for (const distance of [12, 8, 5]) {
        if (tryEnemyStep(enemy, away, distance)) return;
      }
    }
 
    function removeFriendly(unit) {
      const index = game.units.indexOf(unit);
      if (index < 0) return;
      unit.element?.remove();
      game.units.splice(index, 1);
      game.updateCounts();
    }
 
    function removeEnemy(enemy) {
      const index = enemies.indexOf(enemy);
      if (index < 0) return;
      enemy.element?.remove();
      enemies.splice(index, 1);
    }
 
    function resolveContact(friendly, enemy) {
      const support = supportAt(friendly);
      const contactPoint = {
        x: (friendly.x + enemy.x) / 2,
        y: (friendly.y + enemy.y) / 2
      };
      const disengageDistance = friendly.kind === 'red'
        ? (Number(STAGE.redDisengageDistance) || 20)
        : (Number(STAGE.blackDisengageDistance) || 60);
      beginDisengage(friendly, contactPoint, disengageDistance);
      beginDisengage(enemy, contactPoint, disengageDistance);
 
      const friendlyAttack = friendly.kind === 'red' ? RED_ATTACK : BLACK_ATTACK;
      friendly.hp -= ENEMY_ATTACK;
      enemy.hp -= friendlyAttack;
 
      if (friendly.hp <= 0) {
        if (support === 'red' && (friendly.redStandUsed ?? 0) < 2) {
          friendly.hp = 1;
          friendly.redStandUsed = (friendly.redStandUsed ?? 0) + 1;
        } else if (support === 'black' && !friendly.lastStandUsed) {
          friendly.hp = 1;
          friendly.lastStandUsed = true;
        }
      }
 
      friendly.element?.setAttribute('data-friendly-hp', String(Math.max(0, friendly.hp)));
      updateEnemyHp(enemy);
      damageInkAt(contactPoint);
      recoilFriendly(friendly);
      recoilEnemy(enemy, friendly);
 
      if (friendly.hp <= 0) removeFriendly(friendly);
      if (enemy.hp <= 0) removeEnemy(enemy);
    }
 
    function processContacts() {
      for (const enemy of [...enemies]) {
        if (!enemies.includes(enemy) || updateDisengage(enemy)) continue;
        for (const friendly of [...game.units]) {
          if (!game.units.includes(friendly) || updateDisengage(friendly)) continue;
          const distance = Math.hypot(friendly.x - enemy.x, friendly.y - enemy.y);
          if (distance > CONTACT_RADIUS) continue;
          resolveContact(friendly, enemy);
          break;
        }
      }
    }
 
    function maybeReinforce() {
      if (game.enemyCaptured) return;
      const max = STAGE.enemyMaxUnits == null ? Infinity : Math.max(3, Number(STAGE.enemyMaxUnits) || 5);
      if (enemies.length >= max || activeElapsedMs < nextReinforcementMs) return;
      const outer = (STAGE.enemyGuards ?? []).filter(spec => spec.role !== 'center');
      const fallback = { x: STAGE.enemyBase.x, y: STAGE.enemyBase.y + 150, role: 'outer' };
      const spec = outer.length ? outer[reinforceToggle++ % outer.length] : fallback;
      spawnEnemy({ ...spec, id: `reinforcement-${reinforceToggle}-${Math.round(activeElapsedMs)}` });
      nextReinforcementMs += Number(STAGE.enemyReinforcementIntervalMs) || 45000;
    }
 
    function frame(now) {
      const dt = Math.min(0.05, Math.max(0, (now - lastFrameAt) / 1000));
      lastFrameAt = now;
      if (!game.paused) {
        activeElapsedMs += dt * 1000;
        maybeReinforce();
        for (const enemy of enemies) {
          moveEnemy(enemy, dt, now);
          renderEnemy(enemy);
        }
        processContacts();
      }
      requestAnimationFrame(frame);
    }
 
    resetGuards();
    requestAnimationFrame(frame);
    return { enemies, resetWildlife: resetGuards, resetGuards, chooseFriendlyNext };
  }
 
  window.InkfrontStageRuntime = {
    initialize({ engine, game, fog }) {
      baseRuntime?.initialize?.({ engine, game, fog });
 
      // Replace the empty Stage 3 wildlife controller with the guard controller.
      const combat = createStage3Combat(engine, game);
      game.combatController = combat;
      window.__INKFRONT_RUNTIME = { engine, game, fog, combat };
 
      const evaluateRed = () => game.evaluateRedGeneration?.();
      engine.onChange((state, event = { type: 'state' }) => {
        if (event.type === 'density' || event.type === 'topology' ||
            event.type === 'reset' || event.type === 'commit') evaluateRed();
      });
 
      document.getElementById('devClearInk')?.addEventListener('click', () => {
        setTimeout(() => {
          combat.resetGuards();
        }, 20);
      });
    }
  };
 
  window.addEventListener('DOMContentLoaded', () => {
    const engine = window.__INKFRONT_ENGINE;
    const red = document.getElementById('red');
    const black = document.getElementById('black');
    if (!engine || !red || !black) return;
 
    let redLoads = 0;
    let redUnlocked = false;
    red.disabled = true;
    red.classList.add('locked');
    red.setAttribute('aria-label', '赤インク 未解放');
    let redLevel = red.querySelector('.bottle-level');
    if (!redLevel) {
      redLevel = document.createElement('span');
      redLevel.className = 'bottle-level';
      red.appendChild(redLevel);
    }
    const renderRed = () => {
      redLevel.textContent = redUnlocked ? `${redLoads}回` : 'LOCK';
      red.disabled = !redUnlocked || redLoads <= 0;
      red.classList.toggle('locked', !redUnlocked || redLoads <= 0);
      red.setAttribute('aria-label', !redUnlocked
        ? '赤インク 未解放'
        : (redLoads > 0 ? `赤インク TEST 残り${redLoads}回` : '赤インク 使い切り'));
    };
    const select = color => {
      red.classList.toggle('active', color === 'red');
      black.classList.toggle('active', color === 'black');
    };
    red.addEventListener('click', () => {
      if (!redUnlocked || redLoads <= 0) return;
      redLoads -= 1;
      engine.setInk('red');
      engine.refillInk();
      select('red');
      renderRed();
    });
    black.addEventListener('click', () => {
      engine.setInk('black');
      select('black');
    });
    renderRed();
 
    const redSources = new Map([
      ['red-ink-a', Math.max(1, Number(STAGE.redInkLoads) || 3)],
      ['red-ink-b', Math.max(1, Number(STAGE.hiddenRedInkLoads) || 3)]
    ]);
    const collectedRedSources = new Set();
    const watchRedDiscovery = () => {
      const observed = window.__INKFRONT_LANDMARK_STATE?.observedIds;
      for (const [id, loads] of redSources) {
        if (!observed?.has(id) || collectedRedSources.has(id)) continue;
        collectedRedSources.add(id);
        redLoads += loads;
        redUnlocked = true;
        renderRed();
      }
      requestAnimationFrame(watchRedDiscovery);
    };
    requestAnimationFrame(watchRedDiscovery);
    document.getElementById('devClearInk')?.addEventListener('click', () => {
      collectedRedSources.clear();
      redLoads = 0;
      redUnlocked = false;
      select('black');
      renderRed();
    });

    const label = document.getElementById('stageLabel');
    if (label) label.textContent = STAGE.stageLabel;
  });
})();
