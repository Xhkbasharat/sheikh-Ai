import { GoogleGenAI } from '@google/genai';
import { appCache } from './cacheService.ts';

export type EarthFeedStatus = 'LIVE' | 'CACHED' | 'UNAVAILABLE';

export interface EarthFeedAttribution {
  source: string;
  status: EarthFeedStatus;
  fetchedAt: string;
  freshnessLabel: string;
  detail?: string;
}

export interface EarthLocationIntel {
  query: string;
  name: string;
  displayName: string;
  country: string;
  countryCode: string | null;
  region: string | null;
  category: string | null;
  lat: number;
  lon: number;
  zoomDistance: number;
  boundingBox: [number, number, number, number] | null; // [south, north, west, east]
  boundaryRings: Array<Array<[number, number]>>; // [lon, lat][] simplified rings
  boundaryAvailable: boolean;
  localTime: {
    iso: string;
    formatted: string;
    timezone: string;
    utcOffsetLabel: string;
    isDaylight: boolean;
    sunrise: string | null;
    sunset: string | null;
  } | null;
  weather: {
    temperatureC: number;
    apparentTempC: number | null;
    humidityPercent: number | null;
    windSpeedKmh: number | null;
    precipitationMm: number | null;
    weatherCode: number | null;
    conditionLabel: string;
    severeAlert: string | null;
  } | null;
  countryProfile: {
    capital: string | null;
    population: number | null;
    areaKm2: number | null;
    subregion: string | null;
    currencies: string[];
    languages: string[];
  } | null;
  nearbyEarthquakes: EarthQuakeEvent[];
  attribution: EarthFeedAttribution[];
  summaryText: string;
}

export interface EarthQuakeEvent {
  id: string;
  title: string;
  place: string;
  magnitude: number;
  depthKm: number;
  lat: number;
  lon: number;
  timeIso: string;
  url: string;
  tsunami: boolean;
  source: string;
}

export interface EarthDisasterEvent {
  id: string;
  title: string;
  category: string;
  lat: number;
  lon: number;
  dateIso: string;
  url: string;
  source: string;
}

export interface EarthWeatherAlert {
  id: string;
  title: string;
  severity: 'extreme' | 'severe' | 'moderate' | 'advisory';
  area: string;
  lat: number | null;
  lon: number | null;
  source: string;
  expiresIso: string | null;
  description: string;
}

export interface EarthConditionsBundle {
  fetchedAt: string;
  solarSubpoint: {
    lat: number;
    lon: number;
    declinationDeg: number;
    utcIso: string;
  };
  focusedWeather: {
    locationName: string;
    lat: number;
    lon: number;
    temperatureC: number;
    windSpeedKmh: number;
    humidityPercent: number;
    conditionLabel: string;
    timezone: string;
    sunrise: string | null;
    sunset: string | null;
  } | null;
  globalWeatherHubs: Array<{
    name: string;
    lat: number;
    lon: number;
    temperatureC: number | null;
    conditionLabel: string;
    windSpeedKmh: number | null;
    isDay: boolean;
    localTime: string;
    sunrise: string | null;
    sunset: string | null;
    timezone: string;
  }>;
  earthquakes: EarthQuakeEvent[];
  disasters: EarthDisasterEvent[];
  severeAlerts: EarthWeatherAlert[];
  attribution: EarthFeedAttribution[];
}

export interface TrackedSatelliteItem {
  noradId: number;
  name: string;
  category: string;
  lat: number;
  lon: number;
  altitudeKm: number;
  velocityKmh: number;
  inclinationDeg: number | null;
  periodMinutes: number | null;
  visibility: string;
  epochIso: string;
  source: string;
  isRealTelemetry: boolean;
  groundTrack: Array<[number, number]>; // [lon, lat][]
}

export interface SatelliteExplorerBundle {
  fetchedAt: string;
  satellites: TrackedSatelliteItem[];
  earthObservationLayers: Array<{
    id: string;
    title: string;
    provider: string;
    cadence: string;
    wmtsTemplateUrl: string;
    description: string;
  }>;
  authenticityNotice: string;
  attribution: EarthFeedAttribution[];
}

export interface GlobalNewsMarker {
  id: string;
  title: string;
  summary: string;
  region: string;
  country: string | null;
  lat: number;
  lon: number;
  sourceName: string;
  url: string;
  publishedAt: string;
  isVerifiedSource: boolean;
}

export interface GlobalNewsBundle {
  fetchedAt: string;
  regionFilter: string;
  articles: GlobalNewsMarker[];
  attribution: EarthFeedAttribution[];
}

export interface CountryAnalyticsSeriesPoint {
  year: number;
  gdpTrillionsUsd: number | null;
  gdpPerCapitaUsd: number | null;
  populationMillions: number | null;
}

export interface CountryAnalyticsRecord {
  iso3: string;
  iso2: string;
  name: string;
  region: string;
  subregion: string;
  capital: string;
  lat: number;
  lon: number;
  population: number;
  areaKm2: number;
  latestGdpUsd: number | null;
  latestGdpYear: number | null;
  latestGdpPerCapitaUsd: number | null;
  latestGdpPerCapitaYear: number | null;
  latestPopulationYear: number | null;
  history: CountryAnalyticsSeriesPoint[];
  sourceLabel: string;
}

export interface GlobalAnalyticsBundle {
  fetchedAt: string;
  countries: CountryAnalyticsRecord[];
  availableCountryPresets: Array<{ iso3: string; name: string }>;
  attribution: EarthFeedAttribution[];
}

const REQUEST_TIMEOUT_MS = 6500;
const NOMINATIM_UA = 'SheikhAILivingEarth/1.0 (+https://sheikh-ai.local)';
let lastGdeltRequestMs = 0;

const WMO_LABELS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Light rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Heavy freezing rain',
  71: 'Light snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  85: 'Light snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Severe thunderstorm with hail',
};

const GLOBAL_TIME_WEATHER_HUBS: Array<{ name: string; lat: number; lon: number; timezone: string }> = [
  { name: 'Srinagar', lat: 34.0837, lon: 74.7973, timezone: 'Asia/Kolkata' },
  { name: 'New Delhi', lat: 28.6139, lon: 77.209, timezone: 'Asia/Kolkata' },
  { name: 'Dubai', lat: 25.2048, lon: 55.2708, timezone: 'Asia/Dubai' },
  { name: 'London', lat: 51.5074, lon: -0.1278, timezone: 'Europe/London' },
  { name: 'New York', lat: 40.7128, lon: -74.006, timezone: 'America/New_York' },
  { name: 'Tokyo', lat: 35.6762, lon: 139.6503, timezone: 'Asia/Tokyo' },
  { name: 'Singapore', lat: 1.3521, lon: 103.8198, timezone: 'Asia/Singapore' },
  { name: 'Sydney', lat: -33.8688, lon: 151.2093, timezone: 'Australia/Sydney' },
];

const DEFAULT_ANALYTICS_COUNTRIES = ['IND', 'JPN', 'USA', 'DEU', 'GBR', 'ARE'];

const ANALYTICS_PRESET_COUNTRIES = [
  { iso3: 'IND', name: 'India' },
  { iso3: 'JPN', name: 'Japan' },
  { iso3: 'USA', name: 'United States' },
  { iso3: 'DEU', name: 'Germany' },
  { iso3: 'GBR', name: 'United Kingdom' },
  { iso3: 'ARE', name: 'United Arab Emirates' },
  { iso3: 'CHN', name: 'China' },
  { iso3: 'FRA', name: 'France' },
  { iso3: 'BRA', name: 'Brazil' },
  { iso3: 'CAN', name: 'Canada' },
  { iso3: 'AUS', name: 'Australia' },
  { iso3: 'SAU', name: 'Saudi Arabia' },
];

