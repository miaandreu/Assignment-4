# Bonus Assignment #4 — Interactive Thermal FEM Learning Tool (1D + 2D heat conduction)
## Build specification for Claude Code

Read these files in full before planning anything:
- `docs/Bonus-Assignment-4.pdf`: the assignment (requirements, rubric, submission list).
  (Its page footer says "#3"; that is a typo in the PDF. This is Assignment 4.)
- `docs/Bonus-assignment-4-test-case-1.pdf`: Logan §13.4, the end of Example 13.1 and all of
  Example 13.2 (1D rods with convection).
- `docs/Bonus-assignment-4-test-case-2.pdf`: NYU ME-UY 4214 Lab 4, a two-layer furnace wall
  (firebrick + insulating brick) with convection on both faces.

This is the fourth tool in a series (Bonus 2: beam/frame tool, Bonus 3: CST plane stress/strain tool),
built with the same stack and the same "textbook walkthrough" philosophy. **If the Bonus 3 project is
available, reuse its CST geometry code (area, β, γ, [B]), mesh editor, mesh generator, stepper, matrix
viewer and linear-algebra module.** The thermal CST uses the same β/γ coefficients with 1 DOF per node.

The app **teaches the manual thermal FEM procedure step by step**, like a worked Logan Chapter 13 solution
that updates to whatever model the user builds. It is not a black-box solver. Every number in a final
result must be traceable back through the intermediate steps shown on screen.

Work in phases (see the end of this file). At the end of each phase, run the tests, fix failures, and give
a short summary. Do not stop to ask questions unless something is truly blocking: make a reasonable
choice, record it in `DECISIONS.md`, and keep going.

---

## 1. Hard constraints (from the assignment)

1. **Both 1D and 2D** heat conduction are mandatory, each with its own model, selectable by a toggle.
   - 1D: 2-node linear bar/rod element, 1 temperature DOF per node.
   - 2D: 3-node triangular (CST) thermal element, 1 temperature DOF per node.
     (Optional bonus: 4-node bilinear rectangle, as Logan §13.5 mentions. Triangles are required.)
2. **No hard-coded models and no fixed limit on nodes or elements.** Users define everything in the UI.
3. **Thermal loads and BCs, all with equivalent-nodal calculations shown:**
   prescribed temperature; specified heat flux (1D end, 1D lateral surface, 2D edge); specified point heat
   rate at a node; internal heat generation (1D and 2D); convection (1D end, 1D lateral perimeter,
   2D edge), including convection's contribution to **both [K] and {F}**.
4. **No AI at runtime.** No LLM, chatbot or external AI API calls. All math and all explanation text come
   from deterministic code and templates. Identical input → identical output.
5. **Static website, no backend**, deployable to GitHub Pages so I can submit a link.
6. **Validation:** invalid properties (k ≤ 0, A ≤ 0, t ≤ 0, h < 0), degenerate triangles, inconsistent BCs
   (e.g. prescribed temperature and convection on the same node: allowed, but explain that the prescribed
   value wins; two different prescribed temperatures on one node → error), and **models that cannot be
   solved uniquely**: no prescribed temperature AND no convection anywhere → the temperature is
   determined only up to a constant (singular K, one zero-energy mode); explain this in words.
   Also: a disconnected mesh piece with no BC of its own.

## 2. Tech stack (same as Bonus 2 and 3)

- Vite + React + TypeScript (strict).
- KaTeX for all equations and matrices (real `bmatrix`, with DOF labels t1, t2, … on rows and columns).
- SVG for the 1D and 2D model views and for 2D contours and flux arrows.
  A simple chart (SVG or a small library) for 1D temperature profiles.
- Own linear-algebra module in TypeScript (Float64Array): Gaussian elimination with partial pivoting
  that **records each row operation** for display; for big systems, summarize after the first N steps
  with an "expand" option.
- Vitest for unit tests.
- Model persistence: JSON import/export (primary) + URL-hash sharing. CSV paste for node and element tables.

## 3. FEM specification (implement exactly, and show all of it in the UI)

