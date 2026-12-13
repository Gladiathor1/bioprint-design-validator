import type { PathCommand } from './pathParser';

/** Basic-shape → path command conversions (SVG 2, §10 "Basic Shapes"). */

export function rectToCommands(x: number, y: number, w: number, h: number, rxIn?: number, ryIn?: number): PathCommand[] {
  if (!(w > 0) || !(h > 0)) return [];
  let rx = rxIn ?? ryIn ?? 0;
  let ry = ryIn ?? rxIn ?? 0;
  rx = Math.min(Math.max(0, rx), w / 2);
  ry = Math.min(Math.max(0, ry), h / 2);
  if (rx === 0 || ry === 0) {
    return [
      { type: 'M', x, y },
      { type: 'L', x: x + w, y },
      { type: 'L', x: x + w, y: y + h },
      { type: 'L', x, y: y + h },
      { type: 'Z' },
    ];
  }
  const arc = (ex: number, ey: number): PathCommand => ({ type: 'A', rx, ry, rotation: 0, largeArc: false, sweep: true, x: ex, y: ey });
  return [
    { type: 'M', x: x + rx, y },
    { type: 'L', x: x + w - rx, y },
    arc(x + w, y + ry),
    { type: 'L', x: x + w, y: y + h - ry },
    arc(x + w - rx, y + h),
    { type: 'L', x: x + rx, y: y + h },
    arc(x, y + h - ry),
    { type: 'L', x, y: y + ry },
    arc(x + rx, y),
    { type: 'Z' },
  ];
}

export function ellipseToCommands(cx: number, cy: number, rx: number, ry: number): PathCommand[] {
  if (!(rx > 0) || !(ry > 0)) return [];
  const arc = (x: number, y: number): PathCommand => ({ type: 'A', rx, ry, rotation: 0, largeArc: false, sweep: true, x, y });
  return [{ type: 'M', x: cx + rx, y: cy }, arc(cx, cy + ry), arc(cx - rx, cy), arc(cx, cy - ry), arc(cx + rx, cy), { type: 'Z' }];
}

export const circleToCommands = (cx: number, cy: number, r: number): PathCommand[] => ellipseToCommands(cx, cy, r, r);

export const lineToCommands = (x1: number, y1: number, x2: number, y2: number): PathCommand[] => [
  { type: 'M', x: x1, y: y1 },
  { type: 'L', x: x2, y: y2 },
];

export function parsePoints(raw: string | null): number[] {
  if (!raw) return [];
  const nums = raw.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? [];
  const out = nums.map(Number);
  if (out.length % 2) out.pop(); // odd count: last coordinate is ignored (per spec)
  return out;
}

export function polyToCommands(raw: string | null, closed: boolean): PathCommand[] {
  const nums = parsePoints(raw);
  if (nums.length < 2) return [];
  const cmds: PathCommand[] = [{ type: 'M', x: nums[0], y: nums[1] }];
  for (let i = 2; i < nums.length; i += 2) cmds.push({ type: 'L', x: nums[i], y: nums[i + 1] });
  if (closed) cmds.push({ type: 'Z' });
  return cmds;
}
