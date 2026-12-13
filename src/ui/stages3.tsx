import { useState } from 'react';
import type { Analysis, Element1DData, Element2DData } from '../fem/types';
import { UNIT_INFO } from '../model/units';
import { ElementPicker, NotSolved, Paged, Say, Sub, Why, type StageProps } from './common';
import { GRADIENT_CSS } from './colormap';
import { fmtNum } from './format';
import { FluxBars, Profile1D } from './plots1d';
import { MatrixView, Tex, tLabels, tx, useNum } from './Tex';

const HEAD_N = 6;

// ---------------------------------------------------------------- Stage 7 ----
export function Stage7({ a, bc }: StageProps) {
  const { n, p } = useNum();
  const [expand, setExpand] = useState(false);
  if (!a.valid || !a.solved) return <NotSolved a={a} />;
  const U = UNIT_INFO[a.model.units];
  const sol = a.solutions[bc] ?? a.solutions.logan!;
  const usedLogan = sol.method === 'logan';
  const tr = sol.trace;
  const labs = usedLogan ? tLabels(Array.from({ length: a.ndof }, (_, i) => i)) : tLabels(a.free);
  const nCols = tr ? tr.columns.length : 0;
  const shown = tr ? (expand ? tr.columns : tr.columns.slice(0, HEAD_N)) : [];
  return (
    <div>
      <Why>After applying the boundary conditions the system is a set of simultaneous linear equations with only unknown temperatures. We solve it by
        <b> Gaussian elimination</b>: use each row to eliminate its unknown from the rows below (forward elimination), then solve from the last row upward (back substitution).</Why>
      <Say>Solving the {usedLogan ? 'Logan-modified system' : 'reduced system K_ff T_f = F_f − K_fc T_c'} ({sol.size} equations; the method is chosen in step 6).</Say>
      {a.solveMethod === 'banded-cholesky' && <div className="banner info">This model has {a.ndof} unknowns, so a hand-style elimination table would be enormous. The tool solved the (symmetric positive definite) Logan-modified system with a
        <b> banded Cholesky factorisation</b> (half-bandwidth {a.halfBand}); this is the same elimination idea, organised for speed. The results below are the solution of exactly the system from step 6.</div>}
      {tr && <>
        {tr.augStart && <Sub n={1} title="Augmented matrix [A | b]">
          <MatrixView M={tr.augStart} rowLabels={labs} colLabels={[...labs, { tex: 'b', text: 'b' }]} noFactor caption="start" />
        </Sub>}
        <Sub n={tr.augStart ? 2 : 1} title="Forward elimination (row operations)">
          {shown.map(c => (
            <div key={c.k} className="gstep">
              <b>Column {c.k + 1}</b>: pivot = {n(c.pivot)}{c.swappedWith !== null ? ` (rows ${c.k + 1} and ${c.swappedWith + 1} swapped first: partial pivoting)` : ''}.
              {c.ops.length === 0 ? ' Nothing below the pivot to eliminate.' : <ul>{c.ops.slice(0, 8).map(o => <li key={o.row}>R{o.row + 1} ← R{o.row + 1} − ({n(o.factor)}) × R{c.k + 1}</li>)}{c.ops.length > 8 && <li>… {c.ops.length - 8} more rows</li>}</ul>}
              {c.aug && <MatrixView M={c.aug} rowLabels={labs} colLabels={[...labs, { tex: 'b', text: 'b' }]} noFactor caption={`after column ${c.k + 1}`} />}
            </div>
          ))}
          {nCols > HEAD_N && <div className="muted">{expand ? `All ${nCols} columns shown.` : `Showing the first ${HEAD_N} of ${nCols} columns.`} <button className="link" onClick={() => setExpand(!expand)}>{expand ? 'collapse' : 'expand all'}</button></div>}
        </Sub>
        <Sub n={tr.augStart ? 3 : 2} title="Back substitution">
          {(expand ? tr.back : tr.back.slice(0, HEAD_N)).map(b => (
            <div key={b.row}>
              <Tex tex={`${labs[b.row].tex}=\\dfrac{${n(b.rhs)}${b.terms.map(t => ` - (${n(t.coef)})(${n(t.x)})`).join('')}}{${n(b.diag)}}=${n(b.x)}`} />
            </div>))}
          {tr.back.length > HEAD_N && !expand && <div className="muted">… {tr.back.length - HEAD_N} more rows (expand above)</div>}
        </Sub>
      </>}
      {a.Kinv && <Sub n="⁻¹" title="Inverse view (small systems)">
        <Say>With {a.free.length} unknowns we can also show <Tex tex={String.raw`\{T_f\}=[K_{ff}]^{-1}\{F_f-K_{fc}T_c\}`} />:</Say>
        <MatrixView M={a.Kinv} rowLabels={tLabels(a.free)} colLabels={tLabels(a.free)} caption="[K_ff]⁻¹" />
        <Say>Multiplying by the right-hand side {a.rhs.map(v => p(v)).join(', ')} gives the same temperatures as the elimination.</Say>
      </Sub>}
      <Sub n="T" title="Nodal temperatures">
        <Paged rows={Array.from({ length: a.ndof }, (_, i) => i)} pageSize={25} head={<tr><th>node</th><th>temperature ({U.temp})</th><th>status</th></tr>}
          render={i => <tr key={i}><td>t{i + 1}</td><td>{fmtNum(a.T[i], { mode: 'sig', digits: 7 })}</td><td style={{ textAlign: 'left' }}>{a.fixed.some(f => f.dof === i) ? 'prescribed (known)' : 'solved'}</td></tr>} />
        <div className="muted">min {fmtNum(Math.min(...a.T), { mode: 'sig', digits: 5 })}, max {fmtNum(Math.max(...a.T), { mode: 'sig', digits: 5 })} {U.temp}</div>
      </Sub>
    </div>
  );
}

