// Deterministic randomness, so a seed always builds the same quarry. A mulberry32 stream drives every
// scattered feature and also fills the value-noise lattice the islands' shorelines and strata are
// shaped from; play-testing and the screenshot scenes rely on the promise that seed in equals world out.

/** A mulberry32 generator: fast, tiny and stable, which is all world building asks for. */
export function createRandom(seed) {
  let state = seed | 0;
  return function next() {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A second stream decorrelated from `seed`, for decoration that must not move the main draw order.
 * Landmarks use this so a shrine never shifts where the Sunshards were already buried.
 */
export function createSaltRandom(seed, salt) {
  return createRandom((seed ^ Math.imul(salt | 0, 0x9e3779b1)) | 0);
}

/**
 * Bilinear value noise over the x/z plane, 32 lattice cells on a side and wrapping at the edges. The
 * caller only ever sees a smooth 0..1 value from `noise(x, z)`, never the lattice underneath, so the
 * terrain code stays readable and the wrapping hides where the pattern repeats.
 */
export function createNoise(random) {
  const LATTICE = 32;
  const corners = new Float32Array(LATTICE * LATTICE);
  for (let cell = 0; cell < corners.length; cell += 1) corners[cell] = random();

  const wrap = (n) => ((n % LATTICE) + LATTICE) % LATTICE;
  const corner = (col, row) => corners[wrap(row) * LATTICE + wrap(col)];
  const ease = (t) => t * t * (3 - 2 * t);

  return function noise(x, z) {
    const col = Math.floor(x);
    const row = Math.floor(z);
    const fx = ease(x - col);
    const fz = ease(z - row);
    const leftNear = corner(col, row);
    const rightNear = corner(col + 1, row);
    const leftFar = corner(col, row + 1);
    const rightFar = corner(col + 1, row + 1);
    const near = leftNear + (rightNear - leftNear) * fx;
    const far = leftFar + (rightFar - leftFar) * fx;
    return near + (far - near) * fz;
  };
}
