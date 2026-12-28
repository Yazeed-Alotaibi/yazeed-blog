/* The schedule readers: what each format says, what a blank means, and what a
   damaged or hostile file does.

   Every expected value here is worked out from the text of the fixture (or the
   small inline text next to it), not copied from what the reader prints. The
   arithmetic is in the comments where it is not obvious. Where a reader
   disagrees with the file, the assertion stays and the test is red.

   run() is synchronous, so tests/run.js can call it. runAsync() covers
   openFile, which is async, and .xlsx. Run directly, both are executed. */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const H = require('./harness');
const { ScheduleError, LIMITS, parseIsoDay, isoDay, isWorking } = require('../src/checker/model.js');
const { readXer, readP6Xml } = require('../src/checker/primavera.js');
const { readMspdi } = require('../src/checker/msproject.js');
const { parseXml } = require('../src/checker/xml.js');
const { inspect } = require('../src/checker/checks.js');
const { openFile } = require('../src/checker/import.js');
const { fromTable, matchColumns, findHeader, parseCsv, decodeText, toDays, toDay } = require('../src/checker/table.js');
const XLSX = require('../src/site/scripts/xlsx.js');

const TITLE = 'Schedule readers: formats, blanks and hostile input';
const FIXTURES = path.join(__dirname, 'fixtures', 'checker');
const fixture = name => decodeText(fs.readFileSync(path.join(FIXTURES, name)));
const day = parseIsoDay;
/* Dates as ISO strings, so the expected lists read like the file does. */
const iso = list => list.map(d => (d === null ? null : isoDay(d)));
const column = (schedule, key) => schedule.activities.map(a => a[key]);

/* Asserts that fn throws a ScheduleError whose message matches `words`. */
function refuses(label, fn, words) {
  let error = null;
  try { fn(); } catch (e) { error = e; }
  H.check(label, error instanceof ScheduleError && (!words || words.test(error.message)),
    error ? `${error.name}: ${error.message}` : 'nothing was thrown');
}
async function refusesAsync(label, fn, words) {
  let error = null;
  try { await fn(); } catch (e) { error = e; }
  H.check(label, error instanceof ScheduleError && (!words || words.test(error.message)),
    error ? `${error.name}: ${error.message}` : 'nothing was thrown');
}

/* A CSV parsed the way openTable parses it, without the async wrapper. */
function csvTable(text) {
  const rows = parseCsv(text);
  const header = findHeader(rows).index;
  return { rows, header, date1904: false, columns: matchColumns(rows[header] || []) };
}

function gapSuite() {
  H.suite('csv: a mapped column is a field the file carries, even when blank');
  const run = (csv, key) => {
    const table = csvTable(csv);
    const report = inspect(fromTable(table, table.columns, { dataDate: day('2026-12-28') }), {});
    return { ...report.checks.find(c => c.key === key), ids: report.findings.filter(f => f.check === key).map(f => f.evidence) };
  };
  const blank = run('Activity ID,Activity Name,Percent Complete,Actual Start,Actual Finish\nA,Dig,50,,\nB,Pour,100,,\n', 'progress');
  H.deep('blank actual columns do not hide missing dates', blank.ids, ['50% complete without an actual start', '100% complete without an actual finish. 100% complete without an actual start']);
  H.eq('a file without those columns is not faulted', run('Activity ID,Activity Name,Percent Complete\nA,Dig,50\nB,Pour,100\n', 'progress').found, 0);
  H.deep('only the mapped column is asked for', run('Activity ID,Activity Name,Percent Complete,Actual Finish\nB,Pour,100,\n', 'progress').ids, ['100% complete without an actual finish']);
  H.eq('work out of order needs actual starts', run('Activity ID,Activity Name,Predecessors,Actual Finish\nA,Dig,,\nB,Pour,A,\n', 'sequence').reason, 'Needs links and actual dates.');

  H.suite('csv: a constraint type nobody recognised was not checked');
  const held = rows => run('Activity ID,Activity Name,Primary Constraint\n' + rows.map((c, i) => `A${i},Work ${i},${c}`).join('\n') + '\n', 'hard');
  const part = held(['Start On', 'Wobble', '']);
  H.deep('an unknown type is a gap, not a pass', [part.status, part.found, part.base, part.gap], ['fail', 1, 2, 1]);
  const soft = held(['As Soon As Possible', 'Wobble']);
  H.deep('a recognised as-soon-as-possible still counts as checked', [soft.status, soft.base, soft.gap], ['pass', 1, 1]);
  H.eq('all unknown stays unavailable', held(['Wobble', '']).status, 'unavailable');
  H.eq('nothing recognised on any open activity', held(['Wobble', 'Wibble']).status, 'unavailable');
  const xml = fixture('fitout.xml').replace('<ConstraintType>2</ConstraintType>', '<ConstraintType>99</ConstraintType>');
  H.eq('ms project: the unknown number is flagged', readMspdi(parseXml(xml))[0].activities.filter(a => a.unreadConstraint === true).length, 1);
  const xer = fixture('quay.xer').replace('CS_MANDFIN', 'CS_WOBBLE');
  H.eq('xer: the unknown code is flagged', readXer(xer)[0].activities.filter(a => a.unreadConstraint === true).length, 1);
}

/* ── the Primavera .xer ───────────────────────────────────────────── */

