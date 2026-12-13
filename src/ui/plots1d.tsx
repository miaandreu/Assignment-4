import { useMemo } from 'react';
import type { Analysis, Element1DData } from '../fem/types';
import type { Model1D } from '../model/types';
import { UNIT_INFO } from '../model/units';
import { fmtNum } from './format';
import { niceTicks } from './colormap';

/** Closed-form comparison curves (only where a closed form exists): the uniform fin, and the plane wall with generation. */
export function analyticCurve(a: Analysis): { fn: (x: number) => number; label: string } | { reason: string } | null {
  const m = a.model as Model1D;
  if (m.dim !== '1D' || !m.analytic || m.analytic === 'none') return null;
  const els = a.elements as Element1DData[];
  const x0 = m.nodes[0], L = Math.max(...m.nodes) - x0;
  const uniform = (key: keyof Element1DData) => els.every(e => e[key] === els[0][key]);
  const nn = m.nodes.length;
  const left = m.prescribed.find(p => p.node === 1), right = m.prescribed.find(p => p.node === nn);
  if (m.analytic === 'wallGen') {
    if (!left || !right || !uniform('k_xx') || !uniform('Q') || els.some(e => e.P > 0)) return { reason: 'The wall-with-generation formula needs a uniform wall (same k, Q, insulated sides) with both end temperatures prescribed.' };
    const k = els[0].k_xx, Q = els[0].Q;
    return { label: 'T(x) = T₀ + (T_L − T₀)x/L + Q x (L − x)/(2k)', fn: x => left.T + ((right.T - left.T) * (x - x0)) / L + (Q * (x - x0) * (L - (x - x0))) / (2 * k) };
  }
  if (!left || !uniform('k_xx') || !uniform('A') || !uniform('P') || !uniform('h') || els[0].P <= 0 || els[0].h <= 0 || els.some(e => e.Q !== 0 || e.qLat !== 0) || m.prescribed.length !== 1 || m.endFlux.length > 0 || m.endConv.length > 1 || (m.endConv[0] && m.endConv[0].node !== nn))
    return { reason: 'The fin formula needs a uniform fin with lateral convection, T prescribed at the left end only, and at most convection at the right end.' };
  const { k_xx: k, A, P, h, Tinf } = els[0];
  const mm = Math.sqrt((h * P) / (k * A)), hk = m.endConv[0] ? m.endConv[0].h / (mm * k) : 0;
  const th0 = left.T - Tinf;
  return { label: 'fin: θ(x)/θ₀ = [cosh m(L−x) + (h/mk) sinh m(L−x)] / [cosh mL + (h/mk) sinh mL]', fn: x => Tinf + (th0 * (Math.cosh(mm * (L - (x - x0))) + hk * Math.sinh(mm * (L - (x - x0))))) / (Math.cosh(mm * L) + hk * Math.sinh(mm * L)) };
}

const W = 560, H = 290, ML = 56, MR = 14, MT = 14, MB = 40;

