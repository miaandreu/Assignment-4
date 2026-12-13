import { useEffect, useMemo, useRef, useState } from 'react';
import type { Analysis } from '../fem/types';
import { boundaryEdges } from '../model/generate2d';
import { findEdge } from '../model/geometry';
import type { Model2D } from '../model/types';
import { UNIT_INFO } from '../model/units';
import { colorCss, colorRGB, GRADIENT_CSS } from './colormap';
import { fmtNum } from './format';
import type { ViewOpts } from './viewopts';

export type EditMode = 'select' | 'addNode' | 'addTri' | 'pickEdge';
const MAT_TINTS = ['#e0e7ff', '#fde68a66', '#bbf7d066', '#fbcfe866', '#bae6fd66', '#ddd6fe66'];

interface Props {
  a: Analysis; opts: ViewOpts; setOpts: (o: ViewOpts) => void;
  selE: number | null; setSelE: (e: number) => void; selNode: number | null; setSelNode: (n: number | null) => void;
  mode: EditMode; snap: number;
  selEdge: [number, number] | null; setSelEdge: (e: [number, number] | null) => void;
  onAddNode: (x: number, y: number) => void; onAddElement: (n: [number, number, number]) => void;
}

export function View2D(p: Props) {
  const { a, opts, setOpts, selE, setSelE, selNode, setSelNode, mode, snap, selEdge, setSelEdge } = p;
  const m = a.model as Model2D;
  const U = UNIT_INFO[m.units];
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 600, h: 420 });
  const [vp, setVp] = useState({ k: 1, dx: 0, dy: 0 });
  const [pending, setPending] = useState<number[]>([]);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const drag = useRef<{ x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);

  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 600, h: el.clientHeight || 420 })); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => { if (mode !== 'addTri') setPending([]); }, [mode]);

  // model -> screen transform
  const tf = useMemo(() => {
    const pts = m.nodes.filter(n => Number.isFinite(n.x) && Number.isFinite(n.y));
    const x0 = pts.length ? Math.min(...pts.map(q => q.x)) : 0, x1 = pts.length ? Math.max(...pts.map(q => q.x)) : 1;
    const y0 = pts.length ? Math.min(...pts.map(q => q.y)) : 0, y1 = pts.length ? Math.max(...pts.map(q => q.y)) : 1;
    const pad = 40, sx = (size.w - 2 * pad) / ((x1 - x0) || 1), sy = (size.h - 2 * pad) / ((y1 - y0) || 1);
    const s = Math.min(sx, sy) * vp.k;
    const ox = (size.w - (x1 - x0) * s) / 2 + vp.dx, oy = (size.h - (y1 - y0) * s) / 2 + vp.dy;
    return { s, X: (x: number) => ox + (x - x0) * s, Y: (y: number) => size.h - oy - (y - y0) * s, ix: (px: number) => (px - ox) / s + x0, iy: (py: number) => (size.h - oy - py) / s + y0 };
  }, [m.nodes, size, vp]);

  const valid = (e: Model2D['elements'][number]) => e.nodes.every(n => m.nodes[n - 1]);
  const sc = (n: number) => ({ x: tf.X(m.nodes[n - 1].x), y: tf.Y(m.nodes[n - 1].y) });
  const solved = a.solved;
  const Tlo = solved ? Math.min(...a.T) : 0, Thi = solved ? Math.max(...a.T) : 1;
  const cu = (T: number) => (Thi > Tlo ? (T - Tlo) / (Thi - Tlo) : 0.5);
  const bEdges = useMemo(() => (m.elements.every(valid) ? boundaryEdges(m.elements) : []), [m.elements, m.nodes]); // eslint-disable-line react-hooks/exhaustive-deps

  // temperature contour on a canvas: per-pixel barycentric interpolation (exact for the linear CST field)
  useEffect(() => {
    const c = cv.current; if (!c) return;
    c.width = size.w; c.height = size.h;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, size.w, size.h);
    if (!opts.contour || !solved) return;
    const img = ctx.createImageData(size.w, size.h), d = img.data;
    for (const el of m.elements) {
      if (!valid(el)) continue;
      const P = el.nodes.map(n => ({ x: tf.X(m.nodes[n - 1].x), y: tf.Y(m.nodes[n - 1].y), u: cu(a.T[n - 1]) }));
      const minx = Math.max(0, Math.floor(Math.min(P[0].x, P[1].x, P[2].x))), maxx = Math.min(size.w - 1, Math.ceil(Math.max(P[0].x, P[1].x, P[2].x)));
      const miny = Math.max(0, Math.floor(Math.min(P[0].y, P[1].y, P[2].y))), maxy = Math.min(size.h - 1, Math.ceil(Math.max(P[0].y, P[1].y, P[2].y)));
      const den = (P[1].y - P[2].y) * (P[0].x - P[2].x) + (P[2].x - P[1].x) * (P[0].y - P[2].y);
      if (Math.abs(den) < 1e-9) continue;
      for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
        const l0 = ((P[1].y - P[2].y) * (x + 0.5 - P[2].x) + (P[2].x - P[1].x) * (y + 0.5 - P[2].y)) / den;
        const l1 = ((P[2].y - P[0].y) * (x + 0.5 - P[2].x) + (P[0].x - P[2].x) * (y + 0.5 - P[2].y)) / den;
        const l2 = 1 - l0 - l1, e = -0.02;
        if (l0 < e || l1 < e || l2 < e) continue;
        const [r, g, b] = colorRGB(l0 * P[0].u + l1 * P[1].u + l2 * P[2].u);
        const o = (y * size.w + x) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [a, opts.contour, size, tf, solved]); // eslint-disable-line react-hooks/exhaustive-deps

  // isotherms: where the linear field crosses a level inside each triangle
  const isoPaths = useMemo(() => {
    if (!opts.isotherms || !solved || !(Thi > Tlo)) return [];
    const out: { d: string; T: number }[] = [];
    for (let k = 1; k <= opts.nIso; k++) {
      const L = Tlo + ((Thi - Tlo) * k) / (opts.nIso + 1);
      let d = '';
      for (const el of m.elements) {
        if (!valid(el)) continue;
        const v = el.nodes.map(n => a.T[n - 1]), q = el.nodes.map(n => m.nodes[n - 1]);
        const pts: [number, number][] = [];
        for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
          if ((v[i] - L) * (v[j] - L) < 0) { const f = (L - v[i]) / (v[j] - v[i]); pts.push([tf.X(q[i].x + f * (q[j].x - q[i].x)), tf.Y(q[i].y + f * (q[j].y - q[i].y))]); }
        }
        if (pts.length === 2) d += `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}L${pts[1][0].toFixed(1)},${pts[1][1].toFixed(1)}`;
      }
      if (d) out.push({ d, T: L });
    }
    return out;
  }, [a, opts.isotherms, opts.nIso, tf, solved]); // eslint-disable-line react-hooks/exhaustive-deps

  const nearestEdge = (px: number, py: number) => {
    let best: [number, number] | null = null, bd = 12;
    for (const [n1, n2] of bEdges) {
      const A = sc(n1), B = sc(n2), dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((px - A.x) * dx + (py - A.y) * dy) / L2));
      const dd = Math.hypot(px - (A.x + t * dx), py - (A.y + t * dy));
      if (dd < bd) { bd = dd; best = [n1, n2]; }
    }
    return best;
  };
  const nearestNode = (px: number, py: number, r = 11) => {
    let best = -1, bd = r;
    m.nodes.forEach((n, i) => { const dd = Math.hypot(tf.X(n.x) - px, tf.Y(n.y) - py); if (dd < bd) { bd = dd; best = i + 1; } });
    return best;
  };
  const pos = (ev: React.MouseEvent) => { const r = box.current!.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  const onClick = (ev: React.MouseEvent) => {
    if (drag.current?.moved) return;
    const { x, y } = pos(ev);
    if (mode === 'addNode') {
      let mx = tf.ix(x), my = tf.iy(y);
      if (snap > 0) { mx = Math.round(mx / snap) * snap; my = Math.round(my / snap) * snap; }
      p.onAddNode(+mx.toPrecision(10), +my.toPrecision(10));
    } else if (mode === 'addTri') {
      const n = nearestNode(x, y, 16);
      if (n > 0 && !pending.includes(n)) { const np = [...pending, n]; if (np.length === 3) { p.onAddElement(np as [number, number, number]); setPending([]); } else setPending(np); }
    } else if (mode === 'pickEdge') {
      const e = nearestEdge(x, y); setSelEdge(e);
    } else {
      const n = nearestNode(x, y);
      if (n > 0) { setSelNode(selNode === n ? null : n); return; }
      const f = findElementAt(x, y); if (f) setSelE(f.e);
    }
  };
  const findElementAt = (px: number, py: number) => {
    const mx = tf.ix(px), my = tf.iy(py);
    for (let i = 0; i < m.elements.length; i++) {
      const el = m.elements[i]; if (!valid(el)) continue;
      const q = el.nodes.map(n => m.nodes[n - 1]);
      const den = (q[1].y - q[2].y) * (q[0].x - q[2].x) + (q[2].x - q[1].x) * (q[0].y - q[2].y);
      if (!den) continue;
      const l0 = ((q[1].y - q[2].y) * (mx - q[2].x) + (q[2].x - q[1].x) * (my - q[2].y)) / den, l1 = ((q[2].y - q[0].y) * (mx - q[2].x) + (q[0].x - q[2].x) * (my - q[2].y)) / den, l2 = 1 - l0 - l1;
      if (l0 >= -1e-9 && l1 >= -1e-9 && l2 >= -1e-9) return { e: i + 1, l: [l0, l1, l2] };
    }
    return null;
  };
  const onMove = (ev: React.MouseEvent) => {
    const { x, y } = pos(ev);
    if (drag.current) {
      const d = drag.current; const ddx = x - d.x, ddy = y - d.y;
      if (Math.abs(ddx) + Math.abs(ddy) > 3) d.moved = true;
      if (d.moved) { setVp(v => ({ ...v, dx: d.dx + ddx, dy: d.dy - ddy })); setTip(null); return; }
    }
    const n = nearestNode(x, y);
    if (n > 0) { setTip({ x: x + 12, y: y + 12, text: `node ${n}: (${m.nodes[n - 1].x}, ${m.nodes[n - 1].y})${solved ? `, T = ${fmtNum(a.T[n - 1], { mode: 'sig', digits: 6 })} ${U.temp}` : ''}` }); return; }
    const f = findElementAt(x, y);
    if (f) {
      const el = m.elements[f.e - 1], r = a.results[f.e - 1];
      const T = solved ? el.nodes.reduce((s, nd, k) => s + f.l[k] * a.T[nd - 1], 0) : null;
      setTip({ x: x + 12, y: y + 12, text: `element ${f.e}${T !== null ? `, T ≈ ${fmtNum(T, { mode: 'sig', digits: 5 })} ${U.temp}` : ''}${r ? `, q = (${fmtNum(r.flux[0], { mode: 'sig', digits: 4 })}, ${fmtNum(r.flux[1], { mode: 'sig', digits: 4 })}) ${U.flux}` : ''}` });
    } else setTip(null);
  };
  const onWheel = (ev: React.WheelEvent) => { const f = ev.deltaY < 0 ? 1.15 : 1 / 1.15; setVp(v => ({ ...v, k: Math.max(0.2, Math.min(60, v.k * f)) })); };

  // symbols
  const ownerOf = (n1: number, n2: number) => findEdge(m.elements, n1, n2)[0];
  const centroid = (e: number) => { const q = m.elements[e - 1].nodes.map(n => sc(n)); return { x: (q[0].x + q[1].x + q[2].x) / 3, y: (q[0].y + q[1].y + q[2].y) / 3 }; };
  const outward = (n1: number, n2: number) => {
    const o = ownerOf(n1, n2); const A = sc(n1), B = sc(n2); const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1;
    let nx = dy / L, ny = -dx / L;
    if (o) { const c = centroid(o.e); const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2; if ((c.x - mx) * nx + (c.y - my) * ny > 0) { nx = -nx; ny = -ny; } }
    return { nx, ny, A, B };
  };
  const labelsOn = opts.labels;
  const elLabels = labelsOn && m.elements.length <= 150, nodeLabels = labelsOn && (m.nodes.length <= 200 || vp.k > 3);
  const meanSize = Math.sqrt(m.elements.reduce((s, e) => s + (valid(e) ? Math.abs((m.nodes[e.nodes[1] - 1].x - m.nodes[e.nodes[0] - 1].x) * (m.nodes[e.nodes[2] - 1].y - m.nodes[e.nodes[0] - 1].y) - (m.nodes[e.nodes[2] - 1].x - m.nodes[e.nodes[0] - 1].x) * (m.nodes[e.nodes[1] - 1].y - m.nodes[e.nodes[0] - 1].y)) / 2 : 0), 0) / Math.max(1, m.elements.length)) * tf.s;
  const qmax = solved ? Math.max(...a.results.map(r => r.mag), 1e-300) : 1;
  const showEdges = m.elements.length <= 2500;

  return (
    <div className="meshwrap">
      <div className="meshbar">
        <label><input type="checkbox" checked={opts.labels} onChange={e => setOpts({ ...opts, labels: e.target.checked })} /> labels</label>
        <label><input type="checkbox" checked={opts.loads} onChange={e => setOpts({ ...opts, loads: e.target.checked })} /> loads and BCs</label>
        <label title={solved ? '' : 'solve first'}><input type="checkbox" disabled={!solved} checked={opts.contour && solved} onChange={e => setOpts({ ...opts, contour: e.target.checked })} /> temperature</label>
        <label><input type="checkbox" disabled={!solved} checked={opts.isotherms && solved} onChange={e => setOpts({ ...opts, isotherms: e.target.checked })} /> isotherms</label>
        <label><input type="checkbox" disabled={!solved} checked={opts.arrows && solved} onChange={e => setOpts({ ...opts, arrows: e.target.checked })} /> flux arrows</label>
        <button onClick={() => setVp({ k: 1, dx: 0, dy: 0 })}>fit</button>
        <span className="muted">wheel = zoom, drag = pan</span>
      </div>
      <div className="meshsvg" ref={box} style={{ cursor: mode === 'select' ? 'default' : 'crosshair' }}
        onMouseDown={ev => { const q = pos(ev); drag.current = { x: q.x, y: q.y, dx: vp.dx, dy: vp.dy, moved: false }; }}
        onMouseUp={() => setTimeout(() => { drag.current = null; }, 0)} onMouseMove={onMove} onMouseLeave={() => { setTip(null); drag.current = null; }} onClick={onClick} onWheel={onWheel}>
        <canvas ref={cv} style={{ position: 'absolute', inset: 0 }} />
        <svg width={size.w} height={size.h} role="img" aria-label="2D thermal mesh">
          <defs><marker id="arr2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="var(--load)" /></marker>
            <marker id="arrq" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#111" /></marker></defs>
          {m.elements.map((el, i) => {
            if (!valid(el)) return null;
            const q = el.nodes.map(n => sc(n));
            const gen = (el.Q ?? m.Q) !== 0;
            const tint = m.materials.length > 1 ? MAT_TINTS[el.mat % MAT_TINTS.length] : 'var(--mesh-fill)';
            return <polygon key={i} points={q.map(r => `${r.x.toFixed(1)},${r.y.toFixed(1)}`).join(' ')}
              fill={opts.contour && solved ? 'none' : gen && opts.loads ? '#fed7aa88' : tint} stroke={selE === i + 1 ? 'var(--accent)' : 'var(--line)'} strokeWidth={selE === i + 1 ? 2.5 : showEdges ? 0.8 : 0.3} strokeOpacity={showEdges || selE === i + 1 ? 1 : 0.5} />;
          })}
          {isoPaths.map((s, i) => <path key={i} d={s.d} fill="none" stroke="#111" strokeOpacity={0.75} strokeWidth={1.2}><title>{`${fmtNum(s.T, { mode: 'sig', digits: 5 })} ${U.temp}`}</title></path>)}
          {solved && opts.arrows && a.results.map((r, i) => {
            const el = m.elements[i]; if (!el || !valid(el) || r.mag === 0) return null;
            const c = centroid(i + 1), len = Math.max(6, meanSize * 0.9) * (r.mag / qmax), ux = r.flux[0] / r.mag, uy = -r.flux[1] / r.mag;
            return <line key={i} x1={c.x - (ux * len) / 2} y1={c.y - (uy * len) / 2} x2={c.x + (ux * len) / 2} y2={c.y + (uy * len) / 2} stroke="#111" strokeWidth={1.2} markerEnd="url(#arrq)" pointerEvents="none" />;
          })}
          {elLabels && m.elements.map((el, i) => { if (!valid(el)) return null; const c = centroid(i + 1); return <text key={i} x={c.x} y={c.y + 4} textAnchor="middle" fontSize="11" fill="var(--muted)" pointerEvents="none">{i + 1}</text>; })}
          {opts.loads && m.edgeFlux.map((f, i) => { if (!m.nodes[f.n1 - 1] || !m.nodes[f.n2 - 1]) return null; const { nx, ny, A, B } = outward(f.n1, f.n2); const into = f.q >= 0;
            return <g key={'f' + i} pointerEvents="none" stroke="var(--load)" strokeWidth={1.6}>{[0.2, 0.5, 0.8].map(t => { const px = A.x + (B.x - A.x) * t, py = A.y + (B.y - A.y) * t; const s0 = into ? 26 : 4, s1 = into ? 4 : 26;
              return <line key={t} x1={px + nx * s0} y1={py + ny * s0} x2={px + nx * s1} y2={py + ny * s1} markerEnd="url(#arr2)" />; })}
              <text x={(A.x + B.x) / 2 + nx * 36} y={(A.y + B.y) / 2 + ny * 36 + 4} textAnchor="middle" fontSize="10" fill="var(--load)" stroke="none">q*={f.q}</text></g>; })}
          {opts.loads && m.edgeConv.map((c, i) => { if (!m.nodes[c.n1 - 1] || !m.nodes[c.n2 - 1]) return null; const { nx, ny, A, B } = outward(c.n1, c.n2);
            return <g key={'c' + i} pointerEvents="none"><line x1={A.x + nx * 7} y1={A.y + ny * 7} x2={B.x + nx * 7} y2={B.y + ny * 7} stroke="var(--load)" strokeWidth={2} strokeDasharray="5 3" />
              {(() => { const label = `h=${c.h}, T∞=${c.Tinf}`, half = label.length * 3.2 + 4; const tx = Math.min(Math.max((A.x + B.x) / 2 + nx * 20, half), size.w - half);
                return <text x={tx} y={(A.y + B.y) / 2 + ny * 20 + 4} textAnchor="middle" fontSize="10" fill="var(--load)">{label}</text>; })()}</g>; })}
          {opts.loads && m.prescribed.map((q, i) => { if (!m.nodes[q.node - 1]) return null; const s = sc(q.node);
            return <g key={'p' + i} pointerEvents="none"><rect x={s.x - 5} y={s.y - 5} width={10} height={10} fill="var(--support-fill)" stroke="var(--support)" strokeWidth={1.5} /></g>; })}
          {opts.loads && m.pointHeat.map((q, i) => { if (!m.nodes[q.node - 1]) return null; const s = sc(q.node);
            return <g key={'q' + i} pointerEvents="none"><line x1={s.x - 22} y1={s.y - 22} x2={s.x - 5} y2={s.y - 5} stroke="var(--load)" strokeWidth={2.5} markerEnd="url(#arr2)" /><text x={s.x - 24} y={s.y - 26} fontSize="10" fill="var(--load)">{q.q}</text></g>; })}
          {selEdge && m.nodes[selEdge[0] - 1] && m.nodes[selEdge[1] - 1] && <line x1={sc(selEdge[0]).x} y1={sc(selEdge[0]).y} x2={sc(selEdge[1]).x} y2={sc(selEdge[1]).y} stroke="var(--accent)" strokeWidth={4} opacity={0.8} />}
          {mode === 'pickEdge' && bEdges.slice(0, 4000).map(([n1, n2], i) => <line key={i} x1={sc(n1).x} y1={sc(n1).y} x2={sc(n2).x} y2={sc(n2).y} stroke="var(--accent)" strokeWidth={2} strokeDasharray="2 3" opacity={0.6} pointerEvents="none" />)}
          {m.nodes.map((n, i) => { if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) return null; const x = tf.X(n.x), y = tf.Y(n.y); const isSel = selNode === i + 1, isPend = pending.includes(i + 1);
            return <g key={i}><circle cx={x} cy={y} r={isSel || isPend ? 6 : m.nodes.length > 600 ? 1.2 : 3} fill={isPend ? 'var(--warn)' : isSel ? 'var(--accent)' : 'var(--fg)'} />
              {nodeLabels && <text x={x + 5} y={y - 5} fontSize="10" fill="var(--fg)" pointerEvents="none">{i + 1}</text>}</g>; })}
        </svg>
        {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
        {m.nodes.length === 0 && <div className="empty">Empty model. Use the mesh generator or click “add nodes” in the editor, then click on this canvas; or pick an example from the Examples menu.</div>}
      </div>
      <div className="meshfoot">
        {opts.contour && solved ? <span className="legend"><span>{fmtNum(Tlo, { mode: 'sig', digits: 4 })}</span><span className="bar" style={{ background: GRADIENT_CSS }} /><span>{fmtNum(Thi, { mode: 'sig', digits: 4 })} {U.temp}</span></span> : <span className="muted">green square = prescribed T · dashed = convection · arrows = flux (toward the body = positive) · shaded = generation</span>}
        {mode === 'addTri' && <span><b>Triangle:</b> click three existing nodes ({pending.length}/3 chosen)</span>}
        {mode === 'addNode' && <span><b>Add node:</b> click anywhere{snap > 0 ? ` (snaps to ${snap})` : ''}</span>}
        {mode === 'pickEdge' && <span><b>Edge:</b> click a boundary edge (dotted), then set its condition in the editor</span>}
        {colorCss(0) && null}
      </div>
    </div>
  );
}
