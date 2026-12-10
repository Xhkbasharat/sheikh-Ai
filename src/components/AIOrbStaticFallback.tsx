import React from 'react';
import type { AIExpressionMood, AIOrbState } from '../types/database';

interface AIOrbStaticFallbackProps {
  size: number;
  state: AIOrbState;
  mood: AIExpressionMood;
  accentHex?: string;
}

export const AIOrbStaticFallback: React.FC<AIOrbStaticFallbackProps> = ({
  size,
  state,
  mood,
  accentHex = '#38BDF8',
}) => {
  const isHappy = state === 'happy' || state === 'excited' || state === 'celebrating' || mood === 'happy' || mood === 'excited' || mood === 'celebratory' || mood === 'playful';
  const isSerious = state === 'serious' || mood === 'serious' || mood === 'concerned';
  const isSleeping = state === 'sleeping';
  const isDisconnected = state === 'disconnected' || state === 'error';
  const eyeColor = state === 'error' ? '#F43F5E' : isDisconnected ? '#F59E0B' : isSleeping ? '#60A5FA' : accentHex;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 280 280"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={`SHEIKH AI 3D Assistant Avatar (${state}, ${mood})`}
      className="select-none"
    >
      <defs>
        <radialGradient id="sheikhOrbGlow" cx="50%" cy="46%" r="48%">
          <stop offset="0%" stopColor={eyeColor} stopOpacity="0.28" />
          <stop offset="68%" stopColor={eyeColor} stopOpacity="0.1" />
          <stop offset="100%" stopColor={eyeColor} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sheikhTitanium" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="55%" stopColor="#0B1120" />
          <stop offset="100%" stopColor="#050811" />
        </linearGradient>
        <linearGradient id="sheikhPlatinum" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
      </defs>

      {/* Ambient holographic orb */}
      <circle cx="140" cy="132" r="108" fill="url(#sheikhOrbGlow)" stroke={eyeColor} strokeOpacity="0.45" strokeWidth="1.6" />
      <ellipse cx="140" cy="132" rx="124" ry="44" transform="rotate(-18 140 132)" stroke={eyeColor} strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="14 8" />
      <ellipse cx="140" cy="132" rx="120" ry="38" transform="rotate(24 140 132)" stroke="#3B82F6" strokeOpacity="0.4" strokeWidth="1.2" />

      {/* Glowing Holographic Platform */}
      <ellipse cx="140" cy="240" rx="84" ry="16" fill={eyeColor} fillOpacity="0.22" stroke={eyeColor} strokeOpacity="0.7" strokeWidth="1.6" />
      <ellipse cx="140" cy="242" rx="64" ry="11" fill="#0B1120" stroke="#CBD5E1" strokeOpacity="0.5" strokeWidth="1.4" />

      {/* Character Bust */}
      <path d="M98 188C98 172 116 164 140 164C164 164 182 172 182 188L176 212H104L98 188Z" fill="url(#sheikhTitanium)" stroke="url(#sheikhPlatinum)" strokeWidth="2.5" />
      <circle cx="140" cy="188" r="7" fill={eyeColor} />

      {/* Ear Pods & Antennas */}
      <rect x="74" y="106" width="14" height="32" rx="6" fill="url(#sheikhPlatinum)" />
      <rect x="192" y="106" width="14" height="32" rx="6" fill="url(#sheikhPlatinum)" />
      <line x1="80" y1="106" x2="74" y2="82" stroke="#CBD5E1" strokeWidth="3" strokeLinecap="round" />
      <circle cx="74" cy="80" r="4.5" fill={eyeColor} />
      <line x1="200" y1="106" x2="206" y2="82" stroke="#CBD5E1" strokeWidth="3" strokeLinecap="round" />
      <circle cx="206" cy="80" r="4.5" fill={eyeColor} />

      {/* Rounded Cartoon Head */}
      <rect x="86" y="70" width="108" height="90" rx="44" fill="url(#sheikhTitanium)" stroke="url(#sheikhPlatinum)" strokeWidth="3.2" />
      <rect x="122" y="65" width="36" height="8" rx="4" fill="url(#sheikhPlatinum)" />
      <circle cx="140" cy="69" r="3" fill={eyeColor} />

      {/* Dark Recessed Visor */}
      <rect x="97" y="86" width="86" height="58" rx="26" fill="#040812" stroke="#1E293B" strokeWidth="1.5" />

      {/* Expressive Eyes */}
      {isHappy ? (
        <>
          <path d="M112 114C116 105 126 105 130 114" stroke={eyeColor} strokeWidth="5" strokeLinecap="round" />
          <path d="M150 114C154 105 164 105 168 114" stroke={eyeColor} strokeWidth="5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <rect x="112" y={isSerious ? 105 : 100} width="18" height={isSerious ? 14 : 22} rx="9" fill={eyeColor} />
          <circle cx="124" cy="107" r="3" fill="#FFFFFF" />
          <rect x="150" y={isSerious ? 105 : 100} width="18" height={isSerious ? 14 : 22} rx="9" fill={eyeColor} />
          <circle cx="162" cy="107" r="3" fill="#FFFFFF" />
        </>
      )}

      {/* Mouth / Speaking Bars */}
      {state === 'speaking' ? (
        <g fill={eyeColor}>
          <rect x="125" y="128" width="4" height="8" rx="2" />
          <rect x="132" y="124" width="4" height="14" rx="2" />
          <rect x="139" y="126" width="4" height="11" rx="2" />
          <rect x="146" y="123" width="4" height="15" rx="2" />
          <rect x="153" y="128" width="4" height="8" rx="2" />
        </g>
      ) : (
        <path
          d={isSerious ? 'M127 132H153' : 'M126 129C132 136 148 136 154 129'}
          stroke={eyeColor}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
};
