
(() => {
  'use strict';
 
  const sharedLandmarks = () => [
    {
      id: 'tree-a',
      type: 'tree',
      x: 540,
      y: 230,
      viewX: 540,
      viewY: 170,
      poolX: 540,
      poolY: 233,
      silhouette: true
    },
    {
      id: 'rock-a',
      type: 'rock',
      x: 930,
      y: 430,
      viewX: 930,
      viewY: 400.5,
      poolX: 930,
      poolY: 433,
      silhouette: true
    },
    {
      id: 'enemy-base',
      type: 'enemy',
      x: 1320,
      y: 197,
      viewX: 1320,
      viewY: 197,
      poolX: 1320,
      poolY: 250,
      poolRx: 70,
      poolRy: 30,
      silhouette: false
    }
  ];
 
  const stage3Landmarks = () => [
    {
      id: 'red-ink-a',
      type: 'red-ink',
      x: 540,
      y: 230,
      viewX: 540,
      viewY: 170,
      poolX: 540,
      poolY: 233,
      silhouette: true
    },
    {
      id: 'red-ink-b',
      type: 'red-ink',
      x: 1150,
      y: 620,
      viewX: 1150,
      viewY: 560,
      poolX: 1150,
      poolY: 623,
      silhouette: false
    },
    {
      id: 'relay-a',
      type: 'relay',
      x: 930,
      y: 430,
      viewX: 930,
      viewY: 400.5,
      poolX: 930,
      poolY: 433,
      silhouette: true,
      baseDensity: 2
    },
    {
      id: 'enemy-base',
      type: 'enemy',
      x: 1320,
      y: 197,
      viewX: 1320,
      viewY: 197,
      poolX: 1320,
      poolY: 250,
      poolRx: 70,
      poolRy: 30,
      silhouette: false
    }
  ];
 
  const STAGES = {
    1: {
      id: 1,
      title: 'Stage 1',
      subtitle: '探索・増員',
      world: { width: 1600, height: 740 },
      home: {
        x: 300,
        y: 506,
        poolOffsetY: 78,
        initialPoolCells: 201,
        poolRadiusX: 72,
        poolRadiusY: 38
      },
      enemyBase: { x: 1320, y: 197, captureRequired: 4, captureRadius: 64 },
      initialUnits: 3,
      maxUnits: 10,
      combat: false,
      wildlife: [],
      landmarks: sharedLandmarks(),
      nextStage: 2,
      stageLabel: 'Stage 1 / 探索・増員 / 制圧4体'
    },
    2: {
      id: 2,
      title: 'Stage 2',
      subtitle: '野生戦闘',
      world: { width: 1600, height: 740 },
      home: {
        x: 300,
        y: 506,
        poolOffsetY: 78,
        initialPoolCells: 201,
        poolRadiusX: 72,
        poolRadiusY: 38
      },
      enemyBase: { x: 1320, y: 197, captureRequired: 3, captureRadius: 64 },
      initialUnits: 3,
      maxUnits: 10,
      combat: true,
      wildlife: [
        { id: 'wild-upper', x: 800, y: 185 },
        { id: 'wild-lower', x: 800, y: 555 },
        { id: 'wild-base', x: 1240, y: 250 }
      ],
      landmarks: sharedLandmarks(),
      nextStage: 3,
      stageLabel: 'Stage 2 / 野生戦闘 / 制圧3体'
    },
    3: {
      id: 3,
      title: 'Stage 3',
      subtitle: '赤戦線 TEST',
      world: { width: 1600, height: 740 },
      home: {
        x: 300,
        y: 506,
        poolOffsetY: 78,
        initialPoolCells: 201,
        poolRadiusX: 72,
        poolRadiusY: 38
      },
      enemyBase: { x: 1320, y: 197, captureRequired: 2, captureRadius: 64 },
      initialUnits: 3,
      maxUnits: 10,
      combat: true,
      wildlife: [],
      landmarks: stage3Landmarks(),
      stage3Test: true,
      redInitialUnits: 0,
      redGenerationCost: 150,
      redMaxUnits: 3,
      redInkLoads: 3,
      hiddenRedInkLoads: 3,
      redDisengageDistance: 20,
      blackDisengageDistance: 60,
      enemyMaxUnits: null,
      enemyFirstReinforcementMs: 150000,
      enemyReinforcementIntervalMs: 75000,
      enemyPatrolRadius: 155,
      enemyGuards: [
        { id: 'guard-center', role: 'center', x: 1320, y: 250 },
        { id: 'guard-upper', role: 'outer', x: 1320, y: 100 },
        { id: 'guard-lower', role: 'outer', x: 1320, y: 400 }
      ],
      nextStage: null,
      stageLabel: 'Stage 3 TEST / 赤インク発見→前線形成 / 敵3体'
    }
  };
 
  const params = new URLSearchParams(window.location.search);
  const requested = Number(params.get('stage'));
  const bootMode = !STAGES[requested];
  const stage = STAGES[requested] ?? STAGES[1];
 
  window.__INKFRONT_STAGES = STAGES;
  window.__INKFRONT_STAGE = stage;
  window.__INKFRONT_BOOT_MODE = bootMode;
  window.__INKFRONT_RUNTIME_CONFIG = {
    worldWidth: stage.world.width,
    worldHeight: stage.world.height,
    homeX: stage.home.x,
    homeY: stage.home.y,
    enemyBaseX: stage.enemyBase.x,
    enemyBaseY: stage.enemyBase.y,
    initialUnits: stage.initialUnits,
    maxUnits: stage.maxUnits,
    stageLabel: stage.stageLabel
  };
 
  document.addEventListener('DOMContentLoaded', () => {
    document.body.classList.toggle('boot-mode', bootMode);
    document.body.classList.toggle('game-mode', !bootMode);
 
    const current = document.getElementById('devStageCurrent');
    if (current) current.textContent = bootMode ? '起動画面' : `Stage ${stage.id}`;
 
    if (!bootMode) {
      const dots = [...document.querySelectorAll('.sandbox-stages .stage')];
      dots.forEach((dot, index) => dot.classList.toggle('now', index === stage.id - 1));
    }
  });
})();
