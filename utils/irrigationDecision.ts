import type { Language } from '../contexts/LanguageContext';
import type {
  IrrigationForecastResult,
  IrrigationRecommendationResult,
  MoistureEvaluation,
  SensorCalibration,
  SparklinePoint,
} from '../types';
import { DEFAULT_PRE_IRRIGATION_LEVEL } from '../constants/irrigation';
import { getLocalizedCropName } from './i18nHelpers';
import { extractStationId } from './moistureModel';

export type IrrigationDecisionCode =
  | 'irrigate_now'
  | 'prepare'
  | 'no_irrigation'
  | 'overwet'
  | 'offline'
  | 'sensor_issue';

export type FarmOverviewCategory =
  | 'irrigate_now'
  | 'prepare'
  | 'no_irrigation'
  | 'overwet'
  | 'no_data';

export type FarmOverviewFilter =
  | 'all'
  | FarmOverviewCategory
  | 'needs_irrigation'
  | 'optimal';

export type StationSortMode = 'priority' | 'default';

export type DynamicsReliabilityReason =
  | 'threshold_reached'
  | 'ok'
  | 'insufficient_points'
  | 'short_span'
  | 'draining_above_fc'
  | 'post_wetting_drainage'
  | 'stable_or_rising'
  | 'unstable_trend'
  | 'beyond_horizon';

export interface RelativeDynamicsOptions {
  /** Strictly separates agronomic VWC% scale from relative 0–100 index scale */
  scale?: 'vwc' | 'relative';
  /** Field Capacity (% VWC) in agronomic mode; values above FC indicate active gravitational drainage */
  fcVwc?: number | null;
  /** Minimum valid measurements in the post-drainage drying segment (default: 6) */
  minPoints?: number;
  /** Minimum time span of the drying segment in hours (default: 3) */
  minSpanHours?: number;
  /** Minimum linear fit R² to confirm steady drying trend (default: 0.65) */
  minRSquared?: number;
  /** Minimum net drop across the drying segment (default: 0.3% VWC or 1.5 relative index) */
  minNetDrop?: number;
  /** Maximum extrapolation horizon in hours (default: 168h / 7 days) */
  maxForecastHours?: number;
}

export interface RelativeDynamicsEstimate {
  threshold: number;
  /** Estimated hours until moisture falls to pre-irrigation threshold; null if unreliable, draining, stable/rising, or insufficient data */
  hoursToThreshold: number | null;
  /** Drying rate in native units per 24h (positive = falling) */
  dropPer24h: number | null;
  /** True only when sufficient valid post-drainage measurements show a steady drying trend */
  isReliable: boolean;
  reason: DynamicsReliabilityReason;
  pointCount: number;
  spanHours: number;
  rSquared: number | null;
  scale: 'vwc' | 'relative';
}

export interface IrrigationDecisionSummary {
  code: IrrigationDecisionCode;
  /** Group used by the top farm overview KPI bar */
  overviewGroup: 'needs_irrigation' | 'optimal' | 'overwet' | 'issue';
  title: string;
  subtitle: string;
  /** Recommended gross irrigation dose in mm sourced solely from computeIrrigationRecommendation (only when irrigate_now) */
  recommendedDoseMm: number | null;
  /** Recommended irrigation norm in m³/ha sourced solely from computeIrrigationRecommendation (only when irrigate_now) */
  recommendedDoseM3Ha: number | null;
  /** Recommended liters per tree for perennial orchards (only when irrigate_now and available) */
  recommendedLitersPerTree?: number | null;
  /** True when orchard is in winter dormancy */
  isDormancy?: boolean;
  /** True when orchard soil temperature <= 0°C */
  isFrozenSoil?: boolean;
  /** Localized short answer to "When to irrigate?" */
  whenLabel: string | null;
  /** Effective pre-irrigation threshold in relative mode (shown explicitly on card) */
  relativeThreshold: number | null;
  /** Estimated hours until pre-irrigation threshold in relative mode (null if stable/rising/unreliable) */
  relativeHoursToThreshold: number | null;
  /** Localized dynamics summary for relative mode */
  relativeDynamicsLabel: string | null;
  /** Tone classes for the card decision surface */
  surfaceClass: string;
  titleClass: string;
  subtitleClass: string;
  accentDotClass: string;
}

export interface IrrigationReactionSummary {
  detected: boolean;
  delta: number;
  label: string;
}

const HOURS_PREPARE_THRESHOLD = 24; // < 24h to pre-irrigation threshold -> "Prepare"
const DEFAULT_MIN_POINTS = 6;
const DEFAULT_MIN_SPAN_HOURS = 3;
const DEFAULT_MIN_R_SQUARED = 0.65;
const DEFAULT_MAX_FORECAST_HOURS = 168; // Do not extrapolate linear 24h trend beyond 7 days
const MIN_POST_PEAK_DRAINAGE_SETTLE_MS = 3 * 60 * 60 * 1000; // Require >= 3h after wetting peak
const POST_PEAK_SKIP_MS = 60 * 60 * 1000; // Skip first 1h rapid drainage right after peak when enough span exists
const FC_DRAINAGE_MARGIN_VWC = 0.2;

export const MIN_MEANINGFUL_DROP_PER_HOUR = 0.04; // ~1.0 relative index points per 24h
export const MIN_MEANINGFUL_VWC_DROP_PER_HOUR = 0.015; // ~0.36% VWC per 24h

