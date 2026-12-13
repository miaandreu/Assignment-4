# Testing and verification

`npm test` runs 119 Vitest tests (linear algebra, model/validation, 1D engine, 2D engine, Example 2C, UI rendering). Verification has three layers: (1) the textbook values printed in Logan, (2) an independent closed-form / hand calculation, (3) physical consistency checks. Before any code was written, every Section 7 checkpoint in the spec was also recomputed by a separate throwaway script; all agreed.

## 1. Comparison with Logan (test case 1)

| Item | Logan / spec | Tool |
|---|---|---|
| Ex. 13.1: A k/L (Eq. 13.4.41 entries) | 0.5236 | 0.52360 |
| modified diagonal | 1, 1.0472, 1.0472, 1.0472, 0.7418 | same (4 digits) |
| hA, F₅ | 0.2182, 2.182 | 0.21817, 2.1817 |
| Logan RHS | 100, 52.36, 0, 0, 2.182 | same |
| t₂…t₅ (Eq. 13.4.42) | 85.93, 71.87, 57.81, 43.75 °F | 85.9375, 71.875, 57.8125, 43.75 |
| F₁ | 7.363 Btu/h (= hA(t₅ − T∞)) | 7.3631 |
| Ex. 13.2: A k/L, hPL/6, hA | 4π, 2π, 4π | exact |
| element matrices (13.4.44–46), global K | 4π·[[2,−½],[−½,2]], …, [[…3]] | exact (checked entry by entry) |
| modified RHS (13.4.48) | (800π, 400π, 0, 0) with 4π outside | row 2 = 400π; row 1 = 200 (the same row before the textbook's ×4π scaling; the factor-out display shows 800π) |
| t₂, t₃, t₄ | 25.4, 3.24, 0.54 °F | 25.405, 3.243, 0.541 |
| q⁽¹⁾, q̄⁽¹⁾ | 174.6 Btu/(h·in²), 2194 Btu/h | 174.59, 2194.0 |
| also | q⁽²⁾ = 22.16, q⁽³⁾ = 2.70; F₁ = 4866.9 (= total convective loss) | match |

(The test-case PDF only shows the *end* of Example 13.1; the input data were reconstructed in the spec and reproduce the PDF's matrix and answers.)

## 2. Furnace wall (test case 2) vs the thermal-resistance hand calculation

R = 1/hᵢ + Lᵢ/Kᵢ + Lₒ/Kₒ + 1/hₒ = 300.03 + 3375.34 + 15,000.0 + 1799.86 = **20,474.0 s·ft²·°F/Btu**; q = (3000 − 80)/R = **0.142620 Btu/(s·ft²)**.

| Quantity | Hand calc | 1D FE (1C) | 2D FE (2A) |
|---|---|---|---|
| inner surface | 3000 − q/hᵢ = 2957.21 °F | 2957.21 | 2957.21 (every node of the column) |
| interface | 2475.82 °F | 2475.82 | 2475.82 |
| outer surface | 80 + q/hₒ = 336.70 °F | 336.70 | 336.70 |
| flux | 0.142620 | 0.142620 in every element | q_x = 0.142620, q_y ≈ 0 (< 1e-9) |

Because T is exactly linear in each layer, linear elements reproduce the hand calculation exactly for any number of elements (tested with 2 and 7 per layer). 1C and 2A agree with each other to 1e-9. The in-app step 1 of Example 1C is the only place a "no prescribed temperature" model is solved: convection alone anchors it.

## 3. Other checkpoints

- **1D wall with generation (1D):** nodes 50, 96.875, 112.5, 96.875, 50 °C = exact T(x) = 50 + Qx(L−x)/2k to 1e-12; 50,000 W leaves each end. End-flux variant: T(L) = 200 °C and 80,000 W out of the left end (closed form).
- **2B plate:** global K and F match the spec entry by entry; t₂, t₃, t₅, t₆ = 103.747, 114.828, 101.080, 114.828 °C; R₁ = −5.1925, R₄ = −3.8592 W; balance 8 + 2 = 0.9483 + 9.0517 W; four element fluxes match. The refined 4×2 mesh gives right-edge temperatures 116.516 / 114.331 / 114.133 °C (spec: 116.5 / 114.3 / 114.1) when its diagonals point the same way as in 2B (see DECISIONS.md).
- **2C L-shaped chimney:** balance 4e-15, mirror symmetry 4.5e-13.

## 4. Property tests (spec §8)

1D/2D [k] symmetric with zero row sums; 2D [k_c] rank 2, ΣN = 1; convection matrix/load sums = h t L and h T∞ t L; patch test on a perturbed mesh (linear field and constant flux reproduced to 1e-10); node-order invariance (clockwise input fixed with a notice, renumbering leaves T unchanged); Logan ≡ partition on every example; energy balance < 1e-10 for 1A–1D, 2A, 2B (and the mixed-property random 1D model); unsolvable models (no BC; flux + generation only, with the "no steady state" remark; disconnected island listing its nodes); determinism (byte-identical results); scale (60×30 cells = 3,600 elements, banded solve, ≈ 0.25 s; 2,000-element fin agrees with the closed-form fin solution to 1e-4).

## 5. UI tests

Every one of the 10 stages is rendered for all 9 examples with both BC methods, plus the empty, invalid and singular models, with a check that no "NaN/undefined/Infinity" reaches the page. **Not covered by automated tests:** actual in-browser look and feel (layout, canvas contour, hover); this was not inspected visually in the development session and should be checked by eye before submission.
