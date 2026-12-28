import { useMemo, useState } from 'react';
import { E } from './engine.js';
import { Facts, Panel, Said, Severity, percent, useTip, useWidth } from './parts.jsx';
import { day, heard, listed, num, plural, reason, rule, t } from './words.js';

/* A half dial with the reading written under it. The needle carries the value,
   so it still reads in greyscale. */
function Dial({ value }) {
  const angle = v => Math.PI * (1 - v / 100);
  const at = (v, r) => `${100 + Math.cos(angle(v)) * r} ${100 - Math.sin(angle(v)) * r}`;
  return (
    <svg className="dial" viewBox="0 0 200 116" role="img" aria-label={value === null ? t('No score') : t('Health score {n} out of 100', { n: value })}>
      <path className="dial-track" d={`M${at(0, 84)}A84 84 0 0 1 ${at(100, 84)}`} />
      {value > 0 && <path className="dial-fill" d={`M${at(0, 84)}A84 84 0 0 1 ${at(value, 84)}`} />}
      {Array.from({ length: 11 }, (_, k) => <path key={k} className="dial-tick" d={`M${at(k * 10, 70)}L${at(k * 10, k % 5 ? 65 : 60)}`} />)}
      {value !== null && <path className="dial-needle" d={`M${at(value, 52)}L${at(value, 92)}`} />}
      <text x="100" y="98">{value === null ? t('n/a') : value}</text>
    </svg>
  );
}

/* The scale runs left to right in both languages, like the time charts. */
function Histogram({ values, step, limit, title }) {
  const [ref, width] = useWidth();
  const [tip, tipProps] = useTip();
  const low = values.some(v => v < 0) ? -4 : 0;
  const high = 12;
  const bins = Array.from({ length: high - low + 1 }, () => 0);
  for (const v of values) bins[Math.max(low, Math.min(high, v < 0 ? Math.floor(v / step) : Math.ceil(v / step))) - low] += 1;
  const most = Math.max(...bins, 1);
  const w = width / bins.length;
  const height = width > 480 ? 270 : 150;
  const name = k => { const b = k + low; return b === 0 ? '0' : b === low && b < 0 ? t('below {n}', { n: num((low + 1) * step) }) : b === high ? t('over {n}', { n: (high - 1) * step }) : t('{from} to {to}', b < 0 ? { from: num(b * step), to: num((b + 1) * step - 1) } : { from: (b - 1) * step + 1, to: b * step }); };
  return (
    <div ref={ref} className="chart" dir="ltr" data-image>
      <svg width={width} height={height + 26} role="img" aria-label={`${title}. ${listed(bins.map((n, k) => n ? `${k + low === 0 ? t('{n} days', { n: 0 }) : name(k)}: ${n}` : '').filter(Boolean))}`}>
        <line className="axis" x1="0" x2={width} y1={height} y2={height} />
        {bins.map((n, k) => n > 0 && <rect key={k} data-kind={k + low < 0 ? 'bad' : (k + low - 1) * step >= limit ? 'high' : 'plain'} x={k * w + 1} width={Math.max(1, w - 2)} rx="3" y={height - n / most * (height - 22)} height={n / most * (height - 22)} />)}
        {bins.map((n, k) => n > 0 && w > 22 && <text key={k} x={k * w + w / 2} y={height - n / most * (height - 22) - 5} textAnchor="middle">{n}</text>)}
        {bins.map((n, k) => <rect key={k} className="hit" x={k * w} width={w} y="0" height={height} {...tipProps(`${t('{n} days', { n: name(k) })}: ${plural(n, 'activity', 'activities')}`)} />)}
        {bins.map((n, k) => (k + low) % 4 === 0 && <text key={k} className="tick" x={k * w + w / 2} y={height + 18} textAnchor="middle">{k + low === low && low < 0 ? `<${(low + 1) * step}` : k + low === high ? `>${(high - 1) * step}` : (k + low) * step}</text>)}
      </svg>
      {tip}
    </div>
  );
}

