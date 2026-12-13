import { describe, expect, it } from 'vitest';
import { Matrix } from '../linalg';
import { example1A, example1B, example1C, example1D, example1Dflux } from '../examples/examples1d';
import { newElement1D, type Model1D, emptyModel1D } from '../model/types';
import { analyze } from './analyze';
import { solve, rel } from '../test/fixtures';
import { conduction1D, lateralConv1D, endConv1D } from './elements';

const near = (a: number, b: number, tol = 1e-3) => expect(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b))).toBe(true);

describe('1D element matrices', () => {
  it('[k_c] is symmetric and its rows sum to zero (constant T gives zero heat flow)', () => {
    const k = conduction1D(3.7, 2.2, 0.9);
    expect(k.asymmetry()).toBe(0);
    for (let i = 0; i < 2; i++) expect(k.get(i, 0) + k.get(i, 1)).toBeCloseTo(0, 14);
    expect(k.get(0, 0)).toBeCloseTo((3.7 * 2.2) / 0.9, 14);
  });
  it('lateral convection and end convection sums', () => {
    const kh = lateralConv1D(2, 3, 5);       // h P L = 30
    expect(kh.data.reduce((s, v) => s + v, 0)).toBeCloseTo(30, 12);
    expect(endConv1D(2, 4, 1).toRows()).toEqual([[0, 0], [0, 8]]);
  });
});

describe('Example 1A: Logan Ex. 13.1', () => {
  const a = solve(example1A());
  it('element and end terms', () => {
    near(a.elements[0].kc.get(0, 0), 0.5236, 1e-4);
    near(a.elements[3].kEnd.get(1, 1), 0.2182, 1e-3);
    near(a.F[4], 2.182, 1e-3);
  });
  it('Logan modified system, Eq. 13.4.41', () => {
    const K = a.logan!.K;
    [1, 1.0472, 1.0472, 1.0472, 0.7418].forEach((v, i) => near(K.get(i, i), v, 1e-4));
    near(K.get(1, 2), -0.5236, 1e-4);
    [100, 52.36, 0, 0, 2.182].forEach((v, i) => near(a.logan!.F[i], v, 2e-4));
  });
  it('temperatures, Eq. 13.4.42', () => {
    [100, 85.93, 71.87, 57.81, 43.75].forEach((v, i) => near(a.T[i], v, 1e-3));
  });
  it('heat flow at node 1 = 7.363 = hA(t5 - Tinf), and the balance closes', () => {
    near(a.reactions[0].value, 7.363, 1e-3);
    near(a.reactions[0].value, (10 / 144) * Math.PI * (a.T[4] - 10), 1e-10);
    expect(a.balance!.relResidual).toBeLessThan(1e-10);
    expect(a.balance!.convOut).toBeCloseTo(7.363, 3);
  });
});

