import type { TechnicalDiagnosticFinding, VoiceTechnicalDiagnosticsReport } from './voiceTechnicalDiagnostics';
import type { IrrigationForecastResult, IrrigationRecommendationResult, SectorIrrigationSummary } from '../types';
import type { VoiceFarmSummaryStats, VoiceReportMode, VoiceStationSnapshot } from './voiceAgronomistReport';
import { ukPlural } from './speechController';
import {
  UK_AUDIO_PHRASE_BY_ID,
  resolveCropPhraseId,
  resolveGrowthStagePhraseId,
  resolveSoilPhraseId,
} from './ukAudioManifest';

export type UkNumberGender = 'masc' | 'fem' | 'fem_acc';

export type UkUnitKind =
  | 'station'
  | 'percent'
  | 'degree'
  | 'm3_ha'
  | 'm3'
  | 'mm_day'
  | 'mm'
  | 'hour'
  | 'hour_acc'
  | 'minute'
  | 'day';

export type AudioSequenceItem =
  | { type: 'phrase'; phraseId: string }
  | { type: 'pause'; ms: number };

export interface AudioReportSegment {
  /** Matches UI highlight target ('summary' or sensorKey) */
  id: string;
  items: AudioSequenceItem[];
}

const PAUSE_CLAUSE_MS = 180;
const PAUSE_SENTENCE_MS = 320;
const PAUSE_SECTION_MS = 480;

function pushPhrase(items: AudioSequenceItem[], phraseId: string | null | undefined): void {
  if (!phraseId) return;
  if (!UK_AUDIO_PHRASE_BY_ID.has(phraseId)) return;
  items.push({ type: 'phrase', phraseId });
}

// Prefer a complete recorded sentence; retain the original compositional speech
// when a value or crop is outside the natural phrase catalog.
function pushNaturalOrFallback(items: AudioSequenceItem[], naturalId: string, fallback: string[]): void {
  if (UK_AUDIO_PHRASE_BY_ID.has(naturalId)) {
    pushPhrase(items, naturalId);
  } else {
    pushPhrases(items, fallback);
  }
}

function appendStationNumber(items: AudioSequenceItem[], stationNumber: number): void {
  pushNaturalOrFallback(items, `natural_station_${stationNumber}`, [
    'common_station_number', ...integerToUkPhraseIds(stationNumber, 'masc')
  ]);
}

function pushPhrases(items: AudioSequenceItem[], phraseIds: ReadonlyArray<string>): void {
  for (const id of phraseIds) {
    pushPhrase(items, id);
  }
}

function pushPause(items: AudioSequenceItem[], ms: number): void {
  if (ms <= 0 || items.length === 0) return;
  const last = items[items.length - 1];
  if (last.type === 'pause') {
    last.ms = Math.max(last.ms, ms);
    return;
  }
  items.push({ type: 'pause', ms });
}

/**
 * Converts an integer into a sequence of Ukrainian audio phrase IDs with proper
 * grammatical gender agreement (masculine, feminine nominative, feminine accusative).
 *
 * Examples:
 * - 78, 'masc' -> ['num_78'] ("сімдесят вісім")
 * - 2, 'fem'   -> ['num_2_fem'] ("дві")
 * - 21, 'fem'  -> ['num_20', 'num_1_fem'] ("двадцять одна")
 * - 125, 'masc'-> ['num_100', 'num_25'] ("сто двадцять п'ять")
 * - 1450, 'masc'-> ['num_1000_one', 'num_400', 'num_50'] ("тисяча чотириста п'ятдесят")
 */
export function integerToUkPhraseIds(
  rawValue: number,
  gender: UkNumberGender = 'masc'
): string[] {
  if (!Number.isFinite(rawValue)) return ['num_0'];

  const rounded = Math.round(rawValue);
  if (rounded < 0) {
    return ['num_minus', ...integerToUkPhraseIds(Math.abs(rounded), gender)];
  }

  const n = Math.min(999999, rounded);

  if (n >= 1000) {
    const thousands = Math.floor(n / 1000);
    const remainder = n % 1000;
    const out: string[] = [];

    if (thousands === 1) {
      out.push('num_1000_one');
    } else {
      out.push(...integerToUkPhraseIds(thousands, 'fem'));
      out.push(ukPlural(thousands, 'num_1000_one', 'num_1000_few', 'num_1000_many'));
    }

    if (remainder > 0) {
      out.push(...integerToUkPhraseIds(remainder, gender));
    }
    return out;
  }

  if (n > 100) {
    const hundreds = Math.floor(n / 100) * 100;
    const remainder = n % 100;
    const out = [`num_${hundreds}`];
    if (remainder > 0) {
      out.push(...integerToUkPhraseIds(remainder, gender));
    }
    return out;
  }

  // n is in 0..100
  if (gender === 'masc') {
    return [`num_${n}`];
  }

  if (n === 1) {
    return [gender === 'fem_acc' ? 'num_1_fem_acc' : 'num_1_fem'];
  }
  if (n === 2) {
    return ['num_2_fem'];
  }
  if (n >= 21 && n <= 99) {
    const ones = n % 10;
    if (ones === 1 || ones === 2) {
      const tens = Math.floor(n / 10) * 10;
      const onesId =
        ones === 1
          ? gender === 'fem_acc'
            ? 'num_1_fem_acc'
            : 'num_1_fem'
          : 'num_2_fem';
      return [`num_${tens}`, onesId];
    }
  }

  return [`num_${n}`];
}

