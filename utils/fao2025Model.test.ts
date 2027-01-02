import { describe, expect, it } from 'vitest';
import { SOIL_TYPES, getSoilTypeById } from '../constants/soilTypes';
import {
  FAO_2025_GDD_PROFILES,
  FAO_2025_VEGETABLE_REFERENCES,
  computeCumulativeGddThresholds,
  getFao2025GddProfileById,
  resolveFao2025GddProfile,
} from '../constants/fao2025Reference';
import { getOrchardCropById } from '../constants/orchardCrops';
import {
  accumulateGddHistory,
  calculateDailyGdd,
  compareCurrentVsExperimentalModel,
  computeSoilAdjustedDynamicP,
  evaluateExperimentalFao2025,
  resolveSmoothFao2025Kc,
} from './fao2025Model';
import {
  computeIrrigationForecast,
  resolveStationAgronomics,
} from './waterBalance';
import { computeIrrigationRecommendation } from './irrigationCalculator';
import { extractObservedAndForecastAirTemps, parseOpenMeteoArchiveAirTemps } from '../services/weatherService';
import type {
  DailyAirTempRecord,
  DailyWeatherForecast,
  MoistureEvaluation,
  SensorCalibration,
} from '../types';

const makeAirTempSeries = (
  startIso: string,
  days: number,
  tMax: number,
  tMin: number
): DailyAirTempRecord[] => {
  const [y, m, d] = startIso.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const out: DailyAirTempRecord[] = [];
  for (let i = 0; i < days; i++) {
    const dt = new Date(start);
    dt.setDate(start.getDate() + i);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;
    out.push({ date: iso, tempMax: tMax, tempMin: tMin, source: 'observed' });
  }
  return out;
};

const makeDailyForecast = (
  startIso: string,
  days: number,
  et0 = 5.0,
  tMax = 28,
  tMin = 14
): DailyWeatherForecast[] => {
  const [y, m, d] = startIso.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const out: DailyWeatherForecast[] = [];
  for (let i = 0; i < days; i++) {
    const dt = new Date(start);
    dt.setDate(start.getDate() + i);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;
    out.push({
      date: iso,
      et0,
      precipitationSum: 0,
      precipitationProbabilityMax: 10,
      tempMax: tMax,
      tempMin: tMin,
      shortwaveRadiationSum: 22,
    });
  }
  return out;
};

const makeEvaluation = (vwc: number, awPct: number): MoistureEvaluation => ({
  mode: 'agronomic',
  state: 'OPTIMAL',
  index: awPct,
  vwc,
  awPercent: awPct,
  rawAdc: 420,
  model: 'SEN0308',
  modelName: 'DFRobot SEN0308',
  labelUk: 'Оптимальна волога',
  colorClass: 'text-emerald-600',
  badgeBgClass: 'bg-emerald-100',
  descriptionUk: 'Оптимальна волога',
  needsWatering: false,
});

