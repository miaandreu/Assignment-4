import katex from 'katex';
import 'katex/dist/katex.min.css';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { Matrix } from '../linalg';
import { DEFAULT_FMT, fmtNum, fmtTex, type NumFmt } from './format';

/** Display settings shared by every matrix: significant figures / scientific notation, factor-out, zoom. */
export interface Display { fmt: NumFmt; factor: boolean; zoom: number }
export const DisplayCtx = createContext<Display>({ fmt: DEFAULT_FMT, factor: false, zoom: 1 });
export const useDisplay = () => useContext(DisplayCtx);

export function Tex({ tex, block = false }: { tex: string; block?: boolean }) {
  const html = useMemo(() => katex.renderToString(tex, { displayMode: block, throwOnError: false, strict: 'ignore', trust: false }), [tex, block]);
  return <span className={block ? 'tex-block' : 'tex-inline'} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Make a unit string safe inside \\text{...}: superscript digits and the degree sign become math. */
export const tx = (u: string) => u.replace(/²/g, '$^2$').replace(/³/g, '$^3$').replace(/°/g, '$^\\circ$');

/** A label usable in both KaTeX and plain HTML tables. */
export interface Label { tex: string; text: string }
/** Temperature DOF labels: node n owns DOF n (0-based index d = n-1), unknown t_n. */
export const tLabel = (d: number): Label => ({ tex: `t_{${d + 1}}`, text: `t${d + 1}` });
export const tLabels = (ids: number[]) => ids.map(tLabel);
export const fLabel = (d: number): Label => ({ tex: `F_{${d + 1}}`, text: `F${d + 1}` });

const GRAY = '#9ca3af';

/** Common scalar of a matrix whose entries are (nearly) integer multiples of it, like Logan's "375,000/0.91 [ ... ]". */
export function factorOut(rows: number[][], denom?: number): { scalar: number; rows: number[][]; label: string } | null {
  let mn = Infinity, mx = 0;
  for (const r of rows) for (const v of r) { const a = Math.abs(v); if (a > 0) { mn = Math.min(mn, a); mx = Math.max(mx, a); } }
  if (!Number.isFinite(mn) || mx / mn > 1e7) return null;
  const isInt = (x: number) => Math.abs(x - Math.round(x)) < 1e-6 * Math.max(1, Math.abs(x));
  for (let q = 1; q <= 60; q++) {
    const s = mn / q;
    if (rows.every(r => r.every(v => isInt(v / s))) && mx / s < 1e6) {
      const out = rows.map(r => r.map(v => Math.round(v / s)));
      const withCommas = (n: number) => Math.round(n).toLocaleString('en-US').replace(/,/g, '{,}');
      let label: string;
      if (denom && isInt(s * denom) && s * denom > 1) label = `\\dfrac{${withCommas(s * denom)}}{${+denom.toPrecision(6)}}`;
      else label = fmtTex(s, { mode: 'sig', digits: 6 });
      return { scalar: s, rows: out, label };
    }
  }
  return null;
}

/** A "natural unit" for factoring a matrix, e.g. A k / L = 4π, so entries print as simple fractions: 4π [[2, −1/2], [−1/2, 2]]. */
export interface FactorBase { value: number; tex: string }
const isFrac = (x: number): { p: number; q: number } | null => {
  for (let q = 1; q <= 12; q++) { const p = x * q; if (Math.abs(p - Math.round(p)) < 1e-9 * Math.max(1, Math.abs(p))) return { p: Math.round(p), q }; }
  return null;
};
export function fracTex(x: number): string {
  const f = isFrac(x);
  if (!f) return fmtTex(x);
  if (f.q === 1) return String(f.p);
  return `${f.p < 0 ? '-' : ''}\\tfrac{${Math.abs(f.p)}}{${f.q}}`;
}
/** Build a FactorBase from a number; recognises simple multiples of π (4π, 2π, …). */
export function makeFactorBase(value: number): FactorBase | null {
  if (!Number.isFinite(value) || value === 0) return null;
  const r = value / Math.PI;
  const f = isFrac(r);
  if (f && Math.abs(r) >= 0.1 && Math.abs(r) < 1e4) return { value, tex: f.q === 1 ? (f.p === 1 ? '\\pi' : `${f.p}\\pi`) : `\\tfrac{${f.p}\\pi}{${f.q}}` };
  return { value, tex: fmtTex(value, { mode: 'sig', digits: 5 }) };
}

export interface MatOpts {
  factorBase?: FactorBase | null;
  rowLabels?: Label[];
  colLabels?: Label[];
  fmt: NumFmt;
  /** try "scalar × integer matrix" */
  factor?: boolean;
  denom?: number;
  color?: (i: number, j: number) => string | undefined;
  fill?: (i: number, j: number) => string | undefined;
  /** dim zero entries (default true) */
  faintZeros?: boolean;
  /** draw these rows / columns struck through (boundary-condition elimination) */
  strikeRows?: Set<number>;
  strikeCols?: Set<number>;
  /** LaTeX written before the matrix, e.g. "[B]=\\dfrac{1}{200}" */
  prefix?: string;
}

/** LaTeX bmatrix-style array with row/column DOF labels. */
export function matrixTex(M: Matrix | number[][], o: MatOpts): string {
  let rows = M instanceof Matrix ? M.toRows() : M;
  const nr = rows.length, nc = nr ? rows[0].length : 0;
  let prefix = o.prefix ?? '';
  let useFrac = false;
  if (o.factor && o.factorBase) {
    const sc = rows.map(r => r.map(v => v / o.factorBase!.value));
    if (sc.every(r => r.every(v => isFrac(v)))) { rows = sc; prefix += o.factorBase.tex + '\\,'; useFrac = true; }
  }
  if (o.factor && !useFrac) { const f = factorOut(rows, o.denom); if (f) { rows = f.rows; prefix += f.label + '\\,'; } }
  let maxAbs = 0;
  for (const r of rows) for (const v of r) maxAbs = Math.max(maxAbs, Math.abs(v));
  const zeroTol = 1e-12 * maxAbs;
  const cell = (i: number, j: number) => {
    const raw = rows[i][j];
    const isZero = Math.abs(raw) <= zeroTol;
    let s = isZero ? '0' : useFrac ? fracTex(raw) : fmtTex(raw, o.fmt);
    const struck = o.strikeRows?.has(i) || o.strikeCols?.has(j);
    const col = struck ? '#dc2626' : isZero && o.faintZeros !== false ? GRAY : o.color?.(i, j);
    if (struck) s = `\\cancel{${s}}`;
    if (col) s = `\\textcolor{${col}}{${s}}`;
    const fill = o.fill?.(i, j);
    if (fill) s = `\\colorbox{${fill}}{$\\textcolor{#000000}{${s}}$}`;
    return s;
  };
  const hasRow = !!o.rowLabels, hasCol = !!o.colLabels;
  const spec = (hasRow ? 'r|' : '') + 'c'.repeat(nc);
  const lines: string[] = [];
  if (hasCol) lines.push((hasRow ? ' & ' : '') + o.colLabels!.map(l => `\\scriptstyle ${l.tex}`).join(' & ') + ' \\\\ \\hline');
  for (let i = 0; i < nr; i++) {
    const rl = hasRow ? `\\scriptstyle ${o.rowLabels![i].tex} & ` : '';
    lines.push(rl + Array.from({ length: nc }, (_, j) => cell(i, j)).join(' & '));
  }
  return `${prefix}\\left[\\begin{array}{${spec}}${lines.join(' \\\\ ')}\\end{array}\\right]`;
}

export function vectorTex(values: ArrayLike<number>, labels: Label[] | undefined, fmt: NumFmt, o: { strike?: Set<number>; fill?: (i: number) => string | undefined } = {}): string {
  const rows = Array.from({ length: values.length }, (_, i) => {
    let s = fmtTex(values[i], fmt);
    if (o.strike?.has(i)) s = `\\textcolor{#dc2626}{\\cancel{${s}}}`;
    const f = o.fill?.(i);
    if (f) s = `\\colorbox{${f}}{$\\textcolor{#000000}{${s}}$}`;
    return (labels ? `\\scriptstyle ${labels[i].tex} & ` : '') + s;
  });
  return `\\left\\{\\begin{array}{${labels ? 'r|' : ''}r}${rows.join(' \\\\ ')}\\end{array}\\right\\}`;
}

export interface MatrixViewProps {
  M: Matrix | number[][];
  rowLabels?: Label[];
  colLabels?: Label[];
  color?: (i: number, j: number) => string | undefined;
  fill?: (i: number, j: number) => string | undefined;
  /** Node owning each row / column: enables "show only node n" filtering of big tables. */
  rowNode?: number[];
  colNode?: number[];
  denom?: number;
  factorBase?: FactorBase | null;
  strikeRows?: Set<number>;
  strikeCols?: Set<number>;
  forceTable?: boolean;
  caption?: ReactNode;
  /** do not offer factor-out (e.g. for vectors of unlike quantities) */
  noFactor?: boolean;
  prefix?: string;
  /** initial node filter for big tables, e.g. "3, 4" */
  defaultFilter?: string;
}

const TEX_LIMIT = 12;
const TABLE_CAP = 40;

/** Small matrices as real LaTeX; big ones as a scrollable table with sticky labels, dimmed zeros and a node filter. */
export function MatrixView(p: MatrixViewProps) {
  const d = useDisplay();
  const mat = useMemo(() => (p.M instanceof Matrix ? p.M : Matrix.fromRows(p.M)), [p.M]);
  const { rows: nr, cols: nc } = mat;
  const [showAll, setShowAll] = useState(false);
  const [filter, setFilter] = useState(p.defaultFilter ?? '');
  const asTex = !p.forceTable && nr <= TEX_LIMIT && nc <= TEX_LIMIT;
  const tex = useMemo(
    () => (asTex ? matrixTex(mat.toRows(), { rowLabels: p.rowLabels, colLabels: p.colLabels, fmt: d.fmt, factor: d.factor && !p.noFactor, denom: p.denom, factorBase: p.factorBase, color: p.color, fill: p.fill, strikeRows: p.strikeRows, strikeCols: p.strikeCols, prefix: p.prefix }) : ''),
    [asTex, mat, p.factorBase, p.prefix, p.rowLabels, p.colLabels, d.fmt, d.factor, p.color, p.fill, p.denom, p.noFactor, p.strikeRows, p.strikeCols],
  );
  if (nr === 0 || nc === 0) return <div className="muted">(empty matrix)</div>;
  if (asTex) return (
    <figure className="matrix" style={{ fontSize: `${d.zoom}em` }}>
      <div className="matrix-scroll"><Tex tex={tex} block /></div>
      {p.caption && <figcaption>{p.caption}</figcaption>}
    </figure>
  );
  const maxAbs = mat.maxAbs();
  const wanted = new Set(filter.split(/[,\s]+/).map(s => parseInt(s, 10)).filter(Number.isFinite));
  const keep = (idx: number, nodes?: number[]) => wanted.size === 0 || !nodes || wanted.has(nodes[idx]);
  let ri = Array.from({ length: nr }, (_, i) => i).filter(i => keep(i, p.rowNode));
  let ci = Array.from({ length: nc }, (_, j) => j).filter(j => keep(j, p.colNode));
  const capped = !showAll && (ri.length > TABLE_CAP || ci.length > TABLE_CAP);
  if (capped) { ri = ri.slice(0, TABLE_CAP); ci = ci.slice(0, TABLE_CAP); }
  return (
    <figure className="matrix" style={{ fontSize: `${d.zoom}em` }}>
      {p.rowNode && (
        <label className="filter">Show only node(s): <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="e.g. 2, 3 (blank = all)" size={18} /></label>
      )}
      <div className="matrix-scroll tall">
        <table className="mtable">
          <thead><tr><th className="corner" />{ci.map(j => <th key={j} className={'colhead' + (p.strikeCols?.has(j) ? ' struck' : '')}>{p.colLabels ? p.colLabels[j].text : j + 1}</th>)}</tr></thead>
          <tbody>
            {ri.map(i => (
              <tr key={i} className={p.strikeRows?.has(i) ? 'struck' : ''}>
                <th className="rowhead">{p.rowLabels ? p.rowLabels[i].text : i + 1}</th>
                {ci.map(j => {
                  const v = mat.get(i, j);
                  const zero = Math.abs(v) <= 1e-12 * maxAbs;
                  return <td key={j} className={(zero ? 'zero ' : '') + (p.strikeCols?.has(j) ? 'struck' : '')} style={{ color: p.fill?.(i, j) ? '#000' : zero ? undefined : p.color?.(i, j), background: p.fill?.(i, j) }}>{zero ? '0' : fmtNum(v, d.fmt)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {capped && <div className="muted">Showing the first {TABLE_CAP}×{TABLE_CAP} of {nr}×{nc}. <button className="link" onClick={() => setShowAll(true)}>Show everything</button> (slow for big models) or filter by node above.</div>}
      {p.caption && <figcaption>{p.caption}</figcaption>}
    </figure>
  );
}

export function VectorView({ values, labels, caption, strike, fill }: { values: ArrayLike<number>; labels?: Label[]; caption?: ReactNode; strike?: Set<number>; fill?: (i: number) => string | undefined }) {
  const d = useDisplay();
  const tex = useMemo(() => vectorTex(values, labels, d.fmt, { strike, fill }), [values, labels, d.fmt, strike, fill]);
  if (values.length > 24) return (
    <MatrixView M={Array.from({ length: values.length }, (_, i) => [values[i]])} rowLabels={labels} colLabels={[{ tex: '', text: 'value' }]} forceTable noFactor
      strikeRows={strike} caption={caption} rowNode={labels ? labels.map(l => parseInt(l.text.replace(/\D/g, ''), 10)) : undefined} />
  );
  return (
    <figure className="matrix" style={{ fontSize: `${d.zoom}em` }}>
      <div className="matrix-scroll"><Tex tex={tex} block /></div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/** Number formatter helpers bound to the current display format. */
export function useNum() {
  const { fmt } = useDisplay();
  return {
    n: (v: number) => fmtTex(v, fmt),
    p: (v: number) => { const s = fmtTex(v, fmt); return v < 0 ? `(${s})` : s; },
    t: (v: number) => fmtNum(v, fmt),
  };
}
