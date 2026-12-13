import { readFileSync } from 'fs';
import { join } from 'path';
import { loadSvg } from '../src/core/svg/loader';
import { validate } from '../src/core/validate';
import { PROFILES, type PrinterProfile } from '../src/core/profiles';

export const DEFAULT_PROFILE = PROFILES[0];

export const sample = (file: string): string => readFileSync(join(__dirname, '..', 'src', 'samples', file), 'utf8');

/** Wraps SVG body markup in a 40 × 40 mm canvas. */
export const svg = (body: string, attrs = 'width="40mm" height="40mm" viewBox="0 0 40 40"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;

export function run(markup: string, profile: Partial<PrinterProfile> = {}) {
  return validate(loadSvg(markup, 'test.svg'), { ...DEFAULT_PROFILE, ...profile });
}

export const ruleIds = (r: ReturnType<typeof run>) => [...new Set(r.findings.map((f) => f.ruleId))].sort();
export const findingsOf = (r: ReturnType<typeof run>, ruleId: string) => r.findings.filter((f) => f.ruleId === ruleId);
