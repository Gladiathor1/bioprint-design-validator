/**
 * @jest-environment jsdom
 */
import { loadSvg, SvgLoadError } from '../src/core/svg/loader';
import { svg } from './helpers';

describe('loadSvg', () => {
  it('converts viewBox units to millimetres', () => {
    const d = loadSvg(svg('<rect x="0" y="0" width="100" height="50"/>', 'width="20mm" height="10mm" viewBox="0 0 200 100"'));
    expect(d.width).toBeCloseTo(20);
    expect(d.height).toBeCloseTo(10);
    expect(d.shapes[0].bbox).toEqual({ minX: 0, minY: 0, maxX: 10, maxY: 5 });
    expect(d.unitsAssumed).toBe(false);
  });

  it('honours a viewBox offset and cm units', () => {
    const d = loadSvg(svg('<circle cx="0" cy="0" r="1"/>', 'width="4cm" height="4cm" viewBox="-2 -2 4 4"'));
    expect(d.width).toBeCloseTo(40);
    expect(d.shapes[0].bbox.minX).toBeCloseTo(10);
    expect(d.shapes[0].bbox.maxX).toBeCloseTo(30);
  });

  it('assumes mm and reports it when no units are given', () => {
    const d = loadSvg(svg('<rect width="5" height="5"/>', 'viewBox="0 0 40 40"'));
    expect(d.unitsAssumed).toBe(true);
    expect(d.issues.map((i) => i.code)).toContain('no-units');
  });

  it('applies nested group transforms and scales stroke widths', () => {
    const d = loadSvg(
      svg('<g transform="translate(10 10)"><g transform="scale(2)"><path d="M0 0 H5" fill="none" stroke="#000" stroke-width="0.25"/></g></g>'),
    );
    const s = d.shapes[0];
    expect(s.mode).toBe('strand');
    expect(s.strokeWidth).toBeCloseTo(0.5);
    expect(s.subpaths[0].points).toEqual([
      { x: 10, y: 10 },
      { x: 20, y: 10 },
    ]);
  });

  it('inherits fill/stroke from groups and lets style override attributes', () => {
    const d = loadSvg(
      svg('<g fill="none" stroke="red"><path id="a" d="M0 0 H1"/><path id="b" d="M0 0 H1 V1 Z" style="fill:#0f0" fill="none"/></g>'),
    );
    expect(d.shapes.map((s) => [s.id, s.mode])).toEqual([
      ['a', 'strand'],
      ['b', 'region'],
    ]);
  });

  it('defaults to a black fill like SVG (open stroked paths become regions)', () => {
    const d = loadSvg(svg('<path d="M0 0 L5 0 L5 5" stroke="#000"/>'));
    expect(d.shapes[0].mode).toBe('region');
  });

  it('reads layers from data-layer and Inkscape layer groups', () => {
    const d = loadSvg(
      svg(
        '<g data-layer="A"><rect width="1" height="1"/></g>' +
          '<g xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" inkscape:groupmode="layer" inkscape:label="B"><rect width="1" height="1"/></g>' +
          '<rect width="1" height="1"/>',
      ),
    );
    expect(d.shapes.map((s) => s.layer)).toEqual(['A', 'B', '1']);
    expect(d.layers).toEqual(['A', 'B', '1']);
  });

  it('reports unsupported elements and skips defs, metadata and foreign namespaces', () => {
    const d = loadSvg(
      svg(
        '<defs><rect width="9" height="9"/></defs><metadata/><text id="t">Hi</text><image href="x.png"/>' +
          '<foo:bar xmlns:foo="urn:foo"/><rect width="1" height="1"/>',
      ),
    );
    expect(d.shapes).toHaveLength(1);
    expect(d.issues.filter((i) => i.code === 'unsupported-element').map((i) => i.tag)).toEqual(['text', 'image']);
  });

  it('skips display:none elements', () => {
    const d = loadSvg(svg('<rect width="1" height="1" style="display:none"/><g display="none"><rect width="1" height="1"/></g>'));
    expect(d.shapes).toHaveLength(0);
  });

  it('reports path syntax errors and keeps the parsed part', () => {
    const d = loadSvg(svg('<path id="p" d="M0 0 L5 0 L5 ?" fill="none" stroke="#000"/>'));
    expect(d.issues[0].code).toBe('path-syntax');
    expect(d.shapes[0].subpaths[0].points).toHaveLength(2);
  });

  it('generates unique ids', () => {
    const d = loadSvg(svg('<rect id="x" width="1" height="1"/><rect id="x" width="1" height="1"/><circle r="1"/>'));
    expect(d.shapes.map((s) => s.id)).toEqual(['x', 'rect-1', 'circle-1']);
  });

  it('converts all basic shapes', () => {
    const d = loadSvg(
      svg(
        '<rect width="4" height="2" rx="1"/><circle cx="5" cy="5" r="1"/><ellipse cx="5" cy="5" rx="2" ry="1"/>' +
          '<line x1="0" y1="0" x2="1" y2="1" stroke="#000"/><polyline points="0,0 1,1 2,0" fill="none" stroke="#000"/>' +
          '<polygon points="0,0 1,1 2,0"/>',
      ),
    );
    expect(d.shapes.map((s) => s.mode)).toEqual(['region', 'region', 'region', 'strand', 'strand', 'region']);
    const b = d.shapes[0].bbox;
    expect([b.minX, b.minY, b.maxX, b.maxY].map((v) => +v.toFixed(9))).toEqual([0, 0, 4, 2]);
  });

  it('throws a readable error for malformed XML', () => {
    expect(() => loadSvg('<svg><rect></svg>')).toThrow(SvgLoadError);
    expect(() => loadSvg('<html></html>')).toThrow(/svg/);
  });
});
