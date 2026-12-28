/* Measures the schedule checker on made-up networks of growing size.

   node tests/checker-bench.js            sizes 1000 10000 50000 100000
   node tests/checker-bench.js 2000 8000  any sizes

   Each size is run three times, and each run is a fresh child process, so
   the memory figures are not carried over from an earlier size. A run
   generates a connected Primavera .xer text of N activities and a second
   revision of it (every seventh duration grows by a day), reads both, then
   times reading the first, the checks (checks.js) and the comparison
   (compare.js). The table prints the median of the three runs.

   This script is not part of tests/run.js. It is run by hand. */
'use strict';

const os = require('os');
const { spawnSync } = require('child_process');
const { readXer } = require('../src/checker/primavera.js');
const { inspect } = require('../src/checker/checks.js');
const { compare } = require('../src/checker/compare.js');

const DEFAULT_SIZES = [1000, 10000, 50000, 100000];
const RUNS = 3;
const MB = 1024 * 1024;

/* A made-up .xer, connected end to end, with a few second links that skip
   one activity. Every link runs forward, so the network has no circles. */
const TASK_FIELDS = ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'complete_pct_type', 'phys_complete_pct', 'task_type',
  'status_code', 'task_code', 'task_name', 'total_float_hr_cnt', 'free_float_hr_cnt', 'remain_drtn_hr_cnt', 'target_drtn_hr_cnt',
  'act_start_date', 'act_end_date', 'early_start_date', 'early_end_date', 'cstr_type', 'cstr_date', 'driving_path_flag'];
const PRED_FIELDS = ['task_pred_id', 'task_id', 'pred_task_id', 'proj_id', 'pred_proj_id', 'pred_type', 'lag_hr_cnt'];

function xerText(n, revised) {
  const out = [
    'ERMHDR\t19.12\t2026-12-28\tProject\tbench\tBench\tdbx\tProject Management\tSAR',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tplan_end_date\tlast_recalc_date',
    '%R\t1\tBENCH\t1\t2026-01-05 08:00\t2029-01-05 17:00\t2026-12-28 08:00',
    '%T\tCALENDAR',
    '%F\tclndr_id\tdefault_flag\tclndr_name\tclndr_type\tday_hr_cnt\tweek_hr_cnt\tbase_clndr_id\tclndr_data',
    '%R\t1\tY\tFive day\tCA_Base\t8\t40\t\t',
    '%T\tTASK',
    '%F\t' + TASK_FIELDS.join('\t')
  ];
  for (let i = 1; i <= n; i += 1) {
    const grown = revised && i % 7 === 0 ? 8 : 0;
    const hours = 8 * (1 + ((i * 7) % 20)) + grown;
    const started = i % 10 === 0;
    const row = {
      task_id: i, proj_id: 1, wbs_id: 1, clndr_id: 1, complete_pct_type: 'CP_Drtn', phys_complete_pct: '', task_type: 'TT_Task',
      status_code: started ? 'TK_Active' : 'TK_NotStart', task_code: 'A' + i, task_name: 'Activity ' + i,
      total_float_hr_cnt: 0, free_float_hr_cnt: 0, remain_drtn_hr_cnt: started ? hours / 2 : hours, target_drtn_hr_cnt: hours,
      act_start_date: started ? '2026-12-20 08:00' : '', act_end_date: '', early_start_date: '', early_end_date: '',
      cstr_type: '', cstr_date: '', driving_path_flag: 'N'
    };
    out.push('%R\t' + TASK_FIELDS.map(f => row[f]).join('\t'));
  }
  out.push('%T\tTASKPRED', '%F\t' + PRED_FIELDS.join('\t'));
  let link = 0;
  for (let i = 2; i <= n; i += 1) {
    link += 1;
    out.push('%R\t' + [link, i, i - 1, 1, 1, 'PR_FS', 0].join('\t'));
    if (i % 5 === 0 && i > 3) {
      link += 1;
      out.push('%R\t' + [link, i, i - 3, 1, 1, 'PR_SS', 8].join('\t'));
    }
  }
  out.push('%E');
  return out.join('\n') + '\n';
}

