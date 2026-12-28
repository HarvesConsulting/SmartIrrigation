import type {
  IrrigationConfidenceLevel,
  IrrigationForecastResult,
  IrrigationMethod,
  IrrigationRecommendationResult,
  IrrigationSystemSettings,
  MoistureEvaluation,
  SectorIrrigationSummary,
  SensorCalibration,
  VwcCoverageBasis,
  WettedFractionMode,
} from '../types';
import type { Language } from '../contexts/LanguageContext';
import { resolveStationAgronomics } from './waterBalance';

/**
 * Default irrigation application efficiency by method (fractions in (0, 1]):
 * - drip: 0.90 (90%)
 * - sprinkler: 0.75 (75%)
 * - surface: 0.60 (60%)
 */
export const DEFAULT_IRRIGATION_EFFICIENCY: Record<IrrigationMethod, number> = {
  drip: 0.9,
  sprinkler: 0.75,
  surface: 0.6,
};

export const DEFAULT_WETTED_FRACTION_BY_METHOD: Record<IrrigationMethod, number> = {
  drip: 0.5,
  sprinkler: 1.0,
  surface: 1.0,
};

export const DEFAULT_COVERAGE_BASIS_BY_METHOD: Record<IrrigationMethod, VwcCoverageBasis> = {
  drip: 'local_wetted_zone',
  sprinkler: 'field_average',
  surface: 'field_average',
};

const clamp = (val: number, min: number, max: number): number => Math.min(max, Math.max(min, val));

const isPositiveFinite = (val: unknown): val is number =>
  typeof val === 'number' && Number.isFinite(val) && val > 0;

const isNonNegativeFinite = (val: unknown): val is number =>
  typeof val === 'number' && Number.isFinite(val) && val >= 0;

const roundTo = (val: number, digits: number): number => {
  const factor = Math.pow(10, digits);
  return Math.round(val * factor) / factor;
};

/**
 * Formats irrigation duration in hours into a concise localized string (e.g. "2 год 15 хв" / "2h 15m").
 */
export const formatIrrigationDuration = (
  hours: number | null,
  lang: Language = 'ua'
): string | null => {
  if (hours === null || !Number.isFinite(hours) || hours < 0) return null;
  const totalMinutes = Math.round(hours * 60);
  if (totalMinutes <= 0) {
    return lang === 'en' ? '0 min' : '0 хв';
  }
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) {
    return lang === 'en' ? `${m} min` : `${m} хв`;
  }
  if (m === 0) {
    return lang === 'en' ? `${h} h` : `${h} год`;
  }
  return lang === 'en' ? `${h} h ${m} min` : `${h} год ${m} хв`;
};

export interface WettedFractionResolution {
  wettedFraction: number;
  wettedStripOverlap: boolean;
  mode: WettedFractionMode;
}

/**
 * Resolves wetted area fraction in (0, 1] either manually or from wetted strip width
 * and irrigation line spacing, capping overlapping strips at 1.0 (100%).
 */
export const resolveWettedFraction = (
  settings?: IrrigationSystemSettings,
  method: IrrigationMethod = 'drip'
): WettedFractionResolution => {
  const mode: WettedFractionMode =
    settings?.wettedFractionMode === 'geometry' ? 'geometry' : 'manual';

  if (
    mode === 'geometry' &&
    isPositiveFinite(settings?.wettedStripWidthM) &&
    isPositiveFinite(settings?.lineSpacingM)
  ) {
    const rawRatio = settings.wettedStripWidthM / settings.lineSpacingM;
    const wettedStripOverlap = settings.wettedStripWidthM > settings.lineSpacingM;
    const wettedFraction = roundTo(clamp(rawRatio, 0.05, 1.0), 3);
    return { wettedFraction, wettedStripOverlap, mode: 'geometry' };
  }

  const fallbackDefault = DEFAULT_WETTED_FRACTION_BY_METHOD[method] ?? 1.0;
  const manualVal = isPositiveFinite(settings?.wettedFraction)
    ? clamp(settings.wettedFraction, 0.05, 1.0)
    : fallbackDefault;

  return {
    wettedFraction: roundTo(manualVal, 3),
    wettedStripOverlap: false,
    mode: 'manual',
  };
};

export interface DripFlowCalculation {
  flowM3HaH: number | null;
  flowM3H: number | null;
}

/**
 * Alternative drip irrigation flow rate calculation:
 *   flowM3HaH = 10 * emitterFlowLh / (emitterSpacingM * lineSpacingM)
 *   flowM3H   = flowM3HaH * areaHa
 */
export const calculateDripSystemFlow = (
  emitterFlowLh?: number,
  emitterSpacingM?: number,
  lineSpacingM?: number,
  areaHa?: number
): DripFlowCalculation => {
  if (
    !isPositiveFinite(emitterFlowLh) ||
    !isPositiveFinite(emitterSpacingM) ||
    !isPositiveFinite(lineSpacingM)
  ) {
    return { flowM3HaH: null, flowM3H: null };
  }
  const flowM3HaH = roundTo((10 * emitterFlowLh) / (emitterSpacingM * lineSpacingM), 3);
  const flowM3H = isPositiveFinite(areaHa) ? roundTo(flowM3HaH * areaHa, 3) : null;
  return { flowM3HaH, flowM3H };
};