function xerSuite() {
  H.suite('xer: quay.xer holds two projects');
  const [quay, road] = readXer(fixture('quay.xer'));
  H.eq('two projects are read from one file', readXer(fixture('quay.xer')).length, 2);
  H.eq('QUAY id is the short name', quay.project.id, 'QUAY');
  H.eq('QUAY name is its summary WBS name', quay.project.name, 'Quay wall repair');
  H.eq('data date is the recalculation date', iso([quay.project.dataDate])[0], '2026-12-28');
  H.eq('data date is marked as from the file', quay.project.dataDateFrom, 'file');
  H.eq('the planned end is read', iso([quay.project.mustFinish])[0], '2027-03-01');
  H.eq('ROAD has no planned end, so none is invented', road.project.mustFinish, null);
  H.check('a shared-file note says the file holds two projects', quay.notes.includes('This file holds 2 projects.'), quay.notes.join(' | '));
  H.eq('QUAY has seven activities', quay.activities.length, 7);
  H.eq('ROAD has one activity', road.activities.length, 1);
  H.deep('QUAY activity IDs', column(quay, 'id'), ['Q1000', 'Q1010', 'Q1020', 'Q1030', 'Q1900', 'Q1910', 'Q9999']);
  H.deep('QUAY activity names', column(quay, 'name'), ['Notice to proceed', 'Cast caissons', 'Divers inspect', 'Place armour rock', 'Supervision', 'Marine summary', 'Handover']);
  H.deep('TT_Mile, TT_LOE, TT_WBS and TT_FinMile become start, loe, summary and finish',
    column(quay, 'type'), ['start', 'task', 'task', 'task', 'loe', 'summary', 'finish']);
  H.deep('TT_Rsrc is a task', road.activities.map(a => a.type), ['task']);
  H.deep('TK_Complete, TK_Active and TK_NotStart become done, active and open',
    column(quay, 'status'), ['done', 'active', 'active', 'open', 'open', 'open', 'open']);
  H.deep('the calendar of each activity is its own clndr_id', column(quay, 'calendar'), ['1', '1', '1', '2', '1', '1', '1']);

  H.suite('xer: durations and float are in hours, divided by the activity\'s own calendar');
  /* Calendar 1 is 8 hours a day, calendar 2 is 10. Q1030 uses calendar 2 and
     every number on it is in hours, so 50 h is 5 days, not 6.25. */
  H.deep('durations in days: 0, 160/8, 80/8, 50/10, 200/8, 200/8, 0',
    column(quay, 'duration'), [0, 20, 10, 5, 25, 25, 0]);
  H.deep('remaining in days: 0, 40/8, 8/8, 50/10, 200/8, 200/8, 0',
    column(quay, 'remaining'), [0, 5, 1, 5, 25, 25, 0]);
  H.deep('percent complete: 100, (1 - 40/160) = 75, (1 - 8/80) = 90, physical 0, then 0',
    column(quay, 'percent').map(p => (p === null ? null : Math.round(p * 1e6) / 1e6)), [100, 75, 90, 0, 0, 0, 0]);
  H.deep('total float in days: blank on finished work, 0, 0, -30/10, 0, 0, 0',
    column(quay, 'totalFloat'), [null, 0, 0, -3, 0, 0, 0]);
  H.deep('free float in days: blank on finished work, 0, 0, 5/10, 0, 0, 0',
    column(quay, 'freeFloat'), [null, 0, 0, 0.5, 0, 0, 0]);
  H.deep('a road activity uses its own 8-hour calendar: 80 h is 10 days', road.activities[0].duration, 10);
  H.deep('and 80 h remaining is 10 days', road.activities[0].remaining, 10);

  H.suite('xer: dates, WBS trail and resources');
  H.deep('start: the actual start where there is one, else the early start',
    iso(column(quay, 'start')), ['2026-12-01', '2026-12-02', '2026-12-20', '2027-01-05', null, null, null]);
  H.deep('finish: the early finish, or the target finish when the early one is blank',
    iso(column(quay, 'finish')), ['2026-12-01', '2027-01-04', '2026-12-28', '2027-01-11', null, null, '2027-01-11']);
  H.deep('actual start is kept apart from the planned one', iso(column(quay, 'actualStart')), ['2026-12-01', '2026-12-02', '2026-12-20', null, null, null, null]);
  H.deep('no activity in quay.xer has an actual finish date', column(quay, 'actualFinish'), [null, null, null, null, null, null, null]);
  H.deep('WBS trail has the project summary left out and the rest from the top',
    quay.activities.map(a => a.wbs.length), [2, 2, 2, 2, 1, 1, 1]);
  H.deep('the trail starts with the first real WBS level', quay.activities.map(a => a.wbs[0]), Array(7).fill('Marine works'));
  H.deep('ROAD activity sits directly under the project, so no trail', road.activities[0].wbs, []);
  H.deep('a resource count is read where TASKRSRC is in the file: Q1010 has two, others zero',
    column(quay, 'resources'), [0, 2, 0, 0, 0, 0, 0]);
  H.eq('and its target cost is read with a decimal comma', column(quay, 'cost')[1], 1500.5);

  H.suite('xer: constraints');
  H.deep('CS_MSOA is Start On or After (snet) and CS_MEOB is Finish On or Before (fnlt)',
    quay.activities[3].constraints.map(c => [c.type, isoDay(c.date)]), [['snet', '2027-01-05'], ['fnlt', '2027-01-07']]);
  H.deep('CS_MANDFIN is a mandatory finish on 11 January', quay.activities[6].constraints.map(c => [c.type, isoDay(c.date)]), [['mf', '2027-01-11']]);
  H.deep('an activity with no constraint has an empty list, not a null', quay.activities[1].constraints, []);

  H.suite('xer: link types and lags');
  /* Lag is in hours and counted on the calendar of the predecessor.
     PR_SS 16 h on calendar 1 (8 h) is 2 days; PR_FS -8 h is -1 day;
     PR_FF 20 h on calendar 2 (10 h) is 2 days. */
  H.deep('the four links inside QUAY, with lags in days',
    quay.links.map(l => [l.from, l.to, l.type, l.lag]),
    [[0, 1, 'FS', 0], [1, 2, 'SS', 2], [1, 3, 'FS', -1], [3, 6, 'FF', 2]]);
  H.check('the link to a task in ROAD marks QUAY\'s activity as after',
    quay.activities[3].after === true && quay.activities[0].after === false);
  H.check('a predecessor outside the file marks its successor as before',
    quay.activities[6].before === true && road.activities[0].before === true);
  H.check('two links to another project are counted in a note',
    quay.notes.some(n => n.startsWith('2 links to another project.')), quay.notes.join(' | '));
  H.check('ROAD says its SCHEDOPTIONS ran without retained logic',
    road.notes.some(n => /progress override or actual dates/.test(n)), road.notes.join(' | '));
  H.check('ROAD has no links inside its own file, only the one that leaves it', road.links.length === 0);

  H.suite('xer: the planned start, and what the page’s own path does not read');
  const small = ({ task = {}, status = 'TK_NotStart', saturday = '', options = 'Y' } = {}) => {
    const fields = { task_id: '1', proj_id: '1', clndr_id: '1', task_code: 'A', task_name: 'A', task_type: 'TT_Task', status_code: status,
      target_drtn_hr_cnt: '8', remain_drtn_hr_cnt: '8', cstr_type: '', suspend_date: '', expect_end_date: '', ...task };
    const day = (n, hours) => `(0||${n}()(${hours ? `(0||0(s|08:00|f|${hours})())` : ''}))`;
    const data = `(0||CalendarData()((0||DaysOfWeek()(${[1, 2, 3, 4, 5, 6, 7].map(n => day(n, n === 1 ? '' : n === 7 ? saturday : '16:00')).join('')}))(0||Exceptions()())))`;
    const table = (name, row) => [`%T\t${name}`, `%F\t${Object.keys(row).join('\t')}`, `%R\t${Object.values(row).join('\t')}`];
    return readXer(['ERMHDR\t23.12',
      ...table('PROJECT', { proj_id: '1', proj_short_name: 'P', plan_start_date: '2026-03-02 00:00', last_recalc_date: '2026-02-02 00:00' }),
      ...table('CALENDAR', { clndr_id: '1', day_hr_cnt: '8', clndr_data: data }),
      ...table('SCHEDOPTIONS', { proj_id: '1', sched_use_expect_end_flag: options }),
      ...table('TASK', fields), '%E'].join('\n'))[0];
  };
  const unread = options => small(options).notes.filter(n => /page’s own path calculation/.test(n)).map(n => n.split(':')[0]);
  H.eq('the planned start is read', iso([small().project.plannedStart])[0], '2026-03-02');
  H.deep('a plain schedule gets no warning', unread(), []);
  H.deep('suspended work is named', unread({ task: { suspend_date: '2026-02-03 08:00' } }), ['Suspended work']);
  H.deep('As Late As Possible is named', unread({ task: { cstr_type: 'CS_ALAP' } }), ['As Late As Possible constraints']);
  H.deep('resource-dependent work is named', unread({ task: { task_type: 'TT_Rsrc' } }), ['Resource-dependent activities']);
  H.deep('an expected finish is named', unread({ task: { expect_end_date: '2026-03-09 16:00' } }), ['Expected finish dates']);
  H.deep('unless P6 was told to ignore it', unread({ task: { expect_end_date: '2026-03-09 16:00' }, options: 'N' }), []);
  H.deep('a half-day Saturday is named', unread({ saturday: '12:00' }), ['Calendars with uneven working days']);
  H.deep('a full Saturday is not', unread({ saturday: '16:00' }), []);
  H.deep('finished work raises no warning', unread({ status: 'TK_Complete', saturday: '12:00', task: { task_type: 'TT_Rsrc', suspend_date: '2026-01-03 08:00' } }), []);

  H.suite('xer: calendars with holidays and weekdays');
  const five = quay.calendars.get('1');
  const sunThu = quay.calendars.get('2');
  H.eq('calendar 1 is "Five day" at 8 hours', five.hours, 8);
  H.eq('calendar 2 is 10 hours', sunThu.hours, 10);
  H.eq('a Monday is a working day', isWorking(five, day('2026-12-28')), true);
  H.eq('a Sunday is not on the five-day week', isWorking(five, day('2026-12-27')), false);
  H.eq('1 January 2027 is a holiday on calendar 1', isWorking(five, day('2027-01-01')), false);
  H.eq('9 January 2027, a Saturday, is an exception that works', isWorking(five, day('2027-01-09')), true);
  H.eq('calendar 2 works on a Sunday', isWorking(sunThu, day('2026-12-27')), true);
  H.eq('calendar 2 does not work on a Friday', isWorking(sunThu, day('2027-01-01')), false);
  H.eq('calendar 2 has its own holiday on Monday 4 January 2027', isWorking(sunThu, day('2027-01-04')), false);

  H.suite('xer: not stated stays null');
  const noResources = readXer(fixture('quay.xer').replace(/%T\tTASKRSRC[\s\S]*?(?=%E)/, ''))[0];
  H.deep('without TASKRSRC, resources are null for every activity', column(noResources, 'resources'), Array(7).fill(null));
  H.eq('and the file says so', noResources.has.resources, false);
  H.eq('a file with no baseline has no baseline dates', column(quay, 'baseStart').every(d => d === null), true);
  H.eq('no baseline finish either', column(quay, 'baseFinish').every(d => d === null), true);

  H.suite('xer: names are plain text');
  const hostile = fixture('quay.xer')
    .replace('Cast caissons', '<img src=x onerror=alert(1)>')
    .replace('Divers inspect', '=1+1');
  const names = readXer(hostile)[0];
  H.deep('an HTML tag and a formula stay as typed', [names.activities[1].name, names.activities[2].name], ['<img src=x onerror=alert(1)>', '=1+1']);
}

