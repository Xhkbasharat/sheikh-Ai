import { appCache } from './cacheService.ts';
import type { LiveIntelItem, LiveIntelResponse } from '../types/database.ts';

function weatherCodeLabel(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code <= 48) return 'Fog';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Mixed conditions';
}

async function fetchLiveWeather(location: string): Promise<LiveIntelResponse['weather']> {
  const cleanLoc = location.trim() || 'London';
  const cacheKey = `liveintel:weather:${cleanLoc.toLowerCase()}`;
  const cached = appCache.get<LiveIntelResponse['weather']>(cacheKey);
  if (cached) return { ...cached, status: 'CACHED' };

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanLoc)}&count=1&language=en&format=json`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!geoRes.ok) throw new Error(`Geocoding HTTP ${geoRes.status}`);
    const geoJson = (await geoRes.json()) as any;
    const place = geoJson.results?.[0];
    if (!place) throw new Error(`Location "${cleanLoc}" not found.`);

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,uv_index&hourly=temperature_2m,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_hours=24&forecast_days=7&timezone=auto`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!wxRes.ok) throw new Error(`Forecast HTTP ${wxRes.status}`);
    const wxJson = (await wxRes.json()) as any;
    const curr = wxJson.current || {};

    const hourlyTimes: string[] = Array.isArray(wxJson.hourly?.time) ? wxJson.hourly.time : [];
    const hourlyTemps: number[] = Array.isArray(wxJson.hourly?.temperature_2m) ? wxJson.hourly.temperature_2m : [];
    const hourlyPrecip: number[] = Array.isArray(wxJson.hourly?.precipitation_probability) ? wxJson.hourly.precipitation_probability : [];
    const hourly = hourlyTimes.slice(0, 24).map((t, idx) => {
      const hourPart = String(t).split('T')[1]?.slice(0, 5) || `${idx}:00`;
      return {
        time: String(t),
        label: hourPart,
        tempC: typeof hourlyTemps[idx] === 'number' ? Math.round(hourlyTemps[idx] * 10) / 10 : 0,
        precipProbPct: typeof hourlyPrecip[idx] === 'number' ? Math.round(hourlyPrecip[idx]) : 0,
      };
    });

    const dailyDates: string[] = Array.isArray(wxJson.daily?.time) ? wxJson.daily.time : [];
    const dailyMax: number[] = Array.isArray(wxJson.daily?.temperature_2m_max) ? wxJson.daily.temperature_2m_max : [];
    const dailyMin: number[] = Array.isArray(wxJson.daily?.temperature_2m_min) ? wxJson.daily.temperature_2m_min : [];
    const dailyCodes: number[] = Array.isArray(wxJson.daily?.weather_code) ? wxJson.daily.weather_code : [];
    const dailyPrecip: number[] = Array.isArray(wxJson.daily?.precipitation_probability_max) ? wxJson.daily.precipitation_probability_max : [];
    const daily = dailyDates.slice(0, 7).map((d, idx) => {
      const dt = new Date(`${d}T12:00:00Z`);
      const dayLabel = Number.isNaN(dt.getTime())
        ? d
        : dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
      return {
        date: String(d),
        dayLabel,
        maxC: typeof dailyMax[idx] === 'number' ? Math.round(dailyMax[idx] * 10) / 10 : 0,
        minC: typeof dailyMin[idx] === 'number' ? Math.round(dailyMin[idx] * 10) / 10 : 0,
        condition: typeof dailyCodes[idx] === 'number' ? weatherCodeLabel(dailyCodes[idx]) : 'Clear',
        precipProbPct: typeof dailyPrecip[idx] === 'number' ? Math.round(dailyPrecip[idx]) : 0,
      };
    });

    const payload: LiveIntelResponse['weather'] = {
      status: 'LIVE',
      locationLabel: `${place.name}${place.country ? `, ${place.country}` : ''}`,
      temperatureC: typeof curr.temperature_2m === 'number' ? curr.temperature_2m : undefined,
      apparentTempC: typeof curr.apparent_temperature === 'number' ? curr.apparent_temperature : undefined,
      humidityPct: typeof curr.relative_humidity_2m === 'number' ? curr.relative_humidity_2m : undefined,
      uvIndex: typeof curr.uv_index === 'number' ? curr.uv_index : undefined,
      windSpeedKmh: typeof curr.wind_speed_10m === 'number' ? curr.wind_speed_10m : undefined,
      condition: typeof curr.weather_code === 'number' ? weatherCodeLabel(curr.weather_code) : 'Measured',
      hourly,
      daily,
      sourceName: 'Open-Meteo Live Weather API',
      sourceUrl: 'https://open-meteo.com/',
      observedAt: curr.time ? String(curr.time) : new Date().toISOString(),
    };
    appCache.set(cacheKey, payload, 180_000);
    return payload;
  } catch (err: any) {
    return {
      status: 'UNAVAILABLE',
      locationLabel: cleanLoc,
      sourceName: 'Open-Meteo Live Weather API',
      sourceUrl: 'https://open-meteo.com/',
      error: err?.message || 'Live weather feed unreachable.',
    };
  }
}

