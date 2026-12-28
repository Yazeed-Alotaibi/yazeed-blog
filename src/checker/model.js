/* The one schedule shape every other module reads. No DOM, no network.

   Dates are whole days since 1 January 1970. Durations, lags and float are in
   working days of the activity's own calendar. null always means "the file did
   not say", and no module may turn a null into a zero.

   schedule = {
     format   'xer' | 'p6xml' | 'mspdi' | 'table'
     file     name of the file it came from
     project  { id, name, dataDate, mustFinish, plannedStart, dataDateFrom }
     activities [ activity ]          links [ { from, to, type, lag } ]
     calendars  Map(id -> calendar)   notes [ string ]
     has      which optional fields the file carries at all
   }
   activity = {
     i, id, uid, name, wbs [names from the top], row,
     type 'task' | 'start' | 'finish' | 'loe' | 'summary'
     status 'open' | 'active' | 'done'
     duration, remaining, percent, totalFloat, freeFloat,
     start, finish (current dates), actualStart, actualFinish,
     baseStart, baseFinish, constraints [ { type, date } ],
     calendar, resources, cost, longest,
     unreadConstraint  true when the file names a constraint type nobody knows,
                       false when it names one with nothing to hold, else null
     before, after   true when it is linked to work outside this file
   }
   from and to in a link are positions in `activities`. */
'use strict';

const DAY = 86400000;

/* A failure the reader can act on. Any other error is a bug. */
class ScheduleError extends Error {}
const fail = message => { throw new ScheduleError(message); };

const LIMITS = {
  fileBytes: 80 * 1024 * 1024,
  /* A small .xlsx can unpack to gigabytes, so the unpacked size is capped too. */
  partBytes: 160 * 1024 * 1024,
  rows: 120000,
  columns: 250,
  sheets: 12
};

const CONSTRAINTS = {
  asap: 'As soon as possible', alap: 'As late as possible',
  snet: 'Start no earlier than', fnet: 'Finish no earlier than',
  snlt: 'Start no later than', fnlt: 'Finish no later than',
  so: 'Start on', fo: 'Finish on', ms: 'Mandatory start', mf: 'Mandatory finish'
};
/* Dates the network cannot move. Microsoft Project's "Must" types and P6's
   "On" and "Mandatory" types all hold a date in both directions. */
const HARD = new Set(['so', 'fo', 'ms', 'mf']);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/* Days a Date can hold. Anything else has no name and prints nothing. */
const isDay = day => typeof day === 'number' && Math.abs(day) <= 1e8;
const formatDay = day => {
  if (!isDay(day)) return '';
  const date = new Date(day * DAY);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
};
const isoDay = day => !isDay(day) ? '' : new Date(day * DAY).toISOString().slice(0, 10);
const parseIsoDay = text => {
  const time = /^\d{4}-\d{2}-\d{2}/.test(text || '') ? Date.parse(text.slice(0, 10)) : NaN;
  /* 31 February is read as 3 March by the browser. Here it is no date. */
  return Number.isNaN(time) || !isoDay(time / DAY).endsWith(text.slice(8, 10)) ? null : time / DAY;
};
/* Adding zero turns -0 into 0, which would otherwise print as "-0". */
const tenth = n => Math.round(n * 10) / 10 + 0;
const formatNumber = n => tenth(n).toLocaleString('en');
const count = (n, noun, many) => `${(n + 0).toLocaleString('en')} ${n === 1 ? noun : many || noun + 's'}`;
const days = n => count(tenth(n), 'working day');

/* ── calendars ───────────────────────────────────────────────────── */

/* week is seven booleans from Sunday. exceptions maps a day to true (working)
   or false (holiday). */
function makeCalendar({ id = '', name = '', hours = 8, week = [false, true, true, true, true, true, false], exceptions = new Map() } = {}) {
  return { id, name, hours: hours > 0 ? hours : 8, week: week.some(Boolean) ? week : [true, true, true, true, true, true, true], exceptions };
}
const isWorking = (calendar, day) => {
  const special = calendar.exceptions.get(day);
  return special === undefined ? calendar.week[(((day + 4) % 7) + 7) % 7] : special;
};

