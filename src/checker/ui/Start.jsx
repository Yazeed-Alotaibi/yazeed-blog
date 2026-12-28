import { useEffect, useRef, useState } from 'react';
import { E, run, cancel, save } from './engine.js';
import { Said } from './parts.jsx';
import { day, demoAbout, field, msg, plural, t } from './words.js';

const TYPES = '.xer,.xml,.xlsx,.csv,.txt';

/* Opening files, choosing a project and correcting columns. Calls onReady with
   schedules only when each one is settled. */
export function useImport({ onReady, dataDate }) {
  const [step, setStep] = useState(null);  /* busy | columns | projects */
  const [problem, setProblem] = useState('');
  const request = useRef(0);

  async function open(files) {
    const mine = request.current += 1;
    setProblem('');
    const list = [...files];
    const ready = [];
    for (const [at, file] of list.entries()) {
      if (file.size > E.LIMITS.fileBytes) { setProblem([msg('{name} is larger than {size} MB. Export one project at a time.'), { name: file.name, size: E.LIMITS.fileBytes / 1048576 }]); break; }
      setStep({ kind: 'busy', text: list.length > 1 ? [msg('Reading {name} ({n} of {total})'), { name: file.name, n: at + 1, total: list.length }] : [msg('Reading {name}'), { name: file.name }] });
      try {
        const opened = await run('open', { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name });
        if (mine !== request.current) return;
        if (opened.kind === 'table') {
          const settled = await new Promise(done => setStep({ kind: 'columns', name: file.name, table: opened.table, done }));
          if (settled) ready.push(settled);
        } else if (opened.schedules.length > 1) {
          const picked = await new Promise(done => setStep({ kind: 'projects', name: file.name, schedules: opened.schedules, done }));
          ready.push(...picked.map(schedule => ({ schedule })));
        } else ready.push({ schedule: opened.schedules[0] });
      } catch (error) {
        if (mine !== request.current) return;
        setProblem({ at: file.name, text: error.message });
      }
    }
    if (mine !== request.current) return;
    if (ready.length) { setStep({ kind: 'busy', text: [msg('Running the checks')] }); try { await onReady(ready); } catch (error) { setProblem(error.message); } }
    setStep(null);
  }
  const stop = () => { request.current += 1; cancel(); setStep(null); };
  const panel = step?.kind === 'busy' ? <div className="busy" role="status"><span className="sweep" aria-hidden="true" /><Said text={step.text} /><button type="button" className="link" onClick={stop}>{t('Stop')}</button></div>
    : step?.kind === 'columns' ? <Columns key={step.name} {...step} dataDate={dataDate} />
      : step?.kind === 'projects' ? <Projects key={step.name} {...step} /> : null;
  return { open, panel, problem, setProblem, waiting: !!step };
}

const DATES = new Set(['start', 'finish', 'actualStart', 'actualFinish', 'baseStart', 'baseFinish', 'constraintDate']);
/* Excel keeps a date as a day count. A date written as text stays as it is. */
function cellText(key, value, table) {
  if (!DATES.has(key) || !(typeof value === 'number' || /^\d{5}(?:\.\d+)?$/.test(value ?? ''))) return String(value ?? '').slice(0, 60);
  return day(E.toDay(value, 'day', table.date1904)) || String(value);
}

/* The first rows of the file under the fields they were matched to. */
function Columns({ name, table, done, dataDate }) {
  const [columns, setColumns] = useState(table.columns);
  const [date, setDate] = useState(dataDate || '');
  const [order, setOrder] = useState('auto');
  const [hours, setHours] = useState(8);
  const [problem, setProblem] = useState('');
  const title = useRef(null);
  useEffect(() => title.current?.focus(), []);
  const header = table.rows[table.header] || [];
  const rows = plural(table.rows.length - table.header - 1, 'row');
  const preview = table.rows.slice(table.header + 1, table.header + 5);
  const noDate = !!problem && E.parseIsoDay(date) === null;
  const edit = set => value => { setProblem(''); set(value); };
  const used = E.FIELDS.filter(f => columns[f.key] >= 0);
  async function go() {
    const day = E.parseIsoDay(date);
    if (day === null) { setProblem([msg('Enter the data date: the day the progress was last updated.')]); return; }
    const settings = { dataDate: day, order, hoursPerDay: Number(hours) || 8 };
    try { done({ schedule: await run('table', { table, columns, settings, name }), table, columns, settings }); } catch (error) { setProblem(error.message); }
  }
  return (
    <section className="panel" aria-labelledby="columns-title">
      <header className="panel-head"><div><h2 id="columns-title" ref={title} tabIndex={-1}>{t('Check the columns in {name}', { name })}</h2>
        <p>{table.sheets > 1 ? t('{n} on sheet “{sheet}”.', { n: rows, sheet: table.sheet }) : t('{n}.', { n: rows })} {t('A check without its column is marked “Not checked”.')}</p></div></header>
      <div className="form-row">
        <div className="field"><label htmlFor="data-date">{t('Data date')}</label><input id="data-date" type="date" value={date} onChange={e => edit(setDate)(e.target.value)} aria-invalid={noDate || undefined} aria-describedby={noDate ? 'data-date-hint columns-problem' : 'data-date-hint'} /><p id="data-date-hint">{t('The day the progress was last updated. A spreadsheet does not say.')}</p></div>
        <div className="field"><label htmlFor="date-order">{t('Date order')}</label><select id="date-order" value={order} onChange={e => edit(setOrder)(e.target.value)}><option value="auto">{t('Work it out from the file')}</option><option value="day">{t('Day first ({date})', { date: '31/12/2026' })}</option><option value="month">{t('Month first ({date})', { date: '12/31/2026' })}</option></select></div>
        <div className="field"><label htmlFor="hours">{t('Working hours per day')}</label><input id="hours" type="number" min="1" max="24" step="0.5" value={hours} onChange={e => edit(setHours)(e.target.value)} /></div>
      </div>
      <div className="columns">{E.FIELDS.map(f => (
        <div className="field" key={f.key} data-missing={columns[f.key] < 0 || undefined}><label htmlFor={'column-' + f.key}>{field(f)}</label>
          <select id={'column-' + f.key} value={columns[f.key]} onChange={e => edit(setColumns)({ ...columns, [f.key]: Number(e.target.value) })}>
            <option value="-1">{t('Not in this file')}</option>{header.map((h, i) => <option key={i} value={i}>{String(h).trim().slice(0, 60) || t('Column {n} (no name)', { n: i + 1 })}</option>)}
          </select></div>))}</div>
      <div className="preview" tabIndex={0} role="region" aria-label={t('First rows of the file')}><table><thead><tr>{used.map(f => <th key={f.key} scope="col">{field(f)}</th>)}</tr></thead>
        <tbody>{preview.map((row, i) => <tr key={i}>{used.map(f => <td key={f.key}><bdi>{cellText(f.key, row[columns[f.key]], table)}</bdi></td>)}</tr>)}</tbody></table></div>
      {problem && <p id="columns-problem" className="problem" role="alert"><Said text={problem} /></p>}
      <div className="actions"><button type="button" className="button primary" onClick={go}>{t('Run the checks')}</button><button type="button" className="button" onClick={() => done(null)}>{t('Cancel')}</button></div>
    </section>
  );
}

