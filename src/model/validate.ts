import { DEGENERATE_Q, SLIVER_Q, findEdge, triGeom } from './geometry';
import type { Model1D, Model2D, ThermalModel } from './types';
import { UNIT_INFO, hLooksWrong, kLooksWrong } from './units';

export type Severity = 'error' | 'warning' | 'info';
export interface Issue {
  severity: Severity;
  code: string;
  message: string;
  /** Where to look, for highlighting in the editor. */
  node?: number;
  element?: number;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Union-find over node numbers 1..n. */
function components(n: number, links: number[][]): number[][] {
  const parent = Array.from({ length: n + 1 }, (_, i) => i);
  const find = (a: number): number => (parent[a] === a ? a : (parent[a] = find(parent[a])));
  for (const l of links) for (let i = 1; i < l.length; i++) parent[find(l[i])] = find(l[0]);
  const groups = new Map<number, number[]>();
  for (let v = 1; v <= n; v++) { const r = find(v); (groups.get(r) ?? groups.set(r, []).get(r)!).push(v); }
  return [...groups.values()].sort((a, b) => a[0] - b[0]);
}

/** Checks common to both dimensions: prescribed temperatures, point heat, unit plausibility. */
function commonChecks(m: ThermalModel, issues: Issue[]) {
  const n = m.nodes.length;
  const seen = new Map<number, number>();
  for (const p of m.prescribed) {
    if (!Number.isInteger(p.node) || p.node < 1 || p.node > n) { issues.push({ severity: 'error', code: 'bad-node-ref', message: `A prescribed temperature refers to node ${p.node}, which does not exist (nodes are 1…${n}).` }); continue; }
    if (!finite(p.T)) { issues.push({ severity: 'error', code: 'bad-number', message: `The prescribed temperature at node ${p.node} is not a number.`, node: p.node }); continue; }
    const prev = seen.get(p.node);
    if (prev !== undefined && prev !== p.T) issues.push({ severity: 'error', code: 'conflicting-T', message: `Node ${p.node} has two different prescribed temperatures (${prev} and ${p.T}). A node can only be held at one temperature.`, node: p.node });
    else if (prev !== undefined) issues.push({ severity: 'warning', code: 'duplicate-T', message: `Node ${p.node} is listed twice with the same prescribed temperature (${p.T}); the duplicate is ignored.`, node: p.node });
    seen.set(p.node, p.T);
  }
  const presc = new Set(m.prescribed.map(p => p.node));
  for (const q of m.pointHeat) {
    if (!Number.isInteger(q.node) || q.node < 1 || q.node > n) { issues.push({ severity: 'error', code: 'bad-node-ref', message: `A point heat rate refers to node ${q.node}, which does not exist.` }); continue; }
    if (!finite(q.q)) issues.push({ severity: 'error', code: 'bad-number', message: `The point heat rate at node ${q.node} is not a number.`, node: q.node });
    else if (presc.has(q.node)) issues.push({ severity: 'info', code: 'point-on-prescribed', message: `Node ${q.node} has both a point heat rate and a prescribed temperature. The temperature is fixed, so the point heat is absorbed into the heat flow at that node (the reaction) and does not change any temperature.`, node: q.node });
  }
}

/** Returns true if the units string is a known one. */
const knownUnits = (m: ThermalModel) => m.units in UNIT_INFO;

// ------------------------------------------------------------------ 1D ----
function elementsAt1D(m: Model1D): Map<number, number[]> {
  const map = new Map<number, number[]>();
  m.elements.forEach((e, i) => e.nodes.forEach(n => (map.get(n) ?? map.set(n, []).get(n)!).push(i + 1)));
  return map;
}

function validate1D(m: Model1D, issues: Issue[]) {
  const n = m.nodes.length;
  if (n < 2) issues.push({ severity: 'error', code: 'too-few-nodes', message: 'A 1D model needs at least two nodes and one element.' });
  m.nodes.forEach((x, i) => { if (!finite(x)) issues.push({ severity: 'error', code: 'bad-number', message: `Node ${i + 1} has a coordinate that is not a number.`, node: i + 1 }); });
  if (m.elements.length === 0) issues.push({ severity: 'error', code: 'no-elements', message: 'There are no elements yet. Add elements (pairs of node numbers) or use the rod generator.' });
  const attached = elementsAt1D(m);
  const U = UNIT_INFO[m.units];
  m.elements.forEach((e, idx) => {
    const id = idx + 1;
    const [a, b] = e.nodes;
    if (![a, b].every(v => Number.isInteger(v) && v >= 1 && v <= n)) { issues.push({ severity: 'error', code: 'bad-node-ref', message: `Element ${id} refers to a node that does not exist (nodes are 1…${n}).`, element: id }); return; }
    if (a === b) { issues.push({ severity: 'error', code: 'degenerate', message: `Element ${id} uses node ${a} twice.`, element: id }); return; }
    const L = Math.abs(m.nodes[b - 1] - m.nodes[a - 1]);
    if (!(L > 0)) issues.push({ severity: 'error', code: 'zero-length', message: `Element ${id} has zero length (nodes ${a} and ${b} are at the same x). A zero-length element makes A·k/L infinite.`, element: id });
    if (!finite(e.k) || e.k <= 0) issues.push({ severity: 'error', code: 'bad-k', message: `Element ${id}: conductivity k must be greater than zero (k = ${e.k}).`, element: id });
    else if (kLooksWrong(m.units, e.k)) issues.push({ severity: 'warning', code: 'k-units', message: `Element ${id}: k = ${e.k} ${U.k} looks unusual for the unit system "${U.label}". Check that k is in ${U.k} (e.g. feet-based k with inch lengths needs converting).`, element: id });
    if (!finite(e.A) || e.A <= 0) issues.push({ severity: 'error', code: 'bad-A', message: `Element ${id}: cross-sectional area A must be greater than zero (A = ${e.A}).`, element: id });
    if (!finite(e.P) || e.P < 0) issues.push({ severity: 'error', code: 'bad-P', message: `Element ${id}: perimeter P cannot be negative (P = ${e.P}).`, element: id });
    if (!finite(e.h) || e.h < 0) issues.push({ severity: 'error', code: 'bad-h', message: `Element ${id}: convection coefficient h cannot be negative (h = ${e.h}).`, element: id });
    else if (e.h > 0 && hLooksWrong(m.units, e.h)) issues.push({ severity: 'warning', code: 'h-units', message: `Element ${id}: h = ${e.h} ${U.h} looks unusual for "${U.label}". Check the units of h.`, element: id });
    if (!finite(e.Tinf) || !finite(e.Q) || !finite(e.qLat)) issues.push({ severity: 'error', code: 'bad-number', message: `Element ${id} has a value that is not a number (T∞, Q or lateral flux).`, element: id });
    if (finite(e.P) && e.P === 0 && ((finite(e.h) && e.h > 0) || e.qLat !== 0)) issues.push({ severity: 'info', code: 'lateral-ignored', message: `Element ${id}: the lateral convection / flux inputs are ignored because the perimeter P is 0 (insulated sides).`, element: id });
  });
  // end conditions
  const checkEnd = (node: number, what: string) => {
    if (!Number.isInteger(node) || node < 1 || node > n) { issues.push({ severity: 'error', code: 'bad-node-ref', message: `The ${what} refers to node ${node}, which does not exist.` }); return; }
    const at = attached.get(node) ?? [];
    if (at.length !== 1) issues.push({ severity: 'error', code: 'end-not-free', message: `The ${what} at node ${node} needs a free end: that node must belong to exactly one element (it belongs to ${at.length}). For an interior node use a point heat rate instead.`, node });
  };
  for (const c of m.endConv) {
    checkEnd(c.node, 'end convection');
    if (!finite(c.h) || c.h < 0) issues.push({ severity: 'error', code: 'bad-h', message: `End convection at node ${c.node}: h cannot be negative.`, node: c.node });
    else if (c.h > 0 && hLooksWrong(m.units, c.h)) issues.push({ severity: 'warning', code: 'h-units', message: `End convection at node ${c.node}: h = ${c.h} ${U.h} looks unusual for "${U.label}".`, node: c.node });
    if (!finite(c.Tinf)) issues.push({ severity: 'error', code: 'bad-number', message: `End convection at node ${c.node}: T∞ is not a number.`, node: c.node });
  }
  for (const f of m.endFlux) { checkEnd(f.node, 'end heat flux'); if (!finite(f.q)) issues.push({ severity: 'error', code: 'bad-number', message: `End flux at node ${f.node} is not a number.`, node: f.node }); }
  // prescribed + convection on the same node
  const presc = new Set(m.prescribed.map(p => p.node));
  for (const c of m.endConv) if (presc.has(c.node) && c.h > 0) issues.push({ severity: 'info', code: 'presc-wins', message: `Node ${c.node} has a prescribed temperature AND end convection. This is allowed, but the prescribed value wins: the temperature is fixed, and the convection only changes how much heat flows at that node.`, node: c.node });
  // unattached nodes
  for (let v = 1; v <= n; v++) if (!attached.has(v)) issues.push({ severity: 'error', code: 'unused-node', message: `Node ${v} is not attached to any element, so its temperature is undefined. Connect it with an element or delete it.`, node: v });
  // coincident nodes
  const byX = new Map<number, number>();
  m.nodes.forEach((x, i) => { const p = byX.get(x); if (p !== undefined) issues.push({ severity: 'warning', code: 'coincident', message: `Nodes ${p} and ${i + 1} are at the same position x = ${x}.`, node: i + 1 }); else byX.set(x, i + 1); });
  solvability(m, issues);
}

// ------------------------------------------------------------------ 2D ----
function validate2D(m: Model2D, issues: Issue[]) {
  const n = m.nodes.length;
  const U = UNIT_INFO[m.units];
  if (n < 3) issues.push({ severity: 'error', code: 'too-few-nodes', message: 'A 2D model needs at least three nodes and one triangle.' });
  if (m.elements.length === 0) issues.push({ severity: 'error', code: 'no-elements', message: 'There are no elements yet. Add triangles (three node numbers) or use the mesh generator.' });
  if (!finite(m.t) || m.t <= 0) issues.push({ severity: 'error', code: 'bad-t', message: `The default thickness t must be greater than zero (t = ${m.t}).` });
  if (!finite(m.Q)) issues.push({ severity: 'error', code: 'bad-number', message: 'The default heat generation Q is not a number.' });
  if (m.materials.length === 0) issues.push({ severity: 'error', code: 'no-material', message: 'Define at least one material.' });
  m.materials.forEach((mt, i) => {
    for (const [nm, v] of [['k_xx', mt.kxx], ['k_yy', mt.kyy]] as const) {
      if (!finite(v) || v <= 0) issues.push({ severity: 'error', code: 'bad-k', message: `Material ${i + 1} (${mt.name}): ${nm} must be greater than zero (${nm} = ${v}).` });
      else if (kLooksWrong(m.units, v)) issues.push({ severity: 'warning', code: 'k-units', message: `Material ${i + 1} (${mt.name}): ${nm} = ${v} ${U.k} looks unusual for "${U.label}". Check the units.` });
    }
  });
  m.nodes.forEach((p, i) => { if (!finite(p.x) || !finite(p.y)) issues.push({ severity: 'error', code: 'bad-number', message: `Node ${i + 1} has a coordinate that is not a number.`, node: i + 1 }); });
  const used = new Set<number>();
  const sig = new Map<string, number>();
  m.elements.forEach((e, idx) => {
    const id = idx + 1;
    if (!e.nodes.every(v => Number.isInteger(v) && v >= 1 && v <= n)) { issues.push({ severity: 'error', code: 'bad-node-ref', message: `Element ${id} refers to a node that does not exist (nodes are 1…${n}).`, element: id }); return; }
    e.nodes.forEach(v => used.add(v));
    if (new Set(e.nodes).size < 3) { issues.push({ severity: 'error', code: 'degenerate', message: `Element ${id} uses the same node more than once.`, element: id }); return; }
    if (!Number.isInteger(e.mat) || e.mat < 0 || e.mat >= m.materials.length) issues.push({ severity: 'error', code: 'bad-material', message: `Element ${id} uses material ${e.mat + 1}, which does not exist.`, element: id });
    if (e.t !== undefined && (!finite(e.t) || e.t <= 0)) issues.push({ severity: 'error', code: 'bad-t', message: `Element ${id}: thickness t must be greater than zero (t = ${e.t}).`, element: id });
    if (e.Q !== undefined && !finite(e.Q)) issues.push({ severity: 'error', code: 'bad-number', message: `Element ${id}: heat generation Q is not a number.`, element: id });
    if (m.nodes.some(p => !finite(p.x) || !finite(p.y))) return;
    const g = triGeom(m, e.nodes);
    if (g.q < DEGENERATE_Q) issues.push({ severity: 'error', code: 'degenerate', message: `Element ${id} is degenerate: its three nodes lie on a line (area ≈ 0), so [B] would divide by zero.`, element: id });
    else if (g.q < SLIVER_Q) issues.push({ severity: 'warning', code: 'sliver', message: `Element ${id} is a very thin sliver (quality ${g.q.toFixed(3)}). The result is valid but the accuracy near it will be poor.`, element: id });
    const key = [...e.nodes].sort((a, b) => a - b).join(',');
    const dup = sig.get(key);
    if (dup !== undefined) issues.push({ severity: 'warning', code: 'duplicate-element', message: `Elements ${dup} and ${id} use the same three nodes; the heat conduction there is counted twice.`, element: id }); else sig.set(key, id);
  });
  for (let v = 1; v <= n; v++) if (!used.has(v)) issues.push({ severity: 'error', code: 'unused-node', message: `Node ${v} is not part of any triangle, so its temperature is undefined. Use it in an element or delete it.`, node: v });
  // edge conditions
  const edgeCheck = (n1: number, n2: number, what: string): boolean => {
    if (![n1, n2].every(v => Number.isInteger(v) && v >= 1 && v <= n)) { issues.push({ severity: 'error', code: 'bad-node-ref', message: `The ${what} refers to a node that does not exist.` }); return false; }
    const hit = findEdge(m.elements, n1, n2);
    if (hit.length === 0) { issues.push({ severity: 'error', code: 'not-an-edge', message: `The ${what} on nodes ${n1}–${n2}: these two nodes are not the edge of any triangle.` }); return false; }
    if (hit.length > 1) { issues.push({ severity: 'error', code: 'interior-edge', message: `The ${what} on nodes ${n1}–${n2}: this edge is shared by elements ${hit.map(h => h.e).join(' and ')}, so it is interior. Boundary conditions apply to boundary edges only.` }); return false; }
    return true;
  };
  for (const f of m.edgeFlux) { edgeCheck(f.n1, f.n2, 'edge heat flux'); if (!finite(f.q)) issues.push({ severity: 'error', code: 'bad-number', message: `The edge flux on ${f.n1}–${f.n2} is not a number.` }); }
  for (const c of m.edgeConv) {
    edgeCheck(c.n1, c.n2, 'edge convection');
    if (!finite(c.h) || c.h < 0) issues.push({ severity: 'error', code: 'bad-h', message: `Edge convection on ${c.n1}–${c.n2}: h cannot be negative (h = ${c.h}).` });
    else if (c.h > 0 && hLooksWrong(m.units, c.h)) issues.push({ severity: 'warning', code: 'h-units', message: `Edge convection on ${c.n1}–${c.n2}: h = ${c.h} ${U.h} looks unusual for "${U.label}".` });
    if (!finite(c.Tinf)) issues.push({ severity: 'error', code: 'bad-number', message: `Edge convection on ${c.n1}–${c.n2}: T∞ is not a number.` });
  }
  const presc = new Set(m.prescribed.map(p => p.node));
  for (const c of m.edgeConv) for (const v of [c.n1, c.n2]) if (presc.has(v) && c.h > 0)
    issues.push({ severity: 'info', code: 'presc-wins', message: `Node ${v} has a prescribed temperature and lies on a convection edge (${c.n1}–${c.n2}). This is allowed, but the prescribed value wins: the temperature is fixed and the convection only changes the heat flow at that node.`, node: v });
  solvability(m, issues);
}

// ------------------------------------------------------- solvability ----
export interface ComponentInfo { nodes: number[]; anchored: boolean; heatIn: number; hasPrescribed: boolean; hasConvection: boolean }

/** Connected pieces of the mesh and whether each has a prescribed temperature or a convection path. */
export function analyzeComponents(m: ThermalModel): ComponentInfo[] {
  const n = m.nodes.length;
  const links = m.dim === '1D' ? m.elements.map(e => [...e.nodes]) : m.elements.map(e => [...e.nodes]);
  const valid = links.filter(l => l.every(v => Number.isInteger(v) && v >= 1 && v <= n));
  const comps = components(n, valid);
  const compOf = new Map<number, number>();
  comps.forEach((c, i) => c.forEach(v => compOf.set(v, i)));
  const infos: ComponentInfo[] = comps.map(c => ({ nodes: c, anchored: false, heatIn: 0, hasPrescribed: false, hasConvection: false }));
  const at = (node: number) => infos[compOf.get(node) ?? -1];
  for (const p of m.prescribed) { const c = at(p.node); if (c) { c.anchored = true; c.hasPrescribed = true; } }
  for (const q of m.pointHeat) { const c = at(q.node); if (c && finite(q.q)) c.heatIn += q.q; }
  if (m.dim === '1D') {
    const elAt = new Map<number, number>();
    m.elements.forEach((e, i) => e.nodes.forEach(v => elAt.set(v, i)));
    m.elements.forEach(e => {
      const c = at(e.nodes[0]); if (!c || !e.nodes.every(v => m.nodes[v - 1] !== undefined)) return;
      const L = Math.abs(m.nodes[e.nodes[1] - 1] - m.nodes[e.nodes[0] - 1]);
      c.heatIn += e.Q * e.A * L + e.qLat * e.P * L;
      if (e.h > 0 && e.P > 0) { c.anchored = true; c.hasConvection = true; }
    });
    for (const f of m.endFlux) { const c = at(f.node); const el = m.elements[elAt.get(f.node) ?? -1]; if (c && el) c.heatIn += f.q * el.A; }
    for (const f of m.endConv) { const c = at(f.node); if (c && f.h > 0) { c.anchored = true; c.hasConvection = true; } }
  } else {
    m.elements.forEach(e => {
      if (!e.nodes.every(v => m.nodes[v - 1])) return;
      const c = at(e.nodes[0]); if (!c) return;
      c.heatIn += (e.Q ?? m.Q) * (e.t ?? m.t) * triGeom(m, e.nodes).A;
    });
    const edgeLen = (a: number, b: number) => Math.hypot(m.nodes[a - 1].x - m.nodes[b - 1].x, m.nodes[a - 1].y - m.nodes[b - 1].y);
    for (const f of m.edgeFlux) { const c = at(f.n1); const hit = findEdge(m.elements, f.n1, f.n2)[0]; if (c && hit) c.heatIn += f.q * (m.elements[hit.e - 1].t ?? m.t) * edgeLen(f.n1, f.n2); }
    for (const f of m.edgeConv) { const c = at(f.n1); if (c && f.h > 0) { c.anchored = true; c.hasConvection = true; } }
  }
  return infos;
}

function solvability(m: ThermalModel, issues: Issue[]) {
  if (issues.some(i => i.severity === 'error' && (i.code === 'bad-node-ref' || i.code === 'no-elements'))) return;
  const comps = analyzeComponents(m);
  const multiple = comps.filter(c => c.nodes.length > 0).length > 1;
  for (const c of comps) {
    if (c.anchored) continue;
    const list = c.nodes.length > 12 ? `${c.nodes.slice(0, 12).join(', ')}, … (${c.nodes.length} nodes)` : c.nodes.join(', ');
    const imbalance = Math.abs(c.heatIn) > 1e-12 * Math.max(1, ...comps.map(x => Math.abs(x.heatIn)));
    const base = multiple
      ? `The piece made of nodes ${list} is disconnected from the rest and has no boundary condition of its own (no prescribed temperature and no convection), so its temperatures cannot be found.`
      : 'No node has a prescribed temperature and nothing convects heat away, so the temperature is determined only up to an additive constant: adding the same number to every node leaves every equation satisfied. Mathematically [K] is singular with exactly one zero-energy mode (the uniform-temperature vector {1, 1, …, 1}).';
    const extra = imbalance
      ? ` In addition the net heat put into this piece is ${+c.heatIn.toPrecision(6)} ≠ 0, and with nowhere for heat to leave there is no steady state at all: the temperature would rise forever.`
      : ' (The net heat input is zero, so a steady state exists but the absolute temperature level is arbitrary.)';
    issues.push({ severity: 'error', code: 'singular', message: `${base}${extra} Fix: fix at least one temperature, or add a convection boundary.`, node: c.nodes[0] });
  }
}

/** Full validation of a model. Errors block the analysis; warnings and infos are shown but do not. */
export function validate(m: ThermalModel): Issue[] {
  const issues: Issue[] = [];
  if (!knownUnits(m)) issues.push({ severity: 'error', code: 'bad-units', message: `Unknown unit system "${m.units}".` });
  commonChecks(m, issues);
  if (m.dim === '1D') validate1D(m, issues); else validate2D(m, issues);
  return issues;
}
export const hasErrors = (i: Issue[]) => i.some(x => x.severity === 'error');
