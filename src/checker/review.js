/* Turns findings into the comments of a schedule review, keeps them through
   later revisions and lays out the reports. No DOM, no network, no clock: the
   day is always passed in as `today`.

   Nothing here chooses a review code, a responsible party, a due date or a
   cause of delay. Those stay blank until a person fills them. A comment starts
   as a draft, and only accepted comments reach anything the contractor sees.

   comment = {
     ref, key, check, category, severity, activityId, activityName, wbs,
     activities  positions in the schedule of the latest revision it was found in
     revision, first      where it was last found, and first raised
     text { en, ar }      each { observation, evidence, impact, action }
     edited, edits        edits lists the changed fields, such as 'en.action'
     stale                its evidence changed after the observation was edited
     gone                 not found in this revision
     unchecked            its check could not run on this revision
     owner, due, response, notes, reason, status, decision, log [ { day, event } ]
   }
   `notes` and `reason` are for the reviewer and never leave in a report. */
'use strict';

const { LIMITS, fail, isoDay, parseIsoDay, formatNumber } = require('./model.js');
const { RULES } = require('./checks.js');
const T = require('./review-text.js');

/* A starting point only. Every organisation defines its own codes and what
   they mean, so the page lets the reader edit them. No code is ever chosen
   automatically. */
const CODES = [
  { code: 'A', meaning: { en: 'Approved', ar: 'معتمد' } },
  { code: 'B', meaning: { en: 'Approved with comments', ar: 'معتمد مع ملاحظات' } },
  { code: 'C', meaning: { en: 'Revise and resubmit', ar: 'يُعدَّل ويُعاد تقديمه' } },
  { code: 'D', meaning: { en: 'Rejected', ar: 'مرفوض' } },
  { code: 'E', meaning: { en: 'For information', ar: 'للعلم' } }
];
const STATUSES = ['open', 'answered', 'closed', 'reopened'];
const DECISIONS = ['draft', 'accepted', 'rejected'];
const KINDS = ['executive', 'technical', 'register', 'actions', 'checklist', 'letter'];
const SEVERITY = ['critical', 'major', 'minor'];

const MOST = 20000;      /* comments in one review */
const MANY = 150;        /* findings before the default is one comment per check */
const SHORT = 1000;      /* characters in a name, an ID or a key */
const LONG = 8000;       /* characters in a paragraph */
const HISTORY = 5000;    /* log entries on one comment */
const LAST_REF = 1e6;
const FORMAT = 'yazeed.schedule-review';
const VERSION = 1;

const RULE = new Map(RULES.map(r => [r.key, r]));
const sideOf = lang => lang === 'ar' ? 'ar' : 'en';
const string = value => value === null || value === undefined ? '' : String(value);
const clip = (text, most) => text.length > most ? `${text.slice(0, most - 1).toWellFormed()}…` : text;
const byRef = c => /^SCH-([A-Z]{3})-(\d+)$/.exec(c.ref);
const refOf = (category, n) => `SCH-${T.CATEGORIES[category].code}-${String(n).padStart(3, '0')}`;
const quoted = text => `“${clip(text, 200)}”`;

function dayOf(today) {
  if (today === null || today === undefined) return null;
  if (!Number.isInteger(today)) fail('The review date is not a whole day.');
  return today;
}
/* Typing into one field all day should not fill the history with one line per
   letter, so an entry that repeats the last one is dropped. */
function logged(log, day, events) {
  const out = log.slice();
  for (const event of events) {
    const last = out[out.length - 1];
    if (!last || last.day !== day || last.event !== event) out.push({ day, event });
  }
  return out;
}

/* ── making the comments ─────────────────────────────────────────── */

const GROUPED = '|*';
const FLOAT_CHECKS = new Set(['negative', 'high', 'near']);
const MISSING_FLOAT = Symbol('missing float');
/* Microsoft Project renumbers IDs when rows move. Use the same UID as
   compare.match for both ends of a link, keeping the ID for display. */
const identity = (schedule, a) => schedule.format === 'mspdi'
  ? (string(a.uid).trim() ? `uid:${string(a.uid).trim()}` : `name:${a.name}`)
  : a.id || a.name;
/* Reviews saved before that keyed Microsoft Project comments by row ID. This
   holds the key each new comment would have had then, and is never saved. */
const ROW_KEY = new WeakMap();
const LEVELS = new Set(['path', 'cpli', 'bei']);
const isGroup = c => c.key === c.check + GROUPED && !c.activityId;
/* 'activity', 'check', or null when nothing in the list tells. */
function groupingOf(comments) {
  const telling = comments.filter(c => !LEVELS.has(c.check));
  if (!telling.length) return null;
  return telling.some(isGroup) ? 'check' : 'activity';
}

