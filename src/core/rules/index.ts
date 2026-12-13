import type { Rule, FindingInput } from './types';
import type { RuleContext, ShapeGeometry } from './context';
import { distance, sub, angleBetweenDeg, type Point } from '../geometry/vec';
import { centroid, findSelfIntersections, signedArea } from '../geometry/polygon';
import { segmentIntersection } from '../geometry/segment';
import { bboxOfPoints, bboxWidth, bboxHeight } from '../geometry/bbox';
import { estimatePrint } from '../estimate';

const mm = (v: number) => `${v.toFixed(2)} mm`;
const printable = (g: ShapeGeometry) => g.shape.mode !== 'none';
const label = (g: ShapeGeometry) => `"${g.shape.id}"`;

/* ------------------------------------------------------------------ File ------------------------------------------------------------------ */

const unsupportedElement: Rule = {
  id: 'file.unsupported-element',
  title: 'Unsupported elements',
  category: 'File',
  severity: 'error',
  description: 'Text, images, clones and other non-geometric elements cannot be converted into toolpaths.',
  check: ({ design }) =>
    design.issues
      .filter((i) => i.code === 'unsupported-element')
      .map((i) => ({
        message: `${i.message} ${i.detail ?? ''}`.trim(),
        suggestion:
          i.tag === 'text' || i.tag === 'tspan'
            ? 'Convert the text to paths (Inkscape: Path ▸ Object to Path) or remove it.'
            : i.tag === 'image'
              ? 'Trace the image into vector paths (Inkscape: Path ▸ Trace Bitmap) or remove it.'
              : i.tag === 'use'
                ? 'Unlink the clone (Inkscape: Edit ▸ Clone ▸ Unlink Clone).'
                : 'Remove the element or convert it to a path.',
        shapeIds: i.elementId ? [i.elementId] : [],
      })),
};

const pathSyntax: Rule = {
  id: 'file.path-syntax',
  title: 'Path data syntax',
  category: 'File',
  severity: 'error',
  description: 'Path data must follow the SVG path grammar; parsing stops at the first error, so the rest of the path is lost.',
  check: ({ design }) =>
    design.issues
      .filter((i) => i.code === 'path-syntax')
      .map((i) => ({
        message: i.message + (i.detail ? ` Near: "…${i.detail}…"` : ''),
        suggestion: 'Fix the path data (re-export from the CAD tool), everything after the error is ignored.',
        shapeIds: i.elementId ? [i.elementId] : [],
      })),
};

const units: Rule = {
  id: 'file.units',
  title: 'Physical units',
  category: 'File',
  severity: 'info',
  description: 'The canvas should declare physical units (e.g. width="40mm" with a viewBox) so dimensions are unambiguous.',
  check: ({ design }) =>
    design.unitsAssumed
      ? [
          {
            message: `No physical units declared; assumed 1 user unit = 1 mm (canvas ${mm(design.width)} × ${mm(design.height)}).`,
            suggestion: 'Set width/height in mm on the <svg> root, e.g. width="40mm" height="40mm" viewBox="0 0 40 40".',
            shapeIds: [],
          },
        ]
      : [],
};

const empty: Rule = {
  id: 'file.empty',
  title: 'Printable content',
  category: 'File',
  severity: 'error',
  description: 'The design must contain at least one strand (stroked path) or region (filled shape).',
  check: ({ geoms }) =>
    geoms.some((g) => printable(g) && g.segments.length > 0)
      ? []
      : [{ message: 'The design contains no printable geometry.', suggestion: 'Add stroked paths (strands) or filled shapes (regions).', shapeIds: [] }],
};

const noDeposition: Rule = {
  id: 'file.no-deposition',
  title: 'Invisible shapes',
  category: 'File',
  severity: 'warning',
  description: 'Shapes with neither fill nor stroke are invisible and are skipped by the slicer.',
  check: ({ geoms }) =>
    geoms
      .filter((g) => g.shape.mode === 'none' && g.segments.length > 0)
      .map((g) => ({
        message: `${label(g)} has neither fill nor stroke and will not be printed.`,
        suggestion: 'Give it a stroke (to print as a strand) or a fill (to print as a filled region), or delete it.',
        shapeIds: [g.shape.id],
        location: g.shape.subpaths[0]?.points[0],
      })),
};

