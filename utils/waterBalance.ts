import {
  CultivationType,
  DailyWeatherForecast,
  IrrigationForecastResult,
  MoistureEvaluation,
  SensorCalibration,
  WaterBalanceDay,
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

export const DEFAULT_GREENHOUSE_ET_FACTOR = 0.75;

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
  stageP: number;
  adjustedP: number;
  kc: number;
  rootDepthCm: number;
  autoThreshold: boolean;
  thresholdVwc: number;
  preIrrigationAwPct: number;
  allowableDepletionPct: number;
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
  manualThresholdAwPct?: number
): ResolvedAgronomics => {
  const soilType = getSoilTypeById(calibration?.soilTypeId);
  const soilThresholds = calibration?.customSoilThresholds || soilType.thresholds;
  const settings = calibration?.agronomicSettings;

  const cultivationType: CultivationType = settings?.cultivationType || 'open_field';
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
        ? parseFloat(Math.max(0.4, Math.min(1.5, settings.greenhouseFactor)).toFixed(2))
        : DEFAULT_GREENHOUSE_ET_FACTOR
      : 1.0;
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

  // Auto FAO-56 threshold is active by default whenever agronomicSettings exist or autoThreshold !== false
  const autoThreshold = settings?.autoThreshold ?? Boolean(settings?.cropId);

  let adjustedP: number;
  let thresholdVwc: number;
  let preIrrigationAwPct: number;

  if (autoThreshold) {
    const calc = calculateAgronomicThresholdVwc(soilThresholds, stageP, soilFactor);
    adjustedP = calc.adjustedP;
    thresholdVwc = calc.thresholdVwc;
    preIrrigationAwPct = calc.preIrrigationAwPct;
  } else {
    const safeManualAw =
      manualThresholdAwPct !== undefined
        ? Math.max(10, Math.min(95, manualThresholdAwPct))
        : calibration?.allowableDepletionPct !== undefined
        ? Math.max(10, Math.min(95, 100 - calibration.allowableDepletionPct))
        : 70;
    preIrrigationAwPct = safeManualAw;
    adjustedP = parseFloat(((100 - safeManualAw) / 100).toFixed(3));
    thresholdVwc = calculateThresholdVwc(soilThresholds, safeManualAw);
  }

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
    stageP,
    adjustedP,
    kc,
    rootDepthCm,
    autoThreshold,
    thresholdVwc,
    preIrrigationAwPct,
    allowableDepletionPct: parseFloat((100 - preIrrigationAwPct).toFixed(1)),
  };
};

const PSYCHROMETRIC_GAMMA = 0.0665; // kPa/°C at standard atmospheric pressure (101.3 kPa)
const LATENT_HEAT_LAMBDA = 2.45; // MJ/kg

/**
 * FAO-56 saturation vapor pressure e_s(T) [kPa] (Eq. 11) and slope Δ(T) [kPa/°C] (Eq. 13).
 */
const calcFao56TempTerms = (tempC: number) => {
  const safeT = Math.max(-10, Math.min(55, tempC));
  const es = 0.6108 * Math.exp((17.27 * safeT) / (safeT + 237.3));
  const delta = (4098 * es) / Math.pow(safeT + 237.3, 2);
  const weightRad = delta / (delta + PSYCHROMETRIC_GAMMA);
  const weightAero = PSYCHROMETRIC_GAMMA / (delta + PSYCHROMETRIC_GAMMA);
  return { safeT, es, delta, weightRad, weightAero };
};

/**
 * Effective reference evapotranspiration ET0 (mm/day) adjusted for cultivation type.
 * - Open field: outdoor FAO-56 ET0 directly.
 * - Greenhouse with live sensor temperature (T_датч):
 *   FAO-56 / Makkink-Penman-Monteith greenhouse model using actual station temperature T_датч,
 *   transmitted solar radiation R_s,in = K_тепл × R_s,out, and low indoor wind (u2 = 0.2 m/s, RH ≈ 70%).
 *   Falls back to temperature-scaled or K_тепл-scaled outdoor ET0 if R_s or T_датч is absent.
 */
