export type SheetRow = Record<string, string | number>;

export type MoistureState =
  | 'AIR'
  | 'DRY'
  | 'WILTING'
  | 'OPTIMAL'
  | 'SATURATED'
  | 'OVERWET'
  | 'OUT_OF_RANGE';

export type SensorModel = 'V1.2' | 'SEN0308';

export type InterpretationMode = 'relative' | 'agronomic';

export type CultivationType = 'open_field' | 'greenhouse';

export interface AgronomicCalibrationPoints {
  useExperimentalCurve?: boolean; // True: built-in experimental SEN0308 RAW->VWC table; False: manual 3-point
  rawSat?: number; // RAW ADC at saturated soil (SAT)
  rawFc?: number;  // RAW ADC after drainage to Field Capacity (FC)
  rawPwp?: number; // RAW ADC at Permanent Wilting Point (PWP)
  rawAir?: number; // Optional RAW ADC above which sensor is in open air
  verified?: boolean; // Whether physical calibration was confirmed
}

export interface SoilThresholds {
  pwp: number; // Permanent Wilting Point (% VWC)
  fc: number;  // Field Capacity (% VWC)
  sat: number; // Saturation (% VWC)
  dry?: number;
  wilting?: number;
  optimal?: number;
  overwet?: number;
}

export interface SoilType {
  id: string;
  name: string;
  soilFactor: number; // K_ґрунту: sandy 1.10 -> clay 0.90
  isIndividual?: boolean; // True for peat / custom substrates
  thresholds: SoilThresholds;
}

export interface CropStage {
  id: string;
  name: string;
  p: number; // FAO-56 depletion fraction for this stage (0.15..0.65)
  kc: number; // FAO-56 crop coefficient Kc
  rootDepthCm: number; // Active root depth Zr (cm)
}

export interface CropDefinition {
  id: string;
  name: string;
  baseP: number; // Base FAO-56 p coefficient
  defaultVegetationDays: number; // Standard vegetation period in days (open field / greenhouse main crop)
  defaultNurseryDays: number; // Standard seedling period in days (greenhouse nursery mode)
  stageFractions: [number, number, number, number, number]; // Cumulative end fractions for the 5 FAO-56 stages
  stages: CropStage[];
}

export interface StationFieldCoords {
  lat: number;
  lon: number;
  label?: string;
}

export interface StationAgronomicSettings {
  cropId?: string;
  stageId?: string;
  cultivationType?: CultivationType;
  isNurseryMode?: boolean; // Greenhouse nursery mode for seedlings/transplants
  plantingDate?: string; // ISO date YYYY-MM-DD (planting or sowing date)
  vegetationDays?: number; // Total vegetation or nursery duration in days (7..365)
  autoStage?: boolean; // True: automatically calculate growth stage from plantingDate & vegetationDays
  rootDepthCm?: number; // Override Zr (cm)
  customP?: number; // Override stage p
  customKc?: number; // Override stage Kc
  customSoilFactor?: number; // Override K_ґрунту
  greenhouseFactor?: number; // Greenhouse microclimate ET0 adjustment factor K_тепл (default 0.75)
  autoThreshold?: boolean; // True: θ_пп = FC - p_скор*(FC - PWP); False: manual AW%
  fieldCoords?: StationFieldCoords;
}

export interface SensorCalibration {
  stationId?: string;
  model?: SensorModel;
  mode?: InterpretationMode; // 'relative' (uncalibrated index) | 'agronomic' (3-level FAO-56)
  // Level 1 (Relative mode manual override)
  useCustomRange?: boolean;
  airAdc?: number; // Raw ADC threshold for AIR (lost soil contact)
  dryAdc?: number; // Raw ADC value for dry sensor (0%)
  wetAdc?: number; // Raw ADC value for wet sensor (100%)
  // Levels 1–3 (Agronomic mode: FAO-56)
  soilTypeId?: string; // Key from SOIL_TYPES
  customSoilThresholds?: { pwp: number; fc: number; sat: number };
  agronomicPoints?: AgronomicCalibrationPoints;
  agronomicSettings?: StationAgronomicSettings;
  allowableDepletionPct?: number; // MAD / p (%), e.g., 40 => pre-irrigation threshold = 60% AW
  cropName?: string; // Optional freeform note or resolved crop label
  // Battery voltage calibration (Column F -> corrected voltage -> Li-ion % curve)
  batteryCorrection?: number; // Default 2.0 / 2.2 (~0.909091) for TX v6.0 divider 1:2
}

export type BatteryStatus =
  | 'normal'       // 51–100% (Зелений — Нормальний)
  | 'sufficient'   // 21–50%  (Салатовий — Достатній)
  | 'low'          // 11–20%  (Жовтий — Низький)
  | 'critical'     // 0–10%   (Червоний — Критичний)
  | 'unknown'      // Немає даних (Сірий — Невідомий)
  | 'disconnected'; // > 15 хв без зв'язку (Сірий — Немає зв'язку)

export interface BatteryCalculationResult {
  receivedVoltage: number;
  correctedVoltage: number;
  battery: number;
}

