import type {
  CultivationType,
  IrrigationForecastResult,
  IrrigationMethod,
  IrrigationRecommendationResult,
  MoistureEvaluation,
  SensorCalibration,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';

/**
 * ============================================================================
 * Harvest Consulting Ecosystem — Cross-Module Data Exchange Architecture (v1)
 * ============================================================================
 *
 * Contract definitions for future interoperable data exchange across:
 *   1. Smart Irrigation («Розумний полив»)
 *   2. Crop Protection (Pesticides2)
 *   3. Tomato Disease Forecaster
 *   4. Fertilizer Calculator
 *
 * IMPORTANT ARCHITECTURAL RULES:
 * - All modules identify fields via the shared `fieldId` + `seasonId` + `farmId` + `ownerId`.
 * - This module defines data contracts and read-only snapshot builders ONLY.
 *   Automatic cross-app schedule modifications are intentionally NOT performed here.
 * - AGRONOMIC SAFETY RULE: Soil moisture (% VWC or AW%) from Smart Irrigation MUST NEVER
 *   be used as a direct equivalent of leaf wetness duration (LWD) in disease forecasting.
 *   Disease risk models require meteorological leaf wetness models or dedicated leaf-wetness sensors.
 */

export const ECOSYSTEM_EXCHANGE_SCHEMA_VERSION = '1.0.0' as const;

export interface EcosystemFieldKey {
  ownerId: string;
  farmId: string;
  fieldId: string;
  seasonId?: string;
  seasonYear?: number;
}

// ============================================================================
// 1. Smart Irrigation Exchange Contract
// ============================================================================

export interface ActualIrrigationEventRecord {
  eventId: string;
  fieldId: string;
  seasonId?: string;
  sectorId?: string | null;
  stationId?: string;
  startedAtIso: string;
  endedAtIso?: string;
  appliedNormMm?: number;
  appliedNormM3Ha?: number;
  appliedVolumeM3?: number;
  durationHours?: number;
  method?: IrrigationMethod;
  source: 'manual_log' | 'sensor_detected' | 'controller';
}

export interface PlannedIrrigationRecord {
  planDateIso: string | null;
  daysUntilIrrigation: number | null;
  recommendedNormMm: number | null;
  recommendedNormM3Ha: number | null;
  recommendedVolumeM3: number | null;
  recommendedDurationHours: number | null;
  sectorId: string | null;
  method: IrrigationMethod;
  isIndicative: boolean;
}

export interface SmartIrrigationSoilMoistureSnapshot {
  stationId: string;
  sensorKey: string;
  sectorId: string | null;
  measuredAtIso: string | null;
  vwcPct: number | null;
  availableWaterPct: number | null;
  soilTempC: number | null;
  thresholdVwcPct: number | null;
  fcVwcPct: number | null;
  pwpVwcPct: number | null;
  waterReserveMm: number | null;
  dailyEtcMm: number | null;
  calibrationVerified: boolean;
  /**
   * Explicit safety flag reminding downstream consumers that soil moisture sensors
   * measure root-zone soil water content, NOT canopy leaf wetness duration.
   */
  isLeafWetnessProxy: false;
}

export interface SmartIrrigationExchangePayload {
  module: 'smart_irrigation';
  schemaVersion: typeof ECOSYSTEM_EXCHANGE_SCHEMA_VERSION;
  fieldKey: EcosystemFieldKey;
  generatedAtIso: string;
  cultivationType: CultivationType;
  cropId?: string;
  hybridName?: string;
  soilMoistureStations: SmartIrrigationSoilMoistureSnapshot[];
  plannedIrrigations: PlannedIrrigationRecord[];
  actualIrrigations: ActualIrrigationEventRecord[];
}

// ============================================================================
// 2. Crop Protection Exchange Contract (Pesticides2)
// ============================================================================

export interface CropProtectionTreatmentRecord {
  treatmentId: string;
  fieldId: string;
  seasonId?: string;
  status: 'planned' | 'completed' | 'skipped';
  scheduledDateIso: string;
  completedDateIso?: string;
  targetCategory: 'weeds' | 'diseases' | 'pests' | 'integrated';
  productNames: string[];
  applicationMethod?: 'foliar' | 'fertigation' | 'soil_drench' | 'in_furrow';
  waterVolumeLHa?: number;
  rainfastHours?: number;
  phiDays?: number;
}

export interface CropProtectionExchangePayload {
  module: 'crop_protection';
  schemaVersion: typeof ECOSYSTEM_EXCHANGE_SCHEMA_VERSION;
  fieldKey: EcosystemFieldKey;
  generatedAtIso: string;
  weeklyScheduleId?: string;
  plannedTreatments: CropProtectionTreatmentRecord[];
  completedTreatments: CropProtectionTreatmentRecord[];
}

// ============================================================================
// 3. Tomato Disease Forecaster Exchange Contract
// ============================================================================

export type LeafWetnessDataSource = 'meteo_model' | 'leaf_wetness_sensor';

export interface DiseaseRiskEntry {
  diseaseName: string;
  riskLevel: 'low' | 'moderate' | 'high' | 'critical';
  riskScore?: number;
  infectionWindowStartIso?: string;
  infectionWindowEndIso?: string;
  warningMessage?: string;
}

export interface DiseaseForecasterExchangePayload {
  module: 'disease_forecaster';
  schemaVersion: typeof ECOSYSTEM_EXCHANGE_SCHEMA_VERSION;
  fieldKey: EcosystemFieldKey;
  generatedAtIso: string;
  /**
   * Strictly meteorological or canopy leaf-wetness sensor source.
   * Soil moisture from Smart Irrigation MUST NEVER be substituted as leaf wetness duration.
   */
  leafWetnessSource: LeafWetnessDataSource;
  soilMoistureUsedAsLeafWetness: false;
  meteoIndicators: {
    airTempMeanC?: number | null;
    relativeHumidityPct?: number | null;
    rainfallMm24h?: number | null;
    leafWetnessHours24h?: number | null;
  };
  diseaseRisks: DiseaseRiskEntry[];
}

// ============================================================================
// 4. Fertilizer Calculator Exchange Contract
// ============================================================================

export interface NutrientDemandProfile {
  nitrogenKgHa: number;
  phosphorusP2O5KgHa: number;
  potassiumK2OKgHa: number;
  calciumCaOKgHa?: number;
  magnesiumMgOKgHa?: number;
}

export interface FertilizerApplicationRecord {
  applicationId: string;
  fieldId: string;
  seasonId?: string;
  status: 'planned' | 'completed';
  dateIso: string;
  deliveryMode: 'fertigation' | 'basal' | 'foliar' | 'side_dress';
  fertilizerName: string;
  rateKgHa: number;
  waterVolumeM3Ha?: number;
}

export interface FertilizerCalculatorExchangePayload {
  module: 'fertilizer_calculator';
  schemaVersion: typeof ECOSYSTEM_EXCHANGE_SCHEMA_VERSION;
  fieldKey: EcosystemFieldKey;
  generatedAtIso: string;
  targetYieldTHa?: number;
  cropNutrientDemand?: NutrientDemandProfile;
  fertigationProgramId?: string;
  plannedApplications: FertilizerApplicationRecord[];
  actualApplications: FertilizerApplicationRecord[];
}

// ============================================================================
// Unified Field Ecosystem Envelope
// ============================================================================

export interface HarvestEcosystemFieldEnvelope {
  schemaVersion: typeof ECOSYSTEM_EXCHANGE_SCHEMA_VERSION;
  fieldKey: EcosystemFieldKey;
  fieldPassport?: SharedFieldPassport;
  activeSeason?: SharedFieldSeason;
  smartIrrigation?: SmartIrrigationExchangePayload;
  cropProtection?: CropProtectionExchangePayload;
  diseaseForecaster?: DiseaseForecasterExchangePayload;
  fertilizerCalculator?: FertilizerCalculatorExchangePayload;
}

// ============================================================================
// Pure Read-Only Builder for Smart Irrigation Snapshot
// ============================================================================

export interface BuildSmartIrrigationExchangeInput {
  ownerId: string;
  farmId: string;
  fieldId: string;
  seasonId?: string;
  seasonYear?: number;
  cultivationType: CultivationType;
  cropId?: string;
  hybridName?: string;
  stations: Array<{
    sensorKey: string;
    stationId: string;
    calibration?: SensorCalibration;
    evaluation?: MoistureEvaluation | null;
    forecast?: IrrigationForecastResult | null;
    recommendation?: IrrigationRecommendationResult | null;
    soilTempC?: number | null;
    measuredAtMs?: number | null;
  }>;
  actualIrrigations?: ActualIrrigationEventRecord[];
  nowIso?: string;
}

/**
 * Builds a clean, read-only Smart Irrigation exchange payload for a shared Harvest Consulting
 * field (which may have multiple soil moisture stations and irrigation sectors).
 * Does NOT modify any irrigation math or trigger cross-app schedule changes.
 */
export function buildSmartIrrigationExchangeSnapshot(
  input: BuildSmartIrrigationExchangeInput
): SmartIrrigationExchangePayload {
  const generatedAtIso = input.nowIso ?? new Date().toISOString();

  const soilMoistureStations: SmartIrrigationSoilMoistureSnapshot[] = input.stations.map((st) => ({
    stationId: st.stationId,
    sensorKey: st.sensorKey,
    sectorId: st.calibration?.irrigationSystem?.sectorId ?? null,
    measuredAtIso:
      typeof st.measuredAtMs === 'number' && Number.isFinite(st.measuredAtMs)
        ? new Date(st.measuredAtMs).toISOString()
        : null,
    vwcPct: st.evaluation?.vwc ?? st.forecast?.currentVwc ?? null,
    availableWaterPct: st.evaluation?.awPercent ?? null,
    soilTempC: typeof st.soilTempC === 'number' && Number.isFinite(st.soilTempC) ? st.soilTempC : null,
    thresholdVwcPct: st.forecast?.thresholdVwc ?? st.evaluation?.thresholdVwc ?? null,
    fcVwcPct: st.forecast?.fcVwc ?? st.evaluation?.soilThresholds?.fc ?? null,
    pwpVwcPct: st.forecast?.pwpVwc ?? st.evaluation?.soilThresholds?.pwp ?? null,
    waterReserveMm: st.forecast?.waterReserveMm ?? st.evaluation?.waterReserveMm ?? null,
    dailyEtcMm: st.forecast?.dailyEtcToday ?? null,
    calibrationVerified: Boolean(st.calibration?.agronomicPoints?.verified),
    isLeafWetnessProxy: false,
  }));

  const plannedIrrigations: PlannedIrrigationRecord[] = input.stations
    .filter((st) => st.forecast || st.recommendation)
    .map((st) => {
      const rec = st.recommendation;
      const fc = st.forecast;
      return {
        planDateIso: fc?.nextIrrigationDate ?? null,
        daysUntilIrrigation: fc?.daysUntilIrrigation ?? null,
        recommendedNormMm: rec?.grossMm ?? rec?.potentialGrossMm ?? null,
        recommendedNormM3Ha: rec?.irrigationM3Ha ?? rec?.potentialIrrigationM3Ha ?? null,
        recommendedVolumeM3: rec?.totalVolumeM3 ?? null,
        recommendedDurationHours: rec?.durationHours ?? null,
        sectorId: st.calibration?.irrigationSystem?.sectorId ?? null,
        method: rec?.method ?? st.calibration?.irrigationSystem?.method ?? 'drip',
        isIndicative: Boolean(rec?.isIndicative ?? fc?.isIndicativeForecast ?? true),
      };
    });

  return {
    module: 'smart_irrigation',
    schemaVersion: ECOSYSTEM_EXCHANGE_SCHEMA_VERSION,
    fieldKey: {
      ownerId: input.ownerId,
      farmId: input.farmId,
      fieldId: input.fieldId,
      ...(input.seasonId ? { seasonId: input.seasonId } : {}),
      ...(input.seasonYear !== undefined ? { seasonYear: input.seasonYear } : {}),
    },
    generatedAtIso,
    cultivationType: input.cultivationType,
    ...(input.cropId ? { cropId: input.cropId } : {}),
    ...(input.hybridName ? { hybridName: input.hybridName } : {}),
    soilMoistureStations,
    plannedIrrigations,
    actualIrrigations: input.actualIrrigations ? [...input.actualIrrigations] : [],
  };
}
