/* The four made-up projects behind the demo button.

   Three things have to be true. The planted problems are found, all of them and
   nothing extra. The story each project tells really is in its numbers. And the
   .xer text a visitor can download reads back as the same schedule. */
'use strict';

const H = require('./harness');
const { makeCalendar, makeActivity, makeSchedule, parseIsoDay, isoDay, isWorking } = require('../src/checker/model.js');
const { calculate, loops } = require('../src/checker/cpm.js');
const { inspect } = require('../src/checker/checks.js');
const { readXer } = require('../src/checker/primavera.js');
const { DEMOS, toXer } = require('../src/checker/demo.js');

const TITLE = 'Schedule checker: demo projects';
const D = parseIsoDay;
const PLANTED = ['logic', 'negative', 'future', 'hard', 'loops', 'leads', 'sequence', 'long'];

/* What each revision must say. A change here changes the story, so read the new
   numbers as a planner would before you accept them.

   variance: calendar days the forecast finish is later than the baseline.
   worst:    lowest total float, in working days.
   other:    checks that fail besides the planted ones. None is an accident:
     high      Long-lead orders, permits and early site work can start months before
               anything needs them. Real contractor schedules fail this check too.
     missed    Some work finished later than the baseline said, which is what a
               late project looks like.
     bei       Fewer activities are done than the baseline planned by this date.
     cpli      The time left no longer covers the critical path to the contract date.
     longLags  In the water project, Update 4 stretches the commissioning overlap
               on 6060 to 12 days, a changed lag for the comparison to find. */
const STORY = {
  water: [
    { date: '2025-03-02', finish: '2026-07-29', variance: null, worst: 0, score: 95, other: 'high' },
    { date: '2025-07-01', finish: '2026-08-04', variance: 6, worst: 0, score: 87, other: 'bei high missed' },
    { date: '2025-08-01', finish: '2026-08-19', variance: 21, worst: -5, score: 71, other: 'bei high missed' },
    { date: '2025-09-01', finish: '2026-09-03', variance: 36, worst: -19, score: 74, other: 'bei cpli high missed' },
    { date: '2025-10-01', finish: '2026-10-01', variance: 64, worst: -47, score: 75, other: 'bei cpli high longLags missed' },
    { date: '2025-10-15', finish: '2026-08-12', variance: 14, worst: 0, score: 87, other: 'high longLags missed' }
  ],
  road: [
    { date: '2025-01-05', finish: '2026-05-12', variance: null, worst: 0, score: 95, other: 'high' },
    { date: '2025-10-01', finish: '2026-05-06', variance: -6, worst: -11, score: 74, other: 'high missed' }
  ],
  mine: [
    { date: '2025-06-01', finish: '2026-12-31', variance: null, worst: 0, score: 95, other: 'high' },
    { date: '2026-03-01', finish: '2027-02-15', variance: 46, worst: -32, score: 71, other: 'cpli high missed' }
  ],
  airport: [
    { date: '2025-02-02', finish: '2026-12-20', variance: null, worst: 0, score: 95, other: 'high' },
    { date: '2026-02-01', finish: '2027-01-20', variance: 31, worst: -15, score: 70, other: 'bei high missed' }
  ]
};

/* Real employers, contractors, places and programmes that must never appear. */
const REAL_NAMES = new RegExp(['\\bma.?aden', 'zatca', 'neom', 'riyadh', 'jeddah', 'dammam', 'khobar', 'jubail', 'yanbu', 'makkah', 'mecca', 'medina', 'tabuk', 'qiddiya',
  'diriyah', 'red sea', '\\bking ', '\\bprince ', 'saudi', 'aramco', 'sabic', 'vision 2030', 'gaca', 'matarat', 'momra', 'swcc', 'expro', '\\brcu\\b', 'dubai', 'abu dhabi', 'qatar',
  'doha', 'kuwait', 'bahrain', '\\boman\\b', 'heathrow', 'bechtel', 'aecom', 'jacobs', 'parsons', 'fluor', 'worley', 'hill international', 'larsen', 'samsung', 'hyundai',
  'siemens', 'schneider', '\\babb\\b', 'metso', 'flsmidth', 'saipem', 'nesma', 'binladin', 'al.?rashid', 'almabani', 'alotaibi', 'yazeed'].join('|'), 'i');

