'use strict';

const H = require('./harness');
const { makeActivity, makeSchedule, makeCalendar, parseIsoDay, ScheduleError } = require('../src/checker/model.js');
const { fromTable } = require('../src/checker/import.js');
const { matchColumns } = require('../src/checker/table.js');
const { RULES, inspect } = require('../src/checker/checks.js');
const SAMPLE = require('../src/checker/sample.js');
const XLSX = require('../src/site/scripts/xlsx.js');
const T = require('../src/checker/review-text.js');
const R = require('../src/checker/review.js');
const G = require('../src/checker/group.js');

const TITLE = 'Schedule checker: contractor review';
const ARABIC = /[\u0621-\u064a]/;
const day = parseIsoDay;
const TODAY = day('2026-06-10');
const META = { project: 'Community library fit-out', contractor: 'Example Contracting', revision: '03', reviewer: 'A. Reviewer', today: TODAY, dueDate: '2026-06-24' };
const clone = value => JSON.parse(JSON.stringify(value));
/* The page gets its report from a worker, which cannot send the calculation. */
const slim = report => ({ ...report, cpm: { ok: report.cpm.ok } });

function refuses(name, fn, words) {
  let error = null;
  try { fn(); } catch (e) { error = e; }
  H.check(name, error instanceof ScheduleError && (!words || words.test(error.message)), error ? `${error.name}: ${error.message}` : 'nothing was thrown');
}

function sample() {
  const table = { rows: SAMPLE.rows, header: 0, date1904: false };
  const schedule = fromTable(table, matchColumns(SAMPLE.rows[0]), { dataDate: day(SAMPLE.statusDate) });
  return { schedule, report: slim(inspect(schedule)) };
}

/* A small network from short lines. Links are [from, to, type, lag]. */
function network(activities, links = [], project = {}, has = {}) {
  const list = activities.map(a => makeActivity({ duration: 5, remaining: 5, ...a }));
  const at = new Map(list.map((a, i) => [a.id || a.name, i]));
  const schedule = makeSchedule({
    format: 'table', activities: list, project: { dataDate: day('2026-03-01'), ...project },
    links: links.map(([from, to, type = 'FS', lag = 0]) => ({ from: at.get(from), to: at.get(to), type, lag })),
    calendars: new Map([['c', makeCalendar({ id: 'c', week: [true, true, true, true, true, false, false] })]])
  });
  Object.assign(schedule.has, has);
  return { schedule, report: slim(inspect(schedule)) };
}

const point = type => ({ type, duration: 0, remaining: 0 });
/* n activities with nothing before or after them, between a start and a finish. */
const many = n => network([{ id: 'S', name: 'Start', ...point('start') }, ...[...Array(n)].map((_, i) => ({ id: `T${i}`, name: `Task ${i}` })), { id: 'F', name: 'Finish', ...point('finish') }], [['S', 'F']]);

/* Every sentence checks.js can write, planted at least once. */
function everything() {
  const d = day;
  const done = { status: 'done', remaining: 0, percent: 100 };
  const main = network([
    { id: 'S', name: 'Start', type: 'start', duration: 0, remaining: 0 },
    { id: 'A1', name: 'Pour slab', totalFloat: -4, start: d('2026-02-01'), finish: d('2026-02-05'), baseFinish: d('2026-02-05'), resources: 0 },
    { id: 'A2', name: 'Cure slab', totalFloat: 60.5, duration: 1200, remaining: 1200, resources: 2, baseFinish: d('2026-02-20'), status: 'active', actualStart: d('2026-02-10'), percent: 100, finish: d('2026-02-20') },
    { id: 'A3', name: 'صب الأعمدة', totalFloat: 2, duration: -3, remaining: 0, constraints: [{ type: 'ms', date: d('2026-04-02') }, { type: 'mf', date: null }] },
    { id: 'A4', name: 'Zero work', duration: 0, remaining: 0, percent: 40 },
    { id: 'M1', name: 'Long milestone', type: 'finish', duration: 2 },
    { id: 'A5', name: 'Backwards', ...done, remaining: 3, percent: 90, actualStart: d('2026-02-20'), actualFinish: d('2026-02-10'), baseFinish: d('2026-02-01') },
    { id: 'A6', name: 'Too soon', ...done, actualStart: d('2026-03-05'), actualFinish: d('2026-03-09') },
    { id: 'A7', name: 'Started early', status: 'active', actualStart: d('2026-02-12'), percent: 10, finish: d('2026-03-20'), totalFloat: 0 },
    { id: 'A8', name: 'Follows a start', status: 'active', actualStart: d('2026-02-02'), percent: 10, constraints: [{ type: 'so', date: null }, { type: 'fo', date: d('2026-05-01') }] },
    { id: 'A9', name: 'Only finish-to-finish' }, { id: 'B1', name: 'Only start-to-start' }, { id: 'B2', name: 'Alone' },
    { id: '', name: 'No ID here' },
    { id: 'F', name: 'Finish', type: 'finish', duration: 0, remaining: 0 }
  ], [
    ['S', 'A1'], ['S', 'A1'], ['A1', 'A2', 'FS', -2], ['A2', 'A3', 'SS', 3], ['A3', 'A4', 'FF', 30], ['A4', 'M1', 'SF', 0], ['A1', 'A3'], ['A2', 'A3'],
    ['M1', 'A5'], ['A1', 'A7'], ['S', 'A8', 'SS'], ['A5', 'A6'], ['A6', 'F'], ['A7', 'F'], ['A8', 'F'], ['A1', 'A9', 'FF'], ['A9', 'F'], ['S', 'B1'], ['B1', 'F', 'SS'], ['M1', 'F'], ['A1', 'F']
  ], {}, { actuals: true });
  const loop = network([{ id: 'S', name: 'Start' }, ...'ABCDEFG'.split('').map(id => ({ id, name: `Work ${id}` }))],
    [['S', 'A'], ['A', 'B'], ['B', 'C'], ['C', 'D'], ['D', 'E'], ['E', 'F'], ['F', 'G'], ['G', 'A']]);
  const late = network([
    { id: 'A', name: 'Dig', start: d('2026-03-02'), finish: d('2026-03-05'), totalFloat: -2 },
    { id: 'B', name: 'Pour', start: d('2026-03-08'), finish: d('2026-03-12'), totalFloat: -2 }
  ], [['A', 'B']]);
  const stuck = network([
    { id: 'A', name: 'Dig', start: d('2026-03-02') }, { id: 'B', name: 'Pour', constraints: [{ type: 'ms', date: d('2027-03-01') }] }
  ], [['A', 'B']]);
  return [main, loop, late, stuck];
}

