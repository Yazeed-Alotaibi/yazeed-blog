/* Primavera P6: the .xer table export and the P6 XML export.

   XER field names follow Oracle's XER Import/Export Data Map Guide. P6 stores
   durations, float and lag in hours, so each is divided by the hours per day of
   the activity's own calendar. */
'use strict';

const { fail, count, parseIsoDay, parseMoment, makeCalendar, makeActivity, makeSchedule } = require('./model.js');
const { child, all, value } = require('./xml.js');

const CONSTRAINT = {
  CS_MSO: 'so', CS_MSOB: 'snlt', CS_MSOA: 'snet', CS_MEO: 'fo', CS_MEOB: 'fnlt', CS_MEOA: 'fnet',
  CS_ALAP: 'alap', CS_MANDSTART: 'ms', CS_MANDFIN: 'mf',
  'Start On': 'so', 'Start On or Before': 'snlt', 'Start On or After': 'snet', 'Finish On': 'fo', 'Finish On or Before': 'fnlt',
  'Finish On or After': 'fnet', 'As Late As Possible': 'alap', 'Mandatory Start': 'ms', 'Mandatory Finish': 'mf'
};
const TYPE = {
  TT_Task: 'task', TT_Rsrc: 'task', TT_LOE: 'loe', TT_Mile: 'start', TT_FinMile: 'finish', TT_WBS: 'summary',
  'Task Dependent': 'task', 'Resource Dependent': 'task', 'Level of Effort': 'loe', 'Start Milestone': 'start', 'Finish Milestone': 'finish', 'WBS Summary': 'summary'
};
const STATUS = { TK_NotStart: 'open', TK_Active: 'active', TK_Complete: 'done', 'Not Started': 'open', 'In Progress': 'active', Completed: 'done' };
const LINK = {
  PR_FS: 'FS', PR_SS: 'SS', PR_FF: 'FF', PR_SF: 'SF',
  'Finish to Start': 'FS', 'Start to Start': 'SS', 'Finish to Finish': 'FF', 'Start to Finish': 'SF'
};

