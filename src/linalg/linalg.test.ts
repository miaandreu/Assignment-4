import { describe, expect, it } from 'vitest';
import { BandedSym, choleskyBandedSolve, gaussSolve, invert, Matrix, rank } from './index';

const A = Matrix.fromRows([[4, 1, 0], [1, 3, 1], [0, 1, 2]]);
describe('linalg', () => {
  it('multiplies and transposes', () => {
    const B = Matrix.fromRows([[1, 2, 3], [4, 5, 6]]);
    expect(B.T().mul(B).get(2, 2)).toBe(45);
    expect(A.asymmetry()).toBe(0);
  });
  it('gauss solves and records every row operation', () => {
    const t = gaussSolve(A, [1, 2, 3]);
    expect(A.mulVec(t.x)).toEqual([1, 2, 3].map((v) => expect.closeTo(v, 12)));
    expect(t.columns).toHaveLength(3);
    expect(t.columns[0].ops).toEqual([{ row: 1, factor: 0.25 }]);
    expect(t.columns[0].aug).toBeDefined();
    expect(t.back).toHaveLength(3);
  });
  it('partial pivoting swaps rows', () => {
    const t = gaussSolve(Matrix.fromRows([[0, 1], [2, 0]]), [1, 4]);
    expect(t.columns[0].swappedWith).toBe(1);
    expect(t.x).toEqual([2, 1]);
  });
  it('reports a singular matrix', () => {
    expect(gaussSolve(Matrix.fromRows([[1, 1], [1, 1]]), [1, 1]).singularAtColumn).toBe(1);
    expect(invert(Matrix.fromRows([[1, 1], [1, 1]]))).toBeNull();
  });
  it('inverts', () => {
    const I = A.mul(invert(A)!);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(I.get(i, j)).toBeCloseTo(i === j ? 1 : 0, 12);
  });
  it('rank', () => {
    expect(rank(Matrix.fromRows([[1, 2], [2, 4]]))).toBe(1);
    expect(rank(A)).toBe(3);
  });
  it('banded Cholesky matches dense Gauss', () => {
    const n = 30, hb = 3, K = new BandedSym(n, hb), D = new Matrix(n, n);
    for (let i = 0; i < n; i++) for (let j = i; j <= Math.min(n - 1, i + hb); j++) {
      const v = i === j ? 10 : 1 / (1 + j - i);
      K.add(i, j, v); D.set(i, j, v); D.set(j, i, v);
    }
    const b = Array.from({ length: n }, (_, i) => Math.sin(i));
    const r = choleskyBandedSolve(K, b);
    const g = gaussSolve(D, b);
    expect('x' in r).toBe(true);
    if ('x' in r) r.x.forEach((v, i) => expect(v).toBeCloseTo(g.x[i], 10));
  });
  it('banded Cholesky flags a singular matrix', () => {
    const K = new BandedSym(2, 1);
    K.add(0, 0, 1); K.add(0, 1, 1); K.add(1, 1, 1);
    expect('failedAt' in choleskyBandedSolve(K, [1, 1])).toBe(true);
  });
});
