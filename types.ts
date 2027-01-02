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

export type CultivationType = 'open_field' | 'greenhouse' | 'orchard';

export type OrchardCropId = 'apple' | 'apricot' | 'sweet_cherry';

export type FutureOrchardCropId = 'pear' | 'plum' | 'peach' | 'walnut' | 'grape';

export type OrchardInterRowCover = 'bare_soil' | 'active_ground_cover';

export type OrchardSensorRole = 'primary_timing' | 'deep_percolation';

export type OrchardPhaseId =
  | 'dormancy'
  | 'budbreak'
  | 'flowering'
  | 'fruit_set'
  | 'initial_fruit_growth'
  | 'intensive_fruit_fill'
  | 'fruit_growth_s1'
  | 'pit_hardening_s2'
  | 'intensive_fruit_fill_s3'
  | 'ripening'
  | 'early_postharvest'
  | 'late_postharvest'
  | 'leaf_fall'
  | 'active_shoot_growth'
  | 'late_season_hardening';

export interface OrchardPhenologyDates {
  budbreakDate?: string;        // YYYY-MM-DD
  floweringDate?: string;       // YYYY-MM-DD
  fruitSetDate?: string;        // YYYY-MM-DD
  fruitGrowthDate?: string;     // YYYY-MM-DD (Apple initial / Stone S1)
  pitHardeningDate?: string;    // YYYY-MM-DD (Stone S2)
  fruitFillDate?: string;       // YYYY-MM-DD (Apple intensive / Stone S3)
  ripeningDate?: string;        // YYYY-MM-DD
  harvestDate?: string;         // YYYY-MM-DD (starts early post-harvest)
  bloomDate?: string;           // YYYY-MM-DD (alias for floweringDate)
  postHarvestEndDate?: string;  // YYYY-MM-DD (end of early post-harvest / start of late post-harvest)
  latePostharvestDate?: string; // YYYY-MM-DD
  leafFallDate?: string;        // YYYY-MM-DD
  dormancyStartDate?: string;   // YYYY-MM-DD (alias for dormancyDate)
  dormancyDate?: string;        // YYYY-MM-DD
  flowerBudStartDate?: string;  // YYYY-MM-DD (optional calendar start of flower bud differentiation)
  flowerBudEndDate?: string;    // YYYY-MM-DD (optional calendar end of flower bud differentiation)
}

export interface OrchardSettings {
  orchardName?: string;                 // Назва саду
  sectorName?: string;                  // Назва сектора зрошення
  cultivar?: string;                    // Сорт
  rootstock?: string;                   // Підщепа
  plantingYear?: number;                // Рік посадки (вік розраховується автоматично)
  isYoungOrchard?: boolean;             // Молодий (неплодоносний) vs плодоносний сад
  rowSpacingM?: number;                 // Відстань між рядами, м
  treeSpacingM?: number;                // Відстань між деревами, м
  actualTreeCount?: number;             // Фактична кількість дерев (пріоритет над розрахунковою)
  treeHeightM?: number;                 // Висота дерев, м
  canopyCoverPct?: number;              // Частка площі, вкрита кронами, %
  interRowCover?: OrchardInterRowCover; // Стан міжрядь: без травостою або активний травостій
  sensorDepthCm?: number;               // Глибина встановлення датчика, см (окремо від Zr!)
  sensorRole?: OrchardSensorRole;       // Роль датчика: основний (~1/3 Zr) або глибинний (~2/3 Zr)
  layerThicknessCm?: number;            // Товщина представницького шару для багатошарового розрахунку, см
  phaseSource?: 'manual' | 'calendar';  // Ручний вибір завжди має пріоритет над календарем
  manualPhaseId?: OrchardPhaseId;       // Вручну обрана фенофаза
  phenologyDates?: OrchardPhenologyDates;
  flowerBudDifferentiationActive?: boolean; // Паралельний період закладання та диференціації квіткових бруньок
  customPhaseThresholdAwPct?: number;   // Користувацьке перевизначення передполивного порогу фази (% AW)
  youngOrchardKcConfirmed?: boolean;    // Користувач підтвердив/уточнив Kc для молодого саду
  emittersPerTree?: number;             // Кількість крапельниць на 1 дерево
  emitterFlowLh?: number;               // Витрата однієї крапельниці, л/год
  dripLineFlowLhm?: number;             // Витрата крапельної лінії, л/год/м
  dripLinesPerRow?: number;             // Кількість крапельних ліній на ряд (1 або 2)
  targetAwPct?: number;                 // Цільова AW% після поливу (рекомендовано 80–90% як тестовий орієнтир)
  wettedFractionConfirmed?: boolean;    // Користувач підтвердив частку зволоженої площі fw для саду
}

