import {
  CultivationType,
  DailyAirTempRecord,
  DailyWeatherForecast,
  ForecastAvailability,
  ForecastConfidence,
  ForecastSource,
  GreenhouseCalibrationStatus,
  GreenhouseType,
  HourlyWeatherForecast,
  IrrigationForecastResult,
  IrrigationMethod,
  KcCurveMode,
  MoistureEvaluation,
  OrchardCropId,
  OrchardInterRowCover,
  OrchardPhaseId,
  OrchardSensorRole,
  SensorCalibration,
  SoilThresholds,
  SparklinePoint,
  ThresholdMode,
  VwcCoverageBasis,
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
import {
  calculateOrchardDensityAndTrees,
  getOrchardCropById,
  getOrchardPhaseDefinition,
  interpolateOrchardSeasonalKc,
  isOrchardCropId,
  resolveOrchardPhaseThresholdAw,
  resolveOrchardPhenologyPhase,
} from '../constants/orchardCrops';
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
import {
  evaluateExperimentalFao2025,
  ExperimentalFao2025Evaluation,
} from './fao2025Model';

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
  /** Optional reference date for auto-growth-stage calculation (defaults to system Date when omitted) */
  referenceDate?: Date;
  /** Optional observed daily air temperatures (Tmax, Tmin) for experimental FAO 56 Rev.1 (2025) GDD */
  observedAirTemps?: DailyAirTempRecord[];
  /** Optional forecast daily air temperatures (Tmax, Tmin) for next-stage GDD projection */
  forecastAirTemps?: DailyAirTempRecord[];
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
  /** Optional FAO-56 Table 22 base p (e.g. 0.50 for deciduous orchards) used to compute capped dynamic adjustment */
  fao56BaseP?: number;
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
    fao56BaseP,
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
  const isOrchardCapped = cultivationType === 'orchard';
  const dynamicAnchorP =
    isOrchardCapped && typeof fao56BaseP === 'number' && Number.isFinite(fao56BaseP)
      ? Math.max(0.1, Math.min(0.8, fao56BaseP))
      : safeBaseP;
  const rawAdjustedP = dynamicAnchorP + FAO56_DYNAMIC_SLOPE * (FAO56_DYNAMIC_REF_ETC_MM - safeEtc);
  const clampedFaoP = Math.max(FAO56_DYNAMIC_P_MIN, Math.min(FAO56_DYNAMIC_P_MAX, rawAdjustedP));
  // Orchard safety invariant: FAO-56 dynamic mode NEVER allows deeper depletion (larger p / lower AW%)
  // than the active phenological phase threshold (safeBaseP).
  const adjustedP = parseFloat(
    (isOrchardCapped ? Math.min(safeBaseP, clampedFaoP) : clampedFaoP).toFixed(3)
  );
  const thresholdAwPct = parseFloat(((1 - adjustedP) * 100).toFixed(1));
  const thresholdVwc = parseFloat((soilThresholds.fc - adjustedP * span).toFixed(1));

  let reasonUk: string;
  if (isOrchardCapped && clampedFaoP > safeBaseP + 0.001) {
    reasonUk = isEn
      ? `ETc (${safeEtc.toFixed(1)} mm/d): capped by active orchard phase threshold (${baseThresholdAwPct}% AW — deeper depletion is not allowed)`
      : `ETc (${safeEtc.toFixed(1)} мм/д): обмежено порогом активної фенофази саду (${baseThresholdAwPct}% AW — глибше висушування не допускається)`;
  } else if (Math.abs(adjustedP - safeBaseP) < 0.002) {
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
  // Optional perennial orchard metadata (present only when cultivationType === 'orchard')
  orchardCropId?: OrchardCropId;
  orchardPhaseId?: OrchardPhaseId;
  orchardPhaseSource?: 'manual' | 'calendar' | 'default';
  flowerBudDifferentiationActive?: boolean;
  isDormancy?: boolean;
  isYoungOrchard?: boolean;
  youngOrchardKcNeedsConfirmation?: boolean;
  thresholdIsPreliminaryPreset?: boolean;
  fao56BaseP?: number;
  sensorDepthCm?: number | null;
  sensorRole?: OrchardSensorRole;
  interRowCover?: OrchardInterRowCover;
  canopyCoverPct?: number | null;
  treesPerHa?: number | null;
  treeCount?: number | null;
  orchardName?: string;
  sectorName?: string;
  cultivar?: string;
  // Optional FAO 56 Rev.1 (2025) experimental & stage transition metadata
  stageSourceLabelUk?: string;
  nextStageDate?: string | null;
  nextStageNameUk?: string | null;
  experimentalFao2025Active?: boolean;
  kcCurveMode?: KcCurveMode;
  gddAccumulated?: number | null;
  gddSeasonTotal?: number | null;
  experimentalFao2025?: ExperimentalFao2025Evaluation;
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

  // =========================================================================
  // PERENNIAL ORCHARD BRANCH (strictly isolated from vegetable/field/greenhouse logic)
  // =========================================================================
  if (cultivationType === 'orchard') {
    const orchard = calibration?.orchard;
    const orchardCropId: OrchardCropId = isOrchardCropId(settings?.cropId)
      ? settings!.cropId
      : 'apple';
    const orchardCrop = getOrchardCropById(orchardCropId);
    const isYoungOrchard = orchard?.isYoungOrchard === true;
    const interRowCover: OrchardInterRowCover =
      orchard?.interRowCover === 'active_ground_cover' ? 'active_ground_cover' : 'bare_soil';

    const phaseResolution = resolveOrchardPhenologyPhase({
      cropId: orchardCropId,
      orchard,
      fallbackStageId: settings?.stageId,
      referenceDate: dynamicContext?.referenceDate,
    });
    const phaseDef = phaseResolution.phase;
    const flowerBudDifferentiationActive = phaseResolution.flowerBudDifferentiationActive;
    const isDormancy = phaseResolution.isDormancy;

    const kcResult = interpolateOrchardSeasonalKc({
      cropId: orchardCropId,
      phaseId: phaseDef.id,
      interRowCover,
      orchard,
      customKc: settings?.customKc,
    });

    const thresholdPreset = resolveOrchardPhaseThresholdAw({
      cropId: orchardCropId,
      phaseId: phaseDef.id,
      isYoungOrchard,
      flowerBudDifferentiationActive,
      customPhaseAwPct: orchard?.customPhaseThresholdAwPct,
    });

    const soilFactor =
      settings?.customSoilFactor !== undefined && !isNaN(settings.customSoilFactor)
        ? Math.max(0.7, Math.min(1.3, settings.customSoilFactor))
        : soilType.soilFactor;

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

    // Effective root zone depth Zr (cm) is strictly separate from sensor installation depth
    const rootDepthCm =
      settings?.rootDepthCm !== undefined && !isNaN(settings.rootDepthCm)
        ? Math.max(10, Math.min(250, settings.rootDepthCm))
        : orchardCrop.defaultRootDepthCm;

    const sensorDepthCm =
      orchard?.sensorDepthCm !== undefined &&
      orchard.sensorDepthCm !== null &&
      Number.isFinite(orchard.sensorDepthCm) &&
      orchard.sensorDepthCm > 0
        ? Math.max(5, Math.min(250, orchard.sensorDepthCm))
        : null;
    const sensorRole: OrchardSensorRole =
      orchard?.sensorRole === 'deep_percolation' ? 'deep_percolation' : 'primary_timing';

    const stageP =
      settings?.customP !== undefined && !isNaN(settings.customP)
        ? Math.max(0.1, Math.min(0.75, settings.customP))
        : parseFloat(((100 - thresholdPreset.thresholdAwPct) / 100).toFixed(3));
    const baseP = stageP;

    const thresholdMode = resolveThresholdMode(calibration);
    const autoThreshold = thresholdMode !== 'manual';

    const effectiveManualAw =
      manualThresholdAwPct !== undefined
        ? manualThresholdAwPct
        : calibration?.allowableDepletionPct !== undefined
        ? 100 - calibration.allowableDepletionPct
        : thresholdPreset.thresholdAwPct;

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
      cultivationType: 'orchard',
      greenhouseDynamicAllowed: true,
      fao56BaseP: orchardCrop.fao56BaseP,
      lang: dynamicContext?.lang ?? 'ua',
    });

    const density = calculateOrchardDensityAndTrees({
      rowSpacingM: orchard?.rowSpacingM,
      treeSpacingM: orchard?.treeSpacingM,
      areaHa: calibration?.irrigationSystem?.areaHa,
      actualTreeCount: orchard?.actualTreeCount,
    });

    const isPastHarvest =
      phaseDef.id === 'early_postharvest' ||
      phaseDef.id === 'late_postharvest' ||
      phaseDef.id === 'leaf_fall';

    return {
      soilId: soilType.id,
      soilName: soilType.name.split(' (')[0],
      soilThresholds,
      soilFactor,
      cropId: orchardCrop.id,
      cropName: calibration?.cropName?.trim() || orchardCrop.nameUk,
      stageId: phaseDef.id,
      stageName: phaseDef.nameUk,
      cultivationType: 'orchard',
      greenhouseType: 'unheated',
      isNurseryMode: false,
      plantingDate: undefined,
      vegetationDays: 0,
      daysSincePlanting: null,
      stageProgressPct: null,
      isAutoStage: phaseResolution.phaseSource === 'calendar',
      isPrePlanting: false,
      isPastHarvest,
      daysUntilPlanting: 0,
      greenhouseFactor: 1.0,
      effectiveGreenhouseFactor: 1.0,
      greenhouseFactorCalibrated: false,
      kcIncludesGreenhouseAdjustment: false,
      manualDailyEtcMm,
      greenhouseDynamicAllowed: true,
      stageP,
      baseP: thresholdEval.baseP,
      adjustedP: thresholdEval.adjustedP,
      kc: kcResult.kc,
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
      orchardCropId,
      orchardPhaseId: phaseDef.id,
      orchardPhaseSource: phaseResolution.phaseSource,
      flowerBudDifferentiationActive,
      isDormancy,
      isYoungOrchard,
      youngOrchardKcNeedsConfirmation: kcResult.youngOrchardKcNeedsConfirmation,
      thresholdIsPreliminaryPreset: thresholdPreset.isPreliminaryPreset,
      fao56BaseP: orchardCrop.fao56BaseP,
      sensorDepthCm,
      sensorRole,
      interRowCover,
      canopyCoverPct:
        typeof orchard?.canopyCoverPct === 'number' && Number.isFinite(orchard.canopyCoverPct)
          ? orchard.canopyCoverPct
          : null,
      treesPerHa: density.treesPerHa,
      treeCount: density.effectiveTreeCount,
      orchardName: orchard?.orchardName?.trim() || undefined,
      sectorName: orchard?.sectorName?.trim() || calibration?.irrigationSystem?.sectorId?.trim() || undefined,
      cultivar: orchard?.cultivar?.trim() || undefined,
    };
  }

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
        referenceDate: dynamicContext?.referenceDate,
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

  const isEnLang = dynamicContext?.lang === 'en';
  const expEval = evaluateExperimentalFao2025({
    calibration,
    observedAirTemps: dynamicContext?.observedAirTemps,
    forecastAirTemps: dynamicContext?.forecastAirTemps,
    referenceDate: dynamicContext?.referenceDate,
  });

  const useSmoothFao2025Kc =
    !isNurseryMode &&
    settings?.customKc === undefined &&
    expEval.active &&
    expEval.kcCurveMode === 'smooth_fao2025' &&
    expEval.smoothKc !== null;

  const kc =
    settings?.customKc !== undefined && !isNaN(settings.customKc)
      ? Math.max(0.2, Math.min(1.5, settings.customKc))
      : useSmoothFao2025Kc && expEval.smoothKc
      ? Math.max(0.2, Math.min(1.5, expEval.smoothKc.kc))
      : stage.kc;

  const stageSourceLabelUk = expEval.manualStageConfirmed
    ? isEnLang
      ? 'Manually confirmed'
      : 'Підтверджено вручну'
    : !isAutoStage
    ? isEnLang
      ? 'Manual'
      : 'Вручну'
    : expEval.active && expEval.method === 'hybrid_gdd' && !expEval.fallbackToCalendar
    ? isEnLang
      ? 'Hybrid (Calendar + GDD)'
      : 'Гібрид (Календар + GDD)'
    : isEnLang
    ? 'Calendar'
    : 'Календар';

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
    stageSourceLabelUk,
    nextStageDate: expEval.nextStageDate,
    nextStageNameUk: isEnLang ? expEval.nextStageNameEn : expEval.nextStageNameUk,
    experimentalFao2025Active: expEval.active,
    kcCurveMode: expEval.active ? expEval.kcCurveMode : 'stepped_phase',
    gddAccumulated: expEval.active && expEval.gddProfile ? expEval.gdd.observedGdd : null,
    gddSeasonTotal:
      expEval.active && expEval.cumulativeThresholds
        ? expEval.cumulativeThresholds.totalSeason
        : null,
    experimentalFao2025: expEval,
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

