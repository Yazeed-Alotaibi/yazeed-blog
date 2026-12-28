/* What changed between two versions of a schedule. Every line comes from two
   values that are both in the files. A value that one file leaves out is
   unknown, so it never counts as a change, and an activity is never matched by
   its name alone: a wrong match would invent a delay. */
'use strict';

const { CONSTRAINTS, HARD, formatDay, days, count, isMilestone, label: fullLabel } = require('./model.js');

/* severity is the highest a change of this kind can reach. */
const KINDS = [
  { key: 'added', label: 'Added', severity: 'major' },
  { key: 'deleted', label: 'Deleted', severity: 'critical' },
  { key: 'renamed', label: 'Name or ID changed', severity: 'minor' },
  { key: 'duration', label: 'Duration', severity: 'major' },
  { key: 'remaining', label: 'Remaining duration', severity: 'major' },
  { key: 'start', label: 'Start', severity: 'major' },
  { key: 'finish', label: 'Finish', severity: 'critical' },
  { key: 'milestone', label: 'Milestone date', severity: 'critical' },
  { key: 'linkAdded', label: 'Link added', severity: 'minor' },
  { key: 'linkRemoved', label: 'Link removed', severity: 'major' },
  { key: 'linkChanged', label: 'Link type or lag', severity: 'major' },
  { key: 'constraint', label: 'Constraint', severity: 'major' },
  { key: 'calendar', label: 'Calendar', severity: 'major' },
  { key: 'wbs', label: 'WBS', severity: 'minor' },
  { key: 'float', label: 'Total float fell', severity: 'critical' },
  { key: 'critical', label: 'Critical work', severity: 'major' }
];
const RANK = new Map(KINDS.map((kind, k) => [kind.key, k]));
const WEIGHT = { critical: 0, major: 1, minor: 2 };

const CRITICAL = 0.01;       /* the same limit the checks use */
const BIG_SLIP = 5;          /* calendar days, on critical work or a milestone */
const LONG_SLIP = 20;        /* calendar days, on work that is not critical */
const BIG_FLOAT_LOSS = 10;   /* working days */
const CANDIDATES = 20;       /* the most a person is asked to choose from */
const SHEET_ROWS = 1048576;  /* Excel's own limit */

const label = a => fullLabel(a) || 'Activity with no ID or name';
const plainName = name => String(name).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const place = a => a.wbs.map(plainName).join('\n');
const isCritical = a => a.status !== 'done' && a.totalFloat !== null && a.totalFloat <= CRITICAL;
const isNegative = a => a.status !== 'done' && a.totalFloat !== null && a.totalFloat < -CRITICAL;
/* The file shows one decimal, so a smaller difference is only rounding. */
const differs = (x, y) => x !== null && y !== null && Math.abs(x - y) >= 0.05 && Math.round(x * 10) !== Math.round(y * 10);
const tenth = n => Math.round(n * 10) / 10 + 0;

/* ── matching ────────────────────────────────────────────────────── */

const bucket = (list, keyOf) => {
  const map = new Map();
  for (const a of list) {
    const key = keyOf(a);
    if (!key) continue;
    if (map.has(key)) map.get(key).push(a.i); else map.set(key, [a.i]);
  }
  return map;
};

/* Same work, found by activity ID, then by the number the software gives each
   activity. options.matches holds the user's own decisions, which always win. */
