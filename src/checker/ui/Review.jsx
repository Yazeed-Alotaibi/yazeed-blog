import { useEffect, useMemo, useRef, useState } from 'react';
import { E, save, saveSheet, fileName } from './engine.js';
import { DataTable, Field, Icon, Panel, Said, Severity } from './parts.jsx';
import { day, language, listed, msg, plural, rule, t } from './words.js';

const R = E.review;
const STATUS = { open: msg('Open'), answered: msg('Answered'), closed: msg('Closed'), reopened: msg('Reopened') };
const DECISION = { draft: msg('Draft'), accepted: msg('Accepted'), rejected: msg('Rejected') };
/* What a comment needs a person to look at: in the list, then in full. */
const MARKS = [
  ['gone', msg('No longer found'), msg('Not found in this revision. Confirm and close.')],
  ['unchecked', msg('Check could not run'), msg('Its check could not run on this revision.')],
  ['stale', msg('Evidence changed'), msg('The evidence changed after you edited the text.')]
];
const marksOf = c => MARKS.filter(([key]) => c[key]);
const KINDS = [['executive', msg('Executive summary')], ['technical', msg('Technical report')], ['register', msg('Comment register')], ['actions', msg('Corrective actions')], ['checklist', msg('Resubmission checklist')], ['letter', msg('Review letter')]];
const today = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / E.DAY; };

/* Report blocks are data. Everything lands on the page as text. */
function Block({ block: b }) {
  if (b.type === 'heading') return b.level > 2 ? <h4>{b.text}</h4> : <h3>{b.text}</h3>;
  if (b.type === 'list') return b.ordered ? <ol>{b.items.map((t, k) => <li key={k}>{t}</li>)}</ol> : <ul>{b.items.map((t, k) => <li key={k}>{t}</li>)}</ul>;
  if (b.type === 'facts') return <dl className="facts">{b.facts.map(([n, v], k) => <div key={k}><dt>{n}</dt><dd className={/^\u200e?[-+]?\d/.test(v) ? 'number' : undefined}>{v}</dd></div>)}</dl>;
  if (b.type === 'table') return <div className="preview" tabIndex={0} role="region" aria-label={b.title || t('Table')}><table><thead><tr>{b.head.map((h, k) => <th key={k} scope="col">{h}</th>)}</tr></thead><tbody>{b.rows.map((r, k) => <tr key={k}>{r.map((v, n) => <td key={n} className={/^\S{2,24}$/.test(v) ? 'whole' : undefined}>{v}</td>)}</tr>)}</tbody></table></div>;
  return <p>{b.text}</p>;
}

