import { UNIT_KEYS } from './units';
import { emptyModel1D, emptyModel2D, newElement1D, type Element2D, type Model1D, type Model2D, type ThermalModel, type UnitSystem } from './types';

export const FORMAT = 'fem-thermal-tool/1';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Deterministic JSON (fixed key order) so identical models always serialize to identical bytes. */
export function modelToJSON(m: ThermalModel, pretty = true): string {
  const common = {
    format: FORMAT, dim: m.dim, name: m.name, units: m.units,
  };
  const tail = {
    prescribed: m.prescribed.map(p => ({ node: p.node, T: p.T })),
    pointHeat: m.pointHeat.map(p => ({ node: p.node, q: p.q })),
  };
  let o: Record<string, unknown>;
  if (m.dim === '1D') {
    o = {
      ...common, nodes: [...m.nodes],
      elements: m.elements.map(e => ({ nodes: [...e.nodes], k: e.k, A: e.A, P: e.P, h: e.h, Tinf: e.Tinf, Q: e.Q, qLat: e.qLat })),
      ...tail,
      endConv: m.endConv.map(c => ({ node: c.node, h: c.h, Tinf: c.Tinf })),
      endFlux: m.endFlux.map(c => ({ node: c.node, q: c.q })),
      analytic: m.analytic ?? 'none',
    };
  } else {
    o = {
      ...common, t: m.t, Q: m.Q,
      materials: m.materials.map(x => ({ name: x.name, kxx: x.kxx, kyy: x.kyy })),
      nodes: m.nodes.map(n => [n.x, n.y]),
      elements: m.elements.map(e => {
        const r: Record<string, unknown> = { nodes: [...e.nodes], mat: e.mat };
        if (e.t !== undefined) r.t = e.t;
        if (e.Q !== undefined) r.Q = e.Q;
        return r;
      }),
      ...tail,
      edgeFlux: m.edgeFlux.map(c => ({ n1: c.n1, n2: c.n2, q: c.q })),
      edgeConv: m.edgeConv.map(c => ({ n1: c.n1, n2: c.n2, h: c.h, Tinf: c.Tinf })),
    };
  }
  return pretty ? JSON.stringify(o, null, 1) : JSON.stringify(o);
}

export type ParseResult = { ok: true; model: ThermalModel } | { ok: false; error: string };
const fail = (error: string): ParseResult => ({ ok: false, error });

