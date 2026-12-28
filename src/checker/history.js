/* A schedule through all its revisions. Every figure is read from a file the
   user gave; nothing is filled in between two revisions. An activity that is
   missing, or a check that could not run, is never reported as fixed. */
'use strict';

const { formatDay, formatNumber, count, isMilestone, label } = require('./model.js');
const { compare, plainName, commonRoot, isCritical, isNegative } = require('./compare.js');

const SLIP = 5;          /* calendar days before a milestone slip is an event */
const HEALTH = 5;        /* points */
const PATH_SHARE = 25;   /* percent of the critical work that is new */
const GROUP = 10;        /* more than this many of one kind become one event */

/* The value a check reads. Blank on unfinished work means "not checked", so a
   finding that disappears with it is not resolved. */
const READS = { negative: ['totalFloat'], high: ['totalFloat'], near: ['totalFloat'], long: ['duration'], zero: ['duration'], missed: ['baseFinish', 'actualFinish', 'finish'], past: ['start', 'finish'] };
const EVEN_WHEN_DONE = new Set(['zero', 'missed']);
const LAG_CHECKS = new Set(['lags', 'leads', 'longLags']);

function history(revisions) {
  const list = revisions.map((revision, source) => ({ ...revision, source, dataDate: revision.report.dataDate ?? revision.schedule.project.dataDate }));
  if (list.every(r => r.dataDate !== null)) list.sort((a, b) => a.dataDate - b.dataDate || a.source - b.source);

  const steps = list.map((r, k) => k ? compare(list[k - 1].schedule, r.schedule) : null);
  const owner = follow(list, steps);
  /* The newest owner of an ID wins, because that is the one on screen. */
  const places = new Map();
  owner.forEach((own, r) => {
    const seen = new Set();
    own.forEach((entity, i) => {
      const id = entity && list[r].schedule.activities[i].id;
      if (!id || seen.has(id)) return;
      seen.add(id);
      places.set(id, entity.at);
    });
  });

  const frames = list.map(frame);
  const result = { frames, places, issues: issues(list, owner), events: events(list, steps, frames), heat: heat(list, owner), recovery: recovery(list, steps) };
  /* A function cannot leave a web worker, and an ordinary property would make
     the whole message fail. Hidden, it is dropped, and the page calls trackOf. */
  return Object.defineProperty(result, 'track', { value: id => trackOf(result, revisions, id) });
}

/* One activity in every revision, in the order of the frames. `revisions` is
   the same list that history() was given. */
function trackOf({ frames, places }, revisions, id) {
  const at = places.get(id);
  return frames.map(({ source }, r) => {
    const { schedule, report } = revisions[source];
    const a = at && at[r] >= 0 ? schedule.activities[at[r]] : null;
    return {
      r, present: !!a, start: a ? a.start : null, finish: a ? a.finish : null, totalFloat: a ? a.totalFloat : null,
      status: a ? a.status : null, remaining: a ? a.remaining : null,
      checks: a ? [...new Set(report.findings.filter(f => f.i === a.i).map(f => f.check))] : []
    };
  });
}

/* ── one activity through time ───────────────────────────────────── */

/* What an activity is followed by, or '' when the file gives nothing to follow.
   Microsoft Project's ID is a row number, so its unique number is used. */
const keyOf = (schedule, a) => (schedule.format === 'mspdi' ? a.uid && `uid:${a.uid}` : a.id && `id:${a.id}`) || '';

/* entity.at[r] is its position in revision r, or -1. entity.gone[r] says why it
   is absent: 'removed', or 'lost' when it may be there under a doubtful match. */
