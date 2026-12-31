import { describe, expect, it } from 'vitest';
import type {
  IrrigationForecastResult,
  IrrigationRecommendationResult,
  MoistureEvaluation,
  MultiSensorChartDataPoint,
  SensorCalibration,
} from '../types';
import {
  buildVoiceStationSnapshots,
  generateFarmReport,
  generateSensorReport,
  getVoiceReportPriority,
} from './voiceAgronomistReport';
import {
  MISSING_UKRAINIAN_VOICE_MESSAGE,
  SpeechController,
  VOICE_TEST_PHRASE_UA,
  detectSpeechSupport,
  formatTextForSpeech,
  getVoicesForLanguage,
  isVoiceValidForLanguage,
  selectBestVoice,
  type SpeechErrorCode,
} from './speechController';
import { createInitialDemoFarmBundle } from '../services/demoFarmService';
import { computeIrrigationForecast } from './waterBalance';
import { computeIrrigationRecommendation } from './irrigationCalculator';
import { evaluateMoisture } from './moistureModel';

function makeEval(overrides: Partial<MoistureEvaluation> = {}): MoistureEvaluation {
  return {
    mode: 'agronomic',
    state: 'OPTIMAL',
    index: 82,
    vwc: 29.5,
    awPercent: 82,
    preIrrigationAwPct: 70,
    allowableDepletionPct: 30,
    thresholdVwc: 27.1,
    satAwPercent: 145,
    soilId: 'loam',
    soilName: 'Суглинковий',
    soilThresholds: { pwp: 13, fc: 33, sat: 46 },
    cropId: 'tomato',
    cropName: 'Томати',
    stageId: 'flowering',
    stageName: 'Цвітіння',
    cultivationType: 'open_field',
    isNurseryMode: false,
    daysSincePlanting: 38,
    vegetationDays: 110,
    calibrationVerified: true,
    rawAdc: 740,
    model: 'SEN0308',
    modelName: 'DFRobot SEN0308',
    labelUk: 'У НОРМІ',
    colorClass: 'text-emerald-600',
    badgeBgClass: 'bg-emerald-50',
    descriptionUk: 'Вологість у нормі',
    needsWatering: false,
    ...overrides,
  };
}

function makeForecast(overrides: Partial<IrrigationForecastResult> = {}): IrrigationForecastResult {
  return {
    status: 'ok',
    statusLabelUk: 'Полив не потрібен',
    nextIrrigationLabelUk: 'Через 3 дні',
    nextIrrigationDate: '2027-07-18',
    forecastHorizonEndDate: '2027-07-22',
    daysUntilIrrigation: 3,
    weatherState: 'fresh',
    weatherUpdatedAt: Date.now(),
    forecastSource: 'open_meteo_hourly_daily',
    forecastConfidence: 'high',
    forecastAvailability: 'available',
    currentVwc: 29.5,
    thresholdVwc: 27.1,
    fcVwc: 33,
    pwpVwc: 13,
    waterReserveMm: 12,
    waterReserveM3Ha: 120,
    dailyEtcToday: 4.5,
    dailyEtcM3HaToday: 45,
    remainingEtcToday: 2.1,
    todayForecastLimited: false,
    weatherForecastAvailable: true,
    thresholdMode: 'dynamic',
    baseP: 0.3,
    adjustedP: 0.3,
    baseThresholdAwPct: 70,
    baseThresholdVwc: 27.1,
    thresholdAwPct: 70,
    thresholdDynamicApplied: true,
    thresholdFallbackToStatic: false,
    thresholdAdjustmentReasonUk: 'Динамічний поріг FAO-56',
    kc: 1.05,
    greenhouseFactor: 1.0,
    effectiveGreenhouseFactor: 1.0,
    greenhouseFactorCalibrated: true,
    kcIncludesGreenhouseAdjustment: false,
    manualDailyEtcMm: null,
    usingManualEtc: false,
    outdoorEt0Today: 4.3,
    greenhouseCalibrationStatus: 'open_field',
    rootDepthCm: 40,
    cultivationType: 'open_field',
    cropName: 'Томати',
    stageName: 'Цвітіння',
    soilName: 'Суглинковий',
    waterBalanceBasis: 'field_average',
    effectiveWettedFactor: 1.0,
    soilExtractionFractionAlpha: 1.0,
    sensorDepthCm: 20,
    effectiveRootDepthCm: 40,
    sensorDepthCoversRootZone: true,
    forecastDays: [
      {
        dayIndex: 0,
        date: '2027-07-15',
        labelUk: 'Сьогодні',
        et0: 4.3,
        etc: 4.5,
        precipitationRaw: 0,
        precipitationProb: 5,
        effectiveRain: 0,
        waterRemainingMm: 12,
        projectedVwc: 29.5,
        projectedAwPct: 82,
        needsIrrigation: false,
        tempMax: 28,
        tempMin: 16,
      },
    ],
    ...overrides,
  } as IrrigationForecastResult;
}

