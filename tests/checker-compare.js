/* Known answers for the version comparison and the revision history. Each small
   schedule changes one thing, so a wrong count points at one rule. */
'use strict';

const H = require('./harness');
const { makeActivity, makeSchedule, makeCalendar, parseIsoDay } = require('../src/checker/model.js');
const { inspect } = require('../src/checker/checks.js');
const { KINDS, match, compare, applyBaseline, changeSheet, threeWay } = require('../src/checker/compare.js');
const { history, trackOf, waterfall } = require('../src/checker/history.js');
const XLSX = require('../src/site/scripts/xlsx.js');

const TITLE = 'Schedule comparison and history';

const day = parseIsoDay;
const D = day('2026-03-02');
const act = (id, fields = {}) => makeActivity({ id, name: `Work ${id}`, duration: 10, remaining: 10, totalFloat: 20, start: D, finish: D + 11, calendar: 'c', wbs: ['Area 1'], ...fields });
const plan = (activities, extra = {}) => makeSchedule({ format: 'table', calendars: new Map([['c', makeCalendar({ id: 'c', name: 'Site' })]]), ...extra, activities });
/* Two one-activity schedules that differ only in the given fields. */
const step = (before, after, extra = {}, extraAfter = extra) => compare(plan([act('A', before)], extra), plan([act('A', after)], extraAfter));
const kinds = result => result.changes.map(c => c.kind).sort().join(',');
const only = (result, kind) => result.changes.filter(c => c.kind === kind);
const get = (result, kind) => only(result, kind)[0] || {};
/* Freeze everything, so a write to an input throws in strict mode. */
const freeze = value => {
  if (value && typeof value === 'object' && !ArrayBuffer.isView(value) && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(freeze); if (value instanceof Map) value.forEach(freeze); }
  return value;
};