const ids = list => [...list].sort();
const unique = list => [...new Set(list)].sort();
const lowest = schedule => Math.min(...schedule.activities.filter(a => a.totalFloat !== null).map(a => a.totalFloat));
const path = schedule => schedule.activities.filter(a => a.longest).map(a => a.id);
const find = (schedule, id) => schedule.activities.find(a => a.id === id);
/* Everything a schedule holds, as plain data that can be compared. */
const plain = s => ({ ...s, calendars: [...s.calendars].map(([id, c]) => [id, { ...c, exceptions: [...c.exceptions] }]) });

/* Share of the planned working time done, and the share the baseline wanted. */
function progress(schedule) {
  let [all, done, wanted] = [0, 0, 0];
  for (const a of schedule.activities) {
    all += a.duration;
    done += a.duration * a.percent / 100;
    if (a.baseStart !== null) wanted += a.duration * Math.max(0, Math.min(1, (schedule.project.dataDate - a.baseStart) / (a.baseFinish - a.baseStart + 1)));
  }
  return { done: done / all, wanted: wanted / all };
}

/* ── every revision of every project ─────────────────────────────── */

function checkRevision(demo, k, revision, schedule, report) {
  const label = `${demo.key}, ${revision.name}`;
  const story = STORY[demo.key][k];
  const list = schedule.activities;
  const date = schedule.project.dataDate;

  H.deep(`${label}: the same every time it is built`, plain(revision.build()), plain(schedule));
  H.eq(`${label}: activity IDs are unique`, new Set(list.map(a => a.id)).size, list.length);
  H.check(`${label}: activity IDs look like ${demo.prefix}-1040`, list.every(a => new RegExp(`^${demo.prefix}-\\d{4}$`).test(a.id)));
  H.eq(`${label}: activity names are unique`, new Set(list.map(a => a.name)).size, list.length);
  H.eq(`${label}: no loops`, loops(schedule).length, 0);
  H.eq(`${label}: format`, schedule.format, 'xer');
  H.eq(`${label}: file name`, schedule.file, revision.file);
  H.eq(`${label}: data date`, isoDay(date), story.date);
  H.eq(`${label}: data date comes from the file`, schedule.project.dataDateFrom, 'file');

  /* `has` must describe the finished schedule. It was once counted before the
     calculation, and the page hid its float and date columns because of it. */
  for (const key of ['links', 'constraints', 'type', 'duration', 'remaining', 'totalFloat', 'freeFloat', 'dates', 'percent', 'resources', 'wbs', 'id']) {
    H.eq(`${label}: has.${key}`, schedule.has[key], true);
  }
  H.eq(`${label}: has.actuals`, schedule.has.actuals, true);
  H.eq(`${label}: has.baseline`, schedule.has.baseline, k > 0);

  /* The planted problems, exactly. */
  H.deep(`${label}: expected covers every planted check`, Object.keys(revision.expected).sort(), [...PLANTED].sort());
  for (const key of PLANTED) {
    const found = report.findings.filter(f => f.check === key);
    const wanted = revision.expected[key];
    if (typeof wanted === 'number') H.eq(`${label}: ${key} count`, found.length, wanted);
    else H.deep(`${label}: ${key}`, unique(found.map(f => list[f.i].id)), ids(wanted));
  }
  const other = report.checks.filter(c => c.status === 'fail' && !PLANTED.includes(c.key)).map(c => c.key).sort().join(' ');
  H.eq(`${label}: other failing checks`, other, story.other);

  /* Dates a planner would accept. */
  const wrong = test => list.filter(test).map(a => a.id);
  H.deep(`${label}: every activity has dates, none finishing before it starts except a mistyped start`,
    wrong(a => a.start === null || a.finish === null || a.finish < a.start).filter(id => !revision.expected.future.includes(id)), []);
  H.deep(`${label}: actual and planned dates fall on working days`, wrong(a => [a.actualStart, a.actualFinish, a.start, a.finish].some(day => day !== null && !isWorking(schedule.calendars.get(a.calendar), day))), []);
  H.deep(`${label}: working weeks, from Sunday`, [...schedule.calendars.values()].map(c => c.week.map(Number).join('')), ['1111100', '1111101', '1111111']);
  H.deep(`${label}: actual dates after the data date`, wrong(a => [a.actualStart, a.actualFinish].some(day => day !== null && day >= date)), revision.expected.future);
  H.deep(`${label}: unfinished work is not planned in the past`, wrong(a => a.status !== 'done' && a.finish < date), []);
  H.deep(`${label}: status agrees with the actual dates`, wrong(a => a.status !== (a.actualFinish !== null ? 'done' : a.actualStart !== null ? 'active' : 'open')), []);
  H.deep(`${label}: finished work has nothing left`, wrong(a => a.status === 'done' && (a.remaining !== 0 || a.percent !== 100)), []);
  H.deep(`${label}: remaining is never more than the duration of open work`, wrong(a => a.status === 'open' && a.remaining !== a.duration), []);
  H.deep(`${label}: free float is never above total float`, wrong(a => a.status !== 'done' && a.freeFloat > Math.max(0, a.totalFloat)), []);
  H.check(`${label}: most tasks have resources`, list.filter(a => a.type === 'task' && a.resources > 0).length > 0.9 * list.filter(a => a.type === 'task').length);

  /* Float is what the calculation gives, not what someone typed. */
  if (!revision.expected.future.length) {
    const cpm = calculate(schedule);
    H.deep(`${label}: float matches a fresh calculation`, wrong(a => a.status !== 'done' && a.totalFloat !== Math.round(cpm.float[a.i])), []);
    H.deep(`${label}: longest path matches a fresh calculation`, path(schedule), [...cpm.path].sort((a, b) => a - b).map(i => list[i].id));
  }

  /* The story in numbers. */
  H.eq(`${label}: finish`, isoDay(report.facts.finish), story.finish);
  H.eq(`${label}: finish variance`, report.facts.variance, story.variance);
  H.eq(`${label}: worst float`, lowest(schedule), story.worst);
  H.eq(`${label}: score`, report.score.value, story.score);

  H.check(`${label}: no real names`, !REAL_NAMES.test([demo.name, demo.contractor, demo.about, ...demo.planted, ...list.flatMap(a => [a.name, ...a.wbs])].join('\n')));
  roundTrip(label, schedule);
}

