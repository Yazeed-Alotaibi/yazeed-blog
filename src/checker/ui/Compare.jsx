import { useEffect, useMemo, useState } from 'react';
import { E, run, saveSheet, fileName } from './engine.js';
import { DataTable, Facts, Panel, Said, SEVERITY, Severity, useTip, useWidth } from './parts.jsx';
import { changesSheet } from './sheets.js';
import { changed, day, dir, facing, heard, listed, moved, plural, t } from './words.js';
import { Gantt } from './Timeline.jsx';

/* Two dates per milestone on one time axis: hollow before, filled now. */
const MOST = 24;
function Moves({ list }) {
  const [ref, width] = useWidth();
  const [tip, tipProps] = useTip();
  const dated = list.filter(m => m.from !== null && m.to !== null).sort((a, b) => a.to - b.to);
  const rows = dated.slice(0, MOST);
  if (!rows.length) return <p>{t('No milestone with a date appears in both revisions.')}</p>;
  const names = Math.min(260, width * .42);
  const low = Math.min(...rows.flatMap(m => [m.from, m.to]));
  const high = Math.max(...rows.flatMap(m => [m.from, m.to]));
  const x = d => names + 12 + (d - low) / Math.max(1, high - low) * (width - names - 84);
  return <div ref={ref} className="chart" dir="ltr" data-image>
    <ul className="legend"><li><i data-kind="before" />{t('Before')}</li><li><i data-kind="now" />{t('Now')}</li></ul>
    {dated.length > MOST && <p dir={dir()}>{t('The first {n} of {total} by date.', { n: MOST, total: dated.length.toLocaleString('en') })}</p>}
    <svg width={width} height={rows.length * 30 + 6} role="img" aria-label={listed(rows.map(m => `${m.name}: ${moved(m.variance)}`))}>
      {rows.map((m, k) => { const y = k * 30 + 16; return <g key={k} className="move" data-way={m.variance > 0 ? 'late' : m.variance < 0 ? 'early' : 'same'}>
        <foreignObject x="0" y={y - 14} width={names} height="28"><div className="clip" dir="auto">{m.name}</div></foreignObject>
        <line x1={x(m.from)} x2={x(m.to)} y1={y} y2={y} /><circle className="before" cx={x(m.from)} cy={y} r="5" /><circle className="now" cx={x(m.to)} cy={y} r="5" />
        <text x={Math.max(x(m.from), x(m.to)) + 12} y={y + 4}>{m.variance ? facing(moved(m.variance, 'd')) : '0'}</text>
        <rect className="hit" x="0" width={width} y={y - 15} height="30" {...tipProps(t('{name}: {from} to {to}', { name: m.name, from: day(m.from), to: day(m.to) }))} /></g>; })}
    </svg>{tip}</div>;
}

const NONE = new Map();

