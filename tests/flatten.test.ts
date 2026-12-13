import { flattenPath, arcToCenter } from '../src/core/svg/flatten';
import { parsePath } from '../src/core/svg/pathParser';
import { distance } from '../src/core/geometry/vec';
import { signedArea } from '../src/core/geometry/polygon';

const flat = (d: string, tol = 0.001) => flattenPath(parsePath(d).commands, tol);

describe('flattenPath', () => {
  it('keeps polylines as-is and detects closed subpaths', () => {
    const [sp] = flat('M0 0 L10 0 L10 10 Z');
    expect(sp.closed).toBe(true);
    expect(sp.points).toHaveLength(3);
  });

  it('drops a duplicated closing point', () => {
    const [sp] = flat('M0 0 L10 0 L10 10 L0 0 Z');
    expect(sp.points).toHaveLength(3);
  });

  it('splits multiple subpaths', () => {
    const sps = flat('M0 0 L1 0 M5 5 L6 6 Z');
    expect(sps.map((s) => s.closed)).toEqual([false, true]);
  });

  it('flattens a semicircular arc within tolerance', () => {
    const [sp] = flat('M0 0 A5 5 0 0 1 10 0', 0.001);
    for (const p of sp.points) expect(Math.abs(distance(p, { x: 5, y: 0 }) - 5)).toBeLessThan(1e-9);
    expect(sp.points[sp.points.length - 1]).toEqual({ x: 10, y: 0 });
    // chord midpoints must stay within tolerance of the true circle
    for (let i = 1; i < sp.points.length; i++) {
      const m = { x: (sp.points[i - 1].x + sp.points[i].x) / 2, y: (sp.points[i - 1].y + sp.points[i].y) / 2 };
      expect(5 - distance(m, { x: 5, y: 0 })).toBeLessThanOrEqual(0.001 + 1e-9);
    }
  });

  it('approximates a full circle area', () => {
    const [sp] = flat('M10 0 A10 10 0 1 1 -10 0 A10 10 0 1 1 10 0 Z', 0.0005);
    expect(Math.abs(signedArea(sp.points))).toBeCloseTo(Math.PI * 100, 0);
  });

  it('scales up radii that are too small (SVG F.6.6)', () => {
    const c = arcToCenter(0, 0, 1, 1, 0, false, true, 10, 0)!;
    expect(c.rx).toBeCloseTo(5);
    expect(c.cx).toBeCloseTo(5);
  });

  it('treats zero radii as a straight line', () => {
    const [sp] = flat('M0 0 A0 5 0 0 1 10 0');
    expect(sp.points).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]);
  });

  it('flattens cubic Béziers through their end points', () => {
    const [sp] = flat('M0 0 C0 10 10 10 10 0', 0.01);
    expect(sp.points.length).toBeGreaterThan(5);
    expect(sp.points[sp.points.length - 1]).toEqual({ x: 10, y: 0 });
    const peak = Math.max(...sp.points.map((p) => p.y));
    expect(peak).toBeCloseTo(7.5, 1); // B(0.5).y = 0.75 · 10
  });
});
