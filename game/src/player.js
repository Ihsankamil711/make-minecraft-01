// The miner's body: a square column that walks, jumps and falls through the voxel grid, stopped by
// solid blocks one axis at a time. Gravity is a sign the body carries, so the same motion code walks
// on the quarry floor (gravity -1) and on the upside-down ceiling of the Hollow Sky (gravity +1).
import { PLAYER, SPAWN } from './config.js';

export function createPlayer(world) {
  const body = {
    x: SPAWN.x, y: 0, z: SPAWN.z,
    vx: 0, vy: 0, vz: 0,
    gravity: -1,
    grounded: false,
    yaw: 0,
    pitch: 0,
  };

  /** Whether the body's box overlaps any solid block at this position. */
  function blocked(x, y, z) {
    const half = PLAYER.halfWidth;
    const hh = PLAYER.halfHeight;
    const minX = Math.floor(x - half + 1e-5);
    const maxX = Math.floor(x + half - 1e-5);
    const minY = Math.floor(y - hh + 1e-5);
    const maxY = Math.floor(y + hh - 1e-5);
    const minZ = Math.floor(z - half + 1e-5);
    const maxZ = Math.floor(z + half - 1e-5);
    for (let by = minY; by <= maxY; by += 1) {
      for (let bz = minZ; bz <= maxZ; bz += 1) {
        for (let bx = minX; bx <= maxX; bx += 1) if (world.solid(bx, by, bz)) return true;
      }
    }
    return false;
  }

  /** Put the body's feet on the quarry's turf at x/z, facing inward. */
  function spawn(x = SPAWN.x, z = SPAWN.z) {
    const top = world.surfaceAt(Math.floor(x), Math.floor(z));
    body.x = x;
    body.z = z;
    body.y = (top < 0 ? 30 : top + 1) + PLAYER.halfHeight + 0.01;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    body.gravity = -1;
    body.grounded = false;
    body.yaw = Math.PI;
    body.pitch = -0.08;
  }

  /** Stand on the sky island's underside at x/z, in inverted gravity. */
  function spawnInverted(x, z) {
    const floor = world.undersideAt(Math.floor(x), Math.floor(z));
    body.x = x;
    body.z = z;
    body.y = (floor < 0 ? 44 : floor) - PLAYER.halfHeight;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    body.gravity = 1;
    body.grounded = true;
    body.pitch = 0.25;
  }

  /** Flip gravity, stopping the fall so the turn is readable. */
  function flip() {
    body.gravity *= -1;
    body.vy = 0;
    body.grounded = false;
  }

  /**
   * Advance one step. `move` carries forward/strafe in -1..1 and a jump request; the body walks
   * relative to `body.yaw`. In inverted gravity the strafe axis is mirrored, so A and D swap sides.
   */
  function step(dt, move) {
    const sin = Math.sin(body.yaw);
    const cos = Math.cos(body.yaw);
    const forwardX = -sin;
    const forwardZ = -cos;
    const rightX = cos;
    const rightZ = -sin;
    const strafe = body.gravity === 1 ? -move.strafe : move.strafe;
    let dx = forwardX * move.forward + rightX * strafe;
    let dz = forwardZ * move.forward + rightZ * strafe;
    const length = Math.hypot(dx, dz);
    if (length > 1) {
      dx /= length;
      dz /= length;
    }
    if (length > 1e-4) body.yawFacing = Math.atan2(-dx, -dz);
    body.vx = dx * PLAYER.speed;
    body.vz = dz * PLAYER.speed;

    if (move.jump && body.grounded) {
      body.vy = -body.gravity * PLAYER.jump;
      body.grounded = false;
    }
    body.vy = Math.max(-PLAYER.terminal, Math.min(PLAYER.terminal, body.vy + body.gravity * PLAYER.gravity * dt));

    const nx = body.x + body.vx * dt;
    if (!blocked(nx, body.y, body.z)) body.x = nx;
    else body.vx = 0;

    const nz = body.z + body.vz * dt;
    if (!blocked(body.x, body.y, nz)) body.z = nz;
    else body.vz = 0;

    const ny = body.y + body.vy * dt;
    body.grounded = false;
    if (!blocked(body.x, ny, body.z)) {
      body.y = ny;
    } else {
      if (body.vy * body.gravity > 0) {
        body.grounded = true;
        if (body.gravity === -1) body.y = Math.floor(ny - PLAYER.halfHeight) + 1 + PLAYER.halfHeight;
        else body.y = Math.floor(ny + PLAYER.halfHeight) - PLAYER.halfHeight;
      }
      body.vy = 0;
    }
  }

  /** The camera's position: the eye sits toward the head, whichever way gravity points. */
  function eye() {
    return { x: body.x, y: body.y - body.gravity * PLAYER.eye, z: body.z };
  }

  /** The body's axis-aligned box, used for hazard tests and the no-build-inside-yourself rule. */
  function box() {
    const half = PLAYER.halfWidth;
    const hh = PLAYER.halfHeight;
    return { minX: body.x - half, maxX: body.x + half, minY: body.y - hh, maxY: body.y + hh, minZ: body.z - half, maxZ: body.z + half };
  }

  return { body, spawn, spawnInverted, flip, step, blocked, eye, box };
}
