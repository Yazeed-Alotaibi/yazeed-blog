/* The critical path diagram of the schedule health checker: which activities
   are drawn, and where. It does not draw anything, so look at the screen too. */
'use strict';

const H = require('./harness');
const { makeCalendar, makeActivity, makeSchedule, parseIsoDay } = require('../src/checker/model.js');
const { choose, layout, MOST } = require('../src/checker/network.js');
const { DEMOS } = require('../src/checker/demo.js');
const { inspect } = require('../src/checker/checks.js');

const TITLE = 'Schedule checker: network diagram';
const MON = parseIsoDay('2026-01-05');

/* 'A>B', 'A>B:SS:2'. Every activity is critical unless `more` says otherwise. */
function build(ids, links, more = {}) {
  const list = ids.map((id, n) => makeActivity({ id, name: id, uid: id, calendar: 'c', duration: 5, remaining: 5, totalFloat: 0, start: MON + n, finish: MON + n + 4, ...more[id] }));
  const at = new Map(ids.map((id, i) => [id, i]));
  return makeSchedule({
    format: 'table', project: { dataDate: MON }, calendars: new Map([['c', makeCalendar({ id: 'c' })]]), activities: list,
    links: links.map(text => { const [pair, type = 'FS', lag = '0'] = text.split(':'); const [from, to] = pair.split('>'); return { from: at.get(from), to: at.get(to), type, lag: lag === 'null' ? null : Number(lag) }; })
  });
}
const all = schedule => schedule.activities.map(a => a.i);
const spots = (schedule, plan) => Object.fromEntries(plan.nodes.map(n => [schedule.activities[n.i].id, [n.column, n.lane]]));
/* No two boxes, and no box and passing line, may share a place. Lines that
   leave the same activity may run together. */
function clashes(plan) {
  const seen = new Map();
  const bad = [];
  const take = (column, lane, who) => { const key = column + ',' + lane; if (seen.has(key) && seen.get(key) !== who) bad.push(key); seen.set(key, who); };
  for (const n of plan.nodes) take(n.column, n.lane, 'box ' + n.i);
  for (const e of plan.edges) for (const p of e.via) take(p.column, p.lane, 'line ' + e.from);
  return bad;
}
function backwards(plan) {
  const column = new Map(plan.nodes.map(n => [n.i, n.column]));
  return plan.edges.filter(e => !e.loop && column.get(e.from) >= column.get(e.to)).length;
}

