import { useState } from 'react';
import { formatReading, instrument, interpolate } from './construction';
import { useCountUp } from './motion';
import { Site } from './Site';

const G = window.PM_GAME;
const dollars = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function money(value, signed = false) {
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : '';
  return sign + '$' + dollars.format(Math.abs(value));
}

const gradeLimits = [G.GRADE.strained, G.GRADE.dip, G.GRADE.target];
const costLimits = [G.CANCEL.cpi, ...gradeLimits];
const progressLimits = [G.MEASURED_FROM * 100, 100];

function Plan({ game }) {
  // The month-end planned value curve is fixed. Earned value stops at the last review.
  const point = (month, fraction) => [month * 30, 78 - fraction * 72];
  const plan = [0, ...G.PLAN].map((share, i) => point(i, share));
  const earned = [point(0, 0), ...game.history.map(h => point(h.month, h.after.ev / G.BAC))];
  const [x, y] = earned.at(-1);
  return (
    <figure className="plan">
      <figcaption>
        <span>Planned work</span>
        {game.month > 0 && <span>Work completed</span>}
      </figcaption>
      <svg viewBox="-4 0 308 85" aria-hidden="true">
        <path className="grid" d="M0 6H300M0 42H300M0 78H300" />
        {plan.map(([x]) => <path className="grid" key={x} d={`M${x} 6V78`} />)}
        <polyline className="planned" points={plan.join(' ')} />
        {plan.map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.4" />)}
        {game.month > 0 && <>
          <polyline className="earned" points={earned.join(' ')} />
          <circle className="earned" cx={x} cy={y} r="3" />
        </>}
      </svg>
      <div className="axis"><span>Start</span><span>Month {G.MONTHS}</span></div>
    </figure>
  );
}

export function Header({ game, screen, motion }) {
  const charter = screen === 'charter';
  const month = game.month + (screen === 'decision' ? 1 : 0);
  return (
    <header>
      <div className="masthead">
        <div className="line">
          <span className="brand">
            <svg width="26" height="24" viewBox="0 0 26 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M1 7 13 1l12 6-12 6zM1 12l12 6 12-6M1 17l12 6 12-6" />
            </svg>
            {charter ? 'Project controls' : 'Hold the Line'}
          </span>
          <span className="seed">Seed <b>{game.seed}</b></span>
        </div>
        {charter ? <>
          <h1>Hold the Line <span className="game-subtitle">A project management simulation</span></h1>
        </> : <>
          <div className="line">
            <h1>Month {month} <span>of {G.MONTHS}</span><span className="sr-value"> · Hold the Line project management simulation</span></h1>
            <span className="phase">{screen === 'report' ? 'Close-out' :
              screen === 'review' ? 'Month end' : 'Progress review'}</span>
          </div>
          <div className="steps" aria-hidden="true">
            {G.PLAN.map((share, i) => <span key={share} className={i < game.month ? 'done' : i < month ? 'current' : ''} />)}
          </div>
          <Plan game={game} />
        </>}
      </div>
      <Site game={game} screen={screen} motion={motion} />
    </header>
  );
}

function Register({ risks }) {
  return (
    <details className="register">
      <summary>Risk register <span>{risks.length} open</span></summary>
      {risks.length === 0 ? <p>No open risks.</p> :
        <ul>{risks.map(risk => (
          <li key={risk.id}>
            {risk.name}
            <div>Month {risk.due} · {risk.p}% chance · {money(Math.abs(risk.cost))} {risk.cost < 0 ? 'loss' : 'saving'}</div>
          </li>
        ))}</ul>}
    </details>
  );
}

// Assistive technology gets one stable reading while the display counts.
export function Reading({ actual, display }) {
  if (actual === display) return actual;
  return <>
    <span className="sr-value">{actual}</span>
    <span aria-hidden="true">{display}</span>
  </>;
}

function Gauge({ kind, label, value, final, format }) {
  const reading = instrument(kind, value, G.BAC);
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <Reading actual={format(final)} display={format(value)} />
        <span className={`track ${kind}`} aria-hidden="true">
          <i style={{transform: `scaleX(${reading})`}} />
        </span>
      </dd>
    </div>
  );
}

export function Readings({ report, animate }) {
  const { gauges: g, openRisks, monthsRun } = report;
  const [expanded, setExpanded] = useState(false);
  const t = useCountUp(animate);
  const before = report.decisions.at(-1)?.before ?? g;
  const measurement = kind => ({
    kind, value: interpolate(before[kind], g[kind], t), final: g[kind]
  });
  return (
    <section className="readings" aria-label="Project status">
      <button className="status-toggle" type="button" aria-expanded={expanded}
        aria-controls="status-details" onClick={() => setExpanded(!expanded)}>
        <span>Project status</span>
        <span>{openRisks.length} open {openRisks.length === 1 ? 'risk' : 'risks'}</span>
      </button>
      <div id="status-details">
        <dl className="gauges">
          <Gauge {...measurement('cpi')} label="Cost efficiency (CPI)" format={v => formatReading(v, costLimits)} />
          <Gauge {...measurement('spi')} label="Schedule efficiency (SPI)" format={v => formatReading(v, gradeLimits)} />
          <Gauge {...measurement('emv')} label="Risk exposure (EMV)" format={v => money(Math.round(v), true)} />
          <Gauge {...measurement('confidence')} label="Stakeholder confidence" format={v => Math.round(v) + ' / 100'} />
        </dl>
        {monthsRun > 0 && <div className="progress">
          <span>Work completed <b>{formatReading(g.pctComplete, progressLimits, 1)}%</b></span>
          <span>Planned <b>{Math.round(g.pv / g.bac * 100)}%</b></span>
        </div>}
        <Register risks={openRisks} />
      </div>
    </section>
  );
}
