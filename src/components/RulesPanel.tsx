import { RULES } from '../core/rules';
import type { RuleCategory } from '../core/rules/types';

interface Props {
  disabled: ReadonlySet<string>;
  onToggle(id: string): void;
}

const CATEGORIES: RuleCategory[] = ['File', 'Geometry', 'Build area', 'Printability', 'Biology'];

export function RulesPanel({ disabled, onToggle }: Props) {
  return (
    <details className="card rules" open>
      <summary>
        <h2>Rules</h2>
        <span className="muted small">
          {RULES.length - disabled.size}/{RULES.length} active
        </span>
      </summary>
      {CATEGORIES.map((cat) => (
        <div key={cat} className="rule-group">
          <h3>{cat}</h3>
          {RULES.filter((r) => r.category === cat).map((r) => (
            <label key={r.id} className="rule" title={r.description}>
              <input type="checkbox" checked={!disabled.has(r.id)} onChange={() => onToggle(r.id)} />
              <span>
                {r.title}
                <small>{r.description}</small>
              </span>
              <span className={`sev-dot ${r.severity}`} aria-label={r.severity} />
            </label>
          ))}
        </div>
      ))}
    </details>
  );
}
