import { scoreFindings, ERROR_SCORE_CAP } from '../src/core/scoring';
import type { Finding, Rule } from '../src/core/rules/types';

const rule = (id: string): Rule => ({ id, title: id, category: 'Geometry', severity: 'warning', description: '', check: () => [] });
const finding = (ruleId: string, severity: Finding['severity'], n = 1): Finding[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${ruleId}#${i}`, ruleId, severity, message: '', suggestion: '', shapeIds: [] }));

describe('scoreFindings', () => {
  const rules = [rule('a'), rule('b'), rule('c')];

  it('gives 100 when nothing is found', () => {
    const s = scoreFindings(rules, []);
    expect(s.score).toBe(100);
    expect(s.verdict).toBe('ready');
    expect(s.breakdown.every((b) => b.passed)).toBe(true);
  });

  it('deducts per warning and caps each rule', () => {
    expect(scoreFindings(rules, finding('a', 'warning', 1)).score).toBe(94);
    expect(scoreFindings(rules, finding('a', 'warning', 10)).score).toBe(82);
    const s = scoreFindings(rules, [...finding('a', 'warning', 10), ...finding('b', 'warning', 1)]);
    expect(s.score).toBe(76);
    expect(s.verdict).toBe('warnings');
  });

  it('caps the score when there is any error', () => {
    const s = scoreFindings(rules, finding('a', 'error'));
    expect(s.score).toBe(ERROR_SCORE_CAP);
    expect(s.verdict).toBe('not-printable');
    expect(s.breakdown[0]).toMatchObject({ passed: false, penalty: 25 });
  });

  it('never goes below zero and ignores info', () => {
    const s = scoreFindings(rules, [...finding('a', 'error', 5), ...finding('b', 'error', 5), ...finding('c', 'info', 9)]);
    expect(s.score).toBe(0);
    expect(s.counts).toEqual({ error: 10, warning: 0, info: 9 });
  });
});
