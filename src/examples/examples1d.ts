import { generateRod } from '../model/generate';
import { emptyModel1D, type Model1D } from '../model/types';

/** Logan Example 13.1: 40 in rod, 4 elements, insulated sides, T1 = 100 F, convection at the right end. Btu, h, in, F. */
export function example1A(): Model1D {
  const rod = generateRod({ x0: 0, length: 40, n: 4, props: { k: 20 / 12, A: Math.PI, P: 0 } });
  return {
    ...emptyModel1D(), name: 'Example 1A: Logan Ex. 13.1 (rod, end convection)', units: 'Btu-h-in-F', ...rod,
    prescribed: [{ node: 1, T: 100 }], endConv: [{ node: 5, h: 10 / 144, Tinf: 10 }],
  };
}
/** Logan Example 13.2: 9 in fin, radius 2 in, lateral + end convection, T1 = 200 F. Btu, h, in, F. */
export function example1B(): Model1D {
  const rod = generateRod({ x0: 0, length: 9, n: 3, props: { k: 3, A: 4 * Math.PI, P: 4 * Math.PI, h: 1, Tinf: 0 } });
  return {
    ...emptyModel1D(), name: 'Example 1B: Logan Ex. 13.2 (fin: lateral + end convection)', units: 'Btu-h-in-F', ...rod,
    prescribed: [{ node: 1, T: 200 }], endConv: [{ node: 4, h: 1, Tinf: 0 }], analytic: 'fin',
  };
}
/** Furnace wall (test case 2) as a 1D composite wall per unit area, no prescribed temperatures. Btu, s, ft, F. */
export function example1C(elemsPerLayer = 2): Model1D {
  const Li = 9 / 12, Lo = 5 / 12;
  const inner = generateRod({ x0: 0, length: Li, n: elemsPerLayer, props: { k: 2.222e-4, A: 1, P: 0 } });
  const outer = generateRod({ x0: Li, length: Lo, n: elemsPerLayer, props: { k: 2.778e-5, A: 1, P: 0 } });
  const shift = inner.nodes.length - 1;
  const nodes = [...inner.nodes, ...outer.nodes.slice(1)];
  const elements = [...inner.elements, ...outer.elements.map(e => ({ ...e, nodes: [e.nodes[0] + shift, e.nodes[1] + shift] as [number, number] }))];
  return {
    ...emptyModel1D(), name: 'Example 1C: furnace wall (1D composite, convection only)', units: 'Btu-s-ft-F', nodes, elements,
    endConv: [{ node: 1, h: 3.333e-3, Tinf: 3000 }, { node: nodes.length, h: 5.556e-4, Tinf: 80 }],
  };
}
/** Plane wall with uniform heat generation, both faces at 50 C. SI. */
export function example1D(): Model1D {
  const rod = generateRod({ x0: 0, length: 0.1, n: 4, props: { k: 20, A: 1, P: 0, Q: 1e6 } });
  return { ...emptyModel1D(), name: 'Example 1D: plane wall with heat generation', units: 'SI', ...rod, prescribed: [{ node: 1, T: 50 }, { node: 5, T: 50 }], analytic: 'wallGen' };
}
/** Variant of 1D: the right end carries a specified flux q* = -2e4 W/m2 INTO the body (i.e. 2e4 W/m2 leaves). */
export function example1Dflux(): Model1D {
  const m = example1D();
  return { ...m, name: 'Example 1D (variant): generation + specified end flux', prescribed: [{ node: 1, T: 50 }], endFlux: [{ node: 5, q: -2e4 }], analytic: 'none' };
}