function changeKinds() {
  H.suite('change kinds');
  H.deep('KINDS lists every kind in order', KINDS.map(k => k.key), ['added', 'deleted', 'renamed', 'duration', 'remaining', 'start', 'finish', 'milestone', 'linkAdded', 'linkRemoved', 'linkChanged', 'constraint', 'calendar', 'wbs', 'float', 'critical']);
  H.eq('identical schedules have no changes', compare(plan([act('A')]), plan([act('A')])).changes.length, 0);

  let r = compare(plan([act('A'), act('B')]), plan([act('A'), act('C')]));
  H.deep('added holds the current position', r.added, [1]);
  H.deep('deleted holds the base position', r.deleted, [1]);
  H.eq('one added and one deleted change', kinds(r), 'added,deleted');
  H.eq('an added change has no base side', get(r, 'added').b, null);
  H.eq('a deleted change has no current side', get(r, 'deleted').c, null);
  H.eq('deleting open critical work is critical', get(compare(plan([act('A'), act('B', { totalFloat: 0 })]), plan([act('A')])), 'deleted').severity, 'critical');

  r = step({}, { name: 'New name' });
  H.deep('renamed carries both names', [kinds(r), get(r, 'renamed').from, get(r, 'renamed').to], ['renamed', 'Work A', 'New name']);
  H.eq('case and spacing are not a new name', step({}, { name: ' work   a' }).changes.length, 0);

  r = step({}, { duration: 15, remaining: 15 });
  H.eq('duration and remaining both change', kinds(r), 'duration,remaining');
  H.deep('duration values', ['from', 'to', 'variance', 'unit', 'severity'].map(k => get(r, 'duration')[k]), ['10 working days', '15 working days', 5, 'working days', 'minor']);
  H.eq('a longer duration on critical work is major', get(step({ totalFloat: 0 }, { totalFloat: 0, duration: 15 }), 'duration').severity, 'major');
  H.eq('a difference of 0.04 days is rounding', step({}, { duration: 10.04 }).changes.length, 0);

  r = step({}, { start: D + 3, finish: D + 14 });
  H.eq('start and finish', kinds(r), 'finish,start');
  H.deep('finish values', ['from', 'to', 'variance', 'unit', 'severity'].map(k => get(r, 'finish')[k]), ['13 Mar 2026', '16 Mar 2026', 3, 'days', 'minor']);
  const finish = (fields, slip) => get(step(fields, { ...fields, finish: D + 11 + slip }), 'finish');
  H.eq('critical work 5 days late is major', finish({ totalFloat: 0 }, 5).severity, 'major');
  H.eq('critical work 6 days late is critical', finish({ totalFloat: 0 }, 6).severity, 'critical');
  H.eq('negative float and 1 day late is critical', finish({ totalFloat: -2 }, 1).severity, 'critical');
  H.eq('20 days late with float is minor', finish({}, 20).severity, 'minor');
  H.eq('21 days late with float is major', finish({}, 21).severity, 'major');
  H.eq('an earlier finish is negative', finish({}, -4).variance, -4);
  const actual = { status: 'done', actualFinish: D + 11, remaining: 0, totalFloat: null };
  r = step(actual, { ...actual, actualFinish: D + 9, finish: D + 9 });
  H.eq('a rewritten actual finish is major', get(r, 'finish').severity, 'major');
  H.check('and asks about the actual date', /reported as actual/.test(get(r, 'finish').action));

  r = step({ type: 'finish', duration: 0, remaining: 0 }, { type: 'finish', duration: 0, remaining: 0, start: D + 8, finish: D + 19 });
  H.eq('a milestone gives one change, not start and finish', kinds(r), 'milestone');
  H.deep('milestone variance and severity', [get(r, 'milestone').variance, get(r, 'milestone').severity], [8, 'critical']);
  H.deep('milestone list uses day numbers', r.milestones, [{ b: 0, c: 0, id: 'A', name: 'Work A', from: D + 11, to: D + 19, variance: 8 }]);
  r = step({ type: 'start', start: D, finish: null }, { type: 'start', start: D + 2, finish: null });
  H.eq('a start milestone uses its start', get(r, 'milestone').variance, 2);
  r = step({ type: 'finish' }, { type: 'finish', finish: null, start: null });
  H.deep('a milestone with no date is unknown', [r.changes.length, r.milestones[0].variance], [0, null]);

  r = step({}, { wbs: ['Area 2', 'Level 1'] });
  H.deep('wbs', [kinds(r), get(r, 'wbs').from, get(r, 'wbs').to, get(r, 'wbs').wbs], ['wbs', 'Area 1', 'Area 2 / Level 1', 'Area 2 / Level 1']);
  r = compare(plan([act('A', { wbs: ['Rev 0', 'Area 1'] }), act('B', { wbs: ['Rev 0', 'Area 1'] })]), plan([act('A', { wbs: ['Rev 1', 'Area 1'] }), act('B', { wbs: ['Rev 1', 'Area 2'] })]));
  H.deep('a renamed project heading alone is not a WBS change', only(r, 'wbs').map(c => c.id), ['B']);
  H.eq('a file with no WBS is unknown', step({}, { wbs: [] }).changes.length, 0);

  r = step({}, { constraints: [{ type: 'mf', date: D + 11 }] });
  H.deep('constraint', [kinds(r), get(r, 'constraint').from, get(r, 'constraint').to, get(r, 'constraint').severity], ['constraint', 'None', 'Mandatory finish 13 Mar 2026', 'major']);
  H.eq('a moved constraint date', kinds(step({ constraints: [{ type: 'snet', date: D }] }, { constraints: [{ type: 'snet', date: D + 1 }] })), 'constraint');
  H.eq('as soon as possible equals no constraint', step({}, { constraints: [{ type: 'asap', date: null }] }).changes.length, 0);
  H.eq('an unknown constraint date is not a change', step({ constraints: [{ type: 'snet', date: D }] }, { constraints: [{ type: 'snet', date: null }] }).changes.length, 0);
  const noColumn = plan([act('A')]);
  noColumn.has.constraints = false;
  H.eq('a file with no constraint column is unknown', compare(plan([act('A', { constraints: [{ type: 'so', date: D }] })]), noColumn).changes.length, 0);

  const site = fields => ({ calendars: new Map([['c', makeCalendar({ id: 'c', name: 'Site', ...fields })]]) });
  r = step({}, {}, site({}), site({ name: 'Night shift' }));
  H.deep('calendar name', [kinds(r), get(r, 'calendar').from, get(r, 'calendar').to], ['calendar', 'Site', 'Night shift']);
  r = step({}, {}, site({}), site({ week: [true, true, true, true, true, true, false] }));
  H.eq('same name, longer week', get(r, 'calendar').to, 'Site: Sun, Mon, Tue, Wed, Thu, Fri, 8 hours a day');
  H.eq('same name, longer hours', kinds(step({}, {}, site({}), site({ hours: 10 }))), 'calendar');
  const sheet = { calendars: new Map([['c', makeCalendar({ id: 'table', name: 'Monday to Friday' })]]) };
  H.eq('the stand-in calendar of a spreadsheet is not compared', step({}, {}, sheet, site({})).changes.length, 0);

  r = step({}, { totalFloat: 12 });
  H.deep('float fell', [kinds(r), get(r, 'float').variance, get(r, 'float').severity], ['float', -8, 'minor']);
  H.eq('losing 10 days of float is major', get(step({}, { totalFloat: 10 }), 'float').severity, 'major');
  H.eq('float that rose is not a change', step({}, { totalFloat: 30 }).changes.length, 0);
  r = step({ totalFloat: 3 }, { totalFloat: -4 });
  H.deep('below zero', [kinds(r), get(r, 'float').severity, get(r, 'critical').to], ['critical,float', 'critical', 'Critical']);
  H.eq('stopped being critical', get(step({ totalFloat: 0 }, { totalFloat: 9 }), 'critical').to, 'Not critical');
  H.eq('null float before gives no float or critical change', step({ totalFloat: null }, { totalFloat: 0 }).changes.length, 0);
  H.eq('null float after gives no float or critical change', step({ totalFloat: 0 }, { totalFloat: null }).changes.length, 0);
  H.eq('finishing critical work is not "stopped being critical"', only(step({ totalFloat: 0 }, { ...actual }), 'critical').length, 0);
  H.eq('nulls in any field are not changes', step({}, { duration: null, remaining: null, start: null, finish: null, totalFloat: null }).changes.length, 0);
  H.eq('nor are they when the base has them', step({ duration: null, remaining: null, start: null, finish: null, totalFloat: null }, {}).changes.length, 0);
  const all = compare(plan([act('A'), act('B', { totalFloat: 0 })]), plan([act('A', { name: 'x', duration: 60, finish: D + 90, totalFloat: -9 }), act('C')]));
  H.check('no text claims cause, blame or entitlement', all.changes.every(c => !/entitle|caused|responsib|fault|blame|extension of time/i.test(c.action)));
  H.deep('k is the position in the list', all.changes.map(c => c.k), all.changes.map((_, k) => k));
  H.eq('counts add up to the list', Object.values(all.summary.counts).reduce((a, b) => a + b, 0), all.changes.length);
}