function Projects({ name, schedules, done }) {
  const [picked, setPicked] = useState(() => new Set([0]));
  const title = useRef(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <section className="panel" aria-labelledby="projects-title">
      <header className="panel-head"><div><h2 id="projects-title" ref={title} tabIndex={-1}>{t('Choose what to open from {name}', { name })}</h2><p>{t('This file holds {n}.', { n: plural(schedules.length, 'project') })}</p></div></header>
      <fieldset className="choices"><legend className="hidden-text">{t('Projects')}</legend>{schedules.map((s, i) => { const total = plural(s.activities.filter(a => a.type !== 'summary').length, 'activity', 'activities'); return (
        <label className="tick" key={i}><input type="checkbox" checked={picked.has(i)} onChange={e => { const next = new Set(picked); if (e.target.checked) next.add(i); else next.delete(i); setPicked(next); }} />
          <span><b><bdi>{s.project.name || s.project.id || t('Project {n}', { n: i + 1 })}</bdi></b> {s.project.dataDate === null ? total : t('{n}, data date {date}', { n: total, date: day(s.project.dataDate) })}</span></label>); })}</fieldset>
      <div className="actions"><button type="button" className="button primary" disabled={!picked.size} onClick={() => done(schedules.filter((_, i) => picked.has(i)))}>{t('Open {n}', { n: plural(picked.size, 'project') })}</button><button type="button" className="button" onClick={() => done([])}>{t('Cancel')}</button></div>
    </section>
  );
}

export function FileButton({ children, onFiles, className = 'button', disabled }) {
  const input = useRef(null);
  return <>
    <button type="button" className={className} disabled={disabled} onClick={() => input.current.click()}>{children}</button>
    <input ref={input} type="file" multiple hidden accept={TYPES} onChange={e => { const files = [...e.target.files]; e.target.value = ''; if (files.length) onFiles(files); }} />
  </>;
}

export function Start({ files, over, onDemo }) {
  return (
    <div className="start">
      <header className="opening">
        <h1>{t('Schedule health checker')}</h1>
        <p>{t('Open a Primavera P6 or Microsoft Project schedule. See which activities break the logic, the float or the dates, and what to ask the contractor to fix.')}</p>
      </header>
      {files.panel || (
        <div className="drop" data-over={over || undefined}>
          <FileButton className="button primary" onFiles={files.open}>{t('Choose a schedule')}</FileButton>
          <p>{t('Or drop it here. P6 (.xer or .xml), Microsoft Project (.xml), Excel (.xlsx) or CSV. Choose several to compare revisions.')}</p>
          <p className="promise">{t('Your schedule is read in this browser tab. It is never uploaded.')}</p>
        </div>
      )}
      {files.problem && <p className="problem" role="alert"><Said text={files.problem} /></p>}
      {!files.panel && (
        <section className="demos" aria-labelledby="demos-title">
          <h2 id="demos-title">{t('Try the demo')}</h2>
          <p>{t('Four made-up projects with faults planted in them.')}</p>
          <ul>{E.demo.DEMOS.map(d => (
            <li key={d.key}><button type="button" onClick={() => onDemo(d.key)}><b><bdi>{d.name}</bdi></b><span>{demoAbout(d)}</span><small>{plural(d.revisions.length, 'revision')}</small></button>
              <button type="button" className="link" onClick={() => save(E.demo.toXer(d.revisions[d.revisions.length - 1].build()), `${d.key}-demo.xer`, 'text/plain')}>{t('Download as .xer')}<span className="hidden-text"> (<bdi>{d.name}</bdi>)</span></button></li>))}</ul>
        </section>
      )}
    </div>
  );
}
