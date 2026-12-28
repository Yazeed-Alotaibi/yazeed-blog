/* Decide what a file is from its bytes, not its name, and read it. */
'use strict';

const { LIMITS, fail } = require('./model.js');
const { openTable, fromTable, decodeText } = require('./table.js');
const { parseXml } = require('./xml.js');
const { readXer, readP6Xml } = require('./primavera.js');
const { readMspdi } = require('./msproject.js');

/* Returns { kind: 'table', table } while the columns can still be corrected,
   or { kind: 'schedules', schedules } for formats that name their own fields. */
async function openFile(bytes, name = '') {
  if (!bytes.length) fail('This file is empty.');
  if (bytes.length > LIMITS.fileBytes) fail(`This file is larger than ${LIMITS.fileBytes / 1048576} MB. Export one project at a time.`);
  const starts = (...codes) => codes.every((c, i) => bytes[i] === c);
  const isZip = starts(0x50, 0x4b, 0x03, 0x04) || starts(0x50, 0x4b, 0x05, 0x06) || starts(0x50, 0x4b, 0x07, 0x08);
  if (isZip) return { kind: 'table', name, table: await openTable(bytes, true) };
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) {
    fail(/\.mpp$/i.test(name)
      ? 'A browser cannot read .mpp files. In Microsoft Project, choose File, Save As, then XML Format.'
      : 'This is an .xls, .mpp or password-protected file. Save it as an unprotected .xlsx, or export XML from Microsoft Project.');
  }
  const text = decodeText(bytes);
  const opening = text.slice(0, 4000);
  const named = schedules => { schedules.forEach(s => { s.file = name; }); return { kind: 'schedules', name, schedules }; };
  if (/^\s*ERMHDR\b/.test(opening)) return named(readXer(text));
  if (/^\s*</.test(opening)) {
    const root = parseXml(text);
    if (root.name === 'APIBusinessObjects') return named(readP6Xml(root));
    if (root.name === 'Project') return named(readMspdi(root));
    fail('This XML file is not a Primavera P6 or Microsoft Project export.');
  }
  if (opening.includes('\u0000')) fail('This file type is not supported. Use .xer, .xml, .xlsx or .csv.');
  return { kind: 'table', name, table: await openTable(bytes, false) };
}

module.exports = { openFile, fromTable };
