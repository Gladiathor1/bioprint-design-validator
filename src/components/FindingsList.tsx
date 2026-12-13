import { useEffect, useRef, useState } from 'react';
import type { ValidationResult } from '../core/validate';
import type { Finding, Severity } from '../core/rules/types';
import { RULES_BY_ID } from '../core/rules';

interface Props {
  result: ValidationResult;
  selectedId: string | null;
  onSelect(id: string | null): void;
}

const FILTERS: (Severity | 'all')[] = ['all', 'error', 'warning', 'info'];

function MeasureBar({ f }: { f: Finding }) {
  const m = f.measurement!;
  const max = Math.max(m.value, m.limit) * 1.25 || 1;
  const ok = m.kind === 'min' ? m.value >= m.limit : m.value <= m.limit;
  return (
    <div className="measure">
      <div className="measure-track">
        <div className={`measure-fill ${ok ? 'ok' : f.severity}`} style={{ width: `${Math.min(100, (m.value / max) * 100)}%` }} />
        <div className="measure-limit" style={{ left: `${(m.limit / max) * 100}%` }} />
      </div>
      <div className="measure-text">
        measured <b>{m.value.toFixed(2)} {m.unit}</b> · required {m.kind === 'min' ? '≥' : '≤'} {m.limit.toFixed(2)} {m.unit}
      </div>
    </div>
  );
}

export function FindingsList({ result, selectedId, onSelect }: Props) {
  const [filter, setFilter] = useState<Severity | 'all'>('all');
  const listRef = useRef<HTMLOListElement>(null);
  const items = result.findings.filter((f) => filter === 'all' || f.severity === filter);

  useEffect(() => {
    if (!selectedId) return;
    listRef.current?.querySelector(`[data-id="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedId]);

  return (
    <div className="card findings">
      <div className="card-head">
        <h2>Findings</h2>
        <div className="filters">
          {FILTERS.map((s) => {
            const n = s === 'all' ? result.findings.length : result.score.counts[s];
            return (
              <button key={s} className={`chip ${s} ${filter === s ? 'on' : ''}`} onClick={() => setFilter(s)}>
                {s === 'all' ? 'All' : s === 'error' ? 'Errors' : s === 'warning' ? 'Warnings' : 'Notes'} {n}
              </button>
            );
          })}
        </div>
      </div>
      {items.length === 0 && (
        <div className="empty">
          <div className="empty-icon">✓</div>
          {result.findings.length === 0 ? 'No issues found: this design is ready to print.' : 'Nothing in this category.'}
        </div>
      )}
      <ol ref={listRef}>
        {items.map((f) => {
          const rule = RULES_BY_ID[f.ruleId];
          const open = f.id === selectedId;
          return (
            <li key={f.id} data-id={f.id} className={`finding ${f.severity} ${open ? 'open' : ''}`}>
              <button className="finding-head" onClick={() => onSelect(open ? null : f.id)} aria-expanded={open}>
                <span className={`sev ${f.severity}`}>{f.severity === 'error' ? 'Error' : f.severity === 'warning' ? 'Warning' : 'Note'}</span>
                <span className="finding-title">{rule?.title ?? f.ruleId}</span>
                {!f.location && <span className="muted small">global</span>}
              </button>
              <p className="finding-msg">{f.message}</p>
              <p className="finding-fix">
                <span>Fix</span> {f.suggestion}
              </p>
              {open && (
                <div className="finding-detail">
                  {f.measurement && <MeasureBar f={f} />}
                  <dl>
                    <dt>Rule</dt>
                    <dd>
                      <code>{f.ruleId}</code>: {rule?.description}
                    </dd>
                    {f.shapeIds.length > 0 && (
                      <>
                        <dt>Shapes</dt>
                        <dd>
                          {f.shapeIds.map((id) => (
                            <code key={id}>{id}</code>
                          ))}
                        </dd>
                      </>
                    )}
                    {f.location && (
                      <>
                        <dt>Location</dt>
                        <dd>
                          x {f.location.x.toFixed(2)} mm, y {f.location.y.toFixed(2)} mm
                        </dd>
                      </>
                    )}
                  </dl>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
