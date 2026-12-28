/* Named views of the activity table: which columns show, how it is sorted,
   whether it is grouped, and the filters. The page keeps them only while it is
   open. A reader who wants them again saves them to a file. */
'use strict';

const { RULES } = require('./checks.js');

const FORMAT = 'yazeed.schedule-views';
const VERSION = 1;
const MOST = 50;
const LONGEST = { name: 60, text: 2000, file: 1000000 };
const COLUMNS = ['id', 'findings', 'totalFloat', 'duration', 'start', 'finish', 'status', 'baseFinish', 'baseStart', 'remaining', 'freeFloat', 'constraint', 'calendar', 'wbs'];
const SHOW = ['all', 'found', 'critical', 'negative', 'open', 'milestones'];
const CHECKS = new Set(['', ...RULES.map(r => r.key)]);

const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.length <= LONGEST.text;

/* A clean copy with nothing in it that this page does not know, or null. */
function read(source) {
  if (!plain(source) || typeof source.name !== 'string' || !plain(source.filter)) return null;
  const name = source.name.trim();
  const { show, check, wbs, q } = source.filter;
  const { sort, hidden } = source;
  if (!name || name.length > LONGEST.name || typeof source.grouped !== 'boolean') return null;
  if (!Array.isArray(hidden) || !hidden.every(key => COLUMNS.includes(key) && key !== 'id')) return null;
  if (sort !== null && !(plain(sort) && COLUMNS.includes(sort.key) && (sort.way === 1 || sort.way === -1))) return null;
  if (!SHOW.includes(show) || !CHECKS.has(check) || !text(wbs) || !text(q)) return null;
  return { name, hidden: COLUMNS.filter(key => hidden.includes(key)), grouped: source.grouped, sort: sort && { key: sort.key, way: sort.way }, filter: { show, check, wbs, q } };
}

/* A view with a name already in use takes the place of the old one. null when
   the view is not usable or the list is full. */
function put(list, view) {
  const clean = read(view);
  if (!clean) return null;
  const at = list.findIndex(v => v.name === clean.name);
  if (at >= 0) return list.map((v, k) => k === at ? clean : v);
  return list.length < MOST ? [...list, clean] : null;
}

const save = list => `${JSON.stringify({ format: FORMAT, version: VERSION, views: list }, null, 1)}\n`;

/* The views in a saved file, or null when it is not one. */
function load(source) {
  if (typeof source !== 'string' || source.length > LONGEST.file) return null;
  let file;
  try { file = JSON.parse(source.replace(/^\ufeff/, '')); } catch { return null; }
  if (!plain(file) || file.format !== FORMAT || file.version !== VERSION || !Array.isArray(file.views) || !file.views.length || file.views.length > MOST) return null;
  return file.views.reduce((list, view) => list && put(list, view), []);
}

module.exports = { COLUMNS, SHOW, MOST, LONGEST, put, save, load };