function makeIrrRec(overrides: Partial<IrrigationRecommendationResult> = {}): IrrigationRecommendationResult {
  return {
    status: 'ready',
    confidence: 'verified',
    confidenceLabelUk: 'Точний розрахунок',
    isIndicative: false,
    isExactBlocked: false,
    reasonUk: 'Розраховано за моделлю',
    method: 'drip',
    sectorId: null,
    vwcCoverageBasis: 'field_average',
    currentVwc: 24.5,
    fcVwc: 33,
    targetVwc: 31,
    targetWasClampedToFc: false,
    thresholdVwc: 27.1,
    rootDepthCm: 40,
    efficiency: 0.9,
    wettedFraction: 0.5,
    effectiveWettedFactor: 0.5,
    wettedStripOverlap: false,
    areaHa: 5,
    flowM3H: 25,
    flowSource: 'measured',
    calculatedFlowM3HaH: 5,
    calculatedFlowM3H: 25,
    localDeficitMm: 18,
    netMm: 18,
    fieldNetMm: 9,
    grossMm: 10,
    irrigationM3Ha: 100,
    totalVolumeM3: 500,
    durationHours: 2.5,
    durationFormattedUk: '2 год 30 хв',
    maxSingleDoseMm: 25,
    splitApplications: 1,
    perApplicationGrossMm: 10,
    perApplicationM3Ha: 100,
    perApplicationVolumeM3: 500,
    perApplicationDurationHours: 2.5,
    perApplicationDurationFormattedUk: '2 год 30 хв',
    forecastRainNoteUk: null,
    warnings: [],
    ...overrides,
  };
}

