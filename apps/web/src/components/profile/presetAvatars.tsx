import React from 'react';

export const PALETTE_COLORS = [
  { hex: '#6DB8FF', name: 'Sky Blue', label: 'Sky Blue' },
  { hex: '#A8E08A', name: 'Sage Green', label: 'Sage Green' },
  { hex: '#FFC66B', name: 'Warm Amber', label: 'Warm Amber' },
  { hex: '#B79CFF', name: 'Soft Lavender', label: 'Soft Lavender' },
  { hex: '#FF9DC0', name: 'Blush Pink', label: 'Blush Pink' },
  { hex: '#5FD6C8', name: 'Bright Teal', label: 'Bright Teal' },
];

export const PRESET_AVATAR_KEYS = [
  'owl',
  'fox',
  'lion',
  'panda',
  'tiger',
  'dolphin',
  'atom',
  'rocket',
  'brain',
  'compass',
  'star',
  'sprout',
] as const;

export type PresetKey = (typeof PRESET_AVATAR_KEYS)[number];

export const PRESET_AVATAR_INFO: Record<PresetKey, { name: string; description: string }> = {
  owl: { name: 'Wise Owl', description: 'Patient, methodical and sharp' },
  fox: { name: 'Clever Fox', description: 'Quick-thinking problem solver' },
  lion: { name: 'Brave Lion', description: 'Bold and confident in tests' },
  panda: { name: 'Zen Panda', description: 'Calm and steady focus' },
  tiger: { name: 'Dynamic Tiger', description: 'Energetic and determined' },
  dolphin: { name: 'Swift Dolphin', description: 'Agile learner navigating concepts' },
  atom: { name: 'Quantum Atom', description: 'Science and inquiry lover' },
  rocket: { name: 'Study Rocket', description: 'Aiming for the stars' },
  brain: { name: 'Active Mind', description: 'Deep conceptual thinker' },
  compass: { name: 'True Compass', description: 'Always on track toward goals' },
  star: { name: 'Bright Star', description: 'Consistent high achiever' },
  sprout: { name: 'Growing Sprout', description: 'Continuous growth every day' },
};

export const STUDY_EMOJIS = [
  // Books & Writing (10)
  '📚', '📖', '📝', '✏️', '✒️', '📜', '📑', '🔖', '📓', '🗒️',
  // Science & Math (10)
  '🔬', '🔭', '🧪', '🧫', '📐', '📏', '🧭', '💡', '🧠', '⚙️',
  // Focus & Time (8)
  '🎯', '⚡', '⏱️', '⏰', '⏳', '💻', '🖥️', '📊',
  // Achievement & Goals (8)
  '🌟', '✨', '🚀', '📈', '🗓️', '🏆', '🥇', '🎓',
  // Nature & Energy (12)
  '🌱', '🌲', '🪐', '☀️', '🌙', '🦉', '🦊', '🦁', '🐼', '🐯', '🐬', '☕',
];