function runChild(n) {
  const base = xerText(n, false);
  const next = xerText(n, true);
  const sample = () => process.memoryUsage().heapUsed;
  /* Heap in use after a collection, sampled at each phase end. */
  let heapPeak = 0;
  const note = () => { global.gc(); heapPeak = Math.max(heapPeak, sample()); };

  let t = process.hrtime.bigint();
  const [a] = readXer(base);
  const readMs = Number(process.hrtime.bigint() - t) / 1e6;
  note();

  t = process.hrtime.bigint();
  const report = inspect(a);
  const inspectMs = Number(process.hrtime.bigint() - t) / 1e6;
  note();

  const [b] = readXer(next);
  note();
  t = process.hrtime.bigint();
  const diff = compare(a, b, {});
  const compareMs = Number(process.hrtime.bigint() - t) / 1e6;
  note();

  const rssPeak = process.resourceUsage().maxRSS / 1024;
  process.stdout.write(JSON.stringify({
    n, readMs, inspectMs, compareMs, rssPeakMB: rssPeak, heapPeakMB: heapPeak / MB,
    activities: a.activities.length, links: a.links.length, cpmOk: report.cpm.ok,
    changed: diff.changes ? diff.changes.length : null
  }) + '\n');
}

const median = list => {
  const sorted = [...list].sort((x, y) => x - y);
  return sorted[Math.floor(sorted.length / 2)];
};

function runParent(sizes) {
  const rows = [];
  for (const n of sizes) {
    const runs = [];
    for (let k = 0; k < RUNS; k += 1) {
      const child = spawnSync(process.execPath, ['--expose-gc', __filename, '--child', String(n)],
        { encoding: 'utf8', maxBuffer: 1 << 20 });
      if (child.status !== 0) {
        console.error(`size ${n}, run ${k + 1} failed:\n${(child.stderr || '').slice(0, 800)}`);
        process.exitCode = 1;
        return;
      }
      runs.push(JSON.parse(child.stdout.trim().split('\n').pop()));
    }
    rows.push({
      n,
      readMs: median(runs.map(r => r.readMs)),
      inspectMs: median(runs.map(r => r.inspectMs)),
      compareMs: median(runs.map(r => r.compareMs)),
      rssPeakMB: median(runs.map(r => r.rssPeakMB)),
      heapPeakMB: median(runs.map(r => r.heapPeakMB)),
      activities: runs[0].activities,
      links: runs[0].links,
      cpmOk: runs.every(r => r.cpmOk)
    });
    console.error(`size ${n}: done`);
  }
  const fix = (x, d) => x.toFixed(d);
  const header = ['activities', 'read ms', 'inspect ms', 'compare ms', 'peak RSS MB', 'heap MB'];
  const body = rows.map(r => [String(r.activities), fix(r.readMs, 1), fix(r.inspectMs, 1), fix(r.compareMs, 1), fix(r.rssPeakMB, 1), fix(r.heapPeakMB, 1)]);
  const widths = header.map((h, i) => Math.max(h.length, ...body.map(row => row[i].length)));
  const line = cells => cells.map((c, i) => (i === 0 ? c.padStart(widths[i]) : c.padStart(widths[i]))).join('  ');
  console.log(`node ${process.version}`);
  console.log(`cpu ${os.cpus()[0].model}`);
  console.log(`median of ${RUNS} runs, each in a fresh process; sizes are activities in the .xer`);
  console.log('');
  console.log(line(header));
  console.log(line(widths.map(w => '-'.repeat(w))));
  body.forEach(row => console.log(line(row)));
  console.log('');
  console.log('read: readXer on the first revision. inspect: checks.js inspect. compare: compare.js against a second revision (read before timing).');
  console.log('peak RSS: process high-water mark (resourceUsage maxRSS), including the generated input text.');
  console.log('heap MB: heapUsed after a collection at each phase end, the highest of those; not a continuous peak.');
  if (rows.some(r => !r.cpmOk)) console.log('note: the path calculation reported not ok for at least one size; its timings are still listed.');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args[0] === '--child') {
    runChild(Number(args[1]));
  } else {
    const sizes = args.length ? args.map(Number) : DEFAULT_SIZES;
    if (sizes.some(n => !Number.isInteger(n) || n < 1)) {
      console.error('Usage: node tests/checker-bench.js [sizes...]   (whole numbers, e.g. 1000 10000)');
      process.exitCode = 2;
    } else {
      runParent(sizes);
    }
  }
}
