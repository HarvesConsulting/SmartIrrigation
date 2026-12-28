import { describe, it, expect } from 'vitest';
import {
  DEFAULT_IRRIGATION_EFFICIENCY,
  aggregateSectorIrrigationSummaries,
  calculateDripSystemFlow,
  computeIrrigationRecommendation,
  formatIrrigationDuration,
  formatUnifiedRecommendationText,
  resolveSectorFlowRate,
  resolveWettedFraction,
} from './irrigationCalculator';
import { computeIrrigationForecast } from './waterBalance';
import { evaluateIrrigationDecision } from './irrigationDecision';
import type {
  IrrigationForecastResult,
  MoistureEvaluation,
  SensorCalibration,
} from '../types';

const makeAgroCalibration = (overrides: Partial<SensorCalibration> = {}): SensorCalibration => ({
  stationId: '1',
  model: 'SEN0308',
  mode: 'agronomic',
  soilTypeId: 'loam', // PWP=12, FC=27, SAT=45
  agronomicPoints: {
    rawAir: 2800,
    rawPwp: 2200,
    rawFc: 1400,
    rawSat: 1000,
    verified: true,
  },
  agronomicSettings: {
    cropId: 'tomato',
    stageId: 'mid',
    cultivationType: 'open_field',
    rootDepthCm: 40,
    thresholdMode: 'static',
    autoThreshold: true,
  },
  irrigationSystem: {
    method: 'drip',
    areaHa: 5,
    efficiency: 0.9,
    vwcCoverageBasis: 'local_wetted_zone',
    wettedFractionMode: 'manual',
    wettedFraction: 0.5,
    flowM3H: 20,
  },
  ...overrides,
});

const makeAgroEval = (
  vwc: number,
  overrides: Partial<MoistureEvaluation> = {}
): MoistureEvaluation => ({
  rawAdc: 1450,
  mode: 'agronomic',
  model: 'SEN0308',
  modelName: 'DFRobot SEN0308',
  index: null,
  vwc,
  awPercent: Math.round(((vwc - 12) / (27 - 12)) * 100),
  state: vwc > 27 ? 'OVERWET' : vwc < 18 ? 'DRY' : 'OPTIMAL',
  labelUk: 'Тест',
  colorClass: 'text-emerald-600',
  badgeBgClass: 'bg-emerald-50',
  descriptionUk: 'Тестовий стан вологості',
  needsWatering: vwc < 21,
  calibrationVerified: true,
  soilThresholds: { pwp: 12, fc: 27, sat: 45 },
  rootDepthCm: 40,
  thresholdVwc: 21,
  ...overrides,
});

const makeForecastWithRain = (rainDay0: number, rainDay1: number): IrrigationForecastResult =>
  ({
    status: 'irrigate_now',
    cultivationType: 'open_field',
    weatherState: 'fresh',
    forecastDays: [
      {
        dayIndex: 0,
        date: '2026-07-01',
        labelUk: 'Сьогодні',
        et0: 5,
        etc: 4,
        effectiveRain: rainDay0,
        precipitationRaw: rainDay0,
        precipitationProb: 80,
        projectedVwc: 20,
        projectedAwPct: 53,
        waterRemainingMm: -2,
        tempMin: 16,
        tempMax: 28,
      },
      {
        dayIndex: 1,
        date: '2026-07-02',
        labelUk: 'Завтра',
        et0: 4.5,
        etc: 3.8,
        effectiveRain: rainDay1,
        precipitationRaw: rainDay1,
        precipitationProb: 70,
        projectedVwc: 22,
        projectedAwPct: 66,
        waterRemainingMm: 3,
        tempMin: 15,
        tempMax: 26,
      },
    ],
  }) as unknown as IrrigationForecastResult;