// ---------------------------------------------------------------- Stage 8 ----
export function Stage8({ a }: StageProps) {
  const { n } = useNum();
  if (!a.valid || !a.solved || !a.balance) return <NotSolved a={a} />;
  const U = UNIT_INFO[a.model.units];
  const b = a.balance;
  const bad = b.relResidual > 1e-8;
  return (
    <div>
      <Why>The unknown heat flow at a prescribed-temperature node was thrown away when we reduced the system, but the <i>original</i> equation for that row still holds. Now that all temperatures are known,
        we plug them back into that row to recover the heat flow. Then we check the answer with physics: all heat entering the body must equal all heat leaving (steady state).</Why>
      <Sub n={1} title="Heat flow at the prescribed-temperature nodes: R = K·T − F (original row)">
        {a.reactions.length === 0 ? <Say>No node has a prescribed temperature, so there are no such reactions (all heat leaves by convection).</Say> : a.reactions.map(r => (
          <div key={r.dof} className="loadcard">
            <b>Node {r.dof + 1}</b>
            <Tex block tex={`R_{${r.dof + 1}}=\\sum_j K_{${r.dof + 1}j}\\,t_j-F_{${r.dof + 1}}=${r.terms.slice(0, 8).map((t, i) => `${i ? '+' : ''}(${n(t.k)})(${n(t.T)})`).join('')}${r.terms.length > 8 ? '+\\cdots' : ''}-(${n(r.F)})=${n(r.value)}`} />
            <Say>{r.value >= 0 ? `Positive: ${n(r.value)} ${U.heat} must be supplied to hold node ${r.dof + 1} at ${fmtNum(a.T[r.dof], { mode: 'sig', digits: 6 })} ${U.temp}; heat flows into the body here.`
              : `Negative: ${n(-r.value)} ${U.heat} leaves the body through node ${r.dof + 1}.`}</Say>
          </div>))}
      </Sub>
      <Sub n={2} title="Energy balance check">
        <table className="grid"><thead><tr><th style={{ textAlign: 'left' }}>heat in ({U.heat})</th><th></th><th style={{ textAlign: 'left' }}>heat out ({U.heat})</th><th></th></tr></thead><tbody>
          <tr><td style={{ textAlign: 'left' }}>internal generation</td><td>{n(b.generation)}</td><td style={{ textAlign: 'left' }}>convected to the fluid (net)</td><td>{n(b.convOut)}</td></tr>
          <tr><td style={{ textAlign: 'left' }}>specified flux (into the body)</td><td>{n(b.fluxIn)}</td><td style={{ textAlign: 'left' }}>leaving through prescribed-T nodes</td><td>{n(b.fixedOut)}</td></tr>
          <tr><td style={{ textAlign: 'left' }}>point sources</td><td>{n(b.pointIn)}</td><td></td><td></td></tr>
          <tr><td style={{ textAlign: 'left' }}>supplied at prescribed-T nodes</td><td>{n(b.fixedIn)}</td><td></td><td></td></tr>
          <tr><th style={{ textAlign: 'left' }}>total in</th><th>{n(b.totalIn)}</th><th style={{ textAlign: 'left' }}>total out</th><th>{n(b.totalOut)}</th></tr></tbody></table>
        <div className={'banner ' + (bad ? 'err' : 'ok')}>Residual (in − out) = {b.residual.toExponential(2)} {U.heat}, relative to the largest term {b.relResidual.toExponential(1)}. {bad ? 'The balance does not close: something is inconsistent.' : '✓ The balance closes.'}</div>
        {b.convItems.length > 0 && <><Say>Convective losses, each h·(area)·(T<sub>avg</sub> − T∞), exact because T is linear along an element or edge:</Say>
          <Paged rows={b.convItems} head={<tr><th style={{ textAlign: 'left' }}>where</th><th>heat convected ({U.heat})</th></tr>} render={(c, i) => <tr key={i}><td style={{ textAlign: 'left' }}>{c.label}</td><td>{n(c.value)}</td></tr>} /></>}
        {b.inItems.length > 0 && <Say>Inputs: {b.inItems.slice(0, 8).map(i => `${i.label}: ${fmtNum(i.value, { mode: 'sig', digits: 5 })}`).join('; ')}{b.inItems.length > 8 ? '; …' : ''}.</Say>}
      </Sub>
    </div>
  );
}

