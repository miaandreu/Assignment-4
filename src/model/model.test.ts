import { describe, expect, it } from 'vitest';
import { normalize } from './normalize';
import { circleSection, rectSection } from './section';
import { modelFromHash, modelToHash, modelToJSON, parseModel, parseTable } from './serialize';
import { emptyModel1D, emptyModel2D, newElement1D, type Model1D, type Model2D } from './types';
import { UNIT_INFO, hLooksWrong, inchesToFeet, kLooksWrong } from './units';
import { analyzeComponents, hasErrors, validate } from './validate';
import { findEdge, triGeom } from './geometry';

const rod = (over: Partial<Model1D> = {}): Model1D => ({
  ...emptyModel1D(), nodes: [0, 1, 2],
  elements: [newElement1D([1, 2], { k: 10 }), newElement1D([2, 3], { k: 10 })],
  prescribed: [{ node: 1, T: 100 }], ...over,
});
const plate = (over: Partial<Model2D> = {}): Model2D => ({
  ...emptyModel2D(), nodes: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
  elements: [{ nodes: [1, 2, 3], mat: 0 }, { nodes: [1, 3, 4], mat: 0 }],
  prescribed: [{ node: 1, T: 0 }], ...over,
});
const codes = (m: Model1D | Model2D) => validate(m).map(i => i.code);

describe('validation (1D)', () => {
  it('accepts a good rod', () => expect(hasErrors(validate(rod()))).toBe(false));
  it('rejects k <= 0, A <= 0, h < 0, P < 0', () => {
    const m = rod();
    m.elements[0] = newElement1D([1, 2], { k: 0, A: -1, h: -2, P: -1 });
    const c = codes(m);
    for (const k of ['bad-k', 'bad-A', 'bad-h', 'bad-P']) expect(c).toContain(k);
  });
  it('zero-length element and unused node', () => {
    expect(codes(rod({ nodes: [0, 0, 2] }))).toContain('zero-length');
    expect(codes(rod({ nodes: [0, 1, 2, 3] }))).toContain('unused-node');
  });
  it('two different prescribed T on one node is an error; same T is a warning', () => {
    expect(codes(rod({ prescribed: [{ node: 1, T: 1 }, { node: 1, T: 2 }] }))).toContain('conflicting-T');
    const w = validate(rod({ prescribed: [{ node: 1, T: 1 }, { node: 1, T: 1 }] }));
    expect(w.find(i => i.code === 'duplicate-T')?.severity).toBe('warning');
    expect(hasErrors(w)).toBe(false);
  });
  it('prescribed T + end convection on the same node: allowed, "prescribed wins" explained', () => {
    const v = validate(rod({ endConv: [{ node: 1, h: 5, Tinf: 20 }] }));
    const i = v.find(x => x.code === 'presc-wins');
    expect(i?.severity).toBe('info');
    expect(i?.message).toMatch(/prescribed value wins/);
    expect(hasErrors(v)).toBe(false);
  });
  it('end conditions need a free end', () => {
    expect(codes(rod({ endConv: [{ node: 2, h: 1, Tinf: 0 }] }))).toContain('end-not-free');
    expect(codes(rod({ endConv: [{ node: 3, h: 1, Tinf: 0 }] }))).not.toContain('end-not-free');
  });
  it('lateral inputs ignored when P = 0', () => {
    const m = rod(); m.elements[0].h = 5;
    expect(codes(m)).toContain('lateral-ignored');
  });
  it('no prescribed T and no convection: singular, explained in words', () => {
    const v = validate(rod({ prescribed: [] }));
    const s = v.find(i => i.code === 'singular')!;
    expect(s.severity).toBe('error');
    expect(s.message).toMatch(/additive constant/);
    expect(s.message).toMatch(/zero-energy mode/);
  });
  it('no BC and net heat in != 0: no steady state', () => {
    const m = rod({ prescribed: [], pointHeat: [{ node: 3, q: 50 }] });
    expect(validate(m).find(i => i.code === 'singular')!.message).toMatch(/no steady state/);
  });
  it('convection alone makes the model solvable', () => {
    const m = rod({ prescribed: [], endConv: [{ node: 1, h: 3, Tinf: 10 }] });
    expect(hasErrors(validate(m))).toBe(false);
    const m2 = rod({ prescribed: [] }); m2.elements[0] = newElement1D([1, 2], { k: 10, P: 1, h: 2 });
    expect(hasErrors(validate(m2))).toBe(false);
  });
  it('disconnected island without a BC lists its nodes', () => {
    const m = rod({ nodes: [0, 1, 2, 5, 6], elements: [newElement1D([1, 2]), newElement1D([2, 3]), newElement1D([4, 5])] });
    const s = validate(m).find(i => i.code === 'singular')!;
    expect(s.message).toMatch(/nodes 4, 5/);
    expect(s.message).toMatch(/disconnected/);
    expect(analyzeComponents(m).map(c => c.anchored)).toEqual([true, false]);
  });
  it('unit plausibility warnings', () => {
    const m = rod({ units: 'Btu-h-ft-F' }); m.elements[0].k = 1e5;
    expect(codes(m)).toContain('k-units');
    expect(kLooksWrong('SI', 20)).toBe(false);
    expect(kLooksWrong('Btu-s-ft-F', 2.2e-4)).toBe(false);
    expect(hLooksWrong('Btu-s-ft-F', 3.333e-3)).toBe(false);
    expect(hLooksWrong('SI', 1e9)).toBe(true);
    expect(inchesToFeet(9)).toBeCloseTo(0.75, 15);
    expect(UNIT_INFO['Btu-s-ft-F'].k).toBe('Btu/s/(ft·°F)');
  });
});

