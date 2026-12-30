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

function buildTrendSentence(trend: MoistureChangeRateInfo, lang: Language): string | null {
  if (trend.kind === 'unavailable') return null;

  if (lang === 'ua') {
    switch (trend.kind) {
      case 'rising_fast':
        return 'Зафіксовано помітне підвищення вологості ґрунту.';
      case 'falling_fast':
        return 'Вологість ґрунту знижується прискореними темпами.';
      case 'slow':
        return 'Вологість ґрунту змінюється без різких перепадів.';
      default:
        return null;
    }
  }

  switch (trend.kind) {
    case 'rising_fast':
      return 'Soil moisture is rising noticeably after irrigation or rainfall.';
    case 'falling_fast':
      return 'Soil moisture is declining rapidly.';
    case 'slow':
      return 'Soil moisture dynamics are steady with no sharp changes.';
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
  const totalVol =
    irrRec.totalVolumeM3 !== null && Number.isFinite(irrRec.totalVolumeM3) && irrRec.totalVolumeM3 > 0
      ? Math.round(irrRec.totalVolumeM3)
      : null;
  const durationStr = formatDurationReadable(irrRec.durationHours, irrRec.durationFormattedUk, lang);
  const isIndicative = Boolean(irrRec.isIndicative || (isAgronomic && calibrationVerified === false));

  if (lang === 'ua') {
    const normWord = isIndicative ? 'орієнтовна норма поливу' : 'рекомендована норма поливу';
    if (compact) {
      const parts = [`${normWord} — ${m3Ha} м³/га`];
      if (durationStr) parts.push(`тривалість близько ${durationStr}`);
      return `${parts.join(', ')}.`;
    }

    const parts: string[] = [`${normWord.charAt(0).toUpperCase()}${normWord.slice(1)} становить ${m3Ha} м³/га`];
    if (totalVol !== null) {
      parts.push(`загальний об’єм на ділянку — ${totalVol} м³`);
    }
    if (durationStr) {
      parts.push(`орієнтовна тривалість поливу — ${durationStr}`);
    }
    let sentence = `${parts.join(', ')}.`;
    if (irrRec.splitApplications > 1 && irrRec.perApplicationM3Ha) {
      sentence += ` Рекомендується розділити полив на ${ukFormatCount(
        irrRec.splitApplications,
        'прийом',
        'прийоми',
        'прийомів'
      )} по ${Math.round(irrRec.perApplicationM3Ha)} м³/га.`;
    }
    return sentence;
  }

  const normLabel = isIndicative ? 'indicative irrigation norm' : 'recommended irrigation norm';
  if (compact) {
    const parts = [`${normLabel} is ${m3Ha} m³/ha`];
    if (durationStr) parts.push(`duration around ${durationStr}`);
    return `${parts.join(', ')}.`;
  }

  const parts: string[] = [`The ${normLabel} is ${m3Ha} m³/ha`];
  if (totalVol !== null) {
    parts.push(`total field volume is ${totalVol} m³`);
  }
  if (durationStr) {
    parts.push(`estimated run time is ${durationStr}`);
  }
  let sentence = `${parts.join(', ')}.`;
  if (irrRec.splitApplications > 1 && irrRec.perApplicationM3Ha) {
    sentence += ` Consider splitting into ${irrRec.splitApplications} applications of ${Math.round(irrRec.perApplicationM3Ha)} m³/ha each.`;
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
    const resolvedTitle =
      customLabel && titleAlreadyMentionsCrop(customLabel, resolvedCropId, cropName)
        ? customLabel
        : primaryTitle;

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
  const normalizedReliabilityWarning = reliabilityWarning?.trim() || null;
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

  // 1. Offline or Sensor Issue — never invent moisture values or treat missing readings as 0
  if (snapshot.decision.code === 'offline' || snapshot.decision.code === 'sensor_issue') {
    if (lang === 'ua') {
      if (snapshot.decision.code === 'offline') {
        pushBoth(
          `${displaySubject}: станція не передає актуальні дані, оцінка вологості тимчасово недоступна.`,
          `${speechSubject}: станція не передає актуальні дані, оцінка вологості тимчасово недоступна.`
        );
        if (!normalizedReliabilityWarning) {
          pushBoth(
            effectiveMode === 'detailed'
              ? `Перевірте зв’язок ${snapshot.sensorSubtitle.toLowerCase()}, живлення станції та передавач.`
              : 'Рекомендується перевірити зв’язок і живлення датчика.'
          );
        }
      } else {
        const isAir = snapshot.evaluation.state === 'AIR';
        const isOutOfRange = snapshot.evaluation.state === 'OUT_OF_RANGE';
        if (isAir) {
          pushBoth(
            `${displaySubject}: датчик показує контакт із повітрям, агрономічна оцінка недоступна.`,
            `${speechSubject}: датчик показує контакт із повітрям, агрономічна оцінка недоступна.`
          );
          pushBoth('Перевірте щільність встановлення сенсора в ґрунті.');
        } else if (isOutOfRange) {
          pushBoth(
            `${displaySubject}: сигнал поза робочим діапазоном датчика, агрономічна оцінка недоступна.`,
            `${speechSubject}: сигнал поза робочим діапазоном датчика, агрономічна оцінка недоступна.`
          );
          pushBoth('Перевірте кабель, роз’єми та калібрування станції.');
        } else {
          pushBoth(
            `${displaySubject}: зафіксовано затримку або збій передавання даних, оцінка вологості недоступна.`,
            `${speechSubject}: зафіксовано затримку або збій передавання даних, оцінка вологості недоступна.`
          );
          pushBoth('Рекомендується перевірити станцію.');
        }
      }
      if (shouldEmitInlineBattery && snapshot.battery.percent !== null) {
        pushBoth(
          batteryWarning === 'critical'
            ? `Критично низький заряд акумулятора — ${snapshot.battery.percent}%.`
            : `Низький заряд акумулятора — ${snapshot.battery.percent}%.`
        );
      }
    } else {
      if (snapshot.decision.code === 'offline') {
        pushBoth(
          `${displaySubject}: the station is offline, so moisture assessment is unavailable.`,
          `${speechSubject}: the station is offline, so moisture assessment is unavailable.`
        );
        if (!normalizedReliabilityWarning) {
          pushBoth(
            effectiveMode === 'detailed'
              ? `Check connectivity, power supply, and transmitter status for ${snapshot.sensorSubtitle}.`
              : 'Please check station connectivity and power.'
          );
        }
      } else {
        const isAir = snapshot.evaluation.state === 'AIR';
        if (isAir) {
          pushBoth(
            `${displaySubject}: the sensor reports air contact; agronomic assessment is unavailable.`,
            `${speechSubject}: the sensor reports air contact; agronomic assessment is unavailable.`
          );
          pushBoth('Check that the probe is firmly seated in the soil.');
        } else {
          pushBoth(
            `${displaySubject}: a sensor anomaly or signal delay was detected; assessment is unavailable.`,
            `${speechSubject}: a sensor anomaly or signal delay was detected; assessment is unavailable.`
          );
          pushBoth('Please inspect the station.');
        }
      }
      if (shouldEmitInlineBattery && snapshot.battery.percent !== null) {
        pushBoth(
          batteryWarning === 'critical'
            ? `Battery is critically low at ${snapshot.battery.percent}%.`
            : `Battery charge is low at ${snapshot.battery.percent}%.`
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

  // 2. Active valid station: SHORT / MORNING MODE (concise, non-repetitive, no number overload)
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
              `${displaySubject}: потрібен терміновий полив, ${compactNorm}`,
              `${speechSubject}: потрібен терміновий полив, ${compactNorm}`
            );
          } else {
            pushBoth(
              `${displaySubject}: потрібен терміновий полив — вологість нижче передполивного порогу.`,
              `${speechSubject}: потрібен терміновий полив, вологість опустилася нижче передполивного порогу.`
            );
          }
          break;
        }
        case 'overwet': {
          pushBoth(
            `${displaySubject}: зафіксовано надлишок вологи, полив наразі не потрібен.`,
            `${speechSubject}: зафіксовано надлишок вологи, утримайтеся від поливу до підсихання ґрунту.`
          );
          break;
        }
        case 'prepare': {
          if (whenLabel) {
            pushBoth(
              `${displaySubject}: вологість наближається до порогу, орієнтовний полив — ${whenLabel.toLowerCase()}.`,
              `${speechSubject}: вологість наближається до порогу, орієнтовний полив ${whenLabel.toLowerCase()}.`
            );
          } else {
            pushBoth(
              `${displaySubject}: вологість наближається до порогу — підготуйте систему зрошення.`,
              `${speechSubject}: вологість наближається до порогу, підготуйте систему зрошення.`
            );
          }
          break;
        }
        case 'no_irrigation':
        default: {
          if (whenLabel && !isUndetermined) {
            pushBoth(
              `${displaySubject}: вологість у нормі, полив не потрібен. Наступний полив орієнтовно ${whenLabel.toLowerCase()}.`,
              `${speechSubject}: вологість у нормі, полив не потрібен. Наступний полив орієнтовно ${whenLabel.toLowerCase()}.`
            );
          } else {
            pushBoth(
              `${displaySubject}: вологість у межах норми, полив наразі не потрібен.`,
              `${speechSubject}: вологість у межах норми, полив наразі не потрібен.`
            );
          }
          break;
        }
      }

      if (shouldEmitInlineBattery && batteryWarning === 'critical' && snapshot.battery.percent !== null) {
        pushBoth(`Критично низький заряд акумулятора — ${snapshot.battery.percent}%.`);
      }
    } else {
      switch (snapshot.decision.code) {
        case 'irrigate_now': {
          if (compactNorm) {
            pushBoth(
              `${displaySubject}: urgent irrigation needed; ${compactNorm}`,
              `${speechSubject}: urgent irrigation needed, ${compactNorm}`
            );
          } else {
            pushBoth(
              `${displaySubject}: urgent irrigation needed — moisture is below the pre-irrigation threshold.`,
              `${speechSubject}: urgent irrigation needed, moisture is below the pre-irrigation threshold.`
            );
          }
          break;
        }
        case 'overwet': {
          pushBoth(
            `${displaySubject}: excess moisture detected — hold off on irrigation.`,
            `${speechSubject}: excess moisture detected, hold off on irrigation.`
          );
          break;
        }
        case 'prepare': {
          if (whenLabel) {
            pushBoth(
              `${displaySubject}: moisture is approaching the threshold; irrigation expected ${whenLabel.toLowerCase()}.`,
              `${speechSubject}: moisture is approaching the threshold, irrigation expected ${whenLabel.toLowerCase()}.`
            );
          } else {
            pushBoth(
              `${displaySubject}: moisture is approaching the threshold — prepare your irrigation system.`,
              `${speechSubject}: moisture is approaching the threshold, prepare your irrigation system.`
            );
          }
          break;
        }
        case 'no_irrigation':
        default: {
          if (whenLabel && !isUndetermined) {
            pushBoth(
              `${displaySubject}: moisture is optimal, no irrigation needed. Next irrigation: ${whenLabel.toLowerCase()}.`,
              `${speechSubject}: moisture is optimal, no irrigation needed. Next irrigation ${whenLabel.toLowerCase()}.`
            );
          } else {
            pushBoth(
              `${displaySubject}: soil moisture is optimal, no irrigation needed.`,
              `${speechSubject}: soil moisture is optimal, no irrigation needed.`
            );
          }
          break;
        }
      }

      if (shouldEmitInlineBattery && batteryWarning === 'critical' && snapshot.battery.percent !== null) {
        pushBoth(`Battery is critically low at ${snapshot.battery.percent}%.`);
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

  // 3. Active valid station: DETAILED MODE (full agronomist briefing, clean display vs speech)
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
      const stagePrefix = snapshot.isNurseryMode ? 'розсада, фаза' : 'фаза розвитку';
      const daySuffix =
        typeof snapshot.daysSincePlanting === 'number' && snapshot.daysSincePlanting > 0
          ? `, ${snapshot.daysSincePlanting}-й день вегетації`
          : '';
      const stageText = `${stagePrefix} — ${snapshot.stageName.toLowerCase()}${daySuffix}`;
      displayContextParts.push(stageText);
      speechContextParts.push(stageText);
    }
    if (snapshot.soilName) {
      const soilPhrase = `тип ґрунту — ${snapshot.soilName.toLowerCase()}`;
      displayContextParts.push(soilPhrase);
      speechContextParts.push(soilPhrase);
    }
    if (!snapshot.isAgronomic) {
      displayContextParts.push(`відносний режим (${snapshot.sensorModel})`);
      speechContextParts.push('відносний режим вимірювання');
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

    // Primary moisture metric (strictly AW% in agronomic mode, index in relative mode)
    if (snapshot.isAgronomic && awPercent !== null) {
      const awRounded = Math.round(awPercent);
      const excessNote =
        snapshot.decision.code === 'overwet'
          ? ' — вище польової вологоємності, є надлишок вологи'
          : '';
      pushBoth(
        `Доступна вода становить ${awRounded}% при передполивному порозі ${snapshot.preIrrigationThreshold}%${excessNote}.`
      );
    } else if (!snapshot.isAgronomic && relIndex !== null) {
      pushBoth(
        `Відносний індекс вологості становить ${Math.round(relIndex)} із 100 при порозі поливу ${snapshot.preIrrigationThreshold}.`
      );
    }

    // Soil temperature & moisture dynamics
    if (snapshot.soilTempC !== null) {
      pushBoth(`Температура ґрунту — ${formatNum(snapshot.soilTempC, 'ua', 1)} °C.`);
    }
    if (trendSentence) {
      pushBoth(trendSentence);
    }
    if (snapshot.dailyEtcMm !== null) {
      pushBoth(
        `Добова витрата вологи культурою становить ${formatNum(snapshot.dailyEtcMm, 'ua', 1)} мм/д.`
      );
    }

    // Forecast & action recommendation (concise, no redundant filler)
    if (snapshot.decision.code === 'irrigate_now') {
      if (detailedNorm) {
        pushBoth(`Потрібен терміновий полив. ${detailedNorm}`);
      } else {
        pushBoth('Потрібен терміновий полив до відновлення оптимального запасу вологи.');
      }
    } else if (snapshot.decision.code === 'overwet') {
      pushBoth('У кореневій зоні надлишок вологи — полив наразі заборонений до природного підсихання ґрунту.');
    } else if (snapshot.decision.code === 'prepare') {
      if (whenLabel) {
        pushBoth(`Підготуйтеся до поливу: прогноз досягнення порогу — ${whenLabel.toLowerCase()}.`);
      } else {
        pushBoth('Підготуйтеся до поливу: для точної дати наразі недостатньо прогнозних даних.');
      }
      if (detailedNorm) {
        pushBoth(detailedNorm);
      }
    } else {
      if (whenLabel && !isUndetermined) {
        pushBoth(`Запас вологи оптимальний, полив не потрібен. Орієнтовний наступний полив — ${whenLabel.toLowerCase()}.`);
      } else if (!snapshot.isAgronomic) {
        pushBoth('Вологість у нормі, полив не потрібен. Для прогнозу дати увімкніть агрономічний режим.');
      } else if (snapshot.forecast?.weatherState === 'stale') {
        pushBoth('Запас вологи оптимальний, полив не потрібен. Погодні дані застаріли — оновіть прогноз для визначення дати.');
      } else if (!snapshot.forecast || !snapshot.forecast.weatherForecastAvailable) {
        pushBoth('Запас вологи оптимальний, полив не потрібен. Недостатньо погодних даних для прогнозу дати наступного поливу.');
      } else {
        pushBoth('Запас вологи оптимальний, полив не потрібен. Дата наступного поливу за поточним прогнозом ще не визначена.');
      }
    }

    if (shouldEmitInlineBattery && snapshot.battery.percent !== null) {
      pushBoth(
        batteryWarning === 'critical'
          ? `Критично низький заряд акумулятора — ${snapshot.battery.percent}%, потрібна термінова підзарядка.`
          : `Низький заряд акумулятора — ${snapshot.battery.percent}%.`
      );
    }
  } else {
    const displayContextParts: string[] = [];
    const speechContextParts: string[] = [];

    if (snapshot.stageName) {
      const stagePrefix = snapshot.isNurseryMode ? 'seedling nursery, stage' : 'growth stage';
      const daySuffix =
        typeof snapshot.daysSincePlanting === 'number' && snapshot.daysSincePlanting > 0
          ? `, day ${snapshot.daysSincePlanting}`
          : '';
      const stageText = `${stagePrefix}: ${snapshot.stageName}${daySuffix}`;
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
      speechContextParts.push('relative measurement mode');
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
        snapshot.decision.code === 'overwet' ? ' — above field capacity with excess water' : '';
      pushBoth(
        `Available water is ${awRounded}% against a pre-irrigation threshold of ${snapshot.preIrrigationThreshold}%${excessNote}.`
      );
    } else if (!snapshot.isAgronomic && relIndex !== null) {
      pushBoth(
        `Relative moisture index is ${Math.round(relIndex)} out of 100 with a threshold of ${snapshot.preIrrigationThreshold}.`
      );
    }

    if (snapshot.soilTempC !== null) {
      pushBoth(`Soil temperature is ${formatNum(snapshot.soilTempC, 'en', 1)} °C.`);
    }
    if (trendSentence) {
      pushBoth(trendSentence);
    }
    if (snapshot.dailyEtcMm !== null) {
      pushBoth(`Daily crop water use is ${formatNum(snapshot.dailyEtcMm, 'en', 1)} mm/day.`);
    }

    if (snapshot.decision.code === 'irrigate_now') {
      if (detailedNorm) {
        pushBoth(`Urgent irrigation is needed. ${detailedNorm}`);
      } else {
        pushBoth('Urgent irrigation is needed to restore optimal root-zone moisture.');
      }
    } else if (snapshot.decision.code === 'overwet') {
      pushBoth('Excess moisture in the root zone — hold off on irrigation until excess water drains.');
    } else if (snapshot.decision.code === 'prepare') {
      if (whenLabel) {
        pushBoth(`Prepare to irrigate: projected threshold timing is ${whenLabel.toLowerCase()}.`);
      } else {
        pushBoth('Prepare to irrigate: insufficient forecast data for an exact date.');
      }
      if (detailedNorm) {
        pushBoth(detailedNorm);
      }
    } else {
      if (whenLabel && !isUndetermined) {
        pushBoth(`Optimal moisture reserve, no irrigation needed. Next irrigation: ${whenLabel.toLowerCase()}.`);
      } else if (!snapshot.isAgronomic) {
        pushBoth('Moisture is optimal, no irrigation needed. Switch to agronomic mode to forecast the next date.');
      } else if (snapshot.forecast?.weatherState === 'stale') {
        pushBoth('Moisture is optimal, no irrigation needed. Weather data is stale — refresh the forecast.');
      } else if (!snapshot.forecast || !snapshot.forecast.weatherForecastAvailable) {
        pushBoth('Moisture is optimal, no irrigation needed. Insufficient weather data to predict the next date.');
      } else {
        pushBoth('Moisture is optimal, no irrigation needed. Next irrigation date is currently undetermined.');
      }
    }

    if (shouldEmitInlineBattery && snapshot.battery.percent !== null) {
      pushBoth(
        batteryWarning === 'critical'
          ? `Station battery is critically low at ${snapshot.battery.percent}% and needs immediate recharging.`
          : `Station battery is low at ${snapshot.battery.percent}%.`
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
        ? 'Технічні діагностичні дані наразі недоступні.'
        : 'Technical diagnostics data is currently unavailable.');
    return lang === 'ua'
      ? `Технічний звіт про стан господарства «${enterpriseName}». ${techSummary}`
      : `Technical diagnostics report for ${enterpriseName}. ${techSummary}`;
  }

  if (totalStations === 0) {
    return lang === 'ua'
      ? `Господарство «${enterpriseName}». Наразі не підключено жодної станції моніторингу вологості ґрунту. Додайте станцію або підключіть Google Таблицю, щоб отримати агрономічний звіт.`
      : `Farm "${enterpriseName}". No soil moisture monitoring stations are currently connected. Add a station or connect a spreadsheet to generate an agronomic report.`;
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
        ? 'Короткий агрономічний звіт'
        : 'Детальний агрономічний звіт';
    const stationsPhrase = ukFormatCount(totalStations, 'станція', 'станції', 'станцій');
    parts.push(`${modePrefix} про стан господарства «${enterpriseName}». У системі ${stationsPhrase}.`);

    if (
      urgentCount === 0 &&
      overwetCount === 0 &&
      prepareCount === 0 &&
      unavailableCount === 0 &&
      optimalCount === totalStations
    ) {
      parts.push('Усі ділянки перебувають в оптимальному стані, терміновий полив наразі не потрібен.');
    } else if (unavailableCount === totalStations) {
      parts.push('Усі станції наразі без актуальних даних або потребують технічної перевірки.');
    } else {
      const breakdown: string[] = [];
      if (urgentCount > 0) {
        breakdown.push(
          `${ukFormatCount(urgentCount, 'ділянка потребує', 'ділянки потребують', 'ділянок потребують')} термінового поливу`
        );
      }
      if (overwetCount > 0) {
        breakdown.push(
          `${ukFormatCount(overwetCount, 'ділянка має', 'ділянки мають', 'ділянок мають')} надлишок вологи`
        );
      }
      if (prepareCount > 0) {
        breakdown.push(
          `${ukFormatCount(prepareCount, 'ділянка готується', 'ділянки готуються', 'ділянок готуються')} до поливу`
        );
      }
      if (optimalCount > 0) {
        breakdown.push(
          `${ukFormatCount(optimalCount, 'ділянка', 'ділянки', 'ділянок')} в оптимальному стані`
        );
      }
      if (unavailableCount > 0) {
        breakdown.push(
          `${ukFormatCount(unavailableCount, 'станція', 'станції', 'станцій')} без актуальних даних`
        );
      }
      if (breakdown.length > 0) {
        const joined = breakdown.join(', ');
        parts.push(`${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`);
      }
    }

    if (lowBatteryCount > 0 && !morningCoversBattery) {
      parts.push(
        `Зверніть увагу: на ${ukFormatCount(lowBatteryCount, 'станції', 'станціях', 'станціях')} зафіксовано низький заряд акумулятора.`
      );
    }

    if (mode === 'morning' && technicalDiagnostics) {
      const importantCount = technicalDiagnostics.morningFindings.length;
      if (importantCount > 0) {
        parts.push(
          `Зафіксовано ${ukFormatCount(
            importantCount,
            'технічну подію, що впливає',
            'технічні події, що впливають',
            'технічних подій, що впливають'
          )} на достовірність даних або планування поливу.`
        );
      } else {
        parts.push(
          'Технічних проблем, які обмежують достовірність даних чи планування поливу, не виявлено.'
        );
      }
    }
  } else {
    const modePrefix =
      mode === 'morning'
        ? 'Morning briefing'
        : mode === 'short'
        ? 'Short agronomic briefing'
        : 'Detailed agronomic report';
    const stationWord = totalStations === 1 ? 'station' : 'stations';
    parts.push(`${modePrefix} for ${enterpriseName}. Monitoring ${totalStations} ${stationWord}.`);

    if (
      urgentCount === 0 &&
      overwetCount === 0 &&
      prepareCount === 0 &&
      unavailableCount === 0 &&
      optimalCount === totalStations
    ) {
      parts.push('All fields are in optimal moisture condition, and no irrigation is needed right now.');
    } else if (unavailableCount === totalStations) {
      parts.push('All stations currently have unavailable readings or require a technical check.');
    } else {
      const breakdown: string[] = [];
      if (urgentCount > 0) {
        breakdown.push(`${urgentCount} ${urgentCount === 1 ? 'field needs' : 'fields need'} urgent irrigation`);
      }
      if (overwetCount > 0) {
        breakdown.push(`${overwetCount} ${overwetCount === 1 ? 'field has' : 'fields have'} excess moisture`);
      }
      if (prepareCount > 0) {
        breakdown.push(`${prepareCount} ${prepareCount === 1 ? 'field should' : 'fields should'} prepare for irrigation`);
      }
      if (optimalCount > 0) {
        breakdown.push(`${optimalCount} ${optimalCount === 1 ? 'field is' : 'fields are'} optimal`);
      }
      if (unavailableCount > 0) {
        breakdown.push(`${unavailableCount} ${unavailableCount === 1 ? 'station is' : 'stations are'} offline or reporting issues`);
      }
      if (breakdown.length > 0) {
        const joined = breakdown.join(', ');
        parts.push(`${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`);
      }
    }

    if (lowBatteryCount > 0 && !morningCoversBattery) {
      parts.push(
        `Note: ${lowBatteryCount} ${lowBatteryCount === 1 ? 'station has' : 'stations have'} a low battery.`
      );
    }

    if (mode === 'morning' && technicalDiagnostics) {
      const importantCount = technicalDiagnostics.morningFindings.length;
      if (importantCount > 0) {
        parts.push(
          `Technical reliability notice: ${importantCount} important ${
            importantCount === 1 ? 'issue affects' : 'issues affect'
          } data reliability or irrigation planning.`
        );
      } else {
        parts.push(
          'No technical issues affecting data reliability or irrigation planning were detected within available data.'
        );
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
  const localizedEnterpriseName = getLocalizedEnterpriseName(params.enterpriseName, lang);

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
