/* Browser boundaries for a run. Keep engine state and choices out of storage. */
'use strict';

function seedFromHash(hash, rng) {
  let input = hash.slice(1);
  try {
    input = decodeURIComponent(input);
  } catch {
    // A malformed escape can still contain usable letters and digits.
  }
  const seed = rng.normalizeSeed(input);
  if (seed) return seed;
  const entropy = new Uint32Array(1);
  return rng.makeSeed(() => crypto.getRandomValues(entropy)[0] / 2 ** 32);
}

// Match the two literal section IDs before normalizing scenario codes.
function resolveFragment(hash, rng, currentSeed) {
  if (hash === '#guide' || hash === '#game') {
    return { seed: currentSeed || seedFromHash('', rng), target: hash.slice(1) };
  }
  return { seed: seedFromHash(hash, rng), target: null };
}

// Supplying a grade records a finished run. Return only a verified local best.
function bestGrade(host, { version, seed }, grade) {
  const key = `hold-the-line.v${version}.${seed}`;
  const order = ['A', 'B', 'C', 'D', 'F'];
  try {
    const saved = host.localStorage.getItem(key);
    const best = order.includes(saved) ? saved : null;
    if (!order.includes(grade) || (best && order.indexOf(best) <= order.indexOf(grade))) return best;
    host.localStorage.setItem(key, grade);
    return grade;
  } catch {
    return null;
  }
}

module.exports = { seedFromHash, resolveFragment, bestGrade };
