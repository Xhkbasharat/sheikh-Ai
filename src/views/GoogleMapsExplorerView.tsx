import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import type { NavigationTab, UniversalWorkspaceLaunch } from '../types/database';

interface GoogleMapsExplorerViewProps {
  onNavigate?: (tab: NavigationTab) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
  launchRequest?: UniversalWorkspaceLaunch | null;
  onResultReady?: (summary: string, title?: string) => void;
}

type TravelModeValue = 'DRIVING' | 'WALKING' | 'BICYCLING' | 'TRANSIT';

interface SelectedPlaceInfo {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: { lat: number; lng: number };
  rating?: number | null;
  userRatingCount?: number | null;
  websiteURI?: string | null;
  googleMapsURI?: string | null;
}

interface RouteSummaryInfo {
  distanceMeters: number;
  durationMillis: number;
  originLabel: string;
  destinationLabel: string;
  travelMode: TravelModeValue;
}

interface GroundedPlaceCard {
  title: string;
  uri: string;
  reviewSnippets: string[];
}

function isQuotaError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '');
  const status = (err as any)?.status || (err as any)?.code;
  return (
    status === 429 ||
    status === 'OVER_QUERY_LIMIT' ||
    status === 'RESOURCE_EXHAUSTED' ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('429')
  );
}

function dispatchMapsQuotaExceeded() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

interface MapsPolylineLike {
  setMap: (map: unknown) => void;
  setOptions: (opts: Record<string, unknown>) => void;
}

interface AutocompleteSuggestionLike {
  placePrediction?: {
    placeId?: string;
    text?: { text: string };
    mainText?: { text: string };
    secondaryText?: { text: string };
    toPlace: () => {
      id?: string;
      displayName?: string;
      formattedAddress?: string;
      location?: { lat: () => number; lng: () => number };
      viewport?: unknown;
      rating?: number | null;
      userRatingCount?: number | null;
      websiteURI?: string | null;
      googleMapsURI?: string | null;
      fetchFields: (opts: { fields: string[] }) => Promise<unknown>;
    };
  };
}

// Zero-Legacy Places API (New) Autocomplete Hook using AutocompleteSessionToken
function useAutocompleteSuggestions(inputString: string) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<unknown>(null);
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestionLike[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = inputString.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib as any;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new AutocompleteSessionToken();
        }
        setIsLoading(true);
        const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current,
        });
        if (!cancelled) {
          setSuggestions((res?.suggestions || []) as AutocompleteSuggestionLike[]);
        }
      } catch (err) {
        if (isQuotaError(err)) {
          dispatchMapsQuotaExceeded();
        }
        if (!cancelled) {
          setSuggestions([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, inputString]);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    setSuggestions([]);
  }, []);

  return { suggestions, isLoading, resetSession };
}

