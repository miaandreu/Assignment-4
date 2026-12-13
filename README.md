# Thermal FEM Learning Tool (1D + 2D heat conduction)

An interactive, static web app that teaches the **manual finite element procedure for steady-state heat conduction** (Logan, *A First Course in the Finite Element Method*, Chapter 13): 2-node 1D elements with lateral and end convection, and 3-node triangles (CST) in 2D. Every number on screen is traceable back through the element matrices, assembly, boundary-condition reduction, solution and post-processing.

- Built for Bonus Assignment #4 (FEM course). Runs entirely in the browser: **no backend and no AI/LLM calls at runtime**. Identical input gives identical output.
- Stack: Vite + React + TypeScript (strict), KaTeX, SVG/canvas, Vitest. Own linear-algebra module (Gaussian elimination with recorded row operations, banded Cholesky).

## Commands

```bash
npm install
npm run dev      # development server
npm test         # all unit tests (Vitest)
npm run build    # typecheck + production build into dist/
npm run preview  # serve dist/ locally
```

Node 20 or newer.

## Layout of the source

| Path | What |
|---|---|
| `src/model/` | data model (1D and 2D), JSON/URL/CSV I/O, validation, normalisation, mesh and rod generators |
| `src/fem/` | element formulas (`elements.ts`), element builders, `analyze.ts` (assembly, BCs, solve, reactions, energy balance, fluxes) |
| `src/linalg/` | dense matrix, recorded Gaussian elimination, inverse, banded Cholesky |
| `src/ui/` | editors, 1D/2D views, 10 solution stages, element inspector, plots, KaTeX matrix views |
| `src/examples/` | built-in examples 1A–1D, 2A–2C |
| `schema/model.schema.json` | JSON schema of the model file |

## Documents

`USER_GUIDE.md` (also in-app under Help) · `TESTING.md` · `DECISIONS.md` · `RUBRIC_MAP.md` · `AI_DISCLOSURE.md` · `BONUS4_SPEC.md` (the build spec).

## Deploying to GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds and deploys on every push to `main`. One-time setup: in the GitHub repository go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. The Vite `base` is `./` (relative asset paths), so the site works at `https://<user>.github.io/<repo>/` without further configuration.
