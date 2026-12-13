import type { RuleContext } from './rules/context';
import { layerHeight } from './profiles';
import { distance, type Point } from './geometry/vec';

export interface PrintEstimate {
  /** Seconds for one pass over all design layers. */
  secondsPerPass: number;
  /** Total seconds including layer repeats. */
  totalSeconds: number;
  /** Deposited centre-line length per pass (mm), including region infill. */
  depositionLength: number;
  travelLength: number;
  /** Bioink volume in µL (= mm³) for the whole construct. */
  volume: number;
  /** Wall shear stress estimate in kPa (Newtonian approximation, conservative). */
  shearStressKPa: number;
}

/**
 * Rough, deliberately simple estimate: strands are printed along their centre line,
 * regions get one perimeter plus a raster infill whose length is area ÷ strand width.
 */
export function estimatePrint(ctx: RuleContext): PrintEstimate {
  const { profile, strandWidth: w } = ctx;
  const h = layerHeight(profile);
  let deposition = 0;
  let travel = 0;
  let volume = 0;
  let last: Point | null = null;
  for (const g of ctx.geoms) {
    if (g.shape.mode === 'none') continue;
    if (g.shape.mode === 'strand') {
      deposition += g.length;
      volume += g.length * w * h;
    } else {
      deposition += g.length + g.area / w;
      volume += g.area * h;
    }
    for (const sp of g.shape.subpaths) {
      if (!sp.points.length) continue;
      if (last) travel += distance(last, sp.points[0]);
      last = sp.points[sp.closed ? 0 : sp.points.length - 1];
    }
  }
  const secondsPerPass = deposition / profile.printSpeed + travel / profile.travelSpeed;
  // Volumetric flow Q = v·w·h; Newtonian wall shear stress τ = 4μQ / (πR³).
  const q = profile.printSpeed * w * h * 1e-9; // m³/s
  const r = (profile.nozzleDiameter / 2) * 1e-3; // m
  const shear = (4 * profile.viscosity * q) / (Math.PI * r ** 3) / 1000;
  return {
    secondsPerPass,
    totalSeconds: secondsPerPass * profile.layerRepeats,
    depositionLength: deposition,
    travelLength: travel,
    volume: volume * profile.layerRepeats,
    shearStressKPa: shear,
  };
}
