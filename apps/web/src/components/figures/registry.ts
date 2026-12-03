import React from 'react';
import { FigureId, FIGURE_IDS } from '@smaran/shared';
import { SvgFigureProps } from './types.js';
import {
  FigureProjectile,
  FigureInclinedPlane,
  FigurePulley,
  FigureSpringMass,
  FigureWaveTransverse,
  FigureStandingWave,
  FigureCircuitSeries,
  FigureCircuitParallel,
  FigureFieldLinesPositive,
  FigureFieldLinesNegative,
  FigureParallelPlates,
  FigureMagneticLoop,
  FigureConvexLens,
  FigureConcaveMirror,
  FigurePrismRefraction,
} from './physics.js';
import {
  FigureGraphLinear,
  FigureGraphParabola,
  FigureGraphSine,
  FigureRightTriangle,
  FigureCircleChord,
  FigureNumberLine,
} from './maths.js';
import {
  FigureAtomBohr,
  FigureMoleculeWater,
  FigureTestTube,
  FigureCellSimple,
  FigureDnaHelix,
} from './chemBio.js';

export interface FigureEntry {
  id: FigureId;
  label: string;
  subject: 'physics' | 'maths' | 'chemistry_biology';
  Component: React.FC<SvgFigureProps>;
}

export const FIGURES: Record<FigureId, FigureEntry> = {
  // Physics (15)
  projectile: {
    id: 'projectile',
    label: 'Projectile',
    subject: 'physics',
    Component: FigureProjectile,
  },
  inclined_plane: {
    id: 'inclined_plane',
    label: 'Inclined plane',
    subject: 'physics',
    Component: FigureInclinedPlane,
  },
  pulley: {
    id: 'pulley',
    label: 'Pulley',
    subject: 'physics',
    Component: FigurePulley,
  },
  spring_mass: {
    id: 'spring_mass',
    label: 'Spring mass',
    subject: 'physics',
    Component: FigureSpringMass,
  },
  wave_transverse: {
    id: 'wave_transverse',
    label: 'Transverse wave',
    subject: 'physics',
    Component: FigureWaveTransverse,
  },
  standing_wave: {
    id: 'standing_wave',
    label: 'Standing wave',
    subject: 'physics',
    Component: FigureStandingWave,
  },
  circuit_series: {
    id: 'circuit_series',
    label: 'Series circuit',
    subject: 'physics',
    Component: FigureCircuitSeries,
  },
  circuit_parallel: {
    id: 'circuit_parallel',
    label: 'Parallel circuit',
    subject: 'physics',
    Component: FigureCircuitParallel,
  },
  field_lines_positive: {
    id: 'field_lines_positive',
    label: 'Positive field lines',
    subject: 'physics',
    Component: FigureFieldLinesPositive,
  },
  field_lines_negative: {
    id: 'field_lines_negative',
    label: 'Negative field lines',
    subject: 'physics',
    Component: FigureFieldLinesNegative,
  },
  parallel_plates: {
    id: 'parallel_plates',
    label: 'Parallel plates',
    subject: 'physics',
    Component: FigureParallelPlates,
  },
  magnetic_loop: {
    id: 'magnetic_loop',
    label: 'Magnetic loop',
    subject: 'physics',
    Component: FigureMagneticLoop,
  },
  convex_lens: {
    id: 'convex_lens',
    label: 'Convex lens',
    subject: 'physics',
    Component: FigureConvexLens,
  },
  concave_mirror: {
    id: 'concave_mirror',
    label: 'Concave mirror',
    subject: 'physics',
    Component: FigureConcaveMirror,
  },
  prism_refraction: {
    id: 'prism_refraction',
    label: 'Prism refraction',
    subject: 'physics',
    Component: FigurePrismRefraction,
  },

  // Maths (6)
  graph_linear: {
    id: 'graph_linear',
    label: 'Linear graph',
    subject: 'maths',
    Component: FigureGraphLinear,
  },
  graph_parabola: {
    id: 'graph_parabola',
    label: 'Parabolic graph',
    subject: 'maths',
    Component: FigureGraphParabola,
  },
  graph_sine: {
    id: 'graph_sine',
    label: 'Sine graph',
    subject: 'maths',
    Component: FigureGraphSine,
  },
  right_triangle: {
    id: 'right_triangle',
    label: 'Right triangle',
    subject: 'maths',
    Component: FigureRightTriangle,
  },
  circle_chord: {
    id: 'circle_chord',
    label: 'Circle chord',
    subject: 'maths',
    Component: FigureCircleChord,
  },
  number_line: {
    id: 'number_line',
    label: 'Number line',
    subject: 'maths',
    Component: FigureNumberLine,
  },

  // Chemistry and Biology (5)
  atom_bohr: {
    id: 'atom_bohr',
    label: 'Bohr atom',
    subject: 'chemistry_biology',
    Component: FigureAtomBohr,
  },
  molecule_water: {
    id: 'molecule_water',
    label: 'Water molecule',
    subject: 'chemistry_biology',
    Component: FigureMoleculeWater,
  },
  test_tube: {
    id: 'test_tube',
    label: 'Test tube',
    subject: 'chemistry_biology',
    Component: FigureTestTube,
  },
  cell_simple: {
    id: 'cell_simple',
    label: 'Simple cell',
    subject: 'chemistry_biology',
    Component: FigureCellSimple,
  },
  dna_helix: {
    id: 'dna_helix',
    label: 'DNA helix',
    subject: 'chemistry_biology',
    Component: FigureDnaHelix,
  },
};

// Make FIGURES iterable so both Object.keys(FIGURES) and for..of work seamlessly
Object.defineProperty(FIGURES, Symbol.iterator, {
  enumerable: false,
  value: function* () {
    for (const key of FIGURE_IDS) {
      yield FIGURES[key];
    }
  },
});

export const FIGURES_LIST: FigureEntry[] = Object.values(FIGURES);

