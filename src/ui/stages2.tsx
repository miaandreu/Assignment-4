import { useEffect, useMemo, useRef, useState } from 'react';
import { Matrix } from '../linalg';
import { DENSE_K_MAX } from '../fem/analyze';
import type { Analysis } from '../fem/types';
import { UNIT_INFO } from '../model/units';
import { ElementPicker, idLabel, NotSolved, Paged, Say, Sub, Why, type StageProps } from './common';
import { makeFactorBase, MatrixView, Tex, tLabel, tLabels, useDisplay, useNum, VectorView } from './Tex';
import { fmtNum } from './format';

const BLUE = '#2563eb', ORANGE = '#c2410c', HL = '#fde68a';

/** Canvas picture of the nonzero pattern of [K] (works without a dense matrix, so it scales to big meshes). */
export function SparsePattern({ a }: { a: Analysis }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const n = a.ndof;
  const px = Math.max(1, Math.min(6, Math.floor(480 / n)));
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext('2d')!;
    const size = Math.min(n * px, 480 + 40);
    c.width = c.height = size;
    ctx.fillStyle = getComputedStyle(document.body).backgroundColor; ctx.fillRect(0, 0, size, size);
    const sc = size / n;
    const w = Math.max(1, sc);
    ctx.fillStyle = BLUE;
    for (const el of a.elements) for (const i of el.ids) for (const j of el.ids) ctx.fillRect(i * sc, j * sc, w, w);
  }, [a, n, px]);
  return <canvas ref={ref} className="sparse" role="img" aria-label={`Nonzero pattern of the global matrix, ${n} by ${n}`} />;
}