export interface OrchardMultiLayerInput {
  sensorKey: string;
  depthCm: number;
  thicknessCm: number;
  fc: number;
  pwp: number;
  vwc: number;
  role?: OrchardSensorRole;
}

export interface OrchardMultiLayerResult {
  layerCount: number;
  totalThicknessCm: number;
  totalTawMm: number;
  totalAvailableWaterMm: number;
  weightedAwPct: number | null;
  totalDeficitToFcMm: number;
  deepPercolationDetected: boolean;
  layers: Array<{
    sensorKey: string;
    depthCm: number;
    thicknessCm: number;
    role?: OrchardSensorRole;
    awPct: number;
    tawMm: number;
    availableWaterMm: number;
    deficitToFcMm: number;
    isAboveFc: boolean;
  }>;
}

export type GreenhouseType = 'unheated' | 'heated';

export type GreenhouseCalibrationStatus =
  | 'calibrated'
  | 'experimental'
  | 'manual_etc'
  | 'not_applicable';

export type ThresholdMode = 'manual' | 'static' | 'dynamic';

export type StageDeterminationMethod = 'calendar' | 'hybrid_gdd' | 'manual';

export type KcCurveMode = 'stepped_phase' | 'smooth_fao2025';

export interface DailyAirTempRecord {
  date: string; // YYYY-MM-DD
  tempMax: number | null; // °C (air temperature at 2m, NEVER soil temperature)
  tempMin: number | null; // °C (air temperature at 2m, NEVER soil temperature)
  source?: 'observed' | 'forecast' | 'manual_greenhouse';
}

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
  isCustom?: boolean; // True for user-created custom crops
}

export interface StationFieldCoords {
  lat: number;
  lon: number;
  label?: string;
}

export type IrrigationMethod = 'drip' | 'sprinkler' | 'surface';

export type VwcCoverageBasis = 'local_wetted_zone' | 'field_average';

export type WettedFractionMode = 'manual' | 'geometry';

export type IrrigationConfidenceLevel = 'verified' | 'indicative' | 'manual' | 'unavailable';

export interface IrrigationSystemSettings {
  /** Optional shared irrigation sector ID/name so multiple sensors in the same sector don't duplicate total water volume */
  sectorId?: string;
  /** Irrigation delivery method (drip / sprinkler / surface) */
  method?: IrrigationMethod;
  /** Irrigated sector area (ha) */
  areaHa?: number;
  /** Desired post-irrigation target moisture (% VWC); clamped to <= FC, may be lower than FC */
  targetVwcPct?: number;
  /** Application efficiency as a fraction in (0, 1] (defaults: drip 0.90, sprinkler 0.75, surface 0.60) */
  efficiency?: number;
  /** Whether sensor VWC represents local wetted zone (apply wettedFraction) or field average (do not multiply again) */
  vwcCoverageBasis?: VwcCoverageBasis;
  /** Manual wetted fraction input vs geometry-based calculation from strip width & line spacing */
  wettedFractionMode?: WettedFractionMode;
  /** Wetted area fraction in (0, 1] */
  wettedFraction?: number;
  /** Wetted strip width (m) for geometry-based wetted fraction calculation */
  wettedStripWidthM?: number;
  /** Distance between irrigation lines / laterals (m) for geometry & drip flow calculations */
  lineSpacingM?: number;
  /** Measured total sector flow rate (m³/h) — always takes priority over calculated drip flow */
  flowM3H?: number;
  /** Single emitter flow rate (L/h) for alternative drip flow calculation */
  emitterFlowLh?: number;
  /** Distance between emitters along the line (m) for alternative drip flow calculation */
  emitterSpacingM?: number;
  /** Optional maximum gross dose per single irrigation event (mm) for splitting into multiple applications */
  maxSingleDoseMm?: number;
  /** Optional manual irrigation norm (m³/ha) used in relative (uncalibrated) mode */
  manualNormM3Ha?: number;
  /** Advanced (drip / local_wetted_zone): fraction of total crop ETc drawn from modeled local wetted zone (alpha in [0.05, 1.0]); defaults to fw (neutral) */
  localEtShareAlpha?: number;
  /** True once localEtShareAlpha has been calibrated/verified from field drying history or agronomic validation */
  localEtShareCalibrated?: boolean;
}

