import { Component, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { E, run, saveSheet, fileName } from './engine.js';
import { Icon, Said, useMedia } from './parts.jsx';
import { day, isArabic, msg, plural, setLang, t, useLang } from './words.js';
import { Start, FileButton, useImport } from './Start.jsx';
import { Guide } from './Guide.jsx';
import { Overview } from './Overview.jsx';
import { Checks } from './Checks.jsx';
import { Register, Drawer } from './Register.jsx';
import { Timeline } from './Timeline.jsx';
import { Network } from './Network.jsx';
import { Compare } from './Compare.jsx';
import { Review } from './Review.jsx';
import { Replay } from './Replay.jsx';
import { findingsSheet } from './sheets.js';

const VIEWS = [
  ['overview', msg('Overview'), Overview], ['checks', msg('Checks'), Checks], ['activities', msg('Activities'), Register], ['timeline', msg('Timeline'), Timeline], ['network', msg('Network'), Network],
  ['compare', msg('Compare'), Compare], ['review', msg('Review'), Review], ['replay', msg('Replay'), Replay]
];
const NO_FILTER = { check: '', wbs: '', q: '', show: 'all' };
const TABLE = { hidden: ['freeFloat', 'remaining', 'calendar', 'constraint', 'baseStart'], grouped: false, closed: new Set(), sort: null };
const NO_COMMENTS = { list: [], meta: null, revision: null, form: null };
const dirtyReview = review => !!review && review.list.some(c => c.edited || c.decision !== 'draft');
let serial = 0;

/* Named in the language it switches to, so either reader can find it. */
const LangSwitch = ({ className }) => <button type="button" className={className} lang={isArabic() ? 'en' : 'ar'} dir={isArabic() ? 'ltr' : 'rtl'} onClick={() => setLang(isArabic() ? 'en' : 'ar')}>{isArabic() ? 'English' : 'العربية'}</button>;

/* A fault in one screen must not take the open files and comments with it. */
class Guard extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(before) { if (before.at !== this.props.at && this.state.failed) this.setState({ failed: false }); }
  render() {
    return this.state.failed ? <p className="problem" role="alert">{t('This screen could not be drawn. Your files and comments are still open. Choose another screen, or save your review first.')}</p> : this.props.children;
  }
}