function generate(schedule, report, meta = {}, options = {}) {
  const wanted = new Set(report.checks.filter(c => c.status === 'fail' || c.status === 'warning').map(c => c.key));
  const findings = report.findings.filter(f => wanted.has(f.check));
  if (findings.some(f => f.i !== null && !schedule.activities[f.i])) fail('These findings belong to another schedule. Run the checks again.');
  const group = options.group || (findings.length <= MANY ? 'activity' : 'check');
  if (group === 'activity' && findings.length > MOST) fail(`There are ${findings.length.toLocaleString('en')} findings, and a review holds ${MOST.toLocaleString('en')} comments. Make one comment for each check instead.`);
  const today = dayOf(meta.today);
  const revision = clip(string(meta.revision), SHORT);
  const next = new Map();
  const keys = new Map();
  const events = [`Raised in ${revision ? `revision ${revision}` : 'this review'}`];

  /* Two links of one type between the same pair, or two activities with one
     ID, would share a key. The second becomes key#2. */
  const unique = key => {
    const base = clip(key, SHORT - 10);
    const seen = (keys.get(base) || 0) + 1;
    keys.set(base, seen);
    return seen > 1 ? `${base}#${seen}` : base;
  };
  const make = (check, key, activity, activities, sentence, proof) => {
    const rule = RULE.get(check);
    const number = (next.get(rule.group) || 0) + 1;
    next.set(rule.group, number);
    const text = lang => {
      const words = T.RULE_TEXT.get(check)[lang];
      return { observation: clip(sentence(lang), LONG), evidence: clip(proof(lang), LONG), impact: words.impact, action: words.action };
    };
    return {
      ref: refOf(rule.group, number), key: unique(key), check, category: rule.group, severity: rule.severity,
      activityId: activity ? clip(string(activity.id), SHORT) : '', activityName: activity ? clip(string(activity.name), SHORT) : '',
      wbs: activity ? clip(activity.wbs.join(' / '), SHORT) : '', activities, revision, first: revision,
      text: { en: text('en'), ar: text('ar') }, edited: false, edits: [], stale: false, gone: false, unchecked: false,
      owner: '', due: '', response: '', notes: '', reason: '', status: 'open', decision: 'draft', log: logged([], today, events)
    };
  };

  /* The report counts gaps but does not name the activities. Keep their
     identities on the fresh list for carry, even when it has no findings.
     This transient index is never part of a saved comment. */
  const withGaps = comments => {
    if (!report.checks.some(c => FLOAT_CHECKS.has(c.key) && c.gap)) return comments;
    const missing = new Set();
    for (const a of schedule.activities) {
      if (a.totalFloat === null && a.status !== 'done' && a.type !== 'summary' && a.type !== 'loe') {
        missing.add(identity(schedule, a)).add(a.id || a.name);
      }
    }
    Object.defineProperty(comments, MISSING_FLOAT, { value: missing });
    return comments;
  };

  if (group === 'check') {
    const sets = new Map();
    for (const f of findings) if (sets.has(f.check)) sets.get(f.check).push(f); else sets.set(f.check, [f]);
    return withGaps([...sets].map(([check, list]) => make(check, check + GROUPED, null, [...new Set(list.map(f => f.i).filter(i => i !== null))],
      lang => T.groupObservation(check, list, schedule, lang), lang => T.groupEvidence(list, schedule, report, lang))));
  }
  const comments = findings.map(f => {
    const activity = f.i === null ? null : schedule.activities[f.i];
    const link = schedule.links[f.link];
    const from = link && schedule.activities[link.from];
    const keyBy = name => [f.check, activity ? name(activity) : '', ...(from ? [name(from), link.type] : [])].join('|');
    return make(f.check, keyBy(a => identity(schedule, a)), activity, activity ? [activity.i] : [],
      lang => T.observation(f, schedule, report, lang), lang => T.evidence(f, schedule, report, lang));
  });
  if (schedule.format === 'mspdi') {
    keys.clear();
    findings.forEach((f, k) => {
      const link = schedule.links[f.link];
      const from = link && schedule.activities[link.from];
      const row = a => a.id || a.name;
      ROW_KEY.set(comments[k], unique([f.check, f.i === null ? '' : row(schedule.activities[f.i]), ...(from ? [row(from), link.type] : [])].join('|')));
    });
  }
  return withGaps(comments);
}

/* ── changing one comment ────────────────────────────────────────── */

const FIELD = { owner: ['Responsible party', SHORT], response: ['Contractor response', LONG], notes: ['Internal notes', LONG], reason: ['Reason', LONG] };
const WORDING = ['observation', 'impact', 'action'];
const LANGUAGE = { en: 'English', ar: 'Arabic' };
const PATCH = new Set(['text', 'due', 'status', 'decision', ...Object.keys(FIELD)]);
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const realDate = text => { const day = parseIsoDay(text); return day !== null && isoDay(day) === text; };
const checkText = (value, name, most) => {
  if (typeof value !== 'string') fail(`${name} must be text.`);
  if (value.length > most) fail(`${name} is longer than ${most.toLocaleString('en')} characters.`);
  return value;
};

