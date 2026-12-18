/* Hold the Line — seeded random numbers.

   Every random thing in a run comes from here, and every draw is a pure
   function of the seed and a label. A run is therefore replayable from its
   seed alone, and the labels keep the streams independent: whether a risk
   fires depends on (seed, risk, month), not on how many other draws happened
   first. Two players on the same seed face the same world, whatever they
   chose earlier.

   No DOM and no dependencies. Loads as CommonJS under Node and as the
   global PM_GAME_RNG anywhere else. CommonJS is detected by `require` as
   well as `module`: the test harness's page sandbox defines a bare
   `module` object, and a page loaded there must still get the global. */

(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports && typeof require === 'function') {
    module.exports = api;
  } else {
    root.PM_GAME_RNG = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* Seed codes avoid characters that read alike: no 0/O, 1/I/L. */
  var ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  var SEED_LENGTH = 6;
  var SEED_MAX = 12;

  /* cyrb53-style string hash folded to 32 bits. Stable across engines:
     it only uses Math.imul and unsigned shifts. */
  function hashString(str) {
    var h1 = 0xdeadbeef ^ str.length;
    var h2 = 0x41c6ce57 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return ((h2 & 0x1fffff) * 4294967296 + (h1 >>> 0)) >>> 0;
  }

  /* mulberry32: a small, fast generator with a full 2^32 period, returning
     floats in [0, 1). Plenty for a ten-turn game. */
  function mulberry32(a) {
    var s = a >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* A named, independent stream for one seed. */
  function stream(seed, label) {
    return mulberry32(hashString(String(seed) + '\u241f' + String(label)));
  }

  /* One uniform draw in [0, 1) for a (seed, label) pair. */
  function draw(seed, label) {
    return stream(seed, label)();
  }

  /* Fisher–Yates on a copy; the input is left alone. */
  function shuffle(list, rand) {
    var out = list.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  /* Seeds arrive from a URL hash, so accept loose input and settle on one
     canonical spelling: upper case, alphabet characters only, capped. An
     input with nothing usable left returns null. */
  function normalizeSeed(input) {
    if (input === null || input === undefined) return null;
    var s = String(input).toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, SEED_MAX);
    return s.length ? s : null;
  }

  /* A fresh seed code. The caller supplies the entropy (crypto in a
     browser, a seeded stream in tests) so this module stays deterministic. */
  function makeSeed(rand) {
    var out = '';
    for (var i = 0; i < SEED_LENGTH; i++) {
      out += ALPHABET.charAt(Math.floor(rand() * ALPHABET.length) % ALPHABET.length);
    }
    return out;
  }

  return {
    ALPHABET: ALPHABET,
    hashString: hashString,
    mulberry32: mulberry32,
    stream: stream,
    draw: draw,
    shuffle: shuffle,
    normalizeSeed: normalizeSeed,
    makeSeed: makeSeed
  };
});
