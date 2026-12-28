import { useEffect, useMemo, useRef, useState } from 'react';
import { E, run } from './engine.js';
import { Facts, Icon, Panel, Said, Severity, useTip, useWidth } from './parts.jsx';
import { day, dir, listed, moved, num, plural, rule, signed, t, workDays } from './words.js';
import { Gantt } from './Timeline.jsx';
import { Waterfall } from './Waterfall.jsx';

/* One measure over the revisions. Points are the revisions; the line only joins them. */
function Trend({ title, values, names, at, onPick, format = String }) {
  const [ref, width] = useWidth(260);
  const [tip, tipProps] = useTip();
  const known = values.filter(v => v !== null);
  const low = Math.min(...known);
  const high = Math.max(...known);
  const x = k => 14 + (values.length < 2 ? 0 : k / (values.length - 1) * (width - 28));
  const y = v => 66 - (high === low ? .5 : (v - low) / (high - low)) * 50;
  let path = '';
  values.forEach((v, k) => { if (v !== null) path += (path && values[k - 1] !== null ? 'L' : 'M') + x(k) + ' ' + y(v); });
  return <figure className="trend"><figcaption>{title}<b>{values[at] === null ? t('Not stated') : format(values[at])}</b></figcaption>
    <div ref={ref} dir="ltr">{known.length > 0 && <svg width={width} height="80" role="img" aria-label={listed(values.map((v, k) => `${names[k]}: ${v === null ? t('not stated') : format(v)}`))}><path className="line" d={path} />{values.map((v, k) => v !== null && <circle key={k} cx={x(k)} cy={y(v)} r={k === at ? 6 : 4} data-on={k === at || undefined} />)}{values.map((v, k) => <rect key={k} className="hit" x={x(k) - Math.max(14, width / values.length / 2)} width={Math.max(28, width / values.length)} y="0" height="80" onClick={() => onPick(k)} {...tipProps(t('{name}: {value}', { name: names[k], value: v === null ? t('not stated') : format(v) }))} />)}</svg>}</div>{tip}</figure>;
}