function match(base, current, options = {}) {
  const B = base.activities.filter(a => a.type !== 'summary');
  const C = current.activities.filter(a => a.type !== 'summary');
  const toBase = new Map();
  const toCurrent = new Map();
  const isNew = new Set();
  const notes = [];
  const join = (b, c, by) => { toBase.set(c, { b, by }); toCurrent.set(b, c); };

  for (const [c, b] of options.matches || []) {
    const mine = current.activities[c];
    if (!mine || mine.type === 'summary') continue;
    if (b === null) { isNew.add(c); continue; }
    const theirs = base.activities[b];
    if (theirs && theirs.type !== 'summary' && !toCurrent.has(b)) join(b, c, 'you');
  }
  const free = c => !toBase.has(c) && !isNew.has(c);

  /* An ID used twice stays doubtful even after the user settles one of them. */
  const project = base.format === 'mspdi' || current.format === 'mspdi';
  const sameFormat = base.format === current.format;
  const p6 = format => format === 'xer' || format === 'p6xml';
  const trim = a => String(a.id || '').trim();
  const baseIds = bucket(B, trim);
  const currentIds = bucket(C, trim);
  const byId = () => {
    let renamed = 0;
    let total = 0;
    for (const [id, list] of currentIds) {
      const other = baseIds.get(id);
      if (!other || list.length > 1 || other.length > 1 || !free(list[0]) || toCurrent.has(other[0])) continue;
      const same = plainName(base.activities[other[0]].name) === plainName(current.activities[list[0]].name);
      /* In Microsoft Project the ID is only the row number. Against another
         kind of file it needs the same name before it means anything. */
      if (project && !same) continue;
      total += 1;
      if (!same) renamed += 1;
      join(other[0], list[0], 'id');
    }
    if (total >= 10 && renamed > total / 2) notes.push(`${renamed} of ${count(total, 'activity', 'activities')} matched by ID ${renamed === 1 ? 'has' : 'have'} a different name. Check that the ID column holds activity IDs and not row numbers.`);
  };
  const byUid = () => {
    const uid = a => String(a.uid || '').trim();
    /* Copying a project in P6 gives every activity a new number. If the pairs
       already found by ID disagree on it, the numbers prove nothing here. */
    let agree = 0;
    let disagree = 0;
    for (const [c, { b, by }] of toBase) {
      const x = uid(base.activities[b]);
      const y = uid(current.activities[c]);
      if (by !== 'you' && x && y) { if (x === y) agree += 1; else disagree += 1; }
    }
    if (disagree > agree) return;
    const old = bucket(B, uid);
    for (const [key, list] of bucket(C, uid)) {
      const other = old.get(key);
      if (other && list.length === 1 && other.length === 1 && free(list[0]) && !toCurrent.has(other[0])) join(other[0], list[0], 'uid');
    }
  };
  if (sameFormat && project) byUid();
  else {
    byId();
    if (p6(base.format) && p6(current.format)) byUid();
  }

  /* What is left may still be the same work. Say so, and let a person decide. */
  const left = B.filter(a => !toCurrent.has(a.i));
  const names = bucket(left, a => plainName(a.name));
  const homes = bucket(left, a => plainName(a.name) && `${plainName(a.name)}\n${place(a)}`);
  const ambiguous = [];
  for (const a of C) {
    if (!free(a.i)) continue;
    const found = new Set();
    const take = list => { for (const b of list || []) { if (found.size >= CANDIDATES) return; if (!toCurrent.has(b)) found.add(b); } };
    const id = project ? '' : trim(a);
    const repeated = id && ((currentIds.get(id) || []).length > 1 || (baseIds.get(id) || []).length > 1);
    if (repeated) take(baseIds.get(id));
    const byRepeat = found.size;
    const name = plainName(a.name);
    take(homes.get(`${name}\n${place(a)}`));
    take(names.get(name));
    if (!found.size) continue;
    ambiguous.push({
      c: a.i, candidates: [...found],
      why: byRepeat ? `The ID ${id} is used more than once, so it does not identify one activity.`
        : found.size > 1 ? `${found.size === CANDIDATES ? 'At least ' : ''}${found.size} earlier activities have this name.`
          : 'An earlier activity has the same name, but nothing else identifies it.'
    });
  }

  const pairs = C.filter(a => toBase.has(a.i)).map(a => ({ b: toBase.get(a.i).b, c: a.i, by: toBase.get(a.i).by }));
  return {
    pairs, ambiguous, notes,
    added: C.filter(a => !toBase.has(a.i)).map(a => a.i),
    deleted: left.map(a => a.i)
  };
}

/* ── comparing ───────────────────────────────────────────────────── */

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekText = calendar => `${DAY_NAMES.filter((_, d) => calendar.week[d]).join(', ')}, ${count(tenth(calendar.hours), 'hour')} a day`;

/* P6 and Project both often put the whole project under one top heading that
   carries the revision's name. That heading alone is not a WBS change. */
function commonRoot(schedule) {
  let root = null;
  for (const a of schedule.activities) {
    if (a.type === 'summary') continue;
    if (a.wbs.length < 2 || (root !== null && a.wbs[0] !== root)) return null;
    root = a.wbs[0];
  }
  return root;
}

