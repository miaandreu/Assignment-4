/**
 * The thermal analysis pipeline. `analyze(model)` is a pure function: identical input gives identical output.
 * Every intermediate quantity the walkthrough shows is kept in the result (the UI never recomputes physics).
 */
import { BandedSym, choleskyBandedSolve, gaussSolve, invert, Matrix } from '../linalg';
import { normalize } from '../model/normalize';
import type { ThermalModel } from '../model/types';
import { hasErrors, validate } from '../model/validate';
import { build2D } from './build2d';
import { buildElements1D } from './build1d';
import type { Analysis, Balance, ElementData, ElementResult, FSource, Fixed, LoadTerm, Reaction, SolveResult } from './types';

/** Below this many DOFs the hand-style Gaussian elimination is recorded for both BC methods. */
export const GAUSS_TRACE_MAX = 60;
/** Largest ndof for which a dense global [K] (and dense Logan / partition systems) are built. */
export const DENSE_K_MAX = 400;
/** Largest number of free DOFs for which [K]^-1 is shown. */
export const INVERSE_MAX = 12;

function emptyAnalysis(model: ThermalModel, issues: Analysis['issues'], notices: string[]): Analysis {
  return {
    model, issues, valid: false, notices, ndof: model.nodes.length, elements: [], K: new BandedSym(0, 0), halfBand: 0, Kdense: null,
    F: new Float64Array(0), fSources: [], fixed: [], free: [], solved: false, logan: null, partition: null, rhs: [], shift: [],
    solutions: { logan: null, partition: null }, solveMethod: 'none', methodDifference: null, Kinv: null, T: new Float64Array(0),
    reactions: [], balance: null, results: [], failure: null,
  };
}

const isFlux = (k: LoadTerm['kind']) => k === 'lateralFlux' || k === 'endFlux' || k === 'edgeFlux';

