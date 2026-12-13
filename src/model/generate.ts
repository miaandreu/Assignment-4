import { newElement1D, type Element1D, type Model1D } from './types';

export interface RodParams {
  x0: number;
  length: number;
  n: number;
  /** per-element properties shared by all generated elements */
  props: Partial<Omit<Element1D, 'nodes'>>;
}
/** Uniform rod generator (a helper, not a limit: the result is an ordinary editable list of nodes and elements). */
export function generateRod(p: RodParams): Pick<Model1D, 'nodes' | 'elements'> {
  const n = Math.max(1, Math.floor(p.n));
  const nodes = Array.from({ length: n + 1 }, (_, i) => p.x0 + (p.length * i) / n);
  const elements = Array.from({ length: n }, (_, i) => newElement1D([i + 1, i + 2], p.props));
  return { nodes, elements };
}
