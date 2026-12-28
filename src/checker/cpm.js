/* An independent critical-path calculation, used to test the network and never
   to replace the dates in a file. Forward and backward pass on each activity's
   own calendar, lags on the predecessor's calendar, retained logic for work in
   progress. It does not level resources or read P6 schedule options.

   Conventions, where tools differ:
   - A lag is over when its last hour is worked, so a successor on a longer
     week can start on a day its predecessor does not work.
   - Lag from the start of work in progress counts from its actual start.
   - Start On and Finish On give way to the logic and then show negative float.
     Mandatory dates replace the logic, in both passes.
   - A started activity ignores start constraints, and finish constraints only
     limit its late finish.
   - Every open end may float to the last finish. A must-finish-by date for the
     whole project is not applied.
   - Until work starts, nothing begins before the project's planned start. P6
     scheduled one public file this way. Its guides do not say so.
   - A finish milestone's late finish is the close of a day its own calendar
     works, so it lends no extra day to a predecessor on a longer week. */
'use strict';

const { clock, makeCalendar } = require('./model.js');

/* Past these the dates mean nothing and the calendars would fill the memory. */
const MOST_DAYS = 1e6;
const LAST_DAY = 4e6;
const invalidDay = day => day !== null && (!Number.isFinite(day) || day < 0 || day >= LAST_DAY);
const dateError = () => ({ ok: false, reason: 'The dates run too far into the future to calculate with.' });
const MOMENT = 1e-7;

function graph(schedule) {
  const n = schedule.activities.length;
  const before = Array.from({ length: n }, () => []);
  const after = Array.from({ length: n }, () => []);
  schedule.links.forEach((link, k) => { before[link.to].push(k); after[link.from].push(k); });
  return { before, after };
}

/* Kahn's order. Whatever is left over sits on a loop or behind one. */
function order(schedule, net) {
  const waiting = net.before.map(list => list.length);
  const queue = [];
  waiting.forEach((w, i) => { if (!w) queue.push(i); });
  for (let head = 0; head < queue.length; head += 1) {
    for (const k of net.after[queue[head]]) {
      const to = schedule.links[k].to;
      waiting[to] -= 1;
      if (!waiting[to]) queue.push(to);
    }
  }
  return queue;
}

/* Tarjan's strongly connected components, without recursion: each group of
   activities that wait for each other, smallest member first. */
function loops(schedule, net = graph(schedule)) {
  const n = schedule.activities.length;
  const index = new Int32Array(n).fill(-1);
  const low = new Int32Array(n);
  const onStack = new Uint8Array(n);
  const stack = [];
  const found = [];
  let next = 0;
  for (let root = 0; root < n; root += 1) {
    if (index[root] >= 0) continue;
    const work = [[root, 0]];
    while (work.length) {
      const frame = work[work.length - 1];
      const v = frame[0];
      if (frame[1] === 0) { index[v] = low[v] = next; next += 1; stack.push(v); onStack[v] = 1; }
      const edges = net.after[v];
      if (frame[1] < edges.length) {
        const w = schedule.links[edges[frame[1]]].to;
        frame[1] += 1;
        if (index[w] < 0) work.push([w, 0]);
        else if (onStack[w]) low[v] = Math.min(low[v], index[w]);
        continue;
      }
      work.pop();
      if (work.length) { const up = work[work.length - 1][0]; low[up] = Math.min(low[up], low[v]); }
      if (low[v] !== index[v]) continue;
      const group = [];
      let w;
      do { w = stack.pop(); onStack[w] = 0; group.push(w); } while (w !== v);
      if (group.length > 1 || edges.some(k => schedule.links[k].to === v)) found.push(group.sort((a, b) => a - b));
    }
  }
  return found;
}

/* options.extra: { i, days } adds work to one activity, for the path test.
   options.constraints: false ignores date constraints. */