const constraintText = list => list.map(c => (CONSTRAINTS[c.type] || c.type) + (c.date === null ? '' : ` ${formatDay(c.date)}`)).join('. ') || 'None';
/* As soon as possible is what software writes when there is no constraint. */
const realConstraints = a => a.constraints.filter(c => c.type !== 'asap').slice()
  .sort((x, y) => (x.type < y.type ? -1 : x.type > y.type ? 1 : (x.date ?? 0) - (y.date ?? 0)));
const sameConstraints = (x, y) => x.length === y.length
  && x.every((c, k) => c.type === y[k].type && (c.date === null || y[k].date === null || c.date === y[k].date));

/* The date a milestone stands for. Both sides must use the same field. */
function milestoneDates(b, c) {
  const first = c.type === 'start' ? 'start' : 'finish';
  const second = first === 'start' ? 'finish' : 'start';
  const key = (b[first] === null || c[first] === null) && b[second] !== null && c[second] !== null ? second : first;
  return [b[key], c[key]];
}

const ACTIONS = {
  added: 'Confirm that this work belongs in the scope and is linked to the work around it.',
  deleted: 'Ask why the activity was removed, and check that the work around it is still linked.',
  renamed: 'Confirm that the activity still describes the same work.',
  duration: 'Ask for the basis of the new duration, such as quantities and crew output.',
  remaining: 'Compare the remaining duration with progress on site.',
  start: 'Check what now sets the start date.',
  finish: 'Check what now sets the finish date, and whether later work can absorb it.',
  milestone: 'Compare the new date with the contract date, and trace the path that leads to it.',
  linkAdded: 'Confirm that the new link matches how the work will be done.',
  linkRemoved: 'Ask why the link was removed, and check that both activities still have the links they need.',
  linkChanged: 'Ask for the reason for the new link type or lag.',
  constraint: 'Ask for the source of the constraint, such as a contract clause or an access date.',
  calendar: 'Confirm the working days and hours with the team doing the work.',
  wbs: 'Confirm that reports by area still count this activity in the right place.',
  float: 'Check which later activity now limits this one.',
  critical: 'Review the critical path before accepting this version.',
  actual: 'Ask why a date that was already reported as actual has changed.'
};

/* Severity rules. "Critical work" is unfinished work whose float is 0 or less
   in either version. A slip is in calendar days.
     milestone   critical when over 5 days later, major when later, else minor
     finish      critical on negative float or over 5 days later on critical
                 work; major when later on critical work or over 20 days later
                 anywhere; else minor
     start       major when later on critical work, else minor
     start, finish, milestone   at least major when a reported actual changed
     duration, calendar, linkRemoved, linkChanged   major on critical work
     remaining   major on critical work when it grew, or was cut before a start
     constraint  major when a fixed date is new or moved
     added       major for a milestone or critical work
     deleted     critical for an unfinished milestone or critical work, else major
     float       critical below zero; major at zero or after losing 10 days
     critical    major when work became critical, minor when it stopped
     linkAdded, renamed, wbs   minor */
