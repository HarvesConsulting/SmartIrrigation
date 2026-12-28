import { describe, expect, it } from 'vitest';
import { classifyMoistureChangeRate } from './moistureTrend';
import type { IrrigationForecastResult, SparklinePoint } from '../types';

const makeSeries = (values: number[], stepMinutes = 60, endTs = Date.now()): SparklinePoint[] => {
  const total = values.length;
  return values.map((value, idx) => ({
    timestamp: endTs - (total - 1 - idx) * stepMinutes * 60 * 1000,
    value,
  }));
};

type ForecastInput = Pick<
  IrrigationForecastResult,
  'status' | 'daysUntilIrrigation' | 'fallbackHoursToThreshold'
>;

const makeForecast = (
  overrides: Partial<ForecastInput> = {}
): ForecastInput => ({
  status: 'ok',
  daysUntilIrrigation: 3,
  fallbackHoursToThreshold: null,
  ...overrides,
});

describe('classifyMoistureChangeRate', () => {
  it('returns rising_fast when moisture increases sharply within the last 6 hours (irrigation/rain)', () => {
    const points = makeSeries([18.0, 17.9, 17.8, 19.5, 22.8, 25.1], 30);
    const result = classifyMoistureChangeRate({
      decisionCode: 'no_irrigation',
      forecast: makeForecast({ daysUntilIrrigation: 4 }),
      recentPoints: points,
      isAgronomic: true,
      isUnavailable: false,
      lang: 'ua',
    });

    expect(result.kind).toBe('rising_fast');
    expect(result.deltaDisplay).toContain('+');
  });

  it('returns rising_fast even if decisionCode is irrigate_now when active irrigation jump just happened', () => {
    const points = makeSeries([15.0, 14.9, 16.0, 17.4], 30);
    const result = classifyMoistureChangeRate({
      decisionCode: 'irrigate_now',
      forecast: makeForecast({ status: 'irrigate_now', daysUntilIrrigation: 0 }),
      recentPoints: points,
      isAgronomic: true,
      isUnavailable: false,
      lang: 'ua',
    });

    expect(result.kind).toBe('rising_fast');
  });

  it('returns falling_fast when less than 24h remain until forecasted irrigation (prepare / daysUntilIrrigation <= 1)', () => {
    const points = makeSeries([25.4, 25.2, 24.9, 24.6, 24.3, 24.1], 60);
    const result = classifyMoistureChangeRate({
      decisionCode: 'prepare',
      forecast: makeForecast({ status: 'irrigate_soon', daysUntilIrrigation: 1 }),
      recentPoints: points,
      isAgronomic: true,
      isUnavailable: false,
      lang: 'ua',
    });

    expect(result.kind).toBe('falling_fast');
    expect(result.title).toContain('< 24 год');
    expect(result.deltaDisplay).toContain('−');
  });

  it('returns falling_fast when irrigation is needed now (irrigate_now)', () => {
    const points = makeSeries([21.2, 21.0, 20.8, 20.6, 20.4], 60);
    const result = classifyMoistureChangeRate({
      decisionCode: 'irrigate_now',
      forecast: makeForecast({ status: 'irrigate_now', daysUntilIrrigation: 0 }),
      recentPoints: points,
      isAgronomic: true,
      isUnavailable: false,
      lang: 'en',
    });

    expect(result.kind).toBe('falling_fast');
  });

  it('returns slow when moisture changes gradually and > 1 day remains to irrigation', () => {
    const points = makeSeries([27.5, 27.4, 27.3, 27.2, 27.1, 27.0], 60);
    const result = classifyMoistureChangeRate({
      decisionCode: 'no_irrigation',
      forecast: makeForecast({ daysUntilIrrigation: 3 }),
      recentPoints: points,
      isAgronomic: true,
      isUnavailable: false,
      lang: 'ua',
    });

    expect(result.kind).toBe('slow');
  });

  it('returns slow after an older rain event (> 6h ago) when soil is now draining slowly', () => {
    const now = Date.now();
    const oldRainPoints: SparklinePoint[] = [
      { timestamp: now - 18 * 3600000, value: 24.0 },
      { timestamp: now - 16 * 3600000, value: 34.0 },
      { timestamp: now - 12 * 3600000, value: 33.4 },
      { timestamp: now - 6 * 3600000, value: 32.8 },
      { timestamp: now - 3 * 3600000, value: 32.5 },
      { timestamp: now, value: 32.3 },
    ];
    const result = classifyMoistureChangeRate({
      decisionCode: 'overwet',
      forecast: makeForecast({ daysUntilIrrigation: null }),
      recentPoints: oldRainPoints,
      isAgronomic: true,
      isUnavailable: false,
      lang: 'ua',
    });

    expect(result.kind).toBe('slow');
  });

  it('returns unavailable when station is offline or readings are unavailable', () => {
    const result = classifyMoistureChangeRate({
      decisionCode: 'offline',
      recentPoints: [],
      isAgronomic: true,
      isUnavailable: true,
      lang: 'ua',
    });

    expect(result.kind).toBe('unavailable');
  });
});
