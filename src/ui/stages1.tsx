import type { Analysis, Element1DData, Element2DData } from '../fem/types';
import { UNIT_INFO } from '../model/units';
import { Matrix } from '../linalg';
import { Eq, ElementPicker, idLabel, NotSolved, Paged, Say, Sub, Why, type StageProps } from './common';
import { makeFactorBase, MatrixView, Tex, tLabels, tx, useNum } from './Tex';

// ---------------------------------------------------------------- Stage 1 ----
export function Stage1({ a }: StageProps) {
  const m = a.model;
  const U = UNIT_INFO[m.units];
  const issues = a.issues;
  return (
    <div>
      <Why>Every FEM solution starts by pinning down the model: where the nodes are, which nodes each element connects, the material and section
        numbers, and the thermal loads and boundary conditions. Everything in the later steps is computed from exactly the data listed here.</Why>
      <Say><b>{m.dim === '1D' ? '1D heat conduction (2-node bar elements)' : '2D heat conduction (3-node triangles, CST)'}</b>, unit system “{U.label}”:{' '}
        {m.nodes.length} nodes, {m.elements.length} elements, {m.nodes.length} unknown temperatures (one DOF per node).</Say>
      {a.notices.map((n, i) => <div key={i} className="banner info">{n}</div>)}
      {issues.length > 0 && (
        <Sub title="Checks on the input">
          <ul className="issues">{issues.map((i, k) => <li key={k} className={i.severity}><b>{i.severity === 'error' ? 'Error' : i.severity === 'warning' ? 'Warning' : 'Note'}:</b> {i.message}</li>)}</ul>
        </Sub>
      )}
      {issues.length === 0 && <div className="banner ok">All checks passed.</div>}
      {!a.valid && <NotSolved a={a} />}
      {m.dim === '1D' ? (
        <Sub title="Elements (properties used)">
          <Paged rows={m.elements.map((e, i) => ({ e, i }))} head={<tr><th>e</th><th>nodes</th><th>x_i</th><th>x_j</th><th>k</th><th>A</th><th>P</th><th>h</th><th>T∞</th><th>Q</th><th>q*_lat</th><th>active</th></tr>}
            render={({ e, i }) => {
              const act = [e.Q !== 0 && 'generation', e.P > 0 && e.h > 0 && 'lateral convection', e.P > 0 && e.qLat !== 0 && 'lateral flux'].filter(Boolean).join(', ') || 'conduction only';
              return <tr key={i}><td>{i + 1}</td><td>{e.nodes.join('–')}</td><td>{m.nodes[e.nodes[0] - 1]}</td><td>{m.nodes[e.nodes[1] - 1]}</td><td>{e.k}</td><td>{+e.A.toPrecision(5)}</td><td>{+e.P.toPrecision(5)}</td><td>{e.h}</td><td>{e.Tinf}</td><td>{e.Q}</td><td>{e.qLat}</td><td style={{ textAlign: 'left' }}>{act}</td></tr>;
            }} />
          <div className="muted">k in {U.k}; A in {U.area}; P in {U.perim}; h in {U.h}; Q in {U.gen}; q* in {U.flux}.</div>
        </Sub>
      ) : (
        <Sub title="Materials and elements">
          <table className="grid compact"><thead><tr><th>#</th><th>name</th><th>k_xx</th><th>k_yy</th></tr></thead>
            <tbody>{m.materials.map((x, i) => <tr key={i}><td>{i + 1}</td><td>{x.name}</td><td>{x.kxx}</td><td>{x.kyy}</td></tr>)}</tbody></table>
          <Say>Default thickness t = {m.t} {U.length}, default heat generation Q = {m.Q} {U.gen}.</Say>
          <Paged rows={m.elements.map((e, i) => ({ e, i }))} head={<tr><th>e</th><th>nodes (i, j, m)</th><th>material</th><th>t</th><th>Q</th></tr>}
            render={({ e, i }) => <tr key={i}><td>{i + 1}</td><td>{e.nodes.join(', ')}</td><td>{m.materials[e.mat]?.name ?? '?'}</td><td>{e.t ?? m.t}</td><td>{e.Q ?? m.Q}</td></tr>} />
        </Sub>
      )}
      <Sub title="Boundary conditions and loads">
        <ul>
          {m.prescribed.map((p, i) => <li key={'p' + i}>Prescribed temperature: t{p.node} = {p.T} {U.temp}</li>)}
          {m.pointHeat.map((p, i) => <li key={'q' + i}>Point heat rate into node {p.node}: {p.q} {U.heat}</li>)}
          {m.dim === '1D' && m.endConv.map((c, i) => <li key={'c' + i}>Convection at the free end, node {c.node}: h = {c.h} {U.h}, T∞ = {c.Tinf} {U.temp}</li>)}
          {m.dim === '1D' && m.endFlux.map((c, i) => <li key={'f' + i}>Heat flux into the free end, node {c.node}: q* = {c.q} {U.flux} (positive = into the body)</li>)}
          {m.dim === '2D' && m.edgeFlux.map((c, i) => <li key={'f' + i}>Heat flux on edge {c.n1}–{c.n2}: q* = {c.q} {U.flux} (positive = into the body)</li>)}
          {m.dim === '2D' && m.edgeConv.map((c, i) => <li key={'c' + i}>Convection on edge {c.n1}–{c.n2}: h = {c.h} {U.h}, T∞ = {c.Tinf} {U.temp}</li>)}
          {m.prescribed.length + m.pointHeat.length + (m.dim === '1D' ? m.endConv.length + m.endFlux.length : m.edgeFlux.length + m.edgeConv.length) === 0 && <li className="muted">none yet</li>}
        </ul>
        <div className="muted">Sides, ends or edges with no condition are insulated (zero heat flux), the natural boundary condition of the finite element method.</div>
      </Sub>
    </div>
  );
}