/* ── the P6 XML export ────────────────────────────────────────────── */

function p6Suite() {
  H.suite('p6 xml: quay-p6.xml and its baseline');
  const [quay, baseline] = readP6Xml(parseXml(fixture('quay-p6.xml')));
  H.eq('the project and its baseline come back as two schedules', readP6Xml(parseXml(fixture('quay-p6.xml'))).length, 2);
  H.eq('project name has the entity &amp; decoded', quay.project.name, 'Quay wall & apron');
  H.eq('project ID', quay.project.id, 'QUAY');
  H.eq('data date', iso([quay.project.dataDate])[0], '2026-12-28');
  H.eq('the planned end', iso([quay.project.mustFinish])[0], '2027-03-01');
  H.eq('the baseline is named as one', baseline.project.name, 'Quay wall (baseline)');
  H.deep('activity IDs', column(quay, 'id'), ['Q1010', 'Q1020']);
  H.deep('CDATA name is read, with its angle brackets and ampersand kept', column(quay, 'name'), ['Cast <caissons> & cure', 'Place rock']);
  H.deep('Task Dependent is a task', column(quay, 'type'), ['task', 'task']);
  H.deep('In Progress is active and Not Started is open', column(quay, 'status'), ['active', 'open']);
  H.deep('durations in days: 160 h / 8, 50 h / 10 (Site calendar is 10 hours)', column(quay, 'duration'), [20, 5]);
  H.deep('remaining in days: 40 / 8, 50 / 10', column(quay, 'remaining'), [5, 5]);
  H.deep('percent: 0.75 is 75 per cent', column(quay, 'percent'), [75, 0]);
  H.deep('total float in days: -8 / 8 and 20 / 10', column(quay, 'totalFloat'), [-1, 2]);
  H.deep('free float: 0 is stated as 0', column(quay, 'freeFloat'), [0, 0]);
  H.deep('start: the actual start, else the planned one', iso(column(quay, 'start')), ['2026-12-02', '2027-01-05']);
  H.deep('finish: the planned finish, since there is no actual one', iso(column(quay, 'finish')), ['2027-01-04', '2027-01-11']);
  H.deep('the WBS trail of both is the one WBS level in the file', quay.activities.map(a => a.wbs), [['Marine works'], ['Marine works']]);
  H.deep('a resource count and planned cost come from ResourceAssignment; none assigned is zero here',
    [column(quay, 'resources'), column(quay, 'cost')], [[1, 0], [1500.5, 0]]);
  H.deep('Finish On or Before is fnlt', quay.activities[1].constraints.map(c => [c.type, isoDay(c.date)]), [['fnlt', '2027-01-20']]);
  H.deep('no constraint is an empty list', quay.activities[0].constraints, []);
  H.deep('Finish to Start, lag 16 h on calendar 1 (8 h) is 2 days',
    quay.links.map(l => [l.from, l.to, l.type, l.lag]), [[0, 1, 'FS', 2]]);
  H.check('a link to activity 900, which is not in the file, marks the activity as after',
    quay.activities[1].after === true && quay.activities[0].after === false);
  H.check('the note counts one link to another project',
    quay.notes.some(n => n === '1 link to another project.'), quay.notes.join(' | '));

  H.suite('p6 xml: baseline dates');
  H.deep('baseline dates come from the baseline project, by activity ID',
    [iso([quay.activities[0].baseStart])[0], iso([quay.activities[0].baseFinish])[0]], ['2026-12-01', '2026-12-28']);
  H.deep('an activity with no baseline row keeps null, not a copy of the current date',
    [quay.activities[1].baseStart, quay.activities[1].baseFinish], [null, null]);
  H.eq('the baseline schedule holds its own activity', baseline.activities.length, 1);
  H.deep('and its start and finish', iso([baseline.activities[0].start, baseline.activities[0].finish]), ['2026-12-01', '2026-12-28']);

  H.suite('p6 xml: calendars with holidays');
  const global = quay.calendars.get('1');
  H.eq('the global calendar is 8 hours', global.hours, 8);
  H.eq('1 January 2027 is a holiday', isWorking(global, day('2027-01-01')), false);
  H.eq('9 January 2027 is a working Saturday', isWorking(global, day('2027-01-09')), true);
  H.eq('a Monday works', isWorking(global, day('2026-12-28')), true);
  /* Site (calendar 2) has BaseCalendarObjectId 1 and no week of its own. In
     P6 a calendar inherits its base's holidays, so 1 January must be a holiday
     here too. */
  H.eq('the Site calendar inherits its base\'s 1 January holiday',
    isWorking(quay.calendars.get('2'), day('2027-01-01')), false);

  H.suite('p6 xml: not stated stays null');
  const bare = readP6Xml(parseXml(`<APIBusinessObjects><Project><ObjectId>5</ObjectId><Id>X</Id>
    <Activity><ObjectId>1</ObjectId><Id>A1</Id><Name>Plain</Name><Type>Task Dependent</Type><Status>Not Started</Status><CalendarObjectId>9</CalendarObjectId></Activity>
    </Project></APIBusinessObjects>`))[0];
  H.deep('an activity with no dates or durations has nulls', [bare.activities[0].duration, bare.activities[0].start, bare.activities[0].totalFloat, bare.activities[0].percent], [null, null, null, null]);
  H.deep('and no constraint type is an empty list, so no constraint is claimed', bare.activities[0].constraints, []);
  H.eq('the project has no data date, which is null', bare.project.dataDate, null);
}

