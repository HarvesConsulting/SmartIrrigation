import {
  MoistureState,
  SensorModel,
  MoistureEvaluation,
  SensorCalibration,
  AgronomicCalibrationPoints,
  SoilThresholds,
} from '../types';
import {
  calculateAvailableWaterPct,
  calculateThresholdVwc,
  DEFAULT_SOIL_TYPE_ID,
} from '../constants/soilTypes';
import {
  resolveStationAgronomics,
  calculateWaterReserveMm,
  type DynamicThresholdContext,
} from './waterBalance';
import {
  SEN0308_EXPERIMENTAL_DEFAULT_AIR,
  interpolateSen0308ExperimentalVwc,
  shouldUseSen0308ExperimentalTable,
} from '../constants/sen0308CalibrationTable';

export interface SensorCharacteristic {
  model: SensorModel;
  displayName: string;
  outOfRangeHigh: number;
  airMax: number;
  airMin: number;
  dryMax: number;
  dryMin: number;
  wiltingMax: number;
  wiltingMin: number;
  optimalMax: number;
  optimalMin: number;
  overwetMax: number;
  overwetMin: number;
  outOfRangeLow: number;
}

export const SENSOR_CHARACTERISTICS: Record<SensorModel, SensorCharacteristic> = {
  'V1.2': {
    model: 'V1.2',
    displayName: 'Capacitive V1.6.1',
    outOfRangeHigh: 4096,
    airMax: 4096,
    airMin: 2500,
    dryMax: 2500,
    dryMin: 1300,
    wiltingMax: 1300,
    wiltingMin: 1200,
    optimalMax: 1200,
    optimalMin: 900,
    overwetMax: 900,
    overwetMin: 0,
    outOfRangeLow: 0,
  },
  'SEN0308': {
    model: 'SEN0308',
    displayName: 'DFRobot SEN0308',
    outOfRangeHigh: 4096,
    airMax: 4096,
    airMin: 3000,
    dryMax: 3000,
    dryMin: 1000,
    wiltingMax: 1000,
    wiltingMin: 900,
    optimalMax: 900,
    optimalMin: 600,
    overwetMax: 600,
    overwetMin: 0,
    outOfRangeLow: 0,
  },
};

export const UNIFIED_ZONES = {
  dry: { min: 0, max: 25, name: 'Сухо', label: 'СУХО', color: '#fecaca', stroke: '#dc2626' },
  wilting: { min: 25, max: 50, name: "Зона в'янення", label: "В'ЯНЕННЯ", color: '#fde68a', stroke: '#d97706' },
  optimal: { min: 50, max: 80, name: 'Оптимум', label: 'ОПТИМУМ', color: '#bbf7d0', stroke: '#16a34a' },
  overwet: { min: 80, max: 100, name: 'Перезволоження', label: 'ПЕРЕЗВОЛ.', color: '#93c5fd', stroke: '#2563eb' },
};

/**
 * Extracts explicit station ID from sensor column name (e.g. "Датчик вологості №3" -> "3").
 */
export const extractStationId = (sensorKey: string): string => {
  const match = sensorKey.match(/№\s*([a-zA-Z0-9_-]+)/i) || sensorKey.match(/(\d+)/);
  return match ? match[1] : sensorKey.trim();
};

/**
 * Returns the explicit sensor model stored for a station.
 * Does NOT infer hardware model from digits inside the sensor name.
 */
export const getSensorModel = (calibration?: SensorCalibration): SensorModel => {
  return calibration?.model || 'SEN0308';
};

export const getDefaultDryWetAdc = (
  model: SensorModel
): { airAdc: number; dryAdc: number; wetAdc: number } => {
  const char = SENSOR_CHARACTERISTICS[model] || SENSOR_CHARACTERISTICS['SEN0308'];
  return {
    airAdc: char.airMin,
    dryAdc: char.dryMax,
    wetAdc: char.overwetMax,
  };
};

/**
 * Reference starting RAW ADC points for agronomic calibration wizard.
 * Users should replace these with verified gravimetric / field measurements for each station.
 */