// ---------------------------------------------------------------- Stage 4 ----
export function Stage4({ a, selE, setSelE }: StageProps) {
  const [k, setK] = useState(1);
  const nE = a.elements.length;
  const kk = Math.max(1, Math.min(k, nE));
  const d = useDisplay();
  const dense = a.Kdense !== null;
  const run = useMemo(() => {
    if (!dense) return null;
    const n = a.ndof, cond = new Matrix(n, n), conv = new Matrix(n, n);
    for (let e = 0; e < kk; e++) { const el = a.elements[e];
      el.ids.forEach((gi, i) => el.ids.forEach((gj, j) => { cond.add(gi, gj, el.kc.get(i, j)); conv.add(gi, gj, el.kh.get(i, j) + el.kEnd.get(i, j)); })); }
    const sum = new Matrix(n, n); for (let i = 0; i < sum.data.length; i++) sum.data[i] = cond.data[i] + conv.data[i];
    return { cond, conv, sum };
  }, [a, kk, dense]);
  if (!a.valid) return <NotSolved a={a} />;
  const el = a.elements[kk - 1];
  const lab = tLabels(el.ids), all = tLabels(Array.from({ length: a.ndof }, (_, i) => i));
  const touched = new Set<string>(); el.ids.forEach(i => el.ids.forEach(j => touched.add(`${i},${j}`)));
  const convHere = (i: number, j: number) => { const li = el.ids.indexOf(i), lj = el.ids.indexOf(j); return li >= 0 && lj >= 0 && Math.abs(el.kh.get(li, lj) + el.kEnd.get(li, lj)) > 0; };
  const fill = (i: number, j: number) => (touched.has(`${i},${j}`) ? HL : undefined);
  const color = (i: number, j: number) => (touched.has(`${i},${j}`) ? (convHere(i, j) ? ORANGE : BLUE) : undefined);
  const expanded = (() => { const M = new Matrix(a.ndof, a.ndof); el.ids.forEach((gi, i) => el.ids.forEach((gj, j) => M.add(gi, gj, el.k.get(i, j)))); return M; })();
  const fb = a.model.dim === '1D' ? makeFactorBase(a.elements[0].k.get(0, 0) / 2) : null;
  const fbK = a.model.dim === '1D' ? makeFactorBase((a.elements[0] as { A: number; k_xx: number; L: number }).A * (a.elements[0] as { k_xx: number }).k_xx / (a.elements[0] as { L: number }).L) : null;
  void fb;
  return (
    <div>
      <Why>The global conductivity matrix [K] describes the whole body. It is built by <b>direct stiffness assembly</b>: every element matrix is added into [K] at the rows and columns given by its ID array.
        Nodes shared by several elements receive several contributions, which add; this is how neighbouring elements become coupled.</Why>
      <Sub n={1} title="Connectivity table and ID arrays">
        <Paged rows={a.elements} head={<tr><th>e</th><th>nodes</th><th>ID array</th></tr>} render={e => <tr key={e.e} className={e.e === kk ? 'sel' : ''}><td>{e.e}</td><td>{e.nodes.join(', ')}</td><td>{idLabel(e.ids)}</td></tr>} />
        <Say>Element matrix entry (a, b) goes to global position (ID<sub>a</sub>, ID<sub>b</sub>).</Say>
      </Sub>
      <Sub n={2} title={`Adding element ${kk} of ${nE}`}>
        <div className="row">
          <button onClick={() => { setK(Math.max(1, kk - 1)); setSelE(Math.max(1, kk - 1)); }} disabled={kk <= 1}>◀ previous element</button>
          <button onClick={() => { setK(Math.min(nE, kk + 1)); setSelE(Math.min(nE, kk + 1)); }} disabled={kk >= nE}>next element ▶</button>
          <button onClick={() => { setK(nE); setSelE(nE); }}>all elements</button>
          <span className="muted">element {selE} is selected elsewhere; use the picker in step 3 to jump</span>
        </div>
        <Say>Element {kk} has ID array ({idLabel(el.ids)}), so its entries are added at rows and columns {el.ids.map(i => i + 1).join(', ')}.</Say>
        <MatrixView M={el.k.toRows()} rowLabels={lab} colLabels={lab} caption={`element matrix [k] of element ${kk}`} factorBase={el.dim === '1D' ? makeFactorBase(el.k.get(0, 0) > 0 ? el.kc.get(0, 0) : 1) : null} />
        {dense && <>
          <Say>Expanded to global size (zeros are faint):</Say>
          <MatrixView M={expanded} rowLabels={all} colLabels={all} rowNode={all.map((_, i) => i + 1)} colNode={all.map((_, i) => i + 1)} defaultFilter={a.ndof > 12 ? el.nodes.join(', ') : ''}
            color={(i, j) => (touched.has(`${i},${j}`) ? (convHere(i, j) ? ORANGE : BLUE) : undefined)} caption={`element ${kk} spread into the ${a.ndof}×${a.ndof} global matrix`} />
          <Say>Running sum [K] after elements 1…{kk} (cells touched by element {kk} are highlighted; <span style={{ color: BLUE }}>blue = conduction</span>, <span style={{ color: ORANGE }}>orange = convection</span>):</Say>
          <MatrixView M={run!.sum} rowLabels={all} colLabels={all} rowNode={all.map((_, i) => i + 1)} colNode={all.map((_, i) => i + 1)} defaultFilter={a.ndof > 12 ? el.nodes.join(', ') : ''}
            fill={fill} color={color} caption={`[K] after element ${kk}`} factorBase={fbK} />
        </>}
        {!dense && <div className="banner info">This model has {a.ndof} DOFs, more than {DENSE_K_MAX}, so the dense matrix is not drawn. Global [K] is stored in <b>banded symmetric form</b> (half-bandwidth {a.halfBand}); the picture below shows where it is nonzero.</div>}
      </Sub>
      <Sub n={3} title="Complete global conductivity matrix [K]">
        {dense ? <MatrixView M={a.Kdense!} rowLabels={all} colLabels={all} rowNode={all.map((_, i) => i + 1)} colNode={all.map((_, i) => i + 1)} factorBase={fbK}
          caption={`[K] (${a.ndof}×${a.ndof}), symmetric (asymmetry ${a.Kdense!.asymmetry().toExponential(1)}). Row sums of the conduction part are zero; convection makes [K] positive definite.`} /> : null}
        {a.ndof > 12 && <><Say>Nonzero pattern (each dot is a coupled pair of nodes):</Say><SparsePattern a={a} /></>}
        <Say>[K] has {a.ndof}×{a.ndof} entries. Its half-bandwidth is {a.halfBand}; a good node numbering keeps it small, which keeps the solve fast.{d.fmt.mode === 'sig' ? '' : ''}</Say>
      </Sub>
    </div>
  );
}

