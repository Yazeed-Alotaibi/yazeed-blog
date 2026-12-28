import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { E, save, saveSheet, fileName } from './engine.js';
import { DataTable, Facts, Icon, Panel, Severity } from './parts.jsx';
import { constraint, constraintName, day, dir, evidence, link, listed, msg, num as number, plural, rule, t, workDays } from './words.js';
import { Views } from './Views.jsx';
import { activityCsv, activitySheet } from './sheets.js';

export const STATUS = { open: msg('Not started'), active: msg('In progress'), done: msg('Finished') };
export const TYPE = { task: msg('Activity'), start: msg('Start milestone'), finish: msg('Milestone'), loe: msg('Level of effort'), summary: msg('Summary') };
const SHOW = [
  ['all', msg('All activities'), () => true], ['found', msg('With findings'), r => r.found.length > 0], ['critical', msg('Critical'), r => r.a.totalFloat !== null && r.a.totalFloat <= 0.01 && r.a.status !== 'done'],
  ['negative', msg('Negative float'), r => r.a.totalFloat < -0.01], ['open', msg('Unfinished'), r => r.a.status !== 'done'], ['milestones', msg('Milestones'), r => E.isMilestone(r.a)]
];

export function useRows({ schedule, report }, filter) {
  const all = useMemo(() => {
    const found = new Map();
    for (const f of report.findings) if (f.i !== null) { if (found.has(f.i)) found.get(f.i).push(f); else found.set(f.i, [f]); }
    const scored = new Set(report.checks.filter(c => c.limit !== null).map(c => c.key));
    return schedule.activities.filter(a => a.type !== 'summary').map(a => { const every = found.get(a.i) || []; return { a, every, found: every.filter(f => scored.has(f.check)), wbs: a.wbs.join(' / ') }; });
  }, [schedule, report]);
  const rows = useMemo(() => {
    const words = filter.q.toLowerCase().split(/\s+/).filter(Boolean);
    const show = SHOW.find(s => s[0] === filter.show)?.[2] || (() => true);
    return all.filter(r => show(r) && (!filter.check || r.every.some(f => f.check === filter.check)) &&
      (!filter.wbs || r.wbs === filter.wbs || r.wbs.startsWith(filter.wbs + ' / ')) &&
      words.every(w => (r.a.id + ' ' + r.a.name + ' ' + r.wbs).toLowerCase().includes(w)));
  }, [all, filter]);
  return [rows, all];
}

export function Filters({ revision, filter, setFilter, all }) {
  const areas = useMemo(() => {
    const names = new Set();
    for (const r of all) for (let n = 1; n <= Math.min(3, r.a.wbs.length); n += 1) names.add(r.a.wbs.slice(0, n).join(' / '));
    return [...names].slice(0, 400);
  }, [all]);
  /* A filter from a saved view or another revision stays visible even when nothing here matches it. */
  const checks = revision.report.checks.filter(c => c.found > 0 || c.key === filter.check);
  const named = filter.wbs && !areas.includes(filter.wbs) ? [filter.wbs, ...areas] : areas;
  const on = filter.check || filter.wbs || filter.q || filter.show !== 'all';
  return (
    <div className="filters">
      <div className="field"><label htmlFor="find">{t('Find')}</label><input id="find" type="search" maxLength={2000} placeholder={t('ID, name or WBS')} value={filter.q} onChange={e => setFilter({ ...filter, q: e.target.value })} /></div>
      <div className="field"><label htmlFor="show">{t('Show')}</label><select id="show" value={filter.show} onChange={e => setFilter({ ...filter, show: e.target.value })}>{SHOW.map(([k, n]) => <option key={k} value={k}>{t(n)}</option>)}</select></div>
      <div className="field"><label htmlFor="check">{t('Check')}</label><select id="check" value={filter.check} onChange={e => setFilter({ ...filter, check: e.target.value })}><option value="">{t('Any check')}</option>{checks.map(c => <option key={c.key} value={c.key}>{rule(c.key).name} ({c.found ?? t('Not checked')})</option>)}</select></div>
      {named.length > 0 && <div className="field"><label htmlFor="wbs">{t('WBS')}</label><select id="wbs" value={filter.wbs} onChange={e => setFilter({ ...filter, wbs: e.target.value })}><option value="">{t('Every area')}</option>{named.map(n => <option key={n} value={n}>{n}</option>)}</select></div>}
      {on && <button type="button" className="link" onClick={() => setFilter({ check: '', wbs: '', q: '', show: 'all' })}>{t('Clear filters')}</button>}
    </div>
  );
}