/* ── out to .xer and back ────────────────────────────────────────── */

/* An .xer file holds no baseline dates, no name for itself and no row numbers.
   It does add times of day, which a made-up schedule has none of. */
const dated = list => list.map(({ at, ...c }) => c);
const carried = s => ({
  format: s.format,
  project: { id: s.project.id, name: s.project.name, dataDate: s.project.dataDate, dataDateFrom: s.project.dataDateFrom, mustFinish: s.project.mustFinish },
  activities: s.activities.map(({ baseStart, baseFinish, row, actualStartAt, actualFinishAt, ...rest }) => ({ ...rest, constraints: dated(rest.constraints), percent: rest.percent === null ? null : Number(rest.percent.toFixed(9)) })),
  links: s.links.map(({ from, to, type, lag }) => ({ from, to, type, lag })),
  calendars: [...s.calendars].map(([id, c]) => [id, c.name, c.hours, [...c.week], [...c.exceptions].sort((a, b) => a[0] - b[0])])
});

function roundTrip(label, schedule) {
  const text = toXer(schedule);
  const back = readXer(text);
  H.eq(`${label}: .xer holds one project`, back.length, 1);
  const [want, got] = [carried(schedule), carried(back[0])];
  for (const key of ['format', 'project', 'links', 'calendars']) H.deep(`${label}: .xer keeps the ${key}`, got[key], want[key]);
  H.eq(`${label}: .xer keeps every activity`, got.activities.length, want.activities.length);
  const changed = want.activities.filter((a, i) => JSON.stringify(Object.entries(a).sort()) !== JSON.stringify(Object.entries(got.activities[i] || {}).sort())).map(a => a.id);
  H.deep(`${label}: .xer keeps every field of every activity`, changed, []);
  H.deep(`${label}: .xer raises no notes`, back[0].notes, schedule.notes);

  const rows = text.split('\r\n');
  H.check(`${label}: .xer lines end in CR LF`, !/[^\r]\n|\r[^\n]/.test(text));
  H.check(`${label}: .xer starts with its header`, rows[0].startsWith('ERMHDR\t'));
  H.deep(`${label}: .xer ends with %E`, rows.slice(-2), ['%E', '']);
  let width = 0;
  const uneven = rows.filter(row => {
    const cells = row.split('\t');
    if (cells[0] === '%F') width = cells.length;
    return cells[0] === '%R' && cells.length !== width;
  });
  H.eq(`${label}: every .xer row has as many cells as its table has fields`, uneven.length, 0);
}