// ---------------------------------------------------------------- Stage 5 ----
export function Stage5({ a, selE, setSelE }: StageProps) {
  const { n } = useNum();
  if (!a.valid) return <NotSolved a={a} />;
  const U = UNIT_INFO[a.model.units];
  const el = a.elements[selE - 1];
  const byDof = new Map<number, typeof a.fSources>();
  for (const s of a.fSources) (byDof.get(s.dof) ?? byDof.set(s.dof, []).get(s.dof)!).push(s);
  const rows = Array.from({ length: a.ndof }, (_, i) => i);
  const point = a.fSources.filter(s => s.kind === 'point');
  const all = tLabels(rows);
  return (
    <div>
      <Why>Heat can enter the body by internal generation, a specified flux on a surface, a point source, or through the fluid (convection). The FEM turns each of these into
        <b> equivalent nodal heat rates</b>: the amount of heat assigned to each node so that the total heat and its distribution match the real loading. Convection is special: it adds to the
        load vector (h T∞ terms) <i>and</i> to [K] (the h terms, already shown in step 4).</Why>
      <Sub n={1} title={`Loads on element ${selE}`}>
        <ElementPicker a={a} selE={selE} setSelE={setSelE} />
        {el.loads.length === 0 ? <Say>No load acts on element {selE}.</Say> : el.loads.map((t, i) => (
          <div key={i} className="loadcard"><b>{t.label}</b>: nodes {t.dofs.map(d => d + 1).join(', ')} each receive {t.values.map(v => n(v)).join(', ')} {U.heat}
            <span className="muted"> (details in step 3, sub-step {a.model.dim === '1D' ? 5 : 7})</span></div>
        ))}
        <MatrixView M={el.f.map(v => [v])} rowLabels={tLabels(el.ids)} colLabels={[{ tex: '', text: 'f' }]} noFactor caption={`{f} of element ${selE} (${U.heat})`} />
      </Sub>
      <Sub n={2} title="Point heat sources">
        {point.length === 0 ? <Say>No point sources.</Say> : <ul>{point.map((s, i) => <li key={i}>{s.value} {U.heat} added directly to node {s.dof + 1}</li>)}</ul>}
      </Sub>
      <Sub n={3} title="Global load vector {F}: every entry traced to its origin">
        <Paged rows={rows} pageSize={25} head={<tr><th>node (DOF)</th><th style={{ textAlign: 'left' }}>contributions ({U.heat})</th><th>F</th></tr>}
          render={i => { const src = byDof.get(i) ?? []; return (
            <tr key={i}><td>{tLabel(i).text}</td>
              <td style={{ textAlign: 'left' }}>{src.length ? src.map((s, k) => <span key={k} style={{ fontWeight: s.label.includes(`element ${selE}`) ? 700 : 400 }}>{k > 0 ? ' + ' : ''}{fmtNum(s.value, { mode: 'sig', digits: 5 })} <span className="muted">({s.label})</span></span>) : <span className="muted">0</span>}</td>
              <td>{fmtNum(a.F[i], { mode: 'sig', digits: 5 })}</td></tr>); }} />
        {a.ndof <= 24 && <VectorView values={Array.from(a.F)} labels={all} caption={`{F} (${U.heat})`} />}
      </Sub>
    </div>
  );
}

