'use strict';
const G = require('../src/game/engine');
const H = require('./harness');
const TITLE = 'Construction and site events';

function run() {
  const { siteState, structure, instrument, interpolate, formatReading } = require('../src/game/construction');
  const view = (game, screen = 'review') => siteState(game, screen, G);
  const choose = (game, index = 0) => G.choose(game, G.currentEvent(game).responses.at(index).id);
  const replay = (game, month) => {
    const turn = game.history[month - 1];
    return view({
      ev: turn.after.ev, pv: turn.after.pv, history: game.history.slice(0, month),
      status: month === game.month ? game.status : 'active'
    });
  };
  H.suite('Earned and planned work');
  let s = G.newGame('CRACK');
  H.eq('charter previews the intended building', view(s, 'charter').built, 1);
  H.eq('the first review begins on bare ground', view(s, 'decision').built, 0);
  H.eq('zero work has no frame', structure(0).floors[0].frame, 0);
  H.eq('four floors at handover', structure(1).floors.length, 4);
  H.check('glazing follows framing and floors rise in order', Array.from({ length: 101 }, (_, i) =>
    structure(i / 100).floors.every((floor, n, levels) =>
      floor.glass >= 0 && floor.glass <= floor.frame && floor.frame <= 1 &&
      (!n || !floor.frame || levels[n - 1].frame === 1))).every(Boolean));
  H.check('glazing finished at full value', structure(1).floors.every(f => f.glass === 1));
  H.eq('the top of the roof is still ahead at half value', structure(.5).roof, 0);
  H.eq('full value finishes the roof', structure(1).roof, 1);
  const turns = [];
  while (!G.isOver(s)) {
    const before = s;
    s = choose(s);
    const scene = view(s);
    turns.push(s);
    H.deep('month ' + s.month + ' animates only the work earned this turn',
      [scene.from, scene.built, scene.planned], [before.ev / G.BAC, s.ev / G.BAC, s.pv / G.BAC]);
  }
  H.check('closing an unfinished build preserves the shortfall', view(s, 'report').built < 1);
  H.eq('next decision starts at the completed level', view(turns[1], 'decision').from, turns[1].ev / G.BAC);

  H.suite('Visible events only');
  H.check('a future storm stays hidden', !view(turns[2]).rain);
  H.check('storm appears during decision and review', view(turns[2], 'decision').rain && view(turns[3]).rain);
  H.check('weather clears next month', !view(turns[3], 'decision').rain);
  H.check('inspection warning precedes a choice', view(turns[4], 'decision').craneFault);
  H.check('a mobile crane appears after hire', view(turns[5]).mobile && !view(turns[5]).breakdown);
  H.check('a risk that misses does not trigger weather', !view(turns[5]).rain);
  H.check('a realised failure stops the crane', view(choose(turns[4], -1)).breakdown);
  H.eq('standing down steel crews shows the delay', view(choose(turns[4], 2)).notice, 'Steelwork paused');
  let delayed = G.newGame('DELAY');
  while (delayed.month < 3) delayed = choose(delayed);
  H.check('issuing drawings on time clears the delay',
    !view(delayed).delay && view(delayed).notice === 'Drawings issued');
  const noFailure = view(choose(delayed, -1));
  H.check('reduced loads can keep the crane working if it survives',
    noFailure.reducedLoad && !noFailure.breakdown && noFailure.notice === 'Reduced loads');
  H.check('a failed crane can no longer carry reduced loads', !view(choose(turns[4], -1)).reducedLoad);
  let site = G.newGame('SITE');
  while (site.month < 3) site = choose(site);
  H.check('switching suppliers clears the delay', !view(site).delay && view(site).notice === 'New supplier');
  H.check('a steel crew shortage is not labelled as a late delivery', view(choose(site)).notice.includes('Crew shortage'));
  H.check('lift delays appear at month eight', view(turns[7]).delay);
  H.check('a late lift is visibly distinct from a delayed delivery',
    view(turns[7]).lift && view(turns[6], 'decision').lift && !view(turns[7], 'decision').lift);
  let finished = G.newGame('STORM');
  while (!G.isOver(finished)) finished = choose(finished);
  H.eq('the completed site reflects 100% earned value', view(finished, 'report').notice, 'Build complete');
  H.check('temporary incidents clear at close-out', !view(s, 'report').delay);
  let cancelled = G.newGame('QA2093');
  while (!G.isOver(cancelled)) cancelled = choose(cancelled, 1);
  H.check('the site stops on cancellation', view(cancelled).stopped && view(cancelled, 'report').stopped);
  let wet = G.newGame('QA2093');
  while (wet.month < 6) wet = choose(wet);
  H.check('a realised weather risk triggers rain independent of event', view(wet).rain);
  H.check('a concealed miss cannot signal a breakdown',
    !view({ ...s, history: [{ ...s.history.at(-1), settled: [
      { id: 'concealed-crane-fault', hidden: true, happened: false }
    ] }] }).breakdown);

  H.suite('Incident timing and replay');
  const ignored = G.choose(G.newGame('X0'), 'ignore-hours');
  H.check('a pending stop-work notice does not halt the site', !view(ignored).hold && !view(ignored, 'decision').hold);
  const halted = choose(ignored);
  H.check('a stop-work notice halts activity without cancelling the project',
    view(halted).hold && !view(halted).stopped && view(halted).notice.includes('Stop-work notice'));
  const resumed = choose(halted);
  H.check('work resumes after the incident month', !view(halted, 'decision').hold && !view(resumed).hold);
  H.deep('the replay shows the same temporary halt', [1, 2, 3].map(month => replay(resumed, month).hold),
    [false, true, false]);
  const noNotice = choose(G.choose(G.newGame('X6'), 'ignore-hours'));
  H.check('a missed concealed risk never halts the site', !view(noNotice).hold);

  let slot = G.choose(choose(choose(G.newGame('DELAY'))), 'release-slot');
  H.check('rebooking fabrication does not stop deliveries immediately', !view(slot).delay);
  for (let month = 4; month <= 7; month++) {
    const active = month === 5 || month === 6;
    H.eq('fabrication delay at start of month ' + month,
      view(slot, 'decision').notice.includes('Fabrication delayed'), active);
    slot = choose(slot);
    H.eq('fabrication delay at end of month ' + month, view(slot).notice.includes('Fabrication delayed'), active);
  }
  H.deep('replay honours both the offset and duration of the delay',
    [3, 4, 5, 6, 7].map(month => replay(slot, month).notice.includes('Fabrication delayed')),
    [false, false, true, true, false]);

  H.suite('Handover blockers');
  for (const [seed, warning] of [['X700', 'Lifts uncertified'], ['X98', 'Commissioning failed']]) {
    let game = G.newGame(seed);
    while (!G.isOver(game)) game = choose(game);
    H.eq(seed + ' has earned the entire budget', game.ev, G.BAC);
    const report = view(game, 'report');
    for (const scene of [view(game), replay(game, game.month), report]) {
      H.eq(seed + ' shows the unresolved warning exactly once', scene.notice.split(warning).length - 1, 1);
      H.check(seed + ' avoids a false completion cue', !scene.notice.includes('Build complete'));
    }
    H.eq(seed + ' keeps the lift warning only for uncertified lifts', report.lift, seed === 'X700');
    H.check(seed + ' hides the result until settlement', !replay(game, game.month - 1).notice.includes(warning));
  }
  let blocked = G.newGame('X206');
  while (!G.isOver(blocked)) blocked = choose(blocked);
  const warnings = view(blocked, 'report').notice;
  H.check('simultaneous blockers both remain visible',
    warnings.includes('Lifts uncertified') && warnings.includes('Commissioning failed'));

  H.suite('Milestone camera and frame pacing');
  const { milestone, camera, nextFrame, home, adjust, frameAt, dragCamera } = require('../src/game/site/camera');
  H.eq('preview has no transition', milestone(view(G.newGame('X'), 'charter')), null);
  H.eq('no rerun on next decision', milestone(view(turns[4], 'decision')), null);
  H.eq('a milestone requires earned progress', milestone({from: .09, built: .099, planned: .11}), null);
  H.eq('reach the foundation exactly', milestone({from: .08, built: .1}), 'Foundation');
  H.eq('a crossing plays once', milestone({from: .1, built: .12}), null);
  H.eq('show the last stage earned in a large jump', milestone({from: .21, built: .73}), 'Topped out');
  H.eq('no celebration during a shutdown', milestone({from: .3, built: .6, hold: true}), null);
  H.eq('failed handover is never celebrated', milestone(view(blocked)), null);
  H.check('saved turns earn the same milestones on replay', turns.every(game =>
    milestone(view(game)) === milestone(replay(game, game.month))));
  const review = view(turns[2]);
  const cue = milestone(review);
  H.check('saved review triggers a shot', !!cue);
  H.eq('manual orbit cannot rewind growth mid-shot',
    frameAt(review,700,null).work, frameAt(review,700,cue).work);
  H.eq('time-lapse settles before the next month', frameAt(review,1400,cue).work, review.built);
  H.check('a dry stop-work notice needs no idle frames', !frameAt(view(halted),1400,null).moving);
  H.check('a wet stop-work notice keeps the rain moving', frameAt({...view(halted),rain:true},1400,null).moving);
  H.check('cancellation stops even the rain', !frameAt({...view(cancelled),rain:true},1400,null).moving);
  const angle = adjust(home, .5, .2, .4);
  H.check('dragging leaves the default camera unchanged', angle.yaw !== home.yaw && angle.zoom > home.zoom);
  H.check('bounded pitch and zoom', adjust(home, 1, 50, 20).pitch < Math.PI/2 &&
    adjust(home, 1, -50, -20).zoom === 1 && adjust(home, 0, 0, 100).zoom <= 3);
  H.deep('the shot starts at the selected angle', camera(angle, 'Foundation', 0), angle);
  H.check('the shot arcs in for the work', camera(home, 'Topped out', .5).zoom > 1);
  H.deep('the shot settles back on the selected angle', camera(angle, 'Topped out', 1), angle);
  H.deep('no camera motion between milestones', camera(angle, null, .3), angle);
  for (const hz of [30, 60, 90, 120, 144]) {
    let count = 0, next = 0;
    for (let i=0; i<hz*5; i++) {
      const now = 1000*i/hz;
      const due = nextFrame(now, next);
      if (due !== null) { count++; next = due; }
    }
    H.eq(hz + ' Hz display schedules up to 60 draws per second', count, Math.min(60,hz)*5);
  }
  H.check('a stall does not build up a backlog', nextFrame(5010, 16) > 5010);

  H.suite('Camera drag and phone scrolling');
  const moves = [];
  const move = (point,x,y) => dragCamera(point,x,y,300,(yaw,pitch) => moves.push([yaw,pitch]));
  const touch = { x: 100, y: 120, touch: true };
  const still = move(touch,103,116);
  H.deep('initial drift waits for a direction', still, touch);
  H.eq('an upward swipe hands the gesture to the page', move(still,104,75), null);
  H.eq('a downward swipe also scrolls the page', move(touch,98,160), null);
  H.eq('touch scrolling never updates the camera', moves.length, 0);
  const orbit = move(touch,150,122);
  move(orbit,154,132);
  H.check('a sideways swipe orbits and ignores tilt jitter',
    moves.length === 2 && moves.every(([yaw,pitch]) => yaw < 0 && pitch === 0));
  move({ ...touch, touch: false },125,140);
  H.check('mouse drags can still tilt and orbit', moves[2][0] < 0 && moves[2][1] > 0);

  H.suite('3D site geometry');
  const { geometry, rig, stride, groups } = require('../src/game/site/mesh');
  const { landscape } = require('../src/game/site/landscape');
  const { building } = require('../src/game/site/building');
  const { equipment } = require('../src/game/site/equipment');
  const mesh = geometry();
  mesh.box(0,0,0,4,5,6,'#ffffff');
  H.eq('a box shares vertices within each face',mesh.vertices.length/stride,24);
  H.eq('six faces reference twelve triangles',mesh.indices.length,36);
  const { matrices, pose } = rig();
  const position = (id,x,y,z) => [0,1,2].map(n => {
    const k = id*16+n;
    return matrices[k]*x+matrices[k+4]*y+matrices[k+8]*z+matrices[k+12];
  });
  pose(1,[2,3,4],[5,0,0],Math.PI/2,[1,1,3],Math.PI/2);
  H.deep('the boom tilts about the cab before slewing', position(1,2,3,6).map(Math.round),[7,9,4]);
  for (const [label,scene] of [
    ['excavation',view(turns[0])], ['storm',view(turns[3])],
    ['mobile crane',view(turns[5])], ['stalled lift',view(turns[7])],
    ['handed over',view(finished,'report')], ['closed site',view(cancelled)]
  ]) {
    mesh.reset();
    landscape(mesh,scene,false);
    const grow = building(mesh,scene,false);
    const move = equipment(mesh,scene);
    const vertices = mesh.vertices;
    const complete = vertices.length > 0 && vertices.length % stride === 0 &&
      mesh.indices.length % 3 === 0 && mesh.indices.every(index => index < vertices.length/stride);
    H.check(label + ' produces complete, finite triangles', complete && vertices.every(Number.isFinite));
    const present = new Set();
    for (let i=9; i<vertices.length; i+=stride) present.add(vertices[i]);
    H.check(label + ' uses only valid part indices', [...present].every(id => Number.isInteger(id) && id>=0 && id<groups));
    grow(scene.built,pose);
    move(1,scene.built,pose);
    H.check(label + ' has finite transforms', matrices.every(Number.isFinite));
    H.eq(label + ' keeps the mast fixed on the left', matrices[1*16+12], -106);
    H.eq(label + ' removes the tower only at full value', matrices[1*16+15] === 0, scene.built === 1);
    H.eq(label + ' includes the stalled lift only when applicable', present.has(12), scene.lift);
    H.eq(label + ' raises the slab from the excavation', Math.round(position(24,0,0,6)[2]*100),
      Math.round((-5+11*structure(scene.built).foundation)*100));
  }
  mesh.reset();
  building(mesh,view(finished,'report'),true);
  H.check('the full design remains visible at handover with no solid walls',
    mesh.vertices.length > 0 && mesh.vertices.every((value,i) => i%stride !== 10 || value === 2));

  H.suite('Instrument readings');
  H.eq('zero confidence empties the scale', instrument('confidence', 0), 0);
  H.eq('full confidence reaches the end', instrument('confidence', 100), 1);
  H.check('more negative EMV extends the exposure indicator', instrument('emv', -600000, G.BAC) > instrument('emv', -100000, G.BAC));
  H.check('outliers cannot overflow the gauge', [0, .6, .9, 1, 2].every(v => instrument('cpi', v) >= 0 && instrument('cpi', v) <= 1));
  H.eq('financial animation starts at the prior value', interpolate(-375000, 55000, 0), -375000);
  H.eq('financial animation can cross zero', interpolate(-100, 100, .5), 0);
  H.eq('financial animation finishes at the exact saved value', interpolate(2136851, .123, 1), .123);

  H.suite('Displayed grade boundaries');
  const limits = [G.CANCEL.cpi, G.GRADE.strained, G.GRADE.dip, G.GRADE.target];
  for (const limit of limits) {
    H.eq('exact threshold ' + limit, formatReading(limit, limits), limit.toFixed(2));
    H.eq('just under ' + limit, formatReading(limit - .00001, limits), '<' + limit.toFixed(2));
  }
  H.eq('ordinary readings stay compact', formatReading(.9614, limits), '0.96');
  H.eq('measurement begins at a true 20%', formatReading(19.99, [20, 100], 1), '19.99');
  H.eq('unfinished work stays below 100%', formatReading(99.997, [20, 100], 1), '99.997');
  for (const [seed, grade, value] of [['QA107', 'C', '0.949'], ['QA110', 'B', '0.919']]) {
    let game = G.newGame(seed);
    while (!G.isOver(game)) game = choose(game);
    const result = G.grade(game);
    H.deep(seed + ' reveals the missed threshold',
      [result.letter, formatReading(grade === 'B' ? result.worst : result.cpi, limits)], [grade, value]);
  }
}

module.exports = { title: TITLE, run };
if (require.main === module) {
  H.reset();
  run();
  H.report(TITLE);
}
