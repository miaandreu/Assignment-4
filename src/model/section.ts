/** Cross-section helpers for 1D elements: A and P from a circular or rectangular section. */
export const circleSection = (d: number) => ({ A: (Math.PI * d * d) / 4, P: Math.PI * d });
export const rectSection = (w: number, h: number) => ({ A: w * h, P: 2 * (w + h) });
/** "Composite wall / per unit area" mode: A = 1, P = 0 (insulated sides). */
export const wallSection = () => ({ A: 1, P: 0 });
