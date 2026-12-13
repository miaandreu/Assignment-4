import type { UnitSystem } from './types';

/**
 * Unit systems are LABELS only: the solver never converts anything (the user is responsible for consistency).
 * `kSI`/`hSI` are the factors that turn an SI value (W/m·K, W/m²·K) into this system, used for the
 * "do these numbers look plausible for these units?" warning.
 */
export interface UnitInfo {
  label: string;
  length: string; temp: string; heat: string;
  k: string; h: string; flux: string; gen: string; area: string; perim: string;
  kFromSI: number; hFromSI: number;
}
const mk = (label: string, length: string, temp: string, heat: string, kFromSI: number, hFromSI: number): UnitInfo => {
  const ar = length === 'm' ? 'm²' : length === 'ft' ? 'ft²' : 'in²';
  const vol = length === 'm' ? 'm³' : length === 'ft' ? 'ft³' : 'in³';
  return {
    label, length, temp, heat,
    k: `${heat}/(${length}·${temp})`, h: `${heat}/(${ar}·${temp})`, flux: `${heat}/${ar}`, gen: `${heat}/${vol}`,
    area: ar, perim: length, kFromSI, hFromSI,
  };
};
export const UNIT_INFO: Record<UnitSystem, UnitInfo> = {
  'SI': mk('SI (W, m, °C)', 'm', '°C', 'W', 1, 1),
  // 1 W/(m K) = 0.5778 Btu/(h ft F); 1 W/(m2 K) = 0.17611 Btu/(h ft2 F)
  'Btu-h-ft-F': mk('Btu–h–ft–°F', 'ft', '°F', 'Btu/h', 0.57782, 0.17611),
  'Btu-h-in-F': mk('Btu–h–in–°F', 'in', '°F', 'Btu/h', 0.57782 / 12, 0.17611 / 144),
  'Btu-s-ft-F': mk('Btu–s–ft–°F', 'ft', '°F', 'Btu/s', 0.57782 / 3600, 0.17611 / 3600),
};
export const UNIT_KEYS = Object.keys(UNIT_INFO) as UnitSystem[];

/** Helper offered next to length inputs because test case 2 mixes inches (lengths) with feet-based k and h. */
export const inchesToFeet = (inches: number) => inches / 12;

/** Plausible ranges (SI): metals and insulators for k, natural convection to boiling for h. */
const K_SI: [number, number] = [0.01, 500];
const H_SI: [number, number] = [0.5, 1e5];
export function kLooksWrong(units: UnitSystem, k: number): boolean {
  const f = UNIT_INFO[units].kFromSI;
  return k > 0 && (k < K_SI[0] * f * 0.01 || k > K_SI[1] * f * 100);
}
export function hLooksWrong(units: UnitSystem, h: number): boolean {
  const f = UNIT_INFO[units].hFromSI;
  return h > 0 && (h < H_SI[0] * f * 0.01 || h > H_SI[1] * f * 100);
}