function compare(base, current, options = {}) {
  const matched = match(base, current, options);
  const { pairs, added, deleted } = matched;
  const changes = [];
  const milestones = [];
  const memo = new Map();
  const shown = new Map();
  /* Formatting is the slow part of a large file, and values repeat a lot. */
  const amount = n => { const key = tenth(n); if (!memo.has(key)) memo.set(key, days(key)); return memo.get(key); };
  const date = day => { if (!shown.has(day)) shown.set(day, formatDay(day)); return shown.get(day); };
  const push = (kind, b, c, from, to, variance, unit, severity, action) => {
    const a = c ? c : b;
    changes.push({ k: 0, kind, b: b ? b.i : null, c: c ? c.i : null, id: a.id, name: a.name, wbs: a.wbs.join(' / '), from, to, variance, unit, severity, action: action || ACTIONS[kind] });
  };
  const hot = (b, c) => c.status !== 'done' && (isCritical(c) || isCritical(b));

  const oldRoot = commonRoot(base);
  const newRoot = commonRoot(current);
  const skipRoot = oldRoot !== null && newRoot !== null && oldRoot !== newRoot;
  const wbsText = a => (skipRoot ? a.wbs.slice(1) : a.wbs).join(' / ');
  const rowId = base.format === 'mspdi' || current.format === 'mspdi';
  let idChanged = 0;
  let cut = 0;
  let gained = 0;

  for (const pair of pairs) {
    const b = base.activities[pair.b];
    const c = current.activities[pair.c];
    const critical = hot(b, c);
    const newId = !rowId && b.id !== c.id;
    if (newId) idChanged += 1;
    if (newId || plainName(b.name) !== plainName(c.name)) push('renamed', b, c, newId ? label(b) : b.name || 'No name', newId ? label(c) : c.name || 'No name', null, '', 'minor');

    if (differs(b.duration, c.duration)) push('duration', b, c, amount(b.duration), amount(c.duration), tenth(c.duration - b.duration), 'working days', critical ? 'major' : 'minor');
    if (differs(b.remaining, c.remaining)) {
      const grew = c.remaining > b.remaining;
      push('remaining', b, c, amount(b.remaining), amount(c.remaining), tenth(c.remaining - b.remaining), 'working days', critical && (grew || c.status === 'open') ? 'major' : 'minor');
    }

    const wrote = (key, day) => b[key] !== null && b[key] !== day;
    if (isMilestone(c)) {
      const [from, to] = milestoneDates(b, c);
      const variance = from === null || to === null ? null : to - from;
      milestones.push({ b: b.i, c: c.i, id: c.id, name: c.name, from, to, variance });
      if (variance) {
        const rewritten = b.actualFinish !== null || b.actualStart !== null;
        push('milestone', b, c, date(from), date(to), variance, 'days', variance > BIG_SLIP ? 'critical' : variance > 0 || rewritten ? 'major' : 'minor', rewritten ? ACTIONS.actual : '');
      }
    } else {
      if (b.start !== null && c.start !== null && b.start !== c.start) {
        const rewritten = wrote('actualStart', c.start);
        push('start', b, c, date(b.start), date(c.start), c.start - b.start, 'days', rewritten || (critical && c.start > b.start) ? 'major' : 'minor', rewritten ? ACTIONS.actual : '');
      }
      if (b.finish !== null && c.finish !== null && b.finish !== c.finish) {
        const slip = c.finish - b.finish;
        const rewritten = wrote('actualFinish', c.finish);
        const severity = slip > 0 && (isNegative(c) || (critical && slip > BIG_SLIP)) ? 'critical'
          : rewritten || (slip > 0 && critical) || slip > LONG_SLIP ? 'major' : 'minor';
        push('finish', b, c, date(b.finish), date(c.finish), slip, 'days', severity, rewritten ? ACTIONS.actual : '');
      }
    }

    if (base.has.constraints && current.has.constraints) {
      const x = realConstraints(b);
      const y = realConstraints(c);
      if (!sameConstraints(x, y)) {
        const fixed = y.some(n => HARD.has(n.type) && !x.some(o => o.type === n.type && (o.date === n.date || o.date === null || n.date === null)));
        push('constraint', b, c, constraintText(x), constraintText(y), null, '', fixed ? 'major' : 'minor');
      }
    }
    const x = base.calendars.get(b.calendar);
    const y = current.calendars.get(c.calendar);
    /* A spreadsheet has no calendar; the reader gives it a stand-in called 'table'. */
    if (x && y && x.id !== 'table' && y.id !== 'table' && (x.name || y.name)) {
      if (plainName(x.name) !== plainName(y.name)) push('calendar', b, c, x.name || 'No name', y.name || 'No name', null, '', critical ? 'major' : 'minor');
      else if (Math.abs(x.hours - y.hours) >= 0.05 || x.week.some((on, d) => on !== y.week[d])) push('calendar', b, c, `${x.name}: ${weekText(x)}`, `${y.name}: ${weekText(y)}`, null, '', critical ? 'major' : 'minor');
    }
    if (base.has.wbs && current.has.wbs && wbsText(b) !== wbsText(c)) push('wbs', b, c, b.wbs.join(' / ') || 'No WBS', c.wbs.join(' / ') || 'No WBS', null, '', 'minor');

    /* Finishing an activity also ends its float, so only open work counts. */
    if (b.status !== 'done' && c.status !== 'done' && b.totalFloat !== null && c.totalFloat !== null) {
      if (differs(b.totalFloat, c.totalFloat)) {
        const change = tenth(c.totalFloat - b.totalFloat);
        if (change > 0) gained += 1;
        else push('float', b, c, amount(b.totalFloat), amount(c.totalFloat), change, 'working days', isNegative(c) ? 'critical' : isCritical(c) || change <= -BIG_FLOAT_LOSS ? 'major' : 'minor');
      }
      if (isCritical(b) !== isCritical(c)) push('critical', b, c, isCritical(b) ? 'Critical' : 'Not critical', isCritical(c) ? 'Critical' : 'Not critical', null, '', isCritical(c) ? 'major' : 'minor');
    }
    /* Before a start, the whole duration is what remains. */
    if (c.status !== 'done' && b.status === c.status) {
      const left = a => a.remaining ?? (a.status === 'open' ? a.duration : null);
      const still = c.status === 'open' || (b.percent !== null && c.percent !== null && c.percent <= b.percent);
      if (still && differs(left(b), left(c)) && left(c) < left(b)) cut += 1;
    }
  }

  for (const i of added) {
    const c = current.activities[i];
    push('added', null, c, '', label(c), null, '', isMilestone(c) || isCritical(c) ? 'major' : 'minor');
  }
  for (const i of deleted) {
    const b = base.activities[i];
    push('deleted', b, null, label(b), '', null, '', b.status !== 'done' && (isMilestone(b) || isCritical(b)) ? 'critical' : 'major');
  }

  const loose = compareLinks(base, current, pairs, push, hot, amount);

  changes.sort((x, y) => WEIGHT[x.severity] - WEIGHT[y.severity] || RANK.get(x.kind) - RANK.get(y.kind) || (x.c ?? x.b) - (y.c ?? y.b));
  const counts = Object.fromEntries(KINDS.map(kind => [kind.key, 0]));
  changes.forEach((change, k) => { change.k = k; counts[change.kind] += 1; });

  const from = measure(base);
  const to = measure(current);
  const recovery = [];
  const fact = (n, text) => { if (n) recovery.push({ text: `${text} This is worth checking.`, count: n }); };
  fact(cut, `Remaining duration was cut on ${count(cut, 'activity', 'activities')} with no progress reported.`);
  fact(loose, `${count(loose, 'link')} to or from critical work ${loose === 1 ? 'was' : 'were'} removed.`);
  fact(gained, `Total float rose on ${count(gained, 'unfinished activity', 'unfinished activities')}.`);
  return {
    ...matched, changes, milestones,
    summary: {
      counts, matched: pairs.length, added: added.length, deleted: deleted.length, ambiguous: matched.ambiguous.length, idChanged, total: changes.length,
      finishFrom: from.finish, finishTo: to.finish, finishVariance: from.finish === null || to.finish === null ? null : to.finish - from.finish,
      criticalFrom: from.critical, criticalTo: to.critical, negativeFrom: from.negative, negativeTo: to.negative, recovery
    }
  };
}

