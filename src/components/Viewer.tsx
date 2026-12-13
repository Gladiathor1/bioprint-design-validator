import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { ValidationResult } from '../core/validate';
import type { Severity } from '../core/rules/types';
import type { Subpath } from '../core/svg/flatten';
import type { Point } from '../core/geometry/vec';
import { readSvgFile } from './DesignPanel';

interface Props {
  result: ValidationResult;
  selectedId: string | null;
  onSelect(id: string | null): void;
  onDropFile(source: { name: string; text: string }): void;
}

interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

const LAYER_COLORS = ['#0f766e', '#7c3aed', '#0369a1', '#b45309', '#be123c'];
const SEV_RANK: Record<Severity, number> = { error: 0, warning: 1, info: 2 };

const pathD = (subpaths: Subpath[], forceClose: boolean) =>
  subpaths
    .filter((sp) => sp.points.length)
    .map(
      (sp) =>
        'M' + sp.points.map((p) => `${p.x.toFixed(4)} ${p.y.toFixed(4)}`).join('L') + (sp.closed || (forceClose && sp.points.length > 2) ? 'Z' : ''),
    )
    .join('');

function niceLength(target: number) {
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
  return steps.find((s) => s >= target) ?? 100;
}

export function Viewer({ result, selectedId, onSelect, onDropFile }: Props) {
  const { design, profile, findings, stats } = result;
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [showVertices, setShowVertices] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [cursor, setCursor] = useState<Point | null>(null);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);

  const centre = { x: design.width / 2, y: design.height / 2 };
  const area = profile.buildArea;
  const areaHalf = area.kind === 'circle' ? { w: area.diameter / 2, h: area.diameter / 2 } : { w: area.width / 2, h: area.height / 2 };

  const fit = useMemo<View>(() => {
    const minX = Math.min(0, centre.x - areaHalf.w, stats.bounds.minX);
    const minY = Math.min(0, centre.y - areaHalf.h, stats.bounds.minY);
    const maxX = Math.max(design.width, centre.x + areaHalf.w, stats.bounds.maxX);
    const maxY = Math.max(design.height, centre.y + areaHalf.h, stats.bounds.maxY);
    const pad = Math.max(maxX - minX, maxY - minY) * 0.06;
    return { x: minX - pad, y: minY - pad, w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design, area.kind, areaHalf.w, areaHalf.h]);
  const [view, setView] = useState<View>(fit);
  useEffect(() => setView(fit), [fit]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const toSvg = (clientX: number, clientY: number): Point | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = svg.createSVGPoint();
    p.x = clientX;
    p.y = clientY;
    const r = p.matrixTransform(ctm.inverse());
    return { x: r.x, y: r.y };
  };

  const zoomAt = (p: Point, k: number) =>
    setView((v) => {
      const w = Math.min(500, Math.max(0.5, v.w * k));
      const kk = w / v.w;
      return { x: p.x - (p.x - v.x) * kk, y: p.y - (p.y - v.y) * kk, w, h: v.h * kk };
    });

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toSvg(e.clientX, e.clientY);
      if (p) zoomAt(p, Math.exp(e.deltaY * 0.0015));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  // Units per screen pixel (preserveAspectRatio = meet → the larger ratio wins).
  const upp = Math.max(view.w / Math.max(1, size.w), view.h / Math.max(1, size.h));

  const onPointerDown = (e: RPointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
  };
  const onPointerMove = (e: RPointerEvent) => {
    setCursor(toSvg(e.clientX, e.clientY));
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (d.moved) setView({ ...d.view, x: d.view.x - dx * upp, y: d.view.y - dy * upp });
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) onSelect(null);
  };

  const selected = findings.find((f) => f.id === selectedId) ?? null;
  const highlighted = new Set(selected?.shapeIds ?? []);
  const worstByShape = new Map<string, Severity>();
  for (const f of findings)
    for (const id of f.shapeIds) {
      const prev = worstByShape.get(id);
      if (!prev || SEV_RANK[f.severity] < SEV_RANK[prev]) worstByShape.set(id, f.severity);
    }
  const firstFindingFor = (id: string) => findings.find((f) => f.shapeIds.includes(id));
  const layerColor = (layer: string) => LAYER_COLORS[Math.max(0, design.layers.indexOf(layer)) % LAYER_COLORS.length];

  const markerR = 7 * upp;
  const scaleLen = niceLength(110 * upp);
  const sw = stats.strandWidth;

  return (
    <div
      className={`viewer ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) readSvgFile(f, onDropFile);
      }}
    >
      <div className="viewer-toolbar">
        <button className="tool" onClick={() => setView(fit)} title="Fit to view">
          Fit
        </button>
        <button className="tool" onClick={() => zoomAt({ x: view.x + view.w / 2, y: view.y + view.h / 2 }, 0.7)} title="Zoom in">
          +
        </button>
        <button className="tool" onClick={() => zoomAt({ x: view.x + view.w / 2, y: view.y + view.h / 2 }, 1 / 0.7)} title="Zoom out">
          −
        </button>
        <label className="tool toggle">
          <input type="checkbox" checked={showVertices} onChange={(e) => setShowVertices(e.target.checked)} /> Vertices
        </label>
      </div>

      <div className="viewer-title">
        <strong>{design.name}</strong>
        <span>
          {design.width.toFixed(1)} × {design.height.toFixed(1)} mm canvas · {design.shapes.length} shapes · {design.layers.length} layer
          {design.layers.length === 1 ? '' : 's'}
        </span>
      </div>

      <div ref={wrapRef} className="viewer-canvas">
        <svg
          ref={svgRef}
          viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => setCursor(null)}
          role="img"
          aria-label={`Preview of ${design.name}`}
        >
          <defs>
            <pattern id="grid-minor" width="1" height="1" patternUnits="userSpaceOnUse">
              <path d="M1 0H0V1" fill="none" stroke="var(--grid-minor)" strokeWidth={upp} />
            </pattern>
            <pattern id="grid-major" width="5" height="5" patternUnits="userSpaceOnUse">
              <rect width="5" height="5" fill="url(#grid-minor)" />
              <path d="M5 0H0V5" fill="none" stroke="var(--grid-major)" strokeWidth={upp} />
            </pattern>
          </defs>
          <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="url(#grid-major)" />

          {/* Build area: dish / well / plate, and the wall margin */}
          {area.kind === 'circle' ? (
            <>
              <circle cx={centre.x} cy={centre.y} r={areaHalf.w} className="build-area" strokeWidth={1.5 * upp} />
              <circle cx={centre.x} cy={centre.y} r={Math.max(0, areaHalf.w - profile.edgeMargin)} className="build-margin" strokeWidth={upp} strokeDasharray={`${5 * upp} ${4 * upp}`} />
            </>
          ) : (
            <>
              <rect x={centre.x - areaHalf.w} y={centre.y - areaHalf.h} width={areaHalf.w * 2} height={areaHalf.h * 2} className="build-area" strokeWidth={1.5 * upp} />
              <rect
                x={centre.x - areaHalf.w + profile.edgeMargin}
                y={centre.y - areaHalf.h + profile.edgeMargin}
                width={Math.max(0, areaHalf.w * 2 - 2 * profile.edgeMargin)}
                height={Math.max(0, areaHalf.h * 2 - 2 * profile.edgeMargin)}
                className="build-margin"
                strokeWidth={upp}
                strokeDasharray={`${5 * upp} ${4 * upp}`}
              />
            </>
          )}
          <rect x={0} y={0} width={design.width} height={design.height} className="canvas-outline" strokeWidth={upp} strokeDasharray={`${2 * upp} ${3 * upp}`} />

          {/* Shapes */}
          {design.shapes.map((s) => {
            const color = layerColor(s.layer);
            const isHi = highlighted.has(s.id);
            const dim = selected && selected.shapeIds.length > 0 && !isHi;
            const onClick = (e: React.MouseEvent) => {
              e.stopPropagation();
              const f = firstFindingFor(s.id);
              onSelect(f ? f.id : null);
            };
            const common = {
              onPointerUp: (e: RPointerEvent) => {
                if (drag.current && !drag.current.moved) {
                  drag.current = null;
                  onClick(e as unknown as React.MouseEvent);
                }
              },
              className: `shape ${dim ? 'dim' : ''} ${worstByShape.has(s.id) ? 'has-issue' : ''}`,
            };
            const d = pathD(s.subpaths, s.mode === 'region');
            if (s.mode === 'strand')
              return (
                <g key={s.id} {...common}>
                  <title>{`${s.id} · strand · layer ${s.layer} · designed ${s.strokeWidth.toFixed(2)} mm, prints ${sw.toFixed(2)} mm`}</title>
                  <path d={d} fill="none" stroke={color} strokeOpacity={0.45} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
                  <path d={d} fill="none" stroke={color} strokeWidth={1.2 * upp} />
                  {isHi && <path d={d} fill="none" className="hi" strokeWidth={sw + 4 * upp} strokeLinecap="round" strokeLinejoin="round" />}
                </g>
              );
            if (s.mode === 'region')
              return (
                <g key={s.id} {...common}>
                  <title>{`${s.id} · filled region · layer ${s.layer}`}</title>
                  <path d={d} fill={color} fillOpacity={0.55} fillRule={s.fillRule} stroke={color} strokeWidth={1.2 * upp} />
                  {isHi && <path d={d} fill="none" className="hi" strokeWidth={3 * upp} />}
                </g>
              );
            return (
              <g key={s.id} {...common}>
                <title>{`${s.id} · no fill / no stroke (ignored)`}</title>
                <path d={d} fill="none" className="ghost" strokeWidth={upp} strokeDasharray={`${3 * upp} ${2 * upp}`} />
                {isHi && <path d={d} fill="none" className="hi" strokeWidth={3 * upp} />}
              </g>
            );
          })}

          {showVertices &&
            design.shapes.flatMap((s) =>
              s.subpaths.flatMap((sp, i) =>
                sp.points.map((p, j) => <circle key={`${s.id}-${i}-${j}`} cx={p.x} cy={p.y} r={1.8 * upp} className="vertex" />),
              ),
            )}

          {/* Dimension line for the selected measurement */}
          {selected?.span && (
            <g className="dimension">
              <line x1={selected.span[0].x} y1={selected.span[0].y} x2={selected.span[1].x} y2={selected.span[1].y} strokeWidth={1.5 * upp} />
              <circle cx={selected.span[0].x} cy={selected.span[0].y} r={2.5 * upp} />
              <circle cx={selected.span[1].x} cy={selected.span[1].y} r={2.5 * upp} />
              {selected.measurement && (
                <text
                  x={(selected.span[0].x + selected.span[1].x) / 2 + 10 * upp}
                  y={(selected.span[0].y + selected.span[1].y) / 2 - 10 * upp}
                  fontSize={12 * upp}
                  strokeWidth={3 * upp}
                >
                  {selected.measurement.value.toFixed(2)} {selected.measurement.unit}
                </text>
              )}
            </g>
          )}

          {/* Issue markers */}
          {findings
            .filter((f) => f.location)
            .map((f) => {
              const on = f.id === selectedId;
              const p = f.location!;
              return (
                <g
                  key={f.id}
                  className={`marker ${f.severity} ${on ? 'on' : ''}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    onSelect(on ? null : f.id);
                  }}
                >
                  <title>{f.message}</title>
                  {on && <circle cx={p.x} cy={p.y} r={markerR * 2.2} className="pulse" strokeWidth={2 * upp} />}
                  <circle cx={p.x} cy={p.y} r={on ? markerR * 1.25 : markerR} strokeWidth={2 * upp} />
                  <text x={p.x} y={p.y + markerR * 0.42} fontSize={markerR * 1.25} textAnchor="middle">
                    {f.severity === 'info' ? 'i' : '!'}
                  </text>
                </g>
              );
            })}
        </svg>
        {dragOver && <div className="drop-hint">Drop SVG to validate</div>}
      </div>

      <div className="viewer-footer">
        <div className="scalebar">
          <span style={{ width: `${scaleLen / upp}px` }} />
          {scaleLen} mm
        </div>
        <div className="coords">{cursor ? `x ${cursor.x.toFixed(2)}  y ${cursor.y.toFixed(2)} mm` : 'scroll to zoom · drag to pan'}</div>
        <div className="legend">
          {design.layers.map((l) => (
            <span key={l}>
              <i style={{ background: layerColor(l) }} /> layer {l}
            </span>
          ))}
          <span>
            <i className="lg-area" /> {area.kind === 'circle' ? `Ø ${area.diameter} mm` : `${area.width}×${area.height} mm`}
          </span>
        </div>
      </div>
    </div>
  );
}
