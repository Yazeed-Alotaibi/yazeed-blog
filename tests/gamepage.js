'use strict';

const H = require('./harness');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const TITLE = 'Simulation page';
const FILE = 'project-management-simulation.html';

function run() {
  H.suite('Replay and local records');
  const { seedFromHash, resolveFragment, bestGrade } = require('../src/game/session');
  const RNG = require('../src/game/rng');
  H.eq('encoded spaces do not become digits', seedFromHash('#a%20B-c', RNG), 'ABC');
  H.eq('malformed escapes still pass through normalization', seedFromHash('#a%zz', RNG), 'AZZ');
  H.eq('long seeds are capped', seedFromHash('#123456789012345', RNG), '123456789012');
  const fresh = seedFromHash('#---', RNG);
  H.check('empty seed gets a new code', fresh.length === 6 && [...fresh].every(c => RNG.ALPHABET.includes(c)));
  const fixed = { ...RNG, makeSeed: () => 'ABCDEF' };
  for (const target of ['guide', 'game']) {
    H.deep('direct link to ' + target + ' starts a fresh scenario',
      resolveFragment('#' + target, fixed), { seed: 'ABCDEF', target });
    H.deep('jump to ' + target + ' preserves the current scenario',
      resolveFragment('#' + target, fixed, 'QA2093'), { seed: 'QA2093', target });
    const seed = target.toUpperCase();
    H.deep(seed + ' remains a valid scenario code',
      resolveFragment('#' + seed, fixed, 'QA2093'), { seed, target: null });
  }

  const records = new Map();
  const host = { localStorage: {
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value)
  } };
  const scenario = { version: 1, seed: 'QA2093' };
  H.eq('empty record', bestGrade(host, scenario), null);
  H.eq('first result', bestGrade(host, scenario, 'F'), 'F');
  H.eq('better replay replaces the record', bestGrade(host, scenario, 'A'), 'A');
  H.eq('worse replay preserves the record', bestGrade(host, scenario, 'C'), 'A');
  H.eq('another seed has its own record', bestGrade(host, { ...scenario, seed: 'QA' }), null);
  H.eq('a version change starts fresh', bestGrade(host, { ...scenario, version: 2 }), null);
  H.deep('only the grade is saved', [...records.values()], ['A']);
  records.set([...records.keys()][0], 'AA');
  H.eq('bad stored data ignored', bestGrade(host, scenario), null);
  const blocked = { get localStorage() { throw new Error('blocked'); } };
  H.eq('blocked storage does not prevent play', bestGrade(blocked, scenario, 'A'), null);
  host.localStorage.setItem = () => { throw new Error('quota'); };
  H.eq('failed writes do not promise a saved grade', bestGrade(host, scenario, 'D'), null);

  H.suite('Mobile task navigation');
  const { enterTask } = require('../src/game/task-focus');
  function visit(bottom, animated = true) {
    const doc = new EventTarget();
    const browser = new EventTarget();
    const actions = [];
    let finish;
    doc.defaultView = Object.assign(browser, {
      innerHeight: 640, visualViewport: { offsetTop: 0, height: 581 }, scrollY: 0,
      setTimeout(fn) { finish = fn; },
      clearTimeout() { finish = null; },
      matchMedia() { return { matches: false }; }
    });
    const dispose = enterTask({
      ownerDocument: doc,
      getBoundingClientRect: () => ({ bottom }),
      focus() { actions.push('focus'); },
      scrollIntoView(options) { actions.push(options.behavior); }
    },animated);
    return { doc, browser, actions, dispose, finish: () => finish?.() };
  }
  H.deep('an on-screen outcome receives focus without scrolling', visit(550).actions, ['focus']);
  H.deep('an offscreen decision or still review is revealed immediately',
    visit(610,false).actions, ['focus','instant']);
  const review = visit(810);
  H.deep('the enlarged site stays in view during construction', review.actions, []);
  review.finish();
  H.deep('completion reveals the outcome', review.actions, ['focus','smooth']);
  for (const event of ['pointerdown','keydown','focusin','wheel']) {
    const manual = visit(820);
    manual.doc.dispatchEvent(new Event(event));
    manual.finish();
    H.deep(event + ' takes priority over automatic scrolling', manual.actions, []);
  }
  const scrolled = visit(820);
  scrolled.browser.scrollY = 70;
  scrolled.browser.dispatchEvent(new Event('scroll'));
  scrolled.finish();
  H.deep('manual scrolling cancels the reveal', scrolled.actions, []);
  const previous = visit(820);
  previous.dispose();
  previous.finish();
  H.deep('leaving a review cancels its pending focus', previous.actions, []);

  H.suite('Standalone game artifact');
  const generator = require('../tools/gamepage');
  const page = H.loadPage(FILE);
  H.check('game page matches its sources', page.html.replace(/\r\n/g, '\n') === generator.build());
  H.check('title identifies the simulation',
    page.html.includes('<title>Project Management Simulation Game: Run a 10-Month Build</title>'));
  const markup = page.html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  const headings = [...markup.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
  H.eq('exactly one static h1 outside noscript', headings.length, 1);
  H.check('the static h1 identifies the project management simulation',
    /project management simulation/i.test((headings[0]?.[1] || '').replace(/<[^>]+>/g, '')));
  H.check('no remote runtime or stylesheet dependencies',
    !/<script[^>]+src=|<link[^>]+stylesheet/i.test(page.html));
  H.eq('three engine blocks and the React UI', page.blocks.length, 4);
  H.deep('harness loads the ordered logic before the browser UI', page.loaded, [0, 1, 2]);

  H.suite('Simulation guide and site navigation');
  const origin = 'https://yazeed.blog';
  const canonical = origin + '/' + FILE;
  const { simulation, pages } = require('../content/pages.json');
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  H.check('page has its own metadata outside the calculators',
    simulation?.slug + '.html' === FILE && !pages.some(p => p.slug === simulation.slug));
  H.check('canonical page can be indexed', page.html.includes('rel="canonical" href="' + canonical + '"') &&
    !/name="robots"[^>]+noindex/i.test(page.html));
  const shareImage = origin + '/hold-the-line-og.png';
  H.check('share cards use the game artwork with descriptive alt text',
    page.html.includes('property="og:image" content="' + shareImage + '"') &&
    /property="og:image:alt" content="Hold the Line[^"]+tower crane[^"]+office[^"]+"/i.test(page.html));
  const card = fs.readFileSync(path.join(__dirname, '..', 'hold-the-line-og.png'));
  H.deep('the game card is a 1200 by 630 indexed PNG',
    [card.toString('hex', 0, 8), card.readUInt32BE(16), card.readUInt32BE(20), card[25]],
    ['89504e470d0a1a0a', 1200, 630, 3]);
  H.check('the markup carries the simulation family', page.html.includes('data-family="drafting-table"'));
  const graph = JSON.parse(page.html.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)?.[1] || '{}')['@graph'] || [];
  H.check('structured data identifies the game and its route from the desk',
    graph.some(n => n['@type'] === 'WebApplication' && n.url === canonical &&
      n.dateModified === simulation?.updated && n.image === shareImage) &&
    graph.some(n => n['@type'] === 'BreadcrumbList' && n.itemListElement.at(-1).item === canonical));
  const guide = page.html.match(/<article\b[^>]*id="guide"[^>]*>([\s\S]*?)<\/article>/)?.[1] || '';
  const words = guide.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).length;
  H.check('400 to 600 words of static game guidance after the game',
    words >= 400 && words <= 600 && page.html.indexOf('id="game"') < page.html.indexOf('id="guide"'), words + ' words');
  H.check('guide ends in the analytics disclosure without a page footer',
    /Google Analytics[^<]+<\/p>\s*$/.test(guide) && !/<footer\b/.test(page.html));
  H.check('the guide links back to the desk', guide.includes('href="/"'));
  const sitemap = read('sitemap.xml').replace(/\r\n/g, '\n');
  H.eq('one sitemap entry', sitemap.split('<loc>' + canonical + '</loc>').length - 1, 1);
  H.check('sitemap uses simulation metadata',
    !!simulation && sitemap.includes('<loc>' + canonical + '</loc>\n    <lastmod>' + simulation.updated + '</lastmod>'));
  const sources = ['earned-value', 'emv', 'float'];
  for (const card of sources) {
    const file = pages.find(p => p.card === card).slug + '.html';
    H.check(file + ' links to the simulation', read(file).includes('href="' + FILE + '"'));
    H.check('the game references ' + file, page.html.includes(file));
  }

  H.suite('Analytics boundary');
  const loader = Array.from(page.html.matchAll(/<script>([\s\S]*?)<\/script>/g))
    .map(match => match[1]).find(script => script.includes('googletagmanager.com')) || '';
  function analytics(host) {
    const requested = [];
    const window = {
      location: { origin: host, pathname: '/' + FILE, search: '?private=1', hash: '#QA2093' },
      document: { createElement: () => ({}), head: { appendChild: tag => requested.push(tag.src) } }
    };
    window.window = window;
    vm.runInNewContext(loader, window);
    return { requested, config: window.dataLayer?.find(row => row[0] === 'config') };
  }
  const live = analytics(origin);
  H.deep('production loads only the site tag', live.requested,
    ['https://www.googletagmanager.com/gtag/js?id=G-J4XTN125MF']);
  H.eq('canonical page view excludes scenario and query', live.config?.[2].page_location, canonical);
  const local = analytics('http://127.0.0.1:4173');
  H.check('private play-tests make no tag requests or page views', !local.requested.length && !local.config);

  H.suite('Simulation outcomes');
  const G = page.sandbox.PM_GAME;
  for (const [sequence, months, letter, reason] of [
    ['BBACBACBAB', 10, 'A', null], ['AACB', 4, 'F', 'cost'], ['CCBDCBBABA', 10, 'F', 'confidence']
  ]) {
    let game = G.newGame(scenario.seed);
    for (const choice of sequence) {
      game = G.choose(game, G.choices(game)['ABCD'.indexOf(choice)].id);
    }
    const report = G.report(game);
    H.deep('shipped replay, displayed buttons ' + sequence,
      [report.monthsRun, report.grade.letter, report.cancelReason], [months, letter, reason]);
  }
}

module.exports = { title: TITLE, run };
if (require.main === module) {
  H.reset();
  run();
  H.report(TITLE);
}