export interface ResolvedFlowRate {
  flowM3H: number | null;
  flowSource: 'measured' | 'drip_calculated' | 'missing';
  calculatedFlowM3HaH: number | null;
  calculatedFlowM3H: number | null;
}

/**
 * Resolves effective sector flow rate (m³/h).
 * Measured flow rate ALWAYS has priority over calculated drip flow.
 */
export const resolveSectorFlowRate = (
  settings?: IrrigationSystemSettings,
  method: IrrigationMethod = 'drip'
): ResolvedFlowRate => {
  const areaHa = isPositiveFinite(settings?.areaHa) ? settings.areaHa : undefined;
  const dripCalc =
    method === 'drip'
      ? calculateDripSystemFlow(
          settings?.emitterFlowLh,
          settings?.emitterSpacingM,
          settings?.lineSpacingM,
          areaHa
        )
      : { flowM3HaH: null, flowM3H: null };

  if (isPositiveFinite(settings?.flowM3H)) {
    return {
      flowM3H: roundTo(settings.flowM3H, 3),
      flowSource: 'measured',
      calculatedFlowM3HaH: dripCalc.flowM3HaH,
      calculatedFlowM3H: dripCalc.flowM3H,
    };
  }

  if (dripCalc.flowM3H !== null && dripCalc.flowM3H > 0) {
    return {
      flowM3H: dripCalc.flowM3H,
      flowSource: 'drip_calculated',
      calculatedFlowM3HaH: dripCalc.flowM3HaH,
      calculatedFlowM3H: dripCalc.flowM3H,
    };
  }

  return {
    flowM3H: null,
    flowSource: 'missing',
    calculatedFlowM3HaH: dripCalc.flowM3HaH,
    calculatedFlowM3H: dripCalc.flowM3H,
  };
};

export interface IrrigationNormInput {
  evaluation: MoistureEvaluation | null;
  calibration?: SensorCalibration;
  forecast?: IrrigationForecastResult | null;
  manualThresholdAwPct?: number;
  isOffline?: boolean;
  isError?: boolean;
  lang?: Language;
}

const buildForecastRainPlanningNote = (
  forecast: IrrigationForecastResult | null | undefined,
  lang: Language
): string | null => {
  if (!forecast || forecast.cultivationType === 'greenhouse') return null;
  if (forecast.weatherState === 'stale' || forecast.weatherState === 'unavailable') return null;
  const nearDays = (forecast.forecastDays || []).filter((d) => d.dayIndex === 0 || d.dayIndex === 1);
  const rainSum = nearDays.reduce((acc, d) => {
    if (typeof d.effectiveRain === 'number' && Number.isFinite(d.effectiveRain) && d.effectiveRain > 0) {
      return acc + d.effectiveRain;
    }
    return acc;
  }, 0);

  if (rainSum < 1.5) return null;
  const roundedRain = roundTo(rainSum, 1);
  return lang === 'en'
    ? `Planning note: ~${roundedRain} mm of effective rain expected within 48h (not subtracted from current deficit; account for it when scheduling).`
    : `Планування: очікується ~${roundedRain} мм ефективних опадів за 48 год (не віднімаються від поточного дефіциту — врахуйте при запуску поливу).`;
};

const getConfidenceLabel = (level: IrrigationConfidenceLevel, lang: Language): string => {
  switch (level) {
    case 'verified':
      return lang === 'en'
        ? 'Verified (calibration confirmed)'
        : 'Підтверджений (калібрування верифіковано)';
    case 'indicative':
      return lang === 'en'
        ? 'Indicative (calibration unverified)'
        : 'Орієнтовний (калібрування не підтверджено)';
    case 'manual':
      return lang === 'en'
        ? 'Manual norm (user-defined, relative mode)'
        : 'Ручна норма (задана користувачем, відносний режим)';
    case 'unavailable':
    default:
      return lang === 'en'
        ? 'Unavailable (unreliable or missing sensor data)'
        : 'Недоступний (недостовірні або відсутні показники)';
  }
};

/**
 * Computes recommended irrigation norm (mm & m³/ha), total water volume (m³),
 * irrigation duration (hours), and optional dose splitting for a station/sector.
 *
 * Strict physical guarantees:
 * - netMm = max(0, (targetVWC - currentVWC) / 100 * rootDepthCm / 100 * 1000)
 * - targetVWC <= FC (user may set a lower target)
 * - local_wetted_zone: grossMm = netMm * wettedFraction / efficiency
 * - field_average:     grossMm = netMm / efficiency (never applies wettedFraction twice)
 * - irrigationM3Ha = grossMm * 10
 * - totalVolumeM3  = irrigationM3Ha * areaHa
 * - durationHours  = totalVolumeM3 / flowM3H (measured flow always has priority over calculated drip flow)
 * - Future forecast rain is NEVER subtracted from current deficit; reported separately for planning.
 * - Uncalibrated relative index NEVER computes a physical water norm from sensor readings.
 * - Unverified VWC calibration marks results as indicative; invalid/missing readings block exact norm.
 */