function wording() {
  H.suite('wording');
  H.eq('there are 24 rules', RULES.length, 24);
  for (const rule of RULES) {
    const text = T.RULE_TEXT.get(rule.key);
    for (const part of ['name', 'impact', 'action']) {
      H.check(`${rule.key}: ${part} in English`, !!text.en[part] && !ARABIC.test(text.en[part]));
      H.check(`${rule.key}: ${part} in Arabic`, ARABIC.test(text.ar[part]));
    }
    H.check(`${rule.key}: has a category code`, /^[A-Z]{3}$/.test(T.CATEGORIES[rule.group].code));
    H.check(`${rule.key}: the reason it cannot run is in Arabic`, ARABIC.test(T.reason(`Needs ${rule.needs}.`, 'ar')));
  }
  const sets = { SEVERITIES: 3, STATUS_TEXT: 4, DECISION_TEXT: 3, VERDICTS: 5, CATEGORIES: 7, HEADINGS: null, TABLE: null, FACTS: null, PLACEHOLDERS: null, PHRASES: null };
  for (const [name, size] of Object.entries(sets)) {
    const entries = Object.entries(T[name]);
    if (size) H.eq(`${name} has ${size} entries`, entries.length, size);
    H.deep(`${name} has both languages`, entries.filter(([, v]) => !v.en || ARABIC.test(v.en) || !ARABIC.test(v.ar)).map(([k]) => k), []);
  }
  H.deep('codes A to E', R.CODES.map(c => c.code), ['A', 'B', 'C', 'D', 'E']);
  H.check('every code has both languages', R.CODES.every(c => c.meaning.en && ARABIC.test(c.meaning.ar)));
  H.deep('a status has a word', R.STATUSES.filter(s => !T.STATUS_TEXT[s]), []);
  H.deep('a decision has a word', R.DECISIONS.filter(s => !T.DECISION_TEXT[s]), []);
}

function evidence() {
  H.suite('evidence in Arabic');
  const cases = everything();
  const hit = new Set();
  const untranslated = [];
  const lost = [];
  const noSentence = [];
  for (const { schedule, report } of cases) {
    for (const f of report.findings) {
      hit.add(f.check);
      const ar = T.evidence(f, schedule, report, 'ar');
      const a = schedule.activities[f.i];
      if (!ARABIC.test(ar) || ar === f.evidence) untranslated.push(`${f.check}: ${f.evidence}`);
      /* Month names and days change language. Every other figure must survive. */
      const figures = text => (text.match(/\d[\d.,]*/g) || []).map(n => n.replace(/[.,]$/, '')).sort().join(' ');
      if (figures(f.evidence.replace(/^Milestone.*?(\d)/, '$1')) !== figures(ar)) lost.push(`${f.check}: ${f.evidence} / ${ar}`);
      for (const lang of ['en', 'ar']) {
        const said = T.observation(f, schedule, report, lang);
        if (!said.endsWith('.') || /undefined|null|NaN/.test(said) || (a && a.id && !said.includes(a.id)) || (lang === 'ar') !== ARABIC.test(said.replace(/صب الأعمدة/g, ''))) noSentence.push(said);
      }
    }
  }
  H.deep('the fixtures plant every check', RULES.map(r => r.key).filter(k => !hit.has(k)), []);
  H.deep('every finding has Arabic evidence', untranslated, []);
  H.deep('no figure is lost or changed', lost, []);
  H.deep('every finding makes a whole sentence', noSentence, []);

  const [main, loop] = cases;
  const get = (key, id, set = main) => set.report.findings.find(f => f.check === key && (set.schedule.activities[f.i] || {}).id === id);
  const en = (key, id) => T.observation(get(key, id), main.schedule, main.report, 'en');
  const ar = (key, id) => T.evidence(get(key, id), main.schedule, main.report, 'ar').replace(/\u200e/g, '');
  H.eq('logic sentence', en('logic', 'B2'), 'Activity B2 (Alone) has nothing before it and nothing after it.');
  H.eq('lead sentence', en('leads', 'A2'), 'Activity A2 (Cure slab) has a finish-to-start link from A1 (Pour slab) with a lag of -2 working days.');
  H.eq('float sentence', en('negative', 'A1'), 'Activity A1 (Pour slab) has total float of -4 working days.');
  H.eq('progress sentence', en('progress', 'A5'), 'Activity A5 (Backwards) has progress that does not add up: actual finish 10 Feb 2026 is before actual start 20 Feb 2026; finished, with 3 working days remaining; finished, but 90% complete.');
  H.eq('constraint without a date', en('hard', 'A8'), 'Activity A8 (Follows a start) has a date constraint: “Start on”, with no date in the file; finish on 1 May 2026.');
  H.eq('float in Arabic', ar('negative', 'A1'), 'الفائض الكلي -4 أيام عمل');
  H.eq('many days in Arabic', ar('long', 'A2'), 'المدة 1,200 يوم عمل، وتتجاوز الحد البالغ 44');
  H.deep('three to ten take the plural in Arabic', [0, 1, 2, 3, 10, 11, 103, 111, 2.5].map(n => T.arDays(n)),
    ['0 يوم عمل', '1 يوم عمل', '2 يوم عمل', '3 أيام عمل', '10 أيام عمل', '11 يوم عمل', '103 أيام عمل', '111 يوم عمل', '2.5 يوم عمل']);
  H.eq('dates in Arabic', ar('future', 'A6'), 'البداية الفعلية 5 مارس 2026 والنهاية الفعلية 9 مارس 2026، بعد تاريخ البيانات 1 مارس 2026');
  H.check('a minus sign is held in place', T.evidence(get('negative', 'A1'), main.schedule, main.report, 'ar').includes('\u200e-4'));
  H.eq('circle in Arabic', T.evidence(get('loops', 'A', loop), loop.schedule, loop.report, 'ar').replace(/\u200e/g, ''), 'ضمن حلقة مغلقة من الروابط، عدد أنشطتها 7: A، B، C، D، E، F، …');
  const odd = { ...get('negative', 'A1'), evidence: 'Float is -9 working days' };
  H.eq('evidence that does not match the schedule stays in English', T.evidence(odd, main.schedule, main.report, 'ar'), 'Float is -9 working days');
  H.eq('an activity that does not exist', T.evidence({ check: 'logic', i: 999, evidence: 'Nothing after it' }, main.schedule, main.report, 'ar'), 'Nothing after it');
  H.eq('an unknown check', T.evidence({ check: 'constructor', i: 0, evidence: 'x' }, main.schedule, main.report, 'ar'), 'x');
}