// ---------------------------------------------------------------- Stage 9 ----
function Grad1D({ el, r, a }: { el: Element1DData; r: Analysis['results'][number]; a: Analysis }) {
  const { n, p } = useNum();
  const U = UNIT_INFO[a.model.units];
  const [ti, tj] = r.tLocal;
  const g = r.grad[0], q = r.flux[0];
  return (
    <div>
      <Eq1 tex={String.raw`\dfrac{dT}{dx}=[B]\{t\}=\begin{bmatrix}-\dfrac1L&\dfrac1L\end{bmatrix}\begin{Bmatrix}t_i\\t_j\end{Bmatrix}=\begin{bmatrix}${n(el.B[0])}&${n(el.B[1])}\end{bmatrix}\begin{Bmatrix}${n(ti)}\\${n(tj)}\end{Bmatrix}=${n(g)}\ \text{${tx(U.temp)}/${tx(U.length)}}`} />
      <Eq1 tex={String.raw`q=-k_{xx}\dfrac{dT}{dx}=-(${n(el.k_xx)})(${p(g)})=${n(q)}\ \text{${tx(U.flux)}}`} />
      <Eq1 tex={String.raw`\bar q=q\,A=(${n(q)})(${n(el.A)})=${n(r.mag)}\ \text{${tx(U.heat)}}`} />
      <Say>{Math.abs(q) < 1e-12 * Math.max(1, Math.abs(g)) ? 'No heat flows through this element (the gradient is zero).' : q > 0 ? `q is positive: heat flows from node ${el.nodes[0]} toward node ${el.nodes[1]} (toward +x), because t${el.nodes[0]} > t${el.nodes[1]}.` : `q is negative: heat flows from node ${el.nodes[1]} toward node ${el.nodes[0]} (toward −x), because t${el.nodes[1]} > t${el.nodes[0]}.`}{' '}
        This is Fourier’s law: heat flows down the temperature gradient, so q has the opposite sign of dT/dx.</Say>
    </div>
  );
}
const Eq1 = ({ tex }: { tex: string }) => <Tex tex={tex} block />;