// ---------------------------------------------------------------- Stage 2 ----
export function Stage2({ a }: StageProps) {
  const m = a.model;
  if (!a.valid) return <NotSolved a={a} />;
  const is1 = m.dim === '1D';
  return (
    <div>
      <Why>The temperature field must satisfy a differential equation (energy balance). The finite element method does not solve it directly: it assumes
        the temperature varies in a simple way inside each element (linear here), then finds the nodal temperatures that make the <i>weighted</i> (integral) form of the equation
        hold. Numbering the unknowns tells us where each element’s numbers go in the global matrix.</Why>
      <Sub n={1} title="Governing equation (steady state, Fourier’s law q = −k ∇T)">
        {is1 ? <>
          <Eq tex={String.raw`\dfrac{d}{dx}\!\left(kA\dfrac{dT}{dx}\right)+QA-hP\,(T-T_\infty)=0`} />
          <Say>Conduction along the rod + internal generation <Tex tex="Q" /> − heat lost through the lateral surface (perimeter <Tex tex="P" />) = 0.
            Boundary conditions: <Tex tex={String.raw`T=T_B`} /> (prescribed), <Tex tex={String.raw`-kA\,T'=q^{*}A`} /> (specified flux, positive into the body), <Tex tex={String.raw`-kA\,T'=hA\,(T-T_\infty)`} /> (convection at an end).</Say>
        </> : <>
          <Eq tex={String.raw`\dfrac{\partial}{\partial x}\!\left(k_{xx}t\dfrac{\partial T}{\partial x}\right)+\dfrac{\partial}{\partial y}\!\left(k_{yy}t\dfrac{\partial T}{\partial y}\right)+Qt=0`} />
          <Say>with boundary conditions <Tex tex="T=T_B" /> (prescribed), <Tex tex="q_n=q^{*}" /> (specified flux, entered positive into the body) and <Tex tex={String.raw`q_n=h\,(T-T_\infty)`} /> (convection, with <Tex tex={String.raw`q_n`} /> the heat flux leaving the body).</Say>
        </>}
      </Sub>
      <Sub n={2} title="Functional (weak form): which term gives which matrix">
        {is1
          ? <Eq tex={String.raw`\Pi=\tfrac12\!\int kA\Big(\dfrac{dT}{dx}\Big)^{\!2}\!dx+\tfrac12\!\int hP(T-T_\infty)^2dx-\!\int QA\,T\,dx-\!\int q^{*}P\,T\,dx+\tfrac12 hA(T-T_\infty)^2\big|_{\text{end}}-q^{*}A\,T\big|_{\text{end}}`} />
          : <Eq tex={String.raw`\Pi=\tfrac12\!\iint\!t\,\{\nabla T\}^{T}[D]\{\nabla T\}\,dA-\!\iint\! Q\,t\,T\,dA-\!\int q^{*}t\,T\,dS+\tfrac12\!\int h\,t\,(T-T_\infty)^2dS`} />}
        <table className="grid"><thead><tr><th>term in Π</th><th>becomes</th></tr></thead><tbody>
          {is1 ? <>
            <tr><td>conduction ½∫kA(T′)²dx</td><td>conduction matrix [k_c]</td></tr>
            <tr><td>lateral convection ½∫hP(T−T∞)²dx</td><td>[k_h] in [K] <i>and</i> h P T∞ L/2 in {'{F}'}</td></tr>
            <tr><td>end convection</td><td>hA added to one diagonal of [K] <i>and</i> hA T∞ in {'{F}'}</td></tr>
            <tr><td>generation Q, lateral flux q*, end flux q*</td><td>load terms in {'{F}'} only</td></tr>
          </> : <>
            <tr><td>conduction ½∬t{'{∇T}'}ᵀ[D]{'{∇T}'}dA</td><td>conduction matrix [k_c] = t A [B]ᵀ[D][B]</td></tr>
            <tr><td>edge convection ½∫h t (T−T∞)²dS</td><td>[k_h] in [K] <i>and</i> h T∞ t L_s/2 in {'{F}'}</td></tr>
            <tr><td>generation Q</td><td>Q t A/3 on each node of {'{F}'}</td></tr>
            <tr><td>edge flux q*</td><td>q* t L_s/2 on each edge node of {'{F}'}</td></tr>
          </>}
        </tbody></table>
      </Sub>
      <Sub n={3} title="Degrees of freedom and shape functions">
        <Say>Each node has one unknown: its temperature. Node n owns global DOF n, called <Tex tex="t_n" />. The unknown vector is{' '}
          <Tex tex={String.raw`\{T\}=\{t_1,\,t_2,\,\ldots,\,t_{${m.nodes.length}}\}^T`} />. Inside an element the temperature is interpolated from its nodal values:</Say>
        {is1
          ? <Eq tex={String.raw`T(x)=N_1t_1+N_2t_2,\qquad N_1=1-\dfrac{x}{L},\;\; N_2=\dfrac{x}{L},\qquad L=x_j-x_i`} />
          : <Eq tex={String.raw`T(x,y)=N_it_i+N_jt_j+N_mt_m,\qquad N_i=\dfrac{\alpha_i+\beta_ix+\gamma_iy}{2A}\ \text{(and cyclic)}`} />}
        <Say>The <b>ID array</b> of an element lists the global DOFs of its nodes, in element order; it tells assembly where to add each entry.</Say>
        <Paged rows={a.elements} head={<tr><th>element</th><th>nodes</th><th>ID array (global DOFs)</th></tr>}
          render={el => <tr key={el.e}><td>{el.e}</td><td>{el.nodes.join(', ')}</td><td>{idLabel(el.ids)}</td></tr>} />
      </Sub>
    </div>
  );
}

