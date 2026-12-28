/* The checks and the score. Every check states who it applies to, what it
   counted and which limit it used. A check without its data is "unavailable":
   it is never a pass and never earns points. */
'use strict';

const { HARD, CONSTRAINTS, isMilestone, clock, label, formatDay, formatNumber, days, count } = require('./model.js');
const { graph, loops, calculate, pathTest } = require('./cpm.js');

const DEFAULTS = {
  longTask: 44, highFloat: 44, nearCritical: 10, longLag: 10, dataDate: null, includeNoLater: false,
  limits: {}, weights: {}
};

const DCMA = 'DCMA 14-point assessment';
const GAO = 'GAO Schedule Assessment Guide (GAO-16-89G)';
const OWN = 'This page';
/* Days converted from hours carry rounding dust. 44 days must not read as over 44. */
const SLACK = 1e-6;
const LINKS_IN = new Set(['leads', 'lags', 'longLags', 'types']);

/* limit: the highest share that passes, in percent. null means the result is
   for information and is not scored. of: what the share is a share of. */
const RULES = [
  { key: 'logic', group: 'Logic', name: 'Missing links', limit: 5, weight: 10, severity: 'major', of: 'unfinished activities', source: `${DCMA}, point 1`,
    about: 'Unfinished activities with nothing before them or nothing after them. One project start and one project finish are allowed, where one activity or a milestone marks each.',
    impact: 'A delay to this activity may not move the dates that depend on it.', action: 'Link it to the work it waits for and the work that waits for it.', needs: 'links between activities' },
  { key: 'dangling', group: 'Logic', name: 'Loose starts and finishes', limit: 0, weight: 5, severity: 'minor', of: 'unfinished activities', source: `${GAO}, best practice 2`,
    about: 'Activities that have links, but where nothing drives the start or nothing depends on the finish.',
    impact: 'The activity can grow longer without affecting any other work.', action: 'Add a finish-to-start or start-to-start link before it, or a link from its finish.', needs: 'links between activities' },
  { key: 'loops', group: 'Logic', name: 'Circular links', limit: 0, weight: 8, severity: 'critical', of: 'activities', source: `${GAO}, best practice 2`,
    about: 'Activities that wait for each other in a circle.',
    impact: 'No critical path can be calculated until the circle is broken.', action: 'Remove the link that closes the circle.', needs: 'links between activities' },
  { key: 'duplicates', group: 'Logic', name: 'Repeated links', limit: 0, weight: 2, severity: 'minor', of: 'links', source: OWN,
    about: 'Two or more links of the same type between the same two activities.',
    impact: 'The schedule is harder to read, and one of the lags is ignored.', action: 'Keep one link and delete the rest.', needs: 'links between activities' },
  { key: 'redundant', group: 'Logic', name: 'Links that add nothing', limit: null, weight: 0, severity: 'minor', of: 'links', source: OWN,
    about: 'A finish-to-start link with no lag, where a longer chain of the same kind already joins the two activities.',
    impact: 'None on the dates. Too many make the network hard to review.', action: 'Consider deleting the shorter link.', needs: 'links between activities' },
  { key: 'leads', group: 'Logic', name: 'Negative lags', limit: 0, weight: 5, severity: 'major', of: 'links', source: `${DCMA}, point 2`,
    about: 'Links into unfinished activities with a lag below zero.',
    impact: 'Work is planned to overlap in a way the network does not explain, and float is distorted.', action: 'Split the earlier activity, or use a start-to-start link.', needs: 'links between activities' },
  { key: 'lags', group: 'Logic', name: 'Positive lags', limit: 5, weight: 4, severity: 'minor', of: 'links', source: `${DCMA}, point 3`,
    about: 'Links into unfinished activities with a lag above zero.',
    impact: 'Waiting time is hidden inside a link, where nobody owns it.', action: 'Show the wait as an activity, such as curing or approval.', needs: 'links between activities' },
  { key: 'longLags', group: 'Logic', name: 'Very long lags', limit: 0, weight: 2, severity: 'major', of: 'links', source: `${OWN}, following ${GAO}, best practice 2`,
    about: 'Lags longer than the limit in the settings.',
    impact: 'A long lag often stands in for work that is missing from the schedule.', action: 'Replace the lag with the activity it stands for.', needs: 'links between activities' },
  { key: 'types', group: 'Logic', name: 'Links that are not finish-to-start', limit: 10, weight: 4, severity: 'minor', of: 'links', source: `${DCMA}, point 4`,
    about: 'Start-to-start, finish-to-finish and start-to-finish links into unfinished activities.',
    impact: 'Overlapping logic makes the critical path harder to follow.', action: 'Confirm that the two activities really overlap.', needs: 'links between activities' },

  { key: 'negative', group: 'Float', name: 'Negative float', limit: 0, weight: 9, severity: 'critical', of: 'unfinished activities', source: `${DCMA}, point 7`,
    about: 'Unfinished activities with total float below zero, as calculated by the software that made the file.',
    impact: 'The work is already too late for a date the schedule must meet.', action: 'Recover the time or agree a later date.', needs: 'total float' },
  { key: 'high', group: 'Float', name: 'High float', limit: 5, weight: 5, severity: 'minor', of: 'unfinished activities', source: `${DCMA}, point 6`,
    about: 'Unfinished activities with more total float than the limit in the settings.',
    impact: 'Very high float often means that a link is missing.', action: 'Check what depends on this activity.', needs: 'total float' },
  { key: 'near', group: 'Float', name: 'Nearly critical', limit: null, weight: 0, severity: 'minor', of: 'unfinished activities', source: `${GAO}, best practice 6`,
    about: 'Unfinished activities with float above zero and up to the near-critical limit in the settings.',
    impact: 'A short delay would make this work critical.', action: 'Watch these activities at each update.', needs: 'total float' },

  { key: 'long', group: 'Duration', name: 'Very long activities', limit: 5, weight: 5, severity: 'minor', of: 'unfinished activities', source: `${DCMA}, point 8`,
    about: 'Unfinished activities longer than the limit in the settings, milestones not counted. The baseline duration is used by DCMA; this page uses the original duration in the file.',
    impact: 'Progress on long work is hard to judge until it is nearly over.', action: 'Split it into shorter activities you can measure.', needs: 'durations' },
  { key: 'zero', group: 'Duration', name: 'Wrong durations', limit: 0, weight: 3, severity: 'major', of: 'activities', source: OWN,
    about: 'A duration below zero, an ordinary activity with no duration, or a milestone that has one.',
    impact: 'Time for this work is missing from the plan, or counted where it should not be.', action: 'Correct the duration or the activity type.', needs: 'durations and activity types' },

  { key: 'future', group: 'Dates and progress', name: 'Actual dates in the future', limit: 0, weight: 8, severity: 'critical', of: 'activities', source: `${DCMA}, point 9`,
    about: 'An actual start or finish after the data date.',
    impact: 'Work is reported as done before it could have been.', action: 'Correct the date with the person who reported it.', needs: 'actual dates and a data date' },
  { key: 'past', group: 'Dates and progress', name: 'Planned dates in the past', limit: 0, weight: 6, severity: 'major', of: 'unfinished activities', source: `${DCMA}, point 9`,
    about: 'Unfinished work with a start or finish before the data date and no actual date to match.',
    impact: 'The schedule was not updated, so the later dates are too early.', action: 'Report the actual date, or move the work after the data date.', needs: 'start and finish dates and a data date' },
  { key: 'progress', group: 'Dates and progress', name: 'Progress that does not add up', limit: 0, weight: 5, severity: 'major', of: 'activities', source: `${GAO}, best practice 9`,
    about: 'A finish before its start, finished work with time remaining, 100% without an actual finish, or progress without an actual start.',
    impact: 'The reported progress cannot be relied on.', action: 'Correct the dates, the percentage or the remaining duration.', needs: 'actual dates or percent complete' },
  { key: 'sequence', group: 'Dates and progress', name: 'Work done out of order', limit: 0, weight: 3, severity: 'minor', of: 'activities', source: `${GAO}, best practice 9`,
    about: 'Work that started before the activity it was linked to had finished or started.',
    impact: 'The link no longer describes how the work is being done.', action: 'Change the link to match the real sequence.', needs: 'links and actual dates' },

  { key: 'hard', group: 'Constraints and path', name: 'Fixed dates', limit: 5, weight: 6, severity: 'major', of: 'unfinished activities', source: `${DCMA}, point 5`,
    about: 'Constraints that hold a date in place: Must, Mandatory, Start On and Finish On. DCMA also counts No Later Than dates, which you can add in the settings.',
    impact: 'The date stays put when the work before it moves.', action: 'Remove the constraint unless a contract sets this date.', needs: 'constraint types' },
  { key: 'path', group: 'Constraints and path', name: 'Critical path test', limit: 0, weight: 7, severity: 'critical', of: 'schedule', source: `${DCMA}, point 12`,
    about: 'This page adds 600 working days to one critical activity and recalculates. The finish should move by the same amount. A difference of up to 2% is accepted, because calendars differ.',
    impact: 'The critical path is broken, so the finish date cannot be trusted.', action: 'Look for a missing link or a fixed date between this activity and the finish.', needs: 'links, durations and no circular links' },

  { key: 'resources', group: 'Resources', name: 'Work without resources', limit: null, weight: 0, severity: 'minor', of: 'unfinished activities', source: `${DCMA}, point 10`,
    about: 'Unfinished activities with a duration and nobody assigned. The assessment sets no limit.',
    impact: 'Nobody has confirmed that the duration is realistic.', action: 'Assign the crew or equipment, or note why none is needed.', needs: 'resource assignments' },

  { key: 'missed', group: 'Against the baseline', name: 'Finishes later than baseline', limit: 5, weight: 5, severity: 'major', of: 'activities due by the data date', source: `${DCMA}, point 11`,
    about: 'Activities due to finish by the data date that finished later than their baseline date, or have not finished.',
    impact: 'Work is slipping against the agreed plan.', action: 'Record the reason and the recovery step.', needs: 'baseline finish dates and a data date' },
  { key: 'cpli', group: 'Against the baseline', name: 'Critical path length index', limit: 0, weight: 4, severity: 'major', of: 'schedule', source: `${DCMA}, point 13`,
    about: 'Remaining critical path length plus total float, divided by the length. Below 0.95 misses the guide.',
    impact: 'The remaining work must go faster than planned to finish on time.', action: 'Agree a recovery plan for the critical path.', needs: 'total float, dates and a data date' },
  { key: 'bei', group: 'Against the baseline', name: 'Baseline execution index', limit: 0, weight: 4, severity: 'major', of: 'schedule', source: `${DCMA}, point 14`,
    about: 'Activities finished, divided by activities due by the data date plus any without a baseline date. Below 0.95 misses the guide.',
    impact: 'Fewer activities are being finished than the baseline planned.', action: 'Compare the finished work with the baseline by area.', needs: 'baseline finish dates and a data date' }
];