/**
 * Converts a decimal number (rounded to 1 decimal place) into Ukrainian audio phrase IDs.
 * Cleanly speaks `.0` values as whole integers (e.g. 20.0 -> "двадцять").
 *
 * Examples:
 * - 19.8 -> ['num_19', 'num_whole_many', 'num_8', 'num_tenth_many'] ("дев'ятнадцять цілих вісім десятих")
 * - 21.4 -> ['num_20', 'num_1_fem', 'num_whole_one', 'num_4', 'num_tenth_few'] ("двадцять одна ціла чотири десяті")
 * - 4.1  -> ['num_4', 'num_whole_few', 'num_1_fem', 'num_tenth_one'] ("чотири цілі одна десята")
 */
export function decimalToUkPhraseIds(
  rawValue: number,
  integerFallbackGender: UkNumberGender = 'masc'
): { phraseIds: string[]; isFractional: boolean } {
  if (!Number.isFinite(rawValue)) {
    return { phraseIds: ['num_0'], isFractional: false };
  }

  const rounded = Math.round(rawValue * 10) / 10;
  const isNegative = rounded < 0;
  const absVal = Math.abs(rounded);
  const intPart = Math.trunc(absVal + 1e-9);
  const tenth = Math.round((absVal - intPart) * 10);

  if (tenth === 0) {
    const prefix = isNegative && intPart > 0 ? ['num_minus'] : [];
    return {
      phraseIds: [...prefix, ...integerToUkPhraseIds(intPart, integerFallbackGender)],
      isFractional: false,
    };
  }

  const out: string[] = [];
  if (isNegative) out.push('num_minus');

  out.push(...integerToUkPhraseIds(intPart, 'fem'));
  out.push(ukPlural(intPart, 'num_whole_one', 'num_whole_few', 'num_whole_many'));

  out.push(...integerToUkPhraseIds(tenth, 'fem'));
  out.push(ukPlural(tenth, 'num_tenth_one', 'num_tenth_few', 'num_tenth_many'));

  return { phraseIds: out, isFractional: true };
}

interface UnitSpec {
  gender: UkNumberGender;
  one: string;
  few: string;
  many: string;
  frac?: string;
}

const UK_UNIT_SPECS: Record<UkUnitKind, UnitSpec> = {
  station: {
    gender: 'fem',
    one: 'unit_station_one',
    few: 'unit_station_few',
    many: 'unit_station_many',
  },
  percent: {
    gender: 'masc',
    one: 'unit_percent_one',
    few: 'unit_percent_few',
    many: 'unit_percent_many',
    frac: 'unit_percent_frac',
  },
  degree: {
    gender: 'masc',
    one: 'unit_degree_one',
    few: 'unit_degree_few',
    many: 'unit_degree_many',
    frac: 'unit_degree_frac',
  },
  m3_ha: {
    gender: 'masc',
    one: 'unit_m3_ha_one',
    few: 'unit_m3_ha_few',
    many: 'unit_m3_ha_many',
    frac: 'unit_m3_ha_frac',
  },
  m3: {
    gender: 'masc',
    one: 'unit_m3_one',
    few: 'unit_m3_few',
    many: 'unit_m3_many',
    frac: 'unit_m3_frac',
  },
  mm_day: {
    gender: 'masc',
    one: 'unit_mm_day_one',
    few: 'unit_mm_day_few',
    many: 'unit_mm_day_many',
    frac: 'unit_mm_day_frac',
  },
  mm: {
    gender: 'masc',
    one: 'unit_mm_one',
    few: 'unit_mm_few',
    many: 'unit_mm_many',
    frac: 'unit_mm_frac',
  },
  hour: {
    gender: 'fem',
    one: 'unit_hour_one',
    few: 'unit_hour_few',
    many: 'unit_hour_many',
  },
  hour_acc: {
    gender: 'fem_acc',
    one: 'unit_hour_one_acc',
    few: 'unit_hour_few',
    many: 'unit_hour_many',
  },
  minute: {
    gender: 'fem',
    one: 'unit_minute_one',
    few: 'unit_minute_few',
    many: 'unit_minute_many',
  },
  day: {
    gender: 'masc',
    one: 'unit_day_one',
    few: 'unit_day_few',
    many: 'unit_day_many',
  },
};

