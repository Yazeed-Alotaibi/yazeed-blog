'use strict';

/* Colour contrast of the Command Deck tokens, computed without a browser.

   The tokens are OKLCH literals in src/site/styles/command-deck.css. This
   converts them to sRGB with the published OKLab matrices and checks the WCAG
   2.x contrast ratio of every text/background pair the deck actually uses, in
   both colour schemes. The conversion agrees with Chrome's own rendering to two
   decimals (accent on --accent-soft measured 3.93:1 in both before it was
   fixed).

   What this catches: a token change that quietly drops a pairing below 4.5:1,
   and above all the navy rail, whose text must not reach for the page's ink
   ramp — in light mode that ramp is dark grey, and the rail read at 1.7:1
   before it was re-scoped. What it cannot catch: a rule that pairs two tokens
   this file does not list. That is what looking at the page is for. */

var fs = require('fs');
var path = require('path');
var H = require('./harness');

var ROOT = path.join(__dirname, '..');
var CSS_FILE = path.join(ROOT, 'src', 'site', 'styles', 'command-deck.css');
var GAME_CSS_FILE = path.join(ROOT, 'src', 'game', 'game.css');
var CHECKER_CSS_FILE = path.join(ROOT, 'src', 'checker', 'ui', 'checker.css');

var TEXT = 4.5;

/* Muted rail copy is the rail ink at this opacity (.sidebar footer, hints). */
var RAIL_MUTED_OPACITY = 0.68;
/* Calculator-page breadcrumbs are the rail ink at this opacity (calcpage.js). */
var CRUMB_OPACITY = 0.8;

function declarations(body) {
  var out = {};
  body.replace(/--([\w-]+):\s*([^;]+);/g, function (m, key, value) {
    out[key] = value.trim();
  });
  return out;
}

function tokenSets(css) {
  var light = /^:root \{([\s\S]*?)\n\}/m.exec(css);
  var dark = /@media \(prefers-color-scheme: dark\) \{\s*:root \{([\s\S]*?)\}/.exec(css);
  var rail = /^\.sidebar \{([\s\S]*?)\n\}/m.exec(css);
  if (!light || !dark || !rail) throw new Error('could not find the :root, dark :root or .sidebar token blocks');
  var lightTokens = declarations(light[1]);
  var darkTokens = Object.assign({}, lightTokens, declarations(dark[1]));
  var railTokens = declarations(rail[1]);
  return {
    light: { page: lightTokens, rail: Object.assign({}, lightTokens, railTokens) },
    dark: { page: darkTokens, rail: Object.assign({}, darkTokens, railTokens) }
  };
}

function resolve(tokens, name, depth) {
  var value = tokens[name];
  if (value === undefined) throw new Error('undefined token --' + name);
  var ref = /^var\(--([\w-]+)\)$/.exec(value);
  if (ref) {
    if ((depth || 0) > 8) throw new Error('token cycle at --' + name);
    return resolve(tokens, ref[1], (depth || 0) + 1);
  }
  var m = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+))?\)$/.exec(value);
  if (!m) throw new Error('--' + name + ' is not an oklch() literal: ' + value);
  return { L: +m[1], C: +m[2], H: +m[3], alpha: m[4] === undefined ? 1 : +m[4] };
}

/* OKLCH -> linear sRGB, clamped to gamut. */
function linearRgb(color) {
  var h = color.H * Math.PI / 180;
  var a = color.C * Math.cos(h);
  var b = color.C * Math.sin(h);
  var l = Math.pow(color.L + 0.3963377774 * a + 0.2158037573 * b, 3);
  var m = Math.pow(color.L - 0.1055613458 * a - 0.0638541728 * b, 3);
  var s = Math.pow(color.L - 0.0894841775 * a - 1.2914855480 * b, 3);
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  ].map(function (v) { return Math.min(1, Math.max(0, v)); });
}

function encode(v) { return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; }
function decode(v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }

/* Browsers composite in gamma-encoded sRGB, so blend there. */
function over(fg, bg, alpha) {
  if (alpha >= 1) return fg;
  return fg.map(function (v, i) {
    return decode(encode(v) * alpha + encode(bg[i]) * (1 - alpha));
  });
}

function luminance(rgb) { return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]; }