// Modern Routes API renderer using Route.computeRoutes() (Zero-Legacy)
const RouteDisplayLayer: React.FC<{
  origin: string;
  destination: string;
  travelMode: TravelModeValue;
  routeTrigger: number;
  onRouteComputed: (summary: RouteSummaryInfo | null, err?: string | null) => void;
}> = ({ origin, destination, travelMode, routeTrigger, onRouteComputed }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<MapsPolylineLike[]>([]);

  useEffect(() => {
    if (!routesLib || !map || !origin.trim() || !destination.trim() || routeTrigger === 0) return;

    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    let cancelled = false;

    const request = {
      origin: origin.trim(),
      destination: destination.trim(),
      travelMode,
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
    };

    (routesLib.Route as any)
      .computeRoutes(request)
      .then(({ routes }: { routes?: any[] }) => {
        if (cancelled) return;
        const primaryRoute = routes?.[0];
        if (!primaryRoute) {
          onRouteComputed(null, 'No route found between those locations.');
          return;
        }

        const newPolylines: MapsPolylineLike[] = primaryRoute.createPolylines?.() || [];
        newPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor: '#00d4ff',
            strokeOpacity: 0.92,
            strokeWeight: 6,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        onRouteComputed(
          {
            distanceMeters: Number(primaryRoute.distanceMeters || 0),
            durationMillis: Number(primaryRoute.durationMillis || 0),
            originLabel: origin.trim(),
            destinationLabel: destination.trim(),
            travelMode,
          },
          null
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isQuotaError(err)) {
          dispatchMapsQuotaExceeded();
        }
        onRouteComputed(null, (err as any)?.message || 'Unable to compute route right now.');
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [routesLib, map, origin, destination, travelMode, routeTrigger, onRouteComputed]);

  return null;
};

// Camera panner helper inside APIProvider
const MapViewportController: React.FC<{
  targetLocation: { lat: number; lng: number } | null;
  targetViewport: unknown;
}> = ({ targetLocation, targetViewport }) => {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    if (targetViewport) {
      map.fitBounds(targetViewport as any);
    } else if (targetLocation) {
      map.panTo(targetLocation);
      map.setZoom(14);
    }
  }, [map, targetLocation, targetViewport]);

  return null;
};

// Inner interactive explorer rendered inside <APIProvider>
const InteractiveMapsSurface: React.FC<{
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
  initialQuery?: string;
  launchId?: string;
  onResultReady?: (summary: string, title?: string) => void;
}> = ({ onNotify, initialQuery, launchId, onResultReady }) => {
  const placesLib = useMapsLibrary('places');

  const [panelTab, setPanelTab] = useState<'places' | 'routes' | 'grounding'>('places');
  const [searchInput, setSearchInput] = useState(initialQuery || '');
  const { suggestions, isLoading: suggestionsLoading, resetSession } = useAutocompleteSuggestions(searchInput);
  const autoSearchDoneRef = useRef<string | null>(null);

  const [pinnedPlaces, setPinnedPlaces] = useState<SelectedPlaceInfo[]>([]);
  const [activePlace, setActivePlace] = useState<SelectedPlaceInfo | null>(null);
  const [targetLocation, setTargetLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [targetViewport, setTargetViewport] = useState<unknown>(null);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingUser, setLocatingUser] = useState(false);

  // Route planning state
  const [routeOrigin, setRouteOrigin] = useState('');
  const [routeDest, setRouteDest] = useState('');
  const [travelMode, setTravelMode] = useState<TravelModeValue>('DRIVING');
  const [routeTrigger, setRouteTrigger] = useState(0);
  const [routeSummary, setRouteSummary] = useState<RouteSummaryInfo | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeBusy, setRouteBusy] = useState(false);

  // Gemini Google Maps Grounding state
  const [groundingQuery, setGroundingQuery] = useState('');
  const [groundingBusy, setGroundingBusy] = useState(false);
  const [groundingAnswer, setGroundingAnswer] = useState('');
  const [groundedPlaces, setGroundedPlaces] = useState<GroundedPlaceCard[]>([]);
  const [groundingError, setGroundingError] = useState<string | null>(null);

  const handleSelectSuggestion = useCallback(
    async (suggestion: AutocompleteSuggestionLike) => {
      if (!placesLib || !suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: [
            'displayName',
            'formattedAddress',
            'location',
            'viewport',
            'rating',
            'userRatingCount',
            'websiteURI',
            'googleMapsURI',
          ],
        });

        const loc = place.location;
        if (!loc) return;
        const coords = { lat: loc.lat(), lng: loc.lng() };
        const info: SelectedPlaceInfo = {
          id: place.id || `place_${Date.now()}`,
          displayName: place.displayName || suggestion.placePrediction.text?.text || 'Selected Place',
          formattedAddress: place.formattedAddress || '',
          location: coords,
          rating: place.rating ?? null,
          userRatingCount: place.userRatingCount ?? null,
          websiteURI: place.websiteURI ?? null,
          googleMapsURI: place.googleMapsURI ?? null,
        };

        setPinnedPlaces((prev) => [info, ...prev.filter((p) => p.id !== info.id)].slice(0, 12));
        setActivePlace(info);
        setTargetLocation(coords);
        setTargetViewport(place.viewport || null);
        setSearchInput(info.displayName);
        resetSession();
        onResultReady?.(
          `Centered interactive Google Map on ${info.displayName}${info.formattedAddress ? ` (${info.formattedAddress})` : ''}.`,
          info.displayName
        );
      } catch (err: any) {
        if (isQuotaError(err)) {
          dispatchMapsQuotaExceeded();
        }
        onNotify?.('Places Search', err?.message || 'Unable to load place details.', 'alert');
      }
    },
    [placesLib, resetSession, onNotify, onResultReady]
  );

  // Automatically resolve voice/command map launch queries using Places API (New)
  useEffect(() => {
    const cleanQ = (initialQuery || '').trim();
    const runKey = `${launchId || 'init'}:${cleanQ}`;
    if (!placesLib || !cleanQ || autoSearchDoneRef.current === runKey) return;
    autoSearchDoneRef.current = runKey;

    let cancelled = false;
    setPanelTab('places');
    setSearchInput(cleanQ);

    (async () => {
      try {
        const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib as any;
        const sessionToken = new AutocompleteSessionToken();
        const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: cleanQ,
          sessionToken,
        });
        if (cancelled) return;
        const first = (res?.suggestions || [])[0] as AutocompleteSuggestionLike | undefined;
        if (first?.placePrediction) {
          await handleSelectSuggestion(first);
        }
      } catch (err) {
        if (isQuotaError(err)) {
          dispatchMapsQuotaExceeded();
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [placesLib, initialQuery, launchId, handleSelectSuggestion]);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      onNotify?.('Geolocation', 'Browser geolocation is unavailable in this environment.', 'alert');
      return;
    }
    setLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserCoords(coords);
        setTargetViewport(null);
        setTargetLocation(coords);
        setLocatingUser(false);
        onNotify?.('Location Locked', 'Centered map on your current GPS coordinates.', 'success');
      },
      (err) => {
        setLocatingUser(false);
        onNotify?.('Geolocation', err.message || 'Location permission was denied.', 'alert');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleComputeRoute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!routeOrigin.trim() || !routeDest.trim()) return;
    setRouteBusy(true);
    setRouteError(null);
    setRouteTrigger((n) => n + 1);
  };

  const handleRouteResult = useCallback((summary: RouteSummaryInfo | null, err?: string | null) => {
    setRouteBusy(false);
    setRouteSummary(summary);
    setRouteError(err || null);
  }, []);

  const handleMapsGrounding = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = groundingQuery.trim();
    if (!q || groundingBusy) return;
    setGroundingBusy(true);
    setGroundingError(null);

    try {
      const res = await fetch('/api/gemini/maps-grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          latitude: userCoords?.lat ?? activePlace?.location.lat ?? undefined,
          longitude: userCoords?.lng ?? activePlace?.location.lng ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429) {
          dispatchMapsQuotaExceeded();
        }
        throw new Error(data?.error || `Maps Grounding failed (${res.status})`);
      }
      setGroundingAnswer(data.text || '');
      setGroundedPlaces(Array.isArray(data.places) ? data.places : []);
    } catch (err: any) {
      setGroundingError(err?.message || 'Unable to reach Gemini Google Maps Grounding.');
    } finally {
      setGroundingBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Left Interactive Control Panel */}
      <div className="xl:col-span-4 titanium-panel rounded-2xl border border-slate-800/80 flex flex-col overflow-hidden min-h-[560px]">
        <div className="p-3.5 border-b border-slate-800/80 flex items-center gap-1.5 bg-[#070B14]/90">
          {[
            { id: 'places' as const, label: 'Places Search', icon: <Search size={13} /> },
            { id: 'routes' as const, label: 'Routes', icon: <RouteIcon size={13} /> },
            { id: 'grounding' as const, label: 'AI Maps Data', icon: <Sparkles size={13} /> },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPanelTab(tab.id)}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-mono transition-colors ${
                panelTab === tab.id
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/50 font-semibold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/70 border border-transparent'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* TAB 1: PLACES API (NEW) AUTOCOMPLETE */}
        {panelTab === 'places' && (
          <div className="p-4 flex-1 flex flex-col gap-3 overflow-y-auto">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-3 text-cyan-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search cities, landmarks, cafes, addresses..."
                className="w-full bg-[#050811] border border-slate-700/80 focus:border-cyan-400 rounded-xl pl-9 pr-9 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 outline-hidden"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    resetSession();
                  }}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-100"
                  aria-label="Clear place search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {suggestionsLoading && (
              <div className="flex items-center gap-2 text-[11px] font-mono text-cyan-300 px-1">
                <Loader2 size={12} className="animate-spin" />
                <span>Searching Google Places...</span>
              </div>
            )}

            {suggestions.length > 0 && (
              <ul className="rounded-xl border border-cyan-500/30 bg-[#060A14] divide-y divide-slate-800/70 overflow-hidden">
                {suggestions.map((suggestion, idx) => (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(suggestion)}
                      className="w-full text-left px-3 py-2.5 hover:bg-cyan-500/10 transition-colors flex items-start gap-2.5"
                    >
                      <MapPin size={14} className="text-cyan-400 mt-0.5 shrink-0" />
                      <span className="text-xs text-slate-200 leading-snug">
                        {suggestion.placePrediction?.text?.text}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {activePlace && (
              <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/20 p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-100">{activePlace.displayName}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{activePlace.formattedAddress}</div>
                  </div>
                  {typeof activePlace.rating === 'number' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-mono shrink-0">
                      <Star size={11} className="fill-amber-300" />
                      {activePlace.rating.toFixed(1)}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setRouteDest(activePlace.formattedAddress || activePlace.displayName);
                      setPanelTab('routes');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 text-[11px] font-mono"
                  >
                    <Navigation size={12} />
                    <span>Route Here</span>
                  </button>
                  {activePlace.googleMapsURI && (
                    <a
                      href={activePlace.googleMapsURI}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:border-cyan-400/50 text-[11px] font-mono"
                    >
                      <ExternalLink size={12} />
                      <span>Open in Maps</span>
                    </a>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400">
                <span>Pinned Places ({pinnedPlaces.length})</span>
                <button
                  type="button"
                  onClick={handleLocateMe}
                  disabled={locatingUser}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200"
                >
                  {locatingUser ? <Loader2 size={11} className="animate-spin" /> : <LocateFixed size={11} />}
                  <span>My GPS</span>
                </button>
              </div>
              {pinnedPlaces.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                  Search any real-world location above to drop an interactive Advanced Marker pin and inspect live Google Places data.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {pinnedPlaces.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setActivePlace(p);
                        setTargetViewport(null);
                        setTargetLocation(p.location);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                        activePlace?.id === p.id
                          ? 'bg-cyan-950/35 border-cyan-500/40 text-slate-100'
                          : 'bg-[#070B14] border-slate-800/80 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-medium truncate">{p.displayName}</div>
                      <div className="text-[11px] text-slate-500 truncate">{p.formattedAddress}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: ROUTES API COMPUTE ROUTES */}
        {panelTab === 'routes' && (
          <form onSubmit={handleComputeRoute} className="p-4 flex-1 flex flex-col gap-3">
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400 mb-1">
                Origin
              </label>
              <input
                type="text"
                value={routeOrigin}
                onChange={(e) => setRouteOrigin(e.target.value)}
                placeholder="e.g. San Francisco Ferry Building"
                className="w-full bg-[#050811] border border-slate-700/80 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-slate-100 outline-hidden"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400 mb-1">
                Destination
              </label>
              <input
                type="text"
                value={routeDest}
                onChange={(e) => setRouteDest(e.target.value)}
                placeholder="e.g. Golden Gate Bridge"
                className="w-full bg-[#050811] border border-slate-700/80 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-slate-100 outline-hidden"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400 mb-1.5">
                Travel Mode
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['DRIVING', 'WALKING', 'BICYCLING', 'TRANSIT'] as TravelModeValue[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setTravelMode(mode)}
                    className={`px-2.5 py-2 rounded-lg text-[11px] font-mono border transition-colors ${
                      travelMode === mode
                        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200 font-semibold'
                        : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={routeBusy || !routeOrigin.trim() || !routeDest.trim()}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
            >
              {routeBusy ? <Loader2 size={14} className="animate-spin" /> : <Navigation size={14} />}
              <span>Compute Route</span>
            </button>

            {routeError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                {routeError}
              </div>
            )}

            {routeSummary && (
              <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/20 p-3.5 space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                  Active Route · {routeSummary.travelMode}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-[#060A14] border border-slate-800 p-2.5">
                    <div className="text-[10px] font-mono text-slate-400">DISTANCE</div>
                    <div className="text-base font-semibold text-slate-100 tabular-nums">
                      {(routeSummary.distanceMeters / 1000).toFixed(2)} km
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#060A14] border border-slate-800 p-2.5">
                    <div className="text-[10px] font-mono text-slate-400">ETA</div>
                    <div className="text-base font-semibold text-cyan-300 tabular-nums">
                      {Math.max(1, Math.round(routeSummary.durationMillis / 60000))} min
                    </div>
                  </div>
                </div>
              </div>
            )}
          </form>
        )}

        {/* TAB 3: GEMINI GOOGLE MAPS GROUNDING */}
        {panelTab === 'grounding' && (
          <div className="p-4 flex-1 flex flex-col gap-3 overflow-y-auto">
            <form onSubmit={handleMapsGrounding} className="space-y-2.5">
              <div className="text-[11px] text-slate-400 leading-relaxed">
                Ask Gemini 4 Hydrogen with live Google Maps grounding about nearby restaurants, neighborhoods, hours, or attractions.
              </div>
              <textarea
                rows={2}
                value={groundingQuery}
                onChange={(e) => setGroundingQuery(e.target.value)}
                placeholder="e.g. Best specialty coffee shops near downtown Tokyo with late evening hours"
                className="w-full bg-[#050811] border border-slate-700/80 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 outline-hidden resize-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={groundingBusy || !groundingQuery.trim()}
                  className="flex-1 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5"
                >
                  {groundingBusy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  <span>Query Google Maps Data</span>
                </button>
                <button
                  type="button"
                  onClick={handleLocateMe}
                  disabled={locatingUser}
                  title="Attach my GPS location"
                  className="px-2.5 py-2 rounded-xl bg-[#070B14] border border-slate-700 text-cyan-300 hover:border-cyan-400 text-xs"
                >
                  <LocateFixed size={14} />
                </button>
              </div>
            </form>

            {groundingError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                {groundingError}
              </div>
            )}

            {groundingAnswer && (
              <div className="rounded-xl border border-slate-800 bg-[#060A14] p-3 text-xs text-slate-200">
                <MarkdownRenderer content={groundingAnswer} />
              </div>
            )}

            {groundedPlaces.length > 0 && (
              <div className="space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                  Verified Google Maps Sources ({groundedPlaces.length})
                </div>
                {groundedPlaces.map((place, idx) => (
                  <div key={`${place.uri}_${idx}`} className="rounded-xl border border-slate-800 bg-[#070C17] p-2.5 space-y-1">
                    <a
                      href={place.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200"
                    >
                      <MapPin size={12} className="shrink-0" />
                      <span>{place.title}</span>
                      <ExternalLink size={11} className="shrink-0" />
                    </a>
                    {place.reviewSnippets.map((snippet, sIdx) => (
                      <p key={sIdx} className="text-[11px] text-slate-400 italic leading-snug">
                        “{snippet}”
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Interactive Google Map Viewport (Explicit CSS Height per CF2) */}
      <div className="xl:col-span-8 titanium-panel rounded-2xl border border-slate-800/80 overflow-hidden relative h-[560px] lg:h-[640px]">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: 37.7749, lng: -122.4194 }}
          defaultZoom={12}
          gestureHandling="greedy"
          colorScheme="DARK"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          <MapViewportController targetLocation={targetLocation} targetViewport={targetViewport} />
          <RouteDisplayLayer
            origin={routeOrigin}
            destination={routeDest}
            travelMode={travelMode}
            routeTrigger={routeTrigger}
            onRouteComputed={handleRouteResult}
          />

          {userCoords && (
            <AdvancedMarker position={userCoords} title="Current Location">
              <Pin background="#22d3ee" borderColor="#083344" glyphColor="#083344" />
            </AdvancedMarker>
          )}

          {pinnedPlaces.map((place) => (
            <AdvancedMarker
              key={place.id}
              position={place.location}
              title={place.displayName}
              onClick={() => setActivePlace(place)}
            >
              <Pin
                background={activePlace?.id === place.id ? '#00e5ff' : '#38bdf8'}
                borderColor="#0f172a"
                glyphColor="#0f172a"
              />
            </AdvancedMarker>
          ))}

          {activePlace && (
            <InfoWindow position={activePlace.location} onCloseClick={() => setActivePlace(null)}>
              <div className="p-1 text-slate-900 max-w-[240px]">
                <div className="font-semibold text-xs">{activePlace.displayName}</div>
                {activePlace.formattedAddress && (
                  <div className="text-[11px] text-slate-600 mt-0.5">{activePlace.formattedAddress}</div>
                )}
                {activePlace.googleMapsURI && (
                  <a
                    href={activePlace.googleMapsURI}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block mt-1.5 text-[11px] font-medium text-blue-600 underline"
                  >
                    View on Google Maps
                  </a>
                )}
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
    </div>
  );
};

export const GoogleMapsExplorerView: React.FC<GoogleMapsExplorerViewProps> = ({
  onNavigate,
  onNotify,
  launchRequest,
  onResultReady,
}) => {
  const [apiKey, setApiKey] = useState<string>(() => (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '');
  const [loadingKey, setLoadingKey] = useState<boolean>(() => !import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  const initialPlaceQuery =
    launchRequest?.workspace === 'maps_explorer'
      ? String(launchRequest.extractedParams?.mapQuery || launchRequest.extractedParams?.query || launchRequest.prompt || '').trim()
      : '';

  useEffect(() => {
    if (apiKey) return;
    fetch('/api/maps/config')
      .then((r) => r.json())
      .then((d) => {
        if (d?.apiKey) setApiKey(String(d.apiKey));
      })
      .catch(() => {})
      .finally(() => setLoadingKey(false));
  }, [apiKey]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-cyan-400">
            Geospatial Command · Maps Platform + Gemini Grounding
          </div>
          <h1 className="text-xl font-semibold text-[var(--sheikh-text-strong)] tracking-tight">
            Google Maps Explorer
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('global_intelligence')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--sheikh-surface)] border border-[var(--sheikh-border)] hover:border-cyan-400/50 text-xs text-[var(--sheikh-text)] transition-colors"
            >
              <Compass size={14} className="text-cyan-400" />
              <span>3D Orbital Globe</span>
            </button>
          )}
        </div>
      </div>

      {loadingKey ? (
        <div className="titanium-panel rounded-2xl border border-slate-800/80 h-[560px] flex items-center justify-center gap-2 text-xs font-mono text-cyan-300">
          <Loader2 size={16} className="animate-spin" />
          <span>Initializing Google Maps Platform...</span>
        </div>
      ) : !apiKey ? (
        <div className="titanium-panel rounded-2xl border border-amber-500/35 p-8 text-center space-y-2">
          <div className="text-sm font-semibold text-amber-200">Google Maps API Key Not Available</div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Enable Google Maps Platform in AI Studio to render interactive maps, Places search, and real-time routing.
          </p>
        </div>
      ) : (
        <APIProvider apiKey={apiKey} language="en" region="US">
          <InteractiveMapsSurface
            onNotify={onNotify}
            initialQuery={initialPlaceQuery}
            launchId={launchRequest?.id}
            onResultReady={onResultReady}
          />
        </APIProvider>
      )}
    </div>
  );
};
