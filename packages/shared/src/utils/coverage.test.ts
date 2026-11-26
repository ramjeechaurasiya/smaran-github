import assert from 'node:assert/strict';
import {
  isMeaningfulLine,
  filterMeaningfulLines,
  calculateCoverage,
  formatCoverageText,
  isFormulaLine,
  filterFormulaLines,
  calculateFormulaCoverage,
  formatFormulaCoverageText,
} from './coverage.js';

export function runCoverageUnitTests() {
  // Test 1: Empty or whitespace lines are not meaningful
  assert.equal(isMeaningfulLine(''), false, 'Empty string should not be meaningful');
  assert.equal(isMeaningfulLine('   '), false, 'Whitespace-only string should not be meaningful');
  assert.equal(isMeaningfulLine('\t\n'), false, 'Tabs and newlines should not be meaningful');
  assert.equal(isMeaningfulLine(null as any), false, 'Null should not be meaningful');
  assert.equal(isMeaningfulLine(undefined as any), false, 'Undefined should not be meaningful');

  // Test 2: Decorative lines are not meaningful
  assert.equal(isMeaningfulLine('---'), false, '--- should not be meaningful');
  assert.equal(isMeaningfulLine('====='), false, '===== should not be meaningful');
  assert.equal(isMeaningfulLine('***'), false, '*** should not be meaningful');
  assert.equal(isMeaningfulLine('_______'), false, '_______ should not be meaningful');
  assert.equal(isMeaningfulLine('- - - -'), false, '- - - - should not be meaningful');
  assert.equal(isMeaningfulLine('* * *'), false, '* * * should not be meaningful');
  assert.equal(isMeaningfulLine('..........'), false, '.......... should not be meaningful');

  // Test 3: Page numbers are not meaningful
  assert.equal(isMeaningfulLine('1'), false, 'Single digit should not be meaningful');
  assert.equal(isMeaningfulLine('42'), false, 'Standalone number should not be meaningful');
  assert.equal(isMeaningfulLine('Page 1'), false, 'Page 1 should not be meaningful');
  assert.equal(isMeaningfulLine('page 12 of 100'), false, 'page 12 of 100 should not be meaningful');
  assert.equal(isMeaningfulLine('1/15'), false, '1/15 should not be meaningful');
  assert.equal(isMeaningfulLine('- 1 -'), false, '- 1 - should not be meaningful');
  assert.equal(isMeaningfulLine('[1]'), false, '[1] should not be meaningful');
  assert.equal(isMeaningfulLine('pg. 5'), false, 'pg. 5 should not be meaningful');
  assert.equal(isMeaningfulLine('p. 9'), false, 'p. 9 should not be meaningful');

  // Test 4: Running headers, author banners, and metadata are not meaningful
  assert.equal(isMeaningfulLine('Chapter 1'), false, 'Chapter 1 should not be meaningful');
  assert.equal(isMeaningfulLine('Chapter 2: Kinematics'), false, 'Chapter 2 with title should not be meaningful');
  assert.equal(isMeaningfulLine('Unit 3 - Work and Energy'), false, 'Unit 3 should not be meaningful');
  assert.equal(isMeaningfulLine('Section 4: Rotational Motion'), false, 'Section 4 should not be meaningful');
  assert.equal(isMeaningfulLine('Class 11th Physics'), false, 'Class 11th Physics should not be meaningful');
  assert.equal(isMeaningfulLine('By: Jyoti Sharma'), false, 'By: Jyoti Sharma should not be meaningful');
  assert.equal(isMeaningfulLine('Handwritten Notes'), false, 'Handwritten Notes should not be meaningful');
  assert.equal(isMeaningfulLine('Author: Smaran Team'), false, 'Author header should not be meaningful');

  // Test 5: Real content lines ARE meaningful
  assert.equal(isMeaningfulLine('Newton third law: every action has an equal and opposite reaction.'), true);
  assert.equal(isMeaningfulLine('Kinetic energy is given by KE = 1/2 * m * v^2.'), true);
  assert.equal(isMeaningfulLine('Always remember to check signs of vector components in 2D projectile motion.'), true);
  assert.equal(isMeaningfulLine('F = dp/dt where p is linear momentum.'), true);

  // Test 6: filterMeaningfulLines
  const sampleLines = [
    { text: 'Chapter 1' },
    { text: '' },
    { text: 'Page 1' },
    { text: 'Force is defined as rate of change of momentum.' },
    { text: '---' },
    { text: 'Impulse is the integral of force over time.' },
  ];
  const filtered = filterMeaningfulLines(sampleLines);
  assert.equal(filtered.length, 2);
  assert.equal(filtered[0].text, 'Force is defined as rate of change of momentum.');
  assert.equal(filtered[1].text, 'Impulse is the integral of force over time.');

  // Test 7: calculateCoverage with ScopeLine[]
  const scopeLines = [
    { n: 1, note_id: 'n1', note_label: 'Physics', line_in_note: 1, text: 'Chapter 1' }, // not meaningful
    { n: 2, note_id: 'n1', note_label: 'Physics', line_in_note: 2, text: 'Newton first law: law of inertia.' }, // meaningful
    { n: 3, note_id: 'n1', note_label: 'Physics', line_in_note: 3, text: '---' }, // not meaningful
    { n: 4, note_id: 'n1', note_label: 'Physics', line_in_note: 4, text: 'Newton second law: F = ma.' }, // meaningful
    { n: 5, note_id: 'n1', note_label: 'Physics', line_in_note: 5, text: 'Newton third law: F_AB = -F_BA.' }, // meaningful
    { n: 6, note_id: 'n1', note_label: 'Physics', line_in_note: 6, text: 'Page 1 of 5' }, // not meaningful
    { n: 7, note_id: 'n1', note_label: 'Physics', line_in_note: 7, text: 'Momentum is conserved in isolated systems.' }, // meaningful
  ];

  // Meaningful lines are 2, 4, 5, 7 (total = 4)
  // Let cited lines be [2, 4, 5]
  const cov = calculateCoverage([2, 4, 5], scopeLines);
  assert.equal(cov.meaningfulTotal, 4, 'meaningfulTotal should be 4');
  assert.equal(cov.coveredCount, 3, 'coveredCount should be 3');
  assert.equal(cov.coveragePercent, 75, 'coveragePercent should be 75%');
  assert.deepEqual(cov.uncoveredLineNumbers, [7], 'uncoveredLineNumbers should be [7]');
  assert.equal(cov.uncoveredLines.length, 1);
  assert.equal(cov.uncoveredLines[0].line_number, 7);

  // Test 8: formatCoverageText
  assert.equal(formatCoverageText(3, 4), 'Covers 3 of 4 lines');
  assert.equal(formatCoverageText(95, 100), 'Covers 95 of 100 lines');

  // Test 9: isFormulaLine on blanks, page numbers, decorative dividers (must be false)
  assert.equal(isFormulaLine(''), false, 'Empty line is not a formula line');
  assert.equal(isFormulaLine('   '), false, 'Whitespace is not a formula line');
  assert.equal(isFormulaLine(null as any), false, 'Null is not a formula line');
  assert.equal(isFormulaLine(undefined as any), false, 'Undefined is not a formula line');
  assert.equal(isFormulaLine('Page 1 of 10'), false, 'Page number is not a formula line');
  assert.equal(isFormulaLine('12'), false, 'Standalone number is not a formula line');
  assert.equal(isFormulaLine('p. 5'), false, 'p. 5 is not a formula line');
  assert.equal(isFormulaLine('---'), false, 'Divider is not a formula line');
  assert.equal(isFormulaLine('====='), false, 'Divider is not a formula line');

  // Test 10: isFormulaLine on headings and plain prose (must be false)
  assert.equal(isFormulaLine('Chapter 1: Kinematics and Dynamics'), false, 'Chapter header is not a formula');
  assert.equal(isFormulaLine('1. Introduction to Motion'), false, 'Numbered section heading is not a formula');
  assert.equal(isFormulaLine('### Key Formulas and Summary'), false, 'Markdown heading is not a formula');
  assert.equal(isFormulaLine("Newton's first law states that an object remains at rest unless acted upon by an external force."), false, 'Prose law definition is not a formula');
  assert.equal(isFormulaLine('Kinematics describes the motion of points without considering the forces causing the motion.'), false, 'Textbook description is not a formula');
  assert.equal(isFormulaLine('Always remember to check your units before starting numerical calculations.'), false, 'Exam tip prose is not a formula');
  assert.equal(isFormulaLine('Total mechanical energy of an isolated conservative system remains constant.'), false, 'Prose statement is not a formula');

  // Test 11: isFormulaLine on real equation and formula lines (must be true)
  assert.equal(isFormulaLine('F = m * a'), true, 'F = m * a should be a formula line');
  assert.equal(isFormulaLine('E = mc^2'), true, 'E = mc^2 should be a formula line');
  assert.equal(isFormulaLine('v = u + a * t'), true, 'v = u + a * t should be a formula line');
  assert.equal(isFormulaLine('s = u * t + (1/2) * a * t^2'), true, 's = u*t + 1/2*a*t^2 should be a formula line');
  assert.equal(isFormulaLine('v^2 = u^2 + 2 * a * s'), true, 'v^2 = u^2 + 2*a*s should be a formula line');
  assert.equal(isFormulaLine('F = G * (m1 * m2) / r^2'), true, 'Gravitation formula should be a formula line');
  assert.equal(isFormulaLine('pV = nRT'), true, 'Ideal gas law should be a formula line');
  assert.equal(isFormulaLine('W = F * d * \\cos\\theta'), true, 'Work equation with LaTeX should be a formula line');
  assert.equal(isFormulaLine('T = 2\\pi \\sqrt{\\frac{L}{g}}'), true, 'Pendulum period with LaTeX should be a formula line');
  assert.equal(isFormulaLine('\\vec{F} = \\frac{d\\vec{p}}{dt}'), true, 'Vector derivative formula should be a formula line');
  assert.equal(isFormulaLine('\\Delta U = Q - W'), true, 'First law of thermodynamics should be a formula line');
  assert.equal(isFormulaLine('\\lambda = \\frac{h}{p}'), true, 'de Broglie wavelength should be a formula line');
  assert.equal(isFormulaLine('KE = (1/2) * m * v^2'), true, 'Kinetic energy equation should be a formula line');

  // Test 12: filterFormulaLines
  const mixedLines = [
    { text: 'Chapter 1: Mechanics' },
    { text: 'Force is an interaction that changes motion.' },
    { text: 'F = m * a' },
    { text: 'Momentum is mass in motion.' },
    { text: 'p = m * v' },
    { text: 'Page 2' },
  ];
  const filteredFormulas = filterFormulaLines(mixedLines);
  assert.equal(filteredFormulas.length, 2, 'filterFormulaLines should keep only the 2 equations');
  assert.equal(filteredFormulas[0].text, 'F = m * a');
  assert.equal(filteredFormulas[1].text, 'p = m * v');

  // Test 13: calculateFormulaCoverage and formatFormulaCoverageText
  const testFormulaScope = [
    { n: 1, note_id: 'n1', line_in_note: 1, text: 'Chapter 1' }, // not formula
    { n: 2, note_id: 'n1', line_in_note: 2, text: 'Newton first law: law of inertia.' }, // prose, not formula
    { n: 3, note_id: 'n1', line_in_note: 3, text: 'F = m * a' }, // formula
    { n: 4, note_id: 'n1', line_in_note: 4, text: 'p = m * v' }, // formula
    { n: 5, note_id: 'n1', line_in_note: 5, text: 'KE = (1/2) * m * v^2' }, // formula
    { n: 6, note_id: 'n1', line_in_note: 6, text: 'Always verify signs.' }, // prose, not formula
  ];
  // 3 formula lines: 3, 4, 5. Let cited lines be [3, 4]
  const formulaCov = calculateFormulaCoverage([3, 4], testFormulaScope as any);
  assert.equal(formulaCov.meaningfulTotal, 3, 'Total formula lines should be 3');
  assert.equal(formulaCov.coveredCount, 2, 'Covered formula lines should be 2');
  assert.equal(formulaCov.coveragePercent, 67, 'Coverage percent should be 67%');
  assert.deepEqual(formulaCov.uncoveredLineNumbers, [5], 'Uncovered should be line 5');
  assert.equal(formatFormulaCoverageText(2, 3), 'Covers 2 of 3 formula lines');

  return true;
}

