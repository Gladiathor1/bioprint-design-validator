import type { Design, Shape } from '../svg/loader';
import { type PrinterProfile, strandWidth } from '../profiles';
import { type Point, distance, midpoint } from '../geometry/vec';
import { type BBox, bboxIntersects, expandBBox, bboxOfPoints } from '../geometry/bbox';
import { segmentDistance, closestPointOnSegment } from '../geometry/segment';
import { isInside, polylineLength, signedArea } from '../geometry/polygon';

export interface IndexedSegment {
  a: Point;
  b: Point;
  sub: number;
  /** Segment index within its subpath. */
  index: number;
  /** Arc length from the subpath start to `a`. */
  s0: number;
  len: number;
  bbox: BBox;
}

export interface ShapeGeometry {
  shape: Shape;
  segments: IndexedSegment[];
  /** Number of segments per subpath (for adjacency tests). */
  segCounts: number[];
  subLengths: number[];
  /** Subpaths are treated as closed for fill purposes (regions close implicitly). */
  subClosed: boolean[];
  /** Nesting depth of each subpath inside the other subpaths of the same shape (odd = hole). */
  depth: number[];
  /** Half of the printed width: strand width / 2 for strands, 0 for region outlines. */
  halfWidth: number;
  /** Total centre-line length (strands) or perimeter (regions). */
  length: number;
  /** Net filled area for regions (holes subtracted), 0 for strands. */
  area: number;
  /** Bounds including the printed half width. */
  bbox: BBox;
}

export type ProximityKind = 'neck' | 'slit' | 'self-approach' | 'pair';

export interface ProximityHit {
  kind: ProximityKind;
  a: number;
  b: number;
  subA: number;
  subB: number;
  /** Centre-line / outline distance. */
  dist: number;
  /** Edge-to-edge gap after subtracting printed half widths (may be negative = overlap). */
  gap: number;
  p: Point;
  q: Point;
}

export interface ContainmentHit {
  /** Index of the shape that lies (partly) inside region `region`. */
  inner: number;
  region: number;
  point: Point;
}

export interface Proximity {
  hits: ProximityHit[];
  containments: ContainmentHit[];
}

export interface RuleContext {
  design: Design;
  profile: PrinterProfile;
  /** Printed strand width (nozzle × spread). */
  strandWidth: number;
  geoms: ShapeGeometry[];
  /** Lazily computed, shared by gap / wall / overlap rules. */
  proximity(): Proximity;
}

function buildGeometry(shape: Shape, sw: number): ShapeGeometry {
  const isRegion = shape.mode === 'region';
  const segments: IndexedSegment[] = [];
  const segCounts: number[] = [];
  const subLengths: number[] = [];
  const subClosed: boolean[] = [];
  shape.subpaths.forEach((sp, sub) => {
    const closed = sp.closed || (isRegion && sp.points.length > 2);
    const pts = sp.points;
    const count = pts.length < 2 ? 0 : closed ? pts.length : pts.length - 1;
    let s = 0;
    for (let i = 0; i < count; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const len = distance(a, b);
      segments.push({ a, b, sub, index: i, s0: s, len, bbox: bboxOfPoints([a, b]) });
      s += len;
    }
    segCounts.push(count);
    subLengths.push(s);
    subClosed.push(closed);
  });

  const rings = shape.subpaths.map((sp) => sp.points);
  const depth = rings.map((ring, i) =>
    ring.length ? rings.reduce((d, other, j) => (j !== i && other.length > 2 && isInside(ring[0], [other], 'evenodd') ? d + 1 : d), 0) : 0,
  );
  let area = 0;
  if (isRegion) {
    rings.forEach((ring, i) => {
      if (ring.length > 2) area += (depth[i] % 2 === 0 ? 1 : -1) * Math.abs(signedArea(ring));
    });
    area = Math.max(0, area);
  }
  const halfWidth = shape.mode === 'strand' ? sw / 2 : 0;
  const length = shape.subpaths.reduce((s, sp, i) => s + polylineLength(sp.points, subClosed[i]), 0);
  return { shape, segments, segCounts, subLengths, subClosed, depth, halfWidth, length, area, bbox: expandBBox(shape.bbox, halfWidth) };
}

/** Region rings used for point-in-shape tests. */
export const ringsOf = (g: ShapeGeometry): Point[][] => g.shape.subpaths.filter((sp) => sp.points.length > 2).map((sp) => sp.points);