export const computeIrrigationRecommendation = ({
  evaluation,
  calibration,
  forecast = null,
  manualThresholdAwPct,
  isOffline = false,
  isError = false,
  lang = 'ua',
}: IrrigationNormInput): IrrigationRecommendationResult => {
  const isEn = lang === 'en';
  const sys = calibration?.irrigationSystem;
  const method: IrrigationMethod =
    sys?.method === 'sprinkler' || sys?.method === 'surface' ? sys.method : 'drip';
  const sectorId = sys?.sectorId?.trim() ? sys.sectorId.trim() : null;
  const efficiency = isPositiveFinite(sys?.efficiency)
    ? roundTo(clamp(sys.efficiency, 0.1, 1.0), 3)
    : DEFAULT_IRRIGATION_EFFICIENCY[method];
  const vwcCoverageBasis: VwcCoverageBasis =
    sys?.vwcCoverageBasis === 'local_wetted_zone' || sys?.vwcCoverageBasis === 'field_average'
      ? sys.vwcCoverageBasis
      : DEFAULT_COVERAGE_BASIS_BY_METHOD[method];
  const wettedRes = resolveWettedFraction(sys, method);
  const effectiveWettedFactor =
    vwcCoverageBasis === 'local_wetted_zone' ? wettedRes.wettedFraction : 1.0;
  const areaHa = isPositiveFinite(sys?.areaHa) ? roundTo(sys.areaHa, 4) : null;
  const flowRes = resolveSectorFlowRate(sys, method);
  const maxSingleDoseMm = isPositiveFinite(sys?.maxSingleDoseMm)
    ? roundTo(sys.maxSingleDoseMm, 1)
    : null;
  const forecastRainNoteUk = buildForecastRainPlanningNote(forecast, lang);

  const warnings: string[] = [];
  if (wettedRes.wettedStripOverlap) {
    warnings.push(
      isEn
        ? 'Wetted strips overlap (strip width exceeds line spacing); wetted fraction is capped at 100%.'
        : 'Зволожені смуги перекриваються (ширина смуги більша за крок ліній); частку зволоження обмежено 100%.'
    );
  }

  const mode = calibration?.mode || evaluation?.mode || 'relative';

  // =========================================================================
  // 1. RELATIVE MODE (Req 11): Never calculate physical water norm from sensor index.
  //    Allow manual norm (m³/ha) -> totalVolumeM3 & durationHours.
  // =========================================================================
  if (mode === 'relative') {
    const manualNorm = isNonNegativeFinite(sys?.manualNormM3Ha)
      ? roundTo(sys.manualNormM3Ha, 1)
      : null;

    if (manualNorm === null) {
      return {
        status: 'unavailable',
        confidence: 'unavailable',
        confidenceLabelUk: getConfidenceLabel('unavailable', lang),
        isIndicative: false,
        isExactBlocked: true,
        reasonUk: isEn
          ? 'Relative index mode does not compute physical water depth from sensor readings. Enter a manual norm (m³/ha) in irrigation settings to estimate volume and duration.'
          : 'Для відносного індексу фізична норма води з датчика не розраховується. Задайте ручну норму (м³/га) у налаштуваннях зрошення для розрахунку об’єму й тривалості.',
        method,
        sectorId,
        vwcCoverageBasis,
        currentVwc: null,
        fcVwc: null,
        targetVwc: null,
        targetWasClampedToFc: false,
        thresholdVwc: null,
        rootDepthCm: null,
        efficiency,
        wettedFraction: wettedRes.wettedFraction,
        effectiveWettedFactor,
        wettedStripOverlap: wettedRes.wettedStripOverlap,
        areaHa,
        flowM3H: flowRes.flowM3H,
        flowSource: flowRes.flowSource,
        calculatedFlowM3HaH: flowRes.calculatedFlowM3HaH,
        calculatedFlowM3H: flowRes.calculatedFlowM3H,
        localDeficitMm: null,
        netMm: null,
        fieldNetMm: null,
        grossMm: null,
        irrigationM3Ha: null,
        totalVolumeM3: null,
        durationHours: null,
        durationFormattedUk: null,
        maxSingleDoseMm,
        splitApplications: 0,
        perApplicationGrossMm: null,
        perApplicationM3Ha: null,
        perApplicationVolumeM3: null,
        perApplicationDurationHours: null,
        perApplicationDurationFormattedUk: null,
        forecastRainNoteUk: null,
        warnings,
      };
    }

    const totalVolumeM3 = areaHa !== null ? roundTo(manualNorm * areaHa, 1) : null;
    const durationHours =
      totalVolumeM3 !== null && flowRes.flowM3H !== null && flowRes.flowM3H > 0
        ? roundTo(totalVolumeM3 / flowRes.flowM3H, 2)
        : null;

    if (areaHa === null) {
      warnings.push(
        isEn
          ? 'Enter sector area (ha) to calculate total water volume and duration.'
          : 'Вкажіть площу поливного сектора (га) для розрахунку загального об’єму й тривалості.'
      );
    } else if (flowRes.flowM3H === null && manualNorm > 0) {
      warnings.push(
        isEn
          ? 'Enter sector flow rate (m³/h) or drip emitter parameters to calculate irrigation duration.'
          : 'Вкажіть продуктивність сектора (м³/год) або параметри краплинної лінії для розрахунку тривалості.'
      );
    }

    const manualEquivMm = manualNorm / 10;
    const splitApplications =
      manualNorm <= 0
        ? 0
        : maxSingleDoseMm !== null && manualEquivMm > maxSingleDoseMm
        ? Math.ceil(manualEquivMm / maxSingleDoseMm)
        : 1;
    const perApplicationM3Ha =
      splitApplications > 0 ? roundTo(manualNorm / splitApplications, 1) : null;
    const perApplicationVolumeM3 =
      splitApplications > 0 && totalVolumeM3 !== null
        ? roundTo(totalVolumeM3 / splitApplications, 1)
        : null;
    const perApplicationDurationHours =
      splitApplications > 0 && durationHours !== null
        ? roundTo(durationHours / splitApplications, 2)
        : null;

    return {
      status: manualNorm <= 0 ? 'no_deficit' : 'manual_norm',
      confidence: 'manual',
      confidenceLabelUk: getConfidenceLabel('manual', lang),
      isIndicative: false,
      isExactBlocked: false,
      reasonUk: isEn
        ? `User-defined manual irrigation norm (${manualNorm} m³/ha) is used because the station runs in relative index mode.`
        : `Використовується ручна норма поливу, задана користувачем (${manualNorm} м³/га), оскільки станція працює у відносному режимі.`,
      method,
      sectorId,
      vwcCoverageBasis,
      currentVwc: null,
      fcVwc: null,
      targetVwc: null,
      targetWasClampedToFc: false,
      thresholdVwc: null,
      rootDepthCm: null,
      efficiency,
      wettedFraction: wettedRes.wettedFraction,
      effectiveWettedFactor,
      wettedStripOverlap: wettedRes.wettedStripOverlap,
      areaHa,
      flowM3H: flowRes.flowM3H,
      flowSource: flowRes.flowSource,
      calculatedFlowM3HaH: flowRes.calculatedFlowM3HaH,
      calculatedFlowM3H: flowRes.calculatedFlowM3H,
      localDeficitMm: null,
      netMm: null,
      fieldNetMm: null,
      grossMm: null,
      irrigationM3Ha: manualNorm,
      totalVolumeM3,
      durationHours,
      durationFormattedUk: formatIrrigationDuration(durationHours, lang),
      maxSingleDoseMm,
      splitApplications,
      perApplicationGrossMm: null,
      perApplicationM3Ha,
      perApplicationVolumeM3,
      perApplicationDurationHours,
      perApplicationDurationFormattedUk: formatIrrigationDuration(perApplicationDurationHours, lang),
      forecastRainNoteUk: null,
      warnings,
    };
  }

  // =========================================================================
  // 2. AGRONOMIC MODE — Validate sensor readings & soil parameters (Req 1 & 12)
  // =========================================================================
  const agro = resolveStationAgronomics(calibration, manualThresholdAwPct);
  const fcVwc = evaluation?.soilThresholds?.fc ?? forecast?.fcVwc ?? agro.soilThresholds.fc;
  const pwpVwc = evaluation?.soilThresholds?.pwp ?? forecast?.pwpVwc ?? agro.soilThresholds.pwp;
  const rootDepthCm = evaluation?.rootDepthCm ?? forecast?.rootDepthCm ?? agro.rootDepthCm;
  const thresholdVwc =
    forecast?.thresholdVwc ?? evaluation?.thresholdVwc ?? agro.thresholdVwc;

  // Target moisture after irrigation MUST NOT exceed FC (Req 5)
  const hasCustomTarget = isNonNegativeFinite(sys?.targetVwcPct);
  const targetWasClampedToFc = hasCustomTarget && sys!.targetVwcPct! > fcVwc;
  const targetVwc = hasCustomTarget
    ? clamp(sys!.targetVwcPct!, 0, fcVwc)
    : fcVwc;

  if (targetWasClampedToFc) {
    warnings.push(
      isEn
        ? `Target moisture was capped at Field Capacity (FC = ${fcVwc}% VWC) to avoid drainage losses.`
        : `Цільову вологість обмежено польовою вологоємністю (FC = ${fcVwc}% VWC), щоб уникнути втрат на дренаж.`
    );
  }

  const hasInvalidCalibration =
    !Number.isFinite(fcVwc) ||
    !Number.isFinite(pwpVwc) ||
    fcVwc <= pwpVwc ||
    !Number.isFinite(rootDepthCm) ||
    rootDepthCm <= 0 ||
    !Number.isFinite(thresholdVwc) || thresholdVwc < pwpVwc || thresholdVwc >= fcVwc;
  const hasInvalidTarget = !Number.isFinite(targetVwc) || targetVwc <= thresholdVwc || targetVwc > fcVwc;

  const isReadingUnavailable =
    isOffline ||
    isError ||
    !evaluation ||
    evaluation.state === 'AIR' ||
    evaluation.state === 'OUT_OF_RANGE' ||
    evaluation.vwc === null ||
    !Number.isFinite(evaluation.vwc);

  if (hasInvalidCalibration || isReadingUnavailable || hasInvalidTarget) {
    const reasonUk = isOffline
      ? isEn
        ? 'Station is offline — exact irrigation norm cannot be calculated.'
        : 'Станція не на зв’язку — точну норму поливу визначити неможливо.'
      : isError
      ? isEn
        ? 'Telemetry is stale/delayed — exact irrigation norm is blocked until fresh readings arrive.'
        : 'Дані застаріли або затримуються — розрахунок точної норми призупинено.'
      : evaluation?.state === 'AIR'
      ? isEn
        ? 'Sensor has lost soil contact (AIR) — irrigation norm is unavailable.'
        : 'Датчик у повітрі (втрачено контакт із ґрунтом) — норма поливу недоступна.'
      : hasInvalidCalibration || evaluation?.state === 'OUT_OF_RANGE'
      ? isEn
        ? 'Invalid soil or sensor calibration — configure valid PWP/FC and sensor points before calculating irrigation norm.'
        : 'Некоректне калібрування датчика або ґрунту — налаштуйте коректні точки PWP/FC для розрахунку норми.'
      : hasInvalidTarget && !isReadingUnavailable
      ? isEn
        ? 'Target moisture must be above the active pre-irrigation threshold and no higher than FC.'
        : 'Цільова вологість має бути вищою за активний передполивний поріг і не перевищувати НВ (FC).'
      : isEn
      ? 'No valid VWC measurement — irrigation norm is unavailable.'
      : 'Відсутній валідний показник VWC — норма поливу недоступна.';

    return {
      status: 'unavailable',
      confidence: 'unavailable',
      confidenceLabelUk: getConfidenceLabel('unavailable', lang),
      isIndicative: false,
      isExactBlocked: true,
      reasonUk,
      method,
      sectorId,
      vwcCoverageBasis,
      currentVwc: null,
      fcVwc: Number.isFinite(fcVwc) ? fcVwc : null,
      targetVwc: Number.isFinite(targetVwc) ? targetVwc : null,
      targetWasClampedToFc,
      thresholdVwc: Number.isFinite(thresholdVwc) ? thresholdVwc : null,
      rootDepthCm: Number.isFinite(rootDepthCm) ? rootDepthCm : null,
      efficiency,
      wettedFraction: wettedRes.wettedFraction,
      effectiveWettedFactor,
      wettedStripOverlap: wettedRes.wettedStripOverlap,
      areaHa,
      flowM3H: flowRes.flowM3H,
      flowSource: flowRes.flowSource,
      calculatedFlowM3HaH: flowRes.calculatedFlowM3HaH,
      calculatedFlowM3H: flowRes.calculatedFlowM3H,
      localDeficitMm: null,
      netMm: null,
      fieldNetMm: null,
      grossMm: null,
      irrigationM3Ha: null,
      totalVolumeM3: null,
      durationHours: null,
      durationFormattedUk: null,
      maxSingleDoseMm,
      splitApplications: 0,
      perApplicationGrossMm: null,
      perApplicationM3Ha: null,
      perApplicationVolumeM3: null,
      perApplicationDurationHours: null,
      perApplicationDurationFormattedUk: null,
      forecastRainNoteUk,
      warnings,
    };
  }

  const currentVwc = evaluation.vwc!;
  const isVerified = Boolean(evaluation.calibrationVerified);
  const confidence: IrrigationConfidenceLevel = isVerified ? 'verified' : 'indicative';
  const isIndicative = !isVerified;

  if (isIndicative) {
    warnings.push(
      isEn
        ? 'VWC calibration is not field-verified — irrigation norm and duration are indicative.'
        : 'Калібрування VWC не підтверджено в полі — норма та тривалість поливу є орієнтовними.'
    );
  }

  // Req 13: At/above FC or excess moisture -> current recommended norm is strictly 0
  const isAtOrAboveFcOrExcess =
    currentVwc >= fcVwc ||
    evaluation.state === 'SATURATED' ||
    evaluation.state === 'OVERWET';

  // Req 4: Net_mm = max(0, (targetVWC - currentVWC) / 100 * rootDepthCm * 10)
  const potentialNet = isAtOrAboveFcOrExcess
    ? 0
    : Math.max(0, ((targetVwc - currentVwc) / 100) * (rootDepthCm / 100) * 1000);
  const potentialFieldNet = potentialNet * effectiveWettedFactor;
  const potentialGross = potentialFieldNet / efficiency;

  const thresholdReached = currentVwc <= thresholdVwc;
  const rawNetMm = thresholdReached ? potentialNet : 0;
  const netMm = roundTo(rawNetMm, 2);

  // Field_net_mm = Net_mm * effectiveWettedFactor (never applied twice)
  const rawFieldNetMm = thresholdReached ? rawNetMm * effectiveWettedFactor : 0;
  const fieldNetMm = roundTo(rawFieldNetMm, 2);

  // Gross_mm = Field_net_mm / efficiency
  const rawGrossMm = rawFieldNetMm <= 0 ? 0 : rawFieldNetMm / efficiency;
  const grossMm = roundTo(rawGrossMm, 2);

  // Req 8: irrigationM3Ha = grossMm * 10; totalVolumeM3 = irrigationM3Ha * areaHa; durationHours = totalVolumeM3 / flowM3H
  const irrigationM3Ha = roundTo(rawGrossMm * 10, 1);
  const totalVolumeM3 =
    areaHa !== null ? roundTo(rawGrossMm * 10 * areaHa, 1) : null;
  const durationHours =
    totalVolumeM3 !== null && flowRes.flowM3H !== null && flowRes.flowM3H > 0
      ? roundTo(totalVolumeM3 / flowRes.flowM3H, 2)
      : null;

  if (grossMm > 0) {
    if (areaHa === null) {
      warnings.push(
        isEn
          ? 'Set sector area (ha) in irrigation settings to compute total water volume (m³) and duration.'
          : 'Задайте площу поливного сектора (га) у налаштуваннях зрошення для розрахунку загального об’єму (м³) та тривалості.'
      );
    } else if (flowRes.flowM3H === null) {
      warnings.push(
        isEn
          ? 'Set measured sector flow rate (m³/h) or drip line geometry to compute irrigation duration.'
          : 'Задайте фактичну продуктивність (м³/год) або параметри краплинної лінії для розрахунку тривалості поливу.'
      );
    }
  }

  // Req 15: Split gross norm into multiple applications if it exceeds maxSingleDoseMm
  const splitApplications =
    grossMm <= 0
      ? 0
      : maxSingleDoseMm !== null && grossMm > maxSingleDoseMm
      ? Math.ceil(grossMm / maxSingleDoseMm)
      : 1;
  const perApplicationGrossMm =
    splitApplications > 0 ? roundTo(grossMm / splitApplications, 2) : null;
  const perApplicationM3Ha =
    splitApplications > 0 ? roundTo(irrigationM3Ha / splitApplications, 1) : null;
  const perApplicationVolumeM3 =
    splitApplications > 0 && totalVolumeM3 !== null
      ? roundTo(totalVolumeM3 / splitApplications, 1)
      : null;
  const perApplicationDurationHours =
    splitApplications > 0 && durationHours !== null
      ? roundTo(durationHours / splitApplications, 2)
      : null;

  const status = grossMm <= 0 ? 'no_deficit' : 'ready';
  const reasonUk =
    grossMm <= 0
      ? isAtOrAboveFcOrExcess
        ? isEn
          ? `Moisture has reached or exceeded FC (${fcVwc}% VWC) — recommended current norm is 0 mm.`
          : `Вологість досягла або перевищила FC (${fcVwc}% VWC) — рекомендована поточна норма дорівнює 0 мм.`
        : !thresholdReached
        ? isEn
          ? `Current moisture (${currentVwc.toFixed(1)}% VWC) is above the irrigation threshold (${thresholdVwc.toFixed(1)}% VWC) — no irrigation now.`
          : `Поточна вологість (${currentVwc.toFixed(1)}% VWC) вища за передполивний поріг (${thresholdVwc.toFixed(1)}% VWC) — полив зараз не потрібен.`
        : isEn
        ? `Current moisture (${currentVwc.toFixed(1)}% VWC) is at or above target (${targetVwc.toFixed(1)}% VWC) — no irrigation deficit.`
        : `Поточна вологість (${currentVwc.toFixed(1)}% VWC) не нижча за цільову (${targetVwc.toFixed(1)}% VWC) — дефіциту немає.`
      : isIndicative
      ? isEn
        ? `Indicative replenishment from ${currentVwc.toFixed(1)}% to ${targetVwc.toFixed(1)}% VWC across ${rootDepthCm} cm root zone (calibration unverified).`
        : `Орієнтовне поповнення з ${currentVwc.toFixed(1)}% до ${targetVwc.toFixed(1)}% VWC у шарі ${rootDepthCm} см (калібрування не підтверджено).`
      : isEn
      ? `Replenishment from ${currentVwc.toFixed(1)}% to ${targetVwc.toFixed(1)}% VWC across ${rootDepthCm} cm root zone.`
      : `Поповнення з ${currentVwc.toFixed(1)}% до ${targetVwc.toFixed(1)}% VWC у кореневій зоні ${rootDepthCm} см.`;

  return {
    status,
    confidence,
    confidenceLabelUk: getConfidenceLabel(confidence, lang),
    isIndicative,
    isExactBlocked: false,
    reasonUk,
    method,
    sectorId,
    vwcCoverageBasis,
    currentVwc,
    fcVwc,
    targetVwc,
    targetWasClampedToFc,
    thresholdVwc,
    rootDepthCm,
    efficiency,
    wettedFraction: wettedRes.wettedFraction,
    effectiveWettedFactor,
    wettedStripOverlap: wettedRes.wettedStripOverlap,
    areaHa,
    flowM3H: flowRes.flowM3H,
    flowSource: flowRes.flowSource,
    calculatedFlowM3HaH: flowRes.calculatedFlowM3HaH,
    calculatedFlowM3H: flowRes.calculatedFlowM3H,
    localDeficitMm: roundTo(potentialNet, 2),
    potentialNetMm: roundTo(potentialNet, 2),
    potentialFieldNetMm: roundTo(potentialFieldNet, 2),
    potentialGrossMm: roundTo(potentialGross, 2),
    potentialIrrigationM3Ha: roundTo(potentialGross * 10, 1),
    netMm,
    fieldNetMm,
    grossMm,
    irrigationM3Ha,
    totalVolumeM3,
    durationHours,
    durationFormattedUk: formatIrrigationDuration(durationHours, lang),
    maxSingleDoseMm,
    splitApplications,
    perApplicationGrossMm,
    perApplicationM3Ha,
    perApplicationVolumeM3,
    perApplicationDurationHours,
    perApplicationDurationFormattedUk: formatIrrigationDuration(perApplicationDurationHours, lang),
    forecastRainNoteUk,
    warnings,
  };
};

