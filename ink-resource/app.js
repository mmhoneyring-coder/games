(() => {
  'use strict';

  const GRID_SCALE = 2;
  const BOARD_WIDTH = 420;
  const BOARD_HEIGHT = 780;

  const CONFIG = {
    cols: BOARD_WIDTH,
    rows: BOARD_HEIGHT,
    rounds: 4,
    brushAreaPerTurn: 850 * GRID_SCALE * GRID_SCALE,
    starterPuddle: { radius: 84 * GRID_SCALE },
    brushRadii: { thin: 3 * GRID_SCALE, wide: 6 * GRID_SCALE },
    scoreRevealCoverage: 0.30,
    acquireCoverage: 0.70,
    zoom: { min: 1, default: 1, max: 1.35, step: 0.10 },
    splash: {
      // Three-tier splash: a few large and medium islands, then small ones fill the area budget.
      coreCount: [2, 4],
      mediumCount: [2, 4],
      dropletCount: [2, 12],
      speckCount: [0, 0],
      coreRadius: [10 * GRID_SCALE, 15 * GRID_SCALE],
      mediumRadius: [6 * GRID_SCALE, 10 * GRID_SCALE],
      dropletRadius: [3 * GRID_SCALE, 6 * GRID_SCALE],
      speckRadius: [3 * GRID_SCALE, 5 * GRID_SCALE],
      spread: 60 * GRID_SCALE,
      farSpread: 84 * GRID_SCALE,
      aimDrift: [0, 0],
      minIslandArea: 12 * GRID_SCALE * GRID_SCALE,
      maxIslandOverlap: .40, // share of a candidate's visible area already covered by this splash
      placementAttempts: 8,
      targetArea: [2200 * GRID_SCALE * GRID_SCALE, 2400 * GRID_SCALE * GRID_SCALE],
      radialDirections: [2, 3],
      radialJitter: 1.0,
      radialBias: { core: 0.40, medium: 0.45, droplet: 0.50, speck: 0.58 },
    },
    resources: {
      minHomeDistance: 84 * GRID_SCALE,
      minGap: 10 * GRID_SCALE,
      scoreStep: 10,
      counts: {
        upper: 6,
        middle: 5,
        lower: 3,
      },
      scoreBands: {
        upper: {
          normalMin: 130,
          hitMin: 190,
          normalMax: 320,
          singleMax: 420,
          singleChance: 0.15,
          fullChance: 0.12,
        },
        middle: {
          normalMin: 70,
          hitMin: 110,
          normalMax: 190,
          singleMax: 280,
          singleChance: 0.15,
          fullChance: 0.12,
        },
        lower: {
          normalMin: 30,
          hitMin: 60,
          normalMax: 100,
          singleMax: 150,
          singleChance: 0.15,
          fullChance: 0.12,
        },
      },
      sizeDecks: {
        upper: [
          { name: 'small', radius: 8 * GRID_SCALE },
          { name: 'small', radius: 8 * GRID_SCALE },
          { name: 'medium', radius: 12 * GRID_SCALE },
          { name: 'medium', radius: 12 * GRID_SCALE },
          { name: 'medium', radius: 12 * GRID_SCALE },
          { name: 'large', radius: 16 * GRID_SCALE },
        ],
        middle: [
          { name: 'small', radius: 8 * GRID_SCALE },
          { name: 'small', radius: 8 * GRID_SCALE },
          { name: 'medium', radius: 12 * GRID_SCALE },
          { name: 'large', radius: 16 * GRID_SCALE },
          { name: 'large', radius: 16 * GRID_SCALE },
        ],
        lower: [
          { name: 'small', radius: 8 * GRID_SCALE },
          { name: 'medium', radius: 12 * GRID_SCALE },
          { name: 'large', radius: 16 * GRID_SCALE },
        ],
      },
    },
  };

  const BAND_NAMES = ['upper', 'middle', 'lower'];
  const BAND_LABELS = ['上層', '中層', '下層'];
  const BAND_BASELINES = [225, 130, 65];
  // Preserve the established starter and splash morphology. Gameplay contact
  // includes corners, since a diagonal touch is visible on the scaled canvas.
  const shapeNeighbors = [[1,0],[-1,0],[0,1],[0,-1]];
  const neighbors = [...shapeNeighbors,[1,1],[1,-1],[-1,1],[-1,-1]];
  const TAU = Math.PI * 2;
  const TAP_MOVE_PX = 5;
  const EPS = 0.01;
  const COLORS = {
    position: '#60777c',
    positionSoft: 'rgba(96,119,124,.30)',
    partial: '#60777c',
    partialTreasure: '#60777c',
    revealedText: '#e8eceb',
    acquired: '#f0c64f',
    acquiredDark: '#303638',
    coin: '#f0c64f',
    treasure: '#f2bf3f',
  };

  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');
  const inkLayer = document.createElement('canvas');
  // Draw at one pixel per board cell. Only the finished layers are scaled.
  inkLayer.width = CONFIG.cols;
  inkLayer.height = CONFIG.rows;
  const inkLayerCtx = inkLayer.getContext('2d');
  const resourceTile = document.createElement('canvas');
  const resourceTileCtx = resourceTile.getContext('2d');
  const boardWrap = document.getElementById('boardWrap');
  const appShell = document.querySelector('.app-shell');
  const playAreaEl = document.querySelector('.play-area');
  const hudEl = document.querySelector('.hud');
  const actionsEl = document.querySelector('.actions');
  const scoreBoardEl = document.getElementById('scoreBoard');
  const scoreEl = document.getElementById('score');
  const roundEl = document.getElementById('roundCount');
  const ownedEl = document.getElementById('ownedCount');
  const hintEl = document.getElementById('hint');
  const splashBtn = document.getElementById('splashBtn');
  const splashLeftEl = document.getElementById('splashLeft');
  const thinBtn = document.getElementById('brushBtn');
  const wideBtn = document.getElementById('moveBtn');
  const newBtn = document.getElementById('newBtn');
  const zoomInBtn = document.getElementById('zoomIn');
  const zoomOutBtn = document.getElementById('zoomOut');
  const zoomResetBtn = document.getElementById('zoomReset');
  const distributionBtn = document.getElementById('distributionBtn');
  const distributionPanel = document.getElementById('distributionPanel');
  const distributionContent = document.getElementById('distributionContent');
  const distributionClose = document.getElementById('distributionClose');
  const penLoadEl = document.getElementById('penLoad');
  const inkFillEl = document.getElementById('inkFill');
  const brushRemainingEl = document.getElementById('brushRemaining');
  const result = document.getElementById('result');
  const finalScore = document.getElementById('finalScore');
  const finalOwned = document.getElementById('finalOwned');
  const retryBtn = document.getElementById('retryBtn');
  const nextBtn = document.getElementById('nextBtn');
  const startScreen = document.getElementById('startScreen');
  const startCard = document.getElementById('startCard');
  const startBtn = document.getElementById('startBtn');
  const startHelpOverlay = document.getElementById('startHelpOverlay');
  const startHelpCard = document.getElementById('startHelpCard');
  const startHelpTitle = document.getElementById('startHelpTitle');
  const startHelpClose = document.getElementById('startHelpClose');
  const startHelpIntro = document.getElementById('startHelpIntro');
  const startHelpRules = document.getElementById('startHelpRules');
  const startHelpButtons = document.querySelectorAll('[data-start-help]');
  const highScoreList = document.getElementById('highScoreList');
  const turnOverlay = document.getElementById('turnOverlay');
  const turnOverlayText = document.getElementById('turnOverlayText');
  // New rules have a separate leaderboard. Never overwrite the old GitHub
  // (inkResource.bestRuns.v1) or recovered Drive (inkResourceRecoveryBest3) keys.
  const RULE_VERSION = 'splash-abd-starter-b-preview-1';
  const HIGH_SCORE_KEY = `inkResource.bestRuns.${RULE_VERSION}`;
  const HIGH_SCORE_LIMIT = 3;

  let seed = randomSeed();
  let rng = mulberry32(seed);
  let ink = new Set();
  let starterInk = new Set();
  let connected = new Set();
  let pendingConnection = [];
  let inkPaintQueue = [];
  let inkLayerDirty = true;
  let resources = [];
  let score = 0;
  let round = 1;
  let phase = 'splash';
  let penSize = 'thin';
  let brushRemaining = CONFIG.brushAreaPerTurn;
  let drawing = null;
  let gameOver = false;
  let pendingSplash = null;
  let gesture = null;
  let feedback = null;
  let feedbackTimer = null;
  let actionDrag = null;
  let actionsMoved = false;
  let turnOverlayTimer = null;
  let resultTimer = null;
  let turnOverlayToken = 0;

  const pointers = new Map();
  const camera = { zoom: CONFIG.zoom.default, tx: 0, ty: 0 };

  function randomSeed() {
    return (Math.random() * 0xffffffff) >>> 0;
  }

  function compareHighScores(a, b) {
    return b.score - a.score || b.owned - a.owned || a.date.localeCompare(b.date);
  }

  function readHighScores() {
    try {
      const parsed = JSON.parse(localStorage.getItem(HIGH_SCORE_KEY) || '[]');
      return Array.isArray(parsed)
        ? parsed.filter(entry => entry && entry.ruleVersion === RULE_VERSION
          && Number.isInteger(entry.score) && entry.score >= 0
          && Number.isInteger(entry.owned) && entry.owned >= 0 && entry.owned <= 14
          && Number.isInteger(entry.seed) && entry.seed >= 0 && entry.seed <= 0xffffffff
          && typeof entry.date === 'string' && Number.isFinite(Date.parse(entry.date)))
          .sort(compareHighScores).slice(0, HIGH_SCORE_LIMIT)
        : [];
    } catch (_) {
      return [];
    }
  }

  function writeHighScores(list) {
    try {
      localStorage.setItem(HIGH_SCORE_KEY, JSON.stringify(list.slice(0, HIGH_SCORE_LIMIT)));
      return true;
    } catch (_) {
      return false;
    }
  }

  function formatHighScoreDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getMonth() + 1}/${date.getDate()}`;
  }

  function renderHighScores() {
    if (!highScoreList) return;
    const list = readHighScores();
    if (!list.length) {
      highScoreList.innerHTML = '<li class="high-score-empty">まだ記録なし</li>';
      return;
    }
    highScoreList.innerHTML = list.map((entry, index) => `
      <li class="high-score-row">
        <span class="high-score-rank">${index + 1}</span>
        <strong class="high-score-score">${Number(entry.score).toLocaleString('ja-JP')}</strong>
        <span class="high-score-meta">取得 ${Number(entry.owned) || 0}個<br>${formatHighScoreDate(entry.date)}</span>
      </li>`).join('');
  }

  // START content stays inside the visible viewport without scrolling.
  function fitStartPanel(panel, container) {
    panel.style.transform = 'none';
    const style = getComputedStyle(container);
    const availableWidth = Math.max(1, container.clientWidth
      - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    const availableHeight = Math.max(1, container.clientHeight
      - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
    const scale = Math.min(1, availableWidth / panel.offsetWidth, availableHeight / panel.offsetHeight);
    panel.style.transform = `scale(${Math.max(0.01, scale)})`;
  }

  function fitStartScreen() {
    if (startScreen.hidden) return;
    fitStartPanel(startCard, startScreen);
    if (!startHelpOverlay.hidden) fitStartPanel(startHelpCard, startHelpOverlay);
  }

  let startHelpReturnFocus = null;
  function closeStartHelp() {
    if (startHelpOverlay.hidden) return;
    startHelpOverlay.hidden = true;
    fitStartScreen();
    startHelpReturnFocus?.focus();
    startHelpReturnFocus = null;
  }

  for (const button of startHelpButtons) {
    button.addEventListener('click', () => {
      const isIntro = button.dataset.startHelp === 'intro';
      startHelpReturnFocus = button;
      startHelpTitle.textContent = isIntro ? '初めての人へ' : '詳しい説明';
      startHelpIntro.hidden = !isIntro;
      startHelpRules.hidden = isIntro;
      startHelpOverlay.hidden = false;
      fitStartScreen();
      startHelpClose.focus();
    });
  }
  startHelpClose.addEventListener('click', closeStartHelp);
  startHelpOverlay.addEventListener('pointerdown', event => {
    if (event.target === startHelpOverlay) closeStartHelp();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !startHelpOverlay.hidden) closeStartHelp();
  });

  function recordHighScore() {
    const record = {
      score: Number(score) || 0,
      owned: resources.filter(resource => resource.owned).length,
      date: new Date().toISOString(),
      seed: seed >>> 0,
      ruleVersion: RULE_VERSION,
    };
    const list = readHighScores();
    list.push(record);
    list.sort(compareHighScores);
    writeHighScores(list.slice(0, HIGH_SCORE_LIMIT));
    renderHighScores();
  }

  function hideTurnOverlay() {
    turnOverlayToken += 1;
    if (turnOverlayTimer) clearTimeout(turnOverlayTimer);
    turnOverlayTimer = null;
    turnOverlay.classList.remove('leaving');
    turnOverlay.hidden = true;
  }

  function showTurnOverlay(text, duration = 1000, onDone = null) {
    const token = ++turnOverlayToken;
    if (turnOverlayTimer) clearTimeout(turnOverlayTimer);
    turnOverlayTimer = null;
    turnOverlayText.textContent = text;
    turnOverlay.classList.remove('leaving');
    turnOverlay.hidden = false;

    turnOverlayTimer = setTimeout(() => {
      if (token !== turnOverlayToken) return;
      turnOverlay.classList.add('leaving');
      turnOverlayTimer = setTimeout(() => {
        if (token !== turnOverlayToken) return;
        turnOverlay.hidden = true;
        turnOverlay.classList.remove('leaving');
        turnOverlayTimer = null;
        if (onDone) onDone();
      }, 420);
    }, duration);
  }

  function showRoundIntro() {
    const remaining = CONFIG.rounds - round + 1;
    showTurnOverlay(`残り ${remaining}巡`, 1250, () => {
      showTurnOverlay('スプラッシュ', 1000);
    });
  }

  function showMarkerIntro() {
    showTurnOverlay('マーカー', 1000);
  }

  function mulberry32(a) {
    return function() {
      let t = a += 0x6D2B79F5;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function rand(min, max) { return min + rng() * (max - min); }
  function randInt(min, max) { return Math.floor(rand(min, max + 1)); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function key(x, y) { return `${x},${y}`; }
  function parseKey(k) { const [x,y] = k.split(',').map(Number); return {x,y}; }

  function shuffled(items) {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = randInt(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function starterAnchor() {
  const radius = CONFIG.starterPuddle.radius;
  return {
    x: Math.floor(CONFIG.cols / 2),
    y: CONFIG.rows - 1 - Math.round(radius * .20),
  };
}

function inBounds(x, y) {
    return x >= 0 && x < CONFIG.cols && y >= 0 && y < CONFIG.rows;
  }

  function addDisk(cx, cy, radius, target = ink) {
    const r2 = radius * radius;
    for (let y = Math.floor(cy - radius - 1); y <= Math.ceil(cy + radius + 1); y++) {
      for (let x = Math.floor(cx - radius - 1); x <= Math.ceil(cx + radius + 1); x++) {
        if (!inBounds(x,y)) continue;
        const dx = x - cx;
        const dy = y - cy;
        if (dx*dx + dy*dy <= r2 + rand(-1.6, 1.6)) target.add(key(x,y));
      }
    }
  }

  function carveDisk(cx, cy, radius, target, maxY = CONFIG.rows - 1) {
    const r2 = radius * radius;
    for (let y = Math.floor(cy - radius - 1); y <= Math.ceil(cy + radius + 1); y++) {
      if (y > maxY || y < 0 || y >= CONFIG.rows) continue;
      for (let x = Math.floor(cx - radius - 1); x <= Math.ceil(cx + radius + 1); x++) {
        if (!inBounds(x, y)) continue;
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2 + rand(-1.0, 1.0)) target.delete(key(x, y));
      }
    }
  }

  function addBlob(cx, cy, baseRadius, lobes = [2, 5], target = ink) {
    // Legacy overlapping-disk blob kept for non-splash experiments.
    addDisk(cx, cy, baseRadius * rand(.58, .76), target);
    const count = randInt(...lobes);
    const hero = randInt(0, Math.max(0, count - 1));
    for (let i = 0; i < count; i++) {
      const angle = rand(0, TAU);
      const outer = i === hero;
      const dist = outer
        ? rand(baseRadius * .70, baseRadius * .96)
        : rand(baseRadius * .46, baseRadius * .90);
      const lobeRadius = baseRadius * rand(
        outer ? .42 : .34,
        outer ? .62 : .58
      );
      addDisk(
        cx + Math.cos(angle) * dist,
        cy + Math.sin(angle) * dist,
        lobeRadius,
        target
      );
    }
  }

  function splashAngleDiff(a, b) {
    return Math.atan2(Math.sin(a - b), Math.cos(a - b));
  }

  function splashPointInPolygon(x, y, points) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const xi = points[i].x;
      const yi = points[i].y;
      const xj = points[j].x;
      const yj = points[j].y;
      const crosses = (yi > y) !== (yj > y);
      if (!crosses) continue;
      const edgeX = (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi;
      if (x < edgeX) inside = !inside;
    }
    return inside;
  }

  function addShapeFirstSplashIsland(cx, cy, baseRadius, flowDirection, kind, target = ink) {
    // Build one smooth irregular outline first, then rasterize that outline to
    // the same cell set used by rendering, connectivity and resource checks.
    const core = kind === 'core';
    const pointCount = core ? 34 : 28;
    const freqA = randInt(2, 3);
    let freqB = randInt(3, 5);
    if (freqB === freqA) freqB += 1;
    const phaseA = rand(0, TAU);
    const phaseB = rand(0, TAU);
    const ampA = rand(core ? .11 : .13, core ? .18 : .21);
    const ampB = rand(core ? .035 : .045, core ? .080 : .095);
    const forwardAmp = rand(core ? .035 : .025, core ? .085 : .070);
    const stretch = rand(.94, 1.06);
    const rotation = rand(-.20, .20);
    const cr = Math.cos(rotation);
    const sr = Math.sin(rotation);
    const points = [];

    for (let i = 0; i < pointCount; i++) {
      const angle = i / pointCount * TAU;
      const worldAngle = angle + rotation;
      const forward = Math.max(0, Math.cos(splashAngleDiff(worldAngle, flowDirection)));
      const radial = 1
        + ampA * Math.sin(freqA * angle + phaseA)
        + ampB * Math.sin(freqB * angle + phaseB)
        + forwardAmp * forward * forward;
      const px = Math.cos(angle) * baseRadius * radial * stretch;
      const py = Math.sin(angle) * baseRadius * radial / stretch;
      points.push({
        x: cx + px * cr - py * sr,
        y: cy + px * sr + py * cr,
      });
    }

    const minX = Math.max(0, Math.floor(Math.min(...points.map(p => p.x))) - 1);
    const maxX = Math.min(CONFIG.cols - 1, Math.ceil(Math.max(...points.map(p => p.x))) + 1);
    const minY = Math.max(0, Math.floor(Math.min(...points.map(p => p.y))) - 1);
    const maxY = Math.min(CONFIG.rows - 1, Math.ceil(Math.max(...points.map(p => p.y))) + 1);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (splashPointInPolygon(x + .5, y + .5, points)) target.add(key(x, y));
      }
    }
  }

  function addTaperedCellStroke(x0, y0, x1, y1, startRadius, endRadius, target) {
    const distance = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(2, Math.ceil(distance / 1.1));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const radius = startRadius + (endRadius - startRadius) * t;
      const jitter = Math.sin(t * Math.PI) * .22;
      addDisk(
        x0 + (x1 - x0) * t + rand(-jitter, jitter),
        y0 + (y1 - y0) * t + rand(-jitter, jitter),
        Math.max(.72, radius),
        target
      );
    }
  }

  function addDirectionalInkBlob(cx, cy, baseRadius, flowDirection, kind, target = ink) {
    const ux = Math.cos(flowDirection);
    const uy = Math.sin(flowDirection);
    const vx = -uy;
    const vy = ux;
    const core = kind === 'core';

    addDisk(
      cx - ux * baseRadius * rand(.04, .12),
      cy - uy * baseRadius * rand(.04, .12),
      baseRadius * rand(core ? .76 : .74, core ? .92 : .88),
      target
    );
    addDisk(
      cx + ux * baseRadius * rand(.10, .24),
      cy + uy * baseRadius * rand(.10, .24),
      baseRadius * rand(core ? .48 : .42, core ? .68 : .60),
      target
    );

    const lobeCount = core ? randInt(2, 4) : randInt(1, 2);
    for (let i = 0; i < lobeCount; i++) {
      const side = rng() < .5 ? -1 : 1;
      const along = rand(-.28, .18) * baseRadius;
      const across = side * rand(.18, .58) * baseRadius;
      addDisk(
        cx + ux * along + vx * across,
        cy + uy * along + vy * across,
        baseRadius * rand(core ? .24 : .22, core ? .48 : .40),
        target
      );
    }

    const tipLength = baseRadius * rand(core ? .42 : .30, core ? .86 : .62);
    const rootX = cx + ux * baseRadius * rand(.30, .46);
    const rootY = cy + uy * baseRadius * rand(.30, .46);
    addTaperedCellStroke(
      rootX,
      rootY,
      rootX + ux * tipLength + vx * rand(-.10, .10) * baseRadius,
      rootY + uy * tipLength + vy * rand(-.10, .10) * baseRadius,
      baseRadius * rand(core ? .12 : .10, core ? .20 : .16),
      rand(.72, 1.02),
      target
    );

    if (rng() < (core ? .62 : .34)) {
      const side = rng() < .5 ? -1 : 1;
      const sx = cx + ux * baseRadius * rand(-.08, .16) + vx * side * baseRadius * rand(.22, .42);
      const sy = cy + uy * baseRadius * rand(-.08, .16) + vy * side * baseRadius * rand(.22, .42);
      const len = baseRadius * rand(.24, core ? .56 : .42);
      const angle = flowDirection + side * rand(.48, .92);
      addTaperedCellStroke(
        sx, sy,
        sx + Math.cos(angle) * len,
        sy + Math.sin(angle) * len,
        baseRadius * rand(.09, .15),
        rand(.68, .92),
        target
      );
    }
  }

  const poolRand=(r,a,b)=>a+(b-a)*r();
function comparisonPool(kind,seed,scaleY=1){const r=sampleRng(seed),m=new Uint8Array(420*780),cx=210+poolRand(r,-12,12),cy=783+poolRand(r,0,5);const sources=[];const add=(x,y,sx,sy,v,p=2)=>sources.push([x,y,sx,sy,v,p]);
if(kind===0){add(cx,cy,poolRand(r,112,134),poolRand(r,29,39),1,3.2);add(cx-poolRand(r,54,75),cy+2,poolRand(r,48,72),poolRand(r,17,25),.26);add(cx+poolRand(r,60,80),cy+4,poolRand(r,45,68),poolRand(r,15,24),.22);}
else if(kind===1){const side=r()<.5?-1:1;add(cx-side*28,cy-3,poolRand(r,75,94),poolRand(r,36,49),1,2.8);add(cx+side*43,cy+3,poolRand(r,78,105),poolRand(r,15,22),.85,3.2);add(cx+side*94,cy+5,poolRand(r,42,54),poolRand(r,10,15),.50);add(cx-side*71,cy-14,poolRand(r,25,36),poolRand(r,14,22),.22);}
else if(kind===2){add(cx,cy+4,poolRand(r,112,134),poolRand(r,25,35),.85,3);for(let i=0;i<3;i++){add(cx+(i-1)*poolRand(r,50,66)+poolRand(r,-14,14),cy-poolRand(r,10,26),poolRand(r,29,43),poolRand(r,14,24),poolRand(r,.38,.62));}}
else if(kind===3){ // B2: broad flattened tongue with a low tapered end
 const side=r()<.5?-1:1;
 add(cx-side*42,cy-3,poolRand(r,77,95),poolRand(r,29,38),1,3.0);
 add(cx+side*30,cy+3,poolRand(r,88,108),poolRand(r,18,23),.85,2.7);
 add(cx+side*112,cy+5,poolRand(r,45,58),poolRand(r,10,16),.58,2.2);
 add(cx-side*87,cy+1,poolRand(r,23,34),poolRand(r,13,18),.22);
 }else{ // C2: two unequal bodies joined by a shallow neck
 const side=r()<.5?-1:1;
 add(cx,cy+5,poolRand(r,108,126),poolRand(r,18,26),.84,3.1);
 add(cx-side*46,cy-poolRand(r,9,16),poolRand(r,45,60),poolRand(r,23,31),.83,2.4);
 add(cx+side*58,cy-poolRand(r,4,13),poolRand(r,36,54),poolRand(r,16,27),poolRand(r,.60,.80),2.4);
 }
 const horizontal=sources.map(([a,b,sx,sy,v,p])=>Float64Array.from({length:420},(_,x)=>v*Math.exp(-(Math.abs((x+.5-a)/sx)**p))));
const vertical=sources.map(([a,b,sx,sy])=>Float64Array.from({length:120},(_,y)=>Math.exp(-(((780+(y-119.5)/scaleY-b)/sy)**2))));
for(let y=0;y<120;y++)for(let x=0;x<420;x++){let f=0;for(let i=0;i<sources.length;i++)f+=horizontal[i][x]*vertical[i][y];if(f>=.49)m[(y+780-120)*420+x]=1;}return m;}

  function createStarterPuddle() {
    const localSeed=Math.floor(rng()*4294967296);
    let low=.45, high=2.4, pixels;
    for(let i=0;i<9;i++){
      const mid=(low+high)/2;
      pixels=comparisonPool(1,localSeed,mid);
      let area=0;for(const cell of pixels)area+=cell;
      if(area<6000)low=mid;else high=mid;
    }
    pixels=comparisonPool(1,localSeed,(low+high)/2);
    starterInk=new Set();
    for(let y=CONFIG.rows-120;y<CONFIG.rows;y++){
      for(let x=0;x<CONFIG.cols;x++){
        if(pixels[y*CONFIG.cols+x]) starterInk.add(key(x,y));
      }
    }
    for(const cell of starterInk)addInkCell(cell);
  }

function splashPoint(cx, cy, minDistance, maxDistance) {
    const angle = rand(0, TAU);
    const distance = rand(minDistance, maxDistance);
    return { x: cx + Math.cos(angle) * distance, y: cy + Math.sin(angle) * distance };
  }

  function createSplashDirections() {
    const count = randInt(...CONFIG.splash.radialDirections);
    const directions = [];
    for (let i = 0; i < count; i++) {
      let angle = rand(0, TAU);
      for (let tries = 0; tries < 6; tries++) {
        const tooClose = directions.some(existing => {
          const diff = Math.atan2(Math.sin(angle - existing), Math.cos(angle - existing));
          return Math.abs(diff) < .70;
        });
        if (!tooClose) break;
        angle = rand(0, TAU);
      }
      directions.push(angle);
    }
    return directions;
  }

  function splashPointBiased(cx, cy, minDistance, maxDistance, directions, bias) {
    const useBias = directions.length > 0 && rng() < bias;
    const angle = useBias
      ? directions[randInt(0, directions.length - 1)] + rand(-CONFIG.splash.radialJitter, CONFIG.splash.radialJitter)
      : rand(0, TAU);
    const distance = rand(minDistance, maxDistance);
    return { x: cx + Math.cos(angle) * distance, y: cy + Math.sin(angle) * distance };
  }

  function pruneSmallIslands(target, minArea) {
    const visited = new Set();
    for (const start of target) {
      if (visited.has(start)) continue;
      const queue = [start];
      const component = [];
      let touchesExistingInk = false;
      visited.add(start);
      for (let i = 0; i < queue.length; i++) {
        const current = queue[i];
        component.push(current);
        if (ink.has(current)) touchesExistingInk = true;
        const p = parseKey(current);
        for (const [dx, dy] of shapeNeighbors) {
          const next = key(p.x + dx, p.y + dy);
          if (ink.has(next)) touchesExistingInk = true;
          if (!target.has(next) || visited.has(next)) continue;
          visited.add(next);
          queue.push(next);
        }
      }
      if (component.length < minArea && !touchesExistingInk) {
        for (const k of component) target.delete(k);
      }
    }
  }

  // Keep the shape and spread rules; retry excessive overlap using actual cells,
  // rather than the approximate radius-distance penalty in the recovered version.
  // Do not compensate for clipping at the board edge or for previous turns' ink.
  function placeSplashIsland(target, impact, radius, kind, samplePoint, firstPoint) {
    let best = null;
    let bestOverlap = Infinity;
    for (let attempt = 0; attempt < CONFIG.splash.placementAttempts; attempt++) {
      const p = attempt === 0 ? firstPoint : samplePoint();
      const flow = Math.atan2(p.y - impact.y, p.x - impact.x) || rand(0, TAU);
      const cells = new Set();
      addShapeFirstSplashIsland(p.x, p.y, radius, flow, kind, cells);
      // A wholly clipped original candidate stays clipped. A retry must not
      // replace a visible candidate with an invisible one to evade overlap.
      if (!cells.size) {
        if (attempt === 0) return;
        continue;
      }
      let overlap = 0;
      for (const k of cells) if (target.has(k)) overlap++;
      const ratio = overlap / cells.size;
      if (ratio < bestOverlap) {
        best = cells;
        bestOverlap = ratio;
      }
      if (ratio <= CONFIG.splash.maxIslandOverlap) break;
    }
    // Bounded retries: if no candidate meets the threshold, keep the best one.
    if (best) for (const k of best) target.add(k);
  }

  // Independent binary masks for the A, B and D comparison samples.
  const SAMPLE_W=420, SAMPLE_H=420, SAMPLE_C=210, SAMPLE_TARGET=9200;
function sampleRng(seed){let t=seed>>>0;return()=>{t=(t+0x6D2B79F5)>>>0;let n=t;n=Math.imul(n^n>>>15,n|1);n^=n+Math.imul(n^n>>>7,n|61);return((n^n>>>14)>>>0)/4294967296}}
function makeShapes(kind,seed){
 const r=sampleRng(seed),v=(a,b)=>a+(b-a)*r(),sg=()=>r()<.5?-1:1;
 const gauss=()=>Math.sqrt(-2*Math.log(Math.max(.000001,r())))*Math.cos(TAU*r());
 const dir=v(0,TAU),cos=Math.cos(dir),sin=Math.sin(dir),shapes=[];
 function drop(x,y,major,minor,angle,rough=0.1){
   shapes.push({x:x*cos-y*sin,y:x*sin+y*cos,a:major,b:minor,angle:angle+dir,rough,p:[v(0,TAU),v(0,TAU),v(0,TAU)],bend:v(-.12,.12)});
 }
 function mass(x,y,size,ratio=1,angle=0,n=3){
   drop(x,y,size,size*ratio,angle,.085);
   for(let i=0;i<n;i++){
     const a=i*TAU/n+v(-.55,.55),q=v(.48,.95),ox=Math.cos(a)*size*q,oy=Math.sin(a)*size*ratio*q;
     const xx=x+ox*Math.cos(angle)-oy*Math.sin(angle),yy=y+ox*Math.sin(angle)+oy*Math.cos(angle);
     const s=size*v(.23,.48);
     drop(xx,yy,s,s*v(.65,1.08),a+angle+v(-.5,.5),.085);
   }
 }
 function small(x,y,s,a=0){drop(x,y,s,s*v(.59,1),a+v(-.65,.65),v(.04,.13))}
 function spray(x,y,n,dir0,spread,dmin,dmax,smin,smax){
   for(let i=0;i<n;i++){
     const a=dir0+v(-spread,spread),d=v(dmin,dmax),s=smin+(smax-smin)*Math.pow(r(),2.1);
     small(x+Math.cos(a)*d,y+Math.sin(a)*d,s,a);
   }
 }
 if(kind===0){
   const x=v(9,38),y=v(-18,15);
   mass(x,y,v(31,37),v(.75,1.08),v(-.5,.5),5);
   const d=v(52,74),ang=v(-1.5,.7);
   mass(x+Math.cos(ang)*d,y+Math.sin(ang)*d,v(10,17),v(.7,1),ang,2);
   spray(x,y,14,v(-.6,.6),1.55,55,142,2.2,14);
   spray(x,y,10,Math.PI+v(-.7,.7),1.6,52,121,2,10.5);
 }else if(kind===1){
   const x=v(-30,17),y=sg()*v(12,51),d=v(50,78),a=v(-.65,.65);
   mass(x,y,v(24,30),v(.78,1.06),v(-1,1),4);
   mass(x+Math.cos(a)*d,y+Math.sin(a)*d,v(23,29),v(.65,1.08),a+v(-.7,.7),3);
   if(r()<.8)mass(x+v(-28,32),y+sg()*v(50,74),v(12,20),v(.8,1),v(-1,1),2);
   spray(x,y,16,v(-.3,.7),2.2,45,140,2,11);
   spray(x,y,7,Math.PI,1.3,43,115,2,8);
 }else if(kind===2){
   const off=v(7,30),cy=v(-14,14);
   mass(off,cy,v(29,38),v(.57,.83),v(-.3,.3),4);
   for(let i=0;i<4;i++){
     const x=off+v(39,103),y=cy+v(-65,65),s=v(9,21);
     mass(x,y,s,v(.58,.92),v(-.7,.7),2);
   }
   spray(off,cy,17,0,1.25,56,122,2,10);
   spray(off,cy,5,Math.PI,1.1,48,88,2,7);
 }else if(kind===3){
   const cy=sg()*v(8,40),cx=v(-15,30);
   mass(cx,cy,v(20,26),v(.8,1.05),v(-1,1),3);
   for(let i=0;i<7;i++){
     const a=v(-2.3,2.5),d=v(40,106),s=v(10,21);
     mass(cx+Math.cos(a)*d,cy+Math.sin(a)*d,s,v(.68,1),a+v(-.6,.6),r()<.55?2:1);
   }
   spray(cx,cy,32,0,2.7,38,148,1.5,8.8);
   spray(cx,cy,9,Math.PI,1.1,40,123,1.5,6);
 }else if(kind===4){
   const x=v(-42,-20),y=v(-40,0),x2=v(43,81),y2=y+v(20,62);
   mass(x,y,v(25,32),v(.68,1.04),v(-.8,.8),4);
   mass(x2,y2,v(20,26),v(.69,1),v(-.8,.8),3);
   mass(x2+v(12,38),y2-v(25,55),v(9,17),v(.7,1),v(-1,1),2);
   spray(x,y,11,Math.PI+v(-.8,.8),1.75,34,83,1.8,10);
   spray(x2,y2,12,v(-1,1),2,32,78,1.8,10.5);
   for(let i=0;i<4;i++)small(v(x+26,x2-26),v(y-16,y2+16),v(2,6),dir);
 }else{
   const x=v(-20,26),y=sg()*v(3,38),a=v(-.5,.5);
   drop(x,y,v(28,36),v(19,28),a,.035);
   drop(x+v(20,39),y+v(-23,-9),v(18,24),v(14,20),a+v(-.8,.5),.045);
   drop(x+v(-28,-14),y+v(11,29),v(18,26),v(14,20),a+v(-.6,.6),.05);
   drop(x+v(6,28),y+v(17,34),v(15,23),v(12,18),a+v(-.5,.5),.06);
   if(r()<.7)drop(x-v(12,38),y-v(15,28),v(11,18),v(9,15),a,.04);
   const b0=v(-1.3,.6),dist=v(62,87);
   mass(x+Math.cos(b0)*dist,y+Math.sin(b0)*dist,v(12,17),v(.72,1),b0,1);
   spray(x,y,13,b0,1.4,53,124,2,10);
   spray(x,y,6,b0+Math.PI,1.3,51,110,2,7);
 }
 return shapes;
}
function raster(shapes,scale){
 const f=new Float32Array(SAMPLE_W*SAMPLE_H);
 let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
 for(const s of shapes){const r=Math.max(s.a,s.b)*1.27*scale;xmin=Math.min(xmin,s.x*scale-r);xmax=Math.max(xmax,s.x*scale+r);ymin=Math.min(ymin,s.y*scale-r);ymax=Math.max(ymax,s.y*scale+r)}
 const sx=Math.min(1,(SAMPLE_W-16)/(xmax-xmin)),sy=Math.min(1,(SAMPLE_H-16)/(ymax-ymin));
 const ox=Math.max(-SAMPLE_C+8-xmin*sx,Math.min(0,SAMPLE_C-8-xmax*sx)),oy=Math.max(-SAMPLE_C+8-ymin*sy,Math.min(0,SAMPLE_C-8-ymax*sy));
 for(const s of shapes){
   const x=SAMPLE_C+s.x*scale*sx+ox,y=SAMPLE_C+s.y*scale*sy+oy,a=s.a*scale,b=s.b*scale;
   const co=Math.cos(s.angle),si=Math.sin(s.angle),radius=Math.max(a,b)*1.65;
   for(let j=Math.max(0,Math.floor(y-radius));j<Math.min(SAMPLE_H,Math.ceil(y+radius));j++){
     for(let i=Math.max(0,Math.floor(x-radius));i<Math.min(SAMPLE_W,Math.ceil(x+radius));i++){
       const dx=(i+.5-x),dy=(j+.5-y),u=(dx*co+dy*si)/a,v=(-dx*si+dy*co)/b;
       const t=Math.atan2(v,u),q=1+s.rough*(.67*Math.sin(3*t+s.p[0])+.33*Math.sin(5*t+s.p[1])+.16*Math.sin(7*t+s.p[2]))+s.bend*Math.cos(t);
       const d=(u*u+v*v)/(q*q);
       if(d<2.72)f[j*SAMPLE_W+i]+=Math.exp(2.9*(1-d));
     }
   }
 }
 const mask=new Uint8Array(SAMPLE_W*SAMPLE_H);let count=0,edge=0;
 for(let p=0;p<f.length;p++)if(f[p]>=1){mask[p]=1;count++;if(p%SAMPLE_W<2||p%SAMPLE_W>=SAMPLE_W-2||p<2*SAMPLE_W||p>=(SAMPLE_H-2)*SAMPLE_W)edge++}
 return {mask,count,edge};
}
function generateSample(kind,seed){
 const shapes=makeShapes(kind,seed);let scale=1,m=raster(shapes,scale);
 for(let i=0;i<6&&Math.abs(m.count-SAMPLE_TARGET)>18;i++){scale*=Math.sqrt(SAMPLE_TARGET/m.count);m=raster(shapes,scale)}
 return m;
}

  function generateSplashInk(cx, cy) {
    const kind = [0, 1, 3][randInt(0, 2)];
    const sample = generateSample(kind, Math.floor(rng() * 4294967296));
    const cells = new Set();
    for (let y=0; y<SAMPLE_H; y++) {
      for (let x=0; x<SAMPLE_W; x++) {
        if (!sample.mask[y*SAMPLE_W+x]) continue;
        const px = Math.floor(cx) + x - SAMPLE_C;
        const py = Math.floor(cy) + y - SAMPLE_C;
        if (px>=0 && px<CONFIG.cols && py>=0 && py<CONFIG.rows) cells.add(key(px,py));
      }
    }
    return cells;
  }

  function splashAt(cx, cy) {
    if (gameOver || phase !== 'splash') return;
    const splashInk = generateSplashInk(cx, cy);
    for (const k of splashInk) addInkCell(k);

    refreshConnected();
    updateResources();
    phase = 'brush';
    brushRemaining = CONFIG.brushAreaPerTurn;
    updateHud();
    updateActionAvailability();
    render();
    showMarkerIntro();
  }

  function placeResource(list, band, value, size, id, isTreasure = false) {
    const radius = size.radius;
    const bandLo = band / 3 * CONFIG.rows;
    const bandHi = (band + 1) / 3 * CONFIG.rows;
    const margin = Math.ceil(radius + 8 * GRID_SCALE);
    const anchor = starterAnchor();
    let x = CONFIG.cols / 2;
    let y = (bandLo + bandHi) / 2;
    let placed = false;

    for (let tries = 0; tries < 360; tries++) {
      x = rand(margin, Math.max(margin + 1, CONFIG.cols - margin));
      y = rand(bandLo + margin, bandHi - margin);
      const tooCloseStarter = Math.hypot(x - anchor.x, y - anchor.y) < CONFIG.resources.minHomeDistance + radius;
      const overlaps = list.some(r =>
        Math.hypot(x - r.x, y - r.y) < radius + r.radius + CONFIG.resources.minGap
      );
      if (!tooCloseStarter && !overlaps) {
        placed = true;
        break;
      }
    }
    if (!placed) return null;

    return {
      id, x, y, band, value, radius, sizeName: size.name,
      initiallyKnown: false,
      positionKnown: false,
      scoreKnown: false,
      coverage: 0,
      connectedCoverage: 0,
      owned: false,
      isTreasure,
    };
  }

  function scoreCandidates(min, max, used) {
    const step = CONFIG.resources.scoreStep;
    const start = Math.ceil(min / step) * step;
    const out = [];
    for (let value = start; value <= max; value += step) {
      if (!used.has(value)) out.push(value);
    }
    return out;
  }

  function takeUniqueScore(min, max, used) {
    const candidates = scoreCandidates(min, max, used);
    if (!candidates.length) throw new Error(`No unique score available in ${min}-${max}`);
    const value = candidates[randInt(0, candidates.length - 1)];
    used.add(value);
    return value;
  }

  function chooseScoreMode(rule) {
    const roll = rng();
    if (roll < rule.fullChance) return 'full';
    if (roll < rule.fullChance + rule.singleChance) return 'single';
    return 'normal';
  }

  function createBandScorePlan(name, count, used) {
    const rule = CONFIG.resources.scoreBands[name];
    const mode = chooseScoreMode(rule);
    const singleIndex = mode === 'single' ? randInt(0, count - 1) : -1;
    const values = [];

    for (let i = 0; i < count; i++) {
      if (mode === 'full') {
        values.push(takeUniqueScore(rule.hitMin, rule.normalMax, used));
      } else if (i === singleIndex) {
        values.push(takeUniqueScore(rule.hitMin, rule.singleMax, used));
      } else {
        values.push(takeUniqueScore(rule.normalMin, rule.normalMax, used));
      }
    }

    return { mode, values };
  }

  function createResources() {
    const list = [];
    const usedScores = new Set();
    const scorePlans = {};
    let id = 0;

    // Narrow score ranges are generated first so cross-band uniqueness never starves them.
    for (const band of [2, 1, 0]) {
      const name = BAND_NAMES[band];
      scorePlans[name] = createBandScorePlan(name, CONFIG.resources.counts[name], usedScores);
    }

    for (let band = 0; band < 3; band++) {
      const name = BAND_NAMES[band];
      const values = shuffled(scorePlans[name].values);
      const sizes = shuffled(CONFIG.resources.sizeDecks[name]);

      // Keep scores, size assignments and separation rules fixed. If a
      // placement gets boxed in, retry the entire band rather than returning
      // the last (invalid) candidate.
      let placedBand = null;
      for (let attempt = 0; attempt < 64; attempt++) {
        const candidates = list.slice();
        const group = [];
        for (let i = 0; i < values.length; i++) {
          const resource = placeResource(candidates, band, values[i], sizes[i], id + i);
          if (!resource) break;
          candidates.push(resource);
          group.push(resource);
        }
        if (group.length === values.length) {
          placedBand = group;
          break;
        }
      }
      if (!placedBand) throw new Error(`Unable to place resources in band ${name}`);
      list.push(...placedBand);
      id += placedBand.length;
    }

    for (let band = 0; band < 3; band++) {
      const knownCandidates = list.filter(resource => resource.band === band && !resource.isTreasure);
      const known = knownCandidates[randInt(0, knownCandidates.length - 1)];
      known.initiallyKnown = true;
      known.positionKnown = true;
    }

    return list;
  }

  function scoreToken(resource) {
    const stateClass = resource.owned ? ' owned' : resource.scoreKnown ? ' known' : '';
    const stateLabel = resource.owned ? '取得済み' : resource.scoreKnown ? '点数判明' : '未判明';
    return `<span class="score-token${stateClass}" aria-label="${resource.value}点 ${stateLabel}">${resource.value}</span>`;
  }

  function renderScoreBoard() {
    if (!scoreBoardEl) return;

    const rows = BAND_NAMES.map((name, band) => {
      const items = resources
        .filter(resource => !resource.isTreasure && resource.band === band)
        .sort((a, b) => a.value - b.value)
        .map(scoreToken)
        .join('');
      return `<div class="score-board-row">
        <div class="score-board-baseline" aria-label="${BAND_LABELS[band]}の基準点 ${BAND_BASELINES[band]}点">
          <span>基準</span>
          <strong>${BAND_BASELINES[band]}</strong>
        </div>
        <span class="score-board-label">${BAND_LABELS[band]}</span>
        <div class="score-board-values">${items}</div>
      </div>`;
    }).join('');

    scoreBoardEl.innerHTML = rows;
  }

  function coverageStats(resource) {
    const r2 = resource.radius * resource.radius;
    const minX = Math.max(0, Math.floor(resource.x - resource.radius));
    const maxX = Math.min(CONFIG.cols - 1, Math.ceil(resource.x + resource.radius));
    const minY = Math.max(0, Math.floor(resource.y - resource.radius));
    const maxY = Math.min(CONFIG.rows - 1, Math.ceil(resource.y + resource.radius));
    let total = 0;
    let covered = 0;
    let connectedCovered = 0;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - resource.x;
        const dy = y - resource.y;
        if (dx * dx + dy * dy > r2) continue;
        total++;
        const k = key(x,y);
        if (!ink.has(k)) continue;
        covered++;
        if (connected.has(k)) connectedCovered++;
      }
    }

    return {
      coverage: total ? covered / total : 0,
      connectedCoverage: total ? connectedCovered / total : 0,
    };
  }

  function showAcquiredFeedback(items) {
    if (!items.length) return;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    const total = items.reduce((sum, item) => sum + item.value, 0);
    feedback = {
      title: items.length === 1 ? '取得' : `${items.length}個取得`,
      detail: `+${total}`,
    };
    feedbackTimer = setTimeout(() => {
      feedback = null;
      feedbackTimer = null;
      render();
    }, 1350);
  }

  function updateResources() {
    const acquiredNow = [];

    for (const resource of resources) {
      const wasOwned = resource.owned;
      const stats = coverageStats(resource);
      resource.coverage = stats.coverage;
      resource.connectedCoverage = stats.connectedCoverage;

      if (resource.coverage > 0) resource.positionKnown = true;
      if (resource.coverage >= CONFIG.scoreRevealCoverage) resource.scoreKnown = true;

      if (
        !resource.owned &&
        resource.coverage >= CONFIG.acquireCoverage &&
        resource.connectedCoverage > 0
      ) {
        resource.owned = true;
        resource.positionKnown = true;
        resource.scoreKnown = true;
        score += resource.value;
      }

      if (!wasOwned && resource.owned) acquiredNow.push(resource);
    }

    renderScoreBoard();
    if (acquiredNow.length) showAcquiredFeedback(acquiredNow);
  }

  function addInkCell(k) {
    if (ink.has(k)) return false;
    ink.add(k);
    pendingConnection.push(k);
    inkPaintQueue.push(k);
    return true;
  }

  // Ink is additive. Only newly painted cells can bridge an old loose component.
  // Eight-neighbor gameplay contact; retain the original refresh timing.
  function refreshConnected() {
    const queue = [];
    function activate(k) {
      if (!ink.has(k) || connected.has(k)) return;
      connected.add(k);
      queue.push(k);
    }
    if (connected.size === 0) {
      for (const k of starterInk) activate(k);
    }
    for (const k of pendingConnection) {
      if (connected.has(k)) continue;
      const p = parseKey(k);
      if (neighbors.some(([dx, dy]) => connected.has(key(p.x + dx, p.y + dy)))) {
        activate(k);
      }
    }
    for (let i = 0; i < queue.length; i++) {
      const p = parseKey(queue[i]);
      for (const [dx,dy] of neighbors) activate(key(p.x + dx, p.y + dy));
    }
    pendingConnection.length = 0;
    if (queue.length) inkLayerDirty = true;
  }

  function activeBrushRadius() {
    return CONFIG.brushRadii[penSize];
  }

  function stampBrush(p, radius = activeBrushRadius()) {
    let spent = 0;
    const maxSpend = Math.floor(brushRemaining + EPS);
    if (maxSpend <= 0) return 0;

    for (let y = p.y - radius; y <= p.y + radius; y++) {
      for (let x = p.x - radius; x <= p.x + radius; x++) {
        if (!inBounds(x,y)) continue;
        if ((x-p.x)**2 + (y-p.y)**2 > radius*radius + 1) continue;
        const k = key(x,y);
        if (ink.has(k)) continue;
        if (spent >= maxSpend) return spent;
        addInkCell(k);
        spent++;
      }
    }
    return spent;
  }

  function extendBrush(to) {
    if (!drawing || phase !== 'brush' || brushRemaining <= EPS) return;
    const from = drawing.last;
    const stepDist = Math.hypot(to.x - from.x, to.y - from.y);
    if (stepDist < .35) return;

    const ux = (to.x - from.x) / stepDist;
    const uy = (to.y - from.y) / stepDist;
    const steps = Math.max(1, Math.ceil(stepDist / .55));
    let last = from;
    let moved = false;

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const p = {
        x: Math.round(from.x + ux * stepDist * t),
        y: Math.round(from.y + uy * stepDist * t),
      };
      const spent = stampBrush(p);
      brushRemaining = Math.max(0, brushRemaining - spent);
      last = p;
      moved = true;
      if (brushRemaining <= EPS) break;
    }

    drawing.last = last;
    drawing.moved = drawing.moved || moved;
    updateHud();
    render();

    if (brushRemaining <= EPS) {
      drawing = null;
      finishBrushPhase();
    }
  }

  function finishStroke() {
    if (!drawing) return;
    const moved = drawing.moved;
    drawing = null;
    if (!moved) {
      render();
      return;
    }
    refreshConnected();
    updateResources();
    updateHud();
    render();
  }

  function finishBrushPhase() {
    refreshConnected();
    updateResources();

    if (round >= CONFIG.rounds) {
      gameOver = true;
      updateHud();
      updateActionAvailability();
      render();
      if (resultTimer !== null) clearTimeout(resultTimer);
      resultTimer = setTimeout(() => {
        resultTimer = null;
        if (gameOver) showResult();
      }, 220);
      return;
    }

    round++;
    phase = 'splash';
    brushRemaining = CONFIG.brushAreaPerTurn;
    updateHud();
    updateActionAvailability();
    render();
    showRoundIntro();
  }

  function showResult() {
    finalScore.textContent = score;
    finalOwned.textContent = resources.filter(r => r.owned).length;
    recordHighScore();
    result.hidden = false;
  }

  function selectPen(next) {
    if (!canAcceptBoardInput() || phase !== 'brush') return;
    penSize = next;
    updateActionAvailability();
    updateHud();
    render();
  }

  function actionToolbarBounds() {
    const shellRect = appShell.getBoundingClientRect();
    const boardRect = boardWrap.getBoundingClientRect();
    const toolRect = actionsEl.getBoundingClientRect();
    const margin = 4;
    const fixedLeft = boardRect.left - shellRect.left + 6;
    const minTop = boardRect.top - shellRect.top + margin;
    const maxTop = Math.max(minTop, boardRect.bottom - shellRect.top - toolRect.height - margin);
    return { fixedLeft, minTop, maxTop };
  }

  function positionActionToolbar(top) {
    const bounds = actionToolbarBounds();
    actionsEl.style.left = `${bounds.fixedLeft}px`;
    actionsEl.style.top = `${clamp(top, bounds.minTop, bounds.maxTop)}px`;
    actionsEl.style.right = 'auto';
    actionsEl.style.bottom = 'auto';
    actionsMoved = true;
  }

  function keepActionToolbarInBounds() {
    if (!actionsMoved) return;
    const shellRect = appShell.getBoundingClientRect();
    const rect = actionsEl.getBoundingClientRect();
    positionActionToolbar(rect.top - shellRect.top);
  }

  function fitPlayAreaToViewport() {
    const shellWidth = appShell.clientWidth;
    const hudHeight = hudEl.getBoundingClientRect().height;
    const availableHeight = Math.max(0, appShell.clientHeight - hudHeight);
    const railWidth = parseFloat(getComputedStyle(appShell).getPropertyValue('--score-rail-width')) || 44;
    const scale = Math.max(0.001, Math.min(
      (shellWidth - railWidth) / CONFIG.cols,
      availableHeight / CONFIG.rows
    ));
    const boardWidth = CONFIG.cols * scale;
    const boardHeight = CONFIG.rows * scale;
    const areaWidth = boardWidth + railWidth;
    playAreaEl.style.width = areaWidth + 'px';
    playAreaEl.style.height = boardHeight + 'px';

    actionsEl.style.width = Math.max(0, boardWidth - 12) + 'px';
    if (!actionsMoved) {
      const boardLeft = (shellWidth - areaWidth) / 2;
      const boardTop = hudHeight + (availableHeight - boardHeight) / 2;
      const toolbarHeight = actionsEl.getBoundingClientRect().height;
      actionsEl.style.left = (boardLeft + 6) + 'px';
      actionsEl.style.top = (boardTop + boardHeight * .77 - toolbarHeight - 6) + 'px';
      actionsEl.style.right = 'auto';
      actionsEl.style.bottom = 'auto';
    }
  }

  function resizeCanvas() {
    fitPlayAreaToViewport();
    const rect = boardWrap.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr,0,0,dpr,0,0);
    clampCamera();
    render();
    if (actionsMoved) requestAnimationFrame(keepActionToolbarInBounds);
  }

  function boardMetrics() {
    const rect = boardWrap.getBoundingClientRect();
    const scale = Math.min(rect.width / CONFIG.cols, rect.height / CONFIG.rows);
    return {
      w: rect.width,
      h: rect.height,
      worldW: CONFIG.cols * scale,
      worldH: CONFIG.rows * scale,
      sx: scale,
      sy: scale,
    };
  }

  function clampCamera() {
    const m = boardMetrics();
    const scaledW = m.worldW * camera.zoom;
    const scaledH = m.worldH * camera.zoom;
    camera.tx = scaledW <= m.w ? (m.w - scaledW) / 2 : clamp(camera.tx, m.w - scaledW, 0);
    camera.ty = scaledH <= m.h ? (m.h - scaledH) / 2 : clamp(camera.ty, m.h - scaledH, 0);
  }

  function centerCamera() {
    const m = boardMetrics();
    camera.tx = (m.w - m.worldW * camera.zoom) / 2;
    camera.ty = (m.h - m.worldH * camera.zoom) / 2;
    clampCamera();
  }

  function updateZoomLabel() {
    zoomResetBtn.textContent = `${Math.round(camera.zoom * 100)}%`;
    zoomOutBtn.disabled = camera.zoom <= CONFIG.zoom.min + .001;
    zoomInBtn.disabled = camera.zoom >= CONFIG.zoom.max - .001;
  }

  function zoomTo(nextZoom, cx = boardWrap.clientWidth / 2, cy = boardWrap.clientHeight / 2) {
    const zoom = clamp(nextZoom, CONFIG.zoom.min, CONFIG.zoom.max);
    const wx = (cx - camera.tx) / camera.zoom;
    const wy = (cy - camera.ty) / camera.zoom;
    camera.zoom = zoom;
    camera.tx = cx - wx * zoom;
    camera.ty = cy - wy * zoom;
    clampCamera();
    updateZoomLabel();
    render();
  }

  function resetCamera() {
    camera.zoom = CONFIG.zoom.default;
    centerCamera();
    updateZoomLabel();
    render();
  }

  function pointerToCell(event) {
    const rect = canvas.getBoundingClientRect();
    const m = boardMetrics();
    const localX = (event.clientX - rect.left - camera.tx) / camera.zoom;
    const localY = (event.clientY - rect.top - camera.ty) / camera.zoom;
    return {
      x: clamp(Math.floor(localX / m.sx), 0, CONFIG.cols - 1),
      y: clamp(Math.floor(localY / m.sy), 0, CONFIG.rows - 1),
    };
  }

  function renderBands(m) {
    const bandHeight = m.worldH / 3;
    const fills = ['#eee6d5', '#f5eddc', '#fbf4e6'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = fills[i];
      ctx.fillRect(0, i * bandHeight, m.worldW, bandHeight);
    }

    ctx.strokeStyle = 'rgba(78,68,51,.20)';
    ctx.lineWidth = 1 / camera.zoom;
    ctx.setLineDash([5 / camera.zoom, 5 / camera.zoom]);
    for (let i = 1; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * bandHeight);
      ctx.lineTo(m.worldW, i * bandHeight);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  function renderCoinHalo(resource, m) {
    const x = (resource.x + .5) * m.sx;
    const y = (resource.y + .5) * m.sy;
    const radius = resource.radius * m.sx;
    const spread = 8 / camera.zoom;
    const outer = radius + spread;

    ctx.save();
    ctx.translate(x, y);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, outer);
    glow.addColorStop(0, 'rgba(255,255,255,.18)');
    glow.addColorStop(.56, 'rgba(255,255,255,.14)');
    glow.addColorStop(.78, 'rgba(255,255,255,.08)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, outer, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function renderPositionMarker(resource, m) {
    if (!resource.initiallyKnown || resource.coverage > 0 || resource.owned) return;
    const x = (resource.x + .5) * m.sx;
    const y = (resource.y + .5) * m.sy;
    const drift = 5 / camera.zoom;
    const dx = Math.sin((resource.id + 1) * 2.17) * drift;
    const dy = Math.cos((resource.id + 1) * 1.63) * drift * .65;
    const haloR = 19 / camera.zoom;

    ctx.save();
    ctx.translate(x + dx, y + dy);
    ctx.scale(1.25, .82);
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, haloR);
    halo.addColorStop(0, COLORS.positionSoft);
    halo.addColorStop(.48, 'rgba(96,119,124,.16)');
    halo.addColorStop(1, 'rgba(96,119,124,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x + dx, y + dy);
    ctx.globalAlpha = .62;
    ctx.fillStyle = COLORS.position;
    ctx.font = `800 ${9 / camera.zoom}px system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, .5 / camera.zoom);
    ctx.restore();
  }

  function renderCoin(resource, m) {
    const x = (resource.x + .5) * m.sx;
    const y = (resource.y + .5) * m.sy;
    const radius = resource.radius * m.sx;

    if (resource.owned) {
      renderCoinHalo(resource, m);
      ctx.save();
      ctx.translate(x,y);
      ctx.fillStyle = resource.isTreasure ? COLORS.treasure : COLORS.coin;
      ctx.beginPath();
      ctx.arc(0,0,radius,0,TAU);
      ctx.fill();
      ctx.fillStyle = COLORS.acquiredDark;
      ctx.font = `800 ${clamp(radius * .65, 11 / camera.zoom, 22 / camera.zoom)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(resource.value),0,.5 / camera.zoom);
      ctx.restore();
      return;
    }

    if (resource.coverage <= 0) {
      renderPositionMarker(resource, m);
      return;
    }

    renderCoinHalo(resource, m);

    const r2 = resource.radius * resource.radius;
    const minX = Math.max(0, Math.floor(resource.x - resource.radius));
    const maxX = Math.min(CONFIG.cols - 1, Math.ceil(resource.x + resource.radius));
    const minY = Math.max(0, Math.floor(resource.y - resource.radius));
    const maxY = Math.min(CONFIG.rows - 1, Math.ceil(resource.y + resource.radius));

    // Keep a transparent border for sampling a partially revealed resource.
    const tileW = maxX - minX + 3;
    const tileH = maxY - minY + 3;
    if (resourceTile.width < tileW) resourceTile.width = tileW;
    if (resourceTile.height < tileH) resourceTile.height = tileH;
    resourceTileCtx.clearRect(0, 0, resourceTile.width, resourceTile.height);
    resourceTileCtx.fillStyle = resource.isTreasure ? COLORS.partialTreasure : COLORS.partial;
    for (let yy = minY; yy <= maxY; yy++) {
      for (let xx = minX; xx <= maxX; xx++) {
        const dx = xx - resource.x;
        const dy = yy - resource.y;
        if (dx * dx + dy * dy > r2 || !ink.has(key(xx,yy))) continue;
        resourceTileCtx.fillRect(xx - minX + 1, yy - minY + 1, 1, 1);
      }
    }
    ctx.drawImage(resourceTile, 0, 0, tileW, tileH,
      (minX - 1) * m.sx, (minY - 1) * m.sy, tileW * m.sx, tileH * m.sy);

    if (resource.scoreKnown) {
      const text = String(resource.value);
      const textY = .5 / camera.zoom;
      const lift = .8 / camera.zoom;
      ctx.save();
      ctx.translate(x,y);
      ctx.font = `800 ${clamp(radius * .56, 11 / camera.zoom, 20 / camera.zoom)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = .34;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, 0, textY - lift);
      ctx.globalAlpha = 1;
      ctx.shadowColor = 'rgba(18,31,34,.55)';
      ctx.shadowBlur = 2.2 / camera.zoom;
      ctx.shadowOffsetY = 2 / camera.zoom;
      ctx.fillStyle = COLORS.revealedText;
      ctx.fillText(text, 0, textY);
      ctx.restore();
    }
  }

  function renderFeedback(m) {
    if (!feedback) return;
    const centerX = m.w / 2;
    const top = 54;
    const width = Math.min(180, m.w - 40);
    const height = 44;

    ctx.save();
    ctx.fillStyle = COLORS.acquired;
    ctx.shadowColor = 'rgba(0,0,0,.20)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.roundRect(centerX - width / 2, top, width, height, 13);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = COLORS.acquiredDark;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 12px system-ui';
    ctx.fillText(feedback.title, centerX - 18, top + height / 2);
    ctx.font = '900 20px system-ui';
    ctx.fillText(feedback.detail, centerX + 42, top + height / 2);
    ctx.restore();
  }

  function paintInkCell(k) {
    const {x, y} = parseKey(k);
    inkLayerCtx.fillStyle = connected.has(k) ? '#1f2927' : '#525755';
    inkLayerCtx.fillRect(x, y, 1, 1);
  }

  function renderInkLayer(m) {
    // Repaint when existing ink changes color, or the board is reset.
    if (inkLayerDirty) {
      inkLayerCtx.clearRect(0, 0, inkLayer.width, inkLayer.height);
      for (const k of ink) paintInkCell(k);
      inkLayerDirty = false;
    } else {
      for (const k of inkPaintQueue) paintInkCell(k);
    }
    inkPaintQueue.length = 0;
    // The main context already has the pixel ratio, pan and zoom applied.
    ctx.drawImage(inkLayer, 0, 0, m.worldW, m.worldH);
  }

  function render() {
    const m = boardMetrics();
    ctx.clearRect(0,0,m.w,m.h);
    ctx.fillStyle = '#ded4bd';
    ctx.fillRect(0,0,m.w,m.h);

    ctx.save();
    ctx.translate(camera.tx, camera.ty);
    ctx.scale(camera.zoom, camera.zoom);

    renderBands(m);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    renderInkLayer(m);

    for (const resource of resources) renderCoin(resource, m);

    ctx.restore();
    renderFeedback(m);
  }

  function updateActionAvailability() {
    splashBtn.disabled = gameOver || phase !== 'splash';
    thinBtn.disabled = gameOver || phase !== 'brush';
    wideBtn.disabled = gameOver || phase !== 'brush';

    splashBtn.classList.toggle('active', phase === 'splash');
    thinBtn.classList.toggle('active', phase === 'brush' && penSize === 'thin');
    wideBtn.classList.toggle('active', phase === 'brush' && penSize === 'wide');

    splashLeftEl.textContent = `${round}/${CONFIG.rounds}`;
    penLoadEl.classList.toggle('inactive', phase !== 'brush' || gameOver);
  }

  function updateHud() {
    scoreEl.textContent = score;
    roundEl.textContent = `${round}/${CONFIG.rounds}`;
    ownedEl.textContent = resources.filter(r => r.owned).length;

    const ratio = clamp(brushRemaining / CONFIG.brushAreaPerTurn, 0, 1);
    const inkPercent = Math.ceil(ratio * 100);
    inkFillEl.style.height = `${ratio * 100}%`;
    brushRemainingEl.textContent = `${inkPercent}%`;
    penLoadEl.setAttribute('aria-valuenow', String(inkPercent));
    penLoadEl.setAttribute('aria-valuemax', '100');
    penLoadEl.setAttribute('aria-valuetext', `残り${inkPercent}%`);

    if (gameOver) {
      hintEl.textContent = '終了';
    } else if (phase === 'splash') {
      hintEl.textContent = `ラウンド${round}：スプラッシュを1回`;
    } else {
      const penLabel = penSize === 'thin' ? '細ペン' : '太ペン';
      hintEl.textContent = `ラウンド${round}：${penLabel}　残りインク ${Math.ceil(brushRemaining)}`;
    }
  }

  function renderDistributionPanel() {
    distributionContent.innerHTML = BAND_NAMES.map((name, i) => {
      const rule = CONFIG.resources.scoreBands[name];
      const count = CONFIG.resources.counts[name];
      return `<div class="distribution-row">
        <strong>${BAND_LABELS[i]} <small>${count}個</small></strong>
        <span>通常 ${rule.normalMin}〜${rule.normalMax} / 当たり下限 ${rule.hitMin} / 単発上限 ${rule.singleMax}</span>
      </div>`;
    }).join('') + `
      <p class="distribution-note">通常14個。点数は10点刻みで全14個重複なし。通常・単発当たり・全体当たりがあり、当たりは毎回保証されず複数層で起こることもある。全体当たりは下限だけ上がり、単発当たりは1個だけ上限が広がる。サイズは上層=小2/中3/大1、中層=小2/中1/大2、下層=小1/中1/大1。30%で点数判明、70%以上を塗って起点のインク溜まりへ接続すると取得。</p>`;
  }

  function reset(useSameSeed) {
    if (!useSameSeed) seed = randomSeed();
    rng = mulberry32(seed);
    ink = new Set();
    starterInk = new Set();
    connected = new Set();
    pendingConnection = [];
    inkPaintQueue = [];
    inkLayerDirty = true;
    if (resultTimer !== null) clearTimeout(resultTimer);
    resultTimer = null;
    resources = createResources();
    score = 0;
    round = 1;
    phase = 'splash';
    penSize = 'thin';
    brushRemaining = CONFIG.brushAreaPerTurn;
    drawing = null;
    pendingSplash = null;
    gesture = null;
    pointers.clear();
    actionDrag = null;
    actionsEl.classList.remove('dragging');
    gameOver = false;
    feedback = null;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = null;
    result.hidden = true;
    distributionPanel.hidden = true;
    hideTurnOverlay();

    createStarterPuddle();
    refreshConnected();
    updateResources();
    updateHud();
    updateActionAvailability();
    resetCamera();
    renderDistributionPanel();
    render();
  }

  function beginTwoFingerGesture() {
    const points = [...pointers.values()];
    if (points.length !== 2) return;
    const rect = canvas.getBoundingClientRect();
    const mx = (points[0].x + points[1].x) / 2 - rect.left;
    const my = (points[0].y + points[1].y) / 2 - rect.top;
    const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1;

    if (drawing) finishStroke();
    pendingSplash = null;
    gesture = {
      distance,
      zoom: camera.zoom,
      wx: (mx - camera.tx) / camera.zoom,
      wy: (my - camera.ty) / camera.zoom,
    };
  }

  function canAcceptBoardInput() {
    return !gameOver && startScreen.hidden && turnOverlay.hidden && result.hidden && distributionPanel.hidden;
  }

  actionsEl.addEventListener('pointerdown', event => {
  if (event.target.closest('.action')) return;
  if (!canAcceptBoardInput() || phase !== 'brush' || actionDrag) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;

  const rect = actionsEl.getBoundingClientRect();
  const shellRect = appShell.getBoundingClientRect();
  actionDrag = {
    pointerId: event.pointerId,
    offsetY: event.clientY - rect.top,
  };

  positionActionToolbar(rect.top - shellRect.top);
  actionsEl.classList.add('dragging');
  actionsEl.setPointerCapture?.(event.pointerId);
  event.preventDefault();
});