// ---------------------------------------------------------------- Stage 6 ----
export function Stage6({ a, bc, setBc }: StageProps) {
  const { n } = useNum();
  const d = useDisplay();
  if (!a.valid) return <NotSolved a={a} />;
  const U = UNIT_INFO[a.model.units];
  const fixedSet = new Set(a.fixed.map(f => f.dof));
  const all = tLabels(Array.from({ length: a.ndof }, (_, i) => i));
  const fb = a.model.dim === '1D' ? (() => { const e = a.elements[0] as { A: number; k_xx: number; L: number }; return makeFactorBase((e.A * e.k_xx) / e.L); })() : null;
  const small = a.logan !== null;
  const wins = a.fixed.filter(f => f.withConvection);
  return (
    <div>
      <Why>The equations [K]{'{T}'} = {'{F}'} cannot be solved yet: without a known temperature somewhere (or convection to a fluid) the problem has no unique answer.
        At a node where the temperature is prescribed, the right-hand side is not a known number but an <b>unknown heat flow</b> R (the heat that must be supplied to hold the temperature).
        We therefore separate the <b>known</b> temperatures from the <b>unknown</b> ones and reduce the system to one that involves only unknowns.</Why>
      <Sub n={1} title="Known and unknown temperatures">
        <table className="grid compact"><thead><tr><th>known (prescribed)</th><th>unknown (to be solved)</th></tr></thead><tbody><tr>
          <td style={{ textAlign: 'left' }}>{a.fixed.length ? a.fixed.map(f => `t${f.dof + 1} = ${f.T} ${U.temp}`).join(', ') : 'none (convection fixes the level instead)'}</td>
          <td style={{ textAlign: 'left' }}>{a.free.length > 30 ? `${a.free.length} unknowns (t${a.free[0] + 1}, t${a.free[1] + 1}, …)` : a.free.map(i => `t${i + 1}`).join(', ') || 'none'}</td></tr></tbody></table>
        {wins.length > 0 && <div className="banner info">Prescribed value wins at node{wins.length > 1 ? 's' : ''} {wins.map(w => w.dof + 1).join(', ')}: convection also acts there, but the temperature is fixed, so convection there only changes the heat flow R.</div>}
        {a.fixed.length === 0 && <div className="banner ok">No prescribed temperature: the model is held in place by convection alone (it adds a positive amount to the diagonal of [K], so [K] is no longer singular).</div>}
        {small && <>
          <Say>Before the reduction the system reads, with {'{R}'} the unknown heat flows at the known-temperature nodes (the analogue of support reactions):</Say>
          <MatrixView M={a.Kdense!} rowLabels={all} colLabels={all} rowNode={all.map((_, i) => i + 1)} colNode={all.map((_, i) => i + 1)} factorBase={fb} caption="[K]" />
          <RhsTex a={a} />
        </>}
      </Sub>
      <Sub n={2} title="Choose a method (they must give the same temperatures)">
        <div className="row"><button className={bc === 'logan' ? 'active' : ''} onClick={() => setBc('logan')}>Logan’s method (Eqs. 13.4.41, 13.4.48)</button>
          <button className={bc === 'partition' ? 'active' : ''} onClick={() => setBc('partition')}>Partition method (K<sub>ff</sub>)</button></div>
        {a.methodDifference !== null && <div className="muted">Check: the two methods differ by at most {a.methodDifference.toExponential(1)} in any temperature.</div>}
      </Sub>
      {bc === 'logan' ? (
        <Sub n={3} title="Logan’s method: keep the size, modify rows and columns">
          <ol>
            <li>For each known temperature t<sub>c</sub>: zero row c and column c of [K], put <b>1</b> on the diagonal, and put the known value t<sub>c</sub> on the right-hand side.</li>
            <li>For every other row i: the term K<sub>ic</sub> t<sub>c</sub> is known, so move it to the right: F<sub>i</sub> ← F<sub>i</sub> − K<sub>ic</sub> t<sub>c</sub>.</li>
          </ol>
          {a.fixed.map(f => a.free.filter(i => Math.abs(a.K.get(i, f.dof)) > 0).slice(0, 8).map(i =>
            <div key={`${f.dof}-${i}`} className="muted">row {i + 1}: −K<sub>{i + 1},{f.dof + 1}</sub>·t<sub>{f.dof + 1}</sub> = −({n(a.K.get(i, f.dof))})({n(f.T)}) = {n(-a.K.get(i, f.dof) * f.T)} moved to the right</div>))}
          {small ? <LoganSystem a={a} fb={d.factor ? fb : null} /> : <Say>This model has {a.ndof} DOFs (more than {DENSE_K_MAX}), so the modified matrix is applied implicitly inside the banded solver rather than drawn.</Say>}
        </Sub>
      ) : (
        <Sub n={3} title="Partition method: strike out the known rows and columns">
          <Say>Reorder (conceptually) so that unknown temperatures come first: <Tex tex={String.raw`\begin{bmatrix}K_{ff}&K_{fc}\\K_{cf}&K_{cc}\end{bmatrix}\begin{Bmatrix}T_f\\T_c\end{Bmatrix}=\begin{Bmatrix}F_f\\F_c+R\end{Bmatrix}`} />. The first block row involves no unknown heat flow:{' '}
            <Tex tex={String.raw`K_{ff}\,T_f=F_f-K_{fc}\,T_c`} />.</Say>
          {small ? <>
            <MatrixView M={a.Kdense!} rowLabels={all} colLabels={all} rowNode={all.map((_, i) => i + 1)} colNode={all.map((_, i) => i + 1)} factorBase={fb}
              strikeRows={fixedSet} strikeCols={fixedSet} caption="[K] with the known rows and columns struck out (they are removed from the reduced system)" />
            {a.free.length > 0 && <>
              <MatrixView M={a.partition!.Kff} rowLabels={tLabels(a.free)} colLabels={tLabels(a.free)} factorBase={fb} caption="K_ff (reduced matrix)" />
              <MatrixView M={a.partition!.Ff.map((v, i) => [v, a.partition!.shift[i], a.partition!.rhs[i]])} rowLabels={tLabels(a.free)} colLabels={[{ tex: 'F_f', text: 'F_f' }, { tex: '-K_{fc}T_c', text: '−K_fc·T_c' }, { tex: 'F_f-K_{fc}T_c', text: 'right-hand side' }]} noFactor caption="right-hand side" />
            </>}
          </> : <Say>This model has {a.ndof} DOFs, so the partition is applied inside the banded solver rather than drawn.</Say>}
        </Sub>
      )}
    </div>
  );
}