function Editor({ comment, onChange, onClose, setPicked, same }) {
  const [draft, setDraft] = useState(comment);
  const [lang, setLang] = useState(language);
  const [problem, setProblem] = useState('');
  const title = useRef(null);
  useEffect(() => { setDraft(comment); setProblem(''); }, [comment]);
  useEffect(() => title.current?.focus(), [comment.ref]);
  const apply = patch => { try { onChange(R.update(comment, patch, today())); setProblem(''); } catch (error) { setProblem(error.message); } };
  const words = (key, label, fixed) => <Field id={'c-' + key} label={label} hint={fixed && t('Taken from the schedule, so it cannot be edited.')}><textarea aria-describedby={fixed && 'c-' + key + '-hint'} id={'c-' + key} rows={3} dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang} readOnly={fixed} value={draft.text[lang][key]} onChange={e => setDraft({ ...draft, text: { ...draft.text, [lang]: { ...draft.text[lang], [key]: e.target.value } } })} /></Field>;
  const line = (key, label, type = 'text') => <Field id={'c-' + key} label={label}><input id={'c-' + key} type={type} value={draft[key] ?? ''} onChange={e => setDraft({ ...draft, [key]: e.target.value })} /></Field>;
  return <Panel id="editor" title={<bdi>{comment.ref}</bdi>} className="editor" actions={<button type="button" className="icon-button" aria-label={t('Close comment')} onClick={onClose}><Icon name="close" /></button>}>
    <p ref={title} tabIndex={-1}><Severity level={comment.severity} /> {comment.activityId || comment.activityName ? <bdi>{comment.activityId} {comment.activityName}</bdi> : comment.activities.length ? plural(comment.activities.length, 'activity', 'activities') : rule(comment.check).name}</p>
    {marksOf(comment).map(([key, , text]) => <p key={key} className="note">{t(text)}</p>)}
    <div className="chips" role="group" aria-label={t('Language of the text')}><button type="button" aria-pressed={lang === 'en'} lang="en" onClick={() => setLang('en')}>English</button><button type="button" aria-pressed={lang === 'ar'} onClick={() => setLang('ar')} lang="ar">العربية</button></div>
    {words('observation', t('Observation'))}{words('evidence', t('Evidence'), true)}{words('impact', t('Possible effect'))}{words('action', t('Action needed'))}
    <div className="form-row">{line('owner', t('Responsible party'))}{line('due', t('Due date'), 'date')}<Field id="c-status" label={t('Status')}><select id="c-status" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })}>{R.STATUSES.map(s => <option key={s} value={s}>{t(STATUS[s])}</option>)}</select></Field></div>
    <Field id="c-response" label={t('Contractor response')}><textarea dir="auto" id="c-response" rows={2} value={draft.response} onChange={e => setDraft({ ...draft, response: e.target.value })} /></Field>
    <Field id="c-notes" label={t('Reviewer notes')} hint={t('Not printed in any report to the contractor.')}><textarea dir="auto" id="c-notes" rows={2} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} /></Field>
    <Field id="c-reason" label={t('Reason, if you reject it')}><input dir="auto" id="c-reason" value={draft.reason} onChange={e => setDraft({ ...draft, reason: e.target.value })} /></Field>
    {problem && <p className="problem" role="alert"><Said text={problem} /></p>}
    <div className="actions">{[['accepted', t('Accept comment'), 'button primary'], ['rejected', t('Reject comment'), 'button'], [null, t('Save changes'), 'button']].map(([decision, name, cls]) => <button key={name} type="button" className={cls} onClick={() => { const { text, owner, due, response, notes, reason, status } = draft; apply({ text, owner, due, response, notes, reason, status, ...(decision && { decision }) }); }}>{name}</button>)}
      {same && comment.activities.length > 0 && <button type="button" className="link" onClick={() => setPicked(comment.activities[0])}>{t('Show the activity')}</button>}</div>
    {comment.log.length > 0 && <details><summary>{t('History')}</summary><ul>{comment.log.map((l, k) => <li key={k}>{day(l.day)}: <Said text={l.event} /></li>)}</ul></details>}
  </Panel>;
}