/* ── the Microsoft Project XML ────────────────────────────────────── */

function msSuite() {
  H.suite('ms project xml: fitout.xml');
  const [fit] = readMspdi(parseXml(fixture('fitout.xml')));
  H.eq('the project title is read, not the file name', fit.project.name, 'Office fit-out');
  H.deep('the status date is the data date, marked as from the file', [iso([fit.project.dataDate])[0], fit.project.dataDateFrom], ['2026-12-28', 'file']);
  H.deep('UIDs 0 and 5 and the inactive UID 6 are left out; activities are UIDs 1, 2, 3, 4 and 7',
    column(fit, 'id'), ['1', '2', '3', '4', '7']);
  H.deep('names', column(fit, 'name'), ['Fit-out', 'Partitions', 'Paint dries', 'Floors', 'Handover']);
  H.deep('summary, task, task, task and a milestone', column(fit, 'type'), ['summary', 'task', 'task', 'task', 'finish']);
  H.deep('no status on a summary is open, started is active, the rest open', column(fit, 'status'), ['open', 'active', 'open', 'open', 'open']);
  /* MinutesPerDay is 480, so 8 hours a day. Durations are ISO 8601 hours. */
  H.deep('durations in days: PT80H, PT40H, PT72H, PT16H, PT0H, over 8', column(fit, 'duration'), [10, 5, 9, 2, 0]);
  H.deep('remaining: blank stays null; PT20H is 2.5 days; PT72H is 9; PT16H is 2; the milestone has none',
    column(fit, 'remaining'), [null, 2.5, 9, 2, null]);
  H.deep('percent: blank stays null; 50 is 50; 0 is 0', column(fit, 'percent'), [null, 50, 0, 0, 0]);
  /* TotalSlack is in tenths of a minute: -4800 / 600 = -8 hours, -1 day. 9600 / 600 = 16 h, 2 days. */
  H.deep('total float: -4800 is -1 day, 9600 is 2 days, a blank is null not zero',
    column(fit, 'totalFloat'), [null, -1, 2, null, null]);
  H.deep('free float: a stated 0 is zero, a blank is null', column(fit, 'freeFloat'), [null, 0, null, null, null]);
  H.deep('start: a blank stays null', iso(column(fit, 'start')), [null, '2026-12-21', '2026-12-28', null, null]);
  H.deep('finish', iso(column(fit, 'finish')), [null, '2026-12-25', '2026-12-31', null, null]);
  H.deep('actual start', iso(column(fit, 'actualStart')), [null, '2026-12-21', null, null, null]);
  H.deep('WBS trail: the summary is the only level above the tasks under it',
    fit.activities.map(a => a.wbs), [[], ['Fit-out'], ['Fit-out'], ['Fit-out'], ['Fit-out']]);
  H.deep('the baseline with Number 0 is read; Number 1, finishing in 2020, is not',
    [iso([fit.activities[1].baseStart])[0], iso([fit.activities[1].baseFinish])[0]], ['2026-12-20', '2026-12-24']);
  H.deep('resources: the one assignment counts; the placeholder resource (negative UID) does not',
    column(fit, 'resources'), [0, 1, 0, 0, 0]);
  H.deep('SO constraint on Floors is Start On, 4 January', fit.activities[3].constraints.map(c => [c.type, isoDay(c.date)]), [['so', '2027-01-04']]);
  H.deep('no constraint is an empty list', fit.activities[0].constraints, []);

  H.suite('ms project xml: link types and lags');
  /* LinkLag is tenths of a minute: 14400 / 600 = 24 h = 3 days on an 8-hour day
     (LagFormat 7, days). LagFormat 8 is elapsed days: 24 h is one elapsed day,
     and one elapsed day is 5/7 of a working day on a five-day week.
     LagFormat 19 is a percentage, so its lag is not read. LinkLag -4800 is -1 day. */
  H.deep('FS 3 days, SS 5/7 elapsed-converted, FF with a percentage lag left out, SF -1 day',
    fit.links.map(l => [l.from, l.to, l.type, l.lag === null ? null : Math.round(l.lag * 1e6) / 1e6]),
    [[1, 2, 'FS', 3], [2, 3, 'SS', 0.714286], [1, 3, 'FF', null], [3, 4, 'SF', -1]]);
  H.check('a predecessor that is not in the file marks its successor as before', fit.activities[4].before === true);
  H.check('the notes say what was left out, converted or not read',
    ['1 inactive task left out.', '2 repeating calendar exceptions not read', '1 percentage lag left out', '1 elapsed lag converted', '1 link to a task that is not in this file.']
      .every(words => fit.notes.some(n => n.includes(words))), fit.notes.join(' | '));

  H.suite('ms project xml: calendars and holidays');
  const standard = fit.calendars.get('1');
  const crew = fit.calendars.get('3');
  H.eq('the standard week is Monday to Friday', standard.week.join(), 'false,true,true,true,true,true,false');
  H.eq('the crew calendar works Saturdays too', crew.week[6], true);
  H.eq('the crew calendar inherits the base week and holidays, so 1 March 2027 is off',
    isWorking(crew, day('2027-03-09')), false);
  H.eq('31 December 2026 is a single day off, typed as DayType 0', isWorking(standard, day('2026-12-31')), false);
  H.eq('8 March 2027 starts a five-day holiday on the standard calendar', isWorking(standard, day('2027-03-08')), false);
  H.eq('and 15 March 2027 is back at work', isWorking(standard, day('2027-03-15')), true);

  H.suite('ms project xml: names and hostile text');
  const names = readMspdi(parseXml(`<Project><MinutesPerDay>480</MinutesPerDay><Tasks>
    <Task><UID>1</UID><ID>1</ID><Name>&lt;img src=x onerror=alert(1)&gt;</Name><Duration>PT8H0M0S</Duration></Task>
    <Task><UID>2</UID><ID>2</ID><Name>=1+1</Name><Duration></Duration><Milestone>1</Milestone></Task>
    </Tasks></Project>`))[0];
  H.deep('an escaped tag and a formula stay as text', column(names, 'name'), ['<img src=x onerror=alert(1)>', '=1+1']);
  H.deep('a duration of PT8H is one day, and a blank duration stays null', column(names, 'duration'), [1, null]);
  H.deep('no PercentComplete or slack means nulls', [column(names, 'percent'), column(names, 'totalFloat')], [[null, null], [null, null]]);
  H.eq('a Milestone flag makes a finish milestone', names.activities[1].type, 'finish');
}

