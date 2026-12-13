/** Blue (cold) to red (hot) colour map, piecewise linear through five stops (colour-blind friendly enough: also differs in lightness). */
const STOPS: [number, number, number][] = [[44, 123, 182], [171, 217, 233], [255, 255, 191], [253, 174, 97], [215, 25, 28]];
export function colorRGB(u: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, Number.isFinite(u) ? u : 0)) * (STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(x)), f = x - i;
  return [0, 1, 2].map(k => STOPS[i][k] + f * (STOPS[i + 1][k] - STOPS[i][k])) as [number, number, number];
}
export const colorCss = (u: number) => { const [r, g, b] = colorRGB(u); return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`; };
export const GRADIENT_CSS = `linear-gradient(to right, ${[0, 0.25, 0.5, 0.75, 1].map(colorCss).join(', ')})`;

/** "Nice" tick values covering [lo, hi]. */
export function niceTicks(lo: number, hi: number, target = 6): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / target, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}
