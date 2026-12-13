import type { BandedSym, GaussTrace, Matrix } from '../linalg';
import type { Issue } from '../model/validate';
import type { ShapeCoeffs } from './elements';
import type { ThermalModel } from '../model/types';

/** Where a load entry came from (shown next to each entry of {F}). */
export type LoadKind = 'generation' | 'lateralFlux' | 'lateralConv' | 'endFlux' | 'endConv' | 'edgeFlux' | 'edgeConv' | 'point';

/** One equivalent-nodal-load contribution of an element, edge, end or point source. */
export interface LoadTerm {
  kind: LoadKind;
  /** 1-based element number, or 0 for a point source (not tied to an element). */
  e: number;
  /** Plain-text origin, e.g. "generation, element 3" or "convection on edge 2–3 of element 4". */
  label: string;
  /** Global DOFs (0-based) receiving a contribution and the amounts, same length. */
  dofs: number[];
  values: number[];
  /** Local positions (0-based, in the element's node order) of those DOFs; empty for point sources. */
  local: number[];
  /** The numbers that went into the formula, for the step text. */
  params: Record<string, number>;
}

export interface BaseElement {
  dim: '1D' | '2D';
  /** 1-based */
  e: number;
  /** nodes as entered, and after normalisation */
  entered: number[];
  nodes: number[];
  reordered: boolean;
  /** ID array: global DOFs (0-based) of the element's nodes */
  ids: number[];
  /** conduction matrix [k_c] */
  kc: Matrix;
  /** lateral (1D) or edge (2D) convection matrix [k_h], summed over edges */
  kh: Matrix;
  /** 1D free-end convection term (zero matrix otherwise) */
  kEnd: Matrix;
  /** total [k] = kc + kh + kEnd */
  k: Matrix;
  loads: LoadTerm[];
  /** total element load vector {f} (local order) */
  f: number[];
}

export interface Element1DData extends BaseElement {
  dim: '1D';
  x: [number, number];
  L: number;
  k_xx: number; A: number; P: number; h: number; Tinf: number; Q: number; qLat: number;
  /** [B] = [-1/L 1/L] */
  B: [number, number];
  lateralActive: boolean;
  /** free-end terms on this element: local end 0 (node i) or 1 (node j) */
  ends: { end: 0 | 1; node: number; conv?: { h: number; Tinf: number }; flux?: number }[];
}

export interface EdgeData {
  kind: 'flux' | 'conv';
  /** element and local edge: 0 = i–j, 1 = j–m, 2 = m–i */
  e: number; edge: number;
  /** local node indices of the edge, the global nodes, and its length */
  local: [number, number]; nodes: [number, number];
  Ls: number; t: number;
  q?: number; h?: number; Tinf?: number;
}

export interface Element2DData extends BaseElement {
  dim: '2D';
  pts: { x: number; y: number }[];
  shape: ShapeCoeffs;
  Bint: Matrix; B: Matrix;
  kxx: number; kyy: number; t: number; Q: number; materialName: string;
  D: Matrix; BtD: Matrix;
  edges: EdgeData[];
}
export type ElementData = Element1DData | Element2DData;

/** One entry of {F} traced back to its origin. */
export interface FSource { dof: number; kind: LoadKind; label: string; value: number }

export interface Fixed { dof: number; T: number; /** also convected on (prescribed wins) */ withConvection: boolean }

export interface SolveResult {
  method: 'logan' | 'partition';
  /** Recorded elimination (small systems), or null when the banded solver was used. */
  trace: GaussTrace | null;
  /** The system actually solved: for 'logan' all DOFs; for 'partition' only the free DOFs. */
  size: number;
  /** solution of that system (Logan: all T; partition: free T) */
  x: number[];
}

export interface Reaction {
  dof: number;
  /** R = (K T - F) at the prescribed DOF: heat that must be supplied there. */
  value: number;
  terms: { col: number; k: number; T: number }[];
  F: number;
}

export interface Balance {
  generation: number; fluxIn: number; pointIn: number;
  /** heat supplied at prescribed-temperature nodes (reactions R > 0) */
  fixedIn: number;
  /** net heat convected to the fluid (negative if the fluid heats the body) */
  convOut: number;
  /** heat leaving through prescribed-temperature nodes (reactions R < 0, shown positive) */
  fixedOut: number;
  totalIn: number; totalOut: number;
  /** in - out */
  residual: number;
  /** |residual| divided by the largest single term */
  relResidual: number;
  /** each convective loss item */
  convItems: { label: string; value: number }[];
  /** each generation / flux / point item */
  inItems: { label: string; value: number }[];
}

/** Per-element gradient and flux results. */
export interface ElementResult {
  e: number;
  dim: '1D' | '2D';
  tLocal: number[];
  /** 1D: dT/dx. 2D: (gx, gy) */
  grad: number[];
  /** 1D: q. 2D: (qx, qy) */
  flux: number[];
  /** 1D: heat rate q·A. 2D: |q| */
  mag: number;
  /** 2D: direction angle in degrees of the heat-flow vector (from +x) */
  angleDeg?: number;
}

export interface Analysis {
  model: ThermalModel;
  issues: Issue[];
  /** false when the input has errors; nothing below is filled in */
  valid: boolean;
  notices: string[];
  ndof: number;
  elements: ElementData[];
  K: BandedSym;
  halfBand: number;
  Kdense: Matrix | null;
  F: Float64Array;
  fSources: FSource[];
  fixed: Fixed[];
  free: number[];
  solved: boolean;
  /** Dense Logan system (Eq. 13.4.41): modified [K], modified {F}; null when too large to display */
  logan: { K: Matrix; F: number[] } | null;
  /** Partition system K_ff T_f = F_f - K_fc T_c */
  partition: { Kff: Matrix; Ff: number[]; shift: number[]; rhs: number[] } | null;
  /** The right-hand side of the free rows (same for both methods) */
  rhs: number[];
  /** -K_fc T_c per free DOF (zero when every prescribed T is 0) */
  shift: number[];
  solutions: { logan: SolveResult | null; partition: SolveResult | null };
  solveMethod: 'gauss-trace' | 'banded-cholesky' | 'none';
  /** max |T_logan - T_partition|, null if only one was computed */
  methodDifference: number | null;
  Kinv: Matrix | null;
  T: Float64Array;
  reactions: Reaction[];
  balance: Balance | null;
  results: ElementResult[];
  failure: string | null;
}