export interface BatteryEvaluation {
  percent: number | null;
  receivedVoltage: number | null;
  correctedVoltage: number | null;
  legacyBattery: number | null;
  correction: number;
  status: BatteryStatus;
  statusLabelUk: string;
  isUncalibrated: boolean;
  isDisconnected: boolean;
}

export interface MoistureEvaluation {
  mode: InterpretationMode;
  state: MoistureState;
  /** Primary metric: AW% (unclamped >100%) in agronomic mode, or 0..100 index in relative mode */
  index: number | null;
  /** Estimated volumetric water content (% VWC) in agronomic mode */
  vwc: number | null;
  /** Available Water (% relative to FC/PWP; can exceed 100% after rain/irrigation) */
  awPercent: number | null;
  /** Pre-irrigation threshold in AW% (100 - allowableDepletionPct) */
  preIrrigationAwPct?: number;
  /** Allowable depletion (MAD, %) */
  allowableDepletionPct?: number;
  /** Equivalent VWC (%) at the pre-irrigation threshold (θ_пп) */
  thresholdVwc?: number | null;
  /** Equivalent AW% at saturation (SAT) for diagnostic reference */
  satAwPercent?: number | null;
  /** Soil metadata in agronomic mode */
  soilId?: string;
  soilName?: string;
  soilFactor?: number;
  soilThresholds?: { pwp: number; fc: number; sat: number };
  /** Resolved FAO-56 crop/stage parameters */
  cropId?: string;
  cropName?: string;
  stageId?: string;
  stageName?: string;
  cultivationType?: CultivationType;
  isNurseryMode?: boolean;
  plantingDate?: string;
  vegetationDays?: number;
  daysSincePlanting?: number | null;
  stageProgressPct?: number | null;
  isAutoStage?: boolean;
  adjustedP?: number;
  kc?: number;
  rootDepthCm?: number;
  /** Current water reserve above threshold in mm (W) */
  waterReserveMm?: number | null;
  calibrationVerified?: boolean;
  rawAdc: number;
  model: SensorModel;
  modelName: string;
  labelUk: string;
  colorClass: string;
  badgeBgClass: string;
  descriptionUk: string;
  needsWatering: boolean;
}

export interface DailyWeatherForecast {
  date: string; // YYYY-MM-DD
  et0: number; // mm/day
  precipitationSum: number; // mm/day
  precipitationProbabilityMax: number; // 0..100 %
  tempMax: number; // °C
  tempMin: number; // °C
  shortwaveRadiationSum: number; // MJ/m²
}

export interface WaterBalanceDay {
  dayIndex: number; // 0 = initial, 1..7 = forecast days
  date: string;
  labelUk: string;
  et0: number;
  effectiveEt0?: number; // ET0 adjusted by K_тепл for greenhouse (= et0 in open field)
  etc: number; // mm
  precipitationRaw: number; // mm
  precipitationProb: number; // %
  effectiveRain: number; // mm (0 for greenhouse)
  waterRemainingMm: number; // W_i (mm above threshold; <= 0 triggers irrigation)
  projectedVwc: number; // % VWC
  projectedAwPct: number; // % AW
  needsIrrigation: boolean;
  tempMax: number;
  tempMin: number;
  greenhouseTempC?: number | null; // Live sensor temperature used for greenhouse ETc
}

export type ForecastStatus =
  | 'ok'
  | 'irrigate_soon'
  | 'irrigate_now'
  | 'rain_expected'
  | 'sensor_error'
  | 'not_calibrated';

export interface IrrigationForecastResult {
  status: ForecastStatus;
  statusLabelUk: string;
  nextIrrigationLabelUk: string;
  nextIrrigationDate: string | null;
  daysUntilIrrigation: number | null;
  currentVwc: number | null;
  thresholdVwc: number;
  fcVwc: number;
  pwpVwc: number;
  waterReserveMm: number | null;
  waterReserveM3Ha: number | null;
  dailyEtcToday: number | null;
  dailyEtcM3HaToday: number | null;
  adjustedP: number;
  kc: number;
  greenhouseFactor: number; // 1.0 for open_field, K_тепл (default 0.75) for greenhouse
  sensorTempC?: number | null; // Live station temperature (°C) used for greenhouse ETc
  rootDepthCm: number;
  cultivationType: CultivationType;
  isNurseryMode?: boolean;
  daysSincePlanting?: number | null;
  vegetationDays?: number | null;
  stageProgressPct?: number | null;
  isAutoStage?: boolean;
  cropName: string;
  stageName: string;
  soilName: string;
  days: WaterBalanceDay[];
  recommendationUk: string;
  alerts: string[];
}

export type MultiSensorChartDataPoint = {
  date: string;
  timestamp: number;
  [key: string]: any;
};

export interface SparklinePoint {
  timestamp: number;
  value: number;
}

export interface EnterpriseConfig {
  id: string;
  name: string;
  sheetId: string;
  sheetName: string;
  isDefault?: boolean;
}
