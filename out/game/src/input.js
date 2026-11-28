// Keyboard, mouse and pointer lock. Held keys walk; pointer motion looks around once the canvas holds
// the lock; left click mines, right click builds; 1 to 5 choose a hotbar slot. One-shot presses
// (confirm, pause, restart) are queued as bit flags and consumed once by the frame loop.
import { LOOK_SENSITIVITY } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let slot = -1;
  let lookX = 0;
  let lookY = 0;
  let dig = false;
  let place = false;

  window.addEventListener('keydown', (event) => {
    if (MOVE_KEYS.has(event.code)) event.preventDefault();
    if (event.repeat) {
      held.add(event.code);
      return;
    }
    if (event.code === 'Enter' || event.code === 'Space') actions |= ACTION_CONFIRM;
    if (event.code === 'Escape' || event.code === 'KeyP') actions |= ACTION_PAUSE;
    if (event.code === 'KeyR') actions |= ACTION_RESTART;
    if (/^Digit[1-5]$/.test(event.code)) slot = Number(event.code.slice(5)) - 1;
    held.add(event.code);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button === 0) dig = true;
    if (event.button === 2) place = true;
  });
  document.addEventListener('mousemove', (event) => {
    if (document.pointerLockElement !== canvas) return;
    lookX += event.movementX;
    lookY += event.movementY;
  });

  return {
    move() {
      const forward = (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0) - (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0);
      const strafe = (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) - (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
      return { forward, strafe, jump: held.has('Space') };
    },
    /** The pointer motion since the last frame, already scaled to radians. */
    takeLook() {
      const taken = { yaw: -lookX * LOOK_SENSITIVITY, pitch: -lookY * LOOK_SENSITIVITY };
      lookX = 0;
      lookY = 0;
      return taken;
    },
    takeClicks() {
      const taken = { dig, place };
      dig = false;
      place = false;
      return taken;
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeSlot() {
      const taken = slot;
      slot = -1;
      return taken;
    },
    clearHeld() {
      held.clear();
    },
  };
}
