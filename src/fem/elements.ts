/**
 * Pure thermal element mathematics (Logan, Chapter 13). Functions take numbers only: no model or UI knowledge,
 * so each formula can be tested against the textbook on its own.
 */
import { Matrix } from '../linalg';

// ------------------------------------------------------------ 1D (§13.4) ----
/** [B] = [-1/L  1/L]  (Eq. 13.4.7): dT/dx = [B]{t}. */
export const B1D = (L: number): [number, number] => [-1 / L, 1 / L];
/** Shape functions N1 = 1 - x/L, N2 = x/L at local x. */
export const N1D = (L: number, x: number): [number, number] => [1 - x / L, x / L];
/** [k_c] = (A k / L) [[1, -1], [-1, 1]]  (Eq. 13.4.22, first term). */
export const conduction1D = (k: number, A: number, L: number): Matrix => Matrix.fromRows([[1, -1], [-1, 1]]).scale((A * k) / L);
/** Lateral convection [k_h] = (h P L / 6) [[2, 1], [1, 2]]  (Eq. 13.4.22, second term). */
export const lateralConv1D = (h: number, P: number, L: number): Matrix => Matrix.fromRows([[2, 1], [1, 2]]).scale((h * P * L) / 6);
/** End convection adds h A to the diagonal of the exposed end (Eq. 13.4.28). */
export const endConv1D = (h: number, A: number, end: 0 | 1): Matrix => {
  const m = new Matrix(2, 2); m.set(end, end, h * A); return m;
};
/** Generation load Q A L / 2 {1, 1}. */
export const genLoad1D = (Q: number, A: number, L: number): number => (Q * A * L) / 2;
/** Lateral convection load h P T_inf L / 2 {1, 1}. */
export const latConvLoad1D = (h: number, P: number, Tinf: number, L: number): number => (h * P * Tinf * L) / 2;
/** Lateral surface flux load q* P L / 2 {1, 1} (q* positive into the body). */
export const latFluxLoad1D = (q: number, P: number, L: number): number => (q * P * L) / 2;

// ------------------------------------------------------------ 2D (§13.5) ----
export interface Pt { x: number; y: number }
export interface ShapeCoeffs {
  /** 2A, signed (positive when i, j, m run counterclockwise). */
  A2: number;
  A: number;
  alpha: [number, number, number];
  beta: [number, number, number];
  gamma: [number, number, number];
}
/** Area and α, β, γ coefficients: identical to the CST of Bonus 3 (Logan Eq. 6.2.10), 1 DOF per node here. */
export function shapeCoeffs(p: readonly [Pt, Pt, Pt]): ShapeCoeffs {
  const [i, j, m] = p;
  const A2 = i.x * (j.y - m.y) + j.x * (m.y - i.y) + m.x * (i.y - j.y);
  return {
    A2, A: A2 / 2,
    alpha: [j.x * m.y - m.x * j.y, m.x * i.y - i.x * m.y, i.x * j.y - j.x * i.y],
    beta: [j.y - m.y, m.y - i.y, i.y - j.y],
    gamma: [m.x - j.x, i.x - m.x, j.x - i.x],
  };
}
export const shapeAt = (s: ShapeCoeffs, x: number, y: number): [number, number, number] =>
  [0, 1, 2].map(k => (s.alpha[k] + s.beta[k] * x + s.gamma[k] * y) / s.A2) as [number, number, number];
/** Integer-ish part of [B] (without 1/2A): rows β, γ. */
export const bUnscaled2D = (s: ShapeCoeffs): Matrix => Matrix.fromRows([[...s.beta], [...s.gamma]]);
/** Gradient matrix [B] (2×3) = (1/2A) [[β_i β_j β_m], [γ_i γ_j γ_m]]; {g} = [B]{t} = {∂T/∂x, ∂T/∂y}. */
export const B2D = (s: ShapeCoeffs): Matrix => bUnscaled2D(s).scale(1 / s.A2);
/** [D] = diag(k_xx, k_yy). */
export const D2D = (kxx: number, kyy: number): Matrix => Matrix.fromRows([[kxx, 0], [0, kyy]]);
/** [k_c] = t A [B]^T [D] [B]; [B]^T[D] is returned too because Logan shows it first. */
export function conduction2D(t: number, A: number, B: Matrix, D: Matrix): { BtD: Matrix; k: Matrix } {
  const BtD = B.T().mul(D);
  return { BtD, k: BtD.mul(B).scale(t * A) };
}
/** Edge convection (h t L_s / 6) [[2, 1], [1, 2]] on the two edge nodes (2×2 block). */
export const edgeConv2D = (h: number, t: number, Ls: number): Matrix => Matrix.fromRows([[2, 1], [1, 2]]).scale((h * t * Ls) / 6);
/** Generation load Q t A / 3 on each node. */
export const genLoad2D = (Q: number, t: number, A: number): number => (Q * t * A) / 3;
/** Edge flux load q* t L_s / 2 on each edge node (q* positive into the body). */
export const edgeFluxLoad2D = (q: number, t: number, Ls: number): number => (q * t * Ls) / 2;
/** Edge convection load h T_inf t L_s / 2 on each edge node. */
export const edgeConvLoad2D = (h: number, Tinf: number, t: number, Ls: number): number => (h * Tinf * t * Ls) / 2;
