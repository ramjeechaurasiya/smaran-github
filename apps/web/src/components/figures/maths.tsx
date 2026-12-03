import React from 'react';
import { SvgFigureProps } from './types.js';

export const FigureGraphLinear: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Cartesian axes with arrowheads */}
    <line x1="16" y1="74" x2="106" y2="74" />
    <polyline points="100,70 106,74 100,78" />
    <line x1="26" y1="80" x2="26" y2="12" />
    <polyline points="22,18 26,12 30,18" />
    {/* Linear function line y = mx + c */}
    <line x1="20" y1="68" x2="98" y2="20" stroke={accent} strokeWidth="2.5" />
    {/* y-intercept point */}
    <circle cx="26" cy="64" r="3" fill={accent} stroke="none" />
    {/* Slope right-angle indicator */}
    <polyline points="54,47 78,47 78,32" strokeWidth="1.5" strokeDasharray="2 2" />
  </svg>
);

export const FigureGraphParabola: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Centered Cartesian axes */}
    <line x1="14" y1="56" x2="106" y2="56" />
    <polyline points="100,52 106,56 100,60" />
    <line x1="60" y1="80" x2="60" y2="12" />
    <polyline points="56,18 60,12 64,18" />
    {/* Parabola curve opening upwards */}
    <path d="M 26 22 Q 60 84 94 22" stroke={accent} strokeWidth="2.5" />
    {/* Vertex point */}
    <circle cx="60" cy="53" r="3" fill={accent} stroke="none" />
    {/* Axis of symmetry */}
    <line x1="60" y1="22" x2="60" y2="76" strokeWidth="1.5" strokeDasharray="3 3" />
  </svg>
);

export const FigureGraphSine: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Cartesian axes */}
    <line x1="14" y1="45" x2="108" y2="45" />
    <polyline points="102,41 108,45 102,49" />
    <line x1="24" y1="78" x2="24" y2="12" />
    <polyline points="20,18 24,12 28,18" />
    {/* Full sine period curve */}
    <path d="M 24 45 C 36 16, 48 16, 60 45 C 72 74, 84 74, 96 45 C 102 32, 106 32, 108 40" stroke={accent} strokeWidth="2.5" />
    {/* Node / zero-crossing dots */}
    <circle cx="24" cy="45" r="2.5" fill="currentColor" stroke="none" />
    <circle cx="60" cy="45" r="2.5" fill="currentColor" stroke="none" />
    <circle cx="96" cy="45" r="2.5" fill="currentColor" stroke="none" />
  </svg>
);

export const FigureRightTriangle: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Right triangle base and height */}
    <line x1="24" y1="20" x2="24" y2="72" />
    <line x1="24" y1="72" x2="98" y2="72" />
    {/* Hypotenuse highlighted in accent */}
    <line x1="24" y1="20" x2="98" y2="72" stroke={accent} strokeWidth="2.5" />
    {/* Right angle indicator box at corner (24, 72) */}
    <polyline points="24,62 34,62 34,72" strokeWidth="1.5" />
    {/* Angle theta arc at corner (98, 72) */}
    <path d="M 82 72 A 16 16 0 0 1 85 63" strokeWidth="1.5" />
  </svg>
);

export const FigureCircleChord: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Main circle */}
    <circle cx="60" cy="45" r="32" strokeWidth="2" />
    {/* Center dot */}
    <circle cx="60" cy="45" r="3" fill="currentColor" stroke="none" />
    {/* Radial reference segment */}
    <line x1="60" y1="45" x2="88" y2="29" strokeWidth="1.5" strokeDasharray="3 2" />
    {/* Chord line segment */}
    <line x1="32" y1="60" x2="92" y2="50" stroke={accent} strokeWidth="2.5" />
    {/* Chord end points */}
    <circle cx="32" cy="60" r="2.5" fill={accent} stroke="none" />
    <circle cx="92" cy="50" r="2.5" fill={accent} stroke="none" />
  </svg>
);

export const FigureNumberLine: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Horizontal number line with arrowheads at both ends */}
    <line x1="12" y1="45" x2="108" y2="45" />
    <polyline points="18,40 12,45 18,50" />
    <polyline points="102,40 108,45 102,50" />
    {/* Tick marks */}
    {[26, 42, 58, 74, 90].map((x) => (
      <line key={x} x1={x} y1="39" x2={x} y2="51" strokeWidth="1.5" />
    ))}
    {/* Marked active interval segment */}
    <line x1="42" y1="45" x2="74" y2="45" stroke={accent} strokeWidth="4" />
    {/* Boundary endpoints */}
    <circle cx="42" cy="45" r="3.5" fill={accent} stroke="none" />
    <circle cx="74" cy="45" r="3.5" fill={accent} stroke="none" />
  </svg>
);

