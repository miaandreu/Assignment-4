/** Small dense matrix (row-major Float64Array). Kept deliberately simple so every number can be shown on screen. */
export class Matrix {
  readonly data: Float64Array;
  constructor(readonly rows: number, readonly cols: number, data?: Float64Array) {
    this.data = data ?? new Float64Array(rows * cols);
  }
  static zeros(r: number, c: number) { return new Matrix(r, c); }
  static fromRows(rows: number[][]): Matrix {
    const m = new Matrix(rows.length, rows.length ? rows[0].length : 0);
    rows.forEach((r, i) => r.forEach((v, j) => (m.data[i * m.cols + j] = v)));
    return m;
  }
  get(i: number, j: number) { return this.data[i * this.cols + j]; }
  set(i: number, j: number, v: number) { this.data[i * this.cols + j] = v; }
  add(i: number, j: number, v: number) { this.data[i * this.cols + j] += v; }
  clone() { return new Matrix(this.rows, this.cols, this.data.slice()); }
  T(): Matrix {
    const t = new Matrix(this.cols, this.rows);
    for (let i = 0; i < this.rows; i++) for (let j = 0; j < this.cols; j++) t.data[j * this.rows + i] = this.data[i * this.cols + j];
    return t;
  }
  mul(o: Matrix): Matrix {
    if (this.cols !== o.rows) throw new Error(`Matrix size mismatch ${this.rows}x${this.cols} * ${o.rows}x${o.cols}`);
    const r = new Matrix(this.rows, o.cols);
    for (let i = 0; i < this.rows; i++)
      for (let k = 0; k < this.cols; k++) {
        const a = this.data[i * this.cols + k];
        if (a === 0) continue;
        for (let j = 0; j < o.cols; j++) r.data[i * o.cols + j] += a * o.data[k * o.cols + j];
      }
    return r;
  }
  scale(s: number): Matrix { const r = this.clone(); for (let i = 0; i < r.data.length; i++) r.data[i] *= s; return r; }
  mulVec(v: ArrayLike<number>): number[] {
    const out = new Array<number>(this.rows).fill(0);
    for (let i = 0; i < this.rows; i++) { let s = 0; for (let j = 0; j < this.cols; j++) s += this.data[i * this.cols + j] * v[j]; out[i] = s; }
    return out;
  }
  toRows(): number[][] {
    const out: number[][] = [];
    for (let i = 0; i < this.rows; i++) out.push(Array.from(this.data.subarray(i * this.cols, (i + 1) * this.cols)));
    return out;
  }
  maxAbs(): number { let m = 0; for (const v of this.data) m = Math.max(m, Math.abs(v)); return m; }
  /** Largest |a_ij - a_ji| relative to the largest entry. */
  asymmetry(): number {
    let d = 0;
    for (let i = 0; i < this.rows; i++) for (let j = 0; j < i; j++) d = Math.max(d, Math.abs(this.get(i, j) - this.get(j, i)));
    return d / (this.maxAbs() || 1);
  }
}

/** Numerical rank by Gaussian elimination with full pivoting; tol is relative to the largest entry. */
export function rank(M: Matrix, relTol = 1e-9): number {
  const A = M.clone();
  const scale = A.maxAbs() || 1;
  let r = 0;
  const used = new Array(A.rows).fill(false);
  for (let c = 0; c < A.cols; c++) {
    let best = -1, bv = relTol * scale;
    for (let i = 0; i < A.rows; i++) if (!used[i] && Math.abs(A.get(i, c)) > bv) { bv = Math.abs(A.get(i, c)); best = i; }
    if (best < 0) continue;
    used[best] = true; r++;
    for (let i = 0; i < A.rows; i++) {
      if (i === best) continue;
      const f = A.get(i, c) / A.get(best, c);
      if (f !== 0) for (let j = c; j < A.cols; j++) A.add(i, j, -f * A.get(best, j));
    }
  }
  return r;
}
