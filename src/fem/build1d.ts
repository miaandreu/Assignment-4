import { Matrix } from '../linalg';
import type { Model1D } from '../model/types';
import { B1D, conduction1D, endConv1D, genLoad1D, latConvLoad1D, latFluxLoad1D, lateralConv1D } from './elements';
import type { Element1DData, LoadTerm } from './types';

/** Build every 1D element: geometry, [k_c], [k_h], free-end terms and equivalent nodal loads. `model` must already be normalised. */
export function buildElements1D(m: Model1D, entered: Model1D): Element1DData[] {
  // free-end conditions grouped by node (several entries on one node simply add)
  const convAt = new Map<number, { h: number; Tinf: number }[]>();
  const fluxAt = new Map<number, number[]>();
  for (const c of m.endConv) (convAt.get(c.node) ?? convAt.set(c.node, []).get(c.node)!).push({ h: c.h, Tinf: c.Tinf });
  for (const f of m.endFlux) (fluxAt.get(f.node) ?? fluxAt.set(f.node, []).get(f.node)!).push(f.q);

  return m.elements.map((el, idx): Element1DData => {
    const e = idx + 1;
    const [a, b] = el.nodes;
    const x: [number, number] = [m.nodes[a - 1], m.nodes[b - 1]];
    const L = x[1] - x[0];
    const ids = [a - 1, b - 1];
    const lateralActive = el.h > 0 && el.P > 0;
    const kc = conduction1D(el.k, el.A, L);
    const kh = lateralActive ? lateralConv1D(el.h, el.P, L) : new Matrix(2, 2);
    const kEnd = new Matrix(2, 2);
    const loads: LoadTerm[] = [];
    const term = (kind: LoadTerm['kind'], label: string, local: number[], values: number[], params: Record<string, number>) =>
      loads.push({ kind, e, label, local, dofs: local.map(l => ids[l]), values, params });

    if (el.Q !== 0) term('generation', `internal generation, element ${e}`, [0, 1], [genLoad1D(el.Q, el.A, L), genLoad1D(el.Q, el.A, L)], { Q: el.Q, A: el.A, L });
    if (lateralActive) {
      const v = latConvLoad1D(el.h, el.P, el.Tinf, L);
      term('lateralConv', `lateral convection, element ${e}`, [0, 1], [v, v], { h: el.h, P: el.P, Tinf: el.Tinf, L });
    }
    if (el.P > 0 && el.qLat !== 0) {
      const v = latFluxLoad1D(el.qLat, el.P, L);
      term('lateralFlux', `lateral surface flux, element ${e}`, [0, 1], [v, v], { q: el.qLat, P: el.P, L });
    }
    const ends: Element1DData['ends'] = [];
    ([0, 1] as const).forEach(end => {
      const node = el.nodes[end];
      const convs = (convAt.get(node) ?? []).filter(c => c.h > 0);
      const fluxes = fluxAt.get(node) ?? [];
      if (!convs.length && !fluxes.length) return;
      const info: Element1DData['ends'][number] = { end, node };
      for (const c of convs) {
        const add = endConv1D(c.h, el.A, end);
        for (let i = 0; i < 4; i++) kEnd.data[i] += add.data[i];
        term('endConv', `convection at the free end, node ${node}`, [end], [c.h * el.A * c.Tinf], { h: c.h, A: el.A, Tinf: c.Tinf });
        info.conv = { h: (info.conv?.h ?? 0) + c.h, Tinf: c.Tinf };
      }
      for (const q of fluxes) {
        term('endFlux', `heat flux on the free end, node ${node}`, [end], [q * el.A], { q, A: el.A });
        info.flux = (info.flux ?? 0) + q;
      }
      ends.push(info);
    });
    const k = new Matrix(2, 2);
    for (let i = 0; i < 4; i++) k.data[i] = kc.data[i] + kh.data[i] + kEnd.data[i];
    const f = [0, 0];
    for (const t of loads) t.local.forEach((l, i) => (f[l] += t.values[i]));
    const entEl = entered.elements[idx].nodes;
    return {
      dim: '1D', e, entered: [...entEl], nodes: [a, b], reordered: entEl[0] !== a, ids, kc, kh, kEnd, k, loads, f,
      x, L, k_xx: el.k, A: el.A, P: el.P, h: el.h, Tinf: el.Tinf, Q: el.Q, qLat: el.qLat, B: B1D(L), lateralActive, ends,
    };
  });
}
