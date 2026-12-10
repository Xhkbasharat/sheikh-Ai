import os from 'node:os';
import type { AIExpressionMood, ThemePresetId } from '../types/database.ts';
import { listContinuityState } from './backgroundContinuityService.ts';
import { phoneCompanionService } from './phoneCompanionService.ts';

export interface EnvironmentContextSnapshot {
  checkedAt: string;
  locationLabel: string;
  coordinates: { lat: number; lon: number } | null;
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
  localTimeFormatted: string;
  timezone: string;
  weatherAvailable: boolean;
  weather: {
    temperatureC: number | null;
    humidityPercent: number | null;
    windKmh: number | null;
    conditionLabel: string;
    isDay: boolean | null;
  };
  workload: {
    activeContinuityTasks: number;
    pairedDevicesConnected: number;
    systemMemoryRssMb: number;
    hostCpuLoad1m: number;
    uptimeMinutes: number;
  };
  adaptiveRecommendation: {
    focusIntent: string;
    suggestedThemePreset: ThemePresetId;
    suggestedMood: AIExpressionMood;
    suggestedCoreBrightness: number;
    rationale: string;
  };
}

function wmoWeatherLabel(code: number | null): string {
  if (code === null || !Number.isFinite(code)) return 'Unknown';
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code === 45 || code === 48) return 'Fog / mist';
  if (code >= 51 && code <= 67) return 'Rain / drizzle';
  if (code >= 71 && code <= 77) return 'Snowfall';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return `Conditions code ${code}`;
}

export async function getEnvironmentContext(
  scopeKey: string,
  query: { city?: string; lat?: number; lon?: number; focusIntent?: string } = {}
): Promise<EnvironmentContextSnapshot> {
  const now = new Date();
  const hour = now.getHours();
  const timeOfDay: EnvironmentContextSnapshot['timeOfDay'] =
    hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : hour >= 17 && hour < 21 ? 'evening' : 'night';

  let lat = typeof query.lat === 'number' && Number.isFinite(query.lat) ? query.lat : null;
  let lon = typeof query.lon === 'number' && Number.isFinite(query.lon) ? query.lon : null;
  let locationLabel = String(query.city || '').trim() || 'Local System Telemetry';

  let weatherAvailable = false;
  let weather: EnvironmentContextSnapshot['weather'] = {
    temperatureC: null,
    humidityPercent: null,
    windKmh: null,
    conditionLabel: 'Location not queried (specify city or coordinates for live Open-Meteo telemetry)',
    isDay: null,
  };

  try {
    if (query.city && (lat === null || lon === null)) {
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query.city.trim())}&count=1&language=en&format=json`;
      const geoRes = await fetch(geoUrl, { signal: AbortSignal.timeout(3500) });
      if (geoRes.ok) {
        const geoJson = (await geoRes.json()) as { results?: Array<{ latitude: number; longitude: number; name: string; country?: string }> };
        const hit = geoJson.results?.[0];
        if (hit) {
          lat = hit.latitude;
          lon = hit.longitude;
          locationLabel = hit.country ? `${hit.name}, ${hit.country}` : hit.name;
        }
      }
    }

    if (lat !== null && lon !== null) {
      const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,is_day&timezone=auto`;
      const wxRes = await fetch(wxUrl, { signal: AbortSignal.timeout(4000) });
      if (wxRes.ok) {
        const wxJson = (await wxRes.json()) as {
          current?: {
            temperature_2m?: number;
            relative_humidity_2m?: number;
            wind_speed_10m?: number;
            weather_code?: number;
            is_day?: number;
          };
        };
        if (wxJson.current) {
          weatherAvailable = true;
          weather = {
            temperatureC: typeof wxJson.current.temperature_2m === 'number' ? wxJson.current.temperature_2m : null,
            humidityPercent: typeof wxJson.current.relative_humidity_2m === 'number' ? wxJson.current.relative_humidity_2m : null,
            windKmh: typeof wxJson.current.wind_speed_10m === 'number' ? wxJson.current.wind_speed_10m : null,
            conditionLabel: wmoWeatherLabel(typeof wxJson.current.weather_code === 'number' ? wxJson.current.weather_code : null),
            isDay: typeof wxJson.current.is_day === 'number' ? wxJson.current.is_day === 1 : null,
          };
        }
      }
    }
  } catch {
    weather = {
      ...weather,
      conditionLabel: 'Live weather endpoint unreachable right now',
    };
  }

  const continuity = listContinuityState(scopeKey);
  const activeContinuityTasks = continuity.tasks.filter((t) => t.status === 'running' || t.status === 'waiting_approval').length;
  const companionSnap = phoneCompanionService.getDashboardSnapshot();
  const pairedDevicesConnected = companionSnap.devices.filter((d) => d.connected).length;

  const focusIntent = String(query.focusIntent || 'auto').toLowerCase();
  let suggestedThemePreset: ThemePresetId = 'luxury_black_titanium';
  let suggestedMood: AIExpressionMood = 'confident';
  let suggestedCoreBrightness = 1.0;
  let rationale = 'Balanced executive Spaceship Bridge configuration.';

  if (focusIntent.includes('cod') || focusIntent.includes('dev')) {
    suggestedThemePreset = 'minimal_professional';
    suggestedMood = 'serious';
    suggestedCoreBrightness = 0.85;
    rationale = 'Low-glare Minimal Professional surfaces with calm focused AI core luminosity for deep engineering work.';
  } else if (focusIntent.includes('research') || focusIntent.includes('deep')) {
    suggestedThemePreset = 'deep_space';
    suggestedMood = 'curious';
    suggestedCoreBrightness = 1.1;
    rationale = 'Deep Space contrast with Curious core telemetry optimized for multi-source synthesis.';
  } else if (focusIntent.includes('night') || timeOfDay === 'night') {
    suggestedThemePreset = 'midnight_purple';
    suggestedMood = 'calm';
    suggestedCoreBrightness = 0.72;
    rationale = `Nighttime ambient tuning (${now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}) lowers core luminosity to 72% for eye comfort.`;
  } else if (activeContinuityTasks > 0 || focusIntent.includes('exec')) {
    suggestedThemePreset = 'electric_blue_intelligence';
    suggestedMood = 'focused';
    suggestedCoreBrightness = 1.15;
    rationale = `${activeContinuityTasks} active background task(s) detected; Electric Blue telemetry maximizes active bridge readability.`;
  }

  return {
    checkedAt: now.toISOString(),
    locationLabel,
    coordinates: lat !== null && lon !== null ? { lat, lon } : null,
    timeOfDay,
    localTimeFormatted: now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    weatherAvailable,
    weather,
    workload: {
      activeContinuityTasks,
      pairedDevicesConnected,
      systemMemoryRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      hostCpuLoad1m: Math.round((os.loadavg()[0] || 0) * 100) / 100,
      uptimeMinutes: Math.round(process.uptime() / 60),
    },
    adaptiveRecommendation: {
      focusIntent: focusIntent || 'auto',
      suggestedThemePreset,
      suggestedMood,
      suggestedCoreBrightness,
      rationale,
    },
  };
}
