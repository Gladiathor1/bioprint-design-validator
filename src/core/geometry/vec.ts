export interface Point {
  x: number;
  y: number;
}

export const pt = (x: number, y: number): Point => ({ x, y });
export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Point, s: number): Point => ({ x: a.x * s, y: a.y * s });
export const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
export const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
export const length = (a: Point): number => Math.hypot(a.x, a.y);
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const midpoint = (a: Point, b: Point): Point => lerp(a, b, 0.5);
export const almostEqual = (a: Point, b: Point, eps = 1e-9): boolean => distance(a, b) <= eps;

/** Unsigned angle in degrees between two direction vectors (0 = same direction, 180 = reversal). */
export function angleBetweenDeg(u: Point, v: Point): number {
  const lu = length(u);
  const lv = length(v);
  if (lu === 0 || lv === 0) return 0;
  const c = Math.min(1, Math.max(-1, dot(u, v) / (lu * lv)));
  return (Math.acos(c) * 180) / Math.PI;
}
