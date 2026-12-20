import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { siteState } from './construction';
import { stage } from './site/render';
import { replayStep } from './site/camera';

const G = window.PM_GAME;

// The report replays recorded snapshots, never decisions or random draws.
function sceneAt(game, screen, index) {
  if (index === null) return siteState(game, screen, G);
  const turn = game.history[index];
  return siteState({
    ev: turn.after.ev, pv: turn.after.pv, history: game.history.slice(0, index + 1),
    status: index === game.month - 1 ? game.status : 'active'
  }, 'review', G);
}

const controls = [
  ['Rotate left', 'M9 5H3v-6 M3 5a8 8 0 1 1-1 8', [Math.PI/6], 'ArrowLeft'],
  ['Rotate right', 'M11 5h6v-6 M17 5a8 8 0 1 0 1 8', [-Math.PI/6], 'ArrowRight'],
  ['Tilt up', 'M3 11l7-7 7 7 M3 17h14', [0,.16], 'ArrowUp'],
  ['Tilt down', 'M3 9l7 7 7-7 M3 3h14', [0,-.16], 'ArrowDown'],
  ['Reset view', 'M2 8V2h6m4 0h6v6m0 4v6h-6m-4 0H2v-6 M7 10h6m-3-3v6', [], 'Home'],
  ['Zoom out', 'M3 10h14', [0,0,-.25], '-'],
  ['Zoom in', 'M3 10h14M10 3v14', [0,0,.25], '+']
];

function OrbitTools({ turn }) {
  function shortcut(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key === '=' ? '+' : event.key;
    const action = controls.find(([, , , shortcut]) => shortcut === key);
    if (!action) return;
    event.preventDefault();
    turn(...action[2]);
  }
  return (
    <div className="orbit" role="group" aria-label="3D camera" aria-describedby="orbit-hint" onKeyDown={shortcut}>
      <span id="orbit-hint">Drag to orbit<span className="sr-value"> or use the arrow keys.
        Use plus or minus to zoom and Home to reset the view.</span></span>
      {[controls.slice(0,4), controls.slice(4)].map(group => (
        <div key={group[0][0]}>
          {group.map(([label, path, step]) => (
            <button type="button" key={label} aria-label={label} title={label} onClick={() => turn(...step)}>
              <svg width="20" height="20" viewBox="-1 -2 22 24" fill="none" stroke="currentColor"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={path} />
              </svg>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

export function Site({ game, screen, motion }) {
  const canvas = useRef(null);
  const model = useRef(null);
  const drag = useRef(null);
  const [flat, setFlat] = useState(false);
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [blueprint, setBlueprint] = useState(false);
  const [replay, setReplay] = useState(null);
  const [caption, setCaption] = useState(null);
  const [previous, setPrevious] = useState(screen);
  // Keep the WebGL context across decisions, but leave the plan and replay
  // whenever a new screen opens. Never index a new game with an old turn.
  if (previous !== screen) {
    setPrevious(screen);
    setBlueprint(false);
    setReplay(null);
    if (screen === 'decision' && !game.month) setExpanded(false);
  }
  const index = screen === 'report' ? replay : null;
  const scene = useMemo(() => sceneAt(game, screen, index), [game, screen, index]);
  const { frozen, prefersStill, toggle } = motion;
  const monthly = screen === 'decision' || screen === 'review';

  useLayoutEffect(() => {
    model.current = stage(canvas.current,flat,() => setFlat(true),setVisible,setCaption);
    return () => model.current?.dispose();
  }, [flat]);
  useLayoutEffect(() => {
    model.current?.update(scene,blueprint,frozen);
  }, [scene,blueprint,frozen,flat]);
  useLayoutEffect(() => {
    if (!expanded) model.current?.turn();
  }, [expanded]);
  useEffect(() => {
    if (prefersStill && index !== null) {
      setReplay(null);
      return;
    }
    if (index === null || frozen || !visible || blueprint) return;
    const id = setTimeout(() => setReplay(index+1 < game.month ? index+1 : null), replayStep);
    return () => clearTimeout(id);
  }, [game.month, index, frozen, prefersStill, visible, blueprint]);

  function turn(...step) { model.current?.turn(...step); }
  function begin(event) {
    if (flat || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }
  function move(event) {
    const point = drag.current;
    if (event.pointerId !== point?.id) return;
    const scale = Math.PI/event.currentTarget.clientWidth;
    turn((point.x-event.clientX)*scale, (event.clientY-point.y)*scale*.55);
    point.x = event.clientX;
    point.y = event.clientY;
  }

  const size = expanded ? ' expanded explore' : blueprint ? ' expanded' : '';
  return (
    <figure className={'site' + size + (flat ? ' flat' : '')}>
      <div className="site-drawing">
        <canvas key={flat} ref={canvas} aria-hidden="true" width="560" height="326"
          onPointerDown={begin} onPointerMove={move} onLostPointerCapture={() => { drag.current = null; }} />
        {caption && visible && !blueprint && !frozen &&
          <span className="site-cue">{caption}</span>}
        {(!flat || (monthly && !blueprint)) && (
          <button type="button" className="site-zoom" aria-expanded={expanded}
            aria-label={expanded ? 'Shrink site' : flat ? 'Enlarge site' : 'Enlarge site in 3D'} onClick={() => setExpanded(!expanded)}>
            {!flat && !expanded && <span>3D</span>}
            <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" aria-hidden="true">
              <path d={expanded ? 'M1 5h4V1m6 0v4h4M1 11h4v4m6 0v-4h4' : 'M1 5V1h4m6 0h4v4M1 11v4h4m6 0h4v-4'} />
            </svg>
          </button>
        )}
      </div>
      {!flat && expanded && <OrbitTools turn={turn} />}
      <figcaption className="site-tools">
        <span className="site-notice">
          {index !== null && `Month ${index+1} · `}
          {blueprint ? 'Full design' : scene.notice}
        </span>
        <div className="site-controls">
          {screen === 'report' && !prefersStill && (
            <button type="button" onClick={() => {
              if (index === null && frozen) toggle();
              setBlueprint(false);
              setReplay(index === null ? 0 : null);
            }}>{index === null ? 'Watch build' : 'Stop replay'}</button>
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