export const MIN_SPATIAL_FRACTION = 0.05;
export const MAX_SPATIAL_FRACTION = 1.0;

const SPATIAL_DEFAULT_WETTED_FRACTION: Record<IrrigationMethod, number> = {
  drip: 0.5,
  sprinkler: 1.0,
  surface: 1.0,
};

const SPATIAL_DEFAULT_COVERAGE_BASIS: Record<IrrigationMethod, VwcCoverageBasis> = {
  drip: 'local_wetted_zone',
  sprinkler: 'field_average',
  surface: 'field_average',
};

const roundDecimals = (val: number, digits: number): number => {
  const factor = Math.pow(10, digits);
  return Math.round(val * factor) / factor;
};

/**
 * Plant-available water reserve above pre-irrigation threshold in mm:
 *   W = ((effectiveVwc - θ_threshold) / 100) × Zr(cm) × 10
 * - Water above Field Capacity (FC) is gravitational drainage and is not counted as storable reserve.
 * - When pwpVwc is provided, effectiveVwc is floored at PWP so readings below PWP do not create
 *   an unbounded negative plant-available water reserve (while actual measured VWC stays unchanged).
 */
export const calculateWaterReserveMm = (
  currentVwc: number,
  thresholdVwc: number,
  rootDepthCm: number,
  fcVwc?: number,
  pwpVwc?: number
): number => {
  let effectiveVwc = fcVwc !== undefined ? Math.min(currentVwc, fcVwc) : currentVwc;
  if (pwpVwc !== undefined && Number.isFinite(pwpVwc)) {
    effectiveVwc = Math.max(pwpVwc, effectiveVwc);
  }
  const reserve = ((effectiveVwc - thresholdVwc) / 100) * rootDepthCm * 10;
  return parseFloat(reserve.toFixed(1));
};

export interface WaterStressResult {
  /** Total Available Water in root zone: TAW = (FC - PWP) / 100 * Zr_cm * 10 (mm) */
  tawMm: number;
  /** Readily Available Water: RAW = TAW * p (mm) */
  rawMm: number;
  /** Current root-zone water depletion relative to FC: Dr (mm, >= 0) */
  depletionMm: number;
  /** FAO-56 water stress coefficient Ks clamped to [0, 1] */
  ks: number;
  /** True when Dr > RAW (Ks < 1) */
  isStressed: boolean;
  /** True when Dr >= TAW (VWC <= PWP, Ks === 0) */
  isWiltingDepleted: boolean;
}

/**
 * Computes FAO-56 water stress coefficient Ks for a uniform root zone (and as an
 * approximation for local wetted zones):
 * - Dr <= RAW:          Ks = 1
 * - RAW < Dr < TAW:     Ks = (TAW - Dr) / (TAW - RAW)
 * - Dr >= TAW (<= PWP): Ks = 0
 * Strictly clamped to [0, 1].
 */
export const calculateWaterStressKs = (params: {
  currentVwc: number;
  fcVwc: number;
  pwpVwc: number;
  rootDepthCm: number;
  p: number;
}): WaterStressResult => {
  const { currentVwc, fcVwc, pwpVwc, rootDepthCm, p } = params;
  const safeSpan = Math.max(0, fcVwc - pwpVwc);
  const safeZr = Math.max(0, rootDepthCm);
  const safeP = Math.max(0, Math.min(1, Number.isFinite(p) ? p : 0.4));

  const tawMm = (safeSpan / 100) * safeZr * 10;
  const rawMm = Math.max(0, Math.min(tawMm, tawMm * safeP));
  const storableVwc = Math.min(currentVwc, fcVwc);
  const depletionMm = Math.max(0, ((fcVwc - storableVwc) / 100) * safeZr * 10);

  let ks: number;
  if (tawMm <= 0) {
    ks = 0;
  } else if (depletionMm <= rawMm + 1e-9) {
    ks = 1;
  } else if (depletionMm >= tawMm - 1e-9) {
    ks = 0;
  } else {
    const denom = tawMm - rawMm;
    ks = denom > 0 ? Math.max(0, Math.min(1, (tawMm - depletionMm) / denom)) : 0;
  }

  return {
    tawMm: roundDecimals(tawMm, 2),
    rawMm: roundDecimals(rawMm, 2),
    depletionMm: roundDecimals(depletionMm, 2),
    ks: roundDecimals(ks, 4),
    isStressed: ks < 0.9999,
    isWiltingDepleted: ks <= 0.0001,
  };
};