export const getSuggestedAgronomicPoints = (model: SensorModel): AgronomicCalibrationPoints => {
  if (model === 'V1.2') {
    return {
      useExperimentalCurve: false,
      rawAir: 2500,
      rawPwp: 1100,
      rawFc: 900,
      rawSat: 750,
      verified: false,
    };
  }
  return {
    useExperimentalCurve: true,
    rawAir: SEN0308_EXPERIMENTAL_DEFAULT_AIR,
    rawPwp: 850,
    rawFc: 0,
    rawSat: 0,
    verified: false,
  };
};

/**
 * Explicit initial station registry for the default enterprise (stored by station key/ID).
 */
export const DEFAULT_ENTERPRISE_STATION_CALIBRATIONS: Record<string, SensorCalibration> = {
  'Датчик вологості №1': {
    stationId: '1',
    model: 'SEN0308',
    mode: 'relative',
    soilTypeId: DEFAULT_SOIL_TYPE_ID,
    allowableDepletionPct: 30,
  },
  'Датчик вологості №3': {
    stationId: '3',
    model: 'V1.2',
    mode: 'relative',
    soilTypeId: DEFAULT_SOIL_TYPE_ID,
    allowableDepletionPct: 30,
  },
  'Датчик вологості №4': {
    stationId: '4',
    model: 'SEN0308',
    mode: 'relative',
    soilTypeId: DEFAULT_SOIL_TYPE_ID,
    allowableDepletionPct: 30,
  },
  'Датчик вологості №5': {
    stationId: '5',
    model: 'SEN0308',
    mode: 'relative',
    soilTypeId: DEFAULT_SOIL_TYPE_ID,
    allowableDepletionPct: 30,
  },
};

export const createDefaultStationCalibration = (sensorKey: string, isDefaultEnterprise = false): SensorCalibration => {
  if (isDefaultEnterprise && DEFAULT_ENTERPRISE_STATION_CALIBRATIONS[sensorKey]) {
    return { ...DEFAULT_ENTERPRISE_STATION_CALIBRATIONS[sensorKey] };
  }
  return {
    stationId: extractStationId(sensorKey),
    model: 'SEN0308',
    mode: 'relative',
    soilTypeId: DEFAULT_SOIL_TYPE_ID,
    allowableDepletionPct: 30,
  };
};

// ============================================================================
// LEVEL 1: SENSOR LAYER — RAW ADC -> VWC (%)
// ============================================================================

export interface SensorVwcResult {
  vwc: number | null;
  isAir: boolean;
  isOutOfRange: boolean;
}

/**
 * Level 1: Converts station RAW ADC into estimated Volumetric Water Content (% VWC)
 * using piecewise linear 3-point soil calibration (RAW PWP, RAW FC, RAW SAT).
 */
export const convertRawAdcToVwc = (
  rawAdc: number,
  points: AgronomicCalibrationPoints,
  soil: Pick<SoilThresholds, 'pwp' | 'fc' | 'sat'>
): SensorVwcResult => {
  const { rawPwp, rawFc, rawSat, rawAir } = points;

  if (
    rawAdc < 0 ||
    rawAdc > 4096 ||
    rawPwp === undefined ||
    rawFc === undefined ||
    isNaN(rawPwp) ||
    isNaN(rawFc) ||
    rawPwp === rawFc
  ) {
    return { vwc: null, isAir: false, isOutOfRange: true };
  }

  const isCapacitive = rawPwp > rawFc; // High ADC = dry, Low ADC = wet

  // Check optional air threshold (lost contact with soil)
  if (rawAir !== undefined && !isNaN(rawAir)) {
    const inAir = isCapacitive ? rawAdc >= rawAir : rawAdc <= rawAir;
    if (inAir) {
      return { vwc: null, isAir: true, isOutOfRange: false };
    }
  }

  const isWetterThanFc = isCapacitive ? rawAdc < rawFc : rawAdc > rawFc;
  let vwc: number;

  if (isWetterThanFc) {
    const hasValidSat =
      rawSat !== undefined &&
      !isNaN(rawSat) &&
      rawSat !== rawFc &&
      (isCapacitive ? rawSat < rawFc : rawSat > rawFc);

    if (hasValidSat && rawSat !== undefined) {
      // Interpolate between Field Capacity (FC) and Saturation (SAT)
      const ratio = (rawFc - rawAdc) / (rawFc - rawSat);
      vwc = soil.fc + ratio * (soil.sat - soil.fc);
    } else {
      // Extrapolate smoothly with PWP->FC slope if RAW SAT is not set
      const ratio = (rawPwp - rawAdc) / (rawPwp - rawFc);
      vwc = soil.pwp + ratio * (soil.fc - soil.pwp);
    }
  } else {
    // At or drier than FC: interpolate between PWP and FC (and smoothly below PWP down to 0%)
    const ratio = (rawPwp - rawAdc) / (rawPwp - rawFc);
    vwc = soil.pwp + ratio * (soil.fc - soil.pwp);
  }

  // Keep physical VWC within 0..soil.sat (soil water content cannot exceed total pore space SAT)
  const maxVwc = soil.sat > 0 ? Math.min(100, soil.sat) : 100;
  const clampedVwc = parseFloat(Math.max(0, Math.min(maxVwc, vwc)).toFixed(1));
  return { vwc: clampedVwc, isAir: false, isOutOfRange: false };
};