/* Names a planner pasted from a spreadsheet, and shapes no demo has. */
function oddShapes() {
  const calendar = makeCalendar({ id: '9', name: 'Night\tshift', hours: 24, week: Array(7).fill(true), exceptions: new Map([[D('2026-01-08'), false]]) });
  const activity = more => makeActivity({ calendar: '9', type: 'task', status: 'open', duration: 3, remaining: 3, percent: 0, start: D('2026-01-05'), finish: D('2026-01-07'), ...more });
  const schedule = makeSchedule({
    format: 'xer', project: { id: 'ODD', name: 'Odd\r\nshapes', dataDate: D('2026-01-05'), mustFinish: D('2026-02-01') }, calendars: new Map([['9', calendar]]),
    activities: [
      activity({ id: 'A1', uid: '11', name: 'Pour slab\tbay 1\r\nand cure', wbs: ['Works', 'Same name'] }),
      activity({ id: 'A2', uid: '12', name: 'Cost 5% | (s|08:00)', wbs: ['Same name'], percent: 40, constraints: [{ type: 'snet', date: D('2026-01-06') }, { type: 'fnlt', date: D('2026-01-20') }] }),
      activity({ id: 'A3', uid: '13', name: 'No WBS', wbs: [], constraints: [{ type: 'alap', date: null }] })
    ],
    links: [{ from: 0, to: 1, type: 'SF', lag: -1.5 }, { from: 1, to: 2, type: 'FF', lag: 2 }]
  });
  const [back] = readXer(toXer(schedule));
  H.deep('.xer: tabs and line ends become one space', back.activities.map(a => a.name), ['Pour slab bay 1 and cure', 'Cost 5% | (s|08:00)', 'No WBS']);
  H.eq('.xer: the project name is cleaned too', back.project.name, 'Odd shapes');
  H.deep('.xer: groups with the same name stay apart', back.activities.map(a => a.wbs), [['Works', 'Same name'], ['Same name'], []]);
  H.deep('.xer: two constraints, and one without a date', back.activities.map(a => dated(a.constraints)), schedule.activities.map(a => a.constraints));
  H.deep('.xer: physical percent', back.activities.map(a => a.percent), [0, 40, 0]);
  H.deep('.xer: part-day and negative lags', back.links.map(l => [l.type, l.lag]), [['SF', -1.5], ['FF', 2]]);
  H.eq('.xer: must finish date', back.project.mustFinish, D('2026-02-01'));
  H.deep('.xer: a 24-hour calendar', [back.calendars.get('9').hours, back.activities[0].finish, [...back.calendars.get('9').exceptions]], [24, D('2026-01-07'), [[D('2026-01-08'), false]]]);
}

