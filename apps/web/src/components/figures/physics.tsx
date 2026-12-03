import React from 'react';
import { SvgFigureProps } from './types.js';

export const FigureProjectile: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Ground line */}
    <line x1="12" y1="76" x2="108" y2="76" />
    {/* Trajectory parabolic arc */}
    <path d="M 18 76 Q 60 16 102 76" strokeDasharray="4 3" />
    {/* Launch velocity vector */}
    <line x1="18" y1="76" x2="38" y2="48" stroke={accent} strokeWidth="2.5" />
    <polyline points="30,48 38,48 38,56" stroke={accent} strokeWidth="2.5" />
    {/* Peak point marker */}
    <circle cx="60" cy="46" r="3.5" fill={accent} stroke="none" />
    {/* Horizontal and vertical displacement markers */}
    <line x1="18" y1="76" x2="18" y2="82" strokeWidth="1.5" />
    <line x1="102" y1="76" x2="102" y2="82" strokeWidth="1.5" />
  </svg>
);

export const FigureInclinedPlane: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Ramp triangle */}
    <polygon points="16,74 104,74 104,24" />
    {/* Angle arc at base */}
    <path d="M 36 74 A 20 20 0 0 0 32 64" strokeWidth="1.5" />
    {/* Mass block on slope (rotated ~29 deg) */}
    <g transform="translate(60, 49) rotate(-29)">
      <rect x="-11" y="-18" width="22" height="18" rx="2" stroke={accent} strokeWidth="2" />
      {/* Downward gravity arrow from center of mass */}
      <line x1="0" y1="-9" x2="0" y2="15" stroke={accent} strokeWidth="2" />
      <polyline points="-3,10 0,15 3,10" stroke={accent} strokeWidth="2" />
    </g>
  </svg>
);

export const FigurePulley: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Ceiling mount */}
    <line x1="45" y1="12" x2="75" y2="12" />
    <line x1="60" y1="12" x2="60" y2="26" />
    {/* Pulley wheel */}
    <circle cx="60" cy="34" r="14" />
    <circle cx="60" cy="34" r="2.5" fill="currentColor" stroke="none" />
    {/* Rope */}
    <line x1="46" y1="34" x2="46" y2="62" />
    <line x1="74" y1="34" x2="74" y2="50" />
    {/* Left mass (heavier / lower) */}
    <rect x="37" y="62" width="18" height="18" rx="2" stroke={accent} strokeWidth="2" />
    {/* Right mass (higher) */}
    <rect x="65" y="50" width="18" height="18" rx="2" stroke={accent} strokeWidth="2" />
  </svg>
);

export const FigureSpringMass: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Wall on left */}
    <line x1="16" y1="26" x2="16" y2="74" strokeWidth="2.5" />
    <line x1="16" y1="34" x2="10" y2="40" strokeWidth="1.5" />
    <line x1="16" y1="46" x2="10" y2="52" strokeWidth="1.5" />
    <line x1="16" y1="58" x2="10" y2="64" strokeWidth="1.5" />
    {/* Floor surface */}
    <line x1="16" y1="74" x2="108" y2="74" />
    {/* Coil spring */}
    <path d="M 16 54 H 26 L 31 42 L 39 66 L 47 42 L 55 66 L 63 42 L 71 66 L 76 54 H 80" />
    {/* Mass block */}
    <rect x="80" y="38" width="26" height="36" rx="2" stroke={accent} strokeWidth="2.5" />
    {/* Center dot */}
    <circle cx="93" cy="56" r="2.5" fill={accent} stroke="none" />
  </svg>
);

export const FigureWaveTransverse: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Center equilibrium line */}
    <line x1="12" y1="45" x2="108" y2="45" strokeDasharray="3 3" strokeWidth="1.5" />
    {/* Transverse wave */}
    <path d="M 14 45 C 24 18, 38 18, 48 45 C 58 72, 72 72, 82 45 C 92 18, 104 18, 108 34" strokeWidth="2" />
    {/* Wavelength indicator between crests */}
    <line x1="31" y1="18" x2="98" y2="18" stroke={accent} strokeWidth="1.5" />
    <polyline points="35,14 31,18 35,22" stroke={accent} strokeWidth="1.5" />
    <polyline points="94,14 98,18 94,22" stroke={accent} strokeWidth="1.5" />
    {/* Amplitude vertical indicator */}
    <line x1="31" y1="45" x2="31" y2="20" stroke={accent} strokeWidth="1.5" strokeDasharray="2 2" />
  </svg>
);

