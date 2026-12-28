import type {
  AgronomicCalibrationPoints,
  DailyWeatherForecast,
  EnterpriseConfig,
  HourlyWeatherForecast,
  SensorCalibration,
  SheetRow,
  SoilThresholds,
} from '../types';
import type { ETData } from './weatherService';
import type { SheetDateBounds } from './googleSheetsService';
import type { LocationState } from '../App';
import { getSoilTypeById } from '../constants/soilTypes';
import { BATTERY_CORRECTION } from '../utils/batteryUtils';
import {
  resolveSpatialWaterBalanceParams,
  resolveStationAgronomics,
} from '../utils/waterBalance';
import { convertRawAdcToVwc, getSuggestedAgronomicPoints } from '../utils/moistureModel';

// ============================================================================
// HARVEST DEMO FARM — ISOLATED DETERMINISTIC DEMONSTRATION DATASET
// ============================================================================
// - Completely independent from real client farms, Google Sheets, Open-Meteo, and Firebase.
// - Fixed summer modeled period (July 2027) so demonstration works identically year-round.
// - All irrigation norms, volumes, durations, statuses, and forecast dates are computed
//   exclusively by the production mathematical pipeline (zero hardcoded recommendations).
// ============================================================================

export const DEMO_ENTERPRISE_ID = 'harvest-demo-farm';
export const DEMO_VIRTUAL_SHEET_ID = 'demo_isolated_harvest_farm_v1';
export const DEMO_DATE_COLUMN = 'Дата та час';

export const DEMO_FARM_ENTERPRISE: EnterpriseConfig = {
  id: DEMO_ENTERPRISE_ID,
  name: 'Harvest Demo Farm',
  sheetId: DEMO_VIRTUAL_SHEET_ID,
  sheetName: 'Demo',
  isDefault: false,
};

export const DEMO_FARM_LOCATION: LocationState = {
  lat: 49.4444,
  lon: 32.0597,
  label: 'Черкаси',
};

/**
 * Fixed modeled summer reference time: July 15, 2027 at 12:00:00 local time.
 * Constructed in local calendar coordinates so `parseSheetDateValue`, `sensorStatus`,
 * `resolveFieldLocalDateTime`, and `computeAutoGrowthStage` align identically across timezones.
 */
export const DEMO_REFERENCE_YEAR = 2027;
export const DEMO_REFERENCE_MONTH_INDEX = 6; // July (0-based)
export const DEMO_REFERENCE_DAY = 15;
export const DEMO_REFERENCE_HOUR = 12;

export const getDemoReferenceNowMs = (): number =>
  new Date(
    DEMO_REFERENCE_YEAR,
    DEMO_REFERENCE_MONTH_INDEX,
    DEMO_REFERENCE_DAY,
    DEMO_REFERENCE_HOUR,
    0,
    0,
    0
  ).getTime();

export const DEMO_REFERENCE_NOW_MS = getDemoReferenceNowMs();
export const DEMO_REFERENCE_ISO_DATE = '2027-07-15';

export const DEMO_SENSOR_COLUMNS: readonly string[] = [
  'Датчик вологості №1',
  'Датчик вологості №2',
  'Датчик вологості №3',
  'Датчик вологості №4',
] as const;

export const DEMO_TELEMETRY_DAYS = 14;
export const DEMO_INTERVAL_MINUTES = 15;

export interface DemoFarmInitialBundle {
  enterprise: EnterpriseConfig;
  location: LocationState;
  sensorColumns: string[];
  selectedSensors: string[];
  sensorLabels: Record<string, string>;
  sensorCalibrations: Record<string, SensorCalibration>;
  preIrrigationThresholds: Record<string, number>;
  rows: SheetRow[];
  dateCol: string;
  dateBounds: SheetDateBounds;
  weather: ETData;
  referenceNowMs: number;
}

export interface DemoSimulatedIrrigationEvent {
  id: string;
  sensorKey: string;
  appliedM3Ha: number;
  appliedTotalM3: number | null;
  appliedGrossMm: number;
  previousVwc: number;
  resultingVwc: number;
  simulatedAtLabel: string;
}

/**
 * Standard demo 3-point capacitive sensor calibration (verified: false).
 * Clearly distinguishes SAT (520) < FC (760) < PWP (1180) < AIR (2600)
 * without altering production SEN0308 calibration tables.
 */
const createDemoCalibrationPoints = (seedOffset = 0): AgronomicCalibrationPoints => ({
  useExperimentalCurve: false,
  rawSat: 520 + seedOffset,
  rawFc: 760 + seedOffset,
  rawPwp: 1180 + seedOffset,
  rawAir: 2600,
  verified: false,
});