// ---------------------------------------------------------------- Stage 3 ----
const M2 = (M: Matrix) => M.toRows();

function Element1D({ el, a }: { el: Element1DData; a: Analysis }) {
  const { n, p } = useNum();
  const U = UNIT_INFO[a.model.units];
  const lab = tLabels(el.ids);
  const L = el.L;
  const fb = makeFactorBase((el.A * el.k_xx) / L);
  return (
    <div>
      {el.reordered && <div className="banner info">Entered as nodes ({el.entered.join(', ')}); reordered to ({el.nodes.join(', ')}) so that L is positive.</div>}
      <Sub n={1} title="Geometry, shape functions and [B]">
        <Eq tex={String.raw`L=x_j-x_i=x_{${el.nodes[1]}}-x_{${el.nodes[0]}}=${p(el.x[1])}-${p(el.x[0])}=${n(L)}\ \text{${tx(U.length)}}`} />
        <Eq tex={String.raw`N_1=1-\dfrac{x}{${n(L)}},\quad N_2=\dfrac{x}{${n(L)}}\qquad [B]=\dfrac{d[N]}{dx}=\begin{bmatrix}-\dfrac1L&\dfrac1L\end{bmatrix}=\begin{bmatrix}${n(el.B[0])}&${n(el.B[1])}\end{bmatrix}`} />
        <Say>[B] is constant, so the temperature gradient dT/dx = [B]{'{t}'} is constant in the element (that is why linear elements give piecewise-constant flux).</Say>
      </Sub>
      <Sub n={2} title="Conduction matrix [k_c]">
        <Eq tex={String.raw`[k_c]=\int_0^L[B]^T k_{xx}[B]\,A\,dx=\dfrac{A\,k_{xx}}{L}\begin{bmatrix}1&-1\\-1&1\end{bmatrix}`} />
        <Eq tex={String.raw`\dfrac{A\,k_{xx}}{L}=\dfrac{(${n(el.A)})(${n(el.k_xx)})}{${n(L)}}=${n((el.A * el.k_xx) / L)}\ \text{${tx(U.heat)}/${tx(U.temp)}}`} />
        <MatrixView M={M2(el.kc)} rowLabels={lab} colLabels={lab} caption="[k_c]" factorBase={fb} />
      </Sub>
      <Sub n={3} title="Lateral convection matrix [k_h]">
        {el.lateralActive ? <>
          <Eq tex={String.raw`[k_h]=\int_0^L h\,P\,[N]^T[N]\,dx=\dfrac{hPL}{6}\begin{bmatrix}2&1\\1&2\end{bmatrix},\qquad \dfrac{hPL}{6}=\dfrac{(${n(el.h)})(${n(el.P)})(${n(L)})}{6}=${n((el.h * el.P * L) / 6)}`} />
          <MatrixView M={M2(el.kh)} rowLabels={lab} colLabels={lab} caption="[k_h]" factorBase={fb} />
        </> : <Say>Not active for this element: {el.P === 0 ? 'its perimeter P is 0 (insulated sides)' : 'its convection coefficient h is 0'}.</Say>}
      </Sub>
      <Sub n={4} title="Free-end convection">
        {el.ends.filter(e => e.conv).length === 0 ? <Say>This element has no end exposed to fluid, so nothing is added.</Say> : el.ends.filter(e => e.conv).map(e => (
          <Say key={e.node}>Element {el.e} is exposed to fluid at its {e.end === 0 ? 'left' : 'right'} end (node {e.node}), so h·A = {n(e.conv!.h)} × {n(el.A)} = <b>{n(e.conv!.h * el.A)}</b> is added to k<sub>{e.end + 1}{e.end + 1}</sub>,
            and h·A·T∞ = {n(e.conv!.h * el.A * e.conv!.Tinf)} is added to the load of node {e.node}.</Say>
        ))}
        {el.ends.some(e => e.conv) && <MatrixView M={M2(el.kEnd)} rowLabels={lab} colLabels={lab} caption="end-convection term" />}
      </Sub>
      <Sub n={5} title="Element load vector {f}">
        {el.loads.length === 0 && <Say>No generation, lateral flux, convection or end flux acts on this element: {'{f}'} = {'{0}'}.</Say>}
        {el.loads.map((t, i) => {
          const v = t.values;
          const tex = t.kind === 'generation' ? String.raw`\int_0^L[N]^TQA\,dx=\dfrac{QAL}{2}\begin{Bmatrix}1\\1\end{Bmatrix}=\dfrac{(${n(t.params.Q)})(${n(t.params.A)})(${n(t.params.L)})}{2}=${n(v[0])}`
            : t.kind === 'lateralConv' ? String.raw`\int_0^L[N]^ThPT_\infty\,dx=\dfrac{hPT_\infty L}{2}=\dfrac{(${n(t.params.h)})(${n(t.params.P)})(${n(t.params.Tinf)})(${n(t.params.L)})}{2}=${n(v[0])}`
            : t.kind === 'lateralFlux' ? String.raw`\int_0^L[N]^Tq^{*}P\,dx=\dfrac{q^{*}PL}{2}=\dfrac{(${n(t.params.q)})(${n(t.params.P)})(${n(t.params.L)})}{2}=${n(v[0])}`
            : t.kind === 'endConv' ? String.raw`hAT_\infty=(${n(t.params.h)})(${n(t.params.A)})(${n(t.params.Tinf)})=${n(v[0])}`
            : String.raw`q^{*}A=(${n(t.params.q)})(${n(t.params.A)})=${n(v[0])}`;
          return <div key={i} className="loadcard"><b>{t.label}</b> → each of {t.local.length === 2 ? 'the two nodes' : `node ${t.dofs[0] + 1}`}: <Eq tex={tex} /></div>;
        })}
        <MatrixView M={el.f.map(v => [v])} rowLabels={lab} colLabels={[{ tex: '', text: 'f' }]} caption={`{f} for element ${el.e} (${U.heat})`} noFactor />
      </Sub>
      <Sub n={6} title="Total element matrix [k] = [k_c] + [k_h] + (end term)">
        <MatrixView M={M2(el.k)} rowLabels={lab} colLabels={lab} caption="[k]  (tick “factor out” in the header to see it as a scalar × simple matrix, as in Logan Eqs. 13.4.44 to 13.4.46)"
          factorBase={fb} />
      </Sub>
      <Sub n={7} title="Which inputs are active here">
        <ul>
          <li>conduction: k = {el.k_xx}, A = {+el.A.toPrecision(5)} (always)</li>
          <li>lateral convection: {el.lateralActive ? `yes (h = ${el.h}, P = ${+el.P.toPrecision(5)}, T∞ = ${el.Tinf})` : 'no'}</li>
          <li>internal generation: {el.Q !== 0 ? `yes (Q = ${el.Q})` : 'no'}</li>
          <li>lateral surface flux: {el.P > 0 && el.qLat !== 0 ? `yes (q* = ${el.qLat})` : 'no'}</li>
          <li>free-end terms: {el.ends.length ? el.ends.map(e => `node ${e.node}${e.conv ? ' convection' : ''}${e.flux !== undefined ? ' flux' : ''}`).join('; ') : 'none'}</li>
        </ul>
      </Sub>
    </div>
  );
}