/* ── CSV ──────────────────────────────────────────────────────────── */

function csvSuite() {
  H.suite('csv: register.csv (BOM, CRLF, quotes, semicolons, dd-Mon-yy dates)');
  const raw = fs.readFileSync(path.join(FIXTURES, 'register.csv'));
  H.eq('the byte order mark is not kept in the first cell', decodeText(raw).charCodeAt(0) === 0xfeff, false);
  const rows = parseCsv(decodeText(raw));
  /* Title, date, header, A1000, A1010 (two lines), A1020, 12FS (two lines): seven records. */
  H.eq('seven records: a quoted cell with a line break is still one record', rows.length, 7);
  H.eq('the header is the third record, found by the reader', findHeader(rows).index, 2);
  const reg = csvTable(decodeText(raw));
  H.deep('column mapping finds ID, name, duration, start, finish, float, predecessors, successors',
    [reg.columns.id, reg.columns.name, reg.columns.duration, reg.columns.start, reg.columns.finish, reg.columns.totalFloat, reg.columns.predecessors, reg.columns.successors],
    [0, 1, 2, 3, 4, 5, 6, 7]);
  H.check('an unmatched column is -1, not 0', reg.columns.constraint === -1 && reg.columns.resources === -1);
  const s = fromTable(reg, reg.columns, { dataDate: null });
  H.deep('four activities', s.activities.map(a => a.id), ['A1000', 'A1010', 'A1020', '12FS']);
  H.deep('a quoted name with a line break is one name, with the break as a space',
    s.activities.map(a => a.name), ['Notice to proceed', 'أعمال الحفر Zone 1', 'Foundations', 'Backfill']);
  H.deep('zero duration is a finish milestone when the file has no type column', s.activities.map(a => a.type), ['finish', 'task', 'task', 'task']);
  H.deep('durations: 0, 12,5 is 12.5, 20; 1.250,5 means 1250.5 days',
    s.activities.map(a => a.duration), [0, 12.5, 20, 1250.5]);
  H.deep('dd-Mon-yy dates, with a trailing A or asterisk ignored',
    iso(s.activities.map(a => a.start)).concat(iso(s.activities.map(a => a.finish))),
    ['2026-12-01', '2026-12-02', '2026-12-28', '2027-01-25', null, '2026-12-17', '2027-01-22', null]);
  /* (4) is accounting notation for minus four. */
  H.deep('blank floats stay null, -3,5 is -3.5 days and (4) is -4', s.activities.map(a => a.totalFloat), [null, null, -3.5, -4]);
  const odd = csvTable('Activity ID,Activity Name,Original Duration\nA1,Dig,5\nA2,Pour,soon\n');
  const read = fromTable(odd, odd.columns, { dataDate: null });
  H.check('an unreadable duration is null and named by row, not silently dropped',
    read.activities[1].duration === null && read.notes.some(n => /could not be read \(row 3\)/.test(n)), read.notes.join(' | '));
  H.check('a spreadsheet note says it carries no calendar, so Monday to Friday is assumed',
    s.notes.some(n => /no calendar/.test(n)));
  H.check('the data date in the title row is not read; the page asks for it instead', s.project.dataDate === null && s.project.dataDateFrom === '');
  const dated = fromTable(reg, reg.columns, { dataDate: day('2026-12-28') });
  H.check('and a data date given to the reader is used, marked as from the user', iso([dated.project.dataDate])[0] === '2026-12-28' && dated.project.dataDateFrom === 'you');

  H.suite('csv: one link stated from both sides is one link');
  /* Successors of A1010 list A1020 with no type; A1020 lists A1010 as SS 5.
     That is one relation. */
  const pair12 = s.links.filter(l => l.from === 1 && l.to === 2);
  H.eq('A1010 to A1020 is one link, not an FS and an SS', pair12.length, 1);
  H.eq('the file states four relations in all, so there should be four links', s.links.length, 4);
  H.deep('predecessor links come first, with their types and lags',
    s.links.slice(0, 2).map(l => [l.from, l.to, l.type, l.lag]), [[0, 1, 'FS', 0], [1, 2, 'SS', 5]]);
  /* 12FS lists "A1020: FF -2" and "A1010: FS" in one cell, one per line. The
     FF lag must survive the line break. */
  H.eq('"A1020: FF -2" on its own line in one cell keeps lag -2',
    s.links.find(l => l.from === 2 && l.to === 3 && l.type === 'FF').lag, -2);
  H.check('A1010 FS into 12FS is present (it is also listed from A1010\'s side)',
    s.links.some(l => l.from === 1 && l.to === 3 && l.type === 'FS' && l.lag === 0));
  H.check('a repeated predecessor from the successors column is not counted twice', s.links.filter(l => l.from === 1 && l.to === 3).length === 1);

  H.suite('csv: quotes, semicolons and commas');
  H.deep('a doubled quote inside quotes is one quote',
    parseCsv('a;"Say ""hi"""\n')[0], ['a', 'Say "hi"']);
  H.deep('a semicolon file with commas inside quoted names keeps its columns',
    parseCsv('Activity ID;Activity Name;Original Duration(d)\nA1;"Pour slab, level 2";5\n')[1], ['A1', 'Pour slab, level 2', '5']);
  H.deep('a comma-delimited file is recognised when it has no semicolons',
    parseCsv('Activity ID,Activity Name\nA1,Pour\n')[1], ['A1', 'Pour']);
  H.deep('a tab-delimited file is recognised',
    parseCsv('Activity ID\tActivity Name\nA1\tPour\n')[1], ['A1', 'Pour']);
  H.deep('a UTF-8 byte order mark is removed by the decoder',
    decodeText(Buffer.from([0xef, 0xbb, 0xbf, 0x41, 0x3b, 0x42])), 'A;B');
  H.deep('a UTF-16 little-endian file with its mark decodes', decodeText(Buffer.from([0xff, 0xfe, 0x41, 0x00, 0x3b, 0x00, 0x42, 0x00])), 'A;B');

  H.suite('csv: dates, day first or month first');
  H.eq('dd/mm/yyyy with a day above 12 is read as day first', iso([toDay('28/12/2026', 'day', false)])[0], '2026-12-28');
  H.eq('an ambiguous 03/04/2026 is read as 3 April when day first', iso([toDay('03/04/2026', 'day', false)])[0], '2026-04-03');
  H.eq('and as 4 March when month first is chosen', iso([toDay('03/04/2026', 'month', false)])[0], '2026-03-04');
  H.eq('an Excel serial number is a date', iso([toDay(46384, 'day', false)])[0], '2026-12-28');
  H.eq('a blank date is null, not a day', toDay('', 'day', false), null);
  H.eq('a date that does not exist is unreadable', Number.isNaN(toDay('31/02/2026', 'day', false)), true);
  H.eq('a Dec 31 style date with a month name', iso([toDay('31-Dec-26', 'day', false)])[0], '2026-12-31');

  H.suite('csv: durations and units');
  H.eq('a decimal comma is a decimal point', toDays('12,5', 8, 'd'), 12.5);
  H.eq('commas as thousands are removed', toDays('1,250', 8, 'd'), 1250);
  H.eq('hours are divided by the hours per day', toDays('16 h', 8, 'd'), 2);
  H.eq('a weeks header turns a bare number into five days a week', toDays('2', 8, 'w'), 10);
  H.deep('a blank is null, and an unreadable value is NaN', [toDays('', 8, 'd'), Number.isNaN(toDays('abc', 8, 'd'))], [null, true]);

  H.suite('csv: Arabic headers and column mapping');
  const arabic = csvTable('معرف النشاط;اسم النشاط;المدة;البداية;النهاية\nA1;Pour;5;01/03/2026;05/03/2026\nA2;Cure;3;05/03/2026;08/03/2026\n');
  H.eq('Arabic headers are not guessed: no column matches', Object.values(arabic.columns).every(c => c === -1), true);
  refuses('so the reader asks for the ID or name column, with a clear message',
    () => fromTable(arabic, arabic.columns, {}), /Choose the column that holds the activity ID or the activity name/);
  const mapped = { ...arabic.columns, id: 0, name: 1, duration: 2, start: 3, finish: 4 };
  const typed = fromTable(arabic, mapped, { dataDate: null });
  H.deep('with the columns mapped by hand, the rows are read', typed.activities.map(a => [a.id, a.name, a.duration]), [['A1', 'Pour', 5], ['A2', 'Cure', 3]]);
  H.deep('and the dates are read day first, with a note about the ambiguity',
    iso(typed.activities.map(a => a.start)), ['2026-03-01', '2026-03-05']);
  H.check('the day-first guess is named in a note', typed.notes.some(n => /read as day first/.test(n)), typed.notes.join(' | '));
  H.deep('a header row further down is found when it names the most columns',
    csvTable('Notes\nSomething\nActivity ID;Activity Name;Start\nB1;Paint;01-Jan-27\n').header, 2);

  H.suite('csv: names are plain text');
  const risky = csvTable('Activity ID;Activity Name\nX1;<img src=x onerror=alert(1)>\nX2;=1+1\n');
  const plain = fromTable(risky, risky.columns, {});
  H.deep('an HTML tag and a formula stay as typed', plain.activities.map(a => a.name), ['<img src=x onerror=alert(1)>', '=1+1']);

  H.suite('csv: stated links and unreadable link lags');
  const lagTable = csvTable('Activity ID;Activity Name;Predecessor Details\nA;Alpha;\nB;Beta;A: FS 5 days\nC;Gamma;A: SS 15%\n');
  const withLags = fromTable(lagTable, lagTable.columns, {});
  H.deep('"FS 5 days" is read as lag 5', withLags.links.find(l => l.to === 1).lag, 5);
  H.check('a lag in percent is not read, so it is null and listed',
    withLags.links.find(l => l.to === 2).lag === null && withLags.notes.some(n => /could not be read/.test(n)), withLags.notes.join(' | '));
  H.check('a link to an activity not in the file is named, not dropped',
    fromTable(csvTable('Activity ID;Activity Name;Predecessor Details\nA;Alpha;Q9\n'), csvTable('Activity ID;Activity Name;Predecessor Details\nA;Alpha;Q9\n').columns, {})
      .notes.some(n => /not in this file/.test(n)));
}

