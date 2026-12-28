/* Spreadsheets: bytes of a .csv or .xlsx in, a schedule out. Column names are
   matched to fields first, and the page lets the reader correct the match. */
'use strict';

const { LIMITS, fail, count, makeActivity, makeSchedule, makeCalendar } = require('./model.js');

const DAYS_PER_WEEK = 5;
const DAYS_PER_MONTH = 20;
const DAY = 86400000;

/* ── csv ───────────────────────────────────────────────────────── */

function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function delimiterOf(text) {
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const c of text.slice(0, 20000)) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === '\n') { if (counts[','] + counts[';'] + counts['\t']) break; }
    else if (!quoted && c in counts) counts[c] += 1;
  }
  return Object.keys(counts).reduce((best, c) => counts[c] > counts[best] ? c : best, ',');
}

function parseCsv(text) {
  const delimiter = delimiterOf(text);
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  const endCell = () => {
    row.push(cell); cell = ''; closed = false;
    if (row.length > LIMITS.columns) fail(`This file has more than ${LIMITS.columns} columns. Export only the columns the checks need.`);
  };
  const endRow = () => {
    endCell(); rows.push(row); row = [];
    if (rows.length > LIMITS.rows + 20) fail(tooManyRows());
  };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i += 1; }
      else { quoted = false; closed = true; }
    } else if (c === delimiter) endCell();
    else if (c === '\n') endRow();
    else if (c === '\r') { if (text[i + 1] !== '\n') endRow(); }
    else if (c === '"' && !cell && !closed) quoted = true;
    else if (closed) fail(`Row ${rows.length + 1} has text after a closing quote mark. Save the file as CSV again, or use .xlsx.`);
    else cell += c;
  }
  if (quoted) fail('A quote mark is opened and never closed in this CSV. Save the file as CSV again, or use .xlsx.');
  if (cell || row.length) endRow();
  return rows;
}

const tooManyRows = () => `This file has more than ${LIMITS.rows.toLocaleString('en')} rows. Split it by phase or area and check each part.`;

/* ── xlsx ──────────────────────────────────────────────────────── */

const damaged = () => fail('This Excel file is damaged or incomplete. Open it in Excel, save it again and retry.');

function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  const floor = Math.max(0, end - 65535);
  while (end >= floor && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < floor) damaged();
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries = new Map();
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) damaged();
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    entries.set(name.replace(/^\//, ''), {
      flags: view.getUint16(at + 8, true),
      method: view.getUint16(at + 10, true),
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true)
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return { view, entries };
}

