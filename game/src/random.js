// random.js — a tiny seeded generator (mulberry32) so staged screenshot scenes and the
// scenery scatter come out the same on every load.

export function makeRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random float in [min, max) drawn from the given generator. */
export function randRange(next, min, max) {
  return min + next() * (max - min);
}

/** Random integer in [min, max] drawn from the given generator. */
export function randInt(next, min, max) {
  return min + Math.floor(next() * (max - min + 1));
}