/* A blank cell means "not stated". Decimal commas appear in some locales. */
const number = cell => {
  if (cell === undefined || cell === null || cell === '') return null;
  const n = Number(String(cell).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/* What P6 schedules with and the page's own path calculation does not. The
   keys are the facts each reader can see on one unfinished activity. */
const UNREAD = {
  suspended: 'Suspended work: the page’s own path calculation ignores suspend and resume dates, so its path can differ from P6.',
  alap: 'As Late As Possible constraints: the page’s own path calculation schedules that work as early as it can, so its path can differ from P6.',
  resource: 'Resource-dependent activities: the page’s own path calculation uses the activity calendar, not the resource calendar, so its path can differ from P6.',
  expected: 'Expected finish dates: the page’s own path calculation ignores them, so its path can differ from P6.'
};
const unreadNotes = facts => Object.keys(UNREAD).filter(key => facts.some(f => f[key])).map(key => UNREAD[key]);
/* One shift as [from, to] in fractions of 24 hours. P6 XML names the last
   minute worked, 11:59, where an .xer names the close, 12:00. */
const shift = (from, to) => {
  const minutes = text => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
  const start = minutes(from);
  const close = minutes(to) + (minutes(to) % 5 === 4 ? 1 : 0);
  return [start / 1440, close > start ? close / 1440 : 1];
};
const inOrder = list => list.sort((a, b) => a[0] - b[0]);
/* A calendar whose days carry no readable hours keeps to whole days. */
const withShifts = (shifts, shiftsOn) => shifts.some(list => list.length) ? { shifts, shiftsOn } : {};

/* ── xer ─────────────────────────────────────────────────────────── */

function tables(text) {
  const found = new Map();
  let table = null;
  for (const line of text.split(/\r\n|\n|\r/)) {
    const cells = line.split('\t');
    if (cells[0] === '%T') { table = { fields: [], rows: [] }; found.set(cells[1].trim(), table); }
    else if (cells[0] === '%F' && table) table.fields = cells.slice(1).map(f => f.trim());
    else if (cells[0] === '%R' && table) {
      const row = {};
      table.fields.forEach((field, i) => { row[field] = (cells[i + 1] ?? '').trim(); });
      table.rows.push(row);
    }
  }
  return found;
}

/* A calendar can stand on another one. It takes over the days off of that
   calendar, except for the days it sets itself. */
function inherit(calendars) {
  const settled = new Set();
  const settle = (calendar, below) => {
    if (settled.has(calendar) || below.has(calendar)) return;
    below.add(calendar);
    const base = calendars.get(calendar.base);
    if (base) {
      settle(base, below);
      if (calendar.shifts) calendar.shiftsOn = new Map([...(base.shiftsOn || []), ...calendar.shiftsOn]);
      calendar.exceptions = new Map([...base.exceptions, ...calendar.exceptions]);
    }
    settled.add(calendar);
  };
  for (const calendar of calendars.values()) settle(calendar, new Set());
  return calendars;
}

/* clndr_data is nested "(0||1(s|08:00|f|16:00)())" text. Only two parts matter
   here: which weekdays carry hours, and the exception days with or without. */
function xerCalendar(row) {
  const data = row.clndr_data || '';
  const week = [];
  const shifts = Array.from({ length: 7 }, () => []);
  const shiftsOn = new Map();
  const read = text => inOrder([...text.matchAll(/s\|(\d\d:\d\d)\|f\|(\d\d:\d\d)/g)].map(s => shift(s[1], s[2])));
  const days = data.indexOf('DaysOfWeek');
  const special = data.indexOf('Exceptions');
  if (days >= 0) {
    const part = data.slice(days, special > days ? special : undefined);
    for (const m of part.matchAll(/\(0\|\|([1-7])\(\)\s*\(((?:[^()]|\([^()]*\)|\((?:[^()]|\([^()]*\))*\))*)\)/g)) {
      week[Number(m[1]) - 1] = /s\|\d/.test(m[2]);
      shifts[Number(m[1]) - 1] = read(m[2]);
    }
  }
  const exceptions = new Map();
  if (special >= 0) {
    const part = data.slice(special);
    const marks = [...part.matchAll(/d\|(\d{4,6})/g)];
    /* Exception days count from 30 December 1899, as spreadsheets do. */
    marks.forEach((m, i) => {
      const own = part.slice(m.index, marks[i + 1]?.index);
      exceptions.set(Number(m[1]) - 25569, /s\|\d/.test(own));
      shiftsOn.set(Number(m[1]) - 25569, read(own));
    });
  }
  const hours = number(row.day_hr_cnt) || 8;
  return { ...makeCalendar({
    id: row.clndr_id, name: row.clndr_name, hours, exceptions, ...withShifts(shifts, shiftsOn),
    ...(week.some(Boolean) ? { week: Array.from({ length: 7 }, (_, i) => !!week[i]) } : {})
  }), base: row.base_clndr_id || '' };
}

function readXer(text) {
  const found = tables(text);
  const rows = name => found.get(name)?.rows || [];
  if (!rows('PROJECT').length) fail('No project was found in this .xer file.');
  if (!rows('TASK').length) fail('This .xer file has a project but no activities.');
  if (!found.get('TASK').fields.includes('task_code')) {
    fail('This .xer file has no task_code column in its TASK table. Export it with the standard XER layout that includes task_code as the activity ID.');
  }
  const calendars = inherit(new Map(rows('CALENDAR').map(row => [row.clndr_id, xerCalendar(row)])));
  const wbs = new Map(rows('PROJWBS').map(row => [row.wbs_id, row]));
  const trail = id => {
    const names = [];
    const seen = new Set();
    for (let row = wbs.get(id); row && !seen.has(row.wbs_id); row = wbs.get(row.parent_wbs_id)) {
      seen.add(row.wbs_id);
      if (row.proj_node_flag !== 'Y') names.unshift(row.wbs_name || row.wbs_short_name);
    }
    return names;
  };
  const trails = new Map([...wbs.keys()].map(id => [id, trail(id)]));
  const loads = new Map();
  for (const row of rows('TASKRSRC')) {
    const load = loads.get(row.task_id) || { count: 0, cost: 0 };
    load.count += 1;
    load.cost += number(row.target_cost) || 0;
    loads.set(row.task_id, load);
  }
  const loaded = found.has('TASKRSRC');
  const everyTask = new Set(rows('TASK').map(row => row.task_id));

  const schedules = rows('PROJECT').map(project => {
    const mine = rows('TASK').filter(row => row.proj_id === project.proj_id);
    const place = new Map();
    const activities = mine.map((row, i) => {
      place.set(row.task_id, i);
      const hours = calendars.get(row.clndr_id)?.hours || 8;
      const inDays = cell => { const n = number(cell); return n === null ? null : n / hours; };
      const status = STATUS[row.status_code] || 'open';
      const duration = inDays(row.target_drtn_hr_cnt);
      const remaining = inDays(row.remain_drtn_hr_cnt);
      const percent = row.complete_pct_type === 'CP_Phys' ? number(row.phys_complete_pct)
        : status === 'done' ? 100 : status === 'open' ? 0 : duration && remaining !== null ? Math.max(0, (1 - remaining / duration) * 100) : null;
      const actualStart = parseIsoDay(row.act_start_date);
      const actualFinish = parseIsoDay(row.act_end_date);
      return makeActivity({
        id: row.task_code, uid: row.task_id, name: row.task_name, wbs: trails.get(row.wbs_id) || [],
        type: TYPE[row.task_type] || 'task', status, duration, remaining, percent,
        /* P6 leaves float blank on finished work. */
        totalFloat: status === 'done' ? null : inDays(row.total_float_hr_cnt), freeFloat: status === 'done' ? null : inDays(row.free_float_hr_cnt),
        start: actualStart ?? parseIsoDay(row.early_start_date) ?? parseIsoDay(row.target_start_date),
        finish: actualFinish ?? parseIsoDay(row.early_end_date) ?? parseIsoDay(row.target_end_date),
        actualStart, actualFinish, actualStartAt: parseMoment(row.act_start_date), actualFinishAt: parseMoment(row.act_end_date),
        constraints: [[row.cstr_type, row.cstr_date], [row.cstr_type2, row.cstr_date2]]
          .filter(([type]) => CONSTRAINT[type]).map(([type, date]) => ({ type: CONSTRAINT[type], date: parseIsoDay(date), at: parseMoment(date) })),
        unreadConstraint: [row.cstr_type, row.cstr_type2].some(type => type && !CONSTRAINT[type]) || null,
        calendar: row.clndr_id, resources: loaded ? loads.get(row.task_id)?.count || 0 : null, cost: loaded ? loads.get(row.task_id)?.cost || 0 : null,
        longest: row.driving_path_flag ? row.driving_path_flag === 'Y' : null
      });
    });
    const rule = rows('SCHEDOPTIONS').find(row => row.proj_id === project.proj_id);
    const notes = unreadNotes(mine.filter(row => STATUS[row.status_code] !== 'done').map(row => ({
      suspended: !!row.suspend_date,
      alap: [row.cstr_type, row.cstr_type2].some(type => CONSTRAINT[type] === 'alap'),
      resource: row.task_type === 'TT_Rsrc',
      expected: !!row.expect_end_date && rule?.sched_use_expect_end_flag !== 'N'
    })));
    const links = [];
    let outside = 0;
    for (const row of rows('TASKPRED')) {
      const to = place.get(row.task_id);
      const from = place.get(row.pred_task_id);
      if (to === undefined && from === undefined) continue;
      if (to === undefined) { activities[from].after = true; outside += 1; continue; }
      if (from === undefined) { activities[to].before = true; outside += 1; continue; }
      const hours = calendars.get(activities[from].calendar)?.hours || 8;
      const lag = number(row.lag_hr_cnt);
      links.push({ from, to, type: LINK[row.pred_type] || 'FS', lag: lag === null ? 0 : lag / hours });
    }
    if (outside) notes.push(`${count(outside, 'link')} to another project. ${outside === 1 ? 'It counts' : 'They count'} as a link, but the other activity is not in this file.`);
    if (rule && rule.sched_retained_logic === 'N') notes.push('This schedule was run with progress override or actual dates. The page’s own path calculation uses retained logic, so its float can differ.');
    return makeSchedule({
      format: 'xer', activities, links, calendars, notes,
      project: {
        id: project.proj_short_name, name: rows('PROJWBS').find(row => row.proj_id === project.proj_id && row.proj_node_flag === 'Y')?.wbs_name || project.proj_short_name,
        dataDate: parseIsoDay(project.last_recalc_date), dataDateFrom: project.last_recalc_date ? 'file' : '', mustFinish: parseIsoDay(project.plan_end_date),
        plannedStart: parseIsoDay(project.plan_start_date),
        dataDateAt: parseMoment(project.last_recalc_date), mustFinishAt: parseMoment(project.plan_end_date), plannedStartAt: parseMoment(project.plan_start_date),
        lagCalendar: { rcal_Successor: 'successor', rcal_24Hour: 'always', rcal_ProjDefault: project.clndr_id }[rule?.sched_calendar_on_relationship_lag] || '',
        lagFromActual: rule?.sched_lag_early_start_flag === 'N'
      }
    });
  }).filter(schedule => schedule.activities.length);
  if (!schedules.length) fail('No activities were found in this .xer file.');
  return schedules.map((schedule, _, list) => {
    if (everyTask.size && list.length > 1) schedule.notes.unshift(`This file holds ${count(list.length, 'project')}.`);
    return schedule;
  });
}

/* ── P6 XML ──────────────────────────────────────────────────────── */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function xmlCalendar(node) {
  const works = parent => all(parent, 'WorkTime').some(w => value(w, 'Start'));
  const read = parent => inOrder(all(parent, 'WorkTime').filter(w => value(w, 'Start') && value(w, 'Finish')).map(w => shift(value(w, 'Start'), value(w, 'Finish'))));
  const week = Array(7).fill(false);
  const shifts = Array.from({ length: 7 }, () => []);
  const shiftsOn = new Map();
  for (const day of all(child(node, 'StandardWorkWeek'), 'StandardWorkHours')) {
    const at = WEEKDAYS.indexOf(value(day, 'DayOfWeek'));
    if (at >= 0) { week[at] = works(day); shifts[at] = read(day); }
  }
  const exceptions = new Map();
  for (const day of all(child(node, 'HolidayOrExceptions'), 'HolidayOrException')) {
    const date = parseIsoDay(value(day, 'Date'));
    if (date !== null) { exceptions.set(date, works(day)); shiftsOn.set(date, read(day)); }
  }
  const hours = number(value(node, 'HoursPerDay')) || 8;
  return { ...makeCalendar({ id: value(node, 'ObjectId'), name: value(node, 'Name'), hours, exceptions, ...withShifts(shifts, shiftsOn), ...(week.some(Boolean) ? { week } : {}) }), base: value(node, 'BaseCalendarObjectId') || '' };
}

function readP6Xml(root) {
  const shared = new Map(all(root, 'Calendar').map(node => [value(node, 'ObjectId'), xmlCalendar(node)]));
  const one = (node, baseline) => {
    const calendars = inherit(new Map([...shared, ...all(node, 'Calendar').map(c => [value(c, 'ObjectId'), xmlCalendar(c)])]));
    const wbs = new Map(all(node, 'WBS').map(w => [value(w, 'ObjectId'), { name: value(w, 'Name') || value(w, 'Code'), parent: value(w, 'ParentObjectId') }]));
    const trail = id => {
      const names = [];
      const seen = new Set();
      for (let at = id; wbs.has(at) && !seen.has(at); at = wbs.get(at).parent) { seen.add(at); names.unshift(wbs.get(at).name); }
      return names;
    };
    const trails = new Map([...wbs.keys()].map(id => [id, trail(id)]));
    const loads = new Map();
    for (const r of all(node, 'ResourceAssignment')) {
      const id = value(r, 'ActivityObjectId');
      const load = loads.get(id) || { count: 0, cost: 0 };
      load.count += 1;
      load.cost += number(value(r, 'PlannedCost')) || 0;
      loads.set(id, load);
    }
    const place = new Map();
    const activities = all(node, 'Activity').map((a, i) => {
      place.set(value(a, 'ObjectId'), i);
      const calendar = value(a, 'CalendarObjectId');
      const hours = calendars.get(calendar)?.hours || 8;
      const inDays = name => { const n = number(value(a, name)); return n === null ? null : n / hours; };
      const date = name => parseIsoDay(value(a, name));
      const status = STATUS[value(a, 'Status')] || 'open';
      const percent = number(value(a, 'PercentComplete'));
      return makeActivity({
        id: value(a, 'Id'), uid: value(a, 'ObjectId'), name: value(a, 'Name'), wbs: trails.get(value(a, 'WBSObjectId')) || [],
        type: TYPE[value(a, 'Type')] || 'task', status, duration: inDays('PlannedDuration'), remaining: inDays('RemainingDuration'),
        percent: percent === null ? null : percent * 100,
        totalFloat: status === 'done' ? null : inDays('TotalFloat') ?? inDays('RemainingTotalFloat'), freeFloat: status === 'done' ? null : inDays('FreeFloat'),
        start: date('ActualStartDate') ?? date('StartDate') ?? date('RemainingEarlyStartDate') ?? date('PlannedStartDate'),
        finish: date('ActualFinishDate') ?? date('FinishDate') ?? date('RemainingEarlyFinishDate') ?? date('PlannedFinishDate'),
        actualStart: date('ActualStartDate'), actualFinish: date('ActualFinishDate'),
        actualStartAt: parseMoment(value(a, 'ActualStartDate')), actualFinishAt: parseMoment(value(a, 'ActualFinishDate')),
        constraints: [['PrimaryConstraintType', 'PrimaryConstraintDate'], ['SecondaryConstraintType', 'SecondaryConstraintDate']]
          .filter(([type]) => CONSTRAINT[value(a, type)]).map(([type, when]) => ({ type: CONSTRAINT[value(a, type)], date: date(when), at: parseMoment(value(a, when)) })),
        unreadConstraint: ['PrimaryConstraintType', 'SecondaryConstraintType'].some(type => value(a, type) && !CONSTRAINT[value(a, type)]) || null,
        calendar, resources: loads.size ? loads.get(value(a, 'ObjectId'))?.count || 0 : null, cost: loads.size ? loads.get(value(a, 'ObjectId'))?.cost || 0 : null
      });
    });
    const links = [];
    let outside = 0;
    for (const r of all(node, 'Relationship')) {
      const from = place.get(value(r, 'PredecessorActivityObjectId'));
      const to = place.get(value(r, 'SuccessorActivityObjectId'));
      if (from === undefined && to === undefined) continue;
      if (to === undefined) { activities[from].after = true; outside += 1; continue; }
      if (from === undefined) { activities[to].before = true; outside += 1; continue; }
      links.push({ from, to, type: LINK[value(r, 'Type')] || 'FS', lag: (number(value(r, 'Lag')) || 0) / (calendars.get(activities[from].calendar)?.hours || 8) });
    }
    const schedule = makeSchedule({
      format: 'p6xml', activities, links, calendars,
      notes: [...(outside ? [`${count(outside, 'link')} to another project.`] : []), ...unreadNotes(all(node, 'Activity').filter(a => STATUS[value(a, 'Status')] !== 'done').map(a => ({
        suspended: !!value(a, 'SuspendDate'),
        alap: ['PrimaryConstraintType', 'SecondaryConstraintType'].some(name => CONSTRAINT[value(a, name)] === 'alap'),
        resource: value(a, 'Type') === 'Resource Dependent',
        expected: !!value(a, 'ExpectedFinishDate')
      })))],
      project: {
        id: value(node, 'Id'), name: value(node, 'Name') || value(node, 'Id'), dataDate: parseIsoDay(value(node, 'DataDate')),
        dataDateFrom: value(node, 'DataDate') ? 'file' : '', mustFinish: parseIsoDay(value(node, 'MustFinishByDate')),
        plannedStart: parseIsoDay(value(node, 'PlannedStartDate')),
        dataDateAt: parseMoment(value(node, 'DataDate')), mustFinishAt: parseMoment(value(node, 'MustFinishByDate')), plannedStartAt: parseMoment(value(node, 'PlannedStartDate'))
      }
    });
    if (baseline) schedule.project.name += ' (baseline)';
    return schedule;
  };
  const projects = all(root, 'Project').map(node => one(node, false));
  const baselines = all(root, 'BaselineProject').map(node => ({ node, schedule: one(node, true) }));
  /* A baseline exported beside its project supplies the baseline dates. */
  all(root, 'Project').forEach((node, i) => {
    const wanted = value(node, 'CurrentBaselineProjectObjectId');
    const match = baselines.find(b => wanted && value(b.node, 'ObjectId') === wanted);
    if (!match) return;
    const dates = new Map(match.schedule.activities.map(a => [a.id, a]));
    for (const a of projects[i].activities) { const b = dates.get(a.id); if (b) { a.baseStart = b.start; a.baseFinish = b.finish; } }
    projects[i].has.baseline = projects[i].activities.some(a => a.baseFinish !== null);
  });
  const found = [...projects, ...baselines.map(b => b.schedule)].filter(s => s.activities.length);
  if (!found.length) fail('No activities were found in this P6 XML file.');
  return found;
}

module.exports = { readXer, readP6Xml };