export function Review({ revision, comments, setComments, setPicked, demo }) {
  const { schedule, report } = revision;
  /* Kept with the comments, so leaving this screen loses nothing. */
  const form = comments.form || { project: demo?.name || revision.schedule.project.name || '', contractor: demo?.contractor || '', reviewer: '', dueDate: '', code: '', codes: R.CODES };
  const { code, codes } = form;
  const setForm = patch => setComments({ ...comments, form: { ...form, ...patch } });
  const setCodes = next => setForm({ codes: next });
  const [group, setGroup] = useState('auto');
  const [open, setOpen] = useState(null);
  const [chosen, setChosen] = useState(() => new Set());
  const [show, setShow] = useState('');
  const [kind, setKind] = useState('executive');
  const [lang, setLang] = useState(language);
  const [message, setMessage] = useState('');
  const file = useRef(null);
  const list = comments.list;
  useEffect(() => { setOpen(null); setChosen(new Set()); setShow(''); setMessage(''); }, [revision.key]);
  const meta = { ...form, revision: revision.name, today: today(), dueDate: E.parseIsoDay(form.dueDate) };
  /* A saved review names its revision but not the key this page gave it. */
  const same = comments.revision === null ? comments.meta?.revision === revision.name
    : comments.revision === revision.key || (comments.meta.revision === revision.name && comments.stamp === E.group.stamp(report));
  const stale = list.length > 0 && !same;
  const grouping = useMemo(() => R.groupingOf(list), [list]);
  const accepted = list.filter(c => c.decision === 'accepted').length;

  const write = next => setComments({ ...comments, list: next });
  function generate() {
    try {
      const options = { group: list.length ? grouping || undefined : group === 'auto' ? undefined : group };
      const fresh = R.generate(schedule, report, meta, options);
      const next = list.length ? R.carry(list, fresh, meta.today, { report, same }) : fresh;
      setComments({ list: next, meta, revision: revision.key, stamp: E.group.stamp(report), form });
      setMessage(list.length ? [msg('Updated for {name}. {n} no longer found.'), { name: revision.name, n: () => plural(next.filter(c => c.gone).length, 'comment') }] : [msg('{n} written from the findings.'), { n: () => plural(next.length, 'comment') }]);
      setChosen(new Set());
    } catch (error) { setMessage(error.message); }
  }
  function bulk(patch) { try { write(R.bulk(list, [...chosen], patch, today())); setMessage([msg('{n} updated.'), { n: () => plural(chosen.size, 'comment') }]); setChosen(new Set()); } catch (error) { setMessage(error.message); } }
  async function load(f) {
    try { const loaded = R.load(await f.text()); const { project, contractor, reviewer, dueDate, code: chosenCode, codes: own = R.CODES } = loaded.meta;
      setComments({ list: loaded.comments, meta: loaded.meta, revision: null, form: { project, contractor, reviewer, dueDate: typeof dueDate === 'string' ? dueDate : E.isoDay(dueDate), code: own.some(c => c.code === chosenCode) ? chosenCode : '', codes: own } });
      setOpen(null); setChosen(new Set()); setMessage([msg('{n} opened.'), { n: () => plural(loaded.comments.length, 'comment') }]);
    } catch (error) { setMessage(error.message); }
  }
  /* Saved under the revision the comments were written for, even if another is open. */
  function saveReview() {
    try { save(R.save(list, { ...meta, revision: comments.meta?.revision ?? revision.name }), `${name} - review.json`, 'application/json'); } catch (error) { setMessage(error.message); }
  }
  const doc = useMemo(() => list.length ? R.report(kind, { comments: list, report, schedule, meta, codes, code: code || null, lang }) : null, [kind, list, report, schedule, form, lang]);
  const rows = show ? list.filter(c => c.decision === show || c.status === show || c[show] === true) : list;
  const current = list.find(c => c.ref === open);
  const input = (key, label, type = 'text') => <Field id={'r-' + key} label={label}><input id={'r-' + key} type={type} dir={type === 'text' ? 'auto' : undefined} value={form[key]} onChange={e => setForm({ [key]: e.target.value })} /></Field>;
  const name = fileName(revision.name);
  return <>
    <Panel id="review" title={t('Contractor review')} note={t('Comments are written from the findings by fixed templates. No AI is used. You decide which ones go out.')}>
      <div className="form-row">{input('project', t('Project'))}{input('contractor', t('Contractor'))}{input('reviewer', t('Reviewer'))}{input('dueDate', t('Reply needed by'), 'date')}
        <Field id="r-group" label={t('Write one comment for')}><select id="r-group" value={list.length ? grouping || 'auto' : group} disabled={list.length > 0} onChange={e => setGroup(e.target.value)}><option value="auto">{t('Whichever suits the count')}</option><option value="activity">{t('Each finding')}</option><option value="check">{t('Each check')}</option></select></Field></div>
      {stale && <p className="note">{t('These comments were written for another revision. Update them to carry your edits across.')}</p>}
      <div className="actions"><button type="button" className="button primary" onClick={generate}>{list.length ? t('Update comments') : t('Write comments')}</button>
        <button type="button" className="button" onClick={() => file.current.click()}>{t('Open a saved review')}</button><input ref={file} type="file" hidden accept=".json" onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) load(f); }} />
        {list.length > 0 && <button type="button" className="button" onClick={saveReview}>{t('Save review')}</button>}</div>
      <p role="status"><Said text={message} /></p>
    </Panel>
    {list.length > 0 && <Panel id="comments" title={plural(rows.length, 'comment')} note={t('The register and the CSV hold accepted comments only. Your full copy also has drafts, rejected comments, reasons and your notes.')} actions={<>
        <button type="button" className="button" disabled={!accepted} onClick={() => saveSheet(R.registerSheet(list, meta, lang, E.xlsx.styles), `${name} - comments`, t('Comment register'))}>{t('Download register (Excel)')}</button>
        <button type="button" className="button" disabled={!accepted} onClick={() => save(R.registerCsv(list, meta, lang), `${name} - comments.csv`, 'text/csv')}>{t('Download CSV')}</button>
        <button type="button" className="button" onClick={() => saveSheet(R.registerSheet(list, meta, lang, E.xlsx.styles, { internal: true }), `${name} - my full copy`, t('Comment register'))}>{t('Download my full copy (Excel)')}</button></>}>
      <div className="filters"><Field id="r-show" label={t('Show')}><select id="r-show" value={show} onChange={e => setShow(e.target.value)}><option value="">{t('All comments')}</option>{[...Object.entries({ ...DECISION, ...STATUS }), ...MARKS].map(([k, n]) => <option key={k} value={k}>{t(n)} ({list.filter(c => c.decision === k || c.status === k || c[k] === true).length})</option>)}</select></Field>
        {chosen.size > 0 && <div className="actions"><b>{t('{n} selected', { n: chosen.size })}</b><button type="button" className="button" onClick={() => bulk({ decision: 'accepted' })}>{t('Accept')}</button><button type="button" className="button" onClick={() => { const reason = prompt(t('Why are these comments rejected?')); if (reason) bulk({ decision: 'rejected', reason }); }}>{t('Reject')}</button><button type="button" className="button" onClick={() => { const owner = prompt(t('Who is responsible?')); if (owner) bulk({ owner }); }}>{t('Assign')}</button><button type="button" className="button" onClick={() => bulk({ status: 'closed' })}>{t('Close')}</button></div>}</div>
      <DataTable label={t('Comments')} rows={rows} rowKey={c => c.ref} selected={c => c.ref === open} onOpen={c => setOpen(c.ref)} openLabel={c => c.ref} select={{ has: c => chosen.has(c.ref), one: (c, on) => { const next = new Set(chosen); if (on) next.add(c.ref); else next.delete(c.ref); setChosen(next); }, all: (rs, on) => setChosen(on ? new Set(rs.map(c => c.ref)) : new Set()) }} columns={[
        { key: 'ref', label: t('Reference'), width: 150, render: c => c.ref, sort: c => c.ref }, { key: 'severity', label: t('Severity'), width: 110, brief: true, render: c => <Severity level={c.severity} />, sort: c => ['critical', 'major', 'minor'].indexOf(c.severity) },
        { key: 'text', label: t('Observation'), width: 440, render: c => <span title={c.text[language()].observation}>{c.text[language()].observation}</span> }, { key: 'decision', label: t('Decision'), width: 110, brief: true, render: c => t(DECISION[c.decision]), sort: c => c.decision }, { key: 'status', label: t('Status'), width: 110, render: c => t(STATUS[c.status]), sort: c => c.status },
        ...(list.some(c => marksOf(c).length) ? [{ key: 'marks', label: t('Look at'), width: 190, brief: true, render: c => <span title={marksOf(c).map(m => t(m[2])).join(' ')}>{listed(marksOf(c).map(m => t(m[1])))}</span>, sort: c => marksOf(c)[0]?.[0] }] : []),
        { key: 'owner', data: true, label: t('Responsible'), width: 150, render: c => c.owner, sort: c => c.owner }, { key: 'due', label: t('Due'), width: 120, render: c => day(E.parseIsoDay(c.due)), sort: c => c.due }]} />
    </Panel>}
    {current && <Editor comment={current} same={same} onClose={() => setOpen(null)} setPicked={setPicked} onChange={next => write(list.map(c => c.ref === next.ref ? next : c))} />}
    {doc && <Panel id="report" title={t('Reports')} className="report-panel" actions={<button type="button" className="button" onClick={() => print()}>{t('Print or save as PDF')}</button>}>
      <div className="form-row"><Field id="r-kind" label={t('Report')}><select id="r-kind" value={kind} onChange={e => setKind(e.target.value)}>{KINDS.map(([k, n]) => <option key={k} value={k}>{t(n)}</option>)}</select></Field><Field id="r-lang" label={t('Language')}><select id="r-lang" value={lang} onChange={e => setLang(e.target.value)}><option value="en" lang="en">English</option><option value="ar" lang="ar">العربية</option></select></Field>
        <Field id="r-code" label={t('Review code')} hint={t('Your decision. The page never picks one.')}><select id="r-code" value={code} onChange={e => setForm({ code: e.target.value })}><option value="">{t('Not decided')}</option>{codes.map(c => <option key={c.code} value={c.code}>{c.code}: {c.meaning[language()] || c.meaning.en}</option>)}</select></Field></div>
      <details><summary>{t('Change the review codes')}</summary><div className="form-row">{codes.map((c, k) => <Field key={k} id={'code-' + k} label={t('Code {code}', { code: c.code })}><input id={'code-' + k} lang="en" dir="ltr" value={c.meaning.en} onChange={e => setCodes(codes.map((o, n) => n === k ? { ...o, meaning: { ...o.meaning, en: e.target.value } } : o))} /><input aria-label={t('Code {code} in Arabic', { code: c.code })} lang="ar" dir="rtl" value={c.meaning.ar} onChange={e => setCodes(codes.map((o, n) => n === k ? { ...o, meaning: { ...o.meaning, ar: e.target.value } } : o))} /></Field>)}</div></details>
      {(doc.left.draft > 0 || doc.left.rejected > 0) && <p className="note">{t('Left out: {draft} and {rejected}. Accept a comment to include it.', { draft: plural(doc.left.draft, 'draft comment'), rejected: plural(doc.left.rejected, 'rejected comment') })}</p>}
      <article className="document" lang={doc.lang} dir={doc.dir}><h2>{doc.title}</h2>{doc.blocks.map((b, k) => <Block key={k} block={b} />)}</article>
    </Panel>}
  </>;
}