export const calculateEffectiveEt0 = (
  day: Pick<DailyWeatherForecast, 'et0' | 'shortwaveRadiationSum' | 'tempMax' | 'tempMin'>,
  cultivationType: CultivationType,
  greenhouseFactor: number = DEFAULT_GREENHOUSE_ET_FACTOR,
  sensorTempC?: number | null
): number => {
  if (cultivationType !== 'greenhouse') {
    return parseFloat(Math.max(0, day.et0 || 0).toFixed(2));
  }

  const safeFactor = Math.max(0.4, Math.min(1.5, greenhouseFactor));
  const hasSensorTemp =
    sensorTempC !== undefined && sensorTempC !== null && !isNaN(sensorTempC);

  if (hasSensorTemp) {
    const { safeT, es, weightRad, weightAero } = calcFao56TempTerms(sensorTempC);
    const rsOut =
      typeof day.shortwaveRadiationSum === 'number' && !isNaN(day.shortwaveRadiationSum)
        ? Math.max(0, day.shortwaveRadiationSum)
        : 0;

    if (rsOut > 0) {
      const rsIndoor = rsOut * safeFactor;
      const radTerm = 0.65 * weightRad * (rsIndoor / LATENT_HEAT_LAMBDA);
      const vpd = 0.3 * es; // Typical greenhouse microclimate ~70% RH
      const aeroScale = safeFactor / DEFAULT_GREENHOUSE_ET_FACTOR;
      const aeroTerm = weightAero * (900 / (safeT + 273)) * 0.2 * vpd * aeroScale;
      return parseFloat(Math.max(0, radTerm + aeroTerm).toFixed(2));
    }

    // Fallback if shortwave radiation is missing: scale outdoor ET0 by sensor vs outdoor Δ/(Δ+γ)
    const outdoorMeanT = (day.tempMax + day.tempMin) / 2;
    const outTerms = calcFao56TempTerms(isNaN(outdoorMeanT) ? 15 : outdoorMeanT);
    const tempScale = outTerms.weightRad > 0 ? weightRad / outTerms.weightRad : 1;
    return parseFloat(Math.max(0, (day.et0 || 0) * safeFactor * tempScale).toFixed(2));
  }

  return parseFloat(Math.max(0, (day.et0 || 0) * safeFactor).toFixed(2));
};

/**
 * Daily crop evapotranspiration ETc (mm/day):
 * - Open field: ETc = ET0_зовн × Kc
 * - Greenhouse: ETc = ET0_тепл(T_датч, R_s, K_тепл) × Kc
 */
export const calculateDailyEtc = (
  day: Pick<DailyWeatherForecast, 'et0' | 'shortwaveRadiationSum' | 'tempMax' | 'tempMin'>,
  kc: number,
  cultivationType: CultivationType,
  greenhouseFactor: number = DEFAULT_GREENHOUSE_ET_FACTOR,
  sensorTempC?: number | null
): number => {
  const effectiveEt0 = calculateEffectiveEt0(day, cultivationType, greenhouseFactor, sensorTempC);
  return parseFloat(Math.max(0, effectiveEt0 * kc).toFixed(2));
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

const formatLocalizedDayLabel = (dayOffset: number, isoDate: string, lang: Language): string => {
  if (lang === 'en') {
    if (dayOffset === 0) return 'Today';
    if (dayOffset === 1) return 'Tomorrow';
    try {
      const [y, m, d] = isoDate.split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1);
      const shortDate = dt.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
      return `Day ${dayOffset} (${shortDate})`;
    } catch {
      return `Day ${dayOffset}`;
    }
  }
  if (dayOffset === 0) return 'Сьогодні';
  if (dayOffset === 1) return 'Завтра';
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    const shortDate = dt.toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' });
    return `День ${dayOffset} (${shortDate})`;
  } catch {
    return `День ${dayOffset}`;
  }
};

