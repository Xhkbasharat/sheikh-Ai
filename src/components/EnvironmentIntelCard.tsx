import React, { useCallback, useEffect, useState } from 'react';
import { CloudSun, Cpu, RefreshCw, Sparkles, Timer } from 'lucide-react';
import { EnvironmentContextDto, expansionApi } from '../services/expansionApi';
import { AIExpressionMood, ThemePresetId } from '../types/database';
import { audioService } from '../services/audio';

interface EnvironmentIntelCardProps {
  onApplyAdaptiveMode?: (recommendation: {
    themePreset: ThemePresetId;
    aiMood: AIExpressionMood;
    coreBrightness: number;
    rationale: string;
  }) => void;
}

export const EnvironmentIntelCard: React.FC<EnvironmentIntelCardProps> = ({ onApplyAdaptiveMode }) => {
  const [city, setCity] = useState('');
  const [focusIntent, setFocusIntent] = useState<'auto' | 'coding' | 'research' | 'night' | 'executive'>('auto');
  const [env, setEnv] = useState<EnvironmentContextDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadContext = useCallback(async (targetCity?: string, intent?: string) => {
    setLoading(true);
    try {
      const res = await expansionApi.getEnvironmentContext({
        city: targetCity?.trim() || undefined,
        focusIntent: intent || focusIntent,
      });
      setEnv(res);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to query environment intelligence.');
    } finally {
      setLoading(false);
    }
  }, [focusIntent]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  const handleSearchCity = (e: React.FormEvent) => {
    e.preventDefault();
    loadContext(city, focusIntent);
  };

  return (
    <div className="titanium-panel p-5 rounded-2xl border border-cyan-500/25 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[var(--sheikh-border)] pb-3">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)]">
            <CloudSun size={17} />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
              Environment &amp; Adaptive Command Intelligence
            </h3>
            <p className="text-[11px] text-[var(--sheikh-text-muted)]">
              Live Open-Meteo ambient conditions, real host telemetry, and context-aware Spaceship Bridge adaptation.
            </p>
          </div>
        </div>

        <form onSubmit={handleSearchCity} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City for live weather (e.g. Srinagar)"
            className="px-3 py-1.5 rounded-lg bg-[#07090F] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 w-56"
          />
          <select
            value={focusIntent}
            onChange={(e) => {
              const next = e.target.value as typeof focusIntent;
              setFocusIntent(next);
              loadContext(city, next);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-[#07090F] border border-slate-800 text-xs text-slate-200"
          >
            <option value="auto">Adaptive: Auto</option>
            <option value="coding">Intent: Engineering</option>
            <option value="research">Intent: Deep Research</option>
            <option value="executive">Intent: Executive</option>
            <option value="night">Intent: Night Calm</option>
          </select>
          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/40 text-xs font-mono text-cyan-200 hover:bg-cyan-500 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            <span>Sync</span>
          </button>
        </form>
      </div>

      {error && (
        <div className="px-3 py-2 rounded-lg bg-rose-950/35 border border-rose-500/40 text-xs text-rose-200">
          {error}
        </div>
      )}

      {env && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-cyan-300">
              <CloudSun size={13} />
              <span>{env.locationLabel}</span>
            </div>
            {env.weatherAvailable ? (
              <div className="space-y-0.5 tabular-nums">
                <div className="text-base font-bold text-slate-100">
                  {env.weather.temperatureC}°C · {env.weather.conditionLabel}
                </div>
                <div className="text-[11px] text-slate-400">
                  Humidity {env.weather.humidityPercent}% · Wind {env.weather.windKmh} km/h
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 pt-1">{env.weather.conditionLabel}</div>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1 tabular-nums">
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-cyan-300">
              <Timer size={13} />
              <span>Temporal &amp; Host Context</span>
            </div>
            <div className="text-base font-bold text-slate-100 capitalize">
              {env.timeOfDay} · {env.localTimeFormatted}
            </div>
            <div className="text-[11px] text-slate-400 flex items-center gap-2">
              <Cpu size={11} />
              <span>
                RSS {env.workload.systemMemoryRssMb} MB · Tasks {env.workload.activeContinuityTasks} · Devices {env.workload.pairedDevicesConnected}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-cyan-950/20 border border-cyan-500/35 flex flex-col justify-between gap-2">
            <div>
              <div className="text-[11px] font-mono uppercase text-cyan-300">
                Adaptive Recommendation
              </div>
              <div className="text-xs text-slate-200 mt-1">{env.adaptiveRecommendation.rationale}</div>
            </div>
            {onApplyAdaptiveMode && (
              <button
                type="button"
                onClick={() => {
                  audioService.playSuccess();
                  onApplyAdaptiveMode({
                    themePreset: env.adaptiveRecommendation.suggestedThemePreset,
                    aiMood: env.adaptiveRecommendation.suggestedMood,
                    coreBrightness: env.adaptiveRecommendation.suggestedCoreBrightness,
                    rationale: env.adaptiveRecommendation.rationale,
                  });
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Sparkles size={13} />
                <span>Apply Adaptive Bridge</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
