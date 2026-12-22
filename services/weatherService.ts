import type { DailyWeatherForecast } from '../types';

export interface ETData {
  current: number;
  tomorrow: number;
  weekly: { date: string; value: number }[];
  dailyForecast: DailyWeatherForecast[];
  unit: string;
  sunrise: string[];
  sunset: string[];
  fetchedAt?: number;
}

const WEATHER_CACHE_PREFIX = 'smart_irrigation_weather_v2_';
const FRESH_TTL_MS = 30 * 60 * 1000; // 30 minutes
const STALE_FALLBACK_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours fallback on transient API outages
const RETRY_DELAYS_MS = [0, 800, 2000];
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

const memoryCache = new Map<string, ETData>();
const inFlightRequests = new Map<string, Promise<ETData | null>>();

const getCacheKey = (lat: number, lon: number) => `${lat.toFixed(2)},${lon.toFixed(2)}`;

const readCachedWeather = (cacheKey: string, maxAgeMs: number): ETData | null => {
  const now = Date.now();
  const mem = memoryCache.get(cacheKey);
  if (mem && mem.fetchedAt && now - mem.fetchedAt <= maxAgeMs) {
    return mem;
  }

  try {
    const raw = localStorage.getItem(`${WEATHER_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ETData;
    if (
      parsed &&
      parsed.fetchedAt &&
      now - parsed.fetchedAt <= maxAgeMs &&
      Array.isArray(parsed.dailyForecast) &&
      parsed.dailyForecast.length > 0
    ) {
      memoryCache.set(cacheKey, parsed);
      return parsed;
    }
  } catch {
    // Ignore corrupted storage entries
  }
  return null;
};

const writeCachedWeather = (cacheKey: string, data: ETData) => {
  memoryCache.set(cacheKey, data);
  try {
    localStorage.setItem(`${WEATHER_CACHE_PREFIX}${cacheKey}`, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const fetchWithTimeout = async (url: string, timeoutMs = 10000): Promise<Response> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
};

const parseOpenMeteoResponse = (data: any): ETData => {
  if (!data?.daily || !Array.isArray(data.daily.et0_fao_evapotranspiration)) {
    throw new Error('Неповні дані в системі погоди');
  }

  const etValues: number[] = data.daily.et0_fao_evapotranspiration || [];
  const timeValues: string[] = data.daily.time || [];
  const precipValues: number[] = data.daily.precipitation_sum || [];
  const precipProbValues: number[] = data.daily.precipitation_probability_max || [];
  const tempMaxValues: number[] = data.daily.temperature_2m_max || [];
  const tempMinValues: number[] = data.daily.temperature_2m_min || [];
  const radiationValues: number[] = data.daily.shortwave_radiation_sum || [];
  const sunriseValues: string[] = data.daily.sunrise || [];
  const sunsetValues: string[] = data.daily.sunset || [];

  const weekly = timeValues.slice(0, 7).map((date: string, index: number) => ({
    date,
    value: Number(etValues[index] ?? 0),
  }));

  const dailyForecast: DailyWeatherForecast[] = timeValues.slice(0, 7).map((date: string, index: number) => ({
    date,
    et0: Number(etValues[index] ?? 0),
    precipitationSum: Number(precipValues[index] ?? 0),
    precipitationProbabilityMax: Number(precipProbValues[index] ?? 0),
    tempMax: Number(tempMaxValues[index] ?? 0),
    tempMin: Number(tempMinValues[index] ?? 0),
    shortwaveRadiationSum: Number(radiationValues[index] ?? 0),
  }));

  return {
    current: Number(etValues[0] ?? 0),
    tomorrow: Number(etValues[1] ?? 0),
    weekly,
    dailyForecast,
    unit: data.daily_units?.et0_fao_evapotranspiration || 'мм',
    sunrise: sunriseValues,
    sunset: sunsetValues,
    fetchedAt: Date.now(),
  };
};

export interface FetchET0Options {
  forceRefresh?: boolean;
}

export const fetchET0Data = async (
  lat: number,
  lon: number,
  options: FetchET0Options = {}
): Promise<ETData | null> => {
  const cacheKey = getCacheKey(lat, lon);

  if (!options.forceRefresh) {
    const fresh = readCachedWeather(cacheKey, FRESH_TTL_MS);
    if (fresh) return fresh;
  }

  const existingRequest = inFlightRequests.get(cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  const latitude = lat.toFixed(4);
  const longitude = lon.toFixed(4);
  // 7-денний агрономічний прогноз Open-Meteo: ET₀, опади, імовірність опадів, температура, радіація, схід/захід сонця
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
    `&daily=et0_fao_evapotranspiration,precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,shortwave_radiation_sum,sunrise,sunset` +
    `&forecast_days=7&timezone=auto`;

  const requestPromise = (async (): Promise<ETData | null> => {
    let lastErrorReason = '';

    for (let attempt = 0; attempt < RETRY_DELAYS_MS.length; attempt++) {
      if (RETRY_DELAYS_MS[attempt] > 0) {
        await sleep(RETRY_DELAYS_MS[attempt]);
      }

      try {
        const response = await fetchWithTimeout(url);

        if (!response.ok) {
          lastErrorReason = `HTTP ${response.status}`;
          if (RETRYABLE_STATUSES.has(response.status) && attempt < RETRY_DELAYS_MS.length - 1) {
            continue;
          }
          break;
        }

        const json = await response.json();
        const parsed = parseOpenMeteoResponse(json);
        writeCachedWeather(cacheKey, parsed);
        return parsed;
      } catch (error) {
        lastErrorReason = error instanceof Error ? error.message : String(error);
        if (attempt < RETRY_DELAYS_MS.length - 1) {
          continue;
        }
      }
    }

    // Graceful fallback to last known cached forecast during transient Open-Meteo 503/network outages
    const stale = readCachedWeather(cacheKey, STALE_FALLBACK_TTL_MS);
    if (stale) {
      console.warn(`Open-Meteo temporarily unavailable (${lastErrorReason}); using cached forecast.`);
      return stale;
    }

    console.warn(`Open-Meteo temporarily unavailable (${lastErrorReason}).`);
    return null;
  })();

  inFlightRequests.set(cacheKey, requestPromise);
  try {
    return await requestPromise;
  } finally {
    inFlightRequests.delete(cacheKey);
  }
};
