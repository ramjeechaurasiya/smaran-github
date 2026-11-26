export const FIGURE_IDS = [
  'projectile',
  'inclined_plane',
  'pulley',
  'spring_mass',
  'wave_transverse',
  'standing_wave',
  'circuit_series',
  'circuit_parallel',
  'field_lines_positive',
  'field_lines_negative',
  'parallel_plates',
  'magnetic_loop',
  'convex_lens',
  'concave_mirror',
  'prism_refraction',
  'graph_linear',
  'graph_parabola',
  'graph_sine',
  'right_triangle',
  'circle_chord',
  'number_line',
  'atom_bohr',
  'molecule_water',
  'test_tube',
  'cell_simple',
  'dna_helix',
] as const;

export type FigureId = (typeof FIGURE_IDS)[number];

const figureIdSet = new Set<string>(FIGURE_IDS);

/**
 * Validates if an unknown value is a valid FigureId.
 * Rejects non-string, empty string, unknown ids, and inherited properties like "constructor".
 */
export function isFigureId(val: unknown): val is FigureId {
  if (typeof val !== 'string' || !val) return false;
  return figureIdSet.has(val);
}