// ============================================================================
// LEVEL 2: SOIL LAYER — VWC (%) + Soil (SAT/FC/PWP) -> Available Water (AW%)
// ============================================================================

export interface SoilWaterResult {
  vwc: number;
  awPercent: number; // Unclamped above 100% for drainage/saturation diagnostics
  satAwPercent: number;
  aboveFc: boolean;
  atSaturation: boolean;
}

export const evaluateSoilWater = (
  vwc: number,
  soil: Pick<SoilThresholds, 'pwp' | 'fc' | 'sat'>
): SoilWaterResult => {
  const awPercent = calculateAvailableWaterPct(vwc, soil);
  const satAwPercent = calculateAvailableWaterPct(soil.sat, soil);
  const aboveFc = vwc > soil.fc;
  const satMargin = Math.max(0.5, (soil.sat - soil.fc) * 0.15);
  const atSaturation = vwc >= soil.sat - satMargin;

  return {
    vwc,
    awPercent,
    satAwPercent,
    aboveFc,
    atSaturation,
  };
};

// ============================================================================
// LEVEL 3: AGRONOMIC LAYER — Crop + MAD -> Irrigation Decision
// ============================================================================

export interface AgronomicDecision {
  state: MoistureState;
  labelUk: string;
  colorClass: string;
  badgeBgClass: string;
  descriptionUk: string;
  needsWatering: boolean;
  preIrrigationAwPct: number;
  allowableDepletionPct: number;
  thresholdVwc: number;
}