const formatShortDateLocal = (isoDate: string, lang: Language): string => {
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

export const formatApproxFallbackDuration = (
  hours: number,
  lang: Language
): string => {
  const isEn = lang === 'en';
  if (hours < 24) {
    const hrs = Math.max(1, Math.round(hours));
    return isEn ? `Est. ~${hrs}h` : `Орієнт. ~${hrs} год`;
  }
  const days = Math.max(1, Math.round(hours / 24));
  if (isEn) {
    return `Est. ~${days}d`;
  }
  if (days === 1) return 'Орієнт. ~1 доба';
  if (days <= 4) return `Орієнт. ~${days} дні`;
  return `Орієнт. ~${days} дн.`;
};

/**
 * Estimates how many hours remain until moisture falls to `threshold` using linear
 * regression over the last 24 hours of post-drainage drying data.
 *
 * Strictly separates scales:
 *   - Agronomic mode (`scale: 'vwc'`): operates on VWC (%) and `thresholdVwc`, rejecting active drainage above FC.
 *   - Relative mode (`scale: 'relative'`): operates on relative index (0–100) and relative threshold.
 *
 * Returns `isReliable: true` ONLY when there are enough valid measurements, post-drainage
 * settling has completed, and the drying trend is steady (high R² and meaningful net drop).
 */
export const estimateRelativeThresholdDynamics = (
  points: SparklinePoint[] | undefined,
  currentIndex: number,
  threshold: number,
  minDropPerHour: number = MIN_MEANINGFUL_DROP_PER_HOUR,
  options?: RelativeDynamicsOptions
): RelativeDynamicsEstimate => {
  const scale: 'vwc' | 'relative' =
    options?.scale ??
    (minDropPerHour <= MIN_MEANINGFUL_VWC_DROP_PER_HOUR + 1e-6 ? 'vwc' : 'relative');
  const fcVwc = options?.fcVwc ?? null;
  const minPoints = options?.minPoints ?? DEFAULT_MIN_POINTS;
  const minSpanHours = options?.minSpanHours ?? DEFAULT_MIN_SPAN_HOURS;
  const minSpanMs = minSpanHours * 60 * 60 * 1000;
  const minRSquared = options?.minRSquared ?? DEFAULT_MIN_R_SQUARED;
  const minNetDrop = options?.minNetDrop ?? (scale === 'vwc' ? 0.3 : 1.5);
  const maxForecastHours = options?.maxForecastHours ?? DEFAULT_MAX_FORECAST_HOURS;
  const minPeakJump = scale === 'vwc' ? 1.0 : 2.5;

  const baseFail = (
    reason: DynamicsReliabilityReason,
    pointCount = 0,
    spanHours = 0,
    dropPer24h: number | null = null,
    rSquared: number | null = null
  ): RelativeDynamicsEstimate => ({
    threshold,
    hoursToThreshold: null,
    dropPer24h,
    isReliable: false,
    reason,
    pointCount,
    spanHours: parseFloat(spanHours.toFixed(2)),
    rSquared: rSquared !== null ? parseFloat(rSquared.toFixed(3)) : null,
    scale,
  });

  if (!Number.isFinite(currentIndex) || !Number.isFinite(threshold)) {
    return baseFail('insufficient_points');
  }

  if (currentIndex <= threshold) {
    return {
      threshold,
      hoursToThreshold: 0,
      dropPer24h: null,
      isReliable: true,
      reason: 'threshold_reached',
      pointCount: points?.length ?? 0,
      spanHours: 0,
      rSquared: null,
      scale,
    };
  }

  // In agronomic mode, moisture above Field Capacity is still undergoing gravitational drainage
  if (scale === 'vwc' && fcVwc !== null && Number.isFinite(fcVwc) && currentIndex > fcVwc + FC_DRAINAGE_MARGIN_VWC) {
    return baseFail('draining_above_fc', points?.length ?? 0, 0);
  }

  if (!points || points.length < minPoints) {
    return baseFail('insufficient_points', points?.length ?? 0, 0);
  }

  // Keep only strictly valid points sorted ascending by timestamp
  const validSorted = points
    .filter((p) => p && Number.isFinite(p.timestamp) && Number.isFinite(p.value))
    .sort((a, b) => a.timestamp - b.timestamp);

  if (validSorted.length < minPoints) {
    return baseFail('insufficient_points', validSorted.length, 0);
  }

  const latestTs = validSorted[validSorted.length - 1].timestamp;
  const cutoffTs = latestTs - 24 * 60 * 60 * 1000;
  const windowPts = validSorted.filter((p) => p.timestamp >= cutoffTs);

  if (windowPts.length < minPoints) {
    return baseFail('insufficient_points', windowPts.length, 0);
  }

  // Detect wetting/irrigation peak inside the 24h window so gravitational drainage is excluded
  let segment = windowPts;
  let peakIdx = windowPts.length - 1;
  let peakVal = windowPts[peakIdx].value;
  for (let i = windowPts.length - 2; i >= 0; i--) {
    if (windowPts[i].value > peakVal) {
      peakVal = windowPts[i].value;
      peakIdx = i;
    }
  }

  let minBeforePeak = peakVal;
  for (let i = 0; i < peakIdx; i++) {
    if (windowPts[i].value < minBeforePeak) {
      minBeforePeak = windowPts[i].value;
    }
  }
  const hasWettingEvent = peakIdx > 0 && peakVal - minBeforePeak >= minPeakJump;

  if (hasWettingEvent) {
    const postPeakSpanMs = latestTs - windowPts[peakIdx].timestamp;
    if (postPeakSpanMs < MIN_POST_PEAK_DRAINAGE_SETTLE_MS) {
      return baseFail(
        'post_wetting_drainage',
        windowPts.length - peakIdx,
        postPeakSpanMs / 3600000
      );
    }

    // Prefer post-peak segment starting 1h after peak (to skip fast initial drainage) if still enough points & span
    const peakTs = windowPts[peakIdx].timestamp;
    const settledAfterSkip = windowPts.filter((p) => p.timestamp >= peakTs + POST_PEAK_SKIP_MS);
    if (
      settledAfterSkip.length >= minPoints &&
      latestTs - settledAfterSkip[0].timestamp >= minSpanMs
    ) {
      segment = settledAfterSkip;
    } else {
      segment = windowPts.slice(peakIdx);
    }
  }

  // In agronomic VWC mode, drop any points above FC + margin (gravitational drainage phase)
  if (scale === 'vwc' && fcVwc !== null && Number.isFinite(fcVwc)) {
    let lastAboveFcIdx = -1;
    for (let i = 0; i < segment.length; i++) {
      if (segment[i].value > fcVwc + FC_DRAINAGE_MARGIN_VWC) {
        lastAboveFcIdx = i;
      }
    }
    if (lastAboveFcIdx >= 0) {
      segment = segment.slice(lastAboveFcIdx + 1);
      if (segment.length < minPoints) {
        const spanAfterFc =
          segment.length >= 2
            ? (segment[segment.length - 1].timestamp - segment[0].timestamp) / 3600000
            : 0;
        return baseFail('draining_above_fc', segment.length, spanAfterFc);
      }
    }
  }

  const firstTs = segment[0].timestamp;
  const spanMs = latestTs - firstTs;
  const spanHours = spanMs / 3600000;

  if (segment.length < minPoints) {
    return baseFail('insufficient_points', segment.length, spanHours);
  }
  if (spanMs < minSpanMs) {
    return baseFail('short_span', segment.length, spanHours);
  }

  // Ordinary least squares regression of value vs elapsed hours
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < segment.length; i++) {
    sumX += (segment[i].timestamp - firstTs) / 3600000;
    sumY += segment[i].value;
  }
  const meanX = sumX / segment.length;
  const meanY = sumY / segment.length;

  let num = 0;
  let den = 0;
  for (let i = 0; i < segment.length; i++) {
    const dx = (segment[i].timestamp - firstTs) / 3600000 - meanX;
    const dy = segment[i].value - meanY;
    num += dx * dy;
    den += dx * dx;
  }

  if (den <= 1e-6) {
    return baseFail('short_span', segment.length, spanHours);
  }

  const slopePerHour = num / den;
  const intercept = meanY - slopePerHour * meanX;
  const dropPerHour = -slopePerHour; // positive = drying
  const dropPer24h = parseFloat((dropPerHour * 24).toFixed(2));

  if (dropPerHour <= minDropPerHour) {
    return baseFail('stable_or_rising', segment.length, spanHours, dropPer24h);
  }

  // Check coefficient of determination (R²) to reject noisy / oscillating signals
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < segment.length; i++) {
    const x = (segment[i].timestamp - firstTs) / 3600000;
    const predicted = intercept + slopePerHour * x;
    const residual = segment[i].value - predicted;
    ssRes += residual * residual;
    const dev = segment[i].value - meanY;
    ssTot += dev * dev;
  }
  const rSquared = ssTot > 1e-9 ? Math.max(0, 1 - ssRes / ssTot) : 0;

  // Verify sustained net decrease from start window to end window
  const edgeCount = Math.max(1, Math.floor(segment.length / 3));
  let startSum = 0;
  let endSum = 0;
  for (let i = 0; i < edgeCount; i++) {
    startSum += segment[i].value;
    endSum += segment[segment.length - 1 - i].value;
  }
  const netDrop = startSum / edgeCount - endSum / edgeCount;

  if (netDrop < minNetDrop || rSquared < minRSquared) {
    return baseFail('unstable_trend', segment.length, spanHours, dropPer24h, rSquared);
  }

  const hoursToThreshold = Math.max(0.5, (currentIndex - threshold) / dropPerHour);
  if (!Number.isFinite(hoursToThreshold) || hoursToThreshold > maxForecastHours) {
    return baseFail('beyond_horizon', segment.length, spanHours, dropPer24h, rSquared);
  }

  return {
    threshold,
    hoursToThreshold: parseFloat(hoursToThreshold.toFixed(1)),
    dropPer24h,
    isReliable: true,
    reason: 'ok',
    pointCount: segment.length,
    spanHours: parseFloat(spanHours.toFixed(2)),
    rSquared: parseFloat(rSquared.toFixed(3)),
    scale,
  };
};

