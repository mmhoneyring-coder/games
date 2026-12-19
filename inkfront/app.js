
(() => {
  'use strict';
 
  if (window.__INKFRONT_BOOT_MODE) return;
 
  const RUNTIME_CONFIG = window.__INKFRONT_RUNTIME_CONFIG ?? {};
  const WORLD_W = Number.isFinite(RUNTIME_CONFIG.worldWidth) ? RUNTIME_CONFIG.worldWidth : 2600;
  const WORLD_H = Number.isFinite(RUNTIME_CONFIG.worldHeight) ? RUNTIME_CONFIG.worldHeight : 1950;
  const CAMERA_BASE_W = 1600;
  const CAMERA_BASE_H = 900;
  // 100% = whole map fitted in the viewport. Each stage starts at 150%,
  // focused on the home side, and can zoom out only as far as the full map.
  const ZOOM_MIN = Math.min(CAMERA_BASE_W / WORLD_W, CAMERA_BASE_H / WORLD_H);
  const ZOOM_MAX = ZOOM_MIN * 1.5;
  const ZOOM_INITIAL = ZOOM_MAX;
  const ZOOM_STEP = Math.max(0.01, (ZOOM_MAX - ZOOM_MIN) / 2);
  const ZOOM_LABEL_BASE = 100 / ZOOM_MIN;
  const TAP_MOVE_PX = 3;
  const START_SNAP_SCREEN_PX = 18;
  const EXPLORE_BUCKET = 24;
 
  const INK_INDEX_CELLS = 10950 / 125;
  const PEN_CAPACITY_CHANGES = Math.round(INK_INDEX_CELLS * 15 * 0.5);
  const BOTTLE_COOLDOWN_MS = 5000;
 
  const HOME_VIEW = {
    x: Number.isFinite(RUNTIME_CONFIG.homeX) ? RUNTIME_CONFIG.homeX : WORLD_W / 2,
    y: Number.isFinite(RUNTIME_CONFIG.homeY) ? RUNTIME_CONFIG.homeY : WORLD_H / 2
  };
  const HOME_AREA = {
    left: HOME_VIEW.x - 61,
    top: HOME_VIEW.y - 65.5,
    right: HOME_VIEW.x + 61,
    bottom: HOME_VIEW.y + 65.5,
    pad: 12
  };
  const OUTPOST_VIEW = {
    x: Number.isFinite(RUNTIME_CONFIG.outpostX) ? RUNTIME_CONFIG.outpostX : WORLD_W * 0.675,
    y: Number.isFinite(RUNTIME_CONFIG.outpostY) ? RUNTIME_CONFIG.outpostY : WORLD_H / 2
  };
  const ENEMY_BASE_VIEW = {
    x: Number.isFinite(RUNTIME_CONFIG.enemyBaseX) ? RUNTIME_CONFIG.enemyBaseX : WORLD_W * 0.835,
    y: Number.isFinite(RUNTIME_CONFIG.enemyBaseY) ? RUNTIME_CONFIG.enemyBaseY : WORLD_H * 0.36
  };
 
  const canvas = document.getElementById('ink');
  const fogCanvas = document.getElementById('fog');
  const world = document.getElementById('world');
  const vp = document.getElementById('vp');
  const minimap = document.getElementById('minimap');
  const miniView = document.getElementById('mmview');
  const miniHome = document.getElementById('mmHome');
  const zoomLabel = document.getElementById('zreset');
  const currentButton = document.getElementById('current');
  const homeBase = document.querySelector('.home-base');
  const outpost = document.getElementById('allyOutpost');
  const enemyBase = document.getElementById('enemyBase');
  const inkFill = document.getElementById('fill');
  const penLoad = document.querySelector('.penload');
  const blackBottle = document.getElementById('black');
  const blackReserve = document.getElementById('blackReserve');
 
  canvas.width = WORLD_W;
  canvas.height = WORLD_H;
  fogCanvas.width = WORLD_W;
  fogCanvas.height = WORLD_H;
  world.style.width = `${WORLD_W}px`;
  world.style.height = `${WORLD_H}px`;
  canvas.style.width = `${WORLD_W}px`;
  canvas.style.height = `${WORLD_H}px`;
  fogCanvas.style.width = `${WORLD_W}px`;
  fogCanvas.style.height = `${WORLD_H}px`;
 
  if (homeBase) {
    homeBase.style.left = `${HOME_AREA.left}px`;
    homeBase.style.top = `${HOME_AREA.top}px`;
  }
  if (outpost) {
    outpost.style.left = `${OUTPOST_VIEW.x - 49}px`;
    outpost.style.top = `${OUTPOST_VIEW.y - 52.5}px`;
  }
  if (enemyBase) {
    enemyBase.style.left = `${ENEMY_BASE_VIEW.x - 59}px`;
    enemyBase.style.top = `${ENEMY_BASE_VIEW.y - 63}px`;
  }
  const stageLabel = document.getElementById('stageLabel');
  if (stageLabel) {
    stageLabel.textContent = RUNTIME_CONFIG.stageLabel ?? `${WORLD_W}×${WORLD_H} / 7・15`;
  }
 
  const engine = new window.InkEngine(canvas, {
    homeArea: HOME_AREA,
    inkCapacity: PEN_CAPACITY_CHANGES
  });
  const fog = new window.FogRenderer(fogCanvas, {
    worldWidth: WORLD_W,
    worldHeight: WORLD_H,
    renderScale: 0.5,
    visionClearRadius: 66,
    visionFadeRadius: 95,
    homeClearRadius: 118,
    homeFadeRadius: 156,
    bucketSize: 24,
    middleAlpha: 0.89,
    activeMatchRadius: 12
  });
  const game = new window.SandboxGame({
    engine,
    unitLayer: document.getElementById('unitLayer'),
    outpost,
    enemyBase,
    counts: document.getElementById('unitCounts'),
    currentButton,
    home: HOME_VIEW,
    outpostPoint: OUTPOST_VIEW,
    enemyBasePoint: ENEMY_BASE_VIEW
  });
 
  window.__INKFRONT_ENGINE = engine;
  window.__INKFRONT_GAME = game;
  window.__INKFRONT_FOG = fog;
 
  const explored = new Map();
  const unitVisionBuckets = new WeakMap();
  let lastVisionUnitCount = -1;
  let fogFrame = 0;
  let bottleCooldownMs = 0;
  let lastBottleLabel = '';
 
  function renderInkMeter(state) {
    if (!inkFill) return;
    const capacity = state.inkCapacity;
    const remaining = state.inkRemaining;
    const ratio = Number.isFinite(capacity) && capacity > 0
      ? Math.max(0, Math.min(1, remaining / capacity))
      : 1;
    const percent = Math.round(ratio * 100);
    inkFill.style.height = `${percent}%`;
    if (penLoad) penLoad.setAttribute('aria-label', `ペン残量 ${percent}%`);
  }
 
  function renderBottleMeter(force = false) {
    const cooling = bottleCooldownMs > 0;
    const seconds = cooling ? Math.max(1, Math.ceil(bottleCooldownMs / 1000)) : 0;
    const label = cooling ? `${seconds}s` : '100%';
    if (!force && label === lastBottleLabel) return;
    lastBottleLabel = label;
    if (blackReserve) blackReserve.textContent = label;
    if (blackBottle) {
      blackBottle.classList.toggle('cooling', cooling);
      blackBottle.setAttribute(
        'aria-label',
        cooling ? `黒インク 回復中 残り${seconds}秒` : '黒インク 1回でペン満タン'
      );
    }
  }
 
  function loadBlackInk() {
    engine.setInk('black');
    if (bottleCooldownMs > 0 || !Number.isFinite(engine.inkCapacity)) return;
    const need = Math.max(0, Math.floor(engine.inkCapacity - engine.inkRemaining));
    if (need <= 0) return;
    const added = engine.addInk(need);
    if (added <= 0) return;
    bottleCooldownMs = BOTTLE_COOLDOWN_MS;
    renderBottleMeter(true);
  }
 
  function currentUnitVisionPoints() {
    // Living friendly units keep a local current-position view even while
    // combat/recoil temporarily pushes them off the road network.
    return game.units
      .filter(unit => Number.isFinite(unit?.x) && Number.isFinite(unit?.y))
      .map(unit => ({ x: unit.x, y: unit.y }));
  }
 
  function renderFog() {
    fog.render({ homePoint: HOME_VIEW, unitPoints: currentUnitVisionPoints() });
  }
 
  function scheduleFogRender() {
    if (fogFrame) return;
    fogFrame = requestAnimationFrame(() => {
      fogFrame = 0;
      renderFog();
    });
  }
 
  function previewStrokeFog() {
    const newKeys = engine.stroke?.newKeys;
    if (!newKeys?.size) return;
    const cells = [...newKeys]
      .map(key => engine.cells.get(key))
      .filter(Boolean);
    if (cells.length && fog.addInk(cells)) scheduleFogRender();
  }
 
  function recordUnitExploration() {
    const added = [];
    let visionMoved = game.units.length !== lastVisionUnitCount;
    lastVisionUnitCount = game.units.length;
 
    for (const unit of game.units) {
      if (!unit.key || !game.nav.has(unit.key)) continue;
      if (!Number.isFinite(unit.x) || !Number.isFinite(unit.y)) continue;
      const bx = Math.floor(unit.x / EXPLORE_BUCKET);
      const by = Math.floor(unit.y / EXPLORE_BUCKET);
      const key = `${bx},${by}`;
 
      if (unitVisionBuckets.get(unit) !== key) {
        unitVisionBuckets.set(unit, key);
        visionMoved = true;
      }
 
      if (explored.has(key)) continue;
      const point = { x: unit.x, y: unit.y };
      explored.set(key, point);
      added.push(point);
    }
 
    const historyChanged = added.length ? fog.addExplored(added) : false;
    if (visionMoved || historyChanged) scheduleFogRender();
  }
 
  function explorationLoop() {
    recordUnitExploration();
    requestAnimationFrame(explorationLoop);
  }
 
  engine.onChange((state, event = { type: 'state' }) => {
    renderInkMeter(state);
 
    const topologyChanged =
      event.type === 'init' ||
      event.type === 'topology' ||
      event.type === 'reset' ||
      (event.type === 'commit' && event.topologyChanged);
    const densityChanged =
      event.type === 'density' ||
      (event.type === 'commit' && event.densityChanged);
 
    if (topologyChanged || densityChanged) game.syncNetwork();
 
    const fullFogRebuild =
      event.type === 'init' ||
      event.type === 'reset' ||
      Boolean(event.fullTopologyRebuild);
 
    if (fullFogRebuild) {
      fog.rebuild({
        inkPoints: engine.getInkPoints(),
        activePoints: state.activePoints ?? [],
        exploredPoints: [...explored.values()]
      });
      scheduleFogRender();
      return;
    }
 
    if (event.type === 'commit' && event.topologyChanged) {
      let fogChanged = false;
      if (event.addedCells?.length) fogChanged = fog.addInk(event.addedCells) || fogChanged;
      if (event.activatedCells?.length) fogChanged = fog.addActive(event.activatedCells) || fogChanged;
      if (fogChanged) scheduleFogRender();
    }
  });
 
  game.start();
  window.InkfrontStageRuntime?.initialize?.({ engine, game, fog });
  requestAnimationFrame(explorationLoop);
 
  const APP_BASE_W = 1600;
  const APP_BASE_H = 900;
  const appFit = document.getElementById('appFit');
  const appRoot = document.getElementById('app');
  let appDisplayScale = 1;
 
  function updateAppDisplayFit() {
    const vv = window.visualViewport;
    const vw = Math.max(1, vv?.width ?? window.innerWidth ?? APP_BASE_W);
    const vh = Math.max(1, vv?.height ?? window.innerHeight ?? APP_BASE_H);
    appDisplayScale = Math.max(0.01, Math.min(vw / APP_BASE_W, vh / APP_BASE_H));
 
    if (vv) {
      appFit.style.left = `${vv.offsetLeft}px`;
      appFit.style.top = `${vv.offsetTop}px`;
      appFit.style.width = `${vw}px`;
      appFit.style.height = `${vh}px`;
      appFit.style.right = 'auto';
      appFit.style.bottom = 'auto';
    } else {
      appFit.style.left = '0';
      appFit.style.top = '0';
      appFit.style.width = `${vw}px`;
      appFit.style.height = `${vh}px`;
      appFit.style.right = 'auto';
      appFit.style.bottom = 'auto';
    }
 
    appRoot.style.transform = `scale(${appDisplayScale})`;
  }
 
  function viewportLocalPoint(clientX, clientY) {
    const r = vp.getBoundingClientRect();
    const scale = appDisplayScale || 1;
    return {
      x: (clientX - r.left) / scale,
      y: (clientY - r.top) / scale
    };
  }
 
  const camera = { zoom: ZOOM_INITIAL, tx: 0, ty: 0 };
  const pointers = new Map();
  let gesture = null;
  let pendingDraw = null;
  let drawing = false;
  let paused = false;
  let miniDragging = false;
  let cameraMovedByUser = false;
  let lastSupplyAt = performance.now();
 
  function inkSupplyLoop(now) {
    const dt = Math.min(250, Math.max(0, now - lastSupplyAt));
    lastSupplyAt = now;
    if (!paused && bottleCooldownMs > 0) {
      bottleCooldownMs = Math.max(0, bottleCooldownMs - dt);
      renderBottleMeter();
    }
    requestAnimationFrame(inkSupplyLoop);
  }
 
  renderBottleMeter(true);
  requestAnimationFrame(inkSupplyLoop);
 
  function clampCamera() {
    const scaledW = WORLD_W * camera.zoom;
    const scaledH = WORLD_H * camera.zoom;
    const vw = vp.clientWidth;
    const vh = vp.clientHeight;
 
    if (scaledW <= vw) camera.tx = (vw - scaledW) / 2;
    else camera.tx = Math.min(0, Math.max(vw - scaledW, camera.tx));
 
    if (scaledH <= vh) camera.ty = (vh - scaledH) / 2;
    else camera.ty = Math.min(0, Math.max(vh - scaledH, camera.ty));
  }
 
  function updateMinimap() {
    const mw = minimap.clientWidth;
    const mh = minimap.clientHeight;
    const viewW = Math.min(WORLD_W, vp.clientWidth / camera.zoom);
    const viewH = Math.min(WORLD_H, vp.clientHeight / camera.zoom);
    const leftWorld = viewW >= WORLD_W ? 0 : Math.max(0, -camera.tx / camera.zoom);
    const topWorld = viewH >= WORLD_H ? 0 : Math.max(0, -camera.ty / camera.zoom);
 
    miniView.style.left = `${(leftWorld / WORLD_W) * mw}px`;
    miniView.style.top = `${(topWorld / WORLD_H) * mh}px`;
    miniView.style.width = `${Math.max(8, (viewW / WORLD_W) * mw)}px`;
    miniView.style.height = `${Math.max(6, (viewH / WORLD_H) * mh)}px`;
 
    miniHome.style.left = `${(HOME_VIEW.x / WORLD_W) * mw}px`;
    miniHome.style.top = `${(HOME_VIEW.y / WORLD_H) * mh}px`;
  }
 
  function applyCamera() {
    clampCamera();
    world.style.transform = `translate(${camera.tx}px,${camera.ty}px) scale(${camera.zoom})`;
    zoomLabel.textContent = `${Math.round(camera.zoom * ZOOM_LABEL_BASE)}%`;
    updateMinimap();
  }
 
  function worldPos(clientX, clientY) {
    const local = viewportLocalPoint(clientX, clientY);
    return {
      x: (local.x - camera.tx) / camera.zoom,
      y: (local.y - camera.ty) / camera.zoom
    };
  }
 
  function resolveDrawStart(point) {
    if (!engine.hasInk()) return null;
    const reach = engine.getStampReach();
    if (engine.pointToHomeDistance(point) <= reach) return point;
 
    const snapReach = engine.size === 'thin'
      ? Math.max(reach, START_SNAP_SCREEN_PX / camera.zoom)
      : reach;
    const nearest = engine.nearestActivePoint(point, snapReach);
    return nearest?.point ?? null;
  }
 
  function zoomTo(nextZoom, cx = vp.clientWidth / 2, cy = vp.clientHeight / 2) {
    const zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, nextZoom));
    const wx = (cx - camera.tx) / camera.zoom;
    const wy = (cy - camera.ty) / camera.zoom;
    camera.zoom = zoom;
    camera.tx = cx - wx * zoom;
    camera.ty = cy - wy * zoom;
    cameraMovedByUser = true;
    applyCamera();
  }
 
  function centerOn(point) {
    camera.tx = vp.clientWidth / 2 - point.x * camera.zoom;
    camera.ty = vp.clientHeight / 2 - point.y * camera.zoom;
    applyCamera();
  }
 
  function beginTwoFingerGesture() {
    const points = [...pointers.values()];
    if (points.length !== 2) return;
    const midpoint = viewportLocalPoint(
      (points[0].x + points[1].x) / 2,
      (points[0].y + points[1].y) / 2
    );
    const mx = midpoint.x;
    const my = midpoint.y;
    const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1;
 
    gesture = {
      distance,
      zoom: camera.zoom,
      wx: (mx - camera.tx) / camera.zoom,
      wy: (my - camera.ty) / camera.zoom
    };
    cameraMovedByUser = true;
    drawing = false;
    pendingDraw = null;
    engine.endStroke();
  }
 
  vp.addEventListener('pointerdown', event => {
    vp.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
 
    if (pointers.size === 1 && !paused) {
      const point = worldPos(event.clientX, event.clientY);
      const startPoint = resolveDrawStart(point);
      pendingDraw = startPoint ? {
        clientX: event.clientX,
        clientY: event.clientY,
        world: startPoint
      } : null;
      drawing = false;
    } else if (pointers.size === 2) {
      beginTwoFingerGesture();
    }
  });
 
  vp.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
 
    if (pointers.size === 2 && gesture) {
      const points = [...pointers.values()];
      const midpoint = viewportLocalPoint(
        (points[0].x + points[1].x) / 2,
        (points[0].y + points[1].y) / 2
      );
      const mx = midpoint.x;
      const my = midpoint.y;
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      const zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, gesture.zoom * distance / gesture.distance));
 
      camera.zoom = zoom;
      camera.tx = mx - gesture.wx * zoom;
      camera.ty = my - gesture.wy * zoom;
      applyCamera();
      return;
    }
 
    if (pointers.size !== 1 || paused) return;
 
    if (pendingDraw) {
      const moved = Math.hypot(
        event.clientX - pendingDraw.clientX,
        event.clientY - pendingDraw.clientY
      );
      if (moved < TAP_MOVE_PX) return;
 
      engine.beginStroke(pendingDraw.world);
      previewStrokeFog();
      pendingDraw = null;
      drawing = true;
    }
 
    if (drawing) {
      engine.extendStroke(worldPos(event.clientX, event.clientY));
      previewStrokeFog();
    }
  });
 
  function endPointer(event) {
    pointers.delete(event.pointerId);
    pendingDraw = null;
 
    if (pointers.size === 0) {
      if (drawing) engine.endStroke();
      drawing = false;
    }
    if (pointers.size < 2) gesture = null;
  }
 
  vp.addEventListener('pointerup', endPointer);
  vp.addEventListener('pointercancel', endPointer);
 
  document.querySelectorAll('.size').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.size').forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      engine.setSize(button.dataset.size);
    });
  });
 
  blackBottle.addEventListener('click', loadBlackInk);
  document.getElementById('zin').addEventListener('click', () => zoomTo(camera.zoom + ZOOM_STEP));
  document.getElementById('zout').addEventListener('click', () => zoomTo(camera.zoom - ZOOM_STEP));
  document.getElementById('zreset').addEventListener('click', () => zoomTo(ZOOM_INITIAL));
  document.getElementById('home').addEventListener('click', () => centerOn(HOME_VIEW));
  currentButton.addEventListener('click', () => {
    cameraMovedByUser = true;
    centerOn(game.getFocusPoint());
  });
  document.getElementById('pause').addEventListener('click', event => {
    paused = !paused;
    game.setPaused(paused);
    event.currentTarget.textContent = paused ? '▶' : 'Ⅱ';
  });
  document.getElementById('devClearInk').addEventListener('click', () => {
    pendingDraw = null;
    drawing = false;
    explored.clear();
    bottleCooldownMs = 0;
    lastBottleLabel = '';
    engine.endStroke();
    engine.clearAll();
    renderBottleMeter(true);
    scheduleFogRender();
  });
  document.getElementById('devRefresh').addEventListener('click', () => {
    const url = new URL(window.location.href);
    url.searchParams.set('_refresh', Date.now().toString());
    window.location.replace(url.toString());
  });
 
  function moveFromMinimap(clientX, clientY) {
    const r = minimap.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    const ny = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
    cameraMovedByUser = true;
    centerOn({ x: nx * WORLD_W, y: ny * WORLD_H });
  }
 
  minimap.addEventListener('pointerdown', event => {
    miniDragging = true;
    minimap.setPointerCapture(event.pointerId);
    moveFromMinimap(event.clientX, event.clientY);
  });
  minimap.addEventListener('pointermove', event => {
    if (miniDragging) moveFromMinimap(event.clientX, event.clientY);
  });
  minimap.addEventListener('pointerup', () => { miniDragging = false; });
  minimap.addEventListener('pointercancel', () => { miniDragging = false; });
 
  function settleViewport() {
    updateAppDisplayFit();
    if (cameraMovedByUser) applyCamera();
    else centerOn(HOME_VIEW);
  }
 
  window.addEventListener('resize', settleViewport);
  window.addEventListener('pageshow', settleViewport);
  window.addEventListener('orientationchange', () => {
    if (cameraMovedByUser) return;
    requestAnimationFrame(settleViewport);
    setTimeout(settleViewport, 120);
    setTimeout(settleViewport, 400);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', settleViewport);
    window.visualViewport.addEventListener('scroll', settleViewport);
  }
 
  settleViewport();
  requestAnimationFrame(settleViewport);
  setTimeout(settleViewport, 120);
  setTimeout(settleViewport, 400);
})();
