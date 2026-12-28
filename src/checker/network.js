/* What the network diagram draws and where. No DOM: a place is a column and a
   lane, and the screen turns those into pixels.

   Columns follow the logic, so every link runs from left to right. The longest
   path keeps the first lane to itself. A link that passes over a column gets a
   lane there too, so no line runs behind a box. Lines from one activity share
   that lane until they part. */
'use strict';

const { isCritical } = require('./compare.js');
const { loops } = require('./cpm.js');

/* More boxes than this cannot be read, and are slow to draw. */
const MOST = 400;
/* Activities with no link to the others are listed in rows of this many. */
const ACROSS = 6;

/* 'critical' takes the float from the file. 'path' takes the page's own path. */
function choose(schedule, path, view) {
  const { activities } = schedule;
  const onPath = new Set(path);
  const wanted = activities.filter(a => a.status !== 'done' && a.type !== 'summary' && a.type !== 'loe' && (view === 'path' ? onPath.has(a.i) : isCritical(a)));
  const begin = a => a.start ?? a.finish ?? Infinity;
  const first = (a, b) => onPath.has(b.i) - onPath.has(a.i) || (begin(a) === begin(b) ? a.i - b.i : begin(a) - begin(b));
  const kept = wanted.length > MOST ? wanted.slice().sort(first).slice(0, MOST) : wanted;
  return { shown: kept.map(a => a.i).sort((a, b) => a - b), total: wanted.length };
}

/* One line for each pair of activities, whatever number of links they have.
   Where the path runs through work that is not drawn, a line with no links
   (`gap`) joins its two ends and keeps them in order. */
function joined(schedule, shown, path) {
  const inside = new Set(shown);
  const next = new Map(path.slice(1).map((i, k) => [path[k], i]));
  const pairs = new Map();
  for (const link of schedule.links) {
    if (link.from === link.to || !inside.has(link.from) || !inside.has(link.to)) continue;
    const key = link.from + '>' + link.to;
    if (!pairs.has(key)) pairs.set(key, { from: link.from, to: link.to, links: [], path: next.get(link.from) === link.to, gap: false, loop: false, via: [] });
    pairs.get(key).links.push(link);
  }
  const drawn = path.filter(i => inside.has(i));
  drawn.slice(1).forEach((to, k) => {
    const key = drawn[k] + '>' + to;
    if (!pairs.has(key)) pairs.set(key, { from: drawn[k], to, links: [], path: true, gap: true, loop: false, via: [] });
  });
  return [...pairs.values()];
}

const listsOf = (shown, edges, side) => {
  const lists = new Map(shown.map(i => [i, []]));
  for (const e of edges) lists.get(e[side]).push(e);
  return lists;
};

/* The first activity of a loop that waits for nothing but itself. Work further
   on also waits, but it is not in the loop. */
function opening(shown, edges, placed) {
  const rest = shown.filter(i => !placed.has(i));
  const at = new Map(rest.map((i, k) => [i, k]));
  const links = edges.filter(e => !e.loop && at.has(e.from) && at.has(e.to)).map(e => ({ from: at.get(e.from), to: at.get(e.to) }));
  const group = new Map();
  loops({ activities: rest, links }).forEach((members, g) => members.forEach(k => group.set(k, g)));
  const held = new Set(links.filter(l => group.get(l.from) !== group.get(l.to)).map(l => group.get(l.to)));
  return rest.find((i, k) => group.has(k) && !held.has(group.get(k)));
}

/* The order of work. Where a loop leaves nothing free to go next, one of its
   activities goes anyway, and the links still pointing at it are marked. */
function sequence(shown, edges) {
  const before = listsOf(shown, edges, 'to');
  const after = listsOf(shown, edges, 'from');
  const waiting = new Map(shown.map(i => [i, before.get(i).length]));
  const placed = new Set();
  const ready = shown.filter(i => !waiting.get(i));
  const order = [];
  for (let head = 0; order.length < shown.length; head += 1) {
    if (head === ready.length) {
      const forced = opening(shown, edges, placed);
      for (const e of before.get(forced)) if (!placed.has(e.from)) e.loop = true;
      ready.push(forced);
    }
    const i = ready[head];
    placed.add(i);
    order.push(i);
    for (const e of after.get(i)) {
      if (e.loop) continue;
      waiting.set(e.to, waiting.get(e.to) - 1);
      if (!waiting.get(e.to) && !placed.has(e.to)) ready.push(e.to);
    }
  }
  return order;
}

