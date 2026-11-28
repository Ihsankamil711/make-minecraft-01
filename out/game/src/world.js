// The block grid and the quarry it holds: seeded generation of the lower island (loam, peat, shale,
// chalk pockets, a violet Mirrorstrata seam at its roots, an Emberflow crater and three Sunshards)
// and of the Hollow Sky overhead (an inverted island with four more Sunshards and three return
// mirrors buried in its underside). Also the voxel ray the miner aims with, and dirty-chunk bookkeeping
// so the renderer only rebuilds what a block change touched.
import {
  AIR, ANCHOR, BLOCKS, CHALK, CLOUDSTONE, EMBER, LOAM, MIRROR, PEAT, QUARRY, SHALE, SKY, SKYLOAM,
  SUNSHARD, WORLD,
} from './config.js';
import { createNoise, createRandom } from './random.js';

const chunkKey = (cx, cy, cz) => `${cx},${cy},${cz}`;

export function createWorld(seed) {
  const { width: W, height: H, depth: D, chunk: C } = WORLD;
  const cells = new Uint8Array(W * H * D);
  const dirty = new Set();
  const state = { shards: [], ember: { x: 0, z: 0 }, mirror: 0, seed };
  let random = createRandom(seed);
  let noise = createNoise(random);

  const index = (x, y, z) => x + W * (z + D * y);
  const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z < D;
  const get = (x, y, z) => (inside(x, y, z) ? cells[index(x, y, z)] : AIR);
  const inBounds = inside;
  const solid = (x, y, z) => BLOCKS[get(x, y, z)].solid;
  const hazard = (x, y, z) => Boolean(BLOCKS[get(x, y, z)].hazard);
  const breakable = (x, y, z) => Boolean(BLOCKS[get(x, y, z)].breakable);

  /** Write a cell without touching the mesh state (generation only). */
  function put(x, y, z, id) {
    if (inside(x, y, z)) cells[index(x, y, z)] = id;
  }

  /** Mark the chunk holding a cell dirty, and any neighbour whose border face it shares. */
  function markDirty(x, y, z) {
    const cx = Math.floor(x / C);
    const cy = Math.floor(y / C);
    const cz = Math.floor(z / C);
    const xs = [cx];
    const ys = [cy];
    const zs = [cz];
    if (x % C === 0) xs.push(cx - 1);
    if (x % C === C - 1) xs.push(cx + 1);
    if (y % C === 0) ys.push(cy - 1);
    if (y % C === C - 1) ys.push(cy + 1);
    if (z % C === 0) zs.push(cz - 1);
    if (z % C === C - 1) zs.push(cz + 1);
    for (const ix of xs) for (const iy of ys) for (const iz of zs) {
      if (ix >= 0 && iy >= 0 && iz >= 0 && ix < W / C && iy < H / C && iz < D / C) dirty.add(chunkKey(ix, iy, iz));
    }
  }

  /** Put a block into the live world, rebuilding what its change touches. */
  function set(x, y, z, id) {
    if (!inside(x, y, z)) return false;
    cells[index(x, y, z)] = id;
    markDirty(x, y, z);
    return true;
  }

  /** How far a column lies from an island's centre: below 1 is inside the ragged shoreline. */
  function shore(x, z, island, phase) {
    const nx = (x - island.cx) / island.rx;
    const nz = (z - island.cz) / island.rz;
    const angle = Math.atan2(nz, nx);
    const wobble = (noise(x * 0.085 + phase, z * 0.085 - phase) - 0.5) * 0.26;
    return Math.hypot(nx, nz) + wobble + Math.sin(angle * 5 + phase) * 0.035;
  }

  /** The topmost solid cell of a column, scanning down from `from`. */
  function surfaceAt(x, z, from = QUARRY.surface + 6) {
    for (let y = Math.min(from, H - 1); y >= 0; y -= 1) if (solid(x, y, z)) return y;
    return -1;
  }

  /** The lowest solid cell of the sky column (the walkable underside of the Hollow Sky). */
  function undersideAt(x, z) {
    for (let y = SKY.floor - 4; y < H; y += 1) if (solid(x, y, z)) return y;
    return -1;
  }

  function generate(nextSeed = state.seed) {
    state.seed = nextSeed;
    random = createRandom(nextSeed);
    noise = createNoise(random);
    cells.fill(AIR);
    state.shards.length = 0;
    state.mirror = 0;
    dirty.clear();

    // The lower quarry: a ragged slab with a violet seam at its roots.
    for (let x = 0; x < W; x += 1) {
      for (let z = 0; z < D; z += 1) {
        const d = shore(x, z, QUARRY, 1.7);
        if (d > 1) continue;
        const top = Math.max(21, Math.min(28, QUARRY.surface + Math.round((noise(x * 0.16, z * 0.16) - 0.5) * 6)));
        for (let y = QUARRY.bottom + 3; y <= top; y += 1) {
          let id = SHALE;
          if (y === top) id = LOAM;
          else if (y >= top - 3) id = PEAT;
          else if (noise(x * 0.29 + 5, y * 0.23 + z * 0.17) > 0.68) id = CHALK;
          put(x, y, z, id);
        }
        put(x, QUARRY.bottom, ANCHOR);
        put(x, QUARRY.bottom + 1, d < 0.9 ? MIRROR : ANCHOR);
        put(x, QUARRY.bottom + 2, d < 0.9 ? MIRROR : SHALE);
      }
    }

    // An Emberflow crater on the quarry's east flank: a pit of molten hazard, the run's sharp end.
    state.ember = { x: QUARRY.cx + 10, z: QUARRY.cz - 8 };
    carveEmber(state.ember.x, state.ember.z, 3.6);

    // Pale chalk spires: landmarks without any use, there to make the horizon read as a place.
    for (let i = 0; i < 9; i += 1) {
      const angle = random() * Math.PI * 2;
      const reach = 0.25 + random() * 0.6;
      const x = Math.round(QUARRY.cx + Math.cos(angle) * QUARRY.rx * reach);
      const z = Math.round(QUARRY.cz + Math.sin(angle) * QUARRY.rz * reach);
      const base = surfaceAt(x, z);
      if (base < 0) continue;
      const height = 2 + Math.floor(random() * 3);
      for (let i2 = 1; i2 <= height; i2 += 1) put(x, base + i2, z, CHALK);
    }

    // Three Sunshards sitting in the quarry's turf, in plain view but scattered wide.
    const lowerAngles = [0.55, 2.35, 4.35];
    for (const angle of lowerAngles) {
      const x = Math.round(QUARRY.cx + Math.cos(angle) * QUARRY.rx * 0.62);
      const z = Math.round(QUARRY.cz + Math.sin(angle) * QUARRY.rz * 0.62);
      const y = surfaceAt(x, z);
      if (y < 0) continue;
      put(x, y, z, SUNSHARD);
      state.shards.push([x, y, z]);
    }

    // The Hollow Sky: an upside-down island whose flat underside is a second floor.
    for (let x = 0; x < W; x += 1) {
      for (let z = 0; z < D; z += 1) {
        const d = shore(x, z, SKY, 4.1);
        if (d > 1) continue;
        const step = noise(x * 0.11 + 31, z * 0.11 - 12) > 0.66 ? 1 : 0;
        const floor = SKY.floor + step;
        let top = SKY.top + Math.round((noise(x * 0.13 - 20, z * 0.13 + 8) - 0.5) * 6);
        if (d > 0.82) top -= Math.round((d - 0.82) * 55);
        top = Math.max(floor + 1, top);
        for (let y = floor; y <= top; y += 1) {
          let id = y === floor ? SKYLOAM : CLOUDSTONE;
          if (y > floor + 1 && noise(x * 0.27 - 3, y * 0.21 + z * 0.19) > 0.72) id = CHALK;
          put(x, y, z, id);
        }
      }
    }

    // Four Sunshards fixed to the sky island's ceiling: mine them from below while inverted.
    const skyAngles = [0.25, 1.85, 3.4, 5.15];
    for (const angle of skyAngles) {
      const x = Math.round(SKY.cx + Math.cos(angle) * SKY.rx * 0.58);
      const z = Math.round(SKY.cz + Math.sin(angle) * SKY.rz * 0.58);
      const y = undersideAt(x, z);
      if (y < 0) continue;
      put(x, y, z, SUNSHARD);
      state.shards.push([x, y, z]);
    }

    // Three Mirrorstrata in the ceiling: breaking one turns gravity back down.
    const returnAngles = [1.1, 2.65, 4.3];
    for (const angle of returnAngles) {
      const x = Math.round(SKY.cx + Math.cos(angle) * SKY.rx * 0.35);
      const z = Math.round(SKY.cz + Math.sin(angle) * SKY.rz * 0.35);
      const y = undersideAt(x, z);
      if (y >= 0) put(x, y, z, MIRROR);
    }

    // Inverted stalactites: cloudstone teeth hanging from the rim into the shaft between the islands.
    for (let i = 0; i < 7; i += 1) {
      const angle = (i / 7) * Math.PI * 2 + 0.4;
      const x = Math.round(SKY.cx + Math.cos(angle) * SKY.rx * 0.82);
      const z = Math.round(SKY.cz + Math.sin(angle) * SKY.rz * 0.82);
      const y = undersideAt(x, z);
      if (y < 0) continue;
      const length = 2 + Math.floor(random() * 3);
      for (let i2 = 1; i2 <= length; i2 += 1) put(x, y - i2, z, i2 === length ? CHALK : CLOUDSTONE);
    }

    // Loose rocks drifting in the gap, so the space between the islands has depth.
    for (let i = 0; i < 10; i += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 0.95 + random() * 0.35;
      const x = Math.round(QUARRY.cx + Math.cos(angle) * QUARRY.rx * radius);
      const z = Math.round(QUARRY.cz + Math.sin(angle) * QUARRY.rz * radius);
      const y = 28 + Math.floor(random() * 12);
      const w = 1 + Math.floor(random() * 2);
      for (let dx = -w; dx <= w; dx += 1) {
        for (let dz = -w; dz <= w; dz += 1) {
          if (Math.hypot(dx, dz) > w + 0.2) continue;
          if (random() < 0.25) continue;
          put(x + dx, y, z + dz, random() > 0.3 ? CLOUDSTONE : CHALK);
          if (random() < 0.5) put(x + dx, y + 1, z + dz, CLOUDSTONE);
        }
      }
    }

    for (let cy = 0; cy < H / C; cy += 1) {
      for (let cz = 0; cz < D / C; cz += 1) {
        for (let cx = 0; cx < W / C; cx += 1) dirty.add(chunkKey(cx, cy, cz));
      }
    }
  }

  /** Carve a round crater and fill its floor with Emberflow. */
  function carveEmber(ex, ez, radius) {
    for (let x = Math.floor(ex - radius - 1); x <= ex + radius + 1; x += 1) {
      for (let z = Math.floor(ez - radius - 1); z <= ez + radius + 1; z += 1) {
        if (Math.hypot(x - ex, z - ez) > radius) continue;
        const top = surfaceAt(x, z);
        if (top < 0) continue;
        for (let y = 18; y <= top; y += 1) put(x, y, z, AIR);
        put(x, 16, z, EMBER);
        put(x, 17, z, EMBER);
        if (Math.hypot(x - ex, z - ez) > radius - 1) put(x, 18, z, SHALE);
      }
    }
  }

  /**
   * The first solid block a ray meets, as {x, y, z, normal: [nx, ny, nz], block}. Emberflow is
   * passed through; out-of-bounds cells are passed through. Null when nothing is within `maxDistance`.
   */
  function raycast(origin, direction, maxDistance) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);
    const invX = stepX === 0 ? Infinity : Math.abs(1 / direction.x);
    const invY = stepY === 0 ? Infinity : Math.abs(1 / direction.y);
    const invZ = stepZ === 0 ? Infinity : Math.abs(1 / direction.z);
    let tMaxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * invX;
    let tMaxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * invY;
    let tMaxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * invZ;
    const normal = [0, 0, 0];
    let distance = 0;

    for (let guard = 0; guard < 256 && distance <= maxDistance; guard += 1) {
      const id = get(x, y, z);
      if (id !== AIR && !BLOCKS[id].hazard && BLOCKS[id].render) {
        return { x, y, z, normal: normal.slice(), block: id, distance };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        distance = tMaxX;
        tMaxX += invX;
        normal[0] = -stepX;
        normal[1] = 0;
        normal[2] = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        distance = tMaxY;
        tMaxY += invY;
        normal[0] = 0;
        normal[1] = -stepY;
        normal[2] = 0;
      } else {
        z += stepZ;
        distance = tMaxZ;
        tMaxZ += invZ;
        normal[0] = 0;
        normal[1] = 0;
        normal[2] = -stepZ;
      }
    }
    return null;
  }

  /** Every hazard block overlapping an axis-aligned box. */
  function hazardInBox(minX, minY, minZ, maxX, maxY, maxZ) {
    for (let x = Math.floor(minX); x <= Math.floor(maxX); x += 1) {
      for (let y = Math.floor(minY); y <= Math.floor(maxY); y += 1) {
        for (let z = Math.floor(minZ); z <= Math.floor(maxZ); z += 1) if (hazard(x, y, z)) return true;
      }
    }
    return false;
  }

  /** Take and clear the chunks a block change marked for rebuild. */
  function takeDirty() {
    const out = [...dirty];
    dirty.clear();
    return out;
  }

  generate(seed);

  return {
    state, cells, width: W, height: H, depth: D,
    get, set, solid, hazard, breakable, inBounds, surfaceAt, undersideAt,
    raycast, hazardInBox, takeDirty, generate, shore,
  };
}