const REGION_COORDS_LOOKUP: Array<{ keywords: RegExp; region: string; lat: number; lon: number }> = [
  { keywords: /\b(india|kashmir|srinagar|delhi|mumbai|pakistan|south asia|bangladesh|nepal)\b/i, region: 'South Asia', lat: 28.6, lon: 77.2 },
  { keywords: /\b(japan|tokyo|china|beijing|shanghai|korea|seoul|taiwan|east asia)\b/i, region: 'East Asia', lat: 35.7, lon: 139.7 },
  { keywords: /\b(middle east|uae|dubai|saudi|riyadh|israel|gaza|iran|iraq|turkey|qatar|syria|jordan)\b/i, region: 'Middle East', lat: 25.2, lon: 55.3 },
  { keywords: /\b(europe|uk|london|britain|france|paris|germany|berlin|ukraine|italy|spain|eu|brussels)\b/i, region: 'Europe', lat: 50.1, lon: 8.6 },
  { keywords: /\b(us|u\.s\.|usa|united states|america|new york|washington|california|canada|mexico|brazil)\b/i, region: 'Americas', lat: 38.9, lon: -77.0 },
  { keywords: /\b(africa|egypt|cairo|nigeria|kenya|south africa|ethiopia|morocco)\b/i, region: 'Africa', lat: 6.5, lon: 18.0 },
  { keywords: /\b(australia|sydney|zealand|pacific|oceania|singapore|indonesia)\b/i, region: 'Asia-Pacific', lat: -25.3, lon: 133.8 },
];

async function fetchJsonWithTimeout<T>(url: string, headers: Record<string, string> = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...headers,
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * NOAA-accurate analytical solar subpoint & Greenwich Hour Angle for real UTC Day/Night Terminator.
 */
export function computeSolarSubpointUtc(date = new Date()): {
  lat: number;
  lon: number;
  declinationDeg: number;
  utcIso: string;
} {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = Math.floor((date.getTime() - startOfYear) / 86400000);
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  // Fractional year gamma (radians)
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcHours - 12) / 24);
  // Solar declination in radians
  const declRad =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  // Equation of time in minutes
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const declDeg = (declRad * 180) / Math.PI;
  // Subsolar longitude in [-180, 180]
  let subLon = 180 - (utcHours * 60 + eqTime) / 4;
  while (subLon > 180) subLon -= 360;
  while (subLon < -180) subLon += 360;

  return {
    lat: Number(declDeg.toFixed(3)),
    lon: Number(subLon.toFixed(3)),
    declinationDeg: Number(declDeg.toFixed(3)),
    utcIso: date.toISOString(),
  };
}

function formatLocalTimeForZone(timezone: string): { formatted: string; utcOffsetLabel: string } {
  try {
    const now = new Date();
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(now);
    const tzPart =
      new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        timeZoneName: 'shortOffset',
      })
        .formatToParts(now)
        .find((p) => p.type === 'timeZoneName')?.value || 'UTC';
    return { formatted, utcOffsetLabel: tzPart };
  } catch {
    return { formatted: new Date().toUTCString(), utcOffsetLabel: 'UTC' };
  }
}

function simplifyRing(coords: Array<[number, number]>, maxPts = 90): Array<[number, number]> {
  if (!Array.isArray(coords) || coords.length <= maxPts) return coords;
  const step = Math.ceil(coords.length / maxPts);
  const out: Array<[number, number]> = [];
  for (let i = 0; i < coords.length; i += step) {
    out.push(coords[i]);
  }
  const last = coords[coords.length - 1];
  if (last && (out[out.length - 1]?.[0] !== last[0] || out[out.length - 1]?.[1] !== last[1])) {
    out.push(last);
  }
  return out;
}

function extractBoundaryRings(geojson: any): Array<Array<[number, number]>> {
  if (!geojson || !geojson.type || !Array.isArray(geojson.coordinates)) return [];
  const rings: Array<Array<[number, number]>> = [];
  if (geojson.type === 'Polygon') {
    const outer = geojson.coordinates[0];
    if (Array.isArray(outer) && outer.length >= 3) {
      rings.push(simplifyRing(outer.map((pt: any) => [Number(pt[0]), Number(pt[1])]), 130));
    }
  } else if (geojson.type === 'MultiPolygon') {
    // Sort by vertex count descending so largest mainland/island polygons render cleanly
    const sorted = [...geojson.coordinates]
      .filter((p) => Array.isArray(p) && Array.isArray(p[0]) && p[0].length >= 3)
      .sort((a, b) => b[0].length - a[0].length)
      .slice(0, 4);
    for (const poly of sorted) {
      rings.push(simplifyRing(poly[0].map((pt: any) => [Number(pt[0]), Number(pt[1])]), 90));
    }
  }
  return rings;
}

function computeZoomDistanceFromBbox(bbox: [number, number, number, number] | null, category: string | null): number {
  if (!bbox) return category === 'city' ? 3.55 : 3.95;
  const latSpan = Math.abs(bbox[1] - bbox[0]);
  const lonSpan = Math.abs(bbox[3] - bbox[2]);
  const span = Math.max(latSpan, lonSpan);
  if (span < 1.5) return 3.45; // City / local zoom
  if (span < 6) return 3.75; // Region / Kashmir / state
  if (span < 18) return 4.05; // Medium country (Japan / UK)
  if (span < 45) return 4.45; // Large country (India / Europe)
  return 5.1; // Continent
}

