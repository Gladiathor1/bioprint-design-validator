import { type Point, cross, dot, sub, distance, lerp } from './vec';

const EPS = 1e-9;

/** Twice the signed area of triangle abc (>0 = counter-clockwise in a y-up frame). */
export const orient = (a: Point, b: Point, c: Point): number => cross(sub(b, a), sub(c, a));

export interface Intersection {
  point: Point;
  t: number;
  u: number;
}

/**
 * Intersection of segments ab and cd (including touching endpoints).
 * For collinear overlapping segments the midpoint of the overlap is returned.
 */
export function segmentIntersection(a: Point, b: Point, c: Point, d: Point): Intersection | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const denom = cross(r, s);
  const ca = sub(c, a);
  const scaleRef = Math.max(1, Math.abs(r.x) + Math.abs(r.y), Math.abs(s.x) + Math.abs(s.y));
  if (Math.abs(denom) < EPS * scaleRef * scaleRef) {
    // Parallel. Collinear only if c lies on the line through ab.
    if (Math.abs(cross(ca, r)) > EPS * scaleRef * scaleRef) return null;
    const rr = dot(r, r);
    if (rr === 0) return distance(a, c) < EPS ? { point: a, t: 0, u: 0 } : null;
    const t0 = dot(ca, r) / rr;
    const t1 = t0 + dot(s, r) / rr;
    const lo = Math.max(0, Math.min(t0, t1));
    const hi = Math.min(1, Math.max(t0, t1));
    if (lo > hi + EPS) return null;
    const t = (lo + hi) / 2;
    const point = lerp(a, b, t);
    const ss = dot(s, s);
    return { point, t, u: ss === 0 ? 0 : dot(sub(point, c), s) / ss };
  }
  const t = cross(ca, s) / denom;
  const u = cross(ca, r) / denom;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  return { point: lerp(a, b, t), t, u };
}

export interface ClosestOnSegment {
  point: Point;
  t: number;
  dist: number;
}

export function closestPointOnSegment(p: Point, a: Point, b: Point): ClosestOnSegment {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  let t = len2 === 0 ? 0 : dot(sub(p, a), ab) / len2;
  t = Math.max(0, Math.min(1, t));
  const point = lerp(a, b, t);
  return { point, t, dist: distance(p, point) };
}

export interface SegmentDistance {
  dist: number;
  /** Closest point on ab. */
  p: Point;
  /** Closest point on cd. */
  q: Point;
  t: number;
  u: number;
}

/** Minimum distance between segments ab and cd, with the closest points and their parameters. */
export function segmentDistance(a: Point, b: Point, c: Point, d: Point): SegmentDistance {
  const hit = segmentIntersection(a, b, c, d);
  if (hit) return { dist: 0, p: hit.point, q: hit.point, t: hit.t, u: hit.u };
  const c1 = closestPointOnSegment(c, a, b);
  const c2 = closestPointOnSegment(d, a, b);
  const c3 = closestPointOnSegment(a, c, d);
  const c4 = closestPointOnSegment(b, c, d);
  let best: SegmentDistance = { dist: c1.dist, p: c1.point, q: c, t: c1.t, u: 0 };
  if (c2.dist < best.dist) best = { dist: c2.dist, p: c2.point, q: d, t: c2.t, u: 1 };
  if (c3.dist < best.dist) best = { dist: c3.dist, p: a, q: c3.point, t: 0, u: c3.t };
  if (c4.dist < best.dist) best = { dist: c4.dist, p: b, q: c4.point, t: 1, u: c4.t };
  return best;
}