/** Parse and structurally validate imported JSON. Semantic checks (zero length, singular model, …) live in validate.ts. */
export function parseModel(text: string): ParseResult {
  let j: unknown;
  try { j = JSON.parse(text); } catch (e) { return fail(`This is not valid JSON (${(e as Error).message}).`); }
  if (!isObj(j)) return fail('Expected a JSON object at the top level.');
  if (j.dim !== '1D' && j.dim !== '2D') return fail('"dim" must be "1D" or "2D".');
  const units: UnitSystem = typeof j.units === 'string' && (UNIT_KEYS as string[]).includes(j.units) ? (j.units as UnitSystem) : 'SI';
  const name = typeof j.name === 'string' ? j.name : 'Imported model';
  const list = (k: string): unknown[] => (Array.isArray(j[k]) ? (j[k] as unknown[]) : []);
  const num = (o: Record<string, unknown>, k: string, d: number) => (isNum(o[k]) ? (o[k] as number) : d);

  const prescribed = [] as ThermalModel['prescribed'];
  for (const p of list('prescribed')) { if (!isObj(p) || !isNum(p.node) || !isNum(p.T)) return fail('Each prescribed temperature needs numeric "node" and "T".'); prescribed.push({ node: p.node, T: p.T }); }
  const pointHeat = [] as ThermalModel['pointHeat'];
  for (const p of list('pointHeat')) { if (!isObj(p) || !isNum(p.node) || !isNum(p.q)) return fail('Each point heat rate needs numeric "node" and "q".'); pointHeat.push({ node: p.node, q: p.q }); }

  if (j.dim === '1D') {
    const m: Model1D = { ...emptyModel1D(), name, units, prescribed, pointHeat };
    if (!Array.isArray(j.nodes)) return fail('"nodes" must be a list of x coordinates.');
    for (const n of j.nodes) {
      const x = isObj(n) ? n.x : n;
      if (!isNum(x)) return fail(`Node ${m.nodes.length + 1} must be a number (its x coordinate).`);
      m.nodes.push(x);
    }
    if (!Array.isArray(j.elements)) return fail('"elements" must be a list of {nodes:[i,j], k, A, …}.');
    for (const e of j.elements) {
      const nn = Array.isArray(e) ? e : isObj(e) ? e.nodes : null;
      if (!Array.isArray(nn) || nn.length !== 2 || !nn.every(isNum)) return fail(`Element ${m.elements.length + 1} needs exactly two node numbers.`);
      const o = isObj(e) ? e : {};
      m.elements.push(newElement1D([nn[0], nn[1]], { k: num(o, 'k', 1), A: num(o, 'A', 1), P: num(o, 'P', 0), h: num(o, 'h', 0), Tinf: num(o, 'Tinf', 0), Q: num(o, 'Q', 0), qLat: num(o, 'qLat', 0) }));
    }
    for (const c of list('endConv')) { if (!isObj(c) || !isNum(c.node)) return fail('Each end convection needs a numeric "node".'); m.endConv.push({ node: c.node, h: num(c, 'h', 0), Tinf: num(c, 'Tinf', 0) }); }
    for (const c of list('endFlux')) { if (!isObj(c) || !isNum(c.node)) return fail('Each end flux needs a numeric "node".'); m.endFlux.push({ node: c.node, q: num(c, 'q', 0) }); }
    if (j.analytic === 'fin' || j.analytic === 'wallGen' || j.analytic === 'none') m.analytic = j.analytic;
    return { ok: true, model: m };
  }

  const m: Model2D = { ...emptyModel2D(), name, units, prescribed, pointHeat };
  m.t = isNum(j.t) ? j.t : 1;
  m.Q = isNum(j.Q) ? j.Q : 0;
  if (!Array.isArray(j.materials) || j.materials.length === 0) return fail('"materials" must be a non-empty list of {name, kxx, kyy}.');
  m.materials = [];
  for (const x of j.materials) {
    if (!isObj(x) || !isNum(x.kxx)) return fail('Each material needs a numeric "kxx" (and optionally "kyy", default = kxx).');
    m.materials.push({ name: typeof x.name === 'string' ? x.name : `Material ${m.materials.length + 1}`, kxx: x.kxx, kyy: isNum(x.kyy) ? x.kyy : x.kxx });
  }
  if (!Array.isArray(j.nodes)) return fail('"nodes" must be a list of [x, y] pairs.');
  for (const n of j.nodes) {
    const p = Array.isArray(n) ? n : isObj(n) ? [n.x, n.y] : [];
    if (p.length < 2 || !isNum(p[0]) || !isNum(p[1])) return fail(`Node ${m.nodes.length + 1} must be [x, y] with numbers.`);
    m.nodes.push({ x: p[0], y: p[1] });
  }
  if (!Array.isArray(j.elements)) return fail('"elements" must be a list of {nodes:[i,j,m], mat}.');
  for (const e of j.elements) {
    const nn = Array.isArray(e) ? e : isObj(e) ? e.nodes : null;
    if (!Array.isArray(nn) || nn.length !== 3 || !nn.every(isNum)) return fail(`Element ${m.elements.length + 1} needs exactly three node numbers.`);
    const el: Element2D = { nodes: [nn[0], nn[1], nn[2]], mat: isObj(e) && isNum(e.mat) ? e.mat : 0 };
    if (isObj(e) && isNum(e.t)) el.t = e.t;
    if (isObj(e) && isNum(e.Q)) el.Q = e.Q;
    m.elements.push(el);
  }
  for (const c of list('edgeFlux')) { if (!isObj(c) || !isNum(c.n1) || !isNum(c.n2)) return fail('Each edge flux needs numeric "n1" and "n2".'); m.edgeFlux.push({ n1: c.n1, n2: c.n2, q: num(c, 'q', 0) }); }
  for (const c of list('edgeConv')) { if (!isObj(c) || !isNum(c.n1) || !isNum(c.n2)) return fail('Each edge convection needs numeric "n1" and "n2".'); m.edgeConv.push({ n1: c.n1, n2: c.n2, h: num(c, 'h', 0), Tinf: num(c, 'Tinf', 0) }); }
  return { ok: true, model: m };
}

/** URL-hash sharing. Returns null when the model is too large for a sensible link. */
export function modelToHash(m: ThermalModel): string | null {
  const s = modelToJSON(m, false);
  if (s.length > 12000) return null;
  const bytes = new TextEncoder().encode(s);
  let bin = ''; bytes.forEach(b => (bin += String.fromCharCode(b)));
  return '#m=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function modelFromHash(h: string): ParseResult | null {
  const mm = /^#m=([A-Za-z0-9_-]+)$/.exec(h);
  if (!mm) return null;
  try {
    const b64 = mm[1].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return parseModel(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
  } catch { return fail('The link could not be decoded.'); }
}

/** Parse pasted CSV / tab-separated text (Excel paste). Header and comment lines (non-numeric cells) are skipped. */
export function parseTable(text: string): number[][] {
  const rows: number[][] = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.trim().split(/[\s,;]+/).filter(Boolean);
    if (!cells.length) continue;
    const nums = cells.map(Number);
    if (nums.some(v => !Number.isFinite(v))) continue;
    rows.push(nums);
  }
  return rows;
}