function update(comment, patch, today) {
  const day = dayOf(today);
  if (!plain(patch)) fail('There is nothing to change.');
  for (const key of Object.keys(patch)) if (!PATCH.has(key)) fail(`“${clip(key, 40)}” cannot be changed on a comment.`);
  const has = key => Object.hasOwn(patch, key) && patch[key] !== undefined;
  const next = { ...comment, text: { en: { ...comment.text.en }, ar: { ...comment.text.ar } }, edits: comment.edits.slice(), activities: comment.activities.slice() };
  const events = [];

  if (has('text')) {
    if (!plain(patch.text)) fail('The wording of a comment must be given by language.');
    for (const lang of Object.keys(patch.text)) {
      if (!Object.hasOwn(LANGUAGE, lang) || !plain(patch.text[lang])) fail('The wording of a comment can be in English or Arabic.');
      for (const [field, value] of Object.entries(patch.text[lang])) {
        /* The evidence is what the file says. Changing it by hand would break
           the trail from a comment back to its finding. */
        if (field === 'evidence') { if (value !== comment.text[lang].evidence) fail('The evidence comes from the schedule and cannot be edited. Use the observation or the notes.'); continue; }
        if (!WORDING.includes(field)) fail(`“${clip(field, 40)}” cannot be changed on a comment.`);
        const name = `The ${field}`;
        checkText(value, name, LONG);
        if (!value.trim()) fail(`${name} cannot be empty.`);
        if (value === comment.text[lang][field]) continue;
        next.text[lang][field] = value;
        const mark = `${lang}.${field}`;
        if (!next.edits.includes(mark)) next.edits.push(mark);
        if (field === 'observation') next.stale = false;
        events.push(`${field[0].toUpperCase()}${field.slice(1)} edited (${LANGUAGE[lang]})`);
      }
    }
    next.edited = next.edits.length > 0;
  }
  for (const [key, [name, most]] of Object.entries(FIELD)) {
    if (!has(key)) continue;
    next[key] = checkText(patch[key], name, most);
    if (next[key] !== comment[key] && key !== 'reason') events.push(key === 'owner' ? next.owner ? `Responsible party set to ${quoted(next.owner)}` : 'Responsible party cleared' : `${name} changed`);
  }
  if (has('due')) {
    if (typeof patch.due !== 'string' || (patch.due && !realDate(patch.due))) fail('Give the due date as year-month-day, such as 2026-05-31.');
    next.due = patch.due;
    if (next.due !== comment.due) events.push(next.due ? `Due date set to ${next.due}` : 'Due date cleared');
  }
  if (has('decision')) { if (!DECISIONS.includes(patch.decision)) fail('A comment can be a draft, accepted or rejected.'); next.decision = patch.decision; }
  if (has('status')) { if (!STATUSES.includes(patch.status)) fail('A comment can be open, answered, closed or reopened.'); next.status = patch.status; }

  /* Leaving a rejection drops its reason, so the next one has to be given. */
  if (comment.decision === 'rejected' && next.decision !== 'rejected' && next.reason === comment.reason) next.reason = '';
  if (next.decision === 'rejected' && !next.reason.trim()) fail('Give a reason before you reject this comment.');
  if (next.status === 'closed' && next.decision !== 'accepted') {
    fail(comment.status === 'closed' && !has('status') ? 'Reopen this comment before you change its decision.' : 'Only an accepted comment can be closed.');
  }
  if (next.decision !== comment.decision) events.push(next.decision === 'rejected' ? `Rejected: ${quoted(next.reason)}` : next.decision === 'accepted' ? 'Accepted' : 'Returned to draft');
  else if (next.reason !== comment.reason) events.push('Reason changed');
  if (next.status !== comment.status) events.push(`Status changed to ${next.status}`);
  next.log = logged(comment.log, day, events);
  return next;
}

/* All of them or none, so a failure half way never leaves a mixed list. */
function bulk(comments, refs, patch, today) {
  const wanted = new Set(refs);
  const known = new Set(comments.map(c => c.ref));
  for (const ref of wanted) if (!known.has(ref)) fail(`There is no comment ${clip(string(ref), 40)}.`);
  return comments.map(c => {
    if (!wanted.has(c.ref)) return c;
    try { return update(c, patch, today); } catch (error) { error.message = `${c.ref}: ${error.message}`; throw error; }
  });
}

/* ── the next revision ───────────────────────────────────────────── */

/* Pairs comments saved under Microsoft Project row IDs with the new ones. Rows
   move, so the name must agree too. Failing that, a name that only one comment
   on each side has under this check is enough, except for a link. */
function byRowKey(previous, next) {
  const pairs = new Map();
  const taken = new Set(previous.map(c => c.key));
  const free = next.filter(c => ROW_KEY.has(c) && !taken.has(c.key));
  const held = new Set(next.map(c => c.key));
  const old = previous.filter(c => !held.has(c.key) && !isGroup(c) && !/\|(uid|name):/.test(c.key));
  const pair = (c, found) => { pairs.set(c, found); free.splice(free.indexOf(found), 1); };
  for (const c of old) {
    const found = free.find(n => ROW_KEY.get(n) === c.key && n.activityName === c.activityName);
    if (found) pair(c, found);
  }
  const alike = (list, c) => list.filter(o => o.check === c.check && o.activityName === c.activityName);
  for (const c of old) {
    if (pairs.has(c) || !c.activityName || c.key.split('|').length > 2) continue;
    const found = alike(free, c);
    if (found.length === 1 && alike(old.filter(o => !pairs.has(o)), c).length === 1) pair(c, found[0]);
  }
  return pairs;
}

/* options.report  the new revision's report. With it, a comment whose check
                   could not run is marked "unchecked", not "not found".
   options.same    the same file opened again: nothing is reopened. */