export const evaluateAgronomicDecision = (
  soilWater: SoilWaterResult,
  soil: Pick<SoilThresholds, 'pwp' | 'fc' | 'sat'>,
  preIrrigationAwPct: number
): AgronomicDecision => {
  const safeThreshold = Math.max(10, Math.min(95, preIrrigationAwPct));
  const allowableDepletionPct = parseFloat((100 - safeThreshold).toFixed(1));
  const thresholdVwc = calculateThresholdVwc(soil, safeThreshold);
  const { awPercent, aboveFc, atSaturation } = soilWater;

  if (awPercent <= 15) {
    return {
      state: 'DRY',
      labelUk: 'КРИТИЧНО СУХО',
      colorClass: 'text-red-700 dark:text-red-500',
      badgeBgClass: 'bg-red-50 dark:bg-red-900/20',
      descriptionUk: `Критичне виснаження біля PWP (${soil.pwp}% VWC). Необхідний негайний полив.`,
      needsWatering: true,
      preIrrigationAwPct: safeThreshold,
      allowableDepletionPct,
      thresholdVwc,
    };
  }

  if (awPercent < safeThreshold) {
    return {
      state: 'WILTING',
      labelUk: 'ПОТРІБЕН ПОЛИВ',
      colorClass: 'text-amber-600 dark:text-amber-400',
      badgeBgClass: 'bg-amber-50 dark:bg-amber-900/20',
      descriptionUk: `Нижче передполивного порогу ${safeThreshold}% AW (${thresholdVwc}% VWC). Час запускати полив.`,
      needsWatering: true,
      preIrrigationAwPct: safeThreshold,
      allowableDepletionPct,
      thresholdVwc,
    };
  }

  if (!aboveFc) {
    return {
      state: 'OPTIMAL',
      labelUk: 'В МЕЖАХ ЦІЛІ',
      colorClass: 'text-green-600 dark:text-green-400',
      badgeBgClass: 'bg-green-50 dark:bg-green-900/20',
      descriptionUk: `Доступна вода у цільовому діапазоні (${safeThreshold}–100% AW до польової вологоємності FC).`,
      needsWatering: false,
      preIrrigationAwPct: safeThreshold,
      allowableDepletionPct,
      thresholdVwc,
    };
  }

  if (!atSaturation) {
    return {
      state: 'SATURATED',
      labelUk: 'ВИЩЕ FC (ДРЕНАЖ)',
      colorClass: 'text-sky-600 dark:text-sky-400',
      badgeBgClass: 'bg-sky-50 dark:bg-sky-900/20',
      descriptionUk: `Вологість вище польової вологоємності FC (${soil.fc}% VWC) — триває гравітаційний дренаж після поливу/дощу.`,
      needsWatering: false,
      preIrrigationAwPct: safeThreshold,
      allowableDepletionPct,
      thresholdVwc,
    };
  }

  return {
    state: 'OVERWET',
    labelUk: 'НАСИЧЕННЯ (SAT)',
    colorClass: 'text-blue-700 dark:text-blue-400',
    badgeBgClass: 'bg-blue-50 dark:bg-blue-900/20',
    descriptionUk: `Ґрунт біля повного насичення SAT (${soil.sat}% VWC). Полив призупинено.`,
    needsWatering: false,
    preIrrigationAwPct: safeThreshold,
    allowableDepletionPct,
    thresholdVwc,
  };
};

// ============================================================================
// RELATIVE MODE (Uncalibrated stations — 0..100 Relative Moisture Index)
// ============================================================================

