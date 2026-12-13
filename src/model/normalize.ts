import { triGeom } from './geometry';
import type { Model1D, Model2D, ThermalModel } from './types';

export interface Notice { message: string }

/**
 * Node-order normalisation. Logan's formulas want x_i < x_j (1D) and counterclockwise i, j, m (2D).
 * Input in the other order is fixed here, with a notice, so every later stage can assume the textbook convention.
 * Pure: returns a new model and never mutates its argument. Degenerate triangles are left alone for validation.
 */
export function normalize(m: ThermalModel): { model: ThermalModel; notices: Notice[] } {
  const notices: Notice[] = [];
  if (m.dim === '1D') {
    const elements = m.elements.map((e, i) => {
      const [a, b] = e.nodes;
      const xa = m.nodes[a - 1], xb = m.nodes[b - 1];
      if (xa !== undefined && xb !== undefined && xb < xa) {
        notices.push({ message: `Element ${i + 1} was entered as nodes (${a}, ${b}) with x decreasing, so it was reordered to (${b}, ${a}) to make L = x_j − x_i positive.` });
        return { ...e, nodes: [b, a] as [number, number] };
      }
      return e;
    });
    const model: Model1D = { ...m, elements };
    return { model, notices };
  }
  const elements = m.elements.map((e, i) => {
    const [a, b, c] = e.nodes;
    if (e.nodes.some(n => !m.nodes[n - 1])) return e;
    const g = triGeom(m, e.nodes);
    if (g.A2 < 0) {
      notices.push({ message: `Element ${i + 1} was entered clockwise (${a}, ${b}, ${c}); nodes j and m were swapped to (${a}, ${c}, ${b}) so that 2A is positive (counterclockwise).` });
      return { ...e, nodes: [a, c, b] as [number, number, number] };
    }
    return e;
  });
  const model: Model2D = { ...m, elements };
  return { model, notices };
}
