// Every block texture is drawn here, at load time, on a 2D canvas: no image files and no requests.
// One atlas holds a top, side and bottom tile per block kind, painted from that block's palette with
// noise, speckle, grass blades, stone cracks and violet shimmer. The mesher only needs a tile's
// column and row; the renderer turns the atlas into one nearest-neighbour THREE texture. Crack
// overlays for mining are four more small canvases, drawn darker at each stage.
import * as THREE from '../vendor/three.module.min.js';
import {
  ANCHOR, BLOCKS, CHALK, CLOUDSTONE, CRYSTAL, DEADWOOD, EMBER, LOAM, MIRROR, PEAT, SHALE, SKYLOAM,
  SUNSHARD,
} from './config.js';
import { createRandom } from './random.js';

/** One tile is 16 by 16 texels: enough for blades and cracks, still crisp under nearest filtering. */
const TILE = 16;
export const TILE_COLS = 8;
export const TILE_ROWS = 5;

/** Where a block's top/side/bottom tile sits in the atlas. Swatch is the block's face index. */
export function tileSlot(id, swatch) {
  const index = (id - 1) * 3 + swatch;
  return { col: index % TILE_COLS, row: Math.floor(index / TILE_COLS) };
}

const rgbOf = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const css = (r, g, b) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
const shade = (hex, factor) => {
  const [r, g, b] = rgbOf(hex);
  return css(r * factor, g * factor, b * factor);
};
const blend = (a, b, t) => {
  const [ar, ag, ab] = rgbOf(a);
  const [br, bg, bb] = rgbOf(b);
  return css(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
};

/** Fill one tile with per-pixel brightness noise around a palette colour. */
function noise(ctx, ox, oy, base, rand, spread = 0.2) {
  for (let y = 0; y < TILE; y += 1) {
    for (let x = 0; x < TILE; x += 1) {
      ctx.fillStyle = shade(base, 1 + (rand() - 0.5) * spread);
      ctx.fillRect(ox + x, oy + y, 1, 1);
    }
  }
}

/** A few pale and dark single texels, for grit. */
function flecks(ctx, ox, oy, base, rand, count, spread = 0.55) {
  for (let i = 0; i < count; i += 1) {
    ctx.fillStyle = shade(base, 1 + (rand() - 0.5) * spread);
    ctx.fillRect(ox + Math.floor(rand() * TILE), oy + Math.floor(rand() * TILE), 1, 1);
  }
}

/** Short vertical strokes: grass blades read best as slightly bent lines, not dots. */
function blades(ctx, ox, oy, base, rand, count) {
  for (let i = 0; i < count; i += 1) {
    const x = Math.floor(rand() * TILE);
    const y = 2 + Math.floor(rand() * (TILE - 4));
    const length = 2 + Math.floor(rand() * 3);
    ctx.fillStyle = shade(base, 0.72 + rand() * 0.58);
    for (let step = 0; step < length; step += 1) {
      const bend = step > 1 && rand() < 0.45 ? (rand() < 0.5 ? -1 : 1) : 0;
      ctx.fillRect(ox + ((x + bend + TILE) % TILE), oy + y - step, 1, 1);
    }
  }
}

/** A dark wandering line, the kind a pick leaves in stone. */
function crack(ctx, ox, oy, rand, length, strength = 0.48) {
  let x = Math.floor(rand() * TILE);
  let y = Math.floor(rand() * TILE);
  for (let step = 0; step < length; step += 1) {
    ctx.fillStyle = `rgba(18, 14, 24, ${strength + rand() * 0.22})`;
    ctx.fillRect(ox + ((x + TILE) % TILE), oy + ((y + TILE) % TILE), 1, 1);
    x += rand() < 0.55 ? 1 : rand() < 0.5 ? -1 : 0;
    y += rand() < 0.6 ? 1 : rand() < 0.4 ? -1 : 0;
  }
}

/** Grass-like top: noisy green with a scatter of upright blades. */
function grassTop(ctx, ox, oy, colors, rand) {
  noise(ctx, ox, oy, colors[0], rand, 0.2);
  flecks(ctx, ox, oy, colors[2], rand, 12, 0.35);
  blades(ctx, ox, oy, shadeHex(colors[0], 1.12), rand, 14);
}

function shadeHex(hex, factor) {
  const [r, g, b] = rgbOf(hex);
  return (Math.min(255, Math.round(r * factor)) << 16)
    | (Math.min(255, Math.round(g * factor)) << 8)
    | Math.min(255, Math.round(b * factor));
}

/** Grass side: a dirt face with a ragged green fringe falling from its top edge. */
function grassSide(ctx, ox, oy, colors, rand, fringeBase) {
  noise(ctx, ox, oy, colors[1], rand, 0.22);
  flecks(ctx, ox, oy, colors[2], rand, 16, 0.4);
  for (let x = 0; x < TILE; x += 1) {
    const depth = 3 + Math.floor(rand() * 3);
    for (let y = 0; y < depth; y += 1) {
      const strand = rand() < 0.18 ? 1 : 0;
      ctx.fillStyle = shade(fringeBase, 0.88 + rand() * 0.3);
      ctx.fillRect(ox + x, oy + y - strand, 1, 1);
    }
    if (rand() < 0.3) {
      ctx.fillStyle = shade(fringeBase, 1.1);
      ctx.fillRect(ox + x, oy + 4 + Math.floor(rand() * 2), 1, 1);
    }
  }
}

/** Stone: noise, a couple of branching cracks and lighter mineral flecks. */
function stone(ctx, ox, oy, colors, rand, swatch) {
  noise(ctx, ox, oy, colors[swatch], rand, 0.24);
  flecks(ctx, ox, oy, colors[0], rand, 10, 0.5);
  crack(ctx, ox, oy, rand, 7 + Math.floor(rand() * 7), 0.34);
  if (swatch !== 2) crack(ctx, ox, oy, rand, 5 + Math.floor(rand() * 6), 0.28);
}

function paintTile(ctx, id, swatch, ox, oy, rand) {
  const colors = BLOCKS[id].colors;
  switch (id) {
    case LOAM:
      if (swatch === 0) grassTop(ctx, ox, oy, colors, rand);
      else if (swatch === 1) grassSide(ctx, ox, oy, colors, rand, colors[0]);
      else {
        noise(ctx, ox, oy, colors[2], rand, 0.24);
        flecks(ctx, ox, oy, colors[1], rand, 14, 0.4);
      }
      break;
    case PEAT:
      noise(ctx, ox, oy, colors[swatch], rand, 0.26);
      flecks(ctx, ox, oy, colors[0], rand, 16, 0.36);
      flecks(ctx, ox, oy, 0x4a3322, rand, 8, 0.22);
      break;
    case SHALE:
      stone(ctx, ox, oy, colors, rand, swatch);
      break;
    case CHALK:
      noise(ctx, ox, oy, colors[swatch], rand, 0.14);
      flecks(ctx, ox, oy, colors[2], rand, 12, 0.25);
      if (swatch !== 2) crack(ctx, ox, oy, rand, 6 + Math.floor(rand() * 6), 0.16);
      break;
    case SUNSHARD:
      noise(ctx, ox, oy, colors[swatch], rand, 0.2);
      for (let i = 0; i < 5; i += 1) {
        const x = 3 + Math.floor(rand() * 10);
        const y = 3 + Math.floor(rand() * 10);
        ctx.fillStyle = shade(0xfff3bd, 0.9 + rand() * 0.2);
        ctx.fillRect(ox + x, oy + y, 1, 1);
        ctx.fillRect(ox + x - 1, oy + y, 1, 1);
        ctx.fillRect(ox + x + 1, oy + y, 1, 1);
        ctx.fillRect(ox + x, oy + y - 1, 1, 1);
        ctx.fillRect(ox + x, oy + y + 1, 1, 1);
      }
      ctx.fillStyle = 'rgba(255, 252, 218, 0.85)';
      ctx.fillRect(ox + 7, oy + 6, 2, 4);
      ctx.fillRect(ox + 6, oy + 7, 4, 2);
      break;
    case MIRROR:
      noise(ctx, ox, oy, colors[swatch], rand, 0.18);
      for (let i = 0; i < 5; i += 1) {
        let x = Math.floor(rand() * TILE);
        let y = Math.floor(rand() * TILE);
        ctx.fillStyle = `rgba(241, 220, 255, ${0.24 + rand() * 0.28})`;
        for (let step = 0; step < 4 + Math.floor(rand() * 5); step += 1) {
          ctx.fillRect(ox + ((x + TILE) % TILE), oy + ((y + TILE) % TILE), 1, 1);
          x += 1;
          y -= 1;
        }
      }
      flecks(ctx, ox, oy, 0xf0dcff, rand, 9, 0.4);
      break;
    case EMBER:
      for (let y = 0; y < TILE; y += 1) {
        const glow = 0.72 + Math.sin(y * 0.8) * 0.18;
        ctx.fillStyle = blend(colors[2], colors[0], glow * (y / TILE));
        ctx.fillRect(ox, oy + y, TILE, 1);
      }
      for (let i = 0; i < 42; i += 1) {
        const x = Math.floor(rand() * TILE);
        const y = Math.floor(rand() * TILE);
        ctx.fillStyle = shade(rand() < 0.4 ? 0xffe08a : colors[0], 0.9 + rand() * 0.4);
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
      for (let i = 0; i < 5; i += 1) {
        ctx.fillStyle = 'rgba(64, 20, 8, 0.6)';
        ctx.fillRect(ox + Math.floor(rand() * TILE), oy + Math.floor(rand() * TILE), 2, 1);
      }
      break;
    case ANCHOR:
      noise(ctx, ox, oy, colors[swatch], rand, 0.3);
      for (let i = 0; i < 4; i += 1) {
        ctx.fillStyle = 'rgba(120, 104, 142, 0.22)';
        ctx.fillRect(ox + Math.floor(rand() * TILE), oy + Math.floor(rand() * TILE), 3, 1);
      }
      break;
    case SKYLOAM:
      if (swatch === 0) grassTop(ctx, ox, oy, colors, rand);
      else if (swatch === 1) grassSide(ctx, ox, oy, colors, rand, colors[0]);
      else {
        noise(ctx, ox, oy, colors[2], rand, 0.2);
        flecks(ctx, ox, oy, colors[0], rand, 10, 0.3);
      }
      break;
    case CLOUDSTONE:
      noise(ctx, ox, oy, colors[swatch], rand, 0.14);
      for (let i = 0; i < 7; i += 1) {
        const x = 1 + Math.floor(rand() * (TILE - 4));
        const y = 1 + Math.floor(rand() * (TILE - 4));
        ctx.fillStyle = shade(0xe8effa, 0.78 + rand() * 0.22);
        ctx.fillRect(ox + x, oy + y, 2 + Math.floor(rand() * 2), 1);
        ctx.fillRect(ox + x + 1, oy + y + 1, 2, 1);
      }
      break;
    case CRYSTAL:
      noise(ctx, ox, oy, colors[swatch], rand, 0.16);
      for (let i = 0; i < 3; i += 1) {
        const cx = 3 + Math.floor(rand() * 10);
        const cy = 3 + Math.floor(rand() * 10);
        const size = 2 + Math.floor(rand() * 2);
        ctx.fillStyle = `rgba(245, 232, 255, ${0.42 + rand() * 0.35})`;
        for (let step = 0; step <= size; step += 1) {
          ctx.fillRect(ox + cx - step, oy + cy - size + step, 1, 1);
          ctx.fillRect(ox + cx + step, oy + cy - size + step, 1, 1);
        }
      }
      flecks(ctx, ox, oy, 0xffffff, rand, 10, 0.3);
      break;
    case DEADWOOD:
      noise(ctx, ox, oy, colors[swatch], rand, 0.2);
      for (let x = 0; x < TILE; x += 1) {
        if (rand() < 0.38) {
          ctx.fillStyle = `rgba(20, 13, 9, ${0.3 + rand() * 0.35})`;
          ctx.fillRect(ox + x, oy, 1, TILE);
        }
      }
      for (let i = 0; i < 3; i += 1) {
        const x = Math.floor(rand() * TILE);
        const y = Math.floor(rand() * TILE);
        ctx.fillStyle = 'rgba(26, 16, 11, 0.75)';
        ctx.fillRect(ox + x, oy + y, 2, 2);
      }
      break;
    default:
      noise(ctx, ox, oy, colors[swatch], rand, 0.2);
      break;
  }
}

/** Build the one atlas texture the voxel material samples. */
export function createBlockAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE_COLS * TILE;
  canvas.height = TILE_ROWS * TILE;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  for (let id = 1; id < BLOCKS.length; id += 1) {
    if (!BLOCKS[id].colors) continue;
    for (let swatch = 0; swatch < 3; swatch += 1) {
      const { col, row } = tileSlot(id, swatch);
      const rand = createRandom((id * 2654435761 + swatch * 40503) >>> 0);
      paintTile(ctx, id, swatch, col * TILE, row * TILE, rand);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  // Nearest magnification keeps the pixel art crisp; mipmaps stop distant ground aliasing into stripes.
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Four crack overlays, from a hairline to a spiderweb, for the block being mined. */
export function createCrackTextures() {
  const textures = [];
  for (let stage = 0; stage < 4; stage += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = TILE;
    canvas.height = TILE;
    const ctx = canvas.getContext('2d');
    const rand = createRandom(7001 + stage * 137);
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i <= stage + 1; i += 1) {
      let x = Math.floor(rand() * TILE);
      let y = Math.floor(rand() * TILE);
      const length = 6 + stage * 3 + Math.floor(rand() * 5);
      for (let step = 0; step < length; step += 1) {
        ctx.fillStyle = `rgba(12, 9, 16, ${0.68 + rand() * 0.25})`;
        ctx.fillRect((x + TILE) % TILE, (y + TILE) % TILE, 1, 1);
        if (stage >= 2) {
          ctx.fillRect((x + 1) % TILE, (y + TILE) % TILE, 1, 1);
        }
        x += rand() < 0.6 ? 1 : rand() < 0.5 ? -1 : 0;
        y += rand() < 0.55 ? 1 : rand() < 0.45 ? -1 : 0;
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    textures.push(texture);
  }
  return textures;
}

/** A data URL of one tile, for the HUD's block swatches, drawn from the same painter as the world. */
export function tileDataURL(id, swatch = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const rand = createRandom((id * 2654435761 + swatch * 40503) >>> 0);
  paintTile(ctx, id, swatch, 0, 0, rand);
  return canvas.toDataURL('image/png');
}
