/**
 * Symmetric banded storage (upper band). Used for big meshes so a 1,600-element model solves in milliseconds.
 * Entry (i,j), j >= i, lives at data[i*(hb+1) + (j-i)].
 */
export class BandedSym {
  readonly data: Float64Array;
  constructor(readonly n: number, readonly hb: number) { this.data = new Float64Array(n * (hb + 1)); }
  get(i: number, j: number): number {
    if (j < i) [i, j] = [j, i];
    return j - i > this.hb ? 0 : this.data[i * (this.hb + 1) + (j - i)];
  }
  add(i: number, j: number, v: number) {
    if (j < i) [i, j] = [j, i];
    if (j - i > this.hb) throw new Error('entry outside band');
    this.data[i * (this.hb + 1) + (j - i)] += v;
  }
  /** (K d)_i using the symmetric band. */
  rowDot(i: number, d: ArrayLike<number>): number {
    let s = 0;
    const lo = Math.max(0, i - this.hb), hi = Math.min(this.n - 1, i + this.hb);
    for (let j = lo; j <= hi; j++) s += this.get(i, j) * d[j];
    return s;
  }
  maxDiag(): number { let m = 0; for (let i = 0; i < this.n; i++) m = Math.max(m, Math.abs(this.get(i, i))); return m; }
}

/** Banded Cholesky K = L L^T and solve. Returns null (with the failing index) if K is not positive definite. */
export function choleskyBandedSolve(K: BandedSym, b: ArrayLike<number>, relTol = 1e-11): { x: number[] } | { failedAt: number } {
  const { n, hb } = K;
  const w = hb + 1;
  // L stored by row: L[i][j], j in [i-hb, i]  -> store at L[i*w + (hb - (i-j))]
  const L = new Float64Array(n * w);
  const scale = K.maxDiag() || 1;
  for (let i = 0; i < n; i++) {
    const j0 = Math.max(0, i - hb);
    for (let j = j0; j <= i; j++) {
      let s = K.get(i, j);
      const k0 = Math.max(j0, j - hb);
      for (let k = k0; k < j; k++) s -= L[i * w + hb - (i - k)] * L[j * w + hb - (j - k)];
      if (j === i) {
        if (s <= relTol * scale) return { failedAt: i };
        L[i * w + hb] = Math.sqrt(s);
      } else L[i * w + hb - (i - j)] = s / L[j * w + hb];
    }
  }
  const y = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let s = b[i];
    for (let k = Math.max(0, i - hb); k < i; k++) s -= L[i * w + hb - (i - k)] * y[k];
    y[i] = s / L[i * w + hb];
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k <= Math.min(n - 1, i + hb); k++) s -= L[k * w + hb - (k - i)] * x[k];
    x[i] = s / L[i * w + hb];
  }
  return { x };
}