function making() {
  H.suite('comments from the sample');
  const { schedule, report } = sample();
  const before = JSON.stringify([schedule.activities, report.findings]);
  const list = R.generate(schedule, report, META);
  const wanted = report.findings.filter(f => ['fail', 'warning'].includes(report.checks.find(c => c.key === f.check).status));
  H.eq('one comment for each finding of a failed check', list.length, 17);
  H.eq('and none is left over', list.length, wanted.length);
  H.deep('the references', list.map(c => c.ref), [
    'SCH-LOG-001', 'SCH-LOG-002', 'SCH-LOG-003', 'SCH-FLT-001', 'SCH-FLT-002', 'SCH-FLT-003', 'SCH-FLT-004', 'SCH-FLT-005', 'SCH-FLT-006', 'SCH-FLT-007',
    'SCH-DUR-001', 'SCH-DUR-002', 'SCH-DAT-001', 'SCH-DAT-002', 'SCH-DAT-003', 'SCH-CON-001', 'SCH-CON-002']);
  H.check('each comment traces to its finding', list.every((c, k) => c.check === wanted[k].check && c.activities[0] === wanted[k].i && c.text.en.evidence === wanted[k].evidence && c.severity === wanted[k].severity
    && c.activityId === schedule.activities[wanted[k].i].id && c.text.en.observation.includes(c.activityId) && c.text.ar.observation.includes(c.activityId)));
  H.deep('information and unavailable checks make none', list.filter(c => ['redundant', 'near', 'resources', 'missed', 'bei'].includes(c.check)), []);
  H.eq('observation', list[1].text.en.observation, 'Activity A630 (Fit signs) has nothing after it.');
  H.eq('observation in Arabic', list[1].text.ar.observation.replace(/\u200e/g, ''), 'النشاط A630 (Fit signs) ليس له نشاط لاحق.');
  H.eq('key', list[1].key, 'logic|A630');
  H.check('people fill the owner, the date and the decision', list.every(c => !c.owner && !c.due && !c.response && !c.notes && c.status === 'open' && c.decision === 'draft'));
  H.deep('history starts at the review', list[0].log, [{ day: TODAY, event: 'Raised in revision 03' }]);
  H.eq('the same input gives the same output', JSON.stringify(R.generate(schedule, report, META)), JSON.stringify(list));
  H.eq('the schedule and report are not changed', JSON.stringify([schedule.activities, report.findings]), before);

  H.suite('one comment for each check');
  const grouped = R.generate(schedule, report, META, { group: 'check' });
  H.deep('one for each failed check', grouped.map(c => c.check), report.checks.filter(c => c.status === 'fail').map(c => c.key));
  H.eq('it names its activities', grouped[0].text.en.observation, 'Missing links: 3 cases, in 3 activities: A440, A630 and A830.');
  H.eq('and gives each one its evidence', grouped[0].text.en.evidence, 'A440: Nothing before it and nothing after it\nA630: Nothing after it\nA830: Nothing before it');
  H.eq('activities keeps the full list', grouped.reduce((n, c) => n + c.activities.length, 0), 17);
  H.eq('the grouping can be read back', R.groupingOf(grouped), 'check');
  H.eq('and so can the other', R.groupingOf(list), 'activity');

  const small = many(150);
  H.eq('the fixture has 150 findings', small.report.findings.length, 150);
  H.eq('150 findings: one each', R.generate(small.schedule, small.report, META).length, 150);
  const large = many(151);
  const one = R.generate(large.schedule, large.report, META);
  H.eq('151 findings: one for the check', one.length, 1);
  H.eq('with all 151 activities', one[0].activities.length, 151);
  H.check('the sentence stops at 20', one[0].text.en.observation.endsWith('and 131 more.') && one[0].text.en.evidence.split('\n').length === 21);

  H.suite('keys');
  const twin = network([{ id: 'A', name: 'a' }, { id: 'B', name: 'b' }, { id: 'B', name: 'other b' }],
    [['A', 'B', 'SS', 2], ['A', 'B', 'FF', 2], ['A', 'B', 'SS', 4]]);
  twin.schedule.links.push({ from: 0, to: 1, type: 'SS', lag: 6 });
  twin.report = slim(inspect(twin.schedule));
  const keys = R.generate(twin.schedule, twin.report, META).map(c => c.key);
  H.eq('two links between one pair do not share a key', new Set(keys).size, keys.length);
  H.check('the predecessor and link type are in the key', keys.includes('types|B|A|SS') && keys.includes('types|B|A|FF') && keys.includes('types|B|A|SS#2'), keys.join(' '));
  const bare = network([{ name: 'Only a name' }, { name: 'Another' }, { name: 'Third' }], [['Another', 'Third']]);
  H.eq('a name stands in for a missing ID', R.generate(bare.schedule, bare.report, META).map(c => c.key)[0], 'logic|Only a name');
  const huge = network([{ id: 'X'.repeat(5000), name: 'N'.repeat(50000) }, { id: 'Y', name: 'y' }, { id: 'Z', name: 'z' }], [['Y', 'Z']]);
  const giant = R.generate(huge.schedule, huge.report, META);
  H.eq('very long names still save and open', R.load(R.save(giant, META)).comments.length, giant.length);
  refuses('findings from another schedule', () => R.generate({ ...schedule, activities: [] }, report, META), /another schedule/);
  refuses('a review date that is not a day', () => R.generate(schedule, report, { today: '2026' }), /whole day/);
}

