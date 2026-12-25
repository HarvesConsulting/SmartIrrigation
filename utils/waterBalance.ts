import {
  CultivationType,
  DailyWeatherForecast,
  ForecastAvailability,
  ForecastConfidence,
  ForecastSource,
  GreenhouseCalibrationStatus,
  GreenhouseType,
  HourlyWeatherForecast,
  IrrigationForecastResult,
  MoistureEvaluation,
  SensorCalibration,
  SoilThresholds,
  SparklinePoint,
  ThresholdMode,
  WaterBalanceDay,
  WeatherForecastState,
} from '../types';
import {
  calculateAgronomicThresholdVwc,
  calculateAvailableWaterPct,
  calculateThresholdVwc,
  getSoilTypeById,
} from '../constants/soilTypes';
import {
  DEFAULT_CROP_ID,
  DEFAULT_STAGE_ID,
  computeAutoGrowthStage,
  getCropById,
  getCropStageById,
  getDefaultVegetationDaysForContext,
} from '../constants/crops';
import type { Language } from '../contexts/LanguageContext';
import {
  getLocalizedCropName,
  getLocalizedSoilName,
  getLocalizedStageName,
} from './i18nHelpers';
import { classifyWeatherAgeState } from '../services/weatherService';
import {
  estimateRelativeThresholdDynamics,
  formatApproxFallbackDuration,
  MIN_MEANINGFUL_VWC_DROP_PER_HOUR,
} from './irrigationDecision';

/**
 * Experimental editable starting factor K_gh for uncalibrated protected cultivation (greenhouses).
 * Must never be presented as a universal or pre-calibrated constant.
 */
export const DEFAULT_GREENHOUSE_ET_FACTOR = 0.7;
export const MIN_GREENHOUSE_ET_FACTOR = 0.2;
export const MAX_GREENHOUSE_ET_FACTOR = 1.5;
export const MIN_MANUAL_DAILY_ETC_MM = 0.1;
export const MAX_MANUAL_DAILY_ETC_MM = 25.0;
export const FAO56_DYNAMIC_P_MIN = 0.1;
export const FAO56_DYNAMIC_P_MAX = 0.8;
export const FAO56_DYNAMIC_REF_ETC_MM = 5.0;
export const FAO56_DYNAMIC_SLOPE = 0.04;

export interface DynamicThresholdContext {
  /** Full potential daily ETc (mm/day) for the target day; null when reliable weather is absent */
  dailyEtcMm: number | null;
  /** True only when weather state is 'fresh' or 'cached' and daily ET0 is valid */
  weatherValid: boolean;
  lang?: Language;
}

export interface DynamicThresholdResult {
  thresholdMode: ThresholdMode;
  baseP: number;
  adjustedP: number;
  baseThresholdAwPct: number;
  baseThresholdVwc: number;
  thresholdAwPct: number;
  thresholdVwc: number;
  dailyEtcMm: number | null;
  isDynamicApplied: boolean;
  fallbackToStatic: boolean;
  reasonUk: string;
}

/**
 * Resolves the active pre-irrigation threshold mode for an agronomic station:
 * - Explicit `thresholdMode` ('manual' | 'static' | 'dynamic') always wins.
 * - Backward compatibility: `autoThreshold === false` -> 'manual'.
 * - Greenhouses default to 'static' until a dedicated greenhouse ETc model is implemented.
 * - Open-field stations with automatic threshold enabled default to 'dynamic'.
 */
export const resolveThresholdMode = (calibration?: SensorCalibration): ThresholdMode => {
  const settings = calibration?.agronomicSettings;
  const cultivationType: CultivationType = settings?.cultivationType || 'open_field';
  if (
    settings?.thresholdMode === 'manual' ||
    settings?.thresholdMode === 'static' ||
    settings?.thresholdMode === 'dynamic'
  ) {
    return settings.thresholdMode;
  }
  const autoThreshold = settings?.autoThreshold ?? Boolean(settings?.cropId);
  if (!autoThreshold) {
    return 'manual';
  }
  return cultivationType === 'greenhouse' ? 'static' : 'dynamic';
};

/**
 * Computes FAO-56 pre-irrigation threshold according to the selected mode:
 * - 'manual': uses fixed user AW% without any automatic ETc adjustment.
 * - 'static': uses pBase (which already incorporates crop, stage, and soil factor).
 * - 'dynamic': applies FAO-56 Table 22 footnote formula directly to pBase (no duplicate soil adjustment):
 *     pAdjusted = clamp(pBase + 0.04 * (5 - ETc), 0.1, 0.8)
 *     thresholdAW = (1 - pAdjusted) * 100
 *     thresholdVWC = FC - pAdjusted * (FC - PWP)
 *   Falls back to static pBase when reliable weather data (dailyEtcMm) is unavailable.
 */
export const calculateDynamicFao56Threshold = (params: {
  pBase: number;
  soilThresholds: Pick<SoilThresholds, 'pwp' | 'fc'>;
  thresholdMode: ThresholdMode;
  dailyEtcMm: number | null;
  weatherValid?: boolean;
  manualThresholdAwPct?: number;
  cultivationType?: CultivationType;
  greenhouseDynamicAllowed?: boolean;
  lang?: Language;
}): DynamicThresholdResult => {
  const {
    pBase,
    soilThresholds,
    thresholdMode,
    dailyEtcMm,
    weatherValid = true,
    manualThresholdAwPct,
    cultivationType = 'open_field',
    greenhouseDynamicAllowed = true,
    lang = 'ua',
  } = params;
  const isEn = lang === 'en';
  const safeBaseP = parseFloat(Math.max(0.05, Math.min(0.85, pBase)).toFixed(3));
  const span = Math.max(0, soilThresholds.fc - soilThresholds.pwp);
  const baseThresholdAwPct = parseFloat(((1 - safeBaseP) * 100).toFixed(1));
  const baseThresholdVwc = parseFloat((soilThresholds.fc - safeBaseP * span).toFixed(1));

  if (thresholdMode === 'manual') {
    const safeManualAw =
      manualThresholdAwPct !== undefined && Number.isFinite(manualThresholdAwPct)
        ? parseFloat(Math.max(10, Math.min(95, manualThresholdAwPct)).toFixed(1))
        : 70;
    const manualP = parseFloat(((100 - safeManualAw) / 100).toFixed(3));
    const manualVwc = calculateThresholdVwc(soilThresholds, safeManualAw);
    return {
      thresholdMode: 'manual',
      baseP: safeBaseP,
      adjustedP: manualP,
      baseThresholdAwPct,
      baseThresholdVwc,
      thresholdAwPct: safeManualAw,
      thresholdVwc: manualVwc,
      dailyEtcMm:
        dailyEtcMm !== null && Number.isFinite(dailyEtcMm) && dailyEtcMm >= 0
          ? parseFloat(dailyEtcMm.toFixed(2))
          : null,
      isDynamicApplied: false,
      fallbackToStatic: false,
      reasonUk: isEn
        ? 'Manual threshold — automatic FAO-56 ETc adjustment disabled'
        : 'Ручний поріг — автокорекція за ETc вимкнена',
    };
  }

  if (thresholdMode === 'static') {
    return {
      thresholdMode: 'static',
      baseP: safeBaseP,
      adjustedP: safeBaseP,
      baseThresholdAwPct,
      baseThresholdVwc,
      thresholdAwPct: baseThresholdAwPct,
      thresholdVwc: baseThresholdVwc,
      dailyEtcMm:
        weatherValid && dailyEtcMm !== null && Number.isFinite(dailyEtcMm) && dailyEtcMm >= 0
          ? parseFloat(dailyEtcMm.toFixed(2))
          : null,
      isDynamicApplied: false,
      fallbackToStatic: false,
      reasonUk:
        cultivationType === 'greenhouse'
          ? isEn
            ? 'Static agronomic threshold (primary default for greenhouse)'
            : 'Статичний агрономічний поріг (основний режим для теплиці)'
          : isEn
          ? 'Static agronomic threshold (crop, stage & soil)'
          : 'Статичний агрономічний поріг (культура, фаза, ґрунт)',
    };
  }

  // Dynamic FAO-56 mode: in greenhouses, require calibrated K_gh or manual daily ETc first
  if (cultivationType === 'greenhouse' && !greenhouseDynamicAllowed) {
    return {
      thresholdMode: 'dynamic',
      baseP: safeBaseP,
      adjustedP: safeBaseP,
      baseThresholdAwPct,
      baseThresholdVwc,
      thresholdAwPct: baseThresholdAwPct,
      thresholdVwc: baseThresholdVwc,
      dailyEtcMm:
        weatherValid && dailyEtcMm !== null && Number.isFinite(dailyEtcMm) && dailyEtcMm >= 0
          ? parseFloat(dailyEtcMm.toFixed(2))
          : null,
      isDynamicApplied: false,
      fallbackToStatic: true,
      reasonUk: isEn
        ? 'Greenhouse K_gh is not calibrated yet — using static threshold (confirm K_gh calibration or set manual ETc to enable dynamic mode)'
        : 'Коефіцієнт теплиці K_gh ще не відкалібровано — використано статичний поріг (підтвердіть калібрування K_gh або задайте ручну ETc)',
    };
  }

  // Dynamic FAO-56 mode
  const hasValidEtc =
    weatherValid &&
    dailyEtcMm !== null &&
    dailyEtcMm !== undefined &&
    Number.isFinite(dailyEtcMm) &&
    dailyEtcMm >= 0;

  if (!hasValidEtc) {
    return {
      thresholdMode: 'dynamic',
      baseP: safeBaseP,
      adjustedP: safeBaseP,
      baseThresholdAwPct,
      baseThresholdVwc,
      thresholdAwPct: baseThresholdAwPct,
      thresholdVwc: baseThresholdVwc,
      dailyEtcMm: null,
      isDynamicApplied: false,
      fallbackToStatic: true,
      reasonUk: isEn
        ? 'No reliable weather data — using static base threshold'
        : 'Немає достовірних метеоданих — використано статичний базовий поріг',
    };
  }

  const safeEtc = parseFloat((dailyEtcMm as number).toFixed(2));
  const rawAdjustedP = safeBaseP + FAO56_DYNAMIC_SLOPE * (FAO56_DYNAMIC_REF_ETC_MM - safeEtc);
  const adjustedP = parseFloat(
    Math.max(FAO56_DYNAMIC_P_MIN, Math.min(FAO56_DYNAMIC_P_MAX, rawAdjustedP)).toFixed(3)
  );
  const thresholdAwPct = parseFloat(((1 - adjustedP) * 100).toFixed(1));
  const thresholdVwc = parseFloat((soilThresholds.fc - adjustedP * span).toFixed(1));

  let reasonUk: string;
  if (Math.abs(adjustedP - safeBaseP) < 0.002) {
    reasonUk = isEn
      ? `Moderate ETc (${safeEtc.toFixed(1)} mm/d ≈ 5.0) — threshold matches base`
      : `Помірна ETc (${safeEtc.toFixed(1)} мм/д ≈ 5.0) — поріг відповідає базовому`;
  } else if (adjustedP < safeBaseP) {
    const clampNote =
      rawAdjustedP < FAO56_DYNAMIC_P_MIN
        ? isEn
          ? ' (clamped p ≥ 0.10)'
          : ' (межа p ≥ 0.10)'
        : '';
    reasonUk = isEn
      ? `High ETc (${safeEtc.toFixed(1)} > 5.0 mm/d) — threshold raised to prevent stress${clampNote}`
      : `Підвищена ETc (${safeEtc.toFixed(1)} > 5.0 мм/д) — поріг підвищено для захисту від стресу${clampNote}`;
  } else {
    const clampNote =
      rawAdjustedP > FAO56_DYNAMIC_P_MAX
        ? isEn
          ? ' (clamped p ≤ 0.80)'
          : ' (межа p ≤ 0.80)'
        : '';
    reasonUk = isEn
      ? `Low ETc (${safeEtc.toFixed(1)} < 5.0 mm/d) — threshold lowered${clampNote}`
      : `Низька ETc (${safeEtc.toFixed(1)} < 5.0 мм/д) — поріг знижено (менше випаровування)${clampNote}`;
  }

  return {
    thresholdMode: 'dynamic',
    baseP: safeBaseP,
    adjustedP,
    baseThresholdAwPct,
    baseThresholdVwc,
    thresholdAwPct,
    thresholdVwc,
    dailyEtcMm: safeEtc,
    isDynamicApplied: true,
    fallbackToStatic: false,
    reasonUk,
  };
};