/**
 * Formats a number together with its grammatically declined Ukrainian measurement unit.
 */
export function numberWithUnitToUkPhraseIds(
  value: number,
  unit: UkUnitKind,
  allowDecimal = false
): string[] {
  const spec = UK_UNIT_SPECS[unit];

  if (allowDecimal) {
    const { phraseIds, isFractional } = decimalToUkPhraseIds(value, spec.gender);
    if (isFractional && spec.frac) {
      return [...phraseIds, spec.frac];
    }
    const intVal = Math.round(value);
    const unitId = ukPlural(intVal, spec.one, spec.few, spec.many);
    return [...phraseIds, unitId];
  }

  const intVal = Math.round(value);
  const numIds = integerToUkPhraseIds(intVal, spec.gender);
  const unitId = ukPlural(intVal, spec.one, spec.few, spec.many);
  return [...numIds, unitId];
}

function appendDurationPhrases(items: AudioSequenceItem[], durationHours: number | null): void {
  if (durationHours === null || !Number.isFinite(durationHours) || durationHours <= 0) return;
  const totalMinutes = Math.round(durationHours * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0 && minutes > 0) {
    pushPhrases(items, numberWithUnitToUkPhraseIds(hours, 'hour'));
    pushPhrases(items, numberWithUnitToUkPhraseIds(minutes, 'minute'));
  } else if (hours > 0) {
    pushPhrases(items, numberWithUnitToUkPhraseIds(hours, 'hour'));
  } else if (minutes > 0) {
    pushPhrases(items, numberWithUnitToUkPhraseIds(minutes, 'minute'));
  }
}

function appendNormPhrases(
  items: AudioSequenceItem[],
  irrRec: IrrigationRecommendationResult | null,
  matchingSector: SectorIrrigationSummary | null,
  isAgronomic: boolean,
  calibrationVerified: boolean | undefined,
  compact: boolean
): boolean {
  if (
    !irrRec ||
    irrRec.status === 'unavailable' ||
    irrRec.irrigationM3Ha === null ||
    !Number.isFinite(irrRec.irrigationM3Ha) ||
    irrRec.irrigationM3Ha <= 0 ||
    matchingSector?.configurationConflict
  ) {
    return false;
  }

  const m3Ha = Math.round(irrRec.irrigationM3Ha);
  const isIndicative = Boolean(irrRec.isIndicative || (isAgronomic && calibrationVerified === false));

  pushPhrase(items, isIndicative ? 'rec_norm_indicative' : 'rec_norm_recommended');
  pushPhrases(items, numberWithUnitToUkPhraseIds(m3Ha, 'm3_ha'));
  pushPause(items, PAUSE_SENTENCE_MS);

  if (!compact) {
    if (
      irrRec.totalVolumeM3 !== null &&
      Number.isFinite(irrRec.totalVolumeM3) &&
      irrRec.totalVolumeM3 > 0
    ) {
      pushPhrase(items, 'rec_total_volume');
      pushPhrases(items, numberWithUnitToUkPhraseIds(Math.round(irrRec.totalVolumeM3), 'm3'));
      pushPause(items, PAUSE_SENTENCE_MS);
    }
  }

  if (irrRec.durationHours !== null && Number.isFinite(irrRec.durationHours) && irrRec.durationHours > 0) {
    pushPhrase(items, 'rec_duration');
    appendDurationPhrases(items, irrRec.durationHours);
    pushPause(items, PAUSE_SENTENCE_MS);
  }

  if (!compact && irrRec.splitApplications > 1 && irrRec.perApplicationM3Ha) {
    const splitCount = Math.round(irrRec.splitApplications);
    pushPhrase(items, 'rec_split_prefix');
    pushPhrases(items, integerToUkPhraseIds(splitCount, 'masc'));
    pushPhrase(
      items,
      ukPlural(splitCount, 'rec_split_applications_few', 'rec_split_applications_few', 'rec_split_applications_many')
    );
    pushPhrases(items, numberWithUnitToUkPhraseIds(Math.round(irrRec.perApplicationM3Ha), 'm3_ha'));
    pushPause(items, PAUSE_SENTENCE_MS);
  }

  return true;
}

/** Use the complete recording for 1–30 days; keep the compositional fallback for longer forecasts. */
function appendInDaysPhrases(items: AudioSequenceItem[], days: number): void {
  pushNaturalOrFallback(items, `natural_in_days_${Math.round(days)}`, [
    'common_in_time', ...numberWithUnitToUkPhraseIds(days, 'day'),
  ]);
}

