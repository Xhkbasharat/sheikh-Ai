import React, { useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Mic,
  Moon,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { THEME_PRESETS, WALLPAPER_PRESETS } from '../config/themes';
import { useTheme } from '../contexts/ThemeContext';
import { audioService } from '../services/audio';
import type { UserConfig } from '../types/database';

interface AppearanceStudioViewProps {
  onConfigPatch?: (patch: Partial<UserConfig>) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

const ACCENT_SWATCHES = [
  '#38BDF8',
  '#00E5FF',
  '#10B981',
  '#A855F7',
  '#2DD4BF',
  '#60A5FA',
  '#F43F5E',
  '#F59E0B',
];

const VOICE_COMMAND_EXAMPLES = [
  'Sheikh, activate electric blue theme.',
  'Switch to luxury black.',
  'Make the interface holographic.',
  'Switch to light mode with minimal professional theme.',
  'Return to default appearance.',
];

export const AppearanceStudioView: React.FC<AppearanceStudioViewProps> = ({
  onConfigPatch,
  onNotify,
}) => {
  const {
    appearance,
    setAppearance,
    setThemePreset,
    setThemeMode,
    resetAppearance,
    applyVoiceAppearanceDirective,
  } = useTheme();

  const [voiceCmdInput, setVoiceCmdInput] = useState('');
  const [customUrlInput, setCustomUrlInput] = useState(appearance.customWallpaperUrl || '');
  const [wallpaperImgError, setWallpaperImgError] = useState(false);

  const handleVoiceCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = voiceCmdInput.trim();
    if (!trimmed) return;
    const result = applyVoiceAppearanceDirective(trimmed, onConfigPatch);
    if (result.matched) {
      audioService.playSuccess();
      onNotify?.('Appearance Command Applied', result.summary || 'Interface updated.', 'success');
      setVoiceCmdInput('');
    } else {
      audioService.playAlert();
      onNotify?.(
        'Unrecognized Appearance Command',
        'Try phrases like "Sheikh, activate electric blue theme" or "Return to default appearance".',
        'info'
      );
    }
  };

  const handleWallpaperUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify?.('Wallpaper File Too Large', 'Please choose an image under 2 MB for synced storage.', 'alert');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setWallpaperImgError(false);
        setCustomUrlInput('');
        setAppearance({ customWallpaperUrl: reader.result, wallpaperId: 'custom' });
        audioService.playSuccess();
        onNotify?.('Custom Wallpaper Applied', 'Your uploaded backdrop is active and synced.', 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const applyCustomUrl = () => {
    const clean = customUrlInput.trim();
    if (!clean) {
      setAppearance({ customWallpaperUrl: '', wallpaperId: 'orbital_mesh' });
      return;
    }
    if (!/^https?:\/\//i.test(clean) && !clean.startsWith('data:image/')) {
      onNotify?.('Invalid Image URL', 'Provide an https:// image URL or upload a local image.', 'alert');
      return;
    }
    setWallpaperImgError(false);
    setAppearance({ customWallpaperUrl: clean, wallpaperId: 'custom' });
    audioService.playSuccess();
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="titanium-panel rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)]">
            <Palette size={22} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[var(--sheikh-text-strong)]">
              Dynamic Appearance & Theme Studio
            </h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] mt-1 max-w-2xl">
              Switch instantaneously between 8 precision visual themes, Light & Dark modes, custom wallpapers, and glassmorphism telemetry — persisted across sessions and devices.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Light / Dark Segmented Toggle */}
          <div className="inline-flex p-1 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
            <button
              type="button"
              onClick={() => {
                audioService.playClick();
                setThemeMode('dark');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                appearance.mode === 'dark'
                  ? 'bg-[var(--sheikh-accent)] text-slate-950 font-semibold'
                  : 'text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)]'
              }`}
            >
              <Moon size={13} />
              <span>Dark Mode</span>
            </button>
            <button
              type="button"
              onClick={() => {
                audioService.playClick();
                setThemeMode('light');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                appearance.mode === 'light'
                  ? 'bg-[var(--sheikh-accent)] text-slate-950 font-semibold'
                  : 'text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)]'
              }`}
            >
              <Sun size={13} />
              <span>Light Mode</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              audioService.playClick();
              resetAppearance();
              setCustomUrlInput('');
              onNotify?.('Default Appearance Restored', 'Reset to Luxury Black Titanium (Dark Mode).', 'info');
            }}
            className="px-3.5 py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/50 text-xs font-medium text-[var(--sheikh-text)] flex items-center gap-1.5"
          >
            <RotateCcw size={13} />
            <span>Reset to Default</span>
          </button>
        </div>
      </div>

      {/* 8 Curated Dynamic Themes */}
      <div className="titanium-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--sheikh-border)] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
              8 Intelligence Interface Themes
            </h3>
            <p className="text-[11px] text-[var(--sheikh-text-muted)]">
              Default: Luxury Black Titanium · Supports full Dark & Light polarities
            </p>
          </div>
          <span className="text-xs font-mono text-[var(--sheikh-accent)]">
            {THEME_PRESETS.find((t) => t.id === appearance.themePreset)?.name}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {THEME_PRESETS.map((preset) => {
            const active = appearance.themePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  audioService.playClick();
                  setThemePreset(preset.id);
                }}
                className={`group text-left rounded-xl border overflow-hidden transition-all ${
                  active
                    ? 'border-[var(--sheikh-accent)] ring-1 ring-[var(--sheikh-accent)]/40'
                    : 'border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/45'
                } bg-[var(--sheikh-surface-solid)]`}
              >
                <div
                  className="h-20 w-full relative flex items-end justify-between p-3"
                  style={{ background: preset.swatchGradient }}
                >
                  <span className="text-[10px] font-mono text-white/90 uppercase tracking-wider drop-shadow">
                    {preset.id === 'luxury_black_titanium' ? 'DEFAULT' : 'PRESET'}
                  </span>
                  {active && (
                    <span className="w-6 h-6 rounded-full bg-white text-slate-950 flex items-center justify-center shadow">
                      <Check size={13} />
                    </span>
                  )}
                </div>
                <div className="p-3.5 space-y-1">
                  <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">
                    {preset.name}
                  </div>
                  <p className="text-[11px] text-[var(--sheikh-text-muted)] leading-snug line-clamp-2">
                    {preset.tagline}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Accent Color, Brightness, Visual Intensity, Animated Backdrop & Glassmorphism */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="titanium-panel rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2 pb-2.5 border-b border-[var(--sheikh-border)]">
            <Sliders size={16} className="text-[var(--sheikh-accent)]" />
            <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
              Luminance, Accent & Surface Controls
            </h3>
          </div>

          {/* Custom Accent Color */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[var(--sheikh-text)]">
              <span className="font-medium">Primary Accent Color</span>
              <span className="font-mono text-[var(--sheikh-accent)] uppercase">{appearance.accentColor}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => {
                    audioService.playClick();
                    setAppearance({ accentColor: hex });
                  }}
                  className={`w-7 h-7 rounded-lg border transition-transform hover:scale-105 ${
                    appearance.accentColor.toLowerCase() === hex.toLowerCase()
                      ? 'border-white ring-2 ring-[var(--sheikh-accent)]'
                      : 'border-[var(--sheikh-border)]'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={`Use accent ${hex}`}
                />
              ))}
              <label className="flex items-center gap-2 ml-2 text-xs text-[var(--sheikh-text-muted)] cursor-pointer">
                <input
                  type="color"
                  value={appearance.accentColor}
                  onChange={(e) => setAppearance({ accentColor: e.target.value })}
                  className="w-8 h-7 rounded border border-[var(--sheikh-border)] bg-transparent cursor-pointer"
                />
                <span>Custom Hex</span>
              </label>
            </div>
          </div>

          {/* Background Brightness */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--sheikh-text)]">
              <span>Backdrop Brightness</span>
              <span className="font-mono text-[var(--sheikh-accent)] tabular-nums">
                {appearance.brightness}%
              </span>
            </div>
            <input
              type="range"
              min="70"
              max="115"
              step="5"
              value={appearance.brightness}
              onChange={(e) => setAppearance({ brightness: parseInt(e.target.value, 10) })}
              className="w-full accent-[var(--sheikh-accent)] cursor-pointer"
            />
          </div>

          {/* Visual Intensity / Glow */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--sheikh-text)]">
              <span>Visual Glow & Ambient Intensity</span>
              <span className="font-mono text-[var(--sheikh-accent)] tabular-nums">
                {appearance.visualIntensity}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={appearance.visualIntensity}
              onChange={(e) => setAppearance({ visualIntensity: parseInt(e.target.value, 10) })}
              className="w-full accent-[var(--sheikh-accent)] cursor-pointer"
            />
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <label className="p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-[var(--sheikh-text-strong)]">Animated Background</div>
                <div className="text-[11px] text-[var(--sheikh-text-muted)]">Subtle orbital atmospheric drift</div>
              </div>
              <input
                type="checkbox"
                checked={appearance.animatedBackground}
                onChange={(e) => setAppearance({ animatedBackground: e.target.checked })}
                className="w-4 h-4 accent-[var(--sheikh-accent)] rounded cursor-pointer"
              />
            </label>

            <label className="p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-[var(--sheikh-text-strong)]">Glassmorphism Depth</div>
                <div className="text-[11px] text-[var(--sheikh-text-muted)]">Translucent backdrop blur panels</div>
              </div>
              <input
                type="checkbox"
                checked={appearance.glassmorphism}
                onChange={(e) => setAppearance({ glassmorphism: e.target.checked })}
                className="w-4 h-4 accent-[var(--sheikh-accent)] rounded cursor-pointer"
              />
            </label>

            <label className="p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-[var(--sheikh-text-strong)]">Reduced Motion</div>
                <div className="text-[11px] text-[var(--sheikh-text-muted)]">Minimize UI transitions for accessibility</div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(appearance.reducedMotion)}
                onChange={(e) => setAppearance({ reducedMotion: e.target.checked })}
                className="w-4 h-4 accent-[var(--sheikh-accent)] rounded cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Wallpapers & Custom Backdrops */}
        <div className="titanium-panel rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2 pb-2.5 border-b border-[var(--sheikh-border)]">
            <ImageIcon size={16} className="text-[var(--sheikh-accent)]" />
            <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
              Backdrop Wallpapers & Custom Media
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {WALLPAPER_PRESETS.map((wp) => {
              const selected = !appearance.customWallpaperUrl && appearance.wallpaperId === wp.id;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => {
                    audioService.playClick();
                    setCustomUrlInput('');
                    setWallpaperImgError(false);
                    setAppearance({ wallpaperId: wp.id, customWallpaperUrl: '' });
                  }}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    selected
                      ? 'border-[var(--sheikh-accent)] bg-[var(--sheikh-accent)]/12'
                      : 'border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] hover:border-[var(--sheikh-accent)]/40'
                  }`}
                >
                  <div
                    className="h-10 rounded-lg border border-[var(--sheikh-border)] mb-2"
                    style={{
                      backgroundColor: appearance.mode === 'dark' ? '#070A12' : '#EDF2F7',
                      backgroundImage: wp.cssBackground !== 'none' ? wp.cssBackground : undefined,
                    }}
                  />
                  <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{wp.name}</div>
                  <div className="text-[10px] text-[var(--sheikh-text-muted)] mt-0.5">{wp.description}</div>
                </button>
              );
            })}
          </div>

          {/* Custom Wallpaper URL + Upload */}
          <div className="space-y-2.5 pt-2 border-t border-[var(--sheikh-border)]">
            <label className="text-xs font-medium text-[var(--sheikh-text-strong)] block">
              Custom Wallpaper Image URL or Local Upload
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                value={customUrlInput}
                onChange={(e) => setCustomUrlInput(e.target.value)}
                placeholder="https://images.unsplash.com/..."
                className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-xl px-3 py-2 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
              />
              <button
                type="button"
                onClick={applyCustomUrl}
                className="px-3.5 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs shrink-0"
              >
                Apply URL
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="px-3.5 py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/45 text-xs text-[var(--sheikh-text)] flex items-center gap-1.5 cursor-pointer">
                <Upload size={13} className="text-[var(--sheikh-accent)]" />
                <span>Upload Image (&lt; 2 MB)</span>
                <input type="file" accept="image/*" onChange={handleWallpaperUpload} className="hidden" />
              </label>

              {appearance.customWallpaperUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomUrlInput('');
                    setWallpaperImgError(false);
                    setAppearance({ customWallpaperUrl: '', wallpaperId: 'orbital_mesh' });
                  }}
                  className="text-xs font-mono text-rose-400 hover:underline"
                >
                  Remove Custom Wallpaper
                </button>
              )}
            </div>

            {appearance.customWallpaperUrl && !wallpaperImgError && (
              <div className="rounded-xl overflow-hidden border border-[var(--sheikh-border)] h-24 relative">
                <img
                  src={appearance.customWallpaperUrl}
                  alt="Active custom wallpaper preview"
                  referrerPolicy="no-referrer"
                  onError={() => setWallpaperImgError(true)}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            {wallpaperImgError && (
              <div className="text-[11px] text-amber-400">
                External wallpaper image could not be loaded cleanly. Try another HTTPS image or upload a local file.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Voice Appearance Command Engine */}
      <div className="titanium-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Mic size={16} className="text-[var(--sheikh-accent)]" />
          <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
            Voice & Chat Appearance Directives
          </h3>
        </div>
        <p className="text-xs text-[var(--sheikh-text-muted)]">
          Speak or type natural appearance commands anywhere in SHEIKH AI — or test them directly here:
        </p>

        <form onSubmit={handleVoiceCommandSubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={voiceCmdInput}
            onChange={(e) => setVoiceCmdInput(e.target.value)}
            placeholder='Try: "Sheikh, activate electric blue theme."'
            className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
          />
          <button
            type="submit"
            disabled={!voiceCmdInput.trim()}
            className="px-4 py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Sparkles size={14} />
            <span>Execute Theme Command</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {VOICE_COMMAND_EXAMPLES.map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => {
                const res = applyVoiceAppearanceDirective(cmd, onConfigPatch);
                if (res.matched) {
                  audioService.playSuccess();
                  onNotify?.('Appearance Command Applied', res.summary || cmd, 'success');
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/50 text-[11px] font-mono text-[var(--sheikh-text)]"
            >
              {cmd}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