describe('FAO 56 Rev.1 (2025) — Mandatory Control Examples', () => {
  it('Example 1: p=0.40, sand (K_soil=1.10), ETc=4 mm/day -> p_base=0.44, p_dyn=0.48, AW_thr=52%', () => {
    const res = computeSoilAdjustedDynamicP({
      pStage: 0.4,
      soilTypeId: 'sand',
      dailyEtcMm: 4.0,
    });
    expect(res.kSoil).toBe(1.1);
    expect(res.pBase).toBeCloseTo(0.44, 3);
    expect(res.pDynamic).toBeCloseTo(0.48, 3);
    expect(res.awThresholdPct).toBeCloseTo(52.0, 1);

    // Cross-check inside production resolveStationAgronomics (no double soil adjustment)
    const cal: SensorCalibration = {
      stationId: '1',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'sand',
      agronomicSettings: {
        cropId: 'tomato',
        cultivationType: 'open_field',
        thresholdMode: 'dynamic',
        customP: 0.4,
      },
    };
    const agro = resolveStationAgronomics(cal, undefined, {
      dailyEtcMm: 4.0,
      weatherValid: true,
    });
    expect(agro.soilFactor).toBe(1.1);
    expect(agro.baseP).toBeCloseTo(0.44, 3);
    expect(agro.adjustedP).toBeCloseTo(0.48, 3);
    expect(agro.preIrrigationAwPct).toBeCloseTo(52.0, 1);
  });

  it('Example 2: p=0.40, clay (K_soil=0.90), ETc=4 mm/day -> p_base=0.36, p_dyn=0.40, AW_thr=60%', () => {
    const res = computeSoilAdjustedDynamicP({
      pStage: 0.4,
      soilTypeId: 'clay',
      dailyEtcMm: 4.0,
    });
    expect(res.kSoil).toBe(0.9);
    expect(res.pBase).toBeCloseTo(0.36, 3);
    expect(res.pDynamic).toBeCloseTo(0.4, 3);
    expect(res.awThresholdPct).toBeCloseTo(60.0, 1);

    const cal: SensorCalibration = {
      stationId: '1',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'clay',
      agronomicSettings: {
        cropId: 'tomato',
        cultivationType: 'open_field',
        thresholdMode: 'dynamic',
        customP: 0.4,
      },
    };
    const agro = resolveStationAgronomics(cal, undefined, {
      dailyEtcMm: 4.0,
      weatherValid: true,
    });
    expect(agro.soilFactor).toBe(0.9);
    expect(agro.baseP).toBeCloseTo(0.36, 3);
    expect(agro.adjustedP).toBeCloseTo(0.4, 3);
    expect(agro.preIrrigationAwPct).toBeCloseTo(60.0, 1);
  });

  it('Examples 3–5: Tomato GDD (Tbase=7°C, Tupper=28°C) Eq. 6.23 exact values', () => {
    // Example 3: Tmax=33, Tmin=15 -> Tmean=24 -> GDD=17
    expect(calculateDailyGdd(33, 15, 7, 28)).toBe(17);
    // Example 4: Tmax=40, Tmin=22 -> Tmean=31 -> min(31, 28)-7 = 21
    expect(calculateDailyGdd(40, 22, 7, 28)).toBe(21);
    // Example 5: Tmax=8, Tmin=4 -> Tmean=6 -> GDD=0
    expect(calculateDailyGdd(8, 4, 7, 28)).toBe(0);
    // Missing temps return null (never silently 0)
    expect(calculateDailyGdd(null, 15, 7, 28)).toBeNull();
    expect(calculateDailyGdd(30, undefined, 7, 28)).toBeNull();
  });
});

describe('FAO 56 Rev.1 (2025) — Soil Directory & Reference Integrity', () => {
  it('verifies all 10 soil types retain exact Harvest Smart Irrigation K_soil coefficients', () => {
    const expected: Record<string, number> = {
      sand: 1.1,
      loamy_sand: 1.07,
      sandy_loam: 1.05,
      loam: 1.0,
      silt_loam: 1.0,
      sandy_clay_loam: 0.97,
      clay_loam: 0.95,
      silty_clay_loam: 0.95,
      clay: 0.9,
      peat_mix: 1.0,
    };
    expect(SOIL_TYPES.length).toBe(10);
    Object.entries(expected).forEach(([id, kSoil]) => {
      expect(getSoilTypeById(id).soilFactor).toBe(kSoil);
    });
  });

  it('stores GDD profiles strictly as stage increments, sums sequentially, and distinguishes Table 6.11 vs 6.12', () => {
    const tomatoFresh = getFao2025GddProfileById('tomato_fresh');
    expect(tomatoFresh).not.toBeNull();
    expect(tomatoFresh!.source).toBe('table_6_11_field');
    expect(tomatoFresh!.mappingVerifiedForThreshold).toBe(false);

    const cum = computeCumulativeGddThresholds(tomatoFresh!.stageIncrementsGdd);
    expect(cum.endInitial).toBe(tomatoFresh!.stageIncrementsGdd.initial);
    expect(cum.endDevelopment).toBe(
      tomatoFresh!.stageIncrementsGdd.initial + tomatoFresh!.stageIncrementsGdd.development
    );
    expect(cum.endMidSeason).toBe(
      cum.endDevelopment + tomatoFresh!.stageIncrementsGdd.midSeason
    );
    expect(cum.totalSeason).toBe(
      cum.endMidSeason + tomatoFresh!.stageIncrementsGdd.lateSeason
    );

    const cucumberShort = getFao2025GddProfileById('cucumber_short');
    expect(cucumberShort?.source).toBe('table_6_12_estimated');

    // Unsupported crops must NOT have fabricated GDD profiles
    expect(resolveFao2025GddProfile('watermelon')).toBeNull();
    expect(resolveFao2025GddProfile('celery')).toBeNull();
    expect(resolveFao2025GddProfile('custom_user_crop_123')).toBeNull();
  });

  it('adds informational Table 6.10 thermal parameters to orchards without altering orchard phenology', () => {
    expect(getOrchardCropById('apple').gddTempParams).toEqual({ tBaseC: 4, tUpperC: 35 });
    expect(getOrchardCropById('apricot').gddTempParams).toEqual({ tBaseC: 7, tUpperC: 25 });
    expect(getOrchardCropById('sweet_cherry').gddTempParams).toEqual({ tBaseC: 4.5, tUpperC: 30 });
  });
});

