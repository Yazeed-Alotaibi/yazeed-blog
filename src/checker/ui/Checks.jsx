import { useState } from 'react';
import { E } from './engine.js';
import { Facts, NumberField, Panel, Said, Severity, Verdict, percent } from './parts.jsx';
import { group as groupName, num, plural, reason, rule as words, t } from './words.js';

const BINS = 240;
/* One slot per activity in file order, or per small group in a long schedule. */
export function Strip({ hits, total }) {
  const slots = Math.max(1, Math.min(total, BINS));
  const on = new Set(hits.map(i => Math.min(slots - 1, Math.floor(i / total * slots))));
  return <svg className="strip" viewBox={`0 0 ${slots} 10`} preserveAspectRatio="none" aria-hidden="true"><path d={[...on].map(i => `M${i + .1} 0h.8v10h-.8z`).join('')} fill="currentColor" /></svg>;
}

export function Checks({ revision, settings, change, go, setDataDate }) {
  const { report, schedule } = revision;
  const [open, setOpen] = useState(null);
  const groups = [...new Set(report.checks.map(c => c.group))];
  const custom = Object.keys(settings.limits).length + Object.keys(settings.weights).length > 0;
  const { score } = report;
  const profile = Object.keys(E.PROFILES).find(name => { const want = E.PROFILES[name]; const keys = Object.keys(settings.weights); return keys.length === Object.keys(want).length && keys.every(k => settings.weights[k] === want[k]); });
  const points = { kept: num(score.lines.reduce((s, l) => s + (l.kept || 0), 0)), total: score.covered };
  const setRule = (kind, key, value, standard) => { const next = { ...settings[kind] }; if (value === standard) delete next[key]; else next[key] = value; change({ [kind]: next }); };
  return <>
    <Panel id="checks-title" title={t('{n} over the limit', { n: plural(report.checks.filter(c => c.status === 'fail').length, 'check') })} note={t('Each mark is an activity with a finding, placed in file order. Open a check to see what it means.')}>
      {groups.map(group => (
        <section key={group} className="lanes" aria-labelledby={'group-' + group}><h3 id={'group-' + group}>{groupName(group)}</h3>
          {report.checks.filter(c => c.group === group).map(c => {
            const hits = report.findings.filter(f => f.check === c.key && f.i !== null).map(f => f.i);
            const shown = open === c.key;
            const rule = E.RULES.find(r => r.key === c.key);
            const say = words(c.key);
            return <div key={c.key} className="lane" data-status={c.status}>
              <button type="button" className="lane-row" aria-expanded={shown} onClick={() => setOpen(shown ? null : c.key)}>
                <span className="lane-name">{say.name}</span>
                <span className="lane-strip">{c.status !== 'unavailable' && <Strip hits={hits} total={schedule.activities.length} />}</span>
                <span className="lane-count">{c.status === 'unavailable' ? reason(c.reason) : c.of === 'schedule' ? <Said text={c.value} /> : <>{t('{n} of {total}', { n: c.found.toLocaleString('en'), total: c.base.toLocaleString('en') })} <small>{c.limit === null ? percent(c.share) : t('{share}, limit {limit}%', { share: percent(c.share), limit: c.limit })}</small></>}</span>
                <Verdict status={c.status} />
              </button>
              {shown && <div className="lane-detail">
                <p>{say.about}</p>
                <Facts items={[[t('Why it matters'), say.impact], [t('What to do'), say.action], [t('Counted against'), say.of], [t('Severity'), <Severity level={c.severity} />], [t('Source'), say.source]]} />
                {c.gap > 0 && <p>{t(c.gap === 1 ? '{n} without this value in the file was left out of the count.' : '{n} without this value in the file were left out of the count.', { n: plural(c.gap, 'activity', 'activities') })}</p>}
                {c.limited && <p>{reason(c.limited)}</p>}
                {rule.limit !== null && <div className="form-row">
                  {c.of !== 'schedule' && <NumberField id={'limit-' + c.key} label={t('Limit (%)')} min={0} max={100} step={0.5} value={c.limit} hint={t('Standard: {n}', { n: rule.limit })} onValue={v => setRule('limits', c.key, v, rule.limit)} />}
                  <NumberField id={'weight-' + c.key} label={t('Weight in the score')} min={0} max={20} step={1} value={c.weight} hint={t('Standard: {n}', { n: rule.weight })} onValue={v => setRule('weights', c.key, v, rule.weight)} />
                </div>}
                {c.found > 0 && <button type="button" className="button" onClick={() => go('activities', { check: c.key })}>{t('Show {n}', { n: plural(c.found, 'finding') })}</button>}
              </div>}
            </div>;
          })}
        </section>))}
    </Panel>
    <Panel id="limits-title" title={t('Limits')} note={t('Changing one runs the checks again on every open revision.')} actions={custom || ['longTask', 'highFloat', 'nearCritical', 'longLag'].some(k => settings[k] !== E.DEFAULTS[k]) || settings.includeNoLater ? <button type="button" className="link" onClick={() => change({ ...E.DEFAULTS })}>{t('Use the standard limits')}</button> : null}>
      <div className="form-row">
        <div className="field"><label htmlFor="profile">{t('Checks that count in the score')}</label><select id="profile" value={profile ?? 'own'} onChange={e => change({ weights: { ...E.PROFILES[e.target.value] } })} aria-describedby="profile-hint"><option value="all">{t('All checks')}</option><option value="dcma">{t('DCMA points only')}</option>{!profile && <option value="own">{t('Your own weights')}</option>}</select><p id="profile-hint">{t('Every check still runs.')}</p></div>
        <div className="field"><label htmlFor="date">{t('Data date of this revision')}</label><input id="date" type="date" value={E.isoDay(report.dataDate)} onChange={e => { const d = E.parseIsoDay(e.target.value); if (d !== null) setDataDate(revision.key, d); }} aria-describedby="date-hint" /><p id="date-hint">{schedule.project.dataDateFrom === 'file' ? t('Taken from the file.') : schedule.project.dataDate === null ? t('The file does not state one.') : t('You entered it.')}</p></div>
        <NumberField id="long-task" label={t('Long activity (working days)')} min={1} max={1000} value={settings.longTask} hint={t('DCMA uses 44.')} onValue={longTask => change({ longTask })} />
        <NumberField id="high-float" label={t('High float (working days)')} min={1} max={1000} value={settings.highFloat} hint={t('DCMA uses 44.')} onValue={highFloat => change({ highFloat })} />
        <NumberField id="near" label={t('Nearly critical (working days)')} min={1} max={200} value={settings.nearCritical} hint={t('Your own choice.')} onValue={nearCritical => change({ nearCritical })} />
        <NumberField id="long-lag" label={t('Very long lag (working days)')} min={1} max={500} value={settings.longLag} hint={t('Your own choice.')} onValue={longLag => change({ longLag })} />
      </div>
      <label className="tick"><input type="checkbox" checked={settings.includeNoLater} onChange={e => change({ includeNoLater: e.target.checked })} />{t('Count “no later than” dates as fixed dates')}</label>
    </Panel>
    <Panel id="method-title" title={t('How the score is worked out')}>
      <p className="prose">{t('Each check that ran starts with its full weight. A check inside its limit keeps all of it. A check over its limit loses half at once, and the rest as the share climbs {n} percentage points past the limit. Tests of the whole schedule keep all or nothing. The score is the weight kept, divided by the weight of the checks that ran.', { n: E.SPAN })}</p>
      <p className="prose">{score.value === null ? t('Here {kept} of {total} points were kept. Under half of the checks ran, so no score is shown.', points) : t('Here {kept} of {total} points were kept, which gives {score}.', { ...points, score: score.value })} {t('Checks that could not run earn nothing and cost nothing, but lower the coverage to {share}.', { share: percent(score.coverage) })}{custom && ' ' + t('You have changed some limits or weights, so this score cannot be compared with one that uses the standard set.')}</p>
      <div className="preview" tabIndex={0} role="region" aria-label={t('Points by check')}><table><thead><tr><th scope="col">{t('Check')}</th><th scope="col">{t('Weight')}</th><th scope="col">{t('Kept')}</th><th scope="col">{t('Lost')}</th></tr></thead><tbody>{score.lines.map(l => <tr key={l.key}><td>{words(l.key).name}</td><td className="number">{l.weight}</td><td className="number">{l.kept === null ? t('Not checked') : num(l.kept)}</td><td className="number">{l.kept === null ? '' : num(l.weight - l.kept)}</td></tr>)}</tbody></table></div>
    </Panel>
  </>;
}