function carry(previous, next, today, options = {}) {
  const day = dayOf(today);
  const old = groupingOf(previous);
  const now = groupingOf(next);
  if (old && now && old !== now) fail(`The last review has one comment for each ${old}. Make this one the same way before you carry the comments over.`);
  const couldNot = new Set(options.report ? options.report.checks.filter(c => c.status === 'unavailable').map(c => c.key) : []);
  const used = new Map();
  for (const c of previous) used.set(c.category, Math.max(used.get(c.category) || 0, Number(byRef(c)[2])));
  const fresh = new Map(next.map(c => [c.key, c]));
  const held = new Set(previous.map(c => c.key));
  const moved = byRowKey(previous, next);
  const matched = new Set(moved.values());

  const kept = previous.map(c => {
    const found = fresh.get(c.key) || moved.get(c);
    if (!found) {
      /* A grouped comment does not name its activities, so any blank float
         leaves it unproven. */
      const missing = FLOAT_CHECKS.has(c.check) ? next[MISSING_FLOAT] : null;
      const unchecked = couldNot.has(c.check) || Boolean(missing && (isGroup(c) ? missing.size : missing.has(c.key.slice(c.check.length + 1))));
      const message = unchecked ? T.PHRASES.unchecked.en : c.status === 'closed' ? 'Not found in this revision.' : T.PHRASES.gone.en;
      const already = unchecked ? c.unchecked : c.gone;
      /* Its positions belong to an older file and would point at other work. */
      return { ...c, gone: !unchecked, unchecked, activities: [], log: already ? c.log : logged(c.log, day, [message]) };
    }
    const events = [];
    const text = { en: { ...found.text.en }, ar: { ...found.text.ar } };
    for (const mark of c.edits) { const [lang, field] = mark.split('.'); text[lang][field] = c.text[lang][field]; }
    const changed = found.text.en.evidence !== c.text.en.evidence;
    if (c.gone || c.unchecked) events.push('Found again in this revision');
    if (changed) events.push(`Evidence changed from ${quoted(c.text.en.evidence)} to ${quoted(found.text.en.evidence)}`);
    const reopen = c.status === 'closed' && !options.same;
    if (reopen) events.push(`Reopened: found again in ${found.revision ? `revision ${found.revision}` : 'this revision'}`);
    return {
      ...c, key: found.key, category: found.category, severity: found.severity, activityId: found.activityId, activityName: found.activityName, wbs: found.wbs,
      activities: found.activities.slice(), revision: found.revision, text, gone: false, unchecked: false,
      stale: c.stale || (changed && c.edits.some(mark => mark.endsWith('.observation'))),
      status: reopen ? 'reopened' : c.status, log: logged(c.log, day, events)
    };
  });
  const added = next.filter(c => !held.has(c.key) && !matched.has(c)).map(c => {
    const number = (used.get(c.category) || 0) + 1;
    used.set(c.category, number);
    return { ...c, ref: refOf(c.category, number) };
  });
  if (kept.length + added.length > MOST) fail(`This review would hold more than ${MOST.toLocaleString('en')} comments. Make one comment for each check instead.`);
  return [...kept, ...added];
}

/* ── reports ─────────────────────────────────────────────────────── */

const issued = comments => comments.filter(c => c.decision === 'accepted');
const bySeverity = (a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity);
/* The page may hold a date as a day number or as the text of a date field. */
const metaDay = value => value === '' || value === undefined ? null : typeof value === 'string' ? parseIsoDay(value) : value;

const VALUE = {
  ref: c => c.ref, category: (c, l) => T.CATEGORIES[c.category][l], severity: (c, l) => T.SEVERITIES[c.severity][l],
  activityId: c => c.activityId, activityName: c => c.activityName, wbs: c => c.wbs,
  activity: (c, l) => [c.activityId, c.activityName].filter(Boolean).join(' ') || (isGroup(c) ? T.RULE_TEXT.get(c.check)[l].name : T.PER_SCHEDULE[l]),
  observation: (c, l) => c.text[l].observation, evidence: (c, l) => c.text[l].evidence, impact: (c, l) => c.text[l].impact, action: (c, l) => c.text[l].action,
  owner: c => c.owner, due: (c, l) => T.dayText(parseIsoDay(c.due), l), response: c => c.response,
  status: (c, l) => T.STATUS_TEXT[c.status][l] + (c.status === 'closed' ? '' : c.unchecked ? `. ${T.PHRASES.unchecked[l]}` : c.gone ? `. ${T.PHRASES.gone[l]}` : ''),
  first: c => c.first, revision: c => c.revision,
  decision: (c, l) => T.DECISION_TEXT[c.decision][l], reason: c => c.reason, notes: c => c.notes
};
const REGISTER = ['ref', 'category', 'severity', 'activityId', 'activityName', 'wbs', 'observation', 'evidence', 'impact', 'action', 'owner', 'due', 'response', 'status', 'first', 'revision'];
const INTERNAL = [...REGISTER, 'decision', 'reason', 'notes'];
const WIDTH = { ref: 22, category: 20, severity: 12, activityId: 14, activityName: 30, wbs: 30, observation: 48, evidence: 40, impact: 40, action: 40, owner: 20, due: 14, response: 40, status: 20, first: 14, revision: 14, decision: 12, reason: 30, notes: 40 };
const row = (columns, c, lang) => columns.map(key => VALUE[key](c, lang));
const headOf = (columns, lang) => columns.map(key => T.TABLE[key][lang]);

function chosen(codes, code) {
  if (code === null || code === undefined || code === '') return null;
  const hit = codes.find(c => c.code === code);
  if (!hit) fail(`Review code ${clip(string(code), 40)} is not in your list of codes.`);
  return hit;
}

const FULL = 5000;

