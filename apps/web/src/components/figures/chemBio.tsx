import React from 'react';
import { SvgFigureProps } from './types.js';

export const FigureAtomBohr: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Central nucleus */}
    <circle cx="60" cy="45" r="7" fill={accent} stroke="none" />
    {/* Inner electron shell */}
    <ellipse cx="60" cy="45" rx="24" ry="16" strokeDasharray="3 2" strokeWidth="1.5" />
    {/* Outer electron shell */}
    <ellipse cx="60" cy="45" rx="44" ry="28" strokeDasharray="3 2" strokeWidth="1.5" />
    {/* Orbiting electrons */}
    <circle cx="84" cy="45" r="3" fill="currentColor" stroke="none" />
    <circle cx="36" cy="45" r="3" fill="currentColor" stroke="none" />
    <circle cx="60" cy="17" r="3" fill={accent} stroke="none" />
    <circle cx="60" cy="73" r="3" fill={accent} stroke="none" />
  </svg>
);

export const FigureMoleculeWater: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Central Oxygen atom */}
    <circle cx="60" cy="36" r="14" stroke={accent} strokeWidth="2.5" />
    <circle cx="60" cy="36" r="4" fill={accent} stroke="none" />
    {/* Left Hydrogen atom */}
    <circle cx="32" cy="62" r="9" strokeWidth="2" />
    {/* Right Hydrogen atom */}
    <circle cx="88" cy="62" r="9" strokeWidth="2" />
    {/* Covalent bonds */}
    <line x1="49" y1="46" x2="39" y2="55" strokeWidth="2.5" />
    <line x1="71" y1="46" x2="81" y2="55" strokeWidth="2.5" />
    {/* 104.5 deg bond angle arc */}
    <path d="M 48 48 A 16 16 0 0 0 72 48" strokeWidth="1.5" strokeDasharray="2 2" />
  </svg>
);

export const FigureTestTube: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Top rim flange */}
    <ellipse cx="60" cy="14" rx="12" ry="3" strokeWidth="2" />
    {/* Test tube glass walls and rounded base */}
    <path d="M 50 14 V 60 A 10 10 0 0 0 70 60 V 14" strokeWidth="2" />
    {/* Liquid meniscus surface */}
    <path d="M 50 40 Q 60 45 70 40" stroke={accent} strokeWidth="2" />
    {/* Measurement graduations */}
    <line x1="65" y1="26" x2="70" y2="26" strokeWidth="1.5" />
    <line x1="63" y1="33" x2="70" y2="33" strokeWidth="1.5" />
    <line x1="65" y1="48" x2="70" y2="48" strokeWidth="1.5" />
    {/* Rising chemical bubbles */}
    <circle cx="58" cy="50" r="2.5" fill={accent} stroke="none" />
    <circle cx="63" cy="58" r="2" fill={accent} stroke="none" />
    <circle cx="56" cy="64" r="1.5" fill={accent} stroke="none" />
  </svg>
);

export const FigureCellSimple: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Outer cell membrane */}
    <path d="M 24 45 C 20 24, 46 16, 76 20 C 102 24, 106 44, 96 66 C 86 82, 38 84, 24 65 Z" strokeWidth="2" />
    {/* Nucleus boundary */}
    <ellipse cx="54" cy="48" rx="16" ry="13" stroke={accent} strokeWidth="2" />
    {/* Nucleolus dense center */}
    <circle cx="54" cy="48" r="4.5" fill={accent} stroke="none" />
    {/* Mitochondria / organelles */}
    <ellipse cx="82" cy="38" rx="7" ry="3.5" transform="rotate(-25 82 38)" strokeWidth="1.5" />
    <ellipse cx="40" cy="28" rx="5" ry="2.5" transform="rotate(30 40 28)" strokeWidth="1.5" />
    {/* Cytoplasm granules */}
    <circle cx="36" cy="62" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="78" cy="64" r="1.5" fill="currentColor" stroke="none" />
  </svg>
);

export const FigureDnaHelix: React.FC<SvgFigureProps> = ({ accent = '#6DB8FF', ...props }) => (
  <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {/* Strand 1 (primary outline) */}
    <path d="M 16 45 Q 32 16 48 45 T 80 45 T 104 45" strokeWidth="2.5" />
    {/* Strand 2 (accent colour) */}
    <path d="M 16 45 Q 32 74 48 45 T 80 45 T 104 45" stroke={accent} strokeWidth="2.5" />
    {/* Base pair rungs connecting strands */}
    <line x1="24" y1="32" x2="24" y2="58" strokeWidth="1.5" />
    <line x1="40" y1="32" x2="40" y2="58" strokeWidth="1.5" />
    <line x1="56" y1="32" x2="56" y2="58" strokeWidth="1.5" />
    <line x1="72" y1="32" x2="72" y2="58" strokeWidth="1.5" />
    <line x1="88" y1="32" x2="88" y2="58" strokeWidth="1.5" />
    <line x1="96" y1="38" x2="96" y2="52" strokeWidth="1.5" />
    {/* Terminal node dots */}
    <circle cx="16" cy="45" r="2.5" fill="currentColor" stroke="none" />
    <circle cx="104" cy="45" r="2.5" fill={accent} stroke="none" />
  </svg>
);