export const PresetSvg: React.FC<{ name: string; className?: string }> = ({ name, className = 'w-full h-full' }) => {
  switch (name) {
    case 'owl':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Owl Body */}
          <ellipse cx="32" cy="36" rx="20" ry="22" fill="#2C232B" />
          <ellipse cx="32" cy="38" rx="14" ry="16" fill="#F7F1F3" />
          {/* Owl Ear Tufts */}
          <polygon points="16,18 22,28 14,30" fill="#2C232B" />
          <polygon points="48,18 42,28 50,30" fill="#2C232B" />
          {/* Spectacles / Eye Rings */}
          <circle cx="24" cy="30" r="8" fill="#FFF" stroke="#FFC66B" strokeWidth="2.5" />
          <circle cx="40" cy="30" r="8" fill="#FFF" stroke="#FFC66B" strokeWidth="2.5" />
          <line x1="30" y1="30" x2="34" y2="30" stroke="#FFC66B" strokeWidth="2" />
          {/* Pupils */}
          <circle cx="25" cy="30" r="3.5" fill="#1A1A1A" />
          <circle cx="39" cy="30" r="3.5" fill="#1A1A1A" />
          <circle cx="26" cy="29" r="1.2" fill="#FFF" />
          <circle cx="40" cy="29" r="1.2" fill="#FFF" />
          {/* Beak */}
          <polygon points="32,34 29,38 35,38" fill="#FF9DC0" />
        </svg>
      );
    case 'fox':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Fox Ears */}
          <polygon points="14,14 28,26 12,30" fill="#E26D3C" />
          <polygon points="16,18 24,26 14,28" fill="#FFF" />
          <polygon points="50,14 36,26 52,30" fill="#E26D3C" />
          <polygon points="48,18 40,26 50,28" fill="#FFF" />
          {/* Head */}
          <polygon points="12,28 52,28 32,52" fill="#E26D3C" />
          {/* White Cheeks */}
          <polygon points="12,28 26,38 32,52 20,44" fill="#FFF" />
          <polygon points="52,28 38,38 32,52 44,44" fill="#FFF" />
          {/* Eyes */}
          <circle cx="24" cy="34" r="2.5" fill="#1A1A1A" />
          <circle cx="40" cy="34" r="2.5" fill="#1A1A1A" />
          {/* Nose */}
          <circle cx="32" cy="50" r="3" fill="#1A1A1A" />
        </svg>
      );
    case 'lion':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Mane */}
          <circle cx="32" cy="32" r="24" fill="#EAA73B" />
          {/* Ears */}
          <circle cx="18" cy="20" r="6" fill="#F4CD75" />
          <circle cx="46" cy="20" r="6" fill="#F4CD75" />
          {/* Face */}
          <circle cx="32" cy="34" r="17" fill="#FCE5A4" />
          {/* Snout */}
          <ellipse cx="32" cy="40" rx="8" ry="6" fill="#FFF" />
          <polygon points="32,37 29,34 35,34" fill="#915220" />
          {/* Eyes */}
          <circle cx="26" cy="32" r="2.5" fill="#1A1A1A" />
          <circle cx="38" cy="32" r="2.5" fill="#1A1A1A" />
        </svg>
      );
    case 'panda':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Ears */}
          <circle cx="18" cy="18" r="7" fill="#241B1D" />
          <circle cx="46" cy="18" r="7" fill="#241B1D" />
          {/* Head */}
          <circle cx="32" cy="35" r="20" fill="#FFFFFF" stroke="#E0D5D8" strokeWidth="1" />
          {/* Eye Patches */}
          <ellipse cx="23" cy="33" rx="5" ry="6" transform="rotate(-15 23 33)" fill="#241B1D" />
          <ellipse cx="41" cy="33" rx="5" ry="6" transform="rotate(15 41 33)" fill="#241B1D" />
          <circle cx="23" cy="33" r="2" fill="#FFF" />
          <circle cx="41" cy="33" r="2" fill="#FFF" />
          {/* Nose */}
          <ellipse cx="32" cy="42" rx="3.5" ry="2.5" fill="#241B1D" />
        </svg>
      );
    case 'tiger':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Ears */}
          <circle cx="16" cy="18" r="6" fill="#E87834" />
          <circle cx="16" cy="18" r="3" fill="#FFF" />
          <circle cx="48" cy="18" r="6" fill="#E87834" />
          <circle cx="48" cy="18" r="3" fill="#FFF" />
          {/* Head */}
          <circle cx="32" cy="35" r="20" fill="#E87834" />
          {/* Stripes */}
          <polygon points="32,16 30,22 34,22" fill="#241B1D" />
          <polygon points="26,17 25,23 29,22" fill="#241B1D" />
          <polygon points="38,17 39,23 35,22" fill="#241B1D" />
          <polygon points="13,32 19,34 14,37" fill="#241B1D" />
          <polygon points="51,32 45,34 50,37" fill="#241B1D" />
          {/* Muzzle */}
          <ellipse cx="32" cy="43" rx="8" ry="6" fill="#FFF" />
          <polygon points="32,40 29,37 35,37" fill="#241B1D" />
          {/* Eyes */}
          <circle cx="24" cy="33" r="2.5" fill="#1A1A1A" />
          <circle cx="40" cy="33" r="2.5" fill="#1A1A1A" />
        </svg>
      );
    case 'dolphin':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Dolphin Body */}
          <path d="M12 40 C 18 20, 42 16, 52 30 C 50 36, 40 46, 26 44 C 18 43, 14 41, 12 40 Z" fill="#4B9FE1" />
          {/* Dorsal Fin */}
          <path d="M30 22 C 34 14, 38 16, 40 21 Z" fill="#3B8FD1" />
          {/* Belly */}
          <path d="M18 41 C 24 35, 38 35, 46 36 C 40 43, 28 44, 18 41 Z" fill="#E1F0FD" />
          {/* Eye */}
          <circle cx="46" cy="30" r="2" fill="#1A1A1A" />
          <circle cx="46.5" cy="29.5" r="0.7" fill="#FFF" />
        </svg>
      );
    case 'atom':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Orbital Rings */}
          <ellipse cx="32" cy="32" rx="22" ry="8" stroke="#4886D6" strokeWidth="2.5" transform="rotate(0 32 32)" />
          <ellipse cx="32" cy="32" rx="22" ry="8" stroke="#7A5BE2" strokeWidth="2.5" transform="rotate(60 32 32)" />
          <ellipse cx="32" cy="32" rx="22" ry="8" stroke="#E2568D" strokeWidth="2.5" transform="rotate(120 32 32)" />
          {/* Nucleus */}
          <circle cx="32" cy="32" r="5" fill="#FFC66B" />
          <circle cx="30" cy="30" r="1.5" fill="#FFF" />
          {/* Electrons */}
          <circle cx="54" cy="32" r="2.5" fill="#4886D6" />
          <circle cx="21" cy="13" r="2.5" fill="#7A5BE2" />
          <circle cx="21" cy="51" r="2.5" fill="#E2568D" />
        </svg>
      );
    case 'rocket':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Fins */}
          <path d="M22 36 L14 46 L24 44 Z" fill="#E24A6F" />
          <path d="M42 36 L50 46 L40 44 Z" fill="#E24A6F" />
          {/* Rocket Body */}
          <path d="M32 12 C 26 22, 24 34, 24 44 L40 44 C 40 34, 38 22, 32 12 Z" fill="#F4F6F9" stroke="#CCD2DB" strokeWidth="1" />
          <path d="M32 12 C 29 17, 27 22, 26 25 L38 25 C 37 22, 35 17, 32 12 Z" fill="#E24A6F" />
          {/* Porthole */}
          <circle cx="32" cy="32" r="4.5" fill="#4B9FE1" stroke="#CCD2DB" strokeWidth="1.5" />
          <circle cx="33.5" cy="30.5" r="1.5" fill="#FFF" />
          {/* Flame */}
          <polygon points="28,44 32,56 36,44" fill="#FFC66B" />
          <polygon points="30,44 32,51 34,44" fill="#FF7B42" />
        </svg>
      );
    case 'brain':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Left Hemisphere */}
          <path d="M30 16 C 22 16, 16 22, 16 30 C 16 34, 18 38, 20 40 C 18 44, 22 48, 26 48 C 28 48, 30 46, 30 44 Z" fill="#FF9DC0" />
          {/* Right Hemisphere */}
          <path d="M34 16 C 42 16, 48 22, 48 30 C 48 34, 46 38, 44 40 C 46 44, 42 48, 38 48 C 36 48, 34 46, 34 44 Z" fill="#FFBBD3" />
          {/* Synapse Lines */}
          <path d="M22 28 Q26 30 26 36 Q22 40 26 44" stroke="#9A3860" strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M42 28 Q38 30 38 36 Q42 40 38 44" stroke="#9A3860" strokeWidth="2" strokeLinecap="round" fill="none" />
          {/* Center Dividing Gap */}
          <line x1="32" y1="16" x2="32" y2="48" stroke="#9A3860" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'compass':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Outer Ring */}
          <circle cx="32" cy="32" r="22" stroke="#2C232B" strokeWidth="3" fill="#FFF" />
          <circle cx="32" cy="32" r="18" stroke="#E0D5D8" strokeWidth="1" fill="#F7F1F3" />
          {/* Dial Markers */}
          <line x1="32" y1="15" x2="32" y2="18" stroke="#2C232B" strokeWidth="2" />
          <line x1="32" y1="46" x2="32" y2="49" stroke="#2C232B" strokeWidth="2" />
          <line x1="15" y1="32" x2="18" y2="32" stroke="#2C232B" strokeWidth="2" />
          <line x1="46" y1="32" x2="49" y2="32" stroke="#2C232B" strokeWidth="2" />
          {/* Needle North (Red) & South (Blue) */}
          <polygon points="32,32 29,32 32,19" fill="#E24A6F" />
          <polygon points="32,32 35,32 32,19" fill="#F07190" />
          <polygon points="32,32 29,32 32,45" fill="#4B9FE1" />
          <polygon points="32,32 35,32 32,45" fill="#7BBDF5" />
          {/* Pivot */}
          <circle cx="32" cy="32" r="2.5" fill="#2C232B" />
        </svg>
      );
    case 'star':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Geometric Faceted Star */}
          <polygon points="32,12 37,25 51,26 40,36 43,50 32,43 21,50 24,36 13,26 27,25" fill="#FFC66B" />
          {/* Shading facets for 3D gem look */}
          <polygon points="32,12 32,43 37,25" fill="#FFD98E" />
          <polygon points="51,26 32,43 40,36" fill="#F0A83A" />
          <polygon points="43,50 32,43 32,43" fill="#E59522" />
          <polygon points="21,50 32,43 24,36" fill="#F0A83A" />
          <polygon points="13,26 32,43 27,25" fill="#FFD98E" />
          <circle cx="32" cy="28" r="3" fill="#FFF" opacity="0.6" />
        </svg>
      );
    case 'sprout':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          {/* Pot */}
          <polygon points="24,42 40,42 38,54 26,54" fill="#C87A54" />
          <rect x="22" y="39" width="20" height="4" rx="2" fill="#B36540" />
          {/* Stem */}
          <path d="M32 40 Q32 28 32 24" stroke="#489953" strokeWidth="3" strokeLinecap="round" />
          {/* Left Leaf */}
          <path d="M32 30 C 22 28, 20 20, 26 18 C 32 20, 32 28, 32 30 Z" fill="#A8E08A" />
          {/* Right Leaf */}
          <path d="M32 26 C 42 24, 44 16, 38 14 C 32 16, 32 24, 32 26 Z" fill="#67BF76" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
          <circle cx="32" cy="32" r="22" fill="#6DB8FF" />
          <text x="32" y="39" textAnchor="middle" fill="#FFF" fontSize="20" fontWeight="bold">
            {name.charAt(0).toUpperCase()}
          </text>
        </svg>
      );
  }
};