describe('Voice Agronomist report generator', () => {
  it('generates clean farm summary when all stations are optimal', () => {
    const s1 = 'Датчик вологості №1';
    const s2 = 'Датчик вологості №2';
    const latest: MultiSensorChartDataPoint = {
      timestamp: Date.now(),
      date: '15.07 12:00',
      [s1]: 740,
      [`raw_${s1}`]: 740,
      [`eval_${s1}`]: makeEval({ awPercent: 84, preIrrigationAwPct: 70 }),
      [`temp_${s1}`]: 21.4,
      [`voltage_${s1}`]: 4.35,
      [s2]: 730,
      [`raw_${s2}`]: 730,
      [`eval_${s2}`]: makeEval({ cropId: 'cucumber', cropName: 'Огірок', stageId: 'fruiting', stageName: 'Плодоношення', awPercent: 88, preIrrigationAwPct: 75 }),
      [`temp_${s2}`]: 22.1,
      [`voltage_${s2}`]: 4.3,
    };

    const snapshots = buildVoiceStationSnapshots({
      sensorColumns: [s1, s2],
      latestDataPoint: latest,
      sensorLabels: { [s1]: 'Поле №1', [s2]: 'Теплиця №2' },
      sensorCalibrations: {
        [s1]: { mode: 'agronomic', model: 'SEN0308', soilTypeId: 'loam', agronomicSettings: { cropId: 'tomato', stageId: 'flowering' } },
        [s2]: { mode: 'agronomic', model: 'SEN0308', soilTypeId: 'loam', agronomicSettings: { cropId: 'cucumber', stageId: 'fruiting' } },
      },
      forecastsBySensor: { [s1]: makeForecast(), [s2]: makeForecast() },
      lang: 'ua',
    });

    const report = generateFarmReport({
      enterpriseName: 'АгроСвіт',
      snapshots,
      mode: 'short',
      lang: 'ua',
    });

    expect(report.stats.totalStations).toBe(2);
    expect(report.stats.optimalCount).toBe(2);
    expect(report.stats.urgentCount).toBe(0);
    expect(report.summaryDisplayText).toContain('АгроСвіт');
    expect(report.summaryDisplayText).toContain('Усі ділянки в оптимальному стані');
    expect(report.fullDisplayText).not.toMatch(/[—–]/);
    expect(report.fullSpeechText).not.toMatch(/[—–]/);
    expect(report.speechSegments).toHaveLength(3); // summary + 2 stations
  });

  it('orders stations strictly by priority: urgent -> overwet -> prepare -> optimal -> offline/issue', () => {
    const sOptimal = 'Датчик №1';
    const sOffline = 'Датчик №2';
    const sPrepare = 'Датчик №3';
    const sOverwet = 'Датчик №4';
    const sUrgent = 'Датчик №5';

    const latest: MultiSensorChartDataPoint = {
      timestamp: Date.now(),
      date: '15.07 12:00',
      [sOptimal]: 740,
      [`raw_${sOptimal}`]: 740,
      [`eval_${sOptimal}`]: makeEval({ state: 'OPTIMAL', awPercent: 85, preIrrigationAwPct: 70 }),
      [sOffline]: Number.NaN,
      [`raw_${sOffline}`]: Number.NaN,
      [sPrepare]: 820,
      [`raw_${sPrepare}`]: 820,
      [`eval_${sPrepare}`]: makeEval({ state: 'OPTIMAL', awPercent: 72, preIrrigationAwPct: 70 }),
      [sOverwet]: 520,
      [`raw_${sOverwet}`]: 520,
      [`eval_${sOverwet}`]: makeEval({ state: 'SATURATED', awPercent: 118, vwc: 37.5, preIrrigationAwPct: 70 }),
      [sUrgent]: 940,
      [`raw_${sUrgent}`]: 940,
      [`eval_${sUrgent}`]: makeEval({ state: 'WILTING', awPercent: 58, preIrrigationAwPct: 70, needsWatering: true }),
    };

    const snapshots = buildVoiceStationSnapshots({
      sensorColumns: [sOptimal, sOffline, sPrepare, sOverwet, sUrgent],
      latestDataPoint: latest,
      sensorLabels: {
        [sOptimal]: 'Оптимальне поле',
        [sOffline]: 'Офлайн поле',
        [sPrepare]: 'Підготовка поле',
        [sOverwet]: 'Перезволожене поле',
        [sUrgent]: 'Термінове поле',
      },
      forecastsBySensor: {
        [sOptimal]: makeForecast({ status: 'ok', daysUntilIrrigation: 4, nextIrrigationLabelUk: 'Через 4 дні' }),
        [sPrepare]: makeForecast({ status: 'irrigate_soon', daysUntilIrrigation: 1, nextIrrigationLabelUk: 'Завтра' }),
        [sOverwet]: makeForecast({ status: 'ok', daysUntilIrrigation: 5, nextIrrigationLabelUk: 'Через 5 днів' }),
        [sUrgent]: makeForecast({ status: 'irrigate_now', daysUntilIrrigation: 0, nextIrrigationLabelUk: 'Сьогодні' }),
      },
      irrigationRecommendationsBySensor: {
        [sUrgent]: makeIrrRec({ irrigationM3Ha: 120, totalVolumeM3: 600, durationFormattedUk: '2 год 15 хв' }),
      },
      offlineSensors: new Set([sOffline]),
      lang: 'ua',
    });

    const report = generateFarmReport({
      enterpriseName: 'Тест Господарство',
      snapshots,
      mode: 'detailed',
      lang: 'ua',
    });

    expect(report.stationReports.map((r) => r.decisionCode)).toEqual([
      'irrigate_now',
      'overwet',
      'prepare',
      'no_irrigation',
      'offline',
    ]);
    expect(getVoiceReportPriority('irrigate_now')).toBeLessThan(getVoiceReportPriority('overwet'));
    expect(getVoiceReportPriority('overwet')).toBeLessThan(getVoiceReportPriority('prepare'));
    expect(getVoiceReportPriority('prepare')).toBeLessThan(getVoiceReportPriority('no_irrigation'));
    expect(getVoiceReportPriority('no_irrigation')).toBeLessThan(getVoiceReportPriority('offline'));

    // Urgent detailed report includes recommended norm & duration
    expect(report.stationReports[0].displayText).toContain('120 м³/га');
    expect(report.stationReports[0].displayText).toContain('2 год 15 хв');
    // Overwet report prohibits irrigation
    expect(report.stationReports[1].displayText).toContain('надлишок вологи');
    // Offline station never outputs 0% and explicitly marks assessment unavailable
    expect(report.stationReports[4].displayText).toContain('недоступна');
    expect(report.stationReports[4].displayText).not.toContain('0%');
  });

  it('does NOT automatically treat 100% AW as overwet when evaluation state is OPTIMAL', () => {
    const s1 = 'Датчик №1';
    const latest: MultiSensorChartDataPoint = {
      timestamp: Date.now(),
      date: '15.07 12:00',
      [s1]: 660,
      [`raw_${s1}`]: 660,
      [`eval_${s1}`]: makeEval({ state: 'OPTIMAL', awPercent: 100, vwc: 33.0, preIrrigationAwPct: 70 }),
    };

    const [snapshot] = buildVoiceStationSnapshots({
      sensorColumns: [s1],
      latestDataPoint: latest,
      sensorLabels: { [s1]: 'Поле 100% НВ' },
      forecastsBySensor: { [s1]: makeForecast({ status: 'ok', daysUntilIrrigation: 4 }) },
      lang: 'ua',
    });

    const item = generateSensorReport(snapshot, 'detailed', 'ua');
    expect(item.decisionCode).toBe('no_irrigation');
    expect(item.displayText).toContain('100%');
    expect(item.displayText).not.toContain('надлишок вологи');
  });

  it('explicitly states insufficient data when forecast is unavailable and never invents a date or norm', () => {
    const s1 = 'Датчик №1';
    const latest: MultiSensorChartDataPoint = {
      timestamp: Date.now(),
      date: '15.07 12:00',
      [s1]: 750,
      [`raw_${s1}`]: 750,
      [`eval_${s1}`]: makeEval({ state: 'OPTIMAL', awPercent: 79, preIrrigationAwPct: 70 }),
    };

    const [snapshot] = buildVoiceStationSnapshots({
      sensorColumns: [s1],
      latestDataPoint: latest,
      sensorLabels: { [s1]: 'Поле без погоди' },
      forecastsBySensor: {
        [s1]: makeForecast({
          status: 'forecast_unavailable',
          weatherState: 'unavailable',
          weatherForecastAvailable: false,
          nextIrrigationDate: null,
          daysUntilIrrigation: null,
          nextIrrigationLabelUk: 'Дата поливу невизначена',
          dailyEtcToday: null,
        }),
      },
      lang: 'ua',
    });

    const item = generateSensorReport(snapshot, 'detailed', 'ua');
    expect(item.displayText).toContain('Недостатньо погодних даних для прогнозу дати');
    expect(item.displayText).not.toContain('м³/га');
  });

  it('handles different sensor models (V1.2 relative mode) and nursery mode with low battery alerts', () => {
    const sRelative = 'Датчик №1';
    const sNursery = 'Датчик №2';
    const latest: MultiSensorChartDataPoint = {
      timestamp: Date.now(),
      date: '15.07 12:00',
      [sRelative]: 720,
      [`raw_${sRelative}`]: 720,
      [`eval_${sRelative}`]: {
        ...makeEval(),
        mode: 'relative',
        state: 'OPTIMAL',
        index: 68,
        awPercent: null,
        vwc: null,
        model: 'V1.2',
        modelName: 'Capacitive v1.2',
      },
      [`voltage_${sRelative}`]: 3.85, // ~14% -> low battery
      [sNursery]: 760,
      [`raw_${sNursery}`]: 760,
      [`eval_${sNursery}`]: makeEval({
        cropId: 'pepper',
        cropName: 'Перець',
        stageId: 'nursery_active',
        stageName: 'Активний ріст розсади',
        isNurseryMode: true,
        daysSincePlanting: 19,
        awPercent: 86,
        preIrrigationAwPct: 80,
      }),
      [`voltage_${sNursery}`]: 3.65, // critical battery (<10%)
    };

    const snapshots = buildVoiceStationSnapshots({
      sensorColumns: [sRelative, sNursery],
      latestDataPoint: latest,
      sensorLabels: { [sRelative]: 'Поле V1.2', [sNursery]: 'Розсадник' },
      sensorCalibrations: {
        [sRelative]: { mode: 'relative', model: 'V1.2' },
        [sNursery]: {
          mode: 'agronomic',
          model: 'SEN0308',
          soilTypeId: 'peat_mix',
          agronomicSettings: { cropId: 'pepper', stageId: 'nursery_active', isNurseryMode: true },
        },
      },
      preIrrigationThresholds: { [sRelative]: 55, [sNursery]: 80 },
      lang: 'ua',
    });

    const report = generateFarmReport({
      enterpriseName: 'Теплиця Про',
      snapshots,
      mode: 'detailed',
      lang: 'ua',
    });

    const relativeReport = report.stationReports.find((r) => r.sensorKey === sRelative)!;
    const nurseryReport = report.stationReports.find((r) => r.sensorKey === sNursery)!;

    expect(relativeReport.isAgronomic).toBe(false);
    expect(relativeReport.displayText).toContain('Відносний індекс вологості: 68');
    expect(relativeReport.displayText).toContain('V1.2');
    expect(nurseryReport.displayText).toContain('розсада');
    expect(nurseryReport.displayText).toContain('19-й день вегетації');
    expect(nurseryReport.batteryWarning).toBe('critical');
    expect(report.stats.lowBatteryCount).toBeGreaterThanOrEqual(1);
    expect(report.summaryDisplayText).toMatch(/низький заряд акумулятора/i);
    expect(report.fullDisplayText).not.toMatch(/[—–]/);
  });

  it('handles a farm with zero connected stations cleanly', () => {
    const report = generateFarmReport({
      enterpriseName: 'Нове господарство',
      snapshots: [],
      mode: 'short',
      lang: 'ua',
    });

    expect(report.stats.totalStations).toBe(0);
    expect(report.stationReports).toHaveLength(0);
    expect(report.summaryDisplayText).toContain('не підключено жодної станції');
    expect(report.speechSegments).toHaveLength(1);
  });

  it('generates accurate prioritized report for Harvest Demo Farm in UA and EN', () => {
    const demo = createInitialDemoFarmBundle();
    const latestRaw = demo.rows[demo.rows.length - 1];
    const latestPoint: MultiSensorChartDataPoint = {
      timestamp: Date.now(),
      date: '15.07 12:00',
    };

    const forecasts: Record<string, IrrigationForecastResult> = {};
    const recommendations: Record<string, IrrigationRecommendationResult> = {};

    for (const sensor of demo.sensorColumns) {
      const cal: SensorCalibration | undefined = demo.sensorCalibrations[sensor];
      const threshold = demo.preIrrigationThresholds[sensor];
      const rawAdc = Number(latestRaw[sensor]);
      const evaluation = evaluateMoisture(rawAdc, cal, threshold);
      latestPoint[sensor] = rawAdc;
      latestPoint[`raw_${sensor}`] = rawAdc;
      latestPoint[`eval_${sensor}`] = evaluation;
      if (latestRaw[`temp_${sensor}`] !== undefined) {
        latestPoint[`temp_${sensor}`] = Number(latestRaw[`temp_${sensor}`]);
      }
      if (latestRaw[`voltage_${sensor}`] !== undefined) {
        latestPoint[`voltage_${sensor}`] = Number(latestRaw[`voltage_${sensor}`]);
      }

      const forecast = computeIrrigationForecast({
        evaluation,
        calibration: cal,
        dailyForecast: demo.weather.dailyForecast,
        hourlyForecast: demo.weather.hourlyForecast,
        weatherState: 'fresh',
        weatherUpdatedAt: demo.weather.fetchedAt,
        nowMs: demo.referenceNowMs,
        measurementTimestamp: demo.referenceNowMs,
        timeZone: demo.weather.timezone,
        utcOffsetSeconds: demo.weather.utcOffsetSeconds,
        manualThresholdAwPct: threshold,
      });
      forecasts[sensor] = forecast;
      recommendations[sensor] = computeIrrigationRecommendation({
        evaluation,
        calibration: cal,
        forecast,
      });
    }

    const uaSnapshots = buildVoiceStationSnapshots({
      sensorColumns: demo.sensorColumns,
      latestDataPoint: latestPoint,
      sensorLabels: demo.sensorLabels,
      sensorCalibrations: demo.sensorCalibrations,
      preIrrigationThresholds: demo.preIrrigationThresholds,
      forecastsBySensor: forecasts,
      irrigationRecommendationsBySensor: recommendations,
      lang: 'ua',
    });

    const uaShort = generateFarmReport({
      enterpriseName: demo.enterprise.name,
      snapshots: uaSnapshots,
      mode: 'short',
      lang: 'ua',
    });
    const uaDetailed = generateFarmReport({
      enterpriseName: demo.enterprise.name,
      snapshots: uaSnapshots,
      mode: 'detailed',
      lang: 'ua',
    });

    expect(uaShort.stats.totalStations).toBe(4);
    expect(uaShort.stationReports).toHaveLength(4);
    // Detailed report carries richer agronomic info than short mode
    expect(uaDetailed.fullDisplayText.length).toBeGreaterThan(uaShort.fullDisplayText.length);
    // Priority ranks must be monotonically non-decreasing
    for (let i = 1; i < uaShort.stationReports.length; i++) {
      expect(uaShort.stationReports[i].priorityRank).toBeGreaterThanOrEqual(
        uaShort.stationReports[i - 1].priorityRank
      );
    }

    // English version works cleanly too
    const enSnapshots = buildVoiceStationSnapshots({
      sensorColumns: demo.sensorColumns,
      latestDataPoint: latestPoint,
      sensorLabels: demo.sensorLabels,
      sensorCalibrations: demo.sensorCalibrations,
      preIrrigationThresholds: demo.preIrrigationThresholds,
      forecastsBySensor: forecasts,
      irrigationRecommendationsBySensor: recommendations,
      lang: 'en',
    });
    const enReport = generateFarmReport({
      enterpriseName: demo.enterprise.name,
      snapshots: enSnapshots,
      mode: 'detailed',
      lang: 'en',
    });
    expect(enReport.summaryDisplayText).toContain('Harvest Demo Farm');
    expect(enReport.summaryDisplayText).toContain('Monitoring 4 stations');
    expect(uaShort.fullDisplayText).not.toMatch(/[—–]/);
    expect(uaDetailed.fullDisplayText).not.toMatch(/[—–]/);
    expect(enReport.fullDisplayText).not.toMatch(/[—–]/);
  });

  it('prevents duplicate crop names, agrees Ukrainian numerals/soil gender, and separates display vs speech text cleanly', () => {
    const s1 = 'Датчик №1';
    const latest: MultiSensorChartDataPoint = {
      timestamp: Date.now(),
      date: '15.07 12:00',
      [s1]: 950,
      [`raw_${s1}`]: 950,
      [`eval_${s1}`]: makeEval({
        state: 'WILTING',
        awPercent: 52,
        preIrrigationAwPct: 70,
        needsWatering: true,
        cropId: 'tomato',
        cropName: 'Томати',
        soilId: 'peat_mix',
        soilName: 'Торф’яна суміш',
      }),
      [`temp_${s1}`]: 23.4,
      [`voltage_${s1}`]: 3.62,
    };

    const [snap] = buildVoiceStationSnapshots({
      sensorColumns: [s1],
      latestDataPoint: latest,
      sensorLabels: { [s1]: 'Поле №1 — Томат' },
      sensorCalibrations: {
        [s1]: {
          mode: 'agronomic',
          model: 'SEN0308',
          soilTypeId: 'peat_mix',
          agronomicSettings: { cropId: 'tomato', stageId: 'flowering' },
        },
      },
      forecastsBySensor: {
        [s1]: makeForecast({ status: 'irrigate_now', daysUntilIrrigation: 0, dailyEtcToday: 5.2 }),
      },
      irrigationRecommendationsBySensor: {
        [s1]: makeIrrRec({
          irrigationM3Ha: 140,
          totalVolumeM3: 700,
          durationFormattedUk: '3 год 20 хв',
          splitApplications: 2,
          perApplicationM3Ha: 70,
          perApplicationDurationFormattedUk: '1 год 40 хв',
        }),
      },
      lang: 'ua',
    });

    const report = generateFarmReport({
      enterpriseName: 'АгроПоле',
      snapshots: [snap],
      mode: 'detailed',
      lang: 'ua',
      technicalDiagnostics: {
        overallPriority: 'critical',
        hasDetailedTelemetry: true,
        hasReceiverTelemetry: true,
        hasDataProtectionTelemetry: true,
        period: '24h',
        counts: { critical: 1, attention: 0, info: 0, recovery: 0 },
        summaryDisplayText: 'За результатами технічної діагностики зафіксовано: 1 критичну проблему.',
        summarySpeechText: 'За результатами технічної діагностики зафіксовано: 1 критичну проблему.',
        findings: [],
        morningFindings: [],
        recoveryFindings: [],
        stationReliabilityNotes: {
          [s1]: 'Критично низький заряд акумулятора (4% / 3,26 В) — можливе припинення передавання даних.',
        },
        messageIds: [],
      },
    });

    const st = report.stationReports[0];
    // No duplicate crop name like "Поле №1 — Томат (Томати)"
    expect(st.displayText).not.toContain('(Томати)');
    expect(st.speechText).not.toMatch(/томат.*томати/i);
    // Proper Ukrainian numeral agreement for splitApplications (2 прийоми) and soil label without dashes
    expect(st.displayText).toContain('2 прийоми');
    expect(st.displayText).toContain("ґрунт: торф'яний");
    expect(report.fullDisplayText).not.toMatch(/[—–]/);
    expect(report.fullSpeechText).not.toMatch(/[—–]/);
    // No duplicate battery warning when reliabilityNote already states battery issue
    const batteryMentions = st.displayText.match(/акумулятор/gi) ?? [];
    expect(batteryMentions).toHaveLength(1);
    // Screen vs speech separation
    expect(report.fullDisplayText).toContain('м³/га');
    expect(report.fullDisplayText).toContain('°C');
    expect(report.fullSpeechText).not.toContain('м³/га');
    expect(report.fullSpeechText).not.toContain('м³');
    expect(report.fullSpeechText).not.toContain('°C');
    expect(report.fullSpeechText).not.toContain('(Датчик');
    expect(report.fullSpeechText).toContain('кубометрів на гектар');
    expect(report.fullSpeechText).toContain('700 кубометрів');
    expect(report.fullSpeechText).toContain('градуса');
    expect(report.fullSpeechText).toContain('напруга 3,26 вольта');
  });
});