function report(kind, { comments = [], report: checked = null, schedule = null, meta = {}, codes = CODES, code = '', lang = 'en' }) {
  if (!KINDS.includes(kind)) fail('There is no report of that kind.');
  const l = sideOf(lang);
  const words = (group, key) => group[key][l];
  const list = issued(comments);
  const live = list.filter(c => c.status !== 'closed');
  const pick = chosen(codes, code);
  const codeText = pick ? [pick.code, pick.meaning[l] || pick.meaning.en].filter(Boolean).join(': ') : '';
  const blocks = [];
  const heading = text => blocks.push({ type: 'heading', text });
  const say = (text, extra) => blocks.push({ type: 'paragraph', text, ...extra });
  const facts = pairs => blocks.push({ type: 'facts', facts: pairs });
  const table = (columns, items) => blocks.push({ type: 'table', head: headOf(columns, l), rows: items.map(c => row(columns, c, l)) });
  const given = key => string(meta[key]) || words(T.PHRASES, 'notGiven');
  const today = T.dayText(metaDay(meta.today), l);
  const about = extra => facts([
    ...['project', 'contractor', 'revision', 'reviewer'].map(key => [words(T.FACTS, key), given(key)]),
    [words(T.FACTS, 'date'), today || words(T.PHRASES, 'notGiven')], ...extra
  ]);
  const number = n => l === 'ar' ? T.arNumber(n) : formatNumber(n);
  const refsOf = key => list.filter(c => c.check === key).map(c => c.ref).join(l === 'ar' ? '، ' : ', ');

  const scheduleFacts = () => {
    if (!checked) return;
    const f = checked.facts;
    const day = value => T.dayText(value, l) || words(T.PHRASES, 'notGiven');
    heading(words(T.HEADINGS, 'schedule'));
    facts([
      [words(T.FACTS, 'dataDate'), day(checked.dataDate)], [words(T.FACTS, 'activities'), number(f.total)], [words(T.FACTS, 'open'), number(f.open)],
      [words(T.FACTS, 'links'), number(f.links)], [words(T.FACTS, 'finish'), day(f.finish)], ...(f.baseline === null ? [] : [[words(T.FACTS, 'baseline'), day(f.baseline)]]),
      [words(T.FACTS, 'score'), checked.score.value === null ? words(T.PHRASES, 'notScored') : l === 'ar' ? `${checked.score.value} من 100` : `${checked.score.value} out of 100`],
      [words(T.FACTS, 'coverage'), `${Math.round(checked.score.coverage)}%`]
    ]);
  };
  const notChecked = () => {
    const missing = checked ? checked.checks.filter(c => c.status === 'unavailable') : [];
    if (!missing.length) return;
    heading(words(T.HEADINGS, 'notChecked'));
    blocks.push({ type: 'list', items: missing.map(c => `${T.RULE_TEXT.get(c.key)[l].name}: ${T.reason(c.reason, l)}`) });
  };

  if (kind === 'letter') {
    /* Counts only. Quoting comments here would repeat activity names, and a
       name such as "Design approved" could read as a decision. */
    const blank = key => T.PLACEHOLDERS[key][l];
    const fill = key => string(meta[key]) || blank(key);
    const due = T.dayText(metaDay(meta.dueDate), l) || blank('dueDate');
    const tally = SEVERITY.map(s => [s, live.filter(c => c.severity === s).length]).filter(([, n]) => n);
    say(words(T.PHRASES, 'draft'), { note: true });
    facts([
      [words(T.FACTS, 'reference'), blank('reference')], [words(T.FACTS, 'letterDate'), today || blank('today')], [words(T.FACTS, 'to'), fill('contractor')],
      [words(T.FACTS, 'project'), fill('project')], [words(T.FACTS, 'subject'), l === 'ar' ? `مراجعة البرنامج الزمني، الإصدار ${fill('revision')}` : `Schedule review, revision ${fill('revision')}`],
      [words(T.FACTS, 'code'), codeText || blank('code')]
    ]);
    const data = checked && T.dayText(checked.dataDate, l);
    if (l === 'ar') {
      say(`راجعنا الإصدار ${fill('revision')} من البرنامج الزمني${data ? `، وتاريخ بياناته ${data}` : ''}. المشروع: ${fill('project')}.`);
      say(live.length ? `عدد الملاحظات المفتوحة ${number(live.length)} (${tally.map(([s, n]) => `${T.SEVERITIES[s].ar}: ${number(n)}`).join('، ')}). ويبين سجل الملاحظات المرفق دليل كل ملاحظة والإجراء المطلوب.` : 'لا توجد ملاحظات مفتوحة في سجل الملاحظات حاليًا.');
      if (live.length) say(`يُرجى الرد على كل ملاحظة في السجل وإرسال البرنامج الزمني بعد تصحيحه في موعد أقصاه ${due}.`);
    } else {
      say(`We reviewed revision ${fill('revision')} of the schedule for ${fill('project')}${data ? `, with a data date of ${data}` : ''}.`);
      say(live.length ? `There ${live.length === 1 ? 'is 1 open comment' : `are ${number(live.length)} open comments`} (${tally.map(([s, n]) => `${number(n)} ${s}`).join(', ')}). The attached comment register gives the evidence for each one and the action it asks for.` : 'There are no open comments in the register yet.');
      if (live.length) say(`Please respond to each comment in the register and send the corrected schedule by ${due}.`);
    }
    say(words(T.PHRASES, 'scope'));
    say(fill('reviewer'));
  } else {
    about(kind === 'executive' || kind === 'technical' ? [[words(T.FACTS, 'code'), codeText || words(T.PHRASES, 'noCode')], [words(T.FACTS, 'comments'), number(list.length)]] : []);
    if (kind === 'executive' || kind === 'technical') scheduleFacts();
    if (kind !== 'checklist' && !list.length) say(words(T.PHRASES, 'none'));
    if (kind === 'executive') {
      if (list.length) {
        heading(words(T.HEADINGS, 'counts'));
        blocks.push({
          type: 'table', head: [words(T.TABLE, 'category'), ...SEVERITY.map(s => T.SEVERITIES[s][l]), words(T.TABLE, 'total')],
          rows: Object.keys(T.CATEGORIES).map(group => [group, list.filter(c => c.category === group)]).filter(([, of]) => of.length)
            .map(([group, of]) => [T.CATEGORIES[group][l], ...SEVERITY.map(s => number(of.filter(c => c.severity === s).length)), number(of.length)])
        });
      }
      /* Sorting is stable, so equal severities keep the register's order. */
      const first = live.slice().sort(bySeverity).filter(c => c.severity !== 'minor').slice(0, 5);
      if (first.length) {
        heading(words(T.HEADINGS, 'first'));
        blocks.push({ type: 'list', items: first.map(c => `${c.ref}: ${c.text[l].observation}`) });
      }
      notChecked();
    }
    if (kind === 'technical') {
      for (const group of Object.keys(T.CATEGORIES)) {
        const mine = list.filter(c => c.category === group);
        if (!mine.length) continue;
        heading(T.CATEGORIES[group][l]);
        table(['ref', 'severity', 'activity', 'observation', 'evidence', 'impact', 'action', 'status'], mine);
      }
      /* A grouped comment names the first activities. The contractor needs the rest. */
      const cut = schedule && checked ? list.filter(c => isGroup(c) && !c.gone && !c.unchecked) : [];
      const every = cut.flatMap(c => { const of = checked.findings.filter(f => f.check === c.check); return of.length > T.SHOWN ? of.map(f => [c.ref, f]) : []; });
      if (every.length) {
        heading(words(T.HEADINGS, 'full'));
        if (every.length > FULL) say(l === 'ar' ? `يعرض الجدول أول ${number(FULL)} من أصل ${number(every.length)}.` : `The table shows the first ${number(FULL)} of ${number(every.length)}.`);
        blocks.push({
          type: 'table', head: headOf(['ref', 'activityId', 'activityName', 'evidence'], l),
          rows: every.slice(0, FULL).map(([ref, f]) => { const a = schedule.activities[f.i]; return [ref, a ? a.id : '', a ? a.name : '', T.evidence(f, schedule, checked, l)]; })
        });
      }
      notChecked();
    }
    if (kind === 'register' && list.length) table(REGISTER, list);
    if (kind === 'actions' && list.length) {
      if (live.length) table(['ref', 'severity', 'activity', 'action', 'owner', 'due', 'status'], live.slice().sort(bySeverity));
      else say(words(T.PHRASES, 'noActions'));
    }
    if (kind === 'checklist') {
      if (!checked) fail('Run the checks before you make a check list.');
      /* One line for each thing to do, with every comment that asks for it. */
      const todo = new Map();
      for (const c of live) {
        const line = `${T.RULE_TEXT.get(c.check)[l].name}: ${c.text[l].action}`;
        if (todo.has(line)) todo.get(line).push(c.ref); else todo.set(line, [c.ref]);
      }
      heading(words(T.HEADINGS, 'before'));
      if (todo.size) blocks.push({ type: 'list', items: [...todo].map(([line, refs]) => `${line} (${refs.join(l === 'ar' ? '، ' : ', ')})`) });
      else say(words(T.PHRASES, 'noActions'));
      heading(words(T.HEADINGS, 'results'));
      say(words(T.PHRASES, 'rawCounts'));
      blocks.push({
        type: 'table', head: headOf(['category', 'check', 'limit', 'result', 'found', 'comments'], l),
        rows: checked.checks.map(c => [
          T.CATEGORIES[c.group][l], T.RULE_TEXT.get(c.key)[l].name, c.limit === null || c.of === 'schedule' ? '' : `${c.limit}%`,
          T.VERDICTS[c.status][l], measured(c, l, number), refsOf(c.key)
        ])
      });
      const limited = checked.checks.filter(c => c.limited).map(c => `${T.RULE_TEXT.get(c.key)[l].name}: ${T.reason(c.limited, l)}`);
      if (limited.length) blocks.push({ type: 'list', items: limited });
      notChecked();
    }
    if (kind === 'executive' || kind === 'technical') say(words(T.PHRASES, 'scope'));
  }
  return {
    title: words(T.HEADINGS, kind), lang: l, dir: l === 'ar' ? 'rtl' : 'ltr', blocks,
    /* For the page to tell the reviewer. Never part of the report itself. */
    left: { draft: comments.filter(c => c.decision === 'draft').length, rejected: comments.filter(c => c.decision === 'rejected').length },
    stale: list.filter(c => c.stale).map(c => c.ref)
  };
}

