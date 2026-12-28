/* Everything the page needs that is not a screen. It ships as one script that
   runs twice: in the page, and as the source of the worker that does the slow
   parts. `run` is the only door into the worker. */
'use strict';

const model = require('./model.js');
const { openFile, fromTable } = require('./import.js');
const { FIELDS, toDay } = require('./table.js');
const checks = require('./checks.js');
const compare = require('./compare.js');
const { history, trackOf, waterfall } = require('./history.js');
const review = require('./review.js');
const group = require('./group.js');
const network = require('./network.js');
const tree = require('./tree.js');
const views = require('./views.js');
const demo = require('./demo.js');
const xlsx = require('../site/scripts/xlsx.js');

/* The path calculation carries functions, which cannot leave a worker. */
function inspect(schedule, settings) {
  const report = checks.inspect(schedule, settings);
  const { ok, reason, path, float, end } = report.cpm;
  return { ...report, cpm: { ok, reason: reason || '', path: path || [], float: float || null, end: end ?? null } };
}

/* Baseline dates come from the chosen baseline only where the file has none. */
function withBaseline(schedule, baseline, matches) {
  if (!baseline || schedule.has.baseline) return schedule;
  return compare.applyBaseline(schedule, baseline, compare.compare(baseline, schedule, { matches }));
}

const jobs = {
  open: ({ bytes, name }) => openFile(bytes, name),
  table: ({ table, columns, settings, name }) => { const s = fromTable(table, columns, settings); s.file = name; return s; },
  inspect: ({ schedule, baseline, matches, settings }) => { const s = withBaseline(schedule, baseline, matches); return { schedule: s, report: inspect(s, settings) }; },
  demo: ({ key, settings }) => {
    const project = demo.DEMOS.find(d => d.key === key);
    return project.revisions.map(r => { const schedule = r.build(); return { name: r.name, schedule, report: inspect(schedule, settings) }; });
  },
  compare: ({ base, current, matches }) => compare.compare(base, current, { matches }),
  history: ({ revisions }) => history(revisions)
};

async function run(job, input) {
  try {
    return { ok: true, value: await jobs[job](input) };
  } catch (error) {
    if (error instanceof model.ScheduleError) return { ok: false, message: error.message };
    /* Name the fault for a developer without repeating anything from the file. */
    return { ok: false, message: 'This file could not be read. Export it again, or try .xlsx.', detail: String(error && error.stack || error).slice(0, 600) };
  }
}

module.exports = { ...model, ...checks, ...compare, trackOf, waterfall, review, group, network, tree, views, words: require('./review-text.js'), demo, xlsx, FIELDS, toDay, run };
