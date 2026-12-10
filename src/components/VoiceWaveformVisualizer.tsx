import React, { useEffect, useRef } from 'react';

interface VoiceWaveformVisualizerProps {
  active: boolean;
  audioLevel?: number;
  frequencyData?: Uint8Array | null;
  mode?: 'listening' | 'speaking' | 'thinking' | 'idle';
  height?: number;
  className?: string;
}

/**
 * Real-time GPU-friendly canvas waveform visualizer for Voice Controls & Audio Response Players.
 * Automatically honors reduced-motion preferences and smoothly reflects live mic/TTS frequency bins.
 */
export const VoiceWaveformVisualizer: React.FC<VoiceWaveformVisualizerProps> = ({
  active,
  audioLevel = 0,
  frequencyData = null,
  mode = 'idle',
  height = 36,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ active, audioLevel, frequencyData, mode });
  stateRef.current = { active, audioLevel, frequencyData, mode };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const barCount = 36;
    const smoothed = new Float32Array(barCount);

    const draw = () => {
      const { active: isAct, audioLevel: lvl, frequencyData: freq, mode: curMode } = stateRef.current;
      const reduced =
        typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'true';

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth || 260;
      const cssH = canvas.clientHeight || height;
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      phase += reduced ? 0.01 : isAct ? 0.12 : 0.035;
      const centerY = cssH / 2;
      const gap = 3;
      const barW = Math.max(2, (cssW - gap * (barCount - 1)) / barCount);

      const primaryColor =
        curMode === 'speaking'
          ? '#38bdf8'
          : curMode === 'listening'
          ? '#00e5ff'
          : curMode === 'thinking'
          ? '#facc15'
          : '#38bdf8';

      for (let i = 0; i < barCount; i++) {
        const distFromCenter = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
        const envelope = Math.pow(1 - distFromCenter * 0.72, 1.35);

        let target = 0.08;
        if (freq && freq.length > 4 && isAct) {
          const bin = Math.min(freq.length - 1, Math.floor((i / barCount) * (freq.length * 0.65)));
          target = Math.max(0.12, (freq[bin] / 255) * envelope);
        } else if (isAct) {
          const baseAmp = Math.max(0.28, lvl);
          const wave = Math.abs(Math.sin(phase + i * 0.34) * Math.cos(phase * 0.6 - i * 0.19));
          target = Math.min(1, (0.16 + wave * baseAmp * 0.92) * envelope);
        } else {
          const idleWave = 0.07 + Math.abs(Math.sin(phase + i * 0.28)) * 0.09;
          target = idleWave * envelope;
        }

        smoothed[i] += (target - smoothed[i]) * (reduced ? 0.12 : 0.28);
        const h = Math.max(3, smoothed[i] * (cssH - 6));
        const x = i * (barW + gap);
        const y = centerY - h / 2;

        const alpha = isAct ? 0.45 + smoothed[i] * 0.55 : 0.25 + smoothed[i] * 0.35;
        ctx.fillStyle = primaryColor;
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.beginPath();
        ctx.roundRect(x, y, barW, h, barW / 2);
        ctx.fill();
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ height }}
      className={`w-full block ${className}`}
      aria-label="Live voice audio waveform"
    />
  );
};