/**
 * Exact mathematical inverse of `convertRawAdcToVwc` for 3-point piecewise linear
 * calibration (PWP <-> FC and FC <-> SAT). Ensures every generated telemetry point
 * maps cleanly through the production `evaluateMoisture` function.
 */
export const vwcToRawAdc = (
  targetVwc: number,
  points: AgronomicCalibrationPoints,
  soil: Pick<SoilThresholds, 'pwp' | 'fc' | 'sat'>
): number => {
  const rawPwp = points.rawPwp ?? 1180;
  const rawFc = points.rawFc ?? 760;
  const rawSat = points.rawSat ?? 520;
  const clampedVwc = Math.max(0, Math.min(soil.sat, targetVwc));

  let raw: number;
  if (clampedVwc > soil.fc && soil.sat > soil.fc && rawSat !== rawFc) {
    const ratio = (clampedVwc - soil.fc) / (soil.sat - soil.fc);
    raw = rawFc - ratio * (rawFc - rawSat);
  } else if (soil.fc > soil.pwp) {
    const ratio = (clampedVwc - soil.pwp) / (soil.fc - soil.pwp);
    raw = rawPwp - ratio * (rawPwp - rawFc);
  } else {
    raw = rawFc;
  }

  return Math.round(Math.max(100, Math.min(2500, raw)));
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

export const formatDemoTimestamp = (tsMs: number): string => {
  const d = new Date(tsMs);
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} ${pad2(
    d.getHours()
  )}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
};

