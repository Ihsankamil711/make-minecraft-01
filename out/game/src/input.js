// Keyboard, mouse and pointer lock, gathered into one small adapter the frame loop polls. Held keys
// feed movement; pointer motion feeds the look only while the canvas holds the lock; clicks mine and
// build; digits 1 to 5 choose a hotbar slot. One-shot presses become bit flags, so a key pressed
// between two frames is always seen exactly once. Mouse buttons also report whether they are still
// held, which only squeezes the crosshair, so a released button can never stick a control on.
import { LOOK_SENSITIVITY } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

/** Keys whose browser default (scrolling, page find, tabbing) would fight the game. */
const SWALLOWED = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space',
]);

const FORWARD_KEYS = ['KeyW', 'ArrowUp'];
const BACK_KEYS = ['KeyS', 'ArrowDown'];
const RIGHT_KEYS = ['KeyD', 'ArrowRight'];
const LEFT_KEYS = ['KeyA', 'ArrowLeft'];

export function createInput(canvas) {
  const held = new Set();
  let queued = 0;
  let chosenSlot = -1;
  let mouseX = 0;
  let mouseY = 0;
  let mine = false;
  let build = false;
  let leftDown = false;
  let rightDown = false;

  const isDown = (codes) => codes.some((code) => held.has(code));

  function onKeyDown(event) {
    if (SWALLOWED.has(event.code)) event.preventDefault();
    held.add(event.code);
    if (event.repeat) return;
    const { code } = event;
    if (code === 'Enter' || code === 'Space') queued |= ACTION_CONFIRM;
    if (code === 'Escape' || code === 'KeyP') queued |= ACTION_PAUSE;
    if (code === 'KeyR') queued |= ACTION_RESTART;
    if (/^Digit[1-5]$/.test(code)) chosenSlot = Number(code.slice(5)) - 1;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => {
    held.clear();
    leftDown = false;
    rightDown = false;
  });
  window.addEventListener('pointerup', (event) => {
    if (event.button === 0) leftDown = false;
    if (event.button === 2) rightDown = false;
  });
  window.addEventListener('pointercancel', () => {
    leftDown = false;
    rightDown = false;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button === 0) {
      mine = true;
      leftDown = true;
    }
    if (event.button === 2) {
      build = true;
      rightDown = true;
    }
  });

  document.addEventListener('mousemove', (event) => {
    if (document.pointerLockElement !== canvas) return;
    mouseX += event.movementX;
    mouseY += event.movementY;
  });

  return {
    /** Movement axes in -1..1 plus whether jump is held, read fresh every step. */
    move() {
      return {
        forward: (isDown(FORWARD_KEYS) ? 1 : 0) - (isDown(BACK_KEYS) ? 1 : 0),
        strafe: (isDown(RIGHT_KEYS) ? 1 : 0) - (isDown(LEFT_KEYS) ? 1 : 0),
        jump: held.has('Space'),
      };
    },
    /** Pointer travel since the last frame, converted to radians of yaw and pitch. */
    takeLook() {
      const look = { yaw: -mouseX * LOOK_SENSITIVITY, pitch: -mouseY * LOOK_SENSITIVITY };
      mouseX = 0;
      mouseY = 0;
      return look;
    },
    takeClicks() {
      const clicks = { dig: mine, place: build };
      mine = false;
      build = false;
      return clicks;
    },
    takeActions() {
      const actions = queued;
      queued = 0;
      return actions;
    },
    takeSlot() {
      const slot = chosenSlot;
      chosenSlot = -1;
      return slot;
    },
    /** Whether a mouse button is still down, for the crosshair's squeeze; never a game input. */
    isDigging() {
      return leftDown || rightDown;
    },
    clearHeld() {
      held.clear();
      leftDown = false;
      rightDown = false;
    },
  };
}
