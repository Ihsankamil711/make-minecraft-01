// The block grid and the quarry that fills it. One seed builds both islands: a ragged lower quarry
// with a violet Mirrorstrata seam at its roots, an Emberflow crater on its east flank and three
// Sunshards in its turf; and the Hollow Sky overhead, an inverted island whose flat underside is the
// second floor, holding four more Sunshards and three return mirrors. The module also owns the aim
// ray and the dirty-chunk bookkeeping, so the renderer only rebuilds the chunks an edit touched.
//
// Generation is a fixed recipe: the shore noise, the banding, the scattered spires, shards, mirrors
// and drifting rocks all draw from one seeded stream in a fixed order, so a seed is a place.
import {
  AIR, ANCHOR, BLOCKS, CHALK, CLOUDSTONE, CRYSTAL, DEADWOOD, EMBER, LOAM, MIRROR, PEAT, QUARRY,
  SHALE, SKY, SKYLOAM, SUNSHARD, WORLD,
} from './config.js';
import { createNoise, createRandom, createSaltRandom } from './random.js';

const chunkKey = (cx, cy, cz) => `${cx},${cy},${cz}`;

/** The Sunshard angles on each island; generation and the staging scenes both rely on them being fixed. */
const LOWER_SHARD_ANGLES = [0.55, 2.35, 4.35];
const SKY_SHARD_ANGLES = [0.25, 1.85, 3.4, 5.15];
const RETURN_MIRROR_ANGLES = [1.1, 2.65, 4.3];

/** Where the Emberflow crater sits, relative to the quarry's centre. */
const EMBER_OFFSET = { dx: 10, dz: -8 };
const EMBER_RADIUS = 3.6;

/** The Sunshard shrine sits west of the crater, clear of the three buried lower shards. */
const SHRINE = { angle: 1.55, radius: 0.52 };

