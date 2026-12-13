# DECISIONS

Choices made while building (spec: `BONUS4_SPEC.md`). Newest sections at the bottom.

## Phase 1: setup and data model

- **Locations.** The spec says the Bonus 3 project is `~/Desktop/fem-cst-tool` and the PDFs are in `docs/`. Neither existed there.
  Bonus 3 was found at `~/Desktop/Assignment 3` (package name `fem-cst-tool`); it was only read and copied from, never modified.
  The three Bonus 4 PDFs were in `~/Downloads/` and are now copied to `docs/`. This project lives in `~/Desktop/fem-thermal-tool`.
- **Reused from Bonus 3 (copied):** `src/linalg/*` (dense Matrix, recorded Gaussian elimination, Gauss-Jordan inverse, banded Cholesky),
  `Tex.tsx` (KaTeX bmatrix with DOF labels, factor-out), `format.ts`, `markdown.tsx`, `styles.css`, Vite/TS config, CST geometry formulas.
- **Two model types, one tagged union** (`dim: '1D' | '2D'`) rather than one generic model; each has its own editor and BC lists.
- **1D end conditions are node-level** (`endConv`, `endFlux`): the node must belong to exactly one element (a free end); the area
  A comes from that element. Interior nodes use a point heat rate instead (validator explains this).
- **2D edge conditions are given by the node pair (n1, n2)** and must be a *boundary* edge of exactly one element
  (interior edges are rejected: a flux on an interior edge would be ambiguous). Several loads on one edge simply add.
- **Per-element generation** `Q` (2D optional, falls back to the model default); 1D has Q on every element.
- **Materials (2D):** list of `{name, kxx, kyy}`; elements point to one by index. 1D has k per element (no material table).
- **Sign convention:** q* and point heat rates are positive INTO the body (see Conventions panel).
- **Units** are labels only (SI, Btu-h-in-F, Btu-h-ft-F, Btu-s-ft-F). Plausibility warnings use ranges converted from SI,
  deliberately wide (k: 0.01-500 W/m.K widened x100 either side) so legitimate examples never warn.
- **Orientation fixes** (1D: x_i < x_j; 2D: CCW) are applied by `normalize()` with a visible notice; the user's input is not mutated.
- **Validation severities:** error blocks the analysis; warning and info do not. "Prescribed + convection on a node" is info
  ("prescribed wins"); two different prescribed T on one node is an error.
- **Solvability** is checked per connected piece of the mesh: a piece is anchored if it has a prescribed T or a convection path with
  h > 0 (1D: lateral with P > 0, or end; 2D: edge). Unanchored -> error with the "undetermined up to a constant / one zero-energy mode"
  explanation, plus the "no steady state" remark when net heat input is nonzero. Disconnected pieces are reported with their node list.
- **Unattached nodes are errors** (their DOF row would be empty), not silently dropped.
- **Degenerate / sliver thresholds** (same as Bonus 3): quality q = 2|A|/L_max^2 < 1e-6 error, < 0.1 warning.

## Phase 2: 1D engine

- **Pipeline** (`src/fem/analyze.ts`): validate -> normalize -> build elements -> assemble (banded symmetric K) -> BCs -> solve -> reactions -> gradients/fluxes -> energy balance. Pure function; everything the UI shows is stored in the result.
- **Equations used** (Logan §13.4): `[k_c] = (A k/L)[[1,-1],[-1,1]]`, `[k_h] = (h P L/6)[[2,1],[1,2]]`, free-end convection `+hA` on the exposed diagonal and `hA T∞` in the load,
  loads `Q A L/2`, `h P T∞ L/2`, `q* P L/2`, `q* A` (end). Flux `q = -k [B]{t}`, heat rate `q·A`, positive = node i to node j.
- **Lateral convection is active only when h > 0 and P > 0**; with P = 0 the inputs are ignored and an info message says so.
- **Logan's BC method keeps the unscaled row**: fixed rows get diagonal 1 and right-hand side T_c, exactly like Eq. 13.4.41 (1A). For 1B the textbook scales that row by 4π
  (Eq. 13.4.48: 800π = 200·4π) only so the common factor stays outside the matrix. The two systems are equivalent; the factor-out *display* will apply the same row scaling.
  Free rows get `F_i - sum_c K_ic T_c` (the "move to the right-hand side" step). The partition method solves `K_ff T_f = F_f - K_fc T_c`; the tests assert the two agree.
- **Solver:** up to 400 DOFs the dense system is built and Gaussian elimination with partial pivoting is recorded for both methods (the UI summarises long traces). Above that the Logan-modified
  matrix (still symmetric positive definite once anchored) is solved with banded Cholesky. Both reach 1e-9 relative agreement in tests. `K^-1` is shown only for ≤ 12 free DOFs.
- **Singular detection** happens twice: the validator explains it in words before solving, and the solver reports a zero pivot / non-positive Cholesky diagonal as a backstop.
- **Reactions** are `R = (K T - F)` at prescribed DOFs from the ORIGINAL equations (the first row of Eq. 13.4.40), with the row-product terms kept for display.
- **Energy balance** is two-sided: in = generation + specified flux + point sources + heat supplied at prescribed nodes (R > 0); out = net convection + heat leaving at prescribed nodes (R < 0).
  Generation/flux/point totals come from the load terms and convection from `h·L·(T_avg - T∞)` (exact for linear T), so the residual is a genuine check, not a tautology.
  The relative residual divides by the largest single term (dividing by the totals fails when heat only flows from a prescribed node to a convective boundary, as in 1A).
