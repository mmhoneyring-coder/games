
(() => {
  'use strict';
 
  const STAGE = window.__INKFRONT_STAGE;
  if (!STAGE || window.__INKFRONT_BOOT_MODE) return;
 
  const BaseInkEngine = window.InkEngine;
  const BaseFogRenderer = window.FogRenderer;
  const BaseSandboxGame = window.SandboxGame;
  if (!BaseInkEngine || !BaseFogRenderer || !BaseSandboxGame) return;
 
  const NEIGHBORS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const LANDMARK_CLEAR = 90;
  const LANDMARK_FADE = 130;
  const LANDMARK_ARRIVAL_RADIUS = 200;
  const NEUTRAL_COLOR = '#c6c5c0';
  const ENEMY_INK_COLOR = '#45304f';
  const SHADOW_COLOR = '#3d4143';
  const DEFAULT_POOL_RX = 36;
  const DEFAULT_POOL_RY = 17;
 
  const DENSITY2_ROUTE_BONUS = 0.10;
  const DENSITY2_GOAL_ENTRY_BONUS = 0.45;
  const DENSITY2_GOAL_PROGRESS_BONUS = 1.15;
  const DENSITY2_GOAL_HEADING_ADAPT = 0.45;
  const DENSITY2_SPEED_MULTIPLIER = 1.20;
  const UNIT_SPEED = 48;
  const HEADING_ADAPT = 0.20;
  const SNAP_ROAD_SCREEN_PX = 18;
  const SNAP_ENDPOINT_SCREEN_PX = 28;
  const HESITATION_DEADZONE_RAD = 12 * Math.PI / 180;
  const HESITATION_EXPONENT = 1.25;
  const HESITATION_MAX_MS = 90;
  const DEAD_END_MS = 220;
  const DEAD_END_WAIT_PASSES = 2;
 
  const HOME_VIEW_CLEAR_RADIUS = 118;
  const HOME_VIEW_FADE_RADIUS = 136;
  const GENERATION_RECOVERY_THRESHOLD = 1;
  const GENERATION_THRESHOLD = 100;
 
  const FRIENDLY_HP = 3;
  const WILDLIFE_HP = 2;
  const CONTACT_DAMAGE = 1;
  const CONTACT_RADIUS = 22;
  const DISENGAGE_DISTANCE = 60;
  const DISENGAGE_MAX_STEP = 16;
  const ENVIRONMENT_RADIUS = 11;
  const ENEMY_DETECT_RADIUS = 260;
  const FRIENDLY_INTERCEPT_RADIUS = 110;
  const ENEMY_SPEED = 36;
  const ENEMY_INK_CLEARANCE = 9;
  const WORLD_MARGIN = 24;
  const DENSE_SUPPORT_RADIUS = 6;
 
  const landmarks = STAGE.landmarks.map(item => ({
    ...item,
    connected: false,
    observed: false,
    cells: [],
    keys: new Set()
  }));
 
  const landmarkState = {
    landmarks,
    connectedIds: new Set(),
    observedIds: new Set()
  };
  window.__INKFRONT_LANDMARK_STATE = landmarkState;
 
  function normalizeAngle(angle) {
    let value = angle % (Math.PI * 2);
    if (value > Math.PI) value -= Math.PI * 2;
    if (value < -Math.PI) value += Math.PI * 2;
    return value;
  }
 
  function blendAngle(from, to, amount) {
    return normalizeAngle(from + normalizeAngle(to - from) * amount);
  }
 
  function poolCenter() {
    return {
      x: STAGE.home.x,
      y: STAGE.home.y + STAGE.home.poolOffsetY
    };
  }
 
  function landmarkViewPoint(landmark) {
    return {
      x: Number.isFinite(landmark.viewX) ? landmark.viewX : landmark.x,
      y: Number.isFinite(landmark.viewY) ? landmark.viewY : landmark.y
    };
  }
 
  function landmarkPoolPoint(landmark) {
    return {
      x: Number.isFinite(landmark.poolX) ? landmark.poolX : landmark.x,
      y: Number.isFinite(landmark.poolY) ? landmark.poolY : landmark.y + 3
    };
  }
 
  function treeMarkup(shadow = false) {
    if (shadow) {
      return `<svg viewBox="0 0 78 105" aria-hidden="true"><path d="M31 101l-3-27C15 71 10 58 17 49 7 42 13 26 25 25c1-15 23-21 31-8 13-1 20 15 12 25 10 8 5 26-8 29l-4 30Z" fill="${SHADOW_COLOR}"/></svg>`;
    }
    return `<svg viewBox="0 0 78 105" aria-hidden="true"><path class="paper" d="M31 101l-3-27C15 71 10 58 17 49 7 42 13 26 25 25c1-15 23-21 31-8 13-1 20 15 12 25 10 8 5 26-8 29l-4 30Z"/><g class="ol"><path d="M35 94l-2-31h12l-2 31Z" fill="#9b7659"/><path d="M21 60c-8-7-2-18 8-18-3-9 10-15 16-8 7-7 18 1 15 10 9 2 9 14 1 18-10 6-31 6-40-2Z" fill="#6f936c"/></g></svg>`;
  }
 
  function rockMarkup(shadow = false) {
    if (shadow) {
      return `<svg viewBox="0 0 66 48" aria-hidden="true"><path d="M5 39 12 20 25 8l18 3 16 16 2 13c-12 7-45 7-56-1Z" fill="${SHADOW_COLOR}"/></svg>`;
    }
    return `<svg viewBox="0 0 66 48" aria-hidden="true"><path class="paper" d="M5 39 12 20 25 8l18 3 16 16 2 13c-12 7-45 7-56-1Z"/><g class="ol"><path d="m11 36 7-14 10-8 12 2 13 12 2 9c-10 5-35 5-44-1Z" fill="#9a9993"/><path d="m28 14 5 10 13-6M18 22l12 6" fill="none" stroke="#7f7e79"/></g></svg>`;
  }
 
  function redInkMarkup(shadow = false) {
    if (shadow) {
      return `<svg viewBox="0 0 72 92" aria-hidden="true"><path d="M24 84 18 33l8-9v-9h20v9l8 9-6 51Z" fill="${SHADOW_COLOR}"/></svg>`;
    }
    return `<svg viewBox="0 0 72 92" aria-hidden="true"><path class="paper" d="M24 84 18 33l8-9v-9h20v9l8 9-6 51Z"/><g class="ol"><path d="M27 19h18v10l5 7-4 43H26l-4-43 5-7Z" fill="#fffdf8"/><rect x="27" y="13" width="18" height="10" rx="2" fill="#66625f"/><path d="M25 51h22l-2 27H27Z" fill="#c94b4e"/><path d="M31 57c4-5 7 4 12-1" fill="none" stroke="#f7d7d7" stroke-width="2"/></g></svg>`;
  }
 
  function relayMarkup(shadow = false) {
    if (shadow) {
      return `<svg viewBox="0 0 92 78" aria-hidden="true"><path d="M10 69V33l15-9V12h42v12l15 9v36Z" fill="${SHADOW_COLOR}"/></svg>`;
    }
    return `<svg viewBox="0 0 92 78" aria-hidden="true"><path class="paper" d="M10 69V33l15-9V12h42v12l15 9v36Z"/><g class="ol"><path d="M16 65V36l14-8V18h32v10l14 8v29Z" fill="#f2ead6"/><path d="M35 65V47c0-7 22-7 22 0v18Z" fill="#596775"/><path d="M29 28h34M23 38h46" fill="none" stroke="#7a7468"/><path d="M65 18V7m0 2h14l-4 4 4 4H65" fill="#596775"/></g></svg>`;
  }
 
  function landmarkMarkup(landmark, shadow = false) {
    if (landmark.type === 'tree') return treeMarkup(shadow);
    if (landmark.type === 'rock') return rockMarkup(shadow);
    if (landmark.type === 'red-ink') return redInkMarkup(shadow);
    if (landmark.type === 'relay') return relayMarkup(shadow);
    return '';
  }
 
  function installScene() {
    const world = document.getElementById('world');
    const fog = document.getElementById('fog');
    if (!world || !fog) return;
 
    const style = document.createElement('style');
    style.id = 'inkfrontStageRuntimeStyle';
    style.textContent = `
      #neutralInkCanvas {
        position: absolute;
        inset: 0;
        z-index: 4;
        width: ${STAGE.world.width}px;
        height: ${STAGE.world.height}px;
        pointer-events: none;
      }
      .if-landmark-real,
      .if-landmark-shadow {
        position: absolute;
        pointer-events: none;
        transform: translate(-50%, -100%);
        transform-origin: 50% 100%;
      }
      .if-landmark-real { z-index: 6; filter: drop-shadow(0 3px 2px #0002); }
      .if-landmark-shadow { z-index: 9; filter: none; }
      .if-landmark-real svg,
      .if-landmark-shadow svg { width: 100%; height: 100%; display: block; overflow: visible; }
      .if-landmark-real.tree, .if-landmark-shadow.tree { width: 88px; height: 120px; }
      .if-landmark-real.rock, .if-landmark-shadow.rock { width: 82px; height: 59px; }
      .if-landmark-real.red-ink, .if-landmark-shadow.red-ink { width: 78px; height: 100px; }
      .if-landmark-real.relay, .if-landmark-shadow.relay { width: 104px; height: 88px; }
      .if-landmark-shadow.connected { display: none; }
      .home-base { z-index: 14 !important; pointer-events: none !important; }
      .unit-layer { z-index: 15 !important; }
      .soldier[data-hp]::after,
      .soldier[data-friendly-hp]::after {
        content: attr(data-hp) attr(data-friendly-hp);
        position: absolute;
        left: 50%;
        top: -4px;
        min-width: 22px;
        height: 20px;
        padding: 0 5px;
        transform: translateX(-50%);
        border-radius: 10px;
        background: rgba(255,255,255,.92);
        border: 1px solid rgba(70,70,70,.18);
        color: #4b5056;
        font-size: 12px;
        font-weight: 800;
        line-height: 18px;
        text-align: center;
      }
      .soldier[data-hp]::after { color: #825054; }
      .soldier.if-contact { animation: ifContactBump 150ms ease-out; }
      @keyframes ifContactBump {
        0% { filter: drop-shadow(0 3px 2px #0002) brightness(1); }
        45% { filter: drop-shadow(0 3px 2px #0002) brightness(1.45); }
        100% { filter: drop-shadow(0 3px 2px #0002) brightness(1); }
      }
    `;
    document.head.appendChild(style);
 
    const neutralCanvas = document.createElement('canvas');
    neutralCanvas.id = 'neutralInkCanvas';
    neutralCanvas.width = STAGE.world.width;
    neutralCanvas.height = STAGE.world.height;
    neutralCanvas.setAttribute('aria-hidden', 'true');
    world.insertBefore(neutralCanvas, fog);
 
    for (const landmark of landmarks) {
      if (!['tree', 'rock', 'red-ink', 'relay'].includes(landmark.type)) continue;
 
      const real = document.createElement('div');
      real.id = `landmarkReal-${landmark.id}`;
      real.className = `if-landmark-real ${landmark.type}`;
      real.style.left = `${landmark.x}px`;
      real.style.top = `${landmark.y}px`;
      real.innerHTML = landmarkMarkup(landmark, false);
      world.insertBefore(real, fog);
 
      if (landmark.silhouette) {
        const shadow = document.createElement('div');
        shadow.id = `landmarkShadow-${landmark.id}`;
        shadow.className = `if-landmark-shadow ${landmark.type}`;
        shadow.style.left = `${landmark.x}px`;
        shadow.style.top = `${landmark.y}px`;
        shadow.innerHTML = landmarkMarkup(landmark, true);
        world.insertBefore(shadow, document.getElementById('ink'));
      }
    }
  }
 
  function buildLandmarkPoolCells(engine, landmark) {
    const center = landmarkPoolPoint(landmark);
    const rx = landmark.poolRx ?? DEFAULT_POOL_RX;
    const ry = landmark.poolRy ?? DEFAULT_POOL_RY;
    const latticeCenter = engine.worldToLattice(center.x, center.y);
    const u0 = Math.round(latticeCenter.u);
    const v0 = Math.round(latticeCenter.v);
    const span = 18;
    const cells = [];
 
    for (let u = u0 - span; u <= u0 + span; u += 1) {
      for (let v = v0 - span; v <= v0 + span; v += 1) {
        const point = engine.latticeToWorld(u, v);
        const dx = (point.x - center.x) / rx;
        const dy = (point.y - center.y) / ry;
        if (dx * dx + dy * dy > 1) continue;
        cells.push({ key: engine.key(u, v), u, v, x: point.x, y: point.y });
      }
    }
    return cells;
  }
 
  function renderNeutralInk(engine) {
    const canvas = document.getElementById('neutralInkCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
 
    for (const landmark of landmarks) {
      if ((landmark.connected && landmark.type !== 'enemy') || landmark.type === 'relay') continue;
      ctx.fillStyle = landmark.type === 'enemy' ? ENEMY_INK_COLOR : NEUTRAL_COLOR;
      for (const cell of landmark.cells) {
        ctx.beginPath();
        const h = 4.2 * 2.04 / 2;
        ctx.moveTo(cell.x, cell.y - h);
        ctx.lineTo(cell.x + h, cell.y);
        ctx.lineTo(cell.x, cell.y + h);
        ctx.lineTo(cell.x - h, cell.y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
 
  function updateLandmarkShadows() {
    for (const landmark of landmarks) {
      const shadow = document.getElementById(`landmarkShadow-${landmark.id}`);
      if (shadow) shadow.classList.toggle('connected', landmark.connected);
    }
  }
 
  class StageFogRenderer extends BaseFogRenderer {
    constructor(canvas, options = {}) {
      super(canvas, options);
      this.landmarkStamp = this.createRevealStamp(LANDMARK_CLEAR, LANDMARK_FADE, 1);
      this.homeStamp = this.createRevealStamp(HOME_VIEW_CLEAR_RADIUS, HOME_VIEW_FADE_RADIUS, 1);
    }
 
    drawConnectedLandmarkMask() {
      const ctx = this.middleCtx;
      ctx.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      for (const landmark of landmarks) {
        if (!landmark.connected) continue;
        this.drawStamp(ctx, landmarkViewPoint(landmark), this.landmarkStamp);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
 
    rebuild(options = {}) {
      super.rebuild(options);
      this.drawConnectedLandmarkMask();
    }
 
    markLandmarkConnected() {
      this.drawConnectedLandmarkMask();
    }
 
    render(options = {}) {
      super.render({ ...(options ?? {}), homePoint: poolCenter() });
      const observed = landmarks.filter(item => item.connected && item.observed);
      if (!observed.length) return;
 
      const ctx = this.ctx;
      ctx.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
      for (const landmark of observed) {
        this.drawStamp(ctx, landmarkViewPoint(landmark), this.landmarkStamp);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
  window.FogRenderer = StageFogRenderer;
 
  class StageInkEngine extends BaseInkEngine {
    constructor(canvas, options = {}) {
      super(canvas, options);
      this.endpointAnchors = new Map();
      this.nextEndpointAnchorId = 1;
      this.homeRootKeys = new Set();
      this.homeArea = null;
 
      for (const landmark of landmarks) {
        landmark.connected = false;
        landmark.observed = false;
        landmark.cells = buildLandmarkPoolCells(this, landmark);
        landmark.keys = new Set(landmark.cells.map(cell => cell.key));
      }
      this.seedRelayUnderlay();
      this.render();
      renderNeutralInk(this);
      updateLandmarkShadows();
    }
 
    seedRelayUnderlay() {
      for (const landmark of landmarks) {
        if (landmark.type !== 'relay') continue;
        const density = Math.max(1, Math.min(3, Number(landmark.baseDensity) || 2));
        for (const source of landmark.cells ?? []) {
          const current = this.cells.get(source.key);
          if (current) continue;
          this.cells.set(source.key, {
            ...source,
            ink: 'black',
            d: density,
            createdAt: performance.now(),
            __relayUnderlay: landmark.id
          });
        }
      }
    }
 
    pointToHomeDistance() {
      return Infinity;
    }
 
    touchesHome(cell) {
      return Boolean(cell?.key && this.homeRootKeys.has(cell.key));
    }
 
    currentZoom() {
      const rect = this.canvas?.getBoundingClientRect?.();
      if (!rect?.width || !this.canvas?.width) return 1;
      return Math.max(0.05, rect.width / this.canvas.width);
    }
 
    screenReach(screenPx) {
      return screenPx / this.currentZoom();
    }
 
    anchorIsActive(anchor) {
      if (!anchor) return false;
      if (anchor.key && this.activeKeys.has(anchor.key)) return true;
      return this.coveredCells(anchor.x, anchor.y)
        .some(cell => this.activeKeys.has(cell.key));
    }
 
    nearestEndpointAnchor(point, maxDistance, activeOnly = false) {
      let nearest = null;
      let nearestDistance = maxDistance;
      for (const [id, anchor] of this.endpointAnchors) {
        if (activeOnly && !this.anchorIsActive(anchor)) continue;
        const distance = Math.hypot(anchor.x - point.x, anchor.y - point.y);
        if (distance > nearestDistance) continue;
        nearest = { id, anchor, distance };
        nearestDistance = distance;
      }
      return nearest;
    }
 
    nearestExistingRoad(point, maxDistance) {
      let nearest = null;
      let nearestDistance = maxDistance;
      for (const [key, cell] of this.cells) {
        if (this.stroke?.newKeys?.has(key)) continue;
        const distance = Math.hypot(cell.x - point.x, cell.y - point.y);
        if (distance > nearestDistance) continue;
        nearest = { point: { x: cell.x, y: cell.y }, distance, key };
        nearestDistance = distance;
      }
      return nearest;
    }
 
    chooseSnap(road, endpoint, roadReach, endpointReach) {
      if (!road) return endpoint
        ? { point: { x: endpoint.anchor.x, y: endpoint.anchor.y }, distance: endpoint.distance, level: 2, endpointId: endpoint.id }
        : null;
      if (!endpoint) return { point: road.point, distance: road.distance, level: 1, endpointId: null };
 
      const roadScore = road.distance / Math.max(roadReach, 0.001);
      const endpointScore = endpoint.distance / Math.max(endpointReach, 0.001);
      if (endpointScore < roadScore) {
        return { point: { x: endpoint.anchor.x, y: endpoint.anchor.y }, distance: endpoint.distance, level: 2, endpointId: endpoint.id };
      }
      return { point: road.point, distance: road.distance, level: 1, endpointId: null };
    }
 
    nearestActivePoint(point, maxDistance = Infinity) {
      const roadReach = Number.isFinite(maxDistance)
        ? Math.max(maxDistance, this.screenReach(SNAP_ROAD_SCREEN_PX))
        : maxDistance;
      const endpointReach = Number.isFinite(maxDistance)
        ? Math.max(maxDistance, this.screenReach(SNAP_ENDPOINT_SCREEN_PX))
        : maxDistance;
      const road = super.nearestActivePoint(point, roadReach);
      const endpoint = this.nearestEndpointAnchor(point, endpointReach, true);
      const choice = this.chooseSnap(road, endpoint, roadReach, endpointReach);
      return choice ? { point: choice.point, distance: choice.distance } : null;
    }
 
    endSnapCandidate(point) {
      const roadReach = this.screenReach(SNAP_ROAD_SCREEN_PX);
      const endpointReach = this.screenReach(SNAP_ENDPOINT_SCREEN_PX);
      const road = this.nearestExistingRoad(point, roadReach);
      const endpoint = this.nearestEndpointAnchor(point, endpointReach, false);
      return this.chooseSnap(road, endpoint, roadReach, endpointReach);
    }
 
    touchedEndpointAnchorIds() {
      if (!this.stroke?.hasBlankStamp || !this.touched?.size) return [];
      const ids = [];
      for (const [id, anchor] of this.endpointAnchors) {
        const touched = this.coveredCells(anchor.x, anchor.y)
          .some(cell => this.touched.has(cell.key));
        if (touched) ids.push(id);
      }
      return ids;
    }
 
    resolveEndpointPoint(point, newKeys) {
      if (!point || !newKeys?.length) return null;
      let nearestNew = null;
      let nearestDistance = Infinity;
      for (const key of newKeys) {
        const cell = this.cells.get(key);
        if (!cell) continue;
        const distance = Math.hypot(cell.x - point.x, cell.y - point.y);
        if (distance < nearestDistance) {
          nearestNew = cell;
          nearestDistance = distance;
        }
      }
      if (!nearestNew) return null;
      if (nearestDistance <= this.getStampReach()) return { x: point.x, y: point.y, key: nearestNew.key };
      return { x: nearestNew.x, y: nearestNew.y, key: nearestNew.key };
    }
 
    addEndpointAnchor(point) {
      if (!point) return;
      this.endpointAnchors.set(this.nextEndpointAnchorId++, {
        x: point.x,
        y: point.y,
        key: point.key ?? null
      });
    }
 
    groupTouchesActive(landmark) {
      for (const cell of landmark.cells) {
        if (this.activeKeys.has(cell.key)) return true;
        for (const [du, dv] of NEIGHBORS) {
          if (this.activeKeys.has(this.key(cell.u + du, cell.v + dv))) return true;
        }
      }
      return false;
    }
 
    convertLandmark(landmark) {
      if (!landmark || landmark.connected) return false;
      landmark.connected = true;
      landmarkState.connectedIds.add(landmark.id);
      const addedCells = [];
 
      if (landmark.type !== 'enemy') {
        for (const neutralCell of landmark.cells) {
          const current = this.cells.get(neutralCell.key);
          if (current) continue;
          const cell = {
            ...neutralCell,
            ink: 'black',
            d: 1,
            createdAt: performance.now(),
            __neutralConverted: landmark.id
          };
          this.cells.set(cell.key, cell);
          addedCells.push(cell);
        }
      }
 
      this.render();
      this.refreshConnectivity(false);
      const update = this.setNetworkUpdate({
        topologyChanged: addedCells.length > 0,
        densityChanged: false,
        visualChanged: true,
        resourceChanged: false,
        fullTopologyRebuild: true,
        addedCells,
        activatedCells: [...this.activePoints],
        densityChangedCells: []
      });
      this.notify('topology', update);
      renderNeutralInk(this);
      updateLandmarkShadows();
      window.__INKFRONT_RUNTIME?.fog?.markLandmarkConnected?.();
      return true;
    }
 
    evaluateNeutralConnections() {
      for (const landmark of landmarks) {
        if (landmark.connected || !this.groupTouchesActive(landmark)) continue;
        this.convertLandmark(landmark);
      }
    }
 
    endStroke() {
      if (!this.stroke) {
        super.endStroke();
        return;
      }
 
      if (this.last && !(this.stroke.lastOriginalKeys?.length)) {
        const snap = this.endSnapCandidate(this.last);
        if (snap && snap.distance > 0.01) {
          this.segment(this.last, snap.point);
          this.last = snap.point;
        }
      }
 
      const touchedAnchorIds = this.touchedEndpointAnchorIds();
      const hadBlankStamp = Boolean(this.stroke.hasBlankStamp);
      const endedOnOriginal = Boolean(this.stroke.lastOriginalKeys?.length);
      const newKeys = [...this.stroke.newKeys];
      const endpointPoint = hadBlankStamp && !endedOnOriginal
        ? this.resolveEndpointPoint(this.last, newKeys)
        : null;
 
      super.endStroke();
 
      if (hadBlankStamp) {
        for (const id of touchedAnchorIds) this.endpointAnchors.delete(id);
        if (endpointPoint) this.addEndpointAnchor(endpointPoint);
      }
      this.evaluateNeutralConnections();
    }
 
    renderNeutralInkLayer() {
      renderNeutralInk(this);
    }
 
    updateLandmarkShadowsLayer() {
      updateLandmarkShadows();
    }
 
    resetLandmarks() {
      landmarkState.connectedIds.clear();
      landmarkState.observedIds.clear();
      for (const landmark of landmarks) {
        landmark.connected = false;
        landmark.observed = false;
      }
      renderNeutralInk(this);
      updateLandmarkShadows();
    }
 
    clearAll() {
      this.endpointAnchors.clear();
      this.nextEndpointAnchorId = 1;
      this.homeRootKeys.clear();
      super.clearAll();
      this.resetLandmarks();
    }
  }
  window.InkEngine = StageInkEngine;
 
  function generationThreshold(game) {
    if (!game || game.occupiedUnits() >= STAGE.maxUnits) return null;
    return game.occupiedUnits() === 0
      ? GENERATION_RECOVERY_THRESHOLD
      : GENERATION_THRESHOLD;
  }
 
  class StageSandboxGame extends BaseSandboxGame {
    constructor(options) {
      super(options);
      this.consumedDensity3Keys = new Set();
      this.activeDensity3Snapshot = new Set();
      this.suspendAreaGeneration = false;
      this.density2GoalDistance = new Map();
      this.combatController = null;
      this.stageClearSent = false;
      this.home = poolCenter();
    }
 
    spawnUnit(cell = null) {
      if (this.occupiedUnits() >= STAGE.maxUnits) return;
      const before = this.units.length;
      super.spawnUnit(cell);
      if (this.units.length <= before) return;
 
      const unit = this.units[this.units.length - 1];
      unit.hesitationScale = 0.85 + Math.random() * 0.30;
      unit.hesitateUntil = 0;
      unit.hesitationReady = false;
      unit.hesitationRevision = this.networkRevision;
      unit.deadEndWaitCount = 0;
      if (STAGE.combat) {
        unit.hp = FRIENDLY_HP;
        unit.lastStandUsed = false;
        unit.element?.setAttribute('data-friendly-hp', String(unit.hp));
      }
    }
 
    spawnFromDensity3() {}
 
    physicalInkCells() {
      const map = new Map(
        [...this.engine.cells.values()]
          .filter(cell => cell?.ink === 'black' && cell.d >= 1)
          .map(cell => [cell.key, cell])
      );
      for (const landmark of landmarkState?.landmarks ?? []) {
        if (landmark.type !== 'enemy') continue;
        for (const cell of landmark.cells ?? []) {
          if (map.has(cell.key) || this.engine.cells.has(cell.key)) continue;
          map.set(cell.key, { ...cell, ink: 'enemy', d: 0, __enemyInk: landmark.id });
        }
      }
      return [...map.values()];
    }
 
    syncNetwork(forceFull = false) {
      const update = this.engine.getNetworkUpdate?.() ?? null;
      if (!forceFull && update && update.revision === this.networkRevision) return;
 
      const previousActiveDensity3 = new Set(this.activeDensity3Snapshot ?? []);
      const physicalCells = this.physicalInkCells();
      this.nav = new Map(physicalCells.map(cell => [cell.key, cell]));
      this.rebuildFreshRoute(physicalCells);
      this.rebuildSpawnZones(
        (this.engine.activePoints ?? []).filter(cell => cell?.ink === 'black' && cell.d >= 3)
      );
      this.reconcileUnitsWithNav();
      if (update) this.networkRevision = update.revision;
 
      this.rebuildDensity2GoalRoutes();
      this.pruneConsumedDensity3();
      const currentActiveDensity3 = new Set(this.density3Keys);
      const density3Grew = [...currentActiveDensity3].some(key => !previousActiveDensity3.has(key));
      this.activeDensity3Snapshot = currentActiveDensity3;
      if (density3Grew && !this.suspendAreaGeneration) this.evaluateDensity3Generation();
    }
 
    pruneConsumedDensity3() {
      for (const key of [...this.consumedDensity3Keys]) {
        const cell = this.engine.cells.get(key);
        if (cell?.ink === 'black' && cell.d >= 3 && this.engine.activeKeys.has(key)) continue;
        this.consumedDensity3Keys.delete(key);
      }
    }
 
    consumeAndSpawnFromComponent(root) {
      const members = this.density3Members.get(root) ?? [];
      const unspent = members.filter(key => !this.consumedDensity3Keys.has(key));
      const threshold = generationThreshold(this);
      if (threshold === null || unspent.length < threshold) return false;
 
      const spend = unspent.slice(0, threshold);
      for (const key of spend) this.consumedDensity3Keys.add(key);
      const spawnKey = spend[Math.floor(Math.random() * spend.length)];
      const spawnCell = this.nav.get(spawnKey) ?? null;
      const before = this.units.length;
      this.spawnUnit(spawnCell);
      if (this.units.length <= before) {
        for (const key of spend) this.consumedDensity3Keys.delete(key);
        return false;
      }
      return true;
    }
 
    evaluateDensity3Generation() {
      if (this.suspendAreaGeneration || !this.density3Roots.size) return;
      let generated = true;
      while (generated && this.occupiedUnits() < STAGE.maxUnits) {
        generated = false;
        for (const root of [...this.density3Roots]) {
          if (!this.consumeAndSpawnFromComponent(root)) continue;
          generated = true;
          break;
        }
      }
    }
 
    resetObjectives() {
      this.enemyCommitted = 0;
      this.enemyCaptured = false;
      this.stageClearSent = false;
      if (!this.enemyBase) return;
      this.enemyBase.classList.remove('activated', 'captured');
      this.enemyBase.setAttribute('aria-label', `敵拠点 制圧 0/${STAGE.enemyBase.captureRequired}`);
      const state = this.enemyBase.querySelector('.enemy-state');
      if (state) state.textContent = `0/${STAGE.enemyBase.captureRequired}`;
    }
 
    updateEnemyState() {
      if (!this.enemyBase) return;
      const state = this.enemyBase.querySelector('.enemy-state');
      if (this.enemyCommitted >= STAGE.enemyBase.captureRequired) {
        this.enemyCaptured = true;
        this.enemyBase.classList.add('captured', 'activated');
        this.enemyBase.setAttribute('aria-label', '敵拠点 制圧済み');
        if (state) state.textContent = `${STAGE.enemyBase.captureRequired}/${STAGE.enemyBase.captureRequired}`;
        const label = document.getElementById('stageLabel');
        if (label) label.textContent = `${STAGE.title} CLEAR`;
        if (!this.stageClearSent) {
          this.stageClearSent = true;
          window.dispatchEvent(new CustomEvent('inkfront-stage-clear', { detail: { stage: STAGE.id } }));
        }
        return;
      }
 
      this.enemyBase.setAttribute(
        'aria-label',
        `敵拠点 制圧 ${this.enemyCommitted}/${STAGE.enemyBase.captureRequired}`
      );
      if (state) state.textContent = `${this.enemyCommitted}/${STAGE.enemyBase.captureRequired}`;
    }
 
    checkObjectiveInteractions(unit) {
      if (!unit?.key || !this.nav.has(unit.key)) return false;
      if (this.enemyCaptured || !this.enemyBasePoint) return false;
      const distance = Math.hypot(
        unit.x - this.enemyBasePoint.x,
        unit.y - this.enemyBasePoint.y
      );
      if (distance > STAGE.enemyBase.captureRadius) return false;
      return this.commitUnitToEnemy(unit);
    }
 
    hesitationDelay(unit, current, next, deadEnd) {
      const scale = unit.hesitationScale ?? 1;
      if (deadEnd) return DEAD_END_MS * scale;
      const desiredAngle = normalizeAngle(unit.headingAngle + unit.wanderAngle);
      const moveAngle = this.candidateDirection(current, next);
      const mismatch = Math.abs(normalizeAngle(moveAngle - desiredAngle));
      if (mismatch <= HESITATION_DEADZONE_RAD) return 0;
      const ratio = Math.min(
        1,
        (mismatch - HESITATION_DEADZONE_RAD) / (Math.PI - HESITATION_DEADZONE_RAD)
      );
      return HESITATION_MAX_MS * Math.pow(ratio, HESITATION_EXPONENT) * scale;
    }
 
    routeDensity(cell) {
      if (!cell?.key) return cell?.d ?? 0;
      return this.engine.cells.get(cell.key)?.d ?? cell.d ?? 0;
    }
 
    rebuildDensity2GoalRoutes() {
      this.density2GoalDistance.clear();
      if (!this.enemyBasePoint || this.enemyCaptured) return;
      const queue = [];
      for (const cell of this.nav.values()) {
        if (this.routeDensity(cell) < 2) continue;
        const distanceToGoal = Math.hypot(
          cell.x - this.enemyBasePoint.x,
          cell.y - this.enemyBasePoint.y
        );
        if (distanceToGoal > STAGE.enemyBase.captureRadius) continue;
        this.density2GoalDistance.set(cell.key, 0);
        queue.push(cell);
      }
 
      for (let index = 0; index < queue.length; index += 1) {
        const cell = queue[index];
        const distance = this.density2GoalDistance.get(cell.key);
        for (const neighbor of this.neighborsOf(cell)) {
          if (this.routeDensity(neighbor) < 2) continue;
          if (this.density2GoalDistance.has(neighbor.key)) continue;
          this.density2GoalDistance.set(neighbor.key, distance + 1);
          queue.push(neighbor);
        }
      }
    }
 
    density2GoalScore(current, neighbor) {
      const nextDistance = this.density2GoalDistance.get(neighbor.key);
      if (!Number.isFinite(nextDistance)) return { bonus: 0, towardGoal: false };
      const currentDistance = this.density2GoalDistance.get(current.key);
      if (!Number.isFinite(currentDistance)) {
        return { bonus: DENSITY2_GOAL_ENTRY_BONUS, towardGoal: true };
      }
      if (nextDistance < currentDistance) {
        return {
          bonus: DENSITY2_GOAL_ENTRY_BONUS + DENSITY2_GOAL_PROGRESS_BONUS,
          towardGoal: true
        };
      }
      return { bonus: 0, towardGoal: false };
    }
 
    chooseNextKey(unit, now) {
      if (!unit.key) return null;
      const current = this.nav.get(unit.key);
      if (!current) return null;
 
      const combatChoice = this.combatController?.chooseFriendlyNext?.(unit, current);
      if (combatChoice) return combatChoice.key;
 
      this.updateWander(unit, now);
      const fresh = this.freshInfluenceAt(current, now);
      if (fresh) unit.headingAngle = blendAngle(unit.headingAngle, fresh.angle, fresh.strength);
 
      let neighbors = this.neighborsOf(current);
      if (!neighbors.length) return null;
      if (neighbors.length > 1 && unit.previousKey) {
        const forward = neighbors.filter(cell => cell.key !== unit.previousKey);
        if (forward.length) neighbors = forward;
      }
 
      const desiredAngle = normalizeAngle(unit.headingAngle + unit.wanderAngle);
      let best = null;
      let bestScore = -Infinity;
      let bestTowardGoal = false;
      for (const neighbor of neighbors) {
        const angle = this.candidateDirection(current, neighbor);
        const densityBonus = this.routeDensity(neighbor) >= 2 ? DENSITY2_ROUTE_BONUS : 0;
        const goal = this.density2GoalScore(current, neighbor);
        const score = Math.cos(normalizeAngle(angle - desiredAngle)) + densityBonus + goal.bonus;
        if (score <= bestScore) continue;
        best = neighbor;
        bestScore = score;
        bestTowardGoal = goal.towardGoal;
      }
      if (!best) return null;
      const moveAngle = this.candidateDirection(current, best);
      unit.headingAngle = blendAngle(
        unit.headingAngle,
        moveAngle,
        bestTowardGoal ? DENSITY2_GOAL_HEADING_ADAPT : HEADING_ADAPT
      );
      return best.key;
    }
 
    moveUnit(unit, dt, now) {
      this.attachWaitingUnit(unit);
      if (!unit.key) return;
 
      if (unit.hesitateUntil) {
        if (unit.hesitationRevision !== this.networkRevision) {
          unit.hesitateUntil = 0;
          unit.hesitationReady = false;
          unit.deadEndWaitCount = 0;
        } else if (now < unit.hesitateUntil) {
          return;
        } else {
          unit.hesitateUntil = 0;
          unit.hesitationReady = true;
        }
      }
 
      if (!unit.nextKey) {
        const current = this.nav.get(unit.key);
        if (!current) return;
        const neighbors = this.neighborsOf(current);
        const deadEnd = Boolean(
          unit.previousKey &&
          neighbors.length === 1 &&
          neighbors[0].key === unit.previousKey
        );
        const nextKey = this.chooseNextKey(unit, now);
        if (!nextKey) return;
        const next = this.nav.get(nextKey);
        if (!next) return;
 
        if (deadEnd && unit.deadEndWaitCount < DEAD_END_WAIT_PASSES) {
          const delay = this.hesitationDelay(unit, current, next, true);
          if (delay >= 4) {
            unit.deadEndWaitCount += 1;
            unit.hesitateUntil = now + delay;
            unit.hesitationRevision = this.networkRevision;
            unit.hesitationReady = false;
            return;
          }
        }
 
        if (!deadEnd && !unit.hesitationReady) {
          const delay = this.hesitationDelay(unit, current, next, false);
          if (delay >= 4) {
            unit.hesitateUntil = now + delay;
            unit.hesitationRevision = this.networkRevision;
            return;
          }
        }
 
        unit.hesitationReady = false;
        unit.deadEndWaitCount = 0;
        unit.nextKey = nextKey;
        unit.progress = 0;
      }
 
      const from = this.nav.get(unit.key);
      const to = this.nav.get(unit.nextKey);
      if (!from || !to) {
        unit.nextKey = null;
        unit.progress = 0;
        return;
      }
 
      const moveDx = to.x - from.x;
      this.updateUnitFacing(unit, moveDx);
 
      const distance = Math.max(0.001, Math.hypot(moveDx, to.y - from.y));
      const dense = this.routeDensity(from) >= 2 && this.routeDensity(to) >= 2;
      const speed = UNIT_SPEED * (dense ? DENSITY2_SPEED_MULTIPLIER : 1);
      unit.progress += speed * dt / distance;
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
 
    reset() {
      if (this.consumedDensity3Keys) this.consumedDensity3Keys.clear();
      if (this.activeDensity3Snapshot) this.activeDensity3Snapshot.clear();
      if (this.density2GoalDistance) this.density2GoalDistance.clear();
      this.suspendAreaGeneration = true;
      super.reset();
      while (this.units.length > STAGE.initialUnits) {
        const unit = this.units.pop();
        unit?.element?.remove();
      }
      this.activeDensity3Snapshot = new Set(this.density3Keys);
      this.rebuildDensity2GoalRoutes();
      this.suspendAreaGeneration = false;
      this.updateCounts();
    }
 
    updateCounts() {
      if (this.counts) this.counts.textContent = `兵 ${this.occupiedUnits()}/${STAGE.maxUnits}`;
      if (this.currentButton) this.currentButton.disabled = this.units.length === 0;
    }
  }
  window.SandboxGame = StageSandboxGame;
 
  function buildHomePoolCells(engine) {
    const center = poolCenter();
    const latticeCenter = engine.worldToLattice(center.x, center.y);
    const u0 = Math.round(latticeCenter.u);
    const v0 = Math.round(latticeCenter.v);
    const candidates = [];
    const span = 30;
 
    for (let u = u0 - span; u <= u0 + span; u += 1) {
      for (let v = v0 - span; v <= v0 + span; v += 1) {
        const point = engine.latticeToWorld(u, v);
        const dx = (point.x - center.x) / STAGE.home.poolRadiusX;
        const dy = (point.y - center.y) / STAGE.home.poolRadiusY;
        const ellipseScore = dx * dx + dy * dy;
        if (ellipseScore > 1.35) continue;
        candidates.push({
          key: engine.key(u, v),
          u,
          v,
          x: point.x,
          y: point.y,
          ellipseScore,
          centerDistance: Math.hypot(point.x - center.x, point.y - center.y)
        });
      }
    }
 
    candidates.sort((a, b) =>
      a.ellipseScore - b.ellipseScore ||
      a.centerDistance - b.centerDistance ||
      a.y - b.y ||
      a.x - b.x
    );
 
    return candidates.slice(0, STAGE.home.initialPoolCells).map(cell => ({
      key: cell.key,
      u: cell.u,
      v: cell.v,
      x: cell.x,
      y: cell.y,
      ink: 'black',
      d: 3,
      createdAt: 0,
      __initialHomePool: true
    }));
  }
 
  function removeFriendlyUnits(game) {
    for (const unit of game.units ?? []) unit.element?.remove();
    game.units = [];
    game.enemyCommitted = 0;
    game.enemyCaptured = false;
    game.stageClearSent = false;
    game.updateEnemyState?.();
    game.updateCounts?.();
  }
 
  function seedHomePool(engine, game, fog) {
    const cells = buildHomePoolCells(engine);
    if (cells.length !== STAGE.home.initialPoolCells) return false;
 
    game.suspendAreaGeneration = true;
    removeFriendlyUnits(game);
    game.consumedDensity3Keys.clear();
    game.activeDensity3Snapshot.clear();
 
    engine.cells.clear();
    for (const cell of cells) engine.cells.set(cell.key, cell);
    engine.homeRootKeys = new Set(cells.map(cell => cell.key));
    // Stage 3 relay underlay must be seeded after the home-pool clear.
    engine.seedRelayUnderlay?.();
    engine.render();
    engine.refreshConnectivity(false);
 
    const update = engine.setNetworkUpdate({
      topologyChanged: true,
      densityChanged: true,
      visualChanged: true,
      fullTopologyRebuild: true,
      addedCells: cells,
      activatedCells: [...engine.activePoints],
      densityChangedCells: cells
    });
    engine.notify('topology', update);
 
    game.syncNetwork(true);
    game.activeDensity3Snapshot = new Set(game.density3Keys);
    game.suspendAreaGeneration = false;
    game.evaluateDensity3Generation();
    game.updateCounts();
    fog.render({ homePoint: poolCenter() });
    return game.units.length === STAGE.initialUnits;
  }
 
  function hasDenseSupport(engine, unit) {
    const covered = engine.coveredCells(unit.x, unit.y, DENSE_SUPPORT_RADIUS);
    return covered.some(cell => {
      const current = engine.cells.get(cell.key);
      return current?.ink === 'black' && current.d >= 2;
    });
  }
 
  function createCombatController(engine, game) {
    if (!STAGE.combat) return null;
    const layer = document.getElementById('unitLayer');
    const enemies = [];
    let nextEnemyId = 1;
    let activeElapsedMs = 0;
    let nextReinforcementMs = Infinity;
    let reinforcementIndex = 0;
    let lastFrameAt = performance.now();
 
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
 
    function pointTouchesInk(x, y, radius = ENEMY_INK_CLEARANCE) {
      return engine.coveredCells(x, y, radius).some(cell => engine.cells.get(cell.key)?.ink === 'black');
    }
 
    function freePoint(x, y) {
      return x >= WORLD_MARGIN && y >= WORLD_MARGIN &&
        x <= STAGE.world.width - WORLD_MARGIN && y <= STAGE.world.height - WORLD_MARGIN &&
        !pointTouchesInk(x, y);
    }
 
    function beginDisengage(actor, point) {
      actor.disengage = { x: point.x, y: point.y, traveled: 0, lastX: actor.x, lastY: actor.y };
    }
 
    function updateDisengage(actor) {
      const state = actor?.disengage;
      if (!state) return false;
      const step = Math.hypot(actor.x - state.lastX, actor.y - state.lastY);
      state.lastX = actor.x;
      state.lastY = actor.y;
      if (Number.isFinite(step) && step > 0 && step <= DISENGAGE_MAX_STEP) state.traveled += step;
      if (state.traveled >= DISENGAGE_DISTANCE) {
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
      const target = nearest(unit, available, FRIENDLY_INTERCEPT_RADIUS);
      return target ? chooseToward(current, target) : null;
    }
 
    function createEnemyElement() {
      const element = document.createElement('div');
      element.className = 'soldier if-wildlife facing-right';
      element.innerHTML = '<img class="unit-token" src="./assets/wildlife.png" alt="" draggable="false">';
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
      enemy.element.style.left = `${enemy.x}px`;
      enemy.element.style.top = `${enemy.y}px`;
      updateEnemyFacing(enemy);
    }
 
    function spawnWildlife(point) {
      const now = performance.now();
      const enemy = {
        id: point.id ?? `wild-${nextEnemyId++}`,
        element: createEnemyElement(),
        x: point.x,
        y: point.y,
        hp: WILDLIFE_HP,
        heading: Math.atan2(370 - point.y, 850 - point.x),
        nextWanderAt: now + 500 + Math.random() * 900,
        mode: 'explore'
      };
      enemies.push(enemy);
      updateEnemyHp(enemy);
      renderEnemy(enemy);
    }
 
    function resetWildlife() {
      for (const enemy of enemies) enemy.element?.remove();
      enemies.length = 0;
      activeElapsedMs = 0;
      nextReinforcementMs = STAGE.id === 2 ? STAGE.enemyFirstReinforcementMs : Infinity;
      reinforcementIndex = 0;
      for (const point of STAGE.wildlife) spawnWildlife(point);
    }
 
    function angleDelta(a, b) {
      let value = (a - b) % (Math.PI * 2);
      if (value > Math.PI) value -= Math.PI * 2;
      if (value < -Math.PI) value += Math.PI * 2;
      return value;
    }
 
    function tryEnemyStep(enemy, angle, distance) {
      const offsets = [0, 0.32, -0.32, 0.68, -0.68, 1.05, -1.05, 1.45, -1.45, Math.PI];
      for (const offset of offsets) {
        const candidate = angle + offset;
        const x = enemy.x + Math.cos(candidate) * distance;
        const y = enemy.y + Math.sin(candidate) * distance;
        if (!freePoint(x, y)) continue;
        enemy.x = x;
        enemy.y = y;
        enemy.heading = candidate;
        return true;
      }
      return false;
    }
 
    function moveEnemy(enemy, dt, now) {
      if (updateDisengage(enemy)) {
        enemy.mode = 'disengage';
        const away = Math.atan2(enemy.y - enemy.disengage.y, enemy.x - enemy.disengage.x);
        enemy.heading += angleDelta(away, enemy.heading) * 0.72;
        tryEnemyStep(enemy, enemy.heading, ENEMY_SPEED * dt);
        return;
      }
 
      const target = nearest(enemy, game.units.filter(unit => !updateDisengage(unit)), ENEMY_DETECT_RADIUS);
      if (target) {
        enemy.mode = 'pursuit';
        const desired = Math.atan2(target.y - enemy.y, target.x - enemy.x);
        enemy.heading += angleDelta(desired, enemy.heading) * 0.42;
      } else {
        enemy.mode = 'explore';
        if (now >= enemy.nextWanderAt) {
          enemy.heading += (Math.random() * 2 - 1) * 1.15;
          enemy.nextWanderAt = now + 500 + Math.random() * 1100;
        }
      }
      tryEnemyStep(enemy, enemy.heading, ENEMY_SPEED * dt);
    }
 
    function bump(element) {
      if (!element) return;
      element.classList.remove('if-contact');
      void element.offsetWidth;
      element.classList.add('if-contact');
    }
 
    function damageInkAt(point) {
      const covered = engine.coveredCells(point.x, point.y, ENVIRONMENT_RADIUS);
      const removedKeys = [];
      const densityChangedCells = [];
      for (const cell of covered) {
        const current = engine.cells.get(cell.key);
        if (!current || current.ink !== 'black') continue;
        if (current.d > CONTACT_DAMAGE) {
          current.d -= CONTACT_DAMAGE;
          densityChangedCells.push(current);
        } else {
          engine.cells.delete(cell.key);
          removedKeys.push(cell.key);
        }
      }
      if (!removedKeys.length && !densityChangedCells.length) return;
      window.InkfrontCombatFX?.ink(point);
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
      const denseBefore = hasDenseSupport(engine, friendly);
      const contactPoint = {
        x: (friendly.x + enemy.x) / 2,
        y: (friendly.y + enemy.y) / 2
      };
      beginDisengage(friendly, contactPoint);
      beginDisengage(enemy, contactPoint);
 
      friendly.hp -= CONTACT_DAMAGE;
      enemy.hp -= CONTACT_DAMAGE;
      if (friendly.hp <= 0 && denseBefore && !friendly.lastStandUsed) {
        friendly.hp = 1;
        friendly.lastStandUsed = true;
        window.InkfrontCombatFX?.support(friendly, 'black');
      }
 
      window.InkfrontCombatFX?.contact(friendly, enemy, contactPoint);
      friendly.element?.setAttribute('data-friendly-hp', String(Math.max(0, friendly.hp)));
      updateEnemyHp(enemy);
      bump(friendly.element);
      bump(enemy.element);
      damageInkAt(contactPoint);
      recoilFriendly(friendly);
      recoilEnemy(enemy, friendly);
 
      if (friendly.hp <= 0) { window.InkfrontCombatFX?.death(friendly); removeFriendly(friendly); }
      if (enemy.hp <= 0) { window.InkfrontCombatFX?.death(enemy); removeEnemy(enemy); }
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
 
    function frame(now) {
      const dt = Math.min(0.05, Math.max(0, (now - lastFrameAt) / 1000));
      lastFrameAt = now;
      if (!game.paused && !game.stageTimedOut) {
        activeElapsedMs += dt * 1000;
        if (STAGE.id === 2 && !game.enemyCaptured && activeElapsedMs >= nextReinforcementMs) {
          const points = STAGE.wildlife.filter(point => freePoint(point.x, point.y));
          if (points.length) {
            const point = points[reinforcementIndex % points.length];
            spawnWildlife({ ...point, id: `wild-reinforcement-${++reinforcementIndex}` });
            window.InkfrontCombatFX?.reinforcement(point);
            nextReinforcementMs += STAGE.enemyReinforcementIntervalMs;
          }
        }
        for (const enemy of enemies) {
          moveEnemy(enemy, dt, now);
          renderEnemy(enemy);
        }
        processContacts();
      }
      requestAnimationFrame(frame);
    }
 
    requestAnimationFrame(frame);
    return { enemies, resetWildlife, chooseFriendlyNext, get reinforcementRemainingMs() { return Math.max(0, nextReinforcementMs - activeElapsedMs); } };
  }
 
  function updateLandmarkObservation(game, fog) {
    const nextObserved = new Set();
    for (const landmark of landmarks) {
      if (!landmark.connected) {
        landmark.observed = false;
        continue;
      }
      const point = landmarkViewPoint(landmark);
      const observed = game.units.some(unit =>
        Number.isFinite(unit.x) && Number.isFinite(unit.y) &&
        Math.hypot(unit.x - point.x, unit.y - point.y) <= LANDMARK_ARRIVAL_RADIUS
      );
      landmark.observed = observed;
      if (observed) nextObserved.add(landmark.id);
    }
 
    const changed = nextObserved.size !== landmarkState.observedIds.size ||
      [...nextObserved].some(id => !landmarkState.observedIds.has(id));
    if (changed) {
      landmarkState.observedIds = nextObserved;
      fog.render({ homePoint: poolCenter() });
    }
  }
 
  function showStageClear(game) {
    if (game.stageTimedOut) return;
    game.setPaused(true);
    const overlay = document.getElementById('stageClearOverlay');
    const title = document.getElementById('stageClearTitle');
    const message = document.getElementById('stageClearMessage');
    const action = document.getElementById('stageClearAction');
    if (!overlay || !title || !message || !action) return;
 
    title.textContent = `${STAGE.title} CLEAR`;
    if (STAGE.nextStage) {
      message.textContent = '次のステージへ進みます。';
      action.textContent = `Stage ${STAGE.nextStage}へ`;
      action.href = `?stage=${STAGE.nextStage}`;
    } else {
      message.textContent = '現在実装済みのステージはここまでです。';
      action.textContent = '起動画面へ';
      action.href = '?';
    }
    overlay.hidden = false;
  }
 
  function resetStage(engine, game, fog, combat) {
    const overlay = document.getElementById('stageClearOverlay');
    if (overlay) overlay.hidden = true;
    game.stageTimedOut = false;
    engine.resetLandmarks();
    const ready = seedHomePool(engine, game, fog);
    if (ready) combat?.resetWildlife?.();
    const label = document.getElementById('stageLabel');
    if (label) label.textContent = STAGE.stageLabel;
  }
 
  installScene();
 
  window.InkfrontStageRuntime = {
    initialize({ engine, game, fog }) {
      window.__INKFRONT_RUNTIME = { engine, game, fog };
      const combat = createCombatController(engine, game);
      game.combatController = combat;
      resetStage(engine, game, fog, combat);
 
      document.getElementById('devClearInk')?.addEventListener('click', () => {
        setTimeout(() => resetStage(engine, game, fog, combat), 0);
      });
 
      window.addEventListener('inkfront-stage-clear', () => showStageClear(game));
 
      let elapsed = 0;
      let lastClock = performance.now();
      const limit = Number(STAGE.timeLimitMs) || 0;
      const clock = document.createElement('div');
      if (limit) {
        clock.style.cssText = 'font-size:12px;font-variant-numeric:tabular-nums;display:flex;align-items:center;gap:6px';
        clock.innerHTML = '<span></span><progress max="900000" value="0" aria-label="制限時間の経過" style="flex:1;min-width:0;height:8px"></progress><span class="if-reinforcement-clock"></span>';
        clock.querySelector('progress').max = limit;
        document.querySelector('.sandbox-progress .pmain')?.appendChild(clock);
      }
      document.getElementById('devClearInk')?.addEventListener('click', () => { elapsed = 0; });
      const observe = (now) => {
        const dt = Math.min(50, Math.max(0, now - lastClock));
        lastClock = now;
        if (limit && !game.paused && !game.enemyCaptured && !game.stageTimedOut) elapsed = Math.min(limit, elapsed + dt);
        if (limit) {
          const seconds = Math.ceil((limit - elapsed) / 1000);
          clock.querySelector('span').textContent = '残り ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
          clock.querySelector('progress').value = elapsed;
          const remaining = game.combatController?.reinforcementRemainingMs;
          const next = clock.querySelector('.if-reinforcement-clock');
          const sec = Math.ceil(remaining / 1000);
          next.textContent = Number.isFinite(sec) && remaining < limit - elapsed ? (sec === 0 ? '増援待機' : '増援 ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')) : '増援なし';
          if (elapsed >= limit && !game.enemyCaptured && !game.stageTimedOut) {
            game.stageTimedOut = true;
            engine.endStroke();
            game.setPaused(true);
            document.getElementById('stageClearTitle').textContent = STAGE.title + ' FAILED';
            document.getElementById('stageClearMessage').textContent = '制限時間に達しました。';
            const action = document.getElementById('stageClearAction');
            action.textContent = '再挑戦';
            action.href = '?stage=' + STAGE.id;
            document.getElementById('stageClearOverlay').hidden = false;
          }
        }
        updateLandmarkObservation(game, fog);
        requestAnimationFrame(observe);
      };
      requestAnimationFrame(observe);
    }
  };
})();