const localizeForecastNextLabel = (
  forecast: IrrigationForecastResult | undefined,
  lang: Language
): string | null => {
  if (!forecast) return null;
  if (lang === 'ua') return forecast.nextIrrigationLabelUk;
  if (forecast.isFrozenSoil) {
    return 'Suspended (frozen soil)';
  }
  if (forecast.isDormancy) {
    return 'Dormancy — no irrigation';
  }
  if (forecast.status === 'irrigate_now') {
    return 'Today';
  }
  if (forecast.forecastSource === 'sensor_dynamics' && forecast.fallbackHoursToThreshold != null) {
    return formatApproxFallbackDuration(forecast.fallbackHoursToThreshold, 'en');
  }
  if (forecast.status === 'forecast_unavailable' || !forecast.weatherForecastAvailable) {
    return 'Irrigation date undetermined';
  }
  if (forecast.daysUntilIrrigation === 0) {
    return 'Today';
  }
  if (forecast.daysUntilIrrigation === 1) {
    return 'Tomorrow';
  }
  if (typeof forecast.daysUntilIrrigation === 'number' && forecast.daysUntilIrrigation > 1) {
    return `In ${forecast.daysUntilIrrigation} days`;
  }
  if (forecast.status === 'rain_expected') {
    return 'Rain expected';
  }
  if (forecast.forecastHorizonEndDate) {
    return `After ${formatShortDateLocal(forecast.forecastHorizonEndDate, 'en')}`;
  }
  return 'Irrigation date undetermined';
};

