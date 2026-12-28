import { describe, it, expect } from 'vitest';
import type {
  DailyWeatherForecast,
  HourlyWeatherForecast,
  MoistureEvaluation,
  SensorCalibration,
  SparklinePoint,
} from '../types';
import {
  calculateDynamicFao56Threshold,
  calculateWaterReserveMm,
  calculateWaterStressKs,
  computeIrrigationForecast,
  computeTodayHourlyRemainder,
  computeWaterBalanceStep,
  estimateAlphaFromDryingHistory,
  resolveFieldLocalDateTime,
  resolveSpatialWaterBalanceParams,
  resolveStationAgronomics,
  resolveThresholdMode,
} from './waterBalance';
import { evaluateMoisture } from './moistureModel';
import {
  estimateRelativeThresholdDynamics,
  evaluateIrrigationDecision,
  MIN_MEANINGFUL_DROP_PER_HOUR,
  MIN_MEANINGFUL_VWC_DROP_PER_HOUR,
} from './irrigationDecision';
import {
  classifyWeatherAgeState,
  parseOpenMeteoResponse,
  validateWeatherData,
  type ETData,
} from '../services/weatherService';

const FIELD_TZ = 'Europe/Kyiv';

const makeCalibration = (
  overrides?: Partial<NonNullable<SensorCalibration['agronomicSettings']>>
): SensorCalibration => ({
  mode: 'agronomic',
  soilTypeId: 'loam',
  agronomicSettings: {
    cropId: 'tomato',
    stageId: 'mid',
    autoStage: false,
    cultivationType: 'open_field',
    rootDepthCm: 40,
    ...overrides,
  },
});

const makeEvaluation = (
  vwc: number,
  calibration: SensorCalibration
): MoistureEvaluation => {
  const agro = resolveStationAgronomics(calibration);
  const awPct = Math.round(
    ((vwc - agro.soilThresholds.pwp) / (agro.soilThresholds.fc - agro.soilThresholds.pwp)) * 100
  );
  const isDry = vwc <= agro.thresholdVwc;
  return {
    mode: 'agronomic',
    rawAdc: 2000,
    model: 'SEN0308',
    modelName: 'SEN0308',
    index: awPct,
    vwc,
    awPercent: awPct,
    state: isDry ? 'DRY' : 'OPTIMAL',
    labelUk: isDry ? 'Сухо' : 'Оптимально',
    colorClass: isDry ? 'text-amber-600' : 'text-emerald-600',
    badgeBgClass: isDry ? 'bg-amber-100' : 'bg-emerald-100',
    descriptionUk: isDry ? 'Нижче порогу' : 'Оптимальний діапазон',
    needsWatering: isDry,
    thresholdVwc: agro.thresholdVwc,
    rootDepthCm: agro.rootDepthCm,
    soilThresholds: agro.soilThresholds,
    cultivationType: agro.cultivationType,
  };
};

/**
 * Builds 24 Open-Meteo preceding-hour slots covering calendar day `dateIso`:
 *   - `${dateIso}T01:00` .. `${dateIso}T23:00` -> [00:00..23:00]
 *   - `${nextDayIso}T00:00` -> [23:00..24:00]
 * Plus optionally `${dateIso}T00:00` (previous day's 23:00..24:00) to verify it is excluded.
 */
const buildHourlyDay = (
  dateIso: string,
  nextDayIso: string,
  options?: {
    et0ByHourEnd?: Record<number, number>; // 1..24 (24 = nextDay T00:00)
    precipByHourEnd?: Record<number, { mm: number; prob: number }>;
    includeMidnightYesterdaySlot?: { et0: number; mm: number; prob: number };
  }
): HourlyWeatherForecast[] => {
  const slots: HourlyWeatherForecast[] = [];

  if (options?.includeMidnightYesterdaySlot) {
    slots.push({
      time: `${dateIso}T00:00`,
      et0: options.includeMidnightYesterdaySlot.et0,
      precipitation: options.includeMidnightYesterdaySlot.mm,
      precipitationProbability: options.includeMidnightYesterdaySlot.prob,
    });
  }

  for (let h = 1; h <= 24; h++) {
    const time =
      h < 24
        ? `${dateIso}T${String(h).padStart(2, '0')}:00`
        : `${nextDayIso}T00:00`;
    // Realistic daytime ET0 bell curve (~4.8 mm/day total) unless overridden
    const defaultEt0 =
      h >= 7 && h <= 19
        ? h >= 11 && h <= 15
          ? 0.55
          : h >= 9 && h <= 17
          ? 0.35
          : 0.1625
        : 0.0;
    const et0 =
      options?.et0ByHourEnd && h in options.et0ByHourEnd
        ? options.et0ByHourEnd[h]
        : defaultEt0;
    const rain = options?.precipByHourEnd?.[h] ?? { mm: 0, prob: 0 };

    slots.push({
      time,
      et0,
      precipitation: rain.mm,
      precipitationProbability: rain.prob,
    });
  }

  return slots;
};

const buildDailyHorizon = (
  dates: string[],
  overrides?: Record<string, Partial<DailyWeatherForecast>>
): DailyWeatherForecast[] =>
  dates.map((date) => ({
    date,
    et0: 4.5,
    precipitationSum: 0,
    precipitationProbabilityMax: 10,
    tempMax: 26,
    tempMin: 15,
    shortwaveRadiationSum: 22,
    ...(overrides?.[date] || {}),
  }));

