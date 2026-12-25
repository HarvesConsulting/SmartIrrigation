import type { Language } from '../contexts/LanguageContext';
import type {
  IrrigationForecastResult,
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

export type FarmOverviewFilter =
  | 'all'
  | 'needs_irrigation'
  | 'optimal'
  | 'overwet';

export interface RelativeDynamicsEstimate {
  threshold: number;
  /** Estimated hours until moisture index falls to the pre-irrigation threshold; null if stable/rising or insufficient data */
  hoursToThreshold: number | null;
  /** Drying rate in index units per 24h (positive = falling) */
  dropPer24h: number | null;
}

export interface IrrigationDecisionSummary {
  code: IrrigationDecisionCode;
  /** Group used by the top farm overview KPI bar */
  overviewGroup: 'needs_irrigation' | 'optimal' | 'overwet' | 'issue';
  title: string;
  subtitle: string;
  /** Recommended irrigation dose in mm (agronomic mode only, when soil is below FC) */
  recommendedDoseMm: number | null;
  /** Recommended irrigation dose in m³/ha (= mm * 10) */
  recommendedDoseM3Ha: number | null;
  /** Localized short answer to "When to irrigate?" */
  whenLabel: string | null;
  /** Effective pre-irrigation threshold in relative mode (shown explicitly on card) */
  relativeThreshold: number | null;
  /** Estimated hours until pre-irrigation threshold in relative mode (null if stable/rising) */
  relativeHoursToThreshold: number | null;
  /** Localized dynamics summary for relative mode (e.g. "Досягне через ~14 год" or "Рівень стабільний") */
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

const HOURS_PREPARE_THRESHOLD = 24; // < 24h (<= 1 day) to pre-irrigation threshold -> "Prepare"
const MIN_DYNAMICS_SPAN_MS = 60 * 60 * 1000; // Require >= 1h span so short-term jitter never skews slope
const MIN_POST_PEAK_SPAN_MS = 2 * 60 * 60 * 1000;
const MIN_MEANINGFUL_DROP_PER_HOUR = 0.02; // > ~0.5 index points per 24h
const MIN_MEANINGFUL_VWC_DROP_PER_HOUR = 0.008; // > ~0.2% VWC per 24h

/**
 * Estimates how many hours remain until relative moisture index falls to `threshold`
 * using linear regression over the last 24 hours (or post-wetting drying segment).
 */
export const estimateRelativeThresholdDynamics = (
  points: SparklinePoint[] | undefined,
  currentIndex: number,
  threshold: number,
  minDropPerHour: number = MIN_MEANINGFUL_DROP_PER_HOUR
): RelativeDynamicsEstimate => {
  if (currentIndex <= threshold) {
    return { threshold, hoursToThreshold: 0, dropPer24h: null };
  }
  if (!points || points.length < 2) {
    return { threshold, hoursToThreshold: null, dropPer24h: null };
  }

  const latestTs = points[points.length - 1].timestamp;
  const cutoffTs = latestTs - 24 * 60 * 60 * 1000;
  const windowPts = points.filter((p) => p.timestamp >= cutoffTs && Number.isFinite(p.value));
  if (windowPts.length < 2) {
    return { threshold, hoursToThreshold: null, dropPer24h: null };
  }

  // If a recent wetting peak occurred inside the 24h window and we have >= 2h of drying after it,
  // regress only on the post-peak drying segment so an earlier watering doesn't mask fast drying.
  let segment = windowPts;
  let peakIdx = windowPts.length - 1;
  let peakVal = windowPts[peakIdx].value;
  for (let i = windowPts.length - 2; i >= 0; i--) {
    if (windowPts[i].value > peakVal) {
      peakVal = windowPts[i].value;
      peakIdx = i;
    }
  }
  if (
    peakIdx > 0 &&
    peakVal - currentIndex >= 2.0 &&
    latestTs - windowPts[peakIdx].timestamp >= MIN_POST_PEAK_SPAN_MS
  ) {
    segment = windowPts.slice(peakIdx);
  }

  const firstTs = segment[0].timestamp;
  const spanMs = latestTs - firstTs;
  if (segment.length < 2 || spanMs < MIN_DYNAMICS_SPAN_MS) {
    return { threshold, hoursToThreshold: null, dropPer24h: null };
  }

  // Ordinary least squares slope of value vs elapsed hours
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
    return { threshold, hoursToThreshold: null, dropPer24h: null };
  }

  const slopePerHour = num / den;
  const dropPerHour = -slopePerHour; // positive = drying
  const dropPer24h = parseFloat((dropPerHour * 24).toFixed(1));

  if (dropPerHour <= minDropPerHour) {
    return { threshold, hoursToThreshold: null, dropPer24h };
  }

  const hoursToThreshold = Math.max(0.5, (currentIndex - threshold) / dropPerHour);
  return { threshold, hoursToThreshold, dropPer24h };
};

const localizeForecastNextLabel = (
  forecast: IrrigationForecastResult | undefined,
  lang: Language
): string | null => {
  if (!forecast) return null;
  if (lang === 'ua') return forecast.nextIrrigationLabelUk;
  if (forecast.status === 'irrigate_now' || forecast.daysUntilIrrigation === 0) {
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
  if (forecast.status === 'ok') {
    return 'In 7+ days';
  }
  return null;
};

/**
 * Evaluates a station's telemetry & FAO-56 forecast into one of the four clear
 * farmer-facing irrigation decisions (plus offline/sensor-issue states).
 */
export const evaluateIrrigationDecision = (params: {
  evaluation: MoistureEvaluation;
  forecast?: IrrigationForecastResult;
  threshold?: number;
  recentPoints?: SparklinePoint[];
  isOffline: boolean;
  isError: boolean;
  lang: Language;
}): IrrigationDecisionSummary => {
  const { evaluation, forecast, threshold, recentPoints, isOffline, isError, lang } = params;
  const isEn = lang === 'en';
  const isAgronomic = evaluation.mode === 'agronomic';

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

  const relThreshold = !isAgronomic ? (threshold ?? DEFAULT_PRE_IRRIGATION_LEVEL) : null;
  const relDynamics =
    !isAgronomic && evaluation.index !== null && relThreshold !== null
      ? estimateRelativeThresholdDynamics(recentPoints, evaluation.index, relThreshold)
      : null;

  // Compute recommended net irrigation dose (mm & m³/ha) to restore root zone to Field Capacity
  let recommendedDoseMm: number | null = null;
  let recommendedDoseM3Ha: number | null = null;
  if (
    isAgronomic &&
    evaluation.vwc !== null &&
    evaluation.soilThresholds &&
    evaluation.rootDepthCm
  ) {
    const deficitVwc = evaluation.soilThresholds.fc - evaluation.vwc;
    if (deficitVwc > 0.3) {
      const mm = parseFloat(((deficitVwc / 100) * evaluation.rootDepthCm * 10).toFixed(1));
      if (mm > 0) {
        recommendedDoseMm = mm;
        recommendedDoseM3Ha = Math.round(mm * 10);
      }
    }
  }

  const whenLabel =
    isAgronomic &&
    forecast &&
    forecast.status !== 'not_calibrated' &&
    forecast.status !== 'sensor_error'
      ? localizeForecastNextLabel(forecast, lang)
      : null;

  // 1. Excess moisture (SATURATED / OVERWET)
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

  // 2. Irrigation recommended now
  // Agronomic: DRY / WILTING / needsWatering / forecast irrigate_now
  // Relative: DRY / WILTING / needsWatering OR index <= pre-irrigation threshold
  const reachedRelativeThreshold =
    !isAgronomic &&
    evaluation.index !== null &&
    relThreshold !== null &&
    evaluation.index <= relThreshold;

  const isIrrigateNow =
    evaluation.state === 'DRY' ||
    evaluation.state === 'WILTING' ||
    evaluation.needsWatering ||
    reachedRelativeThreshold ||
    (isAgronomic && forecast?.status === 'irrigate_now');

  if (isIrrigateNow) {
    return {
      code: 'irrigate_now',
      overviewGroup: 'needs_irrigation',
      title: isEn ? 'Irrigation recommended' : 'Рекомендовано полив',
      subtitle: isEn
        ? 'Pre-irrigation threshold reached'
        : 'Досягнуто передполивного порогу',
      recommendedDoseMm,
      recommendedDoseM3Ha,
      whenLabel: whenLabel || (isEn ? 'Today' : 'Сьогодні'),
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

  // 3. Prepare to irrigate
  // Only trigger "Prepare" when moisture is in optimal zone AND irrigation is predicted within 1 day (<= 24h):
  // - Agronomic with valid weather forecast: daysUntilIrrigation <= 1 (if > 1 day or > 7 days -> "No irrigation needed")
  // - Agronomic without weather forecast: fallback to 24h VWC drying dynamics (< 24h to thresholdVwc)
  // - Relative: 24h drying dynamics predict moisture will drop to pre-irrigation threshold in < 24 hours
  const hasValidAgronomicForecast = Boolean(
    isAgronomic &&
      forecast &&
      forecast.status !== 'not_calibrated' &&
      forecast.status !== 'sensor_error' &&
      forecast.days.length > 1
  );

  const agroFallbackDynamics =
    isAgronomic &&
    !hasValidAgronomicForecast &&
    evaluation.vwc !== null &&
    evaluation.thresholdVwc != null
      ? estimateRelativeThresholdDynamics(
          recentPoints,
          evaluation.vwc,
          evaluation.thresholdVwc,
          MIN_MEANINGFUL_VWC_DROP_PER_HOUR
        )
      : null;

  const isApproaching = isAgronomic
    ? hasValidAgronomicForecast
      ? forecast!.daysUntilIrrigation !== null && forecast!.daysUntilIrrigation <= 1
      : Boolean(
          agroFallbackDynamics &&
            agroFallbackDynamics.hoursToThreshold !== null &&
            agroFallbackDynamics.hoursToThreshold < HOURS_PREPARE_THRESHOLD
        )
    : Boolean(
        relDynamics &&
          relDynamics.hoursToThreshold !== null &&
          relDynamics.hoursToThreshold < HOURS_PREPARE_THRESHOLD
      );

  if (isApproaching) {
    const hrs =
      !isAgronomic && relDynamics?.hoursToThreshold !== null && relDynamics?.hoursToThreshold !== undefined
        ? Math.max(1, Math.round(relDynamics.hoursToThreshold))
        : isAgronomic &&
          agroFallbackDynamics?.hoursToThreshold !== null &&
          agroFallbackDynamics?.hoursToThreshold !== undefined
        ? Math.max(1, Math.round(agroFallbackDynamics.hoursToThreshold))
        : null;

    return {
      code: 'prepare',
      overviewGroup: 'needs_irrigation',
      title: isEn ? 'Prepare to irrigate' : 'Підготуйтеся до поливу',
      subtitle: isEn
        ? 'Approaching pre-irrigation threshold'
        : 'Наближення до передполивного порогу',
      recommendedDoseMm,
      recommendedDoseM3Ha,
      whenLabel:
        (isAgronomic ? whenLabel : null) ||
        (hrs !== null ? (isEn ? `In ~${hrs}h` : `Через ~${hrs} год`) : null),
      relativeThreshold: relThreshold,
      relativeHoursToThreshold: relDynamics?.hoursToThreshold ?? null,
      relativeDynamicsLabel:
        !isAgronomic && hrs !== null
          ? isEn
            ? `Reaches threshold in ~${hrs}h`
            : `До порогу ~${hrs} год`
          : null,
      surfaceClass:
        'bg-amber-50/95 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-800/70',
      titleClass: 'text-amber-950 dark:text-amber-100',
      subtitleClass: 'text-amber-800/85 dark:text-amber-300/85',
      accentDotClass: 'bg-amber-500',
    };
  }

  // 4. Optimal — no irrigation needed (> 24h to threshold or stable/rising in relative mode)
  let relativeDynamicsLabel: string | null = null;
  if (!isAgronomic && relDynamics) {
    if (relDynamics.hoursToThreshold === null) {
      relativeDynamicsLabel = isEn ? 'Stable (> 24h to threshold)' : 'Рівень стабільний (> 1 доби)';
    } else if (relDynamics.hoursToThreshold >= 168) {
      relativeDynamicsLabel = isEn ? '> 7 days to threshold' : 'До порогу понад 7 днів';
    } else if (relDynamics.hoursToThreshold >= 48) {
      const days = Math.round(relDynamics.hoursToThreshold / 24);
      relativeDynamicsLabel = isEn
        ? `~${days} days to threshold`
        : `До порогу ~${days} дн.`;
    } else {
      const hrs = Math.round(relDynamics.hoursToThreshold);
      relativeDynamicsLabel = isEn
        ? `> 24h (~${hrs}h to threshold)`
        : `Понад 1 добу (~${hrs} год)`;
    }
  }

  return {
    code: 'no_irrigation',
    overviewGroup: 'optimal',
    title: isEn ? 'No irrigation needed' : 'Полив не потрібен',
    subtitle: isEn
      ? 'Moisture in optimal range'
      : 'Вологість в оптимальному діапазоні',
    recommendedDoseMm: null,
    recommendedDoseM3Ha: null,
    whenLabel,
    relativeThreshold: relThreshold,
    relativeHoursToThreshold: relDynamics?.hoursToThreshold ?? null,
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
  const isNursery =
    Boolean(evaluation?.isNurseryMode) ||
    Boolean(calibration?.agronomicSettings?.isNurseryMode);

  const cropId = evaluation?.cropId || calibration?.agronomicSettings?.cropId;
  const hasExplicitCrop = Boolean(cropId || calibration?.cropName?.trim());
  const localizedCrop =
    evaluation?.mode === 'agronomic' || hasExplicitCrop
      ? getLocalizedCropName(cropId, lang, calibration?.cropName)
      : '';

  const defaultAreaTitle = isGreenhouse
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

  const baseTitle = cleanCustomLabel || defaultAreaTitle;

  const alreadyMentionsCrop =
    localizedCrop &&
    baseTitle.toLowerCase().includes(localizedCrop.toLowerCase());

  const primaryTitle =
    localizedCrop && !alreadyMentionsCrop
      ? `${baseTitle} — ${localizedCrop}`
      : baseTitle;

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
