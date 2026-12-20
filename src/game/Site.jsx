import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { siteState } from './construction';
import { animateSite } from './site/render';

const G = window.PM_GAME;

// The report replays recorded snapshots, never decisions or random draws.
function sceneAt(game, screen, index) {
  if (index === null) return siteState(game, screen, G);
  const turn = game.history[index];
  return siteState({
    ev: turn.after.ev, pv: turn.after.pv, history: [turn],
    status: index === game.month - 1 ? game.status : 'active'
  }, 'review', G);
}

export function Site({ game, screen, motion }) {
  const canvas = useRef(null);
  const clock = useRef({ time: 0 });
  const [visible, setVisible] = useState(false);
  const [blueprint, setBlueprint] = useState(false);
  const [replay, setReplay] = useState(null);
  const scene = useMemo(() => sceneAt(game, screen, replay), [game, screen, replay]);
  const { frozen, prefersStill, toggle } = motion;

  useLayoutEffect(() => animateSite(canvas.current, scene, blueprint, frozen, clock, setVisible),
    [scene, blueprint, frozen]);
  useEffect(() => {
    if (prefersStill && replay !== null) {
      setReplay(null);
      return;
    }
    if (replay === null || frozen || !visible || blueprint) return;
    const id = setTimeout(() => setReplay(replay+1 < game.month ? replay+1 : null), 1450);
    return () => clearTimeout(id);
  }, [game.month, replay, frozen, prefersStill, visible, blueprint]);

  return (
    <figure className="site">
      <canvas ref={canvas} aria-hidden="true" width="560" height="326" />
      <figcaption className="site-tools">
        <span className="site-notice">
          {replay !== null && `Month ${replay+1} · `}
          {blueprint ? 'Full design' : scene.notice}
        </span>
        <div className="site-controls">
          {screen === 'report' && !prefersStill && (
            <button type="button" onClick={() => {
              if (replay === null && frozen) toggle();
              setBlueprint(false);
              setReplay(replay === null ? 0 : null);
            }}>{replay === null ? 'Watch build' : 'Stop replay'}</button>
          )}
          <button type="button" onClick={() => setBlueprint(value => !value)}>
            <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" aria-hidden="true">
              <path d="M1 4.5 8 1l7 3.5v7L8 15l-7-3.5zM1 4.5 8 8l7-3.5M8 8v7" />
            </svg>
            {blueprint ? 'Site view' : 'Blueprint'}
          </button>
          {!prefersStill && <button className="pause" type="button" aria-label={frozen ? 'Resume motion' : 'Pause motion'} onClick={toggle}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
              <path d={frozen ? 'M4 1 15 8 4 15Z' : 'M3 2h3v12H3zm7 0h3v12h-3z'} />
            </svg>
          </button>}
        </div>
      </figcaption>
    </figure>
  );
}
