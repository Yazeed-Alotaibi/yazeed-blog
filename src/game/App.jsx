import { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { bestGrade, resolveFragment } from './session';
import { Header, Readings } from './Readings';
import { Charter, Decision, Review, Report, DecisionLog } from './Screens';
import { useMotion } from './motion';
import { enterTask } from './task-focus';

const G = window.PM_GAME;

function track(name, params) {
  // The tag is optional and only loads on the live site.
  try {
    if (typeof window.gtag === 'function') window.gtag('event', name, params);
  } catch {
    // A blocked tag must never interrupt a decision.
  }
}

function App({ seed, onNew }) {
  const [view, setView] = useState(() => {
    const game = G.newGame(seed);
    return { game, screen: 'charter', best: bestGrade(window, game) };
  });
  const { game, screen, best } = view;
  const title = useRef(null);
  const motion = useMotion();
  const report = G.report(game);

  // Check motion only on entry. Toggling pause must not reposition a screen.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (title.current) return enterTask(title.current, screen === 'review' && !motion.frozen);
  }, [screen]);

  function start() {
    setView({ game: G.newGame(seed), screen: 'decision', best });
    track('sim_start', {});
  }

  function choose(id) {
    const next = G.choose(game, id);
    const grade = G.grade(next);
    const record = grade ? bestGrade(window, next, grade.letter) : best;
    setView({ game: next, screen: 'review', best: record });
    if (grade) {
      track('sim_complete', { grade: grade.letter, outcome: next.status, months: next.month });
    }
  }

  function advance() {
    setView({ ...view, screen: G.isOver(game) ? 'report' : 'decision' });
  }

  return (
    <div className={screen}>
      <Header game={game} screen={screen} motion={motion} />
      <div className="workspace">
        <section className="task" aria-labelledby="task-title">
          {screen === 'charter' && <Charter best={best} onStart={start} />}
          {screen === 'decision' && <Decision titleRef={title} event={G.currentEvent(game)} choices={G.choices(game)} onChoose={choose} />}
          {screen === 'review' && <Review titleRef={title} game={game} report={report} onNext={advance} animate={!motion.frozen} />}
          {screen === 'report' && <Report titleRef={title} report={report} best={best} onReplay={start} onNew={onNew} />}
        </section>
        <Readings key={screen} report={report} animate={screen === 'review' && !motion.frozen} />
      </div>
      {screen === 'report' && <DecisionLog decisions={report.decisions} />}
    </div>
  );
}

const root = createRoot(document.getElementById('game'));
let currentSeed;

function jumpTo(target) {
  target.focus({ preventScroll: true });
  target.scrollIntoView();
}

// Ordinary clicks keep the scenario URL intact. Let the browser open a
// separate tab or window when requested.
document.addEventListener('click', event => {
  const link = event.target.closest('a[data-jump]');
  if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const target = document.getElementById(link.hash.slice(1));
  if (!target) return;
  event.preventDefault();
  jumpTo(target);
});

function Page({ seed, target }) {
  // Run after the charter has mounted and reset its scroll position.
  useLayoutEffect(() => {
    if (target) jumpTo(document.getElementById(target));
  });
  return <App key={seed} seed={seed} onNew={() => navigate('')} />;
}

function navigate(hash) {
  const { seed, target } = resolveFragment(hash, window.PM_GAME_RNG, currentSeed);
  currentSeed = seed;
  if (location.hash !== '#' + seed) history.replaceState(null, '', '#' + seed);
  root.render(<Page seed={seed} target={target} />);
}
window.addEventListener('hashchange', () => navigate(location.hash));
navigate(location.hash);