describe('Example 1B: Logan Ex. 13.2 (fin)', () => {
  const a = solve(example1B());
  const pi4 = 4 * Math.PI;
  it('element matrices (Eqs. 13.4.43 to 13.4.46)', () => {
    near(a.elements[0].kc.get(0, 0), pi4, 1e-12);
    near(a.elements[0].kh.get(0, 0), 4 * Math.PI, 1e-12);          // 2 * (h P L / 6) = 2 * 2pi
    const k1 = a.elements[0].k.toRows().map(r => r.map(v => v / pi4));
    expect(k1[0][0]).toBeCloseTo(2, 12); expect(k1[0][1]).toBeCloseTo(-0.5, 12);
    const k3 = a.elements[2].k.toRows().map(r => r.map(v => v / pi4));
    expect(k3[1][1]).toBeCloseTo(3, 12);
    near(a.elements[2].kEnd.get(1, 1), pi4, 1e-12);
  });
  it('global K', () => {
    const exp = [[2, -0.5, 0, 0], [-0.5, 4, -0.5, 0], [0, -0.5, 4, -0.5], [0, 0, -0.5, 3]];
    exp.forEach((r, i) => r.forEach((v, j) => expect(a.Kdense!.get(i, j) / pi4).toBeCloseTo(v, 12)));
  });
  it('Logan RHS (800 pi, 400 pi, 0, 0) with 4pi factored out, Eq. 13.4.48', () => {
    // Logan's row for the known T is "1 * t1 = 200"; the textbook multiplies that row by 4pi to keep the 4pi factor outside
    // (800 pi = 200 * 4pi). We keep the unscaled row and apply the 4pi scaling only in the factor-out display.
    near(a.logan!.F[0], 200, 1e-12);
    near(a.logan!.F[1] / pi4, 100, 1e-12);
    expect(a.logan!.F[2]).toBeCloseTo(0, 12);
  });
  it('temperatures: 25.4, 3.24, 0.54 (unrounded 25.405, 3.243, 0.541)', () => {
    near(a.T[1], 25.405, 1e-4); near(a.T[2], 3.243, 1e-3); near(a.T[3], 0.541, 1e-3);
    near(a.T[1], 25.4, 1e-3);
  });
  it('fluxes: q1 = 174.6, qbar1 = 2194, q2 = 22.16, q3 = 2.70; sign: positive = node i to node j', () => {
    near(a.results[0].flux[0], 174.6, 5e-4);
    near(a.results[0].mag, 2194, 5e-4);
    near(a.results[1].flux[0], 22.16, 1e-3);
    near(a.results[2].flux[0], 2.70, 1e-2);
    expect(a.results[0].grad[0]).toBeLessThan(0);   // t2 < t1: dT/dx < 0, q > 0
  });
  it('F1 = 4866.9 = total convective loss, balance closes', () => {
    near(a.reactions[0].value, 4866.9, 1e-4);
    near(a.balance!.convOut, 4866.9, 1e-4);
    expect(a.balance!.relResidual).toBeLessThan(1e-10);
    expect(a.balance!.convItems).toHaveLength(4); // 3 lateral + 1 end
  });
});

describe('Example 1C: furnace wall (1D composite)', () => {
  const a = solve(example1C());
  it('temperatures at the surfaces and interface', () => {
    near(a.T[0], 2957.21, 2e-5); near(a.T[2], 2475.82, 2e-5); near(a.T[4], 336.70, 2e-5);
  });
  it('flux q = 0.142620 in every element', () => { for (const r of a.results) near(r.flux[0], 0.14262, 1e-5); });
  it('thermal-resistance hand check', () => {
    const R = 1 / 3.333e-3 + 0.75 / 2.222e-4 + (5 / 12) / 2.778e-5 + 1 / 5.556e-4;
    near(R, 20474.0, 1e-5);
    near(3000 - 80, R * a.results[0].flux[0], 1e-9);
  });
  it('convection alone makes the model solvable (no prescribed T)', () => { expect(a.fixed).toHaveLength(0); expect(a.balance!.relResidual).toBeLessThan(1e-10); });
  it('any number of elements per layer gives the same answer', () => {
    const b = solve(example1C(7));
    near(b.T[0], 2957.21, 2e-5); near(b.T[7], 2475.82, 2e-5); near(b.T[b.ndof - 1], 336.70, 2e-5);
  });
});

describe('Example 1D: wall with generation', () => {
  const a = solve(example1D());
  it('exact nodal values 50, 96.875, 112.5, 96.875, 50', () => {
    [50, 96.875, 112.5, 96.875, 50].forEach((v, i) => near(a.T[i], v, 1e-12));
  });
  it('heat leaving each end = 50,000 W; energy balance closes', () => {
    near(a.reactions[0].value, -50000, 1e-12); near(a.reactions[1].value, -50000, 1e-12);
    expect(a.balance!.generation).toBeCloseTo(1e5, 6);
    expect(a.balance!.relResidual).toBeLessThan(1e-10);
  });
  it('matches the exact solution T = 50 + Q x (L-x)/(2k) at every node', () => {
    for (let i = 0; i < 5; i++) { const x = i * 0.025; near(a.T[i], 50 + (1e6 * x * (0.1 - x)) / 40, 1e-12); }
  });
  it('end-flux variant: T(L) = 200, 80,000 W leaves the left end', () => {
    const b = solve(example1Dflux());
    near(b.T[4], 200, 1e-12); near(b.reactions[0].value, -80000, 1e-12);
    expect(b.balance!.fluxIn).toBeCloseTo(-2e4, 8);
    expect(b.balance!.relResidual).toBeLessThan(1e-10);
  });
});

