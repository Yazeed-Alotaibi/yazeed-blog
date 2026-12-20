'use strict';

const { replayStep } = require('./site/camera');

function enterTask(heading, watchBuild) {
  const doc = heading.ownerDocument;
  const browser = doc.defaultView;
  function belowFold() {
    const viewport = browser.visualViewport;
    const bottom = viewport ? viewport.offsetTop + viewport.height : browser.innerHeight;
    return heading.getBoundingClientRect().bottom > bottom;
  }

  function show(behavior) {
    heading.focus({ preventScroll: true });
    if (belowFold()) heading.scrollIntoView({ block: 'center', behavior });
  }

  if (!watchBuild || !belowFold()) {
    show('instant');
    return;
  }

  // Allow the same time for construction and the milestone as in replay.
  // Never move the page or steal focus once the player has taken control.
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal, passive: true };
  const timer = browser.setTimeout(() => {
    cancel();
    show(browser.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
  }, replayStep);
  function cancel() {
    browser.clearTimeout(timer);
    lifetime.abort();
  }
  for (const event of ['pointerdown', 'keydown', 'wheel', 'focusin', 'visibilitychange']) {
    doc.addEventListener(event, cancel, options);
  }
  browser.addEventListener('scroll', () => { if (browser.scrollY > 0) cancel(); }, options);
  return cancel;
}

module.exports = { enterTask };