function links() {
  H.suite('links');
  const trio = (list, fields = {}) => plan([act('A', fields), act('B', fields), act('C', fields)], { links: list });
  const L = (from, to, type = 'FS', lag = 0) => ({ from, to, type, lag });
  let r = compare(trio([L(0, 1)]), trio([L(0, 1), L(1, 2)]));
  H.deep('added link sits on the successor', [kinds(r), get(r, 'linkAdded').id, get(r, 'linkAdded').to], ['linkAdded', 'C', 'From B Work B: FS, no lag']);
  r = compare(trio([L(0, 1), L(1, 2)]), trio([L(0, 1)]));
  H.deep('removed link', [kinds(r), get(r, 'linkRemoved').from, get(r, 'linkRemoved').severity], ['linkRemoved', 'From B Work B: FS, no lag', 'minor']);
  r = compare(trio([L(0, 1), L(1, 2)], { totalFloat: 0 }), trio([L(0, 1)], { totalFloat: 0 }));
  H.eq('removed from critical work is major', get(r, 'linkRemoved').severity, 'major');
  H.deep('and is listed as a recovery fact', r.summary.recovery, [{ text: '1 link to or from critical work was removed. This is worth checking.', count: 1 }]);
  r = compare(trio([L(0, 1)]), trio([L(0, 1, 'FS', 5)]));
  H.deep('lag change', [kinds(r), get(r, 'linkChanged').to, get(r, 'linkChanged').variance, get(r, 'linkChanged').unit], ['linkChanged', 'From A Work A: FS, lag 5 working days', 5, 'working days']);
  r = compare(trio([L(0, 1)]), trio([L(0, 1, 'SS')]));
  H.deep('type change', [kinds(r), get(r, 'linkChanged').to, get(r, 'linkChanged').variance], ['linkChanged', 'From A Work A: SS, no lag', null]);
  H.eq('an unreadable lag is not a change', compare(trio([L(0, 1, 'FS', 3)]), trio([L(0, 1, 'FS', null)])).changes.length, 0);
  r = compare(trio([L(0, 1, 'SS', 2), L(0, 1, 'FF', 2)]), trio([L(0, 1, 'FF', 2), L(0, 1, 'SS', 4)]));
  H.deep('two links between one pair are not crossed', [kinds(r), get(r, 'linkChanged').variance], ['linkChanged', 2]);
  H.eq('one of two equal links removed', kinds(compare(trio([L(0, 1), L(0, 1)]), trio([L(0, 1)]))), 'linkRemoved');
  H.eq('order in the file does not matter', compare(trio([L(0, 1), L(1, 2)]), plan([act('C'), act('B'), act('A')], { links: [L(1, 0), L(2, 1)] })).changes.length, 0);
  r = compare(trio([L(0, 1)]), plan([act('A'), act('B'), act('N')], { links: [L(0, 2), L(2, 1)] }));
  H.eq('new work in between: one link removed, two added', kinds(r), 'added,deleted,linkAdded,linkAdded,linkRemoved');
  H.eq('the link on the predecessor side names the successor', only(r, 'linkAdded').find(c => c.id === 'A').to, 'To N Work N: FS, no lag');
  r = compare(plan([act('A')]), plan([act('A'), act('N'), act('M')], { links: [L(1, 2)] }));
  H.eq('links inside new work are not listed', only(r, 'linkAdded').length, 0);
  const none = trio([]);
  none.has.links = false;
  H.eq('a file with no link column is unknown', compare(trio([L(0, 1)]), none).changes.length, 0);
  const rows = plan([act('S', { type: 'summary' }), act('B')], { links: [L(0, 1)] });
  H.eq('links on summary rows are left out', compare(rows, plan([act('S', { type: 'summary' }), act('B')], { links: [L(0, 1)] })).changes.length, 0);
}

