import React, { useEffect, useState } from 'react';
import {
  Radio,
  RefreshCw,
  CloudSun,
  ExternalLink,
  MapPin,
  Droplets,
  Wind,
  Sun,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type { LiveIntelItem, LiveIntelResponse, UniversalWorkspaceLaunch } from '../types/database';
import { osModulesApi } from '../services/osModulesApi';
import { audioService } from '../services/audio';

const STATUS_CLASS: Record<'LIVE' | 'CACHED' | 'UNAVAILABLE', string> = {
  LIVE: 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300',
  CACHED: 'border-cyan-500/40 bg-cyan-950/30 text-cyan-300',
  UNAVAILABLE: 'border-amber-500/40 bg-amber-950/30 text-amber-300',
};

interface LiveIntelligenceViewProps {
  launchRequest?: UniversalWorkspaceLaunch | null;
  onSpeakText?: (text: string) => void;
}

export const LiveIntelligenceView: React.FC<LiveIntelligenceViewProps> = ({
  launchRequest,
  onSpeakText,
}) => {
  const initialCity =
    (launchRequest?.workspace === 'liveintel' &&
      (String(launchRequest.extractedParams?.city || launchRequest.prompt || '').trim())) ||
    'Srinagar';
  const [location, setLocation] = useState(initialCity);
  const [data, setData] = useState<LiveIntelResponse | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | LiveIntelItem['category']>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastLaunchIdRef = React.useRef<string | null>(null);

  const loadIntel = async (loc = location, speakWeather = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await osModulesApi.getLiveIntelligence(loc.trim() || 'Srinagar');
      setData(res);
      if (speakWeather && res.weather?.temperatureC !== undefined && onSpeakText) {
        onSpeakText(
          `The current weather in ${res.weather.locationLabel || loc} is ${res.weather.temperatureC} degrees Celsius with ${res.weather.condition}.`
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to fetch live intelligence feeds.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (launchRequest?.workspace === 'liveintel' && launchRequest.id !== lastLaunchIdRef.current) {
      lastLaunchIdRef.current = launchRequest.id;
      const city = String(launchRequest.extractedParams?.city || launchRequest.prompt || 'Srinagar').trim();
      setLocation(city);
      loadIntel(city, launchRequest.subMode === 'weather');
      return;
    }
    loadIntel(initialCity, false);
  }, [launchRequest?.id]);

  const visibleItems = (data?.items || []).filter((it) =>
    categoryFilter === 'all' ? true : it.category === categoryFilter
  );

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      <div className="titanium-panel p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)] shrink-0">
            <Radio size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-[var(--sheikh-text-strong)]">Live Intelligence Centre</h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
              Live public API feeds from Open-Meteo Weather, Hacker News, Wikipedia Featured, and Reddit with honest LIVE / CACHED / UNAVAILABLE telemetry.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            audioService.playClick();
            loadIntel(location);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="City (e.g. London, Tokyo)..."
              className="bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-lg pl-8 pr-3 py-2 text-xs text-[var(--sheikh-text-strong)] outline-hidden w-44"
            />
            <MapPin size={13} className="absolute left-2.5 top-2.5 text-[var(--sheikh-accent)]" />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-3.5 py-2 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs font-mono flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>{loading ? 'Fetching...' : 'Refresh'}</span>
          </button>
        </form>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">{error}</div>
      )}

      {data && (
        <>
          {/* Weather + Feed Status Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
            <div className="titanium-panel p-4 rounded-xl flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)] flex items-center gap-1">
                  <CloudSun size={13} /> Weather
                </span>
                <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono ${STATUS_CLASS[data.weather.status]}`}>
                  {data.weather.status}
                </span>
              </div>
              {data.weather.temperatureC !== undefined ? (
                <div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
                    {data.weather.temperatureC}°C
                  </div>
                  <div className="text-[11px] text-[var(--sheikh-text-muted)] truncate">
                    {data.weather.locationLabel} · {data.weather.condition}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-amber-300">{data.weather.error || 'Weather feed unavailable'}</div>
              )}
            </div>

            {data.feeds.map((feed) => (
              <div key={feed.id} className="titanium-panel p-4 rounded-xl flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate">{feed.label}</span>
                  <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono shrink-0 ${STATUS_CLASS[feed.status]}`}>
                    {feed.status}
                  </span>
                </div>
                <div className="text-xs font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                  {feed.itemCount} items · {new Date(feed.lastUpdatedAt).toLocaleTimeString()}
                </div>
                {feed.error && <div className="text-[10px] text-amber-300 truncate">{feed.error}</div>}
              </div>
            ))}
          </div>

          {/* Visual Weather Dashboard (Hourly Temperature & Precipitation Chart + 7-Day Forecast) */}
          {data.weather.temperatureC !== undefined && (
            <div className="titanium-panel p-5 rounded-2xl border border-cyan-500/25 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[var(--sheikh-border)]">
                <div className="flex items-center gap-3">
                  <span className="p-2.5 rounded-xl bg-cyan-950/50 border border-cyan-500/35 text-cyan-300">
                    <CloudSun size={22} />
                  </span>
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[var(--sheikh-accent)]">
                      Live Open-Meteo Telemetry · {data.weather.locationLabel}
                    </div>
                    <div className="flex items-baseline gap-3 mt-0.5">
                      <span className="text-3xl font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
                        {data.weather.temperatureC}°C
                      </span>
                      <span className="text-sm text-[var(--sheikh-text)]">{data.weather.condition}</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                  <div className="px-3 py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
                    <div className="text-[10px] text-[var(--sheikh-text-muted)] uppercase">Feels Like</div>
                    <div className="text-sm font-semibold text-cyan-300 tabular-nums mt-0.5">
                      {data.weather.apparentTempC ?? data.weather.temperatureC}°C
                    </div>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
                    <div className="text-[10px] text-[var(--sheikh-text-muted)] uppercase flex items-center gap-1">
                      <Droplets size={11} /> Humidity
                    </div>
                    <div className="text-sm font-semibold text-slate-100 tabular-nums mt-0.5">
                      {data.weather.humidityPct ?? '—'}%
                    </div>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
                    <div className="text-[10px] text-[var(--sheikh-text-muted)] uppercase flex items-center gap-1">
                      <Wind size={11} /> Wind
                    </div>
                    <div className="text-sm font-semibold text-slate-100 tabular-nums mt-0.5">
                      {data.weather.windSpeedKmh ?? 0} km/h
                    </div>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
                    <div className="text-[10px] text-[var(--sheikh-text-muted)] uppercase flex items-center gap-1">
                      <Sun size={11} /> UV Index
                    </div>
                    <div className="text-sm font-semibold text-amber-300 tabular-nums mt-0.5">
                      {data.weather.uvIndex ?? '—'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {data.weather.hourly && data.weather.hourly.length > 0 && (
                  <div className="lg:col-span-7 space-y-2">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-400">
                      Next 24-Hour Temperature Curve (°C)
                    </div>
                    <div className="h-52 w-full bg-[#060913] rounded-xl border border-slate-800 p-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={data.weather.hourly}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis
                            dataKey="time"
                            stroke="#94a3b8"
                            fontSize={10}
                            tickFormatter={(v) => String(v).slice(11, 16) || String(v)}
                          />
                          <YAxis stroke="#94a3b8" fontSize={10} unit="°" />
                          <Tooltip
                            contentStyle={{ backgroundColor: '#07090F', borderColor: '#334155', fontSize: '11px' }}
                            labelFormatter={(l) => `Time: ${String(l).replace('T', ' ')}`}
                          />
                          <Area
                            type="monotone"
                            dataKey="tempC"
                            name="Temp (°C)"
                            stroke="#00E5FF"
                            fill="#00E5FF"
                            fillOpacity={0.22}
                            strokeWidth={2}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {data.weather.daily && data.weather.daily.length > 0 && (
                  <div className="lg:col-span-5 space-y-2">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-400">
                      7-Day Outlook
                    </div>
                    <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                      {data.weather.daily.map((d) => (
                        <div
                          key={d.date}
                          className="px-3 py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-mono text-slate-200">{d.date}</span>
                            <span className="text-[11px] text-[var(--sheikh-text-muted)] ml-2 truncate">
                              {d.condition}
                            </span>
                          </div>
                          <div className="font-mono tabular-nums shrink-0 flex items-center gap-2.5">
                            {typeof d.precipProbPct === 'number' && (
                              <span className="text-[10px] text-sky-300">{d.precipProbPct}% rain</span>
                            )}
                            <span className="text-cyan-300 font-semibold">{d.maxC}°</span>
                            <span className="text-slate-500">/ {d.minC}°</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Category Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'All Signals' },
                { id: 'tech', label: 'Tech (HN)' },
                { id: 'world_news', label: 'Current Events' },
                { id: 'reference', label: 'Reference (Wiki)' },
                { id: 'discussion', label: 'Discussions (Reddit)' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCategoryFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono border whitespace-nowrap ${
                  categoryFilter === f.id
                    ? 'bg-[var(--sheikh-accent)]/15 border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] font-semibold'
                    : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Feed Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleItems.map((item) => (
              <a
                key={item.id}
                href={item.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="titanium-panel p-4 rounded-xl hover:border-[var(--sheikh-accent)]/50 transition-all flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="text-[var(--sheikh-accent)] uppercase">{item.sourceName}</span>
                    <span className={`px-1.5 py-0.5 rounded border ${STATUS_CLASS[item.status]}`}>{item.status}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)] mt-1.5 line-clamp-2">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[var(--sheikh-text-muted)] mt-1 line-clamp-3 leading-relaxed">
                    {item.summary}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[var(--sheikh-border)] text-[11px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                  <span>{item.metricLabel || new Date(item.publishedAt).toLocaleDateString()}</span>
                  <span className="text-[var(--sheikh-accent)] flex items-center gap-1">
                    Source <ExternalLink size={11} />
                  </span>
                </div>
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
