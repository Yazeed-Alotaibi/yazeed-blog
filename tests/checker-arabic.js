/* The Arabic interface: nothing the page can show is left without Arabic, and
   nothing is lost on the way. It cannot judge how well the Arabic reads. */
'use strict';

const H = require('./harness');
const fs = require('node:fs');
const path = require('node:path');

const TITLE = 'Schedule checker: Arabic interface';
const dir = path.join(__dirname, '..', 'src/checker');
const read = file => fs.readFileSync(path.join(dir, file), 'utf8');
/* ar.js is an ES module that imports nothing, so Node can load it as it is. */
const ar = require('../src/checker/ui/ar.js');
const T = require('../src/checker/review-text.js');
const E = require('../src/checker/core.js');

const ARABIC = /[\u0600-\u06ff]/;
const holes = text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join();
const screens = fs.readdirSync(path.join(dir, 'ui')).filter(file => /\.jsx$|^sheets\.js$/.test(file) && file !== 'Guide.jsx');

/* Every quoted text inside t( ) or msg( ), but not the values given to it. */
function keys(source) {
  const found = new Set();
  for (const call of source.matchAll(/\b(?:t|msg)\(((?:[^()'`]|'(?:[^'\\]|\\.)*')*)/g)) {
    for (const text of call[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)) if (!/\{[^}]*$/.test(call[1].slice(0, text.index))) found.add(text[1]);
  }
  return found;
}
/* Fixed sentences the engine can throw or note. */
function sentences(source) {
  const found = new Set();
  for (const m of source.matchAll(/(?:fail\(|notes\.push\(|reason: |missing\('\w+', |limited: |unavailable = |\? |: )'([A-Z][^'\n]{12,}\.)'/g)) found.add(m[1]);
  return found;
}

function run() {
  const shared = ar.shared(T);
  const arabic = text => ar.WORDS[text] ?? shared.get(text);

  H.suite('Interface words');
  const all = new Set(screens.flatMap(file => [...keys(read('ui/' + file))]));
  for (const file of ['ui/words.js']) for (const key of keys(read(file))) all.add(key);
  H.check('the screens hold the words this test looks for', all.size > 300, String(all.size));
  H.deep('every text has Arabic', [...all].filter(text => arabic(text) === undefined), []);
  H.deep('no Arabic text is empty or still English', [...all].filter(text => { const said = arabic(text) || ''; return !ARABIC.test(said) && !/^[-{}\w.: ]+$/.test(said); }), []);
  H.deep('each keeps its placeholders', Object.entries(ar.WORDS).filter(([en, said]) => holes(en) !== holes(said)).map(([en]) => en), []);
  /* Leave out what the engine's own words, the shared tables and the drawings bring in. */
  H.deep('no Arabic is written for a text the page no longer uses', Object.keys(ar.WORDS).filter(text => !all.has(text)), []);
  H.eq('values are put in place', ar.fill('{a} و{b}', { a: 3, b: 'x1' }, true), '3 و\u2068x1\u2069');
  H.eq('a value that holds braces is not filled again', ar.fill('{a}', { a: '{b}', b: 'no' }, true), '\u2068{b}\u2069');

  H.suite('Counting');
  const nouns = new Set(screens.flatMap(file => [...read('ui/' + file).matchAll(/plural\((?:[^()']|\([^()]*\))*?, '([^']+)'/g)].map(m => m[1])));
  H.check('the screens count things', nouns.size > 8, [...nouns].join());
  H.deep('every counted noun has its Arabic forms', [...nouns].filter(one => !ar.hasNoun(one)), []);
  H.deep('activity by number', [0, 1, 2, 3, 10, 11, 99, 100, 102, 103, 111, 1000].map(n => ar.plural(n, 'activity')),
    ['0 نشاط', 'نشاط واحد', 'نشاطان', '3 أنشطة', '10 أنشطة', '11 نشاطًا', '99 نشاطًا', '100 نشاط', '102 نشاط', '103 أنشطة', '111 نشاطًا', '1,000 نشاط']);
  H.eq('a difference keeps its sign', ar.moved(12, 'days', '+12'), '+12 يوم');
  H.eq('three to ten take the plural', ar.moved(-5, 'working days', '-5'), '-5 أيام عمل');

  H.suite('Checks, fields and demos');
  H.deep('every check says what it looks for', E.RULES.filter(r => !ARABIC.test(ar.ABOUT[r.key] || '')).map(r => r.key), []);
  H.deep('every base is named', E.RULES.filter(r => !ar.OF[r.of]).map(r => r.of), []);
  H.deep('every source is translated', E.RULES.map(r => ar.source(r.source)).filter(text => !ARABIC.test(text) || /point|practice|page/.test(text)), []);
  H.deep('and keeps its number', E.RULES.filter(r => /\d+$/.exec(r.source)?.[0] !== /\d+$/.exec(ar.source(r.source))?.[0]).map(r => r.key), []);
  H.deep('every column', E.FIELDS.filter(f => !ar.FIELDS[f.key]).map(f => f.key), []);
  H.deep('every demo', E.demo.DEMOS.filter(d => !ar.DEMOS[d.key]).map(d => d.key), []);
  H.deep('every constraint', Object.keys(E.CONSTRAINTS).filter(type => !T.CONSTRAINT_AR[type]), []);

  H.suite('Sentences from the engine');
  const hear = text => ar.hear(text, T);
  const fixed = ['model.js', 'cpm.js', 'table.js', 'xml.js', 'primavera.js', 'msproject.js', 'import.js', 'checks.js', 'compare.js', 'review.js', 'core.js', 'ui/engine.js'].flatMap(file => [...sentences(read(file))]);
  /* The review writes its letter in both languages itself. */
  const letter = 'There are no open comments in the register yet.';
  const shown = fixed.filter(text => text !== letter && !E.RULES.some(r => [r.about, r.impact, r.action].includes(text)));
  H.check('the engine holds the sentences this test looks for', shown.length > 60, String(shown.length));
  H.deep('every fixed sentence has Arabic', shown.filter(text => !ARABIC.test(hear(text) || '')), []);
  H.eq('a sentence nobody translated gives null, not a guess', hear('The tower crane is on fire.'), null);
  H.eq('a bare number passes through', hear('0.87'), '0.87');
  H.eq('an error on one comment keeps its reference', hear('LOG-001: Give a reason before you reject this comment.'), '\u2068LOG-001\u2069: اكتب السبب قبل استبعاد هذه الملاحظة.');
  const dated = hear('A100 Pour slab moved 1 calendar day later, from 5 Mar 2026 to 6 Mar 2026.');
  H.check('dates and names survive', dated.includes('A100 Pour slab') && dated.includes('5 مارس 2026') && dated.includes('6 مارس 2026') && dated.includes('يوم تقويمي واحد'), dated);

  /* Everything the demo projects make the engine say, on every screen. */
  const heard = [];
  const sides = [];
  for (const project of E.demo.DEMOS) {
    const revisions = project.revisions.map(r => { const schedule = r.build(); return { name: r.name, schedule, report: E.inspect(schedule, {}) }; });
    for (const { schedule, report } of revisions) {
      heard.push(...schedule.notes, ...report.notes, report.score.confidence, ...report.checks.flatMap(c => [c.value, c.limited, c.reason]).filter(Boolean));
      if (!report.cpm.ok) heard.push(report.cpm.reason);
    }
    const past = require('../src/checker/history.js').history(revisions);
    heard.push(...past.events.map(e => e.text));
    for (let k = 1; k < revisions.length; k += 1) {
      const value = E.compare(revisions[k - 1].schedule, revisions[k].schedule);
      heard.push(...value.changes.map(c => c.action), ...value.ambiguous.map(m => m.why), ...value.summary.recovery.map(r => r.text), ...E.KINDS.map(kind => kind.label));
      for (const row of E.changeSheet(value, { base: 'B', current: 'C' }, {}).rows.slice(0, 6)) heard.push(...row.filter(cell => typeof cell === 'string' && /[a-z]{3}/.test(cell) && cell !== value.changes[0]?.id && row.length !== 10));
      for (const c of value.changes) for (const side of [c.from, c.to]) if (side) sides.push([c.kind, side, ar.changed(c.kind, side, T, E.CONSTRAINTS)]);
    }
  }
  H.check('the demos make the engine speak', heard.length > 1000 && sides.length > 1000, heard.length + ', ' + sides.length);
  H.deep('and every sentence has Arabic', [...new Set(heard)].filter(text => /[A-Za-z]/.test(text) && !ARABIC.test(hear(text) || '')).slice(0, 10), []);
  const own = new Set(['added', 'deleted', 'renamed', 'wbs']);
  H.deep('and so has every change that is not a name', [...new Set(sides.filter(([kind, , said]) => !own.has(kind) && !ARABIC.test(said)).map(([kind, side]) => kind + ': ' + side))].slice(0, 10), []);
  H.deep('names from the file are not touched', sides.filter(([kind, side, said]) => own.has(kind) && side !== said).slice(0, 5), []);
  H.deep('no number is lost in a changed value', sides.filter(([, side, said]) => (side.match(/\d+/g) || []).join() !== (said.match(/\d+/g) || []).join()).slice(0, 5), []);

  H.suite('CPLI with circular links');
  const M = require('../src/checker/model.js');
  const monday = M.parseIsoDay('2026-01-05');
  const loop = M.makeSchedule({
    format: 'table', project: { dataDate: monday }, calendars: new Map([['c', M.makeCalendar({ id: 'c' })]]),
    activities: ['A', 'B'].map(id => M.makeActivity({ id, name: id, calendar: 'c', duration: 5, remaining: 5, finish: monday + 11, totalFloat: -5 })),
    links: [{ from: 0, to: 1, type: 'FS', lag: 0 }, { from: 1, to: 0, type: 'FS', lag: 0 }]
  });
  const judged = E.inspect(loop, {});
  const cpli = judged.findings.find(f => f.check === 'cpli');
  H.check('the finding exists', !!cpli);
  H.check('its comment is in Arabic', !!cpli && ARABIC.test(T.observation(cpli, loop, judged, 'ar')) && !/working days/.test(T.observation(cpli, loop, judged, 'ar') + T.evidence(cpli, loop, judged, 'ar')), cpli && T.observation(cpli, loop, judged, 'ar'));
  H.eq('the early-date reason has Arabic', ARABIC.test(hear('Some dates are before 1970, too early to calculate with.') || ''), true);

  H.suite('Changes workbook');
  const pair = E.demo.DEMOS[0].revisions.slice(0, 2).map(r => r.build());
  const heads = E.changeSheet(E.compare(...pair), { base: 'B', current: 'C' }, {}).rows.find(row => row[0] === 'Activity ID');
  H.deep('every column heading has Arabic', heads.filter(text => !ARABIC.test(hear(text) || arabic(text) || '')), []);

  H.suite('Guide');
  const guide = read('ui/Guide.jsx');
  const english = fs.readFileSync(path.join(__dirname, '..', 'content/schedule-health-checker.html'), 'utf8');
  const parts = text => ['<h2', '<p', '<li', '<a '].map(tag => text.split(tag).length - 1);
  H.deep('the Arabic guide has the same parts as the English one', parts(guide.replace(/<article[^>]*>/, '')), parts(english));
  H.check('it gives the right number of checks', guide.includes(' ' + E.RULES.length + ' '));
}

module.exports = { title: TITLE, run };

if (require.main === module) {
  run();
  process.exitCode = H.report(TITLE) ? 0 : 1;
}