function appendNextIrrigationForecastPhrases(
  items: AudioSequenceItem[],
  snapshot: VoiceStationSnapshot,
  leadPhraseId: 'common_next_irrigation' | 'common_forecast_threshold',
  includeFallbackReasons: boolean
): boolean {
  const forecast: IrrigationForecastResult | null = snapshot.forecast;

  // 1. Direct FAO-56 forecast days
  if (
    snapshot.isAgronomic &&
    forecast &&
    forecast.weatherForecastAvailable &&
    forecast.forecastSource !== 'sensor_dynamics' &&
    forecast.forecastSource !== 'none'
  ) {
    if (forecast.daysUntilIrrigation === 0) {
      pushPhrase(items, leadPhraseId);
      pushPhrase(items, 'common_today');
      return true;
    }
    if (forecast.daysUntilIrrigation === 1) {
      pushPhrase(items, leadPhraseId);
      pushPhrase(items, 'common_tomorrow');
      return true;
    }
    if (forecast.daysUntilIrrigation === 2) {
      pushPhrase(items, leadPhraseId);
      pushPhrase(items, 'common_day_after_tomorrow');
      return true;
    }
    if (typeof forecast.daysUntilIrrigation === 'number' && forecast.daysUntilIrrigation > 2) {
      pushPhrase(items, leadPhraseId);
      appendInDaysPhrases(items, forecast.daysUntilIrrigation);
      return true;
    }
    if (forecast.status === 'rain_expected') {
      pushPhrase(items, 'common_rain_expected');
      return true;
    }
    if (forecast.forecastHorizonEndDate) {
      pushPhrase(items, 'common_beyond_horizon');
      return true;
    }
  }

  // 2. Sensor-dynamics fallback hours (agronomic or relative mode)
  const fallbackHours = snapshot.isAgronomic
    ? forecast?.forecastSource === 'sensor_dynamics'
      ? forecast.fallbackHoursToThreshold ?? null
      : null
    : snapshot.decision.relativeHoursToThreshold;

  if (fallbackHours !== null && Number.isFinite(fallbackHours) && fallbackHours > 0) {
    pushPhrase(items, leadPhraseId);
    pushPhrase(items, 'common_approx');
    if (fallbackHours < 24) {
      pushPhrase(items, 'common_in_time');
      const hrs = Math.max(1, Math.round(fallbackHours));
      pushPhrases(items, numberWithUnitToUkPhraseIds(hrs, 'hour_acc'));
    } else {
      const days = Math.max(1, Math.round(fallbackHours / 24));
      appendInDaysPhrases(items, days);
    }
    return true;
  }

  if (!includeFallbackReasons) return false;

  if (!snapshot.isAgronomic) {
    pushPhrase(items, 'common_forecast_enable_agronomic');
  } else if (forecast?.weatherState === 'stale') {
    pushPhrase(items, 'common_forecast_stale_weather');
  } else if (!forecast || !forecast.weatherForecastAvailable) {
    pushPhrase(items, 'common_forecast_insufficient_weather');
  } else {
    pushPhrase(items, 'common_forecast_undetermined');
  }
  return true;
}

function appendBatteryPhrases(items: AudioSequenceItem[], snapshot: VoiceStationSnapshot, onlyCritical: boolean): void {
  const status = snapshot.battery.status;
  const pct = snapshot.battery.percent;
  if (pct === null || !Number.isFinite(pct)) return;

  if (status === 'critical') {
    pushPhrase(items, 'tech_battery_critical');
    pushPhrases(items, numberWithUnitToUkPhraseIds(Math.round(pct), 'percent'));
    pushPause(items, PAUSE_CLAUSE_MS);
    pushPhrase(items, 'tech_battery_recharge');
    pushPause(items, PAUSE_SENTENCE_MS);
  } else if (!onlyCritical && status === 'low') {
    pushPhrase(items, 'tech_battery_low');
    pushPhrases(items, numberWithUnitToUkPhraseIds(Math.round(pct), 'percent'));
    pushPause(items, PAUSE_SENTENCE_MS);
  }
}

function appendSummaryCategoryCount(
  items: AudioSequenceItem[],
  count: number,
  oneId: string,
  fewId: string,
  manyId: string
): void {
  if (count <= 0) return;
  if (count === 1) {
    pushPhrase(items, oneId);
  } else if (count === 2) {
    const naturalId = oneId.replace(/^common_summary_/, 'natural_summary_').replace(/_1$/, '_2');
    pushNaturalOrFallback(items, naturalId, [...integerToUkPhraseIds(2, 'fem'), fewId]);
  } else {
    pushPhrases(items, integerToUkPhraseIds(count, 'fem'));
    pushPhrase(items, ukPlural(count, oneId.replace(/_1$/, '_one_tail'), fewId, manyId));
  }
  pushPause(items, PAUSE_SENTENCE_MS);
}