/**
 * Evaluates a station's telemetry & FAO-56 / 24h fallback forecast into one of the clear
 * farmer-facing irrigation decisions (with strict priority: offline > sensor error > live sensor reading > forecast).
 */
export const evaluateIrrigationDecision = (params: {
  evaluation: MoistureEvaluation;
  forecast?: IrrigationForecastResult;
  irrigationRecommendation?: IrrigationRecommendationResult | null;
  threshold?: number;
  recentPoints?: SparklinePoint[];
  isOffline: boolean;
  isError: boolean;
  lang: Language;
}): IrrigationDecisionSummary => {
  const {
    evaluation,
    forecast,
    irrigationRecommendation,
    threshold,
    recentPoints,
    isOffline,
    isError,
    lang,
  } = params;
  const isEn = lang === 'en';
  const isAgronomic = evaluation.mode === 'agronomic';

  // Priority 1: Offline station always overrides weather/forecast
  if (isOffline) {
    return {
      code: 'offline',
      overviewGroup: 'issue',
      title: isEn ? 'Station offline' : 'Немає зв’язку',
      subtitle: isEn
        ? 'No data received for over 90 min'
        : 'Дані не надходять понад 90 хв',
      recommendedDoseMm: null,
      recommendedDoseM3Ha: null,
      whenLabel: null,
      relativeThreshold: null,
      relativeHoursToThreshold: null,
      relativeDynamicsLabel: null,
      surfaceClass:
        'bg-gray-100/90 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700',
      titleClass: 'text-gray-700 dark:text-gray-200',
      subtitleClass: 'text-gray-500 dark:text-gray-400',
      accentDotClass: 'bg-gray-400',
    };
  }

  // Priority 2: Sensor delay / AIR / OUT_OF_RANGE always overrides weather/forecast
  if (isError) {
    return {
      code: 'sensor_issue',
      overviewGroup: 'issue',
      title: isEn ? 'Signal delayed' : 'Затримка даних',
      subtitle: isEn
        ? 'No update for over 30 min — check station'
        : 'Немає оновлень понад 30 хв — перевірте станцію',
      recommendedDoseMm: null,
      recommendedDoseM3Ha: null,
      whenLabel: null,
      relativeThreshold: null,
      relativeHoursToThreshold: null,
      relativeDynamicsLabel: null,
      surfaceClass:
        'bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/90 dark:border-amber-800/60',
      titleClass: 'text-amber-900 dark:text-amber-200',
      subtitleClass: 'text-amber-800/80 dark:text-amber-300/80',
      accentDotClass: 'bg-amber-500',
    };
  }

  if (evaluation.state === 'AIR' || evaluation.state === 'OUT_OF_RANGE') {
    const isAir = evaluation.state === 'AIR';
    return {
      code: 'sensor_issue',
      overviewGroup: 'issue',
      title: isAir
        ? isEn
          ? 'Check sensor placement'
          : 'Перевірте датчик у ґрунті'
        : isEn
        ? 'Calibration needed'
        : 'Потрібне калібрування',
      subtitle: isAir
        ? isEn
          ? 'Sensor lost contact with soil'
          : 'Датчик втратив контакт із ґрунтом'
        : isEn
        ? 'Reading is outside expected sensor range'
        : 'Показник поза робочим діапазоном датчика',
      recommendedDoseMm: null,
      recommendedDoseM3Ha: null,
      whenLabel: null,
      relativeThreshold: null,
      relativeHoursToThreshold: null,
      relativeDynamicsLabel: null,
      surfaceClass:
        'bg-red-50/90 dark:bg-red-950/35 border border-red-200/90 dark:border-red-800/60',
      titleClass: 'text-red-900 dark:text-red-200',
      subtitleClass: 'text-red-800/80 dark:text-red-300/80',
      accentDotClass: 'bg-red-500',
    };
  }

  // Strictly keep relative mode on relative index scale
  const relThreshold = !isAgronomic ? (threshold ?? DEFAULT_PRE_IRRIGATION_LEVEL) : null;
  const relDynamics =
    !isAgronomic && evaluation.index !== null && relThreshold !== null
      ? estimateRelativeThresholdDynamics(
          recentPoints,
          evaluation.index,
          relThreshold,
          MIN_MEANINGFUL_DROP_PER_HOUR,
          { scale: 'relative' }
        )
      : null;

  // Priority 2.5: Orchard winter dormancy or frozen soil (<= 0°C) suppresses irrigation recommendations
  const isOrchardDormancy = Boolean(
    isAgronomic &&
      (evaluation.cultivationType === 'orchard' || forecast?.cultivationType === 'orchard') &&
      (evaluation.isDormancy || forecast?.isDormancy)
  );
  const isOrchardFrozenSoil = Boolean(
    isAgronomic &&
      (evaluation.cultivationType === 'orchard' || forecast?.cultivationType === 'orchard') &&
      (evaluation.isFrozenSoil || forecast?.isFrozenSoil)
  );

  if (isOrchardFrozenSoil || isOrchardDormancy) {
    return {
      code: 'no_irrigation',
      overviewGroup: 'optimal',
      title: isOrchardFrozenSoil
        ? isEn
          ? 'Frozen soil (≤ 0°C)'
          : 'Промерзлий ґрунт (≤ 0°C)'
        : isEn
        ? 'Winter dormancy'
        : 'Зимовий спокій',
      subtitle: isOrchardFrozenSoil
        ? isEn
          ? 'Irrigation suspended — readings may be distorted by ice'
          : 'Полив призупинено — можливе спотворення показників'
        : isEn
        ? 'Routine irrigation suspended until budbreak'
        : 'Стандартні рекомендації поливу вимкнено до вегетації',
      recommendedDoseMm: null,
      recommendedDoseM3Ha: null,
      recommendedLitersPerTree: null,
      isDormancy: isOrchardDormancy,
      isFrozenSoil: isOrchardFrozenSoil,
      whenLabel: isOrchardFrozenSoil
        ? isEn
          ? 'Suspended'
          : 'Призупинено'
        : isEn
        ? 'Dormancy'
        : 'Спокій',
      relativeThreshold: null,
      relativeHoursToThreshold: null,
      relativeDynamicsLabel: null,
      surfaceClass:
        'bg-slate-100/95 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700/70',
      titleClass: 'text-slate-900 dark:text-slate-100',
      subtitleClass: 'text-slate-600 dark:text-slate-300',
      accentDotClass: 'bg-slate-500',
    };
  }

  // Single source of truth: recommended application norm comes ONLY from computeIrrigationRecommendation.
  // Never derive an unadjusted local-deficit dose independently.
  let recommendedDoseMm: number | null = null;
  let recommendedDoseM3Ha: number | null = null;
  let recommendedLitersPerTree: number | null = null;
  if (
    irrigationRecommendation &&
    !irrigationRecommendation.isExactBlocked &&
    irrigationRecommendation.status === 'ready' &&
    irrigationRecommendation.grossMm !== null &&
    irrigationRecommendation.grossMm > 0 &&
    irrigationRecommendation.irrigationM3Ha !== null
  ) {
    recommendedDoseMm = irrigationRecommendation.grossMm;
    recommendedDoseM3Ha = irrigationRecommendation.irrigationM3Ha;
    recommendedLitersPerTree = irrigationRecommendation.litersPerTree ?? null;
  } else if (
    irrigationRecommendation &&
    irrigationRecommendation.status === 'manual_norm' &&
    irrigationRecommendation.irrigationM3Ha !== null &&
    irrigationRecommendation.irrigationM3Ha > 0
  ) {
    recommendedDoseMm = null;
    recommendedDoseM3Ha = irrigationRecommendation.irrigationM3Ha;
    recommendedLitersPerTree = irrigationRecommendation.litersPerTree ?? null;
  }

  const whenLabel =
    isAgronomic &&
    forecast &&
    forecast.status !== 'not_calibrated' &&
    forecast.status !== 'sensor_error'
      ? localizeForecastNextLabel(forecast, lang)
      : null;

  // Priority 3a: Live sensor shows excess moisture (SATURATED / OVERWET) regardless of weather
  if (evaluation.state === 'OVERWET' || evaluation.state === 'SATURATED') {
    return {
      code: 'overwet',
      overviewGroup: 'overwet',
      title: isEn ? 'Excess moisture' : 'Надлишок вологи',
      subtitle: isEn
        ? 'No irrigation needed, monitor drainage'
        : 'Полив не потрібен, контролюйте дренаж',
      recommendedDoseMm: null,
      recommendedDoseM3Ha: null,
      whenLabel,
      relativeThreshold: relThreshold,
      relativeHoursToThreshold: null,
      relativeDynamicsLabel: null,
      surfaceClass:
        'bg-sky-50/95 dark:bg-sky-950/40 border border-sky-200/90 dark:border-sky-800/70',
      titleClass: 'text-sky-950 dark:text-sky-100',
      subtitleClass: 'text-sky-800/85 dark:text-sky-300/85',
      accentDotClass: 'bg-sky-500',
    };
  }

  // Priority 3b: Live sensor shows pre-irrigation threshold is ALREADY reached regardless of weather
  const reachedRelativeThreshold =
    !isAgronomic &&
    evaluation.index !== null &&
    relThreshold !== null &&
    evaluation.index <= relThreshold;

  const reachedAgronomicThreshold =
    isAgronomic &&
    evaluation.vwc !== null &&
    evaluation.thresholdVwc != null &&
    evaluation.vwc <= evaluation.thresholdVwc;

  const isIrrigateNow =
    evaluation.state === 'DRY' ||
    evaluation.state === 'WILTING' ||
    evaluation.needsWatering ||
    reachedRelativeThreshold ||
    reachedAgronomicThreshold ||
    (isAgronomic && forecast?.status === 'irrigate_now');

  if (isIrrigateNow) {
    return {
      code: 'irrigate_now',
      overviewGroup: 'needs_irrigation',
      title: isEn ? 'Irrigation needed' : 'Потрібен полив',
      subtitle: isEn
        ? 'Pre-irrigation threshold reached'
        : 'Досягнуто передполивного порогу',
      recommendedDoseMm,
      recommendedDoseM3Ha,
      recommendedLitersPerTree,
      whenLabel: isEn ? 'Today' : 'Сьогодні',
      relativeThreshold: relThreshold,
      relativeHoursToThreshold: !isAgronomic ? 0 : null,
      relativeDynamicsLabel: !isAgronomic
        ? isEn
          ? 'Threshold reached'
          : 'Поріг досягнуто'
        : null,
      surfaceClass:
        'bg-red-50/95 dark:bg-red-950/40 border border-red-200/90 dark:border-red-800/70',
      titleClass: 'text-red-950 dark:text-red-100',
      subtitleClass: 'text-red-800/85 dark:text-red-300/85',
      accentDotClass: 'bg-red-500',
    };
  }

  // Priority 4: Moisture is currently optimal above threshold — evaluate weather forecast or 24h fallback
  const hasValidWeatherForecast = Boolean(
    isAgronomic &&
      forecast &&
      forecast.status !== 'not_calibrated' &&
      forecast.status !== 'sensor_error' &&
      forecast.status !== 'forecast_unavailable' &&
      forecast.weatherForecastAvailable &&
      forecast.forecastSource !== 'sensor_dynamics' &&
      forecast.forecastSource !== 'none' &&
      forecast.forecastDays.length > 0
  );

  const hasForecastFallbackDynamics = Boolean(
    isAgronomic &&
      forecast &&
      forecast.forecastSource === 'sensor_dynamics' &&
      forecast.fallbackHoursToThreshold !== null &&
      forecast.fallbackHoursToThreshold !== undefined
  );

  // If caller did not pass a forecast with fallback dynamics, compute VWC-scale dynamics directly
  const directAgroFallback =
    isAgronomic &&
    !hasValidWeatherForecast &&
    !hasForecastFallbackDynamics &&
    !forecast &&
    evaluation.vwc !== null &&
    evaluation.thresholdVwc != null
      ? estimateRelativeThresholdDynamics(
          recentPoints,
          evaluation.vwc,
          evaluation.thresholdVwc,
          MIN_MEANINGFUL_VWC_DROP_PER_HOUR,
          { scale: 'vwc', fcVwc: evaluation.soilThresholds?.fc ?? null }
        )
      : null;

  const agroFallbackHours = hasForecastFallbackDynamics
    ? forecast!.fallbackHoursToThreshold!
    : directAgroFallback?.isReliable && directAgroFallback.hoursToThreshold !== null
    ? directAgroFallback.hoursToThreshold
    : null;

  const isApproaching = isAgronomic
    ? hasValidWeatherForecast
      ? forecast!.daysUntilIrrigation !== null && forecast!.daysUntilIrrigation <= 1
      : agroFallbackHours !== null && agroFallbackHours < HOURS_PREPARE_THRESHOLD
    : Boolean(
        relDynamics &&
          relDynamics.isReliable &&
          relDynamics.hoursToThreshold !== null &&
          relDynamics.hoursToThreshold < HOURS_PREPARE_THRESHOLD
      );

  if (isApproaching) {
    const isProjectedToday = Boolean(
      isAgronomic && hasValidWeatherForecast && forecast!.daysUntilIrrigation === 0
    );
    const isUsingFallback = isAgronomic ? !hasValidWeatherForecast : true;
    const hrs = !isAgronomic
      ? relDynamics?.hoursToThreshold ?? null
      : isUsingFallback
      ? agroFallbackHours
      : null;

    return {
      code: 'prepare',
      overviewGroup: 'needs_irrigation',
      title: isProjectedToday
        ? isEn
          ? 'Prepare to irrigate today'
          : 'Підготуйтеся до поливу сьогодні'
        : isEn
        ? 'Prepare to irrigate'
        : 'Підготуйтеся до поливу',
      subtitle: isProjectedToday
        ? isEn
          ? 'Threshold projected before end of today'
          : 'Поріг очікується до кінця сьогоднішньої доби'
        : isUsingFallback
        ? isEn
          ? 'Approximate 24h drying estimate (not an exact date)'
          : 'Орієнтовна оцінка за динамікою 24 год (не точна дата)'
        : isEn
        ? 'Approaching pre-irrigation threshold'
        : 'Наближення до передполивного порогу',
      // Irrigation is projected for the future (threshold not yet reached):
      // never report current deficit as the recommended future irrigation norm.
      recommendedDoseMm: null,
      recommendedDoseM3Ha: null,
      whenLabel:
        hasValidWeatherForecast
          ? whenLabel
          : hrs !== null
          ? formatApproxFallbackDuration(hrs, lang)
          : null,
      relativeThreshold: relThreshold,
      relativeHoursToThreshold: relDynamics?.isReliable ? relDynamics.hoursToThreshold : null,
      relativeDynamicsLabel:
        !isAgronomic && hrs !== null
          ? isEn
            ? `Est. ~${Math.max(1, Math.round(hrs))}h to threshold`
            : `Орієнтовно до порогу ~${Math.max(1, Math.round(hrs))} год`
          : null,
      surfaceClass:
        'bg-amber-50/95 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-800/70',
      titleClass: 'text-amber-950 dark:text-amber-100',
      subtitleClass: 'text-amber-800/85 dark:text-amber-300/85',
      accentDotClass: 'bg-amber-500',
    };
  }

  // Priority 5: Current moisture is optimal (> 24h to threshold, or forecast unavailable)
  let relativeDynamicsLabel: string | null = null;
  if (!isAgronomic) {
    if (relDynamics && relDynamics.isReliable && relDynamics.hoursToThreshold !== null) {
      relativeDynamicsLabel = formatApproxFallbackDuration(relDynamics.hoursToThreshold, lang);
    } else {
      relativeDynamicsLabel = isEn
        ? 'Irrigation date undetermined'
        : 'Дата поливу невизначена';
    }
  }

  const optimalWhenLabel = isAgronomic
    ? hasValidWeatherForecast
      ? whenLabel
      : agroFallbackHours !== null
      ? formatApproxFallbackDuration(agroFallbackHours, lang)
      : isEn
      ? 'Irrigation date undetermined'
      : 'Дата поливу невизначена'
    : relativeDynamicsLabel;

  return {
    code: 'no_irrigation',
    overviewGroup: 'optimal',
    title: isEn ? 'No irrigation needed' : 'Полив не потрібен',
    subtitle: isEn
      ? 'Moisture in optimal range'
      : 'Вологість в оптимальному діапазоні',
    recommendedDoseMm: null,
    recommendedDoseM3Ha: null,
    whenLabel: optimalWhenLabel,
    relativeThreshold: relThreshold,
    relativeHoursToThreshold: relDynamics?.isReliable ? relDynamics.hoursToThreshold : null,
    relativeDynamicsLabel,
    surfaceClass:
      'bg-emerald-50/95 dark:bg-emerald-950/40 border border-emerald-200/90 dark:border-emerald-800/70',
    titleClass: 'text-emerald-950 dark:text-emerald-100',
    subtitleClass: 'text-emerald-800/85 dark:text-emerald-300/85',
    accentDotClass: 'bg-emerald-500',
  };
};

