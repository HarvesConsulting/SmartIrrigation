import { describe, expect, it } from 'vitest';
import type {
  DailyWeatherForecast,
  MoistureEvaluation,
  SensorCalibration,
} from '../types';
import {
  DEFAULT_ORCHARD_TARGET_AW_PCT,
  FUTURE_ORCHARD_CROPS,
  ORCHARD_CROPS,
  ORCHARD_FAO56_BASE_P,
  calculateOrchardDensityAndTrees,
  calculateTreeAgeYears,
  getOrchardCropById,
  getOrchardPhasesForCrop,
  interpolateOrchardSeasonalKc,
  isOrchardCropId,
  resolveOrchardPhaseThresholdAw,
  resolveOrchardPhenologyPhase,
} from '../constants/orchardCrops';
import { CROPS_DATABASE, getCropById } from '../constants/crops';
import {
  calculateDynamicFao56Threshold,
  computeIrrigationForecast,
  resolveStationAgronomics,
} from './waterBalance';
import {
  computeIrrigationRecommendation,
  computeMultiLayerOrchardBalance,
  resolveSectorFlowRate,
} from './irrigationCalculator';
import { evaluateMoisture } from './moistureModel';
import { evaluateIrrigationDecision, formatFieldCardHeading } from './irrigationDecision';
import {
  applyQuickSetupToStationConfig,
  buildQuickSetupDraftFromStation,
} from './quickSetupHelper';

const buildOrchardCalibration = (overrides: Partial<SensorCalibration> = {}): SensorCalibration => {
  const base: SensorCalibration = {
    stationId: 'orchard_s1',
    model: 'SEN0308',
    mode: 'agronomic',
    soilTypeId: 'loam',
    customSoilThresholds: { pwp: 15, fc: 30, sat: 46 },
    agronomicPoints: {
      rawPwp: 2600,
      rawFc: 1600,
      rawSat: 1100,
      rawAir: 3100,
      verified: true,
    },
    agronomicSettings: {
      cropId: 'apricot',
      stageId: 'intensive_fruit_fill_s3',
      cultivationType: 'orchard',
      rootDepthCm: 60,
      thresholdMode: 'dynamic',
      autoThreshold: true,
    },
    irrigationSystem: {
      method: 'drip',
      efficiency: 0.9,
      vwcCoverageBasis: 'local_wetted_zone',
      wettedFractionMode: 'manual',
      wettedFraction: 0.35,
      areaHa: 3,
      sectorId: 'S-1',
    },
    orchard: {
      orchardName: 'Південний сад',
      sectorName: 'Сектор А1',
      cultivar: 'Цунамі',
      rootstock: 'Пуміселект',
      plantingYear: 2021,
      isYoungOrchard: false,
      rowSpacingM: 4,
      treeSpacingM: 2,
      interRowCover: 'bare_soil',
      sensorDepthCm: 30,
      sensorRole: 'primary_timing',
      phaseSource: 'manual',
      manualPhaseId: 'intensive_fruit_fill_s3',
      wettedFractionConfirmed: true,
      targetAwPct: 80,
    },
  };

  return {
    ...base,
    ...overrides,
    agronomicSettings: {
      ...base.agronomicSettings,
      ...(overrides.agronomicSettings || {}),
    },
    irrigationSystem: {
      ...base.irrigationSystem,
      ...(overrides.irrigationSystem || {}),
    },
    orchard:
      overrides.orchard === undefined
        ? base.orchard
        : {
            ...base.orchard,
            ...overrides.orchard,
          },
  };
};

const buildEvalForVwc = (
  vwc: number,
  fc = 30,
  pwp = 15,
  thresholdAwPct = 70,
  overrides: Partial<MoistureEvaluation> = {}
): MoistureEvaluation => {
  const awPercent = parseFloat((((vwc - pwp) / (fc - pwp)) * 100).toFixed(2));
  const thresholdVwc = parseFloat((pwp + (thresholdAwPct / 100) * (fc - pwp)).toFixed(1));
  return {
    mode: 'agronomic',
    index: Math.round(awPercent),
    vwc,
    awPercent,
    state: vwc <= thresholdVwc ? 'DRY' : 'OPTIMAL',
    rawAdc: 2100,
    model: 'SEN0308',
    modelName: 'DFRobot SEN0308',
    labelUk: vwc <= thresholdVwc ? 'Потрібен полив' : 'Оптимально',
    colorClass: 'text-emerald-600',
    badgeBgClass: 'bg-emerald-100',
    descriptionUk: 'Test',
    needsWatering: vwc <= thresholdVwc,
    calibrationVerified: true,
    soilThresholds: { pwp, fc, sat: 46 },
    thresholdVwc,
    preIrrigationAwPct: thresholdAwPct,
    cultivationType: 'orchard',
    ...overrides,
  };
};

