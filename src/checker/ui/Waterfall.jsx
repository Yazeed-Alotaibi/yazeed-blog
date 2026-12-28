import { useState } from 'react';
import { E } from './engine.js';
import { Panel, useMedia, useTip, useWidth } from './parts.jsx';
import { day, facing, listed, moved, t } from './words.js';

const ROW = 40;
const LATEST = '';

/* One row for each revision. A bar runs from the date before to the date now,
   so the bars add up to the whole move in the last row. Later is to the right
   in both languages, like the other time charts. */
function Steps({ names, values }) {
  const [ref, width] = useWidth();
  const [tip, tipProps] = useTip();
  const narrow = useMedia('(max-width: 44rem)');
  const steps = E.waterfall(values);
  const known = values.filter(v => v !== null);
  const label = Math.min(220, width * .34);
  const end = narrow ? 74 : 190;
  const low = Math.min(...known);
  const high = Math.max(...known);
  const x = d => label + 14 + (high === low ? .5 : (d - low) / (high - low)) * Math.max(20, width - label - end - 28);
  const shift = n => n ? facing(moved(n, 'd')) : '0';
  const rows = steps.map(s => ({ ...s, name: names[s.r],
    say: s.to === null ? t('Not stated') : s.move === null ? t('starts at {date}', { date: day(s.to) }) : t('{move}, from {from} to {to}', { move: moved(s.move), from: day(s.from), to: day(s.to) }) + (s.since < s.r - 1 ? ` (${t('since {name}', { name: names[s.since] })})` : '') }));
  const total = { r: steps.length, name: t('Whole move'), from: known[0], to: known[known.length - 1], move: known[known.length - 1] - known[0], whole: true };
  total.say = t('{move}, from {from} to {to}', { move: moved(total.move), from: day(total.from), to: day(total.to) });
  const all = [...rows, total];
  /* The thin line that carries a date down to the row where the next bar starts. */
  const joins = rows.filter(s => s.from !== null);
  return <div ref={ref} className="chart" dir="ltr" data-image>
    <svg width={width} height={all.length * ROW + 4} role="img" aria-label={listed(all.map(s => `${s.name}: ${s.say}`))}>
      <line className="axis" x1="0" x2={width} y1={rows.length * ROW + 1} y2={rows.length * ROW + 1} />
      {joins.map(s => <line key={s.r} className="join" x1={x(s.from)} x2={x(s.from)} y1={s.since * ROW + ROW / 2} y2={s.r * ROW + ROW / 2} />)}
      {all.map((s, k) => { const y = k * ROW + ROW / 2; const bar = s.move !== null && s.move !== 0; return <g key={k} className="move step" data-way={s.move > 0 ? 'late' : s.move < 0 ? 'early' : 'same'} data-whole={s.whole}>
        <foreignObject x="0" y={y - 14} width={label} height="28"><div className="clip" dir="auto">{s.name}</div></foreignObject>
        {bar && <rect x={Math.min(x(s.from), x(s.to))} width={Math.max(3, Math.abs(x(s.to) - x(s.from)))} y={y - 9} height="18" rx="2" />}
        {s.to !== null && !bar && <path d={`M${x(s.to)} ${y - 7}l7 7-7 7-7-7Z`} />}
        {!narrow && s.to !== null && <text x={width - 74} y={y + 4} textAnchor="end">{facing(day(s.to))}</text>}
        <text x={width} y={y + 4} textAnchor="end">{s.to === null ? facing(t('Not stated')) : s.move === null ? '' : shift(s.move)}</text>
        <rect className="hit" x="0" width={width} y={k * ROW} height={ROW} {...tipProps(t('{name}: {value}', { name: s.name, value: s.say }))} /></g>; })}
    </svg>{tip}</div>;
}

export function Waterfall({ frames, project }) {
  const [chosen, setChosen] = useState(LATEST);
  const milestones = [...new Map(frames.flatMap(f => f.milestones).filter(m => m.key).map(m => [m.key, m])).values()];
  const at = milestones.some(m => m.key === chosen) ? chosen : LATEST;
  const values = frames.map(f => at === LATEST ? f.finish : f.milestones.find(m => m.key === at)?.finish ?? null);
  const known = values.filter(v => v !== null).length;
  const nameOf = ({ id, name }) => [id, name].filter(Boolean).join(' ');
  const said = at === LATEST ? t('Latest finish in the file') : nameOf(milestones.find(m => m.key === at));
  return <Panel id="waterfall" image={known > 1 && [project, said]} title={t('How each revision moved the date')} note={t('Calendar days. A bar shows how far one revision moved the date. It does not show who or what caused it.')}>
    <div className="field picker"><label htmlFor="moved-date">{t('Date')}</label><select id="moved-date" value={at} onChange={e => setChosen(e.target.value)}><option value={LATEST}>{t('Latest finish in the file')}</option>{milestones.map(m => <option key={m.key} value={m.key}>{nameOf(m)}</option>)}</select></div>
    {known > 1 ? <Steps names={frames.map(f => f.name)} values={values} /> : <p>{t('Fewer than two revisions state this date.')}</p>}
  </Panel>;
}