/**
 * Formats the field/greenhouse title as the primary heading and the sensor ID as secondary metadata.
 * Example: Primary = "Поле №3 — Томати", Secondary = "Датчик №3"
 */
export const formatFieldCardHeading = (params: {
  sensor: string;
  customLabel?: string;
  calibration?: SensorCalibration;
  evaluation?: MoistureEvaluation;
  lang: Language;
}): { primaryTitle: string; sensorSubtitle: string; shortSensorName: string } => {
  const { sensor, customLabel, calibration, evaluation, lang } = params;
  const isEn = lang === 'en';
  const stationId = extractStationId(sensor);

  const sensorSubtitle = isEn ? `Sensor #${stationId}` : `Датчик №${stationId}`;
  const shortSensorName = isEn ? `#${stationId}` : `№${stationId}`;

  const cleanCustomLabel =
    customLabel &&
    !customLabel.toLowerCase().includes('тепляк') &&
    !customLabel.toLowerCase().includes('четверта')
      ? customLabel.trim()
      : '';

  const isGreenhouse =
    evaluation?.cultivationType === 'greenhouse' ||
    calibration?.agronomicSettings?.cultivationType === 'greenhouse';
  const isOrchard =
    evaluation?.cultivationType === 'orchard' ||
    calibration?.agronomicSettings?.cultivationType === 'orchard';
  const isNursery =
    Boolean(evaluation?.isNurseryMode) ||
    Boolean(calibration?.agronomicSettings?.isNurseryMode);

  const cropId = evaluation?.cropId || calibration?.agronomicSettings?.cropId;
  const hasExplicitCrop = Boolean(cropId || calibration?.cropName?.trim());
  const localizedCrop =
    evaluation?.mode === 'agronomic' || hasExplicitCrop
      ? getLocalizedCropName(cropId, lang, calibration?.cropName)
      : '';

  const orchardName = calibration?.orchard?.orchardName?.trim() || '';
  const orchardSector =
    calibration?.orchard?.sectorName?.trim() ||
    calibration?.irrigationSystem?.sectorId?.trim() ||
    '';
  const orchardCultivar = calibration?.orchard?.cultivar?.trim() || '';

  const defaultAreaTitle = isOrchard
    ? orchardName || (isEn ? `Orchard #${stationId}` : `Сад №${stationId}`)
    : isGreenhouse
    ? isNursery
      ? isEn
        ? `Nursery #${stationId}`
        : `Розсадник №${stationId}`
      : isEn
      ? `Greenhouse #${stationId}`
      : `Теплиця №${stationId}`
    : isEn
    ? `Field #${stationId}`
    : `Поле №${stationId}`;

  const baseTitle = isOrchard
    ? orchardName || cleanCustomLabel || defaultAreaTitle
    : cleanCustomLabel || defaultAreaTitle;

  const cropLabelWithCultivar =
    isOrchard && localizedCrop && orchardCultivar
      ? `${localizedCrop} (${orchardCultivar})`
      : localizedCrop;

  const alreadyMentionsCrop =
    localizedCrop &&
    baseTitle.toLowerCase().includes(localizedCrop.toLowerCase());

  const titleWithCrop =
    cropLabelWithCultivar && !alreadyMentionsCrop
      ? `${baseTitle} — ${cropLabelWithCultivar}`
      : baseTitle;

  const primaryTitle =
    isOrchard && orchardSector && !titleWithCrop.toLowerCase().includes(orchardSector.toLowerCase())
      ? `${titleWithCrop} · ${orchardSector}`
      : titleWithCrop;

  return { primaryTitle, sensorSubtitle, shortSensorName };
};