actionsEl.addEventListener('pointermove', event => {
  if (!actionDrag || actionDrag.pointerId !== event.pointerId) return;
  const shellRect = appShell.getBoundingClientRect();
  positionActionToolbar(event.clientY - shellRect.top - actionDrag.offsetY);
  event.preventDefault();
});

function endActionToolbarDrag(event) {
  if (!actionDrag || actionDrag.pointerId !== event.pointerId) return;
  actionDrag = null;
  actionsEl.classList.remove('dragging');
  try {
    if (actionsEl.hasPointerCapture?.(event.pointerId)) actionsEl.releasePointerCapture(event.pointerId);
  } catch (_) {}
}

actionsEl.addEventListener('pointerup', endActionToolbarDrag);
actionsEl.addEventListener('pointercancel', endActionToolbarDrag);
actionsEl.addEventListener('lostpointercapture', event => {
  if (actionDrag && actionDrag.pointerId === event.pointerId) {
    actionDrag = null;
    actionsEl.classList.remove('dragging');
  }
});

  canvas.addEventListener('pointerdown', event => {
    if (!canAcceptBoardInput()) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.size === 2) {
      beginTwoFingerGesture();
      return;
    }
    if (pointers.size !== 1) return;

    const p = pointerToCell(event);
    if (phase === 'splash') {
      pendingSplash = {
        pointerId: event.pointerId,
        clientX: event.clientX,
        clientY: event.clientY,
      };
      return;
    }

    if (brushRemaining <= EPS) return;
    drawing = { pointerId: event.pointerId, last: p, moved: false };
  });

  canvas.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId) || !canAcceptBoardInput()) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.size === 2 && gesture) {
      const points = [...pointers.values()];
      const rect = canvas.getBoundingClientRect();
      const mx = (points[0].x + points[1].x) / 2 - rect.left;
      const my = (points[0].y + points[1].y) / 2 - rect.top;
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1;
      const zoom = clamp(gesture.zoom * distance / gesture.distance, CONFIG.zoom.min, CONFIG.zoom.max);
      camera.zoom = zoom;
      camera.tx = mx - gesture.wx * zoom;
      camera.ty = my - gesture.wy * zoom;
      clampCamera();
      updateZoomLabel();
      render();
      return;
    }

    if (pointers.size !== 1) return;

    if (pendingSplash && pendingSplash.pointerId === event.pointerId) {
      const moved = Math.hypot(event.clientX - pendingSplash.clientX, event.clientY - pendingSplash.clientY);
      if (moved > TAP_MOVE_PX) pendingSplash = null;
    }

    if (drawing && drawing.pointerId === event.pointerId) {
      extendBrush(pointerToCell(event));
    }
  });

  function endPointer(event) {
    if (!pointers.has(event.pointerId)) return;
    const wasPendingSplash = pendingSplash && pendingSplash.pointerId === event.pointerId;
    const shouldFinishStroke = drawing && drawing.pointerId === event.pointerId;
    const wasGesture = !!gesture;
    const accept = canAcceptBoardInput();
    pointers.delete(event.pointerId);

    if (wasPendingSplash) {
      const moved = Math.hypot(event.clientX - pendingSplash.clientX, event.clientY - pendingSplash.clientY);
      pendingSplash = null;
      if (accept && !wasGesture && pointers.size === 0 && moved <= TAP_MOVE_PX) {
        const p = pointerToCell(event);
        splashAt(p.x, p.y);
      }
    }
    // Some touch devices report the last movement only with pointerup.
    if (shouldFinishStroke && !wasGesture) {
      if (accept && phase === 'brush') extendBrush(pointerToCell(event));
      finishStroke();
    }
    if (pointers.size < 2) gesture = null;
  }

  function cancelBoardPointer(event) {
    if (!pointers.delete(event.pointerId)) return;
    if (pendingSplash?.pointerId === event.pointerId) pendingSplash = null;
    if (drawing?.pointerId === event.pointerId) finishStroke();
    if (pointers.size < 2) gesture = null;
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', cancelBoardPointer);
  canvas.addEventListener('lostpointercapture', cancelBoardPointer);

  splashBtn.addEventListener('click', () => {
    if (!gameOver && phase === 'splash') {
      hintEl.textContent = `ラウンド${round}：盤面をタップしてスプラッシュ`;
    }
  });
  thinBtn.addEventListener('click', () => selectPen('thin'));
  wideBtn.addEventListener('click', () => selectPen('wide'));
  startBtn.addEventListener('click', () => {
    if (startScreen.hidden) return;
    startScreen.hidden = true;
    showRoundIntro();
    requestAnimationFrame(() => {
      resizeCanvas();
      render();
    });
  });
  newBtn.addEventListener('click', () => { reset(false); showRoundIntro(); });
  retryBtn.addEventListener('click', () => { reset(true); showRoundIntro(); });
  nextBtn.addEventListener('click', () => { reset(false); showRoundIntro(); });
  zoomInBtn.addEventListener('click', () => zoomTo(camera.zoom + CONFIG.zoom.step));
  zoomOutBtn.addEventListener('click', () => zoomTo(camera.zoom - CONFIG.zoom.step));
  zoomResetBtn.addEventListener('click', resetCamera);

  distributionBtn.addEventListener('click', () => {
    distributionPanel.hidden = !distributionPanel.hidden;
  });
  distributionClose.addEventListener('click', () => {
    distributionPanel.hidden = true;
  });
  let resizeQueued = false;
  function queueResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      fitStartScreen();
      resizeCanvas();
    });
  }
  window.addEventListener('resize', queueResize);
  window.visualViewport?.addEventListener('resize', queueResize);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(queueResize).observe(appShell);
  }

  requestAnimationFrame(() => {
    renderHighScores();
    fitStartScreen();
    resizeCanvas();
    reset(true);
  });
})();