/* ---------------------------------------------------------------- Geometry ---------------------------------------------------------------- */

const degenerate: Rule = {
  id: 'geometry.degenerate',
  title: 'Degenerate shapes',
  category: 'Geometry',
  severity: 'warning',
  description: 'Zero-length strands and zero-area regions produce no material.',
  check: ({ geoms }) =>
    geoms
      .filter(printable)
      .filter((g) =>
        g.shape.mode === 'strand' ? g.length < 1e-6 : bboxWidth(g.shape.bbox) < 1e-6 || bboxHeight(g.shape.bbox) < 1e-6,
      )
      .map((g) => ({
        message: `${label(g)} is degenerate (${g.shape.mode === 'strand' ? 'zero length' : 'zero area'}).`,
        suggestion: 'Delete it or give it real dimensions.',
        shapeIds: [g.shape.id],
        location: g.shape.subpaths[0]?.points[0],
      })),
};

const openContour: Rule = {
  id: 'geometry.open-contour',
  title: 'Closed contours',
  category: 'Geometry',
  severity: 'warning',
  description: 'Filled regions need closed outlines; open outlines are closed implicitly with a straight line.',
  check: ({ geoms }) => {
    const out: FindingInput[] = [];
    for (const g of geoms) {
      if (g.shape.mode !== 'region') continue;
      g.shape.subpaths.forEach((sp) => {
        if (sp.closed || sp.points.length < 3) return;
        const first = sp.points[0];
        const last = sp.points[sp.points.length - 1];
        out.push({
          message: `Filled shape ${label(g)} has an open contour (endpoints ${mm(distance(first, last))} apart); the slicer will close it with a straight line.`,
          suggestion: g.shape.hasStroke
            ? 'If this is meant to be a single strand, set fill="none"; otherwise close the path with Z.'
            : 'Close the path with Z or join the end nodes.',
          shapeIds: [g.shape.id],
          location: last,
          span: [last, first],
        });
      });
    }
    return out;
  },
};

const selfIntersection: Rule = {
  id: 'geometry.self-intersection',
  title: 'Self-intersecting outlines',
  category: 'Geometry',
  severity: 'error',
  description: 'Region outlines that cross themselves or each other make the infill area ambiguous.',
  check: ({ geoms }) => {
    const out: FindingInput[] = [];
    for (const g of geoms) {
      if (g.shape.mode !== 'region') continue;
      const rings = g.shape.subpaths.filter((sp) => sp.points.length > 2).map((sp) => sp.points);
      const hits: Point[] = [];
      for (const ring of rings) hits.push(...findSelfIntersections(ring, true));
      for (let i = 0; i < rings.length; i++)
        for (let j = i + 1; j < rings.length; j++) {
          const A = rings[i];
          const B = rings[j];
          for (let a = 0; a < A.length; a++)
            for (let b = 0; b < B.length; b++) {
              const hit = segmentIntersection(A[a], A[(a + 1) % A.length], B[b], B[(b + 1) % B.length]);
              if (hit) hits.push(hit.point);
            }
        }
      if (hits.length) {
        out.push({
          message: `Outline of ${label(g)} intersects itself at ${hits.length} point${hits.length > 1 ? 's' : ''}.`,
          suggestion: 'Untangle the outline (Inkscape: Path ▸ Union on the shape splits crossings into clean contours).',
          shapeIds: [g.shape.id],
          location: hits[0],
        });
      }
    }
    return out;
  },
};

/* ---------------------------------------------------------------- Build area -------------------------------------------------------------- */

/** Signed distance of the printed shape beyond the build area wall (> 0 = outside). */
function worstExcess(ctx: RuleContext, g: ShapeGeometry): { excess: number; point: Point } | null {
  const { buildArea } = ctx.profile;
  const c = { x: ctx.design.width / 2, y: ctx.design.height / 2 };
  let worst: { excess: number; point: Point } | null = null;
  for (const sp of g.shape.subpaths)
    for (const p of sp.points) {
      const e =
        buildArea.kind === 'circle'
          ? distance(p, c) + g.halfWidth - buildArea.diameter / 2
          : Math.max(Math.abs(p.x - c.x) - buildArea.width / 2, Math.abs(p.y - c.y) - buildArea.height / 2) + g.halfWidth;
      if (!worst || e > worst.excess) worst = { excess: e, point: p };
    }
  return worst;
}