function measured(c, lang, number) {
  if (c.status === 'unavailable') return '';
  if (c.of === 'schedule') {
    const moved = /^(-?[\d.,]+) of ([\d.,]+) days$/.exec(c.value);
    return lang === 'ar' && moved ? `${moved[1].startsWith('-') ? T.LRM : ''}${moved[1]} من ${moved[2]} يوم` : c.value;
  }
  const gap = !c.gap ? '' : lang === 'ar' ? ` (${number(c.gap)} دون بيانات)` : ` (${number(c.gap)} without data)`;
  return `${number(c.found)} ${lang === 'ar' ? 'من' : 'of'} ${number(c.base)}${gap}`;
}

/* ── the register as a file ──────────────────────────────────────── */

/* A spreadsheet runs a cell that starts with = + - or @ as a formula. In .xlsx
   ours are typed as text and cannot run, but someone may save that sheet as
   CSV later, where the type is lost. A leading apostrophe or a changed sign
   would garble ordinary text such as "-4 working days", and a leading space is
   trimmed by some importers, which arms the formula again. So the sign gets an
   invisible left-to-right mark in front: the cell reads the same and no longer
   starts with the sign. The same is done after a comma, semicolon, tab, quote
   or line break, because a reader set to another separator starts a cell there.
   The cost: an activity ID that itself starts with a sign carries the mark. */
