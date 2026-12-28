/* The published schedule checker: the bytes match the source, the shipped
   engine runs, and nothing in it can send or store a schedule. */
'use strict';

const H = require('./harness');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const TITLE = 'Schedule checker page';
const root = path.join(__dirname, '..');
const FILE = 'schedule-health-checker.html';
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

function sources(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? sources(dir + '/' + entry.name) : /\.jsx?$/.test(entry.name) ? [dir + '/' + entry.name] : []);
}

function run() {
  const html = read(FILE);

  H.suite('Generated page');
  H.check('the committed page matches its source', html === require('../tools/checkerpage').build(), 'run node tools/check.js');
  H.eq('one main heading before the app starts', html.split('<script id="engine">')[0].match(/<h1[ >]/g).length, 1);
  H.check('the page names its canonical address', html.includes('<link rel="canonical" href="https://yazeed.blog/' + FILE + '">'));
  const structured = JSON.parse(/<script type="application\/ld\+json">(.+?)<\/script>/.exec(html)[1]);
  H.deep('structured data', structured['@graph'].map(item => item['@type']), ['BreadcrumbList', 'WebApplication']);
  H.check('the homepage links to it', read('index.html').includes('href="' + FILE + '"'));

  H.suite('Guide');
  const guide = read('content/' + FILE);
  const words = guide.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).length;
  H.check('the guide is 400 to 600 words', words >= 400 && words <= 600, words + ' words');
  H.check('the guide says the score is not an official result', /not a DCMA or GAO result/.test(guide));
  H.check('the guide says what has not been verified', /has not been compared/.test(guide) && /has not been reviewed/.test(guide));
  H.check('the guide ends with the analytics disclosure', /Google Analytics counts visits/.test(guide.trim().split('\n').pop()));
  const { RULES } = require('../src/checker/checks');
  H.check('the guide gives the right number of checks', guide.includes('runs ' + RULES.length + ' checks'), String(RULES.length));

  H.suite('Privacy');
  const own = sources('src/checker');
  /* Search the authored source. React's own bundle names some of these APIs. */
  const reach = /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|RTCPeer|localStorage|sessionStorage|indexedDB|document\.cookie|importScripts|dangerouslySetInnerHTML|innerHTML|\beval\s*\(|new Function|gtag|dataLayer/;
  own.forEach(file => H.check(file + ' cannot send, store or inject', !reach.test(read(file)), String(reach.exec(read(file)))));
  /* A link in the text is followed only when someone chooses it. */
  const loads = [...html.split('<script id="engine">')[0].matchAll(/<(?!a\s)\w+\s[^>]*?(?:src|href)="(https?:[^"]+)"/g)].map(m => m[1]).filter(url => !url.startsWith('https://yazeed.blog/'));
  H.deep('the page loads nothing from another site', loads, []);
  H.check('page views leave out anything after the address', html.includes("page_location: 'https://yazeed.blog/" + FILE + "'"));

  H.suite('Shipped engine');
  const code = /<script id="engine">\n([\s\S]*?)<\/script>/.exec(html)[1];
  const context = vm.createContext({ TextDecoder, TextEncoder, Uint8Array, DataView, Map, Set, Date, Math, console });
  vm.runInContext(code + '\nglobalThis.PM_SCHEDULE = PM_SCHEDULE;', context);
  const E = context.PM_SCHEDULE;
  H.eq('the engine carries every check', E.RULES.length, RULES.length);
  const direct = require('../src/checker/demo').DEMOS[0].revisions[4].build();
  const report = require('../src/checker/checks').inspect(direct);
  const shipped = E.inspect(E.demo.DEMOS[0].revisions[4].build());
  H.eq('the shipped engine gives the same score as the source', shipped.score.value, report.score.value);
  H.eq('and the same findings', JSON.stringify(shipped.findings), JSON.stringify(report.findings));
}

module.exports = { title: TITLE, run };

if (require.main === module) {
  run();
  process.exitCode = H.report(TITLE) ? 0 : 1;
}