/* Ancestors through plain finish-to-start links, with a work budget so a dense
   network gives "unavailable" instead of a frozen page. */
function redundantLinks(schedule, net, sequence, budget = 4e6) {
  const { links, activities } = schedule;
  const place = new Int32Array(activities.length);
  sequence.forEach((i, at) => { place[i] = at; });
  /* Only links that the calculation follows can cover another one. */
  const drives = i => activities[i].type !== 'loe' && activities[i].type !== 'summary';
  const plain = k => links[k].type === 'FS' && links[k].lag === 0 && drives(links[k].from) && drives(links[k].to);
  const found = [];
  const mark = new Int32Array(activities.length).fill(-1);
  let spent = 0;
  for (let i = 0; i < activities.length; i += 1) {
    const mine = net.before[i].filter(plain);
    if (mine.length < 2) continue;
    let earliest = Infinity;
    for (const k of mine) earliest = Math.min(earliest, place[links[k].from]);
    const stack = mine.map(k => links[k].from);
    const direct = new Map(mine.map(k => [links[k].from, k]));
    const hit = new Set();
    while (stack.length) {
      const v = stack.pop();
      for (const k of net.before[v]) {
        spent += 1;
        const from = links[k].from;
        if (!plain(k) || place[from] < earliest) continue;
        if (direct.has(from)) hit.add(direct.get(from));
        if (mark[from] !== i) { mark[from] = i; stack.push(from); }
      }
      if (spent > budget) return null;
    }
    for (const k of hit) found.push(k);
  }
  return found;
}

