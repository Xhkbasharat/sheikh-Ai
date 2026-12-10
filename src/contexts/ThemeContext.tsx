import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_APPEARANCE_SETTINGS,
  getThemePresetMeta,
  parseVoiceAppearanceCommand,
} from '../config/themes';
import { auth } from '../lib/firebase';
import { db } from '../services/storage';
import { syncClient } from '../services/syncClient';
import type {
  AppearanceSettings,
  ThemeMode,
  ThemePresetId,
  UserConfig,
} from '../types/database';

interface ThemeContextValue {
  appearance: AppearanceSettings;
  setAppearance: (partial: Partial<AppearanceSettings>) => void;
  setThemePreset: (preset: ThemePresetId) => void;
  setThemeMode: (mode: ThemeMode) => void;
  toggleThemeMode: () => void;
  resetAppearance: () => void;
  applyVoiceAppearanceDirective: (
    text: string,
    onConfigPatch?: (patch: Partial<UserConfig>) => void
  ) => { matched: boolean; summary?: string };
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function hexToRgbTuple(hex: string): string | null {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [appearance, setAppearanceState] = useState<AppearanceSettings>(() => {
    const cfg = db.getUserConfig();
    return {
      ...DEFAULT_APPEARANCE_SETTINGS,
      ...(cfg.appearance || {}),
    };
  });
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const schedulePrefsSync = useCallback((updatedCfg: UserConfig) => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = setTimeout(async () => {
      try {
        const user = auth.currentUser;
        if (!user) return;
        const token = await user.getIdToken();
        if (!token) return;
        await syncClient.pushDelta(token, {
          preferences: updatedCfg as unknown as Record<string, unknown>,
        });
      } catch {
        // Non-fatal background sync error
      }
    }, 650);
  }, []);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  // Sync DOM attributes, .dark class, and custom CSS variables (including Master Control visual controls)
  useEffect(() => {
    const root = document.documentElement;
    const isDark = appearance.mode === 'dark';
    const cfg = db.getUserConfig();
    const mcVisual = cfg.masterControl?.visual;

    root.classList.toggle('dark', isDark);
    root.setAttribute('data-theme-mode', appearance.mode);
    root.setAttribute('data-sheikh-theme', appearance.themePreset);
    root.setAttribute('data-glass', appearance.glassmorphism ? 'true' : 'false');
    root.setAttribute('data-reduced-motion', appearance.reducedMotion || mcVisual?.reducedMotion ? 'true' : 'false');
    root.setAttribute('data-button-glow', mcVisual?.buttonGlow || 'standard');
    root.setAttribute('data-panel-style', mcVisual?.panelStyle || 'titanium_glass');
    root.setAttribute('data-sidebar-style', mcVisual?.sidebarStyle || 'solid');
    root.setAttribute('data-holo-env', mcVisual?.holographicEnvironment || 'standard');
    root.setAttribute('data-typography-scale', mcVisual?.typographyScale || 'standard');

    const preset = getThemePresetMeta(appearance.themePreset);
    const activeAccent =
      appearance.accentColor && /^#[0-9a-fA-F]{6}$/.test(appearance.accentColor)
        ? appearance.accentColor
        : isDark
        ? preset.darkAccent
        : preset.lightAccent;

    root.style.setProperty('--sheikh-accent', activeAccent);
    const rgb = hexToRgbTuple(activeAccent);
    if (rgb) {
      root.style.setProperty('--sheikh-accent-rgb', rgb);
      const glowMult = mcVisual?.buttonGlow === 'high' ? 0.42 : mcVisual?.buttonGlow === 'subtle' ? 0.14 : 0.28;
      root.style.setProperty(
        '--sheikh-glow',
        `rgba(${rgb}, ${(Math.max(10, appearance.visualIntensity) / 100) * (isDark ? glowMult : 0.16)})`
      );
      root.style.setProperty(
        '--sheikh-btn-glow',
        mcVisual?.buttonGlow === 'high'
          ? `0 0 22px rgba(${rgb}, 0.55), inset 0 0 10px rgba(${rgb}, 0.22)`
          : mcVisual?.buttonGlow === 'subtle'
          ? `0 0 8px rgba(${rgb}, 0.15)`
          : `0 0 14px rgba(${rgb}, 0.28)`
      );
    }
    const fontScale =
      mcVisual?.typographyScale === 'compact' ? '0.94' : mcVisual?.typographyScale === 'large' ? '1.08' : '1';
    root.style.setProperty('--sheikh-font-scale', fontScale);
    root.style.setProperty('--sheikh-intensity', String(appearance.visualIntensity / 100));
    root.style.setProperty('--sheikh-brightness', String((appearance.brightness || 100) / 100));

    // Update theme-color meta tag
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#06080D' : '#F4F6FA');
    }
  }, [appearance]);

  // Listen to storage / sync / Master Control updates if config changes externally
  useEffect(() => {
    const refreshFromStorage = () => {
      const cfg = db.getUserConfig();
      const mcVisual = cfg.masterControl?.visual;
      if (cfg.appearance || mcVisual) {
        setAppearanceState((prev) => ({
          ...DEFAULT_APPEARANCE_SETTINGS,
          ...prev,
          ...(cfg.appearance || {}),
          ...(mcVisual
            ? {
                themePreset: mcVisual.themePreset,
                mode: mcVisual.mode,
                accentColor: mcVisual.accentColor,
                reducedMotion: mcVisual.reducedMotion,
              }
            : {}),
        }));
      }
    };
    window.addEventListener('sheikh-config-updated', refreshFromStorage);
    window.addEventListener('sheikh-master-control-updated', refreshFromStorage);
    return () => {
      window.removeEventListener('sheikh-config-updated', refreshFromStorage);
      window.removeEventListener('sheikh-master-control-updated', refreshFromStorage);
    };
  }, []);

  const persistAppearance = useCallback(
    (next: AppearanceSettings) => {
      const cfg = db.getUserConfig();
      const updatedCfg: UserConfig = {
        ...cfg,
        appearance: next,
      };
      db.setUserConfig(updatedCfg);
      schedulePrefsSync(updatedCfg);
    },
    [schedulePrefsSync]
  );

  const setAppearance = useCallback(
    (partial: Partial<AppearanceSettings>) => {
      setAppearanceState((prev) => {
        const next: AppearanceSettings = { ...prev, ...partial };
        persistAppearance(next);
        return next;
      });
    },
    [persistAppearance]
  );

  const setThemePreset = useCallback(
    (themePreset: ThemePresetId) => {
      setAppearanceState((prev) => {
        const presetMeta = getThemePresetMeta(themePreset);
        const accentColor = prev.mode === 'dark' ? presetMeta.darkAccent : presetMeta.lightAccent;
        const next: AppearanceSettings = {
          ...prev,
          themePreset,
          accentColor,
        };
        persistAppearance(next);
        return next;
      });
    },
    [persistAppearance]
  );

  const setThemeMode = useCallback(
    (mode: ThemeMode) => {
      setAppearanceState((prev) => {
        const presetMeta = getThemePresetMeta(prev.themePreset);
        const prevPresetDefault = prev.mode === 'dark' ? presetMeta.darkAccent : presetMeta.lightAccent;
        const nextDefault = mode === 'dark' ? presetMeta.darkAccent : presetMeta.lightAccent;
        const shouldFollowPresetAccent =
          prev.accentColor.toLowerCase() === prevPresetDefault.toLowerCase();
        const next: AppearanceSettings = {
          ...prev,
          mode,
          accentColor: shouldFollowPresetAccent ? nextDefault : prev.accentColor,
        };
        persistAppearance(next);
        return next;
      });
    },
    [persistAppearance]
  );

  const toggleThemeMode = useCallback(() => {
    setThemeMode(appearance.mode === 'dark' ? 'light' : 'dark');
  }, [appearance.mode, setThemeMode]);

  const resetAppearance = useCallback(() => {
    const next = { ...DEFAULT_APPEARANCE_SETTINGS };
    setAppearanceState(next);
    persistAppearance(next);
  }, [persistAppearance]);

  const applyVoiceAppearanceDirective = useCallback(
    (text: string, onConfigPatch?: (patch: Partial<UserConfig>) => void) => {
      const parsed = parseVoiceAppearanceCommand(text);
      if (!parsed.matched) {
        return { matched: false };
      }

      if (parsed.resetToDefault) {
        resetAppearance();
      } else {
        if (parsed.themePreset) {
          setThemePreset(parsed.themePreset);
        }
        if (parsed.mode) {
          setThemeMode(parsed.mode);
        }
        const extraPatch: Partial<AppearanceSettings> = {};
        if (parsed.accentColor) extraPatch.accentColor = parsed.accentColor;
        if (typeof parsed.visualIntensity === 'number') {
          extraPatch.visualIntensity = Math.max(20, Math.min(100, parsed.visualIntensity));
        } else if (typeof parsed.visualIntensityDelta === 'number') {
          extraPatch.visualIntensity = Math.max(
            20,
            Math.min(100, (appearance.visualIntensity || 70) + parsed.visualIntensityDelta)
          );
        }
        if (typeof parsed.reducedMotion === 'boolean') {
          extraPatch.reducedMotion = parsed.reducedMotion;
        }
        if (parsed.cinematic) {
          extraPatch.animatedBackground = true;
          extraPatch.glassmorphism = true;
        }
        if (Object.keys(extraPatch).length > 0) {
          setAppearance(extraPatch);
        }
      }

      const cfgPatch: Partial<UserConfig> = {};
      if (parsed.mood) cfgPatch.aiMood = parsed.mood;
      if (parsed.speakingStyle) cfgPatch.voiceSpeakingStyle = parsed.speakingStyle;
      if (Object.keys(cfgPatch).length > 0) {
        const cfg = db.getUserConfig();
        const merged = { ...cfg, ...cfgPatch };
        db.setUserConfig(merged);
        schedulePrefsSync(merged);
        onConfigPatch?.(cfgPatch);
      }

      return {
        matched: true,
        summary: parsed.summary || 'Appearance updated.',
      };
    },
    [appearance.visualIntensity, resetAppearance, schedulePrefsSync, setAppearance, setThemeMode, setThemePreset]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      appearance,
      setAppearance,
      setThemePreset,
      setThemeMode,
      toggleThemeMode,
      resetAppearance,
      applyVoiceAppearanceDirective,
    }),
    [
      appearance,
      setAppearance,
      setThemePreset,
      setThemeMode,
      toggleThemeMode,
      resetAppearance,
      applyVoiceAppearanceDirective,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
