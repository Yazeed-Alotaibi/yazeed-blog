import { drawing, WIDTH, HEIGHT } from './drawing';
import { yard } from './yard';
import { activity, weather } from './activity';
import { interpolate } from '../construction';

// Keep the site and office in a backing canvas. Only moving machinery and
// weather need repainting once this month's construction has settled.
export function animateSite(canvas, scene, blueprint, frozen, clock, setVisible) {
  const ctx = canvas.getContext('2d');
  const base = document.createElement('canvas');
  const back = base.getContext('2d');
  if (!ctx || !back) return;
  const moving = drawing(ctx);
  const fixed = drawing(back);
  const lowPower = navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 4;
  const ratio = Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2);
  const interval = 1000 / (lowPower ? 20 : 30);
  let visible = false;
  let frame, lastTime, lastProgress;
  let elapsed = frozen || blueprint || clock.current.scene === scene ? 1 : 0;
  clock.current.scene = scene;

  function draw() {
    const progress = interpolate(scene.from, scene.built, elapsed * elapsed * (3 - 2*elapsed));
    if (progress !== lastProgress) {
      back.clearRect(0,0,WIDTH,HEIGHT);
      yard(fixed, scene, progress, blueprint);
      lastProgress = progress;
    }
    ctx.clearRect(0,0,WIDTH,HEIGHT);
    ctx.drawImage(base,0,0,WIDTH,HEIGHT);
    activity(moving,scene,clock.current.time,progress);
    if (scene.rain) weather(moving,clock.current.time);
  }

  function resize() {
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.round(width * HEIGHT / WIDTH);
    if (width === canvas.width && height === canvas.height && lastProgress !== undefined) return;
    canvas.width = base.width = width;
    canvas.height = base.height = height;
    for (const context of [ctx,back]) {
      context.setTransform(width / WIDTH,0,0,height / HEIGHT,0,0);
      context.lineJoin = 'round';
      context.lineCap = 'round';
    }
    lastProgress = undefined;
    draw();
  }

  function tick(now) {
    const delta = now - lastTime;
    if (delta >= interval - 1) {
      clock.current.time += Math.min(delta,100) / 1000;
      elapsed = Math.min(1, elapsed + delta / (lowPower ? 680 : 1040));
      lastTime = now;
      draw();
    }
    if (!scene.stopped || elapsed < 1) frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    setVisible(visible && !document.hidden);
    if (frozen || blueprint || document.hidden || !visible) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }
  const size = new ResizeObserver(resize);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  resize();
  size.observe(canvas);
  visibility.observe(canvas);
  document.addEventListener('visibilitychange',sync);
  return () => {
    cancelAnimationFrame(frame);
    size.disconnect();
    visibility.disconnect();
    document.removeEventListener('visibilitychange',sync);
  };
}
