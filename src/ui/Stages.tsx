import type { ComponentType } from 'react';
import type { StageProps } from './common';
import { Stage1, Stage2, Stage3 } from './stages1';
import { Stage4, Stage5, Stage6 } from './stages2';
import { Stage7, Stage8, Stage9, Stage10 } from './stages3';

export const STAGES: { short: string; title: string; C: ComponentType<StageProps> }[] = [
  { short: 'Model', title: 'Model definition and drawing', C: Stage1 },
  { short: 'Equations', title: 'Governing equation, shape functions and DOF numbering', C: Stage2 },
  { short: 'Element', title: 'Element formulation', C: Stage3 },
  { short: 'Assembly', title: 'Global conductivity matrix assembly', C: Stage4 },
  { short: 'Loads', title: 'Thermal loads: generation, flux, convection → {F}', C: Stage5 },
  { short: 'BCs', title: 'Boundary conditions and the reduced system', C: Stage6 },
  { short: 'Solve', title: 'Solve for the nodal temperatures', C: Stage7 },
  { short: 'Heat flow', title: 'Heat flow at prescribed nodes and the energy balance', C: Stage8 },
  { short: 'Fluxes', title: 'Temperature gradients and heat fluxes', C: Stage9 },
  { short: 'Plots', title: 'Temperature profile or contours, and the flux field', C: Stage10 },
];