describe('SpeechController helpers', () => {
  it('formats agronomic units, symbols, percentages and temperatures naturally for speech', () => {
    const uaSpoken = formatTextForSpeech(
      'Поле №1 — температура 19,8 °C, доступна вода 78%, норма 25 м³/га, витрата 4,2 мм/д, тривалість 2 год 30 хв.',
      'ua'
    );
    expect(uaSpoken).toContain('номер 1');
    expect(uaSpoken).toContain('19,8 градуса');
    expect(uaSpoken).toContain('78 відсотків');
    expect(uaSpoken).toContain('25 кубометрів на гектар');
    expect(uaSpoken).toContain('4,2 міліметра на добу');
    expect(uaSpoken).toContain('2 години 30 хвилин');

    const enSpoken = formatTextForSpeech(
      'Field #2 — temperature 19.8 °C, available water 78%, norm 25 m³/ha.',
      'en'
    );
    expect(enSpoken).toContain('number 2');
    expect(enSpoken).toContain('19.8 degrees Celsius');
    expect(enSpoken).toContain('78 percent');
    expect(enSpoken).toContain('25 cubic meters per hectare');
  });

  it('replaces technical abbreviations, radio/electrical units, ranges, and timestamps with natural Ukrainian speech', () => {
    const spoken = formatTextForSpeech(
      'Приймач RX-DEMO-01: останній Heartbeat 15.06.2026 11:15:00 (діапазон 10–20 хв), близько 21 хв, середній RSSI -116 dBm (мін. -120 dBm), середній SNR -7,5 dB, Wi-Fi -86 dBm, заряд 5% / 3,49 В, код HTTP 503, пам’яті LittleFS, LoRa, NTP-сервера, uptime 2 д 4 год.',
      'ua'
    );
    expect(spoken).toContain('Приймач номер 1');
    expect(spoken).not.toContain('приймач приймач');
    expect(spoken).toContain('контрольний сигнал зв’язку');
    expect(spoken).toContain('15 червня об 11 годині 15 хвилин');
    expect(spoken).toContain('від 10 до 20 хвилин');
    expect(spoken).toContain('близько 21 хвилини');
    expect(spoken).toContain('середній рівень сигналу мінус 116 децибел-міліват');
    expect(spoken).toContain('мінімум мінус 120 децибел-міліват');
    expect(spoken).toContain('середнє співвідношення сигнал-шум мінус 7,5 децибела');
    expect(spoken).toContain('Вай-Фай');
    expect(spoken).toContain('5 відсотків, напруга 3,49 вольта');
    expect(spoken).toContain('код відповіді сервера 503');
    expect(spoken).toContain('енергонезалежної пам’яті');
    expect(spoken).toContain('ЛоРа');
    expect(spoken).toContain('сервера точного часу');
    expect(spoken).toContain('час безперервної роботи 2 доби 4 години');
    // Zero raw technical abbreviations left in Ukrainian speech
    expect(spoken).not.toMatch(/\b(?:dBm|dB|RSSI|SNR|Wi-Fi|LoRa|LittleFS|HTTP|NTP|Heartbeat|uptime|RX-DEMO-01)\b/);
  });

  it('strictly filters Ukrainian (uk-UA / uk) and English voices and forbids foreign accent fallback', () => {
    const mockDeVoice = {
      name: 'Google Deutsch',
      lang: 'de-DE',
      default: true,
      localService: false,
      voiceURI: 'Google Deutsch',
    } as SpeechSynthesisVoice;

    const mockRuVoice = {
      name: 'Microsoft Irina',
      lang: 'ru-RU',
      default: false,
      localService: true,
      voiceURI: 'Microsoft Irina',
    } as SpeechSynthesisVoice;

    const mockEnVoice = {
      name: 'Google US English',
      lang: 'en-US',
      default: false,
      localService: false,
      voiceURI: 'Google US English',
    } as SpeechSynthesisVoice;

    const mockUkVoice = {
      name: 'Lesya',
      lang: 'uk-UA',
      default: false,
      localService: true,
      voiceURI: 'com.apple.voice.compact.uk-UA.Lesya',
    } as SpeechSynthesisVoice;

    const mockUkUnderscoreVoice = {
      name: 'Google Ukrainian',
      lang: 'uk_UA',
      default: false,
      localService: false,
      voiceURI: 'Google Ukrainian',
    } as SpeechSynthesisVoice;

    const mockUkShortVoice = {
      name: 'Ostap',
      lang: 'uk',
      default: false,
      localService: true,
      voiceURI: 'Ostap',
    } as SpeechSynthesisVoice;

    // Only German, Russian, English installed -> Ukrainian MUST return no voice (never German!)
    const foreignOnly = [mockDeVoice, mockRuVoice, mockEnVoice];
    const missingUk = detectSpeechSupport('ua', foreignOnly);
    expect(missingUk.supported).toBe(true);
    expect(missingUk.voicesLoaded).toBe(true);
    expect(missingUk.hasMatchingVoice).toBe(false);
    expect(missingUk.availableVoices).toHaveLength(0);
    expect(missingUk.selectedVoiceName).toBeNull();
    expect(selectBestVoice(foreignOnly, 'ua', mockDeVoice.voiceURI)).toBeNull();
    expect(isVoiceValidForLanguage(mockDeVoice, 'ua')).toBe(false);
    expect(isVoiceValidForLanguage(mockRuVoice, 'ua')).toBe(false);
    expect(isVoiceValidForLanguage(mockEnVoice, 'ua')).toBe(false);

    // Valid uk-UA, uk_UA, and uk voices are accepted; foreign voices remain excluded
    const mixedVoices = [
      mockDeVoice,
      mockRuVoice,
      mockEnVoice,
      mockUkVoice,
      mockUkUnderscoreVoice,
      mockUkShortVoice,
    ];
    const ukList = getVoicesForLanguage(mixedVoices, 'ua');
    expect(ukList).toHaveLength(3);
    expect(ukList.every((v) => isVoiceValidForLanguage(v, 'ua'))).toBe(true);

    // Preferred valid Ukrainian voice URI is honored; invalid German URI is ignored
    expect(selectBestVoice(mixedVoices, 'ua', mockUkShortVoice.voiceURI)?.name).toBe('Ostap');
    expect(selectBestVoice(mixedVoices, 'ua', mockDeVoice.voiceURI)?.lang).toMatch(/^uk/i);

    // English mode selects only English voices
    const enInfo = detectSpeechSupport('en', mixedVoices);
    expect(enInfo.hasMatchingVoice).toBe(true);
    expect(enInfo.availableVoices).toHaveLength(1);
    expect(enInfo.selectedVoiceName).toBe('Google US English');

    // Exact required Ukrainian missing-voice notice
    expect(MISSING_UKRAINIAN_VOICE_MESSAGE).toBe(
      'На вашому пристрої не знайдено українського голосу. Додайте український голос у налаштуваннях операційної системи або скористайтеся текстовим звітом'
    );
  });

  it('refuses to speak Ukrainian when only German voice exists, and explicitly sets utterance.voice/lang when uk-UA exists', () => {
    const spokenUtterances: Array<{ text: string; lang: string; rate: number; voice: SpeechSynthesisVoice | null }> = [];
    let currentVoices: SpeechSynthesisVoice[] = [
      {
        name: 'Anna',
        lang: 'de-DE',
        default: true,
        localService: true,
        voiceURI: 'de-DE-Anna',
      } as SpeechSynthesisVoice,
    ];

    class MockUtterance {
      text: string;
      lang = '';
      rate = 1;
      pitch = 1;
      voice: SpeechSynthesisVoice | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    const listeners = new Map<string, () => void>();
    const mockSynth = {
      speaking: false,
      paused: false,
      getVoices: () => currentVoices,
      speak: (u: MockUtterance) => {
        spokenUtterances.push({ text: u.text, lang: u.lang, rate: u.rate, voice: u.voice });
      },
      cancel: () => {},
      pause: () => {},
      resume: () => {},
      addEventListener: (ev: string, fn: () => void) => listeners.set(ev, fn),
      removeEventListener: (ev: string) => listeners.delete(ev),
    };

    const origWindow = (globalThis as Record<string, unknown>).window;
    const origUtterance = (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;
    (globalThis as Record<string, unknown>).window = { speechSynthesis: mockSynth };
    (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = MockUtterance;

    try {
      const errors: SpeechErrorCode[] = [];
      let latestSupportHasVoice = false;

      const controller = new SpeechController({
        onError: (code) => errors.push(code),
        onVoicesChange: (info) => {
          latestSupportHasVoice = info.hasMatchingVoice;
        },
      });

      // 1. Only German voice exists -> MUST NOT speak, MUST report no_matching_voice
      const playedWithoutUk = controller.speakTestPhrase('ua', { rate: 1.1 });
      expect(playedWithoutUk).toBe(false);
      expect(spokenUtterances).toHaveLength(0);
      expect(errors).toContain('no_matching_voice');

      // 2. Async voiceschanged adds Ukrainian voice -> now MUST speak test phrase with explicit voice & uk-UA lang
      const ukVoice = {
        name: 'Microsoft Ostap Online (Natural)',
        lang: 'uk-UA',
        default: false,
        localService: false,
        voiceURI: 'Microsoft Ostap Online',
      } as SpeechSynthesisVoice;
      currentVoices = [...currentVoices, ukVoice];
      listeners.get('voiceschanged')?.();
      expect(latestSupportHasVoice).toBe(true);

      const playedWithUk = controller.speakTestPhrase('ua', {
        voiceURI: ukVoice.voiceURI,
        rate: 1.15,
      });
      expect(playedWithUk).toBe(true);
      expect(spokenUtterances).toHaveLength(1);
      expect(spokenUtterances[0].text).toBe(VOICE_TEST_PHRASE_UA);
      expect(spokenUtterances[0].voice).toBe(ukVoice);
      expect(spokenUtterances[0].lang).toBe('uk-UA');
      expect(spokenUtterances[0].rate).toBe(1.15);

      controller.dispose();
    } finally {
      if (origWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = origWindow;
      }
      if (origUtterance === undefined) {
        delete (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;
      } else {
        (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = origUtterance;
      }
    }
  });
});