/**
 * Inspects recent moisture points to answer "How did soil respond to the previous irrigation?"
 */
export const detectRecentIrrigationReaction = (
  points: SparklinePoint[],
  isAgronomic: boolean,
  lang: Language
): IrrigationReactionSummary | null => {
  if (!points || points.length < 4) return null;

  const minJump = isAgronomic ? 2.5 : 5;
  let bestGain = 0;
  let bestStartTs = 0;
  let bestEndTs = 0;

  // Scan backwards for the most recent sustained rise within a 4-hour window
  for (let i = points.length - 1; i >= 1; i--) {
    const endPt = points[i];
    let localMin = endPt.value;
    let localMinTs = endPt.timestamp;

    for (let j = i - 1; j >= 0; j--) {
      const candidate = points[j];
      if (endPt.timestamp - candidate.timestamp > 4 * 60 * 60 * 1000) break;
      if (candidate.value < localMin) {
        localMin = candidate.value;
        localMinTs = candidate.timestamp;
      }
    }

    const gain = endPt.value - localMin;
    if (gain >= minJump) {
      bestGain = gain;
      bestStartTs = localMinTs;
      bestEndTs = endPt.timestamp;
      break;
    }
  }

  if (bestGain < minJump) return null;

  const hoursAgo = Math.max(0.5, (Date.now() - bestEndTs) / 3600000);
  const unit = isAgronomic ? '%' : '';
  const deltaStr = `+${bestGain.toFixed(1)}${unit}`;
  const durationMin = Math.max(5, Math.round((bestEndTs - bestStartTs) / 60000));

  const timeAgoStr =
    hoursAgo < 1.5
      ? lang === 'en'
        ? 'recently'
        : 'щойно'
      : hoursAgo < 24
      ? lang === 'en'
        ? `${Math.round(hoursAgo)}h ago`
        : `${Math.round(hoursAgo)} год тому`
      : lang === 'en'
      ? `${Math.round(hoursAgo / 24)}d ago`
      : `${Math.round(hoursAgo / 24)} дн. тому`;

  const durationStr =
    durationMin >= 60
      ? lang === 'en'
        ? `${Math.round(durationMin / 60)}h`
        : `${Math.round(durationMin / 60)} год`
      : lang === 'en'
      ? `${durationMin}m`
      : `${durationMin} хв`;

  return {
    detected: true,
    delta: bestGain,
    label:
      lang === 'en'
        ? `Wetting response: ${deltaStr} in ${durationStr} (${timeAgoStr})`
        : `Реакція на зволоження: ${deltaStr} за ${durationStr} (${timeAgoStr})`,
  };
};

