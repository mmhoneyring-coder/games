
(() => {
  'use strict';
 
  const STAGE = window.__INKFRONT_STAGE;
  if (!STAGE || window.__INKFRONT_BOOT_MODE) return;
 
  const engine = window.__INKFRONT_ENGINE;
  const game = window.__INKFRONT_GAME;
  const fog = window.__INKFRONT_FOG;
  if (!engine || !game || !fog) return;
 
  const GENERATION_THRESHOLD = 100;
  const GENERATION_RECOVERY_THRESHOLD = 1;
  const VISIBILITY_SAMPLE_MS = 80;
  const BRIGHT_ALPHA = 0.45;
  const NEIGHBORS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
 
  const state = {
    overlayActive: false,
    pausedBeforeOverlay: false,
    pausedViaButton: false,
    queue: [],
    density3Explained: false,
    enemyBaseExplained: false,
    density2CombatExplained: false,
    density3TutorialPending: false,
    density3StrokeActive: false
  };
 
  function installUi() {
    if (!document.getElementById('inkfrontTutorialStyle')) {
      const style = document.createElement('style');
      style.id = 'inkfrontTutorialStyle';
      style.textContent = `
        .if-tutorial-overlay {
          position: fixed;
          z-index: 92;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: max(22px, env(safe-area-inset-top)) max(22px, env(safe-area-inset-right)) max(22px, env(safe-area-inset-bottom)) max(22px, env(safe-area-inset-left));
          background: transparent;
          backdrop-filter: none;
        }
        .if-tutorial-overlay[hidden] { display: none; }
        .if-help-button { min-width: 44px; font-size: 18px; opacity: 1; }
        .if-help-open { background: rgba(25,30,35,.32); }
        .if-help-open .if-tutorial-card {
          width: min(520px, 90vw);
          max-height: 88vh;
          max-height: 88dvh;
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
        }
        .if-help-open .if-tutorial-copy {
          overflow-y: auto;
          min-height: 0;
          text-align: left;
          padding: 0 8px;
          touch-action: pan-y;
          overscroll-behavior: contain;
        }
        .if-help-open .if-tutorial-copy .if-help-heading {
          margin-top: 8px;
          font-size: 14px;
          color: #24282b;
        }
        .if-help-open .if-tutorial-button { flex-shrink: 0; }
        .if-tutorial-card {
          width: min(430px, 86vw);
          padding: 25px 26px 23px;
          border: 1px solid rgba(65,58,48,.18);
          border-radius: 18px;
          background: rgba(255,253,246,.97);
          box-shadow: 0 12px 40px rgba(40,35,28,.16);
          text-align: center;
        }
        .if-tutorial-card h2 {
          margin: 0 0 12px;
          color: #24282b;
          font-size: 22px;
          letter-spacing: .04em;
        }
        .if-tutorial-copy {
          display: grid;
          gap: 7px;
          margin: 0 0 19px;
          color: #625d55;
          font-size: 13px;
          font-weight: 700;
          line-height: 1.65;
        }
        .if-tutorial-copy p { margin: 0; }
        .if-tutorial-button {
          min-width: 138px;
          min-height: 42px;
          padding: 0 20px;
          border: 0;
          border-radius: 12px;
          background: #17222d;
          color: #fff;
          font-size: 13px;
          font-weight: 900;
          letter-spacing: .05em;
        }
        .if-generation-progress {
          position: absolute;
          z-index: 2;
          top: 62px;
          right: 49px;
          min-width: 126px;
          padding: 7px 10px;
          border: 1px solid rgba(65,75,87,.18);
          border-radius: 10px;
          background: rgba(255,255,255,.94);
          box-shadow: 0 4px 14px rgba(0,0,0,.07);
          color: #445365;
          font-size: 10px;
          font-weight: 850;
          line-height: 1.2;
          text-align: center;
          white-space: nowrap;
          pointer-events: none;
        }
        .if-generation-progress[hidden] { display: none; }
      `;
      document.head.appendChild(style);
    }
 
    let overlay = document.getElementById('inkfrontTutorialOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'inkfrontTutorialOverlay';
      overlay.className = 'if-tutorial-overlay';
      overlay.hidden = true;
      overlay.innerHTML = `
        <div class="if-tutorial-card" role="dialog" aria-modal="true" aria-labelledby="inkfrontTutorialTitle">
          <h2 id="inkfrontTutorialTitle"></h2>
          <div class="if-tutorial-copy" id="inkfrontTutorialCopy"></div>
          <button class="if-tutorial-button" id="inkfrontTutorialButton" type="button">続ける</button>
        </div>`;
      document.body.appendChild(overlay);
    }
 
    let progress = document.getElementById('inkfrontGenerationProgress');
    const tools = document.querySelector('.tools');
    if (!progress && tools) {
      progress = document.createElement('div');
      progress.id = 'inkfrontGenerationProgress';
      progress.className = 'if-generation-progress';
      progress.hidden = true;
      progress.setAttribute('aria-live', 'polite');
      tools.appendChild(progress);
    }
 
    return {
      overlay,
      title: document.getElementById('inkfrontTutorialTitle'),
      copy: document.getElementById('inkfrontTutorialCopy'),
      button: document.getElementById('inkfrontTutorialButton'),
      progress
    };
  }
 
  const ui = installUi();
 
  function pauseForOverlay() {
    state.pausedBeforeOverlay = Boolean(game.paused);
    state.pausedViaButton = false;
    if (state.pausedBeforeOverlay) return;
 
    const pauseButton = document.getElementById('pause');
    if (pauseButton) {
      pauseButton.click();
      state.pausedViaButton = true;
      return;
    }
    game.setPaused(true);
  }
 
  function restorePauseAfterOverlay() {
    if (state.pausedBeforeOverlay || game.stageTimedOut || game.enemyCaptured) return;
    const pauseButton = document.getElementById('pause');
    if (state.pausedViaButton && pauseButton && game.paused) {
      pauseButton.click();
      return;
    }
    game.setPaused(false);
  }
 
  function renderTutorial(message) {
    if (!ui.overlay || !ui.title || !ui.copy || !ui.button) return false;
    ui.title.textContent = message.title;
    ui.overlay.classList.toggle('if-help-open', Boolean(message.help));
    ui.copy.replaceChildren(...message.lines.map(line => {
      const p = document.createElement('p');
      p.textContent = line;
      if (message.help && line.startsWith('■ ')) p.className = 'if-help-heading';
      return p;
    }));
    ui.button.textContent = message.button ?? '続ける';
    ui.overlay.hidden = false;
    ui.button.focus({ preventScroll: true });
    return true;
  }
 
  function showTutorial(message) {
    if (game.stageTimedOut || game.enemyCaptured) return false;
    if (state.overlayActive) {
      state.queue.push(message);
      return true;
    }
 
    state.overlayActive = true;
    pauseForOverlay();
    if (!renderTutorial(message)) {
      state.overlayActive = false;
      restorePauseAfterOverlay();
      return false;
    }
    return true;
  }
 
  function closeTutorial() {
    if (!state.overlayActive) return;
    if (state.queue.length) {
      renderTutorial(state.queue.shift());
      return;
    }
 
    state.overlayActive = false;
    if (ui.overlay) ui.overlay.hidden = true;
    restorePauseAfterOverlay();
  }
 
  const helpButton = document.createElement('button');
  helpButton.type = 'button';
  helpButton.id = 'inkfrontHelp';
  helpButton.className = 'dev-btn ui if-help-button';
  helpButton.textContent = '？';
  helpButton.setAttribute('aria-label', 'ヘルプ');
  helpButton.setAttribute('aria-haspopup', 'dialog');
  document.querySelector('.dev-tools')?.appendChild(helpButton);

  helpButton.addEventListener('click', () => {
    if (state.overlayActive) return;
    engine.endStroke();
    const lines = [
      '■ インク',
      '本拠点につながる道から黒インクを伸ばす。重ねると濃さ1→2→3になる。',
      '道が切れても残ったインクは消えない。つなぎ直すまで、その先から新しい道は描けない。',
      '中立インクにつなぐと黒の濃さ1になる。',
      '■ 兵士',
      '兵士はインクの道を自動で進む。黒の濃さ3を100作ると黒兵が1体増える。',
      '■ 戦闘',
      '濃さ2以上の道では移動速度が上がり、兵士は1回だけ致命的なダメージをHP1で耐える。',
      '■ 視界',
      '暗い場所は未探索。道を描くと周辺がぼんやり見え、兵士が探索すると明るくなる。',
      '本拠点との接続が切れると、兵士の周囲を除いて探索済みの視界はぼんやりに戻る。再接続で回復する。',
      '■ 拠点',
      '敵拠点に黒兵を' + STAGE.enemyBase.captureRequired + '人送り込むと制圧できる。'
    ];
    if (STAGE.id === 3) {
      lines.splice(4, 0, '赤インクは発見後に使用可能。黒に重ねると濃さを保ったまま赤になり、赤に重ねると濃さが上がる。');
      lines.splice(lines.indexOf('■ 戦闘'), 0, '赤の濃さ3を' + STAGE.redGenerationCost + '作ると赤兵が1体増える。赤兵は黒兵より戦闘に強い。');
      lines.push('赤兵は敵拠点を制圧できない。敵インクは通行できるが、塗り替えられない。');
      lines.push('濃さ2以上の赤インクの支援では、致命的なダメージを2回までHP1で耐える。');
    }
    if (STAGE.timeLimitMs) lines.push('■ 時間', '増援予告が0になると敵が増える。15分で時間切れ。一時停止中は時間が進まない。');
    showTutorial({ title: 'ヘルプ', lines, button: '閉じる', help: true });
  });

  ui.button?.addEventListener('click', closeTutorial);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.overlayActive) closeTutorial();
  });
 
  function generationThreshold() {
    if (game.occupiedUnits() >= STAGE.maxUnits) return null;
    return game.occupiedUnits() === 0
      ? GENERATION_RECOVERY_THRESHOLD
      : GENERATION_THRESHOLD;
  }
 
  function density3ComponentUnspent(startKey) {
    const start = engine.cells.get(startKey);
    if (!start || start.ink !== 'black' || start.d < 3 || !engine.activeKeys.has(startKey)) return 0;
 
    const visited = new Set([startKey]);
    const queue = [start];
    let unspent = 0;
 
    for (let index = 0; index < queue.length; index += 1) {
      const cell = queue[index];
      if (!game.consumedDensity3Keys?.has(cell.key)) unspent += 1;
 
      for (const [du, dv] of NEIGHBORS) {
        const key = engine.key(cell.u + du, cell.v + dv);
        if (visited.has(key) || !engine.activeKeys.has(key)) continue;
        const next = engine.cells.get(key);
        if (!next || next.ink !== 'black' || next.d < 3) continue;
        visited.add(key);
        queue.push(next);
      }
    }
    return unspent;
  }
 
  function showGenerationProgress(startKey) {
    if (STAGE.id !== 1 || !ui.progress) return;
    const threshold = generationThreshold();
    if (!Number.isFinite(threshold)) {
      ui.progress.hidden = true;
      return;
    }
    const unspent = density3ComponentUnspent(startKey);
    const remaining = Math.max(0, threshold - unspent);
    state.density3StrokeActive = true;
    ui.progress.textContent = `兵士増員まで\n残り ${remaining}`;
    ui.progress.hidden = false;
  }
 
  function hideGenerationProgress() {
    state.density3StrokeActive = false;
    if (ui.progress) ui.progress.hidden = true;
  }
 
  function explainDensity3() {
    showTutorial({
      title: '兵士を増やす',
      lines: ['濃さ2のインクをさらに塗って「濃さ3」を100作ると、兵士が1体増える']
    });
  }
 
  function onDensity3Promoted(key) {
    if (STAGE.id !== 1 || !engine.activeKeys.has(key)) return;
    showGenerationProgress(key);
    if (state.density3Explained || state.density3TutorialPending) return;
 
    state.density3Explained = true;
    state.density3TutorialPending = true;
    queueMicrotask(() => {
      state.density3TutorialPending = false;
      engine.endStroke();
      explainDensity3();
    });
  }
 
  function installDensity3Tracking() {
    const originalTouchCell = engine.touchCell.bind(engine);
    engine.touchCell = function touchCellWithTutorial(cell) {
      const before = cell?.key ? this.cells.get(cell.key) : null;
      const promoting = Boolean(
        this.stroke &&
        before?.ink === 'black' &&
        this.ink === 'black' &&
        before.d === 2 &&
        this.existedAtStrokeStart?.(cell.key, before) &&
        this.activeKeys.has(cell.key)
      );
 
      const result = originalTouchCell(cell);
      const after = cell?.key ? this.cells.get(cell.key) : null;
      if (promoting && after?.ink === 'black' && after.d === 3) {
        onDensity3Promoted(cell.key);
      }
      return result;
    };
 
    const originalEndStroke = engine.endStroke.bind(engine);
    engine.endStroke = function endStrokeWithTutorial(...args) {
      const result = originalEndStroke(...args);
      hideGenerationProgress();
      return result;
    };
  }
 
  function onEnemyBaseSeen() {
    if (STAGE.id !== 1 || state.enemyBaseExplained) return false;
    state.enemyBaseExplained = true;
 
    const lines = [`敵の拠点を制圧するには、兵士を${STAGE.enemyBase.captureRequired}人送り込む必要がある`];
    if (!state.density3Explained) {
      state.density3Explained = true;
      lines.push('濃さ2のインクをさらに塗って「濃さ3」を100作ると、兵士が1体増える');
    }
 
    showTutorial({ title: '敵拠点', lines });
    return true;
  }
 
  function fogAlphaAt(x, y) {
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
 
  function watchStage1EnemyBaseVisibility() {
    if (STAGE.id !== 1 || state.enemyBaseExplained || game.enemyCaptured) return;
    if (fogAlphaAt(STAGE.enemyBase.x, STAGE.enemyBase.y) <= BRIGHT_ALPHA) onEnemyBaseSeen();
  }
 
  function watchStage2EnemyVisibility() {
    if (STAGE.id !== 2 || state.density2CombatExplained) return;
    const enemies = game.combatController?.enemies ?? [];
    const visible = enemies.some(enemy => enemy?.element?.classList.contains('if-vision-bright'));
    if (!visible) return;
 
    state.density2CombatExplained = true;
    showTutorial({
      title: '濃さ2の効果',
      lines: [
        '濃さ2以上の道では、兵士の移動速度が上がる',
        '兵士は濃さ2以上の道で1回だけ、倒されるダメージをHP1で耐える'
      ]
    });
  }
 
  let redExplained = false;
  function watchStage3RedDiscovery() {
    if (STAGE.id !== 3 || redExplained || game.stageTimedOut || game.enemyCaptured) return;
    const observed = window.__INKFRONT_LANDMARK_STATE?.observedIds;
    if (!observed?.has('red-ink-a') && !observed?.has('red-ink-b')) return;
    redExplained = true;
    engine.endStroke();
    showTutorial({
      title: '赤インクを発見',
      lines: [
        '赤インクを装填できるようになった。装填回数には限りがある。',
        '黒インクに重ねると濃さを保ったまま赤になる。赤に重ねると濃さが上がる。',
        'つながった赤の濃さ3を150作ると赤兵が1体増える。',
        '赤兵は戦闘に強いが、敵拠点を制圧できるのは黒兵だけ。'
      ]
    });
  }
  document.getElementById('devClearInk')?.addEventListener('click', () => { redExplained = false; });

  let lastVisibilitySampleAt = -Infinity;
  function visibilityLoop(now) {
    if (now - lastVisibilitySampleAt >= VISIBILITY_SAMPLE_MS) {
      lastVisibilitySampleAt = now;
      watchStage1EnemyBaseVisibility();
      watchStage2EnemyVisibility();
      watchStage3RedDiscovery();
    }
    requestAnimationFrame(visibilityLoop);
  }
 
  installDensity3Tracking();
  requestAnimationFrame(visibilityLoop);
 
  if (STAGE.id === 1) {
    showTutorial({
      title: 'まずは探索',
      lines: [
        'インクで道を作り、兵士を導く',
        '周辺を探索し、敵の拠点を探そう'
      ],
      button: 'はじめる'
    });
  }
 
  if (STAGE.id === 2 || STAGE.id === 3) {
    showTutorial({
      title: STAGE.id === 2 ? '時間と戦闘' : '赤戦線',
      lines: [
        STAGE.id === 2 ? '野生の敵が時間経過で増える。' : '赤インクを探し、赤兵で前線を支えよう。',
        '増援までの時間は画面上部で確認できる。',
        '15分以内に敵拠点を制圧しよう。'
      ],
      button: 'はじめる'
    });
  }

  window.__INKFRONT_TUTORIAL = {
    state,
    showTutorial,
    closeTutorial
  };
})();