function calculate(schedule, options = {}) {
  const { activities, links } = schedule;
  const net = options.net || graph(schedule);
  const sequence = options.sequence || order(schedule, net);
  if (sequence.length < activities.length) return { ok: false, reason: 'The network has a loop, so no order of work exists.' };
  if (activities.some(a => a.duration === null && a.remaining === null && a.status !== 'done' && a.type !== 'summary')) {
    return { ok: false, reason: 'Some unfinished activities have no duration.' };
  }
  if (activities.some(a => Math.max(a.duration, a.remaining) > MOST_DAYS) || links.some(l => Math.abs(l.lag) > MOST_DAYS)) {
    return { ok: false, reason: 'A duration or lag is too long to calculate with.' };
  }
  if (links.some(link => link.lag === null)) return { ok: false, reason: 'Some links have no readable lag.' };
  const clocks = options.clocks || new Map();
  const fallback = schedule.calendars.values().next().value || makeCalendar();
  const clockOf = a => {
    const calendar = schedule.calendars.get(a.calendar) || fallback;
    if (!clocks.has(calendar)) clocks.set(calendar, clock(calendar));
    return clocks.get(calendar);
  };
  let first = Infinity;
  for (const a of activities) {
    if (a.actualStart !== null && a.actualStart < first) first = a.actualStart;
    if (a.start !== null && a.start < first) first = a.start;
  }
  const dataDate = schedule.project.dataDate ?? (first === Infinity ? 20000 : first);
  const planned = schedule.project.plannedStart ?? null;
  const unstarted = activities.every(a => a.status === 'open');
  const floor = unstarted && planned !== null && planned > dataDate ? planned : dataDate;
  const useConstraints = options.constraints !== false;
  /* The clock grows its working-day table from day zero on every lookup. */
  const used = [dataDate, floor, ...activities.flatMap(a => [a.actualStart, a.actualFinish,
    ...(a.status === 'done' ? [a.start, a.finish] : []),
    ...(useConstraints ? a.constraints.map(c => c.date) : [])])];
  if (used.some(day => day !== null && day < 0)) return { ok: false, reason: 'Some dates are before 1970, too early to calculate with.' };
  if (used.some(invalidDay)) return dateError();
  const n = activities.length;
  const work = activities.map(a => {
    const left = a.status === 'done' || a.type === 'start' || a.type === 'finish' ? 0 : a.remaining ?? a.duration ?? 0;
    return Math.max(0, left) + (options.extra && options.extra.i === a.i ? options.extra.days : 0);
  });
  const es = new Float64Array(n);
  const ef = new Float64Array(n);
  const driver = new Int32Array(n).fill(-1);
  const milestone = i => work[i] === 0;
  const counts = i => activities[i].type !== 'loe' && activities[i].type !== 'summary';

  for (const i of sequence) {
    const a = activities[i];
    const time = clockOf(a);
    if (a.status === 'done') {
      ef[i] = a.actualFinish !== null ? a.actualFinish + (a.type === 'start' ? 0 : 1) : a.finish !== null ? a.finish + 1 : dataDate;
      es[i] = a.actualStart ?? a.start ?? ef[i];
      continue;
    }
    let begin = a.status === 'open' ? floor : dataDate;
    let reachDriver = -1;
    let reach = -Infinity;  /* the earliest finish that a finish link or date allows */
    for (const k of net.before[i]) {
      const link = links[k];
      const p = link.from;
      if (!counts(p)) continue;
      const theirs = clockOf(activities[p]);
      const lag = link.lag;
      const from = link.type === 'SS' || link.type === 'SF' ? (activities[p].status === 'open' ? es[p] : activities[p].actualStart ?? es[p]) : ef[p];
      let point = lag ? theirs.add(from, lag, false) : from;
      if (link.type === 'FF' || link.type === 'SF') {
        if (point > reach) { reach = point; reachDriver = k; }
        if (work[i]) point = time.add(point, -work[i], true);
      }
      if (point > begin + 1e-9) { begin = point; driver[i] = k; }
    }
    if (useConstraints && a.status === 'open') {
      for (const c of a.constraints) {
        if (c.date === null) continue;
        const soonest = c.type === 'snet' || c.type === 'so' ? c.date : c.type === 'fnet' || c.type === 'fo' ? (work[i] ? time.add(c.date + 1, -work[i], true) : c.date + 1) : -Infinity;
        /* When the date holds the start, no link drives it. */
        if (soonest > begin) { if (time.worked(soonest) > time.worked(begin) + 1e-9) driver[i] = -1; begin = soonest; }
        if ((c.type === 'fnet' || c.type === 'fo') && c.date + 1 > reach) { reach = c.date + 1; reachDriver = -1; }
      }
      for (const c of a.constraints) {
        if (c.date === null) continue;
        /* The link that would have driven it stays on the path, so that the
           path test can show the fixed date does not move. */
        if (c.type === 'ms') { begin = c.date; reach = -Infinity; }
        if (c.type === 'mf') { reachDriver = -1; begin = work[i] ? time.add(c.date + 1, -work[i], true) : c.date + 1; reach = c.date + 1; }
      }
    }
    if (milestone(i)) es[i] = ef[i] = a.type === 'start' ? time.add(begin, 0, true) : begin;
    else {
      es[i] = time.add(begin, 0, true);
      const finish = time.add(es[i], work[i], false);
      /* A finish link can extend into a day off without moving the start. */
      if (reach > finish + 1e-9 && reachDriver >= 0) driver[i] = reachDriver;
      ef[i] = Math.max(finish, reach);
    }
    if (invalidDay(ef[i])) return dateError();
  }

  /* The finish is the last unfinished work. Finished work counts only when
     nothing else is left. */
  const left = activities.some((a, i) => counts(i) && a.status !== 'done');
  let end = -Infinity;
  let last = -1;
  for (let i = 0; i < n; i += 1) if (counts(i) && (!left || activities[i].status !== 'done') && (ef[i] > end || (ef[i] === end && !net.after[i].length))) { end = ef[i]; last = i; }
  if (last < 0) return { ok: false, reason: 'There are no activities to calculate.' };

  const lf = new Float64Array(n).fill(end);
  /* Late starts are kept apart from late finishes. The same amount of work may
     be left at the close of one shift and the start of the next, but on another
     calendar those two moments can be days apart. */
  const ls = new Float64Array(n);
  const float = new Float64Array(n);
  /* Work cannot start on a day off, so there the limit is a moment before the
     shift ahead of it closed. That moment matters: a lag or another calendar
     counted from the close itself would allow days that do not exist. */
  const inShift = (time, point) => time.add(point, 0, true) > point + 1e-9 ? time.add(point, 0, false) - MOMENT : point;
  for (let s = sequence.length - 1; s >= 0; s -= 1) {
    const i = sequence[s];
    const a = activities[i];
    const time = clockOf(a);
    let limit = end;
    let startLimit = Infinity;
    for (const k of net.after[i]) {
      const link = links[k];
      const q = link.to;
      if (!counts(q) || activities[q].status === 'done') continue;
      let point = (link.type === 'FF' || link.type === 'SF') && activities[q].type !== 'start' ? lf[q] : ls[q];
      if (link.lag) point = time.add(point, -link.lag, true); /* the latest moment from which the lag still ends in time */
      if (link.type === 'SS' || link.type === 'SF') {
        if (a.status !== 'open') continue;
        if (work[i] || a.type === 'start') point = inShift(time, point);
        startLimit = Math.min(startLimit, point);
        if (work[i]) point = time.add(point, work[i], true);
      }
      limit = Math.min(limit, point);
    }
    if (useConstraints && a.status !== 'done') {
      const latest = c => work[i] || a.type === 'start' ? inShift(time, c.date) : c.date;
      const byStart = c => work[i] ? time.add(latest(c), work[i], true) : latest(c);
      for (const c of a.constraints) {
        if (c.date === null) continue;
        if (c.type === 'fnlt' || c.type === 'fo' || c.type === 'mf') limit = Math.min(limit, c.date + 1);
        if (a.status === 'open' && (c.type === 'snlt' || c.type === 'so')) { limit = Math.min(limit, byStart(c)); startLimit = Math.min(startLimit, latest(c)); }
      }
      if (a.status === 'open') for (const c of a.constraints) {
        if (c.date === null) continue;
        if (c.type === 'ms') { limit = Math.min(end, byStart(c)); startLimit = c.date; }
        if (c.type === 'mf') { limit = c.date + 1; startLimit = Infinity; }
      }
    }
    lf[i] = limit;
    if (!work[i] && a.type === 'finish') {
      /* Never earlier than the milestone itself, or a day off reads as lateness. */
      const close = time.add(limit, 0, false);
      lf[i] = close >= ef[i] - 1e-9 ? close : Math.min(limit, ef[i]);
    }
    ls[i] = Math.min(startLimit, work[i] ? time.add(limit, -work[i], true) : lf[i]);
    if (work[i] || a.type === 'start') ls[i] = inShift(time, ls[i]);
    float[i] = Math.round(time.between(ef[i], lf[i]) * 1e5) / 1e5 + 0;
  }

  /* The longest path: walk back from the last finish through driving links. */
  const path = [];
  for (let i = last; i >= 0 && path.length <= n;) {
    path.push(i);
    if (activities[i].status === 'done' || driver[i] < 0) break;
    i = links[driver[i]].from;
  }
  return { ok: true, es, ef, lf, float, end, last, driver, path: path.reverse(), dataDate, start: floor, clocks, net, sequence, work, clockOf };
}

