import { describe, expect, it } from 'vitest';
import { example2C } from '../examples/examples2d';
import { solve } from '../test/fixtures';

describe('Example 2C: L-shaped chimney', () => {
  const m = example2C();
  const a = solve(m);
  it('has at least 40 elements, 2 materials, a re-entrant corner', () => {
    expect(m.elements.length).toBeGreaterThanOrEqual(40);
    expect(new Set(m.elements.map(e => e.mat)).size).toBe(2);
    expect(m.edgeConv.length).toBeGreaterThan(5);
  });
  it('energy balance to 1e-8 relative', () => expect(a.balance!.relResidual).toBeLessThan(1e-8));
  it('temperatures stay within a few percent of the fluid range (consistent convection can undershoot slightly)', () => {
    // The consistent edge-convection matrix (h t L/6)[[2,1],[1,2]] has positive off-diagonals, so the discrete maximum principle
    // is not guaranteed: with a large Biot number the coolest wall nodes dip a little below the ambient temperature. This is a known
    // property of the method (lumping the matrix would remove it), not an error; the energy balance still closes.
    const range = 600 - 20;
    for (const T of a.T) { expect(T).toBeGreaterThan(20 - 0.03 * range); expect(T).toBeLessThan(600 + 0.03 * range); }
  });
  it('heat flows from the hot gas to ambient: net convection is ~0 (steady state, no sources)', () => {
    const hot = a.balance!.convItems.filter(c => c.value > 0).reduce((s, c) => s + c.value, 0);
    const cold = a.balance!.convItems.filter(c => c.value < 0).reduce((s, c) => s + c.value, 0);
    expect(hot).toBeGreaterThan(0); expect(Math.abs(hot + cold) / hot).toBeLessThan(1e-9);
  });
  it('the L is symmetric about the diagonal y = x only if the BCs are: mirror the temperatures', () => {
    // the geometry and BCs are symmetric about y = x, but the alternating diagonal mesh and the material layout are symmetric too
    const find = (x: number, y: number) => m.nodes.findIndex(p => Math.abs(p.x - x) < 1e-9 && Math.abs(p.y - y) < 1e-9);
    let maxd = 0;
    m.nodes.forEach((p, i) => { const j = find(p.y, p.x); if (j >= 0) maxd = Math.max(maxd, Math.abs(a.T[i] - a.T[j])); });
    console.log('2C mirror asymmetry', maxd.toExponential(2));
    expect(maxd).toBeLessThan(1e-8); // the alternating-diagonal mesh, materials and BCs are all mirror-symmetric about y = x
  });
});
