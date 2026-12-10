import React, { useEffect, useMemo, useState } from 'react';
import {
  Globe,
  Search,
  Loader2,
  Compass,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  MapPin,
  BookmarkPlus,
  Radio,
} from 'lucide-react';
import { GlobalIntelGlobe, GlobeIntelPin } from '../components/three/GlobalIntelGlobe';
import { osModulesApi } from '../services/osModulesApi';
import { intelligenceApi } from '../services/intelligenceApi';
import type { KnowledgeDoc, LiveIntelResponse, NavigationTab, UniversalWorkspaceLaunch } from '../types/database';

interface GlobalIntelligenceViewProps {
  onNavigate: (tab: NavigationTab) => void;
  onSaveLocalKnowledgeDoc?: (doc: KnowledgeDoc) => void;
  onLaunchUniversalSearch?: (query: string) => void;
  onNotify: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
  launchRequest?: UniversalWorkspaceLaunch | null;
}

const REGION_COORDS: Array<{ keywords: RegExp; region: string; lat: number; lon: number }> = [
  { keywords: /\b(us|u\.s\.|usa|america|washington|new york|silicon valley|california|wall street|fed|nasa)\b/i, region: 'United States', lat: 38.9, lon: -77.04 },
  { keywords: /\b(uk|britain|london|england)\b/i, region: 'London, UK', lat: 51.51, lon: -0.13 },
  { keywords: /\b(eu|europe|brussels|paris|france|germany|berlin)\b/i, region: 'European Union', lat: 50.85, lon: 4.35 },
  { keywords: /\b(dubai|uae|abu dhabi|saudi|riyadh|middle east|qatar|doha)\b/i, region: 'Middle East Hub', lat: 25.2, lon: 55.27 },
  { keywords: /\b(india|delhi|mumbai|bengaluru|bangalore|kashmir|srinagar)\b/i, region: 'India', lat: 28.61, lon: 77.21 },
  { keywords: /\b(china|beijing|shanghai|hong kong|taiwan|taipei)\b/i, region: 'East Asia', lat: 31.23, lon: 121.47 },
  { keywords: /\b(japan|tokyo|seoul|korea)\b/i, region: 'Tokyo / Pacific', lat: 35.68, lon: 139.69 },
  { keywords: /\b(singapore|asean|malaysia|indonesia)\b/i, region: 'Singapore', lat: 1.35, lon: 103.82 },
  { keywords: /\b(australia|sydney|melbourne)\b/i, region: 'Australia', lat: -33.87, lon: 151.21 },
  { keywords: /\b(brazil|latam|mexico|argentina)\b/i, region: 'South America', lat: -23.55, lon: -46.63 },
  { keywords: /\b(africa|nigeria|kenya|egypt|cairo|south africa)\b/i, region: 'Africa', lat: 30.04, lon: 31.24 },
  { keywords: /\b(canada|toronto|vancouver|montreal)\b/i, region: 'Canada', lat: 43.65, lon: -79.38 },
];

function inferCoordsFromText(text: string, fallbackIndex: number): { region: string; lat: number; lon: number } {
  for (const entry of REGION_COORDS) {
    if (entry.keywords.test(text)) {
      const jitterLat = ((fallbackIndex % 3) - 1) * 1.4;
      const jitterLon = (((fallbackIndex + 1) % 3) - 1) * 1.6;
      return {
        region: entry.region,
        lat: entry.lat + jitterLat,
        lon: entry.lon + jitterLon,
      };
    }
  }
  const anchors = [
    { region: 'Global Wire · New York', lat: 40.71, lon: -74.01 },
    { region: 'Global Wire · London', lat: 51.51, lon: -0.13 },
    { region: 'Global Wire · Dubai', lat: 25.2, lon: 55.27 },
    { region: 'Global Wire · Singapore', lat: 1.35, lon: 103.82 },
    { region: 'Global Wire · Tokyo', lat: 35.68, lon: 139.69 },
    { region: 'Global Wire · Zurich', lat: 47.37, lon: 8.54 },
  ];
  return anchors[fallbackIndex % anchors.length];
}

