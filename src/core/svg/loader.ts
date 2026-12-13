import { type Matrix, IDENTITY, multiply, parseTransform, applyMatrix, scaleFactor, scaling, translate } from '../geometry/matrix';
import { type BBox, bboxOfPoints, emptyBBox, unionBBox, isEmptyBBox } from '../geometry/bbox';
import type { FillRule } from '../geometry/polygon';
import { parsePath, type PathCommand } from './pathParser';
import { flattenPath, type Subpath } from './flatten';
import { circleToCommands, ellipseToCommands, lineToCommands, polyToCommands, rectToCommands } from './shapes';
import { parseLength, toMillimetres } from './units';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** How the printer deposits a shape. */
export type DepositionMode = 'strand' | 'region' | 'none';

export interface Shape {
  /** Unique id (element id, or generated `tag-n`). */
  id: string;
  tag: string;
  /** Layer name (from `data-layer` or an Inkscape layer group); '1' by default. */
  layer: string;
  /** Flattened geometry in millimetres, canvas coordinates. */
  subpaths: Subpath[];
  mode: DepositionMode;
  /** Designed strand width in mm (stroke width after transforms); 0 when not stroked. */
  strokeWidth: number;
  hasFill: boolean;
  hasStroke: boolean;
  fillRule: FillRule;
  /** Geometric bounds of the centre-line / outline, without stroke. */
  bbox: BBox;
}

export type LoadIssueCode = 'unsupported-element' | 'path-syntax' | 'no-units' | 'xml-error';

export interface LoadIssue {
  code: LoadIssueCode;
  message: string;
  elementId?: string;
  tag?: string;
  detail?: string;
}

export interface Design {
  name: string;
  /** Canvas size in mm. */
  width: number;
  height: number;
  shapes: Shape[];
  layers: string[];
  issues: LoadIssue[];
  /** True when the file had no physical units and 1 user unit = 1 mm was assumed. */
  unitsAssumed: boolean;
}

export interface LoadOptions {
  /** Maximum chord deviation when flattening curves, in mm. */
  tolerance?: number;
}

export class SvgLoadError extends Error {}

const SKIP = new Set([
  'defs', 'title', 'desc', 'metadata', 'style', 'script', 'symbol', 'clipPath', 'mask', 'marker',
  'linearGradient', 'radialGradient', 'pattern', 'filter',
]);
const CONTAINERS = new Set(['g', 'a', 'svg', 'switch']);
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const UNSUPPORTED_HINT: Record<string, string> = {
  text: 'Text has no printable geometry.',
  tspan: 'Text has no printable geometry.',
  image: 'Raster images cannot be turned into toolpaths.',
  use: 'Clones (<use>) are not expanded.',
  foreignObject: 'Embedded HTML cannot be printed.',
};

interface Ctx {
  m: Matrix;
  fill: string;
  stroke: string;
  strokeWidth: number;
  fillRule: FillRule;
  layer: string;
}

function parseStyle(el: Element): Record<string, string> {
  const out: Record<string, string> = {};
  const raw = el.getAttribute('style');
  if (!raw) return out;
  for (const decl of raw.split(';')) {
    const idx = decl.indexOf(':');
    if (idx > 0) out[decl.slice(0, idx).trim().toLowerCase()] = decl.slice(idx + 1).trim();
  }
  return out;
}

/** CSS `style` wins over presentation attributes; `inherit` (or absence) falls back to the parent. */
function prop(el: Element, style: Record<string, string>, name: string): string | null {
  const v = style[name] ?? el.getAttribute(name);
  if (v == null) return null;
  const t = v.trim();
  return t === '' || t === 'inherit' ? null : t;
}

const num = (el: Element, name: string, fallback = 0): number => {
  const v = parseFloat(el.getAttribute(name) ?? '');
  return Number.isFinite(v) ? v : fallback;
};
const optNum = (el: Element, name: string): number | undefined => {
  const v = parseFloat(el.getAttribute(name) ?? '');
  return Number.isFinite(v) ? v : undefined;
};