describe('irrigationCalculator — norm, volume, duration & safety rules', () => {
  it('exposes correct default efficiencies (drip 90%, sprinkler 75%, surface 60%)', () => {
    expect(DEFAULT_IRRIGATION_EFFICIENCY.drip).toBe(0.9);
    expect(DEFAULT_IRRIGATION_EFFICIENCY.sprinkler).toBe(0.75);
    expect(DEFAULT_IRRIGATION_EFFICIENCY.surface).toBe(0.6);
  });

  it('computes exact netMm, grossMm (local wetted zone), m³/ha, totalVolumeM3, and durationHours', () => {
    // targetVWC = FC = 27%, currentVWC = 21%, rootDepthCm = 40
    // netMm = (27 - 21) / 100 * 40 / 100 * 1000 = 24 mm
    // local_wetted_zone: grossMm = 24 * 0.5 / 0.9 = 13.333... -> 13.33 mm
    // irrigationM3Ha = grossMm * 10 = 133.3 m³/ha (from unrounded grossMm = 133.333 -> 133.3)
    // totalVolumeM3 = irrigationM3Ha * 5 ha = 666.7 m³
    // durationHours = totalVolumeM3 / 20 m³/h = 33.33 h
    const cal = makeAgroCalibration();
    const evalObj = makeAgroEval(21);

    const res = computeIrrigationRecommendation({
      evaluation: evalObj,
      calibration: cal,
      lang: 'ua',
    });

    expect(res.status).toBe('ready');
    expect(res.confidence).toBe('verified');
    expect(res.isIndicative).toBe(false);
    expect(res.isExactBlocked).toBe(false);
    expect(res.netMm).toBeCloseTo(24, 2);
    expect(res.grossMm).toBeCloseTo(13.33, 2);
    expect(res.irrigationM3Ha).toBeCloseTo(133.3, 1);
    expect(res.totalVolumeM3).toBeCloseTo(666.7, 1);
    expect(res.durationHours).toBeCloseTo(33.33, 1);
    expect(res.durationFormattedUk).toBe(formatIrrigationDuration(res.durationHours, 'ua'));
    expect(res.flowSource).toBe('measured');
  });

  it('does NOT double-apply wettedFraction when vwcCoverageBasis is field_average', () => {
    // netMm = 24 mm; field_average -> grossMm = 24 / 0.75 = 32 mm (ignores wettedFraction=0.4)
    const cal = makeAgroCalibration({
      irrigationSystem: {
        method: 'sprinkler',
        areaHa: 10,
        efficiency: 0.75,
        vwcCoverageBasis: 'field_average',
        wettedFractionMode: 'manual',
        wettedFraction: 0.4,
        flowM3H: 80,
      },
    });
    const res = computeIrrigationRecommendation({
      evaluation: makeAgroEval(21),
      calibration: cal,
      lang: 'ua',
    });

    expect(res.netMm).toBeCloseTo(24, 2);
    expect(res.grossMm).toBeCloseTo(32, 2);
    expect(res.irrigationM3Ha).toBeCloseTo(320, 1);
    expect(res.totalVolumeM3).toBeCloseTo(3200, 1);
    expect(res.durationHours).toBeCloseTo(40, 2);
    expect(res.effectiveWettedFactor).toBe(1.0);
  });

  it('enforces targetVwcPct <= FC and supports lower custom target moisture', () => {
    // 1. Custom target above FC (35% > FC 27%) must be capped at FC (27%)
    const overTargetCal = makeAgroCalibration({
      irrigationSystem: {
        method: 'drip',
        areaHa: 2,
        targetVwcPct: 35,
        efficiency: 0.9,
        vwcCoverageBasis: 'field_average',
        flowM3H: 10,
      },
    });
    const overRes = computeIrrigationRecommendation({
      evaluation: makeAgroEval(22),
      calibration: overTargetCal,
    });
    expect(overRes.targetVwc).toBe(27);
    expect(overRes.targetWasClampedToFc).toBe(true);
    expect(overRes.netMm).toBe(0);
    expect(overRes.potentialNetMm).toBeCloseTo(20, 2); // (27-22)/100 * 400 = 20mm

    // 2. Lower target (25% < FC 27%) must be respected
    const lowerTargetCal = makeAgroCalibration({
      irrigationSystem: {
        method: 'drip',
        areaHa: 2,
        targetVwcPct: 25,
        efficiency: 0.9,
        vwcCoverageBasis: 'field_average',
        flowM3H: 10,
      },
    });
    const lowerRes = computeIrrigationRecommendation({
      evaluation: makeAgroEval(22),
      calibration: lowerTargetCal,
    });
    expect(lowerRes.targetVwc).toBe(25);
    expect(lowerRes.targetWasClampedToFc).toBe(false);
    expect(lowerRes.netMm).toBe(0);
    expect(lowerRes.potentialNetMm).toBeCloseTo(12, 2); // (25-22)/100 * 400 = 12mm
  });

  it('returns zero norm at FC, above FC (OVERWET/SATURATED), or when currentVwc >= targetVwc', () => {
    const cal = makeAgroCalibration();

    // At FC (27%)
    const atFc = computeIrrigationRecommendation({
      evaluation: makeAgroEval(27),
      calibration: cal,
    });
    expect(atFc.status).toBe('no_deficit');
    expect(atFc.netMm).toBe(0);
    expect(atFc.grossMm).toBe(0);
    expect(atFc.irrigationM3Ha).toBe(0);
    expect(atFc.totalVolumeM3).toBe(0);
    expect(atFc.durationHours).toBe(0);

    // Saturated / Overwet (34%)
    const saturated = computeIrrigationRecommendation({
      evaluation: makeAgroEval(34, { state: 'SATURATED' }),
      calibration: cal,
    });
    expect(saturated.status).toBe('no_deficit');
    expect(saturated.netMm).toBe(0);
    expect(saturated.grossMm).toBe(0);
    expect(saturated.irrigationM3Ha).toBe(0);
    expect(saturated.totalVolumeM3).toBe(0);
    expect(saturated.durationHours).toBe(0);

    // Lower target already reached (target=24%, current=25%)
    const lowerTargetCal = makeAgroCalibration({
      irrigationSystem: { ...cal.irrigationSystem!, targetVwcPct: 24 },
    });
    const reachedLower = computeIrrigationRecommendation({
      evaluation: makeAgroEval(25),
      calibration: lowerTargetCal,
    });
    expect(reachedLower.status).toBe('no_deficit');
    expect(reachedLower.grossMm).toBe(0);
  });

  it('handles unverified VWC calibration as indicative and blocks exact norm on invalid/unreliable readings', () => {
    const unverifiedCal = makeAgroCalibration({
      agronomicPoints: {
        rawAir: 2800,
        rawPwp: 2200,
        rawFc: 1400,
        rawSat: 1000,
        verified: false,
      },
    });
    const indicativeRes = computeIrrigationRecommendation({
      evaluation: makeAgroEval(21, { calibrationVerified: false }),
      calibration: unverifiedCal,
    });
    expect(indicativeRes.status).toBe('ready');
    expect(indicativeRes.confidence).toBe('indicative');
    expect(indicativeRes.isIndicative).toBe(true);
    expect(indicativeRes.isExactBlocked).toBe(false);
    expect(indicativeRes.grossMm).toBeGreaterThan(0);

    // Offline station -> blocked
    const offlineRes = computeIrrigationRecommendation({
      evaluation: makeAgroEval(21),
      calibration: makeAgroCalibration(),
      isOffline: true,
    });
    expect(offlineRes.status).toBe('unavailable');
    expect(offlineRes.confidence).toBe('unavailable');
    expect(offlineRes.isExactBlocked).toBe(true);
    expect(offlineRes.grossMm).toBeNull();
    expect(offlineRes.totalVolumeM3).toBeNull();
    expect(offlineRes.durationHours).toBeNull();

    // AIR / OUT_OF_RANGE reading -> blocked
    const airRes = computeIrrigationRecommendation({
      evaluation: makeAgroEval(21, { state: 'AIR', vwc: null }),
      calibration: makeAgroCalibration(),
    });
    expect(airRes.status).toBe('unavailable');
    expect(airRes.isExactBlocked).toBe(true);
    expect(airRes.grossMm).toBeNull();

    // Invalid PWP >= FC -> blocked
    const badSoilRes = computeIrrigationRecommendation({
      evaluation: makeAgroEval(21, { soilThresholds: { pwp: 30, fc: 25, sat: 45 } }),
      calibration: makeAgroCalibration({ customSoilThresholds: { pwp: 30, fc: 25, sat: 45 } }),
    });
    expect(badSoilRes.status).toBe('unavailable');
    expect(badSoilRes.isExactBlocked).toBe(true);
    expect(badSoilRes.grossMm).toBeNull();
  });

  it('handles missing flow rate cleanly without NaN or Infinity', () => {
    const cal = makeAgroCalibration({
      irrigationSystem: {
        method: 'sprinkler',
        areaHa: 4,
        efficiency: 0.75,
        vwcCoverageBasis: 'field_average',
      },
    });
    const res = computeIrrigationRecommendation({
      evaluation: makeAgroEval(21),
      calibration: cal,
    });

    expect(res.status).toBe('ready');
    expect(res.grossMm).toBeCloseTo(32, 2);
    expect(res.irrigationM3Ha).toBeCloseTo(320, 1);
    expect(res.totalVolumeM3).toBeCloseTo(1280, 1);
    expect(res.flowSource).toBe('missing');
    expect(res.durationHours).toBeNull();
    expect(res.durationFormattedUk).toBeNull();
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('resolves wetted fraction from strip geometry and handles strip overlap (caps at 1.0)', () => {
    const noOverlap = resolveWettedFraction(
      {
        wettedFractionMode: 'geometry',
        wettedStripWidthM: 0.7,
        lineSpacingM: 1.4,
      },
      'drip'
    );
    expect(noOverlap.wettedFraction).toBeCloseTo(0.5, 3);
    expect(noOverlap.wettedStripOverlap).toBe(false);

    const overlapping = resolveWettedFraction(
      {
        wettedFractionMode: 'geometry',
        wettedStripWidthM: 1.8,
        lineSpacingM: 1.4,
      },
      'drip'
    );
    expect(overlapping.wettedFraction).toBe(1.0);
    expect(overlapping.wettedStripOverlap).toBe(true);

    // Ensure overlap emits a warning inside full recommendation
    const cal = makeAgroCalibration({
      irrigationSystem: {
        method: 'drip',
        areaHa: 2,
        efficiency: 0.9,
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFractionMode: 'geometry',
        wettedStripWidthM: 1.8,
        lineSpacingM: 1.4,
        flowM3H: 15,
      },
    });
    const res = computeIrrigationRecommendation({
      evaluation: makeAgroEval(21),
      calibration: cal,
    });
    expect(res.wettedStripOverlap).toBe(true);
    expect(res.effectiveWettedFactor).toBe(1.0);
    expect(res.warnings.some((w) => w.includes('100%'))).toBe(true);
  });

  it('calculates drip flow from emitter specs and enforces priority for measured flowM3H', () => {
    // emitterFlowLh=1.6, emitterSpacingM=0.4, lineSpacingM=1.6
    // flowM3HaH = 10 * 1.6 / (0.4 * 1.6) = 16 / 0.64 = 25 m³/(ha·h)
    // For areaHa = 3 -> calculated flowM3H = 75 m³/h
    const dripCalc = calculateDripSystemFlow(1.6, 0.4, 1.6, 3);
    expect(dripCalc.flowM3HaH).toBeCloseTo(25, 2);
    expect(dripCalc.flowM3H).toBeCloseTo(75, 2);

    // Without measured flow -> uses drip_calculated
    const calcPriority = resolveSectorFlowRate(
      {
        areaHa: 3,
        emitterFlowLh: 1.6,
        emitterSpacingM: 0.4,
        lineSpacingM: 1.6,
      },
      'drip'
    );
    expect(calcPriority.flowSource).toBe('drip_calculated');
    expect(calcPriority.flowM3H).toBeCloseTo(75, 2);

    // With measured flowM3H = 60 -> ALWAYS overrides calculated 75
    const measuredPriority = resolveSectorFlowRate(
      {
        areaHa: 3,
        flowM3H: 60,
        emitterFlowLh: 1.6,
        emitterSpacingM: 0.4,
        lineSpacingM: 1.6,
      },
      'drip'
    );
    expect(measuredPriority.flowSource).toBe('measured');
    expect(measuredPriority.flowM3H).toBe(60);
    expect(measuredPriority.calculatedFlowM3H).toBeCloseTo(75, 2);
  });

  it('splits irrigation into multiple applications when grossMm exceeds maxSingleDoseMm', () => {
    // field_average, netMm = 24, efficiency = 0.8 -> grossMm = 30 mm, m3/ha = 300, area = 2ha -> 600 m³, flow = 30 m³/h -> 20h
    // maxSingleDoseMm = 12 mm -> ceil(30 / 12) = 3 applications of 10 mm, 200 m³, 6.67h each
    const cal = makeAgroCalibration({
      irrigationSystem: {
        method: 'sprinkler',
        areaHa: 2,
        efficiency: 0.8,
        vwcCoverageBasis: 'field_average',
        flowM3H: 30,
        maxSingleDoseMm: 12,
      },
    });
    const res = computeIrrigationRecommendation({
      evaluation: makeAgroEval(21),
      calibration: cal,
    });

    expect(res.grossMm).toBeCloseTo(30, 2);
    expect(res.splitApplications).toBe(3);
    expect(res.perApplicationGrossMm).toBeCloseTo(10, 2);
    expect(res.perApplicationM3Ha).toBeCloseTo(100, 1);
    expect(res.perApplicationVolumeM3).toBeCloseTo(200, 1);
    expect(res.perApplicationDurationHours).toBeCloseTo(6.67, 2);
  });

  it('never calculates physical water norm in relative mode, but supports manualNormM3Ha', () => {
    const relativeEval: MoistureEvaluation = {
      rawAdc: 1950,
      mode: 'relative',
      model: 'SEN0308',
      modelName: 'DFRobot SEN0308',
      index: 38,
      vwc: null,
      awPercent: null,
      state: 'DRY',
      labelUk: 'Низька вологість',
      colorClass: 'text-red-600',
      badgeBgClass: 'bg-red-50',
      descriptionUk: 'Потребує поливу',
      needsWatering: true,
    };

    // Without manualNormM3Ha -> unavailable, no sensor-derived physical norm
    const noManual = computeIrrigationRecommendation({
      evaluation: relativeEval,
      calibration: {
        stationId: '2',
        model: 'SEN0308',
        mode: 'relative',
        irrigationSystem: { method: 'drip', areaHa: 3, flowM3H: 15 },
      },
    });
    expect(noManual.status).toBe('unavailable');
    expect(noManual.netMm).toBeNull();
    expect(noManual.grossMm).toBeNull();
    expect(noManual.irrigationM3Ha).toBeNull();
    expect(noManual.totalVolumeM3).toBeNull();

    // With manualNormM3Ha = 100 m³/ha, area = 3 ha, flow = 15 m³/h -> 300 m³, 20 h
    const withManual = computeIrrigationRecommendation({
      evaluation: relativeEval,
      calibration: {
        stationId: '2',
        model: 'SEN0308',
        mode: 'relative',
        irrigationSystem: {
          method: 'drip',
          areaHa: 3,
          flowM3H: 15,
          manualNormM3Ha: 100,
        },
      },
    });
    expect(withManual.status).toBe('manual_norm');
    expect(withManual.confidence).toBe('manual');
    expect(withManual.netMm).toBeNull();
    expect(withManual.grossMm).toBeNull();
    expect(withManual.irrigationM3Ha).toBe(100);
    expect(withManual.totalVolumeM3).toBe(300);
    expect(withManual.durationHours).toBe(20);
  });

  it('NEVER subtracts forecasted rain from current deficit and reports it separately for planning', () => {
    const cal = makeAgroCalibration();
    const evalObj = makeAgroEval(21);

    const withoutRain = computeIrrigationRecommendation({
      evaluation: evalObj,
      calibration: cal,
      forecast: null,
    });
    const withHeavyRain = computeIrrigationRecommendation({
      evaluation: evalObj,
      calibration: cal,
      forecast: makeForecastWithRain(12, 18),
    });

    // Physical deficit norm must be 100% identical despite 30mm of forecasted rain
    expect(withHeavyRain.netMm).toBe(withoutRain.netMm);
    expect(withHeavyRain.grossMm).toBe(withoutRain.grossMm);
    expect(withHeavyRain.totalVolumeM3).toBe(withoutRain.totalVolumeM3);
    // And rain is surfaced separately as a planning note
    expect(withHeavyRain.forecastRainNoteUk).toContain('30');
  });

  it('deduplicates total water volume across multiple sensors monitoring the same sectorId', () => {
    const sharedCalA = makeAgroCalibration({
      irrigationSystem: {
        sectorId: 'Сектор А',
        method: 'sprinkler',
        areaHa: 5,
        efficiency: 0.8,
        vwcCoverageBasis: 'field_average',
        flowM3H: 50,
      },
    });
    const sharedCalB = makeAgroCalibration({
      stationId: '2',
      irrigationSystem: {
        sectorId: '  сектор а ', // case/whitespace insensitive same sector
        method: 'sprinkler',
        areaHa: 5,
        efficiency: 0.8,
        vwcCoverageBasis: 'field_average',
        flowM3H: 50,
      },
    });
    const separateCalC = makeAgroCalibration({
      stationId: '3',
      irrigationSystem: {
        sectorId: 'Сектор Б',
        method: 'sprinkler',
        areaHa: 2,
        efficiency: 0.8,
        vwcCoverageBasis: 'field_average',
        flowM3H: 20,
      },
    });

    // Sensor 1 in Sector A: current=21% -> net=24mm -> gross=30mm -> 300 m³/ha -> 1500 m³
    // Sensor 2 in Sector A: current=23% -> net=16mm -> gross=20mm -> 200 m³/ha -> 1000 m³
    // Consolidated Sector A: avg norm = 250 m³/ha × 5 ha = 1250 m³ (NOT 1500 + 1000 = 2500 m³!)
    // Sensor 3 in Sector B: current=21% -> net=24mm -> gross=30mm -> 300 m³/ha × 2 ha = 600 m³
    // Total farm volume = 1250 + 600 = 1850 m³
    const rec1 = computeIrrigationRecommendation({ evaluation: makeAgroEval(21), calibration: sharedCalA });
    const rec2 = computeIrrigationRecommendation({ evaluation: makeAgroEval(23, { thresholdVwc: 23 }), calibration: sharedCalB });
    const rec3 = computeIrrigationRecommendation({ evaluation: makeAgroEval(21), calibration: separateCalC });

    const summary = aggregateSectorIrrigationSummaries([
      { sensorKey: 'Датчик 1', label: 'Поле 1А', recommendation: rec1 },
      { sensorKey: 'Датчик 2', label: 'Поле 1Б', recommendation: rec2 },
      { sensorKey: 'Датчик 3', label: 'Поле 2', recommendation: rec3 },
    ]);

    expect(summary.sharedSectorCount).toBe(1);
    expect(summary.sectors).toHaveLength(2);
    const sectorA = summary.sectors.find((s) => s.isSharedSector);
    expect(sectorA).toBeDefined();
    expect(sectorA!.sensorKeys).toEqual(['Датчик 1', 'Датчик 2']);
    expect(sectorA!.recommendedVolumeM3).toBeCloseTo(1250, 1);
    expect(summary.totalFarmVolumeM3).toBeCloseTo(1850, 1);
  });
});

describe('irrigation trigger and shared sector safeguards', () => {
  it('does not recommend irrigation above the threshold, but keeps potential replenishment', () => {
    const res = computeIrrigationRecommendation({ evaluation: makeAgroEval(23), calibration: makeAgroCalibration() });
    expect(res.status).toBe('no_deficit');
    expect(res.grossMm).toBe(0);
    expect(res.totalVolumeM3).toBe(0);
    expect(res.durationHours).toBe(0);
    expect(res.potentialNetMm).toBe(16);
    expect(res.potentialIrrigationM3Ha).toBeCloseTo(88.9, 1);
  });
  it('blocks target at or below the active threshold', () => {
    for (const targetVwcPct of [20, 21]) {
      const cal = makeAgroCalibration();
      const res = computeIrrigationRecommendation({
        evaluation: makeAgroEval(19),
        calibration: { ...cal, irrigationSystem: { ...cal.irrigationSystem!, targetVwcPct } },
      });
      expect(res.status).toBe('unavailable');
      expect(res.grossMm).toBeNull();
      expect(res.isExactBlocked).toBe(true);
    }
  });
  it('blocks inconsistent shared-sector area or flow instead of reporting a farm total', () => {
    const cal = makeAgroCalibration();
    const rec = computeIrrigationRecommendation({
      evaluation: makeAgroEval(21),
      calibration: { ...cal, irrigationSystem: { ...cal.irrigationSystem!, sectorId: 'A' } },
    });
    for (const change of [{ areaHa: 3 }, { flowM3H: 25 }, { efficiency: 0.8 }]) {
      const summary = aggregateSectorIrrigationSummaries([
        { sensorKey: '1', label: 'A', recommendation: rec },
        { sensorKey: '2', label: 'A', recommendation: { ...rec, ...change } },
      ]);
      expect(summary.sectors[0].configurationConflict).toBe(true);
      expect(summary.sectors[0].recommendedVolumeM3).toBeNull();
      expect(summary.totalFarmVolumeM3).toBeNull();
    }
  });
});

describe('cross-module consistency & control example (Demo Sensor #4)', () => {
  const makeControlCalibration = (overrides: Partial<SensorCalibration> = {}): SensorCalibration => ({
    stationId: '4',
    model: 'SEN0308',
    mode: 'agronomic',
    soilTypeId: 'clay_loam',
    customSoilThresholds: { pwp: 12, fc: 30, sat: 48 },
    agronomicPoints: {
      rawAir: 2800,
      rawPwp: 2200,
      rawFc: 1400,
      rawSat: 1000,
      verified: true,
    },
    agronomicSettings: {
      cropId: 'tomato',
      stageId: 'mid',
      cultivationType: 'open_field',
      rootDepthCm: 40,
      thresholdMode: 'static',
      autoThreshold: true,
    },
    irrigationSystem: {
      sectorId: 'Сектор 4',
      method: 'drip',
      areaHa: 1,
      targetVwcPct: 30,
      efficiency: 0.9,
      vwcCoverageBasis: 'local_wetted_zone',
      wettedFractionMode: 'manual',
      wettedFraction: 0.5,
      flowM3H: 20,
    },
    ...overrides,
  });

  const makeControlEval = (
    vwc: number,
    overrides: Partial<MoistureEvaluation> = {}
  ): MoistureEvaluation => ({
    rawAdc: 1950,
    mode: 'agronomic',
    model: 'SEN0308',
    modelName: 'DFRobot SEN0308',
    index: null,
    vwc,
    awPercent: Math.round(((vwc - 12) / (30 - 12)) * 100),
    state: vwc > 30 ? 'OVERWET' : vwc <= 22.8 ? 'DRY' : 'OPTIMAL',
    labelUk: 'Тест',
    colorClass: 'text-red-600',
    badgeBgClass: 'bg-red-50',
    descriptionUk: 'Тест',
    needsWatering: vwc <= 22.8,
    calibrationVerified: true,
    soilThresholds: { pwp: 12, fc: 30, sat: 48 },
    rootDepthCm: 40,
    thresholdVwc: 22.8,
    ...overrides,
  });

  it('matches the exact control case across calculator, forecast, decision, unified text (UA/EN), and sector summary', () => {
    // Control example:
    // VWC = 13.9%, FC = 30%, target = FC (30%), Zr = 40 cm, wetted = 0.5, efficiency = 0.9, area = 1 ha, flow = 20 m³/h
    // Expected:
    // - Local deficit (Net_mm): 64.4 mm
    // - Field net norm (Field_net_mm): 32.2 mm
    // - Gross delivery norm (Gross_mm): 35.78 mm
    // - Recommended norm (Irrigation_m3_ha): 357.8 m³/ha
    // - Total volume (Volume_m3): 357.8 m³
    // - Duration: ~17 h 53 min (17 год 53 хв)
    const cal = makeControlCalibration();
    const evalObj = makeControlEval(13.9);

    const forecastUa = computeIrrigationForecast({
      evaluation: evalObj,
      calibration: cal,
      lang: 'ua',
    });
    const recUa = computeIrrigationRecommendation({
      evaluation: evalObj,
      calibration: cal,
      forecast: forecastUa,
      lang: 'ua',
    });
    const decisionUa = evaluateIrrigationDecision({
      evaluation: evalObj,
      forecast: forecastUa,
      irrigationRecommendation: recUa,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });
    const unifiedTextUa = formatUnifiedRecommendationText(forecastUa, recUa, 'ua');

    const sectorSummaryUa = aggregateSectorIrrigationSummaries(
      [{ sensorKey: 'Датчик 4', label: 'Поле №4', recommendation: recUa }],
      'ua'
    );

    // 1. Exact calculator values
    expect(recUa.status).toBe('ready');
    expect(recUa.localDeficitMm).toBeCloseTo(64.4, 2);
    expect(recUa.netMm).toBeCloseTo(64.4, 2);
    expect(recUa.fieldNetMm).toBeCloseTo(32.2, 2);
    expect(recUa.grossMm).toBeCloseTo(35.78, 2);
    expect(recUa.irrigationM3Ha).toBeCloseTo(357.8, 1);
    expect(recUa.totalVolumeM3).toBeCloseTo(357.8, 1);
    expect(recUa.durationHours).toBeCloseTo(17.89, 2);
    expect(recUa.durationFormattedUk).toBe('17 год 53 хв');

    // 2. Forecast model determines need & date ONLY — never outputs unadjusted 644 m³/ha
    expect(forecastUa.status).toBe('irrigate_now');
    expect(forecastUa.recommendationUk).not.toContain('644');

    // 3. Decision summary uses calculator as single source of truth
    expect(decisionUa.code).toBe('irrigate_now');
    expect(decisionUa.recommendedDoseMm).toBe(recUa.grossMm);
    expect(decisionUa.recommendedDoseM3Ha).toBe(recUa.irrigationM3Ha);
    expect(decisionUa.recommendedDoseM3Ha).not.toBe(644);

    // 4. Unified recommendation text matches calculator exactly (UA & EN)
    expect(unifiedTextUa).toContain('35.78 мм');
    expect(unifiedTextUa).toContain('357.8 м³/га');
    expect(unifiedTextUa).toContain('357.8 м³');
    expect(unifiedTextUa).toContain('17 год 53 хв');
    expect(unifiedTextUa).not.toContain('644');

    const forecastEn = computeIrrigationForecast({
      evaluation: evalObj,
      calibration: cal,
      lang: 'en',
    });
    const recEn = computeIrrigationRecommendation({
      evaluation: evalObj,
      calibration: cal,
      forecast: forecastEn,
      lang: 'en',
    });
    const unifiedTextEn = formatUnifiedRecommendationText(forecastEn, recEn, 'en');
    expect(recEn.durationFormattedUk).toBe('17 h 53 min');
    expect(unifiedTextEn).toContain('35.78 mm');
    expect(unifiedTextEn).toContain('357.8 m³/ha');
    expect(unifiedTextEn).toContain('357.8 m³');
    expect(unifiedTextEn).toContain('17 h 53 min');
    expect(unifiedTextEn).not.toContain('644');

    // 5. Sector summary matches calculator identically
    expect(sectorSummaryUa.sectors).toHaveLength(1);
    expect(sectorSummaryUa.sectors[0].representativeGrossMm).toBeCloseTo(35.78, 2);
    expect(sectorSummaryUa.sectors[0].representativeM3Ha).toBeCloseTo(357.8, 1);
    expect(sectorSummaryUa.sectors[0].recommendedVolumeM3).toBeCloseTo(357.8, 1);
    expect(sectorSummaryUa.sectors[0].durationFormattedUk).toBe('17 год 53 хв');
    expect(sectorSummaryUa.totalFarmVolumeM3).toBeCloseTo(357.8, 1);
  });

  it('computes full-area (solid) wetting with effectiveWettedFactor = 1 and consistent cross-module outputs', () => {
    const cal = makeControlCalibration({
      irrigationSystem: {
        method: 'sprinkler',
        areaHa: 2,
        targetVwcPct: 30,
        efficiency: 0.75,
        vwcCoverageBasis: 'field_average',
        wettedFractionMode: 'manual',
        wettedFraction: 0.5, // Must be ignored for field_average
        flowM3H: 40,
      },
    });
    const evalObj = makeControlEval(13.9);
    const forecast = computeIrrigationForecast({ evaluation: evalObj, calibration: cal, lang: 'ua' });
    const rec = computeIrrigationRecommendation({ evaluation: evalObj, calibration: cal, forecast, lang: 'ua' });
    const decision = evaluateIrrigationDecision({
      evaluation: evalObj,
      forecast,
      irrigationRecommendation: rec,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });

    // Net_mm = 64.4, Field_net_mm = 64.4 (wettedFactor = 1), Gross_mm = 64.4 / 0.75 = 85.87 mm -> 858.7 m³/ha
    expect(rec.effectiveWettedFactor).toBe(1);
    expect(rec.localDeficitMm).toBeCloseTo(64.4, 2);
    expect(rec.fieldNetMm).toBeCloseTo(64.4, 2);
    expect(rec.grossMm).toBeCloseTo(85.87, 2);
    expect(rec.irrigationM3Ha).toBeCloseTo(858.7, 1);
    expect(rec.totalVolumeM3).toBeCloseTo(1717.3, 1);
    expect(decision.recommendedDoseMm).toBe(rec.grossMm);
    expect(decision.recommendedDoseM3Ha).toBe(rec.irrigationM3Ha);
  });

  it('keeps current norm = 0 above threshold and never reports current deficit as future irrigation norm', () => {
    const cal = makeControlCalibration();
    // VWC = 26.0% > resolved FAO-56 threshold (~24.6%), below FC 30%
    // Local deficit = 16 mm, field net = 8 mm, potential gross = 8.89 mm (88.9 m³/ha)
    const evalObj = makeControlEval(26.0, {
      state: 'OPTIMAL',
      needsWatering: false,
      thresholdVwc: 24.6,
    });
    const forecast = computeIrrigationForecast({
      evaluation: evalObj,
      calibration: cal,
      measurementTimestamp: Date.parse('2026-07-01T08:00:00Z'),
      timeZone: 'UTC',
      dailyForecast: [
        { date: '2026-07-01', et0: 6, precipitationSum: 0, precipitationProbabilityMax: 0, tempMax: 30, tempMin: 18, shortwaveRadiationSum: 22 },
        { date: '2026-07-02', et0: 6, precipitationSum: 0, precipitationProbabilityMax: 0, tempMax: 31, tempMin: 19, shortwaveRadiationSum: 22 },
      ],
      hourlyForecast: Array.from({ length: 24 }, (_, idx) => ({
        time: idx === 23 ? '2026-07-02T00:00' : `2026-07-01T${String(idx + 1).padStart(2, '0')}:00`,
        et0: 0.25,
        precipitation: 0,
        precipitationProbability: 0,
      })),
      weatherState: 'fresh',
      lang: 'ua',
    });

    const rec = computeIrrigationRecommendation({
      evaluation: evalObj,
      calibration: cal,
      forecast,
      lang: 'ua',
    });
    const decision = evaluateIrrigationDecision({
      evaluation: evalObj,
      forecast,
      irrigationRecommendation: rec,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });
    const unifiedText = formatUnifiedRecommendationText(forecast, rec, 'ua');

    // Forecast predicts irrigation soon (future), NOT immediate
    expect(forecast.status).toBe('irrigate_soon');
    expect(decision.code).toBe('prepare');

    // Current recommended norm MUST be 0 while potential replenishment is tracked separately
    expect(rec.status).toBe('no_deficit');
    expect(rec.netMm).toBe(0);
    expect(rec.fieldNetMm).toBe(0);
    expect(rec.grossMm).toBe(0);
    expect(rec.irrigationM3Ha).toBe(0);
    expect(rec.localDeficitMm).toBeCloseTo(16, 2);
    expect(rec.potentialNetMm).toBeCloseTo(16, 2);
    expect(rec.potentialFieldNetMm).toBeCloseTo(8, 2);
    expect(rec.potentialGrossMm).toBeCloseTo(8.89, 2);
    expect(rec.potentialIrrigationM3Ha).toBeCloseTo(88.9, 1);

    // Even when forecast triggers 'prepare' (future irrigation), decision & text must NOT output current deficit as future norm
    expect(decision.recommendedDoseMm).toBeNull();
    expect(decision.recommendedDoseM3Ha).toBeNull();
    expect(unifiedText).not.toContain('88.9');
    expect(unifiedText).not.toContain('160');
  });

  it('returns 0 for both current norm and potential replenishment at FC and above FC', () => {
    const cal = makeControlCalibration();
    for (const vwc of [30, 35.5]) {
      const evalObj = makeControlEval(vwc, { state: vwc > 30 ? 'OVERWET' : 'OPTIMAL' });
      const rec = computeIrrigationRecommendation({ evaluation: evalObj, calibration: cal, lang: 'ua' });
      expect(rec.status).toBe('no_deficit');
      expect(rec.localDeficitMm).toBe(0);
      expect(rec.netMm).toBe(0);
      expect(rec.fieldNetMm).toBe(0);
      expect(rec.grossMm).toBe(0);
      expect(rec.irrigationM3Ha).toBe(0);
      expect(rec.potentialGrossMm).toBe(0);
      expect(rec.potentialIrrigationM3Ha).toBe(0);
    }
  });

  it('blocks numeric automatic recommendations for stale/delayed sensor readings', () => {
    const cal = makeControlCalibration();
    const evalObj = makeControlEval(13.9);
    const forecast = computeIrrigationForecast({
      evaluation: evalObj,
      calibration: cal,
      isError: true,
      lang: 'ua',
    });
    const rec = computeIrrigationRecommendation({
      evaluation: evalObj,
      calibration: cal,
      forecast,
      isError: true,
      lang: 'ua',
    });
    const decision = evaluateIrrigationDecision({
      evaluation: evalObj,
      forecast,
      irrigationRecommendation: rec,
      isOffline: false,
      isError: true,
      lang: 'ua',
    });

    expect(rec.status).toBe('unavailable');
    expect(rec.isExactBlocked).toBe(true);
    expect(rec.localDeficitMm).toBeNull();
    expect(rec.netMm).toBeNull();
    expect(rec.fieldNetMm).toBeNull();
    expect(rec.grossMm).toBeNull();
    expect(rec.irrigationM3Ha).toBeNull();
    expect(rec.totalVolumeM3).toBeNull();
    expect(rec.durationHours).toBeNull();
    expect(decision.recommendedDoseMm).toBeNull();
    expect(decision.recommendedDoseM3Ha).toBeNull();
  });

  it('omits total volume when area is missing and omits duration when flow is missing', () => {
    const evalObj = makeControlEval(13.9);

    // 1. Missing area & missing flow
    const noAreaCal = makeControlCalibration({
      irrigationSystem: {
        method: 'drip',
        targetVwcPct: 30,
        efficiency: 0.9,
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFractionMode: 'manual',
        wettedFraction: 0.5,
      },
    });
    const forecast = computeIrrigationForecast({ evaluation: evalObj, calibration: noAreaCal, lang: 'ua' });
    const noAreaRec = computeIrrigationRecommendation({
      evaluation: evalObj,
      calibration: noAreaCal,
      forecast,
      lang: 'ua',
    });
    expect(noAreaRec.grossMm).toBeCloseTo(35.78, 2);
    expect(noAreaRec.irrigationM3Ha).toBeCloseTo(357.8, 1);
    expect(noAreaRec.totalVolumeM3).toBeNull();
    expect(noAreaRec.durationHours).toBeNull();
    expect(noAreaRec.durationFormattedUk).toBeNull();
    const noAreaText = formatUnifiedRecommendationText(forecast, noAreaRec, 'ua');
    expect(noAreaText).toContain('357.8 м³/га');
    expect(noAreaText).not.toContain('загальний об’єм');
    expect(noAreaText).not.toContain('тривалість');

    // 2. Area present, flow missing
    const noFlowCal = makeControlCalibration({
      irrigationSystem: {
        method: 'drip',
        areaHa: 1,
        targetVwcPct: 30,
        efficiency: 0.9,
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFractionMode: 'manual',
        wettedFraction: 0.5,
      },
    });
    const noFlowRec = computeIrrigationRecommendation({
      evaluation: evalObj,
      calibration: noFlowCal,
      forecast,
      lang: 'ua',
    });
    expect(noFlowRec.totalVolumeM3).toBeCloseTo(357.8, 1);
    expect(noFlowRec.durationHours).toBeNull();
    expect(noFlowRec.durationFormattedUk).toBeNull();
    const noFlowText = formatUnifiedRecommendationText(forecast, noFlowRec, 'ua');
    expect(noFlowText).toContain('357.8 м³');
    expect(noFlowText).not.toContain('тривалість');
  });

  it('clearly flags indicative recommendations when calibration is unverified', () => {
    const unverifiedCal = makeControlCalibration({
      agronomicPoints: {
        rawAir: 2800,
        rawPwp: 2200,
        rawFc: 1400,
        rawSat: 1000,
        verified: false,
      },
    });
    const unverifiedEval = makeControlEval(13.9, { calibrationVerified: false });
    const forecast = computeIrrigationForecast({
      evaluation: unverifiedEval,
      calibration: unverifiedCal,
      lang: 'ua',
    });
    const rec = computeIrrigationRecommendation({
      evaluation: unverifiedEval,
      calibration: unverifiedCal,
      forecast,
      lang: 'ua',
    });
    const text = formatUnifiedRecommendationText(forecast, rec, 'ua');

    expect(rec.confidence).toBe('indicative');
    expect(rec.isIndicative).toBe(true);
    expect(rec.irrigationM3Ha).toBeCloseTo(357.8, 1);
    expect(text).toContain('орієнтовна');
    expect(text).toContain('калібрування не підтверджено');
    expect(text).toContain('357.8 м³/га');
  });

  it('aggregates multiple sensors in the same irrigation sector without duplicating volume', () => {
    const sharedSys = {
      sectorId: 'Сектор 4',
      method: 'drip' as const,
      areaHa: 2,
      targetVwcPct: 30,
      efficiency: 0.9,
      vwcCoverageBasis: 'local_wetted_zone' as const,
      wettedFractionMode: 'manual' as const,
      wettedFraction: 0.5,
      flowM3H: 20,
    };
    const calA = makeControlCalibration({ stationId: '4A', irrigationSystem: sharedSys });
    const calB = makeControlCalibration({ stationId: '4B', irrigationSystem: sharedSys });

    // Sensor A: VWC = 13.9% -> gross = 35.78 mm, 357.8 m³/ha
    // Sensor B: VWC = 18.0% -> net = 48 mm, fieldNet = 24 mm, gross = 26.67 mm, 266.7 m³/ha
    // Avg m³/ha = (357.8 + 266.7) / 2 = 312.25 -> 312.3 m³/ha × 2 ha = 624.6 m³ (deduplicated)
    const recA = computeIrrigationRecommendation({ evaluation: makeControlEval(13.9), calibration: calA });
    const recB = computeIrrigationRecommendation({ evaluation: makeControlEval(18.0), calibration: calB });

    const summary = aggregateSectorIrrigationSummaries([
      { sensorKey: 'Датчик 4A', label: 'Сектор 4A', recommendation: recA },
      { sensorKey: 'Датчик 4B', label: 'Сектор 4B', recommendation: recB },
    ]);

    expect(summary.sharedSectorCount).toBe(1);
    expect(summary.sectors).toHaveLength(1);
    expect(summary.sectors[0].representativeM3Ha).toBeCloseTo(312.3, 1);
    expect(summary.sectors[0].recommendedVolumeM3).toBeCloseTo(624.6, 1);
    expect(summary.totalFarmVolumeM3).toBeCloseTo(624.6, 1);
  });

  it('supports user-defined manual norm in relative mode consistently across calculator and decision', () => {
    const relEval: MoistureEvaluation = {
      rawAdc: 1950,
      mode: 'relative',
      model: 'SEN0308',
      modelName: 'DFRobot SEN0308',
      index: 35,
      vwc: null,
      awPercent: null,
      state: 'DRY',
      labelUk: 'Низька вологість',
      colorClass: 'text-red-600',
      badgeBgClass: 'bg-red-50',
      descriptionUk: 'Потребує поливу',
      needsWatering: true,
    };
    const relCal: SensorCalibration = {
      stationId: '9',
      model: 'SEN0308',
      mode: 'relative',
      irrigationSystem: {
        method: 'drip',
        areaHa: 1.5,
        flowM3H: 15,
        manualNormM3Ha: 120,
      },
    };
    const rec = computeIrrigationRecommendation({ evaluation: relEval, calibration: relCal, lang: 'ua' });
    const decision = evaluateIrrigationDecision({
      evaluation: relEval,
      irrigationRecommendation: rec,
      threshold: 50,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });

    expect(rec.status).toBe('manual_norm');
    expect(rec.confidence).toBe('manual');
    expect(rec.confidenceLabelUk).toContain('задана користувачем');
    expect(rec.localDeficitMm).toBeNull();
    expect(rec.netMm).toBeNull();
    expect(rec.fieldNetMm).toBeNull();
    expect(rec.grossMm).toBeNull();
    expect(rec.irrigationM3Ha).toBe(120);
    expect(rec.totalVolumeM3).toBe(180);
    expect(rec.durationHours).toBe(12);
    expect(decision.code).toBe('irrigate_now');
    expect(decision.recommendedDoseMm).toBeNull();
    expect(decision.recommendedDoseM3Ha).toBe(120);
  });
});