function Element2D({ el, a }: { el: Element2DData; a: Analysis }) {
  const { n, p } = useNum();
  const m = a.model;
  const U = UNIT_INFO[m.units];
  const lab = tLabels(el.ids);
  const s = el.shape;
  const [i, j, mm] = el.nodes;
  const P = el.pts;
  const ed = (k: number) => ['i–j', 'j–m', 'm–i'][k];
  return (
    <div>
      {el.reordered && <div className="banner info">Entered as nodes ({el.entered.join(', ')}); nodes j and m were swapped so the triangle is counterclockwise (2A &gt; 0).</div>}
      <Sub n={1} title="Node coordinates and area">
        <table className="grid compact"><thead><tr><th>node</th><th>x</th><th>y</th></tr></thead><tbody>
          {[['i', i, P[0]], ['j', j, P[1]], ['m', mm, P[2]]].map(([nm, nd, pt]) => <tr key={nm as string}><td>{nm as string} = {nd as number}</td><td>{(pt as { x: number }).x}</td><td>{(pt as { y: number }).y}</td></tr>)}</tbody></table>
        <Eq tex={String.raw`2A=x_i(y_j-y_m)+x_j(y_m-y_i)+x_m(y_i-y_j)=${p(P[0].x)}(${n(P[1].y - P[2].y)})+${p(P[1].x)}(${n(P[2].y - P[0].y)})+${p(P[2].x)}(${n(P[0].y - P[1].y)})=${n(s.A2)}`} />
        <Say>Area A = {n(s.A)}; thickness t = {el.t}; material “{el.materialName}”: k<sub>xx</sub> = {el.kxx}, k<sub>yy</sub> = {el.kyy} ({U.k}).</Say>
      </Sub>
      <Sub n={2} title="α, β, γ coefficients and shape functions">
        <Eq tex={String.raw`\beta_i=y_j-y_m=${n(s.beta[0])},\ \beta_j=y_m-y_i=${n(s.beta[1])},\ \beta_m=y_i-y_j=${n(s.beta[2])}`} />
        <Eq tex={String.raw`\gamma_i=x_m-x_j=${n(s.gamma[0])},\ \gamma_j=x_i-x_m=${n(s.gamma[1])},\ \gamma_m=x_j-x_i=${n(s.gamma[2])}`} />
        <Eq tex={String.raw`\alpha_i=${n(s.alpha[0])},\ \alpha_j=${n(s.alpha[1])},\ \alpha_m=${n(s.alpha[2])}`} />
        <Eq tex={String.raw`N_i=\dfrac{\alpha_i+\beta_ix+\gamma_iy}{2A}=\dfrac{${n(s.alpha[0])}+(${n(s.beta[0])})x+(${n(s.gamma[0])})y}{${n(s.A2)}}\quad(\text{and } N_j,\,N_m\text{ cyclically})`} />
      </Sub>
      <Sub n={3} title="Gradient matrix [B]">
        <Eq tex={String.raw`[B]=\dfrac1{2A}\begin{bmatrix}\beta_i&\beta_j&\beta_m\\\gamma_i&\gamma_j&\gamma_m\end{bmatrix},\qquad \{g\}=\begin{Bmatrix}\partial T/\partial x\\\partial T/\partial y\end{Bmatrix}=[B]\{t\}`} />
        <MatrixView M={M2(el.B)} colLabels={lab} prefix="" caption="[B] (2×3)" noFactor />
        <Say>Every entry of [B] is made of coordinate differences only, so [B] is <b>constant</b>: the temperature gradient and heat flux are constant over each triangle.</Say>
      </Sub>
      <Sub n={4} title="Material matrix [D]">
        <MatrixView M={M2(el.D)} caption="[D] = [[k_xx, 0], [0, k_yy]] (orthotropic if k_xx ≠ k_yy)" noFactor />
      </Sub>
      <Sub n={5} title="Conduction matrix [k_c] = t A [B]ᵀ[D][B]">
        <Say>First [B]ᵀ[D] (3×2):</Say>
        <MatrixView M={M2(el.BtD)} rowLabels={lab} caption="[B]ᵀ[D]" noFactor />
        <Eq tex={String.raw`[k_c]=tA\,[B]^T[D][B],\qquad tA=(${n(el.t)})(${n(s.A)})=${n(el.t * s.A)}`} />
        <MatrixView M={M2(el.kc)} rowLabels={lab} colLabels={lab} caption="[k_c]" />
      </Sub>
      <Sub n={6} title="Edge convection [k_h]">
        {el.edges.filter(e => e.kind === 'conv').length === 0 ? <Say>No edge of this element is exposed to convection.</Say> : el.edges.filter(e => e.kind === 'conv').map((e, k) => (
          <div key={k}>
            <Say>Edge {ed(e.edge)} (nodes {e.nodes[0]}–{e.nodes[1]}, length L<sub>s</sub> = {n(e.Ls)}) is exposed to fluid (h = {e.h}, T∞ = {e.Tinf}). The two edge nodes receive
              (h t L<sub>s</sub>/6)[[2, 1], [1, 2]] with h t L<sub>s</sub>/6 = {n(((e.h ?? 0) * e.t * e.Ls) / 6)}; the third node ({el.nodes[3 - e.local[0] - e.local[1]]}) gets zeros.</Say>
          </div>
        ))}
        {el.edges.some(e => e.kind === 'conv') && <MatrixView M={M2(el.kh)} rowLabels={lab} colLabels={lab} caption="[k_h] (3×3, zero row and column for the node not on the edge)" />}
      </Sub>
      <Sub n={7} title="Element load vector {f}">
        {el.loads.length === 0 && <Say>Nothing loads this element: {'{f}'} = {'{0}'}.</Say>}
        {el.loads.map((t, k) => {
          const v = t.values[0];
          const tex = t.kind === 'generation' ? String.raw`\iint[N]^TQ\,t\,dA=\dfrac{QtA}{3}=\dfrac{(${n(t.params.Q)})(${n(t.params.t)})(${n(t.params.A)})}{3}=${n(v)}\ \text{on each of the 3 nodes}`
            : t.kind === 'edgeFlux' ? String.raw`\int[N]^Tq^{*}t\,dS=\dfrac{q^{*}tL_s}{2}=\dfrac{(${n(t.params.q)})(${n(t.params.t)})(${n(t.params.Ls)})}{2}=${n(v)}\ \text{on each edge node}`
            : String.raw`\int[N]^ThT_\infty t\,dS=\dfrac{hT_\infty tL_s}{2}=\dfrac{(${n(t.params.h)})(${n(t.params.Tinf)})(${n(t.params.t)})(${n(t.params.Ls)})}{2}=${n(v)}\ \text{on each edge node}`;
          return <div key={k} className="loadcard"><b>{t.label}</b>: <Eq tex={tex} /></div>;
        })}
        <MatrixView M={el.f.map(v => [v])} rowLabels={lab} colLabels={[{ tex: '', text: 'f' }]} caption={`{f} for element ${el.e} (${U.heat})`} noFactor />
        <Say>A point heat source at a node is not part of any element: it is added directly to that node’s entry of {'{F}'} (see step 5).</Say>
      </Sub>
      <Sub n={8} title="Edges of this element">
        <Say>Local edges: i–j = nodes {i}–{j}, j–m = nodes {j}–{mm}, m–i = nodes {mm}–{i}. Edge conditions here: {el.edges.length === 0 ? 'none (all three edges are interior or insulated).' : el.edges.map(e => `${ed(e.edge)} ${e.kind === 'flux' ? `flux q* = ${e.q}` : `convection h = ${e.h}, T∞ = ${e.Tinf}`}`).join('; ')}.</Say>
        <Say>Total element matrix [k] = [k_c] + [k_h]:</Say>
        <MatrixView M={M2(el.k)} rowLabels={lab} colLabels={lab} caption="[k]" />
      </Sub>
    </div>
  );
}

export function Stage3(p: StageProps) {
  const { a, selE, setSelE } = p;
  if (!a.valid) return <NotSolved a={a} />;
  const el = a.elements[selE - 1];
  return (
    <div>
      <Why>The element equations are the building block of everything else. For one element we integrate the weak form using its shape functions; the result is a small
        conduction matrix <Tex tex="[k]" /> (how strongly its nodal temperatures are coupled) and a load vector <Tex tex="\{f\}" /> (heat applied by generation, flux and convection).</Why>
      <ElementPicker a={a} selE={selE} setSelE={setSelE} />
      {el && (el.dim === '1D' ? <Element1D el={el} a={a} /> : <Element2D el={el} a={a} />)}
    </div>
  );
}
