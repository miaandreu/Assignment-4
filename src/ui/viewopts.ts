/** Display options shared by the model view (center) and the results stage. */
export interface ViewOpts {
  labels: boolean;
  loads: boolean;
  /** colour the model by temperature */
  contour: boolean;
  isotherms: boolean;
  arrows: boolean;
  nIso: number;
}
export const DEFAULT_VIEW: ViewOpts = { labels: true, loads: true, contour: false, isotherms: true, arrows: true, nIso: 8 };
