/* Saved table views: what is kept, and what a damaged or foreign file does. */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness');
const V = require('../src/checker/views.js');

const TITLE = 'Schedule checker: saved views';
const view = (name, more = {}) => ({ name, hidden: ['wbs', 'status'], grouped: true, sort: { key: 'finish', way: -1 }, filter: { show: 'critical', check: 'negative', wbs: 'Site / North', q: 'pump' }, ...more });

function run() {
  H.suite('Keeping views');
  const one = V.put([], view('  Weekly  '));
  H.deep('a view keeps every choice', one[0], { ...view('Weekly'), hidden: ['status', 'wbs'] });
  H.deep('the same name replaces the old view in its place', V.put(V.put(one, view('Other')), view('Weekly', { grouped: false })).map(v => [v.name, v.grouped]), [['Weekly', false], ['Other', true]]);
  H.eq('a view needs a name', V.put([], view('   ')), null);
  H.eq('the list has a limit', V.put(Array.from({ length: V.MOST }, (_, k) => view('v' + k)), view('one more')), null);
  H.eq('a full list can still replace one', V.put(Array.from({ length: V.MOST }, (_, k) => view('v' + k)), view('v3')).length, V.MOST);

  H.suite('The table and the engine agree');
  const source = fs.readFileSync(path.join(__dirname, '../src/checker/ui/Register.jsx'), 'utf8');
  const part = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
  H.deep('columns', [...part('const columns = [', '].filter(').matchAll(/\{ key: '(\w+)'/g)].map(m => m[1]), V.COLUMNS);
  H.deep('filters', [...part('const SHOW = [', '];').matchAll(/\['(\w+)', msg/g)].map(m => m[1]), V.SHOW);

  H.suite('Files');
  H.deep('a saved file opens as it was', V.load(V.save(one)), one);
  H.deep('no sort and no filter', V.load(V.save(V.put([], view('Plain', { sort: null, hidden: [], filter: { show: 'all', check: '', wbs: '', q: '' } }))))[0].sort, null);
  const file = change => { const f = JSON.parse(V.save(one)); change(f); return V.load(JSON.stringify(f)); };
  const bad = {
    'not JSON': 'x', 'not text': null, 'an empty list': V.save([]), 'a saved review': '{"format":"yazeed.schedule-review","version":1}'
  };
  for (const [name, source] of Object.entries(bad)) H.eq(name + ' is refused', V.load(source), null);
  const damage = {
    'another version': f => { f.version = 2; }, 'an unknown column': f => { f.views[0].hidden = ['cost']; }, 'a hidden activity column': f => { f.views[0].hidden = ['id']; },
    'an unknown check': f => { f.views[0].filter.check = 'nope'; }, 'an unknown sort': f => { f.views[0].sort = { key: 'finish', way: 3 }; },
    'a filter that is not text': f => { f.views[0].filter.q = 5; }, 'a missing filter': f => { delete f.views[0].filter; }, 'a very long name': f => { f.views[0].name = 'n'.repeat(61); }
  };
  for (const [name, change] of Object.entries(damage)) H.eq(name + ' is refused', file(change), null);
  H.eq('anything extra in the file is dropped', 'extra' in file(f => { f.views[0].extra = 1; })[0], false);
}

module.exports = { title: TITLE, run };

if (require.main === module) {
  run();
  process.exitCode = H.report(TITLE) ? 0 : 1;
}
