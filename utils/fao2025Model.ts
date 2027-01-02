import type {
  CultivationType,
  DailyAirTempRecord,
  DailyWeatherForecast,
  HourlyWeatherForecast,
  KcCurveMode,
  MoistureEvaluation,
  SensorCalibration,
  SparklinePoint,
  StageDeterminationMethod,
  WeatherForecastState,
} from '../types';
import type { Language } from '../contexts/LanguageContext';
import {
  computeCumulativeGddThresholds,
  Fao2025CropReference,
  Fao2025GddProfile,
  Fao4StageId,
  getDefaultFao2025ReferenceForCrop,
  getFao2025ReferenceById,
  resolveFao2025GddProfile,
} from '../constants/fao2025Reference';
import {
  computeAutoGrowthStage,
  getCropById,
  getDefaultVegetationDaysForContext,
  parseIsoDateLocal,
} from '../constants/crops';
import { getSoilTypeById } from '../constants/soilTypes';

export type GddReliability =
  | 'reliable'
  | 'partial'
  | 'unavailable'
  | 'greenhouse_no_indoor_temp'
  | 'no_profile'
  | 'not_applicable';

export interface GddAccumulationResult {
  observedGdd: number;
  forecastedGdd: number;
  observedDays: number;
  expectedObservedDays: number;
  missingObservedDays: number;
  completenessPct: number;
  recentAvgDailyGdd: number | null;
  reliability: GddReliability;
  sourceLabelUk: string;
  sourceLabelEn: string;
}

export interface SmoothKcResult {
  kc: number;
  faoStage: Fao4StageId;
  faoStageProgressPct: number;
  driver: 'gdd' | 'calendar';
  referenceId: string | null;
}

export interface ExperimentalFao2025Evaluation {
  enabled: boolean;
  active: boolean;
  cultivationType: CultivationType;
  method: StageDeterminationMethod;
  kcCurveMode: KcCurveMode;
  gddStartDate: string | null;
  reference: Fao2025CropReference | null;
  gddProfile: Fao2025GddProfile | null;
  cumulativeThresholds: {
    endInitial: number;
    endDevelopment: number;
    endMidSeason: number;
    totalSeason: number;
  } | null;
  gdd: GddAccumulationResult;
  calendarProgressPct: number | null;
  gddProgressPct: number | null;
  faoStage: Fao4StageId | null;
  faoStageLabelUk: string | null;
  faoStageLabelEn: string | null;
  /** True when GDD acts only as an auxiliary development indicator and NEVER alters pre-irrigation threshold p */
  gddIsAuxiliaryOnly: boolean;
  smoothKc: SmoothKcResult | null;
  /** Estimated ISO date (YYYY-MM-DD) for the next growth stage transition */
  nextStageDate: string | null;
  nextStageNameUk: string | null;
  nextStageNameEn: string | null;
  fallbackToCalendar: boolean;
  fallbackReasonUk: string | null;
  fallbackReasonEn: string | null;
  manualStageConfirmed: boolean;
  manualStageConfirmedDate: string | null;
}

const roundTo = (val: number, digits: number): number => {
  const factor = Math.pow(10, digits);
  return Math.round(val * factor) / factor;
};