function ratio(tokens, fgName, bgName, opacity) {
  var fg = resolve(tokens, fgName);
  var bg = resolve(tokens, bgName);
  var bgRgb = linearRgb(bg);
  var fgRgb = over(linearRgb(fg), bgRgb, fg.alpha * (opacity === undefined ? 1 : opacity));
  var a = luminance(fgRgb);
  var b = luminance(bgRgb);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/* [foreground, background, opacity, why] — the pairings the deck renders. */
var PAGE_PAIRS = [];
['ink', 'ink-2', 'ink-3'].forEach(function (fg) {
  ['ground', 'sheet', 'sheet-sunk'].forEach(function (bg) {
    PAGE_PAIRS.push([fg, bg, 1, 'body and supporting copy']);
  });
});
['ground', 'sheet', 'sheet-sunk', 'accent-soft'].forEach(function (bg) {
  PAGE_PAIRS.push(['accent', bg, 1, 'links, kickers, active badges and the selected lens']);
});
['good', 'warn', 'bad'].forEach(function (status) {
  [status + '-soft', 'sheet', 'sheet-sunk', 'ground'].forEach(function (bg) {
    PAGE_PAIRS.push([status, bg, 1, 'status words and readings']);
  });
});

var RAIL_PAIRS = [
  ['strip-ink', 'strip', 1, 'rail and calculator-page header text'],
  ['strip-ink', 'strip', RAIL_MUTED_OPACITY, 'muted rail copy'],
  ['strip-ink', 'strip', CRUMB_OPACITY, 'calculator-page breadcrumbs'],
  ['ink', 'strip', 1, 'page ink as re-scoped inside the rail'],
  ['ink-2', 'strip', RAIL_MUTED_OPACITY, 'rail credit (--ink-2 under the footer opacity)'],
  ['ink-3', 'strip', RAIL_MUTED_OPACITY, 'rail hints (--ink-3 under the muted opacity)']
];

var GAME_PAIRS = [
  ['trace', 'strip', 1, 'seed and work-completed line label'],
  ['on-accent', 'accent', 1, 'primary action'],
  ['on-accent', 'ink', 1, 'primary action on hover'],
  ['ink', 'bad-soft', 1, 'cancellation reason'],
  ['ink', 'accent-soft', 1, 'response on hover'],
  ['ink-2', 'accent-soft', 1, 'trade-off hint on hover']
];

var CHECKER_PAIRS = [
  ['on-accent', 'accent', 1, 'primary action'],
  ['ink', 'bad-soft', 1, 'critical label and error message'],
  ['ink', 'warn-soft', 1, 'major label'],
  ['ink', 'accent-soft', 1, 'selected row and note'],
  ['ink-2', 'accent-soft', 1, 'supporting text in a selected row']
];

function run() {
  var sets = tokenSets(fs.readFileSync(CSS_FILE, 'utf8'));
  var gameTokens = declarations(fs.readFileSync(GAME_CSS_FILE, 'utf8'));

  /* The checker keeps its one extra token on single lines, light then dark. */
  var checkerRoots = fs.readFileSync(CHECKER_CSS_FILE, 'utf8').match(/:root \{[^}]*\}/g);
  var checkerTokens = declarations(checkerRoots[0]);
  var checkerDark = declarations(checkerRoots[1]);

  H.suite('Colour contrast');
  ['light', 'dark'].forEach(function (scheme) {
    PAGE_PAIRS.forEach(function (pair) {
      var r = ratio(sets[scheme].page, pair[0], pair[1], pair[2]);
      H.check(scheme + ': --' + pair[0] + ' on --' + pair[1] + ' reaches ' + TEXT + ':1 (' + pair[3] + ')',
        r >= TEXT, 'measured ' + r.toFixed(2) + ':1');
    });
    RAIL_PAIRS.forEach(function (pair) {
      var r = ratio(sets[scheme].rail, pair[0], pair[1], pair[2]);
      var label = pair[2] < 1 ? ' at ' + pair[2] + ' opacity' : '';
      H.check(scheme + ': rail --' + pair[0] + label + ' on --' + pair[1] + ' reaches ' + TEXT + ':1 (' + pair[3] + ')',
        r >= TEXT, 'measured ' + r.toFixed(2) + ':1');
    });
    var game = Object.assign({}, sets[scheme].page, gameTokens);
    GAME_PAIRS.forEach(function (pair) {
      var r = ratio(game, pair[0], pair[1], pair[2]);
      H.check(scheme + ': simulation ' + pair[3] + ' reaches ' + TEXT + ':1',
        r >= TEXT, 'measured ' + r.toFixed(2) + ':1');
    });
    var checker = Object.assign({}, sets[scheme].page, checkerTokens, scheme === 'dark' ? checkerDark : {});
    CHECKER_PAIRS.forEach(function (pair) {
      var r = ratio(checker, pair[0], pair[1], pair[2]);
      H.check(scheme + ': schedule checker ' + pair[3] + ' reaches ' + TEXT + ':1',
        r >= TEXT, 'measured ' + r.toFixed(2) + ':1');
    });
  });
}

module.exports = { title: 'Colour contrast', run: run, ratio: ratio, tokenSets: tokenSets };

if (require.main === module) {
  H.reset();
  run();
  process.exitCode = H.report('Colour contrast') ? 0 : 1;
}