async function zipText(bytes, zip, name) {
  const entry = zip.entries.get(name);
  if (!entry) return null;
  if (entry.flags & 1) fail('This Excel file is password-protected. Save a copy without a password and retry.');
  if (entry.offset + 30 > bytes.length) damaged();
  const start = entry.offset + 30 + zip.view.getUint16(entry.offset + 26, true) + zip.view.getUint16(entry.offset + 28, true);
  const packed = bytes.subarray(start, start + entry.packed);
  if (packed.length !== entry.packed) damaged();
  if (entry.method === 0) return new TextDecoder().decode(packed);
  if (entry.method !== 8) damaged();
  /* Count what actually comes out. The size in the header is only a claim. */
  const decoder = new TextDecoder();
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  let total = 0;
  let text = '';
  for (;;) {
    let step;
    try { step = await reader.read(); } catch { damaged(); }
    if (step.done) break;
    total += step.value.length;
    if (total > LIMITS.partBytes) {
      await reader.cancel();
      fail('This Excel file unpacks to more data than a browser tab should hold. Export only the columns the checks need.');
    }
    text += decoder.decode(step.value, { stream: true });
  }
  return text + decoder.decode();
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = text => text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
  if (name) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : all;
  const code = parseInt(hex || dec, hex ? 16 : 10);
  return code <= 0x10ffff ? String.fromCodePoint(code) : '';
});
const attribute = (tag, name) => {
  const hit = new RegExp(`(?:^|\\s)(?:\\w+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return hit ? unescapeXml(hit[1] ?? hit[2]) : null;
};
const plainText = xml => [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '')
  .matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => unescapeXml(m[1])).join('');

function columnIndex(ref) {
  let n = 0;
  for (const c of ref) {
    const code = c.charCodeAt(0);
    if (code < 65 || code > 90) break;
    n = n * 26 + code - 64;
  }
  return n - 1;
}

function sheetRows(xml, strings) {
  const rows = [];
  for (const m of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const number = Number(attribute(m[1], 'r')) || rows.length + 1;
    if (number > LIMITS.rows + 20) {
      /* Formatting can reach far below the data. Only real cells count. */
      if (/<(?:\w+:)?(?:v|t)\b/.test(m[2] || '')) fail(tooManyRows());
      continue;
    }
    while (rows.length < number) rows.push([]);
    const row = rows[number - 1];
    for (const c of (m[2] || '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = attribute(c[1], 'r');
      const column = ref ? columnIndex(ref) : row.length;
      if (column < 0 || column >= LIMITS.columns) continue;
      const type = attribute(c[1], 't');
      const raw = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(c[2] || '')?.[1];
      let value = '';
      if (type === 'inlineStr') value = plainText(c[2] || '');
      else if (raw === undefined || !raw.trim() || type === 'e') value = '';
      else if (type === 's') value = strings[Number(raw)] ?? '';
      else if (type === 'str' || type === 'd') value = unescapeXml(raw);
      else if (type === 'b') value = raw === '1' ? 'Yes' : 'No';
      else value = Number(raw);
      while (row.length < column) row.push('');
      row[column] = value;
    }
  }
  return rows;
}

const zipPath = target => {
  const raw = target.startsWith('/') ? target.slice(1) : 'xl/' + target;
  const parts = [];
  for (const part of raw.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
};

async function readXlsx(bytes) {
  const zip = zipEntries(bytes);
  const workbook = await zipText(bytes, zip, 'xl/workbook.xml');
  const relations = await zipText(bytes, zip, 'xl/_rels/workbook.xml.rels');
  if (!workbook || !relations) fail('This file is not an Excel workbook. Save the schedule as .xlsx or .csv.');
  const targets = new Map([...relations.matchAll(/<(?:\w+:)?Relationship\b([^>]*)>/g)]
    .map(m => [attribute(m[1], 'Id'), attribute(m[1], 'Target') || '']));
  const shared = await zipText(bytes, zip, 'xl/sharedStrings.xml');
  const strings = shared
    ? [...shared.matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map(m => plainText(m[1] || ''))
    : [];
  const date1904 = /^(?:1|true)$/.test(attribute(/<(?:\w+:)?workbookPr\b([^>]*)>/.exec(workbook)?.[1] || '', 'date1904') || '');
  const sheets = [...workbook.matchAll(/<(?:\w+:)?sheet\b([^>]*)>/g)].slice(0, LIMITS.sheets);
  let best = null;
  for (const [, tag] of sheets) {
    const target = targets.get(attribute(tag, 'id')) || '';
    const path = zipPath(target);
    const xml = await zipText(bytes, zip, path);
    if (!xml) continue;
    const rows = sheetRows(xml, strings);
    const score = findHeader(rows).score;
    if (!best || score > best.score) best = { rows, score, sheet: attribute(tag, 'name') || '' };
  }
  if (!best) fail('No worksheet was found in this Excel file.');
  return { rows: best.rows, sheet: best.sheet, sheets: sheets.length, date1904 };
}

/* ── columns ─────────────────────────────────────────────────────── */

const FIELDS = [
  { key: 'id', label: 'Activity ID', names: ['id', 'activity id', 'task id', 'activity code', 'activity no'] },
  { key: 'name', label: 'Activity name', names: ['task name', 'activity name', 'name', 'task', 'activity', 'description', 'activity description', 'task description'] },
  { key: 'wbs', label: 'WBS', names: ['wbs', 'wbs code', 'wbs name', 'wbs path', 'outline number'] },
  { key: 'type', label: 'Activity type', names: ['activity type', 'type', 'task type'] },
  { key: 'duration', label: 'Duration', names: ['original duration', 'duration', 'planned duration', 'od', 'duration weeks', 'duration hours', 'duration days', 'at completion duration'] },
  { key: 'remaining', label: 'Remaining duration', names: ['remaining duration', 'rd', 'remaining'] },
  { key: 'start', label: 'Start', names: ['start', 'start date', 'early start', 'current start', 'forecast start'] },
  { key: 'finish', label: 'Finish', names: ['finish', 'finish date', 'early finish', 'end', 'end date', 'current finish', 'forecast finish'] },
  { key: 'actualStart', label: 'Actual start', names: ['actual start', 'actual start date', 'started'] },
  { key: 'actualFinish', label: 'Actual finish', names: ['actual finish', 'actual finish date', 'actual end', 'finished'] },
  { key: 'baseStart', label: 'Baseline start', names: ['baseline start', 'bl start', 'bl project start', 'planned start'] },
  { key: 'baseFinish', label: 'Baseline finish', names: ['baseline finish', 'bl finish', 'bl project finish', 'planned finish'] },
  { key: 'predecessors', label: 'Predecessors', names: ['predecessor details', 'predecessors', 'predecessor', 'pred', 'preds'] },
  { key: 'successors', label: 'Successors', names: ['successor details', 'successors', 'successor', 'succ', 'succs'] },
  { key: 'totalFloat', label: 'Total float', names: ['total float', 'total slack', 'tf', 'float', 'slack'] },
  { key: 'freeFloat', label: 'Free float', names: ['free float', 'free slack', 'ff'] },
  { key: 'constraint', label: 'Constraint type', names: ['constraint type', 'primary constraint', 'constraint'] },
  { key: 'constraintDate', label: 'Constraint date', names: ['constraint date', 'primary constraint date'] },
  { key: 'percent', label: 'Percent complete', names: ['complete', 'percent complete', 'activity complete', 'physical complete', 'duration complete', 'progress'] },
  { key: 'status', label: 'Status', names: ['activity status', 'status', 'task status'] },
  { key: 'resources', label: 'Resources', names: ['resources', 'resource names', 'resource ids', 'resource'] },
  { key: 'calendar', label: 'Calendar', names: ['calendar', 'task calendar', 'calendar name'] },
  { key: 'summary', label: 'Summary row', names: ['summary', 'is summary', 'summary task'] },
  { key: 'milestone', label: 'Milestone', names: ['milestone', 'is milestone'] },
  { key: 'outline', label: 'Outline level', names: ['outline level', 'level'] }
];
const NEEDED = ['id', 'name'];

const text = value => value === null || value === undefined ? '' : String(value).replace(/\s+/g, ' ').trim();
/* "(*)Total Float(d)" and "Total_Float" are both "total float". */
const plainHeader = value => text(value).toLowerCase().replace(/\([^)]*\)/g, ' ')
  .replace(/[_%*.:#]/g, ' ').replace(/\s+/g, ' ').trim();

function matchColumns(header) {
  const names = header.map(plainHeader);
  const columns = {};
  const taken = new Set();
  for (const field of FIELDS) {
    columns[field.key] = -1;
    for (const name of field.names) {
      const at = names.findIndex((n, i) => n === name && !taken.has(i));
      if (at >= 0) { columns[field.key] = at; taken.add(at); break; }
    }
  }
  return columns;
}

/* The header is the row in the first 20 that names the most known columns. */
function findHeader(rows) {
  let best = { index: 0, score: 0 };
  for (let i = 0; i < Math.min(rows.length, 20); i += 1) {
    const score = Object.values(matchColumns(rows[i])).filter(at => at >= 0).length;
    if (score > best.score) best = { index: i, score };
  }
  return best;
}

/* ── values ──────────────────────────────────────────────────────── */

const UNITS = [
  [/^(?:m|min|mins|minutes?)$/, (n, h) => n / 60 / h],
  [/^(?:h|hr|hrs|hours?)$/, (n, h) => n / h],
  [/^(?:d|dy|dys|days?)$/, n => n],
  [/^(?:w|wk|wks|weeks?)$/, n => n * DAYS_PER_WEEK],
  [/^(?:mo|mon|mons|months?)$/, n => n * DAYS_PER_MONTH]
];

/* Working days, or null when blank, or NaN when the cell cannot be read. */
function toDays(value, hoursPerDay, headerUnit) {
  if (typeof value === 'number') value = String(value);
  let source = text(value).toLowerCase().replace(/[\u2212\u2013]/g, '-').replace(/\?$/, '').trim();
  if (!source || source === 'na' || source === 'n/a') return null;
  /* Accounting style: (4) is minus four. */
  source = source.replace(/^\((\d[^()]*)\)$/, '-$1');
  if (/^-?\d{1,3}(?:,\d{3})+(?!\d)/.test(source)) source = source.replace(/,/g, '');
  /* 1.250,5 can only be one thousand, written with a decimal comma. */
  else if (/^-?\d{1,3}(?:\.\d{3})+,\d/.test(source)) source = source.replace(/\./g, '').replace(',', '.');
  else source = source.replace(',', '.');
  const hit = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z]*)\.?$/.exec(source);
  if (!hit) return NaN;
  const amount = Number(hit[1]);
  let unit = hit[2] || headerUnit || 'd';
  let scale = 1;
  if (/^e(?:m|h|d|w)/.test(unit)) {
    /* Elapsed units run around the clock, seven days a week. */
    unit = unit.slice(1);
    scale = DAYS_PER_WEEK / 7;
    if (/^h/.test(unit)) return amount / 24 * scale;
    if (/^mi?n?s?$/.test(unit)) return amount / 1440 * scale;
    if (/^w/.test(unit)) return amount * 7 * scale;
    if (/^mo/.test(unit)) return amount * 30 * scale;
  }
  const rule = UNITS.find(([pattern]) => pattern.test(unit));
  return rule ? rule[1](amount, hoursPerDay) * scale : NaN;
}

const headerUnit = label => {
  const unit = /\b(minutes?|mins?|min|m|h|hrs?|hours|w|wks?|weeks|months)\b/i.exec(text(label))?.[1];
  return unit ? unit.toLowerCase() : 'd';
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const utcDay = (y, m, d) => {
  if (y < 100) y += 2000;
  const time = Date.UTC(y, m - 1, d);
  const back = new Date(time);
  return y > 1900 && back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? time / DAY : NaN;
};

/* Pull the numbers out without deciding the order, so one column can vote. */
function dateParts(value) {
  const source = text(value).toLowerCase();
  let m = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(source);
  if (m) return { y: +m[1], m: +m[2], d: +m[3] };
  m = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(source);
  if (m) return { a: +m[1], b: +m[2], y: +m[3] };
  m = /(\d{1,2})[-\s.]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-\s.,']*(\d{4}|\d{2})(?!\d)/.exec(source);
  if (m) return { d: +m[1], m: MONTHS.indexOf(m[2]) + 1, y: +m[3] };
  m = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-\s.]*(\d{1,2})(?:st|nd|rd|th)?[-\s.,']+(\d{4}|\d{2})(?!\d)/.exec(source);
  if (m) return { d: +m[2], m: MONTHS.indexOf(m[1]) + 1, y: +m[3] };
  return null;
}

function dateOrder(values) {
  let day = false;
  let month = false;
  let unclear = 0;
  for (const value of values) {
    const p = typeof value === 'number' ? null : dateParts(value);
    if (!p || p.a === undefined) continue;
    if (p.a > 12) day = true;
    else if (p.b > 12) month = true;
    else if (p.a !== p.b) unclear += 1;
  }
  return { order: month && !day ? 'month' : 'day', mixed: day && month, guessed: !day && !month && unclear > 0 };
}

/* Whole days since 1970, null when blank, NaN when unreadable. */
function toDay(value, order, date1904) {
  if (typeof value === 'number' || /^\d{5}(?:\.\d+)?$/.test(text(value))) {
    const serial = Number(value);
    if (!Number.isFinite(serial) || serial < 1) return NaN;
    const day = Math.floor(serial) + (date1904 ? 1462 : 0) - 25569;
    return day > 2932896 ? NaN : day;
  }
  const source = text(value);
  if (!source || /^(?:na|n\/a|-+)$/i.test(source)) return null;
  const p = dateParts(source);
  if (!p) return NaN;
  if (p.a === undefined) return utcDay(p.y, p.m, p.d);
  return order === 'month' ? utcDay(p.y, p.a, p.b) : utcDay(p.y, p.b, p.a);
}


/* "12FS+3 days", "A1010: FS 5" and "A1010" all name one activity. A lag given
   as a percentage or in unknown units comes back as null, never as zero. */
function parseLink(token, ids, hoursPerDay) {
  const source = text(token);
  if (ids.has(source)) return { id: source, type: 'FS', lag: 0, bare: true };
  let m = /^(.+?)\s*:?\s*(FS|SS|FF|SF)\s*([+-]?\s*\d.*)?$/i.exec(source);
  if (m && ids.has(m[1])) {
    const lag = m[3] ? toDays(m[3].replace(/\s+/g, ''), hoursPerDay) : 0;
    return { id: m[1], type: m[2].toUpperCase(), lag: Number.isNaN(lag) ? null : lag };
  }
  m = /^(.+?)\s*:\s*([+-]?\s*\d.*)$/.exec(source);
  if (m && ids.has(m[1])) {
    const lag = toDays(m[2].replace(/\s+/g, ''), hoursPerDay);
    return { id: m[1], type: 'FS', lag: Number.isNaN(lag) ? null : lag };
  }
  m = /^(.+?)\s*([+-]\s*\d.*)$/.exec(source);
  if (m && ids.has(m[1])) {
    const lag = toDays(m[2].replace(/\s+/g, ''), hoursPerDay);
    return { id: m[1], type: 'FS', lag: Number.isNaN(lag) ? null : lag };
  }
  return null;
}
/* Split before tidying the spaces, which would join one line to the next. */
const linkTokens = value => String(value ?? '').split(/[,;\r\n]/).map(text).filter(Boolean);

const CONSTRAINT_NAMES = [
  [/^(?:none|as soon as possible|asap)$/, 'asap'], [/^(?:as late as possible|alap)$/, 'alap'],
  [/^(?:must start on|mso|start on)$/, 'so'], [/^(?:must finish on|mfo|finish on)$/, 'fo'],
  [/^mandatory start$/, 'ms'], [/^mandatory finish$/, 'mf'],
  [/^(?:start no earlier than|start on or after|snet)$/, 'snet'], [/^(?:finish no earlier than|finish on or after|fnet)$/, 'fnet'],
  [/^(?:start no later than|start on or before|snlt)$/, 'snlt'], [/^(?:finish no later than|finish on or before|fnlt)$/, 'fnlt']
];
const TYPE_NAMES = [
  [/level of effort|^loe$|hammock/, 'loe'], [/^start milestone$/, 'start'], [/milestone/, 'finish'], [/wbs summary|^summary$/, 'summary']
];
const lookup = (list, value) => { const hit = list.find(([pattern]) => pattern.test(value)); return hit ? hit[1] : undefined; };

const some = (list, most = 3) => list.slice(0, most).map(s => s.length > 40 ? s.slice(0, 39) + '…' : s).join(', ') + (list.length > most ? ', …' : '');
const rowList = list => {
  const rows = [...new Set(list)];
  return (rows.length === 1 ? 'row ' : 'rows ') + some(rows.map(String));
};

const TABLE_DEFAULTS = { hoursPerDay: 8, order: 'auto', dataDate: null };

/* table: { rows, header, date1904 } and columns from matchColumns. */
function fromTable(table, columns, settings = {}) {
  const options = { ...TABLE_DEFAULTS, ...settings };
  const header = table.rows[table.header] || [];
  const has = key => columns[key] >= 0;
  const notes = [];
  if (!NEEDED.some(has)) fail('Choose the column that holds the activity ID or the activity name.');

  let unnamed = 0;
  const lines = [];
  table.rows.slice(table.header + 1).forEach((cells, i) => {
    if (!cells.some(c => text(c))) return;
    const cell = key => has(key) ? cells[columns[key]] ?? '' : '';
    if (has('name') && !text(cell('name'))) { unnamed += 1; return; }
    lines.push({ row: table.header + i + 2, cell });
  });
  if (!lines.length) fail('No activities were found under the column names. Check which columns are selected.');
  if (lines.length > LIMITS.rows) fail(tooManyRows());
  if (unnamed) notes.push(`${count(unnamed, 'row')} without an activity name ${unnamed === 1 ? 'was' : 'were'} skipped.`);

  const vote = dateOrder(lines.flatMap(l => ['start', 'finish', 'actualStart', 'actualFinish', 'baseStart', 'baseFinish'].map(l.cell)));
  const order = options.order === 'auto' ? vote.order : options.order;
  if (options.order === 'auto' && vote.guessed) notes.push('Dates such as 03/04/2026 were read as day first. Change “Date order” if your file puts the month first.');
  if (vote.mixed) notes.push('Some dates put the day first and others the month first. Check the dates in your file.');

  const unread = { date: [], number: [], constraint: new Set(), lag: [], link: new Set() };
  const day = (line, key) => {
    const value = toDay(line.cell(key), order, table.date1904);
    if (Number.isNaN(value)) { unread.date.push(line.row); return null; }
    return value;
  };
  const amount = (line, key) => {
    const value = toDays(line.cell(key), options.hoursPerDay, headerUnit(header[columns[key]]));
    if (Number.isNaN(value)) { unread.number.push(line.row); return null; }
    return value;
  };
  const yes = value => /^(?:yes|y|true|1)$/i.test(text(value));
  const levelOf = line => Number(text(line.cell('outline')) || NaN);
  /* Excel stores 45% as 0.45. Treat the column as fractions only if all of it is. */
  const fraction = has('percent') && lines.every(l => { const v = l.cell('percent'); return text(v) === '' || (typeof v === 'number' && v >= 0 && v <= 1); });

  const trail = [];
  const activities = lines.map((line, i) => {
    const typeText = text(line.cell('type')).toLowerCase();
    const level = levelOf(line);
    const summary = has('summary') ? yes(line.cell('summary')) : has('outline') && i + 1 < lines.length && levelOf(lines[i + 1]) > level;
    const duration = amount(line, 'duration');
    const actualStart = day(line, 'actualStart');
    const actualFinish = day(line, 'actualFinish');
    let percent = text(line.cell('percent')) === '' ? null : parseFloat(text(line.cell('percent')));
    if (Number.isNaN(percent)) percent = null;
    if (percent !== null && fraction) percent *= 100;
    const statusText = text(line.cell('status')).toLowerCase();
    const done = actualFinish !== null || percent === 100 || /^(?:completed?|finished|done)$/.test(statusText);
    const active = actualStart !== null || percent > 0 || /^in progress$/.test(statusText);
    let type = lookup(TYPE_NAMES, typeText) || 'task';
    if (summary) type = 'summary';
    else if (type === 'task' && has('milestone') && yes(line.cell('milestone'))) type = 'finish';
    const name = text(line.cell('name')) || text(line.cell('id'));
    if (summary) {
      if (Number.isNaN(level)) trail.length = 0; else trail.length = Math.max(0, Math.min(trail.length, level - 1));
      trail.push(name);
    } else if (!Number.isNaN(level)) trail.length = Math.min(trail.length, Math.max(0, level - 1));
    const constraints = [];
    let unreadConstraint = null;
    const shown = text(line.cell('constraint'));
    if (shown) {
      const kind = lookup(CONSTRAINT_NAMES, shown.toLowerCase().replace(/[-_]/g, ' '));
      unreadConstraint = kind === undefined;
      if (kind === undefined) unread.constraint.add(shown);
      else if (kind !== 'asap') constraints.push({ type: kind, date: day(line, 'constraintDate') });
    }
    const resources = has('resources') ? linkTokens(line.cell('resources')).length : null;
    const remaining = has('remaining') ? amount(line, 'remaining')
      : done ? 0 : duration !== null && percent !== null ? duration * (1 - Math.min(100, percent) / 100) : active ? null : duration;
    return makeActivity({
      id: text(line.cell('id')), uid: text(line.cell('id')), name, row: line.row, type,
      wbs: has('wbs') && text(line.cell('wbs')) ? [text(line.cell('wbs'))] : summary ? trail.slice(0, -1) : trail.slice(),
      status: done ? 'done' : active ? 'active' : 'open', duration, remaining, percent,
      totalFloat: amount(line, 'totalFloat'), freeFloat: amount(line, 'freeFloat'),
      start: day(line, 'start') ?? actualStart, finish: day(line, 'finish') ?? actualFinish, actualStart, actualFinish,
      baseStart: day(line, 'baseStart'), baseFinish: day(line, 'baseFinish'), constraints, unreadConstraint, resources, calendar: 'table'
    });
  });

  /* Without a type column, a zero-length row is how a sheet writes a milestone. */
  if (!has('type') && !has('milestone')) for (const a of activities) if (a.type === 'task' && a.duration === 0) a.type = 'finish';
  if (!has('summary') && !has('outline') && !has('type')) notes.push('There is no Summary, Outline level or Activity type column, so any summary rows were checked as activities.');

  const byId = new Map();
  const repeated = new Set();
  activities.forEach((a, i) => { a.i = i; if (!a.id) return; if (byId.has(a.id)) repeated.add(a.id); else byId.set(a.id, i); });
  if (repeated.size) notes.push(`${count(repeated.size, 'activity ID')} used more than once (${some([...repeated])}). Links to a repeated ID may be matched wrongly.`);

  const links = [];
  const seen = new Set();
  const paired = new Set();
  const join = (key, forward) => lines.forEach((line, i) => {
    for (const token of linkTokens(line.cell(key))) {
      const hit = parseLink(token, byId, options.hoursPerDay);
      if (!hit) { unread.link.add(token); activities[i][forward ? 'after' : 'before'] = true; continue; }
      if (hit.lag === null) unread.lag.push(line.row);
      const other = byId.get(hit.id);
      const link = { from: forward ? i : other, to: forward ? other : i, type: hit.type, lag: hit.lag };
      const mark = `${link.from}>${link.to}:${link.type}:${link.lag}`;
      /* The same link listed from both ends is one link. Twice from one end is a duplicate. */
      if (forward && seen.has(mark)) continue;
      /* P6 lists successors by ID alone and gives the type on the other side. */
      const pair = `${link.from}>${link.to}`;
      if (forward && hit.bare && paired.has(pair)) continue;
      if (!forward) { seen.add(mark); paired.add(pair); }
      links.push(link);
    }
  });
  if (has('id')) { join('predecessors', false); join('successors', true); }
  else if (has('predecessors') || has('successors')) notes.push('Links need an Activity ID column, so no link was checked.');

  if (unread.link.size) notes.push(`${count(unread.link.size, 'link')} to an activity that is not in this file (${some([...unread.link])}).`);
  if (unread.lag.length) notes.push(`${count(unread.lag.length, 'lag')} could not be read (${rowList(unread.lag)}) and ${unread.lag.length === 1 ? 'was' : 'were'} left out of the lag checks.`);
  if (unread.date.length) notes.push(`${count(unread.date.length, 'date')} could not be read (${rowList(unread.date)}), so not checked.`);
  if (unread.number.length) notes.push(`${count(unread.number.length, 'duration or float value')} could not be read (${rowList(unread.number)}), so not checked.`);
  if (unread.constraint.size) notes.push(`${count(unread.constraint.size, 'constraint type')} not recognised (${some([...unread.constraint])}), so not checked.`);
  notes.push('A spreadsheet carries no calendar. Working days were counted as Monday to Friday where the page calculates its own path.');

  const schedule = makeSchedule({
    format: 'table', activities, links, notes, calendars: new Map([['table', makeCalendar({ id: 'table', name: 'Monday to Friday', hours: options.hoursPerDay })]]),
    project: { dataDate: options.dataDate, dataDateFrom: options.dataDate === null ? '' : 'you' }
  });
  schedule.has.links = has('id') && (has('predecessors') || has('successors'));
  schedule.has.constraints = has('constraint');
  /* A mapped column is carried by the file even when every cell is blank. */
  Object.assign(schedule.has, { actuals: has('actualStart') || has('actualFinish') || schedule.has.actuals, actualStart: has('actualStart'), actualFinish: has('actualFinish') });
  schedule.has.type = has('type') || has('milestone');
  return schedule;
}

/* ── opening ─────────────────────────────────────────────────────── */

async function openTable(bytes, excel) {
  const file = excel ? await readXlsx(bytes) : { rows: parseCsv(decodeText(bytes)), sheet: '', sheets: 0, date1904: false };
  const header = findHeader(file.rows).index;
  return { ...file, header, columns: matchColumns(file.rows[header] || []) };
}

module.exports = { openTable, fromTable, matchColumns, findHeader, parseCsv, decodeText, toDays, toDay, parseLink, zipEntries, zipText, FIELDS };
