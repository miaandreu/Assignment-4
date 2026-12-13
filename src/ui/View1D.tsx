import { useRef, useState } from 'react';
import type { Analysis } from '../fem/types';
import type { Model1D } from '../model/types';
import { UNIT_INFO } from '../model/units';
import { colorCss, GRADIENT_CSS } from './colormap';
import { fmtNum } from './format';
import type { ViewOpts } from './viewopts';

const W = 760, H = 300, PAD = 50, Y0 = 150;

export function View1D({ a, opts, setOpts, selE, setSelE, selNode, setSelNode }: {
  a: Analysis; opts: ViewOpts; setOpts: (o: ViewOpts) => void; selE: number | null; setSelE: (e: number) => void; selNode: number | null; setSelNode: (n: number | null) => void;
}) {
  const m = a.model as Model1D;
  const U = UNIT_INFO[m.units];
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  if (m.nodes.length === 0) return <div className="meshwrap"><div className="meshsvg"><div className="empty">Empty model. Use the editor on the left (rod generator, or add nodes and elements), or pick an example from the Examples menu.</div></div></div>;
  const xs = m.nodes.filter(Number.isFinite);
  const xlo = Math.min(...xs), xhi = Math.max(...xs), span = xhi - xlo || 1;
  const X = (x: number) => PAD + ((x - xlo) / span) * (W - 2 * PAD);
  const solved = a.solved;
  const Tlo = solved ? Math.min(...a.T) : 0, Thi = solved ? Math.max(...a.T) : 1;
  const cu = (T: number) => (Thi > Tlo ? (T - Tlo) / (Thi - Tlo) : 0.5);
  const colorOn = opts.contour && solved;
  const maxA = Math.max(...m.elements.map(e => (Number.isFinite(e.A) ? e.A : 1)), 1e-300);
  const thick = (A: number) => 18 + 22 * Math.sqrt(Math.max(A, 0) / maxA);
  const hovTemp = (ev: React.MouseEvent, text: string) => { const r = wrap.current!.getBoundingClientRect(); setTip({ x: ev.clientX - r.left + 12, y: ev.clientY - r.top + 12, text }); };
  const dense = m.nodes.length > 30;
  return (
    <div className="meshwrap">
      <div className="meshbar">
        <label><input type="checkbox" checked={opts.labels} onChange={e => setOpts({ ...opts, labels: e.target.checked })} /> labels</label>
        <label><input type="checkbox" checked={opts.loads} onChange={e => setOpts({ ...opts, loads: e.target.checked })} /> loads and BCs</label>
        <label title={solved ? '' : 'solve first'}><input type="checkbox" disabled={!solved} checked={colorOn} onChange={e => setOpts({ ...opts, contour: e.target.checked })} /> colour by temperature</label>
      </div>
      <div className="meshsvg" ref={wrap}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="1D thermal model" preserveAspectRatio="xMidYMid meet" onMouseLeave={() => setTip(null)}>
          <defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--load)" /></marker></defs>
          {m.elements.map((e, i) => {
            const [a1, b1] = e.nodes;
            const x1 = m.nodes[a1 - 1], x2 = m.nodes[b1 - 1];
            if (x1 === undefined || x2 === undefined) return null;
            const left = X(Math.min(x1, x2)), w = Math.abs(X(x2) - X(x1)), t = thick(e.A);
            const Tm = solved ? (a.T[a1 - 1] + a.T[b1 - 1]) / 2 : 0;
            const gen = e.Q !== 0;
            return (
              <g key={i}>
                <rect x={left} y={Y0 - t / 2} width={w} height={t} fill={colorOn ? colorCss(cu(Tm)) : 'var(--mesh-fill)'} stroke={selE === i + 1 ? 'var(--accent)' : 'var(--line)'} strokeWidth={selE === i + 1 ? 3 : 1.2}
                  style={{ cursor: 'pointer' }} onClick={() => setSelE(i + 1)}
                  onMouseMove={ev => hovTemp(ev, `element ${i + 1}: k=${e.k}, A=${+e.A.toPrecision(4)}${solved ? `, T from ${fmtNum(a.T[a1 - 1], { mode: 'sig', digits: 5 })} to ${fmtNum(a.T[b1 - 1], { mode: 'sig', digits: 5 })} ${U.temp}` : ''}`)} />
                {gen && opts.loads && <text x={left + w / 2} y={Y0 + 4} textAnchor="middle" fontSize="11" fill="var(--load)" pointerEvents="none">Q={e.Q}</text>}
                {opts.labels && <text x={left + w / 2} y={Y0 - t / 2 - 8} textAnchor="middle" fontSize="12" fill="var(--fg)" pointerEvents="none">{dense && i % Math.ceil(m.elements.length / 20) ? '' : `(${i + 1})`}</text>}
                {opts.loads && e.P > 0 && e.h > 0 && [-1, 1].map(s => (
                  <g key={s} stroke="var(--load)" strokeWidth={1.2} fill="none" pointerEvents="none">
                    {[0.25, 0.5, 0.75].map(f => <line key={f} x1={left + w * f} x2={left + w * f} y1={Y0 + s * (t / 2 + 4)} y2={Y0 + s * (t / 2 + 20)} markerEnd="url(#arr)" strokeDasharray="3 2" />)}
                  </g>))}
                {opts.loads && e.P > 0 && e.h > 0 && i === m.elements.findIndex(q => q.P > 0 && q.h > 0) && <text x={left + w / 2} y={Y0 + t / 2 + 34} textAnchor="middle" fontSize="11" fill="var(--load)">h={e.h}, T∞={e.Tinf}</text>}
                {opts.loads && e.P > 0 && e.qLat !== 0 && <text x={left + w / 2} y={Y0 - t / 2 - 22} textAnchor="middle" fontSize="11" fill="var(--load)">q*={e.qLat}</text>}
              </g>
            );
          })}
          {m.nodes.map((x, i) => Number.isFinite(x) && (
            <g key={i} style={{ cursor: 'pointer' }} onClick={() => setSelNode(selNode === i + 1 ? null : i + 1)}
              onMouseMove={ev => hovTemp(ev, `node ${i + 1}: x = ${x} ${U.length}${solved ? `, T = ${fmtNum(a.T[i], { mode: 'sig', digits: 6 })} ${U.temp}` : ''}`)}>
              <circle cx={X(x)} cy={Y0} r={selNode === i + 1 ? 7 : 4.5} fill={selNode === i + 1 ? 'var(--accent)' : 'var(--fg)'} />
              {opts.labels && !(dense && i % Math.ceil(m.nodes.length / 20)) && <text x={X(x)} y={Y0 + 62} textAnchor="middle" fontSize="12" fill="var(--fg)" pointerEvents="none">{i + 1}</text>}
              {opts.labels && !(dense && i % Math.ceil(m.nodes.length / 20)) && <text x={X(x)} y={Y0 + 76} textAnchor="middle" fontSize="10" fill="var(--muted)" pointerEvents="none">x={fmtNum(x, { mode: 'sig', digits: 4 })}</text>}
            </g>
          ))}
          {opts.loads && m.prescribed.map((p, i) => { const x = m.nodes[p.node - 1]; if (x === undefined) return null; const cx = X(x);
            return <g key={'p' + i} pointerEvents="none"><path d={`M${cx},${Y0 - 28} L${cx},${Y0 + 28}`} stroke="var(--support)" strokeWidth={4} />{[-3, -1, 1, 3].map(k => <line key={k} x1={cx} x2={cx + (cx < W / 2 ? -9 : 9)} y1={Y0 + k * 8} y2={Y0 + k * 8 + 8} stroke="var(--support)" />)}
              <text x={cx} y={Y0 - 34} textAnchor="middle" fontSize="11" fill="var(--support)">T={p.T}</text></g>; })}
          {opts.loads && m.endConv.map((c, i) => { const x = m.nodes[c.node - 1]; if (x === undefined) return null; const cx = X(x); const dir = cx > W / 2 ? 1 : -1;
            return <g key={'c' + i} pointerEvents="none" stroke="var(--load)" strokeWidth={1.4} fill="none">{[-14, 0, 14].map(k => <path key={k} d={`M${cx + dir * 8},${Y0 + k} q${dir * 8},-4 ${dir * 16},0 t${dir * 16},0`} />)}
              <text x={cx + dir * 28} y={Y0 - 22} textAnchor="middle" fontSize="11" fill="var(--load)" stroke="none">h={c.h}, T∞={c.Tinf}</text></g>; })}
          {opts.loads && m.endFlux.map((c, i) => { const x = m.nodes[c.node - 1]; if (x === undefined) return null; const cx = X(x); const dir = cx > W / 2 ? 1 : -1; const into = c.q >= 0;
            const x0 = cx + dir * (into ? 50 : 8), x1 = cx + dir * (into ? 8 : 50);
            return <g key={'f' + i} pointerEvents="none"><line x1={x0} x2={x1} y1={Y0} y2={Y0} stroke="var(--load)" strokeWidth={2.5} markerEnd="url(#arr)" /><text x={cx + dir * 30} y={Y0 - 12} textAnchor="middle" fontSize="11" fill="var(--load)">q*={c.q}</text></g>; })}
          {opts.loads && m.pointHeat.map((q, i) => { const x = m.nodes[q.node - 1]; if (x === undefined) return null; const cx = X(x);
            return <g key={'q' + i} pointerEvents="none"><line x1={cx} x2={cx} y1={q.q >= 0 ? Y0 + 56 : Y0 + 14} y2={q.q >= 0 ? Y0 + 14 : Y0 + 56} stroke="var(--load)" strokeWidth={2.5} markerEnd="url(#arr)" /><text x={cx + 6} y={Y0 + 40} fontSize="11" fill="var(--load)">{q.q} {U.heat}</text></g>; })}
        </svg>
        {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
      </div>
      <div className="meshfoot">
        {colorOn ? <span className="legend"><span>{fmtNum(Tlo, { mode: 'sig', digits: 4 })}</span><span className="bar" style={{ background: GRADIENT_CSS }} /><span>{fmtNum(Thi, { mode: 'sig', digits: 4 })} {U.temp}</span></span> : <span className="muted">Rod drawn with thickness ∝ √A. Click an element or node to select it.</span>}
        <span className="muted">green block = prescribed T · wavy = convection · arrow = flux or point heat (into the body when pointing toward it)</span>
      </div>
    </div>
  );
}