export function Replay({ revision, revisions: open, demo }) {
  /* Files of another project may be open too. Its dates do not belong in this story. */
  const revisions = useMemo(() => open.filter(r => r.group === revision.group), [open, revision.group]);
  const others = revisions.length < open.length && t('Files that look like another project are open too. They are left out here.');
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState('');
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pace, setPace] = useState(2);
  const [stage, setStage] = useState(false);
  const [id, setId] = useState('');
  const box = useRef(null);
  useEffect(() => {
    if (revisions.length < 2) return;
    let live = true;
    setData(null);
    setProblem('');
    setAt(0);
    run('history', { revisions: revisions.map(r => ({ name: r.name, schedule: r.schedule, report: r.report })) }).then(v => { if (live) { setData({ revisions, value: v }); setAt(v.frames.length - 1); } }, e => { if (live) setProblem(e.message); });
    return () => { live = false; setPlaying(false); };
  }, [revisions]);
  const history = data && data.revisions === revisions ? data.value : null;
  const last = history ? history.frames.length - 1 : 0;
  useEffect(() => {
    if (!playing) return;
    if (at >= last) { setPlaying(false); return; }
    const timer = setTimeout(() => setAt(at + 1), 4000 / pace);
    return () => clearTimeout(timer);
  }, [playing, at, last, pace]);
  useEffect(() => { const end = () => setStage(!!document.fullscreenElement); document.addEventListener('fullscreenchange', end); return () => document.removeEventListener('fullscreenchange', end); }, []);
  /* Full screen has the browser's own Escape. Without it, this one does. */
  useEffect(() => { if (!stage) return; const leave = e => { if (e.key === 'Escape' && !document.fullscreenElement) setStage(false); }; document.addEventListener('keydown', leave); return () => document.removeEventListener('keydown', leave); }, [stage]);
  if (revisions.length < 2) return <Panel id="replay" title={t('Add a revision to replay the project')}><p>{t('Open two or more updates of the same project. The page steps through them and shows when each problem appeared.')}</p>{others && <p>{others}</p>}</Panel>;
  if (problem) return <p className="problem" role="alert"><Said text={problem} /></p>;
  if (!history) return <p className="busy" role="status"><span className="sweep" aria-hidden="true" />{t('Lining up the revisions')}</p>;
  const { frames } = history;
  const f = frames[at];
  const here = revisions[f.source];
  const names = frames.map(x => x.name);
  const project = demo?.name || here.schedule.project.name || f.name;
  const critical = here.schedule.activities.filter(a => a.type !== 'summary' && f.critical.has(a.id)).sort((p, q) => (p.start ?? 0) - (q.start ?? 0)).map(a => ({ a }));
  const events = history.events.filter(e => e.r === at);
  const milestones = [...new Map(frames.flatMap(x => x.milestones).filter(m => m.key).map(m => [m.key, m.name]))];
  const worst = Math.max(1, ...history.heat.flatMap(h => h.values.map(v => Math.abs(v?.slip || 0))));
  const rise = history.issues.filter(i => i.first === at);
  const track = id ? E.trackOf(history, revisions, id) : null;
  const move = n => { setPlaying(false); setAt(Math.max(0, Math.min(last, n))); };
  const present = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await box.current.requestFullscreen(); } catch { setStage(!stage); } };
  return <div ref={box} className={stage ? 'stage' : undefined}>
    <Panel id="replay" image={[project, t('This picture is at {name}', { name: f.name }), t('From left to right: {names}', { names: names.join(' · ') })]} title={<bdi>{f.name}</bdi>} note={t('Each step is a real revision. Nothing between two revisions is estimated.')} actions={<button type="button" className="button" onClick={present}>{stage ? t('Leave presentation') : t('Present')}</button>}>
      {others && <p>{others}</p>}
      <div className="player"><button type="button" className="icon-button" aria-label={t('Previous revision')} disabled={!at} onClick={() => move(at - 1)}><Icon name={dir() === 'rtl' ? 'next' : 'back'} /></button>
        <button type="button" className="icon-button primary" aria-label={playing ? t('Pause') : t('Play')} onClick={() => { if (!playing && at === last) setAt(0); setPlaying(!playing); }}><Icon name={playing ? 'pause' : 'play'} /></button>
        <button type="button" className="icon-button" aria-label={t('Next revision')} disabled={at === last} onClick={() => move(at + 1)}><Icon name={dir() === 'rtl' ? 'back' : 'next'} /></button>
        <input type="range" min="0" max={last} step="1" value={at} aria-label={t('Revision')} aria-valuetext={f.name} onChange={e => move(Number(e.target.value))} />
        <Field2 pace={pace} setPace={setPace} /></div>
      <Facts items={[[t('Data date'), day(f.dataDate) || t('Not stated')], [t('Finish moved'), f.finish === null || frames[0].finish === null ? t('Not stated') : f.finish === frames[0].finish ? t('No change') : moved(f.finish - frames[0].finish), at ? t('since {name}', { name: frames[0].name }) : ''], [t('Finished'), t('{n} of {total}', { n: f.done, total: f.total })], [t('Open findings'), f.findings, t('{n} new here', { n: rise.length })]]} />
      <div className="trends" data-image>
        <Trend title={t('Forecast finish')} values={frames.map(x => x.finish)} names={names} at={at} onPick={move} format={day} />
        <Trend title={t('Health score')} values={frames.map(x => x.health)} names={names} at={at} onPick={move} />
        <Trend title={t('Lowest float')} values={frames.map(x => x.worstFloat)} names={names} at={at} onPick={move} format={workDays} />
        <Trend title={t('Critical activities')} values={frames.map(x => x.criticalCount)} names={names} at={at} onPick={move} />
        <Trend title={t('Work remaining')} values={frames.map(x => x.remaining)} names={names} at={at} onPick={move} format={v => t('{n} activity days', { n: Math.round(v).toLocaleString('en') })} />
        <Trend title={t('Findings')} values={frames.map(x => x.findings)} names={names} at={at} onPick={move} />
      </div>
    </Panel>
    <Panel id="events" title={at ? t('What changed since {name}', { name: frames[at - 1].name }) : t('The starting point')}>{events.length ? <ul className="events">{events.slice(0, stage ? 6 : 40).map((e, k) => <li key={k}><Severity level={e.severity} /><span><Said text={e.text} /></span></li>)}</ul> : <p>{at ? t('No major change.') : t('Later revisions are compared with this one.')}</p>}</Panel>
    {critical.length > 0 && <Panel id="critical" image={[f.name]} title={t('Critical path in this revision')} note={t('{n} with no float left.', { n: plural(critical.length, 'activity', 'activities') })}><Gantt schedule={here.schedule} rows={critical} dataDate={f.dataDate} picked={null} setPicked={i => setId(here.schedule.activities[i].id)} height="46vh" critical={f.critical} /></Panel>}
    <Waterfall frames={frames} project={project} />
    <Panel id="milestones" title={t('Milestone dates by revision')} note={t('Calendar days moved since the first revision that has the milestone.')}>
      <div className="preview" tabIndex={0} role="region" aria-label={t('Milestones')}><table><thead><tr><th scope="col">{t('Milestone')}</th>{names.map((n, k) => <th key={n} scope="col" aria-current={k === at ? 'step' : undefined}><bdi>{n}</bdi></th>)}</tr></thead><tbody>{milestones.slice(0, 30).map(([mid, name]) => { const days = frames.map(x => x.milestones.find(m => m.key === mid)?.finish ?? null); const base = days.find(d => d !== null); return <tr key={mid}><th scope="row"><bdi>{name}</bdi></th>{days.map((d, k) => <td key={k} className="number" aria-current={k === at ? 'step' : undefined}>{d === null ? t('Not in it') : <>{day(d)}{d !== base && <small> {signed(d - base)}</small>}</>}</td>)}</tr>; })}</tbody></table></div></Panel>
    <Panel id="heat" title={t('Slip by area')} note={t('Average calendar days the finish moved since the first revision. Darker means a larger move.')}>
      <div className="preview" tabIndex={0} role="group" aria-label={t('Slip by area')}><table className="heatmap"><thead><tr><th scope="col">{t('Area')}</th>{names.map(n => <th key={n} scope="col"><bdi>{n}</bdi></th>)}</tr></thead><tbody>{history.heat.map(h => <tr key={h.wbs}><th scope="row"><bdi>{h.wbs === 'No WBS' ? t('No WBS') : h.wbs}</bdi></th>{h.values.map((v, k) => <td key={k} className="number" data-way={v && v.slip > 0 ? 'late' : v && v.slip < 0 ? 'early' : undefined} style={{ '--part': v?.slip ? Math.abs(v.slip) / worst : 0 }}>{v && v.slip !== null ? signed(Math.round(v.slip) || 0) : ''}</td>)}</tr>)}</tbody></table></div></Panel>
    <Panel id="history" title={t('History of one activity')}><div className="field"><label htmlFor="one">{t('Activity ID')}</label><input id="one" list="ids" value={id} onChange={e => setId(e.target.value.trim())} placeholder={critical[0]?.a.id} /><datalist id="ids">{here.schedule.activities.filter(a => a.type !== 'summary' && a.id).slice(0, 2000).map(a => <option key={a.i} value={a.id}>{a.name}</option>)}</datalist></div>
      {track && (track.some(o => o.present) ? <div className="preview" tabIndex={0} role="region" aria-label={t('Activity history')}><table><thead><tr><th scope="col">{t('Revision')}</th><th scope="col">{t('Finish')}</th><th scope="col">{t('Total float')}</th><th scope="col">{t('Findings')}</th></tr></thead><tbody>{track.map(o => <tr key={o.r}><th scope="row"><bdi>{names[o.r]}</bdi></th><td className="number">{o.present ? day(o.finish) || t('Not stated') : t('Not in it')}</td><td className="number">{o.present && o.totalFloat !== null ? num(o.totalFloat) : ''}</td><td>{listed(o.checks.map(c => rule(c).name))}</td></tr>)}</tbody></table></div> : <p>{t('No revision has an activity {id}.', { id })}</p>)}</Panel>
  </div>;
}
const Field2 = ({ pace, setPace }) => <div className="field"><label htmlFor="pace">{t('Speed')}</label><select id="pace" value={pace} onChange={e => setPace(Number(e.target.value))}><option value="1">{t('Slow')}</option><option value="2">{t('Normal')}</option><option value="4">{t('Fast')}</option></select></div>;
