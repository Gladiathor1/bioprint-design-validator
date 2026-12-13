import type { Point } from '../geometry/vec';
import type { RuleContext } from './context';

export type Severity = 'error' | 'warning' | 'info';
export type RuleCategory = 'File' | 'Geometry' | 'Build area' | 'Printability' | 'Biology';

/** A measured quantity compared against a limit, e.g. wall thickness 0.30 mm ≥ 0.49 mm. */
export interface Measurement {
  value: number;
  limit: number;
  unit: string;
  /** 'min': value must be ≥ limit. 'max': value must be ≤ limit. */
  kind: 'min' | 'max';
}

export interface FindingInput {
  /** Overrides the rule's default severity. */
  severity?: Severity;
  message: string;
  /** Actionable fix, phrased as an instruction. */
  suggestion: string;
  shapeIds: string[];
  /** Where to put the marker in the viewer (mm, canvas coordinates). */
  location?: Point;
  /** Optional dimension line (e.g. the two closest points of a gap). */
  span?: [Point, Point];
  measurement?: Measurement;
}

export interface Finding extends FindingInput {
  id: string;
  ruleId: string;
  severity: Severity;
}

export interface Rule {
  id: string;
  title: string;
  category: RuleCategory;
  severity: Severity;
  /** What the rule checks, shown in the UI and report. */
  description: string;
  check(ctx: RuleContext): FindingInput[];
}
