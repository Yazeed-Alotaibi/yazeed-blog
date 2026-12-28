import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { save, fileName } from './engine.js';
import { chartImage } from './image.js';
import { dir, heard, msg, t } from './words.js';

const PATHS = {
  pass: 'M3 8.5 6.5 12 13 4.5', warning: 'M8 2.5 14 13.5H2ZM8 6.5v3.2M8 11.4v.4', fail: 'M3.5 3.5l9 9m0-9-9 9',
  unavailable: 'M3 8h10', info: 'M8 7v5M8 4v.4',
  close: 'M3.5 3.5l9 9m0-9-9 9', menu: 'M2 4h12M2 8h12M2 12h12', play: 'M5 3v10l8-5Z', pause: 'M5 3v10M11 3v10',
  back: 'M10 3 5 8l5 5', next: 'm6 3 5 5-5 5', plus: 'M8 3v10M3 8h10', minus: 'M3 8h10', down: 'm4 6 4 4 4-4', up: 'm4 10 4-4 4 4'
};
export const Icon = ({ name }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>
);

export const VERDICT = { pass: msg('Passed'), warning: msg('Within limit'), fail: msg('Over limit'), info: msg('For information'), unavailable: msg('Not checked') };
export const SEVERITY = { critical: msg('Critical'), major: msg('Major'), minor: msg('Minor') };
export const Verdict = ({ status }) => <span className="verdict" data-status={status}><Icon name={status} />{t(VERDICT[status])}</span>;
export const Severity = ({ level }) => <span className="severity" data-level={level}>{t(SEVERITY[level])}</span>;
export const percent = n => (n > 0 && n < 1 ? n.toFixed(1) : Math.round(n * 10) / 10) + '%';

/* A sentence kept in state: [text, values] from this page, a sentence from the
   engine, or { at, text } with the name of what it is about. English that has
   no Arabic stays English and says so. */
export function Said({ text }) {
  if (Array.isArray(text)) return t(...text);
  /* Every string has an at() method, so ask for the kind of value. */
  if (typeof text === 'object') return <><bdi>{text.at}</bdi>: <Said text={text.text} /></>;
  return heard(text) ?? <span lang="en" dir="ltr">{text}</span>;
}

export function useMedia(query) {
  return useSyncExternalStore(change => {
    const media = matchMedia(query);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, () => matchMedia(query).matches);
}

/* Follow an element's width, so drawings are laid out in real pixels. */
export function useWidth(fallback = 600) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(1, Math.round(entry.contentRect.width))));
    observer.observe(ref.current);
    setWidth(Math.max(1, Math.round(ref.current.getBoundingClientRect().width)));
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/* Which rows are on screen, plus a few either side. */
export function useWindow(total, size) {
  const ref = useRef(null);
  const [range, setRange] = useState([0, 40]);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const first = Math.max(0, Math.floor(box.scrollTop / size) - 6);
      const last = Math.min(total, Math.ceil((box.scrollTop + box.clientHeight) / size) + 6);
      setRange(old => old[0] === first && old[1] === last ? old : [first, last]);
    };
    const ask = () => { frame ||= requestAnimationFrame(measure); };
    measure();
    box.addEventListener('scroll', ask, { passive: true });
    const observer = new ResizeObserver(ask);
    observer.observe(box);
    return () => { box.removeEventListener('scroll', ask); observer.disconnect(); cancelAnimationFrame(frame); };
  }, [total, size]);
  return [ref, Math.min(range[0], total), Math.min(range[1], total)];
}

/* A table that draws only the rows in view. Column: { key, label, width,
   render(row), sort(row), number, brief, data }. `data` marks text from the
   file, which keeps its own direction. The first column stays in place and
   holds the button that opens a row. On a phone each row becomes a card.
   `groups` { arrange(sorted), closed, toggle(key), name(head) } puts headings
   between the rows; a column's total(head) fills its cell in a heading.
   `sort` [order, change] lets the screen keep the order instead of the table. */