/* One start and one finish may be open. Several candidates are resolved only
   when one of them is a milestone of the right kind. */
function endPoint(candidates, last) {
  if (candidates.length === 1) return candidates[0];
  const exact = candidates.filter(a => a.type === (last ? 'finish' : 'start'));
  const any = exact.length ? exact : candidates.filter(isMilestone);
  const byDate = (a, b) => (a.finish ?? a.start ?? 0) - (b.finish ?? b.start ?? 0) || a.i - b.i;
  const sorted = any.slice().sort(byDate);
  return (last ? sorted[sorted.length - 1] : sorted[0]) || null;
}

function inspect(schedule, settings = {}) {
  const options = { ...DEFAULTS, ...settings, limits: { ...settings.limits }, weights: { ...settings.weights } };
  const { activities, links, has } = schedule;
  const dataDate = options.dataDate ?? schedule.project.dataDate;
  const work = { ...schedule, project: { ...schedule.project, dataDate } };
  const real = activities.filter(a => a.type !== 'summary');
  /* DCMA leaves out level-of-effort and summary activities. */
  const pool = real.filter(a => a.type !== 'loe');
  const open = pool.filter(a => a.status !== 'done');
  const net = graph(schedule);
  const findings = [];
  const results = new Map();
  const notes = [];
  const add = (key, i, evidence, extra = {}) => findings.push({ check: key, i, evidence, ...extra });
  const checked = (key, base, extra = {}) => results.set(key, { base, ...extra });
  const missing = (key, why) => results.set(key, { unavailable: why || `Needs ${RULES.find(r => r.key === key).needs}.` });

  if (open.some(isMilestone)) notes.push('Milestones are counted with the unfinished activities. The DCMA assessment leaves them out.');

  const circles = has.links ? loops(schedule, net) : [];
  const cpm = has.links && !circles.length ? calculate(work, { net }) : { ok: false, reason: circles.length ? 'The network has circular links.' : 'This file has no links.' };

  if (cpm.ok && Math.floor(cpm.start) > Math.floor(cpm.dataDate)) notes.push('Nothing has started and the data date is before the planned start, so the page’s own path calculation begins at the planned start.');

  /* logic */
  const linkKeys = ['logic', 'dangling', 'loops', 'duplicates', 'redundant', 'leads', 'lags', 'longLags', 'types'];
  if (!has.links) linkKeys.forEach(key => missing(key));
  else {
    const linked = (list, side) => list.some(k => activities[links[k][side]].type !== 'summary');
    const noBefore = a => !a.before && !linked(net.before[a.i], 'from');
    const noAfter = a => !a.after && !linked(net.after[a.i], 'to');
    const start = endPoint(pool.filter(noBefore), false);
    const finish = endPoint(pool.filter(noAfter), true);
    if (start) notes.push(`${label(start)} was taken as the project start, so it needs nothing before it.`);
    if (finish) notes.push(`${label(finish)} was taken as the project finish, so it needs nothing after it.`);
    for (const a of open) {
      const b = noBefore(a) && a !== start;
      const f = noAfter(a) && a !== finish;
      if (b || f) add('logic', a.i, b && f ? 'Nothing before it and nothing after it' : b ? 'Nothing before it' : 'Nothing after it');
      if (isMilestone(a)) continue;
      const looseStart = !noBefore(a) && !a.before && a.status === 'open' && net.before[a.i].every(k => activities[links[k].from].type === 'summary' || links[k].type === 'FF' || links[k].type === 'SF');
      const looseFinish = !noAfter(a) && !a.after && net.after[a.i].every(k => activities[links[k].to].type === 'summary' || links[k].type === 'SS' || links[k].type === 'SF');
      if (looseStart || looseFinish) add('dangling', a.i, looseStart && looseFinish ? 'Nothing drives its start and nothing depends on its finish' : looseStart ? 'Nothing drives its start' : 'Nothing depends on its finish');
    }
    checked('logic', open.length);
    checked('dangling', open.filter(a => !isMilestone(a)).length);
    for (const circle of circles) {
      const names = circle.slice(0, 6).map(i => activities[i].id || activities[i].name).join(', ') + (circle.length > 6 ? ', …' : '');
      for (const i of circle) add('loops', i, `In a circle of ${count(circle.length, 'activity', 'activities')}: ${names}`);
    }
    checked('loops', real.length);
    const pairs = new Map();
    links.forEach((link, k) => { const key = `${link.from}>${link.to}:${link.type}`; if (pairs.has(key)) pairs.get(key).push(k); else pairs.set(key, [k]); });
    for (const list of pairs.values()) if (list.length > 1) add('duplicates', links[list[0]].to, `${list.length} ${links[list[0]].type} links from ${label(activities[links[list[0]].from])}`, { link: list[1] });
    checked('duplicates', links.length);
    const spare = circles.length || !cpm.sequence ? null : redundantLinks(schedule, net, cpm.sequence);
    if (spare) { for (const k of spare) add('redundant', links[k].to, `The link from ${label(activities[links[k].from])} is already covered by a longer chain`, { link: k }); checked('redundant', links.length); }
    else missing('redundant', circles.length ? 'Needs a network without circular links.' : cpm.ok ? 'This network is too dense to test in a browser.' : cpm.reason);
    const into = links.map((link, k) => ({ ...link, k })).filter(l => activities[l.to].status !== 'done' && activities[l.to].type !== 'summary' && activities[l.from].type !== 'summary');
    const readable = into.filter(l => l.lag !== null);
    for (const l of readable) {
      const from = `${l.type} link from ${label(activities[l.from])}`;
      if (l.lag < 0) add('leads', l.to, `${from} with a lag of ${days(l.lag)}`, { link: l.k });
      if (l.lag > 0) add('lags', l.to, `${from} with a lag of ${days(l.lag)}`, { link: l.k });
      if (l.lag > options.longLag + SLACK) add('longLags', l.to, `${from} with a lag of ${days(l.lag)}, over the limit of ${formatNumber(options.longLag)}`, { link: l.k });
    }
    for (const l of into) if (l.type !== 'FS') add('types', l.to, `${l.type} link from ${label(activities[l.from])}`, { link: l.k });
    ['leads', 'lags', 'longLags'].forEach(key => checked(key, readable.length));
    checked('types', into.length);
  }

  /* A column that exists but is blank on some rows limits what was checked. */
  const partial = (list, field) => { const known = list.filter(a => a[field] !== null).length; return { known, gap: list.length - known }; };

  /* float */
  const float = partial(open, 'totalFloat');
  if (!float.known && open.length) ['negative', 'high', 'near'].forEach(key => missing(key));
  else {
    for (const a of open) {
      if (a.totalFloat === null) continue;
      if (a.totalFloat < -0.01) add('negative', a.i, `Float is ${days(a.totalFloat)}`);
      else if (a.totalFloat > options.highFloat + SLACK) add('high', a.i, `Float is ${days(a.totalFloat)}, over the limit of ${formatNumber(options.highFloat)}`);
      else if (a.totalFloat > 0.01 && a.totalFloat <= options.nearCritical + SLACK) add('near', a.i, `Float is ${days(a.totalFloat)}`);
    }
    ['negative', 'high', 'near'].forEach(key => checked(key, float.known, { gap: float.gap }));
  }

  /* duration */
  /* A milestone cannot be long, so counting it would only dilute the share. */
  const lasting = open.filter(a => !isMilestone(a));
  const length = partial(lasting, 'duration');
  if (!length.known && lasting.length) missing('long');
  else {
    for (const a of lasting) if (a.duration > options.longTask + SLACK) add('long', a.i, `Lasts ${days(a.duration)}, over the limit of ${formatNumber(options.longTask)}`);
    checked('long', length.known, { gap: length.gap });
  }
  const timed = pool.filter(a => a.duration !== null);
  if (!timed.length) missing('zero');
  else {
    for (const a of timed) {
      if (a.duration < 0) add('zero', a.i, `Duration is ${days(a.duration)}`);
      else if (isMilestone(a) ? a.duration > 0 : a.duration === 0) add('zero', a.i, isMilestone(a) ? `Milestone with a duration of ${days(a.duration)}` : 'No duration, and not marked as a milestone');
    }
    checked('zero', timed.length, has.type ? {} : { limited: 'This file does not mark milestones, so rows with no duration were read as milestones.' });
  }

  /* dates */
  if (dataDate === null || !has.actuals) missing('future', dataDate === null ? 'Needs a data date. Set one in the settings.' : undefined);
  else {
    for (const a of real) {
      const wrong = [];
      if (a.actualStart !== null && a.actualStart > dataDate) wrong.push(`Actual start ${formatDay(a.actualStart)}`);
      if (a.actualFinish !== null && a.actualFinish > dataDate) wrong.push(`Actual finish ${formatDay(a.actualFinish)}`);
      if (wrong.length) add('future', a.i, `${wrong.join(' and ')}, after the data date ${formatDay(dataDate)}`);
    }
    checked('future', real.length);
  }
  const dated = open.filter(a => a.start !== null || a.finish !== null);
  if (dataDate === null || (!dated.length && open.length)) missing('past', dataDate === null ? 'Needs a data date. Set one in the settings.' : undefined);
  else {
    for (const a of dated) {
      const wrong = [];
      if (a.actualStart === null && a.start !== null && a.start < dataDate) wrong.push(`start ${formatDay(a.start)}`);
      if (a.actualFinish === null && a.finish !== null && a.finish < dataDate) wrong.push(`finish ${formatDay(a.finish)}`);
      if (wrong.length) add('past', a.i, `Unfinished, with a planned ${wrong.join(' and ')} before the data date ${formatDay(dataDate)}`);
    }
    checked('past', dated.length, { gap: open.length - dated.length });
  }
  if (!has.actuals && !has.percent) missing('progress');
  else {
    for (const a of pool) {
      const wrong = [];
      if (a.actualStart !== null && a.actualFinish !== null && a.actualFinish < a.actualStart) wrong.push(`Actual finish ${formatDay(a.actualFinish)} is before actual start ${formatDay(a.actualStart)}`);
      if (a.actualFinish !== null && a.remaining > 0) wrong.push(`Finished, with ${days(a.remaining)} remaining`);
      if (has.actuals && has.actualFinish !== false && a.percent === 100 && a.actualFinish === null) wrong.push('100% complete without an actual finish');
      if (a.actualFinish !== null && a.percent !== null && a.percent < 100) wrong.push(`Finished, but ${formatNumber(a.percent)}% complete`);
      if (has.actuals && has.actualStart !== false && a.percent > 0 && a.actualStart === null && !isMilestone(a)) wrong.push(`${formatNumber(a.percent)}% complete without an actual start`);
      if (wrong.length) add('progress', a.i, wrong.join('. '));
    }
    checked('progress', pool.length);
  }
  if (!has.links || !has.actuals || has.actualStart === false) missing('sequence');
  else {
    const seen = new Set();
    for (const link of links) {
      const a = activities[link.to];
      const p = activities[link.from];
      if (a.actualStart === null || seen.has(a.i) || a.type === 'loe' || a.type === 'summary' || p.type === 'summary' || p.type === 'loe' || link.lag === null || link.lag < 0) continue;
      const early = link.type === 'FS' ? p.status !== 'done' || (p.actualFinish !== null && p.actualFinish > a.actualStart)
        : link.type === 'SS' ? p.status === 'open' || (p.actualStart !== null && p.actualStart > a.actualStart) : false;
      if (early) { seen.add(a.i); add('sequence', a.i, `Started ${formatDay(a.actualStart)}, before ${label(p)} had ${link.type === 'FS' ? 'finished' : 'started'}`); }
    }
    checked('sequence', pool.filter(a => a.actualStart !== null).length);
  }

  /* constraints and path */
  /* An activity whose constraint type nobody recognised was not checked,
     unless another of its constraints already makes it a finding. */
  const isFixed = c => HARD.has(c.type) || (options.includeNoLater && (c.type === 'snlt' || c.type === 'fnlt'));
  const known = c => Object.hasOwn(CONSTRAINTS, c.type);
  const unread = a => a.unreadConstraint === true || !a.constraints.every(known);
  const blind = open.filter(a => unread(a) && !a.constraints.some(isFixed)).length;
  const read = open.some(a => a.unreadConstraint === false || a.constraints.some(known));
  if (!has.constraints || (blind && (!read || blind === open.length))) missing('hard');
  else {
    for (const a of open) {
      const fixed = a.constraints.filter(isFixed);
      if (fixed.length) add('hard', a.i, fixed.map(c => CONSTRAINTS[c.type] + (c.date === null ? '' : ` ${formatDay(c.date)}`)).join('. '));
    }
    checked('hard', open.length - blind, { gap: blind });
  }
  const test = cpm.ok ? pathTest(work, cpm) : cpm;
  if (!test.ok) missing('path', test.reason);
  else {
    if (!test.passed) add('path', test.activity, `Adding ${test.added} working days here moved the finish by ${days(test.moved)}`);
    checked('path', 1, { value: `${formatNumber(test.moved)} of ${formatNumber(test.expected)} days` });
  }

  /* resources */
  const loaded = open.filter(a => !isMilestone(a) && a.duration !== 0);
  if (!has.resources || !activities.some(a => a.resources > 0)) missing('resources');
  else {
    for (const a of loaded) if (a.resources === 0) add('resources', a.i, 'No resource assigned');
    checked('resources', loaded.length);
  }

  /* baseline */
  const scored = pool.filter(a => !isMilestone(a));
  if (!has.baseline || dataDate === null) { missing('missed'); missing('bei'); }
  else {
    const due = scored.filter(a => a.baseFinish !== null && a.baseFinish <= dataDate);
    /* Finished work without an actual date falls back to its finish date. With
       neither, nobody can say whether it was late, so it is left out. */
    let unknown = 0;
    for (const a of due) {
      const ended = a.actualFinish ?? (a.status === 'done' ? a.finish : null);
      if (a.status === 'done' && ended === null) unknown += 1;
      else if (ended === null) add('missed', a.i, `Due ${formatDay(a.baseFinish)}, not finished`);
      else if (ended > a.baseFinish) add('missed', a.i, `Due ${formatDay(a.baseFinish)}, finished ${formatDay(ended)}`);
    }
    if (due.length > unknown) checked('missed', due.length - unknown, { gap: unknown });
    else if (unknown) missing('missed', 'Needs actual finish dates.');
    else missing('missed', 'Nothing was due by the data date.');
    const blank = scored.filter(a => a.baseFinish === null).length;
    const finished = scored.filter(a => a.status === 'done').length;
    if (blank === scored.length) missing('bei');
    else if (due.length + blank) {
      const bei = finished / (due.length + blank);
      if (bei < 0.95) add('bei', null, `${finished} finished, against ${due.length + blank} due or without a baseline date`);
      checked('bei', 1, { value: bei.toFixed(2) });
    } else missing('bei', 'Nothing was due by the data date.');
  }
  /* Select the latest finish before checking float. A missing value on that
     date cannot be supplied by an earlier activity. */
  const ends = open.filter(a => a.finish !== null);
  const last = ends.reduce((best, a) => !best || a.finish > best.finish ||
    (a.finish === best.finish && (a.totalFloat ?? Infinity) < (best.totalFloat ?? Infinity)) ? a : best, null);
  const calendar = last && (schedule.calendars.get(last.calendar) || schedule.calendars.values().next().value);
  if (!last || last.totalFloat === null || dataDate === null || (!cpm.ok && !calendar)) {
    missing('cpli', dataDate === null ? 'Needs a data date. Set one in the settings.' : undefined);
  } else {
    const time = cpm.ok ? cpm.clockOf(last) : clock(calendar);
    const path = time.between(dataDate, last.finish + 1);
    if (path <= 0) missing('cpli', 'The finish is not after the data date.');
    else {
      const cpli = (path + last.totalFloat) / path;
      if (cpli < 0.95) add('cpli', last.i, `${formatNumber(path)} working days left with float of ${days(last.totalFloat)}`);
      checked('cpli', 1, { value: cpli.toFixed(2) });
    }
  }

  const tally = new Map();
  for (const f of findings) tally.set(f.check, (tally.get(f.check) || 0) + 1);
  const checks = RULES.map(rule => {
    const result = results.get(rule.key);
    const limit = options.limits[rule.key] === undefined || rule.limit === null ? rule.limit : options.limits[rule.key];
    const weight = rule.limit === null ? 0 : options.weights[rule.key] ?? rule.weight;
    /* With nothing to look at, a pass would claim more than was tested. */
    if (!result.unavailable && !result.base) result.unavailable = rule.key === 'sequence' ? 'Nothing has started yet.' : !activities.length ? 'There are no activities to calculate.' : !links.length && rule.group === 'Logic' && rule.key !== 'logic' && rule.key !== 'dangling' ? 'This file has no links.' : LINKS_IN.has(rule.key) ? 'No links lead into unfinished work.' : 'No unfinished work is left to check.';
    if (result.unavailable) return { ...rule, limit, weight, status: 'unavailable', reason: result.unavailable, found: null, base: null, share: null };
    const found = tally.get(rule.key) || 0;
    const share = found * 100 / result.base;
    const status = limit === null ? 'info' : !found ? 'pass' : share <= limit ? 'warning' : 'fail';
    return { ...rule, limit, weight, status, found, base: result.base, share, value: result.value || '', gap: result.gap || 0, limited: result.limited || '' };
  });
  const rank = new Map(RULES.map((r, k) => [r.key, k]));
  findings.sort((a, b) => rank.get(a.check) - rank.get(b.check) || (a.i ?? -1) - (b.i ?? -1));
  findings.forEach((f, k) => { f.k = k; f.severity = RULES[rank.get(f.check)].severity; });

  return { checks, findings, notes, dataDate, options, cpm, facts: facts(schedule, dataDate, cpm, options), score: score(checks) };
}