/* ── hostile and damaged input, synchronous ──────────────────────── */

function syncHostile() {
  H.suite('hostile input: XML');
  refuses('a DOCTYPE is refused and not read', () => parseXml('<!DOCTYPE x [<!ENTITY e "boom">]><Project/>'), /DOCTYPE/);
  refuses('an unclosed tag is damaged, not read past the end', () => parseXml('<APIBusinessObjects><Project><Id>QUAY</Id>'), /damaged or cut short/);
  refuses('mismatched closing tags are damaged', () => parseXml('<a><b></a></b>'), /damaged or cut short/);
  refuses('a tag never closed by the last character is damaged', () => parseXml('<a><b>text'), /damaged or cut short/);
  refuses('nesting 100 deep is refused without recursing', () => parseXml('<a>'.repeat(100) + '</a>'.repeat(100)), /damaged or cut short/);
  refuses('a P6 file with no activities says so', () => readP6Xml(parseXml('<APIBusinessObjects><Project><Id>X</Id></Project></APIBusinessObjects>')), /No activities/);
  refuses('a Project file with no tasks says so', () => readMspdi(parseXml('<Project><Tasks/></Project>')), /No tasks/);

  H.suite('hostile input: .xer');
  const text = fixture('quay.xer');
  refuses('a file with no PROJECT rows is refused', () => readXer(text.replace(/%T\tPROJECT[\s\S]*?(?=%T)/, '')), /No project/);
  refuses('an .xer with a project but no TASK table is refused with a clear message',
    () => readXer(text.slice(0, text.search(/%T\tTASK\r?\n/))), /project but no activities/);
  refuses('an .xer with TASK but no rows of it is refused',
    () => readXer(text.replace(/%T\tTASK[\s\S]*?(?=%T\tTASKPRED)/, '%T\tTASK\n%F\ttask_id\tproj_id\n')), /project but no activities/);
  let cut = null;
  try { cut = readXer(text.slice(0, text.indexOf('Cast caissons') + 5)); } catch (e) { cut = e; }
  H.check('an .xer cut in the middle of a row either reads or is refused, never crashes',
    Array.isArray(cut) || (cut instanceof ScheduleError), cut && cut.stack ? cut.stack.split('\n')[0] : String(cut));

  H.suite('hostile input: CSV');
  refuses('a quote mark never closed is named', () => parseCsv('A;"open\nB;C\n'), /never closed/);
  refuses('text after a closing quote is named by row', () => parseCsv('"a"b;c\n'), /after a closing quote/);
  refuses('a file with no names or IDs says which column to choose',
    () => fromTable(csvTable('x;y\n1;2\n'), csvTable('x;y\n1;2\n').columns, {}), /Choose the column/);
}

