// Voxel meshing: each 16-cube chunk becomes one merged geometry holding only the faces a player can
// actually see. Every face takes its block's top, side or bottom texture tile and its palette tint,
// is shaded by which way it points and wobbled per block, so an unlit palette still reads as solid
// ground. Emberflow is meshed like a liquid: only the faces it shows to open air survive.
import * as THREE from '../vendor/three.module.min.js';
import { AIR, BLOCKS, EMBER, WORLD } from './config.js';
import { TILE_COLS, TILE_ROWS, tileSlot } from './textures.js';

const CHUNK = WORLD.chunk;

/**
 * The six cube faces. `normal` is the neighbour offset, `quad` the four corners counter-clockwise as
 * seen from outside, `uv` where those corners land in the face tile, `light` how much of the sky
 * that direction keeps, and `swatch` which of a block's three tiles the face uses (0 top, 1 side,
 * 2 bottom). The order matters: the grain hash and the triangle order both follow this list.
 */
const CUBE_FACES = [
  { normal: [1, 0, 0], light: 0.88, swatch: 1, quad: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { normal: [-1, 0, 0], light: 0.76, swatch: 1, quad: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 1, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { normal: [0, 1, 0], light: 1.0, swatch: 0, quad: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]] },
  { normal: [0, -1, 0], light: 0.68, swatch: 2, quad: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { normal: [0, 0, 1], light: 0.94, swatch: 1, quad: [[1, 0, 1], [0, 0, 1], [0, 1, 1], [1, 1, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { normal: [0, 0, -1], light: 0.7, swatch: 1, quad: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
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
 * Does the block next door hide this face? Solid neighbours do; Emberflow shows itself against open
 * air only, so it is drawn as a liquid surface rather than a filled cube.
 */
function hidesFace(neighbourId, liquid) {
  const neighbour = BLOCKS[neighbourId];
  return liquid
    ? neighbour.render === true
    : neighbour.solid === true || neighbourId === EMBER;
}

/**
 * The geometry for the chunk at chunk-coordinates (cx, cy, cz), or null when that chunk has nothing
 * visible in it. Two triangles per exposed face, both tinted with the same computed colour.
 */
export function buildChunkGeometry(world, cx, cy, cz) {
  const positions = [];
  const tints = [];
  const uvs = [];
  const colour = new THREE.Color();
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
          const [nx, ny, nz] = face.normal;
          if (hidesFace(world.get(x + nx, y + ny, z + nz), liquid)) continue;

          // Glowing blocks ignore most of the face shading, so they read as their own light source.
          const light = block.glow ? 0.97 + face.light * 0.05 : face.light;
          colour.setHex(block.colors[face.swatch]);
          colour.multiplyScalar(light * grain(x, y, z, faceIndex));
          const r = colour.r;
          const g = colour.g;
          const b = colour.b;

          // The tile this face samples, in atlas UV space; CanvasTexture's flipY puts row 0 at v=1.
          const { col, row } = tileSlot(id, face.swatch);
          const u0 = col / TILE_COLS;
          const u1 = (col + 1) / TILE_COLS;
          const v0 = 1 - (row + 1) / TILE_ROWS;
          const v1 = 1 - row / TILE_ROWS;

          const [a, c2, c3, d] = face.quad;
          const [ua, va, ub, vb, uc, vc, ud, vd] = face.uv.flat();
          const corners = [a, c2, c3, a, c3, d];
          const faceUvs = [[ua, va], [ub, vb], [uc, vc], [ua, va], [uc, vc], [ud, vd]];
          // Two triangles, wound the same way around the quad's four corners.
          for (let i = 0; i < corners.length; i += 1) {
            const corner = corners[i];
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            tints.push(r, g, b);
            uvs.push(u0 + faceUvs[i][0] * (u1 - u0), v0 + faceUvs[i][1] * (v1 - v0));
          }
        }
      }
    }
  }

  if (positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}
