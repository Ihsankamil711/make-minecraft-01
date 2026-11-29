// Boot and the single frame loop. Input is polled once per painted frame, play advances in fixed
// 1/60 s steps, the events a step raised become sound and screen flashes, and the view paints whatever
// the world now holds. Query flags: ?seed=N fixes the quarry; ?shot=start|play|sky|lost poses a
// screenshot scene, paints it a few times and raises window.__shotReady when the frame is final.
import { createAudio } from './audio.js';
import { MODE, createGame } from './game.js';
import { createHud } from './hud.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';
import { QUARRY, STEP } from './config.js';

/** How long a single painted frame may contribute to the simulation, so a stall cannot spiral. */
const MAX_FRAME = 0.25;
/** How far behind real time the fixed-step loop may fall before it starts shedding steps. */
const MAX_BACKLOG = 0.2;
/** Frames the staged screenshot scene paints before it calls itself ready. */
const SHOT_FRAMES = 4;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const requestedSeed = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(requestedSeed) ? requestedSeed : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const game = createGame(seed);
const hud = createHud();
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();
renderer.rebuildAll(game.world);

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** The slow, high orbit the title screen watches the two islands from. */
function titleView(now) {
  const sway = Math.sin((now / 1000) * 0.1) * 3;
  return {
    orbit: {
      eye: [QUARRY.cx + 44 + sway, 34, QUARRY.cz + 47],
      target: [QUARRY.cx, 33, QUARRY.cz],
    },
  };
}

function requestLock() {
  try {
    const pending = canvas.requestPointerLock?.();
    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  } catch {
    // A refused lock (embedded frame, headless browser) must not stop the game running.
  }
}

function beginNewRun() {
  audio.unlock();
  if (game.run.mode === MODE.TITLE) game.start();
  else game.restart();
  input.clearHeld();
  requestLock();
}

function resumeRun() {
  audio.unlock();
  game.run.mode = MODE.PLAY;
  input.clearHeld();
  requestLock();
}

function restartRun() {
  audio.unlock();
  game.restart();
  input.clearHeld();
  requestLock();
}

function pauseRun() {
  game.run.mode = MODE.PAUSED;
  input.clearHeld();
}

/** Turn the rules' events into sound and light. */
function playEvents() {
  for (const event of game.takeEvents()) {
    switch (event.type) {
      case 'dig':
        audio.dig(event.kind);
        renderer.burst(
          { x: event.x + 0.5, y: event.y + 0.5, z: event.z + 0.5 },
          event.color,
          { count: 16, speed: 3.6, life: 0.75, gravity: -16, size: 0.11 },
        );
        break;
      case 'chip':
        audio.chip(event.stage);
        break;
      case 'place':
        audio.place();
        break;
      case 'shard':
        audio.shard();
        game.flash('rgba(255, 209, 102, 0.3)', 0.75);
        renderer.burst(
          { x: event.x + 0.5, y: event.y + 0.5, z: event.z + 0.5 },
          0xffd166,
          { count: 28, speed: 4.4, life: 1.1, gravity: -2, size: 0.15, additive: true },
        );
        break;
      case 'flip':
        audio.flip();
        game.flash(event.gravity === 1 ? 'rgba(176, 124, 240, 0.42)' : 'rgba(116, 230, 207, 0.36)', 0.9);
        renderer.burst(
          { x: event.x, y: event.y, z: event.z },
          event.gravity === 1 ? 0xb07cf0 : 0x74e6cf,
          { count: 30, speed: 2.5, life: 1.0, gravity: 0, size: 0.22, additive: true },
        );
        break;
      case 'win':
        audio.win();
        break;
      case 'lose':
        audio.lose();
        game.flash('rgba(255, 96, 28, 0.4)', 1);
        break;
      default:
        break;
    }
  }
}

function wireDom() {
  document.getElementById('startButton').addEventListener('click', beginNewRun);
  document.getElementById('resumeButton').addEventListener('click', resumeRun);
  document.getElementById('restartButton').addEventListener('click', restartRun);

  canvas.addEventListener('click', () => {
    if (game.run.mode === MODE.PLAY && document.pointerLockElement !== canvas) requestLock();
  });
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  window.addEventListener('keydown', () => audio.unlock(), { once: true });

  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== canvas && game.run.mode === MODE.PLAY) pauseRun();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.run.mode === MODE.PLAY) pauseRun();
  });
}

/** Apply the one-shot key presses the input adapter queued for this frame. */
function applyActions(actions) {
  if (actions & ACTION_CONFIRM) {
    if (game.run.mode === MODE.TITLE || game.run.mode === MODE.WON || game.run.mode === MODE.LOST) beginNewRun();
    else if (game.run.mode === MODE.PAUSED) resumeRun();
  }
  if (actions & ACTION_PAUSE) {
    if (game.run.mode === MODE.PLAY) pauseRun();
    else if (game.run.mode === MODE.PAUSED) resumeRun();
  }
  if (actions & ACTION_RESTART && game.run.mode !== MODE.TITLE) restartRun();
}

function runGame() {
  wireDom();

  let previous = performance.now();
  let pendingTime = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - previous) / 1000, MAX_FRAME);
    previous = now;

    const actions = input.takeActions();
    const pointer = input.takeLook();
    document.body.classList.toggle('digging', input.isDigging());

    if (game.run.mode === MODE.PLAY) {
      game.look.yaw += pointer.yaw;
      game.look.pitch = clamp(game.look.pitch + pointer.pitch, -1.5, 1.5);
    }

    applyActions(actions);

    if (game.run.mode === MODE.PLAY) {
      pendingTime = Math.min(pendingTime + dt, MAX_BACKLOG);
      const clicks = input.takeClicks();
      const slot = input.takeSlot();
      let firstStep = true;
      while (pendingTime >= STEP) {
        const move = input.move();
        game.step(STEP, {
          move: { forward: move.forward, strafe: move.strafe },
          jump: move.jump,
          clicks: firstStep ? clicks : { dig: false, place: false },
          slot: firstStep ? slot : -1,
        });
        firstStep = false;
        pendingTime -= STEP;
      }
    } else {
      pendingTime = 0;
      // Drain input the paused or ended game will not read, so it cannot fire on resume.
      input.takeClicks();
      input.takeSlot();
    }

    playEvents();
    renderer.syncDirty(game.world);
    hud.update(game);
    renderer.render(game, game.run.mode === MODE.TITLE ? titleView(now) : null);
  }

  requestAnimationFrame(frame);
}

/** Stage a screenshot: pose the real game, paint a handful of frames, then announce readiness. */
function stageAndPaint(name) {
  const view = stageShot(name, game);
  renderer.syncDirty(game.world);
  hud.update(game);
  let painted = 0;
  function paint() {
    renderer.syncDirty(game.world);
    renderer.render(game, view);
    hud.update(game);
    painted += 1;
    if (painted < SHOT_FRAMES) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

if (shotName) stageAndPaint(shotName);
else runGame();
