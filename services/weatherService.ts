import type {
  DailyAirTempRecord,
  DailyWeatherForecast,
  HourlyWeatherForecast,
  WeatherForecastState,
} from '../types';

export interface CurrentWeatherSnapshot {
  temperatureC: number | null;
  relativeHumidityPct: number | null;
  windSpeedKmh: number | null;
  weatherCode: number | null;
  time?: string;
}

export interface ETData {
  current: number | null;
  tomorrow: number | null;
  weekly: { date: string; value: number | null }[];
  dailyForecast: DailyWeatherForecast[];
  hourlyForecast: HourlyWeatherForecast[];
  currentWeather?: CurrentWeatherSnapshot | null;
  timezone?: string;
  utcOffsetSeconds?: number;
  unit: string;
  sunrise: string[];
  sunset: string[];
  fetchedAt?: number;
  weatherState: WeatherForecastState;
  validationIssues?: string[];
}

export interface WeatherValidationResult {
  weatherState: WeatherForecastState;
  isReliable: boolean;
  hasMissingDailyValues: boolean;
  hasMissingHourlyValues: boolean;
  strippedPastDays: number;
  strippedPastHours: number;
  validHorizonDays: number;
  issues: string[];
  sanitizedData: ETData | null;
}

const WEATHER_CACHE_PREFIX = 'smart_irrigation_weather_v5_';
export const WEATHER_FRESH_TTL_MS = 30 * 60 * 1000; // <= 30 min: fresh
export const WEATHER_CACHED_TTL_MS = 6 * 60 * 60 * 1000; // 30 min – 6 h: cached
export const WEATHER_STALE_TTL_MS = 24 * 60 * 60 * 1000; // 6 h – 24 h: stale; > 24 h: unavailable
const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;
const RETRY_DELAYS_MS = [0, 800, 2000];
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

const memoryCache = new Map<string, ETData>();
const inFlightRequests = new Map<string, Promise<ETData | null>>();

const getCacheKey = (lat: number, lon: number) => `${lat.toFixed(2)},${lon.toFixed(2)}`;

export const parseValidNonNegative = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
};

export const parseValidFinite = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return null;
  return num;
};

export const isValidIsoDate = (dateStr: unknown): dateStr is string => {
  if (typeof dateStr !== 'string') return false;
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
};

export const isValidIanaTimeZone = (tz: unknown): tz is string => {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
};

