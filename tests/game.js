/* Simulation engine: "Hold the Line".

   The engine under src/game/ is DOM-free, so all of it is testable here:
   the deck's own consistency, seeded determinism, finite numbers across a
   few thousand automated runs, that every event, response and risk can
   actually happen, parity with the site's EVM and EMV calculators, the
   cancellation and grading rules, and difficulty measured by bots.

   The bots stand in for kinds of player:
     careful     reads every number and picks the best expected value: an
                 upper bound on a thoughtful human, who only sees the hints
     random      picks uniformly: someone clicking through
     short-term  takes the cheapest, most comfortable option this month and
                 ignores risks and concealment
     reckless    picks the worst expected value: proves the bad endings exist

     node tests/game.js                  run this suite on its own
     node tests/game.js --report         also print grade distributions
     node tests/game.js --report --seeds 2000                         */

'use strict';

var util = require('util');
var H = require('./harness');
var G = require('../src/game/engine.js');
var R = require('../src/game/rng.js');

var TITLE = 'Simulation engine';
var SEEDS = 300;
var BOTS = ['careful', 'random', 'short-term', 'reckless'];
var POINTS = { A: 4, B: 3, C: 2, D: 1, F: 0 };
var LETTERS = ['A', 'B', 'C', 'D', 'F'];

/* Tuning targets agreed with the owner on 2026-12-18, as percent of runs
   at the default seed count: close to the original feel, not hard, but
   careful play clearly pays off. `min` and `max` are inclusive; `below`
   is strict. Enforced by the "tuning targets" suite and printed beside the
   measured numbers by --report. */
var TARGETS = {
  careful: { A: { min: 50, max: 65 }, AB: { min: 65, max: 85 }, D: { below: 3 }, F: { max: 0 } },
  random: { A: { min: 15, max: 25 }, D: { max: 15 }, F: { below: 5 } },
  'short-term': { A: { below: 12 }, F: { min: 5, max: 15 } },
  reckless: { A: { below: 3 }, F: { min: 35, max: 60 }, costCancel: { min: 5 } }
};
/* Careful play must beat random play by at least this many points of A+B. */
var CAREFUL_LEAD_AB = 30;

/* ── Bots ──────────────────────────────────────────────────────────── */

var CONF_VALUE = 30000; /* dollars a careful player would pay per point of confidence */

function modValue(m, month, kind) {
  if (!m) return 0;
  var start = month + (m.from || 0);
  var planned = 0;
  for (var k = 0; k < m.months; k++) planned += G.plannedIncrement(start + k);
  return kind === 'eff' ? m.by * planned * (1 - G.FIXED_SHARE) : m.by * planned;
}

function riskValue(r, month, confValue) {
  if (!r) return 0;
  var due = r.at !== undefined ? r.at : r.due !== undefined ? r.due : month + (r.in || 0);
  return (r.p / 100) * ((r.cost || 0) + (r.conf || 0) * confValue + modValue(r.pace, due, 'pace'));
}

/* Expected value of a response in dollars, from the effects' own numbers. */
function expectedValue(state, event, response) {
  var fx = response.effects;
  var month = state.month + 1;
  var g = G.gauges(state);
  var confValue = CONF_VALUE * (state.confidence < 35 ? 3 : 1);
  var moneyWeight = state.month >= 3 && g.cpi < 0.88 ? 1.5 : 1;
  var v = 0;
  v -= (fx.cost || 0) * moneyWeight;
  v += (fx.conf || 0) * confValue;
  v += modValue(fx.pace, month, 'pace');
  v += modValue(fx.eff, month, 'eff') * moneyWeight;
  (Array.isArray(fx.risk) ? fx.risk : fx.risk ? [fx.risk] : []).forEach(function (r) {
    v += riskValue(r, month, confValue) * moneyWeight;
  });
  if (fx.conceal) v += riskValue(fx.conceal, month, confValue) * moneyWeight;
  (Array.isArray(fx.mitigate) ? fx.mitigate : fx.mitigate ? [fx.mitigate] : []).forEach(function (m) {
    state.risks.forEach(function (open) {
      if (open.id !== m.id) return;
      var after = Object.assign({}, open, {
        p: m.p !== undefined ? m.p : open.p,
        cost: m.cost !== undefined ? m.cost : open.cost,
        pace: m.pace !== undefined ? m.pace : open.pace
      });
      v += (riskValue(after, month, confValue) - riskValue(open, month, confValue)) * moneyWeight;
    });
  });
  return v;
}

/* What it feels like this month, ignoring everything that might follow. */
function immediateValue(state, event, response) {
  var fx = response.effects;
  var month = state.month + 1;
  var v = -(fx.cost || 0) + (fx.conf || 0) * CONF_VALUE;
  if (fx.pace && !fx.pace.from) v += fx.pace.by * G.plannedIncrement(month);
  if (fx.eff && !fx.eff.from) v += fx.eff.by * G.plannedIncrement(month) * (1 - G.FIXED_SHARE);
  return v;
}

