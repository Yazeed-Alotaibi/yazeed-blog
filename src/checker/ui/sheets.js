import { E } from './engine.js';
import { VERDICT, SEVERITY } from './parts.jsx';
import { changed, day, evidence, heard, isArabic, msg, reason, rule, t } from './words.js';

const S = E.xlsx.styles;
const head = list => list.map(v => ({ v, s: S.head }));
/* Excel may draw the marks that keep mixed text in order as boxes. */
const clip = value => String(value).replace(/[\u2066-\u2069]/g, '').slice(0, 1000);
const say = text => clip(heard(text) ?? t(text));
const round = n => n === null || n === undefined ? null : Math.round(n * 10) / 10;

/* Text goes out as inline strings, which Excel never runs as formulas. */
export function findingsSheet({ name, report, schedule }) {
  const { score, facts } = report;
  const names = new Map(report.checks.map(c => [c.key, rule(c.key)]));
  const rows = [
    [{ v: t('Schedule health check'), s: S.title }], [{ v: clip(name), s: S.subtitle }], [],
    [t('Data date'), day(report.dataDate)], [t('Forecast finish'), day(facts.finish)], [t('Activities'), facts.total], [t('Unfinished activities'), facts.open],
    [t('Health score (this site’s own)'), score.value === null ? t('Not enough data') : score.value], [t('Weight of checks that ran (%)'), Math.round(score.coverage)], [],
    head([t('Check'), t('Result'), t('Found'), t('Out of'), t('Share (%)'), t('Limit (%)'), t('Source')]),
    ...report.checks.map(c => [names.get(c.key).name, t(VERDICT[c.status]), c.found, c.base, round(c.share), c.limit, c.status === 'unavailable' ? reason(c.reason) : names.get(c.key).source]), []
  ];
  rows.push(head([t('Check'), t('Severity'), t('Activity ID'), t('Activity name'), t('WBS'), t('Evidence'), t('What to do')]));
  for (const f of report.findings) {
    const a = f.i === null ? null : schedule.activities[f.i];
    rows.push([names.get(f.check).name, t(SEVERITY[f.severity]), clip(a?.id || ''), clip(a?.name || t('Whole schedule')), clip(a?.wbs.join(' / ') || ''), clip(evidence(f, { schedule, report })), names.get(f.check).action]);
  }
  const notes = [...schedule.notes, ...report.notes];
  if (notes.length) rows.push([], [{ v: t('How the file was read'), s: S.section }], ...notes.map(n => [say(n)]));
  return { name: t('Schedule check'), rows, cols: [34, 16, 16, 40, 34, 60, 52] };
}

export function activitySheet(name, schedule, rows, report) {
  const iso = E.isoDay;
  return { name: t('Activities'), cols: [16, 44, 40, 12, 12, 12, 13, 13, 13, 13, 40], rows: [
    [{ v: clip(name), s: S.title }], [],
    head([t('Activity ID'), t('Activity name'), t('WBS'), t('Status'), t('Duration'), t('Total float'), t('Start'), t('Finish'), t('Baseline finish'), t('Data date'), t('Findings')]),
    ...rows.map(({ a, found }) => [clip(a.id), clip(a.name), clip(a.wbs.join(' / ')), a.status === 'done' ? t('Finished') : a.status === 'active' ? t('In progress') : t('Not started'),
      round(a.duration), round(a.totalFloat), iso(a.start), iso(a.finish), iso(a.baseFinish), iso(report.dataDate), found.map(f => rule(f.check).name).join(isArabic() ? '؛ ' : '; ')])] };
}

/* The table alone, for programs that take CSV. */
export const activityCsv = (...of) => E.review.csv(activitySheet(...of).rows.slice(2).map(row => row.map(cell => cell?.v ?? cell)));

/* The engine lays this sheet out in English. The cells keep their places, so
   Arabic replaces them one by one. */
export function changesSheet(value, base, current) {
  const sheet = E.changeSheet(value, { base, current }, E.xlsx.styles);
  if (!isArabic()) return sheet;
  const heads = sheet.rows.findIndex(row => row[0]?.v === 'Activity ID') + 1;
  const put = (cell, v) => cell !== null && typeof cell === 'object' ? { ...cell, v } : v;
  const rows = sheet.rows.map((row, k) => {
    const c = value.changes[k - heads];
    if (!c) return row.map(cell => put(cell, typeof cell?.v === 'string' ? say(cell.v) : cell));
    return row.map((cell, n) => n === 3 ? say(cell) : n === 4 ? clip(changed(c.kind, c.from)) : n === 5 ? clip(changed(c.kind, c.to))
      : n === 7 ? cell && t(cell === 'days' ? msg('days') : msg('working days')) : n === 8 ? t(SEVERITY[c.severity]) : n === 9 ? say(cell) : cell);
  });
  return { ...sheet, name: t('Changes'), rows };
}
