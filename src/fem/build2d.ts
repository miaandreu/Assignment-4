import { Matrix } from '../linalg';
import { LOCAL_EDGES, findEdge } from '../model/geometry';
import type { Model2D } from '../model/types';
import { B2D, D2D, bUnscaled2D, conduction2D, edgeConv2D, edgeConvLoad2D, edgeFluxLoad2D, genLoad2D, shapeCoeffs } from './elements';
import type { EdgeData, Element2DData, LoadTerm } from './types';

/** Build every CST thermal element: geometry, [B], [D], [k_c], edge terms, loads. `m` must already be normalised (CCW). */
export function build2D(m: Model2D, entered: Model2D): { elements: Element2DData[] } {
  // distribute edge conditions onto the (single) element that owns each boundary edge
  const edgesOf = new Map<number, EdgeData[]>();
  const place = (n1: number, n2: number, make: (e: number, edge: number, t: number, Ls: number, local: [number, number], nodes: [number, number]) => EdgeData) => {
    const hit = findEdge(m.elements, n1, n2)[0];
    if (!hit) return;
    const el = m.elements[hit.e - 1];
    const [a, b] = LOCAL_EDGES[hit.edge];
    const nodes: [number, number] = [el.nodes[a], el.nodes[b]];
    const Ls = Math.hypot(m.nodes[nodes[0] - 1].x - m.nodes[nodes[1] - 1].x, m.nodes[nodes[0] - 1].y - m.nodes[nodes[1] - 1].y);
    (edgesOf.get(hit.e) ?? edgesOf.set(hit.e, []).get(hit.e)!).push(make(hit.e, hit.edge, el.t ?? m.t, Ls, [a, b], nodes));
  };
  for (const f of m.edgeFlux) place(f.n1, f.n2, (e, edge, t, Ls, local, nodes) => ({ kind: 'flux', e, edge, local, nodes, Ls, t, q: f.q }));
  for (const c of m.edgeConv) if (c.h > 0) place(c.n1, c.n2, (e, edge, t, Ls, local, nodes) => ({ kind: 'conv', e, edge, local, nodes, Ls, t, h: c.h, Tinf: c.Tinf }));

  const elements = m.elements.map((el, idx): Element2DData => {
    const e = idx + 1;
    const ids = el.nodes.map(n => n - 1);
    const pts = el.nodes.map(n => m.nodes[n - 1]);
    const shape = shapeCoeffs(pts as [typeof pts[0], typeof pts[0], typeof pts[0]]);
    const mat = m.materials[el.mat];
    const t = el.t ?? m.t, Q = el.Q ?? m.Q;
    const B = B2D(shape), D = D2D(mat.kxx, mat.kyy);
    const { BtD, k: kc } = conduction2D(t, shape.A, B, D);
    const kh = new Matrix(3, 3);
    const loads: LoadTerm[] = [];
    const term = (kind: LoadTerm['kind'], label: string, local: number[], values: number[], params: Record<string, number>) =>
      loads.push({ kind, e, label, local, dofs: local.map(l => ids[l]), values, params });
    if (Q !== 0) { const v = genLoad2D(Q, t, shape.A); term('generation', `internal generation, element ${e}`, [0, 1, 2], [v, v, v], { Q, t, A: shape.A }); }
    const edges = edgesOf.get(e) ?? [];
    for (const ed of edges) {
      const [a, b] = ed.local;
      if (ed.kind === 'conv') {
        const blk = edgeConv2D(ed.h!, ed.t, ed.Ls);
        kh.add(a, a, blk.get(0, 0)); kh.add(a, b, blk.get(0, 1)); kh.add(b, a, blk.get(1, 0)); kh.add(b, b, blk.get(1, 1));
        const v = edgeConvLoad2D(ed.h!, ed.Tinf!, ed.t, ed.Ls);
        term('edgeConv', `convection on edge ${ed.nodes[0]}–${ed.nodes[1]} of element ${e}`, [a, b], [v, v], { h: ed.h!, Tinf: ed.Tinf!, t: ed.t, Ls: ed.Ls });
      } else {
        const v = edgeFluxLoad2D(ed.q!, ed.t, ed.Ls);
        term('edgeFlux', `heat flux on edge ${ed.nodes[0]}–${ed.nodes[1]} of element ${e}`, [a, b], [v, v], { q: ed.q!, t: ed.t, Ls: ed.Ls });
      }
    }
    const k = new Matrix(3, 3);
    for (let i = 0; i < 9; i++) k.data[i] = kc.data[i] + kh.data[i];
    const f = [0, 0, 0];
    for (const tm of loads) tm.local.forEach((l, i) => (f[l] += tm.values[i]));
    const entEl = entered.elements[idx].nodes;
    return {
      dim: '2D', e, entered: [...entEl], nodes: [...el.nodes], reordered: entEl.some((v, i) => v !== el.nodes[i]), ids, kc, kh, kEnd: new Matrix(3, 3), k, loads, f,
      pts, shape, Bint: bUnscaled2D(shape), B, kxx: mat.kxx, kyy: mat.kyy, t, Q, materialName: mat.name, D, BtD, edges,
    };
  });
  return { elements };
}