/**
 * Maps every existing IrrigationDecisionCode into one of 5 mutually exclusive
 * farmer-priority categories so sidebar counts always sum to 100% of stations
 * with zero double-counting and zero hidden fields.
 */
export const classifyStationOverviewCategory = (
  code: IrrigationDecisionCode
): FarmOverviewCategory => {
  switch (code) {
    case 'irrigate_now':
      return 'irrigate_now';
    case 'prepare':
      return 'prepare';
    case 'no_irrigation':
      return 'no_irrigation';
    case 'overwet':
      return 'overwet';
    case 'offline':
    case 'sensor_issue':
    default:
      return 'no_data';
  }
};

/**
 * Checks whether an evaluated station decision matches the currently selected
 * farm overview filter (supports both new 5-category filters and legacy aliases).
 */
export const matchesOverviewFilter = (
  decision: Pick<IrrigationDecisionSummary, 'code'>,
  filter: FarmOverviewFilter
): boolean => {
  if (filter === 'all') return true;
  if (filter === 'needs_irrigation') {
    return decision.code === 'irrigate_now' || decision.code === 'prepare';
  }
  if (filter === 'optimal') {
    return decision.code === 'no_irrigation';
  }
  return classifyStationOverviewCategory(decision.code) === filter;
};

/**
 * Returns farmer attention priority rank (lower = higher priority on dashboard).
 */