const formatNextIrrigationPhrase = (daysUntil: number | null, lang: Language): string => {
  if (lang === 'en') {
    if (daysUntil === null) return 'Over 7 days';
    if (daysUntil <= 0) return 'Today';
    if (daysUntil === 1) return 'Tomorrow';
    return `In ${daysUntil} days`;
  }
  if (daysUntil === null) return 'Понад 7 днів';
  if (daysUntil <= 0) return 'Сьогодні';
  if (daysUntil === 1) return 'Завтра';
  if (daysUntil === 2) return 'На 2-й день';
  if (daysUntil === 3) return 'На 3-й день';
  if (daysUntil === 4) return 'На 4-й день';
  return `Через ${daysUntil} днів`;
};

export interface ForecastInput {
  evaluation: MoistureEvaluation | null;
  calibration?: SensorCalibration;
  dailyForecast?: DailyWeatherForecast[];
  manualThresholdAwPct?: number;
  sensorTempC?: number | null;
  isOffline?: boolean;
  isError?: boolean;
  lang?: Language;
}

/**
 * FAO-56 7-day root-zone water balance & next irrigation date predictor.
 *   Open field: ETc,i = ET0,i × Kc
 *   Greenhouse: ETc,i = ET0_тепл(T_датч, R_s,i, K_тепл) × Kc
 *   W_i = W_{i-1} - ETc,i + P_ef,i
 */
