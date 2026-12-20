/* Map earned value onto a four-storey model. These are visual milestones,
   independent of the engine's cost, scheduling and risk calculations. */
'use strict';

const clamp = value => Math.max(0, Math.min(1, value));
const portion = (work, start, end) => clamp((work - start) / (end - start));

function structure(work) {
  const floors = Array.from({ length: 4 }, (_, i) => ({
    frame: clamp((work * 100 - 10 - 15 * i) / 15),
    glass: clamp((work * 100 - 35 - 15 * i) / 15)
  }));
  return { foundation: portion(work, 0, .1), floors, roof: portion(work, .8, 1) };
}

// The rebooked slot affects later months. Read its timing from the same
// response the engine used, including when replaying a prefix of the log.
function fabricationDelayed(history, month, engine) {
  const release = history.find(turn => turn.responseId === 'release-slot');
  if (!release) return false;
  const event = engine.EVENTS.find(event => event.id === release.eventId);
  const { from, months } = event.responses.find(r => r.id === release.responseId).effects.pace;
  const start = release.month + (from || 0);
  return month >= start && month < start + months;
}

function siteState(game, screen, engine) {
  const preview = screen === 'charter';
  const last = screen === 'review' ? game.history.at(-1) : null;
  const event = screen === 'decision' ? engine.currentEvent(game)?.id : last?.eventId;
  // Only actual incidents can change the set. Never inspect a future draw or a pending risk.
  const hit = id => Boolean(last?.settled.some(risk => risk.happened && risk.id === id));
  const built = preview ? 1 : game.ev / engine.BAC;
  const planned = preview ? 1 : game.pv / engine.BAC;
  const stopped = game.status === 'cancelled';
  const rain = event === 'storm-damage' || hit('wet-weather');
  const breakdown = hit('concealed-crane-fault');
  const craneFault = event === 'crane-fault' || breakdown;
  const choice = last?.responseId;
  const mobile = ['mobile-crane', 'mobile-and-gang'].includes(choice);
  const reducedLoad = choice === 'reduced-loads' && !breakdown;
  const stopNotice = hit('concealed-delivery-hours');
  const hold = stopped || choice === 'stand-down' || hit('injunction') || stopNotice;
  const water = event === 'groundwater' || hit('excavation-collapse');
  const blockers = engine.handover(game);
  const uncertified = blockers.includes('Lifts uncertified');
  const month = screen === 'decision' ? game.month + 1 : last?.month;
  const delays = [];
  if (event === 'lift-delay' && !uncertified) delays.push('Lift delay');
  if (choice === 'pause-steel') delays.push('Steelwork paused');
  if (month && fabricationDelayed(game.history, month, engine)) delays.push('Fabrication delayed');
  if (event === 'late-drawings' && !choice) delays.push('Drawings delayed');
  if ((event === 'switchgear' && choice !== 'alternative-supplier') ||
      hit('long-lead') || hit('deliveries-slowed')) delays.push('Supply delay');
  if (hit('erector-fails')) delays.push('Crew shortage');
  delays.push(...blockers);
  const notices = [];
  if (stopped) notices.push('Work stopped');
  else if (stopNotice) notices.push('Stop-work notice');
  else if (hold) notices.push('Site stand-down');
  if (rain) notices.push(event === 'storm-damage' ? 'Storm damage' : 'Wet weather');
  if (breakdown) notices.push('Crane failure');
  else if (mobile) notices.push('Mobile crane');
  else if (reducedLoad) notices.push('Reduced loads');
  else if (craneFault && !choice) notices.push('Crane fault');
  if (choice === 'pay-engineer') notices.push('Drawings issued');
  if (choice === 'release-slot') notices.push('Fabrication rebooked');
  if (choice === 'alternative-supplier') notices.push('New supplier');
  notices.push(...delays);
  if (water) notices.push('Groundwater');
  const stage = built < .1 ? 'Groundworks' : built < .7 ? 'Rising frame' :
    built < .95 ? 'Fit-out' : built < 1 ? 'Finishing work' : 'Build complete';
  return {
    built, planned, preview, stopped, rain, water, breakdown, craneFault, mobile, reducedLoad, hold,
    blocked: blockers.length > 0, delay: delays.length > 0, lift: event === 'lift-delay' || uncertified,
    from: last ? last.before.ev / engine.BAC : built,
    notice: preview ? 'Design preview' : notices.join(' · ') || stage
  };
}

// Scales are for the graphical indicators only. The figures keep their full range.
function instrument(kind, value, budget) {
  if (kind === 'confidence') return clamp(value / 100);
  if (kind === 'emv') return clamp(Math.abs(value) / (budget * .05));
  return portion(value, .6, 1.2);
}

function interpolate(start, end, t) {
  return t >= 1 ? end : start + (end - start) * t;
}

// A rounded index must never imply that the player met a threshold they missed.
function formatReading(value, limits, digits = 2) {
  const normal = value.toFixed(digits);
  const missed = limits.find(limit => value < limit && Number(normal) >= limit);
  if (missed === undefined) return normal;
  for (let precision = digits + 1; precision <= 4; precision++) {
    const reading = value.toFixed(precision);
    if (Number(reading) < missed) return reading;
  }
  return '<' + missed.toFixed(digits);
}

module.exports = { siteState, structure, instrument, interpolate, formatReading };