function matching() {
  H.suite('matching');
  const named = (id, name, fields) => act(id, { name, ...fields });
  let r = compare(plan([named('A1', 'Pour slab')]), plan([named('B1', 'Pour  SLAB')]));
  H.deep('the same name is never matched for the user', [r.pairs.length, r.added, r.deleted], [0, [0], [0]]);
  H.deep('but it is offered', r.ambiguous.map(a => [a.c, a.candidates]), [[0, [0]]]);
  r = compare(plan([named('A1', 'Pour slab', { wbs: ['X'] }), named('A2', 'Pour slab', { wbs: ['Y'] })]), plan([named('B1', 'Pour slab', { wbs: ['Y'] })]));
  H.deep('the same WBS is offered first', r.ambiguous[0].candidates, [1, 0]);
  r = compare(plan([act('A'), act('A')]), plan([act('A')]));
  H.deep('an ID repeated in the base is ambiguous', [r.pairs.length, r.ambiguous[0].candidates, r.added, r.deleted], [0, [0, 1], [0], [0, 1]]);
  r = compare(plan([act('A')]), plan([act('A'), act('A', { name: 'Other' })]));
  H.deep('an ID repeated in the current file is ambiguous', [r.pairs.length, r.ambiguous.map(a => a.c)], [0, [0, 1]]);
  H.check('and says why', /used more than once/.test(r.ambiguous[0].why));
  H.eq('blank IDs do not match each other', compare(plan([named('', 'x')]), plan([named('', 'y')])).pairs.length, 0);
  H.eq('summary rows are left out', compare(plan([act('S', { type: 'summary' })]), plan([act('S', { type: 'summary' }), act('T', { type: 'summary' })])).changes.length, 0);

  const base = plan([named('A1', 'Pour slab'), named('A2', 'Cure')]);
  const now = plan([named('A1', 'Cure'), named('B1', 'Pour slab')]);
  r = compare(base, now, { matches: new Map([[1, 0], [0, null]]) });
  H.deep('manual matches win over IDs', r.pairs, [{ b: 0, c: 1, by: 'you' }]);
  H.deep('null means new, and is not asked again', [r.added, r.ambiguous.length], [[0], 0]);
  r = compare(base, now, { matches: new Map([[0, 1], [1, 1]]) });
  H.deep('one base activity is given only once', r.pairs, [{ b: 1, c: 0, by: 'you' }]);
  H.eq('a decision about a position that does not exist is ignored', compare(base, now, { matches: new Map([[0, 99], [99, 0]]) }).pairs[0].by, 'id');

  const xer = list => plan(list, { format: 'xer' });
  r = compare(xer([act('A', { uid: '7' })]), xer([act('Z', { uid: '7' })]));
  H.deep('a new activity ID is found by unique number', [r.pairs, r.summary.idChanged], [[{ b: 0, c: 0, by: 'uid' }], 1]);
  H.deep('and shown', [get(r, 'renamed').from, get(r, 'renamed').to], ['A Work A', 'Z Work Z']);
  H.eq('not across formats', compare(xer([act('A', { uid: '7' })]), plan([act('Z', { uid: '7' })])).pairs.length, 0);
  H.eq('not in tables, where the number is only the ID', compare(plan([act('A', { uid: '7' })]), plan([act('Z', { uid: '7' })])).pairs.length, 0);
  r = compare(xer([act('A', { uid: '1' }), act('B', { uid: '2' }), act('C', { uid: '3' })]), xer([act('A', { uid: '11' }), act('B', { uid: '12' }), act('N', { uid: '3' })]));
  H.eq('numbers that disagree with the IDs prove nothing', r.pairs.length, 2);
  H.eq('a repeated unique number is not used', compare(xer([act('A', { uid: '7' }), act('B', { uid: '7' })]), xer([act('Z', { uid: '7' })])).pairs.length, 0);

  const msp = list => plan(list, { format: 'mspdi' });
  r = compare(msp([named('1', 'Dig', { uid: '10' }), named('2', 'Pour', { uid: '20' })]), msp([named('1', 'Survey', { uid: '30' }), named('2', 'Dig', { uid: '10' }), named('3', 'Pour', { uid: '20' })]));
  H.deep('Microsoft Project matches by unique number, not row', [r.pairs, r.added], [[{ b: 0, c: 1, by: 'uid' }, { b: 1, c: 2, by: 'uid' }], [0]]);
  H.eq('a new row number is not an ID change', kinds(r), 'added');
  H.eq('a row number never matches by itself', compare(msp([named('1', 'Dig', { uid: '10' })]), msp([named('1', 'Pour', { uid: '11' })])).pairs.length, 0);
  H.eq('nor against another format', compare(msp([named('1', 'Dig', { uid: '10' })]), plan([named('1', 'Pour')])).pairs.length, 0);
  H.eq('unless the name agrees too', compare(msp([named('1', 'Dig', { uid: '10' })]), plan([named('1', 'dig')])).pairs.length, 1);

  const many = Array.from({ length: 12 }, (_, i) => i);
  r = compare(plan(many.map(i => act(`${i}`, { name: `n${i}` }))), plan(many.map(i => act(`${i}`, { name: `n${i + 1}` }))));
  H.check('row numbers used as IDs give a warning', /row numbers/.test(r.notes[0] || ''));
}