export interface ResolvedAgronomics {
  soilId: string;
  soilName: string;
  soilThresholds: { pwp: number; fc: number; sat: number };
  soilFactor: number;
  cropId: string;
  cropName: string;
  stageId: string;
  stageName: string;
  cultivationType: CultivationType;
  greenhouseType: GreenhouseType;
  isNurseryMode: boolean;
  plantingDate?: string;
  vegetationDays: number;
  daysSincePlanting: number | null;
  stageProgressPct: number | null;
  isAutoStage: boolean;
  isPrePlanting: boolean;
  isPastHarvest: boolean;
  daysUntilPlanting: number;
  greenhouseFactor: number;
  effectiveGreenhouseFactor: number;
  greenhouseFactorCalibrated: boolean;
  kcIncludesGreenhouseAdjustment: boolean;
  manualDailyEtcMm: number | null;
  greenhouseDynamicAllowed: boolean;
  stageP: number;
  /** Base p incorporating crop, growth stage, and soil factor (pBase = p_stage * K_soil) */
  baseP: number;
  /** Active depletion fraction p (adjusted by FAO-56 ETc in dynamic mode, or static/manual) */
  adjustedP: number;
  kc: number;
  rootDepthCm: number;
  thresholdMode: ThresholdMode;
  autoThreshold: boolean;
  baseThresholdVwc: number;
  baseThresholdAwPct: number;
  thresholdVwc: number;
  preIrrigationAwPct: number;
  allowableDepletionPct: number;
  forecastDailyEtcMm: number | null;
  thresholdDynamicApplied: boolean;
  thresholdFallbackToStatic: boolean;
  thresholdAdjustmentReasonUk: string;
}

/**
 * Resolves all active FAO-56 agronomic parameters for a station.
 * When plantingDate & vegetationDays are set (and autoStage !== false), the active growth stage
 * (and therefore p, Kc, Zr) is automatically calculated from elapsed days since planting.
 * Individual station overrides (customSoilThresholds, customP, customKc, rootDepthCm, customSoilFactor)
 * always take priority over reference tables.
 */
export const resolveStationAgronomics = (
  calibration?: SensorCalibration,
  manualThresholdAwPct?: number,
  dynamicContext?: DynamicThresholdContext
): ResolvedAgronomics => {
  const soilType = getSoilTypeById(calibration?.soilTypeId);
  const soilThresholds = calibration?.customSoilThresholds || soilType.thresholds;
  const settings = calibration?.agronomicSettings;

  const cultivationType: CultivationType = settings?.cultivationType || 'open_field';
  const greenhouseType: GreenhouseType =
    cultivationType === 'greenhouse' && settings?.greenhouseType === 'heated'
      ? 'heated'
      : 'unheated';
  const isNurseryMode = cultivationType === 'greenhouse' && Boolean(settings?.isNurseryMode);

  const crop = getCropById(settings?.cropId || DEFAULT_CROP_ID);
  const vegetationDays =
    settings?.vegetationDays !== undefined && Number.isFinite(settings.vegetationDays)
      ? Math.max(7, Math.min(365, Math.round(settings.vegetationDays)))
      : getDefaultVegetationDaysForContext(crop, isNurseryMode);

  const plantingDate = settings?.plantingDate?.trim() || undefined;
  const wantsAutoStage = settings?.autoStage !== false && Boolean(plantingDate);
  const autoStageCalc = wantsAutoStage && plantingDate
    ? computeAutoGrowthStage({
        crop,
        isNurseryMode,
        plantingDate,
        vegetationDays,
      })
    : null;

  const isAutoStage = Boolean(autoStageCalc);
  const stage = autoStageCalc
    ? autoStageCalc.stage
    : getCropStageById(crop, settings?.stageId || DEFAULT_STAGE_ID, isNurseryMode);

  const greenhouseFactor =
    cultivationType === 'greenhouse'
      ? settings?.greenhouseFactor !== undefined && !isNaN(settings.greenhouseFactor)
        ? parseFloat(
            Math.max(
              MIN_GREENHOUSE_ET_FACTOR,
              Math.min(MAX_GREENHOUSE_ET_FACTOR, settings.greenhouseFactor)
            ).toFixed(2)
          )
        : DEFAULT_GREENHOUSE_ET_FACTOR
      : 1.0;

  const greenhouseFactorCalibrated =
    cultivationType === 'greenhouse' && Boolean(settings?.greenhouseFactorCalibrated);

  const kcIncludesGreenhouseAdjustment =
    cultivationType === 'greenhouse' && Boolean(settings?.kcIncludesGreenhouseAdjustment);

  const effectiveGreenhouseFactor =
    cultivationType !== 'greenhouse' || kcIncludesGreenhouseAdjustment
      ? 1.0
      : greenhouseFactor;

  const manualDailyEtcMm =
    settings?.manualDailyEtcMm !== undefined &&
    settings.manualDailyEtcMm !== null &&
    Number.isFinite(settings.manualDailyEtcMm) &&
    settings.manualDailyEtcMm > 0
      ? parseFloat(
          Math.max(
            MIN_MANUAL_DAILY_ETC_MM,
            Math.min(MAX_MANUAL_DAILY_ETC_MM, settings.manualDailyEtcMm)
          ).toFixed(2)
        )
      : null;

  const greenhouseDynamicAllowed =
    cultivationType !== 'greenhouse' || greenhouseFactorCalibrated || manualDailyEtcMm !== null;

  const soilFactor =
    settings?.customSoilFactor !== undefined && !isNaN(settings.customSoilFactor)
      ? Math.max(0.7, Math.min(1.3, settings.customSoilFactor))
      : soilType.soilFactor;

  const stageP =
    settings?.customP !== undefined && !isNaN(settings.customP)
      ? Math.max(0.1, Math.min(0.75, settings.customP))
      : stage.p;

  const kc =
    settings?.customKc !== undefined && !isNaN(settings.customKc)
      ? Math.max(0.2, Math.min(1.5, settings.customKc))
      : stage.kc;

  const rootDepthCm =
    settings?.rootDepthCm !== undefined && !isNaN(settings.rootDepthCm)
      ? Math.max(5, Math.min(150, settings.rootDepthCm))
      : stage.rootDepthCm;

  const thresholdMode = resolveThresholdMode(calibration);
  const autoThreshold = thresholdMode !== 'manual';

  // Existing base p calculation (crop + stage + soil factor — applied ONCE here)
  const baseCalc = calculateAgronomicThresholdVwc(soilThresholds, stageP, soilFactor);
  const baseP = baseCalc.adjustedP;

  const effectiveManualAw =
    manualThresholdAwPct !== undefined
      ? manualThresholdAwPct
      : calibration?.allowableDepletionPct !== undefined
      ? 100 - calibration.allowableDepletionPct
      : 70;

  const resolvedDynamicEtc =
    manualDailyEtcMm !== null ? manualDailyEtcMm : (dynamicContext?.dailyEtcMm ?? null);
  const resolvedDynamicWeatherValid =
    manualDailyEtcMm !== null ? true : (dynamicContext?.weatherValid ?? false);

  const thresholdEval = calculateDynamicFao56Threshold({
    pBase: baseP,
    soilThresholds,
    thresholdMode,
    dailyEtcMm: resolvedDynamicEtc,
    weatherValid: resolvedDynamicWeatherValid,
    manualThresholdAwPct: effectiveManualAw,
    cultivationType,
    greenhouseDynamicAllowed,
    lang: dynamicContext?.lang ?? 'ua',
  });

  return {
    soilId: soilType.id,
    soilName: soilType.name.split(' (')[0],
    soilThresholds,
    soilFactor,
    cropId: crop.id,
    cropName: calibration?.cropName?.trim() || crop.name,
    stageId: stage.id,
    stageName: stage.name,
    cultivationType,
    greenhouseType,
    isNurseryMode,
    plantingDate,
    vegetationDays,
    daysSincePlanting: autoStageCalc ? autoStageCalc.daysSincePlanting : null,
    stageProgressPct: autoStageCalc ? autoStageCalc.progressPct : null,
    isAutoStage,
    isPrePlanting: autoStageCalc ? autoStageCalc.isPrePlanting : false,
    isPastHarvest: autoStageCalc ? autoStageCalc.isPastHarvest : false,
    daysUntilPlanting: autoStageCalc ? autoStageCalc.daysUntilPlanting : 0,
    greenhouseFactor,
    effectiveGreenhouseFactor,
    greenhouseFactorCalibrated,
    kcIncludesGreenhouseAdjustment,
    manualDailyEtcMm,
    greenhouseDynamicAllowed,
    stageP,
    baseP: thresholdEval.baseP,
    adjustedP: thresholdEval.adjustedP,
    kc,
    rootDepthCm,
    thresholdMode,
    autoThreshold,
    baseThresholdVwc: thresholdEval.baseThresholdVwc,
    baseThresholdAwPct: thresholdEval.baseThresholdAwPct,
    thresholdVwc: thresholdEval.thresholdVwc,
    preIrrigationAwPct: thresholdEval.thresholdAwPct,
    allowableDepletionPct: parseFloat((100 - thresholdEval.thresholdAwPct).toFixed(1)),
    forecastDailyEtcMm: thresholdEval.dailyEtcMm,
    thresholdDynamicApplied: thresholdEval.isDynamicApplied,
    thresholdFallbackToStatic: thresholdEval.fallbackToStatic,
    thresholdAdjustmentReasonUk: thresholdEval.reasonUk,
  };
};

export interface DailyEtcOptions {
  /** True when Kc already incorporates greenhouse microclimate adjustment (prevents multiplying by K_gh twice) */
  kcIncludesGreenhouseAdjustment?: boolean;
  /** Optional user-entered daily ETc (mm/day) override for independent measurements or heated greenhouses */
  manualDailyEtcMm?: number | null;
}

/**
 * Effective reference evapotranspiration ET0 (mm/day) adjusted for cultivation type:
 * - Open field: outdoor FAO-56 ET0 directly.
 * - Protected cultivation (greenhouse): ET0_eff = ET0_out × K_gh
 *   (or ET0_out when Kc already includes greenhouse adjustment to prevent double correction).
 */
export const calculateEffectiveEt0 = (
  day: Pick<DailyWeatherForecast, 'et0' | 'shortwaveRadiationSum' | 'tempMax' | 'tempMin'>,
  cultivationType: CultivationType,
  greenhouseFactor: number = DEFAULT_GREENHOUSE_ET_FACTOR,
  _sensorTempC?: number | null,
  options?: Pick<DailyEtcOptions, 'kcIncludesGreenhouseAdjustment'>
): number => {
  const safeOutdoorEt0 =
    typeof day.et0 === 'number' && Number.isFinite(day.et0) ? Math.max(0, day.et0) : 0;

  if (cultivationType !== 'greenhouse') {
    return parseFloat(safeOutdoorEt0.toFixed(2));
  }

  const effectiveKgh = options?.kcIncludesGreenhouseAdjustment
    ? 1.0
    : Math.max(MIN_GREENHOUSE_ET_FACTOR, Math.min(MAX_GREENHOUSE_ET_FACTOR, greenhouseFactor));

  return parseFloat(Math.max(0, safeOutdoorEt0 * effectiveKgh).toFixed(2));
};

/**
 * Daily crop evapotranspiration ETc (mm/day):
 * - Manual override (when provided): ETc = manualDailyEtcMm
 * - Open field: ETc = ET0 × Kc
 * - Protected cultivation (greenhouse): ETc = ET0 × Kc × K_gh
 *   (or ET0 × Kc when kcIncludesGreenhouseAdjustment is true to prevent double correction).
 */
export const calculateDailyEtc = (
  day: Pick<DailyWeatherForecast, 'et0' | 'shortwaveRadiationSum' | 'tempMax' | 'tempMin'>,
  kc: number,
  cultivationType: CultivationType,
  greenhouseFactor: number = DEFAULT_GREENHOUSE_ET_FACTOR,
  _sensorTempC?: number | null,
  options?: DailyEtcOptions
): number => {
  if (
    options?.manualDailyEtcMm !== undefined &&
    options.manualDailyEtcMm !== null &&
    Number.isFinite(options.manualDailyEtcMm) &&
    options.manualDailyEtcMm > 0
  ) {
    return parseFloat(
      Math.max(
        MIN_MANUAL_DAILY_ETC_MM,
        Math.min(MAX_MANUAL_DAILY_ETC_MM, options.manualDailyEtcMm)
      ).toFixed(2)
    );
  }

  const safeOutdoorEt0 =
    typeof day.et0 === 'number' && Number.isFinite(day.et0) ? Math.max(0, day.et0) : 0;

  if (cultivationType !== 'greenhouse') {
    return parseFloat(Math.max(0, safeOutdoorEt0 * kc).toFixed(2));
  }

  const effectiveKgh = options?.kcIncludesGreenhouseAdjustment
    ? 1.0
    : Math.max(MIN_GREENHOUSE_ET_FACTOR, Math.min(MAX_GREENHOUSE_ET_FACTOR, greenhouseFactor));

  return parseFloat(Math.max(0, safeOutdoorEt0 * kc * effectiveKgh).toFixed(2));
};

/**
 * Plant-available water reserve above pre-irrigation threshold in mm (FAO-56):
 *   W = ((min(θ_current, FC) - θ_threshold) / 100) × Zr(m) × 1000
 * Water above Field Capacity (FC) is gravitational water that drains out within 12–48 h
 * and is not counted as storable reserve.
 */