/* Counts are null when no unfinished activity carries float. */
function measure(schedule) {
  let finish = null;
  let known = 0;
  let critical = 0;
  let negative = 0;
  for (const a of schedule.activities) {
    if (a.type === 'summary') continue;
    if (a.finish !== null && (finish === null || a.finish > finish)) finish = a.finish;
    if (a.status === 'done' || a.totalFloat === null) continue;
    known += 1;
    if (isCritical(a)) critical += 1;
    if (isNegative(a)) negative += 1;
  }
  return { finish, critical: known ? critical : null, negative: known ? negative : null };
}

/* Links are compared where at least one end is in both files. A link between
   two new activities is part of the new work, not a change to old work. Links
   on summary rows are left out, because summary rows are not matched.
   Returns how many links were removed from critical work that is still open. */
function compareLinks(base, current, pairs, push, hot, amount) {
  if (!base.has.links || !current.has.links) return 0;
  const toCurrent = new Map(pairs.map(p => [p.b, p.c]));
  const toBase = new Map(pairs.map(p => [p.c, p.b]));
  const size = current.activities.length;
  const groups = new Map();
  const single = [];
  const sort = (schedule, own, side) => {
    for (const link of schedule.links) {
      if (schedule.activities[link.from].type === 'summary' || schedule.activities[link.to].type === 'summary') continue;
      const from = own ? toCurrent.get(link.from) : toBase.has(link.from) ? link.from : undefined;
      const to = own ? toCurrent.get(link.to) : toBase.has(link.to) ? link.to : undefined;
      if (from === undefined && to === undefined) continue;
      if (from === undefined || to === undefined) { single.push({ link, side, into: to !== undefined }); continue; }
      const key = from * size + to;
      if (!groups.has(key)) groups.set(key, { old: [], now: [] });
      groups.get(key)[side].push(link);
    }
  };
  sort(base, true, 'old');
  sort(current, false, 'now');

  const text = (schedule, link, into) => {
    const lag = link.lag === null ? 'lag not readable' : tenth(link.lag) === 0 ? 'no lag' : `lag ${amount(link.lag)}`;
    return `${into ? 'From' : 'To'} ${label(schedule.activities[into ? link.from : link.to])}: ${link.type}, ${lag}`;
  };
  let loose = 0;
  const emit = ({ link, side, into }) => {
    const old = side === 'old';
    const end = into ? link.to : link.from;
    const b = base.activities[old ? end : toBase.get(end)];
    const c = current.activities[old ? toCurrent.get(end) : end];
    if (!old) { push('linkAdded', b, c, '', text(current, link, into), null, '', 'minor'); return; }
    /* Either end may be the critical one. */
    const wasCritical = [link.from, link.to].some(i => {
      const now = toCurrent.get(i);
      return now !== undefined && isCritical(base.activities[i]) && current.activities[now].status !== 'done';
    });
    if (wasCritical) loose += 1;
    push('linkRemoved', b, c, text(base, link, into), '', null, '', wasCritical || hot(b, c) ? 'major' : 'minor');
  };

  /* Pair equal links first, then the same type, then whatever is left, so two
     links between the same activities are not crossed over. */
  const pairOff = (old, now, keyOf, done) => {
    const waiting = new Map();
    for (const link of now) { const key = keyOf(link); if (waiting.has(key)) waiting.get(key).push(link); else waiting.set(key, [link]); }
    const heads = new Map();
    const rest = old.filter(link => {
      const key = keyOf(link);
      const list = waiting.get(key);
      const at = heads.get(key) || 0;
      if (!list || at >= list.length) return true;
      heads.set(key, at + 1);
      done(link, list[at]);
      return false;
    });
    return [rest, [...waiting].flatMap(([key, list]) => list.slice(heads.get(key) || 0))];
  };
  const changed = (x, y) => {
    /* An unreadable lag is unknown, so only a new type counts as a change. */
    if (x.type === y.type && !differs(x.lag, y.lag)) return;
    const b = base.activities[x.to];
    const c = current.activities[y.to];
    const sameType = x.type === y.type;
    const critical = hot(b, c) || hot(base.activities[x.from], current.activities[y.from]);
    push('linkChanged', b, c, text(base, x, true), text(current, y, true), sameType ? tenth(y.lag - x.lag) : null, sameType ? 'working days' : '', critical ? 'major' : 'minor');
  };
  for (const { old, now } of groups.values()) {
    let [a, b] = pairOff(old, now, l => `${l.type}|${l.lag === null ? '?' : tenth(l.lag)}`, () => {});
    [a, b] = pairOff(a, b, l => l.type, changed);
    [a, b] = pairOff(a, b, () => 'any', changed);
    a.forEach(link => emit({ link, side: 'old', into: true }));
    b.forEach(link => emit({ link, side: 'now', into: true }));
  }
  single.forEach(emit);
  return loose;
}

