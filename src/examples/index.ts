import type { ThermalModel } from '../model/types';
import { example1A, example1B, example1C, example1D, example1Dflux } from './examples1d';
import { example2A, example2B, example2Brefined, example2C } from './examples2d';

export interface ExampleDef { id: string; title: string; blurb: string; dim: '1D' | '2D'; build: () => ThermalModel }

export const EXAMPLES: ExampleDef[] = [
  { id: '1A', dim: '1D', title: '1A · Logan Ex. 13.1: rod with end convection', blurb: '40 in rod, 4 elements, T₁ = 100 °F, convection at the right end. Reproduces Eqs. 13.4.41 and 13.4.42.', build: example1A },
  { id: '1B', dim: '1D', title: '1B · Logan Ex. 13.2: fin (lateral + end convection)', blurb: '9 in fin, 3 elements, T₁ = 200 °F. Reproduces Eqs. 13.4.43 to 13.4.53, with the exact fin curve overlaid.', build: example1B },
  { id: '1C', dim: '1D', title: '1C · Furnace wall (1D composite, convection only)', blurb: 'Test case 2: firebrick + insulating brick, convection on both faces and no prescribed temperature.', build: () => example1C() },
  { id: '1D', dim: '1D', title: '1D · Plane wall with heat generation', blurb: 'Generation Q = 1e6 W/m³, both faces at 50 °C, with the exact parabola overlaid.', build: example1D },
  { id: '1Df', dim: '1D', title: '1D′ · Wall with generation and a specified end flux', blurb: 'Same wall, right end under a specified heat flux (heat leaving) instead of a temperature.', build: example1Dflux },
  { id: '2A', dim: '2D', title: '2A · Furnace wall as a 2D strip (two materials)', blurb: 'Test case 2 with triangles; the 2D answer collapses to the 1D composite wall.', build: example2A },
  { id: '2B', dim: '2D', title: '2B · Plate: generation, edge flux, convection, prescribed T', blurb: 'Small 6-node, 4-element plate you can follow by hand. The main 2D demo.', build: example2B },
  { id: '2Br', dim: '2D', title: '2B′ · The same plate, refined (4×2 cells)', blurb: 'Shows mesh refinement; the energy balance still closes.', build: () => example2Brefined(4, 2, '/') },
  { id: '2C', dim: '2D', title: '2C · L-shaped chimney section (2 materials, mixed convection)', blurb: 'Non-rectangular mesh with a re-entrant corner, two materials and convection on three different faces.', build: example2C },
];
export const exampleById = (id: string) => EXAMPLES.find(e => e.id === id) ?? EXAMPLES[0];
