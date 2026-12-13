import { triGeom } from './geometry';
import type { Element2D, Model2D } from './types';

export type Diagonal = '/' | '\\' | 'alternating' | 'cross';
export interface RectParams {
  x0: number; y0: number; Lx: number; Ly: number; nx: number; ny: number; diagonal: Diagonal;
  /** Optional explicit grid lines (override x0/Lx/nx and y0/Ly/ny): lets a mesh line fall exactly on a material interface. */
  xs?: number[]; ys?: number[];
}
export interface RectMesh {
  nodes: Model2D['nodes']; elements: Element2D[];
  /** node number (1-based) of grid point (i, j) */
  id: (i: number, j: number) => number;
  /** number of grid lines in x and y */
  nI: number; nJ: number;
}

/**
 * Rectangle mesh generator (a helper, not a limit: the result is an ordinary editable list of nodes and elements).
 * Nodes are numbered along the direction with fewer divisions first, which keeps the half-bandwidth small.
 * Elements are counterclockwise. `materialOf(xc, yc)` assigns the material by the cell centre (material interfaces).
 */
export function generateRect(p: RectParams, materialOf: (xc: number, yc: number) => number = () => 0): RectMesh {
  const xs = p.xs ?? Array.from({ length: p.nx + 1 }, (_, i) => p.x0 + (p.Lx * i) / p.nx);
  const ys = p.ys ?? Array.from({ length: p.ny + 1 }, (_, j) => p.y0 + (p.Ly * j) / p.ny);
  const nI = xs.length, nJ = ys.length, nx = nI - 1, ny = nJ - 1;
  const alongX = nx <= ny;
  const id = (i: number, j: number) => (alongX ? j * nI + i : i * nJ + j) + 1;
  const nodes: Model2D['nodes'] = Array.from({ length: nI * nJ }, () => ({ x: 0, y: 0 }));
  for (let j = 0; j < nJ; j++) for (let i = 0; i < nI; i++) nodes[id(i, j) - 1] = { x: xs[i], y: ys[j] };
  const elements: Element2D[] = [];
  const push = (a: number, b: number, c: number, mat: number) => {
    const nn: [number, number, number] = [a, b, c];
    if (triGeom({ nodes }, nn).A2 < 0) nn.splice(1, 2, c, b);
    elements.push({ nodes: nn, mat });
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
    const mat = materialOf((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
    const diag = p.diagonal === 'alternating' ? ((i + j) % 2 === 0 ? '/' : '\\') : p.diagonal;
    if (diag === '/') { push(a, b, c, mat); push(a, c, d, mat); }
    else if (diag === '\\') { push(a, b, d, mat); push(b, c, d, mat); }
    else {
      const m = nodes.length + 1;
      nodes.push({ x: (xs[i] + xs[i + 1]) / 2, y: (ys[j] + ys[j + 1]) / 2 });
      push(a, b, m, mat); push(b, c, m, mat); push(c, d, m, mat); push(d, a, m, mat);
    }
  }
  return { nodes, elements, id, nI, nJ };
}

/** Boundary edges of a mesh (edges that belong to exactly one element), as node pairs in element order. */
export function boundaryEdges(elements: readonly { nodes: readonly [number, number, number] }[]): [number, number][] {
  const count = new Map<string, { a: number; b: number; n: number }>();
  for (const el of elements) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
    const a = el.nodes[i], b = el.nodes[j];
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    const r = count.get(key);
    if (r) r.n++; else count.set(key, { a, b, n: 1 });
  }
  return [...count.values()].filter(r => r.n === 1).map(r => [r.a, r.b] as [number, number]);
}
