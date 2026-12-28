/* Microsoft Project XML (MSPDI). Lag and slack are tenths of a minute and
   durations are ISO 8601 hours, as Microsoft's XML schema reference states. */
'use strict';

const { fail, count, parseIsoDay, makeCalendar, makeActivity, makeSchedule } = require('./model.js');
const { child, all, value } = require('./xml.js');

const CONSTRAINT = { 1: 'alap', 2: 'so', 3: 'fo', 4: 'snet', 5: 'snlt', 6: 'fnet', 7: 'fnlt' };
const LINK = { 0: 'FF', 1: 'FS', 2: 'SF', 3: 'SS' };
/* Lag formats that run around the clock, and those that are a percentage. */
const ELAPSED = new Set(['4', '6', '8', '10', '12', '36', '38', '40', '42', '44']);
const PERCENT = new Set(['19', '20', '51', '52']);

const number = text => text === '' || !Number.isFinite(Number(text)) ? null : Number(text);
const hoursIn = text => {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/.exec(text);
  return m ? (Number(m[1]) || 0) * 24 + (Number(m[2]) || 0) + (Number(m[3]) || 0) / 60 + (Number(m[4]) || 0) / 3600 : null;
};

function readCalendar(node, parents, hours) {
  const base = parents.get(value(node, 'BaseCalendarUID'));
  const week = base ? base.week.slice() : [false, true, true, true, true, true, false];
  const exceptions = new Map(base ? base.exceptions : []);
  const span = (from, to, working) => {
    if (from === null || to === null) return;
    for (let d = from; d <= Math.min(to, from + 400); d += 1) exceptions.set(d, working);
  };
  for (const day of all(child(node, 'WeekDays'), 'WeekDay')) {
    const type = Number(value(day, 'DayType'));
    const working = value(day, 'DayWorking') === '1';
    if (type >= 1 && type <= 7) week[type - 1] = working;
    else { const time = child(day, 'TimePeriod'); span(parseIsoDay(value(time, 'FromDate')), parseIsoDay(value(time, 'ToDate')), working); }
  }
  let repeating = 0;
  for (const e of all(child(node, 'Exceptions'), 'Exception')) {
    const time = child(e, 'TimePeriod');
    const from = parseIsoDay(value(time, 'FromDate'));
    const to = parseIsoDay(value(time, 'ToDate'));
    const kind = value(e, 'Type');
    /* 1 is a daily run of dates. Weekly, monthly and yearly patterns are not read. */
    if (kind === '' || kind === '1') span(from, to, value(e, 'DayWorking') === '1');
    else repeating += 1;
  }
  return { calendar: makeCalendar({ id: value(node, 'UID'), name: value(node, 'Name'), hours, week, exceptions }), repeating };
}