describe('FAO 56 Rev.1 (2025) — Smooth Kc Curve, Thermal Trajectories & Guardrails', () => {
  it('produces continuous trapezoidal Kc without abrupt step jumps across cold, normal, and hot seasons', () => {
    const ref = FAO_2025_VEGETABLE_REFERENCES.find((r) => r.id === 'tomato_fresh')!;
    const profile = getFao2025GddProfileById('tomato_fresh')!;
    const cum = computeCumulativeGddThresholds(profile.stageIncrementsGdd);

    // Sample GDD every 50°C·d across the whole season plus exact totalSeason endpoint
    const kcs: number[] = [];
    for (let g = 0; g < cum.totalSeason; g += 50) {
      const res = resolveSmoothFao2025Kc({
        reference: ref,
        gddProfile: profile,
        observedGdd: g,
        calendarRatio: null,
      });
      kcs.push(res.kc);
    }
    kcs.push(
      resolveSmoothFao2025Kc({
        reference: ref,
        gddProfile: profile,
        observedGdd: cum.totalSeason,
        calendarRatio: null,
      }).kc
    );

    expect(kcs[0]).toBeCloseTo(ref.kcIni, 2);
    expect(Math.max(...kcs)).toBeCloseTo(ref.kcMid, 2);
    expect(kcs[kcs.length - 1]).toBeCloseTo(ref.kcEnd, 2);

    // Verify no abrupt jump > 0.15 per 50 GDD step
    for (let i = 1; i < kcs.length; i++) {
      expect(Math.abs(kcs[i] - kcs[i - 1])).toBeLessThanOrEqual(0.15);
    }

    // Cold vs normal vs hot season on Day 35 after planting (2026-05-01 -> 2026-06-04)
    const refDate = new Date(2026, 5, 4); // June 4, 2026 (35 days from May 1)
    const coldTemps = makeAirTempSeries('2026-05-01', 35, 17, 7); // Tmean=12 -> 5 GDD/d -> 175 GDD
    const normalTemps = makeAirTempSeries('2026-05-01', 35, 25, 13); // Tmean=19 -> 12 GDD/d -> 420 GDD
    const hotTemps = makeAirTempSeries('2026-05-01', 35, 34, 20); // Tmean=27 -> 20 GDD/d -> 700 GDD

    const baseCal: SensorCalibration = {
      stationId: '1',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'loam',
      agronomicSettings: {
        cropId: 'tomato',
        cultivationType: 'open_field',
        plantingDate: '2026-05-01',
        vegetationDays: 120,
        autoStage: true,
        experimentalFao2025Enabled: true,
        stageDeterminationMethod: 'hybrid_gdd',
        kcCurveMode: 'smooth_fao2025',
      },
    };

    const coldEval = evaluateExperimentalFao2025({ calibration: baseCal, observedAirTemps: coldTemps, referenceDate: refDate });
    const normEval = evaluateExperimentalFao2025({ calibration: baseCal, observedAirTemps: normalTemps, referenceDate: refDate });
    const hotEval = evaluateExperimentalFao2025({ calibration: baseCal, observedAirTemps: hotTemps, referenceDate: refDate });

    expect(coldEval.gdd.observedGdd).toBeLessThan(normEval.gdd.observedGdd);
    expect(normEval.gdd.observedGdd).toBeLessThan(hotEval.gdd.observedGdd);
    expect(coldEval.smoothKc!.kc).toBeLessThanOrEqual(normEval.smoothKc!.kc);
    expect(normEval.smoothKc!.kc).toBeLessThanOrEqual(hotEval.smoothKc!.kc);
    expect(normEval.gddIsAuxiliaryOnly).toBe(true);
  });

  it('strictly refuses outdoor air temperature for greenhouses and falls back to calendar unless manual indoor temp is given', () => {
    const outdoorTemps = makeAirTempSeries('2026-04-01', 40, 26, 14);
    const refDate = new Date(2026, 4, 10);

    const ghCalNoIndoor: SensorCalibration = {
      stationId: '2',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'loam',
      agronomicSettings: {
        cropId: 'tomato',
        cultivationType: 'greenhouse',
        plantingDate: '2026-04-01',
        vegetationDays: 120,
        autoStage: true,
        experimentalFao2025Enabled: true,
        stageDeterminationMethod: 'hybrid_gdd',
        kcCurveMode: 'smooth_fao2025',
      },
    };

    const ghEvalNoIndoor = evaluateExperimentalFao2025({
      calibration: ghCalNoIndoor,
      observedAirTemps: outdoorTemps,
      referenceDate: refDate,
    });
    expect(ghEvalNoIndoor.gdd.reliability).toBe('greenhouse_no_indoor_temp');
    expect(ghEvalNoIndoor.gdd.observedGdd).toBe(0);
    expect(ghEvalNoIndoor.fallbackToCalendar).toBe(true);
    expect(ghEvalNoIndoor.smoothKc?.driver).toBe('calendar');

    // When manual indoor air temperature IS explicitly entered (23°C), GDD accumulates
    const ghCalWithIndoor: SensorCalibration = {
      ...ghCalNoIndoor,
      agronomicSettings: {
        ...ghCalNoIndoor.agronomicSettings,
        manualGreenhouseAirTempC: 23,
      },
    };
    const ghEvalWithIndoor = evaluateExperimentalFao2025({
      calibration: ghCalWithIndoor,
      observedAirTemps: outdoorTemps,
      referenceDate: refDate,
    });
    expect(ghEvalWithIndoor.gdd.reliability).toBe('partial');
    expect(ghEvalWithIndoor.gdd.observedGdd).toBeGreaterThan(500);
    expect(ghEvalWithIndoor.smoothKc?.driver).toBe('gdd');
  });

  it('gracefully falls back to calendar when historical weather data is missing or incomplete', () => {
    const refDate = new Date(2026, 5, 10);
    const cal: SensorCalibration = {
      stationId: '3',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'sandy_loam',
      agronomicSettings: {
        cropId: 'pepper',
        cultivationType: 'open_field',
        plantingDate: '2026-05-01',
        vegetationDays: 120,
        autoStage: true,
        experimentalFao2025Enabled: true,
        stageDeterminationMethod: 'hybrid_gdd',
        kcCurveMode: 'smooth_fao2025',
      },
    };

    const noWeather = evaluateExperimentalFao2025({
      calibration: cal,
      observedAirTemps: [],
      referenceDate: refDate,
    });
    expect(noWeather.gdd.reliability).toBe('unavailable');
    expect(noWeather.fallbackToCalendar).toBe(true);
    expect(noWeather.smoothKc?.driver).toBe('calendar');
    expect(noWeather.nextStageDate).not.toBeNull();
  });

  it('strictly separates observed historical GDD from forecast GDD', () => {
    const archive = parseOpenMeteoArchiveAirTemps(
      {
        daily: {
          time: ['2026-05-01', '2026-05-02', '2026-05-03'],
          temperature_2m_max: [25, 27, 29],
          temperature_2m_min: [13, 15, 17],
        },
      },
      '2026-05-01',
      '2026-05-03'
    );
    const forecast = makeDailyForecast('2026-05-03', 4, 5, 30, 18);
    const { observedAirTemps, forecastAirTemps } = extractObservedAndForecastAirTemps(
      archive,
      forecast,
      '2026-05-03'
    );
    expect(observedAirTemps.map((r) => r.date)).toEqual(['2026-05-01', '2026-05-02', '2026-05-03']);
    expect(forecastAirTemps.map((r) => r.date)).toEqual(['2026-05-04', '2026-05-05', '2026-05-06']);

    const acc = accumulateGddHistory({
      startDateIso: '2026-05-01',
      referenceDateIso: '2026-05-03',
      tBaseC: 7,
      tUpperC: 28,
      cultivationType: 'open_field',
      observedAirTemps,
      forecastAirTemps,
    });
    // Day 1: 19-7=12, Day 2: 21-7=14, Day 3: 23-7=16 => observedGdd = 42
    expect(acc.observedGdd).toBe(42);
    // 3 forecast days at (30+18)/2=24 -> 17*3 = 51
    expect(acc.forecastedGdd).toBe(51);
  });

  it('keeps orchards completely isolated even if experimentalFao2025Enabled is true', () => {
    const baseOrchard: SensorCalibration = {
      stationId: '10',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'loam',
      agronomicSettings: {
        cropId: 'apple',
        cultivationType: 'orchard',
        thresholdMode: 'dynamic',
      },
      orchard: {
        manualPhaseId: 'intensive_fruit_fill',
        interRowCover: 'active_ground_cover',
      },
    };
    const expOrchard: SensorCalibration = {
      ...baseOrchard,
      agronomicSettings: {
        ...baseOrchard.agronomicSettings,
        experimentalFao2025Enabled: true,
        kcCurveMode: 'smooth_fao2025',
        stageDeterminationMethod: 'hybrid_gdd',
      },
    };
    const a1 = resolveStationAgronomics(baseOrchard, undefined, { dailyEtcMm: 5, weatherValid: true });
    const a2 = resolveStationAgronomics(expOrchard, undefined, { dailyEtcMm: 5, weatherValid: true });
    expect(a2.kc).toBe(a1.kc);
    expect(a2.baseP).toBe(a1.baseP);
    expect(a2.adjustedP).toBe(a1.adjustedP);
    expect(a2.thresholdVwc).toBe(a1.thresholdVwc);
  });

  it('guarantees manual overrides (customKc, customP, manual threshold) always win and default OFF is bit-for-bit unchanged', () => {
    const refDate = new Date(2026, 5, 10);
    const nowMs = refDate.getTime();
    const daily = makeDailyForecast('2026-06-10', 7, 5.2, 29, 15);
    const evalObj = makeEvaluation(24.0, 68.0);

    const prodCal: SensorCalibration = {
      stationId: '5',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'sandy_loam',
      agronomicSettings: {
        cropId: 'tomato',
        cultivationType: 'open_field',
        plantingDate: '2026-05-01',
        vegetationDays: 120,
        autoStage: true,
        thresholdMode: 'dynamic',
      },
    };

    const offCal: SensorCalibration = {
      ...prodCal,
      agronomicSettings: {
        ...prodCal.agronomicSettings,
        experimentalFao2025Enabled: false,
      },
    };

    const fProd = computeIrrigationForecast({
      evaluation: evalObj,
      calibration: prodCal,
      dailyForecast: daily,
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs,
      nowMs,
    });
    const fOff = computeIrrigationForecast({
      evaluation: evalObj,
      calibration: offCal,
      dailyForecast: daily,
      weatherState: 'fresh',
      weatherUpdatedAt: nowMs,
      nowMs,
    });

    expect(fOff.kc).toBe(fProd.kc);
    expect(fOff.baseP).toBe(fProd.baseP);
    expect(fOff.adjustedP).toBe(fProd.adjustedP);
    expect(fOff.thresholdVwc).toBe(fProd.thresholdVwc);
    expect(fOff.thresholdAwPct).toBe(fProd.thresholdAwPct);
    expect(fOff.dailyEtcToday).toBe(fProd.dailyEtcToday);
    expect(fOff.nextIrrigationDate).toBe(fProd.nextIrrigationDate);
    expect(fOff.experimentalFao2025Active).toBe(false);

    // Manual override test even when experimental mode IS enabled
    const manualOverrideCal: SensorCalibration = {
      ...prodCal,
      agronomicSettings: {
        ...prodCal.agronomicSettings,
        experimentalFao2025Enabled: true,
        kcCurveMode: 'smooth_fao2025',
        customKc: 0.92,
        customP: 0.35,
        thresholdMode: 'manual',
      },
    };
    const agroOverride = resolveStationAgronomics(manualOverrideCal, 75, {
      dailyEtcMm: 6.0,
      weatherValid: true,
      referenceDate: refDate,
    });
    expect(agroOverride.kc).toBe(0.92);
    expect(agroOverride.stageP).toBe(0.35);
    expect(agroOverride.preIrrigationAwPct).toBe(75);
  });
});