const sampleWeatherDays: DailyWeatherForecast[] = [
  {
    date: '2026-06-15',
    et0: 5.0,
    precipitationSum: 0,
    precipitationProbabilityMax: 10,
    tempMax: 27,
    tempMin: 14,
    shortwaveRadiationSum: 22,
  },
  {
    date: '2026-06-16',
    et0: 5.2,
    precipitationSum: 0,
    precipitationProbabilityMax: 10,
    tempMax: 28,
    tempMin: 15,
    shortwaveRadiationSum: 23,
  },
  {
    date: '2026-06-17',
    et0: 5.1,
    precipitationSum: 0,
    precipitationProbabilityMax: 5,
    tempMax: 28,
    tempMin: 15,
    shortwaveRadiationSum: 23,
  },
];

describe('Orchard registry, density & backward compatibility', () => {
  it('keeps vegetable CROPS_DATABASE intact while supporting orchard crops via getCropById', () => {
    expect(CROPS_DATABASE.some((c) => c.id === 'apple')).toBe(false);
    expect(CROPS_DATABASE.some((c) => c.id === 'tomato')).toBe(true);

    expect(ORCHARD_CROPS.map((c) => c.id)).toEqual(['apple', 'apricot', 'sweet_cherry']);
    expect(getOrchardCropById('apple').latinName).toBe('Malus domestica');
    expect(getOrchardCropById('apricot').latinName).toBe('Prunus armeniaca');
    expect(getOrchardCropById('sweet_cherry').latinName).toBe('Prunus avium');
    expect(isOrchardCropId('sweet_cherry')).toBe(true);
    expect(isOrchardCropId('tomato')).toBe(false);

    // Future perennial crops extensibility
    expect(FUTURE_ORCHARD_CROPS.map((c) => c.id)).toEqual([
      'pear',
      'plum',
      'peach',
      'walnut',
      'grape',
    ]);

    // Compatibility adapter resolves orchard crop IDs cleanly
    const compatApple = getCropById('apple');
    expect(compatApple.id).toBe('apple');
    expect(compatApple.baseP).toBe(ORCHARD_FAO56_BASE_P);
  });

  it('has 10 phases for apple, 11 for apricot & sweet cherry, and no fruiting stages for young orchards', () => {
    expect(getOrchardPhasesForCrop('apple', false)).toHaveLength(10);
    expect(getOrchardPhasesForCrop('apricot', false)).toHaveLength(11);
    expect(getOrchardPhasesForCrop('sweet_cherry', false)).toHaveLength(11);

    const youngApple = getOrchardPhasesForCrop('apple', true);
    expect(youngApple.length).toBeGreaterThan(0);
    expect(
      youngApple.some((p) => p.id === 'flowering' || p.id === 'fruit_set' || p.id === 'ripening')
    ).toBe(false);
  });

  it('computes planting density, estimated tree count, and prioritizes actual tree count', () => {
    // treesPerHa = 10000 / (4 * 2) = 1250; estimated = 1250 * 3 = 3750
    const est = calculateOrchardDensityAndTrees({
      rowSpacingM: 4,
      treeSpacingM: 2,
      areaHa: 3,
    });
    expect(est.treesPerHa).toBe(1250);
    expect(est.estimatedTreeCount).toBe(3750);
    expect(est.effectiveTreeCount).toBe(3750);
    expect(est.treeCountSource).toBe('estimated');

    // Actual tree count always wins over estimated
    const actual = calculateOrchardDensityAndTrees({
      rowSpacingM: 4,
      treeSpacingM: 2,
      areaHa: 3,
      actualTreeCount: 3620,
    });
    expect(actual.treesPerHa).toBe(1250);
    expect(actual.estimatedTreeCount).toBe(3750);
    expect(actual.effectiveTreeCount).toBe(3620);
    expect(actual.treeCountSource).toBe('actual');

    // Tree age from planting year
    expect(calculateTreeAgeYears(2020, new Date('2026-06-01'))).toBe(6);
    expect(calculateTreeAgeYears(undefined)).toBeNull();
  });

  it('does not alter existing open-field or greenhouse vegetable calculations', () => {
    const tomatoFieldCal: SensorCalibration = {
      stationId: 'veg_1',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'loam',
      agronomicPoints: { rawPwp: 2600, rawFc: 1600, rawSat: 1100, verified: true },
      agronomicSettings: {
        cropId: 'tomato',
        stageId: 'fruiting',
        cultivationType: 'open_field',
        thresholdMode: 'static',
      },
      irrigationSystem: {
        method: 'drip',
        efficiency: 0.9,
        wettedFraction: 0.5,
        vwcCoverageBasis: 'local_wetted_zone',
        areaHa: 2,
      },
    };
    const agro = resolveStationAgronomics(tomatoFieldCal);
    expect(agro.cultivationType).toBe('open_field');
    expect(agro.cropId).toBe('tomato');
    expect(agro.orchardCropId).toBeUndefined();

    const greenhouseCal: SensorCalibration = {
      ...tomatoFieldCal,
      agronomicSettings: {
        ...tomatoFieldCal.agronomicSettings,
        cultivationType: 'greenhouse',
      },
    };
    const ghAgro = resolveStationAgronomics(greenhouseCal);
    expect(ghAgro.cultivationType).toBe('greenhouse');
    expect(ghAgro.orchardCropId).toBeUndefined();
  });
});

