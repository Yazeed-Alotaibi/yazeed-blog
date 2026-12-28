/* Activities grouped by WBS. `tree` is built once for a set of rows; `flatten`
   turns it into the lines a table shows. A row is { a: activity, found: [] }. */
'use strict';

const node = (key, name, depth) => ({ head: true, key, name, depth, count: 0, found: 0, low: null, start: null, finish: null, children: new Map() });
/* A WBS name may hold any mark a person can type, so join with one that cannot be typed. */
const keyOf = path => path.join('\u0001');
const least = (x, y) => x === null ? y : y === null ? x : Math.min(x, y);
const most = (x, y) => x === null ? y : y === null ? x : Math.max(x, y);

function add(group, { a, found }) {
  group.count += 1;
  if (found.length) group.found += 1;
  if (a.status !== 'done') group.low = least(group.low, a.totalFloat);
  group.start = least(group.start, a.start);
  group.finish = most(group.finish, a.finish);
}

/* Areas keep the order in which the file first names them. Work with no WBS
   goes under a heading with an empty name. */
function tree(rows) {
  const root = node('', '', -1);
  for (const row of rows) {
    const path = row.a.wbs.length ? row.a.wbs : [''];
    let at = root;
    path.forEach((name, depth) => {
      if (!at.children.has(name)) at.children.set(name, node(keyOf(path.slice(0, depth + 1)), name, depth));
      at = at.children.get(name);
      add(at, row);
    });
  }
  return root;
}

const keysOf = group => [...group.children.values()].flatMap(child => [child.key, ...keysOf(child)]);

/* `sorted` holds the same rows in the order chosen for the table. */
function flatten(root, sorted, closed) {
  const own = new Map();
  for (const row of sorted) {
    const key = keyOf(row.a.wbs);
    if (own.has(key)) own.get(key).push(row); else own.set(key, [row]);
  }
  const out = [];
  const walk = group => {
    for (const child of group.children.values()) {
      out.push(child);
      if (closed.has(child.key)) continue;
      for (const row of own.get(child.key) || []) out.push({ head: false, row, depth: child.depth + 1 });
      walk(child);
    }
  };
  walk(root);
  return out;
}

module.exports = { tree, flatten, keysOf };