export function DataTable({ label, columns, rows, rowKey, onOpen, openLabel, selected, empty = t('Nothing to show.'), select, groups, sort }) {
  const narrow = useMedia('(max-width: 44rem)');
  const own = useState(null);
  const [order, setOrder] = sort || own;
  const [widths, setWidths] = useState({});
  const size = narrow ? 92 : 46;
  const column = order && columns.find(c => c.key === order.key);
  const sorted = useMemo(() => column ? rows.slice().sort((a, b) => {
    const x = column.sort(a);
    const y = column.sort(b);
    if (x === y) return 0;
    if (x === null || x === undefined || x === '') return 1;  /* blanks last, both ways */
    if (y === null || y === undefined || y === '') return -1;
    return (typeof x === 'string' ? x.localeCompare(y, 'en', { numeric: true }) : x - y) * order.way;
  }) : rows, [rows, order, !!column]);  /* a hidden column stops sorting */
  const arrange = groups?.arrange;
  const lines = useMemo(() => arrange ? arrange(sorted) : sorted.map(row => ({ row, depth: 0 })), [arrange, sorted]);
  const [ref, first, last] = useWindow(lines.length, size);
  if (!rows.length) return <p className="empty">{empty}</p>;
  const [lead, ...rest] = columns;
  const wide = c => widths[c.key] || c.width;
  const grid = `${select ? '2.75rem ' : ''}${columns.map(c => wide(c) + 'px').join(' ')}`;
  const total = columns.reduce((sum, c) => sum + wide(c), select ? 44 : 0);
  const drag = (event, c) => {
    event.preventDefault();
    const from = event.clientX;
    const start = wide(c);
    const way = dir() === 'rtl' ? -1 : 1;
    const move = e => setWidths(old => ({ ...old, [c.key]: Math.max(70, start + (e.clientX - from) * way) }));
    const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', stop);
  };
  const open = row => onOpen
    ? <button type="button" className="row-open" onClick={() => onOpen(row)} aria-label={openLabel?.(row)}>{groups ? <bdi>{lead.render(row)}</bdi> : lead.render(row)}</button>
    : lead.render(row);
  return (
    <div className={narrow ? 'data cards' : 'data'} ref={ref} role="table" aria-label={label} aria-rowcount={lines.length + 1} tabIndex={0}>
      {!narrow && (
        <div className="data-head" role="row" aria-rowindex={1} style={{ gridTemplateColumns: grid, minWidth: total }}>
          {select && <span role="columnheader"><input type="checkbox" aria-label={t('Select all')} checked={rows.length > 0 && rows.every(r => select.has(r))} onChange={e => select.all(rows, e.target.checked)} /></span>}
          {columns.map(c => (
            <span key={c.key} role="columnheader" className={c.number ? 'number' : ''} aria-sort={order?.key === c.key ? (order.way > 0 ? 'ascending' : 'descending') : undefined}>
              {c.sort ? <button type="button" onClick={() => setOrder(o => o?.key !== c.key ? { key: c.key, way: 1 } : o.way > 0 ? { key: c.key, way: -1 } : null)}>{c.label}{order?.key === c.key && <Icon name={order.way > 0 ? 'up' : 'down'} />}</button> : c.label}
              <i className="grip" onPointerDown={e => drag(e, c)} aria-hidden="true" />
            </span>
          ))}
        </div>
      )}
      <div role="rowgroup" style={{ height: lines.length * size, minWidth: narrow ? 0 : total, position: 'relative' }}>
        {lines.slice(first, last).map(({ head, row, depth, ...group }, k) => head ? (
          <div key={'group ' + group.key} role="row" aria-rowindex={first + k + 2} className="data-row data-group" style={{ transform: `translateY(${(first + k) * size}px)`, height: size, gridTemplateColumns: narrow ? undefined : grid }}>
            <span role="rowheader" className="lead" style={{ '--depth': depth }}><button type="button" className="row-open" aria-expanded={!groups.closed.has(group.key)} onClick={() => groups.toggle(group.key)}><Icon name={groups.closed.has(group.key) ? 'plus' : 'minus'} />{groups.name(group)}</button></span>
            {(narrow ? rest.filter(c => c.brief) : rest).map(c => <span key={c.key} role="cell" className={c.number ? 'number' : ''}>{c.total && <>{narrow && <small>{c.label} </small>}{c.total(group)}</>}</span>)}
          </div>
        ) : (
          <div key={rowKey(row)} role="row" aria-rowindex={first + k + 2} className="data-row" data-selected={selected?.(row) || undefined}
            style={{ transform: `translateY(${(first + k) * size}px)`, height: size, gridTemplateColumns: narrow ? undefined : grid }}>
            {select && <span role="cell"><input type="checkbox" aria-label={t('Select {name}', { name: openLabel?.(row) || '' })} checked={select.has(row)} onChange={e => select.one(row, e.target.checked)} /></span>}
            <span role="rowheader" className="lead" dir={groups ? undefined : 'auto'} style={groups && { '--depth': depth }}>{open(row)}</span>
            {(narrow ? rest.filter(c => c.brief) : rest).map(c => <span key={c.key} role="cell" dir={c.data && 'auto'} className={c.number ? 'number' : ''}>{narrow && <small>{c.label} </small>}{c.render(row)}</span>)}
          </div>
        ))}
      </div>
    </div>
  );
}

