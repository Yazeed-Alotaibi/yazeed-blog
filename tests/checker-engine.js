/* The calculation and the checks of the schedule health checker.

   Float and dates are compared with a second calculation written here on a
   different principle: src/checker/cpm.js keeps running totals of working days
   and searches them, while `simulate` below steps through eighths of a day one at a
   time and finds each late finish by trying. Two methods that agree on several
   hundred random networks are better evidence than one method checked against
   itself. Anything the two could share, they do not: not the calendar walk, not
   the order of work, and not the backward pass. */
'use strict';

const H = require('./harness');
const M = require('../src/checker/model.js');
const { makeCalendar, makeActivity, makeSchedule, parseIsoDay } = require('../src/checker/model.js');
const { calculate, pathTest, loops, graph, order } = require('../src/checker/cpm.js');
const { RULES, DEFAULTS, SPAN, inspect, score } = require('../src/checker/checks.js');

const TITLE = 'Schedule checker: calculation and checks';
const MON = parseIsoDay('2026-01-05'); /* a Monday */

/* ── small builders ──────────────────────────────────────────────── */

const FIVE = () => makeCalendar({ id: 'five' });
const calendarsOf = list => new Map(list.map(c => [c.id, c]));

/* links: 'A>B', 'A>B:SS', 'A>B:FF:2', 'A>B:FS:-1' */
function build(activities, links = [], project = {}, calendars = calendarsOf([FIVE()])) {
  const first = calendars.keys().next().value;
  const list = activities.map(a => makeActivity({ name: a.id, uid: a.id, calendar: first, remaining: a.duration ?? null, ...a }));
  const at = new Map(list.map((a, i) => [a.id, i]));
  return makeSchedule({
    format: 'table', activities: list, calendars, project: { dataDate: MON, ...project },
    links: links.map(text => {
      const [pair, type = 'FS', lag = '0'] = text.split(':');
      const [from, to] = pair.split('>');
      return { from: at.get(from), to: at.get(to), type, lag: lag === 'null' ? null : Number(lag) };
    })
  });
}
const by = (schedule, result, key, id) => result[key][schedule.activities.findIndex(a => a.id === id)];

/* ── the reference calculation ───────────────────────────────────── */

const Q = 8; /* slots in a day */
const HORIZON = 900 * Q;

const weekdays = new Map();
const weekday = day => { if (!weekdays.has(day)) weekdays.set(day, new Date(day * 86400000).getUTCDay()); return weekdays.get(day); };

/* Everything is a whole slot counted from the data date. */
function simulate(schedule) {
  const { activities, links } = schedule;
  const origin = schedule.project.dataDate;
  const works = (calendar, slot) => {
    const day = origin + Math.floor(slot / Q);
    if (calendar.exceptions.has(day)) return calendar.exceptions.get(day);
    return calendar.week[weekday(day)];
  };
  const calendarOf = a => schedule.calendars.get(a.calendar);
  const nextStart = (calendar, slot) => { while (!works(calendar, slot)) slot += 1; return slot; };
  /* The moment `n` working slots have gone by, forwards or backwards. */
  const step = (calendar, slot, n) => {
    if (n >= 0) { while (n > 0) { if (works(calendar, slot)) n -= 1; slot += 1; } return slot; }
    while (n < 0) { slot -= 1; if (works(calendar, slot)) n += 1; }
    return slot;
  };
  const counted = i => activities[i].type !== 'loe' && activities[i].type !== 'summary';
  const slots = n => Math.round(n * Q);
  const work = activities.map(a => a.status === 'done' || a.type === 'start' || a.type === 'finish' ? 0 : slots(a.remaining ?? a.duration ?? 0));

  /* The earliest dates one activity may have, given what drives it. */
  const place = (i, begin, atLeast) => {
    const a = activities[i];
    const calendar = calendarOf(a);
    /* A finish that is asked for pulls the start along: try starts until one
       finishes late enough. */
    if (work[i] === 0) {
      const at = Math.max(begin, atLeast);
      return a.type === 'start' ? [nextStart(calendar, at), nextStart(calendar, at)] : [at, at];
    }
    let start = nextStart(calendar, begin);
    let working = 0;
    for (let s = start; s < atLeast; s += 1) if (works(calendar, s)) working += 1;
    for (; working > work[i]; working -= 1) start = nextStart(calendar, start + 1);
    return [start, Math.max(step(calendar, start, work[i]), atLeast)];
  };
  const pull = (link, from, startOf, finishOf) => {
    const theirs = calendarOf(activities[from]);
    const n = slots(link.lag || 0);
    /* A lag is over the moment its last hour is worked, not when the next
       shift starts. */
    const after = slot => { if (!n) return slot; slot = step(theirs, slot, n); while (!works(theirs, slot - 1)) slot -= 1; return slot; };
    if (link.type === 'FS') return { begin: after(finishOf) };
    if (link.type === 'SS') return { begin: after(startOf) };
    if (link.type === 'FF') return { finish: after(finishOf) };
    return { finish: after(startOf) };
  };

  /* Forward: repeat until nothing moves, so no order of work is needed. */
  const n = activities.length;
  const es = Array(n).fill(0);
  const ef = Array(n).fill(0);
  for (let round = 0, moved = true; moved; round += 1) {
    if (round > n + 2) throw new Error('the reference did not settle');
    moved = false;
    activities.forEach((a, i) => {
      let begin = 0;
      let finish = -Infinity;
      if (a.status === 'done') {
        if (es[i] !== slots(a.actualStart - origin) || ef[i] !== slots(a.actualFinish + 1 - origin)) { es[i] = slots(a.actualStart - origin); ef[i] = slots(a.actualFinish + 1 - origin); moved = true; }
        return;
      }
      for (const link of links) {
        if (link.to !== i || !counted(link.from)) continue;
        const p = activities[link.from];
        const startOf = p.status === 'open' ? es[link.from] : slots(p.actualStart - origin);
        const want = pull(link, link.from, startOf, ef[link.from]);
        if (want.begin !== undefined) begin = Math.max(begin, want.begin); else finish = Math.max(finish, want.finish);
      }
      let fixed = null;
      if (a.status === 'open') for (const c of a.constraints) {
        const at = slots(c.date - origin);
        if (c.type === 'snet' || c.type === 'so') begin = Math.max(begin, at);
        if (c.type === 'fnet' || c.type === 'fo') finish = Math.max(finish, at + Q);
        if (c.type === 'ms') fixed = place(i, at, -Infinity);
        if (c.type === 'mf') fixed = [step(calendarOf(a), at + Q, -work[i]), at + Q];
      }
      const [s, f] = fixed || place(i, begin, finish);
      if (s !== es[i] || f !== ef[i]) { es[i] = s; ef[i] = f; moved = true; }
    });
  }
  const live = activities.map((a, i) => i).filter(i => counted(i) && activities[i].status !== 'done');
  const end = Math.max(...(live.length ? live : activities.map((a, i) => i).filter(counted)).map(i => ef[i]));

  /* P6 reads a finish milestone's late finish as the close of a day its own
     calendar works. So once one is pushed past its early date onto a day off,
     it cannot rest there: it lands just inside its next working day. */
  const settle = (k, at) => {
    const a = activities[k];
    if (a.type !== 'finish' || at <= ef[k]) return at;
    const calendar = calendarOf(a);
    if (works(calendar, at - 1)) return at;
    while (!works(calendar, at)) at += 1;
    return at + 1;
  };

  /* Backward, by trying: finish activity i later and later, let only that
     finish push the work behind it, and stop when the end or a date limit is
     broken. Uses the forward rules alone. */
  const late = (i, asked) => {
    /* A finish is the close of the last slot worked. The days off after it are
       the same moment to this activity, so do not hand them on. */
    let tried = asked;
    while (tried > ef[i] && !works(calendarOf(activities[i]), tried - 1)) tried -= 1;
    const startAt = Array(n).fill(null);
    const finishAt = Array(n).fill(null);
    finishAt[i] = tried;
    startAt[i] = activities[i].status === 'open' ? step(calendarOf(activities[i]), tried, -work[i]) : null;
    if (activities[i].status === 'open' && work[i] === 0) startAt[i] = tried;
    const holds = (k, s, f) => {
      if (f > end) return false;
      return activities[k].constraints.every(c => {
        const at = slots(c.date - origin);
        const open = activities[k].status === 'open';
        if (c.type === 'fnlt' || c.type === 'fo' || c.type === 'mf') return f <= at + Q;
        if (open && (c.type === 'snlt' || c.type === 'so' || c.type === 'ms')) return s <= at;
        return true;
      });
    };
    if (!holds(i, startAt[i], tried)) return false;
    const queue = [i];
    while (queue.length) {
      const p = queue.shift();
      /* A mandatory date replaces the logic, so nothing behind it can move. */
      if (activities[p].status === 'open' && activities[p].constraints.some(c => c.type === 'ms' || c.type === 'mf')) continue;
      for (const link of links) {
        if (link.from !== p || !counted(link.to) || activities[link.to].status === 'done') continue;
        if ((link.type === 'SS' || link.type === 'SF') && startAt[p] === null) continue;
        const want = pull(link, p, startAt[p], finishAt[p]);
        let [s, f] = place(link.to, want.begin ?? -HORIZON, want.finish ?? -Infinity);
        f = settle(link.to, f);
        if (activities[link.to].type === 'finish') s = f;
        if (finishAt[link.to] !== null && f <= finishAt[link.to] && (startAt[link.to] === null || s <= startAt[link.to])) continue;
        startAt[link.to] = activities[link.to].status === 'open' ? Math.max(startAt[link.to] ?? -Infinity, s) : null;
        finishAt[link.to] = Math.max(finishAt[link.to] ?? -Infinity, f);
        if (!holds(link.to, s, f)) return false;
        queue.push(link.to);
      }
    }
    return true;
  };
  const between = (calendar, from, to) => { let k = 0; for (let s = Math.min(from, to); s < Math.max(from, to); s += 1) if (works(calendar, s)) k += 1; return (to < from ? -k : k) / Q; };
  const float = activities.map((a, i) => {
    if (a.status === 'done' || !counted(i)) return null;
    /* Finishing later never helps, so halve the gap between a finish that
       works and one that does not. */
    let t = end;
    if (!late(i, t)) {
      let good = -HORIZON;
      if (!late(i, good)) throw new Error('no late finish found');
      while (t - good > 1) { const middle = Math.floor((t + good) / 2); if (late(i, middle)) good = middle; else t = middle; }
      t = good;
    }
    return between(calendarOf(a), ef[i], t);
  });
  return { es: es.map(s => origin + s / Q), ef: ef.map(s => origin + s / Q), end: origin + end / Q, float };
}