function editing() {
  H.suite('changing a comment');
  const { schedule, report } = sample();
  const list = R.generate(schedule, report, META);
  const first = list[0];
  const frozen = JSON.stringify(first);
  const next = TODAY + 1;
  const accepted = R.update(first, { decision: 'accepted', owner: 'Planning team', due: '2026-06-20' }, next);
  H.eq('the original is untouched', JSON.stringify(first), frozen);
  H.deep('what changed is logged', accepted.log.slice(1), [
    { day: next, event: 'Responsible party set to “Planning team”' }, { day: next, event: 'Due date set to 2026-06-20' }, { day: next, event: 'Accepted' }]);
  H.eq('no change, no log', R.update(accepted, { decision: 'accepted' }, next).log.length, accepted.log.length);
  refuses('rejecting needs a reason', () => R.update(first, { decision: 'rejected' }, next), /reason/);
  refuses('blank space is not a reason', () => R.update(first, { decision: 'rejected', reason: ' \n ' }, next), /reason/);
  const rejected = R.update(first, { decision: 'rejected', reason: 'Agreed as a stand-alone item' }, next);
  H.eq('a rejection is logged with its reason', rejected.log[1].event, 'Rejected: “Agreed as a stand-alone item”');
  refuses('the reason cannot be removed', () => R.update(rejected, { reason: '' }, next), /reason/);
  const back = R.update(rejected, { decision: 'draft' }, next);
  H.eq('leaving a rejection drops the reason', back.reason, '');
  refuses('so the next one needs a new reason', () => R.update(back, { decision: 'rejected' }, next), /reason/);
  H.eq('even when the page sends the old reason back', R.update(rejected, { decision: 'accepted', reason: rejected.reason }, next).reason, '');
  refuses('a draft cannot be closed', () => R.update(first, { status: 'closed' }, next), /accepted/);
  refuses('a rejected comment cannot be closed', () => R.update(rejected, { status: 'closed' }, next), /accepted/);
  const closed = R.update(accepted, { status: 'closed' }, next);
  H.eq('an accepted comment can', closed.status, 'closed');
  H.eq('accept and close in one step', R.update(first, { decision: 'accepted', status: 'closed' }, next).status, 'closed');
  refuses('a closed comment cannot go back to draft', () => R.update(closed, { decision: 'draft' }, next), /Reopen/);

  const edited = R.update(first, { text: { en: { observation: 'A440 has no links at all.' } } }, next);
  H.check('an edit is marked', edited.edited && edited.text.en.observation === 'A440 has no links at all.' && edited.text.ar.observation === first.text.ar.observation);
  H.eq('typing all day is one entry', R.update(edited, { text: { en: { observation: 'A440 has no links.' } } }, next).log.length, edited.log.length);
  H.eq('the whole wording can be sent back', R.update(first, { text: first.text }, next).edited, false);
  refuses('evidence cannot be edited', () => R.update(first, { text: { en: { evidence: 'Late by a month' } } }, next), /evidence/);
  refuses('an empty observation', () => R.update(first, { text: { en: { observation: ' ' } } }, next), /empty/);
  refuses('an unknown field', () => R.update(first, { ref: 'SCH-LOG-999' }, next), /cannot be changed/);
  refuses('a prototype field', () => R.update(first, JSON.parse('{"__proto__":{"decision":"accepted"}}'), next), /cannot be changed/);
  refuses('a language that is not there', () => R.update(first, JSON.parse('{"text":{"__proto__":{"observation":"x"}}}'), next));
  refuses('an impossible date', () => R.update(first, { due: '2026-02-30' }, next), /year-month-day/);
  refuses('an unknown status', () => R.update(first, { status: 'approved' }, next));
  refuses('an unknown decision', () => R.update(first, { decision: 'toString' }, next));
  refuses('text that is not text', () => R.update(first, { owner: 5 }, next), /text/);
  refuses('text that is too long', () => R.update(first, { response: 'x'.repeat(8001) }, next), /longer/);
  refuses('no change given', () => R.update(first, null, next));

  const some = R.bulk(list, ['SCH-LOG-001', 'SCH-FLT-002'], { decision: 'accepted' }, next);
  H.eq('bulk changes the chosen comments', some.filter(c => c.decision === 'accepted').map(c => c.ref).join(), 'SCH-LOG-001,SCH-FLT-002');
  H.eq('and leaves the rest alone', some[1], list[1]);
  refuses('bulk names the comment that failed', () => R.bulk(some, ['SCH-LOG-001', 'SCH-LOG-002'], { status: 'closed' }, next), /^SCH-LOG-002: Only/);
  refuses('bulk with an unknown reference', () => R.bulk(list, ['SCH-LOG-900'], {}, next), /SCH-LOG-900/);
}

