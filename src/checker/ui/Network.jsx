import { useEffect, useMemo, useRef, useState } from 'react';
import { E } from './engine.js';
import { Panel } from './parts.jsx';
import { day, dir, link as linkText, listed, msg, num, plural, reason, signed, t } from './words.js';

const BOX = { width: 220, height: 94 };
const GAP = { x: 76, y: 24 };
const PAD = 28;
const ZOOM = { least: .1, most: 1.6, step: 1.3 };
const VIEWS = [['critical', msg('Critical activities')], ['path', msg('Longest path only')]];

const left = column => PAD + column * (BOX.width + GAP.x);

/* The middle of each lane. A lane with only passing lines is a thin one. */
const LINE = 20;
function rowsOf(plan) {
  const full = new Set(plan.nodes.map(n => n.lane));
  const middles = [];
  let y = PAD;
  for (let lane = 0; lane < plan.lanes; lane += 1) {
    const height = full.has(lane) ? BOX.height + GAP.y : LINE;
    middles.push(y + (full.has(lane) ? BOX.height : LINE) / 2);
    y += height;
  }
  return { middle: lane => middles[lane], height: y - GAP.y + PAD };
}

/* Straight across a column, and a curve in the space between two. */
function route(edge, from, to, drop, middle) {
  const start = left(from.column) + BOX.width;
  const end = left(to.column) - 7;
  const y = middle(to.lane) + drop;
  /* A link that closes a loop goes back under its box and up beside the other. */
  if (edge.loop) {
    const under = middle(from.lane) + BOX.height / 2 + GAP.y / 2;
    return { path: `M${start} ${middle(from.lane)}h14V${under}H${end - 16}V${y}H${end}`, x: end - 20, y: y - 5 };
  }
  let path = `M${start} ${middle(from.lane)}`;
  let x = start;
  let at = middle(from.lane);
  const curve = (nextX, nextY) => { const half = (nextX - x) / 2; path += `C${x + half} ${at} ${nextX - half} ${nextY} ${nextX} ${nextY}`; x = nextX; at = nextY; };
  for (const p of edge.via) { curve(left(p.column), middle(p.lane)); x = left(p.column) + BOX.width; path += `H${x}`; }
  curve(end, y);
  return { path, x: end - 5, y: y - 5 };
}

/* Links into one box arrive side by side, in the order of where they come from. */
function drawn(plan, middle) {
  const place = new Map(plan.nodes.map(n => [n.i, n]));
  const into = new Map();
  for (const e of plan.edges) { if (!into.has(e.to)) into.set(e.to, []); into.get(e.to).push(e); }
  const last = e => e.via.length ? e.via[e.via.length - 1].lane : place.get(e.from).lane;
  return [...into.values()].flatMap(list => {
    const space = Math.min(18, (BOX.height - 20) / list.length);
    return list.slice().sort((a, b) => last(a) - last(b)).map((e, k) => ({ e, ...route(e, place.get(e.from), place.get(e.to), (k - (list.length - 1) / 2) * space, middle) }));
  });
}

/* A plain finish-to-start link needs no words. */
const mark = links => !links.length || links.length === 1 && links[0].type === 'FS' && links[0].lag === 0 ? '' : links.map(l => `${l.type}${l.lag === null ? ' ?' : l.lag ? ` ${signed(l.lag)}` : ''}`).join(', ');

