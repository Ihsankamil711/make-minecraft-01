// The miner's body: a square column that walks, jumps and falls through the block grid, its motion
// resolved one axis at a time so a wall never swallows a frame. Gravity is a sign the body carries,
// so one motion routine serves the quarry floor (-1) and the Hollow Sky's ceiling (+1); the only
// things that change between them are which way the eye sits and which way A and D point.
import { PLAYER, SPAWN } from './config.js';

/** Slightly less than a cell, so a body resting exactly on a boundary does not claim the next block. */
const NUDGE = 1e-5;

export function createPlayer(world) {
  const body = {
    x: SPAWN.x,
    y: 0,
    z: SPAWN.z,
    vx: 0,
    vy: 0,
    vz: 0,
    gravity: -1,
    grounded: false,
    yaw: 0,
    pitch: 0,
    // View-only motion cues: the camera reads these, the collision body never does.
    bob: 0,
    impact: 0,
  };

  /** Would the body's box sit inside solid ground at this spot? */
  function blocked(x, y, z) {
    const half = PLAYER.halfWidth;
    const tall = PLAYER.halfHeight;
    const minX = Math.floor(x - half + NUDGE);
    const maxX = Math.floor(x + half - NUDGE);
    const minY = Math.floor(y - tall + NUDGE);
    const maxY = Math.floor(y + tall - NUDGE);
    const minZ = Math.floor(z - half + NUDGE);
    const maxZ = Math.floor(z + half - NUDGE);
    for (let by = minY; by <= maxY; by += 1) {
      for (let bz = minZ; bz <= maxZ; bz += 1) {
        for (let bx = minX; bx <= maxX; bx += 1) {
          if (world.solid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  /** Drop the body's motion and stand it at a spot, facing the way the caller asks. */
  function stand(x, z, y, gravity) {
    body.x = x;
    body.z = z;
    body.y = y;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    body.gravity = gravity;
    body.bob = 0;
    body.impact = 0;
  }

  /** Clear the body and place its feet on the quarry's turf, facing out over the island. */
  function spawn(x = SPAWN.x, z = SPAWN.z) {
    const top = world.surfaceAt(Math.floor(x), Math.floor(z));
    stand(x, z, (top < 0 ? 30 : top + 1) + PLAYER.halfHeight + 0.01, -1);
    body.grounded = false;
    body.yaw = Math.PI;
    body.pitch = -0.08;
  }

  /** Stand the body on the Hollow Sky's underside, in inverted gravity. */
  function spawnInverted(x, z) {
    const floor = world.undersideAt(Math.floor(x), Math.floor(z));
    stand(x, z, (floor < 0 ? 44 : floor) - PLAYER.halfHeight, 1);
    body.grounded = true;
    body.pitch = 0.25;
  }

  /** Turn gravity over, killing any fall so the flip lands as a readable moment. */
  function flip() {
    body.gravity = -body.gravity;
    body.vy = 0;
    body.grounded = false;
    body.impact = 0.7;
  }

  /**
   * One fixed step. `move` is forward/strafe in -1..1 plus a jump request, read relative to the
   * body's yaw. Up here in inverted gravity the strafe axis is mirrored, so A and D swap sides.
   */
  function step(dt, move) {
    const wasGrounded = body.grounded;
    const sin = Math.sin(body.yaw);
    const cos = Math.cos(body.yaw);
    const strafe = body.gravity === 1 ? -move.strafe : move.strafe;
    let dx = -sin * move.forward + cos * strafe;
    let dz = -cos * move.forward - sin * strafe;
    const length = Math.hypot(dx, dz);
    if (length > 1) {
      dx /= length;
      dz /= length;
    }
    body.vx = dx * PLAYER.speed;
    body.vz = dz * PLAYER.speed;
    body.bob += Math.hypot(body.vx, body.vz) * dt;
    body.impact = Math.max(0, body.impact - dt * 3.4);

    if (move.jump && body.grounded) {
      body.vy = -body.gravity * PLAYER.jump;
      body.grounded = false;
    }
    body.vy += body.gravity * PLAYER.gravity * dt;
    body.vy = Math.max(-PLAYER.terminal, Math.min(PLAYER.terminal, body.vy));

    // Horizontal motion first, each axis on its own so sliding along a wall keeps the other axis.
    const nextX = body.x + body.vx * dt;
    if (blocked(nextX, body.y, body.z)) body.vx = 0;
    else body.x = nextX;

    const nextZ = body.z + body.vz * dt;
    if (blocked(body.x, body.y, nextZ)) body.vz = 0;
    else body.z = nextZ;

    // Then the vertical, where a collision either lands the body or stops it against a ceiling.
    const nextY = body.y + body.vy * dt;
    body.grounded = false;
    if (!blocked(body.x, nextY, body.z)) {
      body.y = nextY;
    } else {
      if (body.vy * body.gravity > 0) {
        body.grounded = true;
        if (!wasGrounded) body.impact = Math.min(1, Math.abs(body.vy) / PLAYER.terminal + 0.2);
        body.y = body.gravity === -1
          ? Math.floor(nextY - PLAYER.halfHeight) + 1 + PLAYER.halfHeight
          : Math.floor(nextY + PLAYER.halfHeight) - PLAYER.halfHeight;
      }
      body.vy = 0;
    }
  }

  /** The camera's position: the eye sits toward the head, whichever way gravity points. */
  function eye() {
    return { x: body.x, y: body.y - body.gravity * PLAYER.eye, z: body.z };
  }

  /** The body's axis-aligned box, for hazard tests and the no-block-inside-yourself rule. */
  function box() {
    return {
      minX: body.x - PLAYER.halfWidth,
      maxX: body.x + PLAYER.halfWidth,
      minY: body.y - PLAYER.halfHeight,
      maxY: body.y + PLAYER.halfHeight,
      minZ: body.z - PLAYER.halfWidth,
      maxZ: body.z + PLAYER.halfWidth,
    };
  }

  return { body, spawn, spawnInverted, flip, step, blocked, eye, box };
}