export const evaluateRelativeMoisture = (
  rawAdc: number,
  calibration?: SensorCalibration
): MoistureEvaluation => {
  const effectiveModel = getSensorModel(calibration);
  const char = SENSOR_CHARACTERISTICS[effectiveModel] || SENSOR_CHARACTERISTICS['SEN0308'];

  let state: MoistureState = 'OUT_OF_RANGE';
  let index: number | null = null;

  const hasCustomRange =
    Boolean(calibration?.useCustomRange) &&
    typeof calibration?.dryAdc === 'number' &&
    typeof calibration?.wetAdc === 'number' &&
    !isNaN(calibration.dryAdc) &&
    !isNaN(calibration.wetAdc) &&
    calibration.dryAdc !== calibration.wetAdc;

  const hasCustomAir =
    typeof calibration?.airAdc === 'number' && !isNaN(calibration.airAdc);
  const effectiveAirMin = hasCustomAir ? calibration!.airAdc! : char.airMin;

  if (rawAdc < 0 || rawAdc > 4096) {
    state = 'OUT_OF_RANGE';
    index = null;
  } else if (hasCustomRange && calibration?.dryAdc !== undefined && calibration?.wetAdc !== undefined) {
    const dryAdc = calibration.dryAdc;
    const wetAdc = calibration.wetAdc;
    const isCapacitive = dryAdc > wetAdc;

    const isAirCustom = hasCustomAir
      ? isCapacitive
        ? rawAdc >= effectiveAirMin
        : rawAdc <= effectiveAirMin
      : isCapacitive && char.airMin >= dryAdc && rawAdc >= char.airMin && rawAdc > dryAdc;

    if (isAirCustom) {
      state = 'AIR';
      index = null;
    } else {
      const ratio = (dryAdc - rawAdc) / (dryAdc - wetAdc);
      index = Math.max(0, Math.min(100, ratio * 100));

      if (index < 25) state = 'DRY';
      else if (index < 50) state = 'WILTING';
      else if (index < 80) state = 'OPTIMAL';
      else state = 'OVERWET';
    }
  } else {
    const dryTop = hasCustomAir && effectiveAirMin > char.dryMin ? effectiveAirMin : char.dryMax;
    if (rawAdc >= effectiveAirMin) {
      state = 'AIR';
      index = null;
    } else if (rawAdc >= char.dryMin) {
      state = 'DRY';
      const ratio = (dryTop - rawAdc) / (dryTop - char.dryMin);
      index = 0 + 25 * ratio;
    } else if (rawAdc >= char.wiltingMin) {
      state = 'WILTING';
      const ratio = (char.wiltingMax - rawAdc) / (char.wiltingMax - char.wiltingMin);
      index = 25 + 25 * ratio;
    } else if (rawAdc >= char.optimalMin) {
      state = 'OPTIMAL';
      const ratio = (char.optimalMax - rawAdc) / (char.optimalMax - char.optimalMin);
      index = 50 + 30 * ratio;
    } else {
      state = 'OVERWET';
      const ratio = (char.overwetMax - Math.max(0, rawAdc)) / (char.overwetMax - (char.overwetMin || 0));
      index = 80 + 20 * ratio;
    }
  }

  if (index !== null) {
    index = parseFloat(Math.max(0, Math.min(100, index)).toFixed(1));
  }

  let labelUk = '';
  let colorClass = '';
  let badgeBgClass = '';
  let descriptionUk = '';
  let needsWatering = false;

  switch (state) {
    case 'AIR':
      labelUk = 'ПОВІТРЯ';
      colorClass = 'text-red-500 dark:text-red-400';
      badgeBgClass = 'bg-red-50 dark:bg-red-900/20';
      descriptionUk = 'Датчик у повітрі або немає контакту з ґрунтом';
      needsWatering = false;
      break;
    case 'DRY':
      labelUk = 'СУХО';
      colorClass = 'text-red-700 dark:text-red-500';
      badgeBgClass = 'bg-red-50 dark:bg-red-900/20';
      descriptionUk = 'Критично сухий ґрунт (відносний індекс)';
      needsWatering = true;
      break;
    case 'WILTING':
      labelUk = "В'ЯНЕННЯ";
      colorClass = 'text-amber-600 dark:text-amber-400';
      badgeBgClass = 'bg-amber-50 dark:bg-amber-900/20';
      descriptionUk = "Зона в'янення (відносний індекс)";
      needsWatering = true;
      break;
    case 'OPTIMAL':
      labelUk = 'ОПТИМУМ';
      colorClass = 'text-green-600 dark:text-green-400';
      badgeBgClass = 'bg-green-50 dark:bg-green-900/20';
      descriptionUk = 'Оптимальний діапазон (відносний індекс)';
      needsWatering = false;
      break;
    case 'OVERWET':
      labelUk = 'ПЕРЕЗВОЛ.';
      colorClass = 'text-blue-700 dark:text-blue-400';
      badgeBgClass = 'bg-blue-50 dark:bg-blue-900/20';
      descriptionUk = 'Висока вологість (відносний індекс)';
      needsWatering = false;
      break;
    case 'OUT_OF_RANGE':
    default:
      labelUk = 'OUT OF RANGE';
      colorClass = 'text-purple-600 dark:text-purple-400';
      badgeBgClass = 'bg-purple-50 dark:bg-purple-900/20';
      descriptionUk = 'Значення ADC виходить за допустимі межі';
      needsWatering = false;
      break;
  }

  return {
    mode: 'relative',
    state,
    index,
    vwc: null,
    awPercent: null,
    rawAdc,
    model: effectiveModel,
    modelName: hasCustomRange ? 'Ручне (2 точки)' : char.displayName,
    labelUk,
    colorClass,
    badgeBgClass,
    descriptionUk,
    needsWatering,
  };
};

// ============================================================================
// UNIFIED ENTRY POINT: Evaluates RAW ADC in Agronomic (AW%) or Relative mode
// ============================================================================

