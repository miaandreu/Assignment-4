import { boundaryEdges, generateRect, type Diagonal } from '../model/generate2d';
import { emptyModel2D, type Model2D } from '../model/types';

/** The main 2D demo: plate with generation, edge flux, convection and prescribed T (small enough to follow by hand). SI. */
export function example2B(): Model2D {
  return {
    ...emptyModel2D(), name: 'Example 2B: plate with generation, edge flux, convection, prescribed T', units: 'SI', t: 0.005, Q: 2e6,
    materials: [{ name: 'Plate', kxx: 25, kyy: 25 }],
    nodes: [{ x: 0, y: 0 }, { x: 0.02, y: 0 }, { x: 0.04, y: 0 }, { x: 0, y: 0.02 }, { x: 0.02, y: 0.02 }, { x: 0.04, y: 0.02 }],
    elements: [{ nodes: [1, 2, 5], mat: 0 }, { nodes: [1, 5, 4], mat: 0 }, { nodes: [2, 3, 6], mat: 0 }, { nodes: [2, 6, 5], mat: 0 }],
    prescribed: [{ node: 1, T: 50 }, { node: 4, T: 50 }],
    edgeFlux: [{ n1: 1, n2: 2, q: 1e4 }, { n1: 2, n2: 3, q: 1e4 }],
    edgeConv: [{ n1: 3, n2: 6, h: 100, Tinf: 20 }],
  };
}

/** Refined 2B: the same plate with 4 x 2 cells (15 nodes). */
export function example2Brefined(nx = 4, ny = 2, diagonal: Diagonal = '/'): Model2D {
  const mesh = generateRect({ x0: 0, y0: 0, Lx: 0.04, Ly: 0.02, nx, ny, diagonal });
  const { id } = mesh;
  const prescribed = [], edgeFlux = [], edgeConv = [];
  for (let j = 0; j <= ny; j++) prescribed.push({ node: id(0, j), T: 50 });
  for (let i = 0; i < nx; i++) edgeFlux.push({ n1: id(i, 0), n2: id(i + 1, 0), q: 1e4 });
  for (let j = 0; j < ny; j++) edgeConv.push({ n1: id(nx, j), n2: id(nx, j + 1), h: 100, Tinf: 20 });
  return {
    ...emptyModel2D(), name: `Example 2B refined (${nx}×${ny} cells)`, units: 'SI', t: 0.005, Q: 2e6,
    materials: [{ name: 'Plate', kxx: 25, kyy: 25 }], nodes: mesh.nodes, elements: mesh.elements, prescribed, edgeFlux, edgeConv,
  };
}

/** Furnace wall (test case 2) as a 2D strip: firebrick for x < 0.75 ft, insulating brick beyond. Btu, s, ft, F. */
export function example2A(): Model2D {
  const xs = [0, 0.25, 0.5, 0.75, 0.75 + 5 / 24, 0.75 + 5 / 12];
  const mesh = generateRect({ x0: 0, y0: 0, Lx: 0, Ly: 1, nx: 5, ny: 2, diagonal: 'alternating', xs, ys: [0, 0.5, 1] }, xc => (xc < 0.75 ? 0 : 1));
  const { id } = mesh;
  const nx = xs.length - 1, ny = 2;
  const edgeConv = [];
  for (let j = 0; j < ny; j++) edgeConv.push({ n1: id(0, j), n2: id(0, j + 1), h: 3.333e-3, Tinf: 3000 });
  for (let j = 0; j < ny; j++) edgeConv.push({ n1: id(nx, j), n2: id(nx, j + 1), h: 5.556e-4, Tinf: 80 });
  return {
    ...emptyModel2D(), name: 'Example 2A: furnace wall as a 2D strip (two materials)', units: 'Btu-s-ft-F', t: 1, Q: 0,
    materials: [{ name: 'Firebrick', kxx: 2.222e-4, kyy: 2.222e-4 }, { name: 'Insulating brick', kxx: 2.778e-5, kyy: 2.778e-5 }],
    nodes: mesh.nodes, elements: mesh.elements, edgeConv,
  };
}

/**
 * Example 2C: L-shaped chimney section (non-rectangular), two materials (brick liner + insulation), mixed convection edges.
 * The L is a 6 x 6 square with the upper-right 3 x 3 corner removed; inner (hot) boundary convects to the flue gas, the
 * outer boundary to ambient, and two symmetric-looking sides are insulated. SI units.
 */
export function example2C(): Model2D {
  const nx = 6, ny = 6;
  const mesh = generateRect({ x0: 0, y0: 0, Lx: 0.6, Ly: 0.6, nx, ny, diagonal: 'alternating' });
  const keep = mesh.elements.map(el => {
    const c = el.nodes.reduce((a, n) => ({ x: a.x + mesh.nodes[n - 1].x / 3, y: a.y + mesh.nodes[n - 1].y / 3 }), { x: 0, y: 0 });
    return !(c.x > 0.3 && c.y > 0.3);
  });
  const used = new Set<number>();
  mesh.elements.forEach((el, i) => { if (keep[i]) el.nodes.forEach(n => used.add(n)); });
  const remap = new Map<number, number>(); const nodes: Model2D['nodes'] = [];
  mesh.nodes.forEach((p, i) => { if (used.has(i + 1)) { nodes.push(p); remap.set(i + 1, nodes.length); } });
  const elements = mesh.elements.filter((_, i) => keep[i]).map(el => {
    const c = el.nodes.reduce((a, n) => ({ x: a.x + mesh.nodes[n - 1].x / 3, y: a.y + mesh.nodes[n - 1].y / 3 }), { x: 0, y: 0 });
    // outer layer (x or y beyond 0.5 from the inner corner region) is the insulation: material 2
    const outer = c.x < 0.1 || c.y < 0.1;
    return { nodes: el.nodes.map(n => remap.get(n)!) as [number, number, number], mat: outer ? 1 : 0 };
  });
  const m: Model2D = {
    ...emptyModel2D(), name: 'Example 2C: L-shaped chimney section (2 materials, mixed convection)', units: 'SI', t: 1, Q: 0,
    materials: [{ name: 'Brick liner', kxx: 1.0, kyy: 1.0 }, { name: 'Insulation', kxx: 0.15, kyy: 0.15 }], nodes, elements,
  };
  const at = (x: number, y: number) => nodes.findIndex(p => Math.abs(p.x - x) < 1e-9 && Math.abs(p.y - y) < 1e-9) + 1;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  for (const [n1, n2] of boundaryEdges(elements)) {
    const A = nodes[n1 - 1], B = nodes[n2 - 1];
    if ((near(A.x, 0.3) && near(B.x, 0.3)) || (near(A.y, 0.3) && near(B.y, 0.3) && A.x >= 0.3 - 1e-9)) m.edgeConv.push({ n1, n2, h: 25, Tinf: 600 });       // inner re-entrant faces: hot gas
    else if (near(A.x, 0) && near(B.x, 0)) m.edgeConv.push({ n1, n2, h: 8, Tinf: 20 });                                                                    // outer left face: ambient
    else if (near(A.y, 0) && near(B.y, 0)) m.edgeConv.push({ n1, n2, h: 8, Tinf: 20 });                                                                    // outer bottom face: ambient
  }
  void at;
  return m;
}
