/* Compare the checker's critical path with dates and float that Primavera P6
   calculated. Development only: it is not part of tools/check.js and nothing on
   the site depends on it.

     git clone --depth 1 https://github.com/danafitkowski/cpp-cpm-engine.git
     node tools/p6-check.js cpp-cpm-engine/validation/held-out
     node tools/p6-check.js --list ...      also print every difference

   The folder holds sets of made-up schedules (H1, H2, ...), each with its .xer
   files in cases/ and what P6 23.12 made of them in p6-results.csv. They are
   under the MIT licence and are not copied into this repository. */
'use strict';

const fs = require('fs');
const path = require('path');
const { readXer } = require('../src/checker/primavera.js');
const { calculate } = require('../src/checker/cpm.js');
const { parseMoment } = require('../src/checker/model.js');

const args = process.argv.slice(2);
const list = args.includes('--list');
const [folder] = args.filter(a => a !== '--list');
if (!folder) { console.error('Usage: node tools/p6-check.js [--list] <held-out folder>'); process.exit(2); }

/* Notes that say the page does not read something this schedule uses. */
const unread = schedule => schedule.notes.filter(n => /page’s own path calculation/.test(n)).map(n => n.split(':')[0]);
const lastDay = point => Math.ceil(point - 1e-9) - 1;

function answers(file) {
  const [head, ...lines] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  const names = head.split(',');
  const found = new Map();
  for (const line of lines) {
    const row = Object.fromEntries(line.split(',').map((cell, i) => [names[i], cell]));
    found.set(`${row.case} ${row.task_code}`, row);
  }
  return found;
}

const rows = [];
const refused = [];
for (const set of fs.readdirSync(folder).filter(name => /^H\d+$/.test(name))) {
  const p6 = answers(path.join(folder, set, 'p6-results.csv'));
  const cases = path.join(folder, set, 'cases');
  for (const file of fs.readdirSync(cases).filter(name => name.endsWith('.xer'))) {
    const id = file.slice(0, -4);
    const [schedule] = readXer(fs.readFileSync(path.join(cases, file), 'latin1'));
    const ours = calculate(schedule);
    if (!ours.ok) { refused.push(`${id}: ${ours.reason}`); continue; }
    const why = unread(schedule);
    for (const a of schedule.activities) {
      const theirs = p6.get(`${id} ${a.id}`);
      if (!theirs || a.status === 'done' || !theirs.early_finish || !theirs.total_float_hr) continue;
      const hours = schedule.calendars.get(a.calendar)?.hours || 8;
      /* P6 may name the open of the next shift where the page names the close
         of the last one, so finishes are compared by working time. */
      const finish = parseMoment(theirs.early_finish);
      rows.push({
        id, code: a.id, why, days: Math.abs(lastDay(ours.ef[a.i]) - Math.floor(finish)),
        late: Math.abs(ours.clockOf(a).between(ours.ef[a.i], finish)), float: Math.abs(ours.float[a.i] - Number(theirs.total_float_hr) / hours)
      });
    }
  }
}

const share = (some, all) => `${(all.length ? 100 * some.length / all.length : 0).toFixed(1)}%`.padStart(7);
const print = (name, some) => console.log(name.padEnd(42), String(new Set(some.map(r => r.id)).size).padStart(5), String(some.length).padStart(7),
  share(some.filter(r => r.days === 0), some), share(some.filter(r => r.late < 0.02), some), share(some.filter(r => r.float < 0.02), some), share(some.filter(r => r.float <= 1), some));
console.log(''.padEnd(42), 'files', '   rows', ' EF day', 'EF time', '  float', 'float±1');
print('every schedule', rows);
print('only what the page reads', rows.filter(r => !r.why.length));
for (const why of new Set(rows.flatMap(r => r.why))) print(`only this unread: ${why}`.slice(0, 42), rows.filter(r => r.why.length === 1 && r.why[0] === why));
if (refused.length) console.log(`\nNot calculated: ${refused.length}\n${refused.join('\n')}`);
if (list) for (const r of rows.filter(x => !x.why.length && (x.late >= 0.02 || x.float >= 0.02))) console.log(`${r.id} ${r.code}: finish off by ${r.late.toFixed(2)}, float by ${r.float.toFixed(2)}`);