### 3.1 Conventions panel (in-app)
- Node n owns global DOF n (its temperature t_n). Show the per-element ID array.
- **Sign conventions, stated clearly:**
  - Fourier's law: q = −k ∇T. Positive q_x means heat flows in +x. A 1D element with t2 < t1
    has positive q (heat flows from node 1 to node 2), as in Logan Eq. 13.4.53.
  - Applied boundary heat flux q* is entered as **positive INTO the body**, and the UI says so.
    (Logan writes the surface term with his own sign; explain the mapping once in the Conventions panel.)
  - Reactions at prescribed-temperature nodes: R = K·T − F = heat that must be supplied at that node
    to hold its temperature. Negative R means heat leaves the body there.
- **Units:** the user picks a unit-system label: SI (W, m, °C/K), Btu–h–in–°F, Btu–h–ft–°F, Btu–s–ft–°F.
  No conversion, only labels, BUT provide a small "convert inches to feet" helper on inputs because
  test case 2 mixes inches (lengths) with ft-based k and h. Warn when k or h look inconsistent with
  the chosen units.

### 3.2 Governing equation panel
- 1D: d/dx(k A dT/dx) + Q A − h P (T − T∞) = 0 (rod with lateral convection; Logan Eq. 13.1.x).
- 2D: ∂/∂x(k_xx t ∂T/∂x) + ∂/∂y(k_yy t ∂T/∂y) + Q t = 0, with boundary conditions
  T = T_B, q_n = q*, q_n = h (T − T∞).
- Show the functional / weak form briefly and point out which term gives which matrix.

### 3.3 1D element (Logan §13.4): show every item as a sub-step, numbers substituted
1. L = x_j − x_i, the shape functions N1 = 1 − x/L, N2 = x/L, and [B] = [−1/L  1/L].
2. **Conduction matrix:** [k_c] = (A k_xx / L)·[[1, −1], [−1, 1]]
   (shown as the derivation ∫ [B]ᵀ k_xx [B] A dx → result).
3. **Lateral convection matrix** (perimeter P): [k_h] = (h P L / 6)·[[2, 1], [1, 2]].
4. **End convection** (only on an element end exposed to fluid): adds h·A to the diagonal of that node,
   and h·A·T∞ to its load.
5. Element load vector {f}:
   - generation: Q A L / 2 · {1, 1}
   - lateral convection: h P T∞ L / 2 · {1, 1}
   - lateral surface flux q*: q* P L / 2 · {1, 1}
   - end flux q* on an end: q* A at that node.
6. Show [k] = [k_c] + [k_h] (+ end term), like Logan Eqs. 13.4.43 to 13.4.46, with the
   "factor-out" option (e.g. 4π × [[2, −1/2], [−1/2, 2]]).
7. Per-element inputs: k_xx, A, P (auto-computed from a circular diameter or rectangular w × h helper,
   or entered directly), h, T∞, Q, lateral q*. Show which ones are active for each element.
8. A "composite wall / per unit area" mode: A = 1, P = 0 (insulated sides). This is what test case 2 needs.

### 3.4 2D triangular element (Logan §13.5): show every item as a sub-step, numbers substituted
1. Node coordinates, then 2A = xi(yj − ym) + xj(ym − yi) + xm(yi − yj), substituted.
2. α, β, γ coefficients (the same as the CST in Bonus 3), shape functions N_i = (α_i + β_i x + γ_i y)/2A.
3. [B] (2×3) = (1/2A)·[[βi, βj, βm], [γi, γj, γm]], gradient matrix; explain it is constant, so the
   gradient and flux are constant per element.
4. [D] = [[k_xx, 0], [0, k_yy]] (orthotropic allowed; isotropic is the default).
5. **Conduction matrix** [k_c] = t A [B]ᵀ[D][B]; show [B]ᵀ[D] first, then the product.
6. **Edge convection** on an edge of length L_s: [k_h] = (h t L_s / 6)·[[2, 1], [1, 2]] placed on the two
   edge nodes (show the 3×3 with the zero row and column for the third node, and say which edge).
7. Element load vector:
   - generation: Q t A / 3 · {1, 1, 1}
   - edge flux q*: q* t L_s / 2 on each edge node
   - edge convection: h T∞ t L_s / 2 on each edge node
   - point heat source at a node: added directly.
   Show each as the integral of [N]ᵀ(…) over the area or edge, then its value.