describe('Orchard phenology, seasonal Kc curve & capped FAO-56 threshold', () => {
  it('gives manual phase selection priority over calendar dates', () => {
    const res = resolveOrchardPhenologyPhase({
      cropId: 'apple',
      orchard: {
        phaseSource: 'manual',
        manualPhaseId: 'flowering',
        phenologyDates: {
          budbreakDate: '2026-03-25',
          floweringDate: '2026-04-20',
          fruitFillDate: '2026-07-01',
        },
      },
      referenceDate: new Date('2026-07-15'),
    });
    expect(res.phaseSource).toBe('manual');
    expect(res.phase.id).toBe('flowering');
  });

  it('continues calendar phenology past harvest into early & late post-harvest', () => {
    const dates = {
      budbreakDate: '2026-03-20',
      floweringDate: '2026-04-10',
      fruitSetDate: '2026-04-25',
      fruitGrowthDate: '2026-05-05',
      pitHardeningDate: '2026-05-20',
      fruitFillDate: '2026-06-05',
      ripeningDate: '2026-06-20',
      harvestDate: '2026-07-01',
      latePostharvestDate: '2026-08-20',
      leafFallDate: '2026-10-20',
      dormancyDate: '2026-11-15',
    };

    const earlyPost = resolveOrchardPhenologyPhase({
      cropId: 'apricot',
      orchard: { phaseSource: 'calendar', phenologyDates: dates },
      referenceDate: new Date('2026-07-15'),
    });
    expect(earlyPost.phaseSource).toBe('calendar');
    expect(earlyPost.phase.id).toBe('early_postharvest');
    expect(earlyPost.isPostHarvest).toBe(true);
    expect(earlyPost.isDormancy).toBe(false);

    const latePost = resolveOrchardPhenologyPhase({
      cropId: 'apricot',
      orchard: { phaseSource: 'calendar', phenologyDates: dates },
      referenceDate: new Date('2026-09-05'),
    });
    expect(latePost.phase.id).toBe('late_postharvest');
    expect(latePost.isPostHarvest).toBe(true);
  });

  it('picks the higher (more conservative) AW% threshold when flower bud differentiation overlaps', () => {
    // Sweet cherry early_postharvest has 60% AW; overlapping flower bud differentiation (65%) must raise to 65%
    const raised = resolveOrchardPhaseThresholdAw({
      cropId: 'sweet_cherry',
      phaseId: 'early_postharvest',
      flowerBudDifferentiationActive: true,
    });
    expect(raised.primaryPhaseAwPct).toBe(60);
    expect(raised.flowerBudAwPct).toBe(65);
    expect(raised.thresholdAwPct).toBe(65);
    expect(raised.appliedHigherOverlap).toBe(true);

    // Apricot early_postharvest already has 70% AW -> stays 70% (higher of 70% and 65%)
    const keptHigher = resolveOrchardPhaseThresholdAw({
      cropId: 'apricot',
      phaseId: 'early_postharvest',
      flowerBudDifferentiationActive: true,
    });
    expect(keptHigher.thresholdAwPct).toBe(70);
    expect(keptHigher.appliedHigherOverlap).toBe(false);
  });

  it('computes distinct bare-soil vs active-ground-cover Kc and flags unconfirmed young orchard Kc', () => {
    const bare = interpolateOrchardSeasonalKc({
      cropId: 'apple',
      phaseId: 'intensive_fruit_fill',
      interRowCover: 'bare_soil',
    });
    const cover = interpolateOrchardSeasonalKc({
      cropId: 'apple',
      phaseId: 'intensive_fruit_fill',
      interRowCover: 'active_ground_cover',
    });
    expect(bare.kc).toBe(0.95);
    expect(cover.kc).toBe(1.2);
    expect(bare.youngOrchardKcNeedsConfirmation).toBe(false);

    // Post-harvest retains smooth canopy Kc (not suddenly dropped to 0 on harvest)
    const earlyPostKc = interpolateOrchardSeasonalKc({
      cropId: 'sweet_cherry',
      phaseId: 'early_postharvest',
      interRowCover: 'bare_soil',
    });
    expect(earlyPostKc.kc).toBeGreaterThan(0.7);
    expect(earlyPostKc.kc).toBeLessThan(0.95);

    // Young orchard: scales by canopy cover % and requires confirmation (never silently uses mature Kc)
    const youngUnconfirmed = interpolateOrchardSeasonalKc({
      cropId: 'apple',
      phaseId: 'active_shoot_growth',
      orchard: {
        isYoungOrchard: true,
        canopyCoverPct: 25,
        interRowCover: 'bare_soil',
        youngOrchardKcConfirmed: false,
      },
    });
    expect(youngUnconfirmed.youngOrchardKcNeedsConfirmation).toBe(true);
    expect(youngUnconfirmed.kc).toBeLessThan(youngUnconfirmed.matureReferenceKc);

    const youngConfirmed = interpolateOrchardSeasonalKc({
      cropId: 'apple',
      phaseId: 'active_shoot_growth',
      orchard: {
        isYoungOrchard: true,
        canopyCoverPct: 25,
        interRowCover: 'bare_soil',
        youngOrchardKcConfirmed: true,
      },
    });
    expect(youngConfirmed.youngOrchardKcNeedsConfirmation).toBe(false);
  });

  it('caps dynamic FAO-56 threshold by active orchard phase threshold (never deeper depletion)', () => {
    // Phase threshold = 70% AW -> phaseP = 0.30. FAO-56 base p = 0.50.
    // Low ETc = 2 mm/day -> p_FAO = 0.50 + 0.04*(5 - 2) = 0.62 -> MUST be capped at phaseP = 0.30 (70% AW)!
    const lowEtc = calculateDynamicFao56Threshold({
      pBase: 0.3,
      fao56BaseP: 0.5,
      soilThresholds: { pwp: 15, fc: 30 },
      thresholdMode: 'dynamic',
      dailyEtcMm: 2.0,
      weatherValid: true,
      cultivationType: 'orchard',
    });
    expect(lowEtc.adjustedP).toBe(0.3);
    expect(lowEtc.thresholdAwPct).toBe(70);

    // Very high ETc = 12 mm/day -> p_FAO = 0.50 + 0.04*(5 - 12) = 0.22 < 0.30 -> tightens threshold to 78% AW!
    const highEtc = calculateDynamicFao56Threshold({
      pBase: 0.3,
      fao56BaseP: 0.5,
      soilThresholds: { pwp: 15, fc: 30 },
      thresholdMode: 'dynamic',
      dailyEtcMm: 12.0,
      weatherValid: true,
      cultivationType: 'orchard',
    });
    expect(highEtc.adjustedP).toBe(0.22);
    expect(highEtc.thresholdAwPct).toBe(78);
  });
});

