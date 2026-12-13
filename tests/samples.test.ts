/**
 * @jest-environment jsdom
 */
import { sample, run, ruleIds, findingsOf } from './helpers';
import { toJsonReport, toMarkdownReport } from '../src/core/report';
import { PROFILES } from '../src/core/profiles';

describe('sample designs', () => {
  it('lattice scaffold is ready to print', () => {
    const r = run(sample('lattice-scaffold.svg'));
    expect(r.findings).toEqual([]);
    expect(r.score.score).toBe(100);
    expect(r.stats.layers).toBe(2);
    expect(r.stats.strands).toBe(2);
    expect(r.stats.strandLength).toBeCloseTo(299.5 + 291);
  });

  it('liver lobule prints with pore warnings', () => {
    const r = run(sample('liver-lobule.svg'));
    expect(ruleIds(r)).toEqual(['print.pore-size']);
    expect(findingsOf(r, 'print.pore-size')).toHaveLength(6);
    expect(r.score.verdict).toBe('warnings');
    expect(r.score.score).toBe(82);
  });

  it('vascular slab fails on wall thickness and channel width', () => {
    const r = run(sample('vascular-channels.svg'));
    expect(ruleIds(r)).toEqual(['print.min-gap', 'print.min-wall', 'print.pore-size']);
    expect(findingsOf(r, 'print.min-wall')[0].measurement!.value).toBeCloseTo(0.3);
    expect(findingsOf(r, 'print.min-gap')[0].measurement!.value).toBeCloseTo(0.2);
    expect(r.score.verdict).toBe('not-printable');
  });

  it('faulty file triggers the expected rules', () => {
    const r = run(sample('faulty-design.svg'));
    expect(ruleIds(r)).toEqual(
      [
        'build.edge-margin',
        'build.out-of-bounds',
        'file.no-deposition',
        'file.path-syntax',
        'file.unsupported-element',
        'file.units',
        'geometry.open-contour',
        'geometry.self-intersection',
        'print.min-gap',
        'print.overlap',
        'print.sharp-corner',
        'print.strand-width',
        'print.tiny-feature',
      ].sort(),
    );
    expect(r.score.score).toBe(0);
  });

  it('results depend on the printer profile', () => {
    const fine = run(sample('lattice-scaffold.svg'), PROFILES[1]);
    // 0.5 mm strands are much wider than what a 25G nozzle deposits
    expect(findingsOf(fine, 'print.strand-width').length).toBeGreaterThan(0);
  });

  it('exports JSON and Markdown reports', () => {
    const r = run(sample('vascular-channels.svg'));
    const json = JSON.parse(toJsonReport(r));
    expect(json.score).toBe(r.score.score);
    expect(json.findings).toHaveLength(r.findings.length);
    const md = toMarkdownReport(r);
    expect(md).toContain('# Printability report');
    expect(md).toContain('print.min-wall');
    expect(md).toContain('**Fix:**');
  });
});