export interface IrrigationRecommendationResult {
  status: 'ready' | 'no_deficit' | 'manual_norm' | 'unavailable';
  confidence: IrrigationConfidenceLevel;
  confidenceLabelUk: string;
  isIndicative: boolean;
  isExactBlocked: boolean;
  reasonUk: string;
  method: IrrigationMethod;
  sectorId: string | null;
  vwcCoverageBasis: VwcCoverageBasis;
  currentVwc: number | null;
  fcVwc: number | null;
  targetVwc: number | null;
  targetWasClampedToFc: boolean;
  thresholdVwc: number | null;
  rootDepthCm: number | null;
  efficiency: number;
  wettedFraction: number;
  effectiveWettedFactor: number;
  wettedStripOverlap: boolean;
  areaHa: number | null;
  flowM3H: number | null;
  flowSource: 'measured' | 'drip_calculated' | 'orchard_emitters' | 'orchard_dripline' | 'missing';
  calculatedFlowM3HaH: number | null;
  calculatedFlowM3H: number | null;
  /** Local root-zone water deficit to target moisture (mm), even when irrigation is not yet triggered */
  localDeficitMm: number | null;
  /** Potential local root-zone deficit (mm) to reach target moisture */
  potentialNetMm?: number;
  /** Potential field-level net replenishment (mm = potentialNetMm × effectiveWettedFactor) */
  potentialFieldNetMm?: number;
  /** Potential gross delivery norm (mm = potentialFieldNetMm / efficiency) */
  potentialGrossMm?: number;
  /** Potential gross delivery norm per hectare (m³/ha = potentialGrossMm × 10) */
  potentialIrrigationM3Ha?: number;
  /** Current recommended local net water need (mm; 0 when irrigation is not triggered) */
  netMm: number | null;
  /** Current recommended field-level net norm (mm = netMm × effectiveWettedFactor; 0 when not triggered) */
  fieldNetMm: number | null;
  /** Current recommended gross application norm accounting for efficiency (mm = fieldNetMm / efficiency) */
  grossMm: number | null;
  /** Current recommended irrigation norm per hectare (m³/ha = grossMm × 10, or manual norm) */
  irrigationM3Ha: number | null;
  totalVolumeM3: number | null;
  /** Orchard-specific volume per tree in liters (totalVolumeM3 * 1000 / treeCount) */
  litersPerTree?: number | null;
  perApplicationLitersPerTree?: number | null;
  treeCount?: number | null;
  treeCountSource?: 'actual' | 'estimated' | null;
  treesPerHa?: number | null;
  targetAwPct?: number | null;
  isOrchard?: boolean;
  needsIrrigationParamsClarification?: boolean;
  durationHours: number | null;
  durationFormattedUk: string | null;
  maxSingleDoseMm: number | null;
  splitApplications: number;
  perApplicationGrossMm: number | null;
  perApplicationM3Ha: number | null;
  perApplicationVolumeM3: number | null;
  perApplicationDurationHours: number | null;
  perApplicationDurationFormattedUk: string | null;
  forecastRainNoteUk: string | null;
  warnings: string[];
}

