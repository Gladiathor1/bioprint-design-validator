import { useState } from 'react';
import type { ValidationResult } from '../core/validate';
import { VERDICT_LABEL } from '../core/scoring';

const fmtTime = (s: number) => (s < 90 ? `${s.toFixed(0)} s` : `${(s / 60).toFixed(1)} min`);

export function ScoreCard({ result }: { result: ValidationResult }) {
  const { score, stats } = result;
  const [showAll, setShowAll] = useState(false);
  const r = 46;
  const circ = 2 * Math.PI * r;
  const rows = showAll ? score.breakdown : score.breakdown.filter((b) => !b.passed || b.counts.info > 0);

  return (
    <div className={`card score ${score.verdict}`}>
      <div className="score-top">
        <svg viewBox="0 0 110 110" className="gauge" role="img" aria-label={`Score ${score.score} of 100`}>
          <circle cx="55" cy="55" r={r} className="gauge-bg" />
          <circle
            cx="55"
            cy="55"
            r={r}
            className="gauge-fg"
            style={{ opacity: score.score > 0 ? 1 : 0 }}
            strokeDasharray={`${(score.score / 100) * circ} ${circ}`}
            transform="rotate(-90 55 55)"
          />
          <text x="55" y="58" textAnchor="middle" className="gauge-num">
            {score.score}
          </text>
          <text x="55" y="76" textAnchor="middle" className="gauge-sub">
            / 100
          </text>
        </svg>
        <div>
          <div className="verdict">{VERDICT_LABEL[score.verdict]}</div>
          <div className="counts">
            <span className="pill error">{score.counts.error} errors</span>
            <span className="pill warning">{score.counts.warning} warnings</span>
            <span className="pill info">{score.counts.info} notes</span>
          </div>
          <div className="muted small">
            {result.rules.length} rules · {result.durationMs.toFixed(1)} ms
          </div>
        </div>
      </div>

      <dl className="stats">
        <div>
          <dt>Shapes</dt>
          <dd>
            {stats.strands} strands · {stats.regions} regions
          </dd>
        </div>
        <div>
          <dt>Layers</dt>
          <dd>
            {stats.layers} × {result.profile.layerRepeats} repeats
          </dd>
        </div>
        <div>
          <dt>Footprint</dt>
          <dd>
            {stats.boundsSize.width.toFixed(1)} × {stats.boundsSize.height.toFixed(1)} mm
          </dd>
        </div>
        <div>
          <dt>Print time</dt>
          <dd>{fmtTime(stats.estimate.totalSeconds)}</dd>
        </div>
        <div>
          <dt>Bioink</dt>
          <dd>{stats.estimate.volume.toFixed(1)} µL</dd>
        </div>
        <div>
          <dt>Shear stress</dt>
          <dd>{stats.estimate.shearStressKPa.toFixed(1)} kPa</dd>
        </div>
      </dl>

      <div className="breakdown">
        <div className="card-head">
          <h3>Score breakdown</h3>
          <button className="link" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'only deductions' : `all ${score.breakdown.length} rules`}
          </button>
        </div>
        {rows.length === 0 && <p className="muted small">No deductions: every rule passed.</p>}
        <table>
          <tbody>
            {rows.map((b) => (
              <tr key={b.ruleId} className={b.passed ? 'pass' : 'fail'}>
                <td className="mark">{b.passed ? '✓' : '✕'}</td>
                <td>
                  {b.title}
                  <code>{b.ruleId}</code>
                </td>
                <td className="num">
                  {b.counts.error + b.counts.warning + b.counts.info > 0 ? `${b.counts.error + b.counts.warning + b.counts.info}×` : ''}
                </td>
                <td className="num penalty">{b.penalty ? `−${b.penalty}` : '0'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">Errors −25 each (max −50 per rule), warnings −6 (max −18). Any error caps the score at 59.</p>
      </div>
    </div>
  );
}
