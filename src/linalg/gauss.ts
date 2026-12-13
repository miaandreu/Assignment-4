import { Matrix } from './matrix';

/** One column of forward elimination, recorded so the UI can replay it like a hand calculation. */
export interface GaussColumnStep {
  k: number;
  pivotRow: number;
  swappedWith: number | null; // row exchanged into position k (partial pivoting), or null
  pivot: number;
  ops: { row: number; factor: number }[]; // R_row <- R_row - factor * R_k
  aug?: number[][]; // [A | b] after this column (only kept for small systems)
}
export interface GaussBackStep { row: number; diag: number; rhs: number; terms: { col: number; coef: number; x: number }[]; x: number }
export interface GaussTrace {
  n: number;
  columns: GaussColumnStep[];
  back: GaussBackStep[];
  x: number[];
  singularAtColumn: number | null;
  augStart?: number[][];
}

/** Gaussian elimination with partial pivoting; records every row operation. Snapshots only when n <= snapshotMax. */
export function gaussSolve(A0: Matrix, b0: ArrayLike<number>, snapshotMax = 12, relTol = 1e-12): GaussTrace {
  const n = A0.rows;
  const A = A0.clone();
  const b = Array.from(b0);
  const scale = A.maxAbs() || 1;
  const trace: GaussTrace = { n, columns: [], back: [], x: new Array(n).fill(0), singularAtColumn: null };
  const snap = n <= snapshotMax;
  const aug = () => { const o: number[][] = []; for (let i = 0; i < n; i++) { const r = Array.from(A.data.subarray(i * n, (i + 1) * n)); r.push(b[i]); o.push(r); } return o; };
  if (snap) trace.augStart = aug();
  for (let k = 0; k < n; k++) {
    let p = k, pv = Math.abs(A.get(k, k));
    for (let i = k + 1; i < n; i++) if (Math.abs(A.get(i, k)) > pv) { pv = Math.abs(A.get(i, k)); p = i; }
    if (pv <= relTol * scale) { trace.singularAtColumn = k; return trace; }
    let swapped: number | null = null;
    if (p !== k) {
      for (let j = 0; j < n; j++) { const t = A.get(k, j); A.set(k, j, A.get(p, j)); A.set(p, j, t); }
      [b[k], b[p]] = [b[p], b[k]];
      swapped = p;
    }
    const step: GaussColumnStep = { k, pivotRow: k, swappedWith: swapped, pivot: A.get(k, k), ops: [] };
    for (let i = k + 1; i < n; i++) {
      const aik = A.get(i, k);
      if (aik === 0) continue;
      const f = aik / A.get(k, k);
      for (let j = k; j < n; j++) A.add(i, j, -f * A.get(k, j));
      b[i] -= f * b[k];
      step.ops.push({ row: i, factor: f });
    }
    if (snap) step.aug = aug();
    trace.columns.push(step);
  }
  const x = trace.x;
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    const terms: GaussBackStep['terms'] = [];
    for (let j = i + 1; j < n; j++) { if (A.get(i, j) !== 0) terms.push({ col: j, coef: A.get(i, j), x: x[j] }); s -= A.get(i, j) * x[j]; }
    x[i] = s / A.get(i, i);
    trace.back.push({ row: i, diag: A.get(i, i), rhs: b[i], terms, x: x[i] });
  }
  return trace;
}

/** Explicit inverse (Gauss-Jordan, partial pivoting) for the textbook {d} = [K]^-1 {F} view. Returns null if singular. */
export function invert(A0: Matrix): Matrix | null {
  const n = A0.rows;
  const A = A0.clone();
  const I = new Matrix(n, n);
  for (let i = 0; i < n; i++) I.set(i, i, 1);
  const scale = A.maxAbs() || 1;
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(A.get(i, k)) > Math.abs(A.get(p, k))) p = i;
    if (Math.abs(A.get(p, k)) <= 1e-12 * scale) return null;
    if (p !== k) for (let j = 0; j < n; j++) { for (const M of [A, I]) { const t = M.get(k, j); M.set(k, j, M.get(p, j)); M.set(p, j, t); } }
    const d = A.get(k, k);
    for (let j = 0; j < n; j++) { A.set(k, j, A.get(k, j) / d); I.set(k, j, I.get(k, j) / d); }
    for (let i = 0; i < n; i++) {
      if (i === k) continue;
      const f = A.get(i, k);
      if (f === 0) continue;
      for (let j = 0; j < n; j++) { A.add(i, j, -f * A.get(k, j)); I.add(i, j, -f * I.get(k, j)); }
    }
  }
  return I;
}