/* Continuous working time on one calendar. A point is a day number plus the
   fraction of that day's work already done, so part-days survive. */
function clock(calendar) {
  /* Match the CPM horizon. Infinity lets calculate report its usual
     "too far" result without allocating a calendar beyond that date. */
  const lastDay = 4e6;
  const origin = 0;
  const forward = [0];  /* working days in [origin, origin + n) */
  const perWeek = calendar.week.filter(Boolean).length;
  const grow = n => {
    for (let i = forward.length; i <= n; i += 1) forward.push(forward[i - 1] + (isWorking(calendar, origin + i - 1) ? 1 : 0));
  };
  const worked = point => {
    const day = Math.max(0, Math.floor(point));
    if (!Number.isFinite(day) || day >= lastDay) return Infinity;
    grow(day + 1);
    return forward[day] + (forward[day + 1] - forward[day]) * Math.max(0, point - day);
  };
  /* The point at which `amount` days of work are done. `next` picks the start
     of the following shift instead of the end of the one just finished. */
  const at = (amount, next) => {
    if (amount <= 0 && !next) return 0;
    const whole = next ? Math.floor(amount + 1e-9) : Math.ceil(amount - 1e-9);
    if (!Number.isFinite(whole) || whole > lastDay) return Infinity;
    while (forward[forward.length - 1] < whole + 1) {
      if (forward.length > lastDay) {
        if (next || forward[lastDay] < whole) return Infinity;
        break;
      }
      grow(Math.min(lastDay, forward.length + 400 + Math.ceil(whole / perWeek)));
    }
    let low = 0;
    let high = forward.length - 1;
    if (next) {
      while (low < high) { const mid = (low + high + 1) >> 1; if (forward[mid] <= whole) low = mid; else high = mid - 1; }
      return low + Math.max(0, amount - whole);
    }
    while (low < high) { const mid = (low + high) >> 1; if (forward[mid] >= whole) high = mid; else low = mid + 1; }
    return low - (whole - amount);
  };
  return {
    worked,
    add: (point, amount, next) => at(worked(point) + amount, next),
    between: (from, to) => worked(to) - worked(from)
  };
}

const isMilestone = a => a.type === 'start' || a.type === 'finish';
const label = a => a.id ? `${a.id} ${a.name}`.trim() : a.name;

function makeActivity(fields) {
  return {
    i: 0, id: '', uid: '', name: '', wbs: [], row: null, type: 'task', status: 'open',
    duration: null, remaining: null, percent: null, totalFloat: null, freeFloat: null,
    start: null, finish: null, actualStart: null, actualFinish: null, baseStart: null, baseFinish: null,
    constraints: [], unreadConstraint: null, calendar: '', resources: null, cost: null, longest: null, before: false, after: false,
    ...fields
  };
}

/* Readers can declare actual-date fields even when every cell is empty.
   Native schedules carry these fields by default, table mappings vary. */
function makeSchedule({ format, has = {}, file = '', project = {}, activities, links = [], calendars = new Map(), notes = [] }) {
  activities.forEach((a, i) => { a.i = i; });
  const actualFields = has.actuals ?? ['xer', 'p6xml', 'mspdi'].includes(format);
  const some = key => activities.some(a => a[key] !== null);
  return {
    format, file,
    project: { id: '', name: '', dataDate: null, mustFinish: null, plannedStart: null, dataDateFrom: '', ...project },
    activities, links, calendars, notes,
    has: {
      links: true, constraints: true, type: true,
      duration: some('duration'), remaining: some('remaining'), totalFloat: some('totalFloat'), freeFloat: some('freeFloat'),
      dates: some('start') || some('finish'), actuals: actualFields || some('actualStart') || some('actualFinish'), percent: some('percent'),
      baseline: some('baseFinish'), resources: some('resources'), wbs: activities.some(a => a.wbs.length), id: activities.some(a => a.id)
    }
  };
}

module.exports = {
  DAY, LIMITS, CONSTRAINTS, HARD, ScheduleError, fail, formatDay, isoDay, parseIsoDay, formatNumber, count, days,
  makeCalendar, isWorking, clock, isMilestone, label, makeActivity, makeSchedule
};
