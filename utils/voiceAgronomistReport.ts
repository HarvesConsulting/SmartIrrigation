import type { Language } from '../contexts/LanguageContext';
import type {
  BatteryEvaluation,
  IrrigationForecastResult,
  IrrigationRecommendationResult,
  MoistureEvaluation,
  MultiSensorChartDataPoint,
  SectorIrrigationSummary,
  SensorCalibration,
  SparklinePoint,
} from '../types';
import { evaluateMoisture, extractStationId, getSensorModel } from './moistureModel';
import { resolveStationAgronomics, type DynamicThresholdContext } from './waterBalance';
import { BATTERY_CORRECTION, evaluateStationBattery } from './batteryUtils';
import {
  evaluateIrrigationDecision,
  formatFieldCardHeading,
  getFarmerStatusLabel,
  type IrrigationDecisionCode,
  type IrrigationDecisionSummary,
} from './irrigationDecision';
import { classifyMoistureChangeRate, type MoistureChangeRateInfo } from './moistureTrend';
import {
  getLocalizedCropName,
  getLocalizedEnterpriseName,
  getLocalizedSoilName,
  getLocalizedStageName,
} from './i18nHelpers';
import {
  formatTextForSpeech,
  titleAlreadyMentionsCrop,
  ukFormatCount,
  ukPlural,
  type SpeechSegment,
} from './speechController';
import { buildFarmAudioSegments, buildMorningReportAudioSegments, buildTechnicalReportAudioSegments, appendStationReliabilityAudio, type AudioReportSegment } from './ukAudioSequencer';
import type {
  TechnicalDiagnosticFinding,
  VoiceTechnicalDiagnosticsReport,
} from './voiceTechnicalDiagnostics';

export type VoiceReportMode = 'short' | 'detailed' | 'morning' | 'technical';

export interface VoiceStationSnapshot {
  sensorKey: string;
  originalIndex: number;
  stationNumber: number;
  title: string;
  sensorSubtitle: string;
  isAgronomic: boolean;
  sensorModel: 'SEN0308' | 'V1.2';
  cropId: string | null;
  cropName: string | null;
  soilId: string | null;
  soilName: string | null;
  stageId: string | null;
  stageName: string | null;
  isNurseryMode: boolean;
  daysSincePlanting: number | null;
  vegetationDays: number | null;
  evaluation: MoistureEvaluation;
  decision: IrrigationDecisionSummary;
  trend: MoistureChangeRateInfo;
  forecast: IrrigationForecastResult | null;
  irrigationRecommendation: IrrigationRecommendationResult | null;
  matchingSector: SectorIrrigationSummary | null;
  battery: BatteryEvaluation;
  soilTempC: number | null;
  dailyEtcMm: number | null;
  preIrrigationThreshold: number;
  isOffline: boolean;
  isError: boolean;
  isReadingUnavailable: boolean;
  lastUpdated: Date | null;
}

export interface VoiceSensorReportItem {
  sensorKey: string;
  title: string;
  sensorSubtitle: string;
  cropName: string | null;
  stageName: string | null;
  decisionCode: IrrigationDecisionCode;
  statusLabel: string;
  priorityRank: number;
  isAgronomic: boolean;
  batteryWarning: 'low' | 'critical' | null;
  batteryPercent: number | null;
  /** Optional technical reliability warning for this plot (e.g. radio gaps, unknown clock packets) */
  reliabilityWarning?: string | null;
  displayText: string;
  speechText: string;
}

export interface VoiceFarmSummaryStats {
  totalStations: number;
  urgentCount: number;
  overwetCount: number;
  prepareCount: number;
  optimalCount: number;
  unavailableCount: number;
  lowBatteryCount: number;
}

export interface VoiceFarmReport {
  enterpriseName: string;
  mode: VoiceReportMode;
  lang: Language;
  generatedAt: Date;
  stats: VoiceFarmSummaryStats;
  summaryDisplayText: string;
  summarySpeechText: string;
  stationReports: VoiceSensorReportItem[];
  technicalDiagnostics?: VoiceTechnicalDiagnosticsReport | null;
  technicalFindings?: TechnicalDiagnosticFinding[];
  fullDisplayText: string;
  fullSpeechText: string;
  speechSegments: SpeechSegment[];
  audioSegments: AudioReportSegment[];
}

export interface BuildVoiceSnapshotsParams {
  sensorColumns: string[];
  latestDataPoint: MultiSensorChartDataPoint | null;
  sensorLabels: Record<string, string>;
  sensorCalibrations?: Record<string, SensorCalibration>;
  preIrrigationThresholds?: Record<string, number>;
  forecastsBySensor?: Record<string, IrrigationForecastResult>;
  irrigationRecommendationsBySensor?: Record<string, IrrigationRecommendationResult>;
  sectorIrrigationSummary?: {
    sectors: SectorIrrigationSummary[];
    totalFarmVolumeM3: number | null;
    sharedSectorCount: number;
  };
  recent24hPointsBySensor?: Record<string, SparklinePoint[]>;
  todayDynamicContextBySensor?: Record<string, DynamicThresholdContext>;
  errorSensors?: Set<string>;
  offlineSensors?: Set<string>;
  batteryDisconnectedSensors?: Set<string>;
  lastUpdated?: Date | null;
  lang: Language;
}

/**
 * Exact report ordering priority per Voice Agronomist specification:
 * 1. Urgent irrigation (irrigate_now)
 * 2. Excess moisture (overwet)
 * 3. Prepare to irrigate soon (prepare)
 * 4. Optimal moisture (no_irrigation)
 * 5. Offline or technical issues (offline / sensor_issue)
 */
export function getVoiceReportPriority(code: IrrigationDecisionCode): number {
  switch (code) {
    case 'irrigate_now':
      return 1;
    case 'overwet':
      return 2;
    case 'prepare':
      return 3;
    case 'no_irrigation':
      return 4;
    case 'offline':
    case 'sensor_issue':
    default:
      return 5;
  }
}

function formatNum(value: number, lang: Language, digits = 0): string {
  const fixed = value.toFixed(digits);
  return lang === 'ua' ? fixed.replace('.', ',') : fixed;
}

function formatDateReadable(isoDate: string, lang: Language): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!Number.isFinite(monthIdx) || !Number.isFinite(day) || monthIdx < 0 || monthIdx > 11) {
    return isoDate;
  }
  const monthsUk = [
    'січня',
    'лютого',
    'березня',
    'квітня',
    'травня',
    'червня',
    'липня',
    'серпня',
    'вересня',
    'жовтня',
    'листопада',
    'грудня',
  ];
  const monthsEn = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return lang === 'ua' ? `${day} ${monthsUk[monthIdx]}` : `${monthsEn[monthIdx]} ${day}`;
}