function normalizeLocationQuery(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^(?:show\s+me|take\s+me\s+to|fly\s+to|zoom\s+(?:in(?:to)?|to)|explore|locate|find|where\s+is|show)\s+/i, '')
    .replace(/\s+(?:on\s+(?:the\s+)?(?:globe|earth|map)|'s\s+location|location)\s*$/i, '')
    .replace(/[?!.]+$/g, '')
    .trim();
  if (/^kashmir$/i.test(cleaned)) return 'Jammu and Kashmir';
  if (/^middle\s+east$/i.test(cleaned)) return 'Riyadh, Middle East';
  if (/^europe$/i.test(cleaned)) return 'Frankfurt, Germany, Europe';
  return cleaned || raw.trim();
}

export async function exploreEarthLocation(params: {
  query?: string;
  lat?: number;
  lon?: number;
}): Promise<EarthLocationIntel> {
  const nowIso = new Date().toISOString();
  const hasCoords =
    typeof params.lat === 'number' &&
    Number.isFinite(params.lat) &&
    typeof params.lon === 'number' &&
    Number.isFinite(params.lon);
  const rawQuery = (params.query || '').trim();
  const normalizedQuery = hasCoords ? `${params.lat!.toFixed(3)},${params.lon!.toFixed(3)}` : normalizeLocationQuery(rawQuery);
  const cacheKey = `earth_explore_${normalizedQuery.toLowerCase()}`;

  const cached = appCache.get<EarthLocationIntel>(cacheKey);
  if (cached) {
    return {
      ...cached,
      attribution: cached.attribution.map((a: EarthFeedAttribution) => ({ ...a, status: a.status === 'LIVE' ? 'CACHED' : a.status })),
    };
  }

  const attribution: EarthFeedAttribution[] = [];
  let name = rawQuery || 'Selected Coordinates';
  let displayName = name;
  let country = '';
  let countryCode: string | null = null;
  let region: string | null = null;
  let category: string | null = null;
  let lat = hasCoords ? params.lat! : 0;
  let lon = hasCoords ? params.lon! : 0;
  let boundingBox: [number, number, number, number] | null = null;
  let boundaryRings: Array<Array<[number, number]>> = [];
  let geocodedOk = hasCoords;

  // 1. Geocode & GeoJSON boundaries via OpenStreetMap Nominatim (with Open-Meteo fallback)
  try {
    const nomUrl = hasCoords
      ? `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&format=jsonv2&addressdetails=1&accept-language=en&zoom=8`
      : `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(normalizedQuery)}&format=jsonv2&addressdetails=1&polygon_geojson=1&accept-language=en&limit=1`;

    const nomData = await fetchJsonWithTimeout<any>(nomUrl, { 'User-Agent': NOMINATIM_UA, 'Accept-Language': 'en' });
    const hit = Array.isArray(nomData) ? nomData[0] : nomData;
    if (hit && hit.lat && hit.lon) {
      geocodedOk = true;
      lat = Number(hit.lat);
      lon = Number(hit.lon);
      name =
        /^kashmir$/i.test(rawQuery)
          ? 'Kashmir'
          : String(hit.name || hit.address?.state || hit.address?.city || hit.address?.country || normalizedQuery);
      displayName = String(hit.display_name || name);
      country = String(hit.address?.country || '');
      countryCode = hit.address?.country_code ? String(hit.address.country_code).toUpperCase() : null;
      region = hit.address?.state || hit.address?.region || null;
      category = hit.addresstype || hit.type || null;
      if (Array.isArray(hit.boundingbox) && hit.boundingbox.length === 4) {
        boundingBox = [
          Number(hit.boundingbox[0]),
          Number(hit.boundingbox[1]),
          Number(hit.boundingbox[2]),
          Number(hit.boundingbox[3]),
        ];
      }
      if (hit.geojson) {
        boundaryRings = extractBoundaryRings(hit.geojson);
      }
      attribution.push({
        source: 'OpenStreetMap Nominatim',
        status: 'LIVE',
        fetchedAt: nowIso,
        freshnessLabel: 'Real-time geocoding & boundary polygon',
      });
    }
  } catch (err: any) {
    attribution.push({
      source: 'OpenStreetMap Nominatim',
      status: 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: 'Geocoding timeout/rate-limited',
      detail: err?.message,
    });
  }

  // Fallback geocoder via Open-Meteo if Nominatim didn't resolve a named place
  if (!geocodedOk && rawQuery) {
    try {
      const omGeo = await fetchJsonWithTimeout<any>(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(rawQuery)}&count=1&language=en&format=json`
      );
      const hit = omGeo?.results?.[0];
      if (hit) {
        geocodedOk = true;
        lat = Number(hit.latitude);
        lon = Number(hit.longitude);
        name = String(hit.name || rawQuery);
        country = String(hit.country || '');
        countryCode = hit.country_code ? String(hit.country_code).toUpperCase() : null;
        region = hit.admin1 || null;
        displayName = [name, region, country].filter(Boolean).join(', ');
        category = hit.feature_code || 'place';
        attribution.push({
          source: 'Open-Meteo Geocoding',
          status: 'LIVE',
          fetchedAt: nowIso,
          freshnessLabel: 'Live place resolution',
        });
      }
    } catch {
      // handled below
    }
  }

  if (!geocodedOk) {
    throw new Error(`Unable to locate "${rawQuery}" from live geocoding services.`);
  }

  // 2. Parallel Weather + Country Metadata + Nearby Earthquakes
  const weatherPromise = fetchJsonWithTimeout<any>(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(
      4
    )}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m&daily=sunrise,sunset&timezone=auto&forecast_days=1`
  )
    .then((data) => ({ ok: true as const, data }))
    .catch((err) => ({ ok: false as const, error: err?.message || 'Open-Meteo unavailable' }));

  const countryPromise = countryCode
    ? Promise.all([
        fetchJsonWithTimeout<any>(
          `https://api.worldbank.org/v2/country/${encodeURIComponent(countryCode.toLowerCase())}?format=json`
        ).catch(() => null),
        fetchJsonWithTimeout<any>(
          `https://api.worldbank.org/v2/country/${encodeURIComponent(countryCode.toLowerCase())}/indicator/SP.POP.TOTL?format=json&mrv=1`
        ).catch(() => null),
      ])
        .then(([metaJson, popJson]) => {
          const meta = Array.isArray(metaJson?.[1]) ? metaJson[1][0] : null;
          const popVal = Array.isArray(popJson?.[1]) ? popJson[1].find((r: any) => typeof r?.value === 'number')?.value : null;
          if (!meta) return { ok: false as const, error: 'World Bank country unavailable' };
          return { ok: true as const, data: { ...meta, population: typeof popVal === 'number' ? popVal : null } };
        })
        .catch((err) => ({ ok: false as const, error: err?.message || 'World Bank country unavailable' }))
    : Promise.resolve({ ok: false as const, error: 'No country code' });

  const quakePromise = fetchJsonWithTimeout<any>(
    `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(
      2
    )}&maxradiuskm=650&minmagnitude=2.5&limit=5`
  )
    .then((data) => ({ ok: true as const, data }))
    .catch(() => ({ ok: false as const, error: 'USGS feed unavailable' }));

  const [wxRes, countryRes, quakeRes] = await Promise.all([weatherPromise, countryPromise, quakePromise]);

  let localTime: EarthLocationIntel['localTime'] = null;
  let weather: EarthLocationIntel['weather'] = null;

  if (wxRes.ok && wxRes.data?.current) {
    const cur = wxRes.data.current;
    const tz = String(wxRes.data.timezone || 'UTC');
    const lt = formatLocalTimeForZone(tz);
    const code = typeof cur.weather_code === 'number' ? cur.weather_code : null;
    const wind = typeof cur.wind_speed_10m === 'number' ? Math.round(cur.wind_speed_10m) : null;
    const precip = typeof cur.precipitation === 'number' ? cur.precipitation : null;
    let severeAlert: string | null = null;
    if (code !== null && code >= 95) severeAlert = 'Active thunderstorm conditions reported in WMO telemetry.';
    else if (wind !== null && wind >= 65) severeAlert = `High wind speed (${wind} km/h) reported.`;
    else if (precip !== null && precip >= 20) severeAlert = `Heavy precipitation (${precip} mm) observed.`;

    localTime = {
      iso: nowIso,
      formatted: lt.formatted,
      timezone: tz,
      utcOffsetLabel: lt.utcOffsetLabel,
      isDaylight: Boolean(cur.is_day),
      sunrise: wxRes.data.daily?.sunrise?.[0] || null,
      sunset: wxRes.data.daily?.sunset?.[0] || null,
    };

    weather = {
      temperatureC: Math.round(Number(cur.temperature_2m)),
      apparentTempC: typeof cur.apparent_temperature === 'number' ? Math.round(cur.apparent_temperature) : null,
      humidityPercent: typeof cur.relative_humidity_2m === 'number' ? Math.round(cur.relative_humidity_2m) : null,
      windSpeedKmh: wind,
      precipitationMm: precip,
      weatherCode: code,
      conditionLabel: code !== null ? WMO_LABELS[code] || `WMO Code ${code}` : 'Weather data live',
      severeAlert,
    };

    attribution.push({
      source: 'Open-Meteo Weather & Timezone',
      status: 'LIVE',
      fetchedAt: nowIso,
      freshnessLabel: 'Current atmospheric observation',
    });
  } else {
    attribution.push({
      source: 'Open-Meteo Weather & Timezone',
      status: 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: 'Weather feed unavailable',
    });
  }

  let countryProfile: EarthLocationIntel['countryProfile'] = null;
  if (countryRes.ok && countryRes.data) {
    const c = countryRes.data;
    countryProfile = {
      capital: c.capitalCity ? String(c.capitalCity) : null,
      population: typeof c.population === 'number' ? c.population : null,
      areaKm2: null,
      subregion: c.region?.value ? String(c.region.value) : null,
      currencies: [],
      languages: [],
    };
    attribution.push({
      source: 'World Bank Country Registry',
      status: 'LIVE',
      fetchedAt: nowIso,
      freshnessLabel: 'Country baseline reference',
    });
  }

  const nearbyEarthquakes: EarthQuakeEvent[] = [];
  if (quakeRes.ok && Array.isArray(quakeRes.data?.features)) {
    for (const f of quakeRes.data.features.slice(0, 5)) {
      const coords = f.geometry?.coordinates || [];
      nearbyEarthquakes.push({
        id: String(f.id || Math.random()),
        title: String(f.properties?.title || 'Earthquake'),
        place: String(f.properties?.place || 'Unknown region'),
        magnitude: Number(f.properties?.mag || 0),
        depthKm: Number((coords[2] || 0).toFixed(1)),
        lat: Number(coords[1] || 0),
        lon: Number(coords[0] || 0),
        timeIso: f.properties?.time ? new Date(f.properties.time).toISOString() : nowIso,
        url: String(f.properties?.url || 'https://earthquake.usgs.gov/'),
        tsunami: Boolean(f.properties?.tsunami),
        source: 'USGS Earthquake Hazards',
      });
    }
  }

  const zoomDistance = /^europe$/i.test(rawQuery)
    ? 4.7
    : /^kashmir$/i.test(rawQuery)
    ? 3.7
    : computeZoomDistanceFromBbox(boundingBox, category);

  const wxPart = weather ? `${weather.temperatureC}°C and ${weather.conditionLabel.toLowerCase()}` : 'weather telemetry unavailable';
  const timePart = localTime ? `Local time is ${localTime.formatted} (${localTime.utcOffsetLabel})` : '';
  const summaryText = `Centered Living Earth on ${name}${country && !name.includes(country) ? `, ${country}` : ''} (${lat.toFixed(2)}°, ${lon.toFixed(2)}°). Current conditions: ${wxPart}. ${timePart}`.trim();

  const result: EarthLocationIntel = {
    query: rawQuery || normalizedQuery,
    name,
    displayName,
    country,
    countryCode,
    region,
    category,
    lat,
    lon,
    zoomDistance,
    boundingBox,
    boundaryRings,
    boundaryAvailable: boundaryRings.length > 0,
    localTime,
    weather,
    countryProfile,
    nearbyEarthquakes,
    attribution,
    summaryText,
  };

  appCache.set(cacheKey, result, 180_000);
  return result;
}

export async function fetchLiveEarthConditions(params?: {
  lat?: number;
  lon?: number;
  locationName?: string;
}): Promise<EarthConditionsBundle> {
  const nowIso = new Date().toISOString();
  const hasFocus =
    typeof params?.lat === 'number' &&
    Number.isFinite(params.lat) &&
    typeof params?.lon === 'number' &&
    Number.isFinite(params.lon);
  const cacheKey = hasFocus
    ? `earth_conditions_${params!.lat!.toFixed(2)}_${params!.lon!.toFixed(2)}`
    : 'earth_conditions_global';

  const cached = appCache.get<EarthConditionsBundle>(cacheKey);
  if (cached) {
    return {
      ...cached,
      solarSubpoint: computeSolarSubpointUtc(),
      attribution: cached.attribution.map((a: EarthFeedAttribution) => ({ ...a, status: a.status === 'LIVE' ? 'CACHED' : a.status })),
    };
  }

  const attribution: EarthFeedAttribution[] = [];
  const solarSubpoint = computeSolarSubpointUtc();

  // 1. Global weather hubs (batch multi-coordinate request on Open-Meteo!)
  const lats = GLOBAL_TIME_WEATHER_HUBS.map((h) => h.lat).join(',');
  const lons = GLOBAL_TIME_WEATHER_HUBS.map((h) => h.lon).join(',');

  const hubsPromise = fetchJsonWithTimeout<any>(
    `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,weather_code,wind_speed_10m,is_day&daily=sunrise,sunset&timezone=auto&forecast_days=1`
  )
    .then((data) => ({ ok: true as const, data }))
    .catch((err) => ({ ok: false as const, error: err?.message || 'Open-Meteo unavailable' }));

  const focusedPromise = hasFocus
    ? fetchJsonWithTimeout<any>(
        `https://api.open-meteo.com/v1/forecast?latitude=${params!.lat!.toFixed(4)}&longitude=${params!.lon!.toFixed(
          4
        )}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=sunrise,sunset&timezone=auto&forecast_days=1`
      )
        .then((data) => ({ ok: true as const, data }))
        .catch(() => ({ ok: false as const }))
    : Promise.resolve({ ok: false as const });

  // 2. USGS Significant / M2.5+ Earthquakes (Last 24h)
  const usgsPromise = fetchJsonWithTimeout<any>(
    'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson'
  )
    .then((data) => ({ ok: true as const, data }))
    .catch((err) => ({ ok: false as const, error: err?.message || 'USGS unavailable' }));

  // 3. NASA EONET v3 Natural Disasters
  const eonetPromise = fetchJsonWithTimeout<any>(
    'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=20'
  )
    .then((data) => ({ ok: true as const, data }))
    .catch((err) => ({ ok: false as const, error: err?.message || 'NASA EONET unavailable' }));

  // 4. NWS Active Severe Weather Alerts (US Public Feed)
  const nwsPromise = fetchJsonWithTimeout<any>(
    'https://api.weather.gov/alerts/active?status=actual&severity=Extreme,Severe',
    { 'User-Agent': NOMINATIM_UA, Accept: 'application/geo+json' }
  )
    .then((data) => ({ ok: true as const, data }))
    .catch((err) => ({ ok: false as const, error: err?.message || 'NWS alerts unavailable' }));

  const [hubsRes, focusedRes, usgsRes, eonetRes, nwsRes] = await Promise.all([
    hubsPromise,
    focusedPromise,
    usgsPromise,
    eonetPromise,
    nwsPromise,
  ]);

  const globalWeatherHubs: EarthConditionsBundle['globalWeatherHubs'] = [];
  if (hubsRes.ok) {
    const arr = Array.isArray(hubsRes.data) ? hubsRes.data : [hubsRes.data];
    GLOBAL_TIME_WEATHER_HUBS.forEach((hub, idx) => {
      const item = arr[idx];
      const cur = item?.current;
      const tz = String(item?.timezone || hub.timezone);
      const lt = formatLocalTimeForZone(tz);
      const code = typeof cur?.weather_code === 'number' ? cur.weather_code : null;
      globalWeatherHubs.push({
        name: hub.name,
        lat: hub.lat,
        lon: hub.lon,
        temperatureC: typeof cur?.temperature_2m === 'number' ? Math.round(cur.temperature_2m) : null,
        conditionLabel: code !== null ? WMO_LABELS[code] || `Code ${code}` : 'Unavailable',
        windSpeedKmh: typeof cur?.wind_speed_10m === 'number' ? Math.round(cur.wind_speed_10m) : null,
        isDay: Boolean(cur?.is_day),
        localTime: lt.formatted,
        sunrise: item?.daily?.sunrise?.[0] || null,
        sunset: item?.daily?.sunset?.[0] || null,
        timezone: tz,
      });
    });
    attribution.push({
      source: 'Open-Meteo Global Weather',
      status: 'LIVE',
      fetchedAt: nowIso,
      freshnessLabel: 'Live WMO atmospheric stations',
    });
  } else {
    GLOBAL_TIME_WEATHER_HUBS.forEach((hub) => {
      const lt = formatLocalTimeForZone(hub.timezone);
      globalWeatherHubs.push({
        name: hub.name,
        lat: hub.lat,
        lon: hub.lon,
        temperatureC: null,
        conditionLabel: 'Weather feed unavailable',
        windSpeedKmh: null,
        isDay: true,
        localTime: lt.formatted,
        sunrise: null,
        sunset: null,
        timezone: hub.timezone,
      });
    });
    attribution.push({
      source: 'Open-Meteo Global Weather',
      status: 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: 'Feed unavailable',
    });
  }

  let focusedWeather: EarthConditionsBundle['focusedWeather'] = null;
  if (focusedRes.ok && (focusedRes as any).data?.current) {
    const d = (focusedRes as any).data;
    const code = typeof d.current.weather_code === 'number' ? d.current.weather_code : null;
    focusedWeather = {
      locationName: params?.locationName || `${params!.lat!.toFixed(2)}°, ${params!.lon!.toFixed(2)}°`,
      lat: params!.lat!,
      lon: params!.lon!,
      temperatureC: Math.round(d.current.temperature_2m),
      windSpeedKmh: Math.round(d.current.wind_speed_10m || 0),
      humidityPercent: Math.round(d.current.relative_humidity_2m || 0),
      conditionLabel: code !== null ? WMO_LABELS[code] || `WMO ${code}` : 'Live',
      timezone: String(d.timezone || 'UTC'),
      sunrise: d.daily?.sunrise?.[0] || null,
      sunset: d.daily?.sunset?.[0] || null,
    };
  }

  const earthquakes: EarthQuakeEvent[] = [];
  if (usgsRes.ok && Array.isArray(usgsRes.data?.features)) {
    for (const f of usgsRes.data.features.slice(0, 24)) {
      const coords = f.geometry?.coordinates || [];
      earthquakes.push({
        id: String(f.id || Math.random()),
        title: String(f.properties?.title || 'Seismic Event'),
        place: String(f.properties?.place || 'Unknown'),
        magnitude: Number((f.properties?.mag || 0).toFixed(1)),
        depthKm: Number((coords[2] || 0).toFixed(1)),
        lat: Number(coords[1] || 0),
        lon: Number(coords[0] || 0),
        timeIso: f.properties?.time ? new Date(f.properties.time).toISOString() : nowIso,
        url: String(f.properties?.url || 'https://earthquake.usgs.gov/'),
        tsunami: Boolean(f.properties?.tsunami),
        source: 'USGS Earthquake Hazards',
      });
    }
    attribution.push({
      source: 'USGS Earthquakes (2.5+ 24h)',
      status: 'LIVE',
      fetchedAt: nowIso,
      freshnessLabel: `${earthquakes.length} live seismic events`,
    });
  } else {
    attribution.push({
      source: 'USGS Earthquakes',
      status: 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: 'USGS feed unavailable',
    });
  }

  const disasters: EarthDisasterEvent[] = [];
  if (eonetRes.ok && Array.isArray(eonetRes.data?.events)) {
    for (const ev of eonetRes.data.events.slice(0, 18)) {
      const lastGeom = Array.isArray(ev.geometry) ? ev.geometry[ev.geometry.length - 1] : null;
      const coords = lastGeom?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2 || typeof coords[0] !== 'number') continue;
      disasters.push({
        id: String(ev.id),
        title: String(ev.title || 'Natural Event'),
        category: String(ev.categories?.[0]?.title || 'Environmental Event'),
        lon: Number(coords[0]),
        lat: Number(coords[1]),
        dateIso: String(lastGeom.date || nowIso),
        url: String(ev.link || 'https://eonet.gsfc.nasa.gov/'),
        source: 'NASA EONET v3',
      });
    }
    attribution.push({
      source: 'NASA EONET Natural Events',
      status: 'LIVE',
      fetchedAt: nowIso,
      freshnessLabel: `${disasters.length} open events`,
    });
  } else {
    attribution.push({
      source: 'NASA EONET Natural Events',
      status: 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: 'NASA EONET feed unavailable',
    });
  }

  const severeAlerts: EarthWeatherAlert[] = [];
  if (nwsRes.ok && Array.isArray(nwsRes.data?.features)) {
    for (const feat of nwsRes.data.features.slice(0, 8)) {
      const p = feat.properties || {};
      const sevRaw = String(p.severity || 'Moderate').toLowerCase();
      const severity: EarthWeatherAlert['severity'] =
        sevRaw === 'extreme' ? 'extreme' : sevRaw === 'severe' ? 'severe' : 'moderate';
      let aLat: number | null = null;
      let aLon: number | null = null;
      const ring = feat.geometry?.coordinates?.[0];
      if (Array.isArray(ring) && ring.length > 0 && Array.isArray(ring[0])) {
        aLon = Number(ring[0][0]);
        aLat = Number(ring[0][1]);
      }
      severeAlerts.push({
        id: String(feat.id || Math.random()),
        title: String(p.event || p.headline || 'Weather Alert'),
        severity,
        area: String(p.areaDesc || 'United States'),
        lat: aLat,
        lon: aLon,
        source: 'NOAA / National Weather Service',
        expiresIso: p.expires ? String(p.expires) : null,
        description: String(p.headline || p.description || '').slice(0, 260),
      });
    }
    attribution.push({
      source: 'NOAA / NWS Weather Alerts (US)',
      status: 'LIVE',
      fetchedAt: nowIso,
      freshnessLabel: `${severeAlerts.length} active alerts`,
    });
  } else {
    attribution.push({
      source: 'NOAA / NWS Weather Alerts',
      status: 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: 'Alert feed unavailable',
    });
  }

  const bundle: EarthConditionsBundle = {
    fetchedAt: nowIso,
    solarSubpoint,
    focusedWeather,
    globalWeatherHubs,
    earthquakes,
    disasters,
    severeAlerts,
    attribution,
  };

  appCache.set(cacheKey, bundle, 120_000);
  return bundle;
}

/**
 * Analytical circular-Keplerian orbit propagator from official CelesTrak OMM JSON elements.
 * Explicitly computes real-time orbital coordinates from epoch, inclination, RAAN, and mean motion.
 */
function propagateOmmPosition(omm: any, nowMs: number): {
  lat: number;
  lon: number;
  altitudeKm: number;
  velocityKmh: number;
  groundTrack: Array<[number, number]>;
} | null {
  const meanMotionRevDay = Number(omm.MEAN_MOTION);
  const incDeg = Number(omm.INCLINATION);
  const raanDeg = Number(omm.RA_OF_ASC_NODE);
  const argPerigeeDeg = Number(omm.ARG_OF_PERICENTER || 0);
  const meanAnomalyDeg = Number(omm.MEAN_ANOMALY || 0);
  const epochStr = String(omm.EPOCH || '');
  if (!meanMotionRevDay || !Number.isFinite(incDeg) || !epochStr) return null;

  const epochDate = new Date(epochStr.endsWith('Z') ? epochStr : `${epochStr}Z`);
  if (Number.isNaN(epochDate.getTime())) return null;

  const MU = 398600.4418; // km^3/s^2
  const RE = 6371.0; // Earth mean radius km
  const nRadSec = (meanMotionRevDay * 2 * Math.PI) / 86400;
  const semiMajorKm = Math.cbrt(MU / (nRadSec * nRadSec));
  const altitudeKm = Math.max(180, Math.round(semiMajorKm - RE));
  const velocityKmh = Math.round(Math.sqrt(MU / semiMajorKm) * 3600);

  const incRad = (incDeg * Math.PI) / 180;
  const raanRad = (raanDeg * Math.PI) / 180;
  const u0 = ((argPerigeeDeg + meanAnomalyDeg) * Math.PI) / 180;

  const sampleAt = (tMs: number): [number, number] => {
    const dtSec = (tMs - epochDate.getTime()) / 1000;
    const u = u0 + nRadSec * dtSec;
    // ECI unit position
    const xEci = Math.cos(raanRad) * Math.cos(u) - Math.sin(raanRad) * Math.sin(u) * Math.cos(incRad);
    const yEci = Math.sin(raanRad) * Math.cos(u) + Math.cos(raanRad) * Math.sin(u) * Math.cos(incRad);
    const zEci = Math.sin(u) * Math.sin(incRad);

    // GMST in radians (Vallado approximation from J2000)
    const jd = tMs / 86400000 + 2440587.5;
    const d = jd - 2451545.0;
    const gmstDeg = (280.46061837 + 360.98564736629 * d) % 360;
    const gmstRad = (gmstDeg * Math.PI) / 180;

    const xEcef = xEci * Math.cos(gmstRad) + yEci * Math.sin(gmstRad);
    const yEcef = -xEci * Math.sin(gmstRad) + yEci * Math.cos(gmstRad);
    const lat = (Math.asin(Math.max(-1, Math.min(1, zEci))) * 180) / Math.PI;
    let lon = (Math.atan2(yEcef, xEcef) * 180) / Math.PI;
    while (lon > 180) lon -= 360;
    while (lon < -180) lon += 360;
    return [Number(lon.toFixed(2)), Number(lat.toFixed(2))];
  };

  const [lon, lat] = sampleAt(nowMs);
  const groundTrack: Array<[number, number]> = [];
  for (let m = -25; m <= 35; m += 5) {
    groundTrack.push(sampleAt(nowMs + m * 60_000));
  }
  return { lat, lon, altitudeKm, velocityKmh, groundTrack };
}

export async function fetchSatelliteExplorerData(): Promise<SatelliteExplorerBundle> {
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const cacheKey = 'earth_satellites_v1';
  const cached = appCache.get<SatelliteExplorerBundle>(cacheKey);
  if (cached) {
    return {
      ...cached,
      attribution: cached.attribution.map((a: EarthFeedAttribution) => ({ ...a, status: a.status === 'LIVE' ? 'CACHED' : a.status })),
    };
  }

  const attribution: EarthFeedAttribution[] = [];
  const satellites: TrackedSatelliteItem[] = [];
  const seenIds = new Set<number>();

  // 1. Live ISS real-time telemetry (WhereTheISS.at)
  try {
    const iss = await fetchJsonWithTimeout<any>('https://api.wheretheiss.at/v1/satellites/25544');
    if (iss && typeof iss.latitude === 'number' && typeof iss.longitude === 'number') {
      seenIds.add(25544);
      satellites.push({
        noradId: 25544,
        name: 'ISS (ZARYA)',
        category: 'Crewed Space Station',
        lat: Number(iss.latitude.toFixed(3)),
        lon: Number(iss.longitude.toFixed(3)),
        altitudeKm: Math.round(Number(iss.altitude || 418)),
        velocityKmh: Math.round(Number(iss.velocity || 27580)),
        inclinationDeg: 51.64,
        periodMinutes: 92.9,
        visibility: String(iss.visibility || 'daylight'),
        epochIso: iss.timestamp ? new Date(iss.timestamp * 1000).toISOString() : nowIso,
        source: 'WhereTheISS Real-Time Ephemeris',
        isRealTelemetry: true,
        groundTrack: [],
      });
      attribution.push({
        source: 'WhereTheISS (ISS NORAD 25544)',
        status: 'LIVE',
        fetchedAt: nowIso,
        freshnessLabel: 'Live sub-satellite telemetry',
      });
    }
  } catch (err: any) {
    attribution.push({
      source: 'WhereTheISS (ISS NORAD 25544)',
      status: 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: 'ISS live feed unavailable',
      detail: err?.message,
    });
  }

  // 2. Public CelesTrak Orbital GP / OMM Elements (Space Stations + Key Earth Science Satellites)
  try {
    const [stationsOmm, scienceOmm] = await Promise.all([
      fetchJsonWithTimeout<any[]>('https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=json').catch(() => []),
      fetchJsonWithTimeout<any[]>('https://celestrak.org/NORAD/elements/gp.php?GROUP=resource&FORMAT=json').catch(() => []),
    ]);

    const combined = [
      ...(Array.isArray(stationsOmm) ? stationsOmm.slice(0, 6) : []),
      ...(Array.isArray(scienceOmm) ? scienceOmm.slice(0, 6) : []),
    ];

    for (const omm of combined) {
      const noradId = Number(omm?.NORAD_CAT_ID);
      if (!noradId) continue;
      const prop = propagateOmmPosition(omm, nowMs);
      if (!prop) continue;

      if (seenIds.has(noradId)) {
        // Attach propagated ground track to ISS without overwriting live WhereTheISS coords
        const existing = satellites.find((s) => s.noradId === noradId);
        if (existing) existing.groundTrack = prop.groundTrack;
        continue;
      }

      seenIds.add(noradId);
      const meanMotion = Number(omm.MEAN_MOTION || 15);
      satellites.push({
        noradId,
        name: String(omm.OBJECT_NAME || `NORAD ${noradId}`),
        category: noradId === 48274 ? 'Space Station' : 'Earth Observation / Science',
        lat: prop.lat,
        lon: prop.lon,
        altitudeKm: prop.altitudeKm,
        velocityKmh: prop.velocityKmh,
        inclinationDeg: typeof omm.INCLINATION === 'number' ? Number(omm.INCLINATION.toFixed(2)) : null,
        periodMinutes: Number((1440 / meanMotion).toFixed(1)),
        visibility: 'Orbital OMM Propagation',
        epochIso: String(omm.EPOCH || nowIso),
        source: 'CelesTrak Public GP/OMM Catalog',
        isRealTelemetry: true,
        groundTrack: prop.groundTrack,
      });
    }

    attribution.push({
      source: 'CelesTrak Public GP Catalog',
      status: satellites.length > 0 ? 'LIVE' : 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: `${satellites.length} public orbital objects tracked`,
    });
  } catch {
    attribution.push({
      source: 'CelesTrak Public GP Catalog',
      status: 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: 'CelesTrak orbital catalog unreachable',
    });
  }

  const todayDate = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  const earthObservationLayers = [
    {
      id: 'modis_terra',
      title: 'NASA MODIS Terra True Color',
      provider: 'NASA GIBS / EOSDIS',
      cadence: 'Daily global composite',
      wmtsTemplateUrl: `https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/${todayDate}/250m/{z}/{y}/{x}.jpg`,
      description: 'Public satellite reflectance imagery from NASA Earthdata Global Imagery Browse Services.',
    },
    {
      id: 'viirs_night',
      title: 'VIIRS City Lights (Black Marble)',
      provider: 'NASA GIBS / NOAA',
      cadence: 'Composite nighttime radiation',
      wmtsTemplateUrl:
        'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/VIIRS_Black_Marble/default/2016-01-01/500m/{z}/{y}/{x}.png',
      description: 'Public nighttime anthropogenic light emissions dataset.',
    },
  ];

  const bundle: SatelliteExplorerBundle = {
    fetchedAt: nowIso,
    satellites,
    earthObservationLayers,
    authenticityNotice:
      'Displayed positions are calculated exclusively from public civilian telemetry (WhereTheISS & CelesTrak NORAD GP/OMM catalogs). Decorative orbital rings on the 3D globe are purely architectural; no restricted, military, or private satellites are accessed.',
    attribution,
  };

  appCache.set(cacheKey, bundle, 30_000);
  return bundle;
}

function inferRegionCoords(text: string): { region: string; lat: number; lon: number } {
  for (const entry of REGION_COORDS_LOOKUP) {
    if (entry.keywords.test(text)) {
      return { region: entry.region, lat: entry.lat, lon: entry.lon };
    }
  }
  return { region: 'Global', lat: 20, lon: 15 };
}

export async function fetchGlobalNewsIntel(
  ai: GoogleGenAI | null,
  params?: { region?: string; query?: string }
): Promise<GlobalNewsBundle> {
  const nowIso = new Date().toISOString();
  const regionFilter = (params?.region || 'All').trim();
  const queryText = (params?.query || '').trim();
  const cacheKey = `earth_news_${regionFilter.toLowerCase()}_${queryText.toLowerCase() || 'global'}`;

  const cached = appCache.get<GlobalNewsBundle>(cacheKey);
  if (cached) {
    return {
      ...cached,
      attribution: cached.attribution.map((a: EarthFeedAttribution) => ({ ...a, status: a.status === 'LIVE' ? 'CACHED' : a.status })),
    };
  }

  const attribution: EarthFeedAttribution[] = [];
  const articles: GlobalNewsMarker[] = [];

  // 1 & 2. Run GDELT 2.0 (respecting >=5.2s cooldown without blocking) and Wikimedia Featured News in parallel
  const canCallGdelt = Date.now() - lastGdeltRequestMs >= 5200;
  const gdeltPromise = (async () => {
    if (!canCallGdelt) return null;
    lastGdeltRequestMs = Date.now();
    const searchExpr = queryText
      ? `${queryText} sourcelang:english`
      : regionFilter !== 'All'
      ? `${regionFilter} sourcelang:english`
      : 'world OR climate OR economy OR technology sourcelang:english';
    const gdeltUrl = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
      searchExpr
    )}&mode=artlist&format=json&maxrecords=12&sort=DateDesc`;
    return fetchJsonWithTimeout<any>(gdeltUrl, undefined, 4500);
  })()
    .then((data) => ({ ok: true as const, data }))
    .catch((err) => ({ ok: false as const, error: err?.message || 'GDELT unreachable' }));

  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const wikiPromise = fetchJsonWithTimeout<any>(
    `https://en.wikipedia.org/api/rest_v1/feed/featured/${yyyy}/${mm}/${dd}`,
    { 'User-Agent': NOMINATIM_UA }
  )
    .then((data) => ({ ok: true as const, data }))
    .catch(() => ({ ok: false as const }));

  const [gdeltRes, wikiRes] = await Promise.all([gdeltPromise, wikiPromise]);

  if (gdeltRes && gdeltRes.ok && Array.isArray(gdeltRes.data?.articles)) {
    gdeltRes.data.articles.slice(0, 10).forEach((art: any, idx: number) => {
      const title = String(art.title || '').trim();
      if (!title) return;
      const geo = inferRegionCoords(`${title} ${art.sourcecountry || ''} ${regionFilter}`);
      const jitterLat = geo.lat + ((idx % 3) - 1) * 2.1;
      const jitterLon = geo.lon + (((idx + 1) % 3) - 1) * 2.8;
      articles.push({
        id: `gdelt_${idx}_${Date.now()}`,
        title,
        summary: `${art.domain || 'News Source'} · ${art.sourcecountry || geo.region}`,
        region: geo.region,
        country: art.sourcecountry ? String(art.sourcecountry) : null,
        lat: jitterLat,
        lon: jitterLon,
        sourceName: String(art.domain || 'GDELT News'),
        url: String(art.url || 'https://www.gdeltproject.org/'),
        publishedAt: art.seendate
          ? `${art.seendate.slice(0, 4)}-${art.seendate.slice(4, 6)}-${art.seendate.slice(6, 8)}T${art.seendate.slice(
              9,
              11
            )}:${art.seendate.slice(11, 13)}:00Z`
          : nowIso,
        isVerifiedSource: true,
      });
    });
    attribution.push({
      source: 'GDELT Global News Project',
      status: 'LIVE',
      fetchedAt: nowIso,
      freshnessLabel: `${articles.length} live headlines`,
    });
  } else {
    attribution.push({
      source: 'GDELT Global News Project',
      status: 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: 'GDELT feed rate-limited or unreachable',
    });
  }

  if (wikiRes.ok && Array.isArray(wikiRes.data?.news)) {
    wikiRes.data.news.slice(0, 8).forEach((item: any, idx: number) => {
      const storyText = String(item.story || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!storyText) return;
      const geo = inferRegionCoords(storyText);
      if (regionFilter !== 'All' && geo.region.toLowerCase() !== regionFilter.toLowerCase()) return;
      const firstLink = item.links?.[0];
      articles.push({
        id: `wiki_news_${idx}`,
        title: storyText.slice(0, 140),
        summary: String(firstLink?.extract || storyText).slice(0, 220),
        region: geo.region,
        country: null,
        lat: geo.lat + idx * 1.4,
        lon: geo.lon - idx * 1.5,
        sourceName: 'Wikipedia Current Events',
        url: String(firstLink?.content_urls?.desktop?.page || 'https://en.wikipedia.org/wiki/Portal:Current_events'),
        publishedAt: nowIso,
        isVerifiedSource: true,
      });
    });
    attribution.push({
      source: 'Wikimedia Current Events',
      status: 'LIVE',
      fetchedAt: nowIso,
      freshnessLabel: 'Curated current-events feed',
    });
  } else {
    attribution.push({
      source: 'Wikimedia Current Events',
      status: 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: 'Wikimedia feed unavailable',
    });
  }

  // Filter by region if requested
  const filtered =
    regionFilter !== 'All'
      ? articles.filter((a) => a.region.toLowerCase().includes(regionFilter.toLowerCase()))
      : articles;

  const bundle: GlobalNewsBundle = {
    fetchedAt: nowIso,
    regionFilter,
    articles: filtered.slice(0, 16),
    attribution,
  };

  // Optional Gemini Google Search Grounding if both live news APIs returned 0 results
  if (bundle.articles.length === 0 && ai) {
    try {
      const resp = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: `Find 5 real, current headline stories for region "${regionFilter}" ${queryText ? `about "${queryText}"` : ''} using Google Search grounding. Return concise titles only.`,
        config: { tools: [{ googleSearch: {} }] },
      });
      const groundingChunks = (resp.candidates?.[0]?.groundingMetadata?.groundingChunks || []) as any[];
      groundingChunks.slice(0, 5).forEach((ch, idx) => {
        const title = ch.web?.title;
        const url = ch.web?.uri;
        if (!title || !url) return;
        const geo = inferRegionCoords(`${title} ${regionFilter}`);
        bundle.articles.push({
          id: `gemini_search_${idx}`,
          title: String(title),
          summary: 'Verified via Gemini Google Search Grounding',
          region: geo.region,
          country: null,
          lat: geo.lat + idx * 1.1,
          lon: geo.lon + idx * 1.3,
          sourceName: new URL(url).hostname,
          url: String(url),
          publishedAt: nowIso,
          isVerifiedSource: true,
        });
      });
      if (bundle.articles.length > 0) {
        attribution.push({
          source: 'Gemini Google Search Grounding',
          status: 'LIVE',
          fetchedAt: nowIso,
          freshnessLabel: 'Grounded web news links',
        });
      }
    } catch {
      // Honest unavailability preserved
    }
  }

  appCache.set(cacheKey, bundle, 300_000);
  return bundle;
}