function Grad2D({ el, r, a }: { el: Element2DData; r: Analysis['results'][number]; a: Analysis }) {
  const { n } = useNum();
  const U = UNIT_INFO[a.model.units];
  const Bu = el.Bint;
  const row = (k: number) => `\\dfrac{1}{${n(el.shape.A2)}}\\left[${Bu.get(k, 0)}(${n(r.tLocal[0])})+${n(Bu.get(k, 1))}(${n(r.tLocal[1])})+${n(Bu.get(k, 2))}(${n(r.tLocal[2])})\\right]=${n(r.grad[k])}`;
  const conv = el.edges.filter(e => e.kind === 'conv');
  return (
    <div>
      <Eq1 tex={String.raw`\{g\}=[B]\{t\}:\quad \dfrac{\partial T}{\partial x}=${row(0)},\qquad \dfrac{\partial T}{\partial y}=${row(1)}`} />
      <Eq1 tex={String.raw`\{q\}=-[D]\{g\}=-\begin{bmatrix}${n(el.kxx)}&0\\0&${n(el.kyy)}\end{bmatrix}\begin{Bmatrix}${n(r.grad[0])}\\${n(r.grad[1])}\end{Bmatrix}=\begin{Bmatrix}${n(r.flux[0])}\\${n(r.flux[1])}\end{Bmatrix}\ \text{${tx(U.flux)}}`} />
      <Eq1 tex={String.raw`|q|=\sqrt{q_x^2+q_y^2}=${n(r.mag)},\qquad \theta=\operatorname{atan2}(q_y,q_x)=${(r.angleDeg ?? 0).toFixed(2)}^\circ`} />
      <Say>The heat-flow vector points {Math.abs(r.mag) < 1e-12 ? 'nowhere (no heat flow)' : `at ${(r.angleDeg ?? 0).toFixed(1)}° from the +x axis`}, always <i>down</i> the temperature gradient (the minus sign in Fourier’s law).</Say>
      {conv.map((e, k) => {
        const Tavg = (a.T[e.nodes[0] - 1] + a.T[e.nodes[1] - 1]) / 2;
        return <Say key={k}>Convection loss on edge {e.nodes[0]}–{e.nodes[1]}: h t L<sub>s</sub> (T<sub>avg</sub> − T∞) = ({n(e.h!)})({n(e.t)})({n(e.Ls)})({n(Tavg)} − {n(e.Tinf!)}) = {n(e.h! * e.t * e.Ls * (Tavg - e.Tinf!))} {U.heat}.</Say>;
      })}
    </div>
  );
}

