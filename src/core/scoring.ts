import type { Finding, Severity } from './rules/types';
import type { Rule } from './rules/types';

/** Points deducted per finding, and the maximum a single rule can deduct. */
export const PENALTY: Record<Severity, { each: number; cap: number }> = {
  error: { each: 25, cap: 50 },
  warning: { each: 6, cap: 18 },
  info: { each: 0, cap: 0 },
};

/** Any blocking error caps the score so it can never look "good". */
export const ERROR_SCORE_CAP = 59;

export type Verdict = 'ready' | 'warnings' | 'not-printable';

export interface RuleScore {
  ruleId: string;
  title: string;
  passed: boolean;
  counts: Record<Severity, number>;
  /** Points deducted by this rule (after caps). */
  penalty: number;
}

export interface Score {
  score: number;
  verdict: Verdict;
  breakdown: RuleScore[];
  counts: Record<Severity, number>;
}

export function scoreFindings(rules: readonly Rule[], findings: readonly Finding[]): Score {
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  const breakdown: RuleScore[] = rules.map((rule) => {
    const own = findings.filter((f) => f.ruleId === rule.id);
    const c: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
    for (const f of own) c[f.severity]++;
    let penalty = 0;
    for (const sev of ['error', 'warning', 'info'] as const) {
      penalty += Math.min(PENALTY[sev].cap, c[sev] * PENALTY[sev].each);
      counts[sev] += c[sev];
    }
    return { ruleId: rule.id, title: rule.title, passed: c.error === 0 && c.warning === 0, counts: c, penalty };
  });
  let score = Math.max(0, 100 - breakdown.reduce((s, b) => s + b.penalty, 0));
  if (counts.error > 0) score = Math.min(score, ERROR_SCORE_CAP);
  const verdict: Verdict = counts.error > 0 ? 'not-printable' : counts.warning > 0 ? 'warnings' : 'ready';
  return { score: Math.round(score), verdict, breakdown, counts };
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  ready: 'Ready to print',
  warnings: 'Printable with warnings',
  'not-printable': 'Not printable',
};