const toLocalYmd = (tsMs: number): string => {
  const d = new Date(tsMs);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

/**
 * Returns fresh deep-cloned initial station configurations for Harvest Demo Farm:
 * 1. Поле №1 — Перець: 5 га, суглинок, краплинне, формування плодів -> досягнуто поріг поливу
 * 2. Поле №2 — Томати: 10 га, суглинок, краплинне, формування плодів -> оптимальна вологість
 * 3. Поле №3 — Капуста: 15 га, важкий суглинок, дощування, налив головки -> надлишок після опадів
 * 4. Поле №4 — Кавун: 8 га, супіщаний, краплинне, налив плодів -> наближення до порогу
 */
export const createInitialDemoStationConfigs = (): {
  sensorColumns: string[];
  selectedSensors: string[];
  sensorLabels: Record<string, string>;
  sensorCalibrations: Record<string, SensorCalibration>;
  preIrrigationThresholds: Record<string, number>;
} => {
  const sensorColumns = [...DEMO_SENSOR_COLUMNS];

  const sensorLabels: Record<string, string> = {
    'Датчик вологості №1': 'Поле №1 — Перець',
    'Датчик вологості №2': 'Поле №2 — Томати',
    'Датчик вологості №3': 'Поле №3 — Капуста',
    'Датчик вологості №4': 'Поле №4 — Кавун',
  };

  const sensorCalibrations: Record<string, SensorCalibration> = {
    'Датчик вологості №1': {
      stationId: '1',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'loam',
      agronomicPoints: createDemoCalibrationPoints(0),
      agronomicSettings: {
        cropId: 'pepper',
        stageId: 'fruit_set',
        cultivationType: 'open_field',
        plantingDate: '2027-04-27', // Day 80/120 on 2027-07-15 -> fruit_set
        vegetationDays: 120,
        autoStage: true,
        thresholdMode: 'dynamic',
        autoThreshold: true,
      },
      irrigationSystem: {
        method: 'drip',
        areaHa: 5,
        targetVwcPct: 30,
        efficiency: 0.9,
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFractionMode: 'manual',
        wettedFraction: 0.5,
        flowM3H: 80,
      },
      allowableDepletionPct: 25,
      batteryCorrection: BATTERY_CORRECTION,
    },
    'Датчик вологості №2': {
      stationId: '2',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'loam',
      agronomicPoints: createDemoCalibrationPoints(8),
      agronomicSettings: {
        cropId: 'tomato',
        stageId: 'fruit_set',
        cultivationType: 'open_field',
        plantingDate: '2027-05-05', // Day 72/110 on 2027-07-15 -> fruit_set
        vegetationDays: 110,
        autoStage: true,
        thresholdMode: 'dynamic',
        autoThreshold: true,
      },
      irrigationSystem: {
        method: 'drip',
        areaHa: 10,
        targetVwcPct: 30,
        efficiency: 0.9,
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFractionMode: 'manual',
        wettedFraction: 0.5,
        flowM3H: 140,
      },
      allowableDepletionPct: 30,
      batteryCorrection: BATTERY_CORRECTION,
    },
    'Датчик вологості №3': {
      stationId: '3',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'clay_loam',
      agronomicPoints: createDemoCalibrationPoints(-6),
      agronomicSettings: {
        cropId: 'cabbage',
        stageId: 'head_fill',
        cultivationType: 'open_field',
        plantingDate: '2027-05-03', // Day 74/100 on 2027-07-15 -> head_fill
        vegetationDays: 100,
        autoStage: true,
        thresholdMode: 'dynamic',
        autoThreshold: true,
      },
      irrigationSystem: {
        method: 'sprinkler',
        areaHa: 15,
        targetVwcPct: 35,
        efficiency: 0.75,
        vwcCoverageBasis: 'field_average',
        wettedFractionMode: 'manual',
        wettedFraction: 1.0,
        flowM3H: 180,
      },
      allowableDepletionPct: 35,
      batteryCorrection: BATTERY_CORRECTION,
    },
    'Датчик вологості №4': {
      stationId: '4',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'sandy_loam',
      agronomicPoints: createDemoCalibrationPoints(12),
      agronomicSettings: {
        cropId: 'watermelon',
        stageId: 'fruit_fill',
        cultivationType: 'open_field',
        plantingDate: '2027-05-17', // Day 60/85 on 2027-07-15 -> fruit_fill
        vegetationDays: 85,
        autoStage: true,
        thresholdMode: 'dynamic',
        autoThreshold: true,
      },
      irrigationSystem: {
        method: 'drip',
        areaHa: 8,
        targetVwcPct: 22,
        efficiency: 0.9,
        vwcCoverageBasis: 'local_wetted_zone',
        wettedFractionMode: 'manual',
        wettedFraction: 0.45,
        flowM3H: 110,
      },
      allowableDepletionPct: 35,
      batteryCorrection: BATTERY_CORRECTION,
    },
  };

  const preIrrigationThresholds: Record<string, number> = {
    'Датчик вологості №1': 75,
    'Датчик вологості №2': 70,
    'Датчик вологості №3': 65,
    'Датчик вологості №4': 65,
  };

  return {
    sensorColumns,
    selectedSensors: [...sensorColumns],
    sensorLabels,
    sensorCalibrations,
    preIrrigationThresholds,
  };
};

// Diurnal hourly ET0 weights (24h, slots T01:00..T24:00 = next day T00:00)
// Sums to exactly 1.000; afternoon (12:00-24:00) holds ~59.5% of daily ET0.
const HOURLY_ET0_WEIGHTS: readonly number[] = [
  0.004, // 00-01
  0.003, // 01-02
  0.003, // 02-03
  0.003, // 03-04
  0.004, // 04-05
  0.010, // 05-06
  0.025, // 06-07
  0.044, // 07-08
  0.062, // 08-09
  0.075, // 09-10
  0.084, // 10-11
  0.088, // 11-12
  0.095, // 12-13
  0.098, // 13-14
  0.096, // 14-15
  0.087, // 15-16
  0.074, // 16-17
  0.056, // 17-18
  0.036, // 18-19
  0.021, // 19-20
  0.013, // 20-21
  0.008, // 21-22
  0.006, // 22-23
  0.005, // 23-24
];

const addDaysIso = (baseYear: number, baseMonth0: number, baseDay: number, deltaDays: number): string => {
  const dt = new Date(baseYear, baseMonth0, baseDay + deltaDays);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
};

/**
 * Generates deterministic modeled summer July 2027 weather data (hourly + 7-day daily)
 * anchored to `DEMO_REFERENCE_NOW_MS`. Never calls Open-Meteo or any external API.
 */
export const generateDemoWeatherData = (
  referenceNowMs: number = DEMO_REFERENCE_NOW_MS
): ETData => {
  const refDate = new Date(referenceNowMs);
  const utcOffsetSeconds = -refDate.getTimezoneOffset() * 60;
  let resolvedTz: string | undefined;
  try {
    resolvedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    resolvedTz = undefined;
  }

  const dailyProfiles: Array<{
    et0: number;
    precip: number;
    prob: number;
    tMax: number;
    tMin: number;
    rad: number;
  }> = [
    { et0: 4.8, precip: 0.0, prob: 10, tMax: 28.2, tMin: 16.4, rad: 24.6 }, // 2027-07-15 (Today)
    { et0: 5.1, precip: 0.0, prob: 15, tMax: 29.4, tMin: 17.1, rad: 25.8 }, // 2027-07-16 (Tomorrow)
    { et0: 5.0, precip: 0.0, prob: 15, tMax: 28.8, tMin: 16.9, rad: 25.1 }, // 2027-07-17
    { et0: 4.7, precip: 0.0, prob: 20, tMax: 27.3, tMin: 16.0, rad: 23.4 }, // 2027-07-18
    { et0: 4.9, precip: 0.0, prob: 15, tMax: 28.1, tMin: 16.5, rad: 24.2 }, // 2027-07-19
    { et0: 4.6, precip: 1.2, prob: 25, tMax: 26.4, tMin: 15.6, rad: 22.1 }, // 2027-07-20
    { et0: 4.8, precip: 0.0, prob: 10, tMax: 27.6, tMin: 16.1, rad: 24.0 }, // 2027-07-21
  ];

  const dailyForecast: DailyWeatherForecast[] = dailyProfiles.map((p, idx) => ({
    date: addDaysIso(DEMO_REFERENCE_YEAR, DEMO_REFERENCE_MONTH_INDEX, DEMO_REFERENCE_DAY, idx),
    et0: p.et0,
    precipitationSum: p.precip,
    precipitationProbabilityMax: p.prob,
    tempMax: p.tMax,
    tempMin: p.tMin,
    shortwaveRadiationSum: p.rad,
  }));

  const hourlyForecast: HourlyWeatherForecast[] = [];
  // Generate 48h of hourly slots covering today (T01:00..T23:00 + tomorrow T00:00) and tomorrow
  for (let dayIdx = 0; dayIdx < 2; dayIdx++) {
    const dayDate = dailyForecast[dayIdx].date;
    const nextDate = dailyForecast[dayIdx + 1].date;
    const dayEt0 = dailyForecast[dayIdx].et0 ?? 4.8;
    const dayProb = dailyForecast[dayIdx].precipitationProbabilityMax ?? 10;

    for (let h = 1; h <= 24; h++) {
      const slotTime = h < 24 ? `${dayDate}T${pad2(h)}:00` : `${nextDate}T00:00`;
      const weight = HOURLY_ET0_WEIGHTS[h - 1] ?? 0;
      hourlyForecast.push({
        time: slotTime,
        et0: parseFloat((dayEt0 * weight).toFixed(4)),
        precipitation: 0,
        precipitationProbability: dayProb,
      });
    }
  }

  return {
    current: dailyForecast[0].et0,
    tomorrow: dailyForecast[1].et0,
    weekly: dailyForecast.map((d) => ({ date: d.date, value: d.et0 })),
    dailyForecast,
    hourlyForecast,
    currentWeather: {
      temperatureC: 26.4,
      relativeHumidityPct: 52,
      windSpeedKmh: 9,
      weatherCode: 1,
      time: `${DEMO_REFERENCE_ISO_DATE}T12:00`,
    },
    timezone: resolvedTz,
    utcOffsetSeconds,
    unit: 'мм',
    sunrise: dailyForecast.map((d) => `${d.date}T05:08`),
    sunset: dailyForecast.map((d) => `${d.date}T20:54`),
    fetchedAt: referenceNowMs,
    weatherState: 'fresh',
  };
};

interface ModeledEvent {
  /** Hours before DEMO_REFERENCE_NOW_MS when event starts (e.g. 96 = 4 days ago) */
  startHoursAgo: number;
  /** Duration of wetting ramp in hours */
  durationHours: number;
  /** Peak VWC reached at end of event (% VWC) */
  peakVwc: number;
  /** Event type (affects slight soil cooling & drainage curve) */
  kind: 'irrigation' | 'rain';
}

interface FieldTelemetrySpec {
  sensorKey: string;
  initialVwc14dAgo: number;
  /** Target exact VWC at DEMO_REFERENCE_NOW_MS (calibrated via smooth drying rate) */
  finalVwcAtNow: number;
  /** Mean daily VWC drop during dry sunny summer days (% VWC / day) */
  dailyDryDropVwc: number;
  /** Field capacity for post-wetting gravitational drainage settling */
  fcVwc: number;
  /** Saturation limit */
  satVwc: number;
  /** Base soil temperature (°C) */
  baseTempC: number;
  /** Diurnal soil temperature amplitude (°C) */
  tempAmpC: number;
  /** Initial corrected battery voltage 14 days ago (V) */
  battStartV: number;
  /** Final corrected battery voltage at now (V) */
  battEndV: number;
  /** Chronological modeled irrigation / rainfall events */
  events: ModeledEvent[];
}

const DEMO_FIELD_TELEMETRY_SPECS: readonly FieldTelemetrySpec[] = [
  {
    // Поле №1 — Перець (loam: FC 30%, PWP 15%, SAT 46%, threshold ~26.3%)
    // Last irrigated ~3.8 days ago -> steadily depleted below threshold to 24.4% VWC -> irrigate_now
    sensorKey: 'Датчик вологості №1',
    initialVwc14dAgo: 28.4,
    finalVwcAtNow: 24.4,
    dailyDryDropVwc: 1.48,
    fcVwc: 30,
    satVwc: 46,
    baseTempC: 21.8,
    tempAmpC: 2.3,
    battStartV: 4.13,
    battEndV: 4.07,
    events: [
      { startHoursAgo: 294, durationHours: 4.5, peakVwc: 30.8, kind: 'irrigation' },
      { startHoursAgo: 198, durationHours: 4.5, peakVwc: 30.9, kind: 'irrigation' },
      { startHoursAgo: 102, durationHours: 4.5, peakVwc: 30.6, kind: 'irrigation' },
    ],
  },
  {
    // Поле №2 — Томати (loam: FC 30%, PWP 15%, SAT 46%, threshold ~25.8%)
    // Irrigated yesterday morning -> settled just under FC at 29.8% VWC -> optimal (next irrigation in 3 days)
    sensorKey: 'Датчик вологості №2',
    initialVwc14dAgo: 27.6,
    finalVwcAtNow: 29.8,
    dailyDryDropVwc: 1.38,
    fcVwc: 30,
    satVwc: 46,
    baseTempC: 21.4,
    tempAmpC: 2.1,
    battStartV: 4.16,
    battEndV: 4.11,
    events: [
      { startHoursAgo: 312, durationHours: 5.0, peakVwc: 31.1, kind: 'irrigation' },
      { startHoursAgo: 216, durationHours: 5.0, peakVwc: 31.0, kind: 'irrigation' },
      { startHoursAgo: 120, durationHours: 5.0, peakVwc: 31.0, kind: 'irrigation' },
      { startHoursAgo: 28, durationHours: 4.5, peakVwc: 31.4, kind: 'irrigation' },
    ],
  },
  {
    // Поле №3 — Капуста (clay_loam: FC 35%, PWP 20%, SAT 49%, sprinkler)
    // Heavy summer storm evening before "now" -> raised VWC to ~44.6%, draining smoothly to 41.6% (> FC, < SAT) -> overwet
    sensorKey: 'Датчик вологості №3',
    initialVwc14dAgo: 32.8,
    finalVwcAtNow: 41.6,
    dailyDryDropVwc: 1.18,
    fcVwc: 35,
    satVwc: 49,
    baseTempC: 20.6,
    tempAmpC: 1.9,
    battStartV: 4.08,
    battEndV: 4.02,
    events: [
      { startHoursAgo: 246, durationHours: 5.5, peakVwc: 36.2, kind: 'irrigation' },
      { startHoursAgo: 132, durationHours: 3.0, peakVwc: 35.8, kind: 'rain' },
      { startHoursAgo: 17, durationHours: 3.5, peakVwc: 44.6, kind: 'rain' },
    ],
  },
  {
    // Поле №4 — Кавун (sandy_loam: FC 22%, PWP 10%, SAT 41%, threshold ~17.5%)
    // Irrigated 3 days ago -> smoothly approaching threshold at 18.7% VWC -> prepare (next irrigation tomorrow)
    sensorKey: 'Датчик вологості №4',
    initialVwc14dAgo: 20.4,
    finalVwcAtNow: 18.7,
    dailyDryDropVwc: 1.05,
    fcVwc: 22,
    satVwc: 41,
    baseTempC: 22.4,
    tempAmpC: 2.6,
    battStartV: 4.05,
    battEndV: 3.98,
    events: [
      { startHoursAgo: 270, durationHours: 3.5, peakVwc: 22.8, kind: 'irrigation' },
      { startHoursAgo: 174, durationHours: 3.5, peakVwc: 22.7, kind: 'irrigation' },
      { startHoursAgo: 78, durationHours: 3.5, peakVwc: 22.5, kind: 'irrigation' },
    ],
  },
];

/**
 * Simulates a physically smooth 14-day VWC series for a single demo field:
 * - Diurnal transpiration cycle (faster drying during sunny daytime, steady overnight)
 * - Smooth wetting ramps during modeled irrigation/rain events
 * - Gravitational drainage settling when VWC > FC
 * - Zero unmodeled random spikes
 */
const simulateFieldVwcSeries = (
  spec: FieldTelemetrySpec,
  timestamps: number[],
  referenceNowMs: number
): { vwcSeries: number[]; wettingIntensity: number[] } => {
  const n = timestamps.length;
  const vwcSeries = new Array<number>(n);
  const wettingIntensity = new Array<number>(n).fill(0);
  const dtHours = DEMO_INTERVAL_MINUTES / 60;

  let vwc = spec.initialVwc14dAgo;

  // Sort events chronologically (largest startHoursAgo -> smallest)
  const eventsAsc = [...spec.events].sort((a, b) => b.startHoursAgo - a.startHoursAgo);

  for (let i = 0; i < n; i++) {
    const ts = timestamps[i];
    const hoursAgo = (referenceNowMs - ts) / 3_600_000;
    const d = new Date(ts);
    const hourOfDay = d.getHours() + d.getMinutes() / 60;

    // Check if inside any modeled wetting event
    let activeEvent: ModeledEvent | null = null;
    for (let eIdx = 0; eIdx < eventsAsc.length; eIdx++) {
      const ev = eventsAsc[eIdx];
      const endHoursAgo = ev.startHoursAgo - ev.durationHours;
      if (hoursAgo <= ev.startHoursAgo && hoursAgo >= endHoursAgo) {
        activeEvent = ev;
        break;
      }
    }

    if (activeEvent) {
      const endHoursAgo = activeEvent.startHoursAgo - activeEvent.durationHours;
      const remainingSteps = Math.max(1, Math.round((hoursAgo - endHoursAgo) / dtHours));
      const gap = Math.max(0, activeEvent.peakVwc - vwc);
      // Smooth S-curve approach toward event peak
      const progress = 1 - (hoursAgo - endHoursAgo) / activeEvent.durationHours;
      const stepFactor = Math.min(1, (1 / remainingSteps) * (0.85 + 0.3 * Math.sin(progress * Math.PI)));
      vwc = Math.min(spec.satVwc, vwc + gap * stepFactor);
      wettingIntensity[i] = 1;
    } else {
      // Diurnal transpiration factor (average = 1.0 over 24h)
      const solarFactor =
        hourOfDay >= 6 && hourOfDay <= 20
          ? 0.25 + 1.48 * Math.pow(Math.sin(((hourOfDay - 6) / 14) * Math.PI), 1.4)
          : 0.14;
      // Gentle day-to-day summer weather modulation (+/-8%)
      const dayMod = 1 + 0.08 * Math.sin((hoursAgo / 24) * 0.9);
      const etDrop = (spec.dailyDryDropVwc / 24) * dtHours * solarFactor * dayMod;

      // Gravitational drainage above FC (exponential decay toward FC)
      let drainageDrop = 0;
      if (vwc > spec.fcVwc) {
        const excess = vwc - spec.fcVwc;
        // Heavy clay loam (Field 3) drains slower after heavy storm than sandy/loam soils
        const drainageHalfLifeHours = spec.fcVwc >= 34 ? 19 : 5.5;
        drainageDrop = excess * (1 - Math.pow(0.5, dtHours / drainageHalfLifeHours));
      }

      vwc = Math.max(5, vwc - etDrop - drainageDrop);
    }

    vwcSeries[i] = vwc;
  }

  // Smoothly align the final segment after the last event so the endpoint at DEMO_REFERENCE_NOW_MS
  // matches `spec.finalVwcAtNow` without introducing any jump or discontinuity.
  const lastEv = eventsAsc[eventsAsc.length - 1];
  const lastEventEndMs = lastEv
    ? referenceNowMs - (lastEv.startHoursAgo - lastEv.durationHours) * 3_600_000
    : timestamps[0];
  let anchorIdx = timestamps.findIndex((t) => t >= lastEventEndMs);
  if (anchorIdx < 0 || anchorIdx >= n - 2) {
    anchorIdx = Math.max(0, n - 48);
  }

  const endError = spec.finalVwcAtNow - vwcSeries[n - 1];
  const span = Math.max(1, n - 1 - anchorIdx);
  for (let i = anchorIdx; i < n; i++) {
    const frac = (i - anchorIdx) / span;
    vwcSeries[i] = Math.max(
      5,
      Math.min(spec.satVwc, vwcSeries[i] + endError * frac)
    );
  }

  return { vwcSeries, wettingIntensity };
};

/**
 * Generates 14 days of coherent 15-minute telemetry rows (`SheetRow[]`) for Harvest Demo Farm.
 */
export const generateDemoFarmTelemetry = (
  calibrations: Record<string, SensorCalibration>,
  referenceNowMs: number = DEMO_REFERENCE_NOW_MS
): { rows: SheetRow[]; dateCol: string; dateBounds: SheetDateBounds } => {
  const intervalMs = DEMO_INTERVAL_MINUTES * 60_000;
  const totalSteps = Math.round((DEMO_TELEMETRY_DAYS * 24 * 60) / DEMO_INTERVAL_MINUTES);
  const startMs = referenceNowMs - totalSteps * intervalMs;

  const timestamps: number[] = [];
  for (let i = 0; i <= totalSteps; i++) {
    timestamps.push(startMs + i * intervalMs);
  }

  // Pre-compute per-sensor VWC series & calibrations
  const perSensor = DEMO_FIELD_TELEMETRY_SPECS.map((spec) => {
    const cal = calibrations[spec.sensorKey];
    const soil = getSoilTypeById(cal?.soilTypeId).thresholds;
    const points = cal?.agronomicPoints || getSuggestedAgronomicPoints('SEN0308');
    const sim = simulateFieldVwcSeries(spec, timestamps, referenceNowMs);
    return {
      spec,
      soil,
      points,
      vwcSeries: sim.vwcSeries,
      wettingIntensity: sim.wettingIntensity,
    };
  });

  const rows: SheetRow[] = new Array(timestamps.length);

  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const formattedTs = formatDemoTimestamp(ts);
    const frac = i / Math.max(1, timestamps.length - 1);
    const d = new Date(ts);
    const hourOfDay = d.getHours() + d.getMinutes() / 60;
    const dayIndexFloat = (ts - startMs) / 86_400_000;

    const row: SheetRow = {
      [DEMO_DATE_COLUMN]: formattedTs,
    };

    for (let s = 0; s < perSensor.length; s++) {
      const { spec, soil, points, vwcSeries, wettingIntensity } = perSensor[s];
      const key = spec.sensorKey;
      const vwc = vwcSeries[i];
      const rawAdc = vwcToRawAdc(vwc, points, soil);

      // Soil temperature: smooth diurnal wave peaking around 16:00 + slight cooling during wetting
      const tempWave =
        spec.baseTempC +
        spec.tempAmpC * Math.sin(((hourOfDay - 9.5) / 24) * 2 * Math.PI) +
        0.6 * Math.sin(dayIndexFloat * 0.45 + s * 0.7) -
        wettingIntensity[i] * 0.9;
      const tempRounded = parseFloat(tempWave.toFixed(1));

      // Realistic Li-ion discharge over 14 days with tiny thermal voltage ripple
      const correctedV =
        spec.battStartV +
        (spec.battEndV - spec.battStartV) * frac +
        0.008 * Math.sin(((hourOfDay - 10) / 24) * 2 * Math.PI);
      const rawVoltage = parseFloat((correctedV / BATTERY_CORRECTION).toFixed(3));

      row[key] = rawAdc;
      row[`ts_${key}`] = formattedTs;
      row[`temp_${key}`] = tempRounded;
      row[`voltage_${key}`] = rawVoltage;
    }

    rows[i] = row;
  }

  const dateBounds: SheetDateBounds = {
    minTs: startMs,
    maxTs: referenceNowMs,
    minDate: toLocalYmd(startMs),
    maxDate: toLocalYmd(referenceNowMs),
    totalRows: rows.length,
  };

  return {
    rows,
    dateCol: DEMO_DATE_COLUMN,
    dateBounds,
  };
};