export const calculateWaterReserveMm = (
  currentVwc: number,
  thresholdVwc: number,
  rootDepthCm: number,
  fcVwc?: number
): number => {
  const effectiveVwc = fcVwc !== undefined ? Math.min(currentVwc, fcVwc) : currentVwc;
  const zrMeters = rootDepthCm / 100;
  const reserve = ((effectiveVwc - thresholdVwc) / 100) * zrMeters * 1000;
  return parseFloat(reserve.toFixed(1));
};

/**
 * Estimates effective precipitation (mm) reaching the root zone.
 * - Greenhouse: 0 mm (rain does not replenish covered soil directly).
 * - Open field: ignores light drizzle (<2 mm) or low probability (<35%); applies 80% effectiveness.
 */
export const calculateEffectiveRainMm = (
  precipitationSum: number,
  precipitationProb: number,
  cultivationType: CultivationType
): number => {
  if (cultivationType === 'greenhouse') return 0;
  if (!precipitationSum || precipitationSum < 2 || precipitationProb < 35) return 0;
  const probWeight = precipitationProb >= 60 ? 1.0 : 0.65;
  return parseFloat((precipitationSum * 0.8 * probWeight).toFixed(1));
};

export interface FieldLocalDateTime {
  isoDate: string; // YYYY-MM-DD in field local timezone
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  minutesOfDay: number; // 0..1440
}

const parseIsoDateUtcMs = (isoDate: string): number | null => {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
};

export const addCalendarDays = (isoDate: string, deltaDays: number): string => {
  const utcMs = parseIsoDateUtcMs(isoDate);
  if (utcMs === null) return isoDate;
  const d = new Date(utcMs + deltaDays * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const diffCalendarDays = (fromIso: string, toIso: string): number | null => {
  const fromMs = parseIsoDateUtcMs(fromIso);
  const toMs = parseIsoDateUtcMs(toIso);
  if (fromMs === null || toMs === null) return null;
  return Math.round((toMs - fromMs) / 86_400_000);
};

const normalizeMeasurementTimestampMs = (
  value?: number | Date | string | null
): number | null => {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) && t > 0 ? t : null;
  }
  if (typeof value === 'string' && value.trim()) {
    const t = Date.parse(value);
    return Number.isFinite(t) && t > 0 ? t : null;
  }
  return null;
};

export const resolveFieldLocalDateTime = (
  timestampMs: number,
  timeZone?: string | null,
  utcOffsetSeconds?: number | null
): FieldLocalDateTime => {
  if (timeZone && timeZone.trim()) {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: timeZone.trim(),
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      });
      const parts = formatter.formatToParts(new Date(timestampMs));
      const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '0';
      const year = getPart('year');
      const month = getPart('month').padStart(2, '0');
      const day = getPart('day').padStart(2, '0');
      const rawHour = Number(getPart('hour'));
      const hour = rawHour === 24 ? 0 : Math.max(0, Math.min(23, rawHour));
      const minute = Math.max(0, Math.min(59, Number(getPart('minute'))));
      const second = Math.max(0, Math.min(59, Number(getPart('second'))));
      return {
        isoDate: `${year}-${month}-${day}`,
        hour,
        minute,
        second,
        minutesOfDay: hour * 60 + minute + second / 60,
      };
    } catch {
      // Invalid IANA timezone; fall through to utcOffsetSeconds / local system time
    }
  }

  if (typeof utcOffsetSeconds === 'number' && Number.isFinite(utcOffsetSeconds)) {
    const shifted = new Date(timestampMs + utcOffsetSeconds * 1000);
    const year = shifted.getUTCFullYear();
    const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const day = String(shifted.getUTCDate()).padStart(2, '0');
    const hour = shifted.getUTCHours();
    const minute = shifted.getUTCMinutes();
    const second = shifted.getUTCSeconds();
    return {
      isoDate: `${year}-${month}-${day}`,
      hour,
      minute,
      second,
      minutesOfDay: hour * 60 + minute + second / 60,
    };
  }

  const local = new Date(timestampMs);
  const year = local.getFullYear();
  const month = String(local.getMonth() + 1).padStart(2, '0');
  const day = String(local.getDate()).padStart(2, '0');
  const hour = local.getHours();
  const minute = local.getMinutes();
  const second = local.getSeconds();
  return {
    isoDate: `${year}-${month}-${day}`,
    hour,
    minute,
    second,
    minutesOfDay: hour * 60 + minute + second / 60,
  };
};

export interface TodayHourlyRemainderSummary {
  isComplete: boolean;
  remainingEt0: number;
  fullDayHourlyEt0: number;
  fullDayValidSlotCount: number;
  remainingPrecipRaw: number;
  effectiveRainProb: number;
  coveredRemainingMinutes: number;
  expectedRemainingMinutes: number;
}

/**
 * Aggregates remaining ET0 and precipitation for `todayIso` strictly AFTER `minutesOfDay`.
 * Open-Meteo hourly ET0 and precipitation at timestamp T represent the PRECEDING hour (T - 1h, T]:
 * - `todayIso + "T01:00"` covers [00:00, 01:00] of `todayIso`
 * - `todayIso + "T23:00"` covers [22:00, 23:00] of `todayIso`
 * - `nextDay(todayIso) + "T00:00"` covers [23:00, 24:00] of `todayIso`
 * - `todayIso + "T00:00"` covers [23:00, 24:00] of the previous day and is excluded.
 * Partial hours overlapping `minutesOfDay` are prorated proportionally.
 */
export const computeTodayHourlyRemainder = (
  hourlyForecast: HourlyWeatherForecast[] | undefined,
  todayIso: string,
  minutesOfDay: number
): TodayHourlyRemainderSummary => {
  const clampedMinutes = Math.max(0, Math.min(1440, minutesOfDay));
  const expectedRemainingMinutes = Math.max(0, 1440 - clampedMinutes);

  if (!Array.isArray(hourlyForecast) || hourlyForecast.length === 0) {
    return {
      isComplete: expectedRemainingMinutes <= 0,
      remainingEt0: 0,
      fullDayHourlyEt0: 0,
      fullDayValidSlotCount: 0,
      remainingPrecipRaw: 0,
      effectiveRainProb: 0,
      coveredRemainingMinutes: 0,
      expectedRemainingMinutes,
    };
  }

  const nextDayIso = addCalendarDays(todayIso, 1);
  let remainingEt0 = 0;
  let fullDayHourlyEt0 = 0;
  let fullDayValidSlotCount = 0;
  let remainingPrecipRaw = 0;
  let rainWeightedProbSum = 0;
  let rainWeightTotal = 0;
  let maxFutureProb = 0;
  let coveredRemainingMinutes = 0;
  let hasMissingOverlapValues = false;

  for (let i = 0; i < hourlyForecast.length; i++) {
    const slot = hourlyForecast[i];
    if (!slot || typeof slot.time !== 'string') continue;

    const match = slot.time.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/);
    if (!match) continue;
    const slotDate = match[1];
    const slotHour = Number(match[2]);
    const slotMinute = Number(match[3]);

    let intervalStartMin: number;
    let intervalEndMin: number;

    if (slotDate === todayIso && slotHour >= 1 && slotHour <= 23 && slotMinute === 0) {
      intervalEndMin = slotHour * 60;
      intervalStartMin = intervalEndMin - 60;
    } else if (slotDate === nextDayIso && slotHour === 0 && slotMinute === 0) {
      intervalEndMin = 1440;
      intervalStartMin = 1380;
    } else {
      // Either previous day's 23:00-24:00 (todayIso T00:00) or another calendar day
      continue;
    }

    const overlapStart = Math.max(intervalStartMin, clampedMinutes);
    const overlapEnd = Math.min(intervalEndMin, 1440);
    const overlapMin = Math.max(0, overlapEnd - overlapStart);

    const hasValidSlotValues =
      typeof slot.et0 === 'number' &&
      Number.isFinite(slot.et0) &&
      slot.et0 >= 0 &&
      typeof slot.precipitation === 'number' &&
      Number.isFinite(slot.precipitation) &&
      slot.precipitation >= 0 &&
      typeof slot.precipitationProbability === 'number' &&
      Number.isFinite(slot.precipitationProbability) &&
      slot.precipitationProbability >= 0;

    if (!hasValidSlotValues) {
      if (overlapMin > 0) {
        hasMissingOverlapValues = true;
      }
      continue;
    }

    const safeEt0 = Math.max(0, slot.et0 as number);
    const safePrecip = Math.max(0, slot.precipitation as number);
    const safeProb = Math.max(0, Math.min(100, slot.precipitationProbability as number));

    fullDayHourlyEt0 += safeEt0;
    fullDayValidSlotCount += 1;

    if (overlapMin > 0) {
      const fraction = overlapMin / 60;
      coveredRemainingMinutes += overlapMin;
      remainingEt0 += safeEt0 * fraction;

      const proratedPrecip = safePrecip * fraction;
      remainingPrecipRaw += proratedPrecip;
      if (safeProb > maxFutureProb) {
        maxFutureProb = safeProb;
      }
      if (proratedPrecip > 0) {
        rainWeightedProbSum += proratedPrecip * safeProb;
        rainWeightTotal += proratedPrecip;
      }
    }
  }

  const coverageRatio =
    expectedRemainingMinutes > 0 ? coveredRemainingMinutes / expectedRemainingMinutes : 1;
  const isComplete =
    expectedRemainingMinutes <= 0
      ? true
      : !hasMissingOverlapValues &&
        coveredRemainingMinutes > 0 &&
        (coveredRemainingMinutes >= expectedRemainingMinutes - 1 ||
          (expectedRemainingMinutes >= 240 && coveredRemainingMinutes >= expectedRemainingMinutes - 60) ||
          coverageRatio >= 0.85);

  const effectiveRainProb =
    rainWeightTotal > 0 ? rainWeightedProbSum / rainWeightTotal : maxFutureProb;

  return {
    isComplete,
    remainingEt0,
    fullDayHourlyEt0,
    fullDayValidSlotCount,
    remainingPrecipRaw,
    effectiveRainProb,
    coveredRemainingMinutes,
    expectedRemainingMinutes,
  };
};

export const formatShortIsoDate = (isoDate: string, lang: Language): string => {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  try {
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (lang === 'en') {
      return dt.toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        timeZone: 'UTC',
      });
    }
    return `${String(d).padStart(2, '0')}.${String(mo).padStart(2, '0')}`;
  } catch {
    return `${String(d).padStart(2, '0')}.${String(mo).padStart(2, '0')}`;
  }
};

const formatLocalizedDayLabel = (dayOffset: number, isoDate: string, lang: Language): string => {
  const shortDate = formatShortIsoDate(isoDate, lang);
  if (lang === 'en') {
    if (dayOffset === 0) return 'Today';
    if (dayOffset === 1) return 'Tomorrow';
    if (dayOffset === 2) return `In 2 days (${shortDate})`;
    return `Day ${dayOffset} (${shortDate})`;
  }
  if (dayOffset === 0) return 'Сьогодні';
  if (dayOffset === 1) return 'Завтра';
  if (dayOffset === 2) return `Післязавтра (${shortDate})`;
  return `День ${dayOffset} (${shortDate})`;
};

const formatNextIrrigationPhrase = (
  daysUntil: number | null,
  horizonEndDate: string | null,
  lang: Language
): string => {
  if (lang === 'en') {
    if (daysUntil === null) {
      return horizonEndDate
        ? `After ${formatShortIsoDate(horizonEndDate, 'en')}`
        : 'Forecast unavailable';
    }
    if (daysUntil <= 0) return 'Today';
    if (daysUntil === 1) return 'Tomorrow';
    return `In ${daysUntil} days`;
  }
  if (daysUntil === null) {
    return horizonEndDate
      ? `Після ${formatShortIsoDate(horizonEndDate, 'ua')}`
      : 'Немає прогнозу погоди';
  }
  if (daysUntil <= 0) return 'Сьогодні';
  if (daysUntil === 1) return 'Завтра';
  if (daysUntil === 2) return 'Післязавтра';
  if (daysUntil === 3) return 'Через 3 дні';
  if (daysUntil === 4) return 'Через 4 дні';
  return `Через ${daysUntil} днів`;
};

const WEATHER_STATE_RANK: Record<WeatherForecastState, number> = {
  fresh: 0,
  cached: 1,
  stale: 2,
  unavailable: 3,
};

const isValidDailyWeatherValues = (day: DailyWeatherForecast | null | undefined): boolean => {
  if (!day) return false;
  return (
    typeof day.et0 === 'number' &&
    Number.isFinite(day.et0) &&
    day.et0 >= 0 &&
    typeof day.precipitationSum === 'number' &&
    Number.isFinite(day.precipitationSum) &&
    day.precipitationSum >= 0 &&
    typeof day.precipitationProbabilityMax === 'number' &&
    Number.isFinite(day.precipitationProbabilityMax) &&
    day.precipitationProbabilityMax >= 0
  );
};