/**
 * Generates the Ukrainian audio phrase sequence for the Farm Overview summary block.
 */
export function buildFarmSummaryAudioSegment(
  stats: VoiceFarmSummaryStats,
  mode: VoiceReportMode
): AudioReportSegment {
  const items: AudioSequenceItem[] = [];

  pushPhrase(items, mode === 'morning' ? 'common_intro_morning' : mode === 'short' ? 'common_intro_short' : 'common_intro_detailed');
  pushPause(items, PAUSE_SENTENCE_MS);

  if (stats.totalStations === 0) {
    pushPhrase(items, 'common_no_stations');
    return { id: 'summary', items };
  }

  if (stats.totalStations === 2) {
    pushNaturalOrFallback(items, 'natural_count_stations_2', [
      'common_in_system', ...numberWithUnitToUkPhraseIds(2, 'station')
    ]);
  } else {
    pushPhrase(items, 'common_in_system');
    pushPhrases(items, numberWithUnitToUkPhraseIds(stats.totalStations, 'station'));
  }
  pushPause(items, PAUSE_SENTENCE_MS);

  if (
    stats.urgentCount === 0 &&
    stats.overwetCount === 0 &&
    stats.prepareCount === 0 &&
    stats.unavailableCount === 0 &&
    stats.optimalCount === stats.totalStations
  ) {
    pushPhrase(items, 'common_all_optimal');
    pushPause(items, PAUSE_SENTENCE_MS);
  } else if (stats.unavailableCount === stats.totalStations) {
    pushPhrase(items, 'common_all_unavailable');
    pushPause(items, PAUSE_SENTENCE_MS);
  } else {
    appendSummaryCategoryCount(
      items,
      stats.urgentCount,
      'common_summary_urgent_1',
      'common_summary_urgent_few',
      'common_summary_urgent_many'
    );
    appendSummaryCategoryCount(
      items,
      stats.overwetCount,
      'common_summary_overwet_1',
      'common_summary_overwet_few',
      'common_summary_overwet_many'
    );
    appendSummaryCategoryCount(
      items,
      stats.prepareCount,
      'common_summary_prepare_1',
      'common_summary_prepare_few',
      'common_summary_prepare_many'
    );
    appendSummaryCategoryCount(
      items,
      stats.optimalCount,
      'common_summary_optimal_1',
      'common_summary_optimal_few',
      'common_summary_optimal_many'
    );
    appendSummaryCategoryCount(
      items,
      stats.unavailableCount,
      'common_summary_unavailable_1',
      'common_summary_unavailable_few',
      'common_summary_unavailable_many'
    );
  }

  if (stats.lowBatteryCount === 1) {
    pushPhrase(items, 'tech_summary_low_battery_1');
  } else if (stats.lowBatteryCount > 1) {
    pushPhrase(items, 'tech_summary_low_battery_many');
  }

  pushPause(items, PAUSE_SECTION_MS);
  return { id: 'summary', items };
}

/**
 * Generates the Ukrainian audio phrase sequence for a single monitoring station.
 * Uses station number for arbitrary field names while keeping full plot titles in text mode.
 */