function follow(list, steps) {
  const n = list.length;
  const owner = [];
  const create = () => ({ at: Array(n).fill(-1), gone: Array(n).fill(null), key: '', why: null });
  const absent = new Set();

  list.forEach(({ schedule }, r) => {
    const own = Array(schedule.activities.length).fill(null);
    const step = steps[r];
    if (step) {
      const before = list[r - 1].schedule;
      for (const { b, c } of step.pairs) own[c] = owner[r - 1][b];
      /* Work that left and came back keeps its history when its ID is unique. */
      const waiting = new Map();
      for (const entity of absent) waiting.set(entity.key, waiting.has(entity.key) ? null : entity);
      const used = new Map();
      for (const a of schedule.activities) if (a.type !== 'summary') { const key = keyOf(schedule, a); used.set(key, (used.get(key) || 0) + 1); }
      const doubtful = new Set(step.ambiguous.map(x => x.c));
      for (const c of step.added) {
        const key = keyOf(schedule, schedule.activities[c]);
        const back = key && !doubtful.has(c) && used.get(key) === 1 ? waiting.get(key) : null;
        if (back) { own[c] = back; absent.delete(back); }
      }
      const names = new Set();
      const ids = new Set();
      for (const { c } of step.ambiguous) {
        const a = schedule.activities[c];
        names.add(plainName(a.name));
        if (schedule.format !== 'mspdi' && a.id) ids.add(a.id);
      }
      for (const b of step.deleted) {
        const a = before.activities[b];
        const entity = owner[r - 1][b];
        entity.key = keyOf(before, a);
        entity.why = names.has(plainName(a.name)) || (before.format !== 'mspdi' && ids.has(a.id)) ? 'lost' : 'removed';
        absent.add(entity);
      }
    }
    schedule.activities.forEach((a, i) => {
      if (a.type === 'summary') return;
      if (!own[i]) own[i] = create();
      own[i].at[r] = i;
    });
    for (const entity of absent) entity.gone[r] = entity.why;
    owner.push(own);
  });
  return owner;
}

/* ── issues ──────────────────────────────────────────────────────── */

function issues(list, owner) {
  const status = list.map(r => new Map(r.report.checks.map(c => [c.key, c])));
  const unread = list.map(({ schedule }) => new Set(schedule.links.filter(l => l.lag === null).map(l => l.to)));
  const open = new Map();
  list.forEach(({ report }, r) => {
    for (const f of report.findings) {
      /* A check on the whole schedule points at a different activity each time.
         It is one issue, and it stays open while the check still fails. */
      const whole = status[r].get(f.check)?.of === 'schedule';
      const entity = f.i === null ? null : owner[r][f.i];
      if (!entity && !whole) continue;
      const slot = whole ? null : entity;
      if (!open.has(slot)) open.set(slot, new Map());
      const mine = open.get(slot);
      if (!mine.has(f.check)) mine.set(f.check, { check: f.check, entity: slot, revisions: new Set(), last: null });
      const issue = mine.get(f.check);
      issue.revisions.add(r);
      issue.last = f.i === null ? null : list[r].schedule.activities[f.i];
    }
  });

  const stateAt = (issue, r) => {
    if (issue.revisions.has(r)) return 'open';
    const { check, entity } = issue;
    if (entity && entity.at[r] < 0) return entity.gone[r] === 'removed' ? 'removed' : 'unknown';
    const ran = status[r].get(check);
    if (!ran || ran.status === 'unavailable') return 'unknown';
    if (!entity) return 'resolved';
    const a = list[r].schedule.activities[entity.at[r]];
    const reads = READS[check];
    const blank = check === 'missed'
      ? a.baseFinish === null || (a.status === 'done' && a.actualFinish === null && a.finish === null)
      : reads && reads.every(key => a[key] === null);
    if (blank && (a.status !== 'done' || EVEN_WHEN_DONE.has(check))) return 'unknown';
    if (LAG_CHECKS.has(check) && a.status !== 'done' && unread[r].has(a.i)) return 'unknown';
    return 'resolved';
  };

  const result = [];
  for (const mine of open.values()) {
    for (const issue of mine.values()) {
      const at = [...issue.revisions].sort((x, y) => x - y);
      const first = at[0];
      const last = at[at.length - 1];
      /* It came back if a revision in between was known to be without it. */
      let returned = false;
      for (let r = first + 1; r < last; r += 1) if (!issue.revisions.has(r) && stateAt(issue, r) !== 'unknown') returned = true;
      let resolvedIn = null;
      for (let r = last + 1; r < list.length && resolvedIn === null; r += 1) if (stateAt(issue, r) === 'resolved') resolvedIn = r;
      result.push({ check: issue.check, id: issue.last ? issue.last.id : null, name: issue.last ? issue.last.name : null, first, last, resolvedIn, returned, state: resolvedIn !== null ? 'resolved' : stateAt(issue, list.length - 1) });
    }
  }
  return result.sort((a, b) => a.first - b.first);
}

