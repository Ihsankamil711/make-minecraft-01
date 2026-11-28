// Voxel meshing: each 16-cube chunk becomes one merged geometry holding only the faces a player can
// actually see. Every face takes its block's top, side or bottom colour, is darkened by which way it
// points and brightened or dimmed per block, so an unlit palette still reads as solid ground.
// Emberflow is meshed like a liquid: only the faces it shows to open air survive.
import * as THREE from '../vendor/three.module.min.js';
import { AIR, BLOCKS, EMBER, WORLD } from './config.js';

const CHUNK = WORLD.chunk;

/**
 * The six cube faces. `normal` is the neighbour offset, `quad` the four corners counter-clockwise as
 * seen from outside, `light` how much of the sky that direction keeps, and `swatch` which of a
 * block's three colours the face uses (0 top, 1 side, 2 bottom).
 */
const CUBE_FACES = [
  { normal: [1, 0, 0], light: 0.88, swatch: 1, quad: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]] },
  { normal: [-1, 0, 0], light: 0.76, swatch: 1, quad: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 1, 1]] },
  { normal: [0, 1, 0], light: 1.0, swatch: 0, quad: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { normal: [0, -1, 0], light: 0.68, swatch: 2, quad: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { normal: [0, 0, 1], light: 0.94, swatch: 1, quad: [[1, 0, 1], [0, 0, 1], [0, 1, 1], [1, 1, 1]] },
  { normal: [0, 0, -1], light: 0.7, swatch: 1, quad: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] },
];

/**
 * A stable brightness wobble per block and face, in 0.93..1.07. It is what stops a flat field of one
 * block from looking like a single painted panel, at no cost in geometry.
 */
function grain(x, y, z, faceIndex) {
  let hash = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ (faceIndex * 97);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return 0.93 + (((hash ^ (hash >>> 16)) >>> 0) / 4294967296) * 0.14;
}

/**
 * The geometry for the chunk at chunk-coordinates (cx, cy, cz), or null when that chunk has nothing
 * visible in it. Two triangles per exposed face, both tinted with the same computed colour.
 */
export function buildChunkGeometry(world, cx, cy, cz) {
  const positions = [];
  const tints = [];
  const scratch = new THREE.Color();
  const startX = cx * CHUNK;
  const startY = cy * CHUNK;
  const startZ = cz * CHUNK;
  const endX = Math.min(startX + CHUNK, world.width);
  const endY = Math.min(startY + CHUNK, world.height);
  const endZ = Math.min(startZ + CHUNK, world.depth);

  for (let y = startY; y < endY; y += 1) {
    for (let z = startZ; z < endZ; z += 1) {
      for (let x = startX; x < endX; x += 1) {
        const id = world.get(x, y, z);
        const block = BLOCKS[id];
        if (block.render === false) continue;
        const liquid = id === EMBER;

        for (let faceIndex = 0; faceIndex < CUBE_FACES.length; faceIndex += 1) {
          const face = CUBE_FACES[faceIndex];
          const neighbour = world.get(x + face.normal[0], y + face.normal[1], z + face.normal[2]);
          const neighbourBlock = BLOCKS[neighbour];
          const sealed = liquid
            ? neighbourBlock.render === true
            : neighbourBlock.solid === true || neighbour === EMBER;
          if (sealed) continue;

          const light = block.glow ? 0.97 + face.light * 0.05 : face.light;
          scratch.setHex(block.colors[face.swatch]);
          scratch.multiplyScalar(light * grain(x, y, z, faceIndex));
          const r = scratch.r;
          const g = scratch.g;
          const b = scratch.b;

          const [a, c2, c3, d] = face.quad;
          // Two triangles, wound the same way around the quad's four corners.
          for (const corner of [a, c2, c3, a, c3, d]) {
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            tints.push(r, g, b);
          }
        }
      }
    }
  }

  if (positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
  geometry.computeBoundingSphere();
  return geometry;
}