/**
 * Deduplicates irrigation volume across multiple stations sharing the same irrigation sectorId (Req 18).
 * Stations with the same non-empty normalized sectorId are aggregated into ONE sector entry
 * (using the average of valid recommendations in that sector rather than summing duplicates).
 */
export const aggregateSectorIrrigationSummaries = (
  sensorEntries: Array<{
    sensorKey: string;
    label: string;
    recommendation: IrrigationRecommendationResult;
  }>,
  lang: Language = 'ua'
): {
  sectors: SectorIrrigationSummary[];
  totalFarmVolumeM3: number | null;
  sharedSectorCount: number;
} => {
  const groups = new Map<
    string,
    {
      sectorName: string;
      items: Array<{ sensorKey: string; recommendation: IrrigationRecommendationResult }>;
    }
  >();

  for (const entry of sensorEntries) {
    const rawSector = entry.recommendation.sectorId?.trim() || '';
    const key = rawSector
      ? `sector::${rawSector.toLowerCase()}`
      : `station::${entry.sensorKey}`;
    const displayName = rawSector || entry.label || entry.sensorKey;

    const existing = groups.get(key);
    if (existing) {
      existing.items.push({ sensorKey: entry.sensorKey, recommendation: entry.recommendation });
    } else {
      groups.set(key, {
        sectorName: displayName,
        items: [{ sensorKey: entry.sensorKey, recommendation: entry.recommendation }],
      });
    }
  }

  const sectors: SectorIrrigationSummary[] = [];
  let farmVolumeSum = 0;
  let hasAnyVolume = false;
  let sharedSectorCount = 0;
  let hasConfigurationConflict = false;

  groups.forEach((group, sectorKey) => {
    const isSharedSector = group.items.length > 1;
    if (isSharedSector) sharedSectorCount += 1;

    const sharedKeys = ['areaHa', 'flowM3H', 'method', 'efficiency', 'vwcCoverageBasis', 'effectiveWettedFactor', 'maxSingleDoseMm'] as const;
    const conflict = isSharedSector && sharedKeys.some((key) => {
      const values = group.items.map(i => i.recommendation[key]).filter(v => v !== null && v !== undefined);
      return values.some(v => typeof v === 'number' && typeof values[0] === 'number'
        ? Math.abs(v - values[0]) > 1e-6
        : v !== values[0]);
    });
    if (conflict) {
      hasConfigurationConflict = true;
      sectors.push({
        sectorKey, sectorName: group.sectorName,
        sensorKeys: group.items.map(i => i.sensorKey),
        isSharedSector, configurationConflict: true,
        configurationWarningUk: lang === 'en'
          ? 'Conflicting irrigation settings in shared sector. Align area, flow, method, efficiency, coverage and maximum dose.'
          : 'Суперечливі налаштування спільного сектора. Узгодьте площу, витрату, метод, ефективність, покриття та максимальну норму.',
        areaHa: null, representativeGrossMm: null, representativeM3Ha: null,
        recommendedVolumeM3: null, representativeDurationHours: null, durationFormattedUk: null,
        validSensorCount: 0, confidence: 'unavailable',
      });
      return;
    }

    const validItems = group.items.filter(
      (item) => !item.recommendation.isExactBlocked && item.recommendation.status !== 'unavailable'
    );
    const areaCandidate =
      group.items.find((i) => i.recommendation.areaHa !== null)?.recommendation.areaHa ?? null;
    const flowCandidate =
      group.items.find((i) => i.recommendation.flowM3H !== null)?.recommendation.flowM3H ?? null;

    const grossValues = validItems
      .map((i) => i.recommendation.grossMm)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const m3HaValues = validItems
      .map((i) => i.recommendation.irrigationM3Ha)
      .filter((v): v is number => v !== null && Number.isFinite(v));

    const representativeGrossMm =
      grossValues.length > 0
        ? roundTo(grossValues.reduce((a, b) => a + b, 0) / grossValues.length, 2)
        : null;
    const representativeM3Ha =
      m3HaValues.length > 0
        ? roundTo(m3HaValues.reduce((a, b) => a + b, 0) / m3HaValues.length, 1)
        : null;

    // Never sum duplicate volumes for the same sector: compute once from representative norm × sector area
    let recommendedVolumeM3: number | null = null;
    if (representativeM3Ha !== null && areaCandidate !== null) {
      recommendedVolumeM3 = roundTo(representativeM3Ha * areaCandidate, 1);
    } else {
      const volValues = validItems
        .map((i) => i.recommendation.totalVolumeM3)
        .filter((v): v is number => v !== null && Number.isFinite(v));
      if (volValues.length > 0) {
        recommendedVolumeM3 = roundTo(
          volValues.reduce((a, b) => a + b, 0) / volValues.length,
          1
        );
      }
    }

    const representativeDurationHours =
      recommendedVolumeM3 !== null && flowCandidate !== null && flowCandidate > 0
        ? roundTo(recommendedVolumeM3 / flowCandidate, 2)
        : (() => {
            const durValues = validItems
              .map((i) => i.recommendation.durationHours)
              .filter((v): v is number => v !== null && Number.isFinite(v));
            return durValues.length > 0
              ? roundTo(durValues.reduce((a, b) => a + b, 0) / durValues.length, 2)
              : null;
          })();

    let confidence: IrrigationConfidenceLevel = 'unavailable';
    if (validItems.length > 0) {
      if (validItems.every((i) => i.recommendation.confidence === 'verified')) {
        confidence = 'verified';
      } else if (validItems.some((i) => i.recommendation.confidence === 'manual')) {
        confidence = 'manual';
      } else {
        confidence = 'indicative';
      }
    }

    if (recommendedVolumeM3 !== null) {
      farmVolumeSum += recommendedVolumeM3;
      hasAnyVolume = true;
    }

    sectors.push({
      sectorKey,
      sectorName: group.sectorName,
      sensorKeys: group.items.map((i) => i.sensorKey),
      isSharedSector,
      areaHa: areaCandidate,
      representativeGrossMm,
      representativeM3Ha,
      recommendedVolumeM3,
      representativeDurationHours,
      durationFormattedUk: formatIrrigationDuration(representativeDurationHours, lang),
      validSensorCount: validItems.length,
      confidence,
    });
  });

  return {
    sectors,
    totalFarmVolumeM3: hasAnyVolume && !hasConfigurationConflict ? roundTo(farmVolumeSum, 1) : null,
    sharedSectorCount,
  };
};