/* ── the stories ─────────────────────────────────────────────────── */

function checkDemo(demo, built) {
  const [baseline] = built;
  H.eq(`${demo.key}: revisions in the story`, built.length, STORY[demo.key].length);
  H.eq(`${demo.key}: starts from the approved baseline`, demo.revisions[0].name, 'Approved baseline');
  for (const field of ['key', 'name', 'sector', 'contractor', 'about']) H.check(`${demo.key}: has ${field}`, typeof demo[field] === 'string' && demo[field].length > 2);
  H.check(`${demo.key}: says what is planted`, demo.planted.length >= 4 && demo.planted.every(text => typeof text === 'string' && text.length > 20));
  H.check(`${demo.key}: contractor is marked as made up`, /made up/.test(demo.contractor));

  const months = (Math.max(...baseline.activities.map(a => a.finish)) - baseline.project.dataDate) / 30.44;
  H.check(`${demo.key}: baseline runs 14 to 24 months`, months >= 14 && months <= 24, `${months.toFixed(1)} months`);
  const [low, high] = demo.key === 'water' ? [120, 165] : [90, 115];
  H.check(`${demo.key}: ${low} to ${high} activities`, built.every(s => s.activities.length >= low && s.activities.length <= high));

  built.slice(1).forEach((schedule, n) => {
    const label = `${demo.key}, ${demo.revisions[n + 1].name}`;
    const { done, wanted } = progress(schedule);
    H.check(`${label}: progress is close to plan, as reported progress is`, Math.abs(done - wanted) < 0.04, `${(done * 100).toFixed(0)}% against ${(wanted * 100).toFixed(0)}%`);
    const moved = schedule.activities.filter(a => { const b = find(baseline, a.id); return b ? a.baseStart !== b.start || a.baseFinish !== b.finish : a.baseStart !== null || a.baseFinish !== null; });
    H.deep(`${label}: baseline dates are the baseline's own dates`, moved.map(a => a.id), []);
    /* History does not get rewritten: an actual date stays as first reported,
       apart from the one mistyped date, which the next update corrects. */
    const before = built[n];
    const typed = [...demo.revisions[n].expected.future, ...demo.revisions[n + 1].expected.future];
    const rewritten = schedule.activities.filter(a => { const b = find(before, a.id); return b && !typed.includes(a.id) && ['actualStart', 'actualFinish'].some(key => b[key] !== null && b[key] !== a[key]); });
    H.deep(`${label}: earlier actual dates are unchanged`, rewritten.map(a => a.id), []);
  });
}