export const FigureStandingWave: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Fixed end posts */}
    <line x1="16" y1="20" x2="16" y2="70" strokeWidth="2.5" />
    <line x1="104" y1="20" x2="104" y2="70" strokeWidth="2.5" />
    {/* Upper envelope */}
    <path d="M 16 45 Q 38 18 60 45 Q 82 72 104 45" stroke={accent} strokeWidth="2" />
    {/* Lower opposing envelope */}
    <path d="M 16 45 Q 38 72 60 45 Q 82 18 104 45" stroke={accent} strokeWidth="2" strokeDasharray="4 3" />
    {/* Node points */}
    <circle cx="16" cy="45" r="3" fill="currentColor" stroke="none" />
    <circle cx="60" cy="45" r="3" fill="currentColor" stroke="none" />
    <circle cx="104" cy="45" r="3" fill="currentColor" stroke="none" />
    {/* Antinode arrows */}
    <line x1="38" y1="24" x2="38" y2="66" strokeWidth="1.5" strokeDasharray="2 2" />
    <line x1="82" y1="24" x2="82" y2="66" strokeWidth="1.5" strokeDasharray="2 2" />
  </svg>
);

export const FigureCircuitSeries: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Outer wire loop */}
    <path d="M 46 22 H 16 V 68 H 40 M 80 68 H 104 V 22 H 74" />
    {/* DC Battery on top wire */}
    <line x1="52" y1="14" x2="52" y2="30" stroke={accent} strokeWidth="2.5" />
    <line x1="60" y1="18" x2="60" y2="26" stroke={accent} strokeWidth="3" />
    <line x1="68" y1="14" x2="68" y2="30" stroke={accent} strokeWidth="2.5" />
    {/* Resistor zig-zag on bottom wire */}
    <path d="M 40 68 L 45 61 L 52 75 L 60 61 L 68 75 L 75 61 L 80 68" strokeWidth="2" />
  </svg>
);

export const FigureCircuitParallel: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Power supply loop on left */}
    <path d="M 42 28 H 18 V 62 H 42" />
    <line x1="14" y1="40" x2="14" y2="50" stroke={accent} strokeWidth="2.5" />
    <line x1="22" y1="42" x2="22" y2="48" stroke={accent} strokeWidth="3" />
    {/* Top parallel branch with resistor */}
    <path d="M 42 28 H 52 L 56 22 L 62 34 L 68 22 L 74 34 L 78 28 H 98" />
    {/* Bottom parallel branch with resistor */}
    <path d="M 42 62 H 52 L 56 56 L 62 68 L 68 56 L 74 68 L 78 62 H 98" />
    {/* Connecting vertical rails */}
    <line x1="42" y1="28" x2="42" y2="62" />
    <line x1="98" y1="28" x2="98" y2="62" />
    {/* Node junction dots */}
    <circle cx="42" cy="28" r="2.5" fill="currentColor" stroke="none" />
    <circle cx="42" cy="62" r="2.5" fill="currentColor" stroke="none" />
    <circle cx="98" cy="28" r="2.5" fill="currentColor" stroke="none" />
    <circle cx="98" cy="62" r="2.5" fill="currentColor" stroke="none" />
  </svg>
);

export const FigureFieldLinesPositive: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Central positive charge */}
    <circle cx="60" cy="45" r="12" stroke={accent} strokeWidth="2.5" />
    <line x1="54" y1="45" x2="66" y2="45" stroke={accent} strokeWidth="2.5" />
    <line x1="60" y1="39" x2="60" y2="51" stroke={accent} strokeWidth="2.5" />
    {/* 8 Outward field lines with arrow heads */}
    <line x1="72" y1="45" x2="104" y2="45" />
    <polyline points="98,41 104,45 98,49" />
    <line x1="48" y1="45" x2="16" y2="45" />
    <polyline points="22,41 16,45 22,49" />
    <line x1="60" y1="33" x2="60" y2="12" />
    <polyline points="56,18 60,12 64,18" />
    <line x1="60" y1="57" x2="60" y2="78" />
    <polyline points="56,72 60,78 64,72" />
    <line x1="69" y1="36" x2="91" y2="20" />
    <polyline points="85,19 91,20 89,26" />
    <line x1="51" y1="54" x2="29" y2="70" />
    <polyline points="35,71 29,70 31,64" />
    <line x1="69" y1="54" x2="91" y2="70" />
    <polyline points="89,64 91,70 85,71" />
    <line x1="51" y1="36" x2="29" y2="20" />
    <polyline points="31,26 29,20 35,19" />
  </svg>
);

export const FigureFieldLinesNegative: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Central negative charge */}
    <circle cx="60" cy="45" r="12" stroke={accent} strokeWidth="2.5" />
    <line x1="54" y1="45" x2="66" y2="45" stroke={accent} strokeWidth="2.5" />
    {/* 8 Inward field lines with arrow heads pointing to center */}
    <line x1="104" y1="45" x2="72" y2="45" />
    <polyline points="78,41 72,45 78,49" />
    <line x1="16" y1="45" x2="48" y2="45" />
    <polyline points="42,41 48,45 42,49" />
    <line x1="60" y1="12" x2="60" y2="33" />
    <polyline points="56,27 60,33 64,27" />
    <line x1="60" y1="78" x2="60" y2="57" />
    <polyline points="56,63 60,57 64,63" />
    <line x1="91" y1="20" x2="69" y2="36" />
    <polyline points="75,35 69,36 71,30" />
    <line x1="29" y1="70" x2="51" y2="54" />
    <polyline points="45,55 51,54 49,60" />
    <line x1="91" y1="70" x2="69" y2="54" />
    <polyline points="71,60 69,54 75,55" />
    <line x1="29" y1="20" x2="51" y2="36" />
    <polyline points="49,30 51,36 45,35" />
  </svg>
);

