import { useState, type ReactNode } from 'react';
import { boundaryEdges, generateRect, type Diagonal } from '../model/generate2d';
import { generateRod } from '../model/generate';
import { circleSection, rectSection } from '../model/section';
import { parseTable } from '../model/serialize';
import { newElement1D, type Element1D, type Element2D, type Model1D, type Model2D, type ThermalModel, type UnitSystem } from '../model/types';
import { inchesToFeet, UNIT_INFO, UNIT_KEYS } from '../model/units';
import type { Issue } from '../model/validate';
import { NumInput, Paged } from './common';
import type { EditMode } from './View2D';

export interface EditorProps {
  model: ThermalModel;
  upd: (f: (m: ThermalModel) => ThermalModel) => void;
  issues: Issue[];
  mode: EditMode; setMode: (m: EditMode) => void;
  snap: number; setSnap: (s: number) => void;
  selE: number; selNode: number | null;
  selEdge: [number, number] | null; setSelEdge: (e: [number, number] | null) => void;
}

const Section = ({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) => <details open={open} className="sec"><summary><b>{title}</b></summary>{children}</details>;
const swap = <T,>(arr: T[], i: number, patch: Partial<T>) => arr.map((x, k) => (k === i ? { ...x, ...patch } : x));
const del = <T,>(arr: T[], i: number) => arr.filter((_, k) => k !== i);

function Pasteboxes({ onNodes, onElements, nodeHint, elHint }: { onNodes: (rows: number[][]) => string | null; onElements: (rows: number[][]) => string | null; nodeHint: string; elHint: string }) {
  const [n, setN] = useState(''), [e, setE] = useState(''), [msg, setMsg] = useState('');
  return (
    <details className="paste"><summary>Paste tables (CSV / Excel)</summary>
      <p className="hint">Nodes: {nodeHint}. Header lines and blank lines are skipped. Pasting <b>replaces</b> the current list.</p>
      <textarea rows={4} style={{ width: '100%' }} value={n} onChange={ev => setN(ev.target.value)} placeholder="nodes…" aria-label="nodes CSV" />
      <button onClick={() => { const r = parseTable(n); setMsg(r.length ? onNodes(r) ?? `Loaded ${r.length} nodes.` : 'No numeric rows found.'); }}>Load nodes</button>
      <p className="hint">Elements: {elHint}</p>
      <textarea rows={4} style={{ width: '100%' }} value={e} onChange={ev => setE(ev.target.value)} placeholder="elements…" aria-label="elements CSV" />
      <button onClick={() => { const r = parseTable(e); setMsg(r.length ? onElements(r) ?? `Loaded ${r.length} elements.` : 'No numeric rows found.'); }}>Load elements</button>
      {msg && <div className="hint" role="status">{msg}</div>}
    </details>
  );
}

function CommonHeader({ model, upd }: Pick<EditorProps, 'model' | 'upd'>) {
  const [inch, setInch] = useState(9);
  return (
    <Section title="Model" open>
      <div className="row"><label>Name <input value={model.name} onChange={e => upd(m => ({ ...m, name: e.target.value }))} style={{ width: 200 }} /></label></div>
      <div className="row"><label>Units <select value={model.units} onChange={e => upd(m => ({ ...m, units: e.target.value as UnitSystem }))}>{UNIT_KEYS.map(k => <option key={k} value={k}>{UNIT_INFO[k].label}</option>)}</select></label>
        <span className="hint">(labels only: nothing is converted)</span></div>
      <div className="row hint">Convert inches to feet: <NumInput value={inch} onChange={setInch} width={56} /> in = <b>{+inchesToFeet(inch).toPrecision(6)}</b> ft</div>
    </Section>
  );
}

// ------------------------------------------------------------------ 1D ----
export function Editor1D(p: EditorProps) {
  const m = p.model as Model1D;
  const { upd } = p;
  const u = <K extends keyof Model1D>(k: K, v: Model1D[K]) => upd(mm => ({ ...(mm as Model1D), [k]: v }));
  const U = UNIT_INFO[m.units];
  const bad = new Set(p.issues.filter(i => i.severity === 'error' && i.element).map(i => i.element));
  const [gen, setGen] = useState({ x0: 0, length: 1, n: 4, k: 1, A: 1, P: 0, h: 0, Tinf: 0, Q: 0, qLat: 0 });
  const [sec, setSec] = useState({ kind: 'circle' as 'circle' | 'rect', d: 1, w: 1, hh: 1 });
  const section = sec.kind === 'circle' ? circleSection(sec.d) : rectSection(sec.w, sec.hh);
  const setEl = (i: number, patch: Partial<Element1D>) => u('elements', swap(m.elements, i, patch));
  const all = (patch: Partial<Element1D>) => u('elements', m.elements.map(e => ({ ...e, ...patch })));
  const numCols: { k: keyof Element1D; h: string; w: number }[] = [{ k: 'k', h: 'k', w: 52 }, { k: 'A', h: 'A', w: 52 }, { k: 'P', h: 'P', w: 52 }, { k: 'h', h: 'h', w: 44 }, { k: 'Tinf', h: 'T∞', w: 44 }, { k: 'Q', h: 'Q', w: 44 }, { k: 'qLat', h: 'q*lat', w: 44 }];
  return (
    <div>
      <CommonHeader model={m} upd={upd} />
      <Section title="Rod generator" open={m.nodes.length === 0}>
        <div className="row">
          <label>start x <NumInput value={gen.x0} onChange={v => setGen({ ...gen, x0: v })} width={50} /></label>
          <label>length <NumInput value={gen.length} onChange={v => setGen({ ...gen, length: v })} width={56} /></label>
          <label>elements <NumInput value={gen.n} onChange={v => setGen({ ...gen, n: Math.max(1, Math.round(v)) })} width={44} /></label>
        </div>
        <div className="row">{(['k', 'A', 'P', 'h', 'Tinf', 'Q', 'qLat'] as const).map(f => <label key={f}>{f === 'Tinf' ? 'T∞' : f === 'qLat' ? 'q*lat' : f} <NumInput value={gen[f]} onChange={v => setGen({ ...gen, [f]: v })} width={52} /></label>)}</div>
        <div className="row hint">Section helper:
          <select value={sec.kind} onChange={e => setSec({ ...sec, kind: e.target.value as 'circle' | 'rect' })}><option value="circle">circular, diameter</option><option value="rect">rectangular, w × h</option></select>
          {sec.kind === 'circle' ? <NumInput value={sec.d} onChange={d => setSec({ ...sec, d })} width={50} /> : <><NumInput value={sec.w} onChange={w => setSec({ ...sec, w })} width={50} />×<NumInput value={sec.hh} onChange={hh => setSec({ ...sec, hh })} width={50} /></>}
          → A = {+section.A.toPrecision(5)}, P = {+section.P.toPrecision(5)}
          <button onClick={() => setGen({ ...gen, ...section })}>use for the generator</button>
          <button onClick={() => all(section)} disabled={!m.elements.length}>apply to all elements</button>
          <button onClick={() => all({ A: 1, P: 0 })} disabled={!m.elements.length} title="A = 1, P = 0: composite wall per unit area, insulated sides">per-unit-area wall</button></div>
        <button className="primary" onClick={() => { const { x0, length, n, ...props } = gen; const r = generateRod({ x0, length, n, props }); upd(mm => ({ ...(mm as Model1D), ...r, prescribed: [], endConv: [], endFlux: [], pointHeat: [] })); }}>Generate rod (replaces nodes, elements and BCs)</button>
      </Section>
      <Section title={`Nodes (${m.nodes.length})`}>
        <Paged rows={m.nodes.map((x, i) => ({ x, i }))} head={<tr><th>#</th><th>x ({U.length})</th><th></th></tr>}
          render={({ x, i }) => <tr key={i} className={p.selNode === i + 1 ? 'sel' : ''}><td>{i + 1}</td><td><NumInput value={x} onChange={v => u('nodes', m.nodes.map((q, k) => (k === i ? v : q)))} width={80} /></td>
            <td><button className="icon danger" title="delete node" onClick={() => upd(mm => deleteNode1D(mm as Model1D, i + 1))}>✕</button></td></tr>} />
        <button className="add" onClick={() => u('nodes', [...m.nodes, (m.nodes.length ? Math.max(...m.nodes) : 0) + 1])}>+ add node</button>
      </Section>
      <Section title={`Elements (${m.elements.length})`} open>
        <Paged rows={m.elements.map((e, i) => ({ e, i }))} pageSize={12}
          head={<tr><th>#</th><th>i</th><th>j</th>{numCols.map(c => <th key={c.k}>{c.h}</th>)}<th></th></tr>}
          render={({ e, i }) => <tr key={i} className={(p.selE === i + 1 ? 'sel ' : '') + (bad.has(i + 1) ? 'badrow' : '')}><td>{i + 1}</td>
            <td><NumInput value={e.nodes[0]} onChange={v => setEl(i, { nodes: [Math.round(v), e.nodes[1]] })} width={36} /></td>
            <td><NumInput value={e.nodes[1]} onChange={v => setEl(i, { nodes: [e.nodes[0], Math.round(v)] })} width={36} /></td>
            {numCols.map(c => <td key={c.k}><NumInput value={e[c.k] as number} onChange={v => setEl(i, { [c.k]: v } as Partial<Element1D>)} width={c.w} /></td>)}
            <td><button className="icon danger" title="delete element" onClick={() => u('elements', del(m.elements, i))}>✕</button></td></tr>} />
        <div className="hint">k [{U.k}], A [{U.area}], P [{U.perim}], h [{U.h}], T∞ [{U.temp}], Q [{U.gen}], q*lat [{U.flux}, positive into the body]. P = 0 means insulated sides (h and q*lat are then ignored).</div>
        <div className="row"><button onClick={() => u('elements', [...m.elements, newElement1D([Math.max(1, m.nodes.length - 1), Math.max(2, m.nodes.length)], m.elements.length ? { ...m.elements[m.elements.length - 1] } : {})])} disabled={m.nodes.length < 2}>+ add element</button>
          <button onClick={() => { const e = m.elements[p.selE - 1]; if (e) all({ k: e.k, A: e.A, P: e.P, h: e.h, Tinf: e.Tinf, Q: e.Q, qLat: e.qLat }); }} disabled={!m.elements.length} title="copy the properties of the selected element to every element">copy selected element’s properties to all</button></div>
      </Section>
      <Section title="Prescribed temperatures" open>
        {m.prescribed.map((b, i) => <div className="row" key={i}>node <NumInput value={b.node} onChange={v => u('prescribed', swap(m.prescribed, i, { node: Math.round(v) }))} width={44} /> T = <NumInput value={b.T} onChange={v => u('prescribed', swap(m.prescribed, i, { T: v }))} width={64} /> {U.temp}<button className="icon danger" onClick={() => u('prescribed', del(m.prescribed, i))}>✕</button></div>)}
        <button className="add" onClick={() => u('prescribed', [...m.prescribed, { node: p.selNode ?? 1, T: 0 }])}>+ prescribed T{p.selNode ? ` at node ${p.selNode}` : ''}</button>
      </Section>
      <Section title="Free-end convection" open={m.endConv.length > 0}>
        {m.endConv.map((b, i) => <div className="row" key={i}>node <NumInput value={b.node} onChange={v => u('endConv', swap(m.endConv, i, { node: Math.round(v) }))} width={44} /> h <NumInput value={b.h} onChange={v => u('endConv', swap(m.endConv, i, { h: v }))} width={60} min={0} /> T∞ <NumInput value={b.Tinf} onChange={v => u('endConv', swap(m.endConv, i, { Tinf: v }))} width={56} /><button className="icon danger" onClick={() => u('endConv', del(m.endConv, i))}>✕</button></div>)}
        <button className="add" onClick={() => u('endConv', [...m.endConv, { node: p.selNode ?? m.nodes.length, h: 1, Tinf: 0 }])}>+ end convection</button>
        <div className="hint">The node must be the free end of exactly one element. Adds h·A to its diagonal and h·A·T∞ to its load.</div>
      </Section>
      <Section title="Free-end heat flux" open={m.endFlux.length > 0}>
        {m.endFlux.map((b, i) => <div className="row" key={i}>node <NumInput value={b.node} onChange={v => u('endFlux', swap(m.endFlux, i, { node: Math.round(v) }))} width={44} /> q* <NumInput value={b.q} onChange={v => u('endFlux', swap(m.endFlux, i, { q: v }))} width={64} /> {U.flux}<button className="icon danger" onClick={() => u('endFlux', del(m.endFlux, i))}>✕</button></div>)}
        <button className="add" onClick={() => u('endFlux', [...m.endFlux, { node: p.selNode ?? m.nodes.length, q: 0 }])}>+ end flux</button>
        <div className="hint"><b>Positive = heat flowing INTO the body.</b> Load = q*·A at the node.</div>
      </Section>
      <Section title="Point heat sources" open={m.pointHeat.length > 0}>
        {m.pointHeat.map((b, i) => <div className="row" key={i}>node <NumInput value={b.node} onChange={v => u('pointHeat', swap(m.pointHeat, i, { node: Math.round(v) }))} width={44} /> q <NumInput value={b.q} onChange={v => u('pointHeat', swap(m.pointHeat, i, { q: v }))} width={64} /> {U.heat}<button className="icon danger" onClick={() => u('pointHeat', del(m.pointHeat, i))}>✕</button></div>)}
        <button className="add" onClick={() => u('pointHeat', [...m.pointHeat, { node: p.selNode ?? 1, q: 0 }])}>+ point heat</button>
      </Section>
      <Section title="Plot options">
        <label>Analytical overlay <select value={m.analytic ?? 'none'} onChange={e => u('analytic', e.target.value as Model1D['analytic'])}><option value="none">none</option><option value="fin">uniform fin</option><option value="wallGen">wall with generation</option></select></label>
      </Section>
      <Pasteboxes nodeHint="one x per line (an optional leading node number is ignored when there are two columns: “n, x”)" elHint="i, j, k, A, P, h, T∞, Q, q*lat per line (only i, j are required; defaults k=1, A=1, others 0)"
        onNodes={rows => { u('nodes', rows.map(r => (r.length >= 2 ? r[1] : r[0]))); return null; }}
        onElements={rows => { u('elements', rows.map(r => { const o = r.length >= 3 && r.length > 9 ? r.slice(1) : r; return newElement1D([o[0], o[1]], { k: o[2] ?? 1, A: o[3] ?? 1, P: o[4] ?? 0, h: o[5] ?? 0, Tinf: o[6] ?? 0, Q: o[7] ?? 0, qLat: o[8] ?? 0 }); })); return null; }} />
    </div>
  );
}

function deleteNode1D(m: Model1D, n: number): Model1D {
  const sh = (k: number) => (k > n ? k - 1 : k);
  return { ...m, nodes: m.nodes.filter((_, i) => i + 1 !== n), elements: m.elements.filter(e => !e.nodes.includes(n)).map(e => ({ ...e, nodes: [sh(e.nodes[0]), sh(e.nodes[1])] as [number, number] })),
    prescribed: m.prescribed.filter(b => b.node !== n).map(b => ({ ...b, node: sh(b.node) })), pointHeat: m.pointHeat.filter(b => b.node !== n).map(b => ({ ...b, node: sh(b.node) })),
    endConv: m.endConv.filter(b => b.node !== n).map(b => ({ ...b, node: sh(b.node) })), endFlux: m.endFlux.filter(b => b.node !== n).map(b => ({ ...b, node: sh(b.node) })) };
}
export function deleteNode2D(m: Model2D, n: number): Model2D {
  const sh = (k: number) => (k > n ? k - 1 : k);
  return { ...m, nodes: m.nodes.filter((_, i) => i + 1 !== n), elements: m.elements.filter(e => !e.nodes.includes(n)).map(e => ({ ...e, nodes: e.nodes.map(sh) as [number, number, number] })),
    prescribed: m.prescribed.filter(b => b.node !== n).map(b => ({ ...b, node: sh(b.node) })), pointHeat: m.pointHeat.filter(b => b.node !== n).map(b => ({ ...b, node: sh(b.node) })),
    edgeFlux: m.edgeFlux.filter(b => b.n1 !== n && b.n2 !== n).map(b => ({ ...b, n1: sh(b.n1), n2: sh(b.n2) })), edgeConv: m.edgeConv.filter(b => b.n1 !== n && b.n2 !== n).map(b => ({ ...b, n1: sh(b.n1), n2: sh(b.n2) })) };
}

// ------------------------------------------------------------------ 2D ----
type Side = 'left' | 'right' | 'bottom' | 'top';
type SideKind = 'T' | 'flux' | 'conv';

/** Apply a boundary condition to every node / boundary edge lying on one side of the bounding box. */
export function applyToSide(m: Model2D, side: Side, kind: SideKind, v: { T: number; q: number; h: number; Tinf: number }): Model2D {
  const xs = m.nodes.map(n => n.x), ys = m.nodes.map(n => n.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const tol = 1e-9 * Math.max(x1 - x0, y1 - y0, 1e-12);
  const on = (i: number) => { const n = m.nodes[i - 1]; return side === 'left' ? Math.abs(n.x - x0) < tol : side === 'right' ? Math.abs(n.x - x1) < tol : side === 'bottom' ? Math.abs(n.y - y0) < tol : Math.abs(n.y - y1) < tol; };
  if (kind === 'T') {
    const nodes = m.nodes.map((_, i) => i + 1).filter(on);
    return { ...m, prescribed: [...m.prescribed.filter(b => !nodes.includes(b.node)), ...nodes.map(node => ({ node, T: v.T }))] };
  }
  const edges = boundaryEdges(m.elements).filter(([a, b]) => on(a) && on(b));
  const same = (b: { n1: number; n2: number }) => edges.some(([a, c]) => (a === b.n1 && c === b.n2) || (a === b.n2 && c === b.n1));
  return kind === 'flux'
    ? { ...m, edgeFlux: [...m.edgeFlux.filter(b => !same(b)), ...edges.map(([n1, n2]) => ({ n1, n2, q: v.q }))] }
    : { ...m, edgeConv: [...m.edgeConv.filter(b => !same(b)), ...edges.map(([n1, n2]) => ({ n1, n2, h: v.h, Tinf: v.Tinf }))] };
}

export function Editor2D(p: EditorProps) {
  const m = p.model as Model2D;
  const { upd } = p;
  const u = <K extends keyof Model2D>(k: K, v: Model2D[K]) => upd(mm => ({ ...(mm as Model2D), [k]: v }));
  const U = UNIT_INFO[m.units];
  const bad = new Set(p.issues.filter(i => i.severity === 'error' && i.element).map(i => i.element));
  const [g, setG] = useState({ x0: 0, y0: 0, Lx: 1, Ly: 1, nx: 4, ny: 4, diagonal: '/' as Diagonal, iface: '' as string });
  const [side, setSide] = useState<{ side: Side; kind: SideKind; T: number; q: number; h: number; Tinf: number }>({ side: 'left', kind: 'T', T: 0, q: 0, h: 10, Tinf: 20 });
  const [edgeForm, setEdgeForm] = useState({ q: 0, h: 10, Tinf: 20 });
  const [reg, setReg] = useState({ xmin: '', xmax: '', ymin: '', ymax: '', mat: 1 });
  const setEl = (i: number, patch: Partial<Element2D>) => u('elements', swap(m.elements, i, patch));
  const e = p.selEdge;
  return (
    <div>
      <CommonHeader model={m} upd={upd} />
      <Section title="Defaults" open>
        <div className="row"><label>thickness t <NumInput value={m.t} onChange={v => u('t', v)} width={64} /> {U.length}</label><label>generation Q <NumInput value={m.Q} onChange={v => u('Q', v)} width={64} /> {U.gen}</label></div>
      </Section>
      <Section title="Materials" open>
        <table className="grid compact"><thead><tr><th>#</th><th>name</th><th>k_xx</th><th>k_yy</th><th></th></tr></thead><tbody>
          {m.materials.map((x, i) => <tr key={i}><td>{i + 1}</td><td><input value={x.name} style={{ width: 90 }} onChange={ev => u('materials', swap(m.materials, i, { name: ev.target.value }))} /></td>
            <td><NumInput value={x.kxx} onChange={v => u('materials', swap(m.materials, i, { kxx: v }))} width={64} /></td><td><NumInput value={x.kyy} onChange={v => u('materials', swap(m.materials, i, { kyy: v }))} width={64} /></td>
            <td><button className="icon danger" disabled={m.materials.length < 2} onClick={() => upd(mm => { const q = mm as Model2D; return { ...q, materials: del(q.materials, i), elements: q.elements.map(el => ({ ...el, mat: el.mat === i ? 0 : el.mat > i ? el.mat - 1 : el.mat })) }; })}>✕</button></td></tr>)}</tbody></table>
        <div className="hint">k in {U.k}. Different k_xx and k_yy make the material orthotropic.</div>
        <button className="add" onClick={() => u('materials', [...m.materials, { name: `Material ${m.materials.length + 1}`, kxx: m.materials[0]?.kxx ?? 1, kyy: m.materials[0]?.kyy ?? 1 }])}>+ material</button>
      </Section>
      <Section title="Rectangle mesh generator" open={m.nodes.length === 0}>
        <div className="row">{(['x0', 'y0', 'Lx', 'Ly'] as const).map(f => <label key={f}>{f} <NumInput value={g[f]} onChange={v => setG({ ...g, [f]: v })} width={54} /></label>)}</div>
        <div className="row"><label>cells in x <NumInput value={g.nx} onChange={v => setG({ ...g, nx: Math.max(1, Math.round(v)) })} width={44} /></label><label>in y <NumInput value={g.ny} onChange={v => setG({ ...g, ny: Math.max(1, Math.round(v)) })} width={44} /></label>
          <label>diagonal <select value={g.diagonal} onChange={ev => setG({ ...g, diagonal: ev.target.value as Diagonal })}><option value="/">/ (all the same)</option><option value="\">\ (all the same)</option><option value="alternating">alternating</option><option value="cross">cross (centre node)</option></select></label></div>
        <div className="row"><label title="a mesh line is forced at this x; elements with x greater than it get material 2">material interface at x = <input value={g.iface} onChange={ev => setG({ ...g, iface: ev.target.value })} placeholder="(none)" style={{ width: 70 }} /></label>
          <span className="hint">needs ≥ 2 materials</span></div>
        <button className="primary" onClick={() => {
          const xi = Number(g.iface);
          let xs: number[] | undefined;
          if (g.iface.trim() !== '' && Number.isFinite(xi) && xi > g.x0 && xi < g.x0 + g.Lx) {
            // keep the requested cell counts: split the cells proportionally on each side of the interface
            const nL = Math.max(1, Math.round((g.nx * (xi - g.x0)) / g.Lx)), nR = Math.max(1, g.nx - nL);
            xs = [...Array.from({ length: nL + 1 }, (_, i) => g.x0 + ((xi - g.x0) * i) / nL), ...Array.from({ length: nR }, (_, i) => xi + ((g.x0 + g.Lx - xi) * (i + 1)) / nR)];
          }
          const mesh = generateRect({ ...g, xs }, xc => (xs && g.iface.trim() !== '' && xc > xi ? Math.min(1, m.materials.length - 1) : 0));
          upd(mm => ({ ...(mm as Model2D), nodes: mesh.nodes, elements: mesh.elements, prescribed: [], pointHeat: [], edgeFlux: [], edgeConv: [] }));
        }}>Generate mesh (replaces nodes, elements and BCs)</button>
        <div className="hint">The result is an ordinary mesh you can still edit by hand.</div>
      </Section>
      <Section title="Boundary conditions by side" open={m.nodes.length > 0}>
        <div className="row"><select value={side.side} onChange={ev => setSide({ ...side, side: ev.target.value as Side })}>{['left', 'right', 'bottom', 'top'].map(s => <option key={s}>{s}</option>)}</select>
          <select value={side.kind} onChange={ev => setSide({ ...side, kind: ev.target.value as SideKind })}><option value="T">prescribed T</option><option value="flux">heat flux (into body)</option><option value="conv">convection</option></select></div>
        <div className="row">{side.kind === 'T' && <label>T <NumInput value={side.T} onChange={T => setSide({ ...side, T })} width={60} /></label>}
          {side.kind === 'flux' && <label>q* <NumInput value={side.q} onChange={q => setSide({ ...side, q })} width={60} /></label>}
          {side.kind === 'conv' && <><label>h <NumInput value={side.h} onChange={h => setSide({ ...side, h })} width={60} min={0} /></label><label>T∞ <NumInput value={side.Tinf} onChange={Tinf => setSide({ ...side, Tinf })} width={60} /></label></>}
          <button onClick={() => upd(mm => applyToSide(mm as Model2D, side.side, side.kind, side))} disabled={!m.nodes.length}>apply to the {side.side} side</button></div>
        <div className="hint">Applies to every node (or boundary edge) on that side of the bounding box. Sides with no condition are insulated.</div>
      </Section>
      <Section title="Draw / edit on the canvas" open>
        <div className="row tabs">{([['select', 'select'], ['addNode', 'add nodes'], ['addTri', 'add triangle'], ['pickEdge', 'pick boundary edge']] as const).map(([k, l]) => <button key={k} className={p.mode === k ? 'active' : ''} onClick={() => p.setMode(k)}>{l}</button>)}</div>
        <div className="row"><label>snap to grid <NumInput value={p.snap} onChange={p.setSnap} width={56} min={0} /> <span className="hint">(0 = free)</span></label></div>
        {e && <div className="edgecard"><b>Edge {e[0]}–{e[1]}</b>
          <div className="row"><label>q* <NumInput value={edgeForm.q} onChange={q => setEdgeForm({ ...edgeForm, q })} width={56} /></label><button onClick={() => u('edgeFlux', [...m.edgeFlux, { n1: e[0], n2: e[1], q: edgeForm.q }])}>add flux</button></div>
          <div className="row"><label>h <NumInput value={edgeForm.h} onChange={h => setEdgeForm({ ...edgeForm, h })} width={50} min={0} /></label><label>T∞ <NumInput value={edgeForm.Tinf} onChange={Tinf => setEdgeForm({ ...edgeForm, Tinf })} width={50} /></label><button onClick={() => u('edgeConv', [...m.edgeConv, { n1: e[0], n2: e[1], h: edgeForm.h, Tinf: edgeForm.Tinf }])}>add convection</button></div>
          <button onClick={() => { u('edgeFlux', m.edgeFlux.filter(b => !((b.n1 === e[0] && b.n2 === e[1]) || (b.n1 === e[1] && b.n2 === e[0])))); }}>clear flux on this edge</button>{' '}
          <button onClick={() => { u('edgeConv', m.edgeConv.filter(b => !((b.n1 === e[0] && b.n2 === e[1]) || (b.n1 === e[1] && b.n2 === e[0])))); }}>clear convection</button>{' '}<button onClick={() => p.setSelEdge(null)}>deselect</button></div>}
        {p.selNode && <div className="edgecard"><b>Node {p.selNode}</b>
          <div className="row"><button onClick={() => u('prescribed', [...m.prescribed.filter(b => b.node !== p.selNode), { node: p.selNode!, T: 0 }])}>fix temperature here</button><button onClick={() => u('pointHeat', [...m.pointHeat, { node: p.selNode!, q: 0 }])}>add point heat</button>
            <button className="danger" onClick={() => upd(mm => deleteNode2D(mm as Model2D, p.selNode!))}>delete node</button></div></div>}
      </Section>
      <Section title={`Nodes (${m.nodes.length})`}>
        <Paged rows={m.nodes.map((n, i) => ({ n, i }))} head={<tr><th>#</th><th>x</th><th>y</th><th></th></tr>}
          render={({ n, i }) => <tr key={i} className={p.selNode === i + 1 ? 'sel' : ''}><td>{i + 1}</td><td><NumInput value={n.x} onChange={v => u('nodes', swap(m.nodes, i, { x: v }))} width={70} /></td><td><NumInput value={n.y} onChange={v => u('nodes', swap(m.nodes, i, { y: v }))} width={70} /></td>
            <td><button className="icon danger" onClick={() => upd(mm => deleteNode2D(mm as Model2D, i + 1))}>✕</button></td></tr>} />
        <button className="add" onClick={() => u('nodes', [...m.nodes, { x: 0, y: 0 }])}>+ add node</button>
      </Section>
      <Section title={`Elements (${m.elements.length})`}>
        <Paged rows={m.elements.map((el, i) => ({ el, i }))} pageSize={12} head={<tr><th>#</th><th>i</th><th>j</th><th>m</th><th>mat</th><th>t</th><th>Q</th><th></th></tr>}
          render={({ el, i }) => <tr key={i} className={(p.selE === i + 1 ? 'sel ' : '') + (bad.has(i + 1) ? 'badrow' : '')}><td>{i + 1}</td>
            {[0, 1, 2].map(k => <td key={k}><NumInput value={el.nodes[k]} width={36} onChange={v => { const nn = [...el.nodes] as [number, number, number]; nn[k] = Math.round(v); setEl(i, { nodes: nn }); }} /></td>)}
            <td><NumInput value={el.mat + 1} width={30} onChange={v => setEl(i, { mat: Math.max(0, Math.round(v) - 1) })} /></td>
            <td><input style={{ width: 46 }} placeholder="def." value={el.t ?? ''} onChange={ev => setEl(i, { t: ev.target.value === '' ? undefined : Number(ev.target.value) })} /></td>
            <td><input style={{ width: 46 }} placeholder="def." value={el.Q ?? ''} onChange={ev => setEl(i, { Q: ev.target.value === '' ? undefined : Number(ev.target.value) })} /></td>
            <td><button className="icon danger" onClick={() => u('elements', del(m.elements, i))}>✕</button></td></tr>} />
        <div className="hint">Clockwise triangles are fixed automatically (with a notice). Blank t / Q use the defaults.</div>
        <details className="paste"><summary>Assign material by region</summary>
          <div className="row">{(['xmin', 'xmax', 'ymin', 'ymax'] as const).map(f => <label key={f}>{f} <input style={{ width: 50 }} value={reg[f]} onChange={ev => setReg({ ...reg, [f]: ev.target.value })} placeholder="any" /></label>)}<label>material # <NumInput value={reg.mat} onChange={v => setReg({ ...reg, mat: Math.round(v) })} width={34} /></label></div>
          <button onClick={() => upd(mm => { const q = mm as Model2D; const inr = (v: number, lo: string, hi: string) => (lo === '' || v >= Number(lo)) && (hi === '' || v <= Number(hi));
            return { ...q, elements: q.elements.map(el => { const c = el.nodes.reduce((s, n) => ({ x: s.x + (q.nodes[n - 1]?.x ?? 0) / 3, y: s.y + (q.nodes[n - 1]?.y ?? 0) / 3 }), { x: 0, y: 0 }); return inr(c.x, reg.xmin, reg.xmax) && inr(c.y, reg.ymin, reg.ymax) ? { ...el, mat: Math.max(0, Math.min(q.materials.length - 1, reg.mat - 1)) } : el; }) }; })}>assign (by element centroid)</button>
        </details>
      </Section>
      <Section title="Prescribed temperatures, point heat" open>
        {m.prescribed.slice(0, 40).map((b, i) => <div className="row" key={i}>node <NumInput value={b.node} onChange={v => u('prescribed', swap(m.prescribed, i, { node: Math.round(v) }))} width={44} /> T = <NumInput value={b.T} onChange={v => u('prescribed', swap(m.prescribed, i, { T: v }))} width={64} /> {U.temp}<button className="icon danger" onClick={() => u('prescribed', del(m.prescribed, i))}>✕</button></div>)}
        {m.prescribed.length > 40 && <div className="hint">… {m.prescribed.length - 40} more (edit them via the JSON export)</div>}
        <button className="add" onClick={() => u('prescribed', [...m.prescribed, { node: p.selNode ?? 1, T: 0 }])}>+ prescribed T</button>
        {m.pointHeat.map((b, i) => <div className="row" key={i}>node <NumInput value={b.node} onChange={v => u('pointHeat', swap(m.pointHeat, i, { node: Math.round(v) }))} width={44} /> q = <NumInput value={b.q} onChange={v => u('pointHeat', swap(m.pointHeat, i, { q: v }))} width={64} /> {U.heat}<button className="icon danger" onClick={() => u('pointHeat', del(m.pointHeat, i))}>✕</button></div>)}
        <button className="add" onClick={() => u('pointHeat', [...m.pointHeat, { node: p.selNode ?? 1, q: 0 }])}>+ point heat</button>
      </Section>
      <Section title={`Edge conditions (${m.edgeFlux.length + m.edgeConv.length})`}>
        {m.edgeFlux.slice(0, 40).map((b, i) => <div className="row" key={'f' + i}>flux on <NumInput value={b.n1} onChange={v => u('edgeFlux', swap(m.edgeFlux, i, { n1: Math.round(v) }))} width={40} />–<NumInput value={b.n2} onChange={v => u('edgeFlux', swap(m.edgeFlux, i, { n2: Math.round(v) }))} width={40} /> q* <NumInput value={b.q} onChange={v => u('edgeFlux', swap(m.edgeFlux, i, { q: v }))} width={60} /><button className="icon danger" onClick={() => u('edgeFlux', del(m.edgeFlux, i))}>✕</button></div>)}
        {m.edgeConv.slice(0, 40).map((b, i) => <div className="row" key={'c' + i}>conv on <NumInput value={b.n1} onChange={v => u('edgeConv', swap(m.edgeConv, i, { n1: Math.round(v) }))} width={40} />–<NumInput value={b.n2} onChange={v => u('edgeConv', swap(m.edgeConv, i, { n2: Math.round(v) }))} width={40} /> h <NumInput value={b.h} onChange={v => u('edgeConv', swap(m.edgeConv, i, { h: v }))} width={54} min={0} /> T∞ <NumInput value={b.Tinf} onChange={v => u('edgeConv', swap(m.edgeConv, i, { Tinf: v }))} width={54} /><button className="icon danger" onClick={() => u('edgeConv', del(m.edgeConv, i))}>✕</button></div>)}
        <div className="hint"><b>Flux is positive INTO the body.</b> An edge must be a boundary edge of exactly one triangle. Edges not listed are insulated.</div>
        <button className="add" onClick={() => u('edgeFlux', [...m.edgeFlux, { n1: 1, n2: 2, q: 0 }])}>+ flux edge</button> <button className="add" onClick={() => u('edgeConv', [...m.edgeConv, { n1: 1, n2: 2, h: 1, Tinf: 0 }])}>+ convection edge</button>
      </Section>
      <Pasteboxes nodeHint="“x, y” per line (a leading node number is ignored when there are 3 columns)" elHint="“i, j, m, material” per line (material optional, 1-based; a leading element number is ignored with 5 columns)"
        onNodes={rows => { u('nodes', rows.map(r => (r.length >= 3 ? { x: r[1], y: r[2] } : { x: r[0], y: r[1] ?? 0 }))); return null; }}
        onElements={rows => { u('elements', rows.map(r => { const o = r.length >= 5 ? r.slice(1) : r; return { nodes: [o[0], o[1], o[2]] as [number, number, number], mat: Math.max(0, (o[3] ?? 1) - 1) }; })); return null; }} />
    </div>
  );
}
