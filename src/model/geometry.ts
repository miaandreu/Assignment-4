import type { Model2D } from './types';

export interface TriGeom {
  /** 2A, signed: positive for counterclockwise i,j,m. */
  A2: number;
  A: number;
  Lmax: number;
  /** quality q = 2|A| / Lmax^2 (equilateral 0.866, right isosceles 0.5, degenerate -> 0) */
  q: number;
}
export function triGeom(m: Pick<Model2D, 'nodes'>, e: readonly [number, number, number]): TriGeom {
  const [p, r, s] = e.map(n => m.nodes[n - 1]);
  const A2 = p.x * (r.y - s.y) + r.x * (s.y - p.y) + s.x * (p.y - r.y);
  const d = (a: typeof p, b: typeof p) => Math.hypot(a.x - b.x, a.y - b.y);
  const Lmax = Math.max(d(p, r), d(r, s), d(s, p));
  return { A2, A: Math.abs(A2) / 2, Lmax, q: Lmax > 0 ? Math.abs(A2) / (Lmax * Lmax) : 0 };
}
/** Thresholds (recorded in DECISIONS.md). */
export const DEGENERATE_Q = 1e-6;
export const SLIVER_Q = 0.1;

/** Local edge k (0: i–j, 1: j–m, 2: m–i) as a pair of local node indices. */
export const LOCAL_EDGES: [number, number][] = [[0, 1], [1, 2], [2, 0]];
/** Finds the element and local edge (0,1,2) that contains the node pair n1–n2, in either direction. */
export function findEdge(elements: readonly { nodes: readonly [number, number, number] }[], n1: number, n2: number): { e: number; edge: number }[] {
  const out: { e: number; edge: number }[] = [];
  elements.forEach((el, e) => LOCAL_EDGES.forEach(([a, b], edge) => {
    const p = el.nodes[a], q = el.nodes[b];
    if ((p === n1 && q === n2) || (p === n2 && q === n1)) out.push({ e: e + 1, edge });
  }));
  return out;
}
