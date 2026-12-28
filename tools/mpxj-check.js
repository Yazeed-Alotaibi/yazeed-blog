/* Compare the checker's critical path with MPXJ, an independent schedule
   library. Development only: it is not part of tools/check.js and nothing on
   the site depends on it.

     node tools/mpxj-check.js                 every made-up demo revision
     node tools/mpxj-check.js a.xer b.xml     your own files
     node tools/mpxj-check.js --list ...      also print every difference

   Needs a JDK and the MPXJ jars in $MPXJ_HOME (default ~/.local/opt/mpxj),
   as jdk/ and lib/. Files stay on this machine. Nothing is written beside them.

   It compares early start, early finish and total float for unfinished
   activities. "file" is what the exporting program stored, when it stored
   anything. A demo file's stored values come from the generator, not from P6. */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { openFile } = require('../src/checker/import.js');
const { calculate } = require('../src/checker/cpm.js');
const { isMilestone, isoDay, parseIsoDay } = require('../src/checker/model.js');
const { DEMOS, toXer } = require('../src/checker/demo.js');

const HOME = process.env.MPXJ_HOME || path.join(os.homedir(), '.local/opt/mpxj');
const args = process.argv.slice(2);
const list = args.includes('--list');
let files = args.filter(a => a !== '--list').map(f => path.resolve(f));

const java = path.join(HOME, 'jdk/bin/java');
if (!fs.existsSync(java) || !fs.existsSync(path.join(HOME, 'lib/mpxj.jar'))) {
  console.error(`MPXJ is not installed in ${HOME}. It needs jdk/ and lib/ (the jars from the mpxj package on PyPI).`);
  process.exit(2);
}

let scratch = null;
if (!files.length) {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'mpxj-check-'));
  files = DEMOS.flatMap(demo => demo.revisions.map(r => {
    const file = path.join(scratch, r.file);
    fs.writeFileSync(file, toXer(r.build()));
    return file;
  }));
}

/* MPXJ gives clock times. A finish at 00:00 belongs to the day before. */
const day = (text, finishing) => {
  if (!text) return null;
  const whole = parseIsoDay(text);
  return finishing && text.slice(11, 16) === '00:00' ? whole - 1 : whole;
};
const num = text => text === '' ? null : Number(text);
const show = (kind, value) => value === null ? 'blank' : kind === 'float' ? String(Math.round(value * 100) / 100) : isoDay(value);
const same = (kind, a, b) => kind === 'float' ? Math.abs(a - b) < 0.01 : a === b;

async function main() {
  const out = execFileSync(java, ['-cp', path.join(HOME, 'lib/*'), path.join(__dirname, 'mpxj/Dump.java'), ...files], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  const rows = out.split('\n').filter(Boolean).map(line => line.split('\t'));
  const totals = {};
  let broken = 0;

  for (const [f, file] of files.entries()) {
    const label = path.basename(file);
    const failure = rows.find(r => r[0] === 'ERROR' && Number(r[1]) === f);
    if (failure) { console.log(`${label}: MPXJ could not schedule it: ${failure[3]}`); broken += 1; continue; }
    const read = await openFile(fs.readFileSync(file), label);
    if (read.kind !== 'schedules') { console.log(`${label}: spreadsheets are not compared, they carry no calendar`); broken += 1; continue; }
    const theirs = new Map(rows.filter(r => r[0] === 'ROW' && Number(r[1]) === f).map(r => [r[4], r]));
    for (const schedule of read.schedules) {
      const ours = calculate(schedule);
      if (!ours.ok) { console.log(`${label}: our calculation did not run: ${ours.reason}`); broken += 1; continue; }
      const tally = {};
      const differences = [];
      let matched = 0;
      for (const a of schedule.activities) {
        if (a.status === 'done' || a.type === 'summary' || a.type === 'loe') continue;
        const row = theirs.get(String(a.uid));
        if (!row) continue;
        matched += 1;
        const [, , , , , fileStart, fileFinish, fileFloat, start, finish, float] = row;
        /* A milestone is one moment: a finish milestone closes a day, a start milestone opens one. */
        const ourFinish = a.type === 'start' ? Math.floor(ours.es[a.i] + 1e-9) : Math.ceil(ours.ef[a.i] - 1e-9) - 1;
        const ourStart = isMilestone(a) ? ourFinish : Math.floor(ours.es[a.i] + 1e-9);
        const values = {
          start: { ours: ourStart, mpxj: day(start), file: day(fileStart) },
          finish: { ours: ourFinish, mpxj: day(finish, true), file: day(fileFinish, true) },
          float: { ours: ours.float[a.i], mpxj: num(float), file: a.totalFloat ?? num(fileFloat) }
        };
        for (const [kind, v] of Object.entries(values)) {
          if (isMilestone(a) && kind === 'start') continue;
          for (const [left, right] of [['ours', 'mpxj'], ['ours', 'file'], ['mpxj', 'file']]) {
            if (v[left] === null || v[right] === null) continue;
            const key = `${kind} ${left}/${right}`;
            tally[key] = tally[key] || [0, 0];
            totals[key] = totals[key] || [0, 0];
            const agree = same(kind, v[left], v[right]);
            tally[key][agree ? 0 : 1] += 1;
            totals[key][agree ? 0 : 1] += 1;
            if (!agree && left === 'ours' && right === 'mpxj') differences.push(`  ${a.id || a.uid} ${kind}: ours ${show(kind, v.ours)}, MPXJ ${show(kind, v.mpxj)}, file ${show(kind, v.file)}`);
          }
        }
      }
      if (!matched) { console.log(`${label}: no activity matched between the two readers`); broken += 1; continue; }
      const bad = Object.entries(tally).filter(([k, [, d]]) => d && k.endsWith('ours/mpxj')).map(([k, [, d]]) => `${d} ${k.split(' ')[0]}`);
      console.log(`${label}: ${matched} unfinished activities, ${bad.length ? `differs from MPXJ on ${bad.join(', ')}` : 'agrees with MPXJ'}`);
      if (list) differences.forEach(d => console.log(d));
    }
  }

  console.log('\nAll files (agree / differ)');
  for (const key of Object.keys(totals).sort()) console.log(`  ${key.padEnd(20)} ${totals[key][0]} / ${totals[key][1]}`);
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
  process.exit(broken || Object.entries(totals).some(([k, [, d]]) => d && k.endsWith('ours/mpxj')) ? 1 : 0);
}

main().catch(error => { console.error(error.message); process.exit(2); });
