/** Millimetres per unit for absolute CSS/SVG length units. */
const MM_PER_UNIT: Record<string, number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
  pt: 25.4 / 72,
  pc: 25.4 / 6,
  px: 25.4 / 96,
  q: 0.25,
};

export interface Length {
  value: number;
  /** Lower-case unit, '' when unitless. */
  unit: string;
}

export function parseLength(raw: string | null | undefined): Length | null {
  if (raw == null) return null;
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*([a-zA-Z%]*)\s*$/.exec(raw);
  if (!m) return null;
  return { value: parseFloat(m[1]), unit: m[2].toLowerCase() };
}

/** Converts a length with an absolute unit to mm. Returns null for unitless, % or unknown units. */
export function toMillimetres(len: Length | null): number | null {
  if (!len || !len.unit) return null;
  const f = MM_PER_UNIT[len.unit];
  return f === undefined ? null : len.value * f;
}