export interface ForecastInput {
  evaluation: MoistureEvaluation | null;
  calibration?: SensorCalibration;
  dailyForecast?: DailyWeatherForecast[];
  hourlyForecast?: HourlyWeatherForecast[];
  /** Explicit weather freshness state from weatherService ('fresh' | 'cached' | 'stale' | 'unavailable') */
  weatherState?: WeatherForecastState;
  /** Epoch ms when weather data was fetched from Open-Meteo */
  weatherUpdatedAt?: number | null;
  /** Reference current timestamp (ms) for freshness evaluation (defaults to Date.now()) */
  nowMs?: number;
  /** Last 24h valid VWC (%) measurements for agronomic fallback when weather is stale/unavailable */
  recentVwcPoints?: SparklinePoint[];
  /** Epoch ms, Date, or ISO string of the station's last valid moisture measurement */
  measurementTimestamp?: number | Date | string | null;
  /** IANA timezone of the field (e.g. "Europe/Kyiv") */
  timeZone?: string | null;
  /** Optional UTC offset in seconds (fallback if IANA timezone is omitted) */
  utcOffsetSeconds?: number | null;
  manualThresholdAwPct?: number;
  sensorTempC?: number | null;
  isOffline?: boolean;
  isError?: boolean;
  lang?: Language;
}

/**
 * FAO-56 root-zone water balance & next irrigation date predictor with weather freshness validation
 * and 24h VWC drying-trend fallback.
 *   - Uses Open-Meteo weather ONLY when state is 'fresh' (<=30m) or 'cached' (<=6h) and values are valid.
 *   - Never uses 'stale' (6–24h) or 'unavailable' (>24h / missing) weather as a reliable irrigation date.
 *   - Current day (dayIndex = 0): accounts ONLY for remaining ETc and effective precipitation
 *     strictly after the station's last valid measurement timestamp (Open-Meteo preceding-hour slots).
 *   - Subsequent days (dayIndex = 1, 2, ...): daily FAO-56 water balance.
 *   - When weather is stale/unavailable and moisture is above threshold, uses 24h VWC drying dynamics
 *     only if measurements are sufficient and post-drainage drying trend is steady; otherwise reports
 *     an independent forecast_unavailable status ("Дата поливу невизначена").
 */