function Diagram({ schedule, plan, picked, setPicked, hasPath }) {
  const box = useRef(null);
  const [zoom, setZoom] = useState(1);
  const { middle, height } = useMemo(() => rowsOf(plan), [plan]);
  const lines = useMemo(() => drawn(plan, middle), [plan, middle]);
  const width = PAD * 2 + plan.columns * (BOX.width + GAP.x) - GAP.x;
  const fit = () => setZoom(Math.max(.02, Math.min(1, box.current.clientWidth / width, innerHeight * .7 / height)));
  /* The side panel lies over one end of the diagram, on the left in Arabic, so
     the diagram gives up that space. On a phone the panel covers everything.
     Then bring the chosen activity into view. */
  useEffect(() => {
    const el = box.current;
    el.style.margin = '';
    const panel = picked === null ? null : document.querySelector('.drawer')?.getBoundingClientRect();
    if (panel && panel.width < innerWidth * .8) {
      const own = el.getBoundingClientRect();
      if (dir() === 'rtl') el.style.marginLeft = `${Math.max(0, panel.right - own.left + 8)}px`;
      else el.style.marginRight = `${Math.max(0, own.right - panel.left + 8)}px`;
    }
    const node = plan.nodes.find(n => n.i === picked);
    if (!node) return;
    const x = left(node.column) * zoom;
    const y = (middle(node.lane) - BOX.height / 2) * zoom;
    if (x < el.scrollLeft || x + BOX.width * zoom > el.scrollLeft + el.clientWidth) el.scrollLeft = Math.max(0, x - (el.clientWidth - BOX.width * zoom) / 2);
    if (y < el.scrollTop || y + BOX.height * zoom > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, y - 40);
  }, [picked, plan]);
  return <>
    <div className="gantt-tools">
      <ul className="legend" data-image>{hasPath && <><li><i data-kind="critical" />{t('Longest path (thick outline)')}</li><li><i data-kind="other" />{t('Other critical activity')}</li></>}</ul>
      <div className="actions"><button type="button" className="button" onClick={() => setZoom(z => Math.max(ZOOM.least, z / ZOOM.step))} disabled={zoom <= ZOOM.least}>{t('Zoom out')}</button><button type="button" className="button" onClick={() => setZoom(z => Math.min(ZOOM.most, z * ZOOM.step))} disabled={zoom >= ZOOM.most}>{t('Zoom in')}</button><button type="button" className="button" onClick={fit}>{t('Fit')}</button></div>
    </div>
    <div className="network" ref={box} role="region" aria-label={t('Network')} tabIndex={0} dir="ltr" style={{ height: `min(70vh, ${Math.ceil(height * zoom) + 18}px)` }}>
      <div style={{ width: width * zoom, height: height * zoom }}>
        <div className="network-sheet" data-image style={{ width, height, transform: `scale(${zoom})` }}>
          <svg width={width} height={height} aria-hidden="true">
            <defs><marker id="net-arrow" viewBox="0 0 6 6" refX="1" refY="3" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 6 3 0 6Z" /></marker></defs>
            {lines.map(({ e, path, x, y }) => (
              <g key={e.from + '>' + e.to} data-path={e.path || undefined} data-loop={e.loop || undefined} data-gap={e.gap || undefined} data-selected={e.from === picked || e.to === picked || undefined}>
                <path d={path} markerEnd="url(#net-arrow)" />
                {mark(e.links) && <text x={x} y={y} textAnchor="end">{mark(e.links)}</text>}
                <title>{e.gap ? t('The path goes through work that is not drawn') : listed(e.links.map(linkText))}</title>
              </g>))}
          </svg>
          {plan.nodes.map(n => {
            const a = schedule.activities[n.i];
            const float = a.totalFloat === null ? '' : t('Float {n}', { n: num(a.totalFloat) });
            const dates = E.isMilestone(a) ? day(a.finish ?? a.start) : [day(a.start), day(a.finish)].filter(Boolean).join(' – ');
            return (
              <button type="button" key={n.i} className="network-box" data-path={n.path || undefined} data-selected={n.i === picked || undefined} title={E.label(a)}
                style={{ left: left(n.column), top: middle(n.lane) - BOX.height / 2, width: BOX.width, height: BOX.height }} onClick={() => setPicked(n.i)}>
                <span className="network-top"><span className="task-id">{E.isMilestone(a) && <span aria-hidden="true">◆ </span>}{a.id}</span><span className="number" dir={dir()}>{float}</span></span>
                <b dir="auto">{a.name}</b>
                <small dir={dir()}>{dates || t('No dates')}</small>
                {n.path && <span className="hidden-text" dir={dir()}>{t('On the longest path')}</span>}
              </button>);
          })}
        </div>
      </div>
    </div>
  </>;
}

export function Network({ revision, picked, setPicked }) {
  const { schedule, report } = revision;
  const { path } = report.cpm;
  const views = useMemo(() => Object.fromEntries(VIEWS.map(([key]) => [key, E.network.choose(schedule, path, key)])), [schedule, path]);
  const [wanted, setWanted] = useState(null);
  /* With no critical float in the file, start with the page's own path. */
  const view = wanted ?? (views.critical.total ? 'critical' : 'path');
  const { shown, total } = views[view];
  const plan = useMemo(() => E.network.layout(schedule, shown, path), [schedule, shown, path]);
  const said = plural(total, 'activity', 'activities');
  return (
    <Panel id="network" image={shown.length > 0 && [revision.name]} title={t('Network of critical work')}
      note={view === 'critical' ? `${t('{n} with float of 0 or less in the file.', { n: said })}${report.cpm.ok ? ` ${t('The longest path is the one this page calculates.')}` : ''}` : t('{n} on the longest path to the finish, as this page calculates it. Dates and float come from the file.', { n: said })}
      actions={<div className="chips" role="group" aria-label={t('Show')}>{VIEWS.map(([key, name]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => setWanted(key)}>{t(name)}</button>)}</div>}>
      {!report.cpm.ok && <p>{t('The page could not calculate its own critical path.')} {reason(report.cpm.reason)}</p>}
      {shown.length ? <>
        <p data-image>{t('A line is finish-to-start unless it says otherwise. A number after the type is the lag in working days.')} <span data-screen>{t('Choose an activity to see its details.')}</span></p>
        {shown.length < total && <p data-image>{t('Only {n} are drawn: the longest path first, then the work that starts soonest.', { n: plural(shown.length, 'activity', 'activities') })}</p>}
        {plan.alone.length > 0 && <p data-image>{t('{n} at the bottom with no link to the others drawn here.', { n: plural(plan.alone.length, 'activity', 'activities') })}</p>}
        {plan.missing > 0 && view === 'critical' && <p data-image>{t('The longest path also has {n} not drawn here. A dotted line marks a break in it. “Longest path only” shows all of it.', { n: plural(plan.missing, 'activity', 'activities') })}</p>}
        {plan.edges.some(e => e.loop) && <p data-image>{t('A dashed line closes a loop.')}</p>}
        <Diagram key={view} {...{ schedule, plan, picked, setPicked }} hasPath={path.length > 0} />
      </> : <p className="empty">{view === 'critical' ? schedule.has.totalFloat ? t('No unfinished activity has float of 0 or less.') : t('This file does not state total float.') : t('There is no longest path to draw.')}</p>}
    </Panel>
  );
}
