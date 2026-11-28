// A seeded random source (mulberry32): the same seed always builds the same quarry, which makes
// both play-testing and the screenshot scenes repeatable.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A value-noise field over the x/z plane, made from the same seeded source: smooth, deterministic. */
export function createNoise(random) {
  const size = 32;
  const table = new Float32Array(size * size);
  for (let i = 0; i < table.length; i += 1) table[i] = random();
  const at = (ix, iz) => table[((iz % size) + size) % size * size + (((ix % size) + size) % size)];
  const smooth = (t) => t * t * (3 - 2 * t);

  return function noise(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = smooth(x - ix);
    const fz = smooth(z - iz);
    const a = at(ix, iz);
    const b = at(ix + 1, iz);
    const c = at(ix, iz + 1);
    const d = at(ix + 1, iz + 1);
    return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
  };
}
