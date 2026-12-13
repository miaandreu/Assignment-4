/**
 * Data model for the thermal FEM tool. Everything the user can enter lives here as plain JSON, so it can be
 * exported, imported, shared by URL and fed to the tests unchanged.
 *
 * Node n (1-based, = position in `nodes`) owns global DOF n: its temperature t_n.
 *
 * SIGN CONVENTION (stated again in the in-app Conventions panel and in DECISIONS.md):
 *  - Applied boundary heat flux q* and point heat rates are POSITIVE INTO THE BODY.
 *  - Fourier: q = -k grad T, positive q_x means heat flows toward +x.
 */
export type Dim = '1D' | '2D';
export type UnitSystem = 'SI' | 'Btu-h-in-F' | 'Btu-h-ft-F' | 'Btu-s-ft-F';

/** Heat entering a node directly (W or Btu/h or Btu/s). Positive = into the body. */
export interface PointHeat { node: number; q: number }
/** Node held at a known temperature. */
export interface Prescribed { node: number; T: number }

// ---------------------------------------------------------------- 1D ----
export interface Element1D {
  /** Node numbers (1-based) i, j. Input with x_j < x_i is swapped automatically (with a notice). */
  nodes: [number, number];
  /** Conductivity k_xx. */
  k: number;
  /** Cross-sectional area A (use 1 for a "per unit area" composite wall). */
  A: number;
  /** Lateral (side-surface) perimeter P exposed to the fluid or flux (0 = insulated sides). */
  P: number;
  /** Lateral convection coefficient h and fluid temperature T_inf (active when h > 0 and P > 0). */
  h: number;
  Tinf: number;
  /** Internal heat generation per unit volume Q. */
  Q: number;
  /** Lateral surface heat flux q* (positive into the body), acts over perimeter P. */
  qLat: number;
}
/** Convection on a free end of the rod. The area A is taken from the single element attached to the node. */
export interface EndConv1D { node: number; h: number; Tinf: number }
/** Heat flux q* (positive INTO the body) on a free end. The load is q* A at that node. */
export interface EndFlux1D { node: number; q: number }

export interface Model1D {
  dim: '1D';
  name: string;
  units: UnitSystem;
  /** x coordinates of the nodes. */
  nodes: number[];
  elements: Element1D[];
  prescribed: Prescribed[];
  pointHeat: PointHeat[];
  endConv: EndConv1D[];
  endFlux: EndFlux1D[];
  /** Optional closed-form overlay for the profile plot. */
  analytic?: 'none' | 'fin' | 'wallGen';
}

// ---------------------------------------------------------------- 2D ----
export interface Material2D { name: string; kxx: number; kyy: number }
export interface Element2D {
  /** i, j, m (1-based). Logan wants counterclockwise; clockwise input is fixed automatically (with a notice). */
  nodes: [number, number, number];
  /** Index into `materials` (0-based). */
  mat: number;
  /** Optional per-element thickness (model thickness is used when omitted). */
  t?: number;
  /** Optional per-element heat generation (model value used when omitted). */
  Q?: number;
}
/** Heat flux q* (positive INTO the body) on the boundary edge n1-n2. */
export interface EdgeFlux2D { n1: number; n2: number; q: number }
export interface EdgeConv2D { n1: number; n2: number; h: number; Tinf: number }

export interface Model2D {
  dim: '2D';
  name: string;
  units: UnitSystem;
  /** Default thickness t. */
  t: number;
  /** Default internal heat generation per unit volume Q. */
  Q: number;
  materials: Material2D[];
  nodes: { x: number; y: number }[];
  elements: Element2D[];
  prescribed: Prescribed[];
  pointHeat: PointHeat[];
  edgeFlux: EdgeFlux2D[];
  edgeConv: EdgeConv2D[];
}

export type ThermalModel = Model1D | Model2D;

export function emptyModel1D(): Model1D {
  return { dim: '1D', name: 'New 1D model', units: 'SI', nodes: [], elements: [], prescribed: [], pointHeat: [], endConv: [], endFlux: [] };
}
export function emptyModel2D(): Model2D {
  return {
    dim: '2D', name: 'New 2D model', units: 'SI', t: 1, Q: 0,
    materials: [{ name: 'Material 1', kxx: 1, kyy: 1 }],
    nodes: [], elements: [], prescribed: [], pointHeat: [], edgeFlux: [], edgeConv: [],
  };
}
export const newElement1D = (nodes: [number, number], over: Partial<Element1D> = {}): Element1D =>
  ({ nodes, k: 1, A: 1, P: 0, h: 0, Tinf: 0, Q: 0, qLat: 0, ...over });