/* How many rows are left after filtering. */
export const shownOf = (rows, all) => rows.length === all.length ? plural(all.length, 'activity', 'activities') : t('{n} of {total}', { n: rows.length.toLocaleString('en'), total: plural(all.length, 'activity', 'activities') });
const num = v => v === null ? '' : number(v);
export function Register({ revision, filter, setFilter, table, setTable, views, setViews, picked, setPicked }) {
  const { schedule, report } = revision;
  const [rows, all] = useRows(revision, filter);
  const { hidden, grouped, closed } = table;
  const setClosed = next => setTable({ ...table, closed: next });
  const sort = [table.sort, change => setTable(old => ({ ...old, sort: change(old.sort) }))];
  const root = useMemo(() => grouped && schedule.has.wbs ? E.tree.tree(rows) : null, [grouped, rows, schedule]);
  const arrange = useCallback(sorted => E.tree.flatten(root, sorted, closed), [root, closed]);
  const toggle = key => { const next = new Set(closed); if (next.has(key)) next.delete(key); else next.add(key); setClosed(next); };
  const groups = root && { arrange, closed, toggle, name: g => <><bdi>{g.name || t('No WBS')}</bdi><small>{plural(g.count, 'activity', 'activities')}</small></> };
  const arabic = dir() === 'rtl';
  const dated = arabic ? 145 : 120;  /* Arabic months are written in full */
  /* With one check chosen, every row left has a finding of that check. */
  const flagged = g => filter.check ? g.count : g.found;
  const columns = [
    { key: 'id', label: t('Activity'), width: 300, render: r => <><span className="task-id">{r.a.id}</span> {r.a.name}</>, sort: r => r.a.id || r.a.name },
    { key: 'findings', label: t('Findings'), width: arabic ? 185 : 250, render: r => { const list = filter.check ? r.every.filter(f => f.check === filter.check) : r.found; return list.length ? <span title={list.map(f => evidence(f, revision)).join('\n')}>{filter.check ? evidence(list[0], revision) : listed([...new Set(list.map(f => rule(f.check).name))])}</span> : ''; }, total: g => flagged(g) ? t('In {n}', { n: plural(flagged(g), 'activity', 'activities') }) : '', sort: r => -r.found.length || null },
    { key: 'totalFloat', label: t('Total float'), width: 105, number: true, brief: true, render: r => <span data-low={r.a.totalFloat < -0.01 || undefined}>{num(r.a.totalFloat)}</span>, total: g => <span data-low={g.low < -0.01 || undefined}>{num(g.low)}</span>, sort: r => r.a.totalFloat, has: schedule.has.totalFloat },
    { key: 'duration', label: t('Duration'), width: 100, number: true, render: r => num(r.a.duration), sort: r => r.a.duration, has: schedule.has.duration },
    { key: 'start', label: t('Start'), width: dated, number: true, render: r => day(r.a.start), total: g => day(g.start), sort: r => r.a.start, has: schedule.has.dates },
    { key: 'finish', label: t('Finish'), width: dated, number: true, brief: true, render: r => day(r.a.finish), total: g => day(g.finish), sort: r => r.a.finish, has: schedule.has.dates },
    { key: 'status', label: t('Status'), width: 120, render: r => t(STATUS[r.a.status]), sort: r => ['open', 'active', 'done'].indexOf(r.a.status) },
    { key: 'baseFinish', label: t('Baseline finish'), width: Math.max(130, dated), number: true, render: r => day(r.a.baseFinish), sort: r => r.a.baseFinish, has: schedule.has.baseline },
    { key: 'baseStart', label: t('Baseline start'), width: Math.max(130, dated), number: true, render: r => day(r.a.baseStart), sort: r => r.a.baseStart, has: schedule.has.baseline },
    { key: 'remaining', label: t('Remaining'), width: 105, number: true, render: r => num(r.a.remaining), sort: r => r.a.remaining, has: schedule.has.remaining },
    { key: 'freeFloat', label: t('Free float'), width: 105, number: true, render: r => num(r.a.freeFloat), sort: r => r.a.freeFloat, has: schedule.has.freeFloat },
    { key: 'constraint', label: t('Constraint'), width: 200, render: r => listed(r.a.constraints.map(c => constraintName(c.type))), sort: r => r.a.constraints[0]?.type, has: schedule.has.constraints },
    { key: 'calendar', data: true, label: t('Calendar'), width: 160, render: r => schedule.calendars.get(r.a.calendar)?.name || '', sort: r => schedule.calendars.get(r.a.calendar)?.name },
    { key: 'wbs', data: true, label: t('WBS'), width: 320, render: r => <span title={r.wbs}>{r.wbs}</span>, sort: r => r.wbs, has: schedule.has.wbs }
  ].filter(c => c.has !== false);
  return (
    <Panel id="register" title={shownOf(rows, all)}
      note={root ? t('A heading shows the lowest float of unfinished work, the first start and the last finish below it.') : ''}
      actions={<>
        {schedule.has.wbs && <label className="tick"><input type="checkbox" checked={grouped} onChange={e => setTable({ ...table, grouped: e.target.checked })} />{t('Group by WBS')}</label>}
        {root && <><button type="button" className="button" onClick={() => setClosed(new Set())}>{t('Open all')}</button><button type="button" className="button" onClick={() => setClosed(new Set(E.tree.keysOf(root)))}>{t('Close all')}</button></>}
        <details className="menu"><summary className="button">{t('Columns')}</summary><div>{columns.slice(1).map(c => <label className="tick" key={c.key}><input type="checkbox" checked={!hidden.includes(c.key)} onChange={() => setTable({ ...table, hidden: hidden.includes(c.key) ? hidden.filter(k => k !== c.key) : [...hidden, c.key] })} />{c.label}</label>)}</div></details>
        <Views {...{ views, setViews }} now={{ hidden, grouped, sort: table.sort, filter }} apply={v => { setTable({ hidden: v.hidden, grouped: v.grouped, sort: v.sort, closed: new Set() }); setFilter(v.filter); }} />
        <button type="button" className="button" disabled={!rows.length} onClick={() => saveSheet(activitySheet(revision.name, schedule, rows, report), `${fileName(revision.name)} - activities`, t('Activities'))}>{t('Download list (Excel)')}</button>
        <button type="button" className="button" disabled={!rows.length} onClick={() => save(activityCsv(revision.name, schedule, rows, report), `${fileName(revision.name)} - activities.csv`, 'text/csv')}>{t('Download CSV')}</button></>}>
      <Filters {...{ revision, filter, setFilter, all }} />
      <DataTable label={t('Activities')} columns={columns.filter(c => !hidden.includes(c.key))} rows={rows} rowKey={r => r.a.i} selected={r => r.a.i === picked} onOpen={r => setPicked(r.a.i)} openLabel={r => E.label(r.a)} groups={groups} sort={sort} empty={t('No activity matches these filters.')} />
    </Panel>
  );
}