const SIGN = /(^|[;,\t\n"])(\s*)(?=[=+\-@\uff1d\uff0b\uff0d\uff20])/g;
function safe(value) {
  const text = string(value).toWellFormed().replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(SIGN, `$1$2${T.LRM}`);
  return /^[\t\n]/.test(text) ? T.LRM + text : text;
}

/* Only accepted comments, without the reviewer's own notes. options.internal
   gives the reviewer's copy: every comment, with decision, reason and notes. */
function registerRows(comments, meta, lang, options) {
  const l = sideOf(lang);
  const columns = options.internal ? INTERNAL : REGISTER;
  const facts = ['project', 'contractor', 'revision', 'reviewer'].map(key => [T.FACTS[key][l], safe(meta[key]) || T.PHRASES.notGiven[l]]);
  facts.push([T.FACTS.date[l], T.dayText(metaDay(meta.today), l) || T.PHRASES.notGiven[l]]);
  return { l, columns, facts, head: headOf(columns, l), rows: (options.internal ? comments : issued(comments)).map(c => row(columns, c, l).map(safe)) };
}
function registerSheet(comments, meta = {}, lang = 'en', S = {}, options = {}) {
  const { l, columns, facts, head, rows } = registerRows(comments, meta, lang, options);
  return {
    name: T.HEADINGS.register[l],
    rows: [
      [{ v: T.HEADINGS.register[l], s: S.title }], ...facts.map(([k, v]) => [{ v: k, s: S.label }, { v, s: S.label }]), [],
      head.map(v => ({ v, s: S.head })), ...rows.map(cells => cells.map(v => ({ v, s: S.wrap })))
    ],
    cols: columns.map(key => WIDTH[key])
  };
}
/* The table alone, so the first line is the header another program expects.
   The byte order mark is what makes Excel read the Arabic as UTF-8. */
function registerCsv(comments, meta = {}, lang = 'en', options = {}) {
  const { head, rows } = registerRows(comments, meta, lang, options);
  return csv([head, ...rows]);
}
/* Numbers stay numbers, minus sign and all. Only text can hide a formula. */
function csv(rows) {
  const cell = v => typeof v === 'number' ? String(v) : `"${safe(v).replace(/"/g, '""')}"`;
  return '\ufeff' + rows.map(cells => cells.map(cell).join(',')).join('\r\n') + '\r\n';
}

/* ── the saved review ────────────────────────────────────────────── */

/* The file is opened by a person and may come from anywhere, so nothing in it
   is trusted. Every object is built again here from named fields, and the same
   rules run on saving, so a review that saves will also open. */
const broken = what => fail(`This review file cannot be opened: ${what}.`);
const read = (source, key) => Object.hasOwn(source, key) ? source[key] : undefined;
const object = (value, what) => plain(value) ? value : broken(`${what} is missing or damaged`);
const list = (value, what, most) => Array.isArray(value) && value.length <= most ? value : broken(`${what} is missing, damaged or too long`);
const str = (source, key, what, most = SHORT) => {
  const value = read(source, key);
  if (typeof value !== 'string') broken(`${what} is not text`);
  if (value.length > most) broken(`${what} is too long`);
  return value;
};
const flag = (source, key, what) => { const value = read(source, key); return value === undefined ? false : typeof value === 'boolean' ? value : broken(`${what} is damaged`); };
const oneOf = (source, key, allowed, what) => { const value = read(source, key); return allowed.includes(value) ? value : broken(`${what} is not one this page knows`); };
/* 1900 to 9999. A date outside that range is not a date. */
const dayIn = (value, what) => value === null || value === undefined ? null : Number.isInteger(value) && value >= -25567 && value <= 2932896 ? value : broken(`${what} is not a date`);
const metaDate = (source, key, what) => { const value = read(source, key); return typeof value === 'string' ? value === '' || realDate(value) ? value : broken(`${what} is not a date`) : dayIn(value, what); };

function readMeta(source) {
  const meta = {};
  for (const key of ['project', 'contractor', 'revision', 'reviewer', 'code']) meta[key] = read(source, key) === undefined ? '' : str(source, key, `The ${key}`);
  meta.today = metaDate(source, 'today', 'The review date');
  meta.dueDate = metaDate(source, 'dueDate', 'The response date');
  const codes = read(source, 'codes');
  if (codes !== undefined) {
    meta.codes = list(codes, 'The list of review codes', 30).map(entry => {
      const item = object(entry, 'A review code');
      const meaning = object(read(item, 'meaning'), 'A review code');
      return { code: str(item, 'code', 'A review code', 20), meaning: { en: str(meaning, 'en', 'A review code', 200), ar: str(meaning, 'ar', 'A review code', 200) } };
    });
    if (new Set(meta.codes.map(c => c.code)).size < meta.codes.length) broken('two review codes are the same');
  }
  return meta;
}

function readComment(entry, at) {
  const source = object(entry, `Comment ${at + 1}`);
  const ref = str(source, 'ref', `The reference of comment ${at + 1}`, 40);
  const parts = byRef({ ref });
  const rule = RULE.get(read(source, 'check'));
  if (!rule) broken(`comment ${at + 1} names a check this page does not have`);
  if (!parts || parts[1] !== T.CATEGORIES[rule.group].code || Number(parts[2]) < 1 || Number(parts[2]) > LAST_REF || refOf(rule.group, Number(parts[2])) !== ref) broken(`the reference of comment ${at + 1} is damaged`);
  const words = object(read(source, 'text'), `The wording of ${ref}`);
  const text = {};
  for (const lang of ['en', 'ar']) {
    const side = object(read(words, lang), `The wording of ${ref}`);
    text[lang] = {};
    for (const field of ['observation', 'evidence', 'impact', 'action']) text[lang][field] = str(side, field, `The ${field} of ${ref}`, LONG);
  }
  const edits = list(read(source, 'edits') ?? [], `The edits of ${ref}`, 6).map(mark => ['en', 'ar'].some(l => WORDING.some(f => mark === `${l}.${f}`)) ? mark : broken(`an edit of ${ref} is damaged`));
  const comment = {
    ref, key: str(source, 'key', `The key of ${ref}`), check: rule.key, category: rule.group, severity: oneOf(source, 'severity', SEVERITY, `The severity of ${ref}`),
    activityId: str(source, 'activityId', `The activity of ${ref}`), activityName: str(source, 'activityName', `The activity of ${ref}`), wbs: str(source, 'wbs', `The WBS of ${ref}`),
    /* Native files can exceed the spreadsheet row limit. Each activity
       occupies at least one byte in the source file. */
    activities: list(read(source, 'activities'), `The activity list of ${ref}`, LIMITS.fileBytes).map(i => Number.isSafeInteger(i) && i >= 0 && i < LIMITS.fileBytes ? i : broken(`the activity list of ${ref} is damaged`)),
    revision: str(source, 'revision', `The revision of ${ref}`), first: str(source, 'first', `The revision of ${ref}`),
    text, edited: edits.length > 0, edits: [...new Set(edits)], stale: flag(source, 'stale', `A mark on ${ref}`), gone: flag(source, 'gone', `A mark on ${ref}`), unchecked: flag(source, 'unchecked', `A mark on ${ref}`),
    owner: str(source, 'owner', `The responsible party of ${ref}`), due: str(source, 'due', `The due date of ${ref}`, 10),
    response: str(source, 'response', `The response of ${ref}`, LONG), notes: str(source, 'notes', `The notes of ${ref}`, LONG), reason: str(source, 'reason', `The reason of ${ref}`, LONG),
    status: oneOf(source, 'status', STATUSES, `The status of ${ref}`), decision: oneOf(source, 'decision', DECISIONS, `The decision of ${ref}`),
    log: list(read(source, 'log'), `The history of ${ref}`, HISTORY).map(line => {
      const item = object(line, `The history of ${ref}`);
      return { day: dayIn(read(item, 'day'), `A date in the history of ${ref}`), event: str(item, 'event', `The history of ${ref}`, LONG) };
    })
  };
  if (!comment.key.startsWith(`${rule.key}|`)) broken(`the key of ${ref} is damaged`);
  if (comment.due && !realDate(comment.due)) broken(`the due date of ${ref} is not a date`);
  if (comment.status === 'closed' && comment.decision !== 'accepted') broken(`${ref} is closed but was never accepted`);
  if (comment.decision === 'rejected' && !comment.reason.trim()) broken(`${ref} is rejected without a reason`);
  return comment;
}

function rebuild(source) {
  const comments = list(read(source, 'comments'), 'The list of comments', MOST).map(readComment);
  if (new Set(comments.map(c => c.ref)).size < comments.length) broken('two comments share a reference');
  if (new Set(comments.map(c => c.key)).size < comments.length) broken('two comments are about the same finding');
  return { comments, meta: readMeta(object(read(source, 'meta'), 'The review details')) };
}

function save(comments, meta = {}) {
  let clean;
  try { clean = rebuild({ comments, meta }); } catch (error) { error.message = error.message.replace('This review file cannot be opened', 'This review cannot be saved'); throw error; }
  return `${JSON.stringify({ format: FORMAT, version: VERSION, meta: clean.meta, comments: clean.comments }, null, 1)}\n`;
}

function load(text) {
  if (typeof text !== 'string') broken('it is not text');
  if (text.length > LIMITS.fileBytes) broken('it is too large');
  let source;
  try { source = JSON.parse(text.replace(/^\ufeff/, '')); } catch { broken('it is not a saved review'); }
  if (!plain(source) || read(source, 'format') !== FORMAT) broken('it is not a saved review');
  if (read(source, 'version') !== VERSION) broken('it was saved by a different version of this page');
  return rebuild(source);
}

module.exports = {
  CODES, STATUSES, DECISIONS, KINDS, generate, groupingOf, update, bulk, carry, report, registerSheet, registerCsv, csv, save, load
};
