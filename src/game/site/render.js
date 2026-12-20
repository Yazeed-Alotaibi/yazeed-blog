import { drawing, WIDTH, HEIGHT } from './drawing';
import { yard } from './yard';
import { activity, weather } from './activity';
import { adjust, camera, home, milestone, nextFrame, frameAt, replayStep } from './camera';
import { webgl } from './webgl';

// Retain the illustrated site if GPU rendering is blocked or interrupted.
function illustration(canvas) {
  const ctx = canvas.getContext('2d');
  const base = document.createElement('canvas');
  const back = base.getContext('2d');
  if (!ctx || !back) return null;
  const moving = drawing(ctx), fixed = drawing(back);
  let scene, blueprint, lastProgress;
  return {
    prepare(next, plan) {
      scene = next;
      blueprint = plan;
      lastProgress = undefined;
    },
    draw(progress,seconds) {
      if (canvas.width !== base.width || canvas.height !== base.height) {
        base.width = canvas.width;
        base.height = canvas.height;
        for (const context of [ctx,back]) {
          context.setTransform(base.width/WIDTH,0,0,base.height/HEIGHT,0,0);
          context.lineJoin = 'round';
          context.lineCap = 'round';
        }
        lastProgress = undefined;
      }
      if (progress !== lastProgress) {
        back.clearRect(0,0,WIDTH,HEIGHT);
        yard(fixed,scene,progress,blueprint);
        lastProgress = progress;
      }
      ctx.clearRect(0,0,WIDTH,HEIGHT);
      ctx.drawImage(base,0,0,WIDTH,HEIGHT);
      if (!blueprint) {
        activity(moving,scene,seconds,progress);
        if (scene.rain) weather(moving,seconds);
      }
    }
  };
}

// A single context stays mounted through all ten months and the replay.
// React receives only visibility and caption changes, never frame updates.
export function stage(canvas, flat, onLoss, onVisible, onCaption) {
  let renderer;
  if (flat) renderer = illustration(canvas);
  else {
    try { renderer = webgl(canvas); }
    catch { onLoss(); return; }
    if (!renderer) { onLoss(); return; }
  }
  if (!renderer) return;
  let scene, blueprint, frozen, cue, caption;
  let visible = false, dirty = false;
  let frame, lastTime, deadline, elapsed, state, seconds = 0;
  let view = home;
  const live = () => visible && !document.hidden;
  const playing = () => !frozen && !blueprint && state.moving;

  function draw() {
    state = frameAt(scene,elapsed,cue);
    renderer.draw(state.work,seconds,camera(view,cue,state.shot));
    if (state.caption !== caption) {
      caption = state.caption;
      onCaption(caption);
    }
    dirty = false;
  }

  function tick(now) {
    frame = undefined;
    if (!live()) return;
    const due = nextFrame(now,deadline);
    if (due !== null || !playing()) {
      if (playing()) {
        const delta = Math.max(0,now-lastTime);
        seconds += Math.min(delta,100)/1000;
        elapsed = Math.min(replayStep,elapsed+delta);
        lastTime = now;
        deadline = due;
      }
      draw();
    }
    if (playing()) frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    frame = undefined;
    onVisible(live());
    if (!live() || !scene) return;
    if (dirty) draw();
    if (playing()) {
      lastTime = performance.now();
      deadline = lastTime + 1000/60;
      frame = requestAnimationFrame(tick);
    }
  }
  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1,2);
    const width = Math.max(1,Math.round(canvas.clientWidth*ratio));
    const height = Math.max(1,Math.round(canvas.clientHeight*ratio));
    if (width === canvas.width && height === canvas.height) return;
    canvas.width = width;
    canvas.height = height;
    dirty = true;
    if (live() && scene) draw();
  }
  function update(next,plan,pause) {
    const changed = next !== scene;
    if (changed || plan !== blueprint) renderer.prepare(next,plan);
    scene = next;
    blueprint = plan;
    frozen = pause;
    if (changed) {
      cue = milestone(scene);
      elapsed = 0;
    }
    if (pause || plan) {
      elapsed = replayStep;
      cue = null;
    }
    dirty = true;
    resize();
    sync();
  }
  function turn(yaw,pitch,zoom) {
    const current = camera(view,cue,state?.shot ?? 0);
    view = yaw === undefined ? home : adjust(current,yaw,pitch,zoom);
    cue = null;
    dirty = true;
    if (live() && frame === undefined) frame = requestAnimationFrame(tick);
  }
  const size = new ResizeObserver(resize);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  size.observe(canvas);
  visibility.observe(canvas);
  canvas.addEventListener('webglcontextlost',onLoss);
  document.addEventListener('visibilitychange',sync);
  return {
    update, turn,
    dispose() {
      cancelAnimationFrame(frame);
      size.disconnect();
      visibility.disconnect();
      canvas.removeEventListener('webglcontextlost',onLoss);
      document.removeEventListener('visibilitychange',sync);
      renderer.dispose?.();
    }
  };
}