export const computeIrrigationForecast = ({
  evaluation,
  calibration,
  dailyForecast = [],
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

  const todayEtcPreview = dailyForecast[0]
    ? calculateDailyEtc(
        dailyForecast[0],
        agro.kc,
        agro.cultivationType,
        agro.greenhouseFactor,
        validSensorTempC
      )
    : null;

  // Case 1: Station is in relative (uncalibrated) mode
  if ((calibration?.mode || 'relative') !== 'agronomic') {
    return {
      status: 'not_calibrated',
      statusLabelUk: isEn ? 'Agronomic mode required' : 'Потрібен агрономічний режим',
      nextIrrigationLabelUk: isEn ? 'Not configured' : 'Не налаштовано',
      nextIrrigationDate: null,
      daysUntilIrrigation: null,
      currentVwc: null,
      thresholdVwc: agro.thresholdVwc,
      fcVwc: agro.soilThresholds.fc,
      pwpVwc: agro.soilThresholds.pwp,
      waterReserveMm: null,
      waterReserveM3Ha: null,
      dailyEtcToday: todayEtcPreview,
      dailyEtcM3HaToday:
        todayEtcPreview !== null ? parseFloat((todayEtcPreview * 10).toFixed(1)) : null,
      adjustedP: agro.adjustedP,
      kc: agro.kc,
      greenhouseFactor: agro.greenhouseFactor,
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
      days: [],
      recommendationUk: isEn
        ? 'Enable "Agronomic AW%" mode in Configuration and set sensor calibration points, soil type, and crop for an accurate irrigation forecast.'
        : 'Увімкніть режим «Агрономічний AW%» у Конфігурації та задайте опорні точки датчика, ґрунт і культуру для точного прогнозу дати поливу.',
      alerts,
    };
  }

  // Case 2: Sensor offline, error, AIR, or missing VWC
  if (isOffline || isError || !evaluation || evaluation.state === 'AIR' || evaluation.vwc === null) {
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
      : isEn
      ? 'Insufficient calibration data to compute VWC.'
      : 'Недостатньо даних калібрування для обчислення VWC.';

    return {
      status: 'sensor_error',
      statusLabelUk: isEn ? 'No reliable data' : 'Немає достовірних даних',
      nextIrrigationLabelUk: isEn ? 'Unavailable' : 'Невизначено',
      nextIrrigationDate: null,
      daysUntilIrrigation: null,
      currentVwc: null,
      thresholdVwc: agro.thresholdVwc,
      fcVwc: agro.soilThresholds.fc,
      pwpVwc: agro.soilThresholds.pwp,
      waterReserveMm: null,
      waterReserveM3Ha: null,
      dailyEtcToday: todayEtcPreview,
      dailyEtcM3HaToday:
        todayEtcPreview !== null ? parseFloat((todayEtcPreview * 10).toFixed(1)) : null,
      adjustedP: agro.adjustedP,
      kc: agro.kc,
      greenhouseFactor: agro.greenhouseFactor,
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
      days: [],
      recommendationUk: isEn
        ? `${reason} Irrigation forecast will resume automatically once valid readings arrive.`
        : `${reason} Прогноз поливу відновиться автоматично після надходження коректних даних.`,
      alerts: [reason, ...alerts],
    };
  }

  const currentVwc = evaluation.vwc;
  const zrMeters = agro.rootDepthCm / 100;
  const maxFcReserveMm = calculateWaterReserveMm(agro.soilThresholds.fc, agro.thresholdVwc, agro.rootDepthCm);
  const initialReserveMm = calculateWaterReserveMm(
    currentVwc,
    agro.thresholdVwc,
    agro.rootDepthCm,
    agro.soilThresholds.fc
  );
  const initialReserveM3Ha = parseFloat((initialReserveMm * 10).toFixed(0));

  if (currentVwc > agro.soilThresholds.fc + 0.1) {
    const excessVwc = parseFloat((currentVwc - agro.soilThresholds.fc).toFixed(1));
    alerts.push(
      isEn
        ? `Moisture above FC (+${excessVwc}% VWC — gravitational drainage): only water retained up to FC (${initialReserveMm.toFixed(1)} mm) is counted as reserve.`
        : `Вологість вище FC (+${excessVwc}% VWC — гравітаційний дренаж): у запасі води враховано лише утримувану вологу до FC (${initialReserveMm.toFixed(1)} мм).`
    );
  }

  // Weather alerts (heavy rain or sharp heat spike)
  const heavyRainDay = dailyForecast.find(
    (d) => agro.cultivationType === 'open_field' && d.precipitationSum >= 12 && d.precipitationProbabilityMax >= 55
  );
  if (heavyRainDay) {
    const shortDate = heavyRainDay.date.slice(5).split('-').reverse().join('.');
    alerts.push(
      isEn
        ? `Heavy rain expected on ${shortDate} (${heavyRainDay.precipitationSum.toFixed(1)} mm, ${heavyRainDay.precipitationProbabilityMax}%).`
        : `Очікується сильний дощ ${shortDate} (${heavyRainDay.precipitationSum.toFixed(1)} мм, ${heavyRainDay.precipitationProbabilityMax}%).`
    );
  }

  const hotDay = dailyForecast.find((d) => d.tempMax >= 32 || d.et0 >= 6.0);
  if (hotDay) {
    const shortDate = hotDay.date.slice(5).split('-').reverse().join('.');
    alerts.push(
      isEn
        ? `High evapotranspiration expected on ${shortDate} (up to +${Math.round(hotDay.tempMax)}°C, ET₀ ${hotDay.et0.toFixed(1)} mm).`
        : `Підвищене випаровування ${shortDate} (до +${Math.round(hotDay.tempMax)}°C, ET₀ ${hotDay.et0.toFixed(1)} мм).`
    );
  }

  const days: WaterBalanceDay[] = [];
  const todayIso = dailyForecast[0]?.date || new Date().toISOString().slice(0, 10);

  // Day 0: Current state from live sensor
  days.push({
    dayIndex: 0,
    date: todayIso,
    labelUk: isEn ? 'Now' : 'Зараз',
    et0: dailyForecast[0]?.et0 || 0,
    effectiveEt0: dailyForecast[0]
      ? calculateEffectiveEt0(
          dailyForecast[0],
          agro.cultivationType,
          agro.greenhouseFactor,
          validSensorTempC
        )
      : 0,
    etc: 0,
    precipitationRaw: 0,
    precipitationProb: 0,
    effectiveRain: 0,
    waterRemainingMm: initialReserveMm,
    projectedVwc: currentVwc,
    projectedAwPct: calculateAvailableWaterPct(currentVwc, agro.soilThresholds),
    needsIrrigation: initialReserveMm <= 0,
    tempMax: dailyForecast[0]?.tempMax ?? 0,
    tempMin: dailyForecast[0]?.tempMin ?? 0,
    greenhouseTempC: agro.cultivationType === 'greenhouse' ? validSensorTempC : null,
  });

  let runningReserveMm = initialReserveMm;
  let firstIrrigationDayIndex: number | null = initialReserveMm <= 0 ? 0 : null;
  let firstIrrigationDate: string | null = initialReserveMm <= 0 ? todayIso : null;

  const forecastHorizon = dailyForecast.slice(0, 7);
  forecastHorizon.forEach((day, idx) => {
    const dayNum = idx + 1;
    const effectiveEt0 = calculateEffectiveEt0(
      day,
      agro.cultivationType,
      agro.greenhouseFactor,
      validSensorTempC
    );
    const etc = calculateDailyEtc(
      day,
      agro.kc,
      agro.cultivationType,
      agro.greenhouseFactor,
      validSensorTempC
    );
    const effectiveRain = calculateEffectiveRainMm(
      day.precipitationSum,
      day.precipitationProbabilityMax,
      agro.cultivationType
    );

    // Drainage cap: gravity drains any excess above FC down to FC (maxFcReserveMm)
    let nextReserve = runningReserveMm - etc + effectiveRain;
    if (nextReserve > maxFcReserveMm) {
      nextReserve = maxFcReserveMm;
    }

    runningReserveMm = parseFloat(nextReserve.toFixed(1));
    const projectedVwcRaw = agro.thresholdVwc + (runningReserveMm / (zrMeters * 1000)) * 100;
    const projectedVwc = parseFloat(
      Math.max(agro.soilThresholds.pwp * 0.5, Math.min(agro.soilThresholds.sat, projectedVwcRaw)).toFixed(1)
    );
    const projectedAwPct = calculateAvailableWaterPct(projectedVwc, agro.soilThresholds);
    const needsIrrigation = runningReserveMm <= 0;

    if (needsIrrigation && firstIrrigationDayIndex === null) {
      firstIrrigationDayIndex = dayNum;
      firstIrrigationDate = day.date;
    }

    days.push({
      dayIndex: dayNum,
      date: day.date,
      labelUk: formatLocalizedDayLabel(dayNum, day.date, lang),
      et0: parseFloat(day.et0.toFixed(2)),
      effectiveEt0,
      etc,
      precipitationRaw: parseFloat(day.precipitationSum.toFixed(1)),
      precipitationProb: Math.round(day.precipitationProbabilityMax),
      effectiveRain,
      waterRemainingMm: runningReserveMm,
      projectedVwc,
      projectedAwPct,
      needsIrrigation,
      tempMax: Math.round(day.tempMax),
      tempMin: Math.round(day.tempMin),
      greenhouseTempC: agro.cultivationType === 'greenhouse' ? validSensorTempC : null,
    });
  });

  const dailyEtcToday = forecastHorizon[0]
    ? calculateDailyEtc(
        forecastHorizon[0],
        agro.kc,
        agro.cultivationType,
        agro.greenhouseFactor,
        validSensorTempC
      )
    : null;
  const dailyEtcM3HaToday = dailyEtcToday !== null ? parseFloat((dailyEtcToday * 10).toFixed(1)) : null;

  let status: IrrigationForecastResult['status'] = 'ok';
  let statusLabelUk = isEn ? 'Moisture OK' : 'Волога в нормі';
  let recommendationUk = '';

  if (initialReserveMm <= 0) {
    status = 'irrigate_now';
    statusLabelUk = isEn ? 'Irrigation needed' : 'Потрібен полив';
    const deficitMm = Math.abs(initialReserveMm);
    const refillToFcMm = Math.max(
      deficitMm,
      calculateWaterReserveMm(agro.soilThresholds.fc, currentVwc, agro.rootDepthCm)
    );
    recommendationUk = isEn
      ? `Soil moisture (${currentVwc.toFixed(1)}%) is already below the pre-irrigation threshold (${agro.thresholdVwc.toFixed(1)}%). Irrigate today (estimated refill to FC: ~${refillToFcMm.toFixed(0)} mm / ${(refillToFcMm * 10).toFixed(0)} m³/ha).`
      : `Вологість (${currentVwc.toFixed(1)}%) уже нижча за передполивний поріг (${agro.thresholdVwc.toFixed(1)}%). Рекомендується провести полив сьогодні (орієнтовне поповнення до FC: ~${refillToFcMm.toFixed(0)} мм / ${(refillToFcMm * 10).toFixed(0)} м³/га).`;
  } else if (firstIrrigationDayIndex !== null && firstIrrigationDayIndex <= 2) {
    status = 'irrigate_soon';
    statusLabelUk = isEn ? 'Irrigate soon' : 'Скоро полив';
    recommendationUk = isEn
      ? `Water reserve above threshold is ${initialReserveMm.toFixed(1)} mm (${initialReserveM3Ha} m³/ha). Plan irrigation ${
          firstIrrigationDayIndex === 1 ? 'for tomorrow' : 'in 2 days'
        }. Forecast updates automatically with new sensor readings.`
      : `Запас вологи до порогу — ${initialReserveMm.toFixed(1)} мм (${initialReserveM3Ha} м³/га). Заплануйте полив ${
          firstIrrigationDayIndex === 1 ? 'на завтра' : 'на 2-й день'
        }. Прогноз автоматично уточнюється після оновлення даних станції.`;
  } else if (heavyRainDay && (firstIrrigationDayIndex === null || firstIrrigationDayIndex > 3)) {
    status = 'rain_expected';
    statusLabelUk = isEn ? 'Rain expected' : 'Очікується дощ';
    recommendationUk = isEn
      ? `Water reserve is ${initialReserveMm.toFixed(1)} mm (${initialReserveM3Ha} m³/ha) and effective rainfall is forecast in the coming days. You may defer irrigation and re-check soil moisture after rain.`
      : `Запас вологи становить ${initialReserveMm.toFixed(1)} мм (${initialReserveM3Ha} м³/га), а найближчими днями прогнозуються ефективні опади. Полив можна відкласти й перевірити фактичну вологість після дощу.`;
  } else if (firstIrrigationDayIndex !== null) {
    status = 'ok';
    statusLabelUk = isEn ? 'Moisture OK' : 'Волога в нормі';
    const nextPhrase = formatNextIrrigationPhrase(firstIrrigationDayIndex, lang).toLowerCase();
    recommendationUk = isEn
      ? `Schedule irrigation ${nextPhrase}. Water reserve above threshold is ${initialReserveMm.toFixed(1)} mm (${initialReserveM3Ha} m³/ha). Forecast updates automatically as sensor and weather data refresh.`
      : `Запланувати полив ${nextPhrase}. Запас води до порогу — ${initialReserveMm.toFixed(1)} мм (${initialReserveM3Ha} м³/га). Прогноз уточнюється після кожного оновлення станції та погоди.`;
  } else {
    status = 'ok';
    statusLabelUk = isEn ? 'Moisture OK' : 'Волога в нормі';
    recommendationUk = isEn
      ? `Available water reserve (${initialReserveMm.toFixed(1)} mm / ${initialReserveM3Ha} m³/ha) is sufficient for the next 7 days without irrigation under the current weather forecast.`
      : `Запасу доступної вологи (${initialReserveMm.toFixed(1)} мм / ${initialReserveM3Ha} м³/га) достатньо на найближчі 7 днів без поливу за поточного прогнозу погоди.`;
  }

  return {
    status,
    statusLabelUk,
    nextIrrigationLabelUk: formatNextIrrigationPhrase(firstIrrigationDayIndex, lang),
    nextIrrigationDate: firstIrrigationDate,
    daysUntilIrrigation: firstIrrigationDayIndex,
    currentVwc,
    thresholdVwc: agro.thresholdVwc,
    fcVwc: agro.soilThresholds.fc,
    pwpVwc: agro.soilThresholds.pwp,
    waterReserveMm: initialReserveMm,
    waterReserveM3Ha: initialReserveM3Ha,
    dailyEtcToday,
    dailyEtcM3HaToday,
    adjustedP: agro.adjustedP,
    kc: agro.kc,
    greenhouseFactor: agro.greenhouseFactor,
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
    days,
    recommendationUk,
    alerts,
  };
};
