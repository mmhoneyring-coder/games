
(() => {
  'use strict';
 
  const STAGE = window.__INKFRONT_STAGE;
  if (!STAGE || window.__INKFRONT_BOOT_MODE) return;
 
  function installEnemyStrongholdDensityCap() {
    const engine = window.__INKFRONT_ENGINE;
    const game = window.__INKFRONT_GAME;
    const landmarkState = window.__INKFRONT_LANDMARK_STATE;
    if (!engine || !game || !landmarkState?.landmarks || engine.__enemyStrongholdDensityCapInstalled) return;
 
    const enemyPoolKeys = new Set();
    for (const landmark of landmarkState.landmarks) {
      if (landmark?.type !== 'enemy') continue;
      for (const key of landmark.keys ?? []) enemyPoolKeys.add(key);
    }
    if (!enemyPoolKeys.size) return;
 
    const originalTouchCell = engine.touchCell.bind(engine);
    engine.touchCell = function touchCellWithEnemyStrongholdCap(cell) {
      const key = cell?.key;
      const current = key ? this.cells.get(key) : null;
      const enemyInk = enemyPoolKeys.has(key);
 
      if (enemyInk) {
        // Enemy ink is permanent terrain: black/red can connect to its edge,
        // but direct painting never converts enemy-ink cells.
        if (!this.stroke || this.touched.has(key)) return false;
        this.touched.add(key);
        return false;
      }
 
      return originalTouchCell(cell);
    };
 
    Object.defineProperty(engine, '__enemyStrongholdDensityCapInstalled', {
      value: true,
      configurable: true
    });
  }
 
  installEnemyStrongholdDensityCap();
  if (!STAGE.combat) return;
 
  const FRIENDLY_RECOVERY_RADIUS = 28;
  const VISIBILITY_SAMPLE_MS = 80;
  const DARK_ALPHA = 0.985;
  const BRIGHT_ALPHA = 0.45;
 
  function runtime() {
    const game = window.__INKFRONT_GAME;
    const fog = window.__INKFRONT_FOG;
    const combat = game?.combatController;
    if (!game || !fog || !combat || !Array.isArray(combat.enemies)) return null;
    return { game, fog, combat };
  }
 
  function ensureEnemyLayer() {
    const world = document.getElementById('world');
    const fog = document.getElementById('fog');
    if (!world || !fog) return null;
 
    let layer = document.getElementById('enemyLayer');
    if (layer) return layer;
 
    const style = document.createElement('style');
    style.id = 'inkfrontEnemyRuntimeStyle';
    style.textContent = `
      .enemy-layer {
        position: absolute;
        inset: 0;
        z-index: 13;
        pointer-events: none;
      }
      .soldier.if-wildlife,
      .soldier.if-enemy-soldier {
        transition: opacity 120ms linear;
      }
      .soldier.if-wildlife.if-vision-dark,
      .soldier.if-enemy-soldier.if-vision-dark {
        opacity: 0 !important;
      }
      .soldier.if-wildlife.if-vision-dim,
      .soldier.if-enemy-soldier.if-vision-dim {
        opacity: .38 !important;
      }
      .soldier.if-wildlife.if-vision-bright,
      .soldier.if-enemy-soldier.if-vision-bright {
        opacity: 1;
      }
    `;
    document.head.appendChild(style);
 
    layer = document.createElement('div');
    layer.id = 'enemyLayer';
    layer.className = 'enemy-layer';
    world.insertBefore(layer, fog);
    return layer;
  }
 
  function placeEnemies(combat, layer) {
    if (!combat || !layer) return;
    for (const enemy of combat.enemies) {
      const element = enemy?.element;
      if (element && element.parentNode !== layer) layer.appendChild(element);
    }
  }
 
  function fogAlphaAt(fog, x, y) {
    const canvas = fog?.canvas;
    const ctx = fog?.ctx;
    if (!canvas || !ctx || !Number.isFinite(x) || !Number.isFinite(y)) return 1;
 
    const scaleX = Number.isFinite(fog.scaleX)
      ? fog.scaleX
      : canvas.width / Math.max(1, STAGE.world.width);
    const scaleY = Number.isFinite(fog.scaleY)
      ? fog.scaleY
      : canvas.height / Math.max(1, STAGE.world.height);
    const px = Math.max(0, Math.min(canvas.width - 1, Math.round(x * scaleX)));
    const py = Math.max(0, Math.min(canvas.height - 1, Math.round(y * scaleY)));
 
    try {
      return ctx.getImageData(px, py, 1, 1).data[3] / 255;
    } catch (_) {
      return 1;
    }
  }
 
  function classifyVisibility(fog, enemy) {
    const alpha = fogAlphaAt(fog, enemy.x, enemy.y);
    if (alpha >= DARK_ALPHA) return 'dark';
    if (alpha <= BRIGHT_ALPHA) return 'bright';
    return 'dim';
  }
 
  const visionState = new WeakMap();
 
  function applyVisibility(fog, enemy) {
    const element = enemy?.element;
    if (!element) return;
    const next = classifyVisibility(fog, enemy);
    if (visionState.get(enemy) === next) return;
    visionState.set(enemy, next);
    element.classList.toggle('if-vision-dark', next === 'dark');
    element.classList.toggle('if-vision-dim', next === 'dim');
    element.classList.toggle('if-vision-bright', next === 'bright');
    element.setAttribute('aria-hidden', String(next === 'dark'));
  }
 
  function applyAllVisibility(fog, combat) {
    for (const enemy of combat.enemies) applyVisibility(fog, enemy);
  }
 
  function nearestRoadCell(game, point, maxDistance = FRIENDLY_RECOVERY_RADIUS, preferredKeys = []) {
    let best = null;
    let bestDistance = maxDistance;
 
    for (const key of preferredKeys) {
      const cell = key ? game.nav.get(key) : null;
      if (!cell) continue;
      const distance = Math.hypot(cell.x - point.x, cell.y - point.y);
      if (distance > bestDistance) continue;
      best = cell;
      bestDistance = distance;
    }
 
    for (const cell of game.nav.values()) {
      const distance = Math.hypot(cell.x - point.x, cell.y - point.y);
      if (distance >= bestDistance) continue;
      best = cell;
      bestDistance = distance;
    }
    return best;
  }
 
  function attachRecoveredUnit(game, unit, cell) {
    if (!unit || !cell) return false;
    unit.key = cell.key;
    unit.nextKey = null;
    unit.previousKey = null;
    unit.progress = 0;
    unit.x = cell.x;
    unit.y = cell.y;
    unit.strandedOnTerrain = false;
    unit.hesitateUntil = 0;
    unit.hesitationReady = false;
    unit.deadEndWaitCount = 0;
    if (unit.disengage) {
      unit.disengage.lastX = cell.x;
      unit.disengage.lastY = cell.y;
    }
    game.renderUnit?.(unit);
    return true;
  }
 
  function installFriendlyRoadRecovery(game) {
    if (!game || game.__friendlyRoadRecoveryInstalled) return;
 
    const originalAttachWaitingUnit = game.attachWaitingUnit.bind(game);
 
    game.reconcileUnitsWithNav = function reconcileUnitsWithNearbyRoad() {
      for (const unit of this.units) {
        if (unit.key && this.nav.has(unit.key)) {
          unit.strandedOnTerrain = false;
          continue;
        }
 
        const lostRoadUnderfoot = Boolean(unit.key);
        if (!lostRoadUnderfoot && !unit.strandedOnTerrain) continue;
 
        const point = { x: unit.x, y: unit.y };
        const target = nearestRoadCell(
          this,
          point,
          FRIENDLY_RECOVERY_RADIUS,
          [unit.previousKey, unit.nextKey]
        );
        if (target && attachRecoveredUnit(this, unit, target)) continue;
 
        unit.key = null;
        unit.nextKey = null;
        unit.previousKey = null;
        unit.progress = 0;
        unit.strandedOnTerrain = true;
        unit.hesitateUntil = 0;
        unit.hesitationReady = false;
        unit.deadEndWaitCount = 0;
        if (unit.disengage) {
          unit.disengage.lastX = unit.x;
          unit.disengage.lastY = unit.y;
        }
        this.renderUnit?.(unit);
      }
    };
 
    game.attachWaitingUnit = function attachWaitingOrStrandedUnit(unit) {
      if (!unit?.strandedOnTerrain) {
        originalAttachWaitingUnit(unit);
        return;
      }
      if (!this.nav.size) return;
      const target = nearestRoadCell(this, unit, FRIENDLY_RECOVERY_RADIUS);
      if (target) attachRecoveredUnit(this, unit, target);
    };
 
    Object.defineProperty(game, '__friendlyRoadRecoveryInstalled', {
      value: true,
      configurable: true
    });
  }
 
  const current = runtime();
  const layer = ensureEnemyLayer();
  if (current) installFriendlyRoadRecovery(current.game);
  if (current && layer) {
    placeEnemies(current.combat, layer);
    applyAllVisibility(current.fog, current.combat);
 
    const originalResetWildlife = current.combat.resetWildlife;
    if (typeof originalResetWildlife === 'function' && !current.combat.__visibilityLayerResetWrapped) {
      current.combat.resetWildlife = (...args) => {
        const result = originalResetWildlife(...args);
        placeEnemies(current.combat, layer);
        applyAllVisibility(current.fog, current.combat);
        return result;
      };
      Object.defineProperty(current.combat, '__visibilityLayerResetWrapped', {
        value: true,
        configurable: true
      });
    }
  }
 
  let lastVisibilitySampleAt = -Infinity;
  function frame(now) {
    const state = runtime();
    if (state && now - lastVisibilitySampleAt >= VISIBILITY_SAMPLE_MS) {
      lastVisibilitySampleAt = now;
      applyAllVisibility(state.fog, state.combat);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
 
  window.__INKFRONT_ENEMY_RUNTIME = {
    effectiveSpeed: 36,
    friendlyRoadRecoveryRadius: FRIENDLY_RECOVERY_RADIUS,
    visibility: {
      mode: 'sampled-fog',
      dark: 'hidden',
      dim: 'faint',
      bright: 'clear'
    },
    layer: 'above-friendly-ink'
  };
})();
