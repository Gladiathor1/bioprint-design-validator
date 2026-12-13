import type { Design } from './svg/loader';
import type { PrinterProfile } from './profiles';
import { strandWidth, layerHeight } from './profiles';
import { RULES } from './rules';
import type { Finding, Rule } from './rules/types';
import { createContext } from './rules/context';
import { estimatePrint, type PrintEstimate } from './estimate';
import { scoreFindings, type Score } from './scoring';
import { emptyBBox, unionBBox, bboxWidth, bboxHeight, type BBox } from './geometry/bbox';

export interface DesignStats {
  shapes: number;
  strands: number;
  regions: number;
  layers: number;
  strandLength: number;
  regionArea: number;
  bounds: BBox;
  boundsSize: { width: number; height: number };
  estimate: PrintEstimate;
  strandWidth: number;
  layerHeight: number;
}

export interface ValidationResult {
  design: Design;
  profile: PrinterProfile;
  rules: Rule[];
  findings: Finding[];
  score: Score;
  stats: DesignStats;
  durationMs: number;
  timestamp: string;
}

export interface ValidateOptions {
  /** Rule ids to skip. */
  disabled?: ReadonlySet<string>;
  rules?: readonly Rule[];
}

const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 } as const;

export function validate(design: Design, profile: PrinterProfile, options: ValidateOptions = {}): ValidationResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const rules = (options.rules ?? RULES).filter((r) => !options.disabled?.has(r.id));
  const ctx = createContext(design, profile);

  const findings: Finding[] = [];
  for (const rule of rules) {
    rule.check(ctx).forEach((input, i) => {
      findings.push({ ...input, id: `${rule.id}#${i + 1}`, ruleId: rule.id, severity: input.severity ?? rule.severity });
    });
  }
  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

  let bounds = emptyBBox();
  for (const g of ctx.geoms) if (g.shape.mode !== 'none') bounds = unionBBox(bounds, g.bbox);
  const stats: DesignStats = {
    shapes: design.shapes.length,
    strands: design.shapes.filter((s) => s.mode === 'strand').length,
    regions: design.shapes.filter((s) => s.mode === 'region').length,
    layers: design.layers.length,
    strandLength: ctx.geoms.filter((g) => g.shape.mode === 'strand').reduce((s, g) => s + g.length, 0),
    regionArea: ctx.geoms.reduce((s, g) => s + g.area, 0),
    bounds,
    boundsSize: { width: bboxWidth(bounds), height: bboxHeight(bounds) },
    estimate: estimatePrint(ctx),
    strandWidth: strandWidth(profile),
    layerHeight: layerHeight(profile),
  };

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    design,
    profile,
    rules,
    findings,
    score: scoreFindings(rules, findings),
    stats,
    durationMs: t1 - t0,
    timestamp: new Date().toISOString(),
  };
}