export interface SectorIrrigationSummary {
  sectorKey: string;
  sectorName: string;
  sensorKeys: string[];
  isSharedSector: boolean;
  configurationConflict?: boolean;
  configurationWarningUk?: string;
  areaHa: number | null;
  representativeGrossMm: number | null;
  representativeM3Ha: number | null;
  recommendedVolumeM3: number | null;
  representativeDurationHours: number | null;
  durationFormattedUk: string | null;
  validSensorCount: number;
  confidence: IrrigationConfidenceLevel;
}

export interface StationAgronomicSettings {
  cropId?: string;
  stageId?: string;
  cultivationType?: CultivationType;
  greenhouseType?: GreenhouseType; // 'unheated' | 'heated' (default 'unheated')
  greenhouseFactor?: number; // Greenhouse microclimate ET0 adjustment factor K_gh (experimental default 0.7)
  effectiveGreenhouseFactor?: number;
  greenhouseFactorCalibrated?: boolean; // True once K_gh is verified/calibrated for this specific greenhouse
  kcIncludesGreenhouseAdjustment?: boolean; // True when custom Kc already incorporates greenhouse conditions (prevents double correction)
  manualDailyEtcMm?: number | null; // Optional manual daily crop ETc (mm/day) override for independent measurements / heated greenhouses
  isNurseryMode?: boolean; // Greenhouse nursery mode for seedlings/transplants
  plantingDate?: string; // ISO date YYYY-MM-DD (planting or sowing date)
  vegetationDays?: number; // Total vegetation or nursery duration in days (7..365)
  autoStage?: boolean; // True: automatically calculate growth stage from plantingDate & vegetationDays
  rootDepthCm?: number; // Override Zr (cm)
  customP?: number; // Override stage p
  customKc?: number; // Override stage Kc
  customSoilFactor?: number; // Override K_ґрунту
  thresholdMode?: ThresholdMode; // 'manual' | 'static' (agronomic static) | 'dynamic' (FAO-56 ETc-adjusted)
  autoThreshold?: boolean; // Legacy flag synced with thresholdMode (false => 'manual', true => 'static'|'dynamic')
  fieldCoords?: StationFieldCoords;
  // Experimental FAO 56 Rev.1 (2025) opt-in parameters (strictly OFF by default)
  experimentalFao2025Enabled?: boolean;
  stageDeterminationMethod?: StageDeterminationMethod;
  gddStartDate?: string; // ISO YYYY-MM-DD; defaults to plantingDate
  fao2025ProfileId?: string; // Selected Table 6.1/6.11/6.12 profile ID (e.g., 'tomato_fresh', 'broccoli_early')
  kcCurveMode?: KcCurveMode; // 'stepped_phase' (current default) | 'smooth_fao2025'
  manualStageConfirmed?: boolean; // Agronomist confirmed actual phenological stage
  manualStageConfirmedDate?: string; // ISO YYYY-MM-DD when confirmed
  manualGreenhouseAirTempC?: number; // Optional user-provided average indoor air temperature (°C) for greenhouse GDD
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
  /** Per-sector irrigation system parameters (norm, volume, duration) */
  irrigationSystem?: IrrigationSystemSettings;
  /** Optional perennial orchard passport, phenology, canopy, drip & multi-depth monitoring settings */
  orchard?: OrchardSettings;
  allowableDepletionPct?: number; // MAD / p (%), e.g., 40 => pre-irrigation threshold = 60% AW
  cropName?: string; // Optional freeform note or resolved crop label
  // Battery voltage calibration (Column F -> corrected voltage -> Li-ion % curve)
  batteryCorrection?: number; // Default 2.0 / 2.2 (~0.909091) for TX v6.0 divider 1:2
  /** Optional link to a shared Harvest Consulting field passport & season (single source of truth) */
  sharedFieldLink?: SharedFieldLink;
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
  /** Active pre-irrigation threshold mode (agronomic mode only) */
  thresholdMode?: ThresholdMode;
  /** Base FAO-56 depletion fraction p_base (incorporating crop, growth stage, and soil factor) */
  baseP?: number;
  /** Adjusted FAO-56 depletion fraction p_adj (dynamic ETc-adjusted or static/manual) */
  adjustedP?: number;
  /** Base pre-irrigation threshold in AW% before dynamic ETc adjustment */
  baseThresholdAwPct?: number;
  /** Base pre-irrigation threshold in VWC% before dynamic ETc adjustment */
  baseThresholdVwc?: number | null;
  /** Full daily potential ETc (mm/day) used to compute today's dynamic threshold */
  forecastDailyEtcMm?: number | null;
  /** True when FAO-56 dynamic ETc adjustment is actively applied */
  thresholdDynamicApplied?: boolean;
  /** True when dynamic mode fell back to static threshold due to missing/stale weather */
  thresholdFallbackToStatic?: boolean;
  /** Localized explanation for the active threshold value/adjustment */
  thresholdAdjustmentReasonUk?: string;
  kc?: number;
  rootDepthCm?: number;
  /** Orchard-specific metadata surfaced on evaluation for cards & decisions */
  orchardPhaseId?: OrchardPhaseId;
  orchardPhaseSource?: 'manual' | 'calendar' | 'default';
  flowerBudDifferentiationActive?: boolean;
  isDormancy?: boolean;
  isFrozenSoil?: boolean;
  isYoungOrchard?: boolean;
  youngOrchardKcNeedsConfirmation?: boolean;
  thresholdIsPreliminaryPreset?: boolean;
  sensorDepthCm?: number | null;
  sensorRole?: OrchardSensorRole;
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

export type WeatherForecastState = 'fresh' | 'cached' | 'stale' | 'unavailable';

export type ForecastSource =
  | 'open_meteo_hourly_daily'
  | 'open_meteo_daily'
  | 'manual_etc'
  | 'sensor_dynamics'
  | 'sensor_only'
  | 'none';

export type ForecastConfidence = 'high' | 'medium' | 'low' | 'none';

export type ForecastAvailability = 'available' | 'limited' | 'fallback' | 'unavailable';

export interface DailyWeatherForecast {
  date: string; // YYYY-MM-DD
  et0: number | null; // mm/day (0 is valid; null means missing)
  precipitationSum: number | null; // mm/day (0 is valid; null means missing)
  precipitationProbabilityMax: number | null; // 0..100 % (0 is valid; null means missing)
  tempMax: number | null; // °C
  tempMin: number | null; // °C
  shortwaveRadiationSum: number | null; // MJ/m²
}

export interface HourlyWeatherForecast {
  /** Local ISO hour timestamp in field timezone (YYYY-MM-DDTHH:mm); represents preceding hour (T-1h, T] */
  time: string;
  /** FAO-56 reference evapotranspiration over the preceding hour (mm); 0 is valid, null means missing */
  et0: number | null;
  /** Precipitation over the preceding hour (mm); 0 is valid, null means missing */
  precipitation: number | null;
  /** Precipitation probability over the preceding hour (0..100 %); 0 is valid, null means missing */
  precipitationProbability: number | null;
}

export interface WaterBalanceDay {
  /** Calendar day index relative to field local measurement date: 0 = today, 1 = tomorrow, 2 = day after tomorrow, ... */
  dayIndex: number;
  /** True for the live measured sensor state, false/omitted for projected forecast days */
  isCurrentState?: boolean;
  /** True for the projected remainder of the current calendar day (dayIndex = 0) */
  isTodayRemainder?: boolean;
  /** True when hourly data for the current day is missing/incomplete */
  isLimited?: boolean;
  /** Exact epoch timestamp (ms) of the measurement (current state) or end of calendar day in field timezone */
  targetTimestampMs?: number;
  date: string;
  labelUk: string;
  et0: number | null;
  effectiveEt0?: number | null; // ET0 adjusted by K_тепл for greenhouse (= et0 in open field)
  etc: number | null; // mm used in water balance (remaining ETc for Day 0, full daily ETc for Day 1+)
  /** Full potential daily ETc (mm/day) used for that day's FAO-56 dynamic threshold */
  dailyEtcFull?: number | null;
  /** Base depletion fraction p_base for this day (crop + stage + soil) */
  dayBaseP?: number;
  /** Effective depletion fraction p_adj for this day */
  dayAdjustedP?: number;
  /** Effective pre-irrigation threshold in AW% for this day */
  dayThresholdAwPct?: number;
  /** Effective pre-irrigation threshold in VWC% for this day */
  dayThresholdVwc?: number;
  /** Reason for threshold adjustment on this day */
  thresholdReasonUk?: string;
  precipitationRaw: number | null; // mm
  precipitationProb: number | null; // %
  effectiveRain: number | null; // mm (0 for greenhouse, null if unavailable/limited)
  /** FAO-56 water stress coefficient Ks in [0, 1] applied to potential ETc */
  ks?: number;
  /** Field-basis actual evapotranspiration ET_actual = ETc × Ks (mm) */
  etActual?: number | null;
  /** Effective evapotranspiration applied to modeled zone (ET_local = ET_actual × alpha / fw for local drip; equals etActual for field_average) */
  etLocal?: number | null;
  /** Deep percolation / gravitational drainage losses above FC during this step (mm) */
  drainageMm?: number;
  waterRemainingMm: number; // W_i (mm above that day's threshold; <= 0 triggers irrigation)
  projectedVwc: number; // % VWC
  projectedAwPct: number; // % AW
  needsIrrigation: boolean;
  tempMax: number | null;
  tempMin: number | null;
  greenhouseTempC?: number | null; // Live sensor temperature used for greenhouse ETc
}

export type ForecastStatus =
  | 'ok'
  | 'irrigate_soon'
  | 'irrigate_now'
  | 'rain_expected'
  | 'forecast_unavailable'
  | 'sensor_error'
  | 'not_calibrated';

export interface IrrigationForecastResult {
  status: ForecastStatus;
  statusLabelUk: string;
  nextIrrigationLabelUk: string;
  nextIrrigationDate: string | null;
  /** Last ISO date covered by the forecast horizon (YYYY-MM-DD), or null when no weather forecast is available */
  forecastHorizonEndDate: string | null;
  /** Calendar days until irrigation: 0 = today, 1 = tomorrow, 2 = day after tomorrow, null = beyond horizon or unavailable */
  daysUntilIrrigation: number | null;
  /** Independent status of weather data freshness/validity */
  weatherState: WeatherForecastState;
  /** Epoch ms when weather data was fetched from Open-Meteo (null if unavailable) */
  weatherUpdatedAt: number | null;
  /** Source used to compute the forecast */
  forecastSource: ForecastSource;
  /** Confidence level of the forecast output */
  forecastConfidence: ForecastConfidence;
  /** Forecast availability independent of current moisture state */
  forecastAvailability: ForecastAvailability;
  /** Estimated hours until threshold from 24h sensor drying fallback (when forecastSource === 'sensor_dynamics') */
  fallbackHoursToThreshold?: number | null;
  /** Drying rate per 24h in native scale (VWC%/24h or index/24h) from 24h sensor fallback */
  fallbackDropPer24h?: number | null;
  currentVwc: number | null;
  thresholdVwc: number;
  fcVwc: number;
  pwpVwc: number;
  waterReserveMm: number | null;
  waterReserveM3Ha: number | null;
  dailyEtcToday: number | null;
  dailyEtcM3HaToday: number | null;
  /** Remaining ETc (mm) for the rest of today after the last valid sensor measurement; null if hourly data is unavailable */
  remainingEtcToday: number | null;
  /** True when hourly weather data for the current day is missing or incomplete */
  todayForecastLimited: boolean;
  /** True when at least one valid weather forecast day is available */
  weatherForecastAvailable: boolean;
  /** Epoch timestamp (ms) of the station's last valid measurement used as the forecast anchor */
  measurementTimestampMs?: number | null;
  /** Field IANA timezone used to align measurement time and Open-Meteo local timestamps */
  timeZone?: string | null;
  /** Active pre-irrigation threshold mode */
  thresholdMode: ThresholdMode;
  /** Base FAO-56 depletion fraction p_base (crop + stage + soil factor) */
  baseP: number;
  /** Active/adjusted FAO-56 depletion fraction p_adj for today */
  adjustedP: number;
  /** Base pre-irrigation threshold in AW% */
  baseThresholdAwPct: number;
  /** Base pre-irrigation threshold in VWC% */
  baseThresholdVwc: number;
  /** Active/adjusted pre-irrigation threshold in AW% for today */
  thresholdAwPct: number;
  /** True when FAO-56 dynamic ETc adjustment is actively applied for today */
  thresholdDynamicApplied: boolean;
  /** True when dynamic mode fell back to static threshold due to unavailable/stale weather */
  thresholdFallbackToStatic: boolean;
  /** Localized reason explaining today's threshold or dynamic adjustment */
  thresholdAdjustmentReasonUk: string;
  kc: number;
  greenhouseType?: GreenhouseType;
  greenhouseFactor: number; // 1.0 for open_field, K_gh (experimental default 0.7) for greenhouse
  effectiveGreenhouseFactor: number; // 1.0 for open_field or when kcIncludesGreenhouseAdjustment is true; otherwise greenhouseFactor
  greenhouseFactorCalibrated: boolean;
  kcIncludesGreenhouseAdjustment: boolean;
  manualDailyEtcMm: number | null;
  usingManualEtc: boolean;
  outdoorEt0Today: number | null;
  greenhouseCalibrationStatus: GreenhouseCalibrationStatus;
  sensorTempC?: number | null; // Live station temperature (°C) for diagnostics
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
  /** Optional FAO 56 Rev.1 (2025) stage source, smooth Kc & next phase metadata (shown in station details) */
  stageSourceLabelUk?: string;
  nextStageDate?: string | null;
  nextStageNameUk?: string | null;
  experimentalFao2025Active?: boolean;
  kcCurveMode?: KcCurveMode;
  gddAccumulated?: number | null;
  gddSeasonTotal?: number | null;
  /** Spatial water balance basis ('field_average' | 'local_wetted_zone') */
  spatialModel?: VwcCoverageBasis;
  /** Effective wetted fraction fw used in spatial model (1.0 for field_average; [0.05..1.0] for local_wetted_zone) */
  wettedFraction?: number;
  /** Fraction of total crop ETc assigned to modeled local wetted zone (alpha; equals fw in neutral scenario, 1.0 in field_average) */
  localEtShareAlpha?: number;
  /** Source of alpha: 'field_full' | 'neutral_fw' | 'manual' | 'calibrated' */
  localEtShareSource?: 'field_full' | 'neutral_fw' | 'manual' | 'calibrated';
  /** True when alpha has been calibrated/verified (or field_average is used) */
  localEtShareCalibrated?: boolean;
  /** Effective ET scaling factor applied to modeled zone (alpha / fw for local_wetted_zone; 1.0 for field_average) */
  localEtMultiplier?: number;
  /** True when forecast should be treated as indicative (uncalibrated alpha, unverified sensor calibration, limited weather, etc.) */
  isIndicativeForecast?: boolean;
  /** Localized list of factors currently limiting forecast confidence */
  confidenceReasonsUk?: string[];
  /** Current measured state of the station (separated from projected forecast days) */
  currentState: WaterBalanceDay | null;
  /** Projected calendar forecast days only (index 0 = remainder of today, 1 = tomorrow, 2 = day after tomorrow...) */
  forecastDays: WaterBalanceDay[];
  /** Chart-ready series: [currentState, ...forecastDays] */
  days: WaterBalanceDay[];
  recommendationUk: string;
  alerts: string[];
  /** Orchard-specific forecast & monitoring metadata */
  orchardCropId?: OrchardCropId;
  orchardPhaseId?: OrchardPhaseId;
  orchardPhaseSource?: 'manual' | 'calendar' | 'default';
  flowerBudDifferentiationActive?: boolean;
  isDormancy?: boolean;
  isFrozenSoil?: boolean;
  isYoungOrchard?: boolean;
  youngOrchardKcNeedsConfirmation?: boolean;
  thresholdIsPreliminaryPreset?: boolean;
  sensorDepthCm?: number | null;
  sensorRole?: OrchardSensorRole;
  isSinglePointSensorWarning?: boolean;
  orchardName?: string;
  sectorName?: string;
  cultivar?: string;
  interRowCover?: OrchardInterRowCover;
  canopyCoverPct?: number | null;
  treesPerHa?: number | null;
  treeCount?: number | null;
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
  /** Optional link to a Harvest Consulting shared farm_profiles/{farmId} document */
  sharedFarmId?: string;
  /** Optional verified receiver_id list explicitly bound to this farm (never inferred from sensor numbers) */
  boundReceiverIds?: string[];
}

// ============================================================================
// Harvest Consulting Ecosystem — Unified Shared Field Passport Types
// Mirrors shared collections `farm_profiles`, `fields`, `field_seasons`
// ============================================================================

export type SharedPlotType = 'home' | 'field';

export interface SharedFarmProfile {
  id: string;
  ownerId: string;
  farmName: string;
  region?: string;
  totalAreaHa?: number;
  defaultPlotType?: SharedPlotType;
  defaultAreaUnit?: 'га' | 'соток';
  notes?: string;
  isDefault?: boolean;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface SaveSharedFarmProfileInput {
  farmName: string;
  region?: string;
  totalAreaHa?: number;
  defaultPlotType?: SharedPlotType;
  defaultAreaUnit?: 'га' | 'соток';
  notes?: string;
  isDefault?: boolean;
}

/** Permanent field attributes stored in shared `/fields/{fieldId}` */
export interface SharedFieldPassport {
  id: string;
  ownerId: string;
  farmId: string;
  fieldName: string;
  areaHa: number;
  country: string;
  region?: string;
  latitude?: number;
  longitude?: number;
  timezone: string;
  cultivationType: CultivationType;
  soilType?: string;
  irrigationType?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface SaveSharedFieldPassportInput {
  farmId: string;
  fieldName: string;
  areaHa: number;
  country?: string;
  region?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  cultivationType?: CultivationType;
  soilType?: string;
  irrigationType?: string;
}

/** Per-season crop & agronomy stored in shared `/field_seasons/{seasonId}` */
export interface SharedFieldSeason {
  seasonId: string;
  fieldId: string;
  ownerId: string;
  year: number;
  cropType: string;
  hybridName?: string;
  plantingDate?: string; // YYYY-MM-DD
  harvestDate?: string; // YYYY-MM-DD
  cropStage?: string;
  rowSpacingCm?: number;
  plantSpacingCm?: number;
  plantDensity?: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface SaveSharedFieldSeasonInput {
  fieldId: string;
  year: number;
  cropType: string;
  hybridName?: string;
  plantingDate?: string;
  harvestDate?: string;
  cropStage?: string;
  rowSpacingCm?: number;
  plantSpacingCm?: number;
  plantDensity?: number;
}

/**
 * Lightweight pointer stored in Smart Irrigation station config linking one or more
 * sensors / irrigation sectors to a single shared Harvest Consulting field & season.
 */
export interface SharedFieldLink {
  sharedFarmId: string;
  sharedFieldId: string;
  sharedSeasonId?: string;
  sharedSeasonYear?: number;
  hybridName?: string;
}
