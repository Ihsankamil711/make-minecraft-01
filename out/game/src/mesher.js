// Voxel meshing: one merged buffer per 16-cube chunk, holding only the faces that can be seen.
// Each face is tinted by its block's top/side/bottom colour, darkened by its direction and jittered
// per block, so the flat, unlit palette still reads as solid ground. Emberflow is treated as an
// opaque liquid: only its faces against open air are meshed.
import * as THREE from '../vendor/three.module.min.js';
import { AIR, BLOCKS, EMBER, WORLD } from './config.js';

const C = WORLD.chunk;

/** One cube face: its neighbour offset, its four corners and how much light its direction keeps. */
const FACES = [
  { dir: [1, 0, 0], shade: 0.88, tint: 1, corners: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]] },
  { dir: [-1, 0, 0], shade: 0.76, tint: 1, corners: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 1, 1]] },
  { dir: [0, 1, 0], shade: 1.0, tint: 0, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { dir: [0, -1, 0], shade: 0.68, tint: 2, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { dir: [0, 0, 1], shade: 0.94, tint: 1, corners: [[1, 0, 1], [0, 0, 1], [0, 1, 1], [1, 1, 1]] },
  { dir: [0, 0, -1], shade: 0.7, tint: 1, corners: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] },
];

/** A stable 0..1 value per (block, face): the small brightness differences that break up flat runs. */
function jitter(x, y, z, face) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ (face * 97);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return 0.93 + (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 0.14;
}

/**
 * The geometry for one chunk of `world`, or null when the chunk holds no visible face. The chunk
 * key is `${cx},${cy},${cz}` with each coordinate a chunk index.
 */
export function buildChunkGeometry(world, cx, cy, cz) {
  const positions = [];
  const colors = [];
  const color = new THREE.Color();
  const x0 = cx * C;
  const y0 = cy * C;
  const z0 = cz * C;

  for (let y = y0; y < y0 + C && y < world.height; y += 1) {
    for (let z = z0; z < z0 + C && z < world.depth; z += 1) {
      for (let x = x0; x < x0 + C && x < world.width; x += 1) {
        const id = world.get(x, y, z);
        const block = BLOCKS[id];
        if (block.render === false) continue;
        const ember = id === EMBER;

        for (let f = 0; f < FACES.length; f += 1) {
          const face = FACES[f];
          const other = world.get(x + face.dir[0], y + face.dir[1], z + face.dir[2]);
          const otherBlock = BLOCKS[other];
          const hidden = ember
            ? otherBlock.render
            : otherBlock.solid || other === EMBER;
          if (hidden) continue;

          const shade = block.glow ? 0.97 + face.shade * 0.05 : face.shade;
          color.setHex(block.colors[face.tint]);
          color.multiplyScalar(shade * jitter(x, y, z, f));
          const r = color.r;
          const g = color.g;
          const b = color.b;

          const corners = face.corners;
          positions.push(
            x + corners[0][0], y + corners[0][1], z + corners[0][2],
            x + corners[1][0], y + corners[1][1], z + corners[1][2],
            x + corners[2][0], y + corners[2][1], z + corners[2][2],
            x + corners[0][0], y + corners[0][1], z + corners[0][2],
            x + corners[2][0], y + corners[2][1], z + corners[2][2],
            x + corners[3][0], y + corners[3][1], z + corners[3][2],
          );
          for (let v = 0; v < 6; v += 1) colors.push(r, g, b);
        }
      }
    }
  }

  if (positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}