export const computeIrrigationForecast = ({
  evaluation,
  calibration,
  dailyForecast = [],
  hourlyForecast = [],
  weatherState,
  weatherUpdatedAt = null,
  nowMs = Date.now(),
  recentVwcPoints,
  measurementTimestamp = null,
  timeZone = null,
  utcOffsetSeconds = null,
  manualThresholdAwPct,
  sensorTempC = null,
  isOffline = false,
  isError = false,
  lang = 'ua',
}: ForecastInput): IrrigationForecastResult => {
  const isEn = lang === 'en';
  const agro = resolveStationAgronomics(calibration, manualThresholdAwPct);
  const localizedCropName = getLocalizedCropName(agro.cropId, lang, calibration?.cropName);
  const localizedStageName = getLocalizedStageName(agro.cropId, agro.stageId, lang, agro.isNurseryMode);
  const localizedSoilName = getLocalizedSoilName(agro.soilId, lang);
  const validSensorTempC =
    sensorTempC !== undefined && sensorTempC !== null && !isNaN(sensorTempC)
      ? parseFloat(Number(sensorTempC).toFixed(1))
      : null;

  const measurementTsMs = normalizeMeasurementTimestampMs(measurementTimestamp) ?? nowMs;
  const fieldNow = resolveFieldLocalDateTime(measurementTsMs, timeZone, utcOffsetSeconds);
  const todayIso = fieldNow.isoDate;

  const alerts: string[] = [];

  if (agro.isNurseryMode) {
    alerts.push(
      isEn
        ? `Nursery mode (seedlings): shallow root zone (Zr = ${agro.rootDepthCm} cm) and tighter moisture threshold (p = ${agro.stageP.toFixed(2)}) for trays and seedling beds.`
        : `Режим «Розсадник» (розсада): поверхнева коренева зона (Zr = ${agro.rootDepthCm} см) і підвищена чутливість до підсихання субстрату (p = ${agro.stageP.toFixed(2)}).`
    );
  }

  if (agro.cultivationType === 'greenhouse') {
    if (validSensorTempC !== null) {
      alerts.push(
        isEn
          ? `Greenhouse mode (T_sensor = ${validSensorTempC.toFixed(1)}°C, K_gh = ${agro.greenhouseFactor.toFixed(2)}): ETc is computed from live sensor temperature and solar radiation (FAO-56); outdoor rainfall is excluded (P_eff = 0).`
          : `Режим теплиці (T_датч = ${validSensorTempC.toFixed(1)}°C, K_тепл = ${agro.greenhouseFactor.toFixed(2)}): ETc розраховано за температурою датчика та сонячною радіацією (FAO-56), зовнішні опади не враховуються (P_еф = 0).`
      );
    } else {
      alerts.push(
        isEn
          ? `Greenhouse mode (K_gh = ${agro.greenhouseFactor.toFixed(2)}): no live sensor temperature available — using outdoor ET₀ × K_gh; outdoor rainfall is excluded (P_eff = 0).`
          : `Режим теплиці (K_тепл = ${agro.greenhouseFactor.toFixed(2)}): немає показів температури з датчика — використано зовнішній ET₀ × K_тепл; опади не враховуються (P_еф = 0).`
      );
    }
  }

  // Align daily forecast with field local calendar date (skip past dates before todayIso)
  const dailyByOffset = new Map<number, DailyWeatherForecast>();
  for (let i = 0; i < dailyForecast.length; i++) {
    const entry = dailyForecast[i];
    if (!entry || typeof entry.date !== 'string') continue;
    const offset = diffCalendarDays(todayIso, entry.date);
    if (offset === null || offset < 0) continue;
    if (!dailyByOffset.has(offset)) {
      dailyByOffset.set(offset, entry);
    }
  }

  const todayDailyRaw = dailyByOffset.get(0) ?? null;
  const todayDaily = isValidDailyWeatherValues(todayDailyRaw) ? todayDailyRaw : null;
  const futureDailyEntriesAll = Array.from(dailyByOffset.entries())
    .filter(([offset]) => offset >= 1)
    .sort((a, b) => a[0] - b[0])
    .slice(0, 6);

  // Resolve weather freshness state (taking the stricter of explicit weatherState and fetchedAt age)
  let effectiveWeatherState: WeatherForecastState;
  const hasRawWeatherPayload = Boolean(
    todayDailyRaw || futureDailyEntriesAll.length > 0 || hourlyForecast.length > 0
  );

  if (weatherState !== undefined) {
    effectiveWeatherState = weatherState;
    if (typeof weatherUpdatedAt === 'number' && Number.isFinite(weatherUpdatedAt)) {
      const ageDerived = classifyWeatherAgeState(weatherUpdatedAt, nowMs);
      if (WEATHER_STATE_RANK[ageDerived] > WEATHER_STATE_RANK[effectiveWeatherState]) {
        effectiveWeatherState = ageDerived;
      }
    }
  } else if (typeof weatherUpdatedAt === 'number' && Number.isFinite(weatherUpdatedAt)) {
    effectiveWeatherState = classifyWeatherAgeState(weatherUpdatedAt, nowMs);
  } else {
    effectiveWeatherState = hasRawWeatherPayload ? 'fresh' : 'unavailable';
  }

  const normalizedWeatherUpdatedAt =
    typeof weatherUpdatedAt === 'number' && Number.isFinite(weatherUpdatedAt) && weatherUpdatedAt > 0
      ? weatherUpdatedAt
      : null;

  const isWeatherFreshOrCached =
    effectiveWeatherState === 'fresh' || effectiveWeatherState === 'cached';

  const hourlySummary: TodayHourlyRemainderSummary = isWeatherFreshOrCached
    ? computeTodayHourlyRemainder(hourlyForecast, todayIso, fieldNow.minutesOfDay)
    : {
        isComplete: false,
        remainingEt0: 0,
        fullDayHourlyEt0: 0,
        fullDayValidSlotCount: 0,
        remainingPrecipRaw: 0,
        effectiveRainProb: 0,
        coveredRemainingMinutes: 0,
        expectedRemainingMinutes: 0,
      };

  const usingManualEtc = agro.manualDailyEtcMm !== null;

  const outdoorEt0Today: number | null =
    isWeatherFreshOrCached && todayDaily && typeof todayDaily.et0 === 'number'
      ? parseFloat(todayDaily.et0.toFixed(2))
      : isWeatherFreshOrCached && hourlySummary.fullDayValidSlotCount === 24
      ? parseFloat(hourlySummary.fullDayHourlyEt0.toFixed(2))
      : null;

  const greenhouseCalibrationStatus: GreenhouseCalibrationStatus =
    agro.cultivationType !== 'greenhouse'
      ? usingManualEtc
        ? 'manual_etc'
        : 'not_applicable'
      : usingManualEtc
      ? 'manual_etc'
      : agro.greenhouseFactorCalibrated
      ? 'calibrated'
      : 'experimental';

  const etcOptions: DailyEtcOptions = {
    kcIncludesGreenhouseAdjustment: agro.kcIncludesGreenhouseAdjustment,
    manualDailyEtcMm: agro.manualDailyEtcMm,
  };

  // Full potential daily ETc for today's FAO-56 dynamic threshold (NEVER uses partial remainder ETc)
  const fullDailyEtcToday: number | null = usingManualEtc
    ? agro.manualDailyEtcMm
    : isWeatherFreshOrCached && todayDaily
    ? calculateDailyEtc(
        todayDaily,
        agro.kc,
        agro.cultivationType,
        agro.greenhouseFactor,
        validSensorTempC,
        etcOptions
      )
    : isWeatherFreshOrCached && hourlySummary.fullDayValidSlotCount === 24
    ? parseFloat(
        Math.max(
          0,
          hourlySummary.fullDayHourlyEt0 * agro.kc * agro.effectiveGreenhouseFactor
        ).toFixed(2)
      )
    : null;

  const effectiveManualAw =
    manualThresholdAwPct !== undefined
      ? manualThresholdAwPct
      : calibration?.allowableDepletionPct !== undefined
      ? 100 - calibration.allowableDepletionPct
      : 70;

  const todayThreshold = calculateDynamicFao56Threshold({
    pBase: agro.baseP,
    soilThresholds: agro.soilThresholds,
    thresholdMode: agro.thresholdMode,
    dailyEtcMm: fullDailyEtcToday,
    weatherValid: usingManualEtc || (isWeatherFreshOrCached && fullDailyEtcToday !== null),
    manualThresholdAwPct: effectiveManualAw,
    cultivationType: agro.cultivationType,
    greenhouseDynamicAllowed: agro.greenhouseDynamicAllowed,
    lang,
  });

  const greenhouseMeta = {
    greenhouseType: agro.cultivationType === 'greenhouse' ? agro.greenhouseType : undefined,
    greenhouseFactor: agro.greenhouseFactor,
    effectiveGreenhouseFactor: agro.effectiveGreenhouseFactor,
    greenhouseFactorCalibrated: agro.greenhouseFactorCalibrated,
    kcIncludesGreenhouseAdjustment: agro.kcIncludesGreenhouseAdjustment,
    manualDailyEtcMm: agro.manualDailyEtcMm,
    usingManualEtc,
    outdoorEt0Today,
    greenhouseCalibrationStatus,
  };

  // Case 1: Station is in relative (uncalibrated) mode — NEVER apply physical AW / FAO-56 threshold formulas
  if ((calibration?.mode || 'relative') !== 'agronomic') {
    const hasAnyValidWeather =
      isWeatherFreshOrCached &&
      (Boolean(todayDaily) || futureDailyEntriesAll.some(([, d]) => isValidDailyWeatherValues(d)));

    return {
      status: 'not_calibrated',
      statusLabelUk: isEn ? 'Agronomic mode required' : 'Потрібен агрономічний режим',
      nextIrrigationLabelUk: isEn ? 'Not configured' : 'Не налаштовано',
      nextIrrigationDate: null,
      forecastHorizonEndDate: null,
      daysUntilIrrigation: null,
      weatherState: hasAnyValidWeather ? effectiveWeatherState : effectiveWeatherState === 'stale' ? 'stale' : 'unavailable',
      weatherUpdatedAt: normalizedWeatherUpdatedAt,
      forecastSource: 'none',
      forecastConfidence: 'none',
      forecastAvailability: 'unavailable',
      fallbackHoursToThreshold: null,
      fallbackDropPer24h: null,
      currentVwc: null,
      thresholdMode: agro.thresholdMode,
      baseP: agro.baseP,
      baseThresholdAwPct: agro.baseThresholdAwPct,
      baseThresholdVwc: agro.baseThresholdVwc,
      thresholdAwPct: agro.baseThresholdAwPct,
      thresholdVwc: agro.baseThresholdVwc,
      thresholdDynamicApplied: false,
      thresholdFallbackToStatic: false,
      thresholdAdjustmentReasonUk: isEn
        ? 'Relative mode — physical AW / FAO-56 threshold formulas are not applied'
        : 'Відносний режим — формули фізичної доступної води AW та FAO-56 не застосовуються',
      fcVwc: agro.soilThresholds.fc,
      pwpVwc: agro.soilThresholds.pwp,
      waterReserveMm: null,
      waterReserveM3Ha: null,
      dailyEtcToday: fullDailyEtcToday,
      dailyEtcM3HaToday:
        fullDailyEtcToday !== null ? parseFloat((fullDailyEtcToday * 10).toFixed(1)) : null,
      remainingEtcToday: null,
      todayForecastLimited: true,
      weatherForecastAvailable: hasAnyValidWeather,
      measurementTimestampMs: measurementTsMs,
      timeZone,
      adjustedP: agro.baseP,
      kc: agro.kc,
      ...greenhouseMeta,
      sensorTempC: validSensorTempC,
      rootDepthCm: agro.rootDepthCm,
      cultivationType: agro.cultivationType,
      isNurseryMode: agro.isNurseryMode,
      daysSincePlanting: agro.daysSincePlanting,
      vegetationDays: agro.isAutoStage ? agro.vegetationDays : null,
      stageProgressPct: agro.stageProgressPct,
      isAutoStage: agro.isAutoStage,
      cropName: localizedCropName,
      stageName: localizedStageName,
      soilName: localizedSoilName,
      currentState: null,
      forecastDays: [],
      days: [],
      recommendationUk: isEn
        ? 'Enable "Agronomic AW%" mode in Configuration and set sensor calibration points, soil type, and crop for an accurate irrigation forecast.'
        : 'Увімкніть режим «Агрономічний AW%» у Конфігурації та задайте опорні точки датчика, ґрунт і культуру для точного прогнозу дати поливу.',
      alerts,
    };
  }

  // Inform user when dynamic FAO-56 threshold falls back to static base threshold
  if (agro.thresholdMode === 'dynamic' && todayThreshold.fallbackToStatic) {
    if (agro.cultivationType === 'greenhouse' && !agro.greenhouseDynamicAllowed) {
      alerts.push(
        isEn
          ? `Greenhouse dynamic threshold is inactive until K_gh (${agro.greenhouseFactor.toFixed(2)}) is verified/calibrated or manual daily ETc is provided — static threshold (${todayThreshold.baseThresholdAwPct}% AW / ${todayThreshold.baseThresholdVwc}% VWC) is used.`
          : `Динамічний поріг у теплиці не застосовано, доки коефіцієнт K_gh (${agro.greenhouseFactor.toFixed(2)}) не відкалібровано або не введено ручну ETc — використано статичний поріг (${todayThreshold.baseThresholdAwPct}% AW / ${todayThreshold.baseThresholdVwc}% VWC).`
      );
    } else {
      alerts.push(
        isEn
          ? `Dynamic FAO-56 threshold fallback: reliable daily ET₀ is unavailable (${effectiveWeatherState === 'stale' ? 'stale forecast' : 'no weather data'}), so the static base threshold (${todayThreshold.baseThresholdAwPct}% AW / ${todayThreshold.baseThresholdVwc}% VWC) is used.`
          : `Обмеження прогнозу (динамічний поріг FAO-56): достовірні метеодані ET₀ відсутні (${effectiveWeatherState === 'stale' ? 'застарілий прогноз' : 'немає метеоданих'}), тому використано статичний базовий поріг (${todayThreshold.baseThresholdAwPct}% AW / ${todayThreshold.baseThresholdVwc}% VWC).`
      );
    }
  }

  // Case 2: Sensor offline, error, AIR, OUT_OF_RANGE, or missing VWC (highest priority — overrides weather)
  if (
    isOffline ||
    isError ||
    !evaluation ||
    evaluation.state === 'AIR' ||
    evaluation.state === 'OUT_OF_RANGE' ||
    evaluation.vwc === null
  ) {
    const reason = isOffline
      ? isEn
        ? 'Sensor is offline (no data for over 90 min).'
        : 'Датчик офлайн (немає даних понад 90 хв).'
      : isError
      ? isEn
        ? 'No fresh sensor readings for over 30 min.'
        : 'Немає свіжих даних датчика протягом 30 хв.'
      : evaluation?.state === 'AIR'
      ? isEn
        ? 'Sensor is in air — lost contact with soil.'
        : 'Датчик у повітрі — втрачено контакт із ґрунтом.'
      : evaluation?.state === 'OUT_OF_RANGE'
      ? isEn
        ? 'Sensor reading is out of calibrated range.'
        : 'Показник датчика поза відкаліброваним діапазоном.'
      : isEn
      ? 'Insufficient calibration data to compute VWC.'
      : 'Недостатньо даних калібрування для обчислення VWC.';

    const hasAnyValidWeather =
      isWeatherFreshOrCached &&
      (Boolean(todayDaily) || futureDailyEntriesAll.some(([, d]) => isValidDailyWeatherValues(d)));

    return {
      status: 'sensor_error',
      statusLabelUk: isEn ? 'No reliable data' : 'Немає достовірних даних',
      nextIrrigationLabelUk: isEn ? 'Unavailable' : 'Невизначено',
      nextIrrigationDate: null,
      forecastHorizonEndDate: null,
      daysUntilIrrigation: null,
      weatherState: hasAnyValidWeather ? effectiveWeatherState : effectiveWeatherState === 'stale' ? 'stale' : 'unavailable',
      weatherUpdatedAt: normalizedWeatherUpdatedAt,
      forecastSource: 'none',
      forecastConfidence: 'none',
      forecastAvailability: 'unavailable',
      fallbackHoursToThreshold: null,
      fallbackDropPer24h: null,
      currentVwc: null,
      thresholdMode: todayThreshold.thresholdMode,
      baseP: todayThreshold.baseP,
      baseThresholdAwPct: todayThreshold.baseThresholdAwPct,
      baseThresholdVwc: todayThreshold.baseThresholdVwc,
      thresholdAwPct: todayThreshold.thresholdAwPct,
      thresholdVwc: todayThreshold.thresholdVwc,
      thresholdDynamicApplied: todayThreshold.isDynamicApplied,
      thresholdFallbackToStatic: todayThreshold.fallbackToStatic,
      thresholdAdjustmentReasonUk: todayThreshold.reasonUk,
      fcVwc: agro.soilThresholds.fc,
      pwpVwc: agro.soilThresholds.pwp,
      waterReserveMm: null,
      waterReserveM3Ha: null,
      dailyEtcToday: fullDailyEtcToday,
      dailyEtcM3HaToday:
        fullDailyEtcToday !== null ? parseFloat((fullDailyEtcToday * 10).toFixed(1)) : null,
      remainingEtcToday: null,
      todayForecastLimited: true,
      weatherForecastAvailable: hasAnyValidWeather,
      measurementTimestampMs: measurementTsMs,
      timeZone,
      adjustedP: todayThreshold.adjustedP,
      kc: agro.kc,
      ...greenhouseMeta,
      sensorTempC: validSensorTempC,
      rootDepthCm: agro.rootDepthCm,
      cultivationType: agro.cultivationType,
      isNurseryMode: agro.isNurseryMode,
      daysSincePlanting: agro.daysSincePlanting,
      vegetationDays: agro.isAutoStage ? agro.vegetationDays : null,
      stageProgressPct: agro.stageProgressPct,
      isAutoStage: agro.isAutoStage,
      cropName: localizedCropName,
      stageName: localizedStageName,
      soilName: localizedSoilName,
      currentState: null,
      forecastDays: [],
      days: [],
      recommendationUk: isEn
        ? `${reason} Irrigation forecast will resume automatically once valid readings arrive.`
        : `${reason} Прогноз поливу відновиться автоматично після надходження коректних даних.`,
      alerts: [reason, ...alerts],
    };
  }

  const currentVwc = evaluation.vwc;
  const zrMeters = agro.rootDepthCm / 100;
  const initialReserveMm = calculateWaterReserveMm(
    currentVwc,
    todayThreshold.thresholdVwc,
    agro.rootDepthCm,
    agro.soilThresholds.fc
  );
  const initialReserveM3Ha = parseFloat((initialReserveMm * 10).toFixed(0));
  const thresholdAlreadyReached = initialReserveMm <= 0;

  if (currentVwc > agro.soilThresholds.fc + 0.1) {
    const excessVwc = parseFloat((currentVwc - agro.soilThresholds.fc).toFixed(1));
    alerts.push(
      isEn
        ? `Moisture above FC (+${excessVwc}% VWC — gravitational drainage): only water retained up to FC (${initialReserveMm.toFixed(1)} mm) is counted as reserve.`
        : `Вологість вище FC (+${excessVwc}% VWC — гравітаційний дренаж): у запасі води враховано лише утримувану вологу до FC (${initialReserveMm.toFixed(1)} мм).`
    );
  }

  // Separated current measured state (never conflated with end-of-today remainder forecast)
  const currentState: WaterBalanceDay = {
    dayIndex: 0,
    isCurrentState: true,
    isTodayRemainder: false,
    isLimited: false,
    targetTimestampMs: measurementTsMs,
    date: todayIso,
    labelUk: isEn ? 'Now' : 'Зараз',
    et0: null,
    effectiveEt0: null,
    etc: null,
    dailyEtcFull: fullDailyEtcToday,
    dayBaseP: todayThreshold.baseP,
    dayAdjustedP: todayThreshold.adjustedP,
    dayThresholdAwPct: todayThreshold.thresholdAwPct,
    dayThresholdVwc: todayThreshold.thresholdVwc,
    thresholdReasonUk: todayThreshold.reasonUk,
    precipitationRaw: null,
    precipitationProb: null,
    effectiveRain: null,
    waterRemainingMm: initialReserveMm,
    projectedVwc: currentVwc,
    projectedAwPct: calculateAvailableWaterPct(currentVwc, agro.soilThresholds),
    needsIrrigation: thresholdAlreadyReached,
    tempMax: todayDailyRaw?.tempMax != null ? Math.round(todayDailyRaw.tempMax) : null,
    tempMin: todayDailyRaw?.tempMin != null ? Math.round(todayDailyRaw.tempMin) : null,
    greenhouseTempC: agro.cultivationType === 'greenhouse' ? validSensorTempC : null,
  };

  const endOfTodayMs =
    measurementTsMs + Math.max(60_000, Math.round((1440 - fieldNow.minutesOfDay) * 60_000));

  const forecastDays: WaterBalanceDay[] = [];
  // Track physically conserved soil water content (capped at FC) so per-day dynamic thresholds compare against true VWC
  let runningEffectiveVwc = Math.min(currentVwc, agro.soilThresholds.fc);
  let firstIrrigationDayIndex: number | null = thresholdAlreadyReached ? 0 : null;
  let firstIrrigationDate: string | null = thresholdAlreadyReached ? todayIso : null;
  let reachesThresholdLaterToday = false;
  let remainingEtcToday: number | null = null;
  let todayForecastLimited = false;
  let hasMissingDailyWeatherValues = false;

  const hasValidFutureDaily = futureDailyEntriesAll.some(([, d]) => isValidDailyWeatherValues(d));
  const hasUsableWeatherData =
    isWeatherFreshOrCached &&
    Boolean(
      (hourlySummary.isComplete &&
        (agro.cultivationType === 'open_field' ||
          Boolean(todayDaily) ||
          hourlySummary.fullDayValidSlotCount === 24)) ||
        hasValidFutureDaily
    );

  // Protected cultivation (greenhouse) model alerts (Req 6, 9, 13, 15)
  if (agro.cultivationType === 'greenhouse') {
    if (usingManualEtc) {
      alerts.push(
        isEn
          ? `Manual daily ETc (${agro.manualDailyEtcMm!.toFixed(2)} mm/day) is active; outdoor precipitation is excluded (EffectiveRain = 0).`
          : `Застосовано ручну добову ETc (${agro.manualDailyEtcMm!.toFixed(2)} мм/добу); зовнішні опади у закритій теплиці не враховуються (EffectiveRain = 0).`
      );
    } else {
      if (agro.greenhouseType === 'heated') {
        alerts.push(
          isEn
            ? 'Heated greenhouse: outdoor ET₀ is insufficient for an accurate forecast (does not reflect indoor heating/microclimate). Enter manual daily ETc for reliable scheduling.'
            : 'Опалювана теплиця: зовнішньої ET₀ недостатньо для достовірного прогнозу (не враховує опалення та мікроклімат). Введіть ручну добову ETc або враховуйте обмежену точність.'
        );
      }
      if (agro.kcIncludesGreenhouseAdjustment) {
        alerts.push(
          isEn
            ? 'Double-correction guard active: Kc already accounts for greenhouse microclimate, so K_gh is not applied twice (effective K_gh = 1.00).'
            : 'Захист від подвійної корекції: коефіцієнт Kc уже враховує умови теплиці, тому K_gh не застосовується повторно (ефект. K_gh = 1.00).'
        );
      } else if (!agro.greenhouseFactorCalibrated) {
        alerts.push(
          isEn
            ? `Greenhouse factor K_gh = ${agro.greenhouseFactor.toFixed(2)} is an experimental uncalibrated starting value — verify and calibrate it for this specific greenhouse.`
            : `Коефіцієнт теплиці K_gh = ${agro.greenhouseFactor.toFixed(2)} є експериментальним стартовим значенням і ще не відкалібрований — уточніть його для цієї теплиці.`
        );
      }
    }
  } else if (usingManualEtc) {
    alerts.push(
      isEn
        ? `Manual daily ETc (${agro.manualDailyEtcMm!.toFixed(2)} mm/day) override is active for this station.`
        : `Для станції задано ручну добову ETc (${agro.manualDailyEtcMm!.toFixed(2)} мм/добу).`
    );
  }

  if (usingManualEtc && agro.manualDailyEtcMm !== null) {
    // Manual daily ETc water balance model (works independently of weather availability — Req 11, 13, 15)
    const manualEtc = agro.manualDailyEtcMm;
    const share =
      isWeatherFreshOrCached && hourlySummary.isComplete && hourlySummary.fullDayHourlyEt0 > 0
        ? Math.max(0, Math.min(1, hourlySummary.remainingEt0 / hourlySummary.fullDayHourlyEt0))
        : Math.max(0, Math.min(1, (1440 - fieldNow.minutesOfDay) / 1440));

    const remEtc = parseFloat((manualEtc * share).toFixed(2));
    const remEt0 =
      isWeatherFreshOrCached && hourlySummary.isComplete
        ? parseFloat(hourlySummary.remainingEt0.toFixed(2))
        : null;
    const remPrecipRaw =
      agro.cultivationType === 'greenhouse'
        ? 0
        : isWeatherFreshOrCached && hourlySummary.isComplete
        ? parseFloat(hourlySummary.remainingPrecipRaw.toFixed(1))
        : 0;
    const remPrecipProb =
      agro.cultivationType === 'greenhouse'
        ? 0
        : isWeatherFreshOrCached && hourlySummary.isComplete
        ? Math.round(hourlySummary.effectiveRainProb)
        : 0;
    const remEffectiveRain =
      agro.cultivationType === 'greenhouse'
        ? 0
        : isWeatherFreshOrCached && hourlySummary.isComplete
        ? calculateEffectiveRainMm(
            hourlySummary.remainingPrecipRaw,
            hourlySummary.effectiveRainProb,
            'open_field'
          )
        : 0;

    remainingEtcToday = remEtc;

    const deltaVwcToday = ((remEffectiveRain - remEtc) / (zrMeters * 1000)) * 100;
    runningEffectiveVwc = Math.min(agro.soilThresholds.fc, runningEffectiveVwc + deltaVwcToday);

    const dayWaterRemainingMm = calculateWaterReserveMm(
      runningEffectiveVwc,
      todayThreshold.thresholdVwc,
      agro.rootDepthCm,
      agro.soilThresholds.fc
    );
    const projectedVwc = parseFloat(
      Math.max(
        agro.soilThresholds.pwp * 0.5,
        Math.min(agro.soilThresholds.sat, runningEffectiveVwc)
      ).toFixed(1)
    );
    const projectedAwPct = calculateAvailableWaterPct(projectedVwc, agro.soilThresholds);
    const needsIrrigation = dayWaterRemainingMm <= 0;

    if (needsIrrigation && firstIrrigationDayIndex === null) {
      firstIrrigationDayIndex = 0;
      firstIrrigationDate = todayIso;
      reachesThresholdLaterToday = true;
    }

    forecastDays.push({
      dayIndex: 0,
      isCurrentState: false,
      isTodayRemainder: true,
      isLimited: false,
      targetTimestampMs: endOfTodayMs,
      date: todayIso,
      labelUk: formatLocalizedDayLabel(0, todayIso, lang),
      et0: remEt0,
      effectiveEt0: null,
      etc: remEtc,
      dailyEtcFull: manualEtc,
      dayBaseP: todayThreshold.baseP,
      dayAdjustedP: todayThreshold.adjustedP,
      dayThresholdAwPct: todayThreshold.thresholdAwPct,
      dayThresholdVwc: todayThreshold.thresholdVwc,
      thresholdReasonUk: todayThreshold.reasonUk,
      precipitationRaw: remPrecipRaw,
      precipitationProb: remPrecipProb,
      effectiveRain: remEffectiveRain,
      waterRemainingMm: dayWaterRemainingMm,
      projectedVwc,
      projectedAwPct,
      needsIrrigation,
      tempMax: todayDailyRaw?.tempMax != null ? Math.round(todayDailyRaw.tempMax) : null,
      tempMin: todayDailyRaw?.tempMin != null ? Math.round(todayDailyRaw.tempMin) : null,
      greenhouseTempC: agro.cultivationType === 'greenhouse' ? validSensorTempC : null,
    });

    const futureDailyByDate = new Map<string, DailyWeatherForecast>();
    futureDailyEntriesAll.forEach(([, d]) => {
      futureDailyByDate.set(d.date, d);
    });

    for (let dayOffset = 1; dayOffset <= 6; dayOffset++) {
      const dateIso = addCalendarDays(todayIso, dayOffset);
      const matchedDay = isWeatherFreshOrCached ? futureDailyByDate.get(dateIso) : undefined;
      const validMatched = matchedDay && isValidDailyWeatherValues(matchedDay) ? matchedDay : undefined;

      const dayPrecip =
        agro.cultivationType === 'greenhouse'
          ? 0
          : validMatched && validMatched.precipitationSum !== null
          ? validMatched.precipitationSum
          : 0;
      const dayProb =
        agro.cultivationType === 'greenhouse'
          ? 0
          : validMatched && validMatched.precipitationProbabilityMax !== null
          ? validMatched.precipitationProbabilityMax
          : 0;
      const effectiveRain = calculateEffectiveRainMm(dayPrecip, dayProb, agro.cultivationType);

      const dayThreshold = calculateDynamicFao56Threshold({
        pBase: agro.baseP,
        soilThresholds: agro.soilThresholds,
        thresholdMode: agro.thresholdMode,
        dailyEtcMm: manualEtc,
        weatherValid: true,
        manualThresholdAwPct: effectiveManualAw,
        cultivationType: agro.cultivationType,
        greenhouseDynamicAllowed: agro.greenhouseDynamicAllowed,
        lang,
      });

      const deltaVwc = ((effectiveRain - manualEtc) / (zrMeters * 1000)) * 100;
      runningEffectiveVwc = Math.min(agro.soilThresholds.fc, runningEffectiveVwc + deltaVwc);

      const dayWaterRemainingMm = calculateWaterReserveMm(
        runningEffectiveVwc,
        dayThreshold.thresholdVwc,
        agro.rootDepthCm,
        agro.soilThresholds.fc
      );
      const projectedVwc = parseFloat(
        Math.max(
          agro.soilThresholds.pwp * 0.5,
          Math.min(agro.soilThresholds.sat, runningEffectiveVwc)
        ).toFixed(1)
      );
      const projectedAwPct = calculateAvailableWaterPct(projectedVwc, agro.soilThresholds);
      const needsIrrigationDay = dayWaterRemainingMm <= 0;

      if (needsIrrigationDay && firstIrrigationDayIndex === null) {
        firstIrrigationDayIndex = dayOffset;
        firstIrrigationDate = dateIso;
      }

      forecastDays.push({
        dayIndex: dayOffset,
        isCurrentState: false,
        isTodayRemainder: false,
        isLimited: false,
        targetTimestampMs: endOfTodayMs + dayOffset * 86_400_000,
        date: dateIso,
        labelUk: formatLocalizedDayLabel(dayOffset, dateIso, lang),
        et0: validMatched && validMatched.et0 !== null ? parseFloat(validMatched.et0.toFixed(2)) : null,
        effectiveEt0: null,
        etc: manualEtc,
        dailyEtcFull: manualEtc,
        dayBaseP: dayThreshold.baseP,
        dayAdjustedP: dayThreshold.adjustedP,
        dayThresholdAwPct: dayThreshold.thresholdAwPct,
        dayThresholdVwc: dayThreshold.thresholdVwc,
        thresholdReasonUk: dayThreshold.reasonUk,
        precipitationRaw:
          agro.cultivationType === 'greenhouse' ? 0 : parseFloat(dayPrecip.toFixed(1)),
        precipitationProb: agro.cultivationType === 'greenhouse' ? 0 : Math.round(dayProb),
        effectiveRain,
        waterRemainingMm: dayWaterRemainingMm,
        projectedVwc,
        projectedAwPct,
        needsIrrigation: needsIrrigationDay,
        tempMax: matchedDay?.tempMax != null ? Math.round(matchedDay.tempMax) : null,
        tempMin: matchedDay?.tempMin != null ? Math.round(matchedDay.tempMin) : null,
        greenhouseTempC: agro.cultivationType === 'greenhouse' ? validSensorTempC : null,
      });
    }
  } else if (effectiveWeatherState === 'stale') {
    todayForecastLimited = true;
    alerts.push(
      isEn
        ? 'Weather forecast is stale (6–24h old) — it is not used as a reliable irrigation date recommendation.'
        : 'Прогноз погоди застарілий (6–24 год) — не використовується як достовірна рекомендація дати поливу.'
    );
  } else if (!hasUsableWeatherData) {
    todayForecastLimited = true;
    effectiveWeatherState = 'unavailable';
    alerts.push(
      isEn
        ? 'Valid weather forecast data is unavailable — weather-based water balance cannot be calculated.'
        : 'Валідні дані прогнозу погоди відсутні — розрахунок водного балансу за погодою недоступний.'
    );
  } else {
    // Day 0 (Today remainder): ONLY remaining ETc & precipitation strictly AFTER measurementTimestamp
    // while threshold uses full daily ETc (todayThreshold)
    const canComputeTodayFromHourly =
      hourlySummary.isComplete &&
      (agro.cultivationType === 'open_field' ||
        Boolean(todayDaily) ||
        hourlySummary.fullDayValidSlotCount === 24);

    if (canComputeTodayFromHourly) {
      let remEt0: number;
      let remEffectiveEt0: number;
      let remEtc: number;
      let remPrecipRaw: number;
      let remPrecipProb: number;
      let remEffectiveRain: number;

      if (agro.cultivationType === 'greenhouse') {
        const fullEffectiveEt0 = todayDaily
          ? calculateEffectiveEt0(
              todayDaily,
              'greenhouse',
              agro.greenhouseFactor,
              validSensorTempC,
              etcOptions
            )
          : parseFloat(
              Math.max(0, hourlySummary.fullDayHourlyEt0 * agro.effectiveGreenhouseFactor).toFixed(2)
            );
        const fullDailyEtc = todayDaily
          ? calculateDailyEtc(
              todayDaily,
              agro.kc,
              'greenhouse',
              agro.greenhouseFactor,
              validSensorTempC,
              etcOptions
            )
          : parseFloat(
              Math.max(
                0,
                hourlySummary.fullDayHourlyEt0 * agro.kc * agro.effectiveGreenhouseFactor
              ).toFixed(2)
            );
        const share =
          hourlySummary.fullDayHourlyEt0 > 0
            ? Math.max(0, Math.min(1, hourlySummary.remainingEt0 / hourlySummary.fullDayHourlyEt0))
            : Math.max(0, Math.min(1, (1440 - fieldNow.minutesOfDay) / 1440));

        remEt0 = parseFloat(hourlySummary.remainingEt0.toFixed(2));
        remEffectiveEt0 = parseFloat((fullEffectiveEt0 * share).toFixed(2));
        remEtc = parseFloat((fullDailyEtc * share).toFixed(2));
        remPrecipRaw = 0;
        remPrecipProb = 0;
        remEffectiveRain = 0;
      } else {
        remEt0 = parseFloat(hourlySummary.remainingEt0.toFixed(2));
        remEffectiveEt0 = remEt0;
        remEtc = parseFloat(Math.max(0, hourlySummary.remainingEt0 * agro.kc).toFixed(2));
        remPrecipRaw = parseFloat(hourlySummary.remainingPrecipRaw.toFixed(1));
        remPrecipProb = Math.round(hourlySummary.effectiveRainProb);
        remEffectiveRain = calculateEffectiveRainMm(
          hourlySummary.remainingPrecipRaw,
          hourlySummary.effectiveRainProb,
          'open_field'
        );
      }

      remainingEtcToday = remEtc;

      const deltaVwcToday = ((remEffectiveRain - remEtc) / (zrMeters * 1000)) * 100;
      runningEffectiveVwc = Math.min(agro.soilThresholds.fc, runningEffectiveVwc + deltaVwcToday);

      const dayWaterRemainingMm = calculateWaterReserveMm(
        runningEffectiveVwc,
        todayThreshold.thresholdVwc,
        agro.rootDepthCm,
        agro.soilThresholds.fc
      );
      const projectedVwc = parseFloat(
        Math.max(
          agro.soilThresholds.pwp * 0.5,
          Math.min(agro.soilThresholds.sat, runningEffectiveVwc)
        ).toFixed(1)
      );
      const projectedAwPct = calculateAvailableWaterPct(projectedVwc, agro.soilThresholds);
      const needsIrrigation = dayWaterRemainingMm <= 0;

      if (needsIrrigation && firstIrrigationDayIndex === null) {
        firstIrrigationDayIndex = 0;
        firstIrrigationDate = todayIso;
        reachesThresholdLaterToday = true;
      }

      forecastDays.push({
        dayIndex: 0,
        isCurrentState: false,
        isTodayRemainder: true,
        isLimited: false,
        targetTimestampMs: endOfTodayMs,
        date: todayIso,
        labelUk: formatLocalizedDayLabel(0, todayIso, lang),
        et0: remEt0,
        effectiveEt0: remEffectiveEt0,
        etc: remEtc,
        dailyEtcFull: fullDailyEtcToday,
        dayBaseP: todayThreshold.baseP,
        dayAdjustedP: todayThreshold.adjustedP,
        dayThresholdAwPct: todayThreshold.thresholdAwPct,
        dayThresholdVwc: todayThreshold.thresholdVwc,
        thresholdReasonUk: todayThreshold.reasonUk,
        precipitationRaw: remPrecipRaw,
        precipitationProb: remPrecipProb,
        effectiveRain: remEffectiveRain,
        waterRemainingMm: dayWaterRemainingMm,
        projectedVwc,
        projectedAwPct,
        needsIrrigation,
        tempMax: todayDailyRaw?.tempMax != null ? Math.round(todayDailyRaw.tempMax) : null,
        tempMin: todayDailyRaw?.tempMin != null ? Math.round(todayDailyRaw.tempMin) : null,
        greenhouseTempC: agro.cultivationType === 'greenhouse' ? validSensorTempC : null,
      });
    } else {
      // Hourly data missing/incomplete: mark today's forecast as limited; NEVER substitute missing values with zeros
      todayForecastLimited = true;
      alerts.push(
        isEn
          ? 'Hourly weather data for the remainder of today is unavailable — today’s forecast is limited.'
          : 'Погодинні дані погоди на залишок поточної доби відсутні — прогноз на сьогодні обмежений.'
      );

      forecastDays.push({
        dayIndex: 0,
        isCurrentState: false,
        isTodayRemainder: true,
        isLimited: true,
        targetTimestampMs: endOfTodayMs,
        date: todayIso,
        labelUk: formatLocalizedDayLabel(0, todayIso, lang),
        et0: null,
        effectiveEt0: null,
        etc: null,
        dailyEtcFull: fullDailyEtcToday,
        dayBaseP: todayThreshold.baseP,
        dayAdjustedP: todayThreshold.adjustedP,
        dayThresholdAwPct: todayThreshold.thresholdAwPct,
        dayThresholdVwc: todayThreshold.thresholdVwc,
        thresholdReasonUk: todayThreshold.reasonUk,
        precipitationRaw: agro.cultivationType === 'greenhouse' ? 0 : null,
        precipitationProb: agro.cultivationType === 'greenhouse' ? 0 : null,
        effectiveRain: agro.cultivationType === 'greenhouse' ? 0 : null,
        waterRemainingMm: initialReserveMm,
        projectedVwc: currentVwc,
        projectedAwPct: calculateAvailableWaterPct(currentVwc, agro.soilThresholds),
        needsIrrigation: initialReserveMm <= 0,
        tempMax: todayDailyRaw?.tempMax != null ? Math.round(todayDailyRaw.tempMax) : null,
        tempMin: todayDailyRaw?.tempMin != null ? Math.round(todayDailyRaw.tempMin) : null,
        greenhouseTempC: agro.cultivationType === 'greenhouse' ? validSensorTempC : null,
      });
    }

    // Subsequent calendar days: dayIndex = 1 (tomorrow), 2 (day after tomorrow), ...
    // Each day computes its own threshold according to that day's projected full daily ETc.
    // Stop cumulative projection if a day has missing ET0 or precipitation (never fabricate 0).
    for (let idx = 0; idx < futureDailyEntriesAll.length; idx++) {
      const [dayOffset, day] = futureDailyEntriesAll[idx];
      if (!isValidDailyWeatherValues(day)) {
        hasMissingDailyWeatherValues = true;
        alerts.push(
          isEn
            ? `Missing weather values (ET₀ or precipitation) for ${formatShortIsoDate(day.date, 'en')} — forecast horizon truncated.`
            : `Відсутні погодні значення (ET₀ або опади) на ${formatShortIsoDate(day.date, 'ua')} — горизонт прогнозу обмежено.`
        );
        break;
      }

      const dayEt0 = day.et0 as number;
      const dayPrecip = day.precipitationSum as number;
      const dayProb = day.precipitationProbabilityMax as number;

      const effectiveEt0 = calculateEffectiveEt0(
        day,
        agro.cultivationType,
        agro.greenhouseFactor,
        validSensorTempC,
        etcOptions
      );
      const etc = calculateDailyEtc(
        day,
        agro.kc,
        agro.cultivationType,
        agro.greenhouseFactor,
        validSensorTempC,
        etcOptions
      );
      const effectiveRain = calculateEffectiveRainMm(
        dayPrecip,
        dayProb,
        agro.cultivationType
      );

      // Compute separate threshold for this forecast day using its full daily ETc
      const dayThreshold = calculateDynamicFao56Threshold({
        pBase: agro.baseP,
        soilThresholds: agro.soilThresholds,
        thresholdMode: agro.thresholdMode,
        dailyEtcMm: etc,
        weatherValid: true,
        manualThresholdAwPct: effectiveManualAw,
        cultivationType: agro.cultivationType,
        greenhouseDynamicAllowed: agro.greenhouseDynamicAllowed,
        lang,
      });

      const deltaVwc = ((effectiveRain - etc) / (zrMeters * 1000)) * 100;
      runningEffectiveVwc = Math.min(agro.soilThresholds.fc, runningEffectiveVwc + deltaVwc);

      const dayWaterRemainingMm = calculateWaterReserveMm(
        runningEffectiveVwc,
        dayThreshold.thresholdVwc,
        agro.rootDepthCm,
        agro.soilThresholds.fc
      );
      const projectedVwc = parseFloat(
        Math.max(
          agro.soilThresholds.pwp * 0.5,
          Math.min(agro.soilThresholds.sat, runningEffectiveVwc)
        ).toFixed(1)
      );
      const projectedAwPct = calculateAvailableWaterPct(projectedVwc, agro.soilThresholds);
      const needsIrrigation = dayWaterRemainingMm <= 0;

      if (needsIrrigation && firstIrrigationDayIndex === null) {
        firstIrrigationDayIndex = dayOffset;
        firstIrrigationDate = day.date;
      }

      forecastDays.push({
        dayIndex: dayOffset,
        isCurrentState: false,
        isTodayRemainder: false,
        isLimited: false,
        targetTimestampMs: endOfTodayMs + dayOffset * 86_400_000,
        date: day.date,
        labelUk: formatLocalizedDayLabel(dayOffset, day.date, lang),
        et0: parseFloat(dayEt0.toFixed(2)),
        effectiveEt0,
        etc,
        dailyEtcFull: etc,
        dayBaseP: dayThreshold.baseP,
        dayAdjustedP: dayThreshold.adjustedP,
        dayThresholdAwPct: dayThreshold.thresholdAwPct,
        dayThresholdVwc: dayThreshold.thresholdVwc,
        thresholdReasonUk: dayThreshold.reasonUk,
        precipitationRaw:
          agro.cultivationType === 'greenhouse'
            ? 0
            : parseFloat(dayPrecip.toFixed(1)),
        precipitationProb:
          agro.cultivationType === 'greenhouse'
            ? 0
            : Math.round(dayProb),
        effectiveRain,
        waterRemainingMm: dayWaterRemainingMm,
        projectedVwc,
        projectedAwPct,
        needsIrrigation,
        tempMax: day.tempMax != null ? Math.round(day.tempMax) : null,
        tempMin: day.tempMin != null ? Math.round(day.tempMin) : null,
        greenhouseTempC: agro.cultivationType === 'greenhouse' ? validSensorTempC : null,
      });
    }
  }

  // Weather alerts based ONLY on valid non-limited future/remaining forecast days (never past rain, never greenhouse rain!)
  const heavyRainDay = forecastDays.find(
    (d) =>
      !d.isLimited &&
      agro.cultivationType === 'open_field' &&
      d.precipitationRaw !== null &&
      d.precipitationRaw >= 12 &&
      (d.precipitationProb ?? 0) >= 55
  );
  if (heavyRainDay && heavyRainDay.precipitationRaw !== null) {
    const shortDate = formatShortIsoDate(heavyRainDay.date, lang);
    alerts.push(
      isEn
        ? `Heavy rain expected on ${shortDate} (${heavyRainDay.precipitationRaw.toFixed(1)} mm, ${heavyRainDay.precipitationProb ?? 0}%).`
        : `Очікується сильний дощ ${shortDate} (${heavyRainDay.precipitationRaw.toFixed(1)} мм, ${heavyRainDay.precipitationProb ?? 0}%).`
    );
  }

  const hotDay = forecastDays.find(
    (d) =>
      !d.isLimited &&
      ((d.tempMax !== null && d.tempMax >= 32) ||
        (d.et0 !== null && d.et0 >= 6.0))
  );
  if (hotDay) {
    const shortDate = formatShortIsoDate(hotDay.date, lang);
    const details: string[] = [];
    if (hotDay.tempMax !== null) {
      details.push(
        isEn
          ? `up to +${Math.round(hotDay.tempMax)}°C`
          : `до +${Math.round(hotDay.tempMax)}°C`
      );
    }
    if (hotDay.et0 !== null) {
      details.push(
        isEn
          ? `ET₀ ${hotDay.et0.toFixed(1)} mm`
          : `ET₀ ${hotDay.et0.toFixed(1)} мм`
      );
    }
    const detailsText = details.length > 0 ? ` (${details.join(', ')})` : '';
    alerts.push(
      isEn
        ? `High evapotranspiration expected on ${shortDate}${detailsText}.`
        : `Підвищене випаровування ${shortDate}${detailsText}.`
    );
  }

  const validProjectedDays = forecastDays.filter((d) => !d.isLimited);
  const weatherForecastAvailable = isWeatherFreshOrCached && validProjectedDays.length > 0;
  const forecastReady = usingManualEtc || weatherForecastAvailable;
  const forecastHorizonEndDate =
    forecastReady && validProjectedDays.length > 0
      ? validProjectedDays[validProjectedDays.length - 1].date
      : null;

  // If forecast is NOT available and moisture is above threshold, try 24h VWC drying dynamics fallback
  let fallbackHoursToThreshold: number | null = null;
  let fallbackDropPer24h: number | null = null;
  let fallbackReliable = false;

  if (!forecastReady && !thresholdAlreadyReached) {
    const vwcDynamics = estimateRelativeThresholdDynamics(
      recentVwcPoints,
      currentVwc,
      todayThreshold.thresholdVwc,
      MIN_MEANINGFUL_VWC_DROP_PER_HOUR,
      { scale: 'vwc', fcVwc: agro.soilThresholds.fc }
    );
    if (vwcDynamics.isReliable && vwcDynamics.hoursToThreshold !== null) {
      fallbackReliable = true;
      fallbackHoursToThreshold = vwcDynamics.hoursToThreshold;
      fallbackDropPer24h = vwcDynamics.dropPer24h;
    }
  }

  const days: WaterBalanceDay[] = forecastReady
    ? [currentState, ...forecastDays]
    : [currentState];

  const dailyEtcToday = fullDailyEtcToday;
  const dailyEtcM3HaToday =
    dailyEtcToday !== null ? parseFloat((dailyEtcToday * 10).toFixed(1)) : null;

  let status: IrrigationForecastResult['status'] = 'ok';
  let statusLabelUk = isEn ? 'Moisture OK' : 'Волога в нормі';
  let nextIrrigationLabelUk = formatNextIrrigationPhrase(
    firstIrrigationDayIndex,
    forecastHorizonEndDate,
    lang
  );
  let recommendationUk = '';
  let forecastSource: ForecastSource = 'none';
  let forecastConfidence: ForecastConfidence = 'none';
  let forecastAvailability: ForecastAvailability = 'unavailable';

  // Determine source, confidence, and independent availability
  if (usingManualEtc) {
    forecastSource = 'manual_etc';
    forecastAvailability = 'available';
    forecastConfidence =
      agro.cultivationType === 'greenhouse' || isWeatherFreshOrCached ? 'high' : 'medium';
  } else if (weatherForecastAvailable) {
    forecastSource = todayForecastLimited ? 'open_meteo_daily' : 'open_meteo_hourly_daily';
    forecastAvailability =
      todayForecastLimited || hasMissingDailyWeatherValues ? 'limited' : 'available';
    if (effectiveWeatherState === 'fresh' && !todayForecastLimited && !hasMissingDailyWeatherValues) {
      forecastConfidence = 'high';
    } else if (effectiveWeatherState === 'cached' && todayForecastLimited) {
      forecastConfidence = 'low';
    } else {
      forecastConfidence = 'medium';
    }

    // Protected cultivation (greenhouse) confidence & accuracy modifiers (Req 6, 13)
    if (agro.cultivationType === 'greenhouse') {
      if (agro.greenhouseType === 'heated') {
        // Heated greenhouse relying on outdoor ET0 has limited forecast accuracy
        forecastConfidence = 'low';
        forecastAvailability = 'limited';
      } else if (!agro.greenhouseFactorCalibrated && !agro.kcIncludesGreenhouseAdjustment) {
        // Uncalibrated experimental K_gh cannot claim high confidence
        if (forecastConfidence === 'high') {
          forecastConfidence = 'medium';
        }
      }
    }
  } else if (fallbackReliable) {
    forecastSource = 'sensor_dynamics';
    forecastConfidence = 'low';
    forecastAvailability = 'fallback';
  } else if (thresholdAlreadyReached) {
    forecastSource = 'sensor_only';
    forecastConfidence = 'high';
    forecastAvailability = 'unavailable';
  } else {
    forecastSource = 'none';
    forecastConfidence = 'none';
    forecastAvailability = 'unavailable';
  }

  if (thresholdAlreadyReached) {
    // Priority: live sensor reading ALWAYS determines immediate irrigation need regardless of weather
    status = 'irrigate_now';
    statusLabelUk = isEn ? 'Irrigation needed' : 'Потрібен полив';
    nextIrrigationLabelUk = isEn ? 'Today' : 'Сьогодні';
    const deficitMm = Math.abs(initialReserveMm);
    const refillToFcMm = Math.max(
      deficitMm,
      calculateWaterReserveMm(agro.soilThresholds.fc, currentVwc, agro.rootDepthCm)
    );
    recommendationUk = isEn
      ? `Soil moisture (${currentVwc.toFixed(1)}%) is already below the pre-irrigation threshold (${todayThreshold.thresholdVwc.toFixed(1)}%). Irrigate today (estimated refill to FC: ~${refillToFcMm.toFixed(0)} mm / ${(refillToFcMm * 10).toFixed(0)} m³/ha).`
      : `Вологість (${currentVwc.toFixed(1)}%) уже нижча за передполивний поріг (${todayThreshold.thresholdVwc.toFixed(1)}%). Рекомендується провести полив сьогодні (орієнтовне поповнення до FC: ~${refillToFcMm.toFixed(0)} мм / ${(refillToFcMm * 10).toFixed(0)} м³/га).`;
  } else if (!forecastReady) {
    if (fallbackReliable && fallbackHoursToThreshold !== null) {
      nextIrrigationLabelUk = formatApproxFallbackDuration(fallbackHoursToThreshold, lang);
      firstIrrigationDate = null; // Never present 24h fallback as an exact calendar date
      firstIrrigationDayIndex = null;
      if (fallbackHoursToThreshold < 24) {
        status = 'irrigate_soon';
        statusLabelUk = isEn
          ? 'Prepare (24h trend estimate)'
          : 'Орієнтовно скоро полив (24 год)';
      } else {
        status = 'ok';
        statusLabelUk = isEn
          ? '24h trend estimate'
          : 'Орієнтовний прогноз (динаміка 24 год)';
      }
      const dropInfo =
        fallbackDropPer24h !== null
          ? isEn
            ? ` (~${fallbackDropPer24h.toFixed(1)}% VWC/24h)`
            : ` (~${fallbackDropPer24h.toFixed(1)}% VWC/добу)`
          : '';
      recommendationUk = isEn
        ? `Weather forecast is ${effectiveWeatherState === 'stale' ? 'stale' : 'unavailable'}. Based on a steady 24h VWC drying trend${dropInfo}, threshold may be reached in ${nextIrrigationLabelUk.toLowerCase()} (approximate estimate, not an exact date).`
        : `Прогноз погоди ${effectiveWeatherState === 'stale' ? 'застарілий' : 'недоступний'}. За стійкою динамікою висихання VWC за 24 год${dropInfo} поріг може бути досягнутий: ${nextIrrigationLabelUk.toLowerCase()} (орієнтовна оцінка, не точна дата поливу).`;
    } else {
      // Independent forecast unavailability status (never shows "Понад 7 днів")
      status = 'forecast_unavailable';
      statusLabelUk = isEn ? 'Forecast unavailable' : 'Прогноз недоступний';
      nextIrrigationLabelUk = isEn
        ? 'Irrigation date undetermined'
        : 'Дата поливу невизначена';
      firstIrrigationDate = null;
      firstIrrigationDayIndex = null;
      recommendationUk = isEn
        ? `Current water reserve above threshold is ${initialReserveMm.toFixed(1)} mm (${initialReserveM3Ha} m³/ha). Valid weather forecast is ${effectiveWeatherState === 'stale' ? 'stale' : 'unavailable'}, and 24h sensor drying trend is insufficient or unstable — irrigation date cannot be determined.`
        : `Поточний запас вологи до порогу — ${initialReserveMm.toFixed(1)} мм (${initialReserveM3Ha} м³/га). Прогноз погоди ${effectiveWeatherState === 'stale' ? 'застарілий' : 'недоступний'}, а даних висихання датчика за 24 год недостатньо або тенденція нестабільна — дата поливу невизначена.`;
    }
  } else if (reachesThresholdLaterToday) {
    status = 'irrigate_soon';
    statusLabelUk = isEn
      ? 'Prepare to irrigate today'
      : 'Підготуйтеся до поливу сьогодні';
    recommendationUk = isEn
      ? `Water reserve above threshold is ${initialReserveMm.toFixed(1)} mm (${initialReserveM3Ha} m³/ha), but remaining daytime ETc (${remainingEtcToday !== null ? `${remainingEtcToday.toFixed(1)} mm` : '—'}) is projected to reach the threshold before the end of today.`
      : `Запас вологи до порогу — ${initialReserveMm.toFixed(1)} мм (${initialReserveM3Ha} м³/га), однак за прогнозом залишку доби (ETc ${remainingEtcToday !== null ? `${remainingEtcToday.toFixed(1)} мм` : '—'}) поріг буде досягнутий до кінця сьогоднішньої доби. Підготуйтеся до поливу сьогодні.`;
  } else if (firstIrrigationDayIndex === 1) {
    status = 'irrigate_soon';
    statusLabelUk = isEn ? 'Irrigate soon' : 'Скоро полив';
    recommendationUk = isEn
      ? `Water reserve above threshold is ${initialReserveMm.toFixed(1)} mm (${initialReserveM3Ha} m³/ha). Plan irrigation for tomorrow (${firstIrrigationDate ? formatShortIsoDate(firstIrrigationDate, 'en') : ''}). Forecast updates automatically with new sensor readings.`
      : `Запас вологи до порогу — ${initialReserveMm.toFixed(1)} мм (${initialReserveM3Ha} м³/га). Заплануйте полив на завтра (${firstIrrigationDate ? formatShortIsoDate(firstIrrigationDate, 'ua') : ''}). Прогноз автоматично уточнюється після оновлення даних станції.`;
  } else if (heavyRainDay && (firstIrrigationDayIndex === null || firstIrrigationDayIndex > 3)) {
    status = 'rain_expected';
    statusLabelUk = isEn ? 'Rain expected' : 'Очікується дощ';
    recommendationUk = isEn
      ? `Water reserve is ${initialReserveMm.toFixed(1)} mm (${initialReserveM3Ha} m³/ha) and effective rainfall is forecast in the coming days. You may defer irrigation and re-check soil moisture after rain.`
      : `Запас вологи становить ${initialReserveMm.toFixed(1)} мм (${initialReserveM3Ha} м³/га), а найближчими днями прогнозуються ефективні опади. Полив можна відкласти й перевірити фактичну вологість після дощу.`;
  } else if (firstIrrigationDayIndex !== null) {
    status = 'ok';
    statusLabelUk =
      agro.cultivationType === 'greenhouse' && agro.greenhouseType === 'heated' && !usingManualEtc
        ? isEn
          ? 'Moisture OK (limited accuracy)'
          : 'Волога в нормі (обмежена точність)'
        : isEn
        ? 'Moisture OK'
        : 'Волога в нормі';
    const nextPhrase = formatNextIrrigationPhrase(
      firstIrrigationDayIndex,
      forecastHorizonEndDate,
      lang
    ).toLowerCase();
    const datePart = firstIrrigationDate
      ? ` (${formatShortIsoDate(firstIrrigationDate, lang)})`
      : '';
    recommendationUk = isEn
      ? `Schedule irrigation ${nextPhrase}${datePart}. Water reserve above threshold is ${initialReserveMm.toFixed(1)} mm (${initialReserveM3Ha} m³/ha).${
          agro.cultivationType === 'greenhouse' && agro.greenhouseType === 'heated' && !usingManualEtc
            ? ' Note: heated greenhouse forecast based on outdoor ET₀ has limited accuracy — consider entering manual daily ETc.'
            : ' Forecast updates automatically as sensor and weather data refresh.'
        }`
      : `Запланувати полив ${nextPhrase}${datePart}. Запас води до порогу — ${initialReserveMm.toFixed(1)} мм (${initialReserveM3Ha} м³/га).${
          agro.cultivationType === 'greenhouse' && agro.greenhouseType === 'heated' && !usingManualEtc
            ? ' Увага: прогноз для опалюваної теплиці за зовнішньою ET₀ має обмежену точність — рекомендуємо задати ручну добову ETc.'
            : ' Прогноз уточнюється після кожного оновлення станції та погоди.'
        }`;
  } else {
    status = 'ok';
    statusLabelUk =
      agro.cultivationType === 'greenhouse' && agro.greenhouseType === 'heated' && !usingManualEtc
        ? isEn
          ? 'Moisture OK (limited accuracy)'
          : 'Волога в нормі (обмежена точність)'
        : todayForecastLimited
        ? isEn
          ? 'Moisture OK (limited today)'
          : 'Волога в нормі (обмежений прогноз сьогодні)'
        : isEn
        ? 'Moisture OK'
        : 'Волога в нормі';
    const horizonLabel = forecastHorizonEndDate
      ? formatShortIsoDate(forecastHorizonEndDate, lang)
      : '';
    recommendationUk = isEn
      ? `Available water reserve (${initialReserveMm.toFixed(1)} mm / ${initialReserveM3Ha} m³/ha) is sufficient through ${horizonLabel} without irrigation under the current ${usingManualEtc ? 'manual ETc' : 'weather'} forecast.`
      : `Запасу доступної вологи (${initialReserveMm.toFixed(1)} мм / ${initialReserveM3Ha} м³/га) достатньо щонайменше до ${horizonLabel} без поливу за поточного ${usingManualEtc ? 'ручного прогнозу ETc' : 'прогнозу погоди'}.`;
  }

  return {
    status,
    statusLabelUk,
    nextIrrigationLabelUk,
    nextIrrigationDate: firstIrrigationDate,
    forecastHorizonEndDate,
    daysUntilIrrigation: firstIrrigationDayIndex,
    weatherState: effectiveWeatherState,
    weatherUpdatedAt: normalizedWeatherUpdatedAt,
    forecastSource,
    forecastConfidence,
    forecastAvailability,
    fallbackHoursToThreshold,
    fallbackDropPer24h,
    currentVwc,
    thresholdMode: todayThreshold.thresholdMode,
    baseP: todayThreshold.baseP,
    baseThresholdAwPct: todayThreshold.baseThresholdAwPct,
    baseThresholdVwc: todayThreshold.baseThresholdVwc,
    thresholdAwPct: todayThreshold.thresholdAwPct,
    thresholdVwc: todayThreshold.thresholdVwc,
    thresholdDynamicApplied: todayThreshold.isDynamicApplied,
    thresholdFallbackToStatic: todayThreshold.fallbackToStatic,
    thresholdAdjustmentReasonUk: todayThreshold.reasonUk,
    fcVwc: agro.soilThresholds.fc,
    pwpVwc: agro.soilThresholds.pwp,
    waterReserveMm: initialReserveMm,
    waterReserveM3Ha: initialReserveM3Ha,
    dailyEtcToday,
    dailyEtcM3HaToday,
    remainingEtcToday,
    todayForecastLimited,
    weatherForecastAvailable: forecastReady,
    measurementTimestampMs: measurementTsMs,
    timeZone,
    adjustedP: todayThreshold.adjustedP,
    kc: agro.kc,
    ...greenhouseMeta,
    sensorTempC: validSensorTempC,
    rootDepthCm: agro.rootDepthCm,
    cultivationType: agro.cultivationType,
    isNurseryMode: agro.isNurseryMode,
    daysSincePlanting: agro.daysSincePlanting,
    vegetationDays: agro.isAutoStage ? agro.vegetationDays : null,
    stageProgressPct: agro.stageProgressPct,
    isAutoStage: agro.isAutoStage,
    cropName: localizedCropName,
    stageName: localizedStageName,
    soilName: localizedSoilName,
    currentState,
    forecastDays: forecastReady ? forecastDays : [],
    days,
    recommendationUk,
    alerts,
  };
};
