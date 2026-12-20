'use strict';

const { interpolate } = require('../construction');
const replayStep = 1450;
const home = { yaw: .64, pitch: .47, zoom: 1 };
const milestones = [
  [1, 'Roof fitted'], [.95, 'Enclosed'], [.7, 'Topped out'],
  [.5, 'Halfway'], [.25, 'First floor'], [.1, 'Foundation']
];

function milestone(scene) {
  if (scene.hold || scene.blocked || scene.preview) return null;
  return milestones.find(([work]) => scene.from < work && work <= scene.built)?.[1] ?? null;
}

function adjust(view, yaw, pitch = 0, zoom = 0) {
  return {
    yaw: view.yaw + yaw,
    pitch: Math.max(.18, Math.min(1.35, view.pitch + pitch)),
    zoom: Math.max(1, Math.min(2.5, view.zoom + zoom))
  };
}

// A browser can send several small pointer moves before it starts a page
// pan. Wait for a clear sideways gesture and ignore vertical drift after it.
function dragCamera(point, x, y, width, turn) {
  const dx = x - point.x;
  const dy = y - point.y;
  if (point.touch && !point.orbit) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return point;
    if (Math.abs(dy) >= Math.abs(dx)) return null;
  }
  const scale = Math.PI / width;
  turn(-dx*scale, point.touch ? 0 : dy*scale*.55);
  return { ...point, x, y, orbit: true };
}

// A rising frame reads best against the sky, a slab or roof from above.
// Ease both ends back into the player's chosen orbit without a camera cut.
function camera(view, cue, t) {
  if (!cue || t <= 0 || t >= 1) return view;
  const overhead = cue === 'Foundation' || cue === 'Roof fitted';
  const arc = Math.sin(t * Math.PI) ** 2;
  return adjust(view, (overhead ? .36 : -.42)*arc, (overhead ? .29 : -.17)*arc, .31*arc);
}

// The work clock is independent of the camera, so taking manual control
// halfway through a shot can never change how much is already built.
function frameAt(scene, ms, cue) {
  const t = Math.min(1,ms/1040);
  const shot = Math.min(1,ms/1380);
  const growing = t < 1 && scene.from !== scene.built;
  const activity = !scene.stopped && (!scene.hold || scene.rain);
  return {
    work: interpolate(scene.from,scene.built,t*t*(3-2*t)),
    shot,
    caption: shot >= .27 && shot < 1 ? cue : null,
    moving: activity || growing || Boolean(cue && shot < 1)
  };
}

// Accumulate deadlines, not rounded frame deltas. A missed refresh on e.g.
// a 90 Hz display must not lock the rest of the animation to 45 Hz.
const step = 1000 / 60;
function nextFrame(now, next) {
  if (now < next - 1) return null;
  return (now - next >= step ? now : next) + step;
}

module.exports = { home, milestone, adjust, dragCamera, camera, nextFrame, frameAt, replayStep };