describe('Control example exact verification & orchard drip hydraulic engine', () => {
  it('matches the exact control example: FC=30, PWP=15, VWC=23, target=27, Zr=60, fw=0.35, eff=0.90', () => {
    const cal = buildOrchardCalibration({
      customSoilThresholds: { pwp: 15, fc: 30, sat: 46 },
      agronomicSettings: {
        cropId: 'apricot',
        stageId: 'intensive_fruit_fill_s3',
        cultivationType: 'orchard',
        rootDepthCm: 60,
        thresholdMode: 'static',
      },
      irrigationSystem: {
        method: 'drip',
        efficiency: 0.9,
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFractionMode: 'manual',
        wettedFraction: 0.35,
        targetVwcPct: 27, // 80% AW
        areaHa: 3,
        flowM3H: 28,
      },
      orchard: {
        rowSpacingM: 4,
        treeSpacingM: 2,
        wettedFractionConfirmed: true,
        targetAwPct: 80,
        manualPhaseId: 'intensive_fruit_fill_s3',
      },
    });

    const evalObj = buildEvalForVwc(23, 30, 15, 70);
    // AW = (23 - 15) / (30 - 15) * 100 = 53.33%
    expect(evalObj.awPercent).toBeCloseTo(53.33, 2);

    const rec = computeIrrigationRecommendation({
      evaluation: evalObj,
      calibration: cal,
      lang: 'ua',
    });

    expect(rec.status).toBe('ready');
    expect(rec.isOrchard).toBe(true);
    expect(rec.targetVwc).toBe(27);
    // D_local = (27 - 23) / 100 * 600 = 24 mm
    expect(rec.localDeficitMm).toBe(24);
    expect(rec.netMm).toBe(24);
    // D_net = 24 * 0.35 = 8.4 mm
    expect(rec.fieldNetMm).toBe(8.4);
    // D_gross = 8.4 / 0.90 = 9.3333 -> 9.33 mm
    expect(rec.grossMm).toBe(9.33);
    // Norm = 9.3333 * 10 = 93.33 m³/ha
    expect(rec.irrigationM3Ha).toBe(93.33);
    // Total volume for 3 ha = 93.3333 * 3 = 280.0 m³
    expect(rec.totalVolumeM3).toBe(280);
    // Duration = 280 / 28 = 10 h
    expect(rec.durationHours).toBe(10);
    // 1250 trees/ha * 3 ha = 3750 trees -> 280,000 L / 3750 = 74.67 L/tree
    expect(rec.treesPerHa).toBe(1250);
    expect(rec.treeCount).toBe(3750);
    expect(rec.litersPerTree).toBe(74.67);
  });

  it('uses default orchard targetAwPct (85%) when targetVwcPct is not explicitly set and never applies fw twice in field_average mode', () => {
    const cal = buildOrchardCalibration({
      irrigationSystem: {
        method: 'drip',
        efficiency: 0.9,
        vwcCoverageBasis: 'field_average',
        wettedFraction: 0.35,
        areaHa: 2,
      },
      orchard: {
        rowSpacingM: 4,
        treeSpacingM: 2,
        wettedFractionConfirmed: true,
        targetAwPct: undefined,
        manualPhaseId: 'intensive_fruit_fill_s3',
      },
    });
    const rec = computeIrrigationRecommendation({
      evaluation: buildEvalForVwc(23, 30, 15, 70),
      calibration: cal,
      lang: 'ua',
    });
    expect(rec.status).toBe('ready');
    expect(rec.targetAwPct).toBe(DEFAULT_ORCHARD_TARGET_AW_PCT);
    // 85% AW on PWP=15, FC=30 => targetVwc = 15 + 0.85 * 15 = 27.75
    expect(rec.targetVwc).toBe(27.75);
    // In field_average mode, effectiveWettedFactor = 1.0 (fw is NOT applied)
    expect(rec.effectiveWettedFactor).toBe(1);
    expect(rec.fieldNetMm).toBe(rec.netMm);
  });

  it('enforces flow rate priority: measured > orchard_emitters > orchard_dripline > missing', () => {
    const orchard = {
      rowSpacingM: 4,
      treeSpacingM: 2,
      emittersPerTree: 2,
      emitterFlowLh: 2.0,
      dripLinesPerRow: 2,
      dripLineFlowLhm: 1.6,
    };

    // 1. Measured always wins
    const measured = resolveSectorFlowRate(
      { method: 'drip', areaHa: 2, flowM3H: 18.5 },
      'drip',
      orchard,
      2500
    );
    expect(measured.flowSource).toBe('measured');
    expect(measured.flowM3H).toBe(18.5);

    // 2. Orchard emitters per tree: 2500 * 2 * 2 / 1000 = 10 m³/h
    const emitters = resolveSectorFlowRate(
      { method: 'drip', areaHa: 2 },
      'drip',
      orchard,
      2500
    );
    expect(emitters.flowSource).toBe('orchard_emitters');
    expect(emitters.flowM3H).toBe(10);

    // 3. Orchard drip line: 2 lines * (10000/4) m/ha * 2 ha * 1.6 L/h/m / 1000 = 16 m³/h
    const dripline = resolveSectorFlowRate(
      { method: 'drip', areaHa: 2 },
      'drip',
      { rowSpacingM: 4, dripLinesPerRow: 2, dripLineFlowLhm: 1.6 },
      null
    );
    expect(dripline.flowSource).toBe('orchard_dripline');
    expect(dripline.flowM3H).toBe(16);

    // 4. Missing when zero/unset
    const missing = resolveSectorFlowRate(
      { method: 'drip', areaHa: 2, flowM3H: 0 },
      'drip',
      {},
      null
    );
    expect(missing.flowSource).toBe('missing');
    expect(missing.flowM3H).toBeNull();
  });
});