function argBest(list, score, sign) {
  var best = null;
  var bestScore = -Infinity;
  list.forEach(function (item) {
    var s = sign * score(item);
    if (s > bestScore + 1e-6) { best = item; bestScore = s; }
  });
  return best;
}

function makeBot(name, seed) {
  if (name === 'random') {
    var rand = R.stream(seed, 'bot:random');
    return function (state, event) {
      return event.responses[Math.floor(rand() * event.responses.length)].id;
    };
  }
  var score = name === 'short-term' ? immediateValue : expectedValue;
  var sign = name === 'reckless' ? -1 : 1;
  return function (state, event) {
    return argBest(event.responses, function (r) { return score(state, event, r); }, sign).id;
  };
}

function play(seed, botName, onTurn) {
  var bot = makeBot(botName, seed);
  var state = G.newGame(seed);
  var choices = [];
  while (!G.isOver(state)) {
    var event = G.currentEvent(state);
    var id = bot(state, event);
    var next = G.choose(state, id);
    choices.push(id);
    if (onTurn) onTurn(state, event, id, next);
    state = next;
  }
  return { state: state, choices: choices };
}

function seedFor(i) { return 'S' + i; }

/* ── Sweep: every bot over the same seeds ─────────────────────────── */

function sweep(seedCount, onTurn) {
  var runs = {};
  BOTS.forEach(function (bot) {
    runs[bot] = [];
    for (var i = 0; i < seedCount; i++) {
      runs[bot].push(play(seedFor(i), bot, onTurn ? function (st, ev, id, next) { onTurn(bot, st, ev, id, next); } : null));
    }
  });
  return runs;
}

function distribution(list) {
  var counts = { A: 0, B: 0, C: 0, D: 0, F: 0 };
  var points = 0;
  var cost = 0;
  var confidence = 0;
  var sums = { cpi: 0, spi: 0, conf: 0 };
  list.forEach(function (run) {
    var g = G.grade(run.state);
    counts[g.letter] += 1;
    points += POINTS[g.letter];
    if (run.state.cancelReason === 'cost') cost += 1;
    if (run.state.cancelReason === 'confidence') confidence += 1;
    sums.cpi += g.cpi;
    sums.spi += g.spi;
    sums.conf += g.confidence;
  });
  var n = list.length || 1;
  var pct = {};
  LETTERS.forEach(function (l) { pct[l] = 100 * counts[l] / n; });
  pct.AB = pct.A + pct.B;
  pct.costCancel = 100 * cost / n;
  pct.confidenceCancel = 100 * confidence / n;
  return {
    n: list.length,
    counts: counts,
    pct: pct,
    meanPoints: points / n,
    meanCpi: sums.cpi / n,
    meanSpi: sums.spi / n,
    meanConfidence: sums.conf / n
  };
}

/* ── Helpers for white-box checks ──────────────────────────────────── */

function findResponse(eventId, responseId) {
  var found = null;
  G.EVENTS.forEach(function (e) {
    if (e.id !== eventId) return;
    e.responses.forEach(function (r) { if (r.id === responseId) found = r; });
  });
  return found;
}

/* A game whose first event is forced, for rule checks. */
function gameStartingWith(eventId, seed) {
  var s = G.newGame(seed || 'RULES');
  s.deck = [eventId].concat(s.deck.filter(function (id) { return id !== eventId; })).slice(0, G.MONTHS);
  return s;
}

function walkNumbers(value, path, visit) {
  if (typeof value === 'number') { visit(path, value); return; }
  if (value === null || typeof value !== 'object') return;
  Object.keys(value).forEach(function (k) { walkNumbers(value[k], path + '.' + k, visit); });
}

function mutableDeck() {
  return JSON.parse(JSON.stringify({ REGISTER: G.REGISTER, EVENTS: G.EVENTS }));
}

function card(data, id) {
  var found = null;
  H.eachCard(data, function (c) { if (c.id === id) found = c; });
  return found;
}

function outputOf(c, key) {
  var found = null;
  c.outputs.forEach(function (o) { if (o.key === key) found = o; });
  return found;
}

/* ── The suite ─────────────────────────────────────────────────────── */