export async function fetchGlobalAnalytics(countriesInput?: string[]): Promise<GlobalAnalyticsBundle> {
  const nowIso = new Date().toISOString();
  const isoList = (countriesInput && countriesInput.length > 0 ? countriesInput : DEFAULT_ANALYTICS_COUNTRIES)
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z]{2,3}$/.test(c))
    .slice(0, 6);
  const codes = isoList.length > 0 ? isoList : DEFAULT_ANALYTICS_COUNTRIES;
  const cacheKey = `earth_analytics_${codes.join('_')}`;

  const cached = appCache.get<GlobalAnalyticsBundle>(cacheKey);
  if (cached) {
    return {
      ...cached,
      attribution: cached.attribution.map((a: EarthFeedAttribution) => ({ ...a, status: a.status === 'LIVE' ? 'CACHED' : a.status })),
    };
  }

  const attribution: EarthFeedAttribution[] = [];
  const countries: CountryAnalyticsRecord[] = [];

  try {
    const wbCodes = codes.join(';');
    const [metaJson, gdpRes, gdpPcRes, popRes] = await Promise.all([
      fetchJsonWithTimeout<any>(`https://api.worldbank.org/v2/country/${wbCodes}?format=json`),
      fetchJsonWithTimeout<any>(
        `https://api.worldbank.org/v2/country/${wbCodes}/indicator/NY.GDP.MKTP.CD?format=json&mrv=5&per_page=100`
      ).catch(() => null),
      fetchJsonWithTimeout<any>(
        `https://api.worldbank.org/v2/country/${wbCodes}/indicator/NY.GDP.PCAP.CD?format=json&mrv=5&per_page=100`
      ).catch(() => null),
      fetchJsonWithTimeout<any>(
        `https://api.worldbank.org/v2/country/${wbCodes}/indicator/SP.POP.TOTL?format=json&mrv=5&per_page=100`
      ).catch(() => null),
    ]);

    const wbCountries: any[] = Array.isArray(metaJson?.[1]) ? metaJson[1] : [];
    const gdpRows: any[] = Array.isArray(gdpRes?.[1]) ? gdpRes[1] : [];
    const gdpPcRows: any[] = Array.isArray(gdpPcRes?.[1]) ? gdpPcRes[1] : [];
    const popRows: any[] = Array.isArray(popRes?.[1]) ? popRes[1] : [];

    const wbHasData = wbCountries.length > 0 && (gdpRows.length > 0 || popRows.length > 0);
    attribution.push({
      source: 'World Bank Country Registry & Open Data',
      status: wbHasData ? 'LIVE' : 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: wbHasData
        ? `${wbCountries.length} country profiles · official annual indicators`
        : 'World Bank feed unavailable',
    });

    for (const rc of wbCountries) {
      const iso3 = String(rc.id || '');
      if (!iso3) continue;
      const cGdp = gdpRows.filter((r) => r.countryiso3code === iso3 && r.value !== null);
      const cPc = gdpPcRows.filter((r) => r.countryiso3code === iso3 && r.value !== null);
      const cPop = popRows.filter((r) => r.countryiso3code === iso3 && r.value !== null);

      const years = new Set<number>();
      [...cGdp, ...cPc, ...cPop].forEach((r) => {
        const y = Number(r.date);
        if (Number.isFinite(y)) years.add(y);
      });

      const sortedYears = Array.from(years).sort((a, b) => a - b);
      const history: CountryAnalyticsSeriesPoint[] = sortedYears.map((yr) => {
        const g = cGdp.find((r) => Number(r.date) === yr)?.value;
        const pc = cPc.find((r) => Number(r.date) === yr)?.value;
        const p = cPop.find((r) => Number(r.date) === yr)?.value;
        return {
          year: yr,
          gdpTrillionsUsd: typeof g === 'number' ? Number((g / 1e12).toFixed(3)) : null,
          gdpPerCapitaUsd: typeof pc === 'number' ? Math.round(pc) : null,
          populationMillions: typeof p === 'number' ? Number((p / 1e6).toFixed(2)) : null,
        };
      });

      const latestGdpRow = [...cGdp].sort((a, b) => Number(b.date) - Number(a.date))[0];
      const latestPcRow = [...cPc].sort((a, b) => Number(b.date) - Number(a.date))[0];
      const latestPopRow = [...cPop].sort((a, b) => Number(b.date) - Number(a.date))[0];

      countries.push({
        iso3,
        iso2: String(rc.iso2Code || ''),
        name: String(rc.name || iso3),
        region: String(rc.region?.value || ''),
        subregion: String(rc.incomeLevel?.value || ''),
        capital: rc.capitalCity ? String(rc.capitalCity) : 'N/A',
        lat: Number(rc.latitude || 0),
        lon: Number(rc.longitude || 0),
        population: typeof latestPopRow?.value === 'number' ? Math.round(latestPopRow.value) : 0,
        areaKm2: 0,
        latestGdpUsd: typeof latestGdpRow?.value === 'number' ? latestGdpRow.value : null,
        latestGdpYear: latestGdpRow ? Number(latestGdpRow.date) : null,
        latestGdpPerCapitaUsd: typeof latestPcRow?.value === 'number' ? Math.round(latestPcRow.value) : null,
        latestGdpPerCapitaYear: latestPcRow ? Number(latestPcRow.date) : null,
        latestPopulationYear: latestPopRow ? Number(latestPopRow.date) : null,
        history,
        sourceLabel: latestGdpRow
          ? `World Bank Open Data (${latestGdpRow.date})`
          : 'World Bank Country Registry',
      });
    }
  } catch (err: any) {
    attribution.push({
      source: 'World Bank Open Data Indicators',
      status: 'UNAVAILABLE',
      fetchedAt: nowIso,
      freshnessLabel: 'Country analytics feed unavailable',
      detail: err?.message,
    });
  }

  const bundle: GlobalAnalyticsBundle = {
    fetchedAt: nowIso,
    countries,
    availableCountryPresets: ANALYTICS_PRESET_COUNTRIES,
    attribution,
  };
  appCache.set(cacheKey, bundle, 600_000);
  return bundle;
}
