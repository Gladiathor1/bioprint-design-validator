import { type Point, distance } from './vec';
import { segmentIntersection } from './segment';

/** Shoelace area; positive when vertices run counter-clockwise in a y-up frame. */
export function signedArea(points: readonly Point[]): number {
  let s = 0;
  for (let i = 0, n = points.length; i < n; i++) {
    const p = points[i];
    const q = points[(i + 1) % n];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

export function polylineLength(points: readonly Point[], closed: boolean): number {
  let s = 0;
  for (let i = 1; i < points.length; i++) s += distance(points[i - 1], points[i]);
  if (closed && points.length > 1) s += distance(points[points.length - 1], points[0]);
  return s;
}

export function centroid(points: readonly Point[]): Point {
  const a = signedArea(points);
  if (Math.abs(a) < 1e-12) {
    const n = Math.max(1, points.length);
    return { x: points.reduce((s, p) => s + p.x, 0) / n, y: points.reduce((s, p) => s + p.y, 0) / n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0, n = points.length; i < n; i++) {
    const p = points[i];
    const q = points[(i + 1) % n];
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

/** Winding number of `rings` around p (sum over all rings, each implicitly closed). */
export function windingNumber(p: Point, rings: readonly (readonly Point[])[]): number {
  let wn = 0;
  for (const ring of rings) {
    for (let i = 0, n = ring.length; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      const isLeft = (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y);
      if (a.y <= p.y) {
        if (b.y > p.y && isLeft > 0) wn++;
      } else if (b.y <= p.y && isLeft < 0) wn--;
    }
  }
  return wn;
}

export type FillRule = 'nonzero' | 'evenodd';

/** Point-in-shape test that honours the SVG fill rule. */
export function isInside(p: Point, rings: readonly (readonly Point[])[], rule: FillRule): boolean {
  if (rule === 'nonzero') return windingNumber(p, rings) !== 0;
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i];
      const b = ring[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
  }
  return inside;
}

/**
 * Finds self-intersections of a polyline (treated as closed ring when `closed`).
 * Adjacent segments (sharing a vertex) are ignored. Returns at most `limit` points.
 */
export function findSelfIntersections(points: readonly Point[], closed: boolean, limit = 50): Point[] {
  const n = points.length;
  const segCount = closed ? n : n - 1;
  const hits: Point[] = [];
  if (segCount < 3) return hits;
  for (let i = 0; i < segCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    for (let j = i + 2; j < segCount; j++) {
      if (closed && i === 0 && j === segCount - 1) continue;
      const c = points[j];
      const d = points[(j + 1) % n];
      if (Math.max(c.x, d.x) < minX || Math.min(c.x, d.x) > maxX || Math.max(c.y, d.y) < minY || Math.min(c.y, d.y) > maxY)
        continue;
      const hit = segmentIntersection(a, b, c, d);
      if (hit) {
        hits.push(hit.point);
        if (hits.length >= limit) return hits;
      }
    }
  }
  return hits;
}