/* A check inside its limit keeps all its points. Past the limit it loses half
   at once and the rest as the share climbs to 20 points over the limit. */
const SPAN = 20;
function score(checks) {
  const lines = checks.filter(c => c.weight > 0).map(c => {
    if (c.status === 'unavailable') return { key: c.key, name: c.name, weight: c.weight, kept: null };
    const kept = c.status !== 'fail' ? 1 : c.of === 'schedule' ? 0 : 0.5 * (1 - Math.min(1, (c.share - c.limit) / SPAN));
    return { key: c.key, name: c.name, weight: c.weight, kept: kept * c.weight };
  });
  const total = lines.reduce((sum, l) => sum + l.weight, 0);
  const ran = lines.filter(l => l.kept !== null);
  const covered = ran.reduce((sum, l) => sum + l.weight, 0);
  const coverage = total ? covered / total * 100 : 0;
  /* Under half the weight, a number would say more than the file does. */
  const value = coverage >= 50 ? Math.round(ran.reduce((sum, l) => sum + l.kept, 0) / covered * 100) : null;
  return { value, coverage, confidence: coverage >= 85 ? 'High' : coverage >= 65 ? 'Medium' : 'Low', lines, covered, total };
}

/* The day the calculation ends on. An end of 12.0 is the close of day 11. A
   milestone that a date or its type puts at the start of a day is on that day. */