function layerOf(el: Element, parentLayer: string): string {
  const explicit = el.getAttribute('data-layer');
  if (explicit) return explicit;
  if (el.getAttribute('inkscape:groupmode') === 'layer') return el.getAttribute('inkscape:label') ?? el.getAttribute('id') ?? parentLayer;
  return parentLayer;
}

export function loadSvg(text: string, name = 'design.svg', options: LoadOptions = {}): Design {
  const tolerance = options.tolerance ?? 0.01;
  if (typeof DOMParser === 'undefined') throw new SvgLoadError('DOMParser is not available in this environment');
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const parseErr = doc.getElementsByTagName('parsererror')[0];
  if (parseErr) throw new SvgLoadError(`The file is not well-formed XML: ${(parseErr.textContent ?? '').trim().split('\n')[0]}`);
  const root = doc.documentElement;
  if (!root || root.localName !== 'svg') throw new SvgLoadError('The file does not contain an <svg> root element');

  const issues: LoadIssue[] = [];
  const shapes: Shape[] = [];
  const usedIds = new Set<string>();
  const counters: Record<string, number> = {};

  // ---- Physical units: viewBox + width/height → mm -------------------------------------
  const vbNums = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const vb = vbNums.length === 4 && vbNums.every(Number.isFinite) && vbNums[2] > 0 && vbNums[3] > 0 ? vbNums : null;
  const wLen = parseLength(root.getAttribute('width'));
  const hLen = parseLength(root.getAttribute('height'));
  const wMm = toMillimetres(wLen);
  const hMm = toMillimetres(hLen);

  let rootM: Matrix = IDENTITY;
  let width: number;
  let height: number;
  let unitsAssumed = false;
  if (vb && (wMm != null || hMm != null)) {
    const sx = wMm != null ? wMm / vb[2] : (hMm as number) / vb[3];
    const sy = hMm != null ? hMm / vb[3] : sx;
    rootM = multiply(scaling(sx, sy), translate(-vb[0], -vb[1]));
    width = vb[2] * sx;
    height = vb[3] * sy;
  } else if (wMm != null && hMm != null) {
    // No viewBox: user units are CSS px.
    rootM = scaling(25.4 / 96);
    width = wMm;
    height = hMm;
  } else if (vb) {
    rootM = translate(-vb[0], -vb[1]);
    width = vb[2];
    height = vb[3];
    unitsAssumed = true;
  } else {
    width = wLen?.value ?? 0;
    height = hLen?.value ?? 0;
    unitsAssumed = true;
  }
  if (unitsAssumed) {
    issues.push({
      code: 'no-units',
      message: 'The file declares no physical units; 1 user unit is assumed to be 1 mm.',
    });
  }

  // ---- Tree walk --------------------------------------------------------------------------
  const nextId = (el: Element, tag: string): string => {
    const own = el.getAttribute('id');
    if (own && !usedIds.has(own)) {
      usedIds.add(own);
      return own;
    }
    let id: string;
    do {
      counters[tag] = (counters[tag] ?? 0) + 1;
      id = `${tag}-${counters[tag]}`;
    } while (usedIds.has(id));
    usedIds.add(id);
    return id;
  };

  const walk = (el: Element, parent: Ctx) => {
    const tag = el.localName;
    if (el.namespaceURI && el.namespaceURI !== SVG_NS) return; // sodipodi:namedview, inkscape:*, …
    if (SKIP.has(tag)) return;
    const style = parseStyle(el);
    if (prop(el, style, 'display') === 'none') return;

    const ctx: Ctx = {
      m: el === root ? parent.m : multiply(parent.m, parseTransform(el.getAttribute('transform'))),
      fill: prop(el, style, 'fill') ?? parent.fill,
      stroke: prop(el, style, 'stroke') ?? parent.stroke,
      strokeWidth: (() => {
        const sw = parseFloat(prop(el, style, 'stroke-width') ?? '');
        return Number.isFinite(sw) ? sw : parent.strokeWidth;
      })(),
      fillRule: (prop(el, style, 'fill-rule') as FillRule | null) ?? parent.fillRule,
      layer: layerOf(el, parent.layer),
    };

    if (CONTAINERS.has(tag)) {
      for (const child of Array.from(el.children)) walk(child, ctx);
      return;
    }
    if (!SHAPES.has(tag)) {
      const id = nextId(el, tag);
      issues.push({
        code: 'unsupported-element',
        tag,
        elementId: id,
        message: `<${tag}> element "${id}" cannot be printed.`,
        detail: UNSUPPORTED_HINT[tag] ?? 'This element type is not supported by the slicer.',
      });
      return;
    }

    const id = nextId(el, tag);
    let commands: PathCommand[];
    switch (tag) {
      case 'path': {
        const res = parsePath(el.getAttribute('d') ?? '');
        commands = res.commands;
        if (res.error) {
          issues.push({
            code: 'path-syntax',
            tag,
            elementId: id,
            message: `Path "${id}" has invalid path data at character ${res.error.position}: ${res.error.message}.`,
            detail: (el.getAttribute('d') ?? '').slice(Math.max(0, res.error.position - 12), res.error.position + 12),
          });
        }
        break;
      }
      case 'rect':
        commands = rectToCommands(num(el, 'x'), num(el, 'y'), num(el, 'width'), num(el, 'height'), optNum(el, 'rx'), optNum(el, 'ry'));
        break;
      case 'circle':
        commands = circleToCommands(num(el, 'cx'), num(el, 'cy'), num(el, 'r'));
        break;
      case 'ellipse':
        commands = ellipseToCommands(num(el, 'cx'), num(el, 'cy'), num(el, 'rx'), num(el, 'ry'));
        break;
      case 'line':
        commands = lineToCommands(num(el, 'x1'), num(el, 'y1'), num(el, 'x2'), num(el, 'y2'));
        break;
      default:
        commands = polyToCommands(el.getAttribute('points'), tag === 'polygon');
    }

    const sf = scaleFactor(ctx.m) || 1;
    const subpaths = flattenPath(commands, tolerance / sf).map((sp) => ({
      closed: sp.closed,
      points: sp.points.map((p) => applyMatrix(ctx.m, p)),
    }));
    const hasFill = tag !== 'line' && ctx.fill !== 'none' && ctx.fill !== 'transparent';
    const hasStroke = ctx.stroke !== 'none' && ctx.stroke !== 'transparent' && ctx.strokeWidth > 0;
    let bbox = emptyBBox();
    for (const sp of subpaths) bbox = unionBBox(bbox, bboxOfPoints(sp.points));
    shapes.push({
      id,
      tag,
      layer: ctx.layer,
      subpaths,
      mode: hasFill ? 'region' : hasStroke ? 'strand' : 'none',
      strokeWidth: hasStroke ? ctx.strokeWidth * sf : 0,
      hasFill,
      hasStroke,
      fillRule: ctx.fillRule === 'evenodd' ? 'evenodd' : 'nonzero',
      bbox,
    });
  };

  walk(root, { m: rootM, fill: 'black', stroke: 'none', strokeWidth: 1, fillRule: 'nonzero', layer: '1' });

  if (!(width > 0) || !(height > 0)) {
    let all = emptyBBox();
    for (const s of shapes) all = unionBBox(all, s.bbox);
    width = isEmptyBBox(all) ? 0 : Math.max(0, all.maxX);
    height = isEmptyBBox(all) ? 0 : Math.max(0, all.maxY);
  }

  const layers = [...new Set(shapes.map((s) => s.layer))];
  return { name, width, height, shapes, layers, issues, unitsAssumed };
}