function carrying() {
  H.suite('the next revision');
  const day2 = TODAY + 30;
  const row = (id, extra) => ({ id, name: `Task ${id}`, totalFloat: 0, ...extra });
  const one = network([row('A', point('start')), row('B', { totalFloat: -4 }), row('C'), row('D'), row('E', point('finish'))], [['A', 'E']]);
  /* C is linked, B is later, F is new, D stays unlinked. */
  const two = network([row('A', point('start')), row('F'), row('B', { totalFloat: -9 }), row('C'), row('D'), row('E', point('finish'))], [['A', 'C'], ['C', 'E']]);
  let previous = R.generate(one.schedule, one.report, { ...META, revision: '01' });
  H.deep('revision 01', previous.map(c => `${c.ref} ${c.key}`), ['SCH-LOG-001 logic|B', 'SCH-LOG-002 logic|C', 'SCH-LOG-003 logic|D', 'SCH-FLT-001 negative|B']);
  previous = R.bulk(previous, previous.map(c => c.ref), { decision: 'accepted' }, TODAY);
  previous = R.bulk(previous, ['SCH-LOG-003'], { status: 'closed', response: 'Will not be linked', notes: 'Ask again', owner: 'Contractor' }, TODAY);
  previous = R.bulk(previous, ['SCH-FLT-001'], { text: { en: { observation: 'Task B is 4 days late.' } } }, TODAY);
  const fresh = R.generate(two.schedule, two.report, { ...META, revision: '02', today: day2 });
  const input = JSON.stringify([previous, fresh]);
  const next = R.carry(previous, fresh, day2, { report: two.report });
  const by = ref => next.find(c => c.ref === ref);
  H.eq('the inputs are untouched', JSON.stringify([previous, fresh]), input);
  H.deep('references and keys', next.map(c => `${c.ref} ${c.key}`), ['SCH-LOG-001 logic|B', 'SCH-LOG-002 logic|C', 'SCH-LOG-003 logic|D', 'SCH-FLT-001 negative|B', 'SCH-LOG-004 logic|F']);
  H.check('a fixed comment is kept and flagged', by('SCH-LOG-002').gone && by('SCH-LOG-002').status === 'open' && by('SCH-LOG-002').revision === '01' && !by('SCH-LOG-002').activities.length);
  H.eq('and says so', by('SCH-LOG-002').log.at(-1).event, 'Not found in this revision. Confirm and close.');
  const d = by('SCH-LOG-003');
  H.check('a closed comment that is back is reopened', d.status === 'reopened' && d.response === 'Will not be linked' && d.notes === 'Ask again' && d.owner === 'Contractor' && d.decision === 'accepted');
  H.deep('and logged', d.log.at(-1), { day: day2, event: 'Reopened: found again in revision 02' });
  H.check('positions follow the new file', by('SCH-LOG-001').activities[0] === 2 && by('SCH-LOG-001').first === '01' && by('SCH-LOG-001').revision === '02');
  const b = by('SCH-FLT-001');
  H.check('an edit survives, with new evidence and a warning', b.text.en.observation === 'Task B is 4 days late.' && b.text.en.evidence === 'Float is -9 working days' && b.text.ar.observation.includes('-9') && b.stale);
  H.eq('the change of evidence is logged', b.log.at(-1).event, 'Evidence changed from “Float is -4 working days” to “Float is -9 working days”');
  H.eq('editing it again clears the warning', R.update(b, { text: { en: { observation: 'Task B is 9 days late.' } } }, day2).stale, false);
  H.deep('the report names stale comments', R.report('register', { comments: next }).stale, ['SCH-FLT-001']);

  /* F goes and G comes. Its number must not be used again. */
  const three = network([row('A', point('start')), row('C'), row('E', point('finish')), row('G')], [['A', 'C'], ['C', 'E']]);
  const third = R.carry(next, R.generate(three.schedule, three.report, { ...META, revision: '03', today: day2 }), day2);
  H.eq('a number is never used twice', third.find(c => c.key === 'logic|G').ref, 'SCH-LOG-005');
  H.eq('all references differ', new Set(third.map(c => c.ref)).size, third.length);
  H.eq('nothing is dropped', third.length, next.length + 1);
  H.eq('"not found" is logged once', third.find(c => c.ref === 'SCH-LOG-002').log.length, by('SCH-LOG-002').log.length);
  const fourth = R.carry(third, R.generate(two.schedule, two.report, { ...META, revision: '04', today: day2 }), day2);
  H.check('a comment can come back', !fourth.find(c => c.key === 'logic|F').gone && fourth.find(c => c.key === 'logic|F').log.at(-1).event === 'Found again in this revision');

  const shut = R.bulk(R.bulk(fresh, [fresh[0].ref], { decision: 'accepted' }, day2), [fresh[0].ref], { status: 'closed' }, day2);
  H.eq('opening the same file again reopens nothing', R.carry(shut, fresh, day2, { same: true })[0].status, 'closed');
  H.eq('and changes nothing at all', JSON.stringify(R.carry(shut, fresh, day2, { same: true })), JSON.stringify(shut));

  const blind = network([row('A', { totalFloat: null, ...point('start') }), row('B', { totalFloat: null }), row('E', { totalFloat: null, ...point('finish') })], [['A', 'B'], ['B', 'E']]);
  const unread = R.carry(previous, R.generate(blind.schedule, blind.report, META), day2, { report: blind.report });
  const float = unread.find(c => c.check === 'negative');
  H.check('a check that could not run is not "not found"', !float.gone && float.unchecked && float.log.at(-1).event === 'This check could not run on this revision.');
  refuses('the two groupings cannot be mixed', () => R.carry(previous, R.generate(two.schedule, two.report, META, { group: 'check' }), day2), /same way/);
  const groups = R.generate(one.schedule, one.report, META, { group: 'check' });
  H.eq('one comment for each check carries too', R.carry(groups, R.generate(two.schedule, two.report, META, { group: 'check' }), day2).length, 2);
  /* Reviews saved before the UID change keyed Microsoft Project comments by row
     ID, which is what the other formats still do. */
  const msp = (rows, format = 'mspdi') => {
    const x = network(rows.map(([id, uid, name]) => ({ id, uid, name })));
    x.schedule.format = format;
    return x;
  };
  const rows = [['1', '101', 'Dig'], ['2', '102', 'Pour'], ['3', '103', 'Cure']];
  const write = x => R.generate(x.schedule, x.report, META);
  const saved = write(msp(rows, 'table')).map(c => ({ ...c, decision: 'accepted', owner: 'Planner' }));
  const reopened = R.carry(saved, write(msp(rows)), day2);
  H.deep('row-ID keys match, and none is doubled', [reopened.length, reopened.filter(c => c.gone).length, reopened.filter(c => c.owner).length], [saved.length, 0, saved.length]);
  H.check('the matched comment takes the UID key', reopened.every(c => c.key.includes('uid:')));
  const shifted = [['1', '104', 'New work'], ['2', '101', 'Dig'], ['3', '102', 'Pour'], ['4', '103', 'Cure']];
  const moved = R.carry(saved, write(msp(shifted)), day2);
  H.check('after rows move a comment follows its activity', moved.filter(c => c.owner).every(c => !c.gone && c.activityName === saved.find(s => s.ref === c.ref).activityName)
    && moved.filter(c => c.activityName === 'New work').every(c => !c.owner));

  /* One comment for a whole float check, then no float to read. */
  const floats = value => network([{ id: 'A', name: 'Dig', totalFloat: value }, { id: 'B', name: 'Pour', totalFloat: 5 }]);
  const low = floats(-2);
  const blank = floats(null);
  const whole = x => R.generate(x.schedule, x.report, META, { group: 'check' });
  const lost = R.carry(whole(low), whole(blank), day2, { report: blank.report }).find(c => c.check === 'negative');
  H.check('a grouped float comment with blank float was not checked', lost.unchecked && !lost.gone);
  const clear = floats(3);
  H.check('with every float present it is not found', R.carry(whole(low), whole(clear), day2, { report: clear.report }).find(c => c.check === 'negative').gone);

  H.deep('nothing before', R.carry([], fresh, day2), fresh);
  H.check('nothing after', R.carry(previous, [], day2).every(c => c.gone));
}