const formatDateIsoLocal = (dt: Date): string => {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const addDaysIso = (iso: string, days: number): string | null => {
  const dt = parseIsoDateLocal(iso);
  if (!dt) return null;
  dt.setDate(dt.getDate() + Math.round(days));
  return formatDateIsoLocal(dt);
};

export const getFao4StageLabel = (stage: Fao4StageId, lang: Language = 'ua'): string => {
  const isEn = lang === 'en';
  switch (stage) {
    case 'initial':
      return isEn ? 'Initial (Kc_ini)' : 'Початкова (Kc_ini)';
    case 'development':
      return isEn ? 'Crop development (rising Kc)' : 'Розвиток культури (ріст Kc)';
    case 'mid_season':
      return isEn ? 'Mid-season (Kc_mid)' : 'Середина сезону (Kc_mid)';
    case 'late_season':
      return isEn ? 'Late season (Kc_mid → Kc_end)' : 'Пізня фаза (Kc_mid → Kc_end)';
  }
};

/**
 * FAO 56 Rev.1 (2025), Section 6.8, Eq. 6.23 — Daily Growing Degree Days (GDD):
 *
 *   Tmean = (Tmax + Tmin) / 2
 *   GDD_daily = max(0, min(Tmean, Tupper) - Tbase)
 *
 * Strictly uses daily AIR temperature (Tmax, Tmin at 2m), NEVER soil temperature.
 * Returns null if either Tmax or Tmin is missing/non-finite.
 */
export const calculateDailyGdd = (
  tMax: number | null | undefined,
  tMin: number | null | undefined,
  tBase: number,
  tUpper: number
): number | null => {
  if (
    typeof tMax !== 'number' ||
    !Number.isFinite(tMax) ||
    typeof tMin !== 'number' ||
    !Number.isFinite(tMin) ||
    !Number.isFinite(tBase) ||
    !Number.isFinite(tUpper)
  ) {
    return null;
  }
  const tMean = (tMax + tMin) / 2;
  const capped = Math.min(tMean, tUpper);
  const gdd = Math.max(0, capped - tBase);
  return roundTo(gdd, 2);
};

/**
 * Accumulates Growing Degree Days from `startDateIso` through `referenceDateIso`,
 * strictly separating OBSERVED historical GDD (`date <= referenceDateIso`) from
 * FORECASTED GDD (`date > referenceDateIso`).
 *
 * Greenhouse guard:
 * - Never blindly uses outdoor weather archive temperatures for a greenhouse!
 * - Uses indoor air temperature records (`source === 'manual_greenhouse'`) or explicit
 *   `manualGreenhouseAirTempC`; otherwise marks `reliability = 'greenhouse_no_indoor_temp'`.
 */
export const accumulateGddHistory = (params: {
  startDateIso: string;
  referenceDateIso: string;
  tBaseC: number;
  tUpperC: number;
  cultivationType: CultivationType;
  observedAirTemps?: DailyAirTempRecord[];
  forecastAirTemps?: DailyAirTempRecord[];
  manualGreenhouseAirTempC?: number | null;
}): GddAccumulationResult => {
  const {
    startDateIso,
    referenceDateIso,
    tBaseC,
    tUpperC,
    cultivationType,
    observedAirTemps = [],
    forecastAirTemps = [],
    manualGreenhouseAirTempC = null,
  } = params;

  const startDt = parseIsoDateLocal(startDateIso);
  const refDt = parseIsoDateLocal(referenceDateIso);
  if (!startDt || !refDt) {
    return {
      observedGdd: 0,
      forecastedGdd: 0,
      observedDays: 0,
      expectedObservedDays: 0,
      missingObservedDays: 0,
      completenessPct: 0,
      recentAvgDailyGdd: null,
      reliability: 'unavailable',
      sourceLabelUk: 'Некоректна дата старту GDD',
      sourceLabelEn: 'Invalid GDD start date',
    };
  }

  const diffDays = Math.floor((refDt.getTime() - startDt.getTime()) / 86_400_000);
  const expectedObservedDays = diffDays < 0 ? 0 : diffDays + 1;

  // Greenhouse rule: NEVER blindly use outdoor air temp for greenhouse GDD
  if (cultivationType === 'greenhouse') {
    const indoorRecords = observedAirTemps.filter(
      (r) => r.source === 'manual_greenhouse' && r.date >= startDateIso && r.date <= referenceDateIso
    );

    if (indoorRecords.length > 0) {
      let observedGdd = 0;
      let validDays = 0;
      const recentVals: number[] = [];
      for (const rec of indoorRecords) {
        const dGdd = calculateDailyGdd(rec.tempMax, rec.tempMin, tBaseC, tUpperC);
        if (dGdd !== null) {
          observedGdd += dGdd;
          validDays += 1;
          recentVals.push(dGdd);
        }
      }
      const completenessPct =
        expectedObservedDays > 0
          ? Math.min(100, Math.round((validDays / expectedObservedDays) * 100))
          : 100;
      const recentWindow = recentVals.slice(-7);
      const recentAvgDailyGdd =
        recentWindow.length > 0
          ? roundTo(recentWindow.reduce((a, b) => a + b, 0) / recentWindow.length, 2)
          : null;
      return {
        observedGdd: roundTo(observedGdd, 1),
        forecastedGdd: 0,
        observedDays: validDays,
        expectedObservedDays,
        missingObservedDays: Math.max(0, expectedObservedDays - validDays),
        completenessPct,
        recentAvgDailyGdd,
        reliability: completenessPct >= 75 ? 'reliable' : validDays > 0 ? 'partial' : 'unavailable',
        sourceLabelUk: 'Внутрішня температура повітря теплиці',
        sourceLabelEn: 'Indoor greenhouse air temperature',
      };
    }

    if (
      typeof manualGreenhouseAirTempC === 'number' &&
      Number.isFinite(manualGreenhouseAirTempC) &&
      manualGreenhouseAirTempC >= -10 &&
      manualGreenhouseAirTempC <= 60
    ) {
      const dailyGdd = calculateDailyGdd(
        manualGreenhouseAirTempC,
        manualGreenhouseAirTempC,
        tBaseC,
        tUpperC
      );
      const safeDaily = dailyGdd ?? 0;
      return {
        observedGdd: roundTo(safeDaily * expectedObservedDays, 1),
        forecastedGdd: roundTo(safeDaily * 7, 1),
        observedDays: expectedObservedDays,
        expectedObservedDays,
        missingObservedDays: 0,
        completenessPct: 100,
        recentAvgDailyGdd: safeDaily,
        reliability: 'partial',
        sourceLabelUk: `Ручна середня T повітря теплиці (${manualGreenhouseAirTempC.toFixed(1)}°C)`,
        sourceLabelEn: `Manual average greenhouse air temp (${manualGreenhouseAirTempC.toFixed(1)}°C)`,
      };
    }

    return {
      observedGdd: 0,
      forecastedGdd: 0,
      observedDays: 0,
      expectedObservedDays,
      missingObservedDays: expectedObservedDays,
      completenessPct: 0,
      recentAvgDailyGdd: null,
      reliability: 'greenhouse_no_indoor_temp',
      sourceLabelUk: 'Немає внутрішньої T повітря теплиці (зовнішня T не підставляється)',
      sourceLabelEn: 'No indoor greenhouse air temp (outdoor temp not substituted)',
    };
  }

  // Open field: deduplicate observed air temp records strictly <= referenceDateIso
  const observedMap = new Map<string, DailyAirTempRecord>();
  for (const rec of observedAirTemps) {
    if (rec && typeof rec.date === 'string' && rec.date >= startDateIso && rec.date <= referenceDateIso) {
      observedMap.set(rec.date, rec);
    }
  }

  let observedGdd = 0;
  let observedDays = 0;
  const sortedObservedDates = Array.from(observedMap.keys()).sort();
  const dailyObservedValues: number[] = [];

  for (const d of sortedObservedDates) {
    const rec = observedMap.get(d)!;
    const gddVal = calculateDailyGdd(rec.tempMax, rec.tempMin, tBaseC, tUpperC);
    if (gddVal !== null) {
      observedGdd += gddVal;
      observedDays += 1;
      dailyObservedValues.push(gddVal);
    }
  }

  // Strictly separate future forecasted GDD (date > referenceDateIso)
  const forecastMap = new Map<string, DailyAirTempRecord>();
  for (const rec of forecastAirTemps) {
    if (rec && typeof rec.date === 'string' && rec.date > referenceDateIso) {
      forecastMap.set(rec.date, rec);
    }
  }
  let forecastedGdd = 0;
  const forecastDailyValues: number[] = [];
  Array.from(forecastMap.keys())
    .sort()
    .forEach((d) => {
      const rec = forecastMap.get(d)!;
      const gddVal = calculateDailyGdd(rec.tempMax, rec.tempMin, tBaseC, tUpperC);
      if (gddVal !== null) {
        forecastedGdd += gddVal;
        forecastDailyValues.push(gddVal);
      }
    });

  const missingObservedDays = Math.max(0, expectedObservedDays - observedDays);
  const completenessPct =
    expectedObservedDays === 0
      ? 100
      : Math.min(100, Math.round((observedDays / expectedObservedDays) * 100));

  const recentPool =
    forecastDailyValues.length >= 3
      ? forecastDailyValues.slice(0, 7)
      : dailyObservedValues.slice(-7);
  const recentAvgDailyGdd =
    recentPool.length > 0
      ? roundTo(recentPool.reduce((a, b) => a + b, 0) / recentPool.length, 2)
      : null;

  let reliability: GddReliability;
  if (expectedObservedDays === 0) {
    reliability = 'reliable';
  } else if (observedDays === 0) {
    reliability = 'unavailable';
  } else if (completenessPct >= 80) {
    reliability = 'reliable';
  } else {
    reliability = 'partial';
  }

  return {
    observedGdd: roundTo(observedGdd, 1),
    forecastedGdd: roundTo(forecastedGdd, 1),
    observedDays,
    expectedObservedDays,
    missingObservedDays,
    completenessPct,
    recentAvgDailyGdd,
    reliability,
    sourceLabelUk:
      reliability === 'reliable'
        ? 'Історичні добові Tmax/Tmin повітря (Open-Meteo)'
        : reliability === 'partial'
        ? `Часткова історія T повітря (${completenessPct}%)`
        : 'Історія T повітря недоступна',
    sourceLabelEn:
      reliability === 'reliable'
        ? 'Historical daily air Tmax/Tmin (Open-Meteo)'
        : reliability === 'partial'
        ? `Partial air temp history (${completenessPct}%)`
        : 'Air temperature history unavailable',
  };
};

/**
 * Evaluates the continuous trapezoidal FAO-56 Rev.1 (2025) Kc curve:
 * - Initial:     Kc = Kc_ini
 * - Development: linear interpolation Kc_ini -> Kc_mid
 * - Mid-season:  Kc = Kc_mid
 * - Late-season: linear interpolation Kc_mid -> Kc_end
 *
 * Eliminates abrupt step jumps in ETc between phenological stages.
 */
export const resolveSmoothFao2025Kc = (params: {
  reference: Fao2025CropReference;
  /** Progress ratio in [0..1+] along the full cycle (used when GDD thresholds are absent) */
  calendarRatio?: number | null;
  /** Accumulated observed GDD (°C·d) when thermal driver is active */
  observedGdd?: number | null;
  /** Stage increments from Table 6.11 / 6.12 when thermal driver is active */
  gddProfile?: Fao2025GddProfile | null;
}): SmoothKcResult => {
  const { reference, calendarRatio, observedGdd, gddProfile } = params;
  const { kcIni, kcMid, kcEnd } = reference;

  // Thermal-driven trapezoidal curve (when both profile & valid observedGdd are supplied)
  if (
    gddProfile &&
    typeof observedGdd === 'number' &&
    Number.isFinite(observedGdd) &&
    observedGdd >= 0
  ) {
    const cum = computeCumulativeGddThresholds(gddProfile.stageIncrementsGdd);
    const inc = gddProfile.stageIncrementsGdd;

    if (observedGdd <= cum.endInitial) {
      const pct = inc.initial > 0 ? Math.min(100, Math.round((observedGdd / inc.initial) * 100)) : 100;
      return { kc: roundTo(kcIni, 2), faoStage: 'initial', faoStageProgressPct: pct, driver: 'gdd', referenceId: reference.id };
    }
    if (observedGdd <= cum.endDevelopment) {
      const frac = inc.development > 0 ? (observedGdd - cum.endInitial) / inc.development : 1;
      const kc = kcIni + (kcMid - kcIni) * Math.min(1, Math.max(0, frac));
      return {
        kc: roundTo(kc, 2),
        faoStage: 'development',
        faoStageProgressPct: Math.min(100, Math.round(frac * 100)),
        driver: 'gdd',
        referenceId: reference.id,
      };
    }
    if (observedGdd <= cum.endMidSeason) {
      const frac = inc.midSeason > 0 ? (observedGdd - cum.endDevelopment) / inc.midSeason : 1;
      return {
        kc: roundTo(kcMid, 2),
        faoStage: 'mid_season',
        faoStageProgressPct: Math.min(100, Math.round(frac * 100)),
        driver: 'gdd',
        referenceId: reference.id,
      };
    }
    const lateFrac =
      inc.lateSeason > 0
        ? Math.min(1, Math.max(0, (observedGdd - cum.endMidSeason) / inc.lateSeason))
        : 1;
    const kc = kcMid + (kcEnd - kcMid) * lateFrac;
    return {
      kc: roundTo(kc, 2),
      faoStage: 'late_season',
      faoStageProgressPct: Math.min(100, Math.round(lateFrac * 100)),
      driver: 'gdd',
      referenceId: reference.id,
    };
  }

  // Calendar-driven trapezoidal curve (works for ALL vegetable crops, including those without GDD tables)
  const ratio =
    typeof calendarRatio === 'number' && Number.isFinite(calendarRatio)
      ? Math.max(0, Math.min(1, calendarRatio))
      : 0.5;
  const [sIni, sDev, sMid, sLate] = reference.calendarStageShares;
  const eIni = sIni;
  const eDev = eIni + sDev;
  const eMid = eDev + sMid;

  if (ratio <= eIni) {
    return {
      kc: roundTo(kcIni, 2),
      faoStage: 'initial',
      faoStageProgressPct: eIni > 0 ? Math.round((ratio / eIni) * 100) : 100,
      driver: 'calendar',
      referenceId: reference.id,
    };
  }
  if (ratio <= eDev) {
    const frac = sDev > 0 ? (ratio - eIni) / sDev : 1;
    const kc = kcIni + (kcMid - kcIni) * frac;
    return {
      kc: roundTo(kc, 2),
      faoStage: 'development',
      faoStageProgressPct: Math.round(frac * 100),
      driver: 'calendar',
      referenceId: reference.id,
    };
  }
  if (ratio <= eMid) {
    const frac = sMid > 0 ? (ratio - eDev) / sMid : 1;
    return {
      kc: roundTo(kcMid, 2),
      faoStage: 'mid_season',
      faoStageProgressPct: Math.round(frac * 100),
      driver: 'calendar',
      referenceId: reference.id,
    };
  }
  const lateFrac = sLate > 0 ? Math.min(1, (ratio - eMid) / sLate) : 1;
  const kc = kcMid + (kcEnd - kcMid) * lateFrac;
  return {
    kc: roundTo(kc, 2),
    faoStage: 'late_season',
    faoStageProgressPct: Math.round(lateFrac * 100),
    driver: 'calendar',
    referenceId: reference.id,
  };
};

/**
 * Predicts the calendar date of the next growth stage transition.
 * - For GDD-driven hybrid mode: accumulates forecast daily GDD first, then projects remaining GDD
 *   using recent average daily GDD.
 * - For calendar mode: computes exact end date of the current Harvest stage span.
 */
export const predictNextStageTransition = (params: {
  referenceDateIso: string;
  useGdd: boolean;
  observedGdd: number;
  gddProfile: Fao2025GddProfile | null;
  forecastAirTemps?: DailyAirTempRecord[];
  recentAvgDailyGdd: number | null;
  calendarStageSpans?: Array<{ stage: { id: string; name: string }; startDay: number; endDay: number }>;
  calendarStageIndex?: number;
  plantingDateIso?: string | null;
}): { nextStageDate: string | null; nextStageNameUk: string | null; nextStageNameEn: string | null } => {
  const {
    referenceDateIso,
    useGdd,
    observedGdd,
    gddProfile,
    forecastAirTemps = [],
    recentAvgDailyGdd,
    calendarStageSpans,
    calendarStageIndex,
    plantingDateIso,
  } = params;

  if (useGdd && gddProfile) {
    const cum = computeCumulativeGddThresholds(gddProfile.stageIncrementsGdd);
    let targetGdd: number | null = null;
    let nextStage: Fao4StageId | null = null;

    if (observedGdd < cum.endInitial) {
      targetGdd = cum.endInitial;
      nextStage = 'development';
    } else if (observedGdd < cum.endDevelopment) {
      targetGdd = cum.endDevelopment;
      nextStage = 'mid_season';
    } else if (observedGdd < cum.endMidSeason) {
      targetGdd = cum.endMidSeason;
      nextStage = 'late_season';
    }

    if (targetGdd !== null && nextStage !== null) {
      let running = observedGdd;
      const sortedForecast = forecastAirTemps
        .filter((r) => r.date > referenceDateIso)
        .sort((a, b) => a.date.localeCompare(b.date));

      let lastForecastDate = referenceDateIso;
      for (const rec of sortedForecast) {
        const dGdd = calculateDailyGdd(rec.tempMax, rec.tempMin, gddProfile.tBaseC, gddProfile.tUpperC);
        if (dGdd !== null) {
          running += dGdd;
          lastForecastDate = rec.date;
          if (running >= targetGdd) {
            return {
              nextStageDate: rec.date,
              nextStageNameUk: getFao4StageLabel(nextStage, 'ua'),
              nextStageNameEn: getFao4StageLabel(nextStage, 'en'),
            };
          }
        }
      }

      if (recentAvgDailyGdd !== null && recentAvgDailyGdd > 0.5) {
        const remaining = targetGdd - running;
        const extraDays = Math.min(180, Math.max(1, Math.ceil(remaining / recentAvgDailyGdd)));
        const projected = addDaysIso(lastForecastDate, extraDays);
        return {
          nextStageDate: projected,
          nextStageNameUk: getFao4StageLabel(nextStage, 'ua'),
          nextStageNameEn: getFao4StageLabel(nextStage, 'en'),
        };
      }
    }
  }

  // Calendar stage transition fallback
  if (
    plantingDateIso &&
    calendarStageSpans &&
    typeof calendarStageIndex === 'number' &&
    calendarStageIndex >= 0 &&
    calendarStageIndex < calendarStageSpans.length - 1
  ) {
    const currentSpan = calendarStageSpans[calendarStageIndex];
    const nextSpan = calendarStageSpans[calendarStageIndex + 1];
    if (currentSpan && nextSpan) {
      // Planting day is Day 1 -> next stage starts at currentSpan.endDay days after plantingDate
      const nextDate = addDaysIso(plantingDateIso, currentSpan.endDay);
      return {
        nextStageDate: nextDate,
        nextStageNameUk: nextSpan.stage.name,
        nextStageNameEn: nextSpan.stage.name,
      };
    }
  }

  return { nextStageDate: null, nextStageNameUk: null, nextStageNameEn: null };
};

/**
 * Evaluates the experimental FAO 56 Rev.1 (2025) hybrid GDD + smooth Kc model for a station.
 * Strictly respects all safety invariants:
 * - Never activates for orchards (keeps separate orchard phenology).
 * - Never activates for nursery seedlings (keeps 4-stage shallow nursery model).
 * - Falls back cleanly to calendar mode whenever GDD data or indoor greenhouse temperature is absent.
 * - Marks `gddIsAuxiliaryOnly: true` unless FAO-to-Harvest threshold mapping is verified.
 */
export const evaluateExperimentalFao2025 = (params: {
  calibration?: SensorCalibration;
  observedAirTemps?: DailyAirTempRecord[];
  forecastAirTemps?: DailyAirTempRecord[];
  referenceDate?: Date;
}): ExperimentalFao2025Evaluation => {
  const { calibration, observedAirTemps = [], forecastAirTemps = [], referenceDate = new Date() } = params;
  const settings = calibration?.agronomicSettings;
  const cultivationType: CultivationType = settings?.cultivationType || 'open_field';
  const isNurseryMode = cultivationType === 'greenhouse' && Boolean(settings?.isNurseryMode);
  const enabled = Boolean(settings?.experimentalFao2025Enabled);

  const method: StageDeterminationMethod =
    settings?.stageDeterminationMethod ||
    (settings?.autoStage === false ? 'manual' : 'calendar');
  const kcCurveMode: KcCurveMode = settings?.kcCurveMode || 'stepped_phase';
  const manualStageConfirmed = Boolean(settings?.manualStageConfirmed);
  const manualStageConfirmedDate = settings?.manualStageConfirmedDate || null;

  const emptyGdd: GddAccumulationResult = {
    observedGdd: 0,
    forecastedGdd: 0,
    observedDays: 0,
    expectedObservedDays: 0,
    missingObservedDays: 0,
    completenessPct: 0,
    recentAvgDailyGdd: null,
    reliability: 'not_applicable',
    sourceLabelUk: 'Не застосовується',
    sourceLabelEn: 'Not applicable',
  };

  // Orchards & nurseries keep their own dedicated algorithms strictly untouched
  if (cultivationType === 'orchard' || isNurseryMode) {
    return {
      enabled,
      active: false,
      cultivationType,
      method,
      kcCurveMode: 'stepped_phase',
      gddStartDate: null,
      reference: null,
      gddProfile: null,
      cumulativeThresholds: null,
      gdd: emptyGdd,
      calendarProgressPct: null,
      gddProgressPct: null,
      faoStage: null,
      faoStageLabelUk: null,
      faoStageLabelEn: null,
      gddIsAuxiliaryOnly: true,
      smoothKc: null,
      nextStageDate: null,
      nextStageNameUk: null,
      nextStageNameEn: null,
      fallbackToCalendar: false,
      fallbackReasonUk:
        cultivationType === 'orchard'
          ? 'Для садів діє окремий алгоритм фенофаз плодових насаджень'
          : 'Для розсадника діє окремий 4-фазний алгоритм розсади',
      fallbackReasonEn:
        cultivationType === 'orchard'
          ? 'Orchards use a dedicated perennial phenology model'
          : 'Nursery seedlings use a dedicated 4-stage seedling model',
      manualStageConfirmed,
      manualStageConfirmedDate,
    };
  }

  const crop = getCropById(settings?.cropId);
  const gddProfile = resolveFao2025GddProfile(crop.id, settings?.fao2025ProfileId);
  const reference =
    (settings?.fao2025ProfileId ? getFao2025ReferenceById(settings.fao2025ProfileId) : null) ||
    (gddProfile ? getFao2025ReferenceById(gddProfile.referenceId) : null) ||
    getDefaultFao2025ReferenceForCrop(crop.id);

  const plantingDateIso = settings?.plantingDate?.trim() || null;
  const gddStartDate = settings?.gddStartDate?.trim() || plantingDateIso;
  const referenceDateIso = formatDateIsoLocal(referenceDate);

  const vegetationDays =
    settings?.vegetationDays !== undefined && Number.isFinite(settings.vegetationDays)
      ? Math.max(7, Math.min(365, Math.round(settings.vegetationDays)))
      : getDefaultVegetationDaysForContext(crop, false);

  const autoCalc = plantingDateIso
    ? computeAutoGrowthStage({
        crop,
        isNurseryMode: false,
        plantingDate: plantingDateIso,
        vegetationDays,
        referenceDate,
      })
    : null;

  const calendarRatio = autoCalc
    ? autoCalc.isPrePlanting
      ? 0
      : Math.min(1, Math.max(0, (autoCalc.daysSincePlanting - 1) / Math.max(1, autoCalc.totalDays)))
    : null;

  const calendarProgressPct = autoCalc ? autoCalc.progressPct : null;

  let gdd: GddAccumulationResult = { ...emptyGdd };
  let fallbackToCalendar = false;
  let fallbackReasonUk: string | null = null;
  let fallbackReasonEn: string | null = null;

  const cumulativeThresholds = gddProfile
    ? computeCumulativeGddThresholds(gddProfile.stageIncrementsGdd)
    : null;

  if (!gddProfile) {
    gdd = {
      ...emptyGdd,
      reliability: 'no_profile',
      sourceLabelUk: 'Для цієї культури немає достовірних GDD-таблиць FAO-56 (календарний режим)',
      sourceLabelEn: 'No verified FAO-56 GDD table for this crop (calendar mode)',
    };
    if (method === 'hybrid_gdd') {
      fallbackToCalendar = true;
      fallbackReasonUk =
        'Для обраної культури відсутні надійні табличні GDD (FAO-56 Rev.1) — використовується календарний метод.';
      fallbackReasonEn =
        'No reliable FAO-56 Rev.1 GDD thresholds exist for this crop — falling back to calendar mode.';
    }
  } else if (!gddStartDate) {
    gdd = {
      ...emptyGdd,
      reliability: 'unavailable',
      sourceLabelUk: 'Вкажіть дату висадки або старту GDD',
      sourceLabelEn: 'Specify planting date or GDD start date',
    };
    if (method === 'hybrid_gdd') {
      fallbackToCalendar = true;
      fallbackReasonUk = 'Не задано дату висадки / старту GDD — використовується календарний метод.';
      fallbackReasonEn = 'Planting / GDD start date not set — falling back to calendar mode.';
    }
  } else {
    gdd = accumulateGddHistory({
      startDateIso: gddStartDate,
      referenceDateIso,
      tBaseC: gddProfile.tBaseC,
      tUpperC: gddProfile.tUpperC,
      cultivationType,
      observedAirTemps,
      forecastAirTemps,
      manualGreenhouseAirTempC: settings?.manualGreenhouseAirTempC ?? null,
    });

    if (method === 'hybrid_gdd') {
      if (gdd.reliability === 'greenhouse_no_indoor_temp') {
        fallbackToCalendar = true;
        fallbackReasonUk =
          'Для теплиці не задано внутрішню температуру повітря — зовнішня T не підставляється; діє календарний режим.';
        fallbackReasonEn =
          'No indoor greenhouse air temperature — outdoor air temp is not substituted; using calendar mode.';
      } else if (gdd.reliability === 'unavailable') {
        fallbackToCalendar = true;
        fallbackReasonUk =
          'Історичні температури повітря недоступні — автоматичний перехід на календарний метод.';
        fallbackReasonEn =
          'Historical air temperatures unavailable — falling back to calendar mode.';
      }
    }
  }

  const canUseGddCurve =
    method === 'hybrid_gdd' &&
    Boolean(gddProfile) &&
    (gdd.reliability === 'reliable' || gdd.reliability === 'partial') &&
    !fallbackToCalendar;

  const gddProgressPct =
    cumulativeThresholds && cumulativeThresholds.totalSeason > 0 && (gdd.reliability === 'reliable' || gdd.reliability === 'partial')
      ? Math.min(100, Math.round((gdd.observedGdd / cumulativeThresholds.totalSeason) * 100))
      : null;

  const smoothKc = reference
    ? resolveSmoothFao2025Kc({
        reference,
        calendarRatio,
        observedGdd: canUseGddCurve ? gdd.observedGdd : null,
        gddProfile: canUseGddCurve ? gddProfile : null,
      })
    : null;

  const nextTransition = predictNextStageTransition({
    referenceDateIso,
    useGdd: canUseGddCurve,
    observedGdd: gdd.observedGdd,
    gddProfile,
    forecastAirTemps,
    recentAvgDailyGdd: gdd.recentAvgDailyGdd,
    calendarStageSpans: autoCalc?.stageSpans,
    calendarStageIndex: autoCalc?.stageIndex,
    plantingDateIso,
  });

  const faoStage = smoothKc?.faoStage ?? null;

  return {
    enabled,
    active: enabled && (kcCurveMode === 'smooth_fao2025' || method === 'hybrid_gdd'),
    cultivationType,
    method,
    kcCurveMode,
    gddStartDate,
    reference,
    gddProfile,
    cumulativeThresholds,
    gdd,
    calendarProgressPct,
    gddProgressPct,
    faoStage,
    faoStageLabelUk: faoStage ? getFao4StageLabel(faoStage, 'ua') : null,
    faoStageLabelEn: faoStage ? getFao4StageLabel(faoStage, 'en') : null,
    gddIsAuxiliaryOnly: !(gddProfile?.mappingVerifiedForThreshold ?? false),
    smoothKc,
    nextStageDate: nextTransition.nextStageDate,
    nextStageNameUk: nextTransition.nextStageNameUk,
    nextStageNameEn: nextTransition.nextStageNameEn,
    fallbackToCalendar,
    fallbackReasonUk,
    fallbackReasonEn,
    manualStageConfirmed,
    manualStageConfirmedDate,
  };
};

export interface ModelSnapshotMetrics {
  kc: number;
  pBase: number;
  pDynamic: number;
  thresholdAwPct: number;
  thresholdVwc: number;
  dailyEtcMm: number | null;
  nextIrrigationDate: string | null;
  daysUntilIrrigation: number | null;
  grossMm: number | null;
  irrigationM3Ha: number | null;
  stageLabel: string;
  kcModeLabel: string;
}

export interface ModelComparisonResult {
  current: ModelSnapshotMetrics;
  experimental: ModelSnapshotMetrics;
  deltas: {
    kcDelta: number;
    pDynamicDelta: number;
    thresholdAwDelta: number;
    thresholdVwcDelta: number;
    dailyEtcDeltaMm: number | null;
    daysUntilIrrigationDelta: number | null;
    grossMmDelta: number | null;
    irrigationM3HaDelta: number | null;
  };
  evaluation: ExperimentalFao2025Evaluation;
  summaryUk: string;
  summaryEn: string;
}

/**
 * Pure side-by-side comparison helper between the current production model and the
 * experimental FAO 56 Rev.1 (2025) model using identical sensor + weather inputs.
 * Accepts injected forecast/norm calculators to avoid circular imports with waterBalance.ts.
 */
export const compareCurrentVsExperimentalModel = (params: {
  calibration: SensorCalibration;
  evaluation: MoistureEvaluation | null;
  dailyForecast: DailyWeatherForecast[];
  hourlyForecast?: HourlyWeatherForecast[];
  weatherState?: WeatherForecastState;
  observedAirTemps?: DailyAirTempRecord[];
  manualThresholdAwPct?: number;
  referenceDate?: Date;
  lang?: Language;
  computeForecast: (cal: SensorCalibration, obsTemps?: DailyAirTempRecord[]) => {
    kc: number;
    baseP: number;
    adjustedP: number;
    thresholdAwPct: number;
    thresholdVwc: number;
    dailyEtcToday: number | null;
    nextIrrigationDate: string | null;
    daysUntilIrrigation: number | null;
    stageName: string;
  };
  computeNorm?: (cal: SensorCalibration, thresholdVwc: number) => {
    grossMm: number | null;
    irrigationM3Ha: number | null;
  };
}): ModelComparisonResult => {
  const {
    calibration,
    dailyForecast,
    observedAirTemps = [],
    referenceDate = new Date(),
    lang = 'ua',
    computeForecast,
    computeNorm,
  } = params;

  const forecastAirTemps: DailyAirTempRecord[] = dailyForecast.map((d) => ({
    date: d.date,
    tempMax: d.tempMax,
    tempMin: d.tempMin,
    source: 'forecast',
  }));

  // 1. Current production model (strictly experimentalFao2025Enabled = false)
  const currentCal: SensorCalibration = {
    ...calibration,
    agronomicSettings: {
      ...(calibration.agronomicSettings || {}),
      experimentalFao2025Enabled: false,
      kcCurveMode: 'stepped_phase',
    },
  };

  // 2. Experimental FAO 56 Rev.1 (2025) model (smooth Kc + hybrid GDD if configured or eligible)
  const existingAgro = calibration.agronomicSettings || {};
  const expCal: SensorCalibration = {
    ...calibration,
    agronomicSettings: {
      ...existingAgro,
      experimentalFao2025Enabled: true,
      kcCurveMode: existingAgro.kcCurveMode || 'smooth_fao2025',
      stageDeterminationMethod: existingAgro.stageDeterminationMethod || 'hybrid_gdd',
    },
  };

  const expEval = evaluateExperimentalFao2025({
    calibration: expCal,
    observedAirTemps,
    forecastAirTemps,
    referenceDate,
  });

  const curRes = computeForecast(currentCal, undefined);
  const expRes = computeForecast(expCal, observedAirTemps);

  const curNorm = computeNorm ? computeNorm(currentCal, curRes.thresholdVwc) : { grossMm: null, irrigationM3Ha: null };
  const expNorm = computeNorm ? computeNorm(expCal, expRes.thresholdVwc) : { grossMm: null, irrigationM3Ha: null };

  const current: ModelSnapshotMetrics = {
    kc: curRes.kc,
    pBase: curRes.baseP,
    pDynamic: curRes.adjustedP,
    thresholdAwPct: curRes.thresholdAwPct,
    thresholdVwc: curRes.thresholdVwc,
    dailyEtcMm: curRes.dailyEtcToday,
    nextIrrigationDate: curRes.nextIrrigationDate,
    daysUntilIrrigation: curRes.daysUntilIrrigation,
    grossMm: curNorm.grossMm,
    irrigationM3Ha: curNorm.irrigationM3Ha,
    stageLabel: curRes.stageName,
    kcModeLabel: lang === 'en' ? 'Stepped phase Kc' : 'Ступінчастий Kc по фазах',
  };

  const experimental: ModelSnapshotMetrics = {
    kc: expRes.kc,
    pBase: expRes.baseP,
    pDynamic: expRes.adjustedP,
    thresholdAwPct: expRes.thresholdAwPct,
    thresholdVwc: expRes.thresholdVwc,
    dailyEtcMm: expRes.dailyEtcToday,
    nextIrrigationDate: expRes.nextIrrigationDate,
    daysUntilIrrigation: expRes.daysUntilIrrigation,
    grossMm: expNorm.grossMm,
    irrigationM3Ha: expNorm.irrigationM3Ha,
    stageLabel: expEval.faoStageLabelUk && lang !== 'en'
      ? `${expRes.stageName} (${expEval.faoStageLabelUk})`
      : expEval.faoStageLabelEn && lang === 'en'
      ? `${expRes.stageName} (${expEval.faoStageLabelEn})`
      : expRes.stageName,
    kcModeLabel:
      expEval.kcCurveMode === 'smooth_fao2025'
        ? lang === 'en'
          ? `Smooth FAO-56 (2025) · ${expEval.smoothKc?.driver === 'gdd' ? 'GDD' : 'Calendar'}`
          : `Плавна крива FAO-56 (2025) · ${expEval.smoothKc?.driver === 'gdd' ? 'GDD' : 'Календар'}`
        : lang === 'en'
        ? 'Stepped phase Kc'
        : 'Ступінчастий Kc по фазах',
  };

  const kcDelta = roundTo(experimental.kc - current.kc, 2);
  const pDynamicDelta = roundTo(experimental.pDynamic - current.pDynamic, 3);
  const thresholdAwDelta = roundTo(experimental.thresholdAwPct - current.thresholdAwPct, 1);
  const thresholdVwcDelta = roundTo(experimental.thresholdVwc - current.thresholdVwc, 1);
  const dailyEtcDeltaMm =
    experimental.dailyEtcMm !== null && current.dailyEtcMm !== null
      ? roundTo(experimental.dailyEtcMm - current.dailyEtcMm, 2)
      : null;
  const daysUntilIrrigationDelta =
    experimental.daysUntilIrrigation !== null && current.daysUntilIrrigation !== null
      ? experimental.daysUntilIrrigation - current.daysUntilIrrigation
      : null;
  const grossMmDelta =
    experimental.grossMm !== null && current.grossMm !== null
      ? roundTo(experimental.grossMm - current.grossMm, 2)
      : null;
  const irrigationM3HaDelta =
    experimental.irrigationM3Ha !== null && current.irrigationM3Ha !== null
      ? roundTo(experimental.irrigationM3Ha - current.irrigationM3Ha, 1)
      : null;

  const hasDiff =
    Math.abs(kcDelta) >= 0.01 ||
    Math.abs(pDynamicDelta) >= 0.005 ||
    (daysUntilIrrigationDelta !== null && daysUntilIrrigationDelta !== 0);

  const summaryUk = hasDiff
    ? `Різниця моделей: ΔKc = ${kcDelta >= 0 ? '+' : ''}${kcDelta.toFixed(2)}, Δp = ${
        pDynamicDelta >= 0 ? '+' : ''
      }${pDynamicDelta.toFixed(3)}, Δпоріг = ${
        thresholdAwDelta >= 0 ? '+' : ''
      }${thresholdAwDelta.toFixed(1)}% AW.${
        dailyEtcDeltaMm !== null
          ? ` ΔETc = ${dailyEtcDeltaMm >= 0 ? '+' : ''}${dailyEtcDeltaMm.toFixed(2)} мм/д.`
          : ''
      }`
    : 'Показники обох моделей збігаються (або діє ручне перевизначення Kc / порогу).';

  const summaryEn = hasDiff
    ? `Model delta: ΔKc = ${kcDelta >= 0 ? '+' : ''}${kcDelta.toFixed(2)}, Δp = ${
        pDynamicDelta >= 0 ? '+' : ''
      }${pDynamicDelta.toFixed(3)}, Δthreshold = ${
        thresholdAwDelta >= 0 ? '+' : ''
      }${thresholdAwDelta.toFixed(1)}% AW.${
        dailyEtcDeltaMm !== null
          ? ` ΔETc = ${dailyEtcDeltaMm >= 0 ? '+' : ''}${dailyEtcDeltaMm.toFixed(2)} mm/d.`
          : ''
      }`
    : 'Both models match (or manual Kc / threshold override takes priority).';

  return {
    current,
    experimental,
    deltas: {
      kcDelta,
      pDynamicDelta,
      thresholdAwDelta,
      thresholdVwcDelta,
      dailyEtcDeltaMm,
      daysUntilIrrigationDelta,
      grossMmDelta,
      irrigationM3HaDelta,
    },
    evaluation: expEval,
    summaryUk,
    summaryEn,
  };
};

/**
 * Helper to validate that a soil's K_soil is applied ONCE without double-adjusting p.
 * Exported for explicit verification against FAO 56 Rev.1 (2025) pp. 256–257 control examples.
 */
export const computeSoilAdjustedDynamicP = (params: {
  pStage: number;
  soilTypeId: string;
  dailyEtcMm: number;
}): { kSoil: number; pBase: number; pDynamic: number; awThresholdPct: number } => {
  const soil = getSoilTypeById(params.soilTypeId);
  const kSoil = soil.soilFactor;
  const pBase = roundTo(params.pStage * kSoil, 4);
  const rawDynamic = pBase + 0.04 * (5 - params.dailyEtcMm);
  const pDynamic = roundTo(Math.max(0.1, Math.min(0.8, rawDynamic)), 3);
  const awThresholdPct = roundTo((1 - pDynamic) * 100, 1);
  return { kSoil, pBase, pDynamic, awThresholdPct };
};
