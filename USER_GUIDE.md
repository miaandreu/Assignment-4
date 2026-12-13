# User guide

This tool teaches the manual finite element solution of steady-state heat conduction, step by step, for **1D rods/walls** (2-node elements) and **2D plates** (3-node triangles). It is a worked Logan Chapter 13 solution that updates to whatever model you build. Everything is computed in your browser; nothing is sent anywhere and no AI is used.

## 1. Quick start

1. Pick an example from **Examples…** (top bar). Each one loads and solves with no setup.
2. Use **Next ▶ / Back ◀** (or the ← → keys) to walk through the 10 steps on the right.
3. Click an element in the model view to select it; the step text and the **🔍 Element inspector** follow your selection.
4. Switch between **1D** and **2D** with the toggle in the top bar. Each dimension keeps its own model.

## 2. Building a 1D model

Open the 1D editor (left).

- **Rod generator:** start x, length, number of elements and the element properties → *Generate rod*. The result is an ordinary list you can still edit.
- **Section helper:** enter a diameter (circle) or width × height (rectangle) to get A and P, then *apply to all elements*. *per-unit-area wall* sets A = 1, P = 0 (insulated sides), as for a composite furnace wall.
- **Nodes:** x coordinates (any number of nodes). **Elements:** node numbers i, j and k (conductivity), A (area), P (perimeter exposed to the fluid), h and T∞ (lateral convection), Q (heat generation per volume), q*lat (flux on the side surface, positive into the body). Lateral inputs are ignored when P = 0.
- **Prescribed temperatures:** node and value.
- **Free-end convection / flux:** node must be the free end of exactly one element. Convection adds hA to that node’s diagonal and hAT∞ to its load. End flux q* (positive into the body) adds q*A.
- **Point heat sources:** heat rate added directly at a node (positive into the body).
- **Paste tables:** CSV or Excel text for nodes (one x per line) and elements (i, j, k, A, P, h, T∞, Q, q*lat).
- **Plot overlay:** choose *uniform fin* or *wall with generation* to compare the FE profile with the closed-form curve.

## 3. Building a 2D model

- **Defaults:** thickness t and generation Q (elements can override both).
- **Materials:** name, k_xx, k_yy (different values make the material orthotropic). Each element points to a material number.
- **Rectangle mesh generator:** origin, Lx, Ly, cells in x and y, diagonal pattern, and an optional **material interface at x =**: a mesh line is placed there and elements beyond it get material 2.
- **Boundary conditions by side:** apply prescribed T, flux or convection to a whole side (left/right/bottom/top) in one click. Sides with no condition are insulated.
- **Click-to-edit:** choose *add nodes* (click anywhere; optional snap grid), *add triangle* (click three existing nodes), or *pick boundary edge* (click an edge, then add flux or convection in the card that appears). Click a node to fix its temperature, add a point heat source, or delete it.
- **Tables:** nodes (x, y), elements (i, j, m, material, optional t and Q), edge conditions by node pair. *Assign material by region* sets materials by centroid ranges.
- **CSV paste:** nodes as `x, y`, elements as `i, j, m, material`.

## 4. Loads and boundary conditions

| Condition | Where | Effect |
|---|---|---|
| Prescribed temperature | node | known t; the heat flow R at that node is recovered in step 8 |
| Specified heat flux q* | 1D end, 1D side, 2D edge | load only; **positive = into the body** |
| Point heat rate | node | added directly to {F} |
| Internal generation Q | element | load Q·A·L/2 (1D) or Q·t·A/3 (2D) per node |
| Convection h, T∞ | 1D end, 1D side, 2D edge | adds to **[K]** (h terms) **and** {F} (h·T∞ terms) |
| Nothing | any side/edge | insulated (natural boundary condition) |

If a node is both prescribed and convecting, **the prescribed value wins**; the tool tells you so.

## 5. The 10 steps

1. **Model:** the data, the checks (errors, warnings, notes), the BCs.
2. **Equations:** governing equation, which term of the functional gives which matrix, shape functions, DOF numbering and ID arrays.
3. **Element:** pick an element; every sub-step with numbers substituted (L, [B], [k_c], [k_h], end terms, load vector, [k]). Tick **factor out** in the top bar to see matrices as, for example, 4π × [[2, −½], [−½, 2]].
4. **Assembly:** connectivity table, then add elements one at a time and watch the running [K] (blue = conduction, orange = convection, yellow = cells touched by the current element).
5. **Loads:** the equivalent nodal loads of the selected element, and a table tracing every entry of {F} to its origin.
6. **BCs:** known vs unknown temperatures, then the reduced system by **Logan’s method** or the **partition method** (switch freely; they give identical results).
7. **Solve:** Gaussian elimination row operations and back substitution (first few columns shown, *expand all* for the rest), K⁻¹ for small systems, nodal temperatures.
8. **Heat flow:** R = K·T − F at the prescribed nodes (with the row product shown) and the **energy balance** (all terms and the residual).
9. **Fluxes:** gradients and fluxes per element with the substitution; sign convention.
10. **Plots:** 1D temperature profile (with exact overlay where one exists) and flux bars; 2D contour, isotherms and flux arrows (toggle in the options).

Large models: matrices become scrollable tables with sticky labels and a **“show only node(s)”** filter; above 400 DOFs the dense matrix is not drawn (a sparse pattern is shown) and a banded solver is used, which the step text says.

## 6. Numbers, units, signs

- **Units** are labels (SI, Btu–h–in–°F, Btu–h–ft–°F, Btu–s–ft–°F). Nothing is converted. The *inches → feet* helper is there for problems that mix inch lengths with foot-based k and h.
- **Digits / sci:** the top bar controls how many significant figures are shown.
- **Fourier’s law:** q = −k ∇T. In 1D, q > 0 means heat flows from node i to node j.
- **q\* and point heat:** positive INTO the body.
- **R at a prescribed node:** the heat that must be supplied there; negative = heat leaves the body.

## 7. Save, load, share

- **Export JSON / Import JSON:** the model file is plain JSON.
- **Share link:** puts the (small) model in the URL hash and copies it. Very large models should use JSON.
- The tool also remembers your last models in the browser.

## 8. What the warnings mean

| Message | Meaning / fix |
|---|---|
| k, A or t ≤ 0, h < 0 | physically impossible; correct the value |
| zero-length element / degenerate triangle | two nodes coincide or three nodes are collinear (area 0) |
| thin sliver (warning) | valid but inaccurate; improve the mesh |
| clockwise triangle / reversed 1D element (note) | nodes were reordered automatically; results are unaffected |
| node not attached to any element | its temperature is undefined; connect or delete it |
| edge is not an element edge / is interior | edge conditions need a boundary edge of exactly one triangle |
| end condition needs a free end | the 1D node belongs to more than one element; use a point heat rate |
| two different prescribed temperatures on a node | contradictory; keep one |
| prescribed + convection on a node (note) | allowed; the prescribed value wins |
| “temperature determined only up to a constant” | no prescribed T and no convection: [K] is singular (one zero-energy mode, the uniform temperature). Fix a temperature or add convection. If net heat input is not zero there is no steady state at all. |
| “disconnected piece with no boundary condition” | the listed nodes form a separate mesh island with no BC of its own; connect it or give it a prescribed T or convection |
| k or h looks unusual for the units | probably a unit mix-up (for example per-foot k with inch lengths) |