export function Profile1D({ a }: { a: Analysis }) {
  const m = a.model as Model1D;
  const U = UNIT_INFO[m.units];
  const an = analyticCurve(a);
  const { path, ana, xs, ys, xt, yt, X, Y } = useMemo(() => {
    const order = m.nodes.map((x, i) => ({ x, T: a.T[i] })).sort((p, q) => p.x - q.x);
    const xlo = order[0].x, xhi = order[order.length - 1].x;
    const curve = an && 'fn' in an ? Array.from({ length: 161 }, (_, i) => { const x = xlo + ((xhi - xlo) * i) / 160; return { x, T: an.fn(x) }; }) : [];
    const all = [...order.map(o => o.T), ...curve.map(c => c.T)];
    let lo = Math.min(...all), hi = Math.max(...all);
    if (hi - lo < 1e-12) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const X = (x: number) => ML + ((x - xlo) / (xhi - xlo || 1)) * (W - ML - MR), Y = (T: number) => H - MB - ((T - lo) / (hi - lo)) * (H - MT - MB);
    return {
      path: order.map((o, i) => `${i ? 'L' : 'M'}${X(o.x).toFixed(1)},${Y(o.T).toFixed(1)}`).join(' '),
      ana: curve.map((c, i) => `${i ? 'L' : 'M'}${X(c.x).toFixed(1)},${Y(c.T).toFixed(1)}`).join(' '),
      xs: order, ys: [lo, hi], xt: niceTicks(xlo, xhi, 6), yt: niceTicks(lo, hi, 5), X, Y,
    };
  }, [a, m, an]);
  void ys;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Temperature profile along the rod" style={{ width: '100%', maxWidth: 640, background: 'var(--bg)' }}>
        {yt.map(v => <g key={'y' + v}><line x1={ML} x2={W - MR} y1={Y(v)} y2={Y(v)} stroke="var(--border)" /><text x={ML - 6} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{fmtNum(v, { mode: 'sig', digits: 4 })}</text></g>)}
        {xt.map(v => <g key={'x' + v}><line x1={X(v)} x2={X(v)} y1={MT} y2={H - MB} stroke="var(--border)" /><text x={X(v)} y={H - MB + 15} textAnchor="middle" fontSize="11" fill="var(--muted)">{fmtNum(v, { mode: 'sig', digits: 4 })}</text></g>)}
        <rect x={ML} y={MT} width={W - ML - MR} height={H - MT - MB} fill="none" stroke="var(--line)" />
        {ana && <path d={ana} fill="none" stroke="#c2410c" strokeWidth={2} strokeDasharray="6 4" />}
        <path d={path} fill="none" stroke="#2563eb" strokeWidth={2.2} />
        {xs.map((o, i) => <circle key={i} cx={X(o.x)} cy={Y(o.T)} r={3.5} fill="#2563eb"><title>{`x = ${o.x} ${U.length}, T = ${fmtNum(o.T, { mode: 'sig', digits: 6 })} ${U.temp}`}</title></circle>)}
        <text x={(ML + W - MR) / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--fg)">x ({U.length})</text>
        <text transform={`translate(14 ${(MT + H - MB) / 2}) rotate(-90)`} textAnchor="middle" fontSize="12" fill="var(--fg)">temperature ({U.temp})</text>
      </svg>
      <figcaption className="muted">
        <span style={{ color: '#2563eb' }}>━ finite element (piecewise linear)</span>
        {ana && <> &nbsp; <span style={{ color: '#c2410c' }}>┅ exact: {an && 'label' in an ? an.label : ''}</span></>}
        {an && 'reason' in an && <> &nbsp; (analytical overlay unavailable: {an.reason})</>}
      </figcaption>
    </figure>
  );
}

/** Per-element heat flux q (bars up = heat flows from node i toward node j). */
export function FluxBars({ a }: { a: Analysis }) {
  const U = UNIT_INFO[a.model.units];
  const n = a.results.length, q = a.results.map(r => r.flux[0]);
  const hi = Math.max(...q.map(Math.abs), 1e-300);
  const bw = Math.min(40, (W - ML - MR) / n - 3);
  const mid = (H - MT - MB) / 2 + MT - 10;
  const Hh = H - 30;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${Hh}`} role="img" aria-label="Heat flux per element" style={{ width: '100%', maxWidth: 640 }}>
        <line x1={ML} x2={W - MR} y1={mid} y2={mid} stroke="var(--line)" />
        {q.map((v, i) => {
          const h = (Math.abs(v) / hi) * (mid - MT - 6), x = ML + ((i + 0.5) * (W - ML - MR)) / n - bw / 2;
          return <g key={i}><rect x={x} y={v >= 0 ? mid - h : mid} width={Math.max(2, bw)} height={Math.max(1, h)} fill={v >= 0 ? '#2563eb' : '#c2410c'}><title>{`element ${i + 1}: q = ${fmtNum(v, { mode: 'sig', digits: 5 })} ${U.flux}`}</title></rect>
            {n <= 24 && <text x={x + bw / 2} y={mid + (v >= 0 ? 14 : -6) + (v >= 0 ? 0 : 0)} fontSize="10" textAnchor="middle" fill="var(--muted)">{i + 1}</text>}</g>;
        })}
        <text x={ML - 6} y={mid - 4} textAnchor="end" fontSize="11" fill="var(--muted)">+{fmtNum(hi, { mode: 'sig', digits: 3 })}</text>
        <text x={ML - 6} y={mid + 12} textAnchor="end" fontSize="11" fill="var(--muted)">−{fmtNum(hi, { mode: 'sig', digits: 3 })}</text>
      </svg>
      <figcaption className="muted">Heat flux q per element ({U.flux}). Blue (up) = heat flows toward +x, from node i to node j; orange (down) = toward −x. A linear element has one constant value.</figcaption>
    </figure>
  );
}
