import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Clock,
  CloudSun,
  Compass,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Minimize2,
  Newspaper,
  Orbit,
  RefreshCw,
  Satellite,
  Sun,
  Moon,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { EarthLayerMode } from './three/JarvisRoboticCore3D';
import {
  computeSolarSubpointClient,
  type EarthConditionsBundle,
  type EarthFeedAttribution,
  type EarthLocationIntel,
  type GlobalAnalyticsBundle,
  type GlobalNewsBundle,
  type SatelliteExplorerBundle,
} from '../services/livingEarthApi';

export type LivingEarthTab =
  | 'location'
  | 'weather'
  | 'earthquakes'
  | 'satellites'
  | 'news'
  | 'analytics'
  | 'timespace';

interface LivingEarthPanelProps {
  isOpen: boolean;
  activeTab: LivingEarthTab;
  onSelectTab: (tab: LivingEarthTab) => void;
  onClose: () => void;
  onReturnGlobalView: () => void;
  loading: boolean;
  error: string | null;
  locationIntel: EarthLocationIntel | null;
  conditions: EarthConditionsBundle | null;
  satellites: SatelliteExplorerBundle | null;
  news: GlobalNewsBundle | null;
  analytics: GlobalAnalyticsBundle | null;
  selectedAnalyticsCountries: string[];
  newsRegionFilter: string;
  onExplorePlace: (query: string) => void;
  onFlyToCoords: (lat: number, lon: number, label: string, zoomDist?: number) => void;
  onRefreshCurrentTab: () => void;
  onChangeNewsRegion: (region: string) => void;
  onToggleAnalyticsCountry: (iso3: string) => void;
  onOpenMapsExplorer?: (query?: string) => void;
}

const NEWS_REGIONS = ['All', 'South Asia', 'Middle East', 'Europe', 'Americas', 'East Asia'];

const LAYER_TABS: Array<{ id: LivingEarthTab; label: string; icon: React.ComponentType<{ size?: number; className?: string }> }> = [
  { id: 'location', label: 'Location', icon: MapPin },
  { id: 'weather', label: 'Weather', icon: CloudSun },
  { id: 'earthquakes', label: 'Quakes', icon: Activity },
  { id: 'satellites', label: 'Orbit', icon: Satellite },
  { id: 'news', label: 'News', icon: Newspaper },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'timespace', label: 'Time', icon: Clock },
];

