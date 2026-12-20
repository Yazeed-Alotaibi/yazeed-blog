import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
function subscribe(change) {
  reduced.addEventListener('change', change);
  return () => reduced.removeEventListener('change', change);
}

export function useMotion() {
  const prefersStill = useSyncExternalStore(subscribe, () => reduced.matches);
  const [paused, setPaused] = useState(false);
  return { prefersStill, frozen: prefersStill || paused, toggle: () => setPaused(value => !value) };
}

// Mounted once per result. Pausing, skipping or disabling motion always
// leaves the real value in place, even halfway through an animation.
export function useCountUp(animate) {
  const [t, setT] = useState(animate ? 0 : 1);
  const finished = useRef(!animate);
  useLayoutEffect(() => {
    if (!animate || finished.current) {
      finished.current = true;
      setT(1);
      return;
    }
    const start = performance.now();
    let frame;
    function tick(now) {
      const progress = Math.max(0,Math.min(1, (now - start) / 800));
      setT(1 - (1 - progress) ** 3);
      if (progress < 1) frame = requestAnimationFrame(tick);
      else finished.current = true;
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animate]);
  return animate ? t : 1;
}