function run() {
  H.suite('Which activities are drawn');
  const mixed = build(['A', 'B', 'C', 'D', 'E', 'F'], ['A>B', 'B>C'], {
    A: { status: 'done', actualStart: MON, actualFinish: MON }, C: { totalFloat: -3 }, D: { totalFloat: 4 }, E: { totalFloat: null }, F: { type: 'loe' }
  });
  H.deep('critical: unfinished work with float of 0 or less', choose(mixed, [], 'critical').shown, [1, 2]);
  H.deep('path: the unfinished part of the calculated path', choose(mixed, [0, 1, 3], 'path').shown, [1, 3]);
  const ids = Array.from({ length: MOST + 50 }, (_, n) => 'T' + n);
  const long = choose(build(ids, []), [MOST + 40, MOST + 49], 'critical');
  H.eq('no more than the limit is drawn', long.shown.length, MOST);
  H.eq('and the full number is kept', long.total, MOST + 50);
  H.check('the path is kept before anything else', long.shown.includes(MOST + 40) && long.shown.includes(MOST + 49));
  H.check('then the earliest work', long.shown.includes(0) && !long.shown.includes(MOST + 30));

  H.suite('Where they go');
  const fork = build(['A', 'B', 'C', 'D'], ['A>B', 'B>D', 'A>C', 'C>D', 'A>D:SS:2']);
  const plan = layout(fork, all(fork), [0, 1, 3]);
  const at = spots(fork, plan);
  H.deep('the path runs along the first lane', [at.A, at.B, at.D], [[0, 0], [1, 0], [2, 0]]);
  H.check('other work is below it in its own column', at.C[0] === 1 && at.C[1] > 0, String(at.C));
  H.deep('nothing shares a place', clashes(plan), []);
  H.deep('boxes are in reading order, for the Tab key', plan.nodes.map(n => fork.activities[n.i].id), ['A', 'B', 'C', 'D']);
  H.eq('a link that passes a column is given a lane there', plan.edges.find(e => e.from === 0 && e.to === 3).via.length, 1);
  H.deep('links on the path are marked', plan.edges.filter(e => e.path).map(e => [e.from, e.to]), [[0, 1], [1, 3]]);

  const late = build(['A', 'B', 'C', 'D'], ['A>B', 'B>C', 'D>C']);
  H.eq('work with nothing before it sits next to what it leads to', spots(late, layout(late, all(late), [0, 1, 2])).D[0], 1);

  const pair = build(['A', 'B'], ['A>B:SS:2', 'A>B:FF']);
  const joined = layout(pair, all(pair), []);
  H.eq('two links between the same activities are one line', joined.edges.length, 1);
  H.deep('that keeps both', joined.edges[0].links.map(l => l.type), ['SS', 'FF']);

  const alone = build(['A', 'B', 'C', 'X', 'Y'], ['A>B', 'B>C']);
  const apart = layout(alone, all(alone), [0, 1, 2]);
  H.deep('work linked to nothing drawn is listed apart', apart.alone, [3, 4]);
  H.check('under everything else', apart.nodes.filter(n => n.i > 2).every(n => n.lane > 0));
  H.deep('and shares no place', clashes(apart), []);
  H.eq('two separate chains do not overlap', clashes(layout(build(['A', 'B', 'C', 'D'], ['A>B', 'C>D']), [0, 1, 2, 3], [0, 1])).length, 0);
  H.deep('a single path activity is not called unlinked', layout(build(['A'], []), [0], [0]).alone, []);

  H.suite('A path activity the file does not call critical');
  const broken = build(['A', 'B', 'C', 'D'], ['A>D', 'D>B', 'A>C', 'B>C'], { D: { totalFloat: 5 } });
  const gap = layout(broken, choose(broken, [0, 3, 1, 2], 'critical').shown, [0, 3, 1, 2]);
  H.deep('nothing is drawn on top of anything else', clashes(gap), []);
  H.deep('the path keeps its order', gap.nodes.filter(n => n.path).map(n => broken.activities[n.i].id), ['A', 'B', 'C']);
  H.deep('and a line marks where it is broken', gap.edges.filter(e => e.gap).map(e => [e.from, e.to, e.links.length]), [[0, 1, 0]]);
  H.eq('the number left out is kept', gap.missing, 1);
  H.eq('finished work is not counted as left out', layout(build(['A', 'B', 'C'], ['A>B', 'B>C'], { B: { status: 'done' } }), [0, 2], [0, 1, 2]).missing, 0);

  H.suite('Awkward files');
  const looped = (ids, links) => { const s = build(ids, links); const p = layout(s, all(s), []); return [p.edges.filter(e => e.loop).map(e => s.activities[e.from].id + s.activities[e.to].id).sort(), backwards(p), clashes(p).length]; };
  H.deep('work after a loop is not called part of it', looped(['A', 'B', 'C'], ['B>C', 'C>B', 'B>A']), [['CB'], 0, 0]);
  H.deep('nor is work further on', looped(['X', 'A', 'B', 'C', 'Y'], ['A>B', 'B>C', 'C>A', 'C>X', 'X>Y']), [['CA'], 0, 0]);
  H.deep('nor is a link between two loops', looped(['C', 'D', 'A', 'B'], ['A>B', 'B>A', 'B>C', 'C>D', 'D>C']), [['BA', 'DC'], 0, 0]);
  const hub = build(Array.from({ length: 60 }, (_, n) => 'H' + n), Array.from({ length: 59 }, (_, n) => [`H${n}>H${n + 1}`, `H0>H${n + 1}:SS`]).flat());
  H.eq('many links from one activity share a lane', layout(hub, all(hub), []).lanes, 2);
  const loop = build(['A', 'B', 'C'], ['A>B', 'B>C', 'C>A', 'B>B']);
  const round = layout(loop, all(loop), []);
  H.eq('a loop is drawn once', round.nodes.length, 3);
  H.eq('with its closing link marked', round.edges.filter(e => e.loop).length, 1);
  H.eq('and the rest run forward', backwards(round), 0);
  const none = layout(fork, [], []);
  H.deep('nothing to draw', [none.nodes.length, none.columns, none.lanes], [0, 0, 0]);
  const chain = build(Array.from({ length: MOST }, (_, n) => 'N' + n), Array.from({ length: MOST - 1 }, (_, n) => `N${n}>N${n + 1}`));
  H.eq('the longest chain fits in one lane', layout(chain, all(chain), all(chain)).lanes, 1);

  H.suite('Demo projects');
  for (const demo of DEMOS) for (const revision of demo.revisions) {
    const schedule = revision.build();
    const { path } = inspect(schedule).cpm;
    const { shown } = choose(schedule, path, 'critical');
    const drawn = layout(schedule, shown, path);
    const name = `${demo.key}, ${revision.name}: `;
    H.eq(name + 'every critical activity once', new Set(drawn.nodes.map(n => n.i)).size, shown.length);
    H.deep(name + 'nothing overlaps', clashes(drawn), []);
    H.eq(name + 'every link runs forward', backwards(drawn), 0);
  }
}

module.exports = { title: TITLE, run };

if (require.main === module) {
  run();
  process.exitCode = H.report(TITLE) ? 0 : 1;
}
