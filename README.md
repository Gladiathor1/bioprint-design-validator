# Bioprint Design Validator

A browser-based tool that loads bioprinting design files (SVG), checks them against geometric and domain-specific rules, and returns a **traceable printability score**, a **report** and **actionable feedback**.

**Live demo:** https://gladiathor1.github.io/bioprint-design-validator/

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6) ![React](https://img.shields.io/badge/React-18-61dafb) ![Jest](https://img.shields.io/badge/tests-Jest-c21325)

---

## What it does

1. **Load**: open one of the sample designs or drop in your own SVG. Units are resolved from `width`/`height` + `viewBox` (mm, cm, in, pt, px), group transforms are composed, and every element is converted to flattened geometry in millimetres.
2. **Validate**: 19 rules run against a configurable **printer profile** (nozzle, bioink, substrate). Every rule can be switched on or off.
3. **Explain**: each finding has a severity, a plain-language message, a concrete fix, the shapes involved, a location on the canvas and, where it applies, a measured value compared with its limit (e.g. *wall 0.30 mm, required ≥ 0.49 mm*). Click a finding to highlight it on the canvas with a dimension line.
4. **Score & report**: a 0–100 score whose breakdown shows exactly which rule deducted how many points. Export as Markdown (for a lab notebook or ticket) or JSON (for tooling).

## Rules

| Category | Rule | Checks |
|---|---|---|
| File | `file.unsupported-element` | `<text>`, `<image>`, `<use>` … cannot become toolpaths |
| | `file.path-syntax` | Path data follows the SVG grammar (reports the character position) |
| | `file.empty`, `file.no-deposition`, `file.units` | Printable content exists, shapes have fill/stroke, physical units are declared |
| Geometry | `geometry.self-intersection` | Region outlines don't cross themselves or each other |
| | `geometry.open-contour` | Filled shapes are closed (classic mistake: a stroked path that is filled by default) |
| | `geometry.degenerate` | Zero-length strands / zero-area regions |
| Build area | `build.out-of-bounds`, `build.edge-margin` | Design fits inside the dish/well/plate and keeps clear of the wall |
| Printability | `print.strand-width` | Stroke width vs. what the nozzle actually deposits (nozzle Ø × spread) |
| | `print.min-wall` | Walls of filled regions are at least one strand wide |
| | `print.min-gap` | Strands/channels stay further apart than the fusion gap |
| | `print.overlap` | No double deposition on the same layer (crossings, containment) |
| | `print.pore-size` | Pores/lumens stay open (equivalent diameter) |
| | `print.sharp-corner` | Direction changes that cause blobs at the nozzle |
| | `print.tiny-feature` | Islands smaller than one strand |
| Biology | `bio.print-time` | Estimated print time vs. the bioink's cell-viability window |
| | `bio.shear-stress` | Nozzle wall shear stress (Newtonian estimate, τ = 4μQ/πR³) vs. a viability threshold |

**Layers.** Shapes inside `<g data-layer="…">` (or Inkscape layer groups) are on separate layers. Gap and overlap checks only compare shapes on the same layer, so a 0°/90° lattice whose strands cross between layers passes.

**Scoring.** Errors −25 each (max −50 per rule), warnings −6 (max −18), notes 0. Any error caps the score at 59 and the verdict is *Not printable*.

## Architecture

```
src/
├─ core/                    framework-free TypeScript, fully unit-tested
│  ├─ geometry/             vec, bbox, affine matrices, segment distance/intersection, polygons
│  ├─ svg/
│  │  ├─ pathParser.ts      full SVG path grammar → absolute M/L/C/Q/A/Z (implicit repeats, S/T reflection, compact flags/numbers, error positions)
│  │  ├─ flatten.ts         Bézier + elliptical-arc flattening with an error bound (arc: SVG spec F.6.5/F.6.6)
│  │  ├─ shapes.ts          rect (incl. rx/ry), circle, ellipse, line, polyline, polygon → path commands
│  │  └─ loader.ts          DOMParser walk: units, transforms, style inheritance, layers, issues
│  ├─ rules/
│  │  ├─ context.ts         per-shape geometry index + shared proximity analysis
│  │  ├─ index.ts           the rule set (each rule is a plain object with check(ctx))
│  │  └─ types.ts
│  ├─ profiles.ts           printer / bioink / substrate presets
│  ├─ estimate.ts           print time, bioink volume, shear stress
│  ├─ scoring.ts, validate.ts, report.ts
├─ components/              React UI (viewer, score, findings, profile, rules)
└─ samples/                 four sample designs (two pass, two fail)
tests/                      Jest: parser, geometry, flattening, loader (jsdom), each rule, scoring, samples
```

The core has no React dependency, so it could run in a Web Worker, in Node (CLI/CI check for design files) or behind a Vue UI unchanged.

### How wall thickness and gaps are measured

Necks and gaps come from one proximity pass over the flattened segments, pruned with bounding boxes:

- **Within one outline**, two segments that are close in space but also close *along the path* are just a corner or a curve, so they are skipped (arc-length separation < 2.5 × distance). What remains are real "facing" pairs.
- For filled regions, the midpoint of the closest pair is tested against the shape with its **fill rule** (even-odd or non-zero): inside the material means a **wall** (`print.min-wall`), outside means a **channel or slit** (`print.min-gap`).
- Between shapes, the edge gap subtracts the printed half-widths of strands.

## Running locally

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Jest test suites
npm run build      # type-check + production build
```

GitHub Actions runs the tests and the build on every push and deploys `main` to GitHub Pages.

## Limitations / next steps

- Estimates (print time, shear stress) are deliberately simple first-order models; real slicer output and rheology data (power-law inks) would replace them.
- Proximity is O(n²) per shape pair with bbox pruning. Fine for typical constructs (thousands of segments, ~20 ms); a spatial hash or R-tree would be next for very dense designs.
- 2D only: layers are explicit groups. Next would be G-code import, per-layer height and multi-material (one profile per bioink).
- Possible features: auto-fix suggestions as geometry (e.g. "offset wall to 0.49 mm" preview), rule configuration via JSON, and running validation in a Web Worker.