/* Which opened files are updates of one project, and so share one review. */
function grouping() {
  H.suite('project groups');
  const file = (name, tasks, project = {}) => ({ file: name, project: { id: '', name: '', ...project }, activities: tasks.map(([id, task]) => ({ id, name: task })) });
  const tasks = (from, to) => [...Array(to - from)].map((_, i) => [`A${from + i}`, `Task ${from + i}`]);
  const keys = (...files) => files.reduce((done, f) => { const next = G.assign(done.groups, f); return { groups: next.groups, keys: [...done.keys, next.key] }; }, { groups: [], keys: [] }).keys;

  H.deep('updates with no project name share a group', keys(file('u1.xlsx', tasks(0, 10)), file('u2.xlsx', tasks(2, 12))), [1, 1]);
  H.deep('unrelated one-activity files stay apart', keys(file('alpha.csv', [['A', 'Alpha']]), file('beta.csv', [['A', 'Beta']])), [1, 2]);
  H.deep('the same small file opened again matches', keys(file('alpha.csv', [['A', 'Alpha']]), file('alpha.csv', [['A', 'Alpha']])), [1, 1]);
  H.deep('two shared activities are not enough', keys(file('a', tasks(0, 2)), file('b', tasks(0, 2))), [1, 2]);
  H.deep('nor is less than half of the smaller', keys(file('a', tasks(0, 10)), file('b', tasks(7, 17))), [1, 2]);
  H.deep('the same ID with another name is another activity', keys(file('a', tasks(0, 5)), file('b', tasks(0, 5).map(([id]) => [id, `Other ${id}`]))), [1, 2]);
  H.deep('a stated name matches', keys(file('a', tasks(0, 3), { name: 'Tower' }), file('b', tasks(5, 8), { name: 'Tower' })), [1, 1]);
  H.deep('a stated ID matches', keys(file('a', tasks(0, 3), { id: 'T1', name: 'Update 1' }), file('b', tasks(5, 8), { id: 'T1', name: 'Update 2' })), [1, 1]);
  H.deep('a new name each update still matches by activities', keys(file('a', tasks(0, 8), { name: 'Tower U1' }), file('b', tasks(0, 9), { name: 'Tower U2' })), [1, 1]);
  H.deep('an update may match any earlier one', keys(file('a', tasks(0, 8)), file('b', tasks(4, 12)), file('c', tasks(8, 16))), [1, 1, 1]);
  const before = G.assign([], file('a', tasks(0, 5)));
  const kept = JSON.stringify(before.groups[0].files.map(f => [...f.tasks]));
  G.assign(before.groups, file('b', tasks(0, 6)));
  H.eq('assigning leaves the earlier groups alone', JSON.stringify(before.groups[0].files.map(f => [...f.tasks])), kept);
  const checked = (findings, dataDate = 1) => ({ dataDate, findings });
  const late = { check: 'negative', i: 0, evidence: 'Total float -2' };
  H.eq('a reopened file gets the same stamp', G.stamp(checked([late])), G.stamp(checked([{ ...late }])));
  H.check('other findings or another data date do not', G.stamp(checked([late])) !== G.stamp(checked([])) && G.stamp(checked([late])) !== G.stamp(checked([late], 2)));
}

function reporting() {
  H.suite('reports');
  const { schedule, report } = sample();
  let list = R.generate(schedule, report, META);
  list = list.map((c, k) => k % 3 === 0 ? R.update(c, { decision: 'accepted', notes: 'SECRET-NOTE' }, TODAY)
    : k % 3 === 1 ? R.update(c, { decision: 'rejected', reason: 'SECRET-REASON' }, TODAY) : c);
  const accepted = list.filter(c => c.decision === 'accepted').map(c => c.ref);
  const hidden = list.filter(c => c.decision !== 'accepted').map(c => c.ref);
  const base = { comments: list, report, schedule, meta: META };
  for (const kind of R.KINDS) {
    for (const lang of ['en', 'ar']) {
      const made = R.report(kind, { ...base, lang });
      const text = JSON.stringify(made.blocks);
      H.check(`${kind} ${lang}: no draft, rejected or internal text`, !hidden.some(ref => text.includes(ref)) && !/SECRET/.test(text));
      H.deep(`${kind} ${lang}: says what was left out`, made.left, { draft: 5, rejected: 6 });
      H.check(`${kind} ${lang}: has a title and direction`, made.title && made.lang === lang && made.dir === (lang === 'ar' ? 'rtl' : 'ltr'));
      H.check(`${kind} ${lang}: nothing is undefined`, !/undefined|null|NaN|\[object/.test(text), text.slice(0, 300));
      const strings = made.blocks.flatMap(b => b.type === 'table' ? [...b.head, ...b.rows.flat()] : b.type === 'list' ? b.items : b.type === 'facts' ? b.facts.flat() : [b.text]);
      H.check(`${kind} ${lang}: every value is text`, strings.every(s => typeof s === 'string'));
      H.check(`${kind} ${lang}: rows match their heading`, made.blocks.filter(b => b.type === 'table').every(b => b.rows.every(r => r.length === b.head.length)));
      if (lang === 'ar') H.check(`${kind} ar: headings are Arabic`, made.blocks.every(b => b.type !== 'table' || b.head.every(h => ARABIC.test(h))));
    }
  }
  const register = R.report('register', base).blocks.find(b => b.type === 'table');
  H.deep('the register holds the accepted comments', register.rows.map(r => r[0]), accepted);
  const technical = JSON.stringify(R.report('technical', base).blocks);
  H.check('the technical report holds them all', accepted.every(ref => technical.includes(ref)));
  const checklist = R.report('checklist', base).blocks;
  const list2 = checklist.find(b => b.type === 'table');
  H.eq('the checklist groups comments that ask for the same thing', checklist.find(b => b.type === 'list').items[2], 'High float: Check what depends on this activity. (SCH-FLT-004, SCH-FLT-007)');
  H.eq('the check list has every check', list2.rows.length, 24);
  H.deep('a row of it', list2.rows[0], ['Logic', 'Missing links', '5%', 'Over limit', '3 of 29', 'SCH-LOG-001']);
  H.deep('a check that did not run', list2.rows.find(r => r[1] === 'Work without resources').slice(2), ['', 'Not checked', '', '']);
  const closed = R.bulk(list, [accepted[0]], { status: 'closed' }, TODAY);
  H.eq('a closed comment leaves the actions', R.report('actions', { ...base, comments: closed }).blocks.find(b => b.type === 'table').rows.length, accepted.length - 1);
  refuses('an unknown report', () => R.report('constructor', base));
  refuses('a check list without checks', () => R.report('checklist', { comments: list }));
  H.check('a register needs no schedule', R.report('register', { comments: list }).blocks.length === 2);
  const grouped = R.bulk(R.generate(...Object.values(many(151)), META), ['SCH-LOG-001'], { decision: 'accepted' }, TODAY);
  const big = many(151);
  const full = R.report('technical', { comments: grouped, report: big.report, schedule: big.schedule, meta: META }).blocks.filter(b => b.type === 'table').at(-1);
  H.eq('a grouped comment is listed in full', full.rows.length, 151);

  H.suite('the letter');
  const en = /approv|reject|accept|no objection|entitle/i;
  const ar = /معتمد|اعتماد|موافق|مرفوض|رفض|قبول|مقبول/;
  const words = made => JSON.stringify(made.blocks);
  const letters = [base, { comments: list }, { comments: [] }, { ...base, meta: {} }];
  H.check('no decision unless a code was chosen, English', letters.every(input => !en.test(words(R.report('letter', { ...input, lang: 'en' })))));
  H.check('no decision unless a code was chosen, Arabic', letters.every(input => !ar.test(words(R.report('letter', { ...input, lang: 'ar' })))));
  const named = clone(schedule);
  H.check('an activity called "Design approved" does not get in', named.activities.some(a => /approved/.test(a.name)) && !en.test(words(R.report('letter', base))));
  const empty = words(R.report('letter', { comments: list }));
  H.check('empty fields are placeholders', ['[Contractor name]', '[Project name]', '[Revision]', '[Reviewer name]', '[Response due date]', '[Letter date]', '[Review code]'].every(p => empty.includes(p)));
  const letter = R.report('letter', base);
  H.check('it is marked as a draft', letter.blocks[0].note && /^Draft\./.test(letter.blocks[0].text) && /^مسودة/.test(R.report('letter', { ...base, lang: 'ar' }).blocks[0].text));
  H.check('it counts the open comments', words(letter).includes('There are 6 open comments (2 critical, 2 major, 2 minor).'), words(letter));
  H.check('it uses the given date', words(letter).includes('by 24 Jun 2026.'));
  H.check('a chosen code appears', words(R.report('letter', { ...base, code: 'B' })).includes('B: Approved with comments'));
  H.check('with the meaning the reader gave it', words(R.report('letter', { ...base, code: '2', codes: [{ code: '2', meaning: { en: 'Resubmit', ar: 'أعد التقديم' } }], lang: 'ar' })).includes('2: أعد التقديم'));
  refuses('a code that is not in the list', () => R.report('letter', { ...base, code: 'Z' }), /not in your list/);
}

/* A strict reader for our own CSV, so the test does not share code with it. */
function readCsv(text) {
  const rows = [[]];
  const cell = /"((?:[^"]|"")*)"(,|\r\n)/gy;
  let at = 0;
  let m;
  while ((m = cell.exec(text))) { rows[rows.length - 1].push(m[1].replace(/""/g, '"')); at = cell.lastIndex; if (m[2] === '\r\n') rows.push([]); }
  rows.pop();
  return at === text.length ? rows : null;
}

