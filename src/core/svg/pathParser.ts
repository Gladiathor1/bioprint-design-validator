/**
 * SVG path data parser (SVG 1.1 / SVG 2 path grammar).
 *
 * Every command is normalised to absolute coordinates and to a small set of
 * primitives: M, L, C, Q, A, Z. H/V become L, S/T become C/Q with the
 * reflected control point resolved.
 *
 * Like browsers, parsing stops at the first error and the commands parsed so
 * far are kept; the error position is reported so the UI can point at it.
 */

export type PathCommand =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: 'Q'; x1: number; y1: number; x: number; y: number }
  | { type: 'A'; rx: number; ry: number; rotation: number; largeArc: boolean; sweep: boolean; x: number; y: number }
  | { type: 'Z' };

export interface PathParseError {
  message: string;
  /** Character offset in the `d` string. */
  position: number;
}

export interface PathParseResult {
  commands: PathCommand[];
  error?: PathParseError;
}

class SyntaxErr extends Error {
  constructor(
    message: string,
    readonly position: number,
  ) {
    super(message);
  }
}

const NUMBER_RE = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const COMMANDS = 'MmLlHhVvCcSsQqTtAaZz';

const isWs = (c: string | undefined): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';

export function parsePath(d: string): PathParseResult {
  const commands: PathCommand[] = [];
  const n = d.length;
  let i = 0;
  // Current point, subpath start, and last control points for S/T reflection.
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCubic: { x: number; y: number } | null = null;
  let lastQuad: { x: number; y: number } | null = null;

  const skipWs = () => {
    while (i < n && isWs(d[i])) i++;
  };
  const skipSep = () => {
    skipWs();
    if (d[i] === ',') {
      i++;
      skipWs();
    }
  };
  const num = (): number => {
    skipSep();
    NUMBER_RE.lastIndex = i;
    const m = NUMBER_RE.exec(d);
    if (!m) throw new SyntaxErr(i >= n ? 'Unexpected end of path data, expected a number' : `Expected a number at '${d.slice(i, i + 8)}'`, i);
    i = NUMBER_RE.lastIndex;
    return parseFloat(m[0]);
  };
  const flag = (): boolean => {
    skipSep();
    const c = d[i];
    if (c !== '0' && c !== '1') throw new SyntaxErr('Expected an arc flag (0 or 1)', i);
    i++;
    return c === '1';
  };
  const nextIsNumber = (): boolean => {
    let j = i;
    while (j < n && isWs(d[j])) j++;
    if (d[j] === ',') {
      j++;
      while (j < n && isWs(d[j])) j++;
    }
    const c = d[j];
    return c !== undefined && ((c >= '0' && c <= '9') || c === '.' || c === '-' || c === '+');
  };

  try {
    skipWs();
    while (i < n) {
      const c = d[i];
      if (!COMMANDS.includes(c)) {
        throw new SyntaxErr(commands.length === 0 ? 'Path data must start with a moveto (M/m) command' : `Unexpected character '${c}'`, i);
      }
      i++;
      const rel = c >= 'a';
      const up = c.toUpperCase();
      if (commands.length === 0 && up !== 'M') throw new SyntaxErr('Path data must start with a moveto (M/m) command', i - 1);

      if (up === 'Z') {
        commands.push({ type: 'Z' });
        cx = sx;
        cy = sy;
        lastCubic = lastQuad = null;
        skipWs();
        continue;
      }

      let first = true;
      do {
        const ox = rel ? cx : 0;
        const oy = rel ? cy : 0;
        const prevCubic: { x: number; y: number } | null = lastCubic;
        const prevQuad: { x: number; y: number } | null = lastQuad;
        lastCubic = lastQuad = null;
        switch (up) {
          case 'M': {
            const x = num() + ox;
            const y = num() + oy;
            if (first) {
              commands.push({ type: 'M', x, y });
              sx = x;
              sy = y;
            } else {
              commands.push({ type: 'L', x, y }); // implicit lineto after moveto
            }
            cx = x;
            cy = y;
            break;
          }
          case 'L': {
            const x = num() + ox;
            const y = num() + oy;
            commands.push({ type: 'L', x, y });
            cx = x;
            cy = y;
            break;
          }
          case 'H': {
            const x = num() + ox;
            commands.push({ type: 'L', x, y: cy });
            cx = x;
            break;
          }
          case 'V': {
            const y = num() + oy;
            commands.push({ type: 'L', x: cx, y });
            cy = y;
            break;
          }
          case 'C': {
            const x1 = num() + ox;
            const y1 = num() + oy;
            const x2 = num() + ox;
            const y2 = num() + oy;
            const x = num() + ox;
            const y = num() + oy;
            commands.push({ type: 'C', x1, y1, x2, y2, x, y });
            lastCubic = { x: x2, y: y2 };
            cx = x;
            cy = y;
            break;
          }
          case 'S': {
            const x1: number = prevCubic ? 2 * cx - prevCubic.x : cx;
            const y1: number = prevCubic ? 2 * cy - prevCubic.y : cy;
            const x2 = num() + ox;
            const y2 = num() + oy;
            const x = num() + ox;
            const y = num() + oy;
            commands.push({ type: 'C', x1, y1, x2, y2, x, y });
            lastCubic = { x: x2, y: y2 };
            cx = x;
            cy = y;
            break;
          }
          case 'Q': {
            const x1 = num() + ox;
            const y1 = num() + oy;
            const x = num() + ox;
            const y = num() + oy;
            commands.push({ type: 'Q', x1, y1, x, y });
            lastQuad = { x: x1, y: y1 };
            cx = x;
            cy = y;
            break;
          }
          case 'T': {
            const x1: number = prevQuad ? 2 * cx - prevQuad.x : cx;
            const y1: number = prevQuad ? 2 * cy - prevQuad.y : cy;
            const x = num() + ox;
            const y = num() + oy;
            commands.push({ type: 'Q', x1, y1, x, y });
            lastQuad = { x: x1, y: y1 };
            cx = x;
            cy = y;
            break;
          }
          case 'A': {
            const rx = num();
            const ry = num();
            const rotation = num();
            const largeArc = flag();
            const sweep = flag();
            const x = num() + ox;
            const y = num() + oy;
            commands.push({ type: 'A', rx, ry, rotation, largeArc, sweep, x, y });
            cx = x;
            cy = y;
            break;
          }
        }
        first = false;
      } while (nextIsNumber());
      skipWs();
    }
  } catch (e) {
    if (e instanceof SyntaxErr) return { commands, error: { message: e.message, position: e.position } };
    throw e;
  }
  return { commands };
}

/** Serialises normalised commands back to a compact path string (used for rendering & reports). */
export function serializePath(commands: readonly PathCommand[], precision = 4): string {
  const f = (v: number) => {
    const s = v.toFixed(precision);
    return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
  };
  return commands
    .map((c) => {
      switch (c.type) {
        case 'M':
        case 'L':
          return `${c.type}${f(c.x)} ${f(c.y)}`;
        case 'C':
          return `C${f(c.x1)} ${f(c.y1)} ${f(c.x2)} ${f(c.y2)} ${f(c.x)} ${f(c.y)}`;
        case 'Q':
          return `Q${f(c.x1)} ${f(c.y1)} ${f(c.x)} ${f(c.y)}`;
        case 'A':
          return `A${f(c.rx)} ${f(c.ry)} ${f(c.rotation)} ${c.largeArc ? 1 : 0} ${c.sweep ? 1 : 0} ${f(c.x)} ${f(c.y)}`;
        case 'Z':
          return 'Z';
      }
    })
    .join('');
}
