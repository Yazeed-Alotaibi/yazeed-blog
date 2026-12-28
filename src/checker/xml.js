/* A small XML reader for schedule files. It runs in a worker and in Node, where
   DOMParser does not exist. It reads elements and text only, and refuses a
   DOCTYPE, so no entity can expand or point outside the file. */
'use strict';

const { fail } = require('./model.js');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = text => text.indexOf('&') < 0 ? text : text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
  if (name) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : all;
  const code = parseInt(hex || dec, hex ? 16 : 10);
  return code <= 0x10ffff ? String.fromCodePoint(code) : '';
});

/* Returns { name, children, text }. Prefixes and attributes are dropped: the
   two schemas read here carry everything in elements. */
function parseXml(source) {
  const root = { name: '', children: [], text: '' };
  const stack = [root];
  let at = 0;
  const broken = () => fail('This XML file is damaged or cut short. Export it again and retry.');
  for (;;) {
    const open = source.indexOf('<', at);
    const top = stack[stack.length - 1];
    if (open < 0) break;
    if (open > at && top.children.length === 0) top.text += plain(source.slice(at, open));
    if (source.startsWith('<!--', open)) { at = source.indexOf('-->', open + 4); if (at < 0) broken(); at += 3; continue; }
    if (source.startsWith('<![CDATA[', open)) {
      const end = source.indexOf(']]>', open);
      if (end < 0) broken();
      top.text += source.slice(open + 9, end); at = end + 3; continue;
    }
    if (source.startsWith('<!', open)) fail('This XML file has a DOCTYPE, which schedule exports do not use. It was not read.');
    let close = source.indexOf('>', open);
    if (close < 0) broken();
    if (source[open + 1] === '?') { at = close + 1; continue; }
    if (source[open + 1] === '/') {
      const name = source.slice(open + 2, close).trim().replace(/^.*:/, '');
      if (stack.length < 2 || top.name !== name) broken();
      stack.pop(); at = close + 1; continue;
    }
    /* A ">" is legal inside a quoted attribute; track which quote is open. */
    let quote = '';
    close = open + 1;
    for (; close < source.length; close++) {
      const ch = source[close];
      if (quote) { if (ch === quote) quote = ''; }
      else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '>') break;
    }
    if (close >= source.length) broken();
    const tag = source.slice(open + 1, close);
    const node = { name: /^[^\s/]*/.exec(tag)[0].replace(/^.*:/, ''), children: [], text: '' };
    top.children.push(node);
    if (!tag.endsWith('/')) { stack.push(node); if (stack.length > 60) broken(); }
    at = close + 1;
  }
  if (stack.length !== 1 || !root.children.length) broken();
  return root.children[0];
}

const child = (node, name) => node ? node.children.find(c => c.name === name) : undefined;
const all = (node, name) => node ? node.children.filter(c => c.name === name) : [];
const value = (node, name) => { const hit = child(node, name); return hit ? hit.text.trim() : ''; };

module.exports = { parseXml, child, all, value };