function files() {
  H.suite('register files');
  const attacks = ['=1+1', '+1+1', '-2+3+cmd|\' /C calc\'!A0', '@SUM(1)', '\t=1+1', '\r=1+1', '\n=1+1', '  =1+1', '\u00a0=1+1', '＝1+1', 'a"b', 'a,b', 'two\r\nlines', 'x;=1+1', 'x\t=1+1', 'x",=1+1', '=HYPERLINK("http://example.com","open")'];
  const { schedule, report } = sample();
  let list = R.generate(schedule, report, META).slice(0, 1);
  const calm = text => text.replace(/\u200e/g, '');
  const live = /(^|[;,\t\n"])\s*[=+\-@＝＋－＠]/;
  for (const attack of attacks) {
    const comment = R.update({ ...list[0], activityName: attack, activityId: attack }, { decision: 'accepted', owner: attack, response: attack }, TODAY);
    const csv = R.registerCsv([comment], META, 'en');
    const rows = csv[0] === '\ufeff' && readCsv(csv.slice(1));
    H.check(`${JSON.stringify(attack)}: the CSV is well formed`, rows && rows.length === 2 && rows[1].length === rows[0].length);
    H.deep(`${JSON.stringify(attack)}: no cell can start a formula`, rows[1].filter(v => live.test(v) || /^[\t\r\n]/.test(v)), []);
    H.eq(`${JSON.stringify(attack)}: and it reads the same`, calm(rows[1][10]), attack.replace(/\r\n?/g, '\n'));
    const sheet = R.registerSheet([comment], META, 'en', XLSX.styles);
    H.check(`${JSON.stringify(attack)}: the sheet holds safe text`, sheet.rows.flat().every(c => typeof c.v === 'string' && !live.test(c.v)));
  }
  const minus = R.registerCsv([R.update(list[0], { decision: 'accepted', response: '-4 working days' }, TODAY)], META, 'en');
  H.check('ordinary text is not garbled', minus.includes('\u200e-4 working days"') && !minus.includes('\'-4'));
  list = R.bulk(R.generate(schedule, report, META), ['SCH-LOG-001', 'SCH-FLT-001'], { decision: 'accepted', notes: 'SECRET-NOTE' }, TODAY);
  list = R.bulk(list, ['SCH-LOG-002'], { decision: 'rejected', reason: 'SECRET-REASON' }, TODAY);
  const csv = R.registerCsv(list, META, 'ar');
  H.eq('the CSV holds accepted comments only', readCsv(csv.slice(1)).length, 3);
  H.check('and no internal text', !/SECRET/.test(csv) && !/SECRET/.test(JSON.stringify(R.registerSheet(list, META, 'en', XLSX.styles))));
  H.check('the headings are Arabic', readCsv(csv.slice(1))[0].every(h => ARABIC.test(h)));
  const inside = readCsv(R.registerCsv(list, META, 'en', { internal: true }).slice(1));
  H.eq('the internal copy holds every comment', inside.length, 18);
  const sheet = R.registerSheet(list, META, 'ar', XLSX.styles);
  H.check('the sheet has a width for each column', sheet.cols.length === sheet.rows.at(-1).length && sheet.cols.every(n => n > 0));
  H.check('its styles are the ones the workbook has', sheet.rows[0][0].s === XLSX.styles.title && sheet.rows.at(-1)[0].s === XLSX.styles.wrap && sheet.rows[7][0].s === XLSX.styles.head);
  H.check('and it builds a workbook', XLSX.build(sheet, { title: sheet.name }).length > 5000);
  H.eq('a date that stands alone keeps its order in Arabic', T.dayText(day('2026-06-20'), 'ar'), '\u200f20 يونيو 2026');
  H.check('a broken character cannot spoil the workbook', !/[\ud800-\udfff\ufffe\uffff]/.test(JSON.stringify(R.registerSheet([R.update({ ...list[0], activityName: 'a\ud800b\uffff\u0001' }, { owner: 'x' }, TODAY)], META, 'en', XLSX.styles)).replace(/[\ud800-\udbff][\udc00-\udfff]/g, '')));
}

function saving() {
  H.suite('saving and opening');
  const { schedule, report } = sample();
  let list = R.generate(schedule, report, META);
  list = R.bulk(list, ['SCH-LOG-001'], { decision: 'accepted', status: 'closed', owner: 'فريق التخطيط', due: '2026-06-20', text: { ar: { action: 'ربط النشاط.' } } }, TODAY);
  list = R.bulk(list, ['SCH-LOG-002'], { decision: 'rejected', reason: 'Not needed' }, TODAY);
  const meta = { ...META, code: 'C', codes: R.CODES };
  const text = R.save(list, meta);
  const back = R.load(text);
  H.deep('comments survive', back.comments, list);
  H.deep('details survive', back.meta, { project: META.project, contractor: META.contractor, revision: '03', reviewer: 'A. Reviewer', code: 'C', today: TODAY, dueDate: '2026-06-24', codes: R.CODES });
  H.eq('saving again gives the same file', R.save(back.comments, back.meta), text);
  H.eq('a byte order mark is allowed', R.load(`\ufeff${text}`).comments.length, list.length);
  H.eq('an empty review', R.load(R.save([], {})).comments.length, 0);
  H.eq('a carried review saves', R.load(R.save(R.carry(list, [], TODAY), META)).comments[2].gone, true);

  const damaged = (name, change, words) => {
    const data = JSON.parse(text);
    change(data, data.comments[0]);
    refuses(name, () => R.load(JSON.stringify(data)), words || /cannot be opened/);
  };
  refuses('not text', () => R.load(null));
  refuses('not JSON', () => R.load('PK\u0003\u0004'), /not a saved review/);
  refuses('nested without end', () => R.load('['.repeat(2e6)));
  for (const other of ['null', '[]', '"x"', '5', '{}', '{"format":"yazeed.project","version":1}']) refuses(`another file: ${other}`, () => R.load(other), /not a saved review/);
  damaged('a later version', d => { d.version = 2; }, /different version/);
  damaged('a version as text', d => { d.version = '1'; }, /different version/);
  damaged('comments that are not a list', d => { d.comments = { length: 1 }; });
  damaged('a comment that is null', d => { d.comments[0] = null; });
  damaged('no details', d => { delete d.meta; });
  damaged('details of the wrong type', d => { d.meta.project = { toString: 'x' }; });
  damaged('a date that is not one', d => { d.meta.dueDate = '2026-13-01'; });
  damaged('a day far outside any calendar', d => { d.meta.today = 1e15; });
  damaged('a damaged code list', d => { d.meta.codes = [{ code: 'A', meaning: 'Approved' }]; });
  for (const key of ['ref', 'key', 'check', 'severity', 'activityId', 'activityName', 'wbs', 'activities', 'revision', 'first', 'text', 'owner', 'due', 'response', 'notes', 'reason', 'status', 'decision', 'log']) {
    damaged(`${key} is missing`, (d, c) => { delete c[key]; });
    damaged(`${key} has the wrong type`, (d, c) => { c[key] = 7; });
  }
  damaged('an unknown check', (d, c) => { c.check = 'constructor'; });
  damaged('a reference from another category', (d, c) => { c.ref = 'SCH-FLT-900'; });
  damaged('a reference with markup', (d, c) => { c.ref = '<img src=x>'; });
  damaged('a reference that would run out of numbers', (d, c) => { c.ref = 'SCH-LOG-9999999999'; });
  damaged('a reference written two ways', (d, c) => { c.ref = 'SCH-LOG-0001'; });
  damaged('two equal references', d => { d.comments[1].ref = d.comments[0].ref; });
  damaged('two equal keys', d => { d.comments[1].key = d.comments[0].key; });
  damaged('a position below zero', (d, c) => { c.activities = [-1]; });
  damaged('a position with a fraction', (d, c) => { c.activities = [1.5]; });
  damaged('an edit of the prototype', (d, c) => { c.edits = ['__proto__.observation']; });
  damaged('closed but never accepted', (d, c) => { c.decision = 'draft'; }, /never accepted/);
  damaged('rejected without a reason', d => { d.comments[1].reason = ' '; }, /without a reason/);
  damaged('a very long paragraph', (d, c) => { c.text.en.observation = 'x'.repeat(8001); }, /too long/);
  damaged('a very long history', (d, c) => { c.log = Array(5001).fill({ day: 1, event: 'x' }); });
  damaged('more than 20,000 comments', d => { d.comments = Array(20001).fill(d.comments[0]); });
  damaged('a mark that is not yes or no', (d, c) => { c.gone = 'yes'; });

  const poison = text.replace('"comments": [', '"__proto__": {"polluted": 1}, "constructor": {"prototype": {"polluted": 1}}, "comments": [').replace('"ref": "SCH-LOG-001"', '"__proto__": {"polluted": 1, "decision": "accepted"}, "extra": "x", "ref": "SCH-LOG-001"');
  const clean = R.load(poison);
  H.check('a poisoned file changes no prototype', {}.polluted === undefined && clean.comments[0].polluted === undefined && Object.getPrototypeOf(clean.comments[0]) === Object.prototype);
  H.deep('and unknown fields are dropped', clean.comments, list);
  refuses('a field cannot come from the prototype', () => R.load(text.replace('"owner": "فريق التخطيط"', '"__proto__": {"owner": "x"}')));
  refuses('what cannot be opened cannot be saved', () => R.save([{ ...list[0], owner: 'x'.repeat(1001) }], META), /cannot be saved/);
}

function run() {
  wording();
  evidence();
  making();
  editing();
  carrying();
  grouping();
  reporting();
  files();
  saving();
}

module.exports = { title: TITLE, run };

if (require.main === module) {
  H.reset();
  run();
  H.report(TITLE);
}
