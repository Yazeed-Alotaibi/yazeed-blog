/* Activities grouped by WBS: the order, the totals and what a closed group hides. */
'use strict';

const H = require('./harness');
const { makeActivity } = require('../src/checker/model.js');
const { tree, flatten, keysOf } = require('../src/checker/tree.js');

const TITLE = 'Schedule checker: WBS groups';

const row = (id, wbs, more = {}, found = 0) => ({ a: makeActivity({ id, name: id, wbs, ...more }), found: Array(found).fill({}) });
const show = items => items.map(item => item.head ? '  '.repeat(item.depth) + item.name + ' ' + item.count : '  '.repeat(item.depth) + item.row.a.id);

function run() {
  const rows = [
    row('A1', ['Site', 'North'], { start: 10, finish: 14, totalFloat: 3 }, 2),
    row('B1', ['Design'], { start: 2, finish: 6, totalFloat: -4, status: 'done' }),
    row('A2', ['Site', 'South'], { start: 8, finish: 30, totalFloat: -2 }, 1),
    row('A3', ['Site'], { start: null, finish: null, totalFloat: null }),
    row('A4', ['Site', 'North'], { start: 20, finish: 22, totalFloat: 1 }),
    row('N1', [])
  ];
  const root = tree(rows);

  H.suite('Order');
  H.deep('areas in the order of the file, their own work first', show(flatten(root, rows, new Set())),
    ['Site 4', '  A3', '  North 2', '    A1', '    A4', '  South 1', '    A2', 'Design 1', '  B1', ' 1', '  N1']);
  H.deep('sorting moves activities, not areas', show(flatten(root, rows.slice().reverse(), new Set())).slice(0, 5), ['Site 4', '  A3', '  North 2', '    A4', '    A1']);

  H.suite('Closed groups');
  const [site, north] = keysOf(root);
  H.deep('a closed area hides everything under it', show(flatten(root, rows, new Set([site]))), ['Site 4', 'Design 1', '  B1', ' 1', '  N1']);
  H.deep('a closed part hides only itself', show(flatten(root, rows, new Set([north]))).slice(0, 4), ['Site 4', '  A3', '  North 2', '  South 1']);
  H.eq('every area can be closed', flatten(root, rows, new Set(keysOf(root))).length, 3);

  H.suite('Totals');
  const heads = Object.fromEntries(flatten(root, rows, new Set()).filter(item => item.head).map(item => [item.name, item]));
  H.deep('dates span all work below', [heads.Site.start, heads.Site.finish], [8, 30]);
  H.eq('activities with findings', heads.Site.found, 2);
  H.eq('the lowest float', heads.Site.low, -2);
  H.eq('finished work has no say in it', heads.Design.low, null);
  H.deep('no dates stay unknown, not zero', [heads[''].start, heads[''].finish, heads[''].low], [null, null, null]);

  H.suite('Awkward names');
  const twins = tree([row('P', ['A', 'B / C']), row('Q', ['A', 'B', 'C']), row('R', ['X', 'Same']), row('S', ['Y', 'Same'])]);
  H.eq('a slash in a name does not join two areas', new Set(keysOf(twins)).size, 8);
  H.deep('names such as constructor are only names', show(flatten(tree([row('K', ['constructor', '__proto__'])]), [], new Set())), ['constructor 1', '  __proto__ 1']);
  H.eq('nothing to group', flatten(tree([]), [], new Set()).length, 0);
}

module.exports = { title: TITLE, run };

if (require.main === module) {
  run();
  process.exitCode = H.report(TITLE) ? 0 : 1;
}