/* ── one revision ────────────────────────────────────────────────── */

function frame({ name, schedule, report, dataDate, source }) {
  const real = schedule.activities.filter(a => a.type !== 'summary');
  const open = real.filter(a => a.status !== 'done');
  const floats = open.filter(a => a.totalFloat !== null);
  const critical = floats.filter(isCritical);
  const worst = floats.reduce((low, a) => low === null || a.totalFloat < low ? a.totalFloat : low, null);
  /* Level of effort has no work of its own. If any other activity is missing
     its remaining duration, the total would be too low, so there is none. */
  const work = open.filter(a => a.type !== 'loe' && !isMilestone(a)).map(a => a.remaining ?? (a.status === 'open' ? a.duration : null));
  const logic = report.checks.find(c => c.key === 'logic');
  const finish = real.reduce((late, a) => a.finish !== null && (late === null || a.finish > late) ? a.finish : late, null);
  return {
    name, source, dataDate, finish,
    health: report.score.value, coverage: report.score.coverage, findings: report.findings.length, failed: report.checks.filter(c => c.status === 'fail').length,
    negative: floats.length ? floats.filter(isNegative).length : null, worstFloat: worst,
    critical: new Set(critical.filter(a => a.id).map(a => a.id)), criticalCount: floats.length ? critical.length : null,
    done: real.length - open.length, total: real.length, percentDone: real.length ? (real.length - open.length) / real.length * 100 : null,
    remaining: work.includes(null) ? null : work.reduce((sum, n) => sum + n, 0),
    logic: logic && logic.status !== 'unavailable' ? logic.found : null,
    milestones: real.filter(isMilestone).map(a => ({ key: keyOf(schedule, a), id: a.id, name: a.name, finish: a.finish ?? a.start }))
  };
}

/* ── events ──────────────────────────────────────────────────────── */

function events(list, steps, frames) {
  const out = [];
  const calendarDays = n => count(Math.abs(n), 'calendar day');
  steps.forEach((step, r) => {
    if (!step) return;
    const now = list[r].schedule;
    const old = list[r - 1].schedule;
    const push = (kind, id, text, severity) => out.push({ r, kind, id, text, severity });
    const each = (kind, items, one, many) => {
      if (items.length > GROUP) push(kind, null, many(items), items.some(x => x.severity === 'critical') ? 'critical' : 'major');
      else for (const item of items) push(kind, item.id || null, one(item), item.severity);
    };

    const { finishVariance: moved, finishFrom, finishTo } = step.summary;
    if (moved) push('finish', null, `The latest finish moved ${calendarDays(moved)} ${moved > 0 ? 'later' : 'earlier'}, from ${formatDay(finishFrom)} to ${formatDay(finishTo)}.`, moved > SLIP ? 'critical' : moved > 0 ? 'major' : 'minor');

    each('milestone', step.changes.filter(c => c.kind === 'milestone' && c.variance > SLIP),
      c => `${label(c)} moved ${calendarDays(c.variance)} later, from ${c.from} to ${c.to}.`,
      all => `${count(all.length, 'milestone')} moved more than ${SLIP} calendar days later. The largest move is ${calendarDays(all.reduce((most, c) => Math.max(most, c.variance), 0))}.`);
    each('critical', step.changes.filter(c => c.kind === 'critical' && c.severity === 'major'),
      c => `${label(c)} became critical.`,
      all => `${count(all.length, 'activity', 'activities')} became critical.`);

    const below = [];
    let known = 0;
    let fresh = 0;
    const cameFrom = new Map(step.pairs.map(p => [p.c, p.b]));
    for (const a of now.activities) {
      if (a.type === 'summary') continue;
      const b = cameFrom.has(a.i) ? old.activities[cameFrom.get(a.i)] : null;
      if (b && isNegative(a) && !isNegative(b) && b.totalFloat !== null) below.push({ id: a.id, name: a.name, float: a.totalFloat, severity: 'critical' });
      /* Unknown float before says nothing about whether the work is new here. */
      if (!isCritical(a) || (b && b.totalFloat === null)) continue;
      known += 1;
      if (!b || !isCritical(b)) fresh += 1;
    }
    each('negative', below,
      a => `Float on ${label(a)} went below zero, to ${count(Math.round(a.float * 10) / 10 || 0, 'working day')}.`,
      all => `Float went below zero on ${count(all.length, 'activity', 'activities')}.`);

    const { added, deleted, ambiguous } = step.summary;
    const doubt = ambiguous ? ` ${count(ambiguous, 'added activity', 'added activities')} may match earlier work. Check ${ambiguous === 1 ? 'it' : 'them'} in the comparison.` : '';
    if (added) push('added', null, `${count(added, 'activity', 'activities')} added.${doubt}`, 'minor');
    if (deleted) push('deleted', null, `${count(deleted, 'activity', 'activities')} deleted.`, step.changes.some(c => c.kind === 'deleted' && c.severity === 'critical') ? 'critical' : 'major');

    const before = frames[r - 1].health;
    const after = frames[r].health;
    if (before !== null && after !== null && Math.abs(after - before) >= HEALTH) push('health', null, `The health score ${after > before ? 'rose' : 'fell'} from ${before} to ${after}.`, after > before ? 'minor' : 'major');
    const share = known && frames[r - 1].criticalCount !== null ? fresh / known * 100 : 0;
    if (share >= PATH_SHARE) push('path', null, `${formatNumber(share)}% of the critical activities (${fresh} of ${known}) were not critical in the previous revision.`, 'major');
  });
  return out;
}

