// FALLUP's fixed numbers and block kinds. Nothing here computes anything: a run can be reasoned
// about by reading this one file, and the systems that act on these numbers live elsewhere.
// Lengths are in blocks, time in seconds, +Y is up, and gravity is a sign the miner carries (-1
// pulls down, +1 pulls up) rather than a constant, which is the bent rule the game is built on.

/** Block ids, in the order the BLOCKS table below lists them: generation, mining and the hotbar
 *  all speak in these numbers, and a cell holds nothing but one of them. */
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
export const CRYSTAL = 11;
export const DEADWOOD = 12;

/**
 * One row per block id, in id order. Fields:
 *   name       what the HUD and messages call it;
 *   solid      the body collides with it;
 *   breakable  the aim ray may mine it;
 *   hazard     touching it ends the run (Emberflow, the quarry's molten crater);
 *   render     false only for air, which is drawn as nothing at all;
 *   yield      the carried block a mined cell becomes, when it differs from itself;
 *   colors     [top, side, bottom] as sRGB hex, the palette the mesher tints faces with;
 *   glow       drawn nearly unlit so it reads as a light source.
 * The palette is deliberately low-saturation stone with two loud exceptions: gold Sunshards and
 * violet Mirrorstrata, the blocks that carry the goal and the twist.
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
  { name: 'Glowcrystal', solid: true, breakable: true, colors: [0xe0b6ff, 0xb07cf0, 0x8454c4], glow: true },
  { name: 'Deadwood', solid: true, breakable: true, colors: [0x5d4232, 0x3f2d22, 0x2a1d16] },
];

/** The five blocks that go back into the world, in hotbar order (keys 1 to 5). */
export const HOTBAR = [LOAM, PEAT, SHALE, CHALK, CLOUDSTONE];

/** The satchel every run starts with, so a builder can work before mining anything. */
export const START_CARRIED = { [LOAM]: 24, [PEAT]: 14, [SHALE]: 10, [CHALK]: 6, [CLOUDSTONE]: 8 };

/** The simulation advances in fixed steps of this length, however fast the display paints. */
export const STEP = 1 / 60;

/** The voxel volume: a cube of cells, meshed in chunks of 16. */
export const WORLD = { width: 64, height: 64, depth: 64, chunk: 16 };

/** Blocks the miner's aim ray reaches, from the eye outward. */
export const REACH = 6;

/** One mined block takes this long to crack apart, in four visible crack stages. */
export const MINING = { seconds: 0.34, stages: 4 };

/** Sunshards hidden in a fresh quarry: three below, four on the Hollow Sky. */
export const SHARDS = 7;

/** The lower island's footprint: centre, radii, grassy surface and rooted bottom. */
export const QUARRY = { cx: 32, cz: 32, rx: 24, rz: 22, surface: 20, bottom: 13 };

/** The inverted island overhead: its flat walkable underside sits at `floor`. */
export const SKY = { cx: 33, cz: 31, rx: 28, rz: 26, floor: 41, top: 50 };

/** The miner's body, a square column with an eye near the top of its head. */
export const PLAYER = {
  halfWidth: 0.34,
  halfHeight: 0.9,
  eye: 0.72,
  speed: 5.4,
  jump: 8.2,
  gravity: 26,
  terminal: 34,
};

/** A fresh run drops the miner here, in the middle of the quarry's turf. */
export const SPAWN = { x: 32.5, z: 32.5 };

/** Pointer motion, in radians of look per pixel of mouse travel. */
export const LOOK_SENSITIVITY = 0.0022;

/** The best clock a browser has kept, under this local-storage key. */
export const BEST_KEY = 'fallup-best-time';
