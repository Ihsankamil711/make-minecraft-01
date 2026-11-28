// FALLUP's tuning and palette in one place: the voxel grid, the two floating islands, the player's
// body, and every block's name, look and behaviour. Lengths are in blocks, times in seconds, and
// +Y points up. Gravity is a sign carried by the player: -1 pulls down, +1 pulls up.

/** The fixed simulation step, in seconds. */
export const STEP = 1 / 60;
/** The voxel world: cells [0, width) x [0, height) x [0, depth), meshed in 16-cube chunks. */
export const WORLD = { width: 64, height: 64, depth: 64, chunk: 16 };

/** How far the miner can reach, in blocks. */
export const REACH = 6;
/** How many Sunshards a run hides, split between the quarry and the Hollow Sky. */
export const SHARDS = 7;

/** The lower quarry: a ragged island whose roots hide the Mirrorstrata. */
export const QUARRY = { cx: 32, cz: 32, rx: 24, rz: 22, surface: 20, bottom: 13 };
/** The Hollow Sky: an upside-down island overhead, walked on its flat underside. */
export const SKY = { cx: 33, cz: 31, rx: 28, rz: 26, floor: 41, top: 50 };
/** The first-person body: a square column, with the eye set toward its head. */
export const PLAYER = { halfWidth: 0.34, halfHeight: 0.9, eye: 0.72, speed: 5.4, jump: 8.2, gravity: 26, terminal: 34 };
/** Where a fresh quarry starts the miner. */
export const SPAWN = { x: 32.5, z: 32.5 };
/** Mouse look, in radians per pixel of pointer motion. */
export const LOOK_SENSITIVITY = 0.0022;

export const AIR = 0;
export const LOAM = 1;
export const PEAT = 2;
export const SHALE = 3;
export const CHALK = 4;
export const SUNSHARD = 5;
export const MIRROR = 6;
export const EMBER = 7;
export const ANCHOR = 8;
export const SKYLOAM = 9;
export const CLOUDSTONE = 10;

/**
 * Every block kind. `solid` blocks collide; `hazard` blocks end the run when the body touches them;
 * `breakable` blocks can be mined (ANCHOR cannot); `colors` are [top, side, bottom] in sRGB;
 * `glow` blocks are drawn unshaded so they read as lit.
 */
export const BLOCKS = [
  { name: 'Air', solid: false, breakable: false, render: false },
  { name: 'Loam', solid: true, breakable: true, yield: LOAM, colors: [0x7cbb4f, 0x6d4a2f, 0x573b27] },
  { name: 'Peat', solid: true, breakable: true, yield: PEAT, colors: [0x8a6240, 0x7c5639, 0x68482f] },
  { name: 'Shale', solid: true, breakable: true, yield: SHALE, colors: [0x63728a, 0x55637a, 0x465266] },
  { name: 'Chalk', solid: true, breakable: true, yield: CHALK, colors: [0xe2dbc2, 0xd7d0b6, 0xbfb89f] },
  { name: 'Sunshard', solid: true, breakable: true, colors: [0xffd968, 0xffc846, 0xf0ae2e], glow: true },
  { name: 'Mirrorstrata', solid: true, breakable: true, colors: [0xc88bff, 0xa765e8, 0x7f46c4], glow: true },
  { name: 'Emberflow', solid: false, breakable: false, hazard: true, render: true, colors: [0xffb03a, 0xff7a2a, 0xd94a18], glow: true },
  { name: 'Anchorstone', solid: true, breakable: false, colors: [0x332c40, 0x282230, 0x1d1924] },
  { name: 'Sky Loam', solid: true, breakable: true, yield: CLOUDSTONE, colors: [0x86e6cf, 0x4c6c86, 0x74dcc6] },
  { name: 'Cloudstone', solid: true, breakable: true, yield: CLOUDSTONE, colors: [0xb8c6e4, 0xa6b6d8, 0x8e9dbe] },
];

/** The five blocks a miner can put back, in hotbar order (keys 1 to 5). */
export const HOTBAR = [LOAM, PEAT, SHALE, CHALK, CLOUDSTONE];
/** What the satchel starts with, before a block is ever mined. */
export const START_CARRIED = { [LOAM]: 24, [PEAT]: 14, [SHALE]: 10, [CHALK]: 6, [CLOUDSTONE]: 8 };

/** The best time a browser has kept, under this key. */
export const BEST_KEY = 'fallup-best-time';
