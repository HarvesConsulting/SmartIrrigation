import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applySimulatedIrrigationToDemoRows,
  createInitialDemoFarmBundle,
  DEMO_FARM_ENTERPRISE,
  DEMO_REFERENCE_ISO_DATE,
  DEMO_REFERENCE_NOW_MS,
  DEMO_SENSOR_COLUMNS,
} from './demoFarmService';
import { prepareMultiSensorChartData } from './googleSheetsService';
import { validateWeatherData } from './weatherService';
import { evaluateMoisture } from '../utils/moistureModel';
import {
  calculateDailyEtc,
  computeIrrigationForecast,
  resolveFieldLocalDateTime,
  resolveStationAgronomics,
  type DynamicThresholdContext,
} from '../utils/waterBalance';
import { computeIrrigationRecommendation } from '../utils/irrigationCalculator';
import { evaluateIrrigationDecision } from '../utils/irrigationDecision';
import { evaluateStationBattery } from '../utils/batteryUtils';
import { isAdminEmail } from './loginStatsService';
import type { SheetRow, SparklinePoint } from '../types';

/**
 * Evaluates a single demo field through the EXACT production mathematical pipeline
 * (identical to App.tsx — zero hardcoded demo shortcuts).
 */
function runProductionPipelineForSensor(
  rows: SheetRow[],
  sensorKey: string,
  bundle: ReturnType<typeof createInitialDemoFarmBundle>,
  nowMs: number = DEMO_REFERENCE_NOW_MS
) {
  const chartData = prepareMultiSensorChartData(rows, bundle.dateCol, bundle.sensorColumns);
  const latestPoint = chartData[chartData.length - 1];
  const calibration = bundle.sensorCalibrations[sensorKey];
  const threshold = bundle.preIrrigationThresholds[sensorKey];
  const referenceDate = new Date(nowMs);

  const validated = validateWeatherData(bundle.weather, nowMs);
  const sanitized = validated.sanitizedData!;

  const fieldNow = resolveFieldLocalDateTime(
    latestPoint.timestamp,
    sanitized.timezone,
    sanitized.utcOffsetSeconds
  );
  const agroBase = resolveStationAgronomics(calibration, threshold, {
    dailyEtcMm: null,
    weatherValid: false,
    lang: 'ua',
    referenceDate,
  });
  const todayDaily = sanitized.dailyForecast.find((d) => d.date === fieldNow.isoDate);
  const dailyEtcMm = todayDaily
    ? calculateDailyEtc(
        todayDaily,
        agroBase.kc,
        agroBase.cultivationType,
        agroBase.greenhouseFactor,
        Number(latestPoint[`temp_${sensorKey}`]),
        {
          kcIncludesGreenhouseAdjustment: agroBase.kcIncludesGreenhouseAdjustment,
          manualDailyEtcMm: agroBase.manualDailyEtcMm,
        }
      )
    : null;

  const dynCtx: DynamicThresholdContext = {
    dailyEtcMm,
    weatherValid: dailyEtcMm !== null,
    lang: 'ua',
    referenceDate,
  };

  const rawAdc = Number(latestPoint[sensorKey]);
  const evaluation = evaluateMoisture(rawAdc, calibration, threshold, dynCtx);

  const cutoff24h = latestPoint.timestamp - 24 * 3_600_000;
  const recentVwcPoints: SparklinePoint[] = chartData
    .filter((pt) => pt.timestamp >= cutoff24h)
    .map((pt) => {
      const ev = evaluateMoisture(Number(pt[sensorKey]), calibration, threshold, dynCtx);
      return { timestamp: pt.timestamp, value: ev.vwc ?? 0 };
    });

  const forecast = computeIrrigationForecast({
    evaluation,
    calibration,
    dailyForecast: sanitized.dailyForecast,
    hourlyForecast: sanitized.hourlyForecast,
    weatherState: validated.weatherState,
    weatherUpdatedAt: bundle.weather.fetchedAt,
    nowMs,
    recentVwcPoints,
    measurementTimestamp: latestPoint.timestamp,
    timeZone: sanitized.timezone,
    utcOffsetSeconds: sanitized.utcOffsetSeconds,
    manualThresholdAwPct: threshold,
    sensorTempC: Number(latestPoint[`temp_${sensorKey}`]),
    isOffline: false,
    isError: false,
    lang: 'ua',
  });

  const recommendation = computeIrrigationRecommendation({
    evaluation,
    calibration,
    forecast,
    manualThresholdAwPct: threshold,
    isOffline: false,
    isError: false,
    lang: 'ua',
  });

  const decision = evaluateIrrigationDecision({
    evaluation,
    forecast,
    irrigationRecommendation: recommendation,
    threshold,
    recentPoints: recentVwcPoints,
    isOffline: false,
    isError: false,
    lang: 'ua',
  });

  return { evaluation, forecast, recommendation, decision, latestPoint, chartData };
}

