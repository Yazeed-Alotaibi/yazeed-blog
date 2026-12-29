/* Saves a chart as a PNG. The chart is read from the page as it stands, shape
   by shape and word by word, and drawn on a canvas. Handing the browser the SVG
   as a picture would lose the page's fonts, and some browsers refuse to save a
   picture that holds HTML. Nothing leaves the page. */
import { dir } from './words.js';

const MARGIN = 24;
const LEAST = 560;               /* room for the title */
const SHARP = 2;                 /* pixels to a point, for print */
const LONGEST = 16000;           /* the longest side a browser will draw */
const LARGEST = 16e6;            /* the largest area, which Safari on a phone sets */
const SKIP = new Set(['title', 'defs', 'marker', 'script', 'style', 'select', 'input']);

const size = text => parseFloat(text) || 0;
const clear = color => !color || color === 'none' || color === 'transparent' || /^rgba\(.*, 0\)$/.test(color);
const fontOf = s => `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
const hides = s => s.overflowX !== 'visible' || s.overflowY !== 'visible';

/* The colour behind an element, which may be painted further up. */
function ground(el) {
  for (let at = el; at; at = at.parentElement) { const { backgroundColor } = getComputedStyle(at); if (!clear(backgroundColor)) return backgroundColor; }
  return 'white';
}

function wrap(ctx, text, width) {
  const lines = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && ctx.measureText(longer).width <= width) lines[lines.length - 1] = longer; else lines.push(word);
  }
  return lines;
}

/* An arrow head at the end of a line, from the marker the line names. */
function arrow(ctx, el, style) {
  const id = /#([\w-]+)/.exec(style.markerEnd)?.[1];
  const marker = id && el.ownerSVGElement.querySelector(`#${id}`);
  const length = marker ? el.getTotalLength() : 0;
  if (!length) return;
  const end = el.getPointAtLength(length);
  const before = el.getPointAtLength(Math.max(0, length - 1));
  const head = marker.querySelector('path');
  const scale = marker.markerWidth.baseVal.value / marker.viewBox.baseVal.width * (marker.getAttribute('markerUnits') === 'userSpaceOnUse' ? 1 : size(style.strokeWidth));
  ctx.save();
  ctx.translate(end.x, end.y);
  ctx.rotate(Math.atan2(end.y - before.y, end.x - before.x));
  ctx.scale(scale, scale);
  ctx.translate(-marker.refX.baseVal.value, -marker.refY.baseVal.value);
  ctx.fillStyle = getComputedStyle(head).fill;
  ctx.fill(new Path2D(head.getAttribute('d')));
  ctx.restore();
}

function outline(el) {
  const path = new Path2D();
  const v = name => el[name].baseVal.value;
  if (el.tagName === 'rect') path.roundRect(v('x'), v('y'), v('width'), v('height'), Math.min(v('rx'), v('width') / 2, v('height') / 2));
  else if (el.tagName === 'circle') path.arc(v('cx'), v('cy'), v('r'), 0, Math.PI * 2);
  else if (el.tagName === 'line') { path.moveTo(v('x1'), v('y1')); path.lineTo(v('x2'), v('y2')); }
  else if (el.tagName === 'path') path.addPath(new Path2D(el.getAttribute('d')));
  else return null;
  return path;
}

function shape(ctx, el, style) {
  const words = el.tagName === 'text' ? el.textContent : null;
  const path = words === null ? outline(el) : null;
  if (!words && !path) return;
  ctx.lineWidth = size(style.strokeWidth);
  ctx.setLineDash(style.strokeDasharray === 'none' ? [] : style.strokeDasharray.split(/[ ,]+/).map(size));
  ctx.lineJoin = style.strokeLinejoin;
  if (words) { ctx.font = fontOf(style); ctx.direction = style.direction; ctx.textAlign = { middle: 'center', end: 'end' }[style.textAnchor] || 'start'; ctx.textBaseline = 'alphabetic'; }
  const at = words ? [el.x.baseVal[0]?.value || 0, el.y.baseVal[0]?.value || 0] : null;
  const fill = () => { if (clear(style.fill)) return; ctx.fillStyle = style.fill; if (words) ctx.fillText(words, ...at); else ctx.fill(path); };
  const stroke = () => { if (clear(style.stroke) || !ctx.lineWidth) return; ctx.strokeStyle = style.stroke; if (words) ctx.strokeText(words, ...at); else ctx.stroke(path); };
  if (/^stroke/.test(style.paintOrder)) { stroke(); fill(); } else { fill(); stroke(); }
  if (el.tagName === 'path' && style.markerEnd !== 'none') arrow(ctx, el, style);
}

