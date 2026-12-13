export type BuildArea = { kind: 'circle'; diameter: number } | { kind: 'rect'; width: number; height: number };

/**
 * Printer + bioink + substrate parameters the rules are evaluated against.
 * All lengths in mm, speeds in mm/s.
 */
export interface PrinterProfile {
  id: string;
  name: string;
  description: string;
  /** Inner nozzle diameter. */
  nozzleDiameter: number;
  /** Printed strand width ÷ nozzle diameter (die swell / spreading of the bioink). */
  strandSpread: number;
  /** Layer height ÷ nozzle diameter. */
  layerHeightRatio: number;
  /** Minimum edge-to-edge gap between strands before they fuse. */
  minGap: number;
  /** Smallest pore (equivalent diameter) that stays open after printing. */
  minPoreSize: number;
  /** Substrate the construct is printed into; centred on the design canvas. */
  buildArea: BuildArea;
  /** Keep-out distance from the wall of the dish / well. */
  edgeMargin: number;
  /** Direction changes sharper than this cause over-deposition at the corner. */
  maxTurnAngle: number;
  printSpeed: number;
  travelSpeed: number;
  /** How many times the design's layers are stacked to reach construct height. */
  layerRepeats: number;
  /** Time budget in minutes before cell viability in the cartridge drops (bioink pot life). */
  maxPrintTime: number;
  /** Bioink viscosity in Pa·s, used for the wall-shear-stress estimate. */
  viscosity: number;
  /** Wall shear stress (kPa) above which cell viability is known to drop. */
  maxShearStress: number;
}

export const strandWidth = (p: PrinterProfile): number => p.nozzleDiameter * p.strandSpread;
export const layerHeight = (p: PrinterProfile): number => p.nozzleDiameter * p.layerHeightRatio;

export const PROFILES: PrinterProfile[] = [
  {
    id: 'alginate-22g-dish',
    name: 'Alginate–gelatin · 22G nozzle · 35 mm dish',
    description: 'Pneumatic extrusion, 410 µm nozzle, cell-laden alginate/gelatin blend printed into a 35 mm Petri dish.',
    nozzleDiameter: 0.41,
    strandSpread: 1.2,
    layerHeightRatio: 0.8,
    minGap: 0.3,
    minPoreSize: 0.3,
    buildArea: { kind: 'circle', diameter: 35 },
    edgeMargin: 1.5,
    maxTurnAngle: 110,
    printSpeed: 8,
    travelSpeed: 20,
    layerRepeats: 4,
    maxPrintTime: 20,
    viscosity: 10,
    maxShearStress: 5,
  },
  {
    id: 'gelma-25g-well',
    name: 'GelMA · 25G nozzle · 6-well plate',
    description: 'Fine 250 µm nozzle with a viscous GelMA bioink, printed into a single well (Ø 34.8 mm) of a 6-well plate.',
    nozzleDiameter: 0.25,
    strandSpread: 1.3,
    layerHeightRatio: 0.8,
    minGap: 0.2,
    minPoreSize: 0.2,
    buildArea: { kind: 'circle', diameter: 34.8 },
    edgeMargin: 2,
    maxTurnAngle: 100,
    printSpeed: 5,
    travelSpeed: 15,
    layerRepeats: 6,
    maxPrintTime: 15,
    viscosity: 30,
    maxShearStress: 5,
  },
  {
    id: 'pluronic-18g-plate',
    name: 'Pluronic F-127 · 18G nozzle · 100 × 100 mm plate',
    description: 'Sacrificial ink with a coarse 840 µm nozzle on a square glass plate, no cells (long time budget).',
    nozzleDiameter: 0.84,
    strandSpread: 1.1,
    layerHeightRatio: 0.75,
    minGap: 0.4,
    minPoreSize: 0.6,
    buildArea: { kind: 'rect', width: 100, height: 100 },
    edgeMargin: 3,
    maxTurnAngle: 120,
    printSpeed: 12,
    travelSpeed: 30,
    layerRepeats: 2,
    maxPrintTime: 120,
    viscosity: 50,
    maxShearStress: 1000,
  },
];
