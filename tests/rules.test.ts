/**
 * @jest-environment jsdom
 */
import { svg, run, ruleIds, findingsOf, DEFAULT_PROFILE } from './helpers';
import { validate } from '../src/core/validate';
import { loadSvg } from '../src/core/svg/loader';

const strand = (id: string, d: string, sw = 0.5) => `<path id="${id}" d="${d}" fill="none" stroke="#000" stroke-width="${sw}"/>`;

describe('rules', () => {
  it('passes a clean design', () => {
    const r = run(svg(strand('s', 'M15 20 H25')));
    expect(r.findings).toHaveLength(0);
    expect(r.score.score).toBe(100);
    expect(r.score.verdict).toBe('ready');
  });

  it('flags shapes outside the dish and close to its wall', () => {
    const r = run(svg(`<circle id="far" cx="36" cy="20" r="2"/><circle id="close" cx="20" cy="35.2" r="1"/>`));
    const out = findingsOf(r, 'build.out-of-bounds');
    expect(out.map((f) => f.shapeIds[0])).toEqual(['far']);
    expect(out[0].measurement!.value).toBeCloseTo(36 + 2 - 20 - 17.5);
    expect(findingsOf(r, 'build.edge-margin').map((f) => f.shapeIds[0])).toEqual(['close']);
  });

  it('supports rectangular build plates', () => {
    const r = run(svg(`<rect id="r" x="1" y="1" width="5" height="5"/>`), { buildArea: { kind: 'rect', width: 30, height: 30 } });
    expect(findingsOf(r, 'build.out-of-bounds')).toHaveLength(1);
  });

  it('checks strand width against the nozzle', () => {
    const r = run(svg(strand('thin', 'M15 15 H25', 0.2) + strand('wide', 'M15 20 H25', 1.2) + strand('ok', 'M15 25 H25', 0.45)));
    const f = findingsOf(r, 'print.strand-width');
    expect(f.map((x) => [x.shapeIds[0], x.severity])).toEqual([
      ['thin', 'error'],
      ['wide', 'warning'],
    ]);
  });

  it('detects strands that would fuse and suggests a centre spacing', () => {
    const r = run(svg(strand('a', 'M12 20 H28') + strand('b', 'M12 20.6 H28')));
    const [f] = findingsOf(r, 'print.min-gap');
    expect(f.shapeIds).toEqual(['a', 'b']);
    expect(f.measurement!.value).toBeCloseTo(0.6 - 0.41 * 1.2);
    expect(f.suggestion).toMatch(/0\.79 mm centre to centre/);
  });

  it('only compares shapes on the same layer', () => {
    const r = run(svg(`<g data-layer="1">${strand('a', 'M12 20 H28')}</g><g data-layer="2">${strand('b', 'M20 12 V28')}</g>`));
    expect(r.findings).toHaveLength(0);
    const same = run(svg(strand('a', 'M12 20 H28') + strand('b', 'M20 12 V28')));
    expect(ruleIds(same)).toEqual(['print.overlap']);
  });

  it('detects a meander whose passes are too close', () => {
    const r = run(svg(strand('m', 'M12 20 H28 V20.6 H12')));
    expect(findingsOf(r, 'print.min-gap')[0].message).toMatch(/Two passes/);
  });

  it('does not confuse ordinary corners with narrow features', () => {
    const r = run(svg(strand('m', 'M12 20 H28 V22 H12 V24 H28') + '<rect id="sq" x="14" y="10" width="5" height="5"/>'));
    expect(r.findings).toHaveLength(0);
  });

  it('measures thin walls and narrow channels in regions', () => {
    // 10 × 4 mm slab with two holes: 0.3 mm wall between them, the lower hole is 0.2 mm high
    const d = 'M15 18 H25 V22 H15 Z M16 19 H24 V20 H16 Z M16 20.3 H24 V20.5 H16 Z';
    const r = run(svg(`<path id="slab" fill-rule="evenodd" d="${d}"/>`));
    const wall = findingsOf(r, 'print.min-wall');
    expect(wall).toHaveLength(1);
    expect(wall[0].measurement!.value).toBeCloseTo(0.3);
    const gap = findingsOf(r, 'print.min-gap');
    expect(gap).toHaveLength(1);
    expect(gap[0].measurement!.value).toBeCloseTo(0.2);
  });

  it('flags small pores but not large ones', () => {
    const d =
      'M12 12 H28 V28 H12 Z M15 20 A0.1 0.1 0 1 0 14.8 20 A0.1 0.1 0 1 0 15 20 Z M25 20 A1 1 0 1 0 23 20 A1 1 0 1 0 25 20 Z';
    const r = run(svg(`<path id="p" fill-rule="evenodd" d="${d}"/>`));
    const f = findingsOf(r, 'print.pore-size');
    expect(f).toHaveLength(1);
    expect(f[0].measurement!.value).toBeCloseTo(0.2, 2);
  });

  it('flags self-intersecting regions and open contours', () => {
    const r = run(svg('<polygon id="bow" points="15,15 20,20 20,15 15,20"/><path id="open" d="M22 15 L27 15 L27 20"/>'));
    expect(findingsOf(r, 'geometry.self-intersection').map((f) => f.shapeIds[0])).toEqual(['bow']);
    expect(findingsOf(r, 'geometry.open-contour').map((f) => f.shapeIds[0])).toEqual(['open']);
  });

  it('flags sharp direction changes', () => {
    const r = run(svg(strand('zz', 'M12 20 L14 24 L16 20')));
    const [f] = findingsOf(r, 'print.sharp-corner');
    expect(f.measurement!.value).toBeCloseTo(126.87, 1);
    expect(run(svg(strand('zz', 'M12 20 L14 24 L16 20')), { maxTurnAngle: 130 }).findings).toHaveLength(0);
  });

  it('flags tiny islands, invisible and degenerate shapes', () => {
    const r = run(
      svg(
        '<circle id="dot" cx="20" cy="20" r="0.1"/><rect id="ghost" x="10" y="10" width="2" height="2" fill="none"/>' +
          '<path id="flat" d="M10 25 L15 25 Z"/>',
      ),
    );
    expect(ruleIds(r)).toEqual(['file.no-deposition', 'geometry.degenerate', 'print.tiny-feature']);
  });

  it('flags shapes inside a filled region on the same layer', () => {
    const r = run(svg('<rect id="big" x="12" y="12" width="16" height="16"/>' + strand('inner', 'M15 20 H25')));
    expect(findingsOf(r, 'print.overlap')[0].shapeIds).toEqual(['inner', 'big']);
  });

  it('flags a print time beyond the viability window', () => {
    const r = run(svg('<rect id="big" x="10" y="10" width="20" height="20"/>'), { printSpeed: 1, layerRepeats: 10 });
    const [f] = findingsOf(r, 'bio.print-time');
    expect(f.severity).toBe('error');
    expect(f.measurement!.value).toBeGreaterThan(40);
  });

  it('flags high nozzle shear stress', () => {
    const r = run(svg(strand('s', 'M15 20 H25', 0.3)), { nozzleDiameter: 0.25, viscosity: 30 });
    const [f] = findingsOf(r, 'bio.shear-stress');
    expect(f.measurement!.value).toBeGreaterThan(5);
  });

  it('reports an empty design', () => {
    expect(ruleIds(run(svg('')))).toEqual(['file.empty']);
  });

  it('can disable rules', () => {
    const r = validate(loadSvg(svg('<circle id="far" cx="38" cy="20" r="1"/>')), DEFAULT_PROFILE, {
      disabled: new Set(['build.out-of-bounds']),
    });
    expect(r.findings.some((f) => f.ruleId === 'build.out-of-bounds')).toBe(false);
    expect(r.rules.some((x) => x.id === 'build.out-of-bounds')).toBe(false);
  });
});