describe('Orchard safety guards, dormancy, frozen soil & multi-layer balance', () => {
  it('blocks irrigation norm with clarification message when orchard fw is missing or unconfirmed', () => {
    const unconfirmedCal = buildOrchardCalibration({
      irrigationSystem: {
        method: 'drip',
        efficiency: 0.9,
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFraction: undefined,
      },
      orchard: {
        wettedFractionConfirmed: false,
        manualPhaseId: 'intensive_fruit_fill_s3',
      },
    });
    const rec = computeIrrigationRecommendation({
      evaluation: buildEvalForVwc(22, 30, 15, 70),
      calibration: unconfirmedCal,
      lang: 'ua',
    });
    expect(rec.status).toBe('unavailable');
    expect(rec.needsIrrigationParamsClarification).toBe(true);
    expect(rec.reasonUk).toContain('Потрібне уточнення параметрів зрошення');
    expect(rec.grossMm).toBeNull();
  });

  it('suppresses irrigation during winter dormancy and frozen soil (<= 0°C)', () => {
    const dormancyCal = buildOrchardCalibration({
      orchard: {
        phaseSource: 'manual',
        manualPhaseId: 'dormancy',
        wettedFractionConfirmed: true,
      },
    });
    const dormancyEval = evaluateMoisture(2100, dormancyCal);
    expect(dormancyEval.isDormancy).toBe(true);
    expect(dormancyEval.needsWatering).toBe(false);

    const dormancyForecast = computeIrrigationForecast({
      evaluation: dormancyEval,
      calibration: dormancyCal,
      dailyForecast: sampleWeatherDays,
      weatherState: 'fresh',
      sensorTempC: 4,
      lang: 'ua',
    });
    expect(dormancyForecast.isDormancy).toBe(true);
    expect(dormancyForecast.status).toBe('ok');

    const dormancyRec = computeIrrigationRecommendation({
      evaluation: dormancyEval,
      calibration: dormancyCal,
      forecast: dormancyForecast,
      lang: 'ua',
    });
    expect(dormancyRec.status).toBe('no_deficit');
    expect(dormancyRec.grossMm).toBe(0);

    const dormancyDecision = evaluateIrrigationDecision({
      evaluation: dormancyEval,
      forecast: dormancyForecast,
      irrigationRecommendation: dormancyRec,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });
    expect(dormancyDecision.code).toBe('no_irrigation');
    expect(dormancyDecision.isDormancy).toBe(true);

    // Active spring/summer phase with frozen soil (<= 0°C)
    const activeCal = buildOrchardCalibration({
      orchard: {
        phaseSource: 'manual',
        manualPhaseId: 'budbreak',
        wettedFractionConfirmed: true,
      },
    });
    const activeEval = buildEvalForVwc(21, 30, 15, 60);
    const frozenForecast = computeIrrigationForecast({
      evaluation: activeEval,
      calibration: activeCal,
      dailyForecast: sampleWeatherDays,
      weatherState: 'fresh',
      sensorTempC: -0.5,
      lang: 'ua',
    });
    expect(frozenForecast.isFrozenSoil).toBe(true);

    const frozenRec = computeIrrigationRecommendation({
      evaluation: activeEval,
      calibration: activeCal,
      forecast: frozenForecast,
      lang: 'ua',
    });
    expect(frozenRec.grossMm).toBe(0);

    const frozenDecision = evaluateIrrigationDecision({
      evaluation: activeEval,
      forecast: frozenForecast,
      irrigationRecommendation: frozenRec,
      isOffline: false,
      isError: false,
      lang: 'ua',
    });
    expect(frozenDecision.code).toBe('no_irrigation');
    expect(frozenDecision.isFrozenSoil).toBe(true);
  });

  it('handles offline/stale telemetry and invalid calibration safely', () => {
    const cal = buildOrchardCalibration();
    const evalObj = buildEvalForVwc(22, 30, 15, 70);

    const offlineRec = computeIrrigationRecommendation({
      evaluation: evalObj,
      calibration: cal,
      isOffline: true,
      lang: 'ua',
    });
    expect(offlineRec.status).toBe('unavailable');
    expect(offlineRec.grossMm).toBeNull();

    const invalidCal = buildOrchardCalibration({
      customSoilThresholds: { pwp: 32, fc: 28, sat: 46 },
    });
    const invalidRec = computeIrrigationRecommendation({
      evaluation: buildEvalForVwc(25, 28, 32, 70),
      calibration: invalidCal,
      lang: 'ua',
    });
    expect(invalidRec.status).toBe('unavailable');
    expect(invalidRec.isExactBlocked).toBe(true);
  });

  it('computes multi-layer orchard water balance for 2+ depth sensors and detects deep percolation', () => {
    const balance = computeMultiLayerOrchardBalance([
      {
        sensorKey: 'S1_30',
        depthCm: 30,
        thicknessCm: 40,
        fc: 30,
        pwp: 15,
        vwc: 24, // 60% AW -> TAW=60mm, AW=36mm, def=24mm
        role: 'primary_timing',
      },
      {
        sensorKey: 'S1_70',
        depthCm: 70,
        thicknessCm: 30,
        fc: 30,
        pwp: 15,
        vwc: 32, // Above FC -> deep percolation!
        role: 'deep_percolation',
      },
    ]);
    expect(balance.layerCount).toBe(2);
    expect(balance.totalThicknessCm).toBe(70);
    expect(balance.totalTawMm).toBe(105);
    expect(balance.totalAvailableWaterMm).toBe(81);
    expect(balance.weightedAwPct).toBeCloseTo(77.14, 1);
    expect(balance.deepPercolationDetected).toBe(true);
  });

  it('formats orchard field cards and preserves unconfirmed fw across Quick Setup round-trip', () => {
    const cal = buildOrchardCalibration();
    const heading = formatFieldCardHeading({
      sensor: 'Sensor 1',
      customLabel: 'Сектор А1',
      calibration: cal,
      lang: 'ua',
    });
    expect(heading.primaryTitle).toContain('Південний сад');
    expect(heading.primaryTitle).toContain('Абрикос');

    // Quick Setup must NOT silently invent fw = 0.5 for orchards
    const draft = buildQuickSetupDraftFromStation({
      sensorKey: 'Orchard_New',
      calibration: undefined,
      label: undefined,
      enterpriseLocation: { lat: 50.45, lon: 30.52, label: 'Київ' },
      isNewUnconfigured: true,
    });
    draft.cultivationType = 'orchard';
    draft.cropId = 'sweet_cherry';
    draft.soilChoice = 'loam';
    draft.interpretationMode = 'agronomic';
    draft.fieldAreaHa = '2.5';
    draft.orchard = {
      orchardName: 'Черешневий сад',
      rowSpacingM: 4.5,
      treeSpacingM: 2.5,
      interRowCover: 'active_ground_cover',
    };
    draft.orchardWettedFraction = undefined;
    draft.orchardWettedFractionConfirmed = false;

    const applied = applyQuickSetupToStationConfig(draft, {
      selectedSensors: [],
      sensorLabels: {},
      preIrrigationThresholds: {},
      sensorCalibrations: {},
    });
    const savedCal = applied.sensorCalibrations['Orchard_New'];
    expect(savedCal.agronomicSettings?.cultivationType).toBe('orchard');
    expect(savedCal.agronomicSettings?.cropId).toBe('sweet_cherry');
    expect(savedCal.irrigationSystem?.wettedFraction).toBeUndefined();
    expect(savedCal.orchard?.wettedFractionConfirmed).toBe(false);
  });
});