function box(ctx, el, style, place) {
  const { x, y, width, height } = place(el.getBoundingClientRect());
  const sides = ['Top', 'Right', 'Bottom', 'Left'].map(side => style[`border${side}Style`] === 'none' ? 0 : size(style[`border${side}Width`]));
  const round = Math.min(style.borderTopLeftRadius.endsWith('%') ? Infinity : size(style.borderTopLeftRadius), width / 2, height / 2);
  if (!clear(style.backgroundColor)) { ctx.fillStyle = style.backgroundColor; ctx.beginPath(); ctx.roundRect(x, y, width, height, round); ctx.fill(); }
  ctx.setLineDash([]);
  if (sides[0] && sides.every(side => side === sides[0])) {
    const half = sides[0] / 2;
    ctx.strokeStyle = style.borderTopColor; ctx.lineWidth = sides[0];
    ctx.beginPath(); ctx.roundRect(x + half, y + half, width - half * 2, height - half * 2, Math.max(0, round - half)); ctx.stroke();
    return;
  }
  const [top, right, bottom, left] = sides;
  const line = (color, ...at) => { ctx.fillStyle = color; ctx.fillRect(...at); };
  if (top) line(style.borderTopColor, x, y, width, top);
  if (right) line(style.borderRightColor, x + width - right, y, right, height);
  if (bottom) line(style.borderBottomColor, x, y + height - bottom, width, bottom);
  if (left) line(style.borderLeftColor, x, y, left, height);
}

/* The box around a range. WebKit adds boxes of no width beside Arabic text,
   which would stretch one word over its neighbour. */