function water(built, reports) {
  const [base, one, two, three, four, recovery] = built;
  const at = (schedule, code) => find(schedule, `WTP-${code}`);
  const shared = (a, b) => path(a).filter(id => path(b).includes(id)).length / path(b).length;
  const has = (schedule, digit) => path(schedule).filter(id => id[4] === digit).length;

  const slip = reports.slice(1).map(r => r.facts.variance);
  H.check('water: the finish slips further in every monthly update', slip[0] < slip[1] && slip[1] < slip[2] && slip[2] < slip[3], slip.join(', '));
  H.check('water: the recovery wins back most of the delay but not all', slip[4] < slip[3] / 2 && slip[4] > 0);
  H.deep('water: float turns negative in Update 2', built.map(s => lowest(s) < 0), [false, false, true, true, true, false]);
  H.check('water: the recovery meets the contract date again', at(recovery, 1090).finish <= at(recovery, 1090).constraints[0].date);
  H.check('water: Update 4 does not', at(four, 1090).finish > at(four, 1090).constraints[0].date);

  H.check('water: civil works (5000s) lead the critical path at first', has(base, '5') >= 5 && has(two, '5') >= 5 && has(base, '3') === 0);
  H.check('water: equipment (3000s) leads it from Update 3', has(three, '3') >= 3 && has(four, '3') >= 3 && has(three, '5') === 0);
  H.check('water: most of the path carries over from Update 1 to 2, and little from 2 to 3 before testing', shared(one, two) > 0.8 && shared(two, three) < 0.75);

  const power = [base, one, two, three, four].map(s => at(s, 1050).finish);
  H.check('water: permanent power slips month by month', power.every((day, i) => !i || day > power[i - 1]), power.map(isoDay).join(', '));
  const order = ['1000', '1010', '1020', '1030', '1040', '1050', '1060', '1090'];
  built.forEach((s, i) => H.check(`water, revision ${i}: milestones stay in order`, order.every((code, n) => !n || at(s, code).finish >= at(s, order[n - 1]).finish)));
  const done = [one, two, three, four, recovery].map(s => progress(s).done);
  H.check('water: progress only goes up', done.every((share, i) => !i || share > done[i - 1]));

  const codes = s => new Set(s.activities.map(a => a.uid));
  const added = (from, to) => [...codes(to)].filter(code => !codes(from).has(code)).sort().join(' ');
  H.deep('water: activities added', built.slice(1).map((s, i) => added(built[i], s)), ['', '5005', '3412 6125', '7065', '']);
  H.deep('water: activities deleted', built.slice(1).map((s, i) => added(s, built[i])), ['', '', '5080', '8050', '']);
  H.deep('water: renamed in Update 3', three.activities.filter(a => { const b = find(two, a.id); return b && b.name !== a.name; }).map(a => a.uid).sort(), ['3020', '5120']);
  const cut = recovery.activities.filter(a => { const b = find(four, a.id); return b && a.status === 'open' && a.duration < b.duration; }).map(a => a.uid).sort();
  H.deep('water: durations cut by the recovery', cut, ['3420', '3430', '7040', '7050', '8090', '9030']);
  const lags = s => s.links.filter(l => l.lag < 0).length;
  H.deep('water: only the recovery overlaps work with negative lags', built.map(lags), [0, 0, 0, 0, 0, 4]);
  H.check('water: the mistyped start is corrected in the next update', at(two, 3110).actualStart > two.project.dataDate && at(three, 3110).actualStart < two.project.dataDate);
}

function others(built) {
  const at = (key, code) => built[key][1].activities.find(a => a.uid === code);
  /* The mandatory date stops the bridge delay from reaching the finish, so the
     schedule reports an early finish while the bridge is eleven days short. */
  const opening = at('road', '1030');
  H.check('road: a mandatory date holds the bridge opening', opening.constraints[0].type === 'mf' && opening.finish === opening.constraints[0].date);
  H.check('road: the bridge deck is late behind it', at('road', '5140').totalFloat < 0 && at('road', '1090').totalFloat >= 0);
  H.check('mine: the mill leads the critical path', ['3110', '3115', '3120'].every(code => at('mine', code).longest));
  H.check('airport: the frame and facade lead the critical path', ['4130', '5010', '5020'].every(code => at('airport', code).longest));
}

function run() {
  H.suite(TITLE);
  H.deep('the four projects, in order', DEMOS.map(d => d.key), ['water', 'road', 'mine', 'airport']);
  const built = {};
  for (const demo of DEMOS) {
    const schedules = built[demo.key] = demo.revisions.map(r => r.build());
    const reports = schedules.map(s => inspect(s));
    demo.revisions.forEach((revision, k) => checkRevision(demo, k, revision, schedules[k], reports[k]));
    checkDemo(demo, schedules);
    if (demo.key === 'water') water(schedules, reports);
  }
  others(built);
  oddShapes();
  return H.stats();
}

if (require.main === module) {
  H.reset();
  run();
  process.exitCode = H.report(TITLE) ? 0 : 1;
}

module.exports = { title: TITLE, run };
