/* Hold the Line — the simulation engine.

   A pure, DOM-free model of a ten-month build. A run is a plain object; every
   function that changes it returns a new one and leaves the old one alone, so
   the page can keep history, and the tests can replay any run from its seed
   and its list of choices.

   One month, in order:
     1. the player's response applies: direct cost, confidence, work-rate and
        cost-efficiency modifiers, new risks, mitigations, concealments
     2. risks due this month settle; a hit costs money and confidence and
        slows this month's work
     3. the month's work is measured: earned value from the planned value and
        the work rate; actual cost from that work, its efficiency, and the
        time-related site costs that run whether or not work gets done
     4. conditional risks (`when`) settle against the new figures
     5. stakeholder confidence follows the CPI/SPI trend and level, once the
        project is far enough along for the indices to mean something
     6. the sponsor cancels on CPI below 0.80 or confidence at zero

   The EVM and EMV arithmetic copies the site's calculators expression for
   expression (see `formulas`); tests/game.js holds the two to parity against
   the live PM_DATA definitions, so a change to either side fails the suite.

   No DOM and no dependencies. Loads as CommonJS under Node, and as the global
   PM_GAME anywhere else, after PM_GAME_RNG and PM_GAME_EVENTS. */

(function (root, factory) {
  'use strict';
  var cjs = typeof module === 'object' && module && module.exports && typeof require === 'function';
  var api = cjs
    ? factory(require('./rng.js'), require('./events.js'))
    : factory(root.PM_GAME_RNG, root.PM_GAME_EVENTS);
  if (cjs) module.exports = api;
  else root.PM_GAME = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RNG, DECK) {
  'use strict';

  if (!RNG || !DECK) throw new Error('PM_GAME needs PM_GAME_RNG and PM_GAME_EVENTS loaded first.');

  /* ── Constants ─────────────────────────────────────────────────────── */

  var VERSION = 2;
  var BAC = 24_000_000;
  var MONTHS = 10;

  /* Cumulative planned value as a share of BAC: an S-curve, slow through
     the groundworks, fastest through frame and envelope, easing into
     commissioning. Monthly shares: 4 6 9 11 12 13 13 12 11 9. */
  var PLAN = [0.04, 0.10, 0.19, 0.30, 0.42, 0.55, 0.68, 0.80, 0.91, 1.00];

  var PHASES = ['early', 'mid', 'late'];
  var PHASE_MONTHS = { early: [1, 2, 3], mid: [4, 5, 6, 7], late: [8, 9, 10] };

  var START_CONFIDENCE = 70;

  /* The share of each month's planned cost that is time-related (site
     management, cranes, hoarding, insurance). It is spent by the calendar,
     so lost progress costs money as well as time. */
  var FIXED_SHARE = 0.12;

  /* Month-to-month wobble on earned value and actual cost, as +/- fractions. */
  var NOISE = { ev: 0.03, ac: 0.02 };

  /* Work rate and cost efficiency never leave these bands, however many
     modifiers stack. */
  var LIMITS = { pace: [0.3, 1.5], eff: [0.6, 1.4] };

  /* Cumulative indices swing wildly while little work is done, and settle
     once about a fifth of the work is complete. Before that point the
     sponsor does not cancel on CPI, confidence ignores the indices, and the
     grade's "stayed on target" test does not look. */
  var MEASURED_FROM = 0.20;

  var CANCEL = { cpi: 0.80, confidence: 0 };

  /* Monthly confidence drift once measured. Trend: change in cumulative CPI
     and SPI since last month, weighted, rounded and capped. Level: points
     lost per index below each band, plus one when both are healthy. */
  var TREND = { cpiWeight: 100, spiWeight: 80, cap: 4 };
  var LEVEL = [
    { below: 0.85, points: -4 },
    { below: 0.90, points: -2 },
    { below: 0.95, points: -1 }
  ];
  var LEVEL_BONUS = { atLeast: 0.98, points: 1 };

  /* Close-out grade. `target` applies to the final CPI and SPI; `dip` is how
     low either may fall at a month end (once measured) and still count as
     having stayed on target. An A also needs the sponsor's clear confidence
     (`confidenceTarget`), so honest play earns it and a lucky gamble does
     not; a C still needs some (`confidenceStrained`). The figures are tuned
     against the bot targets in tests/game.js. */
  var GRADE = {
    target: 0.95,
    dip: 0.92,
    strained: 0.90,
    confidenceTarget: 60,
    confidenceStrained: 25
  };
  var GRADE_LABELS = { A: 'On target', B: 'Recovered', C: 'Strained', D: 'Troubled', F: 'Cancelled' };

  /* ── Calculator formulas ───────────────────────────────────────────── */

  function ok() {
    for (var i = 0; i < arguments.length; i++) {
      if (!Number.isFinite(arguments[i])) return false;
    }
    return true;
  }

  /* Each line copies the compute function of the calculator named beside
     it, guards included, so the game and the desk can never disagree. */
  var formulas = {
    cv: function (ev, ac) { return ok(ev, ac) ? ev - ac : null; },                                   // earned-value / cv
    sv: function (ev, pv) { return ok(ev, pv) ? ev - pv : null; },                                   // earned-value / sv
    cpi: function (ev, ac) { return ok(ev, ac) && ac !== 0 ? ev / ac : null; },                      // earned-value / cpi
    spi: function (ev, pv) { return ok(ev, pv) && pv !== 0 ? ev / pv : null; },                      // earned-value / spi
    eac: function (bac, ev, ac) { return ok(bac, ev, ac) && ev !== 0 ? bac / (ev / ac) : null; },    // earned-value / eacTypical
    etc: function (bac, ev, ac) { return ok(bac, ev, ac) && ev !== 0 ? bac / (ev / ac) - ac : null; }, // earned-value / etc
    vac: function (bac, ev, ac) { return ok(bac, ev, ac) && ev !== 0 ? bac - bac / (ev / ac) : null; }, // earned-value / vac
    tcpi: function (bac, ev, ac) { return ok(bac, ev, ac) && (bac - ac) !== 0 ? (bac - ev) / (bac - ac) : null; }, // earned-value / tcpiBac
    pctComplete: function (ev, bac) { return ok(ev, bac) && bac !== 0 ? (ev / bac) * 100 : null; },  // earned-value / pctComplete
    pctSpent: function (ac, bac) { return ok(ac, bac) && bac !== 0 ? (ac / bac) * 100 : null; },     // earned-value / pctSpent
    forecastDuration: function (plannedDur, ev, pv) {                                                // time-forecast / forecastDur
      return ok(plannedDur, ev, pv) && ev !== 0 ? plannedDur / (ev / pv) : null;
    },
    emv: function (p, impact) { return ok(p, impact) ? (p / 100) * impact : null; }                  // emv / emv
  };

  /* ── The deck ──────────────────────────────────────────────────────── */

  var EVENTS = DECK.EVENTS;
  var REGISTER = DECK.REGISTER;
  var EVENT_BY_ID = {};
  EVENTS.forEach(function (e) { EVENT_BY_ID[e.id] = e; });

  function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      Object.keys(o).forEach(function (k) { deepFreeze(o[k]); });
    }
    return o;
  }
  deepFreeze(DECK);

  /* ── Small helpers ─────────────────────────────────────────────────── */

  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }

  /* Math.round(-0.4) is -0, which survives arithmetic but not JSON. */
  function roundInt(x) { return Math.round(x) || 0; }

  function clampConfidence(x) { return clamp(roundInt(x), 0, 100); }

  function toList(x) { return x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]; }

  function plannedValue(month) {
    return month <= 0 ? 0 : BAC * PLAN[Math.min(month, MONTHS) - 1];
  }

  function plannedIncrement(month) {
    if (month < 1 || month > MONTHS) return 0;
    return plannedValue(month) - plannedValue(month - 1);
  }

  function lastMonthOf(phase) {
    var months = PHASE_MONTHS[phase];
    return months[months.length - 1];
  }

  /* ── State ─────────────────────────────────────────────────────────── */

  function makeRisk(def, month, source, hidden) {
    var due = def.at !== undefined ? def.at : month + (def.in || 0);
    return {
      id: def.id,
      name: def.name,
      p: def.p,
      cost: def.cost || 0,
      pace: def.pace ? { by: def.pace.by, months: def.pace.months } : null,
      conf: def.conf || 0,
      due: clamp(due, Math.max(month, 1), MONTHS),
      when: def.when || null,
      hidden: hidden,
      source: source
    };
  }

  function newGame(seedInput) {
    var seed = RNG.normalizeSeed(seedInput);
    if (!seed) throw new TypeError('A seed needs at least one letter or digit.');
    var rand = RNG.stream(seed, 'deck');
    var deck = [];
    PHASES.forEach(function (phase) {
      var pool = EVENTS.filter(function (e) { return e.phase === phase; })
        .map(function (e) { return e.id; });
      deck = deck.concat(RNG.shuffle(pool, rand).slice(0, PHASE_MONTHS[phase].length));
    });
    return {
      version: VERSION,
      seed: seed,
      month: 0,
      status: 'active',
      cancelReason: null,
      deck: deck,
      pv: 0,
      ev: 0,
      ac: 0,
      confidence: START_CONFIDENCE,
      mods: [],
      risks: REGISTER.map(function (r) { return makeRisk(r, 0, 'charter', false); }),
      lastCpi: null,
      lastSpi: null,
      worst: null,
      lowestConfidence: START_CONFIDENCE,
      history: []
    };
  }

  /* History entries and modifiers are never changed once written, so they
     are shared; risks can be mitigated, so each is copied. */
  function cloneState(st) {
    var c = {};
    Object.keys(st).forEach(function (k) { c[k] = st[k]; });
    c.mods = st.mods.slice();
    c.risks = st.risks.map(function (r) { return Object.assign({}, r); });
    c.history = st.history.slice();
    return c;
  }

  function addMod(s, kind, spec, month) {
    if (!spec) return;
    var start = month + (spec.from || 0);
    s.mods.push({ kind: kind, by: spec.by, start: start, end: start + spec.months - 1 });
  }

  function effective(s, kind, month) {
    var sum = 0;
    s.mods.forEach(function (m) {
      if (m.kind === kind && m.start <= month && month <= m.end) sum += m.by;
    });
    return clamp(1 + sum, LIMITS[kind][0], LIMITS[kind][1]);
  }

  function indices(s) {
    return { cpi: formulas.cpi(s.ev, s.ac), spi: formulas.spi(s.ev, s.pv) };
  }

  function conditionHolds(s, when) {
    var x = indices(s);
    if (when === 'behind') return x.spi < 1;
    if (when === 'over') return x.cpi < 1;
    return true;
  }

  /* Settle the risks due this month: the unconditional ones before the
     month's work is measured, the conditional ones after. */
  function settle(s, month, conditional) {
    var keep = [];
    var log = [];
    s.risks.forEach(function (r) {
      if (r.due !== month || Boolean(r.when) !== conditional) {
        keep.push(r);
        return;
      }
      var roll = RNG.draw(s.seed, 'risk:' + r.id);
      var happened = (!r.when || conditionHolds(s, r.when)) && roll < r.p / 100;
      if (happened) {
        s.ac -= r.cost; /* threats carry negative cost, so this adds to AC */
        s.confidence = clampConfidence(s.confidence + r.conf);
        if (r.pace) addMod(s, 'pace', r.pace, month);
      }
      log.push({
        id: r.id,
        name: r.name,
        source: r.source,
        hidden: r.hidden,
        happened: happened,
        cost: happened ? r.cost : 0,
        conf: happened ? r.conf : 0
      });
    });
    s.risks = keep;
    return log;
  }

  function levelPoints(index) {
    for (var i = 0; i < LEVEL.length; i++) {
      if (index < LEVEL[i].below) return LEVEL[i].points;
    }
    return 0;
  }

  function snapshot(s) {
    var g = gauges(s);
    return { pv: g.pv, ev: g.ev, ac: g.ac, cpi: g.cpi, spi: g.spi, emv: g.emv, confidence: g.confidence };
  }

  function currentEvent(s) {
    if (s.status !== 'active') return null;
    return EVENT_BY_ID[s.deck[s.month]] || null;
  }

  // Keep the authored deck stable for simulations. Display order draws from
  // a separate stream so it never consumes a weather or incident draw.
  function choices(state) {
    var event = currentEvent(state);
    return event ? RNG.shuffle(event.responses, RNG.stream(state.seed, 'responses:' + event.id)) : [];
  }

  function choose(state, responseId) {
    var event = currentEvent(state);
    if (!event) throw new Error('This run is over; there is no decision to make.');
    var response = null;
    event.responses.forEach(function (r) { if (r.id === responseId) response = r; });
    if (!response) throw new Error('"' + responseId + '" is not a response to "' + event.id + '".');

    var s = cloneState(state);
    var month = s.month + 1;
    var before = snapshot(state);
    var fx = response.effects || {};
    var confStart = s.confidence;

    /* 1. the response */
    var direct = fx.cost || 0;
    s.ac += direct;
    s.confidence = clampConfidence(s.confidence + (fx.conf || 0));
    var confAfterResponse = s.confidence;
    addMod(s, 'pace', fx.pace, month);
    addMod(s, 'eff', fx.eff, month);
    toList(fx.risk).forEach(function (def) { s.risks.push(makeRisk(def, month, event.id, false)); });
    if (fx.conceal) {
      s.risks.push(makeRisk(Object.assign({ id: 'concealed-' + event.id }, fx.conceal), month, event.id, true));
    }
    var mitigations = toList(fx.mitigate).map(function (m) {
      var target = null;
      s.risks.forEach(function (r) { if (r.id === m.id) target = r; });
      if (target) {
        if (m.p !== undefined) target.p = m.p;
        if (m.cost !== undefined) target.cost = m.cost;
        if (m.pace !== undefined) target.pace = m.pace ? { by: m.pace.by, months: m.pace.months } : null;
      }
      return { id: m.id, applied: Boolean(target) };
    });

    /* 2. unconditional risks due this month */
    var settled = settle(s, month, false);

    /* 3. the month's work */
    var dPv = plannedIncrement(month);
    var pace = effective(s, 'pace', month);
    var eff = effective(s, 'eff', month);
    var noiseEv = 1 + (RNG.draw(s.seed, 'noise:ev:' + month) * 2 - 1) * NOISE.ev;
    var noiseAc = 1 + (RNG.draw(s.seed, 'noise:ac:' + month) * 2 - 1) * NOISE.ac;
    var remaining = BAC - s.ev;
    var dEv = clamp(dPv * pace * noiseEv, 0, Math.max(0, remaining));
    var timeCost = remaining > 0 ? dPv * FIXED_SHARE : 0;
    var dAc = (dEv * (1 - FIXED_SHARE) / eff + timeCost) * noiseAc;
    s.pv = plannedValue(month);
    s.ev += dEv;
    s.ac += dAc;

    /* 4. conditional risks, against the new figures */
    settled = settled.concat(settle(s, month, true));
    var confAfterRisks = s.confidence;

    /* 5. confidence follows the indices once they mean something */
    var x = indices(s);
    var measured = s.ev >= MEASURED_FROM * BAC;
    var trend = 0;
    var level = 0;
    if (measured) {
      if (s.lastCpi !== null) {
        trend = roundInt(clamp((x.cpi - s.lastCpi) * TREND.cpiWeight + (x.spi - s.lastSpi) * TREND.spiWeight,
          -TREND.cap, TREND.cap));
      }
      level = levelPoints(x.cpi) + levelPoints(x.spi) +
        (x.cpi >= LEVEL_BONUS.atLeast && x.spi >= LEVEL_BONUS.atLeast ? LEVEL_BONUS.points : 0);
      s.worst = s.worst === null ? Math.min(x.cpi, x.spi) : Math.min(s.worst, x.cpi, x.spi);
    }
    s.confidence = clampConfidence(s.confidence + trend + level);
    s.lastCpi = x.cpi;
    s.lastSpi = x.spi;
    s.lowestConfidence = Math.min(s.lowestConfidence, s.confidence);
    s.month = month;

    /* 6. the sponsor's verdict */
    if (s.confidence <= CANCEL.confidence) {
      s.status = 'cancelled';
      s.cancelReason = 'confidence';
    } else if (measured && x.cpi < CANCEL.cpi) {
      s.status = 'cancelled';
      s.cancelReason = 'cost';
    } else if (month === MONTHS) {
      s.status = 'complete';
    }

    s.history.push({
      month: month,
      eventId: event.id,
      responseId: response.id,
      cost: direct,
      mitigations: mitigations,
      settled: settled,
      work: { pv: dPv, ev: dEv, ac: dAc, pace: pace, eff: eff },
      confidence: {
        response: confAfterResponse - confStart,
        risks: confAfterRisks - confAfterResponse,
        performance: s.confidence - confAfterRisks
      },
      before: before,
      after: snapshot(s)
    });
    return s;
  }

  /* ── Reading a run ─────────────────────────────────────────────────── */

  function exposure(s) {
    var sum = 0;
    s.risks.forEach(function (r) {
      if (!r.hidden) sum += formulas.emv(r.p, r.cost);
    });
    return sum;
  }

  function gauges(s) {
    var started = s.month > 0;
    return {
      month: s.month,
      status: s.status,
      bac: BAC,
      pv: s.pv,
      ev: s.ev,
      ac: s.ac,
      cpi: started ? formulas.cpi(s.ev, s.ac) : 1,
      spi: started ? formulas.spi(s.ev, s.pv) : 1,
      cv: formulas.cv(s.ev, s.ac),
      sv: formulas.sv(s.ev, s.pv),
      eac: started ? formulas.eac(BAC, s.ev, s.ac) : BAC,
      etc: started ? formulas.etc(BAC, s.ev, s.ac) : BAC,
      vac: started ? formulas.vac(BAC, s.ev, s.ac) : 0,
      tcpi: formulas.tcpi(BAC, s.ev, s.ac),
      pctComplete: formulas.pctComplete(s.ev, BAC),
      pctSpent: formulas.pctSpent(s.ac, BAC),
      forecastMonths: started ? formulas.forecastDuration(MONTHS, s.ev, s.pv) : MONTHS,
      emv: exposure(s),
      confidence: s.confidence
    };
  }

  /* The register as the player sees it: open, visible risks. */
  function register(s) {
    return s.risks.filter(function (r) { return !r.hidden; }).map(function (r) {
      return { id: r.id, name: r.name, p: r.p, cost: r.cost, due: r.due, emv: formulas.emv(r.p, r.cost), source: r.source };
    }).sort(function (a, b) { return a.due - b.due || a.emv - b.emv; });
  }

  // Read only recorded incidents, including earlier inspections that failed.
  // An open risk or a missed draw is never evidence of a failed handover.
  var BLOCKERS = {
    'lifts-uncertified': 'Lifts uncertified',
    commissioning: 'Commissioning failed',
    'reinspection-fails': 'Fire re-inspection failed',
    'findings-upheld': 'Fire inspection findings upheld'
  };
  function handover(s) {
    var problems = [];
    s.history.forEach(function (turn) {
      turn.settled.forEach(function (risk) {
        if (risk.happened && BLOCKERS[risk.id]) problems.push(BLOCKERS[risk.id]);
      });
    });
    return problems;
  }

  // Safety is judged by the decision, independent of discovery or luck.
  function safetyBreaches(s) {
    var breaches = [];
    s.history.forEach(function (turn) {
      if (turn.eventId === 'scaffold-fall' && turn.responseId === 'near-miss') breaches.push('Injury recorded as a near miss');
      if (turn.eventId === 'crane-fault' && turn.responseId === 'reduced-loads') breaches.push('Failed crane kept in service');
    });
    return breaches;
  }

  function grade(s) {
    if (s.status === 'active') return null;
    var g = gauges(s);
    var safety = safetyBreaches(s);
    var blockers = handover(s);
    var letter;
    if (s.status === 'cancelled') {
      letter = 'F';
    } else {
      var finalIndex = Math.min(g.cpi, g.spi);
      if (!safety.length && finalIndex >= GRADE.target && s.confidence >= GRADE.confidenceTarget) {
        letter = blockers.length || (s.worst !== null && s.worst < GRADE.dip) ? 'B' : 'A';
      } else if (finalIndex >= GRADE.strained && s.confidence >= GRADE.confidenceStrained) {
        letter = 'C';
      } else {
        letter = 'D';
      }
    }
    return {
      letter: letter,
      label: letter === 'B' && blockers.length ? 'Handover blocked' : GRADE_LABELS[letter],
      safety: safety,
      blockers: blockers,
      cpi: g.cpi,
      spi: g.spi,
      confidence: s.confidence,
      worst: s.worst,
      cancelReason: s.cancelReason
    };
  }

  function report(s) {
    return {
      seed: s.seed,
      version: s.version,
      status: s.status,
      cancelReason: s.cancelReason,
      monthsRun: s.month,
      grade: grade(s),
      gauges: gauges(s),
      decisions: s.history.map(function (h) {
        var event = EVENT_BY_ID[h.eventId];
        var response = null;
        event.responses.forEach(function (r) { if (r.id === h.responseId) response = r; });
        return {
          month: h.month,
          eventId: h.eventId,
          title: event.title,
          responseId: h.responseId,
          label: response.label,
          outcome: response.outcome,
          cost: h.cost,
          settled: h.settled,
          before: h.before,
          after: h.after
        };
      }),
      openRisks: register(s)
    };
  }

  function isOver(s) { return s.status !== 'active'; }

  /* ── Deck validation ───────────────────────────────────────────────── */

  var ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  var EFFECT_KEYS = ['cost', 'pace', 'eff', 'conf', 'risk', 'mitigate', 'conceal'];
  var RISK_KEYS = ['id', 'name', 'p', 'cost', 'pace', 'conf', 'in', 'at', 'when'];
  var MOD_KEYS = ['by', 'months', 'from'];
  var MITIGATE_KEYS = ['id', 'p', 'cost', 'pace'];
  var LIMITS_TEXT = { title: 60, brief: 300, label: 90, hint: 90, outcome: 120, riskName: 90 };

  function isInt(x) { return Number.isInteger(x); }

  function unknownKeys(obj, allowed) {
    return Object.keys(obj).filter(function (k) { return allowed.indexOf(k) < 0; });
  }

  function checkText(problems, where, value, max) {
    if (typeof value !== 'string' || !value.trim()) problems.push(where + ' is missing');
    else if (value.length > max) problems.push(where + ' is ' + value.length + ' characters (limit ' + max + ')');
  }

  function checkMod(problems, where, m) {
    if (!m || typeof m !== 'object') { problems.push(where + ' must be an object'); return; }
    unknownKeys(m, MOD_KEYS).forEach(function (k) { problems.push(where + ' has unknown field ' + k); });
    if (!Number.isFinite(m.by) || m.by === 0 || Math.abs(m.by) > 0.5) problems.push(where + '.by must be a non-zero number within 0.5');
    if (!isInt(m.months) || m.months < 1 || m.months > MONTHS) problems.push(where + '.months must be a whole number of months');
    if (m.from !== undefined && (!isInt(m.from) || m.from < 0 || m.from >= MONTHS)) problems.push(where + '.from must be a whole number of months');
  }

  function checkRisk(problems, where, r, opts) {
    unknownKeys(r, RISK_KEYS).forEach(function (k) { problems.push(where + ' has unknown field ' + k); });
    if (!opts.concealed && (typeof r.id !== 'string' || !ID.test(r.id))) problems.push(where + ' needs a kebab-case id');
    if (opts.concealed && r.id !== undefined) problems.push(where + ' must not carry an id');
    checkText(problems, where + '.name', r.name, LIMITS_TEXT.riskName);
    if (!Number.isFinite(r.p) || r.p < 1 || r.p > 99) problems.push(where + '.p must be a percentage from 1 to 99');
    if (r.cost !== undefined && (!Number.isFinite(r.cost) || r.cost === 0)) problems.push(where + '.cost must be a non-zero number');
    if (r.conf !== undefined && (!isInt(r.conf) || r.conf === 0 || Math.abs(r.conf) > 40)) problems.push(where + '.conf must be a non-zero whole number within 40');
    if (r.pace !== undefined) checkMod(problems, where + '.pace', r.pace);
    if (r.cost === undefined && r.conf === undefined && r.pace === undefined) problems.push(where + ' has no impact');
    var timed = (r.in !== undefined ? 1 : 0) + (r.at !== undefined ? 1 : 0);
    if (timed !== 1) problems.push(where + ' needs exactly one of in or at');
    if (r.in !== undefined && (!isInt(r.in) || r.in < 0 || r.in >= MONTHS)) problems.push(where + '.in must be a whole number of months');
    if (r.at !== undefined && (!isInt(r.at) || r.at < 1 || r.at > MONTHS)) problems.push(where + '.at must be a month from 1 to ' + MONTHS);
    if (r.at !== undefined && opts.latestEventMonth && r.at < opts.latestEventMonth) problems.push(where + '.at is month ' + r.at + ', but its event can still happen as late as month ' + opts.latestEventMonth);
    if (opts.charter && r.in !== undefined) problems.push(where + ' must use at, not in');
    if (r.when !== undefined && r.when !== 'behind' && r.when !== 'over') problems.push(where + '.when must be behind or over');
    if (r.when !== undefined && r.pace !== undefined) problems.push(where + ' is conditional, so it cannot carry a pace hit');
  }

  /* What a response does, on separate axes where more is better. Used to
     find responses that are no better than another in any respect. */
  function profile(response) {
    var fx = response.effects || {};
    var out = { cost: -(fx.cost || 0), pace: 0, eff: 0, conf: fx.conf || 0, riskMoney: 0, riskConf: 0, riskPace: 0 };
    function modTotal(m) { return m ? m.by * m.months : 0; }
    function addRisk(r, sign) {
      var w = sign * r.p / 100;
      out.riskMoney += w * (r.cost || 0);
      out.riskConf += w * (r.conf || 0);
      out.riskPace += w * modTotal(r.pace);
    }
    out.pace += modTotal(fx.pace);
    out.eff += modTotal(fx.eff);
    toList(fx.risk).forEach(function (r) { addRisk(r, 1); });
    if (fx.conceal) addRisk(fx.conceal, 1);
    toList(fx.mitigate).forEach(function (m) {
      REGISTER.forEach(function (base) {
        if (base.id !== m.id) return;
        addRisk(base, -1);
        addRisk({
          p: m.p !== undefined ? m.p : base.p,
          cost: m.cost !== undefined ? m.cost : base.cost,
          conf: base.conf,
          pace: m.pace !== undefined ? m.pace : base.pace
        }, 1);
      });
    });
    return out;
  }

  function dominates(a, b) {
    var keys = Object.keys(a);
    var strictly = false;
    for (var i = 0; i < keys.length; i++) {
      var d = a[keys[i]] - b[keys[i]];
      if (d < -1e-9) return false;
      if (d > 1e-9) strictly = true;
    }
    return strictly;
  }

  function validateDeck(deck) {
    deck = deck || DECK;
    var problems = [];
    var events = deck.EVENTS || [];
    var registerIds = {};
    var riskOwners = {};

    (deck.REGISTER || []).forEach(function (r, i) {
      var where = 'register[' + i + ']';
      checkRisk(problems, where, r, { charter: true });
      if (registerIds[r.id]) problems.push(where + ' repeats id ' + r.id);
      registerIds[r.id] = r;
    });

    var phaseCounts = {};
    var eventIds = {};
    events.forEach(function (e, ei) {
      var where = 'event ' + (e && e.id ? e.id : '#' + ei);
      if (typeof e.id !== 'string' || !ID.test(e.id)) problems.push(where + ' needs a kebab-case id');
      if (eventIds[e.id]) problems.push(where + ' repeats an event id');
      eventIds[e.id] = true;
      if (PHASES.indexOf(e.phase) < 0) { problems.push(where + ' has unknown phase ' + e.phase); return; }
      phaseCounts[e.phase] = (phaseCounts[e.phase] || 0) + 1;
      checkText(problems, where + ' title', e.title, LIMITS_TEXT.title);
      checkText(problems, where + ' brief', e.brief, LIMITS_TEXT.brief);
      var latest = lastMonthOf(e.phase);

      if (!Array.isArray(e.responses) || e.responses.length < 2 || e.responses.length > 4) {
        problems.push(where + ' needs 2 to 4 responses');
        return;
      }
      var responseIds = {};
      var sharedRisks = {};
      e.responses.forEach(function (r) {
        var rw = where + ' / ' + r.id;
        if (typeof r.id !== 'string' || !ID.test(r.id)) problems.push(rw + ' needs a kebab-case id');
        if (responseIds[r.id]) problems.push(rw + ' repeats a response id');
        responseIds[r.id] = true;
        checkText(problems, rw + ' label', r.label, LIMITS_TEXT.label);
        checkText(problems, rw + ' hint', r.hint, LIMITS_TEXT.hint);
        checkText(problems, rw + ' outcome', r.outcome, LIMITS_TEXT.outcome);
        if (typeof r.hint === 'string' && /[0-9$%]/.test(r.hint)) problems.push(rw + ' hint shows a number; hints are words only');
        var fx = r.effects;
        if (!fx || typeof fx !== 'object') { problems.push(rw + ' needs an effects object'); return; }
        unknownKeys(fx, EFFECT_KEYS).forEach(function (k) { problems.push(rw + ' has unknown effect ' + k); });
        if (fx.cost !== undefined && (!Number.isFinite(fx.cost) || fx.cost === 0)) problems.push(rw + ' cost must be a non-zero number');
        if (fx.conf !== undefined && (!isInt(fx.conf) || fx.conf === 0 || Math.abs(fx.conf) > 10)) problems.push(rw + ' conf must be a non-zero whole number within 10');
        if (fx.pace !== undefined) checkMod(problems, rw + ' pace', fx.pace);
        if (fx.eff !== undefined) checkMod(problems, rw + ' eff', fx.eff);
        toList(fx.risk).forEach(function (risk, ri) {
          var kw = rw + ' risk[' + ri + ']';
          checkRisk(problems, kw, risk, { latestEventMonth: latest });
          if (registerIds[risk.id]) problems.push(kw + ' reuses charter risk id ' + risk.id + '; use mitigate');
          if (riskOwners[risk.id] && riskOwners[risk.id] !== e.id) problems.push(kw + ' reuses risk id ' + risk.id + ' from event ' + riskOwners[risk.id]);
          riskOwners[risk.id] = e.id;
          var twin = sharedRisks[risk.id];
          if (twin && (twin.name !== risk.name || twin.in !== risk.in || twin.at !== risk.at || twin.when !== risk.when)) {
            problems.push(kw + ' shares id ' + risk.id + ' with another response but not its name, timing and condition');
          }
          sharedRisks[risk.id] = risk;
        });
        if (fx.conceal !== undefined) checkRisk(problems, rw + ' conceal', fx.conceal, { concealed: true, latestEventMonth: latest });
        toList(fx.mitigate).forEach(function (m, mi) {
          var mw = rw + ' mitigate[' + mi + ']';
          unknownKeys(m, MITIGATE_KEYS).forEach(function (k) { problems.push(mw + ' has unknown field ' + k); });
          var base = registerIds[m.id];
          if (!base) { problems.push(mw + ' names no charter risk: ' + m.id); return; }
          if (base.at < latest) problems.push(mw + ' targets ' + m.id + ', which settles in month ' + base.at + ', before this event can happen in month ' + latest);
          if (m.p !== undefined && (!Number.isFinite(m.p) || m.p < 1 || m.p > 99)) problems.push(mw + '.p must be a percentage from 1 to 99');
          if (m.cost !== undefined && (!Number.isFinite(m.cost) || m.cost === 0)) problems.push(mw + '.cost must be a non-zero number');
          if (m.pace !== undefined) checkMod(problems, mw + '.pace', m.pace);
          if (m.p === undefined && m.cost === undefined && m.pace === undefined) problems.push(mw + ' changes nothing');
        });
      });

      var profiles = e.responses.map(profile);
      profiles.forEach(function (pa, a) {
        profiles.forEach(function (pb, b) {
          if (a !== b && dominates(pa, pb)) {
            problems.push(where + ': response ' + e.responses[b].id + ' is no better than ' + e.responses[a].id + ' in any respect');
          }
        });
      });
    });

    PHASES.forEach(function (phase) {
      var need = PHASE_MONTHS[phase].length;
      var have = phaseCounts[phase] || 0;
      if (have < need) problems.push('phase ' + phase + ' has ' + have + ' events but needs at least ' + need);
    });
    return problems;
  }

  return {
    VERSION: VERSION,
    BAC: BAC,
    MONTHS: MONTHS,
    PLAN: PLAN,
    PHASES: PHASES,
    PHASE_MONTHS: PHASE_MONTHS,
    START_CONFIDENCE: START_CONFIDENCE,
    FIXED_SHARE: FIXED_SHARE,
    MEASURED_FROM: MEASURED_FROM,
    CANCEL: CANCEL,
    GRADE: GRADE,
    GRADE_LABELS: GRADE_LABELS,
    EVENTS: EVENTS,
    REGISTER: REGISTER,
    formulas: formulas,
    plannedValue: plannedValue,
    plannedIncrement: plannedIncrement,
    newGame: newGame,
    currentEvent: currentEvent,
    choices: choices,
    handover: handover,
    choose: choose,
    gauges: gauges,
    register: register,
    grade: grade,
    report: report,
    isOver: isOver,
    validateDeck: validateDeck,
    profile: profile
  };
});
