import type { PathCommand } from './pathParser';
import { type Point, almostEqual } from '../geometry/vec';

export interface Subpath {
  points: Point[];
  closed: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Cubic Bézier → polyline. Uniform subdivision with a segment count derived from the
 * second-difference bound: error ≤ (3/4)·max|Δ²P| / n², so n = √(0.75·d / tol).
 */
export function flattenCubic(p0: Point, p1: Point, p2: Point, p3: Point, tol: number): Point[] {
  const d = Math.max(
    Math.hypot(p0.x - 2 * p1.x + p2.x, p0.y - 2 * p1.y + p2.y),
    Math.hypot(p1.x - 2 * p2.x + p3.x, p1.y - 2 * p2.y + p3.y),
  );
  const n = clamp(Math.ceil(Math.sqrt((0.75 * d) / tol)), 1, 512);
  const out: Point[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const mt = 1 - t;
    const a = mt * mt * mt;
    const b = 3 * mt * mt * t;
    const c = 3 * mt * t * t;
    const e = t * t * t;
    out.push({ x: a * p0.x + b * p1.x + c * p2.x + e * p3.x, y: a * p0.y + b * p1.y + c * p2.y + e * p3.y });
  }
  return out;
}

/** Quadratic Bézier → polyline (error ≤ |Δ²P| / (4n²)). */
export function flattenQuadratic(p0: Point, p1: Point, p2: Point, tol: number): Point[] {
  const d = Math.hypot(p0.x - 2 * p1.x + p2.x, p0.y - 2 * p1.y + p2.y);
  const n = clamp(Math.ceil(Math.sqrt(d / (4 * tol))), 1, 512);
  const out: Point[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const mt = 1 - t;
    out.push({
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    });
  }
  return out;
}

export interface ArcCenter {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  phi: number;
  theta1: number;
  dtheta: number;
}

const vecAngle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);

/**
 * Endpoint → center parameterisation of an elliptical arc (SVG spec, appendix F.6.5),
 * including out-of-range radii correction (F.6.6). Returns null for degenerate arcs.
 */
export function arcToCenter(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  rotationDeg: number,
  largeArc: boolean,
  sweep: boolean,
  x2: number,
  y2: number,
): ArcCenter | null {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) return null;
  if (x1 === x2 && y1 === y2) return null;
  const phi = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cos * dx2 + sin * dy2;
  const y1p = -sin * dx2 + cos * dy2;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }
  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const num = rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p;
  const den = rx2 * y1p * y1p + ry2 * x1p * x1p;
  const coef = (largeArc !== sweep ? 1 : -1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const theta1 = vecAngle(1, 0, ux, uy);
  let dtheta = vecAngle(ux, uy, vx, vy);
  if (!sweep && dtheta > 0) dtheta -= 2 * Math.PI;
  else if (sweep && dtheta < 0) dtheta += 2 * Math.PI;
  return { cx, cy, rx, ry, phi, theta1, dtheta };
}

/** Elliptical arc → polyline (excluding the start point). */
export function flattenArc(
  p0: Point,
  c: Extract<PathCommand, { type: 'A' }>,
  tol: number,
): Point[] {
  const arc = arcToCenter(p0.x, p0.y, c.rx, c.ry, c.rotation, c.largeArc, c.sweep, c.x, c.y);
  if (!arc) return p0.x === c.x && p0.y === c.y ? [] : [{ x: c.x, y: c.y }];
  const r = Math.max(arc.rx, arc.ry);
  // Chord-error bound, but never coarser than 11.25° so tiny circles (pores) keep their area.
  const maxStep = Math.min(Math.PI / 16, tol >= r ? Math.PI / 2 : 2 * Math.acos(1 - tol / r));
  const n = clamp(Math.ceil(Math.abs(arc.dtheta) / maxStep), 1, 1024);
  const cos = Math.cos(arc.phi);
  const sin = Math.sin(arc.phi);
  const out: Point[] = [];
  for (let i = 1; i < n; i++) {
    const t = arc.theta1 + (arc.dtheta * i) / n;
    const ex = arc.rx * Math.cos(t);
    const ey = arc.ry * Math.sin(t);
    out.push({ x: arc.cx + ex * cos - ey * sin, y: arc.cy + ex * sin + ey * cos });
  }
  out.push({ x: c.x, y: c.y }); // land exactly on the endpoint
  return out;
}

function cleanup(sp: Subpath): Subpath {
  const pts: Point[] = [];
  for (const p of sp.points) if (!pts.length || !almostEqual(pts[pts.length - 1], p)) pts.push(p);
  if (sp.closed && pts.length > 1 && almostEqual(pts[0], pts[pts.length - 1])) pts.pop();
  return { points: pts, closed: sp.closed };
}

/**
 * Converts normalised path commands to polylines. `tolerance` is the maximum
 * chord deviation in the path's own coordinate system.
 */
export function flattenPath(commands: readonly PathCommand[], tolerance = 0.01): Subpath[] {
  const out: Subpath[] = [];
  let cur: Point[] | null = null;
  let p: Point = { x: 0, y: 0 };
  let start: Point = p;

  const finish = (closed: boolean) => {
    if (cur && cur.length) out.push(cleanup({ points: cur, closed }));
    cur = null;
  };

  for (const c of commands) {
    if (c.type === 'M') {
      finish(false);
      p = { x: c.x, y: c.y };
      start = p;
      cur = [p];
      continue;
    }
    if (c.type === 'Z') {
      if (cur) finish(true);
      p = start;
      continue;
    }
    if (!cur) cur = [p]; // drawing after Z without a new M starts at the subpath start
    const pts: Point[] = cur;
    switch (c.type) {
      case 'L':
        pts.push({ x: c.x, y: c.y });
        break;
      case 'C':
        pts.push(...flattenCubic(p, { x: c.x1, y: c.y1 }, { x: c.x2, y: c.y2 }, { x: c.x, y: c.y }, tolerance));
        break;
      case 'Q':
        pts.push(...flattenQuadratic(p, { x: c.x1, y: c.y1 }, { x: c.x, y: c.y }, tolerance));
        break;
      case 'A':
        pts.push(...flattenArc(p, c, tolerance));
        break;
    }
    p = { x: c.x, y: c.y };
  }
  finish(false);
  return out;
}