const areaName = (ctx: RuleContext) =>
  ctx.profile.buildArea.kind === 'circle' ? `Ø ${ctx.profile.buildArea.diameter} mm dish/well` : `${ctx.profile.buildArea.width} × ${ctx.profile.buildArea.height} mm plate`;

const outOfBounds: Rule = {
  id: 'build.out-of-bounds',
  title: 'Fits the build area',
  category: 'Build area',
  severity: 'error',
  description: 'Every strand and region must lie inside the substrate (dish, well or plate), centred on the canvas.',
  check: (ctx) =>
    ctx.geoms.filter(printable).flatMap((g) => {
      const w = worstExcess(ctx, g);
      if (!w || w.excess <= 0) return [];
      return [
        {
          message: `${label(g)} extends ${mm(w.excess)} beyond the ${areaName(ctx)}.`,
          suggestion: `Move or scale the shape inwards by at least ${mm(w.excess + ctx.profile.edgeMargin)} (includes the ${mm(ctx.profile.edgeMargin)} wall margin).`,
          shapeIds: [g.shape.id],
          location: w.point,
          measurement: { value: w.excess, limit: 0, unit: 'mm', kind: 'max' as const },
        },
      ];
    }),
};

const edgeMargin: Rule = {
  id: 'build.edge-margin',
  title: 'Wall clearance',
  category: 'Build area',
  severity: 'warning',
  description: 'Keep a margin to the dish/well wall: the meniscus and nozzle clearance distort strands printed close to it.',
  check: (ctx) =>
    ctx.geoms.filter(printable).flatMap((g) => {
      const w = worstExcess(ctx, g);
      if (!w || w.excess > 0 || -w.excess >= ctx.profile.edgeMargin) return [];
      return [
        {
          message: `${label(g)} is only ${mm(-w.excess)} from the wall of the ${areaName(ctx)}.`,
          suggestion: `Keep at least ${mm(ctx.profile.edgeMargin)} clearance; move it inwards by ${mm(ctx.profile.edgeMargin + w.excess)}.`,
          shapeIds: [g.shape.id],
          location: w.point,
          measurement: { value: -w.excess, limit: ctx.profile.edgeMargin, unit: 'mm', kind: 'min' as const },
        },
      ];
    }),
};

/* -------------------------------------------------------------- Printability -------------------------------------------------------------- */

const strandWidthRule: Rule = {
  id: 'print.strand-width',
  title: 'Strand width vs. nozzle',
  category: 'Printability',
  severity: 'warning',
  description: 'A strand’s stroke width should match what the nozzle actually deposits (nozzle diameter × spread factor).',
  check: (ctx) => {
    const { strandWidth: w, profile } = ctx;
    const out: FindingInput[] = [];
    for (const g of ctx.geoms) {
      if (g.shape.mode !== 'strand') continue;
      const sw = g.shape.strokeWidth;
      const loc = g.shape.subpaths[0]?.points[0];
      const base = { shapeIds: [g.shape.id], location: loc };
      if (sw < profile.nozzleDiameter * 0.75) {
        out.push({
          ...base,
          severity: 'error',
          message: `Strand ${label(g)} is designed ${mm(sw)} wide, thinner than a ${mm(profile.nozzleDiameter)} nozzle can extrude.`,
          suggestion: `Set the stroke width to ≈ ${mm(w)}, or switch to a finer nozzle (≤ ${mm(sw / profile.strandSpread)}).`,
          measurement: { value: sw, limit: profile.nozzleDiameter * 0.75, unit: 'mm', kind: 'min' },
        });
      } else if (sw > w * 1.6) {
        out.push({
          ...base,
          message: `Strand ${label(g)} is designed ${mm(sw)} wide but will be printed as a single ${mm(w)} strand.`,
          suggestion: 'Model wide features as filled regions (fill instead of stroke) so they get infill, or use a coarser nozzle.',
          measurement: { value: sw, limit: w * 1.6, unit: 'mm', kind: 'max' },
        });
      } else if (Math.abs(sw - w) / w > 0.25) {
        out.push({
          ...base,
          severity: 'info',
          message: `Strand ${label(g)} will print at ${mm(w)} instead of the designed ${mm(sw)}.`,
          suggestion: `Set the stroke width to ${mm(w)} so the preview matches the printed result.`,
        });
      }
    }
    return out;
  },
};