describe('validation (2D)', () => {
  it('accepts a good plate', () => expect(hasErrors(validate(plate()))).toBe(false));
  it('invalid k and t', () => {
    const m = plate({ t: 0 }); m.materials[0].kxx = -1;
    const c = codes(m); expect(c).toContain('bad-t'); expect(c).toContain('bad-k');
  });
  it('degenerate (collinear) triangle is an error; sliver is a warning', () => {
    const d = plate({ nodes: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }], elements: [{ nodes: [1, 2, 3], mat: 0 }, { nodes: [1, 2, 4], mat: 0 }] });
    expect(codes(d)).toContain('degenerate');
    const s = plate({ nodes: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 0.01 }, { x: 0, y: 1 }], elements: [{ nodes: [1, 2, 3], mat: 0 }, { nodes: [1, 3, 4], mat: 0 }] });
    expect(codes(s)).toContain('sliver');
  });
  it('edge BCs must be boundary edges of an element', () => {
    expect(codes(plate({ edgeFlux: [{ n1: 2, n2: 4, q: 1 }] }))).toContain('not-an-edge');
    expect(codes(plate({ edgeFlux: [{ n1: 1, n2: 3, q: 1 }] }))).toContain('interior-edge');
    expect(codes(plate({ edgeFlux: [{ n1: 2, n2: 3, q: 1 }] }))).not.toContain('not-an-edge');
    expect(findEdge(plate().elements, 3, 2)).toEqual([{ e: 1, edge: 1 }]);
  });
  it('same prescribed rules apply in 2D', () => {
    expect(codes(plate({ prescribed: [{ node: 1, T: 1 }, { node: 1, T: 2 }] }))).toContain('conflicting-T');
    const v = validate(plate({ edgeConv: [{ n1: 1, n2: 2, h: 5, Tinf: 20 }] }));
    expect(v.some(i => i.code === 'presc-wins')).toBe(true);
  });
  it('singular: pure flux and generation, no prescribed T, no convection', () => {
    const v = validate(plate({ prescribed: [], Q: 100, edgeFlux: [{ n1: 2, n2: 3, q: 5 }] }));
    const s = v.find(i => i.code === 'singular')!;
    expect(s.message).toMatch(/up to an additive constant/);
    expect(s.message).toMatch(/no steady state/);
  });
  it('unused node', () => expect(codes(plate({ nodes: [...plate().nodes, { x: 5, y: 5 }] }))).toContain('unused-node'));
  it('bad material index', () => expect(codes(plate({ elements: [{ nodes: [1, 2, 3], mat: 4 }, { nodes: [1, 3, 4], mat: 0 }] }))).toContain('bad-material'));
});