export const FigureParallelPlates: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Positive top plate */}
    <line x1="18" y1="25" x2="102" y2="25" stroke={accent} strokeWidth="3" />
    <line x1="60" y1="12" x2="60" y2="25" />
    {/* Negative bottom plate */}
    <line x1="18" y1="65" x2="102" y2="65" stroke={accent} strokeWidth="3" />
    <line x1="60" y1="65" x2="60" y2="78" />
    {/* Uniform vertical electric field lines pointing downward */}
    {[28, 44, 60, 76, 92].map((x) => (
      <g key={x}>
        <line x1={x} y1="28" x2={x} y2="62" strokeWidth="1.5" />
        <polyline points={`${x - 3},56 ${x},62 ${x + 3},56`} strokeWidth="1.5" />
      </g>
    ))}
  </svg>
);

export const FigureMagneticLoop: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Wire ring ellipse in perspective */}
    <ellipse cx="60" cy="45" rx="38" ry="14" strokeWidth="2.5" />
    {/* Central axial magnetic field line through ring */}
    <line x1="60" y1="10" x2="60" y2="80" stroke={accent} strokeWidth="2" strokeDasharray="3 2" />
    <polyline points="56,16 60,10 64,16" stroke={accent} strokeWidth="2" />
    {/* Left dipole field loop */}
    <path d="M 28 45 C 8 25, 8 65, 28 45" stroke={accent} strokeWidth="1.5" />
    <polyline points="14,33 12,28 17,29" stroke={accent} strokeWidth="1.5" />
    {/* Right dipole field loop */}
    <path d="M 92 45 C 112 25, 112 65, 92 45" stroke={accent} strokeWidth="1.5" />
    <polyline points="103,29 108,28 106,33" stroke={accent} strokeWidth="1.5" />
  </svg>
);

export const FigureConvexLens: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Optical axis */}
    <line x1="10" y1="45" x2="110" y2="45" strokeDasharray="3 3" strokeWidth="1.5" />
    {/* Biconvex lens outline */}
    <path d="M 60 14 Q 75 45 60 76 Q 45 45 60 14 Z" strokeWidth="2" />
    {/* Incident parallel light rays */}
    <line x1="12" y1="28" x2="60" y2="28" />
    <line x1="12" y1="62" x2="60" y2="62" />
    {/* Converging rays crossing at focal point F (88, 45) */}
    <line x1="60" y1="28" x2="108" y2="57" stroke={accent} strokeWidth="2" />
    <line x1="60" y1="62" x2="108" y2="33" stroke={accent} strokeWidth="2" />
    {/* Focal point dot */}
    <circle cx="88" cy="45" r="3" fill={accent} stroke="none" />
  </svg>
);

export const FigureConcaveMirror: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Optical axis */}
    <line x1="12" y1="45" x2="106" y2="45" strokeDasharray="3 3" strokeWidth="1.5" />
    {/* Concave mirror arc */}
    <path d="M 96 16 A 80 80 0 0 0 96 74" strokeWidth="2.5" />
    {/* Mirror backing hatching */}
    {[22, 34, 46, 58, 70].map((y) => (
      <line key={y} x1="98" y1={y} x2="105" y2={y - 4} strokeWidth="1.5" />
    ))}
    {/* Incident parallel ray */}
    <line x1="16" y1="28" x2="94" y2="28" />
    {/* Reflected ray passing through focal point (52, 45) */}
    <line x1="94" y1="28" x2="24" y2="67" stroke={accent} strokeWidth="2" />
    {/* Focal point dot */}
    <circle cx="52" cy="45" r="3" fill={accent} stroke="none" />
  </svg>
);

export const FigurePrismRefraction: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Triangular prism */}
    <polygon points="60,18 24,72 96,72" strokeWidth="2" />
    {/* Incident white ray entering left face */}
    <line x1="10" y1="60" x2="42" y2="45" strokeWidth="2" />
    {/* Refracted ray propagating inside prism */}
    <line x1="42" y1="45" x2="74" y2="43" strokeWidth="1.5" />
    {/* Dispersed refracted exiting rays on right */}
    <line x1="74" y1="43" x2="108" y2="52" stroke={accent} strokeWidth="2" />
    <line x1="74" y1="43" x2="108" y2="62" stroke={accent} strokeWidth="2" />
  </svg>
);

