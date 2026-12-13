import { parsePath, serializePath } from '../src/core/svg/pathParser';

describe('parsePath', () => {
  it('parses absolute commands', () => {
    const { commands, error } = parsePath('M10 20 L30 40 Z');
    expect(error).toBeUndefined();
    expect(commands).toEqual([{ type: 'M', x: 10, y: 20 }, { type: 'L', x: 30, y: 40 }, { type: 'Z' }]);
  });

  it('resolves relative commands against the current point', () => {
    const { commands } = parsePath('m10 10 l5 0 l0 5 h-5 v-5');
    expect(commands).toEqual([
      { type: 'M', x: 10, y: 10 },
      { type: 'L', x: 15, y: 10 },
      { type: 'L', x: 15, y: 15 },
      { type: 'L', x: 10, y: 15 },
      { type: 'L', x: 10, y: 10 },
    ]);
  });

  it('treats extra coordinate pairs after moveto as implicit lineto', () => {
    const { commands } = parsePath('M0 0 10 0 10 10');
    expect(commands.map((c) => c.type)).toEqual(['M', 'L', 'L']);
    const rel = parsePath('m1 1 2 2').commands;
    expect(rel[1]).toEqual({ type: 'L', x: 3, y: 3 });
  });

  it('handles compact number syntax (signs, chained decimals, exponents)', () => {
    const { commands, error } = parsePath('M0,0L10-5.5.5.5l1e1-1E-1');
    expect(error).toBeUndefined();
    expect(commands[1]).toEqual({ type: 'L', x: 10, y: -5.5 });
    expect(commands[2]).toEqual({ type: 'L', x: 0.5, y: 0.5 }); // implicit repeat of L
    expect(commands[3].type).toBe('L');
    expect(commands[3]).toMatchObject({ x: 10.5 });
    expect((commands[3] as { y: number }).y).toBeCloseTo(0.4);
  });

  it('parses compact arc flags', () => {
    const { commands, error } = parsePath('M0 0a5 5 0 1010 0');
    expect(error).toBeUndefined();
    expect(commands[1]).toEqual({ type: 'A', rx: 5, ry: 5, rotation: 0, largeArc: true, sweep: false, x: 10, y: 0 });
  });

  it('reflects control points for S and T', () => {
    const s = parsePath('M0 0 C0 10 10 10 10 0 S20 -10 20 0').commands;
    expect(s[2]).toEqual({ type: 'C', x1: 10, y1: -10, x2: 20, y2: -10, x: 20, y: 0 });
    const t = parsePath('M0 0 Q5 10 10 0 T20 0').commands;
    expect(t[2]).toEqual({ type: 'Q', x1: 15, y1: -10, x: 20, y: 0 });
    // S without a preceding C uses the current point as first control point
    const s2 = parsePath('M0 0 L5 5 S10 10 15 5').commands;
    expect(s2[2]).toMatchObject({ x1: 5, y1: 5 });
  });

  it('returns to the subpath start after Z', () => {
    const { commands } = parsePath('M5 5 l10 0 z l0 10');
    expect(commands[3]).toEqual({ type: 'L', x: 5, y: 15 });
  });

  it('reports the position of syntax errors and keeps the commands before it', () => {
    const { commands, error } = parsePath('M 28 26 L 31 26 L 31 x 28');
    expect(commands).toHaveLength(2);
    expect(error?.position).toBe(21);
    expect(error?.message).toMatch(/Expected a number/);
  });

  it('rejects paths that do not start with moveto', () => {
    expect(parsePath('L10 10').error?.message).toMatch(/moveto/);
  });

  it('rejects invalid arc flags', () => {
    expect(parsePath('M0 0 A5 5 0 2 0 10 0').error?.message).toMatch(/arc flag/);
  });

  it('round-trips through serializePath', () => {
    const d = 'M0 0L10 0C10 5 5 10 0 10Q-5 5 0 0A2 3 15 1 1 4 4Z';
    expect(parsePath(serializePath(parsePath(d).commands)).commands).toEqual(parsePath(d).commands);
  });
});