export const evaluateMoisture = (
  rawAdc: number,
  calibration?: SensorCalibration,
  preIrrigationThreshold?: number,
  dynamicContext?: DynamicThresholdContext
): MoistureEvaluation => {
  const effectiveModel = getSensorModel(calibration);
  const mode = calibration?.mode || 'relative';
  const char = SENSOR_CHARACTERISTICS[effectiveModel] || SENSOR_CHARACTERISTICS['SEN0308'];

  if (rawAdc === undefined || rawAdc === null || isNaN(rawAdc)) {
    return {
      mode,
      state: 'OUT_OF_RANGE',
      index: null,
      vwc: null,
      awPercent: null,
      rawAdc: 0,
      model: effectiveModel,
      modelName: char.displayName,
      labelUk: 'НЕМАЄ ДАНИХ',
      colorClass: 'text-gray-400',
      badgeBgClass: 'bg-gray-100 dark:bg-gray-800',
      descriptionUk: 'Дані відсутні або некоректні',
      needsWatering: false,
    };
  }

  if (mode === 'agronomic') {
    const agro = resolveStationAgronomics(calibration, preIrrigationThreshold, dynamicContext);
    const soilThresholds = agro.soilThresholds;
    const points = calibration?.agronomicPoints || getSuggestedAgronomicPoints(effectiveModel);
    const preIrrigationAwPct = agro.preIrrigationAwPct;
    const useSen0308Experimental = shouldUseSen0308ExperimentalTable(
      effectiveModel,
      calibration?.agronomicPoints
    );

    // Level 1: RAW ADC -> VWC (%)
    // Default for SEN0308 uses the 19-point experimental calibration table; manual 3-point overrides it
    let vwcResult: SensorVwcResult;
    if (useSen0308Experimental) {
      const effectiveAir =
        points.rawAir !== undefined && !isNaN(points.rawAir)
          ? points.rawAir
          : SEN0308_EXPERIMENTAL_DEFAULT_AIR;
      if (rawAdc >= effectiveAir) {
        vwcResult = { vwc: null, isAir: true, isOutOfRange: false };
      } else {
        const expVwc = interpolateSen0308ExperimentalVwc(rawAdc, agro.soilId, soilThresholds.sat);
        vwcResult = { vwc: expVwc, isAir: false, isOutOfRange: false };
      }
    } else {
      vwcResult = convertRawAdcToVwc(rawAdc, points, soilThresholds);
    }

    const commonAgronomicMeta = {
      thresholdMode: agro.thresholdMode,
      baseP: agro.baseP,
      baseThresholdAwPct: agro.baseThresholdAwPct,
      baseThresholdVwc: agro.baseThresholdVwc,
      preIrrigationAwPct,
      allowableDepletionPct: agro.allowableDepletionPct,
      thresholdVwc: agro.thresholdVwc,
      forecastDailyEtcMm: agro.forecastDailyEtcMm,
      thresholdDynamicApplied: agro.thresholdDynamicApplied,
      thresholdFallbackToStatic: agro.thresholdFallbackToStatic,
      thresholdAdjustmentReasonUk: agro.thresholdAdjustmentReasonUk,
      soilId: agro.soilId,
      soilName: agro.soilName,
      soilFactor: agro.soilFactor,
      soilThresholds,
      cropId: agro.cropId,
      cropName: agro.cropName,
      stageId: agro.stageId,
      stageName: agro.stageName,
      cultivationType: agro.cultivationType,
      greenhouseType: agro.cultivationType === 'greenhouse' ? agro.greenhouseType : undefined,
      greenhouseFactor: agro.greenhouseFactor,
      effectiveGreenhouseFactor: agro.effectiveGreenhouseFactor,
      greenhouseFactorCalibrated: agro.greenhouseFactorCalibrated,
      kcIncludesGreenhouseAdjustment: agro.kcIncludesGreenhouseAdjustment,
      manualDailyEtcMm: agro.manualDailyEtcMm,
      isNurseryMode: agro.isNurseryMode,
      plantingDate: agro.plantingDate,
      vegetationDays: agro.vegetationDays,
      daysSincePlanting: agro.daysSincePlanting,
      stageProgressPct: agro.stageProgressPct,
      isAutoStage: agro.isAutoStage,
      adjustedP: agro.adjustedP,
      kc: agro.kc,
      rootDepthCm: agro.rootDepthCm,
      calibrationVerified: Boolean(points.verified),
      ...(agro.cultivationType === 'orchard'
        ? {
            orchardPhaseId: agro.orchardPhaseId,
            orchardPhaseSource: agro.orchardPhaseSource,
            flowerBudDifferentiationActive: agro.flowerBudDifferentiationActive,
            isDormancy: agro.isDormancy,
            isYoungOrchard: agro.isYoungOrchard,
            youngOrchardKcNeedsConfirmation: agro.youngOrchardKcNeedsConfirmation,
            thresholdIsPreliminaryPreset: agro.thresholdIsPreliminaryPreset,
            sensorDepthCm: agro.sensorDepthCm,
            sensorRole: agro.sensorRole,
          }
        : {}),
    };

    if (vwcResult.isAir) {
      return {
        mode: 'agronomic',
        state: 'AIR',
        index: null,
        vwc: null,
        awPercent: null,
        waterReserveMm: null,
        ...commonAgronomicMeta,
        rawAdc,
        model: effectiveModel,
        modelName: char.displayName,
        labelUk: 'ПОВІТРЯ',
        colorClass: 'text-red-500 dark:text-red-400',
        badgeBgClass: 'bg-red-50 dark:bg-red-900/20',
        descriptionUk: 'Датчик у повітрі або втратив контакт із ґрунтом',
        needsWatering: false,
      };
    }

    if (vwcResult.isOutOfRange || vwcResult.vwc === null) {
      return {
        mode: 'agronomic',
        state: 'OUT_OF_RANGE',
        index: null,
        vwc: null,
        awPercent: null,
        waterReserveMm: null,
        ...commonAgronomicMeta,
        rawAdc,
        model: effectiveModel,
        modelName: char.displayName,
        labelUk: 'ПОТРІБНА КАЛІБР.',
        colorClass: 'text-purple-600 dark:text-purple-400',
        badgeBgClass: 'bg-purple-50 dark:bg-purple-900/20',
        descriptionUk: 'Задайте коректні опорні точки RAW PWP та RAW FC у конфігурації станції',
        needsWatering: false,
      };
    }

    // Level 2: VWC -> Available Water (AW%)
    const soilWater = evaluateSoilWater(vwcResult.vwc, soilThresholds);

    // Level 3: Agronomic irrigation decision
    const decision = evaluateAgronomicDecision(soilWater, soilThresholds, preIrrigationAwPct);
    const isOrchardDormancy = agro.cultivationType === 'orchard' && Boolean(agro.isDormancy);
    const waterReserveMm = calculateWaterReserveMm(
      soilWater.vwc,
      agro.thresholdVwc,
      agro.rootDepthCm,
      soilThresholds.fc,
      soilThresholds.pwp
    );

    return {
      mode: 'agronomic',
      state: isOrchardDormancy && (decision.state === 'DRY' || decision.state === 'WILTING') ? 'OPTIMAL' : decision.state,
      index: soilWater.awPercent, // Available Water 0..100% (PWP..FC); excess above FC tracked via VWC%
      vwc: soilWater.vwc,
      awPercent: soilWater.awPercent,
      satAwPercent: soilWater.satAwPercent,
      waterReserveMm,
      ...commonAgronomicMeta,
      rawAdc,
      model: effectiveModel,
      modelName: char.displayName,
      labelUk: isOrchardDormancy ? 'ЗИМОВИЙ СПОКІЙ' : decision.labelUk,
      colorClass: isOrchardDormancy ? 'text-slate-600 dark:text-slate-300' : decision.colorClass,
      badgeBgClass: isOrchardDormancy ? 'bg-slate-100 dark:bg-slate-800/60' : decision.badgeBgClass,
      descriptionUk: isOrchardDormancy
        ? 'Сад у фазі зимового спокою — стандартні рекомендації поливу вимкнено.'
        : decision.descriptionUk,
      needsWatering: isOrchardDormancy ? false : decision.needsWatering,
    };
  }

  // Default: Relative mode for uncalibrated stations
  return evaluateRelativeMoisture(rawAdc, calibration);
};