/* A reader that throws where it should return a value must fail one check and
   leave the rest of the suite running, not end the run with a stack trace. */
function guard(name, fn) {
  try { fn(); } catch (e) {
    H.check(`${name} ran without throwing`, false, `${e.name}: ${e.message}`);
  }
}

function run() {
  guard('gap suite', gapSuite);
  guard('xer suite', xerSuite);
  guard('p6 suite', p6Suite);
  guard('ms project suite', msSuite);
  guard('csv suite', csvSuite);
  guard('hostile sync suite', syncHostile);
}

/* ── async: openFile and .xlsx ───────────────────────────────────── */

/* A minimal zip, written here, so a test can make a hostile one. Entries are
   [name, bytes, method] with method 0 stored or 8 deflated. `declared` sets the
   uncompressed size the central directory claims, which a reader must not trust. */
function zipOf(entries, declared) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, data, method = 0] of entries) {
    const body = method === 8 ? zlib.deflateRawSync(data) : data;
    const nameBytes = Buffer.from(name, 'utf8');
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(method, 8);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(nameBytes.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(method, 10);
    dir.writeUInt32LE(body.length, 20);
    dir.writeUInt32LE(declared ?? data.length, 24);
    dir.writeUInt16LE(nameBytes.length, 28);
    dir.writeUInt32LE(offset, 42);
    local.push(head, nameBytes, body);
    central.push(dir, nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const dirBytes = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dirBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, dirBytes, end]);
}

/* A register workbook whose header is on row 2, with a date serial, a text
   date, a blank cell and a zero. Built with the project's own writer. */
