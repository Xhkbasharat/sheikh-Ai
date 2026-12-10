export type EarthFeedStatus = 'LIVE' | 'CACHED' | 'UNAVAILABLE';

export interface EarthFeedAttribution {
  source: string;
  status: EarthFeedStatus;
  fetchedAt: string;
  freshnessLabel: string;
  detail?: string;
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
  boundingBox: [number, number, number, number] | null;
  boundaryRings: Array<Array<[number, number]>>;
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
  groundTrack: Array<[number, number]>;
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

export function computeSolarSubpointClient(date = new Date()): {
  lat: number;
  lon: number;
  declinationDeg: number;
  utcIso: string;
} {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = Math.floor((date.getTime() - startOfYear) / 86400000);
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcHours - 12) / 24);
  const declRad =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const declDeg = (declRad * 180) / Math.PI;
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

async function fetchApiJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const livingEarthApi = {
  async exploreLocation(query: string): Promise<EarthLocationIntel> {
    return fetchApiJson<EarthLocationIntel>(`/api/earth/explore?q=${encodeURIComponent(query)}`);
  },

  async exploreCoordinates(lat: number, lon: number): Promise<EarthLocationIntel> {
    return fetchApiJson<EarthLocationIntel>(
      `/api/earth/explore?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`
    );
  },

  async getConditions(params?: { lat?: number; lon?: number; location?: string }): Promise<EarthConditionsBundle> {
    const qs = new URLSearchParams();
    if (typeof params?.lat === 'number') qs.set('lat', String(params.lat));
    if (typeof params?.lon === 'number') qs.set('lon', String(params.lon));
    if (params?.location) qs.set('location', params.location);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchApiJson<EarthConditionsBundle>(`/api/earth/conditions${suffix}`);
  },

  async getSatellites(): Promise<SatelliteExplorerBundle> {
    return fetchApiJson<SatelliteExplorerBundle>('/api/earth/satellites');
  },

  async getNews(params?: { region?: string; query?: string }): Promise<GlobalNewsBundle> {
    const qs = new URLSearchParams();
    if (params?.region) qs.set('region', params.region);
    if (params?.query) qs.set('q', params.query);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchApiJson<GlobalNewsBundle>(`/api/earth/news${suffix}`);
  },

  async getAnalytics(countries?: string[]): Promise<GlobalAnalyticsBundle> {
    const qs = countries && countries.length > 0 ? `?countries=${encodeURIComponent(countries.join(','))}` : '';
    return fetchApiJson<GlobalAnalyticsBundle>(`/api/earth/analytics${qs}`);
  },
};