/**
 * Builds a complete, isolated initial Harvest Demo Farm dataset.
 */
export const createInitialDemoFarmBundle = (
  referenceNowMs: number = DEMO_REFERENCE_NOW_MS
): DemoFarmInitialBundle => {
  const config = createInitialDemoStationConfigs();
  const telemetry = generateDemoFarmTelemetry(config.sensorCalibrations, referenceNowMs);
  const weather = generateDemoWeatherData(referenceNowMs);

  return {
    enterprise: { ...DEMO_FARM_ENTERPRISE },
    location: { ...DEMO_FARM_LOCATION },
    ...config,
    ...telemetry,
    weather,
    referenceNowMs,
  };
};

export interface SimulateDemoIrrigationParams {
  rows: SheetRow[];
  sensorKey: string;
  calibration: SensorCalibration;
  /** Modeled gross application norm in m³/ha */
  appliedM3Ha: number;
  referenceNowMs?: number;
}

export interface SimulateDemoIrrigationOutput {
  updatedRows: SheetRow[];
  event: DemoSimulatedIrrigationEvent;
}

/**
 * Simulates applying a modeled irrigation norm (`appliedM3Ha`) to a demo field.
 * Converts gross field application norm -> effective local root-zone water replenishment
 * using the field's REAL agronomic parameters (efficiency, wetted fraction / coverage basis,
 * root depth, and soil saturation cap) and updates the final wetting-response ramp of the
 * isolated demo telemetry so all forecasts, statuses, and norms recalculate through the real engine.
 */