/* ── using the result ────────────────────────────────────────────── */

/* The current schedule, measured against an earlier file. An activity with no
   match gets no baseline date, even if its own file had one: two baselines in
   one column cannot be compared. */
function applyBaseline(current, base, result) {
  const from = new Map(result.pairs.map(p => [p.c, base.activities[p.b]]));
  const activities = current.activities.map(a => {
    const b = from.get(a.i);
    return { ...a, baseStart: b ? b.start : null, baseFinish: b ? b.finish : null };
  });
  return { ...current, activities, has: { ...current.has, baseline: activities.some(a => a.baseFinish !== null) } };
}

const HEADINGS = ['Activity ID', 'Activity name', 'WBS', 'Change', 'Baseline or previous value', 'Current value', 'Variance', 'Unit', 'Severity', 'Review action'];

/* meta: { title, base, current }, all optional. S is PM_XLSX.styles. */
function changeSheet(result, meta = {}, S = {}) {
  const { summary, changes } = result;
  const info = meta || {};
  const style = S || {};
  const kindLabel = new Map(KINDS.map(kind => [kind.key, kind.label]));
  const styled = (v, key) => style[key] === undefined ? v : { v, s: style[key] };
  const rows = [[styled(info.title || 'Schedule changes', 'title')]];
  if (info.base || info.current) rows.push([styled(`${info.base || 'Earlier version'} compared with ${info.current || 'current version'}`, 'subtitle')]);
  rows.push([styled(`${count(summary.matched, 'activity', 'activities')} matched, ${summary.added.toLocaleString('en')} added, ${summary.deleted.toLocaleString('en')} deleted.`, 'subtitle')]);
  if (summary.ambiguous) rows.push([styled(`${count(summary.ambiguous, 'activity', 'activities')} could not be matched with certainty and ${summary.ambiguous === 1 ? 'is' : 'are'} listed as added.`, 'subtitle')]);
  const room = SHEET_ROWS - rows.length - 3;
  if (changes.length > room) rows.push([styled(`Excel holds ${SHEET_ROWS.toLocaleString('en')} rows, so ${(changes.length - room).toLocaleString('en')} minor changes at the end are left out.`, 'subtitle')]);
  rows.push([]);
  rows.push(HEADINGS.map(text => styled(text, text === 'Variance' ? 'headNum' : 'head')));
  const values = Math.min(changes.length, room);
  for (let k = 0; k < values; k += 1) {
    const c = changes[k];
    rows.push([c.id, c.name, c.wbs, kindLabel.get(c.kind), c.from, c.to, c.variance === null ? null : styled(c.variance, 'num'), c.unit, c.severity[0].toUpperCase() + c.severity.slice(1), c.action]);
  }
  return { name: 'Changes', rows, cols: [16, 40, 34, 20, 34, 34, 11, 14, 11, 60] };
}