const minWall: Rule = {
  id: 'print.min-wall',
  title: 'Minimum wall thickness',
  category: 'Printability',
  severity: 'error',
  description: 'Walls of filled regions must be at least one printed strand wide, or they cannot be filled.',
  check: (ctx) =>
    ctx
      .proximity()
      .hits.filter((h) => h.kind === 'neck' && h.dist < ctx.strandWidth)
      .map((h) => {
        const g = ctx.geoms[h.a];
        return {
          message: `A wall of ${label(g)} is ${mm(h.dist)} thick, thinner than one printed strand (${mm(ctx.strandWidth)}).`,
          suggestion: `Thicken the wall to ≥ ${mm(ctx.strandWidth)}, or use a nozzle ≤ ${mm(h.dist / ctx.profile.strandSpread)}.`,
          shapeIds: [g.shape.id],
          location: { x: (h.p.x + h.q.x) / 2, y: (h.p.y + h.q.y) / 2 },
          span: [h.p, h.q] as [Point, Point],
          measurement: { value: h.dist, limit: ctx.strandWidth, unit: 'mm', kind: 'min' as const },
        };
      }),
};

const minGap: Rule = {
  id: 'print.min-gap',
  title: 'Minimum gap / channel width',
  category: 'Printability',
  severity: 'error',
  description: 'Strands closer than the minimum gap fuse as the bioink spreads, closing pores and channels.',
  check: (ctx) => {
    const { minGap: limit } = ctx.profile;
    return ctx
      .proximity()
      .hits.filter((h) => (h.kind === 'slit' ? h.dist < limit : h.kind !== 'neck' && h.gap > 0 && h.gap < limit))
      .map((h) => {
        const A = ctx.geoms[h.a];
        const B = ctx.geoms[h.b];
        const gap = h.kind === 'slit' ? h.dist : h.gap;
        const centre = (A.halfWidth + B.halfWidth + limit);
        const message =
          h.kind === 'slit'
            ? `A channel/gap in ${label(A)} is only ${mm(gap)} wide and will close as the bioink spreads.`
            : h.kind === 'self-approach'
              ? `Two passes of strand ${label(A)} are ${mm(gap)} apart edge to edge and will fuse.`
              : `${label(A)} and ${label(B)} are ${mm(gap)} apart edge to edge and will fuse.`;
        const suggestion =
          h.kind === 'slit'
            ? `Widen the gap to ≥ ${mm(limit)}.`
            : `Increase the spacing to ≥ ${mm(centre)} centre to centre (gap ≥ ${mm(limit)}), or put them on different layers if they should touch.`;
        return {
          message,
          suggestion,
          shapeIds: [...new Set([A.shape.id, B.shape.id])],
          location: { x: (h.p.x + h.q.x) / 2, y: (h.p.y + h.q.y) / 2 },
          span: [h.p, h.q] as [Point, Point],
          measurement: { value: gap, limit, unit: 'mm', kind: 'min' as const },
        };
      });
  },
};

