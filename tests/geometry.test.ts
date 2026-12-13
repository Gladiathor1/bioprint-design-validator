import { parseTransform, applyMatrix, multiply, rotation, scaleFactor, translate, IDENTITY } from '../src/core/geometry/matrix';
import { segmentDistance, segmentIntersection } from '../src/core/geometry/segment';
import { signedArea, isInside, findSelfIntersections, centroid, polylineLength } from '../src/core/geometry/polygon';
import { bboxOfPoints, bboxIntersects } from '../src/core/geometry/bbox';
import { angleBetweenDeg } from '../src/core/geometry/vec';

const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 9);
  expect(a.y).toBeCloseTo(b.y, 9);
};

describe('transforms', () => {
  it('composes left to right like SVG', () => {
    const m = parseTransform('translate(10 0) scale(2)');
    close(applyMatrix(m, { x: 1, y: 1 }), { x: 12, y: 2 });
  });

  it('rotates around a centre point', () => {
    const m = parseTransform('rotate(90 5 5)');
    close(applyMatrix(m, { x: 10, y: 5 }), { x: 5, y: 10 });
  });

  it('parses matrix(), skew and comma separated arguments', () => {
    close(applyMatrix(parseTransform('matrix(1,0,0,1,3,4)'), { x: 0, y: 0 }), { x: 3, y: 4 });
    close(applyMatrix(parseTransform('skewX(45)'), { x: 0, y: 1 }), { x: 1, y: 1 });
  });

  it('ignores malformed entries', () => {
    expect(parseTransform('rotate(oops) translate(1)')).toEqual(translate(1));
    expect(parseTransform('')).toEqual(IDENTITY);
  });

  it('computes a uniform scale factor', () => {
    expect(scaleFactor(multiply(rotation(30), [2, 0, 0, 2, 0, 0]))).toBeCloseTo(2);
  });
});

describe('segments', () => {
  it('finds proper intersections', () => {
    const hit = segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 });
    close(hit!.point, { x: 5, y: 5 });
  });

  it('detects collinear overlap and rejects parallel segments', () => {
    expect(segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: 15, y: 0 })).not.toBeNull();
    expect(segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 1 }, { x: 10, y: 1 })).toBeNull();
  });

  it('measures segment-to-segment distance with closest points', () => {
    const d = segmentDistance({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 4, y: 3 }, { x: 6, y: 8 });
    expect(d.dist).toBeCloseTo(3);
    close(d.p, { x: 4, y: 0 });
    close(d.q, { x: 4, y: 3 });
    expect(segmentDistance({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: -1 }, { x: 5, y: 1 }).dist).toBe(0);
  });
});

describe('polygons', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  const hole = [
    { x: 3, y: 3 },
    { x: 7, y: 3 },
    { x: 7, y: 7 },
    { x: 3, y: 7 },
  ];

  it('computes area, centroid and perimeter', () => {
    expect(signedArea(square)).toBe(100);
    expect(signedArea([...square].reverse())).toBe(-100);
    close(centroid(square), { x: 5, y: 5 });
    expect(polylineLength(square, true)).toBe(40);
    expect(polylineLength(square, false)).toBe(30);
  });

  it('honours even-odd and nonzero fill rules', () => {
    const p = { x: 5, y: 5 };
    expect(isInside(p, [square, hole], 'evenodd')).toBe(false);
    expect(isInside(p, [square, hole], 'nonzero')).toBe(true); // same winding: hole is filled
    expect(isInside(p, [square, [...hole].reverse()], 'nonzero')).toBe(false);
    expect(isInside({ x: 1, y: 1 }, [square, hole], 'evenodd')).toBe(true);
  });

  it('finds self-intersections but ignores adjacent segments', () => {
    const bowtie = [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 10, y: 0 },
      { x: 0, y: 10 },
    ];
    const hits = findSelfIntersections(bowtie, true);
    expect(hits).toHaveLength(1);
    close(hits[0], { x: 5, y: 5 });
    expect(findSelfIntersections(square, true)).toHaveLength(0);
  });
});

describe('misc', () => {
  it('bbox helpers', () => {
    const b = bboxOfPoints([
      { x: 1, y: 2 },
      { x: -1, y: 5 },
    ]);
    expect(b).toEqual({ minX: -1, minY: 2, maxX: 1, maxY: 5 });
    expect(bboxIntersects(b, { minX: 1, minY: 5, maxX: 2, maxY: 6 })).toBe(true);
    expect(bboxIntersects(b, { minX: 1.1, minY: 5, maxX: 2, maxY: 6 })).toBe(false);
  });

  it('angle between directions', () => {
    expect(angleBetweenDeg({ x: 1, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(90);
    expect(angleBetweenDeg({ x: 1, y: 0 }, { x: -1, y: 0 })).toBeCloseTo(180);
  });
});