/* Point 12 of the DCMA assessment. Add a large delay to a critical activity
   and see whether the finish moves by the same amount. The activity is the
   first on the path whose own length, not just its start, drives what follows.
   Where a date holds the finish and no work leads to it, the work with the
   least float is tried instead, and the delay is made longer by that float.

   Movement is counted in working days of the delayed activity. Work after it
   may then meet more holidays than before, which moves the finish a little
   further than the delay. That is the calendar and not the logic, so `moved`
   never exceeds `expected`. Only a finish that moves too little is a fault. */
function pathTest(schedule, base = calculate(schedule)) {
  if (!base.ok) return { ok: false, reason: base.reason };
  const { activities, links } = schedule;
  const usable = i => activities[i].status !== 'done' && base.work[i] > 0;
  let start = base.path.find((i, at) => usable(i) && (at + 1 === base.path.length || links[base.driver[base.path[at + 1]]].type[0] === 'F'));
  let spare = 0;
  if (start === undefined) {
    activities.forEach((a, i) => {
      if (usable(i) && a.type !== 'loe' && a.type !== 'summary' && (start === undefined || base.float[i] < base.float[start])) start = i;
    });
    if (start === undefined) return { ok: false, reason: 'No unfinished work is left on the critical path.' };
    spare = Math.max(0, base.float[start]);
  }
  const added = 600 + Math.ceil(spare);
  const expected = added - spare;
  const slipped = calculate(schedule, { extra: { i: start, days: added }, net: base.net, sequence: base.sequence, clocks: base.clocks });
  if (!slipped.ok) return { ok: false, reason: slipped.reason };
  const moved = Math.min(expected, base.clockOf(activities[start]).between(base.ef[base.last], slipped.ef[base.last]));
  return { ok: true, passed: moved >= expected * 0.98, activity: start, added, expected, moved };
}

module.exports = { graph, order, loops, calculate, pathTest };