export const GlobalIntelligenceView: React.FC<GlobalIntelligenceViewProps> = ({
  onNavigate,
  onSaveLocalKnowledgeDoc,
  onLaunchUniversalSearch,
  onNotify,
  launchRequest,
}) => {
  const [liveIntel, setLiveIntel] = useState<LiveIntelResponse | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [customPins, setCustomPins] = useState<GlobeIntelPin[]>([]);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  // Collapsible bottom dock controls
  const [dockExpanded, setDockExpanded] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [showArcs, setShowArcs] = useState(true);
  const [showAtmosphere, setShowAtmosphere] = useState(true);
  const [resetTrigger, setResetTrigger] = useState(0);
  const lastLaunchIdRef = React.useRef<string | null>(null);

  const loadLiveFeed = async () => {
    setLoadingFeed(true);
    try {
      const data = await osModulesApi.getLiveIntelligence();
      setLiveIntel(data);
    } catch (err: any) {
      onNotify('Global Intelligence', err?.message || 'Unable to reach live intelligence wire.', 'alert');
    } finally {
      setLoadingFeed(false);
    }
  };

  useEffect(() => {
    loadLiveFeed();
  }, []);

  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'global_intelligence') return;
    if (lastLaunchIdRef.current === launchRequest.id) return;
    lastLaunchIdRef.current = launchRequest.id;
    const q = launchRequest.prompt.trim();
    if (!q) return;
    setSearchQuery(q);
    if (launchRequest.autoExecute) {
      setSearching(true);
      intelligenceApi
        .runUniversalSearch({ query: q })
        .then((res) => {
          const added: GlobeIntelPin[] = (res.results || []).slice(0, 5).map((item, idx) => {
            const loc = inferCoordsFromText(`${item.title} ${item.description || ''}`, idx);
            return {
              id: `cmd_pin_${Date.now()}_${idx}`,
              label: item.title.length > 56 ? `${item.title.slice(0, 53)}...` : item.title,
              region: loc.region,
              lat: loc.lat,
              lon: loc.lon,
              category: 'research',
              summary: item.description || item.title,
              url: item.url,
              source: item.sourceName || item.platformLabel,
            };
          });
          if (added.length > 0) {
            setCustomPins(added);
            setSelectedPinId(added[0].id);
          }
        })
        .catch(() => {})
        .finally(() => setSearching(false));
    }
  }, [launchRequest?.id]);

  const feedPins = useMemo<GlobeIntelPin[]>(() => {
    const out: GlobeIntelPin[] = [];
    const items = liveIntel?.items || [];
    items.slice(0, 12).forEach((item, idx) => {
      const loc = inferCoordsFromText(`${item.title} ${item.sourceName} ${item.summary || ''}`, idx);
      out.push({
        id: `live_${idx}_${(item.sourceUrl || item.id).slice(-8)}`,
        label: item.title.length > 56 ? `${item.title.slice(0, 53)}...` : item.title,
        region: loc.region,
        lat: loc.lat,
        lon: loc.lon,
        category: 'headline',
        summary: item.summary || item.title,
        url: item.sourceUrl,
        source: item.sourceName,
        timestamp: item.publishedAt || undefined,
      });
    });

    if (liveIntel?.weather?.locationLabel && typeof liveIntel.weather.temperatureC === 'number') {
      const loc = inferCoordsFromText(liveIntel.weather.locationLabel, 0);
      out.push({
        id: 'weather_live_node',
        label: `${liveIntel.weather.locationLabel} · ${liveIntel.weather.temperatureC}°C`,
        region: liveIntel.weather.locationLabel,
        lat: loc.lat,
        lon: loc.lon,
        category: 'hub',
        summary: `Live atmospheric reading: ${liveIntel.weather.temperatureC}°C, ${liveIntel.weather.condition || 'Measured'}.`,
        source: liveIntel.weather.sourceName || 'Open-Meteo Live Telemetry',
        url: liveIntel.weather.sourceUrl,
      });
    }
    return out;
  }, [liveIntel]);

  const allPins = useMemo(() => [...customPins, ...feedPins], [customPins, feedPins]);

  useEffect(() => {
    if (!selectedPinId && allPins.length > 0) {
      setSelectedPinId(allPins[0].id);
    }
  }, [allPins, selectedPinId]);

  const selectedPin = useMemo(
    () => allPins.find((p) => p.id === selectedPinId) || allPins[0] || null,
    [allPins, selectedPinId]
  );

  const handleGlobalSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q || searching) return;
    setSearching(true);

    try {
      // 1. Live geocode via OpenStreetMap Nominatim + grounded universal search in parallel
      const [geoRes, searchRes] = await Promise.allSettled([
        fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=3&q=${encodeURIComponent(q)}`,
          { headers: { Accept: 'application/json' } }
        ).then((r) => (r.ok ? r.json() : [])),
        intelligenceApi.runUniversalSearch({ query: q }),
      ]);

      const added: GlobeIntelPin[] = [];

      if (geoRes.status === 'fulfilled' && Array.isArray(geoRes.value) && geoRes.value.length > 0) {
        const place = geoRes.value[0];
        const lat = parseFloat(place.lat);
        const lon = parseFloat(place.lon);
        if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
          const summaryText =
            searchRes.status === 'fulfilled' && searchRes.value?.aiSynthesisMarkdown
              ? searchRes.value.aiSynthesisMarkdown.slice(0, 320)
              : place.display_name || q;
          added.push({
            id: `geo_${Date.now()}`,
            label: q,
            region: String(place.display_name || q).split(',').slice(0, 2).join(','),
            lat,
            lon,
            category: 'location',
            summary: summaryText,
            source: 'OpenStreetMap Nominatim + Grounded Intelligence',
            url: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=10/${lat}/${lon}`,
          });
        }
      }

      if (searchRes.status === 'fulfilled' && searchRes.value) {
        const res = searchRes.value;
        const topResults = (res.results || []).slice(0, 4);
        topResults.forEach((item, idx) => {
          const loc = inferCoordsFromText(`${q} ${item.title || ''} ${item.description || ''}`, idx);
          added.push({
            id: `res_${Date.now()}_${idx}`,
            label: String(item.title || q).slice(0, 56),
            region: loc.region,
            lat: loc.lat,
            lon: loc.lon,
            category: 'research',
            summary: item.description || item.title || res.aiSynthesisMarkdown || q,
            url: item.url,
            source: item.sourceName || item.platformLabel || 'Live Web Intelligence',
          });
        });
      }

      if (added.length > 0) {
        setCustomPins((prev) => [...added, ...prev].slice(0, 16));
        setSelectedPinId(added[0].id);
        setAutoRotate(false);
        setSearchQuery('');
        onNotify('Global Beacon Plotted', `Located ${added.length} live intelligence markers for "${q}".`, 'success');
      } else {
        onNotify('Global Intelligence', `No geographic or live web match found for "${q}".`, 'info');
      }
    } catch (err: any) {
      onNotify('Global Search Error', err?.message || 'Unable to resolve global intelligence query.', 'alert');
    } finally {
      setSearching(false);
    }
  };

  const handleSaveSelectedToVault = () => {
    if (!selectedPin || !onSaveLocalKnowledgeDoc) return;
    onSaveLocalKnowledgeDoc({
      id: `globe_intel_${Date.now()}`,
      title: `Global Intel: ${selectedPin.label}`,
      category: 'Intelligence',
      snippet: selectedPin.summary.slice(0, 180),
      content: `# ${selectedPin.label}\n\n- **Region:** ${selectedPin.region}\n- **Coordinates:** ${selectedPin.lat.toFixed(2)}°, ${selectedPin.lon.toFixed(2)}°\n- **Source:** ${selectedPin.source || 'Live Intelligence'}\n${selectedPin.url ? `- **Reference:** ${selectedPin.url}\n` : ''}\n## Intelligence Brief\n\n${selectedPin.summary}\n`,
      tags: ['global-intelligence', selectedPin.category],
      updatedAt: new Date().toLocaleDateString(),
    });
    onNotify('Saved to Knowledge Vault', `Archived "${selectedPin.label}" to your Knowledge Base.`, 'success');
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Top Immersive Header Strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono tracking-[0.2em] uppercase text-cyan-300/80">
            Planetary Intelligence Surface
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-1">
            Global Intelligence 3D Globe
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Live geocoded headlines, regional research markers, and atmospheric telemetry plotted on an interactive orbital sphere.
          </p>
        </div>

        {/* Live Geo + Intel Search Form */}
        <form onSubmit={handleGlobalSearch} className="flex items-center gap-2 w-full lg:w-[440px]">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-cyan-300/80" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Plot city, region, or live global topic (e.g. Dubai AI Summit)..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#070E1D] border border-cyan-400/25 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !searchQuery.trim()}
            className="px-4 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors"
          >
            {searching ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />}
            <span>Plot Intel</span>
          </button>
          <button
            type="button"
            onClick={loadLiveFeed}
            disabled={loadingFeed}
            title="Refresh live global wire"
            className="p-2.5 rounded-xl border border-slate-700/80 bg-[#081020] text-slate-300 hover:text-cyan-300 hover:border-cyan-400/40 transition-colors"
          >
            <RefreshCw size={14} className={loadingFeed ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('maps_explorer')}
            className="px-3 py-2.5 rounded-xl border border-cyan-400/35 bg-cyan-950/40 text-cyan-200 hover:bg-cyan-400/20 text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors"
          >
            <MapPin size={14} />
            <span>Maps Explorer</span>
          </button>
        </form>
      </div>

      {/* Full-Viewport 3D Interactive Globe Stage */}
      <div className="relative w-full h-[520px] sm:h-[580px] rounded-2xl overflow-hidden border border-cyan-400/20 bg-[#030712] shadow-[0_24px_80px_-24px_rgba(14,165,233,0.28)]">
        <GlobalIntelGlobe
          pins={allPins}
          selectedPinId={selectedPin?.id || null}
          onSelectPin={(pin) => {
            setSelectedPinId(pin.id);
            setAutoRotate(false);
          }}
          autoRotate={autoRotate}
          showArcs={showArcs}
          showAtmosphere={showAtmosphere}
          resetTrigger={resetTrigger}
        />

        {/* Subtle Top-Left Coordinates Readout (no backdrop-blur over WebGL) */}
        <div className="pointer-events-none absolute top-4 left-4 z-10 px-3.5 py-2 rounded-xl bg-[#050B18]/88 border border-cyan-400/20 text-xs">
          <div className="flex items-center gap-2 text-cyan-200 font-medium">
            <Radio size={13} className="text-cyan-400" />
            <span>{allPins.length} Active Global Beacons</span>
          </div>
          {selectedPin && (
            <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
              {selectedPin.region} · {selectedPin.lat.toFixed(2)}°, {selectedPin.lon.toFixed(2)}°
            </div>
          )}
        </div>

        {/* Collapsible Bottom Control Dock (strictly no backdrop-blur over WebGL) */}
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-10 max-w-[94%]">
          <div className="rounded-xl bg-[#050C1B]/92 border border-cyan-400/25 shadow-2xl px-3 py-2 flex items-center gap-2 flex-wrap justify-center">
            <button
              type="button"
              onClick={() => setDockExpanded((v) => !v)}
              className="px-2 py-1 rounded-lg text-[11px] font-medium text-cyan-200 hover:bg-cyan-400/10 flex items-center gap-1 whitespace-nowrap"
            >
              {dockExpanded ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              <span>Orbital Controls</span>
            </button>

            {dockExpanded && (
              <>
                <span className="h-4 w-px bg-slate-700/80" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => setAutoRotate((v) => !v)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                    autoRotate
                      ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/40'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {autoRotate ? 'Auto-Orbit On' : 'Auto-Orbit Off'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowArcs((v) => !v)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                    showArcs
                      ? 'bg-amber-400/15 text-amber-200 border border-amber-400/35'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  Geodesic Arcs
                </button>
                <button
                  type="button"
                  onClick={() => setShowAtmosphere((v) => !v)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                    showAtmosphere
                      ? 'bg-indigo-400/15 text-indigo-200 border border-indigo-400/35'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  Atmosphere
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetTrigger((n) => n + 1);
                    setAutoRotate(true);
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] text-slate-300 hover:text-white hover:bg-slate-800 flex items-center gap-1 whitespace-nowrap"
                >
                  <RotateCcw size={12} />
                  <span>Reset View</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Below-Canvas Inspection & Live Wire Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Selected Beacon Intelligence Dossier */}
        <div className="lg:col-span-5 rounded-2xl border border-cyan-400/20 bg-[#070D1B]/80 p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-cyan-300/90 flex items-center gap-1.5">
                <MapPin size={13} />
                <span>{selectedPin ? selectedPin.region : 'Select a beacon on the globe'}</span>
              </div>
              <h2 className="text-lg font-semibold text-white mt-1 leading-snug">
                {selectedPin ? selectedPin.label : 'Awaiting Live Signal'}
              </h2>
            </div>
          </div>

          {selectedPin ? (
            <>
              <p className="text-sm text-slate-300 leading-relaxed">{selectedPin.summary}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 font-mono tabular-nums pt-1 border-t border-slate-800/80">
                <span>Lat {selectedPin.lat.toFixed(2)}°</span>
                <span aria-hidden="true">·</span>
                <span>Lon {selectedPin.lon.toFixed(2)}°</span>
                {selectedPin.source && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans text-slate-300">{selectedPin.source}</span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                {selectedPin.url && (
                  <a
                    href={selectedPin.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 hover:bg-cyan-300 transition-colors"
                  >
                    <ExternalLink size={13} />
                    <span>Open Source</span>
                  </a>
                )}
                {onLaunchUniversalSearch && (
                  <button
                    type="button"
                    onClick={() => onLaunchUniversalSearch(selectedPin.label)}
                    className="px-3.5 py-2 rounded-xl border border-cyan-400/35 text-cyan-200 hover:bg-cyan-400/10 text-xs font-medium flex items-center gap-1.5 transition-colors"
                  >
                    <Compass size={13} />
                    <span>Deep Research</span>
                  </button>
                )}
                {onSaveLocalKnowledgeDoc && (
                  <button
                    type="button"
                    onClick={handleSaveSelectedToVault}
                    className="px-3.5 py-2 rounded-xl border border-slate-700 text-slate-200 hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5 transition-colors"
                  >
                    <BookmarkPlus size={13} />
                    <span>Save to Vault</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-400">
              Click any luminous spire on the 3D globe or plot a region above to inspect live intelligence.
            </p>
          )}
        </div>

        {/* Live Global Intelligence Feed List */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-800/90 bg-[#060B17]/80 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">Live Global Intelligence Stream</h3>
              <p className="text-xs text-slate-400">
                Select any live event to lock orbital camera coordinates onto its region.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('research')}
              className="text-xs text-cyan-300 hover:text-cyan-200 font-medium"
            >
              Open Research Lab →
            </button>
          </div>

          {loadingFeed && allPins.length === 0 ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 size={15} className="animate-spin text-cyan-400" />
              <span>Synchronizing live global feeds...</span>
            </div>
          ) : allPins.length === 0 ? (
            <div className="py-8 text-xs text-slate-400">
              No live headlines returned right now. Use the Plot Intel bar above to geocode and research any city or topic live.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70 max-h-[340px] overflow-y-auto pr-1">
              {allPins.map((pin) => {
                const active = selectedPin?.id === pin.id;
                return (
                  <button
                    key={pin.id}
                    type="button"
                    onClick={() => {
                      setSelectedPinId(pin.id);
                      setAutoRotate(false);
                    }}
                    className={`w-full text-left py-3 px-3 rounded-xl transition-colors flex items-start justify-between gap-4 ${
                      active ? 'bg-cyan-400/10' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className={`text-sm font-medium truncate ${active ? 'text-cyan-200' : 'text-slate-100'}`}>
                        {pin.label}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
                        <span>{pin.region}</span>
                        <span aria-hidden="true">·</span>
                        <span>{pin.source || pin.category}</span>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                      {pin.lat.toFixed(1)}°, {pin.lon.toFixed(1)}°
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