export function Drawer({ revision, revisions, i, onClose, setPicked, go, comments }) {
  const { schedule, report } = revision;
  const a = schedule.activities[i];
  const title = useRef(null);
  const from = useRef(null);
  useEffect(() => { from.current ||= document.activeElement; title.current?.focus({ preventScroll: true }); }, [i]);
  const close = () => { onClose(); from.current?.focus?.({ preventScroll: true }); };
  useEffect(() => { const key = e => { if (e.key === 'Escape') close(); }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); });
  const links = useMemo(() => ({ before: schedule.links.filter(l => l.to === i), after: schedule.links.filter(l => l.from === i) }), [schedule, i]);
  const found = report.findings.filter(f => f.i === i);
  const past = a.id ? revisions.map(r => ({ r, a: r.schedule.activities.find(o => o.id === a.id && o.type !== 'summary') })) : [];
  const mine = comments.list.filter(c => c.activityId === a.id && a.id);
  const Links = ({ list, side, blank }) => list.length ? <ul className="links">{list.map((l, k) => <li key={k}><button type="button" className="link" onClick={() => setPicked(l[side])}><bdi>{E.label(schedule.activities[l[side]])}</bdi></button><small>{link(l)}</small></li>)}</ul> : <p>{blank}</p>;
  return (
    <aside className="drawer" aria-labelledby="drawer-title">
      <header><div><p className="task-id"><bdi>{a.id}</bdi></p><h2 id="drawer-title" ref={title} tabIndex={-1}><bdi>{a.name}</bdi></h2><p><bdi>{a.wbs.join(' / ')}</bdi></p></div><button type="button" className="icon-button" aria-label={t('Close activity')} onClick={close}><Icon name="close" /></button></header>
      <section><h3>{t('Findings')}</h3>{found.length ? <ul className="found">{found.map(f => <li key={f.k}><Severity level={f.severity} /><b>{rule(f.check).name}</b><p>{evidence(f, revision)}</p><p className="fix">{rule(f.check).action}</p></li>)}</ul> : <p>{t('No check flagged this activity.')}</p>}</section>
      <section><h3>{t('Details')}</h3><Facts items={[
        [t('Type'), t(TYPE[a.type])], [t('Status'), t(STATUS[a.status]), a.percent === null ? '' : t('{n}% complete', { n: num(a.percent) })], [t('Start'), day(a.start) || t('Not stated'), a.actualStart !== null ? t('actual') : ''], [t('Finish'), day(a.finish) || t('Not stated'), a.actualFinish !== null ? t('actual') : ''],
        [t('Duration'), a.duration === null ? t('Not stated') : workDays(a.duration)], [t('Remaining'), a.remaining === null ? t('Not stated') : workDays(a.remaining)], [t('Total float'), a.totalFloat === null ? t('Not stated') : workDays(a.totalFloat)], a.freeFloat !== null && [t('Free float'), workDays(a.freeFloat)],
        a.baseFinish !== null && [t('Baseline finish'), day(a.baseFinish)], [t('Calendar'), schedule.calendars.get(a.calendar)?.name ? <bdi>{schedule.calendars.get(a.calendar).name}</bdi> : t('Not stated')], [t('Constraint'), listed(a.constraints.map(constraint)) || (schedule.has.constraints ? t('None') : t('Not in this file'))],
        a.resources !== null && [t('Resources'), a.resources ? <bdi>{a.resources}</bdi> : t('None')], a.row !== null && [t('Row in the file'), a.row]
      ]} /></section>
      <section><h3>{t('Waits for')}</h3><Links list={links.before} side="from" blank={a.before ? t('An activity outside this file.') : t('Nothing.')} /></section>
      <section><h3>{t('Holds up')}</h3><Links list={links.after} side="to" blank={a.after ? t('An activity outside this file.') : t('Nothing.')} /></section>
      {revisions.length > 1 && past.length > 0 && <section><h3>{t('In each revision')}</h3><table><thead><tr><th scope="col">{t('Revision')}</th><th scope="col">{t('Finish')}</th><th scope="col">{t('Float')}</th></tr></thead><tbody>{past.map(({ r, a: o }) => <tr key={r.key}><th scope="row"><bdi>{r.name}</bdi></th><td className="number">{o ? day(o.finish) : t('Not in it')}</td><td className="number">{o ? num(o.totalFloat) : ''}</td></tr>)}</tbody></table></section>}
      {mine.length > 0 && <section><h3>{t('Review comments')}</h3><ul className="links">{mine.map(c => <li key={c.ref}><button type="button" className="link" onClick={() => go('review')}>{c.ref}</button><small>{rule(c.check).name}</small></li>)}</ul></section>}
      <button type="button" className="button" onClick={() => go('timeline')}>{t('Show on the timeline')}</button>
    </aside>
  );
}