function readMspdi(root) {
  const hours = (number(value(root, 'MinutesPerDay')) || 480) / 60;
  const notes = [];
  const calendars = new Map();
  let repeating = 0;
  const nodes = all(child(root, 'Calendars'), 'Calendar').sort((a, b) => Number(value(b, 'IsBaseCalendar')) - Number(value(a, 'IsBaseCalendar')));
  for (const node of nodes) {
    const read = readCalendar(node, calendars, hours);
    calendars.set(value(node, 'UID'), read.calendar);
    repeating += read.repeating;
  }
  if (repeating) notes.push(`${count(repeating, 'repeating calendar exception')} not read. The page’s own path calculation may count ${repeating === 1 ? 'that day' : 'those days'} as working days.`);
  const standard = value(root, 'CalendarUID');
  if (calendars.has(standard)) { const first = calendars.get(standard); calendars.delete(standard); const rest = [...calendars]; calendars.clear(); calendars.set(standard, first); rest.forEach(([k, v]) => calendars.set(k, v)); }

  const loads = new Map();
  for (const a of all(child(root, 'Assignments'), 'Assignment')) {
    if (Number(value(a, 'ResourceUID')) < 0) continue;
    const id = value(a, 'TaskUID');
    loads.set(id, (loads.get(id) || 0) + 1);
  }
  const tasks = all(child(root, 'Tasks'), 'Task').filter(t => value(t, 'UID') !== '0' && value(t, 'IsNull') !== '1');
  const inactive = tasks.filter(t => value(t, 'Active') === '0').length;
  const used = tasks.filter(t => value(t, 'Active') !== '0');
  if (inactive) notes.push(`${count(inactive, 'inactive task')} left out.`);
  if (!used.length) fail('No tasks were found in this Microsoft Project XML file.');

  const place = new Map();
  const trail = [];
  const manual = used.filter(t => value(t, 'Manual') === '1' && value(t, 'Summary') !== '1').length;
  if (manual) notes.push(`${count(manual, 'task')} scheduled manually in Microsoft Project. ${manual === 1 ? 'Its dates do' : 'Their dates do'} not follow the links.`);
  const activities = used.map((t, i) => {
    place.set(value(t, 'UID'), i);
    const date = name => parseIsoDay(value(t, name));
    const inDays = name => { const h = hoursIn(value(t, name)); return h === null ? null : h / hours; };
    const slack = name => { const n = number(value(t, name)); return n === null ? null : n / 600 / hours; };
    const summary = value(t, 'Summary') === '1';
    const level = number(value(t, 'OutlineLevel')) || 1;
    trail.length = Math.min(trail.length, Math.max(0, level - 1));
    const wbs = trail.slice();
    if (summary) trail.push(value(t, 'Name'));
    const percent = number(value(t, 'PercentComplete'));
    const actualStart = date('ActualStart');
    const actualFinish = date('ActualFinish');
    const status = actualFinish !== null || percent === 100 ? 'done' : actualStart !== null || percent > 0 ? 'active' : 'open';
    const base = all(t, 'Baseline').find(b => value(b, 'Number') === '0' || value(b, 'Number') === '');
    const stated = value(t, 'ConstraintType');
    const kind = CONSTRAINT[stated];
    const calendar = value(t, 'CalendarUID');
    return makeActivity({
      id: value(t, 'ID') || value(t, 'UID'), uid: value(t, 'UID'), name: value(t, 'Name'), wbs,
      type: summary ? 'summary' : value(t, 'Milestone') === '1' ? 'finish' : 'task', status,
      duration: inDays('Duration'), remaining: inDays('RemainingDuration'), percent,
      totalFloat: status === 'done' ? null : slack('TotalSlack'), freeFloat: status === 'done' ? null : slack('FreeSlack'),
      start: date('Start'), finish: date('Finish'), actualStart, actualFinish,
      baseStart: base ? parseIsoDay(value(base, 'Start')) : null, baseFinish: base ? parseIsoDay(value(base, 'Finish')) : null,
      constraints: kind ? [{ type: kind, date: date('ConstraintDate') }] : [],
      /* 0 is "as soon as possible", which holds nothing. */
      unreadConstraint: stated ? !kind && stated !== '0' : null,
      calendar: calendars.has(calendar) ? calendar : standard, resources: loads.size ? loads.get(value(t, 'UID')) || 0 : null
    });
  });

  const links = [];
  let outside = 0;
  let shares = 0;
  let elapsed = 0;
  used.forEach((t, to) => {
    for (const p of all(t, 'PredecessorLink')) {
      const from = place.get(value(p, 'PredecessorUID'));
      if (from === undefined || value(p, 'CrossProject') === '1') { activities[to].before = true; outside += 1; continue; }
      const format = value(p, 'LagFormat');
      let lag = (number(value(p, 'LinkLag')) || 0) / 600 / hours;
      if (lag && PERCENT.has(format)) { shares += 1; lag = null; }
      else if (lag && ELAPSED.has(format)) { elapsed += 1; lag = lag * hours / 24 * 5 / 7; }
      links.push({ from, to, type: LINK[value(p, 'Type')] || 'FS', lag });
    }
  });
  if (outside) notes.push(`${count(outside, 'link')} to a task that is not in this file.`);
  if (shares) notes.push(`${count(shares, 'percentage lag')} left out of the lag checks.`);
  if (elapsed) notes.push(`${count(elapsed, 'elapsed lag')} converted to working days at five days a week.`);
  /* Project writes StatusDate only when the planner has set one. */
  const status = parseIsoDay(value(root, 'StatusDate'));
  return [makeSchedule({
    format: 'mspdi', activities, links, calendars, notes,
    project: { id: value(root, 'UID'), name: value(root, 'Title') || value(root, 'Name').replace(/\.\w+$/, ''), dataDate: status, dataDateFrom: status === null ? '' : 'file' }
  })];
}

module.exports = { readMspdi, hoursIn };