- **Tolerances:** checkpoints are compared to textbook rounding (relative 1e-3 or the printed precision; 2e-5 for the 4-digit furnace values). Exact analytic comparisons (1D, wall with generation) use 1e-12.
- **Example 1D end-flux variant:** left end T = 50 °C, right end q* = −2×10⁴ W/m² into the body. Closed form T(L) = 200 °C and 80 000 W leaving at the left end; both are tested.
- **Rod generator** (`generateRod`): uniform length/number of elements with shared element properties; the result is an ordinary editable model.

## Phase 3: 2D engine

- **Element:** CST thermal element, 1 DOF per node, same α/β/γ and area formulas as the Bonus 3 CST. `[B]` is 2×3 (rows β, γ over 2A), `[D] = diag(k_xx, k_yy)`, `[k_c] = t A [B]ᵀ[D][B]` (with `[B]ᵀ[D]` kept for display).
- **Edges:** an edge condition is attached to the single element that owns the boundary edge; the local edge is 0 = i–j, 1 = j–m, 2 = m–i. Edge convection `(h t L_s/6)[[2,1],[1,2]]` is embedded into the 3×3 on the two edge nodes (zero row/column for the third node);
  loads `q* t L_s/2` and `h T∞ t L_s/2` per edge node; generation `Q t A/3` per node; point heat added directly. Edges with h = 0 are dropped (no effect).
- **"Alternating diagonal" in the spec's refined 2B.** The spec calls the refined 4×2 mesh "the same alternating diagonal pattern" as 2B. 2B itself uses the same diagonal direction (`/`, nodes 1→5 and 2→6) in both cells, and *that* pattern reproduces the spec's
  right-edge values (116.516 / 114.331 / 114.133 vs. 116.5 / 114.3 / 114.1). The generator's true `alternating` option gives 117.6 / 114.0 / 113.7: also a valid mesh, but not the spec's numbers. The refined example therefore uses `/`.
- **Mesh generator** (`generate2d.ts`) supports explicit grid lines (`xs`, `ys`), so a mesh line can sit exactly on a material interface (x = 0.75 ft in 2A), and a `materialOf(xc, yc)` callback assigns materials per cell centre.
- **Large meshes:** above 400 DOFs no dense K is built; the Logan-modified matrix is solved with banded Cholesky (half-band 32 for 60×30 cells, ~0.2–0.4 s). The Kdense = null case is what the UI must handle with lazy/sparse views.
- **Patch test** uses a linear field on the boundary of a randomly perturbed (irregular) 4×3 mesh; interior temperatures and the constant gradient are reproduced to 1e-10.

## Phase 4: UI

- **Layout** as in Bonus 3: editor (left), model view (center), 10-stage stepper + element inspector (right); 1D/2D toggle in the header keeps one model per dimension.
- **Analysis runs on a deferred copy of the model** (`useDeferredValue`) so typing stays responsive on big models. The UI never recomputes physics: it only formats the `Analysis` object.
- **Factor-out** shows `scalar × fractions` using a per-model "natural unit" (A k / L, recognising multiples of π) so 1B prints `4π [[2, −½], [−½, 2]]`, and for Logan's method the known rows are scaled by the same factor (diagonal = factor, RHS = factor × T) to match Eq. 13.4.48.
- **Long Gaussian traces** show the first 6 columns / back-substitution rows with an "expand all" button; augmented-matrix snapshots exist for ≤ 12 equations. Above 400 DOFs a banded solve is used and the step text says so.
- **2D picture:** temperature contour is a canvas with per-pixel barycentric interpolation (exact for the linear field); isotherms are exact segments from the linear field in each triangle; arrows are scaled by |q|.
- **Not verified visually:** the Chrome extension was not connected in this session, so the UI was checked only by the render tests (every stage × every example × both BC methods, plus invalid models), the typecheck and a successful production build. Please open it once and look.

## Phase 5: generators, 2C, large models

- **Example 2C** (L-shaped chimney section): 6×6-cell square with the upper-right 3×3 block removed (re-entrant corner), 54 triangles, 40 nodes, two materials (brick liner k = 1, outer insulation layer k = 0.15 W/m·K on the outer 0.1 m), convection to hot gas (h = 25, 600 °C) on the inner faces and to ambient (h = 8, 20 °C) on the outer left and bottom faces; the other outer edges are insulated.
  Tests: energy balance 4e-15 (< 1e-8 required) and the temperature field is mirror-symmetric about y = x to 4.5e-13 (the alternating-diagonal mesh, materials and BCs are all symmetric).
- **Finding, not a bug:** in 2C the coolest nodes (12.0 °C) lie a little *below* the 20 °C ambient. With the consistent edge-convection matrix (h t L/6)[[2,1],[1,2]] (positive off-diagonals) and a large Biot number the discrete maximum principle is not guaranteed. The energy balance still closes. The test therefore allows a 3 % undershoot of the fluid-temperature range instead of asserting a strict bound.
- **Unsolvable-model messages, Help, dark mode, keyboard navigation, large-model views** were built with the UI in Phase 4 (sparse pattern canvas, node filter, banded solver notice, paged tables); Phase 5 adds the example and its tests.

## Phase 6: docs and deployment

- Added README, USER_GUIDE (also the in-app Help), TESTING, RUBRIC_MAP, AI_DISCLOSURE (with a marked spot for the student's own words) and `.github/workflows/deploy.yml` (runs `npm test` then `npm run build`, deploys `dist/` to GitHub Pages on push to `main`). Vite `base` is `./`.
- **Final verification status:** 119/119 tests pass. An earlier production build (before the docs and Example 2C were added) succeeded; three attempts at a final rebuild stalled in this session with 0 % CPU inside `tsc`/`vite` (the machine was under load, load average ≈ 4.5), while `tsc --noEmit` alone had finished in 20 s earlier. Run `npm run build` once locally to confirm.
