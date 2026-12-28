/* Which opened files are updates of one project, so that they share one review.
   No DOM. A group lasts until the reader closes everything, even with all of
   its files closed. */
'use strict';

const SHARED = 3;        /* activities two files must have in common */

function printOf(schedule) {
  const tasks = new Set();
  for (const a of schedule.activities) if (a.id || a.name) tasks.add(JSON.stringify([a.id, a.name]));
  const { id, name } = schedule.project;
  return { id: String(id || '').trim(), name: String(name || '').trim(), file: schedule.file || '', tasks };
}

/* At least SHARED activities, covering half of the smaller file or more. */
function overlaps(a, b) {
  const [small, large] = a.tasks.size <= b.tasks.size ? [a.tasks, b.tasks] : [b.tasks, a.tasks];
  let shared = 0;
  for (const task of small) if (large.has(task)) shared += 1;
  return shared >= SHARED && shared * 2 >= small.size;
}

const stated = (a, b) => Boolean((a.name && a.name === b.name) || (a.id && a.id === b.id));
/* A file too small to overlap still matches itself when it is opened again. */
const again = (a, b) => a.file === b.file && a.tasks.size === b.tasks.size && [...a.tasks].every(task => b.tasks.has(task));

/* Returns the key of the group this file belongs to, and the groups with the
   file added. The groups passed in are not changed. */
function assign(groups, schedule) {
  const print = printOf(schedule);
  const found = [stated, again, overlaps].reduce((hit, same) => hit || groups.find(g => g.files.some(f => same(f, print))), undefined);
  if (!found) {
    const key = groups.length + 1;
    return { key, groups: [...groups, { key, files: [print] }] };
  }
  return { key: found.key, groups: groups.map(g => g === found ? { ...g, files: [...g.files, print] } : g) };
}

/* What a review was written from. The same file opened again gives the same
   stamp, so updating its comments reopens nothing. */
const stamp = report => JSON.stringify([report.dataDate, report.findings.map(f => [f.check, f.i, f.evidence])]);

module.exports = { assign, stamp };