function App() {
  useLang();
  const [revisions, setRevisions] = useState([]);
  const [current, setCurrent] = useState(null);
  const [baseline, setBaseline] = useState(null);
  const [view, setView] = useState('overview');
  const [filter, setFilter] = useState(NO_FILTER);
  const [table, setTable] = useState(TABLE);   /* how the activity table is set out */
  const [views, setViews] = useState([]);
  const [picked, setPicked] = useState(null);
  const [settings, setSettings] = useState({ ...E.DEFAULTS });
  const [reviews, setReviews] = useState(() => new Map());
  const [over, setOver] = useState(false);
  const [menu, setMenu] = useState(false);
  const [working, setWorking] = useState(false);
  const [decisions, setDecisions] = useState(() => new Map());  /* 'base>current' -> the reader's own matches */
  const narrow = useMedia('(max-width: 60rem)');
  const main = useRef(null);
  const groups = useRef([]);   /* kept until everything is closed, with the reviews */
  const revision = revisions.find(r => r.key === current);
  const demo = revision ? revision.demo || null : null;
  const activeProject = revision ? revision.group : null;
  const comments = activeProject !== null ? reviews.get(activeProject) || NO_COMMENTS : NO_COMMENTS;
  const setComments = next => {
    if (activeProject === null) return;
    setReviews(before => { const map = new Map(before); map.set(activeProject, next); return map; });
  };

  /* Every revision is judged with the same settings and the same baseline. */
  async function judge(list, nextSettings = settings, nextBaseline = baseline, matched = decisions) {
    const base = list.find(r => r.key === nextBaseline);
    const done = [];
    for (const r of list) {
      const own = r.dataDate === undefined ? nextSettings : { ...nextSettings, dataDate: r.dataDate };
      const result = await run('inspect', { schedule: r.source, baseline: base && base !== r ? base.source : null, matches: base && matched.get(`${base.key}>${r.key}`), settings: own });
      done.push({ ...r, ...result });
    }
    return done;
  }

  /* Puts each new file with the project it is an update of. */
  function grouped(list) {
    let next = groups.current;
    const out = list.map(r => { const found = E.group.assign(next, r.source); next = found.groups; return { ...r, group: found.key }; });
    return { out, keep: () => { groups.current = next; } };
  }

  async function add(ready) {
    const fresh = ready.map(({ schedule, ...rest }) => ({
      key: ++serial, name: schedule.project.name && schedule.project.name !== schedule.file ? schedule.project.name : fileName(schedule.file), file: schedule.file, source: schedule, ...rest
    }));
    /* Two updates of one project share a name, so add the date that tells them apart.
       The name is the same in both languages, because a saved review records it. */
    const all = [...revisions, ...fresh];
    for (const r of fresh) if (all.some(o => o !== r && o.name === r.name)) r.name = `${r.name}, ${E.formatDay(r.source.project.dataDate) || r.file}`;
    const { out, keep } = grouped(fresh);
    const judged = await judge([...revisions, ...out]);
    keep();
    setRevisions(judged);
    setCurrent(fresh[fresh.length - 1].key);
    if (!revisions.length) { setView('overview'); setFilter(NO_FILTER); setTable(TABLE); }
    setPicked(null);
  }
  const files = useImport({ onReady: add });

  async function openDemo(key) {
    setWorking(true);
    try {
      const project = E.demo.DEMOS.find(d => d.key === key);
      const built = await run('demo', { key, settings });
      const list = built.map(r => ({ key: ++serial, name: r.name, file: 'Made-up project', source: r.schedule, schedule: r.schedule, report: r.report, demo: { name: project.name, contractor: project.contractor } }));
      const { out, keep } = grouped(list);
      keep();
      setRevisions(out);
      setBaseline(null);
      /* Open the update where the trouble shows, not the tidy recovery. */
      setCurrent(list[Math.max(0, list.length - (list.length > 2 ? 2 : 1))].key);
      setView('overview');
      setFilter(NO_FILTER);
      setTable(TABLE);
    } catch (error) { files.setProblem(error.message); }
    setWorking(false);
  }

  async function change(patch) {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (revisions.length) { setWorking(true); try { setRevisions(await judge(revisions, next)); } catch (error) { files.setProblem(error.message); } setWorking(false); }
  }
  async function chooseBaseline(key) {
    setBaseline(key);
    setWorking(true);
    try { setRevisions(await judge(revisions, settings, key)); } catch (error) { files.setProblem(error.message); }
    setWorking(false);
  }
  async function setDataDate(key, dataDate) {
    const list = revisions.map(r => r.key === key ? { ...r, dataDate } : r);
    setWorking(true);
    try { setRevisions(await judge(list)); } catch (error) { files.setProblem(error.message); }
    setWorking(false);
  }
  async function decide(pair, matches) {
    const next = new Map(decisions).set(pair, matches);
    setDecisions(next);
    if (baseline !== null && pair.startsWith(baseline + '>')) setRevisions(await judge(revisions, settings, baseline, next));
  }
  async function remove(key) {
    const list = revisions.filter(r => r.key !== key);
    setPicked(null);
    if (key === baseline) setBaseline(null);
    if (key === current) setCurrent(list.length ? list[list.length - 1].key : null);
    if (key === baseline) {
      setRevisions(list);
      setWorking(true);
      try { setRevisions(await judge(list, settings, null)); } catch (error) { files.setProblem(error.message); }
      setWorking(false);
    } else setRevisions(list);
  }
  function clear() {
    if ([...reviews.values()].some(dirtyReview) && !confirm(t('Close every schedule and delete the review comments? Save the review first if you need it.'))) return;
    setRevisions([]); setCurrent(null); setBaseline(null); setPicked(null); setFilter(NO_FILTER); setTable(TABLE); setReviews(new Map()); setView('overview');
    groups.current = [];
  }

  useEffect(() => {
    const holds = e => [...(e.dataTransfer?.types || [])].includes('Files');
    let depth = 0;
    const on = {
      dragenter: e => { if (holds(e)) { depth += 1; setOver(true); } },
      dragleave: e => { if (holds(e) && (depth -= 1) <= 0) { depth = 0; setOver(false); } },
      dragover: e => { if (holds(e)) e.preventDefault(); },
      drop: e => { if (!holds(e)) return; e.preventDefault(); depth = 0; setOver(false); if (!files.waiting && e.dataTransfer.files.length) files.open(e.dataTransfer.files); }
    };
    for (const [name, handler] of Object.entries(on)) addEventListener(name, handler);
    return () => { for (const [name, handler] of Object.entries(on)) removeEventListener(name, handler); };
  });
  /* Leaving would lose work that exists nowhere else. */
  useEffect(() => {
    if (![...reviews.values()].some(dirtyReview)) return;
    const warn = e => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [reviews]);

  const go = (name, patch) => {
    if (patch) setFilter({ ...NO_FILTER, ...patch });
    setView(name);
    setMenu(false);
    main.current?.focus({ preventScroll: true });
    main.current?.scrollIntoView({ block: 'start' });
  };
  /* Alt and a number, so plain typing never moves the page. */
  useEffect(() => {
    const key = e => {
      const at = e.altKey && !e.ctrlKey && !e.metaKey ? /^Digit([1-8])$/.exec(e.code) : null;
      if (at && revision) { e.preventDefault(); go(VIEWS[at[1] - 1][0]); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  useEffect(() => { document.getElementById('app-root').dataset.state = revision ? 'open' : 'empty'; }, [revision]);

  if (!revision) return <>
    <div className="empty-shell">{working ? <div className="busy" role="status"><span className="sweep" aria-hidden="true" />{t('Building the demo')}</div>
      : <><LangSwitch className="button lang" /><Start files={files} over={over} onDemo={openDemo} /></>}</div>
    {isArabic() && <Guide />}
  </>;

  const View = VIEWS.find(([key]) => key === view)[2];
  const shared = { revision, revisions, settings, change, filter, setFilter, table, setTable, views, setViews, go, picked, setPicked, baseline, chooseBaseline, setDataDate, comments, setComments, demo, decisions, decide };
  return (
    <div className="shell" data-over={over || undefined}>
      <nav className="rail" aria-label={t('Schedule tools')} data-open={menu || undefined}>
        {narrow && <button type="button" className="rail-toggle" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name={menu ? 'close' : 'menu'} />{t(VIEWS.find(([key]) => key === view)[1])}</button>}
        {(!narrow || menu) && <>
          <ul>{VIEWS.map(([key, name], n) => <li key={key}><button type="button" aria-keyshortcuts={`Alt+${n + 1}`} title={`Alt+${n + 1}`} aria-current={view === key ? 'page' : undefined} onClick={() => go(key)}>{t(name)}</button></li>)}</ul>
          <div className="files">
            <h2>{t('Revisions')}</h2>
            <ul>{revisions.map(r => (
              <li key={r.key} data-current={r.key === current || undefined}>
                <button type="button" aria-pressed={r.key === current} onClick={() => { setCurrent(r.key); setPicked(null); setMenu(false); }}><b><bdi>{r.name}</bdi></b><small>{r.key === baseline ? t('{date}, baseline', { date: day(r.report.dataDate) || t('No data date') }) : day(r.report.dataDate) || t('No data date')}</small></button>
                <button type="button" className="remove" aria-label={t('Close {name}', { name: r.name })} onClick={() => remove(r.key)}><Icon name="close" /></button>
              </li>))}</ul>
            <FileButton className="rail-button" onFiles={files.open} disabled={files.waiting}>{t('Add a revision')}</FileButton>
            <button type="button" className="rail-button" onClick={clear}>{t('Close everything')}</button>
            <p>{t('Nothing here is uploaded or saved. Closing the tab deletes it.')}</p>
            <LangSwitch className="rail-button lang" />
          </div>
        </>}
      </nav>
      <div className="work" ref={main} tabIndex={-1}>
        <header className="titlebar">
          <div><h1><bdi>{demo ? demo.name : revision.schedule.project.name || revision.name}</bdi></h1><p>{t(demo ? '{name}, made-up project' : '{name}', { name: view === 'replay' && revisions.length > 1 ? plural(revisions.length, 'revision') : revision.name })}</p></div>
          <div className="actions">{working && <span className="busy" role="status"><span className="sweep" aria-hidden="true" />{t('Checking again')}</span>}
            <button type="button" className="button" onClick={() => saveSheet(findingsSheet(revision), `${fileName(revision.name)} - schedule check`, t('Schedule health check'))}>{t('Download results (Excel)')}</button></div>
        </header>
        {files.panel}
        {files.problem && <p className="problem" role="alert"><Said text={files.problem} /> <button type="button" className="link" onClick={() => files.setProblem('')}>{t('Dismiss')}</button></p>}
        <Guard at={view + current}><View {...shared} /></Guard>
        <p className="hidden-text" role="status">{t('{n} in {name}', { n: plural(revision.report.findings.length, 'finding'), name: revision.name })}</p>
      </div>
      {picked !== null && revision.schedule.activities[picked] && <Guard at={current + ':' + picked}><Drawer {...shared} i={picked} onClose={() => setPicked(null)} /></Guard>}
    </div>
  );
}

createRoot(document.getElementById('app-root')).render(<App />);