export function buildStationAudioSegment(
  snapshot: VoiceStationSnapshot,
  mode: VoiceReportMode
): AudioReportSegment {
  const items: AudioSequenceItem[] = [];
  const stationNum = snapshot.stationNumber ?? snapshot.originalIndex + 1;

  // Station number announcement: «Станція номер три.»
  appendStationNumber(items, stationNum);
  pushPause(items, PAUSE_SENTENCE_MS);

  // Crop name (if configured)
  const cropPhraseId = resolveCropPhraseId(snapshot.cropId);
  if (cropPhraseId) {
    pushNaturalOrFallback(items, `natural_${cropPhraseId}`, [cropPhraseId]);
    pushPause(items, PAUSE_CLAUSE_MS);
  }

  // 1. Offline or Sensor Issue
  if (snapshot.decision.code === 'offline' || snapshot.decision.code === 'sensor_issue') {
    if (snapshot.decision.code === 'offline') {
      pushPhrase(items, 'tech_offline');
      pushPause(items, PAUSE_SENTENCE_MS);
      pushPhrase(items, 'tech_offline_check');
      pushPause(items, PAUSE_SENTENCE_MS);
    } else if (snapshot.evaluation.state === 'AIR') {
      pushPhrase(items, 'tech_sensor_air');
      pushPause(items, PAUSE_SENTENCE_MS);
    } else if (snapshot.evaluation.state === 'OUT_OF_RANGE') {
      pushPhrase(items, 'tech_sensor_out_of_range');
      pushPause(items, PAUSE_SENTENCE_MS);
    } else {
      pushPhrase(items, 'tech_sensor_delay');
      pushPause(items, PAUSE_SENTENCE_MS);
    }

    appendBatteryPhrases(items, snapshot, false);
    pushPause(items, PAUSE_SECTION_MS);
    return { id: snapshot.sensorKey, items };
  }

  // 2. Active valid station — SHORT / MORNING MODE
  if (mode === 'short' || mode === 'morning') {
    switch (snapshot.decision.code) {
      case 'irrigate_now': {
        pushPhrase(items, 'status_irrigate_now');
        pushPause(items, PAUSE_SENTENCE_MS);
        const hadNorm = appendNormPhrases(
          items,
          snapshot.irrigationRecommendation,
          snapshot.matchingSector,
          snapshot.isAgronomic,
          snapshot.evaluation.calibrationVerified,
          true
        );
        if (!hadNorm) {
          pushPhrase(items, 'rec_irrigate_soon');
          pushPause(items, PAUSE_SENTENCE_MS);
        }
        break;
      }
      case 'overwet': {
        pushPhrase(items, 'status_overwet');
        pushPause(items, PAUSE_SENTENCE_MS);
        pushPhrase(items, 'rec_do_not_irrigate_overwet');
        pushPause(items, PAUSE_SENTENCE_MS);
        break;
      }
      case 'prepare': {
        pushPhrase(items, 'status_prepare');
        pushPause(items, PAUSE_SENTENCE_MS);
        const hadForecast = appendNextIrrigationForecastPhrases(
          items,
          snapshot,
          'common_next_irrigation',
          false
        );
        if (!hadForecast) {
          pushPhrase(items, 'rec_prepare_system');
        }
        pushPause(items, PAUSE_SENTENCE_MS);
        break;
      }
      case 'no_irrigation':
      default: {
        pushPhrase(items, 'status_optimal');
        pushPause(items, PAUSE_SENTENCE_MS);
        if (appendNextIrrigationForecastPhrases(items, snapshot, 'common_next_irrigation', false)) {
          pushPause(items, PAUSE_SENTENCE_MS);
        }
        break;
      }
    }

    appendBatteryPhrases(items, snapshot, true);
    pushPause(items, PAUSE_SECTION_MS);
    return { id: snapshot.sensorKey, items };
  }

  // 3. Active valid station — DETAILED MODE
  // Growth stage
  const stagePhraseId = snapshot.isAgronomic
    ? resolveGrowthStagePhraseId(snapshot.cropId, snapshot.stageId, snapshot.isNurseryMode)
    : null;
  if (stagePhraseId) {
    pushPhrase(items, stagePhraseId);
    pushPause(items, PAUSE_SENTENCE_MS);
  }

  // Soil type (or relative measurement mode)
  if (snapshot.isAgronomic) {
    const soilPhraseId = resolveSoilPhraseId(snapshot.soilId);
    if (soilPhraseId) {
      pushPhrase(items, soilPhraseId);
      pushPause(items, PAUSE_SENTENCE_MS);
    }
  } else {
    pushPhrase(items, 'common_relative_mode');
    pushPause(items, PAUSE_SENTENCE_MS);
  }

  // Available water (AW%) & pre-irrigation threshold (or relative index)
  if (snapshot.isAgronomic && snapshot.evaluation.awPercent !== null) {
    const aw = Math.round(snapshot.evaluation.awPercent);
    pushNaturalOrFallback(items, `natural_aw_${aw}`, [
      'common_aw_is', ...numberWithUnitToUkPhraseIds(aw, 'percent')
    ]);
    pushPause(items, PAUSE_SENTENCE_MS);

    pushPhrase(items, 'common_threshold_is');
    pushPhrases(items, numberWithUnitToUkPhraseIds(snapshot.preIrrigationThreshold, 'percent'));
    pushPause(items, PAUSE_SENTENCE_MS);

    if (snapshot.decision.code === 'overwet') {
      pushPhrase(items, 'status_above_fc');
      pushPause(items, PAUSE_SENTENCE_MS);
    }
  } else if (!snapshot.isAgronomic && snapshot.evaluation.index !== null) {
    pushPhrase(items, 'common_relative_index_is');
    pushPhrases(items, integerToUkPhraseIds(Math.round(snapshot.evaluation.index), 'masc'));
    pushPhrase(items, 'common_from_100');
    pushPause(items, PAUSE_SENTENCE_MS);

    pushPhrase(items, 'common_threshold_is');
    pushPhrases(items, integerToUkPhraseIds(snapshot.preIrrigationThreshold, 'masc'));
    pushPause(items, PAUSE_SENTENCE_MS);
  }

  // Soil temperature
  if (snapshot.soilTempC !== null) {
    const temp = snapshot.soilTempC;
    const tempId = temp < 0 ? `natural_temp_neg_${Math.abs(temp)}` : `natural_temp_${temp}`;
    pushNaturalOrFallback(items, tempId, [
      'common_soil_temp_is', ...numberWithUnitToUkPhraseIds(temp, 'degree', true)
    ]);
    pushPause(items, PAUSE_SENTENCE_MS);
  }

  // Moisture dynamics
  if (snapshot.trend.kind === 'rising_fast') {
    pushPhrase(items, 'trend_rising_fast');
    pushPause(items, PAUSE_SENTENCE_MS);
  } else if (snapshot.trend.kind === 'falling_fast') {
    pushPhrase(items, 'trend_falling_fast');
    pushPause(items, PAUSE_SENTENCE_MS);
  } else if (snapshot.trend.kind === 'slow') {
    pushPhrase(items, 'trend_slow');
    pushPause(items, PAUSE_SENTENCE_MS);
  }

  // Daily crop ETc
  if (snapshot.dailyEtcMm !== null) {
    pushPhrase(items, 'common_daily_etc_is');
    pushPhrases(items, numberWithUnitToUkPhraseIds(snapshot.dailyEtcMm, 'mm_day', true));
    pushPause(items, PAUSE_SENTENCE_MS);
  }

  // Status, forecast & irrigation norm
  switch (snapshot.decision.code) {
    case 'irrigate_now': {
      pushPhrase(items, 'status_irrigate_now');
      pushPause(items, PAUSE_SENTENCE_MS);
      const hadNorm = appendNormPhrases(
        items,
        snapshot.irrigationRecommendation,
        snapshot.matchingSector,
        snapshot.isAgronomic,
        snapshot.evaluation.calibrationVerified,
        false
      );
      if (!hadNorm) {
        pushPhrase(items, 'rec_irrigate_soon');
        pushPause(items, PAUSE_SENTENCE_MS);
      }
      break;
    }
    case 'overwet': {
      pushPhrase(items, 'status_overwet');
      pushPause(items, PAUSE_SENTENCE_MS);
      pushPhrase(items, 'rec_do_not_irrigate_overwet');
      pushPause(items, PAUSE_SENTENCE_MS);
      break;
    }
    case 'prepare': {
      pushPhrase(items, 'status_prepare');
      pushPause(items, PAUSE_SENTENCE_MS);
      appendNextIrrigationForecastPhrases(items, snapshot, 'common_forecast_threshold', true);
      pushPause(items, PAUSE_SENTENCE_MS);
      appendNormPhrases(
        items,
        snapshot.irrigationRecommendation,
        snapshot.matchingSector,
        snapshot.isAgronomic,
        snapshot.evaluation.calibrationVerified,
        false
      );
      break;
    }
    case 'no_irrigation':
    default: {
      pushPhrase(items, 'status_no_irrigation_short');
      pushPause(items, PAUSE_SENTENCE_MS);
      appendNextIrrigationForecastPhrases(items, snapshot, 'common_next_irrigation', true);
      pushPause(items, PAUSE_SENTENCE_MS);
      break;
    }
  }

  // Technical status
  if (snapshot.battery.status === 'critical' || snapshot.battery.status === 'low') {
    appendBatteryPhrases(items, snapshot, false);
  } else {
    pushPhrase(items, 'tech_battery_ok');
    pushPause(items, PAUSE_SENTENCE_MS);
  }

  pushPause(items, PAUSE_SECTION_MS);
  return { id: snapshot.sensorKey, items };
}