describe('Harvest Demo Farm (Stage 6)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('builds an isolated 4-field demo farm with 14+ days of coherent telemetry and unverified demo calibrations', () => {
    const bundle = createInitialDemoFarmBundle();

    expect(bundle.enterprise.id).toBe(DEMO_FARM_ENTERPRISE.id);
    expect(bundle.enterprise.name).toBe('Harvest Demo Farm');
    expect(bundle.sensorColumns).toEqual([...DEMO_SENSOR_COLUMNS]);
    expect(bundle.rows.length).toBeGreaterThanOrEqual(14 * 96);

    const spanDays = (bundle.dateBounds.maxTs - bundle.dateBounds.minTs) / 86_400_000;
    expect(spanDays).toBeGreaterThanOrEqual(14);

    // Demo calibrations must NEVER be marked as field-verified
    for (const sensorKey of bundle.sensorColumns) {
      const cal = bundle.sensorCalibrations[sensorKey];
      expect(cal.mode).toBe('agronomic');
      expect(cal.agronomicPoints?.verified).toBe(false);
    }

    // Verify telemetry integrity: no NaN, realistic voltages, and smooth step-to-step VWC transitions
    const chartData = prepareMultiSensorChartData(bundle.rows, bundle.dateCol, bundle.sensorColumns);
    expect(chartData.length).toBe(bundle.rows.length);

    for (const sensorKey of bundle.sensorColumns) {
      const cal = bundle.sensorCalibrations[sensorKey];
      let prevVwc: number | null = null;
      for (const pt of chartData) {
        const rawAdc = Number(pt[sensorKey]);
        const tempC = Number(pt[`temp_${sensorKey}`]);
        const voltage = Number(pt[`voltage_${sensorKey}`]);
        expect(Number.isFinite(rawAdc)).toBe(true);
        expect(Number.isFinite(tempC)).toBe(true);
        expect(tempC).toBeGreaterThan(12);
        expect(tempC).toBeLessThan(32);
        expect(Number.isFinite(voltage)).toBe(true);
        const battEval = evaluateStationBattery({
          voltage,
          correction: cal.batteryCorrection,
          isDisconnected: false,
        });
        expect(battEval.correctedVoltage).not.toBeNull();
        expect(battEval.correctedVoltage!).toBeGreaterThan(3.6);
        expect(battEval.correctedVoltage!).toBeLessThan(4.25);
        expect(battEval.percent).not.toBeNull();
        expect(battEval.percent!).toBeGreaterThan(60);

        const ev = evaluateMoisture(rawAdc, cal);
        expect(ev.vwc).not.toBeNull();
        if (prevVwc !== null && ev.vwc !== null) {
          // Even during rapid rain/irrigation ramp, 15-min change stays physically bounded (< 2.5% VWC)
          expect(Math.abs(ev.vwc - prevVwc)).toBeLessThan(2.5);
        }
        prevVwc = ev.vwc;
      }
    }
  });

  it('produces all 4 required agronomic scenarios via the real production math pipeline', () => {
    const bundle = createInitialDemoFarmBundle();

    // Поле №1 — Перець: досягнуто передполивний поріг -> irrigate_now with real norm, volume, duration
    const pepper = runProductionPipelineForSensor(bundle.rows, 'Датчик вологості №1', bundle);
    expect(pepper.decision.code).toBe('irrigate_now');
    expect(pepper.forecast.status).toBe('irrigate_now');
    expect(pepper.recommendation.irrigationM3Ha).toBeGreaterThan(0);
    expect(pepper.recommendation.totalVolumeM3).toBeGreaterThan(0);
    expect(pepper.recommendation.durationHours).toBeGreaterThan(0);
    expect(pepper.recommendation.durationFormattedUk).toBeTruthy();

    // Поле №2 — Томати: оптимальна вологість -> no_irrigation with forecast date >= 2 days away
    const tomato = runProductionPipelineForSensor(bundle.rows, 'Датчик вологості №2', bundle);
    expect(tomato.decision.code).toBe('no_irrigation');
    expect(tomato.forecast.status).toBe('ok');
    expect(tomato.forecast.daysUntilIrrigation).not.toBeNull();
    expect(tomato.forecast.daysUntilIrrigation!).toBeGreaterThanOrEqual(2);
    expect(tomato.forecast.nextIrrigationDate).toBeTruthy();

    // Поле №3 — Капуста: надлишок вологи після опадів -> overwet, VWC between FC (35%) and SAT (49%)
    const cabbage = runProductionPipelineForSensor(bundle.rows, 'Датчик вологості №3', bundle);
    expect(cabbage.decision.code).toBe('overwet');
    expect(cabbage.evaluation.state).toBe('SATURATED');
    expect(cabbage.evaluation.vwc!).toBeGreaterThan(35);
    expect(cabbage.evaluation.vwc!).toBeLessThanOrEqual(49);
    expect(cabbage.recommendation.irrigationM3Ha).toBe(0);

    // Поле №4 — Кавун: наближення до порогу -> prepare, next irrigation tomorrow (2027-07-16)
    const watermelon = runProductionPipelineForSensor(bundle.rows, 'Датчик вологості №4', bundle);
    expect(watermelon.decision.code).toBe('prepare');
    expect(watermelon.forecast.daysUntilIrrigation).toBe(1);
    expect(watermelon.forecast.nextIrrigationDate).toBe('2027-07-16');
  });

  it('works identically during winter system dates using the fixed July 2027 modeled period', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T09:30:00Z'));

    const bundle = createInitialDemoFarmBundle();
    expect(bundle.weather.dailyForecast[0].date).toBe(DEMO_REFERENCE_ISO_DATE);
    expect(bundle.weather.current).toBeGreaterThan(4.5);

    const pepper = runProductionPipelineForSensor(bundle.rows, 'Датчик вологості №1', bundle);
    const watermelon = runProductionPipelineForSensor(bundle.rows, 'Датчик вологості №4', bundle);
    expect(pepper.decision.code).toBe('irrigate_now');
    expect(watermelon.decision.code).toBe('prepare');
    expect(watermelon.forecast.nextIrrigationDate).toBe('2027-07-16');
  });

  it('recalculates moisture, status, and next irrigation date after interactive irrigation simulation without affecting other fields', () => {
    const bundle = createInitialDemoFarmBundle();
    const pepperBefore = runProductionPipelineForSensor(bundle.rows, 'Датчик вологості №1', bundle);
    const tomatoBefore = runProductionPipelineForSensor(bundle.rows, 'Датчик вологості №2', bundle);

    const recommendedM3Ha = pepperBefore.recommendation.irrigationM3Ha!;
    expect(recommendedM3Ha).toBeGreaterThan(0);

    const sim = applySimulatedIrrigationToDemoRows({
      rows: bundle.rows,
      sensorKey: 'Датчик вологості №1',
      calibration: bundle.sensorCalibrations['Датчик вологості №1'],
      appliedM3Ha: recommendedM3Ha,
    });

    expect(sim.event.resultingVwc).toBeGreaterThan(sim.event.previousVwc);
    expect(sim.event.resultingVwc).toBeCloseTo(30, 0);

    const pepperAfter = runProductionPipelineForSensor(sim.updatedRows, 'Датчик вологості №1', bundle);
    const tomatoAfter = runProductionPipelineForSensor(sim.updatedRows, 'Датчик вологості №2', bundle);

    expect(pepperAfter.decision.code).toBe('no_irrigation');
    expect(pepperAfter.forecast.status).toBe('ok');
    expect(pepperAfter.forecast.daysUntilIrrigation).toBeGreaterThanOrEqual(2);
    expect(pepperAfter.recommendation.irrigationM3Ha).toBe(0);

    // Other fields remain completely untouched
    expect(tomatoAfter.evaluation.vwc).toBe(tomatoBefore.evaluation.vwc);
    expect(tomatoAfter.forecast.nextIrrigationDate).toBe(tomatoBefore.forecast.nextIrrigationDate);
  });

  it('recognizes the administrator email for exclusion from visitor statistics', () => {
    expect(isAdminEmail('lashyn.aleksandr@gmail.com')).toBe(true);
    expect(isAdminEmail('  LASHYN.ALEKSANDR@GMAIL.COM ')).toBe(true);
    expect(isAdminEmail('farmer@example.com')).toBe(false);
    expect(isAdminEmail(null)).toBe(false);
  });
});