describe('FAO 56 Rev.1 (2025) — Side-by-Side Comparison Matrix', () => {
  it('compares current vs experimental model cleanly across tomato, pepper, cucumber, and cabbage scenarios', () => {
    const refDate = new Date(2026, 5, 10); // Day 41 from 2026-05-01
    const nowMs = refDate.getTime();
    const normalObs = makeAirTempSeries('2026-05-01', 41, 26, 14); // 13 GDD/d for tomato (base 7) -> 533 GDD
    const daily = makeDailyForecast('2026-06-10', 7, 5.5, 28, 15);
    const evalObj = makeEvaluation(24.0, 72.0);

    const scenarios: Array<{ cropId: string; soilTypeId: string; vegetationDays: number }> = [
      { cropId: 'tomato', soilTypeId: 'sandy_loam', vegetationDays: 120 },
      { cropId: 'pepper', soilTypeId: 'loam', vegetationDays: 120 },
      { cropId: 'cucumber', soilTypeId: 'clay_loam', vegetationDays: 80 },
      { cropId: 'cabbage', soilTypeId: 'silt_loam', vegetationDays: 100 },
    ];

    scenarios.forEach((sc) => {
      const cal: SensorCalibration = {
        stationId: '1',
        model: 'SEN0308',
        mode: 'agronomic',
        soilTypeId: sc.soilTypeId,
        agronomicSettings: {
          cropId: sc.cropId,
          cultivationType: 'open_field',
          plantingDate: '2026-05-01',
          vegetationDays: sc.vegetationDays,
          autoStage: true,
          thresholdMode: 'dynamic',
          experimentalFao2025Enabled: true,
          stageDeterminationMethod: 'hybrid_gdd',
          kcCurveMode: 'smooth_fao2025',
        },
      };

      const cmp = compareCurrentVsExperimentalModel({
        calibration: cal,
        evaluation: evalObj,
        dailyForecast: daily,
        observedAirTemps: normalObs,
        weatherState: 'fresh',
        referenceDate: refDate,
        computeForecast: (calVar, obs) =>
          computeIrrigationForecast({
            evaluation: evalObj,
            calibration: calVar,
            dailyForecast: daily,
            weatherState: 'fresh',
            weatherUpdatedAt: nowMs,
            nowMs,
            observedAirTemps: obs,
          }),
        computeNorm: (calVar) => {
          const rec = computeIrrigationRecommendation({
            evaluation: evalObj,
            calibration: calVar,
          });
          return { grossMm: rec.grossMm, irrigationM3Ha: rec.irrigationM3Ha };
        },
      });

      // Base p (5-stage Harvest threshold) must never be silently corrupted by GDD
      expect(cmp.experimental.pBase).toBe(cmp.current.pBase);
      // Both models produce valid metrics
      expect(cmp.current.kc).toBeGreaterThan(0.2);
      expect(cmp.experimental.kc).toBeGreaterThan(0.2);
      expect(cmp.current.dailyEtcMm).not.toBeNull();
      expect(cmp.experimental.dailyEtcMm).not.toBeNull();
      expect(cmp.evaluation.gddIsAuxiliaryOnly).toBe(true);
    });
  });
});
