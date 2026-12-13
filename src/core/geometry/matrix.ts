import type { Point } from './vec';

/**
 * 2D affine transform in SVG order [a, b, c, d, e, f]:
 *   x' = a·x + c·y + e
 *   y' = b·x + d·y + f
 */
export type Matrix = readonly [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** Returns m1 × m2, i.e. the transform that applies m2 first, then m1. */
export function multiply(m1: Matrix, m2: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export const translate = (tx: number, ty = 0): Matrix => [1, 0, 0, 1, tx, ty];
export const scaling = (sx: number, sy = sx): Matrix => [sx, 0, 0, sy, 0, 0];

export function rotation(deg: number, cx = 0, cy = 0): Matrix {
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const rot: Matrix = [cos, sin, -sin, cos, 0, 0];
  if (cx === 0 && cy === 0) return rot;
  return multiply(multiply(translate(cx, cy), rot), translate(-cx, -cy));
}

export const skewX = (deg: number): Matrix => [1, 0, Math.tan((deg * Math.PI) / 180), 1, 0, 0];
export const skewY = (deg: number): Matrix => [1, Math.tan((deg * Math.PI) / 180), 0, 1, 0, 0];

export function applyMatrix(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

/** Uniform scale factor (sqrt of |det|), used to scale stroke widths and tolerances. */
export const scaleFactor = (m: Matrix): number => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

export const isIdentity = (m: Matrix): boolean => m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-12);

const TRANSFORM_RE = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;

/**
 * Parses an SVG `transform` attribute, e.g. "translate(10 5) rotate(45 0 0) scale(2)".
 * Unknown or malformed entries are ignored (same as browsers).
 */
export function parseTransform(value: string | null | undefined): Matrix {
  let m: Matrix = IDENTITY;
  if (!value) return m;
  for (const match of value.matchAll(TRANSFORM_RE)) {
    const args = match[2]
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (args.some((n) => !Number.isFinite(n))) continue;
    let t: Matrix | null = null;
    switch (match[1]) {
      case 'matrix':
        if (args.length === 6) t = args as unknown as Matrix;
        break;
      case 'translate':
        if (args.length >= 1) t = translate(args[0], args[1] ?? 0);
        break;
      case 'scale':
        if (args.length >= 1) t = scaling(args[0], args[1] ?? args[0]);
        break;
      case 'rotate':
        if (args.length === 1 || args.length === 3) t = rotation(args[0], args[1] ?? 0, args[2] ?? 0);
        break;
      case 'skewX':
        if (args.length === 1) t = skewX(args[0]);
        break;
      case 'skewY':
        if (args.length === 1) t = skewY(args[0]);
        break;
    }
    if (t) m = multiply(m, t);
  }
  return m;
}