export function Compare({ revision, revisions, setPicked, picked, decisions, decide }) {
  const at = revisions.indexOf(revision);
  const [baseKey, setBaseKey] = useState(null);
  const base = revisions.find(r => r.key === baseKey && r !== revision) || revisions[at - 1] || revisions.find(r => r !== revision);
  const [result, setResult] = useState(null);
  const [problem, setProblem] = useState('');
  const [kind, setKind] = useState('');
  const [severity, setSeverity] = useState('');
  const pair = `${base?.key}>${revision.key}`;
  const matches = decisions.get(pair) || NONE;
  const first = revisions[0];
  const firstPair = `${first?.key}>${revision.key}`;
  const firstMatches = decisions.get(firstPair) || NONE;
  const setMatches = next => decide(pair, next);
  useEffect(() => setKind(''), [pair]);
  useEffect(() => {
    if (!base) return;
    let live = true;
    setProblem('');
    run('compare', { base: base.source, current: revision.source, matches }).then(value => { if (live) setResult({ value, base, revision }); }, error => { if (live) setProblem(error.message); });
    return () => { live = false; };
  }, [base, revision, matches]);
  const ready = result && result.base === base && result.revision === revision;
  const overlay = useMemo(() => ready ? E.applyBaseline(revision.source, base.source, result.value) : null, [ready, result]);
  const third = useMemo(() => revisions.length > 2 && first !== base && first !== revision ? E.threeWay(first.source, base.source, revision.source, { baseline: firstMatches, previous: matches }) : null, [revisions, first, base, revision, firstMatches, matches]);
  if (!base) return <Panel id="compare" title={t('Add a revision to compare')}><p>{t('Open an earlier baseline or update of this project with “Add a revision”. The page then lists what was added, deleted, moved or relinked.')}</p></Panel>;
  if (problem) return <p className="problem" role="alert"><Said text={problem} /></p>;
  const picker = <div className="field picker"><label htmlFor="against">{t('Compare {name} with', { name: revision.name })}</label><select id="against" value={base.key} onChange={e => setBaseKey(Number(e.target.value))}>{revisions.filter(r => r !== revision).map(r => <option key={r.key} value={r.key}>{r.name}</option>)}</select></div>;
  if (!ready) return <Panel id="compare" title={t('Comparing')}>{picker}<p className="busy" role="status"><span className="sweep" aria-hidden="true" />{t('Matching activities')}</p></Panel>;
  const { value } = result;
  const { summary } = value;
  const kinds = E.KINDS.filter(k => summary.counts[k.key]);
  const rows = value.changes.filter(c => (!kind || c.kind === kind) && (!severity || c.severity === severity));
  const label = new Map(E.KINDS.map(k => [k.key, heard(k.label)]));
  const gone = new Map(value.deleted.map(b => [b, true]));
  const ganttRows = overlay.activities.filter(a => a.type !== 'summary' && a.finish !== null && a.baseFinish !== null && a.finish !== a.baseFinish).map(a => ({ a }));
  const slip = summary.finishVariance;
  const pictured = [revision.name, t('Compared with {name}', { name: base.name })];
  return <>
    <Panel id="compare" title={slip === null ? t('What changed') : slip > 0 ? t('The finish moved {n} later', { n: plural(slip, 'day') }) : slip < 0 ? t('The finish moved {n} earlier', { n: plural(-slip, 'day') }) : t('The finish did not move')} note={t('A later date shows that work moved. It does not show who or what caused it.')}
      actions={<button type="button" className="button" onClick={() => saveSheet(changesSheet(value, base.name, revision.name), `${fileName(revision.name)} - changes since ${fileName(base.name)}`, t('Schedule changes'))}>{t('Download changes (Excel)')}</button>}>
      {picker}
      <Facts items={[[t('Finish'), day(summary.finishTo) || t('Not stated'), summary.finishFrom !== null ? t('was {value}', { value: day(summary.finishFrom) }) : ''], [t('Critical activities'), summary.criticalTo ?? t('Not stated'), summary.criticalFrom !== null ? t('was {value}', { value: summary.criticalFrom }) : ''], [t('Negative float'), summary.negativeTo ?? t('Not stated'), summary.negativeFrom !== null ? t('was {value}', { value: summary.negativeFrom }) : ''], [t('Matched activities'), summary.matched], [t('Added'), value.added.length], [t('Deleted'), value.deleted.length]]} />
      {summary.recovery.length > 0 && <div className="note"><h3>{t('Possible recovery or acceleration')}</h3><ul>{summary.recovery.map((r, k) => <li key={k}><Said text={r.text} /></li>)}</ul></div>}
    </Panel>
    {(value.ambiguous.length > 0 || matches.size > 0) && <Panel id="match" title={t('Decide these matches')} note={t('These could be the same work under a new ID. They count as added and deleted until you decide.')}>
      <ul className="match">{value.ambiguous.slice(0, 30).map(m => { const c = revision.source.activities[m.c]; return <li key={m.c}><div><b><bdi>{E.label(c)}</bdi></b><small><Said text={m.why} /></small></div><div className="field"><label htmlFor={'match-' + m.c}>{t('Same as')}</label><select id={'match-' + m.c} defaultValue="" onChange={e => { const next = new Map(matches); next.set(m.c, e.target.value === 'none' ? null : Number(e.target.value)); setMatches(next); }}><option value="" disabled>{t('Choose')}</option>{m.candidates.map(b => <option key={b} value={b}>{E.label(base.source.activities[b])}</option>)}<option value="none">{t('None of these. It is new.')}</option></select></div></li>; })}</ul>
      {value.ambiguous.length > 30 && <p>{t('{n} more after these.', { n: value.ambiguous.length - 30 })}</p>}
      {matches.size > 0 && <button type="button" className="link" onClick={() => setMatches(new Map())}>{t('Undo my {n}', { n: plural(matches.size, 'decision') })}</button>}
    </Panel>}
    <Panel id="moves" image={value.milestones.some(m => m.from !== null && m.to !== null) && pictured} title={t('Milestones')} note={t('Calendar days between the two revisions.')}><Moves list={value.milestones} /></Panel>
    <Panel id="changes" title={plural(rows.length, 'change')}>
      <div className="chips" role="group" aria-label={t('Kind of change')}><button type="button" aria-pressed={!kind} onClick={() => setKind('')}>{t('All {n}', { n: value.changes.length.toLocaleString('en') })}</button>{kinds.map(k => <button type="button" key={k.key} aria-pressed={kind === k.key} onClick={() => setKind(kind === k.key ? '' : k.key)}>{label.get(k.key)} {summary.counts[k.key].toLocaleString('en')}</button>)}</div>
      <div className="filters"><div className="field"><label htmlFor="severity">{t('Severity')}</label><select id="severity" value={severity} onChange={e => setSeverity(e.target.value)}><option value="">{t('Any severity')}</option>{Object.entries(SEVERITY).map(([k, n]) => <option key={k} value={k}>{t(n)}</option>)}</select></div></div>
      <DataTable label={t('Changes')} rows={rows} rowKey={c => c.k} selected={c => c.c !== null && c.c === picked} onOpen={c => { if (c.c !== null) setPicked(c.c); }} openLabel={c => `${c.id} ${c.name}`} empty={t('No change matches these filters.')} columns={[
        { key: 'id', label: t('Activity'), width: 280, render: c => <><span className="task-id">{c.id}</span> {c.name}{gone.has(c.b) && c.c === null ? ` (${t('deleted')})` : ''}</>, sort: c => c.id || c.name },
        { key: 'kind', label: t('Change'), width: 180, brief: true, render: c => label.get(c.kind), sort: c => label.get(c.kind) }, { key: 'severity', label: t('Severity'), width: 110, brief: true, render: c => <Severity level={c.severity} />, sort: c => ['critical', 'major', 'minor'].indexOf(c.severity) },
        { key: 'from', label: t('Before'), width: 170, render: c => <span title={changed(c.kind, c.from)}>{changed(c.kind, c.from)}</span> }, { key: 'to', label: t('Now'), width: 170, render: c => <span title={changed(c.kind, c.to)}>{changed(c.kind, c.to)}</span> },
        { key: 'variance', label: t('Difference'), width: 150, number: true, render: c => c.variance === null ? '' : moved(c.variance, c.unit), sort: c => c.variance }, { key: 'action', label: t('What to check'), width: 420, render: c => <span title={heard(c.action)}><Said text={c.action} /></span> }, { key: 'wbs', data: true, label: t('WBS'), width: 260, render: c => c.wbs, sort: c => c.wbs }]} />
    </Panel>
    {ganttRows.length > 0 && <Panel id="overlay" image={pictured} title={t('Moved activities on the timeline')} note={t('Thin bars show {name}.', { name: base.name })}><Gantt schedule={overlay} rows={ganttRows} dataDate={revision.report.dataDate} picked={picked} setPicked={setPicked} height="50vh" /></Panel>}
    {third && <Panel id="three" title={t('{first}, {second} and {third}', { first: revisions[0].name, second: base.name, third: revision.name })} note={t('Finish dates side by side.')}><DataTable label={t('Three revisions')} rows={third} rowKey={r => r.id + r.name} columns={[
      { key: 'id', label: t('Activity'), width: 300, render: r => <><span className="task-id">{r.id}</span> {r.name}</>, sort: r => r.id }, ...[['baseline', revisions[0].name], ['previous', base.name], ['current', revision.name]].map(([k, n]) => ({ key: k, label: n, width: 150, number: true, brief: k === 'current', render: r => r[k] ? day(r[k].finish) : t('Not in it'), sort: r => r[k]?.finish })),
      { key: 'v', label: t('Since the first'), width: 140, number: true, brief: true, render: r => r.finishVariance === null ? '' : moved(r.finishVariance), sort: r => r.finishVariance }, { key: 'm', label: t('Since the last'), width: 140, number: true, render: r => r.finishMovement === null ? '' : moved(r.finishMovement), sort: r => r.finishMovement }]} /></Panel>}
  </>;
}