function results() {
  H.suite('summary, baseline and sheets');
  const base = freeze(plan([act('A', { totalFloat: 0 }), act('B', { totalFloat: 5 }), act('C', { status: 'active', percent: 40, remaining: 6, actualStart: D }), act('S', { type: 'summary', finish: D + 900 })], { links: [{ from: 0, to: 1, type: 'FS', lag: 0 }] }));
  const now = freeze(plan([act('A', { totalFloat: -3, remaining: 4, duration: 4, finish: D + 5 }), act('B', { totalFloat: 9, finish: D + 25 }), act('C', { status: 'active', percent: 60, remaining: 4, actualStart: D }), act('N', { baseFinish: 5 })]));
  const r = freeze(compare(base, now));
  const s = r.summary;
  H.deep('finish, critical and negative counts', [s.finishFrom, s.finishTo, s.finishVariance, s.criticalFrom, s.criticalTo, s.negativeFrom, s.negativeTo], [D + 11, D + 25, 14, 1, 1, 0, 1]);
  H.deep('recovery counts', s.recovery.map(f => f.count), [1, 1, 1]);
  H.check('each fact is worth checking, not proof', s.recovery.every(f => /worth checking/.test(f.text)));
  H.eq('no float at all gives null, not zero', compare(plan([act('A', { totalFloat: null })]), now).summary.criticalFrom, null);
  H.eq('no finish gives a null variance', compare(plan([act('A', { finish: null })]), now).summary.finishVariance, null);
  H.eq('remaining cut on started work with more progress is not a fact', step({ status: 'active', percent: 40, remaining: 6 }, { status: 'active', percent: 60, remaining: 4 }).summary.recovery.length, 0);
  H.eq('started work with unknown progress is not a fact', step({ status: 'active', remaining: 6 }, { status: 'active', remaining: 4 }).summary.recovery.length, 0);
  H.eq('started work with the same progress is', step({ status: 'active', percent: 40, remaining: 6 }, { status: 'active', percent: 40, remaining: 4 }).summary.recovery[0].count, 1);

  const applied = applyBaseline(now, base, r);
  H.deep('baseline dates come from the match', applied.activities.map(a => [a.baseStart, a.baseFinish]), [[D, D + 11], [D, D + 11], [D, D + 11], [null, null]]);
  H.deep('baseline flag set, input untouched', [applied.has.baseline, now.activities[3].baseFinish, now.activities[0].baseFinish], [true, 5, null]);
  H.check('the checks can read it', inspect(applied, { dataDate: D + 12 }).checks.find(c => c.key === 'missed').status !== 'unavailable');
  H.eq('no match means no baseline', applyBaseline(now, plan([act('Q', { name: 'q' })]), compare(plan([act('Q', { name: 'q' })]), now)).has.baseline, false);

  const sheet = changeSheet(r, { title: 'Review', base: 'Rev 0', current: 'Rev 1' }, XLSX.styles);
  const head = sheet.rows.findIndex(row => row[0] && row[0].v === 'Activity ID');
  H.eq('ten columns', sheet.rows[head].length, 10);
  H.eq('ten widths', sheet.cols.length, 10);
  H.eq('one row per change', sheet.rows.length - head - 1, r.changes.length);
  H.check('variance is a number', sheet.rows.slice(head + 1).some(row => row[6] && typeof row[6].v === 'number'));
  H.check('unknown variance is empty', sheet.rows.slice(head + 1).some(row => row[6] === null));
  H.check('PM_XLSX builds it', XLSX.build(sheet, {}).length > 1000);
  H.check('meta and styles are optional', changeSheet(r).rows.length > r.changes.length);

  const rows = threeWay(plan([act('A'), act('B'), act('X')]), plan([act('A', { finish: D + 14 }), act('B'), act('P', { finish: null })]), plan([act('A', { finish: D + 21 }), act('N')]));
  const by = id => rows.find(row => row.id === id);
  H.deep('one row per activity', rows.map(row => row.id), ['A', 'N', 'B', 'P', 'X']);
  H.deep('variance and movement', [by('A').finishVariance, by('A').finishMovement], [10, 7]);
  H.deep('values of one side', by('A').previous, { start: D, finish: D + 14, duration: 10, totalFloat: 20 });
  H.deep('missing sides are null', [by('N').baseline, by('N').finishVariance, by('B').current, by('B').finishMovement, by('X').previous], [null, null, null, null, null]);
  H.eq('no previous file', threeWay(plan([act('A')]), null, plan([act('A')]))[0].previous, null);
  const xer = (id, uid) => plan([act(id, { uid })], { format: 'xer' });
  H.eq('the previous update bridges a changed ID', threeWay(plan([act('A')]), xer('A', '1'), xer('Z', '1')).length, 1);
}