export function createWorld(seed) {
  const W = WORLD.width;
  const H = WORLD.height;
  const D = WORLD.depth;
  const C = WORLD.chunk;
  const CHUNKS_X = W / C;
  const CHUNKS_Y = H / C;
  const CHUNKS_Z = D / C;

  const cells = new Uint8Array(W * H * D);
  const dirtyChunks = new Set();
  const state = { seed, shards: [], crystals: [], shrine: null, ember: { x: 0, z: 0 }, mirror: 0 };

  let random = createRandom(seed);
  let noise = createNoise(random);
  // Decoration draws from its own stream, so a shrine never shifts the buried Sunshards.
  let decor = createSaltRandom(seed, 0x51a7);

  const cellIndex = (x, y, z) => (y * D + z) * W + x;
  const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z < D;
  const get = (x, y, z) => (inside(x, y, z) ? cells[cellIndex(x, y, z)] : AIR);
  const solid = (x, y, z) => BLOCKS[get(x, y, z)].solid;
  const hazard = (x, y, z) => BLOCKS[get(x, y, z)].hazard === true;
  const breakable = (x, y, z) => BLOCKS[get(x, y, z)].breakable === true;

  /** Write a cell during generation, without notifying the mesher. */
  function put(x, y, z, id) {
    if (inside(x, y, z)) cells[cellIndex(x, y, z)] = id;
  }

  /** Place decoration, but never on top of a Sunshard, return mirror, anchor or the Emberflow. */
  function putDecor(x, y, z, id) {
    if (!inside(x, y, z)) return false;
    const current = cells[cellIndex(x, y, z)];
    if (current === SUNSHARD || current === MIRROR || current === ANCHOR || current === EMBER) return false;
    cells[cellIndex(x, y, z)] = id;
    return true;
  }

  /** Mark a cell's chunk for rebuild, plus any chunk across a face on a chunk border. */
  function touchChunks(x, y, z) {
    const baseX = Math.floor(x / C);
    const baseY = Math.floor(y / C);
    const baseZ = Math.floor(z / C);
    const xs = x % C === 0 ? [baseX, baseX - 1] : x % C === C - 1 ? [baseX, baseX + 1] : [baseX];
    const ys = y % C === 0 ? [baseY, baseY - 1] : y % C === C - 1 ? [baseY, baseY + 1] : [baseY];
    const zs = z % C === 0 ? [baseZ, baseZ - 1] : z % C === C - 1 ? [baseZ, baseZ + 1] : [baseZ];
    for (const cx of xs) {
      for (const cy of ys) {
        for (const cz of zs) {
          const known = cx >= 0 && cy >= 0 && cz >= 0 && cx < CHUNKS_X && cy < CHUNKS_Y && cz < CHUNKS_Z;
          if (known) dirtyChunks.add(chunkKey(cx, cy, cz));
        }
      }
    }
  }

  /** Change a live block: the mesher is told, the call reports whether the cell existed. */
  function set(x, y, z, id) {
    if (!inside(x, y, z)) return false;
    cells[cellIndex(x, y, z)] = id;
    touchChunks(x, y, z);
    return true;
  }

  /**
   * How far a column sits from an island's centre. Below 1 the column is inside the shoreline; the
   * wobble and the five-lobed sine are what keep the coast from reading as a circle.
   */
  function shore(x, z, island, phase) {
    const nx = (x - island.cx) / island.rx;
    const nz = (z - island.cz) / island.rz;
    const angle = Math.atan2(nz, nx);
    const wobble = (noise(x * 0.085 + phase, z * 0.085 - phase) - 0.5) * 0.26;
    return Math.hypot(nx, nz) + wobble + Math.sin(angle * 5 + phase) * 0.035;
  }

  /** The highest solid cell of a column, scanning down from `from`; -1 when the column is empty. */
  function surfaceAt(x, z, from = QUARRY.surface + 6) {
    for (let y = Math.min(from, H - 1); y >= 0; y -= 1) {
      if (solid(x, y, z)) return y;
    }
    return -1;
  }

  /** The lowest solid cell overhead: the Hollow Sky's walkable underside. */
  function undersideAt(x, z) {
    for (let y = SKY.floor - 4; y < H; y += 1) {
      if (solid(x, y, z)) return y;
    }
    return -1;
  }

  /** The lower quarry: a ragged slab, banded by depth, with the mirror seam at its roots. */
  function buildQuarry() {
    for (let x = 0; x < W; x += 1) {
      for (let z = 0; z < D; z += 1) {
        const distance = shore(x, z, QUARRY, 1.7);
        if (distance > 1) continue;
        const roughness = (noise(x * 0.16, z * 0.16) - 0.5) * 6;
        const top = Math.max(21, Math.min(28, QUARRY.surface + Math.round(roughness)));
        for (let y = QUARRY.bottom + 3; y <= top; y += 1) {
          let id = SHALE;
          if (y === top) id = LOAM;
          else if (y >= top - 3) id = PEAT;
          else if (noise(x * 0.29 + 5, y * 0.23 + z * 0.17) > 0.68) id = CHALK;
          put(x, y, z, id);
        }
        // The roots: anchorstone below, then two graded courses of violet where the island is widest.
        put(x, QUARRY.bottom, z, ANCHOR);
        put(x, QUARRY.bottom + 1, z, distance < 0.9 ? MIRROR : ANCHOR);
        put(x, QUARRY.bottom + 2, z, distance < 0.9 ? MIRROR : SHALE);
      }
    }
  }

  /** The Hollow Sky: an inverted island, its underside flat enough to walk on. */
  function buildSky() {
    for (let x = 0; x < W; x += 1) {
      for (let z = 0; z < D; z += 1) {
        const distance = shore(x, z, SKY, 4.1);
        if (distance > 1) continue;
        const ledge = noise(x * 0.11 + 31, z * 0.11 - 12) > 0.66 ? 1 : 0;
        const floor = SKY.floor + ledge;
        let top = SKY.top + Math.round((noise(x * 0.13 - 20, z * 0.13 + 8) - 0.5) * 6);
        if (distance > 0.82) top -= Math.round((distance - 0.82) * 55);
        top = Math.max(floor + 1, top);
        for (let y = floor; y <= top; y += 1) {
          let id = y === floor ? SKYLOAM : CLOUDSTONE;
          if (y > floor + 1 && noise(x * 0.27 - 3, y * 0.21 + z * 0.19) > 0.72) id = CHALK;
          put(x, y, z, id);
        }
      }
    }
  }

  /** Pale chalk spires: useless landmarks that make the horizon read as a place. */
  function raiseSpires(count) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const reach = 0.25 + random() * 0.6;
      const x = Math.round(QUARRY.cx + Math.cos(angle) * QUARRY.rx * reach);
      const z = Math.round(QUARRY.cz + Math.sin(angle) * QUARRY.rz * reach);
      const base = surfaceAt(x, z);
      if (base < 0) continue;
      const height = 2 + Math.floor(random() * 3);
      for (let step = 1; step <= height; step += 1) put(x, base + step, z, CHALK);
    }
  }

  /** Bury a row of Sunshards at the given angles and radii, on top of or under an island. */
  function buryShards(angles, island, radius, fromUnderside) {
    for (const angle of angles) {
      const x = Math.round(island.cx + Math.cos(angle) * island.rx * radius);
      const z = Math.round(island.cz + Math.sin(angle) * island.rz * radius);
      const y = fromUnderside ? undersideAt(x, z) : surfaceAt(x, z);
      if (y < 0) continue;
      put(x, y, z, SUNSHARD);
      state.shards.push([x, y, z]);
    }
  }

  /** Cloudstone teeth hanging off the sky island's rim, ending in a chalk point. */
  function hangStalactites(count) {
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + 0.4;
      const x = Math.round(SKY.cx + Math.cos(angle) * SKY.rx * 0.82);
      const z = Math.round(SKY.cz + Math.sin(angle) * SKY.rz * 0.82);
      const y = undersideAt(x, z);
      if (y < 0) continue;
      const length = 2 + Math.floor(random() * 3);
      for (let step = 1; step <= length; step += 1) {
        put(x, y - step, z, step === length ? CHALK : CLOUDSTONE);
      }
    }
  }

  /** Loose rocks drifting in the gap between the islands, so the shaft has depth. */
  function driftRocks(count) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 0.95 + random() * 0.35;
      const cx = Math.round(QUARRY.cx + Math.cos(angle) * QUARRY.rx * radius);
      const cz = Math.round(QUARRY.cz + Math.sin(angle) * QUARRY.rz * radius);
      const cy = 28 + Math.floor(random() * 12);
      const spread = 1 + Math.floor(random() * 2);
      for (let dx = -spread; dx <= spread; dx += 1) {
        for (let dz = -spread; dz <= spread; dz += 1) {
          if (Math.hypot(dx, dz) > spread + 0.2) continue;
          if (random() < 0.25) continue;
          put(cx + dx, cy, cz + dz, random() > 0.3 ? CLOUDSTONE : CHALK);
          if (random() < 0.5) put(cx + dx, cy + 1, cz + dz, CLOUDSTONE);
        }
      }
    }
  }

  /** A round pit of Emberflow: the run's sharp end, on the quarry's east flank. */
  function carveEmber(ex, ez, radius) {
    const fromX = Math.floor(ex - radius - 1);
    const toX = ex + radius + 1;
    const fromZ = Math.floor(ez - radius - 1);
    const toZ = ez + radius + 1;
    for (let x = fromX; x <= toX; x += 1) {
      for (let z = fromZ; z <= toZ; z += 1) {
        const distance = Math.hypot(x - ex, z - ez);
        if (distance > radius) continue;
        const top = surfaceAt(x, z);
        if (top < 0) continue;
        // Hollow the column down to the lava, then leave a rim of shale for the eye to read.
        for (let y = 18; y <= top; y += 1) put(x, y, z, AIR);
        put(x, 16, z, EMBER);
        put(x, 17, z, EMBER);
        if (distance > radius - 1) put(x, 18, z, SHALE);
      }
    }
  }

  /**
   * A small chalk arch on a levelled courtyard, with a two-cell glowcrystal at its heart. The shrine
   * is the quarry's landmark: something to walk toward, and a light that reads across the bowl.
   */
  function buildShrine() {
    const x = Math.round(QUARRY.cx + Math.cos(SHRINE.angle) * QUARRY.rx * SHRINE.radius);
    const z = Math.round(QUARRY.cz + Math.sin(SHRINE.angle) * QUARRY.rz * SHRINE.radius);
    let flat = -1;
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        flat = Math.max(flat, surfaceAt(x + dx, z + dz));
      }
    }
    if (flat < 0) return;
    const ground = flat + 1;

    // Level a small five-by-five courtyard, filling dips and clearing the air above it.
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        const top = surfaceAt(x + dx, z + dz);
        for (let y = Math.max(0, top); y < flat; y += 1) putDecor(x + dx, y, z + dz, SHALE);
        putDecor(x + dx, flat, z + dz, CHALK);
        for (let y = ground; y <= ground + 5; y += 1) {
          if (get(x + dx, y, z + dz) !== SUNSHARD) putDecor(x + dx, y, z + dz, AIR);
        }
      }
    }

    // Two pale pillars, a dark lintel, and a capstone: a door with nothing behind it but sky.
    for (let y = ground; y <= ground + 2; y += 1) {
      putDecor(x - 2, y, z, CHALK);
      putDecor(x + 2, y, z, CHALK);
    }
    for (let dx = -2; dx <= 2; dx += 1) putDecor(x + dx, ground + 3, z, SHALE);
    putDecor(x, ground + 4, z, CHALK);

    // Pedestal and crystal.
    putDecor(x, ground, z, SHALE);
    putDecor(x, ground + 1, z, CRYSTAL);
    putDecor(x, ground + 2, z, CRYSTAL);
    state.shrine = { x, y: ground + 1, z };
    state.crystals.push([x, ground + 1, z], [x, ground + 2, z]);
  }

  /** Loose glowcrystal clusters on the quarry floor, each a short spire with a spur or two. */
  function scatterCrystals(count) {
    for (let i = 0; i < count; i += 1) {
      const angle = decor() * Math.PI * 2;
      const reach = 0.24 + decor() * 0.54;
      const x = Math.round(QUARRY.cx + Math.cos(angle) * QUARRY.rx * reach);
      const z = Math.round(QUARRY.cz + Math.sin(angle) * QUARRY.rz * reach);
      if (state.shrine && Math.hypot(x - state.shrine.x, z - state.shrine.z) < 5) continue;
      const base = surfaceAt(x, z);
      if (base < 0 || base > 26) continue;
      const tall = 1 + Math.floor(decor() * 3);
      let lifted = 0;
      for (let step = 1; step <= tall; step += 1) {
        if (!putDecor(x, base + step, z, CRYSTAL)) break;
        lifted = step;
      }
      if (lifted === 0) continue;
      state.crystals.push([x, base + lifted, z]);
      const arm = decor() < 0.5 ? -1 : 1;
      if (decor() < 0.75) putDecor(x + arm, base + 1, z, CRYSTAL);
      if (decor() < 0.45) putDecor(x, base + 1, z + arm, CRYSTAL);
    }
  }

  /** Small shale and chalk boulders, so the quarry floor is broken ground, not a lawn. */
  function scatterRocks(count) {
    for (let i = 0; i < count; i += 1) {
      const angle = decor() * Math.PI * 2;
      const reach = 0.16 + decor() * 0.72;
      const x = Math.round(QUARRY.cx + Math.cos(angle) * QUARRY.rx * reach);
      const z = Math.round(QUARRY.cz + Math.sin(angle) * QUARRY.rz * reach);
      if (state.shrine && Math.hypot(x - state.shrine.x, z - state.shrine.z) < 4) continue;
      const base = surfaceAt(x, z);
      if (base < 0) continue;
      const spread = decor() < 0.35 ? 1 : 0;
      for (let dx = -spread; dx <= spread; dx += 1) {
        for (let dz = -spread; dz <= spread; dz += 1) {
          if (Math.hypot(dx, dz) > spread + 0.2) continue;
          if (decor() < 0.2) continue;
          const id = decor() < 0.65 ? SHALE : CHALK;
          putDecor(x + dx, base + 1, z + dz, id);
          if (spread === 0 && decor() < 0.4) putDecor(x + dx, base + 2, z + dz, id);
        }
      }
    }
  }

  /** Bare, branching deadwood: enough silhouette to make the quarry read as a place, not a bowl. */
  function plantDeadTrees(count) {
    for (let i = 0; i < count; i += 1) {
      const angle = decor() * Math.PI * 2;
      const reach = 0.2 + decor() * 0.55;
      const x = Math.round(QUARRY.cx + Math.cos(angle) * QUARRY.rx * reach);
      const z = Math.round(QUARRY.cz + Math.sin(angle) * QUARRY.rz * reach);
      if (state.shrine && Math.hypot(x - state.shrine.x, z - state.shrine.z) < 5) continue;
      const base = surfaceAt(x, z);
      if (base < 0 || base > 26) continue;
      const height = 3 + Math.floor(decor() * 3);
      let grown = 0;
      for (let step = 1; step <= height; step += 1) {
        if (!putDecor(x, base + step, z, DEADWOOD)) break;
        grown = step;
      }
      if (grown < 2) continue;
      const arms = 2 + Math.floor(decor() * 2);
      const cardinals = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (let arm = 0; arm < arms; arm += 1) {
        const [dx, dz] = cardinals[Math.floor(decor() * 4)];
        const length = 1 + Math.floor(decor() * 2);
        for (let step = 1; step <= length; step += 1) {
          putDecor(x + dx * step, base + grown - 1 + (step - 1), z + dz * step, DEADWOOD);
        }
      }
    }
  }

  /** Crystal teeth hanging from the Hollow Sky's underside, catching the starlight. */
  function scatterSkyCrystals(count) {
    for (let i = 0; i < count; i += 1) {
      const angle = decor() * Math.PI * 2;
      const reach = 0.3 + decor() * 0.48;
      const x = Math.round(SKY.cx + Math.cos(angle) * SKY.rx * reach);
      const z = Math.round(SKY.cz + Math.sin(angle) * SKY.rz * reach);
      const floor = undersideAt(x, z);
      if (floor < 0) continue;
      const length = 1 + Math.floor(decor() * 3);
      let grown = 0;
      for (let step = 1; step <= length; step += 1) {
        if (!putDecor(x, floor - step, z, CRYSTAL)) break;
        grown = step;
      }
      if (grown > 0) state.crystals.push([x, floor - grown, z]);
    }
  }

  /** Empty the grid and build a fresh world from `nextSeed`. */
  function generate(nextSeed = state.seed) {
    state.seed = nextSeed;
    random = createRandom(nextSeed);
    noise = createNoise(random);
    cells.fill(AIR);
    state.shards.length = 0;
    state.crystals.length = 0;
    state.shrine = null;
    state.mirror = 0;
    dirtyChunks.clear();
    decor = createSaltRandom(nextSeed, 0x51a7);

    buildQuarry();

    state.ember = { x: QUARRY.cx + EMBER_OFFSET.dx, z: QUARRY.cz + EMBER_OFFSET.dz };
    carveEmber(state.ember.x, state.ember.z, EMBER_RADIUS);

    raiseSpires(9);
    buryShards(LOWER_SHARD_ANGLES, QUARRY, 0.62, false);

    // Landmarks fill the quarry after the shards are buried, so they never move a Sunshard.
    buildShrine();
    scatterCrystals(8);
    scatterRocks(16);
    plantDeadTrees(9);

    buildSky();
    buryShards(SKY_SHARD_ANGLES, SKY, 0.58, true);

    // Return mirrors sit in the ceiling: breaking one up there turns gravity back toward the quarry.
    for (const angle of RETURN_MIRROR_ANGLES) {
      const x = Math.round(SKY.cx + Math.cos(angle) * SKY.rx * 0.35);
      const z = Math.round(SKY.cz + Math.sin(angle) * SKY.rz * 0.35);
      const y = undersideAt(x, z);
      if (y >= 0) put(x, y, z, MIRROR);
    }

    hangStalactites(7);
    driftRocks(10);
    scatterSkyCrystals(4);

    for (let cy = 0; cy < CHUNKS_Y; cy += 1) {
      for (let cz = 0; cz < CHUNKS_Z; cz += 1) {
        for (let cx = 0; cx < CHUNKS_X; cx += 1) dirtyChunks.add(chunkKey(cx, cy, cz));
      }
    }
  }

  /**
   * The first solid, visible block a ray meets, as {x, y, z, normal, block, distance}. This is the
   * classic voxel traversal: step to whichever axis boundary comes first and remember which face was
   * crossed. Emberflow and empty cells are looked through, and so is everything outside the world.
   */
  function raycast(origin, direction, maxDistance) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);
    const deltaX = stepX === 0 ? Infinity : Math.abs(1 / direction.x);
    const deltaY = stepY === 0 ? Infinity : Math.abs(1 / direction.y);
    const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / direction.z);
    let nextX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * deltaX;
    let nextY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * deltaY;
    let nextZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * deltaZ;
    const normal = [0, 0, 0];
    let travelled = 0;

    for (let guard = 0; guard < 256 && travelled <= maxDistance; guard += 1) {
      const id = get(x, y, z);
      // Blocks are visible unless they say otherwise: only air opts out of being drawn and aimed at.
      if (id !== AIR && !BLOCKS[id].hazard && BLOCKS[id].render !== false) {
        return { x, y, z, normal: normal.slice(), block: id, distance: travelled };
      }
      if (nextX < nextY && nextX < nextZ) {
        x += stepX;
        travelled = nextX;
        nextX += deltaX;
        normal[0] = -stepX;
        normal[1] = 0;
        normal[2] = 0;
      } else if (nextY < nextZ) {
        y += stepY;
        travelled = nextY;
        nextY += deltaY;
        normal[0] = 0;
        normal[1] = -stepY;
        normal[2] = 0;
      } else {
        z += stepZ;
        travelled = nextZ;
        nextZ += deltaZ;
        normal[0] = 0;
        normal[1] = 0;
        normal[2] = -stepZ;
      }
    }
    return null;
  }

  /** Whether any part of an axis-aligned box overlaps a hazard block. */
  function hazardInBox(minX, minY, minZ, maxX, maxY, maxZ) {
    for (let x = Math.floor(minX); x <= Math.floor(maxX); x += 1) {
      for (let y = Math.floor(minY); y <= Math.floor(maxY); y += 1) {
        for (let z = Math.floor(minZ); z <= Math.floor(maxZ); z += 1) {
          if (hazard(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  /** Hand the mesher the chunks an edit marked, and forget them. */
  function takeDirty() {
    const keys = [...dirtyChunks];
    dirtyChunks.clear();
    return keys;
  }

  generate(seed);

  return {
    state, cells, width: W, height: H, depth: D,
    get, set, solid, hazard, breakable, inBounds: inside,
    surfaceAt, undersideAt, raycast, hazardInBox, takeDirty, generate, shore,
  };
}
