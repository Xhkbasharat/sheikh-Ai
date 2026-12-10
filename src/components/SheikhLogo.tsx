import React from 'react';

interface SheikhLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl' | number;
  animated?: boolean;
  showText?: boolean;
  showTagline?: boolean;
  className?: string;
}

export const SheikhLogo: React.FC<SheikhLogoProps> = ({
  size = 'md',
  animated = false,
  showText = true,
  showTagline = true,
  className = '',
}) => {
  let pixelSize = 40;
  if (typeof size === 'number') {
    pixelSize = size;
  } else {
    switch (size) {
      case 'sm':
        pixelSize = 28;
        break;
      case 'md':
        pixelSize = 40;
        break;
      case 'lg':
        pixelSize = 56;
        break;
      case 'xl':
        pixelSize = 84;
        break;
    }
  }

  return (
    <div className={`flex items-center gap-3 select-none ${className}`}>
      <div
        className="relative flex items-center justify-center shrink-0"
        style={{ width: pixelSize, height: pixelSize }}
      >
        {animated && (
          <div className="absolute inset-0 rounded-full bg-cyan-500/20 blur-md animate-pulse pointer-events-none" />
        )}

        <svg
          viewBox="0 0 100 104"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full drop-shadow-[0_0_14px_rgba(0,229,255,0.42)]"
        >
          <defs>
            <linearGradient id="sheikh-electric-cyan" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="50%" stopColor="#00E5FF" />
              <stop offset="100%" stopColor="#0284C7" />
            </linearGradient>

            <linearGradient id="sheikh-platinum" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="35%" stopColor="#E2E8F0" />
              <stop offset="70%" stopColor="#94A3B8" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>

            <linearGradient id="sheikh-titanium-dark" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#1E293B" />
              <stop offset="100%" stopColor="#070B14" />
            </linearGradient>

            <filter id="coreGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Royal Sovereign Geometric Crown Crest */}
          <path
            d="M 27 21 L 24 8 L 38 15 L 50 3 L 62 15 L 76 8 L 73 21 Z"
            fill="url(#sheikh-titanium-dark)"
            stroke="url(#sheikh-platinum)"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="3" r="2.2" fill="#00E5FF" filter="url(#coreGlow)" />
          <circle cx="24" cy="8" r="1.6" fill="#38BDF8" />
          <circle cx="76" cy="8" r="1.6" fill="#38BDF8" />
          <line x1="33" y1="18" x2="67" y2="18" stroke="url(#sheikh-electric-cyan)" strokeWidth="1.2" opacity="0.85" />

          {/* Hexagonal Titanium Shield Outline */}
          <polygon
            points="50,20 89,37 89,77 50,99 11,77 11,37"
            fill="url(#sheikh-titanium-dark)"
            stroke="url(#sheikh-platinum)"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />

          {/* Inner Holographic Ring */}
          <polygon
            points="50,26 83,41 83,73 50,93 17,73 17,41"
            fill="none"
            stroke="rgba(56, 189, 248, 0.32)"
            strokeWidth="1"
            strokeDasharray="4 3"
          />

          {/* Futuristic S Core Emblem */}
          <path
            d="M 65 38 L 36 38 L 30 47 L 46 47 L 65 47 L 70 54 L 54 61 L 34 61"
            fill="none"
            stroke="url(#sheikh-electric-cyan)"
            strokeWidth="4.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#coreGlow)"
          />
          <path
            d="M 62 47 L 38 71"
            fill="none"
            stroke="url(#sheikh-platinum)"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M 66 57 L 46 57 L 30 64 L 35 71 L 54 71 L 70 71 L 64 80 L 35 80"
            fill="none"
            stroke="url(#sheikh-electric-cyan)"
            strokeWidth="4.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#coreGlow)"
          />

          {/* Singularity Node */}
          <circle cx="50" cy="59" r="2.6" fill="#FFFFFF" />
          <circle cx="50" cy="59" r="4.8" stroke="#00E5FF" strokeWidth="1" fill="none" opacity="0.8" />
        </svg>
      </div>

      {showText && (
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-['Orbitron',sans-serif] tracking-[0.18em] font-extrabold text-[var(--sheikh-text-strong)] text-base leading-none">
              SHEIKH
            </span>
            <span className="font-['Orbitron',sans-serif] tracking-[0.14em] font-bold text-[var(--sheikh-accent)] text-xs md:text-sm leading-none drop-shadow-[0_0_8px_rgba(0,229,255,0.5)]">
              AI
            </span>
          </div>
          {showTagline && (
            <span className="text-[8.5px] uppercase tracking-[0.14em] text-[var(--sheikh-text-muted)] font-mono mt-1 leading-tight truncate">
              Beyond Assistance. Into Intelligence.
            </span>
          )}
        </div>
      )}
    </div>
  );
};
