import { analyze } from '../fem/analyze';
import type { ThermalModel } from '../model/types';
export const solve = (m: ThermalModel) => { const a = analyze(m); if (!a.valid || !a.solved) throw new Error(`not solved: ${a.failure ?? a.issues.map(i => i.message).join('; ')}`); return a; };
export const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