function byArea(schedule, report) {
  const areas = new Map();
  /* If everything hangs under one node, that node says nothing. Go one deeper. */
  const real = schedule.activities.filter(a => a.type !== 'summary');
  let level = 0;
  while (level < 4 && new Set(real.map(a => a.wbs[level] || '')).size === 1 && real.some(a => a.wbs.length > level + 1)) level += 1;
  for (const a of real) {
    const name = a.wbs.slice(0, level + 1).join(' / ');
    if (!areas.has(name)) areas.set(name, { name, short: a.wbs[level] || '', total: 0, open: 0, flagged: new Set(), negative: 0, worst: null });
    const area = areas.get(name);
    area.total += 1;
    if (a.status !== 'done') { area.open += 1; if (a.totalFloat !== null) { if (a.totalFloat < -0.01) area.negative += 1; area.worst = area.worst === null ? a.totalFloat : Math.min(area.worst, a.totalFloat); } }
  }
  const scored = new Set(report.checks.filter(c => c.limit !== null).map(c => c.key));
  for (const f of report.findings) if (f.i !== null && scored.has(f.check)) areas.get(schedule.activities[f.i].wbs.slice(0, level + 1).join(' / '))?.flagged.add(f.i);
  return [...areas.values()].sort((a, b) => b.flagged.size - a.flagged.size);
}

const spread = (list, limit) => t('{n} over {limit} working days.', { n: plural(list.filter(n => n > limit).length, 'activity', 'activities'), limit });