function steps() {
  H.suite('waterfall');
  const moves = values => waterfall(values).map(s => [s.from, s.to, s.move, s.since]);
  H.deep('each step starts where the last one ended', moves([10, 14, 12]), [[null, 10, null, null], [10, 14, 4, 0], [14, 12, -2, 1]]);
  H.deep('a missing date is not a move, and the next step says what it is measured from', moves([10, null, 13]), [[null, 10, null, null], [null, null, null, null], [10, 13, 3, 0]]);
  H.deep('a late first date has nothing to move from', moves([null, 5, 5]), [[null, null, null, null], [null, 5, null, null], [5, 5, 0, 1]]);
  const values = [100, 131, null, 120, 142];
  H.eq('the steps add up to the whole move', waterfall(values).reduce((sum, s) => sum + (s.move || 0), 0), 42);
  H.deep('nothing to draw', waterfall([]), []);
}

function revisions() {
  H.suite('history');
  const rev = (name, activities, dataDate, extra = {}) => { const schedule = plan(activities, { project: { dataDate }, ...extra }); return { name, schedule, report: inspect(schedule) }; };
  const low = (id, totalFloat, fields) => act(id, { totalFloat, ...fields });
  const find = (h, check, id) => h.issues.find(x => x.check === check && x.id === id) || {};
  const state = (h, check, id) => { const x = find(h, check, id); return [x.first, x.last, x.resolvedIn, x.returned, x.state]; };

  H.deep('no revisions', [history([]).frames.length, history([]).recovery], [0, null]);
  let h = history([rev('late', [act('A')], D + 5), rev('early', [act('A')], D)]);
  H.deep('sorted by data date', h.frames.map(f => [f.name, f.source]), [['early', 1], ['late', 0]]);
  h = history([rev('one', [act('A')], D + 5), rev('two', [act('A')], null)]);
  H.deep('one unknown data date keeps the given order', h.frames.map(f => f.name), ['one', 'two']);

  h = history([
    rev('r0', [low('Fixed', -5), low('Gone', -5), low('Blank', -5), low('Back', -5), low('Open', -5), low('Left', -5)], D),
    rev('r1', [low('Fixed', 3), low('Blank', null), low('Back', 3), low('Open', -6)], D + 1),
    rev('r2', [low('Fixed', 3), low('Blank', null), low('Back', -2), low('Open', -7), low('Left', -1)], D + 2)
  ]);
  H.deep('resolved', state(h, 'negative', 'Fixed'), [0, 0, 1, false, 'resolved']);
  H.deep('a deleted activity is removed, not resolved', state(h, 'negative', 'Gone'), [0, 0, null, false, 'removed']);
  H.deep('blank float is unknown, not resolved', state(h, 'negative', 'Blank'), [0, 0, null, false, 'unknown']);
  H.deep('resolved and came back', state(h, 'negative', 'Back'), [0, 2, null, true, 'open']);
  H.deep('still open', state(h, 'negative', 'Open'), [0, 2, null, false, 'open']);
  H.deep('work that left and returned keeps its history', state(h, 'negative', 'Left'), [0, 2, null, true, 'open']);
  H.deep('track shows the gap', h.track('Left').map(t => [t.r, t.present, t.totalFloat]), [[0, true, -5], [1, false, null], [2, true, -1]]);
  H.check('track lists the checks', h.track('Open')[2].checks.includes('negative'));
  H.eq('an unknown ID is absent everywhere', h.track('nope').some(t => t.present), false);

  h = history([rev('r0', [low('A', -5)], D), rev('r1', [low('A', null)], D + 1)]);
  H.deep('a check that could not run is unknown', state(h, 'negative', 'A'), [0, 0, null, false, 'unknown']);
  H.deep('frames keep unknown as null', [h.frames[1].negative, h.frames[1].worstFloat, h.frames[1].criticalCount, h.frames[1].critical.size], [null, null, null, 0]);
  h = history([rev('r0', [low('A', -5)], D), rev('r1', [low('A', -5), low('A', 5)], D + 1)]);
  H.eq('a repeated ID is unknown, not removed', h.issues.find(x => x.check === 'negative' && x.first === 0).state, 'unknown');
  h = history([rev('r0', [low('A', -5, { name: 'Dig' })], D), rev('r1', [low('B', 5, { name: 'Dig' })], D + 1)]);
  H.eq('a possible match is unknown, not removed', find(h, 'negative', 'A').state, 'unknown');
  h = history([rev('r0', [low('A', -5)], D), rev('r1', [low('A', null, { status: 'done', actualStart: D, actualFinish: D, start: D, finish: D, remaining: 0, percent: 100 }), low('B', 5)], D + 1)]);
  H.eq('finished work no longer has negative float', find(h, 'negative', 'A').state, 'resolved');
  const open3 = [act('A'), act('B'), act('C')];
  const noLinks = plan(open3.map(a => ({ ...a })), { project: { dataDate: D } });
  noLinks.has.links = false;
  h = history([rev('r0', open3, D), { name: 'r1', schedule: noLinks, report: inspect(noLinks) }]);
  H.deep('a check with no data in the later file is unknown', [find(h, 'logic', 'B').state, h.frames[1].logic], ['unknown', null]);
  const lagged = lag => rev('x', [act('A'), act('B')], D, { links: [{ from: 0, to: 1, type: 'FS', lag }] });
  h = history([lagged(-3), lagged(null)]);
  H.eq('an unreadable lag does not resolve a negative lag', find(h, 'leads', 'B').state, 'unknown');
  const late = finish => rev('x', [act('A', { finish, baseFinish: D - 5 }), act('B', { baseFinish: null, status: 'done', actualFinish: D - 1 })], D);
  h = history([late(D + 1), late(D + 2)]);
  H.eq('whole-schedule bei findings are kept in history', h.issues.some(x => x.check === 'bei'), true);

  let second;
  h = history([
    rev('r0', [act('A'), act('M', { type: 'finish', duration: 0, remaining: 0, finish: D + 30 }), low('B', 4, { wbs: ['Area 2'] })], D),
    second = rev('r1', [act('A', { finish: D + 15, status: 'done', actualStart: D, actualFinish: D + 15, remaining: 0, totalFloat: null }), act('M', { type: 'finish', duration: 0, remaining: 0, finish: D + 42 }), low('B', -2, { wbs: ['Area 2'], remaining: 7.5 }), act('N', { wbs: ['Area 3'], remaining: null, duration: 2.5 })], D + 16)
  ]);
  const [f0, f1] = h.frames;
  H.deep('frame figures', [f0.done, f0.total, f0.remaining, f0.finish, f1.done, f1.percentDone, f1.remaining, f1.negative, f1.worstFloat, [...f1.critical]], [0, 3, 20, D + 30, 1, 25, 10, 1, -2, ['B']]);
  H.deep('health and coverage come from the report', [f1.health, f1.coverage, f1.findings], (({ report }) => [report.score.value, report.score.coverage, report.findings.length])(second));
  H.deep('milestones', f1.milestones, [{ key: 'id:M', id: 'M', name: 'Work M', finish: D + 42 }]);
  /* Microsoft Project's ID is a row number, so a row put in above moves it. */
  const gate = (id, uid, name, finish) => act(id, { uid, name, type: 'finish', duration: 0, remaining: 0, finish });
  const project = (name, activities, dataDate) => rev(name, activities, dataDate, { format: 'mspdi' });
  const rowed = history([project('r0', [gate('1', '10', 'Handover', D + 30), gate('2', '20', 'Close', D + 60)], D), project('r1', [gate('1', '30', 'New gate', D + 10), gate('2', '10', 'Handover', D + 35), gate('3', '20', 'Close', D + 60), gate('4', '', 'No number', D + 9)], D + 7)]);
  H.deep('a milestone in a Microsoft Project file is followed by its unique number', rowed.frames.map(f => f.milestones.filter(m => m.key === 'uid:10').map(m => [m.id, m.name, m.finish])), [[['1', 'Handover', D + 30]], [['2', 'Handover', D + 35]]]);
  H.deep('a milestone with nothing to follow it by has no key', rowed.frames[1].milestones.map(m => m.key), ['uid:30', 'uid:10', 'uid:20', '']);
  H.deep('heat', h.heat, [
    { wbs: 'Area 1', values: [{ slip: 0, negative: 0, activities: 2 }, { slip: 8, negative: 0, activities: 2 }] },
    { wbs: 'Area 2', values: [{ slip: 0, negative: 0, activities: 1 }, { slip: 0, negative: 1, activities: 1 }] },
    { wbs: 'Area 3', values: [null, { slip: null, negative: 0, activities: 1 }] }
  ]);
  const event = kind => h.events.filter(e => e.kind === kind);
  H.eq('finish event', event('finish')[0].text, `The latest finish moved 12 calendar days later, from 1 Apr 2026 to 13 Apr 2026.`);
  H.deep('milestone, critical, negative and added events', ['milestone', 'critical', 'negative', 'added', 'path'].map(kind => event(kind).map(e => [e.r, e.id])), [[[1, 'M']], [[1, 'B']], [[1, 'B']], [[1, null]], [[1, null]]]);
  H.check('no event claims cause or entitlement', h.events.every(e => !/entitle|caused|responsib|blame/i.test(e.text)));
  H.eq('recovery names the last two', `${h.recovery.from} ${h.recovery.to} ${h.recovery.finishVariance}`, 'r0 r1 12');
  h = history([rev('r0', [act('A')], D), rev('r1', [act('A', { remaining: null, status: 'active', actualStart: D })], D)]);
  H.eq('one unknown remaining duration makes the total unknown', h.frames[1].remaining, null);
  const twelve = float => Array.from({ length: 12 }, (_, i) => low(`T${i}`, float));
  h = history([rev('r0', twelve(5), D), rev('r1', twelve(0), D)]);
  H.deep('many of one kind become one event', h.events.filter(e => e.kind === 'critical').map(e => [e.id, e.text]), [[null, '12 activities became critical.']]);
  freeze(h.frames);
  const frozen = [freeze(rev('r0', twelve(5), D)), freeze(rev('r1', twelve(-5), D))];
  H.eq('inputs are not changed', history(frozen).frames.length, 2);
  const cloned = structuredClone(history(frozen));
  H.deep('the result can leave a worker, and trackOf still works', trackOf(cloned, frozen, 'T3'), history(frozen).track('T3'));
}

