import type { Analysis } from '../fem/types';
import { UNIT_INFO } from '../model/units';
import { NotSolved, Say } from './common';
import { MatrixView, tLabels, VectorView } from './Tex';

/** Element inspector: geometry, matrices, load vector, ID array, and where this element sits inside the global [K] and {F}. */
export function Inspector({ a, e }: { a: Analysis; e: number }) {
  if (!a.valid) return <NotSolved a={a} />;
  const el = a.elements[e - 1];
  if (!el) return <Say>Select an element (click it in the model view, or use the editor).</Say>;
  const U = UNIT_INFO[a.model.units];
  const lab = tLabels(el.ids);
  const touched = new Set<string>(); el.ids.forEach(i => el.ids.forEach(j => touched.add(`${i},${j}`)));
  const rowsTouched = new Set(el.ids);
  const all = tLabels(Array.from({ length: a.ndof }, (_, i) => i));
  const contribF = new Array<number>(a.ndof).fill(0); el.ids.forEach((d, i) => (contribF[d] += el.f[i]));
  return (
    <div>
      <Say><b>Element {e}</b> ({el.dim === '1D' ? '2-node bar' : '3-node triangle'}): nodes {el.nodes.join(', ')}; ID array = ({el.ids.map(d => `t${d + 1}`).join(', ')}).</Say>
      {el.dim === '1D' && <Say>x<sub>i</sub> = {el.x[0]}, x<sub>j</sub> = {el.x[1]}, L = {+el.L.toPrecision(6)} {U.length}; k = {el.k_xx}, A = {+el.A.toPrecision(5)}, P = {+el.P.toPrecision(5)}; [B] = [{+el.B[0].toPrecision(5)}, {+el.B[1].toPrecision(5)}].</Say>}
      {el.dim === '2D' && <><Say>Area A = {+el.shape.A.toPrecision(6)}, t = {el.t}, material “{el.materialName}” (k<sub>xx</sub> = {el.kxx}, k<sub>yy</sub> = {el.kyy}).</Say>
        <MatrixView M={el.B.toRows()} colLabels={lab} noFactor caption="[B] (constant over the element)" /></>}
      <MatrixView M={el.kc.toRows()} rowLabels={lab} colLabels={lab} caption="[k_c] conduction" />
      {el.kh.maxAbs() > 0 && <MatrixView M={el.kh.toRows()} rowLabels={lab} colLabels={lab} caption={el.dim === '1D' ? '[k_h] lateral convection' : '[k_h] edge convection'} />}
      {el.kEnd.maxAbs() > 0 && <MatrixView M={el.kEnd.toRows()} rowLabels={lab} colLabels={lab} caption="free-end convection term" />}
      <VectorView values={el.f} labels={lab} caption={`{f} (${U.heat})`} />
      {el.loads.map((t, i) => <div key={i} className="muted">• {t.label}: {t.values.map(v => +v.toPrecision(5)).join(', ')}</div>)}
      <h3>Its contribution inside the global [K] and {'{F}'}</h3>
      {a.Kdense ? <>
        <MatrixView M={a.Kdense} rowLabels={all} colLabels={all} rowNode={all.map((_, i) => i + 1)} colNode={all.map((_, i) => i + 1)} defaultFilter={a.ndof > 12 ? el.nodes.join(', ') : ''}
          fill={(i, j) => (touched.has(`${i},${j}`) ? '#fde68a' : undefined)} caption="global [K]: highlighted cells receive entries from this element" />
        <MatrixView M={Array.from({ length: a.ndof }, (_, i) => [a.F[i], contribF[i]])} rowLabels={all} colLabels={[{ tex: 'F', text: 'F (total)' }, { tex: 'f_e', text: 'from this element' }]} rowNode={all.map((_, i) => i + 1)} noFactor
          fill={i => (rowsTouched.has(i) ? '#fde68a' : undefined)} defaultFilter={a.ndof > 12 ? el.nodes.join(', ') : ''} caption="global {F} and this element’s share" />
      </> : <Say>The dense global matrix is not drawn for models this large; the element’s entries above are added at rows and columns {el.ids.map(d => d + 1).join(', ')}.</Say>}
    </div>
  );
}
