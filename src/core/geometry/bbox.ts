import type { Point } from './vec';

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const emptyBBox = (): BBox => ({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

export const isEmptyBBox = (b: BBox): boolean => b.minX > b.maxX || b.minY > b.maxY;

export function includePoint(b: BBox, p: Point): BBox {
  b.minX = Math.min(b.minX, p.x);
  b.minY = Math.min(b.minY, p.y);
  b.maxX = Math.max(b.maxX, p.x);
  b.maxY = Math.max(b.maxY, p.y);
  return b;
}

export function bboxOfPoints(points: Iterable<Point>): BBox {
  const b = emptyBBox();
  for (const p of points) includePoint(b, p);
  return b;
}

export function unionBBox(a: BBox, b: BBox): BBox {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

export function expandBBox(b: BBox, m: number): BBox {
  return { minX: b.minX - m, minY: b.minY - m, maxX: b.maxX + m, maxY: b.maxY + m };
}

export function bboxIntersects(a: BBox, b: BBox): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}

export const bboxWidth = (b: BBox): number => (isEmptyBBox(b) ? 0 : b.maxX - b.minX);
export const bboxHeight = (b: BBox): number => (isEmptyBBox(b) ? 0 : b.maxY - b.minY);
export const bboxCenter = (b: BBox): Point => ({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 });