/** The right-hand side with the unknown heat flows: fixed rows show the symbol of the unknown. */
function RhsTex({ a }: { a: Analysis }) {
  const { n } = useNum();
  const fixed = new Set(a.fixed.map(f => f.dof));
  if (a.ndof > 14) return <Say>Right-hand side: the entries of {'{F}'} from step 5, except rows {[...fixed].map(i => i + 1).join(', ')} where the heat flow F is unknown.</Say>;
  const rows = Array.from({ length: a.ndof }, (_, i) => (fixed.has(i) ? `F_{${i + 1}}\\ (\\text{unknown})` : n(a.F[i])));
  return <Tex block tex={`\\{F\\}=\\begin{Bmatrix}${rows.join('\\\\')}\\end{Bmatrix}`} />;
}

function LoganSystem({ a, fb }: { a: Analysis; fb: ReturnType<typeof makeFactorBase> }) {
  const lg = a.logan!;
  const all = tLabels(Array.from({ length: a.ndof }, (_, i) => i));
  const fixed = new Set(a.fixed.map(f => f.dof));
  let K = lg.K, F = lg.F;
  if (fb) { // textbook scaling of the known rows so the common factor stays outside (e.g. 4π in Eq. 13.4.48): row c is multiplied by the factor
    K = lg.K.clone(); F = [...lg.F];
    for (const f of a.fixed) { K.set(f.dof, f.dof, fb.value); F[f.dof] = fb.value * f.T; }
  }
  return (
    <div>
      <MatrixView M={K} rowLabels={all} colLabels={all} rowNode={all.map((_, i) => i + 1)} colNode={all.map((_, i) => i + 1)} factorBase={fb}
        fill={(i, j) => (fixed.has(i) || fixed.has(j) ? '#bbf7d0' : undefined)} caption="modified [K] (green = rows and columns of known temperatures)" />
      <VectorView values={F} labels={all} caption="modified {F}" fill={i => (fixed.has(i) ? '#bbf7d0' : undefined)} />
      {fb && <Say>As in Logan Eq. 13.4.48, the known rows are multiplied by the factor {'{'}so that it stays outside the matrix{'}'}: the diagonal entry becomes the factor itself, and the right-hand side is (factor) × (known T). This does not change the solution.</Say>}
    </div>
  );
}
