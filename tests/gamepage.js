'use strict';

const H = require('./harness');
const TITLE = 'Simulation page';
const FILE = 'project-management-simulation.html';

function run() {
  H.suite('Replay and local records');
  const { seedFromHash, bestGrade } = require('../src/game/session');
  const RNG = require('../src/game/rng');
  H.eq('encoded spaces do not become digits', seedFromHash('#a%20B-c', RNG), 'ABC');
  H.eq('malformed escapes still pass through normalization', seedFromHash('#a%zz', RNG), 'AZZ');
  H.eq('long seeds are capped', seedFromHash('#123456789012345', RNG), '123456789012');
  const fresh = seedFromHash('#---', RNG);
  H.check('empty seed gets a new code', fresh.length === 6 && [...fresh].every(c => RNG.ALPHABET.includes(c)));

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

  H.suite('Standalone game artifact');
  const generator = require('../tools/gamepage');
  const page = H.loadPage(FILE);
  H.check('game page matches its sources', page.html === generator.build());
  H.check('title identifies the simulation',
    page.html.includes('<title>Project Management Simulation Game: Run a 10-Month Build</title>'));
  H.check('kept out of search', page.html.includes('<meta name="robots" content="noindex">'));
  H.check('no external scripts, tracking snippet or external styles',
    !/<script[^>]+src=|googletagmanager|<link[^>]+stylesheet/i.test(page.html));
  H.eq('three engine blocks and the React UI', page.blocks.length, 4);
  H.deep('harness loads the ordered logic before the browser UI', page.loaded, [0, 1, 2]);
  const G = page.sandbox.PM_GAME;
  for (const [choice, months, letter, reason] of [[0, 10, 'A', null], [1, 4, 'F', 'cost'], [-1, 10, 'F', 'confidence']]) {
    let game = G.newGame(scenario.seed);
    for (let i = 0; i < G.MONTHS && !G.isOver(game); i++) {
      game = G.choose(game, G.currentEvent(game).responses.at(choice).id);
    }
    const report = G.report(game);
    H.deep('shipped replay, response index ' + choice,
      [report.monthsRun, report.grade.letter, report.cancelReason], [months, letter, reason]);
  }
}

module.exports = { title: TITLE, run };
if (require.main === module) {
  H.reset();
  run();
  H.report(TITLE);
}