function lastDay({ activities }, cpm) {
  const a = activities[cpm.last];
  const day = Math.ceil(cpm.end - 1e-9) - 1;
  if (cpm.work[cpm.last] > 0 || Math.floor(cpm.end) !== cpm.end) return day;
  const held = a.status === 'open' && a.constraints.some(c => c.date === cpm.end && ['snet', 'so', 'ms'].includes(c.type));
  return a.type === 'start' || held ? cpm.end : day;
}

function facts(schedule, dataDate, cpm, options) {
  const real = schedule.activities.filter(a => a.type !== 'summary');
  const latest = key => real.reduce((best, a) => a[key] !== null && (best === null || a[key] > best) ? a[key] : best, null);
  const open = real.filter(a => a.status !== 'done');
  const known = open.filter(a => a.totalFloat !== null);
  const finish = latest('finish');
  const baseline = latest('baseFinish');
  return {
    total: real.length, done: real.length - open.length, active: open.filter(a => a.status === 'active').length, open: open.length,
    milestones: real.filter(isMilestone).length, links: schedule.links.length, summaries: schedule.activities.length - real.length,
    critical: known.length ? known.filter(a => a.totalFloat <= 0.01).length : null,
    finish, baseline, variance: finish !== null && baseline !== null ? finish - baseline : null,
    dataDate, mustFinish: schedule.project.mustFinish, calculated: cpm.ok ? lastDay(schedule, cpm) : null, nearCritical: options.nearCritical
  };
}

/* The findings that matter most, in sentences built only from the counts. */
function summary(report) {
  const weight = { critical: 3, major: 2, minor: 1 };
  const failed = report.checks.filter(c => c.status === 'fail').sort((a, b) => weight[b.severity] - weight[a.severity] || b.weight - a.weight);
  const missing = report.checks.filter(c => c.status === 'unavailable').length;
  return { failed, top: failed.slice(0, 4), missing };
}

/* Which checks earn points. The DCMA set keeps the points of that assessment
   and still runs the others, which then count for nothing. */
const PROFILES = {
  all: {},
  dcma: Object.fromEntries(RULES.filter(r => r.limit !== null && !r.source.startsWith('DCMA')).map(r => [r.key, 0]))
};

module.exports = { RULES, DEFAULTS, PROFILES, SPAN, inspect, score, summary, endPoint };
