// Deterministic randomness for world generation. A mulberry32 stream drives every scattered feature,
// and a value-noise lattice built from the same stream shapes the islands' shorelines and strata.
// Same seed in, same quarry out: play-testing and the screenshot scenes depend on that promise.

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
 * Bilinear value noise over the x/z plane, 32 lattice cells on a side and wrapping at the edges.
 * The five-argument-free interface is deliberate: callers ask `noise(x, z)` and get a smooth 0..1
 * value, never the lattice underneath, so the terrain code stays readable.
 */
export function createNoise(random) {
  const lattice = 32;
  const corners = new Float32Array(lattice * lattice);
  for (let cell = 0; cell < corners.length; cell += 1) corners[cell] = random();

  const wrap = (n) => ((n % lattice) + lattice) % lattice;
  const at = (col, row) => corners[wrap(row) * lattice + wrap(col)];
  const ease = (t) => t * t * (3 - 2 * t);

  return function noise(x, z) {
    const col = Math.floor(x);
    const row = Math.floor(z);
    const fx = ease(x - col);
    const fz = ease(z - row);
    const nearLeft = at(col, row);
    const nearRight = at(col + 1, row);
    const farLeft = at(col, row + 1);
    const farRight = at(col + 1, row + 1);
    const near = nearLeft + (nearRight - nearLeft) * fx;
    const far = farLeft + (farRight - farLeft) * fx;
    return near + (far - near) * fz;
  };
}