/* ── areas ───────────────────────────────────────────────────────── */

/* Slip is measured on activities that are in the first revision too. Work that
   was added later has no earlier date to compare. */
function heat(list, owner) {
  if (!list.some(({ schedule }) => schedule.activities.some(a => a.type !== 'summary' && a.wbs.length))) return [];
  const rows = new Map();
  /* One heading above everything would put the whole project in one row. The
     same level is used throughout, or the rows would not line up. */
  const level = list.every(({ schedule }) => commonRoot(schedule) !== null) ? 1 : 0;
  list.forEach(({ schedule }, r) => {
    schedule.activities.forEach((a, i) => {
      if (a.type === 'summary') return;
      const wbs = a.wbs[level] || 'No WBS';
      if (!rows.has(wbs)) rows.set(wbs, Array(list.length).fill(null));
      const row = rows.get(wbs);
      const cell = row[r] || (row[r] = { slips: 0, sum: 0, floats: 0, negative: 0, activities: 0 });
      cell.activities += 1;
      if (a.status !== 'done' && a.totalFloat !== null) { cell.floats += 1; if (isNegative(a)) cell.negative += 1; }
      const start = owner[r][i].at[0];
      const first = start >= 0 ? list[0].schedule.activities[start].finish : null;
      if (first !== null && a.finish !== null) { cell.slips += 1; cell.sum += a.finish - first; }
    });
  });
  return [...rows].map(([wbs, cells]) => ({
    wbs,
    values: cells.map(c => c && { slip: c.slips ? c.sum / c.slips : null, negative: c.floats ? c.negative : null, activities: c.activities })
  }));
}

/* ── the latest step ─────────────────────────────────────────────── */

function recovery(list, steps) {
  if (list.length < 2) return null;
  const r = list.length - 1;
  const { summary } = steps[r];
  return { r, from: list[r - 1].name, to: list[r].name, finishVariance: summary.finishVariance, facts: summary.recovery };
}

/* One date through the revisions, as steps that add up to the whole move. Where
   a revision has no date there is no step, and the next one is measured from
   the last date known. `since` is the revision that date came from. */
function waterfall(values) {
  let since = null;
  return values.map((to, r) => {
    if (to === null) return { r, from: null, to, move: null, since: null };
    const step = since === null ? { r, from: null, to, move: null, since } : { r, from: values[since], to, move: to - values[since], since };
    since = r;
    return step;
  });
}

module.exports = { history, trackOf, waterfall };
