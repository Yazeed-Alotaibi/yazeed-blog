const G = window.PM_GAME;
const dollars = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function money(value, signed = false) {
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : '';
  return sign + '$' + dollars.format(Math.abs(value));
}

function costIndex(cpi) {
  // Show enough precision to explain a cancellation just under the limit.
  for (let digits = 2; digits <= 4; digits++) {
    const reading = cpi.toFixed(digits);
    if (cpi >= G.CANCEL.cpi || Number(reading) < G.CANCEL.cpi) return reading;
  }
  return '<' + G.CANCEL.cpi.toFixed(2);
}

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

export function Header({ game, screen }) {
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
          <h1>Hold the Line</h1>
          <p>A project management simulation</p>
        </> : <>
          <div className="line">
            <h1>Month {month} <span>of {G.MONTHS}</span></h1>
            <span className="phase">{screen === 'report' ? 'Close-out' :
              screen === 'review' ? 'Month end' : 'Progress review'}</span>
          </div>
          <div className="steps" aria-hidden="true">
            {G.PLAN.map((share, i) => <span key={share} className={i < game.month ? 'done' : i < month ? 'current' : ''} />)}
          </div>
        </>}
      </div>
      <Plan game={game} />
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

export function Readings({ report }) {
  const { gauges: g, openRisks, monthsRun } = report;
  return (
    <section className="readings" aria-label="Project status">
      <dl className="gauges">
        <div><dt>Cost efficiency (CPI)</dt><dd>{costIndex(g.cpi)}</dd></div>
        <div><dt>Schedule efficiency (SPI)</dt><dd>{g.spi.toFixed(2)}</dd></div>
        <div><dt>Risk exposure (EMV)</dt><dd>{money(g.emv, true)}</dd></div>
        <div><dt>Stakeholder confidence</dt><dd>{g.confidence}<small> / 100</small></dd></div>
      </dl>
      {monthsRun > 0 && <div className="progress">
        <span>Work completed <b>{g.pctComplete.toFixed(1)}%</b></span>
        <span>Planned <b>{Math.round(g.pv / g.bac * 100)}%</b></span>
      </div>}
      <Register risks={openRisks} />
    </section>
  );
}