function speed() {
  H.suite('large files');
  const big = shift => {
    const n = 20000;
    const activities = Array.from({ length: n }, (_, i) => act(shift && i % 50 === 0 ? `N${i}` : `A${i}`, {
      name: i % 50 === 0 ? 'Inspection' : `Work ${i}`, wbs: [`Area ${i % 40}`, `Level ${i % 7}`], start: D + (i % 900) + shift, finish: D + (i % 900) + 11 + shift, totalFloat: (i % 60) - shift, duration: 10 + (shift && i % 3)
    }));
    return plan(activities, { links: Array.from({ length: n - 1 }, (_, i) => ({ from: i, to: i + 1, type: 'FS', lag: shift && i % 9 === 0 ? 2 : 0 })) });
  };
  const [a, b] = [big(0), big(4)];
  const t = process.hrtime.bigint();
  const r = compare(a, b);
  const ms = Number(process.hrtime.bigint() - t) / 1e6;
  H.eq('all unchanged IDs matched', r.pairs.length, 19600);
  H.check('candidate lists stay short', r.ambiguous.length === 400 && r.ambiguous.every(x => x.candidates.length <= 20));
  H.check('20,000 activities in under 3 seconds', ms < 3000, `${ms.toFixed(0)} ms`);
}

function run() { changeKinds(); links(); matching(); results(); steps(); revisions(); speed(); }

module.exports = { title: TITLE, run };

if (require.main === module) {
  H.reset();
  run();
  H.report(TITLE);
}