8. Edge selection: pick element + local edge (i–j, j–m, m–i) OR two boundary nodes; reject non-edges.

### 3.5 Assembly
- Connectivity table and ID arrays.
- Each element [k] expanded to global size (zeros faint), then the running sum after element 1, 2, …,
  with the touched cells highlighted. Show conduction and convection contributions in different colors.
- Global {F} with each entry labeled by origin (generation from element e, flux on edge, convection on
  edge or end, point source).
- **Element inspector** (required): click an element → its geometry, [B], [k_c], [k_h], {f}, ID array,
  and its highlighted contribution inside the global [K] and {F}.

### 3.6 Boundary conditions and the reduced system
- List known (prescribed) vs unknown temperatures.
- Show [K]{T} = {F} with the unknown heat flows at prescribed nodes, then BOTH methods:
  (a) **Logan's method** (Eq. 13.4.41 and 13.4.48): zero the row and column, put 1 on the diagonal,
      put the known T in the load, and move −K_ij·T_known to the right-hand side of the other rows;
  (b) the partition method: K_ff T_f = F_f − K_fc T_c, with a strike-through view.
  Let the user switch between them; they must give identical results.

### 3.7 Solve and post-process
- Gaussian elimination row operations, back substitution; a K⁻¹ view for small systems (≤ 12 free DOFs).
- Nodal temperature table with units.
- **Heat flow at prescribed nodes** from the ORIGINAL equations (Logan: "F1 could be determined by the
  first of Eqs. 13.4.40"); show the row product.
- **Energy balance check** (shown to students): heat generated + heat flux in + point sources
  = heat convected out + heat leaving through prescribed-T nodes. Display each term and the residual.
- **Gradients and fluxes:**
  - 1D: dT/dx = [B]{t}, q = −k_xx dT/dx, heat rate q̄ = q·A (Logan Eqs. 13.4.50 to 13.4.53), with the
    sign explained ("positive = flowing from node i to node j").
  - 2D: {g} = [B]{t} = {∂T/∂x, ∂T/∂y}, {q} = −[D]{g}, |q|, and direction angle.
  - Convection heat loss per edge: h t L_s (T_avg − T∞) (exact for linear T along the edge).
- **Visualization:**
  - 1D: temperature profile T(x) plot (FE piecewise-linear), with an optional analytical overlay where
    a closed form exists (the "fin" and "plane wall with generation" cases); the rod drawn color-coded
    by temperature; per-element flux bar chart.
  - 2D: temperature contour (smooth Gouraud-style interpolation over each triangle, which is exact for
    the linear CST field) with a legend and units; isotherm lines; heat-flux arrows per element
    (centroid, scaled, toggle); hover tooltips.

## 4. Solution stepper (each one a navigable stage, per assignment §2.1)
1. Model definition and drawing (node and element labels, BC symbols: prescribed-T, flux arrows,
   convection "h, T∞" markers, generation shading).
2. Governing equation and DOF numbering.
3. Element formulation (per element, element picker).
4. Global conductivity matrix assembly.
5. Thermal loads: generation, flux, convection → element load vectors → global {F}.
6. Boundary conditions → reduced system (both methods).
7. Solve → nodal temperatures.
8. Heat flow at prescribed nodes and the energy balance.
9. Gradients and heat fluxes.
10. Temperature profile or contours, and flux field.

Each step has a short template explanation with the real numbers substituted, e.g.
"Element 3 is exposed to fluid at its right end (node 4), so h·A = 1.0 × 4π = 4π is added to k₂₂."
Plus a "Why this step?" box for every stage.

## 5. Model input (generality is graded)
- 1D: node table (x), element table (i, j, material/section), with per-element k, A, P, h, T∞, Q.
  A "uniform rod generator" helper: length, number of elements, section → nodes and elements.
- 2D: node and element tables, click-to-add nodes, click 3 nodes for a triangle, CSV paste,
  rectangle mesh generator (Lx, Ly, nx, ny, diagonal pattern), multiple materials (assign k per element,
  e.g. by region). Edge BC assignment by clicking boundary edges.
- Large models: scrollable matrices with sticky labels, "rows and columns for node n / element e",
  sparse-pattern view, significant-figure control. Detailed hand-calc text for a chosen element.

## 6. UI / UX
- Same layout as Bonus 3: editor (left), model view (center), stepper (right or bottom), with
  Next / Back / jump. Examples menu, Help, Conventions panel. Light and dark mode, responsive,
  usable by a student with no programming experience.

## 7. Built-in examples and verified checkpoints

All of these must load from the Examples menu and run with no setup. The checkpoints were recomputed
independently and match the textbook where the textbook gives values. Tests must hit them to
textbook rounding or 0.1%.

### Example 1A: Logan Example 13.1 (1D rod, convection at the end). Units Btu, h, in, °F.
The test-case PDF only shows the END of this example. The inputs below were reconstructed and
reproduce the PDF's matrix and answers exactly:
- Rod length 40 in, 4 elements of 10 in, diameter 2 in (A = π in²), k_xx = 20 Btu/(h·ft·°F)
  = 1.6667 Btu/(h·in·°F); perimeter insulated; left end t1 = 100°F; right end convection
  h = 10 Btu/(h·ft²·°F) = 0.069444 Btu/(h·in²·°F), T∞ = 10°F.
- Checkpoints: A k/L = 0.5236; modified system diagonal (1, 1.0472, 1.0472, 1.0472, 0.7418);
  h A = 0.2182, F5 = 2.182; Logan-method RHS (100, 52.36, 0, 0, 2.182)  [Eq. 13.4.41].
- t2 = 85.93, t3 = 71.87, t4 = 57.81, t5 = 43.75 °F  (Eq. 13.4.42).
- Heat flow at node 1: F1 = 7.363 Btu/h (equals h A (t5 − T∞) = energy balance).

### Example 1B: Logan Example 13.2 (1D fin: lateral + end convection). Units Btu, h, in, °F.
- Rod 9 in, 3 elements of 3 in, radius 2 in (A = 4π in², P = 4π in), k_xx = 3 Btu/(h·in·°F),
  h = 1.0 Btu/(h·in²·°F), T∞ = 0°F, t1 = 200°F, convection on the perimeter and on the right end.
- Checkpoints: A k/L = 4π; h P L/6 = 2π; h A = 4π;
  k(1) = k(2) = 4π[[2, −1/2], [−1/2, 2]]; k(3) = 4π[[2, −1/2], [−1/2, 3]];
  global K = 4π[[2, −½, 0, 0], [−½, 4, −½, 0], [0, −½, 4, −½], [0, 0, −½, 3]];
  modified RHS (800π, 400π, 0, 0) with 4π factored out  [Eq. 13.4.48].
- t2 = 25.4, t3 = 3.24, t4 = 0.54 °F (unrounded: 25.405, 3.243, 0.541).
- q(1) = 174.6 Btu/(h·in²), q̄(1) = 2194 Btu/h; also q(2) = 22.16, q(3) = 2.70 Btu/(h·in²).
- Heat flow at node 1: F1 = 4866.9 Btu/h (= total convective loss; show the energy balance).

### Example 1C: Furnace wall, test case 2, as a 1D composite wall (per unit area). Units Btu, s, ft, °F.
- Firebrick L_i = 9 in = 0.75 ft, K_i = 2.222×10⁻⁴ Btu/(s·ft·°F);
  insulating brick L_o = 5 in = 0.41667 ft, K_o = 2.778×10⁻⁵ Btu/(s·ft·°F).
- Inner face convection h_i = 3.333×10⁻³ Btu/(s·ft²·°F), T_f = 3000°F;
  outer face h_o = 5.556×10⁻⁴ Btu/(s·ft²·°F), T_a = 80°F. A = 1 ft², no prescribed temperatures
  (a good demo that **convection alone makes the system solvable**).
- Use at least 2 elements per layer by default (user can change).
- Checkpoints (exact, since T is linear in each layer):
  inner surface T = 2957.21°F, interface T = 2475.82°F, outer surface T = 336.70°F;
  heat flux q = 0.142620 Btu/(s·ft²) in every element; total resistance R = 20,474.0 s·ft²·°F/Btu.
- Also show the thermal-resistance hand check (1/h_i + L_i/K_i + L_o/K_o + 1/h_o) next to the FE result.

### Example 1D: Plane wall with heat generation (1D generation demo + analytical overlay). SI.
- L = 0.1 m, k = 20 W/(m·K), Q = 1×10⁶ W/m³, A = 1, both ends T = 50°C, 4 elements.
- Exact: T(x) = 50 + Q x (L − x)/(2k); max at the center = 112.5°C. Linear elements give exact nodal
  values for this case: nodes (50, 96.875, 112.5, 96.875, 50) °C. Heat leaving each end = 50,000 W.
- Plus a variant with the right end under a specified flux instead (q* = −2×10⁴ W/m² into the body,
  i.e. heat leaving), to demo end flux.

### Example 2A: Furnace wall, test case 2, as a 2D CST model. Units Btu, s, ft, °F.
- Strip 1.16667 ft (x) × 1 ft (y), t = 1 ft; firebrick for x < 0.75, insulating brick for x > 0.75
  (a mesh line MUST lie at x = 0.75; the generator should support a material interface).
- Left edge convection (h_i, 3000°F), right edge convection (h_o, 80°F), top and bottom insulated.
- Reference mesh: x-nodes at 0, 0.25, 0.5, 0.75, 0.95833, 1.16667; y-nodes at 0, 0.5, 1.
- Checkpoints: the same as 1C at every node in each column (2957.21, 2796.75, 2636.28, 2475.82,
  1406.26, 336.70 °F), and the y-variation is ~0 (show that the 2D answer collapses to 1D).
  q_x = 0.142620 Btu/(s·ft²), q_y ≈ 0 in every element.

### Example 2B: 2D plate with generation + edge flux + convection + prescribed T (the main 2D demo). SI.
Small enough to follow by hand.
- Plate 0.04 m × 0.02 m, t = 0.005 m, k = 25 W/(m·K), Q = 2×10⁶ W/m³.
- Nodes: 1 (0, 0), 2 (0.02, 0), 3 (0.04, 0), 4 (0, 0.02), 5 (0.02, 0.02), 6 (0.04, 0.02).
- Elements (CCW): E1 (1, 2, 5), E2 (1, 5, 4), E3 (2, 3, 6), E4 (2, 6, 5).
- BCs: left edge (nodes 1, 4) T = 50°C; bottom edge (1–2, 2–3) heat flux INTO the body
  q* = 10,000 W/m²; right edge (3–6) convection h = 100 W/(m²·K), T∞ = 20°C; top edge insulated.
- Checkpoints:
  - Global K (W/°C), DOF order t1 … t6:
    ```
    [ 0.125   -0.0625   0        -0.0625   0        0      ]
    [-0.0625   0.25    -0.0625    0       -0.125    0      ]
    [ 0       -0.0625   0.128333  0        0       -0.060833]
    [-0.0625   0        0         0.125   -0.0625   0      ]
    [ 0       -0.125    0        -0.0625   0.25    -0.0625 ]
    [ 0        0       -0.060833  0       -0.0625   0.128333]
    ```
    (Convection adds h t L/6·[[2, 1], [1, 2]] = [[0.003333, 0.001667], [0.001667, 0.003333]] to (3, 6).)
  - Global F (W) = (1.8333, 3.0000, 1.2667, 0.6667, 2.0000, 1.4333).
    Each element's generation contributes Q t A/3 = 0.6667 W per node; each bottom edge flux
    contributes 0.5 W per node; convection contributes h T∞ t L/2 = 0.1 W per node at 3 and 6.
  - Temperatures: t2 = 103.747, t3 = 114.828, t5 = 101.080, t6 = 114.828 °C (t1 = t4 = 50).
  - Heat flow at the fixed nodes: R1 = −5.1925 W, R4 = −3.8592 W (sum −9.0517 W leaves the body).
  - Energy balance: generation 8.000 W + flux in 2.000 W = convection out 0.9483 W + 9.0517 W out at the
    left edge.
  - Element fluxes (W/m²): E1 (1, 2, 5): q = (−67,184, 3,333); E2 (1, 5, 4): (−63,851, 0);
    E3 (2, 3, 6): (−13,851, 0); E4 (2, 6, 5): (−17,184, 3,333).
- Refined variant (4×2 cells, same alternating diagonal pattern, 15 nodes): the energy balance still
  closes; nodal T at the right edge ≈ 116.5 / 114.3 / 114.1 °C bottom→top. Use it to show refinement.

### Example 2C: Something non-rectangular
- e.g. an L-shaped chimney section or a fin cross-section with an internal hole, mixed convection edges,
  ≥ 40 elements, 2 materials. Test: energy balance to 1e−8 relative, and symmetry if symmetric.

## 8. Tests (Vitest; all must pass before a phase is called done)
- 1D [k]: symmetric, rows sum to zero for pure conduction (constant T gives zero heat flow).
- 2D [k_c]: symmetric, rank 2, rows sum to zero; ΣN = 1.
- Convection edge matrix and load: Σ entries = h t L, and h T∞ t L.
- Patch test: a linear temperature field imposed on the boundary of an irregular 2D mesh is reproduced
  exactly inside, with a constant flux in every element.
- Node-order invariance (CW input gets fixed to CCW with a notice; same results).
- Examples 1A, 1B, 1C, 1D, 2A, 2B match the checkpoints above.
- 1C ≡ 2A (2D strip collapses to the 1D composite wall).
- Logan BC method ≡ partition method.
- Energy balance closes for every example (relative residual < 1e−10).
- Unsolvable models: pure flux/generation with no prescribed T and no convection → reported as
  "temperature undetermined up to a constant" (also when total heat in ≠ 0, explain there is no steady
  state). A disconnected island with no BC → reported with its node list.
- Determinism: same JSON in → byte-identical results out.
- Scale: a generated 60×30-cell 2D mesh (3,600 elements) solves and the UI stays responsive (banded or
  sparse solve path, lazy-render big matrices, and say so in the step text).

## 9. Deliverables (match the assignment's submission list)
1. The working app with a GitHub Actions workflow that builds and deploys to GitHub Pages on push to main,
   plus the correct Vite `base`. Tell me exactly how to turn on Pages.
2. `USER_GUIDE.md` (also inside the app as Help): how to build or modify 1D and 2D thermal models
   (tables, generators, click-to-add, CSV), assign materials, apply prescribed T, flux, convection,
   generation and point sources, navigate the steps, inspect an element, export/import, units, sign
   conventions, and what each warning means.
3. Built-in demo cases (1A–1D, 2A–2C) with no setup, plus `TESTING.md` comparing them with Logan and
   with the resistance hand calc for the furnace wall.
4. Clean, commented source and a README (`npm install`, `npm run dev`, `npm test`, `npm run build`).
5. `AI_DISCLOSURE.md`: a draft paragraph saying the tool was developed with AI assistance (Claude Code),
   what was AI-assisted, how I verified it (tests plus textbook checkpoints), and stating that the
   running tool makes no AI calls. Leave a clearly marked spot for my own words.
6. `DECISIONS.md`: sign conventions, the flux sign mapping vs Logan, units, BC methods, tolerances, solver.
7. `RUBRIC_MAP.md`: a table mapping each rubric item (2 + 2 + 2 + 1 + 2 + 1 = 10 points) to the
   screens and files that satisfy it.

## 10. Phases
- **Phase 1:** Scaffold (or copy the Bonus 3 project's shell), data model for 1D and 2D thermal models
  with JSON schema and validation, linear-algebra module with step recording, unit tests.
- **Phase 2:** 1D engine (conduction, lateral and end convection, generation, fluxes, both BC methods,
  solve, heat flows, energy balance, fluxes) plus tests for 1A, 1B, 1C, 1D.
- **Phase 3:** 2D engine (CST thermal, edge flux and convection, generation, point sources, multi-material)
  plus tests for 2A and 2B.
- **Phase 4:** UI: editors, model views, stepper with all 10 stages, element inspector, KaTeX matrices with
  factor-out display, 1D profile plot, 2D contours, isotherms and flux arrows.
- **Phase 5:** Mesh and rod generators, click-to-add, CSV paste, Example 2C, large-model views,
  unsolvable-model messages, Help, dark mode, accessibility, performance.
- **Phase 6:** Docs, deployment workflow, final full test run, and a short checklist of what I still
  have to do by hand (enable Pages, record a demo, write my own AI disclosure sentences).

Begin with Phase 1. First, summarize your understanding of the three PDFs (the figures, the data, the
expected results) and confirm the Section 7 checkpoints against them.