/* ── random networks ─────────────────────────────────────────────── */

function random(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function randomSchedule(seed, { mixed, progress, constraints }) {
  const r = random(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = list => list[int(0, list.length - 1)];
  const holidays = new Map([[MON + 2, false], [MON + 16, false], [MON + 17, false], [MON + 26, true]]);
  const calendars = calendarsOf([
    makeCalendar({ id: 'five', exceptions: holidays }),
    makeCalendar({ id: 'six', week: [false, true, true, true, true, true, true] }),
    makeCalendar({ id: 'gulf', week: [true, true, true, true, true, false, false], exceptions: new Map([[MON + 9, false]]) }),
    makeCalendar({ id: 'all', week: Array(7).fill(true) })
  ]);
  const n = int(3, 11);
  const activities = [];
  for (let i = 0; i < n; i += 1) {
    const roll = r();
    const type = roll < 0.08 ? 'start' : roll < 0.18 ? 'finish' : roll < 0.22 ? 'loe' : roll < 0.25 ? 'summary' : 'task';
    const duration = type === 'start' || type === 'finish' ? 0 : r() < 0.2 ? int(1, 20) / 4 : int(1, 12);
    const a = { id: 'N' + i, type, duration, remaining: duration, calendar: mixed ? pick(['five', 'six', 'gulf', 'all']) : 'five', constraints: [] };
    if (progress && type === 'task' && r() < 0.35) {
      if (r() < 0.5) Object.assign(a, { status: 'done', remaining: 0, actualStart: MON - int(6, 20), actualFinish: MON - int(1, 5) });
      else Object.assign(a, { status: 'active', remaining: int(0, 6), actualStart: MON - int(1, 14) });
    }
    if (constraints && type !== 'loe' && type !== 'summary' && r() < 0.3) {
      const limit = { type: pick(constraints), date: MON + int(0, 60) };
      /* A start milestone with a mandatory finish has no agreed meaning. */
      if (type !== 'start' || limit.type !== 'mf') a.constraints.push(limit);
    }
    activities.push(a);
  }
  const links = [];
  for (let i = 1; i < n; i += 1) {
    for (let k = int(0, 2); k > 0; k -= 1) {
      const from = int(0, i - 1);
      links.push(`N${from}>N${i}:${pick(['FS', 'FS', 'FS', 'SS', 'FF', 'SF'])}:${r() < 0.5 ? 0 : int(-3, 6)}`);
    }
  }
  return build(activities, links, {}, calendars);
}

/* Early dates must match exactly. Durations are whole quarter-days, so true
   floats are too, and one slot of slack cannot hide a real error. It is needed
   where a limit is the close of a shift: the reference steps in slots and stops
   one short, because the next slot belongs to the shift after. */
function sweep(label, count, options, seed) {
  const wrong = [];
  let compared = 0;
  for (let k = seed; k < seed + count; k += 1) {
    const schedule = randomSchedule(k, options);
    const ours = calculate(schedule);
    if (!ours.ok) { wrong.push(`seed ${k}: ${ours.reason}`); continue; }
    const theirs = simulate(schedule);
    const differs = (x, y, slack = 0) => x - y < -1e-6 || x - y > slack + 1e-6;
    const bad = schedule.activities.find((a, i) => {
      if (a.type === 'loe' || a.type === 'summary') return false;
      compared += 1;
      return differs(ours.ef[i], theirs.ef[i]) || (a.status !== 'done' && (differs(ours.es[i], theirs.es[i]) || differs(ours.float[i], theirs.float[i], 1 / Q)));
    });
    if (bad) wrong.push(`seed ${k}, ${bad.id}: ${['es', 'ef', 'float'].map(key => `${key} ${ours[key][bad.i]} and ${theirs[key][bad.i]}`).join(', ')}`);
    else if (differs(ours.end, theirs.end)) wrong.push(`seed ${k}: the end is ${ours.end} and ${theirs.end}`);
  }
  H.check(`${label}: ${count} random networks match the reference`, !wrong.length && compared > count, wrong.slice(0, 5).join('; ') || `only ${compared} activities compared`);
}

/* ── P6 files ────────────────────────────────────────────────────── */

/* What only a P6 file gets: the clock, the must-finish-by date, the lag
   calendar, and logic that runs through finished work. Worked by hand. Hours
   are 08:00 to 12:00 and 13:00 to 17:00 unless the test says otherwise. */
function p6Rules() {
  const h = (day, hour = 0) => MON + day + hour / 24;
  const DAY8 = [[8 / 24, 12 / 24], [13 / 24, 17 / 24]];
  const HALF = [[8 / 24, 12 / 24]];
  const weekOf = (list, saturday) => [[], list, list, list, list, list, saturday || []];
  const five = more => makeCalendar({ id: 'five', shifts: weekOf(DAY8), ...more });
  const p6 = (activities, links, project = {}, calendars = [five()]) => ({
    ...build(activities, links, { dataDateAt: h(0, 8), ...project }, calendarsOf(calendars)), format: 'xer' });
  const near = (label, got, want) => H.near(label, got, want, 1e-5);
  const run = schedule => { const r = calculate(schedule); return (key, id) => by(schedule, r, key, id); };

  H.suite('P6 files: the clock');
  const time = M.clock(five());
  near('half a day from the morning ends at noon', time.add(h(0, 8), 0.5, false), h(0, 12));
  near('and the next work starts after lunch', time.add(h(0, 8), 0.5, true), h(0, 13));
  near('a full day ends at 17:00', time.add(h(0, 8), 1, false), h(0, 17));
  near('and the next work starts the next morning', time.add(h(0, 8), 1, true), h(1, 8));
  near('a weekend is stepped over', time.add(h(4, 13), 1, false), h(7, 12));
  near('backwards from Monday noon', time.add(h(7, 12), -1, true), h(4, 13));
  near('the evening counts for nothing', time.between(h(0, 17), h(1, 8)), 0);
  near('time is counted across lunch', time.between(h(0, 11), h(0, 14)), 0.25);
  const saturday = M.clock(five({ week: [false, true, true, true, true, true, true], shifts: weekOf(DAY8, HALF) }));
  near('a half-day Saturday is half a day', saturday.between(h(5), h(6)), 0.5);
  const special = M.clock(five({ exceptions: new Map([[MON + 1, true], [MON + 2, false]]), shiftsOn: new Map([[MON + 1, HALF]]) }));
  near('an exception day has its own hours', special.between(h(1), h(3)), 0.5);
  H.eq('an amount without end is Infinity', time.add(h(0), Infinity, true), Infinity);
  let r = run(p6([t('A', 1), t('B', 1)], ['A>B'], { dataDateAt: h(0, 13) }));
  near('work starts at the hour of the data date', r('ef', 'A'), h(1, 12));
  near('and hands on that hour', r('ef', 'B'), h(2, 12));
  r = run(p6([t('A', 1)], [], { dataDate: MON + 1, dataDateAt: h(0, 13) }));
  near('a data date changed by the user has no hour', r('ef', 'A'), h(1, 17));
  r = run(p6([t('A', 1), t('B', 1, { calendar: 'plain' })], ['A>B'], { dataDateAt: h(0, 13) }, [five(), makeCalendar({ id: 'plain' })]));
  near('one calendar without hours puts the file back on whole days', r('ef', 'B'), MON + 2);

  H.suite('P6 files: the must-finish-by date');
  const chain = [t('A', 2), t('B', 1)];
  near('float runs to the date, at its hour', run(p6(chain, ['A>B'], { mustFinish: MON + 3, mustFinishAt: h(3, 12) }))('float', 'A'), 0.5);
  near('a date before the finish makes float negative', run(p6(chain, ['A>B'], { mustFinish: MON + 1, mustFinishAt: h(1, 17) }))('float', 'B'), -1);
  near('without a date, float runs to the last finish', run(p6(chain, ['A>B']))('float', 'B'), 0);
  near('in another format the date is not applied', run(build(chain, ['A>B'], { mustFinish: MON + 1 }))('float', 'B'), 0);
  const loose = p6([t('A', 2), t('B', 1, on('ms', 7))], ['A>B'], { mustFinish: MON + 30, mustFinishAt: h(30, 17) });
  const free = pathTest({ ...loose, project: { ...loose.project, mustFinish: null } });
  const held = pathTest(loose);
  H.deep('the path test does not depend on it', [held.ok, held.passed, held.activity, held.added], [free.ok, free.passed, free.activity, free.added]);

  H.suite('P6 files: the calendar of a lag');
  const calendars = [five(), makeCalendar({ id: 'all', week: Array(7).fill(true), shifts: Array(7).fill(DAY8) })];
  const lagged = project => run(p6([t('A', 5), t('B', 1, { calendar: 'all' })], ['A>B:FS:2'], project, calendars))('es', 'B');
  near('the predecessor by default', lagged({}), h(9, 8));
  near('the successor', lagged({ lagCalendar: 'successor' }), h(7, 8));
  near('every hour of the week: 16 hours after Friday 17:00', lagged({ lagCalendar: 'always' }), h(5, 9));
  near('the project calendar', lagged({ lagCalendar: 'all' }), h(7, 8));
  near('a calendar that is not in the file falls back', lagged({ lagCalendar: 'gone' }), h(9, 8));

  H.suite('P6 files: progress');
  const did = (from, to) => ({ status: 'done', remaining: 0, actualStart: MON + from, actualFinish: MON + to });
  const going = (from, remaining) => ({ status: 'active', actualStart: MON + from, remaining });
  const jumped = [t('A', 3), t('B', 2, did(-7, -6)), t('C', 1)];
  r = run(p6(jumped, ['A>B', 'B>C']));
  near('logic runs through work finished out of sequence', r('es', 'C'), h(3, 8));
  near('and so does its float', r('float', 'A'), 0);
  near('in another format a finish ends the matter', run(build(jumped, ['A>B', 'B>C']))('es', 'C'), MON);
  const passed = p6(jumped, ['A>B', 'B>C']);
  H.deep('the critical path walks through it', calculate(passed).path.map(i => passed.activities[i].id), ['A', 'B', 'C']);
  near('a lag after finished work counts only what is left', run(p6([t('A', 1, did(-4, -4)), t('B', 1)], ['A>B:FS:3']))('es', 'B'), h(2, 8));
  near('a lag that has run out holds nothing', run(p6([t('A', 1, did(-14, -14)), t('B', 1)], ['A>B:FS:3']))('es', 'B'), h(0, 8));
  r = run(p6([t('A', 10, going(-3, 6)), t('B', 1)], ['A>B:SS:3']));
  near('so does a lag from the start of work in progress', r('es', 'B'), h(2, 8));
  near('which also limits its float', run(p6([t('A', 10, going(-3, 1)), t('B', 5)], ['A>B:SS:3']))('float', 'A'), 0);
}

/* ── the suite ───────────────────────────────────────────────────── */

const HOLIDAY = () => calendarsOf([makeCalendar({ id: 'five', exceptions: new Map([[MON + 1, false], [MON + 5, true]]) })]);
const MIXED = () => calendarsOf([FIVE(), makeCalendar({ id: 'six', week: [false, true, true, true, true, true, true] }), makeCalendar({ id: 'gulf', week: [true, true, true, true, true, false, false] })]);
const t = (id, duration, more) => ({ id, duration, ...more });
const on = (type, day) => ({ constraints: [{ type, date: MON + day }] });

/* Each line: name, activities, links, expected { id: [early start, early
   finish, float] } in days after Monday 5 January 2026, and the end. Worked by
   hand. A finish of 5 is the close of Friday; 7 is the next Monday morning. */
const HAND = [
  ['a chain steps over the weekend', [t('A', 5), t('B', 3), t('C', 2), t('D', 1)], ['A>B', 'B>C', 'A>D'], { A: [0, 5, 0], B: [7, 10, 0], C: [10, 12, 0], D: [7, 8, 4] }, 12],
  ['start-to-start with a lag', [t('A', 10), t('B', 5)], ['A>B:SS:2'], { A: [0, 12, 0], B: [2, 9, 3] }, 12],
  ['finish-to-finish with a lag', [t('A', 5), t('B', 3)], ['A>B:FF:1'], { A: [0, 5, 0], B: [3, 8, 0] }, 8],
  ['start-to-finish', [t('A', 5), t('B', 2)], ['A>B:SF:4'], { A: [0, 5, 0], B: [2, 4, 1] }, 5],
  ['a lead overlaps the work', [t('A', 5), t('B', 3)], ['A>B:FS:-2'], { A: [0, 5, 0], B: [3, 8, 0] }, 8],
  ['a lag counts working days', [t('A', 5), t('B', 1)], ['A>B:FS:2'], { A: [0, 5, 0], B: [9, 10, 0] }, 10],
  ['a lead from a start cannot go before the data date', [t('A', 5), t('B', 1)], ['A>B:SS:-3'], { A: [0, 5, 0], B: [0, 1, 4] }, 5],
  ['part days are kept', [t('A', 1.5), t('B', 1)], ['A>B'], { A: [0, 1.5, 0], B: [1.5, 2.5, 0] }, 2.5],
  ['a holiday is skipped and a working Saturday is used', [t('A', 2), t('B', 3)], ['A>B'], { A: [0, 3, 0], B: [3, 6, 0] }, 6, HOLIDAY],
  ['a Sunday to Thursday week', [t('A', 5, { calendar: 'gulf' })], [], { A: [0, 7, 0] }, 7, MIXED],
  ['a six-day successor starts on Saturday', [t('A', 5), t('B', 1, { calendar: 'six' })], ['A>B'], { A: [0, 5, 0], B: [5, 6, 0] }, 6, MIXED],
  ['a lag is over when its last hour is worked, so a six-day successor starts on Saturday', [t('A', 4), t('B', 1, { calendar: 'six' })], ['A>B:FS:1'], { A: [0, 4, 0], B: [5, 6, 0] }, 6, MIXED],
  ['a lag runs on the calendar of the predecessor', [t('A', 5), t('B', 1, { calendar: 'six' })], ['A>B:FS:1'], { A: [0, 5, 0], B: [8, 9, 0] }, 9, MIXED],
  ['a finish link holds on a day the successor does not work', [t('A', 6, { calendar: 'six' }), t('B', 1)], ['A>B:FF'], { A: [0, 6, 0], B: [4, 6, 0] }, 6, MIXED],
  ['level of effort and summaries neither drive nor end the project', [t('A', 5), t('L', 90, { type: 'loe' }), t('S', 90, { type: 'summary' }), t('B', 1)], ['A>L', 'L>B', 'S>B'], { A: [0, 5, 0], B: [0, 1, 4] }, 5],
  ['two finishes both float to the later one', [t('A', 2), t('B', 1), t('C', 3)], ['A>B', 'A>C'], { A: [0, 2, 0], B: [2, 3, 2], C: [2, 5, 0] }, 5],
  ['separate networks share one finish', [t('A', 1), t('B', 1), t('C', 4)], ['A>B'], { A: [0, 1, 2], B: [1, 2, 2], C: [0, 4, 0] }, 4],
  ['milestones take no time', [t('S', 0, { type: 'start' }), t('A', 5), t('F', 0, { type: 'finish' })], ['S>A', 'A>F'], { S: [0, 0, 0], A: [0, 5, 0], F: [5, 5, 0] }, 5],
  ['a start milestone waits for the next shift', [t('A', 5), t('S', 0, { type: 'start' }), t('B', 1)], ['A>S', 'S>B'], { A: [0, 5, 0], S: [7, 7, 0], B: [7, 8, 0] }, 8],

  ['Start No Earlier Than holds the start', [t('A', 5), t('B', 2, on('snet', 9))], ['A>B'], { A: [0, 5, 2], B: [9, 11, 0] }, 11],
  ['Start No Earlier Than does nothing once logic is later', [t('A', 5), t('B', 2, on('snet', 2))], ['A>B'], { A: [0, 5, 0], B: [7, 9, 0] }, 9],
  ['Start No Later Than gives negative float', [t('A', 7), t('B', 5, on('snlt', 7))], ['A>B'], { A: [0, 9, -2], B: [9, 16, -2] }, 16],
  ['Finish No Earlier Than holds the finish', [t('B', 2, on('fnet', 9))], [], { B: [8, 10, 0] }, 10],
  ['Finish No Later Than gives negative float', [t('A', 7), t('B', 5, on('fnlt', 11))], ['A>B'], { A: [0, 9, -2], B: [9, 16, -2] }, 16],
  ['Start On gives way to logic and shows negative float', [t('A', 7), t('B', 5, on('so', 7))], ['A>B'], { A: [0, 9, -2], B: [9, 16, -2] }, 16],
  ['Start On holds a start that could be earlier', [t('A', 1), t('B', 1, on('so', 7))], ['A>B'], { A: [0, 1, 4], B: [7, 8, 0] }, 8],
  ['Finish On holds a finish that could be earlier', [t('A', 1), t('B', 1, on('fo', 8))], ['A>B'], { A: [0, 1, 5], B: [8, 9, 0] }, 9],
  ['Mandatory Start ignores the logic before it', [t('A', 7), t('B', 5, on('ms', 7))], ['A>B'], { A: [0, 9, -2], B: [7, 12, 0] }, 12],
  ['Mandatory Finish ignores the logic before it', [t('A', 7), t('B', 5, on('mf', 11))], ['A>B'], { A: [0, 9, -2], B: [7, 12, 0] }, 12],
  ['a mandatory date shields the work before it from later limits', [t('A', 2), t('B', 1, on('ms', 7)), t('C', 5, on('fnlt', 9))], ['A>B', 'B>C'], { A: [0, 2, 3], B: [7, 8, 0], C: [8, 15, -3] }, 15],
  ['a finish milestone can be required on a Friday', [t('A', 1), t('F', 0, { type: 'finish', ...on('fnet', 4) })], ['A>F'], { A: [0, 1, 4], F: [5, 5, 0] }, 5],
  ['As Late As Possible changes no early date', [t('A', 1, on('alap', 0)), t('B', 3)], [], { A: [0, 1, 2], B: [0, 3, 0] }, 3],

  ['a finish milestone holds the work before it to its own calendar', [t('P', 5, { calendar: 'six' }), t('F', 0, { type: 'finish' }), t('S', 1)], ['P>F', 'F>S'], { P: [0, 5, 0], F: [5, 5, 0], S: [7, 8, 0] }, 8, MIXED],
  ['a finish milestone does not turn a day off into negative float', [t('P', 6, { calendar: 'six' }), t('F', 0, { type: 'finish' }), t('S', 1)], ['P>F', 'F>S'], { P: [0, 6, 0], F: [6, 6, 0], S: [7, 8, 0] }, 8, MIXED],

  ['work in progress continues from the data date', [t('A', 9, { status: 'active', actualStart: MON - 10, remaining: 2 }), t('B', 1)], ['A>B'], { A: [0, 2, 0], B: [2, 3, 0] }, 3],
  ['retained logic: work started early waits for its predecessor', [t('A', 2), t('B', 5, { status: 'active', actualStart: MON - 3, remaining: 3 })], ['A>B'], { A: [0, 2, 0], B: [2, 5, 0] }, 5],
  ['finished work drives nothing past the data date', [t('A', 5, { status: 'done', remaining: 0, actualStart: MON - 10, actualFinish: MON - 3 }), t('B', 2)], ['A>B'], { B: [0, 2, 0] }, 2],
  ['a lag after finished work still counts', [t('A', 5, { status: 'done', remaining: 0, actualStart: MON - 7, actualFinish: MON - 3 }), t('B', 2)], ['A>B:FS:3'], { B: [3, 7 + 0 - 2, 0] }, 5],
  ['a start-to-start lag counts from the actual start', [t('A', 9, { status: 'active', actualStart: MON - 3, remaining: 8 }), t('B', 1)], ['A>B:SS:3'], { A: [0, 10, 0], B: [2, 3, 5] }, 10],
  ['a started activity ignores its start limit', [t('A', 9, { status: 'active', actualStart: MON - 3, remaining: 8, ...on('snlt', -5) })], [], { A: [0, 10, 0] }, 10],
  ['a started activity keeps its finish limit', [t('A', 9, { status: 'active', actualStart: MON - 3, remaining: 8, ...on('fnlt', 8) })], [], { A: [0, 10, -1] }, 10]
];

function calculation() {
  H.suite('calculation, worked by hand');
  for (const [name, activities, links, want, end, calendars] of HAND) {
    const schedule = build(activities, links, {}, calendars ? calendars() : undefined);
    const r = calculate(schedule);
    if (!H.check(`${name}: it calculates`, r.ok, r.reason)) continue;
    const got = {};
    for (const id of Object.keys(want)) got[id] = ['es', 'ef', 'float'].map(key => Math.round((by(schedule, r, key, id) - (key === 'float' ? 0 : MON)) * 1e6) / 1e6 + 0);
    H.deep(name, got, want);
    H.near(`${name}: the end`, r.end - MON, end, 1e-6);
  }

  H.suite('calculation, the planned start of the project');
  const startOf = (schedule, id) => by(schedule, calculate(schedule), 'es', id) - MON;
  const later = { plannedStart: MON + 7 };
  H.eq('work waits for a planned start after the data date', startOf(build([t('A', 2)], [], later), 'A'), 7);
  H.eq('a planned start before the data date changes nothing', startOf(build([t('A', 2)], [], { plannedStart: MON - 7 }), 'A'), 0);
  H.eq('once work has started, the planned start is not applied',
    startOf(build([t('A', 9, { status: 'active', actualStart: MON - 3, remaining: 2 }), t('B', 1)], [], later), 'B'), 0);
  const said = schedule => inspect(schedule).notes.some(n => /planned start/.test(n));
  H.check('the report says when the planned start was used', said(build([t('A', 2)], [], later)));
  H.check('and says nothing when it was not', !said(build([t('A', 2)], [], { plannedStart: MON - 7 })));

  p6Rules();

  H.suite('calculation, against a second method');
  const deep = process.argv.includes('--deep') ? 10 : 1;
  const soft = ['snet', 'fnet', 'snlt', 'fnlt', 'so', 'fo'];
  sweep('one calendar', 60 * deep, {}, 1000);
  sweep('mixed calendars and holidays', 80 * deep, { mixed: true }, 20000);
  sweep('progress, in and out of sequence', 80 * deep, { mixed: true, progress: true }, 30000);
  sweep('date constraints', 80 * deep, { mixed: true, constraints: soft }, 40000);
  sweep('progress with every constraint', 80 * deep, { mixed: true, progress: true, constraints: [...soft, 'ms', 'mf'] }, 50000);

  H.suite('calculation limits');
  const says = (label, schedule, pattern) => { const r = calculate(schedule); H.check(label, r.ok === false && pattern.test(r.reason), JSON.stringify(r).slice(0, 120)); };
  says('an unfinished activity without a duration stops the calculation', build([t('A', null)]), /no duration/);
  says('no activities', build([]), /no activities/);
  says('a duration of 1e15 days is refused, not attempted', build([t('A', 1e15)]), /too long/);
  says('a lag of 1e15 days is refused', build([t('A', 1), t('B', 1)], ['A>B:FS:1e15']), /too long/);
  const far = [];
  for (let k = 0; k < 12; k += 1) far.push(t('A' + k, 9e5));
  says('durations that add up to an absurd date are refused', build(far, far.slice(1).map((a, k) => `A${k}>A${k + 1}`)), /too far/);
  says('a date before 1970 is reported as early, not as too far ahead', build([t('A', 5)], [], { dataDate: -10 }), /before 1970/);
  says('an early actual date too', build([done('A', { actualStart: -3 }), t('B', 2)]), /before 1970/);
  const early = calculate(build([t('A', 5, { status: 'done', remaining: 0, actualStart: MON - 9, actualFinish: MON + 90 }), t('B', 2)]));
  H.near('finished work with a wrong late date does not set the finish', early.end - MON, 2, 1e-9);
  const over = calculate(build([t('A', 5, { status: 'done', remaining: 0, actualStart: MON - 9, actualFinish: MON - 3 })]));
  H.near('a finished project ends on its last actual date', over.end - MON, -2, 1e-9);
}

function circles() {
  H.suite('circular links');
  const list = n => Array.from({ length: n }, (_, i) => t('A' + i, 1));
  H.deep('an activity linked to itself', loops(build(list(2), ['A0>A0', 'A0>A1'])), [[0]]);
  H.deep('two separate circles, and nothing behind them is blamed',
    loops(build(list(8), ['A0>A1', 'A1>A2', 'A2>A0', 'A2>A3', 'A3>A4', 'A4>A5', 'A5>A4', 'A5>A6', 'A7>A0'])).sort((a, b) => a[0] - b[0]), [[0, 1, 2], [4, 5]]);
  H.deep('two circles that share an activity are one group', loops(build(list(3), ['A0>A1', 'A1>A0', 'A1>A2', 'A2>A1'])), [[0, 1, 2]]);
  H.deep('a diamond is not a circle', loops(build(list(4), ['A0>A1', 'A0>A2', 'A1>A3', 'A2>A3'])), []);
  const n = 50000;
  const chain = build(list(n));
  for (let i = 1; i < n; i += 1) chain.links.push({ from: i - 1, to: i, type: 'FS', lag: 0 });
  H.deep('a chain of 50,000 has none, without a stack overflow', loops(chain), []);
  H.eq('a chain of 50,000 calculates', calculate(chain).path.length, n);
  chain.links.push({ from: n - 1, to: n - 3, type: 'FS', lag: 0 });
  H.deep('a circle at the far end of the chain is found', loops(chain), [[n - 3, n - 2, n - 1]]);
  H.check('a network with a circle is not calculated', calculate(chain).ok === false);
  H.eq('the order stops at the circle', order(chain, graph(chain)).length, n - 3);
}

function pathChecks() {
  H.suite('critical path test');
  const test = (activities, links, calendars) => pathTest(build(activities, links, {}, calendars));
  const passes = (label, r, value = true) => H.check(label, r.ok && r.passed === value, JSON.stringify(r));
  passes('a sound chain moves by the full delay', test([t('A', 5), t('B', 3), t('C', 0, { type: 'finish' })], ['A>B', 'B>C']));
  let r = test([t('A', 5), t('B', 3, on('ms', 7)), t('C', 5)], ['A>B', 'B>C']);
  passes('the work before a mandatory start is cut off', test([t('A', 9), t('B', 3, on('ms', 11)), t('C', 5)], ['A>B', 'B>C']), false);
  passes('the work before a mandatory finish is cut off', test([t('A', 9), t('B', 3, on('mf', 15))], ['A>B']), false);
  passes('a finish milestone that no link reaches does not move', test([t('A', 5), t('F', 0, { type: 'finish', ...on('snet', 30) })], []), false);
  passes('a finish held by a date still moves when the work before it is linked', test([t('A', 5), t('F', 0, { type: 'finish', ...on('snet', 30) })], ['A>F']));
  passes('a date that holds a start does not hide sound logic after it', test([t('A', 1), t('B', 3, on('snet', 14)), t('C', 5)], ['A>B', 'B>C']));
  passes('a start-to-start link at the head of the path', test([t('A', 1), t('B', 9)], ['A>B:SS']));
  r = pathTest(build([t('A', 5, { status: 'done', remaining: 0, actualStart: MON - 9, actualFinish: MON - 3 })]));
  H.check('a finished project is not tested', r.ok === false && /No unfinished work/.test(r.reason));
  /* The delay on five-day work pushes seven-day work past a holiday. */
  const holidays = new Map();
  for (let d = 0; d < 2000; d += 100) holidays.set(MON + d, false);
  r = test([t('A', 5), t('B', 30, { calendar: 'six' }), t('F', 0, { type: 'finish' })], ['A>B', 'B>F'],
    calendarsOf([FIVE(), makeCalendar({ id: 'six', week: [false, true, true, true, true, true, true], exceptions: holidays })]));
  H.check('extra holidays after the delay do not read as more than was added', r.passed && r.moved <= 600 && r.expected === 600, JSON.stringify(r));
  let wrong = '';
  for (let seed = 0; seed < 60 && !wrong; seed += 1) {
    const s = randomSchedule(70000 + seed, { mixed: true });
    const p = pathTest(s);
    if (p.ok && !p.passed) wrong = `seed ${70000 + seed}: ${JSON.stringify(p)}`;
  }
  H.check('60 random networks without constraints all pass', !wrong, wrong);
}

/* ── the checks ──────────────────────────────────────────────────── */

const at = day => MON + day;
const done = (id, more = {}) => t(id, 5, { status: 'done', remaining: 0, percent: 100, actualStart: at(-20), actualFinish: at(-10), start: at(-20), finish: at(-10), ...more });
const open = (id, more = {}) => t(id, 5, { totalFloat: 0, percent: 0, start: at(0), finish: at(4), ...more });
/* `count` sound activities in one chain between two milestones, then changed. */
function chain(n, change = {}, extraLinks = [], project = {}) {
  const list = [t('S', 0, { type: 'start', totalFloat: 0, percent: 0, start: at(0), finish: at(0) })];
  for (let i = 1; i <= n; i += 1) list.push(open('T' + i, { start: at(i * 7), finish: at(i * 7 + 4), ...change['T' + i] }));
  list.push(t('F', 0, { type: 'finish', totalFloat: 0, percent: 0, start: at(n * 7 + 4), finish: at(n * 7 + 4), ...change.F }));
  const links = list.slice(1).map((a, i) => `${list[i].id}>${a.id}`);
  return build(list, [...links, ...extraLinks], project);
}
const only = (schedule, key, settings) => inspect(schedule, settings).checks.find(c => c.key === key);
const ids = (schedule, key, settings) => inspect(schedule, settings).findings.filter(f => f.check === key).map(f => f.i === null ? null : schedule.activities[f.i].id);

function checks() {
  const covered = new Set();
  const expect = (label, schedule, key, want, settings) => {
    covered.add(key);
    const c = only(schedule, key, settings);
    const got = {};
    for (const k of Object.keys(want)) got[k] = k === 'ids' ? ids(schedule, key, settings) : k === 'share' && c.share !== null ? Math.round(c.share * 1e6) / 1e6 : c[k];
    H.deep(`${key}: ${label}`, got, want);
  };
  const bare = (activities, links, project, has = {}) => { const s = build(activities, links, project); Object.assign(s.has, has); return s; };

  H.suite('checks: logic');
  expect('a linked chain passes', chain(18), 'logic', { status: 'pass', found: 0, base: 20 });
  expect('one in twenty is 5% and stays inside the limit', build([...chain(17).activities.map(a => ({ ...a })), open('X')], chainLinks(17)), 'logic', { status: 'warning', found: 1, base: 20, share: 5, ids: ['X'] });
  expect('one in nineteen is over', build([...chain(16).activities.map(a => ({ ...a })), open('X')], chainLinks(16)), 'logic', { status: 'fail', found: 1, base: 19 });
  expect('a single first and a single last activity are allowed', build([open('A'), open('B')], ['A>B']), 'logic', { status: 'pass', found: 0, base: 2 });
  expect('with two starts, only the milestone is allowed', build([t('S', 0, { type: 'start' }), open('A'), open('B')], ['S>B', 'A>B']), 'logic', { ids: ['A'], found: 1, base: 3 });
  expect('with two finishes, only the milestone is allowed', build([open('A'), open('B'), t('F', 0, { type: 'finish' })], ['A>B', 'A>F']), 'logic', { ids: ['B'], found: 1 });
  expect('finished, summary and level-of-effort rows are not counted', build([done('D'), open('A'), open('B'), open('L', { type: 'loe' }), open('U', { type: 'summary' })], ['D>A', 'A>B']), 'logic', { status: 'pass', found: 0, base: 2 });
  expect('a link to a summary is not logic', build([open('U', { type: 'summary' }), t('S', 0, { type: 'start' }), open('A'), t('F', 0, { type: 'finish' })], ['S>F', 'U>A', 'A>F']), 'logic', { ids: ['A'] });
  expect('a link to another project counts', build([t('S', 0, { type: 'start' }), open('A', { before: true }), t('F', 0, { type: 'finish' })], ['S>F', 'A>F']), 'logic', { found: 0 });
  expect('no link column', bare([open('A')], [], {}, { links: false }), 'logic', { status: 'unavailable', found: null, base: null, share: null, reason: 'Needs links between activities.' });
  expect('nothing left to check is not a pass', build([done('A'), done('B')], ['A>B']), 'logic', { status: 'unavailable', reason: 'No unfinished work is left to check.' });

  expect('finish links alone leave the start loose', chain(3, {}, [], {}), 'dangling', { status: 'pass', found: 0, base: 3 });
  expect('only a finish link before it', build([t('S', 0, { type: 'start' }), open('A'), open('B'), t('F', 0, { type: 'finish' })], ['S>A', 'A>B:FF', 'B>F', 'A>F']), 'dangling', { status: 'fail', ids: ['B'], base: 2, share: 50 });
  expect('only a start link after it', build([t('S', 0, { type: 'start' }), open('A'), open('B'), t('F', 0, { type: 'finish' })], ['S>A', 'S>B', 'A>B:SS', 'B>F']), 'dangling', { ids: ['A'] });
  expect('a started activity needs no link to its start', build([t('S', 0, { type: 'start' }), open('A'), open('B', { status: 'active', actualStart: at(-1) }), t('F', 0, { type: 'finish' })], ['S>A', 'A>B:FF', 'B>F', 'A>F']), 'dangling', { found: 0 });
  expect('no links', bare([open('A')], [], {}, { links: false }), 'dangling', { status: 'unavailable' });

  expect('none', chain(2), 'loops', { status: 'pass', base: 4 });
  expect('every member and nobody else', build([open('A'), open('B'), open('C'), open('L', { type: 'loe' }), open('U', { type: 'summary' })], ['A>B', 'B>A', 'B>C']), 'loops', { status: 'fail', ids: ['A', 'B'], base: 4 });
  expect('no links', bare([open('A')], [], {}, { links: false }), 'loops', { status: 'unavailable' });

  expect('two types between a pair are not repeats', build([open('A'), open('B')], ['A>B:SS', 'A>B:FF']), 'duplicates', { status: 'pass', base: 2 });
  expect('the same link three times is one finding', build([open('A'), open('B')], ['A>B', 'A>B:FS:2', 'A>B']), 'duplicates', { status: 'fail', found: 1, base: 3 });
  expect('no links at all is not a pass', build([open('A')], []), 'duplicates', { status: 'unavailable', reason: 'This file has no links.' });

  expect('a longer chain covers the short link', build([open('A'), open('B'), open('C')], ['A>B', 'B>C', 'A>C']), 'redundant', { status: 'info', found: 1, base: 3 });
  expect('a lag anywhere keeps the link', build([open('A'), open('B'), open('C')], ['A>B', 'B>C', 'A>C:FS:1']), 'redundant', { status: 'info', found: 0 });
  expect('a chain through level of effort covers nothing', build([open('A'), open('L', { type: 'loe' }), open('C')], ['A>L', 'L>C', 'A>C']), 'redundant', { found: 0 });
  expect('a circle stops it', build([open('A'), open('B')], ['A>B', 'B>A']), 'redundant', { status: 'unavailable' });

  expect('none', chain(2), 'leads', { status: 'pass', found: 0, base: 3 });
  expect('one', build([open('A'), open('B'), open('C')], ['A>B:FS:-0.5', 'B>C']), 'leads', { status: 'fail', found: 1, base: 2, share: 50 });
  expect('an unread lag is left out, not taken as zero', build([open('A'), open('B'), open('C')], ['A>B:FS:null', 'B>C']), 'leads', { status: 'pass', base: 1 });
  expect('only unread lags', build([open('A'), open('B')], ['A>B:FS:null']), 'leads', { status: 'unavailable' });
  expect('links into finished work do not count', build([done('A'), done('B'), open('C')], ['A>B:FS:-3', 'B>C']), 'leads', { status: 'pass', base: 1 });
  expect('no links', bare([open('A')], [], {}, { links: false }), 'leads', { status: 'unavailable' });

  const wide = (n, first) => build([open('A'), ...Array.from({ length: n }, (_, i) => open('B' + i))], Array.from({ length: n }, (_, i) => `A>B${i}${i ? '' : first}`));
  expect('5% passes', wide(20, ':FS:3'), 'lags', { status: 'warning', found: 1, base: 20, share: 5 });
  expect('over 5% fails', wide(19, ':FS:3'), 'lags', { status: 'fail', found: 1, base: 19 });
  expect('none', wide(5, ''), 'lags', { status: 'pass' });
  expect('no links', bare([open('A')], [], {}, { links: false }), 'lags', { status: 'unavailable' });
  expect('the limit itself passes', wide(4, ':FS:10'), 'longLags', { status: 'pass', base: 4 });
  expect('just over the limit', wide(4, ':FS:10.1'), 'longLags', { status: 'fail', found: 1, base: 4 });
  expect('no links', bare([open('A')], [], {}, { links: false }), 'longLags', { status: 'unavailable' });
  expect('10% passes, so 90% finish-to-start is enough', wide(10, ':SS'), 'types', { status: 'warning', found: 1, base: 10, share: 10 });
  expect('one in nine fails', wide(9, ':SF'), 'types', { status: 'fail', found: 1, base: 9 });
  expect('no links', bare([open('A')], [], {}, { links: false }), 'types', { status: 'unavailable' });

  H.suite('checks: float and duration');
  expect('zero is not negative', chain(2), 'negative', { status: 'pass', base: 4 });
  expect('minus half a day', chain(2, { T1: { totalFloat: -0.5 } }), 'negative', { status: 'fail', ids: ['T1'], base: 4, share: 25 });
  expect('a blank float is a gap, not a zero', chain(2, { T1: { totalFloat: null } }), 'negative', { status: 'pass', base: 3, gap: 1 });
  expect('no float', build([t('A', 5)]), 'negative', { status: 'unavailable', reason: 'Needs total float.' });
  expect('44 passes', chain(2, { T1: { totalFloat: 44 } }), 'high', { status: 'pass', base: 4 });
  expect('rounding dust from hours does not fail 44', chain(2, { T1: { totalFloat: 44 + 1e-9 } }), 'high', { status: 'pass' });
  expect('44.1 fails', chain(2, { T1: { totalFloat: 44.1 } }), 'high', { status: 'fail', ids: ['T1'] });
  expect('no float', build([t('A', 5)]), 'high', { status: 'unavailable' });
  expect('above zero and up to ten', chain(4, { T1: { totalFloat: 0.5 }, T2: { totalFloat: 10 }, T3: { totalFloat: 10.1 } }), 'near', { status: 'info', ids: ['T1', 'T2'], base: 6, weight: 0 });
  expect('none', chain(2), 'near', { status: 'info', found: 0 });
  expect('no float', build([t('A', 5)]), 'near', { status: 'unavailable' });
  expect('44 passes, and milestones are not counted', chain(2, { T1: { duration: 44 } }), 'long', { status: 'pass', base: 2 });
  expect('44.1 fails', chain(2, { T1: { duration: 44.1 } }), 'long', { status: 'fail', ids: ['T1'], base: 2, share: 50 });
  expect('5% passes', chain(20, { T1: { duration: 60 } }), 'long', { status: 'warning', share: 5 });
  expect('a blank duration is a gap', chain(2, { T1: { duration: null } }), 'long', { base: 1, gap: 1 });
  expect('no durations', build([t('A', null), t('B', null)], ['A>B']), 'long', { status: 'unavailable', reason: 'Needs durations.' });
  expect('sound durations', chain(2), 'zero', { status: 'pass', base: 4 });
  expect('below zero, none, and a milestone that has one', chain(3, { T1: { duration: -1 }, T2: { duration: 0 }, F: { duration: 2 } }), 'zero', { status: 'fail', ids: ['T1', 'T2', 'F'], base: 5 });
  expect('no durations', build([t('A', null)]), 'zero', { status: 'unavailable' });

  H.suite('checks: dates and progress');
  expect('an actual date on the data date is allowed', build([done('A', { actualFinish: at(0) }), open('B')], ['A>B']), 'future', { status: 'pass', base: 2 });
  expect('the day after is not', build([done('A', { actualFinish: at(1) }), open('B', { status: 'active', actualStart: at(3) }), open('C')], ['A>B']), 'future', { status: 'fail', ids: ['A', 'B'], base: 3 });
  expect('no data date', build([done('A')], [], { dataDate: null }), 'future', { status: 'unavailable', reason: 'Needs a data date. Set one in the settings.' });
  expect('no actual dates', build([open('A')]), 'future', { status: 'unavailable', reason: 'Needs actual dates and a data date.' });
  expect('planned on the data date is allowed', chain(2), 'past', { status: 'pass', base: 4 });
  expect('a start before it is not', chain(2, { T1: { start: at(-1) } }), 'past', { status: 'fail', ids: ['T1'] });
  expect('started work may have started before it', chain(2, { T1: { status: 'active', actualStart: at(-3), start: at(-3) } }), 'past', { status: 'pass' });
  expect('started work may not be planned to finish before it', chain(2, { T1: { status: 'active', actualStart: at(-9), start: at(-9), finish: at(-1) } }), 'past', { ids: ['T1'] });
  expect('no data date', chain(2, {}, [], { dataDate: null }), 'past', { status: 'unavailable' });
  expect('no dates', build([t('A', 5)]), 'past', { status: 'unavailable', reason: 'Needs start and finish dates and a data date.' });
  expect('all finished', build([done('A')]), 'past', { status: 'unavailable', reason: 'No unfinished work is left to check.' });
  expect('sound progress', build([done('A'), open('B', { status: 'active', actualStart: at(-2), percent: 40 }), open('C')], ['A>B']), 'progress', { status: 'pass', base: 3 });
  expect('each kind of contradiction', build([done('A', { actualFinish: at(-30) }), done('B', { remaining: 2 }), open('C', { status: 'active', actualStart: at(-9), percent: 100 }), done('D', { percent: 90 }), open('E', { percent: 20 }), done('OK')]), 'progress', { status: 'fail', ids: ['A', 'B', 'C', 'D', 'E'], base: 6 });
  expect('neither dates nor percent', build([t('A', 5)]), 'progress', { status: 'unavailable' });
  expect('in order', build([done('A'), done('B', { actualStart: at(-10), actualFinish: at(-5) }), open('C')], ['A>B', 'B>C']), 'sequence', { status: 'pass', base: 2 });
  expect('started before its predecessor finished', build([done('A'), done('B', { actualStart: at(-11), actualFinish: at(-5) }), open('C', { status: 'active', actualStart: at(-3) }), open('D')], ['A>B', 'D>C']), 'sequence', { status: 'fail', ids: ['B', 'C'], base: 3 });
  expect('start-to-start before the other had started', build([open('A'), open('B', { status: 'active', actualStart: at(-3) })], ['A>B:SS']), 'sequence', { ids: ['B'] });
  expect('a planned overlap is not out of order', build([done('A'), done('B', { actualStart: at(-11), actualFinish: at(-5) })], ['A>B:FS:-2']), 'sequence', { status: 'pass' });
  expect('no actual dates', build([open('A')]), 'sequence', { status: 'unavailable' });

  H.suite('checks: constraints and path');
  const held = type => chain(2, { T1: { constraints: [{ type, date: at(7) }] } });
  for (const type of ['ms', 'mf', 'so', 'fo']) expect(`${type} counts`, held(type), 'hard', { status: 'fail', ids: ['T1'], base: 4 });
  for (const type of ['snet', 'fnet', 'alap', 'snlt', 'fnlt']) expect(`${type} does not`, held(type), 'hard', { status: 'pass', found: 0 });
  for (const type of ['snlt', 'fnlt']) expect(`${type} counts when the setting is on, as in the DCMA text`, held(type), 'hard', { found: 1 }, { includeNoLater: true });
  expect('two limits on one activity are one finding', chain(2, { T1: { constraints: [{ type: 'ms', date: at(7) }, { type: 'mf', date: at(11) }] } }), 'hard', { found: 1 });
  expect('5% passes', chain(18, { T1: { constraints: [{ type: 'so', date: at(7) }] } }), 'hard', { status: 'warning', share: 5, base: 20 });
  expect('no constraint column', bare([open('A')], [], {}, { constraints: false }), 'hard', { status: 'unavailable', reason: 'Needs constraint types.' });
  expect('an unreadable lag is the reason redundant links are not found', build([open('A'), open('B')], ['A>B:FS:null']), 'redundant', { status: 'unavailable', reason: 'Some links have no readable lag.' });
  expect('a missing duration is the reason when that is what stops it', build([t('A', null), t('B', 1)], ['A>B']), 'redundant', { status: 'unavailable', reason: 'Some unfinished activities have no duration.' });
  expect('a sound network', chain(3), 'path', { status: 'pass', value: '600 of 600 days', base: 1 });
  expect('a network cut by a mandatory date', chain(3, { T2: { constraints: [{ type: 'ms', date: at(7) }] } }), 'path', { status: 'fail', found: 1, ids: ['T1'], value: '0 of 600 days' });
  expect('a circle', build([open('A'), open('B')], ['A>B', 'B>A']), 'path', { status: 'unavailable', reason: 'The network has circular links.' });
  expect('no links', bare([open('A')], [], {}, { links: false }), 'path', { status: 'unavailable', reason: 'This file has no links.' });

  H.suite('checks: resources');
  expect('milestones need nobody', chain(3, { T1: { resources: 1 }, T2: { resources: 2 }, T3: { resources: 0 } }), 'resources', { status: 'info', ids: ['T3'], base: 3 });
  expect('everybody assigned', chain(1, { T1: { resources: 1 } }), 'resources', { found: 0, base: 1 });
  expect('a file where nobody is assigned was not loaded', chain(1, { T1: { resources: 0 } }), 'resources', { status: 'unavailable' });

  H.suite('checks: against the baseline');
  const base = (id, due, more) => done(id, { baseFinish: at(due), ...more });
  expect('on time', build([base('A', -10), open('B', { baseFinish: at(9) })], ['A>B']), 'missed', { status: 'pass', base: 1 });
  expect('late, and due but not finished', build([base('A', -11), base('B', -5), open('C', { baseFinish: at(0) }), open('D', { baseFinish: at(1) }), done('E')]), 'missed', { status: 'fail', ids: ['A', 'C'], base: 3 });
  expect('milestones are not counted', build([base('A', -10), t('M', 0, { type: 'finish', baseFinish: at(-9) })]), 'missed', { status: 'pass', base: 1 });
  expect('finished without an actual date uses the finish date', build([base('A', -10, { actualFinish: null }), base('B', -12, { actualFinish: null })]), 'missed', { ids: ['B'], base: 2 });
  expect('finished with no date at all is left out, not called late', build([base('A', -10, { actualFinish: null, finish: null }), base('B', -10)]), 'missed', { status: 'pass', base: 1, gap: 1 });
  expect('nothing due yet', build([open('A', { baseFinish: at(5) })]), 'missed', { status: 'unavailable', reason: 'Nothing was due by the data date.' });
  expect('no baseline', build([open('A')]), 'missed', { status: 'unavailable' });

  /* BEI by hand: 19 finished against 19 due and 1 without a baseline = 0.95. */
  const many = (n, make) => Array.from({ length: n }, (_, i) => make('X' + i, i));
  expect('19 of 20 is 0.95 and passes', build(many(20, (id, i) => i ? base(id, -10) : open(id))), 'bei', { status: 'pass', value: '0.95' });
  expect('18 of 19 is 0.947 and fails', build(many(19, (id, i) => i ? base(id, -10) : open(id, { baseFinish: at(-1) }))), 'bei', { status: 'fail', value: '0.95', found: 1 });
  expect('work done ahead of plan can lift it over 1', build([base('A', -10), base('B', 20)]), 'bei', { status: 'pass', value: '2.00' });
  expect('milestones are not counted', build([base('A', -10), t('M', 0, { type: 'finish', baseFinish: at(-9) })]), 'bei', { value: '1.00' });
  expect('no baseline', build([open('A')]), 'bei', { status: 'unavailable' });

  /* CPLI by hand: two chained weeks from Monday are 10 working days to day 11.
     With float of -1 that is 9 / 10 = 0.90; with -0.5, exactly 0.95. */
  const ending = totalFloat => build([open('A'), open('B', { start: at(7), finish: at(11), totalFloat })], ['A>B']);
  expect('0.90 fails', ending(-1), 'cpli', { status: 'fail', value: '0.90', ids: ['B'] });
  expect('0.95 passes', ending(-0.5), 'cpli', { status: 'pass', value: '0.95' });
  expect('positive float goes over 1', ending(2), 'cpli', { status: 'pass', value: '1.20' });
  expect('a circle does not block cpli when dates and float exist', build([open('A'), open('B')], ['A>B', 'B>A']), 'cpli', { status: 'pass' });
  expect('no float', build([t('A', 5), t('B', 5)], ['A>B']), 'cpli', { status: 'unavailable', reason: 'Needs total float, dates and a data date.' });
  expect('no data date', chain(2, {}, [], { dataDate: null }), 'cpli', { status: 'unavailable', reason: 'Needs a data date. Set one in the settings.' });

  H.suite('checks: the whole report');
  H.deep('every rule has cases here', RULES.map(r => r.key).filter(key => !covered.has(key)), []);
  H.eq('there are 24 rules', RULES.length, 24);
  const r = inspect(chain(2));
  H.deep('checks come back in the order of the rules', r.checks.map(c => c.key), RULES.map(x => x.key));
  H.eq('the calculated finish is the close of the last working day', r.facts.calculated, at(11));
  const monday = { constraints: [{ type: 'snet', date: at(14) }] };
  H.eq('a milestone held to a Monday finishes that Monday', inspect(chain(1, { F: monday })).facts.calculated, at(14));
  H.eq('an empty file claims nothing', inspect(build([])).score.value, null);
  H.check('an empty file has no passes', inspect(build([])).checks.every(c => c.status === 'unavailable'), inspect(build([])).checks.filter(c => c.status !== 'unavailable').map(c => c.key).join());
  const seven = build([open('Z'), ...many(100, id => id).map((id, i) => open(id, { totalFloat: i < 7 ? 50 : 0 }))].slice(1));
  H.eq('7 of 100 is 7%, not a hair over', only(seven, 'high', { limits: { high: 7 } }).status, 'warning');

  const crowd = 130000;
  const fan = build([...many(crowd, id => t(id, 1)), t('END', 1)]);
  for (let i = 0; i < crowd; i += 1) fan.links.push({ from: i, to: crowd, type: 'FS', lag: 0 });
  H.check('one activity with 130,000 predecessors does not overflow', inspect(fan).cpm.ok);
}
const chainLinks = n => ['S>T1', ...Array.from({ length: n - 1 }, (_, i) => `T${i + 1}>T${i + 2}`), `T${n}>F`];

function scores() {
  H.suite('score');
  const line = (key, weight, status, share = 0, limit = 0, of = 'activities') => ({ key, name: key, weight, status, share, limit, of });
  /* 10 kept in full, 10 at exactly half less a quarter of the span:
     0.5 * (1 - 5/20) = 0.375, so 13.75 of 20 points = 68.75. */
  let s = score([line('a', 10, 'warning', 4, 5), line('b', 10, 'fail', 10, 5)]);
  H.deep('worked by hand', [s.value, s.coverage, s.confidence, s.covered, s.total], [69, 100, 'High', 20, 20]);
  H.eq('just past the limit keeps half', score([line('a', 10, 'fail', 5.0001, 5)]).value, 50);
  H.eq(`${SPAN} points past the limit keeps nothing`, score([line('a', 10, 'fail', 25, 5)]).value, 0);
  H.eq('far past the limit is not below zero', score([line('a', 10, 'fail', 100, 5)]).value, 0);
  H.eq('a test of the whole schedule keeps all or nothing', score([line('a', 10, 'fail', 100, 0, 'schedule'), line('b', 30, 'pass', 0, 0, 'schedule')]).value, 75);
  s = score([line('a', 50, 'pass'), line('b', 50, 'unavailable')]);
  H.deep('half the weight is enough for a score', [s.value, s.coverage, s.confidence, s.lines[1].kept], [100, 50, 'Low', null]);
  H.eq('under half gives no score', score([line('a', 49, 'pass'), line('b', 51, 'unavailable')]).value, null);
  H.eq('65% is medium', score([line('a', 65, 'pass'), line('b', 35, 'unavailable')]).confidence, 'Medium');
  H.eq('85% is high', score([line('a', 85, 'pass'), line('b', 15, 'unavailable')]).confidence, 'High');
  s = score([line('a', 10, 'unavailable'), line('b', 5, 'unavailable')]);
  H.deep('nothing checked', [s.value, s.coverage, s.confidence], [null, 0, 'Low']);
  H.deep('no weights', [score([line('a', 0, 'info')]).value, score([]).value], [null, null]);

  const schedule = chain(2, { T1: { totalFloat: 50 } });
  const full = inspect(schedule);
  const sum = RULES.reduce((n, x) => n + x.weight, 0);
  H.eq('information checks carry no weight', RULES.filter(x => x.limit === null).every(x => x.weight === 0), true);
  H.eq('the total is the sum of the weights', full.score.total, sum);
  /* High float is the only fault: 1 of 4 is 25%, twenty past the limit. */
  H.eq('one fault costs its own weight', full.score.value, Math.round((full.score.covered - 5) / full.score.covered * 100));
  H.eq('a changed weight is used', inspect(schedule, { weights: { high: 0 } }).score.value, 100);
  H.eq('a changed limit is used', inspect(schedule, { limits: { high: 25 } }).score.value, 100);
  H.eq('an information check cannot be given a weight', inspect(schedule, { weights: { near: 9 }, limits: { near: 1 } }).checks.find(c => c.key === 'near').weight, 0);
  H.eq('a changed threshold is used', only(schedule, 'high', { highFloat: 50 }).status, 'pass');
  H.eq('settings do not leak into the defaults', JSON.stringify([DEFAULTS.limits, DEFAULTS.weights, DEFAULTS.highFloat]), '[{},{},44]');
}

function words() {
  H.suite('numbers and dates in words');
  H.eq('no minus zero', M.formatNumber(-0.04), '0');
  H.eq('no minus zero days', M.days(-0.04), '0 working days');
  H.eq('no minus zero counts', M.count(-0, 'day'), '0 days');
  H.eq('a small negative keeps its sign', M.days(-0.06), '-0.1 working days');
  H.eq('one', M.days(1), '1 working day');
  H.eq('a date that does not exist is not moved to one that does', parseIsoDay('2026-02-31'), null);
  H.eq('29 February in a leap year', M.isoDay(parseIsoDay('2028-02-29')), '2028-02-29');
  H.eq('a day number out of range prints nothing', M.formatDay(1e12), '');
  H.eq('and has no ISO form', M.isoDay(1e12), '');
}

function run() {
  words();
  calculation();
  circles();
  pathChecks();
  checks();
  scores();
}

module.exports = { title: TITLE, run, simulate, randomSchedule, MON };

/* node tests/checker-engine.js --deep compares ten times as many networks. */
if (require.main === module) {
  run();
  H.report(TITLE);
}