/* A line under the pointer or focus that says what a mark is. */
export function useTip() {
  const [tip, setTip] = useState(null);
  const show = (text, event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX || box.left + box.width / 2;
    setTip({ text, x: Math.max(130, Math.min(innerWidth - 130, x)), y: box.top });
  };
  const props = text => ({ onPointerEnter: e => show(text, e), onPointerMove: e => show(text, e), onPointerLeave: () => setTip(null), onFocus: e => show(text, e), onBlur: () => setTip(null) });
  useEffect(() => {
    if (!tip) return;
    const hide = () => setTip(null);
    addEventListener('scroll', hide, true);
    return () => removeEventListener('scroll', hide, true);
  }, [tip]);
  return [tip && <div className="tip" role="status" dir={dir()} style={{ left: tip.x, top: tip.y }}>{tip.text}</div>, props];
}

/* Saves the marked parts of its panel as a picture. `lines` say what the chart
   is of, and the first one names the file. */
function SaveImage({ lines }) {
  const [state, setState] = useState('');
  const make = async event => {
    if (state === 'busy') return;
    const panel = event.currentTarget.closest('.panel');
    const cut = [...panel.querySelectorAll('[data-image]')].some(el => getComputedStyle(el).overflowY !== 'visible' && (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2));
    setState('busy');
    try {
      save(await chartImage(panel, [...lines, cut && t('Shows only the part that was on screen.')]), `${fileName(lines[0])} - ${fileName(panel.querySelector('h2').textContent)}.png`, 'image/png');
      setState('');
    } catch (error) { console.error(error); setState('failed'); }
  };
  return <><button type="button" className="button" aria-disabled={state === 'busy' || undefined} onClick={make}>{t('Save image')}</button><span role="status">{state === 'failed' && t('This browser could not make the image.')}</span></>;
}

/* `image` puts a Save image button on a panel that holds a chart. */
export const Panel = ({ title, note, actions, image, children, className = '', id }) => (
  <section className={'panel ' + className} aria-labelledby={id}>
    <header className="panel-head"><div><h2 id={id}>{title}</h2>{note && <p>{note}</p>}</div>{(actions || image) && <div className="actions">{actions}{image && <SaveImage lines={image} />}</div>}</header>
    {children}
  </section>
);

export const Facts = ({ items }) => <dl className="facts">{items.filter(Boolean).map(([name, value, note]) => <div key={name}><dt>{name}</dt><dd className={/^\u200e?[-+]?\d/.test(value) ? 'number' : undefined}>{value}{note && <small>{note}</small>}</dd></div>)}</dl>;

export function Field({ label, hint, children, id }) {
  return <div className="field"><label htmlFor={id}>{label}</label>{children}{hint && <p id={id + '-hint'}>{hint}</p>}</div>;
}

/* A number box that keeps what was typed and reports only usable values. */
export function NumberField({ id, label, hint, value, min, max, step = 1, onValue }) {
  const [text, setText] = useState(String(value));
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(String(value)); setBad(false); }, [value]);
  const settle = () => {
    const n = Number(text);
    const ok = text.trim() !== '' && Number.isFinite(n) && n >= min && n <= max;
    setBad(!ok);
    if (ok && n !== value) onValue(n);
  };
  return (
    <Field id={id} label={label} hint={bad ? t('Enter a number from {min} to {max}.', { min, max }) : hint}>
      <input id={id} type="number" inputMode="decimal" min={min} max={max} step={step} value={text} aria-invalid={bad} aria-describedby={id + '-hint'}
        onChange={e => setText(e.target.value)} onBlur={settle} onKeyDown={e => { if (e.key === 'Enter') settle(); }} />
    </Field>
  );
}
