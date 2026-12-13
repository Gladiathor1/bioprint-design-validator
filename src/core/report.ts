import type { ValidationResult } from './validate';
import { VERDICT_LABEL } from './scoring';

const f2 = (v: number) => v.toFixed(2);

/** Machine-readable report: everything needed to trace the score back to rules and shapes. */
export function toJsonReport(r: ValidationResult): string {
  return JSON.stringify(
    {
      tool: 'bioprint-design-validator',
      generatedAt: r.timestamp,
      design: { name: r.design.name, canvasMm: { width: r.design.width, height: r.design.height }, shapes: r.stats.shapes, layers: r.design.layers },
      profile: r.profile,
      score: r.score.score,
      verdict: r.score.verdict,
      counts: r.score.counts,
      breakdown: r.score.breakdown,
      stats: {
        strands: r.stats.strands,
        regions: r.stats.regions,
        strandLengthMm: +f2(r.stats.strandLength),
        regionAreaMm2: +f2(r.stats.regionArea),
        boundsMm: r.stats.boundsSize,
        printTimeMin: +(r.stats.estimate.totalSeconds / 60).toFixed(2),
        bioinkVolumeUl: +f2(r.stats.estimate.volume),
        shearStressKPa: +f2(r.stats.estimate.shearStressKPa),
      },
      findings: r.findings,
    },
    null,
    2,
  );
}

/** Human-readable report for attaching to a lab notebook or a ticket. */
export function toMarkdownReport(r: ValidationResult): string {
  const lines: string[] = [];
  const s = r.stats;
  lines.push(`# Printability report: ${r.design.name}`, '');
  lines.push(`**Score: ${r.score.score}/100 · ${VERDICT_LABEL[r.score.verdict]}**  `);
  lines.push(`${r.score.counts.error} errors · ${r.score.counts.warning} warnings · ${r.score.counts.info} notes  `);
  lines.push(`Generated ${r.timestamp} · profile *${r.profile.name}*`, '');
  lines.push('## Design', '');
  lines.push(`| | |`, `|---|---|`);
  lines.push(`| Canvas | ${f2(r.design.width)} × ${f2(r.design.height)} mm |`);
  lines.push(`| Shapes | ${s.shapes} (${s.strands} strands, ${s.regions} regions) on ${s.layers} layer(s) |`);
  lines.push(`| Footprint | ${f2(s.boundsSize.width)} × ${f2(s.boundsSize.height)} mm |`);
  lines.push(`| Strand length | ${f2(s.strandLength)} mm |`);
  lines.push(`| Region area | ${f2(s.regionArea)} mm² |`);
  lines.push(`| Est. print time | ${(s.estimate.totalSeconds / 60).toFixed(1)} min (${r.profile.layerRepeats} repeats) |`);
  lines.push(`| Est. bioink volume | ${f2(s.estimate.volume)} µL |`);
  lines.push(`| Nozzle shear stress | ${f2(s.estimate.shearStressKPa)} kPa |`, '');
  lines.push('## Score breakdown', '');
  lines.push('| Rule | Result | Errors | Warnings | Notes | Penalty |', '|---|---|---|---|---|---|');
  for (const b of r.score.breakdown) {
    lines.push(`| ${b.title} (\`${b.ruleId}\`) | ${b.passed ? '✅ pass' : '❌ fail'} | ${b.counts.error} | ${b.counts.warning} | ${b.counts.info} | −${b.penalty} |`);
  }
  lines.push('', '## Findings', '');
  if (!r.findings.length) lines.push('No findings, the design passed every rule.');
  for (const f of r.findings) {
    lines.push(`### ${f.severity.toUpperCase()} · ${f.ruleId}`, '');
    lines.push(f.message, '');
    if (f.measurement) {
      const m = f.measurement;
      lines.push(`- Measured: ${m.value.toFixed(2)} ${m.unit} (limit ${m.kind === 'min' ? '≥' : '≤'} ${m.limit.toFixed(2)} ${m.unit})`);
    }
    if (f.shapeIds.length) lines.push(`- Shapes: ${f.shapeIds.map((id) => `\`${id}\``).join(', ')}`);
    if (f.location) lines.push(`- Location: (${f2(f.location.x)}, ${f2(f.location.y)}) mm`);
    lines.push(`- **Fix:** ${f.suggestion}`, '');
  }
  return lines.join('\n');
}