describe('normalize', () => {
  it('fixes clockwise triangles with a notice, and leaves CCW alone', () => {
    const m = plate({ elements: [{ nodes: [1, 3, 2], mat: 0 }, { nodes: [1, 3, 4], mat: 0 }] });
    const { model, notices } = normalize(m);
    expect(notices).toHaveLength(1);
    expect(notices[0].message).toMatch(/clockwise/);
    expect((model as Model2D).elements[0].nodes).toEqual([1, 2, 3]);
    expect(triGeom(model as Model2D, (model as Model2D).elements[0].nodes).A2).toBeGreaterThan(0);
    expect(normalize(plate()).notices).toHaveLength(0);
  });
  it('orders 1D elements so x_j > x_i', () => {
    const m = rod({ elements: [newElement1D([2, 1]), newElement1D([2, 3])] });
    const { model, notices } = normalize(m);
    expect((model as Model1D).elements[0].nodes).toEqual([1, 2]);
    expect(notices).toHaveLength(1);
  });
  it('does not mutate its input', () => {
    const m = plate({ elements: [{ nodes: [1, 3, 2], mat: 0 }] });
    normalize(m);
    expect(m.elements[0].nodes).toEqual([1, 3, 2]);
  });
});

describe('serialization', () => {
  it('JSON round trip is lossless and byte-stable (1D and 2D)', () => {
    const a = rod({ endConv: [{ node: 3, h: 2, Tinf: 5 }], endFlux: [], pointHeat: [{ node: 2, q: 3 }], analytic: 'fin' });
    const b = plate({ Q: 5, edgeFlux: [{ n1: 2, n2: 3, q: 7 }], edgeConv: [{ n1: 3, n2: 4, h: 1, Tinf: 2 }] });
    b.elements[0].t = 0.3; b.elements[1].Q = 9;
    for (const m of [a, b]) {
      const s = modelToJSON(m);
      const r = parseModel(s);
      expect(r.ok).toBe(true);
      if (r.ok) { expect(r.model).toEqual(m); expect(modelToJSON(r.model)).toBe(s); }
    }
  });
  it('URL hash round trip', () => {
    const m = plate();
    const h = modelToHash(m)!;
    const r = modelFromHash(h)!;
    expect(r.ok && r.model).toEqual(m);
    expect(modelFromHash('#nothing')).toBeNull();
  });
  it('rejects malformed input with a readable message', () => {
    for (const bad of ['{', '[]', '{"dim":"3D"}', '{"dim":"1D","nodes":["a"],"elements":[]}', '{"dim":"2D","nodes":[],"elements":[],"materials":[]}'])
      { const r = parseModel(bad); expect(r.ok).toBe(false); if (!r.ok) expect(r.error.length).toBeGreaterThan(5); }
  });
  it('parses CSV / tab / header rows', () => {
    expect(parseTable('node,x,y\n1,0,0\n2\t1.5\t2\n\n# c\n3 4 5')).toEqual([[1, 0, 0], [2, 1.5, 2], [3, 4, 5]]);
  });
});

describe('sections', () => {
  it('circle and rectangle', () => {
    expect(circleSection(2).A).toBeCloseTo(Math.PI, 12);
    expect(circleSection(2).P).toBeCloseTo(2 * Math.PI, 12);
    expect(rectSection(2, 3)).toEqual({ A: 6, P: 10 });
  });
});