const overlap: Rule = {
  id: 'print.overlap',
  title: 'Overlapping material',
  category: 'Printability',
  severity: 'warning',
  description: 'Shapes on the same layer that cross, overlap or sit inside a filled region receive material twice.',
  check: (ctx) => {
    const prox = ctx.proximity();
    const out: FindingInput[] = [];
    for (const h of prox.hits) {
      if (h.kind !== 'pair' && h.kind !== 'self-approach') continue;
      if (h.gap > 0) continue;
      const A = ctx.geoms[h.a];
      const B = ctx.geoms[h.b];
      out.push({
        message:
          h.kind === 'self-approach'
            ? `Strand ${label(A)} overlaps itself by ${mm(-h.gap)}.`
            : h.dist === 0
              ? `${label(A)} and ${label(B)} cross or touch on layer ${A.shape.layer}.`
              : `${label(A)} and ${label(B)} overlap by ${mm(-h.gap)} on layer ${A.shape.layer}.`,
        suggestion:
          h.kind === 'self-approach'
            ? `Increase the pass spacing to ≥ ${mm(ctx.strandWidth + ctx.profile.minGap)} centre to centre.`
            : 'If they are meant to cross (e.g. a 0°/90° lattice), assign them to different layers with data-layer; otherwise separate them.',
        shapeIds: [...new Set([A.shape.id, B.shape.id])],
        location: { x: (h.p.x + h.q.x) / 2, y: (h.p.y + h.q.y) / 2 },
      });
    }
    for (const c of prox.containments) {
      const inner = ctx.geoms[c.inner];
      const region = ctx.geoms[c.region];
      out.push({
        message: `${label(inner)} lies inside filled region ${label(region)} on the same layer.`,
        suggestion: 'Cut it out of the region (Path ▸ Difference) or move it to another layer.',
        shapeIds: [inner.shape.id, region.shape.id],
        location: c.point,
      });
    }
    for (const g of ctx.geoms) {
      if (g.shape.mode !== 'strand') continue;
      for (const sp of g.shape.subpaths) {
        const hits = findSelfIntersections(sp.points, sp.closed);
        if (hits.length)
          out.push({
            message: `Strand ${label(g)} crosses itself ${hits.length} time${hits.length > 1 ? 's' : ''}; crossings get double material.`,
            suggestion: 'Split the strand at the crossing and put one part on the next layer.',
            shapeIds: [g.shape.id],
            location: hits[0],
          });
      }
    }
    return out;
  },
};

const poreSize: Rule = {
  id: 'print.pore-size',
  title: 'Minimum pore size',
  category: 'Printability',
  severity: 'warning',
  description: 'Holes in regions (pores, lumens) smaller than the minimum pore size close up during printing.',
  check: (ctx) => {
    const out: FindingInput[] = [];
    for (const g of ctx.geoms) {
      if (g.shape.mode !== 'region') continue;
      g.shape.subpaths.forEach((sp, i) => {
        if (g.depth[i] % 2 === 0 || sp.points.length < 3) return;
        const d = 2 * Math.sqrt(Math.abs(signedArea(sp.points)) / Math.PI);
        if (d >= ctx.profile.minPoreSize) return;
        out.push({
          message: `A pore in ${label(g)} has an equivalent diameter of ${mm(d)}; pores below ${mm(ctx.profile.minPoreSize)} close during printing.`,
          suggestion: `Enlarge the pore to ≥ ${mm(ctx.profile.minPoreSize)} or remove it.`,
          shapeIds: [g.shape.id],
          location: centroid(sp.points),
          measurement: { value: d, limit: ctx.profile.minPoreSize, unit: 'mm', kind: 'min' },
        });
      });
    }
    return out;
  },
};

const sharpCorner: Rule = {
  id: 'print.sharp-corner',
  title: 'Sharp direction changes',
  category: 'Printability',
  severity: 'warning',
  description: 'The nozzle decelerates at sharp corners and deposits a blob; spikes thinner than a strand cannot be reproduced.',
  check: (ctx) => {
    const max = ctx.profile.maxTurnAngle;
    const out: FindingInput[] = [];
    for (const g of ctx.geoms) {
      if (!printable(g)) continue;
      let count = 0;
      let sharpest = { angle: 0, at: null as Point | null };
      g.shape.subpaths.forEach((sp, si) => {
        const pts = sp.points;
        const n = pts.length;
        if (n < 3) return;
        const closed = g.subClosed[si];
        for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
          const prev = pts[(i - 1 + n) % n];
          const cur = pts[i];
          const next = pts[(i + 1) % n];
          const turn = angleBetweenDeg(sub(cur, prev), sub(next, cur));
          if (turn > max) {
            count++;
            if (turn > sharpest.angle) sharpest = { angle: turn, at: cur };
          }
        }
      });
      if (count && sharpest.at)
        out.push({
          message: `${label(g)} has ${count} corner${count > 1 ? 's' : ''} turning more than ${max}° (sharpest ${sharpest.angle.toFixed(0)}°).`,
          suggestion:
            g.shape.mode === 'strand'
              ? `Round the corners with a fillet radius ≥ ${mm(ctx.profile.nozzleDiameter)}, or split the strand at the corner.`
              : `Round the corners with a fillet radius ≥ ${mm(ctx.profile.nozzleDiameter)}; acute tips cannot be filled.`,
          shapeIds: [g.shape.id],
          location: sharpest.at,
          measurement: { value: sharpest.angle, limit: max, unit: '°', kind: 'max' },
        });
    }
    return out;
  },
};

