import { useEffect, useMemo, useState } from 'react';
import { E } from './engine.js';
import { Panel, useMedia, useWidth, useWindow } from './parts.jsx';
import { day as dayText, dir, facing, isArabic, month as monthText, num, t } from './words.js';
import { Filters, shownOf, useRows } from './Register.jsx';

const ROW = 34;
const HEAD = 44;

/* Month lines, thinned until their labels have room. */
function scale(from, to, perDay) {
  const start = new Date(from * E.DAY);
  let year = start.getUTCFullYear();
  let month = start.getUTCMonth();
  const step = [1, 2, 3, 6, 12, 24, 60].find(n => n * 30.4 * perDay > (isArabic() ? 68 : 52)) || 120;
  month = Math.floor(month / Math.min(step, 12)) * Math.min(step, 12);
  const marks = [];
  for (;;) {
    const day = Date.UTC(year, month, 1) / E.DAY;
    if (day > to) return marks;
    if (day >= from) marks.push({ day, label: step >= 12 ? String(year) : facing(`${monthText(day)} ${String(year).slice(2)}`) });
    month += step;
    year += Math.floor(month / 12);
    month %= 12;
  }
}

/* Bars from the file's own dates. Only the rows in view are drawn. */
export function Gantt({ schedule, rows, dataDate, picked, setPicked, height = '70vh', critical }) {
  const narrow = useMedia('(max-width: 44rem)');
  const names = narrow ? 128 : 300;
  const [measure, width] = useWidth(900);
  const [zoom, setZoom] = useState(1);
  const [box, first, last] = useWindow(rows.length, ROW);
  const [low, high] = useMemo(() => {
    let a = dataDate ?? Infinity;
    let b = dataDate ?? -Infinity;
    for (const { a: t } of rows) for (const d of [t.start, t.finish, t.baseStart, t.baseFinish]) if (d !== null) { if (d < a) a = d; if (d > b) b = d; }
    const pad = Math.max(3, Math.round((b - a) * .02));
    return [a - pad, b + pad];
  }, [rows, dataDate]);
  const place = useMemo(() => new Map(rows.map((r, k) => [r.a.i, k])), [rows]);
  useEffect(() => { const k = place.get(picked); const el = box.current; if (k !== undefined && el && (k * ROW < el.scrollTop || (k + 1) * ROW > el.scrollTop + el.clientHeight - HEAD)) el.scrollTop = Math.max(0, k * ROW - 120); }, [picked, place]);
  if (!Number.isFinite(low) || !rows.length) return <p className="empty">{rows.length ? t('This file has no dates to draw.') : t('No activity matches these filters.')}</p>;
  const span = high - low;
  const track = Math.max(240, (width - names - 18) * zoom);
  const x = day => (day - low) / span * track;
  const marks = scale(low, high, track / span);
  const isCritical = a => critical ? critical.has(a.id) : a.status !== 'done' && a.totalFloat !== null && a.totalFloat <= 0.01;
  const links = picked === null || picked === undefined ? [] : schedule.links.filter(l => (l.from === picked || l.to === picked) && place.has(l.from) && place.has(l.to));
  const end = (i, finish) => { const a = schedule.activities[i]; const d = finish ? a.finish : a.start; return d === null ? null : [x(d + (finish && !E.isMilestone(a) ? 1 : 0)), place.get(i) * ROW + ROW / 2]; };
  return (
    <div ref={measure}>
      <div className="gantt-tools">
        <ul className="legend" data-image><li><i data-kind="plain" />{t('Planned')}</li><li><i data-kind="critical" />{t('Critical (thick outline)')}</li><li><i data-kind="done" />{t('Finished')}</li>{schedule.has.baseline && <li><i data-kind="base" />{t('Baseline')}</li>}<li><i data-kind="today" />{t('Data date')}</li></ul>
        <div className="actions"><button type="button" className="button" onClick={() => setZoom(z => Math.max(1, z / 1.6))} disabled={zoom <= 1}>{t('Zoom out')}</button><button type="button" className="button" onClick={() => setZoom(z => Math.min(24, z * 1.6))}>{t('Zoom in')}</button><button type="button" className="button" onClick={() => setZoom(1)} disabled={zoom === 1}>{t('Fit')}</button></div>
      </div>
      <div className="gantt" ref={box} data-image style={{ height: `min(${height}, ${rows.length * ROW + HEAD + 18}px)` }} role="region" aria-label={t('Timeline')} tabIndex={0} dir="ltr">
        <div style={{ width: names + track, height: rows.length * ROW + HEAD, position: 'relative' }}>
          <div className="gantt-head" style={{ height: HEAD }}><b style={{ width: names }} dir={dir()}>{t('Activity')}</b>{marks.map(m => <span key={m.day} style={{ left: names + x(m.day) }}>{m.label}</span>)}</div>
          <div className="gantt-names" style={{ width: names }}>{rows.slice(first, last).map((r, k) => <button type="button" key={r.a.i} className="gantt-name" data-selected={r.a.i === picked || undefined} style={{ top: (first + k) * ROW, height: ROW, width: names }} onClick={() => setPicked(r.a.i)}><span className="task-id">{r.a.id}</span> <bdi>{r.a.name}</bdi></button>)}</div>
          <svg className="gantt-bars" width={track} height={(last - first) * ROW} style={{ left: names, top: HEAD + first * ROW }} viewBox={`0 ${first * ROW} ${track} ${(last - first) * ROW}`} role="presentation">
            <defs><marker id="arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 6 3 0 6Z" /></marker></defs>
            {marks.map(m => <line key={m.day} className="grid" x1={x(m.day)} x2={x(m.day)} y1={first * ROW} y2={last * ROW} />)}
            {rows.slice(first, last).map(({ a }, k) => {
              const y = (first + k) * ROW;
              const from = a.start ?? a.finish;
              const to = a.finish ?? a.start;
              if (from === null) return null;
              const kind = a.status === 'done' ? 'done' : isCritical(a) ? 'critical' : 'plain';
              const said = { name: E.label(a), from: dayText(a.start) || t('no start'), to: dayText(a.finish) || t('no finish') };
              const text = facing(a.totalFloat === null ? t('{name}: {from} to {to}', said) : t('{name}: {from} to {to}, float {float}', { ...said, float: num(a.totalFloat) }));
              return <g key={a.i} data-kind={kind} data-selected={a.i === picked || undefined} onClick={() => setPicked(a.i)}>
                {a.i === picked && <rect className="row-mark" x="0" width={track} y={y} height={ROW} />}
                {a.baseFinish !== null && (E.isMilestone(a) ? <path className="base" d={`M${x(a.baseFinish)} ${y + 21}l5 5-5 5-5-5Z`} /> : a.baseStart !== null && <rect className="base" x={x(a.baseStart)} width={Math.max(2, x(a.baseFinish + 1) - x(a.baseStart))} y={y + 25} height="4" rx="1" />)}
                {E.isMilestone(a) ? <path className="bar" d={`M${x(to)} ${y + 6}l8 8-8 8-8-8Z`} /> : <><rect className="bar" x={x(from)} width={Math.max(3, x(to + 1) - x(from))} y={y + 7} height="14" rx="3" />{a.status === 'active' && a.percent > 0 && <rect className="progress" x={x(from)} width={Math.max(0, (x(to + 1) - x(from)) * Math.min(1, a.percent / 100))} y={y + 11} height="6" />}</>}
                <title>{text}</title>
              </g>;
            })}
            {links.map((l, k) => { const a = end(l.from, l.type[0] === 'F'); const b = end(l.to, l.type[1] === 'F'); if (!a || !b) return null; const out = l.type[0] === 'F' ? 8 : -8; return <path key={k} className="link-line" markerEnd="url(#arrow)" d={`M${a[0]} ${a[1] - 3}h${out}V${b[1] - 3}H${b[0]}`} />; })}
            {dataDate !== null && <line className="today" x1={x(dataDate)} x2={x(dataDate)} y1={first * ROW} y2={last * ROW} />}
          </svg>
        </div>
      </div>
    </div>
  );
}

export function Timeline({ revision, filter, setFilter, picked, setPicked }) {
  const { schedule, report } = revision;
  const [rows, all] = useRows(revision, filter);
  const [byDate, setByDate] = useState(false);
  const shown = useMemo(() => byDate ? rows.slice().sort((p, q) => (p.a.start ?? p.a.finish ?? Infinity) - (q.a.start ?? q.a.finish ?? Infinity)) : rows, [rows, byDate]);
  return (
    <Panel id="timeline" image={rows.length > 0 && schedule.has.dates && [revision.name]} title={shownOf(rows, all)} note={<>{t('Dates and float come from the file.')} <span data-screen>{t('Choose an activity to see its links.')}</span></>}
      actions={<label className="tick"><input type="checkbox" checked={byDate} onChange={e => setByDate(e.target.checked)} />{t('Sort by start date')}</label>}>
      <Filters {...{ revision, filter, setFilter, all }} />
      <Gantt schedule={schedule} rows={shown} dataDate={report.dataDate} picked={picked} setPicked={setPicked} />
    </Panel>
  );
}