describe('computeIrrigationForecast — hourly remainder, calendar indexing & edge cases', () => {
  it('distinguishes morning vs evening measurements without double-subtracting elapsed ETc', () => {
    const calibration = makeCalibration();
    const daily = buildDailyHorizon([
      '2026-06-15',
      '2026-06-16',
      '2026-06-17',
      '2026-06-18',
      '2026-06-19',
    ]);
    const hourly = buildHourlyDay('2026-06-15', '2026-06-16');

    const agro = resolveStationAgronomics(calibration);
    // +3.0% VWC above threshold (~12 mm reserve at Zr=40 cm)
    const evaluation = makeEvaluation(agro.thresholdVwc + 3.0, calibration);

    // 07:00 Europe/Kyiv (UTC+3 in summer -> 04:00Z)
    const morning = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: daily,
      hourlyForecast: hourly,
      measurementTimestamp: '2026-06-15T04:00:00Z',
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    // 20:00 Europe/Kyiv (UTC+3 -> 17:00Z)
    const evening = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: daily,
      hourlyForecast: hourly,
      measurementTimestamp: '2026-06-15T17:00:00Z',
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(morning.todayForecastLimited).toBe(false);
    expect(evening.todayForecastLimited).toBe(false);

    // Current state separated from today's remainder forecast
    expect(morning.currentState?.isCurrentState).toBe(true);
    expect(morning.currentState?.labelUk).toBe('Зараз');
    expect(morning.forecastDays[0].dayIndex).toBe(0);
    expect(morning.forecastDays[0].isTodayRemainder).toBe(true);
    expect(morning.forecastDays[0].labelUk).toBe('Сьогодні');
    expect(morning.forecastDays[1].dayIndex).toBe(1);
    expect(morning.forecastDays[1].labelUk).toBe('Завтра');
    expect(morning.forecastDays[2].dayIndex).toBe(2);
    expect(morning.forecastDays[2].labelUk).toBe('Післязавтра (17.06)');

    // Morning has full daytime ETc remaining; evening (20:00) has ~0 remaining ETc
    expect(morning.remainingEtcToday).not.toBeNull();
    expect(evening.remainingEtcToday).not.toBeNull();
    expect(morning.remainingEtcToday!).toBeGreaterThan(4.0);
    expect(evening.remainingEtcToday!).toBe(0);

    // Evening end-of-day reserve must NOT double-subtract daytime ETc that already happened
    expect(evening.forecastDays[0].waterRemainingMm).toBeCloseTo(evening.waterReserveMm!, 1);
    expect(evening.forecastDays[0].waterRemainingMm).toBeGreaterThan(
      morning.forecastDays[0].waterRemainingMm + 4.0
    );
  });

  it('applies Open-Meteo preceding-hour semantics and proportional proration for partial hours', () => {
    const hourly = buildHourlyDay('2026-06-15', '2026-06-16', {
      includeMidnightYesterdaySlot: { et0: 5.0, mm: 30.0, prob: 100 }, // yesterday 23:00-24:00 -> must be ignored!
      et0ByHourEnd: Object.fromEntries(
        Array.from({ length: 24 }, (_, idx) => {
          const h = idx + 1;
          if (h === 13) return [h, 1.0]; // 12:00-13:00
          if (h === 14) return [h, 0.8]; // 13:00-14:00
          return [h, 0];
        })
      ),
      precipByHourEnd: {
        13: { mm: 4.0, prob: 80 }, // 12:00-13:00
        14: { mm: 2.0, prob: 80 }, // 13:00-14:00
      },
    });

    // At 12:30 (750 min): half of 12:00-13:00 (T13:00) + full 13:00-14:00 (T14:00)
    const halfHour = computeTodayHourlyRemainder(hourly, '2026-06-15', 12 * 60 + 30);
    expect(halfHour.isComplete).toBe(true);
    expect(halfHour.remainingEt0).toBeCloseTo(0.5 * 1.0 + 0.8, 5);
    expect(halfHour.remainingPrecipRaw).toBeCloseTo(0.5 * 4.0 + 2.0, 5);

    // At 12:15 (735 min): 75% of T13:00 + full T14:00
    const quarterPast = computeTodayHourlyRemainder(hourly, '2026-06-15', 12 * 60 + 15);
    expect(quarterPast.remainingEt0).toBeCloseTo(0.75 * 1.0 + 0.8, 5);
    expect(quarterPast.remainingPrecipRaw).toBeCloseTo(0.75 * 4.0 + 2.0, 5);
  });

  it('returns "Потрібен полив" when threshold is already reached and "Підготуйтеся до поливу сьогодні" when crossed later today', () => {
    const calibration = makeCalibration();
    const agro = resolveStationAgronomics(calibration);
    const daily = buildDailyHorizon(['2026-06-15', '2026-06-16', '2026-06-17']);
    const hourly = buildHourlyDay('2026-06-15', '2026-06-16');

    // Case A: Threshold already reached (VWC below thresholdVwc)
    const evalReached = makeEvaluation(agro.thresholdVwc - 0.8, calibration);
    const alreadyReached = computeIrrigationForecast({
      evaluation: evalReached,
      calibration,
      dailyForecast: daily,
      hourlyForecast: hourly,
      measurementTimestamp: '2026-06-15T06:00:00Z', // 09:00 Kyiv
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(alreadyReached.status).toBe('irrigate_now');
    expect(alreadyReached.statusLabelUk).toBe('Потрібен полив');
    expect(alreadyReached.daysUntilIrrigation).toBe(0);
    expect(alreadyReached.nextIrrigationDate).toBe('2026-06-15');
    expect(alreadyReached.currentState?.needsIrrigation).toBe(true);

    const decisionReached = evaluateIrrigationDecision({
      evaluation: evalReached,
      forecast: alreadyReached,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });
    expect(decisionReached.code).toBe('irrigate_now');
    expect(decisionReached.title).toBe('Потрібен полив');

    // Case B: Above threshold at 09:00 (+0.5% VWC = +2.0 mm reserve), crosses threshold before end of today (~4.7 mm ETc left)
    const evalToday = makeEvaluation(agro.thresholdVwc + 0.5, calibration);
    const crossToday = computeIrrigationForecast({
      evaluation: evalToday,
      calibration,
      dailyForecast: daily,
      hourlyForecast: hourly,
      measurementTimestamp: '2026-06-15T06:00:00Z', // 09:00 Kyiv
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(crossToday.waterReserveMm!).toBeGreaterThan(0);
    expect(crossToday.currentState?.needsIrrigation).toBe(false);
    expect(crossToday.forecastDays[0].needsIrrigation).toBe(true);
    expect(crossToday.status).toBe('irrigate_soon');
    expect(crossToday.statusLabelUk).toBe('Підготуйтеся до поливу сьогодні');
    expect(crossToday.daysUntilIrrigation).toBe(0);
    expect(crossToday.nextIrrigationDate).toBe('2026-06-15');
    expect(crossToday.nextIrrigationLabelUk).toBe('Сьогодні');

    const decisionToday = evaluateIrrigationDecision({
      evaluation: evalToday,
      forecast: crossToday,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });
    expect(decisionToday.code).toBe('prepare');
    expect(decisionToday.title).toBe('Підготуйтеся до поливу сьогодні');
    expect(decisionToday.whenLabel).toBe('Сьогодні');
  });

  it('detects threshold crossing tomorrow (dayIndex = 1) consistently across forecast and decision', () => {
    const calibration = makeCalibration();
    const agro = resolveStationAgronomics(calibration);
    const daily = buildDailyHorizon(['2026-06-15', '2026-06-16', '2026-06-17']);
    const hourly = buildHourlyDay('2026-06-15', '2026-06-16');

    // At 18:00 Kyiv, ~0.2 mm ETc left today; +0.8% VWC (~3.2 mm reserve) survives today, crosses tomorrow (~5.2 mm ETc)
    const evalTomorrow = makeEvaluation(agro.thresholdVwc + 0.8, calibration);
    const forecast = computeIrrigationForecast({
      evaluation: evalTomorrow,
      calibration,
      dailyForecast: daily,
      hourlyForecast: hourly,
      measurementTimestamp: '2026-06-15T15:00:00Z', // 18:00 Kyiv
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(forecast.forecastDays[0].dayIndex).toBe(0);
    expect(forecast.forecastDays[0].needsIrrigation).toBe(false);
    expect(forecast.forecastDays[1].dayIndex).toBe(1);
    expect(forecast.forecastDays[1].needsIrrigation).toBe(true);
    expect(forecast.status).toBe('irrigate_soon');
    expect(forecast.daysUntilIrrigation).toBe(1);
    expect(forecast.nextIrrigationDate).toBe('2026-06-16');
    expect(forecast.nextIrrigationLabelUk).toBe('Завтра');

    const decision = evaluateIrrigationDecision({
      evaluation: evalTomorrow,
      forecast,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });
    expect(decision.code).toBe('prepare');
    expect(decision.title).toBe('Підготуйтеся до поливу');
    expect(decision.whenLabel).toBe('Завтра');
  });

  it('ignores past rain before measurement, counts future rain after measurement, and excludes rain in greenhouses', () => {
    const openFieldCal = makeCalibration({ cultivationType: 'open_field' });
    const greenhouseCal = makeCalibration({
      cultivationType: 'greenhouse',
      greenhouseFactor: 0.75,
    });
    const daily = buildDailyHorizon(['2026-06-15', '2026-06-16', '2026-06-17'], {
      '2026-06-15': { precipitationSum: 25, precipitationProbabilityMax: 95 },
    });

    // Rain occurred 05:00-07:00 (T06:00, T07:00); measurement at 10:00 Kyiv (07:00Z)
    const pastRainHourly = buildHourlyDay('2026-06-15', '2026-06-16', {
      precipByHourEnd: {
        6: { mm: 12, prob: 95 },
        7: { mm: 13, prob: 95 },
      },
    });

    // Rain will occur 16:00-18:00 (T17:00, T18:00); measurement at 10:00 Kyiv (07:00Z)
    const futureRainHourly = buildHourlyDay('2026-06-15', '2026-06-16', {
      precipByHourEnd: {
        17: { mm: 10, prob: 90 },
        18: { mm: 10, prob: 90 },
      },
    });

    const openAgro = resolveStationAgronomics(openFieldCal);
    const evaluation = makeEvaluation(openAgro.thresholdVwc + 1.8, openFieldCal);

    const pastRainResult = computeIrrigationForecast({
      evaluation,
      calibration: openFieldCal,
      dailyForecast: daily,
      hourlyForecast: pastRainHourly,
      measurementTimestamp: '2026-06-15T07:00:00Z', // 10:00 Kyiv
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    const futureRainResult = computeIrrigationForecast({
      evaluation,
      calibration: openFieldCal,
      dailyForecast: daily,
      hourlyForecast: futureRainHourly,
      measurementTimestamp: '2026-06-15T07:00:00Z', // 10:00 Kyiv
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    // Past rain is NOT counted again and does NOT raise a heavy rain alert
    expect(pastRainResult.forecastDays[0].precipitationRaw).toBe(0);
    expect(pastRainResult.forecastDays[0].effectiveRain).toBe(0);
    expect(pastRainResult.alerts.some((a) => a.includes('сильний дощ'))).toBe(false);

    // Future rain IS counted and increases end-of-day reserve
    expect(futureRainResult.forecastDays[0].precipitationRaw).toBe(20);
    expect(futureRainResult.forecastDays[0].effectiveRain!).toBeGreaterThan(10);
    expect(futureRainResult.forecastDays[0].waterRemainingMm).toBeGreaterThan(
      pastRainResult.forecastDays[0].waterRemainingMm
    );

    // Greenhouse ignores outdoor rain even in the future, and prorates daily greenhouse ETc by hourly ET0
    const ghAgro = resolveStationAgronomics(greenhouseCal);
    const greenhouseResult = computeIrrigationForecast({
      evaluation: makeEvaluation(ghAgro.thresholdVwc + 1.8, greenhouseCal),
      calibration: greenhouseCal,
      dailyForecast: daily,
      hourlyForecast: futureRainHourly,
      measurementTimestamp: '2026-06-15T07:00:00Z', // 10:00 Kyiv
      timeZone: FIELD_TZ,
      sensorTempC: 25,
      lang: 'ua',
    });
    expect(greenhouseResult.forecastDays[0].precipitationRaw).toBe(0);
    expect(greenhouseResult.forecastDays[0].effectiveRain).toBe(0);
    expect(greenhouseResult.forecastDays[0].etc).not.toBeNull();
    expect(greenhouseResult.forecastDays[0].etc!).toBeGreaterThan(0);
    expect(greenhouseResult.forecastDays[0].etc!).toBeLessThan(greenhouseResult.dailyEtcToday!);
  });

  it('marks today as limited without zero-substitution when hourly data is missing, and handles missing weather cleanly', () => {
    const calibration = makeCalibration();
    const agro = resolveStationAgronomics(calibration);
    const daily = buildDailyHorizon(['2026-06-15', '2026-06-16', '2026-06-17']);
    const evaluation = makeEvaluation(agro.thresholdVwc + 3.0, calibration);

    // Daily available, hourly missing
    const missingHourly = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: daily,
      hourlyForecast: [],
      measurementTimestamp: '2026-06-15T07:00:00Z',
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(missingHourly.todayForecastLimited).toBe(true);
    expect(missingHourly.forecastDays[0].isLimited).toBe(true);
    expect(missingHourly.forecastDays[0].et0).toBeNull();
    expect(missingHourly.forecastDays[0].etc).toBeNull();
    expect(missingHourly.forecastDays[0].effectiveRain).toBeNull();
    expect(missingHourly.forecastDays[1].isLimited).toBe(false);
    expect(missingHourly.forecastDays[1].etc).not.toBeNull();

    // No weather at all
    const noWeather = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: [],
      hourlyForecast: [],
      measurementTimestamp: '2026-06-15T07:00:00Z',
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(noWeather.status).toBe('forecast_unavailable');
    expect(noWeather.weatherState).toBe('unavailable');
    expect(noWeather.forecastAvailability).toBe('unavailable');
    expect(noWeather.weatherForecastAvailable).toBe(false);
    expect(noWeather.todayForecastLimited).toBe(true);
    expect(noWeather.forecastHorizonEndDate).toBeNull();
    expect(noWeather.forecastDays).toHaveLength(0);
    expect(noWeather.nextIrrigationLabelUk).toBe('Дата поливу невизначена');
    expect(noWeather.nextIrrigationLabelUk).not.toContain('7');
  });

  it('shows the actual forecast horizon end date instead of unconditionally claiming > 7 days', () => {
    const calibration = makeCalibration();
    const agro = resolveStationAgronomics(calibration);
    const fiveDayHorizon = buildDailyHorizon(
      ['2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18', '2026-06-19'],
      {
        '2026-06-15': { et0: 1.5 },
        '2026-06-16': { et0: 1.5 },
        '2026-06-17': { et0: 1.5 },
        '2026-06-18': { et0: 1.5 },
        '2026-06-19': { et0: 1.5 },
      }
    );
    const hourly = buildHourlyDay('2026-06-15', '2026-06-16', {
      et0ByHourEnd: Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i + 1, 0.05])),
    });
    const evaluation = makeEvaluation(agro.soilThresholds.fc - 0.5, calibration); // high moisture near FC

    const forecast = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: fiveDayHorizon,
      hourlyForecast: hourly,
      measurementTimestamp: '2026-06-15T07:00:00Z',
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(forecast.nextIrrigationDate).toBeNull();
    expect(forecast.daysUntilIrrigation).toBeNull();
    expect(forecast.forecastHorizonEndDate).toBe('2026-06-19');
    expect(forecast.nextIrrigationLabelUk).toBe('Після 19.06');
    expect(forecast.nextIrrigationLabelUk).not.toContain('7');

    const decision = evaluateIrrigationDecision({
      evaluation,
      forecast,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });
    expect(decision.code).toBe('no_irrigation');
    expect(decision.title).toBe('Полив не потрібен');
    expect(decision.whenLabel).toBe('Після 19.06');
  });

  it('handles midnight crossing in the field timezone and proration of the 23:00-24:00 (next-day T00:00) slot', () => {
    // 2026-06-15T22:30:00Z -> 2026-06-16 01:30 in Europe/Kyiv (UTC+3)
    const afterMidnightUtc = new Date('2026-06-15T22:30:00Z').getTime();
    const resolved = resolveFieldLocalDateTime(afterMidnightUtc, FIELD_TZ);
    expect(resolved.isoDate).toBe('2026-06-16');
    expect(resolved.minutesOfDay).toBeCloseTo(90, 2);

    const calibration = makeCalibration();
    const agro = resolveStationAgronomics(calibration);
    // Daily forecast still starts with yesterday (2026-06-15) from an earlier cache
    const daily = buildDailyHorizon(['2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18']);
    const hourly = [
      ...buildHourlyDay('2026-06-15', '2026-06-16'),
      ...buildHourlyDay('2026-06-16', '2026-06-17'),
    ];
    const evaluation = makeEvaluation(agro.thresholdVwc + 3.5, calibration);

    const forecast = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: daily,
      hourlyForecast: hourly,
      measurementTimestamp: afterMidnightUtc,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    // Yesterday (2026-06-15) must be skipped; today is 2026-06-16 = index 0
    expect(forecast.currentState?.date).toBe('2026-06-16');
    expect(forecast.forecastDays.map((d) => [d.dayIndex, d.date])).toEqual([
      [0, '2026-06-16'],
      [1, '2026-06-17'],
      [2, '2026-06-18'],
    ]);
    expect(forecast.forecastDays[0].labelUk).toBe('Сьогодні');
    expect(forecast.forecastDays[1].labelUk).toBe('Завтра');
    expect(forecast.forecastDays[2].labelUk).toBe('Післязавтра (18.06)');

    // Late evening 23:30 local time (2026-06-15T20:30:00Z in Kyiv) -> 50% of 2026-06-16T00:00 slot
    const lateHourly = buildHourlyDay('2026-06-15', '2026-06-16', {
      et0ByHourEnd: { 24: 0.4 }, // 23:00-24:00 of 2026-06-15 (timestamp 2026-06-16T00:00)
      precipByHourEnd: { 24: { mm: 6.0, prob: 90 } },
    });
    const lateRemainder = computeTodayHourlyRemainder(lateHourly, '2026-06-15', 23 * 60 + 30);
    expect(lateRemainder.isComplete).toBe(true);
    expect(lateRemainder.remainingEt0).toBeCloseTo(0.2, 5);
    expect(lateRemainder.remainingPrecipRaw).toBeCloseTo(3.0, 5);
  });
});

describe('weather freshness states, validation, 24h fallback dynamics & priority rules', () => {
  const buildSeries = (
    endMs: number,
    values: number[],
    stepMinutes = 60
  ): SparklinePoint[] =>
    values.map((value, idx) => ({
      timestamp: endMs - (values.length - 1 - idx) * stepMinutes * 60_000,
      value,
    }));

  it('classifies weather freshness states (fresh, cached, stale, unavailable) and strips past periods', () => {
    const nowMs = new Date('2026-06-16T09:00:00Z').getTime(); // 12:00 Kyiv

    expect(classifyWeatherAgeState(nowMs - 15 * 60_000, nowMs)).toBe('fresh');
    expect(classifyWeatherAgeState(nowMs - 30 * 60_000, nowMs)).toBe('fresh');
    expect(classifyWeatherAgeState(nowMs - 2 * 3600_000, nowMs)).toBe('cached');
    expect(classifyWeatherAgeState(nowMs - 6 * 3600_000, nowMs)).toBe('cached');
    expect(classifyWeatherAgeState(nowMs - 10 * 3600_000, nowMs)).toBe('stale');
    expect(classifyWeatherAgeState(nowMs - 24 * 3600_000, nowMs)).toBe('stale');
    expect(classifyWeatherAgeState(nowMs - 25 * 3600_000, nowMs)).toBe('unavailable');
    expect(classifyWeatherAgeState(null, nowMs)).toBe('unavailable');

    // Stale weather (10h old) fetched yesterday containing yesterday's date & hours
    const stalePayload: ETData = {
      current: 4.5,
      tomorrow: 4.5,
      weekly: [],
      dailyForecast: buildDailyHorizon(['2026-06-15', '2026-06-16', '2026-06-17']),
      hourlyForecast: [
        ...buildHourlyDay('2026-06-15', '2026-06-16'),
        ...buildHourlyDay('2026-06-16', '2026-06-17'),
      ],
      timezone: FIELD_TZ,
      utcOffsetSeconds: 10800,
      unit: 'мм',
      sunrise: [],
      sunset: [],
      fetchedAt: nowMs - 10 * 3600_000,
      weatherState: 'stale',
    };

    const validated = validateWeatherData(stalePayload, nowMs);
    expect(validated.weatherState).toBe('stale');
    expect(validated.isReliable).toBe(false);
    expect(validated.strippedPastDays).toBe(1);
    expect(validated.sanitizedData?.dailyForecast.map((d) => d.date)).toEqual([
      '2026-06-16',
      '2026-06-17',
    ]);
    // Yesterday hourly slots + 2026-06-16T00:00 (yesterday 23:00-24:00) must be excluded
    expect(
      validated.sanitizedData?.hourlyForecast.some((h) => h.time.startsWith('2026-06-15'))
    ).toBe(false);
    expect(
      validated.sanitizedData?.hourlyForecast.some((h) => h.time === '2026-06-16T00:00')
    ).toBe(false);
  });

  it('preserves true zero ET0 as valid while never replacing missing weather values with zero', () => {
    const nowMs = new Date('2026-06-15T06:00:00Z').getTime(); // 09:00 Kyiv
    const rawOpenMeteo = {
      timezone: FIELD_TZ,
      utc_offset_seconds: 10800,
      daily_units: { et0_fao_evapotranspiration: 'mm' },
      daily: {
        time: ['2026-06-15', '2026-06-16', '2026-06-17'],
        et0_fao_evapotranspiration: [0, null, 4.2], // Day 0 = true zero (valid!), Day 1 = missing (null!)
        precipitation_sum: [0, 0, 0],
        precipitation_probability_max: [0, 10, 10],
        temperature_2m_max: [8, 12, 22],
        temperature_2m_min: [3, 5, 11],
        shortwave_radiation_sum: [4, 10, 20],
        sunrise: [],
        sunset: [],
      },
      hourly: {
        time: Array.from({ length: 24 }, (_, idx) =>
          idx < 23
            ? `2026-06-15T${String(idx + 1).padStart(2, '0')}:00`
            : '2026-06-16T00:00'
        ),
        et0_fao_evapotranspiration: Array.from({ length: 24 }, () => 0), // true zero ET0 all day
        precipitation: Array.from({ length: 24 }, () => 0),
        precipitation_probability: Array.from({ length: 24 }, () => 0),
      },
    };

    const parsed = parseOpenMeteoResponse(rawOpenMeteo, nowMs);
    expect(parsed.weatherState).toBe('fresh');
    expect(parsed.dailyForecast[0].et0).toBe(0); // true zero preserved
    expect(parsed.dailyForecast[1].et0).toBeNull(); // missing NOT replaced with 0

    const calibration = makeCalibration();
    const agro = resolveStationAgronomics(calibration);
    const evaluation = makeEvaluation(agro.thresholdVwc + 3.0, calibration);

    const forecast = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: parsed.dailyForecast,
      hourlyForecast: parsed.hourlyForecast,
      weatherState: parsed.weatherState,
      weatherUpdatedAt: parsed.fetchedAt ?? nowMs,
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    // Today with true zero ET0 is valid (not limited), while missing tomorrow truncates horizon cleanly
    expect(forecast.weatherForecastAvailable).toBe(true);
    expect(forecast.todayForecastLimited).toBe(false);
    expect(forecast.forecastDays).toHaveLength(1);
    expect(forecast.forecastDays[0].et0).toBe(0);
    expect(forecast.forecastDays[0].etc).toBe(0);
    expect(forecast.forecastHorizonEndDate).toBe('2026-06-15');
    expect(forecast.forecastSource).toBe('open_meteo_hourly_daily');
    expect(forecast.forecastConfidence).toBe('medium'); // truncated due to missing tomorrow value

    // Also verify missing hourly value overlapping remainder of today marks today as limited (never 0)
    const hourlyWithNull = parsed.hourlyForecast.map((h) =>
      h.time === '2026-06-15T14:00' ? { ...h, et0: null } : h
    );
    const missingHourlySlot = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: buildDailyHorizon(['2026-06-15', '2026-06-16']),
      hourlyForecast: hourlyWithNull,
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs,
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });
    expect(missingHourlySlot.todayForecastLimited).toBe(true);
    expect(missingHourlySlot.forecastDays[0].isLimited).toBe(true);
    expect(missingHourlySlot.forecastDays[0].etc).toBeNull();
  });

  it('does not use stale weather as a reliable date and falls back to steady 24h VWC drying dynamics without claiming an exact date', () => {
    const nowMs = new Date('2026-06-15T12:00:00Z').getTime();
    const calibration = makeCalibration();
    const agro = resolveStationAgronomics(calibration);
    const currentVwc = parseFloat((agro.thresholdVwc + 1.2).toFixed(1));
    const evaluation = makeEvaluation(currentVwc, calibration);

    // Steady post-drainage VWC drop: -0.15% VWC/hour over 10 hours -> ~8 hours until threshold
    const steadyVwcPoints = buildSeries(
      nowMs,
      Array.from({ length: 10 }, (_, i) =>
        parseFloat((currentVwc + (9 - i) * 0.15).toFixed(2))
      )
    );

    const staleWithFallback = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: buildDailyHorizon(['2026-06-15', '2026-06-16', '2026-06-17']),
      hourlyForecast: buildHourlyDay('2026-06-15', '2026-06-16'),
      weatherState: 'stale',
      weatherUpdatedAt: nowMs - 10 * 3600_000,
      nowMs,
      recentVwcPoints: steadyVwcPoints,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(staleWithFallback.weatherState).toBe('stale');
    expect(staleWithFallback.weatherForecastAvailable).toBe(false);
    expect(staleWithFallback.forecastDays).toHaveLength(0);
    expect(staleWithFallback.forecastSource).toBe('sensor_dynamics');
    expect(staleWithFallback.forecastConfidence).toBe('low');
    expect(staleWithFallback.forecastAvailability).toBe('fallback');
    expect(staleWithFallback.nextIrrigationDate).toBeNull(); // NOT an exact calendar date
    expect(staleWithFallback.fallbackHoursToThreshold).toBeCloseTo(8, 0);
    expect(staleWithFallback.nextIrrigationLabelUk).toContain('Орієнт.');

    const decision = evaluateIrrigationDecision({
      evaluation,
      forecast: staleWithFallback,
      recentPoints: steadyVwcPoints,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });
    expect(decision.code).toBe('prepare');
    expect(decision.whenLabel).toContain('Орієнт.');
  });

  it('returns "Дата поливу невизначена" for insufficient sensor history, active drainage, and stable/noisy moisture', () => {
    const nowMs = new Date('2026-06-15T12:00:00Z').getTime();
    const calibration = makeCalibration();
    const agro = resolveStationAgronomics(calibration);
    const currentVwc = parseFloat((agro.thresholdVwc + 2.5).toFixed(1));
    const evaluation = makeEvaluation(currentVwc, calibration);

    // 1. Insufficient sensor history (only 3 points)
    const shortHistory = buildSeries(nowMs, [currentVwc + 0.4, currentVwc + 0.2, currentVwc]);
    const insufficientResult = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: [],
      hourlyForecast: [],
      weatherState: 'unavailable',
      nowMs,
      recentVwcPoints: shortHistory,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });
    expect(insufficientResult.status).toBe('forecast_unavailable');
    expect(insufficientResult.forecastSource).toBe('none');
    expect(insufficientResult.nextIrrigationLabelUk).toBe('Дата поливу невизначена');
    expect(insufficientResult.nextIrrigationLabelUk).not.toContain('7');

    // 2. Stable moisture over 12 hours (flat readings)
    const stableHistory = buildSeries(
      nowMs,
      Array.from({ length: 12 }, () => currentVwc)
    );
    const stableDynamics = estimateRelativeThresholdDynamics(
      stableHistory,
      currentVwc,
      agro.thresholdVwc,
      MIN_MEANINGFUL_VWC_DROP_PER_HOUR,
      { scale: 'vwc', fcVwc: agro.soilThresholds.fc }
    );
    expect(stableDynamics.isReliable).toBe(false);
    expect(stableDynamics.reason).toBe('stable_or_rising');

    const stableForecast = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: [],
      hourlyForecast: [],
      weatherState: 'unavailable',
      nowMs,
      recentVwcPoints: stableHistory,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });
    expect(stableForecast.status).toBe('forecast_unavailable');
    expect(stableForecast.nextIrrigationLabelUk).toBe('Дата поливу невизначена');

    const stableDecision = evaluateIrrigationDecision({
      evaluation,
      forecast: stableForecast,
      recentPoints: stableHistory,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });
    // Moisture is optimal right now, while irrigation date is undetermined
    expect(stableDecision.code).toBe('no_irrigation');
    expect(stableDecision.title).toBe('Полив не потрібен');
    expect(stableDecision.whenLabel).toBe('Дата поливу невизначена');

    // 3. Active gravitational drainage above FC must NOT extrapolate as crop ET drying
    const drainingVwc = agro.soilThresholds.fc + 2.0;
    const drainingHistory = buildSeries(
      nowMs,
      Array.from({ length: 8 }, (_, i) => parseFloat((drainingVwc + (7 - i) * 0.4).toFixed(2)))
    );
    const drainingDynamics = estimateRelativeThresholdDynamics(
      drainingHistory,
      drainingVwc,
      agro.thresholdVwc,
      MIN_MEANINGFUL_VWC_DROP_PER_HOUR,
      { scale: 'vwc', fcVwc: agro.soilThresholds.fc }
    );
    expect(drainingDynamics.isReliable).toBe(false);
    expect(drainingDynamics.reason).toBe('draining_above_fc');

    // 4. Relative mode uses relative index scale (0-100) cleanly without mixing with VWC
    const steadyRelPoints = buildSeries(
      nowMs,
      [82, 81, 80, 79, 78, 77, 76, 75] // -1 index/hour -> ~5h to threshold 70
    );
    const relDynamics = estimateRelativeThresholdDynamics(
      steadyRelPoints,
      75,
      70,
      MIN_MEANINGFUL_DROP_PER_HOUR,
      { scale: 'relative' }
    );
    expect(relDynamics.scale).toBe('relative');
    expect(relDynamics.isReliable).toBe(true);
    expect(relDynamics.hoursToThreshold).toBeCloseTo(5, 0);
  });

  it('always triggers "Потрібен полив" when threshold is reached even with unavailable weather, and gives offline/error highest priority', () => {
    const nowMs = new Date('2026-06-15T12:00:00Z').getTime();
    const calibration = makeCalibration();
    const agro = resolveStationAgronomics(calibration);
    const dryEvaluation = makeEvaluation(agro.thresholdVwc - 1.0, calibration);

    // Threshold reached + weather completely unavailable
    const dryNoWeather = computeIrrigationForecast({
      evaluation: dryEvaluation,
      calibration,
      dailyForecast: [],
      hourlyForecast: [],
      weatherState: 'unavailable',
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(dryNoWeather.status).toBe('irrigate_now');
    expect(dryNoWeather.statusLabelUk).toBe('Потрібен полив');
    expect(dryNoWeather.weatherState).toBe('unavailable');
    expect(dryNoWeather.forecastAvailability).toBe('unavailable');
    expect(dryNoWeather.forecastSource).toBe('sensor_only');

    const dryDecision = evaluateIrrigationDecision({
      evaluation: dryEvaluation,
      forecast: dryNoWeather,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });
    expect(dryDecision.code).toBe('irrigate_now');
    expect(dryDecision.title).toBe('Потрібен полив');

    // Station offline MUST override even fresh weather and dry reading
    const offlineForecast = computeIrrigationForecast({
      evaluation: dryEvaluation,
      calibration,
      dailyForecast: buildDailyHorizon(['2026-06-15', '2026-06-16']),
      hourlyForecast: buildHourlyDay('2026-06-15', '2026-06-16'),
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs - 5 * 60_000,
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      isOffline: true,
      lang: 'ua',
    });
    expect(offlineForecast.status).toBe('sensor_error');
    expect(offlineForecast.forecastSource).toBe('none');
    expect(offlineForecast.forecastConfidence).toBe('none');

    const offlineDecision = evaluateIrrigationDecision({
      evaluation: dryEvaluation,
      forecast: offlineForecast,
      isOffline: true,
      isError: false,
      lang: 'ua',
    });
    expect(offlineDecision.code).toBe('offline');
    expect(offlineDecision.title).toBe('Немає зв’язку');
  });
});

describe('FAO-56 dynamic pre-irrigation threshold', () => {
  it('applies exact FAO-56 formula pAdjusted = clamp(pBase + 0.04 * (5 - ETc), 0.1, 0.8) and AW/VWC thresholds', () => {
    // Loam soil: FC = 32, PWP = 14 -> TAW = 18% VWC, pBase = 0.40
    const soilThresholds = { fc: 32, pwp: 14 };
    const pBase = 0.4;

    // 1. Hot day (ETc = 8.0 mm/d): pAdj = 0.40 + 0.04*(5-8) = 0.28 -> AW = 72%, VWC = 32 - 0.28*18 = 26.96 -> 27.0%
    const hot = calculateDynamicFao56Threshold({
      thresholdMode: 'dynamic',
      pBase,
      soilThresholds,
      dailyEtcMm: 8.0,
      weatherValid: true,
      lang: 'ua',
    });
    expect(hot.isDynamicApplied).toBe(true);
    expect(hot.fallbackToStatic).toBe(false);
    expect(hot.baseP).toBeCloseTo(0.4, 4);
    expect(hot.adjustedP).toBeCloseTo(0.28, 4);
    expect(hot.baseThresholdAwPct).toBeCloseTo(60, 1);
    expect(hot.thresholdAwPct).toBeCloseTo(72, 1);
    expect(hot.thresholdVwc).toBeCloseTo(27.0, 1);

    // 2. Cool day (ETc = 2.0 mm/d): pAdj = 0.40 + 0.04*(5-2) = 0.52 -> AW = 48%, VWC = 32 - 0.52*18 = 22.64 -> 22.6%
    const cool = calculateDynamicFao56Threshold({
      thresholdMode: 'dynamic',
      pBase,
      soilThresholds,
      dailyEtcMm: 2.0,
      weatherValid: true,
      lang: 'ua',
    });
    expect(cool.isDynamicApplied).toBe(true);
    expect(cool.adjustedP).toBeCloseTo(0.52, 4);
    expect(cool.thresholdAwPct).toBeCloseTo(48, 1);
    expect(cool.thresholdVwc).toBeCloseTo(22.6, 1);

    // 3. Reference day (ETc = 5.0 mm/d): pAdj = pBase = 0.40 -> AW = 60%
    const ref = calculateDynamicFao56Threshold({
      thresholdMode: 'dynamic',
      pBase,
      soilThresholds,
      dailyEtcMm: 5.0,
      weatherValid: true,
      lang: 'ua',
    });
    expect(ref.isDynamicApplied).toBe(true);
    expect(ref.adjustedP).toBeCloseTo(0.4, 4);
    expect(ref.thresholdAwPct).toBeCloseTo(60, 1);

    // 4. Lower clamp at 0.10 (extreme heatwave: pBase = 0.25, ETc = 12 mm/d -> 0.25 - 0.28 = -0.03 -> clamped to 0.10)
    const lowerClamped = calculateDynamicFao56Threshold({
      thresholdMode: 'dynamic',
      pBase: 0.25,
      soilThresholds,
      dailyEtcMm: 12.0,
      weatherValid: true,
      lang: 'ua',
    });
    expect(lowerClamped.adjustedP).toBeCloseTo(0.1, 4);
    expect(lowerClamped.thresholdAwPct).toBeCloseTo(90, 1);
    expect(lowerClamped.thresholdVwc).toBeCloseTo(soilThresholds.fc - 0.1 * (soilThresholds.fc - soilThresholds.pwp), 1);

    // 5. Upper clamp at 0.80 (high pBase = 0.70, very low ETc = 0.5 mm/d -> 0.70 + 0.18 = 0.88 -> clamped to 0.80)
    const upperClamped = calculateDynamicFao56Threshold({
      thresholdMode: 'dynamic',
      pBase: 0.7,
      soilThresholds,
      dailyEtcMm: 0.5,
      weatherValid: true,
      lang: 'ua',
    });
    expect(upperClamped.adjustedP).toBeCloseTo(0.8, 4);
    expect(upperClamped.thresholdAwPct).toBeCloseTo(20, 1);
    expect(upperClamped.thresholdVwc).toBeCloseTo(soilThresholds.fc - 0.8 * (soilThresholds.fc - soilThresholds.pwp), 1);
  });

  it('does not apply soil type factor twice when computing dynamic pAdjusted', () => {
    // Sand has soilFactor = 1.1; tomato fruit_set has stage.p = 0.30 -> pBase = 0.30 * 1.1 = 0.33
    const sandCal: SensorCalibration = {
      mode: 'agronomic',
      soilTypeId: 'sand',
      agronomicSettings: {
        cropId: 'tomato',
        stageId: 'fruit_set',
        autoStage: false,
        cultivationType: 'open_field',
        thresholdMode: 'dynamic',
      },
    };
    const sandAgro = resolveStationAgronomics(sandCal, undefined, {
      dailyEtcMm: 7.5, // delta = 0.04 * (5 - 7.5) = -0.10 -> pAdj = 0.33 - 0.10 = 0.23 (NOT 0.23 * 1.1 = 0.253)
      weatherValid: true,
      lang: 'ua',
    });
    expect(sandAgro.soilFactor).toBeCloseTo(1.1, 3);
    expect(sandAgro.baseP).toBeCloseTo(0.33, 4);
    expect(sandAgro.adjustedP).toBeCloseTo(0.23, 4);
    expect(sandAgro.preIrrigationAwPct).toBeCloseTo(77, 1);

    // Clay has soilFactor = 0.9; tomato fruit_set stage.p = 0.30 -> pBase = 0.27
    const clayCal: SensorCalibration = {
      mode: 'agronomic',
      soilTypeId: 'clay',
      agronomicSettings: {
        cropId: 'tomato',
        stageId: 'fruit_set',
        autoStage: false,
        cultivationType: 'open_field',
        thresholdMode: 'dynamic',
      },
    };
    const clayAgro = resolveStationAgronomics(clayCal, undefined, {
      dailyEtcMm: 2.5, // delta = 0.04 * (5 - 2.5) = +0.10 -> pAdj = 0.27 + 0.10 = 0.37 (NOT 0.37 * 0.9)
      weatherValid: true,
      lang: 'ua',
    });
    expect(clayAgro.soilFactor).toBeCloseTo(0.9, 3);
    expect(clayAgro.baseP).toBeCloseTo(0.27, 4);
    expect(clayAgro.adjustedP).toBeCloseTo(0.37, 4);
    expect(clayAgro.preIrrigationAwPct).toBeCloseTo(63, 1);
  });

  it('computes independent per-day thresholds across the forecast and triggers earlier on a hot day', () => {
    const calibration = makeCalibration({ stageId: 'fruit_set', thresholdMode: 'dynamic' });
    // Tomato fruit_set: Kc = 1.15, pBase = 0.30, Loam FC=30, PWP=15 (TAW=15% VWC, 40cm -> 60 mm TAW)
    // Static threshold: 30 - 0.30*15 = 25.5% VWC
    // Day 0 (cool): ET0 = 2.0 -> ETc = 2.30 -> pAdj = 0.30 + 0.04*(5-2.3) = 0.408 -> thrAW = 59.2%, thrVWC = 23.9%
    // Day 1 (heatwave): ET0 = 7.5 -> ETc = 8.63 -> pAdj = 0.30 + 0.04*(5-8.63) = 0.155 -> thrAW = 84.5%, thrVWC = 27.7%
    const daily: DailyWeatherForecast[] = [
      {
        date: '2026-06-15',
        et0: 2.0,
        precipitationSum: 0,
        precipitationProbabilityMax: 0,
        tempMax: 20,
        tempMin: 11,
        shortwaveRadiationSum: 14,
      },
      {
        date: '2026-06-16',
        et0: 7.5,
        precipitationSum: 0,
        precipitationProbabilityMax: 0,
        tempMax: 35,
        tempMin: 21,
        shortwaveRadiationSum: 28,
      },
      {
        date: '2026-06-17',
        et0: 4.5,
        precipitationSum: 0,
        precipitationProbabilityMax: 0,
        tempMax: 27,
        tempMin: 16,
        shortwaveRadiationSum: 21,
      },
    ];
    const hourly = buildHourlyDay('2026-06-15', '2026-06-16').map((h) =>
      h.time.startsWith('2026-06-15')
        ? { ...h, et0: h.et0 !== null && h.et0 > 0 ? 2.0 / 12 : 0 }
        : h
    );

    const measurementMs = new Date('2026-06-15T18:00:00Z').getTime(); // 21:00 Kyiv (evening)
    // Start at VWC 28.0% -> above today's cool threshold (23.9%) and above static threshold (25.5%),
    // after tomorrow's 8.63 mm ETc (~2.16% VWC drop) VWC drops to ~25.8% which is BELOW Day 1's hot threshold (27.7%)
    // even though it is still ABOVE the static threshold (25.5%)!
    const evaluation = makeEvaluation(28.0, calibration);

    const dynamicForecast = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: daily,
      hourlyForecast: hourly,
      weatherState: 'fresh',
      weatherUpdatedAt: measurementMs - 5 * 60_000,
      nowMs: measurementMs,
      measurementTimestamp: measurementMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    const staticCalibration = makeCalibration({ stageId: 'fruit_set', thresholdMode: 'static' });
    const staticForecast = computeIrrigationForecast({
      evaluation: makeEvaluation(28.0, staticCalibration),
      calibration: staticCalibration,
      dailyForecast: daily,
      hourlyForecast: hourly,
      weatherState: 'fresh',
      weatherUpdatedAt: measurementMs - 5 * 60_000,
      nowMs: measurementMs,
      measurementTimestamp: measurementMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(dynamicForecast.thresholdMode).toBe('dynamic');
    expect(dynamicForecast.forecastDays[0].dayThresholdVwc).toBeCloseTo(23.9, 1);
    expect(dynamicForecast.forecastDays[1].dayThresholdVwc).toBeCloseTo(27.7, 1);
    expect(dynamicForecast.forecastDays[1].dayThresholdVwc!).toBeGreaterThan(
      dynamicForecast.forecastDays[0].dayThresholdVwc!
    );

    // Dynamic threshold triggers on Day 1 (tomorrow heatwave), whereas static threshold has not been crossed yet!
    expect(dynamicForecast.daysUntilIrrigation).toBe(1);
    expect(staticForecast.daysUntilIrrigation).not.toBe(1);
  });

  it('uses full daily ETc for today dynamic threshold while subtracting only remaining hourly ETc for water balance', () => {
    const calibration = makeCalibration({ stageId: 'fruit_set', thresholdMode: 'dynamic' });
    const daily: DailyWeatherForecast[] = [
      {
        date: '2026-06-15',
        et0: 6.0, // full daily ETc = 6.0 * 1.15 = 6.90 mm -> pAdj = 0.30 + 0.04*(5 - 6.9) = 0.224
        precipitationSum: 0,
        precipitationProbabilityMax: 0,
        tempMax: 32,
        tempMin: 18,
        shortwaveRadiationSum: 25,
      },
      {
        date: '2026-06-16',
        et0: 5.0,
        precipitationSum: 0,
        precipitationProbabilityMax: 0,
        tempMax: 29,
        tempMin: 17,
        shortwaveRadiationSum: 22,
      },
    ];
    const hourly = buildHourlyDay('2026-06-15', '2026-06-16'); // 12 daytime hours * 0.4 = 4.8 mm

    const morningMs = new Date('2026-06-15T05:00:00Z').getTime(); // 08:00 Kyiv
    const eveningMs = new Date('2026-06-15T18:00:00Z').getTime(); // 21:00 Kyiv
    const evaluation = makeEvaluation(30.0, calibration);

    const morningForecast = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: daily,
      hourlyForecast: hourly,
      weatherState: 'fresh',
      weatherUpdatedAt: morningMs - 5 * 60_000,
      nowMs: morningMs,
      measurementTimestamp: morningMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    const eveningForecast = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: daily,
      hourlyForecast: hourly,
      weatherState: 'fresh',
      weatherUpdatedAt: eveningMs - 5 * 60_000,
      nowMs: eveningMs,
      measurementTimestamp: eveningMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    // Both morning and evening use the SAME full daily ETc (6.90 mm) to compute today's dynamic threshold
    expect(morningForecast.dailyEtcToday).toBeCloseTo(6.9, 1);
    expect(eveningForecast.dailyEtcToday).toBeCloseTo(6.9, 1);
    expect(morningForecast.adjustedP).toBeCloseTo(eveningForecast.adjustedP, 3);
    expect(morningForecast.thresholdVwc).toBeCloseTo(eveningForecast.thresholdVwc, 1);

    // Yet water balance subtracts full remaining hourly ETc in the morning vs ~0 in the evening
    expect(morningForecast.remainingEtcToday!).toBeGreaterThan(3.0);
    expect(eveningForecast.remainingEtcToday!).toBeCloseTo(0, 2);
    expect(morningForecast.forecastDays[0].projectedVwc).toBeLessThan(
      eveningForecast.forecastDays[0].projectedVwc
    );
  });

  it('falls back to static threshold with limitation alert when reliable weather data is unavailable or stale', () => {
    const calibration = makeCalibration({ stageId: 'fruit_set', thresholdMode: 'dynamic' });
    const nowMs = new Date('2026-06-15T12:00:00Z').getTime();
    const evaluation = makeEvaluation(28.0, calibration);

    const noWeatherForecast = computeIrrigationForecast({
      evaluation,
      calibration,
      dailyForecast: [],
      hourlyForecast: [],
      weatherState: 'unavailable',
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(noWeatherForecast.thresholdMode).toBe('dynamic');
    expect(noWeatherForecast.thresholdDynamicApplied).toBe(false);
    expect(noWeatherForecast.thresholdFallbackToStatic).toBe(true);
    expect(noWeatherForecast.adjustedP).toBeCloseTo(noWeatherForecast.baseP!, 4);
    expect(noWeatherForecast.thresholdAwPct).toBeCloseTo(noWeatherForecast.baseThresholdAwPct!, 1);
    expect(
      noWeatherForecast.alerts.some((a) => a.toLowerCase().includes('статичний'))
    ).toBe(true);
    expect(noWeatherForecast.thresholdAdjustmentReasonUk).toContain('статичний');
  });

  it('never auto-adjusts manual threshold and defaults greenhouse stations to static mode', () => {
    // 1. Manual threshold (75% AW) stays exactly 75% AW even under extreme ETc = 9.0 mm/d
    const manualCal = makeCalibration({ thresholdMode: 'manual', autoThreshold: false });
    const manualAgro = resolveStationAgronomics(manualCal, 75, {
      dailyEtcMm: 9.0,
      weatherValid: true,
      lang: 'ua',
    });
    expect(manualAgro.thresholdMode).toBe('manual');
    expect(manualAgro.preIrrigationAwPct).toBe(75);
    expect(manualAgro.adjustedP).toBeCloseTo(0.25, 4);
    expect(manualAgro.thresholdDynamicApplied).toBe(false);

    // 2. Greenhouse defaults to static when thresholdMode is not explicitly set
    const greenhouseCal = makeCalibration({ cultivationType: 'greenhouse' });
    expect(resolveThresholdMode(greenhouseCal)).toBe('static');
    const ghAgro = resolveStationAgronomics(greenhouseCal, undefined, {
      dailyEtcMm: 8.5,
      weatherValid: true,
      lang: 'ua',
    });
    expect(ghAgro.thresholdMode).toBe('static');
    expect(ghAgro.thresholdDynamicApplied).toBe(false);
    expect(ghAgro.adjustedP).toBeCloseTo(ghAgro.baseP, 4);
  });

  it('never applies physical AW/VWC or FAO-56 dynamic threshold formulas to uncalibrated relative mode', () => {
    const relativeCal: SensorCalibration = {
      mode: 'relative',
      model: 'SEN0308',
      soilTypeId: 'loam',
    };
    const relEval = evaluateMoisture(2100, relativeCal, 70, {
      dailyEtcMm: 9.5,
      weatherValid: true,
      lang: 'ua',
    });

    expect(relEval.mode).toBe('relative');
    expect(relEval.vwc).toBeNull();
    expect(relEval.awPercent).toBeNull();
    expect(relEval.thresholdVwc).toBeUndefined();
    expect(relEval.thresholdMode).toBeUndefined();
    expect(relEval.baseThresholdAwPct).toBeUndefined();
    expect(relEval.thresholdDynamicApplied).toBeUndefined();

    const nowMs = new Date('2026-06-15T12:00:00Z').getTime();
    const relForecast = computeIrrigationForecast({
      evaluation: relEval,
      calibration: relativeCal,
      dailyForecast: buildDailyHorizon(['2026-06-15', '2026-06-16']),
      hourlyForecast: buildHourlyDay('2026-06-15', '2026-06-16'),
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs - 5 * 60_000,
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });
    expect(relForecast.status).toBe('not_calibrated');
    expect(relForecast.thresholdDynamicApplied).toBe(false);
  });
});

describe('Stage 2: Spatial Water Balance Model, Drip Adaptation, Ks Stress & Confidence', () => {
  // Control Test 1: field_average
  // VWC = 26%, FC = 30%, PWP = 15%, Zr = 40 cm, ETc = 5 mm, P_eff = 2 mm, Ks = 1, I = 0
  // Delta = (2 - 5) / 400 * 100 = -0.75% -> VWC_next = 25.25%
  it('Control Test 1 (field_average): computes exact VWC_next = 25.25% with zero wetted-fraction distortion', () => {
    const step = computeWaterBalanceStep({
      currentVwc: 26,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
      etcMm: 5,
      effectiveRainMm: 2,
      netFieldIrrigationMm: 0,
      vwcCoverageBasis: 'field_average',
      fw: 0.5, // must be ignored in field_average
      alpha: 0.8, // must be ignored in field_average
    });

    expect(step.vwcCoverageBasis).toBe('field_average');
    expect(step.fw).toBe(1);
    expect(step.alpha).toBe(1);
    expect(step.ks).toBe(1);
    expect(step.etActualMm).toBe(5);
    expect(step.etAppliedMm).toBe(5);
    expect(step.rainAppliedMm).toBe(2);
    expect(step.drainageMm).toBe(0);
    expect(step.nextVwc).toBe(25.25);

    // Also verify end-to-end through computeIrrigationForecast
    const cal: SensorCalibration = {
      mode: 'agronomic',
      soilTypeId: 'loam',
      customSoilThresholds: { pwp: 15, fc: 30, sat: 46 },
      agronomicPoints: { rawPwp: 1500, rawFc: 2500, verified: true },
      agronomicSettings: {
        cropId: 'tomato',
        stageId: 'mid',
        autoStage: false,
        cultivationType: 'open_field',
        rootDepthCm: 40,
        customP: 0.4,
        customKc: 1.0,
        customSoilFactor: 1.0,
        thresholdMode: 'static',
      },
      irrigationSystem: {
        method: 'sprinkler',
        vwcCoverageBasis: 'field_average',
        wettedFraction: 0.5, // stale leftover must be ignored in field_average
      },
    };
    const nowMs = new Date('2026-06-15T23:59:00+03:00').getTime();
    const forecast = computeIrrigationForecast({
      evaluation: { ...makeEvaluation(26, cal), calibrationVerified: true },
      calibration: cal,
      dailyForecast: [
        { date: '2026-06-15', et0: 5, precipitationSum: 0, precipitationProbabilityMax: 0, tempMax: 27, tempMin: 15, shortwaveRadiationSum: null },
        // precip = 2.5 mm at 80% prob -> calculateEffectiveRainMm = 2.5 * 0.8 * 1.0 = 2.0 mm
        { date: '2026-06-16', et0: 5, precipitationSum: 2.5, precipitationProbabilityMax: 80, tempMax: 27, tempMin: 15, shortwaveRadiationSum: null },
      ],
      hourlyForecast: buildHourlyDay('2026-06-15', '2026-06-16', {
        et0ByHourEnd: { 24: 0 },
        precipByHourEnd: { 24: { mm: 0, prob: 0 } },
      }),
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs - 5 * 60_000,
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(forecast.spatialModel).toBe('field_average');
    expect(forecast.wettedFraction).toBe(1);
    expect(forecast.localEtShareAlpha).toBe(1);
    expect(forecast.forecastDays[1].etc).toBe(5);
    expect(forecast.forecastDays[1].effectiveRain).toBe(2);
    expect(forecast.forecastDays[1].ks).toBe(1);
    expect(forecast.forecastDays[1].projectedVwc).toBe(25.25);
  });

  // Control Test 2: local_wetted_zone with fw = 0.5, alpha = 0.8
  // ET_local = 5 * 0.8 / 0.5 = 8 mm; P_local_eff = 2 mm (rain NOT divided by fw)
  // Delta = (2 - 8) / 400 * 100 = -1.5% -> VWC_next = 24.5%
  it('Control Test 2 (local_wetted_zone, fw=0.5, alpha=0.8): computes ET_local=8 mm and exact VWC_next=24.5%', () => {
    const step = computeWaterBalanceStep({
      currentVwc: 26,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
      etcMm: 5,
      effectiveRainMm: 2,
      netFieldIrrigationMm: 0,
      vwcCoverageBasis: 'local_wetted_zone',
      fw: 0.5,
      alpha: 0.8,
    });

    expect(step.vwcCoverageBasis).toBe('local_wetted_zone');
    expect(step.fw).toBe(0.5);
    expect(step.alpha).toBe(0.8);
    expect(step.ks).toBe(1);
    expect(step.etActualMm).toBe(5);
    expect(step.etAppliedMm).toBe(8);
    expect(step.rainAppliedMm).toBe(2);
    expect(step.drainageMm).toBe(0);
    expect(step.nextVwc).toBe(24.5);

    // End-to-end through computeIrrigationForecast
    const cal: SensorCalibration = {
      mode: 'agronomic',
      soilTypeId: 'loam',
      customSoilThresholds: { pwp: 15, fc: 30, sat: 46 },
      agronomicPoints: { rawPwp: 1500, rawFc: 2500, verified: true },
      agronomicSettings: {
        cropId: 'tomato',
        stageId: 'mid',
        autoStage: false,
        cultivationType: 'open_field',
        rootDepthCm: 40,
        customP: 0.4,
        customKc: 1.0,
        customSoilFactor: 1.0,
        thresholdMode: 'static',
      },
      irrigationSystem: {
        method: 'drip',
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFractionMode: 'manual',
        wettedFraction: 0.5,
        localEtShareAlpha: 0.8,
        localEtShareCalibrated: true,
      },
    };
    const nowMs = new Date('2026-06-15T23:59:00+03:00').getTime();
    const forecast = computeIrrigationForecast({
      evaluation: { ...makeEvaluation(26, cal), calibrationVerified: true },
      calibration: cal,
      dailyForecast: [
        { date: '2026-06-15', et0: 5, precipitationSum: 0, precipitationProbabilityMax: 0, tempMax: 27, tempMin: 15, shortwaveRadiationSum: null },
        { date: '2026-06-16', et0: 5, precipitationSum: 2.5, precipitationProbabilityMax: 80, tempMax: 27, tempMin: 15, shortwaveRadiationSum: null },
      ],
      hourlyForecast: buildHourlyDay('2026-06-15', '2026-06-16', {
        et0ByHourEnd: { 24: 0 },
        precipByHourEnd: { 24: { mm: 0, prob: 0 } },
      }),
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs - 5 * 60_000,
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(forecast.spatialModel).toBe('local_wetted_zone');
    expect(forecast.wettedFraction).toBe(0.5);
    expect(forecast.localEtShareAlpha).toBe(0.8);
    expect(forecast.localEtMultiplier).toBe(1.6);
    expect(forecast.forecastDays[1].etLocal).toBe(8);
    expect(forecast.forecastDays[1].projectedVwc).toBe(24.5);
  });

  // Control Test 3: Neutral drip scenario (fw = 0.5, alpha = 0.5 and omitted alpha)
  // ET_local = 5 * 0.5 / 0.5 = 5 mm -> VWC_next = 25.25% (matches field_average; NEVER defaults alpha = 1)
  it('Control Test 3 (neutral drip scenario fw=0.5, alpha=0.5 or omitted): matches field_average 25.25% and never defaults alpha=1', () => {
    const explicitNeutral = computeWaterBalanceStep({
      currentVwc: 26,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
      etcMm: 5,
      effectiveRainMm: 2,
      vwcCoverageBasis: 'local_wetted_zone',
      fw: 0.5,
      alpha: 0.5,
    });
    expect(explicitNeutral.etAppliedMm).toBe(5);
    expect(explicitNeutral.nextVwc).toBe(25.25);

    const omittedAlpha = computeWaterBalanceStep({
      currentVwc: 26,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
      etcMm: 5,
      effectiveRainMm: 2,
      vwcCoverageBasis: 'local_wetted_zone',
      fw: 0.5,
    });
    expect(omittedAlpha.alpha).toBe(0.5); // NEVER 1.0!
    expect(omittedAlpha.etAppliedMm).toBe(5);
    expect(omittedAlpha.nextVwc).toBe(25.25);

    const resolvedDefault = resolveSpatialWaterBalanceParams({
      mode: 'agronomic',
      irrigationSystem: {
        method: 'drip',
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFraction: 0.35,
      },
    });
    expect(resolvedDefault.fw).toBe(0.35);
    expect(resolvedDefault.alpha).toBe(0.35);
    expect(resolvedDefault.alphaSource).toBe('neutral_fw');
    expect(resolvedDefault.localEtMultiplier).toBe(1);
    expect(resolvedDefault.alphaCalibrated).toBe(false);
  });

  it('matches field_average identically when local_wetted_zone has fw=1 and alpha=1', () => {
    const fieldStep = computeWaterBalanceStep({
      currentVwc: 25,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 50,
      p: 0.4,
      etcMm: 6,
      effectiveRainMm: 0,
      vwcCoverageBasis: 'field_average',
    });
    const localFullStep = computeWaterBalanceStep({
      currentVwc: 25,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 50,
      p: 0.4,
      etcMm: 6,
      effectiveRainMm: 0,
      vwcCoverageBasis: 'local_wetted_zone',
      fw: 1.0,
      alpha: 1.0,
    });
    expect(localFullStep.nextVwc).toBe(fieldStep.nextVwc);
    expect(localFullStep.etAppliedMm).toBe(fieldStep.etAppliedMm);
    expect(localFullStep.drainageMm).toBe(fieldStep.drainageMm);
    expect(localFullStep.waterRemainingToThresholdMm).toBe(fieldStep.waterRemainingToThresholdMm);
  });

  it('handles zero rain, heavy rain with deep percolation drainage DP above FC, and never divides rain by fw', () => {
    // Zero rain
    const dryStep = computeWaterBalanceStep({
      currentVwc: 26,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
      etcMm: 4,
      effectiveRainMm: 0,
      vwcCoverageBasis: 'field_average',
    });
    expect(dryStep.nextVwc).toBe(25);
    expect(dryStep.drainageMm).toBe(0);

    // Heavy rain (25 mm) in drip mode (fw = 0.5, alpha = 0.5):
    // Start 28% VWC, FC 30% -> 8 mm room to FC. ET_local = 3 mm, Rain = 25 mm (NOT 25/0.5 = 50 mm!).
    // Net = +22 mm -> 8 mm fills to FC (30%), DP = 14 mm.
    const heavyRainDrip = computeWaterBalanceStep({
      currentVwc: 28,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
      etcMm: 3,
      effectiveRainMm: 25,
      vwcCoverageBasis: 'local_wetted_zone',
      fw: 0.5,
      alpha: 0.5,
    });
    expect(heavyRainDrip.rainAppliedMm).toBe(25);
    expect(heavyRainDrip.nextVwc).toBe(30);
    expect(heavyRainDrip.drainageMm).toBe(14);

    // Overwet above FC at start (currentVwc = 34%, FC = 30%, Zr = 40cm -> 16 mm initial gravitational drainage)
    const overwetStep = computeWaterBalanceStep({
      currentVwc: 34,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
      etcMm: 4,
      effectiveRainMm: 0,
      vwcCoverageBasis: 'field_average',
    });
    expect(overwetStep.drainageMm).toBe(16);
    expect(overwetStep.nextVwc).toBe(29); // starts from FC=30%, loses 4 mm = -1% VWC
  });

  it('computes FAO-56 water stress Ks accurately across non-stressed, linear stress, and below-PWP regimes', () => {
    // FC = 30, PWP = 15, Zr = 40 cm -> TAW = 60 mm; p = 0.4 -> RAW = 24 mm (threshold VWC = 24%)
    const noStress = calculateWaterStressKs({
      currentVwc: 26, // Dr = 16 mm <= 24 mm
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
    });
    expect(noStress.tawMm).toBe(60);
    expect(noStress.rawMm).toBe(24);
    expect(noStress.depletionMm).toBe(16);
    expect(noStress.ks).toBe(1);
    expect(noStress.isStressed).toBe(false);

    // At threshold (Dr = RAW = 24 mm): Ks = 1
    const atThreshold = calculateWaterStressKs({
      currentVwc: 24,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
    });
    expect(atThreshold.ks).toBe(1);
    expect(atThreshold.isStressed).toBe(false);

    // Halfway between threshold (24%) and PWP (15%): VWC = 19.5% -> Dr = 42 mm
    // Ks = (60 - 42) / (60 - 24) = 18 / 36 = 0.5
    const midStress = calculateWaterStressKs({
      currentVwc: 19.5,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
    });
    expect(midStress.ks).toBe(0.5);
    expect(midStress.isStressed).toBe(true);

    // Verify ET_actual slows down by Ks = 0.5 in balance step
    const stressedStep = computeWaterBalanceStep({
      currentVwc: 19.5,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
      etcMm: 6,
      effectiveRainMm: 0,
      vwcCoverageBasis: 'field_average',
    });
    expect(stressedStep.ks).toBe(0.5);
    expect(stressedStep.etActualMm).toBe(3); // 6 * 0.5
    expect(stressedStep.nextVwc).toBe(18.75); // 19.5 - (3/400)*100

    // At or below PWP (13% < 15%): Ks = 0, ET_actual = 0, measured VWC not overwritten
    const belowPwp = computeWaterBalanceStep({
      currentVwc: 13,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
      etcMm: 6,
      effectiveRainMm: 0,
      vwcCoverageBasis: 'field_average',
    });
    expect(belowPwp.ks).toBe(0);
    expect(belowPwp.etActualMm).toBe(0);
    expect(belowPwp.nextVwc).toBe(13);

    // Plant-available water reserve floored at PWP (never unbounded negative below PWP)
    const reserveAtPwp = calculateWaterReserveMm(15, 24, 40, 30, 15);
    const reserveBelowPwp = calculateWaterReserveMm(10, 24, 40, 30, 15);
    expect(reserveBelowPwp).toBe(reserveAtPwp);
  });

  it('prevents double-counting of wetted fraction across irrigation vs forecast and round-trips drip irrigation cleanly', () => {
    // Drip: local deficit = 20 mm (25% -> 30% over 40 cm), fw = 0.5 -> field net irrigation = 10 mm.
    // Applying field net I = 10 mm with local_drip distribution concentrates 10 / 0.5 = 20 mm locally -> back to 30% FC!
    const dripRefill = computeWaterBalanceStep({
      currentVwc: 25,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
      etcMm: 0,
      effectiveRainMm: 0,
      netFieldIrrigationMm: 10,
      irrigationDistribution: 'local_drip',
      vwcCoverageBasis: 'local_wetted_zone',
      fw: 0.5,
      alpha: 0.5,
    });
    expect(dripRefill.irrigationAppliedMm).toBe(20);
    expect(dripRefill.nextVwc).toBe(30);

    // Full-area irrigation applied to a local sensor does NOT divide by fw
    const fullAreaRefill = computeWaterBalanceStep({
      currentVwc: 25,
      fcVwc: 30,
      pwpVwc: 15,
      rootDepthCm: 40,
      p: 0.4,
      etcMm: 0,
      effectiveRainMm: 0,
      netFieldIrrigationMm: 10,
      irrigationDistribution: 'full_area',
      vwcCoverageBasis: 'local_wetted_zone',
      fw: 0.5,
      alpha: 0.5,
    });
    expect(fullAreaRefill.irrigationAppliedMm).toBe(10);
    expect(fullAreaRefill.nextVwc).toBe(27.5);
  });

  it('handles invalid fw and alpha safely without NaN/Infinity and lowers forecast confidence to low', () => {
    for (const badVal of [0, -0.5, 1.5, Number.NaN]) {
      const resolved = resolveSpatialWaterBalanceParams({
        mode: 'agronomic',
        irrigationSystem: {
          method: 'drip',
          vwcCoverageBasis: 'local_wetted_zone',
          wettedFraction: badVal,
          localEtShareAlpha: badVal,
        },
      });
      expect(Number.isFinite(resolved.fw)).toBe(true);
      expect(resolved.fw).toBeGreaterThanOrEqual(0.05);
      expect(resolved.fw).toBeLessThanOrEqual(1);
      expect(Number.isFinite(resolved.alpha)).toBe(true);
      expect(resolved.fwWasInvalid).toBe(true);
      expect(resolved.alphaWasInvalid).toBe(true);
      expect(Number.isFinite(resolved.localEtMultiplier)).toBe(true);
    }

    const badCal: SensorCalibration = {
      mode: 'agronomic',
      soilTypeId: 'loam',
      agronomicPoints: { rawPwp: 1500, rawFc: 2500, verified: true },
      agronomicSettings: {
        cropId: 'tomato',
        stageId: 'mid',
        autoStage: false,
        cultivationType: 'open_field',
        rootDepthCm: 40,
      },
      irrigationSystem: {
        method: 'drip',
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFraction: 0,
        localEtShareAlpha: 1.8,
      },
    };
    const nowMs = new Date('2026-06-15T12:00:00+03:00').getTime();
    const res = computeIrrigationForecast({
      evaluation: { ...makeEvaluation(27, badCal), calibrationVerified: true },
      calibration: badCal,
      dailyForecast: buildDailyHorizon(['2026-06-15', '2026-06-16', '2026-06-17']),
      hourlyForecast: buildHourlyDay('2026-06-15', '2026-06-16'),
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs - 5 * 60_000,
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
      lang: 'ua',
    });

    expect(res.forecastConfidence).toBe('low');
    expect(res.isIndicativeForecast).toBe(true);
    expect(res.forecastDays.every((d) => Number.isFinite(d.projectedVwc))).toBe(true);
    expect(res.alerts.some((a) => a.includes('fw'))).toBe(true);
  });

  it('enforces 6-factor confidence: fresh weather alone never grants high confidence without verified calibration and calibrated local alpha', () => {
    const nowMs = new Date('2026-06-15T12:00:00+03:00').getTime();
    const daily = buildDailyHorizon(['2026-06-15', '2026-06-16', '2026-06-17']);
    const hourly = buildHourlyDay('2026-06-15', '2026-06-16');

    // 1. Fresh weather + unverified calibration -> medium (indicative), NEVER high
    const unverifiedFieldCal: SensorCalibration = {
      mode: 'agronomic',
      soilTypeId: 'loam',
      agronomicPoints: { rawPwp: 1500, rawFc: 2500, verified: false },
      agronomicSettings: { cropId: 'tomato', stageId: 'mid', cultivationType: 'open_field', rootDepthCm: 40 },
      irrigationSystem: { method: 'sprinkler', vwcCoverageBasis: 'field_average' },
    };
    const unverifiedRes = computeIrrigationForecast({
      evaluation: { ...makeEvaluation(27, unverifiedFieldCal), calibrationVerified: false },
      calibration: unverifiedFieldCal,
      dailyForecast: daily,
      hourlyForecast: hourly,
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs - 5 * 60_000,
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
    });
    expect(unverifiedRes.forecastConfidence).toBe('medium');
    expect(unverifiedRes.isIndicativeForecast).toBe(true);

    // 2. Fresh weather + verified calibration + field_average + defined Zr -> high
    const verifiedFieldCal: SensorCalibration = {
      ...unverifiedFieldCal,
      agronomicPoints: { rawPwp: 1500, rawFc: 2500, verified: true },
    };
    const verifiedFieldRes = computeIrrigationForecast({
      evaluation: { ...makeEvaluation(27, verifiedFieldCal), calibrationVerified: true },
      calibration: verifiedFieldCal,
      dailyForecast: daily,
      hourlyForecast: hourly,
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs - 5 * 60_000,
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
    });
    expect(verifiedFieldRes.forecastConfidence).toBe('high');
    expect(verifiedFieldRes.isIndicativeForecast).toBe(false);

    // 3. Fresh weather + verified calibration + drip local_wetted_zone + uncalibrated alpha -> medium (indicative)
    const uncalDripCal: SensorCalibration = {
      ...verifiedFieldCal,
      irrigationSystem: {
        method: 'drip',
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFraction: 0.5,
      },
    };
    const uncalDripRes = computeIrrigationForecast({
      evaluation: { ...makeEvaluation(27, uncalDripCal), calibrationVerified: true },
      calibration: uncalDripCal,
      dailyForecast: daily,
      hourlyForecast: hourly,
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs - 5 * 60_000,
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
    });
    expect(uncalDripRes.forecastConfidence).toBe('medium');
    expect(uncalDripRes.isIndicativeForecast).toBe(true);

    // 4. Fresh weather + verified calibration + drip local_wetted_zone + explicit fw + calibrated alpha -> high
    const calDripCal: SensorCalibration = {
      ...verifiedFieldCal,
      irrigationSystem: {
        method: 'drip',
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFraction: 0.5,
        localEtShareAlpha: 0.75,
        localEtShareCalibrated: true,
      },
    };
    const calDripRes = computeIrrigationForecast({
      evaluation: { ...makeEvaluation(27, calDripCal), calibrationVerified: true },
      calibration: calDripCal,
      dailyForecast: daily,
      hourlyForecast: hourly,
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs - 5 * 60_000,
      nowMs,
      measurementTimestamp: nowMs,
      timeZone: FIELD_TZ,
    });
    expect(calDripRes.forecastConfidence).toBe('high');
    expect(calDripRes.isIndicativeForecast).toBe(false);
  });

  it('estimates local ET share alpha prospectively from rain-free drying history', () => {
    // 2.0% VWC drop over 40 cm = 8.0 mm local loss; field ET_actual = 5.0 mm; fw = 0.5 -> alpha = (8 / 5) * 0.5 = 0.8
    const estimated = estimateAlphaFromDryingHistory({
      observedVwcDropPct: 2.0,
      rootDepthCm: 40,
      etActualMm: 5.0,
      fw: 0.5,
    });
    expect(estimated).toBe(0.8);

    // Invalid inputs return null safely
    expect(
      estimateAlphaFromDryingHistory({
        observedVwcDropPct: 0,
        rootDepthCm: 40,
        etActualMm: 5.0,
        fw: 0.5,
      })
    ).toBeNull();
  });
});