function run(page, options) {
  options = options || {};
  var seedCount = options.seeds || SEEDS;

  /* Deck consistency */
  H.suite('deck');
  var problems = G.validateDeck();
  H.check('the deck validates', problems.length === 0, problems.slice(0, 8).join('; '));
  H.eq('24 events', G.EVENTS.length, 24);
  G.PHASES.forEach(function (phase) {
    H.eq(phase + ' phase has 8 events',
      G.EVENTS.filter(function (e) { return e.phase === phase; }).length, 8);
  });
  H.check('every event has 2 to 4 responses', G.EVENTS.every(function (e) {
    return e.responses.length >= 2 && e.responses.length <= 4;
  }));
  H.check('the deck is frozen', Object.isFrozen(G.EVENTS) && Object.isFrozen(G.EVENTS[0].responses[0].effects));

  /* The validator itself catches each kind of authoring slip. */
  var slips = [
    ['a hint with a number', function (d) { d.EVENTS[0].responses[0].hint = 'Costs about 180k.'; }, /words only/],
    ['an unknown effect', function (d) { d.EVENTS[0].responses[0].effects.morale = 3; }, /unknown effect/],
    ['a dominated response', function (d) { d.EVENTS[0].responses[0].effects = { cost: 500000 }; d.EVENTS[0].responses[1].effects = { cost: 10000 }; }, /no better than/],
    ['mitigating a risk that has already settled', function (d) { d.EVENTS.filter(function (e) { return e.phase === 'late'; })[0].responses[0].effects.mitigate = { id: 'obstructed-ground', p: 5 }; }, /settles in month 3/],
    ['a risk due before its event can happen', function (d) { d.EVENTS.filter(function (e) { return e.phase === 'late'; })[0].responses[0].effects.risk = { id: 'too-early', name: 'Too early', p: 20, cost: -1000, at: 8 }; }, /as late as month 10/],
    ['a risk id reused across events', function (d) { d.EVENTS[1].responses[0].effects.risk = { id: 'excavation-collapse', name: 'Copy', p: 20, cost: -1000, in: 1 }; }, /reuses risk id/],
    ['a probability of 100', function (d) { d.REGISTER[0].p = 100; }, /percentage from 1 to 99/],
    ['too few events in a phase', function (d) { d.EVENTS = d.EVENTS.filter(function (e) { return e.phase !== 'mid'; }).concat(d.EVENTS.filter(function (e) { return e.phase === 'mid'; }).slice(0, 3)); }, /phase mid has 3 events/]
  ];
  slips.forEach(function (slip) {
    var d = mutableDeck();
    slip[1](d);
    var found = G.validateDeck(d);
    H.check('validator catches ' + slip[0], found.some(function (p) { return slip[2].test(p); }), found.join('; ') || 'no problems reported');
  });

  /* Seeded randomness: the world a seed names must not drift by accident.
     If a change here is deliberate, bump G.VERSION so saved best grades
     from the old world are not compared with the new one. */
  H.suite('seeded randomness');
  H.eq('string hash is pinned', R.hashString('HOLD01'), 838037860);
  H.eq('a risk roll is pinned', R.draw('HOLD01', 'risk:obstructed-ground'), 0.25673967762850225);
  var pinned = R.stream('HOLD01', 'deck');
  H.deep('a stream is pinned', [pinned(), pinned(), pinned()],
    [0.6375745770055801, 0.4563352088443935, 0.9059577926527709]);
  H.eq('seed codes are pinned', R.makeSeed(R.stream('pin', 'seed')), 'AKW2YQ');
  H.deep('the HOLD01 deck is pinned', G.newGame('HOLD01').deck, [
    'late-drawings', 'delivery-hours', 'switchgear', 'board-status', 'crews-poached',
    'crane-fault', 'storm-damage', 'year-end-forecast', 'site-manager', 'defects-list'
  ]);
  H.eq('seeds are case- and punctuation-blind', G.newGame(' hold-01 ').seed, 'HOLD01');
  H.check('an empty seed is refused', (function () {
    try { G.newGame(' -- '); return false; } catch (e) { return e instanceof TypeError; }
  })());
  var codes = [];
  var codeRand = R.stream('codes', 'test');
  for (var c = 0; c < 200; c++) codes.push(R.makeSeed(codeRand));
  H.check('seed codes use the unambiguous alphabet', codes.every(function (code) {
    return code.length === 6 && code.split('').every(function (ch) { return R.ALPHABET.indexOf(ch) >= 0; });
  }), codes.slice(0, 5).join(' '));
  H.check('streams with the same label repeat; different labels differ', (function () {
    var a = R.stream('X', 'one');
    var b = R.stream('X', 'one');
    var d = R.stream('X', 'two');
    var av = a();
    return av === b() && av !== d();
  })());

  /* Determinism */
  H.suite('determinism');
  var replayed = true;
  var untouched = true;
  var jsonSafe = true;
  var resumed = true;
  for (var i = 0; i < 40; i++) {
    var first = play(seedFor(i), 'random');
    var again = G.newGame(seedFor(i));
    first.choices.forEach(function (id) {
      var frozen = JSON.stringify(again);
      var next = G.choose(again, id);
      if (JSON.stringify(again) !== frozen) untouched = false;
      if (!util.isDeepStrictEqual(JSON.parse(JSON.stringify(next)), next)) jsonSafe = false;
      again = next;
    });
    if (!util.isDeepStrictEqual(first.state, again)) replayed = false;
    if (!util.isDeepStrictEqual(G.report(first.state), G.report(again))) replayed = false;
    /* A run saved mid-way and restored from JSON plays on identically. */
    var half = G.newGame(seedFor(i));
    first.choices.slice(0, 4).forEach(function (id) { half = G.choose(half, id); });
    half = JSON.parse(JSON.stringify(half));
    first.choices.slice(4).forEach(function (id) { if (!G.isOver(half)) half = G.choose(half, id); });
    if (!util.isDeepStrictEqual(half, first.state)) resumed = false;
  }
  H.check('the same seed and choices replay identically', replayed);
  H.check('choose() never changes the run it is given', untouched);
  H.check('every run survives a JSON round trip unchanged', jsonSafe);
  H.check('a run restored from JSON plays on identically', resumed);
  var decks = {};
  for (var d = 0; d < 100; d++) decks[G.newGame(seedFor(d)).deck.join(',')] = true;
  H.check('different seeds draw different decks', Object.keys(decks).length >= 90,
    Object.keys(decks).length + ' distinct decks in 100 seeds');

  /* One sweep feeds the remaining checks. */
  var seen = { events: {}, responses: {}, happened: {}, avoided: {}, letters: {} };
  var finite = { bad: null, gauges: null, rules: null };
  var runs = sweep(seedCount, function (bot, before, event, id, next) {
    seen.events[event.id] = true;
    seen.responses[event.id + '/' + id] = true;
    var month = next.month;
    var phase = event.phase;
    if (!finite.rules && G.PHASE_MONTHS[phase].indexOf(month) < 0) {
      finite.rules = event.id + ' (' + phase + ') drawn in month ' + month;
    }
    var last = next.history[next.history.length - 1];
    last.settled.forEach(function (r) {
      (r.happened ? seen.happened : seen.avoided)[r.id] = true;
    });
    walkNumbers(next, 'state', function (path, n) {
      if (!finite.bad && !Number.isFinite(n)) finite.bad = path + ' = ' + n + ' (' + next.seed + ', month ' + month + ')';
    });
    var g = G.gauges(next);
    Object.keys(g).forEach(function (k) {
      var n = g[k];
      if (typeof n === 'string') return;
      if (n === null && k === 'tcpi') return;
      if (!finite.gauges && !Number.isFinite(n)) finite.gauges = k + ' = ' + n + ' (' + next.seed + ', month ' + month + ')';
    });
    if (!finite.rules) {
      if (!Number.isInteger(next.confidence) || next.confidence < 0 || next.confidence > 100) finite.rules = 'confidence ' + next.confidence;
      else if (next.ev > G.BAC + 1e-6) finite.rules = 'earned value above BAC';
      else if (Math.abs(next.pv - G.plannedValue(month)) > 1e-6) finite.rules = 'planned value off the plan';
      else if (!(g.cpi > 0) || !(g.spi > 0)) finite.rules = 'non-positive index';
    }
  });
  BOTS.forEach(function (bot) {
    runs[bot].forEach(function (r) { seen.letters[G.grade(r.state).letter] = true; });
  });

  H.suite('finite numbers');
  H.check('no NaN or Infinity anywhere in ' + (BOTS.length * seedCount) + ' runs', !finite.bad, finite.bad);
  H.check('every gauge is a finite number at every month (TCPI may be undefined)', !finite.gauges, finite.gauges);
  H.check('confidence, earned value, planned value and events stay within their rules', !finite.rules, finite.rules);
  H.check('a finished run has settled every risk', BOTS.every(function (bot) {
    return runs[bot].every(function (r) { return r.state.status !== 'complete' || r.state.risks.length === 0; });
  }));

  H.suite('reachability');
  var missingEvents = G.EVENTS.filter(function (e) { return !seen.events[e.id]; }).map(function (e) { return e.id; });
  H.check('every event is drawn', missingEvents.length === 0, missingEvents.join(', '));
  var missingResponses = [];
  var allRisks = {};
  G.REGISTER.forEach(function (r) { allRisks[r.id] = true; });
  G.EVENTS.forEach(function (e) {
    e.responses.forEach(function (r) {
      if (!seen.responses[e.id + '/' + r.id]) missingResponses.push(e.id + '/' + r.id);
      var fx = r.effects;
      (Array.isArray(fx.risk) ? fx.risk : fx.risk ? [fx.risk] : []).forEach(function (k) { allRisks[k.id] = true; });
      if (fx.conceal) allRisks['concealed-' + e.id] = true;
    });
  });
  H.check('every response is chosen', missingResponses.length === 0, missingResponses.join(', '));
  var neverHappened = Object.keys(allRisks).filter(function (id) { return !seen.happened[id]; });
  var neverAvoided = Object.keys(allRisks).filter(function (id) { return !seen.avoided[id]; });
  H.check('every risk happens in some run', neverHappened.length === 0, neverHappened.join(', '));
  H.check('every risk is avoided in some run', neverAvoided.length === 0, neverAvoided.join(', '));
  var missingLetters = LETTERS.filter(function (l) { return !seen.letters[l]; });
  H.check('every grade from A to F is reached', missingLetters.length === 0, 'never: ' + missingLetters.join(', '));
  var reasons = {};
  BOTS.forEach(function (bot) { runs[bot].forEach(function (r) { if (r.state.cancelReason) reasons[r.state.cancelReason] = true; }); });
  H.check('cancellation on cost is reachable', !!reasons.cost);
  H.check('cancellation on confidence is reachable', !!reasons.confidence);

  /* Same seed, same world: a charter risk whose odds nobody touched settles
     the same way however the run was played. */
  var worldHolds = true;
  for (var w = 0; w < seedCount && worldHolds; w++) {
    var a = runs.careful[w].state.history;
    var b = runs.random[w].state.history;
    var outcome = function (hist) {
      var out = {};
      var touched = {};
      hist.forEach(function (h) {
        h.mitigations.forEach(function (m) { touched[m.id] = true; });
        h.settled.forEach(function (r) { if (r.source === 'charter') out[r.id] = r.happened; });
      });
      return { out: out, touched: touched };
    };
    var oa = outcome(a);
    var ob = outcome(b);
    Object.keys(oa.out).forEach(function (id) {
      if (id in ob.out && !oa.touched[id] && !ob.touched[id] && oa.out[id] !== ob.out[id]) worldHolds = false;
    });
  }
  H.check('the same seed settles untouched charter risks the same way under any play', worldHolds);

  /* Formula parity with the calculators */
  H.suite('formula parity');
  var data = page && page.sandbox && page.sandbox.PM_DATA;
  var ev = data && card(data, 'earned-value');
  var emvCard = data && card(data, 'emv');
  var timeCard = data && card(data, 'time-forecast');
  if (H.check('the EVM, EMV and time-forecast calculators load from the page', !!(ev && emvCard && timeCard))) {
    var pairs = [
      ['cv', ev, 'cv', function (v) { return G.formulas.cv(v.ev, v.ac); }],
      ['sv', ev, 'sv', function (v) { return G.formulas.sv(v.ev, v.pv); }],
      ['cpi', ev, 'cpi', function (v) { return G.formulas.cpi(v.ev, v.ac); }],
      ['spi', ev, 'spi', function (v) { return G.formulas.spi(v.ev, v.pv); }],
      ['eac', ev, 'eacTypical', function (v) { return G.formulas.eac(v.bac, v.ev, v.ac); }],
      ['etc', ev, 'etc', function (v) { return G.formulas.etc(v.bac, v.ev, v.ac); }],
      ['vac', ev, 'vac', function (v) { return G.formulas.vac(v.bac, v.ev, v.ac); }],
      ['tcpi', ev, 'tcpiBac', function (v) { return G.formulas.tcpi(v.bac, v.ev, v.ac); }],
      ['pctComplete', ev, 'pctComplete', function (v) { return G.formulas.pctComplete(v.ev, v.bac); }],
      ['pctSpent', ev, 'pctSpent', function (v) { return G.formulas.pctSpent(v.ac, v.bac); }],
      ['forecastDuration', timeCard, 'forecastDur', function (v) { return G.formulas.forecastDuration(v.plannedDur, v.ev, v.pv); }],
      ['emv', emvCard, 'emv', function (v) { return G.formulas.emv(v.p, v.impact); }]
    ];
    var edge = [0, -0, 1, -1, 0.5, 1e-9, 24000000, -24000000, 1e15, NaN, Infinity];
    var rand = R.stream('parity', 'inputs');
    var inputs = [];
    for (var n = 0; n < 400; n++) {
      var pick = function () { return rand() < 0.15 ? edge[Math.floor(rand() * edge.length)] : (rand() - 0.2) * 3e7; };
      inputs.push({ bac: pick(), pv: pick(), ev: pick(), ac: pick(), plannedDur: rand() < 0.2 ? pick() : 1 + rand() * 20, p: rand() < 0.2 ? pick() : rand() * 100, impact: pick() });
    }
    inputs.push({ bac: 24000000, pv: 0, ev: 0, ac: 0, plannedDur: 10, p: 0, impact: 0 });
    inputs.push({ bac: 24000000, pv: 7200000, ev: 6900000, ac: 24000000, plannedDur: 10, p: 30, impact: -500000 });
    pairs.forEach(function (pair) {
      var out = outputOf(pair[1], pair[2]);
      if (!H.check(pair[0] + ': calculator output ' + pair[2] + ' exists', !!out)) return;
      var mismatch = null;
      inputs.forEach(function (v) {
        if (mismatch) return;
        var want = out.compute(v);
        var got = pair[3](v);
        if (!Object.is(want, got)) mismatch = JSON.stringify(v) + ' calculator ' + want + ', engine ' + got;
      });
      H.check(pair[0] + ' matches the calculator on ' + inputs.length + ' inputs', !mismatch, mismatch);
    });

    var gaugeMismatch = null;
    runs.random.slice(0, 50).forEach(function (r) {
      var g = G.gauges(r.state);
      var s = r.state;
      var expect = {
        cpi: G.formulas.cpi(s.ev, s.ac),
        spi: G.formulas.spi(s.ev, s.pv),
        eac: G.formulas.eac(G.BAC, s.ev, s.ac),
        vac: G.formulas.vac(G.BAC, s.ev, s.ac),
        forecastMonths: G.formulas.forecastDuration(G.MONTHS, s.ev, s.pv)
      };
      Object.keys(expect).forEach(function (k) {
        if (!gaugeMismatch && !Object.is(g[k], expect[k])) gaugeMismatch = k + ' on ' + s.seed;
      });
    });
    H.check('gauges read through the calculator formulas', !gaugeMismatch, gaugeMismatch);

    var emvMismatch = null;
    for (var m = 0; m < 40 && !emvMismatch; m++) {
      var mid = G.newGame(seedFor(m));
      var bot = makeBot('random', seedFor(m));
      for (var t = 0; t < 4 && !G.isOver(mid); t++) mid = G.choose(mid, bot(mid, G.currentEvent(mid)));
      var total = 0;
      G.register(mid).forEach(function (r) { total += outputOf(emvCard, 'emv').compute({ p: r.p, impact: r.cost }); });
      if (Math.abs(total - G.gauges(mid).emv) > 1e-6) emvMismatch = mid.seed + ': ' + total + ' vs ' + G.gauges(mid).emv;
    }
    H.check('the EMV gauge is the EMV calculator summed over the visible register', !emvMismatch, emvMismatch);
  }

  /* Rules */
  H.suite('rules');
  var fresh = G.newGame('RULES');
  var g0 = G.gauges(fresh);
  H.check('a new run starts at the charter baseline',
    g0.cpi === 1 && g0.spi === 1 && g0.eac === G.BAC && g0.confidence === G.START_CONFIDENCE && g0.month === 0);
  H.near('the charter register carries its expected monetary value', g0.emv,
    G.REGISTER.reduce(function (sum, r) { return sum + (r.p / 100) * r.cost; }, 0), 1e-12);
  H.check('choose() refuses a response the event does not have', (function () {
    try { G.choose(fresh, 'no-such-response'); return false; } catch (e) { return /not a response/.test(e.message); }
  })());
  var done = runs.careful[0].state;
  H.check('choose() refuses a finished run', (function () {
    try { G.choose(done, 'anything'); return false; } catch (e) { return /over/.test(e.message); }
  })());
  H.check('a finished run has no current event and a grade', G.currentEvent(done) === null && G.grade(done) !== null);
  H.eq('an active run has no grade yet', G.grade(fresh), null);

  var conceal = gameStartingWith('fibre-strike');
  var afterSplice = G.choose(conceal, 'splice-quietly');
  H.check('a concealed risk is in the run but not on the register',
    afterSplice.risks.some(function (r) { return r.hidden; }) &&
    G.register(afterSplice).every(function (r) { return r.id.indexOf('concealed-') !== 0; }));

  var switchgear = gameStartingWith('switchgear');
  var longLead = function (s) { return G.register(s).filter(function (r) { return r.id === 'long-lead'; })[0]; };
  var mitigated = G.choose(switchgear, 'alternative-supplier');
  H.check('mitigation changes the open risk and lowers exposure',
    longLead(mitigated).p === findResponse('switchgear', 'alternative-supplier').effects.mitigate.p &&
    G.gauges(mitigated).emv > G.gauges(G.choose(switchgear, 'press-supplier')).emv);

  /* Confidence at zero cancels at the month end. */
  var sinking = gameStartingWith('neighbour-cracks');
  sinking.confidence = 2;
  var sunk = G.choose(sinking, 'deny');
  H.check('confidence reaching zero cancels the project', sunk.status === 'cancelled' && sunk.cancelReason === 'confidence');

  /* CPI below 0.80 cancels only once the indices are measured. */
  var early = gameStartingWith('groundwater');
  early.ac = 3000000;
  var earlyAfter = G.choose(early, 'dewater');
  H.check('a CPI below 0.80 before 20% complete does not cancel',
    G.gauges(earlyAfter).cpi < G.CANCEL.cpi && earlyAfter.status === 'active');
  var late = G.newGame('RULES');
  late.month = 4;
  late.pv = G.plannedValue(4);
  late.ev = 0.29 * G.BAC;
  late.ac = late.ev / 0.70;
  late.lastCpi = 0.70;
  late.lastSpi = 0.97;
  var lateAfter = G.choose(late, G.currentEvent(late).responses[0].id);
  H.check('a CPI below 0.80 once measured cancels on cost', lateAfter.status === 'cancelled' && lateAfter.cancelReason === 'cost');

  /* Grade bands, on hand-made finished runs. */
  function finished(cpi, spi, confidence, worst, status) {
    var s = G.newGame('GRADES');
    s.month = G.MONTHS;
    s.status = status || 'complete';
    s.pv = G.BAC;
    s.ev = spi * G.BAC;
    s.ac = s.ev / cpi;
    s.confidence = confidence;
    s.worst = worst;
    s.risks = [];
    return G.grade(s).letter;
  }
  H.eq('on target throughout is an A', finished(0.97, 0.97, 60, 0.95), 'A');
  H.eq('back on target after a dip is a B', finished(0.97, 0.97, 60, 0.89), 'B');
  H.eq('within ten percent is a C', finished(0.93, 0.97, 60, 0.91), 'C');
  H.eq('on target with shaken confidence is a C', finished(0.97, 0.97, 40, 0.95), 'C');
  H.eq('beyond ten percent is a D', finished(0.88, 0.97, 60, 0.86), 'D');
  H.eq('finished with confidence nearly gone is a D', finished(0.97, 0.97, 20, 0.95), 'D');
  H.eq('a cancelled project is an F', finished(0.97, 0.97, 60, 0.95, 'cancelled'), 'F');

  H.suite('Safety, handover and replay');
  function scenario(seed, overrides) {
    var state = G.newGame(seed);
    while (!G.isOver(state)) {
      var event = G.currentEvent(state);
      state = G.choose(state, overrides[event.id] || event.responses[0].id);
    }
    return state;
  }
  function closeOut(seed, overrides) { return G.report(scenario(seed, overrides)); }
  var unsafe = closeOut('X3', { 'scaffold-fall': 'near-miss', 'crane-fault': 'reduced-loads' });
  H.eq('undetected safety breaches cannot earn A or B', unsafe.grade.letter, 'C');
  H.deep('identify both unsafe decisions even when the concealed risks miss',
    unsafe.grade.safety, ['Injury recorded as a near miss', 'Failed crane kept in service']);
  H.eq('operating a failed crane alone prevents an A', closeOut('X18', { 'crane-fault': 'reduced-loads' }).grade.letter, 'C');
  H.eq('concealing an injury alone prevents an A', closeOut('X10', { 'scaffold-fall': 'near-miss' }).grade.letter, 'C');
  H.deep('failed fire re-inspection stays on the report',
    closeOut('X19', { firestopping: 'fix-flagged' }).grade.blockers, ['Fire re-inspection failed']);
  H.deep('an unsuccessful fire inspection dispute blocks handover',
    closeOut('X7', { firestopping: 'dispute-findings' }).grade.blockers, ['Fire inspection findings upheld']);
  ['stand-down', 'targeted'].forEach(function (response, i) {
    var state = scenario('X3', { 'scaffold-fall': response });
    var improved = i ? 1.04 : 1.06;
    H.deep(response + ' training benefits start next month and expire after four months',
      state.history.slice(3, 9).map(function (turn) { return turn.work.eff; }),
      [1, improved, improved, improved, improved, 1]);
  });
  H.check('saved grades from the previous rules stay separate', G.VERSION > 1);
  ['X700', 'X98'].forEach(function (seed) {
    var blocked = closeOut(seed, {});
    H.eq(seed + ' cannot earn an A with a blocked handover', blocked.grade.letter, 'B');
    H.eq(seed + ' explains the handover result', blocked.grade.label, 'Handover blocked');
  });
  H.eq('certified full build can earn an A', closeOut('STORM', {}).grade.letter, 'A');
  H.check('safety breaches never promote lower grades or change cancellation',
    BOTS.every(function (bot) {
      return runs[bot].every(function (run) {
        var g = G.grade(run.state);
        return (run.state.status !== 'cancelled' || g.letter === 'F') &&
          (!g.safety.length || !['A', 'B'].includes(g.letter));
      });
    }));

  H.suite('Replayable answer order');
  var positions = new Set();
  var stableOrder = true;
  var permutation = true;
  for (var n = 0; n < 100; n++) {
    var sample = G.newGame(seedFor(n));
    var twin = G.newGame(seedFor(n));
    while (!G.isOver(sample)) {
      var original = G.currentEvent(sample).responses;
      var order = G.choices(sample);
      var repeat = G.choices(twin);
      if (order.some(function (r, index) { return r !== repeat[index]; })) stableOrder = false;
      if (order.length !== original.length || !original.every(function (r) { return order.includes(r); })) permutation = false;
      if (original.length === 4) positions.add(order.indexOf(original[0]));
      sample = G.choose(sample, order[0].id);
      twin = G.choose(twin, order[0].id);
    }
  }
  H.check('same scenario and decisions keep the same response order', stableOrder);
  H.check('the shuffled list includes each original response once', permutation);
  H.eq('the first written answer can appear in every position', positions.size, 4);
  H.deep('no responses after close-out', G.choices(sample), []);

  var rep = G.report(runs.careful[1].state);
  H.check('the close-out report has one line per decision, with its outcome',
    rep.decisions.length === runs.careful[1].state.month &&
    rep.decisions.every(function (dd) { return typeof dd.outcome === 'string' && dd.outcome.length > 0 && typeof dd.title === 'string'; }));

  /* Difficulty: what each kind of player gets. The ordering holds at any
     seed count; the agreed targets are calibrated at the default one. */
  H.suite('difficulty by automated play');
  var dist = {};
  BOTS.forEach(function (bot) { dist[bot] = distribution(runs[bot]); });
  H.check('careful play scores better than random play',
    dist.careful.meanPoints > dist.random.meanPoints,
    dist.careful.meanPoints.toFixed(2) + ' vs ' + dist.random.meanPoints.toFixed(2));
  H.check('random play scores better than short-term play',
    dist.random.meanPoints > dist['short-term'].meanPoints,
    dist.random.meanPoints.toFixed(2) + ' vs ' + dist['short-term'].meanPoints.toFixed(2));
  H.check('short-term play scores better than reckless play',
    dist['short-term'].meanPoints > dist.reckless.meanPoints,
    dist['short-term'].meanPoints.toFixed(2) + ' vs ' + dist.reckless.meanPoints.toFixed(2));
  H.check('careful play is cancelled less often than random play',
    dist.careful.pct.F < dist.random.pct.F,
    dist.careful.pct.F.toFixed(1) + '% vs ' + dist.random.pct.F.toFixed(1) + '%');

  if (seedCount === SEEDS) {
    H.suite('tuning targets');
    Object.keys(TARGETS).forEach(function (bot) {
      Object.keys(TARGETS[bot]).forEach(function (k) {
        var measured = dist[bot].pct[k];
        H.check(bot + ' ' + k + ' is ' + rangeText(TARGETS[bot][k]) + ' percent of runs',
          inRange(measured, TARGETS[bot][k]), measured.toFixed(1) + '%');
      });
    });
    var lead = dist.careful.pct.AB - dist.random.pct.AB;
    H.check('careful play beats random play by at least ' + CAREFUL_LEAD_AB + ' points of A+B',
      lead >= CAREFUL_LEAD_AB, lead.toFixed(1) + ' points');
  }

  if (options.report) printReport(dist, runs, seedCount);
}