async function fetchHackerNewsLive(): Promise<{ status: 'LIVE' | 'CACHED' | 'UNAVAILABLE'; items: LiveIntelItem[]; error?: string }> {
  const cached = appCache.get<LiveIntelItem[]>('liveintel:hn');
  if (cached) return { status: 'CACHED', items: cached.map((i) => ({ ...i, status: 'CACHED' })) };

  try {
    const idsRes = await fetch('https://hacker-news.firebaseio.com/v0/topstories.json', {
      signal: AbortSignal.timeout(6000),
    });
    if (!idsRes.ok) throw new Error(`HN HTTP ${idsRes.status}`);
    const ids = ((await idsRes.json()) as number[]).slice(0, 6);
    const stories = await Promise.all(
      ids.map(async (id) => {
        const r = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {
          signal: AbortSignal.timeout(5000),
        });
        return r.ok ? r.json() : null;
      })
    );
    const nowIso = new Date().toISOString();
    const items: LiveIntelItem[] = stories
      .filter((s: any) => s && s.title)
      .map((s: any) => ({
        id: `hn_${s.id}`,
        category: 'tech',
        title: String(s.title),
        summary: `Submitted by ${s.by || 'community'} · ${Number(s.score || 0)} points · ${Number(s.descendants || 0)} comments`,
        sourceName: 'Hacker News',
        sourceUrl: String(s.url || `https://news.ycombinator.com/item?id=${s.id}`),
        publishedAt: s.time ? new Date(s.time * 1000).toISOString() : nowIso,
        fetchedAt: nowIso,
        metricLabel: `${Number(s.score || 0)} pts`,
        status: 'LIVE',
      }));
    appCache.set('liveintel:hn', items, 180_000);
    return { status: 'LIVE', items };
  } catch (err: any) {
    return { status: 'UNAVAILABLE', items: [], error: err?.message || 'Hacker News feed unavailable.' };
  }
}