function analyse(geoms: ShapeGeometry[], profile: PrinterProfile, sw: number): Proximity {
  // Only distances below this radius are interesting for any rule.
  const radius = Math.max(sw, profile.minGap) + sw + 1e-6;
  const best = new Map<string, ProximityHit>();
  const keep = (hit: ProximityHit) => {
    const key = `${hit.kind}:${hit.a}:${hit.subA}:${hit.b}:${hit.subB}`;
    const prev = best.get(key);
    if (!prev || hit.dist < prev.dist) best.set(key, hit);
  };

  // --- Within a shape: necks / slits (regions) and self-approach (strands) -----------------
  geoms.forEach((g, gi) => {
    if (g.shape.mode === 'none') return;
    const segs = g.segments;
    const isRegion = g.shape.mode === 'region';
    const rings = isRegion ? ringsOf(g) : [];
    for (let i = 0; i < segs.length; i++) {
      const s1 = segs[i];
      const box = expandBBox(s1.bbox, radius);
      for (let j = i + 1; j < segs.length; j++) {
        const s2 = segs[j];
        if (!bboxIntersects(box, s2.bbox)) continue;
        if (s1.sub === s2.sub) {
          const n = g.segCounts[s1.sub];
          const adjacent = s2.index === s1.index + 1 || (g.subClosed[s1.sub] && s1.index === 0 && s2.index === n - 1);
          if (adjacent) continue;
        }
        let d = segmentDistance(s1.a, s1.b, s2.a, s2.b);
        if (d.dist > radius || d.dist < 1e-6) continue; // touching/crossing is handled by intersection rules
        if (s1.sub === s2.sub) {
          // Ignore pairs that are close only because they are close along the path (corners, curves).
          // Parallel segments have many closest pairs, so test all four endpoint projections and keep
          // the closest one that is "across" the gap rather than "along" the path.
          const L = g.subLengths[s1.sub];
          const closed = g.subClosed[s1.sub];
          const sepOf = (t: number, u: number) => {
            const s = Math.abs(s1.s0 + t * s1.len - (s2.s0 + u * s2.len));
            return closed ? Math.min(s, L - s) : s;
          };
          const c1 = closestPointOnSegment(s1.a, s2.a, s2.b);
          const c2 = closestPointOnSegment(s1.b, s2.a, s2.b);
          const c3 = closestPointOnSegment(s2.a, s1.a, s1.b);
          const c4 = closestPointOnSegment(s2.b, s1.a, s1.b);
          // Midpoints cover parallel walls of short closed slits, where every endpoint sits at a corner.
          const m1 = midpoint(s1.a, s1.b);
          const m2 = midpoint(s2.a, s2.b);
          const c5 = closestPointOnSegment(m1, s2.a, s2.b);
          const c6 = closestPointOnSegment(m2, s1.a, s1.b);
          const candidates = [
            { dist: c1.dist, p: s1.a, q: c1.point, t: 0, u: c1.t },
            { dist: c2.dist, p: s1.b, q: c2.point, t: 1, u: c2.t },
            { dist: c3.dist, p: c3.point, q: s2.a, t: c3.t, u: 0 },
            { dist: c4.dist, p: c4.point, q: s2.b, t: c4.t, u: 1 },
            { dist: c5.dist, p: m1, q: c5.point, t: 0.5, u: c5.t },
            { dist: c6.dist, p: c6.point, q: m2, t: c6.t, u: 0.5 },
          ]
            .filter((c) => c.dist <= radius && c.dist >= 1e-6 && sepOf(c.t, c.u) >= 2.5 * c.dist)
            .sort((x, y) => x.dist - y.dist);
          if (!candidates.length) continue;
          d = candidates[0];
        }
        if (isRegion) {
          const inside = isInside(midpoint(d.p, d.q), rings, g.shape.fillRule);
          keep({ kind: inside ? 'neck' : 'slit', a: gi, b: gi, subA: s1.sub, subB: s2.sub, dist: d.dist, gap: d.dist, p: d.p, q: d.q });
        } else {
          keep({ kind: 'self-approach', a: gi, b: gi, subA: s1.sub, subB: s2.sub, dist: d.dist, gap: d.dist - sw, p: d.p, q: d.q });
        }
      }
    }
  });

  // --- Between shapes on the same layer ------------------------------------------------------
  const containments: ContainmentHit[] = [];
  for (let ai = 0; ai < geoms.length; ai++) {
    const A = geoms[ai];
    if (A.shape.mode === 'none') continue;
    for (let bi = ai + 1; bi < geoms.length; bi++) {
      const B = geoms[bi];
      if (B.shape.mode === 'none' || B.shape.layer !== A.shape.layer) continue;
      if (!bboxIntersects(expandBBox(A.bbox, radius), B.bbox)) continue;
      let hit: ProximityHit | null = null;
      for (const s1 of A.segments) {
        const box = expandBBox(s1.bbox, radius + A.halfWidth + B.halfWidth);
        for (const s2 of B.segments) {
          if (!bboxIntersects(box, s2.bbox)) continue;
          const d = segmentDistance(s1.a, s1.b, s2.a, s2.b);
          if (!hit || d.dist < hit.dist) {
            hit = { kind: 'pair', a: ai, b: bi, subA: s1.sub, subB: s2.sub, dist: d.dist, gap: d.dist - A.halfWidth - B.halfWidth, p: d.p, q: d.q };
          }
        }
      }
      if (hit && hit.gap < radius) keep(hit);
      // One shape fully inside a filled region never comes close to its outline but still overlaps.
      if (!hit || hit.dist > 0) {
        for (const [inner, region] of [
          [A, B],
          [B, A],
        ] as const) {
          if (region.shape.mode !== 'region') continue;
          const probe = inner.shape.subpaths.find((sp) => sp.points.length)?.points[0];
          if (probe && isInside(probe, ringsOf(region), region.shape.fillRule)) {
            containments.push({ inner: inner === A ? ai : bi, region: region === A ? ai : bi, point: probe });
          }
        }
      }
    }
  }
  return { hits: [...best.values()], containments };
}

export function createContext(design: Design, profile: PrinterProfile): RuleContext {
  const sw = strandWidth(profile);
  const geoms = design.shapes.map((s) => buildGeometry(s, sw));
  let cache: Proximity | null = null;
  return {
    design,
    profile,
    strandWidth: sw,
    geoms,
    proximity: () => (cache ??= analyse(geoms, profile, sw)),
  };
}