export const getStationPriorityRank = (code: IrrigationDecisionCode): number => {
  switch (code) {
    case 'irrigate_now':
      return 0;
    case 'prepare':
      return 1;
    case 'sensor_issue':
      return 2;
    case 'offline':
      return 3;
    case 'overwet':
      return 4;
    case 'no_irrigation':
    default:
      return 5;
  }
};

/**
 * Farmer-friendly primary status label mapped strictly from existing IrrigationDecisionCode.
 */
export const getFarmerStatusLabel = (
  code: IrrigationDecisionCode,
  lang: Language
): string => {
  const isEn = lang === 'en';
  switch (code) {
    case 'irrigate_now':
      return isEn ? 'Irrigation needed today' : 'Потрібен полив сьогодні';
    case 'prepare':
      return isEn ? 'Prepare to irrigate' : 'Підготуйтеся до поливу';
    case 'no_irrigation':
      return isEn ? 'No irrigation needed' : 'Полив не потрібен';
    case 'overwet':
      return isEn ? 'Excess moisture' : 'Надлишок вологи';
    case 'offline':
      return isEn ? 'Station offline' : 'Станція не на зв’язку';
    case 'sensor_issue':
    default:
      return isEn ? 'Insufficient data' : 'Недостатньо даних';
  }
};