/* One row per activity across the baseline, the previous update and the current
   one. Any of the three may be missing (null). */
function threeWay(baseline, previous, current, options = {}) {
  const none = { activities: [], format: '' };
  const [B, P, C] = [baseline || none, previous || none, current || none];
  const map = result => new Map(result.pairs.map(p => [p.c, p.b]));
  const currentToBase = map(match(B, C, { matches: options.baseline }));
  const currentToPrevious = map(match(P, C, { matches: options.previous }));
  const previousToBase = map(match(B, P));
  const usedB = new Set(currentToBase.values());
  const usedP = new Set(currentToPrevious.values());
  const side = a => a ? { start: a.start, finish: a.finish, duration: a.duration, totalFloat: a.totalFloat } : null;
  const minus = (x, y) => !x || !y || x.finish === null || y.finish === null ? null : x.finish - y.finish;
  const rows = [];
  const row = (b, p, c) => {
    const a = c || p || b;
    rows.push({ id: a.id, name: a.name, wbs: a.wbs.join(' / '), baseline: side(b), previous: side(p), current: side(c), finishVariance: minus(c, b), finishMovement: minus(c, p) });
  };
  /* The previous update can bridge an ID that changed since the baseline. */
  const bridge = p => { const b = previousToBase.get(p); if (b === undefined || usedB.has(b)) return undefined; usedB.add(b); return b; };
  const saidNew = new Set([...(options.baseline || [])].filter(([, b]) => b === null).map(([c]) => c));
  for (const c of C.activities) {
    if (c.type === 'summary') continue;
    const p = currentToPrevious.get(c.i);
    const b = currentToBase.get(c.i) ?? (p === undefined || saidNew.has(c.i) ? undefined : bridge(p));
    row(B.activities[b], P.activities[p], c);
  }
  for (const p of P.activities) if (p.type !== 'summary' && !usedP.has(p.i)) row(B.activities[bridge(p.i)], p, null);
  for (const b of B.activities) if (b.type !== 'summary' && !usedB.has(b.i)) row(b, null, null);
  return rows;
}

module.exports = { KINDS, match, compare, applyBaseline, changeSheet, threeWay, plainName, commonRoot, isCritical, isNegative };