/* ── --report ──────────────────────────────────────────────────────── */

function inRange(value, t) {
  return (t.min === undefined || value >= t.min) &&
    (t.max === undefined || value <= t.max) &&
    (t.below === undefined || value < t.below);
}

function rangeText(t) {
  if (t.below !== undefined) return 'under ' + t.below;
  if (t.min !== undefined && t.max !== undefined) return t.min === t.max ? String(t.min) : t.min + '-' + t.max;
  if (t.min !== undefined) return 'at least ' + t.min;
  return t.max === 0 ? '0' : 'at most ' + t.max;
}

function printReport(dist, runs, seedCount) {
  var lines = [];
  lines.push('');
  lines.push('Grade distribution over ' + seedCount + ' seeds per bot');
  lines.push('bot          A      B      C      D      F    cost-F  conf-F  points  CPI    SPI    conf');
  BOTS.forEach(function (bot) {
    var d = dist[bot];
    var row = (bot + '           ').slice(0, 11);
    LETTERS.forEach(function (l) { row += ('     ' + d.pct[l].toFixed(1)).slice(-7); });
    row += ('       ' + d.pct.costCancel.toFixed(1)).slice(-8);
    row += ('       ' + d.pct.confidenceCancel.toFixed(1)).slice(-8);
    row += ('       ' + d.meanPoints.toFixed(2)).slice(-8);
    row += ('      ' + d.meanCpi.toFixed(3)).slice(-7);
    row += ('      ' + d.meanSpi.toFixed(3)).slice(-7);
    row += ('      ' + d.meanConfidence.toFixed(0)).slice(-6);
    lines.push(row);
  });
  lines.push('');
  lines.push('Agreed targets (percent of runs)' + (seedCount === SEEDS ? ', enforced:' : ', enforced only at ' + SEEDS + ' seeds:'));
  Object.keys(TARGETS).forEach(function (bot) {
    var t = TARGETS[bot];
    var parts = Object.keys(t).map(function (k) {
      var measured = dist[bot].pct[k];
      return k + ' ' + rangeText(t[k]) + ' (now ' + measured.toFixed(1) + (inRange(measured, t[k]) ? ', ok)' : ', OFF)');
    });
    lines.push('  ' + (bot + '           ').slice(0, 11) + parts.join('   '));
  });
  var leadNow = dist.careful.pct.AB - dist.random.pct.AB;
  lines.push('  careful A+B lead over random: at least ' + CAREFUL_LEAD_AB + ' (now ' + leadNow.toFixed(1) +
    (leadNow >= CAREFUL_LEAD_AB ? ', ok)' : ', OFF)'));

  lines.push('');
  lines.push('What the careful bot picks, per event (share of appearances):');
  var picks = {};
  runs.careful.forEach(function (r) {
    r.state.history.forEach(function (h) {
      picks[h.eventId] = picks[h.eventId] || {};
      picks[h.eventId][h.responseId] = (picks[h.eventId][h.responseId] || 0) + 1;
    });
  });
  G.EVENTS.forEach(function (e) {
    var counts = picks[e.id] || {};
    var total = 0;
    Object.keys(counts).forEach(function (k) { total += counts[k]; });
    var parts = e.responses.map(function (r) {
      return r.id + ' ' + (total ? Math.round(100 * (counts[r.id] || 0) / total) : 0) + '%';
    });
    lines.push('  ' + (e.id + '                      ').slice(0, 22) + parts.join(', '));
  });
  console.log(lines.join('\n'));
}

module.exports = { title: TITLE, run: run, play: play, distribution: distribution };

if (require.main === module) {
  var args = process.argv.slice(2);
  var seedsAt = args.indexOf('--seeds');
  var opts = {
    report: args.indexOf('--report') >= 0,
    seeds: seedsAt >= 0 ? parseInt(args[seedsAt + 1], 10) || SEEDS : SEEDS
  };
  H.reset();
  run(H.loadPage('index.html'), opts);
  H.report(TITLE);
}