async function fetchWikipediaCurrentFeed(): Promise<{ status: 'LIVE' | 'CACHED' | 'UNAVAILABLE'; items: LiveIntelItem[]; error?: string }> {
  const cached = appCache.get<LiveIntelItem[]>('liveintel:wiki');
  if (cached) return { status: 'CACHED', items: cached.map((i) => ({ ...i, status: 'CACHED' })) };

  try {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    const d = String(now.getUTCDate()).padStart(2, '0');
    const res = await fetch(`https://en.wikipedia.org/api/rest_v1/feed/featured/${y}/${m}/${d}`, {
      headers: { 'User-Agent': 'SHEIKH-AI-LiveIntel/1.0' },
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
    const data = (await res.json()) as any;
    const nowIso = new Date().toISOString();
    const items: LiveIntelItem[] = [];

    const newsList = Array.isArray(data.news) ? data.news.slice(0, 4) : [];
    for (let i = 0; i < newsList.length; i += 1) {
      const n = newsList[i];
      const storyText = String(n.story || '').replace(/<[^>]+>/g, '').trim();
      const firstLink = n.links?.[0];
      items.push({
        id: `wiki_news_${i}`,
        category: 'world_news',
        title: firstLink?.titles?.normalized || storyText.slice(0, 90) || 'Wikipedia In The News',
        summary: storyText || firstLink?.extract || '',
        sourceName: 'Wikipedia Current Events',
        sourceUrl: firstLink?.content_urls?.desktop?.page || 'https://en.wikipedia.org/wiki/Portal:Current_events',
        publishedAt: nowIso,
        fetchedAt: nowIso,
        status: 'LIVE',
      });
    }

    if (data.tfa?.titles?.normalized) {
      items.push({
        id: 'wiki_tfa',
        category: 'reference',
        title: `Featured: ${data.tfa.titles.normalized}`,
        summary: String(data.tfa.extract || '').slice(0, 240),
        sourceName: 'Wikipedia Featured Article',
        sourceUrl: data.tfa.content_urls?.desktop?.page || 'https://en.wikipedia.org/',
        publishedAt: nowIso,
        fetchedAt: nowIso,
        status: 'LIVE',
      });
    }

    appCache.set('liveintel:wiki', items, 300_000);
    return { status: 'LIVE', items };
  } catch (err: any) {
    return { status: 'UNAVAILABLE', items: [], error: err?.message || 'Wikipedia live feed unavailable.' };
  }
}

async function fetchRedditPublicFeed(): Promise<{ status: 'LIVE' | 'CACHED' | 'UNAVAILABLE'; items: LiveIntelItem[]; error?: string }> {
  const cached = appCache.get<LiveIntelItem[]>('liveintel:reddit');
  if (cached) return { status: 'CACHED', items: cached.map((i) => ({ ...i, status: 'CACHED' })) };

  try {
    const res = await fetch('https://www.reddit.com/r/technology/hot.json?limit=5', {
      headers: { 'User-Agent': 'SHEIKH-AI-LiveIntel/1.0' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`Reddit HTTP ${res.status}`);
    const json = (await res.json()) as any;
    const nowIso = new Date().toISOString();
    const children = json?.data?.children || [];
    const items: LiveIntelItem[] = children
      .map((c: any) => c.data)
      .filter((p: any) => p && !p.stickied && p.title)
      .slice(0, 4)
      .map((p: any) => ({
        id: `reddit_${p.id}`,
        category: 'discussion' as const,
        title: String(p.title),
        summary: `r/${p.subreddit || 'technology'} · ${Number(p.score || 0)} upvotes · ${Number(p.num_comments || 0)} comments`,
        sourceName: `Reddit r/${p.subreddit || 'technology'}`,
        sourceUrl: `https://www.reddit.com${p.permalink}`,
        publishedAt: p.created_utc ? new Date(p.created_utc * 1000).toISOString() : nowIso,
        fetchedAt: nowIso,
        metricLabel: `${Number(p.score || 0)} ↑`,
        status: 'LIVE' as const,
      }));
    appCache.set('liveintel:reddit', items, 180_000);
    return { status: 'LIVE', items };
  } catch (err: any) {
    return { status: 'UNAVAILABLE', items: [], error: err?.message || 'Reddit public feed unavailable or rate-limited.' };
  }
}

export async function fetchLiveIntelligenceCentre(location = 'London'): Promise<LiveIntelResponse> {
  const nowIso = new Date().toISOString();
  const [weather, hn, wiki, reddit] = await Promise.all([
    fetchLiveWeather(location),
    fetchHackerNewsLive(),
    fetchWikipediaCurrentFeed(),
    fetchRedditPublicFeed(),
  ]);

  const items: LiveIntelItem[] = [...hn.items, ...wiki.items, ...reddit.items];

  return {
    location: weather.locationLabel || location,
    fetchedAt: nowIso,
    weather,
    feeds: [
      {
        id: 'weather',
        label: 'Open-Meteo Weather',
        status: weather.status,
        itemCount: weather.status !== 'UNAVAILABLE' ? 1 : 0,
        lastUpdatedAt: weather.observedAt || nowIso,
        error: weather.error,
      },
      {
        id: 'hackernews',
        label: 'Hacker News Tech',
        status: hn.status,
        itemCount: hn.items.length,
        lastUpdatedAt: nowIso,
        error: hn.error,
      },
      {
        id: 'wikipedia',
        label: 'Wikipedia World Events',
        status: wiki.status,
        itemCount: wiki.items.length,
        lastUpdatedAt: nowIso,
        error: wiki.error,
      },
      {
        id: 'reddit',
        label: 'Reddit r/technology',
        status: reddit.status,
        itemCount: reddit.items.length,
        lastUpdatedAt: nowIso,
        error: reddit.error,
      },
    ],
    items,
  };
}