export interface ResolvedSpatialBalanceParams {
  vwcCoverageBasis: VwcCoverageBasis;
  irrigationMethod: IrrigationMethod;
  /** Effective wetted fraction fw in [0.05, 1.0] (1.0 for field_average) */
  fw: number;
  /** True when fw is explicitly configured (or full-area field_average) */
  fwExplicitlyDefined: boolean;
  /** True when provided fw was out of valid bounds and fell back */
  fwWasInvalid: boolean;
  /** Fraction of total crop ETc drawn from modeled local wetted zone (alpha in [0.05, 1.0]; 1.0 for field_average) */
  alpha: number;
  /** How alpha was determined */
  alphaSource: 'field_full' | 'neutral_fw' | 'manual' | 'calibrated';
  /** True when alpha has been calibrated/verified (always true for field_average) */
  alphaCalibrated: boolean;
  /** True when provided alpha was out of valid bounds and fell back to neutral fw */
  alphaWasInvalid: boolean;
  /** Effective ET scaling factor = (local_wetted_zone ? alpha / fw : 1.0) */
  localEtMultiplier: number;
}

/**
 * Resolves spatial water balance parameters (`vwcCoverageBasis`, `fw`, `alpha`)
 * without conflating `fw` (wetted fraction) and `alpha` (share of crop ETc drawn
 * from the modeled local wetted zone).
 *
 * Guarantees:
 * - Never sets `alpha = 1` automatically for drip fields; neutral default is `alpha = fw`.
 * - For `field_average`, `fw = 1`, `alpha = 1`, `localEtMultiplier = 1` (never double-applies wetted fraction).
 * - Invalid `fw` or `alpha` (<= 0, > 1, NaN) never cause division by zero or NaN.
 */
export const resolveSpatialWaterBalanceParams = (
  calibration?: SensorCalibration
): ResolvedSpatialBalanceParams => {
  const sys = calibration?.irrigationSystem;
  const irrigationMethod: IrrigationMethod =
    sys?.method === 'sprinkler' || sys?.method === 'surface' ? sys.method : 'drip';

  const vwcCoverageBasis: VwcCoverageBasis =
    sys?.vwcCoverageBasis === 'local_wetted_zone' || sys?.vwcCoverageBasis === 'field_average'
      ? sys.vwcCoverageBasis
      : SPATIAL_DEFAULT_COVERAGE_BASIS[irrigationMethod];

  if (vwcCoverageBasis === 'field_average') {
    return {
      vwcCoverageBasis: 'field_average',
      irrigationMethod,
      fw: 1.0,
      fwExplicitlyDefined: true,
      fwWasInvalid: false,
      alpha: 1.0,
      alphaSource: 'field_full',
      alphaCalibrated: true,
      alphaWasInvalid: false,
      localEtMultiplier: 1.0,
    };
  }

  // Local wetted zone (drip / localized irrigation)
  let fw = SPATIAL_DEFAULT_WETTED_FRACTION[irrigationMethod] ?? 0.5;
  let fwExplicitlyDefined = false;
  let fwWasInvalid = false;

  if (sys?.wettedFractionMode === 'geometry') {
    const strip = sys.wettedStripWidthM;
    const spacing = sys.lineSpacingM;
    if (
      typeof strip === 'number' &&
      Number.isFinite(strip) &&
      strip > 0 &&
      typeof spacing === 'number' &&
      Number.isFinite(spacing) &&
      spacing > 0
    ) {
      const ratio = strip / spacing;
      if (ratio < MIN_SPATIAL_FRACTION) {
        fwWasInvalid = true;
        fw = MIN_SPATIAL_FRACTION;
      } else {
        fw = roundDecimals(Math.min(MAX_SPATIAL_FRACTION, ratio), 3);
        fwExplicitlyDefined = true;
      }
    } else if (strip !== undefined || spacing !== undefined) {
      fwWasInvalid = true;
    }
  } else if (sys?.wettedFraction !== undefined && sys.wettedFraction !== null) {
    const rawFw = sys.wettedFraction;
    if (
      typeof rawFw === 'number' &&
      Number.isFinite(rawFw) &&
      rawFw >= MIN_SPATIAL_FRACTION &&
      rawFw <= MAX_SPATIAL_FRACTION
    ) {
      fw = roundDecimals(rawFw, 3);
      fwExplicitlyDefined =
        calibration?.agronomicSettings?.cultivationType === 'orchard'
          ? calibration?.orchard?.wettedFractionConfirmed !== false
          : true;
    } else {
      fwWasInvalid = true;
      fw = SPATIAL_DEFAULT_WETTED_FRACTION[irrigationMethod] ?? 0.5;
    }
  }

  // Separate alpha (share of crop ETc extracted from modeled local wetted zone) from fw.
  // Neutral default is alpha = fw (NEVER alpha = 1 automatically!).
  let alpha = fw;
  let alphaSource: ResolvedSpatialBalanceParams['alphaSource'] = 'neutral_fw';
  let alphaCalibrated = false;
  let alphaWasInvalid = false;

  if (sys?.localEtShareAlpha !== undefined && sys.localEtShareAlpha !== null) {
    const rawAlpha = sys.localEtShareAlpha;
    if (
      typeof rawAlpha === 'number' &&
      Number.isFinite(rawAlpha) &&
      rawAlpha >= MIN_SPATIAL_FRACTION &&
      rawAlpha <= MAX_SPATIAL_FRACTION
    ) {
      alpha = roundDecimals(rawAlpha, 3);
      alphaCalibrated = Boolean(sys.localEtShareCalibrated);
      alphaSource = alphaCalibrated ? 'calibrated' : 'manual';
    } else {
      alphaWasInvalid = true;
      alpha = fw;
      alphaSource = 'neutral_fw';
      alphaCalibrated = false;
    }
  } else if (sys?.localEtShareCalibrated === true) {
    alphaCalibrated = true;
    alphaSource = 'calibrated';
  }

  const localEtMultiplier = roundDecimals(alpha / fw, 4);

  return {
    vwcCoverageBasis: 'local_wetted_zone',
    irrigationMethod,
    fw,
    fwExplicitlyDefined,
    fwWasInvalid,
    alpha,
    alphaSource,
    alphaCalibrated,
    alphaWasInvalid,
    localEtMultiplier,
  };
};

export interface WaterBalanceStepInput {
  currentVwc: number;
  fcVwc: number;
  pwpVwc: number;
  rootDepthCm: number;
  /** Depletion fraction p used for RAW and water stress Ks */
  p: number;
  /** Potential crop ETc on field basis (mm) for this time step */
  etcMm: number;
  /** Effective precipitation reaching the soil surface (mm, field basis; NEVER divided by fw) */
  effectiveRainMm: number;
  /** Net field-basis irrigation applied during this step (mm, default 0; always 0 in "without irrigation" forecast) */
  netFieldIrrigationMm?: number;
  /** How netFieldIrrigationMm is physically distributed ('local_drip' applies I_field_net / fw; 'full_area' applies I_field_net directly) */
  irrigationDistribution?: 'local_drip' | 'full_area';
  /** Spatial model basis */
  vwcCoverageBasis: VwcCoverageBasis;
  /** Wetted fraction fw in [0.05, 1.0] (only used when vwcCoverageBasis === 'local_wetted_zone') */
  fw?: number;
  /** Local ET share alpha in [0.05, 1.0] (only used when vwcCoverageBasis === 'local_wetted_zone'; defaults to fw) */
  alpha?: number;
  /** Optional explicit pre-irrigation threshold VWC (%) for waterRemainingToThresholdMm calculation */
  thresholdVwc?: number;
}

export interface WaterBalanceStepResult {
  vwcCoverageBasis: VwcCoverageBasis;
  fw: number;
  alpha: number;
  tawMm: number;
  rawMm: number;
  depletionMm: number;
  ks: number;
  isStressed: boolean;
  /** Field-basis actual ET: ET_actual = ETc × Ks (mm) */
  etActualMm: number;
  /** ET applied to modeled zone: ET_actual (field_average) or ET_actual × alpha / fw (local_wetted_zone) (mm) */
  etAppliedMm: number;
  /** Effective rain applied to modeled zone (mm; identical to field-surface P_eff, never divided by fw) */
  rainAppliedMm: number;
  /** Effective net irrigation applied to modeled zone (mm) */
  irrigationAppliedMm: number;
  /** Gravitational drainage / deep percolation losses above FC (mm on step spatial basis) */
  drainageMm: number;
  /** Change in VWC relative to storable starting VWC (% VWC) */
  deltaVwcPct: number;
  /** Unrounded next VWC (% VWC) for chaining multi-day projections accurately */
  rawNextVwc: number;
  /** Rounded next VWC (% VWC, 2 decimals) */
  nextVwc: number;
  /** Reserve above thresholdVwc (mm, floored at PWP) */
  waterRemainingToThresholdMm: number;
}