/* Groups of activities joined by links, the one with the path first. */
function pieces(shown, edges, onPath) {
  const near = new Map(shown.map(i => [i, []]));
  for (const e of edges) { near.get(e.from).push(e.to); near.get(e.to).push(e.from); }
  const seen = new Set();
  const found = [];
  for (const root of shown) {
    if (seen.has(root)) continue;
    seen.add(root);
    const piece = [root];
    for (let head = 0; head < piece.length; head += 1) for (const j of near.get(piece[head])) if (!seen.has(j)) { seen.add(j); piece.push(j); }
    found.push(piece);
  }
  const score = piece => piece.filter(i => onPath.has(i)).length;
  return found.sort((a, b) => score(b) - score(a) || b.length - a.length);
}

function columnsOf(order, edges) {
  const forward = edges.filter(e => !e.loop);
  const before = listsOf(order, forward, 'to');
  const after = listsOf(order, forward, 'from');
  const column = new Map();
  for (const i of order) column.set(i, before.get(i).reduce((most, e) => Math.max(most, column.get(e.from) + 1), 0));
  /* Work with nothing before it moves next to the first thing it leads to. */
  for (const i of order) if (!before.get(i).length && after.get(i).length) column.set(i, Math.min(...after.get(i).map(e => column.get(e.to))) - 1);
  return column;
}

/* Fills one piece from left to right. Each box or passing line takes the free
   lane nearest to what leads into it, so lines stay short. */
function lanesOf(piece, edges, column, onPath) {
  const width = Math.max(...piece.map(i => column.get(i))) + 1;
  const boxes = Array.from({ length: width }, () => []);
  for (const i of piece) boxes[column.get(i)].push(i);
  const into = listsOf(piece, edges.filter(e => !e.loop), 'to');
  const lane = new Map();
  const at = e => e.via.length ? e.via[e.via.length - 1].lane : lane.get(e.from);
  const keepsFirst = piece.some(i => onPath.has(i));
  let passing = [];
  let lanes = 1;
  for (let c = 0; c < width; c += 1) {
    const items = [
      ...[...Map.groupBy(passing, e => e.from).values()].map(lines => ({ lines, want: at(lines[0]) })),
      ...boxes[c].filter(i => !onPath.has(i)).map(i => { const from = into.get(i).map(at); return { i, want: from.length ? from.reduce((sum, n) => sum + n, 0) / from.length : Infinity }; })
    ].sort((a, b) => a.want === b.want ? 0 : a.want - b.want);
    const taken = new Set(keepsFirst ? [0] : []);
    for (const i of boxes[c]) if (onPath.has(i)) lane.set(i, 0);
    const free = want => {
      const start = want === Infinity ? 0 : Math.round(want);
      for (let away = 0; ; away += 1) {
        if (start - away >= 0 && !taken.has(start - away)) return start - away;
        if (!taken.has(start + away)) return start + away;
      }
    };
    for (const item of items) {
      const n = free(item.want);
      taken.add(n);
      lanes = Math.max(lanes, n + 1);
      if (item.lines) for (const e of item.lines) e.via.push({ column: c, lane: n }); else lane.set(item.i, n);
    }
    /* What leaves this column for one further on than the next. */
    const here = new Set(boxes[c]);
    passing = [...passing, ...edges.filter(e => !e.loop && here.has(e.from))].filter(e => column.get(e.to) > c + 1);
  }
  return { lane, lanes, width };
}

function layout(schedule, shown, path) {
  const onPath = new Set(path);
  const edges = joined(schedule, shown, path);
  const order = sequence(shown, edges);
  const column = columnsOf(order, edges);
  const nodes = [];
  const alone = [];
  let top = 0;
  let columns = 0;
  for (const piece of pieces(shown, edges, onPath)) {
    if (piece.length === 1 && !onPath.has(piece[0])) { alone.push(piece[0]); continue; }
    const members = new Set(piece);
    const own = edges.filter(e => members.has(e.from));
    const { lane, lanes, width } = lanesOf(piece, own, column, onPath);
    for (const i of piece) nodes.push({ i, column: column.get(i), lane: top + lane.get(i), path: onPath.has(i) });
    for (const e of own) for (const p of e.via) p.lane += top;
    top += lanes;
    columns = Math.max(columns, width);
  }
  alone.sort((a, b) => a - b);
  alone.forEach((i, k) => nodes.push({ i, column: k % ACROSS, lane: top + Math.floor(k / ACROSS), path: false }));
  /* Reading order, which is also the order of the Tab key. */
  nodes.sort((a, b) => a.column - b.column || a.lane - b.lane);
  const inside = new Set(shown);
  return {
    nodes, edges, alone,
    missing: path.filter(i => !inside.has(i) && schedule.activities[i].status !== 'done').length,
    columns: Math.max(columns, Math.min(alone.length, ACROSS)),
    lanes: top + Math.ceil(alone.length / ACROSS)
  };
}

module.exports = { MOST, choose, layout };