export function earthTabToLayerMode(tab: LivingEarthTab): EarthLayerMode {
  switch (tab) {
    case 'weather':
      return 'weather';
    case 'earthquakes':
      return 'earthquakes';
    case 'satellites':
      return 'satellites';
    case 'news':
      return 'news';
    case 'analytics':
      return 'analytics';
    case 'timespace':
      return 'timespace';
    default:
      return 'overview';
  }
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return 'N/A';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

function AttributionStrip({ items }: { items?: EarthFeedAttribution[] }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="pt-2.5 border-t border-slate-400/14 space-y-1.5">
      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
        Verified Data Sources &amp; Freshness
      </div>
      <div className="space-y-1">
        {items.map((item, idx) => (
          <div key={`${item.source}_${idx}`} className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-300 truncate">{item.source}</span>
            <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
              <span
                className={
                  item.status === 'LIVE'
                    ? 'text-emerald-300'
                    : item.status === 'CACHED'
                    ? 'text-cyan-300'
                    : 'text-amber-300'
                }
              >
                {item.status}
              </span>
              <span className="text-slate-500 tabular-nums">{formatShortTime(item.fetchedAt)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export const LivingEarthPanel: React.FC<LivingEarthPanelProps> = ({
  isOpen,
  activeTab,
  onSelectTab,
  onClose,
  onReturnGlobalView,
  loading,
  error,
  locationIntel,
  conditions,
  satellites,
  news,
  analytics,
  selectedAnalyticsCountries,
  newsRegionFilter,
  onExplorePlace,
  onFlyToCoords,
  onRefreshCurrentTab,
  onChangeNewsRegion,
  onToggleAnalyticsCountry,
  onOpenMapsExplorer,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [liveUtc, setLiveUtc] = useState(() => new Date());

  useEffect(() => {
    if (!isOpen || activeTab !== 'timespace') return;
    setLiveUtc(new Date());
    const id = window.setInterval(() => setLiveUtc(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [isOpen, activeTab]);

  const solarNow = useMemo(() => computeSolarSubpointClient(liveUtc), [liveUtc]);

  const analyticsChartData = useMemo(() => {
    if (!analytics?.countries) return [];
    return analytics.countries.map((c) => ({
      name: c.iso3,
      gdpTrillions: c.latestGdpUsd ? Number((c.latestGdpUsd / 1e12).toFixed(2)) : 0,
      gdpPerCapitaK: c.latestGdpPerCapitaUsd ? Number((c.latestGdpPerCapitaUsd / 1000).toFixed(1)) : 0,
      popMillions: Number((c.population / 1e6).toFixed(1)),
      year: c.latestGdpYear || c.latestPopulationYear || 'Latest',
    }));
  }, [analytics]);

  if (!isOpen) return null;

  const handleQuickExplore = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchInput.trim()) return;
    onExplorePlace(searchInput.trim());
    setSearchInput('');
  };

  return (
    <aside
      data-living-earth-panel="true"
      aria-label="Living Earth Intelligence Panel"
      className="pointer-events-auto absolute right-2 sm:right-5 top-1.5 bottom-1.5 w-[min(420px,calc(100vw-1rem))] z-30 flex flex-col rounded-2xl bg-[#070a0f]/95 border border-slate-400/24 shadow-[0_24px_72px_-12px_rgba(0,0,0,0.96)] overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-400/16 flex items-center justify-between gap-2 shrink-0 bg-[#0b1018]/95">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-cyan-400/12 border border-cyan-400/35 flex items-center justify-center shrink-0">
            <Globe size={14} className="text-cyan-300" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xs font-semibold tracking-wide text-slate-100 truncate">
              Living Earth Intelligence
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {locationIntel ? `${locationIntel.name}${locationIntel.country ? ` · ${locationIntel.country}` : ''}` : 'Global Command Telemetry'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onReturnGlobalView}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#121824] hover:bg-[#1a2232] border border-slate-400/20 text-[11px] text-slate-200 transition-colors"
            title="Zoom out to full Earth overview"
          >
            <Minimize2 size={11} className="text-[#d4b26a]" />
            <span>Global View</span>
          </button>
          <button
            type="button"
            onClick={onRefreshCurrentTab}
            className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/8 transition-colors"
            title="Refresh live data"
            aria-label="Refresh Living Earth data"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-cyan-300' : ''} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/8 transition-colors"
            title="Close Earth Panel"
            aria-label="Close Living Earth Panel"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Quick Location Search Bar inside Panel */}
      <form onSubmit={handleQuickExplore} className="px-3.5 py-2 border-b border-slate-400/12 flex items-center gap-2 shrink-0 bg-[#080c12]">
        <Compass size={13} className="text-[#d4b26a] shrink-0" />
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Fly to country, city, or region (e.g. Kashmir, Tokyo)..."
          className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 outline-none min-w-0"
        />
        <button
          type="submit"
          disabled={!searchInput.trim() || loading}
          className="px-2.5 py-1 rounded-lg bg-cyan-400/18 hover:bg-cyan-400/28 border border-cyan-400/35 text-[11px] font-medium text-cyan-100 disabled:opacity-40 transition-colors"
        >
          Fly To
        </button>
      </form>

      {/* Mode Selector Tabs */}
      <div className="px-3 py-1.5 border-b border-slate-400/14 flex flex-wrap items-center gap-1 shrink-0 bg-[#090d14]">
        {LAYER_TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTab(t.id)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#d4b26a]/18 border border-[#d4b26a]/50 text-[#f3dfb0]'
                  : 'bg-transparent border border-transparent text-slate-400 hover:text-slate-100 hover:bg-white/6'
              }`}
            >
              <Icon size={12} className={active ? 'text-[#d4b26a]' : 'text-cyan-300/80'} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
        {loading && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#0e1420] border border-cyan-400/25 text-cyan-200">
            <Loader2 size={13} className="animate-spin shrink-0" />
            <span>Syncing live Earth intelligence...</span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-amber-950/50 border border-amber-400/35 text-amber-100">
            <AlertTriangle size={14} className="text-amber-300 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* TAB 1: LOCATION EXPLORER */}
        {activeTab === 'location' && (
          locationIntel ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-[#0d121c] border border-slate-400/18 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">{locationIntel.name}</div>
                    <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                      {locationIntel.displayName}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-cyan-400/12 border border-cyan-400/30 font-mono text-[10px] text-cyan-200 shrink-0">
                    {locationIntel.lat.toFixed(2)}°, {locationIntel.lon.toFixed(2)}°
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] pt-1">
                  <span className="px-2 py-0.5 rounded bg-[#141b28] border border-slate-400/18 text-slate-200">
                    {locationIntel.boundaryAvailable ? 'Boundary Outline Plotted' : 'Coordinate Pin'}
                  </span>
                  {locationIntel.localTime && (
                    <span className="px-2 py-0.5 rounded bg-[#141b28] border border-slate-400/18 text-slate-200 inline-flex items-center gap-1">
                      {locationIntel.localTime.isDaylight ? (
                        <Sun size={11} className="text-[#d4b26a]" />
                      ) : (
                        <Moon size={11} className="text-cyan-300" />
                      )}
                      <span>{locationIntel.localTime.formatted} ({locationIntel.localTime.utcOffsetLabel})</span>
                    </span>
                  )}
                </div>
              </div>

              {locationIntel.weather && (
                <div className="p-3 rounded-xl bg-[#0d121c] border border-slate-400/18 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                      Current Conditions
                    </span>
                    <span className="text-base font-semibold text-white tabular-nums">
                      {locationIntel.weather.temperatureC}°C
                    </span>
                  </div>
                  <div className="text-xs text-slate-200">{locationIntel.weather.conditionLabel}</div>
                  <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] text-slate-300">
                    <div>
                      <span className="text-slate-500 block">Feels</span>
                      <span className="tabular-nums">{locationIntel.weather.apparentTempC ?? '--'}°C</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Wind</span>
                      <span className="tabular-nums">{locationIntel.weather.windSpeedKmh ?? '--'} km/h</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Humidity</span>
                      <span className="tabular-nums">{locationIntel.weather.humidityPercent ?? '--'}%</span>
                    </div>
                  </div>
                  {locationIntel.weather.severeAlert && (
                    <div className="p-2 rounded-lg bg-amber-950/45 border border-amber-400/35 text-[11px] text-amber-200">
                      {locationIntel.weather.severeAlert}
                    </div>
                  )}
                </div>
              )}

              {locationIntel.countryProfile && (
                <div className="p-3 rounded-xl bg-[#0d121c] border border-slate-400/18 space-y-1.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#d4b26a]">
                    Geographic Reference
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-slate-500 block">Capital</span>
                      <span className="text-slate-200">{locationIntel.countryProfile.capital || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Population</span>
                      <span className="text-slate-200 tabular-nums">
                        {locationIntel.countryProfile.population
                          ? locationIntel.countryProfile.population.toLocaleString()
                          : 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Subregion</span>
                      <span className="text-slate-200">{locationIntel.countryProfile.subregion || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Area</span>
                      <span className="text-slate-200 tabular-nums">
                        {locationIntel.countryProfile.areaKm2
                          ? `${locationIntel.countryProfile.areaKm2.toLocaleString()} km²`
                          : 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {locationIntel.nearbyEarthquakes.length > 0 && (
                <div className="p-3 rounded-xl bg-[#0d121c] border border-slate-400/18 space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-amber-300">
                    Recent Seismic Activity Nearby (USGS)
                  </div>
                  <div className="space-y-1.5">
                    {locationIntel.nearbyEarthquakes.map((eq) => (
                      <button
                        key={eq.id}
                        type="button"
                        onClick={() => onFlyToCoords(eq.lat, eq.lon, eq.place, 3.65)}
                        className="w-full text-left p-2 rounded-lg bg-[#121824] hover:bg-[#192233] border border-slate-400/14 flex items-center justify-between gap-2"
                      >
                        <span className="text-[11px] text-slate-200 truncate">{eq.place}</span>
                        <span className="font-mono text-[11px] text-[#d4b26a] shrink-0">M{eq.magnitude}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                {onOpenMapsExplorer && (
                  <button
                    type="button"
                    onClick={() => onOpenMapsExplorer(locationIntel.name)}
                    className="flex-1 px-3 py-2 rounded-xl bg-[#121824] hover:bg-[#1a2232] border border-cyan-400/30 text-[11px] font-medium text-cyan-200 text-center"
                  >
                    Open Google Maps Explorer
                  </button>
                )}
                <a
                  href={`https://www.openstreetmap.org/?mlat=${locationIntel.lat}&mlon=${locationIntel.lon}#map=8/${locationIntel.lat}/${locationIntel.lon}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#121824] hover:bg-[#1a2232] border border-slate-400/20 text-[11px] text-slate-200"
                >
                  <span>OSM</span>
                  <ExternalLink size={11} />
                </a>
              </div>

              <AttributionStrip items={locationIntel.attribution} />
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-[#0d121c] border border-slate-400/16 text-slate-300 space-y-2">
              <p>Click any continent on the 3D Living Earth or say/type a destination such as &ldquo;Show me Kashmir&rdquo; or &ldquo;Take me to Japan&rdquo;.</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {['Kashmir', 'Srinagar', 'Japan', 'New York', 'Europe', 'Middle East'].map((place) => (
                  <button
                    key={place}
                    type="button"
                    onClick={() => onExplorePlace(place)}
                    className="px-2.5 py-1 rounded-lg bg-[#141c2b] hover:bg-[#1d283d] border border-slate-400/20 text-[11px] text-cyan-200"
                  >
                    {place}
                  </button>
                ))}
              </div>
            </div>
          )
        )}

        {/* TAB 2: LIVE WEATHER & SEVERE ALERTS */}
        {activeTab === 'weather' && conditions && (
          <div className="space-y-3">
            {conditions.focusedWeather && (
              <div className="p-3 rounded-xl bg-[#0d121c] border border-cyan-400/28 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">{conditions.focusedWeather.locationName}</span>
                  <span className="text-sm font-semibold text-cyan-200 tabular-nums">
                    {conditions.focusedWeather.temperatureC}°C
                  </span>
                </div>
                <div className="text-[11px] text-slate-300">
                  {conditions.focusedWeather.conditionLabel} · Wind {conditions.focusedWeather.windSpeedKmh} km/h · Humidity {conditions.focusedWeather.humidityPercent}%
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                Global Weather Telemetry Hubs
              </div>
              <div className="grid grid-cols-2 gap-2">
                {conditions.globalWeatherHubs.map((hub) => (
                  <button
                    key={hub.name}
                    type="button"
                    onClick={() => onFlyToCoords(hub.lat, hub.lon, hub.name, 3.85)}
                    className="p-2.5 rounded-xl bg-[#0d121c] hover:bg-[#151d2d] border border-slate-400/16 text-left space-y-1 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-semibold text-slate-100 truncate">{hub.name}</span>
                      <span className="text-xs font-mono text-cyan-200 tabular-nums">
                        {hub.temperatureC !== null ? `${hub.temperatureC}°C` : 'N/A'}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{hub.conditionLabel}</div>
                    <div className="text-[10px] font-mono text-slate-500">{hub.localTime}</div>
                  </button>
                ))}
              </div>
            </div>

            {conditions.severeAlerts.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-amber-300">
                  Active Severe Weather Alerts (NOAA / NWS)
                </div>
                {conditions.severeAlerts.slice(0, 5).map((al) => (
                  <div
                    key={al.id}
                    className="p-2.5 rounded-xl bg-amber-950/35 border border-amber-400/30 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-amber-200">{al.title}</span>
                      <span className="text-[10px] font-mono uppercase text-amber-300">{al.severity}</span>
                    </div>
                    <div className="text-[10px] text-slate-300">{al.area}</div>
                  </div>
                ))}
              </div>
            )}

            <AttributionStrip items={conditions.attribution} />
          </div>
        )}

        {/* TAB 3: EARTHQUAKES & NATURAL DISASTERS */}
        {activeTab === 'earthquakes' && conditions && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#d4b26a]">
                Live USGS Seismic Feed (M2.5+ · Last 24h)
              </div>
              {conditions.earthquakes.length === 0 ? (
                <div className="p-3 rounded-xl bg-[#0d121c] border border-slate-400/16 text-slate-400">
                  No USGS seismic events returned or feed unavailable.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {conditions.earthquakes.slice(0, 10).map((eq) => (
                    <div
                      key={eq.id}
                      className="p-2.5 rounded-xl bg-[#0d121c] border border-slate-400/16 hover:border-[#d4b26a]/45 flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => onFlyToCoords(eq.lat, eq.lon, eq.place, 3.7)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="text-[11px] font-medium text-slate-100 truncate">{eq.place}</div>
                        <div className="text-[10px] text-slate-400 tabular-nums">
                          Depth {eq.depthKm} km · {formatShortTime(eq.timeIso)}
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded bg-[#d4b26a]/18 border border-[#d4b26a]/40 font-mono text-[11px] text-[#f3dfb0] tabular-nums">
                          M{eq.magnitude}
                        </span>
                        <a
                          href={eq.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-slate-400 hover:text-cyan-300"
                          aria-label="Open USGS report"
                        >
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {conditions.disasters.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                  Active NASA EONET Natural Events
                </div>
                <div className="space-y-1.5">
                  {conditions.disasters.slice(0, 8).map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onFlyToCoords(ev.lat, ev.lon, ev.title, 3.8)}
                      className="w-full p-2.5 rounded-xl bg-[#0d121c] hover:bg-[#151d2d] border border-slate-400/16 text-left flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-slate-100 truncate">{ev.title}</div>
                        <div className="text-[10px] text-slate-400">{ev.category}</div>
                      </div>
                      <span className="text-[10px] font-mono text-cyan-300 shrink-0">Locate</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <AttributionStrip items={conditions.attribution} />
          </div>
        )}

        {/* TAB 4: SATELLITE & ORBITAL EXPLORER */}
        {activeTab === 'satellites' && satellites && (
          <div className="space-y-3">
            <div className="p-2.5 rounded-xl bg-[#0e1522] border border-cyan-400/25 text-[11px] text-slate-300 leading-relaxed">
              {satellites.authenticityNotice}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#d4b26a]">
                Tracked Public Civilian Satellites ({satellites.satellites.length})
              </div>
              {satellites.satellites.map((sat) => (
                <button
                  key={sat.noradId}
                  type="button"
                  onClick={() => onFlyToCoords(sat.lat, sat.lon, sat.name, 4.1)}
                  className="w-full p-2.5 rounded-xl bg-[#0d121c] hover:bg-[#151d2d] border border-slate-400/18 text-left space-y-1 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Orbit size={12} className={sat.noradId === 25544 ? 'text-[#d4b26a]' : 'text-cyan-300'} />
                      <span>{sat.name}</span>
                    </span>
                    <span className="text-[10px] font-mono text-cyan-200">NORAD {sat.noradId}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-[10px] font-mono text-slate-300 tabular-nums">
                    <span>{sat.lat.toFixed(1)}°, {sat.lon.toFixed(1)}°</span>
                    <span>Alt {sat.altitudeKm} km</span>
                    <span>{sat.velocityKmh.toLocaleString()} km/h</span>
                  </div>
                  <div className="text-[10px] text-slate-400">{sat.source}</div>
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                Public Earth Observation Imagery Feeds
              </div>
              {satellites.earthObservationLayers.map((layer) => (
                <div
                  key={layer.id}
                  className="p-2.5 rounded-xl bg-[#0d121c] border border-slate-400/16 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-100">{layer.title}</span>
                    <span className="text-[10px] font-mono text-[#d4b26a]">{layer.provider}</span>
                  </div>
                  <p className="text-[10px] text-slate-400">{layer.description}</p>
                </div>
              ))}
            </div>

            <AttributionStrip items={satellites.attribution} />
          </div>
        )}

        {/* TAB 5: GLOBAL NEWS INTELLIGENCE */}
        {activeTab === 'news' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1">
              {NEWS_REGIONS.map((reg) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => onChangeNewsRegion(reg)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-medium border transition-colors ${
                    newsRegionFilter === reg
                      ? 'bg-cyan-400/18 border-cyan-400/45 text-cyan-100'
                      : 'bg-[#0d121c] border-slate-400/16 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {reg}
                </button>
              ))}
            </div>

            {news && news.articles.length > 0 ? (
              <div className="space-y-2">
                {news.articles.map((art) => (
                  <div
                    key={art.id}
                    className="p-2.5 rounded-xl bg-[#0d121c] border border-slate-400/16 hover:border-cyan-400/35 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onFlyToCoords(art.lat, art.lon, art.region, 4.35)}
                        className="text-left text-[11px] font-semibold text-slate-100 hover:text-cyan-200 leading-snug"
                      >
                        {art.title}
                      </button>
                      <a
                        href={art.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-slate-400 hover:text-cyan-300 shrink-0 mt-0.5"
                        aria-label="Open original news article"
                      >
                        <ExternalLink size={12} />
                      </a>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>{art.sourceName} · {art.region}</span>
                      <span className="font-mono">{formatShortTime(art.publishedAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : !loading ? (
              <div className="p-3 rounded-xl bg-[#0d121c] border border-slate-400/16 text-slate-400">
                No verified live headlines available for this filter right now.
              </div>
            ) : null}

            <AttributionStrip items={news?.attribution} />
          </div>
        )}

        {/* TAB 6: GLOBAL ANALYTICS */}
        {activeTab === 'analytics' && analytics && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#d4b26a]">
                Select Countries to Compare (Max 6)
              </div>
              <div className="flex flex-wrap gap-1">
                {analytics.availableCountryPresets.map((c) => {
                  const active = selectedAnalyticsCountries.includes(c.iso3);
                  return (
                    <button
                      key={c.iso3}
                      type="button"
                      onClick={() => onToggleAnalyticsCountry(c.iso3)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-mono border transition-colors ${
                        active
                          ? 'bg-[#d4b26a]/18 border-[#d4b26a]/50 text-[#f3dfb0]'
                          : 'bg-[#0d121c] border-slate-400/16 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {analyticsChartData.length > 0 && (
              <div className="p-3 rounded-xl bg-[#0d121c] border border-slate-400/18 space-y-2">
                <div className="text-[11px] font-medium text-slate-200">
                  GDP ($ Trillions USD) &amp; GDP/Capita ($k USD) — Latest Official World Bank Year
                </div>
                <div className="w-full h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analyticsChartData} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                      <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                      <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#090d14',
                          borderColor: 'rgba(148,163,184,0.28)',
                          fontSize: '11px',
                          color: '#e2e8f0',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '10px' }} />
                      <Bar dataKey="gdpTrillions" name="GDP ($T)" fill="#38bdf8" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                      <Bar dataKey="gdpPerCapitaK" name="GDP/Cap ($k)" fill="#d4b26a" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {analytics.countries.map((c) => (
                <button
                  key={c.iso3}
                  type="button"
                  onClick={() => onFlyToCoords(c.lat, c.lon, c.name, 4.35)}
                  className="w-full p-2.5 rounded-xl bg-[#0d121c] hover:bg-[#151d2d] border border-slate-400/16 text-left space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-white">{c.name} ({c.iso3})</span>
                    <span className="text-[10px] font-mono text-cyan-300">Cap: {c.capital}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-[10px] text-slate-300 tabular-nums">
                    <span>Pop {(c.population / 1e6).toFixed(1)}M</span>
                    <span>
                      GDP {c.latestGdpUsd ? `$${(c.latestGdpUsd / 1e12).toFixed(2)}T` : 'N/A'}
                    </span>
                    <span>
                      /Cap {c.latestGdpPerCapitaUsd ? `$${c.latestGdpPerCapitaUsd.toLocaleString()}` : 'N/A'}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500">{c.sourceLabel}</div>
                </button>
              ))}
            </div>

            <AttributionStrip items={analytics.attribution} />
          </div>
        )}

        {/* TAB 7: TIME & SPACE VIEW */}
        {activeTab === 'timespace' && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-[#0d121c] border border-[#d4b26a]/30 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#d4b26a]">
                  Real-Time Astronomical Telemetry
                </span>
                <span className="text-xs font-mono text-cyan-200 tabular-nums">
                  {liveUtc.toISOString().slice(11, 19)} UTC
                </span>
              </div>
              <div className="text-[11px] text-slate-300 tabular-nums">
                Solar Subpoint: {solarNow.lat.toFixed(2)}° lat, {solarNow.lon.toFixed(2)}° lon · Declination {solarNow.declinationDeg.toFixed(2)}°
              </div>
              <div className="text-[10px] text-slate-400">
                24 Timezone meridians &amp; solar day/night terminator ring active on 3D Living Earth.
              </div>
            </div>

            {conditions?.globalWeatherHubs && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                  World Cities · Local Time, Sunrise &amp; Sunset
                </div>
                {conditions.globalWeatherHubs.map((hub) => (
                  <button
                    key={`tz_${hub.name}`}
                    type="button"
                    onClick={() => onFlyToCoords(hub.lat, hub.lon, hub.name, 3.85)}
                    className="w-full p-2.5 rounded-xl bg-[#0d121c] hover:bg-[#151d2d] border border-slate-400/16 text-left flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {hub.isDay ? (
                          <Sun size={11} className="text-[#d4b26a] shrink-0" />
                        ) : (
                          <Moon size={11} className="text-cyan-300 shrink-0" />
                        )}
                        <span className="text-[11px] font-semibold text-slate-100">{hub.name}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {hub.timezone}
                        {hub.sunrise && hub.sunset
                          ? ` · ↑${hub.sunrise.slice(11, 16)} ↓${hub.sunset.slice(11, 16)}`
                          : ''}
                      </div>
                    </div>
                    <span className="text-xs font-mono text-cyan-200 shrink-0 tabular-nums">{hub.localTime}</span>
                  </button>
                ))}
              </div>
            )}

            <AttributionStrip items={conditions?.attribution} />
          </div>
        )}
      </div>
    </aside>
  );
};