/**
 * Pure single-step water balance engine separating field-wide (`field_average`) and
 * localized drip (`local_wetted_zone`) spatial models with FAO-56 water stress Ks
 * and gravitational drainage DP above FC.
 *
 * - `field_average`:
 *     ET_actual = ETc × Ks
 *     W_next = W_current + P_eff + I_net - ET_actual - DP
 * - `local_wetted_zone`:
 *     ET_local = ET_actual × alpha / fw
 *     P_local_eff = P_eff (rain falls over full open field; never divided by fw)
 *     I_local_net = (irrigationDistribution === 'local_drip') ? I_field_net / fw : I_field_net
 *     Delta_VWC = (P_local_eff + I_local_net - ET_local - DP_local) / (Zr_cm × 10) × 100
 *     VWC_next = VWC_start + Delta_VWC
 */
export const computeWaterBalanceStep = (
  input: WaterBalanceStepInput
): WaterBalanceStepResult => {
  const {
    currentVwc,
    fcVwc,
    pwpVwc,
    rootDepthCm,
    p,
    etcMm,
    effectiveRainMm,
    netFieldIrrigationMm = 0,
    irrigationDistribution,
    vwcCoverageBasis,
    thresholdVwc,
  } = input;

  const safeZr = Math.max(1, Number.isFinite(rootDepthCm) ? rootDepthCm : 40);
  const depthMm = safeZr * 10;
  const safeEtc = Number.isFinite(etcMm) ? Math.max(0, etcMm) : 0;
  const safeRain = Number.isFinite(effectiveRainMm) ? Math.max(0, effectiveRainMm) : 0;
  const safeIrrField = Number.isFinite(netFieldIrrigationMm) ? Math.max(0, netFieldIrrigationMm) : 0;

  const isLocal = vwcCoverageBasis === 'local_wetted_zone';
  const safeFw = !isLocal
    ? 1.0
    : typeof input.fw === 'number' &&
      Number.isFinite(input.fw) &&
      input.fw >= MIN_SPATIAL_FRACTION &&
      input.fw <= MAX_SPATIAL_FRACTION
    ? input.fw
    : 0.5;
  const safeAlpha = !isLocal
    ? 1.0
    : typeof input.alpha === 'number' &&
      Number.isFinite(input.alpha) &&
      input.alpha >= MIN_SPATIAL_FRACTION &&
      input.alpha <= MAX_SPATIAL_FRACTION
    ? input.alpha
    : safeFw;

  // Gravitational excess above FC drains out in simplified daily water balance
  const startVwc = Math.min(currentVwc, fcVwc);
  const initialDrainageMm = Math.max(0, ((currentVwc - fcVwc) / 100) * depthMm);

  // FAO-56 water stress Ks at start of step
  const stress = calculateWaterStressKs({
    currentVwc: startVwc,
    fcVwc,
    pwpVwc,
    rootDepthCm: safeZr,
    p,
  });

  const etActualMm = safeEtc * stress.ks;
  const etAppliedMm = isLocal ? (etActualMm * safeAlpha) / safeFw : etActualMm;
  // Rain falls on the whole open field surface — NEVER divide P_eff by fw
  const rainAppliedMm = safeRain;

  // Only localized drip irrigation concentrates into fw; full-area irrigation is NEVER divided by fw
  const effectiveDistribution =
    irrigationDistribution ?? (isLocal ? 'local_drip' : 'full_area');
  const irrigationAppliedMm =
    isLocal && effectiveDistribution === 'local_drip'
      ? safeIrrField / safeFw
      : safeIrrField;

  const netWaterBeforeDrainageMm = rainAppliedMm + irrigationAppliedMm - etAppliedMm;
  const rawUncappedVwc = startVwc + (netWaterBeforeDrainageMm / depthMm) * 100;

  let stepDrainageMm = 0;
  let rawNextVwc = rawUncappedVwc;
  if (rawUncappedVwc > fcVwc) {
    stepDrainageMm = ((rawUncappedVwc - fcVwc) / 100) * depthMm;
    rawNextVwc = fcVwc;
  } else if (startVwc >= pwpVwc && rawUncappedVwc < pwpVwc) {
    // Plant transpiration cannot extract available water below PWP
    rawNextVwc = pwpVwc;
  }
  // Note: if startVwc < pwpVwc (measured below PWP), Ks = 0 -> etAppliedMm = 0, so rawNextVwc >= startVwc
  // without artificially replacing the actual measurement when rain/irrigation is absent.

  const totalDrainageMm = initialDrainageMm + stepDrainageMm;
  const deltaVwcPct = rawNextVwc - startVwc;
  const nextVwc = roundDecimals(rawNextVwc, 2);

  const effectiveThresholdVwc =
    thresholdVwc !== undefined && Number.isFinite(thresholdVwc)
      ? thresholdVwc
      : fcVwc - Math.max(0, Math.min(1, p)) * Math.max(0, fcVwc - pwpVwc);
  const waterRemainingToThresholdMm = calculateWaterReserveMm(
    rawNextVwc,
    effectiveThresholdVwc,
    safeZr,
    fcVwc,
    pwpVwc
  );

  return {
    vwcCoverageBasis,
    fw: roundDecimals(safeFw, 3),
    alpha: roundDecimals(safeAlpha, 3),
    tawMm: stress.tawMm,
    rawMm: stress.rawMm,
    depletionMm: stress.depletionMm,
    ks: stress.ks,
    isStressed: stress.isStressed,
    etActualMm: roundDecimals(etActualMm, 2),
    etAppliedMm: roundDecimals(etAppliedMm, 2),
    rainAppliedMm: roundDecimals(rainAppliedMm, 2),
    irrigationAppliedMm: roundDecimals(irrigationAppliedMm, 2),
    drainageMm: roundDecimals(totalDrainageMm, 2),
    deltaVwcPct: roundDecimals(deltaVwcPct, 3),
    rawNextVwc,
    nextVwc,
    waterRemainingToThresholdMm,
  };
};

/**
 * Prospective calibration helper for estimating local ET share `alpha` from a
 * rain-free, irrigation-free, post-drainage drying interval:
 *   observedLocalLossMm = (observedVwcDropPct / 100) × Zr_cm × 10
 *   alpha = clamp((observedLocalLossMm / etActualMm) × fw, 0.05, 1.0)
 */
export const estimateAlphaFromDryingHistory = (params: {
  observedVwcDropPct: number;
  rootDepthCm: number;
  etActualMm: number;
  fw: number;
}): number | null => {
  const { observedVwcDropPct, rootDepthCm, etActualMm, fw } = params;
  if (
    !Number.isFinite(observedVwcDropPct) ||
    observedVwcDropPct <= 0 ||
    !Number.isFinite(rootDepthCm) ||
    rootDepthCm <= 0 ||
    !Number.isFinite(etActualMm) ||
    etActualMm <= 0 ||
    !Number.isFinite(fw) ||
    fw < MIN_SPATIAL_FRACTION ||
    fw > MAX_SPATIAL_FRACTION
  ) {
    return null;
  }
  const observedLocalLossMm = (observedVwcDropPct / 100) * rootDepthCm * 10;
  const rawAlpha = (observedLocalLossMm / etActualMm) * fw;
  return roundDecimals(
    Math.max(MIN_SPATIAL_FRACTION, Math.min(MAX_SPATIAL_FRACTION, rawAlpha)),
    3
  );
};