/**
 * Formats a unified textual irrigation recommendation by combining the forecast model's
 * scheduling decision with the single-source-of-truth norm/volume/duration from
 * `computeIrrigationRecommendation`.
 *
 * Guarantees:
 * - When irrigation is needed now (`irrigate_now`), the text ALWAYS cites the exact
 *   adjusted gross norm (mm & m³/ha), total volume (if area is set), and duration
 *   (if flow is set) from `recommendation` — never an unadjusted local root-zone deficit.
 * - When irrigation is NOT needed now (`ok`, `irrigate_soon`, `rain_expected`, etc.),
 *   never presents current deficit as the norm for a future irrigation date.
 */
export const formatUnifiedRecommendationText = (
  forecast: IrrigationForecastResult,
  recommendation: IrrigationRecommendationResult | null | undefined,
  lang: Language = 'ua'
): string => {
  const isEn = lang === 'en';

  if (forecast.status === 'irrigate_now') {
    const vwcStr =
      forecast.currentVwc !== null ? `${forecast.currentVwc.toFixed(1)}%` : '—';
    const thrStr = `${forecast.thresholdVwc.toFixed(1)}%`;

    if (
      recommendation &&
      recommendation.status === 'ready' &&
      recommendation.grossMm !== null &&
      recommendation.irrigationM3Ha !== null
    ) {
      const normLabel = recommendation.isIndicative
        ? isEn
          ? 'indicative application norm'
          : 'орієнтовна норма подачі'
        : isEn
        ? 'recommended application norm'
        : 'рекомендована норма подачі';

      const parts: string[] = [
        `${normLabel} ${recommendation.grossMm.toFixed(2)} ${isEn ? 'mm' : 'мм'} (${recommendation.irrigationM3Ha.toFixed(1)} ${isEn ? 'm³/ha' : 'м³/га'})`,
      ];

      if (recommendation.totalVolumeM3 !== null) {
        parts.push(
          isEn
            ? `total volume ${recommendation.totalVolumeM3.toFixed(1)} m³`
            : `загальний об’єм ${recommendation.totalVolumeM3.toFixed(1)} м³`
        );
      }

      if (recommendation.durationFormattedUk) {
        parts.push(
          isEn
            ? `duration ~${recommendation.durationFormattedUk}`
            : `тривалість ~${recommendation.durationFormattedUk}`
        );
      }

      const indicativeSuffix = recommendation.isIndicative
        ? isEn
          ? ' (calibration unverified).'
          : ' (калібрування не підтверджено).'
        : '.';

      return isEn
        ? `Soil moisture (${vwcStr} VWC) is at or below the pre-irrigation threshold (${thrStr} VWC). Irrigate today: ${parts.join(', ')}${indicativeSuffix}`
        : `Вологість (${vwcStr} VWC) досягла або нижча за передполивний поріг (${thrStr} VWC). Рекомендується провести полив сьогодні: ${parts.join(', ')}${indicativeSuffix}`;
    }

    if (
      recommendation &&
      recommendation.status === 'manual_norm' &&
      recommendation.irrigationM3Ha !== null
    ) {
      const parts: string[] = [
        isEn
          ? `user-defined manual norm ${recommendation.irrigationM3Ha.toFixed(1)} m³/ha`
          : `ручна норма користувача ${recommendation.irrigationM3Ha.toFixed(1)} м³/га`,
      ];
      if (recommendation.totalVolumeM3 !== null) {
        parts.push(
          isEn
            ? `total volume ${recommendation.totalVolumeM3.toFixed(1)} m³`
            : `загальний об’єм ${recommendation.totalVolumeM3.toFixed(1)} м³`
        );
      }
      if (recommendation.durationFormattedUk) {
        parts.push(
          isEn
            ? `duration ~${recommendation.durationFormattedUk}`
            : `тривалість ~${recommendation.durationFormattedUk}`
        );
      }
      return isEn
        ? `Soil moisture (${vwcStr} VWC) is at or below the pre-irrigation threshold (${thrStr} VWC). Irrigate today using ${parts.join(', ')}.`
        : `Вологість (${vwcStr} VWC) досягла або нижча за передполивний поріг (${thrStr} VWC). Рекомендується провести полив сьогодні: ${parts.join(', ')}.`;
    }

    if (recommendation?.reasonUk) {
      return isEn
        ? `Soil moisture (${vwcStr} VWC) is at or below the pre-irrigation threshold (${thrStr} VWC). Irrigate today. ${recommendation.reasonUk}`
        : `Вологість (${vwcStr} VWC) досягла або нижча за передполивний поріг (${thrStr} VWC). Рекомендується провести полив сьогодні. ${recommendation.reasonUk}`;
    }
  }

  return forecast.recommendationUk;
};

