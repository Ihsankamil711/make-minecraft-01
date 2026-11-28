// Boot and the one loop: input is read every frame, play advances in fixed 1/60 s steps, events become
// sound and screen flashes, and the view paints what is there. ?seed=N fixes the world; ?shot=start,
// play, sky or lost poses a screenshot scene, paints it a few times and sets window.__shotReady.
import { createGame, MODE } from './game.js';
import { createHud } from './hud.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART } from './input.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';
import { QUARRY, STEP } from './config.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const game = createGame(seed);
const hud = createHud();
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();
renderer.rebuildAll(game.world);

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function titleView(now) {
  const t = now / 1000;
  return {
    orbit: {
      eye: [QUARRY.cx + 44 + Math.sin(t * 0.1) * 3, 34, QUARRY.cz + 47],
      target: [QUARRY.cx, 33, QUARRY.cz],
    },
  };
}

function requestLock() {
  try {
    const pending = canvas.requestPointerLock?.();
    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  } catch {
    // Pointer lock can be refused (an embedded frame, a headless browser): the game still runs.
  }
}

function beginNewRun() {
  audio.unlock();
  if (game.run.mode === MODE.TITLE) game.start();
  else game.restart();
  input.clearHeld();
  requestLock();
}

function resume() {
  audio.unlock();
  game.run.mode = MODE.PLAY;
  input.clearHeld();
  requestLock();
}

function handleEvents() {
  for (const event of game.takeEvents()) {
    if (event.type === 'dig') audio.dig(event.kind);
    else if (event.type === 'place') audio.place();
    else if (event.type === 'shard') {
      audio.shard();
      game.flash('rgba(255, 209, 102, 0.3)', 0.75);
    } else if (event.type === 'flip') {
      audio.flip();
      game.flash(event.gravity === 1 ? 'rgba(176, 124, 240, 0.42)' : 'rgba(116, 230, 207, 0.36)', 0.9);
    } else if (event.type === 'win') audio.win();
    else if (event.type === 'lose') {
      audio.lose();
      game.flash('rgba(255, 96, 28, 0.4)', 1);
    }
  }
}

function runGame() {
  document.getElementById('startButton').addEventListener('click', beginNewRun);
  document.getElementById('resumeButton').addEventListener('click', resume);
  document.getElementById('restartButton').addEventListener('click', () => {
    audio.unlock();
    game.restart();
    input.clearHeld();
    requestLock();
  });
  canvas.addEventListener('click', () => {
    if (game.run.mode === MODE.PLAY && document.pointerLockElement !== canvas) requestLock();
  });
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  window.addEventListener('keydown', () => audio.unlock(), { once: true });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== canvas && game.run.mode === MODE.PLAY) {
      game.run.mode = MODE.PAUSED;
      input.clearHeld();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.run.mode === MODE.PLAY) game.run.mode = MODE.PAUSED;
  });

  let last = performance.now();
  let accumulator = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.25);
    last = now;
    const actions = input.takeActions();
    const look = input.takeLook();

    if (game.run.mode === MODE.PLAY) {
      game.look.yaw += look.yaw;
      game.look.pitch = clamp(game.look.pitch + look.pitch, -1.5, 1.5);
    }

    if (actions & ACTION_CONFIRM) {
      if (game.run.mode === MODE.TITLE) beginNewRun();
      else if (game.run.mode === MODE.WON || game.run.mode === MODE.LOST) beginNewRun();
      else if (game.run.mode === MODE.PAUSED) resume();
    }
    if (actions & ACTION_PAUSE) {
      if (game.run.mode === MODE.PLAY) {
        game.run.mode = MODE.PAUSED;
        input.clearHeld();
      } else if (game.run.mode === MODE.PAUSED) resume();
    }
    if (actions & ACTION_RESTART && game.run.mode !== MODE.TITLE) {
      audio.unlock();
      game.restart();
      input.clearHeld();
      requestLock();
    }

    if (game.run.mode === MODE.PLAY) {
      accumulator = Math.min(accumulator + dt, 0.2);
      const clicks = input.takeClicks();
      const slot = input.takeSlot();
      let first = true;
      while (accumulator >= STEP) {
        const move = input.move();
        game.step(STEP, {
          move: { forward: move.forward, strafe: move.strafe },
          jump: move.jump,
          clicks: first ? clicks : { dig: false, place: false },
          slot: first ? slot : -1,
        });
        first = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      input.takeClicks();
      input.takeSlot();
    }

    handleEvents();
    renderer.syncDirty(game.world);
    hud.update(game);
    const view = game.run.mode === MODE.TITLE ? titleView(now) : undefined;
    renderer.render(game, view);
  }

  requestAnimationFrame(frame);
}

if (shot) {
  const view = stageShot(shot, game);
  renderer.syncDirty(game.world);
  hud.update(game);
  let frames = 0;
  function paint() {
    renderer.syncDirty(game.world);
    renderer.render(game, view);
    hud.update(game);
    frames += 1;
    if (frames < 4) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
} else {
  runGame();
}
