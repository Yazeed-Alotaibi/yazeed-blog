import { money, Reading } from './Readings';
import { useCountUp } from './motion';

const G = window.PM_GAME;
const threshold = G.CANCEL.cpi.toFixed(2);
const measuredFrom = G.MEASURED_FROM * 100;

function Next({ children, onClick }) {
  return (
    <button className="primary" type="button" onClick={onClick}>
      {children}
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor"
        strokeWidth="1.8" aria-hidden="true"><path d="M2 10h15m-6-6 6 6-6 6" /></svg>
    </button>
  );
}

function Best({ grade }) {
  return grade && <p className="note">Best grade for this seed <b>{grade}</b> · Saved on this device</p>;
}

export function Charter({ best, onStart }) {
  return (
    <>
      <div className="charter-intro">
        <p className="eyebrow">Project charter</p>
        <a href="#guide" data-jump>How to play <span aria-hidden="true">↓</span></a>
      </div>
      <h2 id="task-title">Four-storey office build</h2>
      <p>You’re the client’s project manager. Each month, make one decision to keep the build on budget
        and on time while keeping the sponsor’s trust.</p>
      <dl className="terms">
        <div><dt>Budget</dt><dd>${(G.BAC / 1e6).toFixed(1)}M</dd></div>
        <div><dt>Duration</dt><dd>{G.MONTHS} months</dd></div>
      </dl>
      <Next onClick={onStart}>Start month 1</Next>
      <Best grade={best} />
      <p className="note">The sponsor cancels if confidence reaches zero. Once {measuredFrom}% of the work is done,
        a CPI below {threshold} also ends the project.</p>
    </>
  );
}

export function Decision({ titleRef, event, choices, onChoose }) {
  return (
    <>
      <h2 id="task-title" ref={titleRef} tabIndex={-1}>{event.title}</h2>
      <p>{event.brief}</p>
      <h3 className="eyebrow">Choose a response</h3>
      <div className="responses">
        {choices.map((response, i) => (
          <button type="button" key={response.id} onClick={() => onChoose(response.id)}>
            <span className="letter" aria-hidden="true">{String.fromCharCode(65 + i)}</span>
            <span>{response.label}<small>{response.hint}</small></span>
          </button>
        ))}
      </div>
    </>
  );
}

function Cancellation({ report }) {
  if (report.status !== 'cancelled') return null;
  return (
    <p className="reason">{report.cancelReason === 'confidence'
      ? 'Stakeholder confidence fell to zero. The sponsor stopped the build.'
      : `The sponsor stopped the build because cost efficiency fell below ${threshold}.`}
    </p>
  );
}

function Settlements({ risks }) {
  if (!risks.length) return null;
  return (
    <ul className="settled">
      {risks.map(risk => (
        <li key={risk.id}>
          <strong>{risk.happened ? 'Occurred' : 'Did not occur'}</strong>
          {risk.hidden && ' · Previously concealed'}
          <span>{risk.name}</span>
          {risk.cost !== 0 && <b>Cost {money(-risk.cost, true)}</b>}
        </li>
      ))}
    </ul>
  );
}

export function Review({ titleRef, game, report, onNext, animate }) {
  const t = useCountUp(animate);
  const last = report.decisions.at(-1);
  const visible = last.settled.filter(risk => !risk.hidden || risk.happened);
  const change = last.after.confidence - last.before.confidence;
  const spent = last.after.ac - last.before.ac;
  return (
    <>
      <p className="eyebrow">Decision outcome</p>
      <h2 id="task-title" ref={titleRef} tabIndex={-1}>
        {report.status === 'cancelled' ? 'Project cancelled' : last.title}
      </h2>
      <Cancellation report={report} />
      <p>{last.outcome}</p>
      <dl className="ledger">
        <div>
          <dt>Direct decision cost</dt>
          <dd><Reading actual={money(last.cost, true)} display={money(Math.round(t * last.cost), true)} /></dd>
        </div>
        <div>
          <dt>Total spent this month</dt>
          <dd><Reading actual={money(spent)} display={money(t * spent)} /></dd>
        </div>
        <div><dt>Confidence change</dt><dd>{change > 0 ? '+' : ''}{change} {Math.abs(change) === 1 ? 'pt' : 'pts'}</dd></div>
      </dl>
      {visible.length > 0 && <h3 className="eyebrow">Risks settled</h3>}
      <Settlements risks={visible} />
      <Next onClick={onNext}>{G.isOver(game) ? 'View close-out report' : 'Next month'}</Next>
    </>
  );
}

export function Report({ titleRef, report, best, onReplay, onNew }) {
  const { grade, gauges, monthsRun } = report;
  return (
    <>
      <h2 id="task-title" ref={titleRef} tabIndex={-1}>Close-out report</h2>
      <div className="verdict">
        <b>{grade.letter}</b>
        <div><strong>{grade.label}</strong><p>{monthsRun} of {G.MONTHS} months played</p></div>
      </div>
      <Cancellation report={report} />
      {grade.blockers.length > 0 && (
        <p className="reason"><strong>Handover on hold.</strong> {grade.blockers.join('. ')}.
          {' '}Earned work alone cannot clear these checks.</p>
      )}
      {grade.safety.length > 0 && (
        <p className="reason"><strong>Safety breach.</strong> {grade.safety.join('. ')}.
          {' '}The highest possible grade is C, even if the breach goes undetected.</p>
      )}
      <dl className="ledger">
        <div><dt>Total spent</dt><dd>{money(gauges.ac)}</dd></div>
        <div><dt>Earned value</dt><dd>{money(gauges.ev)}</dd></div>
        <div><dt>Planned value</dt><dd>{money(gauges.pv)}</dd></div>
      </dl>
      <div className="actions">
        <Next onClick={onReplay}>Replay same seed</Next>
        <button type="button" onClick={onNew}>New project</button>
      </div>
      {best ? <Best grade={best} /> : <p className="note">This browser couldn’t save your grade.</p>}
      <nav className="report-tools" aria-label="Related calculators">
        <h3>Check the numbers</h3>
        <p>Calculators open in a new tab.</p>
        {__REPORT_CALCULATORS__.map(({ label, href }) => (
          <a key={href} href={href} target="_blank" rel="noopener">
            {label} <span aria-hidden="true">↗</span>
          </a>
        ))}
      </nav>
    </>
  );
}

export function DecisionLog({ decisions }) {
  return (
    <section className="log" aria-labelledby="log-title">
      <h2 id="log-title">Decision log</h2>
      <ol>{decisions.map(d => (
        <li key={d.month}>
          <span className="eyebrow">Month {d.month}</span>
          <div>
            <h3>{d.title}</h3>
            <p>{d.outcome}</p>
            <p className="note">Direct cost <b>{money(d.cost, true)}</b></p>
            <Settlements risks={d.settled} />
          </div>
        </li>
      ))}</ol>
    </section>
  );
}