export function Stage9({ a, selE, setSelE }: StageProps) {
  const { n } = useNum();
  if (!a.valid || !a.solved) return <NotSolved a={a} />;
  const U = UNIT_INFO[a.model.units];
  const el = a.elements[selE - 1], r = a.results[selE - 1];
  const is1 = a.model.dim === '1D';
  return (
    <div>
      <Why>Temperatures alone do not say where the heat goes. The gradient of the temperature field gives the direction and rate of heat flow. Because the linear elements have constant gradients, we get
        one flux value per element, computed directly from that element’s nodal temperatures with the same [B] used in the element matrix.</Why>
      <Say><b>Sign convention.</b> Fourier’s law: q = −k ∇T. {is1 ? 'In 1D, positive q means heat flows toward +x, i.e. from node i to node j.' : 'In 2D, q = (q_x, q_y) is the heat-flow vector; it points from hot to cold.'} A heat flux q* applied on a boundary is entered positive <i>into</i> the body.</Say>
      <ElementPicker a={a} selE={selE} setSelE={setSelE} />
      {is1 ? <Grad1D el={el as Element1DData} r={r} a={a} /> : <Grad2D el={el as Element2DData} r={r} a={a} />}
      <Sub title="All elements">
        <Paged rows={a.results} head={is1 ? <tr><th>e</th><th>t_i</th><th>t_j</th><th>dT/dx</th><th>q ({U.flux})</th><th>q̄ = qA ({U.heat})</th></tr> : <tr><th>e</th><th>∂T/∂x</th><th>∂T/∂y</th><th>q_x</th><th>q_y</th><th>|q|</th><th>angle°</th></tr>}
          render={r2 => <tr key={r2.e} className={r2.e === selE ? 'sel' : ''} onClick={() => setSelE(r2.e)}>
            <td>{r2.e}</td>{is1 ? <><td>{n(r2.tLocal[0])}</td><td>{n(r2.tLocal[1])}</td><td>{n(r2.grad[0])}</td><td>{n(r2.flux[0])}</td><td>{n(r2.mag)}</td></>
              : <><td>{n(r2.grad[0])}</td><td>{n(r2.grad[1])}</td><td>{n(r2.flux[0])}</td><td>{n(r2.flux[1])}</td><td>{n(r2.mag)}</td><td>{(r2.angleDeg ?? 0).toFixed(1)}</td></>}</tr>} />
      </Sub>
    </div>
  );
}

// ---------------------------------------------------------------- Stage 10 ----
export function Stage10({ a, view, setView }: StageProps) {
  if (!a.valid || !a.solved) return <NotSolved a={a} />;
  const U = UNIT_INFO[a.model.units];
  const lo = Math.min(...a.T), hi = Math.max(...a.T);
  const is1 = a.model.dim === '1D';
  return (
    <div>
      <Why>A table of numbers is hard to interpret. Plotting the temperature (a profile in 1D, colour contours in 2D) and the heat-flux field shows the physics at a glance and is the quickest way to spot a modelling mistake
        (for example heat flowing the wrong way, or a temperature outside the range of the boundary temperatures).</Why>
      <Say>Temperature ranges from {fmtNum(lo, { mode: 'sig', digits: 5 })} to {fmtNum(hi, { mode: 'sig', digits: 5 })} {U.temp}.</Say>
      {is1 ? <>
        <Sub n={1} title="Temperature profile T(x)"><Profile1D a={a} /></Sub>
        <Sub n={2} title="Heat flux per element"><FluxBars a={a} /></Sub>
        <Say>The rod in the model view is colour-coded by temperature (legend below the model).</Say>
      </> : <>
        <Sub n={1} title="Display options (the picture is in the model view)">
          <div className="row">
            <label><input type="checkbox" checked={view.contour} onChange={e => setView({ ...view, contour: e.target.checked })} /> temperature contour</label>
            <label><input type="checkbox" checked={view.isotherms} onChange={e => setView({ ...view, isotherms: e.target.checked })} /> isotherms</label>
            <label><input type="checkbox" checked={view.arrows} onChange={e => setView({ ...view, arrows: e.target.checked })} /> heat-flux arrows</label>
            <label>isotherm count <input type="number" min={2} max={30} value={view.nIso} onChange={e => setView({ ...view, nIso: Math.max(2, Math.min(30, +e.target.value || 8)) })} style={{ width: 52 }} /></label>
          </div>
          <div className="legend"><span>{fmtNum(lo, { mode: 'sig', digits: 4 })}</span><span className="bar" style={{ background: GRADIENT_CSS }} /><span>{fmtNum(hi, { mode: 'sig', digits: 4 })} {U.temp}</span></div>
          <Say>The contour interpolates the nodal temperatures linearly inside every triangle (exact for the CST field). Isotherms are lines of constant temperature. Arrows point along the heat-flow vector
            q = −[D]{'{g}'} at each element centroid, scaled by |q|; they cross isotherms at right angles when k is isotropic. Hover over the picture for local values.</Say>
        </Sub>
      </>}
    </div>
  );
}