/**
 * Generates the complete sequence of Ukrainian audio segments aligned 1:1 with the UI report blocks.
 */
export function buildFarmAudioSegments(
  orderedSnapshots: ReadonlyArray<VoiceStationSnapshot>,
  stats: VoiceFarmSummaryStats,
  mode: VoiceReportMode
): AudioReportSegment[] {
  const segments: AudioReportSegment[] = [
    buildFarmSummaryAudioSegment(stats, mode),
    ...orderedSnapshots.map((snap) => buildStationAudioSegment(snap, mode)),
  ];

  // Append clean closing phrase on the last segment when stations exist
  if (orderedSnapshots.length > 0 && segments.length > 0) {
    const lastSegment = segments[segments.length - 1];
    pushPhrase(lastSegment.items, 'common_report_complete');
  }

  return segments;
}

/**
 * Local technical speech is deliberately a concise paraphrase of the existing
 * finding. Dynamic text, receiver identifiers that cannot be read as numbers,
 * and precise metrics remain in the text report.
 */
export function buildTechnicalFindingAudioSegment(
  finding: TechnicalDiagnosticFinding,
  snapshots: ReadonlyArray<VoiceStationSnapshot>,
): AudioReportSegment {
  const items: AudioSequenceItem[] = [];
  if (finding.targetType === 'station') {
    const station = snapshots.find(s => s.sensorKey === finding.targetId);
    if (station && Number.isSafeInteger(station.stationNumber) && station.stationNumber > 0) {
      appendStationNumber(items, station.stationNumber);
    } else {
      pushPhrase(items, 'tech_target_station_generic');
    }
    pushPause(items, PAUSE_SENTENCE_MS);
  } else if (finding.targetType === 'receiver') {
    const match = /^RX-(\d{1,6})$/i.exec(finding.targetId);
    if (match && Number(match[1]) > 0) {
      pushPhrase(items, 'tech_target_receiver');
      pushPhrases(items, integerToUkPhraseIds(Number(match[1])));
    } else {
      pushPhrase(items, 'tech_target_receiver_generic');
    }
    pushPause(items, PAUSE_SENTENCE_MS);
  }

  const valid = finding.messageIds.length > 0 &&
    finding.messageIds.every(id => UK_AUDIO_PHRASE_BY_ID.has(id));
  if (!valid) {
    // Never silently omit a finding whose speech template is not registered.
    pushPhrase(items, 'tech_details_on_screen');
  } else {
    for (const id of finding.messageIds) {
      pushPhrase(items, id);
      pushPause(items, PAUSE_SENTENCE_MS);
    }
  }
  pushPause(items, PAUSE_SECTION_MS);
  return { id: finding.id, items };
}

