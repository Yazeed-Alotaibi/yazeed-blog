/* Every word the page shows goes through here. The English text is the key, so
   the screens still read as English. Arabic comes from ar.js, and the terms of
   the review come from the review's own tables, so one term has one wording.

   The choice of language is held here and nowhere else: this page stores
   nothing. ?lang=ar in the address starts it in Arabic. */
import { useSyncExternalStore } from 'react';
import { E } from './engine.js';
import * as ar from './ar.js';

const T = E.words;
const listeners = new Set();
let lang = new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'en';

export const isArabic = () => lang === 'ar';
export const language = () => lang;
export const dir = () => lang === 'ar' ? 'rtl' : 'ltr';
export const useLang = () => useSyncExternalStore(change => { listeners.add(change); return () => listeners.delete(change); }, language);

/* The page around the app is English HTML. Mark it as such, and point the skip
   link at the guide that is showing. */
const skip = document.querySelector('.skip');
const english = { title: document.title, skip: skip?.textContent };
function apply() {
  const root = document.documentElement;
  root.lang = lang;
  if (lang === 'ar') root.dir = 'rtl'; else root.removeAttribute('dir');
  for (const link of document.querySelectorAll('.doc-head a')) if (lang === 'ar') { link.lang = 'en'; link.dir = 'ltr'; } else { link.removeAttribute('lang'); link.removeAttribute('dir'); }
  document.title = lang === 'ar' ? `${t('Schedule health checker')} | yazeed.blog` : english.title;
  if (skip) { skip.textContent = lang === 'ar' ? t('Skip to the guide') : english.skip; skip.href = lang === 'ar' ? '#guide-ar' : '#guide'; }
}
export function setLang(next) { lang = next; apply(); for (const change of listeners) change(); }

const shared = ar.shared(T);
/* msg marks a text that is translated later, where it is shown. */
export const msg = text => text;
export const t = (text, values) => ar.fill(lang === 'ar' ? ar.WORDS[text] ?? shared.get(text) ?? text : text, values, lang === 'ar');
export const plural = (n, one, many = one + 's') => lang === 'ar' ? ar.plural(n, one) : `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
export const listed = items => items.join(lang === 'ar' ? '، ' : ', ');

/* A sentence the engine wrote in English. null when there is no Arabic for it. */
export const heard = text => lang === 'ar' ? ar.hear(text, T) : text;

export const day = d => lang === 'ar' ? T.dayText(d, 'ar') : E.formatDay(d);
export const month = d => lang === 'ar' ? T.dayText(d, 'ar').split(' ')[1] : E.formatDay(d).split(' ')[1];
export const num = n => lang === 'ar' ? T.arNumber(n) : E.formatNumber(n);
export const workDays = n => lang === 'ar' ? T.arDays(n) : E.days(n);
export const signed = n => n === null || n === undefined ? '' : (n > 0 ? (lang === 'ar' ? T.LRM : '') + '+' : '') + num(n);
/* A signed difference with its unit: "+12 days". */
export const moved = (n, unit = 'days') => lang === 'ar' ? ar.moved(n, unit, signed(n)) : `${signed(n)} ${unit}`;
/* Arabic inside a drawing that runs left to right keeps its own direction. */
export const facing = text => lang === 'ar' ? `\u2067${text}\u2069` : text;

/* The words of one check. */
export const rule = key => {
  const r = E.RULES.find(one => one.key === key);
  return lang === 'ar' ? { ...T.RULE_TEXT.get(key).ar, about: ar.ABOUT[key], of: ar.OF[r.of], source: ar.source(r.source) } : r;
};
export const group = name => lang === 'ar' ? T.CATEGORIES[name].ar : name;
export const reason = text => T.reason(text, lang);
export const evidence = (finding, { schedule, report }) => T.evidence(finding, schedule, report, lang);
export const field = f => lang === 'ar' ? ar.FIELDS[f.key] : f.label;
export const demoAbout = d => lang === 'ar' ? ar.DEMOS[d.key] : d.about;
export const constraint = c => lang === 'ar' ? ar.constraint(T.CONSTRAINT_AR[c.type], T.dayText(c.date, 'ar')) : `${E.CONSTRAINTS[c.type]} ${E.formatDay(c.date)}`.trim();
export const constraintName = type => lang === 'ar' ? T.CONSTRAINT_AR[type][0] : E.CONSTRAINTS[type];
export const link = l => lang === 'ar' ? ar.link(l.type, l.lag, T) : `${l.type}${l.lag === null ? ', lag not readable' : l.lag ? `, lag ${E.days(l.lag)}` : ''}`;
/* One side of a change. What it holds depends on the kind of change. */
export const changed = (kind, text) => lang === 'ar' ? ar.changed(kind, text, T, E.CONSTRAINTS) : text;

if (lang === 'ar') apply();