function around(range) {
  const boxes = [...range.getClientRects()].filter(r => r.width > 0);
  if (!boxes.length) return range.getBoundingClientRect();
  const left = Math.min(...boxes.map(r => r.left));
  const top = Math.min(...boxes.map(r => r.top));
  const right = Math.max(...boxes.map(r => r.right));
  const bottom = Math.max(...boxes.map(r => r.bottom));
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/* A word in the pieces the browser put on separate lines, usually one. */
function pieces(node, from, to) {
  const range = document.createRange();
  const boxOf = (a, b) => { range.setStart(node, a); range.setEnd(node, b); return range; };
  if ([...boxOf(from, to).getClientRects()].filter(r => r.width > 0).length < 2) return [{ text: node.data.slice(from, to), at: around(range) }];
  const out = [];
  let start = from;
  for (let k = from + 1; k <= to; k += 1) {
    if (k < to && Math.abs(around(boxOf(k, k + 1)).top - around(boxOf(start, start + 1)).top) < 2) continue;
    out.push({ text: node.data.slice(start, k), at: around(boxOf(start, k)) });
    start = k;
  }
  return out;
}

/* The browser has already chosen where every word goes, in both directions, so
   ask it. Text that goes on past the end of its box ends in three dots.
   Distances are measured against the size of the text, because a diagram can
   be zoomed far out. */
function words(ctx, node, style, place, edge) {
  ctx.font = fontOf(style);
  ctx.fillStyle = style.color;
  ctx.direction = style.direction;
  ctx.textBaseline = 'alphabetic';
  const write = (text, x, base, align) => { ctx.textAlign = align; ctx.fillText(text, x, base); };
  const dots = ctx.measureText('…').width;
  /* As much of a piece as fits before `stop`, then the dots. */
  const cut = ({ text, x, width, base }, stop, forward) => {
    const room = (forward ? stop - x : x + width - stop) - dots;
    let kept = text;
    while (kept && ctx.measureText(kept).width > room) kept = kept.slice(0, -1);
    write(kept + '…', forward ? x : x + width, base, forward ? 'left' : 'right');
  };
  /* Each piece waits until the next one is known to fit, because the dots may
     need some of its room. */
  let held = null;
  const flush = () => { if (held) write(held.text, held.x, held.base, 'left'); held = null; };
  for (const word of node.data.matchAll(/\S+/g)) {
    for (const { text, at } of pieces(node, word.index, word.index + word[0].length)) {
      if (!at.width || (edge && at.bottom < edge.top)) continue;
      const { x, y, width } = place(at);
      const piece = { text, x, width, base: y + ctx.measureText(text).fontBoundingBoxAscent };
      const slack = at.height * .08;
      const below = edge && at.top > edge.bottom - at.height / 3;
      /* WebKit reports a word cut by dots as ending where the dots begin, so
         its own length is measured too. */
      const end = style.direction === 'rtl' ? at.right : Math.max(at.right, at.left + ctx.measureText(text).width * place.zoom);
      const after = edge && end > edge.right + slack;
      const before = edge && at.left < edge.left - slack;
      if (below || after || before) {
        const forward = below ? style.direction !== 'rtl' : after;
        const stop = place({ left: forward ? edge.right : edge.left, top: at.top, width: 0, height: 0 }).x;
        const room = forward ? stop - x : x + width - stop;
        if (!below && (!held || room > dots)) { flush(); cut(piece, stop, forward); }
        else if (held) cut(held, stop, forward);
        return;
      }
      flush();
      held = piece;
    }
  }
  flush();
}

function paint(ctx, el, place, edge) {
  if (SKIP.has(el.tagName.toLowerCase()) || el.classList.contains('hidden-text') || el.classList.contains('hit') || el.classList.contains('tip') || 'screen' in el.dataset) return;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return;
  ctx.save();
  ctx.globalAlpha *= Number(style.opacity);
  if (el instanceof SVGGraphicsElement && el.ownerSVGElement && el.tagName !== 'foreignObject' && el.tagName !== 'g') {
    const svg = place(el.ownerSVGElement.getBoundingClientRect());
    const m = el.getCTM();
    ctx.translate(svg.x, svg.y);
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    shape(ctx, el, style);
  } else {
    let inner = edge;
    if (el instanceof HTMLElement) {
      box(ctx, el, style, place);
      if (hides(style)) {
        const own = el.getBoundingClientRect();
        const { x, y, width, height } = place(own);
        const pad = [size(style.paddingLeft) * place.zoom, size(style.paddingRight) * place.zoom];
        inner = { left: own.left + pad[0], right: own.right - pad[1], top: own.top, bottom: own.bottom };
        ctx.beginPath(); ctx.rect(x, y, width, height); ctx.clip();
      }
    }
    /* What the page lays on top is painted last. */
    const level = node => node.nodeType === 1 ? size(getComputedStyle(node).zIndex) : 0;
    for (const node of [...el.childNodes].map((child, k) => ({ child, k, z: level(child) })).sort((a, b) => a.z - b.z || a.k - b.k).map(o => o.child)) {
      if (node.nodeType === 1) paint(ctx, node, place, inner);
      else if (node.nodeType === 3 && el instanceof HTMLElement) words(ctx, node, style, place, inner);
    }
  }
  ctx.restore();
}

/* The words of an element without advice that only helps on the page. */
function plain(el) {
  const copy = el.cloneNode(true);
  for (const extra of copy.querySelectorAll('[data-screen]')) extra.remove();
  return copy.textContent.trim();
}

/* Every part of the panel marked data-image, one under the other, below the
   panel's title. `lines` go at the bottom in small print. */
export async function chartImage(panel, lines) {
  const parts = [...panel.querySelectorAll('[data-image]')].map(el => {
    const at = el.getBoundingClientRect();
    const zoom = at.width / el.offsetWidth || 1;   /* a diagram can be zoomed out, and its picture is not */
    return { el, at, zoom, width: at.width / zoom, height: at.height / zoom };
  }).filter(p => p.width && p.height);
  if (!parts.length) throw new Error('There is no chart in this panel.');
  const heading = panel.querySelector('h2');
  const note = panel.querySelector('.panel-head p');
  const paper = ground(panel);
  const inside = Math.max(LEAST, ...parts.map(p => p.width));
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const said = [[heading, 1.3], [note, 1.5]].filter(([el]) => el && plain(el)).flatMap(([el, lead], k) => {
    const style = getComputedStyle(el);
    ctx.font = fontOf(style);
    return wrap(ctx, plain(el), inside).map((text, n) => ({ text, font: ctx.font, color: style.color, step: size(style.fontSize) * lead, gap: k && !n ? 4 : 0 }));
  });
  const small = getComputedStyle(note || panel);
  ctx.font = `400 12px ${small.fontFamily}`;
  const foot = lines.filter(Boolean).flatMap(line => wrap(ctx, line, inside)).map(text => ({ text, font: ctx.font, color: note ? small.color : getComputedStyle(heading).color, step: 18, gap: 0 }));
  const tall = list => list.reduce((sum, l) => sum + l.step + l.gap, 0);
  const width = inside + MARGIN * 2;
  const height = MARGIN * 2 + tall(said) + parts.reduce((sum, p) => sum + p.height + 16, 0) + 12 + tall(foot);
  const scale = Math.min(SHARP, LONGEST / width, LONGEST / height, Math.sqrt(LARGEST / (width * height)));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);
  const right = dir() === 'rtl';
  let y = MARGIN;
  const write = list => { for (const l of list) { ctx.font = l.font; ctx.fillStyle = l.color; ctx.direction = dir(); ctx.textAlign = right ? 'right' : 'left'; ctx.textBaseline = 'alphabetic'; y += l.gap + l.step; ctx.fillText(l.text, right ? width - MARGIN : MARGIN, y - l.step * .28); } };
  write(said);
  for (const p of parts) {
    y += 16;
    const left = right ? width - MARGIN - p.width : MARGIN;
    const top = y;
    ctx.save();
    ctx.beginPath(); ctx.rect(left - 4, top - 4, p.width + 8, p.height + 8); ctx.clip();
    ctx.fillStyle = ground(p.el);
    if (ctx.fillStyle !== paper) ctx.fillRect(left, top, p.width, p.height);
    const place = r => ({ x: left + (r.left - p.at.left) / p.zoom, y: top + (r.top - p.at.top) / p.zoom, width: r.width / p.zoom, height: r.height / p.zoom });
    place.zoom = p.zoom;
    paint(ctx, p.el, place, null);
    ctx.restore();
    y += p.height;
  }
  y += 12;
  write(foot);
  const picture = await new Promise(done => canvas.toBlob(done, 'image/png'));
  if (!picture) throw new Error('The browser could not make the picture.');
  return picture;
}
