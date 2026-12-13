import { useState, type ReactNode } from 'react';
import type { Analysis } from '../fem/types';
import { UNIT_INFO } from '../model/units';
import { Tex } from './Tex';
import type { ViewOpts } from './viewopts';

/** Props every solution stage receives. */
export interface StageProps {
  a: Analysis;
  /** selected element (1-based) */
  selE: number;
  setSelE: (e: number) => void;
  goto: (stage: number) => void;
  /** BC method shown in step 6 and used for the solve display */
  bc: 'logan' | 'partition';
  setBc: (m: 'logan' | 'partition') => void;
  view: ViewOpts;
  setView: (v: ViewOpts) => void;
}

export function Why({ children }: { children: ReactNode }) {
  return <details className="why" open><summary>Why this step?</summary><div>{children}</div></details>;
}
export function Say({ children }: { children: ReactNode }) { return <p className="say">{children}</p>; }
export function Sub({ n, title, children }: { n?: number | string; title: string; children: ReactNode }) {
  return <section className="sub"><h4>{n !== undefined && <span className="subn">{n}</span>} {title}</h4>{children}</section>;
}
export function Eq({ tex }: { tex: string }) { return <Tex tex={tex} block />; }

export function ElementPicker({ a, selE, setSelE }: Pick<StageProps, 'a' | 'selE' | 'setSelE'>) {
  const n = a.elements.length;
  return (
    <div className="picker">
      <label>Element:{' '}
        <button onClick={() => setSelE(Math.max(1, selE - 1))} disabled={selE <= 1} aria-label="previous element">◀</button>{' '}
        {n <= 200 ? (
          <select value={selE} onChange={e => setSelE(+e.target.value)}>
            {a.elements.map(el => <option key={el.e} value={el.e}>{el.e}: nodes {el.nodes.join(', ')}</option>)}
          </select>
        ) : <input type="number" min={1} max={n} value={selE} onChange={e => setSelE(Math.min(n, Math.max(1, +e.target.value || 1)))} style={{ width: 80 }} />}{' '}
        <button onClick={() => setSelE(Math.min(n, selE + 1))} disabled={selE >= n} aria-label="next element">▶</button>
        <span className="muted"> of {n} (you can also click an element in the model view)</span>
      </label>
    </div>
  );
}

export function UnitsNote({ a }: { a: Analysis }) {
  const u = UNIT_INFO[a.model.units];
  return <span className="muted">Units: temperature {u.temp}, length {u.length}, heat {u.heat}, k in {u.k}, h in {u.h}.</span>;
}

/** Standard banner when a stage cannot show results because the model failed. */
export function NotSolved({ a }: { a: Analysis }) {
  if (!a.valid) return <div className="banner err" role="alert"><b>Fix the input first.</b> The analysis cannot run until the errors listed under “1. Model” are resolved.</div>;
  return <div className="banner err" role="alert"><b>The model cannot be solved yet.</b> {a.failure}</div>;
}

/** A table that shows `pageSize` rows at a time, so very large models stay responsive. */
export function Paged<T>({ rows, pageSize = 20, render, head }: { rows: T[]; pageSize?: number; render: (r: T, i: number) => ReactNode; head: ReactNode }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const p = Math.min(page, pages - 1);
  return (
    <div>
      <div className="scroll-y"><table className="grid compact"><thead>{head}</thead><tbody>{rows.slice(p * pageSize, (p + 1) * pageSize).map((r, i) => render(r, p * pageSize + i))}</tbody></table></div>
      {pages > 1 && <div className="pager">rows {p * pageSize + 1}–{Math.min(rows.length, (p + 1) * pageSize)} of {rows.length}{' '}
        <button onClick={() => setPage(Math.max(0, p - 1))} disabled={p === 0}>◀</button>{' '}
        <button onClick={() => setPage(Math.min(pages - 1, p + 1))} disabled={p >= pages - 1}>▶</button></div>}
    </div>
  );
}

/** Text input that accepts a number; keeps what the user types while it is invalid and flags it red. */
export function NumInput({ value, onChange, width = 70, title, min }: { value: number; onChange: (v: number) => void; width?: number; title?: string; min?: number }) {
  const [txt, setTxt] = useState<string | null>(null);
  const shown = txt ?? String(value);
  const bad = txt !== null && !(txt.trim() !== '' && Number.isFinite(Number(txt)));
  return (
    <input className={bad ? 'bad' : ''} style={{ width }} title={title} inputMode="decimal" value={shown} aria-invalid={bad}
      onChange={e => { const t = e.target.value; setTxt(t); const v = Number(t); if (t.trim() !== '' && Number.isFinite(v) && (min === undefined || v >= min)) onChange(v); }}
      onBlur={() => setTxt(null)} />
  );
}

export const dofWord = (d: number) => `t${d + 1}`;
export const idLabel = (ids: number[]) => ids.map(dofWord).join(' ');