describe('both BC methods agree', () => {
  for (const [n, m] of [['1A', example1A()], ['1B', example1B()], ['1C', example1C()], ['1D', example1D()], ['1Dflux', example1Dflux()]] as const)
    it(`Logan method == partition method (${n})`, () => {
      const a = solve(m);
      expect(a.methodDifference!).toBeLessThan(1e-9 * Math.max(1, ...Array.from(a.T, Math.abs)));
      const part = a.solutions.partition!.x;
      a.free.forEach((g, i) => expect(rel(part[i], a.T[g])).toBeLessThan(1e-9));
    });
  it('partition RHS = F_f - K_fc T_c (1A: 52.36 + 2.182 entries)', () => {
    const a = solve(example1A());
    near(a.partition!.rhs[0], 52.36, 1e-4);
    near(a.partition!.shift[0], 52.36, 1e-4);
  });
  it('Gaussian elimination trace is recorded', () => {
    const a = solve(example1A());
    expect(a.solutions.logan!.trace!.columns.length).toBeGreaterThan(0);
    expect(a.solutions.logan!.trace!.back).toHaveLength(5);
    expect(a.Kinv).not.toBeNull();
  });
});

describe('physics checks', () => {
  it('node order: reversed 1D elements give identical results and a notice', () => {
    const m = example1A();
    const r: Model1D = { ...m, elements: m.elements.map(e => ({ ...e, nodes: [e.nodes[1], e.nodes[0]] as [number, number] })) };
    const a = solve(r), b = solve(m);
    expect(a.notices).toHaveLength(4);
    a.T.forEach((v, i) => expect(v).toBeCloseTo(b.T[i], 12));
  });
  it('non-uniform mesh and mixed properties still balance', () => {
    const m: Model1D = {
      ...emptyModel1D(), nodes: [0, 0.3, 0.35, 1.2, 2],
      elements: [newElement1D([1, 2], { k: 5, A: 2, P: 1, h: 3, Tinf: 20, Q: 40 }), newElement1D([2, 3], { k: 1, A: 1, qLat: 7, P: 2 }), newElement1D([3, 4], { k: 9, A: 3, Q: -2 }), newElement1D([4, 5], { k: 2, A: 1, P: 1, h: 1, Tinf: -5 })],
      prescribed: [{ node: 1, T: 10 }], pointHeat: [{ node: 3, q: 4 }], endConv: [{ node: 5, h: 2, Tinf: 0 }], endFlux: [],
    };
    const a = solve(m);
    expect(a.balance!.relResidual).toBeLessThan(1e-10);
  });
  it('unsolvable 1D models are reported, not solved', () => {
    const m = example1D(); const u: Model1D = { ...m, prescribed: [] };
    const a = analyze(u);
    expect(a.valid).toBe(false);
    expect(a.issues.some(i => i.code === 'singular')).toBe(true);
    expect(a.solved).toBe(false);
  });
  it('determinism: same model gives byte-identical results', () => {
    const s = (m: Model1D) => { const a = solve(m); return JSON.stringify([Array.from(a.T), Array.from(a.F), a.reactions, a.balance, a.results, a.Kdense!.toRows()]); };
    expect(s(example1B())).toBe(s(example1B()));
  });
  it('large rod uses the banded solver and still balances', () => {
    const rod = { ...example1B(), nodes: Array.from({ length: 2001 }, (_, i) => (9 * i) / 2000), elements: Array.from({ length: 2000 }, (_, i) => newElement1D([i + 1, i + 2], { k: 3, A: 4 * Math.PI, P: 4 * Math.PI, h: 1, Tinf: 0 })), endConv: [{ node: 2001, h: 1, Tinf: 0 }] };
    const a = solve(rod);
    expect(a.solveMethod).toBe('banded-cholesky');
    expect(a.balance!.relResidual).toBeLessThan(1e-9);
    // fin with convecting tip: compare with the closed form
    const m = Math.sqrt((1 * 4 * Math.PI) / (3 * 4 * Math.PI)), L = 9, hk = 1 / (m * 3), x = 4.5;
    const th = (200 * (Math.cosh(m * (L - x)) + hk * Math.sinh(m * (L - x)))) / (Math.cosh(m * L) + hk * Math.sinh(m * L));
    near(a.T[Math.round((x / 9) * 2000)], th, 1e-4);
  });
  it('Matrix import sanity', () => expect(Matrix.zeros(1, 1).get(0, 0)).toBe(0));
});
