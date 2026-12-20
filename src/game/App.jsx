import { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { bestGrade, seedFromHash } from './session';
import { Header, Readings } from './Readings';
import { Charter, Decision, Review, Report, DecisionLog } from './Screens';
import { useMotion } from './motion';

const G = window.PM_GAME;

function track(name, params) {
  // The play-test page ships without analytics.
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

  // Each response changes the whole task. Start the new screen at its heading,
  // even when a short phone had to scroll to the last response.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    if (screen !== 'charter') title.current.focus({ preventScroll: true });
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
    <main className={screen}>
      <Header game={game} screen={screen} motion={motion} />
      <div className="workspace">
        <section className="task" aria-labelledby="task-title">
          {screen === 'charter' && <Charter best={best} onStart={start} />}
          {screen === 'decision' && <Decision titleRef={title} event={G.currentEvent(game)} onChoose={choose} />}
          {screen === 'review' && <Review titleRef={title} game={game} report={report} onNext={advance} animate={!motion.frozen} />}
          {screen === 'report' && <Report titleRef={title} report={report} best={best} onReplay={start} onNew={onNew} />}
        </section>
        <Readings key={screen} report={report} animate={screen === 'review' && !motion.frozen} />
      </div>
      {screen === 'report' && <DecisionLog decisions={report.decisions} />}
    </main>
  );
}

const root = createRoot(document.getElementById('game'));
function showCharter(hash) {
  const seed = seedFromHash(hash, window.PM_GAME_RNG);
  if (location.hash !== '#' + seed) history.replaceState(null, '', '#' + seed);
  root.render(<App key={seed} seed={seed} onNew={() => showCharter('')} />);
}
window.addEventListener('hashchange', () => showCharter(location.hash));
showCharter(location.hash);