export function Overview({ revision, go, settings, chooseBaseline, baseline, revisions }) {
  const { report, schedule } = revision;
  const { facts, score, checks } = report;
  const { failed, top, missing } = E.summary(report);
  const [shape, setShape] = useState('float');
  const lengths = useMemo(() => schedule.activities.filter(a => a.type === 'task' && a.status !== 'done' && a.duration !== null).map(a => a.duration), [schedule]);
  const areas = useMemo(() => byArea(schedule, report), [schedule, report]);
  const float = useMemo(() => schedule.activities.filter(a => a.type !== 'summary' && a.type !== 'loe' && a.status !== 'done' && a.totalFloat !== null).map(a => a.totalFloat), [schedule]);
  const ranked = checks.filter(c => c.found > 0 && c.limit !== null).sort((a, b) => b.found - a.found);
  const most = Math.max(1, ...ranked.map(c => c.found));
  const slip = facts.variance;
  const straight = schedule.links.length ? schedule.links.filter(l => l.type === 'FS').length / schedule.links.length * 100 : null;
  return (
    <div className="bento">
      <Panel id="score" image={score.value !== null && [revision.name]} title={t('Schedule health')} className="score" actions={<button type="button" className="link" onClick={() => go('checks')}>{t('How it is worked out')}</button>}>
        <div data-image><Dial value={score.value} /></div>
        <p data-image>{score.value === null ? t('Too few checks could run to give a score.') : t('This site’s own score out of 100. It is not an official DCMA or GAO result.')}</p>
        <div data-image><Facts items={[[t('Checks covered'), percent(score.coverage), t('by weight')], [t('Confidence'), heard(score.confidence)], [t('Not checked'), missing]]} /></div>
      </Panel>
      <Panel id="first" title={t('What to look at first')} className="first">
        {top.length ? <ol className="first-list">{top.map(c => ({ ...c, say: rule(c.key) })).map(c => (
          <li key={c.key}><Severity level={c.severity} /><h3>{c.say.name}</h3>
            <p>{c.of === 'schedule' ? c.value ? t('Result: {value}.', { value: heard(c.value) }) + ' ' : '' : t('{n} of {total} {of}.', { n: c.found.toLocaleString('en'), total: c.base.toLocaleString('en'), of: c.say.of }) + ' '}{c.say.impact}</p>
            {c.found > 0 && <button type="button" className="link" onClick={() => go('activities', { check: c.key })}>{c.of === 'schedule' ? t('Show the activity') : t('Show {n}', { n: plural(c.found, 'finding') })}</button>}</li>))}</ol>
          : <p>{t('No check went over its limit.')} {missing > 0 && t('{n} could not run, so this is not a full result.', { n: plural(missing, 'check') })}</p>}
        {failed.length > top.length && <button type="button" className="link" onClick={() => go('checks')}>{t('{n} over the limit', { n: plural(failed.length - top.length, 'more check') })}</button>}
      </Panel>
      <Panel id="project" title={t('Project')} className="project">
        <Facts items={[
          [t('Data date'), day(report.dataDate) || t('Not stated')], [t('Forecast finish'), day(facts.finish) || t('Not stated')],
          [t('Baseline finish'), day(facts.baseline) || t('Not in this file'), slip === null ? '' : slip > 0 ? t('{n} late', { n: plural(slip, 'day') }) : slip < 0 ? t('{n} early', { n: plural(-slip, 'day') }) : t('on the baseline')],
          facts.mustFinish !== null && [t('Must finish by'), day(facts.mustFinish)],
          [t('Activities'), facts.total.toLocaleString('en'), t('{done} finished, {active} in progress', { done: facts.done, active: facts.active })], [t('Unfinished'), facts.open.toLocaleString('en')],
          [t('Critical'), facts.critical === null ? t('Not stated') : facts.critical.toLocaleString('en'), t('float of 0 or less')], [t('Links'), facts.links.toLocaleString('en'), straight === null ? '' : t('{share} finish-to-start', { share: percent(straight) })]
        ]} />
        {!revision.source.has.baseline && revisions.length > 1 && <div className="field"><label htmlFor="baseline">{t('Take baseline dates from')}</label><select id="baseline" value={baseline ?? ''} onChange={e => chooseBaseline(e.target.value ? Number(e.target.value) : null)}><option value="">{t('No baseline')}</option>{revisions.filter(r => r !== revision).map(r => <option key={r.key} value={r.key}>{r.name}</option>)}</select></div>}
      </Panel>
      <Panel id="pareto" title={t('Findings by check')} note={t('Scored checks with at least one finding. Choose one to list its activities.')} className="pareto">
        {ranked.length ? <ul className="bars">{ranked.slice(0, 8).map(c => <li key={c.key}><button type="button" onClick={() => go('activities', { check: c.key })}><span>{rule(c.key).name}</span><i style={{ '--part': c.found / most }} /><b>{c.found.toLocaleString('en')}</b></button></li>)}</ul> : <p>{t('Nothing found.')}</p>}
        {ranked.length > 8 && <button type="button" className="link" onClick={() => go('checks')}>{t('{n} with findings', { n: plural(ranked.length - 8, 'more check') })}</button>}
      </Panel>
      <Panel id="float" image={(shape === 'float' ? float : lengths).length > 0 && [revision.name]} title={shape === 'float' ? t('Float in unfinished work') : t('Length of unfinished work')} className="float"
        note={shape === 'float' ? float.length ? t('Working days of total float, as stated in the file. {n} below zero.', { n: plural(float.filter(f => f < -0.01).length, 'activity', 'activities') }) : '' : `${t('Planned working days.')} ${spread(lengths, settings.longTask)}`}
        actions={<div className="chips" role="group" aria-label={t('Show')}><button type="button" aria-pressed={shape === 'float'} onClick={() => setShape('float')}>{t('Float')}</button><button type="button" aria-pressed={shape === 'length'} onClick={() => setShape('length')}>{t('Duration')}</button></div>}>
        {(shape === 'float' ? float : lengths).length ? <Histogram key={shape} values={shape === 'float' ? float : lengths} step={5} limit={shape === 'float' ? settings.highFloat : settings.longTask} title={shape === 'float' ? t('Total float') : t('Duration')} /> : <p>{shape === 'float' ? t('This file does not state total float.') : t('This file does not state durations.')}</p>}
      </Panel>
      <Panel id="areas" title={t('By area')} note={t('Share of activities with at least one scored finding.')} className="areas">
        <ul className="heat">{areas.slice(0, 12).map(area => { const share = area.flagged.size / area.total; return (
          <li key={area.name}><button type="button" onClick={() => go('activities', { wbs: area.name, show: 'found' })}><span dir="auto">{area.short || t('No WBS')}</span><i style={{ '--part': share }} /><b>{Math.round(share * 100)}%</b><small>{area.worst === null ? t('{n} of {total}', { n: area.flagged.size, total: area.total }) : t('{n} of {total}, lowest float {float}', { n: area.flagged.size, total: area.total, float: num(area.worst) })}</small></button></li>); })}</ul>
        {areas.length > 12 && <p>{t('{n} in Activities.', { n: plural(areas.length - 12, 'more area') })}</p>}
      </Panel>
      <details className="panel notes"><summary>{t('How this file was read')}</summary><ul>{[...schedule.notes, ...report.notes].map((n, i) => <li key={i}><Said text={n} /></li>)}
        {report.cpm.ok ? <li>{t('The page calculated its own critical path to test the network. It ends {date}; the file says {other}. All float shown is the file’s own.', { date: day(facts.calculated), other: day(facts.finish) || t('nothing') })}</li> : <li>{t('The page could not calculate its own critical path.')} {reason(report.cpm.reason)}</li>}</ul></details>
    </div>
  );
}