export function analyze(input: ThermalModel): Analysis {
  const issues = validate(input);
  if (hasErrors(issues)) return emptyAnalysis(input, issues, []);
  const { model, notices: nn } = normalize(input);
  const notices = nn.map(n => n.message);
  const ndof = model.nodes.length;

  // ---- element formulation
  const elements: ElementData[] = model.dim === '1D' ? buildElements1D(model, input as typeof model) : build2D(model, input as typeof model).elements;
  const pointTerms: LoadTerm[] = model.pointHeat.filter(p => p.q !== 0).map(p => ({
    kind: 'point', e: 0, label: `point heat source at node ${p.node}`, dofs: [p.node - 1], values: [p.q], local: [], params: { q: p.q },
  }));
  const allTerms: LoadTerm[] = [...elements.flatMap(el => el.loads), ...pointTerms];

  // ---- assembly
  let hb = 0;
  for (const el of elements) { const mn = Math.min(...el.ids), mx = Math.max(...el.ids); hb = Math.max(hb, mx - mn); }
  const K = new BandedSym(ndof, hb);
  for (const el of elements) for (let a = 0; a < el.ids.length; a++) for (let b = a; b < el.ids.length; b++) {
    const i = el.ids[a], j = el.ids[b];
    // the symmetric element matrix contributes k_ab once to (i,j) in the upper band (a==b handled once)
    if (i <= j) K.add(i, j, el.k.get(a, b)); else K.add(j, i, el.k.get(a, b));
  }
  // a symmetric (i,j) pair visited as (a,b) only for b>=a; the mirrored entry (b,a) is the same number, so off-diagonals are
  // added once per element and read back symmetrically by BandedSym.get.
  const F = new Float64Array(ndof);
  const fSources: FSource[] = [];
  for (const t of allTerms) t.dofs.forEach((d, i) => { F[d] += t.values[i]; fSources.push({ dof: d, kind: t.kind, label: t.label, value: t.values[i] }); });
  const Kdense = ndof <= DENSE_K_MAX ? denseFromBand(K) : null;

  // ---- boundary conditions
  const convNodes = new Set<number>();
  if (model.dim === '1D') {
    for (const c of model.endConv) if (c.h > 0) convNodes.add(c.node - 1);
  } else {
    for (const c of model.edgeConv) if (c.h > 0) { convNodes.add(c.n1 - 1); convNodes.add(c.n2 - 1); }
  }
  const fixedMap = new Map<number, number>();
  for (const p of model.prescribed) fixedMap.set(p.node - 1, p.T);
  const fixed: Fixed[] = [...fixedMap.entries()].sort((a, b) => a[0] - b[0]).map(([dof, T]) => ({ dof, T, withConvection: convNodes.has(dof) }));
  const isFixed = new Array<boolean>(ndof).fill(false);
  fixed.forEach(f => (isFixed[f.dof] = true));
  const free: number[] = [];
  for (let i = 0; i < ndof; i++) if (!isFixed[i]) free.push(i);

  // RHS of the free rows: F_i - sum_c K_ic T_c
  const Tc = new Float64Array(ndof);
  fixed.forEach(f => (Tc[f.dof] = f.T));
  const shift = new Array<number>(ndof).fill(0);
  for (const f of fixed) for (let i = Math.max(0, f.dof - hb); i <= Math.min(ndof - 1, f.dof + hb); i++) if (!isFixed[i]) shift[i] -= K.get(i, f.dof) * f.T;
  const rhsAll = Array.from(F, (v, i) => (isFixed[i] ? Tc[i] : v + shift[i]));

  const base: Analysis = {
    ...emptyAnalysis(model, issues, notices), valid: true, ndof, elements, K, halfBand: hb, Kdense, F, fSources, fixed, free,
    shift: free.map(i => shift[i]), rhs: free.map(i => rhsAll[i]),
  };

  // ---- dense Logan and partition systems
  let logan: Analysis['logan'] = null, partition: Analysis['partition'] = null;
  if (Kdense) {
    const Kl = Kdense.clone();
    for (const f of fixed) for (let j = 0; j < ndof; j++) { Kl.set(f.dof, j, 0); Kl.set(j, f.dof, 0); }
    for (const f of fixed) Kl.set(f.dof, f.dof, 1);
    logan = { K: Kl, F: rhsAll };
    const nf = free.length;
    const Kff = new Matrix(nf, nf);
    free.forEach((gi, a) => free.forEach((gj, b) => Kff.set(a, b, Kdense.get(gi, gj))));
    partition = { Kff, Ff: free.map(i => F[i]), shift: free.map(i => shift[i]), rhs: free.map(i => rhsAll[i]) };
  }
  base.logan = logan; base.partition = partition;

  // ---- solve
  const T = new Float64Array(ndof);
  let failure: string | null = null;
  const singularMsg = 'The system matrix is singular (a pivot became zero). The temperature is undetermined: add a prescribed temperature or a convection boundary.';
  if (logan && partition) {
    const tl = gaussSolve(logan.K, logan.F, 12);
    const tp = free.length ? gaussSolve(partition.Kff, partition.rhs, 12) : null;
    if (tl.singularAtColumn !== null || (tp && tp.singularAtColumn !== null)) failure = singularMsg;
    else {
      base.solutions.logan = { method: 'logan', trace: tl, size: ndof, x: tl.x };
      base.solutions.partition = { method: 'partition', trace: tp, size: free.length, x: tp ? tp.x : [] } as SolveResult;
      for (let i = 0; i < ndof; i++) T[i] = tl.x[i];
      let diff = 0;
      free.forEach((g, a) => { diff = Math.max(diff, Math.abs(tl.x[g] - (tp ? tp.x[a] : 0))); });
      base.methodDifference = diff;
      base.solveMethod = 'gauss-trace';
      if (free.length > 0 && free.length <= INVERSE_MAX) base.Kinv = invert(partition.Kff);
    }
  } else {
    // large model: banded Cholesky on the Logan-modified system (still symmetric positive definite)
    const Kl = new BandedSym(ndof, hb);
    for (let i = 0; i < ndof; i++) for (let j = i; j <= Math.min(ndof - 1, i + hb); j++) {
      const v = isFixed[i] || isFixed[j] ? (i === j ? 1 : 0) : K.get(i, j);
      if (v !== 0) Kl.add(i, j, v);
    }
    const r = choleskyBandedSolve(Kl, rhsAll);
    if ('failedAt' in r) failure = singularMsg;
    else {
      for (let i = 0; i < ndof; i++) T[i] = r.x[i];
      base.solutions.logan = { method: 'logan', trace: null, size: ndof, x: r.x };
      base.solveMethod = 'banded-cholesky';
    }
  }
  if (failure) { base.failure = failure; return base; }
  base.solved = true;
  base.T = T;

  // ---- reactions at prescribed nodes (from the ORIGINAL equations, row i of K T = F)
  base.reactions = fixed.map((f): Reaction => {
    const terms: Reaction['terms'] = [];
    let s = 0;
    for (let j = Math.max(0, f.dof - hb); j <= Math.min(ndof - 1, f.dof + hb); j++) {
      const kij = K.get(f.dof, j);
      if (kij !== 0) { terms.push({ col: j, k: kij, T: T[j] }); s += kij * T[j]; }
    }
    return { dof: f.dof, value: s - F[f.dof], terms, F: F[f.dof] };
  });

  // ---- gradients, fluxes, convective losses, energy balance
  const convItems: Balance['convItems'] = [];
  const results: ElementResult[] = elements.map((el): ElementResult => {
    const tl = el.ids.map(d => T[d]);
    if (el.dim === '1D') {
      const g = el.B[0] * tl[0] + el.B[1] * tl[1];
      const q = -el.k_xx * g;
      if (el.lateralActive) convItems.push({ label: `lateral convection, element ${el.e}`, value: el.h * el.P * el.L * ((tl[0] + tl[1]) / 2 - el.Tinf) });
      for (const en of el.ends) if (en.conv) convItems.push({ label: `free-end convection, node ${en.node}`, value: en.conv.h * el.A * (T[en.node - 1] - en.conv.Tinf) });
      return { e: el.e, dim: '1D', tLocal: tl, grad: [g], flux: [q], mag: q * el.A };
    }
    const g = [0, 1].map(r => el.B.get(r, 0) * tl[0] + el.B.get(r, 1) * tl[1] + el.B.get(r, 2) * tl[2]);
    const q = [-(el.kxx * g[0]), -(el.kyy * g[1])];
    for (const ed of el.edges) if (ed.kind === 'conv') {
      const Tavg = (T[ed.nodes[0] - 1] + T[ed.nodes[1] - 1]) / 2;
      convItems.push({ label: `edge convection ${ed.nodes[0]}–${ed.nodes[1]}, element ${el.e}`, value: (ed.h ?? 0) * ed.t * ed.Ls * (Tavg - (ed.Tinf ?? 0)) });
    }
    return { e: el.e, dim: '2D', tLocal: tl, grad: g, flux: q, mag: Math.hypot(q[0], q[1]), angleDeg: (Math.atan2(q[1], q[0]) * 180) / Math.PI };
  });
  base.results = results;
  const sum = (f: (t: LoadTerm) => boolean) => allTerms.filter(f).reduce((s, t) => s + t.values.reduce((a, b) => a + b, 0), 0);
  const generation = sum(t => t.kind === 'generation'), fluxIn = sum(t => isFlux(t.kind)), pointIn = sum(t => t.kind === 'point');
  const convOut = convItems.reduce((s, c) => s + c.value, 0);
  const fixedIn = base.reactions.reduce((s, r) => s + Math.max(r.value, 0), 0);
  const fixedOut = base.reactions.reduce((s, r) => s + Math.max(-r.value, 0), 0);
  const totalIn = generation + fluxIn + pointIn + fixedIn, totalOut = convOut + fixedOut;
  const residual = totalIn - totalOut;
  const scale = Math.max(...[generation, fluxIn, pointIn, fixedIn, convOut, fixedOut, ...convItems.map(c => c.value)].map(Math.abs), 1e-300);
  const inItems = allTerms.filter(t => t.kind === 'generation' || isFlux(t.kind) || t.kind === 'point')
    .map(t => ({ label: t.label, value: t.values.reduce((a, b) => a + b, 0) }));
  base.balance = {
    generation, fluxIn, pointIn, fixedIn, convOut, fixedOut, totalIn, totalOut, residual, convItems, inItems,
    relResidual: Math.abs(residual) / scale,
  };
  return base;
}

function denseFromBand(K: BandedSym): Matrix {
  const M = new Matrix(K.n, K.n);
  for (let i = 0; i < K.n; i++) for (let j = i; j <= Math.min(K.n - 1, i + K.hb); j++) { const v = K.get(i, j); M.set(i, j, v); M.set(j, i, v); }
  return M;
}