export const applySimulatedIrrigationToDemoRows = ({
  rows,
  sensorKey,
  calibration,
  appliedM3Ha,
  referenceNowMs = DEMO_REFERENCE_NOW_MS,
}: SimulateDemoIrrigationParams): SimulateDemoIrrigationOutput => {
  if (!rows.length || !Number.isFinite(appliedM3Ha) || appliedM3Ha <= 0) {
    return {
      updatedRows: rows,
      event: {
        id: `sim_${Date.now()}`,
        sensorKey,
        appliedM3Ha: 0,
        appliedTotalM3: null,
        appliedGrossMm: 0,
        previousVwc: 0,
        resultingVwc: 0,
        simulatedAtLabel: formatDemoTimestamp(referenceNowMs),
      },
    };
  }

  const agro = resolveStationAgronomics(calibration, undefined, {
    dailyEtcMm: null,
    weatherValid: false,
    referenceDate: new Date(referenceNowMs),
  });
  const spatial = resolveSpatialWaterBalanceParams(calibration);
  const soil = agro.soilThresholds;
  const points = calibration.agronomicPoints || getSuggestedAgronomicPoints(calibration.model || 'SEN0308');

  const lastRow = rows[rows.length - 1];
  const currentRaw = Number(lastRow[sensorKey]);
  const currentVwcRes = convertRawAdcToVwc(currentRaw, points, soil);
  const previousVwc = currentVwcRes.vwc ?? soil.fc;

  const sys = calibration.irrigationSystem;
  const method = sys?.method || 'drip';
  const defaultEff = method === 'sprinkler' ? 0.75 : method === 'surface' ? 0.6 : 0.9;
  const efficiency =
    typeof sys?.efficiency === 'number' && Number.isFinite(sys.efficiency) && sys.efficiency > 0 && sys.efficiency <= 1
      ? sys.efficiency
      : defaultEff;

  // Inverse of computeIrrigationRecommendation:
  // grossMm = appliedM3Ha / 10
  // fieldNetMm = grossMm * efficiency
  // localNetMm = fieldNetMm / effectiveWettedFactor (concentrated into wetted strip for local drip)
  const appliedGrossMm = appliedM3Ha / 10;
  const fieldNetMm = appliedGrossMm * efficiency;
  const effectiveWettedFactor =
    spatial.vwcCoverageBasis === 'local_wetted_zone' ? spatial.fw : 1.0;
  const localNetMm = fieldNetMm / effectiveWettedFactor;
  const rootDepthMm = Math.max(50, agro.rootDepthCm * 10);
  const deltaVwcPct = (localNetMm / rootDepthMm) * 100;

  // Physically capped at soil saturation (SAT)
  const resultingVwc = parseFloat(Math.min(soil.sat, Math.max(previousVwc, previousVwc + deltaVwcPct)).toFixed(1));

  // Smoothly apply wetting response over the last 6 intervals (90 min) so the moisture chart shows
  // a realistic irrigation wetting curve rather than an artificial single-point discontinuity.
  const rampSteps = Math.min(6, rows.length);
  const startIdx = rows.length - rampSteps;
  const updatedRows = rows.map((row, idx) => {
    if (idx < startIdx) return row;
    const stepFrac = (idx - startIdx + 1) / rampSteps;
    // Smooth ease-in-out S-curve
    const eased = stepFrac * stepFrac * (3 - 2 * stepFrac);
    const rowRaw = Number(row[sensorKey]);
    const rowVwc = convertRawAdcToVwc(rowRaw, points, soil).vwc ?? previousVwc;
    const nextVwc = Math.min(soil.sat, rowVwc + (resultingVwc - previousVwc) * eased);
    const nextRaw = vwcToRawAdc(nextVwc, points, soil);
    const prevTemp = Number(row[`temp_${sensorKey}`]);
    const cooledTemp = Number.isFinite(prevTemp)
      ? parseFloat((prevTemp - 0.6 * eased).toFixed(1))
      : row[`temp_${sensorKey}`];

    return {
      ...row,
      [sensorKey]: nextRaw,
      ...(cooledTemp !== undefined ? { [`temp_${sensorKey}`]: cooledTemp } : {}),
    };
  });

  const areaHa =
    typeof sys?.areaHa === 'number' && Number.isFinite(sys.areaHa) && sys.areaHa > 0
      ? sys.areaHa
      : null;
  const appliedTotalM3 =
    areaHa !== null ? parseFloat((appliedM3Ha * areaHa).toFixed(1)) : null;

  return {
    updatedRows,
    event: {
      id: `sim_${sensorKey}_${Date.now()}`,
      sensorKey,
      appliedM3Ha: parseFloat(appliedM3Ha.toFixed(1)),
      appliedTotalM3,
      appliedGrossMm: parseFloat(appliedGrossMm.toFixed(1)),
      previousVwc: parseFloat(previousVwc.toFixed(1)),
      resultingVwc,
      simulatedAtLabel: formatDemoTimestamp(referenceNowMs),
    },
  };
};