export function buildTechnicalReportAudioSegments(
  diagnostics: VoiceTechnicalDiagnosticsReport | null | undefined,
  snapshots: ReadonlyArray<VoiceStationSnapshot>,
): AudioReportSegment[] {
  const items: AudioSequenceItem[] = [];
  pushPhrase(items, 'tech_intro');
  pushPause(items, PAUSE_SENTENCE_MS);
  if (!diagnostics || (!diagnostics.hasDetailedTelemetry && !diagnostics.hasReceiverTelemetry && snapshots.length === 0)) {
    pushPhrase(items, 'tech_no_data');
  } else if (diagnostics.counts.critical > 0 || diagnostics.counts.attention > 0) {
    pushPhrase(items, 'tech_summary_issues');
  } else if (diagnostics.counts.info > 0 || diagnostics.counts.recovery > 0) {
    pushPhrase(items, 'tech_summary_info');
  } else if (!diagnostics.findings.some(f => f.code === 'system_normal')) {
    pushPhrase(items, 'tech_diag_system_normal');
  }
  pushPause(items, PAUSE_SECTION_MS);
  return [
    { id: 'summary', items },
    ...(diagnostics?.findings ?? []).map(f => buildTechnicalFindingAudioSegment(f, snapshots)),
  ];
}

export function buildMorningReportAudioSegments(
  snapshots: ReadonlyArray<VoiceStationSnapshot>,
  stats: VoiceFarmSummaryStats,
  findings: ReadonlyArray<TechnicalDiagnosticFinding>,
): AudioReportSegment[] {
  const [summary, ...stations] = buildFarmAudioSegments(snapshots, stats, 'morning');
  if (findings.length) {
    pushPhrase(summary.items, 'tech_morning_alerts');
    pushPause(summary.items, PAUSE_SECTION_MS);
  }
  return [summary, ...findings.map(f => buildTechnicalFindingAudioSegment(f, snapshots)), ...stations];
}

export function appendStationReliabilityAudio(
  segments: AudioReportSegment[],
  notes: Readonly<Record<string, string>>,
): AudioReportSegment[] {
  return segments.map(segment => {
    if (!notes[segment.id]) return segment;
    const items: AudioSequenceItem[] = [];
    pushPhrase(items, 'tech_reliability_note');
    pushPause(items, PAUSE_SENTENCE_MS);
    return { ...segment, items: [...items, ...segment.items] };
  });
}

/**
 * Collects all unique phrase IDs required to play the given segments.
 */
export function collectUniquePhraseIds(segments: ReadonlyArray<AudioReportSegment>): string[] {
  const unique = new Set<string>();
  for (const segment of segments) {
    for (const item of segment.items) {
      if (item.type === 'phrase') {
        unique.add(item.phraseId);
      }
    }
  }
  return Array.from(unique);
}

/**
 * Renders an audio sequence into its stitched Ukrainian spoken text (useful for diagnostics & tests).
 */
export function renderAudioSequenceToText(items: ReadonlyArray<AudioSequenceItem>): string {
  const parts: string[] = [];
  for (const item of items) {
    if (item.type === 'phrase') {
      const entry = UK_AUDIO_PHRASE_BY_ID.get(item.phraseId);
      if (entry) parts.push(entry.text);
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}