function workbook() {
  return XLSX.build({
    name: 'Register',
    rows: [
      ['Schedule register'],
      ['Activity ID', 'Activity name', 'Duration (d)', 'Start', 'Finish', 'Total float (d)'],
      ['X100', 'Mobilise', 3, 46384, 46386, 0],
      ['X110', 'Excavate', 5, '25/01/2027', '28/01/2027', -2],
      ['X120', 'Hold', 2, 46387, '', '']
    ]
  });
}

async function xlsxSuite() {
  H.suite('xlsx: built with the project\'s own writer');
  const bytes = Buffer.from(workbook());
  const file = await openFile(bytes, 'register.xlsx');
  H.eq('an .xlsx opens as a table to be mapped', file.kind, 'table');
  H.eq('the header is on the second row, found without being told', file.table.header, 1);
  const s = fromTable(file.table, file.table.columns, { dataDate: null });
  H.deep('three activities under that header', s.activities.map(a => a.id), ['X100', 'X110', 'X120']);
  H.deep('names', s.activities.map(a => a.name), ['Mobilise', 'Excavate', 'Hold']);
  H.deep('a date serial 46384 is 28 December 2026, and 46387 is 31 December',
    iso([s.activities[0].start, s.activities[2].start]), ['2026-12-28', '2026-12-31']);
  H.deep('a text date in day-first form is read as 25 January 2027', iso([s.activities[1].start]), ['2027-01-25']);
  H.deep('finish dates from serials, then a blank that stays null',
    iso(s.activities.map(a => a.finish)), ['2026-12-30', '2027-01-28', null]);
  H.deep('durations', s.activities.map(a => a.duration), [3, 5, 2]);
  H.deep('a stated zero float is zero, and a blank float is null', s.activities.map(a => a.totalFloat), [0, -2, null]);
  H.deep('no activity has a dependency it was not given', s.links, []);

  H.suite('xlsx: a declared size far beyond the limits is not trusted');
  const bad = Buffer.from(zipOf([['xl/workbook.xml', Buffer.from(workbookXml())], ['xl/_rels/workbook.xml.rels', Buffer.from(relsXml())], ['xl/worksheets/sheet1.xml', Buffer.from(sheetXml())]], 0xfffffff0));
  const read = await openFile(bad, 'declared.xlsx');
  H.check('a central directory that claims 4 GB is read by its real bytes, not refused for the claim',
    read.kind === 'table' && read.table.rows.length >= 2, JSON.stringify(read.kind));
  H.eq('and the rows are the ones that are in the file', read.table.rows[1][0], 'A1');
}

function workbookXml() {
  return '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>';
}
function relsXml() {
  return '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
}
function sheetXml() {
  return '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    '<row r="1"><c r="A1" t="inlineStr"><is><t>Activity ID</t></is></c><c r="B1" t="inlineStr"><is><t>Activity name</t></is></c></row>' +
    '<row r="2"><c r="A2" t="inlineStr"><is><t>A1</t></is></c><c r="B2" t="inlineStr"><is><t>Survey</t></is></c></row>' +
    '</sheetData></worksheet>';
}

async function hostileAsync() {
  H.suite('hostile input: files through openFile');
  await refusesAsync('an empty file says it is empty', () => openFile(Buffer.alloc(0), 'empty.csv'), /This file is empty/);
  const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  await refusesAsync('an .mpp is told to be saved as XML, by its name', () => openFile(ole, 'plan.mpp'), /Save As, then XML Format/);
  await refusesAsync('an OLE file with another name is named as possibly .xls or protected', () => openFile(ole, 'plan.xls'), /\.xls/);
  await refusesAsync('an XML file with a DOCTYPE is refused through the front door', () => openFile(Buffer.from('<!DOCTYPE x [<!ENTITY e "b">]><Project/>'), 'x.xml'), /DOCTYPE/);
  await refusesAsync('an unknown XML root is not a P6 or Project file', () => openFile(Buffer.from('<Foo/>'), 'foo.xml'), /not a Primavera P6 or Microsoft Project export/);
  await refusesAsync('an unclosed XML tag is damaged', () => openFile(Buffer.from('<APIBusinessObjects><Project><Id>X'), 'cut.xml'), /damaged or cut short/);
  await refusesAsync('a truncated .xlsx is damaged, with no end record', () => openFile(Buffer.from(workbook()).subarray(0, 120), 'cut.xlsx'), /damaged or incomplete/);
  await refusesAsync('a zip that is cut in half is damaged', () => openFile(Buffer.from(workbook()).subarray(0, Math.floor(Buffer.from(workbook()).length / 2)), 'half.xlsx'), /damaged or incomplete/);
  await refusesAsync('a binary file given as a CSV is not supported',
    () => openFile(Buffer.from([0x00, 0x01, 0xff, 0xfe, 0x00, 0x7f, 0x00, 0x10]), 'data.csv'), /not supported/);
  await refusesAsync('an .xer with no TASK table is refused with a clear message',
    () => openFile(Buffer.from(fixture('quay.xer').slice(0, fixture('quay.xer').search(/%T\tTASK\r?\n/))), 'no-task.xer'), /project but no activities/);

  /* A stored entry whose compressed bytes say 160 MB+ of deflate output:
     zeros compress about a thousand to one, so this is small on disk. */
  const bomb = zipOf([['xl/workbook.xml', Buffer.alloc(LIMITS.partBytes + 1024), 8]]);
  await refusesAsync('a zip that unpacks past the limit is refused, not decompressed to the end',
    () => openFile(bomb, 'bomb.xlsx'), /more data than a browser tab should hold/);
}

async function runAsync() {
  try { await xlsxSuite(); } catch (e) {
    H.check('xlsx suite ran without throwing', false, `${e.name}: ${e.message}`);
  }
  try { await hostileAsync(); } catch (e) {
    H.check('hostile file suite ran without throwing', false, `${e.name}: ${e.message}`);
  }
}

module.exports = { title: TITLE, run, runAsync };

/* Run directly: both halves, each reported on its own. */
if (require.main === module) {
  (async () => {
    run();
    const first = H.report(TITLE + ' (synchronous)');
    H.reset();
    await runAsync();
    const second = H.report(TITLE + ' (asynchronous)');
    process.exitCode = first && second ? 0 : 1;
  })();
}