/**
 * Heuristic estimate of effective precipitation (mm) reaching the root zone.
 * Note: this is a simplified operational heuristic, not a full physical infiltration model.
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
  /** Optional historical observed daily air temperatures (Tmax/Tmin) for experimental FAO 56 Rev.1 (2025) GDD */
  observedAirTemps?: DailyAirTempRecord[];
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
  observedAirTemps,
}: ForecastInput): IrrigationForecastResult => {
  const isEn = lang === 'en';
  const forecastAirTemps: DailyAirTempRecord[] = dailyForecast.map((d) => ({
    date: d.date,
    tempMax: d.tempMax,
    tempMin: d.tempMin,
    source: 'forecast',
  }));
  const agro = resolveStationAgronomics(calibration, manualThresholdAwPct, {
    dailyEtcMm: null,
    weatherValid: false,
    lang,
    referenceDate: new Date(nowMs),
    observedAirTemps,
    forecastAirTemps,
  });
  const spatial = resolveSpatialWaterBalanceParams(calibration);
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

  const spatialMeta = {
    spatialModel: spatial.vwcCoverageBasis,
    wettedFraction: spatial.fw,
    localEtShareAlpha: spatial.alpha,
    localEtShareSource: spatial.alphaSource,
    localEtShareCalibrated: spatial.alphaCalibrated,
    localEtMultiplier: spatial.localEtMultiplier,
  };

  const isFrozenSoil =
    agro.cultivationType === 'orchard' && validSensorTempC !== null && validSensorTempC <= 0;

  const orchardMeta =
    agro.cultivationType === 'orchard'
      ? {
          orchardCropId: agro.orchardCropId,
          orchardPhaseId: agro.orchardPhaseId,
          orchardPhaseSource: agro.orchardPhaseSource,
          flowerBudDifferentiationActive: agro.flowerBudDifferentiationActive,
          isDormancy: agro.isDormancy,
          isFrozenSoil,
          isYoungOrchard: agro.isYoungOrchard,
          youngOrchardKcNeedsConfirmation: agro.youngOrchardKcNeedsConfirmation,
          thresholdIsPreliminaryPreset: agro.thresholdIsPreliminaryPreset,
          sensorDepthCm: agro.sensorDepthCm,
          sensorRole: agro.sensorRole,
          isSinglePointSensorWarning: spatial.vwcCoverageBasis === 'local_wetted_zone',
          orchardName: agro.orchardName,
          sectorName: agro.sectorName,
          cultivar: agro.cultivar,
          interRowCover: agro.interRowCover,
          canopyCoverPct: agro.canopyCoverPct,
          treesPerHa: agro.treesPerHa,
          treeCount: agro.treeCount,
        }
      : {};

  const fao2025DisplayMeta =
    agro.cultivationType !== 'orchard'
      ? {
          stageSourceLabelUk: agro.stageSourceLabelUk,
          nextStageDate: agro.nextStageDate ?? null,
          nextStageNameUk: agro.nextStageNameUk ?? null,
          experimentalFao2025Active: Boolean(agro.experimentalFao2025Active),
          kcCurveMode: agro.kcCurveMode ?? 'stepped_phase',
          gddAccumulated: agro.gddAccumulated ?? null,
          gddSeasonTotal: agro.gddSeasonTotal ?? null,
        }
      : {};

  const alerts: string[] = [];

  if (agro.isNurseryMode) {
    alerts.push(
      isEn
        ? `Nursery mode (seedlings): shallow root zone (Zr = ${agro.rootDepthCm} cm) and tighter moisture threshold (p = ${agro.stageP.toFixed(2)}) for trays and seedling beds.`
        : `Режим «Розсадник» (розсада): поверхнева коренева зона (Zr = ${agro.rootDepthCm} см) і підвищена чутливість до підсихання субстрату (p = ${agro.stageP.toFixed(2)}).`
    );
  }

  if (agro.cultivationType === 'orchard') {
    if (agro.youngOrchardKcNeedsConfirmation) {
      alerts.push(
        isEn
          ? 'Young orchard: mature-tree Kc is NOT applied automatically. Adjust and confirm Kc according to actual canopy cover (%).'
          : 'Молодий сад: коефіцієнт Kc дорослих дерев не застосовується автоматично. Уточніть і підтвердіть Kc з урахуванням фактичного покриття кронами (%).'
      );
    }
    if (agro.flowerBudDifferentiationActive && !agro.isDormancy) {
      alerts.push(
        isEn
          ? 'Parallel flower bud differentiation is active — the stricter pre-irrigation AW% threshold is applied.'
          : 'Активний паралельний процес закладання квіткових бруньок — застосовано жорсткіший передполивний поріг AW%.'
      );
    }
    if (agro.sensorRole === 'deep_percolation') {
      alerts.push(
        isEn
          ? 'This sensor is configured as a deep moisture / percolation control sensor (not the primary timing sensor).'
          : 'Цей датчик налаштовано як глибинний датчик контролю просочування (не основний датчик запуску поливу).'
      );
    }
    if (spatial.vwcCoverageBasis === 'local_wetted_zone' && !spatial.fwExplicitlyDefined) {
      alerts.push(
        isEn
          ? 'Irrigation parameters require clarification: specify wetted area fraction (fw) for this orchard.'
          : 'Потрібне уточнення параметрів зрошення: задайте фактичну частку зволоженої площі (fw) для цього саду.'
      );
    }
  }

  if (agro.cultivationType === 'greenhouse') {
    const formula = agro.manualDailyEtcMm !== null
      ? (isEn ? `Manual ETc = ${agro.manualDailyEtcMm} mm/day` : `Ручне ETc = ${agro.manualDailyEtcMm} мм/добу`)
      : agro.kcIncludesGreenhouseAdjustment
      ? 'ETc = ET₀ × Kc'
      : `ETc = ET₀ × Kc × ${agro.effectiveGreenhouseFactor.toFixed(2)} (Kgh)`;
    alerts.push(isEn
      ? `Greenhouse: ${formula}. Soil sensor temperature is diagnostic only; outdoor rain excluded (P_eff = 0).`
      : `Теплиця: ${formula}. Температура ґрунту лише для діагностики; зовнішні опади не враховуються (P_еф = 0).`);
  }

  if (spatial.fwWasInvalid) {
    alerts.push(
      isEn
        ? `Invalid wetted area fraction fw detected — safe fallback fw = ${Math.round(spatial.fw * 100)}% applied.`
        : `Виявлено некоректну частку зволожуваної площі fw — застосовано безпечне значення fw = ${Math.round(spatial.fw * 100)}%.`
    );
  }
  if (spatial.alphaWasInvalid) {
    alerts.push(
      isEn
        ? `Invalid local ET share α detected — reset to neutral default α = fw (${spatial.alpha.toFixed(2)}).`
        : `Виявлено некоректний коефіцієнт локального водоспоживання α — скинуто до нейтрального α = fw (${spatial.alpha.toFixed(2)}).`
    );
  }
  if ((calibration?.mode || 'relative') === 'agronomic' && spatial.vwcCoverageBasis === 'local_wetted_zone') {
    const fwPct = Math.round(spatial.fw * 100);
    const alphaPct = Math.round(spatial.alpha * 100);
    if (!spatial.alphaCalibrated) {
      alerts.push(
        isEn
          ? `Simplified local drip water-balance adaptation (not full FAO-56): sensor tracks wetted strip (fw = ${fwPct}%, α = ${alphaPct}%, ×${spatial.localEtMultiplier.toFixed(2)}). Forecast is indicative until α is calibrated from local drying history.`
          : `Спрощена локальна адаптація водного балансу для краплинного зрошення (не повна модель FAO-56): датчик у зоні зволоження (fw = ${fwPct}%, α = ${alphaPct}%, ×${spatial.localEtMultiplier.toFixed(2)}). Прогноз є орієнтовним до калібрування α за фактичною динамікою висихання.`
      );
    } else {
      alerts.push(
        isEn
          ? `Simplified local drip water-balance adaptation (fw = ${fwPct}%, calibrated α = ${alphaPct}%, local ET factor ×${spatial.localEtMultiplier.toFixed(2)}).`
          : `Спрощена локальна адаптація водного балансу для краплинного зрошення (fw = ${fwPct}%, калібрований α = ${alphaPct}%, множник локального ET ×${spatial.localEtMultiplier.toFixed(2)}).`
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
    fao56BaseP: agro.fao56BaseP,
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
      ...spatialMeta,
      ...orchardMeta,
      ...fao2025DisplayMeta,
      isIndicativeForecast: true,
      confidenceReasonsUk: [
        isEn
          ? 'Station is in relative mode without physical VWC calibration'
          : 'Станція у відносному режимі без фізичного калібрування VWC',
      ],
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
      ...spatialMeta,
      ...orchardMeta,
      ...fao2025DisplayMeta,
      isIndicativeForecast: true,
      confidenceReasonsUk: [reason],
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

  // Case 2b: Orchard winter dormancy or frozen soil (<= 0°C) — suppress normal irrigation recommendations
  if (agro.cultivationType === 'orchard' && (agro.isDormancy || isFrozenSoil)) {
    const dormantVwc = evaluation.vwc;
    const dormantReserveMm = calculateWaterReserveMm(
      dormantVwc,
      todayThreshold.thresholdVwc,
      agro.rootDepthCm,
      agro.soilThresholds.fc,
      agro.soilThresholds.pwp
    );
    const dormantAreaFactor = spatial.vwcCoverageBasis === 'local_wetted_zone' ? spatial.fw : 1;
    const dormantReserveM3Ha = parseFloat((dormantReserveMm * dormantAreaFactor * 10).toFixed(0));
    const dormantState: WaterBalanceDay = {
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
      ks: 1,
      etActual: null,
      etLocal: null,
      drainageMm: 0,
      dayBaseP: todayThreshold.baseP,
      dayAdjustedP: todayThreshold.adjustedP,
      dayThresholdAwPct: todayThreshold.thresholdAwPct,
      dayThresholdVwc: todayThreshold.thresholdVwc,
      thresholdReasonUk: todayThreshold.reasonUk,
      precipitationRaw: null,
      precipitationProb: null,
      effectiveRain: null,
      waterRemainingMm: dormantReserveMm,
      projectedVwc: dormantVwc,
      projectedAwPct: calculateAvailableWaterPct(dormantVwc, agro.soilThresholds),
      needsIrrigation: false,
      tempMax: todayDailyRaw?.tempMax != null ? Math.round(todayDailyRaw.tempMax) : null,
      tempMin: todayDailyRaw?.tempMin != null ? Math.round(todayDailyRaw.tempMin) : null,
      greenhouseTempC: null,
    };

    const dormantAlert = isFrozenSoil
      ? isEn
        ? `Soil temperature is ${validSensorTempC?.toFixed(1)}°C (≤ 0°C — frozen soil): irrigation recommendations are suspended and capacitive moisture readings may be distorted by ice.`
        : `Температура ґрунту ${validSensorTempC?.toFixed(1)}°C (≤ 0°C — промерзання ґрунту): стандартні рекомендації поливу вимкнено, а ємнісні показники вологості в мерзлому ґрунті можуть бути спотворені.`
      : isEn
      ? 'Orchard is in winter dormancy — routine irrigation scheduling is suspended until budbreak.'
      : 'Сад перебуває у фазі зимового спокою — стандартні рекомендації поливу призупинено до початку вегетації.';

    return {
      status: 'ok',
      statusLabelUk: isFrozenSoil
        ? isEn
          ? 'Frozen soil (≤ 0°C)'
          : 'Промерзлий ґрунт (≤ 0°C)'
        : isEn
        ? 'Winter dormancy'
        : 'Зимовий спокій',
      nextIrrigationLabelUk: isFrozenSoil
        ? isEn
          ? 'Suspended (frozen soil)'
          : 'Призупинено (мерзлий ґрунт)'
        : isEn
        ? 'Dormancy — no irrigation'
        : 'Спокій — полив не потрібен',
      nextIrrigationDate: null,
      forecastHorizonEndDate: null,
      daysUntilIrrigation: null,
      weatherState: effectiveWeatherState,
      weatherUpdatedAt: normalizedWeatherUpdatedAt,
      forecastSource: 'none',
      forecastConfidence: 'none',
      forecastAvailability: 'unavailable',
      fallbackHoursToThreshold: null,
      fallbackDropPer24h: null,
      currentVwc: dormantVwc,
      thresholdMode: todayThreshold.thresholdMode,
      baseP: todayThreshold.baseP,
      baseThresholdAwPct: todayThreshold.baseThresholdAwPct,
      baseThresholdVwc: todayThreshold.baseThresholdVwc,
      thresholdAwPct: todayThreshold.thresholdAwPct,
      thresholdVwc: todayThreshold.thresholdVwc,
      thresholdDynamicApplied: false,
      thresholdFallbackToStatic: false,
      thresholdAdjustmentReasonUk: dormantAlert,
      fcVwc: agro.soilThresholds.fc,
      pwpVwc: agro.soilThresholds.pwp,
      waterReserveMm: dormantReserveMm,
      waterReserveM3Ha: dormantReserveM3Ha,
      dailyEtcToday: fullDailyEtcToday,
      dailyEtcM3HaToday:
        fullDailyEtcToday !== null ? parseFloat((fullDailyEtcToday * 10).toFixed(1)) : null,
      remainingEtcToday: null,
      todayForecastLimited: false,
      weatherForecastAvailable: false,
      measurementTimestampMs: measurementTsMs,
      timeZone,
      adjustedP: todayThreshold.adjustedP,
      kc: agro.kc,
      ...greenhouseMeta,
      ...spatialMeta,
      ...orchardMeta,
      ...fao2025DisplayMeta,
      isIndicativeForecast: true,
      confidenceReasonsUk: [dormantAlert],
      sensorTempC: validSensorTempC,
      rootDepthCm: agro.rootDepthCm,
      cultivationType: agro.cultivationType,
      isNurseryMode: false,
      daysSincePlanting: null,
      vegetationDays: null,
      stageProgressPct: null,
      isAutoStage: agro.isAutoStage,
      cropName: localizedCropName,
      stageName: localizedStageName,
      soilName: localizedSoilName,
      currentState: dormantState,
      forecastDays: [],
      days: [dormantState],
      recommendationUk: dormantAlert,
      alerts: [dormantAlert, ...alerts],
    };
  }

  const currentVwc = evaluation.vwc;
  const initialReserveMm = calculateWaterReserveMm(
    currentVwc,
    todayThreshold.thresholdVwc,
    agro.rootDepthCm,
    agro.soilThresholds.fc,
    agro.soilThresholds.pwp
  );
  // In local drip mode, local reserve mm applies only to wetted fraction fw when converted to field-equivalent m3/ha
  const fieldAreaFactor = spatial.vwcCoverageBasis === 'local_wetted_zone' ? spatial.fw : 1;
  const initialReserveM3Ha = parseFloat((initialReserveMm * fieldAreaFactor * 10).toFixed(0));
  const thresholdAlreadyReached = initialReserveMm <= 0;

  const initialStress = calculateWaterStressKs({
    currentVwc: Math.min(currentVwc, agro.soilThresholds.fc),
    fcVwc: agro.soilThresholds.fc,
    pwpVwc: agro.soilThresholds.pwp,
    rootDepthCm: agro.rootDepthCm,
    p: todayThreshold.adjustedP,
  });
  const initialDrainageMm = roundDecimals(
    Math.max(0, ((currentVwc - agro.soilThresholds.fc) / 100) * agro.rootDepthCm * 10),
    2
  );

  if (currentVwc > agro.soilThresholds.fc + 0.1) {
    const excessVwc = parseFloat((currentVwc - agro.soilThresholds.fc).toFixed(1));
    alerts.push(
      isEn
        ? `Moisture above FC (+${excessVwc}% VWC — gravitational drainage ${initialDrainageMm.toFixed(1)} mm): only water retained up to FC (${initialReserveMm.toFixed(1)} mm) is counted as reserve.`
        : `Вологість вище FC (+${excessVwc}% VWC — гравітаційний дренаж ${initialDrainageMm.toFixed(1)} мм): у запасі води враховано лише утримувану вологу до FC (${initialReserveMm.toFixed(1)} мм).`
    );
  } else if (currentVwc < agro.soilThresholds.pwp - 0.1) {
    alerts.push(
      isEn
        ? `Measured moisture (${currentVwc.toFixed(1)}% VWC) is below wilting point PWP (${agro.soilThresholds.pwp}% VWC): plant-available water is fully depleted (Ks = 0).`
        : `Виміряна вологість (${currentVwc.toFixed(1)}% VWC) нижча за точку в’янення PWP (${agro.soilThresholds.pwp}% VWC): доступна рослинам волога вичерпана (Ks = 0).`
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
    ks: initialStress.ks,
    etActual: null,
    etLocal: null,
    drainageMm: initialDrainageMm,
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
  // Track physically conserved soil water content (capped at FC; actual measured VWC preserved if < PWP)
  let runningEffectiveVwc = Math.min(currentVwc, agro.soilThresholds.fc);
  let firstIrrigationDayIndex: number | null = thresholdAlreadyReached ? 0 : null;
  let firstIrrigationDate: string | null = thresholdAlreadyReached ? todayIso : null;
  let reachesThresholdLaterToday = false;
  let remainingEtcToday: number | null = null;
  let todayForecastLimited = false;
  let hasMissingDailyWeatherValues = false;
  let anyLocalStressTriggered = initialStress.isStressed;

  const hasValidFutureDaily = futureDailyEntriesAll.some(([, d]) => isValidDailyWeatherValues(d));
  const hasUsableWeatherData =
    isWeatherFreshOrCached &&
    Boolean(
      (hourlySummary.isComplete &&
        (agro.cultivationType !== 'greenhouse' ||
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

    const todayStep = computeWaterBalanceStep({
      currentVwc: runningEffectiveVwc,
      fcVwc: agro.soilThresholds.fc,
      pwpVwc: agro.soilThresholds.pwp,
      rootDepthCm: agro.rootDepthCm,
      p: todayThreshold.adjustedP,
      etcMm: remEtc,
      effectiveRainMm: remEffectiveRain,
      netFieldIrrigationMm: 0,
      vwcCoverageBasis: spatial.vwcCoverageBasis,
      fw: spatial.fw,
      alpha: spatial.alpha,
      thresholdVwc: todayThreshold.thresholdVwc,
    });
    runningEffectiveVwc = todayStep.rawNextVwc;
    if (todayStep.isStressed) anyLocalStressTriggered = true;

    const dayWaterRemainingMm = todayStep.waterRemainingToThresholdMm;
    const projectedVwc = todayStep.nextVwc;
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
      ks: todayStep.ks,
      etActual: todayStep.etActualMm,
      etLocal: todayStep.etAppliedMm,
      drainageMm: todayStep.drainageMm,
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
        fao56BaseP: agro.fao56BaseP,
        lang,
      });

      const dayStep = computeWaterBalanceStep({
        currentVwc: runningEffectiveVwc,
        fcVwc: agro.soilThresholds.fc,
        pwpVwc: agro.soilThresholds.pwp,
        rootDepthCm: agro.rootDepthCm,
        p: dayThreshold.adjustedP,
        etcMm: manualEtc,
        effectiveRainMm: effectiveRain,
        netFieldIrrigationMm: 0,
        vwcCoverageBasis: spatial.vwcCoverageBasis,
        fw: spatial.fw,
        alpha: spatial.alpha,
        thresholdVwc: dayThreshold.thresholdVwc,
      });
      runningEffectiveVwc = dayStep.rawNextVwc;
      if (dayStep.isStressed) anyLocalStressTriggered = true;

      const dayWaterRemainingMm = dayStep.waterRemainingToThresholdMm;
      const projectedVwc = dayStep.nextVwc;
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
        ks: dayStep.ks,
        etActual: dayStep.etActualMm,
        etLocal: dayStep.etAppliedMm,
        drainageMm: dayStep.drainageMm,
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
      (agro.cultivationType !== 'greenhouse' ||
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

      const todayStep = computeWaterBalanceStep({
        currentVwc: runningEffectiveVwc,
        fcVwc: agro.soilThresholds.fc,
        pwpVwc: agro.soilThresholds.pwp,
        rootDepthCm: agro.rootDepthCm,
        p: todayThreshold.adjustedP,
        etcMm: remEtc,
        effectiveRainMm: remEffectiveRain,
        netFieldIrrigationMm: 0,
        vwcCoverageBasis: spatial.vwcCoverageBasis,
        fw: spatial.fw,
        alpha: spatial.alpha,
        thresholdVwc: todayThreshold.thresholdVwc,
      });
      runningEffectiveVwc = todayStep.rawNextVwc;
      if (todayStep.isStressed) anyLocalStressTriggered = true;

      const dayWaterRemainingMm = todayStep.waterRemainingToThresholdMm;
      const projectedVwc = todayStep.nextVwc;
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
        ks: todayStep.ks,
        etActual: todayStep.etActualMm,
        etLocal: todayStep.etAppliedMm,
        drainageMm: todayStep.drainageMm,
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
        ks: initialStress.ks,
        etActual: null,
        etLocal: null,
        drainageMm: 0,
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
        fao56BaseP: agro.fao56BaseP,
        lang,
      });

      const dayStep = computeWaterBalanceStep({
        currentVwc: runningEffectiveVwc,
        fcVwc: agro.soilThresholds.fc,
        pwpVwc: agro.soilThresholds.pwp,
        rootDepthCm: agro.rootDepthCm,
        p: dayThreshold.adjustedP,
        etcMm: etc,
        effectiveRainMm: effectiveRain,
        netFieldIrrigationMm: 0,
        vwcCoverageBasis: spatial.vwcCoverageBasis,
        fw: spatial.fw,
        alpha: spatial.alpha,
        thresholdVwc: dayThreshold.thresholdVwc,
      });
      runningEffectiveVwc = dayStep.rawNextVwc;
      if (dayStep.isStressed) anyLocalStressTriggered = true;

      const dayWaterRemainingMm = dayStep.waterRemainingToThresholdMm;
      const projectedVwc = dayStep.nextVwc;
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
        ks: dayStep.ks,
        etActual: dayStep.etActualMm,
        etLocal: dayStep.etAppliedMm,
        drainageMm: dayStep.drainageMm,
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

  if (spatial.vwcCoverageBasis === 'local_wetted_zone' && anyLocalStressTriggered) {
    alerts.push(
      isEn
        ? 'Water stress factor Ks < 1 is approximated from local wetted-zone moisture — local dryness around the sensor does not prove full depletion of the entire root zone.'
        : 'Коефіцієнт водного стресу Ks < 1 оцінено за локальною вологістю у зоні зволоження — підсихання біля датчика є наближенням і не означає повного виснаження всієї кореневої зони.'
    );
  }

  // Weather alerts based ONLY on valid non-limited future/remaining forecast days (never past rain, never greenhouse rain!)
  const heavyRainDay = forecastDays.find(
    (d) =>
      !d.isLimited &&
      agro.cultivationType !== 'greenhouse' &&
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

  // 6-factor confidence evaluation (weather availability alone NEVER yields 'high' confidence)
  const hasVerifiedCalibration = Boolean(
    evaluation.calibrationVerified ?? calibration?.agronomicPoints?.verified
  );
  const hasDefinedRootDepth = Boolean(
    calibration?.agronomicSettings?.rootDepthCm ||
      calibration?.agronomicSettings?.stageId ||
      agro.isAutoStage
  );
  const confidenceReasonsUk: string[] = [];

  const capConfidence = (maxLevel: ForecastConfidence) => {
    const order: Record<ForecastConfidence, number> = {
      none: 0,
      low: 1,
      medium: 2,
      high: 3,
    };
    if (order[forecastConfidence] > order[maxLevel]) {
      forecastConfidence = maxLevel;
    }
  };

  // Determine source, base confidence, and independent availability
  if (usingManualEtc) {
    forecastSource = 'manual_etc';
    forecastAvailability = 'available';
    forecastConfidence =
      agro.cultivationType === 'greenhouse' || isWeatherFreshOrCached ? 'high' : 'medium';
    if (agro.cultivationType !== 'greenhouse' && !isWeatherFreshOrCached) {
      confidenceReasonsUk.push(
        isEn
          ? 'Manual ETc active without fresh rainfall forecast'
          : 'Активна ручна ETc без свіжого прогнозу опадів'
      );
    }
  } else if (weatherForecastAvailable) {
    forecastSource = todayForecastLimited ? 'open_meteo_daily' : 'open_meteo_hourly_daily';
    forecastAvailability =
      todayForecastLimited || hasMissingDailyWeatherValues ? 'limited' : 'available';
    if (effectiveWeatherState === 'fresh' && !todayForecastLimited && !hasMissingDailyWeatherValues) {
      forecastConfidence = 'high';
    } else if (effectiveWeatherState === 'cached' && todayForecastLimited) {
      forecastConfidence = 'low';
      confidenceReasonsUk.push(
        isEn
          ? 'Cached weather with missing hourly data for today'
          : 'Кешовані погодні дані та відсутній погодинний прогноз на сьогодні'
      );
    } else {
      forecastConfidence = 'medium';
      if (effectiveWeatherState === 'cached') {
        confidenceReasonsUk.push(
          isEn ? 'Using cached weather forecast' : 'Використано кешований прогноз погоди'
        );
      }
      if (todayForecastLimited || hasMissingDailyWeatherValues) {
        confidenceReasonsUk.push(
          isEn
            ? 'Incomplete weather data for part of forecast horizon'
            : 'Неповні погодні дані на частину горизонту прогнозу'
        );
      }
    }

    // Protected cultivation (greenhouse) confidence & accuracy modifiers (Req 6, 13)
    if (agro.cultivationType === 'greenhouse') {
      if (agro.greenhouseType === 'heated') {
        forecastConfidence = 'low';
        forecastAvailability = 'limited';
        confidenceReasonsUk.push(
          isEn
            ? 'Heated greenhouse using outdoor ET₀'
            : 'Опалювана теплиця на основі зовнішньої ET₀'
        );
      } else if (!agro.greenhouseFactorCalibrated && !agro.kcIncludesGreenhouseAdjustment) {
        capConfidence('medium');
        confidenceReasonsUk.push(
          isEn
            ? `Greenhouse factor K_gh (${agro.greenhouseFactor.toFixed(2)}) is not calibrated`
            : `Коефіцієнт теплиці K_gh (${agro.greenhouseFactor.toFixed(2)}) не відкалібровано`
        );
      }
    }
  } else if (fallbackReliable) {
    forecastSource = 'sensor_dynamics';
    forecastConfidence = 'low';
    forecastAvailability = 'fallback';
    confidenceReasonsUk.push(
      isEn
        ? 'Estimated from 24h sensor drying trend without weather forecast'
        : 'Орієнтовна оцінка за 24-год динамікою датчика без прогнозу погоди'
    );
  } else if (thresholdAlreadyReached) {
    forecastSource = 'sensor_only';
    forecastConfidence = hasVerifiedCalibration ? 'high' : 'medium';
    forecastAvailability = 'unavailable';
    if (!hasVerifiedCalibration) {
      confidenceReasonsUk.push(
        isEn
          ? 'Sensor calibration is not verified'
          : 'Калібрування датчика не підтверджено'
      );
    }
  } else {
    forecastSource = 'none';
    forecastConfidence = 'none';
    forecastAvailability = 'unavailable';
    confidenceReasonsUk.push(
      isEn
        ? 'Valid weather forecast and drying trend are unavailable'
        : 'Немає валідного прогнозу погоди та стійкої динаміки висихання'
    );
  }

  // Apply remaining agronomic & spatial factors to active forecast calculations
  if (usingManualEtc || weatherForecastAvailable) {
    if (spatial.fwWasInvalid || spatial.alphaWasInvalid) {
      capConfidence('low');
      confidenceReasonsUk.push(
        isEn
          ? 'Invalid fw or α parameter corrected with safe fallback'
          : 'Некоректні значення fw або α замінено на безпечні'
      );
    }
    if (!hasVerifiedCalibration) {
      capConfidence('medium');
      confidenceReasonsUk.push(
        isEn
          ? 'Sensor calibration is not verified'
          : 'Калібрування датчика не підтверджено'
      );
    }
    if (!hasDefinedRootDepth) {
      capConfidence('medium');
      confidenceReasonsUk.push(
        isEn
          ? 'Root zone depth uses default estimate'
          : 'Глибина кореневої зони задана за типовим значенням'
      );
    }
    if (spatial.vwcCoverageBasis === 'local_wetted_zone') {
      if (!spatial.fwExplicitlyDefined) {
        capConfidence('medium');
        confidenceReasonsUk.push(
          isEn
            ? `Wetted fraction fw (${Math.round(spatial.fw * 100)}%) uses default value`
            : `Частка зволожуваної площі fw (${Math.round(spatial.fw * 100)}%) задана за замовчуванням`
        );
      }
      if (!spatial.alphaCalibrated) {
        capConfidence('medium');
        confidenceReasonsUk.push(
          isEn
            ? `Local ET share α (${spatial.alpha.toFixed(2)}) is not calibrated`
            : `Коефіцієнт локального водоспоживання α (${spatial.alpha.toFixed(2)}) не відкалібрований`
        );
      }
    }
    if (agro.cultivationType === 'orchard' && agro.youngOrchardKcNeedsConfirmation) {
      capConfidence('low');
      confidenceReasonsUk.push(
        isEn
          ? 'Young orchard Kc is not confirmed for current canopy cover'
          : 'Коефіцієнт Kc молодого саду не підтверджено для поточного покриття кронами'
      );
    }
  }

  const isIndicativeForecast =
    forecastConfidence !== 'high' ||
    !hasVerifiedCalibration ||
    Boolean(agro.youngOrchardKcNeedsConfirmation) ||
    (spatial.vwcCoverageBasis === 'local_wetted_zone' &&
      (!spatial.alphaCalibrated || !spatial.fwExplicitlyDefined));

  const reservePairText =
    spatial.vwcCoverageBasis === 'local_wetted_zone'
      ? isEn
        ? `${initialReserveMm.toFixed(1)} mm local / ${initialReserveM3Ha} m³/ha field equiv.`
        : `${initialReserveMm.toFixed(1)} мм лок. / ${initialReserveM3Ha} м³/га по полю`
      : isEn
      ? `${initialReserveMm.toFixed(1)} mm / ${initialReserveM3Ha} m³/ha`
      : `${initialReserveMm.toFixed(1)} мм / ${initialReserveM3Ha} м³/га`;

  if (thresholdAlreadyReached) {
    // Priority: live sensor reading ALWAYS determines immediate irrigation need regardless of weather.
    // The forecast model determines need & timing only — exact application norm comes solely from computeIrrigationRecommendation.
    status = 'irrigate_now';
    statusLabelUk = isEn ? 'Irrigation needed' : 'Потрібен полив';
    nextIrrigationLabelUk = isEn ? 'Today' : 'Сьогодні';
    recommendationUk = isEn
      ? `Soil moisture (${currentVwc.toFixed(1)}% VWC) is at or below the pre-irrigation threshold (${todayThreshold.thresholdVwc.toFixed(1)}% VWC). Irrigate today using the calculated irrigation system norm.`
      : `Вологість (${currentVwc.toFixed(1)}% VWC) досягла або нижча за передполивний поріг (${todayThreshold.thresholdVwc.toFixed(1)}% VWC). Рекомендується провести полив сьогодні відповідно до розрахованої норми зрошення.`;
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
        ? `Current water reserve above threshold is ${reservePairText}. Valid weather forecast is ${effectiveWeatherState === 'stale' ? 'stale' : 'unavailable'}, and 24h sensor drying trend is insufficient or unstable — irrigation date cannot be determined.`
        : `Поточний запас вологи до порогу — ${reservePairText}. Прогноз погоди ${effectiveWeatherState === 'stale' ? 'застарілий' : 'недоступний'}, а даних висихання датчика за 24 год недостатньо або тенденція нестабільна — дата поливу невизначена.`;
    }
  } else if (reachesThresholdLaterToday) {
    status = 'irrigate_soon';
    statusLabelUk = isEn
      ? 'Prepare to irrigate today'
      : 'Підготуйтеся до поливу сьогодні';
    recommendationUk = isEn
      ? `Water reserve above threshold is ${reservePairText}, but remaining daytime ETc (${remainingEtcToday !== null ? `${remainingEtcToday.toFixed(1)} mm` : '—'}) is projected to reach the threshold before the end of today.`
      : `Запас вологи до порогу — ${reservePairText}, однак за прогнозом залишку доби (ETc ${remainingEtcToday !== null ? `${remainingEtcToday.toFixed(1)} мм` : '—'}) поріг буде досягнутий до кінця сьогоднішньої доби. Підготуйтеся до поливу сьогодні.`;
  } else if (firstIrrigationDayIndex === 1) {
    status = 'irrigate_soon';
    statusLabelUk = isEn ? 'Irrigate soon' : 'Скоро полив';
    recommendationUk = isEn
      ? `Water reserve above threshold is ${reservePairText}. Plan irrigation for tomorrow (${firstIrrigationDate ? formatShortIsoDate(firstIrrigationDate, 'en') : ''}). Forecast updates automatically with new sensor readings.`
      : `Запас вологи до порогу — ${reservePairText}. Заплануйте полив на завтра (${firstIrrigationDate ? formatShortIsoDate(firstIrrigationDate, 'ua') : ''}). Прогноз автоматично уточнюється після оновлення даних станції.`;
  } else if (heavyRainDay && (firstIrrigationDayIndex === null || firstIrrigationDayIndex > 3)) {
    status = 'rain_expected';
    statusLabelUk = isEn ? 'Rain expected' : 'Очікується дощ';
    recommendationUk = isEn
      ? `Water reserve is ${reservePairText} and effective rainfall is forecast in the coming days. You may defer irrigation and re-check soil moisture after rain.`
      : `Запас вологи становить ${reservePairText}, а найближчими днями прогнозуються ефективні опади. Полив можна відкласти й перевірити фактичну вологість після дощу.`;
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
      ? `Schedule irrigation ${nextPhrase}${datePart}. Water reserve above threshold is ${reservePairText}.${
          agro.cultivationType === 'greenhouse' && agro.greenhouseType === 'heated' && !usingManualEtc
            ? ' Note: heated greenhouse forecast based on outdoor ET₀ has limited accuracy — consider entering manual daily ETc.'
            : ' Forecast updates automatically as sensor and weather data refresh.'
        }`
      : `Запланувати полив ${nextPhrase}${datePart}. Запас води до порогу — ${reservePairText}.${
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
      ? `Available water reserve (${reservePairText}) is sufficient through ${horizonLabel} without irrigation under the current ${usingManualEtc ? 'manual ETc' : 'weather'} forecast.`
      : `Запасу доступної вологи (${reservePairText}) достатньо щонайменше до ${horizonLabel} без поливу за поточного ${usingManualEtc ? 'ручного прогнозу ETc' : 'прогнозу погоди'}.`;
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
    ...spatialMeta,
    ...orchardMeta,
    ...fao2025DisplayMeta,
    isIndicativeForecast,
    confidenceReasonsUk,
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