const resolveFieldDateForWeather = (
  nowMs: number,
  timezone?: string,
  utcOffsetSeconds?: number
): string => {
  if (isValidIanaTimeZone(timezone)) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone.trim(),
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date(nowMs));
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      const d = parts.find((p) => p.type === 'day')?.value;
      if (y && m && d) return `${y}-${m}-${d}`;
    } catch {
      // Fall through to offset fallback
    }
  }

  if (typeof utcOffsetSeconds === 'number' && Number.isFinite(utcOffsetSeconds)) {
    const shifted = new Date(nowMs + utcOffsetSeconds * 1000);
    return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(
      shifted.getUTCDate()
    ).padStart(2, '0')}`;
  }

  const local = new Date(nowMs);
  return `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(
    local.getDate()
  ).padStart(2, '0')}`;
};

/**
 * Classifies weather data freshness by fetchedAt age:
 * - <= 30 min -> 'fresh'
 * - <= 6 hours -> 'cached'
 * - 6–24 hours -> 'stale'
 * - > 24 hours or invalid fetchedAt -> 'unavailable'
 */
export const classifyWeatherAgeState = (
  fetchedAt: number | null | undefined,
  nowMs: number = Date.now()
): WeatherForecastState => {
  if (
    typeof fetchedAt !== 'number' ||
    !Number.isFinite(fetchedAt) ||
    fetchedAt <= 0
  ) {
    return 'unavailable';
  }
  if (fetchedAt - nowMs > MAX_FUTURE_CLOCK_SKEW_MS) {
    return 'unavailable';
  }
  const ageMs = Math.max(0, nowMs - fetchedAt);
  if (ageMs <= WEATHER_FRESH_TTL_MS) return 'fresh';
  if (ageMs <= WEATHER_CACHED_TTL_MS) return 'cached';
  if (ageMs <= WEATHER_STALE_TTL_MS) return 'stale';
  return 'unavailable';
};

/**
 * Validates weather payload completeness, timezone, calendar dates, and numeric fields
 * without substituting missing values with 0 (true 0 ET0 / 0 precipitation stays valid).
 * Strips past forecast periods relative to `nowMs` in the field timezone.
 */
export const validateWeatherData = (
  data: ETData | null | undefined,
  nowMs: number = Date.now()
): WeatherValidationResult => {
  if (!data) {
    return {
      weatherState: 'unavailable',
      isReliable: false,
      hasMissingDailyValues: false,
      hasMissingHourlyValues: false,
      strippedPastDays: 0,
      strippedPastHours: 0,
      validHorizonDays: 0,
      issues: ['weather_missing'],
      sanitizedData: null,
    };
  }

  const issues: string[] = [];
  const ageState = classifyWeatherAgeState(data.fetchedAt, nowMs);
  if (ageState === 'unavailable') {
    issues.push('weather_expired_or_missing_fetched_at');
    return {
      weatherState: 'unavailable',
      isReliable: false,
      hasMissingDailyValues: false,
      hasMissingHourlyValues: false,
      strippedPastDays: 0,
      strippedPastHours: 0,
      validHorizonDays: 0,
      issues,
      sanitizedData: null,
    };
  }

  const validTimezone = isValidIanaTimeZone(data.timezone) ? data.timezone.trim() : undefined;
  const validOffset =
    typeof data.utcOffsetSeconds === 'number' && Number.isFinite(data.utcOffsetSeconds)
      ? data.utcOffsetSeconds
      : undefined;

  if (!validTimezone && validOffset === undefined) {
    issues.push('invalid_timezone');
    return {
      weatherState: 'unavailable',
      isReliable: false,
      hasMissingDailyValues: false,
      hasMissingHourlyValues: false,
      strippedPastDays: 0,
      strippedPastHours: 0,
      validHorizonDays: 0,
      issues,
      sanitizedData: null,
    };
  }

  const fieldTodayIso = resolveFieldDateForWeather(nowMs, validTimezone, validOffset);

  const sanitizedDaily: DailyWeatherForecast[] = [];
  const seenDates = new Set<string>();
  let strippedPastDays = 0;
  let hasMissingDailyValues = false;
  let validHorizonDays = 0;

  if (Array.isArray(data.dailyForecast)) {
    for (let i = 0; i < data.dailyForecast.length; i++) {
      const entry = data.dailyForecast[i];
      if (!entry || !isValidIsoDate(entry.date)) {
        issues.push('invalid_daily_date');
        continue;
      }
      if (seenDates.has(entry.date)) continue;
      seenDates.add(entry.date);

      if (entry.date < fieldTodayIso) {
        strippedPastDays += 1;
        continue;
      }

      const et0 = parseValidNonNegative(entry.et0);
      const precipitationSum = parseValidNonNegative(entry.precipitationSum);
      const rawProb = parseValidNonNegative(entry.precipitationProbabilityMax);
      const precipitationProbabilityMax = rawProb !== null ? Math.min(100, rawProb) : null;
      const tempMax = parseValidFinite(entry.tempMax);
      const tempMin = parseValidFinite(entry.tempMin);
      const shortwaveRadiationSum = parseValidNonNegative(entry.shortwaveRadiationSum);

      if (et0 === null || precipitationSum === null || precipitationProbabilityMax === null) {
        hasMissingDailyValues = true;
      } else {
        validHorizonDays += 1;
      }

      sanitizedDaily.push({
        date: entry.date,
        et0,
        precipitationSum,
        precipitationProbabilityMax,
        tempMax,
        tempMin,
        shortwaveRadiationSum,
      });
    }
  }

  sanitizedDaily.sort((a, b) => a.date.localeCompare(b.date));

  const sanitizedHourly: HourlyWeatherForecast[] = [];
  let strippedPastHours = 0;
  let hasMissingHourlyValues = false;

  if (Array.isArray(data.hourlyForecast)) {
    for (let i = 0; i < data.hourlyForecast.length; i++) {
      const slot = data.hourlyForecast[i];
      if (!slot || typeof slot.time !== 'string') continue;
      const match = slot.time.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/);
      if (!match || !isValidIsoDate(match[1])) continue;
      const slotDate = match[1];
      const slotHour = Number(match[2]);
      const slotMin = Number(match[3]);
      if (slotHour < 0 || slotHour > 23 || slotMin < 0 || slotMin > 59) continue;

      // Exclude strictly past calendar days and today T00:00 (which represents yesterday's 23:00-24:00)
      if (slotDate < fieldTodayIso || (slotDate === fieldTodayIso && slotHour === 0 && slotMin === 0)) {
        strippedPastHours += 1;
        continue;
      }

      const et0 = parseValidNonNegative(slot.et0);
      const precipitation = parseValidNonNegative(slot.precipitation);
      const rawProb = parseValidNonNegative(slot.precipitationProbability);
      const precipitationProbability = rawProb !== null ? Math.min(100, rawProb) : null;

      if (et0 === null || precipitation === null || precipitationProbability === null) {
        hasMissingHourlyValues = true;
      }

      sanitizedHourly.push({
        time: slot.time,
        et0,
        precipitation,
        precipitationProbability,
      });
    }
  }

  if (sanitizedDaily.length === 0 || validHorizonDays === 0) {
    issues.push('empty_or_invalid_horizon');
    return {
      weatherState: 'unavailable',
      isReliable: false,
      hasMissingDailyValues,
      hasMissingHourlyValues,
      strippedPastDays,
      strippedPastHours,
      validHorizonDays: 0,
      issues,
      sanitizedData: null,
    };
  }

  if (hasMissingDailyValues) {
    issues.push('missing_daily_values');
  }
  if (hasMissingHourlyValues) {
    issues.push('missing_hourly_values');
  }
  if (ageState === 'stale') {
    issues.push('stale_weather');
  }

  const weekly = sanitizedDaily.slice(0, 7).map((d) => ({
    date: d.date,
    value: d.et0,
  }));

  const rawCurrent = data.currentWeather;
  const sanitizedCurrentWeather: CurrentWeatherSnapshot | null = rawCurrent
    ? {
        temperatureC:
          rawCurrent.temperatureC !== null &&
          typeof rawCurrent.temperatureC === 'number' &&
          Number.isFinite(rawCurrent.temperatureC) &&
          rawCurrent.temperatureC >= -80 &&
          rawCurrent.temperatureC <= 70
            ? rawCurrent.temperatureC
            : null,
        relativeHumidityPct:
          rawCurrent.relativeHumidityPct !== null &&
          typeof rawCurrent.relativeHumidityPct === 'number' &&
          Number.isFinite(rawCurrent.relativeHumidityPct) &&
          rawCurrent.relativeHumidityPct >= 0 &&
          rawCurrent.relativeHumidityPct <= 100
            ? rawCurrent.relativeHumidityPct
            : null,
        windSpeedKmh: parseValidNonNegative(rawCurrent.windSpeedKmh),
        weatherCode: parseValidNonNegative(rawCurrent.weatherCode),
        time: typeof rawCurrent.time === 'string' ? rawCurrent.time : undefined,
      }
    : null;

  const sanitizedData: ETData = {
    ...data,
    current: sanitizedDaily[0]?.et0 ?? null,
    tomorrow: sanitizedDaily[1]?.et0 ?? null,
    weekly,
    dailyForecast: sanitizedDaily,
    hourlyForecast: sanitizedHourly,
    currentWeather: sanitizedCurrentWeather,
    timezone: validTimezone,
    utcOffsetSeconds: validOffset,
    weatherState: ageState,
    validationIssues: issues,
  };

  const isReliable = (ageState === 'fresh' || ageState === 'cached') && validHorizonDays > 0;

  return {
    weatherState: ageState,
    isReliable,
    hasMissingDailyValues,
    hasMissingHourlyValues,
    strippedPastDays,
    strippedPastHours,
    validHorizonDays,
    issues,
    sanitizedData,
  };
};

const readCachedWeather = (cacheKey: string, nowMs: number = Date.now()): WeatherValidationResult | null => {
  const mem = memoryCache.get(cacheKey);
  if (mem) {
    const validated = validateWeatherData(mem, nowMs);
    if (validated.sanitizedData) {
      return validated;
    }
    memoryCache.delete(cacheKey);
  }

  try {
    const raw = localStorage.getItem(`${WEATHER_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ETData;
    const validated = validateWeatherData(parsed, nowMs);
    if (validated.sanitizedData) {
      memoryCache.set(cacheKey, validated.sanitizedData);
      return validated;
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

export const clearWeatherMemoryCache = () => {
  memoryCache.clear();
  inFlightRequests.clear();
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

export const parseOpenMeteoResponse = (data: any, nowMs: number = Date.now()): ETData => {
  if (!data?.daily || !Array.isArray(data.daily.time) || !Array.isArray(data.daily.et0_fao_evapotranspiration)) {
    throw new Error('Неповні дані в системі погоди');
  }

  const etValues: unknown[] = data.daily.et0_fao_evapotranspiration || [];
  const timeValues: unknown[] = data.daily.time || [];
  const precipValues: unknown[] = Array.isArray(data.daily.precipitation_sum)
    ? data.daily.precipitation_sum
    : [];
  const precipProbValues: unknown[] = Array.isArray(data.daily.precipitation_probability_max)
    ? data.daily.precipitation_probability_max
    : [];
  const tempMaxValues: unknown[] = Array.isArray(data.daily.temperature_2m_max)
    ? data.daily.temperature_2m_max
    : [];
  const tempMinValues: unknown[] = Array.isArray(data.daily.temperature_2m_min)
    ? data.daily.temperature_2m_min
    : [];
  const radiationValues: unknown[] = Array.isArray(data.daily.shortwave_radiation_sum)
    ? data.daily.shortwave_radiation_sum
    : [];
  const sunriseValues: string[] = Array.isArray(data.daily.sunrise) ? data.daily.sunrise : [];
  const sunsetValues: string[] = Array.isArray(data.daily.sunset) ? data.daily.sunset : [];

  const dailyForecast: DailyWeatherForecast[] = [];
  for (let i = 0; i < Math.min(7, timeValues.length); i++) {
    const dateVal = timeValues[i];
    if (!isValidIsoDate(dateVal)) continue;

    const et0 = parseValidNonNegative(etValues[i]);
    const precipitationSum = parseValidNonNegative(precipValues[i]);
    const rawProb = parseValidNonNegative(precipProbValues[i]);
    const precipitationProbabilityMax = rawProb !== null ? Math.min(100, rawProb) : null;
    const tempMax = parseValidFinite(tempMaxValues[i]);
    const tempMin = parseValidFinite(tempMinValues[i]);
    const shortwaveRadiationSum = parseValidNonNegative(radiationValues[i]);

    dailyForecast.push({
      date: dateVal,
      et0,
      precipitationSum,
      precipitationProbabilityMax,
      tempMax,
      tempMin,
      shortwaveRadiationSum,
    });
  }

  const hourlyForecast: HourlyWeatherForecast[] = [];
  if (
    data?.hourly &&
    Array.isArray(data.hourly.time) &&
    Array.isArray(data.hourly.et0_fao_evapotranspiration)
  ) {
    const hTimes: unknown[] = data.hourly.time;
    const hEt0: unknown[] = data.hourly.et0_fao_evapotranspiration;
    const hPrecip: unknown[] = Array.isArray(data.hourly.precipitation) ? data.hourly.precipitation : [];
    const hPrecipProb: unknown[] = Array.isArray(data.hourly.precipitation_probability)
      ? data.hourly.precipitation_probability
      : [];

    for (let i = 0; i < hTimes.length; i++) {
      const timeVal = hTimes[i];
      if (typeof timeVal !== 'string') continue;

      const et0 = parseValidNonNegative(hEt0[i]);
      const precipitation = parseValidNonNegative(hPrecip[i]);
      const rawProb = parseValidNonNegative(hPrecipProb[i]);
      const precipitationProbability = rawProb !== null ? Math.min(100, rawProb) : null;

      hourlyForecast.push({
        time: timeVal,
        et0,
        precipitation,
        precipitationProbability,
      });
    }
  }

  const timezone = isValidIanaTimeZone(data.timezone) ? data.timezone.trim() : undefined;
  const utcOffsetSeconds =
    typeof data.utc_offset_seconds === 'number' && Number.isFinite(data.utc_offset_seconds)
      ? data.utc_offset_seconds
      : undefined;

  const rawCurrentTemp = parseValidFinite(data?.current?.temperature_2m);
  const rawCurrentHumidity = parseValidNonNegative(data?.current?.relative_humidity_2m);
  const rawCurrentWind = parseValidNonNegative(data?.current?.wind_speed_10m);
  const rawCurrentCode = parseValidNonNegative(data?.current?.weather_code);
  const currentWeather: CurrentWeatherSnapshot | null =
    rawCurrentTemp !== null || rawCurrentHumidity !== null || rawCurrentWind !== null
      ? {
          temperatureC:
            rawCurrentTemp !== null && rawCurrentTemp >= -80 && rawCurrentTemp <= 70
              ? rawCurrentTemp
              : null,
          relativeHumidityPct:
            rawCurrentHumidity !== null ? Math.min(100, rawCurrentHumidity) : null,
          windSpeedKmh: rawCurrentWind,
          weatherCode: rawCurrentCode,
          time: typeof data?.current?.time === 'string' ? data.current.time : undefined,
        }
      : null;

  const rawResult: ETData = {
    current: dailyForecast[0]?.et0 ?? null,
    tomorrow: dailyForecast[1]?.et0 ?? null,
    weekly: dailyForecast.map((d) => ({ date: d.date, value: d.et0 })),
    dailyForecast,
    hourlyForecast,
    currentWeather,
    timezone,
    utcOffsetSeconds,
    unit: data.daily_units?.et0_fao_evapotranspiration || 'мм',
    sunrise: sunriseValues,
    sunset: sunsetValues,
    fetchedAt: nowMs,
    weatherState: 'fresh',
  };

  const validated = validateWeatherData(rawResult, nowMs);
  if (!validated.sanitizedData) {
    throw new Error('Невалідні дані прогнозу погоди Open-Meteo');
  }
  return validated.sanitizedData;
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
  const nowMs = Date.now();

  if (!options.forceRefresh) {
    const cached = readCachedWeather(cacheKey, nowMs);
    // Only skip network fetch when data is strictly 'fresh' (<= 30 min).
    // For 'cached' (30m–6h) or 'stale' (6–24h), always attempt a refresh first!
    if (cached?.sanitizedData && cached.weatherState === 'fresh') {
      return cached.sanitizedData;
    }
  }

  const existingRequest = inFlightRequests.get(cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  const latitude = lat.toFixed(4);
  const longitude = lon.toFixed(4);
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
    `&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m` +
    `&daily=et0_fao_evapotranspiration,precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,shortwave_radiation_sum,sunrise,sunset` +
    `&hourly=et0_fao_evapotranspiration,precipitation,precipitation_probability` +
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
        const parsed = parseOpenMeteoResponse(json, Date.now());
        writeCachedWeather(cacheKey, parsed);
        return parsed;
      } catch (error) {
        lastErrorReason = error instanceof Error ? error.message : String(error);
        if (attempt < RETRY_DELAYS_MS.length - 1) {
          continue;
        }
      }
    }

    // Fallback to validated cached/stale forecast (past periods stripped; > 24h returns null)
    const fallback = readCachedWeather(cacheKey, Date.now());
    if (fallback?.sanitizedData) {
      console.warn(
        `Open-Meteo temporarily unavailable (${lastErrorReason}); returning ${fallback.weatherState} forecast.`
      );
      return fallback.sanitizedData;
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

// =============================================================================
// Historical Observed Daily Air Temperature Fetch for FAO 56 Rev.1 (2025) GDD
// Uses Open-Meteo Archive API (air temperature at 2m: Tmax, Tmin).
// Strictly separates observed historical dates (<= referenceDate) from forecast (> referenceDate).
// =============================================================================

export interface HistoricalAirTempData {
  startDate: string;
  endDate: string;
  records: DailyAirTempRecord[];
  fetchedAt: number;
  source: 'open_meteo_archive';
}

const HIST_AIR_TEMP_CACHE_PREFIX = 'smart_irrigation_hist_air_v1_';
const HIST_AIR_TEMP_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const histMemoryCache = new Map<string, HistoricalAirTempData>();
const histInFlightRequests = new Map<string, Promise<HistoricalAirTempData | null>>();

const getHistoricalCacheKey = (
  lat: number,
  lon: number,
  startDate: string,
  endDate: string
) => `${lat.toFixed(2)},${lon.toFixed(2)}_${startDate}_${endDate}`;

const readCachedHistoricalAirTemps = (
  cacheKey: string,
  nowMs: number = Date.now(),
  allowStale = false
): HistoricalAirTempData | null => {
  const mem = histMemoryCache.get(cacheKey);
  if (mem && (allowStale || nowMs - mem.fetchedAt <= HIST_AIR_TEMP_TTL_MS)) {
    return mem;
  }
  try {
    const raw = localStorage.getItem(`${HIST_AIR_TEMP_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HistoricalAirTempData;
    if (
      parsed &&
      Array.isArray(parsed.records) &&
      typeof parsed.fetchedAt === 'number' &&
      (allowStale || nowMs - parsed.fetchedAt <= HIST_AIR_TEMP_TTL_MS)
    ) {
      histMemoryCache.set(cacheKey, parsed);
      return parsed;
    }
  } catch {
    // Ignore corrupted storage entries
  }
  return null;
};

const writeCachedHistoricalAirTemps = (cacheKey: string, data: HistoricalAirTempData) => {
  histMemoryCache.set(cacheKey, data);
  try {
    localStorage.setItem(`${HIST_AIR_TEMP_CACHE_PREFIX}${cacheKey}`, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
};

export const parseOpenMeteoArchiveAirTemps = (
  json: any,
  startDate: string,
  endDate: string,
  nowMs: number = Date.now()
): HistoricalAirTempData | null => {
  if (!json?.daily || !Array.isArray(json.daily.time)) return null;
  const times: unknown[] = json.daily.time;
  const tMaxArr: unknown[] = Array.isArray(json.daily.temperature_2m_max)
    ? json.daily.temperature_2m_max
    : [];
  const tMinArr: unknown[] = Array.isArray(json.daily.temperature_2m_min)
    ? json.daily.temperature_2m_min
    : [];

  const records: DailyAirTempRecord[] = [];
  for (let i = 0; i < times.length; i++) {
    const dt = times[i];
    if (!isValidIsoDate(dt)) continue;
    const tempMax = parseValidFinite(tMaxArr[i]);
    const tempMin = parseValidFinite(tMinArr[i]);
    records.push({
      date: dt,
      tempMax,
      tempMin,
      source: 'observed',
    });
  }

  records.sort((a, b) => a.date.localeCompare(b.date));

  return {
    startDate,
    endDate,
    records,
    fetchedAt: nowMs,
    source: 'open_meteo_archive',
  };
};

/**
 * Fetches historical daily outdoor air temperatures (Tmax, Tmin at 2m) from Open-Meteo Archive API
 * for GDD accumulation from `startDateIso` up to `endDateIso` (clamped to yesterday/today).
 * Never throws; gracefully returns cached data or null when offline/unavailable.
 */
export const fetchHistoricalDailyAirTemps = async (
  lat: number,
  lon: number,
  startDateIso: string,
  endDateIso: string
): Promise<HistoricalAirTempData | null> => {
  if (!isValidIsoDate(startDateIso) || !isValidIsoDate(endDateIso) || startDateIso > endDateIso) {
    return null;
  }

  const cacheKey = getHistoricalCacheKey(lat, lon, startDateIso, endDateIso);
  const nowMs = Date.now();
  const cached = readCachedHistoricalAirTemps(cacheKey, nowMs, false);
  if (cached) {
    return cached;
  }

  const existing = histInFlightRequests.get(cacheKey);
  if (existing) {
    return existing;
  }

  const latitude = lat.toFixed(4);
  const longitude = lon.toFixed(4);
  const url =
    `https://archive-api.open-meteo.com/v1/archive?latitude=${latitude}&longitude=${longitude}` +
    `&start_date=${startDateIso}&end_date=${endDateIso}` +
    `&daily=temperature_2m_max,temperature_2m_min&timezone=auto`;

  const reqPromise = (async (): Promise<HistoricalAirTempData | null> => {
    try {
      const response = await fetchWithTimeout(url, 10000);
      if (!response.ok) {
        return readCachedHistoricalAirTemps(cacheKey, Date.now(), true);
      }
      const json = await response.json();
      const parsed = parseOpenMeteoArchiveAirTemps(json, startDateIso, endDateIso, Date.now());
      if (parsed && parsed.records.length > 0) {
        writeCachedHistoricalAirTemps(cacheKey, parsed);
        return parsed;
      }
      return readCachedHistoricalAirTemps(cacheKey, Date.now(), true);
    } catch {
      return readCachedHistoricalAirTemps(cacheKey, Date.now(), true);
    }
  })();

  histInFlightRequests.set(cacheKey, reqPromise);
  try {
    return await reqPromise;
  } finally {
    histInFlightRequests.delete(cacheKey);
  }
};

/**
 * Strictly separates observed historical air temperatures (date <= referenceDateIso)
 * from forecast air temperatures (date > referenceDateIso).
 * Note: For `today` (date === referenceDateIso), Open-Meteo Archive often lags 1-2 days,
 * so today's Tmax/Tmin from the forecast endpoint is only used if archive has no record for that date.
 */
export const extractObservedAndForecastAirTemps = (
  historical: HistoricalAirTempData | null | undefined,
  dailyForecast: DailyWeatherForecast[] | null | undefined,
  referenceDateIso: string
): { observedAirTemps: DailyAirTempRecord[]; forecastAirTemps: DailyAirTempRecord[] } => {
  const observedMap = new Map<string, DailyAirTempRecord>();

  if (historical?.records) {
    for (const rec of historical.records) {
      if (rec.date <= referenceDateIso && rec.tempMax !== null && rec.tempMin !== null) {
        observedMap.set(rec.date, { ...rec, source: 'observed' });
      }
    }
  }

  const forecastAirTemps: DailyAirTempRecord[] = [];
  if (Array.isArray(dailyForecast)) {
    for (const day of dailyForecast) {
      if (!isValidIsoDate(day.date)) continue;
      if (day.date > referenceDateIso) {
        forecastAirTemps.push({
          date: day.date,
          tempMax: day.tempMax,
          tempMin: day.tempMin,
          source: 'forecast',
        });
      }
    }
  }

  const observedAirTemps = Array.from(observedMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  forecastAirTemps.sort((a, b) => a.date.localeCompare(b.date));

  return { observedAirTemps, forecastAirTemps };
};