const tinyFeature: Rule = {
  id: 'print.tiny-feature',
  title: 'Tiny features',
  category: 'Printability',
  severity: 'warning',
  description: 'Islands or strands smaller than one strand width print as an uncontrolled blob.',
  check: (ctx) => {
    const out: FindingInput[] = [];
    for (const g of ctx.geoms) {
      if (!printable(g)) continue;
      g.shape.subpaths.forEach((sp, i) => {
        if (sp.points.length < 2 || (g.shape.mode === 'region' && g.depth[i] % 2 === 1)) return;
        const b = bboxOfPoints(sp.points);
        const size = Math.hypot(bboxWidth(b), bboxHeight(b));
        if (size <= 1e-6 || size >= ctx.strandWidth) return;
        out.push({
          message: `A ${g.shape.mode === 'strand' ? 'strand' : 'region'} in ${label(g)} is only ${mm(size)} across, smaller than one strand (${mm(ctx.strandWidth)}).`,
          suggestion: `Enlarge it to ≥ ${mm(ctx.strandWidth)} or remove it.`,
          shapeIds: [g.shape.id],
          location: sp.points[0],
          measurement: { value: size, limit: ctx.strandWidth, unit: 'mm', kind: 'min' },
        });
      });
    }
    return out;
  },
};

/* ----------------------------------------------------------------- Biology ---------------------------------------------------------------- */

const printTime: Rule = {
  id: 'bio.print-time',
  title: 'Cell viability time budget',
  category: 'Biology',
  severity: 'warning',
  description: 'Cells in the cartridge lose viability over time; the whole construct should print within the bioink’s time budget.',
  check: (ctx) => {
    if (!ctx.geoms.some(printable)) return [];
    const est = estimatePrint(ctx);
    const minutes = est.totalSeconds / 60;
    const limit = ctx.profile.maxPrintTime;
    if (minutes <= limit) return [];
    return [
      {
        severity: minutes > 2 * limit ? 'error' : 'warning',
        message: `Estimated print time is ${minutes.toFixed(1)} min (${ctx.profile.layerRepeats} × ${(est.secondsPerPass / 60).toFixed(1)} min), longer than the ${limit} min viability window.`,
        suggestion: 'Increase print speed, reduce layer repeats or infill area, or split the construct into several prints.',
        shapeIds: [],
        measurement: { value: minutes, limit, unit: 'min', kind: 'max' },
      },
    ];
  },
};

const shearStress: Rule = {
  id: 'bio.shear-stress',
  title: 'Nozzle shear stress',
  category: 'Biology',
  severity: 'warning',
  description: 'High wall shear stress in the nozzle damages cells. Estimated with a Newtonian model (conservative for shear-thinning inks).',
  check: (ctx) => {
    if (!ctx.geoms.some(printable)) return [];
    const tau = estimatePrint(ctx).shearStressKPa;
    if (tau <= ctx.profile.maxShearStress) return [];
    return [
      {
        message: `Estimated wall shear stress is ${tau.toFixed(1)} kPa, above the ${ctx.profile.maxShearStress} kPa viability threshold.`,
        suggestion: 'Use a wider nozzle, reduce print speed, or use a less viscous bioink.',
        shapeIds: [],
        measurement: { value: tau, limit: ctx.profile.maxShearStress, unit: 'kPa', kind: 'max' },
      },
    ];
  },
};

export const RULES: Rule[] = [
  unsupportedElement,
  pathSyntax,
  empty,
  noDeposition,
  units,
  selfIntersection,
  openContour,
  degenerate,
  outOfBounds,
  edgeMargin,
  strandWidthRule,
  minWall,
  minGap,
  overlap,
  poreSize,
  sharpCorner,
  tinyFeature,
  printTime,
  shearStress,
];

export const RULES_BY_ID: Record<string, Rule> = Object.fromEntries(RULES.map((r) => [r.id, r]));