function formatDurationReadable(
  durationHours: number | null,
  durationFormattedUk: string | null,
  lang: Language
): string | null {
  if (lang === 'ua' && durationFormattedUk) {
    return durationFormattedUk;
  }
  if (durationHours === null || !Number.isFinite(durationHours) || durationHours <= 0) {
    return null;
  }
  const totalMinutes = Math.round(durationHours * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (lang === 'ua') {
    if (hours > 0 && minutes > 0) return `${hours} год ${minutes} хв`;
    if (hours > 0) return `${hours} год`;
    return `${minutes} хв`;
  }
  if (hours > 0 && minutes > 0) return `${hours} h ${minutes} min`;
  if (hours > 0) return `${hours} h`;
  return `${minutes} min`;
}

function extractShortWhenLabel(
  decision: IrrigationDecisionSummary,
  forecast: IrrigationForecastResult | null,
  lang: Language
): { label: string | null; isUndetermined: boolean } {
  const raw = decision.whenLabel?.trim() || null;
  const undetermined =
    !raw ||
    raw === 'Дата поливу невизначена' ||
    raw === 'Irrigation date undetermined';

  if (undetermined) {
    return { label: null, isUndetermined: true };
  }

  if (forecast?.nextIrrigationDate) {
    const readableDate = formatDateReadable(forecast.nextIrrigationDate, lang);
    // Avoid duplicating "Сьогодні" / "Today" with full date when already explicit,
    // but enrich labels like "Через 2 дні" with the calendar date if not already present.
    if (
      decision.code !== 'irrigate_now' &&
      !raw.toLowerCase().includes(readableDate.toLowerCase()) &&
      !/\d{2}\.\d{2}/.test(raw)
    ) {
      return { label: `${raw} (${readableDate})`, isUndetermined: false };
    }
  }

  return { label: raw, isUndetermined: false };
}

function sanitizeVoiceTitle(text: string): string {
  return text.replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim();
}

function buildTrendSentence(trend: MoistureChangeRateInfo, lang: Language): string | null {
  if (trend.kind === 'unavailable') return null;

  if (lang === 'ua') {
    switch (trend.kind) {
      case 'rising_fast':
        return 'Вологість помітно зростає.';
      case 'falling_fast':
        return 'Вологість швидко знижується.';
      case 'slow':
        return 'Вологість змінюється рівномірно.';
      default:
        return null;
    }
  }

  switch (trend.kind) {
    case 'rising_fast':
      return 'Moisture is rising noticeably.';
    case 'falling_fast':
      return 'Moisture is dropping rapidly.';
    case 'slow':
      return 'Moisture is changing steadily.';
    default:
      return null;
  }
}

function buildNormPhrase(
  irrRec: IrrigationRecommendationResult | null,
  matchingSector: SectorIrrigationSummary | null,
  isAgronomic: boolean,
  calibrationVerified: boolean | undefined,
  lang: Language,
  compact: boolean
): string | null {
  if (
    !irrRec ||
    irrRec.status === 'unavailable' ||
    irrRec.irrigationM3Ha === null ||
    !Number.isFinite(irrRec.irrigationM3Ha) ||
    irrRec.irrigationM3Ha <= 0 ||
    matchingSector?.configurationConflict
  ) {
    return null;
  }

  const m3Ha = Math.round(irrRec.irrigationM3Ha);
  const litersPerTree =
    irrRec.isOrchard &&
    irrRec.litersPerTree !== null &&
    irrRec.litersPerTree !== undefined &&
    Number.isFinite(irrRec.litersPerTree) &&
    irrRec.litersPerTree > 0
      ? Math.round(irrRec.litersPerTree)
      : null;
  const totalVol =
    irrRec.totalVolumeM3 !== null && Number.isFinite(irrRec.totalVolumeM3) && irrRec.totalVolumeM3 > 0
      ? Math.round(irrRec.totalVolumeM3)
      : null;
  const durationStr = formatDurationReadable(irrRec.durationHours, irrRec.durationFormattedUk, lang);
  const isIndicative = Boolean(irrRec.isIndicative || (isAgronomic && calibrationVerified === false));

  if (lang === 'ua') {
    const normWord = isIndicative ? 'орієнтовна норма' : 'норма поливу';
    if (compact) {
      const parts = [`${normWord} ${m3Ha} м³/га`];
      if (litersPerTree !== null) parts.push(`${litersPerTree} л/дерево`);
      if (durationStr) parts.push(`близько ${durationStr}`);
      return `${parts.join(', ')}.`;
    }

    const parts: string[] = [`${normWord.charAt(0).toUpperCase()}${normWord.slice(1)}: ${m3Ha} м³/га`];
    if (litersPerTree !== null) {
      parts.push(`${litersPerTree} л на дерево`);
    }
    if (totalVol !== null) {
      parts.push(`об’єм ${totalVol} м³`);
    }
    if (durationStr) {
      parts.push(`тривалість ${durationStr}`);
    }
    let sentence = `${parts.join(', ')}.`;
    if (irrRec.splitApplications > 1 && irrRec.perApplicationM3Ha) {
      sentence += ` Розділіть на ${ukFormatCount(
        irrRec.splitApplications,
        'прийом',
        'прийоми',
        'прийомів'
      )} по ${Math.round(irrRec.perApplicationM3Ha)} м³/га.`;
    }
    return sentence;
  }

  const normLabel = isIndicative ? 'indicative norm' : 'irrigation norm';
  if (compact) {
    const parts = [`${normLabel} ${m3Ha} m³/ha`];
    if (litersPerTree !== null) parts.push(`${litersPerTree} L/tree`);
    if (durationStr) parts.push(`about ${durationStr}`);
    return `${parts.join(', ')}.`;
  }

  const parts: string[] = [`${normLabel.charAt(0).toUpperCase()}${normLabel.slice(1)}: ${m3Ha} m³/ha`];
  if (litersPerTree !== null) {
    parts.push(`${litersPerTree} L per tree`);
  }
  if (totalVol !== null) {
    parts.push(`total ${totalVol} m³`);
  }
  if (durationStr) {
    parts.push(`duration ${durationStr}`);
  }
  let sentence = `${parts.join(', ')}.`;
  if (irrRec.splitApplications > 1 && irrRec.perApplicationM3Ha) {
    sentence += ` Split into ${irrRec.splitApplications} applications of ${Math.round(irrRec.perApplicationM3Ha)} m³/ha.`;
  }
  return sentence;
}

/**
 * Builds structured station snapshots directly from the app's existing live state
 * without duplicating any agronomic calculations or thresholds.
 */
export function buildVoiceStationSnapshots(params: BuildVoiceSnapshotsParams): VoiceStationSnapshot[] {
  const {
    sensorColumns,
    latestDataPoint,
    sensorLabels,
    sensorCalibrations,
    preIrrigationThresholds,
    forecastsBySensor,
    irrigationRecommendationsBySensor,
    sectorIrrigationSummary,
    recent24hPointsBySensor,
    todayDynamicContextBySensor,
    errorSensors,
    offlineSensors,
    batteryDisconnectedSensors,
    lastUpdated = null,
    lang,
  } = params;

  return sensorColumns.map((sensor, index) => {
    const calibration = sensorCalibrations?.[sensor];
    const threshold = preIrrigationThresholds?.[sensor];
    const dynamicContext = todayDynamicContextBySensor?.[sensor];

    const rawVal = latestDataPoint ? latestDataPoint[sensor] : undefined;
    const rawAdc = latestDataPoint
      ? Number(latestDataPoint[`raw_${sensor}`] ?? rawVal)
      : Number.NaN;

    const isMissing = Number.isNaN(rawAdc);
    const isOffline = Boolean(!latestDataPoint || isMissing || offlineSensors?.has(sensor));
    const isError = Boolean(!isOffline && errorSensors?.has(sensor));
    const isBatteryDisconnected = Boolean(batteryDisconnectedSensors?.has(sensor));

    const evaluation: MoistureEvaluation =
      (latestDataPoint?.[`eval_${sensor}`] as MoistureEvaluation | undefined) ??
      evaluateMoisture(rawAdc, calibration, threshold, dynamicContext);

    const isAgronomic = evaluation.mode === 'agronomic';
    const sensorModel = getSensorModel(calibration);
    const forecast = forecastsBySensor?.[sensor] ?? null;
    const irrRec = irrigationRecommendationsBySensor?.[sensor] ?? null;
    const matchingSector =
      sectorIrrigationSummary?.sectors.find((sec) => sec.sensorKeys.includes(sensor)) ?? null;
    const live24hPoints = recent24hPointsBySensor?.[sensor];

    const decision = evaluateIrrigationDecision({
      evaluation,
      forecast: forecast ?? undefined,
      irrigationRecommendation: irrRec,
      threshold,
      recentPoints: live24hPoints,
      isOffline,
      isError,
      lang,
    });

    const isReadingUnavailable =
      isOffline ||
      isError ||
      decision.code === 'offline' ||
      decision.code === 'sensor_issue' ||
      evaluation.state === 'AIR' ||
      evaluation.state === 'OUT_OF_RANGE';

    const trend = classifyMoistureChangeRate({
      decisionCode: decision.code,
      forecast: forecast ?? undefined,
      recentPoints: live24hPoints,
      isAgronomic,
      isUnavailable: isReadingUnavailable,
      lang,
    });

    const battery = evaluateStationBattery({
      voltage: latestDataPoint?.[`voltage_${sensor}`],
      legacyBattery: latestDataPoint?.[`batt_legacy_${sensor}`] ?? latestDataPoint?.[`batt_${sensor}`],
      correction: calibration?.batteryCorrection ?? BATTERY_CORRECTION,
      isDisconnected: isBatteryDisconnected || isOffline,
    });

    const fallbackAgro =
      isAgronomic && (!evaluation.cropId || !evaluation.stageId) && calibration?.agronomicSettings?.cropId
        ? resolveStationAgronomics(calibration, threshold)
        : null;

    const resolvedCropId = evaluation.cropId || fallbackAgro?.cropId || calibration?.agronomicSettings?.cropId;
    const resolvedStageId = evaluation.stageId || fallbackAgro?.stageId || calibration?.agronomicSettings?.stageId;
    const isNurseryMode = Boolean(
      evaluation.isNurseryMode ?? fallbackAgro?.isNurseryMode ?? calibration?.agronomicSettings?.isNurseryMode
    );

    const cropName = isAgronomic && resolvedCropId
      ? getLocalizedCropName(resolvedCropId, lang, calibration?.cropName)
      : calibration?.cropName?.trim() || null;

    const stageName =
      isAgronomic && resolvedCropId && resolvedStageId
        ? getLocalizedStageName(resolvedCropId, resolvedStageId, lang, isNurseryMode)
        : null;

    const resolvedSoilId = isAgronomic ? (evaluation.soilId || calibration?.soilTypeId || null) : null;
    const soilName = isAgronomic
      ? getLocalizedSoilName(resolvedSoilId || undefined, lang)
      : null;

    const customLabel = sensorLabels[sensor]?.trim();
    const { primaryTitle, sensorSubtitle } = formatFieldCardHeading({
      sensor,
      customLabel,
      calibration,
      evaluation,
      lang,
    });
    const resolvedTitle = sanitizeVoiceTitle(
      customLabel && titleAlreadyMentionsCrop(customLabel, resolvedCropId, cropName)
        ? customLabel
        : primaryTitle
    );

    const parsedStationNum = Number.parseInt(extractStationId(sensor), 10);
    const stationNumber =
      Number.isFinite(parsedStationNum) && parsedStationNum > 0 ? parsedStationNum : index + 1;

    const rawTemp = latestDataPoint ? Number(latestDataPoint[`temp_${sensor}`]) : Number.NaN;
    const soilTempC =
      !isReadingUnavailable &&
      latestDataPoint &&
      latestDataPoint[`temp_${sensor}`] !== undefined &&
      latestDataPoint[`temp_${sensor}`] !== null &&
      Number.isFinite(rawTemp)
        ? rawTemp
        : null;

    const dailyEtcMm =
      isAgronomic && !isReadingUnavailable
        ? forecast?.dailyEtcToday !== undefined && forecast?.dailyEtcToday !== null && forecast.dailyEtcToday > 0
          ? forecast.dailyEtcToday
          : evaluation.forecastDailyEtcMm !== undefined &&
            evaluation.forecastDailyEtcMm !== null &&
            evaluation.forecastDailyEtcMm > 0
          ? evaluation.forecastDailyEtcMm
          : null
        : null;

    const preIrrigationThreshold = isAgronomic
      ? Math.round(evaluation.preIrrigationAwPct ?? forecast?.thresholdAwPct ?? threshold ?? 70)
      : Math.round(decision.relativeThreshold ?? threshold ?? 55);

    const daysSincePlanting = evaluation.daysSincePlanting ?? fallbackAgro?.daysSincePlanting ?? null;
    const vegetationDays = evaluation.vegetationDays ?? fallbackAgro?.vegetationDays ?? null;

    return {
      sensorKey: sensor,
      originalIndex: index,
      stationNumber,
      title: resolvedTitle,
      sensorSubtitle,
      isAgronomic,
      sensorModel,
      cropId: resolvedCropId ?? null,
      cropName,
      soilId: resolvedSoilId,
      soilName,
      stageId: resolvedStageId ?? null,
      stageName,
      isNurseryMode,
      daysSincePlanting,
      vegetationDays,
      evaluation,
      decision,
      trend,
      forecast,
      irrigationRecommendation: irrRec,
      matchingSector,
      battery,
      soilTempC,
      dailyEtcMm,
      preIrrigationThreshold,
      isOffline,
      isError,
      isReadingUnavailable,
      lastUpdated,
    };
  });
}

function buildStationIntroSubject(
  snapshot: VoiceStationSnapshot,
  lang: Language,
  forSpeech = false
): string {
  const cropAlreadyInTitle = titleAlreadyMentionsCrop(
    snapshot.title,
    snapshot.cropId,
    snapshot.cropName
  );

  if (snapshot.cropName && !cropAlreadyInTitle) {
    if (forSpeech) {
      return `${snapshot.title}, ${snapshot.cropName.toLowerCase()}`;
    }
    return `${snapshot.title} (${snapshot.cropName})`;
  }
  return snapshot.title;
}

export interface GenerateSensorReportOptions {
  /** Avoid repeating battery warning when already announced in a technical alert */
  suppressBatteryWarning?: boolean;
  /** Keep reliability note on screen, but omit from speech when already spoken in Morning technical findings */
  suppressReliabilityInSpeech?: boolean;
}

/**
 * Generates a deterministic, grammatically natural agronomic report for a single monitoring station
 * with cleanly separated screen (`displayText`) and voice (`speechText`) representations.
 */
export function generateSensorReport(
  snapshot: VoiceStationSnapshot,
  mode: VoiceReportMode,
  lang: Language,
  reliabilityWarning?: string | null,
  options?: GenerateSensorReportOptions
): VoiceSensorReportItem {
  const effectiveMode: 'short' | 'detailed' = mode === 'detailed' ? 'detailed' : 'short';
  const normalizedReliabilityWarning = reliabilityWarning?.trim()
    ? sanitizeVoiceTitle(reliabilityWarning.trim())
    : null;
  const priorityRank = getVoiceReportPriority(snapshot.decision.code);
  const statusLabel = getFarmerStatusLabel(snapshot.decision.code, lang);
  const displaySubject = buildStationIntroSubject(snapshot, lang, false);
  const speechSubject = buildStationIntroSubject(snapshot, lang, true);
  const batteryWarning: 'low' | 'critical' | null =
    snapshot.battery.status === 'critical'
      ? 'critical'
      : snapshot.battery.status === 'low'
      ? 'low'
      : null;

  const reliabilityMentionsBattery = Boolean(
    normalizedReliabilityWarning && /акумулятор|battery/i.test(normalizedReliabilityWarning)
  );
  const shouldEmitInlineBattery = Boolean(
    batteryWarning &&
      snapshot.battery.percent !== null &&
      !reliabilityMentionsBattery &&
      !options?.suppressBatteryWarning
  );

  const { label: whenLabel, isUndetermined } = extractShortWhenLabel(
    snapshot.decision,
    snapshot.forecast,
    lang
  );

  const displaySentences: string[] = [];
  const speechSentences: string[] = [];

  const pushBoth = (text: string, spokenOverride?: string) => {
    displaySentences.push(text);
    speechSentences.push(spokenOverride ?? text);
  };

  // 1. Offline or Sensor Issue: never invent moisture values or treat missing readings as 0
  if (snapshot.decision.code === 'offline' || snapshot.decision.code === 'sensor_issue') {
    if (lang === 'ua') {
      if (snapshot.decision.code === 'offline') {
        pushBoth(
          `${displaySubject}: немає актуальних даних, оцінка вологості недоступна.`,
          `${speechSubject}: немає актуальних даних, оцінка вологості недоступна.`
        );
        if (!normalizedReliabilityWarning) {
          pushBoth(
            effectiveMode === 'detailed'
              ? `Перевірте зв’язок ${snapshot.sensorSubtitle.toLowerCase()} та живлення.`
              : 'Перевірте зв’язок і живлення датчика.'
          );
        }
      } else {
        const isAir = snapshot.evaluation.state === 'AIR';
        const isOutOfRange = snapshot.evaluation.state === 'OUT_OF_RANGE';
        if (isAir) {
          pushBoth(
            `${displaySubject}: контакт із повітрям, оцінка недоступна. Перевірте встановлення датчика в ґрунті.`,
            `${speechSubject}: контакт із повітрям, оцінка недоступна. Перевірте встановлення датчика в ґрунті.`
          );
        } else if (isOutOfRange) {
          pushBoth(
            `${displaySubject}: сигнал поза діапазоном, оцінка недоступна. Перевірте кабель і калібрування.`,
            `${speechSubject}: сигнал поза діапазоном, оцінка недоступна. Перевірте кабель і калібрування.`
          );
        } else {
          pushBoth(
            `${displaySubject}: збій передавання даних, оцінка недоступна. Перевірте станцію.`,
            `${speechSubject}: збій передавання даних, оцінка недоступна. Перевірте станцію.`
          );
        }
      }
      if (shouldEmitInlineBattery && snapshot.battery.percent !== null) {
        pushBoth(
          batteryWarning === 'critical'
            ? `Критично низький заряд акумулятора: ${snapshot.battery.percent}%.`
            : `Низький заряд акумулятора: ${snapshot.battery.percent}%.`
        );
      }
    } else {
      if (snapshot.decision.code === 'offline') {
        pushBoth(
          `${displaySubject}: station offline, moisture assessment unavailable.`,
          `${speechSubject}: station offline, moisture assessment unavailable.`
        );
        if (!normalizedReliabilityWarning) {
          pushBoth(
            effectiveMode === 'detailed'
              ? `Check connectivity and power for ${snapshot.sensorSubtitle}.`
              : 'Check station connectivity and power.'
          );
        }
      } else {
        const isAir = snapshot.evaluation.state === 'AIR';
        if (isAir) {
          pushBoth(
            `${displaySubject}: air contact detected, assessment unavailable. Check probe seating in soil.`,
            `${speechSubject}: air contact detected, assessment unavailable. Check probe seating in soil.`
          );
        } else {
          pushBoth(
            `${displaySubject}: signal delay or sensor fault, assessment unavailable. Inspect the station.`,
            `${speechSubject}: signal delay or sensor fault, assessment unavailable. Inspect the station.`
          );
        }
      }
      if (shouldEmitInlineBattery && snapshot.battery.percent !== null) {
        pushBoth(
          batteryWarning === 'critical'
            ? `Critically low battery: ${snapshot.battery.percent}%.`
            : `Low battery: ${snapshot.battery.percent}%.`
        );
      }
    }

    if (normalizedReliabilityWarning) {
      displaySentences.push(normalizedReliabilityWarning);
      if (!options?.suppressReliabilityInSpeech) {
        speechSentences.push(normalizedReliabilityWarning);
      }
    }

    const displayText = displaySentences.join(' ');
    return {
      sensorKey: snapshot.sensorKey,
      title: snapshot.title,
      sensorSubtitle: snapshot.sensorSubtitle,
      cropName: snapshot.cropName,
      stageName: snapshot.stageName,
      decisionCode: snapshot.decision.code,
      statusLabel,
      priorityRank,
      isAgronomic: snapshot.isAgronomic,
      batteryWarning,
      batteryPercent: snapshot.battery.percent,
      reliabilityWarning: normalizedReliabilityWarning,
      displayText,
      speechText: formatTextForSpeech(speechSentences.join(' '), lang),
    };
  }

  // 2. Active valid station: SHORT / MORNING MODE (concise, non-repetitive, dash-free)
  if (effectiveMode === 'short') {
    const compactNorm =
      snapshot.decision.code === 'irrigate_now'
        ? buildNormPhrase(
            snapshot.irrigationRecommendation,
            snapshot.matchingSector,
            snapshot.isAgronomic,
            snapshot.evaluation.calibrationVerified,
            lang,
            true
          )
        : null;

    if (lang === 'ua') {
      switch (snapshot.decision.code) {
        case 'irrigate_now': {
          if (compactNorm) {
            pushBoth(
              `${displaySubject}: терміновий полив, ${compactNorm}`,
              `${speechSubject}: терміновий полив, ${compactNorm}`
            );
          } else {
            pushBoth(
              `${displaySubject}: потрібен терміновий полив, вологість нижче порогу.`,
              `${speechSubject}: потрібен терміновий полив, вологість нижче порогу.`
            );
          }
          break;
        }
        case 'overwet': {
          pushBoth(
            `${displaySubject}: надлишок вологи, полив не потрібен.`,
            `${speechSubject}: надлишок вологи, полив не потрібен.`
          );
          break;
        }
        case 'prepare': {
          if (whenLabel) {
            pushBoth(
              `${displaySubject}: вологість біля порогу, полив орієнтовно ${whenLabel.toLowerCase()}.`,
              `${speechSubject}: вологість біля порогу, полив орієнтовно ${whenLabel.toLowerCase()}.`
            );
          } else {
            pushBoth(
              `${displaySubject}: вологість біля порогу, підготуйте полив.`,
              `${speechSubject}: вологість біля порогу, підготуйте полив.`
            );
          }
          break;
        }
        case 'no_irrigation':
        default: {
          if (snapshot.decision.isFrozenSoil) {
            pushBoth(
              `${displaySubject}: ґрунт промерзлий (≤ 0 °C), полив призупинено.`,
              `${speechSubject}: ґрунт промерзлий, полив призупинено.`
            );
          } else if (snapshot.decision.isDormancy) {
            pushBoth(
              `${displaySubject}: зимовий спокій, полив не потрібен.`,
              `${speechSubject}: зимовий спокій, полив не потрібен.`
            );
          } else if (whenLabel && !isUndetermined) {
            pushBoth(
              `${displaySubject}: вологість у нормі, наступний полив ${whenLabel.toLowerCase()}.`,
              `${speechSubject}: вологість у нормі, наступний полив ${whenLabel.toLowerCase()}.`
            );
          } else {
            pushBoth(
              `${displaySubject}: вологість у нормі, полив не потрібен.`,
              `${speechSubject}: вологість у нормі, полив не потрібен.`
            );
          }
          break;
        }
      }

      if (shouldEmitInlineBattery && batteryWarning === 'critical' && snapshot.battery.percent !== null) {
        pushBoth(`Критично низький заряд акумулятора: ${snapshot.battery.percent}%.`);
      }
    } else {
      switch (snapshot.decision.code) {
        case 'irrigate_now': {
          if (compactNorm) {
            pushBoth(
              `${displaySubject}: urgent irrigation, ${compactNorm}`,
              `${speechSubject}: urgent irrigation, ${compactNorm}`
            );
          } else {
            pushBoth(
              `${displaySubject}: urgent irrigation needed, moisture below threshold.`,
              `${speechSubject}: urgent irrigation needed, moisture below threshold.`
            );
          }
          break;
        }
        case 'overwet': {
          pushBoth(
            `${displaySubject}: excess moisture, hold off on irrigation.`,
            `${speechSubject}: excess moisture, hold off on irrigation.`
          );
          break;
        }
        case 'prepare': {
          if (whenLabel) {
            pushBoth(
              `${displaySubject}: approaching threshold, irrigation ${whenLabel.toLowerCase()}.`,
              `${speechSubject}: approaching threshold, irrigation ${whenLabel.toLowerCase()}.`
            );
          } else {
            pushBoth(
              `${displaySubject}: approaching threshold, prepare irrigation.`,
              `${speechSubject}: approaching threshold, prepare irrigation.`
            );
          }
          break;
        }
        case 'no_irrigation':
        default: {
          if (snapshot.decision.isFrozenSoil) {
            pushBoth(
              `${displaySubject}: frozen soil (≤ 0 °C), irrigation suspended.`,
              `${speechSubject}: frozen soil, irrigation suspended.`
            );
          } else if (snapshot.decision.isDormancy) {
            pushBoth(
              `${displaySubject}: winter dormancy, no irrigation needed.`,
              `${speechSubject}: winter dormancy, no irrigation needed.`
            );
          } else if (whenLabel && !isUndetermined) {
            pushBoth(
              `${displaySubject}: moisture optimal, next irrigation ${whenLabel.toLowerCase()}.`,
              `${speechSubject}: moisture optimal, next irrigation ${whenLabel.toLowerCase()}.`
            );
          } else {
            pushBoth(
              `${displaySubject}: moisture optimal, no irrigation needed.`,
              `${speechSubject}: moisture optimal, no irrigation needed.`
            );
          }
          break;
        }
      }

      if (shouldEmitInlineBattery && batteryWarning === 'critical' && snapshot.battery.percent !== null) {
        pushBoth(`Critically low battery: ${snapshot.battery.percent}%.`);
      }
    }

    if (normalizedReliabilityWarning) {
      displaySentences.push(normalizedReliabilityWarning);
      if (!options?.suppressReliabilityInSpeech) {
        speechSentences.push(normalizedReliabilityWarning);
      }
    }

    const displayText = displaySentences.join(' ');
    return {
      sensorKey: snapshot.sensorKey,
      title: snapshot.title,
      sensorSubtitle: snapshot.sensorSubtitle,
      cropName: snapshot.cropName,
      stageName: snapshot.stageName,
      decisionCode: snapshot.decision.code,
      statusLabel,
      priorityRank,
      isAgronomic: snapshot.isAgronomic,
      batteryWarning,
      batteryPercent: snapshot.battery.percent,
      reliabilityWarning: normalizedReliabilityWarning,
      displayText,
      speechText: formatTextForSpeech(speechSentences.join(' '), lang),
    };
  }

  // 3. Active valid station: DETAILED MODE (concise agronomist briefing, clean display vs speech, dash-free)
  const awPercent = snapshot.evaluation.awPercent;
  const relIndex = snapshot.evaluation.index;
  const detailedNorm = buildNormPhrase(
    snapshot.irrigationRecommendation,
    snapshot.matchingSector,
    snapshot.isAgronomic,
    snapshot.evaluation.calibrationVerified,
    lang,
    false
  );
  const trendSentence = buildTrendSentence(snapshot.trend, lang);

  if (lang === 'ua') {
    const displayContextParts: string[] = [];
    const speechContextParts: string[] = [];

    if (snapshot.stageName) {
      const stagePrefix = snapshot.isNurseryMode ? 'розсада, фаза:' : 'фаза:';
      const daySuffix =
        typeof snapshot.daysSincePlanting === 'number' && snapshot.daysSincePlanting > 0
          ? `, ${snapshot.daysSincePlanting}-й день вегетації`
          : '';
      const stageText = `${stagePrefix} ${snapshot.stageName.toLowerCase()}${daySuffix}`;
      displayContextParts.push(stageText);
      speechContextParts.push(stageText);
    }
    if (snapshot.soilName) {
      const soilPhrase = `ґрунт: ${snapshot.soilName.toLowerCase()}`;
      displayContextParts.push(soilPhrase);
      speechContextParts.push(soilPhrase);
    }
    if (!snapshot.isAgronomic) {
      displayContextParts.push(`відносний режим (${snapshot.sensorModel})`);
      speechContextParts.push('відносний режим');
    }

    displaySentences.push(
      displayContextParts.length > 0
        ? `${displaySubject} (${snapshot.sensorSubtitle}): ${displayContextParts.join(', ')}.`
        : `${displaySubject} (${snapshot.sensorSubtitle}).`
    );
    speechSentences.push(
      speechContextParts.length > 0
        ? `${speechSubject}: ${speechContextParts.join(', ')}.`
        : `${speechSubject}.`
    );

    if (snapshot.isAgronomic && awPercent !== null) {
      const awRounded = Math.round(awPercent);
      const excessNote =
        snapshot.decision.code === 'overwet'
          ? ', надлишок вологи вище польової вологоємності'
          : '';
      pushBoth(
        `Доступна вода: ${awRounded}% при порозі ${snapshot.preIrrigationThreshold}%${excessNote}.`
      );
    } else if (!snapshot.isAgronomic && relIndex !== null) {
      pushBoth(
        `Відносний індекс вологості: ${Math.round(relIndex)} із 100 при порозі ${snapshot.preIrrigationThreshold}.`
      );
    }

    if (snapshot.soilTempC !== null) {
      pushBoth(`Температура ґрунту: ${formatNum(snapshot.soilTempC, 'ua', 1)} °C.`);
    }
    if (trendSentence) {
      pushBoth(trendSentence);
    }
    if (snapshot.dailyEtcMm !== null) {
      pushBoth(`Добова витрата вологи: ${formatNum(snapshot.dailyEtcMm, 'ua', 1)} мм/д.`);
    }

    if (snapshot.decision.code === 'irrigate_now') {
      if (detailedNorm) {
        pushBoth(`Потрібен терміновий полив. ${detailedNorm}`);
      } else {
        pushBoth('Потрібен терміновий полив.');
      }
    } else if (snapshot.decision.code === 'overwet') {
      pushBoth('Надлишок вологи, полив заборонений до підсихання ґрунту.');
    } else if (snapshot.decision.code === 'prepare') {
      if (whenLabel) {
        pushBoth(`Підготуйте полив: орієнтовно ${whenLabel.toLowerCase()}.`);
      } else {
        pushBoth('Підготуйте полив, даних для точної дати недостатньо.');
      }
      if (detailedNorm) {
        pushBoth(detailedNorm);
      }
    } else {
      if (whenLabel && !isUndetermined) {
        pushBoth(`Полив не потрібен, наступний орієнтовно ${whenLabel.toLowerCase()}.`);
      } else if (!snapshot.isAgronomic) {
        pushBoth('Полив не потрібен. Для прогнозу дати увімкніть агрономічний режим.');
      } else if (snapshot.forecast?.weatherState === 'stale') {
        pushBoth('Полив не потрібен. Оновіть прогноз погоди для визначення дати.');
      } else if (!snapshot.forecast || !snapshot.forecast.weatherForecastAvailable) {
        pushBoth('Полив не потрібен. Недостатньо погодних даних для прогнозу дати.');
      } else {
        pushBoth('Полив не потрібен. Дата наступного поливу не визначена.');
      }
    }

    if (shouldEmitInlineBattery && snapshot.battery.percent !== null) {
      pushBoth(
        batteryWarning === 'critical'
          ? `Критично низький заряд акумулятора: ${snapshot.battery.percent}%, потрібна підзарядка.`
          : `Низький заряд акумулятора: ${snapshot.battery.percent}%.`
      );
    }
  } else {
    const displayContextParts: string[] = [];
    const speechContextParts: string[] = [];

    if (snapshot.stageName) {
      const stagePrefix = snapshot.isNurseryMode ? 'nursery, stage:' : 'stage:';
      const daySuffix =
        typeof snapshot.daysSincePlanting === 'number' && snapshot.daysSincePlanting > 0
          ? `, day ${snapshot.daysSincePlanting}`
          : '';
      const stageText = `${stagePrefix} ${snapshot.stageName}${daySuffix}`;
      displayContextParts.push(stageText);
      speechContextParts.push(stageText);
    }
    if (snapshot.soilName) {
      const soilText = `${snapshot.soilName.toLowerCase()} soil`;
      displayContextParts.push(soilText);
      speechContextParts.push(soilText);
    }
    if (!snapshot.isAgronomic) {
      displayContextParts.push(`relative mode (${snapshot.sensorModel})`);
      speechContextParts.push('relative mode');
    }

    displaySentences.push(
      displayContextParts.length > 0
        ? `${displaySubject} (${snapshot.sensorSubtitle}): ${displayContextParts.join(', ')}.`
        : `${displaySubject} (${snapshot.sensorSubtitle}).`
    );
    speechSentences.push(
      speechContextParts.length > 0
        ? `${speechSubject}: ${speechContextParts.join(', ')}.`
        : `${speechSubject}.`
    );

    if (snapshot.isAgronomic && awPercent !== null) {
      const awRounded = Math.round(awPercent);
      const excessNote =
        snapshot.decision.code === 'overwet' ? ', above field capacity' : '';
      pushBoth(
        `Available water: ${awRounded}%, threshold ${snapshot.preIrrigationThreshold}%${excessNote}.`
      );
    } else if (!snapshot.isAgronomic && relIndex !== null) {
      pushBoth(
        `Relative moisture index: ${Math.round(relIndex)}/100, threshold ${snapshot.preIrrigationThreshold}.`
      );
    }

    if (snapshot.soilTempC !== null) {
      pushBoth(`Soil temperature: ${formatNum(snapshot.soilTempC, 'en', 1)} °C.`);
    }
    if (trendSentence) {
      pushBoth(trendSentence);
    }
    if (snapshot.dailyEtcMm !== null) {
      pushBoth(`Daily water use: ${formatNum(snapshot.dailyEtcMm, 'en', 1)} mm/day.`);
    }

    if (snapshot.decision.code === 'irrigate_now') {
      if (detailedNorm) {
        pushBoth(`Urgent irrigation needed. ${detailedNorm}`);
      } else {
        pushBoth('Urgent irrigation needed.');
      }
    } else if (snapshot.decision.code === 'overwet') {
      pushBoth('Excess moisture, hold off on irrigation until drainage.');
    } else if (snapshot.decision.code === 'prepare') {
      if (whenLabel) {
        pushBoth(`Prepare to irrigate, expected ${whenLabel.toLowerCase()}.`);
      } else {
        pushBoth('Prepare to irrigate, insufficient forecast data for an exact date.');
      }
      if (detailedNorm) {
        pushBoth(detailedNorm);
      }
    } else {
      if (whenLabel && !isUndetermined) {
        pushBoth(`No irrigation needed, next expected ${whenLabel.toLowerCase()}.`);
      } else if (!snapshot.isAgronomic) {
        pushBoth('No irrigation needed. Switch to agronomic mode to forecast the next date.');
      } else if (snapshot.forecast?.weatherState === 'stale') {
        pushBoth('No irrigation needed. Weather data is stale, refresh the forecast.');
      } else if (!snapshot.forecast || !snapshot.forecast.weatherForecastAvailable) {
        pushBoth('No irrigation needed. Insufficient weather data for a date forecast.');
      } else {
        pushBoth('No irrigation needed. Next irrigation date is undetermined.');
      }
    }

    if (shouldEmitInlineBattery && snapshot.battery.percent !== null) {
      pushBoth(
        batteryWarning === 'critical'
          ? `Critically low battery: ${snapshot.battery.percent}%, recharge needed.`
          : `Low battery: ${snapshot.battery.percent}%.`
      );
    }
  }

  if (normalizedReliabilityWarning) {
    displaySentences.push(normalizedReliabilityWarning);
    if (!options?.suppressReliabilityInSpeech) {
      speechSentences.push(normalizedReliabilityWarning);
    }
  }

  const displayText = displaySentences.join(' ');
  return {
    sensorKey: snapshot.sensorKey,
    title: snapshot.title,
    sensorSubtitle: snapshot.sensorSubtitle,
    cropName: snapshot.cropName,
    stageName: snapshot.stageName,
    decisionCode: snapshot.decision.code,
    statusLabel,
    priorityRank,
    isAgronomic: snapshot.isAgronomic,
    batteryWarning,
    batteryPercent: snapshot.battery.percent,
    reliabilityWarning: normalizedReliabilityWarning,
    displayText,
    speechText: formatTextForSpeech(speechSentences.join(' '), lang),
  };
}

function buildFarmSummaryText(
  enterpriseName: string,
  stats: VoiceFarmSummaryStats,
  mode: VoiceReportMode,
  lang: Language,
  technicalDiagnostics?: VoiceTechnicalDiagnosticsReport | null
): string {
  const {
    totalStations,
    urgentCount,
    overwetCount,
    prepareCount,
    optimalCount,
    unavailableCount,
    lowBatteryCount,
  } = stats;

  if (mode === 'technical') {
    const techSummary =
      technicalDiagnostics?.summaryDisplayText ??
      (lang === 'ua'
        ? 'Технічні дані наразі недоступні.'
        : 'Technical diagnostics data is unavailable.');
    return lang === 'ua'
      ? `Технічний звіт «${enterpriseName}». ${techSummary}`
      : `Technical report for ${enterpriseName}. ${techSummary}`;
  }

  if (totalStations === 0) {
    return lang === 'ua'
      ? `«${enterpriseName}»: не підключено жодної станції. Додайте станцію або підключіть Google Таблицю.`
      : `${enterpriseName}: no monitoring stations connected. Add a station or connect a spreadsheet.`;
  }

  const parts: string[] = [];

  const morningCoversBattery = Boolean(
    mode === 'morning' &&
      technicalDiagnostics?.morningFindings.some(
        (f) => f.code === 'station_battery_critical' || f.code === 'station_battery_low'
      )
  );

  if (lang === 'ua') {
    const modePrefix =
      mode === 'morning'
        ? 'Ранковий звіт'
        : mode === 'short'
        ? 'Короткий звіт'
        : 'Детальний агрономічний звіт';
    const stationsPhrase = ukFormatCount(totalStations, 'станція', 'станції', 'станцій');
    parts.push(`${modePrefix} «${enterpriseName}»: ${stationsPhrase}.`);

    if (
      urgentCount === 0 &&
      overwetCount === 0 &&
      prepareCount === 0 &&
      unavailableCount === 0 &&
      optimalCount === totalStations
    ) {
      parts.push('Усі ділянки в оптимальному стані, полив не потрібен.');
    } else if (unavailableCount === totalStations) {
      parts.push('Усі станції без актуальних даних, потрібна перевірка.');
    } else {
      const breakdown: string[] = [];
      if (urgentCount > 0) {
        breakdown.push(
          `${ukFormatCount(urgentCount, 'ділянка потребує', 'ділянки потребують', 'ділянок потребують')} термінового поливу`
        );
      }
      if (overwetCount > 0) {
        breakdown.push(
          `${ukFormatCount(overwetCount, 'ділянка', 'ділянки', 'ділянок')} із надлишком вологи`
        );
      }
      if (prepareCount > 0) {
        breakdown.push(
          `${ukFormatCount(prepareCount, 'ділянка готується', 'ділянки готуються', 'ділянок готуються')} до поливу`
        );
      }
      if (optimalCount > 0) {
        breakdown.push(
          `${ukFormatCount(optimalCount, 'ділянка', 'ділянки', 'ділянок')} у нормі`
        );
      }
      if (unavailableCount > 0) {
        breakdown.push(
          `${ukFormatCount(unavailableCount, 'станція', 'станції', 'станцій')} без даних`
        );
      }
      if (breakdown.length > 0) {
        const joined = breakdown.join(', ');
        parts.push(`${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`);
      }
    }

    if (lowBatteryCount > 0 && !morningCoversBattery) {
      parts.push(
        `Низький заряд акумулятора на ${ukFormatCount(lowBatteryCount, 'станції', 'станціях', 'станціях')}.`
      );
    }

    if (mode === 'morning' && technicalDiagnostics) {
      const importantCount = technicalDiagnostics.morningFindings.length;
      if (importantCount > 0) {
        parts.push(
          `Виявлено ${ukFormatCount(
            importantCount,
            'важливу технічну подію',
            'важливі технічні події',
            'важливих технічних подій'
          )}.`
        );
      } else {
        parts.push('Критичних технічних проблем не виявлено.');
      }
    }
  } else {
    const modePrefix =
      mode === 'morning'
        ? 'Morning report'
        : mode === 'short'
        ? 'Short report'
        : 'Detailed report';
    const stationWord = totalStations === 1 ? 'station' : 'stations';
    parts.push(`${modePrefix} for ${enterpriseName}. Monitoring ${totalStations} ${stationWord}.`);

    if (
      urgentCount === 0 &&
      overwetCount === 0 &&
      prepareCount === 0 &&
      unavailableCount === 0 &&
      optimalCount === totalStations
    ) {
      parts.push('All fields are optimal, no irrigation needed.');
    } else if (unavailableCount === totalStations) {
      parts.push('All stations are offline or need a check.');
    } else {
      const breakdown: string[] = [];
      if (urgentCount > 0) {
        breakdown.push(`${urgentCount} ${urgentCount === 1 ? 'field needs' : 'fields need'} urgent irrigation`);
      }
      if (overwetCount > 0) {
        breakdown.push(`${overwetCount} ${overwetCount === 1 ? 'field has' : 'fields have'} excess moisture`);
      }
      if (prepareCount > 0) {
        breakdown.push(`${prepareCount} ${prepareCount === 1 ? 'field' : 'fields'} approaching threshold`);
      }
      if (optimalCount > 0) {
        breakdown.push(`${optimalCount} ${optimalCount === 1 ? 'field' : 'fields'} optimal`);
      }
      if (unavailableCount > 0) {
        breakdown.push(`${unavailableCount} ${unavailableCount === 1 ? 'station' : 'stations'} offline`);
      }
      if (breakdown.length > 0) {
        const joined = breakdown.join(', ');
        parts.push(`${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`);
      }
    }

    if (lowBatteryCount > 0 && !morningCoversBattery) {
      parts.push(
        `Low battery on ${lowBatteryCount} ${lowBatteryCount === 1 ? 'station' : 'stations'}.`
      );
    }

    if (mode === 'morning' && technicalDiagnostics) {
      const importantCount = technicalDiagnostics.morningFindings.length;
      if (importantCount > 0) {
        parts.push(
          `${importantCount} technical ${
            importantCount === 1 ? 'issue affects' : 'issues affect'
          } data or irrigation.`
        );
      } else {
        parts.push('No critical technical issues detected.');
      }
    }
  }

  return parts.join(' ');
}

export interface GenerateFarmReportParams {
  enterpriseName: string;
  snapshots: VoiceStationSnapshot[];
  mode: VoiceReportMode;
  lang: Language;
  generatedAt?: Date;
  /** Optional intelligent technical diagnostics computed from existing Technical Diagnostics module */
  technicalDiagnostics?: VoiceTechnicalDiagnosticsReport | null;
}

/**
 * Generates the complete farm voice report:
 * - 'short' / 'detailed': Agronomic overview + stations ordered by priority + per-plot reliability warnings
 * - 'morning': Concise farm overview + ONLY important technical issues affecting data reliability/irrigation + priority stations
 * - 'technical': Prioritized technical diagnostics report (Fact / Cause / Action + confirmed recoveries)
 * - Cleanly separates display text (`fullDisplayText` / `displayText`) from spoken text (`fullSpeechText` / `speechText`)
 */
export function generateFarmReport(params: GenerateFarmReportParams): VoiceFarmReport {
  const { snapshots, mode, lang, generatedAt = new Date(), technicalDiagnostics = null } = params;
  const localizedEnterpriseName = sanitizeVoiceTitle(
    getLocalizedEnterpriseName(params.enterpriseName, lang)
  );

  const orderedSnapshots = [...snapshots].sort((a, b) => {
    const pDiff = getVoiceReportPriority(a.decision.code) - getVoiceReportPriority(b.decision.code);
    if (pDiff !== 0) return pDiff;
    return a.originalIndex - b.originalIndex;
  });

  const morningFindings = technicalDiagnostics?.morningFindings ?? [];
  const morningFindingStationIds = new Set(
    morningFindings
      .filter((f) => f.targetType === 'station')
      .map((f) => f.targetId)
  );
  const morningBatteryStationIds = new Set(
    morningFindings
      .filter(
        (f) =>
          f.targetType === 'station' &&
          (f.code === 'station_battery_critical' || f.code === 'station_battery_low')
      )
      .map((f) => f.targetId)
  );

  const reliabilityBySensor = technicalDiagnostics?.stationReliabilityNotes ?? {};
  const allStationReports = orderedSnapshots.map((snap) =>
    generateSensorReport(snap, mode, lang, reliabilityBySensor[snap.sensorKey] ?? null, {
      suppressBatteryWarning: mode === 'morning' && morningBatteryStationIds.has(snap.sensorKey),
      suppressReliabilityInSpeech: mode === 'morning' && morningFindingStationIds.has(snap.sensorKey),
    })
  );

  const stats: VoiceFarmSummaryStats = {
    totalStations: allStationReports.length,
    urgentCount: allStationReports.filter((r) => r.decisionCode === 'irrigate_now').length,
    overwetCount: allStationReports.filter((r) => r.decisionCode === 'overwet').length,
    prepareCount: allStationReports.filter((r) => r.decisionCode === 'prepare').length,
    optimalCount: allStationReports.filter((r) => r.decisionCode === 'no_irrigation').length,
    unavailableCount: allStationReports.filter(
      (r) => r.decisionCode === 'offline' || r.decisionCode === 'sensor_issue'
    ).length,
    lowBatteryCount: allStationReports.filter((r) => r.batteryWarning !== null).length,
  };

  const summaryDisplayText = buildFarmSummaryText(
    localizedEnterpriseName,
    stats,
    mode,
    lang,
    technicalDiagnostics
  );
  const summarySpeechText = formatTextForSpeech(summaryDisplayText, lang);

  if (mode === 'technical') {
    const findings = technicalDiagnostics?.findings ?? [];
    const speechSegments: SpeechSegment[] = [
      { id: 'summary', text: summarySpeechText },
      ...findings.map((finding) => ({
        id: finding.id,
        text: finding.speechText,
      })),
    ];

    const fullDisplayText = [
      summaryDisplayText,
      ...findings.map((finding) => finding.displayText),
    ].join('\n\n');

    const fullSpeechText = speechSegments.map((s) => s.text).join('\n\n');

    return {
      enterpriseName: localizedEnterpriseName,
      mode,
      lang,
      generatedAt,
      stats,
      summaryDisplayText,
      summarySpeechText,
      stationReports: [],
      technicalDiagnostics,
      technicalFindings: findings,
      fullDisplayText,
      fullSpeechText,
      speechSegments,
      audioSegments: lang === 'ua' ? buildTechnicalReportAudioSegments(technicalDiagnostics, orderedSnapshots) : [],
    };
  }

  if (mode === 'morning') {
    const speechSegments: SpeechSegment[] = [
      { id: 'summary', text: summarySpeechText },
      ...morningFindings.map((finding) => ({
        id: finding.id,
        text: finding.speechText,
      })),
      ...allStationReports.map((item) => ({
        id: item.sensorKey,
        text: item.speechText,
      })),
    ];

    const audioSegments: AudioReportSegment[] =
      lang === 'ua'
        ? buildMorningReportAudioSegments(orderedSnapshots, stats, morningFindings)
        : [];

    const fullDisplayText = [
      summaryDisplayText,
      ...morningFindings.map((finding) => finding.displayText),
      ...allStationReports.map((r) => r.displayText),
    ].join('\n\n');

    const fullSpeechText = speechSegments.map((s) => s.text).join('\n\n');

    return {
      enterpriseName: localizedEnterpriseName,
      mode,
      lang,
      generatedAt,
      stats,
      summaryDisplayText,
      summarySpeechText,
      stationReports: allStationReports,
      technicalDiagnostics,
      technicalFindings: morningFindings,
      fullDisplayText,
      fullSpeechText,
      speechSegments,
      audioSegments,
    };
  }

  // Standard Agronomic Report ('short' | 'detailed')
  const speechSegments: SpeechSegment[] = [
    { id: 'summary', text: summarySpeechText },
    ...allStationReports.map((item) => ({
      id: item.sensorKey,
      text: item.speechText,
    })),
  ];

  const audioSegments: AudioReportSegment[] =
    lang === 'ua' ? appendStationReliabilityAudio(buildFarmAudioSegments(orderedSnapshots, stats, mode), reliabilityBySensor) : [];

  const fullDisplayText = [
    summaryDisplayText,
    ...allStationReports.map((r) => r.displayText),
  ].join('\n\n');

  const fullSpeechText = speechSegments.map((s) => s.text).join('\n\n');

  return {
    enterpriseName: localizedEnterpriseName,
    mode,
    lang,
    generatedAt,
    stats,
    summaryDisplayText,
    summarySpeechText,
    stationReports: allStationReports,
    technicalDiagnostics,
    technicalFindings: morningFindings,
    fullDisplayText,
    fullSpeechText,
    speechSegments,
    audioSegments,
  };
}
